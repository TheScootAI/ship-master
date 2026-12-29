import * as T from 'three/webgpu';
import { Fn, float, mix, normalGeometry, positionGeometry, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { Point } from '../game/parts';
import { airtime, VOLUNTEERS, type Flight, type FlingRun, type Tank } from '../game/fling';
import { reflections } from './contact';
import { Face, HANG, Person } from './crew';
import { drum, Emplacement, rod, Shaft } from './emplacement';
import { ball, bare, chance, Puffs } from './fillings';
import { assemble, block, kit, plate, stencil } from './gear';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

const WIDE = 0.2; // half of the angle that has to fit across, in radians
const EYE = { y: 5.5, z: 7.5, down: 0.31 }; // the camera, and how far it looks down
const HOLE = 1.24, SIDE = 4.9, END = -35, HIGH = 6.4;
const STAND = 1.95; // where on the barrel they stand
const TANK = { w: 3, h: 2.05 };
const FOLDS = 1.7; // seconds after the call until the gun starts to fold up
const SKIPS = 0.7; // seconds until the next one is on the barrel
const HAIR = [0x5a3a20, 0x17120f, 0x7a3b1d, 0x2c2622, 0x3d3a36];
const COLORS = [0xd8431f, 0x2f7fd0, 0xe0b21c, 0x4a9a3c, 0xd9dcd2]; // of the helmets

/** The outline of a tank from ahead, as somebody with a saw and an hour would cut it out. */
const OUTLINE: Point[] = [[-1.5, 0], [-0.98, 0], [-0.94, 0.3], [0.94, 0.3], [0.98, 0], [1.5, 0], [1.5, 0.98], [1.4, 1.1], [1.0, 1.12], [0.9, 1.24], [0.62, 1.28], [0.72, 1.52], [0.6, 1.82], [0.34, 1.92], [0.3, 2.05], [-0.1, 2.05], [-0.14, 1.92], [-0.6, 1.82], [-0.72, 1.52], [-0.62, 1.28], [-0.9, 1.24], [-1.0, 1.12], [-1.4, 1.1], [-1.5, 0.98]].map(([x, y]) => ({ x, y }));

interface Ply { rig: T.Group; board: T.Mesh; hole: { value: number }; open: { value: number } }
interface One { body: T.Group; person: Person; face: Face }

/** The long hall where the crew flings each other off an anti-tank gun, until somebody needs it. */
export class Gallery {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(40, 1, 0.5, 90);
  readonly monitorCamera = new T.PerspectiveCamera(40, 0.82 / 0.56, 0.5, 90);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private gun = new Emplacement('antitank', this.kit);
  private shaft = new Shaft(HOLE, this.kit);
  private crew: One[] = [];
  private plies: Ply[] = [];
  private shown = new Map<number, Ply>();
  private dots: T.InstancedMesh;
  private ring: T.Mesh;
  private good = uniform(0);
  private chips: Bits; private puffs = new Puffs(60);
  /** The alarm: two lamps beside the sign, and what they do to the hall. */
  private alarm = uniform(0); private red = new T.PointLight(0xff2a12, 0, 26, 1.1);
  private run: FlingRun | null = null;
  private last = 0;
  private done = new Set<number>();
  private bounce = { tip: 0, v: 0 };
  private jolt = 0;
  private ready = false;
  private tilts: { c: T.PerspectiveCamera; tilt: number }[] = [];

  constructor() {
    const { scene, kit: k } = this;
    scene.background = new T.Color(0x0b1013); scene.fog = new T.Fog(0x10181c, 22, 62);
    scene.environment = reflections(); scene.environmentIntensity = 0.65;
    scene.add(new T.HemisphereLight(0xbfd2dc, 0x3a3026, 0.81));
    const sun = new T.DirectionalLight(0xffeed4, 3.1);
    sun.position.set(-7, 15, -4); sun.target.position.set(0, 0, -14);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 22, bottom: -20, near: 1, far: 34 }); sun.shadow.camera.up.set(0, 0, -1);
    const back = new T.DirectionalLight(0xffe2b8, 1.1); back.position.set(3, 5, 9); // for the backs of whoever is about to leave
    this.red.position.set(0, 5.2, -7); scene.add(sun, sun.target, back, this.red);
    this.buildHall();
    scene.add(this.shaft.group, this.gun.group);
    this.gun.cradle.add(assemble(k, { mustard: [block(0, 0.125, -STAND, 0.62, 0.035, 0.26, 0.006)], dark: [-0.07, 0.07].map((z) => block(0, 0.02, -STAND + z, 0.2, 0.2, 0.03, 0.006)) })); // a plank, strapped on, because the barrel is round
    for (let i = 0; i < VOLUNTEERS; i++) {
      const person = new Person(i), face = new Face(HAIR[i], i % 2 === 1, i % 4); person.head.add(face.group); person.bare();
      const shell = new T.MeshStandardMaterial({ color: COLORS[i], roughness: 0.28, metalness: 0.1 }), add = (g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g, m); o.castShadow = true; person.head.add(o); };
      add(bare(new T.SphereGeometry(0.142, 24, 12, 0, Math.PI * 2, 0, 1.75).scale(0.95, 1.02, 1.1)).translate(0, 0.128, 0.008), shell); add(block(0, 0.13, -0.15, 0.2, 0.014, 0.08, 0.004), shell); add(block(0, 0.272, 0.01, 0.045, 0.012, 0.2, 0.004), k.black);
      const body = new T.Group(); body.rotation.order = 'YXZ'; body.add(person.body); scene.add(body); this.crew.push({ body, person, face });
    }
    const paint = this.paintTank(), cut = this.paintHole();
    for (let i = 0; i < 5; i++) this.plies.push(this.ply(paint, cut));

    this.dots = new T.InstancedMesh(ball(0.075, 0, 0, 0, 1, 1, 1, 10), new T.MeshBasicMaterial({ color: new T.Color(2.4, 1.75, 0.4), fog: false }), 22); this.dots.frustumCulled = false; scene.add(this.dots);
    const mark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide }), r = uv().sub(0.5).length().mul(2);
    mark.colorNode = mix(vec3(2.6, 1.8, 0.4), vec3(0.5, 2.6, 0.45), this.good); mark.opacityNode = smoothstep(1, 0.95, r).mul(smoothstep(0.78, 0.84, r)).add(smoothstep(0.2, 0.14, r)).mul(0.95);
    this.ring = new T.Mesh(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mark); this.ring.renderOrder = 6; scene.add(this.ring);
    this.chips = new Bits(new T.BoxGeometry(0.34, 0.03, 0.09), new T.MeshStandardMaterial({ color: 0xc99a5c, roughness: 0.9 }), 120, (o, b) => { o.rotation.set(b.vy ? b.spin * b.age : 0, b.x * 7, b.vy ? b.spin * b.age * 0.7 : 0); });
    this.chips.mesh.castShadow = true; scene.add(this.chips.mesh, this.puffs.mesh);
  }

  private ply(paint: T.Texture, cut: T.Texture): Ply {
    const { kit: k } = this, rig = new T.Group(), hole = uniform(0), open = uniform(0), m = new T.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: T.DoubleSide, alphaTest: 0.5 }), p = positionGeometry;
    const at = vec2(p.x.div(TANK.w).add(0.5), p.y.div(TANK.h)), front = normalGeometry.z.greaterThan(0.5), grain = texture(paint, vec2(at.x.mul(0.1), at.y)).g;
    const through = Fn(() => { const q = vec2(p.x.sub(hole).div(1.9).add(0.5), p.y.sub(0.02).div(1.9)).toVar(), in1 = q.x.greaterThan(0).and(q.x.lessThan(1)).and(q.y.greaterThan(0)).and(q.y.lessThan(1)); return in1.select(texture(cut, q).r, 0).mul(open); })();
    m.colorNode = mix(vec3(0.5, 0.31, 0.14).mul(grain.mul(0.2).add(0.9)), texture(paint, at).rgb, front.select(float(1), float(0))).mul(mix(float(1), float(0.55), smoothstep(0.15, 0.5, through))) as never;
    m.opacityNode = through.greaterThan(0.5).select(float(0), float(1)) as never;
    const board = new T.Mesh(plate(OUTLINE, 0.06, 0, 0.004), m); board.castShadow = board.receiveShadow = true;
    const props = assemble(k, { mustard: [-0.9, 0.9].flatMap((x) => [rod([x, 1.0, -0.04], [x, 0.03, -0.75], 0.028, 6), block(x, 0.03, -0.4, 0.07, 0.05, 0.8, 0.005)]) });
    rig.add(board, props); rig.visible = false; this.scene.add(rig);
    return { rig, board, hole, open };
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear;
    this.tilts = ([[this.camera, w / h, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0]] as const).map(([c, a, slide]) => {
      const open = Math.max(0.35, (h - top - bottom) / h), half = Math.max(Math.atan(Math.tan(WIDE) / a), Math.atan(Math.tan(0.29) / (c === this.camera ? open : 1)));
      c.aspect = a; c.fov = (half * 360) / Math.PI; c.updateProjectionMatrix();
      return { c, tilt: EYE.down + Math.atan(2 * slide * Math.tan(half)) };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void { for (const { c, tilt } of this.tilts) { c.position.set(dx, EYE.y + dy, EYE.z); c.rotation.set(-tilt, 0, 0); c.updateMatrixWorld(); } }
  /** Where a place in the hall is on the page: meters to the right, up, and away from the gun. */
  toPage(x: number, y: number, z: number): Point { const v = new T.Vector3(x, y, -z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: FlingRun, dt: number, still: boolean): void {
    if (!this.ready) this.letter();
    const t = run.time;
    if (run !== this.run) {
      this.run = run; this.last = t; this.done.clear(); this.bounce = { tip: 0, v: 0 }; this.jolt = 0;
      for (const p of this.shown.values()) p.rig.visible = false; this.shown.clear(); this.chips.clear(); this.puffs.clear();
    }
    const step = Math.min(0.1, Math.max(0, t - this.last)), over = t - run.doneAt; this.last = t;

    // The gun bends down as it is pulled, and springs back up.
    const { bounce: b } = this, since = t - run.flungAt;
    const early = t < run.before.at, pull = early ? smooth(0, run.before.at * 0.8, t) * 0.45 : run.pull;
    if (run.held || early) { b.tip += (0.1 - 0.42 * pull - b.tip) * (1 - Math.exp(-step * 30)); b.v = 0; }
    else { if (since < step + 0.02 && since >= 0 && b.v < 8) { b.v = 15; this.jolt = 1; } for (let i = 0; i < 4; i++) { b.v += ((0.1 - b.tip) * 420 - b.v * 7.5) * (step / 4); b.tip += b.v * (step / 4); } }
    const folds = smooth(FOLDS, FOLDS + 0.9, over), tip = b.tip * (1 - folds) + 1.36 * folds, sunk = this.shaft.update(run.leaving, this.camera);
    this.gun.group.position.y = -sunk; this.gun.group.visible = sunk < 13;
    this.gun.pose((run.held ? run.turn : run.turn * Math.exp(-Math.max(0, since) * 4)) * (1 - folds), Math.max(-0.4, Math.min(1.4, tip)), step);

    this.scene.updateMatrixWorld();
    const siren = over > 0 ? (still ? 0.7 : 0.35 + 0.65 * Math.max(0, Math.sin(over * 10))) * (1 - 0.75 * smooth(3.4, 4.2, over)) : 0; this.alarm.value = siren; this.red.intensity = 70 * siren;
    for (const f of [run.before, ...run.flights]) if (t >= f.lands && !this.done.has(f.id)) { this.done.add(f.id); if (t < f.lands + 0.5) this.crash(f, still); }
    this.poseTanks(run, t, still);
    this.crew.forEach((o, i) => this.poseOne(run, o, i, t, still));
    this.poseAim(run, t);
    this.chips.update(step, 9, 0.03); this.puffs.update(step);
    this.jolt *= Math.exp(-step * 9);
    const shake = still ? 0 : this.jolt * 0.03 + 0.06 * this.shaft.shakes;
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  /** Where the feet are of whoever stands on the barrel. */
  private perch(folds: number): T.Vector3 { return this.gun.cradle.localToWorld(new T.Vector3(0, 0.15 * (1 - folds), -STAND - 0.45 * folds)); }
  /** On the way from the barrel to where they come down, `k` 0 to 1. */
  private arc(x: number, z: number, k: number): T.Vector3 {
    const from = new T.Vector3(Math.sin(this.run!.turn) * 2.1, 1.65, -2.1), far = Math.hypot(x, z), top = 0.7 + far * 0.085;
    return new T.Vector3(from.x + (x - from.x) * k, from.y + (0.35 - from.y) * k + 4 * top * k * (1 - k), from.z + (-z - from.z) * k);
  }

  private crash(f: Flight, still: boolean): void {
    this.jolt = f.tank ? 1.3 : 0.7;
    if (!f.tank) { for (let i = 0; i < 9; i++) this.puffs.add(f.x + (chance(i) - 0.5) * 1.4, 0.15, -f.z + chance(i + 4) * 0.5, (chance(i + 2) - 0.5) * 2.4, 0.4, 0.8 + chance(i) * 0.6, 0.9, [0.55, 0.53, 0.48, 0.4]); return; }
    for (let i = 0; i < (still ? 6 : 30); i++) this.chips.add({ x: f.x + (chance(i) - 0.5) * 0.9, y: 0.4 + chance(i + 9) * 1.3, z: -f.z - 0.2, vx: (chance(i + 3) - 0.5) * 7, vy: 1 + chance(i + 5) * 5, vz: -1 - chance(i + 7) * 7 + 5 * +(i % 4 === 0), life: 60, size: 0.4 + chance(i + 11) * 0.9, spin: 8 + chance(i) * 9 });
    for (let i = 0; i < 7; i++) this.puffs.add(f.x + (chance(i) - 0.5) * 1.2, 0.5 + chance(i + 6), -f.z + 0.3, (chance(i + 2) - 0.5) * 2, 0.5, 0.8, 0.8, [0.78, 0.62, 0.42, 0.34]);
  }

  private poseTanks(run: FlingRun, t: number, still: boolean): void {
    for (const q of run.tanks) {
      const since = q.downAt === null ? -1 : t - q.downAt; let p = this.shown.get(q.id);
      if (since > 2.6) { if (p) { p.rig.visible = false; this.plies.push(p); this.shown.delete(q.id); } continue; }
      if (!p) { p = this.plies.pop(); if (!p) continue; this.shown.set(q.id, p); p.open.value = 0; }
      const up = t - q.upAt, rise = Math.min(1, up / 0.4), wobble = still ? 0 : 0.12 * Math.sin((up - 0.4) * 17) * Math.exp(-Math.max(0, up - 0.4) * 5) * +(up > 0.4);
      const k = Math.max(0, since - 0.12), fall = Math.min(1, (k * k) / 0.16), hop = k > 0.4 ? 0.1 * Math.abs(Math.sin((k - 0.4) * 12)) * Math.exp(-(k - 0.4) * 7) : 0, tremble = since > 0 && since < 0.5 && !still ? 0.05 * Math.sin(since * 70) : 0;
      p.rig.visible = true; p.rig.position.set(q.x, since > 2 ? -(since - 2) * 0.3 : 0, -q.z);
      p.rig.rotation.set(-(Math.PI / 2) * (1 - rise * rise * (3 - 2 * rise)) + wobble - (Math.PI / 2 - 0.05) * fall + hop, 0, q.speed && since < 0 && !still ? 0.025 * Math.sin(t * 11 + q.id) : tremble); // they drive as well as they are painted
      p.hole.value = q.hole; p.open.value = q.downAt === null ? 0 : 1;
    }
  }

  private poseAim(run: FlingRun, t: number): void {
    const on = run.held && run.loaded && run.pull > 0.06, { shows } = run.rules, m = new T.Matrix4(), { x, z } = run.spot, much = shows === 'all' ? 1 : shows === 'spot' ? 0.3 : 0.34; let n = 0;
    if (on) for (let i = 1; i <= 21; i++) { const k = i / 21; if (k > much) break; const at = this.arc(x, z, k), s = (0.8 + 0.055 * -at.z) * (shows === 'all' ? 1 : 1 - (k / much) * 0.45); m.makeScale(s, s, s).setPosition(at); this.dots.setMatrixAt(n++, m); }
    this.dots.count = n; this.dots.instanceMatrix.needsUpdate = true;
    this.ring.visible = on && shows !== 'start';
    if (this.ring.visible) {
      const [wide, deep] = run.rules.near, soon = t + airtime(Math.hypot(x, z)), hit = run.standing.some((q) => Math.abs(this.ahead(q, soon) - x) < wide && Math.abs(q.z - z) < deep);
      this.ring.position.set(x, 0.05, -z); this.ring.scale.set(0.95, 1, 1.5); this.good.value = +(hit && (shows === 'all' || !run.standing.some((q) => q.speed))); // with ones that drive, it does not tell you how far to lead
    }
  }
  private ahead(q: Tank, at: number): number { return q.speed ? q.home + q.swing * Math.sin(q.from + ((at - q.upAt) * q.speed) / q.swing) : q.x; }

  /** Where they wait: beside the gun, one behind the other, on the right. */
  private place(n: number): T.Vector3 { return new T.Vector3(1.42 + 0.12 * (n % 2), 0, -3.5 + n * 0.74); }

  private poseOne(run: FlingRun, { body, person: p, face }: One, i: number, t: number, still: boolean): void {
    const flown = [run.before, ...run.flights].filter((f) => f.who === i).at(-1), next = run.next === i, over = t - run.doneAt, s = still ? i : t + i * 1.9;
    body.visible = true; body.rotation.set(0, 0, 0); p.body.position.set(0, 0, 0);
    if (flown && t < flown.at) { const pull = smooth(0, run.before.at * 0.8, t) * 0.45; body.position.copy(this.perch(0)); p.balance(s, 0.15 + pull, 0.34 * pull); face.set(0.6, 1, 0); return; } // the first one, before anybody looked
    if (flown && t < flown.lands) return this.flying(run, flown, body, p, face, t, still);
    if (next) { // up there
      const k = Math.min(1, (t - run.flungAt) / SKIPS), on = this.perch(smooth(FOLDS, FOLDS + 0.9, over)), gone = run.leaving;
      if (gone > -0.02) return this.left(body, p, face, gone, t);
      const from = this.place(0), e = smooth(0, 1, k); body.position.lerpVectors(from, on, e); body.position.y += 1.5 * 4 * e * (1 - e) * 0.5;
      body.rotation.y = 0; if (k <= 0) { body.position.copy(from); p.watch(s, 0.8, 0); face.set(0.3, 0.4); return; }
      if (k < 1) { p.leap(Math.min(0.95, k)); face.set(0.3, 0.2); return; }
      if (over > 0.2) { body.rotation.y = Math.PI * smooth(0.35, 0.6, over); if (over < 0.45) p.watch(0, 0, 0); else p.hail(); face.set(over < 0.6 ? 1 : 0.35, over < 0.6 ? 1 : -0.4, 0); return; } // on duty the whole time
      p.balance(s, 0.15 + 0.85 * run.pull, 0.34 * run.pull); body.rotation.x = run.held ? -0.1 * run.pull : 0; face.set(0.15 + 0.8 * run.pull, 1, 0); return;
    }
    // In line, or on the way back to it.
    const n = (i - run.next + VOLUNTEERS) % VOLUNTEERS - 1, moved = smooth(0.1, 0.6, t - run.flungAt), spot = this.place(n + 1 - moved);
    if (flown) {
      const k = t - flown.lands - 1.15, far = flown.z + (flown.tank ? 2.4 : 1.1);
      if (k < 0) return this.lying(flown, body, p, face, t);
      // Back along the wall, at a trot.
      const from = new T.Vector3(flown.x, 0, -far), side = new T.Vector3(3.6, 0, -far + 3), l1 = from.distanceTo(side), l2 = side.distanceTo(spot), walked = k * 6.2;
      if (walked < l1 + l2) { const a = walked < l1 ? from : side, z = walked < l1 ? side : spot, q = walked < l1 ? walked / l1 : (walked - l1) / l2; body.position.lerpVectors(a, z, q); body.rotation.y = Math.atan2(-(z.x - a.x), -(z.z - a.z)); p.sprint(walked * 2.1); face.set(0.4, -0.2); return; }
    }
    body.position.copy(spot);
    if (over > 0) { // caught, and then very busy
      const own = over - 0.12 * n; body.rotation.y = 0.15 + (Math.PI * 0.94 - 0.15) * smooth(0.3, 0.55, own); if (own < 0.5) p.watch(0, 0, 0); else p.hail();
      const peeks = run.leaving > 0.9; p.head.rotation.y = peeks ? 0.55 : 0; face.set(own < 0.6 || peeks ? 0.95 : 0.3, own < 0.6 ? 1 : -0.4); return;
    }
    const last = run.flights.at(-1) ?? run.before, up = last.at < t && t < last.lands, hit = (last.tank || last === run.before) && t > last.lands && t < last.lands + 0.9;
    body.rotation.y = 0.15; if (hit && !still) p.cheer(s, 2.2); else p.watch(s, up ? 0.8 : 0, 0); p.head.rotation.set(up ? 0.2 : 0, up ? 0.2 : 0.25 * Math.sin(s * 0.7), 0); face.set(0.2, 0.5);
  }
  private flying(run: FlingRun, f: Flight, body: T.Group, p: Person, face: Face, t: number, still: boolean): void {
    const all = f.lands - f.at, k = (t - f.at) / all, was = run.turn; run.turn = Math.atan2(f.x, f.z);
    const at = this.arc(f.x, f.z, k), soon = this.arc(f.x, f.z, Math.min(1, k + 0.02)), way = soon.sub(at); run.turn = was;
    // Head first and arms ahead, or over and over: everybody has their own style.
    const spins = f.id % 3 === 1 && !still, pitch = Math.atan2(way.y, Math.hypot(way.x, way.z)), lean = spins ? -k * Math.PI * 4 - 1.2 : -Math.PI / 2 * smooth(0, 0.14, k) + pitch * smooth(0, 0.14, k);
    body.position.copy(at); body.rotation.set(lean, -Math.atan2(f.x, f.z), f.id % 3 === 2 && !still ? k * Math.PI * 4 : 0); p.body.position.set(0, -0.95, 0); body.position.y += 0.95 * (1 - smooth(0, 0.14, k));
    if (spins) p.flail(t); else p.fly(0.5, true);
    if (!spins) p.head.rotation.x = 0.9;
    face.set(1, 1, 0);
  }
  /** Flat on the floor, with a slide first. */
  private lying(f: Flight, body: T.Group, p: Person, face: Face, t: number): void {
    const k = t - f.lands, far = f.tank ? 2.4 : 1.1, e = 1 - Math.exp(-k * 6), up = smooth(0.8, 1.15, k), turn = Math.atan2(f.x, f.z);
    body.position.set(f.x + Math.sin(turn) * far * e, 0.17 * (1 - up) + (f.tank ? 0.5 * Math.max(0, 1 - k * 4) : 0.18 * Math.max(0, 1 - k * 5)), -(f.z + far * e)); body.rotation.set((-Math.PI / 2) * (1 - up), -turn, 0);
    p.body.position.set(0, -0.9 * (1 - up), 0); p.sprawl(t); face.set(0.7, 0.8, k < 0.7 ? 1 : 0);
  }
  /** The gun has gone, and one of them has not noticed yet. Then the edge of the hole is just near enough. */
  private left(body: T.Group, p: Person, face: Face, gone: number, t: number): void {
    const top = 3.62, hangs = 0.62, k = Math.max(0, gone - hangs), y = top - 4.9 * k * k, rim = -HOLE + 0.13, deep = -0.03 - HANG;
    face.set(gone < 0.3 ? 0.2 : 1, 1, 0);
    if (y > deep) { body.position.set(0, y, -0.74 + (rim + 0.74) * Math.min(1, k * 1.4)); body.rotation.y = Math.PI; if (gone < 0.5) p.hail(); else p.flail(t); return; }
    body.position.set(0, deep, rim); body.rotation.y = Math.PI; p.dangle(t);
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const p of this.plies) p.rig.visible = true; this.ring.visible = true; this.dots.count = 3; this.shaft.show();
    this.puffs.add(0, 1, 0, 0, 0, 1, 1, [0.5, 0.5, 0.5, 0.5]); this.puffs.update(0.01); this.run = null; queueMicrotask(() => { for (const p of this.plies) p.rig.visible = false; });
  }

  private letter(): void {
    this.ready = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z: number, flat = false) => { const m = stencil(text, w, h, ink); m.position.set(x, y, z); if (flat) m.rotation.x = -Math.PI / 2; this.scene.add(m); return m; };
    say('DO NOT STAND', 2.45, 0.42, '#17150f', 0, 4.98, -9.43); say('ON THE GUN', 2.1, 0.42, '#17150f', 0, 4.56, -9.43);
    for (const m of [10, 15, 20, 25, 30]) say(String(m), 1.1, 1.0 + m * 0.06, '#d8dccf', -SIDE + 1.1, 0.02, -m + 0.1, true);
  }

  private paintTank(): T.Texture {
    const c = document.createElement('canvas'), W = 768, H = 525, g = c.getContext('2d')!, X = (x: number) => (x / TANK.w + 0.5) * W, Y = (y: number) => H - (y / TANK.h) * H; c.width = W; c.height = H;
    const box = (x0: number, y0: number, x1: number, y1: number, ink: string) => { g.fillStyle = ink; g.fillRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1)); }, poly = (ink: string, ...p: number[][]) => { g.fillStyle = ink; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.fill(); }, dot = (x: number, y: number, r: number, ink: string) => { g.fillStyle = ink; g.beginPath(); g.arc(X(x), Y(y), (r / TANK.w) * W, 0, 7); g.fill(); };
    g.fillStyle = '#3c4347'; g.fillRect(0, 0, W, H);
    for (const s of [-1, 1]) { box(Math.min(s * 0.98, s * 1.5), 0, Math.max(s * 0.98, s * 1.5), 1.12, '#1c2022'); for (let i = 0; i < 8; i++) box(Math.min(s * 1.02, s * 1.46), 0.03 + i * 0.135, Math.max(s * 1.02, s * 1.46), 0.12 + i * 0.135, i % 2 ? '#33393c' : '#2a3033'); }
    poly('#4d565a', [-0.94, 0.32], [0.94, 0.32], [0.86, 0.72], [-0.86, 0.72]); poly('#626c70', [-0.86, 0.74], [0.86, 0.74], [0.94, 1.1], [-0.94, 1.1]);
    poly('#8f2219', [-0.94, 1.0], [-0.52, 1.0], [-0.46, 1.1], [-0.94, 1.1]); poly('#8f2219', [0.94, 1.0], [0.52, 1.0], [0.46, 1.1], [0.94, 1.1]);
    poly('#59636a', [-0.6, 1.28], [0.6, 1.28], [0.7, 1.52], [0.58, 1.8], [-0.58, 1.8], [-0.7, 1.52]); poly('#a02a1e', [-0.7, 1.52], [-0.58, 1.8], [-0.34, 1.8], [-0.42, 1.4], [-0.64, 1.38]); poly('#a02a1e', [0.7, 1.52], [0.58, 1.8], [0.34, 1.8], [0.42, 1.4], [0.64, 1.38]);
    dot(0, 1.5, 0.21, '#22282a'); dot(0, 1.5, 0.15, '#6d777b'); dot(0, 1.5, 0.095, '#0b0d0e'); box(-0.32, 1.83, 0.28, 2.05, '#3a4145'); for (const x of [-0.16, 0.12]) { dot(x, 1.93, 0.06, '#ff5a2e'); dot(x, 1.93, 0.028, '#ffd9a0'); }
    // A skull, by somebody who had one described to them.
    dot(0, 0.94, 0.13, '#d8d3bf'); box(-0.07, 0.75, 0.07, 0.87, '#d8d3bf'); for (const x of [-0.05, 0.05]) dot(x, 0.94, 0.036, '#22282a'); for (const x of [-0.035, 0, 0.035]) box(x - 0.006, 0.75, x + 0.006, 0.83, '#22282a');
    g.strokeStyle = '#1a1e20'; g.lineWidth = 5; for (const y of [0.32, 0.73, 1.11]) { g.beginPath(); g.moveTo(X(-0.94), Y(y)); g.lineTo(X(0.94), Y(y)); g.stroke(); }
    for (let i = 0; i < 26; i++) dot(-0.86 + (i % 13) * 0.143, i < 13 ? 0.4 : 1.04, 0.013, '#23292b');
    for (let i = 0; i < 240; i++) { g.globalAlpha = 0.07 + 0.14 * chance(i + 0.7); g.fillStyle = i % 3 ? '#000' : '#d6b483'; g.fillRect(chance(i) * W, chance(i + 0.3) * H, 30 + 160 * chance(i + 0.5), 1 + 3 * chance(i + 0.9)); } // the grain shows through
    g.globalAlpha = 1; g.strokeStyle = '#b98a50'; g.lineJoin = 'round'; for (let i = 0; i < OUTLINE.length; i++) { const a = OUTLINE[i], b = OUTLINE[(i + 1) % OUTLINE.length]; g.lineWidth = 9 + 9 * chance(i * 1.7); g.beginPath(); g.moveTo(X(a.x), Y(a.y)); g.lineTo(X(b.x), Y(b.y)); g.stroke(); } // and they did not paint up to the edge
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  /** Arms out, legs apart: what is missing afterwards. */
  private paintHole(): T.Texture {
    const c = document.createElement('canvas'), N = 256, g = c.getContext('2d', { willReadFrequently: true })!; c.width = c.height = N; g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    const line = (w: number, ...p: number[][]) => { g.lineWidth = w; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    g.beginPath(); g.ellipse(128, 42, 23, 27, 0, 0, 7); g.fill(); line(16, [128, 60], [128, 80]); line(50, [128, 100], [128, 140]); line(21, [112, 92], [70, 70], [38, 34]); line(21, [144, 92], [186, 70], [218, 34]); line(27, [118, 150], [96, 196], [84, 232]); line(27, [138, 150], [160, 196], [172, 232]); line(20, [84, 236], [66, 238]); line(20, [172, 236], [190, 238]);
    for (let i = 0; i < 60; i++) { const a = chance(i) * 6.28, x = chance(i + 0.2) * N, y = chance(i + 0.4) * N; if (g.getImageData(x | 0, y | 0, 1, 1).data[0] > 200) line(3, [x, y], [x + Math.cos(a) * 26, y + Math.sin(a) * 26]); } // splintered
    const t = new T.CanvasTexture(c); t.anisotropy = 4; return t;
  }

  private buildHall(): void {
    const { scene, kit: k } = this, b = new Batch(), W = SIDE;
    const floor = new T.Shape([[-W, -8], [W, -8], [W, -END], [-W, -END]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(0, 0, HOLE, 0, Math.PI * 2, true); floor.holes.push(hole);
    b.add({ hex: 0x535d60, tile: 'floor', rough: 0.55, metal: 0.35, scale: 1.7 }, bare(new T.ShapeGeometry(floor, 40).rotateX(-Math.PI / 2)));
    const line = (x: number, z: number, w: number, d: number) => bare(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2)).translate(x, 0.012, z);
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.7, scale: 0.5 }, bare(new T.RingGeometry(HOLE + 0.12, HOLE + 0.32, 64).rotateX(-Math.PI / 2)).translate(0, 0.01, 0), line(0, -5.6, 2 * W, 0.22));
    b.add({ hex: 0xb9beb2, rough: 0.8, metal: 0 }, ...[10, 15, 20, 25, 30].flatMap((m) => [line(0.6, -m - 1.4, 2 * W - 2.4, 0.07)]), line(-W + 0.55, -20, 0.06, 30), line(W - 0.55, -20, 0.06, 30));
    // Rails the tanks slide on.
    b.add({ hex: 0x15191b, rough: 0.8, metal: 0.3 }, ...[10, 15, 20, 25, 29].map((m) => line(0, -m, 2 * W - 1.2, 0.16)));
    for (const s of [-1, 1]) {
      b.add({ hex: 0x5d696e, tile: 'wall', rough: 0.7, metal: 0.2, scale: 1.6 }, block(s * (W + 0.15), HIGH / 2, -14, 0.3, HIGH, 46, 0.04));
      b.add({ hex: 0x2a3236, rough: 0.5, metal: 0.5 }, ...Array.from({ length: 9 }, (_, i) => block(s * (W - 0.12), HIGH / 2, 2 - i * 4.6, 0.3, HIGH, 0.4, 0.04)), block(s * (W - 0.06), 0.2, -14, 0.2, 0.4, 46, 0.03));
      b.add({ hex: 0xffe9c4, glow: 6 }, ...Array.from({ length: 8 }, (_, i) => block(s * (W - 0.03), 3.1, -0.3 - i * 4.6, 0.04, 0.12, 2.4, 0.01)));
      b.add({ hex: 0x59646a, rough: 0.4, metal: 0.7 }, rod([s * (W - 0.12), 4.3, 8], [s * (W - 0.12), 4.3, END], 0.07), rod([s * (W - 0.12), 4.52, 8], [s * (W - 0.12), 4.52, END], 0.045));
    }
    // The ceiling's beams, with a lamp on each, and what hangs there for everybody to read.
    b.add({ hex: 0x1b2124, rough: 0.7, metal: 0.3 }, ...Array.from({ length: 8 }, (_, i) => block(0, HIGH - 0.1, -2.6 - i * 4.6, 2 * W, 0.4, 0.4, 0.04)), block(0, HIGH + 0.25, -14, 2 * W, 0.2, 46, 0.02));
    b.add({ hex: 0xffe9c4, glow: 5 }, ...Array.from({ length: 8 }, (_, i) => block(0, HIGH - 0.32, -2.6 - i * 4.6, 2.6, 0.05, 0.16, 0.01)));
    b.add({ hex: 0xe0b21c, rough: 0.6, metal: 0.1 }, block(0, 4.76, -9.5, 2.8, 1.02, 0.08, 0.02)); b.add({ hex: 0x17150f, rough: 0.8 }, block(0, 5.22, -9.45, 2.66, 0.028, 0.02, 0.004), block(0, 4.3, -9.45, 2.66, 0.028, 0.02, 0.004));
    const bulb = new T.MeshBasicNodeMaterial(); bulb.colorNode = mix(vec3(0.2, 0.012, 0.008), vec3(7, 0.55, 0.2), this.alarm);
    const halo = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }); halo.colorNode = vec3(1.7, 0.12, 0.04).mul(smoothstep(0.5, 0, uv().sub(0.5).length()).pow(2)).mul(this.alarm);
    for (const s of [-1, 1]) { b.add({ hex: 0x23282b, rough: 0.6, metal: 0.4 }, block(s * 1.68, 4.55, -9.5, 0.3, 0.12, 0.3, 0.02), block(s * 1.5, 4.55, -9.52, 0.3, 0.06, 0.06, 0.01)); const l = new T.Mesh(drum([[0, 0], [0.12, 0], [0.12, 0.2], [0.08, 0.28], [0, 0.3]], 20).translate(s * 1.68, 4.61, -9.5), bulb), g = new T.Mesh(new T.PlaneGeometry(2.6, 2.6), halo); g.position.set(s * 1.68, 4.75, -9.3); g.renderOrder = 7; scene.add(l, g); }
    b.add({ hex: 0x8d969a, rough: 0.4, metal: 0.8 }, rod([-1.2, 5.2, -9.5], [-1.2, HIGH, -9.5], 0.02, 6), rod([1.2, 5.2, -9.5], [1.2, HIGH, -9.5], 0.02, 6));
    // The end of it: a wall, and every mattress on the ship.
    b.add({ hex: 0x4c575c, tile: 'wall', rough: 0.7, metal: 0.2, scale: 1.8 }, block(0, HIGH / 2, END, 2 * W, HIGH, 0.4, 0.04));
    [0x8a4a36, 0x55674f, 0x8b8674, 0x3f5a78].forEach((hex, i) => b.add({ hex, tile: 'cloth', rough: 0.95, metal: 0, scale: 0.8 }, ...Array.from({ length: 4 }, (_, j) => block(-3.6 + ((i * 2.4 + j * 2.1) % 7.4), 0.22 + ((i + j) % 4) * 0.42, END + 1.1 + 0.25 * chance(i * 4 + j), 2.1, 0.38, 1.3, 0.12))));
    // Crates and rolls along the walls.
    b.add({ hex: 0x7d5a22, rough: 0.85, metal: 0.05, tile: 'cloth' }, block(-W + 0.75, 0.45, -7.4, 0.9, 0.9, 0.9, 0.03), block(-W + 0.7, 1.15, -7.5, 0.7, 0.5, 0.7, 0.03), block(-W + 0.7, 0.35, -12.6, 0.8, 0.7, 0.9, 0.03));
    const all = new T.Mesh(b.build(), coating(false)); all.receiveShadow = true; scene.add(all);
    // Tanks for tomorrow, stacked against the wall.
    const spare = new T.Mesh(plate(OUTLINE, 0.06, 0, 0.004), new T.MeshStandardMaterial({ color: 0xb58a52, roughness: 0.9 })); for (let i = 0; i < 3; i++) { const o = spare.clone(); o.position.set(-W + 0.5 + i * 0.16, 0, -17.4 - i * 0.2); o.rotation.set(0, Math.PI / 2 - 0.12, 0); o.rotateX(-0.2); o.castShadow = true; scene.add(o); }
    scene.add(assemble(k, { orange: [drum([[0, 0.02], [0.24, 0.02], [0.24, 0.62], [0, 0.62]], 24).translate(-1.55, 0, -0.9)] }));
  }
}
