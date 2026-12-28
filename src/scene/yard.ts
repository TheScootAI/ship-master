import * as T from 'three/webgpu';
import { Fn, float, mix, positionGeometry, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Point } from '../game/parts';
import { BEHIND, BLAST, BRICK, COURSE, CREW, FALL, FOOT, FUSE, OPENS, SINKS, WALL, type StackRun } from '../game/stack';
import { reflections } from './bay';
import { Face, Person } from './crew';
import { drum, rod } from './emplacement';
import { bare, chance, Puffs } from './fillings';
import { assemble, block, kit, model, patches, plate, stencil } from './gear';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

const FOV = 24, PITCH = 0.13; // radians the camera looks down
const FRAME = { w: 4.3, low: -0.75, high: 4.05 }; // what has to fit, on the plane of the wall
const THICK = 0.36, HANGS = 0.86; // the wall, and how far above it the crane holds things
const BACK = -1.75, BEAM = 4.02; // the wall behind the crew, and the crane's rail
const SPAN = 4, DOTS = 128; // meters and steps in the picture of how high the wall is
const GRENADE = { x: 0.32, z: 1.15 }; // where it comes to rest
const HAIR = [0x5a3a20, 0x17120f, 0x7a3b1d, 0x2c2622];

/** The yard where a wall is laid brick by brick, by a crane that never stands still. Then somebody throws a grenade at it, and the crew behind it finds out how good it is. */
export class Yard {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 2, 60);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 2, 60);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private bricks: T.InstancedMesh;
  private inks: T.Color[] = [];
  private lift = new T.Group();
  private launcher = new T.Group();
  private tip = new T.Group();
  private crane = new T.Group();
  private jaws: T.Group[] = [];
  private spread = new T.Group();
  private cables: T.Mesh[] = [];
  private guide: T.Mesh;
  private sees = uniform(0);
  private crew = CREW.map((x, i) => ({ x, person: new Person(i), face: new Face(HAIR[i], i % 2 === 0, i), dirty: 0, headless: false }));
  private grenade: T.Group;
  private fuse: T.Mesh;
  private boom = uniform(9);
  private ball: T.Mesh;
  private bang = new T.PointLight(0xffb070, 0, 14, 1.2);
  private gone = uniform(0);
  private glow: T.Mesh;
  private shine: T.Mesh;
  private crumbs: Bits; private sparks: Bits;
  private puffs = new Puffs(60);
  private heights = new Uint8Array(DOTS);
  private profile = new T.DataTexture(this.heights, DOTS, 1, T.RedFormat);
  /** 0 until the grenade has gone off, and 1 after it. */
  private sooty = uniform(0);
  private charred = new Map<T.Material, T.Material>();
  private run: StackRun | null = null;
  private last = 0;
  private landed = 0;
  private broke = 0;
  private jolt = 0;
  private went = false;
  private ready = false;
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];

  constructor() {
    const { scene, kit: k } = this;
    this.profile.minFilter = this.profile.magFilter = T.NearestFilter; this.profile.needsUpdate = true;
    scene.background = new T.Color(0x0a0d0e);
    scene.environment = reflections(); scene.environmentIntensity = 0.6;
    scene.add(new T.HemisphereLight(0xc3d3dc, 0x3d3226, 1.15));
    const sun = new T.DirectionalLight(0xffedd2, 3.3);
    sun.position.set(-3.6, 7.5, 6.5); sun.target.position.set(0, 0.9, -0.4);
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.018; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.8, bottom: -3.4, near: 2, far: 18 });
    const rim = new T.DirectionalLight(0x8fc4e8, 0.9); rim.position.set(4, 4, -5);
    scene.add(sun, sun.target, rim, this.bang);
    this.buildRoom();
    this.buildCrane();
    this.buildLauncher();

    const block1 = plate([{ x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: 0.5, y: 0.5 }, { x: -0.5, y: 0.5 }], 1, 0, 0.045);
    const clay = new T.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 }), w = positionWorld, front = smoothstep(0.05, 0.16, w.z), speck = patches(w.xy.mul(2.1).add(w.z)).mul(0.6).add(patches(w.xy.mul(6.7).add(w.z.mul(3))).mul(0.4));
    const soot = this.sooty.mul(front).mul(smoothstep(0.1, 0.75, patches(w.xy.mul(0.8)).mul(0.5).add(smoothstep(2.1, 0.2, w.xy.sub(vec2(GRENADE.x, 0.35)).length())))); // most of all where it went off
    clay.colorNode = mix(vec3(1).mul(speck.mul(0.34).add(0.8)), vec3(0.05), soot.mul(0.93)) as never; // times the color of each brick
    this.bricks = new T.InstancedMesh(block1, clay, 150); this.bricks.castShadow = this.bricks.receiveShadow = true; this.bricks.frustumCulled = false;
    for (let i = 0; i < 150; i++) this.bricks.setColorAt(i, new T.Color(1, 1, 1));
    scene.add(this.bricks);
    for (let i = 0; i < 24; i++) { const v = chance(i * 3.3), c = new T.Color(0xa3553a).lerp(new T.Color(v > 0.5 ? 0xbf7452 : 0x84412d), Math.abs(v - 0.5) * 1.6); this.inks.push(c); }

    // The lift that the wall stands on, and goes down with.
    this.lift.add(assemble(k, { steel: [block(0, -0.03, 0, WALL + 0.12, 0.06, THICK + 0.1, 0.012)], dark: [block(0, -0.16, 0, WALL, 0.2, THICK, 0.02)] })); scene.add(this.lift);

    // Light that comes down from what hangs there: that is where it will land.
    const ray = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, side: T.DoubleSide }), q = uv(), side = q.x.sub(0.5).abs();
    ray.colorNode = mix(vec3(0.9, 0.68, 0.22), vec3(0.35, 1.7, 0.3), this.sees).mul(smoothstep(0.485, 0.5, side).mul(1.1).add(0.1)).mul(mix(float(0.45), float(1), q.y));
    this.guide = new T.Mesh(new T.PlaneGeometry(1, 1), ray); this.guide.renderOrder = 4; scene.add(this.guide);
    // And a flash along a course that is laid perfectly.
    const gleam = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }); gleam.colorNode = vec3(1.1, 2, 0.8).mul(this.shone).mul(smoothstep(0.34, 0.42, q.y.sub(0.5).abs()).mul(smoothstep(0.5, 0.44, q.y.sub(0.5).abs())).add(0.07));
    this.shine = new T.Mesh(new T.PlaneGeometry(1, 1), gleam); this.shine.renderOrder = 5; scene.add(this.shine);

    for (const c of this.crew) { c.person.head.add(c.face.group); c.person.body.position.set(c.x, 0, -BEHIND); c.person.body.rotation.y = Math.PI; scene.add(c.person.body); this.char(c.person.body); }

    this.grenade = model('grenade', k); this.grenade.scale.setScalar(0.24); scene.add(this.grenade);
    this.fuse = new T.Mesh(new T.PlaneGeometry(0.5, 0.5), new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
    (this.fuse.material as T.MeshBasicNodeMaterial).colorNode = vec3(5, 0.7, 0.25).mul(smoothstep(0.5, 0, uv().sub(0.5).length()).pow(3)); this.fuse.renderOrder = 9; scene.add(this.fuse);
    const fire = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), f = uv().sub(0.5).mul(2);
    const lump = patches(f.mul(0.5).add(vec2(0.3, this.boom.mul(-0.12)))).mul(0.6).add(patches(f.mul(1.2).add(this.boom.mul(0.15))).mul(0.4)), heat = this.boom.mul(-6.5).exp();
    fire.colorNode = vec3(0.12, 0.115, 0.11).mul(lump.mul(0.9).add(0.35)).add(vec3(9, 4.2, 1.1).mul(heat).mul(lump.add(0.4)));
    fire.opacityNode = smoothstep(1, 0.35, f.length().add(lump.oneMinus().mul(0.55))).mul(this.boom.mul(-2).exp()).mul(smoothstep(0, 0.02, this.boom));
    this.ball = new T.Mesh(new T.PlaneGeometry(1, 1), fire); this.ball.renderOrder = 10; scene.add(this.ball);
    // What comes out of the slot when the pod under it goes.
    const jet = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), lick = patches(vec2(q.x.mul(1.4), q.y.mul(0.5).sub(this.gone.mul(1.6))));
    jet.colorNode = vec3(3.4, 1.25, 0.3).mul(lick.mul(0.8).add(0.35)).mul(smoothstep(1, 0, q.y).pow(1.6)).mul(smoothstep(0.5, 0.36, side)).mul(smoothstep(0, 0.1, this.gone)).mul(this.gone.mul(-2.4).exp());
    this.glow = new T.Mesh(new T.PlaneGeometry(WALL, 1).translate(0, 0.5, 0), jet); this.glow.renderOrder = 7; scene.add(this.glow);

    this.crumbs = new Bits(new T.TetrahedronGeometry(0.04), new T.MeshStandardMaterial({ color: 0xa5573b, roughness: 1 }), 130, (o, b) => { o.rotation.set(b.spin * b.age, b.spin * b.age * 0.7, b.x * 9); });
    const hot = new T.MeshBasicMaterial({ color: new T.Color(5, 2.6, 0.7), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), along = new T.Vector3(), X = new T.Vector3(1, 0, 0);
    this.sparks = new Bits(new T.BoxGeometry(1, 0.03, 0.03), hot, 90, (o, b) => { along.set(b.vx, b.vy, b.vz); const v = along.length(), s = 1 - b.age / b.life; if (v > 0.01) o.quaternion.setFromUnitVectors(X, along.divideScalar(v)); o.scale.set(b.size * (0.05 + v * 0.035) * s, s, s); });
    this.crumbs.mesh.castShadow = true; scene.add(this.crumbs.mesh, this.sparks.mesh, this.puffs.mesh);
  }
  private shone = uniform(0);

  /** 0 to 1: how much of the grenade's soot gets to this place. The wall keeps it off in its own shape. */
  private black(at: T.Node<'vec3'>, rough = 0.03): T.Node<'float'> {
    return Fn(() => {
      const near = float(BLAST.far), q = at.toVar(), k = near.div(near.sub(q.z)), y = float(BLAST.up).add(q.y.sub(BLAST.up).mul(k)), x = q.x.mul(k), fuzz = patches(q.xy.mul(3.1)).sub(0.5).mul(rough);
      const high = texture(this.profile, vec2(x.div(SPAN).add(0.5), 0.5)).r.mul(255 * COURSE);
      return smoothstep(-0.012, 0.012, y.add(fuzz).sub(high)).mul(this.sooty).mul(patches(q.xy.mul(1.7).add(q.z)).mul(0.1).add(0.9));
    })() as unknown as T.Node<'float'>;
  }
  /** Everything on this one can get sooty, and the soot stays where it hit, whatever they do afterwards. */
  private char(o: T.Object3D): void {
    o.traverse((m) => {
      if (!(m instanceof T.Mesh)) return;
      if (m.userData.goggles) return;
      m.userData.then = new T.Matrix4(); m.receiveShadow = true;
      if (m.userData.eye) return;
      const was = m.material as T.MeshStandardMaterial;
      if (!this.charred.has(was)) {
        const n = new T.MeshStandardNodeMaterial({ roughness: was.roughness, metalness: was.metalness }), then = uniform(new T.Matrix4()).onObjectUpdate(({ object }) => (object?.userData.then as T.Matrix4 | undefined) ?? new T.Matrix4()), s = this.black(then.mul(vec4(positionGeometry, 1)).xyz as unknown as T.Node<'vec3'>).toVar();
        const hue = (c: T.Color) => vec3(c.r, c.g, c.b);
        n.colorNode = mix(hue(was.color), vec3(0.028, 0.026, 0.025), s) as never; n.emissiveNode = hue(was.emissive).mul(was.emissiveIntensity).mul(s.oneMinus()) as never; n.roughnessNode = mix(float(was.roughness), float(1), s);
        this.charred.set(was, n);
      }
      m.material = this.charred.get(was)!;
    });
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const).map(([c, a, share, slide]) => {
      const far = Math.max((FRAME.high - FRAME.low) / 2 / (half * share), FRAME.w / 2 / (half * a)), seen = 2 * half * far, spare = Math.max(0, seen * share - (FRAME.high - FRAME.low));
      c.aspect = a; c.updateProjectionMatrix();
      return { c, y: (FRAME.high + FRAME.low) / 2 - slide * seen + spare * 0.3, far };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void {
    for (const { c, y, far } of this.aims) { c.position.set(dx, y + dy + far * Math.sin(PITCH), far * Math.cos(PITCH)); c.lookAt(dx, y + dy, 0); c.updateMatrixWorld(); }
  }
  /** Where something on the wall is on the page. */
  toPage(x: number, y: number, z = 0): Point { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: StackRun, dt: number, still: boolean): void {
    if (!this.ready) this.letter();
    const t = run.time;
    if (run !== this.run) {
      this.run = run; this.last = t; this.landed = run.courses.length; this.broke = run.rubble.length; this.jolt = 0; this.shone.value = 0; this.went = false; this.sooty.value = 0; this.profile.needsUpdate = true;
      this.crumbs.clear(); this.sparks.clear(); this.puffs.clear();
      for (const c of this.crew) { c.dirty = 0; c.person.body.traverse((o) => { if (o.userData.goggles) o.visible = false; }); }
    }
    const step = Math.min(0.5, Math.max(0, t - this.last)), since = t - run.bangAt; this.last = t;

    const sunk = run.sinking > 0 ? 2.75 * smooth(0, 1.05, run.sinking) + (since > SINKS + 2.1 ? (since - SINKS - 2.1) ** 2 * 9 : 0) : 0;
    this.poseCrane(run, t, still);
    this.poseCrew(run, t, still);
    this.scene.updateMatrixWorld();
    if (since >= 0 && this.sooty.value === 0) this.char0(run);
    this.poseWall(run, t, sunk, step, still);
    this.poseGrenade(run, t, still);

    this.boom.value = since > 0 && since < 5 ? since : 9;
    const b = this.boom.value; this.ball.visible = b < 3; this.ball.position.set(GRENADE.x, 0.5 + b * 0.45, 1.5); this.ball.scale.setScalar(1.3 + 2.7 * (1 - Math.exp(-b * 9)) + b * 0.5);
    this.bang.position.set(GRENADE.x, 0.7, 1.8); this.bang.intensity = b < 1.5 ? 60 * Math.exp(-b * 8) : 0;
    if (since >= 0 && since < 0.2 && !this.went) {
      this.went = true; this.jolt = 3.2;
      if (!still) for (let i = 0; i < 70; i++) { const a = chance(i) * 6.28, v = 2 + chance(i + 30) * 7; this.sparks.add({ x: GRENADE.x, y: 0.25, z: GRENADE.z, vx: Math.cos(a) * v, vy: chance(i + 60) * 6, vz: Math.sin(a) * v * 0.4, life: 0.25 + chance(i + 90) * 0.5, size: 1.3 }); }
      for (let i = 0; i < 14; i++) this.puffs.add(GRENADE.x + (chance(i) - 0.5) * 1.4, 0.3 + chance(i + 5) * 0.9, 0.9 + chance(i + 9) * 0.5, (chance(i + 2) - 0.5) * 3, 0.3 + chance(i + 3), 0.9 + chance(i + 4) * 0.8, 1.3 + chance(i + 6), [0.13, 0.125, 0.12, 0.6]);
    }
    const left = since - (SINKS + 2.1); this.gone.value = Math.max(0, left); this.glow.visible = left > 0 && left < 3; this.glow.scale.y = 0.7 + 1.5 * smooth(0, 0.25, left); this.glow.position.set(0, 0, 0.02);
    if (left > 0 && left < 0.5 && !still) this.puffs.add((Math.random() - 0.5) * WALL, 0.1, 0.1, (Math.random() - 0.5) * 0.8, 1 + Math.random(), 0.8, 1.6, [0.3, 0.29, 0.27, 0.45]);
    this.crumbs.update(step, 9, 0.02); this.sparks.update(step, 8); this.puffs.update(step);
    this.jolt *= Math.exp(-step * 8);
    const shake = still ? 0 : this.jolt * 0.026 + (left > 0 ? 0.05 * Math.exp(-left * 2.6) : 0);
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  /** The moment it goes off: what is where decides who gets what. */
  private char0(run: StackRun): void {
    for (let i = 0; i < DOTS; i++) this.heights[i] = run.heightAt(((i + 0.5) / DOTS - 0.5) * SPAN);
    this.profile.needsUpdate = true; this.sooty.value = 1;
    for (const c of this.crew) {
      c.dirty = 1 - run.cover(c.x); c.headless = !run.hidden(c.x, 1.55, BEHIND);
      c.person.body.traverse((o) => { if (o.userData.then) (o.userData.then as T.Matrix4).copy(o.matrixWorld); if (o.userData.goggles) o.visible = c.headless; });
    }
  }

  private poseWall(run: StackRun, t: number, sunk: number, dt: number, still: boolean): void {
    const { bricks } = this, m = new T.Matrix4(), at = new T.Vector3(), turn = new T.Quaternion(), size = new T.Vector3(), tilt = new T.Euler(); let n = 0;
    const lay = (from: number, to: number, row: number, put: (mid: number, w: number, i: number) => void) => { // cut where the bond says, as a mason would
      const start = Math.floor((from + WALL / 2) / BRICK - (row % 2) / 2) - 1;
      for (let i = start; i < start + 14; i++) { const l = Math.max(from, -WALL / 2 + (i + (row % 2) / 2) * BRICK), r = Math.min(to, -WALL / 2 + (i + 1 + (row % 2) / 2) * BRICK); if (r - l > 0.02) put((l + r) / 2, r - l, i); }
    };
    const put = (x: number, y: number, z: number, w: number, lean: number, spin: number, ink: number) => {
      if (n >= 150) return;
      m.compose(at.set(x, y, z), turn.setFromEuler(tilt.set(spin, 0, lean)), size.set(w - 0.014, COURSE - 0.014, THICK)); bricks.setMatrixAt(n, m); bricks.setColorAt(n++, this.inks[((ink % 24) + 24) % 24]);
    };
    const hit = still || t < run.bangAt ? 0 : Math.max(0, 1 - (t - run.bangAt) * 3);
    run.courses.forEach((c, row) => {
      const k = t - c.at, sag = still || k > 0.3 ? 0 : -0.02 * Math.sin(k * 21) * Math.exp(-k * 12);
      lay(c.from, c.to, row, (x, w, i) => put(x, (row + 0.5) * COURSE + sag - sunk, hit ? -0.03 * hit * chance(row * 7 + i) : 0, w, hit * 0.02 * (chance(row + i * 3) - 0.5), 0, row * 7 + i * 5));
    });
    // What the crane holds, or has just let go of.
    const { load, y } = this.loadAt(run, t), row = run.courses.length;
    if (load && run.phase === 'bricks') lay(-run.width / 2, run.width / 2, row, (x, w, i) => put(x + run.x, y + COURSE / 2, 0, w, 0, 0, row * 7 + i * 5));
    // What had nothing under it.
    run.rubble.forEach((r, j) => lay(r.from, r.to, r.row, (x, w, i) => {
      const k = t - r.at, q = chance(j * 5.1 + i), y0 = (r.row + 0.5) * COURSE, falls = Math.sqrt((2 * Math.max(0.02, y0 - 0.12)) / 9.8), after = Math.max(0, k - falls), rest = Math.min(1, after / 0.55), out = r.side * (0.5 + 0.7 * q), z = 0.32 + 0.5 * chance(j + i * 2.2), go = Math.min(k, falls) + (1 - (1 - rest) ** 2) * 0.22;
      if (k > 30) return;
      const flat = Math.round(((r.side * -1 * (2 + q * 3) * (falls + 0.35)) / (Math.PI / 2))) * (Math.PI / 2), lean = after > 0 ? flat * (0.75 + 0.25 * rest) : (flat * 0.75 * k) / falls, up = Math.abs(Math.sin(flat)) > 0.5 ? w / 2 : COURSE / 2;
      put(x + out * go, k < falls ? y0 - 4.9 * k * k : up + 0.12 * Math.abs(Math.sin(after * 9)) * (1 - rest), z * Math.min(1, k * 4), w, lean, 0, r.row * 7 + i * 5);
    }));
    bricks.count = n; bricks.instanceMatrix.needsUpdate = true; bricks.instanceColor!.needsUpdate = true;
    this.lift.position.y = -sunk;

    // Dust and noise for whatever has just come down.
    for (; this.landed < run.courses.length; this.landed++) {
      const c = run.courses[this.landed], y0 = this.landed * COURSE; this.jolt = Math.max(this.jolt, 0.5); if (c.perfect) this.shone.value = 1;
      for (let i = 0; i < 9; i++) this.puffs.add(c.from + (c.to - c.from) * chance(i + this.landed * 3), y0 + 0.02, THICK / 2 + 0.05, (chance(i * 2.7) - 0.5) * 1.2, 0.12, 0.26 + 0.16 * chance(i), 0.55, [0.62, 0.5, 0.42, 0.42]);
      if (c.perfect && !still) for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1; this.sparks.add({ x: s > 0 ? c.to : c.from, y: y0 + 0.05, z: 0.2, vx: s * (1 + 3 * chance(i)), vy: 1 + chance(i + 40) * 3, vz: chance(i + 7), life: 0.25 + 0.3 * chance(i + 3), size: 1 }); }
    }
    for (; this.broke < run.rubble.length; this.broke++) { const r = run.rubble[this.broke], cut = r.side < 0 ? r.to : r.from; for (let i = 0; i < 20; i++) this.crumbs.add({ x: cut, y: (r.row + chance(i)) * COURSE, z: (chance(i + 9) - 0.2) * THICK, vx: r.side * chance(i + 3) * 2.2, vy: chance(i + 5) * 2, vz: chance(i + 2) * 1.5, life: 60, size: 0.5 + chance(i + 1), spin: 9 }); }
    this.shone.value *= Math.exp(-dt * 5); this.shine.visible = this.shone.value > 0.02;
    const top = run.courses.at(-1); if (top) { this.shine.position.set((top.from + top.to) / 2, (run.courses.length - 0.5) * COURSE, THICK / 2 + 0.02); this.shine.scale.set(top.to - top.from + 0.1, COURSE + 0.12, 1); }

    const { launcher } = this, l = run.launcher, tall = run.courses.length * COURSE;
    launcher.visible = run.phase === 'launcher' ? load : !!l;
    if (run.phase === 'launcher') { launcher.position.set(run.x, y, 0); launcher.rotation.set(0, 0, 0); }
    else if (l?.stands) { launcher.position.set(l.x, tall - sunk, 0); launcher.rotation.set(0, 0, hit * 0.12 * Math.sin(t * 50)); }
    else if (l) { const k = t - l.at, s = l.x < 0 ? -1 : 1, f = Math.min(1, k / 0.5); launcher.position.set(l.x + s * 0.5 * f, Math.max(0.24, tall - 4.9 * k * k), 0.55 * f); launcher.rotation.set(0, 0, -s * 1.57 * f); }
    this.tip.rotation.x = -0.12 + (still ? 0 : 0.02 * Math.sin(t * 2));
  }

  /** Whether something hangs there or falls, and how high its underside is. */
  private loadAt(run: StackRun, t: number): { load: boolean; y: number } {
    const under = run.courses.length * COURSE, high = under + HANGS;
    if (run.phase === 'test') return { load: false, y: high };
    if (run.letGoAt !== null) return { load: true, y: high - HANGS * Math.min(1, ((t - run.letGoAt) / FALL) ** 2) };
    return { load: t >= run.readyAt - 0.2, y: high + (1 - smooth(-0.2, 0, t - run.readyAt)) * 1.2 };
  }

  private poseCrane(run: StackRun, t: number, still: boolean): void {
    const { crane, spread } = this, { y } = this.loadAt(run, t), held = run.letGoAt === null && run.phase !== 'test', off = run.letGoAt === null ? 0 : smooth(0, 0.16, t - run.letGoAt), rests = run.phase === 'test' ? smooth(0, 0.8, t - run.testAt) : 0;
    const x = run.phase === 'test' ? run.x : run.x, tall = run.phase === 'launcher' ? 0.66 : COURSE, high = held ? y + tall : run.courses.length * COURSE + HANGS + tall + off * 0.3 + rests * 1.6;
    crane.position.set(x, BEAM, 0);
    const w = run.phase === 'launcher' ? 0.3 : run.width, wide = Math.max(0.26, w), y0 = Math.min(BEAM - 0.3, high + 0.06);
    spread.position.set(x, y0, 0); spread.children[0].scale.x = wide;
    this.jaws.forEach((j, i) => { const s = i ? 1 : -1; j.position.set(s * (wide / 2 + 0.035), 0, 0); j.rotation.z = s * (0.05 + 0.75 * off + 0.75 * rests); });
    this.cables.forEach((c, i) => { const s = i ? 1 : -1, a = new T.Vector3(x + s * 0.11, BEAM - 0.1, 0), b = new T.Vector3(x + s * Math.min(wide * 0.36, 0.9), y0 + 0.04, 0), v = a.clone().sub(b); c.position.copy(b); c.scale.set(1, v.length(), 1); c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()); });
    const { guide } = this, up = run.courses.length * COURSE, on = held && run.rules.guide && t >= run.readyAt && run.time >= OPENS;
    guide.visible = on; if (on) { const mid = (run.under.from + run.under.to) / 2; guide.position.set(x, up + HANGS / 2, 0.02); guide.scale.set(run.phase === 'launcher' ? FOOT * 2 : run.width, HANGS, 1); this.sees.value = run.phase === 'launcher' ? +(Math.abs(x - mid) < (run.under.to - run.under.from) / 2 - FOOT * 0.4) : +(Math.abs(x - mid) <= run.rules.perfect * 1.6); }
    void still;
  }

  private poseCrew(run: StackRun, t: number, still: boolean): void {
    const since = t - run.bangAt, test = t - run.testAt, last = run.courses.at(-1), slip = t - (run.rubble.at(-1)?.at ?? -9), good = last?.perfect ? t - last.at : 9, s = still ? 0 : t;
    this.crew.forEach((c, i) => {
      const { person: p, face, x } = c, body = p.body, own = s + i * 1.7;
      body.visible = true; body.position.set(x, 0, -BEHIND); body.rotation.set(0, Math.PI, 0);
      const look = Math.max(-0.7, Math.min(0.7, (run.x - x) * 0.5));
      if (since > 0) {
        const shown = run.sinking - 0.75 - i * 0.12, dirty = c.dirty > 0.03;
        if (since < 0.9 && !still) { if (dirty) p.flinch(since * 0.7, t); else p.attend(own, 1, 1); } else if (shown < 0) { if (dirty) p.watch(0, 0, 0); else p.attend(own, 1, 1); } // stiff, until everybody can see it
        else if (dirty) { if (shown < 1.1) p.watch(0, 0, 0); else p.gag(own, Math.min(1, c.dirty * 2) * smooth(1.1, 1.5, shown)); } else { p.cheer(own); p.head.rotation.x = 0.14; }
        const blink = !still && Math.sin(t * 7 + i * 2) > 0.86; // the eyes are all that is left of them
        face.set(dirty ? (shown > 1.1 ? 0.7 : 0.15) : shown > 0 ? 0.9 : 0.3, dirty ? 1 : -0.1, since < 0.6 || blink ? 1 : 0); return;
      }
      if (test > 0) { // proud of it, all of them
        const down = smooth(FUSE - 0.6, FUSE - 0.35, test) * +(run.cover(x) > 0.9); // whoever has a wall gets down behind it
        if (test < FUSE - 0.75) p.salute(); else if (down > 0) p.attend(own, 1, down); else p.watch(own, 0, 0);
        if (!down) p.head.rotation.x = test > FUSE - 0.75 ? -0.16 : 0.08; face.set(test > FUSE - 0.75 ? 0.75 : 0.25, test > FUSE - 0.75 ? 1 : -0.6); return;
      }
      if (slip < 0.8 && !still) { p.flinch(slip * 0.8, t); face.set(0.8, 1); return; }
      if (good < 0.75 && !still) { p.cheer(own); p.head.rotation.x = 0.14; face.set(0.9, 0); return; }
      p.watch(own, 0, 0); p.head.rotation.set(run.letGoAt === null ? 0.3 : 0.12, -look, 0); face.set(run.letGoAt === null ? 0.12 : 0.6, 0.35);
    });
  }

  private poseGrenade(run: StackRun, t: number, still: boolean): void {
    const { grenade: g, fuse } = this, k = t - run.testAt - 0.45, on = k > 0 && t < run.bangAt; g.visible = on; fuse.visible = on;
    if (!on) return;
    // Over your shoulder, two bounces, and a last little roll.
    const hops: [number, number, number][] = [[0, 0.5, 0], [0.5, 0.78, 0.42], [0.78, 0.94, 0.12]], hop = hops.find(([a, b]) => k >= a && k < b), roll = smooth(0, 1.15, k), y = !hop ? 0 : hop[0] === 0 ? 1.75 * (1 - (k / 0.5) ** 2) + 0.9 * (k / 0.5) * (1 - k / 0.5) : hop[2] * 4 * ((k - hop[0]) / (hop[1] - hop[0])) * (1 - (k - hop[0]) / (hop[1] - hop[0]));
    g.position.set(-0.75 + (GRENADE.x + 0.75) * roll, 0.07 + y, 5.2 + (GRENADE.z - 5.2) * Math.min(1, k < 0.5 ? (k / 0.5) * 0.82 : 0.82 + 0.18 * smooth(0.5, 1.1, k)));
    g.rotation.set(1.57 * +(k > 0.5) + k * 9 * +(k < 0.5), 0.6, 1.5 - roll * 14);
    const beat = 3 + 11 * (k / (FUSE - 0.45)) ** 2, lit = still || Math.sin(k * beat * 3) > 0; fuse.position.copy(g.position).add(new T.Vector3(0, 0.05, 0.15)); fuse.scale.setScalar(lit ? 1.1 : 0.25);
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void { for (const o of [this.launcher, this.grenade, this.fuse, this.ball, this.glow, this.guide, this.shine]) o.visible = true; for (const c of this.crew) c.person.body.traverse((o) => { if (o.userData.goggles) o.visible = true; }); this.puffs.add(0, 1, 0, 0, 0, 1, 1, [0.5, 0.5, 0.5, 0.5]); this.puffs.update(0.01); this.run = null; }

  private letter(): void {
    this.ready = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z = BACK + 0.03) => { const m = stencil(text, w, h, ink); m.position.set(x, y, z); this.scene.add(m); };
    say('STAND BEHIND THE WALL', 3.3, 0.36, '#e6c33a', 0, 3.02); say('IF THERE IS ONE', 1.5, 0.22, '#c9cdc0', 0, 2.7);
    say('E/GL-21', 0.32, 0.085, '#d8dccf', 0, 0); const name = this.scene.children.at(-1)!; name.position.set(0, 0.13, 0.275); this.launcher.add(name);
    say('2 T', 0.3, 0.15, '#17150f', 0, 0); const load = this.scene.children.at(-1)!; load.position.set(0, 0.0, 0.185); this.crane.add(load);
  }

  private buildCrane(): void {
    const { crane, spread, kit: k } = this;
    crane.add(assemble(k, { yellow: [block(0, 0, 0, 0.56, 0.24, 0.36, 0.03)], dark: [block(0, -0.14, 0, 0.36, 0.1, 0.26, 0.02), block(0.36, 0.02, 0, 0.18, 0.18, 0.24, 0.03)], steel: [-0.2, 0.2].flatMap((x) => [bare(new T.CylinderGeometry(0.075, 0.075, 0.05, 20).rotateX(Math.PI / 2)).translate(x, 0.27, 0.13)]) }));
    const bar = assemble(k, { yellow: [block(0, 0.03, 0, 1, 0.07, 0.12, 0.004)] }); spread.add(bar);
    for (const s of [-1, 1]) { const j = assemble(k, { dark: [block(0, -0.09, 0, 0.035, 0.3, 0.2, 0.008), block(-s * 0.02, -0.21, 0, 0.05, 0.05, 0.22, 0.008)], steel: [bare(new T.CylinderGeometry(0.035, 0.035, 0.16, 14).rotateX(Math.PI / 2)).translate(0, 0.045, 0)] }); spread.add(j); this.jaws.push(j); }
    for (let i = 0; i < 2; i++) { const c = new T.Mesh(bare(new T.CylinderGeometry(0.011, 0.011, 1, 6)).translate(0, 0.5, 0), k.steel); c.castShadow = true; this.cables.push(c); this.scene.add(c); }
    crane.traverse((o) => { o.castShadow = false; }); // or it is the first thing one sees on the wall, right over the sign
    this.scene.add(crane, spread);
  }

  /** A short fat barrel, a drum of grenades and a shield, on a foot that fits on a wall. It looks away from the crew. */
  private buildLauncher(): void {
    const { launcher, tip, kit: k } = this, along = (steps: [number, number][], y: number, x = 0) => bare(new T.LatheGeometry(steps.map(([z, r]) => new T.Vector2(r, z)), 28).rotateX(Math.PI / 2).translate(x, y, 0));
    launcher.add(assemble(k, { dark: [block(0, 0.05, 0, FOOT * 2, 0.1, 0.5, 0.02), block(0, 0.13, 0.13, 0.4, 0.11, 0.26, 0.02), drum([[0, 0.1], [0.12, 0.1], [0.1, 0.24], [0, 0.24]], 24)], yellow: [block(0, 0.055, 0.255, FOOT * 2 - 0.08, 0.03, 0.01, 0.003)], steel: [-1, 1].flatMap((s) => [block(s * 0.17, 0.32, 0, 0.035, 0.28, 0.14, 0.01), bare(new T.CylinderGeometry(0.035, 0.035, 0.05, 14).rotateZ(Math.PI / 2)).translate(s * 0.2, 0.42, 0)]) }));
    tip.position.y = 0.42;
    tip.add(assemble(k, {
      dark: [block(0, 0, -0.08, 0.24, 0.2, 0.36, 0.03), along([[0.1, 0.095], [0.34, 0.095], [0.36, 0.085], [0.36, 0]], 0.01)],
      steel: [along([[0.34, 0.075], [0.56, 0.075], [0.56, 0.095], [0.64, 0.098], [0.655, 0.085], [0.655, 0.055], [0.5, 0.05], [0.5, 0]], 0.01), ...Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * 6.28; return bare(new T.CylinderGeometry(0.034, 0.034, 0.02, 12).rotateX(Math.PI / 2)).translate(0.24 + Math.cos(a) * 0.075, -0.03 + Math.sin(a) * 0.075, 0.13); }), rod([-0.05, 0, -0.26], [-0.09, 0.02, -0.4], 0.014, 8), rod([0.05, 0, -0.26], [0.09, 0.02, -0.4], 0.014, 8)],
      olive: [along([[-0.12, 0], [-0.12, 0.13], [0.12, 0.13], [0.12, 0]], -0.03, 0.24)], yellow: [along([[-0.05, 0.131], [-0.05, 0.135], [-0.01, 0.135], [-0.01, 0.131]], -0.03, 0.24)],
      mid: [plate([[-0.34, -0.12], [-0.12, -0.2], [-0.12, 0.24], [-0.3, 0.2]].map(([x, y]) => ({ x, y })), 0.03, 0.2, 0.01), plate([[0.12, 0.16], [0.4, 0.13], [0.36, 0.22], [0.12, 0.25]].map(([x, y]) => ({ x, y })), 0.03, 0.2, 0.01)],
    }));
    launcher.add(tip); this.scene.add(launcher);
  }

  private buildRoom(): void {
    const { scene, kit: k } = this, b = new Batch(), W = 5.4, slot = { w: WALL / 2 + 0.1, d: THICK / 2 + 0.09 };
    const floor = new T.Shape([[-W, -9], [W, -9], [W, 2], [-W, 2]].map(([x, y]) => new T.Vector2(x, y))); floor.holes.push(new T.Path([[-slot.w, -slot.d], [slot.w, -slot.d], [slot.w, slot.d], [-slot.w, slot.d]].map(([x, y]) => new T.Vector2(x, y))));
    b.add({ hex: 0x545d60, tile: 'floor', rough: 0.6, metal: 0.3, scale: 1 }, bare(new T.ShapeGeometry(floor).rotateX(-Math.PI / 2)));
    const lip = (x: number, z: number, w: number, d: number) => block(x, 0.004, z, w, 0.014, d, 0.002);
    b.add({ hex: 0xc2951a, tile: 'hazard', rough: 0.7, scale: 0.4 }, lip(0, slot.d + 0.07, 2 * slot.w + 0.28, 0.14), lip(0, -slot.d - 0.07, 2 * slot.w + 0.28, 0.14), lip(-slot.w - 0.07, 0, 0.14, 2 * slot.d), lip(slot.w + 0.07, 0, 0.14, 2 * slot.d));
    b.add({ hex: 0x15181a, rough: 0.9 }, block(0, -1.5, -slot.d - 0.02, 2 * slot.w, 3, 0.04, 0.001), block(-slot.w - 0.02, -1.5, 0, 0.04, 3, 2 * slot.d, 0.001), block(slot.w + 0.02, -1.5, 0, 0.04, 3, 2 * slot.d, 0.001), block(0, -3, 0, 2 * slot.w, 0.05, 2 * slot.d, 0.001));
    // Where everybody has to stand.
    b.add({ hex: 0xc9cdc0, rough: 0.85, metal: 0 }, ...CREW.flatMap((x) => [-0.1, 0.1].map((s) => block(x + s, 0.005, -BEHIND + 0.02, 0.09, 0.01, 0.26, 0.002))));
    // The wall behind them: plates, a ledge, ribs and two lamps.
    b.add({ hex: 0x7f8a8c, tile: 'wall', rough: 0.72, metal: 0.15, scale: 1.1 }, block(0, 4.6, BACK - 0.1, 2 * W, 10.6, 0.2, 0.02));
    b.add({ hex: 0x2f373b, rough: 0.55, metal: 0.45 }, block(0, 0.12, BACK + 0.04, 2 * W, 0.24, 0.12, 0.02), ...[-2.35, 2.35].map((x) => block(x, 4.6, BACK + 0.07, 0.22, 10.6, 0.18, 0.03)), block(0, 3.5, BACK + 0.05, 2 * W, 0.12, 0.14, 0.02));
    b.add({ hex: 0x59646a, rough: 0.4, metal: 0.7 }, ...[0, 1, 2].map((i) => rod([-W, 3.72 + i * 0.13, BACK + 0.12], [W, 3.72 + i * 0.13, BACK + 0.12], 0.035 + 0.01 * (i % 2))));
    b.add({ hex: 0xffe9c4, glow: 6 }, ...[-2.35, 2.35].map((x) => block(x, 1.7, BACK + 0.17, 0.07, 1.5, 0.02, 0.008)));
    // The crane's rail.
    b.add({ hex: 0xb98d14, rough: 0.55, metal: 0.2, tile: 'plain' }, block(0, BEAM + 0.3, 0, 2 * W, 0.05, 0.3, 0.01), block(0, BEAM + 0.62, 0, 2 * W, 0.05, 0.3, 0.01), block(0, BEAM + 0.46, 0, 2 * W, 0.3, 0.05, 0.005));
    b.add({ hex: 0x252b2f, rough: 0.6, metal: 0.4 }, block(0, BEAM + 1, -0.8, 2 * W, 0.3, 0.4, 0.03), ...[-2.6, -1.3, 0, 1.3, 2.6].map((x) => block(x, BEAM + 0.46, 0.06, 0.05, 0.28, 0.1, 0.008)));
    // More bricks, and a bucket, for the next wall.
    const pile: T.BufferGeometry[] = []; for (let y = 0; y < 3; y++) for (let i = 0; i < 3 - y; i++) for (const s of [-1, 1]) pile.push(block(s * (2.02 + i * 0.4 + y * 0.2 - (y ? 0.02 * chance(i + y) : 0)), 0.115 + y * 0.225, 1.5 - 0.06 * chance(i + y * 3 + s), 0.37, 0.215, 0.34, 0.012).rotateY(0));
    b.add({ hex: 0x9c5238, rough: 0.95, metal: 0, tile: 'cloth', scale: 0.6 }, ...pile.filter((_, i) => i % 2 === 0)); b.add({ hex: 0x7f4330, rough: 0.95, metal: 0, tile: 'cloth', scale: 0.6 }, ...pile.filter((_, i) => i % 2));
    const all = coating(false), own = all.colorNode!, rough = all.roughnessNode!, s = this.black(positionWorld as unknown as T.Node<'vec3'>, 0.02).toVar(), p = positionWorld, floorSoot = this.sooty.mul(smoothstep(1.2, 0.4, p.y)).mul(smoothstep(1.9, 0.3, p.xz.sub(vec2(GRENADE.x, GRENADE.z)).length().add(patches(p.xz.mul(1.3)).mul(0.5)))), dirt = p.z.lessThan(-0.3).select(s.mul(0.9), floorSoot).clamp(0, 1);
    all.colorNode = mix(vec4(own as never).xyz, vec3(0.03, 0.028, 0.026), dirt) as never; all.roughnessNode = mix(rough as never, float(0.95), dirt) as never;
    const mesh = new T.Mesh(b.build(), all); mesh.receiveShadow = true; scene.add(mesh);
    scene.add(assemble(k, { steel: [drum([[0, 0.02], [0.13, 0.02], [0.17, 0.3], [0.155, 0.3], [0.12, 0.05], [0, 0.05]], 24).translate(-1.45, 0, 1.62)], rubber: [rod([-1.45, 0.05, 1.62], [-1.28, 0.52, 1.56], 0.014, 8)] }));
  }
}

