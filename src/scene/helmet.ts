import * as T from 'three/webgpu';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { block, plate } from './gear';
import { knob } from './tower';

// A diver from behind: the helmet with the port in it, the collar and the cape. The helmet is 2 across,
// its middle is at zero, y is up, and the back of the head is toward +z. The shapes follow the picture Scott sent.

type Pt = [x: number, y: number, z: number];
const DEEP = 1.15, SQUARE = 2 / 2.35; // how much longer than wide it is, and how boxy
/** The port: where its middle is, and how far it sticks out. */
export const PORT = { y: -0.4, z: 1.26 };

const pow = (v: number) => Math.sign(v) * Math.abs(v) ** SQUARE;
/** How wide the helmet is at a height: a dome on top, and a skirt that draws in toward the neck. */
const wide = (y: number) => (y > 0 ? (1 - Math.min(1, y / 1.03) ** 2.5) ** (1 / 2.1) : 1);
const at = (a: number, y: number, r: number): Pt => [pow(Math.sin(a)) * r, y, pow(Math.cos(a)) * r * DEEP];
/** Which way to turn from the back to get to `x` at that height. */
const toward = (x: number, r: number) => { const s = Math.min(1, Math.abs(x) / r) ** (1 / SQUARE); return Math.sign(x) * Math.asin(s); };

function skin(rows: Pt[][], crease = 0): T.BufferGeometry {
  const out: number[] = [];
  for (let i = 1; i < rows.length; i++) for (let k = 1; k < rows[i].length; k++) {
    const a = rows[i - 1][k - 1], b = rows[i - 1][k], c = rows[i][k - 1], d = rows[i][k];
    out.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(out), 3));
  return toCreasedNormals(g, crease || 1.2);
}
const steps = (from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
/** All the way around, through [height, radius] steps from the top down. */
const around = (rows: [number, number][], sides: number, crease = 0.45) => skin(rows.map(([y, r]) => steps(-Math.PI, Math.PI, sides).map((a) => at(a, y, r))), crease);

/** A raised panel that follows the helmet, between two edges that may differ with the height. */
function panel(high: number, low: number, edge: (y: number) => [number, number], lift: number, base: (y: number) => number, n = 14): T.BufferGeometry {
  const B = 0.035, ys = [high, high - B, ...steps(high - B, low + B, n).slice(1, -1), low + B, low];
  return skin(ys.map((y, j) => {
    const [l, r] = edge(y), rim = j === 0 || j === ys.length - 1;
    return [l, l + B, ...steps(l + B, r - B, 8).slice(1, -1), r - B, r].map((x, i, all) => { const up = rim || i === 0 || i === all.length - 1 ? -0.03 : lift, R = base(y); return at(toward(x, R), y, R + up); });
  }), 0.5);
}
const flank = (y: number) => 1.045 - 0.1 * Math.max(0, -y - 0.12) - 0.4 * Math.max(0, -y - 0.5); // the skirt

const arc = (r0: number, r1: number, from: number, to: number, n = 20) => [...steps(from, to, n).map((a) => ({ x: Math.cos(a) * r1, y: Math.sin(a) * r1 })), ...steps(to, from, n).map((a) => ({ x: Math.cos(a) * r0, y: Math.sin(a) * r0 }))];

/** The parts of the helmet, by what they are made of. */
export function helmet(): Record<'dome' | 'spine' | 'skirt' | 'dark' | 'steel' | 'pale', T.BufferGeometry> {
  const dome = around([...steps(0, 1, 26).map((k): [number, number] => { const y = 1.03 * Math.sin((1 - k) * Math.PI / 2); return [y, Math.max(0.001, wide(y))]; }), [-0.05, 1]], 72, 1.2);
  const spineEdge = (y: number): [number, number] => { const w = 0.2 + 0.13 * Math.max(0, 0.9 - y); return [-w, w]; };
  const spine = [
    panel(0.93, 0.27, spineEdge, 0.05, wide), panel(0.86, 0.34, (y) => { const w = spineEdge(y)[1] - 0.085; return [-w, w]; }, 0.075, wide), panel(0.8, 0.5, (y) => { const w = spineEdge(y)[1] - 0.17; return [-w, w]; }, 0.1, wide, 8), // steps, like a ridge
    ...[-1, 1].flatMap((s) => [0.62, 0.72].map((y) => panel(y + 0.022, y - 0.022, () => (s < 0 ? [-0.2, -0.13] : [0.13, 0.2]), 0.092, wide, 2))),
  ];
  const skirt = [
    around([[0.31, 0.93], [0.315, 1.02], [0.28, 1.05], [0.02, 1.062], [-0.1, 1.055], [-0.125, 1.03], [-0.128, 1.0]], 64),
    around([[-0.13, 1.0], [-0.135, 1.035], [-0.16, 1.052], [-0.36, 1.03], [-0.55, 0.965], [-0.86, 0.81], [-0.96, 0.74], [-0.99, 0.68], [-0.97, 0.58]], 44),
  ];
  const plates = [-1, 1].flatMap((s) => {
    const e = (a: number, b: number) => (): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
    return [panel(0.25, 0.09, e(0.43, 0.8), 0.022, () => 1.056, 4), panel(-0.2, -0.33, e(0.52, 0.86), 0.02, flank, 4), panel(-0.68, -0.88, e(0.2, 0.52), 0.02, flank, 4)];
  });
  const put = (g: T.BufferGeometry) => g.translate(0, PORT.y, PORT.z);
  const dark = [
    ...plates, panel(0.29, -0.06, () => [-0.36, 0.36], 0.045, () => 1.056, 6),
    put(plate(arc(0.4, 0.6, -0.7, Math.PI + 0.7, 40), 0.48, -0.41, 0.05)), put(plate(arc(0.41, 0.47, -0.7, Math.PI + 0.7, 40), 0.05, -0.08, 0.02)), // the arch over the port
    ...[-1, 1].map((s) => plate([{ x: -0.21, y: -0.03 }, { x: 0.21, y: -0.03 }, { x: 0.21, y: 0.03 }, { x: -0.21, y: 0.03 }], 0.1, 0, 0.014).rotateZ(s * 0.5).translate(0, 0.17, 1.17)), // the cross above it
    put(knob([[0.44, -0.3], [0.44, -0.16], [0.41, -0.12], [0.385, -0.12], [0.37, -0.02], [0.33, 0.01], [0.3, 0.01], [0.27, -0.04], [0.255, -0.04]], 0, 0, 48)),
  ];
  const beside = (g: T.BufferGeometry, s: number) => g.rotateY((s * Math.PI) / 2).translate(s * 1.035, -0.26, 0.05);
  dark.push(...[-1, 1].map((s) => beside(plate(Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + (i / 10) * Math.PI * 2, r = i % 2 ? 0.066 : 0.165; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }), 0.03, 0.02, 0.006), s)));
  const teeth = Array.from({ length: 18 }, (_, i) => put(block(0, 0, 0, 0.022, 0.05, 0.03, 0.006).translate(0, 0.205, -0.055).rotateZ((i / 18) * Math.PI * 2)));
  const steel = [
    put(knob([[0.255, -0.1], [0.255, -0.03], [0.24, -0.015], [0.232, -0.03], [0.232, -0.09], [0.17, -0.09], [0.17, -0.02], [0.155, -0.005], [0.14, -0.02], [0.135, -0.09], [0.085, -0.09], [0.085, -0.045], [0.065, -0.035], [0.05, -0.05], [0, -0.055]], 0, 0, 48)), ...teeth,
    ...[-1, 1].map((s) => knob([[0, 0.05], [0.03, 0.05], [0.034, 0.03], [0.034, -0.03]], s * 0.62, 0.17, 12).translate(0, 0, 1.05)),
  ];
  const ear = (s: number) => [knob([[0.3, -0.08], [0.3, 0.02], [0.27, 0.05], [0.22, 0.05], [0.2, 0.02], [0, 0.02]], 0, 0, 28)].map((g) => beside(g, s));
  const all = (l: T.BufferGeometry[]) => mergeGeometries(l.map((g) => { g.deleteAttribute('uv'); return g; }))!;
  return { dome, spine: all(spine), skirt: all(skirt), dark: all(dark), steel: all(steel), pale: all([...ear(-1), ...ear(1)]) };
}

/** The ring the helmet stands in. */
export function collar(): Record<'steel' | 'pale' | 'dark', T.BufferGeometry> {
  const row = (rows: [number, number][], sides = 60) => around(rows, sides), all = (l: T.BufferGeometry[]) => mergeGeometries(l)!;
  const blocks = Array.from({ length: 22 }, (_, i) => { const a = ((i - 10.5) / 22) * 3.6, r = 0.91, p = at(a, -1.2, r); return block(0, 0, 0, i % 3 ? 0.13 : 0.2, 0.1, 0.05, 0.015).rotateY(Math.atan2(p[0] / 1, p[2] / DEEP)).translate(...p); });
  return {
    dark: row([[-0.8, 0.6], [-1.02, 0.64], [-1.5, 0.7]]),
    steel: row([[-1.03, 0.66], [-1.02, 0.84], [-1.05, 0.88], [-1.1, 0.89], [-1.12, 0.86], [-1.14, 0.86], [-1.16, 0.9], [-1.26, 0.92], [-1.3, 0.88]]),
    pale: all(blocks),
  };
}

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The cape: over the shoulders, and straight down from there in folds. */
export function cape(): T.BufferGeometry {
  const AROUND = 150, DOWN = 60, pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= AROUND; i++) {
    const v = j / DOWN, a = ((i / AROUND) * 2 - 1) * 2.4, s = Math.sin(a), c = Math.cos(a);
    const out = smooth(0, 0.42, v), side = Math.abs(s);
    // Folds start at the collar and at the shoulders, and get deeper on the way down.
    const crest = (x: number) => 1 - Math.abs(Math.sin(x)) ** 0.8 * 1.5, sag = v * (4 + 3 * side);
    const fold = smooth(0, 0.05, v) * (0.5 + 0.5 * v) * (0.06 * 1.55 * crest(a * 4.6 + 0.9 * Math.sin(v * 4) + 0.4) + 0.06 * crest(a * 8.3 - 1.1 * Math.sin(v * 3 + 1) + 2) + 0.03 * Math.sin(a * 23 + 3 * Math.sin(v * 6))) + 0.05 * smooth(0.01, 0.06, v) * smooth(0.3, 0.12, v) * Math.sin(sag * 4.4 - Math.cos(a * 1.6) * 3);
    const w = 0.9 + 1.42 * out + fold * 1.6, d = 1 + 0.32 * out + fold * 2.2 * smooth(0, 0.1, v);
    const y = -1.2 + 0.09 * smooth(0.05, 0, v) - 0.42 * v - 0.3 * out * side ** 3 - 4.6 * smooth(0.24, 1, v) ** 1.15 - 0.07 * Math.cos(a * 2) * out;
    pos.push(pow(s) * w, y, pow(c) * d); uv.push(i / AROUND, v);
    if (i && j) { const n = AROUND + 1, q = j * n + i; index.push(q - n - 1, q - 1, q - n, q - n, q - 1, q); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

/** Someone who is still in the tank: small and far away, facing you, feet at zero and 5 tall. */
export function sleeper(): T.BufferGeometry {
  const pill = (r: number, long: number, x: number, y: number, z = 0, tilt = 0, sx = 1) => new T.CapsuleGeometry(r, long, 3, 10).scale(sx, 1, 1).rotateZ(tilt).translate(x, y, z), ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => new T.SphereGeometry(r, 16, 10).scale(sx, sy, sz).translate(x, y, z);
  const parts = [
    ball(0.4, 0, 4.5, 0, 0.92, 1.02, 1.05), new T.CylinderGeometry(0.36, 0.27, 0.32, 14).translate(0, 4.24, 0.03), new T.CylinderGeometry(0.2, 0.24, 0.3, 10).translate(0, 4, 0),
    pill(0.42, 0.5, 0, 3.35, 0, 0, 1.15), new T.CylinderGeometry(0.62, 0.42, 0.75, 6, 1).scale(1, 1, 0.75).translate(0, 3.42, 0.02), new T.BoxGeometry(0.5, 0.42, 0.2).translate(0, 3.5, 0.42), new T.CylinderGeometry(0.42, 0.4, 0.5, 12).scale(1, 1, 0.85).translate(0, 2.6, 0), ...[-0.3, -0.1, 0.1, 0.3].map((x) => new T.BoxGeometry(0.16, 0.24, 0.14).translate(x, 2.56, 0.36)), ball(0.42, 0, 2.35, 0, 1, 0.7, 0.85),
    ...[-1, 1].flatMap((s) => [ball(0.3, s * 0.66, 3.74, 0, 0.95, 1, 1), new T.BoxGeometry(0.3, 0.34, 0.16).translate(s * 0.23, 1.1, 0.17), pill(0.155, 0.62, s * 0.72, 3.25, 0, s * 0.12), pill(0.14, 0.62, s * 0.78, 2.4, 0.08, -s * 0.03), pill(0.2, 0.75, s * 0.23, 1.68, 0, s * 0.03), pill(0.165, 0.75, s * 0.25, 0.68, 0, 0), ball(0.2, s * 0.26, 0.1, 0.1, 0.8, 0.5, 1.4)]),
  ].map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; });
  return mergeGeometries(parts)!;
}
