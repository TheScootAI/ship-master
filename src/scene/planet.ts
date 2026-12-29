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
const land = noiseTexture(11);
const cloud = noiseTexture(29);
export const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

type Rgb = [number, number, number];
/** The colors of a planet: low ground or sea, high ground, clouds, and the air at its rim. `clouds` is how much there is of them, and `glow` how much the low ground shines by itself. */
export interface Look { low: Rgb; high: Rgb; cloud: Rgb; air: Rgb; clouds?: number; glow?: number }
const PLAIN: Look = { low: [20, 32, 38], high: [118, 88, 62], cloud: [150, 150, 138], air: [70, 128, 122] };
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

const rgb = (c: Rgb, k: number, a: number) => `rgba(${c.map((v) => Math.min(255, v * k) | 0)},${a})`;

/** The surface seen from orbit at dusk, painted small and soft on purpose. */
export class PlanetPainter {
  look = PLAIN;
  readonly canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private planet = document.createElement('canvas');
  private pg: CanvasRenderingContext2D;
  private stars: number[][];
  /** Per pixel of the globe: index, texture u and v, sunlight, air at the rim, edge opacity. */
  private globe: Float32Array;

  /** `deep` is how far down the picture goes, in heights: 1 is what the windows show from the seat, and more is for a look down from the glass. */
  constructor(deep = 1, readonly w = 512, readonly h = 256) {
    const rows = this.planet.height = this.canvas.height = Math.round(h * deep);
    this.canvas.width = this.planet.width = w;
    this.g = this.canvas.getContext('2d')!;
    this.pg = this.planet.getContext('2d')!;
    const r = new Rng(5);
    this.stars = Array.from({ length: 130 }, () => [r.next() * w, r.next() * h * 0.5, r.next()]);
    const px: number[] = [];
    for (let y = Math.floor(h * (TOP - 0.02)); y < rows; y++) for (let x = 0; x < w; x++) {
      const nx = (x - w / 2) / h / R, ny = (y / h - TOP - R) / R;
      const rr = nx * nx + ny * ny;
      if (rr > 1) continue;
      const nz = Math.sqrt(1 - rr);
      px.push((y * w + x) * 4, nx * 520, Math.atan2(nz, -ny) * 420, Math.max(0.08, Math.min(1.1, 0.42 + nx * 1.15 + nz * 0.1)), Math.exp(-nz * 5.5), 255 * Math.min(1, (1 - rr) * h * 1.6));
    }
    this.globe = Float32Array.from(px);
  }

  paint(spin: number): void {
    const { g, pg, w, h } = this, rows = this.canvas.height, { low, high, cloud: white, air: rimmed, clouds = 1, glow = 0 } = this.look;
    const img = pg.createImageData(w, rows), d = img.data, q = this.globe;
    for (let n = 0; n < q.length; n += 6) {
      const i = q[n], u = q[n + 1], v = q[n + 2], rim = q[n + 4];
      const at = (t: Float32Array, du: number, dv: number) => t[((v + dv) & (N - 1)) * N + ((u + du) & (N - 1))];
      const l = at(land, 0, -spin * 5), ridge = l - at(land, 2, -spin * 5 + 1);
      const cl = clouds * smooth(0.5, 0.74, at(cloud, 40, -spin * 8));
      const sun = q[n + 3] * (1 + ridge * 6);
      const dry = glow ? smooth(0.36, 0.5, l) : smooth(0.42, 0.62, l); // lava keeps to the lowest ground
      const lit = glow * (1 - dry) * (1 - cl * 0.7) * (0.75 + ridge * 9); // lava does not wait for the sun
      for (let k = 0; k < 3; k++) d[i + k] = ((low[k] + (high[k] - low[k]) * dry) * (1 - cl) + white[k] * cl) * Math.max(sun, lit) + rimmed[k] * rim;
      d[i + 3] = q[n + 5];
    }
    pg.putImageData(img, 0, 0);

    const sky = g.createLinearGradient(0, 0, 0, h * TOP);
    sky.addColorStop(0, '#020507'); sky.addColorStop(0.55, '#050f13'); sky.addColorStop(1, rgb(rimmed, 0.24, 1));
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (const [x, y, b] of this.stars) { g.fillStyle = `rgba(230,244,240,${(0.1 + b * 0.7) * (1 - y / h / 0.55)})`; g.fillRect(x, y, 1, 1); }
    const cy = (TOP + R) * h, air = g.createRadialGradient(w / 2, cy, R * h * 0.99, w / 2, cy, R * h * 1.1);
    const veil = Math.min(1, Math.max(...rimmed) / 120); // a moon has hardly any air
    air.addColorStop(0, rgb(rimmed, 1.65, 0.7 * veil)); air.addColorStop(0.12, rgb(rimmed, 0.95, 0.42 * veil)); air.addColorStop(1, rgb(rimmed, 0.8, 0));
    g.fillStyle = air; g.fillRect(0, 0, w, rows);
    g.drawImage(this.planet, 0, 0);
  }
}
