import type * as T from 'three/webgpu';
import type { Point } from '../game/parts';
import { drum, rod } from './emplacement';
import { ball, bend } from './fillings';
import { block, plate } from './gear';
import { Batch, type Coat } from './paint';

// The A/FLAM-40 Flame Sentry, shaped after its picture on the Helldivers Wiki: a round foot, a yoke that turns on it, and the head that tips
// between its two cheeks, with the red fuel tank under it and a pilot light under the nozzle. In meters, and it shoots away from you (-z).
// Three shapes: `foot` stands on the floor at y = 0. `yoke` has its zero where the head tips, `UP` over the floor, and turns about y. `head` has
// the same zero, turns with the yoke and tips about x. The flame comes out at `MUZZLE`, and the small one burns at `PILOT`, both in the frame of the head.

/** How high over the floor the head tips, and what `foot` and `yoke` need of that. */
export const UP = 0.88;
export const MUZZLE: readonly [number, number, number] = [0, 0.035, -0.44], PILOT: readonly [number, number, number] = [0, -0.024, -0.442];

const DARK: Coat = { hex: 0x666a6b, rough: 0.5, metal: 0.4, worn: 1 }, DEEP: Coat = { hex: 0x484c4e, rough: 0.55, metal: 0.35, worn: 1 }, BLACK: Coat = { hex: 0x121415, rough: 0.65, metal: 0.25 }, GRAY: Coat = { hex: 0x858887, rough: 0.45, metal: 0.45, worn: 0.6 };
const RED: Coat = { hex: 0xa3141a, rough: 0.24, metal: 0.45 }, HOSE: Coat = { hex: 0xd8281c, rough: 0.35, metal: 0.05 }, STEEL: Coat = { hex: 0xb4b9bb, rough: 0.28, metal: 0.9 }, YELLOW: Coat = { hex: 0xd6a81c, rough: 0.5, metal: 0.1 };
const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
/** Round, along the barrel, through [z, radius] steps, from the back to the muzzle or the other way around. */
const along = (steps: [number, number][], n = 28, y = 0) => drum(steps.map(([z, r]) => [r, -z] as [number, number]).sort((a, b) => a[1] - b[1]), n).rotateX(-Math.PI / 2).translate(0, y, 0);
/** Something flat drawn from the side, with the front to the right, standing at `x`. */
const cheek = (pts: Point[], thick: number, x: number, bevel: number) => plate(pts, thick, 0, bevel).rotateY(Math.PI / 2).translate(x, 0, 0);

/** What stands on the floor: a wide ring with lugs on it, and the drum that the yoke turns on. */
export function foot(): T.BufferGeometry {
  const b = new Batch();
  b.add(DEEP, drum([[0.47, 0], [0.47, 0.03], [0.455, 0.05], [0.36, 0.1], [0.335, 0.105], [0.335, 0.12], [0, 0.12]], 56)); b.add(DARK, drum([[0.305, 0.11], [0.305, 0.32], [0.295, 0.335], [0.292, 0.345], [0.23, 0.365], [0, 0.365]], 56)); b.add(BLACK, drum([[0.306, 0.312], [0.308, 0.315], [0.308, 0.322], [0.306, 0.325]], 56));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; b.add(GRAY, block(0, 0.066, 0.42, 0.05, 0.03, 0.035, 0.005).rotateY(a)); b.add(STEEL, ball(0.007, 0, 0.083, 0.42, 1, 0.6, 1, 8).rotateY(a)); }
  for (const a of [0.35, 1.9, 3.5, 5]) { b.add(BLACK, block(0, 0.235, 0.3, 0.075, 0.085, 0.016, 0.003).rotateY(a)); b.add(GRAY, ...[-1, 0, 1].flatMap((k) => [-1, 1].map((s) => block(0.075 + s * 0.013, 0.235 + k * 0.03, 0.292, 0.018, 0.02, 0.016, 0.002).rotateY(a)))); b.add(DEEP, block(0, 0.295, 0.302, 0.09, 0.008, 0.01, 0.001).rotateY(a + 0.6)); }
  return b.build();
}

/** The block on the drum and the two cheeks, with everything that is written on them. */
export function yoke(): T.BufferGeometry {
  const b = new Batch(), low = 0.365 - UP, seat = low + 0.1;
  b.add(DARK, plate(P([-0.2, -0.15], [-0.16, -0.19], [0.16, -0.19], [0.2, -0.15], [0.2, 0.15], [0.16, 0.19], [-0.16, 0.19], [-0.2, 0.15]), 0.1, 0, 0.008).rotateX(-Math.PI / 2).translate(0, low + 0.05, 0)); b.add(BLACK, ...[-1, 1].map((s) => block(0, low + 0.05, s * 0.19, 0.12, 0.05, 0.012, 0.003))); b.add(GRAY, ...[-1, 1].flatMap((s) => [-1, 1].map((k) => block(k * 0.1, low + 0.052, s * 0.19, 0.035, 0.03, 0.012, 0.002)))); b.add({ ...YELLOW, tile: 'hazard', scale: 0.05 }, ...[-1, 1].map((s) => block(0, low + 0.088, s * 0.192, 0.1, 0.014, 0.006, 0.001)));
  b.add(DARK, block(0, seat + 0.02, 0, 0.42, 0.045, 0.26, 0.01)); b.add({ hex: 0xc9ccc4, rough: 0.5 }, ...[-1, 1].flatMap((s) => [block(0, seat + 0.022, s * 0.131, 0.018, 0.02, 0.003, 0), ...[-1, 1].map((k) => plate(P([0.012, 0.008], [0.07, 0.008], [0.062, 0.001], [0.05, -0.001], [0.044, -0.006], [0.03, -0.006], [0.012, -0.004]).map((p) => ({ x: p.x * k, y: p.y })), 0.003, 0, 0).translate(0, seat + 0.022, s * 0.131))]));
  const tall = seat + 0.01, shape = P([-0.1, tall], [0.12, tall], [0.16, tall + 0.1], [0.16, 0.05], [0.145, 0.115], [0.1, 0.165], [0.04, 0.18], [-0.05, 0.18], [-0.11, 0.155], [-0.15, 0.1], [-0.16, 0.05], [-0.16, tall + 0.13]);
  for (const s of [-1, 1]) {
    const x = s * 0.2, out = s * 0.2285;
    b.add(DARK, cheek(shape, 0.055, x, 0.008));
    // Outside: panels, a stripe of yellow and red all the way around, and two warnings.
    b.add(DEEP, cheek(P([-0.135, -0.08], [0.135, -0.08], [0.135, 0.045], [0.12, 0.1], [0.085, 0.14], [0.035, 0.155], [-0.045, 0.155], [-0.095, 0.135], [-0.125, 0.09], [-0.135, 0.045]), 0.008, out, 0.002), cheek(P([-0.135, -0.29], [0.135, -0.29], [0.135, -0.1], [-0.135, -0.1]), 0.008, out, 0.002));
    b.add(YELLOW, block(s * 0.2285, -0.195, 0, 0.011, 0.01, 0.32, 0.001)); b.add({ ...HOSE, hex: 0xb02a22 }, block(s * 0.2285, -0.213, 0, 0.011, 0.017, 0.32, 0.001));
    b.add(YELLOW, ...[0.1, 0.062].map((z, i) => cheek(i ? P([z - 0.015, 0.1], [z + 0.015, 0.1], [z, 0.072]) : P([z - 0.015, 0.072], [z + 0.015, 0.072], [z, 0.1]), 0.002, s * 0.2335, 0)), block(s * 0.233, -0.12, -0.07, 0.002, 0.006, 0.025, 0), block(s * 0.233, -0.27, 0.05, 0.002, 0.006, 0.025, 0));
    b.add({ hex: 0x6c7071, rough: 0.5 }, ...[0, 1, 2].flatMap((i) => [0, 1].map((k) => block(s * 0.233, 0.1 - i * 0.014, -0.01 - k * 0.028, 0.0015, 0.009, 0.022, 0)))); b.add(BLACK, block(s * 0.229, -0.36, 0.03, 0.01, 0.07, 0.05, 0.004)); b.add(GRAY, block(s * 0.231, -0.36, 0.03, 0.01, 0.045, 0.03, 0.003)); b.add(YELLOW, cheek(P([-0.04, -0.37], [-0.02, -0.37], [-0.03, -0.35]), 0.002, s * 0.2365, 0));
    // The edges in front and behind: a plate in a steel frame, and a slot.
    for (const q of [-1, 1]) { b.add({ hex: 0xc4c8c8, rough: 0.35, metal: 0.8 }, block(x, -0.005, q * 0.161, 0.042, 0.1, 0.006, 0.003)); b.add(DEEP, block(x, -0.005, q * 0.164, 0.034, 0.09, 0.006, 0.003)); b.add(YELLOW, plate(P([-0.011, 0], [0, -0.011], [0.011, 0], [0, 0.011]), 0.002, 0, 0).translate(x, 0.005, q * 0.1675)); b.add(BLACK, block(x, -0.14, q * 0.162, 0.03, 0.09, 0.006, 0.002)); b.add(YELLOW, block(x, -0.11, q * 0.166, 0.012, 0.012, 0.002, 0)); }
    b.add(GRAY, drum([[0, -0.02], [0.075, -0.02], [0.075, 0.012], [0.06, 0.02], [0, 0.02]], 28).rotateZ(Math.PI / 2).translate(s * 0.165, 0, 0)); // what the head hangs on
  }
  return b.build();
}

/** The head: the box, the barrel with the glass in its slots, the arm with the pilot light, and the tank. */
export function head(): T.BufferGeometry {
  const b = new Batch(), y = MUZZLE[1];
  b.add(DARK, plate(P([-0.125, -0.06], [0.125, -0.06], [0.135, -0.03], [0.135, 0.08], [0.1, 0.125], [-0.1, 0.125], [-0.135, 0.08], [-0.135, -0.03]), 0.26, 0.02, 0.008)); b.add(GRAY, plate(P([-0.11, -0.05], [0.11, -0.05], [0.118, -0.025], [0.118, 0.07], [0.085, 0.11], [-0.085, 0.11], [-0.118, 0.07], [-0.118, -0.025]), 0.08, -0.12, 0.014));
  for (const s of [-1, 1]) { b.add(DEEP, block(s * 0.1365, 0.03, 0.05, 0.008, 0.09, 0.14, 0.003)); b.add(BLACK, ...Array.from({ length: 6 }, (_, i) => block(s * 0.14, -0.005 + i * 0.014, 0.05, 0.006, 0.006, 0.12, 0.001))); b.add(GRAY, block(s * 0.1375, 0.03, -0.075, 0.01, 0.12, 0.02, 0.003)); b.add({ hex: 0xbfc8c8, rough: 0.3, metal: 0.6 }, ...Array.from({ length: 5 }, (_, i) => block(s * 0.141, -0.04, -0.01 - i * 0.012, 0.004, 0.02, 0.006, 0.001))); }
  b.add(BLACK, block(0, 0.128, 0.03, 0.05, 0.012, 0.14, 0.003), ...[-0.07, 0.07].map((x) => drum([[0.012, 0], [0.012, 0.012], [0, 0.012]], 14).translate(x, 0.125, 0.1))); b.add(GRAY, block(0, 0.132, -0.13, 0.06, 0.012, 0.05, 0.003));
  // The collar, the barrel, and its muzzle.
  b.add(GRAY, along([[-0.155, 0], [-0.155, 0.092], [-0.168, 0.096], [-0.186, 0.096], [-0.19, 0.086], [-0.192, 0]], 36, y)); b.add(DARK, along([[-0.19, 0.078], [-0.2, 0.082], [-0.222, 0.082], [-0.232, 0.07], [-0.234, 0]], 36, y)); b.add(DEEP, along([[-0.23, 0.05], [-0.232, 0.054], [-0.39, 0.05], [-0.392, 0]], 32, y));
  b.add(DARK, along([[-0.385, 0.056], [-0.388, 0.06], [-0.408, 0.06], [-0.412, 0.05]], 32, y)); b.add(GRAY, along([[-0.41, 0.04], [-0.436, 0.039], [-0.438, 0.033], [-0.43, 0.026]], 28, y), ...Array.from({ length: 12 }, (_, i) => block(0, 0.041, -0.424, 0.009, 0.006, 0.024, 0.001).rotateZ((i * Math.PI) / 6).translate(0, y, 0)));
  b.add({ hex: 0xff8f7a, rough: 0.35, glow: 1.1 }, along([[-0.431, 0.027], [-0.433, 0.022], [-0.431, 0.016]], 24, y)); b.add(BLACK, along([[-0.429, 0.018], [-0.4295, 0]], 20, y));
  [0x6f8fe0, 0x6f8fe0, 0x9a7fc8, 0xd07a8a, 0x9fa8ac].forEach((hex, i) => { for (const a of [-1.15, 1.15]) b.add({ hex, rough: 0.16, metal: 0.3, glow: 0.35 }, block(0, 0.0525, -0.372 + i * 0.023, 0.05, 0.004, 0.012, 0.0015).rotateZ(a).translate(0, y, 0)); });
  for (const a of [-0.55, 0.55]) b.add(YELLOW, plate(P([-0.016, -0.012], [0.016, -0.012], [0, 0.016]), 0.002, 0, 0).rotateX(-Math.PI / 2).translate(0, 0.0545, -0.25).rotateZ(a).translate(0, y, 0));
  // Under the barrel: a rail with a dark bend in it, the red hose, and the pilot light.
  b.add(DARK, block(0, -0.07, -0.18, 0.055, 0.03, 0.3, 0.005), cheek(P([0.31, -0.085], [0.345, -0.085], [0.4, -0.05], [0.4, -0.032], [0.33, -0.055], [0.31, -0.055]), 0.034, 0, 0.004)); for (const s of [-1, 1]) b.add(HOSE, ...Array.from({ length: 5 }, (_, i) => block(s * 0.0285, -0.07, -0.1 - i * 0.033, 0.002, 0.007, 0.02, 0.0005)));
  b.add(GRAY, block(0, -0.025, -0.345, 0.014, 0.075, 0.016, 0.003), block(0, -0.005, -0.36, 0.014, 0.05, 0.014, 0.003)); b.add({ hex: 0x8c8878, rough: 0.35, metal: 0.7 }, drum([[0, -0.028], [0.014, -0.026], [0.019, -0.016], [0.019, 0.006], [0.014, 0.016], [0.008, 0.024], [0.004, 0.026]], 18).rotateX(-0.4).translate(0, PILOT[1] - 0.022, PILOT[2] + 0.018)); b.add(HOSE, bend([[0.018, -0.072, -0.29], [0.022, -0.1, -0.35], [0.014, -0.115, -0.405], [0.002, -0.095, -0.44], [0, PILOT[1] - 0.045, PILOT[2] + 0.024]], 0.0065, 9, 26));
  // The tank, across, with a steel lid in front.
  const t = -0.195; b.add(RED, along([[0.19, 0], [0.188, 0.06], [0.17, 0.094], [0.14, 0.11], [-0.11, 0.11], [-0.14, 0.1], [-0.158, 0.078]], 40, t)); b.add(DARK, along([[-0.15, 0.084], [-0.165, 0.08], [-0.17, 0.066], [-0.168, 0]], 36, t)); b.add(STEEL, along([[-0.166, 0.06], [-0.176, 0.058], [-0.177, 0.046], [-0.172, 0.044], [-0.172, 0]], 32, t)); b.add(GRAY, block(0, t, -0.174, 0.018, 0.06, 0.012, 0.004)); b.add(BLACK, block(0, t, -0.1795, 0.007, 0.048, 0.006, 0.002));
  for (const z of [-0.06, 0.1]) { b.add(DEEP, along([[z - 0.018, 0.109], [z - 0.017, 0.114], [z + 0.017, 0.114], [z + 0.018, 0.109]], 40, t), ...[-1, 1].map((s) => block(s * 0.1, -0.11, z, 0.012, 0.13, 0.034, 0.003))); }
  b.add(STEEL, rod([0.05, -0.09, 0.16], [0.05, -0.05, 0.16], 0.009, 10));
  return b.build();
}
