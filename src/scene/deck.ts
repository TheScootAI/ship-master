import * as T from 'three/webgpu';
import { block, plate, turned } from './gear';
import { Batch, type Coat } from './paint';
import { Rng } from '../game/rng';

// What the bridge is made of. All of it is one shape with one paint, and the light of its many small lamps is worked out once and kept in its corners.

type Piece = T.BufferGeometry;
export const WINDOW_Z = -12;
/** The openings in the window wall, by their corners. Beams and planets are lined up with these. */
export const GLASS: [number, number][][] = [
  [[-9.6, 1.35], [-5.5, 1.35], [-7.0, 5.6], [-9.6, 5.6]],
  [[-4.7, 1.35], [-1.55, 1.35], [0.75, 5.6], [-6.15, 5.6]],
  [[-0.65, 1.35], [4.7, 1.35], [6.15, 5.6], [1.6, 5.6]],
  [[5.5, 1.35], [9.6, 1.35], [9.6, 5.6], [7.0, 5.6]],
];
/** Where people sit, and which way they are turned. The first row is lower. */
export const STATIONS = [
  { x: -4.3, y: -0.7, z: -8.6, turn: 0.24, manned: true }, { x: 0.15, y: -0.7, z: -9.1, turn: 0, manned: true }, { x: 4.3, y: -0.7, z: -8.6, turn: -0.24, manned: false },
  { x: -2.05, y: -1.05, z: -5.7, turn: 0.2, manned: true }, { x: 2.15, y: -1.05, z: -5.7, turn: -0.2, manned: true },
];
/** The screens of one station: width, height, and where. */
export const SCREENS: { w: number; h: number; at: [number, number, number]; tilt: number }[] = [
  { w: 0.82, h: 0.56, at: [-0.45, 1.6, -0.82], tilt: -0.08 }, { w: 0.72, h: 0.56, at: [0.46, 1.6, -0.82], tilt: -0.08 },
  { w: 0.6, h: 0.26, at: [-0.45, 1.14, -0.6], tilt: -0.75 }, { w: 0.6, h: 0.26, at: [0.42, 1.14, -0.6], tilt: -0.75 },
];
export const CABINETS = [-6.4, -2.45, 2.6, 6.2];
export const seat = (s: (typeof STATIONS)[number]) => new T.Matrix4().makeRotationY(s.turn).setPosition(s.x, s.y, s.z);

/** A path through these corners, each of them rounded. */
export function rounded(pts: number[][], radius: number): T.Path {
  const p = new T.Path(), v = pts.map(([x, y]) => new T.Vector2(x, y));
  v.forEach((c, i) => {
    const a = v[(i + v.length - 1) % v.length], b = v[(i + 1) % v.length], from = c.clone().add(a.clone().sub(c).setLength(radius)), to = c.clone().add(b.clone().sub(c).setLength(radius));
    if (i) p.lineTo(from.x, from.y); else p.moveTo(from.x, from.y);
    p.quadraticCurveTo(c.x, c.y, to.x, to.y);
  });
  p.closePath();
  return p;
}
/** The same corners, all moved in by `d`, or out if it is less than nothing. */
export function inset(pts: number[][], d: number): number[][] {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], u = new T.Vector2(p[0] - a[0], p[1] - a[1]).normalize(), v = new T.Vector2(b[0] - p[0], b[1] - p[1]).normalize();
    const out = new T.Vector2(-u.y - v.y, u.x + v.x), k = d / (1 + u.dot(v));
    return [p[0] + out.x * k, p[1] + out.y * k];
  });
}
const box = (x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0.012): Piece => block(x, y, z, w, h, d, bevel);
/** A bar from one point to another, `w` wide and `d` deep. */
function bar(a: [number, number, number], b: [number, number, number], w: number, d: number, bevel = 0.02): Piece {
  const from = new T.Vector3(...a), way = new T.Vector3(...b).sub(from), g = block(0, 0, 0, w, way.length(), d, bevel);
  return g.applyMatrix4(new T.Matrix4().compose(from.addScaledVector(way, 0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.clone().normalize()), new T.Vector3(1, 1, 1)));
}
const pipe = (a: [number, number, number], b: [number, number, number], r: number, sides = 10): Piece => {
  const from = new T.Vector3(...a), way = new T.Vector3(...b).sub(from), g = new T.CylinderGeometry(r, r, way.length(), sides, 1, true).toNonIndexed(); g.deleteAttribute('uv');
  return g.applyMatrix4(new T.Matrix4().compose(from.addScaledVector(way, 0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.clone().normalize()), new T.Vector3(1, 1, 1)));
};
/** A cable that hangs through these points. */
const cable = (pts: [number, number, number][], r: number): Piece => { const g = new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), 5 * pts.length, r, 6).toNonIndexed(); g.deleteAttribute('uv'); return g; };

const HULL: Coat = { hex: 0x3c4446, rough: 0.56, metal: 0.45, worn: 0.55, tile: 'wall', scale: 0.85 };
const PLAIN: Coat = { hex: 0x33393b, rough: 0.5, metal: 0.5, worn: 0.7, scale: 0.6 };
const DARK: Coat = { hex: 0x171a1b, rough: 0.5, metal: 0.4, worn: 0.35, scale: 0.6 };
const BLACK: Coat = { hex: 0x090a0b, rough: 0.35, metal: 0.2, worn: 0.1, scale: 0.4 };
const STEEL: Coat = { hex: 0x7a8286, rough: 0.32, metal: 0.85, worn: 0.4, scale: 0.4 };
const DESK: Coat = { hex: 0x5d5943, rough: 0.55, metal: 0.25, worn: 0.8, scale: 0.4 };
const FLOOR: Coat = { hex: 0x394143, rough: 0.42, metal: 0.45, tile: 'floor', scale: 0.8 };
const GRATE: Coat = { hex: 0x4a5355, rough: 0.45, metal: 0.6, tile: 'grate', scale: 0.4 };
const YELLOW: Coat = { hex: 0xb98a1d, rough: 0.5, metal: 0.3, worn: 0.9, scale: 0.4 };
const LEATHER: Coat = { hex: 0x24231f, rough: 0.72, metal: 0, worn: 0.2, scale: 0.3 };
const lit = (hex: number, glow: number): Coat => ({ hex, glow, rough: 0.5, metal: 0, worn: 0, scale: 0.5 });
const WHITE = lit(0xe6f4ff, 1.9), AMBER = lit(0xffa63a, 2.4), GOLD = lit(0xffd23c, 1.5), RED = lit(0xff4a22, 2.6), CYAN = lit(0x66d8ff, 1.8);

/** Rows of keys, some of them lit. */
function keys(b: Batch, r: Rng, x: number, y: number, z: number, cols: number, rows: number, tilt: number, move: T.Matrix4, size = 0.042): void {
  const turn = new T.Matrix4().makeRotationX(tilt).setPosition(x, y, z).premultiply(move), lists = new Map<Coat, Piece[]>();
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const v = r.next(), coat = v < 0.1 ? AMBER : v < 0.17 ? GOLD : v < 0.2 ? RED : v < 0.24 ? CYAN : v < 0.62 ? DESK : PLAIN;
    lists.set(coat, [...(lists.get(coat) ?? []), new T.BoxGeometry(size * 0.76, 0.016, size * 0.62).toNonIndexed().translate((i - (cols - 1) / 2) * size, 0.008, j * size * 0.82).applyMatrix4(turn)]);
  }
  for (const [c, l] of lists) { for (const g of l) g.deleteAttribute('uv'); b.add(c, ...l); }
}

function console(b: Batch, r: Rng, m: T.Matrix4): void {
  const on = (coat: Coat, ...list: Piece[]) => b.add(coat, ...list.map((g) => g.applyMatrix4(m)));
  // The desk: two feet, a front that you kick, drawers with handles, a top that leans toward you.
  for (const s of [-1, 1]) {
    on(DESK, plate([[-0.5, 0.06], [-0.1, 0.06], [-0.14, 0.86], [-0.92, 0.86], [-0.92, 0.06]].map(([z, y]) => ({ x: -z, y })), 0.07, 0, 0.015).rotateY(Math.PI / 2).translate(s * 0.95, 0, 0));
    on(DESK, box(s * 0.63, 0.46, -0.52, 0.52, 0.74, 0.62, 0.02));
    for (let i = 0; i < 3; i++) { on(PLAIN, box(s * 0.63, 0.23 + i * 0.235, -0.2, 0.46, 0.2, 0.03, 0.01)); on(BLACK, box(s * 0.63, 0.29 + i * 0.235, -0.18, 0.2, 0.028, 0.02, 0.004)); }
    on(YELLOW, box(s * 0.95, 0.12, -0.5, 0.078, 0.06, 0.8, 0.004));
    on(s > 0 ? AMBER : GOLD, box(s * 0.8, 0.72, -0.178, 0.07, 0.03, 0.02, 0.003));
  }
  on(DARK, box(0, 0.42, -0.84, 1.86, 0.72, 0.08), box(0, 0.05, -0.55, 1.8, 0.1, 0.7));
  const top = new T.Matrix4().makeRotationX(0.07);
  on(STEEL, box(0, 0.895, -0.5, 2.0, 0.05, 0.98, 0.018).applyMatrix4(top)); on(BLACK, box(0, 0.925, -0.32, 1.78, 0.02, 0.5, 0.006).applyMatrix4(top));
  on(YELLOW, box(0, 0.9, 0.0, 1.9, 0.02, 0.012, 0.003).applyMatrix4(top));
  keys(b, r, -0.45, 0.945, -0.3, 13, 4, 0.12, m); keys(b, r, 0.42, 0.945, -0.3, 13, 4, 0.12, m); keys(b, r, 0, 0.945, -0.26, 3, 3, 0.12, m, 0.05);
  // What holds the screens: a hood over them, cheeks beside them, and the backs with their ribs and cables.
  on(PLAIN, box(0, 1.6, -1.0, 1.86, 0.78, 0.16, 0.03), box(0, 1.985, -0.88, 1.86, 0.05, 0.34, 0.015));
  for (const s of [-1, 1]) {
    on(PLAIN, plate([{ x: 0, y: 0.95 }, { x: 0.46, y: 0.95 }, { x: 0.3, y: 1.3 }, { x: 0.34, y: 2.0 }, { x: 0, y: 2.0 }], 0.05, 0, 0.012).rotateY(Math.PI / 2).translate(s * 0.945, 0, -1.05).scale(1, 1, 1));
    on(s > 0 ? GOLD : RED, box(s * 0.945, 1.93, -0.7, 0.03, 0.05, 0.02, 0.003));
    on(DARK, cable([[s * 0.7, 1.4, -1.08], [s * 0.78, 1.0, -1.2], [s * 0.7, 0.5, -1.12], [s * 0.76, 0.06, -1.02]], 0.028), cable([[s * 0.55, 1.35, -1.08], [s * 0.6, 0.9, -1.16], [s * 0.55, 0.06, -1.0]], 0.018));
  }
  for (let i = 0; i < 5; i++) on(DARK, box(0, 1.32 + i * 0.14, -1.09, 1.3, 0.05, 0.03, 0.006));
  for (const { w, h, at: [x, y, z], tilt } of SCREENS) {
    const frame = new T.Shape([[-w / 2 - 0.05, -h / 2 - 0.05], [w / 2 + 0.05, -h / 2 - 0.05], [w / 2 + 0.05, h / 2 + 0.05], [-w / 2 - 0.05, h / 2 + 0.05]].map(([a, c]) => new T.Vector2(a, c))); frame.holes.push(rounded([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], 0.02));
    const g = new T.ExtrudeGeometry(frame, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelOffset: -0.008, bevelSegments: 1, curveSegments: 3 }); const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv');
    const set = new T.Matrix4().makeRotationX(tilt).setPosition(x, y, z);
    on(BLACK, q.translate(0, 0, -0.015).applyMatrix4(set), box(0, 0, -0.05, w + 0.08, h + 0.08, 0.07).applyMatrix4(set));
  }
  // The chair, on one leg with a star foot.
  on(STEEL, pipe([0, 0.05, 0.4], [0, 0.55, 0.4], 0.04, 12)); on(DARK, turned([[0, 0.12], [0.02, 0.12], [0.06, 0.05]], 0, 0, 14).rotateZ(Math.PI / 2).translate(0, 0.1, 0.4));
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + 0.3; on(DARK, bar([0, 0.09, 0.4], [Math.cos(a) * 0.32, 0.05, 0.4 + Math.sin(a) * 0.32], 0.05, 0.04, 0.008)); }
  on(LEATHER, box(0, 0.58, 0.38, 0.54, 0.1, 0.5, 0.035), box(0, 0.635, 0.38, 0.44, 0.04, 0.42, 0.018)); on(DARK, box(0, 0.52, 0.38, 0.5, 0.03, 0.46, 0.01));
  const back = new T.Matrix4().makeRotationX(0.13).setPosition(0, 0.64, 0.66);
  on(LEATHER, ...[box(0, 0.24, -0.02, 0.5, 0.4, 0.09, 0.03), box(0, 0.47, -0.012, 0.44, 0.1, 0.08, 0.03)].map((g) => g.applyMatrix4(back)));
  on(DARK, ...[box(0, 0.3, 0.05, 0.42, 0.52, 0.04, 0.015)].map((g) => g.applyMatrix4(back))); on(YELLOW, box(0, 0.32, 0.074, 0.2, 0.02, 0.012, 0.003).applyMatrix4(back), box(0, 0.36, 0.074, 0.12, 0.02, 0.012, 0.003).applyMatrix4(back));
  for (const s of [-1, 1]) { on(LEATHER, box(s * 0.31, 0.83, 0.42, 0.065, 0.04, 0.34, 0.014)); on(DARK, box(s * 0.31, 0.7, 0.52, 0.035, 0.24, 0.05, 0.008)); }
}

/** Every lamp whose light is kept in the corners: where, what color, how far it reaches, and which way it shines. */
interface Lamp { at: T.Vector3; color: [number, number, number]; reach: number; way?: T.Vector3 }
const LAMPS: Lamp[] = [];
const lamp = (x: number, y: number, z: number, color: [number, number, number], reach: number, way?: [number, number, number]) => LAMPS.push({ at: new T.Vector3(x, y, z), color, reach, way: way && new T.Vector3(...way).normalize() });
for (const s of STATIONS) {
  const m = seat(s), at = new T.Vector3(0, 1.5, -0.75).applyMatrix4(m), low = new T.Vector3(0, 1.12, -0.5).applyMatrix4(m), way = new T.Vector3(0, -0.25, 1).transformDirection(m);
  LAMPS.push({ at, color: [3.1, 2.35, 0.42], reach: 0.95, way }, { at: low, color: [1.7, 1.25, 0.2], reach: 0.55, way: way.clone().setY(0.6).normalize() });
}
for (let x = -7; x <= 7; x += 1.75) lamp(x, 0.0, -3.42, [0.4, 0.5, 0.58], 0.75, [0, -0.7, -1]); // the strip along the edge of your gallery
for (let x = -4; x <= 4; x += 2) lamp(x, 0.06, -2.95, [0.2, 0.25, 0.29], 0.5, [0, 0.25, 1]);
for (const z of [-3.5, -6.5, -9.5]) for (const x of [-3.4, 3.4]) lamp(x, 5.6, z, [0.7, 0.86, 0.92], 2.1, [0, -1, 0]);
for (const s of [-1, 1]) for (const z of [-6, -9]) lamp(s * 7.4, 2.9, z, [1.5, 0.8, 0.22], 0.9);
for (const x of CABINETS) lamp(x, 0.5, WINDOW_Z + 1.6, [0.3, 0.42, 0.42], 0.7, [0, 0, 1]);
for (const [y, z] of [[4.75, 2.2], [4.75, 5.2], [4.75, 8]]) for (const s of [-1, 1]) lamp(s * 1.9, y, z, [1.5, 1.25, 0.85], 1.9, [0, -1, 0]);
for (const s of [-1, 1]) { for (const z of [-1.75, 0.85, 2.9, 4.95]) lamp(s * 4.3, 2.9, z, [1.6, 0.85, 0.24], 0.95); for (const z of [2, 4, 6, 8]) lamp(s * 1.5, 0.1, z, [0.8, 0.42, 0.1], 0.5); }

export const glowing = (p: T.Vector3, n: T.Vector3, out: T.Color): void => {
  out.setRGB(0.008, 0.011, 0.012);
  for (const { at, color, reach, way } of LAMPS) {
    const dx = at.x - p.x, dy = at.y - p.y, dz = at.z - p.z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > reach * reach * 36) continue;
    const d = Math.max(0.12, Math.sqrt(d2)), face = Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / d) * 0.88 + 0.06, cone = way ? Math.max(0, -(dx * way.x + dy * way.y + dz * way.z) / d + 0.12) / 1.12 : 1, k = face * cone * Math.max(0, 1 - d / (reach * 6)) / (1 + (d / reach) ** 2);
    out.r += color[0] * k; out.g += color[1] * k; out.b += color[2] * k;
  }
};

/** The front of the bridge, from the edge of your gallery to the windows. */
export function front(): T.BufferGeometry {
  const b = new Batch(), r = new Rng(21), two = (f: (s: number) => Piece[]) => [...f(1), ...f(-1)], slab = big;
  // The window wall: one plate with slanted openings, a raised lip around each, and heavy struts over the bars between them.
  const wall = new T.Shape([[-12, -2], [12, -2], [12, 7.5], [-12, 7.5]].map(([x, y]) => new T.Vector2(x, y)));
  for (const pts of GLASS) wall.holes.push(rounded(pts, 0.42));
  const raw = (s: T.Shape, depth: number, bevel: number) => { const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 6 }), q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
  b.add({ ...HULL, tile: 'plain' }, raw(wall, 0.5, 0.04).translate(0, 0, WINDOW_Z));
  for (const pts of GLASS) {
    const ring = (out: number, into: number, depth: number, z: number, coat: Coat) => { const s = new T.Shape(rounded(inset(pts, -out), 0.42 + out * 0.6).getPoints(6)); s.holes.push(rounded(inset(pts, into), Math.max(0.1, 0.42 - into * 0.6))); b.add(coat, raw(s, depth, 0.018).translate(0, 0, z)); };
    ring(0.2, 0.0, 0.1, WINDOW_Z + 0.5, PLAIN); ring(0.09, 0.05, 0.1, WINDOW_Z + 0.56, DARK); ring(-0.02, 0.09, 0.05, WINDOW_Z + 0.12, STEEL);
    // Bolts all the way around.
    const edge = rounded(inset(pts, -0.145), 0.5).getSpacedPoints(26); b.add(STEEL, ...edge.slice(1).map((p) => turned([[0, 0.028], [0.016, 0.026], [0.022, 0.012], [0.022, 0]], 0, 0, 6).rotateY(-Math.PI / 2).translate(p.x, p.y, WINDOW_Z + 0.61)));
  }
  for (const [x0, x1] of [[-5.1, -6.58], [-1.1, 1.17], [5.1, 6.58]]) {
    const at = (y: number) => x0 + ((x1 - x0) * (y - 1.35)) / 4.25, z = WINDOW_Z + 0.86;
    b.add({ ...PLAIN, scale: 0.5 }, bar([at(0.9), 0.9, z], [at(6.3), 6.3, z], 0.4, 0.36, 0.05)); b.add(DARK, bar([at(1.5), 1.5, z + 0.19], [at(5.7), 5.7, z + 0.19], 0.2, 0.05, 0.015));
    b.add(DARK, pipe([at(1) - 0.27, 1, z - 0.02], [at(6.2) - 0.27, 6.2, z - 0.02], 0.045), pipe([at(1) + 0.27, 1, z - 0.02], [at(6.2) + 0.27, 6.2, z - 0.02], 0.032));
    for (const y of [1.9, 3.1, 4.3, 5.3]) b.add(STEEL, box(at(y), y, z, 0.68, 0.09, 0.42, 0.015)); b.add(YELLOW, box(at(1.42), 1.42, z + 0.03, 0.5, 0.12, 0.4, 0.015)); b.add(AMBER, box(at(2.5), 2.5, z + 0.222, 0.07, 0.16, 0.02, 0.004));
  }
  // The sill: a long desk under the glass, with rows of switches and small lamps.
  b.add(PLAIN, slab(0, 1.12, WINDOW_Z + 0.86, 17, 0.1, 0.62, 0.03)); b.add(DARK, slab(0, 0.75, WINDOW_Z + 0.8, 17, 0.66, 0.4, 0.03)); b.add(HULL, slab(0, 0.0, WINDOW_Z + 0.7, 17, 1.3, 0.34, 0.03));
  for (let x = -7.6; x <= 7.7; x += 0.62) { b.add(PLAIN, box(x, 0.78, WINDOW_Z + 1.01, 0.54, 0.4, 0.03, 0.01)); const v = r.next(); if (v < 0.75) keys(b, r, x, 0.86, WINDOW_Z + 1.03, 9, 3, Math.PI / 2, new T.Matrix4(), 0.052); else for (let i = 0; i < 5; i++) b.add(BLACK, box(x, 0.66 + i * 0.06, WINDOW_Z + 1.03, 0.4, 0.025, 0.02, 0.004)); }
  for (const x of CABINETS) {
    b.add(PLAIN, slab(x, 0.35, WINDOW_Z + 0.98, 1.24, 2.05, 0.5, 0.03)); b.add(BLACK, box(x, 0.35, WINDOW_Z + 1.225, 1.12, 1.9, 0.02, 0.006)); b.add(STEEL, ...two((s) => [box(x + s * 0.59, 0.35, WINDOW_Z + 1.25, 0.04, 1.9, 0.05, 0.01)]));
    b.add(DARK, cable([[x - 0.3, 1.36, WINDOW_Z + 0.95], [x - 0.5, 1.7, WINDOW_Z + 0.75], [x - 0.9, 1.3, WINDOW_Z + 0.75]], 0.035));
  }
  // The floor, in two steps: the row by the windows stands higher.
  b.add(FLOOR, slab(0, -0.8, -9.9, 17, 0.2, 5.4, 0.02), slab(0, -1.15, -5.3, 17, 0.2, 4.2, 0.02)); b.add(PLAIN, slab(0, -0.9, -7.2, 17, 0.34, 0.08));
  b.add({ hex: 0x15140f, rough: 0.6, tile: 'hazard', scale: 0.2 }, slab(0, -0.695, -7.24, 17, 0.02, 0.12, 0.004)); for (let x = -7.4; x < 7.6; x += 1.2) b.add(AMBER, box(x, -0.86, -7.155, 0.5, 0.03, 0.02, 0.004));
  b.add(GRATE, slab(0.08, -0.69, -9.6, 1.6, 0.03, 4.4, 0.006), slab(0.05, -1.04, -5.3, 1.7, 0.03, 3.9, 0.006)); b.add(YELLOW, ...[-0.85, 0.95].map((x) => box(x, -1.035, -5.3, 0.04, 0.03, 3.9, 0.004)), ...[-0.75, 0.91].map((x) => box(x, -0.685, -9.6, 0.04, 0.03, 4.4, 0.004)));
  for (const y of [-0.93]) b.add(GRATE, box(0.05, y, -6.98, 1.7, 0.03, 0.34, 0.008)); // a step between them
  for (const s of STATIONS) { const m = seat(s); b.add(PLAIN, plate([{ x: -1.25, y: -0.85 }, { x: -1.05, y: -1.05 }, { x: 1.05, y: -1.05 }, { x: 1.25, y: -0.85 }, { x: 1.25, y: 1.2 }, { x: 1.05, y: 1.4 }, { x: -1.05, y: 1.4 }, { x: -1.25, y: 1.2 }], 0.05, 0, 0.015).rotateX(-Math.PI / 2).translate(0, 0.015, 0.25).applyMatrix4(m)); console(b, r, m); }
  // Roof: ribs with lamps in them, ducts, and cables that hang between the ribs.
  b.add({ ...DARK, tile: 'wall', scale: 0.8 }, slab(0, 6.4, -6, 24, 0.3, 14, 0.02));
  for (const z of [-3.5, -6.5, -9.5]) {
    b.add(PLAIN, slab(0, 5.95, z, 18, 0.5, 0.36, 0.05)); b.add(DARK, slab(0, 5.72, z, 18, 0.08, 0.5, 0.02));
    for (const x of [-3.4, 3.4]) { b.add(BLACK, box(x, 5.67, z, 1.8, 0.05, 0.24, 0.01)); b.add(lit(0xb9d6de, 1.1), box(x, 5.645, z, 1.6, 0.03, 0.12, 0.006)); }
    for (let x = -7; x <= 7; x += 1.4) b.add(STEEL, box(x, 5.95, z + 0.19, 0.08, 0.3, 0.02, 0.006));
  }
  for (const [x, rad] of [[-5.4, 0.2], [-4.9, 0.09], [5.3, 0.16], [1.5, 0.11], [1.78, 0.06], [-1.7, 0.07]]) { b.add(rad > 0.12 ? PLAIN : DARK, pipe([x, 5.45, -11.4], [x, 5.45, 0.5], rad, 14)); for (let z = -11; z < 0; z += 1.5) b.add(STEEL, pipe([x, 5.45, z], [x, 5.45, z + 0.09], rad + 0.02, 14)); }
  for (const [x, z] of [[-2.6, -5], [2.9, -8], [0.7, -5], [-3.8, -8], [4.3, -5]]) b.add(DARK, cable([[x, 5.6, z + 1.4], [x + 0.2, 5.05, z + 0.4], [x + 0.15, 5.0, z - 0.4], [x - 0.1, 5.6, z - 1.4]], 0.03), cable([[x + 0.12, 5.6, z + 1.4], [x + 0.25, 5.2, z], [x, 5.6, z - 1.4]], 0.02));
  // Side walls, with ribs, tall lamps and banks of switches.
  for (const s of [-1, 1]) {
    const lean = (g: Piece) => g.rotateY(s * 0.12).translate(s * 8.1, 0, -6);
    b.add(HULL, big(0, 2.5, 0, 0.4, 9, 14).applyMatrix4(new T.Matrix4().makeRotationY(s * 0.12).setPosition(s * 8.2, 0, -6)));
    for (const z of [-4.6, -1.6, 1.4, 4.2]) b.add(PLAIN, lean(box(-s * 0.42, 2.6, z, 0.5, 7.4, 0.42, 0.05)));
    for (const z of [-3.1, -0.1, 2.8]) {
      b.add(DARK, lean(box(-s * 0.26, 1.0, z, 0.24, 1.7, 2.1, 0.03))); b.add(AMBER, lean(box(-s * 0.4, 2.9, z - 0.7, 0.05, 1.5, 0.07, 0.01))); b.add(PLAIN, lean(box(-s * 0.3, 2.9, z - 0.7, 0.14, 1.9, 0.24, 0.02)));
      for (let k = 0; k < 3; k++) keys(b, r, 0, 0, 0, 14, 4, 0, new T.Matrix4().makeRotationY(s * 0.12).setPosition(s * 8.1, 0, -6).multiply(new T.Matrix4().makeTranslation(-s * 0.4, 0.6 + k * 0.42, z)).multiply(new T.Matrix4().makeRotationZ(s * Math.PI / 2)).multiply(new T.Matrix4().makeRotationY(Math.PI / 2)), 0.075);
    }
  }
  // The edge of your gallery: a kick plate, lamps under it, and a rail with joints.
  b.add(FLOOR, slab(0, -0.06, -3.2, 16, 0.12, 0.5, 0.02)); b.add(HULL, slab(0, -0.56, -3.5, 16, 0.98, 0.08, 0.02)); b.add(PLAIN, slab(0, 0.05, -3.42, 16, 0.1, 0.07, 0.014)); b.add(STEEL, slab(0, 0.0, -3.0, 16, 0.02, 0.2, 0.006));
  for (let x = -7.8; x <= 7.8; x += 0.62) b.add(WHITE, box(x, 0.016, -3.02, 0.5, 0.02, 0.055, 0.004));
  for (let x = -7.5; x <= 7.6; x += 1.5) { b.add(DARK, box(x, -0.5, -3.45, 1.2, 0.5, 0.05, 0.012)); for (let i = 0; i < 5; i++) b.add(STEEL, box(x, -0.66 + i * 0.08, -3.42, 1.05, 0.02, 0.03, 0.004)); }
  b.add({ ...STEEL, rough: 0.26 }, pipe([-8, 0.95, -3.3], [8, 0.95, -3.3], 0.034, 14)); b.add(STEEL, pipe([-8, 0.64, -3.3], [8, 0.64, -3.3], 0.016), pipe([-8, 0.36, -3.3], [8, 0.36, -3.3], 0.016));
  for (const x of [-6.2, -4.4, -2.65, 0, 2.65, 4.4, 6.2]) {
    b.add(PLAIN, box(x, 0.47, -3.3, 0.06, 0.92, 0.075, 0.014)); b.add(DARK, box(x, 0.07, -3.3, 0.17, 0.05, 0.19, 0.012)); b.add(STEEL, pipe([x - 0.07, 0.95, -3.3], [x + 0.07, 0.95, -3.3], 0.046, 14), ...[0.64, 0.36].map((y) => pipe([x - 0.055, y, -3.3], [x + 0.055, y, -3.3], 0.027, 10)));
    b.add(YELLOW, box(x, 0.8, -3.3, 0.066, 0.05, 0.082, 0.008));
  }
  return b.build(undefined, glowing);
}

/** A large slab. Its edges are too far away, or too long, to be worth a bevel. */
function big(x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0.02, most = 0.8): Piece {
  if (Math.max(w, h, d) < 3 && bevel) return box(x, y, z, w, h, d, bevel);
  const g = new T.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z); g.deleteAttribute('uv'); return finely(g, most);
}
/** Big flat things get corners in between, or they could not hold the light of a small lamp. */
function finely(g: Piece, most = 0.7): Piece {
  const p = g.attributes.position, n = g.attributes.normal, at: number[] = [], up: number[] = [];
  const cut = (q: T.Vector3[], m: T.Vector3[], deep: number) => {
    const l = [q[0].distanceTo(q[1]), q[1].distanceTo(q[2]), q[2].distanceTo(q[0])], long = l.indexOf(Math.max(...l));
    if (l[long] <= most || deep > 14) { for (let i = 0; i < 3; i++) { at.push(q[i].x, q[i].y, q[i].z); up.push(m[i].x, m[i].y, m[i].z); } return; }
    const i = long, j = (long + 1) % 3, k = (long + 2) % 3, mid = q[i].clone().add(q[j]).multiplyScalar(0.5), nm = m[i].clone().add(m[j]).normalize();
    cut([q[i], mid, q[k]], [m[i], nm, m[k]], deep + 1); cut([mid, q[j], q[k]], [nm, m[j], m[k]], deep + 1);
  };
  for (let i = 0; i < p.count; i += 3) { const v = [0, 1, 2].map((k) => new T.Vector3().fromBufferAttribute(p, i + k)), m = [0, 1, 2].map((k) => new T.Vector3().fromBufferAttribute(n, i + k)); cut(v, m, 0); }
  const out = new T.BufferGeometry(); out.setAttribute('position', new T.Float32BufferAttribute(at, 3)); out.setAttribute('normal', new T.Float32BufferAttribute(up, 3));
  return out;
}

const DOOR = { z: 9, half: 2.35, top: 4.35 };
/** The part behind your seat, up to the blast door of the hangar, and the two halves of that door. */
export function rear(): { room: T.BufferGeometry; leaves: T.BufferGeometry[] } {
  const b = new Batch(), r = new Rng(77), { z, half, top } = DOOR, slab = big, PALE = lit(0xffe9b8, 3);
  b.add(FLOOR, big(0, -0.06, 3.4, 13, 0.12, 13, 0, 0.45)); b.add(GRATE, slab(0, 0.005, 4.9, 2.9, 0.03, 7.6, 0.006));
  for (const s of [-1, 1]) { b.add(AMBER, slab(s * 1.5, 0.016, 4.9, 0.06, 0.02, 7.6, 0.004)); b.add(STEEL, slab(s * 1.58, 0.01, 4.9, 0.05, 0.03, 7.6, 0.004)); }
  b.add({ ...DARK, tile: 'wall', scale: 0.8 }, slab(0, 5.4, 4.6, 13, 0.3, 11));
  for (const at of [2.2, 5.2, 8]) {
    b.add(PLAIN, slab(0, 5.1, at, 11, 0.42, 0.45, 0.05));
    for (const s of [-1, 1]) { b.add(PLAIN, slab(0, 0, 0, 0.5, 6, 0.5, 0.05).rotateZ(s * 0.16).translate(s * 4.75, 2.5, at)); b.add(BLACK, box(s * 1.9, 4.885, at, 1.7, 0.04, 0.22, 0.008)); b.add(PALE, box(s * 1.9, 4.865, at, 1.5, 0.04, 0.12, 0.008)); }
  }
  for (const s of [-1, 1]) {
    const lean = (g: Piece, x: number, y: number, at: number) => g.rotateZ(s * 0.16).translate(x, y, at);
    b.add(HULL, lean(slab(0, 0, 0, 0.3, 6.4, 11), s * 5.15, 2.5, 4.4));
    for (const at of [-1.75, 0.85, 2.9, 4.95]) { b.add(AMBER, lean(box(0, 0, 0, 0.05, 2.6, 0.09, 0.01), s * 4.52, 2.9, at)); b.add(PLAIN, lean(box(0, 0, 0, 0.12, 2.9, 0.24, 0.02), s * 4.62, 2.9, at)); }
    for (const at of [3.9, -0.45, 6.6, 1.7]) { b.add(PLAIN, slab(s * 4.5, 1.05, at, 0.55, 2.1, 1.5, 0.03)); b.add(STEEL, box(s * 4.5, 2.12, at, 0.58, 0.05, 1.54, 0.01)); }
    for (const y of [3.9, 4.15]) b.add(DARK, pipe([s * (4.9 - y * 0.02), y, -1], [s * (4.9 - y * 0.02), y, 8.9], 0.06));
  }
  // The wall, with the way through cut out of it.
  const wall = new T.Shape([[-7, -0.5], [7, -0.5], [7, 6], [-7, 6]].map(([x, y]) => new T.Vector2(x, y))), cut = [[-half, -0.02], [half, -0.02], [half, top - 1.1], [half - 1.1, top], [-half + 1.1, top], [-half, top - 1.1]];
  wall.holes.push(rounded(cut, 0.12));
  const thick = new T.ExtrudeGeometry(wall, { depth: 0.7, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 }), w = thick.index ? thick.toNonIndexed() : thick; w.deleteAttribute('uv');
  b.add(HULL, finely(w.translate(0, 0, z - 0.3)));
  const lip = new T.Shape(rounded(inset(cut, -0.5), 0.2).getPoints(6)); lip.holes.push(rounded(inset(cut, -0.36), 0.16)); const l = new T.ExtrudeGeometry(lip, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1 }), lq = l.index ? l.toNonIndexed() : l; lq.deleteAttribute('uv'); b.add(STEEL, lq.translate(0, 0, z - 0.44));
  b.add(BLACK, box(0, top + 0.62, z - 0.4, 2.1, 0.42, 0.03, 0.01)); for (const s of [-1, 1]) { b.add(AMBER, box(s * 1.25, top + 0.62, z - 0.42, 0.34, 0.12, 0.08, 0.01)); b.add(DARK, box(s * 3.15, 1.45, z - 0.42, 0.34, 0.6, 0.12, 0.02)); keys(b, r, s * 3.15, 1.6, z - 0.49, 4, 5, -Math.PI / 2, new T.Matrix4(), 0.07); }
  // The two halves of the door.
  const leaves = [-1, 1].map((s) => {
    const d = new Batch(); d.add(STEEL, slab((s * half) / 2, top / 2, z + 0.12, half + 0.02, top + 0.1, 0.16));
    for (const y of [0.7, 1.75, 2.8, 3.75]) { d.add(PLAIN, box((s * half) / 2, y, z + 0.02, half - 0.5, 0.78, 0.07, 0.03)); d.add(DARK, box((s * half) / 2, y, z - 0.02, half - 0.9, 0.42, 0.03, 0.01)); for (const x of [0.36, half - 0.36]) d.add(STEEL, turned([[0, 0.035], [0.02, 0.03], [0.025, 0]], 0, 0, 6).rotateY(Math.PI / 2).translate(s * x, y + 0.3, z - 0.02)); }
    d.add(YELLOW, box(s * (half - 0.5), 1.2, z - 0.05, 0.06, 0.7, 0.06, 0.015));
    return d.build(undefined, glowing);
  });
  return { room: b.build(undefined, glowing), leaves };
}
