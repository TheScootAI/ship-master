import * as T from 'three/webgpu';
import { texture as sampled } from 'three/tsl';
import { float, mix, normalView, positionGeometry, positionWorld, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { DEEP, GOES, OPENS, STRIKE, TOSS, TOSSES, WRITE, WRITES, type JetRun } from '../game/jet';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, rod, Shaft } from './emplacement';
import { ball, bare, bend, chance, Puffs } from './fillings';
import { block, kit, patches, stencil } from './gear';
import { NOZZLES, packShape, scoopShape, wingShape } from './jumppack';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Bits, type Bit } from './range';
import { dress } from './people';

const FOV = 34;
/** What the camera looks at, from them or from the pod, how much of that has to fit, and from which side: radians around and up. */
interface Shot { x: number; y: number; h: number; w: number; yaw: number; pitch: number }
const SHOTS = {
  start: { x: 0.05, y: 1.15, h: 2.9, w: 2, yaw: 0.6, pitch: 0.1 },
  fly: { x: 2.75, y: 4.55, h: 9.5, w: 4, yaw: 0.86, pitch: 0.1 },
  hop: { x: 1.75, y: 1.95, h: 6.5, w: 4, yaw: 0.84, pitch: 0.3 },
  end: { x: -0.2, y: 1.2, h: 3.1, w: 4.3, yaw: -0.16, pitch: 0.12 },
  near: { x: 0.72, y: 1.22, h: 2.1, w: 1.8, yaw: -0.4, pitch: 0.07 },
} satisfies Record<string, Shot>;
const LONG = 12, BACK = -6.4, NEAR = 11, TOP = 9.5; // one piece of the hangar, and how deep and how high it is
const BOX = { x: 1.05, z: -0.1, w: 1.0, h: 1.72, d: 0.62 }, HOLE = 0.72, BY = { x: 0.34, z: 0.58 }; // what it goes into, from where they land, and where the engineer stands
const SEAT = new T.Vector3(0, 0.18, 0.27); // the pack, on a back
const WET = 0x1d63d8; // the paint
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/** The hangar where the last test of a jet pack is: crates and cranes to fly between, a floor that somebody has just painted, and a box with a name on it. */
export class TestDeck {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 1, 90);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 1, 90);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private look3 = coating(false);
  private sun = new T.DirectionalLight(0xffecd2, 3.1);
  private walls: T.InstancedMesh[]; private decks: T.InstancedMesh; private home: T.Mesh; private piece = NaN;
  private crates: T.InstancedMesh[]; private loads: T.InstancedMesh; private masts: T.InstancedMesh; private carts: T.InstancedMesh;
  private man = new Person(3, false); private face = new Face(0x2a1a10, false, 3); private rig = new T.Group();
  private boss = new Person(1, false, true); private bossFace = new Face(0x6a6a66, true, 1, 1, 4); private pen: T.Mesh;
  private painter = new Person(0); private painterFace = new Face(0x17120f, true, 0); private roller: T.Mesh;
  private pack = new T.Group(); private scoop = new T.Group(); private wings = new T.Group(); private fires: T.Mesh[] = []; private power = uniform(0); private glow = new T.PointLight(0xffa04a, 0, 7, 1.5);
  private box = new T.Group(); private strike!: T.Mesh; private word!: T.Mesh; private struck = uniform(0); private written = uniform(0);
  private shaft = new Shaft(HOLE, kit());
  private paint: T.Mesh; private from = uniform(0); private to = uniform(1); private splat: T.Mesh; private splats = uniform(0);
  private ring: T.Mesh; private good = uniform(0); private clock = uniform(0);
  private signs: T.Group[] = []; private board = new T.Group();
  private sparks: Bits; private drops: Bits; private smoke = new Puffs(120);
  private whole: { gate: number; low: boolean; mesh: T.InstancedMesh; i: number }[] = []; private broken = 0; private scraps: Bits;
  private flying: { o: T.Group; at: number; from: T.Vector3; v: T.Vector3 }[] = [];
  private run: JetRun | null = null; private last = 0; private seen = { bumps: 0, falls: 0, hops: 0, landed: -9, stage: 0, boxed: false, out: false, gasps: false };
  private shot: Shot = { ...SHOTS.start }; private at = 0; private puffed = 0; private jolt = 0; private tilt = 0; private wild = 0; private walk = { x: 0, phase: 0, turn: 0 }; private turn = 0;
  private ready = false; private o = new T.Object3D();

  constructor() {
    const { scene, look3, sun } = this;
    scene.background = new T.Color(0x0a0e11); scene.fog = new T.Fog(0x10171b, 26, 62);
    scene.environment = reflections(); scene.environmentIntensity = 0.75;
    scene.add(new T.HemisphereLight(0xb9ccd6, 0x3a342b, 0.85));
    sun.userData.runs = true; sun.castShadow = true; sun.shadow.mapSize.set(2048, 1280); sun.shadow.bias = -0.0007; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 8.5, bottom: -5.5, near: 2, far: 30 });
    const rim = new T.DirectionalLight(0x7fc0f0, 0.85); rim.position.set(-3, 5, -7);
    scene.add(sun, sun.target, rim);

    const many = (g: T.BufferGeometry, n: number, shadow = true) => { const q = new T.InstancedMesh(g, look3, n); q.castShadow = shadow; q.receiveShadow = true; q.frustumCulled = false; scene.add(q); return q; };
    const solid = (g: T.BufferGeometry, to: T.Object3D) => { const q = new T.Mesh(g, look3); q.castShadow = q.receiveShadow = true; to.add(q); return q; };
    this.walls = [0, 1].map((i) => many(wall(i), 4, false)); this.decks = many(deck(false), 7, false); this.home = solid(deck(true), scene); this.home.castShadow = false;
    this.crates = [0xa8792f, 0x59666b].map((hex, i) => many(crate(hex, i), 46)); this.loads = many(load(), 9); this.masts = many(mast(), 60); this.carts = many(cart(), 2);

    // Who is in it.
    this.man.head.add(this.face.group); this.man.wear({ suit: { hex: 0xd9642a, rough: 0.85 } }); this.man.body.position.y = -0.9; this.rig.add(this.man.body); this.rig.rotation.order = 'YXZ'; scene.add(this.rig);
    this.boss.head.add(this.bossFace.group); scene.add(this.boss.body); this.pen = solid(new Batch().add({ hex: 0xd0321c, rough: 0.35, metal: 0.1, worn: 0 }, drum([[0, -0.07], [0.013, -0.07], [0.013, 0.05], [0.006, 0.07], [0, 0.075]], 10)).build(), this.boss.grip); this.pen.position.set(0, -0.02, -0.03); this.pen.rotation.x = -1.3;
    this.painter.head.add(this.painterFace.group); this.painter.wear({ suit: { hex: 0xd4d2c6, rough: 0.9, patch: [WET, WET] }, trim: { hex: WET, rough: 0.5 } }); scene.add(this.painter.body);
    this.roller = solid(new Batch().add({ hex: 0xb58a55, rough: 0.7, metal: 0 }, rod([0, -0.72, 0], [0, 0.7, 0], 0.014, 8)).add({ hex: 0x9aa0a2, rough: 0.3, metal: 0.9 }, bend([[0, -0.7, 0], [0, -0.8, 0], [0.14, -0.82, 0], [0.14, -0.9, 0], [0.1, -0.9, 0]], 0.007, 6, 16)).add({ hex: WET, rough: 0.5, metal: 0, worn: 0 }, rod([-0.12, -0.9, 0], [0.12, -0.9, 0], 0.04, 14)).build(), scene);

    // The pack, and what comes off it.
    solid(packShape(), this.pack); solid(scoopShape(), this.scoop); solid(wingShape(), this.wings);
    const fire = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide }), along = uv().y.oneMinus(), around = uv().x, t = this.clock;
    const licks = patches(vec2(around.mul(1.3), along.mul(0.35).sub(t.mul(2.9)))).mul(0.7).add(patches(vec2(around.mul(2.7), along.mul(0.8).sub(t.mul(4.1)))).mul(0.55));
    fire.colorNode = mix(vec3(3.4, 4.2, 6.2), vec3(4.2, 1.5, 0.25), smoothstep(0.02, 0.42, along)).mul(licks.add(0.25)).mul(normalView.z.abs().pow(1.3)).mul(smoothstep(1, 0.25, along)).mul(this.power);
    const cone = new T.CylinderGeometry(0.085, 0.05, 1, 18, 1, true).translate(0, -0.5, 0);
    this.fires = NOZZLES.map((n) => { const m = new T.Mesh(cone, fire); m.position.set(n.x, n.y + 0.03, n.z); m.renderOrder = 9; m.frustumCulled = false; this.pack.add(m); return m; });
    scene.add(this.glow); this.wear(); // the lamp is not in the pack: the box takes that out of sight, and then every shader would need one lamp less

    // Where it goes.
    solid(boxShape(), this.box); scene.add(this.box, this.shaft.group, this.board);
    // The floor somebody has just done.
    const wet = new T.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), w = positionWorld.xz, edge = patches(w.mul(0.9)).sub(0.5).mul(0.5), strokes = patches(vec2(w.x.mul(0.07), w.y.mul(1.9))).mul(0.6).add(patches(vec2(w.x.mul(0.3), w.y.mul(4.2)).add(0.4)).mul(0.4));
    wet.colorNode = mix(vec3(0.008, 0.085, 0.52), vec3(0.014, 0.125, 0.68), strokes); wet.roughnessNode = strokes.mul(0.06).add(0.12); wet.metalnessNode = float(0);
    const inside = w.x.sub(this.from).min(this.to.sub(w.x)).min(w.y.add(2.75)).min(float(4.6).sub(w.y)); wet.opacityNode = smoothstep(0, 0.06, inside.add(edge));
    this.paint = new T.Mesh(new T.PlaneGeometry(1, 8.4).rotateX(-Math.PI / 2).translate(0, 0, 0.95), wet); this.paint.position.y = 0.007; this.paint.receiveShadow = true; this.paint.frustumCulled = false; scene.add(this.paint);
    const flung = new T.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, roughness: 0.1 }), q = positionGeometry.xz, a = q.y.atan(q.x); // a ring that runs out from whoever fell in
    flung.colorNode = vec3(0.3, 0.55, 1.1); flung.opacityNode = smoothstep(0.14, 0.02, q.length().sub(this.splats.mul(1.2).add(a.mul(5).sin().mul(0.05))).abs()).mul(this.splats.oneMinus().max(0)).mul(0.8);
    this.splat = new T.Mesh(new T.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2), flung); this.splat.position.y = 0.012; scene.add(this.splat);
    // Where they come down if the thumb lets go now.
    const mark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6 }), r = q.length();
    mark.colorNode = mix(vec3(2.6, 0.06, 0.03), vec3(0.05, 1.7, 0.22), this.good); mark.opacityNode = smoothstep(0.07, 0.045, r.sub(0.42).abs()).add(smoothstep(0.13, 0.1, r)).add(smoothstep(0.42, 0.1, r).mul(0.2)).clamp(0, 1);
    this.ring = new T.Mesh(new T.CircleGeometry(0.52, 40).rotateX(-Math.PI / 2), mark); this.ring.renderOrder = 4; scene.add(this.ring);

    const hot = new T.MeshBasicMaterial({ color: new T.Color(5, 2.5, 0.6), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), way = V(), X = V(1);
    this.sparks = new Bits(new T.BoxGeometry(1, 0.03, 0.03), hot, 120, (m: T.Object3D, b: Bit) => { way.set(b.vx, b.vy, b.vz); const v = way.length(), k = 1 - b.age / b.life; if (v > 0.01) m.quaternion.setFromUnitVectors(X, way.divideScalar(v)); m.scale.set(b.size * (0.06 + v * 0.04) * k, k, k); });
    this.drops = new Bits(new Batch().add({ hex: WET, rough: 0.12, glow: 0.05, worn: 0 }, ball(0.045, 0, 0, 0, 1, 1, 1, 8)).build(), look3, 90, (m, b) => { m.scale.setScalar(b.size * Math.min(1, (b.life - b.age) * 3)); });
    this.scraps = new Bits(new Batch().add({ hex: 0xa8792f, rough: 0.75, metal: 0.05, worn: 0.6 }, block(0, 0, 0, 0.62, 0.11, 0.035, 0.005)).build(), look3, 60, (m, b) => { m.rotation.set(b.spin * b.age, b.size * 5 + b.spin * b.age * 0.6, b.spin * b.age * 0.8); m.scale.setScalar(b.size * Math.min(1, (b.life - b.age) * 3)); }); this.scraps.mesh.castShadow = true;
    scene.add(this.scraps.mesh, this.sparks.mesh, this.drops.mesh, this.smoke.mesh);
    for (const n of [1, 2, 3]) dress('shirt', this.soaked(n)); // made now, so that nobody waits for it when they fall in
  }

  /** What they have on after this many falls. */
  private soaked(n: number) { const p = { ...this.man.colors }, wet = { hex: WET, rough: 0.25 }; if (n > 0) Object.assign(p, { sole: wet, dark: wet, suit: { hex: 0xd9642a, rough: 0.5, patch: [WET, WET] } }); if (n > 1) Object.assign(p, { suit: wet }); if (n > 2) Object.assign(p, { trim: wet, glove: wet, cuffs: wet }); return p; }
  /** The whole pack on their back. */
  private wear(): void {
    const chest = this.man.neck.bones[0]; chest.add(this.pack); this.pack.position.copy(SEAT); this.pack.rotation.set(0, 0, 0); this.pack.scale.setScalar(1); this.pack.visible = true;
    this.pack.add(this.scoop, this.wings); this.scoop.position.set(0, 0.45, 0.02); this.scoop.rotation.set(0, 0, 0); this.wings.position.set(0, 0.0, 0.215); this.wings.rotation.set(0, 0, 0); this.scoop.visible = this.wings.visible = true;
  }

  resize(w: number, h: number): void { this.size = { w, h }; this.aim(0, 0); }
  private aim(dx: number, dy: number): void {
    const { shot: s, size: { w, h } } = this, half = Math.tan((FOV * Math.PI) / 360), { top, bottom } = this.clear, open = Math.max(0.3, (h - top - bottom) / h);
    const out = V(-Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), Math.cos(s.yaw) * Math.cos(s.pitch)), up = V(Math.sin(s.yaw) * Math.sin(s.pitch), Math.cos(s.pitch), -Math.cos(s.yaw) * Math.sin(s.pitch));
    for (const [c, a, share, slide] of [[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const) {
      const far = Math.max(s.h / 2 / (half * share), s.w / 2 / (half * a)), to = V(this.at + s.x + dx, s.y + dy, 0).addScaledVector(up, -slide * 2 * half * far);
      if (c.aspect !== a) { c.aspect = a; c.updateProjectionMatrix(); }
      c.position.copy(to).addScaledVector(out, far); c.lookAt(to); c.updateMatrixWorld();
    }
  }
  toPage(x: number, y: number): Point { const v = V(x, y).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: JetRun, dt: number, still: boolean): void {
    if (!this.ready) this.letter();
    const t = run.time;
    if (run !== this.run) this.begin(run);
    const step = Math.min(0.5, Math.max(0, t - this.last)); this.last = t; this.clock.value = t % 400;
    const sunk = this.shaft.update(run.leaving, this.camera); this.box.position.y = -sunk; this.box.visible = sunk < 9;
    this.happened(run, t, still);
    this.poseMan(run, t, step);
    this.burn(run, t, step, still);
    this.posePack(run, t);
    this.pack.updateWorldMatrix(true, false); this.pack.localToWorld(this.glow.position.set(0, -0.7, 0.1));
    this.poseBoss(run, t, step);
    this.posePainter(run, t, step);
    for (const f of this.flying) { const age = t - f.at, fall = (f.v.y + Math.sqrt(f.v.y ** 2 + 2 * 9 * (f.from.y - 0.15))) / 9, k = Math.min(age, fall), roll = Math.max(0, age - fall); f.o.position.set(f.from.x + f.v.x * (k + 0.35 * (1 - Math.exp(-roll * 3))), Math.max(0.15, f.from.y + f.v.y * k - 4.5 * k * k) + (roll > 0 && roll < 0.35 ? Math.sin(roll / 0.35 * Math.PI) * 0.35 : 0), f.from.z + f.v.z * k); f.o.rotation.set(k * 7, k * 3, k * 5 + Math.min(1, roll) * 1.5); }

    this.carts.count = Math.max(1, run.perches.filter((p) => p.rolls).length); run.perches.filter((p) => p.rolls).forEach((p, i) => { this.o.position.set(run.at(p), this.sag(p.hitAt, t), 0); this.o.rotation.set(0, 0, 0); this.o.scale.set(p.half * 2, 1, 1); this.o.updateMatrix(); this.carts.setMatrixAt(i, this.o.matrix); this.carts.instanceMatrix.needsUpdate = true; });
    const fall = run.stage === 2 && run.open && !run.grounded && !run.swims && run.hops > 0 ? run.landing() : null; this.ring.visible = !!fall;
    if (fall) { this.ring.position.set(fall.on !== null && fall.on >= 0 ? run.at(run.perches[fall.on], t) + fall.x - run.at(run.perches[fall.on], fall.t) : fall.x, fall.y + 0.03, 0); const beyond = fall.x >= run.paint[1] - 0.1; this.good.value += (+(fall.on !== null || beyond) - this.good.value) * (1 - Math.exp(-step * 30)); }
    this.splats.value = Math.min(1, (t - run.splashAt) / 0.9);
    this.struck.value = smooth(STRIKE, STRIKE + 0.35, run.ending); this.written.value = Math.max(0, Math.min(1, (run.ending - WRITE) / WRITES));

    this.sparks.update(step, 9); this.drops.update(step, 9, 0.02); this.scraps.update(step, 9, 0.05); this.smoke.update(step, this.camera.quaternion);
    this.film(run, t, step);
    this.jolt *= Math.exp(-step * 7);
    const shake = still ? 0 : this.jolt * 0.07 + 0.06 * this.shaft.shakes + (this.power.value > 0.5 && run.stage === 0 ? 0.008 : 0);
    this.aim(shake * Math.sin(t * 91), shake * Math.sin(t * 77)); this.follow();
  }

  private sag(at: number, t: number): number { const s = t - at; return s < 0.4 ? -0.035 * Math.sin((s / 0.4) * Math.PI) : 0; }

  /** A new one: everything to where it stands this time. */
  private begin(run: JetRun): void {
    this.run = run; this.last = run.time; this.seen = { bumps: run.bumps, falls: run.falls, hops: run.hops, landed: run.landedAt, stage: run.stage, boxed: false, out: false, gasps: false };
    this.flying = []; this.jolt = 0; this.tilt = 0; this.wild = 0; this.power.value = 0; this.puffed = 0; this.turn = 0; this.at = run.x; this.shot = { ...SHOTS.start }; this.piece = NaN; this.good.value = 0;
    for (const b of [this.sparks, this.drops, this.scraps]) b.clear(); this.whole = []; this.broken = 0; this.smoke.clear(); this.wear(); this.dip(0);
    const { o } = this, put = (m: T.InstancedMesh, i: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, turn = 0) => { o.position.set(x, y, z); o.rotation.set(0, turn, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); m.setMatrixAt(i, o.matrix); };
    const n = [0, 0]; let masts = 0, loads = 0;
    const stack = (x: number, high: number, wide: number, deep: number, seed: number, neat = false, gate = -1) => { const many = Math.max(1, Math.round(high / 0.95)), h = high / many; for (let i = 0; i < many; i++) { const k = (seed + i) % 2; if (n[k] >= 46) continue; if (gate >= 0) this.whole.push({ gate, low: true, mesh: this.crates[k], i: n[k] }); put(this.crates[k], n[k]++, x + (neat ? 0 : (chance(seed * 3 + i) - 0.5) * 0.08), h * i, (chance(seed * 7 + i) - 0.5) * (neat ? 0.1 : 0.3), wide, h, deep); } };
    run.gates.forEach((g, i) => {
      if (g.low) stack(g.x, g.low, 2 * DEEP, 1.5, i, false, i); if (g.high > 20) return;
      this.whole.push({ gate: i, low: false, mesh: this.loads, i: loads });
      put(this.loads, loads++, g.x, g.high, 0, 2 * DEEP, 1, 1.5);
      const from = g.high + 1.15, many = Math.max(1, Math.round((TOP - from) / 1)), h = (TOP - from) / many; if (from < TOP) for (let k = 0; k < many && masts < 60; k++) this.whole.push({ gate: i, low: false, mesh: this.masts, i: masts }), put(this.masts, masts++, g.x, from + h * k, 0, 1, h, 1);
    });
    run.perches.forEach((p, i) => { if (!p.rolls) stack(p.home, p.top, 2 * p.half, 1.35, i + 11, true); });
    this.crates.forEach((m, k) => { m.count = Math.max(1, n[k]); m.instanceMatrix.needsUpdate = true; }); this.loads.count = Math.max(1, loads); this.masts.count = Math.max(1, masts); this.loads.instanceMatrix.needsUpdate = this.masts.instanceMatrix.needsUpdate = true;
    const [from, to] = run.paint; this.from.value = from; this.to.value = to; this.paint.position.x = (from + to) / 2; this.paint.scale.x = to - from + 1.5;
    this.home.position.x = run.dock; this.box.position.set(run.dock + BOX.x, 0, BOX.z); this.shaft.group.position.set(run.dock + BOX.x, 0, BOX.z); this.boss.body.position.set(run.dock + BY.x, 0, BY.z);
    this.signs[0].position.set(from - 0.75, 0, -1.5); this.signs[1].position.set((from + to) / 2 + 1, 0, -2.95); this.board.position.set(9, 0, 0);
    this.walk = { x: from + 3, phase: 0, turn: -Math.PI };
  }

  /** What goes bang, and what splashes. */
  private happened(run: JetRun, t: number, still: boolean): void {
    const s = this.seen, mid = V(run.x, run.y + run.tall / 2);
    const burst = (at: T.Vector3, many: number, fast: number) => { for (let i = 0; i < many; i++) { const r = (k: number) => chance(t * 7 + i * 3.1 + k) - 0.5; this.sparks.add({ x: at.x, y: at.y, z: at.z, vx: r(1) * fast, vy: r(2) * fast + 1.5, vz: r(3) * fast, life: 0.35 + chance(i + t) * 0.5, size: 1.3 }); } };
    if (run.bumps > s.bumps) { this.jolt = 1; burst(V(run.x + 0.5, mid.y), 16, 8); for (let i = 0; i < 6; i++) this.puff(run.x + 0.5, mid.y, 0, (chance(i) - 0.5) * 3, (chance(i + 5) - 0.5) * 3, 0.5, 0.6, 0.45, 0.3); }
    const gone = run.gates.filter((g) => g.brokeAt <= t).length; if (gone > this.broken) { // what gave way goes up in boards
      this.broken = gone; this.jolt = 1.5; const g = run.gates.findIndex((q) => q.brokeAt > t - 0.1 && q.brokeAt <= t), low = run.gates[g]?.low === 0, { o } = this; o.position.set(0, -50, 0); o.scale.setScalar(0); o.updateMatrix();
      for (const w of this.whole) if (w.gate === g && w.low === low) { w.mesh.setMatrixAt(w.i, o.matrix); w.mesh.instanceMatrix.needsUpdate = true; }
      if (g >= 0) for (let i = 0; i < 44; i++) { const r = (k: number) => chance(i * 2.7 + k + g), y = low ? r(1) * Math.max(1, mid.y) : mid.y + r(1) * 2; this.scraps.add({ x: run.gates[g].x + (r(2) - 0.5), y, z: (r(3) - 0.5) * 1.4, vx: 2 + r(4) * 5, vy: 1 + r(5) * 4, vz: (r(6) - 0.5) * 6, life: 1.5 + r(7), size: 0.6 + r(8), spin: (r(9) - 0.5) * 16 }); if (i < 10) this.puff(run.gates[g].x, y, 0, (r(4) - 0.5) * 3, r(5), 0.8, 1.1, 0.4, 0.35); }
    }
    if (run.stage > s.stage && s.stage < 2) {
      const what = run.stage === 1 ? this.scoop : this.wings, at = what.getWorldPosition(V()); this.scene.attach(what); what.scale.setScalar(1);
      this.flying.push({ o: what, at: t, from: at, v: V(run.vx * 0.55, 3.6, 1.5) }); this.jolt = still ? 0.4 : 1.4; burst(at, 34, 11);
      for (let i = 0; i < 14; i++) this.puff(at.x, at.y, at.z, (chance(i) - 0.5) * 4, (chance(i + 9) - 0.3) * 3.4, 0.7, 1 + chance(i + 3) * 0.8, 0.12 + 0.2 * chance(i + 4), 0.6);
    }
    if (run.falls > s.falls) { this.jolt = 0.6; this.splat.position.x = run.x; this.dip(run.falls); for (let i = 0; i < 46; i++) { const a = chance(i * 1.7 + t) * 6.283, v = 1.2 + chance(i + t) * 2.8; this.drops.add({ x: run.x + Math.cos(a) * 0.3, y: 0.12, z: Math.sin(a) * 0.3, vx: Math.cos(a) * v, vy: 2 + chance(i * 2.3 + t) * 3.4, vz: Math.sin(a) * v, life: 0.9 + chance(i) * 0.5, size: 0.3 + chance(i + 2) * 0.65 }); } }
    if (run.hops > s.hops) for (let i = 0; i < 8; i++) this.puff(run.x - 0.2, run.y + 0.1, 0, -1.4 + (chance(i + t) - 0.5) * 3, 0.2, (chance(i * 2 + t) - 0.5) * 2, 0.5, 0.5, 0.34);
    if (run.landedAt > s.landed && run.landedAt > 0) for (let i = 0; i < 5; i++) this.puff(run.x, run.y + 0.05, 0.2, (i - 2) * 0.9, 0.15, 0.4, 0.45, 0.42, 0.22);
    if (run.ending >= TOSS + TOSSES && !s.boxed) { s.boxed = true; this.jolt = 0.35; for (let i = 0; i < 6; i++) this.puff(run.dock + BOX.x, 0.25, 0.3, (i - 2.5) * 0.7, 0.3, 0.8, 0.45, 0.5, 0.25); }
    Object.assign(s, { bumps: run.bumps, falls: run.falls, hops: run.hops, landed: run.landedAt, stage: run.stage });
  }
  /** `n` falls' worth of paint on them. */
  private dip(n: number): void { this.man.wear({ suit: { hex: 0xd9642a, rough: 0.85 }, dark: { hex: 0x26282a, rough: 0.52 }, trim: { hex: 0xc99a1d, rough: 0.55 }, glove: { hex: 0x232426, rough: 0.58 }, cuffs: { hex: 0x2b2c2e, rough: 0.62 }, sole: { hex: 0x101112, rough: 0.45 } }); if (n) this.man.wear(this.soaked(Math.min(3, n))); }
  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grey: number, thick: number, life = 0.9): void { this.smoke.add(x, y, z, vx, vy, size, life, [grey, grey * 0.98, grey * 0.95, thick], vz); }

  private poseMan(run: JetRun, t: number, dt: number): void {
    const { man, rig, face } = this, age = run.ending, air = !run.grounded, gone = run.wentAt < t;
    rig.visible = true;
    // How far forward they lie in the air, and how badly that goes.
    const lie = !air ? 0 : run.stage === 0 ? 1.28 - Math.max(-0.5, Math.min(0.42, run.vy * 0.085)) : run.stage === 1 ? 0.62 - run.vy * 0.05 + 0.18 * Math.sin(t * 6.3) : run.late ? 0 : 0.14 + 0.05 * run.vx;
    const off = run.bumpAt > t - 0.6 && run.stage < 2 ? -1.1 * (1 - (t - run.bumpAt) / 0.6) : 0;
    this.tilt += (lie + off - this.tilt) * (1 - Math.exp(-dt * (air ? 7 : 16)));
    this.wild += ((run.stage === 1 && air ? (run.burning ? 0.55 : 1) : off ? 1 : 0) - this.wild) * (1 - Math.exp(-dt * 9));
    let turn = -Math.PI / 2, high = run.y + 0.9 * Math.cos(this.tilt) + (run.tall / 2) * (1 - Math.cos(this.tilt)), open = 0.1, worry = -0.5;
    if (run.swims) { // flat on the behind in the paint, and then back up, in one jump
      const k = Math.max(0, (t - run.splashAt - 1.15) / 0.55);
      if (!k) { man.pratfall(t); turn = -0.35 - Math.PI; high = 0.9; open = 0.7; worry = 0.8; } else { man.fly(Math.min(1, k), false); high = run.y + 0.9; open = 0.3; worry = -0.6; }
      this.tilt = 0;
    } else if (run.stage < 2 && air) { man.soar(t, this.wild); open = run.stage === 0 ? 0.75 : 0.9; worry = run.stage === 0 && !off ? -0.9 : 1; }
    else if (run.stage < 2) { const k = gone ? 0.3 : smooth(0.4, 1.5, t) * 0.35; if (gone && run.vx > 0.5) man.sprint(run.x * 2.1); else man.windUp(k, 0, t); }
    else if (run.home) { // there, and not at all sure that this counts
      if (age < TOSS - 0.3) man.balance(t, 0.15 * Math.exp(-age)); else if (age < TOSS + 1) man.behold(t, 0); else man.rejoice(t);
      turn = -Math.PI / 2 - 0.55 * smooth(0.2, 0.9, age); open = age > TOSS + 1 ? 0.8 : 0.15; worry = age > TOSS + 1 ? -0.9 : 0.3;
    } else if (run.late) { man.stuck(t * 0.5); open = 0.4; worry = 0.9; }
    else if (air && run.hops > 0) { man.fly(Math.min(0.96, (t - run.hopAt) / 1.25), false); open = 0.5; worry = run.burning ? -0.4 : 0.7; }
    else if (air) { man.soar(t, 0.9); open = 1; worry = 1; }
    else if (run.on < 0 && run.vx > 0.3) { man.sprint(run.x * 2.4); open = 0.5; worry = 0.3; }
    else { const since = t - run.landedAt, dip = since < 0.3 ? Math.sin((since / 0.3) * Math.PI) * 0.45 : 0; if (run.on >= 0 && run.perches[run.on].rolls) man.balance(t, 0.7, dip * 0.3); else man.windUp(Math.max(dip, 0.3 * run.charge), 0, t); open = 0.1; worry = -0.5; }
    this.turn = turn; rig.position.set(run.home ? run.x + (run.dock - 1.55 - run.x) * smooth(0, 0.7, age) : run.x, high, 0); rig.rotation.set(-this.tilt, this.turn, run.stage === 1 && air ? 0.2 * Math.sin(t * 5.1) : 0);
    if (!air && run.on >= 0) rig.position.y += this.sag(run.perches[run.on].hitAt, t);
    face.set(open, worry, run.swims && t - run.splashAt < 0.5 ? 1 : 0);
  }

  /** The fire, and the smoke after it. */
  private burn(run: JetRun, t: number, dt: number, still: boolean): void {
    const weak = run.stage === 1 ? 0.7 : run.stage === 2 ? 0.55 : 1, on = run.burning ? weak : 0;
    this.power.value += (on - this.power.value) * (1 - Math.exp(-dt * (on > this.power.value ? 40 : 14)));
    const p = this.power.value, long = (run.stage === 0 ? 1.5 : 0.85) * (0.35 + 0.65 * p) * (still ? 1 : 0.9 + 0.1 * Math.sin(t * 71));
    this.fires.forEach((f, i) => { f.visible = p > 0.02 || run.time < 0.5; f.scale.set(1 + 0.25 * p, long * (1 + (still ? 0 : 0.06 * Math.sin(t * 97 + i * 2))), 1 + 0.25 * p); });
    this.glow.intensity = p * (still ? 9 : 9 + 2 * Math.sin(t * 83));
    if (!dt || t < this.puffed) return;
    const every = run.burning ? 0.035 : run.stage === 1 && !run.grounded ? 0.07 : run.stage === 2 && !run.home && !run.late && run.x > 0 ? 0.16 : 0; if (!every) return;
    this.puffed = t + every; this.pack.updateWorldMatrix(true, false);
    const side = NOZZLES[Math.floor(t * 40) % 2], from = this.pack.localToWorld(V(side.x, side.y - (run.burning ? 0.55 : 0.05), side.z)), down = this.pack.localToWorld(V(side.x, side.y - 1.5, side.z)).sub(from), dark = run.stage > 0 && !run.burning;
    this.puff(from.x, from.y, from.z, down.x * (run.burning ? 2.2 : 0.2) + run.vx * 0.3, down.y * (run.burning ? 2.2 : 0.2) + (dark ? 0.5 : 0), down.z, run.burning ? 0.42 : 0.3, dark ? 0.1 : 0.62, dark ? 0.5 : 0.2, 0.7);
  }

  /** Off their back at the end, and into the box: its last jump, all by itself. */
  private posePack(run: JetRun, t: number): void {
    const age = run.ending - TOSS; if (age < 0) return;
    if (this.pack.parent !== this.box) { if (run.late) this.pack.userData.from = V(-4.5, 0.6, 0.9); else { this.pack.updateWorldMatrix(true, false); this.pack.userData.from = this.box.worldToLocal(this.pack.getWorldPosition(V())); } this.box.add(this.pack); this.scoop.visible = this.wings.visible = false; }
    const k = Math.min(1, age / TOSSES), from = this.pack.userData.from as T.Vector3, to = V(0, 0.5, 0.02), after = Math.max(0, age - TOSSES);
    this.pack.position.lerpVectors(from, to, k); this.pack.position.y += Math.sin(k * Math.PI) * 1.25 + (after < 0.3 ? Math.abs(Math.sin((after / 0.3) * Math.PI)) * 0.05 : 0); this.pack.position.z += Math.sin(Math.min(1, k * 1.05) * Math.PI) * 0.85;
    this.pack.rotation.set(-0.15 * (1 - k), Math.PI / 2 * (1 - k) * 0.9, 0.5 * Math.sin(k * Math.PI));
    if (k < 1) { this.power.value = 0.6 * (1 - k); this.fires.forEach((f) => { f.visible = true; f.scale.set(1, 0.6, 1); }); }
  }

  /** Whoever built it, and can write. */
  private poseBoss(run: JetRun, t: number, dt: number): void {
    const { boss, bossFace } = this, age = run.ending, told = STRIKE - 0.35, done = WRITE + WRITES;
    const near = age > -1.2 && age < GOES + 4; boss.body.visible = near || run.x > run.dock - 22; if (!boss.body.visible) return;
    // Turned to the box while they write, and to you when it is done.
    const work = smooth(told - 0.35, told, age) * (1 - smooth(done + 0.1, done + 0.55, age));
    boss.body.rotation.set(0, 0.25 - Math.PI * 0.5 + (1 - work) * (age < done ? 1.35 + Math.PI * 0.5 : -1.5), 0); const back = smooth(done + 0.05, done + 0.6, age); boss.body.position.set(run.dock + BY.x + 0.28 * smooth(WRITE, done, age) * (1 - back) - 0.44 * back, 0, BY.z - 0.3 * back);
    if (work > 0.02) {
      boss.attend(t, 0, 0); boss.body.updateWorldMatrix(true, false);
      const line = smooth(STRIKE, STRIKE + 0.35, age), w = Math.max(0, Math.min(1, (age - WRITE) / WRITES)), b = this.box.position, write = age > WRITE - 0.25;
      const x = write ? b.x - 0.34 + 0.44 * w : b.x - 0.4 + 0.34 * line, y = write ? 1.49 + 0.05 * Math.sin(w * 40) + 0.05 * w : 1.19 + 0.06 * line;
      boss.touch(1, V(x - 0.03, y - 0.04, BOX.z + BOX.d / 2 + 0.09), 0.5);
      bossFace.set(0.1, -0.4);
    } else if (age > done && back < 1) { boss.stroll(back * 4, false); bossFace.set(0.3, -0.6); } else if (age > done) { boss.rejoice(t); bossFace.set(0.4 + 0.5 * Math.abs(Math.sin(t * 9)) * +(age < done + 2.2), -0.9); } else { boss.attend(t, 0, 0); bossFace.set(0.15, 0.4); }
  }

  /** Somebody has to do this floor, and has just done that bit. */
  private posePainter(run: JetRun, t: number, dt: number): void {
    const { painter: p, walk, roller } = this, [from, to] = run.paint, near = run.x > from - 30 && run.ending < 3; p.body.visible = roller.visible = near; if (!near) return;
    const since = t - run.splashAt, cross = since < 1.6, want = Math.max(from + 1.5, Math.min(to - 1.5, run.x + 2.4)), go = cross || run.stage < 2 ? 0 : Math.max(-2, Math.min(2, (want - walk.x) * 1.5));
    walk.x += go * dt; walk.phase += go * dt * 4; const moving = Math.abs(go) > 0.25, to_ = cross ? -Math.PI + 0.5 : moving ? -Math.PI / 2 * Math.sign(go) : -Math.PI; walk.turn += (to_ - walk.turn) * (1 - Math.exp(-dt * 8));
    p.body.position.set(walk.x, 0, -3.25); p.body.rotation.y = walk.turn;
    if (cross) { p.hail(0); p.panic(0); } else if (moving) p.stroll(walk.phase, false); else p.hold(0, 0, 0.2 + 0.1 * Math.sin(t * 2.4), 0.05);
    this.painterFace.set(cross ? 0.5 + 0.5 * Math.abs(Math.sin(t * 11)) : 0.05, cross ? -0.7 : 0.1);
    if (cross || moving) { roller.position.set(walk.x + 0.5, 0.95, -3.1); roller.rotation.set(0.05, 0, 0.08); if (cross) return; p.body.updateWorldMatrix(true, false); const at = V(walk.x + 0.3, 1.05, -3.1); roller.position.copy(at).y -= 0.1; p.touch(go > 0 ? 1 : 0, at, 0.5); return; }
    // Both hands on the pole, and the roller goes out and back over the paint.
    const out = 0.35 * Math.sin(t * 2.4), foot = V(walk.x, 0.05, -2.05 + out), top = V(walk.x + 0.05, 1.32, -2.98 + out * 0.3), way = top.clone().sub(foot).normalize();
    roller.position.copy(foot).addScaledVector(way, 0.9); roller.quaternion.setFromUnitVectors(V(0, 1), way); p.body.updateWorldMatrix(true, false);
    p.clasp(0, foot.clone().addScaledVector(way, 1.15), way); p.clasp(1, foot.clone().addScaledVector(way, 1.48), way);
  }

  /** Where the camera wants to be, and how fast it gets there. */
  private film(run: JetRun, t: number, dt: number): void {
    const age = run.time - run.doneAt, e = run.ending, busy = e > STRIKE - 0.5 && e < WRITE + WRITES + 0.1, over = run.doneAt < Infinity;
    const want: Shot = over ? SHOTS[busy ? 'near' : 'end'] : run.stage === 2 && t > run.deadAt + 0.35 ? SHOTS.hop : run.wentAt < t ? SHOTS.fly : SHOTS.start, { shot } = this;
    const quick = over ? (age < 1.4 ? 4.2 : 4.6) : run.stage === 2 ? 2.6 : t < OPENS + 1 ? 4 : 3, k = 1 - Math.exp(-dt * quick);
    for (const key of ['x', 'y', 'h', 'w', 'yaw', 'pitch'] as const) shot[key] += (want[key] - shot[key]) * k;
    const to = over ? run.dock : run.x; this.at += (to - this.at) * (1 - Math.exp(-dt * (over ? 4.2 : 11)));
  }
  /** The light and the pieces of the hangar come along. */
  private follow(): void {
    const dot = 22 / 2048, x = Math.round((this.at + 3) / dot) * dot; this.sun.position.set(x, 13, 6.5); this.sun.target.position.set(x, 1.5, 0); this.sun.target.updateMatrixWorld();
    const dock = this.run!.dock, now = Math.floor((this.at + 2 - dock) / LONG + 0.5); if (now === this.piece) return; this.piece = now;
    const { o } = this, n = [0, 0]; let d = 0; o.rotation.set(0, 0, 0); o.scale.setScalar(1);
    for (let k = now - 2; k <= now + 4; k++) { o.position.set(dock + k * LONG, 0, 0); o.updateMatrix(); const which = ((k % 2) + 2) % 2; if (n[which] < 4) this.walls[which].setMatrixAt(n[which]++, o.matrix); if (k) this.decks.setMatrixAt(d++, o.matrix); }
    this.walls.forEach((m, i) => { m.count = n[i]; m.instanceMatrix.needsUpdate = true; }); this.decks.count = d; this.decks.instanceMatrix.needsUpdate = true;
  }

  /** Before the first frame: all of it, so that its shaders are there when it is needed. */
  showEverything(): void {
    for (const m of [...this.fires, this.ring, this.rig, this.boss.body, this.painter.body, this.roller, this.box, this.splat, this.scoop, this.wings]) m.visible = true;
    this.smoke.add(0, 1, 0, 0, 0, 0.01, 1, [0, 0, 0, 0]); this.smoke.update(0.01); this.shaft.show(); this.run = null;
  }

  /** The words, once their lettering is loaded. */
  private letter(): void {
    this.ready = true; const { scene } = this, say = (to: T.Object3D, words: string, x: number, y: number, z: number, w: number, h: number, ink: string) => { const s = stencil(words, w, h, ink); s.position.set(x, y, z); to.add(s); return s; };
    say(this.scoop, 'IMPORTANT', 0, 0, 0.186, 0.27, 0.075, '#b3200f'); say(this.wings, 'ALSO', 0, 0.035, 0.093, 0.16, 0.055, '#b3200f'); say(this.wings, 'IMPORTANT', 0, -0.03, 0.093, 0.185, 0.055, '#b3200f');
    for (const [a, b] of [['WET PAINT', ''], ['STILL', 'WET']]) { const g = new T.Group(), m = new T.Mesh(signShape(), this.look3); m.castShadow = m.receiveShadow = true; g.add(m); const top = b ? say(g, a, 0, 0.66, 0.11, 0.5, 0.2, '#15181a') : say(g, 'WET', 0, 0.66, 0.11, 0.5, 0.2, '#15181a'), low = say(g, b || 'PAINT', 0, 0.44, 0.16, 0.52, 0.2, '#15181a'); top.rotation.x = low.rotation.x = -0.24; scene.add(g); this.signs.push(g); }
    const plate = new T.Mesh(new Batch().add({ hex: 0x1c2529, rough: 0.6, metal: 0.3, worn: 0.5 }, block(0, 5.5, 0, 5.2, 2.0, 0.1, 0.03)).add({ hex: 0xd69f16, rough: 0.5, metal: 0.2, worn: 0.7 }, ...[-1, 1].flatMap((s) => [block(0, 5.5 + s * 1.0, 0, 5.3, 0.09, 0.14, 0.01), rod([s * 2.1, 6.5, 0], [s * 2.1, TOP, 0], 0.035, 8)])).build(), this.look3); plate.position.z = -4.9; plate.castShadow = plate.receiveShadow = true; this.board.add(plate);
    say(this.board, 'JET PACK', 0, 5.85, -4.83, 4.6, 0.95, '#e9ecdf'); say(this.board, 'FINAL TEST', 0, 5.02, -4.83, 3.6, 0.6, '#f2c521');
    const face = BOX.d / 2 + 0.014; say(this.box, 'JET', -0.235, 1.2, face, 0.34, 0.24, '#f1f3ea'); say(this.box, 'PACK', 0.2, 1.2, face, 0.44, 0.24, '#f1f3ea');
    this.strike = scrawl([[[0.02, 0.3], [0.97, 0.66]], [[0.03, 0.62], [0.96, 0.36]]], 0.4, 0.24, this.struck, 16); this.strike.position.set(-0.235, 1.2, face + 0.006); this.box.add(this.strike);
    this.word = scrawl([[[0.02, 0.1], [0.19, 0.08]], [[0.13, 0.09], [0.14, 0.7], [0.1, 0.88], [0.03, 0.84], [0.02, 0.7]], [[0.26, 0.12], [0.27, 0.72], [0.31, 0.88], [0.38, 0.86], [0.42, 0.7], [0.43, 0.1]], [[0.5, 0.9], [0.52, 0.12], [0.6, 0.6], [0.69, 0.1], [0.72, 0.9]], [[0.8, 0.94], [0.8, 0.1], [0.92, 0.12], [0.97, 0.28], [0.92, 0.48], [0.81, 0.52]]], 0.52, 0.25, this.written, 14); this.word.position.set(-0.13, 1.5, face + 0.006); this.word.rotation.z = 0.06; this.box.add(this.word);
  }
}

/** Written by hand with a fat red pen, from left to right as `k` goes from 0 to 1. Lines through points from 0 to 1, y down. */
function scrawl(lines: number[][][], w: number, h: number, k: T.Node<'float'>, thick: number): T.Mesh {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 512; c.height = Math.round((512 * h) / w); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#fff'; g.lineWidth = thick * 1.9;
  for (const l of lines) { g.beginPath(); l.forEach(([x, y], i) => { const a = 20 + x * (c.width - 40), b = 16 + y * (c.height - 32); if (i) g.lineTo(a, b); else g.moveTo(a, b); }); g.stroke(); }
  const t = new T.CanvasTexture(c); t.anisotropy = 4;
  const m = new T.MeshStandardNodeMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4, alphaTest: 0.02 }), ink = vec3(0.8, 0.035, 0.015);
  m.colorNode = ink; m.emissiveNode = ink.mul(0.25); m.opacityNode = texture_(t).mul(smoothstep(k.mul(1.04), k.mul(1.04).sub(0.03), uv().x));
  return new T.Mesh(new T.PlaneGeometry(w, h), m);
}
const texture_ = (t: T.Texture) => sampled(t).a;

/** A crate one unit wide, high and deep, standing on zero. */
function crate(hex: number, kind: number): T.BufferGeometry {
  const b = new Batch(), e = 0.07, body = { hex, rough: 0.7, metal: kind ? 0.35 : 0.05, worn: 0.8 };
  b.add({ ...body, tile: kind ? 'ribs' : 'plain', scale: 0.4 }, block(0, 0.5, 0, 0.95, 0.96, 0.95, 0.01));
  const rim = { hex: kind ? 0x38444a : 0x6d4a1c, rough: 0.65, metal: kind ? 0.5 : 0.1, worn: 0.9 }, lid = { hex: kind ? 0x7d8b90 : 0xc9994a, rough: 0.6, metal: 0.2, worn: 0.9 };
  for (const s of [-1, 1]) b.add(rim, ...[-1, 1].map((q) => block(s * (0.5 - e / 2), 0.5, q * (0.5 - e / 2), e, 1, e, 0.008)), block(0, e / 2, s * (0.5 - e / 2), 1, e, e, 0.008), block(s * (0.5 - e / 2), e / 2, 0, e, e, 1, 0.008));
  for (const s of [-1, 1]) b.add(lid, block(0, 1 - e / 2, s * (0.5 - e / 2), 1, e, e, 0.008), block(s * (0.5 - e / 2), 1 - e / 2, 0, e, e, 1, 0.008));
  if (kind) b.add({ hex: 0xe0b21c, rough: 0.6, metal: 0.1 }, ...[-1, 1].map((s) => block(0, 0.3, s * 0.48, 0.5, 0.12, 0.012, 0.003))); else b.add(rim, ...[-1, 1].map((s) => rod([-0.42, 0.1, s * 0.478], [0.42, 0.9, s * 0.478], 0.035, 6)));
  return b.build();
}
/** What hangs from a crane, one unit wide and deep: an engine in a yellow cradle, with its striped underside at zero. */
function load(): T.BufferGeometry {
  const b = new Batch();
  b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.6, scale: 0.3 }, block(0, 0.08, 0, 1, 0.16, 1, 0.02)).add({ hex: 0xd69f16, rough: 0.5, metal: 0.25, worn: 0.8 }, ...[-1, 1].flatMap((s) => [-1, 1].map((q) => block(s * 0.45, 0.6, q * 0.45, 0.09, 1, 0.07, 0.01))), block(0, 1.08, 0, 1, 0.12, 1, 0.02));
  b.add({ hex: 0x6c777c, rough: 0.35, metal: 0.8, worn: 0.5 }, drum([[0, -0.44], [0.3, -0.44], [0.36, -0.36], [0.36, 0.3], [0.28, 0.44], [0, 0.44]], 22).rotateX(Math.PI / 2).translate(0, 0.58, 0)).add({ hex: 0xc4582a, rough: 0.45, metal: 0.3 }, drum([[0.361, -0.1], [0.372, -0.09], [0.372, 0.06], [0.361, 0.07]], 22).rotateX(Math.PI / 2).translate(0, 0.58, 0));
  return b.build();
}
/** One meter of the mast it hangs on. */
function mast(): T.BufferGeometry {
  const b = new Batch(), w = 0.3, steel = { hex: 0xd69f16, rough: 0.5, metal: 0.25, worn: 0.8 }, c = [[-w, -w], [w, -w], [w, w], [-w, w]];
  b.add(steel, ...c.map(([x, z]) => block(x, 0.5, z, 0.07, 1, 0.07, 0.006))).add({ hex: 0x8d6a12, rough: 0.55, metal: 0.3 }, ...c.flatMap(([x, z], i) => { const [p, q] = c[(i + 1) % 4]; return [rod([x, 0, z], [p, 1, q], 0.02, 6), rod([x, 0.02, z], [p, 0.02, q], 0.02, 6)]; }));
  return b.build();
}
/** A flat trolley, one unit wide, with its top where the rules have it. */
function cart(): T.BufferGeometry {
  const b = new Batch(), Y = 0.75;
  b.add({ hex: 0xb3391f, rough: 0.5, metal: 0.25, worn: 0.8 }, block(0, Y - 0.07, 0, 1, 0.12, 1.3, 0.02)).add({ hex: 0x2b3033, tile: 'tread', rough: 0.7, metal: 0.4, scale: 0.4 }, block(0, Y - 0.008, 0, 0.94, 0.016, 1.22, 0.004)).add({ hex: 0x33393c, rough: 0.5, metal: 0.5 }, ...[-1, 1].map((s) => block(0, Y - 0.2, s * 0.5, 0.9, 0.14, 0.08, 0.01)), ...[-1, 1].flatMap((s) => [-1, 1].map((q) => block(s * 0.36, 0.38, q * 0.5, 0.07, 0.4, 0.1, 0.01))));
  b.add({ hex: 0x16181a, rough: 0.85, metal: 0.05, worn: 0 }, ...[-1, 1].flatMap((s) => [-1, 1].map((q) => drum([[0, -0.05], [0.17, -0.05], [0.19, -0.03], [0.19, 0.03], [0.17, 0.05], [0, 0.05]], 20).rotateX(Math.PI / 2).scale(0.62, 1, 1).translate(s * 0.36, 0.19, q * 0.5))));
  b.add({ hex: 0xa9afb0, rough: 0.3, metal: 0.9 }, ...[-1, 1].flatMap((s) => [-1, 1].map((q) => rod([s * 0.36, 0.19, q * 0.5 - 0.06], [s * 0.36, 0.19, q * 0.5 + 0.06], 0.05, 10))));
  return b.build();
}
/** Two boards that lean on each other. */
const signShape = (): T.BufferGeometry => new Batch().add({ hex: 0xf0c020, rough: 0.5, metal: 0.05, worn: 0.5 }, ...[-1, 1].map((s) => block(0, 0.44, 0, 0.62, 0.9, 0.025, 0.006).rotateX(-s * 0.24).translate(0, 0, s * 0.13))).add({ hex: 0x15181a, rough: 0.7 }, block(0, 0.85, 0, 0.5, 0.035, 0.09, 0.006)).build();

/** The box: open in front below, with its name above that. Standing on zero. */
function boxShape(): T.BufferGeometry {
  const b = new Batch(), { w, h, d } = BOX, blue = { hex: 0x24598f, rough: 0.5, metal: 0.2, worn: 0.8 }, low = 0.98;
  b.add(blue, ...[-1, 1].map((s) => block(s * (w / 2 - 0.035), h / 2, 0, 0.07, h, d, 0.012)), block(0, h / 2, -d / 2 + 0.03, w, h, 0.06, 0.01), block(0, 0.06, 0, w, 0.12, d, 0.012), block(0, h - 0.035, 0, w, 0.07, d, 0.012), block(0, (low + h) / 2, d / 2 - 0.05, w - 0.02, h - low, 0.1, 0.012));
  b.add({ hex: 0x15395c, rough: 0.6, metal: 0.15, worn: 0.3 }, block(0, (low + h) / 2 - 0.01, d / 2 + 0.003, w - 0.1, h - low - 0.1, 0.012, 0.004)).add({ hex: 0x3b3a34, tile: 'cloth', rough: 0.95, metal: 0, scale: 0.3 }, block(0, 0.55, -d / 2 + 0.09, w - 0.16, 0.84, 0.07, 0.02), block(0, 0.15, 0, w - 0.16, 0.08, d - 0.1, 0.02));
  b.add({ hex: 0xe0b21c, rough: 0.55, metal: 0.1, worn: 0.7 }, ...[-1, 1].flatMap((s) => [0.06, h - 0.06].map((y) => block(s * (w / 2 - 0.05), y, d / 2 + 0.004, 0.11, 0.12, 0.02, 0.005)))).add({ hex: 0xffe9c4, glow: 5, worn: 0 }, block(0, low - 0.012, d / 2 - 0.12, w - 0.3, 0.014, 0.04, 0.003));
  return b.build();
}

/** Twelve meters of floor. The one at the end has the hole that the box goes down. */
function deck(last: boolean): T.BufferGeometry {
  const b = new Batch(), H = LONG / 2, floor = new T.Shape([[-H, -NEAR], [H, -NEAR], [H, -BACK], [-H, -BACK]].map(([x, y]) => new T.Vector2(x, y)));
  if (last) { const hole = new T.Path(); hole.absarc(BOX.x, -BOX.z, HOLE, 0, Math.PI * 2, true); floor.holes.push(hole); b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.7, scale: 0.4 }, bare(new T.RingGeometry(HOLE + 0.07, HOLE + 0.2, 56).rotateX(-Math.PI / 2)).translate(BOX.x, 0.006, BOX.z)); }
  b.add({ hex: 0x3b4447, tile: 'floor', rough: 0.55, metal: 0.35, scale: 1.5 }, bare(new T.ShapeGeometry(floor, 40).rotateX(-Math.PI / 2)));
  const flat = (x: number, z: number, w: number, d: number) => bare(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2)).translate(x, 0.004, z);
  b.add({ hex: 0xc99a1d, rough: 0.7, metal: 0.05 }, flat(0, -2.9, LONG, 0.11), flat(0, 4.75, LONG, 0.11)).add({ hex: 0xb9bdb4, rough: 0.75, metal: 0.05 }, ...(last ? [] : [-3, 3].map((x) => flat(x, 1.9, 1.5, 0.09))));
  return b.build();
}
/** Twelve meters of wall and roof, in two kinds. */
function wall(kind: number): T.BufferGeometry {
  const b = new Batch(), H = LONG / 2, z = BACK, steel = { hex: 0x2c3438, rough: 0.5, metal: 0.55, worn: 0.8 }, pale = { hex: 0x47545a, tile: 'wall' as const, rough: 0.62, metal: 0.3, scale: 1.6 };
  b.add(pale, block(0, 2.1, z, LONG, 4.2, 0.2, 0.01)).add({ ...pale, hex: 0x37434a, tile: 'ribs', scale: 1.4 }, block(0, 7.2, z - 0.25, LONG, 6.2, 0.2, 0.01)).add({ hex: 0x1d2326, rough: 0.7, metal: 0.4 }, block(0, 4.24, z + 0.1, LONG, 0.2, 0.5, 0.03));
  b.add(steel, ...[-H, 0].flatMap((x) => [block(x, 5, z + 0.3, 0.5, 10, 0.55, 0.05), block(x, 0.35, z + 0.42, 0.72, 0.7, 0.8, 0.05), block(x, TOP + 0.25, 0.2, 0.34, 0.5, 13.6, 0.03)]));
  b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.65, scale: 0.35 }, ...[-H, 0].map((x) => block(x, 1.2, z + 0.585, 0.44, 0.9, 0.02, 0.004)));
  // The roof: beams along it, and a lattice between them. Lamps hang in it.
  b.add({ hex: 0x141a1d, rough: 0.9, metal: 0.2 }, block(0, TOP + 1.1, 0.2, LONG, 0.1, 13.8, 0.01)).add(steel, ...[-4.2, -1.2, 1.8, 4.8].map((q) => block(0, TOP + 0.12, q, LONG, 0.2, 0.16, 0.02)), ...[-4.2, 1.8].flatMap((q) => Array.from({ length: 6 }, (_, i) => rod([-H + i * 2, TOP + 0.15 + (i % 2) * 0.75, q], [-H + i * 2 + 2, TOP + 0.9 - (i % 2) * 0.75, q], 0.035, 6))));
  b.add({ hex: 0x23292c, rough: 0.5, metal: 0.5 }, ...[-3, 3].flatMap((x) => [-2.7, 3.3].map((q) => block(x, TOP + 0.05, q, 1.9, 0.14, 0.5, 0.03)))).add({ hex: 0xffecc8, glow: 7, worn: 0 }, ...[-3, 3].flatMap((x) => [-2.7, 3.3].map((q) => block(x, TOP - 0.03, q, 1.7, 0.03, 0.34, 0.01))));
  // Along the wall: pipes, lamps, and what people leave in a hangar.
  b.add({ hex: 0x6d767a, rough: 0.35, metal: 0.8 }, rod([-H, 5.1, z + 0.35], [H, 5.1, z + 0.35], 0.13, 12), rod([-H, 5.5, z + 0.3], [H, 5.5, z + 0.3], 0.07, 10)).add({ hex: 0xa64a24, rough: 0.45, metal: 0.4 }, rod([-H, 5.8, z + 0.28], [H, 5.8, z + 0.28], 0.06, 10));
  b.add({ hex: 0xffe3b0, glow: 5, worn: 0 }, ...[-3, 3].map((x) => block(x, 3.75, z + 0.13, 2.2, 0.09, 0.05, 0.01))).add({ hex: 0x55c8ff, glow: 3.4, worn: 0 }, ...[-H, 0].map((x) => block(x, 6.9, z + 0.585, 0.08, 2.6, 0.02, 0.005)));
  if (kind) {
    b.add({ hex: 0x20282c, rough: 0.6, metal: 0.4 }, block(3, 1.55, z + 0.14, 3.6, 3.1, 0.12, 0.03)).add({ hex: 0x55646b, rough: 0.5, metal: 0.4, tile: 'ribs', scale: 0.7 }, block(3, 1.5, z + 0.18, 3.3, 2.9, 0.08, 0.02)).add({ hex: 0xe0b21c, rough: 0.6, metal: 0.1 }, block(3, 3.14, z + 0.2, 3.7, 0.12, 0.1, 0.01));
    b.add({ hex: 0x8f2a1c, rough: 0.45, metal: 0.3, worn: 0.8 }, block(-3.2, 0.55, z + 0.75, 1.5, 1.0, 0.7, 0.03)).add({ hex: 0xb9c0c2, rough: 0.35, metal: 0.8 }, ...[0.3, 0.52, 0.74, 0.96].map((y) => block(-3.2, y, z + 1.11, 1.2, 0.03, 0.03, 0.006))).add({ hex: 0x2d5fa8, rough: 0.4, metal: 0.4 }, drum([[0, 0], [0.27, 0], [0.29, 0.03], [0.29, 0.86], [0.27, 0.9], [0, 0.9]], 22).translate(-1.6, 0, z + 0.9), drum([[0, 0], [0.27, 0], [0.29, 0.03], [0.29, 0.86], [0.27, 0.9], [0, 0.9]], 22).translate(-4.9, 0, z + 0.85));
  } else {
    b.add({ hex: 0x7a8a52, rough: 0.65, metal: 0.2, worn: 0.8 }, block(-3.6, 0.55, z + 1, 1.7, 1.1, 1.1, 0.03), block(-3.3, 1.5, z + 0.9, 1.1, 0.8, 0.9, 0.03)).add({ hex: 0x3b4348, rough: 0.5, metal: 0.5 }, block(-3.6, 0.55, z + 1.56, 1.5, 0.08, 0.03, 0.006), block(-3.3, 1.5, z + 1.36, 0.9, 0.08, 0.03, 0.006));
    b.add({ hex: 0x242c30, rough: 0.5, metal: 0.5 }, block(3, 2.1, z + 0.16, 3.2, 1.7, 0.12, 0.03)).add({ hex: 0x1a4c66, glow: 0.9, rough: 0.3, worn: 0 }, block(3, 2.1, z + 0.225, 2.9, 1.4, 0.02, 0.004)).add({ hex: 0x66d8ff, glow: 2.2, worn: 0 }, ...[0, 1, 2, 3, 4].map((i) => block(1.9 + i * 0.5, 1.65 + (0.2 + 0.7 * chance(i + 3)) / 2, z + 0.24, 0.24, 0.2 + 0.7 * chance(i + 3), 0.01, 0.002)));
  }
  return b.build();
}
