import * as T from 'three/webgpu';
import { Fn, positionGeometry, smoothstep, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DAZED, near, PLUG, RAISES, REACH, SPOTS, START, type DodgeRun } from '../game/dodge';
import { Autocannon, AXIS, BARREL } from './autocannon';
import { reflections } from './contact';
import { BELLY, Face, Person } from './crew';
import { drum, rod, Shaft } from './emplacement';
import { bare, bend, chance } from './fillings';
import { assemble, block, finish, kit, patches, plate, stencil } from './gear';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Bits, type Bit } from './range';

const FOV = 27, PITCH = 0.52; // radians the camera looks down
const HOLE = 1.16, WALL = -6.2, SIDE = 3.75;
/** What the camera shows at each switch: how wide, in meters, around which place on the floor, and from how far to the right. The last one is from the side, or the barrel would hide him. */
const VIEWS = [{ w: 4.9, z: 0.3, turn: 0 }, { w: 4.3, z: 0.2, turn: 0 }, { w: 3.8, z: 0.1, turn: 0 }, { w: 4.6, z: 0.4, turn: 0.45 }];
/** Where the three switches are, and which hand throws them. */
const BOXES = [{ x: 0.57, z: SPOTS[0] - 0.26, hand: 1, says: 'OFF' }, { x: -0.57, z: SPOTS[1] - 0.26, hand: 0, says: 'REALLY OFF' }, { x: 0.56, z: SPOTS[2] - 0.3, hand: 1, says: 'OFF. HONEST.' }] as const;
const TOP = 0.9; // of a switch, over the floor
const CHIEF = new T.Vector3(-2.15, 0, -2.95), POST = new T.Vector3(-2.72, 0, -2.75), OTHER = new T.Vector3(2.45, 0, -2.8);
const LAMPS = { sun: 3.5, sky: 0.72, back: 1.1, room: 0.8, fill: 1.1 };

/** Where an Autocannon Sentry that has lost its mind goes around and around, and one crewman has to get to its switches. */
export class TestBay {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 3, 70);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 3, 70);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  readonly gun = new Autocannon(this.kit);
  private lift = new T.Group(); // the gun, the plate it stands on and its own switch: they leave together
  private shaft = new Shaft(HOLE, this.kit);
  private sky = new T.HemisphereLight(0xb9cdd6, 0x3a2f22, LAMPS.sky);
  private sun = new T.DirectionalLight(0xffeed6, LAMPS.sun);
  private fill = new T.DirectionalLight(0xdfe8ea, LAMPS.fill);
  private back = new T.DirectionalLight(0x8fc4e8, LAMPS.back);
  private alarm = new T.PointLight(0xff3418, 0, 16, 1.1);
  private flash = new T.PointLight(0xffb25c, 0, 9, 1.3);
  private tubes = new T.MeshBasicMaterial({ color: new T.Color(6, 5.3, 4.2) });
  private reds = new T.MeshBasicMaterial({ color: new T.Color(0.25, 0.02, 0.01) });
  private man = new Person(1); private face = new Face(0x5a3a20);
  private chief = new Person(0); private brow = new Face(0x8d8a84, true, 0);
  private other = new Person(3); private eyes = new Face(0x17120f, false, 3);
  private cap: T.Mesh; private capAt = -1; private capFrom = new T.Vector3(); private capWay = 1;
  private stars = new T.Group();
  private plug: T.Group;
  private buttons: T.Mesh[] = []; private strips: T.Mesh[] = []; private signs: T.Object3D[] = [];
  private flame: T.Mesh;
  private tracers: Bits; private sparks: Bits; private cases: Bits;
  private run: DodgeRun | null = null;
  private last = 0; private fired = 0; private stride = 0; private jolt = 0; private dark = 0; private hitFrom = new T.Vector3();
  private view = { ...VIEWS[0] }; private ready = false;

  constructor() {
    const { scene, kit: k, sun, back, man, chief, other, gun } = this;
    scene.background = new T.Color(0x07090a); scene.fog = new T.Fog(0x0b0f11, 26, 48);
    scene.environment = reflections();
    // Nearly from above, so that the shadow of the barrel sweeps over the floor right under it.
    sun.position.set(-2.6, 12.5, 3.6); sun.target.position.set(0, 0, -0.4);
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -4.6, right: 4.6, top: 7, bottom: -6.4, near: 2, far: 22 });
    back.position.set(4, 6, -9); this.fill.position.set(2.5, 3.5, 9); this.alarm.position.set(0, 3.4, -2.2);
    scene.add(this.sky, sun, sun.target, back, this.fill, this.alarm, this.flash);

    this.buildRoom();
    const plates = new Batch(); // what the gun stands on
    plates.add({ hex: 0x3b4447, tile: 'tread', rough: 0.5, metal: 0.55, scale: 0.7 }, bare(new T.CircleGeometry(HOLE - 0.02, 48).rotateX(-Math.PI / 2)).translate(0, 0.004, 0));
    plates.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.65, scale: 0.4 }, bare(new T.RingGeometry(HOLE - 0.14, HOLE - 0.03, 56).rotateX(-Math.PI / 2)).translate(0, 0.008, 0));
    const floor = new T.Mesh(plates.build(), coating(false)); floor.receiveShadow = true;
    this.lift.add(gun.group, floor); scene.add(this.shaft.group, this.lift);
    BOXES.forEach((b, i) => this.buildSwitch(i, i === 2 ? this.lift : scene, b.x, b.z));

    man.head.add(this.face.group); chief.head.add(this.brow.group); other.head.add(this.eyes.group);
    chief.wear({ suit: { hex: 0x54606a, rough: 0.9 } });
    chief.body.position.copy(CHIEF); chief.body.rotation.y = Math.PI - 0.35; other.body.position.copy(OTHER); other.body.rotation.y = Math.PI + 0.55;
    scene.add(man.body, chief.body, other.body);
    this.cap = man.spare(); this.cap.visible = false; scene.add(this.cap);
    const star = plate(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.045 : 0.105; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }), 0.03, 0, 0.01), gold = new T.MeshBasicMaterial({ color: new T.Color(2.6, 1.8, 0.35) });
    for (let i = 0; i < 5; i++) this.stars.add(new T.Mesh(star, gold));
    scene.add(this.stars);
    // The plug, as big as a fist, with a bit of its cable.
    this.plug = assemble(k, { orange: [block(0, 0, 0, 0.13, 0.13, 0.12, 0.02)], dark: [block(0, 0, 0.08, 0.09, 0.09, 0.06, 0.015)], brass: [block(-0.03, 0, -0.09, 0.016, 0.045, 0.08, 0.003), block(0.03, 0, -0.09, 0.016, 0.045, 0.08, 0.003)], rubber: [bend([[0, 0, 0.1], [0, -0.03, 0.22], [0.02, -0.3, 0.3], [0.05, -0.62, 0.26]], 0.024, 7, 14)] });
    scene.add(this.plug);

    const burn = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    burn.colorNode = Fn(() => { const p = uv().sub(0.5).mul(2), d = p.length(), a = p.y.atan(p.x), rays = a.mul(5).sin().mul(0.5).add(0.5).pow(3).mul(0.6).add(a.mul(3).add(1).sin().mul(0.18)).add(0.3); return vec3(3.6, 1.7, 0.46).mul(smoothstep(rays, 0, d.mul(1.9)).pow(1.6)).add(vec3(4.4, 3.8, 2.8).mul(smoothstep(0.2, 0.01, d))); })();
    this.flame = new T.Mesh(new T.PlaneGeometry(1, 1), burn); this.flame.visible = false; this.flame.renderOrder = 9; scene.add(this.flame);
    const hot = new T.MeshBasicMaterial({ color: new T.Color(5, 2.5, 0.6), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), along = new T.Vector3(), X = new T.Vector3(1, 0, 0);
    const streak = (o: T.Object3D, b: Bit) => { along.set(b.vx, b.vy, b.vz); const v = along.length(); if (v > 0.01) o.quaternion.setFromUnitVectors(X, along.divideScalar(v)); return v; };
    this.tracers = new Bits(new T.CylinderGeometry(0.05, 0.01, 1.3, 6).rotateZ(-Math.PI / 2), hot, 8, (o, b) => { streak(o, b); });
    this.sparks = new Bits(new T.BoxGeometry(1, 0.03, 0.03), hot, 90, (o, b) => { const v = streak(o, b), q = 1 - b.age / b.life; o.scale.set(b.size * (0.06 + v * 0.04) * q, q, q); });
    this.cases = new Bits(new T.CylinderGeometry(0.03, 0.036, 0.24, 9).rotateZ(Math.PI / 2), k.brass, 60, (o, b) => { o.rotation.set(0, b.spin * b.age + b.life, b.vy ? b.spin * b.age * 1.3 : 0); });
    for (const b of [this.tracers, this.sparks, this.cases]) { b.mesh.receiveShadow = b.mesh.castShadow = b === this.cases; scene.add(b.mesh); }
  }

  /** A post with a red button on top, and what it says on the front. */
  private buildSwitch(i: number, to: T.Object3D, x: number, z: number): void {
    const { kit: k } = this, rig = new T.Group(), tilt = -0.5;
    rig.position.set(x, 0, z); rig.rotation.y = -Math.sign(x) * 0.12;
    rig.add(assemble(k, {
      dark: [block(0, 0.03, 0, 0.34, 0.06, 0.28, 0.01), block(0, 0.36, -0.02, 0.11, 0.66, 0.11, 0.015)],
      yellow: [block(0, TOP - 0.1, -0.02, 0.27, 0.14, 0.25, 0.02)], steel: [drum([[0, TOP - 0.03], [0.1, TOP - 0.03], [0.1, TOP - 0.005], [0, TOP - 0.005]], 24).translate(0, 0, -0.02)],
      black: [block(0, 0, 0, 0.64, 0.3, 0.035, 0.01).rotateX(tilt).translate(0, 0.66, 0.1)],
      rubber: [bend([[0.03, 0.3, -0.06], [0.08, 0.06, -0.14], [0.1, 0.025, -0.24], [i === 2 ? 0.05 : -x * 0.3, 0.025, i === 2 ? -0.3 : -0.55]], 0.016, 6, 14)],
    }));
    const red = new T.Mesh(drum([[0, TOP - 0.01], [0.075, TOP - 0.01], [0.075, TOP + 0.03], [0.055, TOP + 0.045], [0, TOP + 0.05]], 24).translate(0, 0, -0.02), finish(0xd01f12, { rough: 0.35, metal: 0, worn: 0.1, glow: 0.35 })); red.castShadow = true; rig.add(red); this.buttons.push(red);
    const strip = new T.Mesh(new T.PlaneGeometry(0.54, 0.055).translate(0.27, 0, 0), new T.MeshBasicMaterial({ color: new T.Color(0.35, 2.2, 0.3) })); strip.rotation.x = tilt; strip.position.set(-0.27, 0.66 - 0.095 * Math.cos(tilt) + 0.0, 0.1 + 0.022 - 0.095 * Math.sin(tilt)); rig.add(strip); this.strips.push(strip);
    const sign = new T.Group(); sign.rotation.x = tilt; sign.position.set(0, 0.66 + 0.008, 0.1 + 0.018); rig.add(sign); this.signs.push(sign);
    to.add(rig);
  }

  resize(w: number, h: number): void { this.size = { w, h }; this.look(0, 0); }
  private look(dx: number, dy: number): void {
    const { w, h } = this.size, { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h), { w: wide, z, turn } = this.view, Y = new T.Vector3(0, 1, 0);
    const up = new T.Vector3(0, Math.cos(PITCH), -Math.sin(PITCH)).applyAxisAngle(Y, turn), out = new T.Vector3(0, Math.sin(PITCH), Math.cos(PITCH)).applyAxisAngle(Y, turn), to = new T.Vector3();
    for (const [c, a, share, slide] of [[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const) {
      const far = Math.max(wide / 2 / (half * a), (wide * 1.12) / 2 / (half * share)), seen = 2 * half * far;
      if (c.aspect !== a) { c.aspect = a; c.updateProjectionMatrix(); }
      to.set(dx, 0.75, z).addScaledVector(up, dy - slide * seen); c.position.copy(to).addScaledVector(out, far); c.lookAt(to); c.updateMatrixWorld();
    }
  }

  /** Where a place in the room is on the page. */
  toPage(x: number, y: number, z: number): { x: number; y: number } { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: DodgeRun, dt: number, still: boolean): void {
    void dt;
    if (!this.ready) this.letter();
    const { gun } = this, t = run.time;
    if (run !== this.run) {
      this.run = run; this.last = t; this.fired = run.rounds; this.stride = 0; this.jolt = 0; this.dark = 0; this.capAt = -1; this.cap.visible = false; this.man.hat(true); this.view = { ...VIEWS[0] };
      for (const b of [this.tracers, this.sparks, this.cases]) b.clear();
    }
    const step = Math.min(0.5, Math.max(0, t - this.last)), done = t - run.doneAt; this.last = t;

    // Closer, as he gets closer.
    const goal = VIEWS[run.phase === 'done' ? 3 : run.switches], ease = 1 - Math.exp(-step * 1.6);
    this.view.w += (goal.w - this.view.w) * ease; this.view.z += (goal.z - this.view.z) * ease; this.view.turn += (goal.turn - this.view.turn) * ease;

    const groan = t - run.groansAt, shiver = still || groan > 0.9 || run.phase !== 'go' ? 0 : 0.012 * Math.sin(t * 83);
    gun.pose(run.angle + shiver, (Math.PI / 2) * smooth(0, RAISES, run.raising), step);
    const sunk = this.shaft.update(run.leaving, this.camera); this.lift.position.y = -sunk; this.lift.visible = sunk < 11;

    this.dark += (+run.dark - this.dark) * (1 - Math.exp(-step * (run.dark ? 22 : 7)));
    const on = 1 - this.dark, pulse = still ? 0.8 : 0.72 + 0.28 * Math.sin(t * 6);
    this.sun.intensity = LAMPS.sun * (0.1 + 0.9 * on); this.sky.intensity = LAMPS.sky * (0.75 + 0.25 * on); this.fill.intensity = LAMPS.fill * (0.4 + 0.6 * on); this.back.intensity = LAMPS.back * (1.8 - 0.8 * on); this.scene.environmentIntensity = LAMPS.room * (0.3 + 0.7 * on);
    this.alarm.intensity = 32 * this.dark * pulse; this.tubes.color.setRGB(6, 5.3, 4.2).multiplyScalar(0.02 + 0.98 * on); this.reds.color.setRGB(7, 0.5, 0.2).multiplyScalar(0.04 + this.dark * pulse);

    BOXES.forEach((_, i) => {
      const thrown = run.switches > i, now = run.switches === i && run.working;
      this.buttons[i].position.y = now || (thrown && t - run.clickAt < 0.15 && run.switches === i + 1) ? -0.028 : 0;
      this.strips[i].scale.x = Math.max(0.001, thrown ? 1 : run.switches === i ? run.work : 0);
    });
    this.poseMan(run, t, step, done, still);
    this.poseCrew(run, t, done, still);
    this.scene.updateMatrixWorld();
    this.shoot(run, t, step, still);
    this.tracers.update(step, 0); this.sparks.update(step, 9); this.cases.update(step, 9, 0.034);

    if (run.phase === 'ride' && t - run.hitAt < 0.05) this.jolt = 1;
    if (run.phase === 'done' && !run.late && Math.abs(done - run.ends.bonks) < 0.03) this.jolt = 0.7;
    this.jolt *= Math.exp(-step * 9);
    const shake = still ? 0 : this.jolt * 0.035 + 0.07 * this.shaft.shakes;
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private poseMan(run: DodgeRun, t: number, step: number, done: number, still: boolean): void {
    const { man, face } = this, { body } = man, { low } = run; body.rotation.order = 'YXZ';
    const landed = t - run.dropAt, s = Math.sign(run.speed || 1);
    if (run.phase === 'ride') {
      if (t - run.hitAt < 0.03) this.hitFrom.copy(body.position);
      const a = run.angle, r = Math.max(run.far, 1.15), k = smooth(0, 0.11, t - run.hitAt), d = new T.Vector3(Math.cos(a) * s, 0, -Math.sin(a) * s);
      man.drape(1, still ? 0 : t);
      body.position.set(Math.sin(a) * r, AXIS + BARREL + 0.06 - BELLY, Math.cos(a) * r).addScaledVector(d, 0.1); body.position.lerpVectors(this.hitFrom, body.position.clone(), k);
      body.rotation.set(0, Math.atan2(d.x, d.z) * k, 0);
      face.set(0.95, 0.9, 0); this.halo(0, t, still); return;
    }
    body.rotation.set(0, 0, 0); body.position.set(0, 0, run.far);
    if (landed >= 0 && landed < DAZED + 0.05 && run.phase === 'go') { // on the floor, where it let go of him
      const fall = smooth(0, 0.2, landed), up = smooth(DAZED - 0.28, DAZED, landed);
      if (up < 0.5) { man.pratfall(t); body.position.y = (1 - fall) * 0.55 + 0.1 * up; body.position.z -= (1 - fall) * 0.8; } else man.duck(1 - 0.2 * (up - 0.5), t);
      face.set(0.45, 0.6, Math.sin(t * 9) > 0.2 ? 1 : 0.2); this.halo(1 - up, t, still); return;
    }
    if (run.phase === 'done') { this.poseEnd(run, t, done, still); return; }
    if (run.walking) this.stride += step * run.rules.walk * 4.6;
    // On tiptoe while nothing comes, and down in no time when something does.
    if (low < 0.02 && run.walking) { man.stroll(still ? 0.6 : this.stride, false); man.bow(-0.1, 0); }
    else man.duck(low, still ? 0 : t);
    if (run.there && low < 0.6) { // a hand on the button
      const b = BOXES[run.switches], reach = 1 - smooth(0.05, 0.6, low), at = new T.Vector3(b.x, TOP + 0.06 - (run.working ? 0.028 : 0), b.z - 0.02);
      man.bow(-0.16 * reach, 0); body.updateMatrixWorld(true); man.touch(b.hand, man.hand(b.hand).lerp(at, reach), 1);
    }
    const close = run.inside && run.eta < 0.6, since = t - run.shavedAt;
    face.set(since < 0.6 ? 0.8 : close ? 0.35 : run.working ? 0.1 : 0.05, since < 0.6 || close ? 0.9 : low > 0.5 ? 0.6 : run.working ? -0.5 : 0.25, low > 0.9 && run.above ? 1 : 0);
    // He keeps an eye on it.
    if (run.inside && !still) { const way = near(run.angle); man.head.rotation.y = Math.max(-0.7, Math.min(0.7, -way * 0.5)) * (Math.abs(way) < 2 ? 1 : 0.3); }
    this.throwCap(run, t); this.halo(0, t, still);
  }
  /** It is off. He is very pleased, and gets up. */
  private poseEnd(run: DodgeRun, t: number, done: number, still: boolean): void {
    const { man, face } = this, { body } = man, { ends, low } = run, turn = smooth(ends.rises - 1.7, ends.rises - 1.15, done), hurt = done - ends.bonks;
    body.rotation.y = -Math.PI * turn;
    if (hurt < 0) {
      man.duck(low, still ? 0 : t); if (run.late && low < 0.1) man.stand();
      if (turn > 0.5) man.head.rotation.x += 0.35 * low;
      face.set(run.late ? 0.3 : turn > 0.5 ? 0.9 : 0.2, run.late ? 0.5 : turn > 0.5 ? -0.9 : 0.6, 0); this.halo(0, t, still);
    } else {
      const fall = smooth(0.06, 0.3, hurt); body.position.z += 0.5 * fall + 0.45 * smooth(0.25, 0.8, hurt); body.position.x = -0.28 * smooth(0.25, 0.8, hurt); // and he slides a little
      if (fall < 0.45) { man.duck(0.35 + fall, t); man.head.rotation.x -= 0.4; } else man.pratfall(still ? 0 : t);
      face.set(0.4, 0.7, hurt < 0.5 || Math.sin(t * 4) > 0.5 ? 1 : 0); this.halo(smooth(0.1, 0.4, hurt), t, still);
    }
    this.throwCap(run, t);
  }
  /** The barrel takes the cap along when it is that close, and it stays on the floor. */
  private throwCap(run: DodgeRun, t: number): void {
    const { man, cap } = this;
    if (this.capAt < 0 && run.shavedAt > 0) { this.capAt = run.shavedAt; this.capWay = Math.sign(run.speed || 1); man.body.updateMatrixWorld(true); man.head.getWorldPosition(this.capFrom); man.hat(false); cap.visible = true; }
    if (this.capAt < 0) return;
    const k = t - this.capAt, air = Math.min(k, 0.85), { capFrom: f, capWay: w } = this, floor = 0.02 - 0.13;
    cap.position.set(f.x + w * 1.55 * air / 0.85, Math.max(floor, f.y + 2.7 * air - 4.9 * air * air), f.z + 0.55 * air);
    cap.rotation.set(-1.1 * Math.sin((air / 0.85) * Math.PI), w * 9 * air, 0.5 * Math.sin((air / 0.85) * Math.PI));
  }
  private halo(k: number, t: number, still: boolean): void {
    const { stars, man } = this; stars.visible = k > 0.02; if (!stars.visible) return;
    man.body.updateMatrixWorld(true); man.head.localToWorld(stars.position.set(0, 0.42, 0));
    stars.children.forEach((s, i) => { const show = Math.max(0, Math.min(1, k * 5.4 - i)), a = (i / 5) * Math.PI * 2 + (still ? 0 : t * 4.2); s.scale.setScalar(show * 1.15 || 1e-4); s.position.set(Math.cos(a) * 0.36, 0.06 * Math.sin(a * 2), Math.sin(a) * 0.36); s.quaternion.copy(this.camera.quaternion); });
  }

  /** The chief, who knows about the plug, and the one behind the steel. */
  private poseCrew(run: DodgeRun, t: number, done: number, still: boolean): void {
    const { chief, brow, other, eyes, plug } = this, q = still ? 0 : t, pulls = run.late ? smooth(0, PLUG, done) : 0, inPost = new T.Vector3(POST.x, 0.86, POST.z + 0.2);
    plug.position.copy(inPost); plug.rotation.set(0, 0, 0);
    if (pulls > 0) {
      chief.stand(); const out = smooth(PLUG - 0.12, PLUG + 0.35, done), at = inPost.clone().add(new T.Vector3(0.24 * out, 0.42 * out, 0.22 * out));
      chief.body.rotation.y = Math.PI - 0.35 - 0.5 * (1 - out); chief.body.updateMatrixWorld(true); plug.position.copy(at); plug.rotation.x = 0.5 * out;
      chief.touch(1, chief.hand(1).lerp(at, smooth(0, PLUG - 0.15, done)), 0.6); brow.set(0.15, -0.4, 0);
    } else { chief.body.rotation.y = Math.PI - 0.35; chief.smug(q); const t0 = t - run.hitAt; brow.set(t0 < 1.4 && t0 > 0 ? 0.6 : done > 2 ? 0.5 : 0.08, -0.5, 0); }
    const passes = smooth(0.75, 0.1, Math.abs(near(run.angle - Math.atan2(OTHER.x, OTHER.z)))) * (run.stopped ? 0 : 1);
    if (run.leaving > 0) { if (run.leaving < 0.9) other.flinch(run.leaving, t); else other.watch(q, 0, 0); } else other.attend(q, 0, passes);
    eyes.set(0.15 + 0.5 * passes, 0.8 * passes, 0);
  }

  private shoot(run: DodgeRun, t: number, step: number, still: boolean): void {
    const { gun } = this;
    for (; this.fired < run.rounds; this.fired++) {
      const n = this.fired, from = gun.muzzle(), a = run.angle, way = new T.Vector3(Math.sin(a), 0, Math.cos(a)), far = (WALL + 0.45 - from.z) / way.z, at = from.clone().addScaledVector(way, far), port = gun.port(), x = Math.cos(a), z = -Math.sin(a);
      gun.recoil(); this.jolt = Math.min(1, this.jolt + 0.5);
      this.flame.visible = true; this.flame.position.copy(from).addScaledVector(way, 0.15); this.flame.quaternion.copy(this.camera.quaternion); this.flame.rotateZ(chance(n) * 6.3); this.flame.scale.setScalar(1.1 + 0.5 * chance(n + 7));
      this.flash.position.copy(from); this.flash.intensity = still ? 8 : 32;
      this.tracers.add({ x: from.x, y: from.y, z: from.z, vx: way.x * 55, vz: way.z * 55, life: Math.max(0.03, (far - 0.5) / 55) });
      for (let i = 0; i < 12; i++) this.sparks.add({ x: at.x, y: at.y, z: at.z, vx: (chance(n * 5 + i) - 0.5) * 8, vy: 0.5 + chance(n * 7 + i) * 4.5, vz: 1 + chance(n * 9 + i) * 5, age: -far / 55, life: 0.25 + chance(i + n) * 0.3, size: 1 });
      this.cases.add({ x: port.x, y: port.y, z: port.z, vx: x * (1.4 + chance(n + 3)), vy: 1.7 + chance(n + 4), vz: z * (1.4 + chance(n + 5)), life: 999 + chance(n) * 6, size: 1, spin: 12 + 8 * chance(n) });
      this.fireAt = t;
    }
    if (step > 0) { this.flash.intensity *= Math.exp(-step * 26); if (t - this.fireAt > 0.05) this.flame.visible = false; }
  }
  private fireAt = -1;

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    const shown = [this.flame, this.stars, this.cap]; for (const m of shown) m.visible = true;
    this.shaft.show(); this.run = null;
  }

  /** The words, once their lettering is loaded. */
  private letter(): void {
    this.ready = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z: number, to: T.Object3D = this.scene) => { const m = stencil(text, w, h, ink, 800); m.position.set(x, y, z); to.add(m); return m; };
    const lit = (m: T.Mesh) => { const q = m.material as T.MeshStandardMaterial; q.emissive.set(0xffe27a); q.emissiveMap = q.map; q.emissiveIntensity = 0.55; }; // to be read in the dark
    say('HEADS DOWN', 3.3, 0.62, '#e6c33a', 0, 3.38, WALL + 0.34);
    say('DAYS SINCE LAST HEAD INJURY', 2.35, 0.2, '#d8dccf', -0.28, 2.86, WALL + 0.34); say('0', 0.26, 0.36, '#ff5a3c', 1.2, 2.88, WALL + 0.345);
    BOXES.forEach((b, i) => lit(say(b.says, b.says.length > 4 ? 0.58 : 0.36, b.says.length > 4 ? 0.155 : 0.2, '#ffe27a', 0, 0, 0.0185, this.signs[i])));
    say('NO', 0.16, 0.1, '#d8dccf', POST.x, 1.17, POST.z + 0.135);
  }

  private buildRoom(): void {
    const { scene } = this, b = new Batch(), W = SIDE;
    const floor = new T.Shape([[-W, -12], [11, -12], [11, 9], [-W, 9]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(0, 0, HOLE, 0, Math.PI * 2, true); floor.holes.push(hole);
    b.add({ hex: 0x4b5457, tile: 'floor', rough: 0.58, metal: 0.35, scale: 1.4 }, bare(new T.ShapeGeometry(floor, 48).rotateX(-Math.PI / 2)));
    // As far as the barrel gets, in yellow and black, and the way to the gun.
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.7, scale: 0.5 }, bare(new T.RingGeometry(REACH + 0.02, REACH + 0.2, 96).rotateX(-Math.PI / 2)).translate(0, 0.008, 0));
    b.add({ hex: 0x5b3226, rough: 0.75, metal: 0.1, tile: 'floor', scale: 1.4 }, bare(new T.RingGeometry(HOLE + 0.08, REACH, 96).rotateX(-Math.PI / 2)).translate(0, 0.005, 0));
    const mark = (z: number, w: number, d: number) => bare(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2)).translate(0, 0.011, z);
    b.add({ hex: 0xc9cdc0, rough: 0.8, metal: 0 }, ...Array.from({ length: 5 }, (_, i) => mark(START + 0.35 - i * 0.3, 0.07, 0.16)), ...SPOTS.flatMap((r) => [-1, 1].map((s) => bare(new T.PlaneGeometry(0.1, 0.24).rotateX(-Math.PI / 2)).translate(s * 0.13, 0.012, r + 0.02))));
    // The wall it may shoot at, and what it has done to it.
    const panel = (x: number, y: number, w: number, h: number) => b.add({ hex: 0x3a444a, tile: 'wall', rough: 0.66, metal: 0.3, scale: 1.5 }, block(x, y, WALL, w, h, 0.4, 0.04));
    panel(0, 3.1, 2 * W, 6.2);
    b.add({ hex: 0x565f61, tile: 'plain', rough: 0.5, metal: 0.7, worn: 0.9 }, block(-1.72, 1.36, WALL + 0.3, 1.66, 1.5, 0.16, 0.03), block(0, 1.36, WALL + 0.3, 1.66, 1.5, 0.16, 0.03), block(1.72, 1.36, WALL + 0.3, 1.66, 1.5, 0.16, 0.03));
    b.add({ hex: 0x8d9698, rough: 0.4, metal: 0.8 }, ...[-2.4, -1.04, -0.68, 0.68, 1.04, 2.4].flatMap((x) => [0.72, 2].map((y) => block(x, y, WALL + 0.39, 0.07, 0.07, 0.04, 0.01))));
    const dents = Array.from({ length: 34 }, (_, i) => [(chance(i) - 0.5) * 4.8, 1.36 + (chance(i + 50) - 0.5) * 0.34, 0.035 + 0.03 * chance(i + 9)]);
    b.add({ hex: 0x0c0d0e, rough: 0.9, metal: 0.2 }, ...dents.map(([x, y, r]) => bare(new T.CircleGeometry(r, 9)).translate(x, y, WALL + 0.385)));
    b.add({ hex: 0xaab2b3, rough: 0.35, metal: 0.9 }, ...dents.map(([x, y, r]) => bare(new T.RingGeometry(r, r * 1.5, 9)).translate(x, y, WALL + 0.384)));
    b.add({ hex: 0x252b2f, rough: 0.5, metal: 0.5 }, ...[-3.1, 3.1].map((x) => block(x, 3, WALL + 0.24, 0.3, 6, 0.34, 0.04)), block(0, 0.16, WALL + 0.3, 2 * W, 0.32, 0.4, 0.04), block(0, 2.55, WALL + 0.24, 2 * W, 0.16, 0.2, 0.03));
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.65, scale: 0.55 }, block(0, 0.42, WALL + 0.24, 2 * W, 0.16, 0.06, 0.01));
    b.add({ hex: 0x1b2023, rough: 0.7, metal: 0.3 }, block(0, 3.2, WALL + 0.24, 3.9, 1.18, 0.14, 0.03));
    for (const s of [-1, 1]) { // the one on the right ends early: at the end the camera looks in from there
      const [mid, long] = s < 0 ? [-1, 18] : [-4.35, 5.3], along = s < 0 ? 6 : -1.75;
      b.add({ hex: 0x333c41, tile: 'wall', rough: 0.7, metal: 0.3, scale: 1.5 }, block(s * W, 2, mid, 0.3, 4, long, 0.04));
      b.add({ hex: 0x252b2f, rough: 0.5, metal: 0.5 }, ...[-4.5, -1.85, 1.5, 4.5].slice(0, s < 0 ? 4 : 2).map((z) => block(s * (W - 0.22), 2, z, 0.28, 4, 0.28, 0.04)));
      b.add({ hex: 0x59646a, rough: 0.4, metal: 0.7 }, rod([s * (W - 0.24), 0.9, -6], [s * (W - 0.24), 0.9, along], 0.045), rod([s * (W - 0.24), 1.05, -6], [s * (W - 0.24), 1.05, along], 0.045));
    }
    // Steel to hide behind, with a slot to look through, and some boxes that have been in the way before.
    const steel = (y: number, h: number) => block(OTHER.x + 0.05, y, OTHER.z + 0.42, 1.15, h, 0.09, 0.02);
    b.add({ hex: 0x59635f, rough: 0.5, metal: 0.55, worn: 0.9 }, steel(0.48, 0.96)); b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.65, scale: 0.4 }, block(OTHER.x + 0.05, 0.86, OTHER.z + 0.475, 1.15, 0.16, 0.02, 0.004));
    b.add({ hex: 0x252b2f, rough: 0.6, metal: 0.5 }, ...[-0.45, 0.55].map((x) => block(OTHER.x + x, 0.05, OTHER.z + 0.42, 0.1, 0.1, 0.7, 0.02)));
    b.add({ hex: 0x6b6f45, rough: 0.8, metal: 0.1 }, block(3.15, 0.25, 3.35, 0.6, 0.5, 0.7, 0.03), block(3.2, 0.66, 3.4, 0.46, 0.32, 0.5, 0.03), block(-3.15, 0.22, 3.1, 0.62, 0.44, 0.8, 0.03));
    // The post with the socket, and the cable that runs to it from the gun, for everybody to see.
    b.add({ hex: 0xb5382a, rough: 0.5, metal: 0.2 }, block(POST.x, 0.66, POST.z, 0.34, 1.32, 0.24, 0.03)); b.add({ hex: 0x14171a, rough: 0.6, metal: 0.3 }, block(POST.x, 0.86, POST.z + 0.115, 0.22, 0.22, 0.03, 0.01), block(POST.x, 1.17, POST.z + 0.115, 0.24, 0.15, 0.03, 0.01));
    b.add({ hex: 0xe07a1c, rough: 0.7, metal: 0 }, bend([[-1.12, 0.03, -0.3], [-1.6, 0.03, -0.25], [-2.05, 0.03, -0.9], [-1.75, 0.03, -1.7], [-2.35, 0.03, -2.15], [-2.62, 0.03, -2.32], [-2.67, 0.2, -2.3]], 0.026, 7, 48));
    const all = new T.Mesh(b.build(), coating(false)); all.receiveShadow = all.castShadow = true; scene.add(all);

    scene.add(new T.Mesh(mergeGeometries([-1, 1].flatMap((s) => [-3.2, 0, 3].slice(0, s < 0 ? 3 : 1).map((z) => block(s * (W - 0.17), 1.75, z, 0.03, 0.08, 1.5, 0.01))).concat([-1, 1].map((s) => block(s * 2.5, 3.3, WALL + 0.3, 0.07, 1.3, 0.04, 0.01))))!, this.tubes));
    scene.add(new T.Mesh(mergeGeometries([-1, 1].flatMap((s) => [-4.5, -1.85, 1.5].slice(0, s < 0 ? 3 : 2).map((z) => block(s * (W - 0.4), 2.2, z, 0.08, 0.16, 0.12, 0.02))))!, this.reds));
    const spots = new T.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, roughness: 0.3, metalness: 0.2 }), q = positionGeometry.xz; // oil, and where somebody was dragged along
    spots.colorNode = vec3(0.012, 0.011, 0.01); spots.opacityNode = smoothstep(0.62, 0.95, patches(q.mul(0.33)).mul(patches(q.mul(0.9).add(vec2(0.3, 0.1))).mul(0.5).add(0.6))).mul(0.34);
    const oil = new T.Mesh(new T.RingGeometry(HOLE + 0.1, 5, 48).rotateX(-Math.PI / 2), spots); oil.position.y = 0.016; oil.receiveShadow = true; scene.add(oil);
  }
}
