import * as T from 'three/webgpu';
import { Fn, float, mx_noise_float, smoothstep, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { enamel } from './daylight';

/**
 * The Pelican that brings vehicles, and the vehicles: the Patriot exosuit and the
 * Gunner FRV. Made from cut plates, nose to -z, in meters. Every corner carries a
 * `skin`: its color, and then how glossy it is (0 to 1) or how brightly it glows (over 1).
 */
export type Skin = readonly [r: number, g: number, b: number, a: number];
const HULL: Skin = [0.135, 0.138, 0.142, 0.35], DARK: Skin = [0.05, 0.052, 0.057, 0.3], PIT: Skin = [0.012, 0.013, 0.015, 0], STEEL: Skin = [0.27, 0.27, 0.265, 0.7];
const BLUE: Skin = [0.035, 0.12, 0.33, 0.4], AMBER: Skin = [0.62, 0.37, 0.03, 0.3], GLASS: Skin = [0.02, 0.032, 0.045, 1], PALE: Skin = [0.2, 0.203, 0.205, 0.4], RUST: Skin = [0.2, 0.11, 0.07, 0.15];
const LAMP: Skin = [1, 0.93, 0.75, 6], TAIL: Skin = [1, 0.05, 0.02, 3.5], FIRE: Skin = [1, 0.42, 0.12, 5], TIRE: Skin = [0.028, 0.027, 0.026, 0.05], KHAKI: Skin = [0.17, 0.16, 0.125, 0.25], WARN: Skin = [1, 0.5, 0.05, 4];

type P3 = [number, number, number];
const flat = (g: T.BufferGeometry, skin: Skin): T.BufferGeometry => {
  const f = g.index ? g.toNonIndexed() : g;
  f.deleteAttribute('uv');
  f.computeVertexNormals(); // hard edges, like cut plate
  const n = f.attributes.position.count, s = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) s.set(skin, i * 4);
  f.setAttribute('skin', new T.BufferAttribute(s, 4));
  return f;
};
/** A box with its long edges cut off. `top` and `front` are how much of its size is left at the top and at the nose end. */
function block(skin: Skin, [w, h, d]: P3, [x, y, z]: P3, { top = [1, 1], front = [1, 1], cut = 0.12, turn = [0, 0, 0] }: { top?: [number, number]; front?: [number, number]; cut?: number; turn?: P3 } = {}): T.BufferGeometry {
  const c = Math.min(cut, w * 0.45, h * 0.45), a = w / 2, b = h / 2;
  const s = new T.Shape(([[a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c], [-a + c, -b]] as const).map(([px, py]) => new T.Vector2(px, py)));
  const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const up = p.getY(i) / h + 0.5, fore = 0.5 - p.getZ(i) / d;
    p.setXYZ(i, p.getX(i) * (1 + (top[0] - 1) * up) * (1 + (front[0] - 1) * fore), p.getY(i) * (1 + (front[1] - 1) * fore), p.getZ(i) * (1 + (top[1] - 1) * up));
  }
  return flat(g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(...turn)), new T.Vector3(1, 1, 1))), skin);
}
/** A round thing along x, y or z. */
const tube = (skin: Skin, r: number, long: number, [x, y, z]: P3, along: 'x' | 'y' | 'z' = 'z', r2 = r, sides = 12) => {
  const g = new T.CylinderGeometry(r2, r, long, sides);
  if (along === 'z') g.rotateX(-Math.PI / 2); else if (along === 'x') g.rotateZ(-Math.PI / 2);
  return flat(g.translate(x, y, z), skin);
};
/** A bar from one place to another. */
const bar = (skin: Skin, from: P3, to: P3, thick: number) => {
  const a = new T.Vector3(...from), b = new T.Vector3(...to), g = new T.CylinderGeometry(thick / 2, thick / 2, a.distanceTo(b), 7);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return flat(g, skin);
};
/** A plate with these corners, seen from the outside, in order. Both sides show. */
const plate = (skin: Skin, ...c: P3[]) => {
  const out: number[] = [];
  for (let i = 1; i < c.length - 1; i++) out.push(...c[0], ...c[i], ...c[i + 1]);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(out, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((out.length / 3) * 2), 2));
  return flat(g, skin);
};
/** A hull through six-sided slices: [along, half width at the waist, half width of the roof, floor half width, top, waist, bottom]. */
type Slice = [z: number, waist: number, roof: number, floor: number, top: number, mid: number, low: number];
function hull(skin: Skin, slices: Slice[]): T.BufferGeometry {
  const ring = ([z, w, r, f, top, mid, low]: Slice): P3[] => [[r, top, z], [w, mid, z], [f, low, z], [-f, low, z], [-w, mid, z], [-r, top, z]];
  const parts: T.BufferGeometry[] = [], rings = slices.map(ring);
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < 6; k++) parts.push(plate(skin, rings[i][k], rings[i][(k + 1) % 6], rings[i + 1][(k + 1) % 6], rings[i + 1][k]));
  parts.push(plate(skin, ...[...rings[0]].reverse()), plate(skin, ...rings.at(-1)!));
  // Face every plate away from the middle line, whichever way its corners ran.
  return outward(join(parts), (v) => { const at = slices.reduce((s, q) => (Math.abs(q[0] - v.z) < Math.abs(s[0] - v.z) ? q : s)); return new T.Vector3(0, (at[4] + at[6]) / 2, Math.max(slices[0][0] + 0.4, Math.min(slices.at(-1)![0] - 0.4, v.z))); });
}
function outward(g: T.BufferGeometry, middle: (v: T.Vector3) => T.Vector3): T.BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal, v = new T.Vector3(), m = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    v.fromBufferAttribute(p, i).add(a.fromBufferAttribute(p, i + 1)).add(b.fromBufferAttribute(p, i + 2)).divideScalar(3);
    m.fromBufferAttribute(n, i);
    if (v.clone().sub(middle(v)).dot(m) >= 0) continue;
    a.fromBufferAttribute(p, i + 1); b.fromBufferAttribute(p, i + 2);
    p.setXYZ(i + 1, b.x, b.y, b.z); p.setXYZ(i + 2, a.x, a.y, a.z);
    for (let k = 0; k < 3; k++) n.setXYZ(i + k, -m.x, -m.y, -m.z);
  }
  return g;
}
const join = (parts: T.BufferGeometry[]) => mergeGeometries(parts)!;
const both = (make: (s: 1 | -1) => T.BufferGeometry[]) => [...make(1), ...make(-1)];
/** Hazard stripes on a face that looks along x (`side`) or along z. */
const stripes = (at: P3, w: number, h: number, axis: 'x' | 'z', n = 4) => Array.from({ length: n }, (_, i) => {
  const t = (i + 0.5) / n - 0.5;
  return block(i % 2 ? DARK : AMBER, axis === 'x' ? [0.03, h / n, w] : [w, h / n, 0.03], [at[0], at[1] + t * h, at[2]], { cut: 0 });
});

/** Where the engines turn, and where the cannon hangs. */
export const ENGINE: P3 = [4.75, 1.15, 0.6];
export const CANNON: P3 = [0, -0.62, -6.2];
/** The nozzles, from the middle of an engine. */
export const NOZZLES: P3[] = [[0, -2.75, -0.62], [0, -2.75, 0.62]];

/** The body. The clamps hang from its belly, at 0. */
export function fuselage(): T.BufferGeometry {
  return join([
    // Nose and cockpit: a long wedge, low at the tip.
    hull(HULL, [[-8.4, 0.32, 0.2, 0.2, 0.05, -0.12, -0.36], [-7.2, 0.86, 0.5, 0.55, 0.42, -0.06, -0.55], [-5.2, 1.36, 0.8, 0.95, 1.05, 0.22, -0.62], [-3.4, 1.72, 1, 1.3, 1.95, 0.55, -0.72], [-2.5, 1.8, 1.1, 1.4, 2.05, 0.7, -0.6]]),
    // The back: shallow, so there is room for the cargo under it.
    hull(HULL, [[-2.5, 1.8, 1.15, 1.35, 2.15, 1.05, 0.12], [0.5, 1.9, 1.25, 1.4, 2.25, 1.1, 0.1], [3.4, 1.65, 1, 1.15, 2.05, 1.15, 0.3], [5.2, 0.95, 0.6, 0.65, 1.8, 1.25, 0.72], [8.6, 0.42, 0.3, 0.32, 1.55, 1.32, 1.05]]),
    // Canopy: dark panes between frames.
    ...both((s) => [
      plate(GLASS, [s * 0.06, 0.5, -7.12], [s * 0.47, 0.44, -7.05], [s * 0.76, 1.1, -5.15], [s * 0.06, 1.12, -5.2]), plate(GLASS, [s * 0.06, 1.18, -5.02], [s * 0.78, 1.16, -4.98], [s * 0.96, 1.96, -3.55], [s * 0.06, 2, -3.55]),
      plate(GLASS, [s * 0.62, 0.36, -6.95], [s * 0.93, 0.06, -6.9], [s * 1.31, 0.42, -5.2], [s * 0.89, 1.02, -5.15]), plate(GLASS, [s * 0.92, 1.07, -5], [s * 1.36, 0.45, -5], [s * 1.62, 0.78, -3.75], [s * 1.12, 1.82, -3.6]),
      block(AMBER, [0.05, 0.3, 0.12], [s * 0.98, -0.12, -6.7]), block(BLUE, [0.06, 0.34, 1.5], [s * 1.62, 0.34, -3.6], { turn: [0, s * 0.18, 0] }),
      // Side pods, intakes and a step in the belly.
      block(PALE, [0.55, 0.95, 3.6], [s * 1.85, 0.95, -0.9], { front: [0.7, 0.8] }), block(DARK, [0.5, 0.5, 0.2], [s * 1.35, 2.1, -2.6]), ...[0, 1, 2].map((i) => block(PIT, [0.08, 0.46, 0.5], [s * (1.2 + i * 0.16), 2.12, -2.55], { cut: 0 })),
      block(DARK, [0.4, 0.55, 5.2], [s * 1.2, 0.1, 0.4]), block(STEEL, [0.16, 0.16, 5.4], [s * 0.98, -0.12, 0.4], { cut: 0.03 }), // the rails the clamps run on
      ...stripes([s * 2.14, 0.92, 0.35], 0.5, 0.7, 'x'),
      // Wing: a stub to the engine, with a blue skin on top.
      block(HULL, [3, 0.5, 2.5], [s * 2.9, 1.5, 0.6], { top: [1, 0.86] }), block(BLUE, [2.3, 0.08, 1.8], [s * 2.8, 1.79, 0.6], { cut: 0.02 }), block(AMBER, [0.09, 0.1, 1.82], [s * 3.8, 1.8, 0.6], { cut: 0 }), tube(STEEL, 0.36, 0.9, [s * 4.05, 1.3, 0.6], 'x'),
      block(DARK, [2.2, 0.12, 0.5], [s * 2.9, 1.22, 1.3]),
      // Feet, folded up against the belly.
      bar(DARK, [s * 1, -0.4, -3.6], [s * 1.25, -1.05, -3.1], 0.2), block(RUST, [0.6, 0.14, 1], [s * 1.25, -1.1, -3.1], { cut: 0.05 }), bar(DARK, [s * 0.8, 0.5, 4], [s * 0.95, -0.35, 4.3], 0.2), block(RUST, [0.55, 0.14, 0.95], [s * 0.95, -0.4, 4.3], { cut: 0.05 }),
      // Tail: a cross plane with a tall fin at each end.
      block(HULL, [2.6, 0.2, 1.3], [s * 1.5, 1.36, 8.1], { front: [1, 0.8] }), block(BLUE, [1.5, 0.06, 0.9], [s * 1.6, 1.48, 8.1], { cut: 0.01 }),
      plate(HULL, [s * 2.82, 1.35, 7.2], [s * 2.82, 1.35, 8.9], [s * 3.3, 4.25, 9.5], [s * 3.3, 4.25, 8.7]), plate(HULL, [s * 2.62, 1.35, 8.9], [s * 2.62, 1.35, 7.2], [s * 3.18, 4.25, 8.7], [s * 3.18, 4.25, 9.5]),
      plate(HULL, [s * 2.82, 1.35, 7.2], [s * 3.3, 4.25, 8.7], [s * 3.18, 4.25, 8.7], [s * 2.62, 1.35, 7.2]), plate(PALE, [s * 2.82, 1.35, 8.9], [s * 2.62, 1.35, 8.9], [s * 3.18, 4.25, 9.5], [s * 3.3, 4.25, 9.5]), plate(PALE, [s * 3.3, 4.25, 8.7], [s * 3.3, 4.25, 9.5], [s * 3.18, 4.25, 9.5], [s * 3.18, 4.25, 8.7]),
      block(HULL, [0.18, 1.7, 1.2], [s * 2.62, 0.62, 8.2], { front: [1, 0.85], turn: [0, 0, s * -0.12] }), block(AMBER, [0.24, 0.24, 0.82], [s * 3.22, 4.02, 9.08], { cut: 0.02 }), bar(BLUE, [s * 2.72, 1.36, 8.8], [s * 2.72, 1.36, 10.1], 0.09),
      block(WARN, [0.1, 0.1, 0.22], [s * 2.76, 0.3, 8.86], { cut: 0.02 }),
    ]),
    // Spine: blue panels, a round hatch, and the engine-room vents you see from behind.
    block(BLUE, [1.9, 0.1, 3.2], [0, 2.24, -0.6], { cut: 0.02, front: [0.85, 1] }), block(AMBER, [1.92, 0.11, 0.09], [0, 2.24, 1.02], { cut: 0 }), block(BLUE, [1.1, 0.1, 2.3], [0, 2, 3.7], { cut: 0.02, turn: [0.12, 0, 0] }), tube(STEEL, 0.62, 0.16, [0, 2.32, -0.7], 'y', 0.5, 16), tube(DARK, 0.4, 0.2, [0, 2.33, -0.7], 'y', 0.36, 16),
    block(DARK, [1.5, 0.5, 0.2], [0, 0.7, 5.05], { turn: [-0.35, 0, 0] }), ...[0, 1, 2].map((i) => block(PIT, [1.3, 0.08, 0.1], [0, 0.55 + i * 0.15, 5.18 - i * 0.05], { cut: 0 })),
    block(DARK, [1.9, 0.2, 5], [0, 0.03, 0.4]), block(DARK, [1.2, 0.5, 1.2], [0, -0.5, -4.9], { front: [0.8, 0.8] }), block(WARN, [0.14, 0.08, 0.14], [0, -0.1, 3.2], { cut: 0 }),
    bar(STEEL, [0, -0.2, -8.3], [0, -0.2, -9.6], 0.07),
  ]);
}

/** One engine, standing up as it does in a hover: a tall box, open at the top, with two nozzles under it. */
export function engine(s: 1 | -1): T.BufferGeometry {
  const out = s * 0.95;
  return join([
    block(HULL, [1.75, 3.1, 2.9], [0, 0.75, 0], { cut: 0.32, top: [0.94, 0.92] }), block(DARK, [1.5, 0.5, 2.5], [0, 2.4, 0], { cut: 0.28, top: [0.84, 0.84] }), block(PIT, [0.95, 0.06, 1.75], [0, 2.67, 0], { cut: 0.1 }), ...[-1, 0, 1].map((i) => block(STEEL, [0.95, 0.12, 0.06], [0, 2.67, i * 0.46], { cut: 0 })),
    block(PALE, [0.1, 2, 1.9], [out * 0.96, 0.85, 0], { cut: 0.2 }), block(DARK, [0.06, 0.4, 0.4], [out * 1.03, 0.9, 0.15], { cut: 0.03 }), block(AMBER, [0.07, 0.24, 0.24], [out * 1.04, 0.9, 0.15], { cut: 0.02 }),
    block(BLUE, [1.05, 1.15, 0.09], [0, 0.95, 1.46], { cut: 0.12 }), block(BLUE, [1.05, 1.15, 0.09], [0, 0.95, -1.46], { cut: 0.12 }), block(DARK, [0.5, 0.75, 0.12], [0, 0.95, 1.48], { cut: 0.08 }), block(DARK, [0.5, 0.75, 0.12], [0, 0.95, -1.48], { cut: 0.08 }), block(AMBER, [1.4, 0.07, 0.08], [0, -0.05, 1.46], { cut: 0 }),
    // Skirts that narrow toward the nozzles.
    block(HULL, [1.3, 1.5, 2.6], [0, -1.45, 0], { cut: 0.22, top: [1.25, 1.1] }), block(DARK, [1.05, 0.5, 2.25], [0, -2.25, 0], { cut: 0.15, top: [1.1, 1.08] }),
    ...[-1, 1].flatMap((f) => [plate(HULL, [-0.62, -0.7, f * 1.42], [0.62, -0.7, f * 1.42], [0.42, -2.75, f * 1.34], [-0.42, -2.75, f * 1.34]), plate(HULL, [0.62, -0.7, f * 1.41], [-0.62, -0.7, f * 1.41], [-0.42, -2.75, f * 1.33], [0.42, -2.75, f * 1.33])]),
    ...NOZZLES.flatMap(([x, y, z]) => [tube(DARK, 0.5, 0.5, [x, y + 0.15, z], 'y', 0.42, 14), tube(PIT, 0.44, 0.03, [x, y - 0.11, z], 'y', 0.44, 14), tube(FIRE, 0.36, 0.03, [x, y - 0.13, z], 'y', 0.36, 14)]),
  ]);
}

/** The chin turret. It turns on the spot. */
export const cannon = () => join([
  tube(DARK, 0.42, 0.34, [0, 0.1, 0], 'y', 0.5, 14), block(HULL, [0.62, 0.46, 1.1], [0, -0.2, -0.1], { front: [0.7, 0.75] }), block(DARK, [0.3, 0.34, 0.5], [0.44, -0.18, 0.05]),
  tube(STEEL, 0.1, 2.3, [0, -0.22, -1.6]), tube(DARK, 0.16, 0.6, [0, -0.22, -0.85]), tube(DARK, 0.15, 0.32, [0, -0.22, -2.7]), tube(PIT, 0.08, 0.02, [0, -0.22, -2.87]),
]);

/** What holds the cargo: a frame on cables, with the top of it at 0. The four plates open when it lets go. */
export const frame = (wide: number, long: number) => join([
  ...both((s) => [block(DARK, [0.26, 0.24, long + 0.5], [s * (wide / 2 - 0.1), -0.14, 0], { cut: 0.05 }), block(STEEL, [0.34, 0.12, 0.5], [s * (wide / 2 - 0.1), 0.02, long / 2 - 0.1]), block(STEEL, [0.34, 0.12, 0.5], [s * (wide / 2 - 0.1), 0.02, -long / 2 + 0.1])]),
  ...[-1, 1].flatMap((f) => [block(DARK, [wide, 0.2, 0.3], [0, -0.14, f * (long / 2 - 0.2)], { cut: 0.04 }), block(WARN, [0.14, 0.1, 0.1], [0, -0.02, f * (long / 2)], { cut: 0 })]),
]);
export const clamp = () => join([
  block(PALE, [0.2, 1.7, 1.25], [0, -0.85, 0], { cut: 0.08 }), block(DARK, [0.24, 0.9, 0.7], [0, -0.8, 0], { cut: 0.05 }), block(HULL, [0.5, 0.2, 1.25], [0, -1.68, 0], { cut: 0.05 }), ...stripes([0.12, -1.45, 0], 1.2, 0.34, 'x', 3), ...stripes([-0.12, -1.45, 0], 1.2, 0.34, 'x', 3), bar(STEEL, [0, 0.1, -0.5], [0, 0.1, 0.5], 0.2),
]);

export interface Walker { hips: T.BufferGeometry; thigh: T.BufferGeometry; shin: T.BufferGeometry; foot: T.BufferGeometry; torso: T.BufferGeometry; barrels: T.BufferGeometry }
/** Joints of the exosuit: how far out the legs are, how high the hips stand, how long each half of a leg is, and where the minigun is. */
export const JOINT = { out: 0.86, hip: 2.35, thigh: 1.05, shin: 1.1, gun: [1.62, 0.95, -0.4] as P3 };
/** The Patriot: a walking box with a cockpit, rockets on its left and a minigun on its right. */
export const patriot = (): Walker => ({
  hips: join([block(DARK, [1.5, 0.5, 0.9], [0, 0, 0]), tube(STEEL, 0.34, 2.1, [0, -0.02, 0], 'x'), tube(DARK, 0.5, 0.4, [0, 0.35, 0], 'y')]),
  thigh: join([tube(STEEL, 0.3, 0.7, [0, 0, 0], 'x'), block(PALE, [0.66, 1.15, 0.8], [0, -0.5, 0], { top: [0.9, 1.15] }), block(DARK, [0.5, 0.7, 0.3], [0, -0.5, 0.45]), ...stripes([0, -0.88, -0.42], 0.5, 0.26, 'z', 3), ...stripes([0, -0.88, 0.44], 0.5, 0.26, 'z', 3)]),
  shin: join([tube(DARK, 0.32, 0.74, [0, 0, 0], 'x'), block(STEEL, [0.46, 1.05, 0.5], [0, -0.55, 0], { top: [1.15, 1.2] }), block(DARK, [0.3, 0.6, 0.62], [0, -0.45, 0]), bar(STEEL, [0.16, -0.1, 0.34], [0.16, -0.95, 0.24], 0.1), bar(STEEL, [-0.16, -0.1, 0.34], [-0.16, -0.95, 0.24], 0.1)]),
  foot: join([block(DARK, [0.92, 0.2, 1.5], [0, -0.1, -0.12], { cut: 0.07, top: [0.86, 0.86] }), block(STEEL, [0.98, 0.1, 0.4], [0, -0.13, -0.72], { cut: 0.03 }), tube(STEEL, 0.2, 0.6, [0, 0.06, 0], 'x')]),
  // From the hip joint up. Hatch and engine at the back, since that is the side you see.
  torso: join([
    block(HULL, [2.05, 1.6, 1.75], [0, 1.25, 0], { cut: 0.3, top: [1.12, 1.1] }), block(PALE, [1.25, 1.75, 0.4], [0, 1.05, -0.95], { cut: 0.14, top: [1.15, 1] }), block(HULL, [2.4, 0.5, 2], [0, 2.2, 0.04], { cut: 0.16, top: [0.86, 0.86] }), block(DARK, [1.4, 0.16, 1.3], [0, 2.47, 0.05], { cut: 0.05 }), block(AMBER, [1.42, 0.05, 0.08], [0, 2.54, -0.5], { cut: 0 }),
    block(GLASS, [0.72, 0.2, 0.06], [0, 1.72, -1.2], { cut: 0.03 }), ...both((s) => [block(LAMP, [0.2, 0.09, 0.05], [s * 0.72, 1.78, -0.98], { cut: 0 }), block(DARK, [0.1, 0.9, 0.08], [s * 0.34, 1, -1.17], { cut: 0 })]),
    // The back: a door with a handle, vents, and two exhausts.
    block(PALE, [1.35, 1.5, 0.24], [0, 1.25, 0.98], { cut: 0.14 }), block(DARK, [1, 0.42, 0.08], [0, 1.68, 1.12], { cut: 0.04 }), ...[0, 1, 2].map((i) => block(PIT, [0.84, 0.06, 0.06], [0, 1.56 + i * 0.12, 1.15], { cut: 0 })), block(AMBER, [0.5, 0.07, 0.1], [0, 1.05, 1.12], { cut: 0.02 }), block(HULL, [1.1, 0.5, 0.1], [0, 0.82, 1.1], { cut: 0.06 }),
    ...both((s) => [tube(DARK, 0.17, 0.75, [s * 0.86, 2.1, 0.98], 'y'), tube(PIT, 0.12, 0.02, [s * 0.86, 2.49, 0.98], 'y'), block(TAIL, [0.16, 0.08, 0.05], [s * 0.52, 0.62, 1.12], { cut: 0 }), tube(STEEL, 0.42, 0.7, [s * 1.3, 1.65, 0], 'x'), block(PALE, [0.4, 0.8, 1], [s * 1.52, 1.68, 0], { cut: 0.1 })]),
    // Left: the rocket pod.
    block(HULL, [0.82, 1.35, 1.75], [-2.02, 1.72, -0.15], { cut: 0.1 }), block(AMBER, [0.84, 0.08, 0.1], [-2.02, 1.72, 0.7], { cut: 0 }),
    ...Array.from({ length: 15 }, (_, i) => [tube(DARK, 0.11, 0.1, [-2.28 + (i % 3) * 0.26, 2.2 - Math.floor(i / 3) * 0.245, -1.05], 'z', 0.11, 8), tube(RUST, 0.075, 0.12, [-2.28 + (i % 3) * 0.26, 2.2 - Math.floor(i / 3) * 0.245, -1.06], 'z', 0.03, 8)]).flat(),
    ...Array.from({ length: 6 }, (_, i) => tube(PIT, 0.13, 0.04, [-2.2 + (i % 2) * 0.36, 2.12 - Math.floor(i / 2) * 0.4, 0.74], 'z', 0.13, 8)),
    // Right: the arm, the drum and the housing of the minigun.
    block(PALE, [0.55, 0.85, 0.9], [1.98, 1.72, 0], { cut: 0.1 }), block(DARK, [0.4, 0.6, 0.45], [1.98, 1.15, 0], { cut: 0.06 }), block(DARK, [0.5, 0.5, 1.3], [1.98, 0.85, -0.2], { cut: 0.1 }), tube(STEEL, 0.5, 0.36, [2.3, 0.72, 0.15], 'x', 0.5, 16), tube(DARK, 0.3, 0.4, [2.32, 0.72, 0.15], 'x', 0.3, 12),
  ]),
  barrels: join([...Array.from({ length: 6 }, (_, i) => tube(STEEL, 0.05, 1.7, [Math.cos(i * 1.047) * 0.15, Math.sin(i * 1.047) * 0.15, -0.85], 'z', 0.05, 7)), tube(DARK, 0.24, 0.12, [0, 0, -0.5]), tube(DARK, 0.24, 0.12, [0, 0, -1.5])]),
});

/** Axles of the FRV: how far out and along the wheels are, and how big. */
export const WHEEL = { out: 1.28, front: -1.95, back: 1.75, r: 0.74 };
export const wheel = () => join([
  tube(TIRE, WHEEL.r, 0.5, [0, 0, 0], 'x', WHEEL.r, 20), ...Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * 6.283; return block(TIRE, [0.54, 0.09, 0.12], [0, Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r], { cut: 0, turn: [a, 0, 0] }); }),
  tube(STEEL, 0.4, 0.53, [0, 0, 0], 'x', 0.4, 12), tube(DARK, 0.28, 0.56, [0, 0, 0], 'x', 0.28, 8), ...Array.from({ length: 6 }, (_, i) => block(DARK, [0.56, 0.3, 0.07], [0, Math.cos(i * 1.047) * 0.2, Math.sin(i * 1.047) * 0.2], { cut: 0, turn: [i * 1.047, 0, 0] })),
]);
/** The Gunner FRV, wheels on the ground at 0. */
export const frv = () => join([
  // Tub, bonnet, cabin and bed.
  block(DARK, [1.7, 0.42, 5], [0, 0.86, 0]), block(KHAKI, [2.1, 0.62, 1.75], [0, 1.28, -1.95], { front: [0.88, 0.8], cut: 0.14 }), block(HULL, [1.2, 0.08, 1.25], [0, 1.57, -1.85], { turn: [0.09, 0, 0], cut: 0.03 }), block(KHAKI, [2.2, 0.7, 2.1], [0, 1.28, -0.1], { cut: 0.12 }), block(KHAKI, [2.15, 0.86, 1.65], [0, 1.4, 1.85], { cut: 0.14 }), block(PIT, [1.6, 0.1, 1.2], [0, 1.82, 1.85], { cut: 0.02 }),
  block(PIT, [1.86, 0.72, 1.9], [0, 1.95, 0], { top: [0.86, 0.82], cut: 0.05 }), plate(GLASS, [-0.9, 1.62, -1.02], [0.9, 1.62, -1.02], [0.76, 2.28, -0.7], [-0.76, 2.28, -0.7]), plate(GLASS, [0.9, 1.62, -1.03], [-0.9, 1.62, -1.03], [-0.76, 2.28, -0.71], [0.76, 2.28, -0.71]),
  block(KHAKI, [1.95, 0.12, 2.2], [0, 2.36, 0.12], { cut: 0.05 }), block(DARK, [1.5, 0.08, 1.2], [0, 2.42, 1.5], { cut: 0.02 }), ...[-0.5, 0, 0.5].map((x) => block(PIT, [0.2, 0.1, 0.9], [x, 2.43, 1.5], { cut: 0 })),
  ...both((s) => [
    bar(KHAKI, [s * 0.98, 1.6, -1.05], [s * 0.86, 2.34, -0.68], 0.13), bar(KHAKI, [s * 1, 1.6, 0.05], [s * 0.9, 2.34, 0.05], 0.12), bar(KHAKI, [s * 1, 1.6, 1.05], [s * 0.88, 2.34, 0.95], 0.15),
    block(DARK, [0.1, 0.62, 0.92], [s * 1.12, 1.3, -0.45]), block(DARK, [0.1, 0.62, 0.86], [s * 1.12, 1.3, 0.56]), block(STEEL, [0.04, 0.06, 0.2], [s * 1.18, 1.48, -0.2], { cut: 0 }), block(STEEL, [0.04, 0.06, 0.2], [s * 1.18, 1.48, 0.78], { cut: 0 }),
    bar(DARK, [s * 1.3, 0.78, -1.05], [s * 1.3, 0.78, 0.95], 0.12), bar(DARK, [s * 1.05, 0.85, -0.9], [s * 1.3, 0.78, -0.9], 0.08), bar(DARK, [s * 1.05, 0.85, 0.8], [s * 1.3, 0.78, 0.8], 0.08),
    block(KHAKI, [0.5, 0.12, 1.5], [s * 1.12, 1.55, WHEEL.front], { cut: 0.05 }), block(KHAKI, [0.46, 0.12, 1.5], [s * 1.12, 1.66, WHEEL.back], { cut: 0.05 }), block(AMBER, [0.05, 0.1, 1.4], [s * 1.09, 1.58, 1.85], { cut: 0 }),
    bar(STEEL, [s * 0.6, 0.85, WHEEL.front], [s * WHEEL.out, WHEEL.r, WHEEL.front], 0.16), bar(STEEL, [s * 0.6, 0.85, WHEEL.back], [s * WHEEL.out, WHEEL.r, WHEEL.back], 0.16), bar(AMBER, [s * 0.75, 1.3, WHEEL.back + 0.1], [s * 1.05, WHEEL.r, WHEEL.back + 0.1], 0.14),
    block(LAMP, [0.4, 0.2, 0.06], [s * 0.62, 1.34, -2.83], { cut: 0.03 }), block(TAIL, [0.13, 0.34, 0.06], [s * 0.93, 1.5, 2.69], { cut: 0 }), block(WARN, [0.1, 0.07, 0.05], [s * 0.93, 1.24, 2.69], { cut: 0 }), bar(DARK, [s * 0.5, 0.75, 2.6], [s * 0.5, 0.75, 2.95], 0.09), bar(DARK, [s * 0.6, 0.8, -2.8], [s * 0.6, 1, -3.1], 0.1),
  ]),
  bar(DARK, [-0.95, 0.75, 2.9], [0.95, 0.75, 2.9], 0.12), bar(DARK, [-0.95, 1, -3.1], [0.95, 1, -3.1], 0.12), bar(DARK, [-0.6, 1.28, -3.06], [0.6, 1.28, -3.06], 0.09), block(HULL, [1.3, 0.5, 0.08], [0, 1.4, 2.69], { cut: 0.05 }), ...stripes([0, 1.08, 2.7], 1.5, 0.16, 'z', 3), tube(TIRE, 0.52, 0.34, [0, 2.02, 2.1], 'y', 0.52, 16), tube(STEEL, 0.24, 0.36, [0, 2.02, 2.1], 'y', 0.24, 10),
]);
/** Its heavy machine gun, turning on the roof. */
export const roofGun = () => join([
  tube(DARK, 0.42, 0.1, [0, 0.02, 0], 'y', 0.42, 14), bar(STEEL, [0, 0, 0], [0, 0.42, 0], 0.16), block(DARK, [0.24, 0.3, 1.05], [0, 0.55, -0.05], { cut: 0.05 }), tube(STEEL, 0.05, 1.1, [0, 0.58, -1.1]), tube(DARK, 0.09, 0.55, [0, 0.58, -0.8]), block(HULL, [0.34, 0.4, 0.4], [0.28, 0.45, -0.1], { cut: 0.05 }), block(HULL, [0.95, 0.6, 0.06], [0, 0.58, -0.38], { cut: 0.12 }), bar(DARK, [-0.12, 0.5, 0.45], [-0.12, 0.62, 0.72], 0.06), bar(DARK, [0.12, 0.5, 0.45], [0.12, 0.62, 0.72], 0.06),
]);

/**
 * The Pelican as one thing you can move about. Its nose points to -z, up is +y, in meters:
 * about 19 long, 12 wide, and 0 is where the clamps hang from its belly.
 */
export class Pelican {
  readonly group = new T.Group();
  readonly gun = new T.Group();
  private engines: T.Group[] = [];
  private flames: T.Mesh[] = [];
  private thrust = uniform(1);
  /** 0 to 1, for blinking lights. */
  readonly lamps = uniform(1);

  constructor() {
    const paint = enamel(this.lamps);
    this.group.add(new T.Mesh(fuselage(), paint));
    this.gun.position.set(...CANNON);
    this.gun.rotation.order = 'YXZ';
    this.gun.add(new T.Mesh(cannon(), paint));
    this.group.add(this.gun);
    const flame = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide });
    flame.colorNode = Fn(() => { // orange at the mouth, then a thin violet jet
      const down = uv().y.oneMinus(), off = uv().x.sub(0.5).abs().mul(2), wide = down.mul(-0.55).add(0.8);
      const body = float(1).sub(smoothstep(0, 1, off.div(wide))).mul(down.oneMinus().pow(1.5)), knots = down.mul(30).sub(time.mul(4)).sin().mul(0.25).add(0.9);
      const flicker = mx_noise_float(vec2(time.mul(24), down.mul(3))).mul(0.3).add(1);
      return vec3(2.8, 1.15, 0.35).mul(body.pow(1.4)).mul(down.mul(-3.4).exp()).add(vec3(0.62, 0.42, 1.7).mul(body.pow(2.2)).mul(knots)).add(vec3(1.6, 1.4, 1.7).mul(body.pow(7))).mul(flicker).mul(this.thrust);
    })();
    const plume = new T.PlaneGeometry(0.95, 3.6).translate(0, -1.8, 0);
    for (const s of [1, -1] as const) {
      const e = new T.Group();
      e.position.set(ENGINE[0] * s, ENGINE[1], ENGINE[2]);
      e.add(new T.Mesh(engine(s), paint));
      for (const [x, y, z] of NOZZLES) for (const turn of [0, Math.PI / 2]) {
        const f = new T.Mesh(plume, flame);
        f.position.set(x, y - 0.05, z); f.rotation.y = turn; f.renderOrder = 12;
        this.flames.push(f);
        e.add(f);
      }
      this.engines.push(e);
      this.group.add(e);
    }
    this.group.rotation.order = 'YXZ';
  }

  /** `hover` is 1 with the engines pointing down and 0 with them pointing back. `lean` tips the left and right one apart. `push` is how hard they burn, about 1. */
  pose(hover: number, lean: number, push: number): void {
    this.engines.forEach((e, i) => { e.rotation.x = -(1 - hover) * 1.32 + lean * (i ? -1 : 1); });
    for (const f of this.flames) f.scale.y = 0.55 + 0.6 * push;
    this.thrust.value = 0.55 + 0.5 * push;
  }
}
