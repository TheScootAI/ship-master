import * as T from 'three/webgpu';
import { Fn, attribute, color, float, mix, positionGeometry, positionLocal, positionWorld, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLOOR, HANGS, MISSES, SACS, SNUG, type Puff, type SacId, type StinkRun } from '../game/stink';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Canisters } from './canisters';
import { Charger, type Stance } from './charger';
import { Face, Person } from './crew';
import { assemble, block, finish, kit, patches } from './gear';
import { smooth } from './planet';

const FOV = 25, PITCH = 0.055; // radians the camera looks down
const FRAME = { w: 5.12, low: -0.22, high: 6.95 };
const DEEP = 0.5; // how far from the bars the sacs are, on the whole
const BARS = 1.42, HOSE = 1.72, TOP = 6.3, BACK = -2.4; // the front of the cage, the hood in front of it, the cage's roof and its back wall
const UNDER = -1.35; // the wall below
const SHELL = new T.Vector3(1.42, 0, 0.42), HOLE = 0.62, NECK = 1.36; // where the shell stands, the tube it goes down, and where its body ends
const YAW = -0.32, STANDS = -0.14; // which way he is turned, and how far back he stands
const RIM = 0.4;
const IDS = Object.keys(SACS) as SacId[];
const WISPS = 260, BITS = 70;

const bare = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
const lathe = (steps: [number, number][], sides = 36) => bare(new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides));
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
/** A round bar from one place to another. */
const bar = (a: number[], b: number[], r: number, sides = 10) => {
  const from = new T.Vector3(...a), way = new T.Vector3(...b).sub(from), g = bare(new T.CylinderGeometry(r, r, way.length(), sides));
  return g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.clone().normalize())).translate(from.x + way.x / 2, from.y + way.y / 2, from.z + way.z / 2);
};
const bend = (points: number[][], r: number, sides = 10, steps = 40) => bare(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), steps, r, sides));

/** The hose: a ribbed tube that is bent anew for every picture, with the gas going down it in lumps. */
class Hose {
  readonly mesh: T.Mesh;
  private static readonly RINGS = 300;
  private static readonly SIDES = 12;
  private place: T.BufferAttribute;
  private lean: T.BufferAttribute;
  private full: T.BufferAttribute;
  private curve = new T.CubicBezierCurve3(new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3());
  constructor() {
    const { RINGS: n, SIDES: m } = Hose, g = new T.BufferGeometry(), index: number[] = [];
    for (const [name, size] of [['position', 3], ['normal', 3], ['full', 2]] as const) g.setAttribute(name, new T.BufferAttribute(new Float32Array((n + 1) * (m + 1) * size), size));
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j; index.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1); }
    g.setIndex(index);
    this.place = g.attributes.position as T.BufferAttribute; this.lean = g.attributes.normal as T.BufferAttribute; this.full = g.attributes.full as T.BufferAttribute;
    const mat = new T.MeshStandardNodeMaterial({ side: T.DoubleSide }), full = attribute<'vec2'>('full', 'vec2'), rib = smoothstep(0.35, 0.65, full.x), gas = full.y;
    mat.colorNode = mix(mix(color(0x15181a), color(0x5b625c), rib), vec3(0.42, 0.46, 0.05), gas.mul(0.75)); mat.emissiveNode = vec3(0.6, 0.72, 0.05).mul(gas.pow(1.6)).mul(rib.mul(0.6).add(0.4));
    mat.roughnessNode = float(0.52); mat.metalnessNode = float(0.1);
    this.mesh = new T.Mesh(g, mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
  }
  /** From `a`, leaving along `out`, to `b`, coming in along `into`. `lumps` are places along it, 0 to 1, and how big. */
  bend(a: T.Vector3, out: T.Vector3, b: T.Vector3, into: T.Vector3, lumps: [number, number][], hum: number, t: number): void {
    const { RINGS: n, SIDES: m } = Hose, { curve: c } = this, p = new T.Vector3(), d = new T.Vector3(), side = new T.Vector3(), up = new T.Vector3(), normal = new T.Vector3();
    c.v0.copy(a); c.v1.copy(a).add(out); c.v2.copy(b).add(into); c.v3.copy(b);
    const long = c.getLength(), ribs = Math.round(long / 0.085);
    for (let i = 0; i <= n; i++) {
      const u = i / n; c.getPoint(u, p); c.getTangent(u, d);
      side.set(1, 0, 0).addScaledVector(d, -d.x); if (side.lengthSq() < 0.02) side.set(0, 0, 1).addScaledVector(d, -d.z); side.normalize(); up.crossVectors(d, side);
      p.z = Math.max(p.z, (BARS + 0.3) * smooth(FLOOR - 0.95, FLOOR - 0.45, p.y)); // around the edge of the cage, not through it
      let gas = 0; for (const [at, big] of lumps) gas += big * Math.exp(-(((u - at) / 0.05) ** 2));
      gas = Math.min(1, gas);
      const wave = Math.cos(u * ribs * Math.PI * 2), rib = smooth(-0.3, 0.4, wave), r = 0.088 + 0.014 * rib + 0.062 * gas + hum * 0.004 * Math.sin(u * 40 - t * 40), tilt = Math.sin(u * ribs * Math.PI * 2) * 0.42;
      for (let j = 0; j <= m; j++) {
        const k = i * (m + 1) + j, f = (j / m) * Math.PI * 2; normal.copy(side).multiplyScalar(Math.cos(f)).addScaledVector(up, Math.sin(f));
        this.place.setXYZ(k, p.x + normal.x * r, p.y + normal.y * r, p.z + normal.z * r); normal.addScaledVector(d, tilt).normalize(); this.lean.setXYZ(k, normal.x, normal.y, normal.z);
        this.full.setXY(k, rib, gas);
      }
    }
    this.place.needsUpdate = this.lean.needsUpdate = this.full.needsUpdate = true;
  }
}

/** One wisp of gas on its way. */
interface Wisp { born: number; life: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; small: number; wide: number; dice: number; /** Goes up the hose. */ caught: boolean; thick: number }

/** Where Orbital Gas comes from: a cage, the stinky charger in it, a hose, a shell, and two people who drew the short straw. */
export class Den {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 6, 70);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 6, 70);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 104 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private charger = new Charger();
  private yard = new T.Group();
  private hood = new T.Group();
  private suck = uniform(0);
  private hose = new Hose();
  private lumps: { from: number; big: number }[] = [];
  private lumpAt = 0;
  private shell = new T.Group();
  private cone = new T.Group();
  private arm = new T.Group();
  private cans: Canisters;
  private smelly?: T.Mesh; // a notice that makes room for the gun
  private level = uniform(0);
  private boil = uniform(0);
  private age = uniform(0);
  private masked = new Person(1);
  private mate = new Person(3);
  private face = new Face(0x8a3b16, false, 3);
  private rings: { mesh: T.Mesh; near: T.UniformNode<'float', number>; left: T.UniformNode<'float', number> }[] = [];
  private down: T.Mesh; // three arrows under the hood, when it has to come down
  private wisps: Wisp[] = [];
  private gas: T.InstancedMesh;
  private gasData: T.InstancedBufferAttribute;
  private fog: T.Mesh[] = [];
  private foul = uniform(0);
  private alarm = uniform(0);
  private beacons: T.PointLight[] = [];
  private lamps: T.PointLight;
  private blades = new T.Group();
  private turned = 0;
  private sun = new T.DirectionalLight(0xffeed2, 2.6);
  private sick = new T.PointLight(0xb6d422, 0, 7, 1.3);
  private smoke: T.Mesh;
  private blast = uniform(0);
  private blastAge = uniform(0);
  private days: T.Mesh[] = [];
  private bowl = new T.Group();
  private rattle = uniform(0);
  private bulge = uniform(0); // how far he has bent the bars, in meters
  private bits: T.InstancedMesh;
  private bitData: T.InstancedBufferAttribute;
  private run: StinkRun | null = null;
  private owed = new Map<number, number>(); // wisps still to come out of each puff
  private jolt = 0;
  private struck = -9;
  private was: Point = { ...HANGS };
  private tilt = { x: 0, y: 0 };
  private painted = false;
  private poses = new Map<T.Object3D, T.Quaternion>();
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];
  private seed = 1;

  constructor() {
    const { scene, sun } = this;
    scene.background = new T.Color(0x0a0d0e);
    scene.fog = new T.Fog(0x0e1312, 20, 44);
    scene.environment = reflections(); scene.environmentIntensity = 0.8;
    scene.add(new T.HemisphereLight(0xc6d4cf, 0x3a3420, 0.6));
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4.6, bottom: -4.4, near: 2, far: 26 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.5;
    sun.position.set(-3.6, 11.5, 11); sun.target.position.set(0, 3.2, 0);
    const back = new T.DirectionalLight(0xc6d8d4, 1.2); back.position.set(3.5, 8, -5);
    this.lamps = new T.PointLight(0xffd9a0, 9, 7, 1.5); this.lamps.position.set(0, 2.35, 1.3);
    scene.add(sun, sun.target, back, this.lamps, this.sick);
    for (const s of [-1, 1]) { const l = new T.PointLight(0xff3018, 0, 6, 1.4); l.position.set(s * 2.2, 6.35, 1.9); this.beacons.push(l); scene.add(l); }

    this.buildRoom();
    this.buildCage();
    this.buildShell();
    this.cans = new Canisters(this.kit, SHELL, this.age); this.cans.addTo(scene);
    this.buildHood();
    this.yard.position.set(0, FLOOR, STANDS); this.yard.rotation.y = YAW; this.yard.add(this.charger.root); scene.add(this.yard);
    this.buildCrew();
    scene.add(this.hose.mesh);

    // A ring closes around a sac that is about to blow, and turns green when the hood is over it.
    for (let i = 0; i < 3; i++) {
      const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }), near = uniform(0), left = uniform(1), d = uv().sub(0.5).length().mul(2), turn = uv().y.sub(0.5).atan(uv().x.sub(0.5)).div(Math.PI * 2).add(this.age.mul(0.12)).mul(8).fract();
      const thin = float(0.045);
      m.colorNode = mix(vec3(1.9, 1.5, 0.28), vec3(0.6, 2.4, 0.4), near);
      m.opacityNode = smoothstep(thin, thin.mul(0.4), d.sub(0.9).abs()).mul(smoothstep(0.32, 0.36, turn).max(near)).mul(left);
      const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), m); mesh.renderOrder = 12; mesh.visible = false; scene.add(mesh); this.rings.push({ mesh, near, left });
    }

    const sign = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }), s = uv(), fold = s.y.mul(3).add(s.x.sub(0.5).abs().mul(-1.05)).add(this.age.mul(3.2)), arrow = fold.fract();
    sign.colorNode = vec3(5, 0.42, 0.16); sign.opacityNode = smoothstep(0.3, 0.36, arrow).mul(smoothstep(0.78, 0.72, arrow)).mul(smoothstep(0, 0.16, s.y)).mul(smoothstep(1, 0.75, s.y)).mul(0.95);
    this.down = new T.Mesh(new T.PlaneGeometry(0.62, 1.15), sign); this.down.renderOrder = 13; this.down.visible = false; scene.add(this.down);

    // The gas itself.
    const plane = new T.PlaneGeometry(2, 2), gas = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    this.gasData = new T.InstancedBufferAttribute(new Float32Array(WISPS * 4), 4);
    plane.setAttribute('wisp', this.gasData);
    const wisp = attribute<'vec4'>('wisp', 'vec4'), at = positionGeometry.xy, far = at.length(), from = vec2(wisp.y.mul(7.13), wisp.y.mul(3.71));
    const big = patches(at.mul(0.24).add(from).add(vec2(0, wisp.w.mul(-0.12)))), mid = patches(at.mul(0.62).add(from.mul(1.7)).add(vec2(wisp.w.mul(0.16), wisp.w.mul(-0.2)))), lump = big.mul(0.6).add(mid.mul(0.4));
    const body = smoothstep(1, 0.25, far.add(lump.oneMinus().mul(0.62)));
    const lit = at.y.mul(0.32).sub(at.x.mul(0.12)).add(lump.mul(0.75)).add(0.12).clamp(0, 1);
    gas.colorNode = mix(vec3(0.1, 0.125, 0.012), vec3(0.62, 0.68, 0.1), lit).mul(wisp.z);
    gas.opacityNode = body.mul(wisp.x).clamp(0, 1);
    this.gas = new T.InstancedMesh(plane, gas, WISPS); this.gas.frustumCulled = false; this.gas.count = 0; this.gas.renderOrder = 9; scene.add(this.gas);
    // Sparks and rust when he hits the bars. Everything about one of them follows from its number and the time since.
    this.bitData = new T.InstancedBufferAttribute(new Float32Array(BITS * 2), 2);
    const fleck = new T.PlaneGeometry(1, 1), bit = attribute<'vec2'>('bit', 'vec2'), bits = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }); fleck.setAttribute('bit', this.bitData);
    bits.colorNode = mix(vec3(0.09, 0.065, 0.04), vec3(6, 3, 0.7), bit.y); bits.opacityNode = bit.x.mul(smoothstep(1, 0.5, positionGeometry.xy.mul(2).length()));
    this.bits = new T.InstancedMesh(fleck, bits, BITS); this.bits.frustumCulled = false; this.bits.visible = false; this.bits.renderOrder = 9; scene.add(this.bits);
    // What did not go up the hose hangs in the room.
    for (const [z, w, h, y, thick, seed] of [[-1.3, 10, 9, 4.2, 0.62, 0.2], [2.4, 8, 9, 3.6, 0.42, 0.7]] as const) {
      const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), q = uv(), drift = this.age.mul(0.03);
      const cloud = patches(q.mul(vec2(0.8, 0.9)).add(vec2(drift, seed)))
        .mul(0.6).add(patches(q.mul(2.1).add(vec2(drift.mul(-1.7), drift.add(seed)))).mul(0.4));
      m.colorNode = mix(vec3(0.04, 0.055, 0.01), vec3(0.3, 0.345, 0.05), cloud);
      m.opacityNode = this.foul.mul(thick).mul(smoothstep(-0.25, 0.75, cloud.add(this.foul.mul(0.35)))).mul(smoothstep(0.1, 0.42, q.y.add(cloud.mul(0.22)).sub(0.11))); // thin before it meets the floor
      const mesh = new T.Mesh(new T.PlaneGeometry(w, h), m); mesh.position.set(0, y, z); mesh.renderOrder = z > 0 ? 10 : 4; mesh.visible = false; scene.add(mesh); this.fog.push(mesh);
    }

    const f = uv().sub(0.5).mul(2), puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), since = this.blastAge, curl = patches(f.mul(vec2(0.5, 0.42)).add(vec2(0.2, since.mul(-0.22)))).mul(0.6).add(patches(f.mul(1.3).add(vec2(0, since.mul(-0.4)))).mul(0.4));
    puff.colorNode = vec3(0.34, 0.34, 0.3).mul(curl.mul(0.8).add(0.35)).add(vec3(1.7, 0.6, 0.14).mul(since.mul(-4).exp()));
    puff.opacityNode = smoothstep(1, 0.25, f.mul(vec2(1, 1.1)).length().add(curl.oneMinus().mul(0.5))).mul(smoothstep(0, 0.1, since)).mul(since.mul(-1.7).exp()).mul(0.95);
    this.smoke = new T.Mesh(new T.PlaneGeometry(1, 1), puff); this.smoke.renderOrder = 8; scene.add(this.smoke);
  }

  private add(g: T.BufferGeometry, m: T.Material, to: T.Object3D, shade = true): T.Mesh { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = shade; to.add(o); return o; }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const).map(([c, a, share, slide]) => {
      const far = Math.max((FRAME.high - FRAME.low) / 2 / (half * share), FRAME.w / 2 / (half * a)), seen = 2 * half * far, spare = Math.max(0, seen * share - (FRAME.high - FRAME.low));
      c.aspect = a; c.updateProjectionMatrix();
      return { c, y: (FRAME.high + FRAME.low) / 2 + spare * 0.3 - slide * seen, far };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void {
    for (const { c, y, far } of this.aims) { c.position.set(dx, y + Math.sin(PITCH) * far + dy, Math.cos(PITCH) * far + DEEP); c.lookAt(dx * 0.4, y, DEEP); c.updateMatrixWorld(); }
  }
  /** How many meters a page pixel is, where the sacs are. */
  get meters(): number { const { far } = this.aims[0]; return (2 * Math.tan((FOV * Math.PI) / 360) * far) / this.size.h; }
  /** A place on the page, in the meters the rules use. */
  toRoom(px: number, py: number): Point {
    const c = this.camera, v = new T.Vector3((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 0.5).unproject(c).sub(c.position), k = (DEEP - c.position.z) / v.z;
    return { x: c.position.x + v.x * k, y: c.position.y + v.y * k };
  }
  /** And back. */
  toPage(p: Point): Point { const v = new T.Vector3(p.x, p.y, DEEP).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** Where the canister under the hose is on the page. */
  get canOnPage(): Point { const v = this.cans.front.project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** Something nearer to you, at `z`, that covers this place among the sacs. */
  private before(p: Point, z: number): T.Vector3 { const { y, far } = this.aims[0], c = new T.Vector3(0, y + Math.sin(PITCH) * far, Math.cos(PITCH) * far + DEEP), k = (z - c.z) / (DEEP - c.z); return new T.Vector3(p.x * k, c.y + (p.y - c.y) * k, z); }

  update(run: StinkRun, dt: number, still: boolean): void {
    if (!this.painted) { this.painted = true; this.paint(); } // by now the lettering is there
    if (run !== this.run) { this.run = run; this.jolt = 0; this.struck = -9; this.wisps = []; this.lumps = []; this.owed.clear(); this.was = { ...run.hood }; this.tilt = { x: 0, y: 0 }; this.seed = 1; }
    const t = run.time;
    if (!still) this.age.value += dt;
    this.poseCharger(run, t, still);
    this.scene.updateMatrixWorld();
    this.poseGas(run, t, dt);
    this.poseHood(run, t, dt, still);
    this.poseShell(run, t, still);
    this.poseCrew(run, t, dt, still);
    this.poseRings(run, t);

    // The room.
    this.foul.value += (run.haze - this.foul.value) * (1 - Math.exp(-dt * 6)); if (dt === 0) this.foul.value = run.haze;
    for (const f of this.fog) f.visible = this.foul.value > 0.01;
    this.turned += dt * (run.fans ? 26 : 1.2); this.blades.rotation.z = still ? 0 : this.turned;
    const leaked = run.puffs.some((p) => t > p.endsAt && p.lost > 0.5) || run.phase === 'seal' && run.time > run.lidAt + 0.6; this.days.forEach((d, i) => { d.visible = leaked === !!i; });
    const { ram } = run, cross = ram && ram.hit === null ? 1 : run.phase === 'big' && t < run.big!.blowsAt ? 0.8 : 0, blink = still ? 0.6 : +((t * 5) % 1 < 0.55);
    this.alarm.value = cross * blink; for (const b of this.beacons) b.intensity = 26 * cross * blink;
    // He bends the bars, they spring back, and not quite all the way.
    const hits = run.rams.filter((r) => t >= r.hitsAt), since = hits.length ? t - hits.at(-1)!.hitsAt : 9;
    this.bulge.value = 0.06 * hits.length + (since < 3 ? 0.42 * Math.exp(-since * 4.5) * Math.cos(since * 17) + 0.1 * Math.exp(-since * 1.6) : 0) * smooth(0, 0.03, since);
    this.poseBits(since, hits.length, still);
    const hop = still ? 0 : Math.max(0, 0.9 * since - 4.2 * since * since); this.bowl.position.y = FLOOR + hop; this.bowl.rotation.z = hop * 2.2; this.bowl.rotation.y = hits.length * 0.7 + (hop ? since * 2 : 0);
    this.jolt = Math.max(0, this.jolt * Math.exp(-dt * 7));
    this.rattle.value = still ? 0 : this.jolt * 0.05 * Math.sin(t * 95);
    const rumble = run.phase === 'big' ? 0.012 * smooth(0, 2, t - run.big!.swellsAt) : 0, shake = still ? 0 : this.jolt * 0.075 + 0.09 * this.blast.value + rumble;
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private poseCharger(run: StinkRun, t: number, still: boolean): void {
    const { charger } = this, { up, x } = run.sway(), { ram } = run, s: Stance = { up, x, lunge: 0, roll: 0, paw: 0, angry: 0, mouth: 0, turn: 0, nod: 0, breath: still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.9) };
    // His head follows the hood: he does not trust it.
    s.turn = 0.34 + 0.3 * smooth(3.4, 0.4, Math.abs(run.hood.x - 1.8)); s.nod = 0.16 * Math.max(-1, Math.min(1, (run.hood.y - 4.6) / 1.5)) * smooth(3.6, 1, Math.abs(run.hood.x - 1.8)) + (still ? 0 : 0.025 * Math.sin(t * 1.3));
    if (ram) {
      const k = (t - ram.warnsAt) / (ram.hitsAt - ram.warnsAt), after = t - ram.hitsAt;
      if (after < 0) { s.paw = smooth(0, 0.15, k) * (1 - smooth(0.82, 0.95, k)); s.lunge = -0.6 * smooth(0, 0.7, k) + 1.24 * smooth(0.91, 1, k); s.roll = -0.2 * smooth(0, 0.7, k) + 0.52 * smooth(0.91, 1, k); s.turn += 0.55 * smooth(0.1, 0.6, k); s.angry = smooth(0, 0.2, k); s.mouth = 0.4 + 0.4 * Math.sin(t * 13); }
      else { const held = Math.max(0, after - 0.09); s.lunge = 0.64 * Math.exp(-held * 3.2) - 0.12 * smooth(0.1, 0.7, after) * smooth(1.6, 0.8, after); s.roll = 0.32 * Math.exp(-held * 3.6) * Math.cos(held * 8); s.turn += 0.55 * Math.exp(-held * 3) + 0.16 * Math.sin(held * 13) * Math.exp(-held * 2.2) * smooth(0, 0.2, held); s.angry = Math.exp(-after * 3); s.mouth = Math.exp(-after * 4); }
      if (after >= 0 && this.struck < ram.hitsAt) { this.struck = ram.hitsAt; this.jolt = ram.hit ? 3 : 2.6; }
    }
    const { swell } = charger;
    swell.fill(0);
    let blowing = 0;
    for (const p of run.puffs) {
      if (t < p.swellsAt || t > p.endsAt + 0.6) continue;
      const i = IDS.indexOf(p.sac), big = p.size > 2, near = Math.min(1, (t - p.swellsAt) / (p.blowsAt - p.swellsAt)), over = (t - p.blowsAt) / (p.endsAt - p.blowsAt);
      const v = over < 0 ? near ** 1.3 * (big ? 1.5 : 1) * (1 + (still ? 0 : 0.09 * Math.sin(t * (18 + 26 * near)) * near)) : Math.max(-0.35, (big ? 1.5 : 1) * (1 - 1.25 * over)) * (over > 1 ? Math.max(0, 1 - (t - p.endsAt) / 0.6) : 1) + (still || over > 1 ? 0 : 0.07 * Math.sin(t * 55));
      swell[i] = Math.abs(v) > Math.abs(swell[i]) ? v : swell[i];
      if (p.sac === 'mouth') { s.mouth = Math.max(s.mouth, over < 0 ? 0.5 * near ** 2 : over < 1 ? 1 : 0); s.nod += over < 0 ? 0.12 * near : -0.06; s.turn += 0.15 * near; }
      if (over >= 0 && over < 1) blowing = Math.max(blowing, big ? 1 : 0.35);
      if (big && over < 0) { s.paw = 0.4 * near; s.angry = Math.max(s.angry, 0.3 * near); s.mouth = Math.max(s.mouth, 0.35 * near); } // he strains
      if (big && over >= 0 && over < 1) s.mouth = 0.8;
    }
    if (!still) { s.x += blowing * 0.012 * Math.sin(t * 71); s.breath += blowing * 0.8 * Math.sin(t * 47); }
    if (t > run.lidAt + 0.4) s.nod -= 0.1; // all done, and very content
    charger.pose(s, still ? 0 : t);
  }

  /** Where the gas comes out, and which way. */
  private vent(run: StinkRun, sac: SacId, t: number): T.Vector3 { const p = run.place(sac, t); return new T.Vector3(p.x, p.y, DEEP + 0.35); }

  private poseGas(run: StinkRun, t: number, dt: number): void {
    const { wisps } = this, rnd = () => chance(this.seed++ * 1.37 + run.seed % 1000);
    for (const p of run.puffs) {
      if (t < p.blowsAt || t - dt > p.endsAt || dt === 0) continue;
      const big = p.size > 2, rate = big ? 95 : 46 * Math.min(1.4, p.size), near = run.pull(p.sac), v = this.vent(run, p.sac, t), out = { rump: [-1.1, 0.25], thigh: [-0.3, -0.7], belly: [0.1, -0.8], back: [-0.4, 0.9], ridge: [0.1, 1], neck: [0.5, 0.9], elbow: [0.3, -0.5], mouth: [1.1, -0.15] }[p.sac];
      let owed = (this.owed.get(p.id) ?? 0) + rate * Math.min(dt, 0.1);
      for (; owed >= 1; owed--) {
        if (wisps.length >= WISPS) break;
        const caught = rnd() < near, a = rnd() * 6.283, k = rnd(), fast = (big ? 2.5 : 1.7) * (0.6 + 0.8 * rnd());
        wisps.push({ born: t - rnd() * Math.min(dt, 0.1), life: caught ? 0.3 + 0.12 * rnd() : (big ? 2.1 : 1.7) + 0.9 * rnd(), x: v.x + Math.cos(a) * 0.14 * k * (big ? 1.8 : 1), y: v.y + Math.sin(a) * 0.14 * k * (big ? 1.8 : 1), z: v.z, vx: out[0] * fast + Math.cos(a) * 0.55, vy: out[1] * fast + Math.sin(a) * 0.55, vz: 1.1 * rnd(), small: 0.1 + 0.05 * rnd(), wide: caught ? 0.2 : (big ? 0.85 : 0.62) + 0.35 * rnd(), dice: rnd() * 40, caught, thick: caught ? 0.85 : 0.62 });
      }
      this.owed.set(p.id, owed);
    }
    if (t > run.doneAt + 2.15 && t - dt <= run.doneAt + 2.15 && dt) { const v = this.vent(run, 'rump', t); for (let i = 0; i < 12; i++) wisps.push({ born: t + i * 0.02, life: 1 + rnd(), x: v.x, y: v.y, z: v.z, vx: -1.2 * rnd() - 0.4, vy: 0.5 * rnd(), vz: 0.4, small: 0.08, wide: 0.4 + 0.2 * rnd(), dice: rnd() * 40, caught: false, thick: 0.6 }); } // he has the last word
    if (run.into === 'canisters' && run.fill > 0.02 && t > run.doneAt + 0.82 && t < run.doneAt + 1.1 && dt) for (let i = 0; i < 3; i++) wisps.push({ born: t, life: 0.9 + 0.5 * rnd(), x: SHELL.x, y: 2.05, z: SHELL.z, vx: 0.5 * rnd() - 0.25, vy: 2 + 1.4 * rnd(), vz: 0.3 * rnd(), small: 0.05, wide: 0.3 + 0.2 * rnd(), dice: rnd() * 40, caught: false, thick: 0.6 }); // the gun tries it out
    this.wisps = wisps.filter((w) => t < w.born + w.life);
    const at = this.before(run.hood, HOSE - 0.1), m = new T.Matrix4(), q = new T.Quaternion(), pos = new T.Vector3(), size = new T.Vector3();
    let i = 0;
    for (const w of this.wisps) {
      const s = Math.max(0, t - w.born), k = s / w.life;
      if (w.caught) { // into the hood, in a curl
        const e = k * k * (3 - 2 * k), a = w.dice + k * 5, r = 0.2 * Math.sin(k * Math.PI);
        pos.set(w.x + w.vx * 0.12 * (1 - e) * k * 4, w.y + w.vy * 0.12 * (1 - e) * k * 4, w.z).lerp(at, e); pos.x += Math.cos(a) * r; pos.y += Math.sin(a) * r;
        size.setScalar(w.small + (w.wide - w.small) * Math.sin(Math.min(1, k * 1.3) * Math.PI * 0.6));
        this.gasData.setXYZW(i, w.thick * smooth(0, 0.12, k) * (1 - smooth(0.82, 1, k)), w.dice, 1.35, s);
      } else {
        const drag = (1 - Math.exp(-s * 2.4)) / 2.4, pull = run.fans ? smooth(0, 0.6, t - run.fansAt) : 0;
        pos.set(w.x + w.vx * drag, w.y + w.vy * drag + 0.22 * s * s * 0.5 + pull * 2 * s, w.z + w.vz * drag);
        size.setScalar(w.small + (w.wide - w.small) * (1 - Math.exp(-s * 2.2)) * (1 + 0.25 * s));
        this.gasData.setXYZW(i, w.thick * smooth(0, 0.07, k) * (1 - k) ** 1.2, w.dice, 1.25 - 0.4 * k, s);
      }
      m.compose(pos, q.setFromAxisAngle(FACE, w.dice + (w.caught ? k * 2 : s * 0.25)), size); this.gas.setMatrixAt(i++, m);
    }
    this.gas.count = i; this.gas.visible = i > 0; this.gas.instanceMatrix.needsUpdate = this.gasData.needsUpdate = true;
    const blowing = run.puffs.find((p) => t > p.blowsAt && t < p.endsAt); // it lights things up a little
    if (blowing) this.sick.position.copy(this.vent(run, blowing.sac, t)).setZ(1.3);
    this.sick.intensity += ((blowing ? (blowing.size > 2 ? 22 : 9) : 0) - this.sick.intensity) * Math.min(1, dt * 8);
  }

  private poseBits(since: number, hit: number, still: boolean): void {
    this.bits.visible = !still && since < 1.4;
    if (!this.bits.visible) return;
    const m = new T.Matrix4(), q = new T.Quaternion(), pos = new T.Vector3(), size = new T.Vector3();
    for (let i = 0; i < BITS; i++) {
      const r = (n: number) => chance(i * 3.1 + hit * 17 + n * 0.77), spark = i < 34, a = r(1) * Math.PI * 2, fast = spark ? 1.2 + 3.4 * r(2) : 0.25 * r(2), life = spark ? 0.22 + 0.4 * r(3) : 0.5 + 0.8 * r(3), s = since - (spark ? 0 : 0.55 * r(4) ** 2), vx = Math.cos(a) * fast, vy = Math.sin(a) * fast + (spark ? 0.8 : 0), drop = spark ? 5 : 3.2;
      if (spark) { pos.set(-0.15 + (r(5) - 0.5) * 1.5 + vx * s, FLOOR + 1.55 + (r(6) - 0.5) * 1.3 + vy * s - drop / 2 * s * s, BARS + 0.25 + 0.8 * s); q.setFromAxisAngle(FACE, Math.atan2(vy - drop * s, vx)); size.set(0.05 + 0.03 * Math.hypot(vx, vy - drop * s), 0.022, 1); }
      else { pos.set((r(5) - 0.5) * 5, TOP - 0.02 - 0.12 * r(8) + vy * s - drop / 2 * s * s, BARS + 0.1 + 0.3 * r(6)); q.setFromAxisAngle(FACE, a + s * 3); size.setScalar(0.02 + 0.045 * r(7)); }
      this.bitData.setXY(i, s < 0 || s > life ? 0 : 1 - (s / life) ** 2, +spark); this.bits.setMatrixAt(i, m.compose(pos, q, size));
    }
    this.bits.instanceMatrix.needsUpdate = this.bitData.needsUpdate = true;
  }

  private poseHood(run: StinkRun, t: number, dt: number, still: boolean): void {
    const { hood } = this, p = this.before(run.hood, HOSE), v = dt ? { x: (run.hood.x - this.was.x) / dt, y: (run.hood.y - this.was.y) / dt } : { x: 0, y: 0 }, k = 1 - Math.exp(-dt * 12);
    this.was = { ...run.hood };
    this.tilt.x += (Math.max(-1, Math.min(1, v.x / 9)) - this.tilt.x) * k; this.tilt.y += (Math.max(-1, Math.min(1, v.y / 9)) - this.tilt.y) * k;
    const daze = run.dazed ? Math.exp(-(t - run.hitAt) * 1.4) : 0, low = smooth(FLOOR + 0.2, FLOOR - 0.35, run.hood.y), hum = Math.min(1, run.drawing), done = smooth(0, 0.6, t - run.lidAt);
    p.z += (run.hitAt > 0 ? 1.1 * daze * Math.exp(-(t - run.hitAt) * 2) : 0) + (still ? 0 : hum * 0.012 * Math.sin(t * 63));
    hood.position.copy(p);
    hood.rotation.set(-0.12 + this.tilt.y * 0.5 + 0.9 * low * (1 - done) + daze * Math.sin(t * 11), -this.tilt.x * 0.6 + 0.12 + daze * 1.3 * Math.sin(t * 8), daze * Math.sin(t * 6.5) * 1.1);
    this.suck.value = hum;
    this.down.visible = !!run.ram && run.ram.hit === null && run.hood.y > FLOOR - 0.12; this.down.position.set(p.x, p.y - 1.05, HOSE + 0.3);
    hood.updateMatrixWorld();
    // Lumps of gas go down the hose.
    if (run.drawing > 0.25 && t > this.lumpAt + 0.13) { this.lumpAt = t; this.lumps.push({ from: t, big: Math.min(1, 0.35 + run.drawing * 0.4) }); }
    if (this.lumpAt > t) this.lumpAt = 0;
    this.lumps = this.lumps.filter((l) => t - l.from < 0.75);
    const a = hood.localToWorld(new T.Vector3(0, -0.02, 0.3)), out = hood.localToWorld(new T.Vector3(0, -0.35, 0.95)).sub(a), gone = smooth(0.05, 0.5, t - run.lidAt), small = run.into === 'canisters', b = small ? this.cans.neck(run) : new T.Vector3(SHELL.x, NECK + 0.1, SHELL.z);
    b.x -= 0.55 * gone; b.y += 0.42 * gone + (gone ? 0.12 * Math.sin(gone * Math.PI) : 0); b.z += 0.5 * gone;
    const span = Math.max(0.35, Math.min(1.5, (a.y - b.y) * 0.55 + 0.25)); out.multiplyScalar(0.55 + 0.35 * span);
    this.hose.bend(a, out, b, new T.Vector3(0.35 * (1 - gone), 0.5 + 0.35 * span, 0.5 + 0.3 * span), this.lumps.map((l) => [(t - l.from) / 0.7, l.big]), still ? 0 : hum, t);
    this.collar.scale.setScalar(small ? 0.62 : 1); this.collar.position.copy(b); this.collar.rotation.set(-0.3 - 0.5 * gone, 0, 0.5 * gone);
  }
  private collar = new T.Group();

  private poseShell(run: StinkRun, t: number, still: boolean): void {
    const { shell, cone, arm } = this, gone = Math.max(0, run.leaving), sunk = run.leaving > 0 ? gone ** 2 * 9 : 0, down = smooth(0.12, 0.5, t - run.lidAt), near = smooth(0, 0.3, t - run.lidAt);
    const cans = run.into === 'canisters'; arm.visible = !cans; this.cans.show(cans); if (this.smelly) this.smelly.position.x = cans ? 0.04 : 0.3; if (cans) this.cans.pose(run, sunk, still);
    this.level.value = run.fill; this.boil.value = Math.min(1, run.drawing);
    shell.position.set(SHELL.x + (still ? 0 : 0.008 * run.drawing * Math.sin(t * 81)), -sunk, SHELL.z); shell.visible = !cans && sunk < 9;
    // The nose comes over on its arm, and is screwed down a little with every turn.
    const turns = run.rules.turns, since = Math.min(1, (t - run.turnedAt) / 0.12), at = run.phase === 'done' ? turns : Math.max(0, run.turned - 1 + since * +(run.turned > 0)), hang = (1 - near) * 1.05, left = t - run.doneAt;
    cone.position.set(SHELL.x + hang, NECK + 0.42 * (1 - down) + 0.15 * (1 - at / turns) - sunk, SHELL.z - 0.35 * (1 - near)); cone.rotation.y = -at * Math.PI * 0.55; cone.visible = !cans && sunk < 9;
    const free = smooth(0.1, 0.55, left); arm.position.set(cone.position.x + free * 1.05, NECK + 0.42 * (1 - down) + 0.15 * (1 - Math.min(at, turns) / turns) * +(left < 0) + 0.34 * free, cone.position.z - free * 0.3);
    this.blast.value = smooth(0, 0.08, gone) * Math.exp(-gone * 2.6); this.blastAge.value = gone;
    this.smoke.visible = gone > 0 && gone < 4; this.smoke.position.set(SHELL.x, 0.35 + gone, SHELL.z + 0.7); this.smoke.scale.set(1.7 + gone * 1.8, 1.2 + gone * 1.9, 1);
  }

  private poseCrew(run: StinkRun, t: number, dt: number, still: boolean): void {
    const { masked, mate, face } = this, { ram } = run, done = t - run.doneAt, s = still ? 0 : t, big = run.big, scare = ram && t < ram.hitsAt + 0.5 ? 1 : big ? smooth(0, 1, t - big.swellsAt) : 0, out = run.fans ? smooth(0, 0.35, t - run.fansAt) * (1 - smooth(1.7, 2.3, t - run.fansAt)) : 0;
    masked.body.position.set(-1.72, 0, 0.75); masked.body.rotation.set(0, Math.PI + 0.42, 0);
    mate.body.position.set(-0.72, 0, 0.25); mate.body.rotation.set(0, Math.PI - 0.25, 0);
    const missing = run.puffs.some((p) => t > p.blowsAt + 0.15 && t < p.endsAt + 0.5 && p.lost > 0.25);
    if (done > 0.15) { if (still) { masked.hurl(0, 0, 0, 0); mate.salute(); } else { masked.cheer(s); mate.salute(); } }
    else if (ram && ram.hit !== false && t < ram.hitsAt + 0.7) { masked.flail(s); mate.windUp(0.75 * smooth(0, 0.4, t - ram.warnsAt), 1, s); }
    else if (run.lidOn) { masked.flail(s * 0.8); mate.gag(s, 0.6); }
    else if (big) { masked.windUp(0.5 * scare, 1, s); mate.balance(s, scare); }
    else { masked.balance(s * 0.4, 0.05); mate.gag(s, missing ? 1 : 0.35 + 0.5 * run.haze); }
    if (out > 0) { mate.body.rotation.x = -1.5 * out; mate.body.position.y = 0.16 * out; mate.body.position.z += 0.6 * out; mate.balance(0, 0.2); } // flat on his back, until the air is better
    // Nobody gets from one pose to another in no time.
    const k = dt ? 1 - Math.exp(-dt * 13) : 1;
    for (const { body } of [masked, mate]) body.traverse((o) => { const was = this.poses.get(o); if (!was) { this.poses.set(o, o.quaternion.clone()); return; } was.slerp(o.quaternion, k); o.quaternion.copy(was); });
    if (done > 0.15) face.set(0.5, -0.4); else if (out > 0.3) face.set(0.35, 0.8, 1); else face.set(scare ? 0.9 : 0.18 + 0.35 * +missing, 0.35 + 0.65 * Math.max(scare, +missing), missing && Math.sin(t * 5) > 0.2 ? 1 : 0);
  }

  private poseRings(run: StinkRun, t: number): void {
    const live = run.live.filter((p: Puff) => t >= p.swellsAt);
    this.rings.forEach(({ mesh, near, left }, i) => {
      const p = live[i];
      mesh.visible = !!p && run.phase !== 'done';
      if (!p) return;
      const k = Math.min(1, (t - p.swellsAt) / (p.blowsAt - p.swellsAt)), on = run.near(p.sac), at = run.place(p.sac);
      mesh.position.set(at.x, at.y, DEEP); mesh.scale.setScalar(2 * (SNUG + MISSES) * 0.62 * (1 + 0.9 * (1 - k) ** 1.5));
      near.value = on; left.value = smooth(0, 0.12, t - p.swellsAt) * (t > p.blowsAt ? 0.45 * (1 - on) : 0.95) * (i && t < live[0].endsAt && !on ? 0.4 : 1); // the next one waits its turn
    });
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void { this.cans.showEverything(); this.shell.visible = this.cone.visible = this.arm.visible = true; this.smoke.visible = this.gas.visible = true; this.gas.count = 1; this.down.visible = this.bits.visible = true; for (const r of this.rings) r.mesh.visible = true; for (const f of this.fog) f.visible = true; for (const d of this.days) d.visible = true; }

  private buildRoom(): void {
    const { scene, kit: k } = this, add = this.add.bind(this);
    // The lower deck, with the tube the shell goes down.
    const deck = new T.MeshStandardNodeMaterial(), q = positionGeometry.xy, d = q.sub(vec2(SHELL.x, -SHELL.z)).length(), dirt = patches(q.mul(0.3)), fine = patches(q.mul(1.9)), seam = (v: T.Node<'float'>, every: number) => smoothstep(0.008, 0.02, v.div(every).fract().sub(0.5).abs().mul(every)).oneMinus();
    const angle = q.y.add(SHELL.z).atan(q.x.sub(SHELL.x)).div(Math.PI * 2).mul(20).fract(), band = smoothstep(HOLE + 0.24, HOLE + 0.23, d).mul(smoothstep(HOLE + 0.07, HOLE + 0.08, d)).mul(smoothstep(0.12, 0.3, fine.add(dirt.mul(0.4)))), lines = seam(q.x.add(0.2), 1.5).max(seam(q.y.add(0.45), 1.5));
    const slime = smoothstep(0.7, 1, patches(q.mul(0.17).add(0.37)).add(fine.mul(0.12)));
    deck.colorNode = Fn(() => mix(mix(mix(color(0x3f4642), color(0x2b312f), dirt).mul(fine.mul(0.12).add(0.9)).mul(lines.mul(0.7).oneMinus()), color(0x4a4d12), slime.mul(0.55)), mix(color(0x14130f), color(0xc7a01c), smoothstep(0.47, 0.53, angle)), band))();
    deck.roughnessNode = float(0.6).sub(dirt.mul(0.14)).sub(slime.mul(0.35)).add(band.mul(0.15)); deck.metalnessNode = float(0.25).mul(band.oneMinus());
    const s = new T.Shape([[-9, -9], [9, -9], [9, 5], [-9, 5]].map(([x, y]) => new T.Vector2(x, y)));
    s.holes.push(new T.Path(Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return new T.Vector2(SHELL.x + Math.cos(a) * HOLE, -SHELL.z + Math.sin(a) * HOLE); })));
    const floor = add(new T.ShapeGeometry(s), deck, scene); floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    const tube = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), y = positionWorld.y;
    tube.colorNode = vec3(0.03, 0.034, 0.036).add(vec3(1.3, 1.1, 0.25).mul(smoothstep(0.035, 0.02, y.div(0.5).fract().sub(0.5).abs().mul(0.5))).mul(0.6)).mul(smoothstep(-6, 0, y)).add(vec3(5, 1.5, 0.3).mul(this.blast).mul(smoothstep(-0.2, -3.4, y).add(0.008)));
    add(new T.CylinderGeometry(HOLE, HOLE, 7, 40, 1, true).translate(SHELL.x, -3.5, SHELL.z), tube, scene, false);
    add(lathe([[HOLE - 0.01, -0.08], [HOLE - 0.01, 0.025], [HOLE + 0.05, 0.025], [HOLE + 0.06, 0]], 48).translate(SHELL.x, 0, SHELL.z), k.steel, scene);

    const sheet = finish(0x4d5852, { rough: 0.62, metal: 0.3, worn: 0.35 }), dark: T.BufferGeometry[] = [], mid: T.BufferGeometry[] = [], steel: T.BufferGeometry[] = [], panels: T.BufferGeometry[] = [], glow: T.BufferGeometry[] = [], copper: T.BufferGeometry[] = [], olive: T.BufferGeometry[] = [], yellow: T.BufferGeometry[] = [];
    for (let i = -3; i <= 3; i++) {
      const x = i * 1.7 + 0.3;
      panels.push(block(x, 1.3, UNDER - 0.08, 1.6, 2.7, 0.1, 0.03));
      dark.push(block(x + 0.85, 1.3, UNDER + 0.02, 0.13, 2.7, 0.2, 0.03));
      mid.push(block(x, 0.2, UNDER, 1.5, 0.05, 0.06, 0.01), block(x, 0.3, UNDER, 1.5, 0.05, 0.06, 0.01));
    }
    // Pipes along the wall, and a lamp under the cage.
    steel.push(bar([-5, 2.32, UNDER + 0.16], [5, 2.32, UNDER + 0.16], 0.05)); copper.push(bar([-5, 2.18, UNDER + 0.13], [5, 2.18, UNDER + 0.13], 0.03), bar([-2.4, 0, UNDER + 0.13], [-2.4, 2.18, UNDER + 0.13], 0.03));
    for (const x of [-0.95, 0.95]) { dark.push(block(x, 2.5, 0.75, 1.1, 0.07, 0.2, 0.02)); glow.push(block(x, 2.455, 0.75, 1, 0.03, 0.12, 0.01)); }
    // Shells that wait their turn, along the wall.
    for (const [x, z] of [[2.42, -0.75], [2.3, -1.0], [0.45, -0.95]] as const) { const g = (steps: [number, number][]) => lathe(steps, 26).translate(x, 0, z); olive.push(g([[0, 0], [0.24, 0], [0.26, 0.03], [0.26, 1.02], [0.22, 1.05]])); steel.push(g([[0.262, 0.1], [0.27, 0.12], [0.27, 0.17], [0.262, 0.19]])); yellow.push(g([[0.263, 0.78], [0.265, 0.79], [0.265, 0.87], [0.263, 0.88]])); mid.push(g([[0.22, 1.04], [0.21, 1.14], [0.15, 1.34], [0.05, 1.5], [0, 1.52]])); }
    // Above the cage: ducts, and the fan that has to deal with all this.
    dark.push(block(0, 6.55, 0.2, 9, 0.3, 3.4, 0.03), block(0, 7.7, -0.6, 9, 0.5, 0.6, 0.03));
    panels.push(...[-4, -2, 0, 2, 4].map((x) => block(x, 7.6, -1, 1.9, 2.4, 0.1, 0.03)));
    steel.push(bend([[-5, 7.05, 0.5], [-1.6, 7.05, 0.5], [-1.1, 7.05, 0.5], [-0.75, 7.3, 0.5], [-0.72, 8.4, 0.5]], 0.17, 18, 60), ...[-4, -3.1, -2.2, -1.3].map((x) => bar([x - 0.03, 7.05, 0.5], [x + 0.03, 7.05, 0.5], 0.19, 18)));
    copper.push(bar([0.2, 6.83, 0.9], [5, 6.83, 0.9], 0.035), bar([0.2, 6.95, 0.9], [5, 6.95, 0.9], 0.035));
    const fx = 1.35, fy = 7.42; dark.push(bare(new T.TorusGeometry(0.46, 0.06, 10, 36)).translate(fx, fy, 0.35), bare(new T.CylinderGeometry(0.44, 0.44, 0.1, 32).rotateX(Math.PI / 2)).translate(fx, fy, -0.2)); steel.push(...[0.15, 0.3].map((r) => bare(new T.TorusGeometry(r, 0.009, 6, 30)).translate(fx, fy, 0.42)), ...[0, 1, 2, 3].map((i) => { const a = i * Math.PI / 4; return bar([fx - Math.cos(a) * 0.44, fy - Math.sin(a) * 0.44, 0.42], [fx + Math.cos(a) * 0.44, fy + Math.sin(a) * 0.44, 0.42], 0.008, 6); }));
    this.blades.add(assemble(k, { mid: [0, 1, 2, 3, 4].map((i) => block(0, 0.24, 0, 0.2, 0.34, 0.02, 0.004).rotateY(0.6).rotateZ((i / 5) * Math.PI * 2)), steel: [bare(new T.CylinderGeometry(0.07, 0.07, 0.12, 16).rotateX(Math.PI / 2))] })); this.blades.position.set(fx, fy, 0.2); scene.add(this.blades);
    add(mergeGeometries(panels)!, sheet, scene, false);
    scene.add(assemble(k, { dark, mid, steel, copper, olive, yellow }));
    add(mergeGeometries(glow)!, new T.MeshBasicMaterial({ color: new T.Color(2.4, 1.9, 1.1) }), scene, false);
  }

  /** The cage: a floor he has not been kind to, a back wall he has been worse to, and bars. */
  private buildCage(): void {
    const { scene, kit: k } = this, add = this.add.bind(this);
    const wall = new T.MeshStandardNodeMaterial(), p = positionGeometry, damp = patches(p.xy.mul(0.24)), fine = patches(p.xy.mul(1.5)), rows = smoothstep(0.01, 0.03, p.y.div(1.1).fract().sub(0.5).abs().mul(1.1)).oneMinus().max(smoothstep(0.01, 0.03, p.x.add(0.4).div(1.55).fract().sub(0.5).abs().mul(1.55)).oneMinus());
    // Long scratches, in threes.
    const lean = p.x.mul(0.86).add(p.y.mul(0.5)), claws = smoothstep(0.03, 0.012, lean.div(1.7).fract().sub(0.5).abs().mul(1.7).sub(0.12).abs().min(lean.div(1.7).fract().sub(0.5).abs().mul(1.7))).mul(smoothstep(0.55, 0.75, patches(p.xy.mul(vec2(0.21, 0.27)).add(0.13)))).mul(smoothstep(0.2, 0.5, fine));
    const drips = smoothstep(0.35, 0.75, patches(vec2(p.x.mul(0.9), p.y.mul(0.12).add(0.4)))).mul(smoothstep(6.3, 3.2, p.y));
    wall.colorNode = Fn(() => mix(mix(mix(color(0x46504a), color(0x2f3732), damp).mul(fine.mul(0.15).add(0.88)), color(0x4b4d15), drips.mul(0.7)).mul(rows.mul(0.65).oneMinus()), color(0xa3aca4), claws.mul(0.8)))();
    wall.roughnessNode = float(0.62).sub(drips.mul(0.3)).sub(claws.mul(0.25)); wall.metalnessNode = claws.mul(0.6).add(0.15);
    const back = add(new T.PlaneGeometry(12, 3.6).translate(0, FLOOR + 1.75, BACK), wall, scene, false); back.receiveShadow = true;
    const mat = new T.MeshStandardNodeMaterial(), f = positionWorld.xz, wet = smoothstep(0.45, 0.7, patches(f.mul(0.33).add(0.2))); mat.colorNode = Fn(() => mix(mix(color(0x3d423a), color(0x55574a), patches(f.mul(1.2))), color(0x5e6012), wet.mul(0.7)))(); mat.roughnessNode = float(0.75).sub(wet.mul(0.5)); mat.metalnessNode = float(0.1);
    add(block(0, FLOOR - 0.03, (BACK + BARS) / 2, 12, 0.06, BARS - BACK + 0.1, 0.01), mat, scene);
    const dark = [block(0, FLOOR - 0.2, -0.4, 12, 0.3, 3.7, 0.02)], mid = [block(0, FLOOR - 0.17, BARS + 0.05, 12, 0.36, 0.14, 0.02)], steel: T.BufferGeometry[] = [], yellow: T.BufferGeometry[] = [];
    for (let x = -5.04; x <= 5.1; x += 0.56) { const g = bare(new T.CylinderGeometry(0.032, 0.032, TOP - FLOOR + 0.14, 10, 24)); steel.push(g.translate(x, (TOP + FLOOR) / 2 + 0.05, BARS)); mid.push(lathe([[0.032, 0], [0.062, 0], [0.062, 0.05], [0.05, 0.065], [0.032, 0.065]], 12).translate(x, FLOOR, BARS)); }
    for (const y of [FLOOR + 0.5, TOP - 0.45]) steel.push(bare(new T.CylinderGeometry(0.024, 0.024, 12, 8, 90)).rotateZ(Math.PI / 2).translate(0, y, BARS));
    const m = finish(0x8f9a98, { rough: 0.38, metal: 0.8, worn: 0.4 }), h = smoothstep(FLOOR, FLOOR + 1.6, positionLocal.y).mul(smoothstep(TOP + 0.1, TOP - 1.4, positionLocal.y)); const dent = positionLocal.x.add(0.15).div(1.15).pow2().add(positionLocal.y.sub(FLOOR + 1.55).div(1.05).pow2()).negate().exp().mul(this.bulge).mul(h);
    m.positionNode = positionLocal.add(vec3(this.rattle.mul(h).add(dent.mul(positionLocal.x.add(0.15)).mul(0.35)), 0, this.rattle.mul(h).mul(1.6).add(dent)));
    scene.add(assemble(k, { dark, mid }));
    add(mergeGeometries(steel)!, m, scene).castShadow = false; // stripes all over him hide what he looks like
    // Hazard stripes on the edge of the floor, and arrows that say where the hose belongs when he gets angry.
    const strip = new T.MeshStandardNodeMaterial({ roughness: 0.6 }), sp = positionGeometry, stripe = sp.x.add(sp.y).mul(4.2).fract();
    strip.colorNode = mix(color(0x15140f), color(0xc99f1a), smoothstep(0.47, 0.53, stripe)).mul(patches(sp.xy.mul(1.8)).mul(0.35).add(0.65)); strip.emissiveNode = vec3(3.2, 0.25, 0.08).mul(this.alarm).mul(smoothstep(0.47, 0.53, stripe));
    add(new T.PlaneGeometry(12, 0.1).translate(0, FLOOR - 0.05, BARS + 0.125), strip, scene, false);
    for (const s of [-1, 1]) { yellow.push(bare(new T.CylinderGeometry(0.1, 0.12, 0.08, 18)).translate(s * 2.2, TOP + 0.33, BARS + 0.2)); }
    scene.add(assemble(k, { yellow }));
    const dome = new T.MeshStandardNodeMaterial({ color: 0x7a1510, roughness: 0.3 }); dome.emissiveNode = vec3(5, 0.5, 0.16).mul(this.alarm).add(vec3(0.12, 0.01, 0.005));
    add(mergeGeometries([-1, 1].map((s) => bare(new T.SphereGeometry(0.095, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.3, 1)).translate(s * 2.2, TOP + 0.37, BARS + 0.2)))!, dome, scene, false);
    // His bowl, and what is left of his toy.
    const { bowl } = this; bowl.position.set(2.05, FLOOR, 0.98); bowl.add(assemble(k, { orange: [lathe([[0.2, 0], [0.23, 0.01], [0.19, 0.15], [0.17, 0.15], [0.15, 0.05], [0, 0.05]], 26)], steel: [bare(new T.SphereGeometry(0.06, 10, 8)).translate(0.03, 0.1, 0), bare(new T.CylinderGeometry(0.02, 0.02, 0.24, 8).rotateZ(1.1)).translate(-0.05, 0.14, 0.02)] })); scene.add(bowl);
  }

  private buildShell(): void {
    const { scene, shell, cone, arm, kit: k } = this, R = 0.4;
    const coat = { ...k, olive: finish(0x5f6a4a, { rough: 0.5, metal: 0.25, worn: 0.6 }), yellow: finish(0xc3cc2a, { rough: 0.5, metal: 0.1, worn: 0.5 }) };
    shell.add(assemble(coat, {
      copper: [lathe([[R + 0.002, 0.16], [R + 0.022, 0.18], [R + 0.022, 0.27], [R + 0.002, 0.29]], 48)], steel: [lathe([[0, 0], [R - 0.05, 0], [R - 0.01, 0.03], [R - 0.01, 0.07], [R - 0.04, 0.09], [R, 0.12]], 48), lathe([[0.31, NECK - 0.02], [0.3, NECK], [0.3, NECK + 0.1], [0.24, NECK + 0.1], [0.22, NECK - 0.06]], 40), ...[0, 1, 2].map((i) => lathe([[0.3, NECK + 0.012 + i * 0.03], [0.312, NECK + 0.022 + i * 0.03], [0.3, NECK + 0.032 + i * 0.03]], 40))],
      olive: [lathe([[R, 0.12], [R, NECK - 0.07], [R - 0.03, NECK - 0.03], [0.31, NECK - 0.02]], 48)], yellow: [lathe([[R + 0.001, 0.36], [R + 0.003, 0.365], [R + 0.003, 0.42], [R + 0.001, 0.425]], 48), lathe([[R + 0.001, NECK - 0.2], [R + 0.003, NECK - 0.195], [R + 0.003, NECK - 0.13], [R + 0.001, NECK - 0.125]], 48)],
      dark: [-1, 1].map((s) => block(s * 0.165, 0.78, R - 0.055, 0.05, 0.72, 0.12, 0.015)).concat([block(0, 0.445, R - 0.03, 0.36, 0.05, 0.11, 0.015), block(0, 1.115, R - 0.03, 0.36, 0.05, 0.11, 0.015)]),
    }));
    // The window: how much is in it, and that it is not calm.
    const glass = new T.MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0 }), p = positionGeometry, at = p.y.sub(0.47).div(0.62), wave = p.x.mul(14).add(this.age.mul(6)).sin().mul(0.012).mul(this.boil.add(0.25)), inside = smoothstep(0.012, -0.012, at.sub(this.level).add(wave)), curl = patches(p.xy.mul(vec2(2.2, 1.3)).add(vec2(this.age.mul(0.11), this.age.mul(-0.35)))).mul(0.6).add(patches(p.xy.mul(5).add(vec2(this.age.mul(-0.2), this.age.mul(-0.6)))).mul(0.4)), line = smoothstep(0.03, 0.005, at.sub(this.level).add(wave).abs());
    const marks = smoothstep(0.012, 0.006, at.mul(5).fract().sub(0.5).abs().mul(0.12)).mul(smoothstep(0.03, 0.035, p.x));
    glass.colorNode = mix(vec3(0.02, 0.026, 0.024), vec3(0.2, 0.23, 0.02), inside); glass.emissiveNode = vec3(0.75, 0.9, 0.06).mul(inside).mul(curl.mul(1.15).add(0.25)).add(vec3(1.6, 1.8, 0.4).mul(line).mul(smoothstep(0.005, 0.02, this.level))).add(vec3(0.5, 0.5, 0.42).mul(marks));
    const win = this.add(new T.PlaneGeometry(0.29, 0.62).translate(0, 0.78, R + 0.004), glass, shell, false); win.receiveShadow = false;
    scene.add(shell);
    // The nose, which is also the lid.
    cone.add(assemble(coat, { steel: [lathe([[0.3, 0], [0.33, 0], [0.335, 0.02], [0.335, 0.07], [0.31, 0.09]], 40), lathe([[0.075, 0.6], [0.07, 0.66], [0.045, 0.72], [0, 0.73]], 24)], yellow: [lathe([[0.31, 0.085], [0.3, 0.15], [0.291, 0.19]], 40)], olive: [lathe([[0.29, 0.19], [0.265, 0.3], [0.215, 0.43], [0.14, 0.55], [0.075, 0.61]], 40)], dark: [0, 1, 2, 3, 4, 5].map((i) => block(0, 0.045, 0.325, 0.05, 0.07, 0.06, 0.012).rotateY((i / 6) * Math.PI * 2)) }));
    scene.add(cone);
    // The arm that brings it: a clamp around the nose, on a rail that comes in from the right.
    arm.add(assemble(k, { yellow: [block(0.98, 0.36, 0, 1.3, 0.1, 0.12, 0.02)], dark: [lathe([[0.27, 0.32], [0.33, 0.32], [0.33, 0.4], [0.24, 0.4]], 32), block(0.4, 0.36, 0, 0.18, 0.16, 0.2, 0.03)], steel: [bar([0.62, 0.36, 0], [0.62, 0.36, 0.16], 0.035)] }));
    scene.add(arm);
  }

  /** A clear funnel with a rubber lip: you see what goes in. */
  private buildHood(): void {
    const { hood, kit: k, scene } = this, ring = (r: number, z: number, thick: number, sides = 10) => bare(new T.TorusGeometry(r, thick, sides, 48)).translate(0, 0, z);
    hood.scale.setScalar(1.2);
    hood.add(assemble({ ...k, yellow: finish(0xe2b41c, { rough: 0.42, metal: 0.15, worn: 0.5 }) }, {
      rubber: [ring(RIM, -0.06, 0.038)], yellow: [ring(RIM - 0.012, 0, 0.026)], steel: [bare(new T.CylinderGeometry(0.115, 0.135, 0.1, 24).rotateX(Math.PI / 2)).translate(0, 0, 0.25), ring(0.13, 0.21, 0.014)],
      dark: [bare(new T.CylinderGeometry(0.1, 0.1, 0.12, 24).rotateX(Math.PI / 2)).translate(0, 0, 0.33), ...[0, 1, 2].map((i) => { const a = Math.PI / 2 + (i / 3) * Math.PI * 2; return bar([Math.cos(a) * (RIM - 0.01), Math.sin(a) * (RIM - 0.01), 0.005], [Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.22], 0.014, 8); }), bend([[-0.36, -0.12, 0.03], [-0.5, -0.12, 0.12], [-0.52, 0.02, 0.14], [-0.5, 0.14, 0.12], [-0.36, 0.14, 0.03]], 0.02, 8, 24), bend([[0.36, -0.12, 0.03], [0.5, -0.12, 0.12], [0.52, 0.02, 0.14], [0.5, 0.14, 0.12], [0.36, 0.14, 0.03]], 0.02, 8, 24)],
    }));
    const clear = new T.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, roughness: 0.12, metalness: 0 }), a = uv(), swirl = patches(vec2(a.x.mul(2).add(a.y.mul(0.7)).add(this.age.mul(1.3)), a.y.mul(0.9).sub(this.age.mul(1.8)))), hot = this.suck.clamp(0, 1);
    clear.colorNode = mix(vec3(0.55, 0.66, 0.66), vec3(0.4, 0.46, 0.05), hot); clear.emissiveNode = vec3(0.5, 0.62, 0.05).mul(hot).mul(swirl.mul(1.2).add(0.1)); clear.opacityNode = mix(float(0.16), swirl.mul(0.5).add(0.38), hot);
    const cone = this.add(new T.LatheGeometry([[RIM - 0.02, 0], [0.34, 0.06], [0.2, 0.17], [0.12, 0.22]].map(([r, y]) => new T.Vector2(r, y)), 40).rotateX(Math.PI / 2), clear, hood, false); cone.renderOrder = 11;
    scene.add(hood);
    this.collar.add(assemble(k, { yellow: [lathe([[0.12, -0.02], [0.27, -0.02], [0.28, 0], [0.28, 0.04], [0.25, 0.07], [0.12, 0.12]], 32)], dark: [lathe([[0.1, 0.1], [0.125, 0.11], [0.125, 0.2], [0.1, 0.21]], 24)] })); scene.add(this.collar);
  }

  private buildCrew(): void {
    const { scene, masked, mate, face, kit: k } = this;
    // A gas mask, for the one who has been here longer.
    const lens = new T.MeshStandardMaterial({ color: 0x10181a, roughness: 0.08, metalness: 0.3, emissive: 0x2a3208, emissiveIntensity: 0.5 });
    masked.head.add(assemble(k, {
      rubber: [bare(new T.SphereGeometry(0.108, 22, 16).scale(0.98, 1.16, 0.92)).translate(0, 0.078, -0.022), bare(new T.CylinderGeometry(0.036, 0.05, 0.06, 16).rotateX(Math.PI / 2)).translate(0, 0.03, -0.125)],
      olive: [bare(new T.CylinderGeometry(0.052, 0.052, 0.075, 20).rotateX(Math.PI / 2 - 0.35)).translate(0, 0.012, -0.178)], steel: [...[-1, 1].map((s) => bare(new T.TorusGeometry(0.034, 0.008, 8, 24)).rotateY(s * 0.3).translate(s * 0.043, 0.108, -0.112)), bare(new T.CylinderGeometry(0.054, 0.054, 0.012, 20).rotateX(Math.PI / 2 - 0.35)).translate(0, 0.02, -0.146)],
      dark: [block(0, 0.1, 0.02, 0.215, 0.022, 0.2, 0.006)],
    }));
    this.add(mergeGeometries([-1, 1].map((s) => bare(new T.SphereGeometry(0.034, 18, 10).scale(1, 1, 0.35)).rotateY(s * 0.3).translate(s * 0.043, 0.108, -0.112)))!, lens, masked.head, false);
    // And a clothes peg, for the one who has not.
    mate.head.add(face.group);
    face.group.add(assemble(k, { yellow: [-1, 1].map((s) => block(s * 0.0125, 0.012, 0, 0.012, 0.092, 0.02, 0.003).rotateZ(-s * 0.1).translate(0, 0.093, -0.137)), steel: [bare(new T.TorusGeometry(0.013, 0.0035, 6, 12)).translate(0, 0.108, -0.137)] }));
    scene.add(masked.body, mate.body);
  }

  /** The notices. */
  private paint(): void {
    const put = (m: T.Mesh, x: number, y: number, z: number, lean = 0) => { m.position.set(x, y, z); m.rotation.z = lean; this.scene.add(m); return m; };
    put(this.sign(1.05, 0.26, '#e9dfc3', '#17150f', ['STINKY'], [0.21]), -1.72, FLOOR - 0.24, BARS + 0.14, 0.01);
    put(this.sign(1.0, 0.2, '#b3261c', '#fff3e2', ['DO NOT FEED'], [0.145]), 0.2, FLOOR - 0.21, BARS + 0.14, -0.012);
    for (const zero of [0, 1]) this.days.push(put(this.board(zero ? '0' : '3'), -1.4, 1.82, UNDER + 0.08));
    this.smelly = put(this.sign(0.62, 0.5, '#f0c62a', '#17150f', ['IF YOU', 'SMELL IT', 'IT IS TOO LATE'], [0.12, 0.12, 0.085]), 0.3, 1.86, UNDER + 0.05, 0.03);
    for (const s of [0, 1]) { const gas = this.sign(0.26, 0.11, '#0000', '#d8dccf', ['GAS'], [0.1]); gas.position.set(s ? 0.27 : -0.27, 0.9, 0.31); gas.rotation.y = s ? 0.72 : -0.72; this.shell.add(gas); }
  }
  private picture(w: number, h: number, draw: (g: CanvasRenderingContext2D, u: number) => void): T.Mesh {
    const c = document.createElement('canvas'), u = 300, g = c.getContext('2d')!;
    c.width = Math.round(w * u); c.height = Math.round(h * u);
    draw(g, u);
    for (let i = 0; i < 140; i++) { g.fillStyle = chance(i) > 0.5 ? '#00000012' : '#7a7a1814'; const s = 4 + chance(i + 0.4) * 46; g.fillRect(chance(i + 0.1) * c.width, chance(i + 0.2) * c.height, s, s * 0.3); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, roughness: 0.75, transparent: true })); m.receiveShadow = true;
    return m;
  }
  private sign(w: number, h: number, paper: string, ink: string, lines: string[], sizes: number[]): T.Mesh {
    return this.picture(w, h, (g, u) => {
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (paper !== '#0000') { g.fillStyle = paper; g.fillRect(0, 0, w * u, h * u); g.strokeStyle = ink; g.lineWidth = 0.012 * u; g.strokeRect(0.02 * u, 0.02 * u, (w - 0.04) * u, (h - 0.04) * u); }
      let y = (h - sizes.reduce((a, b) => a + b * 1.12, 0)) / 2;
      lines.forEach((l, i) => { g.fillStyle = ink; g.font = `700 ${sizes[i] * u}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; g.fillText(l, (w * u) / 2, (y + sizes[i] * 0.6) * u, (w - 0.08) * u); y += sizes[i] * 1.12; });
    });
  }
  private board(days: string): T.Mesh {
    return this.picture(1.3, 0.62, (g, u) => {
      const font = (px: number) => { g.font = `700 ${px * u}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; };
      g.fillStyle = '#17452b'; g.fillRect(0, 0, 1.3 * u, 0.62 * u); g.strokeStyle = '#e8e2cf'; g.lineWidth = 0.014 * u; g.strokeRect(0.025 * u, 0.025 * u, 1.25 * u, 0.57 * u);
      g.fillStyle = '#f2ecd9'; g.textBaseline = 'middle'; g.textAlign = 'left'; font(0.155); g.fillText('DAYS SINCE', 0.08 * u, 0.21 * u, 0.72 * u); g.fillText('LAST LEAK', 0.08 * u, 0.42 * u, 0.72 * u);
      g.fillStyle = '#efe9d6'; g.fillRect(0.86 * u, 0.09 * u, 0.35 * u, 0.44 * u); g.fillStyle = days === '0' ? '#b3261c' : '#17150f'; g.textAlign = 'center'; font(0.43); g.fillText(days, 1.035 * u, 0.335 * u);
    });
  }
}
const FACE = new T.Vector3(0, 0, 1);
