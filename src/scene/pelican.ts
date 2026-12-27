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
const HULL: Skin = [0.118, 0.106, 0.093, 0.4], DARK: Skin = [0.046, 0.044, 0.043, 0.3], SUIT: Skin = [0.098, 0.1, 0.104, 0.4], LIMB: Skin = [0.15, 0.152, 0.155, 0.45], PIT: Skin = [0.012, 0.013, 0.015, 0], STEEL: Skin = [0.27, 0.27, 0.265, 0.7];
const BLUE: Skin = [0.03, 0.115, 0.34, 0.45], AMBER: Skin = [0.62, 0.37, 0.03, 0.3], GLASS: Skin = [0.02, 0.032, 0.045, 1], PALE: Skin = [0.165, 0.152, 0.137, 0.4], RUST: Skin = [0.2, 0.11, 0.07, 0.15], RED: Skin = [0.4, 0.03, 0.02, 0.4];
const LAMP: Skin = [1, 0.93, 0.75, 6], TAIL: Skin = [1, 0.05, 0.02, 3.5], FIRE: Skin = [1, 0.42, 0.12, 5], TIRE: Skin = [0.028, 0.027, 0.026, 0.05], KHAKI: Skin = [0.17, 0.16, 0.125, 0.25], WARN: Skin = [1, 0.5, 0.05, 4];

export type P3 = [number, number, number];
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
export function block(skin: Skin, [w, h, d]: P3, [x, y, z]: P3, { top = [1, 1], front = [1, 1], cut = 0.12, turn = [0, 0, 0] }: { top?: [number, number]; front?: [number, number]; cut?: number; turn?: P3 } = {}): T.BufferGeometry {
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
export const tube = (skin: Skin, r: number, long: number, [x, y, z]: P3, along: 'x' | 'y' | 'z' = 'z', r2 = r, sides = 12) => {
  const g = new T.CylinderGeometry(r2, r, long, sides);
  if (along === 'z') g.rotateX(-Math.PI / 2); else if (along === 'x') g.rotateZ(-Math.PI / 2);
  return flat(g.translate(x, y, z), skin);
};
/** A bar from one place to another. */
export const bar = (skin: Skin, from: P3, to: P3, thick: number) => {
  const a = new T.Vector3(...from), b = new T.Vector3(...to), g = new T.CylinderGeometry(thick / 2, thick / 2, a.distanceTo(b), 7);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return flat(g, skin);
};
/** A plate with these corners, seen from the outside, in order. Both sides show. */
export const plate = (skin: Skin, ...c: P3[]) => {
  const out: number[] = [];
  for (let i = 1; i < c.length - 1; i++) out.push(...c[0], ...c[i], ...c[i + 1]);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(out, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((out.length / 3) * 2), 2));
  return flat(g, skin);
};
/** A hull through six-sided slices: [along, half width at the waist, half width of the roof, floor half width, top, waist, bottom]. */
type Slice = [z: number, waist: number, roof: number, floor: number, top: number, mid: number, low: number];
export function hull(skin: Skin, slices: Slice[]): T.BufferGeometry {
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
export const join = (parts: T.BufferGeometry[]) => mergeGeometries(parts)!;
export const both = (make: (s: 1 | -1) => T.BufferGeometry[]) => [...make(1), ...make(-1)];
/** Hazard stripes on a face that looks along x (`side`) or along z. */
const stripes = (at: P3, w: number, h: number, axis: 'x' | 'z', n = 4) => Array.from({ length: n }, (_, i) => {
  const t = (i + 0.5) / n - 0.5;
  return block(i % 2 ? DARK : AMBER, axis === 'x' ? [0.03, h / n, w] : [w, h / n, 0.03], [at[0], at[1] + t * h, at[2]], { cut: 0 });
});

/** Where the engines turn, and where the cannon hangs. */
export const ENGINE: P3 = [4.75, 1.15, 0.6];
export const CANNON: P3 = [0, -0.62, -6.2];
/** The nozzles, from the middle of an engine. */
export const NOZZLES: P3[] = [[0, -2.05, -0.52], [0, -2.05, 0.52]];

/** The body. The clamps hang from its belly, at 0. */
export function fuselage(): T.BufferGeometry {
  return join([
    // Nose and cockpit: a long wedge, low at the tip.
    hull(HULL, [[-8.4, 0.32, 0.2, 0.2, 0.05, -0.12, -0.36], [-7.2, 0.86, 0.5, 0.55, 0.42, -0.06, -0.55], [-5.2, 1.36, 0.8, 0.95, 1.05, 0.22, -0.62], [-3.4, 1.86, 1.08, 1.4, 1.95, 0.55, -0.8], [-2.5, 2.05, 1.25, 1.55, 2.08, 0.7, -0.7]]),
    // The back: shallow, so there is room for the cargo under it.
    hull(HULL, [[-2.5, 2.05, 1.4, 1.5, 2.15, 1.05, 0.08], [0.5, 2.2, 1.5, 1.6, 2.25, 1.1, 0.06], [3.4, 1.95, 1.25, 1.35, 2.08, 1.15, 0.22], [5.6, 1.1, 0.72, 0.75, 1.82, 1.25, 0.68], [8.6, 0.42, 0.3, 0.32, 1.55, 1.32, 1.05]]),
    // Canopy: dark panes between frames.
    ...both((s) => [
      plate(GLASS, [s * 0.06, 0.5, -7.12], [s * 0.47, 0.44, -7.05], [s * 0.76, 1.1, -5.15], [s * 0.06, 1.12, -5.2]), plate(GLASS, [s * 0.06, 1.18, -5.02], [s * 0.78, 1.16, -4.98], [s * 0.96, 1.96, -3.55], [s * 0.06, 2, -3.55]),
      plate(GLASS, [s * 0.62, 0.36, -6.95], [s * 0.93, 0.06, -6.9], [s * 1.31, 0.42, -5.2], [s * 0.89, 1.02, -5.15]), plate(GLASS, [s * 0.92, 1.07, -5], [s * 1.36, 0.45, -5], [s * 1.62, 0.78, -3.75], [s * 1.12, 1.82, -3.6]),
      block(AMBER, [0.05, 0.3, 0.12], [s * 0.98, -0.12, -6.7]), block(BLUE, [0.06, 0.34, 1.5], [s * 1.76, 0.4, -3.6], { turn: [0, s * 0.2, 0] }),
      // Side pods, intakes and a step in the belly.
      block(PALE, [0.55, 0.95, 3.8], [s * 2.1, 0.98, -0.6], { front: [0.7, 0.8] }), block(DARK, [0.5, 0.5, 0.2], [s * 1.35, 2.1, -2.6]), ...[0, 1, 2].map((i) => block(PIT, [0.08, 0.46, 0.5], [s * (1.2 + i * 0.16), 2.12, -2.55], { cut: 0 })),
      block(DARK, [0.4, 0.55, 5.2], [s * 1.2, 0.1, 0.4]), block(STEEL, [0.16, 0.16, 5.4], [s * 0.98, -0.12, 0.4], { cut: 0.03 }), // the rails the clamps run on
      ...stripes([s * 2.39, 0.95, 0.75], 0.5, 0.7, 'x'),
      // Wing: a deep stub to the engine. Its blue skin runs on from the roof.
      block(HULL, [2.9, 0.62, 3.5], [s * 2.9, 1.5, 0.6], { top: [1, 0.84] }), block(BLUE, [2.75, 0.09, 2.85], [s * 2.62, 1.84, 0.6], { cut: 0.02 }), block(BLUE, [2.7, 0.09, 0.62], [s * 2.6, 1.68, -1.16], { cut: 0.02, turn: [-0.62, 0, 0] }), block(AMBER, [0.09, 0.1, 2.86], [s * 3.72, 1.845, 0.6], { cut: 0 }), tube(STEEL, 0.42, 0.9, [s * 4.05, 1.3, 0.6], 'x'),
      block(DARK, [2.2, 0.12, 0.7], [s * 2.9, 1.17, 1.5]), block(DARK, [2.4, 0.3, 0.1], [s * 2.9, 1.5, 2.36], { cut: 0.03 }),
      // Feet, folded up against the belly.
      bar(DARK, [s * 1, -0.4, -3.6], [s * 1.25, -1.05, -3.1], 0.2), block(RUST, [0.6, 0.14, 1], [s * 1.25, -1.1, -3.1], { cut: 0.05 }), bar(DARK, [s * 0.8, 0.5, 4], [s * 0.95, -0.35, 4.3], 0.2), block(RUST, [0.55, 0.14, 0.95], [s * 0.95, -0.4, 4.3], { cut: 0.05 }),
      // Tail: a cross plane with a tall fin at each end.
      block(HULL, [2.6, 0.2, 1.3], [s * 1.5, 1.36, 8.1], { front: [1, 0.8] }), block(BLUE, [1.5, 0.06, 0.9], [s * 1.6, 1.48, 8.1], { cut: 0.01 }),
      plate(HULL, [s * 2.82, 1.35, 7.2], [s * 2.82, 1.35, 8.9], [s * 3.12, 3.1, 9.25], [s * 3.12, 3.1, 8.5]), plate(HULL, [s * 2.62, 1.35, 8.9], [s * 2.62, 1.35, 7.2], [s * 3, 3.1, 8.5], [s * 3, 3.1, 9.25]),
      plate(HULL, [s * 2.82, 1.35, 7.2], [s * 3.12, 3.1, 8.5], [s * 3, 3.1, 8.5], [s * 2.62, 1.35, 7.2]), plate(PALE, [s * 2.82, 1.35, 8.9], [s * 2.62, 1.35, 8.9], [s * 3, 3.1, 9.25], [s * 3.12, 3.1, 9.25]), plate(PALE, [s * 3.12, 3.1, 8.5], [s * 3.12, 3.1, 9.25], [s * 3, 3.1, 9.25], [s * 3, 3.1, 8.5]),
      block(HULL, [0.18, 1.7, 1.2], [s * 2.62, 0.62, 8.2], { front: [1, 0.85], turn: [0, 0, s * -0.12] }), bar(BLUE, [s * 2.72, 1.36, 8.8], [s * 2.72, 1.36, 10.1], 0.09),
      block(DARK, [0.2, 0.3, 0.12], [s * 2.74, 1.36, 8.94], { cut: 0.02 }), block(WARN, [0.1, 0.14, 0.05], [s * 2.74, 1.36, 9.02], { cut: 0 }),
    ]),
    // One blue roof from behind the cockpit to the tail, with a round hatch on it, and the engine-room vents you see from behind.
    block(BLUE, [2.7, 0.1, 4.6], [0, 2.25, 0], { cut: 0.02, front: [0.85, 1] }), block(BLUE, [2.3, 0.1, 2.5], [0, 2.1, 3.5], { cut: 0.02, front: [1.17, 1], turn: [0.1, 0, 0] }), block(BLUE, [1.2, 0.09, 2.6], [0, 1.83, 6], { cut: 0.02, front: [1.6, 1], turn: [0.1, 0, 0] }), block(AMBER, [2.72, 0.11, 0.09], [0, 2.255, 1.7], { cut: 0 }), tube(STEEL, 0.72, 0.16, [0, 2.33, -0.3], 'y', 0.6, 16), tube(AMBER, 0.5, 0.18, [0, 2.34, -0.3], 'y', 0.5, 16), tube(DARK, 0.44, 0.2, [0, 2.34, -0.3], 'y', 0.4, 16),
    block(DARK, [1.5, 0.5, 0.2], [0, 0.72, 5.35], { turn: [-0.35, 0, 0] }), ...[0, 1, 2].map((i) => block(PIT, [1.3, 0.08, 0.1], [0, 0.57 + i * 0.15, 5.48 - i * 0.05], { cut: 0 })),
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
    // A long skirt in front and one behind. The nozzles sit deep between them.
    block(DARK, [1.4, 1.1, 2.2], [0, -1.3, 0], { cut: 0.12 }), block(PIT, [1.2, 0.1, 1.9], [0, -1.86, 0], { cut: 0 }),
    ...[-1, 1].flatMap((f) => [hull(HULL, [[f * 1.42, 0.78, 0.8, 0.44, -0.7, -1.7, -2.95], [f * 1.05, 0.7, 0.76, 0.36, -0.7, -1.7, -2.8]]), block(BLUE, [0.8, 0.12, 0.06], [0, -0.98, f * 1.44], { cut: 0 }), block(DARK, [0.5, 0.9, 0.05], [0, -1.7, f * 1.43], { cut: 0.06, top: [1.3, 1] })]),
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
  thigh: join([tube(STEEL, 0.36, 0.86, [0, 0, 0], 'x'), block(SUIT, [0.86, 1.3, 1.02], [0, -0.42, 0], { cut: 0.16, top: [0.92, 1.12] }), block(LIMB, [0.6, 0.86, 0.2], [0, -0.36, 0.5], { cut: 0.08 }), block(LIMB, [0.6, 0.86, 0.2], [0, -0.36, -0.5], { cut: 0.08 }), block(DARK, [0.94, 0.5, 0.5], [0, -0.3, 0.02], { cut: 0.08 }), ...stripes([0, -0.93, 0.53], 0.62, 0.2, 'z', 2), ...stripes([0, -0.93, -0.53], 0.62, 0.2, 'z', 2)]),
  shin: join([tube(DARK, 0.32, 0.74, [0, 0, 0], 'x'), block(LIMB, [0.56, 1.05, 0.56], [0, -0.55, 0], { top: [1.2, 1.25] }), block(DARK, [0.3, 0.6, 0.62], [0, -0.45, 0]), bar(STEEL, [0.16, -0.1, 0.34], [0.16, -0.95, 0.24], 0.1), bar(STEEL, [-0.16, -0.1, 0.34], [-0.16, -0.95, 0.24], 0.1)]),
  foot: join([block(SUIT, [1, 0.2, 1.55], [0, -0.1, -0.12], { cut: 0.07, top: [0.86, 0.86] }), block(STEEL, [0.98, 0.1, 0.4], [0, -0.13, -0.72], { cut: 0.03 }), tube(STEEL, 0.2, 0.6, [0, 0.06, 0], 'x')]),
  // From the hip joint up: a wedge, broad at the shoulders and narrow at the waist.
  torso: join([
    hull(SUIT, [[-1.2, 1.25, 1.05, 0.6, 2.3, 1.62, 0.5], [-0.8, 1.6, 1.4, 0.72, 2.5, 1.62, 0.22], [0.75, 1.6, 1.42, 0.74, 2.5, 1.62, 0.22], [1.12, 1.36, 1.16, 0.62, 2.32, 1.62, 0.5]]),
    block(DARK, [2.3, 0.1, 1.7], [0, 2.52, 0], { cut: 0.03 }), block(SUIT, [1.7, 0.12, 1.1], [0, 2.58, -0.1], { cut: 0.04 }), ...both((s) => [block(AMBER, [0.05, 0.03, 1.1], [s * 0.78, 2.65, -0.1], { cut: 0 }), bar(STEEL, [s * 1.1, 2.5, 0.75], [s * 1.1, 2.76, 0.75], 0.08), bar(STEEL, [s * 1.1, 2.5, -0.75], [s * 1.1, 2.76, -0.75], 0.08)]),
    // The front: the cockpit door with its slit, a lamp on each side, and a gas bottle under it.
    block(LIMB, [1.15, 1.8, 0.3], [0, 1.2, -1.2], { cut: 0.12, top: [1.15, 1] }), block(GLASS, [0.72, 0.2, 0.06], [0, 1.8, -1.37], { cut: 0.03 }), block(DARK, [0.1, 0.7, 0.05], [0.16, 1.1, -1.36], { cut: 0 }), block(DARK, [0.1, 0.7, 0.05], [-0.16, 1.1, -1.36], { cut: 0 }), tube(STEEL, 0.13, 0.7, [0, 0.38, -1.3], 'x'), tube(RED, 0.135, 0.14, [0.3, 0.38, -1.3], 'x'),
    ...both((s) => [block(LAMP, [0.24, 0.1, 0.05], [s * 0.86, 1.86, -1.18], { cut: 0 }), block(DARK, [0.09, 0.8, 0.08], [s * 0.74, 1.1, -1.14], { cut: 0 })]),
    // The back: an engine under a tall ribbed cover. Nothing sits level in pairs here, or it looks like a face.
    block(LIMB, [0.62, 1.85, 0.34], [0.12, 1.32, 1.16], { cut: 0.12, top: [1, 0.8] }), ...Array.from({ length: 7 }, (_, i) => block(DARK, [0.64, 0.05, 0.05], [0.12, 0.72 + i * 0.2, 1.33 - i * 0.01], { cut: 0 })),
    block(DARK, [0.5, 1.05, 0.16], [-0.62, 1.5, 1.14], { cut: 0.05 }), ...Array.from({ length: 5 }, (_, i) => block(PIT, [0.38, 0.1, 0.04], [-0.62, 1.14 + i * 0.18, 1.23], { cut: 0 })),
    block(LIMB, [0.46, 0.42, 0.1], [0.78, 1.86, 1.12], { cut: 0.06 }), block(AMBER, [0.3, 0.05, 0.04], [0.78, 1.72, 1.18], { cut: 0 }), bar(STEEL, [0.62, 1.4, 1.12], [0.62, 0.7, 1], 0.09), bar(STEEL, [0.74, 1.4, 1.1], [0.72, 0.7, 0.98], 0.09),
    tube(DARK, 0.15, 0.3, [-0.62, 2.55, 0.86], 'y'), tube(PIT, 0.11, 0.02, [-0.62, 2.71, 0.86], 'y'), block(TAIL, [0.07, 0.24, 0.05], [1.2, 1.5, 1.05], { cut: 0, turn: [0, 0.5, 0] }),
    ...both((s) => [tube(STEEL, 0.5, 0.5, [s * 1.6, 1.72, 0], 'x', 0.5, 14), tube(DARK, 0.4, 0.6, [s * 1.62, 1.72, 0], 'x', 0.4, 14)]),
    // Left: the rocket pod, tubes in front and a plain lid behind.
    block(SUIT, [0.9, 1.55, 1.7], [-2.28, 1.72, -0.15], { cut: 0.14 }), block(LIMB, [0.62, 1.2, 0.08], [-2.28, 1.72, 0.72], { cut: 0.12 }), block(DARK, [0.07, 0.6, 0.07], [-2.06, 1.72, 0.78], { cut: 0 }), block(AMBER, [0.92, 0.07, 0.3], [-2.28, 1.72, 0.3], { cut: 0 }),
    ...Array.from({ length: 14 }, (_, i) => { const row = Math.floor(i / 5) * 2 + +(i % 5 > 2), x = -2.28 + (row % 2 ? (i % 5) - 3.5 : (i % 5) - 1) * 0.27, y = 2.3 - row * 0.232; return [tube(DARK, 0.125, 0.1, [x, y, -1.03], 'z', 0.125, 9), tube(STEEL, 0.095, 0.13, [x, y, -1.06], 'z', 0.04, 9)]; }).flat(),
    // Right: the arm, the drum and the housing of the minigun.
    block(LIMB, [0.62, 0.86, 1], [2.14, 1.78, 0], { cut: 0.12 }), block(DARK, [0.4, 0.6, 0.45], [2.14, 1.15, 0], { cut: 0.06 }), block(SUIT, [0.5, 0.54, 1.3], [2.14, 0.85, -0.2], { cut: 0.1 }), tube(LIMB, 0.52, 0.34, [2.5, 0.72, 0.15], 'x', 0.52, 18), tube(DARK, 0.34, 0.37, [2.5, 0.72, 0.15], 'x', 0.34, 12), tube(STEEL, 0.12, 0.4, [2.5, 0.72, 0.15], 'x', 0.12, 8),
  ]),
  barrels: join([...Array.from({ length: 6 }, (_, i) => tube(STEEL, 0.05, 1.7, [Math.cos(i * 1.047) * 0.15, Math.sin(i * 1.047) * 0.15, -0.85], 'z', 0.05, 7)), tube(DARK, 0.24, 0.12, [0, 0, -0.5]), tube(DARK, 0.24, 0.12, [0, 0, -1.5])]),
});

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
/** The Gunner FRV, wheels on the ground at 0. */
export const frv = () => join([
  shell(KHAKI, 2.24, (s) => {
    s.moveTo(-2.98, 1.02); s.lineTo(-3.02, 1.3); s.lineTo(-2.78, 1.52); s.lineTo(-1.1, 1.78); s.lineTo(1.12, 1.84); s.lineTo(1.3, 1.98); s.lineTo(2.68, 1.9); s.lineTo(2.78, 1.2); s.lineTo(2.68, 0.92);
    s.absarc(WHEEL.back, WHEEL.r + 0.06, 0.92, 0.12, Math.PI - 0.22, false);
    s.lineTo(0.7, 0.62); s.lineTo(-0.95, 0.62);
    s.absarc(WHEEL.front, WHEEL.r + 0.06, 0.92, 0.18, Math.PI - 0.2, false);
    s.closePath();
  }),
  block(DARK, [1.3, 0.5, 5], [0, 0.82, 0]), block(DARK, [1.3, 0.05, 1.3], [0, 1.72, -1.85], { turn: [0.155, 0, 0], cut: 0.02 }), block(LIMB, [0.9, 0.05, 1], [0, 1.745, -1.85], { turn: [0.155, 0, 0], cut: 0.02 }),
  // An open bed with ammunition in it.
  block(PIT, [1.55, 0.06, 1.2], [0, 1.95, 2], { cut: 0 }), block(DARK, [0.62, 0.3, 0.5], [-0.38, 2.06, 1.85], { cut: 0.04 }), block(AMBER, [0.63, 0.05, 0.1], [-0.38, 2.12, 1.85], { cut: 0 }), block(HULL, [0.5, 0.24, 0.7], [0.4, 2.03, 2], { cut: 0.04 }),
  // The cabin: posts, dark inside, and a roof that reaches back over the bed.
  block(PIT, [1.74, 0.66, 1.75], [0, 2.05, 0.05], { top: [0.86, 0.8], cut: 0.05 }), plate(GLASS, [-0.86, 1.78, -1.05], [0.86, 1.78, -1.05], [0.74, 2.38, -0.62], [-0.74, 2.38, -0.62]),
  block(KHAKI, [1.8, 0.1, 1.9], [0, 2.44, 0.2], { cut: 0.04, front: [0.92, 1] }), block(KHAKI, [1.62, 0.08, 1.1], [0, 2.46, 1.62], { cut: 0.03 }), ...[-0.45, 0.45].map((x) => block(DARK, [0.5, 0.05, 0.6], [x, 2.51, -0.3], { cut: 0.02 })), ...[-0.5, 0, 0.5].map((x) => block(PIT, [0.24, 0.09, 0.6], [x, 2.465, 1.72], { cut: 0 })), tube(STEEL, 0.5, 0.06, [0, 2.5, 0.42], 'y', 0.46, 16),
  ...both((s) => [
    bar(KHAKI, [s * 0.92, 1.74, -1.08], [s * 0.8, 2.42, -0.62], 0.12), bar(KHAKI, [s * 0.96, 1.78, 0.08], [s * 0.86, 2.42, 0.08], 0.12), bar(KHAKI, [s * 0.96, 1.86, 1.12], [s * 0.86, 2.42, 0.92], 0.16), bar(KHAKI, [s * 0.86, 1.95, 1.5], [s * 0.84, 2.42, 1.0], 0.09),
    // Doors, a side step, mirrors and lamps.
    block(DARK, [0.05, 0.86, 0.92], [s * 1.12, 1.24, -0.4], { cut: 0.02, turn: [0, 0, s * 0.04] }), block(DARK, [0.05, 0.86, 0.86], [s * 1.12, 1.24, 0.56], { cut: 0.02, turn: [0, 0, s * 0.04] }), block(STEEL, [0.05, 0.06, 0.2], [s * 1.15, 1.52, -0.12], { cut: 0 }), block(STEEL, [0.05, 0.06, 0.2], [s * 1.15, 1.52, 0.84], { cut: 0 }),
    bar(KHAKI, [s * 1.26, 0.62, -0.95], [s * 1.26, 0.62, 0.72], 0.12), bar(KHAKI, [s * 1.26, 0.62, -0.95], [s * 1.02, 0.86, -1.05], 0.12), bar(KHAKI, [s * 1.26, 0.62, 0.72], [s * 1.02, 0.86, 0.82], 0.12), block(DARK, [0.1, 0.3, 0.16], [s * 1.2, 1.98, -0.98], { cut: 0.02 }), bar(DARK, [s * 0.95, 1.85, -1], [s * 1.18, 1.92, -0.98], 0.06),
    // Arms and springs to the wheels.
    ...[WHEEL.front, WHEEL.back].flatMap((z) => [bar(STEEL, [s * 0.55, 0.86, z - 0.22], [s * 1.12, WHEEL.r - 0.05, z], 0.12), bar(STEEL, [s * 0.55, 0.86, z + 0.22], [s * 1.12, WHEEL.r - 0.05, z], 0.12), bar(LIMB, [s * 0.8, 1.5, z + 0.1], [s * 1.0, WHEEL.r, z + 0.05], 0.16), bar(AMBER, [s * 0.86, 1.25, z + 0.09], [s * 0.96, 0.9, z + 0.06], 0.22)]),
    block(LAMP, [0.36, 0.2, 0.06], [s * 0.68, 1.36, -3.02], { cut: 0.03 }), block(DARK, [0.44, 0.14, 0.05], [s * 0.68, 1.18, -3.02], { cut: 0.02 }), block(TAIL, [0.12, 0.4, 0.05], [s * 0.94, 1.56, 2.76], { cut: 0 }), block(WARN, [0.12, 0.08, 0.05], [s * 0.94, 1.28, 2.78], { cut: 0 }), bar(DARK, [s * 0.5, 0.75, 2.6], [s * 0.5, 0.8, 2.98], 0.09), bar(DARK, [s * 0.6, 0.85, -2.8], [s * 0.6, 1.05, -3.2], 0.1),
  ]),
  bar(DARK, [-0.95, 0.8, 2.96], [0.95, 0.8, 2.96], 0.12), bar(DARK, [-0.95, 1.05, -3.18], [0.95, 1.05, -3.18], 0.12), bar(DARK, [-0.6, 1.3, -3.14], [0.6, 1.3, -3.14], 0.08), block(HULL, [1.4, 0.44, 0.06], [0, 1.6, 2.76], { cut: 0.05 }), block(DARK, [0.4, 0.06, 0.05], [0, 1.7, 2.81], { cut: 0 }), ...stripes([0, 1.16, 2.78], 1.4, 0.14, 'z', 2),
]);
/** Its heavy machine gun, turning on the roof: a third as long as the car, fed from a drum. */
export const roofGun = () => join([
  tube(DARK, 0.38, 0.1, [0, 0.03, 0], 'y', 0.32, 14), bar(STEEL, [0, 0, 0], [0, 0.42, 0], 0.18), block(DARK, [0.22, 0.26, 1.15], [0, 0.56, -0.1], { cut: 0.05 }), block(SUIT, [0.16, 0.12, 0.9], [0, 0.73, -0.25], { cut: 0.03 }), tube(DARK, 0.1, 0.7, [0, 0.58, -0.95]), tube(STEEL, 0.05, 0.75, [0, 0.58, -1.62]), tube(DARK, 0.075, 0.2, [0, 0.58, -1.95]),
  tube(LIMB, 0.25, 0.3, [0.2, 0.42, -0.35], 'x', 0.25, 12), tube(DARK, 0.17, 0.33, [0.2, 0.42, -0.35], 'x', 0.17, 10), block(DARK, [0.14, 0.2, 0.36], [0, 0.5, 0.6], { cut: 0.03 }), bar(DARK, [-0.14, 0.5, 0.42], [-0.14, 0.64, 0.7], 0.06), bar(DARK, [0.14, 0.5, 0.42], [0.14, 0.64, 0.7], 0.06),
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
      const down = uv().y.oneMinus().clamp(0, 1), off = uv().x.sub(0.5).abs().mul(2), wide = down.mul(-0.55).add(0.8);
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
