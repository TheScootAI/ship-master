import * as T from 'three/webgpu';
import { float, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from '../game/parts';
import { AWAY, CRUNCH, DONGS, GRENADES, LANDS, OPENS, OUT, PANELS, RISES, SHUTS, type FoldRun } from '../game/fold';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, rod, Shaft } from './emplacement';
import { bare, chance, Puffs } from './fillings';
import { assemble, block, finish, kit, plate, stencil } from './gear';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

const FOV = 24, PITCH = 0.25; // radians the camera looks down
const FRAME = { w: [3.95, 5.15], low: -0.72, high: 4.5 }; // what has to fit, on the plane of the wall: closer once it is folded
const MAT = { x: 1.62, z: 1.55, up: 0.13 }; // where everybody always lands
const BACK = -2.1, TOP = 4.35; // the wall behind the crew, and the box in the ceiling that the belt comes out of
const HOLE = 0.98; // the shaft, and the pod in it
const MID = 0.4, WIDE = 0.43, HIGH = 0.98, LOW = 0.07; // half of the middle plate, a panel, and where it starts
const NARROW = 0.1; // of its width is left of a panel that is folded in
const DEEP = 2.1; // how far the wall goes down into the pod
const BELT = { x: -0.2, z: 0.2, into: 1.62, pitch: 0.135, shown: 24 }; // the belt, and where it goes into the box
const STEP = 0.34; // where the one at the gun stands
const HAIR = [0x5a3a20, 0x17120f, 0x7a3b1d, 0x2c2622, 0x8a6a3a];
const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));

/** What a wing looks like right now: the panels it is folded in, with a spring in between. */
interface Spring { x: number; v: number }

/** The yard where a Grenadier Battlement goes back into its pod. The wall is steel, comes in eight panels, and does not want to. */
export class Yard {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 2, 60);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 2, 60);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private shaft = new Shaft(HOLE, this.kit);
  /** All that goes down the shaft, and what of it goes down into the pod first. */
  private pod = new T.Group();
  private stack = new T.Group();
  private lid = new T.Group();
  private gun = new T.Group();
  private wings: { rig: T.Group; panels: T.Group[]; trim: T.MeshStandardMaterial; lamp: T.MeshBasicMaterial; arrow: T.Mesh; shows: ReturnType<typeof uniform<'float', number>>; ink: ReturnType<typeof uniform<'color', T.Color>>; spring: Spring; seen: number }[] = [];
  private belt: T.InstancedMesh[] = [];
  private links: T.InstancedMesh;
  private down: T.Mesh;
  private downs = uniform(0);
  private pushers = [0, 1].map((i) => ({ person: new Person(i), face: new Face(HAIR[i], i === 0, i), stride: 0, x: 0 }));
  private gunner = { person: new Person(2), face: new Face(HAIR[2], true, 2), pull: 0 };
  private boss = { person: new Person(3), face: new Face(HAIR[3], true, 3, 1.2) };
  /** The one upstairs, who holds the other end of the belt. */
  private last = { person: new Person(4), face: new Face(HAIR[4], false, 0, 1.3) };
  private rope: T.Mesh;
  private shade: T.Object3D[] = [];
  private paper: T.Mesh;
  private sparks: Bits; private dust = new Puffs(60);
  private run: FoldRun | null = null;
  private at = 0;
  private jolt = 0;
  private wide = FRAME.w[1];
  private thud = 0;
  private swing = 0;
  private fold = 0;
  private marks = new Map<string, number>();
  private ready = false;
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];

  constructor() {
    const { scene, kit: k } = this;
    scene.background = new T.Color(0x0a0d0e);
    scene.environment = reflections(); scene.environmentIntensity = 0.75;
    scene.add(new T.HemisphereLight(0xc3d3dc, 0x3d3226, 0.66));
    const sun = new T.DirectionalLight(0xffedd2, 3.3);
    sun.position.set(-3.2, 7.5, 6.2); sun.target.position.set(0, 0.9, -0.2);
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.018; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.8, bottom: -3.6, near: 2, far: 18 });
    const rim = new T.DirectionalLight(0x9fd0f0, 2.2); rim.position.set(3.5, 5, -5);
    scene.add(sun, sun.target, rim, this.shaft.group, this.pod);
    this.pod.add(this.stack, this.lid);
    this.buildRoom();
    this.buildPod();
    this.buildWall();
    this.buildGun();

    // The belt: brass cartridges with a blunt nose, side by side.
    const round = (steps: [number, number][]) => bare(new T.LatheGeometry(steps.map(([x, r]) => new T.Vector2(r, x)), 14).rotateZ(-Math.PI / 2));
    this.belt = [[k.brass, round([[-0.125, 0], [-0.125, 0.052], [-0.115, 0.054], [-0.11, 0.047], [-0.1, 0.047], [-0.095, 0.05], [0.03, 0.05], [0.035, 0]])] as const, [k.olive, round([[0.03, 0.053], [0.075, 0.053], [0.105, 0.045], [0.125, 0.027], [0.132, 0]])] as const].map(([m, g]) => { const o = new T.InstancedMesh(g, m, BELT.shown); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o; });
    this.links = new T.InstancedMesh(mergeGeometries([-0.06, 0.005].map((x) => block(x, BELT.pitch / 2, 0.012, 0.022, BELT.pitch * 0.9, 0.09, 0.006)))!, k.dark, BELT.shown); this.links.frustumCulled = false; this.links.castShadow = true; scene.add(this.links);
    this.rope = new T.Mesh(bare(new T.CylinderGeometry(0.016, 0.016, 4, 8)).translate(0, 2, 0), finish(0xb9a27a, { rough: 0.95, metal: 0, worn: 0 })); this.rope.castShadow = true; scene.add(this.rope);

    // Arrows that show which way, whenever it matters.
    const arrow = (shows: T.Node<'float'>, ink: T.Node<'color'>) => {
      const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, side: T.DoubleSide }), q = uv(), bend = q.y.sub(0.5).abs().mul(0.55), one = q.x.mul(3).add(bend.mul(1.6)).sub(this.clock.mul(1.5)).fract();
      const tip = smoothstep(0, 0.06, one.sub(0.28)).mul(smoothstep(0, 0.06, float(0.72).sub(one)));
      m.colorNode = vec3(ink as never).mul(1.5); m.opacityNode = tip.mul(smoothstep(0, 0.16, q.x)).mul(smoothstep(1, 0.84, q.x)).mul(shows);
      const o = new T.Mesh(new T.PlaneGeometry(1.25, 0.56), m); o.renderOrder = 9; scene.add(o); return o;
    };
    this.wings.forEach((w, i) => { w.arrow = arrow(w.shows, w.ink); if (i) w.arrow.rotation.z = Math.PI; });
    this.down = arrow(this.downs, uniform(new T.Color(0xffd23a))); this.down.rotation.z = -Math.PI / 2; this.down.position.set(BELT.x - 0.36, 2.55, BELT.z);

    for (const c of [...this.pushers, this.gunner, this.boss, this.last]) { c.person.head.add(c.face.group); c.person.body.rotation.order = 'YXZ'; scene.add(c.person.body); }
    // Tangled up in it: over one shoulder and under the other arm, and around both ankles.
    const wrap: T.BufferGeometry[][] = [[], []], lay = (at: T.Vector3, out: T.Vector3, way: T.Vector3) => { const up = new T.Vector3().crossVectors(out, way).normalize(), m = new T.Matrix4().makeBasis(up, way, new T.Vector3().crossVectors(up, way)).setPosition(at); this.belt.forEach((b, i) => wrap[i].push(b.geometry.clone().scale(0.72, 0.72, 0.72).applyMatrix4(m))); };
    const loop = (n: number, put: (a: number) => T.Vector3, mid: T.Vector3) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, at = put(a), way = put(a + 0.05).sub(put(a - 0.05)).normalize(), out = at.clone().sub(mid); out.addScaledVector(way, -out.dot(way)).normalize(); lay(at, out, way); } };
    loop(19, (a) => new T.Vector3(Math.cos(a) * 0.235, 1.22 + Math.cos(a) * 0.2, Math.sin(a) * 0.205), new T.Vector3(0, 1.22, 0)); loop(11, (a) => new T.Vector3(Math.cos(a) * 0.21, 0.26 + 0.05 * Math.sin(a * 2), Math.sin(a) * 0.14), new T.Vector3(0, 0.26, 0));
    [k.brass, k.olive].forEach((m, i) => { const o = new T.Mesh(mergeGeometries(wrap[i])!, m); o.castShadow = true; this.last.person.body.add(o); });
    this.last.person.body.traverse((o) => { if (o.castShadow) this.shade.push(o); });
    this.paper = this.buildPaper(); scene.add(this.paper);

    const hot = new T.MeshBasicMaterial({ color: new T.Color(5, 2.6, 0.7), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), along = new T.Vector3(), X = new T.Vector3(1, 0, 0);
    this.sparks = new Bits(new T.BoxGeometry(1, 0.03, 0.03), hot, 110, (o, b) => { along.set(b.vx, b.vy, b.vz); const v = along.length(), s = 1 - b.age / b.life; if (v > 0.01) o.quaternion.setFromUnitVectors(X, along.divideScalar(v)); o.scale.set(b.size * (0.05 + v * 0.035) * s, s, s); });
    scene.add(this.sparks.mesh, this.dust.mesh);
  }
  private clock = uniform(0);

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const).map(([c, a, share, slide]) => {
      const far = Math.max((FRAME.high - FRAME.low) / 2 / (half * share), this.wide / 2 / (half * a)), seen = 2 * half * far, spare = Math.max(0, seen * share - (FRAME.high - FRAME.low));
      c.aspect = a; c.updateProjectionMatrix();
      return { c, y: (FRAME.high + FRAME.low) / 2 - slide * seen + spare * 0.3, far };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void {
    for (const { c, y, far } of this.aims) { c.position.set(dx, y + dy + far * Math.sin(PITCH), far * Math.cos(PITCH)); c.lookAt(dx, y + dy, 0); c.updateMatrixWorld(); }
  }
  /** Where something is on the page. */
  toPage(x: number, y: number, z = 0): Point { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  /** How far out the end of a wing is that is folded this much. */
  private reach(f: number): number { return MID + 0.02 + PANELS * WIDE * this.share(f); }
  private share(f: number): number { return 1 - (1 - NARROW) * Math.min(1, Math.abs(f) / PANELS); }
  /** Once in every run, when `at` has passed. */
  private once(name: string, at: number, t: number): boolean { if (t < at || this.marks.get(name) === at) return false; this.marks.set(name, at); return t < at + 0.5; }

  update(run: FoldRun, dt: number, still: boolean): void {
    if (!this.ready) this.letter();
    const t = run.time, fresh = run !== this.run;
    if (fresh) {
      this.run = run; this.at = t; this.jolt = this.thud = this.swing = this.fold = 0; this.marks.clear(); this.sparks.clear(); this.dust.clear();
      this.wings.forEach((w, i) => { w.spring = { x: t < OUT ? PANELS : run.wings[i].clicks, v: 0 }; w.seen = run.wings[i].clicks; }); for (const p of this.pushers) p.stride = 0; this.gunner.pull = 0;
    }
    const step = Math.min(0.5, Math.max(0, t - this.at)); this.at = t; this.clock.value = still ? 0 : t;
    // Closer when it is small, and out of the way when it is not.
    const flung = run.wings.some((w) => t >= w.boingAt - 0.05 && t < w.boingAt + 1.2), wants = run.phase === 'done' ? (run.crushed ? 5 : 4.1) : t < OPENS || flung ? FRAME.w[1] : Math.max(FRAME.w[0], Math.min(FRAME.w[1], 2 * Math.max(...run.wings.map((w) => this.reach(w.clicks))) + 2.1));
    this.wide += (wants - this.wide) * (step ? 1 - Math.exp(-step * (wants > this.wide ? 9 : 1.8)) : fresh ? 1 : 0);
    const gone = this.shaft.update(run.leaving, this.camera), over = t - run.sinksAt;
    this.poseWings(run, t, step, still);

    // The wall comes out of the pod, and goes back into it.
    const rise = smooth(RISES, RISES + 0.3, t), sunk = run.crushed ? smooth(0, 0.12, over) * 0.3 - 0.1 * smooth(0.35 - CRUNCH, 0.45 - CRUNCH, over) * -1 : smooth(0, 0.8, over), bounce = still || t > RISES + 1 ? 0 : 0.07 * Math.sin((t - RISES - 0.3) * 24) * Math.exp(-Math.max(0, t - RISES - 0.3) * 7) * +(t > RISES + 0.3);
    this.pod.position.y = -gone - (run.crushed ? 0.1 * smooth(-0.45, -0.38, over) : 0);
    this.stack.position.y = -DEEP * (1 - rise) + bounce - DEEP * (run.crushed ? 0 : sunk); this.stack.visible = rise > 0 && (run.crushed || over < SHUTS + 0.1);
    const shut = run.crushed ? 0 : smooth(SHUTS - 0.36, SHUTS, over) ** 2.2, knock = t - run.sinksAt - DONGS, hop = still || run.crushed || knock < 0 ? 0 : 0.26 * Math.abs(Math.sin(knock * 11)) * Math.exp(-knock * 5);
    this.lid.rotation.x = (Math.PI - 0.02) * (1 - shut) + hop; this.lid.position.y = 0.03 - (run.crushed ? this.pod.position.y : 0); // nobody had time for the lid
    if (over > 0 && this.once('sinks', run.sinksAt, t)) this.thud = Math.max(this.thud, 0.5);
    if (!run.crushed && this.once('lid', run.sinksAt + SHUTS, t)) { this.jolt = 1.6; this.burst(0, 0.1, HOLE, 26, 3, still); this.smoke(0, 0.05, HOLE + 0.1, 12, 1.8); }
    if (!run.crushed && this.once('dong', run.sinksAt + DONGS, t)) this.jolt = 1.1;
    if (run.crushed && this.once('crunch', run.sinksAt, t)) { this.jolt = 3; for (const s of [-1, 1]) this.burst(s * HOLE, 0.1, 0.1, 34, 5, still); this.smoke(0, 0.2, 0.6, 12, 2.5); }

    this.poseBelt(run, t, step, still);
    this.posePushers(run, t, step, still);
    this.poseOthers(run, t, step, still);
    this.sparks.update(step, 9, 0.02); this.dust.update(step);
    this.jolt *= Math.exp(-step * 8); this.thud *= Math.exp(-step * 10);
    const shake = still ? 0 : this.jolt * 0.03 + 0.06 * this.shaft.shakes;
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77) - (still ? 0 : this.thud * 0.03));
  }

  private burst(x: number, y: number, z: number, n: number, v: number, still: boolean): void {
    if (!still) for (let i = 0; i < n; i++) { const a = chance(i + x) * 6.28, s = v * (0.3 + chance(i + 30)); this.sparks.add({ x, y: y + chance(i + 3) * 0.1, z, vx: Math.cos(a) * s, vy: 0.6 + chance(i + 60) * v, vz: Math.sin(a) * s * 0.6 + 0.4, life: 0.2 + chance(i + 90) * 0.4, size: 1.1 }); }
  }
  private smoke(x: number, y: number, z: number, n: number, wide: number): void { for (let i = 0; i < n; i++) this.dust.add(x + (chance(i * 1.7) - 0.5) * wide, y + chance(i + 5) * 0.2, z + (chance(i + 9) - 0.5) * 0.4, (chance(i + 2) - 0.5) * 1.6, 0.25 + 0.3 * chance(i + 3), 0.35 + chance(i + 4) * 0.35, 0.7 + 0.5 * chance(i + 6), [0.5, 0.49, 0.46, 0.4]); }

  private poseWings(run: FoldRun, t: number, dt: number, still: boolean): void {
    this.wings.forEach((w, i) => {
      const wing = run.wings[i], s = i ? 1 : -1, shaking = run.shaking(wing), since = t - wing.boingAt, loose = since >= 0 && since < 1.1, crush = run.crushed && t >= run.sinksAt;
      const wants = t < OUT ? PANELS : crush ? PANELS : wing.clicks + Math.min(1, wing.push) * 0.92 - shaking * 0.42 * (still ? 0.6 : 0.5 + 0.5 * Math.sin(t * 46 + i));
      const stiff = crush ? 2600 : loose ? 210 : 1500, damp = crush ? 70 : loose ? 6.5 : 58, sp = w.spring;
      if (still || dt === 0) { sp.x = wants; sp.v = 0; } else for (let left = dt; left > 0; left -= 1 / 240) { const h = Math.min(left, 1 / 240); sp.v += ((wants - sp.x) * stiff - sp.v * damp) * h; sp.x += sp.v * h; if (sp.x > PANELS) { sp.x = PANELS; sp.v = Math.min(0, sp.v); } }
      const share = this.share(sp.x), turn = Math.acos(Math.min(1, share)), up = crush ? 0.34 * Math.exp(-(t - run.sinksAt) * 3.5) : loose && !still ? Math.sin(since * 38) * Math.exp(-since * 4) * 0.035 : 0;
      w.panels.forEach((p, n) => { p.position.set(WIDE * share * n, 0, n % 2 ? -WIDE * Math.sin(turn) : 0); p.rotation.set(0, n % 2 ? -turn : turn, up * (n + 1) * 0.5); });
      if (wing.clicks > w.seen && t > OPENS) { const x = s * this.reach(wing.clicks); this.jolt = Math.max(this.jolt, wing.clicks === PANELS ? 1 : 0.5); this.burst(x, 0.5, 0.1, wing.clicks === PANELS ? 22 : 10, 2.4, still); }
      w.seen = wing.clicks;
      if (wing.boingAt > 0 && this.once(`boing${i}`, wing.boingAt, t)) { this.jolt = Math.max(this.jolt, 1.5); this.smoke(s * 1.4, 0.15, 0.3, 7, 1.6); }
      if (this.once(`held${i}`, wing.heldAt, t) && wing.caught) this.burst(s * this.reach(4), 0.7, 0.2, 34, 3.6, still);
      const blink = shaking > 0 && (still || Math.sin(t * (14 + 16 * shaking)) > -0.2);
      w.trim.emissive.setHex(blink ? 0xff2a08 : 0x000000); w.trim.emissiveIntensity = 1.4 + shaking;
      w.lamp.color.set(...((blink ? [3.4, 0.35, 0.1] : shaking > 0 ? [0.3, 0.04, 0.02] : wing.clicks === PANELS ? [0.35, 2.1, 0.4] : [1.5, 0.95, 0.12]) as [number, number, number]));
      // Which way to push. Loud when it shakes, and shown on the first few.
      const teach = run.phase === 'fold' && wing.clicks < PANELS && run.folded < 4 && t < wing.pushedAt + 99 ? smooth(OPENS - 0.3, OPENS, t) * (t > wing.pushedAt + 0.35 ? 0.85 : 0.25) : run.open && wing.clicks < PANELS && t > Math.max(wing.boingAt + 0.5, wing.pushedAt + 0.7) ? 0.85 : 0;
      w.shows.value = run.open ? (shaking > 0 ? 1 : teach) : 0; w.arrow.visible = w.shows.value > 0.01; w.ink.value.setHex(shaking > 0 ? 0xff3512 : 0xffd23a);
      const pulse = shaking > 0 && !still ? 1.12 + 0.12 * Math.sin(t * 16) : 1; w.arrow.scale.set(pulse, pulse, 1); w.arrow.position.set(s * (Math.max(0.95, this.reach(sp.x) - 0.35)), 0.62, 0.2);
    });
  }

  private poseBelt(run: FoldRun, t: number, dt: number, still: boolean): void {
    const m = new T.Matrix4(), q = new T.Quaternion(), at = new T.Vector3(), one = new T.Vector3(1, 1, 1), e = new T.Euler(), comes = smooth(0, 0.55, t - run.beltAt), full = run.full ? t - run.doneAt : -1;
    this.swing += ((still ? 0 : run.speed / 11) - this.swing) * Math.min(1, dt * 7);
    const rest = GRENADES - run.loaded, end = BELT.into + rest * BELT.pitch; let n = 0;
    const from = run.beltAt < Infinity ? BELT.into + (TOP + 0.3 - BELT.into) * (1 - comes) : TOP + 1, wild = run.beltAt < Infinity && !run.shut ? 1 : 0;
    for (let i = 0; i < BELT.shown + 2 && n < BELT.shown && full < 0.12; i++) {
      const y = from + (i + (Math.ceil(run.loaded) - run.loaded)) * BELT.pitch - (full >= 0 ? 1 : 0); if (y > Math.min(end + 0.01, TOP + 0.35) || y < BELT.into - 0.16) continue;
      const k = Math.sin(Math.PI * Math.min(1, Math.max(0, (y - BELT.into) / (TOP - BELT.into)))), sway = still ? 0 : k * (0.045 * this.swing * Math.sin(t * 23 + y * 3) + 0.05 * wild * Math.sin(t * 9 + y * 2) + (0.012 + (run.crushed ? 0.09 * Math.exp(-Math.max(0, t - run.sinksAt) * 0.5) * (1 - k * 0.5) * +(t > run.sinksAt) : 0)) * Math.sin(t * (run.crushed ? 5 : 1.7) + y));
      m.compose(at.set(BELT.x + sway, y, BELT.z + 0.03 * k * this.swing * Math.sin(t * 31 + y * 5)), q.setFromEuler(e.set(0, 0, still ? 0 : 0.12 * this.swing * Math.sin(t * 27 + i * 1.9))), one);
      for (const b of this.belt) b.setMatrixAt(n, m); this.links.setMatrixAt(n++, m);
    }
    for (const b of [...this.belt, this.links]) { b.count = n; b.instanceMatrix.needsUpdate = true; }
    // The box takes it badly.
    const { gun } = this; gun.position.y = still ? 0 : -0.012 * this.swing * Math.abs(Math.sin(t * 34)); gun.rotation.z = still ? 0 : 0.012 * this.swing * Math.sin(t * 40);
    this.downs.value = run.open && run.phase === 'belt' && run.shut && t > run.beltAt + 0.3 && (t > run.pulledAt + 0.4 || run.loaded < 14) && !run.wings.some((w) => run.shaking(w)) ? 0.9 : 0; this.down.visible = this.downs.value > 0;

    // Whoever holds the other end comes down with it. First the boots, then the rest, and none of it is their idea.
    const { person: p, face } = this.last, body = p.body, feet = end - 0.1, held = run.beltAt < Infinity && feet < TOP + 0.5; body.visible = false; this.rope.visible = false;
    if (!held || (run.phase === 'done' && !run.full)) { if (run.phase === 'done' && held) { body.visible = true; this.hang(run, t, still, feet); } return; }
    body.visible = true;
    if (full < 0) return this.hang(run, t, still, feet);
    const lands = LANDS - 0.15, fall = Math.min(1, full / lands), top = 1.72, over = t - run.sinksAt;
    if (full < lands) { body.position.set(BELT.x, feet + (top - feet) * fall * fall, BELT.z - 0.02); body.rotation.set(0, Math.PI, 0); p.flail(still ? 0 : t); face.set(1, 1, 0); return; }
    if (this.once('lands', run.doneAt + lands, t)) { this.thud = 2; this.jolt = 1.4; this.burst(0, 1.6, 0.2, 24, 3, still); this.smoke(0, 1.5, 0.3, 8, 1); }
    // Down with it, and off to the back before the lid comes.
    const y = Math.max(0, top - DEEP * smooth(0, 0.8, over)), off = smooth(0.5, 0.95, over); body.position.set(BELT.x + (0.05 - BELT.x) * off, y + 0.5 * Math.sin(Math.PI * off), BELT.z - 0.02 - 1.4 * off); body.rotation.set(0, Math.PI, 0);
    if (over < 0.5) { p.balance(still ? 0 : t, 0.7, 0.1); face.set(0.8, 1, 0); } else if (off < 1) { p.fly(off, false); face.set(0.8, 0.8, 0); } else this.after(p, face, over, t, 3, still);
  }
  private hang(run: FoldRun, t: number, still: boolean, feet: number): void {
    const { person: p, face } = this.last, tug = this.swing, lazy = still ? 0 : t;
    p.body.position.set(BELT.x + (still ? 0 : 0.03 * tug * Math.sin(t * 17)), feet, BELT.z - 0.1); p.body.rotation.set(0, Math.PI + (still ? 0 : 0.25 * Math.sin(t * 1.9)), still ? 0 : 0.05 * Math.sin(t * 2.7)); p.dangle(lazy * (0.6 + tug)); face.set(0.6 + 0.4 * tug, 1, 0); for (const o of this.shade) o.castShadow = feet < TOP - 1.2; // or the shadow is down long before
    this.rope.visible = true; this.rope.position.set(BELT.x + 0.02, feet + 1.9, BELT.z - 0.12); void run;
  }

  private posePushers(run: FoldRun, t: number, dt: number, still: boolean): void {
    const over = t - run.sinksAt;
    this.pushers.forEach((c, i) => {
      const { person: p, face } = c, body = p.body, w = run.wings[i], s = i ? 1 : -1, own = still ? 0 : t + i * 1.3, since = t - w.boingAt, shaking = run.shaking(w), x = this.reach(this.wings[i].spring.x) + 0.4, home = s * Math.max(0.98, x);
      const idle = { x: s * 1.35, z: 0.35 }, flown = { x: s * MAT.x * 0.98, z: MAT.z - 0.8 };
      body.visible = true; body.rotation.set(0, s * (Math.PI / 2), 0); body.position.set(home, 0, 0);
      if (t < OUT) { body.position.set(idle.x, 0, idle.z); body.rotation.y = Math.PI - s * -0.55; p.watch(own, 0, 0); face.set(0.1, -0.2, 0); if (t > RISES) { p.watch(own, 0, 0); p.head.rotation.x = 0.1; face.set(0.7, 1, 0); } return; }
      if (run.phase === 'done' && (run.crushed ? over > -CRUNCH + 0.05 : over > -0.05)) { // step back, all of them
        const back = run.crushed ? smooth(-CRUNCH, -CRUNCH + 0.4, over) : smooth(0, 0.5, over), from = body.position.x; body.position.set(from + (s * 1.72 - from) * back, 0, 0.1 * back); body.rotation.y = s * (Math.PI / 2) + (Math.PI - s * 0.55 - s * (Math.PI / 2)) * back * (i ? 1 : 1);
        if (i === 0) body.rotation.y = -Math.PI / 2 - (Math.PI / 2 - 0.55) * back;
        if (back < 1) p.stroll(back * 6, false); else this.after(p, face, over, t, i, still, run.crushed); if (back < 1) face.set(0.2, 0.4, 0); return;
      }
      if (since < 1.45) { // along with the wing, over the floor, and back again
        const first = w.boingAt === OUT, fly = Math.min(1, since / 0.5), lie = smooth(0.42, 0.5, since), up = smooth(first ? 0.85 : 0.75, first ? 1.05 : 0.92, since), back = smooth(first ? 1.02 : 0.9, first ? 1.42 : 1.3, since), start = first ? idle.x : s * (this.reach(w.clicks + w.lost) + 0.4), z0 = first ? idle.z : 0;
        const fx = start + (flown.x - start) * fly, fz = z0 + (flown.z - z0) * fly; body.position.set(fx + (home - fx) * back, 0, fz * (1 - back));
        if (up < 1) {
          const air = still ? 0 : Math.sin(Math.PI * fly); body.position.y = 1.15 * Math.sin(Math.PI * fly) * (1 - lie) + (0.15 + MAT.up) * lie * (1 - up) + (still ? 0 : 0.14 * Math.max(0, Math.sin((since - 0.5) * 18)) * Math.exp(-(since - 0.5) * 12) * +(since > 0.5));
          body.rotation.set((Math.PI / 2) * smooth(0, 1, fly) * (1 - up), s * (Math.PI / 2) * (1 - 0.86 * fly), -s * 0.45 * air);
          if (fly < 1) p.flail(t); else p.sprawl(still ? 0 : t); face.set(fly < 1 ? 1 : 0.6, 1, fly < 1 ? 0 : 1);
          if (since > 0.5 && this.once(`thump${i}`, w.boingAt + 0.5, t)) { this.smoke(flown.x, 0.1, MAT.z + 0.6, 6, 1.1); this.jolt = Math.max(this.jolt, 0.5); }
        } else { body.rotation.y = s * (Math.PI / 2) * (1 - 0.7 * (1 - back)); c.stride += dt * 15; p.sprint(c.stride); face.set(0.3, -0.6, 0); }
        c.x = body.position.x; return;
      }
      const v = dt > 0 ? (body.position.x - c.x) / dt : 0; c.x = body.position.x;
      const pushing = t < w.pushedAt + 0.22, effort = pushing ? 1 : w.push > 0 ? 0.6 : 0.12;
      c.stride += Math.min(dt * 14, Math.abs(v) * dt * 5 + (pushing && !still ? dt * 7 : 0));
      if (w.caught && w.clicks === PANELS && !pushing && shaking === 0) { body.rotation.y = s * -(Math.PI / 2); body.position.x = s * (this.reach(this.wings[i].spring.x) + 0.3); p.smug(own); face.set(0.18, -0.4, Math.sin(own * 0.9) > 0.3 ? 1 : 0); return; }
      p.shove(c.stride + 0.5, effort * 0.7, still ? 0 : shaking * 0.5 * Math.sin(t * 40), 0.1 + 0.2 * effort + 0.12 * shaking);
      if (shaking > 0 && !still) { body.position.x += s * 0.05 * shaking * Math.abs(Math.sin(t * 46 + i)); body.rotation.z = 0.05 * shaking * Math.sin(t * 40); p.head.rotation.y = -s * 0.9; }
      face.set(shaking > 0 ? 0.6 + 0.4 * shaking : 0.15 + 0.35 * effort, shaking > 0 ? 1 : -0.8, 0);
    });
  }

  /** What everybody does once it is in: glad, then not so sure, then glad again when it has gone. `who` keeps them apart. */
  private after(p: Person, face: Face, over: number, t: number, who: number, still: boolean, crushed = false): void {
    const own = still ? 0 : t + who * 0.9, knock = over - DONGS;
    if (crushed) { if (over < 0) { p.watch(own, 0, 0); face.set(0.4, 1, 0); } else if (over < 0.7 && !still) { p.flinch(over, t); face.set(0.9, 1, 1); } else { p.watch(own, 0, 0); p.head.rotation.set(-0.25, who === 1 ? 0.25 * Math.sin(own * 1.3) : 0, 0); face.set(who === 0 ? 0.7 : 0.15, 0.8, 0); } return; }
    if (over < SHUTS) { p.watch(own, 0, 0); face.set(0.3, 0.3, 0); }
    else if (knock < 0) { p.cheer(own); p.head.rotation.x = 0.12; face.set(0.9, -0.2, 0); }
    else if (knock < 0.55 && !still) { p.flinch(knock * 0.9, t); face.set(1, 1, 0); }
    else if (over < AWAY + 0.5) { p.watch(own, 0, 0); p.head.rotation.x = -0.2; face.set(0.25, 1, 0); }
    else { p.cheer(own); p.head.rotation.x = 0.14; face.set(0.9, -0.2, 0); }
  }

  private poseOthers(run: FoldRun, t: number, dt: number, still: boolean): void {
    const over = t - run.sinksAt, own = still ? 0 : t, near = Math.max(...run.wings.map((w) => run.shaking(w))), burst = Math.min(...run.wings.map((w) => (t >= w.boingAt ? t - w.boingAt : 9))), { gunner: g, boss: b } = this;
    // At the gun, behind the wall: takes the belt and passes it on.
    const p = g.person; p.body.visible = true; p.body.rotation.set(0, Math.PI, 0); const on = smooth(OPENS - 0.45, OPENS - 0.1, t) * (1 - (run.phase === 'done' ? smooth(-0.24, 0.05, over + (run.full ? 0.4 : 0)) : 0)), hauls = run.phase === 'belt' ? 1 : 0; p.body.position.set(-0.62 * +(run.phase === 'done') * (1 - on) + 0.12 * on, STEP * on + 0.25 * Math.sin(Math.PI * on), -1.3 + 0.94 * on); p.body.rotation.y = Math.PI - 0.5 * hauls * on; g.pull += this.swing * dt * 5.5;
    if (run.phase === 'done' && over > -0.1) { this.after(p, g.face, over, t, 2, still, run.crushed); }
    else if (burst < 0.6 && t > OUT) { p.attend(own, 0, 1); g.face.set(0.8, 1, burst < 0.3 ? 1 : 0); }
    else if (run.phase === 'belt' && run.shut) { const k = Math.max(0.25, this.swing); p.haul(still ? 0.3 : g.pull, k); g.face.set(0.2 + 0.5 * k, near > 0 ? 0.8 : -0.6, 0); }
    else { p.watch(own, 0, 0); p.head.rotation.set(-0.1, 0.5 * Math.sin(own * 0.8), 0); g.face.set(0.1 + 0.5 * near, near > 0 ? 1 : 0.2, 0); }
    // The one with the instructions, which do not fold either.
    const q = b.person; q.body.visible = true; q.body.position.set(1.5, 0, -1.35); q.body.rotation.set(0, Math.PI - 0.12, 0);
    const folds = run.crushed ? 0 : smooth(0.9, 1.6, over) * (1 - smooth(DONGS + 0.02, DONGS + 0.14, over)), flap = burst < 0.7 && !still ? Math.sin(burst * 30) * Math.exp(-burst * 5) : 0;
    this.fold += (folds - this.fold) * Math.min(1, dt * 22);
    q.attend(own, 0, 0); q.head.rotation.set(burst < 0.7 || near > 0.3 ? 0.05 : -0.28, burst < 0.7 || near > 0.3 ? 0.35 : 0.12 * Math.sin(own * 0.7), 0); b.face.set(burst < 0.7 ? 0.9 : 0.12, burst < 0.7 ? 1 : 0.5, 0);
    const { paper } = this; paper.position.set(1.45, 1.19 + 0.02 * flap, -1.0); paper.rotation.set(-0.35 + 0.18 * flap, -0.1, 0.03 * Math.sin(own * 1.3)); paper.scale.set(1 - 0.86 * this.fold, 1 + 0.02 * flap, 1 + 1.6 * this.fold);
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const o of [...this.wings.map((w) => w.arrow), this.down, this.rope, this.last.person.body, this.stack]) o.visible = true;
    for (const b of [...this.belt, this.links]) { b.count = 3; for (let i = 0; i < 3; i++) b.setMatrixAt(i, new T.Matrix4().setPosition(0, 2 + i, 0.3)); b.instanceMatrix.needsUpdate = true; }
    this.dust.add(0, 1, 0, 0, 0, 1, 1, [0.5, 0.5, 0.5, 0.5]); this.dust.update(0.01); this.shaft.show(); this.run = null;
  }

  private letter(): void {
    this.ready = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z = BACK + 0.03) => { const m = stencil(text, w, h, ink); m.position.set(x, y, z); this.scene.add(m); return m; };
    say('OPENS IN', 0.86, 0.23, '#c9cdc0', -1.36, 3.3); say('3 SECONDS', 1.34, 0.36, '#e6c33a', -1.36, 2.97);
    const mm = say('40 MM', 0.56, 0.21, '#e6c33a', BELT.x, TOP + 0.78, BELT.z - 0.05 + 0.365); mm.renderOrder = 1; say('CLOSES IN', 0.94, 0.23, '#c9cdc0', 1.2, 3.3); say('3 HOURS', 1.1, 0.36, '#e6c33a', 1.2, 2.97);
    const on = (to: T.Object3D, m: T.Mesh) => { m.removeFromParent(); to.add(m); return m; };
    on(this.gun, say('E/GL-21', 0.27, 0.075, '#d8dccf', 0.235, 0.96, 0.082));
    const top = on(this.lid, say('E/GL-21', 0.9, 0.24, '#e6c33a', 0, 0, 0)); top.rotation.set(-Math.PI / 2, 0, 0); top.position.set(0, 0.037, -HOLE + 0.42);
    const under = on(this.lid, say('THIS SIDE IN', 0.95, 0.2, '#c9cdc0', 0, 0, 0)); under.rotation.set(Math.PI / 2, 0, 0); under.position.set(0, -0.056, -HOLE - 0.02); under.scale.y = 1;
  }

  /** The foot of the pod around the hole, the deck the wall stands on, and the lid, which lies open in front. */
  private buildPod(): void {
    const { pod, lid, kit: k } = this, R = HOLE - 0.02, slot = { w: 0.66, front: 0.42, back: 0.56 };
    const disc = new T.Shape(); disc.absarc(0, 0, R, 0, Math.PI * 2); disc.holes.push(new T.Path([[-slot.w, -slot.front], [slot.w, -slot.front], [slot.w, slot.back], [-slot.w, slot.back]].map(([x, y]) => new T.Vector2(x, y))));
    const deck = bare(new T.ExtrudeGeometry(disc, { depth: 0.06, bevelEnabled: false, curveSegments: 40 })).rotateX(-Math.PI / 2).translate(0, -0.07, 0), well = new T.MeshBasicMaterial({ color: 0x050607, side: T.DoubleSide });
    pod.add(assemble(k, {
      dark: [deck], steel: Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return bare(new T.CylinderGeometry(0.02, 0.02, 0.02, 6)).translate(Math.cos(a) * (R - 0.06), 0, Math.sin(a) * (R - 0.06)); }),
      yellow: [block(0, -0.008, slot.front + 0.035, 2 * slot.w + 0.12, 0.012, 0.05, 0.002), block(0, -0.008, -slot.back - 0.035, 2 * slot.w + 0.12, 0.012, 0.05, 0.002), ...[-1, 1].map((s) => block(s * (slot.w + 0.035), -0.008, (slot.front - slot.back) / 2, 0.05, 0.012, slot.front + slot.back, 0.002))],
    }));
    const pit = new T.Mesh(mergeGeometries([block(0, -0.95, -slot.back - 0.02, 2 * slot.w, 1.8, 0.02, 0.001), block(-slot.w - 0.02, -0.95, 0, 0.02, 1.8, 1.2, 0.001), block(slot.w + 0.02, -0.95, 0, 0.02, 1.8, 1.2, 0.001), block(0, -1.85, 0, 2 * slot.w, 0.02, 1.2, 0.001), drum([[R, -0.05], [R, -1.9], [0, -1.9]], 40)])!, well); pod.add(pit);
    // The lid turns about the front edge of the hole. Lying open, its inside is up.
    lid.position.set(0, 0.03, HOLE + 0.02);
    const mid = -HOLE - 0.02, ring = (r0: number, r1: number, y: number, h: number) => drum([[r0, y - h / 2], [r1, y - h / 2], [r1, y + h / 2], [r0, y + h / 2], [r0, y - h / 2]], 48).translate(0, 0, mid);
    lid.add(assemble(k, {
      mid: [drum([[0, -0.03], [R - 0.02, -0.03], [R, -0.01], [R, 0.01], [R - 0.02, 0.03], [0, 0.03]], 48).translate(0, 0, mid)],
      yellow: [ring(R - 0.12, R - 0.05, 0.03, 0.012)],
      dark: [ring(0.36, 0.44, -0.035, 0.03), ...Array.from({ length: 8 }, (_, i) => block(0, -0.035, 0.66, 0.06, 0.03, 0.44, 0.008).rotateY((i / 8) * Math.PI * 2 + Math.PI / 8).translate(0, 0, mid)), ring(R - 0.1, R - 0.05, -0.035, 0.03)],
      steel: [-0.3, 0.3].flatMap((x) => [bare(new T.CylinderGeometry(0.04, 0.04, 0.2, 14).rotateZ(Math.PI / 2)).translate(x, 0, 0.01), block(x, -0.005, -0.1, 0.12, 0.05, 0.2, 0.01)]),
    }));
  }

  /** The plate in the middle and the two wings, with the triangles pressed into them as on the real one. */
  private buildWall(): void {
    const { stack, kit: k } = this, skin = finish(0x5d666b, { rough: 0.52, metal: 0.35, worn: 0.95, bare: 0xc3ccd0 }), under = finish(0x495256, { rough: 0.72, metal: 0.2, worn: 0.2 });
    const add = (g: T.BufferGeometry[], m: T.Material, to: T.Object3D) => { const o = new T.Mesh(mergeGeometries(g)!, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const top = 1.3;
    add([plate(P([-MID, LOW - 0.04], [MID, LOW - 0.04], [MID, top], [MID - 0.12, top + 0.02], [MID - 0.12, top - 0.1], [-MID + 0.12, top - 0.1], [-MID + 0.12, top + 0.02], [-MID, top]), 0.09, 0, 0.02),
      ...[0.3, 0.52, 0.74, 0.96].map((y) => block(0, y, 0.05, 2 * MID - 0.1, 0.17, 0.03, 0.01))], skin, stack);
    add([block(0, LOW + 0.05, 0.1, 0.36, 0.17, 0.12, 0.03), block(-0.3, LOW + 0.03, 0.09, 0.12, 0.14, 0.1, 0.02), block(0.3, LOW + 0.03, 0.09, 0.12, 0.14, 0.1, 0.02), block(0, 0, 0, 1.1, 0.06, 0.34, 0.01), block(0.08, STEP - 0.02, -0.32, 0.5, 0.04, 0.34, 0.01), ...[-0.12, 0.28].map((x) => rod([x, STEP - 0.03, -0.46], [x, LOW, -0.08], 0.016, 8))], k.dark, stack);
    add([-1, 1].flatMap((s) => Array.from({ length: 5 }, (_, i) => bare(new T.CylinderGeometry(0.014, 0.014, 0.02, 6).rotateX(Math.PI / 2)).translate(s * (0.12 + i * 0.05), 1.09, 0.05))), k.steel, stack);
    for (const s of [-1, 1]) {
      const rig = new T.Group(), panels: T.Group[] = [], trim = new T.MeshStandardMaterial({ color: 0xe0b21c, roughness: 0.6, metalness: 0.1 }), lamp = new T.MeshBasicMaterial({ color: 0xffffff });
      rig.position.set(s * (MID + 0.02), 0, 0); rig.scale.x = s; stack.add(rig);
      for (let n = 0; n < PANELS; n++) {
        const g = new T.Group(), W = WIDE - 0.012, inner = n ? HIGH : top - 0.05, h = LOW + HIGH, tall = (x: number) => LOW + inner + (h - LOW - inner) * (x / W);
        const tri = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) => P([x0, y0], [x1, y1], [x2, y2]);
        add([plate(P([0.004, LOW], [W, LOW], [W, h], [0.004, tall(0)]), 0.032, 0, 0.009, [tri(0.12, LOW + 0.6, W - 0.05, LOW + 0.86, 0.12, LOW + 0.86).reverse(), tri(0.12, LOW + 0.16, W - 0.05, LOW + 0.16, 0.12, LOW + 0.42), P([0.26, LOW + 0.33], [0.36, LOW + 0.43], [0.36, LOW + 0.37], [0.3, LOW + 0.31]), P([0.26, LOW + 0.65], [0.3, LOW + 0.68], [0.36, LOW + 0.61], [0.36, LOW + 0.55])].map((o) => (T.ShapeUtils.area(o.map((q) => new T.Vector2(q.x, q.y))) > 0 ? o.reverse() : o))),
          ...[1, -1].flatMap((f) => [block(W * 0.62, LOW + 0.5, f * 0.018, 0.24, 0.018, 0.01, 0.003), block(W * 0.45, LOW + 0.915, f * 0.018, 0.3, 0.018, 0.01, 0.003)])], skin, g);
        add([plate(P([0.03, LOW + 0.03], [W - 0.03, LOW + 0.03], [W - 0.03, h - 0.03], [0.03, h - 0.03]), 0.014, 0, 0.002)], under, g);
        const strip = [1, -1].map((f) => block(W / 2, LOW + 0.075, f * 0.0175, W - 0.03, 0.028, 0.006, 0.002)); if (n === PANELS - 1) strip.push(...[1, -1].map((f) => block(W - 0.045, LOW + HIGH / 2, f * 0.0175, 0.034, HIGH - 0.06, 0.006, 0.002)), block(W + 0.03, 0.9, 0, 0.06, 0.52, 0.06, 0.018));
        add(strip, trim, g);
        add([0.14, 0.5, 0.86].map((y) => bare(new T.CylinderGeometry(0.02, 0.02, 0.12, 10)).translate(0, LOW + y, n % 2 ? -0.012 : 0.012)), k.steel, g);
        rig.add(g); panels.push(g);
      }
      const l = new T.Mesh(bare(new T.SphereGeometry(0.045, 16, 10)), lamp); l.position.set(s * 0.29, 1.2, 0.06); l.scale.z = 0.6; stack.add(l);
      add([bare(new T.TorusGeometry(0.052, 0.012, 8, 24)).translate(s * 0.29, 1.2, 0.05)], k.dark, stack);
      this.wings.push({ rig, panels, trim, lamp, arrow: null as never, shows: uniform(0) as never, ink: uniform(new T.Color(0xffd23a)) as never, spring: { x: 0, v: 0 }, seen: 0 });
    }
  }

  /** The grenade launcher in the middle, with the big box for all its ammunition in front. It points at you. */
  private buildGun(): void {
    const { gun, stack, kit: k } = this, along = (steps: [number, number][], x: number, y: number) => bare(new T.LatheGeometry(steps.map(([z, r]) => new T.Vector2(r, z)), 26).rotateX(Math.PI / 2).translate(x, y, 0));
    const y = 1.47, bx = BELT.x, bz = BELT.z;
    gun.add(assemble(k, {
      dark: [block(0.06, y, -0.06, 0.2, 0.19, 0.5, 0.03), block(0, y - 0.15, 0, 0.34, 0.12, 0.2, 0.02), plate(P([-0.09, 1.16], [0.09, 1.16], [0.05, 0.62], [0, 0.5], [-0.05, 0.62]), 0.07, 0.1, 0.015), along([[0.18, 0.082], [0.34, 0.082], [0.36, 0.072], [0.36, 0]], 0.08, y),
        // the box: four sides, open at the top
        ...[-1, 1].map((s) => block(bx + s * 0.155, 1.4, bz, 0.025, 0.5, 0.27, 0.008)), block(bx, 1.4, bz + 0.13, 0.31, 0.5, 0.025, 0.008), block(bx, 1.4, bz - 0.13, 0.31, 0.5, 0.025, 0.008), block(bx, 1.16, bz, 0.31, 0.025, 0.26, 0.006)],
      steel: [along([[0.34, 0.06], [0.56, 0.06], [0.56, 0.078], [0.66, 0.08], [0.675, 0.068], [0.675, 0.044], [0.5, 0.04], [0.5, 0]], 0.08, y), block(bx, 1.66, bz + 0.145, 0.2, 0.03, 0.02, 0.006), ...[-1, 1].map((s) => rod([bx + s * 0.12, 1.2, bz + 0.15], [bx + s * 0.12, 1.6, bz + 0.15], 0.01, 8)), rod([0.0, y, -0.3], [-0.05, y + 0.02, -0.46], 0.014, 8), rod([0.13, y, -0.3], [0.17, y + 0.02, -0.46], 0.014, 8)],
      yellow: [block(bx, 1.4, bz + 0.146, 0.2, 0.05, 0.006, 0.002), along([[0.24, 0.083], [0.24, 0.087], [0.29, 0.087], [0.29, 0.083]], 0.08, y)], rubber: [rod([-0.05, y - 0.05, -0.46], [-0.05, y + 0.08, -0.46], 0.02), rod([0.17, y - 0.05, -0.46], [0.17, y + 0.08, -0.46], 0.02)],
      brass: [block(bx, 1.62, bz, 0.26, 0.04, 0.2, 0.01)],
    }));
    stack.add(gun);
  }

  /** The instructions: as big as a map, and just as easy to fold. */
  private buildPaper(): T.Mesh {
    const c = document.createElement('canvas'); c.width = 512; c.height = 400; const g = c.getContext('2d')!; g.fillStyle = '#e9e4d2'; g.fillRect(0, 0, 512, 400); g.strokeStyle = g.fillStyle = '#2a2c2c'; g.lineWidth = 5; g.font = '700 34px "Barlow Semi Condensed", sans-serif'; g.textAlign = 'center'; g.fillText('HOW TO FOLD IT', 256, 44);
    for (let i = 0; i < 6; i++) { const x = 24 + (i % 3) * 160, y = 66 + Math.floor(i / 3) * 164; g.strokeRect(x, y, 144, 148); g.beginPath(); for (let j = 0; j < 7; j++) g.lineTo(x + 20 + j * (17 - i * 2), y + 74 + (j % 2 ? 1 : -1) * (6 + i * 8)); g.stroke(); g.fillText(i === 5 ? '?!' : String(i + 1), x + 122, y + 36); }
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
    const p = new T.PlaneGeometry(0.98, 0.76, 6, 1), at = p.attributes.position; for (let i = 0; i < at.count; i++) at.setZ(i, (i % 7) % 2 ? 0.035 : -0.035);
    const flat = p.toNonIndexed(); flat.computeVertexNormals(); const m = new T.Mesh(flat, new T.MeshStandardMaterial({ map, roughness: 0.95, side: T.DoubleSide })); m.castShadow = m.receiveShadow = true; return m;
  }

  private buildRoom(): void {
    const { scene } = this, b = new Batch(), W = 5.4;
    const floor = new T.Shape([[-W, -9], [W, -9], [W, 2.4], [-W, 2.4]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(0, 0, HOLE + 0.03, 0, Math.PI * 2, true); floor.holes.push(hole);
    b.add({ hex: 0x545d60, tile: 'floor', rough: 0.6, metal: 0.3, scale: 1 }, bare(new T.ShapeGeometry(floor, 40).rotateX(-Math.PI / 2)));
    b.add({ hex: 0xc2951a, tile: 'hazard', rough: 0.7, scale: 0.4 }, drum([[HOLE + 0.08, 0.004], [HOLE + 0.24, 0.004]].map(([r, y]) => [r, y] as [number, number]).reverse(), 64));
    b.add({ hex: 0x606b70, tile: 'wall', rough: 0.72, metal: 0.15, scale: 1.1 }, block(0, 4.6, BACK - 0.1, 2 * W, 10.6, 0.2, 0.02));
    b.add({ hex: 0x2f373b, rough: 0.55, metal: 0.45 }, block(0, 0.12, BACK + 0.04, 2 * W, 0.24, 0.12, 0.02), ...[-2.62, 2.62].map((x) => block(x, 4.6, BACK + 0.07, 0.22, 10.6, 0.18, 0.03)), block(0, 3.72, BACK + 0.05, 2 * W, 0.12, 0.14, 0.02), block(0, 2.52, BACK + 0.05, 2 * W, 0.08, 0.1, 0.02));
    b.add({ hex: 0x59646a, rough: 0.4, metal: 0.7 }, ...[0, 1, 2].map((i) => rod([-W, 3.98 + i * 0.14, BACK + 0.12], [W, 3.98 + i * 0.14, BACK + 0.12], 0.038 + 0.01 * (i % 2))));
    b.add({ hex: 0xffe9c4, glow: 3.6 }, ...[-2.36, 2.36].map((x) => block(x, 1.6, BACK + 0.05, 0.07, 1.3, 0.04, 0.008)));
    // What the belt comes out of: a chute from the magazine upstairs.
    const x = BELT.x, z = BELT.z - 0.05, side = (dx: number, dz: number, w: number, d: number) => block(x + dx, TOP + 1.6, z + dz, w, 3.2, d, 0.02), W2 = 0.36;
    const chute = new Batch(); chute.add({ hex: 0x59646a, rough: 0.55, metal: 0.4 }, side(0, 0.33, 2 * W2, 0.06), side(0, -0.33, 2 * W2, 0.06), side(-W2 + 0.03, 0, 0.06, 0.64), side(W2 - 0.03, 0, 0.06, 0.64)); chute.add({ hex: 0x2f373b, rough: 0.55, metal: 0.45 }, ...[0.32, 1.25, 2.2].map((y) => block(x, TOP + y, z, 2 * W2 + 0.07, 0.07, 0.75, 0.01)));
    chute.add({ hex: 0xc2951a, tile: 'hazard', rough: 0.7, scale: 0.4 }, block(x, TOP + 0.06, z + 0.365, 2 * W2 + 0.04, 0.14, 0.02, 0.004)); b.add({ hex: 0x050607, rough: 1 }, block(x, TOP + 1.2, z, 0.6, 0.04, 0.56, 0.001));
    const tube = new T.Mesh(chute.build(), coating(false)); tube.receiveShadow = true; scene.add(tube);
    b.add({ hex: 0x252b2f, rough: 0.6, metal: 0.4 }, block(0, TOP + 0.9, -1, 2 * W, 0.34, 0.4, 0.03), ...[-1.3, 1.3].map((s) => rod([s, TOP + 0.8, -1], [x + Math.sign(s) * 0.33, TOP + 0.5, z], 0.03)));
    // Boxes of what goes in, for the next one.
    const crate = (cx: number, cy: number, cz: number, turn: number) => { const put = (q: T.BufferGeometry) => q.rotateY(turn).translate(cx, cy, cz); b.add({ hex: 0x596040, rough: 0.75, metal: 0.15, worn: 0.8 }, put(block(0, 0.15, 0, 0.62, 0.3, 0.4, 0.02))); b.add({ hex: 0x3d432c, rough: 0.7, metal: 0.2 }, put(block(0, 0.275, 0, 0.645, 0.05, 0.425, 0.012)), put(block(0, 0.02, 0, 0.645, 0.04, 0.425, 0.01))); b.add({ hex: 0xd6b02a, rough: 0.7 }, put(block(0.16, 0.13, 0.203, 0.16, 0.08, 0.004, 0.001)), put(block(-0.16, 0.13, 0.203, 0.1, 0.08, 0.004, 0.001))); };
    crate(-1.72, 0, -1.6, 0.08); crate(-1.68, 0.305, -1.62, -0.12); crate(-1.05, 0, -1.68, -0.05); crate(-1.75, 0.61, -1.6, 0.05);
    // They have done this before.
    for (const s of [-1, 1]) { b.add({ hex: 0x2b5f8f, rough: 0.7, metal: 0, tile: 'cloth', scale: 0.7, worn: 0.1 }, block(s * MAT.x, MAT.up / 2, MAT.z, 1.02, MAT.up, 1.95, 0.045)); b.add({ hex: 0xd9ddd2, rough: 0.8, metal: 0 }, ...[-0.36, 0.36].map((z) => block(s * MAT.x, MAT.up / 2, MAT.z + z * 1.9, 1.03, MAT.up + 0.012, 0.05, 0.02))); }
    const mesh = new T.Mesh(b.build(), coating(false)); mesh.receiveShadow = true; mesh.castShadow = false; scene.add(mesh);
  }
}
