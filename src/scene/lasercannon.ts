import * as T from 'three/webgpu';
import type { Point } from '../game/parts';
import { drum, rod } from './emplacement';
import { ball, bend } from './fillings';
import { block, plate } from './gear';
import { Batch, type Coat } from './paint';

// The LAS-98 Laser Cannon, shaped after its pictures on the Helldivers Wiki, and cut in two behind its light: the drum at the back, and
// all the rest. Drawn from the side, the muzzle to the right, in hundredths of its length, with the way of the light at y = 0.
// `cannon` turns it so that it points away from you (-z), in meters.

const BLACK: Coat = { hex: 0x2b2f31, rough: 0.45, metal: 0.45, worn: 0.5 }, DARK: Coat = { hex: 0x15181a, rough: 0.65, metal: 0.25 }, STEEL: Coat = { hex: 0xaeb5b7, rough: 0.26, metal: 0.9 }, YELLOW: Coat = { hex: 0xd6b414, rough: 0.42, metal: 0.15, worn: 0.8 }, ORANGE: Coat = { hex: 0xd98a12, rough: 0.5, metal: 0.1 }, GRIP: Coat = { hex: 0x202426, rough: 0.75, metal: 0.1 };
const GOLD: Coat = { hex: 0xc08a3c, rough: 0.26, metal: 0.75 };
const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
const along = (steps: [number, number][], y: number, n = 24, z = 0) => drum(steps.map(([x, r]) => [r, x] as [number, number]), n).rotateZ(-Math.PI / 2).translate(0, y, z);
/** Meters in one step of the drawing. */
export const SIZE = 0.0115;

/** Crumpled foil: a tube that nobody has smoothed. `fine` is how many creases it has for its size. */
export function foil(points: number[][], r: number, wild: number, fine = 1): T.BufferGeometry {
  const g = bend(points, r, 14, 46), p = g.attributes.position, v = new T.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const at = v.clone(); v.multiplyScalar(fine); const k = Math.sin(v.x * 1.9 + v.y * 2.3) * Math.sin(v.y * 2.9 - v.z * 1.7) + 0.6 * Math.sin(v.x * 3.7 - v.z * 3.1 + v.y); p.setXYZ(i, at.x, at.y + k * wild, at.z + k * wild * Math.sign(at.z || 1)); }
  g.deleteAttribute('normal'); g.computeVertexNormals(); return g;
}

function drumPart(b: Batch): void {
  b.add(BLACK, along([[0, 0], [0.2, 4], [0.6, 5.4], [1.2, 5.4], [1.4, 7], [3.2, 7.3], [3.4, 6.7], [5, 6.7], [18.6, 6.7], [18.8, 7.3], [20.6, 7.3], [21, 6.6], [21, 1.6], [20.2, 1.5], [20.2, 0]], 0, 40));
  b.add(STEEL, ...[2.4, 4.4, 17.6, 19.6].map((x) => along([[x - 0.35, 6.8], [x - 0.3, 7.75], [x + 0.3, 7.75], [x + 0.35, 6.8]], 0, 40)), ...[0.4, 1.45, 2.5, 3.55, 4.6, 5.65].map((a) => block(11, 7.1, 0, 14.4, 0.7, 0.9, 0.12).rotateX(a)));
  b.add(ORANGE, ...[-1, 1].map((s) => block(11, 1.2, s * 6.72, 8, 5.4, 0.5, 0.1)), block(11, 6.75, 0, 8.6, 0.5, 5.2, 0.1)); b.add(DARK, ...[-1, 1].flatMap((s) => [block(11, 3, s * 7, 7, 0.9, 0.1, 0.02), ...[0, 1, 2].map((i) => block(12.4, 1.5 - i * 1, s * 7, 4, 0.4, 0.1, 0.02))]), block(11, 7.02, -1.6, 7, 0.1, 1, 0.02), block(12.4, 7.02, 0.2, 4.2, 0.1, 0.45, 0.02), block(12.4, 7.02, 1.2, 4.2, 0.1, 0.45, 0.02), ball(0.75, 8.6, 7, 0.7, 1, 0.12, 1, 14));
  b.add(BLACK, bend([[7, -2.4, 7.2], [11, -2.2, 7.8], [16, -2, 7.8], [20.4, -1.4, 7.3]], 0.42, 7, 20), block(8, -2.4, 7.4, 2.4, 1.6, 1.4, 0.2)); b.add(DARK, along([[-0.7, 2.6], [-0.7, 3.2], [0.3, 3.4]], 0, 24), block(-0.4, 0, 0, 0.9, 8, 1.3, 0.2));
  b.add({ hex: 0xff5a20, glow: 5 }, along([[20.9, 1.55], [20.95, 0]], 0, 24));
}

function mainPart(b: Batch): void {
  // The frame around what gets hot, and the foil that is stuffed in there.
  b.add(BLACK, along([[21, 1.9], [21, 7.2], [22.4, 7.4], [23.6, 6.4]], 0, 32), plate(P([22.4, -7.8], [52, -7.8], [52, -5.8], [22.4, -5.8]), 9.4, 0, 0.4), plate(P([22.4, 3.8], [52.4, 3.8], [52.4, 7.6], [22.4, 7.6]), 9.4, 0, 0.5), block(24, -1, 0, 2.4, 11, 9.4, 0.4), block(51.6, -0.6, 0, 3, 13.6, 10.6, 0.6)); b.add(DARK, along([[20.96, 0], [20.96, 1.95]], 0, 24));
  b.add(GOLD, foil([[25, -1, 0], [32, -1.2, 0], [40, -0.8, 0], [49, -1, 0]], 4.4, 0.42), foil([[37, 1, 4], [42, -2.6, 5.4], [47, -6, 5.6], [56, -7.8, 5.2], [68, -6.6, 4.6]], 1.9, 0.3), foil([[37, 1, -4], [42, -2.6, -5.4], [47, -6, -5.6], [56, -7.8, -5.2], [68, -6.6, -4.6]], 1.9, 0.3));
  for (const s of [-1, 1]) { b.add(BLACK, ...[2.6, -2.2, -5.2].map((y) => rod([23, y, s * 5.4], [51, y, s * 5.4], 0.42, 8)), ...[26, 38, 49.6].map((x) => rod([x, 4, s * 5.4], [x, -6.4, s * 5.4], 0.42, 8))); b.add(GOLD, along([[0, 0], [0, 2.2], [0.9, 2], [1.2, 1.2], [1.2, 0]].map(([a, r]) => [a, r] as [number, number]), 0, 20).rotateY(-s * Math.PI / 2).translate(31.6, -1, s * 5)); }
  // The box on top.
  b.add(BLACK, plate(P([28, 7.4], [51, 7.4], [51, 9.4], [49, 10.6], [49, 14.6], [47.6, 15.6], [30, 15.6], [28, 14.6]), 8.4, 0, 0.5)); b.add(DARK, ...[-1, 1].map((s) => block(38.5, 11.2, s * 4.6, 17.6, 1.6, 1.4, 0.3)), ...Array.from({ length: 9 }, (_, i) => block(31 + i * 1.3, 15.8, 0, 0.6, 0.7, 5.6, 0.08))); b.add({ ...BLACK, hex: 0x3a3f41 }, block(45.4, 16, 0, 3.8, 0.9, 4.6, 0.2)); b.add({ hex: 0xc8ccc6, rough: 0.6, metal: 0.1 }, ...[-1, 1].map((s) => block(39, 9.3, s * 4.25, 9, 0.4, 0.15, 0.02)));
  // Three rails around the tube, in yellow at both ends.
  b.add({ ...STEEL, hex: 0x596064 }, along([[53, 3.3], [84, 3.3]], 0, 28)); b.add(STEEL, ...[[5.2, 0], [-3.4, 4.4], [-3.4, -4.4]].map(([y, z]) => rod([53, y, z], [84, y, z], 0.62, 10))); b.add(DARK, ...[62, 70, 78].map((x) => along([[x, 3.4], [x, 4], [x + 1.2, 4], [x + 1.2, 3.4]], 0, 28)));
  b.add(YELLOW, ...[[4, 0], [-2.6, 3.4], [-2.6, -3.4]].map(([y, z]) => along([[53.4, 1.2], [53.8, 2.9], [58.2, 2.9], [59.4, 1.6]], y, 18, z)));
  const lobed = (x0: number, x1: number, big: number) => { const n = 48, ring = (k: number): Point[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, r = big * (1 + 0.13 * Math.cos(3 * a)) * k; return { x: Math.sin(a) * r, y: Math.cos(a) * r }; }); return plate(ring(1), x1 - x0, 0, 0.4, [ring(0.62).reverse()]).rotateY(Math.PI / 2).translate((x0 + x1) / 2, 0, 0); };
  b.add(YELLOW, lobed(80.6, 96, 5.6)); b.add(DARK, lobed(95.6, 96.8, 5.9)); b.add(STEEL, lobed(96.8, 98.4, 5.6)); b.add({ hex: 0x050606, rough: 0.9 }, along([[96, 3.5], [98.6, 3.6]], 0, 28), along([[90, 0], [90, 3.4]], 0, 24));
  b.add(DARK, block(88.6, 6.5, 0, 9, 1.2, 4.6, 0.3), ...[85.6, 88.6, 91.6].flatMap((x) => [-1.3, 1.3].map((z) => drum([[1.05, 0], [1.05, 1.5], [0.7, 1.9], [0.7, 2.4], [0, 2.4]], 14).translate(x, 7, z))));
  b.add(BLACK, ...[-1.6, 0, 1.6].map((z, i) => bend([[49, 7.4, z], [55, 8 + i * 0.4, z], [68, 7.6, z * 1.2], [76, 8, z], [82, 6.8, z]], 0.4, 6, 24)));
  // Under it: a rail, and three things to hold on to.
  b.add(BLACK, plate(P([22, -9.6], [36, -9.6], [36, -7.8], [22, -7.8]), 4, 0, 0.2), plate(P([52, -10.6], [73, -10.6], [73, -5], [70, -4], [58, -4], [52, -6]), 5.6, 0, 0.5), block(84, -6.4, 0, 22, 1.4, 4, 0.2)); b.add(DARK, ...Array.from({ length: 9 }, (_, i) => block(75 + i * 1.5, -7.6, 0, 0.8, 1, 3.6, 0.08)));
  b.add(GRIP, plate(P([24, -9.4], [36, -9.4], [36, -24], [32, -24], [30.6, -16], [28, -12]), 3, 0, 0.4, [P([33.2, -15], [34.8, -15], [34.8, -22], [33.2, -22])]), plate(P([55.4, -10.4], [71, -10.4], [71, -18.6], [66.4, -18.6], [65.2, -24.8], [54, -22.6], [51.6, -21.6], [56, -13]), 3, 0, 0.4, [P([59, -17.6], [58, -21], [63.8, -22.4], [64.2, -17.6]), P([61.4, -12.4], [65.4, -12.4], [65.4, -15.4], [61.4, -15.4])]), ...[0].map(() => drum([[0, -22], [2, -21.8], [2.1, -20.6], [1.6, -20], [2, -15], [1.6, -10], [1.6, -8]], 18).translate(76.6, 0, 0)));
}

/** One of its two parts, with the cut at zero and the light at y = 0. The drum lies toward +z, the rest toward -z. */
export function cannon(part: 'drum' | 'rest'): T.BufferGeometry {
  const b = new Batch(); (part === 'drum' ? drumPart : mainPart)(b);
  return b.build((p, n) => { p.set(p.z * SIZE, p.y * SIZE, -(p.x - 21) * SIZE); n.set(n.z, n.y, -n.x); });
}
