import * as T from 'three/webgpu';
import { BLACK, FACE, FOOT, FORE, Form, PELVIS, RIG, SHELL, SHIN, STEEL, TAU, THIGH, TORSO, ball, box, button, edge, flank, pair, pill, pin, place, spike, type Edge, type Suit } from './forms';
import type { Batch, Coat } from './paint';

// The CW-22 Kodiak, which Axeboy never takes off. After the picture on the Helldivers Wiki: a gray steel shell with a
// thick peak that has a notch in it, cloth over the crown, a red visor, a dark mask, and guards that stand out beside the jaw.
const PEAK = new Form([[0.165, 0.134, 0.184, 0.15, 2.5], [0.19, 0.131, 0.168, 0.15, 2.5], [0.22, 0.124, 0.144, 0.145, 2.4], [0.25, 0.11, 0.123, 0.128, 2.3], [0.28, 0.085, 0.1, 0.1, 2.2]]);
const GUARD = new Form([[0.012, 0.106, 0.112, 0.112, 2.6], [0.04, 0.132, 0.126, 0.132, 2.7], [0.078, 0.152, 0.13, 0.15, 2.8], [0.115, 0.136, 0.128, 0.146, 2.6], [0.15, 0.122, 0.122, 0.142, 2.4]]);
const KODIAK = {
  gray: { hex: 0x9a9d9e, rough: 0.4, metal: 0.4, scale: 0.35, worn: 0 }, mask: { hex: 0x666c6f, rough: 0.42, metal: 0.3, scale: 0.35, worn: 0.25 }, deep: { hex: 0x44494c, rough: 0.5, metal: 0.3, scale: 0.35, worn: 0.25 }, yellow: { hex: 0xd2bd35, rough: 0.5, metal: 0.1, scale: 0.35 },
  snow: { hex: 0xbfc1c1, rough: 0.92, metal: 0, tile: 'snow', scale: 0.36, worn: 0 }, hide: { hex: 0x6b5b4b, rough: 0.62, metal: 0, scale: 0.3, worn: 0 }, rubber: { hex: 0x3c4042, rough: 0.74, metal: 0.05, scale: 0.3, worn: 0 },
} satisfies Record<string, Coat>;

/** The steel on the chest and the back: a plate with six corners, a wing under it on each side, and a leather yoke. */
function kodiakPlates(b: Batch, pack = true): void {
  const { gray, mask, deep, yellow, hide, rubber } = KODIAK, side = (k: number) => (k < 0.55 ? 0.33 + (0.27 * k) / 0.55 : 0.6 - (0.16 * (k - 0.55)) / 0.45);
  b.add(rubber, TORSO.plate(0.03, 0.165, -1.95, 1.95, 0.017, { n: 5, m: 28, soft: 0.004 })); b.add(deep, TORSO.plate(0.052, 0.06, -1.9, 1.9, 0.0185, { n: 1, m: 26, soft: 0.001 }), TORSO.plate(0.105, 0.111, -1.9, 1.9, 0.0185, { n: 1, m: 26, soft: 0.001 }));
  b.add(hide, TORSO.plate((k) => 0.142 + 0.03 * Math.abs(k * 2 - 1), (k) => 0.225 + 0.03 * Math.abs(k * 2 - 1), -1.3, 1.3, 0.025, { n: 4, m: 20, soft: 0.004 }));
  b.add(gray, ...pair((s) => [TORSO.plate((k) => 0.216 - 0.05 * (s > 0 ? k : 1 - k), (k) => 0.3 + 0.085 * (s > 0 ? k : 1 - k), ...flank(s, (k) => 0.3 + 0.2 * k, (k) => 1.22 - 0.1 * k), 0.034, { n: 8, m: 9, soft: 0.006 })]));
  b.add(gray, TORSO.plate(0.208, 0.376, (k) => -side(k), side, 0.05, { n: 12, m: 12, soft: 0.009, puff: 0.003, under: 0.02 }), TORSO.plate((k) => 0.35 - 0.006 * Math.abs(k * 2 - 1), 0.372, -0.36, 0.36, 0.062, { n: 4, m: 12, soft: 0.004 }));
  b.add(yellow, ...pair((s) => [TORSO.plate(0.238, 0.345, ...flank(s, (k) => side(0.15 + 0.58 * k) + 0.012, (k) => side(0.15 + 0.58 * k) + 0.045), 0.0365, { n: 6, m: 1, soft: 0.001 })]));
  b.add(BLACK, ...pair((s) => [TORSO.plate(0.262, 0.292, ...flank(s, 0.64, 0.74), 0.042, { n: 3, m: 3, soft: 0.001 }), ...([[0.325, 0.44], [0.238, 0.37], [0.35, 0.3]] as const).map(([y, a]) => button(TORSO, y, s * a, 0.051, 0.0042, 0.004)), ...([[0.2, 0.62], [0.205, 1.05], [0.3, 1.05], [0.34, 0.86]] as const).map(([y, a]) => button(TORSO, y, s * a, 0.0345, 0.0042, 0.004))]));
  b.add(yellow, TORSO.plate(0.327, 0.335, -0.34, -0.2, 0.0535, { n: 1, m: 2, soft: 0.0005 }), TORSO.plate(0.314, 0.324, (k) => -0.31 - 0.02 * k, (k) => -0.27 - 0.02 * k, 0.0535, { n: 1, m: 1, soft: 0.0005 }), TORSO.plate(0.314, 0.324, (k) => -0.24 + 0.02 * k, (k) => -0.2 + 0.02 * k, 0.0535, { n: 1, m: 1, soft: 0.0005 })); // the small bird
  // The back, and what is carried there.
  b.add(gray, TORSO.plate(0.17, 0.405, Math.PI - 1.2, Math.PI + 1.2, 0.03, { n: 8, m: 14, soft: 0.006 }));
  if (pack) { b.add(mask, place(box(0.27, 0.27, 0.085, 0.022), 0, 0.27, -0.195)); b.add(gray, place(box(0.17, 0.2, 0.03, 0.012), 0, 0.28, -0.243)); b.add(yellow, place(box(0.12, 0.012, 0.004, 0.001), 0, 0.345, -0.2585)); }
  // Straps over the shoulders, and the clasps that hold the cape.
  b.add(rubber, ...pair((s) => [TORSO.plate(0.36, 0.436, ...flank(s, 0.62, 0.86), 0.05, { n: 5, m: 2, soft: 0.002 })])); b.add(deep, ...pair((s) => { const [x, y, z] = TORSO.point(0.395, s * 0.74, 0.056); return [place(box(0.044, 0.05, 0.026, 0.006), x, y, z, -0.5, s * 0.5)]; })); b.add(STEEL, ...pair((s) => { const [x, y, z] = TORSO.point(0.395, s * 0.74, 0.071); return [place(box(0.022, 0.012, 0.008, 0.003), x, y, z, -0.5, s * 0.5)]; }));
}
/** A slab over the shoulder, taller than the shoulder is, with a second one under it. In the frame of the shoulder. */
export const SLAB = new Form([[-0.15, 0.076, 0.082, 0.082, 3.4], [-0.1, 0.09, 0.098, 0.098, 4], [0.02, 0.092, 0.104, 0.104, 4.4], [0.075, 0.082, 0.094, 0.094, 4], [0.105, 0.058, 0.07, 0.07, 3.4], [0.112, 0.001, 0.001, 0.001, 3]]);
function kodiakPad(b: Batch, s: number, under = true): void {
  const { gray, mask, yellow } = KODIAK, out = (l: Edge, r: Edge): [Edge, Edge] => flank(s, (k) => Math.PI / 2 + edge(l, k), (k) => Math.PI / 2 + edge(r, k)), low = (k: number) => 0.05 * Math.max(0, Math.abs(k * 2 - 1) - 0.45);
  if (under) b.add(mask, SLAB.plate((k) => -0.146 + low(k), -0.05, ...out(-1.2, 1.2), 0.006, { n: 4, m: 14, soft: 0.004 }));
  b.add(gray, SLAB.plate((k) => -0.09 + low(k), 0.11, ...out(-1.75, 1.75), 0.014, { n: 11, m: 22, soft: 0.007 }), SLAB.plate(-0.062, 0.066, ...out(-0.5, 0.62), 0.021, { n: 6, m: 8, soft: 0.005 }));
  b.add(yellow, SLAB.plate(-0.075, 0.074, ...out(-0.72, -0.64), 0.0155, { n: 7, m: 1, soft: 0.001 })); b.add(BLACK, ...[-0.95, 0.85].flatMap((a) => [-0.05, 0.05].map((y) => button(SLAB, y, s * (Math.PI / 2 + a), 0.015, 0.0045, 0.004))));
}
/** The jacket below the belt, and the belt itself: leather, with a skull on it. */
const JACKET = new Form([[0.05, 0.166, 0.119, 0.126, 2.4], [0, 0.171, 0.124, 0.131, 2.4], [-0.08, 0.186, 0.138, 0.146, 2.4], [-0.175, 0.2, 0.15, 0.16, 2.4]]);
function kodiakHips(b: Batch): void {
  const { snow, hide, deep, rubber } = KODIAK, seam: Coat = { hex: 0x4a4c4d, rough: 0.9 };
  b.add(snow, PELVIS.tube(-0.16, 0.1, 8, 32), JACKET.plate(-0.168, 0.045, 0.02, TAU + 0.02, 0.002, { n: 7, m: 48, soft: 0.002, under: -0.006 }), JACKET.plate(-0.15, 0.01, -0.02, 0.5, 0.006, { n: 5, m: 6, soft: 0.003 }));
  b.add(seam, JACKET.plate(-0.166, -0.1615, 0.02, TAU + 0.02, 0.004, { n: 1, m: 48, soft: 0.0005 }), JACKET.plate(-0.142, -0.139, 0.02, 0.46, 0.0085, { n: 1, m: 5, soft: 0.0005 }), JACKET.plate(-0.142, 0.005, 0.01, 0.022, 0.0085, { n: 4, m: 1, soft: 0.0005 }), JACKET.plate(-0.142, 0.005, 0.455, 0.467, 0.0085, { n: 4, m: 1, soft: 0.0005 }));
  b.add(hide, JACKET.ring(0.014, 0.066, 0.012, 40)); b.add({ ...hide, hex: 0x7d6a57 }, ...[-1.25, -0.52, 0.52, 1.25, 2.3, -2.3].map((a) => JACKET.plate(0.008, 0.072, a - 0.06, a + 0.06, 0.0165, { n: 2, m: 2, soft: 0.002 })));
  { // the skull
    const z = JACKET.point(0.04, 0, 0.016)[2], bone: Coat = { hex: 0xb9bdbd, rough: 0.35, metal: 0.8, worn: 0 };
    b.add(deep, place(pin(0.036, 0.008, 0.034, 28), 0, 0.04, z, Math.PI / 2)); b.add(bone, place(ball(0.024, 1, 0.92, 0.5), 0, 0.045, z + 0.005), place(box(0.024, 0.018, 0.014, 0.004), 0, 0.022, z + 0.006)); b.add(BLACK, ...[-1, 1].map((s) => place(ball(0.0066, 1, 1, 0.6), s * 0.0095, 0.043, z + 0.0155)), place(ball(0.0032, 1, 1.4, 0.6), 0, 0.032, z + 0.0155), ...[-1, 0, 1].map((i) => place(box(0.0014, 0.01, 0.003, 0.0005), i * 0.006, 0.018, z + 0.0135)));
  }
  { const [x, , z] = JACKET.point(-0.02, -1.0, 0.026); b.add(rubber, place(box(0.085, 0.13, 0.04, 0.012), x, -0.022, z, 0, -1.0)); b.add(deep, place(box(0.05, 0.07, 0.03, 0.006), x - 0.008, -0.03, z + 0.008, 0, -1.0, 0.12)); }
  { const [x, , z] = JACKET.point(0.02, 1.35, 0.028); b.add(rubber, place(box(0.09, 0.085, 0.042, 0.012), x, 0.005, z, 0, 1.35)); b.add(hide, place(box(0.092, 0.03, 0.046, 0.008), x, 0.036, z, 0, 1.35)); }
}
/** Upper arm, forearm and glove. The screen that shows the arrows is on the left. */
function kodiakArm(s: number, top: Batch, low: Batch, hand: Batch): void {
  const { gray, mask, deep, snow, hide, rubber } = KODIAK, out = (l: number, r: number): [Edge, Edge] => flank(s, Math.PI / 2 + l, Math.PI / 2 + r);
  const sleeve = new Form([[0.02, 0.06, 0.063, 0.063], [-0.08, 0.068, 0.072, 0.07], [-0.19, 0.063, 0.068, 0.066], [-0.29, 0.053, 0.056, 0.056]]), slab = new Form([[0.0, 0.05, 0.054, 0.056, 3.2], [-0.1, 0.057, 0.06, 0.06, 3.6], [-0.26, 0.046, 0.05, 0.048, 3.4]]);
  top.add(snow, sleeve.tube(-0.29, 0.02, 9, 26)); top.add(hide, ball(0.056).translate(0, -0.29, 0), sleeve.plate(-0.29, -0.185, -Math.PI + 0.02, Math.PI + 0.02, 0.004, { n: 4, m: 26, soft: 0.002 })); top.add(rubber, sleeve.ring(-0.262, -0.24, 0.008, 26, 0.003), sleeve.ring(-0.196, -0.18, 0.007, 26, 0.003));
  low.add(rubber, FORE.tube(-0.27, 0.02, 8, 24)); low.add(gray, slab.plate((k) => -0.262 + 0.02 * Math.abs(k * 2 - 1), (k) => -0.004 - 0.02 * Math.abs(k * 2 - 1), ...out(-1.25, 1.35), 0.012, { n: 9, m: 14, soft: 0.006 }), slab.plate(-0.235, -0.035, ...out(-0.55, 0.65), 0.019, { n: 7, m: 6, soft: 0.004 }));
  low.add(mask, slab.plate(-0.225, -0.03, ...out(1.75, 4.1), 0.004, { n: 6, m: 9 })); low.add(BLACK, ...[-0.2, -0.06].map((y) => slab.ring(y, y + 0.02, 0.005, 24, 0.002)), ...[-0.215, -0.055].map((y) => button(slab, y, s * (Math.PI / 2 + 0.05), 0.0195, 0.004, 0.004)));
  if (s > 0) { low.add(deep, slab.plate(-0.2, -0.045, -0.6, 0.22, 0.017, { n: 5, m: 6 })); low.add({ hex: 0x6fc7ff, glow: 0.9 }, slab.plate(-0.182, -0.092, -0.5, 0.1, 0.0185, { n: 4, m: 5, soft: 0.001 })); low.add({ hex: 0xc9cccc, rough: 0.5 }, ...[0, 1, 2, 3].map((i) => slab.plate(-0.08, -0.062, -0.49 + i * 0.155, -0.38 + i * 0.155, 0.0195, { n: 1, m: 1, soft: 0.001 }))); }
  hand.add(rubber, place(box(0.034, 0.088, 0.08, 0.014), 0, -0.05, 0.002), ...[0, 1, 2, 3].flatMap((i) => { const z = 0.031 - i * 0.02, l = [0.036, 0.04, 0.037, 0.03][i]; return [place(pill(0.011, l), -s * 0.004, -0.108, z, 0, 0, -s * 0.18), place(pill(0.01, l * 0.7), -s * 0.018, -0.108 - l * 0.9, z, 0, 0, -s * 0.75)]; }), place(pill(0.012, 0.036), -s * 0.012, -0.062, 0.05, -0.55, 0, -s * 0.25));
  hand.add(mask, place(box(0.014, 0.066, 0.068, 0.006), s * 0.018, -0.045, 0.002)); hand.add(STEEL, ...[-0.02, 0.004, 0.028].map((z) => spike([s * 0.02, -0.07, z], [s * 0.04, -0.118, z + 0.002], 0.0055)));
}
/** Trousers, a padded knee, a shin guard that is one tall piece of steel, and a boot for walking on ice. */
function kodiakLeg(s: number, top: Batch, low: Batch, foot: Batch): void {
  const { gray, mask, deep, snow, rubber } = KODIAK, guard = new Form([[0.1, 0.066, 0.07, 0.05, 3], [0.03, 0.068, 0.076, 0.066, 3.2], [-0.06, 0.063, 0.074, 0.074, 3.2], [-0.24, 0.056, 0.064, 0.066, 3], [-0.4, 0.052, 0.06, 0.056, 3]]);
  top.add(snow, THIGH.tube(-0.36, 0.05, 10, 28, 0.01)); top.add(rubber, THIGH.tube(-0.46, -0.315, 5, 26, 0.0115), ...[0, 1, 2].map((i) => THIGH.ring(-0.352 - i * 0.034, -0.32 - i * 0.034, 0.018 - i * 0.002, 28, 0.011)));
  if (s < 0) { // the plate with the clip, on the right
    top.add(gray, THIGH.plate((k) => -0.215 + 0.045 * k, (k) => -0.02 - 0.02 * k, -1.75, -0.2, 0.024, { n: 7, m: 12, soft: 0.006 })); top.add(mask, THIGH.plate(-0.16, -0.1, -0.42, -0.12, 0.031, { n: 3, m: 3 })); top.add(BLACK, THIGH.plate(-0.148, -0.138, -0.38, -0.16, 0.0325, { n: 1, m: 2, soft: 0.001 }), THIGH.plate(-0.122, -0.112, -0.38, -0.16, 0.0325, { n: 1, m: 2, soft: 0.001 })); top.add(deep, THIGH.ring(-0.15, -0.112, 0.014, 28, 0.003));
  } else { top.add(rubber, THIGH.ring(-0.235, -0.215, 0.014, 28, 0.003)); const [x, , z] = THIGH.point(-0.17, 1.45, 0.034); top.add(rubber, place(box(0.05, 0.12, 0.1, 0.014), x, -0.17, z, 0, 0.1)); top.add(deep, place(box(0.055, 0.032, 0.104, 0.008), x, -0.125, z, 0, 0.1)); }
  low.add(rubber, SHIN.tube(-0.44, 0.03, 10, 26), ...[-0.2, -0.29].map((y) => SHIN.ring(y, y + 0.035, 0.012, 26, 0.005))); low.add(deep, SHIN.plate(-0.35, -0.1, Math.PI - 1, Math.PI + 1, 0.012, { n: 6, m: 8 }));
  low.add(gray, guard.plate(-0.395, -0.05, -1.2, 1.2, 0.01, { n: 10, m: 16, soft: 0.006 }), guard.plate((k) => -0.05 - 0.075 * Math.abs(k * 2 - 1), (k) => 0.082 - 0.02 * Math.abs(k * 2 - 1), -1.3, 1.3, 0.021, { n: 8, m: 16, soft: 0.007 }));
  low.add(mask, guard.plate(-0.118, -0.03, (k) => -0.26 - 0.42 * k, (k) => 0.26 + 0.42 * k, 0.0245, { n: 5, m: 8, soft: 0.004 })); low.add(deep, guard.plate(-0.105, -0.045, (k) => -0.14 - 0.3 * k, (k) => 0.14 + 0.3 * k, 0.0262, { n: 4, m: 6, soft: 0.002 }), guard.plate(-0.396, -0.325, -0.16, 0.16, 0.0125, { n: 3, m: 3, soft: 0.002 }));
  const lay = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2).translate(0, -0.018, 0);
  foot.add(mask, lay(FOOT.tube(-0.099, 0.184, 14, 24)), SHIN.tube(-0.44, -0.37, 3, 26, 0.012).translate(0, RIG.leg[1], 0)); foot.add(rubber, place(box(0.112, 0.022, 0.3, 0.01), 0, -0.056, 0.04));
  foot.add(gray, ...[[0.04, 0.062], [0.085, 0.107], [0.13, 0.172]].map(([a, c]) => lay(FOOT.plate(a, c, Math.PI - 1.75, Math.PI + 1.75, 0.008, { n: 3, m: 12, soft: 0.003 }))), ...[-1, 1].map((q) => place(box(0.012, 0.026, 0.2, 0.004), q * 0.054, -0.036, 0.07)));
  foot.add(STEEL, ...[-1, 1].flatMap((q) => [-0.07, 0.01, 0.075, 0.13].map((z) => spike([q * 0.053, -0.045, z], [q * 0.071, -0.07, z + 0.008], 0.008))), ...[-0.026, 0, 0.026].map((x) => spike([x, -0.045, 0.182], [x * 1.3, -0.068, 0.214], 0.008)));
}
function kodiakParts(b: Batch, glass: Batch): void {
  const { gray, mask, deep, yellow } = KODIAK, wool: Coat = { hex: 0x4a4b4a, rough: 0.92, metal: 0, tile: 'cloth', scale: 0.08 };
  const both = (f: (s: number) => T.BufferGeometry[]) => [...f(1), ...f(-1)], ramp = (a: number, c: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (c - a))); return k * k * (3 - 2 * k); };
    const stud = (f: Form, y: number, a: number, lift: number, r: number, long = 0.006) => { const [x, , z] = f.point(y, a, lift); return place(pin(r, long, r * 0.85, 14), x, y, z, Math.PI / 2, a); };
  // The shell: closed on top, and open in front below the peak. Its front edge leans back on the way down.
  const front = (k: number) => 1.44 - 0.42 * k;
  b.add(gray, SHELL.tube(0.174, 0.305, 18, 56, 0.003), SHELL.plate(0.056, 0.186, front, (k) => TAU - front(k), 0.003, { n: 9, m: 56, soft: 0.0004, under: -0.012 }));
  b.add(gray, place(pin(0.006, 0.0012), 0, 0.3046, 0)); b.add(deep, stud(SHELL, 0.134, Math.PI, 0.006, 0.034, 0.014)); b.add(STEEL, stud(SHELL, 0.134, Math.PI, 0.013, 0.022, 0.006)); b.add(BLACK, stud(SHELL, 0.134, Math.PI, 0.016, 0.011, 0.004)); // the port that nobody talks about
  b.add(wool, SHELL.plate(0.2, 0.3035, -0.78, 0.78, 0.006, { n: 11, m: 14, soft: 0.002 }));
  const over = [0.225, 0.25, 0.272, 0.288], strap = [...over.map((y) => SHELL.point(y, 0.98 + (y - 0.225) * 6, 0.006)), [0, 0.307, -0.012], ...[...over].reverse().map((y) => SHELL.point(y, -0.98 - (y - 0.225) * 6, 0.006))];
  { const g = new T.TubeGeometry(new T.CatmullRomCurve3(strap.map(([x, y, z]) => new T.Vector3(x, y, z))), 48, 0.0042, 7); g.deleteAttribute('uv'); b.add(BLACK, g); }
  // The peak: high on both sides, low in the middle, and far out in front.
  const top = (k: number) => { const u = Math.abs(k * 2 - 1); return 0.229 + 0.033 * ramp(0.2, 0.34, u) - 0.058 * ramp(0.52, 1, u); };
  b.add(gray, PEAK.plate((k) => 0.172 + 0.007 * Math.abs(k * 2 - 1) ** 2, top, -1.5, 1.5, 0.002, { n: 9, m: 54, soft: 0.005, under: -0.05 }));
  b.add(BLACK, ...both((s) => [stud(PEAK, 0.196, s * 1.4, 0.003, 0.005), stud(SHELL, 0.136, s * 1.36, 0.005, 0.0055), stud(SHELL, 0.098, s * 1.62, 0.005, 0.0055), SHELL.plate(0.166, 0.196, ...flank(s, (k) => 1.66 - 0.1 * k, (k) => 1.8 - 0.1 * k), 0.007, { n: 2, m: 2, soft: 0.002 })]));
  // The visor, in a dark frame. The nose of the mask stands in the middle of it.
  const low = (k: number) => { const u = Math.abs(k * 2 - 1); return 0.139 + 0.012 * ramp(0.24, 0.1, u) + 0.016 * ramp(0.72, 1, u); };
  b.add(BLACK, FACE.tube(0, 0.2, 9, 40, 0.004), FACE.plate((k) => low(k) - 0.007, 0.192, -1.2, 1.2, 0.007, { n: 3, m: 30, soft: 0.002 }));
  glass.add({ hex: 0xffffff }, FACE.plate(low, 0.188, -1.12, 1.12, 0.0105, { n: 5, m: 34, soft: 0.003 }));
  // The mask: cheeks, a snout that gets wider on the way down, a filter in it, and a clasp under that.
  b.add(mask, ...both((s) => [FACE.plate((k) => 0.014 + 0.01 * (s > 0 ? k : 1 - k), (k) => low(0.5 + s * (0.13 + 0.4 * (s > 0 ? k : 1 - k))) - 0.005, ...flank(s, 0.2, (k) => 1.5 - 0.42 * k), 0.013, { n: 7, m: 12, soft: 0.004 }), FACE.plate(0.052, 0.112, ...flank(s, (k) => 0.74 - 0.14 * k, (k) => 1.36 - 0.14 * k), 0.018, { n: 4, m: 5, soft: 0.004 })]));
  b.add(yellow, ...both((s) => [SHELL.plate(0.074, 0.152, ...flank(s, (k) => 1.3 - 0.3 * k, (k) => 1.375 - 0.3 * k), 0.007, { n: 6, m: 1, soft: 0.001, under: -0.02 }), FACE.plate((k) => low(0.5 + s * (0.27 + 0.23 * (s > 0 ? k : 1 - k))) - 0.0125, (k) => low(0.5 + s * (0.27 + 0.23 * (s > 0 ? k : 1 - k))) - 0.004, ...flank(s, 0.6, 1.1), 0.0155, { n: 1, m: 8, soft: 0.001 })]));
  b.add(mask, FACE.plate(0.004, 0.151, (k) => -0.62 + 0.42 * k ** 0.8, (k) => 0.62 - 0.42 * k ** 0.8, 0.032, { n: 10, m: 10, soft: 0.009 }));
  b.add(BLACK, ...both((s) => [FACE.plate(0.082, 0.09, ...flank(s, 0.62, 0.8), 0.0195, { n: 1, m: 2, soft: 0.001 }), FACE.plate(0.116, 0.121, ...flank(s, 0.68, 0.86), 0.0145, { n: 1, m: 2, soft: 0.001 })]));
  b.add(deep, FACE.plate(0.008, 0.076, (k) => -0.29 + 0.07 * k, (k) => 0.29 - 0.07 * k, 0.0355, { n: 5, m: 5, soft: 0.003 }));
  b.add(BLACK, ...both((s) => [FACE.plate(0.043, 0.07, ...flank(s, 0.055, 0.115), 0.0368, { n: 2, m: 1, soft: 0.0005 })]));
  b.add({ ...STEEL, hex: 0x7f8587 }, FACE.plate(0.012, 0.04, (k) => -0.21 + 0.06 * k, (k) => 0.21 - 0.06 * k, 0.043, { n: 3, m: 5, soft: 0.004 })); b.add(BLACK, FACE.plate(0.011, 0.027, -0.075, 0.075, 0.0445, { n: 2, m: 3, soft: 0.002 }));
  // The guards: gray above, dark below with holes in them, and a grille in front. The back stays free for the port.
  b.add(gray, ...both((s) => [GUARD.plate((k) => 0.066 + 0.016 * (s > 0 ? k : 1 - k), 0.146, ...flank(s, (k) => 1.5 - 0.02 * k, (k) => 2.55 - 0.1 * k), 0.004, { n: 6, m: 14, soft: 0.004, under: -0.02 })]));
  b.add(mask, ...both((s) => [GUARD.plate(0.018, 0.078, ...flank(s, 1.14, 2.48), 0, { n: 6, m: 16, soft: 0.004, under: -0.03 })]));
  b.add(BLACK, ...both((s) => [GUARD.plate(0.03, 0.07, ...flank(s, 1.24, 1.5), 0.0015, { n: 3, m: 3, soft: 0.001 }), GUARD.plate(0.03, 0.062, ...flank(s, 1.66, 1.92), 0.0015, { n: 3, m: 3, soft: 0.001 }), GUARD.plate(0.032, 0.062, ...flank(s, 2.02, 2.3), 0.0015, { n: 3, m: 3, soft: 0.001 })]));
  b.add(deep, ...both((s) => [0, 1, 2, 3].map((i) => GUARD.plate(0.034 + i * 0.009, 0.0385 + i * 0.009, ...flank(s, 1.27, 1.47), 0.003, { n: 1, m: 2, soft: 0.0005 }))));
}

export const kodiak: Suit = {
  visor: [1.7, 0.13, 0.05], cloth: KODIAK.snow, neck: KODIAK.rubber, glove: KODIAK.rubber, knuckles: KODIAK.mask,
  helmet: kodiakParts, chest: kodiakPlates, pad: kodiakPad, hips: kodiakHips, arm: kodiakArm, leg: kodiakLeg,
  palette: { suit: { hex: 0xc4c6c6, rough: 0.92, patch: [0x7d8183, 0x54595b] }, trim: { hex: 0x6b5b4b, rough: 0.6 }, dark: { hex: 0x7c8183, rough: 0.45 }, glove: { hex: 0x3c4042, rough: 0.7 }, cuffs: { hex: 0x9a9d9e, rough: 0.4 } },
};
