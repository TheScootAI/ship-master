import * as T from 'three/webgpu';
import { BLACK, FACE, FOOT, FORE, Form, PELVIS, RIG, SHELL, SHIN, SHOULDER, STEEL, TAU, THIGH, TORSO, UPPER, ball, box, button, flank, pair, pill, pin, place, type Edge, type Suit } from './forms';
import type { Batch, Coat } from './paint';

// The SR-24 Street Scout, which Almo wears. After the pictures on the Helldivers Wiki: gray and lilac camouflage under a
// small vest, a helmet with a wide mask and a grille at the chin, and a few things in yellow.
const steel: Coat = { hex: 0x676c6f, rough: 0.4, metal: 0.4, scale: 0.35, worn: 0.2 }, deep: Coat = { hex: 0x2b2f32, rough: 0.36, metal: 0.35, scale: 0.35, worn: 0.2 }, canvas: Coat = { hex: 0x54575a, rough: 0.9, metal: 0, scale: 0.3, worn: 0 }, black: Coat = { hex: 0x292c2e, rough: 0.75, metal: 0.05, scale: 0.3, worn: 0 };
const band: Coat = { ...steel, hex: 0x4b5053 };
const camo: Coat = { hex: 0xaca8bf, rough: 0.92, metal: 0, tile: 'city', scale: 0.34, worn: 0 }, yellow: Coat = { hex: 0xd6bf1f, rough: 0.5, metal: 0.05, scale: 0.35 }, leather: Coat = { hex: 0x35383a, rough: 0.6, metal: 0.05, scale: 0.3, worn: 0 };

function helmet(b: Batch, glass: Batch): void {
  const far = (k: number) => Math.abs(k * 2 - 1), ramp = (a: number, c: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (c - a))); return k * k * (3 - 2 * k); };
  // The shell: lighter at the sides, with a broad dark strip over the middle and a lip that hangs over the eyes.
  b.add(steel, SHELL.tube(0.196, 0.305, 16, 56, 0.004), SHELL.plate(0.046, 0.2, 1.62, TAU - 1.62, 0.004, { n: 8, m: 42, soft: 0.0005, under: -0.012 }), SHELL.plate((k) => 0.189 + 0.004 * far(k), 0.27, -1.95, 1.95, 0.02, { n: 8, m: 50, soft: 0.004, under: -0.02 }));
  b.add(band, SHELL.plate(0.1865, 0.3035, -0.5, 0.5, 0.0235, { n: 13, m: 12, soft: 0.004, under: -0.02 }), SHELL.plate(0.17, 0.3035, Math.PI - 0.42, Math.PI + 0.42, 0.0095, { n: 12, m: 10, soft: 0.004 })); b.add(BLACK, ...pair((s) => [button(SHELL, 0.2, s * 0.82, 0.021, 0.005, 0.003), button(SHELL, 0.2, s * 1.75, 0.021, 0.005, 0.003)]));
  b.add(steel, SHELL.plate(0.036, 0.066, 1.95, TAU - 1.95, 0.011, { n: 3, m: 34, soft: 0.004, under: -0.012 })); // where it stands out over the neck
  { const stud = (r: number, long: number, lift: number) => { const [x, , z] = SHELL.point(0.134, Math.PI, lift); return place(pin(r, long, r * 0.85, 18), x, 0.134, z, Math.PI / 2, Math.PI); }; b.add(deep, stud(0.034, 0.014, 0.006)); b.add(STEEL, stud(0.022, 0.006, 0.013)); b.add(BLACK, stud(0.011, 0.004, 0.016)); } // the port
  // One wide visor, with a notch for the nose.
  const low = (k: number) => 0.134 + 0.016 * ramp(0.42, 0.26, far(k)) + 0.012 * ramp(0.6, 1, far(k));
  b.add(BLACK, FACE.tube(0, 0.2, 9, 40, 0.006), FACE.plate((k) => low(k) - 0.006, 0.194, -1.6, 1.6, 0.009, { n: 4, m: 40, soft: 0.002 })); glass.add({ hex: 0xffffff }, FACE.plate(low, 0.191, -1.12, 1.12, 0.0125, { n: 5, m: 36, soft: 0.003 }));
  b.add(yellow, ...pair((s) => [0, 1].map((i) => FACE.plate(0.152, 0.192, ...flank(s, 1.24 + i * 0.085, 1.285 + i * 0.085), 0.0102, { n: 3, m: 1, soft: 0.0005 }))));
  // The mask, a snout that is wider above than below, and a grille at the chin.
  b.add(deep, FACE.plate((k) => 0.01 + 0.03 * far(k) ** 2, (k) => low(k) - 0.004, -1.5, 1.5, 0.017, { n: 9, m: 46, soft: 0.004 })); b.add(deep, FACE.plate((k) => 0.126 + 0.004 * far(k), (k) => 0.147 - 0.013 * ramp(0.5, 0.8, far(k)), -0.62, 0.62, 0.0235, { n: 3, m: 16, soft: 0.003 }));
  b.add(steel, FACE.plate(0.026, 0.124, (k) => -0.27 - 0.12 * k, (k) => 0.27 + 0.12 * k, 0.0275, { n: 9, m: 9, soft: 0.006 })); b.add(deep, FACE.plate(0.032, 0.117, (k) => -0.1 - 0.05 * k, (k) => 0.1 + 0.05 * k, 0.0292, { n: 8, m: 5, soft: 0.003 }));
  b.add(steel, FACE.plate(-0.006, 0.027, (k) => -0.34 + 0.03 * k, (k) => 0.34 - 0.03 * k, 0.033, { n: 4, m: 8, soft: 0.005 })); b.add(BLACK, ...[-3, -2, -1, 0, 1, 2, 3].map((i) => FACE.plate(0.0, 0.02, i * 0.08 - 0.022, i * 0.08 + 0.022, 0.0338, { n: 2, m: 1, soft: 0.0005 })));
  // Guards over the jaw, with yellow under them.
  b.add(steel, ...pair((s) => [FACE.plate((k) => 0.04 + 0.034 * (s > 0 ? k : 1 - k), (k) => 0.084 + 0.05 * (s > 0 ? k : 1 - k), ...flank(s, 0.86, 1.85), 0.0235, { n: 5, m: 12, soft: 0.005 })])); b.add(yellow, ...pair((s) => [FACE.plate((k) => 0.014 + 0.03 * (s > 0 ? k : 1 - k), (k) => 0.036 + 0.034 * (s > 0 ? k : 1 - k), ...flank(s, 0.66, 1.9), 0.0215, { n: 3, m: 13, soft: 0.003 })]));
  b.add(BLACK, ...pair((s) => [button(FACE, 0.034, s * 0.92, 0.022, 0.0055, 0.004), button(FACE, 0.106, s * 0.62, 0.0175, 0.004, 0.003), button(FACE, 0.04, s * 0.5, 0.0175, 0.004, 0.003), FACE.plate(0.082, 0.096, ...flank(s, 1.2, 1.4), 0.0245, { n: 1, m: 2, soft: 0.001 })]));
  b.add(deep, ...pair((s) => [SHELL.plate(0.1, 0.186, ...flank(s, (k) => 1.62 - 0.08 * k, (k) => 1.86 - 0.08 * k), 0.013, { n: 5, m: 3, soft: 0.004, under: -0.01 })])); b.add({ hex: 0xe8e6d2, glow: 0.5 }, ...pair((s) => [SHELL.plate(0.128, 0.168, ...flank(s, (k) => 1.7 - 0.04 * k, (k) => 1.75 - 0.04 * k), 0.0142, { n: 2, m: 1, soft: 0.001 })]));
}
function chest(b: Batch, pack: boolean): void {
  // A shirt that shows over the belt, and a cloth around the neck.
  b.add(canvas, ...[-0.03, 0.005, 0.04, 0.072].map((y, i) => TORSO.ring(y, y + 0.045, 0.0085 + 0.002 * (i % 2), 40, 0.007)));
  // The vest: straps, a plate, a point over the belly.
  b.add(canvas, TORSO.plate(0.15, 0.375, (k) => -0.98 + 0.16 * k, (k) => 0.98 - 0.16 * k, 0.02, { n: 11, m: 18, soft: 0.005, puff: 0.003 }), TORSO.plate(0.13, 0.41, Math.PI - 1.15, Math.PI + 1.15, 0.022, { n: 9, m: 16, soft: 0.005 }), ...pair((s) => [TORSO.plate(0.335, 0.436, ...flank(s, (k) => 0.42 + 0.1 * k, 0.88), 0.027, { n: 7, m: 5, soft: 0.004 }), TORSO.plate(0.15, 0.235, ...flank(s, 0.9, 2.1), 0.017, { n: 5, m: 10, soft: 0.004 })]));
  b.add(steel, TORSO.plate((k) => 0.074 + 0.04 * Math.max(0, Math.abs(k * 2 - 1) * 1.8 - 0.8), 0.188, (k) => -0.66 - 0.06 * k, (k) => 0.66 + 0.06 * k, 0.03, { n: 7, m: 18, soft: 0.006 })); b.add(black, TORSO.plate((k) => 0.09 + 0.03 * Math.max(0, Math.abs(k * 2 - 1) * 1.8 - 0.8), 0.174, (k) => -0.46 - 0.06 * k, (k) => 0.46 + 0.06 * k, 0.0325, { n: 6, m: 14, soft: 0.003 })); b.add(canvas, TORSO.plate(0.105, 0.176, -0.06, 0.06, 0.036, { n: 4, m: 2, soft: 0.002 })); b.add(yellow, TORSO.plate(0.178, 0.186, -0.09, 0.09, 0.0325, { n: 1, m: 2, soft: 0.001 }));
  { // the big pocket, with a handle over it
    const z = TORSO.point(0.27, 0, 0.04)[2]; b.add(canvas, place(box(0.18, 0.15, 0.03, 0.012), 0, 0.27, z - 0.012)); b.add(black, place(box(0.15, 0.125, 0.046, 0.018), 0, 0.268, z + 0.008, -0.03)); b.add(leather, place(box(0.118, 0.092, 0.01, 0.005), 0.004, 0.272, z + 0.03, -0.03)); b.add(steel, TORSO.plate(0.348, 0.378, (k) => -0.36 + 0.12 * k, (k) => 0.36 - 0.12 * k, 0.034, { n: 3, m: 8, soft: 0.005 })); b.add(canvas, place(box(0.026, 0.09, 0.034, 0.008), 0.106, 0.265, z - 0.006, 0, 0.35));
  }
  b.add(BLACK, ...pair((s) => [0, 1].map((i) => TORSO.plate(0.356 - i * 0.026, 0.374 - i * 0.026, ...flank(s, 0.56, 0.82), 0.031, { n: 1, m: 3, soft: 0.002 })))); b.add(yellow, ...pair((s) => [TORSO.plate(0.312, 0.323, ...flank(s, 0.58, 0.8), 0.0305, { n: 1, m: 3, soft: 0.001 })]));
  { // two magazines at a slant on the right, webbing on the left
    const [x, , z] = TORSO.point(0.225, -0.98, 0.04); b.add(black, ...[0, 1].map((i) => place(box(0.036, 0.13, 0.03, 0.005).translate(-0.02 + i * 0.04, i * 0.008, 0).rotateZ(-0.5), x, 0.225, z, 0, -0.85))); b.add(steel, ...[0, 1].map((i) => place(box(0.038, 0.012, 0.032, 0.002).translate(-0.02 + i * 0.04, 0.05 + i * 0.008, 0).rotateZ(-0.5), x, 0.225, z, 0, -0.85)));
    b.add(black, ...[0, 1, 2, 3].map((i) => TORSO.plate(0.165 + i * 0.036, 0.192 + i * 0.036, 0.94, 1.5, 0.0265, { n: 1, m: 5, soft: 0.003 })));
  }
  if (pack) { b.add(black, place(box(0.26, 0.26, 0.08, 0.024), 0, 0.27, -0.19)); b.add(canvas, place(box(0.18, 0.12, 0.034, 0.012), 0, 0.23, -0.236)); b.add(yellow, place(box(0.05, 0.012, 0.004, 0.001), 0.05, 0.265, -0.254)); }
  b.add(steel, ...pair((s) => { const [x, y, z] = TORSO.point(0.412, s * 0.8, 0.044); return [place(box(0.044, 0.036, 0.024, 0.007), x, y, z, -0.6, s * 0.5)]; })); // hold the cape
}
/** Black padding with two straps around it. The left one also carries a flat thing in steel and yellow that sticks up. */
function pad(b: Batch, s: number): void {
  const out = (l: number, r: number): [Edge, Edge] => flank(s, Math.PI / 2 + l, Math.PI / 2 + r);
  b.add(black, SHOULDER.plate(-0.13, 0.092, ...out(-1.7, 1.7), 0.01, { n: 11, m: 20, soft: 0.006, puff: 0.004 }), ...[-0.062, -0.104].map((y) => SHOULDER.plate(y, y + 0.026, ...out(-1.75, 1.75), 0.0165, { n: 2, m: 18, soft: 0.004 })));
  if (s > 0) {
    const x = SHOULDER.point(-0.02, Math.PI / 2, 0.026)[0]; b.add(deep, place(box(0.018, 0.215, 0.07, 0.005), x, -0.012, 0, 0, 0, -0.04)); b.add(steel, place(box(0.02, 0.06, 0.06, 0.004), x + 0.004, 0.066, 0, 0, 0, -0.04)); b.add(yellow, place(box(0.02, 0.05, 0.036, 0.004), x + 0.003, 0.004, 0.02, 0.1, 0, -0.04), place(box(0.021, 0.075, 0.018, 0.004), x + 0.002, -0.05, 0.004, -0.2, 0, -0.04), place(box(0.021, 0.016, 0.056, 0.003), x + 0.001, -0.095, 0, 0, 0, -0.04));
  }
}
function hips(b: Batch): void {
  b.add(camo, PELVIS.tube(-0.16, 0.1, 9, 36, 0.011)); b.add(black, PELVIS.ring(0.022, 0.066, 0.0165, 40, 0.003)); b.add({ ...camo, tile: 'plain', hex: 0x9a96ac }, ...[-1.3, -0.62, 0.62, 1.3, 2.4, -2.4].map((a) => PELVIS.plate(0.014, 0.074, a - 0.045, a + 0.045, 0.0205, { n: 2, m: 1, soft: 0.002 })));
  const z = PELVIS.point(0.044, 0, 0.018)[2]; b.add(steel, place(pin(0.028, 0.009, 0.026, 28), 0, 0.044, z, Math.PI / 2)); b.add(deep, place(pin(0.02, 0.004, 0.019, 24), 0, 0.044, z + 0.005, Math.PI / 2)); b.add(steel, place(ball(0.012, 1, 1, 0.4), 0, 0.044, z + 0.007));
  const seam: Coat = { hex: 0x6f6c80, rough: 0.92 }; b.add(seam, PELVIS.plate(-0.13, 0.02, -0.014, 0.014, 0.0125, { n: 5, m: 1, soft: 0.0005 }), ...pair((s) => [PELVIS.plate((k) => -0.012 - 0.03 * (s > 0 ? k : 1 - k), (k) => -0.007 - 0.03 * (s > 0 ? k : 1 - k), ...flank(s, 0.6, 1.25), 0.0125, { n: 1, m: 6, soft: 0.0005 })]));
}
const CUFF = new Form([[0.0, 0.056, 0.06, 0.06, 3], [-0.1, 0.057, 0.06, 0.06, 3.2], [-0.25, 0.045, 0.048, 0.047, 3]]);
function arm(s: number, top: Batch, low: Batch, hand: Batch): void {
  top.add(camo, UPPER.tube(-0.29, 0.02, 9, 26, 0.008), ball(0.057).translate(0, -0.29, 0), ...[-0.2, -0.232, -0.264].map((y) => UPPER.ring(y, y + 0.026, 0.0115, 26, 0.006))); low.add(camo, FORE.tube(-0.27, 0.02, 8, 24, 0.006));
  if (s > 0) { // everything he needs is on the left
    low.add(steel, CUFF.plate((k) => -0.245 + 0.01 * Math.abs(k * 2 - 1), (k) => -0.012 - 0.02 * Math.abs(k * 2 - 1), 0.02, TAU + 0.02, 0.005, { n: 9, m: 36, soft: 0.005 }), CUFF.plate(-0.22, -0.03, 0.7, 2.3, 0.012, { n: 7, m: 9, soft: 0.005 })); low.add(deep, CUFF.plate(-0.2, -0.045, -0.5, 0.45, 0.014, { n: 6, m: 6, soft: 0.004 })); low.add({ hex: 0x6fc7ff, glow: 0.9 }, CUFF.plate(-0.178, -0.075, -0.36, 0.28, 0.0155, { n: 4, m: 5, soft: 0.001 }));
    low.add(yellow, ...[-0.075, -0.105, -0.16].map((y) => CUFF.plate(y, y + 0.014, 0.55, 1.0, 0.0145, { n: 1, m: 4, soft: 0.001 })));
  } else low.add(camo, ...[-0.245, -0.03].map((y) => FORE.ring(y, y + 0.03, 0.0095, 24, 0.006)));
  hand.add(leather, FORE.tube(-0.285, -0.2, 4, 24, 0.0075).translate(0, RIG.arm[1], 0), FORE.ring(-0.262, -0.215, 0.012, 24, 0.005).translate(0, RIG.arm[1], 0), place(box(0.034, 0.088, 0.08, 0.014), 0, -0.05, 0.002), ...[0, 1, 2, 3].flatMap((i) => { const z = 0.031 - i * 0.02, l = [0.036, 0.04, 0.037, 0.03][i]; return [place(pill(0.011, l), -s * 0.004, -0.108, z, 0, 0, -s * 0.18), place(pill(0.01, l * 0.7), -s * 0.018, -0.108 - l * 0.9, z, 0, 0, -s * 0.75)]; }), place(pill(0.012, 0.036), -s * 0.012, -0.062, 0.05, -0.55, 0, -s * 0.25));
}
const GREAVE = new Form([[0.09, 0.066, 0.07, 0.05, 3], [0.03, 0.07, 0.078, 0.066, 3], [-0.06, 0.066, 0.072, 0.078, 2.8], [-0.12, 0.066, 0.07, 0.08, 2.7], [-0.26, 0.058, 0.062, 0.07, 2.7], [-0.4, 0.053, 0.06, 0.06, 2.7]]);
function leg(s: number, top: Batch, low: Batch, foot: Batch): void {
  top.add(camo, THIGH.tube(-0.46, 0.05, 12, 30, 0.014)); top.add(black, THIGH.ring(-0.425, -0.4, 0.019, 28, 0.004));
  if (s < 0) { // the holster, on two straps
    top.add(black, THIGH.ring(-0.262, -0.222, 0.0195, 30, 0.004)); top.add(deep, THIGH.plate((k) => -0.29 + 0.03 * Math.abs(k * 2 - 1), (k) => -0.05 - 0.05 * Math.abs(k * 2 - 1), (k) => -2.0 - 0.1 * k, (k) => -0.95 + 0.35 * k, 0.031, { n: 9, m: 11, soft: 0.008 })); const [x, , z] = THIGH.point(-0.16, -1.5, 0.046); top.add(steel, place(box(0.034, 0.14, 0.062, 0.012), x, -0.17, z, 0.06)); top.add(BLACK, place(box(0.03, 0.06, 0.04, 0.01), x, -0.082, z - 0.014, 0.3)); top.add(STEEL, place(box(0.036, 0.014, 0.03, 0.003), x, -0.13, z + 0.008));
  } else top.add(camo, THIGH.plate(-0.31, -0.15, 1.05, 2.05, 0.024, { n: 6, m: 8, soft: 0.006 }), THIGH.plate(-0.19, -0.14, 1.02, 2.08, 0.028, { n: 3, m: 8, soft: 0.004 }));
  low.add(camo, SHIN.tube(-0.44, 0.03, 10, 28, 0.004)); low.add(black, ...[-0.035, 0.012].map((y) => SHIN.ring(y - 0.03, y, 0.013, 28, 0.004)));
  // The knee: a plate with a raised middle that has corners.
  low.add(canvas, GREAVE.plate((k) => -0.066 + 0.035 * Math.abs(k * 2 - 1) ** 2, (k) => 0.084 - 0.012 * Math.abs(k * 2 - 1), -1.25, 1.25, 0.014, { n: 8, m: 16, soft: 0.006 })); low.add(steel, GREAVE.plate((k) => -0.055 + 0.03 * Math.abs(k * 2 - 1) ** 2, 0.07, (k) => -0.7 - 0.25 * k, (k) => 0.7 + 0.25 * k, 0.021, { n: 7, m: 10, soft: 0.006 }), GREAVE.plate(-0.03, 0.048, (k) => -0.36 - 0.1 * k, (k) => 0.36 + 0.1 * k, 0.031, { n: 5, m: 4, soft: 0.01 }));
  // A tall shell around the shin.
  low.add(deep, GREAVE.plate(-0.395, (k) => -0.088 + 0.018 * Math.abs(k * 2 - 1), -1.75, 1.75, 0.009, { n: 12, m: 24, soft: 0.006 }), GREAVE.plate(-0.37, -0.1, Math.PI - 1.25, Math.PI + 1.25, 0.006, { n: 8, m: 14, soft: 0.005 })); low.add(leather, GREAVE.plate(-0.375, -0.115, (k) => -0.5 - 0.35 * k, (k) => 0.5 + 0.35 * k, 0.013, { n: 9, m: 10, soft: 0.004 }));
  low.add(BLACK, ...[-0.15, -0.166, -0.315, -0.331].map((y) => GREAVE.plate(y, y + 0.005, ...flank(s, 0.1, 0.45), 0.0138, { n: 1, m: 3, soft: 0.0005 })));
  const lay = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2).translate(0, -0.018, 0);
  foot.add(leather, place(ball(0.053, 1, 0.74, 0.95), 0, -0.026, 0.142), lay(FOOT.tube(-0.099, 0.184, 14, 24, 0.002)), SHIN.tube(-0.44, -0.37, 4, 28, 0.007).translate(0, RIG.leg[1], 0), lay(FOOT.plate(0.115, 0.172, Math.PI - 1.7, Math.PI + 1.7, 0.006, { n: 5, m: 12, soft: 0.004 }))); foot.add(BLACK, place(box(0.116, 0.024, 0.302, 0.01), 0, -0.058, 0.042), ...[0.03, 0.055, 0.08].map((z) => lay(FOOT.plate(z, z + 0.006, Math.PI - 0.6, Math.PI + 0.6, 0.0055, { n: 1, m: 4, soft: 0.001 }))), ...[-1, 1].flatMap((q) => [-0.08, -0.05, 0.03, 0.06, 0.09, 0.12].map((z) => place(box(0.012, 0.012, 0.016, 0.002), q * 0.055, -0.064, z))));
}

export const scout: Suit = {
  visor: [0.12, 0.12, 0.11], cloth: camo, neck: canvas, glove: leather, knuckles: leather, helmet, chest, pad, hips, arm, leg,
  palette: { suit: { hex: 0xa9a5ba, rough: 0.92, patch: [0x7c788d, 0x575369] }, trim: { hex: 0x292c2e, rough: 0.6 }, steel: { hex: 0x676c6f, rough: 0.45 }, dark: { hex: 0x35383a, rough: 0.55 }, glove: { hex: 0x35383a, rough: 0.7 }, cuffs: { hex: 0x54575a, rough: 0.7 } },
};
