// Works out how the late sun falls on the land around the map, where rock shows and where snow lies:
// node tools/bake-land.mjs && python3 -c "from PIL import Image; Image.frombytes('RGB', (1024, 1024), open('/tmp/land.raw', 'rb').read()).save('src/textures/land.webp', quality=30, method=6)"
// Do this again after a change to src/scene/highland.ts. Red: sunlight. Green: wood, meadow, then bare rock. Blue: snow.
import { createServer } from 'vite';
import { writeFileSync } from 'node:fs';
const vite = await createServer({ cacheDir: '/tmp/bake-land', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true }, configFile: false, appType: 'custom' });
const { landHeight, rough, wooded, FAR, EDGE } = await vite.ssrLoadModule('/src/scene/highland.ts');
await vite.close();
const N = 1024, S = (FAR * 2) / N, smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const n = Math.hypot(-0.66, 0.55, -0.5), SUN = [-0.66 / n, 0.55 / n, -0.5 / n], at = (i) => (i + 0.5) * S - FAR, id = (i, j) => Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i));
let h = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = at(i), z = at(j), high = smooth(660, 1100, Math.hypot(x, z)), sharp = (v) => 1 - Math.abs(v * 2 - 1);
  h[id(i, j)] = landHeight(x, z) + high * (11 * sharp(rough(x * 1.1 + 40, z * 1.1)) ** 1.5 + 4 * sharp(rough(x * 2.7, z * 2.7 + 90)));
}
// Water runs downhill and cuts gullies. Three rounds of it, each on what the last one left.
const flow = new Float32Array(N * N), order = Array.from({ length: N * N }, (_, i) => i);
for (let round = 0; round < 3; round++) {
  flow.fill(1); order.sort((a, b) => h[b] - h[a]);
  for (const k of order) {
    const i = k % N, j = (k / N) | 0; let best = -1, steep = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b) { const q = id(i + a, j + b), s = (h[k] - h[q]) / Math.hypot(a, b); if (s > steep) { steep = s; best = q; } }
    if (best >= 0) flow[best] += flow[k];
  }
  const cut = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) { const i = k % N, j = (k / N) | 0, high = smooth(640, 1000, Math.hypot(at(i), at(j))); cut[k] = high * Math.min(5, 0.8 * Math.log(flow[k])); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = id(i, j); h[k] -= cut[k] * 0.4 + (cut[id(i - 1, j)] + cut[id(i + 1, j)] + cut[id(i, j - 1)] + cut[id(i, j + 1)]) * 0.12; }
}
const look = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j; return (h[id(i, j)] * (1 - a) + h[id(i + 1, j)] * a) * (1 - b) + (h[id(i, j + 1)] * (1 - a) + h[id(i + 1, j + 1)] * a) * b; };
const flat = Math.hypot(SUN[0], SUN[2]), dx = SUN[0] / flat, dz = SUN[2] / flat, up = SUN[1] / flat, out = Buffer.alloc(N * N * 3);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const k = id(i, j), x = at(i), z = at(j), r = Math.hypot(x, z), gx = (h[id(i + 1, j)] - h[id(i - 1, j)]) / (2 * S), gz = (h[id(i, j + 1)] - h[id(i, j - 1)]) / (2 * S), l = Math.hypot(gx, 1, gz);
  const face = Math.max(0, (-gx * SUN[0] + SUN[1] - gz * SUN[2]) / l);
  let clear = 1; // how far the sun's ray passes over whatever stands in its way, for a soft edge
  for (let d = 2; d < 110; d *= 1.09) clear = Math.min(clear, (h[k] + 1.5 + d * S * up - look(i + dx * d, j + dz * d)) / (3 + d * 0.35) + 0.5);
  // The big shape decides where rock shows and snow stays, not every crease.
  const wide = 3, sx = (look(i + wide, j) - look(i - wide, j)) / (2 * wide * S), sz = (look(i, j + wide) - look(i, j - wide)) / (2 * wide * S), slope = 1 - 1 / Math.hypot(sx, 1, sz), sharpest = 1 - 1 / l, patch = rough(x * 0.6 + 11, z * 0.6 + 5) - 0.5;
  const hollow = (look(i - 4, j) + look(i + 4, j) + look(i, j - 4) + look(i, j + 4)) / 4 - h[k], gully = smooth(1.5, 6, hollow);
  const rock = smooth(0.12, 0.27, slope * 0.75 + sharpest * 0.25 + patch * 0.16 + smooth(90, 230, h[k]) * 0.14 - gully * 0.06), wood = wooded(x, z) * (1 - smooth(0.13, 0.27, slope + patch * 0.08)) * (1 - smooth(92, 122, h[k] + patch * 110 - gully * 18)) * smooth(EDGE, EDGE + 40, Math.max(Math.abs(x), Math.abs(z)));
  // Snow: more of it higher up, none on the steep faces, long tongues of it down the gullies, and it lasts where the sun does not get to.
  const line = 205 - 62 * gully + patch * 90 + face * 40;
  const snow = smooth(line, line + 46, h[k]) * (1 - smooth(0.24, 0.36, slope * 0.6 + sharpest * 0.4 - gully * 0.12));
  out[k * 3] = Math.max(0, Math.min(1, clear)) * face * 255; out[k * 3 + 1] = (wood > 0.3 || rock < 0.001 ? 0.4 * (1 - wood) : 0.4 + 0.6 * rock) * 255; out[k * 3 + 2] = snow * 255;
}
// The mesh is coarser than this picture: past the hills the light is smoothed a little, or it crawls over shapes that are not there. Nothing is ever seen behind the mountains.
const lit = Float32Array.from({ length: N * N }, (_, k) => out[k * 3]);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const k = id(i, j), r = Math.hypot(at(i), at(j)); let sum = 0, all = 0;
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const w = Math.exp(-(a * a + b * b) / 1.5); sum += w * lit[id(i + a, j + b)]; all += w; }
  if (r > 700) out[k * 3] = sum / all;
  if (r > FAR + 20) { out[k * 3] = 120; out[k * 3 + 1] = 200; out[k * 3 + 2] = 0; }
}
writeFileSync('/tmp/land.raw', out);
console.log('highest', h.reduce((a, b) => Math.max(a, b)));
