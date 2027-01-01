import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, mix, normalWorld, positionGeometry, positionLocal, positionView, positionWorld, rand, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { AGAIN, ARRIVES, BOARDS, CROWD, FALL, FAST, HOME, LEAVES, LISTENS, RAMP, SAMPLES, SHUTS, SLAM, STOPS, TROOPERS, type FerryRun, type Foe, type Jump, type Round } from '../game/ferry';
import type { Point } from '../game/parts';
import { Rng } from '../game/rng';
import { onGround } from '../game/squad';
import { sunward } from './bots3d';
import { Brasch } from './brasch';
import { reflections } from './contact';
import { Person } from './crew';
import { air, bright, churn, grassPhoto, light, mottle, noise, north, rockPhoto, sky, soilPhoto } from './daylight';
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

const HINGE = [0, 0.28, 3.5] as const, RAMP_LONG = 4.5, RAMP_TURN = 0.55, FEET = 1.8, DOOR = 3.9, FOLD = 0.15;
/** How high the deck of the extraction pad is, and how far it goes from its middle, which is this far behind the Pelican's. */
const PAD = { high: 0.9, wide: 13.6, z: 3.5 };
const STAND = -10.5, HEAD = 1.62;
const TAIL = 7.4; // how far behind the middle of the Pelican they let go
const DARK: Coat = { hex: 0x23272a, rough: 0.5, metal: 0.45, worn: 0.3 }, STEEL: Coat = { hex: 0x5c6468, rough: 0.45, metal: 0.5, worn: 0.5 }, YELLOW: Coat = { hex: 0xe0b21c, rough: 0.5, metal: 0.15 };
const OLIVE: Coat = { hex: 0x868c6e, rough: 0.55, metal: 0.15, worn: 0.45, scale: 0.35 }, GEAR: Coat = { hex: 0x5a5e48, rough: 0.75, metal: 0.05, worn: 0.2, scale: 0.3 };
/** Three planets, more or less: rock dark and pale, what lies on the floor, snow, and what the light is like. */
const LANDS = [
  // Snow and dark pines under a cold clear sky, red rock in dusty light, and a green valley before a storm.
  { dark: [0.045, 0.048, 0.06], pale: [0.27, 0.25, 0.245], soil: [0.42, 0.42, 0.43], grass: [0.3, 0.37, 0.27], snow: 1, green: 1, tint: [0.98, 1, 1.04], sun: [-0.7, 0.5, 0.3], air: [0.86, 1.02, 1.2], leaf: [0.035, 0.075, 0.055], water: [0.012, 0.036, 0.048] },
  { dark: [0.11, 0.036, 0.021], pale: [0.46, 0.195, 0.09], soil: [0.84, 0.47, 0.3], grass: [0.9, 0.6, 0.35], snow: 0, green: 0, tint: [1.1, 0.95, 0.83], sun: [0.78, 0.4, 0.1], air: [1.5, 0.92, 0.56], leaf: [0.13, 0.1, 0.035], water: [0.03, 0.075, 0.06] },
  { dark: [0.045, 0.055, 0.052], pale: [0.16, 0.17, 0.145], soil: [0.36, 0.36, 0.29], grass: [0.23, 0.38, 0.22], snow: 0, green: 1, tint: [0.82, 0.94, 0.98], sun: [-0.62, 0.5, 0.28], air: [0.78, 1, 0.95], leaf: [0.05, 0.11, 0.04], water: [0.014, 0.04, 0.034] },
] as const;
/** The engines of a dropship, from its middle. */
const ENGINES4 = [[-17, 1], [17, 2], [-16, 4], [16, -1]] as const;
/** How long a gunship falls before it goes off. */
const WRECK = 0.9;
/** Where the clouds are that it goes up through. */
const DECK = 98;
const UP = new T.Vector3(0, 1, 0);
const ROWS = 132, STEP = 6, TREES = 250, YOUNG = 340, LAP = 620;

/** Where a trooper waits: two blocks with a way through the middle. */
export const waits = (i: number): [number, number] => { const row = Math.floor(i / 4), k = i % 4; return [[-2.15, -1.05, 1.05, 2.15][k], -1.5 + row * 1.4]; };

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
    const body = 1 + 1.9 * (1 - smooth(0, 0.3, y)) ** 2 - 0.14 * smooth(0.3, 0.72, y) + 0.1 * smooth(0.74, 0.8, y), top = y < tip ? 1 : Math.sqrt(Math.max(0, 1 - ((y - tip) / (1 - tip)) ** 3.2)), out = body * top * (0.5 + 0.72 * sum + ledge * 1.5) * (1 + 0.14 * Math.sin(y * 7 + waist) + 0.1 * Math.sin(y * 3.1 + a + waist));
    fold[i] = 1 - smooth(0.25, 0.75, sum);
    p.setXYZ(i, Math.cos(a) * out + lean[0] * (y - 0.35), y + (sum - 0.45) * 0.34 * smooth(tip - 0.25, 1, y), Math.sin(a) * out + lean[1] * (y - 0.35));
  }
  g.setAttribute('fold', new T.BufferAttribute(fold, 1)); g.computeVertexNormals();
  return sewn(g, around);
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
  put(head, p.head); const pack = put(chest, p.head.parent!), rifle = put(gun, p.head.parent!); pack.castShadow = rifle.castShadow = false; // the body's own shadow is enough, and twenty people are a lot to draw
  rifle.position.set(0.02, 0.2, -0.24); rifle.rotation.set(0, 0.25, 0.75); rifle.rotation.order = 'ZYX'; rifle.rotation.set(-0.2, Math.PI / 2 - 0.35, 0.5);
  return p;
}

/** How big a red circle is at first and at the end, in meters. Small, so that it warns without covering the view. */
const RING = { from: 2.8, to: 0.7 };

/** Those who only work in the hangar: a mechanic with a wrench, a cleaner with a mop, and the cook. Nobody of them has a helmet or a gun. Two would love to be soldiers: olive overalls, a broom for a rifle and a cooking pot for a helmet. */
const tools: T.BufferGeometry[] = [];
function worker(k: number, coat: T.Material): Person {
  if (!tools.length) {
    const w = new Batch(), m = new Batch(), c = new Batch(), wood: Coat = { hex: 0xb98a4e, rough: 0.8, metal: 0 }, white: Coat = { hex: 0xf1efe6, rough: 0.9, metal: 0 };
    w.add({ ...STEEL, hex: 0xb9c0c4 }, rod([0, -0.1, 0], [0, 0.34, 0], 0.022, 8), block(0, 0.4, 0, 0.13, 0.07, 0.04, 0.01), block(-0.05, 0.46, 0, 0.035, 0.09, 0.04, 0.008), block(0.05, 0.46, 0, 0.035, 0.09, 0.04, 0.008));
    m.add(wood, rod([0, -0.75, 0], [0, 0.72, 0], 0.017, 8)); m.add(DARK, block(0, 0.73, 0, 0.3, 0.05, 0.06, 0.01)); m.add(white, ...Array.from({ length: 9 }, (_, i) => { const x = (i - 4) * 0.035; return rod([x, 0.75, 0.02], [x * 1.7, 1.02 - (i % 3) * 0.03, (i % 2 ? 0.05 : -0.03)], 0.026, 6); }));
    c.add({ ...STEEL, hex: 0xb9c0c4 }, rod([0, -0.1, 0], [0, 0.36, 0], 0.014, 8), ball(0.065, 0, 0.41, 0.02, 1, 0.8, 1, 14)); 
    const pot = new Batch(), broom = new Batch(); pot.add({ ...STEEL, hex: 0xc3c9cc }, drum([[0.165, 0.1], [0.175, 0.1], [0.172, 0.13], [0.165, 0.34], [0.15, 0.36], [0, 0.365]], 20), rod([0.16, 0.16, 0.03], [0.44, 0.2, 0.1], 0.018, 8)); pot.add({ hex: 0x1c1c1e, rough: 0.6, metal: 0 }, rod([0.3, 0.18, 0.065], [0.46, 0.203, 0.105], 0.026, 8));
    broom.add(wood, rod([0, -0.55, 0], [0, 0.5, 0], 0.018, 8)); broom.add({ hex: 0xd8b04c, rough: 0.95, metal: 0 }, block(0, 0.66, 0, 0.3, 0.3, 0.07, 0.03)); broom.add({ hex: 0xb3262a, rough: 0.8, metal: 0 }, block(0, 0.52, 0, 0.24, 0.05, 0.08, 0.015)); tools.push(w.build(), m.build(), c.build(), pot.build(), broom.build());
  }
  if (k === 3 || k === 6) { // one of the two who would like to go
    const p = new Person(k), pot = new T.Mesh(tools[3], coat), broom = new T.Mesh(tools[4], coat); p.wear({ suit: { hex: 0x8c9072, rough: 0.94 }, trim: { hex: 0x4b4f40, rough: 0.8 } }); p.bare();
    pot.rotation.y = k === 3 ? 0.3 : Math.PI - 0.3; p.head.add(pot); broom.position.set(0.02, 0.24, 0.2); broom.rotation.set(0, 0, k === 3 ? 0.7 : -0.7); p.head.parent!.add(broom); return p;
  }
  const p = new Person(k, k % 3 === 0), suit = [0xe07a1e, 0x2f8f9a, 0xf0eee6][k % 3]; p.wear({ suit: { hex: suit, rough: 0.9 }, trim: { hex: [0xf2d33a, 0xd9e6e8, 0xf0eee6][k % 3], rough: 0.8 } });
  const tool = new T.Mesh(tools[k % 3], coat); tool.rotation.x = -Math.PI / 2 + 0.25; p.grip.add(tool);
  if (k % 3 === 2) { const h = new Batch(), white: Coat = { hex: 0xfbfaf4, rough: 0.95, metal: 0 }; h.add(white, drum([[0, 0.14], [0.118, 0.14], [0.118, 0.24], [0.15, 0.29], [0.155, 0.35], [0.11, 0.39], [0, 0.4]], 18)); p.bare(); const hat = new T.Mesh(h.build(), coat);  p.head.add(hat); }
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
    // Fire: nearly white in the middle, then orange, and dark red where it cools, at the rim and as it goes out.
    const warm = float(1).sub(q.length()).add(curl.mul(0.8)).add(0.05).mul(ink.a.mul(0.75).add(0.35)), fire = mix(mix(vec3(0.35, 0.035, 0.006), vec3(4.2, 0.95, 0.1), smoothstep(0.02, 0.42, warm)), vec3(8.5, 4.6, 1.3), smoothstep(0.42, 0.95, warm)).mul(ink.r.div(6));
    m.colorNode = mix(ink.rgb.mul(curl.mul(0.55).add(0.75).add(q.y.mul(0.28))), fire, hot);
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
  private general = new Brasch(); private troopers: Person[] = []; private soldiers: Person[] = []; private workers: Person[] = []; private divers: Person[] = []; private favorites: Favorites; private crate = new T.Group();
  private ramp = new T.Group(); /** The landing gear: the front pair, and the one beside the ramp. */ private legs = [new T.Group(), new T.Group()]; private glow = uniform(0); private jets = uniform(0);
  private slid = uniform(0); private wave = [uniform(new T.Vector4()), uniform(new T.Vector4())]; private deck!: T.Mesh; private door = new T.Group(); private relic = new T.Group();
  /** From the way it flies, where the Pelican is at `x`, `y`, 0, to the world: up in the sky, nose down or up. The camera has its own, a little later. */
  private way = new T.Matrix4(); private tipped = new T.Quaternion(); private seenBy = new T.Matrix4(); private lag = 0; private turn = 0;
  /** How white the picture is, 0 to 1: the page lays that over it. */
  white = 0;
  private look = { dark: uniform(new T.Vector3()), pale: uniform(new T.Vector3()), soil: uniform(new T.Vector3()), grass: uniform(new T.Vector3()), tint: uniform(new T.Vector3(1, 1, 1)), air: uniform(new T.Vector3(1, 1, 1)), leaf: uniform(new T.Vector3()), water: uniform(new T.Vector3()), snow: uniform(0), green: uniform(1) };
  private foes: { mesh: T.Mesh; of: Foe | null; wreck: { at: number; v: T.Vector3; spin: T.Vector3 } | null; live: T.BufferGeometry; dead: T.BufferGeometry; big: boolean }[] = []; private sight!: T.Mesh; private sightInk = uniform(new T.Vector3()); private sightSeen = uniform(0); private slugs: T.Mesh[] = []; private shield!: T.Mesh; private shieldGlow = uniform(0); private stones!: T.InstancedMesh;
  private spot = new T.Group(); private camps: T.Group[] = []; private pad = new T.Group(); private marks!: T.Mesh; private ring = { ink: uniform(new T.Vector3()), size: uniform(5), full: uniform(0) }; private beam!: T.Mesh; private beamInk = uniform(new T.Vector3());
  private aims: { mesh: T.Mesh; k: { value: number }; much: { value: number } }[] = []; private plumb!: T.Mesh; private plumbInk = uniform(new T.Vector3());
  private shadow!: T.Mesh; private clouds = new Clouds(150); private bits: Bits; private tracers: Bits; private drops: Bits;
  private run: FerryRun | null = null; private last = 0; private far = 0; private stopAt: number[] = []; private seen = new Set<object>(); private eye: Eye | null = null; private shake = 0; private roll = 0; private pitch = 0; private lettered = false; private dents = 0; private kicked = -9; private nextShot = 0; private nextBoom = 0; private land0 = { x: 0, y: 0 }; private rng = new Rng(5); private downAt = false; private slammed = false;

  constructor() {
    const { scene, inside, outside, pelican: ship } = this;
    scene.background = new T.Color(0x07090c); scene.environment = reflections(); scene.environmentIntensity = 0.4;
    const key = this.lamp; key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03; key.shadow.radius = 3; Object.assign(key.shadow.camera, { left: -5, right: 5, top: 9, bottom: -9, near: 2, far: 40 });
    scene.add(key, key.target, this.soft, inside, outside, ship.group);
    this.bits = new Bits(this.scrap(), this.coat, 46, (o, b) => o.rotation.set(b.spin * b.age, b.spin * 1.7 * b.age, 0));
    const hot = new T.MeshBasicMaterial({ color: new T.Color(6, 2.1, 0.5) }), laser = new T.MeshBasicMaterial({ color: new T.Color(9, 0.75, 0.4) }), aim = new T.Vector3();
    const streak = (o: T.Object3D, b: { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number }) => { o.lookAt(aim.set(b.x + b.vx, b.y + b.vy, b.z + b.vz)); };
    this.tracers = new Bits(new T.BoxGeometry(0.2, 0.2, 9), laser, 60, streak); this.drops = new Bits(new T.BoxGeometry(0.1, 0.1, 0.9), hot, 46, (o, b) => { streak(o, b); o.scale.multiplyScalar(1 - b.age / b.life); });
    this.buildHangar(); this.buildTail(); this.buildLand(); this.buildGuns(); this.buildSpots(); this.buildMarks();
    for (let i = 0; i < TROOPERS; i++) { const p = trooper(this.coat); scene.add(p.body); this.soldiers.push(p); }
    for (let i = 0; i < CROWD - TROOPERS; i++) { const p = worker(i, this.coat); p.head.traverse((o) => { o.castShadow = false; }); scene.add(p.body); this.workers.push(p); } this.troopers = [...this.soldiers, ...this.workers];
    DIVERS.forEach((c) => { const p = soldier(c); outside.add(p.body); this.divers.push(p); }); this.favorites = new Favorites(this.divers, ...ON_SOLDIER);
    this.general.far(9); inside.add(this.general.body);
    scene.add(this.clouds.mesh, this.bits.mesh, this.tracers.mesh, this.drops.mesh);
  }
  private add(b: Batch, to: T.Object3D, casts = true): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = casts; m.receiveShadow = true; to.add(m); return m; }
  /** What brings the bots: a long slab between four big engines, with a red face, and a rack underneath where they hang in rows. Its nose points to +z. */
  private dropship(dead: boolean): T.BufferGeometry {
    const c = (hex: number, rest: Partial<Coat> = {}, glow = 0): Coat => ({ hex: dead ? 0x17120f : hex, rough: 0.55, metal: 0.55, worn: 0.6, ...rest, ...(glow && !dead ? { glow } : {}) } as Coat), b = new Batch();
    const dark = c(0x33302f), black = c(0x1a1a1c), maroon = c(0x54201a, { tile: 'ribs', scale: 1.2 }), grey = c(0x85878a, { rough: 0.4, metal: 0.7 }), red = c(0xff2a12, {}, 7), fire = c(0xffb040, {}, 9), bot = c(0x6a6560, { rough: 0.45, metal: 0.75 });
    b.add(maroon, block(0, 0.9, 0, 9, 2.4, 13, 0.5), block(0, 2.3, -1.5, 6, 1, 8, 0.3)); b.add(dark, block(0, 0.4, 6.6, 6.6, 2.2, 1.8, 0.4), block(0, -0.5, 0, 7.4, 0.8, 12, 0.15), block(0, 3, -3, 3, 0.9, 4, 0.2)); b.add(grey, block(-3.9, 1.1, 6.3, 0.9, 2.7, 1.3, 0.2), block(3.9, 1.1, 6.3, 0.9, 2.7, 1.3, 0.2), block(0, 2.25, 4.6, 5.4, 0.3, 2.4, 0.1));
    b.add(red, block(0, 0.9, 7.53, 4.6, 0.3, 0.1, 0.04), ...[-1.5, 0, 1.5].map((x) => block(x, -0.1, 7.52, 0.5, 0.2, 0.1, 0.03))); b.add(black, rod([-2, 3.2, 1], [-2.6, 5, 0.4], 0.16, 8), rod([2, 3.2, 1], [2.3, 4.5, 0.6], 0.12, 8), block(0, -0.3, 7.1, 5, 0.7, 0.9, 0.15));
    for (const s of [-1, 1]) for (const [z, k] of [[4, 1], [-4.5, 1.1]]) { // the engines stand on end
      b.add(black, block(s * 6.6, 0.9, z, 5, 1, 1.8, 0.2), block(s * 6.4, 1.7, z, 4, 0.4, 0.7, 0.1)); b.add(maroon, block(s * 10.4, 1, z, 3.6 * k, 5 * k, 4.2 * k, 0.6)); b.add(grey, block(s * 10.4, 1 + 2.7 * k, z, 2.9 * k, 0.7, 3.4 * k, 0.25), block(s * 10.4, 1.3, z + 2.15 * k, 2.2 * k, 0.5, 0.12, 0.04)); b.add(dark, block(s * 10.4, 1 - 2.6 * k, z, 2.9 * k, 0.9, 3.3 * k, 0.2), block(s * (10.4 + 1.85 * k), 1, z, 0.2, 3 * k, 2.6 * k, 0.08)); b.add(fire, block(s * 10.4, 1 - 3.1 * k, z, 2.1 * k, 0.5, 2.5 * k, 0.2)); b.add(red, block(s * 10.4, 2.3, z + 2.14 * k, 0.9, 0.16, 0.1, 0.03));
    }
    for (const s of [-1, 1]) { // the rack, and who hangs in it
      b.add(black, rod([s * 2.2, -1.1, -5.5], [s * 2.2, -1.1, 5.8], 0.14, 8));
      for (let i = 0; i < 5; i++) { const z = 5 - i * 2.4; b.add(bot, block(s * 2.2, -2, z, 0.95, 1, 0.6, 0.12), block(s * 2.2, -1.35, z + 0.05, 0.4, 0.4, 0.42, 0.1), ...[-1, 1].flatMap((k) => [block(s * 2.2 + k * 0.62, -2.05, z, 0.24, 1.15, 0.3, 0.06), block(s * 2.2 + k * 0.25, -3.05, z, 0.3, 1.25, 0.36, 0.06)])); b.add(red, block(s * 2.2, -1.33, z + 0.28, 0.24, 0.09, 0.04, 0.01)); }
    }
    return b.build();
  }
  /** A torn piece of a bot machine. */
  private scrap(): T.BufferGeometry {
    const b = new Batch(), dark: Coat = { hex: 0x2c2624, rough: 0.55, metal: 0.55, worn: 0.6 }, red: Coat = { hex: 0x5a2018, rough: 0.55, metal: 0.5, worn: 0.6 };
    b.add(dark, block(0, 0, 0, 1.9, 0.22, 1.2, 0.04), block(0.7, 0.25, 0.1, 0.3, 0.5, 0.9, 0.04)); b.add(red, block(-0.55, 0.15, -0.2, 0.7, 0.16, 1.5, 0.03)); return b.build();
  }
  private chunk(): T.BufferGeometry { const g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.28 * Math.sin(p.getX(i) * 7) * Math.sin(p.getY(i) * 5 + 2); p.setXYZ(i, p.getX(i) * k * 1.3, p.getY(i) * k * 0.8, p.getZ(i) * k); } return toCreasedNormals(g, 0.5); }

  // The hangar.

  private buildHangar(): void {
    const b = new Batch(), W = 9.5, H = 10.5, back = 15, front = -34, long = back - front, mid = (back + front) / 2;
    b.add({ hex: 0x4c555a, tile: 'floor', rough: 0.4, metal: 0.4, scale: 1.1 }, block(0, -0.1, mid, 2 * W, 0.2, long, 0));
    // A lane to the ramp, and boxes on the floor where they have to stand.
    b.add({ ...YELLOW, tile: 'hazard', scale: 0.3 }, ...[-1, 1].map((s) => block(s * 0.52, 0.004, -0.2, 0.1, 0.012, 9.6, 0)), block(0, 0.004, front + 0.7, 2 * W, 0.012, 0.9, 0)); b.add({ hex: 0xc9ced0, rough: 0.6, metal: 0 }, ...Array.from({ length: CROWD }, (_, i) => waits(i)).flatMap(([x, z]) => [[0, -0.42, 0.78, 0.045], [0, 0.42, 0.78, 0.045], [-0.39, 0, 0.045, 0.84], [0.39, 0, 0.045, 0.84]].map(([dx, dz, w, d]) => block(x + dx, 0.003, z + dz, w, 0.01, d, 0))));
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
      const p = uv().sub(vec2(0.5, 0)).mul(vec2(w, h)), r = p.sub(vec2(-9, -87.5)).length().sub(107), star = (many: number, rare: number) => { const q = p.mul(many), cell = q.floor(), much = rand(cell.add(19.7)).pow(rare); return smoothstep(0.1, 0.02, q.fract().sub(0.5).sub(vec2(rand(cell), rand(cell.add(71.3))).sub(0.5).mul(0.6)).length()).mul(much); };
      const land = noise(p.add(vec2(p.y.mul(0.4), 0)), 34), cloud = smoothstep(0.5, 0.68, noise(p.mul(vec2(1, 2.2)).add(9), 21).r.mul(0.65).add(noise(p.mul(vec2(1, 1.8)), 6).g.mul(0.35))), sun = smoothstep(-26, 14, p.x.add(p.y.mul(0.8)));
      const ground = mix(mix(vec3(0.012, 0.045, 0.11), vec3(0.12, 0.11, 0.055), smoothstep(0.48, 0.54, land.r)), vec3(0.8, 0.85, 0.9), cloud.mul(0.7)).mul(sun.mul(0.75).add(0.05)).add(vec3(0.03, 0.1, 0.28).mul(smoothstep(-5, 0, r).mul(0.9).add(0.1)).mul(sun.mul(0.9).add(0.15)));
      return mix(ground, vec3(0.003, 0.005, 0.012).add(vec3(0.2, 0.5, 1.1).mul(r.max(0).mul(-0.75).exp()).mul(sun.add(0.15))).add(star(1.9, 16).mul(3.2)).add(star(3.4, 9).mul(1.1)), smoothstep(-0.06, 0.06, r));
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
    const r = new Batch(), t = new Batch(), steel: Coat = { hex: 0x4b4f53, rough: 0.6, metal: 0.5 }, dark: Coat = { hex: 0x1d2023, rough: 0.8 }, yellow: Coat = { hex: 0xd8a51e, rough: 0.6 };
    r.add(steel, block(0, 0, RAMP_LONG / 2, 1.9, 0.1, RAMP_LONG, 0.01)); for (const s of [-1, 1]) { r.add(dark, block(s * 0.95, 0.05, RAMP_LONG / 2, 0.12, 0.16, RAMP_LONG, 0.01)); r.add(yellow, block(s * 0.8, 0.06, RAMP_LONG / 2, 0.1, 0.02, RAMP_LONG - 0.2, 0)); } r.add(dark, ...Array.from({ length: 9 }, (_, i) => block(0, 0.065, 0.4 + i * 0.46, 1.5, 0.05, 0.07, 0))); r.add({ ...YELLOW, tile: 'hazard', scale: 0.22 }, block(0, 0.02, RAMP_LONG - 0.02, 1.8, 0.09, 0.05, 0.004));
    this.add(r, this.ramp); this.ramp.position.set(...HINGE);
    for (const s of [-1, 1]) { t.add(steel, block(s * 0.95, 1.05, 4.2, 0.12, 1.7, 1.5, 0.01)); t.add(yellow, block(s * 0.95, 1.05, 4.97, 0.13, 1.7, 0.08, 0.004)); } t.add(steel, block(0, 1.92, 4.2, 2.02, 0.12, 1.5, 0.01)); t.add({ hex: 0xff5a2a, glow: 2.4 }, ...[-1, 1].map((s) => block(s * 0.72, 1.8, 4.98, 0.2, 0.05, 0.03, 0.004)));
    this.add(t, this.pelican.group);
    // The upper half of the way out hangs under the roof while it is open. The ramp slides in under it.
    const d = new Batch(); d.add({ hex: 0x596066, rough: 0.55, metal: 0.45, worn: 0.4 }, block(0, -0.83, 0, 1.8, 1.66, 0.08, 0.02)); d.add(dark, block(0, -0.6, 0.045, 1.3, 0.06, 0.03, 0.005), block(0, -1.05, 0.045, 1.3, 0.06, 0.03, 0.005), ...[-1, 1].map((s) => block(s * 0.6, -0.83, 0.045, 0.06, 1.4, 0.03, 0.005))); d.add({ ...YELLOW, tile: 'hazard', scale: 0.25 }, block(0, -1.55, 0.047, 1.78, 0.2, 0.012, 0.002));
    this.add(d, this.door); this.door.position.set(0, 1.88, 4.94); this.pelican.group.add(this.door);
    const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }); m.colorNode = mix(vec3(0.02, 0.022, 0.025), mix(vec3(0.5, 0.42, 0.3), vec3(2.1, 1.9, 1.55), smoothstep(0.15, 0.95, uv().y)).mul(smoothstep(0.5, 0.34, uv().x.sub(0.5).abs()).mul(0.6).add(0.4)), this.glow);
    const mouth = new T.Mesh(new T.PlaneGeometry(1.75, 1.62), m); mouth.position.set(0, 1.05, 3.62);
    // Each pair swings on a hinge in the belly: a strut with a bright piston in it, a brace, and a wide foot.
    for (const [k, half] of [[0, 1.25], [1, 0.95]]) {
      const l = new Batch(), leg: Coat = { hex: 0x565b5f, rough: 0.5, metal: 0.5, worn: 0.4 };
      for (const x of [-half, half]) { l.add(leg, rod([x, 0.1, 0], [x, -0.95, 0], 0.15, 10), rod([x, -0.1, k ? -0.5 : 0.5], [x, -0.9, 0], 0.06, 8), drum([[0, -FEET + FOLD], [0.55, -FEET + FOLD], [0.58, -FEET + FOLD + 0.06], [0.42, -FEET + FOLD + 0.18], [0.2, -FEET + FOLD + 0.3], [0, -FEET + FOLD + 0.3]], 14).translate(x, 0, 0)); l.add({ hex: 0xc4cacd, rough: 0.25, metal: 0.8 }, rod([x, -0.9, 0], [x, -FEET + FOLD + 0.25, 0], 0.09, 10)); l.add(yellow, rod([x, -0.82, 0], [x, -0.92, 0], 0.17, 10)); }
      this.add(l, this.legs[k]); this.legs[k].position.set(0, -FOLD, k ? 4.3 : -3.1);
    }
    this.gear(1); this.pelican.group.add(this.ramp, mouth, ...this.legs);
    { // the small jets under the belly, that hold it up where it hovers
      const at: number[] = [], map: number[] = []; for (const [x, z, k] of [[1.5, -4.2, 1], [0.6, -5, 1], [1.5, -0.6, 0.8], [1.5, 1.4, 0.8]]) for (const s of [-1, 1]) for (const turn of [0, 1]) { const w = 0.16 * k, d = 1.5 * k, y = -0.3, a = [turn ? 0 : w, turn ? w : 0]; for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { at.push(s * x + u * a[0], y - v * d, z + u * a[1]); map.push(u * 0.5 + 0.5, v); } }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(map, 2));
      const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), off = uv().x.sub(0.5).abs().mul(2), down = uv().y; m.colorNode = mix(vec3(3, 2.3, 3.4), vec3(0.75, 0.35, 2), smoothstep(0, 0.5, down)).mul(smoothstep(down.mul(-0.6).add(1), 0, off)).mul(down.oneMinus().pow(1.3)).mul(this.jets);
      const o = new T.Mesh(g, m); o.renderOrder = 9; this.pelican.group.add(o);
    }
  }

  /** The landing gear, 0 folded away in the belly to 1 down. The front pair swings back, the other one forward, a moment apart. */
  private gear(k: number): void {
    this.legs.forEach((g, i) => { const d = smooth(i * 0.18, 0.82 + i * 0.18, k); g.visible = d > 0.01; g.rotation.x = (i ? 1 : -1) * (1 - d) * Math.PI / 2; g.position.y = -FOLD + 0.42 * (1 - d); });
  }

  // The land.

  /** The valley winds: how far it goes to the side is worked out from where the Pelican is, so right there it is always where the rules say. */
  private bent(p: Vec3): Vec3 {
    const d = p.z.negate(), side = this.wave.map((w) => { const v = vec4(w), a = v.z.add(v.y.mul(d)); return v.x.mul(a.sin().sub(v.z.sin()).sub(v.y.mul(d).mul(v.w))); });
    return p.add(vec3(side[0].add(side[1]), 0, 0));
  }
  private lean(o: T.Object3D, x: number, y: number, z: number): void { o.position.set(x + this.run!.aside(-z), y, z); }
  /** Haze in the color of this planet. It lies low in the valley, so the walls stand out of it one behind the other. */
  private washed(color: Vec3, reach = 430): Vec3 { const dir = positionWorld.sub(cameraPosition).normalize(), far = positionView.length().div(reach), low = positionWorld.y.max(0).div(-20).exp().mul(1.5).add(1); return mix(color, air(dir).mul(this.look.air), float(1).sub(far.pow(1.6).mul(low).negate().exp())).mul(this.look.tint); }
  /** Stone: beds of pale and dark, cracks, and snow on what is flat. `p` is in meters, `fold` how deep in a gully it is. */
  private stone(p: Vec3, fold: Float): Vec3 {
    const { dark, pale, snow } = this.look, side = p.x.add(p.z), n = normalWorld, wide = noise(vec2(side, p.y), 47), near = bright(texture(rockPhoto, vec2(side, p.y.mul(1.4)).div(13)).rgb), broad = bright(texture(rockPhoto, vec2(p.y.mul(1.2), p.x.sub(p.z)).div(37)).rgb), cut = near.mul(0.62).add(broad.mul(0.38));
    const bed = p.y.add(wide.r.mul(6)).add(p.x.mul(0.12)), beds = noise(vec2(bed.mul(0.9), 3.7), 17).g.mul(0.6).add(noise(vec2(bed, 9.1), 4.1).r.mul(0.4)), face = mix(vec3(dark), vec3(pale), smoothstep(0.33, 0.67, beds)).mul(cut.mul(0.85).add(0.2)).mul(fold.mul(0.5).oneMinus());
    const hold = smoothstep(0.5, 0.62, n.y.add(cut.sub(1).mul(0.16)).add(wide.g.sub(0.5).mul(0.35)).add(fold.mul(0.2))).mul(snow);
    return mix(face, mix(vec3(0.4, 0.44, 0.52), vec3(0.54, 0.57, 0.62), near.mul(0.5)), hold).mul(light(fold.mul(0.4).oneMinus(), 0.2).add(0.05));
  }
  /** Where no small tree may stand: across, along and how far around, for each of the guns and for the spot. */
  private bare = Array.from({ length: 5 }, () => uniform(new T.Vector3(0, 9999, 1)));
  private flows = uniform(0);
  /** How many meters it is from here to the river, below zero in it. `q` is on the land, `here` in front of the camera: around a gun or a landing place it runs dry. */
  private shore(q: Vec2, here: Vec2): Float {
    const mid = q.y.mul(0.0203).sin().mul(13).add(q.y.mul(0.047).add(1).sin().mul(5)), off = q.x.sub(mid).abs().sub(q.y.mul(0.031).sin().mul(1.1).add(3.6));
    return this.bare.reduce((k, c) => k.add(smoothstep(c.z.add(5), c.z.sub(1), here.sub(vec2(c.x, c.y)).length()).mul(9)), off as Float);
  }
  /** How big a small tree is here: 1, or 0 in a clearing. */
  private room(x: Float, z: Float): Float { return this.bare.reduce((k, c) => k.mul(step(c.z, vec2(x, z).sub(vec2(c.x, c.y)).length())), float(1) as Float); }
  /** How high the land is: flat where the Pelican may go, and then up into walls with ribs. */
  private tall(at: Vec2): Float {
    const read = (meters: number, dx = 0) => texture(mottle, at.add(dx).div(meters)).level(float(Math.max(0, Math.log2((256 * STEP) / meters)))), off = at.x.add(read(310).r.sub(0.5).mul(16)).abs(), up = smoothstep(23, 78, off), rib = read(150, 40).g.sub(0.5).abs().mul(2).oneMinus(), fine = read(47, 11).r.sub(0.5).abs().mul(2).oneMinus();
    return up.mul(up).mul(rib.mul(62).add(26)).add(up.mul(fine.mul(17))).add(smoothstep(60, 190, off).mul(rib.mul(60).add(10))).add(smoothstep(12, 24, off).mul(read(23).r.mul(2.2))) as unknown as Float;
  }
  /** Two rows of mountains far behind the land, or the valley ends in nothing. They stand still: that far away nothing goes by. */
  private buildPeaks(): void {
    const { look } = this, r = new Rng(77), dice = Array.from({ length: 512 }, () => r.next()), at = (x: number, off: number) => { const i = Math.floor(x), f = x - i, k = f, d = (n: number) => dice[(n + off + 5120) % 512]; return d(i) * (1 - k) + d(i + 1) * k; };
    const crest = (x: number, y: number, off: number) => [[3, 0.5], [8, 0.3], [21, 0.12], [55, 0.05]].reduce((a, [k, much], n) => a + much * (1 - Math.abs(at(x * k + y * (1 + n * 0.9), off + n * 97) - 0.5) * 2), 0);
    const spots: number[] = [], tones: number[] = [], index: number[] = [], faces: number[] = [], COLS = 340, DOWN = 14;
    for (const [far, tall, pale, off] of [[1560, 350, 0, 0], [1180, 200, 1, 211]]) {
      const base = spots.length / 3, p: T.Vector3[] = [];
      for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= COLS; i++) { const u = i / COLS - 0.5, a = u * 2.1, v = j / DOWN, top = Math.max(0, crest(u * 2.3, 0, off) - 0.3) * 1.45 * tall, h = top * (1 - v) + (crest(u * 2.3, v * 3, off) - 0.5) * tall * 0.5 * v * (1 - v) * 2 - 60 * v, d = far - v * 160 + (crest(u * 2.3 + 3, v * 4, off + 50) - 0.5) * 190 * v; p.push(new T.Vector3(Math.sin(a) * d, h, -Math.cos(a) * d)); }
      for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= COLS; i++) { const q = (di: number, dj: number) => p[Math.min(DOWN, Math.max(0, j + dj)) * (COLS + 1) + Math.min(COLS, Math.max(0, i + di))], n = q(1, 0).clone().sub(q(-1, 0)).cross(q(0, -1).clone().sub(q(0, 1))).normalize(), c = q(0, 0); spots.push(c.x, c.y, c.z); if (n.y < 0) n.negate(); faces.push(n.x, n.y, n.z); tones.push(Math.max(0, c.y) / tall, pale); }
      for (let j = 0; j < DOWN; j++) for (let i = 0; i < COLS; i++) { const a = base + j * (COLS + 1) + i, b = a + COLS + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(spots, 3)); g.setAttribute('tone', new T.Float32BufferAttribute(tones, 2)); g.setAttribute('face', new T.Float32BufferAttribute(faces, 3)); g.setIndex(index);
    const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), tone = varying(attribute<'vec2'>('tone', 'vec2')), face0 = varying(attribute<'vec3'>('face', 'vec3')); m.fragmentNode = Fn(() => {
      const dir = positionWorld.sub(cameraPosition).normalize(), haze = air(dir).mul(look.air).mul(0.8), grain = noise(vec2(positionWorld.x.add(positionWorld.z.mul(0.5)), positionWorld.y.mul(1.6)), 260).r.sub(0.5), crack = noise(vec2(positionWorld.x.sub(positionWorld.y.mul(0.7)), positionWorld.z.add(positionWorld.y)), 120).g.sub(0.5), stone = mix(vec3(look.dark), vec3(look.pale), 0.45), snow = smoothstep(0.35, 0.6, tone.x.add(grain.mul(0.5))).mul(look.snow.mul(0.8).add(0.1));
      const face = mix(stone, vec3(0.5, 0.54, 0.62), snow).mul(face0.add(vec3(grain.mul(1.5), 0, crack.mul(1.5))).normalize().dot(sunward).max(0).mul(1.5).add(0.22)).mul(grain.mul(0.7).add(1)), clear = smoothstep(0, 0.75, tone.x).mul(0.3).add(0.12).add(tone.y.mul(0.12)); // mist at their feet
      return vec4(mix(haze, face, clear).mul(look.tint), 1); })();
    const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = -4; this.outside.add(o);
  }
  private buildLand(): void {
    const { outside, look } = this, dome = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false });
    dome.fragmentNode = Fn(() => { const dir = positionWorld.sub(cameraPosition).normalize(), c = sky(dir); return vec4(mix(c, c.mul(c).mul(1.05), 0.45).mul(mix(vec3(1), look.air, 0.6)).mul(dir.y.max(0).mul(0.35).oneMinus()).mul(look.tint), 1); })(); const ball = new T.Mesh(new T.SphereGeometry(1800, 32, 20), dome); ball.renderOrder = -5; ball.frustumCulled = false; outside.add(ball);
    this.buildPeaks();
    // A sheet whose corners stay on the same spots of the land while it goes by: it only jumps by whole rows.
    const xs: number[] = []; for (let i = -34; i <= 34; i++) { const u = i / 34; xs.push(Math.sign(u) * (Math.abs(u) * 62 + Math.abs(u) ** 4 * 230)); }
    const g = new T.PlaneGeometry(1, 1, xs.length - 1, ROWS), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, xs[i % xs.length], 0, 48 - Math.floor(i / xs.length) * STEP); const turn = g.index!.array; for (let i = 0; i < turn.length; i += 3) [turn[i], turn[i + 1]] = [turn[i + 1], turn[i]];
    const m = new T.MeshBasicNodeMaterial(), slid = this.slid, wind = uniform(0), spot = positionGeometry.add(vec3(0, 0, slid.mod(STEP))), at = vec2(spot.x, spot.z.sub(slid)), high = this.tall(at), e = 3, slope = varying(vec3(high.sub(this.tall(at.add(vec2(e, 0)))), e, high.sub(this.tall(at.add(vec2(0, e))))).normalize());
    m.positionNode = this.bent(vec3(spot.x, high, spot.z));
    m.fragmentNode = Fn(() => {
      const w = vec3(varying(at.x), varying(high), varying(at.y)), q = vec2(w.x, w.z), n = slope.normalize(), wide = noise(q, 160), mid = noise(q.add(31), 37), fine = noise(q, 7), soil = texture(soilPhoto, q.div(5.3)).rgb.mul(0.5).add(texture(soilPhoto, vec2(q.y.mul(0.77).sub(q.x.mul(0.64)), q.x.mul(0.77).add(q.y.mul(0.64))).div(17)).rgb.mul(0.55)).mul(mid.r.mul(0.9).add(0.5)), grit = bright(soil);
      // Two pictures of grass, turned against each other, so nobody sees them repeat. Dry on the rises, dark and lush in the hollows.
      const blades = texture(grassPhoto, q.div(6.1)).rgb.mul(0.55).add(texture(grassPhoto, vec2(q.y.mul(0.8).add(q.x.mul(0.6)), q.x.mul(0.8).sub(q.y.mul(0.6))).div(23)).rgb.mul(0.6)).mul(fine.r.mul(0.5).add(0.72)), dry = smoothstep(0.35, 0.68, wide.g.mul(0.6).add(mid.b.mul(0.4)));
      const meadow = blades.mul(mix(vec3(look.grass).mul(vec3(0.62, 0.82, 0.6)), vec3(look.grass).mul(vec3(1.25, 1.02, 0.9)), dry)), floor = mix(soil.mul(look.soil).mul(mix(float(0.7), float(1.15), wide.r)), meadow, smoothstep(0.38, 0.47, wide.r.mul(0.5).add(mid.g.mul(0.5)).add(bright(blades).sub(grit).mul(0.05))).mul(look.green)), white = smoothstep(0.5, 0.62, mid.r.mul(0.55).add(fine.g.mul(0.25)).add(wide.b.mul(0.2)).add(bright(blades).sub(1).mul(0.06))).mul(look.snow);
      const side = w.x.add(w.z.mul(0.8)), near = bright(texture(rockPhoto, vec2(side, w.y.mul(1.3)).div(19)).rgb), broad = bright(texture(rockPhoto, vec2(w.y.mul(1.1), w.z.sub(w.x)).div(61)).rgb), cut = near.mul(0.6).add(broad.mul(0.4)), bed = w.y.add(wide.r.mul(24)).add(mid.r.mul(4)).add(w.z.mul(0.05)), beds = noise(vec2(bed.mul(0.9), 3.7), 29).g.mul(0.6).add(noise(vec2(bed, 9.1), 7.3).r.mul(0.4));
      const stone = mix(vec3(look.dark), vec3(look.pale), smoothstep(0.33, 0.67, beds)).mul(cut.mul(0.95).add(0.12)), hold = smoothstep(0.6, 0.76, n.y.add(cut.sub(1).mul(0.12)).add(fine.r.sub(0.5).mul(0.2))).mul(look.snow);
      // On the green planets things grow on every ledge that holds a little soil.
      const ledge = mix(float(0), float(0.15), look.green), steep = smoothstep(float(0.93).sub(ledge), float(0.8).sub(ledge), n.y.add(grit.sub(1).mul(0.03)).add(fine.g.sub(0.5).mul(look.green).mul(0.16)));
      // The river: pebbles and wet earth along it, and water with the sky in it.
      const shore = this.shore(q, vec2(varying(spot.x), varying(spot.z))).add(fine.r.sub(0.5).mul(2.2)), bank = smoothstep(4.2, 0.6, shore.add(mid.g.sub(0.5).mul(5))), wet = smoothstep(1.3, 0.1, shore), water = smoothstep(0.1, -0.35, shore);
      const ground = mix(mix(floor, vec3(0.29, 0.33, 0.41).mul(mid.b.mul(0.35).add(0.82)), white.mul(0.88)), soil.mul(look.soil).mul(vec3(0.62, 0.64, 0.68)).mul(wet.mul(0.6).oneMinus()), bank), color = mix(ground, mix(stone, vec3(0.42, 0.46, 0.54), hold), steep);
      const passed = smoothstep(0.44, 0.58, noise(q.add(71), 330).r).mul(0.72).oneMinus(); // the shadows of the clouds
      const lit = color.mul(light(cut.mul(0.3).add(0.7).mul(passed), 0.05, n));
      const flow = q.add(vec2(0, wind.mul(3))), ripple = vec3(noise(flow, 5.1).r.sub(0.5).add(noise(flow.add(vec2(0, wind.mul(1.5))), 1.9).g.sub(0.5).mul(0.6)).mul(0.16), 1, noise(flow.add(17), 4.3).g.sub(0.5).mul(0.16)).normalize(), look2 = positionWorld.sub(cameraPosition).normalize(), back = look2.reflect(ripple), gleam = float(1).sub(back.y.clamp(0, 1)).pow(3).mul(0.75).add(0.06);
      const river = vec3(look.water).mul(smoothstep(-3, -0.2, shore).mul(1.1).add(0.8)).add(mix(vec3(0.16, 0.25, 0.4), air(back), back.y.mul(-4).exp()).mul(look.air).mul(gleam).mul(passed.mul(0.5).add(0.5))).add(vec3(5, 3.9, 2.5).mul(back.dot(sunward).max(0).pow(180)).mul(passed)).add(vec3(0.35).mul(smoothstep(0.6, 0.72, noise(flow, 3.1).b)).mul(smoothstep(-1.1, -0.2, shore)));
      return vec4(this.washed(mix(lit, river, water.mul(steep.oneMinus()))), 1);
    })();
    this.flows = wind;
    const land = new T.Mesh(g, m); land.frustumCulled = false; outside.add(land);

    // The clouds from above: a sheet of heaps that the mountains stick out of. Only there while you are over it.
    const cols: number[] = []; for (let i = -40; i <= 40; i++) { const u = i / 40; cols.push(Math.sign(u) * (Math.abs(u) * 170 + Math.abs(u) ** 4 * 1500)); }
    const rows = 110, dg = new T.PlaneGeometry(1, 1, cols.length - 1, rows), dp = dg.attributes.position; for (let i = 0; i < dp.count; i++) { const v = Math.floor(i / cols.length) / rows; dp.setXYZ(i, cols[i % cols.length], 0, 160 - v * 620 - v ** 3 * 1300); } const dt = dg.index!.array; for (let i = 0; i < dt.length; i += 3) [dt[i], dt[i + 1]] = [dt[i + 1], dt[i]];
    const dm = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), dat = vec2(positionGeometry.x, positionGeometry.z.sub(slid)), heap = (at: Vec2): Float => { const read = (meters: number, dx = 0) => texture(mottle, at.add(dx).div(meters)).level(float(1)); return read(430).r.mul(52).add(read(150, 60).g.mul(34)).add(read(58, 20).r.mul(17)).sub(51) as unknown as Float; }, top = heap(dat), de = 7, dn = varying(vec3(top.sub(heap(dat.add(vec2(de, 0)))), float(de), top.sub(heap(dat.add(vec2(0, de))))).normalize());
    dm.positionNode = this.bent(vec3(positionGeometry.x, top.add(DECK), positionGeometry.z));
    dm.fragmentNode = Fn(() => { const q = varying(dat), y = varying(top), fine = noise(q, 31).g.sub(0.5), n = dn.normalize(), over = y.add(DECK).add(fine.mul(14)).sub(this.tall(q)), c = mix(vec3(0.1, 0.15, 0.25), light(1, 0.25, n.add(vec3(fine.mul(0.8), 0, fine.mul(0.6))).normalize()).mul(0.3), smoothstep(-26, 16, y.add(fine.mul(16)))).mul(mix(vec3(1), look.air, 0.35)).mul(0.86).add(y.max(0).mul(0.002)); return vec4(this.washed(c, 900), smoothstep(0, 24, over).mul(smoothstep(14, 75, positionView.length()))); })();
    this.deck = new T.Mesh(dg, dm); this.deck.frustumCulled = false; this.deck.renderOrder = -1; outside.add(this.deck);

    this.buildFoes();
    // Trees or boulders, and pillars at the foot of the walls. They go around and around without anybody telling them.
    const r = new Rng(12), around = (shape: T.BufferGeometry, many: number, m: T.MeshBasicNodeMaterial, place: () => [number, number, number, number], sunk = 0.2, open = false) => {
      const g = shape.clone(), spots = new Float32Array(many * 4); for (let i = 0; i < many; i++) spots.set(place(), i * 4); g.setAttribute('spot', new T.InstancedBufferAttribute(spots, 4));
      const at = attribute<'vec4'>('spot', 'vec4'), z = at.y.add(slid).mod(LAP).sub(LAP - 40), turn = at.w, c = turn.cos(), s = turn.sin(), l = positionGeometry.mul(at.z).mul(open ? this.room(at.x, z).mul(step(1.2, this.shore(vec2(at.x, z.sub(slid)), vec2(at.x, z)))) : float(1)), placed = vec3(l.x.mul(c).add(l.z.mul(s)).add(at.x), l.y.add(this.tall(vec2(at.x, z.sub(slid)))).sub(sunk), l.z.mul(c).sub(l.x.mul(s)).add(z));
      m.positionNode = this.bent(placed); const o = new T.InstancedMesh(g, m, many); for (let i = 0; i < many; i++) o.setMatrixAt(i, new T.Matrix4()); o.frustumCulled = false; outside.add(o); return o;
    };
    const wood = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), lit = attribute<'float'>('temp', 'float'), odd = rand(attribute<'vec4'>('spot', 'vec4').xy);
    wood.fragmentNode = Fn(() => vec4(this.washed(mix(vec3(look.leaf).mul(mix(vec3(0.7, 0.8, 1), vec3(1.7, 1.25, 0.8), varying(odd))).mul(lit.min(1.1).pow(2).mul(2.1).add(0.22)).mul(mix(vec3(1), vec3(0.5, 0.25, 0.3), step(2, lit))), vec3(0.62, 0.66, 0.74), smoothstep(0.75, 0.95, lit).mul(step(lit, 2)).mul(look.snow).mul(0.6)).mul(light(lit.clamp(0, 1).mul(0.7).add(0.3), 0.5))), 1))();
    const between = (a: number, b: number) => (r.next() < 0.5 ? -1 : 1) * (a + r.next() * (b - a)), kin = conifer(new Rng(3), 'spruce', 1);
    // Woods up the sides, and on the valley floor small ones in groups: low enough to fly over, and none where they get out or where a gun stands.
    around(kin, TREES, wood, () => [between(21, 66), r.next() * LAP, 0.8 + r.next() * 0.9, r.next() * 6.28], 0.2, true);
    const groups = Array.from({ length: 36 }, (_, i) => [between(6, 23), ((i + r.next() * 0.8) / 36) * LAP]);
    const young = around(conifer(new Rng(8), 'spruce', 1), YOUNG, wood, () => { const [x, z] = groups[r.int(36)], a = r.next() * 6.28, d = Math.sqrt(r.next()) * 9, at = x + Math.cos(a) * d * 0.8; return [at, (z + Math.sin(a) * d * 1.6 + LAP) % LAP, (Math.abs(at) < 19 ? 0.34 : 0.55) + r.next() * 0.2, r.next() * 6.28]; }, 0.1, true);
    { // What the sun throws from the small trees: without it they float. A strip that lies on the land.
      const many = YOUNG, strip = new T.PlaneGeometry(1, 1, 1, 3).rotateX(-Math.PI / 2).translate(0, 0, 0.5), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); strip.setAttribute('spot', young.geometry.getAttribute('spot'));
      const at = attribute<'vec4'>('spot', 'vec4'), z = at.y.add(slid).mod(LAP).sub(LAP - 40), size = at.z.mul(this.room(at.x, z)).mul(step(1.2, this.shore(vec2(at.x, z.sub(slid)), vec2(at.x, z)))), away = sunward.xz.negate().normalize(), long = size.mul(8.5).mul(sunward.xz.length().div(sunward.y)).min(size.mul(14)), x0 = at.x.add(away.x.mul(positionGeometry.z).mul(long)).add(away.y.mul(positionGeometry.x).mul(size).mul(4.6)), z0 = z.add(away.y.mul(positionGeometry.z).mul(long)).sub(away.x.mul(positionGeometry.x).mul(size).mul(4.6));
      m.positionNode = this.bent(vec3(x0, this.tall(vec2(x0, z0.sub(slid))).add(0.14), z0)); m.colorNode = vec3(0.01, 0.014, 0.02); const q = varying(positionGeometry.z), side = varying(positionGeometry.x).abs().mul(2); m.opacityNode = smoothstep(q.oneMinus().mul(0.9).add(0.12), q.oneMinus().mul(0.55), side).mul(smoothstep(1, 0.75, q)).mul(0.5).mul(smoothstep(260, 120, positionView.length()));
      const o = new T.InstancedMesh(strip, m, many); for (let i = 0; i < many; i++) o.setMatrixAt(i, new T.Matrix4()); o.frustumCulled = false; o.renderOrder = -2; outside.add(o); // before the clouds, or it lies on top of them
    }
    const boulder = this.chunk(); const far = new T.MeshBasicNodeMaterial(); far.fragmentNode = Fn(() => vec4(this.washed(this.stone(positionLocal.sub(vec3(0, 0, slid)), float(0.15))), 1))();
    const crag = new T.MeshBasicNodeMaterial(); crag.fragmentNode = Fn(() => vec4(this.washed(this.stone(positionLocal.sub(vec3(0, 0, slid)), attribute<'float'>('fold', 'float').clamp(0, 1))), 1))();
    around(pillar(21, 30, 18).scale(1, 7, 1), 3, crag, () => [between(40, 54), r.next() * LAP, 2.4 + r.next() ** 2 * 3.4, r.next() * 6.28], 4);
    this.stones = around(boulder, 110, far, () => [between(9, 46), r.next() * LAP, 0.5 + r.next() ** 3 * 3.4, r.next() * 6.28], 0.2, true);
  }

  /** One of them, or what is left of it: black, and every light is out. */
  private hull(dead: boolean): T.BufferGeometry {
    const burnt = (hex: number) => (dead ? 0x17120f : hex);
    const b = new Batch(), dark: Coat = { hex: burnt(0x34302f), rough: 0.55, metal: 0.55, worn: 0.5 }, black: Coat = { hex: burnt(0x1a1a1c), rough: 0.5, metal: 0.6, worn: 0.5 }, red: Coat = { hex: burnt(0xff2a12), ...(dead ? {} : { glow: 7 }) };
    // After the wiki's picture: a long black hull with a slit of red light in its face, four heavy engines standing on end, and two stacks. Its nose points to +z.
    const maroon: Coat = { hex: burnt(0x4d1c16), rough: 0.55, metal: 0.5, worn: 0.6, tile: 'ribs', scale: 0.9 }, grey: Coat = { hex: burnt(0x8b8d8e), rough: 0.4, metal: 0.7, worn: 0.5 }, vent: Coat = { hex: burnt(0xb5683a), rough: 0.6, metal: 0.5, ...(dead ? {} : { glow: 0.25 }) }, fire: Coat = { hex: burnt(0xffb040), ...(dead ? {} : { glow: 9 }) };
    b.add(dark, block(0, 0, 2.5, 2.1, 1.75, 2.6, 0.42), block(0, 0.1, 0.3, 1.8, 1.5, 2.8, 0.25), block(0, 0.15, -2.6, 1.3, 1.1, 3.6, 0.2), block(0, 1.02, 1.7, 1.5, 0.4, 2, 0.12), block(0, 0.95, -1.2, 1.1, 0.5, 2.2, 0.1)); b.add(black, block(0, 0.02, 3.82, 1.3, 1.2, 0.14, 0.06), block(0, -0.95, 2.2, 1.1, 0.4, 1.6, 0.1), ...[-1, 1].map((s) => block(s * 1.08, -0.1, 1.8, 0.16, 0.9, 1.7, 0.05)));
    b.add(red, block(0, 0.55, 3.9, 0.95, 0.17, 0.08, 0.03), ...[-1, 1].map((s) => block(s * 0.35, -1.25, 3.3, 0.12, 0.12, 0.1, 0.02)));
    for (const s of [-1, 1]) {
      b.add(black, rod([s * 0.35, -1.15, 1.6], [s * 0.35, -1.2, 4.3], 0.12, 8), rod([s * 0.62, 0.9, 0.3], [s * 0.95, 2, -0.5], 0.3, 8)); b.add(vent, block(s * 0.9, 1.75, -0.15, 0.3, 0.3, 0.08, 0.02));
      for (const [x, z, k] of [[2.95, 1.3, 1], [2.75, -3.5, 0.82]]) { // an engine: a tall box, lighter on top, with fire under it
        b.add(black, block(s * (x - 1) * 0.72, 0.1, z, x * 0.9, 0.5 * k, 0.9 * k, 0.1)); b.add(maroon, block(s * x, 0.15, z, 1.5 * k, 2.3 * k, 2 * k, 0.3)); b.add(grey, block(s * x, 0.15 + 1.2 * k, z, 1.2 * k, 0.4 * k, 1.6 * k, 0.14)); b.add(dark, block(s * (x + 0.76 * k), 0.05, z, 0.1, 1.3 * k, 1.2 * k, 0.04), block(s * x, 0.15 - 1.2 * k, z, 1.15 * k, 0.5 * k, 1.5 * k, 0.1)); b.add(fire, block(s * x, 0.15 - 1.5 * k, z, 0.8 * k, 0.3 * k, 1.1 * k, 0.12)); b.add(vent, block(s * x, 0.45, z + 1.02 * k, 0.7 * k, 0.5 * k, 0.05, 0.02));
      }
    }
    return b.build();
  }
  /** Gunships of the bots: a dark box with a face, an engine on each side, and guns under it. And the sights of ours. */
  private buildFoes(): void {
    const live = this.hull(false), dead = this.hull(true);
    for (let i = 0; i < 12; i++) { const mesh = new T.Mesh(live, this.coat); mesh.visible = false; mesh.scale.setScalar(1.7); this.outside.add(mesh); this.foes.push({ mesh, of: null, wreck: null, live, dead, big: false }); }
    { const live = this.dropship(false), mesh = new T.Mesh(live, this.coat); mesh.visible = false; mesh.scale.setScalar(1.6); this.outside.add(mesh); this.foes.push({ mesh, of: null, wreck: null, live, dead: this.dropship(true), big: true }); }
    { // six-sided cells on a shell around the Pelican
      const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }), look = positionWorld.sub(cameraPosition).normalize(), rim = normalWorld.dot(look).abs().oneMinus().clamp(0, 1), p = vec2(positionLocal.x, positionLocal.y).mul(5.5), s = vec2(1, 1.7320508), a = p.div(s).fract().sub(0.5).mul(s), b = p.div(s).add(0.5).fract().sub(0.5).mul(s), edge = (c: typeof a) => c.abs().x.max(c.abs().dot(vec2(0.5, 0.8660254))), cell = edge(a).min(edge(b));
      m.colorNode = vec3(0.25, 0.9, 2.6).mul(rim.pow(2).mul(1.3).add(smoothstep(0.4, 0.49, cell).mul(0.55)).add(0.06)).mul(this.shieldGlow); this.shield = new T.Mesh(new T.SphereGeometry(1, 40, 24), m); this.shield.scale.set(8, 4.6, 8.5); this.shield.renderOrder = 19; this.shield.visible = false; this.outside.add(this.shield);
    }
    const slug = drum([[0, -1.5], [0.3, -1.5], [0.34, -0.9], [0.34, 0.5], [0.2, 1.2], [0, 1.6]], 12).rotateX(-Math.PI / 2), glow = new T.MeshBasicMaterial({ color: new T.Color(9, 4.2, 0.8) });
    for (let i = 0; i < 6; i++) { const o = new T.Mesh(slug, glow); o.visible = false; o.scale.set(2.3, 2.3, 2.8); this.outside.add(o); this.slugs.push(o); }
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false }), p = uv().sub(0.5).mul(2), q = p.abs(), edge = q.x.max(q.y), frame = smoothstep(0.075, 0.05, edge.sub(0.88).abs()).mul(smoothstep(0.46, 0.5, q.x.min(q.y)));
    const rim = smoothstep(0.12, 0.08, edge.sub(0.88).abs()).mul(smoothstep(0.41, 0.45, q.x.min(q.y))).max(smoothstep(0.15, 0.1, p.length())), ink = frame.max(smoothstep(0.095, 0.07, p.length())).min(1);
    m.colorNode = mix(vec3(0.01, 0.02, 0.03), vec3(this.sightInk), ink); m.opacityNode = ink.max(rim.mul(0.6)).mul(this.sightSeen); // dark around the edge, or it is lost over the clouds
    this.sight = new T.Mesh(new T.PlaneGeometry(1, 1), m); this.sight.renderOrder = 21; this.outside.add(this.sight);
  }
  private fired = -9; private hot = 0; private struck = -9; private shots = new Map<Round, { from: T.Vector3; to: T.Vector3 }>();
  private gunfire(run: FerryRun, t: number, step: number): void {
    const nose = this.inWorld(run.x, run.y - 0.6, -5);
    for (const o of this.foes) if (o.of && !run.foes.includes(o.of)) o.of = null;
    for (const f of run.foes) if (!f.base && !this.foes.some((o) => o.of === f)) { const o = this.foes.find((o) => !o.of && !o.wreck && o.big === !!f.tough); if (o) { o.of = f; o.mesh.geometry = o.live; } }
    for (const o of this.foes) {
      const { mesh, of: f, wreck: w } = o;
      if (w) { // shot down: it turns over, burning, and falls behind until it goes off for good
        w.v.y -= (o.big ? 20 : 42) * step; w.v.z += 16 * step; mesh.position.addScaledVector(w.v, step); mesh.rotation.x += w.spin.x * step; mesh.rotation.y += w.spin.y * step; mesh.rotation.z += w.spin.z * step;
        const { x, y, z } = mesh.position, old = t - w.at, k = o.big ? 2.4 : 1; mesh.visible = old < WRECK * (o.big ? 1.7 : 1) && z < -12;
        if (step > 0 && mesh.visible && Math.floor(t * 30) !== Math.floor((t - step) * 30)) { const a = o.big ? (chance(Math.floor(t * 30)) - 0.5) * 28 : 0; this.clouds.add(x + a, y, z + k, [0, 1, 4], 2.6 * k, 0.22, [6, 2.6, 0.5, 0.9], 1, 1); this.clouds.add(x + a, y + 0.6, z + 2 * k, [0, 2.5, 3], 2.4 * k, 0.9, [0.09, 0.085, 0.085, 0.75], 2); }
        if (!mesh.visible) { o.wreck = null; if (z < -12) { this.burst(x, y, z, 1.5 * k); if (o.big) { this.shake = Math.max(this.shake, 0.6); this.burst(x - 8, y + 3, z, 2); this.burst(x + 9, y - 1, z, 1.7); } for (let i = 0; i < (o.big ? 12 : 6); i++) this.scraps(x, y, z, i); } }
        continue;
      }
      const up = !!f && f.downAt === Infinity, p = f && run.foeAt(f, t); mesh.visible = up && t >= f!.from && p!.ahead > -30; // gone before it would fill the camera
      if (!f || !p) continue;
      if (up) { // it flies along, so it has its place in the picture and not over the land
        const then = run.foeAt(f, t + 0.05), vx = (then.x - p.x) / 0.05, vy = (then.y - p.y) / 0.05; mesh.position.set(p.x, p.y, -p.ahead).applyMatrix4(this.seenBy);
        if (o.big) this.hurt(f, mesh.position, t, step);
        mesh.rotation.set(Math.max(-0.5, Math.min(0.5, -vy * 0.012)) + 0.05 * Math.sin(t * 2 + f.seed), Math.max(-0.6, Math.min(0.6, vx * 0.012)), Math.max(-0.55, Math.min(0.55, -vx * 0.022))); mesh.quaternion.premultiply(this.tipped.setFromRotationMatrix(this.seenBy));
      } else if (!this.seen.has(f)) {
        this.seen.add(f); this.struck = t; const { x, y, z } = mesh.position; this.burst(x, y, z, 1.7); this.shake = Math.max(this.shake, 0.25); for (let i = 0; i < 6; i++) this.scraps(x, y, z, i + 6);
        const side = Math.sin(f.seed * 9) < 0 ? -1 : 1; mesh.visible = true; mesh.geometry = o.dead; o.wreck = { at: t, v: new T.Vector3(side * 9, 2, 0), spin: o.big ? new T.Vector3(0.5, side * 0.3, -side * 0.75) : new T.Vector3(1.6, side * 1.5, -side * 5) }; if (o.big) { this.burst(x + side * 9, y, z + 3, 2.2); this.shake = 0.6; }
      }
    }
    // The rounds: big enough to follow with the eye, with smoke behind them.
    if (run.firedAt !== this.fired) { this.fired = run.firedAt; if (t - run.firedAt < 0.2) { this.shake = Math.max(this.shake, 0.22); this.clouds.add(nose.x, nose.y, nose.z - 2, [0, 0, 0], 5, 0.11, [9, 5.5, 1.8, 1], 0, 1); for (let i = 0; i < 5; i++) this.clouds.add(nose.x + (i - 2) * 0.7, nose.y, nose.z - 1, [(i - 2) * 7, chance(i) * 4, 0], 1.6 + chance(i + 3), 0.6, [0.55, 0.53, 0.5, 0.6], 0.4); } }
    for (const r of this.shots.keys()) if (!run.rounds.includes(r)) this.shots.delete(r);
    this.slugs.forEach((o, i) => {
      const r = run.rounds[i]; o.visible = !!r && t < r.hits; if (!r) return;
      let shot = this.shots.get(r); if (!shot) this.shots.set(r, (shot = { from: nose.clone(), to: new T.Vector3(r.to.x, r.to.y, -r.to.ahead).applyMatrix4(this.seenBy) }));
      // On something it stays on it, and otherwise it ends right where the sight was.
      const ship = r.foe && this.foes.find((f) => f.of === r.foe)?.mesh, gun = r.foe?.base && this.masts.find((m) => m.of === r.foe); if (ship) shot.to.copy(ship.position); else if (gun) gun.o.localToWorld(shot.to.set(0, 8, 0));
      o.position.lerpVectors(shot.from, shot.to, Math.max(0, Math.min(1, (t - r.at) / (r.hits - r.at)))); o.lookAt(shot.from); // its nose is at -z
      if (o.visible) { if (step > 0) this.clouds.add(o.position.x, o.position.y, o.position.z + 3, [0, 0.6, 0], 1.9, 0.4, [0.62, 0.58, 0.53, 0.55], 0.7); }
      else if (!this.seen.has(r)) {
        this.seen.add(r); const { x, y, z } = shot.to; if (r.foe) return;
        if (!r.solid) { this.clouds.add(x, y, z, [0, 0, 0], 3.4, 0.14, [7, 4.4, 2, 1], 0.5); this.clouds.add(x, y, z, [0, 1, 8], 3.2, 0.8, [0.2, 0.19, 0.18, 0.7], 1); return; } // up in the air it goes off by itself
        this.burst(x, y + 1, z + 1, 0.9); for (let n = 0; n < 5; n++) this.clouds.add(x + (chance(n) - 0.5) * 3, y + 1 + n, z + 1, [(chance(n + 3) - 0.5) * 8, 7 + n * 2, run.speed], 2.6 + n * 0.4, 1, [...this.dusty().map((c) => c * 0.7), 0.8] as [number, number, number, number], 1);
      }
    });
  }
  /** A dropship that was hit, but not often enough: it flashes, and one engine after the other burns. */
  private hurt(f: Foe, at: T.Vector3, t: number, step: number): void {
    const gone = (f.tough ?? 0) - (f.left ?? 0);
    if (f.hurtAt !== undefined && f.hurtAt !== this.hurtAt) { this.hurtAt = this.struck = f.hurtAt; if (t - f.hurtAt < 0.2) { const [x, y] = ENGINES4[gone % 4]; this.burst(at.x + x, at.y + y, at.z + 9, 1.5); this.shake = Math.max(this.shake, 0.18); for (let i = 0; i < 3; i++) this.scraps(at.x + x, at.y + y, at.z + 5, i + gone * 3); } }
    if (step > 0 && gone && Math.floor(t * 24) !== Math.floor((t - step) * 24)) { const [x, y] = ENGINES4[1 + Math.floor(t * 24) % Math.min(4, gone)] ?? ENGINES4[0]; this.clouds.add(at.x + x, at.y + y, at.z + 9, [0, 1, 6], 3.4, 0.2, [6, 2.4, 0.5, 0.9], 1, 1); this.clouds.add(at.x + x, at.y + y + 1, at.z + 9, [0, 4, 9], 3.8, 1.1, [0.08, 0.075, 0.075, 0.7], 2.2); }
  }
  private hurtAt = -9;
  private scraps(x: number, y: number, z: number, i: number): void { this.bits.add({ x, y, z, vx: (chance(i) - 0.5) * 34, vy: chance(i + 4) * 20, vz: chance(i + 7) * 26, life: 1.3, size: 0.5 + chance(i + 2) * 0.7, spin: 9 }); }
  /** The sight is a place on the screen: it hangs in front of the camera, and only the thumb moves it. */
  private sights(run: FerryRun, t: number, step: number): void {
    const hot = !!run.aimed, far = 60, hit = Math.max(0, 1 - (t - this.struck) / 0.22), seen = run.phase !== 'fly' ? 0 : run.arriving ? 1 - smooth(0.1, 0.7, run.q - run.long + ARRIVES) : run.leg ? smooth(0.7, 1.3, run.q) : 1;
    this.hot += ((hot ? 1 : 0) - this.hot) * (1 - Math.exp(-step * 30)); this.sightSeen.value = seen; this.sight.visible = seen > 0; this.sightInk.value.set(0.35 + 3.2 * this.hot + 4 * hit, 2.2 - 1.75 * this.hot + 5 * hit, 2.6 - 2.5 * this.hot + 5 * hit);
    this.camera.localToWorld(this.sight.position.set(run.aim.x * far, run.aim.y * far, -far)); this.sight.quaternion.copy(this.camera.quaternion); this.sight.scale.setScalar(far * (0.13 - 0.018 * this.hot + 0.035 * hit));
  }
  /** What shoots at you, like the anti-air bases of the bots: a dark bunker with riveted sides, a turret with five long barrels on it, and by some of them a radar. */
  private buildGuns(): void {
    const dark: Coat = { hex: 0x2b2a2c, rough: 0.6, metal: 0.55, worn: 0.45, tile: 'wall', scale: 2.2 }, black: Coat = { hex: 0x1b1b1d, rough: 0.5, metal: 0.6, worn: 0.5 }, rust: Coat = { hex: 0x7a2318, rough: 0.7, metal: 0.4, worn: 0.4 }, red: Coat = { hex: 0xff2a12, glow: 5 }, H = 8.4;
    const eight = (rings: [number, number][]) => { const g = toCreasedNormals(drum(rings, 8).rotateY(Math.PI / 8), 0.3); return g; };
    const base = (radar: boolean): T.BufferGeometry => {
      const b = new Batch(); b.add(dark, eight([[0, -3], [7.4, -3], [7.4, 1.1], [6.9, 1.5], [6.2, 1.5], [4.3, 7], [4.3, 7.6], [0, 7.6]])); b.add(black, eight([[0, 7.4], [4.8, 7.4], [4.8, 7.9], [4.4, 7.9], [3.1, H], [0, H]]));
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832, put = (g: T.BufferGeometry) => g.rotateY(a); b.add(black, put(block(0, 4.2, 5.05, 0.5, 5.6, 0.5, 0.06).rotateX(-0.02)), put(rod([-1.75, 9, 4.3], [1.75, 9, 4.3], 0.06, 6)), put(rod([1.75, 7.9, 4.3], [1.75, 9, 4.3], 0.06, 6))); if (i % 2) b.add(red, put(block(0, 2.2, 6.15, 0.9, 0.22, 0.2, 0.03))); }
      b.add(black, block(0, 1.6, 6.6, 2.2, 3.2, 1.2, 0.08)); b.add(red, block(0, 2.9, 7.23, 1.4, 0.16, 0.05, 0.02));
      if (radar) { // a big curved dish of bars on a mast
        const x = 9.4; b.add(black, block(x, 1.5, -2, 3.2, 5, 3.2, 0.2), rod([x, 4, -2], [x, 11.6, -2], 0.42, 10), block(x, 11.4, -2, 2, 1.1, 1.6, 0.12));
        const spot = (u: number, v: number): [number, number, number] => [x + u * 5, 13.6 + v * 2.7, -0.2 + (u * u + v * v * 0.5) * 1.7];
        for (let i = 0; i <= 10; i++) for (let k = 0; k < 5; k++) { const u = i / 5 - 1, v = k / 2.5 - 1; b.add(rust, rod(spot(u, v), spot(u, v + 0.4), i % 5 ? 0.06 : 0.13, 5)); } for (let k = 0; k <= 6; k++) for (let i = 0; i < 6; i++) { const v = k / 3 - 1, u = i / 3 - 1; b.add(rust, rod(spot(u, v), spot(u + 1 / 3, v), k % 6 ? 0.06 : 0.13, 5)); }
        b.add(black, rod([x, 12, -1.6], [x, 13.6, 3.2], 0.1, 6), block(x, 13.6, 3.3, 0.6, 0.6, 0.6, 0.08)); b.add(red, block(x, 14.05, 3.3, 0.22, 0.3, 0.22, 0.04));
      }
      return b.build();
    };
    const t = new Batch(), g = new Batch(); t.add(dark, eight([[0, 0], [2.9, 0], [2.6, 1], [0, 1]]), ...[-1, 1].map((s) => block(s * 1.75, 1.9, -0.2, 0.7, 2.6, 3, 0.15))); t.add(black, block(0, 1.3, -1.9, 2.6, 1.7, 1.1, 0.15)); t.add(red, ...[-1, 1].map((s) => block(s * 1.75, 2.6, 1.32, 0.3, 0.3, 0.06, 0.02)));
    g.add(dark, block(0, 0, 0.2, 2.6, 1.7, 3, 0.2)); g.add(black, ...[[-0.8, 0.3], [0, 0.45], [0.8, 0.3], [-0.42, -0.4], [0.42, -0.4]].flatMap(([x, y]) => [rod([x, y, 1.5], [x, y, 8.6], 0.17, 9), rod([x, y, 1.5], [x, y, 4], 0.27, 9), rod([x, y, 8.2], [x, y, 9], 0.25, 9)]));
    const bases = [base(true), base(false)], turret = t.build(), gun = g.build();
    for (let i = 0; i < 4; i++) {
      const o = new T.Group(), put = (g: T.BufferGeometry, to: T.Object3D, y: number) => { const m = new T.Mesh(g, this.coat); m.position.y = y; to.add(m); return m; }, foot = put(bases[i < 2 ? 0 : 1], o, 0), head = new T.Group(); head.position.y = H - 0.05; put(turret, head, 0); const barrels = put(gun, head, 2.2); barrels.rotation.order = 'YXZ'; o.add(head); foot.rotation.y = i % 2 ? 0.4 : -0.4; if (i === 1) foot.rotation.y = Math.PI * 0.9;
      o.scale.setScalar(0.95); this.outside.add(o); this.masts.push({ o, head, barrels, shotAt: -9, of: null });
    }
  }
  private masts: { o: T.Group; head: T.Group; barrels: T.Mesh; shotAt: number; of: Foe | null }[] = [];
  /** How far the way in is open, 0 to 1, with the ramp this far down. */
  private opens(k: number, down = RAMP_TURN * k): void {
    this.ramp.rotation.x = down; this.ramp.scale.z = 0.33 + 0.67 * smooth(0, 0.6, k); this.door.rotation.x = 1.5 * smooth(0, 0.45, k); this.glow.value = smooth(0, 0.3, k);
  }
  private nextDirt = 0;
  /** Where they get out: a ring on the ground, a light you see from far off, and some of their friends' sandbags. */
  private buildSpots(): void {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), { ink, size, full } = this.ring, wide = 30; // over the ground, not added to it: on orange sand green would turn yellow
    m.colorNode = vec3(ink); m.opacityNode = Fn(() => { const p = uv().sub(0.5).mul(wide), r = p.length(), a = p.y.atan(p.x), band = (at: Float, w: number) => smoothstep(w, w * 0.45, r.sub(at).abs()); return band(size, 0.34).add(band(size.add(1.1), 0.16).mul(a.mul(16 / 6.2832).fract().sub(0.5).abs().mul(2).smoothstep(0.35, 0.5)).mul(0.8)).add(smoothstep(size, size.mul(0.2), r).mul(0.16).mul(full.mul(1.4).add(1))).min(0.95).mul(vec3(ink).length().smoothstep(0, 0.6)); })();
    const o = this.marks = new T.Mesh(new T.PlaneGeometry(wide, wide).rotateX(-Math.PI / 2), m); o.position.y = 0.35; o.renderOrder = 2; this.spot.add(o);
    const b = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }), off = uv().x.sub(0.5).abs().mul(2);
    b.colorNode = vec3(this.beamInk).mul(float(1).sub(off).pow(2.4).add(smoothstep(0.16, 0, off).mul(1.3))).mul(uv().y.oneMinus().mul(0.7).add(0.3)); this.beam = new T.Mesh(new T.PlaneGeometry(2.6, 170).translate(0, 85, 0), b); this.beam.renderOrder = 8; this.spot.add(this.beam);
    const bag: Coat = { hex: 0x8a7a58, rough: 0.95, metal: 0, scale: 0.4 }, sack = (x: number, y: number, z: number, turn: number) => block(0, 0, 0, 0.78, 0.26, 0.4, 0.11).rotateY(turn).translate(x, y, z);
    for (let k = 0; k < 2; k++) {
      const c = new Batch(), g = new T.Group();
      for (const s of [-1, 1]) for (let row = 0; row < 4; row++) for (let i = 0; i < 9 - row; i++) { const a = 0.25 + ((i + row * 0.5) / 9) * 1.35 - 0.7, R = 11.5; c.add(bag, sack(s * Math.cos(a) * R, 0.13 + row * 0.24, Math.sin(a) * R - 1, -s * a + Math.PI / 2 + (chance(i * 7 + row) - 0.5) * 0.2)); }
      const x = k ? 8.6 : -8.6; c.add({ hex: 0x4d5340, rough: 0.7, metal: 0.2, tile: 'ribs', scale: 0.8 }, block(x, 1.2, -17, 4, 2.4, 3.2, 0.1), block(-x, 0.5, -15, 1.6, 1, 1.2, 0.06), block(-x + 0.3, 1.35, -15, 1, 0.7, 0.9, 0.05)); c.add(DARK, block(x - Math.sign(x) * 2.02, 1, -17, 0.04, 1.9, 1.2, 0.01), rod([x, 2.4, -17], [x, 5, -17], 0.06, 8), block(x, 2.5, -17, 4.3, 0.2, 3.5, 0.04)); c.add({ hex: 0x1d4f8c, rough: 0.8, metal: 0 }, block(x + 1, 4.4, -17, 1.9, 1.1, 0.04, 0.01)); c.add({ hex: 0xe6b81e, rough: 0.8, metal: 0 }, block(x + 1, 4.4, -16.97, 0.5, 0.5, 0.04, 0.01));
      this.add(c, g, false); this.camps.push(g); this.spot.add(g);
    }
    this.buildPad(); this.outside.add(this.spot);
    this.buildFinds();
    // What the sun throws under the Pelican.
    const sun = new T.Vector3(-0.05, 1, -0.05).normalize(), { x, z, across, canvas } = castBy(this.pelican.group, sun, 0.8); const sh = this.shadow = new T.Mesh(new T.PlaneGeometry(across, across).rotateX(-Math.PI / 2).translate(x, 0, z), new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false })); sh.renderOrder = 1; sh.position.y = 0.3; this.outside.add(sh);
  }
  /** The extraction pad, after Scott's picture from the game: round and grey, a dark rim with a yellow line on it, a small ring of black and yellow, white marks with round corners, the eagle in the middle, and warm pools of light from the lamps. Around it a ramp, crates, and the terminal with its aerial. */
  private buildPad(): void {
    const c = new Batch(), { high: H, wide: R } = PAD, deck: Coat = { hex: 0x777a78, rough: 0.85, metal: 0.05, tile: 'floor', scale: 2.2 }, steel: Coat = { hex: 0x7f868a, rough: 0.5, metal: 0.5, worn: 0.5 }, side: Coat = { hex: 0x3a3634, rough: 0.8, metal: 0.2, tile: 'ribs', scale: 1.2 }, paint: Coat = { hex: 0xe3b11f, rough: 0.8, metal: 0 }, white: Coat = { hex: 0xc9ced0, rough: 0.8, metal: 0 }, lamp: Coat = { hex: 0xffb45a, glow: 6 }, blue: Coat = { hex: 0x49b8ff, glow: 5 };
    const ring = (r: number, w: number, coat: Coat, up = 0.02) => c.add(coat, drum([[r + w, H], [r + w, H + up], [r - w, H + up], [r - w, H]], 72)), strip = (x: number, z: number, w: number, d: number, turn: number, coat: Coat) => c.add(coat, block(0, H, 0, w, 0.04, d, 0).rotateY(turn).translate(x, 0, z));
    c.add(side, drum([[0, -3], [R - 0.5, -3], [R - 0.5, H - 0.42]], 64)); c.add(steel, toCreasedNormals(drum([[R - 0.5, H - 0.42], [R + 0.1, H - 0.36], [R + 0.1, H - 0.1], [R - 0.2, H + 0.02], [R - 0.3, H + 0.02]], 64), 0.3)); c.add({ hex: 0x2c2f31, rough: 0.7, metal: 0.4, tile: 'ribs', scale: 0.5 }, drum([[R - 0.3, H + 0.02], [R - 1.7, H + 0.02], [R - 1.75, H]], 64)); c.add(deck, drum([[R - 1.75, H], [0, H]], 64));
    ring(R - 1, 0.11, paint, 0.045); ring(R - 2.1, 0.04, DARK);
    for (let i = 0; i < 40; i++) strip(Math.sin((i / 40) * 6.2832) * 4.3, Math.cos((i / 40) * 6.2832) * 4.3, 0.34, 0.24, (i / 40) * 6.2832 + 0.5, i % 2 ? DARK : paint);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832 + 0.26; strip(Math.sin(a) * 9.2, Math.cos(a) * 9.2, 0.16, i % 3 ? 2.4 : 1.2, a, white); } strip(0, 0, 0.14, 8.4, 0, paint);
    // White boxes with round corners: where to wait, and where to put the samples down.
    for (const [x, z, w, d, turn] of [[3.9, 7.4, 2.6, 2.6, 0.3], [-4.4, 6.6, 2.6, 2.6, -0.4], [7.4, -3, 2.2, 2.2, 0.1], [-7.2, -2.4, 2.2, 2.2, 0.2]]) { const put = (q: T.BufferGeometry) => q.rotateY(turn).translate(x, 0, z), cut = 0.5; for (const k of [-1, 1]) { c.add(white, put(block(0, H, k * d / 2, w - 2 * cut, 0.04, 0.12, 0)), put(block(k * w / 2, H, 0, 0.12, 0.04, d - 2 * cut, 0))); for (const m of [-1, 1]) c.add(white, put(block(0, H, 0, cut * 1.5, 0.04, 0.12, 0).rotateY(k * m * Math.PI / 4).translate(k * (w - cut) / 2, 0, m * (d - cut) / 2))); } }
    { const put = (q: T.BufferGeometry) => q.translate(0, 0, 0.2); c.add(DARK, put(drum([[1.15, H], [1.1, H + 0.16], [0.8, H + 0.2], [0, H + 0.2]], 32))); c.add(steel, put(drum([[0.62, H + 0.19], [0.58, H + 0.27], [0, H + 0.29]], 24))); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) c.add(i % 2 ? steel : DARK, put(block(s * (1.25 + 0.22 * (4 - i)) , H + 0.07, -0.5 + i * 0.24, 1.9 - i * 0.28, 0.12, 0.2, 0.02))); }
    for (let i = 0; i < 7; i++) { const a = chance(i) * 6.28, d = 2.5 + chance(i + 5) * 7; c.add(DARK, drum([[0.24, H], [0.24, H + 0.035], [0, H + 0.035]], 14).translate(Math.sin(a) * d, 0, Math.cos(a) * d)); }
    { const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }), p = uv().sub(0.5).mul(2 * R), pool = (x: number, z: number, r: number) => smoothstep(r, 0, p.sub(vec2(x, -z)).length()).pow(1.6); // on the deck, from the lamps above it
      m.colorNode = vec3(0.5, 0.3, 0.12).mul(pool(-6.5, -6, 7).add(pool(8, -4, 7).mul(0.8)).add(pool(5, 6.5, 6)).add(pool(-7, 6.5, 3.4).mul(0.9))).mul(0.75); const o = new T.Mesh(new T.PlaneGeometry(2 * R, 2 * R).rotateX(-Math.PI / 2), m); o.position.y = H + 0.1; o.renderOrder = 1; this.pad.add(o); }
    // Lamps in the rim: that is what shows it from far off.
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832 + 0.2, r = R - 0.5; c.add(DARK, block(0, H + 0.06, r, 0.5, 0.16, 0.34, 0.03).rotateY(a)); c.add(lamp, block(0, H + 0.16, r, 0.36, 0.08, 0.22, 0.02).rotateY(a)); }
    { const run = 5.2, slope = Math.atan2(H + 0.3, run), at = R; const g = (q: T.BufferGeometry) => q.rotateX(slope).translate(0, H / 2 - 0.16, at + run / 2 - 0.15).rotateY(Math.PI * 0.75); c.add(side, g(block(0, -0.05, 0, 4.4, 0.24, Math.hypot(run, H + 0.3), 0.02))); for (let i = 0; i < 7; i++) c.add(steel, g(block(0, 0.1, (i - 3) * 0.74, 4.2, 0.1, 0.12, 0.02))); for (const s of [-1, 1]) c.add(paint, g(block(s * 2.12, 0.09, 0, 0.18, 0.1, Math.hypot(run, H + 0.3), 0.02))); }
    // Crates and a bale under a tarp at the back, well clear of the wings.
    const crate = (x: number, z: number, w: number, h: number, d: number, turn: number, hex: number, y = H) => { const put = (q: T.BufferGeometry) => q.rotateY(turn).translate(x, y, z); c.add({ hex, rough: 0.7, metal: 0.2, worn: 0.5, tile: 'ribs', scale: 0.6 }, put(block(0, h / 2, 0, w, h, d, 0.06))); c.add(DARK, ...[-0.3, 0.3].map((k) => put(block(k * w, h / 2, 0, 0.12, h + 0.05, d + 0.05, 0.02)))); };
    crate(-8.6, 7.6, 1.9, 0.8, 1, 0.5, 0xb9bdb8); crate(-9.8, 5.9, 1.6, 0.8, 1, 1.3, 0xb9bdb8); crate(-8.7, 7.6, 1.5, 0.6, 0.9, 0.65, 0x5c6345, H + 0.8); crate(-6.9, 9.1, 1.3, 0.9, 1.1, 0.2, 0x5c6345); crate(9.6, -6.4, 2.4, 1.1, 1.3, -0.7, 0x5c6345); crate(8.1, -8, 1.5, 0.9, 1, -0.6, 0xb9bdb8);
    c.add({ hex: 0x55603d, rough: 0.95, metal: 0 }, block(-10.3, H + 0.55, -3.2, 1.9, 1.1, 2.8, 0.34)); c.add(paint, ...[-0.8, 0, 0.8].map((z) => block(-10.3, H + 0.55, -3.2 + z, 1.94, 1.14, 0.07, 0.02)));
    // The terminal that calls Pelican-1, with a blue screen, and an aerial over it.
    { const x = 9.6, z = 6.2, put = (q: T.BufferGeometry) => q.rotateY(0.6).translate(x, H, z); c.add(steel, put(block(0, 0.1, 0, 1.3, 0.2, 1.1, 0.03)), put(block(0, 0.75, -0.1, 0.9, 1.2, 0.5, 0.06))); c.add(DARK, put(block(0, 1.55, -0.05, 1.1, 0.75, 0.22, 0.05)), put(rod([0.42, 1.2, -0.3], [0.42, 5.4, -0.3], 0.05, 8)), put(block(0.42, 4.3, -0.3, 0.7, 0.05, 0.05, 0.01)), put(block(0.42, 4.8, -0.3, 0.45, 0.05, 0.05, 0.01))); c.add(blue, put(block(0, 1.56, 0.07, 0.9, 0.55, 0.02, 0.01)), put(block(0, 1.05, 0.17, 0.5, 0.06, 0.02, 0.005)), put(ball(0.11, 0.42, 5.45, -0.3))); c.add({ hex: 0xe6b81e, rough: 0.7, metal: 0.1 }, put(block(0, 1.96, -0.05, 1.14, 0.08, 0.24, 0.02))); }
    for (const [x, z] of [[-9.9, -9.1], [11.8, -5.6]]) { const s = Math.sign(-x); c.add(steel, rod([x, 0, z], [x, 7.2, z], 0.1, 8), rod([x, 7.15, z], [x + s * 1.5, 7.35, z], 0.07, 8)); c.add(DARK, block(x + s * 1.6, 7.3, z, 1, 0.14, 0.4, 0.03)); c.add({ hex: 0xfff0d0, glow: 7 }, block(x + s * 1.6, 7.21, z, 0.85, 0.04, 0.28, 0.01)); }
    this.add(c, this.pad); this.pad.position.z = PAD.z; this.pad.visible = false; this.spot.add(this.pad);
  }
  /** What the divers hold up: a container of samples, and the head of a bot with the data still in it. */
  private buildFinds(): void {
    const s = new Batch(), grey: Coat = { hex: 0x34383b, rough: 0.55, metal: 0.4, worn: 0.4, scale: 0.2 }, cap: Coat = { hex: 0x9aa0a3, rough: 0.35, metal: 0.7, worn: 0.3, scale: 0.2 }, lit: Coat = { hex: 0xffc53a, glow: 3 };
    s.add(grey, toCreasedNormals(drum([[0, 0], [0.13, 0], [0.145, 0.02], [0.145, 0.4], [0.12, 0.43], [0, 0.43]], 6), 0.3)); s.add(cap, drum([[0, 0.42], [0.115, 0.42], [0.115, 0.47], [0.1, 0.48], [0.1, 0.51], [0.115, 0.52], [0.115, 0.56], [0.085, 0.58], [0, 0.58]], 20)); s.add(DARK, block(0.15, 0.2, 0, 0.05, 0.14, 0.1, 0.012), rod([-0.09, 0.57, 0], [-0.07, 0.66, 0], 0.012, 7), rod([0.09, 0.57, 0], [0.07, 0.66, 0], 0.012, 7), rod([-0.075, 0.66, 0], [0.075, 0.66, 0], 0.016, 8));
    for (const a of [0, 1, 2, 3, 4, 5]) for (let i = 0; i < 4; i++) { const w = block(0, 0, 0, 0.062, 0.062, 0.012, 0.002).rotateZ(Math.PI / 4).translate(0, 0.075 + i * 0.09, 0.124).rotateY((a / 6) * 6.2832 + Math.PI / 6); s.add(i < 3 ? lit : DARK, w); }
    this.add(s, this.crate);
    const h = new Batch(), bone: Coat = { hex: 0x8b8a86, rough: 0.5, metal: 0.55, worn: 0.6, scale: 0.15 }, iron: Coat = { hex: 0x4a4744, rough: 0.6, metal: 0.55, worn: 0.5, scale: 0.15 }, eye: Coat = { hex: 0xff1a10, glow: 7 };
    // Its face looks along +z, and what is left of the neck hangs down.
    h.add(bone, ball(0.135, 0, 0.47, -0.02, 0.95, 1.02, 1.15, 22), block(0, 0.44, 0.09, 0.2, 0.07, 0.08, 0.025), ...[-1, 1].map((s) => block(s * 0.085, 0.385, 0.085, 0.05, 0.09, 0.08, 0.02))); h.add(DARK, ...[-1, 1].map((s) => ball(0.04, s * 0.056, 0.455, 0.118, 1, 0.9, 0.55, 12)), block(0, 0.35, 0.05, 0.13, 0.09, 0.12, 0.02)); h.add(eye, ...[-1, 1].map((s) => ball(0.02, s * 0.056, 0.455, 0.138, 1, 1, 0.6, 10)));
    h.add(iron, ...[-0.045, -0.015, 0.015, 0.045].map((x) => rod([x, 0.39, 0.115], [x, 0.31, 0.1], 0.011, 6)), drum([[0, 0.24], [0.085, 0.24], [0.095, 0.27], [0.085, 0.3], [0.095, 0.33], [0.08, 0.36], [0, 0.36]], 14), block(0, 0.12, 0, 0.19, 0.22, 0.16, 0.02), ...Array.from({ length: 6 }, (_, i) => block(0, 0.03 + i * 0.035, 0, 0.205, 0.014, 0.175, 0.003))); h.add(bone, ...[-1, 1].map((s) => rod([s * 0.1, 0.24, 0.05], [s * 0.1, -0.03, 0.05], 0.014, 7))); h.add(DARK, rod([0, 0.02, 0], [0.01, -0.12, 0], 0.016, 8), rod([-0.05, 0.02, 0.03], [-0.08, -0.08, 0.05], 0.009, 6)); h.add(eye, block(0.06, 0.2, 0.084, 0.025, 0.025, 0.008, 0.002));
    this.add(h, this.relic); this.relic.scale.setScalar(1.25); this.outside.add(this.crate, this.relic);
  }
  /** Where a shell will go off, and a line from the ramp to the ground. */
  private buildMarks(): void {
    for (let i = 0; i < 5; i++) {
      // One circle that gets smaller as the shell comes near: at the end it is only a dot, and the Pelican must not be there.
      const k = uniform(0), much = uniform(0), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false }), p = uv().sub(0.5).mul(2 * (RING.from + 0.3)), r = p.length(), size = mix(float(RING.from), float(RING.to), k);
      const ring = smoothstep(0.17, 0.08, r.sub(size).abs());
      m.colorNode = vec3(3.2, 0.13, 0.05); m.opacityNode = ring.mul(much);
      const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), m); mesh.renderOrder = 20; mesh.visible = false; this.outside.add(mesh); this.aims.push({ mesh, k, much });
    }
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }); m.colorNode = vec3(this.plumbInk).mul(float(1).sub(uv().x.sub(0.5).abs().mul(2)).pow(2)).mul(uv().y.mul(0.6).add(0.4)); this.plumb = new T.Mesh(new T.PlaneGeometry(0.5, 1).translate(0, 0.5, 0), m); this.plumb.renderOrder = 7; this.outside.add(this.plumb);
  }

  // What the page asks.

  /** How far the sight goes for one pixel. */
  get reach(): number { return (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.size.h; }
  resize(w: number, h: number): void { this.size = { w, h }; this.camera.aspect = w / h; this.monitorCamera.aspect = 0.82 / 0.56; }
  private page(v: T.Vector3): Point & { behind: boolean } { v.project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h, behind: v.z > 1 }; }
  /** Where the head of a trooper is on the page. */
  toHead(i: number): Point { const [x, z] = waits(i); return this.page(new T.Vector3(x, HEAD + 0.35, z)); }
  toGeneral(): Point { return this.page(new T.Vector3(2.05, 2.7, -4.2)); }
  /** Who is under a thumb. The nearest row wins. */
  who(px: number, py: number, waiting: (i: number) => boolean): number {
    let best = -1, least = Infinity;
    for (let i = 0; i < CROWD; i++) { if (!waiting(i)) continue; const [x, z] = waits(i), top = this.page(new T.Vector3(x, 1.95, z)), foot = this.page(new T.Vector3(x, 0, z)), half = (foot.y - top.y) * 0.24, dx = Math.max(0, Math.abs(px - top.x) - half), dy = Math.max(0, top.y - 4 - py, py - foot.y - 4), away = Math.hypot(dx, dy) - z * 0.6; if (Math.hypot(dx, dy) < 22 && away < least) { least = away; best = i; } }
    return best;
  }
  /** Where the next spot is on the page. */
  toSpot(): (Point & { behind: boolean }) | null { return this.spot.visible ? this.page(this.spot.position.clone().setY(this.spot.position.y + 3)) : null; }
  toShip(): Point { return this.page(this.pelican.group.position.clone()); }
  showEverything(): void {
    this.inside.visible = this.outside.visible = this.spot.visible = this.crate.visible = this.relic.visible = this.deck.visible = true; for (const g of [...this.camps, this.pad]) g.visible = true; for (const o of [...this.foes, ...this.aims]) o.mesh.visible = true; for (const o of this.slugs) o.visible = true; this.shield.visible = true; for (const p of [...this.troopers, ...this.divers]) p.body.visible = true; this.stones.visible = this.plumb.visible = this.shadow.visible = true;
    this.clouds.add(0, 5, -20, [0, 0, 0], 1, 9, [1, 1, 1, 1]); this.clouds.update(0.01, 0, this.camera.quaternion);
    this.scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; this.shown.push(o); } });
  }
  private shown: T.Object3D[] = [];

  // Every frame.

  private begin(run: FerryRun): void {
    this.run = run; this.last = run.time; this.far = 0; this.stopAt = []; this.seen.clear(); this.eye = null; this.shake = this.roll = this.pitch = 0; this.dents = 0; this.kicked = -9; this.nextShot = this.nextBoom = 0; this.downAt = this.slammed = false; this.lag = 0; this.masts.forEach((m) => { m.shotAt = -9; m.of = null; }); const four = onGround(run.diver), bob = four.indexOf('UncleBob'), data = bob >= 0 ? bob : 1; this.roles = [data === 0 ? 1 : 0, data, ...[0, 1, 2, 3].filter((i) => i !== data && i !== (data === 0 ? 1 : 0))]; this.rng = new Rng(run.seed + 7);
    { let a = 0, b = 0; this.troopers = run.troopers.map((w) => (w.crew ? this.workers[b++] : this.soldiers[a++])); } for (const s of this.foes) { s.of = s.wreck = null; s.mesh.visible = false; } this.nextDirt = 0; this.clouds.clear(); this.bits.clear(); this.tracers.clear(); this.drops.clear(); this.favorites.wear(onGround(run.diver));
    const land = LANDS[run.seed % LANDS.length], { look } = this; for (const k of ['dark', 'pale', 'soil', 'grass', 'tint', 'air', 'leaf', 'water'] as const) look[k].value.fromArray(land[k]); look.snow.value = land.snow; look.green.value = land.green; this.sun.fromArray(land.sun).normalize();
  }
  private sun = new T.Vector3(0, 1, 0);
  /** Who holds the samples, who the data (UncleBob, when he is there), and the other two. */
  private roles = [0, 1, 2, 3];

  update(run: FerryRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    for (const o of this.shown.splice(0)) o.frustumCulled = true;
    if (run !== this.run) this.begin(run);
    const t = run.time, step = Math.max(0, Math.min(0.1, t - this.last)), q = run.q, home = run.phase === 'board' || run.phase === 'shut'; this.last = t;
    this.inside.visible = home; this.outside.visible = !home; this.general.body.visible = home;
    if (home) this.hangar(run, t, q, step, still); else this.valley(run, t, q, step, still);
    this.shake *= Math.exp(-step * 3.2);
    this.white = run.phase === 'shut' ? smooth(SHUTS + LEAVES - 0.55, SHUTS + LEAVES - 0.05, q) : run.phase === 'fly' ? Math.max(run.leg ? 0 : 1 - smooth(0.05, 0.9, q), 0.92 * this.mist) : 0;
    const slide = home ? 0 : run.speed; this.clouds.update(step, slide, this.camera.quaternion); this.bits.update(step, 26, home ? 0 : 0.2); this.tracers.update(step, 0); this.drops.update(step, 9);
  }

  /** How far the camera leans over. */
  private tip = 0;
  private aimAt(want: Eye, step: number, quick: number, still: boolean, t: number): void {
    const e = this.eye ??= { ...want }, k = step ? 1 - Math.exp(-step * quick) : 0; for (const a of Object.keys(e) as (keyof Eye)[]) e[a] += (want[a] - e[a]) * k;
    const jolt = still ? 0 : this.shake;
    for (const c of [this.camera, this.monitorCamera]) {
      c.fov = (2 * Math.atan(Math.tan((e.fov * Math.PI) / 360) * Math.max(1, 1.05 / c.aspect)) * 180) / Math.PI; const m = this.seenBy; c.position.set(e.x + jolt * 0.7 * Math.sin(t * 71), e.y + jolt * 0.7 * Math.sin(t * 83), e.z).applyMatrix4(m); c.up.setFromMatrixColumn(m, 1); c.lookAt(new T.Vector3(e.tx, e.ty, e.tz).applyMatrix4(m)); c.rotateZ(this.tip + jolt * 0.03 * Math.sin(t * 61)); c.updateProjectionMatrix(); c.updateMatrixWorld();
    }
  }

  private hangar(run: FerryRun, t: number, q: number, step: number, still: boolean): void {
    const { pelican: ship, general: g, lamp } = this, shut = run.phase === 'shut', up = shut ? smooth(0.9, SHUTS, q) : 0, go = shut ? Math.max(0, q - SHUTS) : 0, s = still ? 1 : t;
    sunward.value.set(0.35, 0.78, 0.5).normalize(); north.value.set(1, 0); this.seenBy.identity(); lamp.color.setHex(0xffe6c4); lamp.intensity = 3; lamp.position.set(-3.5, 13, 9); lamp.target.position.set(0, 0, -1); lamp.shadow.intensity = 1; lamp.shadow.autoUpdate = true; this.soft.intensity = 0.75; this.gear(1 - smooth(0.25, 1.35, go));
    ship.group.position.set(0, FEET + up * 1.5 + go * go * 1.2 + (up ? 0.06 * Math.sin(s * 5) : 0), STAND - go ** 2.6 * 9); ship.group.rotation.set(-go * 0.1, 0, up * 0.012 * Math.sin(s * 3)); ship.pose(1 - Math.min(1, go * 1.2) * 0.6, 0, shut ? 0.4 + up * 0.8 + go * 0.8 : 0.05); ship.lamps.value = t % 1.1 < 0.12 ? 1 : 0.12;
    const open = shut ? 1 - smooth(0.15, 0.85, q) : 1; this.opens(open);
    if (up > 0.3 && Math.floor(t * 18) !== Math.floor((t - step) * 18)) for (const k of [-1, 1]) this.clouds.add(k * (3 + chance(t) * 4), 0.4, STAND + 2 + chance(t + k) * 5, [k * 7, 1.4, 5], 2.2, 1.1, [0.3, 0.3, 0.31, 0.3], 0);
    this.troopers.forEach((p, i) => {
      const w = run.troopers[i], [x, z] = waits(i), since = t - w.sentAt; p.body.rotation.set(0, 0, 0); p.body.position.set(x, 0, z); p.body.visible = since < BOARDS;
      if (since < 0) {
        p.stand(); const woke = t - w.wokenAt;
        if (w.asleep) { p.bow(0.34 + 0.05 * Math.sin(s * 1.3 + i), 0.1 * Math.sin(s * 0.7 + i)); p.head.rotation.set(-0.75, 0, 0.12); } else if (w.crew) { const k = Math.sin(s * 0.9 + i * 2.3); if (i % 3 === 0 && run.open && k > 0.25) { p.hail(smooth(0.25, 0.5, k)); p.body.position.y = 0.07 * Math.abs(Math.sin(s * 9)) * smooth(0.25, 0.5, k); } else { p.head.rotation.y = 0.5 * Math.sin(s * 0.5 + i * 1.7); p.head.rotation.x = 0.1; } } // some of them would love to come
        else if (woke < 0.5) { p.hail(smooth(0, 0.16, woke)); p.body.position.y = 0.2 * Math.sin((woke / 0.5) * Math.PI); }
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
    this.roll = this.tip = 0; this.shake = Math.max(this.shake, up * 0.03 + go * 0.12);
    this.aimAt({ x: 0, y: (wide ? 5.2 : 6.3) - up * 0.9, z: (wide ? 14 : 15.6) - up * 1.2, tx: 0, ty: (wide ? 1.4 : 1.35) + up * 1.9 + go * 0.6, tz: -4, fov: wide ? 42 : 24 }, step, 3, still, t);
  }

  private valley(run: FerryRun, t: number, q: number, step: number, still: boolean): void {
    const { pelican: ship, camera, lamp } = this, fly = run.phase === 'fly', hover = run.phase === 'hover', land = run.phase === 'land', s = still ? 1 : t, off = run.toSpot;
    const h = run.height(), tilt = run.tilt, facing = Math.atan(run.bends.reduce((sum, [w, k, p]) => sum + w * k * Math.cos(k * run.far + p), 0));
    this.lag += (tilt - this.lag) * Math.min(1, step * 5); this.way.makeRotationX(tilt).setPosition(0, h, 0); this.seenBy.makeRotationX(this.lag * 0.85).setPosition(0, h, 0);
    // The world turns around the Pelican, and the sun with it.
    north.value.set(Math.cos(facing), Math.sin(facing)); sunward.value.copy(this.sun).applyAxisAngle(UP, facing); lamp.color.setHex(0xffd9a8); lamp.intensity = 3.2; lamp.position.copy(sunward.value).multiplyScalar(30); lamp.target.position.set(0, 0, 0); lamp.shadow.intensity = 0; lamp.shadow.autoUpdate = false; this.soft.intensity = 3.4;
    this.far = run.far + run.seed % 5000; this.slid.value = this.far; this.flows.value = t;
    run.bends.forEach(([w, k, p], i) => { const a = (k * run.far + p) % (Math.PI * 2); this.wave[i].value.set(w, k, a, Math.cos(a)); });
    if (land && this.land0.x === 1e9) this.land0 = { x: run.x, y: run.y }; if (!land) this.land0.x = 1e9;

    // The Pelican.
    const open = hover ? smooth(0, 0.5, q) : fly && run.leg ? 1 - smooth(0.1, 0.8, q) : 0, down = land ? 1 - (1 - Math.min(1, q / 1.05)) ** 2.2 : 0, ease = Math.min(1, step * 8), hurt = t > run.hitAt ? 0.5 * Math.exp(-(t - run.hitAt) * 3.5) : 0, kick = t > run.kickAt ? Math.exp(-(t - run.kickAt) * 3) : 0, brake = fly && run.arriving ? Math.sin(Math.min(1, (q - run.long + ARRIVES) / ARRIVES) * Math.PI) : 0;
    this.turn += ((fly ? run.turning * Math.min(1, run.speed / FAST) : 0) - this.turn) * Math.min(1, step * 5); this.roll += (-run.vx * (fly ? 0.026 : 0.02) - this.turn * 0.42 - this.roll) * ease; this.pitch += ((fly ? run.vy * 0.016 : 0) + brake * 0.3 - (fly && run.leg && q < 1.2 ? Math.sin((q / 1.2) * Math.PI) * 0.18 : 0) - this.pitch) * ease;
    const x = land ? this.land0.x * (1 - down) : run.x, y = land ? FEET + PAD.high + (this.land0.y - FEET - PAD.high) * (1 - down) - Math.exp(-Math.max(0, q - 1) * 5) * Math.sin(Math.min(1, Math.max(0, q - 1) * 3) * Math.PI) * 0.35 : run.y + 0.12 * Math.sin(s * 2.3);
    ship.group.position.set(x, y, 0); const off2 = land ? Math.max(0, q - HOME - 1.1) : 0; ship.group.position.y += off2 * off2 * 3.2; ship.group.position.z -= off2 ** 3 * 2.2; ship.group.rotation.set(land ? 0.1 * (1 - down) - 0.1 * smooth(0.3, 1.4, off2) : this.pitch + hurt * 0.16 * Math.sin(t * 25), -run.vx * (fly ? 0.012 : 0.004), land ? 0 : this.roll + hurt * 0.3 * Math.sin(t * 21) + kick * 0.16 * Math.sin(t * 17));
    if (fly && t > run.hitAt) { const k = t - run.hitAt; ship.group.position.z += 7 * (Math.exp(-2.8 * k) - Math.exp(-9 * k)); }
    if (fly) { const back = Math.exp(-Math.max(0, t - run.firedAt) * 8); ship.group.position.z += 0.9 * back; ship.group.rotation.x += 0.07 * back; }
    ship.group.position.applyMatrix4(this.way); ship.group.quaternion.premultiply(this.tipped.setFromRotationMatrix(this.way));
    const hang = land ? 1 : hover ? 1 : run.arriving ? smooth(0, 0.7, (q - run.long + ARRIVES) / ARRIVES) : run.leg ? 1 - smooth(0.2, 1.4, q) : 0; this.jets.value = hang * (land ? 1 - smooth(1, 1.8, q) + smooth(-0.4, 0.3, off2) : 1) * (0.85 + 0.15 * Math.sin(t * 43)); ship.pose(0.05 + 0.95 * hang, run.vx * 0.012, land ? 1.1 - 0.95 * smooth(1, 2.2, q) + 1.4 * smooth(-0.5, 0.4, q - HOME - 1.1) : 0.95 + brake * 0.6 + (fly && q < 1 && run.leg ? 0.9 : 0)); ship.lamps.value = t % 1.1 < 0.12 ? 1 : 0.12; this.gear(land ? 1 - smooth(0.35, 1.4, off2) : hover ? 1 : run.arriving ? smooth(0.25, 1.5, q - run.long + ARRIVES) : run.leg ? 1 - smooth(0.35, 1.5, q) : 0);
    // At the end the ramp has its own opinion on who may come along.
    const wide = land ? (smooth(RAMP, RAMP + 0.6, q) * (1 - smooth(SLAM, SLAM + 0.35, q)) + smooth(AGAIN, AGAIN + 0.5, q)) * (1 - smooth(HOME + 0.1, HOME + 0.95, q)) : open; this.opens(wide, land ? RAMP_TURN * wide : 0.3 * wide);
    const high = Math.max(0, y + h - (land ? PAD.high : 0.3)); const { x: sx, y: sy, z: sz } = sunward.value; this.shadow.position.set(x - (sx / sy) * high * 0.6, land ? PAD.high + 0.13 : 0.34, -(sz / sy) * high * 0.6); (this.shadow.material as T.MeshBasicMaterial).opacity = 0.6 * smooth(26, 3, high); this.shadow.rotation.y = ship.group.rotation.y;

    this.gunfire(run, t, step); this.guns(run, t, step, x, y); this.goals(run, t, q, x, y, off); this.jumpers(run, t, step, x, y); this.squad(run, q, t, s);
    // Smoke from whatever has been hit.
    // The shields: a blue shell around it for a moment, brightest where it was hit, and it drops back.
    const since = t - run.hitAt, glow = fly && since < 1 ? Math.min(1, since * 30) * (1 - since) ** 1.6 : 0; this.shield.visible = glow > 0; this.shieldGlow.value = glow; this.shield.position.copy(ship.group.position); this.shield.quaternion.copy(ship.group.quaternion);
    if (run.dents > this.dents) { this.dents = run.dents; this.shake = Math.max(this.shake, 0.45); const o = this.inWorld(x, y, 0); this.smash(o.x, o.y); }
    if (run.kickAt > this.kicked) { this.kicked = run.kickAt; this.shake = 0.5; const side = -Math.sign(run.vx) || 1; this.burst(x + side * 9, y - 2, -5, 0.8); }
    // Up there it is wisps of cloud that go by, and on the way down a lot of them.
    if (fly && h > 25 && step > 0 && Math.floor(t * 26) !== Math.floor((t - step) * 26)) { const n = Math.floor(t * 26), o = this.inWorld((chance(n) - 0.5) * 60, (chance(n + 3) - 0.35) * 40 + y, -110); this.clouds.add(o.x, o.y, o.z, [0, 0, 0], 10 + 12 * chance(n + 5), 2.4, [0.75, 0.78, 0.84, 0.1], 1.5, 1.2); }
    if (hover || (land && (q < 2 || q > HOME + 0.6))) { const much = land && q < 3 ? 1 - smooth(1, 2, q) : 1; if (Math.floor(t * 20) !== Math.floor((t - step) * 20)) { const a = chance(Math.floor(t * 20)) * 6.28, far = 5 + 3 * chance(t); this.clouds.add(x + Math.cos(a) * far, 0.7, 1 + Math.sin(a) * far, [Math.cos(a) * 9, 1.2, Math.sin(a) * 9], 2.6, 1.2, [...this.dusty(), 0.32 * much] as [number, number, number, number], 1, 1.5); } }
    if (land && q > 1 && !this.downAt) { this.downAt = true; this.shake = 0.6; for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.28; this.clouds.add(Math.cos(a) * 3, PAD.high + 0.5, Math.sin(a) * 4, [Math.cos(a) * 14, 1, Math.sin(a) * 14], 3, 1.5, [...this.dusty(), 0.5] as [number, number, number, number]); } }
    if (land && q > SLAM + 0.3 && !this.slammed) { this.slammed = true; this.shake = 0.25; }

    // What the wind and the guns throw up on the way: it goes by as fast as the land does.
    if (fly && h < 40 && Math.floor(t * 16) !== Math.floor((t - step) * 16)) { const n = Math.floor(t * 16), side = (chance(n) - 0.5) * 2; this.clouds.add(side * 24, 0.6 + chance(n + 9) * 2, -70, [0, 0.6, 0], 2.4 + 2 * chance(n + 5), 1.5, [...this.dusty(), 0.34] as [number, number, number, number], 1, 1); }
    if (fly && t > this.nextDirt) { this.nextDirt = t + 0.55 + this.rng.next() * 0.9; const z = -95 - this.rng.next() * 50, side = (this.rng.next() < 0.5 ? -1 : 1) * (13 + this.rng.next() * 16) + run.aside(-z); this.clouds.add(side, 3, z, [0, 0, 0], 8, 0.2, [8, 4.6, 1.8, 1], 1, 1); for (let i = 0; i < 6; i++) this.clouds.add(side + (this.rng.next() - 0.5) * 3, 1.5 + i * 1.3, z, [(this.rng.next() - 0.5) * 7, 5 + i * 2.6, 0], 3 + i * 0.35, 1.9, i < 2 ? [0.05, 0.045, 0.045, 0.9] : [...this.dusty().map((c) => c * 0.55), 0.85] as [number, number, number, number], 1, 1); }

    // The camera: behind it in flight, close under the tail while they jump, and beside the ramp at the end.
    const near = fly ? (run.arriving ? smooth(0.25, 1, (q - run.long + ARRIVES) / ARRIVES) : run.leg ? 1 - smooth(0.1, 1.3, q) : 0) : 1, tallView = camera.aspect < 0.8, last = run.leg === STOPS, { lean, ...eye } = run.view;
    const chase: Eye = { ...eye, fov: 46 }, over: Eye = { x: x * 0.45 + 2.6, y: 17, z: 26.5, tx: x * 0.45, ty: tallView ? 0.6 : 3.4, tz: 3, fov: tallView ? 36 : 34 }, end: Eye = { x: 7.6, y: 5.3, z: 22.5, tx: 0, ty: (tallView ? 2.3 : 3.1) + off2 * off2 * 2.7, tz: 5 - off2 ** 3 * 1.6, fov: tallView ? 23 : 30 };
    const goal = last ? end : over, want = {} as Eye; for (const a of Object.keys(chase) as (keyof Eye)[]) want[a] = chase[a] + (goal[a] - chase[a]) * (last && fly ? near * 0.4 : near);
    this.shake = Math.max(this.shake, fly ? 0.05 * Math.min(1, run.speed / FAST) : 0); this.tip = fly ? lean : this.roll * 0.22; this.aimAt(want, step, !near ? 60 : fly && !run.arriving ? 11 : 3.4, still, t); this.sights(run, t, step);
    const over2 = camera.position.y - DECK; this.deck.visible = over2 > 0; this.mist = fly ? 1 - smooth(6, 26, Math.abs(over2)) : 0;
  }
  private mist = 0;

  /** From where the rules have it to the world. */
  private inWorld(x: number, y: number, z: number): T.Vector3 { return new T.Vector3(x, y, z).applyMatrix4(this.way); }
  private dusty(): [number, number, number] { const { soil, tint } = this.look; return [0.62 * soil.value.x * tint.value.x * 0.9, 0.53 * soil.value.y * tint.value.y * 0.9, 0.43 * soil.value.z * tint.value.z * 0.95]; }

  /** The shields take a hit. */
  private smash(x: number, y: number): void {
    const { rng } = this;
    for (let i = 0; i < 9; i++) this.clouds.add(x + (rng.next() - 0.5) * 5, y + (rng.next() - 0.4) * 5, -1 + rng.next() * 3, [(rng.next() - 0.5) * 16, 4 + rng.next() * 8, 8], 3 + rng.next() * 3, 0.9, [0.07, 0.065, 0.06, 0.85], 0.25);
    this.burst(x + (rng.next() - 0.5) * 5, y + 1, 0, 1);
    for (let i = 0; i < 16; i++) this.drops.add({ x, y, z: 1, vx: (rng.next() - 0.5) * 30, vy: (rng.next() - 0.2) * 20, vz: 20 * rng.next(), life: 0.5 + rng.next() * 0.4, size: 1 });
  }
  /** A shell going off: white, then orange, then a dark ball that stays behind. */
  private burst(x: number, y: number, z: number, k: number): void {
    const { rng } = this; this.clouds.add(x, y, z, [0, 0, 0], 7 * k, 0.16, [9, 6, 3, 1], 0.5, 1); this.clouds.add(x, y, z, [0, 0, 0], 4.4 * k, 0.34, [5, 1.7, 0.35, 1], 0.7);
    for (let i = 0; i < 5; i++) this.clouds.add(x + (rng.next() - 0.5) * 3 * k, y + (rng.next() - 0.5) * 3 * k, z, [(rng.next() - 0.5) * 9, (rng.next() - 0.3) * 7, 0], (2.4 + rng.next() * 2) * k, 1.5, [0.05, 0.045, 0.045, 0.9], 0.9);
    for (let i = 0; i < 8; i++) this.drops.add({ x, y, z, vx: (rng.next() - 0.5) * 44 * k, vy: (rng.next() - 0.5) * 44 * k, vz: run2(rng) * 20 + 24, life: 0.35 + rng.next() * 0.3, size: k });
  }

  private guns(run: FerryRun, t: number, step: number, x: number, y: number): void {
    const { rng } = this;
    const ship = this.pelican.group.position, d = new T.Vector3();
    for (const m of this.masts) if (m.of && !run.foes.includes(m.of)) m.of = null;
    for (const f of run.foes) if (f.base && !this.masts.some((m) => m.of === f)) { const m = this.masts.find((m) => !m.of); if (m) { m.of = f; m.shotAt = -9; } }
    for (const [i, m] of this.masts.entries()) {
      const b = m.of; this.bare[i].value.set(b ? b.x : 0, b ? -(b.at - t) * FAST : 9999, 11); m.o.visible = !!b && b.at > t - 0.8; if (!b) continue;
      const z = -(b.at - t) * FAST, dead = b.downAt <= t; this.lean(m.o, b.x, 0.2, z); m.head.visible = !dead; m.o.updateMatrixWorld(true);
      if (dead) { // the turret is gone, and it burns
        const top = m.o.localToWorld(new T.Vector3(0, 8, 0));
        if (!this.seen.has(b)) { this.seen.add(b); this.burst(top.x, top.y + 2, top.z, 2.6); this.shake = Math.max(this.shake, 0.3); for (let i = 0; i < 12; i++) this.bits.add({ x: top.x, y: top.y, z: top.z, vx: (chance(i) - 0.5) * 34, vy: 8 + chance(i + 4) * 24, vz: FAST * 0.7 + chance(i + 7) * 16, life: 1.5, size: 0.4 + chance(i + 2) * 0.9, spin: 9 }); }
        if (step > 0 && Math.floor(t * 14) !== Math.floor((t - step) * 14)) { const n = Math.floor(t * 14); this.clouds.add(top.x + (chance(n) - 0.5) * 3, top.y, top.z, [1, 9, run.speed], 3 + 2 * chance(n + 3), 0.9, [0.06, 0.055, 0.05, 0.85], 1.2); this.clouds.add(top.x, top.y - 0.5, top.z, [0, 5, run.speed], 2.6, 0.3, [6, 2, 0.4, 1], 0.5); }
        continue;
      }
      // They turn after the Pelican, and the barrels jump back with every shot.
      d.copy(ship); m.o.worldToLocal(d); d.y -= 10.5; m.head.rotation.y = Math.atan2(d.x, d.z); m.barrels.rotation.x = -Math.max(0.12, Math.min(1.25, Math.atan2(d.y, Math.hypot(d.x, d.z)))); const back = 0.9 * Math.exp(-Math.max(0, t - m.shotAt) * 9); m.barrels.position.set(0, 2.2, -back);
    }
    this.aims.forEach((a, i) => { const f = run.flak.filter((q) => q.at > t)[i]; a.mesh.visible = !!f; if (!f) return; const k = Math.max(0, Math.min(1, (t - f.from) / (f.at - f.from))); a.mesh.position.copy(this.inWorld(f.x, f.y, -2)); a.mesh.quaternion.copy(this.camera.quaternion); a.mesh.scale.setScalar(2 * (RING.from + 0.3)); a.k.value = k; a.much.value = 0.85 * smooth(0, 0.12, k); });
    for (const f of run.flak) {
      if (!this.seen.has(f)) { this.seen.add(f); const mast = this.masts.find((m) => m.of === f.by), craft = this.foes.find((o) => o.of === f.by)?.mesh, time = f.at - t, then = new T.Matrix4().makeRotationX(run.tilt).setPosition(0, run.height(run.q + time), 0), to = new T.Vector3(f.x, f.y, -2).applyMatrix4(then), from = mast ? mast.barrels.localToWorld(new T.Vector3(0, 0, 9)) : craft ? craft.localToWorld(new T.Vector3(0, -1.2, 4.6)) : this.inWorld(f.x, f.y + 20, -120); if (mast) mast.shotAt = t; for (let i = 0; i < 5; i++) this.tracers.add({ x: from.x + (i % 2) * 0.8 - 0.4, y: from.y + (i % 3) * 0.4, z: from.z, vx: (to.x - from.x) / time, vy: (to.y - from.y) / time, vz: (to.z - from.z) / time, age: -i * 0.045, life: time, size: 1.7 }); this.clouds.add(from.x, from.y, from.z, [0, 0, 0], 11, 0.16, [9, 1.7, 0.7, 1]); }
      if (f.at <= t && !this.seen.has(`${f.at}` as unknown as object)) { this.seen.add(`${f.at}` as unknown as object); const o = this.inWorld(f.x, f.y, -2); this.burst(o.x, o.y, o.z, 0.8); this.shake = Math.max(this.shake, 0.2); }
    }
    // Everybody else with a gun, who can't aim.
    const busy = run.phase === 'fly' ? (run.flavors[run.leg] === 'flak' ? 1 : 0.4) : 0.3; if (run.phase === 'land' || step === 0 || (run.phase === 'fly' && run.q < run.dives)) return; // on the way up, and up there, it is quiet
    if (t > this.nextShot) { this.nextShot = t + 0.5 / busy * (0.5 + rng.next()); const m = { x: (rng.next() < 0.5 ? -1 : 1) * (40 + rng.next() * 30), z: -90 - rng.next() * 220 }; if (m.z > -60 || m.z < -330) return; const z = m.z, tx = (rng.next() - 0.5) * 70, ty = ship.y + 26 + rng.next() * 40, v = 170; const d = Math.hypot(tx - m.x, ty - 12, z * 0.5); for (let i = 0; i < 5; i++) this.tracers.add({ x: m.x, y: 12, z, vx: ((tx - m.x) / d) * v, vy: ((ty - 12) / d) * v, vz: ((z * 0.5) / d) * v + run.speed * 0.6 + 60, age: -i * 0.07, life: 1.3, size: 0.9 }); }
    if (t > this.nextBoom) { this.nextBoom = t + 0.8 / busy * (0.5 + rng.next()); const side = rng.next() < 0.5 ? -1 : 1; this.burst(side * (26 + rng.next() * 30) + x * 0.3, Math.max(20, ship.y) + rng.next() * 26, -60 - rng.next() * 130, 1.5 + rng.next()); }
  }

  private goals(run: FerryRun, t: number, q: number, x: number, y: number, off: number): void {
    const hover = run.phase === 'hover', land = run.phase === 'land', left = run.phase === 'fly' && run.leg > 0 && q < 1.6, stop = left ? run.leg - 1 : run.leg, at = left ? run.far - (this.stopAt[stop] ?? run.far) : -off, last = stop === STOPS; if (hover) this.stopAt[run.leg] = run.far;
    this.spot.visible = off < 900 || left || hover || land; const z = (last ? 0 : TAIL + 0.6) + at; this.lean(this.spot, 0, 0, z); this.bare[4].value.set(0, z + (last ? PAD.z : -4), 21); this.camps.forEach((c, i) => { c.visible = !last && i === (stop + run.seed) % 2; }); this.pad.visible = last; this.marks.position.y = last ? PAD.high - 0.2 : 0.35;
    const on = run.onSpot, pulse = 0.85 + 0.15 * Math.sin(t * 6), { ink, size, full } = this.ring; full.value += ((hover && on ? 1 : 0) - full.value) * 0.2; size.value = last ? 6 : run.rules.spot + 0.6;
    if (last) { ink.value.set(0.2, 0.7, 2.2).multiplyScalar(land ? 1 - smooth(0.6, 1.4, q) : pulse); this.beamInk.value.set(0.25, 0.8, 2.2).multiplyScalar(land ? 1 - smooth(0.5, 1.2, q) : 1); }
    else { if (hover && !on) ink.value.set(2.6, 1.1, 0.1).multiplyScalar(pulse); else ink.value.set(0.35, 2.4, 0.45).multiplyScalar(pulse); this.beamInk.value.set(0.35, 2.1, 0.5).multiplyScalar(left ? 0 : hover ? 1 - smooth(0, 0.4, q) : smooth(50, 150, off)); }
    this.beam.lookAt(this.camera.position.x, this.beam.getWorldPosition(new T.Vector3()).y, this.camera.position.z);
    this.plumb.visible = hover; if (hover) { this.plumb.position.set(x, 0.3, TAIL + 0.6); this.plumb.scale.y = Math.max(0.1, y - 1.6); this.plumbInk.value.copy(ink.value).multiplyScalar(0.55); }
  }

  /** Out of the door, down, and off to their friends. */
  private jumpers(run: FerryRun, t: number, step: number, x: number, y: number): void {
    const out = run.jumps.slice(-TROOPERS); this.troopers.forEach((p) => (p.body.visible = false));
    out.forEach((j: Jump) => {
      const p = this.troopers[j.who], since = t - j.at, b = p.body; if (since < 0) return;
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
  private lifts(p: Person, up = 0, low = 0): void { for (const i of [0, 1]) p.touch(i, p.body.localToWorld(new T.Vector3((i ? 1 : -1) * 0.17, 2.04 + up - 0.92 * low, -0.1 - 0.28 * low)), 1); }

  /** Four heroes, and a box that somebody up there really wants. */
  private squad(run: FerryRun, q: number, t: number, s: number): void {
    const { pelican: ship, crate } = this, land = run.phase === 'land', off = run.toSpot, here = land || (run.leg === STOPS && off < 260); crate.visible = here && q < SAMPLES + (land ? 0 : 99); this.relic.visible = here; ship.group.updateWorldMatrix(true, false);
    const up = PAD.high, foot = (dx: number) => new T.Vector3(dx, up + 0.02, HINGE[2] + 4.3), door = new T.Vector3(0, up + FEET + HINGE[1] + 0.1, DOOR), z0 = -off, d = land ? q : -1;
    this.roles.forEach((who, i) => {
      const p = this.divers[who], b = p.body, wait = new T.Vector3([3.9, 2.2, 5, 5.9][i], up + 0.02, [11.4, 12.6, 13.6, 10.6][i]), near = new T.Vector3([0.7, -0.75, 1.7, 2.5][i], up + 0.02, [8.9, 9.5, 10.2, 9.2][i]); b.visible = here; if (!here) return;
      const go = (a: T.Vector3, c: T.Vector3, k: number, phase: number) => { b.position.copy(a).lerp(c, k); b.rotation.set(0, Math.atan2(a.x - c.x, a.z - c.z), 0); if (k > 0 && k < 1) p.sprint(phase * 14 + i); else p.stand(); };
      if (d < 0.9) { b.position.copy(wait).setZ(wait.z + z0); b.rotation.set(0, 0.6, 0); if (i < 2) { p.stand(); b.updateMatrixWorld(true); this.lifts(p, 0.05 * Math.sin(s * 7 + i)); } else p.watch(s + i, 0, i === 2 ? 1 : 0); return; }
      const come = smooth(0.9 + i * 0.12, 1.9 + i * 0.12, d); if (d < 2) { go(wait, near, come, d); if (i < 2) { b.updateMatrixWorld(true); this.lifts(p); } return; }
      if (i === 0 && d < SLAM) { // the box goes in first
        const put = d - 2; go(near, foot(0.3), Math.min(1, put / 0.35), d); if (put > 0.35) p.touch(1, new T.Vector3(0.2, up + 1.2, HINGE[2] + 3.6), 1); else { b.updateMatrixWorld(true); this.lifts(p); } return;
      }
      const at = i === 0 ? foot(0.3) : near, home = AGAIN + 0.35 + i * 0.22;
      if (d < home) { b.position.copy(at); b.rotation.set(0, Math.atan2(at.x, at.z - 5), 0); const slam = d - SLAM - 0.2; if (i === 1) { p.stand(); b.updateMatrixWorld(true); this.lifts(p, slam > 0 ? 0.07 * Math.sin(t * 15) : 0); } else if (slam > 0 && slam < 1.2) p.panic(t * 9 + i * 1.7); else p.stand(); return; }
      const k = Math.min(1, (d - home) / 0.75), f = foot(i % 2 ? -0.3 : 0.3); if (k < 0.45) go(at, f, k / 0.45, d); else go(f, door, (k - 0.45) / 0.55, d); b.visible = k < 1; if (i === 1) { b.updateMatrixWorld(true); this.lifts(p, 0, smooth(0.35, 0.6, k)); this.relic.visible = k < 0.97; } // the roof is low in there
    });
    if (this.relic.visible) { const p = this.divers[this.roles[1]]; this.relic.position.copy(p.hand(0).add(p.hand(1)).multiplyScalar(0.5)); this.relic.position.y -= 0.06; this.relic.rotation.set(0, p.body.rotation.y + 0.35, 0.1 * Math.sin(s * 3)); }
    if (crate.visible) { const p = this.divers[this.roles[0]], one = p.body, put = d - 2.35, hand = p.hand(1).add(p.hand(0)).multiplyScalar(0.5); if (put < 0) crate.position.copy(hand); else crate.position.copy(new T.Vector3(0.1, up + 0.6, HINGE[2] + 3.6)).lerp(door, Math.min(1, put / (SAMPLES + 0.5 - 2.35))); crate.rotation.y = one.rotation.y; crate.visible = d < SAMPLES + 0.45; }
  }
}
const run2 = (r: Rng) => r.next() - 0.5;
