import * as T from 'three/webgpu';
import type { VehicleKind } from '../game/pelican';
import { AMBER, BLUE, DARK, FIRE, GLASS, HULL, KHAKI, LAMP, LIMB, PALE, PIT, RED, STEEL, SUIT, TAIL, TIRE, WARN, bar, block, both, flat, hull, join, plate, stripes, tube, type P3, type Skin } from './pelican';

/**
 * What the Pelican brings: four exosuits on one pair of legs, and three fast vehicles on one
 * set of wheels. Shaped after their pictures on the Helldivers Wiki, nose to -z, in meters.
 */
const YELLOW: Skin = [0.52, 0.29, 0.018, 0.45], BLACK: Skin = [0.034, 0.034, 0.036, 0.4], CREAM: Skin = [0.4, 0.365, 0.3, 0.3], SAND: Skin = [0.29, 0.262, 0.215, 0.3], ORANGE: Skin = [0.47, 0.17, 0.028, 0.35];
const TEAL: Skin = [0.026, 0.06, 0.08, 0.5], SLATE: Skin = [0.066, 0.092, 0.106, 0.45], GOLD: Skin = [0.5, 0.36, 0.05, 0.35], BONE: Skin = [0.5, 0.5, 0.47, 0.3];
const OLIVE: Skin = [0.066, 0.068, 0.05, 0.35], MOSS: Skin = [0.1, 0.1, 0.08, 0.35], GUNMETAL: Skin = [0.05, 0.05, 0.053, 0.5], IRON: Skin = [0.085, 0.082, 0.08, 0.45], CHROME: Skin = [0.36, 0.36, 0.35, 0.75], LIME: Skin = [0.62, 1, 0.12, 2.6], LABEL: Skin = [0.62, 0.52, 0.03, 0.3];

/** A gun, or anything else that jumps. `end` is its muzzle, from where it is fixed. Shots go through all the mounts of an `arm` in turn; -1 is the shield. */
export interface Mount { model: T.BufferGeometry; at: P3; end: P3; arm: number; kick: number; spins?: 'steady' | 'steps';
  /** Swings with the slot in a tank's hull. */
  turns?: true;
  /** Several ways out, taken one after the other. */
  ends?: P3[] }
export interface Walker { hips: T.BufferGeometry; thigh: T.BufferGeometry; shin: T.BufferGeometry; foot: T.BufferGeometry; torso: T.BufferGeometry; mounts: Mount[] }
interface Paint { body: Skin; limb: Skin; door: Skin; leg: Skin; panel: Skin; trim: Skin; foot?: Skin }

/** Joints of an exosuit: how far out the legs are, how high the hips stand, and how long each half of a leg is. */
export const JOINT = { out: 0.86, hip: 2.35, thigh: 1.05, shin: 1.1 };
/** The walking box they all share: legs, and a wedge with a cockpit in it. `more` is what makes it this one and not another. */
const suit = (p: Paint, more: T.BufferGeometry[], mounts: Mount[]): Walker => ({
  hips: join([block(DARK, [1.5, 0.5, 0.9], [0, 0, 0]), tube(STEEL, 0.34, 2.1, [0, -0.02, 0], 'x'), tube(DARK, 0.5, 0.4, [0, 0.35, 0], 'y')]),
  thigh: join([tube(STEEL, 0.36, 0.86, [0, 0, 0], 'x'), block(p.leg, [0.86, 1.3, 1.02], [0, -0.42, 0], { cut: 0.16, top: [0.92, 1.12] }), block(p.panel, [0.6, 0.86, 0.2], [0, -0.36, 0.5], { cut: 0.08 }), block(p.panel, [0.6, 0.86, 0.2], [0, -0.36, -0.5], { cut: 0.08 }), block(DARK, [0.94, 0.5, 0.5], [0, -0.3, 0.02], { cut: 0.08 }), ...stripes([0, -0.93, 0.53], 0.62, 0.2, 'z', 2), ...stripes([0, -0.93, -0.53], 0.62, 0.2, 'z', 2)]),
  shin: join([tube(DARK, 0.32, 0.74, [0, 0, 0], 'x'), block(p.limb, [0.56, 1.05, 0.56], [0, -0.55, 0], { top: [1.2, 1.25] }), block(DARK, [0.3, 0.6, 0.62], [0, -0.45, 0]), bar(STEEL, [0.16, -0.1, 0.34], [0.16, -0.95, 0.24], 0.1), bar(STEEL, [-0.16, -0.1, 0.34], [-0.16, -0.95, 0.24], 0.1)]),
  foot: join([block(p.foot ?? p.body, [1, 0.2, 1.55], [0, -0.1, -0.12], { cut: 0.07, top: [0.86, 0.86] }), block(STEEL, [0.98, 0.1, 0.4], [0, -0.13, -0.72], { cut: 0.03 }), tube(STEEL, 0.2, 0.6, [0, 0.06, 0], 'x')]),
  // From the hip joint up: a wedge, broad at the shoulders and narrow at the waist.
  torso: join([
    hull(p.body, [[-1.2, 1.25, 1.05, 0.6, 2.3, 1.62, 0.5], [-0.8, 1.6, 1.4, 0.72, 2.5, 1.62, 0.22], [0.75, 1.6, 1.42, 0.74, 2.5, 1.62, 0.22], [1.12, 1.36, 1.16, 0.62, 2.32, 1.62, 0.5]]),
    block(DARK, [2.3, 0.1, 1.7], [0, 2.52, 0], { cut: 0.03 }), block(p.body, [1.7, 0.12, 1.1], [0, 2.58, -0.1], { cut: 0.04 }), ...both((s) => [block(p.trim, [0.05, 0.03, 1.1], [s * 0.78, 2.65, -0.1], { cut: 0 }), bar(STEEL, [s * 1.1, 2.5, 0.75], [s * 1.1, 2.76, 0.75], 0.08), bar(STEEL, [s * 1.1, 2.5, -0.75], [s * 1.1, 2.76, -0.75], 0.08)]),
    // The front: the cockpit door with its slit, a lamp on each side, and a gas bottle under it.
    block(p.door, [1.15, 1.8, 0.3], [0, 1.2, -1.2], { cut: 0.12, top: [1.15, 1] }), block(GLASS, [0.72, 0.2, 0.06], [0, 1.8, -1.37], { cut: 0.03 }), block(DARK, [0.1, 0.7, 0.05], [0.16, 1.1, -1.36], { cut: 0 }), block(DARK, [0.1, 0.7, 0.05], [-0.16, 1.1, -1.36], { cut: 0 }), tube(STEEL, 0.13, 0.7, [0, 0.38, -1.3], 'x'), tube(RED, 0.135, 0.14, [0.3, 0.38, -1.3], 'x'),
    ...both((s) => [block(LAMP, [0.24, 0.1, 0.05], [s * 0.86, 1.86, -1.18], { cut: 0 }), block(DARK, [0.09, 0.8, 0.08], [s * 0.74, 1.1, -1.14], { cut: 0 })]),
    // The back: an engine under a tall ribbed cover. Nothing sits level in pairs here, or it looks like a face.
    block(p.limb, [0.62, 1.85, 0.34], [0.12, 1.32, 1.16], { cut: 0.12, top: [1, 0.8] }), ...Array.from({ length: 7 }, (_, i) => block(DARK, [0.64, 0.05, 0.05], [0.12, 0.72 + i * 0.2, 1.33 - i * 0.01], { cut: 0 })),
    block(DARK, [0.5, 1.05, 0.16], [-0.62, 1.5, 1.14], { cut: 0.05 }), ...Array.from({ length: 5 }, (_, i) => block(PIT, [0.38, 0.1, 0.04], [-0.62, 1.14 + i * 0.18, 1.23], { cut: 0 })),
    block(p.limb, [0.46, 0.42, 0.1], [0.78, 1.86, 1.12], { cut: 0.06 }), block(AMBER, [0.3, 0.05, 0.04], [0.78, 1.72, 1.18], { cut: 0 }), bar(STEEL, [0.62, 1.4, 1.12], [0.62, 0.7, 1], 0.09), bar(STEEL, [0.74, 1.4, 1.1], [0.72, 0.7, 0.98], 0.09),
    tube(DARK, 0.15, 0.3, [-0.62, 2.55, 0.86], 'y'), tube(PIT, 0.11, 0.02, [-0.62, 2.71, 0.86], 'y'), block(TAIL, [0.07, 0.24, 0.05], [1.2, 1.5, 1.05], { cut: 0, turn: [0, 0.5, 0] }),
    ...both((s) => [tube(STEEL, 0.5, 0.5, [s * 1.6, 1.72, 0], 'x', 0.5, 14), tube(DARK, 0.4, 0.6, [s * 1.62, 1.72, 0], 'x', 0.4, 14)]),
    ...more,
  ]),
  mounts,
});

/** The Patriot: rockets on its left and a minigun on its right. */
const patriot = () => suit({ body: SUIT, limb: LIMB, door: LIMB, leg: SUIT, panel: LIMB, trim: AMBER }, [
    block(SUIT, [0.9, 1.55, 1.7], [-2.28, 1.72, -0.15], { cut: 0.14 }), block(LIMB, [0.62, 1.2, 0.08], [-2.28, 1.72, 0.72], { cut: 0.12 }), block(DARK, [0.07, 0.6, 0.07], [-2.06, 1.72, 0.78], { cut: 0 }), block(AMBER, [0.92, 0.07, 0.3], [-2.28, 1.72, 0.3], { cut: 0 }),
    ...Array.from({ length: 14 }, (_, i) => { const row = Math.floor(i / 5) * 2 + +(i % 5 > 2), x = -2.28 + (row % 2 ? (i % 5) - 3.5 : (i % 5) - 1) * 0.27, y = 2.3 - row * 0.232; return [tube(DARK, 0.125, 0.1, [x, y, -1.03], 'z', 0.125, 9), tube(STEEL, 0.095, 0.13, [x, y, -1.06], 'z', 0.04, 9)]; }).flat(),
    block(LIMB, [0.62, 0.86, 1], [2.14, 1.78, 0], { cut: 0.12 }), block(DARK, [0.4, 0.6, 0.45], [2.14, 1.15, 0], { cut: 0.06 }), block(SUIT, [0.5, 0.54, 1.3], [2.14, 0.85, -0.2], { cut: 0.1 }), tube(LIMB, 0.52, 0.34, [2.5, 0.72, 0.15], 'x', 0.52, 18), tube(DARK, 0.34, 0.37, [2.5, 0.72, 0.15], 'x', 0.34, 12), tube(STEEL, 0.12, 0.4, [2.5, 0.72, 0.15], 'x', 0.12, 8),
], [{ at: [2.14, 0.85, -0.8], end: [0, 0, -1.8], arm: 0, kick: 0, spins: 'steady', model: join([...Array.from({ length: 6 }, (_, i) => tube(STEEL, 0.05, 1.7, [Math.cos(i * 1.047) * 0.15, Math.sin(i * 1.047) * 0.15, -0.85], 'z', 0.05, 7)), tube(DARK, 0.24, 0.12, [0, 0, -0.5]), tube(DARK, 0.24, 0.12, [0, 0, -1.5])]) }]);

/** The Emancipator: two long autocannons on each arm, one above the other. */
const emancipator = () => {
  const gun = join([
    block(BLACK, [0.5, 0.4, 1.05], [0, 0, 0.1], { cut: 0.07 }), block(DARK, [0.62, 0.2, 0.5], [0, 0.02, 0.28], { cut: 0.04 }), tube(IRON, 0.17, 0.4, [0, 0, -0.55], 'z', 0.12), tube(IRON, 0.085, 1.75, [0, 0, -1.55], 'z', 0.075, 10), tube(STEEL, 0.1, 0.1, [0, 0, -1.05], 'z', 0.1, 10),
    tube(BLACK, 0.125, 0.34, [0, 0, -2.5], 'z', 0.115, 10), tube(PIT, 0.08, 0.02, [0, 0, -2.68], 'z', 0.08, 10), block(PIT, [0.27, 0.07, 0.07], [0, 0, -2.42], { cut: 0 }), block(PIT, [0.27, 0.07, 0.07], [0, 0, -2.56], { cut: 0 }),
  ]);
  return suit({ body: YELLOW, limb: IRON, door: YELLOW, leg: YELLOW, panel: BLACK, trim: BLACK, foot: IRON }, [
    // Black under the wedge and around the door, as if it had been dipped in paint from above.
    ...both((s) => [
      block(BLACK, [0.07, 1.25, 1.5], [s * 1.28, 1.02, -0.02], { cut: 0.05, turn: [0, 0, s * -0.56] }), block(BLACK, [0.5, 0.05, 0.95], [s * 1.16, 2.53, 0.05], { cut: 0.02 }), bar(DARK, [s * 0.95, 2.5, 0.9], [s * 1.02, 3.75, 1.05], 0.035),
      // Shoulders with a big round joint on the outside, and the frame that carries both guns.
      block(YELLOW, [1.1, 0.95, 1.5], [s * 2.3, 2, -0.02], { cut: 0.18, top: [0.86, 0.84] }), block(BLACK, [0.9, 0.05, 0.7], [s * 2.26, 2.49, 0.1], { cut: 0.02 }), tube(BLACK, 0.36, 0.16, [s * 2.87, 2, 0.05], 'x', 0.36, 16), tube(STEEL, 0.2, 0.2, [s * 2.88, 2, 0.05], 'x', 0.2, 12), block(DARK, [0.4, 0.05, 0.06], [s * 2.3, 2.05, 0.74], { cut: 0 }), block(DARK, [0.4, 0.05, 0.06], [s * 2.3, 1.93, 0.75], { cut: 0 }),
      block(DARK, [0.72, 1.4, 0.85], [s * 2.22, 1.0, 0.1], { cut: 0.08 }), block(IRON, [0.3, 1.2, 0.5], [s * 2.7, 0.98, 0.2], { cut: 0.08 }), ...[0, 1, 2, 3].map((i) => block(GOLD, [0.06, 0.09, 0.3], [s * 2.86, 0.62 + i * 0.22, 0.2], { cut: 0 })), bar(STEEL, [s * 1.95, 1.4, 0.55], [s * 1.95, 0.45, 0.5], 0.1),
    ]),
  ], ([[1, 1.28], [-1, 1.28], [1, 0.62], [-1, 0.62]] as const).map(([s, y]) => ({ model: gun, at: [s * 2.28, y, -0.5] as P3, end: [0, 0, -2.75] as P3, arm: 0, kick: 0.42 })));
};

/** The Lumberer: a tank's gun on its right and a flamethrower on its left. */
const lumberer = () => suit({ body: CREAM, limb: SAND, door: CREAM, leg: CREAM, panel: ORANGE, trim: ORANGE }, [
  ...both((s) => [
    // Orange flanks, dark round the door, and lamps you could land by.
    block(ORANGE, [0.06, 1.05, 1.86], [s * 1.52, 1.98, -0.02], { cut: 0.1, turn: [0, 0, s * 0.11] }), block(ORANGE, [0.6, 0.04, 1.4], [s * 1.08, 2.535, 0], { cut: 0.015 }), block(ORANGE, [0.07, 0.9, 1.3], [s * 1.26, 1, 0], { cut: 0.05, turn: [0, 0, s * -0.56] }), block(LAMP, [0.3, 0.16, 0.08], [s * 1.02, 2.28, -1.14], { cut: 0.03 }), block(ORANGE, [0.36, 0.3, 0.05], [s * 1, 1.2, 1.13], { cut: 0.04 }),
  ]),
  // Right: a square shoulder, and the breech of the gun under it.
  block(CREAM, [1.15, 1, 1.5], [2.3, 1.98, 0], { cut: 0.16, top: [0.9, 0.9] }), block(DARK, [0.6, 0.4, 0.06], [2.32, 1.95, -0.77], { cut: 0.04 }), block(ORANGE, [0.7, 0.05, 1.1], [2.3, 2.49, 0], { cut: 0.02 }), block(DARK, [0.5, 0.42, 0.06], [2.3, 2, 0.75], { cut: 0.04 }), tube(DARK, 0.34, 0.12, [2.9, 2, 0], 'x', 0.34, 16), block(SAND, [0.86, 0.86, 1.7], [2.32, 1.02, 0.12], { cut: 0.12 }), block(DARK, [0.6, 0.5, 0.4], [2.32, 1.02, 1.05], { cut: 0.08 }), block(CREAM, [0.94, 0.4, 0.9], [2.32, 1.2, 0.1], { cut: 0.08 }), ...stripes([2.77, 0.86, 0.1], 0.9, 0.24, 'x', 2),
  // Left: a small shoulder, the burner, and what it drinks.
  block(CREAM, [0.86, 0.86, 1.2], [-2.18, 1.98, 0], { cut: 0.16, top: [0.9, 0.9] }), block(ORANGE, [0.5, 0.05, 0.8], [-2.18, 2.42, 0], { cut: 0.02 }), tube(DARK, 0.3, 0.1, [-2.64, 1.98, 0], 'x', 0.3, 14), block(DARK, [0.56, 0.66, 1], [-2.2, 1.22, 0], { cut: 0.08 }), ...[-0.2, 0.2].flatMap((x) => [tube(RED, 0.2, 0.95, [-2.2 + x * 1.15, 1.5, 0.86], 'y', 0.2, 14), tube(STEEL, 0.09, 0.14, [-2.2 + x * 1.15, 2.03, 0.86], 'y', 0.07, 8), tube(STEEL, 0.21, 0.06, [-2.2 + x * 1.15, 1.3, 0.86], 'y', 0.21, 14)]), bar(DARK, [-2.2, 1.1, 0.8], [-2.2, 0.92, -0.2], 0.12),
], [
  { at: [2.32, 1.02, -0.7], end: [0, 0, -3.25], arm: 0, kick: 0.85, model: join([
    tube(DARK, 0.3, 0.5, [0, 0, -0.1], 'z', 0.24, 14), tube(IRON, 0.2, 1.1, [0, 0, -0.85], 'z', 0.18, 14), tube(IRON, 0.15, 1.5, [0, 0, -2.1], 'z', 0.13, 14), tube(BLACK, 0.21, 0.5, [0, 0, -2.95], 'z', 0.2, 14), block(PIT, [0.46, 0.13, 0.12], [0, 0, -2.86], { cut: 0 }), block(PIT, [0.46, 0.13, 0.12], [0, 0, -3.06], { cut: 0 }), tube(PIT, 0.13, 0.02, [0, 0, -3.21], 'z', 0.13, 12),
  ]) },
  { at: [-2.2, 0.92, -0.4], end: [0, 0, -1.5], arm: 1, kick: 0, model: join([
    block(IRON, [0.4, 0.42, 0.9], [0, 0, 0], { cut: 0.07 }), tube(DARK, 0.15, 0.8, [0, 0, -0.75], 'z', 0.13), tube(STEEL, 0.16, 0.24, [0, 0, -1.2], 'z', 0.24, 14), tube(PIT, 0.19, 0.02, [0, 0, -1.33], 'z', 0.19, 12), bar(STEEL, [0, -0.2, -0.3], [0, -0.22, -1.25], 0.06), tube(FIRE, 0.05, 0.1, [0, -0.22, -1.32], 'z', 0.02, 7),
  ]) },
]);

/** A white skull on a flat plate that looks forward, `r` wide. */
const skull = (x: number, y: number, z: number, r: number) => [
  tube(BONE, r, 0.05, [x, y, z], 'z', r, 14), block(BONE, [r * 1.15, r * 0.8, 0.05], [x, y - r * 0.95, z], { cut: r * 0.2 }), ...[-1, 1].map((s) => tube(PIT, r * 0.27, 0.03, [x + s * r * 0.42, y - r * 0.2, z - 0.03], 'z', r * 0.27, 8)), block(PIT, [r * 0.16, r * 0.24, 0.03], [x, y - r * 0.6, z - 0.03], { cut: 0 }), ...[-1, 0, 1].map((s) => block(PIT, [r * 0.07, r * 0.34, 0.03], [x + s * r * 0.28, y - r * 1.15, z - 0.03], { cut: 0 })),
];
/** The Breakthrough: a drum of flak barrels on its right, and on its left a shield as tall as itself. */
const breakthrough = () => suit({ body: TEAL, limb: SLATE, door: TEAL, leg: TEAL, panel: SLATE, trim: GOLD }, [
  ...both((s) => [block(GOLD, [0.5, 0.045, 0.14], [s * 0.9, 2.545, -0.7], { cut: 0 }), block(GOLD, [0.5, 0.045, 0.14], [s * 0.9, 2.545, 0.62], { cut: 0 }), block(GOLD, [0.05, 0.13, 1.7], [s * 1.6, 1.96, 0], { cut: 0, turn: [0, 0, s * 0.1] }), block(GOLD, [0.34, 0.08, 0.05], [s * 1.02, 2.2, 1.12], { cut: 0 })]),
  block(GOLD, [0.76, 0.1, 0.05], [0, 2.1, -1.39], { cut: 0 }), block(GOLD, [1.5, 0.045, 0.1], [0, 2.645, 0.36], { cut: 0 }),
  // Right: shoulder, and the housing the drum turns in.
  block(TEAL, [1.05, 0.9, 1.35], [2.26, 1.98, 0], { cut: 0.16, top: [0.9, 0.9] }), block(GOLD, [0.8, 0.045, 0.12], [2.26, 2.44, 0.4], { cut: 0 }), block(GOLD, [0.8, 0.045, 0.12], [2.26, 2.44, -0.4], { cut: 0 }), ...skull(2.26, 2.06, -0.7, 0.16), tube(DARK, 0.32, 0.12, [2.8, 1.98, 0], 'x', 0.32, 14), block(DARK, [0.6, 0.6, 0.8], [2.26, 1.4, 0], { cut: 0.08 }), tube(SLATE, 0.56, 0.7, [2.26, 0.86, 0.35], 'z', 0.56, 18), tube(DARK, 0.42, 0.2, [2.26, 0.86, 0.78], 'z', 0.3, 14), tube(GOLD, 0.575, 0.08, [2.26, 0.86, 0.1], 'z', 0.575, 18),
  // Left: the arm that holds the shield.
  block(TEAL, [0.8, 0.8, 1], [-2.1, 1.98, 0.05], { cut: 0.14 }), block(GOLD, [0.6, 0.045, 0.12], [-2.1, 2.39, 0.2], { cut: 0 }), block(DARK, [0.5, 0.6, 0.7], [-2.2, 1.4, 0], { cut: 0.08 }), block(SLATE, [0.42, 0.5, 1.5], [-2.3, 1.05, -0.4], { cut: 0.08 }), bar(STEEL, [-2.3, 1.7, -0.2], [-2.3, 1.2, -1.2], 0.14),
], [
  { at: [2.26, 0.86, -0.05], end: [0, 0, -1.4], arm: 0, kick: 0.3, spins: 'steps', model: join([
    tube(DARK, 0.5, 0.16, [0, 0, 0], 'z', 0.5, 18), tube(STEEL, 0.1, 1.05, [0, 0, -0.45], 'z', 0.1, 8), ...Array.from({ length: 6 }, (_, i) => { const x = Math.cos(i * 1.047) * 0.31, y = Math.sin(i * 1.047) * 0.31; return [tube(IRON, 0.15, 1.1, [x, y, -0.6], 'z', 0.15, 10), tube(STEEL, 0.165, 0.07, [x, y, -1.14], 'z', 0.165, 10), tube(PIT, 0.12, 0.02, [x, y, -1.18], 'z', 0.12, 9)]; }).flat(), tube(DARK, 0.48, 0.09, [0, 0, -0.85], 'z', 0.48, 18),
  ]) },
  // The shield: a tall middle with a wing on either side, on a steel frame.
  { at: [-2.62, 0.75, -1.55], end: [0, 0, -0.2], arm: -1, kick: 0.22, model: join([
    block(TEAL, [1.36, 4.5, 0.16], [0, 0.1, 0], { cut: 0.12 }), ...both((s) => [
      ...[[1.42, 1.3], [0.05, 1.3], [-1.36, 1.44]].map(([y, h]) => block(TEAL, [0.78, h, 0.14], [s * 1.12, y, 0.1], { cut: 0.12, turn: [0, s * -0.3, 0] })), block(CHROME, [0.13, 4.45, 0.24], [s * 0.72, 0.1, 0.02], { cut: 0.04 }), block(GOLD, [0.16, 1.15, 0.05], [s * 1.14, -1.36, 0.0], { cut: 0.03, turn: [0, s * -0.3, 0] }), block(BONE, [0.1, 0.8, 0.05], [s * 0.72, 1.85, -0.12], { cut: 0.02 }), block(BONE, [0.1, 0.8, 0.05], [s * 0.72, -1.5, -0.12], { cut: 0.02 }),
      // Seen from behind: ribs, struts and hazard paint.
      block(SLATE, [0.1, 3.9, 0.14], [s * 0.36, 0.1, 0.13], { cut: 0.03 }), bar(STEEL, [s * 1.3, 1.9, 0.24], [s * 1.3, -1.9, 0.24], 0.09), bar(STEEL, [s * 0.4, 0.9, 0.2], [s * 0.12, 0.35, 0.75], 0.12), bar(STEEL, [s * 0.4, -0.5, 0.2], [s * 0.12, 0.2, 0.75], 0.12), ...stripes([s * 1.1, -1.75, 0.2], 0.5, 0.3, 'z', 3),
    ]),
    ...[1.95, 0.75, -0.62, -1.85].map((y) => block(CHROME, [2.75, 0.09, 0.12], [0, y, 0.14], { cut: 0.03 })), block(SLATE, [1.1, 1.2, 0.08], [0, 0.1, -0.1], { cut: 0.12 }), ...skull(0, 0.28, -0.16, 0.26), block(CHROME, [2.3, 0.14, 0.26], [0, -2.16, 0], { cut: 0.05 }), block(DARK, [0.5, 0.6, 0.3], [0, 0.3, 0.75], { cut: 0.06 }),
  ]) },
]);

/** Axles of the FRV: how far out and along the wheels are, and how big. */
export const WHEEL = { out: 1.28, front: -1.95, back: 1.75, r: 0.74 };
export const wheel = () => join([
  // A fat tire with round shoulders and chunky tread, on a pale steel rim.
  tube(TIRE, WHEEL.r, 0.28, [0, 0, 0], 'x', WHEEL.r, 24), ...both((s) => [tube(TIRE, s > 0 ? WHEEL.r : WHEEL.r - 0.09, 0.1, [s * 0.19, 0, 0], 'x', s > 0 ? WHEEL.r - 0.09 : WHEEL.r, 24), tube(TIRE, WHEEL.r - 0.09, 0.05, [s * 0.225, 0, 0], 'x', WHEEL.r - 0.09, 24), tube(LIMB, 0.42, 0.03, [s * 0.25, 0, 0], 'x', 0.42, 16), tube(DARK, 0.3, 0.03, [s * 0.262, 0, 0], 'x', 0.3, 12), tube(STEEL, 0.13, 0.08, [s * 0.27, 0, 0], 'x', 0.11, 10)]),
  ...Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * 6.283, s = i % 2 ? 1 : -1; return block(TIRE, [0.25, 0.05, 0.1], [s * 0.1, Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r], { cut: 0, turn: [a, 0, s * 0.12] }); }),
  ...Array.from({ length: 3 }, (_, i) => block(LIMB, [0.55, 0.3, 0.1], [0, Math.cos(i * 2.094) * 0.2, Math.sin(i * 2.094) * 0.2], { cut: 0, turn: [i * 2.094, 0, 0] })),
]);
/** A body cut out in one piece from the side, as z and height, with round arches for the wheels. It leans in toward the top. */
function shell(skin: Skin, wide: number, outline: (s: T.Shape) => void): T.BufferGeometry {
  const s = new T.Shape();
  outline(s);
  const g = new T.ExtrudeGeometry(s, { depth: wide - 0.16, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelOffset: -0.07, bevelSegments: 2, curveSegments: 9 }).translate(0, 0, -(wide - 0.16) / 2).rotateY(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - Math.max(0, p.getY(i) - 1.3) * 0.16));
  return flat(g, skin);
}
/** What they all have in common: the body, the doors, the lamps, and long arms out to the wheels, on the ground at 0. */
const chassis = (k: Skin) => [
  shell(k, 2.24, (s) => {
    s.moveTo(-2.98, 1.02); s.lineTo(-3.02, 1.3); s.lineTo(-2.78, 1.52); s.lineTo(-1.1, 1.78); s.lineTo(1.12, 1.84); s.lineTo(1.3, 1.98); s.lineTo(2.68, 1.9); s.lineTo(2.78, 1.2); s.lineTo(2.68, 0.92);
    s.absarc(WHEEL.back, WHEEL.r + 0.06, 0.92, 0.12, Math.PI - 0.22, false);
    s.lineTo(0.7, 0.62); s.lineTo(-0.95, 0.62);
    s.absarc(WHEEL.front, WHEEL.r + 0.06, 0.92, 0.18, Math.PI - 0.2, false);
    s.closePath();
  }),
  block(DARK, [1.3, 0.5, 5], [0, 0.82, 0]), block(DARK, [1.3, 0.05, 1.3], [0, 1.72, -1.85], { turn: [0.155, 0, 0], cut: 0.02 }), block(LIMB, [0.9, 0.05, 1], [0, 1.745, -1.85], { turn: [0.155, 0, 0], cut: 0.02 }),
  ...both((s) => [
    bar(k, [s * 0.92, 1.74, -1.08], [s * 0.8, 2.42, -0.62], 0.12), bar(k, [s * 0.96, 1.78, 0.08], [s * 0.86, 2.42, 0.08], 0.12), bar(k, [s * 0.96, 1.86, 1.12], [s * 0.86, 2.42, 0.92], 0.16),
    // Doors, a side step, mirrors and lamps.
    block(DARK, [0.05, 0.86, 0.92], [s * 1.12, 1.24, -0.4], { cut: 0.02, turn: [0, 0, s * 0.04] }), block(DARK, [0.05, 0.86, 0.86], [s * 1.12, 1.24, 0.56], { cut: 0.02, turn: [0, 0, s * 0.04] }), block(STEEL, [0.05, 0.06, 0.2], [s * 1.15, 1.52, -0.12], { cut: 0 }), block(STEEL, [0.05, 0.06, 0.2], [s * 1.15, 1.52, 0.84], { cut: 0 }),
    bar(k, [s * 1.26, 0.62, -0.95], [s * 1.26, 0.62, 0.72], 0.12), bar(k, [s * 1.26, 0.62, -0.95], [s * 1.02, 0.86, -1.05], 0.12), bar(k, [s * 1.26, 0.62, 0.72], [s * 1.02, 0.86, 0.82], 0.12), block(DARK, [0.1, 0.3, 0.16], [s * 1.2, 1.98, -0.98], { cut: 0.02 }), bar(DARK, [s * 0.95, 1.85, -1], [s * 1.18, 1.92, -0.98], 0.06),
    // Arms and springs to the wheels.
    ...[WHEEL.front, WHEEL.back].flatMap((z) => [bar(STEEL, [s * 0.55, 0.86, z - 0.22], [s * 1.12, WHEEL.r - 0.05, z], 0.12), bar(STEEL, [s * 0.55, 0.86, z + 0.22], [s * 1.12, WHEEL.r - 0.05, z], 0.12), bar(LIMB, [s * 0.8, 1.5, z + 0.1], [s * 1.0, WHEEL.r, z + 0.05], 0.16), bar(AMBER, [s * 0.86, 1.25, z + 0.09], [s * 0.96, 0.9, z + 0.06], 0.22)]),
    block(LAMP, [0.36, 0.2, 0.06], [s * 0.68, 1.36, -3.02], { cut: 0.03 }), block(DARK, [0.44, 0.14, 0.05], [s * 0.68, 1.18, -3.02], { cut: 0.02 }), block(TAIL, [0.12, 0.4, 0.05], [s * 0.94, 1.56, 2.76], { cut: 0 }), block(WARN, [0.12, 0.08, 0.05], [s * 0.94, 1.28, 2.78], { cut: 0 }), bar(DARK, [s * 0.5, 0.75, 2.6], [s * 0.5, 0.8, 2.98], 0.09), bar(DARK, [s * 0.6, 0.85, -2.8], [s * 0.6, 1.05, -3.2], 0.1),
  ]),
  bar(DARK, [-0.95, 0.8, 2.96], [0.95, 0.8, 2.96], 0.12), bar(DARK, [-0.95, 1.05, -3.18], [0.95, 1.05, -3.18], 0.12), bar(DARK, [-0.6, 1.3, -3.14], [0.6, 1.3, -3.14], 0.08),
  // The cabin: posts, dark inside.
  block(PIT, [1.74, 0.66, 1.75], [0, 2.05, 0.05], { top: [0.86, 0.8], cut: 0.05 }), plate(GLASS, [-0.86, 1.78, -1.05], [0.86, 1.78, -1.05], [0.74, 2.38, -0.62], [-0.74, 2.38, -0.62]),
];
/** One of them: its body, and the gun on its roof. */
export interface Car { body: T.BufferGeometry; mount: Mount }
/** The Gunner FRV: an open bed with ammunition in it, and a heavy machine gun, a third as long as the car. */
const gunner = (): Car => ({
  body: join([
    ...chassis(KHAKI), ...both((s) => [bar(KHAKI, [s * 0.86, 1.95, 1.5], [s * 0.84, 2.42, 1.0], 0.09)]),
    block(HULL, [1.4, 0.44, 0.06], [0, 1.6, 2.76], { cut: 0.05 }), block(DARK, [0.4, 0.06, 0.05], [0, 1.7, 2.81], { cut: 0 }), ...stripes([0, 1.16, 2.78], 1.4, 0.14, 'z', 2),
    block(PIT, [1.55, 0.06, 1.2], [0, 1.95, 2], { cut: 0 }), block(DARK, [0.62, 0.3, 0.5], [-0.38, 2.06, 1.85], { cut: 0.04 }), block(AMBER, [0.63, 0.05, 0.1], [-0.38, 2.12, 1.85], { cut: 0 }), block(HULL, [0.5, 0.24, 0.7], [0.4, 2.03, 2], { cut: 0.04 }),
    // A roof that reaches back over the bed.
    block(KHAKI, [1.8, 0.1, 1.9], [0, 2.44, 0.2], { cut: 0.04, front: [0.92, 1] }), block(KHAKI, [1.62, 0.08, 1.1], [0, 2.46, 1.62], { cut: 0.03 }), ...[-0.45, 0.45].map((x) => block(DARK, [0.5, 0.05, 0.6], [x, 2.51, -0.3], { cut: 0.02 })), ...[-0.5, 0, 0.5].map((x) => block(PIT, [0.24, 0.09, 0.6], [x, 2.465, 1.72], { cut: 0 })), tube(STEEL, 0.5, 0.06, [0, 2.5, 0.42], 'y', 0.46, 16),
  ]),
  mount: { at: [0, 2.5, 0.42], end: [0, 0.58, -2.1], arm: 0, kick: 0.05, model: join([
  tube(DARK, 0.38, 0.1, [0, 0.03, 0], 'y', 0.32, 14), bar(STEEL, [0, 0, 0], [0, 0.42, 0], 0.18), block(DARK, [0.22, 0.26, 1.15], [0, 0.56, -0.1], { cut: 0.05 }), block(SUIT, [0.16, 0.12, 0.9], [0, 0.73, -0.25], { cut: 0.03 }), tube(DARK, 0.1, 0.7, [0, 0.58, -0.95]), tube(STEEL, 0.05, 0.75, [0, 0.58, -1.62]), tube(DARK, 0.075, 0.2, [0, 0.58, -1.95]),
  tube(LIMB, 0.25, 0.3, [0.2, 0.42, -0.35], 'x', 0.25, 12), tube(DARK, 0.17, 0.33, [0.2, 0.42, -0.35], 'x', 0.17, 10), block(DARK, [0.14, 0.2, 0.36], [0, 0.5, 0.6], { cut: 0.03 }), bar(DARK, [-0.14, 0.5, 0.42], [-0.14, 0.64, 0.7], 0.06), bar(DARK, [0.14, 0.5, 0.42], [0.14, 0.64, 0.7], 0.06),
]) },
});

/** The Supply FRV: a tall box at the back full of ammunition, and a small gun on a stalk that needs nobody. */
const supply = (): Car => ({
  body: join([
    ...chassis(OLIVE), block(OLIVE, [1.84, 0.1, 1.9], [0, 2.46, 0.1], { cut: 0.04, front: [0.92, 1] }),
    block(OLIVE, [2.14, 0.92, 1.86], [0, 2.12, 1.83], { cut: 0.12, top: [0.86, 0.92] }), block(MOSS, [1.62, 0.06, 1.5], [0, 2.6, 1.8], { cut: 0.02 }), ...[-0.6, -0.3, 0, 0.3, 0.6].map((x) => block(DARK, [0.05, 0.03, 1.45], [x, 2.635, 1.8], { cut: 0 })), tube(IRON, 0.42, 0.08, [0, 2.62, 1.05], 'y', 0.38, 18), tube(DARK, 0.3, 0.1, [0, 2.63, 1.05], 'y', 0.28, 16),
    ...both((s) => [
      bar(CHROME, [s * 0.84, 2.7, 0.9], [s * 0.84, 2.7, 2.62], 0.06), bar(CHROME, [s * 0.84, 2.7, 2.62], [s * 0.88, 2.52, 2.72], 0.06), bar(CHROME, [s * 0.78, 2.56, -0.7], [s * 0.8, 2.56, 0.7], 0.05), block(SLATE, [0.05, 0.42, 1.1], [s * 1.02, 2.2, 1.8], { cut: 0.03, turn: [0, 0, s * 0.16] }), block(PALE, [0.03, 0.26, 0.86], [s * 1.045, 2.2, 1.8], { cut: 0.02, turn: [0, 0, s * 0.16] }), block(LAMP, [0.05, 0.1, 0.16], [s * 1.06, 2.36, 1.05], { cut: 0 }),
      // Guards around the tail lamps.
      block(WARN, [0.14, 0.24, 0.06], [s * 1.0, 1.62, 2.78], { cut: 0.02 }), block(WARN, [0.14, 0.24, 0.06], [s * 1.0, 1.3, 2.78], { cut: 0.02 }), ...[1.8, 1.46, 1.14].map((y) => bar(CHROME, [s * 0.86, y, 2.86], [s * 1.14, y, 2.86], 0.045)), bar(CHROME, [s * 1.14, 1.8, 2.86], [s * 1.14, 1.14, 2.86], 0.045), bar(CHROME, [s * 0.86, 1.8, 2.86], [s * 0.86, 1.14, 2.86], 0.045),
    ]),
    // The back: a lime light, the yellow hatch with three rounds on it, a coil of hose, bottles and a can.
    block(BLACK, [1.86, 1.16, 0.08], [0, 1.94, 2.75], { cut: 0.08 }), block(LIME, [0.86, 0.1, 0.05], [0, 2.38, 2.8], { cut: 0 }), block(CHROME, [0.94, 0.7, 0.05], [0, 1.9, 2.79], { cut: 0.05 }), block(LABEL, [0.84, 0.6, 0.05], [0, 1.9, 2.82], { cut: 0.04 }), ...[-0.13, 0, 0.13].flatMap((x) => [block(BLACK, [0.07, 0.24, 0.02], [x, 1.86, 2.85], { cut: 0 }), tube(BLACK, 0.035, 0.1, [x, 2.02, 2.846], 'y', 0.008, 6)]), block(BLACK, [0.84, 0.03, 0.02], [0, 1.68, 2.85], { cut: 0 }),
    tube(DARK, 0.2, 0.12, [-0.68, 1.74, 2.82], 'x', 0.2, 14), tube(IRON, 0.13, 0.2, [-0.68, 1.74, 2.82], 'x', 0.13, 10), block(IRON, [0.24, 0.22, 0.06], [-0.68, 2.14, 2.8], { cut: 0.03 }), block(LAMP, [0.2, 0.06, 0.05], [-0.72, 2.4, 2.79], { cut: 0 }), ...[0.6, 0.78].map((x) => tube(BLACK, 0.075, 0.4, [x, 2.18, 2.83], 'y', 0.06, 9)), ...[0.6, 0.78].map((x) => tube(BONE, 0.077, 0.04, [x, 2.22, 2.83], 'y', 0.077, 9)), block(RED, [0.34, 0.38, 0.14], [0.69, 1.72, 2.84], { cut: 0.05 }), bar(BONE, [0.58, 1.62, 2.92], [0.8, 1.82, 2.92], 0.035), bar(BONE, [0.8, 1.62, 2.92], [0.58, 1.82, 2.92], 0.035),
    ...[-0.24, -0.08, 0.08, 0.24].map((x) => block(LAMP, [0.11, 0.09, 0.05], [x, 1.06, 2.83], { cut: 0 })), block(DARK, [0.8, 0.18, 0.08], [0, 1.06, 2.79], { cut: 0.03 }), bar(CHROME, [-0.86, 1.2, 2.88], [0.86, 1.2, 2.88], 0.055),
    // More lamps than anyone needs, in front.
    ...[-0.36, -0.12, 0.12, 0.36].map((x) => tube(LAMP, 0.1, 0.06, [x, 1.4, -3.02], 'z', 0.1, 10)), bar(CHROME, [-0.95, 1.6, -3.02], [0.95, 1.6, -3.02], 0.06), ...[-0.5, -0.17, 0.17, 0.5].map((x) => block(LAMP, [0.2, 0.07, 0.05], [x, 2.55, -0.82], { cut: 0 })),
  ]),
  mount: { at: [0, 2.66, 1.05], end: [0, 0.86, -1.15], arm: 0, kick: 0.05, model: join([
    tube(DARK, 0.2, 0.1, [0, 0.03, 0], 'y', 0.16, 12), bar(IRON, [0, 0.05, 0], [0.02, 0.45, 0.2], 0.13), bar(IRON, [0.02, 0.45, 0.2], [0, 0.82, 0], 0.12), tube(STEEL, 0.1, 0.18, [0.02, 0.45, 0.2], 'x', 0.1, 10), block(BLACK, [0.16, 0.24, 0.8], [0, 0.86, 0.02], { cut: 0.04 }), block(GOLD, [0.17, 0.05, 0.3], [0, 0.95, 0.1], { cut: 0 }), block(DARK, [0.1, 0.34, 0.16], [0, 0.68, -0.06], { cut: 0.02, turn: [0.2, 0, 0] }), block(IRON, [0.1, 0.1, 0.32], [0, 1.03, -0.05], { cut: 0.02 }), tube(GLASS, 0.04, 0.02, [0, 1.03, -0.22], 'z', 0.04, 8), tube(IRON, 0.045, 0.65, [0, 0.86, -0.7], 'z', 0.04, 8), tube(BLACK, 0.065, 0.16, [0, 0.86, -1.05], 'z', 0.065, 8),
  ]) },
});

/** The Incinerator FRV: low and plated, a frame of pale tubes, a ring to stand in, spikes in front, and a flamethrower above it all. */
const incinerator = (): Car => ({
  body: join([
    ...chassis(GUNMETAL), block(GUNMETAL, [1.86, 0.12, 1.4], [0, 2.44, -0.12], { cut: 0.04, front: [0.9, 1] }), ...[-0.5, 0, 0.5].map((x) => block(IRON, [0.4, 0.05, 1.1], [x, 2.52, -0.1], { cut: 0.02 })),
    // The deck slopes down to the back, with the ring in it.
    block(GUNMETAL, [1.9, 0.62, 2.3], [0, 2.06, 1.62], { cut: 0.1, top: [0.84, 0.86] }), plate(BLACK, [-0.8, 2.37, 2.45], [0.8, 2.37, 2.45], [0.92, 1.9, 2.82], [-0.92, 1.9, 2.82]), tube(CHROME, 0.8, 0.1, [0, 2.47, 1.1], 'y', 0.76, 22), tube(DARK, 0.66, 0.12, [0, 2.475, 1.1], 'y', 0.62, 20), tube(PIT, 0.54, 0.13, [0, 2.48, 1.1], 'y', 0.52, 18), ...[0, 1, 2, 3, 4, 5].map((i) => bar(CHROME, [Math.cos(i * 1.047) * 0.2, 2.545, 1.1 + Math.sin(i * 1.047) * 0.2], [Math.cos(i * 1.047) * 0.68, 2.535, 1.1 + Math.sin(i * 1.047) * 0.68], 0.05)),
    ...both((s) => [
      bar(CHROME, [s * 0.86, 2.56, 0.3], [s * 0.84, 2.5, 2.3], 0.08), bar(CHROME, [s * 0.84, 2.5, 2.3], [s * 0.96, 1.92, 2.86], 0.08), bar(CHROME, [s * 0.96, 1.92, 2.86], [s * 0.96, 1.2, 2.9], 0.08), bar(CHROME, [s * 0.86, 2.56, 0.3], [s * 0.8, 2.56, -0.75], 0.07),
      // Plates bolted over the doors and the wheels.
      block(IRON, [0.1, 0.62, 1.92], [s * 1.2, 1.3, 0.06], { cut: 0.05, turn: [0, 0, s * 0.12] }), ...[-0.72, 0.06, 0.84].map((z) => block(DARK, [0.05, 0.5, 0.05], [s * 1.26, 1.3, z], { cut: 0, turn: [0, 0, s * 0.12] })), ...[WHEEL.front, WHEEL.back].flatMap((z) => [-0.78, 0, 0.78].map((a) => block(IRON, [0.52, 0.08, 0.76], [s * 1.26, WHEEL.r + 0.98 * Math.cos(a), z + 0.98 * Math.sin(a)], { cut: 0.03, turn: [a, 0, 0] }))), block(GOLD, [0.08, 0.04, 0.4], [s * 1.38, 1.765, WHEEL.front], { cut: 0 }),
      block(WARN, [0.14, 0.3, 0.06], [s * 0.76, 1.56, 2.84], { cut: 0.02 }), block(LAMP, [0.06, 0.2, 0.05], [s * 0.5, 2.1, 2.7], { cut: 0 }),
      // Fuel, on either side of the ring.
      tube(RED, 0.17, 0.9, [s * 0.62, 2.5, 2.02], 'z', 0.17, 14), tube(STEEL, 0.18, 0.06, [s * 0.62, 2.5, 1.8], 'z', 0.18, 14), tube(STEEL, 0.18, 0.06, [s * 0.62, 2.5, 2.26], 'z', 0.18, 14), tube(STEEL, 0.07, 0.12, [s * 0.62, 2.5, 2.52], 'z', 0.05, 8),
    ]),
    block(BLACK, [1.5, 0.5, 0.08], [0, 1.6, 2.8], { cut: 0.06 }), ...[0, 1, 2].map((i) => block(PIT, [0.7, 0.07, 0.04], [0, 1.48 + i * 0.13, 2.85], { cut: 0 })), ...[-0.24, -0.08, 0.08, 0.24].map((x) => block(LAMP, [0.11, 0.08, 0.05], [x, 1.12, 2.84], { cut: 0 })), block(DARK, [0.8, 0.18, 0.08], [0, 1.12, 2.8], { cut: 0.03 }), bar(CHROME, [-0.96, 1.2, 2.9], [0.96, 1.2, 2.9], 0.07),
    // The grille it rams with.
    ...[0.78, 1.12, 1.46].map((y) => bar(IRON, [-1.12, y, -3.3], [1.12, y, -3.3], 0.13)), ...[-1.05, -0.35, 0.35, 1.05].map((x) => bar(IRON, [x, 0.6, -3.26], [x, 1.62, -3.2], 0.12)), ...[-0.9, -0.54, -0.18, 0.18, 0.54, 0.9].flatMap((x) => [0.78, 1.46].map((y) => tube(CHROME, 0.09, 0.55, [x, y, -3.6], 'z', 0.006, 8))), ...[-0.72, 0, 0.72].map((x) => tube(CHROME, 0.09, 0.62, [x, 1.12, -3.63], 'z', 0.006, 8)), bar(DARK, [-0.8, 0.9, -2.8], [-0.8, 0.9, -3.3], 0.12), bar(DARK, [0.8, 0.9, -2.8], [0.8, 0.9, -3.3], 0.12),
  ]),
  mount: { at: [0, 2.52, 0.62], end: [0, 0.66, -1.95], arm: 0, kick: 0, model: join([
    tube(DARK, 0.26, 0.1, [0, 0.03, 0], 'y', 0.22, 14), bar(STEEL, [0, 0, 0], [0, 0.5, 0], 0.16), block(DARK, [0.4, 0.3, 1.05], [0, 0.66, 0.02], { cut: 0.07 }), block(IRON, [0.3, 0.14, 0.7], [0, 0.86, -0.05], { cut: 0.04 }), tube(IRON, 0.12, 1.1, [0, 0.66, -0.95], 'z', 0.1, 12), tube(STEEL, 0.15, 0.5, [0, 0.66, -0.75], 'z', 0.15, 12), ...[0, 1, 2, 3].map((i) => tube(PIT, 0.155, 0.04, [0, 0.66, -0.58 - i * 0.11], 'z', 0.155, 12)), tube(STEEL, 0.13, 0.32, [0, 0.66, -1.62], 'z', 0.24, 14), tube(PIT, 0.19, 0.02, [0, 0.66, -1.79], 'z', 0.19, 12), bar(STEEL, [0.14, 0.5, -0.3], [0.05, 0.42, -1.65], 0.05), tube(FIRE, 0.05, 0.12, [0.05, 0.42, -1.7], 'z', 0.02, 7),
    ...both((s) => [tube(RED, 0.12, 0.62, [s * 0.32, 0.6, 0.12], 'z', 0.12, 12), tube(STEEL, 0.125, 0.05, [s * 0.32, 0.6, 0.0], 'z', 0.125, 12), bar(DARK, [s * 0.16, 0.6, 0.55], [s * 0.18, 0.76, 0.85], 0.06)]), bar(BLUE, [0.32, 0.6, -0.2], [0.12, 0.62, -0.5], 0.05),
  ]) },
});

const WALKERS = { mech: patriot, emancipator, lumberer, breakthrough }, CARS = { frv: gunner, supplyfrv: supply, incinerator };
export const walker = (kind: VehicleKind): Walker | null => (kind in WALKERS ? WALKERS[kind as keyof typeof WALKERS]() : null);
export const car = (kind: VehicleKind): Car | null => (kind in CARS ? CARS[kind as keyof typeof CARS]() : null);
