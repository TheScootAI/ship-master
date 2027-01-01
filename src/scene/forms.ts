import * as T from 'three/webgpu';
import { float, normalView, positionLocal, positionViewDirection, reflectVector, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { mottle } from './daylight';
import type { Batch, Coat } from './paint';
import type { Palette } from './people';

// What a diver's body and armor are made from. Every part of the body is a form, a tube that changes from height to
// height, and the armor is laid onto those. In meters, facing +z.

export const TAU = Math.PI * 2;
/** Height, half the width, how far to the front and to the back, how boxy (2 is round), and how far off the middle, sideways and to the front. */
export type Row = [y: number, wide: number, front: number, back: number, boxy?: number, x?: number, z?: number];
export type Edge = number | ((k: number) => number);
export const edge = (e: Edge, k: number) => (typeof e === 'number' ? e : e(k));

export class Form {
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

export const place = (g: T.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
export const box = (w: number, h: number, d: number, r = 0.006) => { const g = new RoundedBoxGeometry(w, h, d, Math.min(w, h, d) < 0.04 ? 1 : 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)); g.deleteAttribute('uv'); return g; };
export const pin = (r: number, long: number, r2 = r, sides = 18) => { const g = new T.CylinderGeometry(r2, r, long, sides); g.deleteAttribute('uv'); return g; };
export const ball = (r: number, sx = 1, sy = 1, sz = 1) => { const g = new T.SphereGeometry(r, 20, 14).scale(sx, sy, sz); g.deleteAttribute('uv'); return g; };
export const pill = (r: number, long: number) => { const g = new T.CapsuleGeometry(r, long, 5, 12); g.deleteAttribute('uv'); return g; };
export type V3 = [number, number, number];
/** Between two angles on side `s`, that can change on the way up. */
export const flank = (s: number, a: Edge, c: Edge): [Edge, Edge] => (s > 0 ? [a, c] : [(k) => -edge(c, k), (k) => -edge(a, k)]);
export const pair = (f: (s: number) => T.BufferGeometry[]) => [...f(1), ...f(-1)];
/** A small round thing on a form, facing out. */
export const button = (f: Form, y: number, a: number, lift: number, r: number, long = 0.006) => { const [x, , z] = f.point(y, a, lift); return place(pin(r, long, r * 0.85, 14), x, y, z, Math.PI / 2, a); };
/** Pointed, from the middle of its foot toward `tip`. */
export const spike = (from: V3, tip: V3, r: number) => { const d = new T.Vector3(...tip).sub(new T.Vector3(...from)), g = new T.ConeGeometry(r, d.length(), 7).translate(0, d.length() / 2, 0); g.deleteAttribute('uv'); return g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())).translate(...from); };

// Under the armor.
export const TORSO = new Form([[-0.1, 0.148, 0.108, 0.104], [0.02, 0.157, 0.114, 0.104], [0.14, 0.169, 0.122, 0.114], [0.27, 0.183, 0.13, 0.125], [0.36, 0.188, 0.123, 0.122], [0.425, 0.15, 0.097, 0.1], [0.468, 0.09, 0.075, 0.083], [0.5, 0.066, 0.064, 0.072], [0.6, 0.06, 0.06, 0.066]]);
export const PELVIS = new Form([[-0.16, 0.12, 0.085, 0.095], [-0.08, 0.158, 0.108, 0.125], [0, 0.163, 0.115, 0.122], [0.1, 0.15, 0.11, 0.106]]);
export const UPPER = new Form([[0.02, 0.055, 0.058, 0.058], [-0.06, 0.06, 0.063, 0.062], [-0.17, 0.054, 0.058, 0.056], [-0.29, 0.045, 0.047, 0.047]]), FORE = new Form([[0.02, 0.046, 0.046, 0.048], [-0.07, 0.053, 0.053, 0.053], [-0.18, 0.043, 0.044, 0.042], [-0.27, 0.034, 0.036, 0.034]]);
export const SHOULDER = new Form([[0.095, 0.001, 0.001, 0.001], [0.086, 0.046, 0.05, 0.05, 2.8], [0.062, 0.073, 0.082, 0.082, 3], [0.01, 0.083, 0.094, 0.094, 3.1], [-0.06, 0.081, 0.09, 0.09, 3], [-0.12, 0.072, 0.08, 0.08, 2.8]]);
export const THIGH = new Form([[0.05, 0.088, 0.09, 0.1], [-0.08, 0.092, 0.098, 0.1], [-0.25, 0.079, 0.085, 0.082], [-0.39, 0.063, 0.066, 0.064], [-0.46, 0.06, 0.064, 0.06]]), SHIN = new Form([[0.03, 0.059, 0.062, 0.062], [-0.1, 0.061, 0.058, 0.077], [-0.24, 0.051, 0.05, 0.062], [-0.36, 0.043, 0.047, 0.05], [-0.44, 0.045, 0.05, 0.052]]);
export const FACE = new Form([[0.0, 0.05, 0.07, 0.06, 2.5], [0.03, 0.074, 0.1, 0.086, 2.6], [0.08, 0.098, 0.121, 0.112, 2.6], [0.14, 0.107, 0.125, 0.128, 2.5], [0.195, 0.104, 0.117, 0.126, 2.4], [0.242, 0.082, 0.09, 0.102, 2.2], [0.27, 0.05, 0.054, 0.062, 2], [0.285, 0.001, 0.001, 0.001, 2]]);
export const FOOT = new Form([[-0.113, 0.0005, 0.0005, 0.0005, 2], [-0.111, 0.022, 0.022, 0.028, 2.4], [-0.107, 0.033, 0.036, 0.044, 2.8], [-0.1, 0.04, 0.045, 0.05, 3], [-0.06, 0.047, 0.045, 0.062, 3], [0.06, 0.052, 0.045, 0.044, 3], [0.15, 0.049, 0.045, 0.02, 3], [0.185, 0.032, 0.04, 0.001, 3]]); // lies down: its height is how far ahead
/** A whole shoe, still standing up: the heel is round, so it takes smaller steps. */
export const shoe = (grow = 0): T.BufferGeometry[] => [FOOT.tube(-0.1129, -0.0985, 6, 24, grow), FOOT.tube(-0.099, 0.184, 14, 24, grow)];

/** Where the joints are, and how long each piece is. */
export const RIG = { hips: 0.985, chest: 0.1, head: 0.462, shoulder: [0.226, 0.37, -0.005], arm: [0.29, 0.265], hip: [0.1, -0.05, 0], leg: [0.44, 0.425], ankle: 0.07 } as const;

/** The dark things: grips, straps, soles. */
export const BLACK: Coat = { hex: 0x121415, rough: 0.55, metal: 0.25 }, STEEL: Coat = { hex: 0x8e9698, rough: 0.32, metal: 0.85, worn: 0.4 };
/** The shell of a helmet that has the port on its back. */
export const SHELL = new Form([[0.05, 0.108, 0.1, 0.128, 2.5], [0.09, 0.116, 0.112, 0.137, 2.5], [0.15, 0.12, 0.122, 0.142, 2.4], [0.2, 0.119, 0.122, 0.141, 2.4], [0.25, 0.102, 0.105, 0.121, 2.3], [0.28, 0.074, 0.077, 0.088, 2.1], [0.297, 0.042, 0.044, 0.05, 2], [0.3035, 0.018, 0.019, 0.021, 2], [0.305, 0.001, 0.001, 0.001, 2]]);

/** The part of the cape that goes around the neck: two thick rolls of cloth, over the back and the shoulders only. In front you see the armor. */
let rolled: T.BufferGeometry | null = null;
export const cowl = () => rolled ??= (() => {
  const AROUND = 48, OVER = 22, at: number[] = [], index: number[] = [];
  for (let j = 0; j <= OVER; j++) for (let i = 0; i <= AROUND; i++) {
    const t = (i / AROUND) * 2 - 1, v = j / OVER, a = Math.PI + t * 1.45, tuck = Math.max(0, Math.abs(t) - 0.8) * 5, s = Math.sin(a), c = Math.cos(a), crease = 0.006 * Math.sin(a * 5 + v * 7) + 0.005 * Math.sin(a * 13 - v * 11 + 1) * v, roll = Math.abs(Math.sin(v * Math.PI * 2)) * 0.013 * (1 + 0.45 * Math.sin(a * 3 + 0.6));
    const r = 0.108 + 0.082 * v ** 1.2 + roll + crease * v - 0.045 * tuck ** 2; at.push(s * r * (1 + 0.16 * v), 0.488 - 0.078 * v ** 1.5 - 0.03 * v * Math.max(0, c) - 0.022 * v * Math.abs(s) + 0.4 * roll, c * r * (c > 0 ? 0.98 + 0.02 * v : 1.06));
    if (i && j) { const n = AROUND + 1, q = j * n + i; index.push(q - n - 1, q - 1, q - n, q - n, q - 1, q); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
})();
export const scarf = (hue: T.Node<'vec3'>): T.Material => {
  const m = new T.MeshStandardNodeMaterial({ roughness: 0.94, metalness: 0, side: T.DoubleSide }), p = positionLocal, worn = texture(mottle, p.xy.add(p.zy).mul(2.6)).r;
  m.colorNode = hue.mul(0.13).add(0.004).mul(worn.mul(0.8).add(0.5)).mul(p.x.mul(1500).sin().mul(p.y.mul(1500).sin()).mul(0.1).add(0.95));
  return m;
};

/** Mirrored glass with a light behind it. */
export function mirrored([r, g, b]: [number, number, number]): T.Material {
  const m = new T.MeshStandardNodeMaterial({ roughness: 0.08, metalness: 1 }), slant = float(1).sub(normalView.dot(positionViewDirection).clamp(0, 1));
  const own = uniform(new T.Vector3(r, g, b));
  m.colorNode = own.mul(0.32).add(0.05);
  // What stands around them: a bright strip over their heads, and the light of the floor.
  const up = reflectVector.y, strip = smoothstep(0.42, 0.52, up).mul(smoothstep(0.72, 0.6, up)), low = smoothstep(-0.25, -0.6, up);
  m.emissiveNode = own.mul(slant.pow(2).mul(0.35).add(0.05)).add(vec3(1, 0.85, 0.62).mul(strip.mul(0.5))).add(vec3(0.75, 0.85, 1).mul(low.mul(0.16)));
  return m;
}

/** A whole outfit that one diver has for themselves, part by part, in the frames of the joints in `RIG`. Side `s` is 1 on their left. */
export interface Suit {
  visor: V3; /** The clothes under the armor, around the neck, and on the hands. */ cloth: Coat; neck: Coat; glove: Coat; /** On the back of the hand. */ knuckles: Coat;
  helmet(b: Batch, glass: Batch): void;
  /** Without a pack where a cape hangs that would let it through. */ chest(b: Batch, pack: boolean): void;
  /** `under`: also what hangs below it, which would stick out when only this is seen. */ pad(b: Batch, s: number, under: boolean): void;
  hips(b: Batch): void; arm(s: number, top: Batch, low: Batch, hand: Batch): void; leg(s: number, top: Batch, low: Batch, foot: Batch): void;
  /** The colors for a body of the crew's build. */ palette: Partial<Palette>;
}
