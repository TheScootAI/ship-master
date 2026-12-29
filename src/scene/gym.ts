import * as T from 'three/webgpu';
import { Fn, color, float, mix, positionGeometry, positionWorld, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COVERS, FLIGHT, type Missile, type PedalRun, type Throw } from '../game/pedal';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { BIKE, Face, Person } from './crew';
import { assemble, block, finish, kit, patches, plate, type Kit } from './gear';
import { smooth } from './planet';
import { Shield } from './shield';

const FOV = 25, PITCH = 0.1; // radians the camera looks down
const FRAME = { w: 3.78, low: -0.16, high: 4.86 };
const RELAY = new T.Vector3(1.02, 0, -0.35), HOLE = 0.6; // where the relay stands, and the tube it goes down
const RIDER = new T.Vector3(-0.42, 0, 0.05), TURN = -Math.PI / 2 - 0.36; // the bicycle, and how far it is turned to you
const DECK = 2.98, RAIL = -0.98, STAND = -1.22; // the walkway they throw things from
const WALL = -2.5;
const MIDDLE = 0.55, ROOM = 1.86; // how high the middle of the bubble is, and how wide it gets
const BIG = 1.4; // a wrench has to read on a phone
const GONE = 1.5; // seconds until something that bounced off is out of the picture

const lathe = (steps: [number, number][], sides = 36) => bare(new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides));
const bare = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
/** A round bar from one place to another. */
const bar = (a: number[], b: number[], r: number, sides = 12) => {
  const from = new T.Vector3(...a), way = new T.Vector3(...b).sub(from), g = bare(new T.CylinderGeometry(r, r, way.length(), sides));
  return g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.clone().normalize())).translate(from.x + way.x / 2, from.y + way.y / 2, from.z + way.z / 2);
};
const bend = (points: number[][], r: number, sides = 8, steps = 28) => bare(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), steps, r, sides));
const hoop = (r: number, thick: number, sides = 8) => bare(new T.TorusGeometry(r, thick, sides, 40).rotateY(Math.PI / 2));

/** Charging a shield by bicycle: the rider, the relay beside him, and the walkway full of people who want to know if it works. */
export class Gym {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 2, 60);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 2, 60);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 150 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private bike = new T.Group();
  private wheels: T.Group[] = [];
  private cranks = new T.Group();
  private feet: T.Group[] = [];
  private rider = new Person(1);
  private face = new Face(0x5a3a20);
  private crew: { who: Person; face: Face; side: -1 | 1 }[];
  private relay = new T.Group();
  private lamps: T.Mesh[] = [];
  private lit = [new T.MeshBasicMaterial({ color: new T.Color(3.2, 2, 0.45) }), new T.MeshStandardMaterial({ color: 0x2a2416, roughness: 0.4 })];
  private beam: T.Mesh;
  private beamUp = uniform(0);
  private age = uniform(0);
  private shield = new Shield();
  private glow = new T.PointLight(0xffb640, 0, 7, 1.4);
  private bang = new T.PointLight(0xff9a48, 0, 9, 1.2);
  private boom = uniform(9);
  private ball: T.Mesh;
  private smoke: T.Mesh;
  private blast = uniform(0);
  private sun = new T.DirectionalLight(0xfff0d8, 2.7);
  private missiles = new Map<Missile, T.Group[]>();
  private fuse = new T.Mesh(new T.PlaneGeometry(0.34, 0.34), new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false })); // the light on the grenade
  private run: PedalRun | null = null;
  private jolt = 0;
  private hits = new Set<number>(); // what has already hit something
  private where = new Map<number, { from: T.Vector3; at: T.Vector3 }>(); // where each was let go, and where it hit
  private painted = false;
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];

  constructor() {
    const { scene, sun } = this;
    scene.background = new T.Color(0x0b0e10);
    scene.fog = new T.Fog(0x0e1214, 13, 26);
    scene.environment = reflections(); scene.environmentIntensity = 0.75;
    scene.add(new T.HemisphereLight(0xc3d2d8, 0x3a2f22, 0.85));
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 3, bottom: -2.8, near: 2, far: 18 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.018; sun.shadow.radius = 2.5;
    sun.position.set(-3, 8.4, 6.4); sun.target.position.set(0, 1.9, 0);
    const back = new T.DirectionalLight(0x9fd4ff, 1.6); back.position.set(3, 5, -5);
    this.glow.position.set(0.35, 1.5, 0.25);
    scene.add(sun, sun.target, back, this.glow, this.bang);

    this.buildRoom();
    this.buildBike();
    this.buildRelay();
    this.rider.head.add(this.face.group);
    this.bike.add(this.rider.body);
    this.crew = ([-1, 1] as const).map((side) => {
      const who = new Person(side < 0 ? 0 : 3), face = new Face(side < 0 ? 0x17120f : 0xb8762c, false, side < 0 ? 0 : 3);
      who.head.add(face.group); who.body.position.set(side * 1.12, DECK, STAND);
      scene.add(who.body);
      return { who, face, side };
    });
    for (const [kind, n] of [['wrench', 5], ['boot', 3], ['toolbox', 2], ['grenade', 1]] as [Missile, number][]) this.missiles.set(kind, Array.from({ length: n }, () => { const g = missile(kind, this.kit); g.scale.setScalar(kind === 'grenade' ? 2 : BIG); g.visible = false; scene.add(g); return g; }));

    const red = uv().sub(0.5).length().mul(2);
    (this.fuse.material as T.MeshBasicNodeMaterial).colorNode = vec3(9, 0.7, 0.35).mul(smoothstep(0.3, 0.12, red)).add(vec3(1.6, 0.12, 0.06).mul(smoothstep(1, 0, red).pow(2)));
    this.fuse.renderOrder = 7; scene.add(this.fuse);

    // The light that comes out of the top of the relay.
    const ray = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), q = uv();
    const wisp = patches(vec2(q.x.mul(0.5).add(this.age.mul(0.21)), q.y.mul(0.9).sub(this.age.mul(0.9))));
    ray.colorNode = vec3(2.4, 1.5, 0.42).mul(smoothstep(0.5, 0, q.x.sub(0.5).abs()).pow(3).mul(0.55).add(smoothstep(0.12, 0, q.x.sub(0.5).add(wisp.sub(0.5).mul(0.16)).abs()).mul(1.3))).mul(smoothstep(1, 0.15, q.y)).mul(wisp.mul(0.8).add(0.45)).mul(this.beamUp);
    this.beam = new T.Mesh(new T.PlaneGeometry(0.5, 1).translate(0, 0.5, 0), ray); this.beam.renderOrder = 5;
    this.relay.add(this.beam);
    scene.add(this.shield.mesh);

    // A grenade: a white ball that turns to smoke.
    const fire = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), f = uv().sub(0.5).mul(2);
    const lump = patches(f.mul(0.5).add(vec2(0.3, this.boom.mul(-0.12)))).mul(0.6).add(patches(f.mul(1.2).add(this.boom.mul(0.15))).mul(0.4)), heat = this.boom.mul(-6.5).exp();
    fire.colorNode = vec3(0.19, 0.18, 0.17).mul(lump.mul(0.9).add(0.35)).add(vec3(9, 4.2, 1.1).mul(heat).mul(lump.add(0.4)));
    fire.opacityNode = smoothstep(1, 0.35, f.length().add(lump.oneMinus().mul(0.55))).mul(this.boom.mul(-1.9).exp()).mul(smoothstep(0, 0.02, this.boom));
    this.ball = new T.Mesh(new T.PlaneGeometry(1, 1), fire); this.ball.renderOrder = 9;
    const puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), since = this.blastAge, curl = patches(f.mul(vec2(0.5, 0.42)).add(vec2(0.2, since.mul(-0.22)))).mul(0.6).add(patches(f.mul(1.3).add(vec2(0, since.mul(-0.4)))).mul(0.4));
    puff.colorNode = vec3(0.34, 0.33, 0.31).mul(curl.mul(0.8).add(0.35)).add(vec3(1.7, 0.6, 0.14).mul(since.mul(-4).exp()));
    puff.opacityNode = smoothstep(1, 0.25, f.mul(vec2(1, 1.1)).length().add(curl.oneMinus().mul(0.5))).mul(smoothstep(0, 0.1, since)).mul(since.mul(-1.7).exp()).mul(0.95);
    this.smoke = new T.Mesh(new T.PlaneGeometry(1, 1), puff); this.smoke.renderOrder = 8;
    scene.add(this.ball, this.smoke);
  }
  private blastAge = uniform(0);

  private add(g: T.BufferGeometry, m: T.Material, to: T.Object3D, shade = true): T.Mesh { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = shade; to.add(o); return o; }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.96, 0]] as const).map(([c, a, share, slide]) => {
      const far = Math.max((FRAME.high - FRAME.low) / 2 / (half * share), FRAME.w / 2 / (half * a)), seen = 2 * half * far;
      c.aspect = a; c.updateProjectionMatrix();
      return { c, y: (FRAME.high + FRAME.low) / 2 - slide * seen, far };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void {
    for (const { c, y, far } of this.aims) { c.position.set(dx, y + Math.sin(PITCH) * far + dy, Math.cos(PITCH) * far); c.lookAt(dx * 0.4, y, 0); c.updateMatrixWorld(); }
  }

  update(run: PedalRun, dt: number, still: boolean): void {
    if (!this.painted) { this.painted = true; this.paint(); } // by now the lettering is there
    if (run !== this.run) { this.run = run; this.jolt = 0; this.hits.clear(); this.where.clear(); this.shield.forget(); this.boom.value = 9; }
    const t = run.time, { pace } = run;
    if (!still) this.age.value += dt;
    this.poseShield(run, dt, still);
    this.poseRider(run, t, still);
    for (const c of this.crew) this.poseCrew(run, c, t, still);
    this.scene.updateMatrixWorld();
    this.poseMissiles(run, t);
    this.boom.value = t - run.doneAt > 0 ? t - run.doneAt : 9;
    const b = this.boom.value;
    this.ball.visible = b < 3; this.ball.scale.setScalar(1.1 + 2.1 * (1 - Math.exp(-b * 9)) + b * 0.35); this.bang.intensity = b < 1.5 ? 110 * Math.exp(-b * 8) : 0;

    // The relay goes down its tube, and leaves the ship.
    const gone = Math.max(0, run.leaving), sunk = run.leaving > 0 ? gone ** 2 * 9 : 0;
    this.relay.position.set(RELAY.x, -sunk, RELAY.z); this.relay.visible = sunk < 9;
    this.blast.value = smooth(0, 0.08, gone) * Math.exp(-gone * 2.6); this.blastAge.value = gone;
    this.smoke.visible = gone > 0 && gone < 4; this.smoke.position.set(RELAY.x, 0.35 + gone, 0.35); this.smoke.scale.set(1.5 + gone * 1.8, 1.1 + gone * 1.9, 1);
    this.lamps.forEach((l, i) => { l.material = this.lit[run.charge * this.lamps.length > i + (i ? 0.5 : 0.02) ? 0 : 1]; });

    this.jolt = Math.max(0, this.jolt * Math.exp(-dt * 8));
    const shake = still ? 0 : this.jolt * 0.04 + 0.045 * this.blast.value + 0.004 * smooth(3, 8, pace);
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private poseShield(run: PedalRun, dt: number, still: boolean): void {
    const { shield } = this, { bubble: b, time: t } = run, popping = t - run.poppedAt, burst = popping < 0.5;
    const k = burst ? 0.92 : b, wide = Math.min(1, k) ** 0.62, sway = still ? 0 : 0.012 * Math.sin(t * 9) * (1 + 4 * run.heat) * wide;
    const r = (0.34 + (ROOM - 0.34) * wide) * (1 + sway + (burst ? 0.14 * popping / 0.5 : 0));
    shield.mesh.position.set(RELAY.x * (1 - wide) + 0.02 * wide, MIDDLE, RELAY.z * (1 - wide * 0.8));
    shield.mesh.scale.setScalar(r); shield.mesh.visible = burst || b > 0.01;
    shield.power.value = burst ? 1 : Math.min(1, b * 3); shield.heat.value = burst ? 1 : run.heat ** 1.4; shield.burst.value = burst ? Math.min(1, popping / 0.42) : 0;
    shield.update(dt, still);
    this.glow.intensity = burst ? 9 * (1 - popping * 2) : 3.4 * b; this.glow.color.setRGB(1, 0.66 - 0.4 * run.heat ** 1.4, 0.2 - 0.12 * run.heat);
    this.beamUp.value = run.phase === 'done' && run.leaving > -0.3 ? 0 : 0.12 + 0.88 * Math.min(1, run.pace / 3) * (burst ? 0.2 : 1);
    this.beam.position.y = 1.14; this.beam.scale.set(1, 0.35 + 1.05 * run.charge + 0.25 * b, 1);
  }

  private poseRider(run: PedalRun, t: number, still: boolean): void {
    const { rider, face, bike } = this, effort = smooth(1.5, 7.5, run.pace), hurt = Math.exp(-(t - run.hurtAt) * 3.2) * +(t > run.hurtAt), done = t - run.doneAt, spent = done > 0 ? smooth(0.45, 1.3, done) : 0, sooty = run.sooty && done > 0;
    rider.soot(sooty);
    rider.ride(run.crank, effort, sooty ? 0 : hurt, sooty ? spent * 0.25 : spent, still ? 0 : t);
    const hot = run.heat, near = run.phase === 'final', dread = near ? 1 : run.throws.some((m) => m.held === null) ? 0.6 : 0;
    if (sooty) face.set(0.12, 0.6, Math.sin(done * 7) > 0.85 ? 1 : 0);
    else if (hurt > 0.3) face.set(0.9, 1, 1);
    else if (done > 0) face.set(0.75, 0.2, spent > 0.6 ? 1 : 0);
    else if (t - run.poppedAt < 0.9) face.set(0.8, 1);
    else face.set(0.12 + 0.5 * effort + 0.25 * (still ? 0 : Math.sin(t * 7) * effort), dread ? dread : hot > 0.4 ? 0.9 : -0.7 * effort);
    bike.rotation.set(0, TURN, 0);
    bike.position.set(RIDER.x, 0, RIDER.z);
    this.cranks.rotation.x = -run.crank * Math.PI;
    this.feet.forEach((f) => { f.rotation.x = run.crank * Math.PI; });
    for (const w of this.wheels) w.rotation.x = -run.crank * Math.PI * 1.35;
  }

  /** Who throws this one, and how they stand while it goes on. */
  private poseCrew(run: PedalRun, { who, face, side }: (typeof this.crew)[0], t: number, still: boolean): void {
    const mine = run.throws.filter((m) => m.side === side), m = mine.find((q) => t < q.landsAt + 1.1) ?? null, done = t - run.doneAt, last = run.throws.at(-1), burnt = done > 0.02 && !!last?.held;
    who.body.rotation.y = Math.PI - side * 0.28;
    who.soot(burnt);
    who.head.scale.y = 1;
    if (burnt) { who.hurl(0, 0, 0.1 * Math.exp(-done * 4), 0); who.head.rotation.x += 0.24; who.head.rotation.z += side * 0.22; face.set(0.1, 0.8, Math.sin(done * 6 + side) > 0.8 ? 1 : 0); return; } // it came back
    if (done > 0) { if (still) who.hurl(0, 0, 0, 0); else who.cheer(t + side); face.set(0.8, -0.2); return; }
    if (run.phase === 'final' && last && last.side !== side) { who.hurl(0, 0, 0.65 * smooth(0.5, 1.4, t - last.windsAt), t); face.set(0.5, 1); return; } // that one knows what is coming
    if (!m || t < m.windsAt) { who.hurl(0, 0, 0, still ? 0 : t + side); const laugh = t - Math.max(run.hurtAt, run.poppedAt) < 1.4; face.set(laugh ? 0.7 + 0.3 * Math.sin(t * 22) : 0.1, -0.2); return; }
    const back = smooth(0, 0.6, (t - m.windsAt) / (m.leavesAt - m.windsAt)), through = smooth(0, 1, (t - m.leavesAt + 0.07) / 0.18), back2 = m.held && t > m.landsAt && m.id % 2 === 0 ? smooth(0.05, 0.3, t - m.landsAt) * (1 - smooth(0.75, 1.1, t - m.landsAt)) : 0; // it is coming back
    who.hurl(back, through * (1 - smooth(0.5, 0.9, t - m.leavesAt)), back2, t);
    face.set(back2 ? 0.9 : m.kind === 'grenade' ? 0.8 : 0.25 + 0.3 * through, back2 ? 1 : -0.8);
  }

  private headAt(): T.Vector3 { return this.rider.head.localToWorld(new T.Vector3(0, 0.2, 0)); }
  /** Where something thrown from here gets to: the bubble, or the head behind it. */
  private stops(run: PedalRun, from: T.Vector3): T.Vector3 {
    const head = this.headAt(), { position: c, scale: { x: r } } = this.shield.mesh;
    if (run.bubble < COVERS) return head;
    const way = head.clone().sub(from).normalize(), rel = from.clone().sub(c), b = rel.dot(way), d = b * b - rel.lengthSq() + r * r;
    return d < 0 || -b - Math.sqrt(d) < 0 ? head : from.clone().addScaledVector(way, -b - Math.sqrt(d));
  }

  private poseMissiles(run: PedalRun, t: number): void {
    const used = new Map<Missile, number>();
    for (const list of this.missiles.values()) for (const g of list) g.visible = false;
    for (const m of run.throws) {
      const list = this.missiles.get(m.kind)!, n = used.get(m.kind) ?? 0, g = list[n % list.length];
      if (t < m.windsAt + 0.12) continue;
      used.set(m.kind, n + 1);
      g.visible = this.fly(run, m, g, t);
    }
    const live = run.throws.at(-1), g = this.missiles.get('grenade')![0], left = live ? live.landsAt - t : 0;
    this.fuse.visible = g.visible && (left * left * 1.1 + left * 2.2) % 1 < 0.6; // faster and faster
    this.fuse.position.copy(g.position); this.fuse.position.z += 0.22;
  }
  /** Puts one thing where it is by now. False once it is out of sight. */
  private fly(run: PedalRun, m: Throw, g: T.Group, t: number): boolean {
    const { who } = this.crew[m.side < 0 ? 0 : 1], long = m.landsAt - m.leavesAt, spin = (chance(m.id + run.seed % 97) - 0.5) * 6 + 15;
    if (t < m.leavesAt) { who.grip.getWorldPosition(g.position); who.grip.getWorldQuaternion(g.quaternion); return true; }
    let w = this.where.get(m.id);
    if (!w) this.where.set(m.id, w = { from: who.grip.getWorldPosition(new T.Vector3()), at: new T.Vector3() });
    if (m.held === null) {
      const k = Math.min(1, (t - m.leavesAt) / long), end = this.stops(run, w.from);
      g.position.lerpVectors(w.from, end, k); g.position.y += (m.kind === 'grenade' ? 0.5 : 0.28) * 4 * k * (1 - k);
      g.rotation.set(0.3, 0.2, -m.side * k * spin * long / FLIGHT * 0.55);
      w.at.copy(end);
      return true;
    }
    if (!this.hits.has(m.id)) { // the moment it gets there
      this.hits.add(m.id);
      if (m.held) this.shield.struck(w.at, m.kind === 'grenade' ? 3 : m.kind === 'toolbox' ? 1.8 : 1.35);
      this.jolt = Math.max(this.jolt, m.kind === 'grenade' ? 2.6 : m.held ? 0.5 : 0.9);
      if (m.kind === 'grenade') { this.ball.position.copy(w.at).setZ(w.at.z + 0.35); this.bang.position.copy(w.at).setZ(w.at.z + 0.8); }
    }
    if (m.kind === 'grenade') return false;
    const s = t - m.landsAt;
    if (m.held) {
      if (s > GONE) return false;
      if (m.id % 2 === 0) { const k = s / 0.55; g.position.lerpVectors(w.at, w.from, Math.min(k, 1.6)); g.position.y += 0.35 * 4 * k * (1 - k) + 0.25 * k; g.position.z -= 0.5 * k; if (k > 1.6) return false; } // back to whoever threw it
      else g.position.set(w.at.x + m.side * 1.9 * s, w.at.y + 1.7 * s - 6 * s * s, w.at.z + 1.6 * s);
      g.rotation.z += 0.3 * m.side;
      return g.position.y > -1;
    }
    // Off his head, up, and onto the deck, where it stays.
    const rest = m.kind === 'boot' ? 0.06 : 0.04, far = m.side * -0.75 - 0.35 * chance(m.id * 7.7), up = 1.9, G = 9, down = (up + Math.sqrt(up * up + 2 * G * (w.at.y - rest))) / G, k = Math.min(1, s / down), hop = Math.max(0, Math.min(1, (s - down) / 0.22));
    g.position.set(w.at.x + far * (k + 0.12 * hop), Math.max(rest, w.at.y + up * s - (G / 2) * s * s) + (s > down ? 0.1 * 4 * hop * (1 - hop) : 0), w.at.z + (0.75 + 0.2 * chance(m.id)) * k);
    if (s < down) g.rotation.set(0.3, 0.2, s * 13 * m.side); else g.rotation.set(-Math.PI / 2 * +(m.kind !== 'boot' && m.kind !== 'toolbox'), 0, chance(m.id * 3.3) * 6 * +(m.kind === 'wrench'));
    return true;
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void { this.fuse.visible = this.smoke.visible = this.ball.visible = this.shield.mesh.visible = true; for (const l of this.missiles.values()) for (const g of l) g.visible = true; }

  /** Where his head is on the page. */
  headPage(): Point { const v = this.headAt(); v.y += 0.12; v.project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  private buildRoom(): void {
    const { scene, kit: k } = this, add = this.add.bind(this);
    const deck = new T.MeshStandardNodeMaterial(), q = positionGeometry.xy, d = q.sub(vec2(RELAY.x, -RELAY.z)).length();
    const dirt = patches(q.mul(0.34)), fine = patches(q.mul(2.1)), seam = (v: T.Node<'float'>, every: number) => smoothstep(0.006, 0.016, v.div(every).fract().sub(0.5).abs().mul(every)).oneMinus();
    const angle = q.y.add(RELAY.z).atan(q.x.sub(RELAY.x)).div(Math.PI * 2).mul(20).fract(), band = smoothstep(HOLE + 0.2, HOLE + 0.19, d).mul(smoothstep(HOLE + 0.06, HOLE + 0.07, d)).mul(smoothstep(0.12, 0.3, fine.add(dirt.mul(0.4))));
    const lines = seam(q.x.add(0.35), 1.3).max(seam(q.y.add(0.45), 1.3));
    deck.colorNode = Fn(() => mix(mix(color(0x3a4245), color(0x2a3134), dirt).mul(fine.mul(0.12).add(0.9)).mul(lines.mul(0.7).oneMinus()), mix(color(0x14130f), color(0xd2a21a), smoothstep(0.47, 0.53, angle)), band))();
    deck.roughnessNode = float(0.62).sub(dirt.mul(0.14)).add(band.mul(0.15)); deck.metalnessNode = float(0.3).mul(band.oneMinus());
    const s = new T.Shape([[-9, -12], [9, -12], [9, 4], [-9, 4]].map(([x, y]) => new T.Vector2(x, y)));
    s.holes.push(new T.Path(Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return new T.Vector2(RELAY.x + Math.cos(a) * HOLE, -RELAY.z + Math.sin(a) * HOLE); })));
    const floor = add(new T.ShapeGeometry(s), deck, scene); floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    const tube = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), y = positionWorld.y;
    tube.colorNode = vec3(0.03, 0.034, 0.036).add(vec3(1.5, 0.95, 0.25).mul(smoothstep(0.035, 0.02, y.div(0.5).fract().sub(0.5).abs().mul(0.5))).mul(0.6)).mul(smoothstep(-6, 0, y)).add(vec3(5, 1.5, 0.3).mul(this.blast).mul(smoothstep(-0.2, -3.4, y).add(0.008)));
    add(new T.CylinderGeometry(HOLE, HOLE, 7, 40, 1, true).translate(RELAY.x, -3.5, RELAY.z), tube, scene, false);
    add(lathe([[HOLE - 0.01, -0.08], [HOLE - 0.01, 0.025], [HOLE + 0.045, 0.025], [HOLE + 0.055, 0]], 48).translate(RELAY.x, 0, RELAY.z), k.steel, scene);

    const sheet = finish(0x55626a, { rough: 0.6, metal: 0.35, worn: 0.4 }), dark: T.BufferGeometry[] = [], mid: T.BufferGeometry[] = [], glow: T.BufferGeometry[] = [], steel: T.BufferGeometry[] = [], panels: T.BufferGeometry[] = [], yellow: T.BufferGeometry[] = [];
    for (let i = -3; i <= 3; i++) {
      const x = i * 2.1;
      panels.push(block(x, 2.75, WALL - 0.12, 1.94, 6.4, 0.1, 0.03));
      dark.push(block(x + 1.05, 2.7, WALL + 0.02, 0.15, 6.4, 0.3, 0.03));
      glow.push(block(x + 1.05, 1.9, WALL + 0.18, 0.026, 1.5, 0.02, 0.004), block(x + 1.05, 4.4, WALL + 0.18, 0.026, 1.5, 0.02, 0.004));
      for (let r = 0; r < 4; r++) mid.push(block(x, 0.42 + r * 0.09, WALL - 0.05, 1.7, 0.03, 0.05, 0.008));
    }
    dark.push(block(0, 0.12, WALL + 0.04, 18, 0.26, 0.3, 0.03));
    // The walkway: a grating, its edge, posts and two rails.
    dark.push(block(0, DECK - 0.1, -1.6, 14, 0.12, 1.5, 0.02)); mid.push(block(0, DECK - 0.09, -0.86, 14, 0.2, 0.05, 0.01)); yellow.push(block(0, DECK - 0.012, -0.83, 14, 0.03, 0.02, 0.004));
    for (let x = -6.3; x <= 6.4; x += 1.4) steel.push(bar([x, DECK, RAIL + 0.08], [x, DECK + 0.92, RAIL + 0.08], 0.022, 8));
    steel.push(bar([-7, DECK + 0.92, RAIL + 0.08], [7, DECK + 0.92, RAIL + 0.08], 0.028), bar([-7, DECK + 0.5, RAIL + 0.08], [7, DECK + 0.5, RAIL + 0.08], 0.017));
    for (const x of [-3.15, 3.15]) dark.push(block(x, 1.4, -1.5, 0.2, 3, 0.2, 0.03));
    for (const x of [-1.05, 1.05]) dark.push(plate([{ x: x - 0.04, y: DECK - 0.16 }, { x: x - 0.04, y: DECK - 0.62 }, { x: x + 0.04, y: DECK - 0.62 }, { x: x + 0.04, y: DECK - 0.16 }], 0.9, -1.98, 0.01));
    // What they brought: a bin with more of the same.
    dark.push(block(0, DECK + 0.2, -1.32, 0.66, 0.42, 0.4, 0.03)); mid.push(block(0, DECK + 0.4, -1.32, 0.72, 0.05, 0.46, 0.012));
    ([['wrench', -0.22, 0.5, 0.35], ['boot', 0.02, 0.48, 2.7], ['wrench', 0.12, 0.54, -0.2], ['wrench', 0.25, 0.47, -0.55]] as const).forEach(([kind, x, up, lean], i) => { const g = missile(kind, k); g.position.set(x, DECK + up, -1.32 + 0.04 * (i % 2)); g.rotation.set(0, 0.4 * (i - 1), lean); scene.add(g); });
    add(mergeGeometries(panels)!, sheet, scene, false);
    scene.add(assemble(k, { dark, mid, steel, yellow }));
    add(mergeGeometries(glow)!, new T.MeshBasicMaterial({ color: new T.Color(2, 1.45, 0.6) }), scene, false);
  }

  /** A bicycle that is not going anywhere: the front fork is bolted down, and the back wheel turns a dynamo. */
  private buildBike(): void {
    const { bike, kit: k } = this, { hips: [hy, hz], crank: [cy, cz], arm, bar: [by, bz], wide } = BIKE, R = 0.33, back = 0.47, front = -0.72, ax = 0.4;
    const yellow = [
      bar([0, cy, cz], [0, hy - 0.2, hz + 0.04], 0.021), bar([0, hy - 0.26, hz + 0.03], [0, by - 0.24, bz + 0.0], 0.02), bar([0, cy, cz], [0, by - 0.36, bz - 0.03], 0.024), bar([0, by - 0.4, bz - 0.04], [0, by - 0.17, bz + 0.015], 0.027),
      ...[-1, 1].flatMap((s) => [bar([s * 0.02, cy, cz], [s * 0.055, ax, back], 0.012), bar([s * 0.02, hy - 0.25, hz + 0.03], [s * 0.055, ax, back], 0.011), bar([s * 0.05, by - 0.42, bz - 0.045], [s * 0.05, ax, front], 0.014)]), block(0, by - 0.41, bz - 0.043, 0.13, 0.03, 0.04, 0.008),
    ];
    const steel = [
      bar([0, hy - 0.22, hz + 0.036], [0, hy - 0.09, hz + 0.06], 0.014), bar([0, by - 0.2, bz + 0.008], [0, by - 0.01, bz + 0.02], 0.016), bend([[-wide - 0.03, by, bz + 0.07], [-wide * 0.6, by - 0.005, bz + 0.015], [0, by - 0.01, bz + 0.012], [wide * 0.6, by - 0.005, bz + 0.015], [wide + 0.03, by, bz + 0.07]], 0.012), bar([-0.07, cy, cz], [0.07, cy, cz], 0.03),
      ...[ax].flatMap((y) => [back, front].map((z) => bar([-0.08, y, z], [0.08, y, z], 0.014))), bare(new T.SphereGeometry(0.028, 12, 8)).translate(0.1, by + 0.03, bz + 0.02),
    ];
    const rubber = [
      ...[-1, 1].map((s) => bar([s * (wide - 0.05), by + 0.0, bz + 0.045], [s * (wide + 0.05), by + 0.002, bz + 0.082], 0.019)),
      plate([{ x: -0.045, y: -0.16 }, { x: 0.045, y: -0.16 }, { x: 0.095, y: 0.09 }, { x: 0.07, y: 0.13 }, { x: -0.07, y: 0.13 }, { x: -0.095, y: 0.09 }], 0.05, 0, 0.02).rotateX(-Math.PI / 2).scale(1, 1, -1).rotateY(0).translate(0, hy - 0.075, hz + 0.05),
    ];
    // The stand, the roller under the back wheel, the dynamo and its cable.
    const dark = [block(0, 0.02, -0.1, 0.5, 0.04, 1.5, 0.01), ...[-1, 1].flatMap((s) => [bar([s * 0.1, ax, back], [s * 0.23, 0.03, back + 0.16], 0.018), bar([s * 0.1, ax, back], [s * 0.23, 0.03, back - 0.16], 0.018), bar([s * 0.075, ax, front], [s * 0.2, 0.03, front], 0.02)])];
    const mid = [bare(new T.CylinderGeometry(0.045, 0.045, 0.16, 16).rotateZ(Math.PI / 2)).translate(0, 0.07, back + 0.16), bare(new T.CylinderGeometry(0.09, 0.09, 0.2, 20).rotateZ(Math.PI / 2)).translate(0.2, 0.12, back + 0.16)];
    const copper = Array.from({ length: 4 }, (_, i) => bare(new T.TorusGeometry(0.092, 0.01, 6, 20).rotateY(Math.PI / 2)).translate(0.14 + i * 0.034, 0.12, back + 0.16));
    bike.add(assemble(k, { yellow, steel, rubber, dark, mid, copper }));
    // Wheels that turn.
    const spokes = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2, s = i % 2 ? 0.02 : -0.02; return bar([s, 0, 0], [0, Math.cos(a) * (R - 0.02), Math.sin(a) * (R - 0.02)], 0.0032, 5); });
    for (const z of [back, front]) {
      const w = assemble(k, { rubber: [hoop(R, 0.022)], steel: [hoop(R - 0.026, 0.011, 6), ...spokes.map((g) => g.clone()), bare(new T.CylinderGeometry(0.025, 0.025, 0.08, 12).rotateZ(Math.PI / 2))], orange: [0, 2.1, 4.2].map((a) => block(0, 0.17, 0, 0.012, 0.09, 0.035, 0.003).rotateX(a)) });
      w.position.set(0, ax, z); bike.add(w); this.wheels.push(w);
    }
    const { cranks } = this;
    cranks.position.set(0, cy, cz); bike.add(cranks);
    const teeth = Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return block(0, 0.098, 0, 0.008, 0.018, 0.013, 0.001).rotateX(a); });
    cranks.add(assemble(k, { steel: [bar([-0.055, 0, 0], [-0.055, arm, 0], 0.013, 8), bar([0.055, 0, 0], [0.055, -arm, 0], 0.013, 8), hoop(0.092, 0.006, 6).translate(0.038, 0, 0), ...teeth.map((g) => g.translate(0.038, 0, 0)), ...[0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2; return bar([0.038, 0, 0], [0.038, Math.cos(a) * 0.09, Math.sin(a) * 0.09], 0.008, 6); })] }));
    for (const s of [-1, 1]) { const f = assemble(k, { rubber: [block(0, 0, 0, 0.085, 0.022, 0.1, 0.006)] }); f.position.set(s * 0.1, -s * arm, 0); cranks.add(f); this.feet.push(f); }
    const chain = [bar([0.038, cy + 0.098, cz], [0.038, ax + 0.04, back], 0.006, 5), bar([0.038, cy - 0.098, cz], [0.038, ax - 0.04, back], 0.006, 5)];
    this.add(mergeGeometries(chain)!, k.dark, bike);
    this.scene.add(bike);
  }

  /** A dark drum in three steps on an eight-sided foot, full of fittings, with a mast of light on top. */
  private buildRelay(): void {
    const { relay } = this, k = { ...this.kit, dark: finish(0x15181a, { rough: 0.62, metal: 0.25, worn: 0.45 }), mid: finish(0x262a2b, { rough: 0.6, metal: 0.3, worn: 0.6 }) }, dark: T.BufferGeometry[] = [], mid: T.BufferGeometry[] = [], steel: T.BufferGeometry[] = [], brass: T.BufferGeometry[] = [];
    const eight = (r0: number, r1: number, h: number, y: number) => bare(new T.CylinderGeometry(r1, r0, h, 8)).rotateY(Math.PI / 8).translate(0, y, 0);
    mid.push(eight(0.57, 0.57, 0.07, 0.04), eight(0.55, 0.48, 0.07, 0.11)); steel.push(lathe([[0.4, 0.14], [0.42, 0.17], [0.38, 0.19], [0.3, 0.19]]));
    dark.push(lathe([[0, 0.16], [0.34, 0.16], [0.34, 0.24], [0.3, 0.27], [0.3, 0.52], [0.35, 0.55], [0.35, 0.62], [0.31, 0.65], [0.31, 0.82], [0.26, 0.86], [0.2, 0.87], [0.2, 0.98], [0.13, 1.02], [0.09, 1.03], [0.09, 1.1], [0.05, 1.1], [0, 1.02]], 24));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8, put = (g: T.BufferGeometry) => g.rotateY(a);
      mid.push(put(block(0, 0.4, 0.32, 0.13, 0.2, 0.09, 0.015)), put(block(0, 0.74, 0.32, 0.1, 0.13, 0.08, 0.012))); dark.push(put(block(0, 0.4, 0.37, 0.08, 0.13, 0.02, 0.006)), put(block(0, 0.92, 0.2, 0.06, 0.1, 0.06, 0.01)));
      steel.push(put(bar([0.1, 0.3, 0.31], [0.1, 0.6, 0.33], 0.012, 6))); if (i % 2) brass.push(put(lathe([[0, 0], [0.026, 0], [0.026, 0.09], [0.012, 0.12], [0, 0.12]], 10).translate(0, 0.6, 0.34)));
      dark.push(put(block(0, 0.09, 0.52, 0.2, 0.05, 0.05, 0.01)));
    }
    relay.add(assemble(k, { dark, mid, steel, brass }));
    // How much is in it: ten lamps up the front.
    this.add(block(0, 0.5, 0.41, 0.15, 0.68, 0.05, 0.015).rotateY(-0.12), k.black, relay);
    for (let i = 0; i < 10; i++) { const l = this.add(block(0, 0.215 + i * 0.0635, 0.44, 0.1, 0.042, 0.02, 0.006).rotateY(-0.12), this.lit[1], relay, false); this.lamps.push(l); }
    this.scene.add(relay);
    // The cable from the dynamo, which has seen better days.
    this.scene.add(assemble(k, { rubber: [bend([[-0.98, 0.1, 0.38], [-0.9, 0.03, 0.62], [-0.3, 0.025, 0.72], [0.2, 0.03, 0.5], [0.42, 0.03, 0.2], [0.6, 0.06, 0.02], [0.72, 0.16, -0.12]], 0.022, 8, 60)], yellow: [bare(new T.CylinderGeometry(0.036, 0.036, 0.09, 12).rotateZ(Math.PI / 2 - 0.6)).translate(0.62, 0.075, 0)] }));
  }

  /** The notices. */
  private paint(): void {
    const put = (m: T.Mesh, x: number, y: number, z: number, lean = 0) => { m.position.set(x, y, z); m.rotation.z = lean; this.scene.add(m); };
    const why = this.poster(); why.scale.setScalar(0.94); put(why, 0.42, 1.83, WALL + 0.02, 0.012);
    put(this.sign(1.5, 0.42, '#0000', '#7f8a8c', ['TEST BAY 4'], [0.34]), 0, 4.3, WALL + 0.0);
    put(this.sign(0.92, 0.5, '#f0c62a', '#17150f', ['SHIELD TESTS', 'PLEASE DO NOT', 'DUCK'], [0.115, 0.115, 0.17]), -1.62, 2.3, WALL + 0.02, -0.03);
    put(this.sign(0.86, 0.5, '#e8e2cf', '#17150f', ['SHIP POWER', 'NOT FOR SHIELDS'], [0.15, 0.115], '#b3261c'), -1.6, 1.7, WALL + 0.02, 0.025);
    put(this.sign(0.98, 0.2, '#1d2022', '#f0c62a', ['QUALITY CONTROL'], [0.13]), 0, DECK + 0.67, RAIL + 0.12);
    const slip = this.sign(0.3, 0.2, '#e8e2cf', '#17150f', ['RETURN', 'CHARGED'], [0.07, 0.07]); slip.rotation.set(-Math.PI / 2 + 0.25, 0, 0.1); slip.position.set(0.12, 0.075, 0.62); this.relay.add(slip);
  }
  private picture(w: number, h: number, draw: (g: CanvasRenderingContext2D, u: number) => void): T.Mesh {
    const c = document.createElement('canvas'), u = 320, g = c.getContext('2d')!;
    c.width = Math.round(w * u); c.height = Math.round(h * u);
    draw(g, u);
    for (let i = 0; i < 180; i++) { g.fillStyle = chance(i) > 0.5 ? '#00000010' : '#ffffff12'; const s = 4 + chance(i + 0.4) * 46; g.fillRect(chance(i + 0.1) * c.width, chance(i + 0.2) * c.height, s, s * 0.3); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, roughness: 0.75, transparent: true })); m.receiveShadow = true;
    return m;
  }
  private sign(w: number, h: number, paper: string, ink: string, lines: string[], sizes: number[], head?: string): T.Mesh {
    return this.picture(w, h, (g, u) => {
      g.fillStyle = paper; g.fillRect(0, 0, w * u, h * u); g.textAlign = 'center'; g.textBaseline = 'middle';
      const all = sizes.reduce((a, b) => a + b * 1.12, 0);
      let y = (h - all) / 2;
      if (paper === '#0000') { /* only the letters, sprayed on */ } else if (head) { g.fillStyle = head; g.fillRect(0, 0, w * u, (y + sizes[0] * 1.2) * u); } else { g.strokeStyle = ink; g.lineWidth = 0.014 * u; g.strokeRect(0.025 * u, 0.025 * u, (w - 0.05) * u, (h - 0.05) * u); }
      lines.forEach((l, i) => { g.fillStyle = head && !i ? '#fff6e6' : ink; g.font = `700 ${sizes[i] * u}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; g.fillText(l, (w * u) / 2, (y + sizes[i] * 0.6) * u, (w - 0.1) * u); y += sizes[i] * 1.12; });
    });
  }
  /** Why there is a bicycle here. */
  private poster(): T.Mesh {
    return this.picture(1.16, 1.62, (g, u) => {
      const W = 1.16 * u, H = 1.62 * u, mid = W / 2, font = (px: number) => { g.font = `700 ${px}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; };
      g.fillStyle = '#1c3566'; g.fillRect(0, 0, W, H);
      g.save(); g.translate(mid, 0.72 * u); for (let i = 0; i < 24; i += 2) { g.fillStyle = '#274684'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, H, (i / 24) * Math.PI * 2, ((i + 1) / 24) * Math.PI * 2); g.fill(); } g.restore();
      g.fillStyle = '#f3cf35'; g.beginPath(); g.arc(mid, 0.72 * u, 0.4 * u, 0, 7); g.fill();
      // One bicycle, one citizen, chin up.
      g.strokeStyle = g.fillStyle = '#14181c'; g.lineWidth = 0.024 * u; g.lineCap = g.lineJoin = 'round';
      const at = (x: number, y: number) => [mid + x * u, 0.72 * u + y * u] as const, line = (...p: [number, number][]) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(...at(x, y)) : g.moveTo(...at(x, y)))); g.stroke(); };
      for (const x of [-0.2, 0.2]) { g.beginPath(); g.arc(...at(x, 0.2), 0.12 * u, 0, 7); g.stroke(); }
      line([-0.2, 0.2], [-0.02, 0.2], [0.13, 0], [-0.09, 0.02], [-0.2, 0.2]); line([-0.02, 0.2], [-0.11, -0.03]); line([0.2, 0.2], [0.13, -0.05], [0.18, -0.07]);
      g.lineWidth = 0.05 * u; line([-0.1, -0.06], [0.05, 0.05], [0, 0.22]); line([-0.1, -0.06], [0.0, -0.24], [0.16, -0.08]); g.beginPath(); g.arc(...at(0.05, -0.33), 0.055 * u, 0, 7); g.fill();
      g.textAlign = 'center'; g.fillStyle = '#f7f1dc'; font(0.17 * u); g.fillText('LIBERTY', mid, 0.21 * u, W * 0.9); font(0.17 * u); g.fillText('HAS LEGS', mid, 1.36 * u, W * 0.9); g.fillStyle = '#f3cf35'; font(0.095 * u); g.fillText('USE THEM', mid, 1.5 * u, W * 0.9);
    });
  }
}

function missile(kind: Missile, k: Kit): T.Group {
  const o = (l: number[][]) => l.map(([x, y]) => ({ x, y }));
  if (kind === 'wrench') return assemble(k, { orange: [block(0, -0.03, 0, 0.066, 0.24, 0.04, 0.01)], steel: [block(0, 0, 0, 0.055, 0.34, 0.03, 0.008), plate(o([[-0.03, 0.14], [0.03, 0.14], [0.085, 0.2], [0.08, 0.29], [0.035, 0.3], [0.035, 0.225], [-0.035, 0.225], [-0.035, 0.3], [-0.08, 0.29], [-0.085, 0.2]]), 0.045, 0, 0.008), bare(new T.TorusGeometry(0.05, 0.022, 8, 18)).translate(0, -0.2, 0)] });
  if (kind === 'boot') return assemble(k, { rubber: [plate(o([[-0.07, -0.09], [0.17, -0.09], [0.18, -0.04], [0.14, 0.01], [0.055, 0.035], [0.05, 0.2], [-0.075, 0.2]]), 0.11, 0, 0.035)], black: [plate(o([[-0.08, -0.115], [0.185, -0.115], [0.185, -0.08], [-0.08, -0.08]]), 0.12, 0, 0.008)], mustard: [block(-0.01, 0.17, 0, 0.14, 0.025, 0.12, 0.005)] });
  if (kind === 'toolbox') return assemble(k, { orange: [block(0, -0.02, 0, 0.42, 0.2, 0.19, 0.02), plate(o([[-0.2, 0.085], [0.2, 0.085], [0.15, 0.14], [-0.15, 0.14]]), 0.18, 0, 0.012)], steel: [bend([[-0.1, 0.14, 0], [-0.09, 0.21, 0], [0.09, 0.21, 0], [0.1, 0.14, 0]], 0.012, 8, 16), ...[-0.12, 0.12].map((x) => block(x, 0.075, 0.1, 0.045, 0.06, 0.02, 0.004))], dark: [block(0, 0.08, 0, 0.43, 0.014, 0.2, 0.003)] });
  return assemble(k, { olive: [lathe([[0, -0.09], [0.05, -0.085], [0.068, -0.04], [0.068, 0.03], [0.05, 0.07], [0.028, 0.08]], 18)], orange: [lathe([[0.0685, -0.012], [0.0695, 0.012]], 18)], steel: [lathe([[0.028, 0.075], [0.028, 0.115], [0, 0.12]], 12), block(0.045, 0.06, 0, 0.018, 0.12, 0.025, 0.004)] });
}
