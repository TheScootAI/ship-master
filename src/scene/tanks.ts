import * as T from 'three/webgpu';
import { AMBER, DARK, GLASS, LAMP, LIMB, PIT, STEEL, TAIL, TIRE, bar, block, both, flat, join, plate, tube, type P3, type Skin } from './pelican';
import type { Mount } from './vehicles';

/**
 * The two tank destroyers: one hull with no turret, and two ways to fill the slot in it. Shaped after
 * pictures of the ones in the game, nose to -z, in meters, and standing on the ground at 0.
 */
const TRIM: Skin = [0.56, 0.39, 0.02, 0.35], BROWN: Skin = [0.088, 0.077, 0.069, 0.45], BROWNER: Skin = [0.12, 0.106, 0.095, 0.4], BLUISH: Skin = [0.07, 0.081, 0.097, 0.5], BLUER: Skin = [0.105, 0.118, 0.136, 0.45];
const BLACK: Skin = [0.03, 0.03, 0.032, 0.4], SEAM: Skin = [0.02, 0.02, 0.021, 0.1], IRON: Skin = [0.082, 0.08, 0.078, 0.55];

/** Half the width and half the length of one, for whoever is under it. */
export const TANK = { wide: 2.15, long: 4.3 };
/** Where each of the two gets in, as seen from above: the driver in front, and whoever shoots at the back. */
export const HATCH: { driver: P3; gunner: P3 } = { driver: [1.05, 2.15, -1.5], gunner: [-0.6, 3.1, 2.7] };

/** Everything that rolls, from the side: how far along, how high, and how big. The last two carry the track up at each end. */
const ROLLERS: [z: number, y: number, r: number][] = [...[2.55, 1.5, 0.44, -0.62, -1.68, -2.74].map((z): [number, number, number] => [z, 0.52, 0.46]), [3.42, 1.16, 0.36], [-3.72, 1.22, 0.3]];
const TRACK = { out: 1.63, wide: 0.62, shoe: 0.215 };

/** One piece cut out from the side, as distance along and height, between two distances from the middle. Above `from` its outside leans in. */
function slab(skin: Skin, x0: number, x1: number, points: [z: number, y: number][], lean = 0, from = 0, bevel = 0.05): T.BufferGeometry {
  const s = new T.Shape(points.map(([z, y]) => new T.Vector2(z, y))), deep = Math.abs(x1 - x0) - 2 * bevel, middle = (x0 + x1) / 2, out = Math.sign(middle);
  const g = new T.ExtrudeGeometry(s, { depth: deep, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 }).translate(0, 0, -deep / 2).rotateY(-Math.PI / 2).translate(middle, 0, 0), p = g.attributes.position;
  if (lean) for (let i = 0; i < p.count; i++) if ((p.getX(i) - middle) * out > 0) p.setX(i, p.getX(i) - out * Math.max(0, p.getY(i) - from) * lean);
  return flat(g, skin);
}
/** A handle: a rail on two feet. */
const rail = (from: P3, to: P3, up: P3, skin = TRIM) => {
  const lift = (p: P3): P3 => [p[0] + up[0], p[1] + up[1], p[2] + up[2]];
  return [bar(skin, lift(from), lift(to), 0.075), bar(skin, from, lift(from), 0.07), bar(skin, to, lift(to), 0.07)];
};
/** The warning triangle, on a plate that faces `turn` away from straight up. */
const warning = ([x, y, z]: P3, r: number, turn: P3) => {
  const three = (k: number, skin: Skin, up: number) => flat(new T.CylinderGeometry(k, k, 0.02, 3).rotateY(Math.PI).applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(...turn)), new T.Vector3(1, 1, 1))).translate(...(new T.Vector3(0, up, 0).applyEuler(new T.Euler(...turn)).toArray() as P3)), skin);
  return [three(r, TRIM, 0), three(r * 0.72, BLACK, 0.008), three(r * 0.56, TRIM, 0.016), three(r * 0.26, BLACK, 0.024)];
};
/** Slits in the deck to cool what is under it. */
const louvers = (x: number, y: number, z: number, wide: number, n: number) => [block(IRON, [wide + 0.12, 0.05, n * 0.13 + 0.1], [x, y, z], { cut: 0.02 }), ...Array.from({ length: n }, (_, i) => block(PIT, [wide, 0.03, 0.06], [x, y + 0.025, z + (i - (n - 1) / 2) * 0.13], { cut: 0 }))];
const bolts = (skin: Skin, list: P3[]) => list.map((p) => tube(skin, 0.045, 0.03, p, 'y', 0.045, 7));

/** The hull they share. `k` is its paint and `p` its panels. */
const hulk = (k: Skin, p: Skin) => [
  // The middle: a long flat wedge, a little lower than the track units on either side.
  slab(k, -1.16, 1.16, [[-4.16, 1.46], [-4.1, 1.62], [-2.5, 2.05], [4.16, 2.08], [4.2, 1.2], [3.7, 0.62], [-3.2, 0.62], [-4.0, 1.2]]),
  ...[-0.52, 0.52].map((x) => block(SEAM, [0.025, 0.02, 1.66], [x, 1.843, -3.3], { cut: 0, turn: [-0.262, 0, 0] })), block(SEAM, [2.3, 0.02, 0.03], [0, 2.055, -2.44], { cut: 0 }), block(SEAM, [2.3, 0.02, 0.03], [0, 2.062, -1.0], { cut: 0 }),
  ...warning([-0.02, 1.86, -3.2], 0.27, [-0.262, 0, 0]), block(BLACK, [0.42, 0.03, 0.12], [0.1, 2.0, -2.72], { cut: 0.01, turn: [-0.262, 0, 0] }),
  // The nose: lamps on the lip, and a dark mouth under it.
  block(p, [2.2, 0.13, 0.1], [0, 1.54, -4.2], { cut: 0.03 }), block(TRIM, [1.2, 0.045, 0.06], [0, 1.625, -4.18], { cut: 0 }), block(PIT, [2.1, 0.3, 0.08], [0, 1.28, -4.08], { cut: 0.03, turn: [0.3, 0, 0] }), ...[-0.55, 0, 0.55].map((x) => block(IRON, [0.44, 0.06, 0.06], [x, 1.26, -4.13], { cut: 0 })),
  ...both((s) => [
    block(DARK, [0.4, 0.2, 0.1], [s * 0.86, 1.49, -4.24], { cut: 0.03 }), block(LAMP, [0.3, 0.12, 0.06], [s * 0.86, 1.49, -4.29], { cut: 0.02 }), bar(DARK, [s * 0.5, 0.9, -3.7], [s * 0.5, 0.9, -4.05], 0.1),
    // The track units: they rise higher than the middle, slope down in front, and hang over the tracks.
    slab(k, s * 1.12, s * 2.15, [[-4.3, 1.5], [-4.2, 1.72], [-3.15, 2.1], [-2.9, 2.16], [3.95, 2.16], [4.3, 1.98], [4.3, 1.5], [3.95, 1.2], [-3.75, 1.2], [-4.25, 1.34]], 0.1, 1.75),
    ...bolts(IRON, [[s * 1.3, 1.86, -3.85], [s * 1.92, 1.86, -3.85], [s * 1.3, 2.09, -3.2], [s * 1.92, 2.09, -3.2]]), block(SEAM, [1.0, 0.02, 0.03], [s * 1.62, 2.163, -2.85], { cut: 0 }), block(SEAM, [1.0, 0.02, 0.03], [s * 1.62, 2.163, -0.9], { cut: 0 }),
    ...[-3.05, -1.9, -0.75, 0.4, 1.55, 2.7].map((z) => block(SEAM, [0.02, 0.74, 0.035], [s * 2.142, 1.62, z], { cut: 0, turn: [0, 0, s * 0.03] })), ...[-2.4, -0.2, 2.1].map((z) => block(p, [0.03, 0.05, 0.42], [s * 2.15, 1.98, z], { cut: 0 })),
    ...rail([s * 2.03, 2.14, -2.75], [s * 2.03, 2.14, -1.75], [0, 0.09, 0]), ...rail([s * 2.03, 2.14, -1.3], [s * 2.03, 2.14, -0.7], [0, 0.09, 0]),
    // Skirts, with the yellow line along their top.
    slab(p, s * 1.98, s * 2.1, [[-3.5, 1.2], [2.95, 1.2], [2.55, 0.68], [-3.0, 0.68]], 0, 0, 0.02), block(TRIM, [0.05, 0.06, 6.3], [s * 2.12, 1.19, -0.28], { cut: 0 }), ...[-1.9, -0.7, 0.5, 1.7].map((z) => block(SEAM, [0.02, 0.44, 0.03], [s * 2.105, 0.93, z], { cut: 0 })),
    block(PIT, [0.1, 0.85, 7], [s * 1.2, 0.85, -0.2], { cut: 0 }), ...[2, 1, -0.1, -1.15, -2.2].map((z) => bar(DARK, [s * 1.15, 0.8, z], [s * 1.5, 0.5, z + 0.5], 0.13)),
    // The back of the track units: lamps, a mesh and a tow hook.
    block(TAIL, [0.26, 0.09, 0.05], [s * 1.78, 1.82, 4.31], { cut: 0.01 }), block(DARK, [0.42, 0.2, 0.05], [s * 1.72, 1.82, 4.29], { cut: 0.03 }), ...[0, 1, 2].map((i) => block(PIT, [0.5, 0.05, 0.03], [s * 1.7, 1.5 + i * 0.085, 4.31], { cut: 0 })), bar(STEEL, [s * 1.3, 1.36, 4.2], [s * 1.3, 1.28, 4.42], 0.08),
  ]),
  // The deck: the driver's hatch on the right, and grilles.
  block(p, [0.86, 0.07, 0.9], [1.05, 2.17, -1.62], { cut: 0.03 }), block(k, [0.66, 0.05, 0.66], [1.05, 2.22, -1.62], { cut: 0.02 }), ...rail([0.86, 2.24, -1.4], [1.24, 2.24, -1.4], [0, 0.07, 0], STEEL), block(GLASS, [0.5, 0.09, 0.08], [1.05, 2.22, -2.12], { cut: 0.02 }), ...louvers(-1.05, 2.14, -1.75, 0.56, 6), ...louvers(-1.05, 2.14, -0.75, 0.56, 3), ...louvers(1.6, 2.17, -0.6, 0.5, 3),
];
/** The high part at the back: a cheek on either side of the slot that the gun lies in, closed behind it. */
const casemate = (k: Skin, p: Skin) => [
  ...both((s) => [
    slab(k, s * 0.58, s * 2.02, [[-0.62, 2.12], [-0.6, 2.42], [0.95, 3.08], [3.9, 3.08], [4.12, 2.12]], 0.24, 2.4), slab(p, s * 0.5, s * 0.72, [[-0.35, 2.12], [-0.3, 2.5], [1.0, 3.04], [2.2, 3.04], [2.2, 2.12]], 0, 0, 0.02),
    block(p, [0.9, 0.03, 1.24], [s * 1.28, 2.79, 0.17], { cut: 0.01, turn: [-0.4, 0, 0] }), ...bolts(IRON, [[s * 1.0, 2.6, -0.32], [s * 1.66, 2.6, -0.32]]), block(BLACK, [0.7, 0.16, 0.05], [s * 1.3, 2.3, -0.63], { cut: 0.03 }), block(AMBER, [0.2, 0.05, 0.05], [s * 1.3, 2.31, -0.66], { cut: 0 }),
    // Boxes, a dark window and handles along the side.
    ...[0.95, 1.5].map((z) => block(BLACK, [0.16, 0.4, 0.46], [s * 1.97, 2.62, z], { cut: 0.04, turn: [0, 0, s * 0.23] })), block(p, [0.14, 0.5, 1.5], [s * 1.98, 2.52, 2.75], { cut: 0.05, turn: [0, 0, s * 0.23] }), ...rail([s * 2.0, 2.78, 2.2], [s * 2.0, 2.78, 3.3], [s * 0.1, 0.02, 0]), ...rail([s * 2.1, 2.42, 2.2], [s * 2.1, 2.42, 3.3], [s * 0.09, 0.02, 0]),
    // The roof: a hatch for a passenger, a long handle on the edge.
    block(p, [0.86, 0.06, 0.96], [s * 1.2, 3.1, 1.85], { cut: 0.03 }), block(k, [0.66, 0.05, 0.4], [s * 1.2, 3.14, 2.04], { cut: 0.02 }), ...rail([s * 0.96, 3.13, 1.58], [s * 1.44, 3.13, 1.58], [0, 0.05, 0]), ...rail([s * 1.76, 3.06, 1.2], [s * 1.76, 3.06, 3.5], [0, 0.09, 0]), block(DARK, [0.62, 0.12, 0.5], [s * 1.2, 3.12, 3.25], { cut: 0.03 }), ...[0, 1, 2].map((i) => block(PIT, [0.5, 0.02, 0.05], [s * 1.2, 3.185, 3.12 + i * 0.13], { cut: 0 })),
  ]),
  slab(k, -0.62, 0.62, [[2.0, 2.12], [1.6, 3.08], [3.9, 3.08], [4.12, 2.12]]), block(PIT, [1.05, 0.7, 0.1], [0, 2.56, 1.82], { cut: 0 }), block(PIT, [1.0, 0.04, 2.3], [0, 2.1, 0.7], { cut: 0 }),
  // The gunner's sight in the middle, and the door behind it.
  block(p, [1.0, 0.09, 1.1], [0, 3.11, 2.2], { cut: 0.03, front: [0.8, 1] }), block(BLACK, [0.7, 0.2, 0.3], [0, 3.2, 2.0], { cut: 0.06 }), block(GLASS, [0.52, 0.11, 0.04], [0, 3.21, 1.84], { cut: 0.02 }), block(k, [0.96, 0.8, 0.08], [0, 2.52, 4.06], { cut: 0.08, turn: [-0.22, 0, 0] }), block(DARK, [0.7, 0.62, 0.06], [0, 2.5, 4.12], { cut: 0.06, turn: [-0.22, 0, 0] }), ...rail([-0.4, 3.1, 3.72], [0.4, 3.1, 3.72], [0, 0.07, 0]), ...warning([0, 2.56, 4.15], 0.19, [1.35, 0, 0]),
  block(DARK, [1.7, 0.5, 0.1], [0, 1.62, 4.2], { cut: 0.06 }), ...[-0.6, -0.2, 0.2, 0.6].map((x) => block(PIT, [0.3, 0.3, 0.05], [x, 1.64, 4.25], { cut: 0.03 })), bar(LIMB, [-1.0, 1.24, 4.32], [1.0, 1.24, 4.32], 0.1), block(TRIM, [0.42, 0.1, 0.04], [0, 1.98, 4.23], { cut: 0.02 }),
];
/** Two thin masts, leaning back. */
const masts = both((s) => [tube(DARK, 0.07, 0.12, [s * 1.5, 3.14, 3.66], 'y', 0.05, 8), bar(BLACK, [s * 1.5, 3.16, 3.66], [s * 1.56, 4.5, 3.95], 0.032)]);

/** A tank: its body, its guns, and how it steers them. Those with `turns` follow the one slot that both crews aim through. */
export interface Tank { body: T.BufferGeometry; mounts: Mount[] }
/** The Bastion: one long gun with an ugly square muzzle, and a machine gun beside it. */
const bastion = (): Tank => ({
  body: join([...hulk(BROWN, BROWNER), ...casemate(BROWN, BROWNER), ...masts]),
  mounts: [
    { at: [0, 2.68, 1.1], end: [0, 0, -5.4], arm: 0, kick: 0.95, turns: true, model: join([
      block(BLACK, [0.86, 0.6, 0.9], [0, 0, 0], { cut: 0.14, front: [0.86, 0.86] }), block(BROWNER, [0.6, 0.46, 1.5], [0, 0, -1.0], { cut: 0.14, front: [0.8, 0.8] }), tube(IRON, 0.2, 1.1, [0, 0, -2.1], 'z', 0.185, 10), tube(TRIM, 0.205, 0.07, [0, 0, -2.0], 'z', 0.205, 10), tube(BROWNER, 0.165, 2.1, [0, 0, -3.6], 'z', 0.15, 10), tube(IRON, 0.185, 0.14, [0, 0, -3.1], 'z', 0.185, 10),
      // The muzzle: a block with six flat sides and slits to let the blast out sideways.
      block(IRON, [0.66, 0.44, 0.86], [0, 0, -4.92], { cut: 0.15 }), block(BLACK, [0.7, 0.13, 0.2], [0, 0, -4.78], { cut: 0 }), block(BLACK, [0.7, 0.13, 0.2], [0, 0, -5.08], { cut: 0 }), tube(STEEL, 0.17, 0.05, [0, 0, -5.36], 'z', 0.17, 14), tube(PIT, 0.115, 0.03, [0, 0, -5.38], 'z', 0.115, 14),
    ]) },
    { at: [0.42, 2.74, 0.9], end: [0, 0, -1.95], arm: 1, kick: 0.05, turns: true, model: join([block(BLACK, [0.2, 0.24, 0.9], [0, 0, -0.2], { cut: 0.04 }), tube(IRON, 0.065, 0.8, [0, 0, -1], 'z', 0.06, 9), ...[0, 1, 2, 3].map((i) => tube(PIT, 0.068, 0.04, [0, 0, -0.76 - i * 0.14], 'z', 0.068, 9)), tube(STEEL, 0.035, 0.6, [0, 0, -1.6], 'z', 0.035, 7), tube(BLACK, 0.055, 0.14, [0, 0, -1.88], 'z', 0.055, 8)]) },
  ],
});

/** Holes of one launcher, seen from above: two rows of five. */
const HOLES: P3[] = [-0.17, 0.17].flatMap((z) => [-0.58, -0.29, 0, 0.29, 0.58].map((x): P3 => [x, 0.62, z]));
/** The Maelstrom: two spinning guns side by side, and twenty missiles that leave straight up out of boxes at the back. */
const maelstrom = (): Tank => {
  const petals = (z: number, r: number, long: number, skin: Skin) => [0, 1, 2].map((i) => tube(skin, r, long, [Math.sin(i * 2.094) * 0.125, Math.cos(i * 2.094) * 0.125, z], 'z', r, 9));
  const gun = join([
    tube(BLACK, 0.27, 0.8, [0, 0, 0.1], 'z', 0.25, 12), tube(BLUER, 0.285, 0.2, [0, 0, -0.1], 'z', 0.285, 12), ...petals(-1.85, 0.078, 3.2, STEEL), ...[-0.9, -1.75, -2.6].flatMap((z) => petals(z, 0.125, 0.1, IRON)), tube(DARK, 0.08, 2.9, [0, 0, -1.75], 'z', 0.08, 8),
    ...petals(-3.32, 0.12, 0.26, IRON), ...petals(-3.24, 0.126, 0.07, TRIM), ...petals(-3.47, 0.06, 0.03, PIT),
  ]);
  return {
    body: join([
      ...hulk(BLUISH, BLUER), ...casemate(BLUISH, BLUER),
      ...both((s) => [
        // Smoke tubes at the corners of the roof, and the arms that carry the missiles.
        ...[1.05, 3.55].flatMap((z) => [block(BLACK, [0.46, 0.26, 0.34], [s * 1.86, 3.14, z], { cut: 0.05, turn: [0, 0, s * 0.35] }), ...[-0.13, 0, 0.13].map((x) => tube(PIT, 0.05, 0.03, [s * 1.86 + x, 3.16 - s * x * 0.35, z - 0.175], 'z', 0.05, 8))]),
        bar(IRON, [s * 1.0, 2.6, 3.9], [s * 1.0, 2.6, 4.5], 0.2), bar(IRON, [s * 1.6, 2.6, 3.9], [s * 1.6, 2.6, 4.5], 0.2),
      ]),
    ]),
    mounts: [
      ...[0.31, -0.31].map((x): Mount => ({ at: [x, 2.76, 1.15], end: [0, 0, -3.5], arm: 0, kick: 0.05, spins: 'steady', turns: true, model: gun })),
      ...[1.33, -1.33].map((x): Mount => ({ at: [x, 2.62, 4.72], end: HOLES[2], ends: HOLES, arm: 1, kick: 0, model: join([
        block(BLUISH, [1.56, 1.2, 0.78], [0, 0, 0], { cut: 0.08 }), block(BLUER, [1.5, 0.05, 0.72], [0, 0.6, 0], { cut: 0.02 }), ...HOLES.flatMap(([hx, hy, hz]) => [tube(TRIM, 0.13, 0.03, [hx, hy, hz], 'y', 0.13, 14), tube(PIT, 0.105, 0.04, [hx, hy, hz], 'y', 0.105, 14)]),
        block(BLUER, [1.1, 0.86, 0.04], [0, -0.05, 0.39], { cut: 0.05 }), ...[-0.44, 0.44].flatMap((hx) => [0, 1, 2, 3].map((i) => block(TRIM, [0.12, 0.045, 0.02], [hx, 0.16 + i * 0.075, 0.415], { cut: 0, turn: [0, 0, 0.6] }))), ...[-0.32, 0.32].flatMap((hx) => [block(LIMB, [0.05, 0.16, 0.02], [hx, -0.3, 0.415], { cut: 0 }), plate(LIMB, [hx - 0.08, -0.22, 0.42], [hx + 0.08, -0.22, 0.42], [hx, -0.1, 0.42])]), ...rail([-0.56, -0.5, 0.39], [0.56, -0.5, 0.39], [0, 0, 0.1]),
      ]) })),
    ],
  };
};
/** One of its missiles, as it flies: along z, the nose first. */
export const missile = () => join([tube(BLUER, 0.1, 0.8, [0, 0, 0], 'z', 0.1, 9), tube(TRIM, 0.103, 0.09, [0, 0, 0.26], 'z', 0.103, 9), tube(BLACK, 0.02, 0.3, [0, 0, 0.55], 'z', 0.1, 9), ...[0, 1, 2, 3].map((i) => block(IRON, [0.4, 0.02, 0.2], [0, 0, -0.32], { cut: 0, turn: [0, 0, i * 0.785] }))]);
const TANKS = { bastion, maelstrom };
export const tank = (kind: string): Tank | null => (kind in TANKS ? TANKS[kind as keyof typeof TANKS]() : null);

/** The parts of the tracks that move: shoes in a ring around the wheels on each side, and the wheels. They only turn if you tell them how far it rolled. */
export class Tracks {
  readonly shoes: T.InstancedMesh;
  readonly wheels: T.InstancedMesh;
  private readonly path: { z: number; y: number; at: number }[] = [];
  private readonly long: number;
  private readonly count: number;
  private rolled = Infinity;

  constructor(paint: T.Material) {
    // The track is the tightest ring around all the wheels, seen from the side.
    const dots = ROLLERS.flatMap(([z, y, r]) => Array.from({ length: 28 }, (_, i) => ({ z: z + (r + 0.04) * Math.cos(i * 0.2244), y: y + (r + 0.04) * Math.sin(i * 0.2244) }))).sort((a, b) => a.z - b.z || a.y - b.y);
    const half = (list: typeof dots) => { const out: typeof dots = []; for (const p of list) { while (out.length > 1 && (out.at(-1)!.z - out.at(-2)!.z) * (p.y - out.at(-2)!.y) - (out.at(-1)!.y - out.at(-2)!.y) * (p.z - out.at(-2)!.z) <= 0) out.pop(); out.push(p); } return out.slice(0, -1); };
    const ring = [...half(dots), ...half([...dots].reverse())];
    let at = 0;
    for (const [i, p] of [...ring, ring[0]].entries()) { if (i) at += Math.hypot(p.z - ring[i - 1].z, p.y - ring[i - 1].y); this.path.push({ ...p, at }); }
    this.long = at;
    this.count = Math.round(at / TRACK.shoe);
    const shoe = join([block(IRON, [TRACK.wide, 0.05, TRACK.shoe * 0.86], [0, 0, 0], { cut: 0.015 }), block(TIRE, [TRACK.wide * 0.42, 0.05, TRACK.shoe * 0.6], [TRACK.wide * 0.25, -0.04, 0], { cut: 0.01 }), block(TIRE, [TRACK.wide * 0.42, 0.05, TRACK.shoe * 0.6], [-TRACK.wide * 0.25, -0.04, 0], { cut: 0.01 })]);
    const wheel = join([...both((s) => [tube(TIRE, 1, 0.24, [s * 0.18, 0, 0], 'x', 1, 22), tube(IRON, 0.8, 0.26, [s * 0.18, 0, 0], 'x', 0.8, 18), tube(DARK, 0.5, 0.02, [s * 0.315, 0, 0], 'x', 0.42, 14), tube(STEEL, 0.24, 0.08, [s * 0.32, 0, 0], 'x', 0.2, 10), ...[0, 1, 2, 3, 4, 5].map((i) => tube(STEEL, 0.06, 0.05, [s * 0.32, Math.sin(i * 1.047) * 0.64, Math.cos(i * 1.047) * 0.64], 'x', 0.06, 6))]), tube(DARK, 0.3, 0.3, [0, 0, 0], 'x', 0.3, 8)]);
    this.shoes = new T.InstancedMesh(shoe, paint, this.count * 2);
    this.wheels = new T.InstancedMesh(wheel, paint, ROLLERS.length * 2);
    this.roll(0);
  }

  /** `far` is how many meters it has driven. The shoes on the ground stay where they are while the hull goes over them. */
  roll(far: number): void {
    if (far === this.rolled) return;
    this.rolled = far;
    const o = new T.Object3D(), { path, long, count } = this;
    for (let i = 0, k = 1; i < count; i++) {
      const at = (((i / count) * long + far) % long + long) % long;
      while (at > path[k].at) k++;
      while (at < path[k - 1].at) k--;
      const a = path[k - 1], b = path[k], f = (at - a.at) / (b.at - a.at || 1);
      o.position.set(0, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f);
      o.rotation.set(-Math.atan2(b.y - a.y, b.z - a.z), 0, 0);
      for (const [n, s] of [1, -1].entries()) { o.position.x = s * TRACK.out; o.updateMatrix(); this.shoes.setMatrixAt(n * count + i, o.matrix); }
    }
    ROLLERS.forEach(([z, y, r], i) => [1, -1].forEach((s, n) => {
      o.position.set(s * TRACK.out, y, z); o.rotation.set(-far / r + i, 0, 0); o.scale.set(1, r, r); o.updateMatrix();
      this.wheels.setMatrixAt(n * ROLLERS.length + i, o.matrix);
    }));
    this.shoes.instanceMatrix.needsUpdate = this.wheels.instanceMatrix.needsUpdate = true;
  }
}
