import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, mix, normalWorld, positionGeometry, positionLocal, positionView, positionWorld, rand, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { AGAIN, ARRIVES, BOARDS, FALL, FAST, HOME, LEAVES, LISTENS, RAMP, SAMPLES, SHUTS, SLAM, STOPS, TROOPERS, type FerryRun, type Jump, type Rock } from '../game/ferry';
import type { Point } from '../game/parts';
import { Rng } from '../game/rng';
import { onGround } from '../game/squad';
import { sunward } from './bots3d';
import { Brasch } from './brasch';
import { reflections } from './contact';
import { Person } from './crew';
import { air, bright, churn, grassPhoto, light, mottle, noise, rockPhoto, sky, soilPhoto } from './daylight';
import { castBy } from './delivery';
import { drum, rod } from './emplacement';
import { ball, chance } from './fillings';
import { block, stencil } from './gear';
import { Batch, coating, type Coat } from './paint';
import { Pelican } from './pelican';
import { smooth } from './planet';
import { Bits } from './range';
import { conifer } from './trees';
import { DIVERS, soldier } from './skies';
import { Favorites, ON_SOLDIER } from './wardrobe';

// The long way to a pick-up. First a hangar with twelve troopers and General Brasch in it, then a valley full of stone and
// flak. One meter is one unit. In the hangar the Pelican stands at `STAND` with its tail to you. Outside it stays near zero
// and the land goes by underneath, toward +z, at the pace of the run.

type Float = T.Node<'float'>;
type Vec2 = T.Node<'vec2'>;
type Vec3 = T.Node<'vec3'>;

const HINGE = [0, 0.28, 3.5] as const, RAMP_LONG = 4.5, RAMP_TURN = 0.55, FEET = 1.8, DOOR = 3.9;
const STAND = -10.5, HEAD = 1.62;
const TAIL = 7.4; // how far behind the middle of the Pelican they let go
const DARK: Coat = { hex: 0x23272a, rough: 0.5, metal: 0.45, worn: 0.3 }, STEEL: Coat = { hex: 0x5c6468, rough: 0.45, metal: 0.5, worn: 0.5 }, YELLOW: Coat = { hex: 0xe0b21c, rough: 0.5, metal: 0.15 };
const OLIVE: Coat = { hex: 0x868c6e, rough: 0.55, metal: 0.15, worn: 0.45, scale: 0.35 }, GEAR: Coat = { hex: 0x5a5e48, rough: 0.75, metal: 0.05, worn: 0.2, scale: 0.3 };
/** Three planets, more or less: rock dark and pale, what lies on the floor, snow, and what the light is like. */
const LANDS = [
  { dark: [0.05, 0.05, 0.06], pale: [0.33, 0.28, 0.24], soil: [0.7, 0.74, 0.8], grass: [0.5, 0.56, 0.42], snow: 1, green: 1, tint: [1, 1, 1], sun: [-0.7, 0.55, 0.3] },
  { dark: [0.12, 0.042, 0.024], pale: [0.52, 0.24, 0.115], soil: [1.05, 0.72, 0.54], grass: [1.1, 0.72, 0.42], snow: 0, green: 0, tint: [1.12, 0.95, 0.82], sun: [0.78, 0.44, 0.1] },
  { dark: [0.055, 0.065, 0.065], pale: [0.17, 0.18, 0.155], soil: [0.55, 0.6, 0.55], grass: [0.4, 0.54, 0.36], snow: 0, green: 1, tint: [0.74, 0.88, 1.04], sun: [-0.62, 0.6, 0.28] },
] as const;
const ROWS = 132, STEP = 6, TREES = 150, LAP = 620;

/** Where a trooper waits: two blocks with a way through the middle. */
export const waits = (i: number): [number, number] => { const row = Math.floor(i / 4), k = i % 4; return [[-1.95, -0.98, 0.98, 1.95][k], 0.4 + row * 1.75]; };

/** A tube whose first and last column lie on each other: the light must not see where. */
function sewn(g: T.BufferGeometry, around: number): T.BufferGeometry {
  const n = g.attributes.normal, a = new T.Vector3(), b = new T.Vector3();
  for (let i = 0; i < n.count; i += around + 1) { a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, i + around)).normalize(); n.setXYZ(i, a.x, a.y, a.z); n.setXYZ(i + around, a.x, a.y, a.z); }
  return g;
}

/** A pillar of rock, 1 wide from the middle to its side at the height where it matters, and 1 tall: ribs, ledges, and a skirt of rubble. */
function pillar(seed: number, around = 56, up = 34): T.BufferGeometry {
  const r = new Rng(seed), g = new T.CylinderGeometry(1, 1, 1, around, up, true), p = g.attributes.position, fold = new Float32Array(p.count), grid = Array.from({ length: 4096 }, () => r.next());
  const soft = (x: number, y: number, round: number) => { const a = Math.floor(x), b = Math.floor(y), u = smooth(0, 1, x - a), v = smooth(0, 1, y - b), at = (i: number, j: number) => grid[((((i % round) + round) % round) * 67 + (j + 40) * 131) & 4095]; return (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) + (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v; };
  const lean = [(r.next() - 0.5) * 0.4, (r.next() - 0.5) * 0.4], tip = 0.74 + r.next() * 0.1, waist = r.next() * 6;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + 0.5, a = Math.atan2(p.getZ(i), p.getX(i)), turn = a / 6.2832 + 0.5;
    let sum = 0, size = 0.5, many = 5;
    for (let o = 0; o < 4; o++) { sum += (1 - Math.abs(2 * soft(turn * many + 0.3 * o, y * (2.2 + o * 3.4) + o * 7, many) - 1)) ** 1.4 * size; size *= 0.52; many *= 2; }
    const beds = (y + 0.04 * Math.sin(a + 2)) * 9 + soft(turn * 6, 3, 6), ledge = (0.5 - smooth(0.6, 1, beds - Math.floor(beds))) * 0.1;
    const body = 1 + 0.95 * (1 - smooth(0, 0.16, y)) ** 2, top = y < tip ? 1 : Math.sqrt(Math.max(0, 1 - ((y - tip) / (1 - tip)) ** 3.2)), out = body * top * (0.5 + 0.72 * sum + ledge * 1.5) * (1 + 0.14 * Math.sin(y * 7 + waist) + 0.1 * Math.sin(y * 3.1 + a + waist));
    fold[i] = 1 - smooth(0.25, 0.75, sum);
    p.setXYZ(i, Math.cos(a) * out + lean[0] * (y - 0.35), y + (sum - 0.45) * 0.34 * smooth(tip - 0.25, 1, y), Math.sin(a) * out + lean[1] * (y - 0.35));
  }
  g.setAttribute('fold', new T.BufferAttribute(fold, 1)); g.computeVertexNormals();
  return sewn(g, around);
}

/** A bridge of rock from wall to wall. Its underside is at 0 and its top at 1; it swells toward the walls. */
function span(seed: number): T.BufferGeometry {
  const r = new Rng(seed), long = 60, round = 22, g = new T.CylinderGeometry(1, 1, 1, round, long, true).rotateZ(Math.PI / 2), p = g.attributes.position, fold = new Float32Array(p.count), s = [r.next() * 9, r.next() * 9, r.next() * 9];
  const wave = (a: number, b: number, c: number) => Math.sin(a * 1.7 + s[0] + Math.sin(b * 1.3 + c)) * 0.5 + Math.sin(b * 2.9 + a * 0.7 + s[1]) * 0.3 + Math.sin(c * 5.1 + a * 3.3 + s[2]) * 0.2;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2, a = Math.atan2(p.getY(i), p.getZ(i)), side = Math.max(0, Math.abs(u) - 0.52) / 0.48, x = u * 42, n = wave(x * 0.28 + Math.cos(a) * 1.4, Math.sin(a) * 2.2, x * 0.11 + Math.cos(a) * 0.9), fat = 0.5 + n * 0.09;
    const cy = Math.sin(a), cz = Math.cos(a), low = cy < 0 ? 1 + side ** 1.5 * 9 : 1 + side * 2.5;
    fold[i] = 0.5 - n * 0.6;
    p.setXYZ(i, x, 0.5 + Math.sign(cy) * Math.abs(cy) ** 0.7 * fat * low, Math.sign(cz) * Math.abs(cz) ** 0.8 * (3.1 + n * 0.9) * (1 + side * 1.6));
  }
  g.setAttribute('fold', new T.BufferAttribute(fold, 1)); g.computeVertexNormals(); return sewn(g, round);
}

/** A trooper of the SEAF: camouflage, a plate, a big pack, and a helmet with goggles and a lamp on it. */
let shells: { chest: T.BufferGeometry; head: T.BufferGeometry; gun: T.BufferGeometry } | null = null;
function outfit(): NonNullable<typeof shells> {
  if (shells) return shells;
  const c = new Batch(), h = new Batch(), g = new Batch();
  c.add(OLIVE, block(0, 0.33, -0.135, 0.35, 0.25, 0.09, 0.03), block(0, 0.14, -0.125, 0.29, 0.13, 0.08, 0.025), ...[-1, 1].map((s) => ball(0.1, s * 0.255, 0.43, 0, 1.1, 0.75, 1.15)), block(0, 0.32, 0.2, 0.36, 0.42, 0.17, 0.045));
  c.add(GEAR, block(0, 0.57, 0.2, 0.4, 0.11, 0.13, 0.05), block(-0.215, 0.27, 0.2, 0.09, 0.22, 0.13, 0.03), block(0.215, 0.27, 0.2, 0.09, 0.22, 0.13, 0.03), ...[-0.1, 0, 0.1].map((x) => block(x, 0.05, -0.15, 0.08, 0.13, 0.06, 0.015)), ...[-1, 1].map((s) => block(s * 0.12, 0.5, 0.03, 0.05, 0.03, 0.3, 0.01)));
  c.add({ hex: 0xe6b81e, rough: 0.6, metal: 0 }, block(0, 0.42, 0.288, 0.3, 0.045, 0.006, 0.002), block(-0.09, 0.4, -0.183, 0.1, 0.022, 0.006, 0.002)); c.add({ hex: 0x1d4f8c, rough: 0.6, metal: 0 }, block(0, 0.3, 0.288, 0.13, 0.13, 0.006, 0.002)); c.add({ hex: 0xe8e8e0, rough: 0.6, metal: 0 }, block(0, 0.3, 0.292, 0.05, 0.08, 0.004, 0.001), block(0.09, 0.4, -0.183, 0.11, 0.03, 0.006, 0.002));
  h.add({ hex: 0xb98a68, rough: 0.7, metal: 0 }, ball(0.098, 0, 0.055, -0.015, 0.95, 1.15, 1)); h.add(OLIVE, ball(0.142, 0, 0.13, 0.008, 0.98, 0.94, 1.1, 20), drum([[0.132, 0.085], [0.158, 0.075], [0.16, 0.088], [0.14, 0.11]], 22).scale(1, 1, 1.12)); h.add(GEAR, block(0, 0.02, -0.075, 0.15, 0.1, 0.09, 0.035), block(-0.14, 0.09, 0, 0.03, 0.1, 0.09, 0.012), block(0.14, 0.09, 0, 0.03, 0.1, 0.09, 0.012), block(0, 0.1, 0.13, 0.17, 0.07, 0.05, 0.02));
  h.add({ hex: 0x14181b, rough: 0.12, metal: 0.6, worn: 0 }, block(0, 0.105, -0.1, 0.2, 0.062, 0.06, 0.025)); h.add({ hex: 0xe6b81e, rough: 0.6, metal: 0 }, block(0, 0.215, -0.095, 0.05, 0.05, 0.02, 0.008)); h.add(DARK, block(0.165, 0.145, -0.05, 0.035, 0.04, 0.09, 0.01)); h.add({ hex: 0xfff2cc, glow: 3 }, block(0.165, 0.145, -0.098, 0.026, 0.028, 0.006, 0.002));
  g.add(DARK, block(0, 0, -0.1, 0.05, 0.085, 0.52, 0.012), block(0, -0.09, -0.08, 0.035, 0.14, 0.07, 0.01), block(0, -0.02, 0.24, 0.045, 0.11, 0.2, 0.015)); g.add(STEEL, rod([0, 0.01, -0.34], [0, 0.01, -0.62], 0.014, 8), block(0, 0.062, -0.12, 0.035, 0.03, 0.16, 0.006));
  return (shells = { chest: c.build(), head: h.build(), gun: g.build() });
}
function trooper(coat: T.Material): Person {
  const p = new Person(), { chest, head, gun } = outfit(), put = (g: T.BufferGeometry, to: T.Object3D) => { const m = new T.Mesh(g, coat); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  p.wear({ suit: { hex: 0x8c9072, rough: 0.94, patch: [0xb4b592, 0x474c38] }, trim: { hex: 0x4b4f40, rough: 0.8 }, dark: { hex: 0x2c2f29, rough: 0.6 }, steel: { hex: 0x3b3f38, rough: 0.6 }, glove: { hex: 0x2b2d28, rough: 0.7 }, cuffs: { hex: 0x34372f, rough: 0.7 }, sole: { hex: 0x141512, rough: 0.6 } });
  for (const o of [...p.head.children]) o.removeFromParent();
  put(head, p.head); put(chest, p.head.parent!); const rifle = put(gun, p.head.parent!); rifle.position.set(0.02, 0.2, -0.24); rifle.rotation.set(0, 0.25, 0.75); rifle.rotation.order = 'ZYX'; rifle.rotation.set(-0.2, Math.PI / 2 - 0.35, 0.5);
  return p;
}

/** Smoke, dust and fire: soft balls that face you and go by with the land. */
class Clouds {
  readonly mesh: T.InstancedMesh; private ink: T.InstancedBufferAttribute;
  private live: { at: T.Vector3; v: T.Vector3; size: number; grow: number; life: number; age: number; ink: readonly [number, number, number, number]; turn: number; drift: number }[] = [];
  constructor(readonly most: number) {
    const plane = new T.PlaneGeometry(1, 1), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); this.ink = new T.InstancedBufferAttribute(new Float32Array(most * 4), 4); plane.setAttribute('ink', this.ink);
    this.mesh = new T.InstancedMesh(plane, m, most); this.mesh.frustumCulled = false; this.mesh.renderOrder = 13; this.mesh.count = 0;
    const q = uv().sub(0.5).mul(2), ink = attribute<'vec4'>('ink', 'vec4'), curl = churn(uv().mul(0.5).add(ink.a.mul(0.12)).add(ink.r.mul(0.37))), hot = smoothstep(1, 2.4, ink.r);
    m.colorNode = ink.rgb.mul(mix(curl.mul(0.55).add(0.75).add(q.y.mul(0.28)), curl.add(1.1), hot));
    m.opacityNode = float(1).sub(smoothstep(0.12, 0.95, q.length().add(curl.mul(0.45)))).mul(ink.a);
  }
  add(x: number, y: number, z: number, v: [number, number, number], size: number, life: number, ink: readonly [number, number, number, number], drift = 1, grow = 1.6): void { if (this.live.length >= this.most) this.live.shift(); this.live.push({ at: new T.Vector3(x, y, z), v: new T.Vector3(...v), size, grow, life, age: 0, ink, turn: chance(x * 3 + y + size) * 6.28, drift }); }
  clear(): void { this.live = []; this.mesh.count = 0; }
  update(dt: number, slide: number, eye: T.Quaternion): void {
    const m = new T.Matrix4(), q = new T.Quaternion(), spin = new T.Quaternion(), z = new T.Vector3(0, 0, 1), s = new T.Vector3();
    this.live = this.live.filter((p) => (p.age += dt) < p.life && p.at.z < 34);
    for (const p of this.live) { p.at.addScaledVector(p.v, dt); p.v.multiplyScalar(Math.exp(-1.6 * dt)); p.at.z += slide * p.drift * dt; }
    this.live.sort((a, b) => a.at.z - b.at.z);
    this.live.forEach((p, i) => { const k = p.age / p.life; this.mesh.setMatrixAt(i, m.compose(p.at, q.copy(eye).multiply(spin.setFromAxisAngle(z, p.turn + p.age * 0.2)), s.setScalar(p.size * (0.4 + p.grow * Math.sqrt(k))))); this.ink.setXYZW(i, p.ink[0], p.ink[1], p.ink[2], p.ink[3] * Math.min(1, k * 14) * (1 - k) ** 1.2); });
    this.mesh.count = this.live.length; this.mesh.instanceMatrix.needsUpdate = this.ink.needsUpdate = true;
  }
}

interface Eye { x: number; y: number; z: number; tx: number; ty: number; tz: number; fov: number }

export class Ferry {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(46, 0.5, 0.5, 2400);
  readonly monitorCamera = new T.PerspectiveCamera(46, 0.82 / 0.56, 0.5, 2400);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 110 };
  private size = { w: 1, h: 1 };
  readonly pelican = new Pelican();
  private inside = new T.Group(); private outside = new T.Group();
  private coat = coating(false);
  private lamp = new T.DirectionalLight(0xffe6c4, 3.2); private soft = new T.HemisphereLight(0xb8c8dc, 0x53422f, 1);
  private general = new Brasch(); private troopers: Person[] = []; private divers: Person[] = []; private favorites: Favorites; private crate = new T.Group();
  private ramp = new T.Group(); private legs = new T.Group(); private glow = uniform(0);
  private slid = uniform(0); private curve = uniform(new T.Vector2());
  /** How white the picture is, 0 to 1: the page lays that over it. */
  white = 0;
  private look = { dark: uniform(new T.Vector3()), pale: uniform(new T.Vector3()), soil: uniform(new T.Vector3()), grass: uniform(new T.Vector3()), tint: uniform(new T.Vector3(1, 1, 1)), snow: uniform(0), green: uniform(1) };
  private spires: { mesh: T.Mesh; of: Rock | null }[] = []; private arches: { mesh: T.Mesh; of: Rock | null }[] = []; private trees!: T.InstancedMesh; private stones!: T.InstancedMesh;
  private spot = new T.Group(); private camps: T.Group[] = []; private ring = { ink: uniform(new T.Vector3()), size: uniform(5), full: uniform(0) }; private beam!: T.Mesh; private beamInk = uniform(new T.Vector3());
  private aims: { mesh: T.Mesh; k: { value: number }; much: { value: number } }[] = []; private plumb!: T.Mesh; private plumbInk = uniform(new T.Vector3());
  private shadow!: T.Mesh; private clouds = new Clouds(150); private bits: Bits; private tracers: Bits; private drops: Bits;
  private run: FerryRun | null = null; private last = 0; private far = 0; private stopAt: number[] = []; private seen = new Set<object>(); private eye: Eye | null = null; private shake = 0; private roll = 0; private pitch = 0; private lettered = false; private dents = 0; private kicked = -9; private nextShot = 0; private nextBoom = 0; private land0 = { x: 0, y: 0 }; private rng = new Rng(5); private downAt = false; private slammed = false;

  constructor() {
    const { scene, inside, outside, pelican: ship } = this;
    scene.background = new T.Color(0x07090c); scene.environment = reflections(); scene.environmentIntensity = 0.4;
    const key = this.lamp; key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03; key.shadow.radius = 3; Object.assign(key.shadow.camera, { left: -5, right: 5, top: 9, bottom: -9, near: 2, far: 40 });
    scene.add(key, key.target, this.soft, inside, outside, ship.group);
    this.bits = new Bits(this.chunk(), this.rock(false), 46, (o, b) => o.rotation.set(b.spin * b.age, b.spin * 1.7 * b.age, 0));
    const hot = new T.MeshBasicMaterial({ color: new T.Color(6, 2.1, 0.5) }), aim = new T.Vector3();
    const streak = (o: T.Object3D, b: { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number }) => { o.lookAt(aim.set(b.x + b.vx, b.y + b.vy, b.z + b.vz)); };
    this.tracers = new Bits(new T.BoxGeometry(0.16, 0.16, 7), hot, 40, streak); this.drops = new Bits(new T.BoxGeometry(0.1, 0.1, 0.9), hot, 46, (o, b) => { streak(o, b); o.scale.multiplyScalar(1 - b.age / b.life); });
    this.buildHangar(); this.buildTail(); this.buildLand(); this.buildGuns(); this.buildSpots(); this.buildMarks();
    for (let i = 0; i < TROOPERS; i++) { const p = trooper(this.coat); scene.add(p.body); this.troopers.push(p); }
    DIVERS.forEach((c) => { const p = soldier(c); outside.add(p.body); this.divers.push(p); }); this.favorites = new Favorites(this.divers, ...ON_SOLDIER);
    this.general.far(9); inside.add(this.general.body);
    scene.add(this.clouds.mesh, this.bits.mesh, this.tracers.mesh, this.drops.mesh);
  }
  private add(b: Batch, to: T.Object3D, casts = true): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = casts; m.receiveShadow = true; to.add(m); return m; }
  private chunk(): T.BufferGeometry { const g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.28 * Math.sin(p.getX(i) * 7) * Math.sin(p.getY(i) * 5 + 2); p.setXYZ(i, p.getX(i) * k * 1.3, p.getY(i) * k * 0.8, p.getZ(i) * k); } return toCreasedNormals(g, 0.5); }

  // The hangar.

  private buildHangar(): void {
    const b = new Batch(), W = 9.5, H = 10.5, back = 15, front = -34, long = back - front, mid = (back + front) / 2;
    b.add({ hex: 0x4c555a, tile: 'floor', rough: 0.4, metal: 0.4, scale: 1.1 }, block(0, -0.1, mid, 2 * W, 0.2, long, 0));
    // A lane to the ramp, and boxes on the floor where they have to stand.
    b.add({ ...YELLOW, tile: 'hazard', scale: 0.3 }, ...[-1, 1].map((s) => block(s * 0.52, 0.004, -0.2, 0.1, 0.012, 9.6, 0)), block(0, 0.004, front + 0.7, 2 * W, 0.012, 0.9, 0)); b.add({ hex: 0xc9ced0, rough: 0.6, metal: 0 }, ...Array.from({ length: TROOPERS }, (_, i) => waits(i)).flatMap(([x, z]) => [[0, -0.42, 0.78, 0.045], [0, 0.42, 0.78, 0.045], [-0.39, 0, 0.045, 0.84], [0.39, 0, 0.045, 0.84]].map(([dx, dz, w, d]) => block(x + dx, 0.003, z + dz, w, 0.01, d, 0))));
    const wall: Coat = { hex: 0x3e464b, tile: 'wall', rough: 0.6, metal: 0.35, scale: 1.4 };
    b.add(wall, ...[-1, 1].map((s) => block(s * (W + 0.2), H / 2, mid, 0.4, H, long, 0)), block(0, H + 0.2, mid, 2 * W, 0.4, long, 0));
    for (let z = back - 2, i = 0; z > front; z -= 4.6, i++) {
      b.add({ hex: 0x262c30, rough: 0.5, metal: 0.5 }, ...[-1, 1].map((s) => block(s * (W - 0.25), H / 2, z, 0.6, H, 0.7, 0.06)), block(0, H - 0.35, z, 2 * W, 0.8, 0.7, 0.06), ...[-1, 1].map((s) => block(0, 0, 0, 0.5, 3.2, 0.5, 0.04).rotateZ(s * 0.78).translate(s * (W - 1.5), H - 1.6, z)));
      b.add({ hex: 0xffe4b8, glow: 4 }, ...[-1, 1].map((s) => block(s * 3.1, H - 0.62, z - 2.3, 0.5, 0.08, 2.2, 0.02))); b.add({ hex: 0xffb45a, glow: 1.6 }, ...[-1, 1].map((s) => block(s * (W - 0.58), 2.4, z, 0.05, 0.9, 0.16, 0.01)));
      b.add({ ...YELLOW, tile: 'hazard', scale: 0.3 }, ...[-1, 1].map((s) => block(s * (W - 0.25), 0.55, z, 0.63, 1.1, 0.73, 0.02)));
    }
    // The way out: a frame with lights around it.
    b.add(DARK, ...[-1, 1].map((s) => block(s * (W - 0.9), H / 2, front + 0.4, 1.8, H, 0.8, 0.08)), block(0, H - 1, front + 0.4, 2 * W, 2, 0.8, 0.08)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.5 }, ...[-1, 1].map((s) => block(s * (W - 1.95), H / 2 - 1, front + 0.85, 0.35, H - 2, 0.1, 0.02)), block(0, H - 2.15, front + 0.85, 2 * W - 3.6, 0.35, 0.1, 0.02));
    b.add({ hex: 0x9fd0ff, glow: 3 }, ...[-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, i) => block(s * (W - 1.72), 1 + i * 1.35, front + 0.92, 0.06, 0.6, 0.06, 0.01))));
    // What always stands around in one.
    const box = (x: number, z: number, w: number, h: number, hex: number, y = 0) => { b.add({ hex, rough: 0.6, metal: 0.2, tile: 'ribs', scale: 0.5 }, block(x, y + h / 2, z, w, h, w * 0.8, 0.05)); b.add(DARK, ...[-1, 1].map((s) => block(x + s * w * 0.3, y + h / 2, z, 0.08, h + 0.02, w * 0.8 + 0.03, 0.01))); };
    for (const s of [-1, 1]) { box(s * 5.6, 1.2, 1.5, 1.2, 0x54603f); box(s * 6.6, -0.9, 1.3, 1.1, 0x8a6a1c); box(s * 5.5, 1.1, 1.1, 0.8, 0x4a5560, 1.2); box(s * 7.4, 3.2, 1.8, 1.7, 0x3d4a55); box(s * 7.6, -14, 1.8, 1.4, 0x54603f); box(s * 7.4, -18, 1.4, 2, 0x7a2a20); }
    b.add({ hex: 0x7a2a20, rough: 0.45, metal: 0.3 }, ...[[-4.4, -3.4], [-5, -4], [-4.3, -4.4]].map(([x, z]) => drum([[0, 0], [0.3, 0], [0.31, 0.05], [0.3, 0.44], [0.315, 0.46], [0.3, 0.48], [0.31, 0.88], [0.28, 0.9], [0, 0.88]], 22).translate(x, 0, z)));
    // The general does not stand on the floor like other people.
    b.add({ hex: 0x33393d, rough: 0.5, metal: 0.4, tile: 'tread', scale: 0.4 }, block(2.05, 0.24, -4.2, 1.3, 0.48, 1.1, 0.03)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.22 }, block(2.05, 0.42, -3.64, 1.3, 0.1, 0.02, 0.004)); b.add({ hex: 0x33393d, rough: 0.5, metal: 0.4 }, block(2.05, 0.12, -3.48, 0.8, 0.24, 0.32, 0.02));
    this.add(b, this.inside);
    // Outside: the planet, and the night over it.
    const m = new T.MeshBasicNodeMaterial(), w = 60, h = 44;
    m.colorNode = Fn(() => {
      const p = uv().sub(vec2(0.5, 0)).mul(vec2(w, h)), r = p.sub(vec2(-9, -92)).length().sub(107), star = (many: number, rare: number) => { const q = p.mul(many), cell = q.floor(), much = rand(cell.add(19.7)).pow(rare); return smoothstep(0.14, 0, q.fract().sub(0.5).sub(vec2(rand(cell), rand(cell.add(71.3))).sub(0.5).mul(0.6)).length()).mul(much); };
      const land = noise(p.add(vec2(p.y.mul(0.4), 0)), 34), cloud = smoothstep(0.5, 0.68, noise(p.mul(vec2(1, 2.2)).add(9), 21).r.mul(0.65).add(noise(p.mul(vec2(1, 1.8)), 6).g.mul(0.35))), sun = smoothstep(-26, 14, p.x.add(p.y.mul(0.8)));
      const ground = mix(mix(vec3(0.03, 0.1, 0.17), vec3(0.16, 0.15, 0.08), smoothstep(0.48, 0.54, land.r)), vec3(0.8, 0.85, 0.9), cloud.mul(0.85)).mul(sun.mul(1.5).add(0.06)).add(vec3(0.12, 0.32, 0.7).mul(smoothstep(-9, 0, r)).mul(sun.mul(0.9).add(0.15)));
      return mix(ground, vec3(0.003, 0.005, 0.012).add(vec3(0.2, 0.5, 1.1).mul(r.max(0).mul(-0.75).exp()).mul(sun.add(0.15))).add(star(1.1, 9).mul(3)).add(star(2.3, 7).mul(1.4)), smoothstep(-0.06, 0.06, r));
    })();
    const view = new T.Mesh(new T.PlaneGeometry(w, h).translate(0, h / 2 - 16, 0), m); view.position.z = front - 12; this.inside.add(view);
  }
  private letter(): void {
    this.lettered = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z: number, turn = 0) => { const m = stencil(text, w, h, ink, 800); m.position.set(x, y, z); m.rotation.y = turn; this.inside.add(m); };
    say('NO PELICAN LEAVES EMPTY', 9.6, 0.95, '#e0b21c', 0, 9.4, -33.17); say('SEAF', 0.62, 0.3, '#e0b21c', 2.05, 0.2, -3.635);
  }

  /** What the Pelican has and Frank's old one had too: legs, a ramp, and a lit way in. */
  private buildTail(): void {
    const r = new Batch(), t = new Batch(), l = new Batch(), steel: Coat = { hex: 0x4b4f53, rough: 0.6, metal: 0.5 }, dark: Coat = { hex: 0x1d2023, rough: 0.8 }, yellow: Coat = { hex: 0xd8a51e, rough: 0.6 };
    r.add(steel, block(0, 0, RAMP_LONG / 2, 1.9, 0.1, RAMP_LONG, 0.01)); for (const s of [-1, 1]) { r.add(dark, block(s * 0.95, 0.05, RAMP_LONG / 2, 0.12, 0.16, RAMP_LONG, 0.01)); r.add(yellow, block(s * 0.8, 0.06, RAMP_LONG / 2, 0.1, 0.02, RAMP_LONG - 0.2, 0)); } r.add(dark, ...Array.from({ length: 9 }, (_, i) => block(0, 0.065, 0.4 + i * 0.46, 1.5, 0.05, 0.07, 0))); r.add({ ...YELLOW, tile: 'hazard', scale: 0.22 }, block(0, 0.02, RAMP_LONG - 0.02, 1.8, 0.09, 0.05, 0.004));
    this.add(r, this.ramp); this.ramp.position.set(...HINGE);
    for (const s of [-1, 1]) { t.add(steel, block(s * 0.95, 1.05, 4.2, 0.12, 1.7, 1.5, 0.01)); t.add(yellow, block(s * 0.95, 1.05, 4.97, 0.13, 1.7, 0.08, 0.004)); } t.add(steel, block(0, 1.92, 4.2, 2.02, 0.12, 1.5, 0.01)); t.add({ hex: 0xff5a2a, glow: 2.4 }, ...[-1, 1].map((s) => block(s * 0.72, 1.8, 4.98, 0.2, 0.05, 0.03, 0.004)));
    this.add(t, this.pelican.group);
    const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }); m.colorNode = mix(vec3(0.02, 0.022, 0.025), mix(vec3(0.5, 0.42, 0.3), vec3(2.1, 1.9, 1.55), smoothstep(0.15, 0.95, uv().y)).mul(smoothstep(0.5, 0.34, uv().x.sub(0.5).abs()).mul(0.6).add(0.4)), this.glow);
    const mouth = new T.Mesh(new T.PlaneGeometry(1.75, 1.62), m); mouth.position.set(0, 1.05, 3.62);
    for (const [x, z] of [[-1.25, -3.1], [1.25, -3.1], [-0.95, 4.3], [0.95, 4.3]]) l.add({ hex: 0x3a3d40, rough: 0.5, metal: 0.5 }, rod([x, -0.15, z], [x, -1.65, z], 0.115, 10), drum([[0, -FEET], [0.55, -FEET], [0.55, -FEET + 0.04], [0.42, -FEET + 0.16], [0, -FEET + 0.16]], 14).translate(x, 0, z));
    this.add(l, this.legs); this.pelican.group.add(this.ramp, mouth, this.legs);
  }

  // The land.

  /** Everything far off leans with the valley, so that it winds, but what is close is where the rules say it is. */
  private bent(p: Vec3): Vec3 { const d = p.z.min(0).div(-300), k = d.mul(d); return p.add(vec3(this.curve.x.mul(k), this.curve.y.mul(k), 0)); }
  private lean(o: T.Object3D, x: number, y: number, z: number): void { const k = (Math.min(0, z) / 300) ** 2; o.position.set(x + this.curve.value.x * k, y + this.curve.value.y * k, z); }
  private washed(color: Vec3, reach = 430): Vec3 { const dir = positionWorld.sub(cameraPosition).normalize(), far = positionView.length().div(reach); return mix(color, air(dir), float(1).sub(far.pow(1.5).negate().exp())).mul(this.look.tint); }
  /** Stone: beds of pale and dark, cracks, and snow on what is flat. `p` is in meters, `fold` how deep in a gully it is. */
  private stone(p: Vec3, fold: Float): Vec3 {
    const { dark, pale, snow } = this.look, side = p.x.add(p.z), n = normalWorld, wide = noise(vec2(side, p.y), 47), near = bright(texture(rockPhoto, vec2(side, p.y.mul(1.4)).div(13)).rgb), broad = bright(texture(rockPhoto, vec2(p.y.mul(1.2), p.x.sub(p.z)).div(37)).rgb), cut = near.mul(0.62).add(broad.mul(0.38));
    const bed = p.y.add(wide.r.mul(6)).add(p.x.mul(0.12)), beds = noise(vec2(bed.mul(0.9), 3.7), 17).g.mul(0.6).add(noise(vec2(bed, 9.1), 4.1).r.mul(0.4)), face = mix(vec3(dark), vec3(pale), smoothstep(0.33, 0.67, beds)).mul(cut.mul(0.85).add(0.2)).mul(fold.mul(0.5).oneMinus());
    const hold = smoothstep(0.5, 0.62, n.y.add(cut.sub(1).mul(0.16)).add(wide.g.sub(0.5).mul(0.35)).add(fold.mul(0.2))).mul(snow);
    return mix(face, mix(vec3(0.4, 0.44, 0.52), vec3(0.54, 0.57, 0.62), near.mul(0.5)), hold).mul(light(fold.mul(0.4).oneMinus(), 0.2).add(0.05));
  }
  private rock(big: boolean): T.MeshBasicNodeMaterial {
    const m = new T.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => vec4(this.washed(this.stone(big ? positionWorld.sub(vec3(0, 0, this.slid)) : positionLocal.mul(3), big ? attribute<'float'>('fold', 'float').clamp(0, 1) : float(0.2))), 1))();
    return m;
  }
  /** How high the land is: flat where the Pelican may go, and then up into walls with ribs. */
  private tall(at: Vec2): Float {
    const read = (meters: number, dx = 0) => texture(mottle, at.add(dx).div(meters)).level(float(Math.max(0, Math.log2((256 * STEP) / meters)))), off = at.x.add(read(310).r.sub(0.5).mul(16)).abs(), up = smoothstep(23, 78, off), rib = read(150, 40).g.sub(0.5).abs().mul(2).oneMinus(), fine = read(47, 11).r.sub(0.5).abs().mul(2).oneMinus();
    return up.mul(up).mul(rib.mul(62).add(26)).add(up.mul(fine.mul(17))).add(smoothstep(60, 190, off).mul(rib.mul(60).add(10))).add(smoothstep(12, 24, off).mul(read(23).r.mul(2.2))) as unknown as Float;
  }
  private buildLand(): void {
    const { outside, look } = this, dome = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false });
    dome.fragmentNode = Fn(() => vec4(sky(positionWorld.sub(cameraPosition).normalize()).mul(look.tint), 1))(); const ball = new T.Mesh(new T.SphereGeometry(1800, 32, 20), dome); ball.renderOrder = -5; ball.frustumCulled = false; outside.add(ball);
    // A sheet whose corners stay on the same spots of the land while it goes by: it only jumps by whole rows.
    const xs: number[] = []; for (let i = -34; i <= 34; i++) { const u = i / 34; xs.push(Math.sign(u) * (Math.abs(u) * 62 + Math.abs(u) ** 4 * 230)); }
    const g = new T.PlaneGeometry(1, 1, xs.length - 1, ROWS), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, xs[i % xs.length], 0, 48 - Math.floor(i / xs.length) * STEP); const turn = g.index!.array; for (let i = 0; i < turn.length; i += 3) [turn[i], turn[i + 1]] = [turn[i + 1], turn[i]];
    const m = new T.MeshBasicNodeMaterial(), slid = this.slid, spot = positionGeometry.add(vec3(0, 0, slid.mod(STEP))), at = vec2(spot.x, spot.z.sub(slid)), high = this.tall(at), e = 3, slope = varying(vec3(high.sub(this.tall(at.add(vec2(e, 0)))), e, high.sub(this.tall(at.add(vec2(0, e))))).normalize());
    m.positionNode = this.bent(vec3(spot.x, high, spot.z));
    m.fragmentNode = Fn(() => {
      const w = vec3(varying(at.x), varying(high), varying(at.y)), q = vec2(w.x, w.z), n = slope.normalize(), wide = noise(q, 160), mid = noise(q.add(31), 37), fine = noise(q, 7), soil = texture(soilPhoto, q.div(5.3)).rgb.mul(mid.r.mul(0.8).add(0.6)), grit = bright(soil), blades = texture(grassPhoto, q.div(7.3)).rgb.mul(fine.r.mul(0.6).add(0.7));
      const floor = mix(soil.mul(look.soil), blades.mul(look.grass), smoothstep(0.46, 0.54, wide.r.mul(0.5).add(mid.g.mul(0.5)).add(bright(blades).sub(grit).mul(0.03))).mul(look.green)), white = smoothstep(0.56, 0.68, mid.r.mul(0.55).add(fine.g.mul(0.25)).add(wide.b.mul(0.2))).mul(look.snow);
      const side = w.x.add(w.z.mul(0.8)), near = bright(texture(rockPhoto, vec2(side, w.y.mul(1.3)).div(19)).rgb), broad = bright(texture(rockPhoto, vec2(w.y.mul(1.1), w.z.sub(w.x)).div(61)).rgb), cut = near.mul(0.6).add(broad.mul(0.4)), bed = w.y.add(wide.r.mul(24)).add(mid.r.mul(4)).add(w.z.mul(0.05)), beds = noise(vec2(bed.mul(0.9), 3.7), 29).g.mul(0.6).add(noise(vec2(bed, 9.1), 7.3).r.mul(0.4));
      const stone = mix(vec3(look.dark), vec3(look.pale), smoothstep(0.33, 0.67, beds)).mul(cut.mul(0.85).add(0.22)), hold = smoothstep(0.62, 0.78, n.y.add(cut.sub(1).mul(0.12)).add(fine.r.sub(0.5).mul(0.2))).mul(look.snow);
      const steep = smoothstep(0.93, 0.8, n.y.add(grit.sub(1).mul(0.03))), color = mix(mix(floor, vec3(0.4, 0.44, 0.52), white.mul(0.85)), mix(stone, vec3(0.42, 0.46, 0.54), hold), steep);
      return vec4(this.washed(color.mul(light(cut.mul(0.2).add(0.8), 0.05, n))), 1);
    })();
    const land = new T.Mesh(g, m); land.frustumCulled = false; outside.add(land);

    const stone = this.rock(true), shapes = [3, 8, 14].map((s) => pillar(s)), bridges = [2, 9].map((s) => span(s));
    for (let i = 0; i < 9; i++) { const mesh = new T.Mesh(shapes[i % 3], stone); mesh.visible = false; outside.add(mesh); this.spires.push({ mesh, of: null }); }
    for (let i = 0; i < 3; i++) { const mesh = new T.Mesh(bridges[i % 2], stone); mesh.visible = false; outside.add(mesh); this.arches.push({ mesh, of: null }); }
    // Trees or boulders, and pillars at the foot of the walls. They go around and around without anybody telling them.
    const r = new Rng(12), around = (shape: T.BufferGeometry, many: number, m: T.MeshBasicNodeMaterial, place: () => [number, number, number, number]) => {
      const g = shape.clone(), spots = new Float32Array(many * 4); for (let i = 0; i < many; i++) spots.set(place(), i * 4); g.setAttribute('spot', new T.InstancedBufferAttribute(spots, 4));
      const at = attribute<'vec4'>('spot', 'vec4'), z = at.y.add(slid).mod(LAP).sub(LAP - 40), turn = at.w, c = turn.cos(), s = turn.sin(), l = positionGeometry.mul(at.z), placed = vec3(l.x.mul(c).add(l.z.mul(s)).add(at.x), l.y.add(this.tall(vec2(at.x, z.sub(slid)))).sub(0.2), l.z.mul(c).sub(l.x.mul(s)).add(z));
      m.positionNode = this.bent(placed); const o = new T.InstancedMesh(g, m, many); for (let i = 0; i < many; i++) o.setMatrixAt(i, new T.Matrix4()); o.frustumCulled = false; outside.add(o); return o;
    };
    const wood = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), lit = attribute<'float'>('temp', 'float'), odd = rand(attribute<'vec4'>('spot', 'vec4').xy);
    wood.fragmentNode = Fn(() => vec4(this.washed(mix(mix(vec3(0.02, 0.042, 0.028), vec3(0.09, 0.1, 0.04), varying(odd)).mul(lit.mul(lit).mul(1.7).add(0.1)), vec3(0.62, 0.66, 0.74), smoothstep(0.75, 0.95, lit).mul(look.snow).mul(0.6)).mul(light(lit.clamp(0, 1).mul(0.7).add(0.3), 0.5))), 1))();
    const between = (a: number, b: number) => (r.next() < 0.5 ? -1 : 1) * (a + r.next() * (b - a)), kin = conifer(new Rng(3), 'spruce', 1);
    this.trees = around(kin, TREES, wood, () => [between(21, 66), r.next() * LAP, 0.8 + r.next() * 0.9, r.next() * 6.28]);
    const boulder = this.chunk(); const far = new T.MeshBasicNodeMaterial(); far.fragmentNode = Fn(() => vec4(this.washed(this.stone(positionLocal.sub(vec3(0, 0, slid)), float(0.15))), 1))();
    const crag = new T.MeshBasicNodeMaterial(); crag.fragmentNode = Fn(() => vec4(this.washed(this.stone(positionLocal.sub(vec3(0, 0, slid)), attribute<'float'>('fold', 'float').clamp(0, 1))), 1))();
    around(pillar(21, 30, 18).scale(1, 7, 1), 26, crag, () => [between(27, 44), r.next() * LAP, 2.4 + r.next() ** 2 * 3.4, r.next() * 6.28]);
    this.stones = around(boulder, 110, far, () => [between(9, 46), r.next() * LAP, 0.5 + r.next() ** 3 * 3.4, r.next() * 6.28]);
  }

  /** What shoots at you: a mast with two barrels and a red eye. */
  private buildGuns(): void {
    const b = new Batch(), skin: Coat = { hex: 0x4a3d3a, rough: 0.55, metal: 0.5, worn: 0.5 };
    b.add(DARK, drum([[0, 0], [2.4, 0], [2, 2], [1.1, 4], [0.9, 13], [1.8, 14], [1.8, 14.6], [0, 14.6]], 12)); b.add(skin, block(0, 15.8, 0, 3, 2.2, 3.4, 0.3), block(0, 17.2, -0.3, 1.6, 0.8, 1.8, 0.2), ...[-1, 1].map((s) => block(s * 1.9, 15.8, 0.4, 0.7, 1.4, 2.2, 0.15))); b.add(STEEL, ...[-1, 1].map((s) => rod([s * 1.9, 16, 1.4], [s * 1.9, 17.6, 6], 0.24, 10))); b.add({ hex: 0xff2a12, glow: 5 }, block(0, 16, 1.75, 1.7, 0.3, 0.1, 0.03), block(0, 17.7, -0.3, 0.3, 0.3, 0.3, 0.05));
    const g = b.build(); for (let i = 0; i < 4; i++) { const m = new T.Mesh(g, this.coat); m.rotation.y = i % 2 ? -0.5 : 0.5; this.outside.add(m); this.masts.push(m); }
  }
  private masts: T.Mesh[] = []; private nextDirt = 0;
  /** Where they get out: a ring on the ground, a light you see from far off, and some of their friends' sandbags. */
  private buildSpots(): void {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), { ink, size, full } = this.ring, wide = 30; // over the ground, not added to it: on orange sand green would turn yellow
    m.colorNode = vec3(ink); m.opacityNode = Fn(() => { const p = uv().sub(0.5).mul(wide), r = p.length(), a = p.y.atan(p.x), band = (at: Float, w: number) => smoothstep(w, w * 0.45, r.sub(at).abs()); return band(size, 0.34).add(band(size.add(1.1), 0.16).mul(a.mul(16 / 6.2832).fract().sub(0.5).abs().mul(2).smoothstep(0.35, 0.5)).mul(0.8)).add(smoothstep(size, size.mul(0.2), r).mul(0.16).mul(full.mul(1.4).add(1))).min(0.95).mul(vec3(ink).length().smoothstep(0, 0.6)); })();
    const o = new T.Mesh(new T.PlaneGeometry(wide, wide).rotateX(-Math.PI / 2), m); o.position.y = 0.35; o.renderOrder = 2; this.spot.add(o);
    const b = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }), off = uv().x.sub(0.5).abs().mul(2);
    b.colorNode = vec3(this.beamInk).mul(float(1).sub(off).pow(2.4).add(smoothstep(0.16, 0, off).mul(1.3))).mul(uv().y.oneMinus().mul(0.7).add(0.3)); this.beam = new T.Mesh(new T.PlaneGeometry(2.6, 170).translate(0, 85, 0), b); this.beam.renderOrder = 8; this.spot.add(this.beam);
    const bag: Coat = { hex: 0x8a7a58, rough: 0.95, metal: 0, scale: 0.4 }, sack = (x: number, y: number, z: number, turn: number) => block(0, 0, 0, 0.78, 0.26, 0.4, 0.11).rotateY(turn).translate(x, y, z);
    for (let k = 0; k < 2; k++) {
      const c = new Batch(), g = new T.Group();
      for (const s of [-1, 1]) for (let row = 0; row < 4; row++) for (let i = 0; i < 9 - row; i++) { const a = 0.25 + ((i + row * 0.5) / 9) * 1.35 - 0.7, R = 11.5; c.add(bag, sack(s * Math.cos(a) * R, 0.13 + row * 0.24, Math.sin(a) * R - 1, -s * a + Math.PI / 2 + (chance(i * 7 + row) - 0.5) * 0.2)); }
      const x = k ? 8.6 : -8.6; c.add({ hex: 0x4d5340, rough: 0.7, metal: 0.2, tile: 'ribs', scale: 0.8 }, block(x, 1.2, -17, 4, 2.4, 3.2, 0.1), block(-x, 0.5, -15, 1.6, 1, 1.2, 0.06), block(-x + 0.3, 1.35, -15, 1, 0.7, 0.9, 0.05)); c.add(DARK, block(x - Math.sign(x) * 2.02, 1, -17, 0.04, 1.9, 1.2, 0.01), rod([x, 2.4, -17], [x, 5, -17], 0.06, 8), block(x, 2.5, -17, 4.3, 0.2, 3.5, 0.04)); c.add({ hex: 0x1d4f8c, rough: 0.8, metal: 0 }, block(x + 1, 4.4, -17, 1.9, 1.1, 0.04, 0.01)); c.add({ hex: 0xe6b81e, rough: 0.8, metal: 0 }, block(x + 1, 4.4, -16.97, 0.5, 0.5, 0.04, 0.01));
      this.add(c, g, false); this.camps.push(g); this.spot.add(g);
    }
    this.outside.add(this.spot);
    const s = new Batch(); s.add({ hex: 0x2b2f33, rough: 0.5, metal: 0.4 }, block(0, 0.2, 0, 0.42, 0.4, 0.34, 0.04)); s.add({ hex: 0xff8a1c, glow: 3.4 }, block(0, 0.2, 0, 0.43, 0.09, 0.35, 0.02), block(0, 0.2, 0, 0.09, 0.3, 0.352, 0.01)); s.add(STEEL, block(0, 0.43, 0, 0.2, 0.04, 0.05, 0.01)); this.add(s, this.crate); this.outside.add(this.crate);
    // What the sun throws under the Pelican.
    const sun = new T.Vector3(-0.05, 1, -0.05).normalize(), { x, z, across, canvas } = castBy(this.pelican.group, sun, 0.8); const sh = this.shadow = new T.Mesh(new T.PlaneGeometry(across, across).rotateX(-Math.PI / 2).translate(x, 0, z), new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false })); sh.renderOrder = 1; sh.position.y = 0.3; this.outside.add(sh);
  }
  /** Where a shell will go off, and a line from the ramp to the ground. */
  private buildMarks(): void {
    for (let i = 0; i < 5; i++) {
      const k = uniform(0), much = uniform(0), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false }), p = uv().sub(0.5).mul(2), r = p.length(), a = p.y.atan(p.x), band = (at: Float, w: number) => smoothstep(w, w * 0.4, r.sub(at).abs()), closes = k.oneMinus().mul(0.42).add(0.5);
      m.colorNode = vec3(3.2, 0.13, 0.05); m.opacityNode = band(float(0.5), 0.022).add(band(closes, 0.03).mul(a.mul(4 / 6.2832).add(k.mul(0.5)).fract().sub(0.5).abs().mul(2).smoothstep(0.3, 0.36))).add(smoothstep(0.51, 0.5, r).mul(k.mul(0.12).add(0.04))).min(1).mul(much);
      const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), m); mesh.renderOrder = 20; mesh.visible = false; this.outside.add(mesh); this.aims.push({ mesh, k, much });
    }
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }); m.colorNode = vec3(this.plumbInk).mul(float(1).sub(uv().x.sub(0.5).abs().mul(2)).pow(2)).mul(uv().y.mul(0.6).add(0.4)); this.plumb = new T.Mesh(new T.PlaneGeometry(0.5, 1).translate(0, 0.5, 0), m); this.plumb.renderOrder = 7; this.outside.add(this.plumb);
  }

  // What the page asks.

  resize(w: number, h: number): void { this.size = { w, h }; this.camera.aspect = w / h; this.monitorCamera.aspect = 0.82 / 0.56; }
  private page(v: T.Vector3): Point & { behind: boolean } { v.project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h, behind: v.z > 1 }; }
  /** Where the head of a trooper is on the page. */
  toHead(i: number): Point { const [x, z] = waits(i); return this.page(new T.Vector3(x, HEAD + 0.35, z)); }
  toGeneral(): Point { return this.page(new T.Vector3(2.05, 2.7, -4.2)); }
  /** Who is under a thumb. The nearest row wins. */
  who(px: number, py: number, waiting: (i: number) => boolean): number {
    let best = -1, least = Infinity;
    for (let i = 0; i < TROOPERS; i++) { if (!waiting(i)) continue; const [x, z] = waits(i), top = this.page(new T.Vector3(x, 1.95, z)), foot = this.page(new T.Vector3(x, 0, z)), half = (foot.y - top.y) * 0.24, dx = Math.max(0, Math.abs(px - top.x) - half), dy = Math.max(0, top.y - 6 - py, py - foot.y - 6), away = Math.hypot(dx, dy) - z * 0.6; if (Math.hypot(dx, dy) < 26 && away < least) { least = away; best = i; } }
    return best;
  }
  /** Where the next spot is on the page. */
  toSpot(): (Point & { behind: boolean }) | null { return this.spot.visible ? this.page(this.spot.position.clone().setY(this.spot.position.y + 3)) : null; }
  toShip(): Point { return this.page(this.pelican.group.position.clone()); }
  showEverything(): void {
    this.inside.visible = this.outside.visible = this.spot.visible = this.crate.visible = true; for (const g of this.camps) g.visible = true; for (const o of [...this.spires, ...this.arches, ...this.aims]) o.mesh.visible = true; for (const p of [...this.troopers, ...this.divers]) p.body.visible = true; this.trees.visible = this.stones.visible = this.plumb.visible = this.shadow.visible = true;
    this.clouds.add(0, 5, -20, [0, 0, 0], 1, 9, [1, 1, 1, 1]); this.clouds.update(0.01, 0, this.camera.quaternion);
    this.scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; this.shown.push(o); } });
  }
  private shown: T.Object3D[] = [];

  // Every frame.

  private begin(run: FerryRun): void {
    this.run = run; this.last = run.time; this.far = 0; this.stopAt = []; this.seen.clear(); this.eye = null; this.shake = this.roll = this.pitch = 0; this.dents = 0; this.kicked = -9; this.nextShot = this.nextBoom = 0; this.downAt = this.slammed = false; this.rng = new Rng(run.seed + 7);
    for (const s of [...this.spires, ...this.arches]) { s.of = null; s.mesh.visible = false; } this.nextDirt = 0; this.clouds.clear(); this.bits.clear(); this.tracers.clear(); this.drops.clear(); this.favorites.wear(onGround(run.diver));
    const land = LANDS[run.seed % LANDS.length], { look } = this; for (const k of ['dark', 'pale', 'soil', 'grass', 'tint'] as const) look[k].value.fromArray(land[k]); look.snow.value = land.snow; look.green.value = land.green; this.sun.fromArray(land.sun).normalize(); this.trees.visible = !!land.green;
  }
  private sun = new T.Vector3(0, 1, 0);

  update(run: FerryRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    for (const o of this.shown.splice(0)) o.frustumCulled = true;
    if (run !== this.run) this.begin(run);
    const t = run.time, step = Math.max(0, Math.min(0.1, t - this.last)), q = run.q, home = run.phase === 'board' || run.phase === 'shut'; this.last = t;
    this.inside.visible = home; this.outside.visible = !home; this.general.body.visible = home;
    if (home) this.hangar(run, t, q, step, still); else this.valley(run, t, q, step, still);
    this.shake *= Math.exp(-step * 3.2);
    this.white = run.phase === 'shut' ? smooth(SHUTS + LEAVES - 0.55, SHUTS + LEAVES - 0.05, q) : run.phase === 'fly' && !run.leg ? 1 - smooth(0.05, 0.9, q) : 0;
    const slide = home ? 0 : run.speed; this.clouds.update(step, slide, this.camera.quaternion); this.bits.update(step, 26, home ? 0 : 0.2); this.tracers.update(step, 0); this.drops.update(step, 9);
  }

  private aimAt(want: Eye, step: number, quick: number, still: boolean, t: number): void {
    const e = this.eye ??= { ...want }, k = step ? 1 - Math.exp(-step * quick) : 0; for (const a of Object.keys(e) as (keyof Eye)[]) e[a] += (want[a] - e[a]) * k;
    const jolt = still ? 0 : this.shake;
    for (const c of [this.camera, this.monitorCamera]) {
      c.fov = (2 * Math.atan(Math.tan((e.fov * Math.PI) / 360) * Math.max(1, 1.05 / c.aspect)) * 180) / Math.PI; c.position.set(e.x + jolt * 0.7 * Math.sin(t * 71), e.y + jolt * 0.7 * Math.sin(t * 83), e.z); c.lookAt(e.tx, e.ty, e.tz); c.rotateZ(this.roll * 0.22 + jolt * 0.03 * Math.sin(t * 61)); c.updateProjectionMatrix(); c.updateMatrixWorld();
    }
  }

  private hangar(run: FerryRun, t: number, q: number, step: number, still: boolean): void {
    const { pelican: ship, general: g, lamp } = this, shut = run.phase === 'shut', up = shut ? smooth(0.9, SHUTS, q) : 0, go = shut ? Math.max(0, q - SHUTS) : 0, s = still ? 1 : t;
    sunward.value.set(0.35, 0.78, 0.5).normalize(); lamp.color.setHex(0xffe6c4); lamp.intensity = 3; lamp.position.set(-3.5, 13, 9); lamp.target.position.set(0, 0, -1); lamp.shadow.intensity = 1; lamp.shadow.autoUpdate = true; this.soft.intensity = 0.75; this.legs.visible = true;
    ship.group.position.set(0, FEET + up * 1.5 + go * go * 1.2 + (up ? 0.06 * Math.sin(s * 5) : 0), STAND - go ** 2.6 * 9); ship.group.rotation.set(-go * 0.1, 0, up * 0.012 * Math.sin(s * 3)); ship.pose(1 - Math.min(1, go * 1.2) * 0.6, 0, shut ? 0.4 + up * 0.8 + go * 0.8 : 0.05); ship.lamps.value = t % 1.1 < 0.12 ? 1 : 0.12;
    const open = shut ? 1 - smooth(0.15, 0.85, q) : 1; this.ramp.rotation.x = RAMP_TURN * open; this.glow.value = Math.max(0.15, open);
    if (up > 0.3 && Math.floor(t * 18) !== Math.floor((t - step) * 18)) for (const k of [-1, 1]) this.clouds.add(k * (3 + chance(t) * 4), 0.4, STAND + 2 + chance(t + k) * 5, [k * 7, 1.4, 5], 2.2, 1.1, [0.3, 0.3, 0.31, 0.3], 0);
    this.troopers.forEach((p, i) => {
      const w = run.troopers[i], [x, z] = waits(i), since = t - w.sentAt; p.body.rotation.set(0, 0, 0); p.body.position.set(x, 0, z); p.body.visible = since < BOARDS;
      if (since < 0) {
        p.stand(); const woke = t - w.wokenAt;
        if (w.asleep) { p.bow(0.34 + 0.05 * Math.sin(s * 1.3 + i), 0.1 * Math.sin(s * 0.7 + i)); p.head.rotation.set(-0.75, 0, 0.12); } else if (woke < 0.5) { p.leap(Math.sin((woke / 0.5) * Math.PI)); p.body.position.y = 0.2 * Math.sin((woke / 0.5) * Math.PI); }
        else if (t < 1.4 && i % 2 === 0) p.hail(smooth(0.1, 0.4, t) * (1 - smooth(1.1, 1.4, t))); else p.head.rotation.y = 0.14 * Math.sin(s * 0.6 + i * 2.1);
        return;
      }
      if (since > BOARDS) return;
      // Out into the lane, up the ramp, and gone.
      const lane = Math.sign(x) * 0.24, foot = STAND + HINGE[2] + 4.05, door = STAND + DOOR, pts: [number, number, number][] = [[x, 0, z], [lane, 0, z - 1.3], [lane, 0, foot], [lane * 0.7, FEET + HINGE[1] + 0.1, door]], long = pts.slice(1).map((b, k) => Math.hypot(b[0] - pts[k][0], b[1] - pts[k][1], b[2] - pts[k][2])), all = long.reduce((a, b) => a + b);
      let far = all * Math.min(1, (since / BOARDS) ** 1.25 * 0.999), k = 0; while (k < 2 && far > long[k]) far -= long[k++]; const f = far / long[k], a = pts[k], b = pts[k + 1];
      p.body.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f); p.body.rotation.y = Math.atan2(a[0] - b[0], a[2] - b[2]) * (k ? 1 : 1 - f * 0.6); p.sprint(since * 15 + i);
    });
    // The general, who counts them.
    const { person: p, face, body } = g, talks = (t > LISTENS - 0.2 && t < LISTENS + 3) || (shut && q < 1.5), k = 0.5 + 0.5 * Math.sin(s * 1.5), last = Math.max(-9, ...run.troopers.map((w) => (w.sentAt <= t ? w.sentAt : -9))), sends = t - last < 0.7 || run.late;
    body.position.set(2.05, 0.48, -4.2); body.rotation.set(0, Math.PI + 0.32, 0); p.stand(); body.updateMatrixWorld(true); g.smokes(talks ? 0.8 : 0.1, s); g.ember.value = 0.4 + 0.3 * Math.sin(s * 1.9); face.set(talks ? 0.12 + 0.25 * Math.abs(Math.sin(s * 9)) : 0.02, -0.6); face.look(0, 0); p.head.rotation.set(0.04, 0.3 * Math.sin(s * 0.8), 0);
    // The slabs on his shoulders are in the way of an ordinary salute, so his hands go where they can be seen: to his brow, to the ramp, or a fist for democracy.
    const at = (x: number, y: number, z: number, out: number) => p.touch(1, body.localToWorld(new T.Vector3(x, y, z)), out);
    if (shut && q > 0.9) at(0.17, 1.71, -0.2, 1); else if (sends) at(0.62, 1.34 + 0.05 * Math.sin(s * 11), -0.3, 0.3); else if (talks) at(0.2, 1.24 + 0.14 * k, -0.47, 0.35);
    const wide = this.size.w / this.size.h > 0.8;
    this.roll = 0; this.shake = Math.max(this.shake, up * 0.03 + go * 0.12);
    this.aimAt({ x: 0, y: (wide ? 5.2 : 6.3) - up * 0.9, z: (wide ? 14 : 15.6) - up * 1.2, tx: 0, ty: (wide ? 1.4 : 1.35) + up * 1.9 + go * 0.6, tz: -4, fov: wide ? 42 : 24 }, step, 3, still, t);
  }

  private valley(run: FerryRun, t: number, q: number, step: number, still: boolean): void {
    const { pelican: ship, camera, lamp } = this, fly = run.phase === 'fly', hover = run.phase === 'hover', land = run.phase === 'land', s = still ? 1 : t, off = run.toSpot;
    sunward.value.copy(this.sun); lamp.color.setHex(0xffd9a8); lamp.intensity = 3.2; lamp.position.copy(this.sun).multiplyScalar(30); lamp.target.position.set(0, 0, 0); lamp.shadow.intensity = 0; lamp.shadow.autoUpdate = false; this.soft.intensity = 3.4;
    this.far = run.far + run.seed % 5000; this.slid.value = this.far;
    // The valley winds, but not where they have to stop.
    const calm = Math.min(1, off / 260) * (fly ? smooth(0, 1.5, run.leg ? q : 2) : 0); this.curve.value.set(Math.sin(this.far * 0.0042 + run.seed) * 46 * calm, Math.sin(this.far * 0.0067 + 1) * 15 * calm);
    if (land && this.land0.x === 1e9) this.land0 = { x: run.x, y: run.y }; if (!land) this.land0.x = 1e9;

    // The Pelican.
    const open = hover ? smooth(0, 0.5, q) : fly && run.leg ? 1 - smooth(0.1, 0.8, q) : 0, down = land ? 1 - (1 - Math.min(1, q / 1.05)) ** 2.2 : 0, ease = Math.min(1, step * 8), hurt = t > run.hitAt ? Math.exp(-(t - run.hitAt) * 2.8) : 0, kick = t > run.kickAt ? Math.exp(-(t - run.kickAt) * 3) : 0, brake = fly && run.arriving ? Math.sin(Math.min(1, (q - run.rules.leg + ARRIVES) / ARRIVES) * Math.PI) : 0;
    this.roll += (-run.vx * (fly ? 0.026 : 0.02) - this.roll) * ease; this.pitch += ((fly ? run.vy * 0.016 : 0) + brake * 0.3 - (fly && run.leg && q < 1.2 ? Math.sin((q / 1.2) * Math.PI) * 0.18 : 0) - this.pitch) * ease;
    const x = land ? this.land0.x * (1 - down) : run.x, y = land ? FEET + (this.land0.y - FEET) * (1 - down) - Math.exp(-Math.max(0, q - 1) * 5) * Math.sin(Math.min(1, Math.max(0, q - 1) * 3) * Math.PI) * 0.35 : run.y + 0.12 * Math.sin(s * 2.3);
    ship.group.position.set(x, y, 0); const off2 = land ? Math.max(0, q - HOME - 1.1) : 0; ship.group.position.y += off2 * off2 * 3.2; ship.group.position.z -= off2 ** 3 * 2.2; ship.group.rotation.set(land ? 0.1 * (1 - down) - 0.1 * smooth(0.3, 1.4, off2) : this.pitch + hurt * 0.16 * Math.sin(t * 25), -run.vx * (fly ? 0.012 : 0.004), land ? 0 : this.roll + hurt * 0.3 * Math.sin(t * 21) + kick * 0.16 * Math.sin(t * 17));
    const hang = land ? 1 : hover ? 1 : run.arriving ? smooth(0, 0.7, (q - run.rules.leg + ARRIVES) / ARRIVES) : run.leg ? 1 - smooth(0.2, 1.4, q) : 0; ship.pose(0.05 + 0.95 * hang, run.vx * 0.012, land ? 1.1 - 0.95 * smooth(1, 2.2, q) + 1.4 * smooth(-0.5, 0.4, q - HOME - 1.1) : 0.95 + brake * 0.6 + (fly && q < 1 && run.leg ? 0.9 : 0)); ship.lamps.value = t % 1.1 < 0.12 ? 1 : 0.12; this.legs.visible = land || (hover || (run.arriving && run.leg === STOPS)) && hang > 0.6;
    // At the end the ramp has its own opinion on who may come along.
    this.ramp.rotation.x = land ? RAMP_TURN * (smooth(RAMP, RAMP + 0.6, q) * (1 - smooth(SLAM, SLAM + 0.35, q)) + smooth(AGAIN, AGAIN + 0.5, q)) * (1 - smooth(HOME + 0.5, HOME + 1, q)) : open * 0.3; this.glow.value = land ? smooth(0, 0.3, this.ramp.rotation.x) : Math.max(0.1, open);
    const high = Math.max(0, y - 0.3); this.shadow.position.set(x - (this.sun.x / this.sun.y) * high * 0.6, 0.34, -(this.sun.z / this.sun.y) * high * 0.6); (this.shadow.material as T.MeshBasicMaterial).opacity = 0.6 * smooth(26, 3, high); this.shadow.rotation.y = ship.group.rotation.y;

    this.rocks(run, t); this.guns(run, t, step, x, y); this.goals(run, t, q, x, y, off); this.jumpers(run, t, step, x, y); this.squad(run, q, t, s);
    // Smoke from whatever has been hit.
    if (run.dents && fly && Math.floor(t * 16) !== Math.floor((t - step) * 16)) { const side = chance(run.dents) < 0.5 ? -1 : 1; this.clouds.add(x + side * 4.6, y + 1.4, 3.2, [side, 1.5, 0], 1 + 0.35 * Math.min(4, run.dents), 0.75, [0.06, 0.055, 0.055, 0.75], 0.45); }
    if (run.dents > this.dents) { this.dents = run.dents; this.shake = 1; this.smash(run, x, y); }
    if (run.kickAt > this.kicked) { this.kicked = run.kickAt; this.shake = 0.5; const side = -Math.sign(run.vx) || 1; this.burst(x + side * 9, y - 2, -5, 0.8); }
    if (hover || (land && (q < 2 || q > HOME + 0.6))) { const much = land && q < 3 ? 1 - smooth(1, 2, q) : 1; if (Math.floor(t * 20) !== Math.floor((t - step) * 20)) { const a = chance(Math.floor(t * 20)) * 6.28, far = 5 + 3 * chance(t); this.clouds.add(x + Math.cos(a) * far, 0.7, 1 + Math.sin(a) * far, [Math.cos(a) * 9, 1.2, Math.sin(a) * 9], 2.6, 1.2, [...this.dusty(), 0.32 * much] as [number, number, number, number], 1, 1.5); } }
    if (land && q > 1 && !this.downAt) { this.downAt = true; this.shake = 0.6; for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.28; this.clouds.add(Math.cos(a) * 3, 0.5, Math.sin(a) * 4, [Math.cos(a) * 14, 1, Math.sin(a) * 14], 3, 1.5, [...this.dusty(), 0.5] as [number, number, number, number]); } }
    if (land && q > SLAM + 0.3 && !this.slammed) { this.slammed = true; this.shake = 0.25; }

    // What the wind and the guns throw up on the way: it goes by as fast as the land does.
    if (fly && Math.floor(t * 16) !== Math.floor((t - step) * 16)) { const n = Math.floor(t * 16), side = (chance(n) - 0.5) * 2; this.clouds.add(side * 24, 0.6 + chance(n + 9) * 2, -70, [0, 0.6, 0], 2.4 + 2 * chance(n + 5), 1.5, [...this.dusty(), 0.34] as [number, number, number, number], 1, 1); }
    if (fly && t > this.nextDirt) { this.nextDirt = t + 0.55 + this.rng.next() * 0.9; const side = (this.rng.next() < 0.5 ? -1 : 1) * (13 + this.rng.next() * 16), z = -95 - this.rng.next() * 50; this.clouds.add(side, 3, z, [0, 0, 0], 8, 0.2, [8, 4.6, 1.8, 1], 1, 1); for (let i = 0; i < 6; i++) this.clouds.add(side + (this.rng.next() - 0.5) * 3, 1.5 + i * 1.3, z, [(this.rng.next() - 0.5) * 7, 5 + i * 2.6, 0], 3 + i * 0.35, 1.9, i < 2 ? [0.05, 0.045, 0.045, 0.9] : [...this.dusty().map((c) => c * 0.55), 0.85] as [number, number, number, number], 1, 1); }

    // The camera: behind it in flight, close under the tail while they jump, and beside the ramp at the end.
    const near = fly ? (run.arriving ? smooth(0.25, 1, (q - run.rules.leg + ARRIVES) / ARRIVES) : run.leg ? 1 - smooth(0.1, 1.3, q) : 0) : 1, rise = fly && !run.leg ? 1 - smooth(0.3, 2.4, q) : 0, tallView = camera.aspect < 0.8, last = run.leg === STOPS;
    const arch = fly ? run.rocks.filter((k) => k.kind === 'arch' && k.at > t - 0.55 && k.at < t + 1.6 && y < k.low).reduce((m, k) => Math.max(m, smooth(1.6, 0.5, k.at - t) * (1 - smooth(0.42, 0.55, t - k.at))), 0) : 0; // under it with him, not over it
    const chase: Eye = { x: x * 0.7, y: y * 0.8 + 6.4 + rise * 7 - arch * (y * 0.1 + 4.6), z: 25, tx: x * 0.86, ty: y * 0.86 + 1.2 + rise * 8, tz: -34, fov: 46 }, over: Eye = { x: x * 0.45 + 2.6, y: 17, z: 26.5, tx: x * 0.45, ty: tallView ? 0.6 : 3.4, tz: 3, fov: tallView ? 36 : 34 }, end: Eye = { x: 7.6, y: 4.4, z: 22.5, tx: 0, ty: (tallView ? 1.55 : 2.3) + off2 * off2 * 2.7, tz: 5 - off2 ** 3 * 1.6, fov: tallView ? 23 : 30 };
    const goal = last ? end : over, want = {} as Eye; for (const a of Object.keys(chase) as (keyof Eye)[]) want[a] = chase[a] + (goal[a] - chase[a]) * (last && fly ? near * 0.4 : near);
    this.shake = Math.max(this.shake, fly ? 0.05 * Math.min(1, run.speed / FAST) : 0); this.aimAt(want, step, fly && !run.arriving ? 11 : 3.4, still, t);
  }

  private dusty(): [number, number, number] { const { soil, tint } = this.look; return [0.62 * soil.value.x * tint.value.x * 0.9, 0.53 * soil.value.y * tint.value.y * 0.9, 0.43 * soil.value.z * tint.value.z * 0.95]; }

  private rocks(run: FerryRun, t: number): void {
    for (const pool of [this.spires, this.arches]) for (const o of pool) if (o.of && !run.rocks.includes(o.of) && (o.mesh.position.z > 40 || run.phase !== 'fly')) { if (run.phase === 'fly' || o.mesh.position.z > 40) o.of = null; }
    for (const r of run.rocks) { const pool = r.kind === 'arch' ? this.arches : this.spires; if (!pool.some((o) => o.of === r)) { const o = pool.find((p) => !p.of); if (o) { o.of = r; o.mesh.rotation.y = r.kind === 'arch' ? (r.shape % 2) * Math.PI : r.shape; } } }
    for (const { mesh, of } of [...this.spires, ...this.arches]) {
      mesh.visible = !!of; if (!of) continue;
      const z = -(of.at - t) * FAST; // so it is beside the Pelican exactly when the rules say it is
      if (of.kind === 'arch') { this.lean(mesh, 0, of.low, z); mesh.scale.set(1, of.high - of.low, 1); } else { const tall = 40 + (of.shape % 7) * 4; this.lean(mesh, of.x, -1, z); mesh.scale.set(of.half, tall, of.half); }
    }
  }
  private smash(run: FerryRun, x: number, y: number): void {
    const { rng } = this, rock = run.rocks.find((r) => r.hit && run.time - r.at < 0.1), side = rock && rock.kind === 'spire' ? Math.sign(rock.x - run.x) || 1 : 0, tone = this.look.pale.value;
    for (let i = 0; i < 26; i++) this.bits.add({ x: x + side * 4 + (rng.next() - 0.5) * 4, y: y + (rng.next() - 0.3) * 4, z: -2 + rng.next() * 3, vx: -side * rng.next() * 9 + (rng.next() - 0.5) * 18, vy: rng.next() * 18, vz: 10 + rng.next() * 26, life: 1.3, size: 0.15 + rng.next() ** 2 * 0.75, spin: 4 + rng.next() * 9 });
    for (let i = 0; i < 9; i++) this.clouds.add(x + side * 4 + (rng.next() - 0.5) * 5, y + (rng.next() - 0.4) * 5, -1 + rng.next() * 3, [(rng.next() - 0.5) * 16, 4 + rng.next() * 8, 8], 3 + rng.next() * 3, 0.9, rock ? [tone.x * 1.7, tone.y * 1.8, tone.z * 1.9, 0.8] : [0.07, 0.065, 0.06, 0.85], 0.25);
    if (!rock) this.burst(x + (rng.next() - 0.5) * 5, y + 1, 0, 1);
    for (let i = 0; i < 16; i++) this.drops.add({ x: x + side * 4, y, z: 1, vx: (rng.next() - 0.5) * 30, vy: (rng.next() - 0.2) * 20, vz: 20 * rng.next(), life: 0.5 + rng.next() * 0.4, size: 1 });
  }
  /** A shell going off: white, then orange, then a dark ball that stays behind. */
  private burst(x: number, y: number, z: number, k: number): void {
    const { rng } = this; this.clouds.add(x, y, z, [0, 0, 0], 7 * k, 0.16, [9, 6, 3, 1], 0.5, 1); this.clouds.add(x, y, z, [0, 0, 0], 4.4 * k, 0.34, [5, 1.7, 0.35, 1], 0.7);
    for (let i = 0; i < 5; i++) this.clouds.add(x + (rng.next() - 0.5) * 3 * k, y + (rng.next() - 0.5) * 3 * k, z, [(rng.next() - 0.5) * 9, (rng.next() - 0.3) * 7, 0], (2.4 + rng.next() * 2) * k, 1.5, [0.05, 0.045, 0.045, 0.9], 0.9);
    for (let i = 0; i < 8; i++) this.drops.add({ x, y, z, vx: (rng.next() - 0.5) * 44 * k, vy: (rng.next() - 0.5) * 44 * k, vz: run2(rng) * 20 + 24, life: 0.35 + rng.next() * 0.3, size: k });
  }

  private guns(run: FerryRun, t: number, step: number, x: number, y: number): void {
    const { rng } = this;
    this.masts.forEach((m, i) => { const z = ((i * 150 + run.far + 900 - 260) % 600) - 560; this.lean(m, (i % 2 ? 1 : -1) * 27, -0.5, z); m.visible = run.phase !== 'land'; });
    this.aims.forEach((a, i) => { const f = run.flak.filter((q) => q.at > t)[i]; a.mesh.visible = !!f; if (!f) return; const k = Math.max(0, Math.min(1, (t - f.from) / (f.at - f.from))); a.mesh.position.set(f.x, f.y, -2); a.mesh.scale.setScalar((run.rules.blast + 2.6) * 4); a.k.value = k; a.much.value = smooth(0, 0.12, k) * (k > 0.75 ? 0.7 + 0.3 * Math.sin(t * 60) : 0.8); });
    for (const f of run.flak) {
      if (!this.seen.has(f)) { this.seen.add(f); const side = rng.next() < 0.5 ? -1 : 1, mast = this.masts.filter((m) => m.position.z < -110).sort((a, b) => b.position.z - a.position.z)[0], from = mast ? mast.position.clone().add(new T.Vector3(0, 17.6, 5)) : new T.Vector3(side * 46, 24, -150), to = new T.Vector3(f.x, f.y, -2), time = f.at - t; for (let i = 0; i < 3; i++) this.tracers.add({ x: from.x, y: from.y + i, z: from.z, vx: (to.x - from.x) / time, vy: (to.y - from.y) / time, vz: (to.z - from.z) / time, age: -i * 0.05, life: time, size: 1.3 }); this.clouds.add(from.x, from.y, from.z, [0, 0, 0], 9, 0.14, [8, 4.4, 1.4, 1]); }
      if (f.at <= t && !this.seen.has(`${f.at}` as unknown as object)) { this.seen.add(`${f.at}` as unknown as object); this.burst(f.x, f.y, -2, 1.25); this.shake = Math.max(this.shake, 0.3); }
    }
    // Everybody else with a gun, who can't aim.
    const busy = run.phase === 'fly' ? (run.flavors[run.leg] === 'flak' ? 1 : 0.4) : 0.3; if (run.phase === 'land' || step === 0) return;
    if (t > this.nextShot) { this.nextShot = t + 0.5 / busy * (0.5 + rng.next()); const side = rng.next() < 0.5 ? -1 : 1, z = -90 - rng.next() * 170, tx = (rng.next() - 0.5) * 60, ty = 26 + rng.next() * 30, v = 150; const d = Math.hypot(tx - side * 44, ty - 12, z * 0.5); for (let i = 0; i < 5; i++) this.tracers.add({ x: side * 44, y: 12, z, vx: ((tx - side * 44) / d) * v, vy: ((ty - 12) / d) * v, vz: ((z * 0.5) / d) * v + run.speed * 0.6 + 60, age: -i * 0.07, life: 1.3, size: 0.9 }); }
    if (t > this.nextBoom) { this.nextBoom = t + 0.8 / busy * (0.5 + rng.next()); const side = rng.next() < 0.5 ? -1 : 1; this.burst(side * (26 + rng.next() * 30) + x * 0.3, Math.max(20, y) + rng.next() * 26, -60 - rng.next() * 130, 1.5 + rng.next()); }
  }

  private goals(run: FerryRun, t: number, q: number, x: number, y: number, off: number): void {
    const hover = run.phase === 'hover', land = run.phase === 'land', left = run.phase === 'fly' && run.leg > 0 && q < 1.6, stop = left ? run.leg - 1 : run.leg, at = left ? run.far - (this.stopAt[stop] ?? run.far) : -off, last = stop === STOPS; if (hover) this.stopAt[run.leg] = run.far;
    this.spot.visible = off < 900 || left || hover || land; const z = (last ? 0 : TAIL + 0.6) + at; this.lean(this.spot, 0, 0, z); this.camps.forEach((c, i) => { c.visible = !last && i === (stop + run.seed) % 2; });
    const on = run.onSpot, pulse = 0.85 + 0.15 * Math.sin(t * 6), { ink, size, full } = this.ring; full.value += ((hover && on ? 1 : 0) - full.value) * 0.2; size.value = last ? 6 : run.rules.spot + 1;
    if (last) { ink.value.set(0.2, 0.7, 2.2).multiplyScalar(land ? 1 - smooth(0.6, 1.4, q) : pulse); this.beamInk.value.set(0.25, 0.8, 2.2).multiplyScalar(land ? 1 - smooth(0.5, 1.2, q) : 1); }
    else { if (hover && !on) ink.value.set(2.6, 1.1, 0.1).multiplyScalar(pulse); else ink.value.set(0.35, 2.4, 0.45).multiplyScalar(pulse); this.beamInk.value.set(0.35, 2.1, 0.5).multiplyScalar(left ? 0 : hover ? 1 - smooth(0, 0.4, q) : smooth(50, 150, off)); }
    this.beam.lookAt(this.camera.position.x, this.beam.getWorldPosition(new T.Vector3()).y, this.camera.position.z);
    this.plumb.visible = hover; if (hover) { this.plumb.position.set(x, 0.3, TAIL + 0.6); this.plumb.scale.y = Math.max(0.1, y - 1.6); this.plumbInk.value.copy(ink.value).multiplyScalar(0.55); }
  }

  /** Out of the door, down, and off to their friends. Those who fall do none of that. */
  private jumpers(run: FerryRun, t: number, step: number, x: number, y: number): void {
    const out = run.jumps.slice(-TROOPERS); this.troopers.forEach((p) => (p.body.visible = false));
    out.forEach((j: Jump) => {
      const p = this.troopers[j.seat % TROOPERS], since = t - j.at, b = p.body; if (since < 0) return;
      if (j.fell) { // back and down, with the land going by under him
        if (since > 1.6) return; b.visible = true; const k = j.seat % 2 ? 1 : -1; b.position.set(j.x + k * since * 5, j.y - 0.6 + since * 4 - since * since * 11, TAIL - 1 + since * 13); b.rotation.set(since * 5, since * 3, since * 4 * k); p.flail(t); return;
      }
      const gone = run.far - (this.stopAt[j.stop] ?? run.far), z0 = TAIL + 0.6 + gone; if (z0 > 34) return; b.visible = true; b.rotation.set(0, 0, 0);
      const lane = ((j.seat % 3) - 1) * 0.55, walk = -0.42, from = j.y + HINGE[1] - RAMP_LONG * Math.sin(0.3) + 0.12;
      if (since < 0.3) { const k = since / 0.3; b.position.set(x + lane * 0.8, y + HINGE[1] - RAMP_LONG * Math.sin(0.3) * k + 0.1, HINGE[2] + 0.6 + (TAIL - HINGE[2] - 0.6) * k); b.rotation.y = Math.PI; p.sprint(since * 16 + 1); return; }
      const f = (since - 0.3) / (FALL - 0.3), gx = j.x + lane * 1.9;
      if (f < 1) { b.position.set(j.x + lane * (0.8 + 1.1 * f), from * (1 - f * f) + Math.sin(f * Math.PI) * 0.5, TAIL + 0.6 * f + gone * f); b.rotation.set(0, Math.PI + 0.5 * lane, 0); p.fly(f, true); return; }
      const g = since - FALL, side = (j.seat % 2 ? 1 : -1), goal = side * (7.5 + (j.seat % 3) * 1.1), run2 = Math.max(0, g - 0.28), way = goal - gx, long = Math.abs(way) / 6.5, k = Math.min(1, run2 / long);
      if (g < step + 0.02) for (let i = 0; i < 4; i++) this.clouds.add(gx + (i - 1.5) * 0.4, 0.3, z0, [(i - 1.5) * 4, 0.8, 1], 1.1, 0.7, [...this.dusty(), 0.5] as [number, number, number, number]);
      b.position.set(gx + way * k, 0.05, z0 + walk * k * 3 + (j.seat % 4) * 0.8 * k); b.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      if (g < 0.28) { p.stand(); p.bow(-0.5 * Math.sin((g / 0.28) * Math.PI), 0); b.position.y -= 0.35 * Math.sin((g / 0.28) * Math.PI); b.rotation.y = Math.PI; } else if (k < 1) p.sprint(run2 * 14 + j.seat); else { b.rotation.y = side * 0.3 + Math.PI; p.hail(smooth(0, 0.3, run2 - long)); }
    });
  }

  /** Over the head with it, where Frank can see it. */
  private lifts(p: Person): void { for (const i of [0, 1]) p.touch(i, p.body.localToWorld(new T.Vector3((i ? 1 : -1) * 0.2, 2.02, -0.1)), 1); }

  /** Four heroes, and a box that somebody up there really wants. */
  private squad(run: FerryRun, q: number, t: number, s: number): void {
    const { pelican: ship, crate } = this, land = run.phase === 'land', off = run.toSpot, here = land || (run.leg === STOPS && off < 260); crate.visible = here && q < SAMPLES + (land ? 0 : 99); ship.group.updateWorldMatrix(true, false);
    const foot = (dx: number) => new T.Vector3(dx, 0.05, HINGE[2] + 4.3), door = new T.Vector3(0, FEET + HINGE[1] + 0.1, DOOR), z0 = -off, d = land ? q : -1;
    this.divers.forEach((p, i) => {
      const b = p.body, wait = new T.Vector3([3.6, 5, 4.4, 5.9][i], 0.05, [11.2, 12.4, 14, 10.4][i]), near = new T.Vector3([0.7, -0.75, 1.7, 2.5][i], 0.05, [8.9, 9.5, 10.2, 9.2][i]); b.visible = here; if (!here) return;
      const go = (a: T.Vector3, c: T.Vector3, k: number, phase: number) => { b.position.copy(a).lerp(c, k); b.rotation.set(0, Math.atan2(a.x - c.x, a.z - c.z), 0); if (k > 0 && k < 1) p.sprint(phase * 14 + i); else p.stand(); };
      if (d < 0.9) { b.position.copy(wait).setZ(wait.z + z0); b.rotation.set(0, 0.6, 0); if (i === 0) { p.stand(); b.updateMatrixWorld(true); this.lifts(p); } else p.watch(s + i, 0, i === 2 ? 1 : 0); return; }
      const come = smooth(0.9 + i * 0.12, 1.9 + i * 0.12, d); if (d < 2) { go(wait, near, come, d); if (i === 0) { b.updateMatrixWorld(true); this.lifts(p); } return; }
      if (i === 0 && d < SLAM) { // the box goes in first
        const put = d - 2; go(near, foot(0.3), Math.min(1, put / 0.35), d); if (put > 0.35) p.touch(1, new T.Vector3(0.2, 1.2, HINGE[2] + 3.6), 1); else { b.updateMatrixWorld(true); this.lifts(p); } return;
      }
      const at = i === 0 ? foot(0.3) : near, home = AGAIN + 0.35 + i * 0.22;
      if (d < home) { b.position.copy(at); b.rotation.set(0, Math.atan2(at.x, at.z - 5), 0); const slam = d - SLAM - 0.2; if (slam > 0 && slam < 1.2) { if (i % 2) p.panic(t * 9); else p.leap(Math.sin(Math.min(1, slam * 2.4) * Math.PI) * 0.8 + 0.2); } else if (i === 1 && d < SLAM) p.hail(1); else p.stand(); return; }
      const k = Math.min(1, (d - home) / 0.75), f = foot(i % 2 ? -0.3 : 0.3); if (k < 0.45) go(at, f, k / 0.45, d); else go(f, door, (k - 0.45) / 0.55, d); b.visible = k < 1;
    });
    if (crate.visible) { const one = this.divers[0].body, put = d - 2.35, hand = this.divers[0].hand(1).add(this.divers[0].hand(0)).multiplyScalar(0.5); if (put < 0) crate.position.copy(hand); else crate.position.copy(new T.Vector3(0.1, 0.6, HINGE[2] + 3.6)).lerp(new T.Vector3(0, FEET + HINGE[1] + 0.1, DOOR), Math.min(1, put / (SAMPLES + 0.5 - 2.35))); crate.rotation.y = one.rotation.y; crate.visible = d < SAMPLES + 0.45; }
  }
}
const run2 = (r: Rng) => r.next() - 0.5;
