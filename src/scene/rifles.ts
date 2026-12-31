import type { Point } from '../game/parts';
import type { RifleKind } from '../game/zero';
import { drum, rod } from './emplacement';
import { bend } from './fillings';
import { block, plate } from './gear';
import { Batch, type Coat } from './paint';
import * as T from 'three/webgpu';

// The two rifles that get a scope on the long range, shaped after their pictures on the Helldivers Wiki.
// Drawn from the side, the muzzle to the right, in hundredths of the drawing; `built` turns them so that they point away from you (-z), in meters.

const OLIVE: Coat = { hex: 0x5d5a30, rough: 0.5, metal: 0.25, worn: 0.5 }, GREEN: Coat = { hex: 0x37452f, rough: 0.5, metal: 0.25, worn: 0.6 };
const BLACK: Coat = { hex: 0x24282a, rough: 0.45, metal: 0.45, worn: 0.45 }, DARK: Coat = { hex: 0x121415, rough: 0.7, metal: 0.2 }, STEEL: Coat = { hex: 0xb4babb, rough: 0.26, metal: 0.9 }, BROWN: Coat = { hex: 0x5a3f28, rough: 0.7, metal: 0.05 }, GOLD: Coat = { hex: 0xb98a35, rough: 0.35, metal: 0.7 };
const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
/** Round, along the barrel, through [x, radius] steps. */
const along = (steps: [number, number][], y: number, n = 20, z = 0) => drum(steps.map(([x, r]) => [r, x] as [number, number]), n).rotateZ(-Math.PI / 2).translate(0, y, z);
const ringed = (x0: number, x1: number, r: number, n: number, deep = 0.12): [number, number][] => Array.from({ length: n }, (_, i) => { const a = x0 + ((x1 - x0) * i) / n, w = (x1 - x0) / n; return [[a, r], [a + w * 0.55, r], [a + w * 0.6, r - deep], [a + w * 0.95, r - deep]] as [number, number][]; }).flat();

/** The scope, its middle at `y`, from its eyepiece at `x` on. */
function scope(b: Batch, x: number, y: number): void {
  b.add(BLACK, along([[0, 1.1], [0, 1.45], [0.2, 1.6], [1.6, 1.6], [1.8, 1.4], [3.2, 1.35], [4.2, 1.05], [7.5, 1.05], [7.7, 1.25], [12.2, 1.25], [12.4, 1.05], [14.6, 1.1], [16.4, 1.75], [21.6, 1.75], [21.8, 1.9], [23, 1.9], [23, 1.5]].map(([a, r]) => [a + x, r]), y, 26));
  b.add({ hex: 0x2f6f8f, rough: 0.08, metal: 0.6, glow: 0.12 }, along([[x + 0.25, 1.25], [x + 0.2, 0]].reverse() as [number, number][], y, 24), along([[x + 22.7, 1.55], [x + 22.75, 0]], y, 24));
  b.add(BLACK, drum(ringed(0, 1.5, 0.95, 4, 0.08).map(([a, r]) => [r, a] as [number, number]).concat([[0, 1.5]]), 22).translate(x + 6, y + 1.1, 0), drum(ringed(0, 1.4, 0.9, 4, 0.08).map(([a, r]) => [r, a] as [number, number]).concat([[0, 1.4]]), 22).rotateX(-Math.PI / 2).translate(x + 6, y, -1.1));
  b.add(STEEL, block(x + 9.9, y, 1.2, 4.4, 1.1, 0.25, 0.05)); b.add(BLACK, block(x + 6.4, y - 2, 0, 1.6, 2.6, 2.2, 0.15), block(x + 11.4, y - 2, 0, 1.6, 2.6, 2.2, 0.15), block(x + 8.9, y - 3.2, 0, 8, 0.7, 2.4, 0.1));
}

function antimateriel(b: Batch): void {
  // Stock: a skeleton with a silver strut.
  b.add(BLACK, plate(P([0, 7.6], [1.8, 7.2], [2.2, 9], [2.2, 19.4], [1.2, 20.4], [0, 20.2]), 3.4, 0, 0.3), block(9, 17, 0, 15, 1.3, 1.6, 0.2), plate(P([10.4, 10], [11.6, 9.8], [15.2, 16.4], [13.8, 16.8]), 1.4, 0, 0.1));
  b.add(OLIVE, plate(P([2.2, 17.6], [19, 17.6], [19, 21.4], [2.2, 21.4]), 3.4, 0, 0.35), block(17.6, 17.6, 0, 2.6, 4.4, 3.8, 0.25)); b.add(DARK, ...[9, 12.8, 16].map((x) => block(x, 20, 0, 2.8, 1.5, 3.5, 0.02)), ...[4, 5, 6, 7].map((x) => block(x, 20.6, 0, 0.35, 1.2, 3.55, 0.02)));
  b.add(STEEL, plate(P([2.2, 8.8], [12, 12.2], [12.8, 14.2], [2.2, 11.8]), 0.9, 0, 0.12, [0, 1, 2].map((i) => Array.from({ length: 12 }, (_, k) => ({ x: 4.6 + i * 2.6 + 0.85 * Math.cos(k * 0.5236), y: 10.6 + i * 0.75 + 0.85 * Math.sin(k * 0.5236) })))));
  // Body.
  b.add(OLIVE, plate(P([19, 15.8], [32, 15.8], [35, 19], [59.6, 19], [66.4, 19], [66.4, 21.4], [64, 24], [55, 24], [54, 23.2], [27, 23.2], [25, 21.4], [19, 21.4]), 4.6, 0, 0.45), plate(P([49, 8], [51.2, 8], [52, 12.4], [73.6, 12.4], [74, 14], [72, 16.4], [50.4, 16.4], [49, 15]), 4, 0, 0.35));
  b.add(BLACK, plate(P([24, 15.6], [49, 15.6], [49, 18.8], [35, 18.8], [32, 15.8], [24, 15.8]), 3.8, 0, 0.2), plate(P([29, 11], [48.6, 11], [48.6, 15.8], [24, 15.8], [26, 13.4], [29, 13]), 3.4, 0, 0.2), plate(P([59.6, 12.4], [79.6, 12.4], [79.6, 20.6], [77, 21.4], [66.6, 21.4], [66.6, 19], [59.6, 19]), 3.6, 0, 0.3));
  b.add(STEEL, block(42, 18, 1.5, 13.4, 1.7, 1.6, 0.15), block(42, 18, -1.5, 13.4, 1.7, 1.6, 0.15), along([[0, 0], [47, 0.45], [47.5, 0]], 18, 8)); b.add(BLACK, block(47.4, 18, 2.3, 1.5, 1.2, 0.8, 0.1));
  b.add(DARK, ...Array.from({ length: 7 }, (_, i) => plate(P([61.4 + i * 2.4, 16.8], [62.8 + i * 2.4, 16.8], [63.4 + i * 2.4, 18.4], [62 + i * 2.4, 18.4]), 3.75, 0, 0)), ...[0, 1, 2, 3].map((i) => block(57.4 + i * 4.2, 14.6, 0, 3.4, 0.9, 4.1, 0.02)), plate(P([38, 12.4], [47.6, 12.4], [48.4, 13], [48.4, 15.2], [38, 15.2]), 3.5, 0, 0));
  b.add({ hex: 0xd9dcd6, rough: 0.35, metal: 0.7 }, ...[[52.2, 18.4], [57.2, 18.4], [32, 17.4], [17.6, 18]].map(([x, y]) => along([[-0.2, 0], [0, 0.42]], 0, 10).rotateY(-Math.PI / 2).translate(x, y, 2.35)));
  b.add(BLACK, ...Array.from({ length: 26 }, (_, i) => block(28.4 + i * 1.02, 23.6, 0, 0.6, 0.7, 2.2, 0.05)), block(41, 23.2, 0, 27, 0.5, 2.2, 0.05));
  // Magazine, grip, trigger.
  b.add({ ...BLACK, hex: 0x3a3d3c }, plate(P([38.4, 4.4], [48.4, 4.4], [48.4, 11.4], [37.2, 11.4], [37.2, 6]), 2.8, 0, 0.2)); b.add(DARK, block(43.6, 7.8, 0, 6.6, 5.6, 2.95, 0.02));
  b.add(BROWN, plate(P([21.6, 4.6], [26, 3.4], [29.6, 12], [25.4, 12.6]), 2.6, 0, 0.35)); b.add(BLACK, bend([[30.4, 11.4, 0], [31, 9.8, 0], [34, 9.6, 0], [35.4, 11.2, 0]], 0.28, 6, 14), bend([[32.2, 11.6, 0], [32.8, 10.6, 0], [32.4, 10.1, 0]], 0.22, 6, 8));
  // Barrel and brake.
  b.add({ ...BLACK, hex: 0x4a5053, rough: 0.34, metal: 0.7 }, along([[79, 1.5], [114, 1.4]], 18, 20)); b.add(DARK, ...[0.7, 2.27, 3.84, 5.4].map((a) => block(96, 1.42, 0, 30, 0.12, 0.6, 0.02).rotateX(a).translate(0, 18, 0)));
  b.add(BLACK, along([[114, 1.4], [114.2, 2.2], ...ringed(114.4, 122, 2.25, 12, 0.14), [122, 2.25], [129, 2.2], [130, 1.9], [130, 0.8]], 18, 22)); b.add(STEEL, ...[122.6, 125.2, 127.8].map((x) => plate(P([x - 1.2, 19.4], [x - 0.2, 19.4], [x + 1.2, 16.6], [x + 0.2, 16.6]), 4.55, 0, 0)));
  // One fat leg.
  b.add(BLACK, block(72.2, 13, 0, 2.6, 2.4, 3, 0.2), block(72.2, 8.6, 0, 2, 7.4, 1.6, 0.2)); b.add(STEEL, block(72.2, 3.6, 0, 1.8, 3.4, 1.5, 0.15), ...[6.6, 8.6, 10.6].map((y) => along([[-0.86, 0], [-0.84, 0.55], [0.84, 0.55], [0.86, 0]], 0, 12).rotateY(-Math.PI / 2).translate(72.2, y, 0))); b.add(BLACK, plate(P([68.6, 1.6], [69.6, 0.4], [74.8, 0.4], [75.8, 1.6], [75.2, 1.9], [74.2, 1.2], [70.2, 1.2], [69.2, 1.9]), 2.4, 0, 0.1));
  scope(b, 28, 27.4);
}

function apex(b: Batch): void {
  // A leather pad, and behind it a frame around the crank.
  b.add({ hex: 0x8a6842, rough: 0.8, metal: 0 }, ...[0, 1, 2, 3, 4].map((i) => block(2.4 + i * 0.32, 23.7 - i * 2.9, 0, 2.8, 2.6, 4.2, 0.7)));
  b.add(BLACK, plate(P([3.4, 11], [6, 10.4], [7.6, 14], [14, 14.6], [14, 25.4], [2.4, 25.4], [3.6, 21]), 3.8, 0, 0.35), plate(P([5, 15.4], [22, 15.4], [22, 22.6], [5, 22.6]), 3.4, 0, 0.3));
  b.add(GREEN, plate(P([6, 22], [28, 21.4], [28, 17.6], [48, 17.6], [48.6, 18.8], [52.6, 18.8], [52.6, 25], [51, 25.6], [30, 25.6], [28, 25], [6, 25]), 5, 0, 0.5), plate(P([52.6, 15.6], [64, 15.6], [64, 23], [52.6, 23]), 4.2, 0, 0.35));
  b.add(DARK, block(36, 22.8, 0, 6, 0.6, 5.05, 0.02), block(44.4, 22.8, 0, 6, 0.6, 5.05, 0.02), ...[15.4, 16.6, 17.8].map((x) => block(x, 24.4, 0, 0.6, 1.3, 5.05, 0.02)), ...[53.6, 57.6, 61.6].map((x) => block(x, 23.4, 0, 1.4, 1, 3.4, 0.1)), ...[0, 1, 2, 3, 4].map((i) => block(54 + i * 1.6, 19.4, 2.05, 0.9, 1.8, 0.5, 0.08)));
  b.add(BLACK, plate(P([24, 14], [52, 14], [52, 17.8], [24, 17.8]), 4, 0, 0.3), ...Array.from({ length: 10 }, (_, i) => block(31 + i * 2.1, 14.2, 0, 1.1, 1, 4.3, 0.1)));
  // Its rounds show through a window, behind a silver rim.
  for (const s of [-1, 1]) { b.add(STEEL, plate(P([27, 17.4], [28.6, 15.8], [46, 15.8], [47.6, 17.4], [47.6, 19.8], [46, 21.4], [28.6, 21.4], [27, 19.8]), 0.7, s * 2.6, 0.2, [P([28.6, 17.8], [29.6, 16.9], [45, 16.9], [46, 17.8], [46, 19.4], [45, 20.3], [29.6, 20.3], [28.6, 19.4])])); b.add(GOLD, block(37.3, 18.6, s * 2.45, 17.2, 3.2, 0.5, 0.15), ...[33.4, 34.6, 45].map((x) => block(x, 18.6, s * 2.62, 0.5, 3.2, 0.4, 0.08))); }
  // Grip and trigger.
  b.add(BLACK, plate(P([18, 5.6], [22.4, 4.6], [24.8, 11.8], [24.8, 14], [20.4, 14], [20.4, 12]), 2.6, 0, 0.35), bend([[25, 13.6, 0], [25.2, 10, 0], [29, 9.8, 0], [29.4, 13.6, 0]], 0.3, 6, 16), plate(P([29.4, 11.4], [36, 11.4], [39, 14.2], [29.4, 14.2]), 3, 0, 0.2)); b.add(GOLD, block(26.6, 12.2, 0, 0.4, 2.2, 0.6, 0.1));
  // A barrel that slides, between two rails.
  b.add(STEEL, along([[64, 2.6], [71, 2.6]], 19.6, 26), ...[-1, 1].map((s) => rod([62, 19.6 + s * 4, 0], [70.6, 19.6 + s * 4, 0], 0.5)), along([[78, 1.7], [112, 1.6]], 19.6, 22)); b.add(BLACK, ...[-1, 1].map((s) => block(69.4, 19.6 + s * 3.6, 0, 2, 2.4, 1.8, 0.2)), along([[66, 2.6], [66, 3.1], [70.6, 3.1], [70.6, 2.6]], 19.6, 26), along([[71, 2.4], [71, 3], [73.4, 3], [73.6, 3.8], ...ringed(74, 77.6, 3.9, 5, 0.3), [77.8, 3.4], [78.6, 2]], 19.6, 16));
  b.add(DARK, ...[0.5, 2.6, 4.7].map((a) => block(95, 1.64, 0, 30, 0.12, 0.7, 0.02).rotateX(a).translate(0, 19.6, 0)));
  b.add(BLACK, along([[112, 1.6], [112, 2.6], [117, 2.5], [118, 1.8], [118.4, 1.5], [130, 1.5], [130, 0.7]], 19.6, 22)); b.add({ hex: 0x050606, rough: 0.95, metal: 0 }, ...[0, 1, 2, 3].map((i) => block(120 + i * 2.8, 19.6, 0, 1.1, 1.8, 3.1, 0.1)));
  b.add(BLACK, block(63.6, 14.2, 0, 4, 2.6, 3, 0.2), block(63.8, 5.6, 0, 3, 6, 2.6, 0.3)); b.add(STEEL, rod([63.8, 8, 0], [63.8, 13, 0], 0.7), ...[4, 5.6, 7.2].map((y) => along([[-1.35, 0], [-1.33, 0.5], [1.33, 0.5], [1.35, 0]], 0, 12).rotateY(-Math.PI / 2).translate(63.8, y, 0))); b.add(BLACK, drum([[0, 0], [3.2, 0.2], [3.4, 1], [2.6, 2], [0, 2.2]], 20).translate(63.8, 0.2, 0));
  // The crank, on its right side.
  b.add(BLACK, along([[0, 2], [0.8, 2], [1, 1.4]], 0, 20).rotateY(-Math.PI / 2).translate(10.6, 20.4, 1.9)); b.add(STEEL, plate(P([9.6, 19.6], [11.6, 20], [13.4, 14], [11.8, 13.4]), 0.6, 3.1, 0.15)); b.add(BLACK, along([[0, 0.9], [2.4, 0.9], [2.5, 0]], 0, 16).rotateY(-Math.PI / 2).translate(12.4, 13.8, 3.2)); b.add(GOLD, along([[2.5, 0.5], [2.6, 0]], 0, 12).rotateY(-Math.PI / 2).translate(12.4, 13.8, 3.2));
  scope(b, 27, 28.2);
}

/** Meters in one step of the drawing: the longer one is almost as long as a person. */
const SIZE = { antimateriel: 0.0126, apex: 0.0146 };
/** Where the eyepiece of its scope is: how far up, and how far from the butt. */
export const EYE = { antimateriel: { y: 27.4 * SIZE.antimateriel, z: 28 * SIZE.antimateriel }, apex: { y: 28.2 * SIZE.apex, z: 27 * SIZE.apex } };
/** One of them, its foot on zero, the butt at zero and the muzzle toward -z. */
export function built(rifle: RifleKind): T.BufferGeometry {
  const b = new Batch(); ({ antimateriel, apex })[rifle](b);
  const s = SIZE[rifle];
  return b.build((p, n) => { p.set(p.z * s, p.y * s, -p.x * s); n.set(n.z, n.y, -n.x); });
}
