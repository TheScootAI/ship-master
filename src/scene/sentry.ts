import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from '../game/parts';
import { block, coatOf, finish, plate, stencil, type Kit } from './gear';
import { Batch } from './paint';

const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
const flat = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
/** Round, standing on the floor, through [radius, height] steps. */
const post = (steps: [number, number][], sides = 40) => flat(new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides));
/** Round, pointing down the range, through [z, radius] steps. */
const pipe = (steps: [number, number][], x: number, y: number, sides = 18) => flat(new T.LatheGeometry(steps.map(([z, r]) => new T.Vector2(r, z)), sides).rotateX(Math.PI / 2).translate(x, y, 0));

/** Height of the gun over the floor, and how far its muzzle is in front of the middle. */
export const GUN = { up: 2.62, out: 2.15 };
const DOWN = 1.72; // how far the yoke sinks into its base when it is folded away

/**
 * The machine gun sentry, seen from behind: the bottom half of a pod, a
 * turntable, and a tall yoke with the gun between its two plates.
 */
export class Sentry {
  readonly group = new T.Group();
  readonly muzzle = new T.Object3D();
  private head = new T.Group(); // turns
  private gun = new T.Group(); // tips
  private slide = new T.Group(); // kicks back
  private kick = 0;

  constructor(k: Kit) {
    const skin = finish(0x34393d, { rough: 0.6, metal: 0.2, worn: 0.7, bare: 0xaab3b7 }), shell = finish(0x2a2e32, { rough: 0.66, metal: 0.1, worn: 0.6, bare: 0x8d969a }), dark = finish(0x24282b, { rough: 0.5, metal: 0.45, worn: 0.9, bare: 0x9aa3a6 });
    const add = (g: T.BufferGeometry | T.BufferGeometry[], m: T.Material, to: T.Object3D) => { const o = new T.Mesh(Array.isArray(g) ? mergeGeometries(g)! : g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const { group, head, gun, slide } = this;

    // The base: eight-sided and leaning in, with yellow frames around its lamps.
    const base = new T.Group();
    const hull = add(flat(new T.CylinderGeometry(1.24, 1.62, 0.72, 8).rotateY(Math.PI / 8)), shell, base);
    hull.position.y = 0.36;
    const lip = add(flat(new T.CylinderGeometry(1.28, 1.28, 0.09, 8).rotateY(Math.PI / 8)), dark, base);
    lip.position.y = 0.74;
    add(post([[1.08, 0.74], [1.08, 0.8], [1.02, 0.84], [0.9, 0.86], [0.9, 0.7]]), dark, base);
    for (let i = 0; i < 8; i++) {
      const side = new T.Group(), a = (i / 8) * Math.PI * 2;
      side.rotation.y = a;
      const face = new T.Group();
      face.position.set(0, 0.36, 1.325); face.rotation.x = -0.445;
      const frame: Point[] = P([-0.42, -0.28], [0.42, -0.28], [0.34, 0.3], [-0.34, 0.3]), inner = P([-0.36, -0.23], [0.36, -0.23], [0.29, 0.25], [-0.29, 0.25]);
      add(plate(frame, 0.03, 0.01, 0.006, [inner]), k.yellow, face);
      const knob = (r: number, z: number) => plate(Array.from({ length: 24 }, (_, n) => ({ x: Math.cos((n / 24) * Math.PI * 2) * r, y: Math.sin((n / 24) * Math.PI * 2) * r })), 0.03, z, 0.008);
      if (i % 2) { add(knob(0.17, 0.01), k.yellow, face); add(knob(0.125, 0.03), k.steel, face); }
      else { add([block(0, 0, 0, 0.42, 0.24, 0.05, 0.02)], dark, face); add([-0.12, 0, 0.12].map((x) => block(x, 0, 0.03, 0.06, 0.16, 0.02, 0.008)), k.mid, face); }
      side.add(face);
      if (i % 2 === 0 && i !== 4) { // a flap folded out, as on the ground
        const flap = new T.Group();
        flap.position.set(0, 0.62, 1.28); flap.rotation.x = -Math.PI / 2 + 0.12;
        add([plate(P([-0.4, -0.72], [0.4, -0.72], [0.44, -0.66], [0.44, 0], [-0.44, 0], [-0.44, -0.66]), 0.07, 0, 0.015)], skin, flap);
        add(Array.from({ length: 5 }, (_, n) => block(0, -0.12 - n * 0.12, 0.04, 0.66, 0.05, 0.02, 0.006)), dark, flap);
        side.add(flap);
      }
      base.add(side);
    }
    group.add(base);

    // The turntable and the block it all stands on.
    add(post([[0, 1.24], [0.62, 1.24], [0.78, 1.2], [0.8, 1.16], [0.8, 0.62], [0, 0.62]]), dark, head);
    add(post([[0.79, 1.2], [0.815, 1.19], [0.815, 1.14], [0.79, 1.13]]), k.steel, head);
    add([block(0, 1.36, 0, 1.36, 0.26, 0.92, 0.03), block(0, 1.36, 0.47, 0.5, 0.16, 0.05, 0.015)], skin, head);
    add([block(-0.46, 1.42, 0.465, 0.24, 0.035, 0.02, 0.004), block(0.46, 1.42, 0.465, 0.24, 0.035, 0.02, 0.004)], k.yellow, head);
    add(Array.from({ length: 5 }, (_, i) => block(-0.16 + i * 0.08, 1.36, 0.5, 0.03, 0.1, 0.02, 0.004)), k.black, head);

    // The yoke. Its plates are cut lying flat and then stood up, so their edges wear the way the others do.
    const cheek = P([-0.4, 0], [0.4, 0], [0.5, 0.24], [0.5, 1.02], [0.44, 1.26], [0.3, 1.45], [0.1, 1.54], [-0.1, 1.54], [-0.3, 1.45], [-0.44, 1.26], [-0.5, 1.02], [-0.5, 0.24]);
    const inset = P([-0.36, 0.42], [0.36, 0.42], [0.36, 1.02], [0.3, 1.22], [0.12, 1.36], [-0.12, 1.36], [-0.3, 1.22], [-0.36, 1.02]);
    for (const s of [-1, 1]) {
      const side = new T.Group();
      side.position.set(s * 0.6, 1.48, 0); side.rotation.y = (s * Math.PI) / 2;
      add(plate(cheek, 0.2, 0, 0.045), skin, side);
      add(plate(inset, 0.05, 0.11, 0.015), dark, side);
      add([block(0, 0.66, 0.135, 0.74, 0.035, 0.012, 0), block(0, 0.6, 0.135, 0.74, 0.035, 0.012, 0), block(0.1, 0.94, 0.135, 0.1, 0.03, 0.02, 0.004), block(-0.2, 0.47, 0.135, 0.1, 0.03, 0.02, 0.004)], k.yellow, side);
      add([block(0, 0.2, 0.1, 0.5, 0.24, 0.1, 0.04)], dark, side);
      const mark = add(plate(P([-0.09, 0.08], [0, -0.09], [0.09, 0.08]), 0.012, 0.142, 0), k.yellow, side);
      mark.position.y = 1.18;
      add([block(0, 0, 0, 0.16, 0.18, 0.3, 0.03)], k.steel, side).position.set(0, 1.14, -0.12); // what the gun hangs on
      head.add(side);
      // The edge that faces you.
      add([block(s * 0.6, 2.05, 0.5, 0.13, 0.5, 0.05, 0.015)], dark, head);
      add([block(s * 0.6, 2.05, 0.53, 0.06, 0.1, 0.02, 0.006), block(s * 0.6, 1.72, 0.5, 0.05, 0.24, 0.03, 0.006)], k.yellow, head);
    }
    add([block(0, 1.55, 0, 1.1, 0.16, 0.7, 0.03)], skin, head);
    const name = stencil('A/MG-43', 0.42, 0.11, '#d8dccf');
    name.position.set(0, 1.56, 0.356);
    head.add(name);
    group.add(head);

    // The gun: receiver, a box of ammunition under it, and the barrel out in front.
    gun.position.y = GUN.up;
    add([block(0, 0, -0.05, 0.3, 0.3, 0.95, 0.04), block(0, 0.02, 0.45, 0.2, 0.2, 0.12, 0.03), block(0, -0.02, -0.72, 0.16, 0.14, 0.6, 0.02), block(0, -0.12, -0.95, 0.12, 0.07, 1, 0.015)], dark, slide);
    add([block(0, 0.02, 0.515, 0.12, 0.12, 0.03, 0.01), pipe([[-0.5, 0], [-0.5, 0.058], [-2, 0.05], [-2, 0.068], [-2.15, 0.068], [-2.15, 0.03], [-2.08, 0]], 0, 0.05), pipe([[-0.5, 0], [-0.5, 0.045], [-1.9, 0.045], [-1.9, 0]], 0, -0.1)], k.steel, slide);
    add([block(0, 0.22, 0.05, 0.12, 0.14, 0.3, 0.02), block(0, 0.32, 0.05, 0.17, 0.08, 0.2, 0.02)], k.mid, slide); // the sight
    add(plate(P([-0.055, -0.03], [0.055, -0.03], [0.055, 0.03], [-0.055, 0.03]), 0.01, 0.158, 0), new T.MeshBasicMaterial({ color: new T.Color(0.25, 2.2, 0.35) }), slide).position.y = 0.32;
    add([block(0.02, -0.42, -0.1, 0.3, 0.52, 0.42, 0.03)], k.mid, gun);
    add([block(0.02, -0.42, 0.115, 0.2, 0.34, 0.02, 0.008)], dark, gun);
    add(Array.from({ length: 6 }, (_, i) => pipe([[-0.16, 0.02], [0.04, 0.02], [0.05, 0]], 0.24 - i * 0.012, -0.2 + i * 0.05, 8)), k.brass, gun);
    this.muzzle.position.set(0, 0.05, -GUN.out);
    slide.add(this.muzzle);
    gun.add(slide);
    head.add(gun);
    k.brass.side = T.DoubleSide;
  }

  /** The same model in three shapes, for somewhere else: what stands on the floor, what turns on it, and the gun that tips, each around its own zero. */
  shapes(): { foot: T.BufferGeometry; yoke: T.BufferGeometry; gun: T.BufferGeometry } {
    this.pose(1, 0, 0, 0);
    const one = (root: T.Object3D, without?: T.Object3D) => { const b = new Batch(), back = root.matrixWorld.clone().invert(), go = (o: T.Object3D) => { if (o === without) return; if (o instanceof T.Mesh) { const coat = coatOf(o.material) ?? (o.material.map ? null : { hex: 0x46ff60, glow: 2 }); if (coat) b.add(coat, o.geometry.clone().applyMatrix4(back.clone().multiply(o.matrixWorld))); } o.children.forEach(go); }; go(root); return b.build(); };
    return { foot: one(this.group, this.head), yoke: one(this.head, this.gun), gun: one(this.gun) };
  }
  /** `out` is 0 folded away and 1 standing. The gun looks along `yaw` and `pitch`, in radians. */
  pose(out: number, yaw: number, pitch: number, dt: number): void {
    this.head.position.y = -DOWN * (1 - out);
    this.head.rotation.y = yaw;
    this.gun.rotation.x = pitch;
    this.kick *= Math.exp(-dt * 26);
    this.slide.position.z = this.kick * 0.16;
    this.group.updateMatrixWorld(true);
  }
  recoil(): void { this.kick = 1; }
}
