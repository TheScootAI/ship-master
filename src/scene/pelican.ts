import * as T from 'three/webgpu';
import { Fn, attribute, float, mix, modelWorldMatrixInverse, mx_noise_float, normalWorld, positionGeometry, smoothstep, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../game/rng';
import { sunward } from './bots3d';
import { light, noise, toEye } from './daylight';
import { Press, crowd, faced, ownShade, plating, unshut, type Crowd } from './plating';

/**
 * The Pelican that brings vehicles, and the tools it is made with: cut plates, nose to -z, in meters. Every corner carries a
 * `skin`: its color, and then how glossy it is (0 to 1) or how brightly it glows (over 1).
 */
export type Skin = readonly [r: number, g: number, b: number, a: number];
export const HULL: Skin = [0.118, 0.106, 0.093, 0.4], DARK: Skin = [0.046, 0.044, 0.043, 0.3], SUIT: Skin = [0.098, 0.1, 0.104, 0.4], LIMB: Skin = [0.15, 0.152, 0.155, 0.45], PIT: Skin = [0.012, 0.013, 0.015, 0], STEEL: Skin = [0.27, 0.27, 0.265, 0.7];
export const BLUE: Skin = [0.03, 0.115, 0.34, 0.45], AMBER: Skin = [0.62, 0.37, 0.03, 0.3], GLASS: Skin = [0.02, 0.032, 0.045, 1], PALE: Skin = [0.165, 0.152, 0.137, 0.4], RUST: Skin = [0.2, 0.11, 0.07, 0.15], RED: Skin = [0.4, 0.03, 0.02, 0.4];
export const LAMP: Skin = [1, 0.93, 0.75, 6], TAIL: Skin = [1, 0.05, 0.02, 3.5], FIRE: Skin = [1, 0.42, 0.12, 5], TIRE: Skin = [0.028, 0.027, 0.026, 0.05], KHAKI: Skin = [0.17, 0.16, 0.125, 0.25], WARN: Skin = [1, 0.5, 0.05, 4];

export type P3 = [number, number, number];
export const flat = (g: T.BufferGeometry, skin: Skin): T.BufferGeometry => {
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
export type Slice = [z: number, waist: number, roof: number, floor: number, top: number, mid: number, low: number];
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
export const stripes = (at: P3, w: number, h: number, axis: 'x' | 'z', n = 4) => Array.from({ length: n }, (_, i) => {
  const t = (i + 0.5) / n - 0.5;
  return block(i % 2 ? DARK : AMBER, axis === 'x' ? [0.03, h / n, w] : [w, h / n, 0.03], [at[0], at[1] + t * h, at[2]], { cut: 0 });
});

/** Its own paint: cold grey, and the blue of the squadron on top. */
const GREY: Skin = [0.115, 0.13, 0.152, 0.45], GREY2: Skin = [0.096, 0.109, 0.128, 0.4], GREY3: Skin = [0.138, 0.152, 0.174, 0.45], SHADE: Skin = [0.066, 0.067, 0.07, 0.35], NAVY: Skin = [0.024, 0.09, 0.285, 0.5], NAVY2: Skin = [0.029, 0.106, 0.32, 0.5], BURNT: Skin = [0.075, 0.066, 0.062, 0.6];

/** Where the engines turn, and where the cannon hangs. */
export const ENGINE: P3 = [4.75, 1.15, 0.6];
export const CANNON: P3 = [0, -0.62, -6.2];
/** The nozzles, from the middle of an engine. */
export const NOZZLES: P3[] = [[0, -2.05, -0.52], [0, -2.05, 0.52]];

/** The body. The clamps hang from its belly, at 0. */
export function fuselage(): T.BufferGeometry {
  const press = new Press(new Rng(88)), HULLS: Skin[] = [GREY, GREY, GREY2, GREY3], BLUES: Skin[] = [NAVY, NAVY, NAVY2, [0.021, 0.078, 0.25, 0.45]], back: P3 = [0, 0, 1];
  // Armor in plates. The blue is painted over them, so it has the same gaps in it.
  press.face([0, 2.3, 0.05], [1, 0, 0], back, [0, 1, 0]).clad(2.5, 4.3, BLUES, { size: 1.5, thick: 0.035, gap: 0.03, holes: 0, dark: SHADE });
  press.face([0, 2.14, 3.55], [1, 0, 0], [0, -0.1, 1], [0, 1, 0]).clad(2, 2.2, BLUES, { size: 1.2, thick: 0.03, gap: 0.03, holes: 0, dark: SHADE });
  for (const s of [-1, 1]) {
    const side: P3 = [s, 0, 0];
    press.face([s * 2.62, 1.89, 0.6], [1, 0, 0], back, [0, 1, 0]).clad(2.1, 2.7, BLUES, { size: 1.1, thick: 0.03, gap: 0.03, holes: 0, dark: SHADE });
    press.face([s * 2.4, 0.98, -0.6], back, [0, 1, 0], side).clad(3.0, 0.62, HULLS, { size: 0.8, thick: 0.03, gap: 0.025, holes: 0.2, dark: SHADE });
    press.face([s * 1.9, 1.62, 1.8], back, [-s * 0.6, 1, 0], [s, 0.6, 0]).clad(3, 0.7, HULLS, { size: 0.9, thick: 0.03, gap: 0.03, holes: 0.12, dark: SHADE }); // shoulders
    press.face([s * 1.9, 0.62, 2.0], back, [-s * 0.45, -1, 0], [s, -0.45, 0]).clad(2.6, 0.7, HULLS, { size: 0.8, thick: 0.03, gap: 0.03, holes: 0.25, dark: SHADE });
    press.face([s * 1.62, -0.05, -4.3], [s * -0.36, 0, 1], [-s * 0.3, -1, 0], [s, -0.35, -0.35]).clad(1.5, 0.45, HULLS, { size: 0.6, thick: 0.025, gap: 0.025, holes: 0.1, dark: SHADE }); // cheeks of the nose
    press.face([s * 2.9, 1.18, 0.0], [1, 0, 0], back, [0, -1, 0]).clad(1.9, 1.9, [SHADE, GREY2], { size: 0.8, thick: 0.03, gap: 0.03, holes: 0.3, dark: PIT });
    press.face([s * 1.5, 1.475, 8.05], [1, 0, 0], back, [0, 1, 0]).clad(2.1, 1.0, BLUES, { size: 0.9, thick: 0.02, gap: 0.03, holes: 0, dark: SHADE });
    press.face([s * 2.97, 2.1, 8.25], [0, 0.16, 1], [s * 0.17, 1, 0.24], [s, -0.17, 0]).clad(0.95, 1.1, HULLS, { size: 0.7, thick: 0.02, gap: 0.03, holes: 0 }); press.plate(-0.3, 0.34, 0.6, 0.16, 0.02, 0.04, NAVY, 0.01);
    // Louvers behind the wing, and steps up to the cockpit.
    press.face([s * 2.9, 1.83, 2.2], [1, 0, 0], [0, -0.2, 1], [0, 1, 0]); for (let i = 0; i < 5; i++) press.plate(-0.9 + i * 0.37, -0.1, 0.26, 0.2, 0, 0.05, SHADE, 0.02);
    press.face([s * 1.97, 0.55, -2.9], back, [0, 1, 0], side); for (let i = 0; i < 3; i++) press.plate(-0.2, -0.5 + i * 0.32, 0.4, 0.05, 0, 0.12, SHADE, 0.01);
  }
  return join([
    press.done(),
    // Intakes: a lip, a dark throat and the first blades in it, on both sides behind the cockpit.
    ...both((s) => [hull(GREY3, [[-3.05, 0.34, 0.28, 0.28, 0.36, 0, -0.36], [-2.0, 0.36, 0.3, 0.3, 0.4, 0, -0.4]]).translate(s * 2.12, 1.02, 0), block(PIT, [0.5, 0.52, 0.06], [s * 2.12, 1.02, -3.07], { cut: 0.12 }), ...[-0.15, 0, 0.15].map((y) => block(STEEL, [0.46, 0.025, 0.05], [s * 2.12, 1.02 + y, -3.09], { cut: 0 })), block(AMBER, [0.03, 0.5, 0.1], [s * 2.48, 1.02, -2.9], { cut: 0 })]),
    // The frame of the canopy, proud of the glass, and a light on in there.
    ...both((s) => [bar(SHADE, [s * 0.47, 0.47, -7.08], [s * 0.77, 1.13, -5.12], 0.075), bar(SHADE, [s * 0.8, 1.19, -5], [s * 0.98, 1.99, -3.52], 0.085), bar(SHADE, [s * 1.33, 0.44, -5.08], [s * 0.8, 1.15, -5.06], 0.09), bar(SHADE, [s * 0.95, 0.05, -6.92], [s * 1.34, 0.42, -5.1], 0.07), bar(SHADE, [s * 0.5, 0.47, -7.08], [s * 0.94, 0.05, -6.92], 0.07)]), bar(SHADE, [-0.78, 1.15, -5.08], [0.78, 1.15, -5.08], 0.09), bar(SHADE, [0, 0.52, -7.12], [0, 2.02, -3.52], 0.07), bar(SHADE, [-0.47, 0.47, -7.1], [0.47, 0.47, -7.1], 0.07),
    // Nose and cockpit: a long wedge, low at the tip.
    hull(GREY, [[-8.4, 0.32, 0.2, 0.2, 0.05, -0.12, -0.36], [-7.2, 0.86, 0.5, 0.55, 0.42, -0.06, -0.55], [-5.2, 1.36, 0.8, 0.95, 1.05, 0.22, -0.62], [-3.4, 1.86, 1.08, 1.4, 1.95, 0.55, -0.8], [-2.5, 2.05, 1.25, 1.55, 2.08, 0.7, -0.7]]),
    // The back: shallow, so there is room for the cargo under it.
    hull(GREY, [[-2.5, 2.05, 1.4, 1.5, 2.15, 1.05, 0.08], [0.5, 2.2, 1.5, 1.6, 2.25, 1.1, 0.06], [3.4, 1.95, 1.25, 1.35, 2.08, 1.15, 0.22], [5.6, 1.1, 0.72, 0.75, 1.82, 1.25, 0.68], [8.6, 0.42, 0.3, 0.32, 1.55, 1.32, 1.05]]),
    // Canopy: dark panes between frames.
    ...both((s) => [
      plate(GLASS, [s * 0.06, 0.5, -7.12], [s * 0.47, 0.44, -7.05], [s * 0.76, 1.1, -5.15], [s * 0.06, 1.12, -5.2]), plate(GLASS, [s * 0.06, 1.18, -5.02], [s * 0.78, 1.16, -4.98], [s * 0.96, 1.96, -3.55], [s * 0.06, 2, -3.55]),
      plate(GLASS, [s * 0.62, 0.36, -6.95], [s * 0.93, 0.06, -6.9], [s * 1.31, 0.42, -5.2], [s * 0.89, 1.02, -5.15]), plate(GLASS, [s * 0.92, 1.07, -5], [s * 1.36, 0.45, -5], [s * 1.62, 0.78, -3.75], [s * 1.12, 1.82, -3.6]),
      block(AMBER, [0.05, 0.3, 0.12], [s * 0.98, -0.12, -6.7]), block(NAVY, [0.06, 0.34, 1.5], [s * 1.76, 0.4, -3.6], { turn: [0, s * 0.2, 0] }),
      // Side pods, intakes and a step in the belly.
      block(GREY3, [0.55, 0.95, 3.8], [s * 2.1, 0.98, -0.6], { front: [0.7, 0.8] }), block(SHADE, [0.5, 0.5, 0.2], [s * 1.35, 2.1, -2.6]), ...[0, 1, 2].map((i) => block(PIT, [0.08, 0.46, 0.5], [s * (1.2 + i * 0.16), 2.12, -2.55], { cut: 0 })),
      block(SHADE, [0.4, 0.55, 5.2], [s * 1.2, 0.1, 0.4]), block(STEEL, [0.16, 0.16, 5.4], [s * 0.98, -0.12, 0.4], { cut: 0.03 }), // the rails the clamps run on
      ...stripes([s * 2.39, 0.95, 0.75], 0.5, 0.7, 'x'),
      // Wing: a deep stub to the engine. Its blue skin runs on from the roof.
      block(GREY, [2.9, 0.62, 3.5], [s * 2.9, 1.5, 0.6], { top: [1, 0.84] }), block(NAVY, [2.75, 0.09, 2.85], [s * 2.62, 1.84, 0.6], { cut: 0.02 }), block(NAVY, [2.7, 0.09, 0.62], [s * 2.6, 1.68, -1.16], { cut: 0.02, turn: [-0.62, 0, 0] }), block(AMBER, [0.09, 0.1, 2.86], [s * 3.72, 1.845, 0.6], { cut: 0 }), tube(STEEL, 0.42, 0.9, [s * 4.05, 1.3, 0.6], 'x'),
      block(SHADE, [2.2, 0.12, 0.7], [s * 2.9, 1.17, 1.5]), block(SHADE, [2.4, 0.3, 0.1], [s * 2.9, 1.5, 2.36], { cut: 0.03 }),
      // What the landing gear folds into. It is only down where it lands: see `gear` in ferry.ts.
      block(SHADE, [0.66, 0.4, 2.3], [s * 1.25, -0.72, -2.3], { front: [0.8, 0.5], cut: 0.06 }), block(WARN, [0.3, 0.02, 0.05], [s * 1.25, -0.93, -1.3], { cut: 0 }), block(SHADE, [0.56, 0.4, 2.1], [s * 0.95, -0.06, 3.3], { front: [0.8, 0.6], cut: 0.06 }),
      // Tail: a cross plane with a tall fin at each end.
      block(GREY, [2.6, 0.2, 1.3], [s * 1.5, 1.36, 8.1], { front: [1, 0.8] }), block(NAVY, [1.5, 0.06, 0.9], [s * 1.6, 1.48, 8.1], { cut: 0.01 }),
      plate(GREY, [s * 2.82, 1.35, 7.2], [s * 2.82, 1.35, 8.9], [s * 3.12, 3.1, 9.25], [s * 3.12, 3.1, 8.5]), plate(GREY, [s * 2.62, 1.35, 8.9], [s * 2.62, 1.35, 7.2], [s * 3, 3.1, 8.5], [s * 3, 3.1, 9.25]),
      plate(GREY, [s * 2.82, 1.35, 7.2], [s * 3.12, 3.1, 8.5], [s * 3, 3.1, 8.5], [s * 2.62, 1.35, 7.2]), plate(GREY3, [s * 2.82, 1.35, 8.9], [s * 2.62, 1.35, 8.9], [s * 3, 3.1, 9.25], [s * 3.12, 3.1, 9.25]), plate(GREY3, [s * 3.12, 3.1, 8.5], [s * 3.12, 3.1, 9.25], [s * 3, 3.1, 9.25], [s * 3, 3.1, 8.5]),
      block(GREY, [0.18, 1.7, 1.2], [s * 2.62, 0.62, 8.2], { front: [1, 0.85], turn: [0, 0, s * -0.12] }), bar(NAVY, [s * 2.72, 1.36, 8.8], [s * 2.72, 1.36, 10.1], 0.09),
      block(SHADE, [0.2, 0.3, 0.12], [s * 2.74, 1.36, 8.94], { cut: 0.02 }), block(WARN, [0.1, 0.14, 0.05], [s * 2.74, 1.36, 9.02], { cut: 0 }),
    ]),
    // One blue roof from behind the cockpit to the tail, with a round hatch on it, and the engine-room vents you see from behind.
    block(NAVY, [2.7, 0.1, 4.6], [0, 2.25, 0], { cut: 0.02, front: [0.85, 1] }), block(NAVY, [2.3, 0.1, 2.5], [0, 2.1, 3.5], { cut: 0.02, front: [1.17, 1], turn: [0.1, 0, 0] }), block(NAVY, [1.2, 0.09, 2.6], [0, 1.83, 6], { cut: 0.02, front: [1.6, 1], turn: [0.1, 0, 0] }), block(AMBER, [2.72, 0.11, 0.09], [0, 2.255, 1.7], { cut: 0 }), tube(STEEL, 0.72, 0.16, [0, 2.33, -0.3], 'y', 0.6, 16), tube(AMBER, 0.5, 0.18, [0, 2.34, -0.3], 'y', 0.5, 16), tube(SHADE, 0.44, 0.2, [0, 2.34, -0.3], 'y', 0.4, 16),
    block(SHADE, [1.5, 0.5, 0.2], [0, 0.72, 5.35], { turn: [-0.35, 0, 0] }), ...[0, 1, 2].map((i) => block(PIT, [1.3, 0.08, 0.1], [0, 0.57 + i * 0.15, 5.48 - i * 0.05], { cut: 0 })),
    block(SHADE, [1.9, 0.2, 5], [0, 0.03, 0.4]), block(SHADE, [1.2, 0.5, 1.2], [0, -0.5, -4.9], { front: [0.8, 0.8] }), block(WARN, [0.14, 0.08, 0.14], [0, -0.1, 3.2], { cut: 0 }),
    bar(STEEL, [0, -0.2, -8.3], [0, -0.2, -9.6], 0.07),
  ]);
}

/** A nozzle, open below: petals and rings outside, and inside it glows more the deeper you look. */
function nozzle(x: number, y: number, z: number): T.BufferGeometry {
  const steel: Skin = [0.1, 0.092, 0.088, 0.7], blued: Skin = [0.085, 0.08, 0.11, 0.8], ring: Skin = [0.2, 0.19, 0.18, 0.7], n = 18, at: number[] = [], coat: number[] = [];
  const profile: [number, number, Skin][] = [[0.42, 0.42, steel], [0.45, 0.2, steel], [0.5, 0.19, ring], [0.5, 0.13, ring], [0.47, 0.12, steel], [0.46, -0.08, blued], [0.47, -0.16, blued], [0.41, -0.165, ring], [0.4, -0.08, [0.3, 0.09, 0.03, 0.9]], [0.36, 0.06, [0.7, 0.2, 0.05, 1.6]], [0.27, 0.16, [1, 0.42, 0.12, 3]], [0.13, 0.2, [1, 0.66, 0.35, 6]], [0, 0.2, [1, 0.72, 0.42, 7]]];
  const put = ([r, d, s]: [number, number, Skin], i: number) => { const a = (i / n) * Math.PI * 2, k = r * (i % 2 && s === blued ? 0.965 : 1); at.push(x + Math.cos(a) * k, y + d, z + Math.sin(a) * k); coat.push(...s); };
  for (let k = 0; k < profile.length - 1; k++) for (let i = 0; i < n; i++) { const a = profile[k], b = profile[k + 1]; put(a, i); put(a, i + 1); put(b, i + 1); put(a, i); put(b, i + 1); put(b, i); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.computeVertexNormals(); g.setAttribute('skin', new T.Float32BufferAttribute(coat, 4)); return g;
}

/** One engine, standing up as it does in a hover: a tall box, open at the top, with two nozzles under it. */
export function engine(s: 1 | -1): T.BufferGeometry {
  const out = s * 0.95, press = new Press(new Rng(12)), HULLS: Skin[] = [GREY, GREY, GREY2, GREY3];
  for (const f of [-1, 1]) {
    press.face([0, 0.62, f * 1.415], [1, 0, 0], [0, 1, -0.035 * f], [0, 0, f]).clad(1.02, 2.5, HULLS, { size: 0.8, thick: 0.03, gap: 0.03, holes: 0, dark: SHADE });
    press.face([f * 0.865, 0.6, 0], [0, 0, 1], [0, 1, 0], [f, 0.02, 0]).clad(2.1, 2.4, HULLS, { size: 0.95, thick: 0.035, gap: 0.03, holes: f === s ? 0.1 : 0.3, dark: SHADE });
    press.face([0, -2.2, f * 1.42], [1, 0, 0], [0, 1, 0], [0, -0.1, f]).clad(0.7, 0.8, [BURNT, GREY2], { size: 0.5, thick: 0.025, gap: 0.03, holes: 0.1, dark: SHADE });
  }
  return join([
    press.done(),
    block(GREY, [1.75, 3.1, 2.9], [0, 0.75, 0], { cut: 0.32, top: [0.94, 0.92] }), block(SHADE, [1.5, 0.5, 2.5], [0, 2.4, 0], { cut: 0.28, top: [0.84, 0.84] }), block(PIT, [0.95, 0.06, 1.75], [0, 2.67, 0], { cut: 0.1 }), ...[-1, 0, 1].map((i) => block(STEEL, [0.95, 0.12, 0.06], [0, 2.67, i * 0.46], { cut: 0 })),
    block(GREY3, [0.1, 2, 1.9], [out * 0.96, 0.85, 0], { cut: 0.2 }), block(SHADE, [0.06, 0.4, 0.4], [out * 1.03, 0.9, 0.15], { cut: 0.03 }), block(AMBER, [0.07, 0.24, 0.24], [out * 1.04, 0.9, 0.15], { cut: 0.02 }),
    block(NAVY, [1.05, 1.15, 0.09], [0, 0.95, 1.46], { cut: 0.12 }), block(NAVY, [1.05, 1.15, 0.09], [0, 0.95, -1.46], { cut: 0.12 }), block(SHADE, [0.5, 0.75, 0.12], [0, 0.95, 1.48], { cut: 0.08 }), block(SHADE, [0.5, 0.75, 0.12], [0, 0.95, -1.48], { cut: 0.08 }), block(AMBER, [1.4, 0.07, 0.08], [0, -0.05, 1.46], { cut: 0 }),
    // A long skirt in front and one behind. The nozzles sit deep between them.
    block(SHADE, [1.4, 1.1, 2.2], [0, -1.3, 0], { cut: 0.12 }), block(PIT, [1.2, 0.1, 1.9], [0, -1.86, 0], { cut: 0 }),
    ...[-1, 1].flatMap((f) => [hull(GREY, [[f * 1.42, 0.78, 0.8, 0.44, -0.7, -1.7, -2.95], [f * 1.05, 0.7, 0.76, 0.36, -0.7, -1.7, -2.8]]), block(NAVY, [0.8, 0.12, 0.06], [0, -0.98, f * 1.44], { cut: 0 }), block(SHADE, [0.5, 0.9, 0.05], [0, -1.7, f * 1.43], { cut: 0.06, top: [1.3, 1] })]),
    ...NOZZLES.flatMap(([x, y, z]) => [nozzle(x, y, z)]),
  ]);
}

/** The chin turret. It turns on the spot. */
export const cannon = () => join([
  tube(SHADE, 0.42, 0.34, [0, 0.1, 0], 'y', 0.5, 14), block(GREY, [0.62, 0.46, 1.1], [0, -0.2, -0.1], { front: [0.7, 0.75] }), block(SHADE, [0.3, 0.34, 0.5], [0.44, -0.18, 0.05]),
  tube(STEEL, 0.1, 2.3, [0, -0.22, -1.6]), tube(SHADE, 0.16, 0.6, [0, -0.22, -0.85]), tube(SHADE, 0.15, 0.32, [0, -0.22, -2.7]), tube(PIT, 0.08, 0.02, [0, -0.22, -2.87]),
]);

/** What holds the cargo: a frame on cables, with the top of it at 0. The four plates open when it lets go. */
export const frame = (wide: number, long: number) => join([
  ...both((s) => [block(DARK, [0.26, 0.24, long + 0.5], [s * (wide / 2 - 0.1), -0.14, 0], { cut: 0.05 }), block(STEEL, [0.34, 0.12, 0.5], [s * (wide / 2 - 0.1), 0.02, long / 2 - 0.1]), block(STEEL, [0.34, 0.12, 0.5], [s * (wide / 2 - 0.1), 0.02, -long / 2 + 0.1])]),
  ...[-1, 1].flatMap((f) => [block(DARK, [wide, 0.2, 0.3], [0, -0.14, f * (long / 2 - 0.2)], { cut: 0.04 }), block(WARN, [0.14, 0.1, 0.1], [0, -0.02, f * (long / 2)], { cut: 0 })]),
]);
export const clamp = () => join([
  block(PALE, [0.2, 1.7, 1.25], [0, -0.85, 0], { cut: 0.08 }), block(DARK, [0.24, 0.9, 0.7], [0, -0.8, 0], { cut: 0.05 }), block(HULL, [0.5, 0.2, 1.25], [0, -1.68, 0], { cut: 0.05 }), ...stripes([0.12, -1.45, 0], 1.2, 0.34, 'x', 3), ...stripes([-0.12, -1.45, 0], 1.2, 0.34, 'x', 3), bar(STEEL, [0, 0.1, -0.5], [0, 0.1, 0.5], 0.2),
]);

/** The steel of it, cut once: three places fly one. */
const cut = (() => { let k: { body: T.BufferGeometry; pods: T.BufferGeometry[]; gun: T.BufferGeometry; round: Crowd; about: Crowd } | null = null; return () => { if (!k) { const body = fuselage(), pods = [engine(1), engine(-1)]; k = { body, pods, gun: cannon(), round: crowd([body], 0.17), about: crowd(pods, 0.11) }; } return k; }; })();

/**
 * Its paint in daylight: plates with real gaps, dirt that runs back with the wind, bare metal where hands and boots and
 * branches get at it, soot and blued steel around the nozzles, and glass with the sky in it.
 */
function livery(near: Crowd, power: T.Node<'float'>, hot: boolean): T.MeshBasicNodeMaterial {
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, transparent: true, forceSinglePass: true }); // solid, but drawn along with the see-through things, so it can go on top of the marks on the ground
  m.fragmentNode = Fn(() => {
    const skin = attribute<'vec4'>('skin', 'vec4'), p = positionGeometry, face = faced(), k = plating(6.2, smoothstep(0.98, 0.9, skin.a.min(1)).mul(0.36), 0.45), eye = toEye(), gloss = skin.a.min(1), glass = smoothstep(0.96, 0.99, gloss).mul(smoothstep(1.1, 1.05, skin.a)), glow = smoothstep(1.2, 1.6, skin.a);
    const patch = noise(face, 7.3), streak = noise(hot ? face.mul(vec2(1, 0.16)) : face.mul(vec2(1, 1)).mul(vec2(0.18, 1)), 1.5).g, speck = noise(face, 0.62).r;
    const open = unshut(near), gap = open.mul(k.open), own = modelWorldMatrixInverse.mul(vec4(sunward, 0)).xyz.normalize(), sun = sunward, plain = normalWorld.dot(sun), tilt = k.normal.dot(sun).div(plain.max(0.12)).clamp(0, 1.7);
    const grime = patch.r.mul(0.3).add(streak.mul(0.42)).add(0.62), dirt = smoothstep(0.62, 0.2, gap.add(speck.sub(0.5).mul(0.3))).mul(0.55), wear = smoothstep(0.66, 0.76, k.tone.add(speck.sub(0.5).mul(0.42)).add(patch.g.sub(0.5).mul(0.25))).mul(smoothstep(0.02, 0.08, skin.g));
    const soot = hot ? smoothstep(-0.7, -3.1, p.y.add(streak.sub(0.5).mul(2.2))).mul(0.72) : smoothstep(3.4, 7.5, p.z.add(streak.sub(0.5).mul(3))).mul(0.3);
    const coat = mix(mix(mix(skin.rgb.mul(k.tone.mul(0.7).add(0.68)).mul(grime), vec3(0.3, 0.295, 0.285), wear.mul(0.55)), vec3(0.055, 0.045, 0.035), dirt), vec3(0.03, 0.028, 0.027), soot);
    const n = mix(k.normal, normalWorld, glass), back = eye.negate().reflect(n), rim = n.dot(eye).abs().oneMinus().max(0).pow(4), sky = mix(vec3(0.17, 0.14, 0.11), vec3(0.6, 0.68, 0.78), smoothstep(-0.2, 0.4, back.y)), spark = vec3(4.2, 2.95, 1.75).mul(n.dot(sun.add(eye).normalize()).max(0).pow(mix(float(34), float(320), glass))).mul(ownShade(near, own));
    const lit = coat.mul(light(ownShade(near, own).mul(tilt)).mul(gap.mul(0.5).add(0.5))).add(spark.mul(mix(float(0.24), float(1.6), glass)).mul(gloss).mul(soot.oneMinus())).add(sky.mul(rim.mul(0.55).add(0.05).add(glass.mul(0.38))).mul(gloss).mul(gap).mul(soot.mul(0.7).oneMinus()));
    return vec4(mix(lit, skin.rgb.mul(skin.a).mul(power), glow), 1);
  })();
  return m;
}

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
    const { body, pods, gun, round, about } = cut(), paint = livery(round, this.lamps, false), engines = livery(about, this.lamps, true);
    this.group.add(new T.Mesh(body, paint));
    this.gun.position.set(...CANNON);
    this.gun.rotation.order = 'YXZ';
    this.gun.add(new T.Mesh(gun, engines));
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
      e.add(new T.Mesh(pods[s > 0 ? 0 : 1], engines));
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

  /** Another paint for a place with another light. It gets to know how crowded every part is. */
  dress(make: (near: Crowd) => T.Material): void {
    const { body, pods, round, about } = cut(), a = make(round), b = make(about);
    this.group.traverse((o) => { if (o instanceof T.Mesh && o.geometry.getAttribute('skin')) o.material = o.geometry === body ? a : pods.includes(o.geometry) ? b : a; });
  }

  /** `hover` is 1 with the engines pointing down and 0 with them pointing back. `lean` tips the left and right one apart. `push` is how hard they burn, about 1. */
  pose(hover: number, lean: number, push: number): void {
    this.engines.forEach((e, i) => { e.rotation.x = -(1 - hover) * 1.32 + lean * (i ? -1 : 1); });
    for (const f of this.flames) f.scale.y = 0.55 + 0.6 * push;
    this.thrust.value = 0.55 + 0.5 * push;
  }
}
