import * as T from 'three/webgpu';
import { Fn, float, mix, normalView, positionGeometry, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { CLIMBS, FLIES, HALF, IN, LIFTED, LIFTS, lockerAt, LOCKERS, OPENS, OUT, REACH, SITS, SWAPS, TUBES, WIDENS, type Blast, type Board, type TrayRun } from '../game/tray';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, rod, Shaft } from './emplacement';
import { ball, bare, chance, Puffs } from './fillings';
import { block, kit, patches, stencil } from './gear';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Bits, type Bit } from './range';
import { cradleShape, footShape, headShape, LAP, rocketShape, sausageShape, tipShape, TOP, TRAY, trayShape, tube } from './rocketsentry';
import { SCALE, Targets, type Plate } from './targets';

const FOV = 27, PITCH = 0.92; // radians the camera looks down
const FRAME = { w: 5.5, low: -3.35, high: 5.55 }; // what has to fit, on a plane that faces the camera
const BOARDS = 3.3, RISES = 0.3; // how far away the cardboard bots are, and how fast they come up
const SPEED = 26; // of a rocket. They are slower than the real ones, or nobody would see them.
const PLINTH = 0.42, HOLE = 0.95;
const UP = -Math.PI / 2; // a tray that stands on end, with its rockets up
const TALL: Record<Board, number> = { trooper: 0.94, berserker: 0.9, devastator: 0.94 };
const SINGED = [0, 0.6, 0.8, 0.92, 1]; // how black one is after each blast
/** Where the empty ones end up. */
const HEAP: [x: number, y: number, z: number, turn: number, roll: number][] = [[-1.75, 0.3, 1.15, 0.5, 0], [1.72, 0.3, 1.2, -0.4, 0], [-2.2, 0.3, 1.95, -0.2, 0], [2.2, 0.3, 2.0, 0.7, 0], [-1.85, 0.86, 1.3, 1.1, 0], [1.8, 0.86, 1.35, 0.3, 0], [-2.1, 0.3, 0.45, 0.2, 0], [2.15, 0.3, 0.5, 0.9, 0]];
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Cutout { rig: T.Group; plate: Plate; kind: Board }

/** The test range behind the hangar, where a Rocket Sentry shoots at cardboard and somebody has to feed it. The lockers are in the wrong place. */
export class RocketYard {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 3, 60);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 3, 60);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private look3 = coating(false);
  private sentry = new T.Group(); private head = new T.Group(); private cradle = new T.Group();
  private shaft = new Shaft(HOLE, this.kit);
  private trays: T.InstancedMesh; private lunchbox: T.Mesh; private tips: T.InstancedMesh; private sausages: T.InstancedMesh;
  private man = new Person(1); private face = new Face(0x4a2f1c);
  private doors: T.InstancedMesh; private rattle = Array.from({ length: LOCKERS.many }, () => 0);
  private milk = new T.Group(); private stool = new T.Group(); private glass = new T.Group();
  private targets = new Targets(this.kit); private spare = new Map<Board, Cutout[]>(); private shown = new Map<number, Cutout>(); private hatches: T.Mesh[] = [];
  private zone: T.Mesh; private warn = uniform(0); 
  private rings: T.Mesh[] = []; private shows = uniform(1);
  private lamp = uniform(0);
  private jet: T.Mesh; private roar = uniform(0); private clock = uniform(0);
  private flames: T.Mesh[] = [];
  private back = new T.PointLight(0xffa04a, 0, 8, 1.3); private boom = new T.PointLight(0xffb060, 0, 7, 1.4);
  private rockets: Bits; private thrown: Bits; private sparks: Bits; private scraps: Bits; private drops: Bits; private smoke = new Puffs(110);
  private booms: { at: number; x: number; y: number; z: number; big: number; lunch: boolean }[] = [];
  private counts: T.Mesh[] = [];
  private run: TrayRun | null = null; private last = 0; private fired = 0; private outs: { at: number; aim: number; lunch: boolean }[] = []; private outAt = -9;
  private lost: { at: number; from: T.Vector3; to: T.Vector3; lunch: boolean } | null = null;
  private stride = 0; private jolt = 0; private yaw = 0; private banged = -9; private milked = false; private puffed = 0; private kick = 0;
  private ready = false;
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];
  private o = new T.Object3D();

  constructor() {
    const { scene, look3, head, cradle, sentry } = this;
    scene.background = new T.Color(0x07090a); scene.fog = new T.Fog(0x0b0f11, 22, 44);
    scene.environment = reflections(); scene.environmentIntensity = 0.7;
    scene.add(new T.HemisphereLight(0xbccbd2, 0x3c3226, 0.8));
    const sun = new T.DirectionalLight(0xffecd2, 3.3);
    sun.position.set(-4.5, 11, 5); sun.target.position.set(0, 0, -0.6);
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -4.6, right: 4.6, top: 6.4, bottom: -5.6, near: 2, far: 24 });
    const rim = new T.DirectionalLight(0x8fc4e8, 1.0); rim.position.set(4, 6, -7);
    scene.add(sun, sun.target, rim, this.back, this.boom);
    this.buildRoom(); scene.add(this.shaft.group);

    const solid = (g: T.BufferGeometry, to: T.Object3D, m: T.Material = look3) => { const q = new T.Mesh(g, m); q.castShadow = q.receiveShadow = true; to.add(q); return q; };
    const many = (g: T.BufferGeometry, n: number, shadow = true) => { const q = new T.InstancedMesh(g, look3, n); q.castShadow = shadow; q.receiveShadow = true; q.frustumCulled = false; scene.add(q); return q; };
    solid(footShape(), sentry); solid(headShape(), head); cradle.position.set(0, TOP.y, TOP.z); solid(cradleShape(), cradle); head.add(cradle); sentry.add(head); scene.add(sentry);
    const eye = new T.MeshBasicNodeMaterial(); eye.colorNode = mix(vec3(0.1, 0.02, 0.01), vec3(7, 0.7, 0.25), this.lamp);
    const bulb = new T.Mesh(ball(0.045, 0.2, 0.36, -0.1), eye); cradle.add(bulb);
    this.trays = many(trayShape(), 4 + HEAP.length + 2); this.tips = many(tipShape(), TUBES * 7, false); this.sausages = many(sausageShape(), TUBES * 2);
    this.lunchbox = solid(trayShape(true), scene);

    this.man.head.add(this.face.group); this.man.body.rotation.order = 'YXZ'; this.man.wear({}); scene.add(this.man.body);

    // The doors, all in one: each knows where its hinge is.
    const d = new Batch(), W = LOCKERS.wide - 0.05;
    d.add({ hex: 0x55707c, rough: 0.5, metal: 0.35, worn: 0.9 }, block(W / 2, 1.02, 0, W, 1.86, 0.035, 0.01)).add({ hex: 0x48616c, rough: 0.5, metal: 0.35, worn: 0.8 }, block(W / 2, 0.66, 0.02, W - 0.14, 0.9, 0.012, 0.005))
      .add({ hex: 0x12181a, rough: 0.9, worn: 0 }, ...[0, 1, 2, 3].map((i) => block(W / 2, 1.5 + i * 0.07, 0.02, W - 0.28, 0.025, 0.006, 0.001))).add({ hex: 0xa9afb0, rough: 0.3, metal: 0.9 }, block(W - 0.08, 1.12, 0.035, 0.035, 0.16, 0.04, 0.008)).add({ hex: 0xd8dccf, rough: 0.7, worn: 0 }, block(W / 2, 1.33, 0.02, 0.2, 0.09, 0.006, 0.001));
    this.doors = many(d.build(), LOCKERS.many);

    // Milk, on a stool, in the one place where it should not be.
    const seat = new Batch().add({ hex: 0x8a5a2c, rough: 0.7, metal: 0 }, drum([[0, 0.46], [0.19, 0.46], [0.2, 0.48], [0.19, 0.51], [0, 0.51]], 24)).add({ hex: 0x3a3e42, rough: 0.5, metal: 0.5 }, ...[0, 1, 2].map((i) => { const a = (i / 3) * 6.283 + 0.5; return rod([Math.cos(a) * 0.12, 0.47, Math.sin(a) * 0.12], [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], 0.018, 8); }));
    solid(seat.build(), this.stool);
    solid(new Batch().add({ hex: 0xf7f4ea, rough: 0.2, glow: 0.05, worn: 0 }, drum([[0, 0], [0.056, 0], [0.072, 0.2], [0, 0.2]], 20)).add({ hex: 0xbfd6dc, rough: 0.08, metal: 0.1, worn: 0 }, drum([[0.06, 0], [0.076, 0.2], [0.082, 0.26], [0.079, 0.26], [0.073, 0.2]], 20)).build(), this.glass);
    this.milk.add(this.stool, this.glass); scene.add(this.milk);

    for (const [kind, n] of [['trooper', 4], ['devastator', 3], ['berserker', 3]] as const) this.spare.set(kind, Array.from({ length: n }, () => {
      const rig = new T.Group(), plate = this.targets.make(kind); plate.group.scale.setScalar((SCALE / 1.4) * TALL[kind]); plate.group.position.y = 0.12; rig.add(plate.group); rig.visible = false; scene.add(rig); return { rig, plate, kind };
    }));
    const glow = new T.MeshBasicNodeMaterial(), e = uv().sub(0.5).abs().mul(vec2(1.2, 0.34)), q = vec2(0.6, 0.17).sub(e);
    glow.colorNode = mix(vec3(0.16, 0.012, 0.006), vec3(1.5, 0.09, 0.03), smoothstep(0.035, 0.02, q.x.min(q.y)));
    this.hatches = Array.from({ length: 4 }, () => { const m = new T.Mesh(new T.PlaneGeometry(1.2, 0.34).rotateX(-Math.PI / 2), glow); m.position.y = 0.012; m.visible = false; scene.add(m); return m; });

    // What the blast will reach, painted on the floor in light: the same shape that counts.
    const zone = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), far = positionGeometry.z.negate(), half = far.mul(WIDENS).add(HALF), inside = half.sub(positionGeometry.x.abs()), line = smoothstep(0.05, 0.03, inside).add(smoothstep(0.05, 0.03, float(REACH).sub(far))).clamp(0, 1), bars = smoothstep(0.47, 0.53, positionGeometry.x.abs().add(far).add(this.clock.mul(this.warn).mul(1.6)).mul(2.6).fract().sub(0.5).abs().mul(2));
    zone.colorNode = mix(vec3(0.95, 0.62, 0.06), vec3(3.4, 0.22, 0.06), this.warn);
    zone.opacityNode = line.mul(0.55).add(bars.mul(mix(float(0.1), float(0.42), this.warn))).add(this.warn.mul(0.14)).clamp(0, 0.9);
    const z0 = -0.72, wide = (at: number) => HALF - at * WIDENS, shape = new T.BufferGeometry();
    shape.setAttribute('position', new T.Float32BufferAttribute([-wide(z0), 0, z0, wide(z0), 0, z0, wide(-REACH), 0, -REACH, -wide(z0), 0, z0, wide(-REACH), 0, -REACH, -wide(-REACH), 0, -REACH], 3));
    this.zone = new T.Mesh(shape, zone); this.zone.position.y = 0.02; this.zone.renderOrder = 1; scene.add(this.zone);
    // Where to go next.
    const ring = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), r = positionGeometry.xz.length(), a = positionGeometry.x.atan(positionGeometry.z);
    ring.colorNode = vec3(2.6, 2.1, 0.5); ring.opacityNode = smoothstep(0.035, 0.02, r.sub(0.45).abs()).mul(smoothstep(0.38, 0.34, a.mul(8 / 6.2832).add(this.clock.mul(0.8)).fract().sub(0.5).abs())).add(smoothstep(0.44, 0.1, r).mul(0.22)).mul(this.shows);
    this.rings = [0, 1].map(() => { const m = new T.Mesh(new T.CircleGeometry(0.5, 32).rotateX(-Math.PI / 2), ring); m.position.y = 0.03; m.renderOrder = 2; scene.add(m); return m; });

    // Fire. The long one behind it is what this is all about.
    const jet = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide }), along = uv().y.oneMinus(), around = uv().x;
    const tongues = patches(vec2(around.mul(1.6), along.mul(0.5).sub(this.clock.mul(2.3)))).mul(0.65).add(patches(vec2(around.mul(3.1), along.mul(1.1).sub(this.clock.mul(3.4)))).mul(0.5));
    jet.colorNode = mix(vec3(5.2, 3.6, 1.7), vec3(2.6, 0.62, 0.1), smoothstep(0.02, 0.55, along)).mul(tongues).mul(normalView.z.abs().pow(1.4)).mul(smoothstep(1, 0.35, along)).mul(this.roar);
    this.jet = new T.Mesh(new T.CylinderGeometry(0.24, 0.98, 3.5, 28, 1, true).translate(0, -1.75, 0).rotateX(Math.PI / 2 + 0.16), jet); this.jet.position.set(0, TOP.y, -0.3); this.jet.renderOrder = 9; this.jet.frustumCulled = false; head.add(this.jet);
    const burn = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    burn.colorNode = Fn(() => { const p = uv().sub(0.5).mul(2), d = p.length(), w = p.y.atan(p.x), rays = w.mul(5).sin().mul(0.5).add(0.5).pow(3).mul(0.5).add(w.mul(3).add(1).sin().mul(0.18)).add(0.42); return vec3(3.6, 1.6, 0.42).mul(smoothstep(rays, 0, d.mul(1.5)).pow(1.5)).add(vec3(4.4, 3.8, 2.8).mul(smoothstep(0.3, 0.01, d))); })();
    this.flames = Array.from({ length: 5 }, () => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), burn); m.visible = false; m.renderOrder = 9; scene.add(m); return m; });
    const hot = new T.MeshBasicMaterial({ color: new T.Color(5, 2.5, 0.6), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), way = V(), X = V(1), Z = V(0, 0, 1);
    const point = (q: T.Object3D, b: Bit, axis: T.Vector3) => { way.set(b.vx, b.vy, b.vz); const v = way.length(); if (v > 0.01) q.quaternion.setFromUnitVectors(axis, way.divideScalar(v)); return v; };
    const spin = (q: T.Object3D, b: Bit) => { q.rotation.set(b.spin * b.age, b.x * 3 + b.spin, b.spin * b.age * 0.7); q.scale.setScalar(b.size * Math.min(1, (b.life - b.age) * 3)); };
    this.rockets = new Bits(rocketShape(), look3, 12, (q, b) => { point(q, b, Z); }); this.thrown = new Bits(sausageShape(), look3, 60, (q, b) => { spin(q, b); });
    this.sparks = new Bits(new T.BoxGeometry(1, 0.03, 0.03), hot, 110, (q, b) => { const v = point(q, b, X), k = 1 - b.age / b.life; q.scale.set(b.size * (0.06 + v * 0.04) * k, k, k); });
    this.scraps = new Bits(new Batch().add({ hex: 0xb58a55, rough: 0.9, metal: 0, worn: 0 }, block(0, 0, 0, 0.16, 0.09, 0.02, 0.003)).build(), look3, 90, (q, b) => { spin(q, b); });
    this.drops = new Bits(new Batch().add({ hex: 0xf7f4ea, rough: 0.2, glow: 0.05, worn: 0 }, ball(0.03, 0, 0, 0, 1, 1, 1, 8)).build(), look3, 50, (q, b) => { q.scale.setScalar(b.size * Math.min(1, (b.life - b.age) * 3)); });
    for (const b of [this.rockets, this.thrown, this.sparks, this.scraps, this.drops]) { b.mesh.castShadow = b === this.scraps || b === this.thrown; scene.add(b.mesh); }
    scene.add(this.smoke.mesh);
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const).map(([c, a, share, slide]) => {
      const far = Math.max((FRAME.high - FRAME.low) / 2 / (half * share), FRAME.w / 2 / (half * a)), seen = 2 * half * far;
      c.aspect = a; c.updateProjectionMatrix();
      return { c, y: (FRAME.high + FRAME.low) / 2 - slide * seen, far };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void {
    const up = V(0, Math.cos(PITCH), -Math.sin(PITCH)), out = V(0, Math.sin(PITCH), Math.cos(PITCH)), to = V();
    for (const { c, y, far } of this.aims) { to.copy(up).multiplyScalar(y + dy); to.x = dx; c.position.copy(to).addScaledVector(out, far); c.lookAt(to); c.updateMatrixWorld(); }
  }
  /** The spot on the floor under a finger. */
  floor(px: number, py: number): { x: number; z: number } { const c = this.camera, v = V((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 0.5).unproject(c).sub(c.position), k = -c.position.y / v.y; return { x: c.position.x + v.x * k, z: c.position.z + v.z * k }; }
  toPage(x: number, z: number, up = 0): Point { const v = V(x, up, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: TrayRun, dt: number, still: boolean): void {
    if (!this.ready) this.letter();
    const t = run.time;
    if (run !== this.run) {
      this.run = run; this.last = t; this.fired = run.fired; this.outs = []; this.outAt = run.outAt; this.lost = null; this.stride = 0; this.jolt = 0; this.yaw = run.man.face; this.banged = -9; this.milked = run.milkAt < t; this.puffed = 0; this.kick = 0; this.booms = []; this.rattle.fill(0);
      for (const s of this.shown.values()) { s.rig.visible = false; this.spare.get(s.kind)!.push(s); }
      this.shown.clear(); for (const b of [this.rockets, this.thrown, this.sparks, this.scraps, this.drops]) b.clear(); this.smoke.clear(); this.roar.value = 0;
      for (const f of this.flames) f.visible = false;
    }
    const step = Math.min(0.5, Math.max(0, t - this.last)); this.last = t; this.clock.value = still ? 0 : t % 400;
    const sunk = this.shaft.update(run.leaving, this.camera), { aim } = run;
    this.sentry.position.y = -sunk; this.sentry.visible = sunk < 9; this.head.rotation.y = aim;
    this.kick *= Math.exp(-step * 14);
    const ready = run.phase === 'warn' || run.phase === 'fire' ? 0.1 : -0.08; this.cradle.rotation.x += (ready - this.cradle.rotation.x) * (1 - Math.exp(-step * 9)); this.cradle.position.z = TOP.z - 0.07 * this.kick;
    const hot = run.phase === 'warn' || run.phase === 'fire' || (run.targets.length > run.total && run.leaving < -1.4), stays = run.open || (!run.late && run.leaving < -1.4); this.lamp.value = hot ? (still || Math.sin(t * 24) > -0.3 ? 1 : 0.1) : 0;
    this.warn.value += (+hot - this.warn.value) * (1 - Math.exp(-step * 18)); this.zone.rotation.y = aim; this.zone.visible = stays && t >= OPENS;
    this.scene.updateMatrixWorld();
    this.shoot(run, t, step, still);
    this.poseBoards(run, t, still);
    this.poseMan(run, t, step, still);
    this.poseTrays(run, t, sunk);
    this.poseDoors(run, t, still);
    this.poseMilk(run, t, still);

    // The next place to go: both lifts, or the sentry when there is room in its lap.
    const go = run.open && !run.hit, holds = run.holds, want: [number, number, boolean][] = holds ? [[run.spot.x, run.spot.z, !run.lap], [0, 0, false]] : LIFTS.map((l, i) => [l.x - Math.sign(l.x) * 0.62, l.z, run.needs > 0 && run.ready(i)]);
    want.forEach(([x, z, on], i) => { const r = this.rings[i]; r.visible = go && on; r.position.x = x; r.position.z = z; }); this.shows.value = still ? 0.9 : 0.75 + 0.25 * Math.sin(t * 6);

    this.rockets.update(step, 0); this.thrown.update(step, 9, 0.04); this.sparks.update(step, 9); this.scraps.update(step, 9, 0.02); this.drops.update(step, 9, 0.02); this.smoke.update(step, this.camera.quaternion);
    this.jolt *= Math.exp(-step * 8);
    const shake = still ? 0 : this.jolt * 0.045 + 0.06 * this.shaft.shakes;
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private matrix(mesh: T.InstancedMesh, i: number): void { this.o.updateMatrix(); mesh.setMatrixAt(i, this.o.matrix); }
  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, grey: number, thick: number): void { this.smoke.add(x, y, z, vx, vy, size, life, [grey, grey * 0.97, grey * 0.92, thick], vz); }

  /** Everything that leaves it: out of the front, and out of the back. */
  private shoot(run: TrayRun, t: number, dt: number, still: boolean): void {
    const { aim } = run, s = Math.sin(aim), c = Math.cos(aim), target = run.targets.at(-1);
    for (; this.fired < run.fired; this.fired += 2) {
      const n = this.fired, food = run.upLunch && !run.encore, to = target ? V(Math.sin(target.angle) * BOARDS, 1.0, Math.cos(target.angle) * BOARDS) : V(s * BOARDS, 1, c * BOARDS); let late = 0;
      for (const i of [n % TUBES, (n + 1) % TUBES]) {
        const [x, y] = tube(i), from = this.cradle.localToWorld(V(x, y, TRAY.long / 2 + 0.1)), at = to.clone().add(V((chance(n + i) - 0.5) * 0.5, (chance(n * 3 + i) - 0.5) * 0.7, 0)), way = at.sub(from), far = way.length(); way.divideScalar(far); late = far / SPEED;
        const v = { x: from.x, y: from.y, z: from.z, vx: way.x * SPEED, vy: way.y * SPEED, vz: way.z * SPEED, life: late };
        if (food) this.thrown.add({ ...v, size: 1.5, spin: 14 }); else this.rockets.add(v);
        for (const k of [0.1, 0.35, 0.6, 0.85]) this.puff(from.x + way.x * far * k, from.y + way.y * far * k, from.z + way.z * far * k, way.x * 0.6, 0.25, way.z * 0.6, 0.34, 0.7 + 0.3 * k, 0.5, 0.34);
      }
      this.booms.push({ at: t + late, x: to.x + (chance(n) - 0.5) * 0.5, y: to.y + (chance(n + 9) - 0.5) * 0.6, z: to.z + 0.1, big: 0.55, lunch: food });
      const f = this.flames[(n / 2) % 2], nose = this.cradle.localToWorld(V(0, 0, 0.45)); f.visible = true; f.position.copy(nose); f.quaternion.copy(this.camera.quaternion); f.rotateZ(chance(n) * 6.3); f.scale.setScalar(0.8 + 0.4 * chance(n + 7)); f.userData.until = t + 0.07;
      // Out of the back: fire as far as the lockers, and then a lot of smoke.
      this.roar.value = 1; this.kick = 1; this.jolt = Math.min(1.5, this.jolt + 0.5);
      this.back.position.set(-s * 1.5, 1.0, -c * 1.5); this.back.intensity = still ? 10 : 34;
      for (let k = 0; k < 7; k++) { const r = (m: number) => chance(n * 1.9 + k * 7.7 + m), side = (r(1) - 0.5) * 2, v = 5 + r(2) * 5, off = (r(3) - 0.5) * 0.4; this.puff(-s * 0.7 + c * off, 0.5 + r(4) * 0.9, -c * 0.7 - s * off, -s * v + c * side * 2, 0.4 + r(5) * 0.9, -c * v - s * side * 2, 0.7 + r(6) * 0.6, 0.8 + r(7) * 0.9, 0.42 + 0.14 * r(8), 0.42); }
      for (let k = 0; k < 5; k++) { const r = (m: number) => chance(n * 2.3 + k * 5.1 + m), side = (r(1) - 0.5) * 3, v = 6 + r(2) * 6; this.sparks.add({ x: -s * 0.5, y: 1.3, z: -c * 0.5, vx: -s * v + c * side, vy: -1 + r(3) * 3, vz: -c * v - s * side, life: 0.3 + r(4) * 0.35, size: 1 }); }
      const hit = (-s * (LOCKERS.z / -c)) / LOCKERS.wide + (LOCKERS.many - 1) / 2; this.rattle.forEach((_, i) => { if (Math.abs(i - hit) < 2.3) this.rattle[i] = 1; });
    }
    this.booms = this.booms.filter((b, i) => {
      if (b.at > t) return true;
      if (b.lunch) { for (let k = 0; k < 2; k++) this.thrown.add({ x: b.x, y: b.y, z: b.z, vx: (chance(t + k) - 0.5) * 3, vy: 1.5 + chance(t * 2 + k) * 2, vz: 0.5 + chance(t * 3 + k) * 1.5, life: 3.2, size: 1.3, spin: 5 + 6 * chance(k + t) }); return false; }
      this.blow(b.x, b.y, b.z, b.big, t, i); return false;
    });
    this.roar.value *= Math.exp(-dt * 7.5); this.jet.visible = this.roar.value > 0.02 && this.sentry.visible;
    this.back.intensity = this.back.intensity * Math.exp(-dt * 9) * +(this.back.intensity > 0.01); this.boom.intensity = this.boom.intensity * Math.exp(-dt * 12) * +(this.boom.intensity > 0.01);
    for (const f of this.flames) if (t > (f.userData.until ?? 0)) f.visible = false;
  }
  private blow(x: number, y: number, z: number, big: number, t: number, n: number): void {
    const f = this.flames[2 + (Math.floor(t * 60) + n) % 3], r = (m: number) => chance(t * 13.7 + n * 3.1 + m); f.visible = true; f.position.set(x, y, z + 0.15); f.quaternion.copy(this.camera.quaternion); f.rotateZ(r(1) * 6.3); f.scale.setScalar(1.5 + 1.9 * big); f.userData.until = t + 0.08 + 0.05 * big;
    this.boom.position.set(x, y + 0.4, z + 0.6); this.boom.intensity = 24 * big; this.jolt = Math.min(1.6, this.jolt + 0.5 * big);
    for (let k = 0; k < 7 + 8 * big; k++) this.sparks.add({ x, y, z, vx: (r(k) - 0.5) * 9, vy: 1 + r(k + 30) * 5, vz: (r(k + 60) - 0.5) * 7, life: 0.25 + r(k + 90) * 0.3, size: 1 });
    for (let k = 0; k < 3 + 5 * big; k++) this.puff(x + (r(k + 2) - 0.5) * 0.5, y + (r(k + 3) - 0.5) * 0.5, z, (r(k + 4) - 0.5) * 2.4, 0.6 + r(k + 5), (r(k + 6) - 0.5) * 1.6, 0.55 + 0.6 * big, 0.7 + 0.5 * r(k + 7), 0.16 + 0.1 * r(k + 8), 0.5);
  }

  private poseBoards(run: TrayRun, t: number, still: boolean): void {
    for (const h of this.hatches) h.visible = false;
    let lamp = 0;
    for (const c of run.targets) {
      const since = c.downAt === null ? -1 : t - c.downAt; let s = this.shown.get(c.id);
      if (since > 1.6) { if (s) { s.rig.visible = false; this.spare.get(c.kind)!.push(s); this.shown.delete(c.id); } continue; }
      const x = Math.sin(c.angle) * BOARDS, z = Math.cos(c.angle) * BOARDS, rise = smooth(0, RISES, t - c.upAt);
      if (!s) { s = this.spare.get(c.kind)!.pop(); if (!s) continue; this.shown.set(c.id, s); s.plate.holes.visible = false; }
      const { rig } = s, wob = still ? 0 : 0.14 * Math.exp(-(t - c.upAt - RISES) * 5) * Math.sin((t - c.upAt) * 26) * +(t > c.upAt + RISES);
      rig.visible = true; rig.position.set(x, -2.3 * (1 - rise), z); rig.rotation.set(wob, c.angle * 0.35, 0);
      if (since >= 0 && !s.plate.holes.visible) { // it is hit for good now
        s.plate.holes.visible = true;
        if (!c.lunch) { this.blow(x, 1.0, z, 1.2, t, c.id); for (let k = 0; k < 22; k++) { const r = (m: number) => chance(c.id * 31 + k * 3.3 + m); this.scraps.add({ x: x + (r(1) - 0.5) * 0.8, y: 0.3 + r(2) * 1.5, z, vx: (r(3) - 0.5) * 6, vy: 1.5 + r(4) * 4, vz: -0.5 + r(5) * 4, life: 2.2 + r(6) * 1.5, size: 0.6 + r(7) * 1.1, spin: 6 + 12 * r(8) }); } }
      }
      if (since >= 0 && !c.lunch) { const k = since; rig.position.set(x + Math.sin(c.angle) * 4 * k, Math.max(0.05, 5.2 * k - 7 * k * k), z + 6.5 * k); rig.rotation.set(5.5 * k, c.angle, (chance(c.id) - 0.5) * 9 * k); rig.visible = k < 0.95; }
      else if (since >= 0) { const fall = Math.min(1, Math.max(0, since - 0.35) ** 2 / 0.16), hop = 0.1 * Math.abs(Math.sin((since - 0.75) * 13)) * Math.exp(-Math.max(0, since - 0.75) * 9) * +(since > 0.75); rig.rotation.x = (Math.PI / 2 - 0.06) * fall - hop + (still ? 0 : 0.05 * Math.sin(since * 40) * Math.exp(-since * 8)); rig.position.y = 0.08 * fall; } // lunch: it thinks about it, and then falls on its face
      if (t - c.upAt < RISES + 0.25) { const h = this.hatches[lamp++ % this.hatches.length]; h.visible = true; h.position.set(x, 0.012, z); h.rotation.y = rig.rotation.y; h.scale.set(1, 1, 1 - smooth(RISES, RISES + 0.25, t - c.upAt) * 0.95); }
    }
  }

  private poseMan(run: TrayRun, t: number, dt: number, still: boolean): void {
    const { man, face } = this, { body } = man, m = run.man, n = run.blasts.length + +!!run.encore, b = run.hit ?? (run.encore as Blast | null), black = b && t < b.at + 0.05 ? n - 1 : n;
    man.dirty(SINGED[Math.min(black, SINGED.length - 1)]);
    body.visible = true; body.rotation.set(0, 0, 0);
    if (b) {
      const age = t - b.at, x = lockerAt(b.locker);
      if (!this.lost && b.tray && age < FLIES) this.lost = { at: b.at, from: V(b.from.x, 1.1, b.from.z), to: V(b.from.x + (b.from.x < 0 ? 0.9 : -0.9), 0.27, -3.3), lunch: b.lunch };
      if (age < FLIES) { // through the air, feet last
        const k = age / FLIES, turn = smooth(0, 0.35, k); man.sprawl(t * 7); man.head.rotation.x = 0.3;
        body.position.set(b.from.x + (x - b.from.x) * k, 0.15 + 2.4 * k * (1 - k) + 0.25 * k, b.from.z + (LOCKERS.z - 0.1 - b.from.z) * k); body.rotation.set(1.25 * turn, Math.PI + run.aim * 0.6 * (1 - k), 0.5 * Math.sin(k * 3) * (b.locker % 2 ? 1 : -1));
        face.set(1, 1); if (Math.floor(t * 40) !== this.puffed) { this.puffed = Math.floor(t * 40); this.puff(body.position.x, body.position.y + 0.7, body.position.z + 0.4, 0, 0.5, 0, 0.5, 0.8, 0.22, 0.45); }
        return;
      }
      if (this.banged !== b.at) { this.banged = b.at; this.jolt = 1.5; this.rattle.forEach((_, i) => { this.rattle[i] = Math.max(this.rattle[i], 1.6 - 0.35 * Math.abs(i - b.locker)); }); for (let k = 0; k < 9; k++) this.puff(x + (chance(k) - 0.5) * 0.7, 0.3 + chance(k + 9) * 1.6, LOCKERS.z + 0.15, (chance(k + 20) - 0.5) * 2, 0.5, 1 + chance(k + 40), 0.5, 0.9, 0.42, 0.5); }
      if (run.encore) { // the last time: the door is off, and there they sit
        man.pratfall(still ? 0 : t); body.position.set(x, 0.1, LOCKERS.z - 0.12); body.rotation.set(0, Math.PI, 0); const up = smooth(1.1, 1.5, age); face.set(up > 0.5 ? 0.35 : 0.1, up > 0.5 ? -0.5 : 0.8, age < 1 ? 1 : 0); this.reek(t, still, 9); return;
      }
      if (age < SITS) { body.visible = false; return; }
      if (age < CLIMBS) { // out again, blacker than before
        const k = smooth(SITS, CLIMBS, age); this.stride += dt * 7; man.sway(this.stride, 0.8, t); body.position.set(x, 0, LOCKERS.z - 0.25 + (OUT - LOCKERS.z + 0.25) * k); body.rotation.set(0, Math.PI, 0); this.yaw = 0;
        face.set(0.4, 0.9, Math.sin(t * 13) > 0.4 ? 1 : 0); this.reek(t, still, 16); return;
      }
    }
    body.position.set(m.x, 0, m.z);
    const v = Math.hypot(m.vx, m.vz), loading = run.loadingAt !== null ? t - run.loadingAt : -1; this.yaw += near(m.face - this.yaw) * (1 - Math.exp(-dt * 16)); body.rotation.y = Math.PI + this.yaw; this.stride += v * dt * 2.9;
    if (run.pleasedAt < Infinity) { // pleased, in the worst place there is
      const last = run.targets.length > run.total, age = t - run.pleasedAt; if (last && age > 1.35) { man.attend(t, 0, 0); man.head.rotation.x = 0.25; face.set(0.45, 1); } else { man.rejoice(still ? 0 : t); face.set(0.8, -0.8); } return;
    }
    if (run.leaving > 0) { man.watch(still ? 0 : t, 0, 0); face.set(0.1, 0.7); return; }
    if (loading >= 0) { // in with it
      man.hold(0, 0, 0.5, 0); const k = smooth(0, IN, loading) * (1 - smooth(IN, IN + 0.16, loading)); man.bow(-0.35 * k, 0); body.updateMatrixWorld(true); this.reach(run, t); face.set(0.3, -0.9); return;
    }
    if (run.holds) { man.hold(this.stride, v > 0.15 ? 0.55 + 0.4 * Math.min(1, v / 3) : 0, 0.15, 0); body.updateMatrixWorld(true); this.reach(run, t); }
    else man.sprint(v > 0.15 ? this.stride || 0.01 : 0);
    const danger = run.fuse < 9 && run.behind(m.x, m.z); face.set(danger ? 0.9 : run.holds ? 0.25 : 0.15, danger ? 1 : -0.3); if (t - (run.blasts.at(-1)?.at ?? -99) < 5) this.reek(t, still, 7);
  }
  /** Both hands on the sides of what they carry. */
  private reach(run: TrayRun, t: number): void { const at = this.inHands(run, t); for (const i of [0, 1]) { const side = i ? 1 : -1, p = V(side * (TRAY.w / 2 + 0.03), -0.1, 0.06).applyAxisAngle(V(0, 1), this.man.body.rotation.y); this.man.touch(i, p.add(at), 0.8); } }
  /** The middle of the tray in their hands, which is on its way into the lap when they load it. */
  private inHands(run: TrayRun, t: number): T.Vector3 {
    const { man } = this, a = this.yaw, bob = run.loadingAt === null ? 0.02 * Math.sin(this.stride * 2) : 0, at = V(Math.sin(a) * 0.44, 1.06 + bob, Math.cos(a) * 0.44).add(V(man.body.position.x, 0, man.body.position.z));
    const pick = smooth(0, 0.16, t - run.heldAt); if (pick < 1) { const l = LIFTS.reduce((p, q) => (Math.hypot(p.x - run.man.x, p.z - run.man.z) < Math.hypot(q.x - run.man.x, q.z - run.man.z) ? p : q)); at.lerp(V(l.x, PLINTH + TRAY.long / 2, l.z), 1 - pick); }
    if (run.loadingAt !== null) { const k = Math.min(1, (t - run.loadingAt) / IN), e = k * k * (3 - 2 * k); at.lerp(V(0, LAP.y + 0.3 * (1 - k) * k * 4 * 0.4, LAP.z), e); }
    return at;
  }
  /** They smoke a little, and would rather not talk about it. */
  private reek(t: number, still: boolean, often: number): void { const n = Math.floor(t * often); if (n === this.puffed || still) return; this.puffed = n; const at = this.man.head.getWorldPosition(V()); this.puff(at.x + (chance(n) - 0.5) * 0.2, at.y + 0.2, at.z, 0, 0.9, 0, 0.3, 1.1, 0.14, 0.45); }

  private poseTrays(run: TrayRun, t: number, sunk: number): void {
    const { o, trays, tips, sausages, lunchbox, head } = this; let n = 0, tip = 0, food = 0, boxed = false; const tray = new T.Matrix4(), one = new T.Matrix4();
    /** One tray, where `o` is, with this many left in it. */
    const put = (left: number, lunch: boolean) => {
      o.scale.setScalar(1); o.updateMatrix(); tray.copy(o.matrix);
      if (lunch) { boxed = true; o.matrix.decompose(lunchbox.position, lunchbox.quaternion, lunchbox.scale); } else trays.setMatrixAt(n++, tray);
      for (let i = TUBES - left; i < TUBES; i++) { const [x, y] = tube(i); one.makeTranslation(x, y, TRAY.long / 2 - 0.005).premultiply(tray); if (lunch) { if (food < TUBES * 2) sausages.setMatrixAt(food++, one); } else if (tip < TUBES * 7) tips.setMatrixAt(tip++, one); }
    };
    const inHead = (x: number, y: number, z: number, rx: number) => { o.position.set(x, y, z); o.rotation.set(rx, 0, 0); o.updateMatrix(); o.matrix.premultiply(head.matrixWorld); o.matrix.decompose(o.position, o.quaternion, o.scale); };
    if (run.outAt !== this.outAt) { this.outAt = run.outAt; this.outs.push({ at: run.outAt, aim: run.aim, lunch: run.upLunch }); }
    // Up, between the plates: the one that fires, or the spare one on its way there.
    const swing = t - run.swapAt, swinging = swing < SWAPS && !!run.lap && run.swapAt >= run.outAt;
    if (swinging) { const k = smooth(0.18, 0.86, swing), back = 0.06 * Math.sin(Math.min(1, Math.max(0, (swing - 0.86) / 0.19)) * Math.PI); inHead(0, LAP.y + (TOP.y - LAP.y) * k, LAP.z + 0.1 * Math.sin(k * Math.PI) + (TOP.z - LAP.z) * k, UP + (this.cradle.rotation.x - UP) * k + back); put(TUBES, run.lap === 'lunch'); }
    else if (run.lap) { const drop = Math.exp(-Math.max(0, t - run.lapAt) * 12) * 0.03; inHead(0, LAP.y + drop, LAP.z, UP); put(TUBES, run.lap === 'lunch'); }
    if (sunk < 9 && !(run.outAt > 0 && (run.phase === 'swap' || run.phase === 'dry' || (run.phase === 'done' && run.outAt > run.doneAt && run.lap)))) { inHead(0, TOP.y, this.cradle.position.z, this.cradle.rotation.x); put(run.rockets, run.upLunch); }
    // On the lifts.
    LIFTS.forEach((l, i) => { const up = smooth(0.12, LIFTED, t - run.taken[i]); o.position.set(l.x, PLINTH - TRAY.long / 2 - 0.03 + (TRAY.long + 0.03) * up, l.z); o.rotation.set(UP, 0, 0); if (up > 0.02) put(TUBES, run.stock[i] === 'lunch'); });
    if (run.holds) { o.position.copy(this.inHands(run, t)); o.rotation.set(UP, 0, 0); o.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(V(0, 1), this.yaw)); put(TUBES, run.holds === 'lunch'); }
    // The empty ones: over the top, and onto the heap.
    this.outs.slice(-HEAP.length).forEach((e, k, all) => {
      const i = (this.outs.length - all.length + k) % HEAP.length, [x, y, z, turn, roll] = HEAP[i], f = Math.min(1, (t - e.at) / 0.62), from = V(0, TOP.y, 0.1).applyAxisAngle(V(0, 1), e.aim), land = t - e.at - 0.62, hop = land > 0 ? 0.14 * Math.abs(Math.sin(land * 11)) * Math.exp(-land * 7) : 0;
      o.position.set(from.x + (x - from.x) * f, from.y + (y - from.y) * f + 4.6 * f * (1 - f) * 0.62 + hop, from.z + (z - from.z) * f); o.rotation.set((1 - f) * -7 + hop, turn * f + e.aim * (1 - f), roll + (1 - f) * (x < 0 ? 2.6 : -2.6)); put(0, e.lunch);
      if (land > 0 && land < 0.06 && Math.floor(t * 30) !== this.puffed) { this.puffed = Math.floor(t * 30); for (let q = 0; q < 3; q++) this.puff(x + (chance(q) - 0.5) * 0.6, 0.1, z + 0.2, (chance(q + 5) - 0.5) * 2, 0.2, 0.6, 0.35, 0.5, 0.4, 0.35); }
    });
    if (this.lost) { const { at, from, to, lunch } = this.lost, f = Math.min(1, (t - at) / 0.75), gone = smooth(2.6, 3.2, t - at); if (gone >= 1) this.lost = null; else { o.position.lerpVectors(from, to, f); o.position.y += 5.2 * f * (1 - f) * 0.75 - gone * 0.7; o.rotation.set(-9 * (1 - f), 0.8, 5 * (1 - f)); put(0, lunch); } }
    trays.count = Math.max(1, Math.min(n, trays.instanceMatrix.count)); tips.count = tip; sausages.count = food; for (const q of [trays, tips, sausages]) q.instanceMatrix.needsUpdate = true;
    if (!tip) { tips.count = 1; tips.setMatrixAt(0, one.makeScale(0, 0, 0)); } if (!food) { sausages.count = 1; sausages.setMatrixAt(0, one.makeScale(0, 0, 0)); }
    lunchbox.visible = boxed;
  }

  private poseDoors(run: TrayRun, t: number, still: boolean): void {
    const b = run.encore ?? run.blasts.at(-1), { o, doors } = this;
    for (let i = 0; i < LOCKERS.many; i++) {
      this.rattle[i] *= 0.9; let open = still ? 0 : this.rattle[i] * 0.06 * (1 + Math.sin(t * 57 + i * 2)), fall = 0;
      if (b && b.locker === i) { const a = t - b.at; if (a < FLIES) open = 1.9 * smooth(0.04, 0.24, a); else if (run.encore) { open = 1.9 - 0.5 * smooth(0, 0.3, a - FLIES); fall = smooth(0.55, 0.95, a - FLIES); } else if (a < SITS) open = 1.9 * (1 - smooth(0, 0.07, a - FLIES)) + 0.07 * Math.abs(Math.sin(a * 21)) * +(a > FLIES + 0.07); else open = 1.9 * smooth(SITS - 0.05, SITS + 0.1, a) * (1 - smooth(CLIMBS + 0.3, CLIMBS + 0.8, a)); }
      o.position.set(lockerAt(i) - LOCKERS.wide / 2 + 0.025, 0.03, LOCKERS.z + 0.02); o.rotation.set((Math.PI / 2 - 0.02) * fall * fall, -open * (1 - fall), 0); o.rotation.order = 'YXZ'; o.scale.setScalar(1); if (fall) o.position.z += 0.1 * fall; this.matrix(doors, i);
    }
    o.rotation.order = 'XYZ'; doors.instanceMatrix.needsUpdate = true;
    const zero = run.blasts.length > 0 && t > run.blasts[0].at + 0.6 || !!run.encore && t > run.encore.at + 0.6; if (this.counts.length) { this.counts[0].visible = !zero; this.counts[1].visible = zero; }
  }

  private poseMilk(run: TrayRun, t: number, still: boolean): void {
    const { milk, stool, glass } = this, k = Math.max(0, t - run.milkAt), { x, z } = run.milk, d = Math.hypot(x, z), ax = x / d, az = z / d; milk.visible = true;
    if (run.milkAt > t) { stool.position.set(x, 0, z); stool.rotation.set(0, 0, 0); glass.position.set(x, 0.51, z); glass.rotation.set(0, 0, 0); return; }
    if (!this.milked) { this.milked = true; if (!still) for (let i = 0; i < 40; i++) { const r = (m: number) => chance(i * 3.7 + m); this.drops.add({ x, y: 0.62, z, vx: ax * (1 + r(1) * 3) + (r(2) - 0.5) * 2.4, vy: 1 + r(3) * 3.4, vz: az * (1 + r(4) * 3) + (r(5) - 0.5) * 2.4, life: 1 + r(6) * 1.6, size: 0.6 + r(7) * 1.3 }); } }
    const f = Math.min(1, k / 0.55), far = LOCKERS.z + 0.35 - z, hop = k > 0.55 ? 0.1 * Math.abs(Math.sin((k - 0.55) * 12)) * Math.exp(-(k - 0.55) * 7) : 0;
    stool.position.set(x + ax * 0.5 * f, 0.2 * f + 1.6 * f * (1 - f) + hop, z + far * f); stool.rotation.set(-1.571 - 6.283 * (1 - f), 0.6 * f, 0);
    glass.position.set(x + ax * 1.0 * f - 0.3 * f, 0.51 * (1 - f) + 0.08 * f + 3.2 * f * (1 - f) + hop, z + far * 0.86 * f); glass.rotation.set(-9 * (1 - f), 0, 1.571 * f);
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const l of this.spare.values()) for (const s of l) { s.rig.visible = true; s.plate.holes.visible = true; }
    for (const m of [...this.hatches, ...this.flames, ...this.rings, ...this.counts, this.zone, this.jet, this.lunchbox, this.milk]) m.visible = true;
    this.smoke.add(0, 1, 0, 0, 0, 0.01, 1, [0, 0, 0, 0]); this.smoke.update(0.01); this.sausages.count = TUBES;
    this.shaft.show(); this.run = null; queueMicrotask(() => { for (const l of this.spare.values()) for (const s of l) s.rig.visible = false; });
  }

  /** The words on the walls and the floor, once their lettering is loaded. */
  private letter(): void {
    this.ready = true; const { scene } = this;
    const wall = (words: string, x: number, y: number, w: number, h: number, ink: string) => { const s = stencil(words, w, h, ink); s.position.set(x, y, LOCKERS.z + 0.075); scene.add(s); return s; }, ground = (words: string, z: number, w: number, h: number) => { const s = stencil(words, w, h, '#e6c33a'); s.rotation.x = -Math.PI / 2; s.position.set(0, 0.014, z); (s.material as T.Material).depthWrite = false; scene.add(s); };
    wall('DAYS SINCE LAST BLOWBACK', -0.42, 2.42, 3.1, 0.34, '#1b1d1e'); this.counts = [wall('143', 1.66, 2.42, 0.66, 0.4, '#f2c521'), wall('0', 1.66, 2.42, 0.66, 0.4, '#ff5a3a')]; this.counts[1].visible = false;
    ground('DANGER: THIS END', 1.55, 2.3, 0.3); ground('ALSO DANGER: THIS END', -2.35, 2.6, 0.3);
  }

  private buildRoom(): void {
    const { scene } = this, b = new Batch(), W = 3.35, BACKS = LOCKERS.z - 0.62;
    const floor = new T.Shape([[-W, -7], [W, -7], [W, 6.5], [-W, 6.5]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(0, 0, HOLE, 0, Math.PI * 2, true); floor.holes.push(hole);
    b.add({ hex: 0x4f585a, tile: 'floor', rough: 0.62, metal: 0.35, scale: 1.3 }, bare(new T.ShapeGeometry(floor, 48).rotateX(-Math.PI / 2)));
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.7, scale: 0.4 }, bare(new T.RingGeometry(HOLE + 0.07, HOLE + 0.19, 64).rotateX(-Math.PI / 2)).translate(0, 0.006, 0));
    // The lockers: a box for each, open at the front. The doors are by themselves.
    const all = LOCKERS.many * LOCKERS.wide, deep = 0.58, mid = LOCKERS.z - deep / 2;
    b.add({ hex: 0x3c4f58, rough: 0.55, metal: 0.35, worn: 0.8 }, ...Array.from({ length: LOCKERS.many + 1 }, (_, i) => block((i - LOCKERS.many / 2) * LOCKERS.wide, 1.02, mid, 0.05, 2.04, deep, 0.008)), block(0, 2.03, mid, all, 0.06, deep + 0.04, 0.012), block(0, 0.02, mid, all, 0.05, deep, 0.005));
    b.add({ hex: 0x141a1d, rough: 0.9, metal: 0.1 }, block(0, 1, BACKS + 0.06, all, 2, 0.04, 0.005));
    b.add({ hex: 0x59646a, rough: 0.4, metal: 0.6 }, ...Array.from({ length: LOCKERS.many }, (_, i) => rod([lockerAt(i) - 0.33, 1.84, mid], [lockerAt(i) + 0.33, 1.84, mid], 0.012, 6)));
    // Above them the board with the number, and the wall.
    b.add({ hex: 0x3a444a, tile: 'wall', rough: 0.66, metal: 0.3, scale: 1.2 }, block(0, 3.3, BACKS, 2 * W, 6.6, 0.1, 0.02));
    b.add({ hex: 0xd9d6c6, rough: 0.7, metal: 0.05, worn: 0.7 }, block(-0.02, 2.42, LOCKERS.z + 0.03, 4.5, 0.58, 0.06, 0.015)); b.add({ hex: 0x15181a, rough: 0.6, worn: 0 }, block(1.66, 2.42, LOCKERS.z + 0.066, 0.82, 0.46, 0.008, 0.002));
    b.add({ hex: 0x252b2f, rough: 0.5, metal: 0.5 }, ...[-2.0, 2.0].map((x) => block(x, 2.25, LOCKERS.z - 0.05, 0.08, 0.5, 0.1, 0.01)), ...[-1, 1].map((s) => block(s * 2.98, 2, LOCKERS.z - 0.1, 0.68, 4, 0.9, 0.04)));
    b.add({ hex: 0xffe9c4, glow: 6 }, ...[-1, 1].map((s) => block(s * 2.98, 1.5, LOCKERS.z + 0.36, 0.07, 1.5, 0.03, 0.01)));
    b.add({ hex: 0xb02a1a, rough: 0.35, metal: 0.2 }, drum([[0, 0.5], [0.085, 0.5], [0.085, 0.92], [0.04, 0.98], [0, 0.98]], 18).translate(-2.86, 0, LOCKERS.z + 0.45)); b.add({ hex: 0x111315, rough: 0.7 }, rod([-2.86, 0.98, LOCKERS.z + 0.45], [-2.86, 1.05, LOCKERS.z + 0.5], 0.025, 8));
    for (const s of [-1, 1]) {
      b.add({ hex: 0x333c41, tile: 'wall', rough: 0.7, metal: 0.3, scale: 1.2 }, block(s * (W + 0.1), 1.5, 0, 0.2, 3, 14, 0.03)); b.add({ hex: 0x252b2f, rough: 0.5, metal: 0.5 }, ...[-3.4, -1.9, 1.1, 2.7, 4.3].map((z) => block(s * (W - 0.06), 1.5, z, 0.16, 3, 0.24, 0.03)));
      b.add({ hex: 0xffe9c4, glow: 5 }, ...[-2.65, 1.9].map((z) => block(s * (W - 0.02), 1.2, z, 0.03, 0.9, 0.06, 0.01)));
    }
    // The two lifts with fresh trays, each with a chute behind it.
    for (const l of LIFTS) {
      b.add({ hex: 0x3a4145, rough: 0.5, metal: 0.5, worn: 0.9 }, block(l.x, PLINTH / 2, l.z, 0.86, PLINTH, 0.8, 0.03)); b.add({ hex: 0x0c0e0f, rough: 0.9, worn: 0 }, block(l.x, PLINTH + 0.002, l.z, 0.7, 0.008, 0.64, 0.002));
      b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.65, scale: 0.25 }, block(l.x, PLINTH - 0.06, l.z, 0.88, 0.07, 0.82, 0.01)); b.add({ hex: 0x6de07a, glow: 3, worn: 0 }, block(l.x - 0.25, 0.2, l.z + 0.405, 0.08, 0.05, 0.01, 0.002), block(l.x - 0.1, 0.2, l.z + 0.405, 0.08, 0.05, 0.01, 0.002)); b.add({ hex: 0x15181a, rough: 0.8 }, ...[0, 1, 2].map((i) => block(l.x + 0.2, 0.14 + i * 0.05, l.z + 0.405, 0.24, 0.02, 0.01, 0.001)));
    }
    // Where the cardboard comes up: a strip in another color, and sandbags that have seen a lot.
    b.add({ hex: 0x3a3f41, tile: 'tread', rough: 0.6, metal: 0.5, scale: 0.6 }, bare(new T.RingGeometry(BOARDS - 0.36, BOARDS + 0.36, 48, 1, -Math.PI / 2 - 0.82, 1.64).rotateX(-Math.PI / 2)).translate(0, 0.005, 0));
    b.add({ hex: 0x8d7a55, tile: 'cloth', rough: 0.95, metal: 0, scale: 0.5 }, ...Array.from({ length: 10 }, (_, i) => { const a = (i - 4.5) * 0.16; return ball(0.3, 0, 0, 0, 1, 0.4, 0.55, 12).rotateY(-a + (chance(i) - 0.5) * 0.3).translate(Math.sin(a) * 4.35, 0.11, Math.cos(a) * 4.35); }), ...Array.from({ length: 9 }, (_, i) => { const a = (i - 4) * 0.16; return ball(0.29, 0, 0, 0, 1, 0.4, 0.55, 12).rotateY(-a + (chance(i + 20) - 0.5) * 0.4).translate(Math.sin(a) * 4.38, 0.32, Math.cos(a) * 4.38); }));
    const room = new T.Mesh(b.build(), this.look3); room.receiveShadow = true; scene.add(room);
    const shade = new Batch(); // only what throws a shadow worth having
    for (const l of LIFTS) shade.add({ hex: 0 }, block(l.x, PLINTH / 2 - 0.02, l.z, 0.82, PLINTH - 0.04, 0.76, 0)); shade.add({ hex: 0 }, block(0, 1, mid - 0.04, all, 2, deep - 0.1, 0));
    const caster = new T.Mesh(shade.build(), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); caster.castShadow = true; scene.add(caster);
    const spots = new T.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, roughness: 0.95, metalness: 0 }), q = positionGeometry.xz; // burnt again and again
    spots.colorNode = vec3(0.012, 0.011, 0.01); spots.opacityNode = smoothstep(0.35, 0.95, patches(q.mul(0.33)).mul(0.6).add(patches(q.mul(0.9).add(vec2(0.3, 0.1))).mul(0.5))).mul(smoothstep(0.6, 1.4, q.length())).mul(smoothstep(0.4, 1.6, q.y.negate()).mul(0.5).add(0.18));
    const burnt = new T.Mesh(new T.PlaneGeometry(2 * W, 9.4).rotateX(-Math.PI / 2), spots); burnt.position.set(0, 0.009, 0); burnt.receiveShadow = true; scene.add(burnt);
  }
}
