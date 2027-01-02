import * as T from 'three/webgpu';
import { mix, positionLocal, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { CLAMPS, TRAVEL } from '../game/latch';
import type { Point } from '../game/parts';
import { drum } from './emplacement';
import { block, grime, plate } from './gear';
import { Batch, type Coat } from './paint';

// The RS-422 Railgun, shaped after its render on the Helldivers Wiki. Drawn as it is there, from its right side with the muzzle to the right, in
// dots of that picture, and then stood on end: the muzzle is up at MUZZLE, and the middle between the rails is at x = 0. Meters come from S.

export const S = 0.00078, MUZZLE = 1.43;
const AXIS = 478, END = 1724;
const BEIGE: Coat = { hex: 0x77716a, rough: 0.5, metal: 0.35, worn: 0.75 }, DARK: Coat = { hex: 0x24221f, rough: 0.75, metal: 0.2, worn: 0.4 }, RUBBER: Coat = { hex: 0x1a1918, rough: 0.9, metal: 0, worn: 0 }, PALE: Coat = { hex: 0x9a958c, rough: 0.4, metal: 0.5, worn: 0.8 }, BLACK: Coat = { hex: 0x0b0b0a, rough: 0.9, metal: 0, worn: 0 };
const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y: AXIS - y }));
/** A box between two corners of the picture. */
const box = (x1: number, y1: number, x2: number, y2: number, deep: number, z = 0, bevel = 3) => block((x1 + x2) / 2, AXIS - (y1 + y2) / 2, z, Math.abs(x2 - x1), Math.abs(y2 - y1), deep, bevel);
const stand = (p: T.Vector3, n: T.Vector3): void => { p.set(-p.y * S, MUZZLE + (p.x - END) * S, p.z * S); n.set(-n.y, n.x, n.z); };
/** How high a spot of the picture is. */
export const up = (x: number): number => MUZZLE + (x - END) * S;

/** All of it but the rails, the clamps in front and the gauge. */
export function railgun(): T.BufferGeometry {
  const b = new Batch();
  // What it is held by: one dark piece with a hole for the hand, one for the finger, and one with a bottle in it.
  b.add(DARK, plate(P([150, 490], [390, 490], [400, 512], [470, 520], [560, 545], [660, 566], [1002, 566], [976, 600], [718, 600], [718, 618], [690, 647], [588, 647], [522, 735], [487, 758], [478, 784], [460, 784], [372, 750], [300, 684], [215, 684], [195, 668], [150, 655]), 74, 0, 7, [P([422, 598], [474, 598], [497, 618], [497, 650], [460, 683], [422, 683], [408, 660], [408, 612]), P([186, 527], [362, 527], [371, 538], [371, 600], [360, 610], [186, 610], [176, 598], [176, 538]), P([602, 594], [684, 594], [686, 625], [675, 637], [618, 637], [606, 625])]));
  b.add(RUBBER, plate(P([84, 398], [152, 398], [152, 666], [84, 666], [72, 652], [72, 412]), 104, 0, 9)); b.add(DARK, box(128, 392, 152, 672, 98), box(160, 655, 195, 687, 50));
  b.add(PALE, drum([[0, 176], [25, 178], [33, 192], [33, 336], [25, 350], [14, 354], [14, 368], [0, 368]], 20).rotateZ(-Math.PI / 2).translate(0, AXIS - 568, 0));
  // The upper half and the lower half. The rails are between them.
  const halves = [P([156, 412], [190, 402], [505, 400], [545, 388], [605, 358], [660, 349], [END, 349], [END, 415], [1205, 415], [1185, 426], [1050, 426], [1030, 413], [652, 413], [642, 440], [642, 470], [612, 505], [432, 508], [390, 496], [156, 496]), P([445, 513], [612, 513], [640, 500], [935, 497], [947, 478], [1035, 478], [1062, 490], [1130, 520], [1182, 540], [END, 540], [END, 597], [1065, 597], [1030, 580], [990, 560], [660, 560], [600, 546], [500, 535])];
  for (const h of halves) b.add(BEIGE, plate(h, 108, 0, 14));
  b.add(BLACK, ...[[418, 436, 488, 447], [494, 436, 518, 446], [1126, 401, 1160, 410], [1672, 356, 1702, 364], [1158, 541, 1190, 548]].map(([a, c, d, e]) => box(a, c, d, e, 110.5, 0, 1)), ...[[226, 480], [381, 480], [726, 395], [942, 396], [452, 549]].map(([x, y]) => drum([[0, -55.5], [5, -55.5], [5, 55.5], [0, 55.5]], 10).rotateX(Math.PI / 2).translate(x, AXIS - y, 0)));
  // The breech, with a slot for one round, and ribbed plates on both sides of it.
  b.add(DARK, box(652, 410, 1037, 500, 70)); b.add(PALE, box(714, 415, 921, 452, 104), box(714, 458, 921, 497, 104), box(714, 415, 740, 497, 106), box(893, 415, 921, 497, 106)); b.add(BLACK, box(738, 437, 896, 471, 105, 0, 1)); b.add(DARK, ...[722, 804, 896].map((x) => box(x, 484, x + 16, 498, 109)), ...[668, 682, 696, 950, 968, 986, 1004, 1020].map((x) => box(x, 422, x + 7, 490, 76)));
  b.add(PALE, ...[556, 575].flatMap((x) => [541, 558].map((y) => box(x - 7, y, x + 7, y + 13, 112))));
  // The sight on its rail.
  b.add(DARK, box(655, 337, 950, 351, 34), ...[668, 690, 890, 905, 930].map((x) => box(x - 4, 333, x + 6, 340, 40)), box(732, 318, 884, 346, 52), box(709, 320, 730, 336, 40)); b.add(BEIGE, plate(P([728, 320], [728, 312], [744, 296], [744, 250], [826, 250], [826, 292], [882, 292], [884, 320]), 58, 0, 5)); b.add(BLACK, box(750, 262, 806, 284, 60, 0, 1)); b.add({ hex: 0x2f8f4a, rough: 0.1, metal: 0.2, glow: 0.4 }, box(823, 256, 828, 288, 44, 0, 1));
  // Under the lower half, segments that take the heat, and the ends of both halves.
  b.add(DARK, ...Array.from({ length: 7 }, (_, i) => box(1190 + i * 67.3, 566, 1190 + i * 67.3 + 63, 611, 84, 0, 5)), box(1710, 345, 1729, 431, 100, 0, 4), box(1712, 541, 1727, 600, 100, 0, 4), box(1100, 405, 1712, 418, 56), box(1100, 538, 1712, 548, 56));
  // The clamps at the back are always closed.
  for (let i = 0; i < CLAMPS; i++) { const x = 1218 + i * 47.4; b.add(PALE, plate(P([x - 17, 378], [x + 17, 378], [x + 17, 402], [x + 9, 430], [x + 9, 525], [x + 17, 552], [x + 17, 577], [x - 17, 577], [x - 17, 552], [x - 9, 525], [x - 9, 430], [x - 17, 402]), 9, -58, 2)); }
  return b.build(stand);
}

/** Where the hinge of a clamp is, from the middle, and how high each one is. */
export const HINGE = (AXIS - 391) * S, CLAMP = (i: number): number => up(1218 + i * 47.4);
/** Half a clamp, hinged at x = 0 and closed toward +x. */
export function clamp(): T.BufferGeometry {
  const b = new Batch(), far = HINGE / S - 1, q = (l: [number, number][]) => l.map(([x, y]) => ({ x, y }));
  b.add(PALE, plate(q([[-14, -17], [12, -17], [40, -9], [far, -10], [far, 10], [40, 9], [12, 17], [-14, 17]]), 9, 5, 2.5)); b.add(DARK, block(-5, 0, 10, 11, 24, 6, 2), block(8, 0, 10.5, 5, 12, 5, 1.5));
  return b.build((p) => { p.multiplyScalar(S); });
}

/** One rail, its tip at y = 0: bright where the round slides along, copper on the outside. `side` is -1 for the left one. */
export const LONG = TRAVEL + 0.16, RAIL = 0.033;
export function rail(side: number): T.BufferGeometry {
  const b = new Batch(), copper: Coat = { hex: 0xd98450, rough: 0.32, metal: 0.5, worn: 0.3 }, steel: Coat = { hex: 0xc4c9ca, rough: 0.22, metal: 0.9, worn: 0.2 };
  b.add(copper, plate([{ x: -0.008, y: -LONG }, { x: 0.012, y: -LONG }, { x: 0.012, y: -0.014 }, { x: 0.004, y: 0 }, { x: -0.008, y: 0 }].map((p) => ({ x: p.x * side, y: p.y })), 0.046, 0, 0.002)); b.add(steel, block(-0.0105 * side, -LONG / 2 - 0.004, 0, 0.006, LONG - 0.008, 0.036, 0.001));
  b.add({ hex: 0x2a2d2e, rough: 0.6, metal: 0.4 }, ...Array.from({ length: 5 }, (_, i) => block(0.002 * side, -0.05 - i * 0.11, 0.0235, 0.007, 0.05, 0.002, 0.0005)));
  return b.build();
}

/** The gauge on its side, which fills from yellow to red like the real one, and the light between the rails. */
export function current(): { group: T.Group; full: { value: number }; hum: { value: number }; clock: { value: number } } {
  const group = new T.Group(), full = uniform(0), hum = uniform(0), clock = uniform(0), q = uv();
  const bar = new T.MeshBasicNodeMaterial({ fog: false }), lit = smoothstep(full.add(0.01), full.sub(0.01), q.x);
  bar.colorNode = mix(vec3(0.03, 0.03, 0.028), mix(vec3(2.2, 1.7, 0.35), vec3(3, 0.25, 0.1), smoothstep(0.35, 0.9, q.x)), lit);
  const gauge = new T.Mesh(new T.PlaneGeometry(96 * S, 24 * S), bar); gauge.position.set((441 - AXIS) * S, up(622), 57 * S); group.add(gauge);
  const arc = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide }), p = positionLocal, x = q.x.sub(0.5).mul(2);
  const bolt = (k: number) => { const n = texture(grime, vec2(q.x.mul(0.25).add(clock.mul(k)), q.y.mul(1.1 * k).sub(clock.mul(1.7 * k)))).r.sub(0.5).abs(); return smoothstep(0.045, 0, n); };
  arc.colorNode = vec3(0.7, 1.9, 4.6).mul(bolt(1).add(bolt(1.9).mul(0.7))).add(vec3(0.05, 0.16, 0.4)).mul(smoothstep(1, 0.8, x.abs())).mul(smoothstep(0, 0.1, q.y)).mul(p.y.mul(0).add(1)).mul(hum);
  const light = new T.Mesh(new T.PlaneGeometry(0.056, 0.52), arc); light.position.set(0, MUZZLE - 0.27, 0.012); light.renderOrder = 3; group.add(light);
  return { group, full, hum, clock };
}
