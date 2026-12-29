import { Rng } from '../game/rng';

const N = 256; // land and cloud texture size, wraps at the edges

export function noiseTexture(seed: number): Float32Array {
  const rng = new Rng(seed);
  const out = new Float32Array(N * N);
  let amp = 0.5;
  for (let cells = 4; cells <= 64; cells *= 2, amp /= 1.9) {
    const grid = Float32Array.from({ length: cells * cells }, () => rng.next());
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const gx = (x / N) * cells, gy = (y / N) * cells;
      const x0 = gx | 0, y0 = gy | 0;
      const fx = (gx - x0) ** 2 * (3 - 2 * (gx - x0)), fy = (gy - y0) ** 2 * (3 - 2 * (gy - y0));
      const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
      const a = grid[y0 * cells + x0] * (1 - fx) + grid[y0 * cells + x1] * fx;
      const b = grid[y1 * cells + x0] * (1 - fx) + grid[y1 * cells + x1] * fx;
      out[y * N + x] += amp * (a * (1 - fy) + b * fy);
    }
  }
  return out;
}
export const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

type Rgb = [number, number, number];
/** The colors of a planet: low ground or sea, high ground, clouds, and the air at its rim. `clouds` is how much there is of them, and `glow` how much the low ground shines by itself. */
export interface Look { low: Rgb; high: Rgb; cloud: Rgb; air: Rgb; clouds?: number; glow?: number }
/** By the biome in src/data/planets.json. */
export const LOOKS: Record<string, Look> = {
  'ionic jungle': { low: [13, 24, 50], high: [38, 84, 104], cloud: [120, 140, 172], air: [62, 104, 176] },
  'ethereal jungle': { low: [38, 22, 60], high: [116, 64, 124], cloud: [164, 140, 172], air: [138, 92, 180] },
  'volcanic jungle': { low: [178, 54, 12], high: [24, 46, 32], cloud: [98, 90, 86], air: [156, 92, 58], glow: 0.75 },
  desert: { low: [104, 62, 32], high: [172, 124, 72], cloud: [176, 154, 126], air: [168, 122, 76], clouds: 0.4 },
  canyons: { low: [62, 30, 22], high: [156, 86, 50], cloud: [166, 144, 124], air: [172, 110, 82], clouds: 0.5 },
  moon: { low: [42, 42, 45], high: [124, 119, 110], cloud: [0, 0, 0], air: [34, 40, 46], clouds: 0 },
  boneyard: { low: [50, 45, 38], high: [140, 128, 104], cloud: [142, 136, 122], air: [128, 124, 106], clouds: 0.7 },
  'crimson moor': { low: [42, 15, 16], high: [136, 44, 34], cloud: [166, 138, 128], air: [178, 84, 68] },
  'scorched moor': { low: [150, 58, 14], high: [44, 34, 28], cloud: [98, 82, 72], air: [180, 98, 52], glow: 0.35 },
  magma: { low: [214, 68, 12], high: [32, 25, 26], cloud: [74, 62, 60], air: [196, 86, 42], glow: 0.9, clouds: 0.7 },
  megafactory: { low: [20, 22, 27], high: [70, 64, 62], cloud: [86, 70, 66], air: [168, 62, 46] },
  glacier: { low: [54, 82, 110], high: [160, 178, 190], cloud: [184, 192, 200], air: [118, 164, 200] },
  tundra: { low: [30, 48, 58], high: [124, 126, 108], cloud: [172, 174, 168], air: [94, 142, 154] },
  swamp: { low: [16, 30, 22], high: [64, 74, 40], cloud: [128, 138, 112], air: [94, 132, 84] },
  'acid badlands': { low: [42, 56, 18], high: [128, 118, 52], cloud: [154, 160, 98], air: [130, 158, 62] },
  plains: { low: [18, 44, 68], high: [74, 98, 48], cloud: [168, 170, 164], air: [86, 140, 174] },
};

// Everything is in units of the picture's height.
const R = 2.3, TOP = 0.42;
/** Where the planet's edge is at a sideways position (0 to 1), as a fraction of the height. */
export const horizonAt = (x: number, aspect: number) => TOP + R - Math.sqrt(R * R - ((x - 0.5) * aspect) ** 2);
