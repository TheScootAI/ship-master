import * as T from 'three/webgpu';
import { drum, rod } from './emplacement';
import { ball, bare } from './fillings';
import { block, plate } from './gear';
import { Batch, type Coat } from './paint';

// A Rocket Sentry, as the wiki shows it: a drum, a turntable, two tall plates, one tray of rockets between them at the top and the next one in the lap.
// One meter is one unit. It points to +z.

/** A tray, lying with its rockets to +z: width, height and length. */
export const TRAY = { w: 0.64, h: 0.58, long: 0.5 };
/** Where a tray is when it fires, and where the spare one waits, standing on end. */
export const TOP = { y: 1.45, z: 0.02 }, LAP = { y: 0.82, z: 0 };
/** Where the rockets leave, from the hinge at `TOP`: the middle of the front of the tray. Each tube is at `tube(i)` from there. */
export const MUZZLE = { x: 0, y: 0, z: 0.25 };
export const STEP = { x: 0.142, y: 0.128 };
/** The middle of a tube, from the middle of the tray. They empty from the top row down, two at a time. */
export const tube = (i: number): [number, number] => [((i % 4) - 1.5) * STEP.x, (1.5 - Math.floor(i / 4)) * STEP.y];

const DARK: Coat = { hex: 0x62696e, rough: 0.5, metal: 0.45, worn: 0.9 }, DEEP: Coat = { hex: 0x3d4347, rough: 0.58, metal: 0.4, worn: 0.8 }, BLACK: Coat = { hex: 0x0b0c0d, rough: 0.8, metal: 0.1, worn: 0 }, GOLD: Coat = { hex: 0xe0a01c, rough: 0.55, metal: 0.1, worn: 0.5 }, AMBER: Coat = { hex: 0xc8741a, rough: 0.5, metal: 0.2, worn: 0.4 }, STEEL: Coat = { hex: 0x9aa1a3, rough: 0.34, metal: 0.85, worn: 0.2 }, PALE: Coat = { hex: 0xb9bdb6, rough: 0.6, metal: 0.25, worn: 0.8 };

/** The part that stands still: the foot it goes down on, and its drum. */
export function footShape(): T.BufferGeometry {
  const b = new Batch();
  b.add(DEEP, drum([[0, 0], [0.82, 0], [0.82, 0.05], [0.76, 0.1], [0.68, 0.12], [0.62, 0.12]], 48));
  b.add(DARK, drum([[0.6, 0.1], [0.6, 0.35], [0.57, 0.38], [0, 0.38]], 48));
  b.add(BLACK, ...[...Array(10)].map((_, i) => block(0, 0.24, 0.6, 0.14, 0.09, 0.02, 0.004).rotateY((i / 10) * 6.283)));
  b.add(STEEL, ...[...Array(8)].map((_, i) => block(0, 0.1, 0.73, 0.1, 0.05, 0.08, 0.01).rotateY(((i + 0.5) / 8) * 6.283)));
  b.add(GOLD, bare(new T.CylinderGeometry(0.606, 0.606, 0.022, 48, 1, true)).translate(0, 0.325, 0));
  return b.build();
}

/** What turns: the block it sits on and the two plates. */
export function headShape(): T.BufferGeometry {
  const b = new Batch();
  b.add(DARK, block(0, 0.44, 0, 1.04, 0.12, 0.74, 0.02), block(0, 0.52, 0, 0.9, 0.06, 0.6, 0.015));
  b.add(DEEP, block(-0.3, 0.45, 0.38, 0.3, 0.09, 0.05), block(0.3, 0.45, 0.38, 0.3, 0.09, 0.05), block(0, 0.45, -0.38, 0.5, 0.09, 0.05));
  b.add(GOLD, block(0, 0.45, 0.375, 0.2, 0.05, 0.012, 0.002), block(-0.3, 0.45, 0.41, 0.2, 0.03, 0.012, 0.002));
  b.add(AMBER, block(0.3, 0.45, 0.41, 0.14, 0.03, 0.012, 0.002));
  // [ahead, up], in the plane of a plate
  const arch = [...Array(9)].map((_, i) => { const a = (i / 8) * Math.PI; return { x: 0.3 * Math.cos(a), y: 1.5 + 0.24 * Math.sin(a) }; });
  const side = (thick: number, out: number, k = 1) => plate([{ x: -0.24, y: 0.5 }, { x: 0.24, y: 0.5 }, { x: 0.34, y: 0.72 }, { x: 0.34, y: 1.3 }, ...arch, { x: -0.34, y: 1.3 }, { x: -0.34, y: 0.72 }].map((p) => ({ x: p.x * k, y: 1.1 + (p.y - 1.1) * k })), thick, out, 0.016).rotateY(-Math.PI / 2);
  for (const s of [-1, 1]) {
    b.add(DARK, side(0.09, -s * 0.41)); b.add({ ...DARK, hex: 0x727a7f }, side(0.03, -s * 0.462, 0.88));
    const x = s * 0.48, on = (coat: Coat, z: number, y: number, w: number, h: number) => b.add(coat, block(x, y, z, 0.012, h, w, 0.003));
    on(GOLD, 0, 0.97, 0.6, 0.028); on(GOLD, 0, 0.92, 0.6, 0.028);
    for (const z of [-0.13, 0.0]) for (const y of [1.5, 1.56]) on(DEEP, z + 0.06, y, 0.09, 0.03);
    on(AMBER, -0.1, 1.16, 0.07, 0.02); on(AMBER, 0.12, 0.8, 0.07, 0.02); on(BLACK, 0.22, 1.12, 0.03, 0.14); on(BLACK, -0.22, 1.12, 0.03, 0.14);
    b.add(GOLD, plate([{ x: -0.1, y: 0.06 }, { x: 0.1, y: 0.06 }, { x: 0, y: -0.12 }], 0.012, 0, 0.002).rotateY(-Math.PI / 2).translate(x, 1.36, 0)); // the yellow mark with its skull
    b.add(BLACK, ball(0.03, x + s * 0.004, 1.385, 0, 0.3, 1, 1, 10), block(x + s * 0.004, 1.35, 0, 0.014, 0.03, 0.03, 0.002));
    // The edge that faces you, and the hinge that the tray hangs in.
    b.add(DEEP, block(s * 0.41, 1.2, 0.335, 0.075, 0.2, 0.03, 0.01), block(s * 0.41, 0.94, 0.335, 0.05, 0.16, 0.03, 0.01), block(s * 0.41, 1.1, -0.335, 0.07, 0.5, 0.03, 0.01));
    b.add(AMBER, block(s * 0.41, 1.2, 0.352, 0.03, 0.04, 0.01, 0.002));
    b.add(STEEL, drum([[0, 0], [0.13, 0], [0.13, 0.03], [0.09, 0.05], [0, 0.05]], 24).rotateZ((s * Math.PI) / 2).translate(s * 0.37, TOP.y, TOP.z));
  }
  // The lap: a shelf with a lip that the spare tray drops into.
  b.add(DEEP, block(0, 0.555, 0, 0.72, 0.03, 0.62, 0.01), block(0, 0.6, 0.315, 0.7, 0.1, 0.03, 0.01)); b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.65, scale: 0.18 }, block(0, 0.58, -0.325, 0.7, 0.07, 0.02, 0.005));
  return b.build();
}

/** What the tray that fires is held by, with the little sight on top. From the hinge. */
export function cradleShape(): T.BufferGeometry {
  const b = new Batch();
  b.add(DEEP, block(-0.33, 0, 0, 0.02, 0.3, 0.44, 0.006), block(0.33, 0, 0, 0.02, 0.3, 0.44, 0.006), block(0, 0.3, -0.12, 0.68, 0.025, 0.1, 0.008), rod([-0.3, 0.3, -0.12], [-0.33, 0.1, -0.12], 0.02, 6), rod([0.3, 0.3, -0.12], [0.33, 0.1, -0.12], 0.02, 6));
  b.add(DARK, block(-0.16, 0.37, -0.1, 0.1, 0.11, 0.16, 0.012)); b.add(BLACK, ball(0.03, -0.16, 0.375, -0.02, 1, 1, 0.5, 10));
  return b.build();
}

/** A tray without its rockets. The one from the kitchen is the same size, and that is all. */
export function trayShape(lunch = false): T.BufferGeometry {
  const b = new Batch(), { w, h, long } = TRAY, body = lunch ? { hex: 0xaebfca, rough: 0.4, metal: 0.5, worn: 0.7 } : { ...DARK, hex: 0x70787d }, dark = lunch ? { ...DEEP, hex: 0x3d6f96 } : DEEP;
  // Open at the front, with a frame around it: looking in, one sees tubes.
  b.add(body, block(0, h / 2 - 0.02, 0, w, 0.04, long, 0.012), block(0, -h / 2 + 0.02, 0, w, 0.04, long, 0.012), block(-w / 2 + 0.02, 0, 0, 0.04, h, long, 0.012), block(w / 2 - 0.02, 0, 0, 0.04, h, long, 0.012), block(0, 0, -long / 2 + 0.03, w - 0.05, h - 0.05, 0.05, 0.01));
  b.add(dark, block(0, 0, 0.19, w - 0.06, h - 0.06, 0.04, 0.005));
  b.add(body, ...[...Array(16)].map((_, i) => { const [x, y] = tube(i); return bare(new T.TorusGeometry(0.046, 0.011, 6, 14)).translate(x, y, 0.215); }));
  b.add(BLACK, ...[...Array(16)].map((_, i) => { const [x, y] = tube(i); return bare(new T.CircleGeometry(0.043, 14)).translate(x, y, 0.214); }), ...[...Array(16)].map((_, i) => { const [x, y] = tube(i); return bare(new T.CircleGeometry(0.035, 10)).rotateY(Math.PI).translate(x, y, -long / 2 + 0.003); }));
  for (const s of [-1, 1]) {
    b.add(lunch ? { hex: 0x2f6ea5, rough: 0.5, worn: 0.5 } : GOLD, block((s * w) / 2, 0, 0.13, 0.012, h * 0.86, 0.05, 0.003));
    b.add(DEEP, block((s * w) / 2, -0.14, -0.06, 0.02, 0.06, 0.2, 0.006), block((s * w) / 2, 0.14, -0.06, 0.02, 0.06, 0.2, 0.006));
    b.add(lunch ? PALE : AMBER, block((s * w) / 2, 0, -0.15, 0.014, 0.1, 0.05, 0.003));
  }
  return b.build();
}

/** The yellow nose of a rocket, as it looks out of its tube, toward +z. */
export const tipShape = (): T.BufferGeometry => new Batch().add({ hex: 0xffc40e, rough: 0.35, metal: 0.05, glow: 0.12, worn: 0 }, drum([[0.034, -0.04], [0.034, 0.004], [0.027, 0.026], [0.012, 0.042], [0, 0.046]], 14).rotateX(Math.PI / 2)).build();
/** Lunch, which nobody wanted to have in there. */
export const sausageShape = (): T.BufferGeometry => new Batch().add({ hex: 0xb5482a, rough: 0.3, metal: 0, glow: 0.05, worn: 0 }, bare(new T.CapsuleGeometry(0.033, 0.17, 5, 12)).rotateX(Math.PI / 2).translate(0, 0, 0.03)).build();
/** A rocket in the air. */
export const rocketShape = (): T.BufferGeometry => new Batch().add({ hex: 0x5a6066, rough: 0.5, metal: 0.4, worn: 0 }, drum([[0.022, -0.2], [0.034, -0.18], [0.034, 0.1]], 10).rotateX(Math.PI / 2)).add({ hex: 0xffc40e, rough: 0.35, glow: 0.3, worn: 0 }, drum([[0.036, 0.1], [0.028, 0.16], [0, 0.2]], 10).rotateX(Math.PI / 2)).add({ hex: 0xffa040, glow: 11, worn: 0 }, ball(0.03, 0, 0, -0.24, 1, 1, 2.6, 8)).build();
