import * as T from 'three/webgpu';
import { positionGeometry, smoothstep, uniform, vec3, time } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drum, rod } from './emplacement';
import { bare } from './fillings';
import { block } from './gear';
import { Batch, type Coat } from './paint';

// The LIFT-860 Hover Pack: two tanks and a spine on top, a wide body under them, and three pairs of nozzles below, a big one in the middle.
// It is our own model, after the wiki's icon. The back it hangs on is at z 0, and +z is away from it. The middle of the body is at y 0.

const DARK: Coat = { hex: 0x2b3135, rough: 0.5, metal: 0.5, worn: 0.7 }, SHELL: Coat = { hex: 0xb9b7a8, rough: 0.5, metal: 0.25, worn: 0.8 }, YELLOW: Coat = { hex: 0xe0ac1c, rough: 0.45, metal: 0.2, worn: 0.7 }, STEEL: Coat = { hex: 0x8d979b, rough: 0.3, metal: 0.85, worn: 0.3 };
/** Where the nozzles end: x, y and how wide. */
const NOZZLES: [x: number, y: number, r: number][] = [[-0.055, -0.3, 0.05], [0.055, -0.3, 0.05], [-0.245, -0.22, 0.034], [0.245, -0.22, 0.034]];
const DEEP = 0.15;
/** Its lamps, from empty to full, on the spine. */
export const LAMPS = 6;
export const lampAt = (i: number): [number, number, number] => [0, 0.065 + i * 0.05, DEEP + 0.101];

export function packShape(): T.BufferGeometry {
  const b = new Batch();
  for (const s of [-1, 1]) {
    b.add(SHELL, drum([[0, 0.05], [0.07, 0.06], [0.085, 0.09], [0.085, 0.33], [0.07, 0.38], [0, 0.4]], 24).translate(s * 0.155, 0, DEEP - 0.02)); b.add(YELLOW, drum([[0.086, 0.27], [0.088, 0.275], [0.088, 0.31], [0.086, 0.315]], 24).translate(s * 0.155, 0, DEEP - 0.02)); b.add(STEEL, drum([[0.03, 0.4], [0.03, 0.425], [0, 0.43]], 14).translate(s * 0.155, 0, DEEP - 0.02));
    b.add(DARK, block(s * 0.25, -0.09, DEEP - 0.02, 0.15, 0.17, 0.2, 0.025)); b.add(YELLOW, block(s * 0.25, -0.03, DEEP + 0.083, 0.1, 0.03, 0.01, 0.003));
    b.add({ hex: 0x3a3a2c, rough: 1, metal: 0, tile: 'cloth', scale: 0.1 }, block(s * 0.15, 0.14, 0.03, 0.05, 0.5, 0.05, 0.01)); b.add(STEEL, rod([s * 0.1, 0.06, DEEP + 0.05], [s * 0.24, -0.02, DEEP + 0.05], 0.013, 8));
  }
  b.add(DARK, block(0, 0.16, DEEP + 0.01, 0.115, 0.5, 0.17, 0.018)); b.add({ hex: 0x0d1012, rough: 0.5, metal: 0.3 }, block(0, 0.19, DEEP + 0.095, 0.06, 0.34, 0.01, 0.003));
  b.add(SHELL, block(0, -0.07, DEEP, 0.42, 0.17, 0.2, 0.03)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.1 }, block(0, -0.1, DEEP + 0.102, 0.3, 0.05, 0.006, 0.002));
  for (const [x, y, r] of NOZZLES) b.add(STEEL, drum([[r * 0.6, y + r * 3], [r * 0.72, y + r * 2], [r, y], [r * 0.86, y], [r * 0.5, y + r * 1.4], [0, y + r * 1.5]], 20).translate(x, 0, DEEP - 0.01));
  return b.build();
}

/** What comes out of the nozzles, for one pack. `push` is how hard it blows, 0 to about 1.3. */
export function jets(): { mesh: T.Mesh; push: T.UniformNode<'float', number> } {
  const push = uniform(0), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, blending: T.AdditiveBlending });
  const g = mergeGeometries(NOZZLES.map(([x, y, r]) => bare(new T.CylinderGeometry(r * 0.8, r * 0.12, r * 9, 14, 5, true)).translate(x, y - r * 4.5, DEEP - 0.01)));
  const way = positionGeometry.y.negate().sub(0.22).div(0.5).clamp(0, 1), beat = time.mul(47).add(positionGeometry.x.mul(40)).sin().mul(0.12).add(0.9);
  m.colorNode = vec3(0.35, 0.75, 1.5).mul(smoothstep(0.5, 0, way).pow(1.5)).add(vec3(1.5, 0.62, 0.16).mul(smoothstep(0.75, 0.1, way)).mul(0.5)).mul(beat).mul(push);
  const mesh = new T.Mesh(g, m); mesh.renderOrder = 7; return { mesh, push };
}
