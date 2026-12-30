import * as T from 'three/webgpu';
import { normalLocal, Fn, float, mix, normalView, positionLocal, positionViewDirection, positionWorld, reflectVector, smoothstep, texture, uniform, userData, uv, vec2, vec3 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { mottle } from './daylight';
import type { Person } from './crew';
import { cloth, weave } from './outdoors';
import { Batch, coating, type Coat } from './paint';
import type { Palette } from './people';

// A diver from the front and from close by: armor, helmet, rifle and all. In meters, feet at zero, facing +z.
// Every part of the body is a form, a tube that changes from height to height, and the armor is laid onto those.

const TAU = Math.PI * 2;
/** Height, half the width, how far to the front and to the back, how boxy (2 is round), and how far off the middle, sideways and to the front. */
type Row = [y: number, wide: number, front: number, back: number, boxy?: number, x?: number, z?: number];
type Edge = number | ((k: number) => number);
const edge = (e: Edge, k: number) => (typeof e === 'number' ? e : e(k));

class Form {
  constructor(private rows: Row[]) { if (rows[0][0] > rows.at(-1)![0]) rows.reverse(); }
  /** Smooth through the rows. */
  private at(y: number): number[] {
    const { rows } = this;
    let i = 0; while (i < rows.length - 2 && rows[i + 1][0] < y) i++;
    const full = (r: Row) => [r[0], r[1], r[2], r[3], r[4] ?? 2.3, r[5] ?? 0, r[6] ?? 0], [p, a, b, q] = [rows[Math.max(0, i - 1)], rows[i], rows[i + 1], rows[Math.min(rows.length - 1, i + 2)]].map(full);
    const h = b[0] - a[0], k = Math.max(0, Math.min(1, (y - a[0]) / h));
    return a.map((v, n) => {
      const m0 = p === a ? (b[n] - v) : ((b[n] - p[n]) / (b[0] - p[0])) * h, m1 = q === b ? (b[n] - v) : ((q[n] - v) / (q[0] - a[0])) * h, k2 = k * k, k3 = k2 * k;
      return (2 * k3 - 3 * k2 + 1) * v + (k3 - 2 * k2 + k) * m0 + (3 * k2 - 2 * k3) * b[n] + (k3 - k2) * m1;
    });
  }
  /** A point of the surface: `a` is 0 in front, a quarter turn at +x, and `lift` is how far over it. */
  point(y: number, a: number, lift = 0): number[] {
    const [, wide, front, back, boxy, x, z] = this.at(y), e = 2 / boxy, s = Math.sin(a), c = Math.cos(a), pow = (v: number) => Math.sign(v) * Math.abs(v) ** e;
    return [x + pow(s) * (wide + lift), y, z + pow(c) * ((c > 0 ? front : back) + lift)];
  }
  private skin(grid: number[][][], crease: number): T.BufferGeometry {
    const out: number[] = [];
    for (let i = 1; i < grid.length; i++) for (let k = 1; k < grid[i].length; k++) out.push(...grid[i - 1][k - 1], ...grid[i - 1][k], ...grid[i][k - 1], ...grid[i - 1][k], ...grid[i][k], ...grid[i][k - 1]);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(out), 3));
    return toCreasedNormals(g, crease);
  }
  /** All around it, from one height to another. */
  tube(from: number, to: number, rows = 10, sides = 28, lift = 0): T.BufferGeometry {
    return this.skin(Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: sides + 1 }, (_, i) => this.point(from + ((to - from) * j) / rows, (i / sides) * TAU, lift))), 1);
  }
  /** A ring with an edge above and below. */
  ring(from: number, to: number, lift: number, sides = 32, soft = 0.004): T.BufferGeometry {
    const rows: [number, number][] = [[from, -0.004], [from, lift - soft], [from + soft, lift], [to - soft, lift], [to, lift - soft], [to, -0.004]];
    return this.skin(rows.map(([y, l]) => Array.from({ length: sides + 1 }, (_, i) => this.point(y, (i / sides) * TAU, l))), 0.5);
  }
  /** A plate of armor that follows it, between two heights and two angles. The angles can change on the way up: `k` is 0 below and 1 above. */
  plate(low: Edge, high: Edge, left: Edge, right: Edge, lift: number, { soft = 0.005, n = 9, m = 9, under = -0.004, puff = 0 }: { soft?: number; n?: number; m?: number; /** How deep its sides go. */ under?: number; /** How much rounder than what is under it. */ puff?: number } = {}): T.BufferGeometry {
    const along = (n: number) => [0, 0, ...Array.from({ length: n + 1 }, (_, i) => i / n), 1, 1], ups = along(n), sides = along(m);
    const grid = ups.map((v, j) => sides.map((u, i) => {
      const rim = j === 0 || i === 0 || j === ups.length - 1 || i === sides.length - 1, second = !rim && (j === 1 || i === 1 || j === ups.length - 2 || i === sides.length - 2);
      const lo = edge(low, u), hi = edge(high, u), l = edge(left, v), r = edge(right, v), y0 = lo + (hi - lo) * v, a0 = l + (r - l) * u, mid = this.at(y0), size = Math.max(0.02, (mid[1] + mid[2]) / 2);
      // The two outer rows are the side and the bevel.
      const inset = rim || second ? 0 : soft, y = Math.max(Math.min(lo, hi) + (v < 0.5 ? inset : 0), Math.min(Math.max(lo, hi) - (v > 0.5 ? inset : 0), y0)), a = Math.max(l + inset / size, Math.min(r - inset / size, a0));
      return this.point(y, a, rim ? under : second ? lift - soft : lift + puff * Math.sin(Math.PI * v) * Math.sin(Math.PI * u));
    }));
    return this.skin(grid, 0.55);
  }
}

const place = (g: T.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
const box = (w: number, h: number, d: number, r = 0.006) => { const g = new RoundedBoxGeometry(w, h, d, Math.min(w, h, d) < 0.04 ? 1 : 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)); g.deleteAttribute('uv'); return g; };
const pin = (r: number, long: number, r2 = r, sides = 18) => { const g = new T.CylinderGeometry(r2, r, long, sides); g.deleteAttribute('uv'); return g; };
const ball = (r: number, sx = 1, sy = 1, sz = 1) => { const g = new T.SphereGeometry(r, 20, 14).scale(sx, sy, sz); g.deleteAttribute('uv'); return g; };
const pill = (r: number, long: number) => { const g = new T.CapsuleGeometry(r, long, 5, 12); g.deleteAttribute('uv'); return g; };

/** The part of the cape that goes around the neck: two thick rolls of cloth, lower in front. */
let rolled: T.BufferGeometry | null = null;
const cowl = () => rolled ??= (() => {
  const AROUND = 72, OVER = 22, at: number[] = [], index: number[] = [];
  for (let j = 0; j <= OVER; j++) for (let i = 0; i <= AROUND; i++) {
    const a = (i / AROUND) * TAU, v = j / OVER, s = Math.sin(a), c = Math.cos(a), crease = 0.006 * Math.sin(a * 5 + v * 7) + 0.005 * Math.sin(a * 13 - v * 11 + 1) * v, roll = Math.abs(Math.sin(v * Math.PI * 2)) * 0.013 * (1 + 0.45 * Math.sin(a * 3 + 0.6));
    const r = 0.108 + 0.082 * v ** 1.2 + roll + crease * v; at.push(s * r * (1 + 0.16 * v), 0.488 - 0.078 * v ** 1.5 - 0.03 * v * Math.max(0, c) - 0.022 * v * Math.abs(s) + 0.4 * roll, c * r * (c > 0 ? 0.98 + 0.02 * v : 1.06));
    if (i && j) { const n = AROUND + 1, q = j * n + i; index.push(q - n - 1, q - 1, q - n, q - n, q - 1, q); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
})();
const scarf = (hue: T.Node<'vec3'>): T.Material => {
  const m = new T.MeshStandardNodeMaterial({ roughness: 0.94, metalness: 0, side: T.DoubleSide }), p = positionLocal, worn = texture(mottle, p.xy.add(p.zy).mul(2.6)).r;
  m.colorNode = hue.mul(0.13).add(0.004).mul(worn.mul(0.8).add(0.5)).mul(p.x.mul(1500).sin().mul(p.y.mul(1500).sin()).mul(0.1).add(0.95));
  return m;
};

export type HelmetKind = 'classic' | 'brim' | 'ace' | 'kodiak';
export interface Outfit { plate: number; second: number; trim: number; suit: number; helmet: HelmetKind; visor: [number, number, number]; /** What they carry on the chest. */ rig: 'pouches' | 'shells' | 'plain' | 'none'; /** Round ones, stacked ones, or a big one on the left. */ pads: 'round' | 'stacked' | 'guard'; /** Plates on the legs, or just trousers with pockets. */ legs: 'plates' | 'cloth'; coat?: boolean; crest?: boolean; size?: number }
const KODIAK_RED: [number, number, number] = [1.7, 0.13, 0.05];
/** What everybody wears. The cape has the color of their place in the squad. */
export const OUTFITS: Record<string, Outfit> = {
  Axeboy: { plate: 0x9a9d9e, second: 0x666c6f, trim: 0xd2bd35, suit: 0xd2d3d2, helmet: 'kodiak', visor: KODIAK_RED, rig: 'none', pads: 'round', legs: 'plates' },
  Almo: { plate: 0xb3ac9a, second: 0x9aa0a0, trim: 0x4678b8, suit: 0x1c2023, helmet: 'brim', visor: [1.5, 0.12, 0.08], rig: 'plain', pads: 'stacked', legs: 'plates' },
  UncleBob: { plate: 0x5f6644, second: 0x44472f, trim: 0xc7a44a, suit: 0x24231c, helmet: 'brim', visor: [1.2, 0.5, 0.1], rig: 'shells', pads: 'round', legs: 'cloth', coat: true, size: 1.02 },
  Ballgame68: { plate: 0x55646f, second: 0x2c343a, trim: 0xd9dcd8, suit: 0x16181b, helmet: 'classic', visor: [0.15, 0.7, 1.5], rig: 'shells', pads: 'guard', legs: 'plates' },
  'Firo-Argent': { plate: 0x9aa1a5, second: 0x2f3338, trim: 0xd19a26, suit: 0x1a1a1f, helmet: 'ace', visor: [1.1, 0.8, 0.4], rig: 'plain', pads: 'stacked', legs: 'plates', coat: true, crest: true },
  Fibi: { plate: 0xbab6ab, second: 0x33373b, trim: 0xe2632a, suit: 0x1b1d20, helmet: 'ace', visor: [0.5, 1, 1.2], rig: 'pouches', pads: 'guard', legs: 'cloth', size: 0.95 },
};

// Under the armor.
const TORSO = new Form([[-0.1, 0.148, 0.108, 0.104], [0.02, 0.157, 0.114, 0.104], [0.14, 0.169, 0.122, 0.114], [0.27, 0.183, 0.13, 0.125], [0.36, 0.188, 0.123, 0.122], [0.425, 0.15, 0.097, 0.1], [0.468, 0.09, 0.075, 0.083], [0.5, 0.066, 0.064, 0.072], [0.6, 0.06, 0.06, 0.066]]);
const PELVIS = new Form([[-0.16, 0.12, 0.085, 0.095], [-0.08, 0.158, 0.108, 0.125], [0, 0.163, 0.115, 0.122], [0.1, 0.15, 0.11, 0.106]]);
const UPPER = new Form([[0.02, 0.055, 0.058, 0.058], [-0.06, 0.06, 0.063, 0.062], [-0.17, 0.054, 0.058, 0.056], [-0.29, 0.045, 0.047, 0.047]]), FORE = new Form([[0.02, 0.046, 0.046, 0.048], [-0.07, 0.053, 0.053, 0.053], [-0.18, 0.043, 0.044, 0.042], [-0.27, 0.034, 0.036, 0.034]]);
const SHOULDER = new Form([[0.095, 0.001, 0.001, 0.001], [0.086, 0.046, 0.05, 0.05, 2.8], [0.062, 0.073, 0.082, 0.082, 3], [0.01, 0.083, 0.094, 0.094, 3.1], [-0.06, 0.081, 0.09, 0.09, 3], [-0.12, 0.072, 0.08, 0.08, 2.8]]);
const THIGH = new Form([[0.05, 0.088, 0.09, 0.1], [-0.08, 0.092, 0.098, 0.1], [-0.25, 0.079, 0.085, 0.082], [-0.39, 0.063, 0.066, 0.064], [-0.46, 0.06, 0.064, 0.06]]), SHIN = new Form([[0.03, 0.059, 0.062, 0.062], [-0.1, 0.061, 0.058, 0.077], [-0.24, 0.051, 0.05, 0.062], [-0.36, 0.043, 0.047, 0.05], [-0.44, 0.045, 0.05, 0.052]]);
const FACE = new Form([[0.0, 0.05, 0.07, 0.06, 2.5], [0.03, 0.074, 0.1, 0.086, 2.6], [0.08, 0.098, 0.121, 0.112, 2.6], [0.14, 0.107, 0.125, 0.128, 2.5], [0.195, 0.104, 0.117, 0.126, 2.4], [0.242, 0.082, 0.09, 0.102, 2.2], [0.27, 0.05, 0.054, 0.062, 2], [0.285, 0.001, 0.001, 0.001, 2]]);
const BRIM = new Form([[0.15, 0.142, 0.176, 0.165, 2.1], [0.172, 0.126, 0.146, 0.148, 2.2], [0.2, 0.119, 0.133, 0.14, 2.3], [0.245, 0.099, 0.108, 0.119, 2.2], [0.282, 0.06, 0.065, 0.074, 2], [0.3, 0.001, 0.001, 0.001, 2]]);
const FOOT = new Form([[-0.1, 0.04, 0.045, 0.05, 3], [-0.06, 0.047, 0.045, 0.062, 3], [0.06, 0.052, 0.045, 0.044, 3], [0.15, 0.049, 0.045, 0.02, 3], [0.185, 0.032, 0.04, 0.001, 3]]); // lies down: its height is how far ahead

/** Where the joints are, and how long each piece is. */
const RIG = { hips: 0.985, chest: 0.1, head: 0.462, shoulder: [0.226, 0.37, -0.005], arm: [0.29, 0.265], hip: [0.1, -0.05, 0], leg: [0.44, 0.425], ankle: 0.07 } as const;

/** The dark things: grips, straps, soles. */
const BLACK: Coat = { hex: 0x121415, rough: 0.55, metal: 0.25 }, STEEL: Coat = { hex: 0x8e9698, rough: 0.32, metal: 0.85, worn: 0.4 };

function helmetParts(kind: HelmetKind, o: Outfit, b: Batch, glass: Batch): void {
  const own: Coat = { hex: o.plate, rough: 0.36, metal: 0.35, scale: 0.35 }, second: Coat = { hex: o.second, rough: 0.42, metal: 0.45, scale: 0.35 }, trim: Coat = { hex: o.trim, rough: 0.45, metal: 0.2, scale: 0.35 }, shine: Coat = { hex: 0xffffff };
  const both = (f: (s: number) => T.BufferGeometry[]) => [...f(1), ...f(-1)], span = (s: number, a: number, c: number): [number, number] => (s > 0 ? [a, c] : [-c, -a]);
  const ear = (s: number, r: number) => [place(pin(r, 0.022, r * 0.92, 28), s * 0.112, 0.128, -0.004, 0, 0, -s * Math.PI / 2)];
  b.add(BLACK, FACE.tube(0.0, 0.05, 4, 32, -0.003)); // the neck goes in here
  if (kind === 'kodiak') kodiakParts(b, glass);
  else if (kind === 'classic') {
    b.add(own, FACE.tube(0.03, 0.284, 22, 44));
    b.add(BLACK, FACE.plate(0.104, 0.179, -1.32, 1.32, 0.0025, { n: 4, m: 20, soft: 0.002 })); // what the visor sits in
    glass.add(shine, FACE.plate((k) => 0.112 + 0.01 * Math.abs(k * 2 - 1) ** 2, 0.171, -1.22, 1.22, 0.007, { n: 6, m: 26, soft: 0.003 }));
    b.add(second, FACE.plate(0.17, (k) => 0.194 - 0.006 * Math.abs(k * 2 - 1), -1.38, 1.38, 0.018, { n: 3, m: 22, soft: 0.004 })); // a brow
    b.add(own, FACE.plate((k) => 0.012 + 0.028 * Math.abs(k * 2 - 1), (k) => 0.1 + 0.014 * Math.abs(k * 2 - 1), -0.92, 0.92, 0.019, { n: 6, m: 14 })); // the jaw
    b.add(second, FACE.plate(0.03, 0.086, -0.34, 0.34, 0.03, { n: 4, m: 6 }));
    b.add(BLACK, ...[0, 1, 2].map((i) => FACE.plate(0.04 + i * 0.0145, 0.047 + i * 0.0145, -0.24, 0.24, 0.0315, { n: 1, m: 5, soft: 0.001 })));
    b.add(trim, ...both((s) => [FACE.plate(0.2, 0.268, ...span(s, 0.42, 0.72), 0.0025, { n: 6, m: 3, soft: 0.001 }), FACE.plate(0.2, 0.268, ...span(s, Math.PI - 0.72, Math.PI - 0.42), 0.0025, { n: 6, m: 3, soft: 0.001 })]), ...both((s) => [FACE.plate(0.05, 0.08, ...span(s, 0.5, 0.62), 0.0225, { n: 2, m: 2, soft: 0.001 })]));
    b.add(second, FACE.plate(0.196, 0.277, -0.3, 0.3, 0.011, { n: 7, m: 6 }), FACE.plate(0.1, 0.277, Math.PI - 0.32, Math.PI + 0.32, 0.013, { n: 8, m: 6 }), ...both((s) => ear(s, 0.042)));
    b.add(trim, ...both((s) => [place(pin(0.019, 0.03, 0.019, 20), s * 0.112, 0.128, -0.004, 0, 0, -s * Math.PI / 2)])); b.add(BLACK, place(pin(0.0028, 0.12, 0.002, 8), 0.119, 0.2, -0.035)); b.add(STEEL, place(ball(0.0055), 0.119, 0.262, -0.035));
  } else if (kind === 'brim') { // a steel hat over a mask
    b.add(second, FACE.tube(0.02, 0.2, 14, 40));
    b.add(own, BRIM.tube(0.152, 0.299, 16, 44), BRIM.ring(0.147, 0.158, 0.003, 44, 0.003));
    b.add(BLACK, FACE.plate(0.096, 0.156, -1.2, 1.2, 0.004, { n: 3, m: 20, soft: 0.002 }));
    glass.add(shine, FACE.plate((k) => 0.106 + 0.008 * Math.abs(k * 2 - 1), 0.149, -1.06, 1.06, 0.008, { n: 5, m: 24, soft: 0.003 }));
    b.add(own, FACE.plate((k) => 0.008 + 0.034 * Math.abs(k * 2 - 1), (k) => 0.094 + 0.012 * Math.abs(k * 2 - 1), -0.86, 0.86, 0.022, { n: 6, m: 14 }), ...both((s) => [FACE.plate(0.04, 0.15, ...span(s, 1.12, 1.95), 0.012, { n: 6, m: 6 })]));
    b.add(second, FACE.plate(0.034, 0.088, -0.15, 0.15, 0.034, { n: 4, m: 4 }));
    b.add(BLACK, ...both((s) => [0, 1, 2].map((i) => FACE.plate(0.043 + i * 0.013, 0.05 + i * 0.013, ...span(s, 0.24, 0.52), 0.0235, { n: 1, m: 3, soft: 0.001 }))), BRIM.ring(0.176, 0.184, 0.0018, 44, 0.001));
    b.add(trim, BRIM.plate(0.19, 0.272, -0.13, 0.13, 0.004, { n: 7, m: 3, soft: 0.002 }), ...both((s) => [place(pin(0.013, 0.012, 0.013, 16), s * 0.122, 0.166, 0.05, 0, 0, -s * Math.PI / 2)]));
  } else { // all visor
    b.add(own, FACE.tube(0.03, 0.284, 22, 44));
    const low = (k: number) => 0.052 + 0.034 * Math.abs(k * 2 - 1) ** 1.6, high = (k: number) => 0.216 - 0.018 * Math.abs(k * 2 - 1) ** 2;
    b.add(trim, FACE.plate((k) => low(k) - 0.009, (k) => high(k) + 0.009, -1.17, 1.17, 0.006, { n: 9, m: 24, soft: 0.003 }));
    glass.add(shine, FACE.plate(low, high, -1.08, 1.08, 0.0105, { n: 12, m: 28, soft: 0.004, puff: 0.004 }));
    b.add(second, FACE.plate((k) => 0.006 + 0.03 * Math.abs(k * 2 - 1), (k) => 0.04 + 0.034 * Math.abs(k * 2 - 1) ** 1.6, -0.9, 0.9, 0.017, { n: 4, m: 14 }));
    b.add(BLACK, ...both((s) => [FACE.plate(0.022, 0.034, ...span(s, 0.12, 0.4), 0.0185, { n: 1, m: 3, soft: 0.001 })]));
    b.add(second, FACE.plate(0.225, 0.28, -0.42, 0.42, 0.007, { n: 6, m: 7 }), FACE.plate(0.08, 0.28, Math.PI - 0.5, Math.PI + 0.5, 0.01, { n: 8, m: 7 }), ...both((s) => ear(s, 0.046)));
    b.add(trim, ...both((s) => [place(box(0.012, 0.075, 0.03, 0.004), s * 0.121, 0.15, -0.012, -0.35), place(pin(0.014, 0.028, 0.014, 18), s * 0.112, 0.122, 0.004, 0, 0, -s * Math.PI / 2)]));
  }
}

// The CW-22 Kodiak, which Axeboy never takes off. After the picture on the Helldivers Wiki: a gray steel shell with a
// thick peak that has a notch in it, cloth over the crown, a red visor, a dark mask, and guards that stand out beside the jaw.
const SHELL = new Form([[0.05, 0.108, 0.1, 0.128, 2.5], [0.09, 0.116, 0.112, 0.137, 2.5], [0.15, 0.12, 0.122, 0.142, 2.4], [0.2, 0.119, 0.122, 0.141, 2.4], [0.25, 0.102, 0.105, 0.121, 2.3], [0.28, 0.074, 0.077, 0.088, 2.1], [0.297, 0.042, 0.044, 0.05, 2], [0.3035, 0.018, 0.019, 0.021, 2], [0.305, 0.001, 0.001, 0.001, 2]]);
const PEAK = new Form([[0.165, 0.134, 0.184, 0.15, 2.5], [0.19, 0.131, 0.168, 0.15, 2.5], [0.22, 0.124, 0.144, 0.145, 2.4], [0.25, 0.11, 0.123, 0.128, 2.3], [0.28, 0.085, 0.1, 0.1, 2.2]]);
const GUARD = new Form([[0.012, 0.106, 0.112, 0.112, 2.6], [0.04, 0.132, 0.126, 0.132, 2.7], [0.078, 0.152, 0.13, 0.15, 2.8], [0.115, 0.136, 0.128, 0.146, 2.6], [0.15, 0.122, 0.122, 0.142, 2.4]]);
const KODIAK = {
  gray: { hex: 0x9a9d9e, rough: 0.4, metal: 0.4, scale: 0.35, worn: 0 }, mask: { hex: 0x666c6f, rough: 0.42, metal: 0.3, scale: 0.35, worn: 0.25 }, deep: { hex: 0x44494c, rough: 0.5, metal: 0.3, scale: 0.35, worn: 0.25 }, yellow: { hex: 0xd2bd35, rough: 0.5, metal: 0.1, scale: 0.35 },
  snow: { hex: 0xbfc1c1, rough: 0.92, metal: 0, tile: 'snow', scale: 0.36, worn: 0 }, hide: { hex: 0x6b5b4b, rough: 0.62, metal: 0, scale: 0.3, worn: 0 }, rubber: { hex: 0x3c4042, rough: 0.74, metal: 0.05, scale: 0.3, worn: 0 },
} satisfies Record<string, Coat>;
/** Between two angles on side `s`, that can change on the way up. */
const flank = (s: number, a: Edge, c: Edge): [Edge, Edge] => (s > 0 ? [a, c] : [(k) => -edge(c, k), (k) => -edge(a, k)]);
const pair = (f: (s: number) => T.BufferGeometry[]) => [...f(1), ...f(-1)];
/** A small round thing on a form, facing out. */
const button = (f: Form, y: number, a: number, lift: number, r: number, long = 0.006) => { const [x, , z] = f.point(y, a, lift); return place(pin(r, long, r * 0.85, 14), x, y, z, Math.PI / 2, a); };
/** Pointed, from the middle of its foot toward `tip`. */
const spike = (from: V3, tip: V3, r: number) => { const d = new T.Vector3(...tip).sub(new T.Vector3(...from)), g = new T.ConeGeometry(r, d.length(), 7).translate(0, d.length() / 2, 0); g.deleteAttribute('uv'); return g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())).translate(...from); };

/** The steel on the chest and the back: a plate with six corners, a wing under it on each side, and a leather yoke. */
function kodiakPlates(b: Batch, pack = true): void {
  const { gray, mask, deep, yellow, hide, rubber } = KODIAK, side = (k: number) => (k < 0.55 ? 0.33 + (0.27 * k) / 0.55 : 0.6 - (0.16 * (k - 0.55)) / 0.45);
  b.add(rubber, TORSO.plate(0.03, 0.165, -1.95, 1.95, 0.017, { n: 5, m: 28, soft: 0.004 })); b.add(deep, TORSO.plate(0.052, 0.06, -1.9, 1.9, 0.0185, { n: 1, m: 26, soft: 0.001 }), TORSO.plate(0.105, 0.111, -1.9, 1.9, 0.0185, { n: 1, m: 26, soft: 0.001 }));
  b.add(hide, TORSO.plate((k) => 0.142 + 0.03 * Math.abs(k * 2 - 1), (k) => 0.225 + 0.03 * Math.abs(k * 2 - 1), -1.3, 1.3, 0.025, { n: 4, m: 20, soft: 0.004 }));
  b.add(gray, ...pair((s) => [TORSO.plate((k) => 0.216 - 0.05 * (s > 0 ? k : 1 - k), (k) => 0.3 + 0.085 * (s > 0 ? k : 1 - k), ...flank(s, (k) => 0.3 + 0.2 * k, (k) => 1.22 - 0.1 * k), 0.034, { n: 8, m: 9, soft: 0.006 })]));
  b.add(gray, TORSO.plate(0.208, 0.376, (k) => -side(k), side, 0.05, { n: 12, m: 12, soft: 0.009, puff: 0.003, under: 0.02 }), TORSO.plate((k) => 0.35 - 0.006 * Math.abs(k * 2 - 1), 0.372, -0.36, 0.36, 0.062, { n: 4, m: 12, soft: 0.004 }));
  b.add(yellow, ...pair((s) => [TORSO.plate(0.238, 0.345, ...flank(s, (k) => side(0.15 + 0.58 * k) + 0.012, (k) => side(0.15 + 0.58 * k) + 0.045), 0.0365, { n: 6, m: 1, soft: 0.001 })]));
  b.add(BLACK, ...pair((s) => [TORSO.plate(0.262, 0.292, ...flank(s, 0.64, 0.74), 0.042, { n: 3, m: 3, soft: 0.001 }), ...([[0.325, 0.44], [0.238, 0.37], [0.35, 0.3]] as const).map(([y, a]) => button(TORSO, y, s * a, 0.051, 0.0042, 0.004)), ...([[0.2, 0.62], [0.205, 1.05], [0.3, 1.05], [0.34, 0.86]] as const).map(([y, a]) => button(TORSO, y, s * a, 0.0345, 0.0042, 0.004))]));
  b.add(yellow, TORSO.plate(0.327, 0.335, -0.34, -0.2, 0.0535, { n: 1, m: 2, soft: 0.0005 }), TORSO.plate(0.314, 0.324, (k) => -0.31 - 0.02 * k, (k) => -0.27 - 0.02 * k, 0.0535, { n: 1, m: 1, soft: 0.0005 }), TORSO.plate(0.314, 0.324, (k) => -0.24 + 0.02 * k, (k) => -0.2 + 0.02 * k, 0.0535, { n: 1, m: 1, soft: 0.0005 })); // the small bird
  // The back, and what is carried there.
  b.add(gray, TORSO.plate(0.17, 0.405, Math.PI - 1.2, Math.PI + 1.2, 0.03, { n: 8, m: 14, soft: 0.006 }));
  if (pack) { b.add(mask, place(box(0.27, 0.27, 0.085, 0.022), 0, 0.27, -0.195)); b.add(gray, place(box(0.17, 0.2, 0.03, 0.012), 0, 0.28, -0.243)); b.add(yellow, place(box(0.12, 0.012, 0.004, 0.001), 0, 0.345, -0.2585)); }
  // Straps over the shoulders, and the clasps that hold the cape.
  b.add(rubber, ...pair((s) => [TORSO.plate(0.36, 0.436, ...flank(s, 0.62, 0.86), 0.05, { n: 5, m: 2, soft: 0.002 })])); b.add(deep, ...pair((s) => { const [x, y, z] = TORSO.point(0.395, s * 0.74, 0.056); return [place(box(0.044, 0.05, 0.026, 0.006), x, y, z, -0.5, s * 0.5)]; })); b.add(STEEL, ...pair((s) => { const [x, y, z] = TORSO.point(0.395, s * 0.74, 0.071); return [place(box(0.022, 0.012, 0.008, 0.003), x, y, z, -0.5, s * 0.5)]; }));
}
/** A slab over the shoulder, taller than the shoulder is, with a second one under it. In the frame of the shoulder. */
const SLAB = new Form([[-0.15, 0.076, 0.082, 0.082, 3.4], [-0.1, 0.09, 0.098, 0.098, 4], [0.02, 0.092, 0.104, 0.104, 4.4], [0.075, 0.082, 0.094, 0.094, 4], [0.105, 0.058, 0.07, 0.07, 3.4], [0.112, 0.001, 0.001, 0.001, 3]]);
function kodiakPad(b: Batch, s: number, under = true): void {
  const { gray, mask, yellow } = KODIAK, out = (l: Edge, r: Edge): [Edge, Edge] => flank(s, (k) => Math.PI / 2 + edge(l, k), (k) => Math.PI / 2 + edge(r, k)), low = (k: number) => 0.05 * Math.max(0, Math.abs(k * 2 - 1) - 0.45);
  if (under) b.add(mask, SLAB.plate((k) => -0.146 + low(k), -0.05, ...out(-1.2, 1.2), 0.006, { n: 4, m: 14, soft: 0.004 }));
  b.add(gray, SLAB.plate((k) => -0.09 + low(k), 0.11, ...out(-1.75, 1.75), 0.014, { n: 11, m: 22, soft: 0.007 }), SLAB.plate(-0.062, 0.066, ...out(-0.5, 0.62), 0.021, { n: 6, m: 8, soft: 0.005 }));
  b.add(yellow, SLAB.plate(-0.075, 0.074, ...out(-0.72, -0.64), 0.0155, { n: 7, m: 1, soft: 0.001 })); b.add(BLACK, ...[-0.95, 0.85].flatMap((a) => [-0.05, 0.05].map((y) => button(SLAB, y, s * (Math.PI / 2 + a), 0.015, 0.0045, 0.004))));
}
/** The jacket below the belt, and the belt itself: leather, with a skull on it. */
const JACKET = new Form([[0.05, 0.166, 0.119, 0.126, 2.4], [0, 0.171, 0.124, 0.131, 2.4], [-0.08, 0.186, 0.138, 0.146, 2.4], [-0.175, 0.2, 0.15, 0.16, 2.4]]);
function kodiakHips(b: Batch): void {
  const { snow, hide, deep, rubber } = KODIAK, seam: Coat = { hex: 0x4a4c4d, rough: 0.9 };
  b.add(snow, PELVIS.tube(-0.16, 0.1, 8, 32), JACKET.plate(-0.168, 0.045, 0.02, TAU + 0.02, 0.002, { n: 7, m: 48, soft: 0.002, under: -0.006 }), JACKET.plate(-0.15, 0.01, -0.02, 0.5, 0.006, { n: 5, m: 6, soft: 0.003 }));
  b.add(seam, JACKET.plate(-0.166, -0.1615, 0.02, TAU + 0.02, 0.004, { n: 1, m: 48, soft: 0.0005 }), JACKET.plate(-0.142, -0.139, 0.02, 0.46, 0.0085, { n: 1, m: 5, soft: 0.0005 }), JACKET.plate(-0.142, 0.005, 0.01, 0.022, 0.0085, { n: 4, m: 1, soft: 0.0005 }), JACKET.plate(-0.142, 0.005, 0.455, 0.467, 0.0085, { n: 4, m: 1, soft: 0.0005 }));
  b.add(hide, JACKET.ring(0.014, 0.066, 0.012, 40)); b.add({ ...hide, hex: 0x7d6a57 }, ...[-1.25, -0.52, 0.52, 1.25, 2.3, -2.3].map((a) => JACKET.plate(0.008, 0.072, a - 0.06, a + 0.06, 0.0165, { n: 2, m: 2, soft: 0.002 })));
  { // the skull
    const z = JACKET.point(0.04, 0, 0.016)[2], bone: Coat = { hex: 0xb9bdbd, rough: 0.35, metal: 0.8, worn: 0 };
    b.add(deep, place(pin(0.036, 0.008, 0.034, 28), 0, 0.04, z, Math.PI / 2)); b.add(bone, place(ball(0.024, 1, 0.92, 0.5), 0, 0.045, z + 0.005), place(box(0.024, 0.018, 0.014, 0.004), 0, 0.022, z + 0.006)); b.add(BLACK, ...[-1, 1].map((s) => place(ball(0.0066, 1, 1, 0.6), s * 0.0095, 0.043, z + 0.0155)), place(ball(0.0032, 1, 1.4, 0.6), 0, 0.032, z + 0.0155), ...[-1, 0, 1].map((i) => place(box(0.0014, 0.01, 0.003, 0.0005), i * 0.006, 0.018, z + 0.0135)));
  }
  { const [x, , z] = JACKET.point(-0.02, -1.0, 0.026); b.add(rubber, place(box(0.085, 0.13, 0.04, 0.012), x, -0.022, z, 0, -1.0)); b.add(deep, place(box(0.05, 0.07, 0.03, 0.006), x - 0.008, -0.03, z + 0.008, 0, -1.0, 0.12)); }
  { const [x, , z] = JACKET.point(0.02, 1.35, 0.028); b.add(rubber, place(box(0.09, 0.085, 0.042, 0.012), x, 0.005, z, 0, 1.35)); b.add(hide, place(box(0.092, 0.03, 0.046, 0.008), x, 0.036, z, 0, 1.35)); }
}
/** Upper arm, forearm and glove. The screen that shows the arrows is on the left. */
function kodiakArm(s: number, top: Batch, low: Batch, hand: Batch): void {
  const { gray, mask, deep, snow, hide, rubber } = KODIAK, out = (l: number, r: number): [Edge, Edge] => flank(s, Math.PI / 2 + l, Math.PI / 2 + r);
  const sleeve = new Form([[0.02, 0.06, 0.063, 0.063], [-0.08, 0.068, 0.072, 0.07], [-0.19, 0.063, 0.068, 0.066], [-0.29, 0.053, 0.056, 0.056]]), slab = new Form([[0.0, 0.05, 0.054, 0.056, 3.2], [-0.1, 0.057, 0.06, 0.06, 3.6], [-0.26, 0.046, 0.05, 0.048, 3.4]]);
  top.add(snow, sleeve.tube(-0.29, 0.02, 9, 26)); top.add(hide, ball(0.056).translate(0, -0.29, 0), sleeve.plate(-0.29, -0.185, -Math.PI + 0.02, Math.PI + 0.02, 0.004, { n: 4, m: 26, soft: 0.002 })); top.add(rubber, sleeve.ring(-0.262, -0.24, 0.008, 26, 0.003), sleeve.ring(-0.196, -0.18, 0.007, 26, 0.003));
  low.add(rubber, FORE.tube(-0.27, 0.02, 8, 24)); low.add(gray, slab.plate((k) => -0.262 + 0.02 * Math.abs(k * 2 - 1), (k) => -0.004 - 0.02 * Math.abs(k * 2 - 1), ...out(-1.25, 1.35), 0.012, { n: 9, m: 14, soft: 0.006 }), slab.plate(-0.235, -0.035, ...out(-0.55, 0.65), 0.019, { n: 7, m: 6, soft: 0.004 }));
  low.add(mask, slab.plate(-0.225, -0.03, ...out(1.75, 4.1), 0.004, { n: 6, m: 9 })); low.add(BLACK, ...[-0.2, -0.06].map((y) => slab.ring(y, y + 0.02, 0.005, 24, 0.002)), ...[-0.215, -0.055].map((y) => button(slab, y, s * (Math.PI / 2 + 0.05), 0.0195, 0.004, 0.004)));
  if (s > 0) { low.add(deep, slab.plate(-0.2, -0.045, -0.6, 0.22, 0.017, { n: 5, m: 6 })); low.add({ hex: 0x6fc7ff, glow: 0.9 }, slab.plate(-0.182, -0.092, -0.5, 0.1, 0.0185, { n: 4, m: 5, soft: 0.001 })); low.add({ hex: 0xc9cccc, rough: 0.5 }, ...[0, 1, 2, 3].map((i) => slab.plate(-0.08, -0.062, -0.49 + i * 0.155, -0.38 + i * 0.155, 0.0195, { n: 1, m: 1, soft: 0.001 }))); }
  hand.add(rubber, place(box(0.034, 0.088, 0.08, 0.014), 0, -0.05, 0.002), ...[0, 1, 2, 3].flatMap((i) => { const z = 0.031 - i * 0.02, l = [0.036, 0.04, 0.037, 0.03][i]; return [place(pill(0.011, l), -s * 0.004, -0.108, z, 0, 0, -s * 0.18), place(pill(0.01, l * 0.7), -s * 0.018, -0.108 - l * 0.9, z, 0, 0, -s * 0.75)]; }), place(pill(0.012, 0.036), -s * 0.012, -0.062, 0.05, -0.55, 0, -s * 0.25));
  hand.add(mask, place(box(0.014, 0.066, 0.068, 0.006), s * 0.018, -0.045, 0.002)); hand.add(STEEL, ...[-0.02, 0.004, 0.028].map((z) => spike([s * 0.02, -0.07, z], [s * 0.04, -0.118, z + 0.002], 0.0055)));
}
/** Trousers, a padded knee, a shin guard that is one tall piece of steel, and a boot for walking on ice. */
function kodiakLeg(s: number, top: Batch, low: Batch, foot: Batch): void {
  const { gray, mask, deep, snow, rubber } = KODIAK, guard = new Form([[0.1, 0.066, 0.07, 0.05, 3], [0.03, 0.068, 0.076, 0.066, 3.2], [-0.06, 0.063, 0.074, 0.074, 3.2], [-0.24, 0.056, 0.064, 0.066, 3], [-0.4, 0.052, 0.06, 0.056, 3]]);
  top.add(snow, THIGH.tube(-0.36, 0.05, 10, 28, 0.01)); top.add(rubber, THIGH.tube(-0.46, -0.315, 5, 26, 0.0115), ...[0, 1, 2].map((i) => THIGH.ring(-0.352 - i * 0.034, -0.32 - i * 0.034, 0.018 - i * 0.002, 28, 0.011)));
  if (s < 0) { // the plate with the clip, on the right
    top.add(gray, THIGH.plate((k) => -0.215 + 0.045 * k, (k) => -0.02 - 0.02 * k, -1.75, -0.2, 0.024, { n: 7, m: 12, soft: 0.006 })); top.add(mask, THIGH.plate(-0.16, -0.1, -0.42, -0.12, 0.031, { n: 3, m: 3 })); top.add(BLACK, THIGH.plate(-0.148, -0.138, -0.38, -0.16, 0.0325, { n: 1, m: 2, soft: 0.001 }), THIGH.plate(-0.122, -0.112, -0.38, -0.16, 0.0325, { n: 1, m: 2, soft: 0.001 })); top.add(deep, THIGH.ring(-0.15, -0.112, 0.014, 28, 0.003));
  } else { top.add(rubber, THIGH.ring(-0.235, -0.215, 0.014, 28, 0.003)); const [x, , z] = THIGH.point(-0.17, 1.45, 0.034); top.add(rubber, place(box(0.05, 0.12, 0.1, 0.014), x, -0.17, z, 0, 0.1)); top.add(deep, place(box(0.055, 0.032, 0.104, 0.008), x, -0.125, z, 0, 0.1)); }
  low.add(rubber, SHIN.tube(-0.44, 0.03, 10, 26), ...[-0.2, -0.29].map((y) => SHIN.ring(y, y + 0.035, 0.012, 26, 0.005))); low.add(deep, SHIN.plate(-0.35, -0.1, Math.PI - 1, Math.PI + 1, 0.012, { n: 6, m: 8 }));
  low.add(gray, guard.plate(-0.395, -0.05, -1.2, 1.2, 0.01, { n: 10, m: 16, soft: 0.006 }), guard.plate((k) => -0.05 - 0.075 * Math.abs(k * 2 - 1), (k) => 0.082 - 0.02 * Math.abs(k * 2 - 1), -1.3, 1.3, 0.021, { n: 8, m: 16, soft: 0.007 }));
  low.add(mask, guard.plate(-0.118, -0.03, (k) => -0.26 - 0.42 * k, (k) => 0.26 + 0.42 * k, 0.0245, { n: 5, m: 8, soft: 0.004 })); low.add(deep, guard.plate(-0.105, -0.045, (k) => -0.14 - 0.3 * k, (k) => 0.14 + 0.3 * k, 0.0262, { n: 4, m: 6, soft: 0.002 }), guard.plate(-0.396, -0.325, -0.16, 0.16, 0.0125, { n: 3, m: 3, soft: 0.002 }));
  const lay = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2).translate(0, -0.018, 0);
  foot.add(mask, lay(FOOT.tube(-0.099, 0.184, 14, 24)), SHIN.tube(-0.44, -0.37, 3, 26, 0.012).translate(0, RIG.leg[1], 0)); foot.add(rubber, place(box(0.112, 0.022, 0.3, 0.01), 0, -0.056, 0.04));
  foot.add(gray, ...[[0.04, 0.062], [0.085, 0.107], [0.13, 0.172]].map(([a, c]) => lay(FOOT.plate(a, c, Math.PI - 1.75, Math.PI + 1.75, 0.008, { n: 3, m: 12, soft: 0.003 }))), ...[-1, 1].map((q) => place(box(0.012, 0.026, 0.2, 0.004), q * 0.054, -0.036, 0.07)));
  foot.add(STEEL, ...[-1, 1].flatMap((q) => [-0.07, 0.01, 0.075, 0.13].map((z) => spike([q * 0.053, -0.045, z], [q * 0.071, -0.07, z + 0.008], 0.008))), ...[-0.026, 0, 0.026].map((x) => spike([x, -0.045, 0.182], [x * 1.3, -0.068, 0.214], 0.008)));
}
function kodiakParts(b: Batch, glass: Batch): void {
  const { gray, mask, deep, yellow } = KODIAK, wool: Coat = { hex: 0x4a4b4a, rough: 0.92, metal: 0, tile: 'cloth', scale: 0.08 };
  const both = (f: (s: number) => T.BufferGeometry[]) => [...f(1), ...f(-1)], ramp = (a: number, c: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (c - a))); return k * k * (3 - 2 * k); };
    const stud = (f: Form, y: number, a: number, lift: number, r: number, long = 0.006) => { const [x, , z] = f.point(y, a, lift); return place(pin(r, long, r * 0.85, 14), x, y, z, Math.PI / 2, a); };
  // The shell: closed on top, and open in front below the peak. Its front edge leans back on the way down.
  const front = (k: number) => 1.44 - 0.42 * k;
  b.add(gray, SHELL.tube(0.174, 0.305, 18, 56, 0.003), SHELL.plate(0.056, 0.186, front, (k) => TAU - front(k), 0.003, { n: 9, m: 56, soft: 0.0004, under: -0.012 }));
  b.add(gray, place(pin(0.006, 0.0012), 0, 0.3046, 0)); b.add(deep, stud(SHELL, 0.134, Math.PI, 0.006, 0.034, 0.014)); b.add(STEEL, stud(SHELL, 0.134, Math.PI, 0.013, 0.022, 0.006)); b.add(BLACK, stud(SHELL, 0.134, Math.PI, 0.016, 0.011, 0.004)); // the port that nobody talks about
  b.add(wool, SHELL.plate(0.2, 0.3035, -0.78, 0.78, 0.006, { n: 11, m: 14, soft: 0.002 }));
  const over = [0.225, 0.25, 0.272, 0.288], strap = [...over.map((y) => SHELL.point(y, 0.98 + (y - 0.225) * 6, 0.006)), [0, 0.307, -0.012], ...[...over].reverse().map((y) => SHELL.point(y, -0.98 - (y - 0.225) * 6, 0.006))];
  { const g = new T.TubeGeometry(new T.CatmullRomCurve3(strap.map(([x, y, z]) => new T.Vector3(x, y, z))), 48, 0.0042, 7); g.deleteAttribute('uv'); b.add(BLACK, g); }
  // The peak: high on both sides, low in the middle, and far out in front.
  const top = (k: number) => { const u = Math.abs(k * 2 - 1); return 0.229 + 0.033 * ramp(0.2, 0.34, u) - 0.058 * ramp(0.52, 1, u); };
  b.add(gray, PEAK.plate((k) => 0.172 + 0.007 * Math.abs(k * 2 - 1) ** 2, top, -1.5, 1.5, 0.002, { n: 9, m: 54, soft: 0.005, under: -0.05 }));
  b.add(BLACK, ...both((s) => [stud(PEAK, 0.196, s * 1.4, 0.003, 0.005), stud(SHELL, 0.136, s * 1.36, 0.005, 0.0055), stud(SHELL, 0.098, s * 1.62, 0.005, 0.0055), SHELL.plate(0.166, 0.196, ...flank(s, (k) => 1.66 - 0.1 * k, (k) => 1.8 - 0.1 * k), 0.007, { n: 2, m: 2, soft: 0.002 })]));
  // The visor, in a dark frame. The nose of the mask stands in the middle of it.
  const low = (k: number) => { const u = Math.abs(k * 2 - 1); return 0.139 + 0.012 * ramp(0.24, 0.1, u) + 0.016 * ramp(0.72, 1, u); };
  b.add(BLACK, FACE.tube(0, 0.2, 9, 40, 0.004), FACE.plate((k) => low(k) - 0.007, 0.192, -1.2, 1.2, 0.007, { n: 3, m: 30, soft: 0.002 }));
  glass.add({ hex: 0xffffff }, FACE.plate(low, 0.188, -1.12, 1.12, 0.0105, { n: 5, m: 34, soft: 0.003 }));
  // The mask: cheeks, a snout that gets wider on the way down, a filter in it, and a clasp under that.
  b.add(mask, ...both((s) => [FACE.plate((k) => 0.014 + 0.01 * (s > 0 ? k : 1 - k), (k) => low(0.5 + s * (0.13 + 0.4 * (s > 0 ? k : 1 - k))) - 0.005, ...flank(s, 0.2, (k) => 1.5 - 0.42 * k), 0.013, { n: 7, m: 12, soft: 0.004 }), FACE.plate(0.052, 0.112, ...flank(s, (k) => 0.74 - 0.14 * k, (k) => 1.36 - 0.14 * k), 0.018, { n: 4, m: 5, soft: 0.004 })]));
  b.add(yellow, ...both((s) => [SHELL.plate(0.074, 0.152, ...flank(s, (k) => 1.3 - 0.3 * k, (k) => 1.375 - 0.3 * k), 0.007, { n: 6, m: 1, soft: 0.001, under: -0.02 }), FACE.plate((k) => low(0.5 + s * (0.27 + 0.23 * (s > 0 ? k : 1 - k))) - 0.0125, (k) => low(0.5 + s * (0.27 + 0.23 * (s > 0 ? k : 1 - k))) - 0.004, ...flank(s, 0.6, 1.1), 0.0155, { n: 1, m: 8, soft: 0.001 })]));
  b.add(mask, FACE.plate(0.004, 0.151, (k) => -0.62 + 0.42 * k ** 0.8, (k) => 0.62 - 0.42 * k ** 0.8, 0.032, { n: 10, m: 10, soft: 0.009 }));
  b.add(BLACK, ...both((s) => [FACE.plate(0.082, 0.09, ...flank(s, 0.62, 0.8), 0.0195, { n: 1, m: 2, soft: 0.001 }), FACE.plate(0.116, 0.121, ...flank(s, 0.68, 0.86), 0.0145, { n: 1, m: 2, soft: 0.001 })]));
  b.add(deep, FACE.plate(0.008, 0.076, (k) => -0.29 + 0.07 * k, (k) => 0.29 - 0.07 * k, 0.0355, { n: 5, m: 5, soft: 0.003 }));
  b.add(BLACK, ...both((s) => [FACE.plate(0.043, 0.07, ...flank(s, 0.055, 0.115), 0.0368, { n: 2, m: 1, soft: 0.0005 })]));
  b.add({ ...STEEL, hex: 0x7f8587 }, FACE.plate(0.012, 0.04, (k) => -0.21 + 0.06 * k, (k) => 0.21 - 0.06 * k, 0.043, { n: 3, m: 5, soft: 0.004 })); b.add(BLACK, FACE.plate(0.011, 0.027, -0.075, 0.075, 0.0445, { n: 2, m: 3, soft: 0.002 }));
  // The guards: gray above, dark below with holes in them, and a grille in front. The back stays free for the port.
  b.add(gray, ...both((s) => [GUARD.plate((k) => 0.066 + 0.016 * (s > 0 ? k : 1 - k), 0.146, ...flank(s, (k) => 1.5 - 0.02 * k, (k) => 2.55 - 0.1 * k), 0.004, { n: 6, m: 14, soft: 0.004, under: -0.02 })]));
  b.add(mask, ...both((s) => [GUARD.plate(0.018, 0.078, ...flank(s, 1.14, 2.48), 0, { n: 6, m: 16, soft: 0.004, under: -0.03 })]));
  b.add(BLACK, ...both((s) => [GUARD.plate(0.03, 0.07, ...flank(s, 1.24, 1.5), 0.0015, { n: 3, m: 3, soft: 0.001 }), GUARD.plate(0.03, 0.062, ...flank(s, 1.66, 1.92), 0.0015, { n: 3, m: 3, soft: 0.001 }), GUARD.plate(0.032, 0.062, ...flank(s, 2.02, 2.3), 0.0015, { n: 3, m: 3, soft: 0.001 })]));
  b.add(deep, ...both((s) => [0, 1, 2, 3].map((i) => GUARD.plate(0.034 + i * 0.009, 0.0385 + i * 0.009, ...flank(s, 1.27, 1.47), 0.003, { n: 1, m: 2, soft: 0.0005 }))));
}
let kept: { steel: T.BufferGeometry; glass: T.BufferGeometry } | null = null;
/** The same helmet by itself, for the places where Axeboy has another body. Same measures as here: the neck at zero, 0.3 high, facing +z. */
export function kodiak(): T.Group {
  kept ??= (() => { const b = new Batch(), g = new Batch(); kodiakParts(b, g); return { steel: b.build(), glass: g.build() }; })();
  const all = new T.Group(); for (const [g, m] of [[kept.steel, coating(false)], [kept.glass, mirrored(KODIAK_RED)]] as const) { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; all.add(o); }
  return all;
}
/** How big it is and how high it sits on `caped` and on `soldier`. */
export const ON_CAPED = [1.12, -0.03] as const, ON_SOLDIER = [1.12, -0.04] as const;
let steel: T.BufferGeometry | null = null, bust: T.BufferGeometry | null = null;
/** The armor over the chest and the shoulders, in the measures of the chest here: over other clothes, or `whole`, with sleeves and a neck in it. */
export function kodiakChest(whole = false): T.Mesh {
  const make = () => {
    const b = new Batch(), all = new Batch(), on = whole ? all : b; kodiakPlates(on, false); // no pack: it would stick out through a cape
    if (whole) { on.add(KODIAK.snow, TORSO.tube(-0.1, 0.38, 16, 40, 0.004)); on.add(KODIAK.rubber, TORSO.tube(0.375, 0.6, 8, 40)); }
    const main = on.build(), parts = [-1, 1].map((s) => { const p = new Batch(), arm = new Batch(), rest = new Batch(); kodiakPad(p, s, whole); if (whole) kodiakArm(s, p, arm, rest); return p.build().translate(s * RIG.shoulder[0], RIG.shoulder[1], RIG.shoulder[2]); });
    return mergeGeometries([main, ...parts])!;
  };
  const o = new T.Mesh(whole ? (bust ??= make()) : (steel ??= make()), coating(false)); o.castShadow = o.receiveShadow = true; return o;
}
/** The cape around a neck, in any color. */
export function shawl(hex: number): T.Mesh { const c = new T.Color(hex); return new T.Mesh(cowl(), scarf(uniform(new T.Vector3(c.r, c.g, c.b)))); }
/** What Axeboy wears under the steel where the squad has the crew's build: snow camouflage, gray boots and dark gloves. */
const SNOW: Partial<Palette> = { suit: { hex: 0xc4c6c6, rough: 0.92, patch: [0x7d8183, 0x54595b] }, trim: { hex: 0x6b5b4b, rough: 0.6 }, dark: { hex: 0x7c8183, rough: 0.45 }, glove: { hex: 0x3c4042, rough: 0.7 }, cuffs: { hex: 0x9a9d9e, rough: 0.4 } };
/** One Kodiak for a squad that looks alike: whoever is Axeboy gets the helmet, the steel and the camouflage, and everybody else keeps their own. */
export class Favorite {
  private top = kodiak();
  private plates = kodiakChest();
  private own: Palette[];
  constructor(private squad: Person[], scale: number, y: number) {
    this.own = squad.map((p) => p.colors); squad.forEach((p) => { p.wear(SNOW); }); // so both are ready
    this.top.rotation.y = this.plates.rotation.y = Math.PI; this.top.scale.setScalar(scale); this.top.position.y = y; this.plates.scale.set(1.06, 1.04, 1.06); this.plates.position.set(0, 0.035, -0.012);
    this.wear(['Axeboy']);
  }
  wear(names: readonly string[]): void {
    const who = names.indexOf('Axeboy'), { top, plates } = this; top.removeFromParent(); plates.removeFromParent();
    this.squad.forEach((p, i) => {
      const bear = i === who; p.wear(bear ? { ...this.own[i], ...SNOW } : this.own[i]);
      for (const o of p.head.children) o.visible = !bear; for (const o of p.head.parent!.children) if (o.userData.usual) o.visible = !bear;
    });
    const on = this.squad[Math.max(0, who)].head; top.visible = plates.visible = who >= 0; on.add(top); on.parent!.add(plates); // they stay in the place, so that they are cleared away with it
  }
}

/** The carbine everyone goes down with. Along y, muzzle down, and its top faces +z. */
function rifle(): Batch {
  const b = new Batch(), gun: Coat = { hex: 0x2c3032, rough: 0.42, metal: 0.5, scale: 0.3 }, grip: Coat = { hex: 0x4b463a, rough: 0.7, metal: 0.1, scale: 0.3 };
  b.add(gun, place(box(0.046, 0.27, 0.075, 0.01), 0, -0.02, 0), place(box(0.038, 0.17, 0.05, 0.008), 0, -0.23, 0.006), place(box(0.03, 0.14, 0.032, 0.006), 0, 0.17, 0.004), place(box(0.03, 0.1, 0.034, 0.006), 0, -0.03, 0.062));
  b.add(grip, place(box(0.044, 0.055, 0.115, 0.012), 0, 0.245, -0.022), place(box(0.034, 0.05, 0.1, 0.012), 0, 0.07, -0.078, 0.35), place(box(0.034, 0.075, 0.135, 0.008), 0, -0.075, -0.085, -0.12), place(box(0.043, 0.13, 0.044, 0.01), 0, -0.22, -0.018));
  b.add(STEEL, place(pin(0.011, 0.2, 0.011, 14), 0, -0.4, 0.008)); b.add(BLACK, place(pin(0.017, 0.07, 0.017, 16), 0, -0.49, 0.008), place(pin(0.02, 0.1, 0.02, 18), 0, -0.01, 0.092), ...[0, 1, 2, 3, 4, 5].map((i) => place(box(0.024, 0.01, 0.012, 0.002), 0, -0.15 - i * 0.022, 0.034)));
  b.add({ hex: 0xe3b21c, rough: 0.5 }, place(box(0.048, 0.03, 0.02, 0.003), 0, -0.11, 0.018)); b.add({ hex: 0x9fd8ff, glow: 0.5 }, place(pin(0.0155, 0.003, 0.0155, 16), 0, 0.0415, 0.092));
  return b;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
type V3 = [number, number, number];
/** How somebody stands. Hands are where they are in front of the chest, `out` counts away from the body, and `elbow` is where that points. */
export interface Stance {
  sink: number; shift: number; tilt: number; /** The hips turn, and how far apart the feet are, ahead or back. */ turn: number; step: number;
  chest: V3; head: V3; left: { hand: V3; elbow: V3; wrist: V3 }; right: { hand: V3; elbow: V3; wrist: V3 };
  /** How closed the right hand is, 0 to 1. */ grip?: number;
}
const EASY = { hand: [0.33, -0.12, 0.055] as V3, elbow: [0.55, 0.1, -0.9] as V3, wrist: [0, 0, 0] as V3 };
export const STAND: Stance = { sink: 0.012, shift: 0, tilt: 0, turn: 0, step: 0, chest: [0, 0, 0], head: [0, 0, 0], left: EASY, right: EASY };
/** The salute of Super Earth, after the picture that Scott sent: the elbow low and out, the forearm straight up, and a fist beside the helmet. The other arm hangs. */
const RAISED = { hand: [0.335, 0.49, 0.175] as V3, elbow: [0.4, -1, -0.12] as V3, wrist: [0, 0.35, 0] as V3 };
export const SALUTE: Stance = { ...STAND, sink: 0, chest: [-0.05, 0, 0], head: [-0.09, 0, 0], right: RAISED, left: { hand: [0.29, -0.15, 0.01], elbow: [0.6, 0.1, -0.9], wrist: [0, 0, 0] }, grip: 1 };
export const FIST: Stance = { ...STAND, sink: 0.02, chest: [-0.08, 0.1, 0.03], head: [-0.12, 0, 0], left: EASY, right: { hand: [0.3, 0.86, 0.12], elbow: [1, -0.3, 0.5], wrist: [0, 0.35, 0] }, grip: 1 };
export const HIPS: Stance = { ...STAND, shift: 0.03, turn: 0.1, chest: [-0.02, -0.08, 0.02], head: [0, 0.08, 0], left: { hand: [0.2, -0.05, 0.1], elbow: [1, 0.05, -0.35], wrist: [0.5, 0, 0] }, right: { hand: [0.2, -0.05, 0.1], elbow: [1, 0.05, -0.35], wrist: [0.5, 0, 0] } };
const mixed = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export function between(a: Stance, b: Stance, k: number): Stance {
  if (k <= 0) return a; if (k >= 1) return b;
  // A hand on its way up goes around the body and not through it.
  const arm = (p: Stance['left'], q: Stance['left']) => { const hand = mixed(p.hand, q.hand, k), bow = Math.sin(Math.PI * k) * Math.min(0.12, Math.abs(q.hand[1] - p.hand[1]) * 0.3); hand[0] += bow; hand[2] += bow; return { hand, elbow: mixed(p.elbow, q.elbow, k), wrist: mixed(p.wrist, q.wrist, k) }; };
  return { sink: lerp(a.sink, b.sink, k), shift: lerp(a.shift, b.shift, k), tilt: lerp(a.tilt, b.tilt, k), turn: lerp(a.turn, b.turn, k), step: lerp(a.step, b.step, k), chest: mixed(a.chest, b.chest, k), head: mixed(a.head, b.head, k), left: arm(a.left, b.left), right: arm(a.right, b.right), grip: lerp(a.grip ?? 0, b.grip ?? 0, k) };
}

/** A fist in a glove, hanging from the wrist like the open hand: knuckles down, and the back of it out to side `s`. */
export function closed(b: Batch, s: number, back: Coat, glove: Coat = BLACK): void {
  b.add(glove, place(box(0.046, 0.078, 0.084, 0.016), s * 0.002, -0.052, 0.002), // the palm, and then four fingers folded into it
    ...[0, 1, 2, 3].flatMap((i) => { const z = 0.033 - i * 0.0215; return [place(pill(0.0122, 0.022), s * 0.006, -0.094, z, 0, 0, Math.PI / 2), place(pill(0.0118, 0.026), -s * 0.021, -0.078, z), place(pill(0.0108, 0.016), -s * 0.027, -0.058, z, 0, 0, s * 0.5)]; }),
    place(pill(0.0125, 0.03), -s * 0.029, -0.064, 0.032, 0.35, 0, 0), place(pill(0.012, 0.024), -s * 0.036, -0.08, 0.014, 1.25, 0, 0));
  b.add(back, place(box(0.012, 0.056, 0.064, 0.005), s * 0.026, -0.05, 0.002), ...[0, 1, 2, 3].map((i) => place(box(0.013, 0.013, 0.015, 0.004), s * 0.019, -0.095, 0.033 - i * 0.0215)));
}

/**
 * Your own right hand as a fist, in black leather, seen from behind: the back of it is what you look at, with a
 * guard over the knuckles, seams to every finger and a strap around the wrist.
 */
export function gauntlet(b: Batch, trim: Coat): void {
  const leather: Coat = { hex: 0x6a635a, rough: 0.46, metal: 0, tile: 'cloth', scale: 0.05 }, guard: Coat = { hex: 0x5a5e62, rough: 0.38, metal: 0.7, worn: 0.5, scale: 0.12 }, seam: Coat = { hex: 0x141414, rough: 0.8 };
  closed(b, 1, leather, leather);
  b.add(leather, place(box(0.03, 0.07, 0.088, 0.013), 0.017, -0.053, 0.002, 0, 0, -0.06), place(box(0.034, 0.05, 0.066, 0.014), 0.004, -0.014, 0));
  const across = (i: number) => 0.0345 - i * 0.0218;
  b.add(leather, ...[0, 1, 2, 3].map((i) => place(pill(0.0118, 0.012), 0.022, -0.09 + (i === 3 ? 0.005 : i === 0 ? 0.002 : 0), across(i), 0, 0, 0.35)));
  b.add(guard, ...[0, 1, 2, 3].map((i) => place(box(0.012, 0.021, 0.0185, 0.005), 0.0345, -0.087 + (i === 3 ? 0.005 : i === 0 ? 0.002 : 0), across(i), 0, 0, 0.22)), place(box(0.007, 0.034, 0.05, 0.003), 0.033, -0.05, 0.002));
  b.add(trim, place(box(0.004, 0.005, 0.05, 0.001), 0.0368, -0.0385, 0.002), place(box(0.004, 0.005, 0.05, 0.001), 0.0368, -0.0615, 0.002));
  b.add(seam, ...[0, 1, 2].map((i) => place(box(0.003, 0.05, 0.0025, 0.001), 0.0325, -0.052, 0.0236 - i * 0.0218)), place(box(0.05, 0.0025, 0.07, 0.001), 0.002, -0.021, 0));
  b.add(leather, place(box(0.066, 0.016, 0.076, 0.007), 0.002, 0.0, 0)); b.add(guard, place(box(0.006, 0.013, 0.02, 0.002), 0.0355, 0.0, -0.008));
}

/** Mirrored glass with a light behind it. */
function mirrored([r, g, b]: [number, number, number]): T.Material {
  const m = new T.MeshStandardNodeMaterial({ roughness: 0.08, metalness: 1 }), slant = float(1).sub(normalView.dot(positionViewDirection).clamp(0, 1));
  const own = uniform(new T.Vector3(r, g, b));
  m.colorNode = own.mul(0.32).add(0.05);
  // What stands around them: a bright strip over their heads, and the light of the floor.
  const up = reflectVector.y, strip = smoothstep(0.42, 0.52, up).mul(smoothstep(0.72, 0.6, up)), low = smoothstep(-0.25, -0.6, up);
  m.emissiveNode = own.mul(slant.pow(2).mul(0.35).add(0.05)).add(vec3(1, 0.85, 0.62).mul(strip.mul(0.5))).add(vec3(0.75, 0.85, 1).mul(low.mul(0.16)));
  return m;
}

/** One diver. */
export class Trooper {
  readonly body = new T.Group();
  readonly head = new T.Group();
  /** 0 is spotless and 1 is straight out of a fire. */
  readonly soot = uniform(0.7);
  /** How high the ground under them is: the mud starts there. */
  readonly ground = uniform(0);
  private fist!: T.Group;
  private hips = new T.Group();
  private chest = new T.Group();
  private arms: { pad: T.Group; top: T.Group; low: T.Group; hand: T.Group; side: number }[] = [];
  private legs: { top: T.Group; low: T.Group; foot: T.Group; side: number }[] = [];
  private size: number;
  /** The color of the cape, as deep as cloth is. */
  private cape = uniform(new T.Vector3());

  constructor(name: string, wind: T.Node<'float'>, gust: T.Node<'float'>, seed = 0) {
    const o = OUTFITS[name] ?? OUTFITS.Axeboy; this.size = o.size ?? 1;
    const bear = o.helmet === 'kodiak', coat = this.sooty(seed), glass = mirrored(o.visor);
    const own: Coat = { hex: o.plate, rough: 0.4, metal: 0.35, scale: 0.4 }, second: Coat = { hex: o.second, rough: 0.46, metal: 0.4, scale: 0.4 }, trim: Coat = { hex: o.trim, rough: 0.5, metal: 0.2, scale: 0.4 }, suit: Coat = { hex: o.suit, rough: 0.92, metal: 0, tile: 'cloth', scale: 0.16 }, strap: Coat = { hex: 0x2b2a24, rough: 0.9, metal: 0, tile: 'cloth', scale: 0.1 }, pocket: Coat = { hex: o.second, rough: 0.9, metal: 0, tile: 'cloth', scale: 0.12 };
    const put = (to: T.Object3D, b: Batch, m: T.Material = coat) => { const q = new T.Mesh(b.build(), m); q.castShadow = q.receiveShadow = true; to.add(q); return q; };
    const both = (f: (s: number) => T.BufferGeometry[]) => [...f(1), ...f(-1)], span = (s: number, a: number, c: number): [number, number] => (s > 0 ? [a, c] : [-c, -a]);

    // Hips: the belt, what hangs on it, and the plates over it.
    const hips = new Batch();
    if (bear) kodiakHips(hips); else {
    hips.add(suit, PELVIS.tube(-0.16, 0.1, 8, 32)); hips.add(strap, PELVIS.ring(0.018, 0.066, 0.012, 36));
    hips.add(second, PELVIS.plate((k) => -0.158 + 0.05 * Math.abs(k * 2 - 1), 0.012, (k) => -0.2 - 0.26 * k, (k) => 0.2 + 0.26 * k, 0.024, { n: 7, m: 7 }), ...both((s) => [PELVIS.plate((k) => -0.105 + 0.03 * (s > 0 ? 1 - k : k), 0.012, ...span(s, 1.02, 1.95), 0.026, { n: 5, m: 7 })]));
    hips.add(STEEL, PELVIS.plate(0.014, 0.07, -0.2, 0.2, 0.021, { n: 3, m: 4 })); hips.add(trim, PELVIS.plate(0.03, 0.054, -0.1, 0.1, 0.025, { n: 2, m: 3, soft: 0.002 }));
    hips.add(pocket, ...[[0.52, 0.06], [-0.55, 0.055], [-0.86, 0.05]].flatMap(([a, w]) => { const [x, , z] = PELVIS.point(0.03, a, 0.03); return [place(box(w, 0.085, 0.042, 0.012), x, 0.012, z, 0, a)]; }));
    hips.add(BLACK, ...[0.52, -0.55, -0.86].map((a) => { const [x, , z] = PELVIS.point(0.03, a, 0.045); return place(box(0.03, 0.034, 0.028, 0.004), x, 0.04, z, 0, a); }));
    }
    if (o.coat) { // down to the knees, and open in front
      const skirt = new Form([[0.03, 0.172, 0.122, 0.13], [-0.1, 0.196, 0.142, 0.155], [-0.25, 0.222, 0.17, 0.19], [-0.42, 0.245, 0.195, 0.215]]), fold = (a: number, y: number) => 0.007 * Math.sin(a * 11) * Math.min(1, (0.03 - y) * 4), cloth: Coat = { hex: o.crest ? 0x1b1c20 : 0x3a3b29, rough: 0.93, tile: 'cloth', scale: 0.14 };
      for (const g of [skirt.plate((k) => -0.4 + 0.05 * Math.abs(k * 2 - 1), 0.02, 0.42, TAU - 0.42, 0.006, { n: 9, m: 46, soft: 0.002, under: -0.002 })]) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), q = fold(a, p.getY(i)); p.setXYZ(i, p.getX(i) + Math.sin(a) * q, p.getY(i), p.getZ(i) + Math.cos(a) * q); } hips.add(cloth, g); }
      hips.add(trim, ...[1, -1].map((s) => skirt.plate(-0.35, 0.01, ...span(s, 0.4, 0.46), 0.009, { n: 8, m: 1, soft: 0.001 })));
    }
    put(this.hips, hips);

    // Chest: a breastplate, plates down the belly, a collar that the helmet stands in, and a pack on the back.
    const chest = new Batch();
    if (bear) { chest.add(KODIAK.snow, TORSO.tube(-0.1, 0.38, 16, 40, 0.004)); chest.add(KODIAK.rubber, TORSO.tube(0.375, 0.6, 8, 40)); kodiakPlates(chest); } else {
    chest.add(suit, TORSO.tube(-0.1, 0.6, 22, 40));
    chest.add(second, ...[0, 1, 2].map((i) => TORSO.plate((k) => -0.02 + i * 0.056 + 0.01 * Math.abs(k * 2 - 1), (k) => 0.03 + i * 0.056 + 0.01 * Math.abs(k * 2 - 1), -0.62 - i * 0.07, 0.62 + i * 0.07, 0.016, { n: 3, m: 9 })), ...both((s) => [TORSO.plate(0.0, 0.14, ...span(s, 0.92, 1.9), 0.012, { n: 5, m: 6 })]));
    chest.add(own, ...both((s) => [TORSO.plate((k) => { const mid = s > 0 ? k : 1 - k; return 0.162 + 0.03 * mid; }, (k) => { const mid = s > 0 ? k : 1 - k; return 0.418 - 0.075 * mid ** 2; }, ...span(s, 0.09, 1.28), 0.03, { n: 12, m: 11, puff: 0.007, soft: 0.007 })]), TORSO.plate(0.15, 0.405, Math.PI - 1.2, Math.PI + 1.2, 0.03, { n: 8, m: 12 }));
    chest.add(second, TORSO.plate((k) => 0.15 + 0.014 * Math.abs(k * 2 - 1), 0.4, (k) => -0.17 - 0.12 * k, (k) => 0.17 + 0.12 * k, 0.041, { n: 9, m: 6 }));
    chest.add(trim, ...both((s) => [TORSO.plate(0.205, 0.217, ...span(s, 0.42, 1.12), 0.042, { n: 1, m: 6, soft: 0.002, under: 0.03 })]), TORSO.plate(0.33, 0.338, -0.15, 0.15, 0.0435, { n: 1, m: 4, soft: 0.001 }), TORSO.plate(0.345, 0.374, 0.35, 0.56, 0.0385, { n: 2, m: 3, soft: 0.001 }));
    }
    // The collar.
    const neck = new Form([[0.42, 0.135, 0.125, 0.13], [0.455, 0.122, 0.118, 0.122], [0.49, 0.112, 0.112, 0.115]]);
    chest.add(second, neck.ring(0.425, 0.468, 0.004, 40)); chest.add(own, neck.ring(0.47, 0.488, 0.003, 40));
    if (!bear) {
    // Straps over the shoulders, and the clasps that hold the cape.
    chest.add(strap, ...both((s) => [TORSO.plate(0.36, 0.436, ...span(s, 0.62, 0.86), 0.05, { n: 5, m: 2, soft: 0.002 })])); chest.add(STEEL, ...both((s) => { const [x, y, z] = TORSO.point(0.375, 0.74, 0.056); return [place(pin(0.022, 0.016, 0.02, 22), s * x, y, z, Math.PI / 2 - 0.35, s * 0.6)]; }));
    chest.add(trim, ...both((s) => { const [x, y, z] = TORSO.point(0.375, 0.74, 0.066); return [place(pin(0.009, 0.012, 0.009, 14), s * x, y, z, Math.PI / 2 - 0.35, s * 0.6)]; }));
    const sling = o.rig === 'shells' ? -1 : 1; // the strap of the rifle, across the chest to the other shoulder
    chest.add(strap, TORSO.plate(-0.02, 0.425, (k) => sling * (0.5 - 1.22 * k) - 0.085, (k) => sling * (0.5 - 1.22 * k) + 0.085, 0.049, { n: 18, m: 2, soft: 0.002, under: 0.03 }));
    { const [x, , z] = TORSO.point(0.15, sling * 0.03, 0.053); chest.add(STEEL, place(box(0.05, 0.03, 0.008, 0.003), x, 0.15, z, 0, 0, -sling * 0.55)); }
    chest.add(second, place(box(0.27, 0.27, 0.085, 0.022), 0, 0.27, -0.195)); chest.add(BLACK, ...both((s) => [place(pin(0.036, 0.2, 0.036, 20), s * 0.085, 0.27, -0.252)]));
    }
    if (o.rig === 'pouches') { for (const a of [-0.62, 0, 0.62]) { const [x, , z] = TORSO.point(0.125, a, 0.032); chest.add(pocket, place(box(0.082, 0.088, 0.044, 0.012), x, 0.112, z, 0, a)); chest.add(strap, place(box(0.086, 0.03, 0.048, 0.008), x, 0.146, z, 0, a)); chest.add(STEEL, place(box(0.016, 0.02, 0.05, 0.003), x + 0.004 * Math.sin(a), 0.13, z + 0.003, 0, a)); } }
    if (o.rig === 'shells') for (let i = 0; i < 13; i++) { // a belt of them, from one shoulder to the other hip
      const k = i / 12, y = 0.375 - 0.31 * k, a = 0.66 - 1.3 * k, [x, , z] = TORSO.point(y, a, 0.05 - 0.012 * k);
      chest.add({ hex: 0x6e1f16, rough: 0.55 }, place(pin(0.0105, 0.05, 0.0105, 12), x, y, z, 0, a, -0.72)); chest.add({ hex: 0x9a7430, rough: 0.35, metal: 0.9 }, place(pin(0.0112, 0.016, 0.0112, 12).translate(0, -0.027, 0), x, y, z, 0, a, -0.72));
      if (i) chest.add(strap, place(box(0.036, 0.05, 0.016, 0.004), x, y, z - 0.01, 0, a, -0.72));
    }
    if (o.rig === 'plain') { const [x, , z] = TORSO.point(0.3, 0.62, 0.044); chest.add(BLACK, place(box(0.05, 0.075, 0.022, 0.006), x, 0.285, z + 0.006, -0.12, 0.6)); chest.add({ hex: 0x7fe0a8, glow: 1.1 }, place(box(0.034, 0.02, 0.004, 0.001), x + 0.0075, 0.3, z + 0.018, -0.12, 0.6)); chest.add(STEEL, ...[0, 1, 2].map((i) => place(ball(0.008), -x - 0.012 + i * 0.02, 0.33, z + 0.006 + 0.004 * i))); }
    this.chest.position.y = RIG.chest; put(this.chest, chest);

    // Arms.
    for (const s of [-1, 1]) {
      const top = new T.Group(), low = new T.Group(), hand = new T.Group(), pad = new T.Group(), c = new Batch(), a = new Batch(), f = new Batch(), h = new Batch(), out = (l: number, r: number): [number, number] => (s > 0 ? [Math.PI / 2 + l, Math.PI / 2 + r] : [-Math.PI / 2 - r, -Math.PI / 2 - l]);
      if (bear) { kodiakPad(c, s); kodiakArm(s, a, f, h); } else {
      a.add(suit, UPPER.tube(-0.29, 0.02, 9, 24), ball(0.052).translate(0, -0.29, 0));
      if (o.pads === 'stacked') { // four narrow ones, like the tail of a lobster
        for (let i = 0; i < 4; i++) c.add(i % 2 ? second : own, SHOULDER.plate((k) => 0.046 - i * 0.043 + 0.02 * Math.abs(k * 2 - 1), (k) => 0.093 - i * 0.043 + 0.012 * Math.abs(k * 2 - 1) * +(i > 0), ...out(-1.6 + i * 0.08, 1.6 - i * 0.08), 0.017 - i * 0.002, { n: 4, m: 14, soft: 0.004 }));
        c.add(trim, SHOULDER.plate(-0.079, -0.071, ...out(-1.2, 1.2), 0.0135, { n: 1, m: 12, soft: 0.001 }));
      } else {
        const big = o.pads === 'guard' && s > 0;
        c.add(own, SHOULDER.plate((k) => (big ? -0.12 : -0.075) + 0.045 * Math.abs(k * 2 - 1), 0.094, ...out(big ? -1.9 : -1.65, big ? 1.9 : 1.65), big ? 0.024 : 0.012, { n: 11, m: 16, soft: 0.007 })); if (!big) c.add(second, SHOULDER.plate((k) => -0.122 + 0.03 * Math.abs(k * 2 - 1), -0.066, ...out(-1.25, 1.25), 0.006, { n: 4, m: 12 }));
        if (big) c.add(trim, SHOULDER.plate((k) => -0.111 + 0.045 * Math.abs(k * 2 - 1), (k) => -0.1 + 0.045 * Math.abs(k * 2 - 1), ...out(-1.6, 1.6), 0.0255, { n: 1, m: 14, soft: 0.001 }), SHOULDER.plate(-0.03, 0.03, ...out(-0.3, 0.3), 0.0255, { n: 3, m: 4, soft: 0.001 }));
        else c.add(trim, ...[-0.42, 0.42].map((q) => SHOULDER.plate(-0.058, 0.07, ...out(q - 0.05, q + 0.05), 0.0135, { n: 6, m: 1, soft: 0.001 })));
      }
      a.add(second, UPPER.plate(-0.235, -0.075, ...out(-1.9, 1.9), 0.01, { n: 5, m: 12 })); a.add(BLACK, UPPER.ring(-0.262, -0.245, 0.006, 24, 0.003));
      f.add(suit, FORE.tube(-0.27, 0.02, 8, 24)); f.add(own, FORE.plate((k) => -0.232 + 0.02 * Math.abs(k * 2 - 1), (k) => -0.035 - 0.02 * Math.abs(k * 2 - 1), ...out(-1.7, 1.7), 0.015, { n: 8, m: 14, soft: 0.006 })); f.add(second, FORE.plate(-0.2, -0.075, ...out(-0.5, 0.5), 0.022, { n: 5, m: 5 })); f.add(trim, FORE.ring(-0.262, -0.24, 0.009, 24, 0.003));
      if (s < 0) { f.add(BLACK, FORE.plate(-0.185, -0.095, -0.45, 0.4, 0.024, { n: 4, m: 5 })); f.add({ hex: 0x6fc7ff, glow: 0.8 }, FORE.plate(-0.172, -0.108, -0.32, 0.27, 0.0252, { n: 3, m: 4, soft: 0.001 })); } // where the arrows are entered
      // A hand in a glove, with the fingers a little bent. Its back faces out.
      h.add(BLACK, place(box(0.034, 0.088, 0.08, 0.014), 0, -0.05, 0.002), ...[0, 1, 2, 3].flatMap((i) => { const z = 0.031 - i * 0.02, l = [0.036, 0.04, 0.037, 0.03][i]; return [place(pill(0.0105, l), -s * 0.004, -0.108, z, 0, 0, -s * 0.18), place(pill(0.0095, l * 0.7), -s * 0.018, -0.108 - l * 0.9, z, 0, 0, -s * 0.75)]; }), place(pill(0.0115, 0.036), -s * 0.012, -0.062, 0.05, -0.55, 0, -s * 0.25));
      h.add(second, place(box(0.012, 0.062, 0.062, 0.005), s * 0.018, -0.045, 0.002));
      }
      if (s < 0) { // and the same hand closed, with the thumb over it
        const g = new T.Group(), b = new Batch(); closed(b, s, second, bear ? KODIAK.rubber : BLACK); put(g, b); g.visible = false; low.add(g); g.position.y = -RIG.arm[1]; this.fist = g;
      }
      hand.position.y = -RIG.arm[1]; low.position.y = -RIG.arm[0]; top.position.set(s * RIG.shoulder[0], RIG.shoulder[1], RIG.shoulder[2]);
      pad.position.copy(top.position);
      put(pad, c); put(top, a); put(low, f); put(hand, h); low.add(hand); top.add(low); this.chest.add(top, pad); this.arms.push({ pad, top, low, hand, side: s });
    }

    // Legs.
    for (const s of [-1, 1]) {
      const top = new T.Group(), low = new T.Group(), foot = new T.Group(), a = new Batch(), f = new Batch(), h = new Batch(), out = (l: number, r: number): [number, number] => (s > 0 ? [l, r] : [-r, -l]);
      if (bear) kodiakLeg(s, a, f, h); else {
      a.add(suit, THIGH.tube(-0.46, 0.05, 11, 26, o.legs === 'cloth' ? 0.012 : 0)); if (o.legs === 'plates') a.add(own, THIGH.plate((k) => -0.345 + 0.05 * Math.abs(k * 2 - 1), (k) => -0.075 + 0.055 * (s > 0 ? k : 1 - k), ...out(-0.55, 1.75), 0.018, { n: 10, m: 13, soft: 0.007 })); if (o.legs === 'plates') a.add(trim, THIGH.plate(-0.3, -0.13, ...out(1, 1.12), 0.0195, { n: 6, m: 1, soft: 0.001 })); else { a.add(trim, THIGH.plate(-0.4, 0.02, ...out(1.5, 1.62), 0.0135, { n: 8, m: 1, soft: 0.001 })); a.add(pocket, ...[-0.24].map((y) => { const [x, , z] = THIGH.point(y, 0.55 * s, 0.026); return place(box(0.095, 0.12, 0.034, 0.012), x, y, z, 0, 0.55 * s); })); } a.add(strap, THIGH.ring(-0.392, -0.366, 0.006, 26, 0.003));
      if (s < 0) { const [x, , z] = THIGH.point(-0.17, -1.35, 0.03); a.add(BLACK, place(box(0.036, 0.15, 0.085, 0.01), x - 0.006, -0.17, z, 0.06), place(box(0.03, 0.065, 0.042, 0.01), x - 0.006, -0.082, z - 0.018, 0.3)); a.add(STEEL, place(box(0.028, 0.02, 0.07, 0.004), x - 0.006, -0.095, z + 0.02)); }
      else { const [x, , z] = THIGH.point(-0.19, 1.3, 0.036); a.add(pocket, place(box(0.05, 0.12, 0.1, 0.014), x, -0.19, z, 0, 0.1)); a.add(strap, place(box(0.055, 0.035, 0.104, 0.008), x, -0.145, z, 0, 0.1)); }
      f.add(suit, SHIN.tube(-0.44, 0.03, 10, 26)); f.add(own, SHIN.plate((k) => -0.375 + 0.02 * Math.abs(k * 2 - 1), (k) => -0.085 - 0.02 * Math.abs(k * 2 - 1), -1.35, 1.35, 0.017, { n: 10, m: 14, soft: 0.006 })); f.add(second, ...(o.legs === 'plates' ? [SHIN.plate(-0.35, -0.12, -0.34, 0.34, 0.025, { n: 8, m: 6 })] : [0, 1, 2].map((i) => SHIN.plate(-0.33 + i * 0.075, -0.28 + i * 0.075, -0.9, 0.9, 0.0225, { n: 2, m: 8, soft: 0.003 }))), SHIN.plate(-0.36, -0.12, Math.PI - 1, Math.PI + 1, 0.012, { n: 6, m: 8 }));
      const knee = new Form([[-0.075, 0.03, 0.036, 0.02], [-0.05, 0.055, 0.056, 0.03], [0, 0.062, 0.058, 0.04, 2.9], [0.05, 0.055, 0.05, 0.03, 2.9], [0.085, 0.038, 0.036, 0.02, 2.8]]);
      f.add(own, knee.plate((k) => -0.07 + 0.035 * Math.abs(k * 2 - 1), (k) => 0.082 - 0.03 * Math.abs(k * 2 - 1), -1.25, 1.25, 0.014, { n: 8, m: 10 }).translate(0, 0, 0.006)); f.add(trim, knee.plate(-0.03, -0.019, -0.6, 0.6, 0.0155, { n: 1, m: 6, soft: 0.001 }).translate(0, 0, 0.006));
      // A boot: the form lies down, so what was up is ahead.
      const lay = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2).scale(1, 1, 1);
      h.add({ hex: 0x1d1f1f, rough: 0.6, metal: 0.15, scale: 0.3 }, lay(FOOT.tube(-0.099, 0.184, 14, 24)).translate(0, -0.018, 0)); h.add(own, lay(FOOT.plate(0.085, 0.178, Math.PI - 1.7, Math.PI + 1.7, 0.006, { n: 6, m: 10 })).translate(0, -0.018, 0)); h.add(BLACK, place(box(0.112, 0.024, 0.3, 0.01), 0, -0.058, 0.04)); h.add(second, SHIN.ring(-0.43, -0.4, 0.016, 28).translate(0, RIG.leg[1], 0));
      }
      foot.position.y = -RIG.leg[1]; low.position.y = -RIG.leg[0]; top.position.set(s * RIG.hip[0], RIG.hip[1], RIG.hip[2]);
      put(top, a); put(low, f); put(foot, h); low.add(foot); top.add(low); this.hips.add(top); this.legs.push({ top, low, foot, side: s });
    }

    const helm = new Batch(), glassy = new Batch();
    helmetParts(o.helmet, o, helm, glassy);
    if (o.crest) for (const s of [1, -1]) for (let i = 0; i < 9; i++) { // two wings of steel feathers behind the head, each over the next, open at the top
      const a = s * (0.13 + i * 0.215), long = 0.16 - 0.0062 * i - 0.02 * (i === 0 ? 1 : 0), back = -0.05 - 0.0035 * i, set = (g: T.BufferGeometry) => g.rotateY(s * 0.16).rotateZ(-a).translate(0, 0.128, back);
      helm.add(i % 2 ? second : { ...second, hex: 0x6f767c }, set(box(0.05, long, 0.009, 0.004).translate(s * 0.004, 0.092 + long / 2, 0))); helm.add(trim, set(box(0.004, long * 0.8, 0.012, 0.001).translate(s * 0.02, 0.092 + long * 0.5, 0)));
    } put(this.head, helm); put(this.head, glassy, glass); this.head.position.y = RIG.head; this.head.scale.setScalar(1.06); this.chest.add(this.head);
    const cloak = new T.Mesh(cloth(), weave(this.cape.mul(0.42), wind.add(uniform(seed * 1.7)), gust, 0.022)); cloak.rotation.y = Math.PI; cloak.scale.set(0.84, 1.13, 1.05); cloak.position.set(0, 0.41, -0.055); cloak.castShadow = cloak.receiveShadow = true; this.chest.add(cloak);
    this.scorch(cloak.material as T.MeshStandardNodeMaterial, true, seed);
    const shawl = new T.Mesh(cowl(), scarf(this.cape)); this.scorch(shawl.material as T.MeshStandardNodeMaterial, false, seed); shawl.castShadow = shawl.receiveShadow = true; this.chest.add(shawl);
    const gun = put(this.hips, rifle()); // it hangs at their left hip, ready to be grabbed
    gun.scale.setScalar(1.14); gun.position.set(0.16 + 0.02 * (seed % 2), 0.05, 0.175); gun.rotation.set(-0.05, 0.75, 0.2 + 0.1 * (seed % 3));
    this.hips.add(this.chest); this.body.add(this.hips); this.body.scale.setScalar(this.size);
    let part = 0; this.body.traverse((q) => { q.userData.mark = part++ * 0.173; }); // so no two of them are black in the same place
    this.pose(STAND);
  }

  /** The paint of all of it, with what the battle left on it. */
  private sooty(seed: number): T.Material {
    const m = coating(false), base = m.colorNode as T.Node<'vec3'>, rough = m.roughnessNode as T.Node<'float'>, metal = m.metalnessNode as T.Node<'float'>, { soot } = this, mine = uniform(seed * 0.37);
    const p = positionLocal, at = vec2(p.x.add(p.z.mul(0.7)), p.y.sub(p.z.mul(0.5))).add(mine).add(userData('mark', 'float') as unknown as T.Node<'float'>), big = texture(mottle, at.mul(vec2(2.3, 1.5))).r, fine = texture(mottle, at.mul(vec2(13, 8))).g, noise = big.mul(0.9).add(fine.mul(0.1)).toVar(), edge = float(0.72).sub(soot.mul(0.38));
    // Smoke has no edge: thin at the rim, black in the middle, and a gray film over everything. Whatever was hot ran up or down, and the mud is on the boots.
    const down = smoothstep(1.7, 0.2, positionWorld.y.sub(this.ground)).mul(0.07), under = normalLocal.y.negate().add(0.25).max(0).mul(0.16), burnt = smoothstep(edge.sub(0.2), edge.add(0.3), noise.add(down).add(under)).mul(fine.mul(0.3).add(0.85)).min(1).mul(0.8), dust = smoothstep(0.2, 0.75, texture(mottle, at.mul(2.1).add(0.4)).g).mul(0.36).add(0.42).mul(soot.min(1));
    const run = smoothstep(0.58, 0.8, texture(mottle, vec2(at.x.mul(8), at.y.mul(0.8))).g).mul(soot.min(1)).mul(0.6), mud = smoothstep(0.62, 0.05, positionWorld.y.sub(this.ground).add(noise.mul(0.5)).sub(0.2)).mul(soot.min(1)).mul(0.85);
    const dirt = burnt.max(run).toVar();
    m.colorNode = Fn(() => mix(mix(mix(base, vec3(0.085, 0.077, 0.066), dust), vec3(0.016, 0.015, 0.014), dirt), vec3(0.075, 0.052, 0.03), mud))() as unknown as T.Node<'vec3'>;
    m.roughnessNode = mix(mix(rough, float(0.92), dirt.max(dust)), float(0.96), mud); m.metalnessNode = mix(metal.mul(dust.max(mud).oneMinus()), 1, dirt.mul(mud.oneMinus())); // black metal, because everything else shines a little
    return m;
  }
  /** The same for cloth, and the hem of a cape has holes in it. */
  private scorch(m: T.MeshStandardNodeMaterial, hem: boolean, seed: number): void {
    const p = positionLocal, mine = uniform(seed * 0.29), at = p.xy.mul(vec2(1, 0.7)).add(p.z.mul(0.4)).add(mine), n = texture(mottle, at.mul(1.9)).r.mul(0.75).add(texture(mottle, at.mul(8)).g.mul(0.25)).toVar(), low = hem ? smoothstep(0.35, 1, uv().y).mul(0.24) : float(0);
    m.colorNode = (m.colorNode as T.Node<'vec3'>).mul(float(1).sub(smoothstep(0.4, 0.62, n.add(low)).mul(this.soot.min(1)).mul(0.9)));
    if (!hem) return;
    const q = uv(), torn = texture(mottle, vec2(q.x.mul(1.7).add(mine), q.y.mul(0.35))).r.mul(0.7).add(texture(mottle, q.mul(vec2(5, 2)).add(mine)).g.mul(0.3));
    m.opacityNode = q.y.add(torn.sub(0.45).mul(0.55).mul(this.soot.min(1))).lessThan(1.001).select(1, 0); m.alphaTest = 0.5;
  }
  private static bend(top: T.Object3D, low: T.Object3D, to: T.Vector3, pole: T.Vector3, [a, b]: readonly [number, number], knee: boolean): void {
    const d = to.clone().sub(top.position), far = Math.max(0.05, Math.min(a + b - 0.002, d.length())), u = d.normalize(), v = pole.clone().addScaledVector(u, -pole.dot(u)).normalize(), c = (a * a + far * far - b * b) / (2 * a * far), s = Math.sqrt(Math.max(0, 1 - c * c));
    const one = u.clone().multiplyScalar(c).addScaledVector(v, s), Y = one.clone().negate(), Z = v.clone().multiplyScalar(knee ? 1 : -1); Z.addScaledVector(Y, -Z.dot(Y)).normalize();
    const X = Y.clone().cross(Z), cos = (a * a + b * b - far * far) / (2 * a * b);
    top.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(X, Y, Z));
    low.rotation.set((knee ? 1 : -1) * (Math.PI - Math.acos(Math.max(-1, Math.min(1, cos)))), 0, 0);
  }

  pose(p: Stance): void {
    const { hips, chest, head } = this;
    hips.position.set(p.shift, RIG.hips - p.sink, 0); hips.rotation.set(0, p.turn, p.tilt);
    chest.rotation.set(...p.chest); head.rotation.set(...p.head);
    for (const { pad, top, low, hand, side } of this.arms) {
      const { hand: h, elbow: e, wrist: w } = side < 0 ? p.right : p.left; // their right is on your left
      Trooper.bend(top, low, new T.Vector3(side * h[0], h[1], h[2]), new T.Vector3(side * e[0], e[1], e[2]), RIG.arm, false);
      const way = new T.Vector3(0, -1, 0).applyQuaternion(top.quaternion); way.z = 0; // it hangs on the shoulder, so it goes only a part of the way, and never turns
      pad.quaternion.identity().slerp(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, -1, 0), way.normalize()), 0.72);
      hand.rotation.set(w[0], w[1] * side, w[2] * side);
      if (side < 0) { this.fist.rotation.copy(hand.rotation); this.fist.visible = (p.grip ?? 0) > 0.35; hand.visible = !this.fist.visible; }
    }
    hips.updateMatrix();
    const back = hips.matrix.clone().invert(), turn = new T.Quaternion().setFromEuler(hips.rotation).invert();
    for (const { top, low, foot, side } of this.legs) {
      const to = new T.Vector3(side * 0.128, RIG.ankle, 0.02 + side * p.step).applyMatrix4(back), ahead = new T.Vector3(side * 0.22, 0, 1).applyQuaternion(turn);
      Trooper.bend(top, low, to, ahead, RIG.leg, true);
      foot.quaternion.copy(top.quaternion).multiply(low.quaternion).invert().multiply(turn).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), side * 0.24));
    }
  }

  /** The cape has the color of their place in the squad. */
  dress(hex: number): void { const c = new T.Color(hex); this.cape.value.set(c.r, c.g, c.b); }
  /** They stay on the planet this time. */
  dispose(): void { this.body.removeFromParent(); this.body.traverse((o) => { if (o instanceof T.Mesh) { if (o.geometry !== rolled && o.geometry !== cloth()) o.geometry.dispose(); (o.material as T.Material).dispose(); } }); }

  /** The middle of the helmet, in the world. */
  face(out = new T.Vector3()): T.Vector3 { return this.head.localToWorld(out.set(0, 0.14, 0)); }
}
