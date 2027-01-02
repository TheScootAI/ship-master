import { bend, ball } from './fillings';
import { drum, rod } from './emplacement';
import { block } from './gear';
import { Batch } from './paint';
import type * as T from 'three/webgpu';

// The LIFT-850, as it was before the test: a jet pack. Its middle is at zero, up is y, and the side away from the back is +z. In meters, and as big
// as the real one: a backpack.

const BLUE = { hex: 0x2c64a8, rough: 0.42, metal: 0.25, worn: 0.75 }, DARK = { hex: 0x23282c, rough: 0.5, metal: 0.5, worn: 0.6 }, STEEL = { hex: 0xa9afb0, rough: 0.28, metal: 0.95, worn: 0.2 }, WARN = { hex: 0xe0b21c, rough: 0.55, metal: 0.1, worn: 0.6 }, PALE = { hex: 0xd6d9d2, rough: 0.55, metal: 0.1, worn: 0.5 };
/** Where the fire comes out. */
export const NOZZLES = [-0.235, 0.235].map((x) => ({ x, y: -0.36, z: 0.02 }));

/** What is left of it in the end: the jump pack everybody knows. */
export const packShape = (): T.BufferGeometry => new Batch()
  .add(BLUE, block(0, 0.02, 0, 0.3, 0.54, 0.2, 0.035), block(0, 0.24, 0.02, 0.24, 0.16, 0.22, 0.03), ...[-1, 1].map((s) => drum([[0, 0.27], [0.05, 0.27], [0.092, 0.22], [0.1, 0.16], [0.1, -0.14], [0.085, -0.2]], 22).translate(s * 0.235, 0, 0.02)))
  .add(DARK, ...[-1, 1].flatMap((s) => [drum([[0.05, -0.18], [0.072, -0.2], [0.07, -0.26], [0.108, -0.36], [0.098, -0.36], [0.06, -0.26]], 22).translate(s * 0.235, 0, 0.02), block(s * 0.15, 0.1, 0.02, 0.08, 0.06, 0.1, 0.01), block(s * 0.15, -0.1, 0.02, 0.08, 0.06, 0.1, 0.01), block(s * 0.1, 0.02, -0.115, 0.06, 0.5, 0.03, 0.01)]), block(0, -0.02, 0.105, 0.19, 0.3, 0.02, 0.008))
  .add(STEEL, ...[-1, 1].flatMap((s) => [drum([[0.1, 0.12], [0.105, 0.115], [0.105, 0.095], [0.1, 0.09]], 22).translate(s * 0.235, 0, 0.02), drum([[0.1, -0.08], [0.105, -0.085], [0.105, -0.105], [0.1, -0.11]], 22).translate(s * 0.235, 0, 0.02), rod([s * 0.06, -0.15, 0.12], [s * 0.06, 0.1, 0.12], 0.012, 8)]))
  .add(WARN, block(0, -0.2, 0.11, 0.2, 0.035, 0.016, 0.004), ...[-1, 1].map((s) => drum([[0.1005, 0.04], [0.102, 0.035], [0.102, 0.005], [0.1005, 0]], 22).translate(s * 0.235, 0, 0.02)))
  .add({ hex: 0x6fe0ff, glow: 3, worn: 0 }, block(0, 0.25, 0.134, 0.13, 0.022, 0.006, 0.002)).build();

/** The first thing to go: what sucks the air in. Its middle is where it sits on top. */
export const scoopShape = (): T.BufferGeometry => new Batch()
  .add(BLUE, drum([[0.11, -0.1], [0.16, -0.05], [0.17, 0.04], [0.16, 0.13], [0.13, 0.13]], 26)).add(STEEL, drum([[0.13, 0.125], [0.145, 0.15], [0.165, 0.145], [0.168, 0.12]], 26))
  .add(DARK, drum([[0, 0.09], [0.135, 0.09]], 26), block(0, -0.12, 0, 0.14, 0.08, 0.12, 0.01), block(0, 0, 0.165, 0.3, 0.1, 0.03, 0.006))
  .add(STEEL, ball(0.04, 0, 0.1, 0, 1, 1.2, 1, 12), ...Array.from({ length: 9 }, (_, i) => block(0.08, 0.1, 0, 0.11, 0.008, 0.035, 0.001).rotateX(0.4).rotateY((i / 9) * 6.283)))
  .add(PALE, block(0, 0, 0.182, 0.285, 0.085, 0.006, 0.002)).build();

/** The second: wings, and the bottle between them. */
export const wingShape = (): T.BufferGeometry => {
  const b = new Batch();
  for (const s of [-1, 1]) {
    b.add(PALE, block(s * 0.42, 0.06, 0, 0.5, 0.17, 0.028, 0.01).rotateZ(-s * 0.3).translate(0, 0.02, 0)).add({ hex: 0xc23a22, rough: 0.5, metal: 0.1, worn: 0.5 }, block(s * 0.62, 0.06, 0, 0.11, 0.2, 0.034, 0.01).rotateZ(-s * 0.3).translate(0, 0.02, 0));
    b.add(STEEL, rod([s * 0.1, 0.02, 0], [s * 0.3, -0.04, 0], 0.016, 8));
  }
  return b.add(WARN, drum([[0, -0.24], [0.06, -0.23], [0.085, -0.19], [0.085, 0.17], [0.06, 0.22], [0.025, 0.24], [0.025, 0.28], [0, 0.28]], 22)).add(DARK, drum([[0.0855, 0.12], [0.088, 0.115], [0.088, 0.09], [0.0855, 0.085]], 22), drum([[0.0855, -0.1], [0.088, -0.105], [0.088, -0.13], [0.0855, -0.135]], 22), bend([[0, 0.27, 0], [0.07, 0.3, -0.03], [0.08, 0.2, -0.1]], 0.012, 6, 10)).add(PALE, block(0, 0, 0.088, 0.2, 0.15, 0.008, 0.002)).build();
};
