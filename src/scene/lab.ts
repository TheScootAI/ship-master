import * as T from 'three/webgpu';
import { Fn, attribute, color, float, mix, positionGeometry, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AWAY, DROP, LOADS, NOZZLE, RING, THINGS, WARPS, type FluidRun, type Spot, type ThingKind } from '../game/fluid';
import type { Point } from '../game/parts';
import { Rng } from '../game/rng';
import { reflections } from './bay';
import { Bolt, paint } from './bolt';
import { clutter } from './clutter';
import { Face, Person } from './crew';
import { DarkFluid, glowOf, gulp } from './darkfluid';
import { assemble, block, finish, kit, patches, plate, rect } from './gear';
import { smooth } from './planet';
import { FOOT, HOLE, WarpPack } from './warppack';

const FOV = 25, PITCH = 0.05; // radians the camera looks down
const FRAME = { w: 2.62, low: -0.18, high: 3.86 };
const BACK = -1.9, CEILING = 3.72, LEFT = -1.2; // the back wall, the ceiling and the wall on the left
const PANE = { x: 0.22, y: 2.7, w: 0.8, h: 0.46 }; // the window: its middle, and half its size
const INTO = -0.2; // how far back the ring hangs. A drop moves in front of it, and then into it
const DEEP = 0.04, MAST = 0.3; // how far forward the drop is, and the pole that carries it
const YAW = -0.36; // the pack shows a little of its side
const HOLES = 4, BITS = 90;

const bare = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
const lathe = (steps: [number, number][], sides = 36) => bare(new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides));
/** The same, lying along x. */
const barrel = (steps: [number, number][], sides = 36) => lathe(steps, sides).rotateZ(-Math.PI / 2);
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
/** A round bar from one place to another. */
const bar = (a: number[], b: number[], r: number, sides = 10) => {
  const from = new T.Vector3(...a), way = new T.Vector3(...b).sub(from), g = bare(new T.CylinderGeometry(r, r, way.length(), sides));
  return g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.clone().normalize())).translate(from.x + way.x / 2, from.y + way.y / 2, from.z + way.z / 2);
};
const bend = (points: number[][], r: number, sides = 10, steps = 40) => bare(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), steps, r, sides));
const AHEAD = new T.Vector3(0, 0, 1), ROUND = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);

/** Where the assistant is, and which way up: on his feet, out of the ceiling, out of the wall, and out of the floor. */
const STANDS: { x: number; y: number; z: number; roll: number; turn: number; /** The middle of the hole that he goes into and comes out of, right behind him, so that he can be seen going. */ hole: [number, number, number] }[] = [
  { x: -0.71, y: 0, z: -0.6, roll: 0, turn: 0.25, hole: [-0.71, 1.15, -1.2] },
  { x: 0.5, y: 4.62, z: -0.85, roll: Math.PI, turn: -0.1, hole: [0.5, 3.3, -1.35] },
  { x: -2.28, y: 2.3, z: -0.6, roll: -Math.PI / 2, turn: -0.12, hole: [-0.85, 2.3, -1.15] },
  { x: -0.2, y: -0.62, z: -0.42, roll: 0, turn: 0.2, hole: [-0.2, 0.6, -0.95] },
];
/** Where things turn up again after they touched the fluid. The first one is a surprise for the lead scientist. */
const LANDS: { at: [number, number, number]; turn: [number, number, number]; /** On somebody's head, or adrift outside. */ on?: 'head' | 'space' }[] = [
  { at: [0, 0.225, 0], turn: [Math.PI, 0.4, 0.12], on: 'head' },
  { at: [0.62, 2.72, -2.6], turn: [0.4, 0.3, 0.5], on: 'space' },
  { at: [-0.86, 1.95, BACK + 0.04], turn: [0.2, 0.3, 0.7] },
  { at: [0.02, CEILING, -0.3], turn: [Math.PI, 0.5, 0] },
  { at: [0.28, 0, 0.05], turn: [0, -0.5, 0] },
  { at: [-0.35, 0, 0.35], turn: [0, 0.8, 0] },
  { at: [-0.4, CEILING, -0.5], turn: [Math.PI, -0.7, 0] },
];

/** A place in the room that has just opened: how big, when, and how long it stays. */
interface Hole { x: number; y: number; z: number; r: number; at: number; holds: number; mad: number }

/** Where Warp Packs are made ready: tongs, a barrel of dark fluid, and two scientists. One of them has a cold. */
export class Lab {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 3, 40);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 3, 40);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 104 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private age = uniform(0);
  private pack = new WarpPack(this.kit);
  private stand = new T.Group();
  private drop = new DarkFluid(6);
  private heart = new DarkFluid(5);
  private holes = Array.from({ length: HOLES }, () => new DarkFluid(9));
  private tongs = new T.Group();
  private jaws: T.Group[] = [];
  private mast: T.Mesh;
  private sleeve = new T.Group();
  private cart = new T.Group();
  private bolts: Bolt[];
  private things = new Map<number, T.Group>();
  private models: Record<ThingKind, T.Group>;
  private litter = new T.Group();
  private lead = new Person(0, false, true);
  private mate = new Person(3, false, true);
  private leadFace = new Face(0x9a948a, true, 0, 1, 6);
  private mateFace = new Face(0x7a4a1c, false, 3, 1.35);
  private poses = new Map<T.Object3D, T.Quaternion>();
  private lamp = new T.PointLight(0x8a3cff, 0, 4.5, 1.5);
  private core = new T.PointLight(0x8a3cff, 0, 3, 1.6);
  private flash = new T.PointLight(0xa060ff, 0, 9, 1.2);
  private beacons: T.PointLight[] = [];
  private alarm = uniform(0);
  private fire = uniform(0);
  private stir = uniform(0);
  private pod = new T.Group();
  private torn: T.Mesh[] = []; // what is left of the ceiling, the wall and the deck once he has been through them
  private bits: T.InstancedMesh;
  private bitData: T.InstancedBufferAttribute;
  private run: FluidRun | null = null;
  private spot: Spot = 0;
  private painted = false;
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];
  private pull = new T.Vector3();
  private rng = new Rng(7);
  private zapAt = 0;

  constructor() {
    const { scene, kit: k } = this;
    scene.background = new T.Color(0x05070a);
    scene.fog = new T.Fog(0x12161a, 12, 30);
    scene.environment = reflections(); scene.environmentIntensity = 0.62;
    scene.add(new T.HemisphereLight(0xcdd8e6, 0x3a3631, 0.85));
    const sun = new T.DirectionalLight(0xfff1dc, 2.1), back = new T.DirectionalLight(0xb9c6ee, 1.1);
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -2.3, right: 2.3, top: 2.7, bottom: -2.6, near: 2, far: 20 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.018; sun.shadow.radius = 2.5;
    sun.position.set(-3, 8.5, 8); sun.target.position.set(0, 1.7, -0.4); back.position.set(2.6, 5, -4);
    scene.add(sun, sun.target, back, this.lamp, this.core, this.flash);
    for (const s of [-1, 1]) { const l = new T.PointLight(0xffd040, 0, 4, 1.4); l.position.set(s * 1.02, CEILING - 0.25, -0.9); this.beacons.push(l); scene.add(l); }
    const violet = paint([5.2, 3.4, 9], [0.42, 0.12, 1.25]);
    this.bolts = Array.from({ length: 9 }, () => new Bolt(this.rng, violet));
    for (const b of this.bolts) scene.add(b.group);
    this.models = clutter(k);
    scene.add(this.litter);
    this.buildRoom();
    this.buildVessel();
    this.mast = this.buildTongs();
    this.buildStand();
    this.buildCrew();
    scene.add(this.drop.group, this.heart.group, ...this.holes.map((h) => h.group));
    // Sparks, and what comes out of a nose. Everything about one of them follows from its number and the time since.
    this.bitData = new T.InstancedBufferAttribute(new Float32Array(BITS * 2), 2).setUsage(T.DynamicDrawUsage) as T.InstancedBufferAttribute;
    const fleck = new T.PlaneGeometry(1, 1), bit = attribute<'vec2'>('bit', 'vec2'), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }); fleck.setAttribute('bit', this.bitData);
    m.colorNode = mix(vec3(0.62, 0.74, 0.55), vec3(4.4, 2.6, 8), bit.y); m.opacityNode = bit.x.mul(smoothstep(1, 0.45, positionGeometry.xy.mul(2).length()));
    this.bits = new T.InstancedMesh(fleck, m, BITS); this.bits.frustumCulled = false; this.bits.visible = false; this.bits.renderOrder = 10; scene.add(this.bits);
  }

  private add(g: T.BufferGeometry, m: T.Material, to: T.Object3D = this.scene, shade = true): T.Mesh { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = shade; to.add(o); return o; }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const).map(([c, a, share, slide]) => {
      const far = Math.max((FRAME.high - FRAME.low) / 2 / (half * share), FRAME.w / 2 / (half * a)), seen = 2 * half * far, spare = Math.max(0, seen * share - (FRAME.high - FRAME.low));
      c.aspect = a; c.updateProjectionMatrix();
      return { c, y: (FRAME.high + FRAME.low) / 2 + spare * 0.2 - slide * seen, far };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void {
    for (const { c, y, far } of this.aims) { c.position.set(dx, y + Math.sin(PITCH) * far + dy, Math.cos(PITCH) * far); c.lookAt(dx * 0.4, y, 0); c.updateMatrixWorld(); }
  }
  /** How many meters a page pixel is, where the drop is. */
  get meters(): number { return (2 * Math.tan((FOV * Math.PI) / 360) * this.aims[0].far) / this.size.h; }
  /** A place on the page, in the meters the rules use. */
  toRoom(px: number, py: number): Point {
    const c = this.camera, v = new T.Vector3((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 0.5).unproject(c).sub(c.position), k = -c.position.z / v.z;
    return { x: c.position.x + v.x * k, y: c.position.y + v.y * k };
  }
  /** And back. */
  toPage(p: Point): Point { const v = new T.Vector3(p.x, p.y, 0).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: FluidRun, dt: number, still: boolean): void {
    if (!this.painted) { this.painted = true; this.paint(); } // by now the lettering is there
    if (run !== this.run) { this.run = run; this.spot = 0; this.zapAt = 0; this.litter.clear(); this.things.clear(); this.poses.clear(); for (const b of this.bolts) b.stop(); this.lead.head.getObjectByName('hat')?.removeFromParent(); }
    const t = run.time, s = still ? 0 : t;
    this.age.value = still ? 0.6 : t;
    this.posePack(run, t, s);
    this.poseTongs(run, t, s);
    this.poseThings(run, t, s);
    this.poseCrew(run, t, dt, still);
    this.poseHoles(run, t, s);
    this.poseBolts(run, t, still);
    this.poseBits(run, t, still);

    // The room: the lamps, the guns, and the shaking.
    const { shock } = run, guns = shock?.kind === 'guns' ? shock : null, coming = guns && t < guns.hitsAt ? 1 : 0, since = guns ? t - guns.hitsAt : -1, blink = still ? 0.7 : +((t * 4.4) % 1 < 0.55);
    this.alarm.value = coming * blink; for (const b of this.beacons) b.intensity = 13 * coming * blink;
    this.fire.value = since >= 0 ? Math.exp(-since * 9) + 0.7 * smooth(0.1, 0.13, since) * Math.exp(-Math.max(0, since - 0.13) * 9) : 0;
    const pop = run.pops.at(-1), after = pop ? t - pop.at : 9, off = t - run.doneAt - WARPS, gone = run.loads.length && off >= 0 ? off : 9;
    this.flash.intensity = 38 * Math.exp(-after * 7) + 30 * Math.exp(-gone * 6); if (gone < 9) this.flash.position.set(RING.x, 1.1, 0.8); else if (pop) this.flash.position.set(pop.x, pop.y, 0.9);
    const jolt = still ? 0 : 0.05 * Math.exp(-after * 6) + 0.035 * Math.exp(-gone * 6) + (since >= 0 ? 0.045 * Math.exp(-since * 6) : 0);
    this.look(jolt * 0.6 * Math.sin(t * 87), jolt * Math.sin(t * 73) - (since >= 0 && !still ? 0.05 * Math.exp(-since * 8) : 0));
    // Its pod goes by outside.
    const fall = t - run.doneAt - AWAY; this.pod.visible = run.loads.length > 0 && fall > -0.2 && fall < 2;
    this.pod.position.set(0.25, 3.9 - 1.5 * fall - 1.6 * fall * fall * +(fall > 0), BACK - 1.1); this.pod.rotation.set(0.12, s * 1.4, 0.07);
  }

  private posePack(run: FluidRun, t: number, s: number): void {
    const { pack, heart, core } = this, n = run.loads.length, end = t - run.doneAt, full = n + run.poured * 0.9;
    const last = n ? run.loads[n - 1] : 0, mad = run.pouring ? run.anger : last * (run.done ? 0.3 : 0.55), sunk = n || end < 0.5 ? 0 : (end - 0.5) ** 2 * 1.1;
    this.stand.position.y = -Math.min(3, sunk);
    pack.group.visible = heart.group.visible = !(n && end > WARPS + 0.24);
    const swallowed = n ? smooth(0.05, 0.24, end - WARPS) : 0, up = n ? 0.16 * smooth(0.5, WARPS, end) : 0;
    pack.group.scale.setScalar(1 - 0.9 * swallowed); pack.group.position.set(RING.x, RING.y - this.shown(sunk) + up - 0.4 * swallowed + (n && end > 0.5 ? 0.008 * Math.sin(s * 40) : 0), INTO);
    pack.loaded.value = n + (run.pouring ? 0.5 * +(Math.sin(s * 22) > 0) + 0.25 : 0);
    glowOf(mad, pack.lamp.value); pack.power.value = 0.16 + 0.28 * (full / LOADS) + (run.done && n ? 0.35 + 0.2 * Math.sin(s * 9) : 0) + (run.pouring ? 0.25 : 0) + (run.drop && !n && !run.pouring ? 0.3 + 0.3 * Math.sin(s * 5) : 0); // the first time, it shows where to go
    const r = full > 0.02 ? HOLE * (0.44 + 0.42 * Math.sqrt(full / LOADS)) * smooth(0, 0.25, full) : 0;
    if (pack.group.visible) heart.set(RING.x, pack.group.position.y, INTO, r * (1 - swallowed) * (1 + 0.02 * Math.sin(s * 3)), mad, 0.12 + 0.5 * +run.pouring + 0.4 * mad, s);
    else heart.hide();
    core.position.set(RING.x, pack.group.position.y, 0.35); glowOf(mad, core.color); core.intensity = pack.group.visible ? 1.6 * Math.min(1, full) + 0.9 * (full / LOADS) + 0.12 : 0;
  }
  private shown(sunk: number): number { return Math.min(3, sunk); }

  private poseTongs(run: FluidRun, t: number, s: number): void {
    const { tongs, drop, lamp, pull } = this, { hand, drop: d, anger } = run, up = CEILING - 0.03;
    const lift = Math.max(0, t - run.doneAt), y = hand.y + 0.4 * smooth(0.2, 1, lift);
    tongs.position.set(hand.x, y, 0);
    this.cart.position.x = hand.x;
    this.mast.position.set(hand.x, (up + y + 0.3) / 2, MAST); this.mast.scale.y = up - y - 0.3;
    this.sleeve.position.set(hand.x, Math.max(y + 0.36, up - 0.6 * (up - y)), MAST);
    const wide = d ? 0 : 0.2 * (1 - smooth(0.2, 0.9, run.filling)); this.jaws.forEach((j, i) => { j.rotation.z = (i ? 1 : -1) * (wide + (d && s ? 0.02 * anger * Math.sin(t * 60 + i * 2) : 0)); });
    this.stir.value = d ? 0.3 + anger : 0.2;
    if (d) {
      const x = d.x - hand.x, z = d.y - hand.y, into = run.pouring ? smooth(0, 0.85, run.poured) : 0;
      pull.set(x, z, 0).multiplyScalar(2.6); if (run.pouring) pull.set((RING.x - d.x) * 3, (RING.y - d.y) * 3, -1.1 * (1 - into));
      drop.set(d.x + (RING.x - d.x) * into, d.y + (RING.y - d.y) * into, DEEP + (INTO - DEEP) * into, DROP * (1 + 0.1 * anger + 0.035 * Math.sin(s * (6 + 20 * anger))) * (1 - 0.75 * into ** 2) * (run.poured > 0.92 ? Math.max(0, (1 - run.poured) / 0.08) : 1), anger, 0.12 + 0.95 * anger, s, pull);
      lamp.position.set(d.x, d.y, 0.42); lamp.intensity = 1.7 + 3.2 * anger;
    } else {
      // The next one grows out of the nozzle.
      const k = run.done ? 0 : smooth(0, 1, run.filling);
      drop.set(NOZZLE.x + (hand.x - NOZZLE.x) * k * 0.6, NOZZLE.y + 0.13 * (1 - k), DEEP, DROP * k, 0, 0.2, s, pull.set(0, 0.5 * (1 - k), 0));
      lamp.position.set(NOZZLE.x, NOZZLE.y, 0.42); lamp.intensity = 1.7 * k;
    }
    glowOf(anger, lamp.color);
  }

  private poseThings(run: FluidRun, t: number, s: number): void {
    let landed = 0;
    for (const q of run.things) {
      let o = this.things.get(q.id);
      if (!o) { const { kind } = q; o = new T.Group(); o.add(this.models[kind].clone()); this.things.set(q.id, o); this.litter.add(o); o.userData.spin = 0; }
      if (q.goneAt === null || t < q.goneAt + 0.07) {
        const w = q.id * 2.1, near = run.drop ? Math.max(0, 1 - Math.hypot(q.x - run.drop.x, q.y - run.drop.y) / 0.8) * run.anger : 0;
        o.visible = true; o.position.set(q.x, q.y, DEEP); o.scale.setScalar(q.goneAt === null ? 1 : 0.6); o.rotation.set(0.35 * Math.sin(s * 0.5 + w), 0.5 * Math.sin(s * 0.37 + w * 2), 0.3 * Math.sin(s * 0.6 + w) + w * 0.4 + near * Math.sin(s * 31) * 0.2);
        if (o.parent !== this.litter) this.litter.add(o);
        continue;
      }
      const land = LANDS[landed++ % LANDS.length], k = t - q.goneAt - 0.36, r = THINGS[q.kind];
      o.visible = k > 0; if (!o.visible) continue;
      const grow = k > 0.3 ? 1 : 1 + 0.28 * Math.sin(k * 16) * Math.exp(-k * 9) - Math.exp(-k * 30), [x, y, z] = land.at;
      o.scale.setScalar(Math.max(0.01, grow)); o.rotation.set(...land.turn);
      if (land.on === 'head') { if (o.parent !== this.lead.head) { this.lead.head.add(o); o.name = 'hat'; } o.position.set(x, y + r * 0.72 + 0.35 * Math.max(0, 0.22 - k), z); }
      else if (land.on === 'space') { o.position.set(x - 0.03 * k, y + 0.03 * Math.sin(s * 0.5), z); o.rotation.z += k * 0.5; o.rotation.x += k * 0.33; }
      else o.position.set(x, y === CEILING ? y - r * 0.85 : y === 0 ? r * 0.85 : y, z);
    }
  }

  private poseCrew(run: FluidRun, t: number, dt: number, still: boolean): void {
    const { lead, mate, leadFace, mateFace } = this, s = still ? 0 : t, pop = run.pops.at(-1), after = pop ? t - pop.at : 9, end = t - run.doneAt, { shock, anger } = run;
    const sneeze = shock?.kind === 'sneeze' ? shock : null, k = sneeze ? smooth(0, 0.9, (t - sneeze.warnsAt) / (sneeze.hitsAt - sneeze.warnsAt)) : 0, out = sneeze && t >= sneeze.hitsAt ? Math.exp(-(t - sneeze.hitsAt) * 4.5) : 0, guns = shock?.kind === 'guns';
    // The assistant is gone for a moment, and then he is somewhere else.
    const arrives = pop && after > 0.6, moved = pop ? (arrives ? pop.to : pop.from) : 0;
    if (moved !== this.spot) { this.spot = moved; mate.body.traverse((o) => { this.poses.delete(o); }); }
    const place = STANDS[moved], away = pop ? (arrives ? 1 - smooth(0.62, 0.84, after) : smooth(0.1, 0.36, after)) : 0;
    mate.body.visible = away < 0.97; mate.body.scale.set(1 - 0.85 * away, (1 - 0.8 * away) * (1 + 0.8 * Math.sin(Math.PI * away)), 1 - 0.85 * away); // drawn out long and thin
    const [hx, hy] = place.hole; mate.body.position.set(place.x + (hx - place.x) * 0.8 * away, place.y + (hy - place.y) * 0.8 * away, place.z - 0.2 * away);
    mate.body.quaternion.setFromAxisAngle(AHEAD, place.roll + (still ? 0 : 0.5 * away)).multiply(TURN.setFromAxisAngle(UP, Math.PI + place.turn));
    this.torn.forEach((o, i) => { o.visible = run.pops.some((p) => p.to === i + 1 && t > p.at + 0.62); });
    const lost = end > 0 && !run.loads.length;
    if (sneeze && (k > 0 || out > 0.02)) mate.sneeze(k * +(t < sneeze.hitsAt), out, s);
    else if (moved) mate.stuck(after < 2.2 ? s * 1.9 : s * 0.8);
    else if (end > 0.2) { if (lost) mate.stuck(0); else if (still) mate.salute(); else mate.cheer(s, 2.8); }
    else if (anger > 0.6) mate.flinch(0.6, s);
    else mate.balance(s * 0.5, 0.08 + 0.3 * anger);
    const wet = sneeze && t < sneeze.hitsAt;
    mateFace.set(out > 0.3 ? 1 : wet ? 0.35 + 0.5 * k : after < 2.4 ? 0.9 : anger > 0.6 ? 0.8 : 0.2, wet || out > 0.1 ? 0.7 : moved ? 0.9 : 0.3, (wet && k > 0.35) || out > 0.15 ? 1 : 0);

    lead.body.position.set(0.04, 0, -1.15); lead.body.quaternion.copy(ROUND); lead.body.rotateY(run.done ? -0.3 : Math.max(-0.35, Math.min(0.4, run.hand.x * 0.4)));
    if (after < 1.3) lead.flinch(1 - smooth(0.5, 1.3, after), s);
    else if (end > 0.2) { if (lost) lead.gag(0, 0); else if (still) lead.salute(); else lead.cheer(s + 0.4, 2.8); }
    else if (anger > 0.72) lead.flinch(1, s);
    else if (guns && t < shock!.hitsAt + 0.3) lead.balance(s * 1.4, 0.36);
    else lead.balance(s * 0.4 + 2, 0.06 + 0.3 * anger);
    leadFace.set(after < 1.3 ? 0.9 : anger > 0.72 ? 1 : end > 0.2 ? 0.5 : 0.12 + 0.5 * anger, after < 1.3 || lost ? 1 : end > 0.2 ? -0.3 : -0.4 + 1.6 * Math.min(1, anger + 0.5 * +!!shock), 0);
    // Nobody gets from one pose to another in no time.
    const quick = dt ? 1 - Math.exp(-dt * (out > 0.05 ? 30 : 13)) : 1;
    for (const { body } of [lead, mate]) body.traverse((o) => { if (o === body || o.name === 'hat') return; const was = this.poses.get(o); if (!was) { this.poses.set(o, o.quaternion.clone()); return; } was.slerp(o.quaternion, quick); o.quaternion.copy(was); });
  }

  /** Every hole there is right now. All of it follows from what the run remembers. */
  private poseHoles(run: FluidRun, t: number, s: number): void {
    const list: Hole[] = [];
    for (const p of run.pops) {
      const [ax, ay, az] = STANDS[p.from].hole, [bx, by, bz] = STANDS[p.to].hole;
      list.push({ x: p.x, y: p.y, z: 0.1, r: 0.4, at: p.at, holds: 0.1, mad: 0 }, { x: ax, y: ay, z: az, r: 0.62, at: p.at + 0.07, holds: 0.2, mad: 0 }, { x: bx, y: by, z: bz, r: 0.58, at: p.at + 0.5, holds: 0.22, mad: 0 });
    }
    let landed = 0;
    for (const q of run.things) {
      if (q.goneAt === null) continue;
      const land = LANDS[landed++ % LANDS.length], [x, y, z] = land.on === 'head' ? [0.04, 1.95, -1.05] : land.at;
      list.push({ x: q.x, y: q.y, z: DEEP + 0.04, r: 0.2, at: q.goneAt, holds: 0.05, mad: 0 }, { x, y, z: z + 0.1, r: 0.18, at: q.goneAt + 0.28, holds: 0.05, mad: 0 });
    }
    if (run.loads.length) list.push({ x: RING.x, y: RING.y - 0.35, z: 0.15, r: 0.86, at: run.doneAt + WARPS, holds: 0.34, mad: 0 });
    const live = list.filter((h) => t >= h.at && t < h.at + 0.4 + h.holds).sort((a, b) => b.r - a.r);
    this.holes.forEach((o, i) => { const h = live[i]; if (h) o.set(h.x, h.y, h.z, h.r * gulp(t - h.at, h.holds), h.mad, 0.25, s, undefined, 1, 1); else o.hide(); });
  }

  private poseBolts(run: FluidRun, t: number, still: boolean): void {
    const { bolts, jaws } = this, a = new T.Vector3(), b = new T.Vector3(), d = run.drop, pop = run.pops.at(-1);
    this.tongs.updateMatrixWorld();
    // From the tips of the tongs to what they hold.
    for (let i = 0; i < 2; i++) {
      if (!d || run.pouring) { bolts[i].stop(); continue; }
      jaws[i].localToWorld(a.set((i ? 1 : -1) * 0.135, -0.115, 0)); a.z = DEEP + 0.08; b.set(d.x + (i ? 1 : -1) * DROP * 0.8, d.y - 0.03, DEEP + 0.08);
      bolts[i].hold(a, b, still ? 0.01 : t, { thick: 0.16 + 0.12 * run.anger, wild: 1.6, power: 0.22 + 0.75 * run.anger, twigs: 0 });
    }
    // An angry drop spits, and so does the ring while it is being fed.
    const wild = d ? (run.pouring ? 0.9 : smooth(0.3, 0.9, run.anger)) : 0, base = run.done && run.loads.length && t < run.doneAt + WARPS + 0.3 ? 1 : 0, force = Math.max(wild, base);
    if (this.zapAt > t + 1) this.zapAt = 0;
    if (force > 0.02 && t > this.zapAt && !still) {
      this.zapAt = t + 0.05 + (0.3 * this.rng.next()) / (0.4 + force * 2);
      const free = bolts.slice(2, 6).find((q) => !q.busy), at = base || run.pouring ? { x: RING.x, y: this.pack.group.position.y } : d!, r = base || run.pouring ? HOLE : DROP, way = this.rng.next() * 6.283, far = (0.2 + 0.4 * this.rng.next()) * (0.6 + 0.6 * force);
      if (free) { a.set(at.x + Math.cos(way) * r, at.y + Math.sin(way) * r, 0.12); b.set(at.x + Math.cos(way + 0.4) * (r + far), at.y + Math.sin(way + 0.4) * (r + far), 0.12); free.strike(a, b, t, 0.1 + 0.1 * this.rng.next(), { thick: 0.22 + 0.2 * force, wild: 1.5, power: 0.8, twigs: 1 }); }
    }
    // A hole throws them all over the room.
    const hole = pop && t - pop.at < 0.6 ? { ...pop, r: 0.36 } : run.loads.length && t > run.doneAt + WARPS && t < run.doneAt + WARPS + 0.55 ? { x: RING.x, y: RING.y - 0.35, r: 0.8 } : null;
    if (hole && !still) for (const q of bolts.slice(5)) if (!q.busy) { const way = this.rng.next() * 6.283, far = 0.35 + 0.7 * this.rng.next(); a.set(hole.x + Math.cos(way) * hole.r, hole.y + Math.sin(way) * hole.r, 0.3); b.set(hole.x + Math.cos(way + 0.5) * (hole.r + far), hole.y + Math.sin(way + 0.5) * (hole.r + far), 0.3); q.strike(a, b, t, 0.13 + 0.16 * this.rng.next(), { thick: 0.42, wild: 1.5, power: 1, twigs: 2 }); }
    for (const q of bolts) q.update(t);
  }

  private poseBits(run: FluidRun, t: number, still: boolean): void {
    const { shock } = run, pop = run.pops.at(-1), sneeze = shock?.kind === 'sneeze' && t >= shock.hitsAt ? t - shock.hitsAt : 9, burst = pop ? t - pop.at : 9;
    this.bits.visible = !still && (sneeze < 0.6 || burst < 1);
    if (!this.bits.visible) return;
    const m = new T.Matrix4(), q = new T.Quaternion(), pos = new T.Vector3(), size = new T.Vector3(), spark = burst < 1, since = spark ? burst : sneeze, n = run.pops.length * 17 + run.shocks.length * 5;
    const nose = NOSE[this.spot], to = run.drop ?? { x: 0.3, y: 1.8 }, aim = Math.atan2(to.y - nose[1], to.x - nose[0]);
    for (let i = 0; i < BITS; i++) {
      const r = (j: number) => chance(i * 3.1 + n + j * 0.77), life = spark ? 0.35 + 0.6 * r(3) : 0.22 + 0.33 * r(3), s = since - (spark ? 0 : 0.06 * r(4));
      if (spark) { const a = r(1) * 6.283, f = 0.7 + 2.6 * r(2), d = (1 - Math.exp(-s * 3)) / 3; pos.set(pop!.x + Math.cos(a) * (0.3 + f * d), pop!.y + Math.sin(a) * (0.3 + f * d) - 0.4 * s * s, 0.3 + 0.5 * r(5)); q.setFromAxisAngle(AHEAD, a); size.set(0.012 + 0.05 * Math.exp(-s * 4), 0.011, 1); }
      else { const a = aim + (r(1) - 0.5) * 0.85, f = 1.6 + 3.4 * r(2), d = (1 - Math.exp(-s * 4)) / 4; pos.set(nose[0] + Math.cos(a) * f * d, nose[1] + Math.sin(a) * f * d - 0.5 * s * s, nose[2] + 0.3 * s); q.identity(); size.setScalar(0.01 + 0.055 * r(6) ** 3 * (1 + 5 * s)); }
      this.bitData.setXY(i, s < 0 || s > life ? 0 : (spark ? 1 : 0.6) * (1 - (s / life) ** 2), +spark); this.bits.setMatrixAt(i, m.compose(pos, q, size));
    }
    this.bits.instanceMatrix.needsUpdate = this.bitData.needsUpdate = true;
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    this.bits.visible = this.pod.visible = true; for (const o of this.torn) o.visible = true; this.pod.position.set(PANE.x, PANE.y, BACK - 1.1);
    this.holes.forEach((h, i) => h.set(0.2 * i, 2, 0.2, 0.1, 0, 0, 0)); this.heart.set(RING.x, RING.y, INTO, 0.1, 0, 0, 0); this.drop.set(0, 2, DEEP, 0.1, 0, 0, 0);
    this.bolts[0].strike(new T.Vector3(-0.5, 1, 0.2), new T.Vector3(0.5, 1, 0.2), 0, 1);
    this.litter.clear(); this.things.clear(); for (const m of Object.values(this.models)) this.litter.add(m.clone());
    this.run = null;
  }

  private buildRoom(): void {
    const { scene, kit: k } = this, add = this.add.bind(this), seam = (v: T.Node<'float'>, every: number) => smoothstep(0.004, 0.011, v.div(every).fract().sub(0.5).abs().mul(every)).oneMinus();
    // The deck: tiles, and a striped ring around the place where the packs stand.
    const deck = new T.MeshStandardNodeMaterial(), q = positionGeometry.xy, d = q.sub(vec2(RING.x, -INTO)).length(), dirt = patches(q.mul(0.42)), fine = patches(q.mul(2.3)), turn = q.y.add(INTO).atan(q.x.sub(RING.x)).div(Math.PI * 2).mul(18).fract(), band = smoothstep(0.56, 0.552, d).mul(smoothstep(0.44, 0.448, d)).mul(smoothstep(0.1, 0.3, fine.add(dirt.mul(0.4))));
    deck.colorNode = Fn(() => mix(mix(color(0x5a6168), color(0x464c53), dirt).mul(fine.mul(0.1).add(0.9)).mul(seam(q.x.add(0.1), 0.6).max(seam(q.y, 0.6)).mul(0.6).oneMinus()), mix(color(0x15140f), color(0xd0a51c), smoothstep(0.47, 0.53, turn)), band))();
    deck.roughnessNode = float(0.66).add(dirt.mul(0.14)).add(band.mul(0.15)); deck.metalnessNode = float(0.12);
    const floor = add(new T.PlaneGeometry(9, 9), deck); floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    // The back wall, with a window in it.
    const wall = new T.MeshStandardNodeMaterial(), p = positionGeometry, damp = patches(p.xy.mul(0.33)), speck = patches(p.xy.mul(2.1)), low = smoothstep(1.13, 1.12, p.y), line = smoothstep(1.2, 1.195, p.y).mul(smoothstep(1.15, 1.155, p.y)), joints = seam(p.x.add(0.13), 0.9).max(seam(p.y.sub(0.38), 0.98));
    wall.colorNode = Fn(() => mix(mix(mix(color(0x8b949b), color(0x737d86), damp), color(0x3d454d), low).mul(speck.mul(0.08).add(0.93)).mul(joints.mul(0.55).oneMinus()), color(0xd0a51c), line))();
    wall.roughnessNode = float(0.55).add(damp.mul(0.12)); wall.metalnessNode = float(0.12);
    const round = rect(PANE.x, PANE.y, PANE.w, PANE.h, 0.16);
    add(plate([[-3, -0.2], [3, -0.2], [3, 4.4], [-3, 4.4]].map(([x, y]) => ({ x, y })), 0.12, BACK - 0.06, 0, [round]), wall, scene, false).receiveShadow = true;
    scene.add(assemble(k, {
      dark: [plate(rect(PANE.x, PANE.y, PANE.w + 0.09, PANE.h + 0.09, 0.2), 0.16, BACK + 0.02, 0.03, [round]), plate(rect(PANE.x, PANE.y, PANE.w + 0.015, PANE.h + 0.015, 0.165), 0.3, BACK - 0.2, 0, [round]), block(PANE.x + 0.27, PANE.y, BACK - 0.1, 0.045, PANE.h * 2, 0.05, 0.01), block(PANE.x - 0.27, PANE.y, BACK - 0.1, 0.045, PANE.h * 2, 0.05, 0.01)],
      steel: Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2 + 0.2, c = Math.cos(a), n = Math.sin(a), f = Math.min((PANE.w + 0.045) / Math.abs(c), (PANE.h + 0.045) / Math.abs(n)); return lathe([[0, 0.02], [0.014, 0.018], [0.016, 0]], 10).rotateX(Math.PI / 2).translate(PANE.x + c * f * 0.985, PANE.y + n * f * 0.985, BACK + 0.1); }),
    }));
    // Outside: the war, from far away.
    const sky = new T.MeshBasicNodeMaterial({ fog: false }), v = positionGeometry.xy, ground = v.sub(vec2(0.9, -2.95)), far = ground.length().div(2.65), light = ground.normalize().dot(vec2(-0.62, 0.78)).mul(0.5).add(0.5), drift = this.age.mul(0.004), cloud = patches(ground.mul(0.34).add(vec2(drift, 0.3))).mul(0.6).add(patches(ground.mul(1.1).add(vec2(drift.mul(2), 0))).mul(0.4)), grid = v.mul(17), cell = grid.floor(), dice = cell.dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract(), star = smoothstep(0.075, 0.02, grid.fract().sub(vec2(dice.mul(0.6).add(0.2), dice.mul(7).fract().mul(0.6).add(0.2))).length()).mul(smoothstep(0.8, 1, dice));
    const disc = smoothstep(1.001, 0.997, far), air = far.sub(1).max(0).mul(-22).exp().mul(disc.oneMinus());
    const land = mix(vec3(0.15, 0.09, 0.055), vec3(0.42, 0.26, 0.15), patches(ground.mul(0.6).add(0.2))), lit = mix(land, vec3(0.62, 0.56, 0.52), smoothstep(0.35, 0.85, cloud)).mul(smoothstep(0.25, 1, light)).add(vec3(0.5, 0.62, 1).mul(smoothstep(0.86, 1, far)).mul(0.28).mul(light));
    sky.colorNode = mix(vec3(0.004, 0.006, 0.014).add(star.mul(vec3(0.9, 0.95, 1.1))).add(vec3(0.16, 0.26, 0.6).mul(air).mul(light)), lit, disc).add(vec3(3.4, 1.9, 0.7).mul(this.fire).mul(smoothstep(1.9, 0.1, v.sub(vec2(-0.7, 0.75)).length())));
    add(new T.PlaneGeometry(5, 4), sky, scene, false).position.set(PANE.x, PANE.y, BACK - 2.4);
    // The wall on the left, the ceiling, and what runs along it.
    const sheet = finish(0x59636b, { rough: 0.5, metal: 0.3, worn: 0.35 }), dark = [block(0, CEILING + 0.32, -0.7, 7, 0.64, 4, 0.01)], steel = [bar([-3, CEILING - 0.07, MAST + 0.07], [3, CEILING - 0.07, MAST + 0.07], 0.018), bar([-3, CEILING - 0.07, MAST - 0.07], [3, CEILING - 0.07, MAST - 0.07], 0.018), bar([-3, CEILING - 0.1, BACK + 0.16], [3, CEILING - 0.1, BACK + 0.16], 0.045)], copper = [bar([-3, CEILING - 0.21, BACK + 0.13], [3, CEILING - 0.21, BACK + 0.13], 0.024), bar([-1.02, 0, BACK + 0.08], [-1.02, CEILING - 0.2, BACK + 0.08], 0.024)], mid: T.BufferGeometry[] = [], glow: T.BufferGeometry[] = [], yellow: T.BufferGeometry[] = [];
    add(mergeGeometries([block(LEFT - 0.5, 1.9, 1, 1, 4, 6, 0.02), ...[-0.9, 0.5, 1.9].flatMap((z) => [0.62, 1.85, 3.05].map((y) => block(LEFT + 0.005, y, z, 0.03, 1.1, 1.25, 0.008)))])!, sheet);
    // Its front edge, with a striped lip.
    const lip = new T.MeshStandardNodeMaterial({ roughness: 0.6 }), e = positionGeometry; lip.colorNode = Fn(() => mix(mix(color(0x3a4249), color(0x2b3238), patches(e.xy.mul(0.5))).mul(seam(e.x.add(0.2), 0.8).mul(0.6).oneMinus()), mix(color(0x15140f), color(0xc79c1a), smoothstep(0.47, 0.53, e.x.add(e.y).mul(5).fract())).mul(patches(e.xy.mul(1.7)).mul(0.3).add(0.7)), smoothstep(CEILING + 0.095, CEILING + 0.09, e.y)))();
    add(new T.PlaneGeometry(7, 1.6).translate(0, CEILING + 0.8, 1.31), lip, scene, false);
    for (const x of [-0.45, 0.55]) { dark.push(block(x, CEILING - 0.02, -1.15, 0.8, 0.06, 0.22, 0.015)); glow.push(block(x, CEILING - 0.055, -1.15, 0.72, 0.02, 0.14, 0.006)); }
    for (const x of [-1.05, 1.05]) mid.push(block(x, CEILING - 0.03, MAST, 0.07, 0.09, 0.24, 0.01));
    // A cabinet with little barrels, and a console that nobody has understood yet.
    dark.push(block(1.02, 0.52, -1.55, 0.72, 1.04, 0.5, 0.03), block(-0.62, 0.43, -1.62, 0.62, 0.05, 0.42, 0.012), ...[-0.88, -0.36].map((x) => block(x, 0.2, -1.62, 0.04, 0.42, 0.36, 0.01)), block(-0.62, 0.86, -1.72, 0.62, 0.04, 0.3, 0.012));
    mid.push(plate(rect(1.02, 1.17, 0.33, 0.2, 0.03), 0.07, -1.5, 0.012, [rect(1.02, 1.17, 0.285, 0.155, 0.015)]), block(1.02, 1.0, -1.55, 0.12, 0.12, 0.12, 0.01));
    for (const [x, y, w] of [[-0.8, 0.455, 0], [-0.6, 0.455, 1], [-0.42, 0.455, 0], [-0.74, 0.88, 1], [-0.5, 0.88, 0]] as const) { const g = (list: [number, number][]) => lathe(list, 22).translate(x, y, -1.65); steel.push(g([[0, 0], [0.06, 0], [0.065, 0.01], [0.065, 0.04], [0.05, 0.05]]), g([[0.05, 0.2], [0.065, 0.21], [0.065, 0.24], [0.04, 0.26], [0, 0.26]])); (w ? glow2 : yellow).push(g([[0.05, 0.048], [0.05, 0.202]])); }
    scene.add(assemble(k, { dark, mid, steel, copper, yellow }));
    add(mergeGeometries(glow)!, new T.MeshBasicMaterial({ color: new T.Color(2.3, 2.35, 2.5) }), scene, false);
    add(mergeGeometries(glow2)!, new T.MeshBasicMaterial({ color: new T.Color(0.55, 0.16, 1.7) }), scene, false); glow2.length = 0;
    // The console's screen: a line that would rather not be measured.
    const screen = new T.MeshBasicNodeMaterial(), u = uv(), wave = u.x.mul(24).add(this.age.mul(7)).sin().mul(0.1).add(u.x.mul(57).sub(this.age.mul(13)).sin().mul(0.07)).mul(this.stir.mul(1.7)), dots = smoothstep(0.06, 0.02, u.mul(vec2(10, 5)).fract().sub(0.5).abs().x.min(u.mul(vec2(10, 5)).fract().sub(0.5).abs().y));
    screen.colorNode = vec3(0.012, 0.02, 0.045).add(vec3(0.03, 0.06, 0.12).mul(dots)).add(vec3(0.9, 0.5, 3).mul(smoothstep(0.045, 0.008, u.y.sub(0.5).sub(wave).abs()))).add(vec3(2, 1.4, 0.2).mul(this.alarm).mul(0.4));
    add(new T.PlaneGeometry(0.57, 0.31).translate(1.02, 1.17, -1.468), screen, scene, false);
    // Lights that blink before the ship fires. Yellow: red is for the fluid.
    const dome = new T.MeshStandardNodeMaterial({ color: 0x9a6a10, roughness: 0.3 }); dome.emissiveNode = vec3(5, 3.4, 0.5).mul(this.alarm).add(vec3(0.1, 0.06, 0.005));
    add(mergeGeometries([-1, 1].map((s) => bare(new T.SphereGeometry(0.06, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.3, 1)).rotateX(Math.PI).translate(s * 1.02, CEILING - 0.04, -0.7)))!, dome, scene, false);
    // Earlier work: half a chair, and somebody's boots.
    const chair = assemble(k, { orange: [block(0, 0, 0, 0.4, 0.04, 0.4, 0.015), block(0, 0.32, -0.21, 0.38, 0.3, 0.035, 0.015)], steel: [bar([0, 0, 0], [0, -0.26, 0], 0.024), ...[0, 1, 2, 3, 4].flatMap((i) => { const x = Math.cos(i * 1.257) * 0.24, z = Math.sin(i * 1.257) * 0.24; return [bar([0, -0.26, 0], [x, -0.32, z], 0.016), bare(new T.SphereGeometry(0.028, 12, 8)).translate(x, -0.35, z)]; }), ...[-0.1, 0.1].map((x) => bar([x, 0, -0.2], [x, 0.22, -0.225], 0.012))] });
    chair.position.set(-0.93, 2.62, BACK + 0.1); chair.rotation.set(0.3, 1.15, 0.42); scene.add(chair);
    const legs = new T.Group(); legs.add(assemble({ ...k, mid: finish(0x8b887c, { rough: 0.95, metal: 0, worn: 0 }) }, { mid: [-1, 1].map((s) => bar([s * 0.095, 0.05, 0], [s * 0.09, 0.5, 0.02], 0.068, 18)) }));
    for (const s of [-1, 1]) { const b = this.models.boot.clone(); b.scale.setScalar(1.3); b.position.set(s * 0.095, -0.06, 0.05); b.rotation.y = -Math.PI / 2 + s * 0.35; legs.add(b); }
    legs.position.set(0.02, CEILING - 0.29, -1.3); legs.rotation.set(0.12, 0.5, 0.06); scene.add(legs);
    // What a pod looks like from here.
    this.pod.add(assemble(k, { yellow: [lathe([[0.139, -0.16], [0.146, -0.155], [0.146, -0.09], [0.139, -0.085]], 24)], mid: [lathe([[0, -0.36], [0.07, -0.34], [0.13, -0.22], [0.14, 0.2], [0.11, 0.28], [0, 0.29]], 24)], dark: [lathe([[0.142, 0.02], [0.15, 0.03], [0.15, 0.09], [0.142, 0.1]], 24), ...[0, 1, 2, 3].map((i) => block(0.15, 0.2, 0, 0.05, 0.22, 0.02, 0.005).rotateY((i * Math.PI) / 2))] }));
    const trail = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide }), w = uv(); trail.colorNode = vec3(1.5, 0.5, 4.2).mul(smoothstep(1, 0, w.y).pow(1.6)).mul(smoothstep(0.5, 0.1, w.x.sub(0.5).abs()));
    const tail = add(new T.PlaneGeometry(0.34, 1.5).translate(0, 0.9, 0), trail, this.pod, false); add(tail.geometry.clone().rotateY(Math.PI / 2), trail, this.pod, false);
    this.pod.visible = false; scene.add(this.pod);
  }

  /** The barrel it comes in: steel, a tube frame, and glass that shows what is inside. */
  private buildVessel(): void {
    const { scene, kit: k } = this, g = new T.Group(), y = 3.5, long = 0.44, R = 0.15;
    const glass = new T.MeshBasicNodeMaterial(), p = positionGeometry, curl = patches(vec2(p.x.mul(0.9).sub(this.age.mul(0.05)), p.y.add(p.z.mul(0.5)).mul(1.3).add(this.age.mul(0.09)))).mul(0.6).add(patches(vec2(p.x.mul(2.6).add(this.age.mul(0.12)), p.y.mul(3.2).sub(this.age.mul(0.16)))).mul(0.4));
    glass.colorNode = vec3(0.01, 0.006, 0.03).add(vec3(0.42, 0.13, 1.75).mul(smoothstep(0.38, 0.85, curl))).add(vec3(0.5, 0.5, 0.72).mul(smoothstep(0.02, 0.006, p.y.sub(0.092).abs())).mul(0.5));
    this.add(barrel([[R - 0.012, -0.27], [R - 0.012, 0.27]], 40), glass, g, false);
    g.add(assemble(k, {
      dark: [barrel([[0, -long], [R - 0.03, -long], [R, -long + 0.03], [R, -0.27], [R - 0.01, -0.262]], 40), barrel([[R - 0.01, 0.262], [R, 0.27], [R, long - 0.03], [R - 0.03, long], [0, long]], 40), ...[-0.09, 0.09].map((x) => barrel([[R - 0.02, x - 0.016], [R + 0.006, x - 0.014], [R + 0.006, x + 0.014], [R - 0.02, x + 0.016]], 40)), lathe([[0.085, -0.13], [0.085, -0.19], [0.055, -0.215], [0, -0.215]], 28)],
      steel: [...[-0.33, 0.33].map((x) => barrel([[R, x - 0.02], [R + 0.014, x - 0.016], [R + 0.014, x + 0.016], [R, x + 0.02]], 40)), ...[0.7, 2.44, 3.84, 5.58].map((a) => bar([-0.36, Math.sin(a) * (R + 0.03), Math.cos(a) * (R + 0.03)], [0.36, Math.sin(a) * (R + 0.03), Math.cos(a) * (R + 0.03)], 0.011))],
      yellow: [block(-0.33, 0.02, R + 0.018, 0.05, 0.06, 0.01, 0.003), block(0.33, 0.02, R + 0.018, 0.05, 0.06, 0.01, 0.003)],
      copper: [lathe([[0.054, -0.215], [0.04, -0.245], [0.03, -0.262], [0.018, -0.262], [0.018, -0.22]], 26), ...[0, 1, 2].map((i) => lathe([[0.05, -0.2 - i * 0.012], [0.062, -0.205 - i * 0.012], [0.05, -0.21 - i * 0.012]], 26))],
      mid: [-0.33, 0.33].map((x) => block(x, 0.19, 0, 0.05, 0.12, 0.3, 0.01)),
    }));
    g.position.set(NOZZLE.x + 0.04, y, 0); scene.add(g);
  }

  /** On rails under the ceiling: a cart, a pole that gets longer, and two bent fingers with coils at the tips. They never touch what they carry. */
  private buildTongs(): T.Mesh {
    const { scene, tongs, cart, sleeve, kit: k } = this, light = finish(0xd8dad6, { rough: 0.4, metal: 0.25, worn: 0.35, bare: 0x8d9698 });
    cart.add(assemble(k, { yellow: [block(0, 0, 0, 0.2, 0.075, 0.2, 0.012)], dark: [...[-1, 1].flatMap((a) => [-1, 1].map((b) => barrel([[0.026, -0.012], [0.026, 0.012]], 14).translate(a * 0.07, 0.035, b * 0.07))), lathe([[0.04, -0.06], [0.05, -0.035], [0.05, 0]], 20)] })); cart.position.set(0, CEILING - 0.1, MAST); scene.add(cart);
    const mast = this.add(bare(new T.CylinderGeometry(0.0155, 0.0155, 1, 16)), k.steel);
    sleeve.add(assemble(k, { dark: [lathe([[0.018, -0.03], [0.026, -0.026], [0.026, 0.026], [0.018, 0.03]], 18)] })); this.add(bare(new T.CylinderGeometry(0.022, 0.022, 0.5, 16)).translate(0, 0.27, 0), light, sleeve); scene.add(sleeve);
    // The wrist brings it back from the pole to where the drop is.
    tongs.add(assemble(k, { dark: [lathe([[0, 0.255], [0.032, 0.26], [0.036, 0.3], [0.024, 0.335], [0, 0.335]], 22).translate(0, 0, MAST), bar([0, 0.285, MAST], [0, 0.225, 0.02], 0.02), bare(new T.SphereGeometry(0.036, 20, 14)).translate(0, 0.222, 0)], steel: [bare(new T.TorusGeometry(0.03, 0.006, 8, 24)).rotateX(-0.5).translate(0, 0.25, 0.15)] }));
    for (const s of [-1, 1]) {
      const jaw = new T.Group(), arc = Array.from({ length: 9 }, (_, i) => { const a = Math.PI / 2 - (i / 8) * 2.15; return [Math.cos(a) * 0.19 * s, Math.sin(a) * 0.2 - 0.215, 0]; }), [x, y] = arc[8], way = Math.atan2(0.0 - 0.215 - y, 0 - x); // `way`: at the drop
      jaw.add(assemble({ ...k, mid: light }, { mid: [bend(arc, 0.0135, 10, 30)], dark: [bare(new T.CylinderGeometry(0.022, 0.022, 0.03, 14)).rotateZ(way - Math.PI / 2).translate(x + Math.cos(way) * 0.004, y + Math.sin(way) * 0.004, 0)], copper: [0, 1, 2].map((i) => bare(new T.TorusGeometry(0.019, 0.0052, 8, 20)).rotateY(Math.PI / 2).rotateZ(way).translate(x + Math.cos(way) * (0.02 + i * 0.0105), y + Math.sin(way) * (0.02 + i * 0.0105), 0)) }));
      jaw.position.y = 0.215; tongs.add(jaw); this.jaws.push(jaw);
    }
    scene.add(tongs);
    return mast;
  }

  private buildStand(): void {
    const { scene, stand, pack, kit: k } = this, foot = RING.y + FOOT;
    pack.group.rotation.y = YAW; scene.add(pack.group);
    stand.add(assemble(k, {
      dark: [lathe([[0, 0], [0.34, 0], [0.35, 0.02], [0.35, 0.07], [0.3, 0.1], [0.1, 0.12], [0.085, 0.16], [0.085, foot - 0.09], [0.12, foot - 0.05], [0.12, foot - 0.03], [0, foot - 0.03]], 44), block(0, foot + 0.02, -0.17, 0.34, 0.2, 0.04, 0.012)],
      steel: [lathe([[0.351, 0.03], [0.357, 0.035], [0.357, 0.05], [0.351, 0.055]], 44), block(0, foot - 0.015, 0, 0.36, 0.03, 0.28, 0.008), lathe([[0.086, 0.18], [0.095, 0.185], [0.095, 0.2], [0.086, 0.205]], 28)],
      yellow: [...[-1, 1].map((s) => block(s * 0.165, foot + 0.03, 0.06, 0.03, 0.09, 0.05, 0.008))], copper: [bend([[0.1, 0.1, 0.05], [0.2, 0.14, 0.05], [0.22, 0.3, 0], [0.14, foot + 0.02, -0.12]], 0.014)],
    }));
    stand.children.forEach((o) => { (o as T.Mesh).receiveShadow = true; });
    const g = new T.Group(); g.add(stand); g.position.set(RING.x, 0, INTO); g.rotation.y = YAW; scene.add(g);
  }

  private buildCrew(): void {
    const { scene, lead, mate, leadFace, mateFace, kit: k } = this, lens = new T.MeshStandardMaterial({ color: 0x2a3a38, roughness: 0.08, metalness: 0.2, emissive: 0x1c2440, emissiveIntensity: 0.6 }), blue = finish(0x2f6d86, { rough: 0.6, metal: 0, worn: 0.05 });
    lead.head.add(leadFace.group); mate.head.add(mateFace.group);
    // Goggles, pushed up: they were in the way.
    lead.head.add(assemble(k, { rubber: [-1, 1].map((s) => bare(new T.TorusGeometry(0.034, 0.011, 8, 22)).rotateY(s * 0.25).translate(s * 0.042, 0.192, -0.118)), black: [bare(new T.TorusGeometry(0.114, 0.01, 6, 36)).rotateX(Math.PI / 2).scale(1, 1.5, 1.04).translate(0, 0.19, 0.004)] }));
    this.add(mergeGeometries([-1, 1].map((s) => bare(new T.SphereGeometry(0.032, 16, 10).scale(1, 1, 0.4)).rotateY(s * 0.25).translate(s * 0.042, 0.192, -0.12)))!, lens, lead.head, false);
    const nose = new T.MeshStandardMaterial({ color: 0xe0352a, roughness: 0.4, emissive: 0x5a0a06 }); this.add(bare(new T.SphereGeometry(0.0275, 18, 12)).translate(0, 0.089, -0.116), nose, mate.head, false);
    // And a scarf, because of the cold.
    this.add(mergeGeometries([bare(new T.TorusGeometry(0.082, 0.034, 10, 28)).rotateX(Math.PI / 2).scale(1.05, 0.95, 0.95).translate(0, -0.035, -0.006), block(0.045, -0.15, -0.165, 0.07, 0.24, 0.022, 0.008)])!, finish(0xb5452e, { rough: 0.9, metal: 0, worn: 0 }), mate.head).castShadow = false;
    for (const p of [lead, mate]) p.glove(blue);
    scene.add(lead.body, mate.body);
    // The plate he came through, bent out of the way in long teeth.
    const teeth: number[] = [], sheet = new T.MeshStandardMaterial({ color: 0x4a525a, roughness: 0.45, metalness: 0.4, side: T.DoubleSide, flatShading: true });
    for (let i = 0; i < 13; i++) {
      const at = (f: number, r: number, up: number) => { const a = ((i + f) / 13) * Math.PI * 2; return [Math.cos(a) * r * 1.12, up, Math.sin(a) * r * 0.95]; }, long = 0.07 + 0.09 * chance(i * 5.3), l = at(0, 0.335, 0.004), r = at(1, 0.335, 0.004), ml = at(0.08, 0.27, 0.05), mr = at(0.92, 0.27, 0.05), tip = at(0.5 + 0.5 * (chance(i) - 0.5), 0.4 + 0.3 * long, 0.03 + long * 0.8);
      teeth.push(...l, ...ml, ...r, ...r, ...ml, ...mr, ...ml, ...tip, ...mr);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(teeth, 3)); g.computeVertexNormals();
    for (const [i, [x, y, roll]] of ([[STANDS[1].x, CEILING, Math.PI], [LEFT, STANDS[2].y, -Math.PI / 2], [STANDS[3].x, 0.002, 0]] as const).entries()) { const o = this.add(g, sheet, scene); o.position.set(x, y, STANDS[i + 1].z); o.rotation.z = roll; o.visible = false; this.torn.push(o); }
  }

  /** The notices. */
  private paint(): void {
    const put = (m: T.Mesh, x: number, y: number, z: number, lean = 0) => { m.position.set(x, y, z); m.rotation.z = lean; this.scene.add(m); };
    put(this.sign(1.42, 0.17, '#ece6d6', '#17150f', ['DARK FLUID: SAFE AND WELL UNDERSTOOD'], [0.1]), 0.22, 2.0, BACK + 0.012, -0.008);
    put(this.sign(0.4, 0.34, '#efc02a', '#17150f', ['NO', 'SUDDEN', 'MOVES'], [0.095, 0.085, 0.095]), 1.2, 1.76, BACK + 0.012, 0.03);
  }
  private sign(w: number, h: number, paper: string, ink: string, lines: string[], sizes: number[]): T.Mesh {
    const c = document.createElement('canvas'), u = 420, g = c.getContext('2d')!;
    c.width = Math.round(w * u); c.height = Math.round(h * u);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = paper; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = ink; g.lineWidth = 0.01 * u; g.strokeRect(0.016 * u, 0.016 * u, (w - 0.032) * u, (h - 0.032) * u);
    let y = (h - sizes.reduce((a, b) => a + b * 1.1, 0)) / 2;
    lines.forEach((l, i) => { g.fillStyle = ink; g.font = `700 ${sizes[i] * u}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; g.fillText(l, c.width / 2, (y + sizes[i] * 0.6) * u, (w - 0.07) * u); y += sizes[i] * 1.1; });
    for (let i = 0; i < 90; i++) { g.fillStyle = '#0000000f'; const s = 4 + chance(i + 0.4) * 46; g.fillRect(chance(i + 0.1) * c.width, chance(i + 0.2) * c.height, s, s * 0.3); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, roughness: 0.7 })); m.receiveShadow = true;
    return m;
  }
}
const UP = new T.Vector3(0, 1, 0), TURN = new T.Quaternion(), glow2: T.BufferGeometry[] = [];
/** What sneezes. */
const NOSE: [number, number, number][] = [[-0.64, 1.6, -0.45], [0.5, 3, -0.7], [-0.66, 2.3, -0.45], [-0.2, 1, -0.28]];
