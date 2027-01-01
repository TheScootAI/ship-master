import * as T from 'three/webgpu';
import { bare, bend } from './fillings';
import { assemble, block, finish, kit, plate, rect, turned, type Kit } from './gear';
import { drum, rod } from './emplacement';

/** In meters, over the floor it stands on: the barrel's middle, which is also where it tips, and how far the muzzle is from the middle of the foot. */
export const AXIS = 1.36, LONG = 2.95;
/** How thick the barrel is, and its muzzle brake. */
export const BARREL = 0.05, BRAKE = 0.088;
/** How far the foot goes, from its middle. */
export const FOOT = 0.84;
/** The muzzle and where the empty cases come out, inside of `tips`. */
export const MUZZLE = new T.Vector3(0, 0, LONG), PORT = new T.Vector3(0.2, 0.03, 0.02);

const eight = (top: number, bottom: number, low: number, high: number) => { const g = bare(new T.CylinderGeometry(top, bottom, high - low, 8, 1).rotateY(Math.PI / 8).translate(0, (low + high) / 2, 0)); g.computeVertexNormals(); return g; };
/** Around the foot, `n` times. */
const around = (n: number, make: () => T.BufferGeometry, from = 0) => Array.from({ length: n }, (_, i) => make().rotateY(from + (i / n) * Math.PI * 2));

/**
 * The A/AC-8 Autocannon Sentry: a foot with eight sides, a drum that turns on it, two tall cheeks with the ammunition between them, and one long barrel.
 * The gun points along z. `turns` goes around its middle, `tips` is in there and goes up with a negative x. Three meshes in all.
 */
export class Autocannon {
  readonly group = new T.Group();
  readonly foot: T.Group;
  readonly turns = new T.Group();
  readonly tips = new T.Group();
  private gun = new T.Group();
  private kick = 0;

  constructor(from: Kit = kit()) {
    // Darker than the rest of the ship, and with the lamps of its foot lit.
    const k: Kit = { ...from, mid: finish(0x6a716f, { rough: 0.52, metal: 0.35, worn: 0.8 }), dark: finish(0x4a5152, { rough: 0.5, metal: 0.4, worn: 0.75 }), orange: finish(0xffe2a8, { rough: 0.4, metal: 0, worn: 0, glow: 0.9 }) };
    const lean = Math.atan2(0.2, 0.34), side = (y: number, w: number, h: number, d: number, out: number) => block(0, 0, 0, w, h, d, 0.012).rotateX(-lean).translate(0, y, out);
    const flap = () => plate([{ x: -0.2, y: 0 }, { x: 0.2, y: 0 }, { x: 0.15, y: 0.3 }, { x: -0.15, y: 0.3 }], 0.035, 0, 0.01).rotateX(1.05).translate(0, 0.07, 0.74);
    this.foot = assemble(k, {
      dark: [eight(0.74, 0.78, 0, 0.09), ...around(4, () => block(0, 0.1, 0.62, 0.3, 0.12, 0.2, 0.02)), drum([[0, 0.43], [0.47, 0.43], [0.47, 0.5], [0.43, 0.5], [0, 0.5]], 32)],
      mid: [eight(0.5, 0.7, 0.09, 0.43), ...around(4, () => side(0.27, 0.16, 0.3, 0.05, 0.585), Math.PI / 4)],
      steel: [...around(4, flap), ...around(8, () => turned([[-0.02, 0], [-0.02, 0.022], [0.02, 0.022], [0.02, 0]], 0, 0, 8).rotateZ(Math.PI / 2).translate(0, 0.1, 0.69), Math.PI / 8)],
      yellow: [...around(4, () => plate(rect(0, 0, 0.15, 0.115, 0.03), 0.035, 0, 0.008, [rect(0, 0, 0.11, 0.075, 0.02)]).rotateX(-lean).translate(0, 0.27, 0.59)), ...around(4, () => side(0.27, 0.09, 0.05, 0.02, 0.62), Math.PI / 4)],
      orange: around(4, () => side(0.27, 0.2, 0.13, 0.02, 0.57)),
      rubber: [...around(4, () => bend([[0.24, 0.1, 0.62], [0.3, 0.3, 0.6], [0.2, 0.46, 0.42]], 0.018, 6, 10))],
    });
    // The drum and the cheeks. Seen from the side they are rounded, and open in the middle.
    const cheek = [[-0.25, 0], [0.25, 0], [0.34, 0.14], [0.34, 0.46], [0.22, 0.74], [-0.2, 0.74], [-0.36, 0.5], [-0.36, 0.16]].map(([x, y]) => ({ x, y })), inner = [[-0.15, 0.13], [0.14, 0.13], [0.19, 0.2], [0.19, 0.36], [0.12, 0.45], [-0.13, 0.45], [-0.21, 0.36], [-0.21, 0.2]].map(([x, y]) => ({ x, y }));
    const stand = (g: T.BufferGeometry, x: number) => g.rotateY(Math.PI / 2).translate(x, 0.75, 0);
    const sides = (make: (s: number) => T.BufferGeometry[]) => [-1, 1].flatMap(make);
    this.turns.add(assemble(k, {
      dark: [drum([[0, 0.505], [0.44, 0.505], [0.45, 0.53], [0.45, 0.73], [0.41, 0.77], [0, 0.77]], 36), block(0, 1.0, 0, 0.3, 0.06, 0.5, 0.01), ...sides((s) => [stand(plate(cheek, 0.07, 0, 0.018, [inner]), s * 0.235)]),
        ...sides((s) => [turned([[-0.03, 0], [-0.03, 0.12], [0.03, 0.1], [0.03, 0]], AXIS, 0, 20).translate(s * 0.28, 0, 0)])],
      mid: [...sides((s) => [stand(plate(cheek.map((p) => ({ x: p.x * 0.72, y: 0.58 + (p.y - 0.58) * 0.6 })).filter((p) => p.y > 0.45).concat([{ x: -0.25, y: 0.5 }]), 0.03, 0, 0.008), s * 0.282)])],
      steel: [...Array.from({ length: 14 }, (_, i) => block(0, 0.63, 0.449, 0.06, 0.08, 0.014, 0.004).rotateY((i / 14) * Math.PI * 2)), ...sides((s) => [turned([[-0.045, 0], [-0.045, 0.05], [0.045, 0.05], [0.045, 0]], AXIS, 0, 12).translate(s * 0.3, 0, 0)])],
      // The box with the rounds, seen through the cheeks, and the marks on them.
      yellow: [block(0, 0.95, 0, 0.33, 0.28, 0.34, 0.02), ...sides((s) => [block(s * 0.274, 0.815, 0.0, 0.012, 0.045, 0.46, 0.003), plate([{ x: -0.045, y: 0 }, { x: 0.045, y: 0 }, { x: 0, y: 0.08 }], 0.012, 0, 0.002).rotateY(Math.PI / 2).translate(s * 0.276, 1.1, 0.26)])],
      rubber: [...sides((s) => [bend([[s * 0.2, 0.77, -0.3], [s * 0.24, 0.95, -0.42], [s * 0.14, 1.2, -0.44], [s * 0.06, 1.3, -0.36]], 0.02, 6, 12)])],
    }));
    // What tips: the receiver with a box out at the back, the sleeve, the long barrel and the cage at its end.
    const ring = (z: number, r: number, l: number) => turned([[-l / 2, 0], [-l / 2, r - 0.008], [-l / 2 + 0.008, r], [l / 2 - 0.008, r], [l / 2, r - 0.008], [l / 2, 0]], 0, 0, 18).rotateY(-Math.PI / 2).translate(0, 0, z), from0 = LONG - 0.44;
    this.gun.add(assemble(k, {
      dark: [block(0, 0.02, -0.04, 0.3, 0.26, 0.74, 0.03), block(0, 0.04, -0.62, 0.25, 0.22, 0.44, 0.03), ring(0.72, 0.092, 0.74), ring(1.13, 0.074, 0.12), ring(from0, 0.082, 0.07), ring(LONG - 0.02, BRAKE, 0.05), ring(LONG - 0.15, 0.078, 0.025), ring(LONG - 0.28, 0.078, 0.025)],
      mid: [block(0, 0.165, -0.1, 0.18, 0.05, 0.52, 0.015), block(0, 0.0, 0.36, 0.24, 0.2, 0.1, 0.02), ...[0.48, 0.62, 0.76, 0.9].map((z) => ring(z, 0.1, 0.035)), block(0, 0.04, -0.85, 0.19, 0.15, 0.04, 0.01)],
      blued: [ring((1.1 + from0) / 2, BARREL, from0 - 1.1), ring(LONG - 0.22, 0.036, 0.42)],
      black: [block(0.152, 0.03, 0.02, 0.01, 0.09, 0.2, 0.002), ring(LONG + 0.004, 0.04, 0.02)],
      steel: [...Array.from({ length: 6 }, (_, i) => block(0, 0.073, LONG - 0.22, 0.026, 0.016, 0.42, 0.004).rotateZ((i / 6) * Math.PI * 2)), rod([-0.16, 0.06, -0.25], [-0.21, 0.06, -0.25], 0.018, 8)],
      yellow: [ring(1.24, BARREL + 0.006, 0.05), ring(from0 - 0.1, BARREL + 0.006, 0.1), block(0, 0.153, -0.62, 0.16, 0.008, 0.06, 0.002)],
    }));
    this.tips.position.y = AXIS; this.tips.add(this.gun); this.turns.add(this.tips); this.group.add(this.foot, this.turns);
  }

  /** `angle` 0 points along z and grows toward x, and `up` is how far the barrel is raised, in radians. */
  pose(angle: number, up = 0, dt = 0): void {
    this.turns.rotation.y = angle; this.tips.rotation.x = -up;
    this.kick *= Math.exp(-dt * 16); this.gun.position.z = -0.14 * this.kick;
  }
  recoil(): void { this.kick = 1; }
  /** Where the muzzle is in the world. The matrices have to be up to date. */
  muzzle(out = new T.Vector3()): T.Vector3 { return this.gun.localToWorld(out.copy(MUZZLE)); }
  port(out = new T.Vector3()): T.Vector3 { return this.gun.localToWorld(out.copy(PORT)); }
}
