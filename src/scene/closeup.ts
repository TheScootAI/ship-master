import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BotKind } from '../game/skirmish';
import { MODELS, plate, type BotModel } from './bots3d';

/**
 * The bots and divers as you see them from an aircraft: slim, jointed and with
 * faces. The gunship's heat camera has its own simpler ones in bots3d.ts.
 *
 * Every part has one shade, which the daylight materials read: up to 1 is dark to
 * light metal, PALE is a bare steel skull, and GLOW is an eye or a hot vent.
 */
const PALE = 1.14, GLOW = 1.6, Q = Math.PI / 2;
type Shape = 'box' | 'hull' | 'keel' | 'ball' | 'tube' | 'cone';
/** Shape, shade, middle, size, then how far it tips forward (x) and leans over (z). */
type Bit = [shape: Shape, shade: number, x: number, y: number, z: number, w: number, h: number, d: number, tilt?: number, roll?: number];

function join(bits: Bit[]): T.BufferGeometry {
  return mergeGeometries(bits.map(([shape, shade, x, y, z, w, h, d, tilt = 0, roll = 0]) => {
    let g: T.BufferGeometry = shape === 'ball' ? new T.SphereGeometry(0.5, 12, 9).scale(w, h, d)
      : shape === 'tube' || shape === 'cone' ? new T.CylinderGeometry(shape === 'cone' ? 0.34 : 0.5, 0.5, 1, 9).scale(w, h, d)
        : plate(w, h, d, shape === 'hull' ? 0.72 : 1);
    if (shape === 'keel') { const k = g.attributes.position; for (let i = 0; i < k.count; i++) { const s = 0.72 + 0.28 * (k.getY(i) / h + 0.5); k.setX(i, k.getX(i) * s); k.setZ(i, k.getZ(i) * s); } g.computeVertexNormals(); }
    g.deleteAttribute('uv');
    if (g.index) g = g.toNonIndexed();
    g.setAttribute('temp', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(shade), 1));
    return g.rotateX(tilt).rotateZ(roll).translate(x, y, z);
  }))!;
}
/** The same on both sides. */
const pair = (...bits: Bit[]): Bit[] => bits.flatMap(([s, c, x, y, z, w, h, d, tilt, roll = 0]): Bit[] => [[s, c, x, y, z, w, h, d, tilt, roll], [s, c, -x, y, z, w, h, d, tilt, -roll]]);
/** A limb from one joint to the next, in the plane it swings in. */
const limb = (shape: Shape, shade: number, x: number, y0: number, z0: number, y1: number, z1: number, w: number, d: number): Bit => [shape, shade, x, (y0 + y1) / 2, (z0 + z1) / 2, w, Math.hypot(y1 - y0, z1 - z0) * 1.06, d, Math.atan2(z0 - z1, y0 - y1)];
/** A steel skull with burning eyes. `k` is its size. */
const skull = (y: number, z: number, k: number): Bit[] => [
  ['ball', PALE, 0, y, z, 0.3 * k, 0.32 * k, 0.36 * k], ['box', PALE, 0, y - 0.15 * k, z - 0.07 * k, 0.17 * k, 0.12 * k, 0.17 * k], ['box', 0.1, 0, y - 0.02 * k, z - 0.14 * k, 0.25 * k, 0.09 * k, 0.1 * k],
  ...pair(['box', GLOW, 0.068 * k, y - 0.02 * k, z - 0.175 * k, 0.09 * k, 0.075 * k, 0.06 * k]),
];

const trooper = (): BotModel => ({
  scale: 1.24, legX: 0.17, stride: 0.6, hip: 0.95,
  body: join([
    ['box', 0.42, 0, 0.98, 0, 0.36, 0.2, 0.26], ['tube', 0.3, 0, 1.16, 0.02, 0.19, 0.24, 0.19], ['keel', 0.72, 0, 1.45, 0, 0.56, 0.46, 0.36], ['box', 0.5, 0, 1.44, -0.17, 0.3, 0.3, 0.09], ['tube', 0.25, 0, 1.71, -0.02, 0.13, 0.14, 0.13],
    ...skull(1.88, -0.05, 1),
    ...pair(['ball', 0.62, 0.35, 1.6, 0, 0.24, 0.24, 0.26], ['box', 0.36, 0.2, 0.86, 0.04, 0.13, 0.32, 0.3, 0, 0.12]),
    ['box', 0.4, 0, 1.45, 0.25, 0.36, 0.42, 0.17], ['box', GLOW, 0, 1.5, 0.345, 0.2, 0.05, 0.03], ['box', GLOW, 0, 1.4, 0.345, 0.2, 0.05, 0.03],
    // Rifle, held low across the front.
    limb('tube', 0.55, 0.38, 1.56, 0, 1.22, 0.1, 0.13, 0.13), limb('tube', 0.75, 0.32, 1.22, 0.1, 1.16, -0.3, 0.11, 0.11), limb('tube', 0.55, -0.37, 1.56, 0, 1.24, -0.14, 0.13, 0.13), limb('tube', 0.75, -0.2, 1.24, -0.14, 1.2, -0.56, 0.11, 0.11),
    ['box', 0.3, 0.16, 1.2, -0.3, 0.09, 0.15, 0.62], ['tube', 0.45, 0.16, 1.22, -0.8, 0.06, 0.6, 0.06, Q], ['box', 0.22, 0.16, 1.07, -0.34, 0.07, 0.2, 0.12, 0.25],
  ]),
  leg: join([['ball', 0.45, 0, 0, 0, 0.2, 0.2, 0.22], limb('box', 0.72, 0, 0, 0, -0.42, -0.1, 0.17, 0.2), ['ball', 0.35, 0, -0.44, -0.1, 0.17, 0.17, 0.18], limb('cone', 0.62, 0, -0.84, 0.03, -0.44, -0.1, 0.17, 0.17), ['box', 0.42, 0, -0.9, -0.06, 0.16, 0.09, 0.36]]),
});

const berserker = (): BotModel => ({
  scale: 1.1, legX: 0.27, stride: 0.65, hip: 1.15,
  body: join([
    ['box', 0.4, 0, 1.2, 0, 0.5, 0.28, 0.36], ['tube', 0.3, 0, 1.42, 0.02, 0.3, 0.26, 0.3], ['keel', 0.62, 0, 1.82, 0.02, 0.98, 0.66, 0.56], ['box', 0.45, 0, 1.8, -0.26, 0.5, 0.42, 0.12], ['box', GLOW, 0, 1.72, -0.33, 0.3, 0.06, 0.04], ['box', GLOW, 0, 1.84, -0.33, 0.3, 0.06, 0.04],
    ...skull(2.28, -0.16, 1.15),
    ...pair(['ball', 0.7, 0.6, 2, 0, 0.46, 0.42, 0.46], ['box', 0.5, 0.64, 2.12, 0, 0.38, 0.14, 0.44, 0, -0.35], limb('tube', 0.5, 0.72, 1.96, 0, 1.52, 0.06, 0.2, 0.2), limb('box', 0.72, 0.8, 1.5, 0.08, 1.55, -0.95, 0.22, 0.24), ['box', 0.3, 0.8, 1.6, -0.55, 0.28, 0.2, 0.42]),
    ['box', 0.4, 0, 1.85, 0.36, 0.6, 0.5, 0.2], ...pair(['tube', 0.35, 0.2, 2.15, 0.38, 0.13, 0.5, 0.13], ['box', GLOW, 0.14, 1.85, 0.47, 0.16, 0.26, 0.03]),
  ]),
  leg: join([['ball', 0.45, 0, 0, 0, 0.32, 0.32, 0.34], limb('box', 0.68, 0, 0, 0, -0.52, -0.16, 0.26, 0.3), ['ball', 0.35, 0, -0.54, -0.16, 0.25, 0.25, 0.26], limb('cone', 0.6, 0, -1.02, 0.04, -0.54, -0.16, 0.26, 0.26), ['box', 0.42, 0, -1.09, -0.08, 0.26, 0.12, 0.5]]),
  saw: join([['tube', 0.95, 0, 0, 0, 1, 0.05, 1], ['tube', 0.3, 0, 0, 0, 0.3, 0.14, 0.3], ...Array.from({ length: 10 }, (_, i): Bit => ['box', 0.8, Math.sin(i * 0.6283) * 0.5, 0, Math.cos(i * 0.6283) * 0.5, 0.13, 0.05, 0.13]), ['box', 0.45, 0, 0.03, 0, 0.8, 0.04, 0.1]]),
});

const devastator = (): BotModel => ({
  legX: 0.46, stride: 0.45, hip: 1.35,
  body: join([
    ['box', 0.42, 0, 1.4, 0, 0.62, 0.36, 0.5], ['box', 0.55, 0, 1.36, -0.27, 0.34, 0.44, 0.12], ['keel', 0.6, 0, 2.1, 0.06, 1.35, 1.1, 1.05], ['ball', 0.56, 0, 2.55, 0.12, 1.3, 0.72, 1.12], ['box', 0.48, 0, 1.92, -0.5, 0.74, 0.5, 0.14], ['ball', 0.95, 0, 1.92, -0.58, 0.17, 0.17, 0.06],
    ['box', 0.12, 0, 2.42, -0.42, 0.52, 0.42, 0.2], ...skull(2.42, -0.44, 1.2),
    ...pair(['hull', 0.74, 0.98, 2.62, 0.04, 0.66, 0.62, 0.92, 0, -0.16], ['box', 0.4, 0.98, 2.3, 0.04, 0.5, 0.1, 0.8, 0, -0.16], limb('tube', 0.45, 0.98, 2.35, 0.02, 1.8, 0.1, 0.32, 0.32), ['ball', 0.36, 0.98, 1.78, 0.1, 0.36, 0.36, 0.36], ['tube', 0.42, 0.3, 2.86, 0.52, 0.2, 0.62, 0.2], ['box', GLOW, 0.3, 2.2, 0.62, 0.3, 0.46, 0.04]),
    // The big gun on the right, a rocket fist on the left.
    ['box', 0.66, 1.02, 1.76, -0.5, 0.42, 0.44, 1.1], ['tube', 0.35, 1.02, 1.8, -1.35, 0.19, 0.8, 0.19, Q], ['tube', 0.55, 1.02, 1.8, -1.72, 0.27, 0.2, 0.27, Q], ['box', 0.3, 1.02, 1.5, -0.35, 0.3, 0.28, 0.4], limb('box', 0.62, -1, 1.78, 0.1, 1.68, -0.75, 0.36, 0.38), ['box', 0.42, -1, 1.68, -0.92, 0.42, 0.36, 0.28],
  ]),
  leg: join([['ball', 0.42, 0, 0, 0, 0.5, 0.5, 0.5], limb('box', 0.64, 0, 0, 0, -0.62, -0.18, 0.46, 0.5), ['box', 0.4, 0, -0.64, -0.24, 0.42, 0.26, 0.4], limb('hull', 0.68, 0, -0.62, -0.18, -1.18, 0.08, 0.5, 0.52), ['box', 0.42, 0, -1.26, -0.1, 0.56, 0.18, 0.9]]),
});

const strider = (): BotModel => ({
  legX: 0.95, stride: 0.5, hip: 2.3,
  body: join([
    ['box', 0.4, 0, 2.3, 0, 1.9, 0.32, 0.4], ['hull', 0.66, 0, 2.72, 0.02, 1.15, 0.62, 1.3], ['box', 0.74, 0, 2.86, -0.72, 1.3, 0.95, 0.12, 0.1], ['box', 0.12, 0, 2.95, -0.79, 0.5, 0.12, 0.05, 0.1], ...pair(['box', 0.7, 0.66, 2.86, -0.3, 0.1, 0.8, 0.8], ['tube', 0.36, 0.34, 2.45, -1, 0.15, 0.8, 0.15, Q], ['tube', 0.55, 0.34, 2.45, -1.42, 0.22, 0.18, 0.22, Q]),
    // Its rider.
    ['keel', 0.55, 0, 3.3, 0.2, 0.56, 0.5, 0.38], ...skull(3.74, 0.12, 1.1), ...pair(['ball', 0.62, 0.35, 3.45, 0.18, 0.24, 0.24, 0.26], limb('tube', 0.55, 0.36, 3.42, 0.16, 3.2, -0.36, 0.13, 0.13)),
    ['box', 0.4, 0, 2.8, 0.76, 0.86, 0.6, 0.24], ...pair(['box', GLOW, 0.2, 2.8, 0.89, 0.24, 0.36, 0.03]),
  ]),
  leg: join([['ball', 0.45, 0, 0, 0, 0.46, 0.46, 0.46], limb('box', 0.7, 0, 0, 0, -0.75, 0.62, 0.32, 0.44), ['ball', 0.36, 0, -0.78, 0.62, 0.36, 0.36, 0.36], limb('box', 0.6, 0, -0.78, 0.62, -2.05, -0.02, 0.26, 0.3), limb('tube', 0.85, 0, -1.1, 0.72, -1.9, 0.2, 0.09, 0.09), ['box', 0.42, 0, -2.18, -0.2, 0.52, 0.16, 1.1]]),
});

const hulk = (): BotModel => ({
  legX: 0.72, stride: 0.38, hip: 1.75,
  body: join([
    ['box', 0.42, 0, 1.85, 0, 1.3, 0.55, 0.9], ['keel', 0.56, 0, 2.95, 0.05, 2.2, 1.7, 1.6], ['hull', 0.62, 0, 3.75, 0.1, 1.9, 0.5, 1.45], ['box', 0.48, 0, 2.6, -0.8, 1.2, 0.7, 0.16], ['box', 0.12, 0, 3.3, -0.74, 0.95, 0.42, 0.2], ['box', GLOW, 0, 3.32, -0.86, 0.62, 0.12, 0.06],
    ...pair(['hull', 0.72, 1.52, 3.45, 0.02, 0.98, 0.95, 1.35, 0, -0.14], ['box', 0.92, 1.52, 3.0, 0.02, 0.8, 0.1, 1.2, 0, -0.14], limb('box', 0.46, 1.55, 3.1, 0.05, 2.35, 0.15, 0.55, 0.6), ['cone', 0.4, 0.5, 4.05, 0.62, 0.42, 1, 0.42], ['box', GLOW, 0.5, 2.9, 0.92, 0.6, 0.9, 0.05]),
    ['box', 0.6, 1.58, 2.25, -0.5, 0.74, 0.74, 1.3], ['tube', 0.36, 1.58, 2.3, -1.6, 0.34, 1.1, 0.34, Q], ['cone', 0.55, 1.58, 2.3, -2.15, 0.54, 0.4, 0.54, Q], ['tube', 0.5, 1.58, 1.82, -0.4, 0.42, 1, 0.42, Q],
    ['box', 0.6, -1.58, 2.25, -0.45, 0.68, 0.72, 1.2], ...[0.26, -0.26].flatMap((x): Bit[] => [['box', 0.45, -1.58 + x, 2.25, -1.4, 0.16, 0.5, 0.95], ['box', 0.85, -1.58 + x * 0.8, 2.25, -1.92, 0.12, 0.36, 0.24]]),
  ]),
  leg: join([['ball', 0.42, 0, 0, 0, 0.78, 0.78, 0.8], limb('box', 0.6, 0, 0, 0, -0.75, -0.2, 0.72, 0.8), ['box', 0.4, 0, -0.78, -0.32, 0.62, 0.36, 0.5], limb('hull', 0.66, 0, -0.75, -0.2, -1.5, 0.1, 0.8, 0.84), ['box', 0.42, 0, -1.62, -0.12, 0.92, 0.26, 1.35]]),
});

/** Those with a close version. Buildings and tanks look fine as they are. */
export const CLOSE: Partial<Record<BotKind, () => BotModel>> = { trooper, berserker, devastator, strider, hulk };
export const modelNear = (kind: BotKind): BotModel => (CLOSE[kind] ?? MODELS[kind])();

/**
 * A diver: black armor with yellow trim, a full helmet, a pack, and a cape in the
 * color of the player. For these shades see `armor` in daylight.ts.
 */
const CLOTH = 0.4, SUIT = 0.6, PLATE = 0.78, TRIM = 0.9, HELMET = 1.5, VISOR = 1.7;
/** Cloth over the shoulders and down the back, in folds that open toward the hem, which is torn. */
function cape(): T.BufferGeometry {
  const N = 14, M = 9, at = (i: number, j: number) => {
    const u = i / N * 2 - 1, v = j / M, wide = 0.3 + 0.17 * v, fold = Math.sin(u * 9.2 + 0.7) * 0.6 + Math.sin(u * 15 + 2) * 0.4, hang = Math.max(0, (v - 0.14) / 0.86);
    const long = 1.16 + 0.05 * Math.sin(u * 13 + 1) + 0.03 * Math.sin(u * 31), top = v < 0.14 ? v / 0.14 : 1; // up over the shoulders first, then down
    return new T.Vector3(u * wide - 0.05 * hang + 0.015 * fold * hang, 1.6 - 0.05 * u * u - 0.03 * top - hang * long, 0.04 + 0.36 * top + 0.2 * hang ** 1.6 + (0.02 + 0.055 * hang) * fold * top - 0.1 * u * u * (1 - 0.4 * hang));
  };
  const p: number[] = [], tri = (...q: T.Vector3[]) => { for (const v of q) p.push(v.x, v.y, v.z); };
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); tri(a, d, c); tri(a, c, b); const back = (v: T.Vector3) => v.clone().setZ(v.z - 0.012); tri(back(a), back(c), back(d)); tri(back(a), back(b), back(c)); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
  g.setAttribute('temp', new T.BufferAttribute(new Float32Array(p.length / 3).fill(CLOTH), 1));
  return g;
}
export const DIVER_CLOSE = (): BotModel => ({
  scale: 1.25, legX: 0.15, stride: 0.8, hip: 0.9,
  body: mergeGeometries([cape(), join([
    ['box', SUIT, 0, 0.95, 0, 0.36, 0.22, 0.26], ['box', TRIM, 0, 1.05, -0.01, 0.38, 0.05, 0.28], ['keel', PLATE, 0, 1.32, 0, 0.54, 0.46, 0.34], ['box', SUIT, 0, 1.18, -0.15, 0.3, 0.16, 0.1], ['box', TRIM, 0.13, 1.4, -0.175, 0.12, 0.1, 0.02],
    ['ball', HELMET, 0, 1.76, -0.01, 0.31, 0.33, 0.35], ['box', HELMET, 0, 1.66, -0.1, 0.2, 0.14, 0.18], ['box', VISOR, 0, 1.77, -0.145, 0.22, 0.09, 0.1], ['box', TRIM, 0, 1.93, 0.02, 0.05, 0.03, 0.22],
    ...pair(['ball', PLATE, 0.35, 1.5, 0, 0.27, 0.27, 0.3], ['box', TRIM, 0.44, 1.5, 0, 0.05, 0.16, 0.14, 0, -0.2]),
    ['box', PLATE, 0, 1.36, 0.25, 0.38, 0.44, 0.18], ['tube', SUIT, 0.14, 1.36, 0.36, 0.11, 0.4, 0.11],
    limb('tube', SUIT, 0.38, 1.47, 0, 1.16, 0.08, 0.15, 0.15), limb('tube', PLATE, 0.32, 1.16, 0.08, 1.16, -0.3, 0.13, 0.13), limb('tube', SUIT, -0.37, 1.47, 0, 1.2, -0.16, 0.15, 0.15), limb('tube', PLATE, -0.24, 1.2, -0.16, 1.2, -0.56, 0.13, 0.13),
    ['box', SUIT, 0.14, 1.22, -0.36, 0.1, 0.17, 0.72], ['tube', PLATE, 0.14, 1.25, -0.9, 0.055, 0.5, 0.055, Q], ['box', SUIT, 0.14, 1.08, -0.4, 0.07, 0.2, 0.13, 0.25],
  ])])!,
  leg: join([limb('box', SUIT, 0, 0, 0, -0.42, -0.05, 0.19, 0.23), ['box', PLATE, 0, -0.2, -0.12, 0.17, 0.26, 0.07], ['ball', PLATE, 0, -0.43, -0.07, 0.19, 0.19, 0.2], limb('box', PLATE, 0, -0.43, -0.05, -0.82, 0.04, 0.18, 0.21), ['box', SUIT, 0, -0.85, -0.05, 0.18, 0.12, 0.36]]),
});
