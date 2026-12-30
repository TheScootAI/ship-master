import * as T from 'three/webgpu';
import { BELTS, LINKS, ODDS, OPENS, type FeedRun, type Toss } from '../game/feed';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { board, down } from './depot';
import { drum, rod } from './emplacement';
import { ball, bare, bend, chance } from './fillings';
import { block, stencil } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

// The bench where the Maxigun gets its thousand rounds, seen from above. One unit is one link of five rounds, y is up, and the belt lies flat:
// it comes out of the wall at the top of the picture, runs down past whoever fills it, and goes in under the hood of the backpack.

const { mouth: MOUTH, each: EACH } = BELTS.maxigun;
const GAP = 1 / EACH; // from one round to the next
const ROUND = { r: 0.089, back: -0.62, tip: 0.66 };
/** The middle of the belt on its way down, and the arc along it: a table with a spot for every step. */
const WAY = (() => {
  const curve = new T.CatmullRomCurve3([[0.55, -9], [0.5, -7], [0.36, -5], [0.02, -3], [0.05, -0.9], [0.62, 1.3], [1.14, 3.2], [1.28, 4.6], [1.28, 7]].map(([x, z]) => new T.Vector3(x, 0, z))), p = curve.getSpacedPoints(800), long = curve.getLength();
  return { p, step: long / 800, from: p.findIndex((q) => q.z >= -4.95) };
})();
/** Where the belt is after `s` links, and how far it is turned there: 0 is straight at whoever looks at it. */
export function lane(s: number, out = { x: 0, z: 0, turn: 0 }): { x: number; z: number; turn: number } {
  const k = Math.max(0, Math.min(WAY.p.length - 2.001, WAY.from + s / WAY.step)), i = Math.floor(k), a = WAY.p[i], b = WAY.p[i + 1];
  out.x = a.x + (b.x - a.x) * (k - i); out.z = a.z + (b.z - a.z) * (k - i); out.turn = Math.atan2(b.x - a.x, b.z - a.z);
  return out;
}
const END = lane(MOUTH);
/** The backpack on its straps: a box that the belt runs into, and behind it the drum with its round side up. */
const PACK = { x: 1.28, box: END.z + 0.32, long: 1.05, wide: 0.98, r: 1.5, drum: END.z + 0.32 + 1.05 + 1.12, high: 0.78 };
/** Where the rounds come from: two chutes side by side, from somewhere below the picture up to the belt. Everything on them rolls. */
const CHUTE = { x: -2.12, y: 0.13, z: 0.55, turn: 0.07, rise: 0.1, apart: 1.42, long: 9.6, shown: 46 };
const ROLLS = 0.19; // seconds until the next five are where the last five were
const FLIES = 0.13, LATE = 0.018; // seconds from the chute to the belt, and how much later each round of the five sets off
const CREW = { x: -2.45, z: -6.1, size: 4.1, table: 0.97 };
const LEVER = { x: -1.12, y: 0.1, z: -5.3, long: 1.15 };
const GUN = { x: 3.02, z: 0.2 };
const PITCH = 1; // how far down the camera looks
const EMPTY = new T.Color(0.5, 1.7, 2.1), RED = new T.Color(1.8, 0.05, 0.03);
const BRASS: Coat = { hex: 0xe0a63c, rough: 0.24, metal: 0.8 }, COPPER: Coat = { hex: 0xc4622c, rough: 0.26, metal: 0.75 };
const STEEL: Coat = { hex: 0xaab2b4, rough: 0.28, metal: 0.9 }, BLACK: Coat = { hex: 0x1c2022, rough: 0.5, metal: 0.45 }, SKIN: Coat = { hex: 0x4d5148, rough: 0.48, metal: 0.35, worn: 0.35 }, YELLOW: Coat = { hex: 0xe0b21c, rough: 0.55, metal: 0.15 };

/** Where a round in one of the two chutes lies, `back` rounds from the front. */
function queue(row: number, back: number): { x: number; y: number; z: number } {
  const far = back * GAP, side = (row - 0.5) * CHUTE.apart, c = Math.cos(CHUTE.turn), s = Math.sin(CHUTE.turn);
  return { x: CHUTE.x + s * far + c * side, y: CHUTE.y + CHUTE.rise * far, z: CHUTE.z + c * far - s * side };
}

export class GunBench {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(22, 1, 2, 90);
  readonly monitorCamera = new T.PerspectiveCamera(22, 0.82 / 0.56, 2, 90);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private coat = coating(false);
  private rounds: T.InstancedMesh; private clips: T.InstancedMesh; private lights: T.InstancedMesh; private crosses: T.InstancedMesh; private odds: T.InstancedMesh[]; private coil: T.InstancedMesh;
  /** The backpack and its gun: they leave together. */
  private kit = new T.Group(); private rotor = new T.Group(); private cover = new T.Group(); private hooks = new T.Group(); private barrels = new T.Group(); private lamp: T.Mesh;
  private lever = new T.Group(); private needle!: T.Mesh;
  private crew: { body: T.Group; person: Person; face: Face };
  private sparks: Bits;
  private alarm = new T.PointLight(0xff3a1c, 0, 7, 1.3);
  private run: FeedRun | null = null; private last = 0; private jolt = 0; private spun = 0; private wound = 0; private dial = 0; private landed = new Set<number>();
  private spots: { c: T.PerspectiveCamera; at: T.Vector3 }[] = [];
  private lettered = false;

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x07090b); scene.fog = new T.Fog(0x0a0d10, 30, 52);
    scene.environment = reflections(); scene.environmentIntensity = 0.85;
    scene.add(new T.HemisphereLight(0xc4d2de, 0x4a3826, 0.62));
    const key = new T.DirectionalLight(0xffe2b8, 3.4); key.position.set(-6, 16, -4); key.target.position.set(0, 0, 0.4);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.025; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 8, bottom: -8, near: 4, far: 34 });
    const front = new T.DirectionalLight(0xffdcae, 1.05); front.position.set(3, 8, 12);
    const cold = new T.PointLight(0x6fb4ff, 30, 14, 1.4); cold.position.set(4.6, 3.6, -3);
    const warm = new T.PointLight(0xffc07a, 46, 18, 1.4); warm.position.set(-1.6, 6.2, -7.4);
    const lit = new T.PointLight(0xffdcb0, 95, 11, 1.5); lit.position.set(-0.7, 4.6, -2.7); // for whoever is at the throttle, and for the board
    this.alarm.position.set(PACK.x, 2, PACK.box - 0.5);
    scene.add(key, key.target, front, cold, warm, lit, this.alarm, this.kit);
    this.buildBench();

    const many = (g: T.BufferGeometry, n: number, m: T.Material = this.coat, shade = true) => { const o = new T.InstancedMesh(g, m, n); o.castShadow = shade; o.receiveShadow = shade; o.frustumCulled = false; o.count = 0; scene.add(o); return o; };
    this.rounds = many(round(), 200); this.clips = many(clip(), 18); this.odds = [crayons(), hotdog(), carrots()].map((g) => many(g, 8));
    this.lights = many(frame(), 18, new T.MeshBasicMaterial({ color: 0xffffff }), false); this.lights.setColorAt(0, EMPTY);
    this.crosses = many(cross(), 8, new T.MeshBasicMaterial({ color: RED }), false);
    this.makeGun(); ({ coil: this.coil, lamp: this.lamp } = this.makePack()); this.makeControls();

    const person = new Person(2, true), face = new Face(0x1c1512, true, 2), body = new T.Group(); person.head.add(face.group); person.bare(); body.add(person.body);
    body.scale.setScalar(CREW.size); body.position.set(CREW.x, -CREW.table * CREW.size, CREW.z); body.rotation.y = Math.PI - 0.12; scene.add(body); this.crew = { body, person, face };
    this.sparks = new Bits(new T.SphereGeometry(0.035, 6, 4), new T.MeshBasicMaterial({ color: new T.Color(4, 2.6, 0.7) }), 90, (o, b) => o.scale.multiplyScalar(Math.max(0, 1 - b.age / b.life)));
    scene.add(this.sparks.mesh);
  }

  private add(b: Batch, to: T.Object3D = this.scene): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = true; to.add(m); return m; }

  private buildBench(): void {
    const b = new Batch();
    b.add({ hex: 0x4e5862, tile: 'floor', rough: 0.5, metal: 0.4, scale: 2.4 }, block(0, -0.32, 2.3, 16, 0.4, 16, 0.02));
    b.add({ hex: 0x2a3034, rough: 0.5, metal: 0.5 }, block(0, -0.4, -5.78, 16, 0.5, 0.16, 0.04)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.55 }, block(0, -0.1, -5.62, 16, 0.09, 0.2, 0.01));
    // The bed of the belt: a trough of black rubber between two bright rails, all the way to the hood.
    const at: number[] = [], q = lane(0), N = 60, edge = (s: number, off: number): [number, number] => { lane(s, q); return [q.x + Math.cos(q.turn) * off, q.z - Math.sin(q.turn) * off]; };
    for (let i = 0; i < N; i++) { const s = -2 + ((MOUTH + 2.6) * i) / N, e = -2 + ((MOUTH + 2.6) * (i + 1)) / N, [a, c, d, f] = [edge(s, -0.82), edge(s, 0.82), edge(e, -0.82), edge(e, 0.82)]; for (const [x, z] of [a, d, c, c, d, f]) at.push(x, -0.102, z); }
    const bed = new T.BufferGeometry(); bed.setAttribute('position', new T.Float32BufferAttribute(at, 3)); bed.computeVertexNormals(); b.add({ hex: 0x0e1112, rough: 0.95, metal: 0, tile: 'ribs', scale: 0.45 }, bed);
    for (const off of [-0.84, 0.84]) b.add(STEEL, bend(Array.from({ length: 24 }, (_, i) => { const [x, z] = edge(-2 + ((MOUTH + 2.3) * i) / 23, off); return [x, -0.03, z]; }), 0.045, 7, 120));
    for (let i = 0; i < 9; i++) for (const off of [-0.98, 0.98]) { const [x, z] = edge(0.6 + i, off); b.add({ hex: 0x343b3f, rough: 0.45, metal: 0.6 }, block(0, 0, 0, 0.26, 0.12, 0.2, 0.02).rotateY(q.turn).translate(x, -0.09, z)); b.add(STEEL, bare(new T.CylinderGeometry(0.045, 0.045, 0.05, 6)).translate(x, -0.02, z)); }
    // Where it comes in: a hatch in the wall under a yellow hood.
    const h = lane(-0.35); b.add(YELLOW, block(h.x, 0.62, h.z - 0.35, 2.15, 0.16, 0.9, 0.04), block(h.x - 0.96, 0.25, h.z - 0.35, 0.16, 0.9, 0.9, 0.03), block(h.x + 1, 0.25, h.z - 0.35, 0.16, 0.9, 0.9, 0.03)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.4 }, block(h.x, 0.62, h.z + 0.12, 2.17, 0.17, 0.06, 0.01));
    // The two chutes: rollers between yellow walls, with a stop at the end.
    const { long, apart } = CHUTE, from = -0.16, half = apart + 0.02, mid = from + long / 2, on = (g: T.BufferGeometry) => g.rotateX(-Math.atan(CHUTE.rise)).rotateY(CHUTE.turn).translate(CHUTE.x, CHUTE.y, CHUTE.z);
    b.add({ hex: 0x15191b, rough: 0.7, metal: 0.3 }, on(block(0, -0.16, mid, half * 2, 0.05, long, 0.01)));
    b.add({ hex: 0x2b3236, rough: 0.6, metal: 0.5 }, ...[-1, 1].flatMap((s) => [-0.38, 0.38].map((x) => on(block(s * apart / 2 + x, -0.115, mid, 0.09, 0.05, long, 0.01)))));
    b.add({ hex: 0xc9971a, rough: 0.5, metal: 0.2 }, ...[-1, 0, 1].map((s) => on(block(s * half, 0.02, mid, s ? 0.08 : 0.06, 0.34, long, 0.02)))); b.add({ ...YELLOW, tile: 'hazard', scale: 0.4 }, on(block(0, -0.02, from, half * 2 + 0.08, 0.26, 0.07, 0.02)));
    b.add({ hex: 0x343b3f, rough: 0.45, metal: 0.6 }, ...[0.3, 2.6, 4.9].flatMap((z) => [-1, 1].map((s) => on(block(s * (half + 0.05), -0.2, z, 0.12, 0.5, 0.18, 0.02)))));
    // The cradle that the gun rests in.
    b.add({ hex: 0x5a3f26, rough: 0.75, metal: 0 }, block(GUN.x, 0, GUN.z - 1.55, 1.05, 0.3, 0.3, 0.03), block(GUN.x, 0, GUN.z + 1.05, 1.3, 0.3, 0.3, 0.03)); b.add({ hex: 0x2a2523, rough: 0.95, tile: 'cloth', scale: 0.5 }, block(GUN.x, -0.1, GUN.z - 0.2, 1.42, 0.05, 6.2, 0.02));
    // Behind it: a wall with pipes, lockers and a lamp.
    b.add({ hex: 0x47505a, tile: 'wall', rough: 0.7, metal: 0.25, scale: 3 }, block(0, 2, -9, 18, 16, 0.3, 0.02)); b.add({ hex: 0x252d31, rough: 0.5, metal: 0.5 }, block(-3.9, 2, -8.7, 0.7, 16, 0.5, 0.05), block(0.35, 2, -8.7, 0.6, 16, 0.5, 0.05));
    b.add({ hex: 0x8a5a34, rough: 0.35, metal: 0.8 }, rod([-0.5, -4, -8.6], [-0.5, 9, -8.6], 0.12), rod([-0.15, -4, -8.65], [-0.15, 9, -8.65], 0.07)); b.add({ hex: 0xffdfa8, glow: 4 }, block(-2.2, 4.4, -8.75, 2.4, 0.2, 0.1, 0.02));
    this.add(b);
  }

  /** The gun itself: six bright barrels, a fat motor, and the saw grip at the back. It points away from whoever works here. */
  private makeGun(): void {
    const g = new T.Group(), b = new Batch(), turning = new Batch(), along = (steps: [number, number][], n = 28) => drum(steps.map(([z, r]) => [r, z] as [number, number]), n).rotateX(-Math.PI / 2); // through [how far ahead, radius] steps
    const dark: Coat = { hex: 0x33383a, rough: 0.42, metal: 0.55, worn: 0.35 };
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, x = 0.24 * Math.cos(a), y = 0.24 * Math.sin(a); turning.add({ hex: 0xd3d9dc, rough: 0.2, metal: 0.9 }, along([[0, 0.085], [3.35, 0.085]], 14).translate(x, y, 0)); turning.add({ hex: 0x0a0b0b, rough: 0.9 }, along([[3.35, 0.06], [3.36, 0]], 12).translate(x, y, 0)); turning.add(dark, along([[-0.1, 0.12], [0.4, 0.12], [0.42, 0.085]], 14).translate(x, y, 0)); }
    turning.add(dark, along([[1.7, 0.3], [1.7, 0.39], [1.72, 0.41], [1.9, 0.41], [1.92, 0.39], [1.92, 0.3]]), along([[2.5, 0.3], [2.5, 0.39], [2.52, 0.41], [2.7, 0.41], [2.72, 0.39], [2.72, 0.3]]), along([[3.02, 0.1], [3.02, 0.38], [3.05, 0.4], [3.3, 0.4], [3.33, 0.37], [3.33, 0.1]]));
    turning.add(STEEL, ...[0, 1, 2].map((i) => block(0, 0.42, -3.18, 0.1, 0.06, 0.16, 0.02).rotateZ((i / 3) * Math.PI * 2))); // so that the turning shows
    this.add(turning, this.barrels); this.barrels.position.z = -0.6;
    b.add(dark, along([[-1.75, 0], [-1.75, 0.36], [-1.7, 0.42], [-1.2, 0.42], [-1.15, 0.5], [0.3, 0.5], [0.35, 0.45], [0.6, 0.45], [0.65, 0.4], [0.65, 0.1]], 36)); b.add({ ...dark, hex: 0x23282a }, along([[-0.9, 0.5], [-0.9, 0.53], [-0.78, 0.53], [-0.78, 0.5]], 36), along([[-0.1, 0.5], [-0.1, 0.53], [0.02, 0.53], [0.02, 0.5]], 36));
    b.add({ ...dark, hex: 0x3d4345 }, along([[-0.7, 0.05], [-0.7, 0.27], [-0.66, 0.3], [0.5, 0.3], [0.54, 0.27], [0.54, 0.05]], 24).translate(-0.42, 0.18, 0), block(0.1, 0.52, 0.15, 0.5, 0.2, 0.9, 0.04), block(0.1, 0.56, 1.1, 0.24, 0.14, 1.1, 0.03));
    b.add(BLACK, bend([[0, 0.05, 1.6], [0, 0.2, 2.2], [0, 0.22, 2.75], [0, 0.1, 3.05]], 0.1, 8, 24), bend([[0, -0.1, 1.6], [0, -0.16, 2.3], [0, -0.05, 2.9], [0, 0.1, 3.05]], 0.12, 8, 24), block(0, -0.02, 2.95, 0.26, 0.34, 0.26, 0.06));
    b.add({ hex: 0xc4301c, rough: 0.45 }, bend([[0.16, 0.62, 0.4], [0.36, 0.6, 0.62], [0.42, 0.4, 0.9], [0.3, 0.36, 1.2]], 0.035, 7, 26), bend([[0.02, 0.62, 0.45], [0.22, 0.62, 0.75], [0.3, 0.46, 1.1]], 0.03, 7, 24), block(0.3, 0.52, 0.42, 0.13, 0.12, 0.22, 0.02));
    b.add(STEEL, ...[-0.15, 0.32].flatMap((x) => [-0.2, 0.5].map((z) => bare(new T.CylinderGeometry(0.035, 0.035, 0.04, 6)).translate(x, 0.63, z))));
    this.add(b, g); g.add(this.barrels); g.position.set(GUN.x, 0.62, GUN.z); this.kit.add(g);
    const skull = stencil('M-1000', 0.8, 0.2, '#d8dccf'); skull.geometry.rotateX(-Math.PI / 2).rotateY(Math.PI / 2); skull.position.set(0.1, 0.632, 1.05); g.add(skull);
    // The chute that feeds it: a ribbed hose from the hood to the gun.
    const hose = new Batch(), way = new T.CatmullRomCurve3([[PACK.x + PACK.wide - 0.1, 0.5, PACK.box + 0.5], [PACK.x + PACK.wide + 0.55, 0.62, PACK.box + 0.35], [GUN.x - 0.05, 0.6, GUN.z + 3.1 - 0.6], [GUN.x - 0.52, 0.52, GUN.z + 1.2], [GUN.x - 0.42, 0.62, GUN.z + 0.35]].map((p) => new T.Vector3(...p)));
    hose.add(BLACK, bend(way.getPoints(20).map((p) => [p.x, p.y, p.z]), 0.13, 8, 60));
    const to = new T.Vector3(0, 0, 1); hose.add({ hex: 0x596064, rough: 0.35, metal: 0.8 }, ...Array.from({ length: 26 }, (_, i) => { const p = way.getPointAt((i + 0.5) / 26), q = new T.Quaternion().setFromUnitVectors(to, way.getTangentAt((i + 0.5) / 26)); return bare(new T.TorusGeometry(0.145, 0.035, 6, 14)).applyQuaternion(q).translate(p.x, p.y, p.z); }));
    this.add(hose, this.kit);
  }

  private makePack(): { coil: T.InstancedMesh; lamp: T.Mesh } {
    const { x, box, long, wide, r, high } = PACK, z = PACK.drum, { kit, rotor, cover, hooks } = this, b = new Batch(), O = r + 0.2, mid = box + long / 2;
    // The box: open at the front, where the belt goes in, with a thick lid that hangs over a bit.
    b.add(SKIN, block(x - wide + 0.05, high / 2 - 0.15, mid + 0.15, 0.14, high, long + 0.3, 0.03), block(x + wide - 0.05, high / 2 - 0.15, mid + 0.15, 0.14, high, long + 0.3, 0.03), block(x, high - 0.06, mid + 0.2, wide * 2, 0.14, long + 0.4, 0.03));
    b.add({ ...SKIN, hex: 0x3a3e38 }, block(x, high + 0.03, box + 0.17, wide * 2 + 0.16, 0.24, 0.34, 0.05)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.3 }, block(x, high + 0.16, box + 0.17, wide * 2 - 0.1, 0.03, 0.12, 0.005));
    b.add(BLACK, ...Array.from({ length: 5 }, (_, i) => block(x + 0.42, high + 0.02, box + 0.5 + i * 0.1, 0.5, 0.05, 0.045, 0.005))); b.add({ hex: 0xb8743c, rough: 0.5, metal: 0.3 }, block(x - wide - 0.02, 0.35, box + 0.6, 0.1, 0.24, 0.3, 0.02));
    // The straps, folded under.
    b.add({ hex: 0x1b1e20, rough: 0.9, tile: 'cloth', scale: 0.4 }, bend([[x - wide, -0.02, box + 0.3], [x - wide - 0.5, 0, box + 0.55], [x - wide - 0.55, 0.02, box + 1.3], [x - wide - 0.2, 0, z - 0.7]], 0.12, 8, 30));
    // The drum, still without its cover.
    const at = (g: T.BufferGeometry) => g.translate(x, 0, z);
    b.add(SKIN, at(drum([[O - 0.12, -0.12], [O, -0.05], [O, 0.5], [O - 0.08, 0.62], [r + 0.03, 0.66], [r, 0.62], [r, 0.02]], 64))); b.add({ hex: 0x0c0e0f, rough: 0.9 }, at(down([[0, 0.02], [r + 0.01, 0.02]], 48)));
    b.add(STEEL, ...Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2 + 0.2; return at(bare(new T.CylinderGeometry(0.045, 0.045, 0.05, 6)).translate(Math.cos(a) * (r + 0.1), 0.67, Math.sin(a) * (r + 0.1))); }));
    this.add(b, kit);
    // What is in it: the belt on edge, wound around the hub, seen from above.
    const spiral: [number, number][] = []; for (let a = 0, far = 0.6; far < r - 0.1; ) { spiral.push([a, far]); a += 0.158 / far; far = 0.6 + (a / (Math.PI * 2)) * 0.205; }
    const coil = new T.InstancedMesh(this.rounds.geometry, this.coat, spiral.length), m = new T.Matrix4(), q = new T.Quaternion().setFromEuler(new T.Euler(0, 0, Math.PI / 2)), s = new T.Vector3(0.4, 0.82, 0.82); coil.receiveShadow = true; coil.frustumCulled = false;
    spiral.forEach(([a, far], i) => coil.setMatrixAt(i, m.compose(new T.Vector3(far * Math.cos(a), 0.46, far * Math.sin(a)), q, s))); rotor.add(coil);
    const hub = new Batch(); hub.add(BLACK, down([[0, 0.6], [0.42, 0.6], [0.48, 0.54], [0.48, 0.02]], 36)); hub.add(STEEL, down([[0, 0.66], [0.26, 0.66], [0.28, 0.6]], 28), ...Array.from({ length: 6 }, (_, i) => bare(new T.CylinderGeometry(0.035, 0.035, 0.05, 6)).translate(Math.cos(i * 1.047) * 0.37, 0.61, Math.sin(i * 1.047) * 0.37))); hub.add(YELLOW, block(0.36, 0.61, 0, 0.16, 0.02, 0.07, 0.004)); this.add(hub, rotor);
    rotor.position.set(x, 0, z); kit.add(rotor);
    // Its cover: a rim, four spokes, and two ribbed handles.
    const l = new Batch(); l.add(SKIN, drum([[O + 0.03, 0.42], [O + 0.05, 0.66], [O - 0.02, 0.8], [r - 0.18, 0.92], [r - 0.26, 0.9], [r - 0.26, 0.7]], 64)); l.add({ ...SKIN, hex: 0x5b6055 }, ...Array.from({ length: 4 }, (_, i) => block(0.86, 0.86, 0, 0.92, 0.14, 0.17, 0.04).rotateY((i / 4) * Math.PI * 2 + 0.785)), down([[0, 0.94], [0.44, 0.94], [0.52, 0.86], [0.52, 0.72]], 36)); l.add(STEEL, down([[0, 0.97], [0.3, 0.97], [0.32, 0.94]], 28), ...Array.from({ length: 6 }, (_, i) => bare(new T.CylinderGeometry(0.035, 0.035, 0.05, 6)).translate(Math.cos(i * 1.047) * 0.4, 0.95, Math.sin(i * 1.047) * 0.4)));
    for (const a of [0.8, 0.8 + Math.PI]) { l.add(BLACK, block(r - 0.02, 0.95, 0, 0.26, 0.16, 0.86, 0.05).rotateY(a)); l.add({ hex: 0x596064, rough: 0.4, metal: 0.7 }, ...Array.from({ length: 6 }, (_, i) => block(r - 0.02, 1.035, -0.3 + i * 0.12, 0.2, 0.02, 0.05, 0.004).rotateY(a))); }
    this.add(l, cover); cover.position.set(x, 0, z); cover.visible = false; kit.add(cover);
    // A lamp on the box that turns red over a hole.
    const lamp = new T.Mesh(new T.SphereGeometry(0.11, 18, 10), new T.MeshBasicMaterial({ color: 0x3a0d06 })); lamp.position.set(x + 0.62, high + 0.17, box + 0.17); kit.add(lamp);
    // What takes it all away.
    const k = new Batch(); for (const e of [-1, 1]) { k.add(YELLOW, block(e * (O + 0.12), 0.45, 0, 0.16, 1.3, 0.4, 0.05), block(e * (O - 0.03), -0.12, 0, 0.42, 0.14, 0.4, 0.05), block(e * (O - 0.42), 1.16, 0, 1.2, 0.16, 0.4, 0.05)); k.add(STEEL, rod([e * (O - 0.9), 1.24, 0], [e * 0.2, 2.4, 0], 0.05)); } k.add(BLACK, block(0, 2.5, 0, 0.7, 0.34, 0.5, 0.08)); k.add(STEEL, rod([0, 2.6, 0], [0, 30, 0], 0.035));
    this.add(k, hooks); hooks.position.set(x, 0, z); hooks.rotation.y = 0; hooks.visible = false; kit.add(hooks);
    const wire = new Batch(); wire.add(YELLOW, block(GUN.x, 0.62, GUN.z - 0.15, 1.24, 0.12, 0.22, 0.03), block(GUN.x, 1.24, GUN.z - 0.15, 1.24, 0.1, 0.22, 0.03), block(GUN.x - 0.6, 0.75, GUN.z - 0.15, 0.1, 1.05, 0.22, 0.03), block(GUN.x + 0.6, 0.75, GUN.z - 0.15, 0.1, 1.05, 0.22, 0.03)); wire.add(STEEL, rod([GUN.x, 1.2, GUN.z - 0.15], [GUN.x, 30, GUN.z - 0.15], 0.035)); const sling = this.add(wire, this.sling); void sling; this.sling.visible = false; kit.add(this.sling);
    return { coil, lamp };
  }
  private sling = new T.Group();

  private makeControls(): void {
    const b = new Batch(), arm = new Batch(), { x, y, z, long } = LEVER;
    // The throttle: a slotted quarter wheel with a big red knob.
    b.add({ hex: 0x343c40, rough: 0.5, metal: 0.5 }, block(x, y - 0.1, z, 1.1, 0.24, 0.55, 0.04)); b.add(YELLOW, bare(new T.CylinderGeometry(0.5, 0.5, 0.16, 32, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2)).translate(x, y, z)); b.add(BLACK, bare(new T.CylinderGeometry(0.4, 0.4, 0.18, 32, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2)).translate(x, y, z));
    arm.add(STEEL, rod([0, 0, 0], [0, long, 0], 0.055)); arm.add({ hex: 0xd02a16, rough: 0.3, metal: 0.05 }, ball(0.17, 0, long, 0, 1, 1, 1, 18)); this.add(arm, this.lever); this.lever.position.set(x, y, z); this.scene.add(this.lever);
    // The board on the right.
    b.add({ hex: 0x3a4347, rough: 0.5, metal: 0.4 }, block(2.68, 1.5, -5.9, 2.3, 3.2, 0.4, 0.07)); b.add(YELLOW, block(2.68, 3.14, -5.85, 2.3, 0.1, 0.44, 0.02));
    this.add(b);
    const n = new Batch(); n.add({ hex: 0xe23a1c, rough: 0.4, glow: 0.6 }, block(0, 0.33, 0, 0.08, 0.78, 0.05, 0.01)); n.add(BLACK, bare(new T.CylinderGeometry(0.12, 0.12, 0.1, 20).rotateX(Math.PI / 2)));
    this.needle = this.add(n); this.needle.position.set(2.68, 1.92, -5.6);
  }

  private letter(): void {
    this.lettered = true;
    const c = document.createElement('canvas'), g = c.getContext('2d')!, W = (c.width = 560), H = (c.height = 780), font = (px: number, w = 800) => `${w} ${px}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
    g.fillStyle = '#e9e2c8'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    // A dial that knows three speeds.
    const X = W / 2, Y = 300, arc = (a: number, b: number, color: string) => { g.strokeStyle = color; g.lineWidth = 42; g.beginPath(); g.arc(X, Y, 178, a, b); g.stroke(); };
    arc(Math.PI * 1.02, Math.PI * 1.34, '#4d9a3a'); arc(Math.PI * 1.34, Math.PI * 1.67, '#e0a91c'); arc(Math.PI * 1.67, Math.PI * 1.98, '#c42f1f');
    g.fillStyle = '#17150f'; for (const [t, a, px] of [['SLOW', 1.18, 58], ['FAST', 1.5, 58], ['BRRRT', 1.81, 58]] as const) { g.save(); g.font = font(px); g.translate(X + 236 * Math.cos(a * Math.PI), Y + 236 * Math.sin(a * Math.PI)); g.rotate((a - 1.5) * Math.PI); g.fillText(t, 0, 0); g.restore(); }
    // How well it has been going.
    g.fillStyle = '#23292b'; g.fillRect(22, 392, W - 44, 366); g.fillStyle = '#e6c33a'; g.font = font(56); g.fillText('DAYS SINCE THE', W / 2, 446); g.fillText('LAST CRAYON', W / 2, 516);
    g.fillStyle = '#0c0f10'; g.fillRect(W / 2 - 92, 562, 184, 176); g.fillStyle = '#ff5a36'; g.font = font(178); g.fillText('0', W / 2, 660);
    const face = new T.Mesh(new T.PlaneGeometry(2.08, 2.9), new T.MeshStandardMaterial({ map: board(c), roughness: 0.6 })); face.position.set(2.68, 1.58, -5.69); face.receiveShadow = true; this.scene.add(face);
    // A word from whoever was here before.
    const note = document.createElement('canvas'), k = note.getContext('2d')!; note.width = 480; note.height = 300; k.fillStyle = '#f3ecd2'; k.fillRect(0, 0, 480, 300); k.fillStyle = '#c9d6e4'; for (let i = 1; i < 7; i++) k.fillRect(0, i * 44, 480, 3); k.fillStyle = '#22304e'; k.textAlign = 'center'; k.font = '700 60px "Segoe Print", "Bradley Hand", "Barlow Semi Condensed", cursive'; k.fillText('Lost my crayons.', 240, 100); k.fillText('Seen them?', 226, 172); k.font = '600 46px "Segoe Print", "Bradley Hand", "Barlow Semi Condensed", cursive'; k.fillText('The night shift', 280, 244);
    const paper = new T.Mesh(new T.PlaneGeometry(1.5, 0.94).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: board(note), roughness: 0.95 })); paper.position.set(-2.4, -0.105, -1.6); paper.rotation.y = 0.13; paper.receiveShadow = true; this.scene.add(paper);
    const say = (t: string, w: number, h: number, ink: string, x: number, y: number, z: number, to: T.Object3D) => { const m = stencil(t, w, h, ink); m.geometry.rotateX(-Math.PI / 2); m.position.set(x, y, z); to.add(m); return m; };
    say('8 MM', 0.7, 0.26, '#d8dccf', PACK.x - 0.42, PACK.high + 0.02, PACK.box + 0.72, this.kit);
  }

  resize(w: number, h: number): void {
    if (this.size.w === w && this.size.h === h && this.spots.length && this.was === `${this.clear.top} ${this.clear.bottom}`) return;
    this.size = { w, h }; this.was = `${this.clear.top} ${this.clear.bottom}`;
    const { top, bottom } = this.clear, back = new T.Vector3(0, Math.sin(PITCH), Math.cos(PITCH)), up = new T.Vector3(0, Math.cos(PITCH), -Math.sin(PITCH)), v = new T.Vector3();
    // A short screen gives up some of the crew and of the drum, so that the links stay big enough for a thumb.
    const short = T.MathUtils.clamp((1.42 - (h - top - bottom) / w) / 0.25, 0, 1);
    const high = [0, 3.35 - 1.7 * short, CREW.z + 0.3], low = [0, 0.6, PACK.drum - 0.1 - 1.55 * short], sides = [[-3.55, 0, -0.6], [3.62, 0.4, 0]];
    this.spots = ([[this.camera, w / h, 1 - (2 * top) / h, (2 * bottom) / h - 1], [this.monitorCamera, 0.82 / 0.56, 1, -1]] as const).map(([c, a, hi, lo]) => {
      c.aspect = a; c.rotation.set(-PITCH, 0, 0); c.updateProjectionMatrix();
      let slide = 0; const at = new T.Vector3(), y = (q: number[]) => v.set(q[0], q[1], q[2]).project(c).y;
      for (let far = 14; far < 70; far += 0.2) {
        const tan = Math.tan((c.fov * Math.PI) / 360) * far;
        for (let i = 0; i < 4; i++) { at.copy(back).multiplyScalar(far).addScaledVector(up, slide); c.position.copy(at); c.updateMatrixWorld(); slide += ((y(high) + y(low)) / 2 - (hi + lo) / 2) * tan; }
        if (y(high) <= hi && y(low) >= lo && sides.every((q) => Math.abs(v.set(q[0], q[1], q[2]).project(c).x) <= 1)) break;
      }
      return { c, at };
    });
    this.look(0, 0);
  }
  private was = '';
  private look(dx: number, dy: number): void { for (const { c, at } of this.spots) { c.position.set(at.x + dx, at.y + dy, at.z); c.updateMatrixWorld(); } }
  /** Where a place is on the page. */
  toPage(x: number, y: number, z: number): Point { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** Where a link is on the page: its middle. */
  spot(run: FeedRun, i: number, ahead = 0): Point { const q = lane(run.at(i) + ahead); return this.toPage(q.x, 0.05, q.z); }
  /** The link under a finger, or -1. A gap is easier to hit than five good rounds, because a gap is what they are after. */
  pick(run: FeedRun, x: number, y: number): number {
    const a = lane(4), p0 = this.toPage(a.x, 0.05, a.z), wide = this.toPage(a.x + 1, 0.05, a.z).x - p0.x, tall = this.toPage(a.x, 0.05, a.z + 1).y - p0.y;
    let best = -1, least = 1;
    for (let i = run.eaten; i < LINKS && run.at(i) >= 0; i++) {
      const p = this.spot(run, i, -0.04 * run.speed), gap = run.links[i].holds !== 'good'; // a finger is a little behind what it sees
      const far = Math.hypot((x - p.x) / wide / 1.15, (y - p.y) / tall / 0.78) / (gap ? 1 : 0.55);
      if (far < least) { least = far; best = i; }
    }
    return best;
  }

  update(run: FeedRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time, { called } = run;
    if (run !== this.run) { this.run = run; this.last = t; this.jolt = this.spun = this.wound = this.dial = 0; this.landed.clear(); this.sparks.clear(); }
    const step = Math.min(0.1, Math.max(0, t - this.last)); this.last = t;
    const rolls = run.moved + 2.2 * smooth(0, 0.7, called), gone = Math.max(0, run.leaving), away = gone * gone * 9;
    this.poseBelt(run, rolls, t);
    this.rotor.rotation.y = -rolls / 1.2; this.coil.count = Math.max(0, Math.min(this.coil.instanceMatrix.count, Math.round((this.coil.instanceMatrix.count * run.loaded) / run.total)));
    // The motor that pulls the belt turns the barrels along. When it is full it gets one good spin.
    const free = called > 0.55 && called < 1.5 && run.loaded === run.total ? 1 : 0; this.wound += ((free ? 34 : run.speed * 2.6) - this.wound) * Math.min(1, step * (free ? 9 : 3)); this.spun += this.wound * step; this.barrels.rotation.z = still ? 0 : this.spun;
    const since = t - run.gapAt, bad = since < 0.7 ? 0.5 + 0.5 * Math.cos(since * 27) : 0; this.alarm.intensity = since < 0.7 ? 22 * (1 - since / 0.7) : 0; if (since < step + 0.001) this.jolt = 1;
    (this.lamp.material as T.MeshBasicMaterial).color.setRGB(0.12 + 5 * bad, 0.02 + 0.3 * bad, 0.015 + 0.1 * bad);
    // The cover, a turn to lock it, and up it all goes.
    const { cover, hooks, kit, sling } = this, falls = smooth(0.12, 0.5, called), grabs = smooth(1.45, 1.9, called);
    cover.visible = called > 0.12; cover.position.y = 9 * (1 - falls * falls); cover.rotation.y = -0.7 * (1 - smooth(1, 1.32, called)); if (called > 0.5 && called - step <= 0.5) this.jolt = 1.4;
    hooks.visible = sling.visible = called > 1.4; hooks.position.y = sling.position.y = 12 * (1 - grabs); kit.position.y = away; kit.rotation.z = still ? 0 : 0.012 * Math.sin(gone * 5) * Math.min(1, gone); kit.visible = away < 28;
    this.poseCrew(run, t, step, still);
    this.jolt *= Math.exp(-step * 9); this.sparks.update(step, 9, 0);
    const shake = still ? 0 : this.jolt * 0.05 + (free ? 0.012 : 0); this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private m = new T.Matrix4(); private q = new T.Quaternion(); private e = new T.Euler(0, 0, 0, 'YXZ'); // first it rolls, and then it lies the way the belt goes
  private p = new T.Vector3(); private s = new T.Vector3();
  private put(to: T.InstancedMesh, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, size = 1): void { if (to.count >= to.instanceMatrix.count) return; to.setMatrixAt(to.count++, this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.setScalar(size))); }
  private spotOf = { x: 0, z: 0, turn: 0 };

  private poseBelt(run: FeedRun, rolls: number, t: number): void {
    const { rounds, clips, lights, odds, spotOf: q } = this, all = [rounds, clips, lights, this.crosses, ...odds], more = rolls - run.moved;
    for (const o of all) o.count = 0;
    for (let i = -8; i < LINKS + 1; i++) {
      const s = run.at(i) + more; if (s < -0.9 || s > MOUTH + 0.75) continue;
      const l = i < 0 ? { holds: 'good' as const, at: -9, what: -1, nth: -1 } : run.links[i]; if (!l) continue; // the end of it
      lane(s, q); this.put(clips, q.x, 0, q.z, 0, q.turn);
      const { x, z, turn } = q, since = t - l.at;
      if (l.holds === 'good' || l.holds === 'dud') for (let k = 0; k < EACH; k++) {
        const flies = (since - k * LATE) / FLIES; lane(s + (2 - k) * GAP, q); // the front one goes first
        if (l.at > 0 && flies < 1) { // off the chute and into the link
          const u = Math.max(0, flies), v = u * u * (3 - 2 * u), from = queue(l.nth % 2, k);
          if (flies >= 0) this.put(rounds, from.x + (q.x - from.x) * v, from.y + (0.02 - from.y) * v + 1.2 * Math.sin(Math.PI * v), from.z + (q.z - from.z) * v, -7 * (1 - v), CHUTE.turn + (q.turn - CHUTE.turn) * v, 0.5 * Math.sin(Math.PI * v)); this.landed.delete(i);
        } else {
          const hit = since - k * LATE - FLIES, dip = l.at > 0 && hit < 0.2 ? 0.07 * Math.exp(-hit * 18) * Math.cos(hit * 40) : 0;
          this.put(rounds, q.x, 0.012 - dip, q.z, l.holds === 'dud' ? Math.PI : i * 2.4 + k, q.turn + (l.holds === 'dud' ? Math.PI : 0));
        }
      }
      if (l.holds === 'good' && l.at > 0 && since > FLIES + 2 * LATE && since < FLIES + 0.12 && !this.landed.has(i)) { this.landed.add(i); for (let k = 0; k < 8; k++) { const a = chance(i + k) * 6.3; this.sparks.add({ x: x + 1.1 * (chance(k + i * 7) - 0.5), y: 0.16, z: z + 0.8 * (chance(k * 3 + i) - 0.5), vx: 2.2 * Math.cos(a), vy: 2 + 2 * chance(k + i * 3), vz: 2.2 * Math.sin(a), life: 0.25 + 0.2 * chance(k), size: 1 }); } }
      if (l.holds === 'junk') { this.put(odds[l.what % ODDS], x, 0.02, z, 0, turn + 0.03 * Math.sin(t * 8 + i)); if (s < MOUTH) this.put(this.crosses, x, 0.75 + 0.05 * Math.sin(t * 7), z, -PITCH); }
      if (l.holds !== 'good' && s < MOUTH + 0.5 && (l.holds !== 'dud' || s > MOUTH - 2.6)) { // it says that somebody has to do something about it. Nothing points at the ones that are backwards: you have to see it
        const near = Math.max(0, Math.min(1, (s - MOUTH + 3) / 2)), beat = near > 0 ? 0.7 + 0.5 * Math.sin(t * 22) : 0.85 + 0.15 * Math.sin(t * 6 - i);
        this.put(lights, x, 0, z, 0, turn); lights.setColorAt(lights.count - 1, this.tint.copy(l.holds !== null || near > 0.4 ? RED : EMPTY).multiplyScalar(beat));
      }
    }
    this.poseChutes(run, t);
    for (const toss of run.tosses) this.poseToss(toss, t);
    for (const o of all) o.instanceMatrix.needsUpdate = true; if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
  }
  private tint = new T.Color();
  /** The rounds that wait in the two chutes. Five go, and everything behind them rolls up. */
  private poseChutes(run: FeedRun, t: number): void {
    const { takes } = run;
    for (const row of [0, 1]) {
      const gone = Math.floor((takes.length + 1 - row) / 2);
      for (let j = 0; j < CHUTE.shown; j++) {
        let back = j;
        for (let n = (gone - 1) * 2 + row; n >= 0 && t - takes[n] < 1; n -= 2) { const k = Math.max(0, Math.min(1, (t - takes[n] - 0.05 - j * 0.0035) / ROLLS)); back += EACH * (1 - k * k * (1.6 - 0.6 * k)); } // they gain speed, and stop at once
        const p = queue(row, back), me = gone * EACH + j; this.put(this.rounds, p.x + 0.05 * (chance(me * 2 + row) - 0.5), p.y, p.z, (-back * GAP) / ROUND.r, CHUTE.turn + 0.05 * (chance(me * 3 + row) - 0.5));
      }
    }
  }
  /** Away it goes, over the gun. */
  private poseToss(o: Toss, t: number): void {
    const a = t - o.at; if (a > 0.7) return;
    const q = lane(o.s, this.spotOf), { x, z, turn } = q;
    if (typeof o.what === 'number') { this.put(this.odds[o.what % ODDS], x + 10 * a, 0.2 + 8 * a - 10 * a * a, z + (chance(o.link) - 0.4) * 3 * a, a * 5, turn - a * 6, -a * 9); return; }
    for (let k = 0; k < EACH; k++) { const u = chance(o.link * 5 + k), w = chance(o.link * 3 + k * 7); this.put(this.rounds, x + (8 + 4 * u) * a, 0.1 + (6 + 3 * w) * a - 10 * a * a, z + (k - 2) * GAP + (w - 0.5) * 6 * a, a * 9 * u, turn + (o.what === 'dud' ? Math.PI : 0) + (u - 0.5) * 18 * a, a * -12 * w); }
  }

  private poseCrew(run: FeedRun, t: number, step: number, still: boolean): void {
    const { person: p, face } = this.crew, over = run.called, good = run.loaded === run.total;
    this.dial += ((over > 0 || run.waits ? -0.22 : run.gear + (run.open ? 0 : -0.22)) - this.dial) * Math.min(1, step * 7);
    const top = run.open && run.gear === 2 && !still; this.needle.rotation.z = 0.98 - this.dial * 0.98 + (top ? 0.05 * Math.sin(t * 47) : 0);
    this.lever.rotation.z = 0.62 - (this.dial + 0.22) * 0.56 + (top ? 0.02 * Math.sin(t * 53) : 0);
    if (over > 0.5) { if (good) { p.cheer(t, 2.72); p.head.rotation.x = 0.25; face.set(0.8, -0.2); } else { p.watch(t, 0, 0); p.head.rotation.y = 0.35 * Math.sin(t * 7); face.set(0.1, 0.8); } return; }
    p.attend(t, 0, 0);
    if (run.waits) { p.head.rotation.set(-0.2, 0, 0.12 * Math.sin(t * 2)); face.set(0.05, -0.4); } else { const v = run.time < OPENS ? 0 : Math.min(1, run.speed / 3.4); p.head.rotation.set(0.05 + 0.07 * v * Math.sin(t * (5 + 6 * v)), -0.2 + 0.25 * Math.sin(t * 0.8), 0); face.set(0.1 + 0.7 * v * Math.abs(Math.sin(t * 3)), 0.2 - 0.9 * v); }
    const a = this.lever.rotation.z; p.touch(0, this.p.set(LEVER.x - Math.sin(a) * LEVER.long, LEVER.y + Math.cos(a) * LEVER.long + 0.12, LEVER.z - 0.05).clone());
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const o of [this.rounds, this.clips, this.lights, this.crosses, ...this.odds]) { if (!o.count) this.put(o, 0, 0, 0); o.instanceMatrix.needsUpdate = true; }
    this.cover.visible = this.hooks.visible = this.sling.visible = true; this.sparks.add({ x: 0, y: 1, z: 0, life: 1 }); this.sparks.update(0.01, 0); this.run = null;
  }
}

/** Something round that lies across the belt, through [radius, how far to the right] steps. */
const lying = (steps: [number, number][], n: number) => drum(steps, n).rotateZ(-Math.PI / 2);
/** One round, its tip to the right: brass, and a copper nose. */
function round(): T.BufferGeometry {
  const b = new Batch(), { r, back, tip } = ROUND;
  b.add(BRASS, lying([[0.045, back + 0.012], [0.05, back], [r, back], [r + 0.004, back + 0.015], [r + 0.004, back + 0.045], [r - 0.018, back + 0.06], [r - 0.018, back + 0.085], [r, back + 0.105], [r - 0.004, 0.17], [r - 0.032, 0.27], [r - 0.033, 0.36]], 12)); b.add({ hex: 0x8a5a24, rough: 0.4, metal: 0.8 }, lying([[0, back + 0.012], [0.045, back + 0.012]].reverse() as [number, number][], 10));
  b.add(COPPER, lying([[r - 0.034, 0.36], [r - 0.034, 0.42], [r - 0.045, 0.52], [r - 0.066, 0.61], [0, tip]], 12));
  return b.build();
}
/** One link of five: black loops, and what holds them together. */
function clip(): T.BufferGeometry {
  const b = new Batch(), loop = (x: number, z: number, wide: number) => { const s = new T.Shape(), o = ROUND.r + 0.024, i = ROUND.r + 0.004; s.absarc(0, 0, o, -Math.PI - 0.5, 0.5, false); s.absarc(0, 0, i, 0.5, -Math.PI - 0.5, true); return bare(new T.ExtrudeGeometry(s, { depth: wide, bevelEnabled: false, curveSegments: 12 }).rotateY(Math.PI / 2)).translate(x, 0.012, z); };
  for (let k = 0; k < EACH; k++) { const z = (k - 2) * GAP; b.add({ hex: 0x3f474b, rough: 0.38, metal: 0.7 }, loop(-0.44, z, 0.15), loop(-0.06, z, 0.2)); b.add({ hex: 0x5b6468, rough: 0.35, metal: 0.8 }, block(-0.2, -0.05, z + GAP / 2, 0.26, 0.05, 0.1, 0.012)); }
  return b.build();
}
/** What glows around a link with nothing good in it. */
const frame = (): T.BufferGeometry => { const b = new Batch(), hw = 0.7, hl = 0.47, w = 0.05; b.add({ hex: 0xffffff }, block(0, 0.02, -hl, hw * 2, 0.03, w, 0.01), block(0, 0.02, hl, hw * 2, 0.03, w, 0.01), block(-hw, 0.02, 0, w, 0.03, hl * 2, 0.01), block(hw, 0.02, 0, w, 0.03, hl * 2, 0.01), ...Array.from({ length: EACH }, (_, k) => block(0.32, -0.06, (k - 2) * GAP, 0.42, 0.02, 0.05, 0.005))); return b.build(); };
/** What is over a thing that does not belong there. */
const cross = (): T.BufferGeometry => { const b = new Batch(); b.add({ hex: 0xffffff }, block(0, 0, 0, 0.66, 0.15, 0.05, 0.01).rotateZ(Math.PI / 4), block(0, 0, 0, 0.66, 0.15, 0.05, 0.01).rotateZ(-Math.PI / 4)); return b.build(); };
/** The night shift had lunch here. */
function crayons(): T.BufferGeometry {
  const b = new Batch(); [0xe0261c, 0x2f7de0, 0x35b03c, 0xf2c81a, 0x9a3fd0].forEach((hex, k) => { const z = (k - 2) * GAP, r = 0.088, off = (k % 2) * 0.05 - 0.02; b.add({ hex, rough: 0.7, metal: 0 }, lying([[0, -0.56], [r - 0.01, -0.56], [r - 0.01, -0.5]].map(([a, c]) => [a, c + off] as [number, number]), 12).translate(0, 0, z), lying([[r - 0.01, 0.36], [r - 0.012, 0.42], [0.035, 0.6], [0.03, 0.62], [0, 0.62]].map(([a, c]) => [a, c + off] as [number, number]), 12).translate(0, 0, z), lying([[r, -0.5], [r + 0.002, -0.49], [r + 0.002, 0.35], [r, 0.36]].map(([a, c]) => [a, c + off] as [number, number]), 12).translate(0, 0, z)); b.add({ hex: 0x15130f, rough: 0.8, metal: 0 }, ...[-0.42, 0.27].map((x) => lying([[r + 0.003, x], [r + 0.005, x + 0.01], [r + 0.005, x + 0.04], [r + 0.003, x + 0.05]].map(([a, c]) => [a, c + off] as [number, number]), 12).translate(0, 0, z))); });
  return b.build();
}
function hotdog(): T.BufferGeometry {
  const b = new Batch(), bun = { hex: 0xe0a050, rough: 0.75, metal: 0 }; for (const s of [-1, 1]) b.add(bun, bend([[-0.5, 0.06, s * 0.22], [0, 0.08, s * 0.25], [0.5, 0.06, s * 0.22]], 0.19, 12, 20), ball(0.19, -0.5, 0.06, s * 0.22, 1, 1, 1, 14), ball(0.19, 0.5, 0.06, s * 0.22, 1, 1, 1, 14));
  b.add({ hex: 0xb23a1c, rough: 0.3, metal: 0 }, bend([[-0.68, 0.2, 0], [0, 0.17, 0], [0.68, 0.2, 0]], 0.14, 12, 22), ball(0.14, -0.68, 0.2, 0), ball(0.14, 0.68, 0.2, 0)); b.add({ hex: 0xffcf1a, rough: 0.35, metal: 0 }, bend(Array.from({ length: 15 }, (_, i) => [-0.56 + i * 0.08, 0.325, i % 2 ? 0.06 : -0.06]), 0.032, 7, 70));
  return b.build();
}
function carrots(): T.BufferGeometry {
  const b = new Batch(); [-0.27, 0.02, 0.29].forEach((z, k) => { const g = (h: T.BufferGeometry) => h.rotateY((k - 1) * 0.09).translate(0, 0.05, z); b.add({ hex: 0xf07818, rough: 0.55, metal: 0 }, g(lying([[0, -0.46], [0.09, -0.45], [0.135, -0.38], [0.12, -0.05], [0.07, 0.4], [0.025, 0.62], [0, 0.66]], 14))); b.add({ hex: 0xb04e0a, rough: 0.7, metal: 0 }, ...[-0.2, 0.06, 0.27].map((x, i) => g(lying([[0.128 - i * 0.022, x], [0.13 - i * 0.022, x + 0.012]], 14)))); b.add({ hex: 0x3f9a2c, rough: 0.7, metal: 0 }, ...[-0.09, 0, 0.1].map((s) => g(bend([[-0.44, 0, 0], [-0.6, 0.04, s * 0.7], [-0.78, 0.05 + 0.03 * k, s * 1.3]], 0.03, 6, 8)))); });
  return b.build();
}
