import * as T from 'three/webgpu';
import { mx_noise_float, positionLocal, sin, smoothstep, time, uniform, uv, vec3 } from 'three/tsl';
import { BLAST, CHARGES, DUCK, FLIES, FLUSH, FOOT, HAMMER, HIT, OPENS, RINGS, SHUTS, UNLOCKS, WALKS, type BellRun } from '../game/bell';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, rod } from './emplacement';
import { ball, bare, bend, chance, Puffs } from './fillings';
import { block, plate, stencil } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

// The crew's own fair, in a corner of the hangar. One meter is one unit, the floor is at zero. The strength tester stands in the
// middle, he swings from the left, the barrel comes through the door on the right, and the pod waits further to the right, out of
// the picture until it is needed.

const FROM = 9, EYE = 2.1;
/** What has to be in the picture: during the tests, and for the packing. */
const FAIR = { x: 0.02, half: 1.36, low: -0.12, high: 4.72 }, PACK = { x: 1.46, half: 1.13, low: -0.1, high: 2.5 };
const TOWER = { x: 0.2, z: -0.55, half: 0.37, top: 4.0 }, PAD = { x: 0.2, y: 0.5, z: 0.2 }, LOW = 0.86, HIGH = 3.74; // how high the puck is at nothing and right under the bell
const BELL = 4.02, CEILING = 4.62, WALL = -1.6, DOOR = { x: 1.05, half: 0.47, high: 2.15 };
const MAN = { x: -0.8, z: 0.2, turn: -2.0 }, BARREL = { x: 1.0, z: 0.75, r: 0.27, top: 0.9 }, BEHIND = 0.8; // how far the one who pushes is behind the barrel
const POD = { x: 1.95, z: 0.12, r: 0.53, open: 0.98 }, ROWS = [1.5, 1.23, 0.96, 0.69, 0.42], COLUMN = 0.31, BOARD = 0.1;
/** The hammer: from the end of its handle to the middle of its head, and half of that head. */
const LONG = 0.95, HEAD = 0.2, FACE = HEAD + 0.02;
const DARK: Coat = { hex: 0x23272a, rough: 0.48, metal: 0.45, worn: 0.3 }, IRON: Coat = { hex: 0x3a3d3f, rough: 0.42, metal: 0.55, worn: 0.7 }, RED: Coat = { hex: 0xb3231a, rough: 0.45, metal: 0.1, worn: 0.4 }, YELLOW: Coat = { hex: 0xe0b21c, rough: 0.5, metal: 0.15 }, STEEL: Coat = { hex: 0x98a1a4, rough: 0.3, metal: 0.85 }, CREAM: Coat = { hex: 0xeadfc2, rough: 0.7, metal: 0 }, CHROME: Coat = { hex: 0xdfe4e6, rough: 0.14, metal: 0.95, worn: 0 }, WOOD: Coat = { hex: 0x6e4526, rough: 0.7, metal: 0 };
const BLUE: Coat = { hex: 0x2f78b4, rough: 0.45, metal: 0.2 };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Z = V(0, 0, 1), DEG = Math.PI / 180;
const SPARES = 16, ALL = CHARGES + 1 + SPARES; // what goes into the pod, the one on the hammer, and what is seen in the barrel

interface One { body: T.Group; person: Person; face: Face }
/** Where the end of the handle is, and which way the handle points, in degrees from the right. */
interface Grip { x: number; y: number; a: number }
const REST: Grip = { x: -0.69, y: 1.02, a: -20 }, LOWERED: Grip = { x: -0.66, y: 1.0, a: 62 }, RAISED: Grip = { x: -0.72, y: 1.57, a: 117 }, SHOWN: Grip = { x: -0.6, y: 0.94, a: 50 }, FOOTED: Grip = { x: -0.62, y: 1.13, a: -68 }, PROUD: Grip = { x: -0.62, y: 0.92, a: 82 };
const between = (p: Grip, q: Grip, k: number): Grip => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, a: p.a + (q.a - p.a) * k });

export class Midway {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(24, 1, 1, 60);
  readonly monitorCamera = new T.PerspectiveCamera(24, 0.82 / 0.56, 1, 60);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 160 };
  /** Where a finger holds a charge, on the page. */
  carry: Point | null = null;
  private size = { w: 1, h: 1 };
  private coat = coating(false);
  private puck = new T.Group(); private bell = new T.Group(); private burst = new T.Group(); private hole = new T.Group(); private zero: T.Mesh[] = []; private one: T.Mesh[] = [];
  private hammer = new T.Group(); private barrel = new T.Group(); private duck = new T.Group(); private seat = new T.Group(); private water = new T.Group(); private puddle!: T.Mesh; private flow = uniform(0);
  private pod = new T.Group(); private door = new T.Group();
  private charges: T.InstancedMesh; private frames!: T.InstancedMesh; private ghost!: T.Mesh; private bulbs: T.InstancedMesh;
  private hint = uniform(0); private beam = uniform(0);
  private man: One; private mate: One;
  private flash = new T.PointLight(0xffa040, 0, 10, 1.3); private above = new T.PointLight(0xcfe4ff, 0, 5, 1.4);
  private puffs = new Puffs(150); private sparks: Bits; private scraps: Bits;
  private run: BellRun | null = null; private last = 0; private jolt = 0; private banged = false; private rung = false; private gone = false; private thud = -1; private from = V(); private lettered = false; private home = V();
  private frame = { ...FAIR };

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x050608); scene.fog = new T.Fog(0x0b0c0e, 14, 34);
    scene.environment = reflections(); scene.environmentIntensity = 0.5;
    scene.add(new T.HemisphereLight(0xb4c0d6, 0x5a3820, 0.6));
    const key = new T.DirectionalLight(0xffdcae, 3.1); key.position.set(-3, 7.6, 7); key.target.position.set(0.5, 1.6, -0.2);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -2.6, right: 2.8, top: 3.4, bottom: -2.6, near: 3, far: 17 });
    const warm = new T.PointLight(0xffa850, 5.5, 5, 1.5); warm.position.set(-1.1, 2.75, -0.5);
    const cold = new T.PointLight(0x6fa8e0, 7, 6, 1.5); cold.position.set(2.4, 3.1, -0.7);
    this.flash.position.set(PAD.x, 0.9, 0.9); this.above.position.set(TOWER.x, CEILING - 0.35, TOWER.z + 0.3);
    scene.add(key, key.target, warm, cold, this.flash, this.above);
    this.buildRoom(); this.buildTower(); this.buildHammer(); this.buildBarrel(); this.buildPod();
    this.bulbs = this.makeBulbs();
    const cap = new Batch(); cap.add(YELLOW, block(0.014, 0, 0, 0.028, 0.17, 0.17, 0.01), ...[0, 1, 2, 3].map((k) => block(-0.045, 0.077, 0, 0.1, 0.018, 0.075, 0.006).rotateX((k * Math.PI) / 2)));
    cap.add(DARK, drum([[0, 0.012], [0.05, 0.012], [0.054, 0.004], [0.054, 0]], 24).rotateZ(-Math.PI / 2).translate(0.028, 0, 0)); cap.add({ hex: 0xff4a20, glow: 3 }, ball(0.011, 0.041, 0, 0, 0.5)); cap.add({ hex: 0x17150f, rough: 0.7 }, ...[-1, 1].map((s) => block(0.029, s * 0.071, 0, 0.003, 0.012, 0.14, 0.001)));
    this.charges = new T.InstancedMesh(cap.build(), this.coat, ALL); this.charges.castShadow = this.charges.receiveShadow = true; this.charges.frustumCulled = false; scene.add(this.charges);

    const one = (i: number, hair: number, tash: boolean, vest: boolean): One => { const person = new Person(i, vest), face = new Face(hair, tash, i % 4, 1.2), body = new T.Group(); person.head.add(face.group); body.rotation.order = 'YXZ'; body.add(person.body); scene.add(body); return { body, person, face }; };
    this.man = one(1, 0x2a1810, true, false); this.mate = one(2, 0x17120f, false, true);  this.mate.face.set(0.1, 0); // it has no mouth until it is told what to do with it
    const lit = (r: number, g: number, b: number) => new T.MeshBasicMaterial({ color: new T.Color(r, g, b) });
    this.sparks = new Bits(new T.BoxGeometry(0.012, 0.05, 0.012), lit(4, 1.9, 0.4), 90, (o, b) => { o.rotation.z = Math.atan2(-b.vx, b.vy); o.scale.multiplyScalar(Math.max(0, 1 - b.age / b.life)); });
    this.scraps = new Bits(new T.BoxGeometry(0.07, 0.012, 0.05), new T.MeshStandardMaterial({ color: 0xaab0b2, metalness: 0.8, roughness: 0.35 }), 26, (o, b) => o.rotation.set(b.age * b.spin, b.age * b.spin * 0.7, b.spin)); this.scraps.mesh.castShadow = true;
    scene.add(this.sparks.mesh, this.scraps.mesh, this.puffs.mesh);
  }

  private add(b: Batch, to: T.Object3D = this.scene, shade = true): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = shade; to.add(m); return m; }

  private buildRoom(): void {
    const b = new Batch(), W = 4.2, wall: Coat = { hex: 0x474e54, tile: 'wall', rough: 0.62, metal: 0.3, scale: 0.85 }, D = DOOR, left = D.x - D.half, right = D.x + D.half;
    b.add({ hex: 0x596369, tile: 'floor', rough: 0.42, metal: 0.4, scale: 0.8 }, block(0, -0.05, 1.6, 2 * W, 0.1, 6.4, 0));
    b.add(wall, block((left - W) / 2, 2.4, WALL - 0.1, left + W, 4.9, 0.2, 0.01), block((right + W) / 2, 2.4, WALL - 0.1, W - right, 4.9, 0.2, 0.01), block(D.x, (D.high + 4.85) / 2, WALL - 0.1, 2 * D.half, 4.85 - D.high, 0.2, 0.01));
    // A low ceiling with beams, for a machine that nobody ever expected to work. It throws no shadow: the lamp of the room is above it.
    const c = new Batch(); c.add({ hex: 0x4a5055, tile: 'wall', rough: 0.6, metal: 0.35, scale: 0.6 }, block(0, CEILING + 0.05, 0.4, 2 * W, 0.1, 4.2, 0)); c.add({ hex: 0x2b3338, rough: 0.5, metal: 0.5 }, ...[-1.9, 1.35, 3.3].map((x) => block(x, CEILING - 0.05, 0.4, 0.14, 0.12, 4.2, 0.02))); this.add(c, this.scene, false);
    // The door on the right, and what is behind it.
    for (const s of [-1, 1]) b.add({ ...YELLOW, tile: 'hazard', scale: 0.25 }, block(D.x + s * (D.half + 0.05), D.high / 2, WALL + 0.03, 0.1, D.high, 0.1, 0.01)); b.add(DARK, block(D.x, D.high + 0.07, WALL + 0.05, 2 * D.half + 0.3, 0.14, 0.16, 0.03));
    b.add({ hex: 0x5b646a, tile: 'wall', rough: 0.6, metal: 0.35, scale: 0.8 }, ...[-1, 1].map((s) => block(D.x + s * (D.half + 0.15), 1.2, WALL - 2, 0.1, 2.5, 4, 0)), block(D.x, 1.2, WALL - 4, 1.4, 2.5, 0.1, 0), block(D.x, 2.4, WALL - 2, 1.4, 0.1, 4, 0)); b.add({ hex: 0x4e575c, tile: 'grate', rough: 0.5, metal: 0.5, scale: 0.5 }, block(D.x, -0.05, WALL - 2, 1.4, 0.1, 4.2, 0));
    b.add({ hex: 0xffcf8c, glow: 4 }, ...[-1, -2.4].map((z) => block(D.x, 2.33, WALL + z, 0.6, 0.03, 0.1, 0.006)));
    // The booth: a counter, two shelves of prizes that nobody has won yet, and an awning.
    const from = -2.6, to = -0.24, mid = (from + to) / 2, wide = to - from; b.add({ ...RED, hex: 0x7c1f18, tile: 'cloth', scale: 0.2, rough: 0.9 }, block(mid, 1.55, WALL + 0.02, wide, 1.9, 0.03, 0)); b.add(WOOD, block(mid, 0.93, WALL + 0.24, wide, 0.06, 0.5, 0.01), ...[1.42, 1.95].map((y) => block(mid, y, WALL + 0.15, wide, 0.035, 0.27, 0.006)), ...[from, to].map((x) => block(x, 1.45, WALL + 0.16, 0.06, 2.9, 0.3, 0.01)));
    for (let i = 0; i < 12; i++) b.add(i % 2 ? CREAM : RED, block(from + ((i + 0.5) * wide) / 12, 0.46, WALL + 0.46, wide / 12, 0.9, 0.03, 0));
    const strips = 14; for (let i = 0; i < strips; i++) { const x = from - 0.05 + ((i + 0.5) * (wide + 0.1)) / strips, w = (wide + 0.1) / strips, c: Coat = { ...(i % 2 ? CREAM : RED), rough: 0.85, metal: 0, tile: 'cloth', scale: 0.2 }; b.add(c, block(0, 0, 0.31, w, 0.02, 0.66, 0).rotateX(0.55).translate(x, 2.85, WALL + 0.02), block(x, 2.44, WALL + 0.575, w, 0.14, 0.016, 0), bare(new T.CylinderGeometry(w / 2, w / 2, 0.016, 18, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2)).translate(x, 2.37, WALL + 0.575)); }
    for (let i = 0; i < 9; i++) duck(b, from + 0.2 + i * 0.26, 1.97, WALL + 0.17, 0.75 + 0.15 * chance(i), 0.5 * (chance(i + 9) - 0.5)); for (let i = 0; i < 6; i++) bug(b, from + 0.24 + i * 0.4, 1.44, WALL + 0.17, i % 3);
    // Lamps on strings, and flags on another one.
    const string = (a: number[], c: number[], sag: number) => { const at = (k: number) => [a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k - sag * 4 * k * (1 - k), a[2] + (c[2] - a[2]) * k]; b.add(DARK, bend([0, 0.25, 0.5, 0.75, 1].map(at), 0.007, 5, 24)); return at; };
    for (const [a, c, sag, n] of [[[-2.7, 4.35, -1.1], [TOWER.x - 0.3, 4.3, -0.75], 0.42, 12], [[TOWER.x + 0.3, 4.3, -0.75], [3.2, 4.4, -1.1], 0.45, 12]] as const) { const at = string([...a], [...c], sag); for (let i = 1; i < n; i++) { const [x, y, z] = at(i / n); b.add(DARK, bare(new T.CylinderGeometry(0.014, 0.014, 0.03, 8)).translate(x, y - 0.012, z)); b.add({ hex: [0xffc46a, 0xff8a5a, 0xffe2a0][i % 3], glow: 5 }, ball(0.03, x, y - 0.052, z, 1, 1.15)); } }
    for (const [a, c, n] of [[[-2.7, 3.9, -1.3], [TOWER.x - 0.32, 3.72, -0.9], 11], [[TOWER.x + 0.32, 3.72, -0.9], [3.2, 3.9, -1.3], 11]] as const) { const at = string([...a], [...c], 0.15); for (let i = 0; i < n; i++) { const [x, y, z] = at((i + 0.5) / n), w = 0.085; b.add({ hex: [0xe0b21c, 0x2b5c8a, 0xb3231a, 0xeadfc2][i % 4], rough: 0.9, metal: 0, tile: 'cloth', scale: 0.15 }, plate([{ x: x - w, y }, { x, y: y - 0.2 }, { x: x + w, y }], 0.006, z, 0)); } }
    // How often it has been won, over the door; a poster; and the hatch of the pod.
    b.add(DARK, block(D.x + 0.05, 2.84, WALL + 0.03, 0.76, 0.78, 0.06, 0.02), block(-1.0, 3.17, WALL + 0.12, 1.3, 0.48, 0.06, 0.02)); b.add(CREAM, block(D.x + 0.05, 2.84, WALL + 0.065, 0.69, 0.7, 0.02, 0.006)); b.add({ ...CREAM, hex: 0xa89c7e }, block(-1.0, 3.17, WALL + 0.155, 1.22, 0.41, 0.02, 0.006)); b.add({ hex: 0xcfd0cc, rough: 0.9, metal: 0 }, block(0, 0, 0, 1.1, 0.2, 0.008, 0).rotateZ(0.045).translate(-0.98, 3.075, WALL + 0.175)); b.add({ hex: 0x1a1710, rough: 0.9, metal: 0 }, block(0, 0, 0, 1.06, 0.024, 0.006, 0).rotateZ(-0.03).translate(-1.0, 3.28, WALL + 0.175)); b.add({ hex: 0xc9b27a, rough: 0.9, metal: 0 }, ...[-1, 1].map((k) => block(0, 0, 0, 0.13, 0.045, 0.006, 0).rotateZ(k * 0.7).translate(-0.98 + k * 0.54, 3.15 + k * 0.025, WALL + 0.183))); b.add({ ...YELLOW, tile: 'hazard', scale: 0.25 }, drum([[POD.r + 0.08, 0], [POD.r + 0.08, 0.012], [POD.r + 0.24, 0.012], [POD.r + 0.26, 0]], 48).translate(POD.x, 0, POD.z)); b.add({ hex: 0x070809, rough: 1, metal: 0 }, drum([[0, 0.008], [POD.r + 0.09, 0.008]], 40).translate(POD.x, 0, POD.z));
    b.add(DARK, ...[2.75, 3.3].flatMap((x) => [0.36, 1.06].map((y) => block(x, y, WALL + 0.35, 0.5, 0.66, 0.6, 0.03))));
    this.add(b);

    // Where the puck went: a ragged hole in the ceiling, seen from below, and the light of the deck above.
    const h = new Batch(); h.add({ hex: 0xbfe0ff, glow: 5 }, bare(new T.CircleGeometry(0.2, 22).rotateX(Math.PI / 2)).translate(0, -0.006, 0));
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + 0.3 * chance(i), s = 0.1 + 0.07 * chance(i + 4); h.add({ ...IRON, hex: 0x565d61 }, plate([{ x: -0.08, y: 0 }, { x: 0.08, y: 0 }, { x: 0.02, y: -s }], 0.012, 0, 0).rotateX(0.75 + 0.4 * chance(i + 2)).translate(0, 0, 0.21).rotateY(a)); }
    this.add(h, this.hole, false); this.hole.position.set(TOWER.x, CEILING, TOWER.z + 0.12); this.scene.add(this.hole);
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), q = uv(); m.colorNode = vec3(0.5, 0.68, 0.9); m.opacityNode = this.beam.mul(q.y.pow(1.6)).mul(smoothstep(0, 0.35, q.x).mul(smoothstep(1, 0.65, q.x))).mul(0.4);
    const ray = new T.Mesh(new T.PlaneGeometry(1, 1).translate(0, -0.5, 0), m), p = ray.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (p.getY(i) < -0.5 ? 1.2 : 0.38)); ray.scale.y = 3.4; ray.position.set(TOWER.x, CEILING, TOWER.z + 0.3); ray.renderOrder = 6; this.scene.add(ray);
  }

  private buildTower(): void {
    const b = new Batch(), { x, z, half, top } = TOWER;
    b.add(RED, block(x, (top + 0.3) / 2, z, 2 * half, top - 0.3, 0.14, 0.015)); b.add({ ...YELLOW, worn: 0.4 }, ...[-1, 1].map((s) => block(x + s * (half + 0.025), (top + 0.3) / 2, z + 0.02, 0.09, top - 0.24, 0.17, 0.02)));
    b.add(DARK, block(x, 0.17, z + 0.1, 1.02, 0.34, 0.6, 0.03), block(x, (LOW + HIGH) / 2 - 0.02, z + 0.08, 0.075, HIGH - LOW + 0.2, 0.02, 0.003)); b.add(STEEL, ...[-1, 1].map((s) => rod([x + s * 0.045, 0.6, z + 0.095], [x + s * 0.045, HIGH + 0.12, z + 0.095], 0.011, 8)));
    // What is hit: a rubber pad on a lever that goes in under the puck.
    b.add(RED, block(x, 0.3, (z + PAD.z) / 2 + 0.1, 0.2, 0.12, PAD.z - z, 0.02)); b.add(YELLOW, block(x, 0.05, PAD.z - 0.08, 0.62, 0.1, 0.66, 0.02)); b.add(STEEL, drum([[0.085, 0.09], [0.085, 0.36]], 24).translate(x, 0, PAD.z)); b.add({ hex: 0x17191a, rough: 0.9, metal: 0 }, drum([[0, PAD.y], [0.12, PAD.y], [0.135, PAD.y - 0.012], [0.135, 0.37], [0, 0.37]], 30).translate(x, 0, PAD.z));
    b.add(STEEL, rod([x, top - 0.02, z], [x, BELL + 0.02, z], 0.03, 12)); this.add(b);
    const p = new Batch(); p.add({ hex: 0xffd24a, glow: 0.7, metal: 0.3 }, block(0, 0, 0, 0.17, 0.07, 0.05, 0.012)); p.add(RED, block(0, 0.05, 0, 0.1, 0.035, 0.045, 0.01)); p.add(STEEL, ball(0.03, 0, 0.08, 0)); this.add(p, this.puck); this.scene.add(this.puck); this.puck.position.set(x, LOW, z + 0.125);

    const dome: [number, number][] = [[0.27, 0], [0.275, 0.012], [0.262, 0.03], [0.245, 0.09], [0.205, 0.155], [0.14, 0.205], [0.06, 0.228], [0, 0.232]], s = new Batch(); s.add(CHROME, drum(dome, 48), drum([[0, 0.2], [0.24, 0.05], [0.255, 0]], 40)); s.add(DARK, drum([[0, 0.262], [0.03, 0.258], [0.034, 0.225]], 16)); this.add(s, this.bell);
    // And afterwards: what is left of the rim, and the rest of it bent up and out.
    const t = new Batch(); t.add(CHROME, drum(dome.slice(0, 4), 48), drum([[0.23, 0.09], [0.25, 0.02], [0.262, 0]], 40)); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2 * chance(i), w = 0.085, l = 0.13 + 0.09 * chance(i + 3); t.add(CHROME, plate([{ x: -w, y: 0 }, { x: w, y: 0 }, { x: 0.03, y: l * 0.75 }, { x: -0.01, y: l }], 0.01, 0, 0).rotateX(0.35 + 0.5 * chance(i + 6)).translate(0, 0.085, 0.235).rotateY(a)); }
    this.add(t, this.burst); for (const g of [this.bell, this.burst]) { g.position.set(x, BELL, z + 0.06); this.scene.add(g); }
  }

  private makeBulbs(): T.InstancedMesh {
    const n = 15, m = new T.InstancedMesh(new T.SphereGeometry(0.026, 12, 9), new T.MeshBasicMaterial(), 2 * n), o = new T.Object3D();
    for (let i = 0; i < 2 * n; i++) { o.position.set(TOWER.x + (i < n ? -1 : 1) * (TOWER.half + 0.025), LOW + ((i % n) * (HIGH + 0.12 - LOW)) / (n - 1), TOWER.z + 0.115); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, new T.Color(1, 1, 1)); }
    m.frustumCulled = false; this.scene.add(m); return m;
  }

  /** Its handle goes up from the origin, and what it hits with is on the right. */
  private hammerParts(): Batch {
    const b = new Batch(), r = 0.075, eight = Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) / 8) * Math.PI * 2; return { x: Math.cos(a) * r * 1.082, y: Math.sin(a) * r * 1.082 }; });
    b.add(YELLOW, drum([[0, 0], [0.022, 0], [0.025, 0.004], [0.025, 0.02]], 20)); b.add({ hex: 0x17191a, rough: 0.85, metal: 0.05, tile: 'ribs', scale: 0.03 }, drum([[0.026, 0.02], [0.026, 0.35], [0.019, 0.385]], 20)); b.add(IRON, drum([[0.018, 0.38], [0.018, 0.64]], 8)); b.add(STEEL, ...[0.41, 0.43].map((y) => rod([-0.024, y, 0], [0.024, y, 0], 0.005, 8)));
    const ribs: [number, number][] = Array.from({ length: 23 }, (_, i) => [i % 2 ? 0.0185 : 0.025, 0.63 + i * 0.0085]); b.add({ hex: 0x1b1e20, rough: 0.8, metal: 0.1 }, drum(ribs, 20));
    b.add(IRON, plate([{ x: -0.024, y: 0.81 }, { x: 0.024, y: 0.81 }, { x: 0.065, y: 0.85 }, { x: 0.065, y: 0.885 }, { x: -0.065, y: 0.885 }, { x: -0.065, y: 0.85 }], 0.06, 0, 0.006), plate(eight, 2 * HEAD, 0, 0.012).rotateY(Math.PI / 2).translate(0, LONG, 0));
    b.add(STEEL, ...[[0, 0.835], [-0.04, 0.862], [0.04, 0.862]].map(([x, y]) => ball(0.006, x, y, 0.034))); for (const s of [-1, 1]) { b.add(DARK, block(-0.02, LONG, s * (r + 0.001), 0.2, 0.05, 0.006, 0.002)); b.add(YELLOW, block(-0.02, LONG + 0.004, s * (r + 0.005), 0.044, 0.03, 0.004, 0.001), block(-0.02, LONG - 0.014, s * (r + 0.005), 0.026, 0.014, 0.004, 0.001)); b.add(DARK, ...[-1, 1].map((k) => block(-0.02 + k * 0.01, LONG + 0.002, s * (r + 0.008), 0.01, 0.01, 0.002, 0))); }
    return b;
  }
  private buildHammer(): void { this.add(this.hammerParts(), this.hammer); this.scene.add(this.hammer); }

  private buildBarrel(): void {
    const b = new Batch(), { r, top } = BARREL; b.add({ hex: 0x6a7f3a, rough: 0.5, metal: 0.25, worn: 0.6 }, drum([[0, 0.14], [r - 0.01, 0.14], [r, 0.16], [r, 0.36], [r + 0.012, 0.375], [r, 0.39], [r, 0.65], [r + 0.012, 0.665], [r, 0.68], [r, top - 0.02], [r + 0.014, top - 0.008], [r + 0.012, top + 0.006], [r - 0.012, top], [r - 0.016, 0.7]], 44)); b.add({ hex: 0x0c0e0c, rough: 1, metal: 0 }, drum([[0, 0.76], [r - 0.014, 0.76]], 30));
    b.add(YELLOW, bare(new T.CylinderGeometry(r + 0.004, r + 0.004, 0.235, 40, 1, true, -0.85, 1.7)).translate(0, 0.52, 0)); b.add(DARK, block(0, 0.105, 0, 0.56, 0.05, 0.56, 0.012), rod([-0.2, 0.12, -r - 0.02], [-0.2, 1.06, -r - 0.2], 0.014, 10), rod([0.2, 0.12, -r - 0.02], [0.2, 1.06, -r - 0.2], 0.014, 10), rod([-0.21, 1.06, -r - 0.2], [0.21, 1.06, -r - 0.2], 0.016, 10)); b.add({ hex: 0x131516, rough: 0.8 }, ...[-1, 1].flatMap((s) => [-1, 1].map((k) => drum([[0, -0.018], [0.04, -0.018], [0.045, 0], [0.04, 0.018], [0, 0.018]], 18).rotateZ(Math.PI / 2).translate(s * 0.23, 0.045, k * 0.21))));
    this.add(b, this.barrel); this.scene.add(this.barrel);
    // A toilet seat, which used to be upstairs, and what was under it.
    const t = new Batch(), ring = (w: number, h: number, n: number) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return { x: Math.cos(a) * w, y: Math.sin(a) * h * (Math.sin(a) < 0 ? 1.12 : 1) }; });
    t.add({ hex: 0xf1efe8, rough: 0.25, metal: 0 }, plate(ring(0.235, 0.255, 40), 0.026, 0, 0.008, [ring(0.15, 0.165, 30)]).rotateX(-Math.PI / 2)); t.add(STEEL, ...[-1, 1].map((s) => block(s * 0.075, 0, -0.27, 0.035, 0.03, 0.06, 0.006))); this.add(t, this.seat); this.scene.add(this.seat);
    const wet = (up: number) => { const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide }), q = uv(), run = mx_noise_float(vec3(q.x.mul(15), positionLocal.y.mul(1.5).add(time.mul(up)), time.mul(0.6))).mul(0.5).add(0.5), edge = smoothstep(0, 0.2, q.x).mul(smoothstep(1, 0.8, q.x)); m.colorNode = vec3(0.32, 0.55, 0.72).add(vec3(0.7, 0.75, 0.75).mul(run.pow(4))); m.opacityNode = this.flow.mul(edge).mul(run.mul(0.75).add(0.12)); return m; };
    const fall = (r1: number, r2: number, top: number, low: number, z: number, speed: number) => { const m = new T.Mesh(new T.CylinderGeometry(r1, r2, top - low, 24, 1, true, -1.45, 2.9).translate(0, (top + low) / 2, 0), wet(speed)); m.position.set(TOWER.x, 0, z); m.renderOrder = 7; this.water.add(m); };
    fall(0.15, 0.13, CEILING, BELL + 0.14, TOWER.z + 0.1, 4); fall(0.3, 0.33, BELL + 0.03, 0.34, TOWER.z + 0.06, 5.5); this.scene.add(this.water);
    const plash = new T.CircleGeometry(1, 60), rim = plash.attributes.position; for (let i = 1; i < rim.count; i++) { const q = ((i - 1) / 60) * Math.PI * 2, k = 1 + 0.07 * Math.sin(3 * q + 1) + 0.05 * Math.sin(5 * q) + 0.035 * Math.sin(8 * q + 2); rim.setXY(i, rim.getX(i) * k, rim.getY(i) * k); } plash.rotateX(-Math.PI / 2);
    this.puddle = new T.Mesh(plash, new T.MeshStandardMaterial({ color: 0x9cc4dc, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.42, depthWrite: false })); this.puddle.position.set(TOWER.x + 0.05, 0.007, 0.42); this.puddle.receiveShadow = true; this.scene.add(this.puddle);
    const d = new Batch(); duck(d, 0, 0, 0, 1.25, 0); this.add(d, this.duck); this.scene.add(this.duck);
  }

  private buildPod(): void {
    const b = new Batch(), { r, open } = POD, side = (steps: [number, number][]) => bare(new T.LatheGeometry(steps.map(([q, y]) => new T.Vector2(q, y)), 40, open, 2 * Math.PI - 2 * open)), shell: Coat = { hex: 0x667278, rough: 0.45, metal: 0.4, worn: 0.8 };
    b.add(shell, side([[r, 0.15], [r, 1.78]]), drum([[0, -2.4], [r, -2.4], [r, 0.15], [r - 0.03, 0.19], [0, 0.19]], 48), drum([[0, 1.72], [r - 0.03, 1.72], [r, 1.77], [r, 1.86], [r - 0.05, 1.95], [r - 0.2, 2.03], [0, 2.06]], 48)); b.add(BLUE, drum([[r + 0.001, 1.79], [r + 0.004, 1.795], [r + 0.004, 1.84], [r + 0.001, 1.845]], 48), drum([[r + 0.001, 0.05], [r + 0.004, 0.055], [r + 0.004, 0.11], [r + 0.001, 0.115]], 48)); b.add(STEEL, ...[-1, 1].map((s) => block(0, 0.96, r - 0.012, 0.03, 1.56, 0.05, 0.006).rotateY(s * open)));
    // Inside: a padded board with a place for everything.
    b.add({ hex: 0x2a3034, rough: 0.8, metal: 0.1, tile: 'cloth', scale: 0.16 }, block(0, 0.955, BOARD - 0.04, 0.98, 1.56, 0.08, 0.01)); b.add({ hex: 0xbfe0ff, glow: 2.2 }, block(0, 1.715, 0.3, 0.5, 0.012, 0.05, 0.003)); for (const s of [-1, 1]) for (const y of ROWS) b.add({ hex: 0x0e1112, rough: 1, metal: 0 }, block(s * COLUMN, y, BOARD + 0.004, 0.19, 0.19, 0.012, 0.004)); b.add(DARK, block(0, 1.0, BOARD + 0.02, 0.09, 0.05, 0.05, 0.01), block(0, 0.62, BOARD + 0.02, 0.09, 0.05, 0.05, 0.01));
    this.add(b, this.pod); const d = new Batch(), front = (steps: [number, number][]) => bare(new T.LatheGeometry(steps.map(([q, y]) => new T.Vector2(q, y)), 30, -open - 0.05, 2 * open + 0.1));
    d.add({ ...shell, hex: 0x6f7b82 }, front([[r + 0.012, 0.16], [r + 0.016, 0.17], [r + 0.016, 1.75], [r + 0.012, 1.76]]), front([[r + 0.006, 1.76], [r + 0.006, 0.16]]).scale(1, 1, 1)); d.add(BLUE, front([[r + 0.017, 1.38], [r + 0.02, 1.385], [r + 0.02, 1.5], [r + 0.017, 1.505]])); this.add(d, this.door); this.pod.add(this.door); this.pod.position.set(POD.x, 0, POD.z); this.scene.add(this.pod);
    // What is still missing shines a little.
    const glow = vec3(1.7, 1.25, 0.25).mul(sin(time.mul(5)).mul(0.25).add(0.75)).mul(this.hint), m = new T.MeshBasicNodeMaterial(); m.colorNode = glow; const w = 0.094, ring = new Batch(); ring.add({ hex: 0xffffff }, ...[0, 1, 2, 3].map((k) => block(0, w, 0, 2 * w, 0.012, 0.012, 0).rotateZ((k * Math.PI) / 2)));
    this.frames = new T.InstancedMesh(ring.build(), m, CHARGES); this.frames.frustumCulled = false; this.pod.add(this.frames);
    const g = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); g.colorNode = glow; g.opacityNode = this.hint.mul(0.4); this.ghost = new T.Mesh(this.hammerParts().build(), g); this.ghost.scale.z = 0.1; this.ghost.position.set(0, 0.56, BOARD + 0.03); this.pod.add(this.ghost);
  }

  private letter(): void {
    this.lettered = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z: number, to: T.Object3D = this.scene) => { const m = stencil(text, w, h, ink, 800); m.position.set(x, y, z); to.add(m); return m; };
    // The board: a number every fifth of the way, and what that makes you, with the track in the middle.
    const c = document.createElement('canvas'), g = c.getContext('2d')!, W = 2 * TOWER.half - 0.02, tall = HIGH - LOW + 0.16, k = 380; c.width = Math.round(W * k); c.height = Math.round(tall * k); const row = c.height / 10, half = c.width / 2;
    g.textAlign = 'center'; g.textBaseline = 'middle'; const words = [['SUPER', 'EARTH'], ['HELL', 'DIVER'], ['SPACE', 'CADET'], ['CITI', 'ZEN'], ['BUG', 'FOOD']];
    for (let i = 0; i < 10; i++) { const hot = i % 2 === 0, y = i * row; g.fillStyle = '#e8b81e'; g.fillRect(4, y + 4, c.width - 8, row - 7); g.fillStyle = hot ? '#1a1710' : '#9c1a10'; g.font = `800 ${hot ? row * 0.86 : row * 0.6}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; const [a, b] = hot ? [String(5 - i / 2), '00'] : words[(i - 1) / 2]; for (const [s, q] of [[a, half * 0.42], [b, half * 1.58]] as const) g.fillText(s, q, y + row * 0.55, half * 0.74); }
    for (let i = 0; i < 500; i++) { g.globalAlpha = 0.12; g.fillStyle = i % 2 ? '#fff' : '#30210a'; g.fillRect(chance(i) * c.width, chance(i + 700) * c.height, 1 + 9 * chance(i + 3), 1 + 3 * chance(i + 5)); }
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4; const board = new T.Mesh(new T.PlaneGeometry(W, tall), new T.MeshStandardMaterial({ map, roughness: 0.55 })); board.position.set(TOWER.x, (LOW + HIGH) / 2 - 0.0, TOWER.z + 0.074); board.receiveShadow = true; this.scene.add(board);
    // The sign it came with, and what somebody taped over it.
    say('CARNIVAL', 0.98, 0.16, '#a3180c', -1.0, 3.28, WALL + 0.17); say('WEAPONS LAB', 1.0, 0.15, '#1a1710', -0.98, 3.075, WALL + 0.182).rotation.z = 0.045; say('WINNERS', 0.58, 0.14, '#1a1710', DOOR.x + 0.05, 3.08, WALL + 0.08); say('SO FAR', 0.42, 0.1, '#1a1710', DOOR.x + 0.05, 2.95, WALL + 0.08);
    this.zero.push(say('0', 0.4, 0.36, '#a3180c', DOOR.x + 0.05, 2.71, WALL + 0.08)); this.one.push(say('1', 0.4, 0.36, '#1f7a24', DOOR.x + 0.05, 2.71, WALL + 0.08));
    say('EXPLOSIVE', 0.34, 0.075, '#17150f', 0, 0.585, BARREL.r + 0.012, this.barrel); say('DO NOT HIT', 0.34, 0.07, '#a3180c', 0, 0.505, BARREL.r + 0.012, this.barrel); say('READ MANUAL', 0.32, 0.05, '#17150f', 0, 0.44, BARREL.r + 0.012, this.barrel);
    say('CQC-20', 0.5, 0.12, '#dfe6ea', 0, 1.2, POD.r + 0.03, this.door);
  }

  resize(w: number, h: number): void { this.size = { w, h }; this.aim(); }
  private aim(): void {
    const { w, h } = this.size, { top, bottom } = this.clear, { x, half, low, high } = this.frame;
    for (const [c, W, H, up, down] of [[this.camera, w, h, top, bottom], [this.monitorCamera, 82, 56, 0, 0]] as const) {
      const tall = H - up - down, scale = Math.min(W / 2 / half, tall / (high - low)), mid = (high + low) / 2 + (up + tall / 2 - H / 2) / scale, reach = Math.hypot(FROM, EYE - mid);
      c.aspect = W / H; c.fov = (Math.atan(H / 2 / scale / reach) * 360) / Math.PI; c.position.set(x, EYE, FROM); c.lookAt(x, mid, 0); c.updateProjectionMatrix(); c.updateMatrixWorld();
      if (c === this.camera) this.home.copy(c.position);
    }
  }
  private toPage(v: T.Vector3): Point { const p = v.clone().project(this.camera); return { x: ((p.x + 1) / 2) * this.size.w, y: ((1 - p.y) / 2) * this.size.h }; }
  /** What is under this spot of the page, `z` to the front. */
  private toRoom(p: Point, z: number): T.Vector3 { const c = this.camera, v = V((p.x / this.size.w) * 2 - 1, 1 - (p.y / this.size.h) * 2, 0.5).unproject(c).sub(c.position); return c.position.clone().addScaledVector(v, (z - c.position.z) / v.z); }
  /** Just to the right of the puck. */
  get puckAt(): Point { return this.toPage(V(TOWER.x + TOWER.half + 0.12, this.puck.position.y, TOWER.z)); }
  private striker(): T.Vector3 { this.hammer.updateMatrixWorld(true); return this.hammer.localToWorld(V(FACE, LONG, 0)); }
  atHammer(x: number, y: number, room: number): boolean { const p = this.toPage(this.striker()); return Math.hypot(p.x - x, p.y - y) < room; }
  private slot(i: number): T.Vector3 { return V((i % 2 ? 1 : -1) * COLUMN, ROWS[Math.floor(i / 2)], BOARD + 0.05); }
  /** Which empty place of the pod is meant by a finger there, or -1. */
  placeAt(x: number, y: number, run: BellRun, tapped: boolean): number {
    const here = (v: T.Vector3) => { const p = this.toPage(v); return Math.hypot(p.x - x, p.y - y); }, empty = (i: number) => run.packed[i] === Infinity, off = V(POD.x, 0, POD.z);
    let best = -1, near = 44; for (let i = 0; i < CHARGES; i++) if (empty(i)) { const d = here(this.slot(i).add(off)); if (d < near) { near = d; best = i; } }
    if (empty(HAMMER)) for (const y0 of [0.65, 0.85, 1.05, 1.25, 1.5]) { const d = here(V(POD.x, y0, POD.z + BOARD)); if (d < near) { near = d; best = HAMMER; } }
    if (best >= 0 || !tapped) return best;
    if (empty(HAMMER) && (here(this.striker()) < 60 || here(this.hammer.position) < 60)) return HAMMER;
    return here(V(BARREL.x, 0.75, BARREL.z)) < 75 ? run.packed.slice(0, CHARGES).indexOf(Infinity) : -1;
  }

  update(run: BellRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time;
    if (run !== this.run) {
      this.run = run; this.last = t; this.jolt = 0; this.banged = this.rung = this.gone = false; this.thud = -1; this.carry = null; this.from.set(BARREL.x, BARREL.top + 0.07, BARREL.z);
      this.puffs.clear(); this.sparks.clear(); this.scraps.clear(); this.flash.intensity = 0; this.man.person.soot(false); this.mate.person.soot(false);
    }
    const step = Math.min(0.1, Math.max(0, t - this.last)), s = still ? 1 : t; this.last = t;
    const to = run.phase === 'pack' ? smooth(0, UNLOCKS, t - run.since) : run.phase === 'done' ? (run.packed.some((at) => at < Infinity) || run.bangAt < Infinity ? 1 : smooth(0, 0.5, t - run.doneAt)) : 0;
    for (const k of ['x', 'half', 'low', 'high'] as const) this.frame[k] = FAIR[k] + (PACK[k] - FAIR[k]) * to;
    this.aim();
    this.poseTower(run, t, step, still);
    this.poseBarrel(run, t, s);
    this.poseMan(run, t, s, step);
    this.posePod(run, t);
    this.poseCharges(run, t);
    this.flash.intensity *= Math.exp(-step * 6); this.jolt *= Math.exp(-step * 6);
    this.puffs.update(step); this.sparks.update(step, 7, 0.01); this.scraps.update(step, 9, 0.01);
    const shake = still ? 0 : this.jolt * 0.03; this.camera.position.set(this.home.x + shake * Math.sin(t * 91), this.home.y + shake * Math.sin(t * 77), this.home.z); this.camera.updateMatrixWorld();
  }

  private poseTower(run: BellRun, t: number, step: number, still: boolean): void {
    const { x, z } = TOWER, since = t - run.bangAt, up = since > 0 ? Math.min(1.3, since / RINGS) : run.puck, y = LOW + (HIGH - LOW) * up;
    this.puck.position.y = y; this.puck.scale.setScalar(since > RINGS * 1.25 ? 0.001 : 1);
    const hit = run.swing && !run.loaded ? t - run.swing.at - HIT : -1;
    if (hit >= 0 && this.thud !== run.swings.length) { this.thud = run.swings.length; const foot = run.swing!.good < FOOT; this.jolt = foot ? 0.5 : 0.9; const px = foot ? -0.4 : PAD.x, py = foot ? 0.05 : PAD.y; for (let i = 0; i < 8; i++) this.puffs.add(px, py, 0.35, (i - 3.5) * 0.32, 0.12, 0.16, 0.6, [0.6, 0.57, 0.5, 0.35]); }
    if (since >= 0 && !this.banged) {
      this.banged = true; this.jolt = 4; this.flash.intensity = still ? 25 : 60;
      for (let i = 0; i < 34; i++) { const a = chance(i) * Math.PI * 2, v = 1.2 + 3.4 * chance(i + 40), hot = i < 17; this.puffs.add(PAD.x + Math.cos(a) * 0.1, PAD.y + 0.15 * chance(i + 2), 0.35 + 0.3 * chance(i + 7), Math.cos(a) * v, Math.abs(Math.sin(a)) * v * 1.1, 0.5 + 0.7 * chance(i + 9), hot ? 0.45 + 0.3 * chance(i) : 1.5 + 1.1 * chance(i), hot ? [3, 1 + 0.7 * chance(i + 1), 0.15, 0.9] : [0.13, 0.12, 0.115, 0.6]); }
      for (let i = 0; i < 40; i++) { const a = chance(i + 5) * Math.PI, v = 2 + 5 * chance(i + 60); this.sparks.add({ x: PAD.x, y: PAD.y + 0.05, z: 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: chance(i) * 1.5, life: 0.5 + 0.7 * chance(i + 8) }); }
      this.man.person.soot(true);
    }
    if (since > 0 && since < RINGS && step) for (let i = 0; i < 6; i++) this.puffs.add(x, LOW + (y - LOW) * chance(i + t * 7), z + 0.2, 0, 0.3, 0.22, 0.9, [1.6, 1.1, 0.6, 0.6]);
    if (since >= RINGS && !this.rung) {
      this.rung = true; this.jolt = 4;
      for (let i = 0; i < 24; i++) { const a = chance(i + 11) * Math.PI * 2, v = 0.8 + 2.4 * chance(i + 30); this.scraps.add({ x, y: BELL + 0.12, z: z + 0.25, vx: Math.cos(a) * v, vy: Math.abs(Math.sin(a)) * v, vz: 0.5 + chance(i), life: 2.2 + chance(i), size: 0.5 + 0.9 * chance(i + 2), spin: 9 + 8 * chance(i) }); }
      for (let i = 0; i < 40; i++) { const a = chance(i + 15) * Math.PI * 2, v = 1 + 3.5 * chance(i + 61); this.sparks.add({ x, y: BELL + 0.1, z: z + 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: chance(i) * 1.5, life: 0.5 + 0.8 * chance(i + 8) }); }
      for (let i = 0; i < 12; i++) this.puffs.add(x + 0.4 * (chance(i) - 0.5), CEILING - 0.1, z + 0.4, 2.2 * (chance(i + 3) - 0.5), -0.5 - 0.5 * chance(i), 0.4, 1.6, [0.4, 0.4, 0.4, 0.5]);
    }
    const rung = since >= RINGS; this.bell.scale.setScalar(rung ? 0.001 : 1); this.burst.scale.setScalar(rung ? 1 : 0.001); this.hole.scale.setScalar(rung ? 1 : 0.001); this.burst.rotation.z = rung && !still ? 0.18 * Math.exp(-since * 1.3) * Math.sin(since * 17) : 0;
    this.beam.value = rung ? smooth(0.2, 1.4, since) : 0; this.above.intensity = rung ? 5 * smooth(0, 0.5, since) : 0;
    for (const [list, on] of [[this.zero, since < 1.3], [this.one, since >= 1.3]] as const) for (const m of list) m.scale.setScalar(on ? 1 : 0.001);
    // It was somebody's toilet. The water comes down over the bell, and less of it after a while.
    const w0 = since - FLUSH, pours = w0 > 0 ? smooth(0, 0.35, w0) * (1 - 0.5 * smooth(3.5, 7, w0)) : 0, reach = w0 > 0 ? smooth(0, 0.3, w0) : 0; this.flow.value = pours; this.water.scale.y = Math.max(0.001, reach); this.water.position.y = CEILING * (1 - Math.max(0.001, reach)); const wide = Math.max(0.001, smooth(0.25, 4, w0)); this.puddle.scale.set(1.02 * wide, 1, 0.52 * wide);
    if (pours > 0 && step) for (let i = 0; i < 2; i++) { const a = chance(i + t * 3.1), c2 = chance(i + t * 5.3); this.puffs.add(x + 0.7 * (a - 0.5), 0.36, z + 0.42, 1.1 * (a - 0.5), 0.5 + 0.5 * c2, 0.1 + 0.08 * c2, 0.45, [0.6, 0.75, 0.85, 0.4 * pours]); this.puffs.add(x + 0.5 * (c2 - 0.5), BELL + 0.14, z + 0.22, 1.6 * (c2 - 0.5), 0.5 * a, 0.09, 0.35, [0.7, 0.82, 0.9, 0.4 * pours]); }
    // The seat comes too, and lands around the thing with the rubber pad. Three in a row wins a prize.
    const sf = since - FLUSH - 0.1, high = CEILING - 0.25, rest = 0.125, T0 = Math.sqrt((2 * (high - rest)) / 9.8), sb = sf - T0; this.seat.scale.setScalar(sf > 0 ? 1 : 0.001); if (sf > 0) { const hop = Math.max(0, 1.5 * sb - 4.9 * sb * sb), still2 = sb > 0 ? Math.exp(-sb * 5) : 1; this.seat.position.set(PAD.x, sb < 0 ? high - 4.9 * sf * sf : rest + hop, TOWER.z + 0.45 + (PAD.z - TOWER.z - 0.45) * Math.min(1, sf / (T0 * 0.6))); this.seat.rotation.set(sb < 0 ? 0.3 * Math.sin((sf / T0) * Math.PI) : 0.16 * still2 * Math.sin(sb * 26), sb < 0 ? sf * 1.5 : T0 * 1.5, 0.12 * still2 * (sb < 0 ? Math.sin(sf * 7) : Math.sin(sb * 21))); }
    // Somebody up there had a duck as well.
    const f = since - DUCK, h = CEILING - 0.15, land = 0.16, g = 9.8, T1 = Math.sqrt((2 * (h - land)) / g), b = f - T1; this.duck.visible = f > 0; if (f > 0) { const hop = (v: number, at: number) => Math.max(0, v * at - (g / 2) * at * at), v = 2.6, L = (2 * v) / g, w = b - L; this.duck.position.set(x + 0.18 + 0.2 * smooth(0, L + 0.35, b), b < 0 ? h - (g / 2) * f * f : 0.1 + (b < L ? hop(v, b) : hop(1.2, w)), PAD.z + 0.5); this.duck.rotation.set(0, 0.35, b < L ? f * 7.6 : 0); const flat = b > 0 && b < 0.12 ? 0.35 * Math.sin((b / 0.12) * Math.PI) : 0; this.duck.scale.set(1 + flat, 1 - flat, 1 + flat); }
    // The lamps along the board go on with the puck, and run around while nothing happens.
    const n = this.bulbs.count / 2, c = new T.Color(), busy = run.phase === 'swing' && !run.loaded, party = rung; for (let i = 0; i < 2 * n; i++) { const k = i % n, on = party ? Math.sin(t * 14 + k * 2.1 + (i < n ? 0 : 1.7)) > 0 : busy ? (k / (n - 1)) * (HIGH + 0.12 - LOW) + LOW < y + 0.05 && run.puck > 0 : (Math.floor(t * 7) + (i < n ? k : n - k)) % 4 === 0; this.bulbs.setColorAt(i, on ? c.setRGB(3.4, 2.1, 0.7) : c.setRGB(0.32, 0.15, 0.05)); } this.bulbs.instanceColor!.needsUpdate = true;
  }

  private poseBarrel(run: BellRun, t: number, s: number): void {
    const { body, person: p, face } = this.mate, came = run.phase === 'barrel' ? (t - run.since) / WALKS : run.phase === 'fit' || run.loaded || run.fittedAt < Infinity || (run.phase === 'done' && run.bangAt < Infinity) ? 1 : 0, k = Math.min(1, came / 0.94), far = 5.4 * (1 - k * (1.55 - 0.55 * k)); // slower at the end
    this.barrel.visible = body.visible = came > 0; if (!came) return;
    this.barrel.position.set(BARREL.x, 0, BARREL.z - far); this.barrel.rotation.z = came < 1 ? 0.008 * Math.sin(s * 23) : 0;
    const z = BARREL.z - far - BEHIND, since = t - run.bangAt; body.position.set(BARREL.x, 0, z); body.rotation.set(0, Math.PI, 0);
    if (came < 1) { p.shove(-far * 4.2, 0.12, 0); p.head.rotation.set(0.12, 0, 0); face.set(0.1, -0.3); face.look(-0.2, 0); return; }
    if (since > 1.5) { const go = since - 1.5, turned = smooth(0, 0.3, go); body.position.z = z - 2.9 * Math.max(0, go - 0.2); body.rotation.y = Math.PI * (1 - turned); p.panic(go * 13); face.set(0.8, 1); body.visible = go < 1.7; return; }
    const ears = run.loaded ? (run.phase === 'charge' ? 0.02 + 0.98 * smooth(0.25, 0.8, run.power) : 1) : 0;
    p.attend(s, ears, run.loaded && run.phase !== 'charge' ? 0.5 : 0); p.head.rotation.y = 0.45 * (1 - ears); face.set(since > 0 ? 0.9 : 0.08, run.loaded ? 1 : 0.3, ears > 0.6 && since < 0.6 ? 1 : 0); face.look(-0.4 * (1 - ears), 0);
  }

  private hold(g: Grip, z = MAN.z, roll = 0): void { this.hammer.position.set(g.x, g.y, z); this.hammer.rotation.set(0, roll, (g.a - 90) * DEG, 'ZYX'); this.hammer.updateMatrixWorld(true); }
  private grab(p: Person, body: T.Group, low = 0.07, high = 0.21): void { body.updateMatrixWorld(true); const along = V(0, 1, 0).transformDirection(this.hammer.matrixWorld); p.clasp(1, this.hammer.localToWorld(V(0, low, 0)), along, 0.7); p.clasp(0, this.hammer.localToWorld(V(0, high, 0)), along, 0.5); }

  private poseMan(run: BellRun, t: number, s: number, step: number): void {
    const { body, person: p, face } = this.man, { phase, power, swing, loaded } = run, since = t - run.bangAt;
    body.position.set(MAN.x, 0, MAN.z); body.rotation.set(0, MAN.turn, 0);
    if (since > 0) return this.after(run, t, s, since);
    if (t < OPENS || (phase === 'charge' && power < 0.01 && !loaded)) { const nod = 0.05 * Math.sin(s * 2.2); p.wield(0, 0.45 + nod * 0.3, 0, s); p.head.rotation.set(0.18, -0.35 + 0.3 * smooth(-0.2, 0.6, Math.sin(s * 1.1)), 0); this.hold(REST); this.grab(p, body); face.set(0.06, -0.5); face.look(0.1, 0.05); return; }
    if (phase === 'charge' || phase === 'aim') { // up over the head, a bit with every tap
      const k = phase === 'aim' ? 1 : smooth(0, 1, power), kick = 0.05 * Math.exp(-(t - run.tappedAt) * 14), lift = smooth(0, 0.2, power + +(phase === 'aim')), g = between(loaded ? SHOWN : between(REST, LOWERED, lift), RAISED, Math.min(1, k + kick)), shake = phase === 'aim' ? 1 : power; g.a += 1.2 * shake * Math.sin(s * 57); g.y += 0.006 * shake * Math.sin(s * 43);
      p.wield(k, 0.45 * (1 - lift) * +!loaded, shake, s); p.head.rotation.set(0.05, -0.5, 0.03 * Math.sin(s * 37) * shake); this.hold(g); this.grab(p, body); face.set(0.35 * shake, -1); face.look(0.35, -0.1); return;
    }
    if (phase === 'swing') {
      const q = t - swing!.at, foot = !loaded && swing!.good < FOOT, end = foot ? FOOTED : REST;
      if (q < HIT) { const k = (q / HIT) ** 1.7, g = between(RAISED, end, k); g.x += 0.16 * Math.sin(k * Math.PI); g.y += 0.1 * Math.sin(k * Math.PI); p.wield(1 - k, 0.75 * k, 0, s); p.head.rotation.set(0.1, -0.3, 0); this.hold(g); this.grab(p, body); face.set(0.8, -1); return; }
      const after = q - HIT;
      if (foot && after < 1.3) { this.hold(FOOTED); body.position.y = 0.16 * Math.abs(Math.sin(after * 10)); p.leap(0.35); p.head.rotation.set(0.1, -0.5, 0.1 * Math.sin(s * 19)); body.updateMatrixWorld(true); face.set(1.1, 1, 0.4); return; }
      const recoil = Math.exp(-after * 9) * Math.abs(Math.sin(after * 22)), g = { ...(foot ? between(FOOTED, REST, smooth(1.3, 1.55, after)) : REST) }; g.a += 9 * recoil; g.y += 0.03 * recoil;
      const high = run.puck, sad = smooth(0.9, 0.2, high) * smooth(0.6, 0.9, after); p.wield(0, 0.45, 0, s); this.hold(g); p.head.rotation.set(0.1 + 0.4 * high - 0.45 * sad, -0.62 + 0.25 * sad, 0.12 * sad); this.grab(p, body); face.set(high > 0.5 ? 0.5 : 0.08, high > 0.5 ? 0.4 : 0.5 + 0.4 * sad); face.look(0, 0.35 * high - 0.2 * sad); return;
    }
    // The barrel. He looks at it, and holds out the hammer.
    const k = phase === 'fit' ? smooth(0, 0.5, t - run.since) : 0, g = between(REST, SHOWN, k), on = t - run.fittedAt - FLIES; if (on > 0) g.y -= 0.02 * Math.exp(-on * 10);
    p.wield(0.2 * k, 0.45 * (1 - k), 0, s); p.head.rotation.set(0.05, -0.05 - 0.2 * k, 0.05 * Math.sin(s * 1.7)); this.hold(g); this.grab(p, body); face.set(0.12, 0.3 + 0.4 * k); face.look(0.1, 0);
  }

  /** Black from head to foot, with a hammer that works. */
  private after(run: BellRun, t: number, s: number, since: number): void {
    const { body, person: p, face } = this.man, goes = BLAST - 1.75, w = smooth(goes, BLAST - 0.1, since), blown = smooth(0, 0.16, since), back = blown * (1 - w), stop = V(0.84, 0, 0.1);
    const from = V(MAN.x - 0.2 * back, 0, MAN.z), at = from.clone().lerp(stop, w); at.z += 0.62 * Math.sin(w * Math.PI); body.position.copy(at);
    const walks = w > 0 && w < 1, packs = run.phase === 'pack' || run.phase === 'done', inPod = run.packed[HAMMER], late = run.phase === 'done' && inPod === Infinity ? run.doneAt : inPod, flown = t - late;
    body.rotation.y = MAN.turn + (walks ? 0.25 * Math.sin(w * Math.PI) : 0) - 0.25 * w;
    if (since < goes) { const up = between(REST, PROUD, smooth(0.02, 0.4, since)); up.x -= 0.2 * back; up.a += 26 * Math.exp(-since * 3) * smooth(0, 0.1, since); p.wield(0.15 * Math.exp(-since * 2), 0, 0, s); this.hold(up); p.head.rotation.set(0.1 + 0.25 * smooth(0.5, 0.9, since) * (1 - smooth(1.5, 1.8, since)), -0.65, 0); this.grab(p, body); face.set(0.3, 1, since < 0.35 ? 1 : 0); face.look(0, 0); return; }
    if (walks) p.stroll(w * 9, false); else if (flown > 0 && packs) p.rejoice(s); else p.wield(0, 0, 0, s);
    p.head.rotation.set(0.08, -0.3 + 0.1 * Math.sin(s * 1.3), 0); face.set(flown > 0 ? 0.7 : 0.25, flown > 0 ? -0.6 : 0.2); face.look(0, 0);
    const lead = body.position.x - MAN.x, g = { ...PROUD, x: PROUD.x + lead - 0.02 * w, y: PROUD.y + 0.1 * w }; // it comes along in his hands
    if (flown <= 0 || flown === -Infinity) { this.hold(g, at.z + 0.02); this.grab(p, body); return; }
    // Into the pod: once around in the air, and in.
    this.hold(g, at.z + 0.02); const k = smooth(0, FLIES, flown), q = this.hammer.quaternion.clone(), a = this.hammer.position.clone(), end = V(POD.x, 0.56 + this.pod.position.y, POD.z + BOARD + 0.075); this.hammer.position.copy(a.lerp(end, k)); this.hammer.position.y += 0.3 * Math.sin(k * Math.PI); this.hammer.position.z += 0.5 * Math.sin(k * Math.PI); this.hammer.quaternion.copy(q.slerp(new T.Quaternion(), k)).multiply(new T.Quaternion().setFromAxisAngle(Z, -2 * Math.PI * k)); this.hammer.updateMatrixWorld(true);
  }

  private posePod(run: BellRun, t: number): void {
    const opens = run.phase === 'pack' ? smooth(UNLOCKS - 0.6, UNLOCKS, t - run.since) : run.phase === 'done' ? (run.bangAt < Infinity ? 1 : 0) * (1 - smooth(0.42, 0.42 + SHUTS * 0.75, t - run.doneAt)) : 0, leaves = Math.max(0, run.leaving);
    this.door.rotation.y = Math.PI * opens; this.pod.position.y = -7 * leaves * leaves; this.pod.visible = leaves < 0.95; this.hammer.visible = leaves < 0.95 || run.bangAt === Infinity;
    this.hint.value = run.phase === 'pack' ? smooth(UNLOCKS - 0.1, UNLOCKS + 0.2, t - run.since) : 0; this.ghost.scale.setScalar(this.hint.value && run.packed[HAMMER] === Infinity ? 1 : 0.001); this.ghost.scale.z *= 0.1;
    for (let i = 0; i < CHARGES; i++) { const v = this.slot(i); v.z = BOARD + 0.014; M.compose(v, Q.identity(), S.setScalar(this.hint.value && run.packed[i] === Infinity ? 1 : 0.001)); this.frames.setMatrixAt(i, M); } this.frames.instanceMatrix.needsUpdate = true;
    if (leaves > 0 && !this.gone) { this.gone = true; this.jolt = 1.6; for (let i = 0; i < 26; i++) this.puffs.add(POD.x + (chance(i) - 0.5) * 1.2, 0.1, POD.z + 0.4 + 0.4 * chance(i + 3), (chance(i + 2) - 0.5) * 1.6, 0.5 + 1.2 * chance(i + 5), 0.5 + 0.6 * chance(i), 1.1 + 0.8 * chance(i + 7), [0.36, 0.35, 0.33, 0.45]); }
  }

  private poseCharges(run: BellRun, t: number): void {
    const { charges: c } = this, there = this.barrel.visible, set = (i: number, at: T.Vector3, q: T.Quaternion, k = 1) => c.setMatrixAt(i, M.compose(at, q, S.setScalar(k))), none = (i: number) => c.setMatrixAt(i, M.makeScale(0, 0, 0)), front = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), -Math.PI / 2), used = run.charges, up = new T.Quaternion().setFromAxisAngle(Z, Math.PI / 2);
    const pile = V(BARREL.x, BARREL.top + 0.05, BARREL.z);
    for (let i = 0; i < CHARGES; i++) { // on its way from the barrel, or in its place
      const at = run.packed[i]; if (at === Infinity) { none(i); continue; }
      const k = smooth(0, FLIES, t - at), to = this.slot(i).add(this.pod.position), v = pile.clone().lerp(to, k); v.y += 0.35 * Math.sin(k * Math.PI); v.z += 0.25 * Math.sin(k * Math.PI); set(i, v, Q.setFromAxisAngle(V(1, 0.4, 0).normalize(), (1 - k) * 5).multiply(front), this.pod.visible ? 1 : 0);
    }
    // The one for the hammer: in the barrel, under a finger, on its way, on it, or gone.
    if (run.bangAt < Infinity || !there) none(CHARGES); else if (run.fittedAt < Infinity) { const k = smooth(0, FLIES, t - run.fittedAt), tip = this.striker(); set(CHARGES, this.from.clone().lerp(tip, k), front.clone().slerp(this.hammer.getWorldQuaternion(new T.Quaternion()), k)); } else if (this.carry) { this.from.copy(this.toRoom(this.carry, 0.75)); this.from.y += 0.05; set(CHARGES, this.from, front, 1.1); } else { this.from.copy(pile); this.from.y += 0.02; const beat = run.phase === 'fit' ? 0.03 * Math.abs(Math.sin(t * 5)) : 0; set(CHARGES, V(BARREL.x, BARREL.top + 0.09 + beat, this.barrel.position.z + 0.02), Q.setFromAxisAngle(V(1, 0, 0), 0.5).multiply(up)); }
    for (let i = 0; i < SPARES; i++) { if (!there || i >= SPARES - Math.round(used * 0.8)) { none(CHARGES + 1 + i); continue; } const a = i * 2.4, r = 0.17 * Math.sqrt((i % 8) / 8), y = BARREL.top - 0.06 + 0.055 * Math.floor(i / 8) - r * 0.2; set(CHARGES + 1 + i, V(BARREL.x + Math.cos(a) * r, y, this.barrel.position.z + Math.sin(a) * r), Q.setFromEuler(E.set(chance(i) * 6, chance(i + 3) * 6, chance(i + 6) * 6))); }
    c.instanceMatrix.needsUpdate = true;
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const g of [this.bell, this.burst, this.hole, ...this.one, ...this.zero, this.ghost, this.seat, this.water, this.puddle]) g.scale.setScalar(1); for (const g of [this.barrel, this.duck, this.mate.body, this.pod]) g.visible = true; this.hint.value = this.beam.value = this.flow.value = 1;
    for (let i = 0; i < ALL; i++) this.charges.setMatrixAt(i, M.makeTranslation(0, 1, 1)); this.charges.instanceMatrix.needsUpdate = true; for (let i = 0; i < CHARGES; i++) this.frames.setMatrixAt(i, M.makeTranslation(-2, 1, 1)); this.frames.instanceMatrix.needsUpdate = true;
    this.sparks.add({ x: 0, y: 1, z: 1 }); this.sparks.update(0.01, 0); this.scraps.add({ x: 0, y: 1, z: 1 }); this.scraps.update(0.01, 0); this.puffs.add(0, 1, 0, 0, 0, 1, 1, [0.5, 0.5, 0.5, 0.5]); this.puffs.update(0.01); this.run = null;
  }
}
const M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), E = new T.Euler();

/** A rubber duck, `s` times 16 centimeters, standing at that spot. */
function duck(b: Batch, x: number, y: number, z: number, s: number, turn: number): void {
  const at = (g: T.BufferGeometry) => g.scale(s, s, s).rotateY(turn).translate(x, y, z), body: Coat = { hex: 0xf2c51c, rough: 0.35, metal: 0 };
  b.add(body, at(ball(0.07, 0, 0.055, 0, 1.0, 0.78, 1.15, 16)), at(ball(0.047, 0, 0.135, 0.03, 1, 1, 1, 16)), at(ball(0.035, 0, 0.085, -0.075, 0.7, 0.7, 1))); b.add({ hex: 0xe8701a, rough: 0.4, metal: 0 }, at(ball(0.02, 0, 0.128, 0.078, 1.2, 0.5, 1.1))); b.add({ hex: 0x0c0c0c, rough: 0.2, metal: 0 }, ...[-1, 1].map((k) => at(ball(0.0075, k * 0.022, 0.15, 0.069))));
}
/** A stuffed bug, or what somebody with a sewing machine thinks one looks like. */
function bug(b: Batch, x: number, y: number, z: number, kind: number): void {
  const fur: Coat = { hex: [0x6e8a2e, 0xb5702a, 0x8a4660][kind], rough: 1, metal: 0, tile: 'cloth', scale: 0.08 }, claw: Coat = { hex: 0xe6cf9a, rough: 0.8, metal: 0 };
  b.add(fur, ball(0.1, x, y + 0.11, z, 1.05, 0.95, 0.85, 16), ball(0.062, x, y + 0.22, z + 0.04, 1.15, 0.85, 1, 14), ...[-1, 1].flatMap((s) => [0, 1].map((k) => bend([[x + s * 0.07, y + 0.12 - k * 0.04, z + 0.03], [x + s * 0.14, y + 0.15 - k * 0.05, z + 0.06], [x + s * (0.15 + 0.01 * k), y + 0.02, z + 0.08]], 0.02, 7, 10))));
  b.add(claw, ...[-1, 1].map((s) => ball(0.024, x + s * 0.03, y + 0.195, z + 0.095, 0.7, 1.3, 0.8))); b.add({ hex: 0x0c0c0c, rough: 0.2, metal: 0 }, ...[-1, 1].map((s) => ball(0.011, x + s * 0.028, y + 0.24, z + 0.098)));
}
