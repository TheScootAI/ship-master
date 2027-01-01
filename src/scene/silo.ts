import * as T from 'three/webgpu';
import { Fn, color, float, instanceIndex, mix, positionGeometry, positionWorld, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MineKind } from '../game/config';
import { MinesRun, PANELS, REACH, type Dropped, type Hole } from '../game/mines';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { fuse } from './fuse';
import { assemble, block, finish, kit, patches, plate, stencil } from './gear';
import { LOOKS, dashes, hex, lathe, mineShape, painted, ring, type Look } from './minekinds';
import { smooth } from './planet';

const FOV = 27, PITCH = 0.3; // radians the camera looks down
const SIDE = Math.PI / 3;
/** The pod, from its middle: how far the panels are hinged from it and how high, how long and wide they are, and how far they swing. */
const HINGE = { r: 1.2, y: 4.62 }, LONG = 3.32, WIDE = 1.3, SWING = 0.66;
const DRUM = { r: 1.32, low: 0.3, high: 1.16 }, FOOT = { r: 1.86, y: 0.32 }, TUBE = 2.26, SUNK = 4.78;
const BELT = { y: 0.18, z: 4.9 }; // where the next mine waits
const SHOWN = 9; // mines on the belt
const LOOSE = 24; // mines on the floor that can be seen at once
const FRAME = { tall: { w: 6.1, low: -1.9, high: 5.35 }, wide: { w: 13, low: -1.62, high: 5.35 } };
const WALL = -8.5;
const EMPTY = new T.Color(1, 0.42, 0.01), CALL = new T.Color(1.9, 0.92, 0.02), IN = new T.Color(0.02, 0.4, 0.06), FULL = new T.Color(0.35, 2.1, 0.4);

const POINTY = Math.PI / 6;
/** A six-sided slab, flat side to the front. */
const slab = (across: number, low: number, high: number, bevel = 0.03, holes: Point[][] = []) => plate(hex(across / Math.cos(POINTY)), high - low, 0, bevel, holes).rotateX(-Math.PI / 2).translate(0, (low + high) / 2, 0);
/** Everything in the room that belongs to one kind of mine. */
interface Kind {
  look: Look;
  mines: T.InstancedMesh[];
  lights: T.InstancedMesh;
  whiskers: T.InstancedMesh | null;
  rims: T.InstancedMesh;
  /** All of it that has to be shown and hidden, with what is on the racks. */
  all: T.Object3D[];
}

/** The room where mine pods are filled: an open pod turning on its table, and a belt of mines in front of it. */
export class Silo {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 3, 80);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 3, 80);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 56 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private paint = painted();
  private copper = finish(0xb5522c, { rough: 0.34, metal: 0.85, worn: 0.6, bare: 0xffb58c });
  private shell = finish(0x23272a, { rough: 0.42, metal: 0.7, worn: 0.9 });
  private pale = finish(0x9aa1a3, { rough: 0.42, metal: 0.6, worn: 0.8, bare: 0xd8dee0 });
  private green = finish(0x4f8f3d, { rough: 0.5, metal: 0.25, worn: 0.8 });
  private pod = new T.Group(); // drops out of the ship
  private column = new T.Group(); // turns, and sinks into the pod
  private flaps: T.Group[] = [];
  private struts: T.Mesh[] = [];
  private petals: T.Group[] = [];
  /** Each kind of mine is made when a pod first needs it. */
  private kinds = new Map<MineKind, Kind>();
  private panels: Record<'six' | 'round', T.Object3D[]> = { six: [], round: [] };
  private words = new Map<MineKind, T.Object3D[]>();
  private spots: T.Matrix4[] = []; // on the racks
  private jaws: T.Mesh[] = [];
  private leaks: T.InstancedMesh; // what comes out of a mine on the floor
  private clock = uniform(0);
  private burning = uniform(0);
  private inner = uniform(1);
  private blast = uniform(0);
  private smoke: T.Mesh;
  private age = uniform(0);
  private spark = 0;
  private fire = new T.PointLight(0xff8a3c, 0, 16, 1.2); // the launch, and before that a flash where a mine clicks in
  private core = new T.PointLight(0xffe2b0, 5, 6, 1.4);
  private lamps: T.Mesh[] = [];
  private lampOn = new T.Color(3, 0.5, 0.1);
  private boards: T.Mesh[] = [];
  private hung = new T.Group(); // both of them, and what they hang on
  private run: MinesRun | null = null;
  private jolt = 0;
  private slid = 0;
  private kick = 0;

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x07090a);
    scene.fog = new T.Fog(0x090c0e, 21, 40);
    scene.environment = reflections();
    scene.environmentIntensity = 0.85;
    scene.add(new T.HemisphereLight(0xb4c6cc, 0x2a2118, 0.72));
    const sun = new T.DirectionalLight(0xfff0d8, 3);
    sun.position.set(-4.5, 11, 10); sun.target.position.set(0, 2, 0);
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -5.5, right: 5.5, top: 6, bottom: -6, near: 3, far: 26 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2;
    const back = new T.DirectionalLight(0x8fd0ff, 1.5);
    back.position.set(6, 6, -6);
    scene.add(sun, sun.target, back, this.fire);
    this.core.position.set(0, 3.2, 0);
    scene.add(this.pod);

    this.buildRoom();
    this.buildPod();
    this.buildBelt();

    const wisp = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), q = uv().sub(0.5).mul(2), own = float(instanceIndex).mul(1.73);
    const swirl = patches(q.mul(vec2(0.8, 0.6)).add(vec2(own, this.clock.mul(-0.5).add(own)))), licks = patches(q.mul(vec2(1.5, 0.8)).add(vec2(own, this.clock.mul(-1.9).add(own))));
    const flame = smoothstep(0.05, 0.5, float(1).sub(q.x.abs().mul(q.y.mul(0.9).add(1.9))).sub(q.y.add(0.5).max(0).mul(0.75)).sub(licks.mul(0.75)).add(0.25)).mul(smoothstep(-1, -0.75, q.y));
    wisp.colorNode = mix(vec3(0.16, 0.62, 0.12).mul(swirl.add(0.35)), mix(vec3(1.5, 0.2, 0.02), vec3(2.6, 1.15, 0.22), flame.pow(3).mul(smoothstep(0.4, -0.8, q.y))), this.burning);
    wisp.opacityNode = mix(smoothstep(1, 0.1, q.length().add(swirl.oneMinus().mul(0.5))).mul(0.62), flame.mul(0.95), this.burning);
    this.leaks = new T.InstancedMesh(new T.PlaneGeometry(1, 1), wisp, LOOSE);
    this.leaks.frustumCulled = false; this.leaks.renderOrder = 6;
    scene.add(this.leaks);

    const puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const p = uv().sub(0.5).mul(2), curl = patches(p.mul(vec2(0.5, 0.42)).add(vec2(0.2, this.age.mul(-0.22)))).mul(0.6).add(patches(p.mul(1.3).add(vec2(0, this.age.mul(-0.4)))).mul(0.4));
    puff.colorNode = vec3(0.3, 0.29, 0.28).mul(curl.mul(0.8).add(0.35)).add(vec3(1.7, 0.6, 0.14).mul(this.age.mul(-4).exp()));
    puff.opacityNode = smoothstep(1, 0.25, p.mul(vec2(1, 1.1)).length().add(curl.oneMinus().mul(0.5))).mul(smoothstep(0, 0.1, this.age)).mul(this.age.mul(-1.7).exp()).mul(0.95);
    this.smoke = new T.Mesh(new T.PlaneGeometry(1, 1), puff);
    this.smoke.renderOrder = 8;
    scene.add(this.smoke);
  }

  /** The mines of one kind, in the pod, on the belt, on the floor and on the racks, and the marks around their holes. */
  private kindOf(kind: MineKind): Kind {
    const had = this.kinds.get(kind);
    if (had) return had;
    const { scene, kit: k } = this, look = LOOKS[kind], near = mineShape(kind, true), far = mineShape(kind, false), all: T.Object3D[] = [];
    const many = (g: T.BufferGeometry, m: T.Material, n = 48 + SHOWN + LOOSE) => { const o = new T.InstancedMesh(g, m, n); o.frustumCulled = false; o.instanceMatrix.array.fill(0); scene.add(o); all.push(o); return o; }; // none of them is anywhere yet
    const mines = near.body ? [many(near.body, this.paint)] : [many(near.dark!, k.dark), many(near.copper!, this.copper)];
    for (const m of mines) m.castShadow = m.receiveShadow = true;
    const lights = many(near.light, new T.MeshBasicMaterial()), whiskers = near.whiskers && many(near.whiskers, k.steel, LOOSE), rims = many(dashes(look.seats), new T.MeshBasicMaterial(), look.seats.across.length * look.seats.down.length * PANELS);
    for (const m of [lights, rims]) for (let i = 0; i < m.count; i++) m.setColorAt(i, EMPTY);
    const racked: [T.BufferGeometry, T.Material][] = far.body ? [[far.body, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.55 })]]
      : [[far.dark!, new T.MeshStandardMaterial({ color: 0x1b1f21, roughness: 0.6, metalness: 0.5 })], [far.copper!, new T.MeshStandardMaterial({ color: 0x8a4a30, roughness: 0.42, metalness: 0.8 })]];
    racked.push([far.light, new T.MeshBasicMaterial({ color: look.ember.clone().multiplyScalar(0.27) })]);
    const size = new T.Matrix4().makeScale(look.racked, look.racked, look.racked), at = new T.Matrix4();
    for (const [g, m] of racked) { const o = many(g, m, this.spots.length); this.spots.forEach((p, i) => o.setMatrixAt(i, at.multiplyMatrices(p, size))); }
    const made: Kind = { look, mines, lights, whiskers, rims, all };
    this.kinds.set(kind, made);
    return made;
  }

  resize(w: number, h: number, run: MinesRun): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, f = run.wide ? FRAME.wide : FRAME.tall, half = Math.tan((FOV * Math.PI) / 360), open = (h - top - bottom) / h, aspect = 0.82 / 0.56;
    const aim = (c: T.PerspectiveCamera, a: number, share: number, slide: number) => {
      const far = Math.max((f.high - f.low) / 2 / (half * share), (Math.min(f.w, 6.1) / 2) / (half * a)), mid = (f.high + f.low) / 2;
      // Room to spare goes over the pod, so the belt stays near your thumbs.
      const seen = 2 * half * far, off = slide * seen - Math.max(0, seen * share - (f.high - f.low)) * 0.3;
      c.aspect = a; c.updateProjectionMatrix();
      const cy = (mid - off) / Math.cos(PITCH);
      c.position.set(0, cy + Math.sin(PITCH) * far, Math.cos(PITCH) * far);
      c.lookAt(0, cy, 0);
      c.updateMatrixWorld();
      return far;
    };
    aim(this.camera, w / h, open, (bottom - top) / 2 / h);
    aim(this.monitorCamera, aspect, 0.95, 0);
    // The sign hangs where the readouts leave it in sight.
    const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2(0, 1 - (2 * (top + 14)) / h), this.camera);
    const { origin: o, direction: d } = ray.ray, highest = o.y + (d.y / d.z) * (-2.4 - o.z);
    this.hung.position.set(run.wide ? -2.6 : 0, Math.min(0, highest - 0.75 - 6.3), 0);
  }

  update(run: MinesRun, dt: number, still: boolean): void {
    if (run !== this.run) this.begin(run);
    const t = run.time;
    this.column.rotation.y = run.angle;
    this.column.position.y = -SUNK * smooth(0, 0.72, run.sunk);
    this.flaps.forEach((f, i) => {
      const out = SWING * run.out(i);
      f.rotation.x = -out;
      const s = this.struts[i], a = { y: HINGE.y - 1.55 * Math.cos(out), z: HINGE.r + 1.55 * Math.sin(out) - 0.04 }, b = { y: HINGE.y - 2.35, z: 0.98 };
      s.position.set(0.02, (a.y + b.y) / 2, (a.z + b.z) / 2); s.scale.y = Math.hypot(a.y - b.y, a.z - b.z); s.rotation.x = Math.atan2(a.z - b.z, a.y - b.y);
    });
    const lid = smooth(0.62, 1, run.sunk) ** 2;
    this.petals.forEach((p) => { p.rotation.x = -Math.PI * lid; });
    const gone = Math.max(0, run.leaving), deep = gone ** 2 * 46;
    this.pod.position.y = -deep;
    this.pod.visible = deep < 60;
    this.inner.value = (0.35 + 0.65 * smooth(0.3, 1, run.time)) * (1 - run.sunk) + (still ? 0 : 0.012 * Math.sin(t * 43));
    this.core.intensity = 7 * this.inner.value;
    this.blast.value = smooth(0, 0.08, gone) * Math.exp(-gone * 2.6);
    this.clock.value = still ? 0 : t; this.age.value = gone; this.smoke.visible = gone > 0;
    this.smoke.position.set(0, 0.9 + gone * 1.6, 1.2); this.smoke.scale.set(4.4 + gone * 3.4, 3.4 + gone * 3.4, 1);
    const alarm = run.shutAt < Infinity || run.secondsLeft < 3;
    this.lampOn.setRGB(3.4, 0.55, 0.1).multiplyScalar(alarm ? (still ? 0.7 : 0.25 + 0.75 * (Math.sin(t * 13) > 0 ? 1 : 0)) : 0.08);

    this.pose(run, t, dt, still);
    const accident = run.dropped.length > 0;
    this.boards[0].visible = !accident; this.boards[1].visible = accident;

    this.jolt *= Math.exp(-dt * 9);
    if (gone > 0) this.fire.position.set(0, -0.4, 0.4);
    this.fire.intensity = gone > 0 ? 110 * this.blast.value : this.spark;
    this.spark *= Math.exp(-dt * 9);
    this.kick *= Math.exp(-dt * 16);
    const shake = still ? 0 : this.jolt * 0.045 + 0.06 * this.blast.value;
    for (const c of [this.camera, this.monitorCamera]) { c.position.x = shake * Math.sin(t * 91); c.position.y += shake * Math.sin(t * 77); c.updateMatrixWorld(); }
  }

  /** The matrix of one hole, `up` out of its panel. It can also say where it was, `ago` seconds back. */
  private seat(run: MinesRun, h: Hole, up: number, ago = 0, to = new T.Matrix4()): T.Matrix4 {
    const out = SWING * run.out(h.panel), part = new T.Matrix4();
    to.makeRotationY(run.angle - run.spin * ago + h.panel * SIDE);
    to.multiply(part.makeTranslation(0, HINGE.y + this.column.position.y + this.pod.position.y, HINGE.r));
    to.multiply(part.makeRotationX(-out));
    return to.multiply(part.makeTranslation(LOOKS[run.what].seats.across[h.column], -LOOKS[run.what].seats.down[h.row], up));
  }

  private pose(run: MinesRun, t: number, dt: number, still: boolean): void {
    const { look, mines, lights, rims, whiskers } = this.kindOf(run.what), { ember: EMBER, hot: HOT, gap } = look;
    const m = new T.Matrix4(), at = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(1, 1, 1), none = new T.Matrix4().makeScale(0, 0, 0), c = new T.Color();
    const cradle = new T.Vector3(0, BELT.y + 0.1, BELT.z), lying = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2 + 0.55, 0, 0));
    const set = (i: number, matrix: T.Matrix4, glow: T.Color) => { for (const o of mines) o.setMatrixAt(i, matrix); lights.setMatrixAt(i, matrix); lights.setColorAt(i, glow); };
    const wave = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 8);
    for (const h of run.holes) {
      const shut = run.folded[h.panel] < t, hidden = !this.pod.visible;
      this.seat(run, h, 0.052, 0, m);
      rims.setMatrixAt(h.id, hidden ? none : m);
      const near = Math.abs(run.faces(h.panel)) < REACH && run.open;
      const flash = shut ? Math.exp(-(t - run.folded[h.panel]) * 3) : h.inAt !== null && h.inAt >= 0 ? Math.exp(-(t - h.inAt) * 7) : 0;
      c.copy(h.sentAt === null ? EMPTY : IN);
      if (h.sentAt === null) c.lerp(CALL, run.eye === h ? 1 : near ? 0.25 + 0.4 * wave : 0).multiplyScalar(near ? 1 : 0.45); else c.lerp(FULL, flash);
      rims.setColorAt(h.id, c);
      if (h.sentAt === null || hidden) { set(h.id, none, EMBER); continue; }
      const k = run.flown(h);
      this.seat(run, h, look.up, 0, m);
      if (k < 1) { // on its way: up off the belt, and it turns to face out
        const e = k * (1.4 - 0.4 * k);
        m.decompose(at, q, s);
        at.lerpVectors(cradle, at.clone(), Math.min(1, e)); at.y += Math.sin(k * Math.PI) * 0.35; at.z += Math.sin(k * Math.PI) * 0.25;
        q.slerpQuaternions(lying, q.clone(), Math.min(1, k * 1.3)).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), (1 - k) * 4));
        m.compose(at, q, s.setScalar(1));
      }
      if (h.inAt !== null && h.inAt >= 0 && h.inAt > t - 0.02 - dt) { this.jolt = Math.max(this.jolt, 0.35); at.setFromMatrixPosition(m); this.fire.position.copy(at).multiplyScalar(1.12); this.spark = 5; }
      set(h.id, m, c.copy(EMBER).lerp(HOT, Math.min(1, flash + (k < 1 ? 0.6 : 0))));
    }
    // The belt: mines come in from both sides, and the one in the middle goes next.
    this.slid += (run.used - this.slid) * Math.min(1, dt * 22);
    if (run.used - this.slid > 2) this.slid = run.used - 2;
    for (let i = 0; i < SHOWN; i++) {
      const n = run.used + i, behind = Math.max(0, n - this.slid), x = (n % 2 ? 1 : -1) * (Math.floor(behind / 2) + Math.min(1, behind % 2)) * gap;
      const head = Math.max(0, 1 - Math.abs(x) / gap);
      m.compose(at.set(x, BELT.y + look.floor + 0.1 * head, BELT.z), q.copy(lying), s.setScalar(1 + look.swell * head));
      set(48 + i, m, c.copy(EMBER).lerp(HOT, head * (0.35 + 0.25 * wave)));
    }
    for (let i = 0; i < LOOSE; i++) {
      const nth = Math.max(0, run.dropped.length - LOOSE) + i, d = run.dropped[nth];
      if (!d) { set(48 + SHOWN + i, none, EMBER); whiskers?.setMatrixAt(i, none); this.leaks.setMatrixAt(i, none); continue; }
      const armed = this.tumble(d, nth, t - d.time, cradle, m);
      set(48 + SHOWN + i, m, c.copy(EMBER).multiplyScalar(0.5).lerp(HOT, armed && (still || Math.sin((t - d.time) * 15 + i) > 0.2) ? 1 : 0));
      whiskers?.setMatrixAt(i, armed ? m : none);
      const grown = look.leak ? smooth(0.7, 1.9, t - d.time) : 0, wide = look.leak === 'gas' ? 1.5 : 0.62, tall = look.leak === 'gas' ? 1.1 : 0.95;
      at.setFromMatrixPosition(m);
      this.leaks.setMatrixAt(i, grown ? m.compose(at.set(at.x, at.y + tall * 0.4 * grown, at.z + 0.12), q.setFromEuler(new T.Euler(-PITCH, 0, 0)), s.set(wide * grown, tall * grown, 1)) : none);
      if (t - d.time < 0.13 + dt && t - d.time > 0.1) this.jolt = Math.max(this.jolt, look.seats.round ? 1.6 : 0.9);
    }
    for (const o of [...mines, lights, rims, this.leaks, ...(whiskers ? [whiskers] : [])]) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
  }

  /** Off the steel, onto the floor, two bounces, and there it lies. Returns true once it has armed itself. */
  private tumble(d: Dropped, i: number, age: number, from: T.Vector3, m: T.Matrix4): boolean {
    const hit = d.at as Partial<T.Vector3> | null, x0 = hit?.x ?? 0, y0 = hit?.y ?? 2.4, z0 = hit?.z ?? 2.6, at = new T.Vector3(), HITS = 0.12;
    // It ends up on the deck in front, where you can see it.
    const side = i % 2 ? 1 : -1, spin = (n: number) => { const v = Math.sin((i + 1) * n) * 43758.5; return v - Math.floor(v); };
    // The plates it lies on fold up in the end, and kick it out onto the deck.
    const { seats, floor: tall } = LOOKS[this.run?.what ?? 'mines'], off = smooth(0.6, 0.85, this.run?.sunk ?? 0);
    let row = Math.floor(i / 2), pile = 0;
    if (seats.round) { pile = Math.floor(row / 3); row %= 3; } // the big ones lie clear of each other, and then on top
    const way = side * (seats.round ? [0.24, 0.95, 0.62][row] + pile * 0.05 * (spin(9.1) - 0.5) : 0.16 + 1.02 * ((row * 0.618 + 0.3) % 1)), far = (seats.round ? [2.5, 2.35, 3.05][row] + pile * 0.08 * (spin(4.4) - 0.5) : (row % 2 ? 2.85 : 2.2) + 0.12 * spin(78.2)) + off * 1.1;
    const x1 = Math.sin(way) * far, z1 = Math.cos(way) * far, floor = 0.42 + tall + pile * 0.345 - 0.28 * off + Math.sin(off * Math.PI) * 0.8;
    let turn = 1;
    if (age < HITS) at.lerpVectors(from, new T.Vector3(x0, y0, z0), age / HITS);
    else {
      const falls = [Math.sqrt((y0 - floor) / 6) + 0.12, 0.3, 0.17], highs = [0, 0.4, 0.12];
      let left = age - HITS, k = 0;
      while (k < 3 && left > falls[k]) left -= falls[k++];
      const whole = falls[0] + falls[1] + falls[2], done = Math.min(1, (age - HITS) / whole);
      turn = done;
      at.set(x0 + (x1 - x0) * done, floor, z0 + (z1 - z0) * (1 - (1 - done) ** 1.6));
      if (k === 0) { const f = left / falls[0]; at.y = y0 + (floor - y0) * f * f + Math.sin(f * Math.PI) * 0.35; } else if (k < 3) at.y = floor + highs[k] * 4 * (left / falls[k]) * (1 - left / falls[k]);
    }
    const tumbles = (1 - turn) * (7 + 4 * spin(3.1));
    m.compose(at, new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2 + tumbles, tumbles * 0.6, spin(5.7) * 6)), new T.Vector3(1, 1, 1));
    return age > 1.15;
  }

  /** Something banged: shake the picture a little. */
  bump(size: number): void { this.jolt = Math.max(this.jolt, size); }
  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(run: MinesRun): void {
    this.smoke.visible = this.leaks.visible = true; this.boards.forEach((b) => { b.visible = true; });
    run.dropped.push({ at: null, time: -5 });
    for (const kind of Object.keys(LOOKS) as MineKind[]) for (const o of this.kindOf(kind).all) o.visible = true;
    for (const o of [...this.panels.six, ...this.panels.round, ...[...this.words.values()].flat()]) o.visible = true;
    this.pose(run, run.time, 0, true);
    this.leaks.setMatrixAt(0, new T.Matrix4());
    this.run = null; // the next one sorts out what belongs to it
  }
  private begin(run: MinesRun): void {
    const { look } = this.kindOf(run.what);
    for (const [kind, { all }] of this.kinds) for (const o of all) o.visible = kind === run.what;
    for (const [kind, list] of this.words) for (const o of list) o.visible = kind === run.what;
    for (const o of this.panels.six) o.visible = !look.seats.round;
    for (const o of this.panels.round) o.visible = look.seats.round;
    this.jaws.forEach((j, i) => { j.position.x = (i ? 1 : -1) * (look.gap / 2 + 0.055); });
    this.leaks.visible = !!look.leak; this.burning.value = +(look.leak === 'fire');
    this.run = run; this.jolt = 0; this.slid = run.used; this.spark = 0;
  }

  /** Page position of a hole, where it was `ago` seconds back. */
  toPage(run: MinesRun, h: Hole, ago = 0): Point & { size: number } {
    const at = new T.Vector3().setFromMatrixPosition(this.seat(run, h, 0.05, ago)), far = at.distanceTo(this.camera.position), v = at.project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h, size: (LOOKS[run.what].seats.size * this.size.h) / (2 * Math.tan((FOV * Math.PI) / 360) * far) };
  }

  /**
   * What a finger on the page is on: a hole that wants a mine, a spot on the
   * pod that does not, or nothing. Fingers are wide and the pod is moving, so
   * close is enough, and so is where the hole was a moment ago.
   */
  pick(run: MinesRun, x: number, y: number): { hole: Hole } | { steel: T.Vector3 } | null {
    let best: Hole | null = null, least = Infinity, justDone = false;
    for (const h of run.holes) {
      if (Math.abs(run.faces(h.panel)) >= REACH) continue;
      const now = this.toPage(run, h), then = this.toPage(run, h, 0.09), dx = then.x - now.x, dy = then.y - now.y, k = Math.max(0, Math.min(1, ((x - now.x) * dx + (y - now.y) * dy) / Math.max(1e-6, dx * dx + dy * dy)));
      const off = Math.hypot(x - now.x - dx * k, y - now.y - dy * k), near = off < Math.max(now.size * (LOOKS[run.what].seats.round ? 1.15 : 1.5), 30);
      if (h.sentAt === null) { if (near && off < least) { least = off; best = h; } } else if (near && run.time - h.sentAt < 0.3) justDone = true; // a second tap on the same hole
    }
    if (best) return { hole: best };
    if (justDone) return null;
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2), this.camera);
    const hit = ray.intersectObject(this.column, true)[0];
    return hit ? { steel: hit.point } : null;
  }

  private add(g: T.BufferGeometry, m: T.Material, to: T.Object3D, shade = true): T.Mesh { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = shade; to.add(o); return o; }

  private buildPod(): void {
    const { pod, column, kit: k, shell, pale, green } = this, add = this.add.bind(this);
    pod.add(column);
    // The lit core you see through the empty holes.
    const lit = new T.MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0.1 });
    const bars = smoothstep(0.7, 0.9, positionGeometry.y.div(0.23).fract().sub(0.5).abs().mul(2));
    lit.colorNode = vec3(0.035, 0.036, 0.038);
    lit.emissiveNode = vec3(1.5, 0.62, 0.12).mul(bars).add(vec3(0.09, 0.045, 0.018)).mul(this.inner);
    add(new T.CylinderGeometry(0.98 / Math.cos(POINTY), 0.98 / Math.cos(POINTY), HINGE.y - DRUM.high - 0.3, 6).translate(0, (HINGE.y + DRUM.high) / 2, 0), lit, column);
    const frame: T.BufferGeometry[] = [], steel: T.BufferGeometry[] = [], corner = 1.06 / Math.cos(POINTY), tall = HINGE.y - DRUM.high;
    for (let i = 0; i < PANELS; i++) {
      const put = (g: T.BufferGeometry) => g.rotateY(i * SIDE), edge = (g: T.BufferGeometry) => g.rotateY((i + 0.5) * SIDE);
      frame.push(edge(block(0, 0, 0, 0.2, tall, 0.14, 0.03).translate(0, DRUM.high + tall / 2, corner - 0.05)), put(block(0, HINGE.y - 0.06, 1.06, 1.22, 0.16, 0.14, 0.03)), put(block(0, DRUM.high + 0.12, 1.03, 1.22, 0.3, 0.16, 0.03)), put(block(0, HINGE.y - 2.35, 0.99, 0.2, 0.2, 0.1, 0.02)), put(block(0, HINGE.y - 1.55, 0.985, 0.07, 2.6, 0.06, 0.012)));
      steel.push(put(new T.CylinderGeometry(0.045, 0.045, 1.1, 10).toNonIndexed().rotateZ(Math.PI / 2).translate(0, HINGE.y, HINGE.r - 0.02)));
    }
    for (const g of steel) g.deleteAttribute('uv');
    const caps = [slab(1.27, HINGE.y + 0.05, HINGE.y + 0.17, 0.03), slab(1.13, HINGE.y + 0.17, HINGE.y + 0.24, 0.03), lathe([[0.9, HINGE.y + 0.24], [0.9, HINGE.y + 0.28], [0.8, HINGE.y + 0.3], [0.74, HINGE.y + 0.3], [0.72, HINGE.y + 0.26], [0.5, HINGE.y + 0.26], [0.48, HINGE.y + 0.3], [0.2, HINGE.y + 0.32], [0, HINGE.y + 0.32]], 36), ...[0, 1, 2, 3, 4, 5].map((i) => block(0, 0, 0, 0.3, 0.22, 0.07, 0.02).rotateX(-Math.PI / 2).translate(0, HINGE.y + 0.26, 0.98).rotateY((i + 0.5) * SIDE))];
    column.add(assemble({ ...k, dark: shell }, { dark: [...frame, ...caps], steel }));
    add(slab(1.1, DRUM.high - 0.02, DRUM.high + 0.1, 0.02), k.steel, column); // the bright band at its foot
    // The drum it stands on.
    const { r, low, high } = DRUM, rows: [number, number][] = [[0, low - 0.6], [r, low - 0.6], [r, low + 0.2], [r + 0.03, low + 0.22], [r + 0.03, low + 0.28], [r, low + 0.3], [r, high - 0.2], [r + 0.04, high - 0.17], [r + 0.04, high - 0.06], [r - 0.03, high], [0, high]];
    add(lathe(rows, 48), shell, column);
    const bits = mergeGeometries(Array.from({ length: 12 }, (_, i) => block(0, low + 0.46, r + 0.01, i % 3 ? 0.1 : 0.34, i % 3 ? 0.2 : 0.14, 0.04, 0.01).rotateY((i / 12) * Math.PI * 2)))!;
    add(bits, k.mid, column);
    const strip = new T.MeshBasicMaterial({ color: this.lampOn });
    for (let i = 0; i < 6; i++) this.lamps.push(add(block(0, high - 0.115, r + 0.045, 0.22, 0.05, 0.02, 0.004).rotateY((i + 0.5) * SIDE), strip, column, false));

    // Six panels: with eight holes each, or for the big mines without, but with three round seats on top.
    const { across, down, size } = LOOKS.mines.seats, big = LOOKS.tankmines.seats, w = WIDE / 2;
    const holes = down.flatMap((y) => across.map((x) => hex(size, POINTY).map((p) => ({ x: p.x + x, y: p.y - y }))));
    const sheet = (cut: Point[][]) => plate([{ x: -w, y: -LONG + 0.09 }, { x: -w + 0.09, y: -LONG }, { x: w - 0.09, y: -LONG }, { x: w, y: -LONG + 0.09 }, { x: w, y: 0 }, { x: -w, y: 0 }], 0.1, 0, 0.018, cut), holed = sheet(holes), solid = sheet([]);
    const liner = mergeGeometries(down.flatMap((y) => across.map((x) => plate(hex(size + 0.045, POINTY), 0.13, -0.1, 0, [hex(size - 0.012, POINTY)]).translate(x, -y, 0))))!; // a cup behind each hole
    const rail = mergeGeometries([-1, 1].map((s) => block(s * (w - 0.045), -LONG / 2, -0.08, 0.06, LONG - 0.12, 0.1, 0.015)))!;
    const bar = block(0, -1.56, 0.055, WIDE - 0.24, 0.035, 0.02, 0.006), trim = mergeGeometries([block(0, -0.045, 0.02, 0.5, 0.12, 0.12, 0.02), ...[-1, 1].flatMap((s) => [-0.08, -3.1].map((y) => block(s * (w - 0.1), y, 0.055, 0.07, 0.07, 0.03, 0.01)))])!;
    const seat = mergeGeometries(big.down.map((y) => plate(ring(big.size - 0.01), 0.035, 0.06, 0.008, [ring(big.size - 0.1)]).translate(0, -y, 0)))!, dish = mergeGeometries(big.down.map((y) => plate(ring(big.size - 0.09), 0.012, 0.052, 0).translate(0, -y, 0)))!;
    const clamps = mergeGeometries(big.down.flatMap((y) => [0, 1, 2, 3].map((n) => block(big.size - 0.045, 0, 0.09, 0.07, 0.1, 0.05, 0.012).rotateZ(Math.PI / 4 + (n * Math.PI) / 2).translate(0, -y, 0))))!;
    const rod = new T.CylinderGeometry(0.035, 0.035, 1, 8);
    for (let i = 0; i < PANELS; i++) {
      const side = new T.Group(), flap = new T.Group();
      side.rotation.y = i * SIDE; flap.position.set(0, HINGE.y, HINGE.r);
      add(rail, shell, flap); add(trim, k.mid, flap);
      const six = new T.Group(), round = new T.Group();
      add(holed, shell, six); add(liner, k.black, six); add(bar, k.mid, six);
      add(solid, shell, round); add(seat, k.mid, round); add(dish, k.black, round); add(clamps, k.steel, round);
      for (const g of [six, round, flap]) fuse(g);
      flap.add(six, round); this.panels.six.push(six); this.panels.round.push(round);
      for (const [kind, look] of Object.entries(LOOKS) as [MineKind, Look][]) {
        const said = this.words.get(kind) ?? [], first = said[0] as T.Mesh | undefined;
        const words = look.words && first ? new T.Mesh(first.geometry, first.material) : stencil(look.words ?? `${i + 1}  THIS SIDE OUT`, 0.92, 0.13, '#c9cfc4');
        words.position.set(0, -LONG + (look.seats.round ? 0.115 : 0.18), 0.056);
        flap.add(words); this.words.set(kind, [...said, words]);
      }
      side.add(flap); column.add(side);
      this.flaps.push(flap); this.struts.push(add(rod, k.steel, side));
    }

    // The foot, with the plates that will cover it, and the rest of the pod below the deck.
    add(slab(FOOT.r, 0.04, FOOT.y - 0.08, 0.05, [ring(1.56)]), shell, pod);
    add(slab(FOOT.r - 0.12, FOOT.y - 0.1, FOOT.y - 0.02, 0.03, [ring(1.5)]), k.mid, pod);
    add(lathe([[1.5, 0], [1.5, FOOT.y - 0.03], [1.6, FOOT.y + 0.01], [1.66, FOOT.y - 0.03]], 48), k.steel, pod);
    add(lathe([[0.4, -6.9], [1.4, -6.3], [2, -5.6], [2, -0.02], [1.52, 0], [1.52, -5.4]], 40), shell, pod);
    add(lathe([[2.03, -0.95], [2.03, -0.3]], 40), green, pod);
    const reach = FOOT.r + 0.02, a = Math.tan(POINTY), petal = [{ x: -reach * a + 0.06, y: 0.04 }, { x: reach * a - 0.06, y: 0.04 }, { x: 0.74 * a - 0.05, y: reach - 0.74 }, { x: -0.74 * a + 0.05, y: reach - 0.74 }];
    const cover = plate(petal, 0.09, 0, 0.02), ribs = mergeGeometries([block(0, 0.28, 0.05, 1.3, 0.07, 0.03, 0.01), ...[-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].map((x) => block(x, 0.62, 0.05, 0.08, 0.34, 0.025, 0.008))])!;
    const under = plate(petal.map((p) => ({ x: p.x * 0.8, y: 0.12 + p.y * 0.78 })), 0.03, -0.055, 0.005), joint = mergeGeometries([-0.55, 0.55].map((x) => block(x, 0, -0.01, 0.24, 0.2, 0.13, 0.03)))!;
    for (let i = 0; i < 6; i++) { // lying open: outside up, folded over later
      const side = new T.Group(), p = new T.Group(), lie = new T.Group();
      side.rotation.y = i * SIDE; p.position.set(0, FOOT.y - 0.05, FOOT.r);
      lie.rotation.x = Math.PI / 2; // drawn with the pod behind it
      add(cover, pale, lie); add(ribs.clone().scale(1, 1, -1), k.mid, lie); add(under.clone().scale(1, 1, -1), green, lie); add(joint, k.dark, lie); fuse(lie);
      p.add(lie); side.add(p); pod.add(side); this.petals.push(p);
    }
    fuse(column); fuse(pod);
  }

  private buildRoom(): void {
    const { scene, kit: k } = this, add = this.add.bind(this);
    const deck = new T.MeshStandardNodeMaterial(), q = positionGeometry.xy, d = q.length();
    const dirt = patches(q.mul(0.21)), fine = patches(q.mul(1.3)), seam = (v: T.Node<'float'>, every: number) => smoothstep(0.012, 0.03, v.div(every).fract().sub(0.5).abs().mul(every)).oneMinus();
    const angle = q.y.atan(q.x).div(Math.PI * 2).mul(36).fract(), band = smoothstep(TUBE + 0.62, TUBE + 0.6, d).mul(smoothstep(TUBE + 0.2, TUBE + 0.22, d)).mul(smoothstep(0.12, 0.3, fine.add(dirt.mul(0.4))));
    const stripes = mix(color(0x14130f), color(0xd2a21a), smoothstep(0.47, 0.53, angle)), lines = seam(q.x.add(0.7), 2.6).max(seam(q.y.add(0.9), 2.6));
    deck.colorNode = Fn(() => mix(mix(color(0x30373a), color(0x23292b), dirt).mul(fine.mul(0.12).add(0.9)).mul(lines.mul(0.7).oneMinus()), stripes, band))();
    deck.roughnessNode = float(0.5).sub(dirt.mul(0.14)).add(band.mul(0.15)); deck.metalnessNode = float(0.55).mul(band.oneMinus());
    const s = new T.Shape([[-26, -9], [26, -9], [26, 12], [-26, 12]].map(([x, y]) => new T.Vector2(x, y)));
    s.holes.push(new T.Path(ring(TUBE, 64).map((p) => new T.Vector2(p.x, p.y))));
    const floor = add(new T.ShapeGeometry(s), deck, scene);
    floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    // The tube under it: rings of light, and fire when the pod goes.
    const wall = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
    const y = positionWorld.y, rung = smoothstep(0.06, 0.03, y.div(1.1).fract().sub(0.5).abs().mul(1.1));
    wall.colorNode = vec3(0.03, 0.034, 0.036).add(vec3(1.5, 0.95, 0.25).mul(rung).mul(0.7)).add(vec3(5, 1.7, 0.4).mul(this.blast)).mul(smoothstep(-13, 0, y));
    add(new T.CylinderGeometry(TUBE, TUBE, 14, 48, 1, true).translate(0, -7, 0), wall, scene, false);
    add(lathe([[TUBE - 0.02, -0.12], [TUBE - 0.02, 0.05], [TUBE + 0.16, 0.05], [TUBE + 0.18, 0]], 64), k.steel, scene);

    // Racks of mines along the back wall.
    add(new T.PlaneGeometry(60, 16).translate(0, 7, WALL - 0.9), finish(0x1d2326, { rough: 0.7, metal: 0.4 }), scene, false);
    const shelves: T.BufferGeometry[] = [], GAP = 1.12, UP = 1.18;
    for (let r = 0; r < 8; r++) {
      const high = 0.3 + r * UP;
      shelves.push(block(0, high - 0.36, WALL - 0.3, 40, 0.09, 0.9, 0.01));
      for (let c = -14; c <= 14; c++) if (Math.sin(c * 12.9 + r * 78.2) > -0.86) this.spots.push(new T.Matrix4().compose(new T.Vector3(c * GAP, high + 0.03, WALL), new T.Quaternion().setFromEuler(new T.Euler(-0.12, 0, Math.sin(c * 3.1 + r) * 0.6)), new T.Vector3(1, 1, 1)));
    }
    for (let c = -5; c <= 5; c++) shelves.push(block(c * GAP * 3 + GAP * 1.5, 4.6, WALL - 0.05, 0.14, 9.6, 0.3, 0.02));
    add(mergeGeometries(shelves)!, k.mid, scene, false);
    const glow = new T.MeshBasicMaterial({ color: new T.Color(2.2, 1.7, 0.9) });
    for (const x of [-10.08, -3.36, 3.36, 10.08]) add(block(x, 9.6, WALL + 0.4, 5.4, 0.1, 0.1, 0.01), glow, scene, false);
    // One light for all of it: every light costs a phone time on every pixel.
    const lamp = new T.PointLight(0xffd9a0, 17, 9.5, 1.4); lamp.position.set(0, 7, WALL + 2.8); scene.add(lamp);
    // How well it has been going.
    for (const days of ['12', '0']) { const b = this.sign(days); b.position.set(-1.98, 6.3, -2.4); b.rotation.set(-0.12, 0.12, days === '0' ? -0.09 : 0.015); this.boards.push(b); this.hung.add(b); }
    scene.add(this.hung);
    add(mergeGeometries([-0.62, 0.62].map((x) => new T.CylinderGeometry(0.014, 0.014, 8, 6).translate(-1.98 + x, 10.9, -2.42)))!, k.steel, this.hung, false);
  }

  private sign(days: string): T.Mesh {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = 440; c.height = 340;
    g.fillStyle = '#d9d5c4'; g.fillRect(0, 0, 440, 340); g.fillStyle = '#2f6b2a'; g.fillRect(12, 12, 416, 92);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const write = (text: string, y: number, size: number, ink: string) => { g.fillStyle = ink; g.font = `700 ${size}px "Barlow Semi Condensed", Console, "Arial Narrow", sans-serif`; g.fillText(text, 220, y, 404); };
    write('SAFETY FIRST', 62, 64, '#f3f1e6'); write(days, 184, 150, days === '0' ? '#c02a16' : '#1b1b18'); write('DAYS SINCE A DROP', 296, 50, '#1b1b18');
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    const m = new T.Mesh(new T.BoxGeometry(1.7, 1.31, 0.05), new T.MeshStandardMaterial({ map: t, roughness: 0.7 }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  private buildBelt(): void {
    const { scene, kit: k } = this, g = new T.Group(), rubber = new T.MeshStandardNodeMaterial({ roughness: 0.85 });
    rubber.colorNode = vec3(0.035, 0.038, 0.04).mul(smoothstep(0.75, 0.95, positionGeometry.x.div(0.165).fract().sub(0.5).abs().mul(2)).mul(0.6).oneMinus());
    this.add(plate([{ x: -14, y: -0.4 }, { x: 14, y: -0.4 }, { x: 14, y: 0.4 }, { x: -14, y: 0.4 }], 0.12, -0.2, 0.02), rubber, g);
    this.add(mergeGeometries([-1, 1].map((s) => block(0, s * 0.44, -0.16, 28, 0.1, 0.24, 0.025)))!, k.mid, g);
    const jaw = mergeGeometries([block(0, 0, -0.06, 0.07, 0.62, 0.14, 0.02), block(0, 0.3, 0, 0.07, 0.12, 0.22, 0.02), block(0, -0.3, 0, 0.07, 0.12, 0.22, 0.02)])!;
    this.jaws = [this.add(jaw, k.yellow, g), this.add(jaw, k.yellow, g)]; // where the next one is held
    g.position.set(0, BELT.y, BELT.z); g.rotation.x = -Math.PI / 2 + 0.55;
    scene.add(g);
    this.add(mergeGeometries([-6, -2.4, 2.4, 6].map((x) => block(x, -0.05, BELT.z - 0.1, 0.16, 0.4, 0.16, 0.02)))!, k.dark, scene);
  }
}
