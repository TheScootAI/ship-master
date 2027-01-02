import * as T from 'three/webgpu';
import { mix, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import type { Point } from '../game/parts';
import { drum, rod } from './emplacement';
import { ball, bend } from './fillings';
import { block, plate } from './gear';
import { foil } from './lasercannon';
import { Batch, type Coat } from './paint';

// The LAS-99 Quasar Cannon, shaped after its render on the Helldivers Wiki. Seen from its right side, the muzzle to the right (+x), in hundredths
// of its length, with the middle of the tube at y = 0. Meters come from SIZE.

const BLACK: Coat = { hex: 0x34332f, rough: 0.5, metal: 0.4, worn: 0.75 }, DARK: Coat = { hex: 0x141413, rough: 0.7, metal: 0.2 }, STEEL: Coat = { hex: 0xb9bbb8, rough: 0.25, metal: 0.9 }, GREY: Coat = { hex: 0x4a4945, rough: 0.6, metal: 0.25, worn: 0.5 }, GOLD: Coat = { hex: 0xcf9f4a, rough: 0.24, metal: 0.75 }, AMBER: Coat = { hex: 0xd99a14, rough: 0.5, metal: 0.05 };
const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
const along = (steps: [number, number][], y = 0, n = 32, z = 0) => drum(steps.map(([x, r]) => [r, x] as [number, number]), n).rotateZ(-Math.PI / 2).translate(0, y, z);
/** Meters in one step of the drawing. */
export const SIZE = 0.0122;
/** What it turns around, and how far its muzzle and the middle of the glass are from there, in meters. */
export const PIVOT = 40, MUZZLE = (99 - PIVOT) * SIZE, GLASS = (90 - PIVOT) * SIZE, CAGE = (33 - PIVOT) * SIZE;

/** All of it but the glass and the gauge, turned around PIVOT. */
export function quasar(): T.BufferGeometry {
  const b = new Batch();
  // The thick end.
  b.add(BLACK, along([[0, 0], [0, 6.6], [0.5, 7.2], [2.6, 7.2], [3, 6.4], [5.6, 6.4], [5.8, 7.5], [7.9, 7.5], [8, 6.9], [9.4, 6.9], [9.6, 7.5], [11.6, 7.5], [11.8, 7], [22.6, 7], [22.8, 0]], 0, 36));
  b.add(BLACK, block(17, 0, 0, 11.4, 13.4, 12.6, 0.5)); b.add(DARK, ...[-1, 1].map((s) => block(8.7, 0, s * 7, 1.6, 9, 0.5, 0.1)), block(0.1, 0, 0, 0.3, 7, 7, 0.1)); b.add(AMBER, ...[-1, 1].map((s) => block(1, 0, s * 7.25, 0.9, 0.8, 0.12, 0.02)));
  for (const s of [-1, 1]) { b.add(AMBER, block(13.3, 3.2, s * 6.35, 2.8, 0.7, 0.14, 0.02), block(13.3, 2, s * 6.35, 2.2, 0.35, 0.14, 0.02)); b.add({ hex: 0xd8cf9a, rough: 0.7 }, block(17, 2.4, s * 6.35, 3.6, 2.3, 0.14, 0.02)); b.add({ hex: 0xe8c81a, rough: 0.6 }, block(17, 3.3, s * 6.43, 3.6, 0.8, 0.1, 0.02)); }
  // The box on top, with its holes, and the label that nobody reads.
  b.add(BLACK, block(21.3, 12, 0, 30.6, 8.6, 9.6, 0.6), plate(P([7, 7.2], [20.4, 7.2], [20.4, 8], [18, 8.6], [9, 8.6], [7, 7.8]), 8.6, 0, 0.2), plate(P([24, 7.2], [36, 7.2], [36, 7.8], [34.6, 8.6], [26, 8.6], [24, 7.8]), 8.6, 0, 0.2)); b.add(GREY, block(6.6, 12, 0, 1, 9, 9.9, 0.2), block(36, 12, 0, 1, 9, 9.9, 0.2));
  for (const s of [-1, 1]) {
    b.add(GREY, block(14.3, 11.6, s * 4.85, 11.6, 5, 0.3, 0.12), block(28.8, 11.6, s * 4.85, 12.6, 5, 0.3, 0.12));
    b.add(DARK, ...[[10.8, 0], [25.8, 0], [31.8, 0]].flatMap(([x]) => [0, 1, 2, 3, 4].flatMap((j) => Array.from({ length: j % 2 ? 3 : 4 }, (_, i) => ball(0.34, x - 1.5 + i + (j % 2 ? 0.5 : 0), 13.3 - j * 0.86, s * 5, 1, 1, 0.3, 8)))));
    b.add(AMBER, block(17, 11, s * 5.02, 5, 2.4, 0.12, 0.02)); b.add(DARK, block(17, 13, s * 5.02, 5, 1.2, 0.12, 0.02), block(15.4, 11, s * 5.1, 1, 1, 0.1, 0.02), block(18, 11.3, s * 5.1, 2.6, 0.25, 0.08, 0.01), block(18, 10.7, s * 5.1, 2.6, 0.25, 0.08, 0.01), block(18, 10.1, s * 5.1, 2.2, 0.25, 0.08, 0.01)); b.add(AMBER, block(17, 13, s * 5.1, 4, 0.55, 0.08, 0.01));
  }
  // The frame of the gauge, and under it the cage with the foil in it.
  b.add(BLACK, block(33.2, 5.2, 0, 20.8, 3.8, 11, 0.4), block(24, -1.5, 0, 2.4, 10, 11, 0.3), block(43.2, -1.2, 0, 1.6, 11, 11, 0.3), block(32, -6.9, 0, 32, 1.4, 10.6, 0.3)); for (const s of [-1, 1]) b.add(DARK, block(33.2, 5.3, s * 5.5, 19.4, 2.5, 0.3, 0.1));
  b.add(GOLD, foil([[24, -2, 0], [30, -1.6, 0], [37, -2, 0], [43, -2, 0]], 4.3, 0.5, 1.1)); for (const s of [-1, 1]) b.add(GOLD, foil([[33, -3.4, s * 2.6], [39, -4.2, s * 4.6], [46, -3.2, s * 6.2], [51, 1.4, s * 6], [56, 5.6, s * 4.4], [61, 6.8, s * 2.6], [66.5, 4.6, s * 1.6]], 1.9, 0.26, 1.3));
  for (const s of [-1, 1]) b.add(STEEL, ...[0.6, -2, -4.4, -5.9].map((y) => rod([22.8, y, s * 5.6], [y === 0.6 || y === -5.9 ? 43.4 : 25, y, s * 5.6], 0.36, 8)), ...[24.8, 32.6, 42.6].map((x) => rod([x, 0.6, s * 5.6], [x, -5.9, s * 5.6], 0.36, 8)));
  // The tube.
  b.add(BLACK, along([[43.6, 0], [43.6, 6], [46.4, 6.2], [46.8, 5.4], [49.6, 5.4], [49.8, 4.9], [69, 4.9]], 0, 36), block(75, 0, 0, 12, 10, 9.6, 0.7)); b.add(GREY, block(46, -1.8, 0, 1.7, 9, 12, 0.3)); b.add({ hex: 0xd9b81c, rough: 0.35, metal: 0.1, glow: 0.12 }, along([[65.4, 4.9], [65.5, 5.15], [66.9, 5.15], [67, 4.9]], 0, 36));
  b.add(STEEL, rod([58, 4.9, 2.4], [69, 4.9, 2.4], 0.5, 10), ...[-1, 1].map((s) => rod([51, -3.1, s * 4], [79, -3.1, s * 4.9], 0.45, 10)), ...[-1, 1].flatMap((s) => [3.1, 1.8].map((y) => bend([[70.8, y, s * 4.7], [71.6, y, s * 5.5], [78.4, y, s * 5.5], [79.2, y, s * 4.7]], 0.42, 8, 20))));
  for (const s of [-1, 1]) { b.add(DARK, block(59.4, 3, s * 4.5, 7.6, 1.4, 0.8, 0.2), ...[56.6, 59.4, 62.2].map((x) => drum([[0, 0], [0.85, 0], [0.85, 1.7], [0.45, 2.1], [0.45, 2.7], [0, 2.7]], 14).translate(x, 3, s * 5))); b.add(STEEL, ...[55.6, 59.3, 62.9].map((x) => ball(0.75, x, -0.2, s * 4.9, 1, 1, 0.5, 10)));
    [[55.6, DARK], [59.3, { hex: 0x8a2a1c, rough: 0.6 }], [62.9, DARK]].forEach(([x, c], i) => b.add(c as Coat, bend([[x as number, -0.2, s * 5.3], [(x as number) + 1.6, -1.9 - 0.3 * (2 - i), s * 5.9], [66, -2.6 - 0.5 * (2 - i), s * 5.8], [70, -2.4 - 0.5 * (2 - i), s * 5.4]], 0.42, 7, 20))); b.add(DARK, bend([[69.6, -2.9, s * 5.4], [72.4, -2.7, s * 5.8], [74, -0.6, s * 5.5], [74.2, 0.8, s * 4.7]], 1.3, 10, 18)); }
  b.add(GREY, block(64, -6, 0, 33, 1.3, 7, 0.3), block(58, -7.4, 0, 30, 0.9, 4.6, 0.2));
  // Ribs around the glass, and its two ends. The glass is by itself.
  b.add(STEEL, along([[80.8, 4], [80.8, 5.3], [81.8, 5.3], [81.8, 4]], 0, 36), ...[83, 84.5, 86, 87.5, 89].map((x) => along([[x - 0.32, 4.6], [x - 0.3, 5.15], [x + 0.3, 5.15], [x + 0.32, 4.6]], 0, 36)), along([[97, 3], [97, 5.2], [97.7, 5.2], [97.8, 4.8], [98.4, 4.8], [98.5, 5.2], [99.2, 5.1], [99.2, 3.1], [98.4, 2.9]], 0, 36), ...[0, 1, 2, 3].map((i) => rod([81, 4.75 * Math.cos(i * 1.571 + 0.78), 4.75 * Math.sin(i * 1.571 + 0.78)], [98, 4.75 * Math.cos(i * 1.571 + 0.78), 4.75 * Math.sin(i * 1.571 + 0.78)], 0.2, 6)));
  // What to hold on to.
  b.add(GREY, plate(P([19.8, -7.4], [40.6, -7.4], [40.6, -9.4], [38.6, -11], [33.6, -11], [32, -13], [31.2, -20], [28.4, -20], [27, -14.5], [24, -11], [19.8, -9.4]), 4, 0, 0.3, [P([31.6, -11.6], [30.9, -11.6], [30.2, -18.6], [31, -18.6])]), plate(P([46.6, -4.9], [62.6, -4.9], [62.6, -9.7], [57, -10.4], [54.6, -12], [54.2, -14.6], [51.4, -15], [50.2, -20.2], [45, -18.2], [48.6, -12], [46.8, -9]), 3.6, 0, 0.35), block(65.6, -8, 0, 4.6, 1.8, 4.4, 0.3)); b.add(DARK, drum([[0, -20], [1.4, -20], [1.5, -19.4], ...[0, 1, 2, 3, 4].flatMap((i) => [[1.5, -18.8 + i * 2], [1.25, -18.4 + i * 2], [1.25, -17.8 + i * 2], [1.5, -17.4 + i * 2]] as [number, number][]), [1.5, -8.6]], 16).translate(66, 0, 0), block(54.6, -12.6, 0, 3.4, 0.4, 1, 0.1));
  return b.build((p) => { p.set((p.x - PIVOT) * SIZE, p.y * SIZE, p.z * SIZE); });
}

/** The glass at the front and the gauge on its side: `lit` is how much light is in there, and `full` how far the gauge is, 0 to 1. */
export function shining(): { group: T.Group; lit: { value: number }; full: { value: number } } {
  const group = new T.Group(), lit = uniform(0), full = uniform(0), at = (x: number) => (x - PIVOT) * SIZE;
  const glass = new T.MeshStandardNodeMaterial({ color: 0xc9a90e, roughness: 0.12, metalness: 0.1 }), q = uv();
  glass.emissiveNode = mix(vec3(0.1, 0.07, 0.004), vec3(6, 4, 1.1), lit).mul(q.x.mul(37.7).add(q.y.mul(9)).sin().mul(0.25).mul(lit).add(0.85));
  const tube = new T.Mesh(new T.CylinderGeometry(4.55 * SIZE, 4.55 * SIZE, 15.4 * SIZE, 32, 1, true).rotateZ(-Math.PI / 2).translate(at(89.3), 0, 0), glass); tube.castShadow = true;
  const lens = new T.MeshStandardNodeMaterial({ color: 0x1d4a50, roughness: 0.06, metalness: 0.3 }); lens.emissiveNode = vec3(7, 5.2, 2.2).mul(lit);
  const eye = new T.Mesh(new T.SphereGeometry(3.2 * SIZE, 20, 12).scale(0.35, 1, 1).translate(at(98.6), 0, 0), lens);
  const bar = new T.MeshBasicNodeMaterial(); bar.colorNode = mix(vec3(0.03, 0.02, 0.012), mix(vec3(2.6, 0.55, 0.12), vec3(1.9, 1.7, 0.5), q.x), smoothstep(full.add(0.004), full.sub(0.004), q.x)).mul(smoothstep(0.46, 0.4, q.x.mul(40).fract().sub(0.5).abs()).mul(0.45).add(0.55));
  const gauge = new T.Mesh(new T.PlaneGeometry(18.6 * SIZE, 1.9 * SIZE).translate(at(33.2), 5.3 * SIZE, 5.72 * SIZE), bar);
  group.add(tube, eye, gauge); return { group, lit, full };
}
