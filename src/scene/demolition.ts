import * as T from 'three/webgpu';
import { BLACK, FACE, FOOT, FORE, Form, PELVIS, RIG, SHELL, SHIN, SHOULDER, STEEL, TAU, THIGH, TORSO, UPPER, ball, box, button, flank, pair, pill, pin, place, type Edge, type Suit } from './forms';
import { SLAB } from './kodiak';
import type { Batch, Coat } from './paint';

// The CE-07 Demolition Specialist, which Ballgame68 wears. After the pictures on the Helldivers Wiki: a black flight suit
// with a white stripe down one side, red straps and red knees, dark steel, and eight grenades on the chest.
const steel: Coat = { hex: 0x4b5053, rough: 0.42, metal: 0.35, scale: 0.35, worn: 0.2 }, deep: Coat = { hex: 0x2c3032, rough: 0.5, metal: 0.3, scale: 0.35, worn: 0.2 }, wool: Coat = { hex: 0x303437, rough: 0.8, metal: 0, scale: 0.3, worn: 0 }, vest: Coat = { hex: 0x24282a, rough: 0.7, metal: 0.05, scale: 0.3, worn: 0 };
const red: Coat = { hex: 0xc9391d, rough: 0.6, metal: 0, scale: 0.3, worn: 0 }, wine: Coat = { hex: 0x7d2015, rough: 0.7, metal: 0, scale: 0.3, worn: 0 }, white: Coat = { hex: 0xb9bdbe, rough: 0.6, metal: 0, scale: 0.3, worn: 0 }, leather: Coat = { hex: 0x232628, rough: 0.5, metal: 0.05, scale: 0.3, worn: 0 }, brass: Coat = { hex: 0xb58431, rough: 0.28, metal: 0.95 }, tin: Coat = { hex: 0xb4b9bb, rough: 0.3, metal: 0.85, worn: 0 };
const BAR = { n: 1, m: 2, soft: 0.0005 };

function helmet(b: Batch, glass: Batch): void {
  const far = (k: number) => Math.abs(k * 2 - 1), mix = (u: number, at: readonly (readonly [number, number])[]) => { let i = 1; while (i < at.length - 1 && u > at[i][0]) i++; const [a, p] = at[i - 1], [c, q] = at[i]; return p + (q - p) * Math.max(0, Math.min(1, (u - a) / (c - a))); };
  // The edge of the dome runs level over the eyes, dips at the temples and climbs over the ears. A red band follows it.
  const rim = (k: number) => mix(far(k), [[0, 0.196], [0.38, 0.188], [0.52, 0.186], [0.68, 0.216], [0.9, 0.216], [1, 0.19]]);
  b.add(deep, SHELL.tube(0.2, 0.305, 16, 56, 0.004), SHELL.plate(0.05, 0.21, 1.5, TAU - 1.5, 0.003, { n: 8, m: 44, soft: 0.0005, under: -0.012 }), SHELL.plate((k) => rim(k) + 0.011, 0.25, -2.1, 2.1, 0.021, { n: 6, m: 60, soft: 0.014, under: -0.02 }));
  b.add(red, SHELL.plate(rim, (k) => rim(k) + 0.0125, -2.1, 2.1, 0.0192, { n: 1, m: 60, soft: 0.002, under: -0.02 }));
  b.add(BLACK, ...pair((s) => [SHELL.plate(0.238, 0.3, ...flank(s, (k) => 0.42 + 0.1 * k, (k) => 0.62 + 0.3 * k), 0.0062, { n: 7, m: 3, soft: 0.001 })])); b.add(steel, ...pair((s) => [SHELL.plate(0.24, 0.3, ...flank(s, (k) => 0.62 + 0.3 * k, (k) => 0.655 + 0.33 * k), 0.0075, { n: 7, m: 1, soft: 0.001 })]));
  { const stud = (r: number, long: number, lift: number) => { const [x, , z] = SHELL.point(0.134, Math.PI, lift); return place(pin(r, long, r * 0.85, 18), x, 0.134, z, Math.PI / 2, Math.PI); }; b.add(steel, stud(0.034, 0.014, 0.006)); b.add(STEEL, stud(0.022, 0.006, 0.013)); b.add(BLACK, stud(0.011, 0.004, 0.016)); } // the port
  // Goggles that reach low beside the nose, in a mask of one piece.
  const low = (k: number) => mix(far(k), [[0, 0.153], [0.2, 0.15], [0.42, 0.126], [0.56, 0.13], [1, 0.178]]);
  b.add(BLACK, FACE.tube(0, 0.2, 9, 40, 0.006), FACE.plate((k) => low(k) - 0.006, 0.2, -1.2, 1.2, 0.0085, { n: 4, m: 36, soft: 0.002 }));
  glass.add({ hex: 0xffffff }, FACE.plate(low, 0.197, -1.08, 1.08, 0.0125, { n: 6, m: 36, soft: 0.003 }));
  b.add(deep, FACE.plate((k) => 0.012 + 0.02 * far(k) ** 2, (k) => low(k) - 0.004, -1.24, 1.24, 0.016, { n: 8, m: 40, soft: 0.004 }));
  b.add(deep, ...pair((s) => [FACE.plate(0.048, (k) => 0.112 + 0.034 * (s > 0 ? k : 1 - k), ...flank(s, (k) => 0.74 - 0.18 * k, (k) => 1.02 + 0.14 * k), 0.021, { n: 6, m: 6, soft: 0.004 })])); // on the cheeks
  b.add(steel, FACE.plate((k) => 0.103 + 0.014 * far(k), 0.147, (k) => -0.42 + 0.14 * k, (k) => 0.42 - 0.14 * k, 0.027, { n: 5, m: 10, soft: 0.004 }), FACE.plate((k) => 0.05 + 0.004 * far(k), (k) => 0.101 + 0.013 * far(k), (k) => -0.27 - 0.14 * k, (k) => 0.27 + 0.14 * k, 0.025, { n: 5, m: 10, soft: 0.004 }), FACE.plate(-0.002, 0.048, (k) => -0.36 + 0.07 * k, (k) => 0.36 - 0.07 * k, 0.034, { n: 5, m: 6, soft: 0.006 }));
  b.add(BLACK, ...pair((s) => [FACE.plate(0.099, 0.114, ...flank(s, 0.12, 0.155), 0.0278, { n: 1, m: 1, soft: 0.0005 }), FACE.plate(0.112, 0.143, ...flank(s, 0.2, 0.214), 0.0278, { n: 2, m: 1, soft: 0.0004 }), FACE.plate(0.066, 0.084, ...flank(s, 0.62, 0.72), 0.0175, { n: 2, m: 2, soft: 0.001 })]));
  // The ears: a round one, and half a cover with three slits.
  b.add(BLACK, ...pair((s) => [place(pin(0.046, 0.03, 0.043, 30), s * 0.124, 0.128, 0.004, 0, 0, -s * Math.PI / 2)])); b.add(steel, ...pair((s) => [place(pin(0.03, 0.036, 0.027, 26), s * 0.125, 0.128, 0.008, 0, 0, -s * Math.PI / 2), SHELL.plate((k) => 0.078 + 0.018 * far(k), (k) => 0.206 - 0.03 * (s > 0 ? 1 - k : k), ...flank(s, 1.62, 2.12), 0.022, { n: 8, m: 7, soft: 0.005, under: -0.01 })]));
  b.add(BLACK, ...pair((s) => [0, 1, 2].map((i) => SHELL.plate(0.112, 0.158, ...flank(s, 1.72 + i * 0.105, 1.755 + i * 0.105), 0.0235, { n: 2, m: 1, soft: 0.001 }))));
}
function chest(b: Batch, pack: boolean): void {
  // Under the vest: a white corner of the flight suit, and the stripe that starts there.
  b.add(white, TORSO.plate(0.052, 0.17, (k) => 0.27 - 0.42 * k, (k) => 0.35 - 0.06 * k, 0.009, { n: 7, m: 5, soft: 0.001 }), TORSO.plate(-0.095, 0.054, 0.27, 0.36, 0.009, { n: 5, m: 1, soft: 0.001 })); b.add(deep, TORSO.plate(-0.095, 0.054, 0.3, 0.315, 0.0095, { n: 5, m: 1, soft: 0.0005 }), TORSO.plate(0.052, 0.17, (k) => 0.3 - 0.35 * k, (k) => 0.33 - 0.35 * k, 0.0095, { n: 7, m: 1, soft: 0.0005 }));
  b.add(vest, TORSO.plate((k) => 0.172 - 0.008 * Math.abs(k * 2 - 1), 0.425, (k) => -1.28 + 0.34 * k ** 3, (k) => 1.28 - 0.34 * k ** 3, 0.024, { n: 14, m: 24, soft: 0.006, puff: 0.004 }), TORSO.plate(0.16, 0.42, Math.PI - 1.3, Math.PI + 1.3, 0.024, { n: 9, m: 18, soft: 0.006 }));
  b.add(red, ...pair((s) => [TORSO.plate(0.166, 0.425, ...flank(s, (k) => 1.27 - 0.34 * k ** 3, (k) => 1.35 - 0.34 * k ** 3), 0.0285, { n: 14, m: 1, soft: 0.002 }), TORSO.plate(0.166, 0.42, ...flank(s, Math.PI - 1.37, Math.PI - 1.29), 0.0285, { n: 10, m: 1, soft: 0.002 })]));
  // The red strap under it, with a buckle on each side and loops for more grenades.
  b.add(wine, TORSO.ring(0.126, 0.17, 0.022, 44, 0.003)); b.add(red, TORSO.plate(0.136, 0.164, -0.42, 0.42, 0.033, { n: 2, m: 9, soft: 0.003 }), ...pair((s) => [0, 1, 2, 3].map((i) => TORSO.plate(0.13, 0.166, ...flank(s, 0.52 + i * 0.2, 0.68 + i * 0.2), 0.0275, { n: 2, m: 3, soft: 0.003 })))); b.add(STEEL, ...pair((s) => [TORSO.plate(0.128, 0.172, ...flank(s, 0.4, 0.45), 0.0355, { n: 2, m: 1, soft: 0.001 })]));
  // A plate over the heart, and four grenades beside it on each side.
  b.add(steel, TORSO.plate(0.192, 0.35, -0.21, 0.21, 0.038, { n: 8, m: 8, soft: 0.006 }), ...pair((s) => [TORSO.plate((k) => 0.318 + 0.026 * (s > 0 ? k : 1 - k), 0.385, ...flank(s, 0.17, 0.34), 0.0335, { n: 4, m: 3, soft: 0.003 })])); b.add(deep, TORSO.plate(0.195, 0.222, (k) => -0.18 + 0.05 * k, (k) => 0.18 - 0.05 * k, 0.0405, { n: 2, m: 5, soft: 0.003 })); b.add(BLACK, ...pair((s) => [0.335, 0.235].map((y) => button(TORSO, y, s * 0.18, 0.0385, 0.0035, 0.003))));
  b.add(red, ...pair((s) => [TORSO.plate(0.19, 0.372, ...flank(s, 0.38, 0.74), 0.0295, { n: 8, m: 4, soft: 0.003 })]));
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const y = 0.352 - i * 0.0425, a = s * 0.57, [x, , z] = TORSO.point(y, a, 0.047), lie = (g: T.BufferGeometry, along: number) => place(g.rotateZ(Math.PI / 2).translate(s * along, 0, 0), x, y, z, 0, a * 0.8, s * 0.1);
    b.add(brass, lie(ball(0.0188), -0.024)); b.add(leather, lie(pin(0.0192, 0.034, 0.0192, 22), 0.002)); b.add(tin, lie(pin(0.0178, 0.016, 0.0178, 22), 0.026)); b.add(BLACK, lie(pin(0.0183, 0.003, 0.0183, 22), 0.028)); b.add(STEEL, lie(pin(0.013, 0.004, 0.013, 18), 0.035));
  }
  // What hangs under the strap: a kit on the right, a long pouch on the left.
  { const [x, , z] = TORSO.point(0.06, -1.05, 0.04); b.add(wine, place(box(0.085, 0.125, 0.056, 0.01), x, 0.045, z, 0, -1.05)); b.add(vest, place(box(0.09, 0.085, 0.062, 0.01), x, 0.075, z, 0, -1.05)); b.add(steel, place(box(0.03, 0.034, 0.008, 0.002).translate(0.016, 0, 0.033), x, 0.028, z, 0, -1.05)); }
  { const [x, , z] = TORSO.point(0.04, 0.98, 0.036); b.add(leather, place(box(0.068, 0.155, 0.052, 0.016), x, 0.032, z, 0, 0.98)); b.add(wine, place(box(0.04, 0.007, 0.03, 0.003), x, 0.11, z, 0, 0.98)); }
  if (pack) { b.add(vest, place(box(0.25, 0.25, 0.08, 0.024), 0, 0.26, -0.188)); b.add(red, place(box(0.254, 0.018, 0.084, 0.004), 0, 0.2, -0.188)); b.add(steel, place(box(0.16, 0.1, 0.03, 0.012), 0, 0.26, -0.232)); }
  // Straps over the shoulders, and the clasps that hold the cape.
  b.add(leather, ...pair((s) => [TORSO.plate(0.37, 0.436, ...flank(s, 0.62, 0.86), 0.05, { n: 5, m: 2, soft: 0.002 })])); b.add(steel, ...pair((s) => { const [x, y, z] = TORSO.point(0.408, s * 0.78, 0.054); return [place(box(0.046, 0.04, 0.026, 0.008), x, y, z, -0.6, s * 0.5)]; }));
}
/** The right one is a cuff of steel. The left one is padding, with red around it and down the front half. */
function pad(b: Batch, s: number): void {
  const out = (l: Edge, r: Edge): [Edge, Edge] => flank(s, typeof l === 'number' ? Math.PI / 2 + l : (k) => Math.PI / 2 + l(k), typeof r === 'number' ? Math.PI / 2 + r : (k) => Math.PI / 2 + r(k)), v = (k: number) => 0.055 * Math.abs(k * 2 - 1);
  if (s < 0) {
    b.add(wool, SHOULDER.plate(-0.11, 0.094, ...out(-1.75, 1.75), 0.004, { n: 9, m: 16, soft: 0.003 }));
    b.add(steel, SLAB.plate(-0.098, 0.052, ...out((k) => -1.35 - 0.1 * k, 1.5), 0.008, { n: 7, m: 20, soft: 0.006, under: -0.015 }), SLAB.plate(-0.125, -0.092, ...out(-0.95, 1.1), 0.014, { n: 3, m: 14, soft: 0.005, under: -0.01 })); b.add(deep, SLAB.plate(-0.075, 0.034, ...out(-0.62, 0.7), 0.0115, { n: 5, m: 9, soft: 0.004 })); b.add(steel, SLAB.plate(-0.068, 0.027, ...out(-0.55, 0.63), 0.013, { n: 5, m: 9, soft: 0.003 }));
    b.add(BLACK, ...[-1.15, 1.2].flatMap((a) => [-0.07, 0.03].map((y) => button(SLAB, y, s * (Math.PI / 2 + a), 0.009, 0.004, 0.003))));
  } else {
    b.add(red, SHOULDER.plate((k) => -0.145 + v(k), 0.082, ...out(-1.5, 1.5), 0.008, { n: 11, m: 20, soft: 0.005 })); b.add(vest, SHOULDER.plate((k) => -0.12 + 1.25 * v(k), 0.092, ...out(-1.36, 1.36), 0.0125, { n: 11, m: 18, soft: 0.004 }));
    b.add(red, SHOULDER.plate((k) => -0.128 + 0.05 * k, (k) => 0.012 + 0.03 * k, ...out(0.02, 0.62), 0.0165, { n: 7, m: 6, soft: 0.004 }));
  }
}
function hips(b: Batch): void {
  b.add(wool, PELVIS.tube(-0.16, 0.1, 9, 36, 0.009)); b.add(leather, PELVIS.ring(0.02, 0.058, 0.015, 40, 0.003), ...[-1.1, -0.5, 0.9, 1.6].map((a) => PELVIS.plate(0.014, 0.064, a - 0.05, a + 0.05, 0.0185, { n: 2, m: 1, soft: 0.002 })));
  b.add(white, PELVIS.plate(-0.155, 0.018, 0.33, 0.43, 0.0115, { n: 6, m: 1, soft: 0.001 }), PELVIS.plate(0.06, 0.098, 0.3, 0.4, 0.0115, { n: 2, m: 1, soft: 0.001 })); b.add(deep, PELVIS.plate(-0.155, 0.018, 0.365, 0.38, 0.012, { n: 6, m: 1, soft: 0.0005 }), PELVIS.plate(-0.13, 0.095, -0.012, 0.012, 0.0105, { n: 6, m: 1, soft: 0.0005 }));
  const [x, y, z] = PELVIS.point(0.039, 0.36, 0.018), at = (g: T.BufferGeometry, dx: number, dy: number, dz: number) => place(g.translate(dx, dy, dz), x, y, z, 0, 0.36); // the skull
  b.add(deep, at(pin(0.027, 0.008, 0.025, 26).rotateX(Math.PI / 2), 0, 0, 0)); b.add({ hex: 0xb9bdbd, rough: 0.35, metal: 0.8, worn: 0 }, at(ball(0.018, 1, 0.92, 0.5), 0, 0.004, 0.004), at(box(0.018, 0.013, 0.01, 0.003), 0, -0.013, 0.005)); b.add(BLACK, ...[-1, 1].map((q) => at(ball(0.005, 1, 1, 0.6), q * 0.007, 0.002, 0.012)));
}
const CUFF = new Form([[0.012, 0.066, 0.072, 0.07, 2.8], [-0.05, 0.062, 0.066, 0.066, 2.8], [-0.15, 0.053, 0.057, 0.056, 2.7], [-0.25, 0.043, 0.046, 0.045, 2.6]]);
function arm(s: number, top: Batch, low: Batch, hand: Batch): void {
  const out = (l: number, r: number): [Edge, Edge] => flank(s, Math.PI / 2 + l, Math.PI / 2 + r), high = (k: number) => 0.006 - 0.045 * Math.abs(k * 2 - 1);
  top.add(wool, UPPER.tube(-0.29, 0.02, 9, 26, 0.006), ball(0.055).translate(0, -0.29, 0)); top.add(wine, UPPER.ring(-0.16, -0.146, 0.0095, 26, 0.003)); top.add(wool, ...[-0.205, -0.232, -0.262].map((y) => UPPER.ring(y, y + 0.02, 0.0095, 26, 0.005)));
  low.add(wool, FORE.tube(-0.27, 0.02, 8, 24, 0.002)); low.add(steel, CUFF.plate(-0.235, high, ...out(-2.2, 2.2), 0.004, { n: 11, m: 26, soft: 0.005, under: -0.008 }), CUFF.plate((k) => -0.2 + 0.05 * Math.abs(k * 2 - 1), (k) => -0.03 - 0.02 * Math.abs(k * 2 - 1), ...out(-0.75, 0.6), 0.011, { n: 9, m: 9, soft: 0.004 }));
  low.add(deep, CUFF.plate(-0.246, -0.205, ...out(-1.5, 1.5), 0.0105, { n: 3, m: 16, soft: 0.004 }), CUFF.plate(-0.19, -0.06, (k) => s * (Math.PI / 2 - 0.05 - 0.6 * k) - 0.02, (k) => s * (Math.PI / 2 - 0.05 - 0.6 * k) + 0.02, 0.0122, { n: 7, m: 1, soft: 0.0005 })); low.add(BLACK, ...[-0.225, -0.05].map((y) => button(CUFF, y, s * (Math.PI / 2 + 0.75), 0.011, 0.004, 0.004)));
  if (s > 0) { low.add(deep, CUFF.plate(-0.198, -0.05, -0.5, 0.42, 0.013, { n: 6, m: 6, soft: 0.004 })); low.add({ hex: 0x6fc7ff, glow: 0.9 }, CUFF.plate(-0.182, -0.1, -0.4, 0.3, 0.0145, { n: 4, m: 5, soft: 0.001 })); low.add(steel, CUFF.plate(-0.09, -0.062, -0.34, 0.24, 0.0155, { n: 2, m: 4, soft: 0.002 })); }
  else low.add(wine, CUFF.plate(-0.14, -0.07, 0.05, 0.42, 0.015, { n: 3, m: 3, soft: 0.004 }));
  hand.add(leather, FORE.tube(-0.285, -0.2, 4, 24, 0.0075).translate(0, RIG.arm[1], 0), place(box(0.034, 0.088, 0.08, 0.014), 0, -0.05, 0.002), ...[0, 1, 2, 3].flatMap((i) => { const z = 0.031 - i * 0.02, l = [0.036, 0.04, 0.037, 0.03][i]; return [place(pill(0.011, l), -s * 0.004, -0.108, z, 0, 0, -s * 0.18), place(pill(0.01, l * 0.7), -s * 0.018, -0.108 - l * 0.9, z, 0, 0, -s * 0.75)]; }), place(pill(0.012, 0.036), -s * 0.012, -0.062, 0.05, -0.55, 0, -s * 0.25)); hand.add(steel, place(box(0.012, 0.052, 0.056, 0.005), s * 0.0185, -0.045, 0.002));
}
/** Flat steel from over the knee down to the boot. What shows beside it is red. */
const GREAVE = new Form([[0.085, 0.07, 0.074, 0.05, 3], [0.02, 0.071, 0.078, 0.066, 3], [-0.06, 0.066, 0.075, 0.078, 3], [-0.24, 0.056, 0.064, 0.07, 2.9], [-0.4, 0.05, 0.058, 0.058, 2.8]]);
function leg(s: number, top: Batch, low: Batch, foot: Batch): void {
  top.add(wool, THIGH.tube(-0.4, 0.05, 11, 30, 0.012)); top.add(red, THIGH.tube(-0.46, -0.37, 5, 28, 0.0135), THIGH.plate(-0.385, -0.02, ...flank(s, -1.3, -1.18), 0.0145, { n: 9, m: 1, soft: 0.001 }), THIGH.plate(-0.4, (k) => -0.32 - 0.03 * (s > 0 ? 1 - k : k), ...flank(s, 0.15, 1.7), 0.0155, { n: 4, m: 9, soft: 0.003 }));
  if (s > 0) top.add(white, THIGH.plate(-0.37, 0.03, 0.02, 0.17, 0.0155, { n: 10, m: 2, soft: 0.001 }));
  else { // spare shells on the right, in a frame of steel
    top.add(leather, THIGH.ring(-0.215, -0.175, 0.0165, 30, 0.003), THIGH.ring(-0.285, -0.25, 0.0165, 30, 0.003)); top.add(steel, THIGH.plate(-0.275, -0.055, -1.75, (k) => -0.85 + 0.25 * k, 0.026, { n: 8, m: 8, soft: 0.006 })); top.add(BLACK, ...[0, 1, 2, 3, 4].map((i) => THIGH.plate(-0.262 + i * 0.039, -0.236 + i * 0.039, -1.66, -0.98 + i * 0.03, 0.0275, { n: 1, m: 5, soft: 0.001 }))); top.add(STEEL, ...[0, 1, 2, 3, 4].map((i) => THIGH.plate(-0.257 + i * 0.039, -0.241 + i * 0.039, -1.5, -1.06 + i * 0.03, 0.033, { n: 2, m: 5, soft: 0.004 })));
  }
  low.add(red, SHIN.tube(-0.4, 0.03, 10, 28, 0.007), ...[0, 1, 2, 3].map((i) => SHIN.ring(-0.392 + i * 0.012, -0.382 + i * 0.012, 0.0125, 28, 0.004))); low.add(wool, SHIN.plate(-0.36, 0.0, Math.PI - 0.75, Math.PI + 0.75, 0.01, { n: 8, m: 8, soft: 0.002 })); low.add(leather, SHIN.ring(-0.075, -0.045, 0.012, 28, 0.003));
  low.add(steel, GREAVE.plate(-0.385, -0.03, (k) => -0.6 - 0.62 * k, (k) => 0.6 + 0.62 * k, 0.008, { n: 12, m: 16, soft: 0.006 }), GREAVE.plate((k) => -0.062 + 0.035 * Math.abs(k * 2 - 1) ** 1.5, (k) => 0.055 + 0.028 * Math.abs(k * 2 - 1), -1.35, 1.35, 0.019, { n: 8, m: 18, soft: 0.006 }));
  low.add(deep, GREAVE.plate(-0.37, -0.075, (k) => -0.2 - 0.2 * k, (k) => 0.2 + 0.2 * k, 0.0105, { n: 9, m: 7, soft: 0.003 }), GREAVE.plate((k) => 0.012 - 0.02 * Math.abs(k * 2 - 1), (k) => 0.018 - 0.02 * Math.abs(k * 2 - 1), -1.05, 1.05, 0.0202, { ...BAR, m: 14 })); low.add(BLACK, ...pair((q) => [button(GREAVE, -0.365, q * 0.45, 0.009, 0.0035, 0.003), button(GREAVE, -0.1, q * 0.92, 0.009, 0.0035, 0.003)]));
  const lay = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2).translate(0, -0.018, 0);
  foot.add(leather, place(ball(0.053, 1, 0.74, 0.95), 0, -0.026, 0.142), lay(FOOT.tube(-0.099, 0.184, 14, 24, 0.002)), SHIN.tube(-0.44, -0.385, 4, 28, 0.008).translate(0, RIG.leg[1], 0), SHIN.ring(-0.398, -0.384, 0.013, 28, 0.005).translate(0, RIG.leg[1], 0), lay(FOOT.plate(0.1, 0.17, Math.PI - 1.7, Math.PI + 1.7, 0.006, { n: 5, m: 12, soft: 0.004 }))); foot.add(BLACK, place(box(0.116, 0.024, 0.302, 0.01), 0, -0.058, 0.042), ...[-1, 1].flatMap((q) => [-0.08, -0.05, 0.03, 0.06, 0.09, 0.12].map((z) => place(box(0.012, 0.012, 0.016, 0.002), q * 0.055, -0.064, z))));
}

export const demolition: Suit = {
  visor: [0.1, 0.12, 0.15], cloth: wool, neck: wool, glove: leather, knuckles: steel, helmet, chest, pad, hips, arm, leg,
  palette: { suit: { hex: 0x2b2f32, rough: 0.88 }, trim: { hex: 0xc9391d, rough: 0.6 }, steel: { hex: 0x4b5053, rough: 0.45 }, dark: { hex: 0x232628, rough: 0.5 }, glove: { hex: 0x232628, rough: 0.6 }, cuffs: { hex: 0x4b5053, rough: 0.45 } },
};
