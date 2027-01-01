import type * as T from 'three/webgpu';
import type { Point } from '../game/parts';
import { drum, rod } from './emplacement';
import { ball, bend } from './fillings';
import { block, plate } from './gear';
import { foil } from './lasercannon';
import { Batch, type Coat } from './paint';

// The A/LAS-98 Laser Sentry, shaped after its picture on the Helldivers Wiki, in the pieces it lies on the bench in: the yoke with the lamp
// that makes the light, the yellow barrel, and the foot it stands up on. In meters, the barrel points away from you (-z), and the light runs at y = 0.

const DARK: Coat = { hex: 0x2b3033, rough: 0.5, metal: 0.45, worn: 0.9 }, BLACK: Coat = { hex: 0x15181a, rough: 0.65, metal: 0.25 }, STEEL: Coat = { hex: 0xb8bec0, rough: 0.24, metal: 0.9 }, YELLOW: Coat = { hex: 0xb7a51c, rough: 0.42, metal: 0.15, worn: 0.6 }, MARK: Coat = { hex: 0xe0b21c, rough: 0.5, metal: 0.1 };
const GOLD: Coat = { hex: 0xc08a3c, rough: 0.26, metal: 0.75 }, RED: Coat = { hex: 0x9a2018, rough: 0.45, metal: 0.05 }, VIOLET: Coat = { hex: 0x9a5cc0, rough: 0.2, metal: 0.8 }, BLUE: Coat = { hex: 0x2a66e0, rough: 0.16, metal: 0.8, glow: 0.12 };
const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
/** Round, along the barrel, through [z, radius] steps. */
const along = (steps: [number, number][], n = 24, x = 0, y = 0) => drum(steps.map(([z, r]) => [r, z] as [number, number]), n).rotateX(Math.PI / 2).translate(x, y, 0);
/** The three-sided barrel from behind, with its corners cut off. `k` is how big. */
const three = (k: number): Point[] => P([-0.062, -0.058], [0.062, -0.058], [0.088, -0.044], [0.09, -0.026], [0.03, 0.078], [0.014, 0.088], [-0.014, 0.088], [-0.03, 0.078], [-0.09, -0.026], [-0.088, -0.044]).map((p) => ({ x: p.x * k, y: p.y * k }));
const LEAN = Math.atan2(0.5, 0.866); // how far its sides lean back
/** Something flat on one of the two sides that you see: `up` along the slope from its middle, `out` from the steel. */
const side = (s: number, up: number, out: number, z: number, high: number, long: number, thick: number) => { const a = s * LEAN, r = 0.0615 + out; return block(0, 0, 0, thick, high, long, Math.min(0.003, thick / 3)).rotateZ(a).translate(s * (Math.cos(LEAN) * r - Math.sin(LEAN) * up), 0.0145 + Math.sin(LEAN) * r - 0.0095 + Math.cos(LEAN) * up, z); };
/** How long the barrel is, and where the yoke turns. */
export const LONG = 0.5, TURNS = 0.18;

/** The yoke: two tall cheeks, the lamp in its cage, and crumpled gold foil behind it. The light comes out at z = 0. */
export function yoke(): T.BufferGeometry {
  const b = new Batch();
  b.add(BLACK, along([[0.002, 0.03], [0.002, 0.064], [0.014, 0.068], [0.02, 0.06]], 32), along([[0.118, 0.06], [0.122, 0.07], [0.136, 0.07], [0.138, 0]], 32)); b.add(STEEL, along([[0.001, 0.03], [-0.002, 0.034], [-0.002, 0.04], [0.002, 0.042]], 28));
  b.add({ hex: 0xffb428, rough: 0.4, glow: 1.5 }, along([[0.016, 0.05], [0.12, 0.05]], 28)); b.add({ hex: 0xff5a20, glow: 5 }, along([[0.004, 0.03], [0.0045, 0]], 24)); b.add(GOLD, ...Array.from({ length: 10 }, (_, i) => block(0, 0.056, 0.068, 0.014, 0.006, 0.108, 0.001).rotateZ(i * 0.628))); b.add(BLACK, ...[0.045, 0.07, 0.095].map((z) => along([[z, 0.054], [z, 0.063], [z + 0.005, 0.063], [z + 0.005, 0.054]], 28)));
  // What is behind it, between the cheeks.
  b.add(DARK, plate(P([0.136, -0.06], [0.285, -0.06], [0.285, 0.05], [0.262, 0.078], [0.16, 0.078], [0.136, 0.06]), 0.15, 0, 0.005).rotateY(-Math.PI / 2)); b.add(GOLD, foil([[-0.045, 0.088, 0.17], [0, 0.092, 0.2], [0.03, 0.086, 0.235], [0.045, 0.084, 0.262]], 0.024, 0.0035, 60)); b.add(RED, bend([[-0.05, 0.07, 0.15], [-0.05, 0.125, 0.165], [-0.04, 0.13, 0.21], [-0.03, 0.08, 0.245]], 0.0095, 9, 24)); b.add(STEEL, ...[-1, 1].map((s) => along([[0.14, 0.012], [0.155, 0.012]], 14, s * 0.056, 0.06)), rod([0.03, 0.1, 0.15], [0.055, 0.1, 0.25], 0.005, 8)); b.add(VIOLET, drum([[0.008, 0.078], [0.008, 0.098], [0.005, 0.102], [0, 0.102]], 14).translate(0.05, 0, 0.16));
  for (const s of [-1, 1]) {
    const cheek = (pts: Point[], thick: number, x: number, bevel: number) => plate(pts, thick, 0, bevel).rotateY(-Math.PI / 2).translate(s * x, 0, 0); // drawn from the side, the back to the right
    b.add(DARK, cheek(P([0.05, -0.08], [0.31, -0.08], [0.33, -0.05], [0.33, 0.085], [0.305, 0.125], [0.27, 0.142], [0.235, 0.142], [0.2, 0.12], [0.185, 0.08], [0.075, 0.06], [0.05, 0.04]), 0.036, 0.1, 0.006)); b.add({ ...DARK, hex: 0x43494c }, cheek(P([0.205, -0.03], [0.315, -0.03], [0.315, 0.08], [0.295, 0.112], [0.265, 0.126], [0.24, 0.126], [0.215, 0.105], [0.205, 0.08]), 0.012, 0.12, 0.003));
    b.add({ hex: 0xe2d8b0, rough: 0.5 }, ...[0.012, 0.022].map((y) => block(s * 0.1265, y, 0.26, 0.002, 0.005, 0.104, 0.0005))); b.add(MARK, block(s * 0.1, 0.066, 0.13, 0.02, 0.003, 0.05, 0.001), cheek(P([0.25, 0.064], [0.28, 0.064], [0.265, 0.09]), 0.003, 0.127, 0)); b.add(STEEL, ...[0.09, 0.31].map((z) => block(s * 0.1195, -0.04, z, 0.004, 0.05, 0.012, 0.001)), ...[[0.07, 0.046], [0.3, 0.127]].map(([z, y]) => ball(0.005, s * 0.1, y + 0.004, z, 1, 0.5, 1, 8)));
  }
  b.add(DARK, block(0, -0.01, 0.32, 0.19, 0.12, 0.02, 0.005), block(0, -0.078, 0.19, 0.236, 0.016, 0.28, 0.004)); b.add({ ...MARK, tile: 'hazard', scale: 0.06 }, block(0, 0.053, 0.32, 0.18, 0.004, 0.016, 0.001));
  return b.build();
}

/** The barrel. The light goes in at z = 0 and comes out between the three steel bars at the other end. */
export function barrel(): T.BufferGeometry {
  const b = new Batch(), L = LONG, ring = (k: number, from: number, to: number, coat: Coat, hole = 0) => b.add(coat, plate(three(k), from - to, -(from + to) / 2 * 0, 0.003, hole ? [three(hole).reverse()] : []).translate(0, 0, -(from + to) / 2));
  b.add(BLACK, along([[0.003, 0.022], [0.003, 0.05], [-0.01, 0.054], [-0.05, 0.054]].reverse() as [number, number][], 32)); b.add(STEEL, along([[0.006, 0.022], [0.006, 0.03], [0, 0.032]].reverse() as [number, number][], 28));
  ring(0.93, 0.075, 0.03, DARK); ring(1.05, 0.12, 0.066, BLACK); ring(1, 0.385, 0.115, YELLOW); ring(1.07, 0.398, 0.384, STEEL); ring(1, 0.415, 0.396, YELLOW); ring(1.09, 0.43, 0.414, STEEL);
  // Three bars of steel around nothing, and a blue eye in the middle.
  ring(1.02, L, L - 0.014, STEEL, 0.78); b.add(STEEL, ...[[-0.078, -0.044], [0.078, -0.044], [0, 0.078]].map(([x, y]) => rod([x, y, -0.425], [x, y, -L], 0.009, 10)), ...[[-0.055, -0.03], [0.055, -0.03], [0, 0.055]].map(([x, y]) => rod([x * 0.3, y * 0.3, -L + 0.01], [x * 1.3, y * 1.3, -L + 0.006], 0.004, 8))); b.add(BLACK, along([[-0.428, 0.05], [-0.432, 0]].reverse() as [number, number][], 24));
  b.add(BLUE, along([[-L - 0.006, 0], [-L - 0.006, 0.013], [-L + 0.004, 0.022], [-L + 0.03, 0.02], [-L + 0.05, 0.012]], 24)); b.add(VIOLET, along([[-L - 0.008, 0.014], [-L - 0.008, 0.02], [-L + 0.002, 0.025]], 24));
  for (const s of [-1, 1]) {
    b.add(BLACK, side(s, -0.006, 0.0005, -0.245, 0.04, 0.2, 0.004)); b.add({ hex: 0xff6a10, rough: 0.4, glow: 1.3 }, side(s, -0.006, 0.0025, -0.19, 0.029, 0.07, 0.003)); b.add({ hex: 0xff9a14, rough: 0.4, glow: 1.5 }, side(s, -0.006, 0.0025, -0.252, 0.029, 0.054, 0.003)); b.add({ hex: 0xffc81e, rough: 0.4, glow: 1.6 }, side(s, -0.006, 0.0025, -0.309, 0.029, 0.06, 0.003));
    b.add(BLACK, side(s, 0.033, 0.0004, -0.18, 0.007, 0.08, 0.002), ...Array.from({ length: 7 }, (_, i) => side(s, -0.039, 0.0006, -0.26 - i * 0.012, 0.015, 0.005, 0.003))); b.add(DARK, side(s, 0, 0.003, -0.1, 0.07, 0.03, 0.006));
  }
  for (const z of [-0.285, -0.317, -0.349]) { b.add(STEEL, drum([[0.0125, 0.08], [0.0125, 0.096], [0.01, 0.1]], 16).translate(0, 0, z)); b.add(VIOLET, drum([[0.0125, 0.096], [0.0135, 0.099], [0.0125, 0.107], [0.006, 0.109], [0.006, 0.115], [0, 0.115]], 16).translate(0, 0, z)); }
  b.add(DARK, block(0, -0.067, -0.2, 0.06, 0.014, 0.2, 0.004)); b.add(STEEL, ...[-1, 1].map((s) => block(s * 0.031, -0.067, -0.2, 0.002, 0.006, 0.16, 0.0005)));
  return b.build();
}

/** What is under the yoke: a plate on the bench, and a post that gets `TALL` meters long. Its own zero is the bench, and the post is a mesh of its own. */
export const TALL = 0.26;
export function foot(part: 'plate' | 'post'): T.BufferGeometry {
  const b = new Batch();
  if (part === 'plate') { b.add(DARK, block(0, 0.007, 0, 0.235, 0.014, 0.28, 0.004)); b.add({ ...MARK, tile: 'hazard', scale: 0.06 }, ...[-1, 1].map((s) => block(s * 0.1, 0.0145, 0, 0.02, 0.001, 0.25, 0.0003))); }
  else { b.add(STEEL, drum([[0.05, 0], [0.05, TALL]], 28)); b.add(DARK, drum([[0.066, 0], [0.066, TALL * 0.45], [0.05, TALL * 0.46]], 28)); b.add(MARK, drum([[0.0665, TALL * 0.36], [0.0665, TALL * 0.4]], 28)); }
  return b.build();
}
