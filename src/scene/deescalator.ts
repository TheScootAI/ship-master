import * as T from 'three/webgpu';
import type { Point } from '../game/parts';
import { drum } from './emplacement';
import { bare } from './fillings';
import { block, plate } from './gear';
import { Batch, type Coat } from './paint';

// The GL-52 De-Escalator, shaped after its render on the Helldivers Wiki: drawn as it is there, from its right side, in dots of that picture, and then
// stood on its stock with the muzzle up. And its grenades, which are as long as the chambers in its cylinder.

const S = 0.00066, BUTT = 30, AXIS = 395;
/** How high it is when it stands. */
export const TALL = (1316 - BUTT) * S;
const NAVY: Coat = { hex: 0x3b3d52, rough: 0.5, metal: 0.25, worn: 0.5 }, GREY: Coat = { hex: 0x6b675e, rough: 0.55, metal: 0.45, worn: 0.8 }, BLACK: Coat = { hex: 0x1a1a1b, rough: 0.8, metal: 0.1, worn: 0.2 }, STEEL: Coat = { hex: 0x9c9a95, rough: 0.28, metal: 0.85, worn: 0.3 }, WHITE: Coat = { hex: 0xd6d3cb, rough: 0.55, metal: 0.05, worn: 0.3 };
const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y: AXIS - y }));
const box = (x1: number, y1: number, x2: number, y2: number, deep: number, z = 0, bevel = 3) => block((x1 + x2) / 2, AXIS - (y1 + y2) / 2, z, Math.abs(x2 - x1), Math.abs(y2 - y1), deep, bevel);
/** Round, along the barrel, around a line of the picture. */
const along = (y: number, ...steps: [number, number][]) => drum(steps.map(([x, r]) => [r, -x] as [number, number]).reverse(), 30).rotateZ(Math.PI / 2).translate(0, AXIS - y, 0);

export function deescalator(): T.BufferGeometry {
  const b = new Batch();
  // The stock: a beam with a stripe, a strut under it, and the rubber that it stands on now.
  b.add(NAVY, box(76, 366, 379, 474, 62)); b.add(WHITE, plate(P([155, 422], [320, 422], [313, 443], [155, 443]), 65, 0, 0.5), plate(P([328, 422], [333, 422], [326, 443], [321, 443]), 65, 0, 0.5), plate(P([341, 422], [379, 422], [379, 443], [334, 443]), 65, 0, 0.5));
  b.add(BLACK, box(30, 356, 78, 618, 74, 0, 8), box(110, 457, 182, 466, 64, 0, 1), box(300, 388, 354, 410, 64, 0, 2));
  b.add(GREY, plate(P([78, 474], [378, 474], [378, 494], [335, 496], [190, 606], [78, 606]), 34, 0, 4, [P([112, 484], [290, 484], [183, 570], [108, 490]), P([96, 510], [165, 588], [96, 588])]));
  b.add(STEEL, along(390, [376, 0], [376, 22], [414, 22], [414, 0])); b.add(GREY, box(412, 362, 466, 474, 58, 0, 5));
  // The frame with the grip, and a rail that goes over the cylinder all the way to the front.
  b.add(NAVY, plate(P([412, 440], [470, 380], [590, 380], [590, 332], [638, 332], [638, 545], [616, 545], [610, 478], [412, 478]), 66, 0, 5)); b.add(GREY, plate(P([464, 354], [585, 346], [585, 418], [492, 418], [464, 400]), 74, 0, 6));
  b.add(GREY, plate(P([414, 480], [618, 480], [622, 560], [600, 585], [500, 585], [437, 708], [428, 724], [342, 680], [350, 660], [368, 660], [440, 540], [414, 505]), 46, 0, 8, [P([506, 516], [602, 516], [606, 550], [590, 568], [520, 568], [504, 548])])); b.add(BLACK, plate(P([545, 516], [556, 516], [552, 540], [560, 566], [550, 560], [544, 540]), 12, 0, 2));
  b.add(NAVY, plate(P([582, 290], [600, 278], [1135, 276], [1160, 300], [1160, 334], [582, 332]), 44, 0, 4, [P([776, 292], [936, 292], [936, 306], [776, 306]), P([994, 292], [1082, 292], [1082, 306], [994, 306])])); b.add(BLACK, box(762, 314, 944, 322, 46, 0, 1), box(990, 314, 1086, 322, 46, 0, 1));
  b.add(GREY, box(748, 256, 1042, 276, 34, 0, 2), ...Array.from({ length: 9 }, (_, i) => box(898 + i * 15, 252, 906 + i * 15, 262, 38, 0, 1)), plate(P([800, 166], [840, 166], [892, 240], [892, 274], [786, 274], [786, 236], [804, 230]), 44, 0, 4)); b.add(BLACK, plate(P([812, 180], [834, 180], [866, 228], [812, 228]), 46, 0, 1));
  b.add(NAVY, plate(P([626, 545], [650, 545], [650, 576], [780, 576], [800, 572], [866, 572], [866, 606], [800, 600], [780, 616], [640, 616], [626, 604]), 52, 0, 4)); b.add(STEEL, along(590, [858, 0], [858, 18], [896, 18], [896, 0]));
  // The cylinder: six chambers, copper at the back, a wide and a narrow stripe, and windows that show what is in them.
  b.add(NAVY, along(454, [650, 0], [650, 62], [846, 62], [846, 0]), along(454, [846, 0], [846, 104], [858, 110], [886, 110], [888, 0]), box(884, 330, 956, 474, 82, 0, 6));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.52, turn = (g: T.BufferGeometry) => g.translate(0, 66, 0).rotateX(a).translate(0, AXIS - 454, 0), tube = (c: Coat, r: number, x1: number, x2: number) => b.add(c, turn(bare(new T.CylinderGeometry(r, r, x2 - x1, 20).rotateZ(Math.PI / 2).translate((x1 + x2) / 2, 0, 0))));
    tube(NAVY, 42, 648, 846); tube({ hex: 0xc8693a, rough: 0.3, metal: 0.9, worn: 0.2 }, 34, 638, 648); tube(WHITE, 42.8, 662, 694); tube(WHITE, 42.8, 706, 715);
    b.add(BLACK, turn(block(743, 0, 0, 122, 24, 6, 2).rotateX(-Math.PI / 2).translate(0, 41, 0))); b.add({ hex: 0x3f8fc0, rough: 0.4, metal: 0, glow: 0.7 }, turn(block(728, 0, 0, 22, 15, 3, 1).rotateX(-Math.PI / 2).translate(0, 43.5, 0))); b.add(WHITE, turn(block(752, 0, 0, 24, 15, 3, 1).rotateX(-Math.PI / 2).translate(0, 43.5, 0))); }
  // The barrel in its jacket with three windows, and the hand that goes in front.
  b.add(NAVY, plate(P([956, 334], [1232, 334], [1244, 350], [1244, 436], [1232, 450], [956, 450]), 74, 0, 7)); b.add(STEEL, ...[974, 1056, 1138].map((x) => box(x, 367, x + 70, 415, 77, 0, 4))); b.add(BLACK, ...[974, 1056, 1138].map((x) => box(x, 363, x + 70, 367, 78, 0, 1)));
  b.add(STEEL, along(388, [1240, 0], [1240, 33], [1302, 33], [1304, 42], [1316, 42], [1316, 30], [1300, 28], [1300, 0])); b.add(BLACK, along(388, [1299, 0], [1299, 29], [1301, 29], [1301, 0]), plate(P([896, 474], [950, 474], [942, 552], [930, 566], [904, 566], [894, 540]), 44, 0, 6));
  return b.build((p, n) => { p.set(-p.y * S, (p.x - BUTT) * S, p.z * S); n.set(-n.y, n.x, n.z); });
}

/** A flower, flat in x and z, `r` across its petals. */
export function daisy(b: Batch, at: (g: T.BufferGeometry) => T.BufferGeometry, r: number, hex = 0xf6f1e2): void {
  const petal = (i: number) => bare(new T.SphereGeometry(r * 0.3, 7, 4).scale(1.7, 0.22, 0.8).translate(r * 0.62, 0, 0).rotateZ(0.16).rotateY((i / 8) * 6.283));
  b.add({ hex, rough: 0.8, metal: 0, worn: 0 }, ...Array.from({ length: 8 }, (_, i) => at(petal(i)))); b.add({ hex: 0xe8a512, rough: 0.9, metal: 0, worn: 0 }, at(bare(new T.SphereGeometry(r * 0.3, 9, 5).scale(1, 0.6, 1).translate(0, r * 0.06, 0))));
}
/** How long a grenade is, and how far a charge has to go to be out of it. */
export const LONG = 0.128, TRAVEL = 0.118;
const R = 0.027;
/** The empty case, standing at zero. */
export function casing(b = new Batch()): Batch {
  const olive: Coat = { hex: 0x5f6b45, rough: 0.5, metal: 0.25, worn: 0.7 };
  b.add({ hex: 0xc8693a, rough: 0.3, metal: 0.9, worn: 0.3 }, drum([[0, 0], [R + 0.003, 0], [R + 0.003, 0.006], [R - 0.001, 0.009], [R - 0.001, 0.014]], 30)); b.add(olive, drum([[R - 0.001, 0.013], [R, 0.016], [R, LONG - 0.008], [R + 0.0025, LONG - 0.006], [R + 0.0025, LONG], [R - 0.006, LONG], [R - 0.006, 0.02]], 30));
  b.add({ hex: 0xe4e0d4, rough: 0.6, metal: 0, worn: 0.3 }, drum([[R + 0.0006, 0.05], [R + 0.0006, 0.072]], 30)); b.add({ hex: 0x2f86b8, rough: 0.5, metal: 0, worn: 0.2 }, drum([[R + 0.0006, 0.077], [R + 0.0006, 0.085]], 30)); return b;
}
/** What was in it: red, with a skull on it, and a ring to pull. Its lower end is at zero, and in the case it stands at 0.02. */
export function death(): T.BufferGeometry {
  const b = new Batch(), r = R - 0.0075, bone: Coat = { hex: 0xf2ecd8, rough: 0.7, metal: 0, worn: 0 }, ink: Coat = { hex: 0x14100f, rough: 0.8, metal: 0, worn: 0 };
  b.add({ hex: 0xd01f14, rough: 0.35, metal: 0.1, worn: 0.25, glow: 0.35 }, drum([[0, 0], [r, 0], [r, 0.106], [0, 0.106]], 26)); b.add({ hex: 0x1b1817, rough: 0.5, metal: 0.3, worn: 0.5 }, drum([[0, 0.104], [R + 0.001, 0.104], [R + 0.002, 0.107], [R + 0.002, 0.117], [0.016, 0.124], [0, 0.124]], 28), ...[0.012, 0.09].map((y) => drum([[r + 0.0005, y], [r + 0.0005, y + 0.008]], 26)));
  b.add(bone, bare(new T.SphereGeometry(0.0115, 14, 10).scale(1, 0.9, 0.35).translate(0, 0.061, r)), block(0, 0.05, r + 0.0005, 0.011, 0.009, 0.005, 0.001)); b.add(ink, ...[-1, 1].map((s) => bare(new T.SphereGeometry(0.0032, 8, 6).translate(s * 0.0045, 0.061, r + 0.0027))), ...[-1, 0, 1].map((k) => block(k * 0.003, 0.0475, r + 0.003, 0.0008, 0.005, 0.001, 0)));
  b.add({ hex: 0xd8d4cc, rough: 0.25, metal: 0.9, worn: 0 }, bare(new T.TorusGeometry(0.012, 0.0028, 8, 24)).translate(0, 0.134, 0)); return b.build();
}
/** What goes in: a blue light, a peace sign, and a flower. */
export function peace(b = new Batch()): Batch {
  const r = R - 0.0075, white: Coat = { hex: 0xffffff, rough: 0.6, metal: 0, worn: 0, glow: 0.7 }, z = r + 0.0015, bar = (a: number, long: number) => block(0, -long / 2, 0, 0.0022, long, 0.002, 0).rotateZ(a).translate(0, 0.055, z);
  b.add({ hex: 0x2fa8ff, rough: 0.25, metal: 0, worn: 0, glow: 1.1 }, drum([[0, 0], [r, 0], [r, 0.106], [0, 0.106]], 26)); b.add({ hex: 0xe9edf0, rough: 0.35, metal: 0.3, worn: 0.2 }, drum([[0, 0.104], [R + 0.001, 0.104], [R + 0.002, 0.107], [R + 0.002, 0.113], [0.014, 0.119], [0, 0.119]], 28), ...[0.008, 0.094].map((y) => drum([[r + 0.0005, y], [r + 0.0005, y + 0.006]], 26)));
  b.add(white, bare(new T.TorusGeometry(0.012, 0.0014, 6, 26)).translate(0, 0.055, z), bar(0, 0.012), bar(Math.PI, 0.012), bar(0.785, 0.012), bar(-0.785, 0.012));
  daisy(b, (g) => g.rotateX(0.5).translate(0, 0.128, 0.004), 0.024); return b;
}
/** A grenade at peace with itself. */
export const calmed = (): T.BufferGeometry => { const b = casing(), q = peace().build((p) => { p.y += 0.02; }); return joined(b.build(), q); };
function joined(a: T.BufferGeometry, c: T.BufferGeometry): T.BufferGeometry {
  const g = new T.BufferGeometry(); for (const k of Object.keys(a.attributes)) { const x = a.attributes[k] as T.BufferAttribute, y = c.attributes[k] as T.BufferAttribute, all = new (x.array.constructor as Float32ArrayConstructor)(x.array.length + y.array.length); all.set(x.array as Float32Array); all.set(y.array as Float32Array, x.array.length); g.setAttribute(k, new T.BufferAttribute(all, x.itemSize, x.normalized)); } return g;
}
