import * as T from 'three/webgpu';
import { Fn, float, mix, positionGeometry, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from '../game/parts';
import { OPENS, RISES, type CutOut, type Rolling, type SpinRun } from '../game/spin';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, Emplacement, rod, SEAT, Shaft } from './emplacement';
import { ball, bare, chance } from './fillings';
import { block, kit, patches, plate, stencil } from './gear';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Bits, type Bit } from './range';
import { SCALE, Targets, type Plate } from './targets';

const FOV = 27, PITCH = 0.88; // radians the camera looks down
const FRAME = { w: 8.1, low: -4.1, high: 6 }; // what has to fit, on a plane that faces the camera
const TRACK = { from: 2.15, side: 3.12, back: 7, front: 4.3 }; // how near the cut-outs get, and where they come from
const WALKS = 1.56, BESIDE = 0.49; // where whoever pushes it walks, and how far behind the pole
const WALL = -9.2, HOLE = 1.24;
const PINK = 0xff4fa0;
const TALL: Record<CutOut, number> = { trooper: 0.98, berserker: 0.95, devastator: 0.98, hulk: 1.04 };
const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How far from the gun a cut-out starts when it comes from there. The room is longer than it is wide. */
const edge = (a: number): number => { const x = Math.sin(a), z = -Math.cos(a), deep = z < 0 ? TRACK.back : TRACK.front; return 1 / Math.hypot(x / TRACK.side, z / deep); };

/** The round room where a new gun is walked around until it turns: whoever pushes it, whoever sits in it, and cardboard bots from all sides. */
export class Rotunda {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 3, 70);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 3, 70);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private gun = new Emplacement('hmg', this.kit);
  private shaft = new Shaft(HOLE, this.kit);
  private pusher = new Person(1);
  private face = new Face(0x5a3a20);
  private gunner = new Person(3);
  private brow = new Face(0x17120f, false, 3);
  private stars = new T.Group();
  private targets = new Targets(this.kit);
  private spare = new Map<CutOut, { rig: T.Group; tip: T.Group; plate: Plate; wheels: T.Object3D[] }[]>();
  private shown = new Map<number, { rig: T.Group; tip: T.Group; plate: Plate; wheels: T.Object3D[] }>();
  private hatches: T.Mesh[] = [];
  private splats: T.Mesh[] = [];
  private squirt: T.Mesh;
  private flames: T.Mesh[] = [];
  private flash = new T.PointLight(0xffb25c, 0, 9, 1.3);
  private tracers: Bits; private sparks: Bits; private cases: Bits; private drops: Bits;
  private beam: T.Mesh;
  private sees = uniform(0);
  private arrows: T.Mesh;
  private hint = uniform(1);
  private run: SpinRun | null = null;
  private last = 0;
  private fired = 0;
  private stride = 0;
  private lean = 0; private aim = 0; // where the barrels are drawn: right on whatever they hit, and not only near it
  private side = 1; // of the pole, 1 behind it and -1 in front
  private jolt = 0;
  private ready = false;
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x07090a);
    scene.fog = new T.Fog(0x0b0f11, 24, 46);
    scene.environment = reflections(); scene.environmentIntensity = 0.7;
    scene.add(new T.HemisphereLight(0xb9cdd6, 0x3a2f22, 0.75));
    const sun = new T.DirectionalLight(0xffeed6, 3.4);
    sun.position.set(-5, 12, 3.5); sun.target.position.set(0, 0, -0.8);
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -6.2, right: 6.2, top: 8.6, bottom: -6.6, near: 2, far: 26 });
    const back = new T.DirectionalLight(0x8fc4e8, 1.1); back.position.set(4, 6, -9);
    scene.add(sun, sun.target, back, this.flash);

    this.buildRoom();
    scene.add(this.shaft.group, this.gun.group);
    const { gun, gunner, pusher } = this;
    gunner.head.add(this.brow.group); gunner.body.position.set(0, SEAT.up, SEAT.back + 0.02); gun.head.add(gunner.body);
    pusher.head.add(this.face.group); scene.add(pusher.body);
    const star = plate(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.045 : 0.105; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }), 0.03, 0, 0.01), gold = new T.MeshBasicMaterial({ color: new T.Color(2.6, 1.8, 0.35) });
    for (let i = 0; i < 5; i++) this.stars.add(new T.Mesh(star, gold));
    scene.add(this.stars);

    for (const [kind, n] of [['trooper', 5], ['devastator', 3], ['berserker', 3], ['hulk', 2]] as const) this.spare.set(kind, Array.from({ length: n }, () => this.cart(kind)));
    // The floor opens a crack, with a red light under it, wherever one is coming up.
    const glow = new T.MeshBasicNodeMaterial(), e = uv().sub(0.5).abs().mul(vec2(1.35, 0.6)), rim = smoothstep(0.045, 0.03, vec2(0.675, 0.3).sub(e).x.min(vec2(0.675, 0.3).sub(e).y));
    glow.colorNode = mix(vec3(0.16, 0.012, 0.006), vec3(1.5, 0.09, 0.03), rim);
    this.hatches = Array.from({ length: 6 }, () => { const m = new T.Mesh(new T.PlaneGeometry(1.35, 0.6).rotateX(-Math.PI / 2), glow); m.position.y = 0.012; m.visible = false; scene.add(m); return m; });

    // Pink paint, where there should be none.
    const wet = new T.MeshStandardMaterial({ color: PINK, roughness: 0.18, metalness: 0, emissive: 0x5a0c30, emissiveIntensity: 0.5 });
    this.splats = Array.from({ length: 12 }, (_, i) => {
      const r = (n: number) => chance(i * 9.7 + n), lumps = Array.from({ length: 8 }, (_, k) => { const a = k ? (k / 7) * 6.28 + r(k) * 0.7 : 0, d = k ? 0.13 + 0.12 * r(k + 20) : 0, s = k ? 0.03 + 0.05 * r(k + 40) : 0.13; return ball(s, Math.cos(a) * d, Math.sin(a) * d - (Math.sin(a) < 0 ? 0.08 * r(k + 60) : 0), 0, 1, Math.sin(a) < 0 ? 1.7 : 1, 0.28, 12); });
      const m = new T.Mesh(mergeGeometries(lumps)!, wet); m.visible = false; m.castShadow = false; gun.head.add(m); return m;
    });
    this.squirt = new T.Mesh(bare(new T.CylinderGeometry(0.05, 0.03, 1, 8)).translate(0, 0.5, 0), wet); this.squirt.visible = false; scene.add(this.squirt);

    // Fire, and what flies around because of it.
    const burn = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    burn.colorNode = Fn(() => { const p = uv().sub(0.5).mul(2), d = p.length(), a = p.y.atan(p.x), rays = a.mul(5).sin().mul(0.5).add(0.5).pow(3).mul(0.6).add(a.mul(3).add(1).sin().mul(0.18)).add(0.3); return vec3(3.6, 1.7, 0.46).mul(smoothstep(rays, 0, d.mul(1.9)).pow(1.6)).add(vec3(4.4, 3.8, 2.8).mul(smoothstep(0.2, 0.01, d))); })();
    this.flames = [0, 1].map(() => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), burn); m.visible = false; m.renderOrder = 9; scene.add(m); return m; });
    const hot = new T.MeshBasicMaterial({ color: new T.Color(5, 2.5, 0.6), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), along = new T.Vector3(), X = new T.Vector3(1, 0, 0);
    const streak = (o: T.Object3D, b: Bit) => { along.set(b.vx, b.vy, b.vz); const v = along.length(); if (v > 0.01) o.quaternion.setFromUnitVectors(X, along.divideScalar(v)); return v; };
    this.tracers = new Bits(new T.CylinderGeometry(0.035, 0.006, 1.7, 6).rotateZ(-Math.PI / 2), hot, 20, (o, b) => { streak(o, b); });
    this.sparks = new Bits(new T.BoxGeometry(1, 0.03, 0.03), hot, 110, (o, b) => { const v = streak(o, b), k = 1 - b.age / b.life; o.scale.set(b.size * (0.06 + v * 0.04) * k, k, k); });
    this.cases = new Bits(new T.CylinderGeometry(0.022, 0.026, 0.14, 7).rotateZ(Math.PI / 2), this.kit.brass, 150, (o, b) => { o.rotation.set(0, b.spin * b.age + b.x * 9, b.vy ? b.spin * b.age * 1.3 : 0); });
    this.drops = new Bits(ball(0.045, 0, 0, 0, 1, 1, 1, 8), wet, 70, (o, b) => { o.scale.setScalar(b.size * Math.min(1, (b.life - b.age) * 3)); });
    for (const b of [this.tracers, this.sparks, this.cases, this.drops]) { b.mesh.receiveShadow = b === this.cases; scene.add(b.mesh); }

    // What the gunner has in front of the barrels: a wedge of light on the floor.
    const lit = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), g = positionGeometry, r = g.xz.length(), a = g.x.atan(g.z.negate());
    lit.colorNode = mix(vec3(0.5, 0.42, 0.24), vec3(1.5, 0.5, 0.14), this.sees).mul(smoothstep(0.17, 0.05, a.abs()).mul(0.5).add(smoothstep(0.012, 0.006, a.abs().sub(0.15).abs()).mul(0.7))).mul(smoothstep(7.4, 1.6, r)).mul(smoothstep(1.3, 2, r));
    this.beam = new T.Mesh(new T.CircleGeometry(7.4, 24, Math.PI / 2 - 0.24, 0.48).rotateX(-Math.PI / 2), lit); this.beam.position.y = 0.02; this.beam.renderOrder = 1; scene.add(this.beam);
    // Two arrows that go around, until somebody has understood.
    const show = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    show.colorNode = vec3(2.4, 1.75, 0.35); show.opacityNode = this.hint.mul(0.85);
    const arrow = (from: number) => { const n = 26, long = 1.9, pts: Point[] = [], at = (k: number, r: number) => { const q = from + k * long; return { x: Math.sin(q) * r, y: Math.cos(q) * r }; }; for (let i = 0; i <= n; i++) pts.push(at((i / n) * 0.84, 2.66)); pts.push(at(0.84, 2.83), at(1, 2.6), at(0.84, 2.37)); for (let i = n; i >= 0; i--) pts.push(at((i / n) * 0.84, 2.54)); return plate(pts, 0.004, 0, 0).rotateX(-Math.PI / 2); };
    this.arrows = new T.Mesh(mergeGeometries([arrow(0.6), arrow(0.6 + Math.PI)])!, show); this.arrows.position.y = 0.03; this.arrows.renderOrder = 2; scene.add(this.arrows);
  }

  /** A bot out of plywood and tin, on a cart with four wheels. */
  private cart(kind: CutOut) {
    const { kit: k } = this, rig = new T.Group(), tip = new T.Group(), made = this.targets.make(kind), wheels: T.Object3D[] = [];
    const add = (list: T.BufferGeometry[], m: T.Material, to: T.Object3D) => { const o = new T.Mesh(mergeGeometries(list)!, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    made.group.scale.setScalar((SCALE / 1.4) * TALL[kind]); made.group.position.y = 0.16;
    tip.position.y = 0.2; tip.add(made.group);
    add([block(0, 0.2, 0, 0.98, 0.09, 0.62, 0.02), block(0, 0.27, -0.02, 0.9, 0.08, 0.16, 0.015)], k.yellow, rig);
    add([block(0, 0.2, 0.32, 0.8, 0.05, 0.02, 0.005), rod([-0.3, 0.24, -0.26], [-0.3, 0.9, -0.05], 0.02, 6), rod([0.3, 0.24, -0.26], [0.3, 0.9, -0.05], 0.02, 6)], k.dark, rig);
    for (const [x, z] of [[-0.42, 0.2], [0.42, 0.2], [-0.42, -0.2], [0.42, -0.2]]) { const w = add([bare(new T.CylinderGeometry(0.11, 0.11, 0.07, 14).rotateZ(Math.PI / 2)), block(0, 0, 0, 0.075, 0.18, 0.03, 0.004)], k.rubber, rig); w.position.set(x, 0.11, z); wheels.push(w); }
    rig.add(tip); rig.visible = false; this.scene.add(rig);
    return { rig, tip, plate: made, wheels };
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const).map(([c, a, share, slide]) => {
      const far = Math.max((FRAME.high - FRAME.low) / 2 / (half * share), FRAME.w / 2 / (half * a)), seen = 2 * half * far;
      c.aspect = a; c.updateProjectionMatrix();
      // With room to spare, the gun moves up the page a little, away from the fingers.
      return { c, y: (FRAME.high + FRAME.low) / 2 - slide * seen, far };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void {
    const up = new T.Vector3(0, Math.cos(PITCH), -Math.sin(PITCH)), out = new T.Vector3(0, Math.sin(PITCH), Math.cos(PITCH)), to = new T.Vector3();
    for (const { c, y, far } of this.aims) { to.copy(up).multiplyScalar(y + dy); to.x = dx; c.position.copy(to).addScaledVector(out, far); c.lookAt(to); c.updateMatrixWorld(); }
  }
  /** A place on the page as an angle around the gun, clockwise from the far side, and how far from its middle that is, in meters. */
  around(px: number, py: number): { angle: number; far: number } {
    const c = this.camera, v = new T.Vector3((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 0.5).unproject(c).sub(c.position), k = (0.9 - c.position.y) / v.y, x = c.position.x + v.x * k, z = c.position.z + v.z * k;
    return { angle: Math.atan2(x, -z), far: Math.hypot(x, z) };
  }
  /** Where something this far from the gun and this high is on the page. */
  toPage(angle: number, far: number, up = 0): Point { const v = new T.Vector3(Math.sin(angle) * far, up, -Math.cos(angle) * far).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: SpinRun, dt: number, still: boolean): void {
    if (!this.ready) this.letter();
    const { gun } = this, t = run.time;
    if (run !== this.run) {
      this.run = run; this.last = t; this.fired = run.fired; this.stride = 0; this.side = 1; this.jolt = 0; this.lean = 0; this.hint.value = 1;
      for (const s of this.shown.values()) s.rig.visible = false;
      this.shown.clear();
      for (const b of [this.tracers, this.sparks, this.cases, this.drops]) b.clear();
      for (const s of this.splats) s.visible = false;
    }
    const step = Math.min(0.5, Math.max(0, t - this.last)), done = t - run.doneAt; this.last = t;

    this.lean += ((run.target ? near(run.target.angle - run.aim) : 0) - this.lean) * (1 - Math.exp(-step * 14)); this.aim = run.aim + this.lean;
    const sunk = this.shaft.update(run.leaving, this.camera);
    gun.group.position.y = -sunk; gun.group.visible = sunk < 11;
    const gone = smooth(0.1, 0.7, done); gun.pole.visible = done < 0.4;
    gun.pose(this.aim, run.target ? 0.02 : 0.05 + 0.1 * gone, step);
    this.poseGunner(run, t, still);
    this.posePusher(run, t, step, still);
    this.poseCutouts(run, t, step, still);
    this.scene.updateMatrixWorld();
    this.shoot(run, t, step, still);

    this.beam.rotation.y = -this.aim; this.beam.visible = run.open && !run.fallen;
    this.sees.value += (+!!run.target - this.sees.value) * (1 - Math.exp(-step * 16));
    this.hint.value = Math.max(0, Math.min(1, 1.3 - run.walked * 0.55)) * smooth(OPENS - 0.6, OPENS, t) * (still ? 1 : 0.75 + 0.25 * Math.sin(t * 5)); this.arrows.visible = this.hint.value > 0.01 && done < 0;
    this.arrows.rotation.y = still ? 0 : -t * 0.9;
    for (const b of [this.tracers, this.sparks]) b.update(step, b === this.sparks ? 9 : 0);
    this.cases.update(step, 9, 0.025); this.drops.update(step, 7, 0.02);

    this.jolt *= Math.exp(-step * 9);
    const shake = still ? 0 : this.jolt * 0.035 + 0.07 * this.shaft.shakes;
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private poseGunner(run: SpinRun, t: number, still: boolean): void {
    const { gunner, brow } = this, done = t - run.doneAt, hit = t - run.paintedAt, c = run.standing.sort((a, b) => b.near - a.near)[0], blind = hit < 0.7;
    const want = c ? Math.max(-0.9, Math.min(0.9, near(c.angle - this.aim))) : 0;
    gunner.man(run.target && !still ? 1 : 0, blind ? 0 : -want * 0.8, t);
    if (done > 0) { // the job is done, and the gun is about to go without anybody in it
      const up = smooth(0.6, 1.1, done); gunner.body.visible = true;
      if (up > 0.02) { gunner.leap(up * 0.9); gunner.body.position.set(0, SEAT.up + 0.9 * up * (1 - up) * 2 - SEAT.up * smooth(0.6, 1, up), SEAT.back + 0.02 + up * 1.45); }
    } else { gunner.body.visible = true; gunner.body.position.set(0, SEAT.up, SEAT.back + 0.02); }
    if (done > 1.5) this.outside(gunner, run, t, still);
    else if (gunner.body.parent !== this.gun.head) this.gun.head.add(gunner.body);
    if (done <= 1.5) gunner.body.rotation.set(0, 0, 0);
    brow.set(blind ? 0.9 : run.target ? 0.75 : run.fallen ? 0.5 : done > 0 ? 0.7 : 0.12, blind ? 1 : run.target ? -0.9 : run.fallen ? 0.6 : c && c.near > 0.65 ? 0.9 : -0.1, blind ? 1 : 0);
  }
  /** Back on the floor, looking down the hole. */
  private outside(g: Person, run: SpinRun, t: number, still: boolean): void {
    if (g.body.parent !== this.scene) this.scene.add(g.body);
    const a = this.aim + Math.PI, r = 1.92; g.body.visible = true; g.body.position.set(Math.sin(a) * r, 0, -Math.cos(a) * r); g.body.rotation.set(0, Math.PI - a + Math.PI, 0);
    const after = run.leaving;
    if (after < 0) g.watch(still ? 0 : t, 0, 0); else if (after < 0.9) g.flinch(after, t); else if (still) g.watch(0, 0, 0); else g.cheer(t);
    // Turned to the hole first, and then to you.
    const you = smooth(0.8, 1.3, after); g.body.rotation.y = -a + Math.PI + near(Math.PI - (-a + Math.PI)) * you;
  }

  private posePusher(run: SpinRun, t: number, dt: number, still: boolean): void {
    const { pusher, face } = this, done = t - run.doneAt, v = run.speed, effort = Math.min(1, Math.abs(v) / 2.4), sick = Math.abs(run.spun), dizzy = smooth(0.45, 1, sick);
    const body = pusher.body; body.rotation.order = 'YXZ';
    if (done > 0.25) { // let go, and unable to stop
      const s = done - 0.25, slow = (1.5 * Math.exp(-s * 0.22) + 2.2 * Math.exp(-s * 3)) * (1 - smooth(2.9, 3.2, s)), flat = smooth(3.1, 3.4, s), way = this.side; this.wander = this.wander === null ? this.aim + Math.PI - (this.side * BESIDE) / WALKS : this.wander + way * slow * dt / 1;
      const r = WALKS + 0.55 * smooth(0, 1.2, s) + (still ? 0 : 0.12 * Math.sin(s * 2.7)), a = this.wander; this.stride += slow * dt * 3.4;
      body.position.set(Math.sin(a) * r, 0, -Math.cos(a) * r); body.rotation.set(0, -a - way * (Math.PI / 2) , 0);
      if (flat > 0.35) pusher.sprawl(t); else pusher.sway(this.stride, 1, t);
      if (flat > 0) { body.position.multiplyScalar(1 + 0.2 * flat); body.position.y = 0.17 * flat; body.rotation.x = (Math.PI / 2) * flat; } // the floor is the only thing that stands still
      face.set(0.5, 0.5, flat > 0.6 || Math.sin(t * 5) > 0.6 ? 1 : 0); this.halo(1, t, still); return;
    }
    this.wander = null;
    if (Math.abs(v) > 0.12) this.side += Math.max(-dt * 6, Math.min(dt * 6, Math.sign(v) - this.side));
    const s = this.side, turned = Math.sin((s * Math.PI) / 2), a = this.aim + Math.PI - (turned * BESIDE) / WALKS, r = WALKS + 0.62 * (1 - Math.abs(turned)), down = run.fallen ? run.getsUp : 1;
    body.position.set(Math.sin(a) * r, 0, -Math.cos(a) * r); body.rotation.set(0, -a - s * (Math.PI / 2), 0);
    if (down < 1) { // over backwards, a while on the floor, and up again
      const flat = smooth(0, 0.16, down) * (1 - smooth(0.8, 0.98, down)); body.position.multiplyScalar(1 + 0.34 * flat); body.position.y = 0.17 * flat;
      if (flat > 0.35) pusher.sprawl(t); else pusher.sway(this.stride, 1, t);
      body.rotation.x = (Math.PI / 2) * flat; face.set(0.6, 0.7, flat > 0.6 ? 1 : 0); this.halo(1, t, still); return;
    }
    this.stride += v * dt * WALKS * 2.5 * Math.sign(s || 1);
    const strain = Math.min(1, Math.abs(run.lead) * 2);
    pusher.shove(still && !v ? 0.4 : this.stride + 0.4, effort * 0.8, still ? 0 : dizzy * 0.35 * Math.sin(t * 5), 0.12 + 0.16 * strain);
    body.rotation.z = still ? 0 : 0.13 * dizzy * Math.sin(t * 3.3);
    face.set(0.12 + 0.55 * Math.max(effort, strain * 0.6), dizzy > 0.4 ? 0.8 : -0.8 * strain, dizzy > 0.75 && Math.sin(t * 9) > 0.5 ? 1 : 0);
    this.halo(smooth(0.35, 1, sick), t, still);
  }
  private wander: number | null = null;
  /** The more of them there are, the worse it is. */
  private halo(k: number, t: number, still: boolean): void {
    const { stars, pusher } = this, at = pusher.head.localToWorld(new T.Vector3(0, 0.34, 0)); stars.visible = k > 0.02; stars.position.copy(at);
    stars.children.forEach((s, i) => { const show = Math.max(0, Math.min(1, k * 5.4 - i)), a = (i / 5) * Math.PI * 2 + (still ? 0 : t * 4.2); s.scale.setScalar(show * 1.15 || 1e-4); s.position.set(Math.cos(a) * 0.36, 0.06 * Math.sin(a * 2), Math.sin(a) * 0.36); s.quaternion.copy(this.camera.quaternion); });
  }

  private placeOf(c: Rolling): T.Vector3 { const far = edge(c.angle), r = far + (TRACK.from - far) * Math.min(1, c.near); return new T.Vector3(Math.sin(c.angle) * r, 0, -Math.cos(c.angle) * r); }

  private poseCutouts(run: SpinRun, t: number, dt: number, still: boolean): void {
    this.hatches.forEach((h) => { h.visible = false; });
    let lamp = 0;
    for (const c of run.cutouts) {
      const end = c.downAt ?? c.paintAt, since = end === null ? -1 : t - end;
      let s = this.shown.get(c.id);
      if (since > 1.9) { if (s) { s.rig.visible = false; this.spare.get(c.kind)!.push(s); this.shown.delete(c.id); } continue; }
      if (!s) { s = this.spare.get(c.kind)!.pop(); if (!s) continue; this.shown.set(c.id, s); s.plate.holes.visible = false; }
      const { rig, tip } = s, rise = smooth(0, RISES, t - c.upAt), at = this.placeOf(c), sink = since > 1.35 ? smooth(1.35, 1.85, since) : 0;
      rig.visible = true; rig.position.set(at.x, -2.5 * (1 - rise) - 0.75 * sink, at.z);
      // They look at you more than at the gun, or one would only see how thin they are.
      rig.rotation.y = -0.42 * Math.sin(c.angle) + (still ? 0 : 0.05 * Math.sin(t * 9 + c.id * 2) * +(since < 0));
      const hurt = t - c.hitAt < 0.06 && !still ? 0.07 * Math.sin(t * 120) : 0, k = Math.max(0, since), fall = c.downAt === null ? 0 : Math.min(1, (k * k) / 0.09), hop = c.downAt === null ? 0 : 0.1 * Math.abs(Math.sin((k - 0.3) * 14)) * Math.exp(-Math.max(0, k - 0.3) * 9) * +(k > 0.3);
      tip.rotation.x = -0.2 + hurt - (Math.PI / 2 - 0.3) * fall + hop; // back, onto the floor
      s.plate.holes.visible = c.hitAt > 0;
      const roll = (edge(c.angle) * c.near) / 0.11; for (const w of s.wheels) w.rotation.x = roll;
      if (t - c.upAt < RISES + 0.25 || sink > 0) { const h = this.hatches[lamp++ % this.hatches.length]; h.visible = true; h.position.set(at.x, 0.012, at.z); h.rotation.y = rig.rotation.y; h.scale.set(1, 1, sink > 0 ? 1 - sink * 0.9 : 1 - smooth(RISES, RISES + 0.25, t - c.upAt) * 0.95); }
    }
    // The one that got here squirts, and that is all it can do.
    const hit = t - run.paintedAt, c = hit < 0.4 ? run.cutouts.filter((q) => q.paintAt !== null).at(-1) : null;
    this.squirt.visible = !!c && hit < 0.24;
    run.cutouts.filter((q) => q.paintAt !== null).forEach((q, i) => {
      const s = this.splats[i % this.splats.length]; if (s.visible || t < q.paintAt! + 0.05) return;
      const a = near(q.angle - run.aim), up = 0.95 + 0.35 * chance(q.id * 3.1), r = Math.abs(a) < 1 ? 0.78 : 0.62; s.visible = true; s.position.set(Math.sin(a) * r, up, -Math.cos(a) * r); s.rotation.set(0, Math.PI - a, 0); s.scale.setScalar(1.1 + 0.5 * chance(q.id));
      if (!still) for (let k = 0; k < 26; k++) this.drops.add({ x: Math.sin(q.angle) * 0.9, y: up, z: -Math.cos(q.angle) * 0.9, vx: Math.sin(q.angle) * 1.6 + (chance(k) - 0.5) * 4, vy: 1 + chance(k + 50) * 3, vz: -Math.cos(q.angle) * 1.6 + (chance(k + 90) - 0.5) * 4, life: 0.9 + chance(k + 9) * 1.2, size: 0.6 + chance(k + 70) });
      this.jolt = 1.6;
    });
    if (c) { const from = this.placeOf(c).setY(1.25), to = new T.Vector3(Math.sin(c.angle) * 0.6, 1.15, -Math.cos(c.angle) * 0.6), way = to.sub(from); this.squirt.position.copy(from); this.squirt.scale.set(1, way.length() * Math.min(1, hit / 0.06), 1); this.squirt.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), way.normalize()); }
    void dt;
  }

  private shoot(run: SpinRun, t: number, dt: number, still: boolean): void {
    for (; this.fired < run.fired; this.fired++) {
      const n = this.fired, i = n % 2, c = run.cutouts.reduce<Rolling | null>((a, b) => (b.hitAt > (a?.hitAt ?? 0) ? b : a), null), from = this.gun.muzzles[i].getWorldPosition(new T.Vector3());
      this.gun.recoil(i); this.jolt = Math.min(1, this.jolt + 0.35);
      const f = this.flames[i]; f.visible = true; f.position.copy(from); f.quaternion.copy(this.camera.quaternion); f.rotateZ(chance(n) * 6.3); f.scale.setScalar(0.75 + 0.45 * chance(n + 7));
      this.flash.position.copy(from); this.flash.intensity = still ? 6 : 26;
      if (c) {
        const at = this.placeOf(c).setY(0.9 + 0.9 * chance(n * 1.7)); at.x += (chance(n * 2.3) - 0.5) * 0.5; const way = at.clone().sub(from), far = way.length(), v = way.divideScalar(far).clone().multiplyScalar(62);
        this.tracers.add({ x: from.x, y: from.y, z: from.z, vx: v.x, vy: v.y, vz: v.z, life: Math.max(0.03, (far - 0.6) / 62) });
        for (let k = 0; k < 5; k++) this.sparks.add({ x: at.x, y: at.y, z: at.z, vx: -way.x * 3 + (chance(n * 5 + k) - 0.5) * 7, vy: 1 + chance(n * 7 + k) * 4, vz: -way.z * 3 + (chance(n * 9 + k) - 0.5) * 7, life: 0.18 + chance(k + n) * 0.22, size: 1 });
      }
      // The empty cases go over the side, and stay where they land.
      const a = run.aim + (i ? 1 : -1) * 1.75, x = Math.sin(a), z = -Math.cos(a);
      this.cases.add({ x: x * 0.5, y: 1.25, z: z * 0.5, vx: x * (1.5 + chance(n + 3)), vy: 1.6 + chance(n + 4), vz: z * (1.5 + chance(n + 5)), life: 999, size: 1, spin: 14 + 10 * chance(n) });
    }
    if (dt > 0) { this.flash.intensity *= Math.exp(-dt * 26); if (t > run.doneAt || !run.target || t - (run.target?.hitAt ?? 0) > 0.05) for (const f of this.flames) f.visible = false; else for (const f of this.flames) if (chance(Math.floor(t * 40)) > 0.6) f.visible = false; }
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void { for (const l of this.spare.values()) for (const s of l) { s.rig.visible = true; s.plate.holes.visible = true; } for (const m of [...this.hatches, ...this.splats, ...this.flames, this.squirt, this.beam, this.arrows, this.stars]) m.visible = true; this.shaft.show(); this.run = null; queueMicrotask(() => { for (const l of this.spare.values()) for (const s of l) s.rig.visible = false; }); }

  /** The words on the walls, once their lettering is loaded. */
  private letter(): void {
    this.ready = true;
    const sign = stencil('SLOW TO TURN', 5.4, 0.72, '#e6c33a'); sign.position.set(0, 3.5, WALL + 0.32); this.scene.add(sign);
    const small = stencil('SO PLACE IT WISELY', 3.6, 0.34, '#c9cdc0'); small.position.set(0, 2.86, WALL + 0.32); this.scene.add(small);
    for (let i = 0; i < 12; i += 3) { // like a compass
      const a = (i / 12) * Math.PI * 2, n = stencil(String(i * 30).padStart(3, '0'), 0.44, 0.2, '#d8dccf'); n.scale.setScalar(1.45); n.rotation.set(-Math.PI / 2, 0, -a); n.position.set(Math.sin(a) * 3.2, 0.014, -Math.cos(a) * 3.2); this.scene.add(n);
    }
  }

  private buildRoom(): void {
    const { scene, kit: k } = this, b = new Batch(), W = 7.6;
    const floor = new T.Shape([[-W, -15], [W, -15], [W, 10], [-W, 10]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(0, 0, HOLE, 0, Math.PI * 2, true); floor.holes.push(hole);
    b.add({ hex: 0x4b5457, tile: 'floor', rough: 0.6, metal: 0.35, scale: 1.7 }, bare(new T.ShapeGeometry(floor, 48).rotateX(-Math.PI / 2)));
    // The ring that is walked in has been walked in before.
    b.add({ hex: 0x565e60, tile: 'tread', rough: 0.45, metal: 0.6, scale: 0.8 }, bare(new T.RingGeometry(HOLE + 0.07, 2.1, 72).rotateX(-Math.PI / 2)).translate(0, 0.006, 0));
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.7, scale: 0.5 }, bare(new T.RingGeometry(2.1, 2.24, 72).rotateX(-Math.PI / 2)).translate(0, 0.008, 0));
    const mark = (a: number, r: number, long: number, wide: number) => bare(new T.PlaneGeometry(wide, long).rotateX(-Math.PI / 2)).translate(0, 0.01, -r).rotateY(-a);
    b.add({ hex: 0xc9cdc0, rough: 0.8, metal: 0 }, ...Array.from({ length: 36 }, (_, i) => mark((i / 36) * Math.PI * 2, i % 3 ? 2.82 : 2.86, i % 3 ? 0.1 : 0.18, 0.03)), bare(new T.RingGeometry(2.74, 2.765, 72).rotateX(-Math.PI / 2)).translate(0, 0.01, 0));
    // Rails for the carts, from the walls to the ring.
    b.add({ hex: 0x363e41, rough: 0.7, metal: 0.4 }, ...Array.from({ length: 12 }, (_, i) => { const a = ((i + 0.5) / 12) * Math.PI * 2, far = edge(a); return mark(a, (far + 2.5) / 2, far - 2.4, 0.055); }));
    // Behind it all: the wall, with ribs, lamps and a window for the ones who only watch.
    const panel = (x: number, y: number, w: number, h: number) => b.add({ hex: 0x3a444a, tile: 'wall', rough: 0.66, metal: 0.3, scale: 1.5 }, block(x, y, WALL, w, h, 0.4, 0.04));
    panel(0, 0.7, 2 * W, 1.4); panel(-5.4, 2.2, 4.4, 1.6); panel(5.4, 2.2, 4.4, 1.6); panel(0, 5, 2 * W, 4);
    b.add({ hex: 0x1d2327, tile: 'ribs', rough: 0.6, metal: 0.4, scale: 0.8 }, block(0, 2.2, WALL - 0.1, 6.4, 1.6, 0.2, 0.01));
    b.add({ hex: 0x252b2f, rough: 0.5, metal: 0.5 }, ...[-6.6, -3.3, 3.3, 6.6].map((x) => block(x, 3, WALL + 0.24, 0.34, 6, 0.34, 0.04)), block(0, 0.16, WALL + 0.3, 2 * W, 0.32, 0.4, 0.04));
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.65, scale: 0.55 }, block(0, 0.42, WALL + 0.24, 2 * W, 0.18, 0.06, 0.01));
    b.add({ hex: 0xffe9c4, glow: 7 }, ...[-6.6, -3.3, 3.3, 6.6].map((x) => block(x, 2.1, WALL + 0.42, 0.06, 1.7, 0.03, 0.01)));
    b.add({ hex: 0x59646a, rough: 0.4, metal: 0.7 }, ...[0, 1, 2].map((i) => rod([-W, 1.5 + i * 0.16, WALL + 0.3], [-3.5, 1.5 + i * 0.16, WALL + 0.3], 0.05)), ...[0, 1].map((i) => rod([3.5, 1.6 + i * 0.2, WALL + 0.3], [W, 1.6 + i * 0.2, WALL + 0.3], 0.07)));
    for (const s of [-1, 1]) { // the sides, with more cut-outs that wait for their turn
      b.add({ hex: 0x333c41, tile: 'wall', rough: 0.7, metal: 0.3, scale: 1.5 }, block(s * 5.6, 2, 0, 0.3, 4, 34, 0.04));
      b.add({ hex: 0x252b2f, rough: 0.5, metal: 0.5 }, ...[-6, -3, 0, 3, 6].map((z) => block(s * 5.36, 2, z, 0.3, 4, 0.3, 0.04)));
      b.add({ hex: 0xffe9c4, glow: 6 }, ...[-6, -3, 0, 3, 6].map((z) => block(s * 5.2, 1.5, z, 0.03, 1.1, 0.06, 0.01)));
      b.add({ hex: 0x7d5a22, rough: 0.8, metal: 0.05, tile: 'cloth' }, block(s * 4.2, 0.42, -7.6, 1.2, 0.84, 0.9, 0.03), block(s * 4.35, 1.1, -7.7, 0.8, 0.52, 0.7, 0.03));
    }
    const all = new T.Mesh(b.build(), coating(false)); all.receiveShadow = true; scene.add(all);
    const spots = new T.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, roughness: 0.3, metalness: 0.2 }), q = positionGeometry.xz; // oil
    spots.colorNode = vec3(0.012, 0.011, 0.01); spots.opacityNode = smoothstep(0.62, 0.95, patches(q.mul(0.33)).mul(patches(q.mul(0.9).add(vec2(0.3, 0.1))).mul(0.5).add(0.6))).mul(float(0.34));
    const oil = new T.Mesh(new T.RingGeometry(HOLE + 0.1, 5.6, 48).rotateX(-Math.PI / 2), spots); oil.position.y = 0.016; oil.receiveShadow = true; scene.add(oil);
    const box = new T.Mesh(mergeGeometries([drum([[0, 0.02], [0.24, 0.02], [0.24, 0.62], [0, 0.62]], 24).translate(-4.5, 0, 5.2), drum([[0, 0.02], [0.24, 0.02], [0.24, 0.62], [0, 0.62]], 24).translate(-4.9, 0, 4.7)])!, k.orange); box.castShadow = box.receiveShadow = true; scene.add(box);
  }
}
