import * as T from 'three/webgpu';
import { normalLocal, Fn, float, mix, positionLocal, positionWorld, smoothstep, texture, uniform, userData, uv, vec2, vec3 } from 'three/tsl';
import { mottle } from './daylight';
import { BLACK, FACE, FOOT, FORE, Form, PELVIS, RIG, SHIN, SHOULDER, STEEL, TAU, THIGH, TORSO, UPPER, ball, box, cowl, mirrored, pill, pin, place, scarf, type V3 } from './forms';
import { cloth, weave } from './outdoors';
import { Batch, coating, type Coat } from './paint';
import { SUITS } from './wardrobe';

// A diver from the front and from close by: armor, helmet, rifle and all. In meters, feet at zero, facing +z.
// Every part of the body is a form, a tube that changes from height to height, and the armor is laid onto those.

export type HelmetKind = 'classic' | 'brim' | 'ace';
export interface Outfit { plate: number; second: number; trim: number; suit: number; helmet: HelmetKind; visor: [number, number, number]; /** What they carry on the chest. */ rig: 'pouches' | 'shells' | 'plain' | 'none'; /** Round ones, stacked ones, or a big one on the left. */ pads: 'round' | 'stacked' | 'guard'; /** Plates on the legs, or just trousers with pockets. */ legs: 'plates' | 'cloth'; coat?: boolean; crest?: boolean; size?: number }
/** What everybody wears who has no outfit of their own (`SUITS` in wardrobe.ts). The cape has the color of their place in the squad. */
export const OUTFITS: Record<string, Outfit> = {
  UncleBob: { plate: 0x5f6644, second: 0x44472f, trim: 0xc7a44a, suit: 0x24231c, helmet: 'brim', visor: [1.2, 0.5, 0.1], rig: 'shells', pads: 'round', legs: 'cloth', coat: true, size: 1.02 },
  'Firo-Argent': { plate: 0x9aa1a5, second: 0x2f3338, trim: 0xd19a26, suit: 0x1a1a1f, helmet: 'ace', visor: [1.1, 0.8, 0.4], rig: 'plain', pads: 'stacked', legs: 'plates', coat: true, crest: true },
  Fibi: { plate: 0xbab6ab, second: 0x33373b, trim: 0xe2632a, suit: 0x1b1d20, helmet: 'ace', visor: [0.5, 1, 1.2], rig: 'pouches', pads: 'guard', legs: 'cloth', size: 0.95 },
};
/** For somebody whose armor is all their own. */
const PLAIN: Outfit = { plate: 0x9a9d9e, second: 0x666c6f, trim: 0xd2bd35, suit: 0x1b1d20, helmet: 'ace', visor: [1, 1, 1], rig: 'none', pads: 'round', legs: 'plates' };

const BRIM = new Form([[0.15, 0.142, 0.176, 0.165, 2.1], [0.172, 0.126, 0.146, 0.148, 2.2], [0.2, 0.119, 0.133, 0.14, 2.3], [0.245, 0.099, 0.108, 0.119, 2.2], [0.282, 0.06, 0.065, 0.074, 2], [0.3, 0.001, 0.001, 0.001, 2]]);

function helmetParts(kind: HelmetKind, o: Outfit, b: Batch, glass: Batch): void {
  const own: Coat = { hex: o.plate, rough: 0.36, metal: 0.35, scale: 0.35 }, second: Coat = { hex: o.second, rough: 0.42, metal: 0.45, scale: 0.35 }, trim: Coat = { hex: o.trim, rough: 0.45, metal: 0.2, scale: 0.35 }, shine: Coat = { hex: 0xffffff };
  const both = (f: (s: number) => T.BufferGeometry[]) => [...f(1), ...f(-1)], span = (s: number, a: number, c: number): [number, number] => (s > 0 ? [a, c] : [-c, -a]);
  const ear = (s: number, r: number) => [place(pin(r, 0.022, r * 0.92, 28), s * 0.112, 0.128, -0.004, 0, 0, -s * Math.PI / 2)];
  b.add(BLACK, FACE.tube(0.0, 0.05, 4, 32, -0.003)); // the neck goes in here
  if (kind === 'classic') {
    b.add(own, FACE.tube(0.03, 0.284, 22, 44));
    b.add(BLACK, FACE.plate(0.104, 0.179, -1.32, 1.32, 0.0025, { n: 4, m: 20, soft: 0.002 })); // what the visor sits in
    glass.add(shine, FACE.plate((k) => 0.112 + 0.01 * Math.abs(k * 2 - 1) ** 2, 0.171, -1.22, 1.22, 0.007, { n: 6, m: 26, soft: 0.003 }));
    b.add(second, FACE.plate(0.17, (k) => 0.194 - 0.006 * Math.abs(k * 2 - 1), -1.38, 1.38, 0.018, { n: 3, m: 22, soft: 0.004 })); // a brow
    b.add(own, FACE.plate((k) => 0.012 + 0.028 * Math.abs(k * 2 - 1), (k) => 0.1 + 0.014 * Math.abs(k * 2 - 1), -0.92, 0.92, 0.019, { n: 6, m: 14 })); // the jaw
    b.add(second, FACE.plate(0.03, 0.086, -0.34, 0.34, 0.03, { n: 4, m: 6 }));
    b.add(BLACK, ...[0, 1, 2].map((i) => FACE.plate(0.04 + i * 0.0145, 0.047 + i * 0.0145, -0.24, 0.24, 0.0315, { n: 1, m: 5, soft: 0.001 })));
    b.add(trim, ...both((s) => [FACE.plate(0.2, 0.268, ...span(s, 0.42, 0.72), 0.0025, { n: 6, m: 3, soft: 0.001 }), FACE.plate(0.2, 0.268, ...span(s, Math.PI - 0.72, Math.PI - 0.42), 0.0025, { n: 6, m: 3, soft: 0.001 })]), ...both((s) => [FACE.plate(0.05, 0.08, ...span(s, 0.5, 0.62), 0.0225, { n: 2, m: 2, soft: 0.001 })]));
    b.add(second, FACE.plate(0.196, 0.277, -0.3, 0.3, 0.011, { n: 7, m: 6 }), FACE.plate(0.1, 0.277, Math.PI - 0.32, Math.PI + 0.32, 0.013, { n: 8, m: 6 }), ...both((s) => ear(s, 0.042)));
    b.add(trim, ...both((s) => [place(pin(0.019, 0.03, 0.019, 20), s * 0.112, 0.128, -0.004, 0, 0, -s * Math.PI / 2)])); b.add(BLACK, place(pin(0.0028, 0.12, 0.002, 8), 0.119, 0.2, -0.035)); b.add(STEEL, place(ball(0.0055), 0.119, 0.262, -0.035));
  } else if (kind === 'brim') { // a steel hat over a mask
    b.add(second, FACE.tube(0.02, 0.2, 14, 40));
    b.add(own, BRIM.tube(0.152, 0.299, 16, 44), BRIM.ring(0.147, 0.158, 0.003, 44, 0.003));
    b.add(BLACK, FACE.plate(0.096, 0.156, -1.2, 1.2, 0.004, { n: 3, m: 20, soft: 0.002 }));
    glass.add(shine, FACE.plate((k) => 0.106 + 0.008 * Math.abs(k * 2 - 1), 0.149, -1.06, 1.06, 0.008, { n: 5, m: 24, soft: 0.003 }));
    b.add(own, FACE.plate((k) => 0.008 + 0.034 * Math.abs(k * 2 - 1), (k) => 0.094 + 0.012 * Math.abs(k * 2 - 1), -0.86, 0.86, 0.022, { n: 6, m: 14 }), ...both((s) => [FACE.plate(0.04, 0.15, ...span(s, 1.12, 1.95), 0.012, { n: 6, m: 6 })]));
    b.add(second, FACE.plate(0.034, 0.088, -0.15, 0.15, 0.034, { n: 4, m: 4 }));
    b.add(BLACK, ...both((s) => [0, 1, 2].map((i) => FACE.plate(0.043 + i * 0.013, 0.05 + i * 0.013, ...span(s, 0.24, 0.52), 0.0235, { n: 1, m: 3, soft: 0.001 }))), BRIM.ring(0.176, 0.184, 0.0018, 44, 0.001));
    b.add(trim, BRIM.plate(0.19, 0.272, -0.13, 0.13, 0.004, { n: 7, m: 3, soft: 0.002 }), ...both((s) => [place(pin(0.013, 0.012, 0.013, 16), s * 0.122, 0.166, 0.05, 0, 0, -s * Math.PI / 2)]));
  } else { // all visor
    b.add(own, FACE.tube(0.03, 0.284, 22, 44));
    const low = (k: number) => 0.052 + 0.034 * Math.abs(k * 2 - 1) ** 1.6, high = (k: number) => 0.216 - 0.018 * Math.abs(k * 2 - 1) ** 2;
    b.add(trim, FACE.plate((k) => low(k) - 0.009, (k) => high(k) + 0.009, -1.17, 1.17, 0.006, { n: 9, m: 24, soft: 0.003 }));
    glass.add(shine, FACE.plate(low, high, -1.08, 1.08, 0.0105, { n: 12, m: 28, soft: 0.004, puff: 0.004 }));
    b.add(second, FACE.plate((k) => 0.006 + 0.03 * Math.abs(k * 2 - 1), (k) => 0.04 + 0.034 * Math.abs(k * 2 - 1) ** 1.6, -0.9, 0.9, 0.017, { n: 4, m: 14 }));
    b.add(BLACK, ...both((s) => [FACE.plate(0.022, 0.034, ...span(s, 0.12, 0.4), 0.0185, { n: 1, m: 3, soft: 0.001 })]));
    b.add(second, FACE.plate(0.225, 0.28, -0.42, 0.42, 0.007, { n: 6, m: 7 }), FACE.plate(0.08, 0.28, Math.PI - 0.5, Math.PI + 0.5, 0.01, { n: 8, m: 7 }), ...both((s) => ear(s, 0.046)));
    b.add(trim, ...both((s) => [place(box(0.012, 0.075, 0.03, 0.004), s * 0.121, 0.15, -0.012, -0.35), place(pin(0.014, 0.028, 0.014, 18), s * 0.112, 0.122, 0.004, 0, 0, -s * Math.PI / 2)]));
  }
}

/** The carbine everyone goes down with. Along y, muzzle down, and its top faces +z. */
function rifle(): Batch {
  const b = new Batch(), gun: Coat = { hex: 0x2c3032, rough: 0.42, metal: 0.5, scale: 0.3 }, grip: Coat = { hex: 0x4b463a, rough: 0.7, metal: 0.1, scale: 0.3 };
  b.add(gun, place(box(0.046, 0.27, 0.075, 0.01), 0, -0.02, 0), place(box(0.038, 0.17, 0.05, 0.008), 0, -0.23, 0.006), place(box(0.03, 0.14, 0.032, 0.006), 0, 0.17, 0.004), place(box(0.03, 0.1, 0.034, 0.006), 0, -0.03, 0.062));
  b.add(grip, place(box(0.044, 0.055, 0.115, 0.012), 0, 0.245, -0.022), place(box(0.034, 0.05, 0.1, 0.012), 0, 0.07, -0.078, 0.35), place(box(0.034, 0.075, 0.135, 0.008), 0, -0.075, -0.085, -0.12), place(box(0.043, 0.13, 0.044, 0.01), 0, -0.22, -0.018));
  b.add(STEEL, place(pin(0.011, 0.2, 0.011, 14), 0, -0.4, 0.008)); b.add(BLACK, place(pin(0.017, 0.07, 0.017, 16), 0, -0.49, 0.008), place(pin(0.02, 0.1, 0.02, 18), 0, -0.01, 0.092), ...[0, 1, 2, 3, 4, 5].map((i) => place(box(0.024, 0.01, 0.012, 0.002), 0, -0.15 - i * 0.022, 0.034)));
  b.add({ hex: 0xe3b21c, rough: 0.5 }, place(box(0.048, 0.03, 0.02, 0.003), 0, -0.11, 0.018)); b.add({ hex: 0x9fd8ff, glow: 0.5 }, place(pin(0.0155, 0.003, 0.0155, 16), 0, 0.0415, 0.092));
  return b;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** How somebody stands. Hands are where they are in front of the chest, `out` counts away from the body, and `elbow` is where that points. */
export interface Stance {
  sink: number; shift: number; tilt: number; /** The hips turn, and how far apart the feet are, ahead or back. */ turn: number; step: number;
  chest: V3; head: V3; left: { hand: V3; elbow: V3; wrist: V3 }; right: { hand: V3; elbow: V3; wrist: V3 };
  /** How closed the right hand is, 0 to 1. */ grip?: number;
}
const EASY = { hand: [0.33, -0.12, 0.055] as V3, elbow: [0.55, 0.1, -0.9] as V3, wrist: [0, 0, 0] as V3 };
export const STAND: Stance = { sink: 0.012, shift: 0, tilt: 0, turn: 0, step: 0, chest: [0, 0, 0], head: [0, 0, 0], left: EASY, right: EASY };
/** The salute of Super Earth, after the picture that Scott sent: the elbow low and out, the forearm straight up, and a fist beside the helmet. The other arm hangs. */
const RAISED = { hand: [0.335, 0.49, 0.175] as V3, elbow: [0.4, -1, -0.12] as V3, wrist: [0, 0.35, 0] as V3 };
export const SALUTE: Stance = { ...STAND, sink: 0, chest: [-0.05, 0, 0], head: [-0.09, 0, 0], right: RAISED, left: { hand: [0.29, -0.15, 0.01], elbow: [0.6, 0.1, -0.9], wrist: [0, 0, 0] }, grip: 1 };
export const FIST: Stance = { ...STAND, sink: 0.02, chest: [-0.08, 0.1, 0.03], head: [-0.12, 0, 0], left: EASY, right: { hand: [0.3, 0.86, 0.12], elbow: [1, -0.3, 0.5], wrist: [0, 0.35, 0] }, grip: 1 };
export const HIPS: Stance = { ...STAND, shift: 0.03, turn: 0.1, chest: [-0.02, -0.08, 0.02], head: [0, 0.08, 0], left: { hand: [0.2, -0.05, 0.1], elbow: [1, 0.05, -0.35], wrist: [0.5, 0, 0] }, right: { hand: [0.2, -0.05, 0.1], elbow: [1, 0.05, -0.35], wrist: [0.5, 0, 0] } };
const mixed = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export function between(a: Stance, b: Stance, k: number): Stance {
  if (k <= 0) return a; if (k >= 1) return b;
  // A hand on its way up goes around the body and not through it.
  const arm = (p: Stance['left'], q: Stance['left']) => { const hand = mixed(p.hand, q.hand, k), bow = Math.sin(Math.PI * k) * Math.min(0.12, Math.abs(q.hand[1] - p.hand[1]) * 0.3); hand[0] += bow; hand[2] += bow; return { hand, elbow: mixed(p.elbow, q.elbow, k), wrist: mixed(p.wrist, q.wrist, k) }; };
  return { sink: lerp(a.sink, b.sink, k), shift: lerp(a.shift, b.shift, k), tilt: lerp(a.tilt, b.tilt, k), turn: lerp(a.turn, b.turn, k), step: lerp(a.step, b.step, k), chest: mixed(a.chest, b.chest, k), head: mixed(a.head, b.head, k), left: arm(a.left, b.left), right: arm(a.right, b.right), grip: lerp(a.grip ?? 0, b.grip ?? 0, k) };
}

/** A fist in a glove, hanging from the wrist like the open hand: knuckles down, and the back of it out to side `s`. */
export function closed(b: Batch, s: number, back: Coat, glove: Coat = BLACK): void {
  b.add(glove, place(box(0.046, 0.078, 0.084, 0.016), s * 0.002, -0.052, 0.002), // the palm, and then four fingers folded into it
    ...[0, 1, 2, 3].flatMap((i) => { const z = 0.033 - i * 0.0215; return [place(pill(0.0122, 0.022), s * 0.006, -0.094, z, 0, 0, Math.PI / 2), place(pill(0.0118, 0.026), -s * 0.021, -0.078, z), place(pill(0.0108, 0.016), -s * 0.027, -0.058, z, 0, 0, s * 0.5)]; }),
    place(pill(0.0125, 0.03), -s * 0.029, -0.064, 0.032, 0.35, 0, 0), place(pill(0.012, 0.024), -s * 0.036, -0.08, 0.014, 1.25, 0, 0));
  b.add(back, place(box(0.012, 0.056, 0.064, 0.005), s * 0.026, -0.05, 0.002), ...[0, 1, 2, 3].map((i) => place(box(0.013, 0.013, 0.015, 0.004), s * 0.019, -0.095, 0.033 - i * 0.0215)));
}

/**
 * Your own right hand as a fist, in black leather, seen from behind: the back of it is what you look at, with a
 * guard over the knuckles, seams to every finger and a strap around the wrist.
 */
export function gauntlet(b: Batch, trim: Coat): void {
  const leather: Coat = { hex: 0x6a635a, rough: 0.46, metal: 0, tile: 'cloth', scale: 0.05 }, guard: Coat = { hex: 0x5a5e62, rough: 0.38, metal: 0.7, worn: 0.5, scale: 0.12 }, seam: Coat = { hex: 0x141414, rough: 0.8 };
  closed(b, 1, leather, leather);
  b.add(leather, place(box(0.03, 0.07, 0.088, 0.013), 0.017, -0.053, 0.002, 0, 0, -0.06), place(box(0.034, 0.05, 0.066, 0.014), 0.004, -0.014, 0));
  const across = (i: number) => 0.0345 - i * 0.0218;
  b.add(leather, ...[0, 1, 2, 3].map((i) => place(pill(0.0118, 0.012), 0.022, -0.09 + (i === 3 ? 0.005 : i === 0 ? 0.002 : 0), across(i), 0, 0, 0.35)));
  b.add(guard, ...[0, 1, 2, 3].map((i) => place(box(0.012, 0.021, 0.0185, 0.005), 0.0345, -0.087 + (i === 3 ? 0.005 : i === 0 ? 0.002 : 0), across(i), 0, 0, 0.22)), place(box(0.007, 0.034, 0.05, 0.003), 0.033, -0.05, 0.002));
  b.add(trim, place(box(0.004, 0.005, 0.05, 0.001), 0.0368, -0.0385, 0.002), place(box(0.004, 0.005, 0.05, 0.001), 0.0368, -0.0615, 0.002));
  b.add(seam, ...[0, 1, 2].map((i) => place(box(0.003, 0.05, 0.0025, 0.001), 0.0325, -0.052, 0.0236 - i * 0.0218)), place(box(0.05, 0.0025, 0.07, 0.001), 0.002, -0.021, 0));
  b.add(leather, place(box(0.066, 0.016, 0.076, 0.007), 0.002, 0.0, 0)); b.add(guard, place(box(0.006, 0.013, 0.02, 0.002), 0.0355, 0.0, -0.008));
}

/** One diver. */
export class Trooper {
  readonly body = new T.Group();
  readonly head = new T.Group();
  /** 0 is spotless and 1 is straight out of a fire. */
  readonly soot = uniform(0.7);
  /** How high the ground under them is: the mud starts there. */
  readonly ground = uniform(0);
  private fist!: T.Group;
  private hips = new T.Group();
  private chest = new T.Group();
  private arms: { pad: T.Group; top: T.Group; low: T.Group; hand: T.Group; side: number }[] = [];
  private legs: { top: T.Group; low: T.Group; foot: T.Group; side: number }[] = [];
  private size: number;
  /** The color of the cape, as deep as cloth is. */
  private cape = uniform(new T.Vector3());

  constructor(name: string, wind: T.Node<'float'>, gust: T.Node<'float'>, seed = 0) {
    const kit = SUITS[name], o = OUTFITS[name] ?? PLAIN; this.size = o.size ?? 1;
    const coat = this.sooty(seed), glass = mirrored(kit?.visor ?? o.visor);
    const own: Coat = { hex: o.plate, rough: 0.4, metal: 0.35, scale: 0.4 }, second: Coat = { hex: o.second, rough: 0.46, metal: 0.4, scale: 0.4 }, trim: Coat = { hex: o.trim, rough: 0.5, metal: 0.2, scale: 0.4 }, suit: Coat = { hex: o.suit, rough: 0.92, metal: 0, tile: 'cloth', scale: 0.16 }, strap: Coat = { hex: 0x2b2a24, rough: 0.9, metal: 0, tile: 'cloth', scale: 0.1 }, pocket: Coat = { hex: o.second, rough: 0.9, metal: 0, tile: 'cloth', scale: 0.12 };
    const put = (to: T.Object3D, b: Batch, m: T.Material = coat) => { const q = new T.Mesh(b.build(), m); q.castShadow = q.receiveShadow = true; to.add(q); return q; };
    const both = (f: (s: number) => T.BufferGeometry[]) => [...f(1), ...f(-1)], span = (s: number, a: number, c: number): [number, number] => (s > 0 ? [a, c] : [-c, -a]);

    // Hips: the belt, what hangs on it, and the plates over it.
    const hips = new Batch();
    if (kit) kit.hips(hips); else {
    hips.add(suit, PELVIS.tube(-0.16, 0.1, 8, 32)); hips.add(strap, PELVIS.ring(0.018, 0.066, 0.012, 36));
    hips.add(second, PELVIS.plate((k) => -0.158 + 0.05 * Math.abs(k * 2 - 1), 0.012, (k) => -0.2 - 0.26 * k, (k) => 0.2 + 0.26 * k, 0.024, { n: 7, m: 7 }), ...both((s) => [PELVIS.plate((k) => -0.105 + 0.03 * (s > 0 ? 1 - k : k), 0.012, ...span(s, 1.02, 1.95), 0.026, { n: 5, m: 7 })]));
    hips.add(STEEL, PELVIS.plate(0.014, 0.07, -0.2, 0.2, 0.021, { n: 3, m: 4 })); hips.add(trim, PELVIS.plate(0.03, 0.054, -0.1, 0.1, 0.025, { n: 2, m: 3, soft: 0.002 }));
    hips.add(pocket, ...[[0.52, 0.06], [-0.55, 0.055], [-0.86, 0.05]].flatMap(([a, w]) => { const [x, , z] = PELVIS.point(0.03, a, 0.03); return [place(box(w, 0.085, 0.042, 0.012), x, 0.012, z, 0, a)]; }));
    hips.add(BLACK, ...[0.52, -0.55, -0.86].map((a) => { const [x, , z] = PELVIS.point(0.03, a, 0.045); return place(box(0.03, 0.034, 0.028, 0.004), x, 0.04, z, 0, a); }));
    }
    if (o.coat) { // down to the knees, and open in front
      const skirt = new Form([[0.03, 0.172, 0.122, 0.13], [-0.1, 0.196, 0.142, 0.155], [-0.25, 0.222, 0.17, 0.19], [-0.42, 0.245, 0.195, 0.215]]), fold = (a: number, y: number) => 0.007 * Math.sin(a * 11) * Math.min(1, (0.03 - y) * 4), cloth: Coat = { hex: o.crest ? 0x1b1c20 : 0x3a3b29, rough: 0.93, tile: 'cloth', scale: 0.14 };
      for (const g of [skirt.plate((k) => -0.4 + 0.05 * Math.abs(k * 2 - 1), 0.02, 0.42, TAU - 0.42, 0.006, { n: 9, m: 46, soft: 0.002, under: -0.002 })]) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), q = fold(a, p.getY(i)); p.setXYZ(i, p.getX(i) + Math.sin(a) * q, p.getY(i), p.getZ(i) + Math.cos(a) * q); } hips.add(cloth, g); }
      hips.add(trim, ...[1, -1].map((s) => skirt.plate(-0.35, 0.01, ...span(s, 0.4, 0.46), 0.009, { n: 8, m: 1, soft: 0.001 })));
    }
    put(this.hips, hips);

    // Chest: a breastplate, plates down the belly, a collar that the helmet stands in, and a pack on the back.
    const chest = new Batch();
    if (kit) { chest.add(kit.cloth, TORSO.tube(-0.1, 0.38, 16, 40, 0.004)); chest.add(kit.neck, TORSO.tube(0.375, 0.6, 8, 40)); kit.chest(chest, true); } else {
    chest.add(suit, TORSO.tube(-0.1, 0.6, 22, 40));
    chest.add(second, ...[0, 1, 2].map((i) => TORSO.plate((k) => -0.02 + i * 0.056 + 0.01 * Math.abs(k * 2 - 1), (k) => 0.03 + i * 0.056 + 0.01 * Math.abs(k * 2 - 1), -0.62 - i * 0.07, 0.62 + i * 0.07, 0.016, { n: 3, m: 9 })), ...both((s) => [TORSO.plate(0.0, 0.14, ...span(s, 0.92, 1.9), 0.012, { n: 5, m: 6 })]));
    chest.add(own, ...both((s) => [TORSO.plate((k) => { const mid = s > 0 ? k : 1 - k; return 0.162 + 0.03 * mid; }, (k) => { const mid = s > 0 ? k : 1 - k; return 0.418 - 0.075 * mid ** 2; }, ...span(s, 0.09, 1.28), 0.03, { n: 12, m: 11, puff: 0.007, soft: 0.007 })]), TORSO.plate(0.15, 0.405, Math.PI - 1.2, Math.PI + 1.2, 0.03, { n: 8, m: 12 }));
    chest.add(second, TORSO.plate((k) => 0.15 + 0.014 * Math.abs(k * 2 - 1), 0.4, (k) => -0.17 - 0.12 * k, (k) => 0.17 + 0.12 * k, 0.041, { n: 9, m: 6 }));
    chest.add(trim, ...both((s) => [TORSO.plate(0.205, 0.217, ...span(s, 0.42, 1.12), 0.042, { n: 1, m: 6, soft: 0.002, under: 0.03 })]), TORSO.plate(0.33, 0.338, -0.15, 0.15, 0.0435, { n: 1, m: 4, soft: 0.001 }), TORSO.plate(0.345, 0.374, 0.35, 0.56, 0.0385, { n: 2, m: 3, soft: 0.001 }));
    }
    // The collar.
    const neck = new Form([[0.42, 0.135, 0.125, 0.13], [0.455, 0.122, 0.118, 0.122], [0.49, 0.112, 0.112, 0.115]]);
    chest.add(kit?.knuckles ?? second, neck.ring(0.425, 0.468, 0.004, 40)); chest.add(kit?.knuckles ?? own, neck.ring(0.47, 0.488, 0.003, 40));
    if (!kit) {
    // Straps over the shoulders, and the clasps that hold the cape.
    chest.add(strap, ...both((s) => [TORSO.plate(0.36, 0.436, ...span(s, 0.62, 0.86), 0.05, { n: 5, m: 2, soft: 0.002 })])); chest.add(STEEL, ...both((s) => { const [x, y, z] = TORSO.point(0.375, 0.74, 0.056); return [place(pin(0.022, 0.016, 0.02, 22), s * x, y, z, Math.PI / 2 - 0.35, s * 0.6)]; }));
    chest.add(trim, ...both((s) => { const [x, y, z] = TORSO.point(0.375, 0.74, 0.066); return [place(pin(0.009, 0.012, 0.009, 14), s * x, y, z, Math.PI / 2 - 0.35, s * 0.6)]; }));
    const sling = o.rig === 'shells' ? -1 : 1; // the strap of the rifle, across the chest to the other shoulder
    chest.add(strap, TORSO.plate(-0.02, 0.425, (k) => sling * (0.5 - 1.22 * k) - 0.085, (k) => sling * (0.5 - 1.22 * k) + 0.085, 0.049, { n: 18, m: 2, soft: 0.002, under: 0.03 }));
    { const [x, , z] = TORSO.point(0.15, sling * 0.03, 0.053); chest.add(STEEL, place(box(0.05, 0.03, 0.008, 0.003), x, 0.15, z, 0, 0, -sling * 0.55)); }
    chest.add(second, place(box(0.27, 0.27, 0.085, 0.022), 0, 0.27, -0.195)); chest.add(BLACK, ...both((s) => [place(pin(0.036, 0.2, 0.036, 20), s * 0.085, 0.27, -0.252)]));
    }
    if (o.rig === 'pouches') { for (const a of [-0.62, 0, 0.62]) { const [x, , z] = TORSO.point(0.125, a, 0.032); chest.add(pocket, place(box(0.082, 0.088, 0.044, 0.012), x, 0.112, z, 0, a)); chest.add(strap, place(box(0.086, 0.03, 0.048, 0.008), x, 0.146, z, 0, a)); chest.add(STEEL, place(box(0.016, 0.02, 0.05, 0.003), x + 0.004 * Math.sin(a), 0.13, z + 0.003, 0, a)); } }
    if (o.rig === 'shells') for (let i = 0; i < 13; i++) { // a belt of them, from one shoulder to the other hip
      const k = i / 12, y = 0.375 - 0.31 * k, a = 0.66 - 1.3 * k, [x, , z] = TORSO.point(y, a, 0.05 - 0.012 * k);
      chest.add({ hex: 0x6e1f16, rough: 0.55 }, place(pin(0.0105, 0.05, 0.0105, 12), x, y, z, 0, a, -0.72)); chest.add({ hex: 0x9a7430, rough: 0.35, metal: 0.9 }, place(pin(0.0112, 0.016, 0.0112, 12).translate(0, -0.027, 0), x, y, z, 0, a, -0.72));
      if (i) chest.add(strap, place(box(0.036, 0.05, 0.016, 0.004), x, y, z - 0.01, 0, a, -0.72));
    }
    if (o.rig === 'plain') { const [x, , z] = TORSO.point(0.3, 0.62, 0.044); chest.add(BLACK, place(box(0.05, 0.075, 0.022, 0.006), x, 0.285, z + 0.006, -0.12, 0.6)); chest.add({ hex: 0x7fe0a8, glow: 1.1 }, place(box(0.034, 0.02, 0.004, 0.001), x + 0.0075, 0.3, z + 0.018, -0.12, 0.6)); chest.add(STEEL, ...[0, 1, 2].map((i) => place(ball(0.008), -x - 0.012 + i * 0.02, 0.33, z + 0.006 + 0.004 * i))); }
    this.chest.position.y = RIG.chest; put(this.chest, chest);

    // Arms.
    for (const s of [-1, 1]) {
      const top = new T.Group(), low = new T.Group(), hand = new T.Group(), pad = new T.Group(), c = new Batch(), a = new Batch(), f = new Batch(), h = new Batch(), out = (l: number, r: number): [number, number] => (s > 0 ? [Math.PI / 2 + l, Math.PI / 2 + r] : [-Math.PI / 2 - r, -Math.PI / 2 - l]);
      if (kit) { kit.pad(c, s, true); kit.arm(s, a, f, h); } else {
      a.add(suit, UPPER.tube(-0.29, 0.02, 9, 24), ball(0.052).translate(0, -0.29, 0));
      if (o.pads === 'stacked') { // four narrow ones, like the tail of a lobster
        for (let i = 0; i < 4; i++) c.add(i % 2 ? second : own, SHOULDER.plate((k) => 0.046 - i * 0.043 + 0.02 * Math.abs(k * 2 - 1), (k) => 0.093 - i * 0.043 + 0.012 * Math.abs(k * 2 - 1) * +(i > 0), ...out(-1.6 + i * 0.08, 1.6 - i * 0.08), 0.017 - i * 0.002, { n: 4, m: 14, soft: 0.004 }));
        c.add(trim, SHOULDER.plate(-0.079, -0.071, ...out(-1.2, 1.2), 0.0135, { n: 1, m: 12, soft: 0.001 }));
      } else {
        const big = o.pads === 'guard' && s > 0;
        c.add(own, SHOULDER.plate((k) => (big ? -0.12 : -0.075) + 0.045 * Math.abs(k * 2 - 1), 0.094, ...out(big ? -1.9 : -1.65, big ? 1.9 : 1.65), big ? 0.024 : 0.012, { n: 11, m: 16, soft: 0.007 })); if (!big) c.add(second, SHOULDER.plate((k) => -0.122 + 0.03 * Math.abs(k * 2 - 1), -0.066, ...out(-1.25, 1.25), 0.006, { n: 4, m: 12 }));
        if (big) c.add(trim, SHOULDER.plate((k) => -0.111 + 0.045 * Math.abs(k * 2 - 1), (k) => -0.1 + 0.045 * Math.abs(k * 2 - 1), ...out(-1.6, 1.6), 0.0255, { n: 1, m: 14, soft: 0.001 }), SHOULDER.plate(-0.03, 0.03, ...out(-0.3, 0.3), 0.0255, { n: 3, m: 4, soft: 0.001 }));
        else c.add(trim, ...[-0.42, 0.42].map((q) => SHOULDER.plate(-0.058, 0.07, ...out(q - 0.05, q + 0.05), 0.0135, { n: 6, m: 1, soft: 0.001 })));
      }
      a.add(second, UPPER.plate(-0.235, -0.075, ...out(-1.9, 1.9), 0.01, { n: 5, m: 12 })); a.add(BLACK, UPPER.ring(-0.262, -0.245, 0.006, 24, 0.003));
      f.add(suit, FORE.tube(-0.27, 0.02, 8, 24)); f.add(own, FORE.plate((k) => -0.232 + 0.02 * Math.abs(k * 2 - 1), (k) => -0.035 - 0.02 * Math.abs(k * 2 - 1), ...out(-1.7, 1.7), 0.015, { n: 8, m: 14, soft: 0.006 })); f.add(second, FORE.plate(-0.2, -0.075, ...out(-0.5, 0.5), 0.022, { n: 5, m: 5 })); f.add(trim, FORE.ring(-0.262, -0.24, 0.009, 24, 0.003));
      if (s < 0) { f.add(BLACK, FORE.plate(-0.185, -0.095, -0.45, 0.4, 0.024, { n: 4, m: 5 })); f.add({ hex: 0x6fc7ff, glow: 0.8 }, FORE.plate(-0.172, -0.108, -0.32, 0.27, 0.0252, { n: 3, m: 4, soft: 0.001 })); } // where the arrows are entered
      // A hand in a glove, with the fingers a little bent. Its back faces out.
      h.add(BLACK, place(box(0.034, 0.088, 0.08, 0.014), 0, -0.05, 0.002), ...[0, 1, 2, 3].flatMap((i) => { const z = 0.031 - i * 0.02, l = [0.036, 0.04, 0.037, 0.03][i]; return [place(pill(0.0105, l), -s * 0.004, -0.108, z, 0, 0, -s * 0.18), place(pill(0.0095, l * 0.7), -s * 0.018, -0.108 - l * 0.9, z, 0, 0, -s * 0.75)]; }), place(pill(0.0115, 0.036), -s * 0.012, -0.062, 0.05, -0.55, 0, -s * 0.25));
      h.add(second, place(box(0.012, 0.062, 0.062, 0.005), s * 0.018, -0.045, 0.002));
      }
      if (s < 0) { // and the same hand closed, with the thumb over it
        const g = new T.Group(), b = new Batch(); closed(b, s, kit?.knuckles ?? second, kit?.glove); put(g, b); g.visible = false; low.add(g); g.position.y = -RIG.arm[1]; this.fist = g;
      }
      hand.position.y = -RIG.arm[1]; low.position.y = -RIG.arm[0]; top.position.set(s * RIG.shoulder[0], RIG.shoulder[1], RIG.shoulder[2]);
      pad.position.copy(top.position);
      put(pad, c); put(top, a); put(low, f); put(hand, h); low.add(hand); top.add(low); this.chest.add(top, pad); this.arms.push({ pad, top, low, hand, side: s });
    }

    // Legs.
    for (const s of [-1, 1]) {
      const top = new T.Group(), low = new T.Group(), foot = new T.Group(), a = new Batch(), f = new Batch(), h = new Batch(), out = (l: number, r: number): [number, number] => (s > 0 ? [l, r] : [-r, -l]);
      if (kit) kit.leg(s, a, f, h); else {
      a.add(suit, THIGH.tube(-0.46, 0.05, 11, 26, o.legs === 'cloth' ? 0.012 : 0)); if (o.legs === 'plates') a.add(own, THIGH.plate((k) => -0.345 + 0.05 * Math.abs(k * 2 - 1), (k) => -0.075 + 0.055 * (s > 0 ? k : 1 - k), ...out(-0.55, 1.75), 0.018, { n: 10, m: 13, soft: 0.007 })); if (o.legs === 'plates') a.add(trim, THIGH.plate(-0.3, -0.13, ...out(1, 1.12), 0.0195, { n: 6, m: 1, soft: 0.001 })); else { a.add(trim, THIGH.plate(-0.4, 0.02, ...out(1.5, 1.62), 0.0135, { n: 8, m: 1, soft: 0.001 })); a.add(pocket, ...[-0.24].map((y) => { const [x, , z] = THIGH.point(y, 0.55 * s, 0.026); return place(box(0.095, 0.12, 0.034, 0.012), x, y, z, 0, 0.55 * s); })); } a.add(strap, THIGH.ring(-0.392, -0.366, 0.006, 26, 0.003));
      if (s < 0) { const [x, , z] = THIGH.point(-0.17, -1.35, 0.03); a.add(BLACK, place(box(0.036, 0.15, 0.085, 0.01), x - 0.006, -0.17, z, 0.06), place(box(0.03, 0.065, 0.042, 0.01), x - 0.006, -0.082, z - 0.018, 0.3)); a.add(STEEL, place(box(0.028, 0.02, 0.07, 0.004), x - 0.006, -0.095, z + 0.02)); }
      else { const [x, , z] = THIGH.point(-0.19, 1.3, 0.036); a.add(pocket, place(box(0.05, 0.12, 0.1, 0.014), x, -0.19, z, 0, 0.1)); a.add(strap, place(box(0.055, 0.035, 0.104, 0.008), x, -0.145, z, 0, 0.1)); }
      f.add(suit, SHIN.tube(-0.44, 0.03, 10, 26)); f.add(own, SHIN.plate((k) => -0.375 + 0.02 * Math.abs(k * 2 - 1), (k) => -0.085 - 0.02 * Math.abs(k * 2 - 1), -1.35, 1.35, 0.017, { n: 10, m: 14, soft: 0.006 })); f.add(second, ...(o.legs === 'plates' ? [SHIN.plate(-0.35, -0.12, -0.34, 0.34, 0.025, { n: 8, m: 6 })] : [0, 1, 2].map((i) => SHIN.plate(-0.33 + i * 0.075, -0.28 + i * 0.075, -0.9, 0.9, 0.0225, { n: 2, m: 8, soft: 0.003 }))), SHIN.plate(-0.36, -0.12, Math.PI - 1, Math.PI + 1, 0.012, { n: 6, m: 8 }));
      const knee = new Form([[-0.075, 0.03, 0.036, 0.02], [-0.05, 0.055, 0.056, 0.03], [0, 0.062, 0.058, 0.04, 2.9], [0.05, 0.055, 0.05, 0.03, 2.9], [0.085, 0.038, 0.036, 0.02, 2.8]]);
      f.add(own, knee.plate((k) => -0.07 + 0.035 * Math.abs(k * 2 - 1), (k) => 0.082 - 0.03 * Math.abs(k * 2 - 1), -1.25, 1.25, 0.014, { n: 8, m: 10 }).translate(0, 0, 0.006)); f.add(trim, knee.plate(-0.03, -0.019, -0.6, 0.6, 0.0155, { n: 1, m: 6, soft: 0.001 }).translate(0, 0, 0.006));
      // A boot: the form lies down, so what was up is ahead.
      const lay = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2).scale(1, 1, 1);
      h.add({ hex: 0x1d1f1f, rough: 0.6, metal: 0.15, scale: 0.3 }, lay(FOOT.tube(-0.099, 0.184, 14, 24)).translate(0, -0.018, 0)); h.add(own, lay(FOOT.plate(0.085, 0.178, Math.PI - 1.7, Math.PI + 1.7, 0.006, { n: 6, m: 10 })).translate(0, -0.018, 0)); h.add(BLACK, place(box(0.112, 0.024, 0.3, 0.01), 0, -0.058, 0.04)); h.add(second, SHIN.ring(-0.43, -0.4, 0.016, 28).translate(0, RIG.leg[1], 0));
      }
      foot.position.y = -RIG.leg[1]; low.position.y = -RIG.leg[0]; top.position.set(s * RIG.hip[0], RIG.hip[1], RIG.hip[2]);
      put(top, a); put(low, f); put(foot, h); low.add(foot); top.add(low); this.hips.add(top); this.legs.push({ top, low, foot, side: s });
    }

    const helm = new Batch(), glassy = new Batch();
    if (kit) { helm.add(BLACK, FACE.tube(0.0, 0.05, 4, 32, -0.003)); kit.helmet(helm, glassy); } else helmetParts(o.helmet, o, helm, glassy);
    if (o.crest) for (const s of [1, -1]) for (let i = 0; i < 9; i++) { // two wings of steel feathers behind the head, each over the next, open at the top
      const a = s * (0.13 + i * 0.215), long = 0.16 - 0.0062 * i - 0.02 * (i === 0 ? 1 : 0), back = -0.05 - 0.0035 * i, set = (g: T.BufferGeometry) => g.rotateY(s * 0.16).rotateZ(-a).translate(0, 0.128, back);
      helm.add(i % 2 ? second : { ...second, hex: 0x6f767c }, set(box(0.05, long, 0.009, 0.004).translate(s * 0.004, 0.092 + long / 2, 0))); helm.add(trim, set(box(0.004, long * 0.8, 0.012, 0.001).translate(s * 0.02, 0.092 + long * 0.5, 0)));
    } put(this.head, helm); put(this.head, glassy, glass); this.head.position.y = RIG.head; this.head.scale.setScalar(1.06); this.chest.add(this.head);
    const cloak = new T.Mesh(cloth(), weave(this.cape.mul(0.42), wind.add(uniform(seed * 1.7)), gust, 0.022)); cloak.rotation.y = Math.PI; cloak.scale.set(0.84, 1.13, 1.05); cloak.position.set(0, 0.41, -0.055); cloak.castShadow = cloak.receiveShadow = true; this.chest.add(cloak);
    this.scorch(cloak.material as T.MeshStandardNodeMaterial, true, seed);
    const shawl = new T.Mesh(cowl(), scarf(this.cape)); this.scorch(shawl.material as T.MeshStandardNodeMaterial, false, seed); shawl.castShadow = shawl.receiveShadow = true; this.chest.add(shawl);
    const gun = put(this.hips, rifle()); // it hangs at their left hip, ready to be grabbed
    gun.scale.setScalar(1.14); gun.position.set(0.16 + 0.02 * (seed % 2), 0.05, 0.175); gun.rotation.set(-0.05, 0.75, 0.2 + 0.1 * (seed % 3));
    this.hips.add(this.chest); this.body.add(this.hips); this.body.scale.setScalar(this.size);
    let part = 0; this.body.traverse((q) => { q.userData.mark = part++ * 0.173; }); // so no two of them are black in the same place
    this.pose(STAND);
  }

  /** The paint of all of it, with what the battle left on it. */
  private sooty(seed: number): T.Material {
    const m = coating(false), base = m.colorNode as T.Node<'vec3'>, rough = m.roughnessNode as T.Node<'float'>, metal = m.metalnessNode as T.Node<'float'>, { soot } = this, mine = uniform(seed * 0.37);
    const p = positionLocal, at = vec2(p.x.add(p.z.mul(0.7)), p.y.sub(p.z.mul(0.5))).add(mine).add(userData('mark', 'float') as unknown as T.Node<'float'>), big = texture(mottle, at.mul(vec2(2.3, 1.5))).r, fine = texture(mottle, at.mul(vec2(13, 8))).g, noise = big.mul(0.9).add(fine.mul(0.1)).toVar(), edge = float(0.72).sub(soot.mul(0.38));
    // Smoke has no edge: thin at the rim, black in the middle, and a gray film over everything. Whatever was hot ran up or down, and the mud is on the boots.
    const down = smoothstep(1.7, 0.2, positionWorld.y.sub(this.ground)).mul(0.07), under = normalLocal.y.negate().add(0.25).max(0).mul(0.16), burnt = smoothstep(edge.sub(0.2), edge.add(0.3), noise.add(down).add(under)).mul(fine.mul(0.3).add(0.85)).min(1).mul(0.8), dust = smoothstep(0.2, 0.75, texture(mottle, at.mul(2.1).add(0.4)).g).mul(0.36).add(0.42).mul(soot.min(1));
    const run = smoothstep(0.58, 0.8, texture(mottle, vec2(at.x.mul(8), at.y.mul(0.8))).g).mul(soot.min(1)).mul(0.6), mud = smoothstep(0.62, 0.05, positionWorld.y.sub(this.ground).add(noise.mul(0.5)).sub(0.2)).mul(soot.min(1)).mul(0.85);
    const dirt = burnt.max(run).toVar();
    m.colorNode = Fn(() => mix(mix(mix(base, vec3(0.085, 0.077, 0.066), dust), vec3(0.016, 0.015, 0.014), dirt), vec3(0.075, 0.052, 0.03), mud))() as unknown as T.Node<'vec3'>;
    m.roughnessNode = mix(mix(rough, float(0.92), dirt.max(dust)), float(0.96), mud); m.metalnessNode = mix(metal.mul(dust.max(mud).oneMinus()), 1, dirt.mul(mud.oneMinus())); // black metal, because everything else shines a little
    return m;
  }
  /** The same for cloth, and the hem of a cape has holes in it. */
  private scorch(m: T.MeshStandardNodeMaterial, hem: boolean, seed: number): void {
    const p = positionLocal, mine = uniform(seed * 0.29), at = p.xy.mul(vec2(1, 0.7)).add(p.z.mul(0.4)).add(mine), n = texture(mottle, at.mul(1.9)).r.mul(0.75).add(texture(mottle, at.mul(8)).g.mul(0.25)).toVar(), low = hem ? smoothstep(0.35, 1, uv().y).mul(0.24) : float(0);
    m.colorNode = (m.colorNode as T.Node<'vec3'>).mul(float(1).sub(smoothstep(0.4, 0.62, n.add(low)).mul(this.soot.min(1)).mul(0.9)));
    if (!hem) return;
    const q = uv(), torn = texture(mottle, vec2(q.x.mul(1.7).add(mine), q.y.mul(0.35))).r.mul(0.7).add(texture(mottle, q.mul(vec2(5, 2)).add(mine)).g.mul(0.3));
    m.opacityNode = q.y.add(torn.sub(0.45).mul(0.55).mul(this.soot.min(1))).lessThan(1.001).select(1, 0); m.alphaTest = 0.5;
  }
  private static bend(top: T.Object3D, low: T.Object3D, to: T.Vector3, pole: T.Vector3, [a, b]: readonly [number, number], knee: boolean): void {
    const d = to.clone().sub(top.position), far = Math.max(0.05, Math.min(a + b - 0.002, d.length())), u = d.normalize(), v = pole.clone().addScaledVector(u, -pole.dot(u)).normalize(), c = (a * a + far * far - b * b) / (2 * a * far), s = Math.sqrt(Math.max(0, 1 - c * c));
    const one = u.clone().multiplyScalar(c).addScaledVector(v, s), Y = one.clone().negate(), Z = v.clone().multiplyScalar(knee ? 1 : -1); Z.addScaledVector(Y, -Z.dot(Y)).normalize();
    const X = Y.clone().cross(Z), cos = (a * a + b * b - far * far) / (2 * a * b);
    top.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(X, Y, Z));
    low.rotation.set((knee ? 1 : -1) * (Math.PI - Math.acos(Math.max(-1, Math.min(1, cos)))), 0, 0);
  }

  pose(p: Stance): void {
    const { hips, chest, head } = this;
    hips.position.set(p.shift, RIG.hips - p.sink, 0); hips.rotation.set(0, p.turn, p.tilt);
    chest.rotation.set(...p.chest); head.rotation.set(...p.head);
    for (const { pad, top, low, hand, side } of this.arms) {
      const { hand: h, elbow: e, wrist: w } = side < 0 ? p.right : p.left; // their right is on your left
      Trooper.bend(top, low, new T.Vector3(side * h[0], h[1], h[2]), new T.Vector3(side * e[0], e[1], e[2]), RIG.arm, false);
      const way = new T.Vector3(0, -1, 0).applyQuaternion(top.quaternion); way.z = 0; // it hangs on the shoulder, so it goes only a part of the way, and never turns
      pad.quaternion.identity().slerp(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, -1, 0), way.normalize()), 0.72);
      hand.rotation.set(w[0], w[1] * side, w[2] * side);
      if (side < 0) { this.fist.rotation.copy(hand.rotation); this.fist.visible = (p.grip ?? 0) > 0.35; hand.visible = !this.fist.visible; }
    }
    hips.updateMatrix();
    const back = hips.matrix.clone().invert(), turn = new T.Quaternion().setFromEuler(hips.rotation).invert();
    for (const { top, low, foot, side } of this.legs) {
      const to = new T.Vector3(side * 0.128, RIG.ankle, 0.02 + side * p.step).applyMatrix4(back), ahead = new T.Vector3(side * 0.22, 0, 1).applyQuaternion(turn);
      Trooper.bend(top, low, to, ahead, RIG.leg, true);
      foot.quaternion.copy(top.quaternion).multiply(low.quaternion).invert().multiply(turn).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), side * 0.24));
    }
  }

  /** The cape has the color of their place in the squad. */
  dress(hex: number): void { const c = new T.Color(hex); this.cape.value.set(c.r, c.g, c.b); }
  /** They stay on the planet this time. */
  dispose(): void { this.body.removeFromParent(); this.body.traverse((o) => { if (o instanceof T.Mesh) { if (o.geometry !== cowl() && o.geometry !== cloth()) o.geometry.dispose(); (o.material as T.Material).dispose(); } }); }

  /** The middle of the helmet, in the world. */
  face(out = new T.Vector3()): T.Vector3 { return this.head.localToWorld(out.set(0, 0.14, 0)); }
}
