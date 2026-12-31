import * as T from 'three/webgpu';
import { Fn, attribute, color, float, mix, positionGeometry, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from '../game/parts';
import { BLOWS, CASE, DAZED, LAYS, LID, NEXT, REAR, SHUTS, type SpearRun } from '../game/spear';
import { reflections } from './contact';
import { Charger, type Stance } from './charger';
import { Face, Person } from './crew';
import { assemble, block, finish, kit, patches, plate, stencil, turned } from './gear';
import { smooth } from './planet';

const FOV = 25, PITCH = 0.2; // radians the camera looks down
const FRAME = { w: 4.2, low: -1.02, high: 4.95 };
const DEEP = 0.5; // the rules' picture is this far to the front
const V3 = T.Vector3;
/** Where a spear goes into him, in his own meters, and where his front feet are: he turns around those. */
const ENTRY = { x: -1.84, y: 1.44 }, FRONT = 1.23, LONG = FRONT - ENTRY.x;
const YAW = 1.32, INTO = 0.36, LOOKS = 0.1; // which way he stands, and how far to the front the entry is
const FLOOR = 0.6, EDGE = -0.12, BARS = -0.3, BACK = -4.3; // his floor, its edge, the bars and the wall behind him
const GAP = [-0.98, 1.98] as const, LIFTED = 4.12; // the opening in the bars, and how high its gate hangs
const SPEAR = 1.4; // meters from end to end
const TRAY = { w: 3.0, h: 1.26, y: 0.62, z: 3.02, lean: 0.62 }; // the case, and how far it leans back
const ROW = 0.128, SLOT = 0.735;
const DRUM = { x: -1.72, z: 0.55 };
const WISPS = 200;
const LANDS = 0.1, FLIES = 0.62, CATCHES = DAZED - 0.12; // seconds after a kick: the foot arrives, he is down again, and the spear is back in his hands
const ARMS = 0.57; // how far a hand gets from its shoulder

const bare = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
const lathe = (steps: [number, number][], sides = 32) => bare(new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides));
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
/** A round bar from one place to another. */
const bar = (a: number[], b: number[], r: number, sides = 10) => {
  const from = new V3(...a), way = new V3(...b).sub(from), g = bare(new T.CylinderGeometry(r, r, way.length(), sides));
  return g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V3(0, 1, 0), way.clone().normalize())).translate(from.x + way.x / 2, from.y + way.y / 2, from.z + way.z / 2);
};
const PEEKS = new V3(-0.1, 1.2, 0.05), BACK_TO_US = new V3(0.12, 0, -1), FACE = new V3(0, 0, 1), AHEAD = new V3(1, 0, 0), UP = new V3(0, 1, 0), HIT = new V3(0.15, 1.25, -0.25), DUST = new V3(-0.35, 0.75, 0.2);

/** One spear, lying along x with its tip at zero. Each corner knows its color, how rough and how metal it is, and whether it is the glass. */
function spearShape(): T.BufferGeometry {
  const list: [T.BufferGeometry, number, number, number, number][] = [], put = (g: T.BufferGeometry, hex: number, rough: number, metal: number, glass = 0) => list.push([g, hex, rough, metal, glass]);
  const tube = (steps: [number, number][], sides = 14) => turned(steps, 0, 0, sides);
  put(tube([[-1.36, 0], [-1.36, 0.017], [-0.3, 0.017], [-0.12, 0.013], [-0.1, 0]]), 0xb4babb, 0.3, 0.9);
  put(tube([[-SPEAR, 0], [-SPEAR, 0.022], [-1.385, 0.03], [-1.35, 0.03], [-1.34, 0.02], [-1.325, 0.02], [-1.315, 0.028], [-1.29, 0.028], [-1.28, 0.017]]), 0x16181a, 0.6, 0.3);
  const coil: [number, number][] = []; for (let i = 0; i <= 26; i++) coil.push([-0.98 + i * 0.012, i % 2 ? 0.028 : 0.021]);
  put(tube([[-0.99, 0.017], ...coil, [-0.655, 0.017]]), 0x2b3032, 0.5, 0.6);
  put(tube([[-0.63, 0.017], [-0.63, 0.037], [-0.605, 0.037], [-0.6, 0.03]]), 0x3a4042, 0.4, 0.7); put(tube([[-0.32, 0.03], [-0.315, 0.037], [-0.29, 0.037], [-0.285, 0.017]]), 0x3a4042, 0.4, 0.7);
  put(tube([[-0.605, 0.031], [-0.6, 0.0335], [-0.32, 0.0335], [-0.315, 0.031]], 18), 0x0c1110, 0.12, 0, 1);
  for (let i = 0; i < 4; i++) put(tube([[-0.285 + i * 0.026, 0.017], [-0.285 + i * 0.026, 0.026], [-0.259 + i * 0.026, 0.026], [-0.259 + i * 0.026, 0.017]]), i % 2 ? 0xbcc522 : 0x15171a, 0.5, 0.15);
  // Three barbs around the point, each an open frame.
  const barb = plate([{ x: 0, y: 0.002 }, { x: -0.185, y: 0.064 }, { x: -0.208, y: 0.062 }, { x: -0.18, y: 0.004 }], 0.009, 0, 0.002, [[{ x: -0.055, y: 0.0095 }, { x: -0.165, y: 0.012 }, { x: -0.178, y: 0.047 }]]);
  for (let i = 0; i < 3; i++) put(barb.clone().rotateX(Math.PI / 2 + (i / 3) * Math.PI * 2), 0x5d6467, 0.32, 0.85);
  const c = new T.Color();
  return mergeGeometries(list.map(([from, hex, rough, metal, glass]) => {
    const g = new T.BufferGeometry(), n = from.attributes.position.count, tint = new Float32Array(n * 3), feel = new Float32Array(n * 3); c.set(hex);
    for (let i = 0; i < n; i++) { tint.set([c.r, c.g, c.b], i * 3); feel.set([rough, metal, glass], i * 3); }
    g.setAttribute('position', from.attributes.position); g.setAttribute('normal', from.attributes.normal); g.setAttribute('tint', new T.BufferAttribute(tint, 3)); g.setAttribute('feel', new T.BufferAttribute(feel, 3));
    return g;
  }))!;
}

interface Wisp { born: number; life: number; at: T.Vector3; v: T.Vector3; small: number; wide: number; dice: number; thick: number }
interface Hold { tip: T.Vector3; d: T.Vector3 }

/** Where the Speargun's spears get their gas: Stinky, from behind, a case with twelve slots, and somebody who has to do it. */
export class SpearRoom {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 6, 70);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 6, 70);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 104 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private charger = new Charger();
  private yard = new T.Group();
  private case = new T.Group();
  private lid = new T.Group();
  private spears: T.InstancedMesh;
  private gasIn: T.InstancedBufferAttribute;
  private poker = new Person(1);
  private mate = new Person(3);
  private face = new Face(0x8a3b16, false, 3);
  private wisps: Wisp[] = [];
  private gas: T.InstancedMesh;
  private gasData: T.InstancedBufferAttribute;
  private owed = 0;
  private age = uniform(0);
  private alarm = uniform(0);
  private beacons: T.PointLight[] = [];
  private sick = new T.PointLight(0xb6d422, 0, 6, 1.4);
  private sun = new T.DirectionalLight(0xffeed2, 2.7);
  private run: SpearRun | null = null;
  private at = new V3(); private walked = 0; private hands = [new V3(), new V3()]; private yaw = 0; private pace = 0; private was = new V3(); private grip = [1.26, 0.72];
  private fell: Hold = { tip: new V3(), d: new V3(1, 0, 0) }; private fellFor = -9;
  private tilt = new T.Quaternion(); private lean = new V3();
  private jolt = 0; private painted = false; private seed = 1;
  private poses = new Map<T.Object3D, T.Quaternion>(); private places = new Map<T.Object3D, T.Vector3>();
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];

  private neck = this.charger.head.position.clone();

  constructor() {
    const { scene, sun } = this;
    scene.background = new T.Color(0x0a0d0e);
    scene.fog = new T.Fog(0x0e1312, 19, 40);
    scene.environment = reflections(); scene.environmentIntensity = 0.8;
    scene.add(new T.HemisphereLight(0xc6d4cf, 0x3a3420, 0.6));
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 4.2, bottom: -4.2, near: 2, far: 26 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.5;
    sun.position.set(-4.6, 10.5, 9.5); sun.target.position.set(0.1, 1.5, 0.4);
    const back = new T.DirectionalLight(0xc6d8d4, 1.3); back.position.set(3.5, 7, -5);
    const lamp = new T.PointLight(0xffd9a0, 12, 8, 1.5); lamp.position.set(-0.6, 3.6, 2.6);
    scene.add(sun, sun.target, back, lamp, this.sick);
    for (const s of [0, 1]) { const l = new T.PointLight(0xff3018, 0, 6, 1.4); l.position.set(GAP[s], 3.6, 0.5); this.beacons.push(l); scene.add(l); }

    this.buildRoom(); this.buildCage(); this.buildCase(); this.buildCrew();
    this.yard.add(this.charger.root); scene.add(this.yard);

    // The spears: twelve of them, wherever they are.
    const shape = spearShape(), look = new T.MeshStandardNodeMaterial(), tint = attribute<'vec3'>('tint', 'vec3'), feel = attribute<'vec3'>('feel', 'vec3'), full = attribute<'float'>('full', 'float'), p = positionGeometry;
    this.gasIn = new T.InstancedBufferAttribute(new Float32Array(CASE), 1); shape.setAttribute('full', this.gasIn);
    const along = p.x.negate().sub(0.318).div(0.285), level = full.mul(1.08).sub(0.04), inside = smoothstep(0.03, -0.03, along.sub(level)).mul(feel.z), curl = patches(vec2(p.x.mul(3.2).add(this.age.mul(0.4)), p.y.add(p.z).mul(4).add(this.age.mul(0.23))));
    look.colorNode = mix(tint, vec3(0.35, 0.42, 0.03), inside); look.roughnessNode = feel.x; look.metalnessNode = feel.y;
    const near = smoothstep(-0.34, -0.05, p.x).mul(full.pow(2)); // a full one glows up to its point
    look.emissiveNode = vec3(1.05, 1.3, 0.09).mul(inside).mul(curl.mul(0.7).add(0.5)).add(vec3(0.3, 0.37, 0.02).mul(near));
    this.spears = new T.InstancedMesh(shape, look, CASE); this.spears.castShadow = this.spears.receiveShadow = true; this.spears.frustumCulled = false; scene.add(this.spears);

    const plane = new T.PlaneGeometry(2, 2), gas = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    this.gasData = new T.InstancedBufferAttribute(new Float32Array(WISPS * 4), 4); plane.setAttribute('wisp', this.gasData);
    const wisp = attribute<'vec4'>('wisp', 'vec4'), at = positionGeometry.xy, from = vec2(wisp.y.mul(7.13), wisp.y.mul(3.71));
    const big = patches(at.mul(0.24).add(from).add(vec2(0, wisp.w.mul(-0.12)))), mid = patches(at.mul(0.62).add(from.mul(1.7)).add(vec2(wisp.w.mul(0.16), wisp.w.mul(-0.2)))), lump = big.mul(0.6).add(mid.mul(0.4));
    gas.colorNode = mix(vec3(0.1, 0.125, 0.012), vec3(0.62, 0.68, 0.1), at.y.mul(0.32).sub(at.x.mul(0.12)).add(lump.mul(0.75)).add(0.12).clamp(0, 1)).mul(wisp.z);
    gas.opacityNode = smoothstep(1, 0.25, at.length().add(lump.oneMinus().mul(0.62))).mul(wisp.x).clamp(0, 1);
    this.gas = new T.InstancedMesh(plane, gas, WISPS); this.gas.frustumCulled = false; this.gas.count = 0; this.gas.renderOrder = 9; scene.add(this.gas);
  }

  private add(g: T.BufferGeometry, m: T.Material, to: T.Object3D, shade = true): T.Mesh { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = shade; to.add(o); return o; }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const).map(([c, a, share, slide]) => {
      const tall = FRAME.high - FRAME.low, far = Math.max(tall / 2 / (half * share), FRAME.w / 2 / (half * a)), seen = 2 * half * far, spare = Math.max(0, seen * share - tall);
      c.aspect = a; c.updateProjectionMatrix();
      return { c, y: (FRAME.high + FRAME.low) / 2 + spare * 0.15 - slide * seen, far };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void {
    for (const { c, y, far } of this.aims) { c.position.set(dx, y + Math.sin(PITCH) * far + dy, Math.cos(PITCH) * far + DEEP); c.lookAt(dx * 0.4, y, DEEP); c.updateMatrixWorld(); }
  }
  /** How many meters a page pixel is, where the spear is. */
  get meters(): number { return (2 * Math.tan((FOV * Math.PI) / 360) * this.aims[0].far) / this.size.h; }
  /** A place on the page, in the meters the rules use. */
  toRoom(px: number, py: number): Point {
    const c = this.camera, v = new V3((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 0.5).unproject(c).sub(c.position), k = (DEEP - c.position.z) / v.z;
    return { x: c.position.x + v.x * k, y: c.position.y + v.y * k };
  }
  /** And back. */
  toPage(p: Point): Point { const v = new V3(p.x, p.y, DEEP).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** What is seen at this place of the picture, but `z` to the front. */
  private before(p: Point, z: number): T.Vector3 { const { y, far } = this.aims[0], cy = y + Math.sin(PITCH) * far, cz = Math.cos(PITCH) * far + DEEP, k = (z - cz) / (DEEP - cz); return new V3(p.x * k, cy + (p.y - cy) * k, z); }

  update(run: SpearRun, dt: number, still: boolean): void {
    if (!this.painted) { this.painted = true; this.paint(); } // by now the lettering is there
    const fresh = run !== this.run;
    if (fresh) { this.run = run; this.wisps = []; this.owed = 0; this.jolt = 0; this.seed = 1; this.walked = 0; this.fellFor = -9; this.poses.clear(); }
    const t = run.time;
    if (!still) this.age.value += dt;
    this.poseCharger(run, t, still);
    this.poseCase(run); // first, because most of the spears lie in it
    const held = this.poseSpears(run, t);
    this.poseCrew(run, t, dt, still, held, fresh);
    this.poseGas(run, t, dt, held);
    const warn = run.look && !run.done ? 1 : 0, blink = still ? 0.6 : 0.62 + 0.38 * Math.sin(t * 13); // it pulses and never goes dark, because it lights up the whole room
    this.alarm.value = warn * blink; for (const b of this.beacons) b.intensity = 11 * warn * blink;
    if (dt && t - run.kickedAt >= LANDS && t - run.kickedAt - dt < LANDS) this.jolt = 1.6;
    if (dt && t - run.kickedAt >= FLIES && t - run.kickedAt - dt < FLIES) this.jolt = 0.6;
    if (run.lidded > 0 && run.lidded <= dt) this.jolt = 1;
    this.jolt *= Math.exp(-dt * 7);
    const shake = still ? 0 : this.jolt * 0.06 + (run.blown > 0 && run.blown < 1.6 ? 0.02 : 0);
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private poseCharger(run: SpearRun, t: number, still: boolean): void {
    const { charger, yard } = this, s: Stance = { up: 0, x: 0, lunge: 0, roll: 0, paw: 0, angry: 0, mouth: 0, turn: 0.1, nod: 0, breath: still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.9) };
    const look = run.turned, kick = t - run.kickedAt, thrown = kick < 0.9 ? smooth(0, 0.07, kick) * Math.exp(-kick * 4) : 0;
    s.turn = 0.1 + (still ? 0 : 0.12 * Math.sin(t * 0.7)) + 3.0 * look; s.nod = 0.1 * look + (still ? 0 : 0.03 * Math.sin(t * 1.3)); s.angry = look; s.mouth = look * (0.35 + (still ? 0 : 0.2 * Math.sin(t * 9)));
    s.up = 0.3 * thrown; s.x = -0.12 * thrown;
    // The leg: up under him while he wonders what that is, out in no time, and slowly back to the floor.
    const l = run.look, winds = l && run.stuck && !still ? smooth(0.1, 1, (t - l.warnsAt) / (l.from - l.warnsAt)) : 0;
    s.kick = kick < 0.75 ? 1.18 * smooth(-0.02, LANDS, kick) * (1 - smooth(0.2, 0.75, kick)) - 0.5 * smooth(LANDS * 0.4, 0, kick) : -0.5 * winds - (winds ? 0.05 * winds * Math.sin(t * 40) : 0);
    const near = smooth(BLOWS - SHUTS - 0.7, BLOWS - SHUTS, run.lidded), blow = run.blown;
    charger.swell.fill(0);
    const pump = run.stuck && !still ? 0.26 + 0.14 * Math.sin((t - run.stuckAt) * 17) * (run.gas < 1 ? 1 : 0.3) : 0, over = smooth(0.12, 0, t - run.outAt);
    charger.swell[0] = blow > 0 ? (blow < 1.6 ? 0.95 * (1 - blow / 1.5) + 0.08 * Math.sin(t * 55) : -0.2 * Math.exp(-(blow - 1.6) * 2)) : near * 1.02 + Math.max(pump, 0.3 * over * +(run.outAt > 0));
    charger.swell[1] = charger.swell[0] * 0.5;
    if (near && blow < 0) { s.paw = 0.4 * near; s.nod += 0.15 * near; } if (blow > 0 && blow < 1.6 && !still) { s.x += 0.012 * Math.sin(t * 71); s.mouth = 0.6; }
    charger.pose(s, still ? 0 : t);
    charger.head.position.copy(this.neck).add(PEEKS.clone().multiplyScalar(look)); // over his own back, or nobody sees that he looks
    // His front feet stay where they are, and the rest of him swings around them, so that his backside is where the rules have it.
    const rest = this.before(REAR, INTO), rear = this.before(run.rear(), INTO), fx = rest.x + LONG * Math.cos(YAW), fz = INTO - LONG * Math.sin(YAW), yaw = Math.acos(Math.max(-1, Math.min(1, (fx - rear.x) / LONG))) - LOOKS * look;
    // To look he swings his front out to the side, around his backside, or that would hide his face.
    const px = fx - LONG * Math.cos(yaw + LOOKS * look), pz = fz + LONG * Math.sin(yaw + LOOKS * look);
    yard.rotation.y = yaw; yard.position.set(px - ENTRY.x * Math.cos(yaw), FLOOR, pz + ENTRY.x * Math.sin(yaw));
    charger.torso.position.y += rear.y - FLOOR - ENTRY.y;
  }

  /** How a spear is held whose tip is there. */
  private hold(tip: Point, run: SpearRun, t: number): Hold {
    const up = smooth(1.9, 2.6, tip.y), down = smooth(1.45, 0.7, tip.y), rear = run.rear(), off = smooth(0.1, 0.8, Math.hypot(tip.x - rear.x, tip.y - rear.y));
    const d = new V3(0.74, 0.4 + 0.24 * (1 - off), -0.54).lerp(new V3(0.42, 0.86, -0.3), up).lerp(new V3(0.7, -0.24, 0.58), down).normalize(), at = this.before(tip, INTO + 0.4 * off + 1.75 * down);
    if (run.stuck) at.addScaledVector(d, 0.2 * smooth(0, 0.09, t - run.stuckAt) + 0.05 * Math.exp(-(t - run.stuckAt) * 7) * Math.sin((t - run.stuckAt) * 38));
    return { tip: at, d };
  }
  private slot(i: number): Hold {
    const { case: c } = this; c.updateMatrixWorld(true);
    return { tip: c.localToWorld(new V3((i % 2 ? SLOT : -SLOT) + SPEAR / 2, 0.1 - Math.floor(i / 2) * ROW, 0.03)), d: AHEAD.clone() };
  }
  /** Where one waits in the drum. */
  private waiting(i: number): Hold {
    const a = i * 2.4 + 0.6, r = 0.05 + 0.15 * Math.sqrt(i / CASE), d = new V3(Math.cos(a) * 0.12 + 0.06, 1, Math.sin(a) * 0.1).normalize();
    return { tip: new V3(DRUM.x + Math.cos(a) * r, 0.03, DRUM.z + Math.sin(a) * r).addScaledVector(d, SPEAR), d };
  }
  private put(i: number, h: Hold, gas: number, roll = 0): void {
    this.spears.setMatrixAt(i, M.compose(h.tip, Q.setFromUnitVectors(AHEAD, h.d).multiply(Q2.setFromAxisAngle(AHEAD, roll)), ONE)); this.gasIn.setX(i, gas);
  }
  private between(a: Hold, b: Hold, k: number): Hold {
    const q = new T.Quaternion().setFromUnitVectors(AHEAD, a.d).slerp(new T.Quaternion().setFromUnitVectors(AHEAD, b.d), k), mid = a.tip.clone().addScaledVector(a.d, -SPEAR / 2).lerp(b.tip.clone().addScaledVector(b.d, -SPEAR / 2), k), d = AHEAD.clone().applyQuaternion(q);
    return { tip: mid.addScaledVector(d, SPEAR / 2), d };
  }

  /** All twelve. Gives back how the one in the hands is held. */
  private poseSpears(run: SpearRun, t: number): Hold | null {
    const n = run.laid.length; let held: Hold | null = null;
    run.laid.forEach((l, i) => {
      const to = this.slot(i), k = Math.min(1, (t - l.at) / LAYS);
      if (k >= 1) return this.put(i, to, l.gas);
      this.put(i, this.between(this.hold(l.from, run, t), to, k * k * (3 - 2 * k)), l.gas);
    });
    if (n < CASE) {
      held = this.hold(run.tip, run, t);
      const kick = t - run.kickedAt;
      if (kick < DAZED) { // up it goes, around, and back into the hands
        if (this.fellFor !== run.kickedAt) { this.fellFor = run.kickedAt; this.fell = this.hold(run.rear(), run, t); }
        const k = smooth(0, 1, kick / CATCHES), h = this.between(this.fell, held, k), turn = k * Math.PI * 4, c = h.tip.clone().addScaledVector(h.d, -SPEAR / 2);
        c.y += 1.7 * Math.sin(k * Math.PI); c.x -= 0.25 * Math.sin(k * Math.PI); h.d.applyAxisAngle(FACE, turn); h.tip.copy(c).addScaledVector(h.d, SPEAR / 2); this.put(n, h, 0);
      } else {
        const k = run.heldAt > 0 ? smooth(0.35, 1.25, (t - run.heldAt + NEXT) / NEXT) : 1; if (k < 1) held = this.between(this.waiting(CASE - 1 - n), held, k); // it stays in the drum until his hands are there
        this.grip = [0.42 + 0.84 * k, 0.36 + 0.36 * k]; // the left hand at the back and the right one near the glass, so that both are seen from behind
        this.put(n, held, run.gas);
      }
      for (let i = n + 1; i < CASE; i++) this.put(i, this.waiting(CASE - 1 - i), 0, i * 1.3);
    }
    this.spears.instanceMatrix.needsUpdate = this.gasIn.needsUpdate = true;
    return held;
  }

  private poseCrew(run: SpearRun, t: number, dt: number, still: boolean, held: Hold | null, fresh: boolean): void {
    const { poker, mate, face, at } = this, s = still ? 0 : t, kick = t - run.kickedAt, k = dt && !fresh ? 1 - Math.exp(-dt * 13) : 1, hurt = kick >= LANDS && kick < DAZED, fetching = run.heldAt > 0 && t < run.heldAt;
    let yaw = this.yaw, to = at.clone(); const grab = !!held && (!hurt || kick > 1.05), high = held ? smooth(1.9, 2.6, run.tip.y) : 0;
    if (held && grab) {
      const f = new V3(held.d.x, 0, held.d.z).normalize(), m = held.tip.clone().addScaledVector(held.d, -(this.grip[0] + this.grip[1]) / 2);
      if (fetching) f.set(-0.45, 0, -1).normalize(); else f.lerp(BACK_TO_US, 0.8).normalize(); // he stands behind it, not beside it, with an arm on either side
      yaw = Math.atan2(-f.x, -f.z); to = new V3(m.x - f.x * 0.36, 0, Math.min(2.05, m.z - f.z * 0.36));
      if (fetching && t < run.heldAt - NEXT * 0.5) to.set(DRUM.x + 0.42, 0, DRUM.z + 0.42);
    } else if (run.done) { to.set(-0.85, 0, 1.75); yaw = Math.PI + 0.5; }
    const quick = fetching ? 19 : 14;
    if (fresh) at.copy(to); else at.lerp(to, 1 - Math.exp(-dt * quick));
    let turn = yaw - this.yaw; turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2; this.yaw += fresh ? turn : turn * (1 - Math.exp(-dt * 12));
    const body = poker.body;
    // His feet go by how far the spear takes him, and he stands still for less than a step. Never by where he ends up: that depends on how he stands.
    if (fresh) this.was.copy(to);
    const went = this.was.distanceTo(to) * (1 - Math.exp(-dt * 11)); this.was.lerp(to, 1 - Math.exp(-dt * 11));
    if (dt) { this.walked += went * 4.2; this.pace += (smooth(0.45, 1.6, went / dt) - this.pace) * (1 - Math.exp(-dt * 14)); if (this.pace < 0.04) this.pace = 0; }
    const pace = this.pace;
    body.position.copy(at); body.rotation.set(0, this.yaw, 0);
    if (hurt) { // the foot gets him in the middle: once around in the air, down on his backside, and up again
      const f = (kick - LANDS) / (FLIES - LANDS), fly = Math.min(1, f), drop = smooth(0.8, 1, f), rise = smooth(0.98, 1.12, kick), flip = fly * Math.PI * 2, away = (0.28 * fly + 0.12 * smooth(1, 1.5, f)) * (1 - rise);
      const mid = 0.9 - 0.45 * drop * (1 - rise), up = 1.15 * 4 * fly * (1 - fly);
      this.tilt.setFromAxisAngle(UP, this.yaw).multiply(Q.setFromAxisAngle(AHEAD, still ? 0 : flip)); body.quaternion.copy(this.tilt);
      body.position.set(at.x - away, up + mid, at.z + away * 0.5).sub(this.lean.set(0, mid, 0).applyQuaternion(this.tilt));
      if (f < 0.86) poker.slips(Math.min(1, f * 4), s); else if (kick < 0.98) poker.pratfall(s); else poker.hold(this.walked, 0, 0.1, 0.35);
    } else if (run.blown > 0.25) { if (run.blown < 1.1) poker.flail(s); else poker.pratfall(s); }
    else if (run.done) { if (run.lidded > 0) poker.windUp(0.35 * smooth(0, 0.5, run.lidded), 1, s); else poker.stand(); }
    else poker.hold(this.walked, pace, run.stuck ? 0.45 : 0.12 + 0.35 * smooth(1.2, 0.6, run.tip.y), 0.12 + 0.3 * high);
    // Nobody gets from one pose to another in no time, unless he is kicked.
    const ease = (p: Person, k: number) => p.body.traverse((o) => { if (o === p.body) return; const was = this.poses.get(o); if (!was) { this.poses.set(o, o.quaternion.clone()); this.places.set(o, o.position.clone()); return; } was.slerp(o.quaternion, k); o.quaternion.copy(was); const at = this.places.get(o)!; at.lerp(o.position, k); o.position.copy(at); });
    ease(poker, hurt && dt ? 1 - Math.exp(-dt * 24) : k);
    if (held && grab) {
      // His hands are on it, wherever it goes: he steps closer when his arms are too short, and on his toes when it is high.
      const spots = this.grip.map((g) => held.tip.clone().addScaledVector(held.d, -g)), from = hurt ? 1.05 : fetching ? run.heldAt - NEXT : -9, since = (hurt ? kick : t) - from;
      const ons = [0, 1].map((i) => (fresh ? 1 : hurt ? smooth(0, 0.3, since) : i ? smooth(0, NEXT * 0.36, since) : smooth(NEXT * 0.5, NEXT * 0.95, since))); // one hand takes it out of the drum, and the other one helps
      for (let n = 0; n < 3; n++) for (let i = 0; i < 2; i++) {
        const on = ons[i]; body.updateMatrixWorld(true);
        const way = spots[i].clone().sub(poker.shoulder(i)), flat = Math.hypot(way.x, way.z), lift = Math.max(0, Math.abs(way.y) - ARMS * 0.94) * Math.sign(way.y); way.y -= lift;
        const short = Math.max(0, flat - Math.sqrt(Math.max(0, ARMS * ARMS - way.y * way.y))) / Math.max(flat, 1e-6);
        body.position.x += way.x * short * on; body.position.z += way.z * short * on; body.position.y += lift * on;
      }
      if (!hurt) { at.x = body.position.x; at.z = body.position.z; }
      this.hands.forEach((h, i) => { const on = ons[i]; if (on < 1) h.lerp(spots[i], on); else h.copy(spots[i]); body.updateMatrixWorld(true); poker.touch(i, h); });
      body.traverse((o) => { if (o !== body) this.poses.get(o)?.copy(o.quaternion); }); // so that letting go starts from here
    } else this.hands.forEach((h, i) => { poker.hand(i, h); });
    // The other one stands where he can see his face.
    mate.body.position.set(1.52, 0, 1.25); mate.body.rotation.set(0, Math.PI + 0.35, 0);
    const scare = run.look && !run.done ? 1 : 0;
    if (run.blown > 0.4) { mate.body.rotation.x = -1.5 * smooth(0.4, 0.75, run.blown); mate.body.position.y = 0.16 * smooth(0.4, 0.75, run.blown); mate.balance(0, 0.2); }
    else if (run.done && run.lidded < 0.3) mate.salute(); else if (kick < 1) mate.flail(s * 0.7); else if (scare) mate.stand(); else mate.gag(s, run.stuck ? 0.8 : 0.35);
    ease(mate, k);
    if (run.blown > 0.4) face.set(0.35, 0.8, 1); else face.look(scare ? -0.5 : 0, scare ? 0.35 : 0).set(kick < 1 ? 0.9 : scare ? 0 : 0.18, 0.35 + 0.65 * scare, 0);
  }

  private poseCase(run: SpearRun): void {
    const left = run.time - run.doneAt, down = smooth(LID - 0.35, SHUTS, left), up = Math.max(0, run.leaving);
    this.case.position.set(0, TRAY.y + 6 * up * up, TRAY.z);
    this.lid.visible = left > 0; this.lid.position.set(0, (1 - down) * 6.5 * Math.cos(TRAY.lean), 0.075 + (1 - down) * 6.5 * Math.sin(TRAY.lean)); // straight down, in a room that leans
  }

  private poseGas(run: SpearRun, t: number, dt: number, held: Hold | null): void {
    const rnd = () => chance(this.seed++ * 1.37 + run.seed % 1000), blow = run.blown, mouth = this.before(run.rear(), INTO), out = new V3(-0.42, 0.1, 0.9);
    const puff = (at: T.Vector3, v: T.Vector3, life: number, wide: number, thick: number, loose: number) => { if (this.wisps.length < WISPS) this.wisps.push({ born: t - rnd() * Math.min(dt, 0.1), life: life * (0.7 + 0.6 * rnd()), at: at.clone().add(new V3(rnd() - 0.5, rnd() - 0.5, 0.05).multiplyScalar(loose)), v: v.clone().multiplyScalar(0.6 + 0.8 * rnd()).add(new V3(rnd() - 0.5, rnd() - 0.5, 0).multiplyScalar(loose * 4)), small: 0.05 + 0.04 * rnd(), wide: wide * (0.7 + 0.6 * rnd()), dice: rnd() * 40, thick }); };
    if (dt) {
      const blowing = blow > 0 && blow < 1.6, trail = held && !run.stuck && run.gas > 0.2;
      this.owed += Math.min(dt, 0.1) * (blowing ? 90 : run.stuck ? 9 : trail ? 10 : 0);
      for (; this.owed >= 1; this.owed--) {
        if (blowing) puff(mouth, out.clone().multiplyScalar(3), 1.9, 0.8, 0.62, 0.3);
        else if (run.stuck) puff(mouth, new V3(-0.35, 0.25, 0.3), 0.9, 0.2, 0.42, 0.1);
        else if (trail) puff(held.tip.clone().addScaledVector(held.d, -0.12), new V3(0, 0.25, 0), 0.7, 0.13, 0.3 * run.gas, 0.04);
      }
      if (run.outAt > 0 && t - run.outAt < dt) for (let i = 0; i < 9; i++) puff(mouth, new V3(-0.8, 0.1, 0.8), 0.8, 0.26, 0.5, 0.12); // pop
      const kick = t - run.kickedAt; if (kick >= LANDS && kick - dt < LANDS) for (let i = 0; i < 16; i++) { const a = i * 0.39; puff(this.at.clone().add(HIT), new V3(Math.cos(a) * 2.6, Math.sin(a) * 2.6, 0.4), 0.45, 0.2, 0.5, 0.05); } // the foot arrives
      if (kick >= FLIES && kick - dt < FLIES) for (let i = 0; i < 12; i++) puff(this.at.clone().add(DUST), new V3((i % 2 ? 1.6 : -1.6) * rnd(), 0.5, 0.2), 0.7, 0.24, 0.35, 0.2); // and so does he
      if (blow > 2.3 && blow - dt <= 2.3) for (let i = 0; i < 10; i++) puff(mouth, out.clone().multiplyScalar(0.9), 1.1, 0.36, 0.55, 0.14); // he has the last word
    }
    this.wisps = this.wisps.filter((w) => t < w.born + w.life);
    const pos = new V3(), size = new V3(); let i = 0;
    for (const w of this.wisps) {
      const s = Math.max(0, t - w.born), k = s / w.life, drag = (1 - Math.exp(-s * 2.2)) / 2.2;
      pos.copy(w.at).addScaledVector(w.v, drag); pos.y += 0.11 * s * s; size.setScalar(w.small + (w.wide - w.small) * (1 - Math.exp(-s * 2.4)) * (1 + 0.25 * s));
      this.gasData.setXYZW(i, w.thick * smooth(0, 0.07, k) * (1 - k) ** 1.2, w.dice, 1.25 - 0.4 * k, s); this.gas.setMatrixAt(i++, M.compose(pos, Q.setFromAxisAngle(FACE, w.dice + s * 0.25), size));
    }
    this.gas.count = i; this.gas.visible = i > 0; this.gas.instanceMatrix.needsUpdate = this.gasData.needsUpdate = true;
    const lit = blow > 0 && blow < 1.6 ? 20 : run.stuck ? 5 + 2 * Math.sin(t * 17) : 0;
    this.sick.position.copy(mouth).add(LIGHT); this.sick.intensity += (lit - this.sick.intensity) * Math.min(1, dt * 10);
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void { this.gas.visible = true; this.gas.count = 1; this.lid.visible = true; }

  private buildRoom(): void {
    const { scene, kit: k } = this, add = this.add.bind(this);
    const deck = new T.MeshStandardNodeMaterial(), q = positionGeometry.xy, dirt = patches(q.mul(0.3)), fine = patches(q.mul(1.9)), seam = (v: T.Node<'float'>, every: number) => smoothstep(0.008, 0.02, v.div(every).fract().sub(0.5).abs().mul(every)).oneMinus(), lines = seam(q.x.add(0.2), 1.5).max(seam(q.y.add(0.45), 1.5));
    const slime = smoothstep(1.5, 0.35, q.sub(vec2(REAR.x - 0.1, -0.75)).mul(vec2(1, 1.5)).length().add(fine.mul(0.5)).add(dirt.mul(0.25))); // what drips from him
    deck.colorNode = Fn(() => mix(mix(color(0x3f4642), color(0x2b312f), dirt).mul(fine.mul(0.12).add(0.9)).mul(lines.mul(0.7).oneMinus()), color(0x565a14), slime.mul(0.8)))();
    deck.roughnessNode = float(0.6).sub(dirt.mul(0.14)).sub(slime.mul(0.42)); deck.metalnessNode = float(0.25).mul(slime.oneMinus());
    const floor = add(new T.PlaneGeometry(16, 12), deck, scene); floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    // The drum the dry ones come out of, a crate, and a bucket nobody wants to look into.
    const drum = new T.Group(); drum.position.set(DRUM.x, 0, DRUM.z);
    drum.add(assemble(k, { olive: [lathe([[0, 0.02], [0.27, 0.02], [0.285, 0.04], [0.285, 0.27], [0.295, 0.285], [0.285, 0.3], [0.285, 0.52], [0.295, 0.535], [0.285, 0.55], [0.285, 0.78], [0.25, 0.78], [0.25, 0.4], [0, 0.4]], 36)], steel: [lathe([[0.245, 0.775], [0.25, 0.8], [0.29, 0.8], [0.297, 0.785], [0.29, 0.77]], 36)], yellow: [lathe([[0.287, 0.33], [0.289, 0.335], [0.289, 0.49], [0.287, 0.495]], 36)] }));
    const words = stencil('DRY', 0.26, 0.13, '#1a1a12'); words.position.set(0.045, 0.412, 0.292); words.rotation.y = 0.15; drum.add(words); scene.add(drum);
    scene.add(assemble(k, {
      mid: [block(2.05, 0.25, 0.35, 0.7, 0.5, 0.6, 0.02)], dark: [block(2.05, 0.1, 0.36, 0.73, 0.05, 0.63, 0.01), block(2.05, 0.4, 0.36, 0.73, 0.05, 0.63, 0.01), lathe([[0, 0.01], [0.13, 0.01], [0.17, 0.27], [0.16, 0.27], [0.12, 0.03]], 26).translate(1.95, 0.5, 0.38)],
      steel: [lathe([[0.168, 0.255], [0.178, 0.262], [0.178, 0.275], [0.165, 0.28]], 26).translate(1.95, 0.5, 0.38), bar([1.79, 0.77, 0.38], [1.76, 0.62, 0.5], 0.007, 6), bar([2.12, 0.77, 0.38], [2.1, 0.6, 0.54], 0.007, 6)],
      yellow: [bar([1.99, 0.6, 0.38], [2.17, 1.32, 0.2], 0.014, 8)],
    }));
  }

  /** The back of the ship's zoo: his floor, bars, and a gate that is only open for this. */
  private buildCage(): void {
    const { scene, kit: k } = this, add = this.add.bind(this), front = finish(0x4d5852, { rough: 0.62, metal: 0.3, worn: 0.35 });
    const wall = new T.MeshStandardNodeMaterial(), p = positionGeometry, damp = patches(p.xy.mul(0.24)), fine = patches(p.xy.mul(1.5)), rows = smoothstep(0.01, 0.03, p.y.div(1.1).fract().sub(0.5).abs().mul(1.1)).oneMinus().max(smoothstep(0.01, 0.03, p.x.add(0.4).div(1.55).fract().sub(0.5).abs().mul(1.55)).oneMinus());
    const lean = p.x.mul(0.86).add(p.y.mul(0.5)), claws = smoothstep(0.03, 0.012, lean.div(1.7).fract().sub(0.5).abs().mul(1.7).sub(0.12).abs().min(lean.div(1.7).fract().sub(0.5).abs().mul(1.7))).mul(smoothstep(0.55, 0.75, patches(p.xy.mul(vec2(0.21, 0.27)).add(0.13)))).mul(smoothstep(0.2, 0.5, fine));
    const drips = smoothstep(0.35, 0.75, patches(vec2(p.x.mul(0.9), p.y.mul(0.12).add(0.4)))).mul(smoothstep(4.6, 2, p.y));
    wall.colorNode = Fn(() => mix(mix(mix(color(0x505b54), color(0x374039), damp).mul(fine.mul(0.15).add(0.88)), color(0x4b4d15), drips.mul(0.7)).mul(rows.mul(0.65).oneMinus()), color(0xa3aca4), claws.mul(0.8)))();
    wall.roughnessNode = float(0.62).sub(drips.mul(0.3)).sub(claws.mul(0.25)); wall.metalnessNode = claws.mul(0.6).add(0.15);
    const back = add(new T.PlaneGeometry(12, 5.4).translate(0, FLOOR + 2.7, BACK), wall, scene, false); back.receiveShadow = true;
    const mat = new T.MeshStandardNodeMaterial(), f = positionGeometry.xz, wet = smoothstep(0.45, 0.7, patches(f.mul(0.33).add(0.2))); mat.colorNode = Fn(() => mix(mix(color(0x3d423a), color(0x55574a), patches(f.mul(1.2))), color(0x5e6012), wet.mul(0.7)))(); mat.roughnessNode = float(0.75).sub(wet.mul(0.5)); mat.metalnessNode = float(0.1);
    add(block(0, FLOOR - 0.03, (BACK + EDGE) / 2, 12, 0.06, EDGE - BACK, 0.01), mat, scene);
    const panels: T.BufferGeometry[] = [], dark = [block(0, 0.24, EDGE - 0.3, 12, 0.5, 0.3, 0.02)], mid: T.BufferGeometry[] = [], steel: T.BufferGeometry[] = [], yellow: T.BufferGeometry[] = [], copper: T.BufferGeometry[] = [];
    for (let i = -3; i <= 3; i++) panels.push(block(i * 1.1 + 0.2, 0.26, EDGE - 0.08, 1.04, 0.44, 0.1, 0.02));
    mid.push(block(0, FLOOR - 0.06, EDGE - 0.03, 12, 0.12, 0.1, 0.015));
    const post = (x: number) => { dark.push(block(x, (FLOOR + 6) / 2, BARS, 0.15, 6 - FLOOR, 0.17, 0.02)); mid.push(block(x, FLOOR + 0.06, BARS, 0.26, 0.12, 0.26, 0.02)); for (let y = 1.0; y < 5; y += 0.5) steel.push(bare(new T.CylinderGeometry(0.014, 0.014, 0.02, 8).rotateX(Math.PI / 2)).translate(x, y, BARS + 0.092)); };
    for (const x of GAP) post(x);
    const outside = [-2.7, -2.2, -1.7, -1.34, 2.5]; // where there is no gate
    for (const x of outside) { steel.push(bar([x, FLOOR, BARS], [x, 6, BARS], 0.03)); mid.push(lathe([[0.03, 0], [0.06, 0], [0.06, 0.05], [0.03, 0.065]], 12).translate(x, FLOOR, BARS)); }
    for (const y of [FLOOR + 0.5, 3.3]) steel.push(bar([-3, y, BARS], [GAP[0], y, BARS], 0.022), bar([GAP[1], y, BARS], [3, y, BARS], 0.022));
    // The gate, up out of the way.
    for (let x = GAP[0] + 0.33; x < GAP[1] - 0.1; x += 0.325) steel.push(bar([x, LIFTED, BARS], [x, 6, BARS], 0.03));
    dark.push(block((GAP[0] + GAP[1]) / 2, LIFTED, BARS, GAP[1] - GAP[0] - 0.17, 0.12, 0.12, 0.015));
    // A beam and pipes over all of it.
    dark.push(block(0, 5.25, BARS - 0.1, 12, 0.3, 0.5, 0.03)); copper.push(bar([-5, 4.98, BARS + 0.24], [5, 4.98, BARS + 0.24], 0.035)); steel.push(bar([-5, 4.6, BACK + 0.4], [5, 4.6, BACK + 0.4], 0.12, 16));
    for (const x of GAP) yellow.push(bare(new T.CylinderGeometry(0.075, 0.09, 0.05, 18).rotateX(Math.PI / 2)).translate(x, 3.62, BARS + 0.1));
    add(mergeGeometries(panels)!, front, scene); scene.add(assemble(k, { dark, mid, steel, yellow, copper }));
    const strip = new T.MeshStandardNodeMaterial({ roughness: 0.6 }), stripe = p.x.add(p.y).mul(4.2).fract(); // it lights up when he turns around
    strip.colorNode = mix(color(0x15140f), color(0xc99f1a), smoothstep(0.47, 0.53, stripe)).mul(patches(p.xy.mul(1.8)).mul(0.35).add(0.65)); strip.emissiveNode = vec3(1.7, 0.13, 0.04).mul(this.alarm).mul(smoothstep(0.47, 0.53, stripe));
    add(mergeGeometries([new T.PlaneGeometry(12, 0.11).translate(0, FLOOR - 0.06, EDGE + 0.024), new T.PlaneGeometry(GAP[1] - GAP[0] - 0.19, 0.11).translate((GAP[0] + GAP[1]) / 2, LIFTED, BARS + 0.064)])!, strip, scene, false);
    const dome = new T.MeshStandardNodeMaterial({ color: 0x7a1510, roughness: 0.3 }); dome.emissiveNode = vec3(5, 0.5, 0.16).mul(this.alarm).add(vec3(0.12, 0.01, 0.005));
    add(mergeGeometries(GAP.map((x) => bare(new T.SphereGeometry(0.07, 18, 10)).scale(1, 1, 1.2).translate(x, 3.62, BARS + 0.13)))!, dome, scene, false);
  }

  /** The case, open: foam with a place for the gun and for each spear. */
  private buildCase(): void {
    const { case: c, lid, kit: k, scene } = this, { w, h } = TRAY, tan = finish(0x8d7a5c, { rough: 0.55, metal: 0.2, worn: 0.6 }), coat = { ...k, mustard: tan, yellow: finish(0xb9c226, { rough: 0.5, metal: 0.1, worn: 0.4 }) };
    c.position.set(0, TRAY.y, TRAY.z); c.rotation.x = -TRAY.lean;
    const rim = (z: number, d: number) => [block(0, h / 2 + 0.03, z, w + 0.12, 0.06, d, 0.012), block(0, -h / 2 - 0.03, z, w + 0.12, 0.06, d, 0.012), block(w / 2 + 0.03, 0, z, 0.06, h, d, 0.012), block(-w / 2 - 0.03, 0, z, 0.06, h, d, 0.012)];
    c.add(assemble(coat, {
      mustard: [...rim(-0.02, 0.2), block(0, 0, -0.13, w + 0.1, h + 0.1, 0.05, 0.02)],
      dark: [-1.1, 1.1].flatMap((x) => [block(x, -h / 2 - 0.075, 0, 0.16, 0.05, 0.1, 0.01), block(x, h / 2 + 0.075, 0, 0.16, 0.05, 0.1, 0.01)]).concat([block(0, -h / 2 - 0.09, 0.0, 0.42, 0.03, 0.05, 0.01)]),
      steel: [-1, 1].flatMap((s) => [-1, 1].map((v) => block(s * (w / 2 + 0.035), v * (h / 2 + 0.035), 0.02, 0.1, 0.1, 0.17, 0.02))), black: [-1, 1].map((s) => block(s * 1.2, 0, -0.33, 0.09, h * 0.8, 0.36, 0.02)),
    }));
    // The foam. How deep it is cut follows from the place on it.
    const foam = new T.MeshStandardNodeMaterial({ roughness: 0.95 }), p = positionGeometry, box = (x: number, y: number, hw: number, hh: number) => { const d = vec2(p.x.sub(x).abs().sub(hw), p.y.sub(y).abs().sub(hh)); return d.max(0).length().add(d.x.max(d.y).min(0)); };
    const row = p.y.sub(0.1).div(-ROW).add(0.5).floor().clamp(0, 5), slotY = p.y.sub(row.mul(-ROW).add(0.1)).abs(), slotX = p.x.abs().sub(SLOT).abs(), slot = slotX.sub(SPEAR / 2 + 0.012).max(slotY.sub(mix(float(0.034), float(0.056), smoothstep(0.44, 0.5, p.x.sub(p.x.sign().mul(SLOT)))))), gun = box(-0.745, 0.295, 0.225, 0.13).min(box(-0.1, 0.335, 0.45, 0.14)).min(box(0.15, 0.48, 0.12, 0.08)).min(box(0.64, 0.365, 0.33, 0.12));
    const cut = smoothstep(0.006, -0.006, slot.min(gun)), shade = smoothstep(-0.03, 0.005, slot.min(gun)), grain = patches(p.xy.mul(7.3)).mul(0.5).add(patches(p.xy.mul(2.1)).mul(0.5));
    foam.colorNode = Fn(() => mix(color(0x3a3f42).mul(grain.mul(0.25).add(0.82)), color(0x101213).mul(shade.mul(-0.6).add(1.15)), cut))();
    this.add(new T.PlaneGeometry(w, h), foam, c, false).receiveShadow = true;
    c.add(this.speargun());
    // The lid, on four chains.
    const link = (x: number, y: number) => bar([x, y, 0.04], [x, y + 9 * Math.cos(TRAY.lean), 0.04 + 9 * Math.sin(TRAY.lean)], 0.012, 6);
    lid.add(assemble(coat, {
      mustard: [block(0, 0, 0.06, w + 0.12, h + 0.12, 0.08, 0.025), block(0, 0, 0.105, w - 0.3, h - 0.3, 0.02, 0.008)], dark: [-1.1, 0, 1.1].map((x) => block(x, 0, 0.11, 0.1, h + 0.02, 0.03, 0.01)),
      steel: [...[-1, 1].flatMap((s) => [-1, 1].map((v) => block(s * (w / 2 + 0.02), v * (h / 2 + 0.02), 0.07, 0.13, 0.13, 0.1, 0.02))), link(-1.2, 0.5), link(1.2, 0.5)], yellow: [block(0, -0.49, 0.112, w - 0.5, 0.05, 0.02, 0.005)],
    }));
    const name = stencil('S-11 SPEARGUN', 1.5, 0.24, '#d6de3a'); name.position.set(-0.02, 0.18, 0.13); lid.add(name);
    const note = stencil('CONTENTS: 12 SPEARS, 1 SMELL', 1.7, 0.13, '#14150f'); note.position.set(0, -0.12, 0.13); lid.add(note);
    lid.visible = false; c.add(lid); scene.add(c);
  }

  /** The gun itself, lying on its side, muzzle to the right. */
  private speargun(): T.Group {
    const k = this.kit, coat = { ...k, mustard: finish(0xa38c70, { rough: 0.5, metal: 0.25, worn: 0.5, bare: 0xd9d2c4 }), blued: finish(0x3b4244, { rough: 0.42, metal: 0.55, worn: 0.6 }), yellow: finish(0xb9c226, { rough: 0.45, metal: 0.1, worn: 0.3 }) };
    // Traced from the picture on the wiki, where a meter is 600 dots and the bore is at 345.
    const P = (list: [number, number][]) => list.map(([x, y]) => ({ x: (x - 622) / 600, y: (345 - y) / 600 })), X = (x: number) => (x - 622) / 600, Y = (y: number) => (345 - y) / 600;
    const g = assemble(coat, {
      mustard: [
        plate(P([[152, 345], [175, 340], [268, 340], [304, 362], [300, 392], [212, 396], [205, 425], [152, 425]]), 0.07, 0.03), plate(P([[345, 362], [390, 322], [495, 318], [528, 310], [700, 318], [706, 392], [640, 418], [505, 424], [498, 400], [420, 400], [408, 372], [372, 382], [345, 380]]), 0.085, 0.035),
        plate(P([[700, 368], [975, 372], [985, 326], [960, 326], [960, 392], [900, 398], [700, 392]].slice(0, 2).concat([[985, 372], [985, 400], [890, 400], [880, 390], [700, 392]]) as [number, number][]), 0.05, 0.03), block(X(972), Y(350), 0.035, 0.045, 0.085, 0.08, 0.01), plate(P([[108, 334], [130, 334], [130, 436], [108, 436]]), 0.06, 0.03),
      ],
      dark: [plate(P([[298, 372], [350, 360], [366, 374], [322, 392], [298, 400]]), 0.045, 0.03), plate(P([[410, 370], [470, 370], [470, 414], [410, 414]]), 0.03, 0.075), plate(P([[500, 370], [534, 370], [540, 400], [650, 400], [625, 416], [506, 423]]), 0.02, 0.075), block(X(568), Y(334), 0.075, 0.14, 0.028, 0.02, 0.004), block(X(625), Y(300), 0.045, 0.11, 0.03, 0.04, 0.005), bare(new T.TorusGeometry(0.026, 0.006, 8, 20)).translate(X(373), Y(393), 0.035)],
      black: [turned([[X(570), 0], [X(570), 0.027], [X(592), 0.027], [X(596), 0.022], [X(655), 0.022], [X(662), 0.025], [X(662), 0]], Y(286), 0.055, 18), ...[0, 1, 2, 3].map((i) => bare(new T.CylinderGeometry(0.017, 0.017, 0.05, 12)).translate(X(192 + i * 29), Y(408), 0.055))],
      blued: [turned([[X(706), 0.024], [X(965), 0.024]], 0, 0.04, 14), ...Array.from({ length: 7 }, (_, i) => { const x = 706 + i * 35; return plate(P([[x, 330], [x + 14, 310], [x + 34, 308], [x + 29, 330], [x + 29, 358], [x + 20, 372], [x + 6, 358]]), 0.05, 0.045, 0.006); })],
      yellow: [...[0, 1, 2, 3].map((i) => bare(new T.SphereGeometry(0.021, 14, 10)).translate(X(192 + i * 29), Y(432), 0.055)), block(X(585), Y(386), 0.079, 0.14, 0.014, 0.004, 0.001), bare(new T.TorusGeometry(0.018, 0.005, 8, 22)).translate(X(673), Y(358), 0.08)],
      steel: [bare(new T.CylinderGeometry(0.016, 0.016, 0.02, 18).rotateX(Math.PI / 2)).translate(X(673), Y(358), 0.078), bar([X(120), Y(350), 0.03], [X(155), Y(375), 0.03], 0.012), bar([X(120), Y(425), 0.03], [X(155), Y(395), 0.03], 0.012), block(X(425), Y(330), 0.08, 0.05, 0.018, 0.015, 0.003)],
    });
    g.position.set(0.16, 0.385, 0); g.scale.setScalar(1.3); return g;
  }

  private buildCrew(): void {
    const { scene, poker, mate, face, kit: k } = this;
    // A gas mask, long gloves and an apron's worth of regret, for the one with the spear.
    const lens = new T.MeshStandardMaterial({ color: 0x10181a, roughness: 0.08, metalness: 0.3, emissive: 0x2a3208, emissiveIntensity: 0.5 });
    poker.head.add(assemble(k, {
      rubber: [bare(new T.SphereGeometry(0.108, 22, 16).scale(0.98, 1.16, 0.92)).translate(0, 0.078, -0.022), bare(new T.CylinderGeometry(0.036, 0.05, 0.06, 16).rotateX(Math.PI / 2)).translate(0, 0.03, -0.125)],
      olive: [bare(new T.CylinderGeometry(0.052, 0.052, 0.075, 20).rotateX(Math.PI / 2 - 0.35)).translate(0, 0.012, -0.178)], steel: [...[-1, 1].map((s) => bare(new T.TorusGeometry(0.034, 0.008, 8, 24)).rotateY(s * 0.3).translate(s * 0.043, 0.108, -0.112)), bare(new T.CylinderGeometry(0.054, 0.054, 0.012, 20).rotateX(Math.PI / 2 - 0.35)).translate(0, 0.02, -0.146)],
      dark: [block(0, 0.1, 0.02, 0.215, 0.022, 0.2, 0.006)],
    }));
    this.add(mergeGeometries([-1, 1].map((s) => bare(new T.SphereGeometry(0.034, 18, 10).scale(1, 1, 0.35)).rotateY(s * 0.3).translate(s * 0.043, 0.108, -0.112)))!, lens, poker.head, false);
    poker.glove(0xc98a12, 0xc98a12);
    mate.head.add(face.group);
    face.group.add(assemble(k, { yellow: [-1, 1].map((s) => block(s * 0.0125, 0.012, 0, 0.012, 0.092, 0.02, 0.003).rotateZ(-s * 0.1).translate(0, 0.093, -0.137)), steel: [bare(new T.TorusGeometry(0.013, 0.0035, 6, 12)).translate(0, 0.108, -0.137)] }));
    scene.add(poker.body, mate.body);
  }

  /** The notices. */
  private paint(): void {
    const put = (m: T.Mesh, x: number, y: number, z: number, lean = 0) => { m.position.set(x, y, z); m.rotation.z = lean; this.scene.add(m); };
    put(sign(0.92, 0.24, '#e9dfc3', '#17150f', ['STINKY'], [0.19]), 0.16, LIFTED + 0.36, BARS + 0.08, 0.015);
    put(sign(0.78, 0.5, '#f0c62a', '#17150f', ['REAR', 'LOADING', 'ONLY'], [0.13, 0.13, 0.13]), -1.55, 3.2, BARS + 0.06, -0.03);
    put(sign(0.62, 0.42, '#b3261c', '#fff3e2', ['IF HE LOOKS,', 'LOOK AWAY'], [0.105, 0.13]), -1.53, 2.62, BARS + 0.06, 0.03);
  }
}
const M = new T.Matrix4(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), ONE = new V3(1, 1, 1), LIGHT = new V3(-0.35, 0.1, 0.6);

function sign(w: number, h: number, paper: string, ink: string, lines: string[], sizes: number[]): T.Mesh {
  const c = document.createElement('canvas'), u = 300, g = c.getContext('2d')!;
  c.width = Math.round(w * u); c.height = Math.round(h * u); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = paper; g.fillRect(0, 0, w * u, h * u); g.strokeStyle = ink; g.lineWidth = 0.012 * u; g.strokeRect(0.02 * u, 0.02 * u, (w - 0.04) * u, (h - 0.04) * u);
  let y = (h - sizes.reduce((a, b) => a + b * 1.12, 0)) / 2;
  lines.forEach((l, i) => { g.fillStyle = ink; g.font = `700 ${sizes[i] * u}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; g.fillText(l, (w * u) / 2, (y + sizes[i] * 0.6) * u, (w - 0.08) * u); y += sizes[i] * 1.12; });
  for (let i = 0; i < 140; i++) { g.fillStyle = chance(i) > 0.5 ? '#00000012' : '#7a7a1814'; const s = 4 + chance(i + 0.4) * 46; g.fillRect(chance(i + 0.1) * c.width, chance(i + 0.2) * c.height, s, s * 0.3); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, roughness: 0.75, transparent: true })); m.receiveShadow = true;
  return m;
}
