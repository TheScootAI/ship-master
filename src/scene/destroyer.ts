import * as T from 'three/webgpu';
import { Rng } from '../game/rng';
import { bar, block, both, hull, join, plate, tube, type Skin } from './pelican';

/**
 * Your own ship from outside, nose to -z and about 13 long: a deep engine
 * house at the back, big armor cheeks on both sides of it, and a long gun
 * deck in front. The hellpods leave through the slots in its belly.
 */
const PALE: Skin = [0.4, 0.42, 0.45, 0.4], GREY: Skin = [0.23, 0.245, 0.265, 0.35], DARK: Skin = [0.075, 0.08, 0.09, 0.3], PIT: Skin = [0.014, 0.015, 0.018, 0], YELLOW: Skin = [0.72, 0.5, 0.03, 0.3];
const PORT: Skin = [1, 0.86, 0.6, 2.4], JET: Skin = [0.22, 0.6, 1, 2.6], RED: Skin = [1, 0.08, 0.03, 4], HATCH: Skin = [1, 0.42, 0.1, 3];
/** The engines, from the middle of the ship: across, up, how far back, and how wide. */
export const JETS: [number, number, number, number][] = [
  ...[[0, 0.34], [0, -0.42], [0.72, -0.04], [-0.72, -0.04], [0.74, 0.74], [-0.74, 0.74], [0.74, -0.82], [-0.74, -0.82]].map(([x, y]) => [x, y, 4.35, 0.335] as [number, number, number, number]),
  [2.72, -0.32, 4.15, 0.36], [-2.72, -0.32, 4.15, 0.36],
];
/** Where the four pods come out. */
export const SLOTS: [number, number, number][] = [[-0.42, -1.5, 1.5], [0.42, -1.5, 1.5], [-0.42, -1.5, 0.5], [0.42, -1.5, 0.5]];

export function destroyer(): T.BufferGeometry {
  const r = new Rng(77), bits: T.BufferGeometry[] = [];
  /** Small boxes and pipes all over a flat stretch, which is what makes a ship look large. */
  const clutter = (n: number, x: [number, number], y: number, z: [number, number], up: number) => {
    for (let i = 0; i < n; i++) {
      const w = 0.08 + r.next() * 0.3, d = 0.1 + r.next() * 0.5, h = (0.04 + r.next() * 0.14) * up;
      bits.push(block(r.next() < 0.3 ? DARK : r.next() < 0.6 ? GREY : PALE, [w, Math.abs(h), d], [x[0] + r.next() * (x[1] - x[0]), y + h / 2, z[0] + r.next() * (z[1] - z[0])], { cut: 0.02 }));
    }
  };
  clutter(46, [-0.62, 0.62], 1.12, [-0.4, 3.9], 1);
  clutter(34, [-0.85, 0.85], -1.18, [-0.6, 3.8], -1);
  clutter(24, [-0.34, 0.34], 0.56, [-6, -1.4], 1);
  const lights = (at: (t: number) => [number, number, number], n: number, size: [number, number, number]) => { for (let i = 0; i < n; i++) if (r.next() > 0.22) bits.push(block(PORT, size, at(i / (n - 1)), { cut: 0 })); };
  for (const s of [-1, 1]) {
    lights((t) => [s * 1.335, 0.33, -0.2 + t * 3.6], 17, [0.03, 0.035, 0.085]);
    lights((t) => [s * 1.345, 0.14, 0.2 + t * 3], 13, [0.03, 0.035, 0.085]);
    lights((t) => [s * (0.87 - t * 0.26), 0.12, -1.6 - t * 3.8], 15, [0.03, 0.03, 0.08]);
    lights((t) => [s * 0.43, 1.52, 0.4 + t * 1.6], 8, [0.03, 0.045, 0.09]);
  }
  return join([
    // Engine house, then the gun deck, then the nose.
    hull(PALE, [[-0.9, 0.9, 0.55, 0.6, 0.72, 0.05, -0.75], [0, 1.32, 0.78, 0.85, 1.08, 0.1, -1.12], [3.4, 1.34, 0.8, 0.88, 1.14, 0.1, -1.2], [4, 1.22, 0.74, 0.8, 1.08, 0.05, -1.16]]),
    hull(GREY, [[-7.2, 0.24, 0.1, 0.16, 0.24, 0.02, -0.18], [-6.6, 0.44, 0.24, 0.26, 0.42, 0.04, -0.36], [-3.6, 0.62, 0.38, 0.4, 0.55, 0.04, -0.5], [-0.8, 0.92, 0.6, 0.6, 0.7, 0.04, -0.72]]),
    block(PALE, [1.1, 0.16, 5.4], [0, 0.55, -3.6], { front: [0.55, 1] }), block(DARK, [1.24, 0.12, 5], [0, -0.06, -3.4], { front: [0.72, 1] }),
    ...both((s) => [
      block(YELLOW, [0.03, 0.09, 1.5], [s * 0.62, 0.32, -4.6], { cut: 0, turn: [0, s * -0.055, 0] }), block(YELLOW, [0.03, 0.2, 0.34], [s * 0.4, 0.2, -6.2], { cut: 0, turn: [0, s * -0.14, 0] }),
      // Armor cheeks: a stub, a tall leaning slab, and an engine in its back end.
      block(GREY, [1.5, 0.5, 2.6], [s * 1.9, -0.12, 2.2]), block(DARK, [1.5, 0.2, 1.7], [s * 1.9, 0.26, 2.3]),
      block(PALE, [0.5, 2.7, 4.6], [s * 2.62, -0.1, 1.7], { turn: [0, 0, s * 0.3], top: [0.6, 0.72], front: [0.7, 0.62], cut: 0.14 }),
      block(GREY, [0.16, 1.9, 3.1], [s * 2.93, -0.18, 1.8], { turn: [0, 0, s * 0.3], top: [1, 0.75], front: [1, 0.7], cut: 0.05 }),
      block(YELLOW, [0.16, 0.05, 2.6], [s * 2.22, 1.21, 1.98], { turn: [0, 0, s * 0.3], cut: 0 }), block(YELLOW, [0.05, 1.7, 0.1], [s * 2.98, -0.2, 3.6], { turn: [0, 0, s * 0.3], cut: 0 }),
      ...[0, 1, 2].map((i) => block(DARK, [0.1, 0.18, 0.9], [s * (3.06 - i * 0.12), -0.55 + i * 0.42, 2.7], { turn: [0, 0, s * 0.3], cut: 0.03 })),
      block(GREY, [0.86, 0.92, 1.6], [s * 2.7, -0.32, 3.2]),
      // Guns under the gun deck.
      ...[-1.6, -3, -4.4].flatMap((z, i) => [block(DARK, [0.34, 0.3, 0.6], [s * (0.62 - i * 0.07), -0.5 + i * 0.06, z]), tube(DARK, 0.05, 1.1, [s * (0.66 - i * 0.07), -0.58 + i * 0.06, z - 0.7], 'z', 0.04, 8)]),
      bar(DARK, [s * 0.3, 1.1, 3.2], [s * 0.5, 2.5, 3.5], 0.035), bar(DARK, [s * 0.18, 1.9, 1.5], [s * 0.22, 3, 1.62], 0.03),
    ]),
    // The bridge, on top, looking forward over all of it.
    block(PALE, [1.25, 0.42, 3], [0, 1.28, 1.6], { front: [0.8, 0.8] }), block(GREY, [0.84, 0.55, 1.9], [0, 1.62, 1.25], { front: [0.8, 0.85], top: [0.8, 0.9] }), block(PALE, [1.08, 0.2, 0.9], [0, 1.95, 1], { front: [0.75, 1] }), block(PORT, [0.7, 0.07, 0.04], [0, 1.94, 0.54], { cut: 0 }), block(DARK, [0.3, 0.5, 0.5], [0, 2.2, 1.5]), block(RED, [0.06, 0.06, 0.06], [0, 3.02, 1.62], { cut: 0 }), tube(GREY, 0.3, 0.08, [0, 2.5, 1.5], 'y', 0.36, 12),
    block(YELLOW, [1.1, 0.03, 0.12], [0, 1.5, 2.9], { cut: 0 }),
    // Engine wall, with its nozzles.
    block(DARK, [2.3, 2.2, 0.2], [0, 0, 4]), ...JETS.flatMap(([x, y, z, w]) => [tube(GREY, w * 1.1, 0.5, [x, y, z - 0.2], 'z', w * 0.92, 6), tube(PIT, w * 0.98, 0.02, [x, y, z + 0.055], 'z', w * 0.98, 6), tube(JET, w * 0.8, 0.03, [x, y, z + 0.06], 'z', w * 0.8, 12)]),
    // The launch bay in the belly.
    block(GREY, [1.5, 0.34, 2.3], [0, -1.28, 1], { front: [0.9, 0.7] }), ...SLOTS.flatMap(([x, , z]) => [tube(PIT, 0.27, 0.04, [x, -1.455, z], 'y', 0.27, 6), tube(HATCH, 0.16, 0.05, [x, -1.46, z], 'y', 0.16, 6)]),
    plate(YELLOW, [-0.7, -1.462, -0.12], [0.7, -1.462, -0.12], [0.7, -1.462, -0.02], [-0.7, -1.462, -0.02]),
    ...bits,
  ]);
}
