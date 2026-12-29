// Makes src/light/hangar.bin, the light that shows in every shiny thing on board: node tools/bake-light.mjs empty_warehouse_01_1k.hdr
// The picture is "Empty Warehouse 01" by Poly Haven (CC0). https://polyhaven.com/a/empty_warehouse_01
// 256 by 128, three bytes a dot, each the fourth root of the light, so that lamps can be far brighter than white.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { FloatType } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const W = 256, H = 128, MEAN = 0.075, TOP = 24;
const loader = new HDRLoader(); loader.setDataType(FloatType);
const file = readFileSync(process.argv[2]), { data, width, height } = loader.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const step = width / W, wide = data.length / (width * height), light = new Float32Array(W * H * 3);
let sum = 0, all = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const up = (y + 0.5) / H, deck = up > 0.5 ? 1 - 0.68 * Math.min(1, (up - 0.5) / 0.06) : 1, tint = up > 0.5 ? [0.86, 0.98, 1.12] : [0.98, 1, 1.03]; // concrete becomes a dark steel deck
  for (let c = 0; c < 3; c++) {
    let v = 0;
    for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) v += data[((y * step + j) * width + x * step + i) * wide + c];
    v = (v / step / step) * deck * tint[c];
    light[(y * W + x) * 3 + c] = v;
  }
}
const cap = 60; // the sun through one window would sparkle on everything
for (let y = 0; y < H; y++) { const q = Math.sin(((y + 0.5) / H) * Math.PI); for (let i = y * W * 3; i < (y + 1) * W * 3; i++) { light[i] = Math.min(cap, light[i]); sum += q * light[i]; all += q; } }
const k = MEAN / (sum / all), out = Buffer.alloc(W * H * 3);
for (let i = 0; i < out.length; i++) out[i] = Math.round(255 * Math.min(1, (light[i] * k) / TOP) ** 0.25);
mkdirSync('src/light', { recursive: true });
writeFileSync('src/light/hangar.bin', out);
console.log('scale', k, 'brightest', Math.max(...light) * k);
