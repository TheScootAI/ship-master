import * as T from 'three/webgpu';
import { BLACK, FACE, FOOT, FORE, Form, PELVIS, RIG, SHELL, SHIN, SHOULDER, STEEL, TAU, THIGH, TORSO, UPPER, ball, box, button, flank, pair, pill, pin, place, shoe, type Edge, type Suit } from './forms';
import type { Batch, Coat } from './paint';

// The RS-89 Shadow Paragon, which UncleBob wears. After the pictures on the Helldivers Wiki: hardly any steel, but a worn
// dark suit, a vest full of pouches with bright buckles, dark camouflage in patches, goggles over a mask, and tall boots.
const cloth: Coat = { hex: 0x42413c, rough: 0.92, metal: 0, scale: 0.3, worn: 0 }, vest: Coat = { hex: 0x2f3231, rough: 0.82, metal: 0, scale: 0.3, worn: 0 }, pouch: Coat = { hex: 0x3f4240, rough: 0.8, metal: 0, scale: 0.3, worn: 0 }, bind: Coat = { hex: 0x1d1f1f, rough: 0.7, metal: 0, scale: 0.3, worn: 0 };
const hide: Coat = { hex: 0x2b2e30, rough: 0.62, metal: 0, scale: 0.3, worn: 0 }, camo: Coat = { hex: 0x505557, rough: 0.9, metal: 0, tile: 'snow', scale: 0.26, worn: 0 }, leather: Coat = { hex: 0x33373a, rough: 0.34, metal: 0.1, scale: 0.3, worn: 0 }, boot: Coat = { hex: 0x1a1c1d, rough: 0.26, metal: 0.1, scale: 0.3, worn: 0 }, mask: Coat = { hex: 0x363b3e, rough: 0.42, metal: 0.25, scale: 0.35, worn: 0.15 }, steel: Coat = { hex: 0x6b7072, rough: 0.4, metal: 0.4, scale: 0.35, worn: 0.2 }, silver: Coat = { hex: 0xb9bfc1, rough: 0.3, metal: 0.8, worn: 0 };

/** A clip of bright steel on a strap, where `at` puts it. */
const clip = (b: Batch, at: (g: T.BufferGeometry) => T.BufferGeometry, size = 1): void => { const q = (w: number, h: number, d: number, x: number, y: number, z: number) => at(box(w * size, h * size, d * size, 0.002).translate(x * size, y * size, z * size)); b.add(silver, q(0.024, 0.026, 0.009, -0.009, 0, 0), q(0.022, 0.006, 0.008, 0.013, 0.01, 0), q(0.022, 0.006, 0.008, 0.013, -0.01, 0), q(0.006, 0.026, 0.008, 0.023, 0, 0)); b.add(BLACK, q(0.01, 0.01, 0.003, -0.008, 0, 0.0045)); };

function helmet(b: Batch, glass: Batch): void {
  const far = (k: number) => Math.abs(k * 2 - 1), mix = (u: number, at: readonly (readonly [number, number])[]) => { let i = 1; while (i < at.length - 1 && u > at[i][0]) i++; const [a, p] = at[i - 1], [c, q] = at[i]; return p + (q - p) * Math.max(0, Math.min(1, (u - a) / (c - a))); };
  // Leather at the back and the sides with stitches along it, camouflage over the crown, and a rail down the middle.
  b.add(leather, SHELL.tube(0.2, 0.305, 16, 56, 0.003), SHELL.plate(0.046, 0.21, 1.42, TAU - 1.42, 0.003, { n: 9, m: 44, soft: 0.0005, under: -0.012 })); b.add(camo, SHELL.plate((k) => 0.205 + 0.028 * Math.max(0, far(k) - 0.5), 0.3036, (k) => -1.2 - 0.3 * k, (k) => 1.2 + 0.3 * k, 0.0085, { n: 12, m: 34, soft: 0.004 }));
  b.add(steel, ...pair((s) => Array.from({ length: 9 }, (_, i) => button(SHELL, 0.212 + i * 0.0085, s * (1.27 + i * 0.034), 0.004, 0.0021, 0.003))));
  b.add(mask, SHELL.plate(0.2, 0.3042, -0.25, 0.25, 0.0125, { n: 12, m: 6, soft: 0.004 }), SHELL.plate((k) => 0.189 - 0.004 * far(k), (k) => 0.216 - 0.012 * far(k) ** 2, -1.4, 1.4, 0.021, { n: 3, m: 40, soft: 0.006, under: -0.02 })); b.add(BLACK, SHELL.plate(0.222, 0.3044, -0.16, 0.16, 0.0145, { n: 10, m: 4, soft: 0.002 }));
  b.add(steel, SHELL.plate(0.199, 0.226, (k) => -0.27 + 0.03 * k, (k) => 0.27 - 0.03 * k, 0.027, { n: 3, m: 6, soft: 0.005, under: -0.01 })); b.add(BLACK, ...pair((s) => [button(SHELL, 0.213, s * 0.18, 0.0275, 0.003, 0.003)]));
  { const stud = (r: number, long: number, lift: number) => { const [x, , z] = SHELL.point(0.134, Math.PI, lift); return place(pin(r, long, r * 0.85, 18), x, 0.134, z, Math.PI / 2, Math.PI); }; b.add(mask, stud(0.034, 0.014, 0.006)); b.add(STEEL, stud(0.022, 0.006, 0.013)); b.add(BLACK, stud(0.011, 0.004, 0.016)); } // the port
  // Goggles: a frame that goes up over the nose, on a strap around the head.
  const low = (k: number) => mix(far(k), [[0, 0.158], [0.1, 0.154], [0.26, 0.134], [0.4, 0.128], [0.8, 0.13], [1, 0.146]]);
  b.add(BLACK, FACE.tube(0, 0.2, 9, 40, 0.006)); b.add(steel, FACE.plate((k) => low(k) - 0.009, 0.196, -1.1, 1.1, 0.0155, { n: 6, m: 40, soft: 0.004 })); glass.add({ hex: 0xffffff }, FACE.plate(low, 0.193, -0.99, 0.99, 0.0185, { n: 6, m: 40, soft: 0.003 }));
  b.add(mask, ...pair((s) => [FACE.plate(0.136, 0.184, ...flank(s, 1.08, 1.4), 0.021, { n: 4, m: 4, soft: 0.004 }), SHELL.plate(0.124, 0.19, ...flank(s, 1.86, 2.06), 0.0115, { n: 4, m: 3, soft: 0.005 })])); b.add(bind, ...pair((s) => [SHELL.plate(0.137, 0.178, ...flank(s, 1.3, 1.95), 0.0085, { n: 3, m: 8, soft: 0.003 })]));
  b.add(leather, ...pair((s) => [SHELL.plate((k) => 0.052 + 0.02 * (s > 0 ? k : 1 - k), 0.122, ...flank(s, 1.5, 2.15), 0.0075, { n: 5, m: 8, soft: 0.004 })])); b.add(BLACK, ...pair((s) => [SHELL.plate(0.078, 0.106, ...flank(s, (k) => 1.68 + 0.06 * k, (k) => 1.84 - 0.06 * k), 0.009, { n: 3, m: 3, soft: 0.002 })]));
  // The mask: one piece up to the goggles, square at the chin, with a grille on each side.
  b.add(mask, FACE.plate((k) => 0.008 + 0.02 * far(k) ** 2, (k) => low(k) - 0.01, -1.38, 1.38, 0.018, { n: 10, m: 44, soft: 0.004 }), FACE.plate(-0.002, (k) => 0.146 - 0.03 * far(k) ** 1.6, (k) => -0.38 + 0.08 * k, (k) => 0.38 - 0.08 * k, 0.029, { n: 10, m: 10, soft: 0.008 }));
  b.add(BLACK, FACE.plate(0.012, 0.05, -0.03, 0.03, 0.0297, { n: 3, m: 1, soft: 0.0005 }), ...pair((s) => [FACE.plate((k) => 0.022 + 0.004 * (s > 0 ? k : 1 - k), (k) => 0.074 + 0.012 * (s > 0 ? k : 1 - k), ...flank(s, 0.46, 0.76), 0.0235, { n: 4, m: 5, soft: 0.002 }), FACE.plate(0.06, 0.082, ...flank(s, 1.18, 1.3), 0.0195, { n: 2, m: 1, soft: 0.002 })]));
  b.add(steel, ...pair((s) => [...[0, 1, 2].map((i) => FACE.plate(0.034 + i * 0.013, 0.0385 + i * 0.0135, ...flank(s, 0.48, 0.74), 0.026, { n: 1, m: 4, soft: 0.001 })), FACE.plate(0.018, 0.024, ...flank(s, 0.44, 0.78), 0.0262, { n: 1, m: 4, soft: 0.001 }), FACE.plate((k) => 0.073 + 0.012 * (s > 0 ? k : 1 - k), (k) => 0.079 + 0.012 * (s > 0 ? k : 1 - k), ...flank(s, 0.44, 0.78), 0.0262, { n: 1, m: 4, soft: 0.001 }), FACE.plate(0.018, 0.088, ...flank(s, 0.76, 0.8), 0.0262, { n: 3, m: 1, soft: 0.001 })]));
}
/** A pouch with a flap and a stud, on the chest. */
function pocket(b: Batch, y: number, a: number, w: number, h: number): void {
  const [x, , z] = TORSO.point(y, a, 0.04), at = (g: T.BufferGeometry, dx: number, dy: number, dz: number) => place(g.translate(dx, dy, dz), x, y, z, 0, a * 0.95);
  b.add(pouch, at(box(w, h, 0.034, 0.009), 0, 0, 0), at(box(w + 0.004, h * 0.42, 0.038, 0.008), 0, h * 0.31, 0.001)); b.add(bind, at(box(0.014, h * 0.5, 0.004, 0.001), 0, h * 0.16, 0.021)); b.add(silver, at(ball(0.0048, 1, 1, 0.6), 0, -h * 0.04, 0.0235));
}
function chest(b: Batch, pack: boolean): void {
  const side = (k: number) => 0.24 + 0.1 * k ** 2;
  b.add(vest, ...pair((s) => [TORSO.plate(0.105, 0.42, ...flank(s, side, (k) => 1.55 - 0.5 * k ** 3), 0.02, { n: 13, m: 12, soft: 0.005 })]), TORSO.plate(0.105, 0.42, Math.PI - 1.4, Math.PI + 1.4, 0.02, { n: 9, m: 18, soft: 0.005 }));
  b.add(bind, ...pair((s) => [TORSO.plate(0.1, 0.42, ...flank(s, (k) => side(k) - 0.035, (k) => side(k) + 0.025), 0.0245, { n: 13, m: 1, soft: 0.002 }), TORSO.plate(0.1, 0.114, ...flank(s, 0.22, 1.7), 0.0245, { n: 1, m: 12, soft: 0.002 })]));
  // Four straps hold it together in front.
  for (const y of [0.135, 0.205, 0.275, 0.342]) { const [x, , z] = TORSO.point(y, 0.03, 0.021); b.add(bind, TORSO.plate(y - 0.009, y + 0.009, -0.24, 0.24, 0.0135, { n: 1, m: 6, soft: 0.002 })); clip(b, (g) => place(g, x, y, z)); }
  for (const s of [-1, 1]) { pocket(b, 0.292, s * 0.6, 0.066, 0.088); pocket(b, 0.172, s * 0.46, 0.056, 0.088); pocket(b, 0.172, s * 0.92, 0.056, 0.088); pocket(b, 0.165, s * 1.4, 0.05, 0.07); }
  if (pack) { b.add(vest, place(box(0.25, 0.25, 0.08, 0.024), 0, 0.26, -0.188)); b.add(pouch, place(box(0.17, 0.11, 0.036, 0.012), 0, 0.22, -0.232)); b.add(bind, ...[-0.06, 0.06].map((x) => place(box(0.018, 0.252, 0.086, 0.003), x, 0.26, -0.189))); }
  // The big clips on the shoulder straps, over the cape, and the ring each one ends in.
  for (const s of [-1, 1]) {
    const [x, y, z] = TORSO.point(0.408, s * 0.68, 0.06), at = (g: T.BufferGeometry, dx: number, dy: number, dz: number) => place(g.translate(dx, dy, dz), x, y, z, -0.62, s * 0.42);
    b.add(steel, at(box(0.054, 0.088, 0.024, 0.007), 0, 0.004, 0)); b.add(bind, at(box(0.034, 0.064, 0.006, 0.003), 0, 0.006, 0.0115)); b.add(silver, at(box(0.05, 0.007, 0.01, 0.003), 0, -0.052, 0.004), ...[-1, 1].map((q) => at(box(0.007, 0.026, 0.01, 0.003), q * 0.022, -0.042, 0.004))); b.add(bind, TORSO.plate(0.335, 0.376, ...flank(s, 0.52, 0.68), 0.03, { n: 3, m: 2, soft: 0.003 }));
  }
}
/** Only cloth: camouflage with a dark edge. */
function pad(b: Batch, s: number): void {
  const out = (l: number, r: number): [Edge, Edge] => flank(s, Math.PI / 2 + l, Math.PI / 2 + r);
  b.add(bind, SHOULDER.plate((k) => -0.098 + 0.03 * Math.abs(k * 2 - 1), 0.0925, ...out(-1.85, 1.85), -0.004, { n: 11, m: 20, soft: 0.005 })); b.add(camo, SHOULDER.plate((k) => -0.086 + 0.03 * Math.abs(k * 2 - 1), 0.094, ...out(-1.6, 1.6), 0.001, { n: 11, m: 18, soft: 0.004 }));
}
function hips(b: Batch): void {
  const seam: Coat = { hex: 0x24241f, rough: 0.95 };
  b.add(cloth, PELVIS.tube(-0.16, 0.1, 9, 36, 0.01)); b.add(bind, PELVIS.ring(0.022, 0.06, 0.0155, 40, 0.003), ...[-1.15, -0.55, 1.5, 2.5, -2.5].map((a) => PELVIS.plate(0.016, 0.066, a - 0.045, a + 0.045, 0.019, { n: 2, m: 1, soft: 0.002 })));
  b.add(seam, PELVIS.plate(-0.13, 0.02, -0.01, 0.01, 0.0112, { n: 5, m: 1, soft: 0.0005 }), ...pair((s) => [PELVIS.plate(-0.13, 0.02, ...flank(s, (k) => 0.98 - 0.4 * k, (k) => 1.0 - 0.4 * k), 0.0112, { n: 6, m: 1, soft: 0.0005 })]));
  const z = PELVIS.point(0.041, 0, 0.018)[2]; b.add(steel, place(pin(0.034, 0.008, 0.032, 28), 0, 0.041, z, Math.PI / 2)); b.add(bind, place(pin(0.028, 0.004, 0.027, 26), 0, 0.041, z + 0.004, Math.PI / 2)); b.add(silver, place(ball(0.021, 1, 0.92, 0.5), 0, 0.046, z + 0.006), place(box(0.021, 0.015, 0.012, 0.003), 0, 0.026, z + 0.007)); b.add(BLACK, ...[-1, 1].map((q) => place(ball(0.0058, 1, 1, 0.6), q * 0.0082, 0.044, z + 0.0155)), place(ball(0.0028, 1, 1.4, 0.6), 0, 0.034, z + 0.0155));
  { const [x, , q] = PELVIS.point(0.01, 0.82, 0.032); b.add(pouch, place(box(0.074, 0.1, 0.044, 0.01), x, 0.002, q, 0, 0.82), place(box(0.078, 0.04, 0.048, 0.008), x, 0.036, q, 0, 0.82)); b.add(silver, place(ball(0.005).translate(0, 0, 0.025), x, 0.026, q, 0, 0.82)); }
}
function arm(s: number, top: Batch, low: Batch, hand: Batch): void {
  const out = (l: number, r: number): [Edge, Edge] => flank(s, Math.PI / 2 + l, Math.PI / 2 + r);
  // A pouch on a strap around each arm, and two dark bands under it.
  top.add(cloth, UPPER.tube(-0.29, 0.02, 9, 26, 0.007), ball(0.056).translate(0, -0.29, 0)); top.add(camo, UPPER.plate(-0.165, -0.06, ...out(-1.7, 1.7), 0.01, { n: 5, m: 14, soft: 0.004 })); top.add(bind, UPPER.ring(-0.142, -0.12, 0.0145, 26, 0.003), UPPER.ring(-0.2, -0.178, 0.011, 26, 0.003), UPPER.ring(-0.246, -0.224, 0.011, 26, 0.003));
  { const [x, , z] = UPPER.point(-0.13, s * Math.PI / 2, 0.03); top.add(pouch, place(box(0.038, 0.078, 0.066, 0.01), x, -0.13, z), place(box(0.042, 0.03, 0.07, 0.008), x, -0.104, z)); const [u, , v] = UPPER.point(-0.131, s * 0.45, 0.019); clip(top, (g) => place(g, u, -0.131, v, 0, s * 0.45), 0.85); }
  low.add(cloth, FORE.tube(-0.27, 0.02, 9, 26, 0.0065), ...[-0.03, -0.075].map((y) => FORE.ring(y, y + 0.03, 0.0095, 26, 0.007))); low.add(vest, ...[0, 1, 2].map((i) => FORE.ring(-0.262 + i * 0.015, -0.249 + i * 0.015, 0.0125, 26, 0.004)));
  if (s > 0) { // the screen, with a scrap of camouflage beside it
    low.add(bind, FORE.ring(-0.2, -0.175, 0.012, 26, 0.003), FORE.ring(-0.105, -0.08, 0.012, 26, 0.003), FORE.plate(-0.21, -0.068, -0.62, 0.55, 0.021, { n: 6, m: 7, soft: 0.006 })); low.add({ hex: 0x1f7fe0, glow: 1.1 }, FORE.plate(-0.188, -0.09, -0.42, 0.34, 0.0225, { n: 4, m: 5, soft: 0.001 })); low.add(camo, FORE.plate(-0.2, -0.075, 0.75, 1.9, 0.015, { n: 6, m: 7, soft: 0.004 }));
  }
  hand.add(hide, FORE.tube(-0.285, -0.245, 3, 24, 0.0075).translate(0, RIG.arm[1], 0), place(box(0.034, 0.088, 0.08, 0.014), 0, -0.05, 0.002), ...[0, 1, 2, 3].flatMap((i) => { const z = 0.031 - i * 0.02, l = [0.036, 0.04, 0.037, 0.03][i]; return [place(pill(0.011, l), -s * 0.004, -0.108, z, 0, 0, -s * 0.18), place(pill(0.01, l * 0.7), -s * 0.018, -0.108 - l * 0.9, z, 0, 0, -s * 0.75)]; }), place(pill(0.012, 0.036), -s * 0.012, -0.062, 0.05, -0.55, 0, -s * 0.25)); hand.add(bind, place(box(0.01, 0.05, 0.056, 0.005), s * 0.0175, -0.045, 0.002));
}
const KNEE = new Form([[0.1, 0.06, 0.066, 0.05, 2.7], [0.03, 0.068, 0.078, 0.066, 2.8], [-0.06, 0.066, 0.074, 0.076, 2.6], [-0.12, 0.066, 0.068, 0.08, 2.5]]);
function leg(s: number, top: Batch, low: Batch, foot: Batch): void {
  top.add(cloth, THIGH.tube(-0.46, 0.05, 12, 30, 0.012), THIGH.ring(-0.405, -0.375, 0.0165, 30, 0.007)); top.add(bind, THIGH.tube(-0.46, -0.412, 3, 28, 0.0155));
  if (s < 0) { // a flat pocket of camouflage on the right, on a strap
    top.add(bind, THIGH.ring(-0.19, -0.165, 0.0165, 30, 0.003), THIGH.plate((k) => -0.325 + 0.035 * Math.abs(k * 2 - 1) ** 2, -0.045, (k) => -2.25 + 0.1 * k, -0.68, 0.021, { n: 10, m: 13, soft: 0.005 })); top.add(camo, THIGH.plate((k) => -0.312 + 0.035 * Math.abs(k * 2 - 1) ** 2, -0.058, (k) => -2.12 + 0.1 * k, -0.8, 0.0245, { n: 9, m: 11, soft: 0.004 })); const [x, , z] = THIGH.point(-0.177, -0.38, 0.021); clip(top, (g) => place(g, x, -0.177, z, 0, -0.38));
  }
  // Loose down to the boots, and a cap with two slots on each knee.
  low.add(cloth, SHIN.tube(-0.26, 0.03, 9, 30, 0.012), SHIN.ring(-0.268, -0.215, 0.021, 30, 0.012), SHIN.ring(-0.2, -0.155, 0.016, 30, 0.012)); low.add(bind, KNEE.plate(-0.08, 0.09, -1.75, 1.75, 0.006, { n: 9, m: 20, soft: 0.005 }), ...[-0.062, 0.02].map((y) => SHIN.ring(y - 0.02, y, 0.018, 28, 0.003)));
  low.add(steel, KNEE.plate((k) => -0.066 + 0.02 * Math.abs(k * 2 - 1) ** 2.5, (k) => 0.076 - 0.022 * Math.abs(k * 2 - 1) ** 2.5, (k) => -0.68 - 0.14 * k, (k) => 0.68 + 0.14 * k, 0.018, { n: 9, m: 12, soft: 0.009, puff: 0.006 })); low.add(BLACK, ...[0.028, -0.004].map((y) => KNEE.plate(y, y + 0.013, -0.36, 0.36, 0.0245, { n: 1, m: 6, soft: 0.003 })));
  low.add(boot, SHIN.tube(-0.44, -0.24, 6, 30, 0.01), SHIN.ring(-0.29, -0.275, 0.0145, 30, 0.005)); low.add(bind, SHIN.plate(-0.44, -0.283, (k) => -0.62 + 0.1 * k, (k) => 0.62 - 0.1 * k, 0.0135, { n: 7, m: 8, soft: 0.004 })); low.add(camo, SHIN.plate(-0.44, -0.294, (k) => -0.5 + 0.1 * k, (k) => 0.5 - 0.1 * k, 0.016, { n: 7, m: 7, soft: 0.003 }));
  const lay = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2).translate(0, -0.018, 0);
  foot.add(boot, place(ball(0.053, 1, 0.74, 0.95), 0, -0.026, 0.142), ...shoe(0.002).map(lay), SHIN.tube(-0.44, -0.37, 4, 28, 0.009).translate(0, RIG.leg[1], 0)); foot.add(bind, lay(FOOT.plate(0.02, 0.125, Math.PI - 0.72, Math.PI + 0.72, 0.0055, { n: 6, m: 7, soft: 0.003 }))); foot.add(camo, lay(FOOT.plate(0.02, 0.114, Math.PI - 0.56, Math.PI + 0.56, 0.008, { n: 6, m: 6, soft: 0.003 })));
  foot.add(BLACK, place(box(0.116, 0.024, 0.302, 0.01), 0, -0.058, 0.042), ...[-1, 1].flatMap((q) => [-0.08, -0.05, 0.03, 0.06, 0.09, 0.12].map((z) => place(box(0.012, 0.012, 0.016, 0.002), q * 0.055, -0.064, z))));
}

export const shadow: Suit = {
  visor: [0.16, 0.2, 0.24], cloth, neck: vest, glove: hide, knuckles: bind, helmet, chest, pad, hips, arm, leg,
  palette: { suit: { hex: 0x403f3a, rough: 0.92 }, trim: { hex: 0x1d1f1f, rough: 0.7 }, steel: { hex: 0x6b7072, rough: 0.45 }, dark: { hex: 0x1a1c1d, rough: 0.35 }, glove: { hex: 0x2b2e30, rough: 0.6 }, cuffs: { hex: 0x2f3231, rough: 0.8 } },
};
