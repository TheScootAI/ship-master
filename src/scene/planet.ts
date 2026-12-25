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

// Everything is in units of the picture's height.
const R = 2.3, TOP = 0.42;
/** Where the planet's edge is at a sideways position (0 to 1), as a fraction of the height. */
export const horizonAt = (x: number, aspect: number) => TOP + R - Math.sqrt(R * R - ((x - 0.5) * aspect) ** 2);

/** The surface seen from orbit at dusk, painted small and soft on purpose. */
export class PlanetPainter {
  readonly canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private planet = document.createElement('canvas');
  private pg: CanvasRenderingContext2D;
  private stars: number[][];
  /** Per pixel of the globe: index, texture u and v, sunlight, air at the rim, edge opacity. */
  private globe: Float32Array;

  constructor(readonly w = 512, readonly h = 256) {
    this.canvas.width = this.planet.width = w;
    this.canvas.height = this.planet.height = h;
    this.g = this.canvas.getContext('2d')!;
    this.pg = this.planet.getContext('2d')!;
    const r = new Rng(5);
    this.stars = Array.from({ length: 130 }, () => [r.next() * w, r.next() * h * 0.5, r.next()]);
    const px: number[] = [];
    for (let y = Math.floor(h * (TOP - 0.02)); y < h; y++) for (let x = 0; x < w; x++) {
      const nx = (x - w / 2) / h / R, ny = (y / h - TOP - R) / R;
      const rr = nx * nx + ny * ny;
      if (rr > 1) continue;
      const nz = Math.sqrt(1 - rr);
      px.push((y * w + x) * 4, nx * 520, Math.atan2(nz, -ny) * 420, Math.max(0.08, Math.min(1.1, 0.42 + nx * 1.15 + nz * 0.1)), Math.exp(-nz * 5.5), 255 * Math.min(1, (1 - rr) * h * 1.6));
    }
    this.globe = Float32Array.from(px);
  }

  paint(spin: number): void {
    const { g, pg, w, h } = this;
    const img = pg.createImageData(w, h), d = img.data, q = this.globe;
    for (let n = 0; n < q.length; n += 6) {
      const i = q[n], u = q[n + 1], v = q[n + 2], rim = q[n + 4];
      const at = (t: Float32Array, du: number, dv: number) => t[((v + dv) & (N - 1)) * N + ((u + du) & (N - 1))];
      const l = at(land, 0, -spin * 5), ridge = l - at(land, 2, -spin * 5 + 1);
      const cl = smooth(0.5, 0.74, at(cloud, 40, -spin * 8));
      const sun = q[n + 3] * (1 + ridge * 6);
      const dry = smooth(0.42, 0.62, l);
      const mix = (lo: number, hi: number, white: number, air: number) => ((lo + (hi - lo) * dry) * (1 - cl) + white * cl) * sun + air * rim;
      d[i] = mix(20, 118, 150, 70);
      d[i + 1] = mix(32, 88, 150, 128);
      d[i + 2] = mix(38, 62, 138, 122);
      d[i + 3] = q[n + 5];
    }
    pg.putImageData(img, 0, 0);

    const sky = g.createLinearGradient(0, 0, 0, h * TOP);
    sky.addColorStop(0, '#020507'); sky.addColorStop(0.55, '#050f13'); sky.addColorStop(1, '#0f2d2f');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (const [x, y, b] of this.stars) { g.fillStyle = `rgba(230,244,240,${(0.1 + b * 0.7) * (1 - y / h / 0.55)})`; g.fillRect(x, y, 1, 1); }
    const cy = (TOP + R) * h, air = g.createRadialGradient(w / 2, cy, R * h * 0.99, w / 2, cy, R * h * 1.1);
    air.addColorStop(0, 'rgba(150,214,196,.7)'); air.addColorStop(0.12, 'rgba(58,124,118,.42)'); air.addColorStop(1, 'rgba(40,100,100,0)');
    g.fillStyle = air; g.fillRect(0, 0, w, h);
    g.drawImage(this.planet, 0, 0);
  }
}
