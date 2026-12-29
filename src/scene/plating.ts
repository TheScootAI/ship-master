import * as T from 'three/webgpu';
import { Fn, faceDirection, float, mix, modelWorldMatrix, normalGeometry, positionGeometry, step, texture, texture3D, vec2, vec3, vec4 } from 'three/tsl';
import { Rng } from '../game/rng';

/**
 * What makes a big machine look big: one picture of riveted, louvered, patched plating for every ship and pod in here, and two
 * ways to know what is in the shade. Neither draws anything: both are worked out once from the corners of the model.
 */

type Float = T.Node<'float'>;
type Vec3 = T.Node<'vec3'>;

const N = 512;
/** Red and green: which way the surface tips. Blue: how light the paint is, with bare edges. Alpha: how open it is, 0 deep in a seam. Repeats without a seam. */
export const plates = (() => {
  const r = new Rng(1207), high = new Float32Array(N * N), tone = new Float32Array(N * N).fill(0.5);
  const fill = (x: number, y: number, w: number, h: number, up: number, much?: number) => { for (let j = Math.max(0, y); j < Math.min(N, y + h); j++) for (let i = Math.max(0, x), at = j * N + i, end = j * N + Math.min(N, x + w); at < end; at++) { high[at] += up; if (much !== undefined) tone[at] = much; } };
  /** A raised or sunken plate with its corners cut off. */
  const slab = (x: number, y: number, w: number, h: number, up: number, cut: number, much?: number) => { for (let k = 0; k < cut; k++) { fill(x + cut - k, y + k, w - 2 * (cut - k), 1, up, much); fill(x + cut - k, y + h - 1 - k, w - 2 * (cut - k), 1, up, much); } fill(x, y + cut, w, h - 2 * cut, up, much); };
  const panel = (x: number, y: number, w: number, h: number) => {
    const t = 0.5 + (r.next() - 0.5) * 0.3 + (r.next() < 0.12 ? (r.next() < 0.6 ? -0.24 : 0.2) : 0), up = 1 + Math.floor(r.next() * 3) * 0.8, kind = r.next(), small = Math.min(w, h);
    slab(x + 1, y + 1, w - 2, h - 2, up, r.next() < 0.3 && small > 30 ? 6 : 1, t);
    if (small < 14) return;
    const rivets = (inset: number, every: number) => { for (let i = inset; i < w - inset; i += every) { fill(x + i, y + inset, 2, 2, 0.9); fill(x + i, y + h - inset - 2, 2, 2, 0.9); } for (let j = inset + every; j < h - inset - 2; j += every) { fill(x + inset, y + j, 2, 2, 0.9); fill(x + w - inset - 2, y + j, 2, 2, 0.9); } };
    if (kind < 0.3) { if (small > 24) rivets(4, 9); }
    else if (kind < 0.42 && small > 26) { // louvers
      slab(x + 6, y + 6, w - 12, h - 12, -1.2, 2, t - 0.12);
      if (w > h) for (let i = 9; i < w - 12; i += 6) fill(x + i, y + 8, 3, h - 16, 1.8, t); else for (let j = 9; j < h - 12; j += 6) fill(x + 8, y + j, w - 16, 3, 1.8, t);
    } else if (kind < 0.6 && small > 30) { // a hatch
      const a = 8 + Math.floor(r.next() * 6); slab(x + a, y + a, w - 2 * a, h - 2 * a, -1.6, 4); slab(x + a + 2, y + a + 2, w - 2 * a - 4, h - 2 * a - 4, 1.9, 4, t + (r.next() - 0.5) * 0.2); rivets(4, 13); fill(x + w / 2 - 6 | 0, y + a + 6, 12, 3, 1.2, t - 0.2);
    } else if (kind < 0.76 && small > 22) for (let i = 0, n = (w * h) / 260; i < n; i++) { // boxes and lines on it
      const long = 4 + r.next() * w * 0.4 | 0, thick = 2 + r.next() * 6 | 0, flip = r.next() < 0.5, a = flip ? thick : Math.min(long, w - 10), b = flip ? Math.min(long, h - 10) : thick; fill(x + 4 + r.next() * (w - 8 - a) | 0, y + 4 + r.next() * (h - 8 - b) | 0, a, b, 0.7 + r.next() * 1.3, t + (r.next() - 0.5) * 0.24);
    } else if (kind < 0.88 && small > 20) { // pipes along it
      for (let i = 5, n = 0; i < small - 7 && n < 5; i += 6, n++) if (w > h) fill(x + 2, y + i, w - 4, 3, 1.5, t - 0.06); else fill(x + i, y + 2, 3, h - 4, 1.5, t - 0.06);
    }
  };
  const split = (x: number, y: number, w: number, h: number, deep: number) => {
    const stop = 26 + r.next() * 90;
    if (deep > 1 && (Math.max(w, h) < stop || Math.min(w, h) < 18)) { panel(x, y, w, h); return; }
    const wide = w * (0.7 + r.next() * 0.6) > h, q = wide ? w : h, at = Math.round((q * (0.24 + r.next() * 0.52)) / 4) * 4;
    if (at < 10 || q - at < 10) { panel(x, y, w, h); return; }
    if (wide) { split(x, y, at, h, deep + 1); split(x + at, y, w - at, h, deep + 1); } else { split(x, y, w, at, deep + 1); split(x, y + at, w, h - at, deep + 1); }
  };
  split(0, 0, N, N, 0);
  // How high the neighborhood is, for the dark in the gaps and the bare metal on the edges.
  const soft = high.slice(), line = new Float32Array(N), R = 5;
  for (const [a, b] of [[1, N], [N, 1]]) for (let j = 0; j < N; j++) { let s = 0; for (let i = -R; i <= R; i++) s += soft[j * b + ((i + N) % N) * a]; for (let i = 0; i < N; i++) { line[i] = s / (2 * R + 1); s += soft[j * b + ((i + R + 1) % N) * a] - soft[j * b + ((i - R + N) % N) * a]; } for (let i = 0; i < N; i++) soft[j * b + i * a] = line[i]; }
  const d = new Uint8Array(N * N * 4), byte = (v: number) => Math.max(0, Math.min(255, v * 255));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, dx = high[y * N + ((x + N - 1) % N)] - high[y * N + ((x + 1) % N)], dy = high[((y + N - 1) % N) * N + x] - high[((y + 1) % N) * N + x], over = high[i] - soft[i];
    d[i * 4] = byte(0.5 + dx * 0.16); d[i * 4 + 1] = byte(0.5 + dy * 0.16); d[i * 4 + 2] = byte(tone[i] + Math.max(0, over - 0.35) * 0.13); d[i * 4 + 3] = byte(1 + Math.min(0, over + 0.1) * 0.55);
  }
  const t = new T.DataTexture(d, N, N);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
})();

/** The way a face looks, toward you even where you see the back of a thin plate. */
export const outside = normalGeometry.mul(faceDirection);
/** The two directions that lie in a face, whichever way it looks, for pictures laid on it: along x, y and z of the model itself. */
export const faced = Fn(() => {
  const p = positionGeometry, n = normalGeometry.abs();
  return mix(mix(p.xy, p.zy, step(n.z, n.x)), p.xz, step(n.x.max(n.z), n.y));
});
/** Plating on this spot, big plates with small ones on them: how light, how open, and the way it faces, in the world. `size` is how much of the model one picture covers, `bump` how deep the seams are, and `fine` how much there is of the small plates, and `calm` how much of all of it is painted over: at 1 it is one smooth sheet. */
export function plating(size: number, bump: Float | number = 1, fine = 1, calm = 0): { tone: Float; open: Float; normal: Vec3 } {
  const face = faced(), wide = texture(plates, face.div(size)), near = texture(plates, face.div(size * 0.29).add(0.37)), n = normalGeometry.abs();
  const tip = wide.xy.add(near.xy.mul(0.7 * fine)).sub(0.5 + 0.35 * fine).mul(bump);
  const lean = mix(mix(vec3(tip.x, tip.y, 0), vec3(0, tip.y, tip.x), step(n.z, n.x)), vec3(tip.x, 0, tip.y), step(n.x.max(n.z), n.y));
  return { tone: mix(wide.z.mul(1 - 0.38 * fine).add(near.z.mul(0.38 * fine)), float(0.56), calm), open: mix(wide.w.mul(mix(float(1), near.w, fine)), float(0.95), calm), normal: modelWorldMatrix.mul(vec4(outside.add(lean), 0)).xyz.normalize() };
}

/** How crowded it is around every place in and around a model. In red close by, in green further off. */
export interface Crowd { map: T.Data3DTexture; low: T.Vector3; size: T.Vector3; cell: number }
export function crowd(parts: T.BufferGeometry[], cell: number): Crowd {
  const box = new T.Box3(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), pad = cell * 5;
  for (const g of parts) { g.computeBoundingBox(); box.union(g.boundingBox!); }
  const low = box.min.clone().subScalar(pad), size = box.max.clone().addScalar(pad).sub(low), W = Math.ceil(size.x / cell), H = Math.ceil(size.y / cell), D = Math.ceil(size.z / cell), all = W * H * D, full = new Uint8Array(all);
  size.set(W * cell, H * cell, D * cell);
  for (const g of parts) {
    const p = g.attributes.position.array, step1 = cell * 0.8;
    for (let i = 0; i < p.length; i += 9) {
      a.set(p[i] - low.x, p[i + 1] - low.y, p[i + 2] - low.z); b.set(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]); c.set(p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]);
      const n = Math.max(1, Math.ceil(Math.max(b.length(), c.length()) / step1));
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) full[(((a.z + (b.z * u + c.z * v) / n) / cell) | 0) * W * H + (((a.y + (b.y * u + c.y * v) / n) / cell) | 0) * W + (((a.x + (b.x * u + c.x * v) / n) / cell) | 0)] = 1;
    }
  }
  // What the outside cannot reach is solid.
  const todo = new Int32Array(all); let left = 1; full[0] = 2;
  const S = W * H, visit = (j: number) => { if (full[j] === 0) { full[j] = 2; todo[left++] = j; } }; // a step past the end of a row lands in the next one, which is empty air as well: nothing of the model comes near the rim
  while (left) { const i = todo[--left]; visit(i - 1); visit(i + 1); visit(i - W); visit(i + W); visit(i - S); visit(i + S); }
  const near = new Float32Array(all); for (let i = 0; i < all; i++) near[i] = full[i] === 2 ? 0 : 1;
  const blur = (v: Float32Array, R: number) => {
    const line = new Float32Array(Math.max(W, H, D));
    for (const [n, s, m, sm, o, so] of [[W, 1, H, W, D, W * H], [H, W, W, 1, D, W * H], [D, W * H, W, 1, H, W]]) for (let q = 0; q < o; q++) for (let k = 0; k < m; k++) {
      const at = q * so + k * sm; let sum = 0;
      for (let i = 0; i <= Math.min(R, n - 1); i++) sum += v[at + i * s];
      for (let i = 0; i < n; i++) { line[i] = sum / (2 * R + 1); if (i + R + 1 < n) sum += v[at + (i + R + 1) * s]; if (i - R >= 0) sum -= v[at + (i - R) * s]; }
      for (let i = 0; i < n; i++) v[at + i * s] = line[i];
    }
  };
  blur(near, 1); const wide = near.slice(); blur(wide, 3);
  const d = new Uint8Array(all * 2); for (let i = 0; i < all; i++) { d[i * 2] = near[i] * 255; d[i * 2 + 1] = wide[i] * 255; }
  const map = new T.Data3DTexture(d, W, H, D);
  map.format = T.RGFormat; map.minFilter = map.magFilter = T.LinearFilter; map.unpackAlignment = 1; map.needsUpdate = true;
  return { map, low, size, cell };
}
/** How much of the sky this spot sees, 0 to 1. */
export function unshut(k: Crowd, p: Vec3 = positionGeometry, n: Vec3 = outside): Float {
  const at = (far: number) => texture3D(k.map, p.add(n.mul(far * k.cell)).sub(vec3(k.low.x, k.low.y, k.low.z)).div(vec3(k.size.x, k.size.y, k.size.z)));
  return at(1.7).x.mul(-1.5).add(1.18).clamp(0, 1).mul(at(3.6).y.mul(-1.9).add(1.35).clamp(0.12, 1));
}
/** A soft shadow of a model on itself, for a sun that may come from anywhere. `sun` is seen from the model. */
export function ownShade(k: Crowd, sun: Vec3): Float {
  let out: Float = float(1);
  for (const far of [2.6, 5, 9, 15]) out = out.mul(texture3D(k.map, positionGeometry.add(outside.mul(1.4 * k.cell)).add(sun.mul(far * k.cell)).sub(vec3(k.low.x, k.low.y, k.low.z)).div(vec3(k.size.x, k.size.y, k.size.z))).x.mul(-1.7).add(1.12).clamp(0, 1)) as Float;
  return out;
}

/** What a far sun sees of a model that never turns: for every line of light how far it gets. */
export interface Sunlit { map: T.DataTexture; right: T.Vector3; up: T.Vector3; sun: T.Vector3; mid: T.Vector2; half: T.Vector2; W: number; H: number }
export function sunlit(g: T.BufferGeometry, sun: T.Vector3, W = 1024): Sunlit {
  // The long side of the ship goes along the long side of the picture.
  const right = new T.Vector3(0, 0, 1).addScaledVector(sun, -sun.z).normalize(), up = new T.Vector3().crossVectors(sun, right), p = g.attributes.position.array, n = p.length / 3, q = new Float32Array(p.length);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < n; i++) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], a = x * right.x + y * right.y + z * right.z, b = x * up.x + y * up.y + z * up.z; q[i * 3] = a; q[i * 3 + 1] = b; q[i * 3 + 2] = x * sun.x + y * sun.y + z * sun.z; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; }
  const mid = new T.Vector2((x0 + x1) / 2, (y0 + y1) / 2), half = new T.Vector2((x1 - x0) / 2 + 0.1, (y1 - y0) / 2 + 0.1), H = Math.max(64, Math.round((W * half.y) / half.x / 8) * 8), far = new Float32Array(W * H).fill(-100);
  for (let i = 0; i < n; i++) { q[i * 3] = ((q[i * 3] - mid.x) / half.x * 0.5 + 0.5) * W - 0.5; q[i * 3 + 1] = ((q[i * 3 + 1] - mid.y) / half.y * 0.5 + 0.5) * H - 0.5; }
  for (let i = 0; i < q.length; i += 9) {
    const ax = q[i], ay = q[i + 1], az = q[i + 2], bx = q[i + 3] - ax, by = q[i + 4] - ay, cx = q[i + 6] - ax, cy = q[i + 7] - ay, det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-6 || det < 0) continue; // the side in the shade is behind the side in the sun
    const dzb = q[i + 5] - az, dzc = q[i + 8] - az, zx = (dzb * cy - dzc * by) / det, zy = (dzc * bx - dzb * cx) / det;
    const top = Math.max(0, Math.ceil(Math.min(ay, ay + by, ay + cy))), end = Math.min(H - 1, Math.floor(Math.max(ay, ay + by, ay + cy)));
    for (let y = top; y <= end; y++) {
      let l = 1e9, r = -1e9, t = by === 0 ? -1 : (y - ay) / by, v = ax + bx * t; if (t >= 0 && t <= 1) { l = r = v; }
      t = cy === 0 ? -1 : (y - ay) / cy; v = ax + cx * t; if (t >= 0 && t <= 1) { if (v < l) l = v; if (v > r) r = v; }
      t = cy === by ? -1 : (y - ay - by) / (cy - by); v = ax + bx + (cx - bx) * t; if (t >= 0 && t <= 1) { if (v < l) l = v; if (v > r) r = v; }
      for (let x = Math.max(0, Math.ceil(l)), xe = Math.min(W - 1, Math.floor(r)), z = az + (x - ax) * zx + (y - ay) * zy; x <= xe; x++, z += zx) if (z > far[y * W + x]) far[y * W + x] = z;
    }
  }
  const d = new Uint16Array(W * H); for (let i = 0; i < d.length; i++) d[i] = T.DataUtils.toHalfFloat(Math.max(-60, far[i]));
  const map = new T.DataTexture(d, W, H, T.RedFormat, T.HalfFloatType); map.minFilter = map.magFilter = T.NearestFilter; map.needsUpdate = true;
  return { map, right, up, sun, mid, half, W, H };
}
/** 1 in the sun and 0 in the shade. `p` is a place as the model measures it. */
export function inSun(k: Sunlit, p: Vec3): Float {
  const v = (q: T.Vector3) => vec3(q.x, q.y, q.z), at = vec2(p.dot(v(k.right)).sub(k.mid.x).div(k.half.x), p.dot(v(k.up)).sub(k.mid.y).div(k.half.y)).mul(0.5).add(0.5), deep = p.dot(v(k.sun)).add(0.022);
  // Four places in a turned square, each smoothed over its own four corners by hand: a depth cannot be blended first and compared after.
  const size = vec2(k.W, k.H), q = at.mul(size).sub(0.5), f = q.fract(), base = q.floor().add(0.5).div(size), hit = (x: number, y: number): Float => step(texture(k.map, base.add(vec2(x / k.W, y / k.H))).x, deep);
  const row = (y: number) => mix(hit(0, y), hit(1, y), f.x);
  return mix(row(0), row(1), f.y);
}

type P3 = [number, number, number];
type Paint = readonly [number, number, number, number];
/** Many small plates in one go. A press stands on a face: `u` and `v` lie in it, and the plates grow out of it. */
export class Press {
  private at: number[] = []; private coat: number[] = [];
  private o = new T.Vector3(); private u = new T.Vector3(); private v = new T.Vector3(); private n = new T.Vector3(); private flip = false;
  constructor(private r: Rng) {}
  face(o: P3, u: P3, v: P3, out: P3): this { this.o.set(...o); this.u.set(...u).normalize(); this.v.set(...v).normalize(); this.n.crossVectors(this.u, this.v); this.flip = this.n.dot(new T.Vector3(...out)) < 0; if (this.flip) this.n.negate(); return this; }
  /** One plate from (x, y), with its edges sloping in by `edge`. */
  plate(x: number, y: number, w: number, h: number, low: number, high: number, paint: Paint, edge = 0.008): void {
    const e = Math.min(edge, w * 0.3, h * 0.3), { o, u, v, n } = this, c = [[x, y, low], [x + w, y, low], [x + w, y + h, low], [x, y + h, low], [x + e, y + e, high], [x + w - e, y + e, high], [x + w - e, y + h - e, high], [x + e, y + h - e, high]].map(([a, b, d]) => [o.x + u.x * a + v.x * b + n.x * d, o.y + u.y * a + v.y * b + n.y * d, o.z + u.z * a + v.z * b + n.z * d]);
    for (const [i, j, k, l] of [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) for (const m of this.flip ? [i, k, j, i, l, k] : [i, j, k, i, k, l]) { this.at.push(...c[m]); this.coat.push(...paint); }
  }
  /** A stretch of armor, w by h with its middle in the middle of the face: plates of every size, a few of them missing or full of machinery. */
  clad(w: number, h: number, paints: Paint[], { size = 0.4, thick = 0.02, gap = 0.012, holes = 0.12, dark = [0.03, 0.032, 0.036, 0.3] as Paint } = {}): this {
    const { r } = this, go = (x: number, y: number, a: number, b: number): void => {
      const stop = size * (0.5 + r.next() * 1.1);
      if (Math.max(a, b) > stop && Math.min(a, b) > size * 0.2) { const wide = a * (0.75 + r.next() * 0.5) > b, k = 0.28 + r.next() * 0.44; if (wide) { go(x, y, a * k, b); go(x + a * k, y, a * (1 - k), b); } else { go(x, y, a, b * k); go(x, y + b * k, a, b * (1 - k)); } return; }
      const paint = paints[Math.floor(r.next() * paints.length)], up = thick * (0.5 + r.next() * 1.2), g = gap / 2;
      if (r.next() < holes) { for (let i = 0; i < 7; i++) { const c = a * (0.12 + r.next() * 0.4), d = b * (0.1 + r.next() * 0.35); this.plate(x + g + r.next() * (a - c - gap), y + g + r.next() * (b - d - gap), c, d, 0, thick * (0.3 + r.next() * 1.4), i % 3 ? dark : paint, 0.003); } return; }
      this.plate(x + g, y + g, a - gap, b - gap, 0, up, paint);
      if (r.next() < 0.3) this.plate(x + a * 0.2, y + b * 0.25, a * 0.5, b * 0.4, up, up + thick * 0.5, paint, 0.005); else if (r.next() < 0.3 && Math.min(a, b) > size * 0.25) for (let i = 0; i < 4; i++) this.plate(x + a * 0.2, y + b * (0.24 + i * 0.14), a * 0.6, b * 0.07, up, up + thick * 0.4, dark, 0.002);
    };
    go(-w / 2, -h / 2, w, h); return this;
  }
  done(): T.BufferGeometry { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.at, 3)); g.computeVertexNormals(); g.setAttribute('skin', new T.Float32BufferAttribute(this.coat, 4)); return g; }
}
