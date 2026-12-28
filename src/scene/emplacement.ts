import * as T from 'three/webgpu';
import { positionWorld, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from '../game/parts';
import { bare } from './fillings';
import { block, finish, patches, plate, stencil, type Kit } from './gear';
import { smooth } from './planet';

// The two guns that somebody sits in, and the shaft they leave the ship through. Life size, feet of the gun at y 0, and it points at -z.

const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
/** Round, standing up, through [radius, height] steps. */
export const drum = (steps: [number, number][], sides = 40) => bare(new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides));
/** Round, pointing down the barrel, through [how far ahead, radius] steps. */
const barrel = (steps: [number, number][], x: number, y: number, sides = 20) => bare(new T.LatheGeometry(steps.map(([z, r]) => new T.Vector2(r, z)), sides).rotateX(-Math.PI / 2).translate(x, y, 0));
/** A round bar from one place to another. */
export const rod = (a: number[], b: number[], r: number, sides = 12) => {
  const from = new T.Vector3(...a), way = new T.Vector3(...b).sub(from), g = bare(new T.CylinderGeometry(r, r, way.length(), sides));
  return g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.clone().normalize())).translate(from.x + way.x / 2, from.y + way.y / 2, from.z + way.z / 2);
};
const eight = (low: number, high: number, h: number, y: number) => bare(new T.CylinderGeometry(high, low, h, 8).rotateY(Math.PI / 8)).translate(0, y + h / 2, 0);

export type Gun = 'hmg' | 'antitank';
/** Where the hands of whoever pushes the HMG around are: this far from its middle, and this high. */
export const POLE = { from: 0.75, to: 2, up: 1.06 };
/** Where the seat is, as seen from the turntable. */
export const SEAT = { up: 0.44, back: 0.42 };
/** The deck of the turntable. */
const DECK = 0.44, AXIS = 1.28; // and how high the barrels are

/** A gun with a seat, a shield and a very stiff bearing. */
export class Emplacement {
  readonly group = new T.Group();
  /** All that turns. */
  readonly head = new T.Group();
  /** All that tips up and down. */
  readonly cradle = new T.Group();
  readonly muzzles: T.Object3D[] = [];
  private slides: T.Group[] = [];
  private kicks: number[] = [];

  constructor(kind: Gun, k: Kit) {
    const { group, head, cradle } = this, hmg = kind === 'hmg';
    const skin = finish(0x3b4145, { rough: 0.58, metal: 0.25, worn: 0.8, bare: 0xaab3b7 }), dark = finish(0x23282b, { rough: 0.55, metal: 0.4, worn: 0.85, bare: 0x8d969a });
    const add = (list: T.BufferGeometry[], m: T.Material, to: T.Object3D) => { const o = new T.Mesh(mergeGeometries(list)!, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };

    // The foot: eight sides that lean in, each with a yellow frame, as on everything that folds out of a pod.
    add([eight(1.12, 0.94, 0.26, 0.02), eight(1.16, 1.16, 0.05, 0)], dark, group);
    add([drum([[0.92, 0.27], [0.92, 0.33], [0.88, 0.36], [0.6, 0.36]]), ...Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return bare(new T.CylinderGeometry(0.022, 0.022, 0.03, 6)).translate(Math.cos(a) * 0.9, 0.35, Math.sin(a) * 0.9); })], k.steel, group);
    const yellow: T.BufferGeometry[] = [], lamps: T.BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, put = (g: T.BufferGeometry) => g.rotateX(-0.6).translate(0, 0.15, 0.958).rotateY(a);
      yellow.push(put(plate(P([-0.3, -0.1], [0.3, -0.1], [0.26, 0.1], [-0.26, 0.1]), 0.02, 0.012, 0.004, [P([-0.26, -0.07], [0.26, -0.07], [0.225, 0.07], [-0.225, 0.07])])));
      (i % 2 ? lamps : yellow).push(put(block(0, 0, 0.012, i % 2 ? 0.2 : 0.1, 0.05, 0.02, 0.006)));
    }
    add(yellow, k.yellow, group); add(lamps, new T.MeshBasicMaterial({ color: new T.Color(1.7, 1.1, 0.3) }), group).castShadow = false;

    // What turns: a round deck with a toothed edge, and on it the seat and the post for the gun.
    head.position.y = 0;
    add([drum([[0, DECK], [0.8, DECK], [0.84, DECK - 0.02], [0.84, 0.37], [0, 0.37]])], skin, head);
    add([...Array.from({ length: 30 }, (_, i) => block(0, DECK - 0.035, 0.85, 0.06, 0.05, 0.03, 0.006).rotateY((i / 30) * Math.PI * 2))], k.steel, head);
    add([drum([[0.79, DECK + 0.004], [0.79, DECK + 0.008], [0.73, DECK + 0.008], [0.73, DECK + 0.004]])], k.yellow, head);
    add([block(0, DECK + 0.05, SEAT.back + 0.02, 0.3, 0.1, 0.3, 0.02), block(0, DECK + 0.25, SEAT.back - 0.1, 0.1, 0.4, 0.12, 0.02), // seat post
      plate(P([-0.2, 0], [0.2, 0], [0.24, 0.26], [0.17, 0.4], [-0.17, 0.4], [-0.24, 0.26]), 0.07, SEAT.back + 0.2, 0.025).translate(0, DECK + 0.22, 0)], dark, head);
    add([block(0, DECK + 0.06, SEAT.back + 0.02, 0.4, 0.09, 0.36, 0.035), plate(P([-0.15, 0.05], [0.15, 0.05], [0.18, 0.25], [0.12, 0.34], [-0.12, 0.34], [-0.18, 0.25]), 0.05, SEAT.back + 0.155, 0.02).translate(0, DECK + 0.22, 0)], k.rubber, head);
    // The yoke: two cheeks with the gun between them.
    const cheek = P([-0.2, 0], [0.2, 0], [0.24, 0.3], [0.17, 0.82], [0.07, 0.94], [-0.07, 0.94], [-0.17, 0.82], [-0.24, 0.3]);
    for (const s of [-1, 1]) add([plate(cheek, 0.07, 0, 0.018).rotateY(Math.PI / 2).translate(s * 0.3, DECK, -0.22)], skin, head);
    add([block(0, DECK + 0.09, -0.22, 0.6, 0.16, 0.5, 0.03)], dark, head);
    add([-1, 1].flatMap((s) => [bare(new T.CylinderGeometry(0.085, 0.085, 0.05, 20).rotateZ(Math.PI / 2)).translate(s * 0.35, AXIS, -0.22)]), k.steel, head);

    // The shield, in two halves that lean away from each other. Its shape is the one on the stratagem's icon.
    const wing = P([0.03, -0.62], [0.52, -0.62], [0.78, -0.4], [0.84, -0.02], [0.72, 0.3], [0.44, 0.52], [0.03, 0.56]), inner = P([0.12, -0.5], [0.48, -0.5], [0.68, -0.32], [0.73, -0.02], [0.62, 0.22], [0.4, 0.4], [0.12, 0.43]);
    const flip = (o: Point[]) => o.map((p) => ({ x: -p.x, y: p.y })).reverse();
    for (const s of [-1, 1]) {
      const half = new T.Group(), side = (o: Point[]) => (s > 0 ? o : flip(o));
      half.position.set(s * 0.2, AXIS - 0.02, -0.62); half.rotation.set(-0.12, s * -0.3, 0);
      add([plate(side(wing), 0.055, 0, 0.018)], skin, half);
      add([plate(side(inner), 0.03, -0.035, 0.01), plate(side(inner), 0.03, 0.035, 0.01)], dark, half);
      add([0.26, 0.18].map((y) => block(s * 0.4, y, 0.056, 0.4 - (y - 0.18), 0.028, 0.012, 0.003)).concat([0.26, 0.18].map((y) => block(s * 0.4, y, -0.056, 0.4 - (y - 0.18), 0.028, 0.012, 0.003)), [plate(side(P([0.14, -0.44], [0.24, -0.44], [0.14, -0.3])), 0.012, 0.054, 0)]), k.yellow, half);
      add([block(s * 0.36, -0.12, 0.06, 0.3, 0.16, 0.03, 0.01), ...[[0.1, 0.48], [0.72, 0.16], [0.76, -0.3], [0.1, -0.56]].map(([x, y]) => bare(new T.CylinderGeometry(0.022, 0.022, 0.08, 8).rotateX(Math.PI / 2)).translate(s * x, y, 0))], k.steel, half);
      head.add(half);
      add([rod([s * 0.3, DECK + 0.5, -0.4], [s * 0.5, AXIS - 0.1, -0.6], 0.025, 8), rod([s * 0.3, DECK + 0.2, -0.4], [s * 0.42, AXIS - 0.5, -0.6], 0.025, 8)], k.steel, head);
    }

    cradle.position.set(0, AXIS, -0.22); head.add(cradle);
    const guns: T.Group[] = [];
    if (hmg) {
      add([block(0, 0, 0.02, 0.5, 0.18, 0.5, 0.03)], dark, cradle);
      for (const s of [-1, 1]) { // each with a jacket full of holes, and a drum of its own
        const g = new T.Group(); cradle.add(g); guns.push(g);
        add([block(s * 0.15, 0.03, 0.05, 0.17, 0.21, 0.72, 0.025), barrel([[-0.3, 0], [-0.3, 0.07], [-0.95, 0.07], [-0.98, 0.05], [-1, 0]].map(([z, r]) => [-z, r]), s * 0.15, 0.04)], dark, g);
        add([barrel([[0.95, 0.03], [1.42, 0.03], [1.42, 0.048], [1.56, 0.05], [1.58, 0.03], [1.5, 0]], s * 0.15, 0.04), ...[0.42, 0.56, 0.7, 0.84].map((z) => barrel([[z, 0.071], [z + 0.012, 0.078], [z + 0.03, 0.078], [z + 0.042, 0.071]], s * 0.15, 0.04))], k.steel, g);
        add(Array.from({ length: 15 }, (_, i) => bare(new T.SphereGeometry(0.022, 8, 6)).scale(1, 1, 1.5).translate(s * 0.15 + Math.cos((i % 3) * 1.05 + 0.52) * 0.064, 0.04 + Math.sin((i % 3) * 1.05 + 0.52) * 0.064, -0.42 - Math.floor(i / 3) * 0.12)), k.black, g);
        add([bare(new T.CylinderGeometry(0.17, 0.17, 0.2, 24).rotateX(Math.PI / 2)).translate(s * 0.36, -0.06, 0.12)], k.olive, cradle);
        add([bare(new T.TorusGeometry(0.172, 0.012, 6, 28)).translate(s * 0.36, -0.06, 0.05), bare(new T.TorusGeometry(0.172, 0.012, 6, 28)).translate(s * 0.36, -0.06, 0.19), block(s * 0.36, -0.06, 0.225, 0.18, 0.03, 0.02, 0.006)], k.yellow, cradle);
        add(Array.from({ length: 5 }, (_, i) => barrel([[-0.07, 0.013], [0.05, 0.013], [0.08, 0]], s * (0.3 - i * 0.03), 0.1 + i * 0.006, 8).translate(0, 0, 0.1)), k.brass, cradle);
        const m = new T.Object3D(); m.position.set(s * 0.15, 0.04, -1.6); g.add(m); this.muzzles.push(m);
      }
      const name = stencil('E/MG-101', 0.34, 0.09, '#d8dccf'); name.position.set(0, DECK + 0.1, 0.032); head.add(name);
      // The poles that somebody pushes it around by. They come off when it goes.
      add([rod([0, POLE.up - 0.35, POLE.from - 0.15], [0, POLE.up, POLE.from + 0.35], 0.05), rod([0, POLE.up, POLE.from + 0.3], [0, POLE.up, POLE.to], 0.048)], k.yellow, this.pole);
      add([rod([0, POLE.up, 1.32], [0, POLE.up, POLE.to - 0.02], 0.058), bare(new T.SphereGeometry(0.075, 14, 10)).translate(0, POLE.up, POLE.to)], k.rubber, this.pole);
      add([rod([-0.18, DECK, 0.7], [0, POLE.up - 0.22, 0.7], 0.022, 8), rod([0.18, DECK, 0.7], [0, POLE.up - 0.22, 0.7], 0.022, 8)], k.steel, this.pole);
      head.add(this.pole);
    } else {
      const g = new T.Group(); cradle.add(g); guns.push(g);
      add([block(0, 0, 0.1, 0.36, 0.34, 0.62, 0.04), barrel([[0.2, 0.13], [0.8, 0.12], [0.84, 0.1], [0.84, 0]], 0, 0)], dark, g);
      add([barrel([[0.8, 0.085], [2.02, 0.07], [2.04, 0.115], [2.36, 0.115], [2.38, 0.1], [2.38, 0.06], [2.2, 0]], 0, 0), ...[-1, 1].map((s) => barrel([[0.1, 0], [0.1, 0.045], [0.95, 0.045], [0.97, 0.03], [0.97, 0]], s * 0.13, 0.17))], k.steel, g);
      add([barrel([[1.15, 0.088], [1.15, 0.094], [1.3, 0.093], [1.3, 0.085]], 0, 0), barrel([[1.4, 0.084], [1.4, 0.09], [1.46, 0.09], [1.46, 0.083]], 0, 0)], k.yellow, g);
      add([2.1, 2.2, 2.3].map((z) => block(0, 0, -z, 0.236, 0.09, 0.045, 0.01)), k.black, g);
      // The arm that loads it, which looks as if it would rather not.
      add([rod([0.32, -0.5, 0.35], [0.46, 0.1, 0.42], 0.02, 8), rod([0.46, 0.1, 0.42], [0.2, 0.22, 0.4], 0.016, 8), rod([0.4, -0.2, 0.36], [0.36, 0.12, 0.42], 0.009, 6)], k.steel, cradle);
      add([bare(new T.SphereGeometry(0.035, 10, 8)).translate(0.46, 0.1, 0.42), block(0.2, 0.2, 0.4, 0.1, 0.05, 0.2, 0.01)], k.orange, cradle);
      add([block(-0.55, DECK + 0.2 - AXIS, 0.35, 0.3, 0.4, 0.42, 0.025)], k.olive, cradle);
      add([0, 1, 2, 3].map((i) => drum([[0, 0], [0.05, 0], [0.05, 0.2], [0.035, 0.26], [0, 0.34]], 14).translate(-0.62 + (i % 2) * 0.14, DECK + 0.34 - AXIS, 0.25 + Math.floor(i / 2) * 0.17)), k.brass, cradle);
      const m = new T.Object3D(); m.position.set(0, 0, -2.38); g.add(m); this.muzzles.push(m);
      const name = stencil('E/AT-12', 0.34, 0.09, '#d8dccf'); name.position.set(0, DECK + 0.1, 0.032); head.add(name);
    }
    // Two handles and a sight.
    add([-1, 1].flatMap((s) => [rod([s * 0.13, -0.02, 0.3], [s * 0.17, 0, 0.44], 0.014, 8)]), k.steel, cradle);
    add([-1, 1].map((s) => rod([s * 0.17, -0.06, 0.44], [s * 0.17, 0.06, 0.44], 0.02, 10)), k.rubber, cradle);
    add([block(0, 0.22, -0.05, 0.05, 0.12, 0.08, 0.01), bare(new T.TorusGeometry(0.06, 0.008, 6, 24)).translate(0, 0.33, -0.05)], k.dark, cradle);
    this.slides = guns; this.kicks = guns.map(() => 0);
    group.add(head);
  }
  readonly pole = new T.Group();

  /** The gun looks `aim` radians to the right of -z. */
  pose(aim: number, tip: number, dt: number): void {
    this.head.rotation.y = -aim; this.cradle.rotation.x = tip;
    this.slides.forEach((g, i) => { this.kicks[i] *= Math.exp(-dt * 24); g.position.z = this.kicks[i] * 0.1; });
  }
  recoil(i: number): void { this.kicks[i % this.kicks.length] = 1; }
}

/** The hole in the floor that a gun leaves through: a lit tube, a steel edge, and what comes back up when it is gone. */
export class Shaft {
  readonly group = new T.Group();
  private blast = uniform(0);
  private age = uniform(0);
  private smoke: T.Mesh;
  constructor(readonly r: number, k: Kit, deep = 7) {
    const tube = new T.MeshBasicNodeMaterial({ side: T.BackSide }), y = positionWorld.y;
    tube.colorNode = vec3(0.03, 0.034, 0.036).add(vec3(1.5, 0.95, 0.25).mul(smoothstep(0.035, 0.02, y.div(0.6).fract().sub(0.5).abs().mul(0.6))).mul(0.6)).mul(smoothstep(-6, 0, y)).add(vec3(5, 1.5, 0.3).mul(this.blast).mul(smoothstep(-0.2, -3.4, y).add(0.008)));
    this.group.add(new T.Mesh(new T.CylinderGeometry(r, r, deep, 48, 1, true).translate(0, -deep / 2, 0), tube));
    const lip = new T.Mesh(drum([[r - 0.01, -0.08], [r - 0.01, 0.025], [r + 0.06, 0.025], [r + 0.075, 0]], 56), k.steel); lip.receiveShadow = true; this.group.add(lip);
    const puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), f = uv().sub(0.5).mul(2), since = this.age, curl = patches(f.mul(vec2(0.5, 0.42)).add(vec2(0.2, since.mul(-0.22)))).mul(0.6).add(patches(f.mul(1.3).add(vec2(0, since.mul(-0.4)))).mul(0.4));
    puff.colorNode = vec3(0.34, 0.33, 0.31).mul(curl.mul(0.8).add(0.35)).add(vec3(1.7, 0.6, 0.14).mul(since.mul(-4).exp()));
    puff.opacityNode = smoothstep(1, 0.25, f.mul(vec2(1, 1.1)).length().add(curl.oneMinus().mul(0.5))).mul(smoothstep(0, 0.1, since)).mul(since.mul(-1.5).exp()).mul(0.95);
    this.smoke = new T.Mesh(new T.PlaneGeometry(1, 1), puff); this.smoke.renderOrder = 8; this.smoke.visible = false; this.group.add(this.smoke);
  }
  /** `gone` seconds since it left, or less than 0. Returns how far down the gun is by now, in meters. */
  update(gone: number, camera: T.Camera): number {
    const g = Math.max(0, gone);
    this.blast.value = smooth(0, 0.08, g) * Math.exp(-g * 2.6); this.age.value = g;
    this.smoke.visible = g > 0 && g < 4.5; this.smoke.quaternion.copy(camera.quaternion);
    this.smoke.position.set(0, 0.5 + g * 1.1, 0.2); this.smoke.scale.set(this.r * 2.6 + g * 2.2, this.r * 2.2 + g * 2.4, 1);
    return gone > 0 ? g * g * 9 : 0;
  }
  /** 0 to 1: how much the whole room shakes. */
  get shakes(): number { return this.blast.value; }
  show(): void { this.smoke.visible = true; }
}
