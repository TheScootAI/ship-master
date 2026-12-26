import * as T from 'three/webgpu';
import { Fn, attribute, float, mix, normalLocal, positionGeometry, smoothstep, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mottle } from './daylight';

/**
 * Eagle-1's own jet, the one plane of the whole game: a long wedge of a nose with a rotary
 * cannon under a yellow cap, two fat engines on its shoulders, straight wings that fold at
 * a hinge, and a third one that points down. Shape and sizes measured from the Helldivers
 * Wiki's pictures of the Eagle. In meters: nose to -z, up is +y, the right wing at +x.
 *
 * Every corner carries a `skin`: its color, then how glossy it is (0 to 1), or how brightly
 * it glows (over 1), and a `wear`: how much of the paint is chipped off there.
 */
type P3 = readonly [number, number, number];
type Skin = readonly [r: number, g: number, b: number, a: number];
const HULL: Skin = [0.036, 0.041, 0.053, 0.5], DEEP: Skin = [0.022, 0.025, 0.032, 0.35], PLATE: Skin = [0.05, 0.057, 0.072, 0.5], STEEL: Skin = [0.3, 0.31, 0.33, 0.85], PALE: Skin = [0.24, 0.235, 0.265, 0.4], WHITE: Skin = [0.46, 0.47, 0.5, 0.3];
const YELLOW: Skin = [0.4, 0.262, 0.022, 0.35], PIT: Skin = [0.006, 0.006, 0.008, 0.05], BLADE: Skin = [0.12, 0.125, 0.135, 0.8], GLASS: Skin = [0.3, 0.33, 0.38, 1], HOT: Skin = [1, 0.42, 0.12, 4];

/** The span, tip to tip. */
export const SPAN = 13;
/** One wing seen from below, on the right side. It is `thick` through at the root and thins out toward the tip. No droop. */
export const WING = { y: 0.17, thick: 0.3, root: { x: 2.05, front: -1.35, back: 1.25 }, tip: { x: 6.5, front: -0.4, back: 1.06, thick: 0.13 } } as const;
/** The wings turn here to fold down in the bay. The axis runs along z. */
export const HINGE = { x: 1.95, y: 0.17 } as const;
/** Middle of the two nozzles, and how wide the hole is. */
export const NOZZLE = { x: 1.17, y: 1.13, z: 4.55, radius: 0.45 } as const;
/** Where things hang under a wing: the middle of a load is a little below. On the right; the left one is its mirror. */
export const MOUNTS: P3[] = [[2.75, 0.02, 0], [3.65, 0.04, 0.05], [4.55, 0.06, 0.15], [5.45, 0.08, 0.25]];
/** Its outline from above, right half, nose to tail. */
export const SHADOW: [number, number][] = [[0, -5.95], [0.4, -5.7], [0.72, -3.6], [1, -1.9], [1.7, -1.5], [2.1, -1.45], [6.5, -0.4], [6.5, 1.06], [2.1, 1.3], [1.8, 1.7], [1.8, 3.1], [1.65, 4.55], [0.7, 4.55], [0.5, 3.2], [0, 4.1]];

const dress = (g: T.BufferGeometry, skin: Skin, wear: number | ((x: number, y: number, z: number) => number), smooth = false): T.BufferGeometry => {
  const f = g.index ? g.toNonIndexed() : g;
  f.deleteAttribute('uv');
  if (!smooth) f.computeVertexNormals(); // hard edges, like folded metal
  const p = f.attributes.position, s = new Float32Array(p.count * 4), w = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) { s.set(skin, i * 4); w[i] = typeof wear === 'number' ? wear : wear(p.getX(i), p.getY(i), p.getZ(i)); }
  f.setAttribute('skin', new T.BufferAttribute(s, 4));
  f.setAttribute('wear', new T.BufferAttribute(w, 1));
  return f;
};
const join = (parts: T.BufferGeometry[]) => mergeGeometries(parts)!;
/** The same thing on the left. */
const mirrored = (g: T.BufferGeometry): T.BufferGeometry => {
  const f = g.clone();
  for (const name of ['position', 'normal']) { const a = f.attributes[name]; for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i)); }
  for (const a of Object.values(f.attributes) as T.BufferAttribute[]) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) { const q = a.getComponent(i + 1, k); a.setComponent(i + 1, k, a.getComponent(i + 2, k)); a.setComponent(i + 2, k, q); }
  return f;
};
const both = (parts: T.BufferGeometry[]) => { const g = join(parts); return [g, mirrored(g)]; };
/** Four-cornered faces, each with its own chipping at the corners. `middle` is somewhere inside, so they can all be turned to face out. */
function faces(quads: P3[][], skin: Skin, wear: number | ((x: number, y: number, z: number) => number), middle: (p: T.Vector3) => T.Vector3): T.BufferGeometry {
  const out: number[] = [], [a, b, c, m] = [0, 1, 2, 3].map(() => new T.Vector3());
  for (const q of quads) for (let i = 1; i < q.length - 1; i++) {
    a.set(...q[0]); b.set(...q[i]); c.set(...q[i + 1]);
    m.copy(a).add(b).add(c).divideScalar(3);
    const n = b.clone().sub(a).cross(c.clone().sub(a)), back = n.dot(m.sub(middle(m.clone()))) < 0;
    out.push(...a.toArray(), ...(back ? c : b).toArray(), ...(back ? b : c).toArray());
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(out, 3));
  return dress(g, skin, wear);
}
/** A mark lying on a surface: its corners in order, facing `way`. */
const mark = (skin: Skin, way: P3, ...c: P3[]) => faces([c], skin, 0.12, (p) => p.sub(new T.Vector3(...way)));
/** A box from one corner to the other, with its long edges cut. */
function box(skin: Skin, wear: number, [x0, y0, z0]: P3, [x1, y1, z1]: P3, cut = 0.04): T.BufferGeometry {
  const w = (x1 - x0) / 2, h = (y1 - y0) / 2, c = Math.min(cut, w * 0.45, h * 0.45);
  const s = new T.Shape(([[w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c], [-w + c, -h]] as const).map(([x, y]) => new T.Vector2(x, y)));
  return dress(new T.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false }).translate(x0 + w, y0 + h, z0), skin, wear);
}
/** Round, along z, through [z, radius] steps. */
const round = (skin: Skin, wear: number, steps: [number, number][], x: number, y: number, sides = 28, smooth = true) => {
  const parts = steps.slice(1).map((to, i) => { // each step on its own, so the edges between them stay sharp
    const [z0, r0] = steps[i], [z1, r1] = to;
    return dress(new T.CylinderGeometry(r1, r0, Math.max(1e-4, Math.abs(z1 - z0)), sides, 1, true).rotateX(Math.PI / 2).scale(1, 1, z1 < z0 ? -1 : 1).translate(x, y, (z0 + z1) / 2), skin, wear, smooth);
  });
  return join(parts);
};
const disc = (skin: Skin, x: number, y: number, z: number, r: number, sides = 24, wear = 0) => dress(new T.CircleGeometry(r, sides).rotateY(Math.PI).translate(x, y, z), skin, wear);

/** A slice through the body: how far along, then [half width, height] at the roof, the shoulder, the waist and the floor. `lean` pushes the top back. */
interface Slice { z: number; at: [number, number][]; lean?: number }
const corner = ({ z, at, lean = 0 }: Slice, k: number, s = 1): P3 => [s * at[k][0], at[k][1], z + lean * (at[k][1] - at.at(-1)![1])];
function hull(skin: Skin, slices: Slice[], wear: number): T.BufferGeometry {
  const n = slices[0].at.length, quads: P3[][] = [];
  const ring = (s: Slice) => [...s.at.map((_, k) => corner(s, k)), ...s.at.map((_, k) => corner(s, n - 1 - k, -1))];
  const rings = slices.map(ring);
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n * 2; k++) quads.push([rings[i][k], rings[i][(k + 1) % (n * 2)], rings[i + 1][(k + 1) % (n * 2)], rings[i + 1][k]]);
  quads.push(rings[0], rings.at(-1)!);
  const z0 = slices[0].z, z1 = slices.at(-1)!.z;
  return faces(quads, skin, wear, (p) => {
    const at = slices.reduce((a, b) => (Math.abs(b.z - p.z) < Math.abs(a.z - p.z) ? b : a)).at;
    return new T.Vector3(0, (at[0][1] + at.at(-1)![1]) / 2, Math.min(z1 - 0.12, Math.max(z0 + 0.12, p.z)));
  });
}
/** A patch on one side face of a hull, from slice `a` to `b`: `u` along it and `v` from corner k down to the next one, both 0 to 1. */
function patch(skin: Skin, a: Slice, b: Slice, k: number, uv: [number, number][], lift = 0.012): T.BufferGeometry {
  const [p, q, r, s] = [corner(a, k), corner(b, k), corner(a, k + 1), corner(b, k + 1)].map((v) => new T.Vector3(...v));
  const way = q.clone().sub(p).cross(r.clone().sub(p)).normalize();
  if (way.x < 0) way.negate();
  const at = ([u, v]: [number, number]): P3 => p.clone().lerp(q, u).lerp(r.clone().lerp(s, u), v).addScaledVector(way, lift).toArray();
  return mark(skin, way.toArray(), ...uv.map(at));
}
const area = (u0: number, u1: number, v0: number, v1: number): [number, number][] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

/** A wing lying flat, out along +x: [out, front, back, half its thickness]. */
type Rib = [x: number, front: number, back: number, half: number];
const CHORD = [[0, 0.12], [0.04, 0.55], [0.13, 0.9], [0.4, 1], [0.74, 0.86], [0.97, 0.3], [1, 0.12]];
function wing(root: Rib, tip: Rib): T.BufferGeometry[] {
  const rib = (q: number): Rib => root.map((v, i) => v + (tip[i] - v) * q) as Rib;
  const deep = (c: number) => { const i = Math.max(1, CHORD.findIndex(([a]) => a >= c)), [a, h] = CHORD[i - 1], [b, k] = CHORD[i]; return h + ((k - h) * (c - a)) / (b - a); };
  const on = (q: number, c: number, side: number, lift = 0): P3 => { const [x, f, b, h] = rib(q); return [x, side * (h * deep(c) + lift), f + (b - f) * c]; };
  const quads: P3[][] = [];
  for (const [q0, q1] of [[0, 0.33], [0.33, 0.66], [0.66, 1]]) for (let i = 1; i < CHORD.length; i++) for (const s of [1, -1]) quads.push([on(q0, CHORD[i - 1][0], s), on(q1, CHORD[i - 1][0], s), on(q1, CHORD[i][0], s), on(q0, CHORD[i][0], s)]);
  quads.push(CHORD.flatMap(([c]) => [on(1, c, 1)]).concat(CHORD.slice().reverse().map(([c]) => on(1, c, -1))));
  const lead = (x: number, _y: number, z: number) => { const [, f, b] = rib((x - root[0]) / (tip[0] - root[0])), c = (z - f) / (b - f); return c < 0.05 ? 0.95 : c < 0.2 ? 0.45 : c > 0.9 ? 0.5 : 0.2; };
  const slab = (skin: Skin, q0: number, q1: number, c0: number, c1: number, s: number, lift = 0.012) => mark(skin, [0, s, 0], on(q0, c0, s, lift), on(q1, c0, s, lift), on(q1, c1, s, lift), on(q0, c1, s, lift));
  const parts = [faces(quads, HULL, lead, (p) => new T.Vector3(p.x, 0, p.z))];
  for (const s of [1, -1]) parts.push(
    slab(PLATE, 0.05, 0.42, 0.16, 0.46, s, 0.006), slab(DEEP, 0.44, 0.93, 0.15, 0.6, s, 0.006), slab(PLATE, 0.06, 0.4, 0.5, 0.7, s, 0.006), // skins
    slab(DEEP, 0.05, 0.93, 0.725, 0.738, s), slab(DEEP, 0.425, 0.432, 0.1, 0.97, s, 0.014), slab(DEEP, 0.935, 0.942, 0.08, 0.97, s, 0.014), slab(DEEP, 0.05, 0.93, 0.138, 0.146, s), // gaps between them
    slab(YELLOW, 0.44, 0.93, 0.9, 0.985, s), slab(PLATE, 0.44, 0.93, 0.745, 0.895, s), // the flap
    slab(STEEL, 0.47, 0.88, 0.655, 0.685, s, 0.022), ...[0.5, 0.68, 0.85].map((q) => slab(STEEL, q, q + 0.018, 0.63, 0.77, s, 0.028)), // the rod that moves it
    slab(WHITE, 0.955, 0.985, 0.3, 0.6, s), slab(WHITE, 0.03, 0.1, 0.18, 0.3, s), slab(YELLOW, 0.88, 0.915, 0.18, 0.24, s),
  );
  // A tube along the tip, with a probe that sticks out in front.
  const [x, f, b, h] = tip, r = h + 0.055;
  parts.push(round(DEEP, 0.7, [[f - 0.1, 0], [f - 0.1, r * 0.8], [f - 0.02, r], [b + 0.05, r], [b + 0.1, r * 0.75], [b + 0.1, 0]], x, 0, 12), round(PLATE, 0.3, [[f - 0.62, 0.045], [f - 0.08, 0.05]], x, 0, 10), round(YELLOW, 0.3, [[f - 0.68, 0.052], [f - 0.6, 0.052]], x, 0, 10), round(WHITE, 0.1, [[f - 0.86, 0], [f - 0.83, 0.045], [f - 0.68, 0.055]], x, 0, 10));
  return parts;
}

/** A rail with four claws for one load, on the underside. */
const rack = ([x, y, z]: P3) => [box(DEEP, 0.4, [x - 0.07, y - 0.16, z - 0.55], [x + 0.07, y + 0.02, z + 0.55], 0.03), ...[-0.36, 0.36].flatMap((k) => [-1, 1].map((s) => box(STEEL, 0.3, [x + s * 0.1 - 0.03, y - 0.2, z + k - 0.05], [x + s * 0.1 + 0.03, y - 0.08, z + k + 0.05], 0.01)))];

const NOSE: Slice[] = [
  { z: -5.62, at: [[0.24, 0.5], [0.36, 0.42], [0.42, 0.18], [0.24, -0.04]] },
  { z: -3.55, at: [[0.36, 0.77], [0.56, 0.64], [0.7, 0.22], [0.42, -0.34]] },
];
const BODY: Slice[] = [
  { z: -3.55, at: [[0.42, 0.82], [0.68, 0.68], [0.82, 0.24], [0.5, -0.46]], lean: 0.12 },
  { z: -2.45, at: [[0.44, 0.9], [0.8, 0.74], [0.96, 0.28], [0.6, -0.6]] },
  { z: -0.9, at: [[0.5, 0.96], [0.9, 0.8], [1.04, 0.3], [0.68, -0.66]] },
  { z: 0.1, at: [[0.5, 0.96], [0.88, 0.8], [1.04, 0.3], [0.68, -0.65]] },
  { z: 0.62, at: [[0.42, 0.7], [0.62, 0.52], [1.02, 0.24], [0.67, -0.64]] }, // cut away under the engines
  { z: 1.7, at: [[0.42, 0.7], [0.62, 0.52], [0.98, 0.22], [0.64, -0.6]] },
  { z: 3.1, at: [[0.4, 0.92], [0.6, 0.76], [0.7, 0.36], [0.42, -0.12]] },
  { z: 4.1, at: [[0.2, 0.78], [0.3, 0.68], [0.34, 0.48], [0.2, 0.3]] },
];
const HUMP: Slice[] = [
  { z: -1.5, at: [[0.36, 1.42], [0.62, 1.16], [0.84, 0.82]], lean: 1.15 },
  { z: 0.1, at: [[0.44, 1.46], [0.64, 1.24], [0.84, 0.8]] },
  { z: 0.62, at: [[0.4, 1.45], [0.52, 1.25], [0.56, 0.6]] },
  { z: 1.8, at: [[0.38, 1.38], [0.5, 1.18], [0.55, 0.6]] },
  { z: 3.3, at: [[0.24, 1.05], [0.36, 0.96], [0.5, 0.7]] },
];
/** The canopy: from its front edge on the nose, up and back to the yellow frame. */
const COCKPIT: Slice[] = [{ z: -2.75, at: [[0.2, 0.95], [0.5, 0.84]] }, { z: -1.52, at: [[0.35, 1.41], [0.83, 0.83]], lean: 1.15 }];

function body(): T.BufferGeometry {
  const [n0, n1] = NOSE, [b0, b1, b2, b3] = BODY, [, , , h3, h4] = HUMP, [c0, c1] = COCKPIT;
  const side = [
    // Nose: bare plates along the flank, a tag on top, and a vent where it gets wider.
    patch(PALE, n0, n1, 1, area(0.06, 0.86, 0.12, 0.42)), patch(PALE, n0, n1, 1, area(0.14, 0.7, 0.5, 0.76)), patch(DEEP, n0, n1, 1, area(0.42, 0.45, 0.08, 0.8), 0.018), patch(DEEP, n0, n1, 1, area(0.68, 0.7, 0.08, 0.8), 0.018),
    patch(WHITE, n0, n1, 0, area(0.3, 0.42, 0.25, 0.7)), patch(DEEP, n0, n1, 2, area(0.1, 0.9, 0.12, 0.3)), patch(WHITE, n0, n1, 2, area(0.55, 0.66, 0.45, 0.6)),
    patch(PIT, b0, b1, 1, area(0.02, 0.2, 0.1, 0.95)), ...Array.from({ length: 7 }, (_, i) => patch(STEEL, b0, b1, 1, area(0.03, 0.18, 0.13 + i * 0.12, 0.17 + i * 0.12), 0.035)),
    patch(WHITE, b0, b1, 0, area(0, 0.025, 0, 1), 0.02), patch(WHITE, b0, b1, 1, area(0, 0.018, 0, 1), 0.02), patch(YELLOW, b0, b1, 2, [[0.03, 0.1], [0.3, 0.1], [0.03, 0.5]], 0.02),
    ...[0.42, 0.58, 0.74].map((u) => patch(PIT, b0, b1, 1, area(u, u + 0.05, 0.25, 0.75), 0.015)), // gun ports
    patch(PLATE, b1, b2, 1, area(0.05, 0.9, 0.12, 0.88), 0.008), patch(YELLOW, b1, b2, 1, [[0.6, 0.35], [0.74, 0.5], [0.6, 0.65]], 0.016), patch(WHITE, b1, b2, 1, area(0.1, 0.3, 0.7, 0.78), 0.016),
    patch(PLATE, b1, b2, 2, area(0.08, 0.92, 0.1, 0.85), 0.008), patch(PLATE, b2, b3, 2, area(0.05, 0.95, 0.35, 0.9), 0.008), patch(WHITE, b1, b2, 2, area(0.15, 0.24, 0.6, 0.75), 0.016),
    // Canopy: four panes in a dark frame, with a yellow band behind it.
    patch(GLASS, c0, c1, 0, area(0.16, 0.66, 0.06, 0.47), 0.02), patch(GLASS, c0, c1, 0, area(0.7, 0.96, 0.06, 0.47), 0.02), patch(GLASS, c0, c1, 0, area(0.3, 0.66, 0.53, 0.94), 0.02), patch(GLASS, c0, c1, 0, area(0.7, 0.96, 0.53, 0.94), 0.02),
    patch(YELLOW, HUMP[0], HUMP[1], 0, area(0.02, 0.09, 0, 1), 0.016), patch(YELLOW, HUMP[0], HUMP[1], 1, area(0.02, 0.09, 0, 1), 0.016),
    patch(PLATE, h3, h4, 1, area(0.05, 0.6, 0.1, 0.8), 0.01), ...[0.2, 0.3, 0.4].map((u) => patch(WHITE, HUMP[0], HUMP[1], 0, area(u, u + 0.04, 0.2, 0.8), 0.016)),
    // Shoulder: a thick plate from the body out to the hinge.
    faces([
      [[0.8, 0.42, -1.95], [1.72, 0.3, -1.4], [1.72, 0.3, 1.45], [0.8, 0.42, 2.3]], [[0.8, -0.2, -1.8], [1.72, 0, -1.3], [1.72, 0, 1.4], [0.8, -0.2, 2.2]],
      [[0.8, 0.42, -1.95], [1.72, 0.3, -1.4], [1.72, 0.18, -1.52], [0.8, 0.2, -2.15]], [[0.8, 0.2, -2.15], [1.72, 0.18, -1.52], [1.72, 0, -1.3], [0.8, -0.2, -1.8]], [[0.8, 0.42, 2.3], [1.72, 0.3, 1.45], [1.72, 0, 1.4], [0.8, -0.2, 2.2]],
    ], HULL, 0.3, (p) => new T.Vector3(p.x * 0.96, 0.12, Math.max(-1.2, Math.min(1.2, p.z)))),
    mark(PLATE, [0, 1, 0], [1.1, 0.395, -1.5], [1.62, 0.325, -1.2], [1.62, 0.325, 0.1], [1.1, 0.395, 0.1]), mark(PLATE, [0, 1, 0], [1.1, 0.395, 0.2], [1.62, 0.325, 0.2], [1.62, 0.325, 1.25], [1.1, 0.395, 1.6]),
    mark(PLATE, [0, -1, 0], [1.1, -0.152, -1.4], [1.62, -0.035, -1.1], [1.62, -0.035, 1.2], [1.1, -0.152, 1.6]), mark(YELLOW, [0, -1, 0], [1.2, -0.14, -0.3], [1.5, -0.075, -0.3], [1.5, -0.075, -0.22], [1.2, -0.14, -0.22]),
    // The hinge: a long worn box, open at the front, with a turning head beside it.
    box(PLATE, 0.8, [1.7, -0.1, -1.62], [2.2, 0.44, 1.35], 0.1), box(STEEL, 0.5, [1.74, 0.4, -1.4], [2.16, 0.465, 0.3], 0.03), box(PLATE, 0.6, [1.78, 0.4, 0.45], [2.12, 0.455, 1.2], 0.03),
    ...box4(1.7, -0.1, 2.2, 0.44, -1.66), mark(PIT, [0, 0, -1], [1.76, -0.04, -1.63], [2.14, -0.04, -1.63], [2.14, 0.38, -1.63], [1.76, 0.38, -1.63]), ...[0, 1, 2, 3, 4].map((i) => box(PALE, 0.3, [1.76, 0 + i * 0.078, -1.65], [2.14, 0.03 + i * 0.078, -1.6], 0.005)),
    round(PLATE, 0.6, [[-1.35, 0], [-1.35, 0.17], [-1.75, 0.17], [-1.75, 0.2], [-1.84, 0.2]], 1.5, 0.16, 18), round(YELLOW, 0.3, [[-1.84, 0.205], [-1.92, 0.205]], 1.5, 0.16, 18), round(STEEL, 0.4, [[-1.92, 0.19], [-2.1, 0.15], [-2.24, 0.06], [-2.24, 0]], 1.5, 0.16, 18),
    box(STEEL, 0.4, [1.55, 0.05, -1.55], [1.8, 0.27, -1.42], 0.03),
    // Between the body and the engine.
    box(PLATE, 0.4, [0.55, 0.78, 1.15], [1.3, 0.98, 3.1], 0.06), box(DEEP, 0.3, [0.5, 1, 1.4], [0.7, 1.25, 2.8], 0.04),
    ...engine(),
  ];
  return join([
    hull(HULL, NOSE, 0.35), hull(HULL, BODY, 0.25), hull(HULL, HUMP, 0.3), hull(DEEP, COCKPIT, 0.3), ...both(side),
    mark(PLATE, [0, 1, 0], [-0.28, 1.465, 0.72], [0.28, 1.465, 0.72], [0.26, 1.405, 1.7], [-0.26, 1.405, 1.7]), mark(DEEP, [0, 1, 0], [-0.17, 1.462, 0.95], [0.17, 1.462, 0.95], [0.16, 1.438, 1.35], [-0.16, 1.438, 1.35]), mark(YELLOW, [0, 1, -0.4], [-0.35, 1.43, -0.82], [0.35, 1.43, -0.82], [0.36, 1.445, -0.68], [-0.36, 1.445, -0.68]),
    mark(PLATE, [0, 1, 0], [-0.2, 0.62, -4.9], [0.2, 0.62, -4.9], [0.3, 0.76, -3.75], [-0.3, 0.76, -3.75]),
    // The yellow cap and the cannon under it.
    hull(YELLOW, [{ z: -5.9, at: [[0.2, 0.46], [0.3, 0.41], [0.33, 0.34]] }, { z: -5.74, at: [[0.265, 0.535], [0.385, 0.455], [0.415, 0.32]] }, { z: -5.36, at: [[0.275, 0.57], [0.4, 0.48], [0.44, 0.34]] }], 0.45),
    box(DEEP, 0.4, [-0.13, 0.5, -5.36], [0.13, 0.66, -5.05], 0.05),
    round(PLATE, 0.5, [[-5.45, 0.22], [-5.7, 0.22], [-5.7, 0.18], [-6.02, 0.18], [-6.02, 0]], 0, 0.1, 20), ...Array.from({ length: 6 }, (_, i) => disc(PIT, 0.115 * Math.cos((i * Math.PI) / 3), 0.1 + 0.115 * Math.sin((i * Math.PI) / 3), -6.028, 0.036, 10)), disc(STEEL, 0, 0.1, -6.028, 0.04, 10),
    // Belly: a hatch, and the hinge of the third wing.
    mark(PLATE, [0, -1, 0], [-0.45, -0.625, -2.2], [0.45, -0.625, -2.2], [0.5, -0.68, -0.95], [-0.5, -0.68, -0.95]), ...[-1, 1].map((s) => mark(YELLOW, [0, -1, 0], [s * 0.46, -0.635, -2.2], [s * 0.42, -0.635, -2.2], [s * 0.46, -0.692, -0.95], [s * 0.5, -0.692, -0.95])), mark(WHITE, [0, -1, 0], [-0.12, -0.65, -1.9], [0.12, -0.65, -1.9], [0.12, -0.655, -1.8], [-0.12, -0.655, -1.8]),
    box(PLATE, 0.8, [-0.23, -1.1, -0.75], [0.23, -0.55, 1.75], 0.09), mark(PIT, [0, 0, -1], [-0.17, -1.04, -0.76], [0.17, -1.04, -0.76], [0.17, -0.66, -0.76], [-0.17, -0.66, -0.76]), ...[0, 1, 2, 3].map((i) => box(PALE, 0.3, [-0.17, -1 + i * 0.09, -0.78], [0.17, -0.965 + i * 0.09, -0.73], 0.005)),
    ...both([box(STEEL, 0.5, [0.2, -0.98, -0.5], [0.255, -0.68, 0.7], 0.02), box(STEEL, 0.4, [0.2, -0.95, 0.9], [0.27, -0.72, 1.5], 0.03)]),
  ]);
}
/** A bright rim around an opening that looks forward. */
function box4(x0: number, y0: number, x1: number, y1: number, z: number, t = 0.05): T.BufferGeometry[] {
  return ([[x0, y0, x1, y0 + t], [x0, y1 - t, x1, y1], [x0, y0, x0 + t, y1], [x1 - t, y0, x1, y1]] as const).map(([a, b, c, d]) => box(STEEL, 0.4, [a, b, z], [c, d, z + 0.12], 0.01));
}
/** One engine, on the right: a bright lip around the fan, a scarred casing, and a nozzle of overlapping petals. */
function engine(): T.BufferGeometry[] {
  const { x, y, z } = NOZZLE, turn = (g: T.BufferGeometry, a: number) => g.rotateZ(a).translate(x, y, 0), N = 22, PETALS = 20;
  return [
    round(STEEL, 0.25, [[0.95, 0.5], [0.79, 0.515], [0.73, 0.545], [0.73, 0.57], [0.79, 0.6], [1.18, 0.635]], x, y, 36), round(DEEP, 0, [[1.18, 0.615], [1.21, 0.615]], x, y, 36), round(YELLOW, 0.35, [[1.21, 0.64], [1.29, 0.645]], x, y, 36), round(DEEP, 0, [[1.29, 0.62], [1.32, 0.62]], x, y, 36),
    round(HULL, 0.7, [[1.32, 0.655], [2.05, 0.665], [2.55, 0.65], [2.72, 0.61]], x, y, 36), round(DEEP, 0.2, [[2.72, 0.56], [2.86, 0.56]], x, y, 28), round(PLATE, 0.8, [[2.84, 0.62], [3.02, 0.63], [3.08, 0.59]], x, y, 36), round(DEEP, 0.2, [[3.08, 0.54], [z - 0.02, 0.43]], x, y, 28),
    round(PIT, 0, [[z - 0.02, 0.43], [z - 0.5, 0.36], [z - 0.5, 0]], x, y, 24), dress(new T.CircleGeometry(0.36, 24).translate(x, y, z - 0.42), HOT, 0),
    // Fan
    disc(PIT, x, y, 0.95, 0.51, 28), round(PLATE, 0.2, [[0.93, 0.17], [0.83, 0.16], [0.78, 0.1], [0.775, 0]], x, y, 16), round(BLADE, 0.2, [[0.9, 0.185], [0.845, 0.185], [0.845, 0.15]], x, y, 20),
    ...Array.from({ length: N }, (_, i) => turn(faces([[[-0.012, 0.16, 0.85], [0.036, 0.16, 0.93], [0.062, 0.505, 0.94], [-0.012, 0.505, 0.84]]], BLADE, 0.1, (p) => p.setZ(2)), (i / N) * Math.PI * 2)),
    // Things bolted to the casing
    ...[0.35, 1.75, 3.0].map((a) => turn(box(PLATE, 0.6, [-0.16, 0.66, 1.5], [0.16, 0.725, 2.35], 0.03), a - Math.PI / 2)), ...[0.95, 2.4, 3.9].map((a) => turn(box(STEEL, 0.4, [-0.05, 0.64, 1.45], [0.05, 0.72, 2.8], 0.02), a - Math.PI / 2)),
    turn(box(WHITE, 0.2, [-0.12, 0.7, 1.6], [0.02, 0.732, 1.75], 0.01), -0.25), turn(box(STEEL, 0.3, [-0.24, 0.55, 2.7], [0.24, 0.68, 2.9], 0.05), 0.2),
    // Petals
    ...Array.from({ length: PETALS }, (_, i) => turn(faces([
      [[-0.062, 0.6, 3.06], [0.062, 0.6, 3.06], [0.05, 0.485, z], [-0.05, 0.485, z]], [[-0.062, 0.6, 3.06], [-0.05, 0.485, z], [-0.05, 0.43, z], [-0.062, 0.54, 3.06]], [[0.062, 0.6, 3.06], [0.05, 0.485, z], [0.05, 0.43, z], [0.062, 0.54, 3.06]], [[-0.05, 0.485, z], [0.05, 0.485, z], [0.05, 0.43, z], [-0.05, 0.43, z]],
    ], i % 7 ? PLATE : BLADE, 0.5, (p) => p.set(0, 0.5, Math.min(z - 0.1, Math.max(3.2, p.z)))), (i / PETALS) * Math.PI * 2)),
    round(DEEP, 0.7, [[3.62, 0.565], [3.7, 0.565]], x, y, 28),
  ];
}
/** The three rocket tubes under the nose. */
const pods = () => join([box(PLATE, 0.4, [-0.16, -0.72, -3.9], [0.16, -0.3, -2.9], 0.06), box(DEEP, 0.4, [-0.32, -0.7, -3.7], [0.32, -0.58, -3.1], 0.04), ...([[-0.27, -0.8], [0.27, -0.8], [0, -0.97]] as const).flatMap(([x, y]) => [
  round(DEEP, 0.3, [[-2.45, 0], [-2.45, 0.1], [-2.55, 0.14], [-4.2, 0.14]], x, y, 16), round(YELLOW, 0.2, [[-4.12, 0.146], [-4.2, 0.146], [-4.2, 0]], x, y, 16),
  ...[0, 1, 2, 3].map((i) => round(YELLOW, 0.1, [[-4.36, 0], [-4.28, 0.035], [-4.19, 0.045]], x + 0.065 * Math.cos((i * Math.PI) / 2 + 0.8), y + 0.065 * Math.sin((i * Math.PI) / 2 + 0.8), 8)),
])]);
/** What the plane in the picture carries under a wing: a bomb and a small missile. */
const stores = () => join([
  round(HULL, 0.4, [[-1.05, 0.13], [-0.45, 0.2], [0.35, 0.2], [0.85, 0.1], [0.85, 0]], MOUNTS[0][0] + 0.2, -0.38, 16), round(YELLOW, 0.2, [[-1.5, 0], [-1.42, 0.03], [-1.05, 0.13]], MOUNTS[0][0] + 0.2, -0.38, 16), box(DEEP, 0.4, [2.88, -0.24, -0.4], [3.02, 0.08, 0.4], 0.03),
  round(PALE, 0.3, [[-0.75, 0.06], [0.45, 0.06], [0.45, 0]], 4.9, -0.2, 10), round(YELLOW, 0.2, [[-1.05, 0], [-0.98, 0.04], [-0.75, 0.065]], 4.9, -0.2, 10), box(DEEP, 0.3, [4.86, -0.16, -0.25], [4.94, 0.1, 0.25], 0.02),
  ...[-0.4, 0.35].flatMap((z) => [box(DEEP, 0.2, [4.66, -0.215, z - 0.07], [5.14, -0.185, z + 0.07], 0.005), box(DEEP, 0.2, [4.885, -0.44, z - 0.07], [4.915, 0.04, z + 0.07], 0.005)]),
]);

export interface Shapes { body: T.BufferGeometry; /** From the hinge out, on the right. */ wing: T.BufferGeometry; fin: T.BufferGeometry; pods: T.BufferGeometry; stores: T.BufferGeometry; racks: T.BufferGeometry }
let made: Shapes | null = null;
const shapes = (): Shapes => made ??= (() => {
  const { root, tip, y } = WING;
  return {
    body: body(),
    wing: join(wing([root.x, root.front, root.back, WING.thick / 2], [tip.x, tip.front, tip.back, tip.thick / 2])).translate(0, y, 0),
    fin: join(wing([1.05, -0.5, 1.5, 0.13], [4.35, 0.95, 2.1, 0.06])).rotateZ(-Math.PI / 2),
    pods: pods(), stores: stores(), racks: join(MOUNTS.slice(0, 3).flatMap(rack)),
  };
})();

export interface Fit { /** The rocket tubes under the nose. */ pods?: boolean; /** The bombs under the wings, as in the picture. */ stores?: boolean; /** Three empty rails under each wing. */ racks?: boolean }
export interface Eagle1 { group: T.Group; /** Left, then right. Turned by `fold`. */ wings: [T.Group, T.Group]; /** 0 spread out to fly, 1 hanging straight down beside the third wing. */ fold(q: number): void }
/** The whole plane. Loads that hang on a wing should go into `wings`, so they fold along. */
export function eagle1(material: T.Material = metalwork(), { pods: tubes = true, stores: armed = false, racks = false }: Fit = {}): Eagle1 {
  const s = shapes(), group = new T.Group(), mesh = (g: T.BufferGeometry, to: T.Object3D) => { const m = new T.Mesh(g, material); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  mesh(s.body, group); mesh(s.fin, group);
  if (tubes) mesh(s.pods, group);
  const wings = [-1, 1].map((side) => {
    const hinge = new T.Group();
    hinge.position.set(side * HINGE.x, HINGE.y, 0);
    for (const g of [s.wing, ...(armed ? [s.stores] : []), ...(racks ? [s.racks] : [])]) mesh(side < 0 ? mirrored(g) : g, hinge).position.set(-side * HINGE.x, -HINGE.y, 0);
    group.add(hinge);
    return hinge;
  }) as [T.Group, T.Group];
  return { group, wings, fold: (q) => wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * q * (Math.PI / 2 - 0.1); }) };
}
/** All of it in one piece, wings spread, for one draw. */
export function eagle1Shape({ pods: tubes = true, stores: armed = false, racks = false }: Fit = {}): T.BufferGeometry {
  const s = shapes();
  return join([s.body, s.fin, s.wing, mirrored(s.wing), ...(tubes ? [s.pods] : []), ...(armed ? both([s.stores]) : []), ...(racks ? both([s.racks]) : [])]);
}

/** The paint as it is by now: color, and how much of it is bare metal. Works with any light. */
export const worn = Fn(() => {
  const skin = attribute<'vec4'>('skin', 'vec4'), wear = attribute<'float'>('wear', 'float'), p = positionGeometry, n = normalLocal.abs();
  const face = mix(mix(p.xy, p.zy, step(n.z, n.x)), p.xz, step(n.x.max(n.z), n.y)); // the same grime whichever way a plate faces
  const wide = texture(mottle, face.div(5.7)).rg, mid = texture(mottle, face.mul(0.83).add(0.37)).rg, fine = texture(mottle, face.mul(4.3)).rg, drag = texture(mottle, vec2(face.x.mul(5.3), face.y.mul(1.1))).r, along = texture(mottle, vec2(face.x.mul(1.1), face.y.mul(0.16))).g;
  // Chips are small and ragged, and drag out along the way she flies. They come in crowds where the paint takes a beating.
  const crowd = wide.g.mul(0.4).add(mid.r.mul(0.6)), lump = crowd.mul(0.32).add(fine.g.mul(0.34)).add(drag.mul(0.34)), bare = smoothstep(0, 0.07, lump.sub(wear.mul(-0.22).add(0.72)));
  const grime = wide.r.mul(0.4).add(along.mul(0.4)).add(fine.r.mul(0.25)).add(0.48);
  const line = (v: T.Node<'float'>, every: number) => float(1).sub(smoothstep(0.004, 0.016, v.div(every).fract().sub(0.5).abs().mul(every)));
  const seams = line(face.x.add(0.21), 0.94).max(line(face.y.add(0.13), 0.78)).mul(0.35).oneMinus();
  return vec4(mix(skin.rgb.mul(grime).mul(seams), vec3(0.36, 0.37, 0.39).mul(grime.mul(0.6).add(0.4)), bare.mul(smoothstep(0.012, 0.018, skin.g))), bare);
});
let metal: T.Material | null = null;
/** An ordinary lit material for it. */
export function metalwork(): T.Material {
  if (metal) return metal;
  const m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide }), skin = attribute<'vec4'>('skin', 'vec4'), coat = worn(), glow = smoothstep(1.2, 1.6, skin.a);
  m.colorNode = coat.rgb.mul(glow.oneMinus());
  m.roughnessNode = mix(skin.a.min(1).mul(-0.5).add(0.78), float(0.42), coat.a);
  m.metalnessNode = mix(smoothstep(0.75, 0.9, skin.a).mul(smoothstep(1.2, 1, skin.a)).mul(0.6).add(0.2), float(0.85), coat.a).mul(glow.oneMinus());
  m.emissiveNode = skin.rgb.mul(skin.a).mul(glow);
  return metal = m;
}
