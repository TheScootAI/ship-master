import * as T from 'three/webgpu';
import { Fn, color, float, mix, positionGeometry, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { Point } from '../game/parts';
import { Rng } from '../game/rng';
import { MARKS, PANEL, type Mark, type Wire, type WireRun, type Zap } from '../game/wire';
import { reflections } from './bay';
import { Bolt, Ribbon, haze } from './bolt';
import { block, finish, kit, patches } from './gear';
import { smooth } from './planet';
import { Bits, type Bit } from './range';
import { SCALE, SIZE, Targets, type Plate } from './targets';
import { Cable, HELD_Z, HOME_Z, INKS, SEAT_Z, TOWER, Tower, electrode, mesh, plug, socket } from './tower';

const FOV = 27;
/** What has to fit in the picture: the board while you work, and the whole tower when it is switched on. */
const NEAR = { w: 6.3, low: -0.3, high: 9.9, eye: 1.6 }, WHOLE = { w: 10.4, low: -2.6, eye: 1.5, words: 104 };
const LINE = { y: TOWER.floor, z: 4.4, x: [-3.85, -1.3, 1.25, 3.7] }; // where the plates come up
const RISE = 0.14, TOPPLE = 0.34;
const RINGS = 64;

/** 0 to 1 between two moments after the wiring is over. The end is at Infinity until it comes, and that must never reach a light. */
const after = (run: WireRun, a: number, b: number) => (run.doneAt === Infinity ? 0 : smooth(run.doneAt + a, run.doneAt + b, run.time));

interface Place { wire: Wire; cable: Cable; haze: Ribbon; glow: ReturnType<typeof uniform<'float', number>>; plug: ReturnType<typeof plug>; tag: T.MeshStandardMaterial; z: number; crawl: Bolt; next: number; lit: number }
interface Look { at: T.Vector3; to: T.Vector3 }

/** The workshop where a Tesla Tower is wired: its open hatch up close, and then all of it, switched on. */
export class Workshop {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 3, 170);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 1, 3, 170);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 56 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private tower = new Tower(this.kit);
  private targets = new Targets(this.kit);
  private spare = new Map<string, Plate[]>();
  private line: { plate: Plate; name: string; x: number }[] = [];
  private plugs = new Map<Mark, ReturnType<typeof plug>>();
  private sockets = new Map<string, ReturnType<typeof socket>>();
  private cables: { cable: Cable; haze: Ribbon; glow: ReturnType<typeof uniform<'float', number>>; crawl: Bolt }[] = [];
  private posts: ReturnType<typeof electrode>[] = [];
  private lanes: T.Mesh[] = [];
  private arcs: Bolt[] = [];
  private strokes: Bolt[] = [];
  private places: Place[] = [];
  private marker: T.Mesh; private pointer: T.Mesh; private beacon = uniform(0);
  private run: WireRun | null = null;
  private last = 0;
  private rng = new Rng(9);
  private hemi = new T.HemisphereLight(0xa9c2cc, 0x16120c, 1);
  private sun = new T.DirectionalLight(0xfff0dc, 2.7);
  private lamp = new T.PointLight(0x63b4ff, 0, 14, 1.5); // whatever flashes on the board
  private show = new T.PointLight(0xffd9a8, 0, 16, 1.2); // on the plates
  private sky = new T.PointLight(0x74bcff, 0, 60, 1.1); // the tip of the mast
  private jolt = 0; private dim = 1;
  private sparks: Bits; private smoke: Bits;
  private corona: T.Mesh; private crown = uniform(0);
  private seen: Zap | null = null;
  private fired = 0; private nextStray = 0;
  private looks: { near: Look; whole: Look } = { near: { at: new T.Vector3(), to: new T.Vector3() }, whole: { at: new T.Vector3(), to: new T.Vector3() } };

  constructor() {
    const { scene, sun, rng } = this;
    scene.background = new T.Color(0x040607);
    scene.environment = reflections();
    scene.environmentIntensity = 0.75;
    scene.fog = new T.Fog(0x070c10, 48, 110);
    sun.position.set(-7, 15, 19);
    sun.target.position.set(0, 4, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.5;
    scene.add(this.hemi, sun, sun.target, this.lamp, this.sky, this.show, this.tower.group);
    this.show.position.set(1.2, 4.6, LINE.z + 3.4);
    this.buildRoom();

    for (const m of MARKS) { const p = plug(m, this.kit); p.group.visible = false; this.plugs.set(m, p); scene.add(p.group); }
    for (let i = 0; i < 6; i++) {
      const cable = new Cable(RINGS), glow = uniform(0), h = new Ribbon(RINGS, haze(glow)), crawl = new Bolt(rng);
      h.mesh.renderOrder = 6;
      this.cables.push({ cable, haze: h, glow, crawl });
      scene.add(cable.mesh, h.mesh, crawl.group);
    }
    for (let i = 0; i < 4; i++) { const e = electrode(this.kit); this.posts.push(e); scene.add(e.group); }
    for (let i = 0; i < 3; i++) { const b = new Bolt(rng); this.arcs.push(b); scene.add(b.group); }
    // Between two posts the enamel is burnt: that is where it jumps.
    const soot = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), sx = uv().x.sub(0.5).abs().mul(2), sy = uv().y.sub(0.5).abs().mul(2);
    soot.colorNode = mix(vec3(0.004, 0.005, 0.006), vec3(0.11, 0.05, 0.018), smoothstep(0.25, 0.7, sy));
    soot.opacityNode = smoothstep(1, 0.25, sy.add(patches(uv().mul(vec2(3, 0.7))).sub(0.5).mul(0.7))).mul(smoothstep(1, 0.8, sx)).mul(0.85);
    for (let i = 0; i < 3; i++) { const m = new T.Mesh(new T.PlaneGeometry(1, 0.36), soot); m.renderOrder = 1; this.lanes.push(m); scene.add(m); }
    for (let i = 0; i < 9; i++) { const b = new Bolt(rng); this.strokes.push(b); scene.add(b.group); }

    // What to do next, for those who like to be told: a ring around the socket, and one around its plug.
    const ring = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    const d = uv().sub(0.5).length().mul(2);
    ring.colorNode = vec3(2.4, 1.75, 0.25).mul(smoothstep(0.09, 0, d.sub(0.82).abs())).mul(this.beacon);
    this.marker = new T.Mesh(new T.PlaneGeometry(1.65, 1.65), ring); this.pointer = new T.Mesh(new T.PlaneGeometry(1.15, 1.15), ring);
    for (const m of [this.marker, this.pointer]) { m.renderOrder = 7; scene.add(m); }

    const hot = new T.MeshBasicMaterial({ color: new T.Color(2.2, 3.6, 5), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const way = new T.Vector3(), X = new T.Vector3(1, 0, 0);
    this.sparks = new Bits(new T.BoxGeometry(1, 0.03, 0.03), hot, 160, (o: T.Object3D, b: Bit) => {
      way.set(b.vx, b.vy, b.vz); const v = way.length(), k = 1 - b.age / b.life;
      if (v > 0.01) o.quaternion.setFromUnitVectors(X, way.divideScalar(v));
      o.scale.set(b.size * (0.05 + v * 0.035) * k, k * b.size, k * b.size);
    });
    const puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), q = uv().sub(0.5).mul(2);
    puff.colorNode = vec3(0.2, 0.22, 0.24);
    puff.opacityNode = smoothstep(1, 0.1, q.length()).mul(patches(uv().mul(0.55))).mul(0.34);
    this.smoke = new Bits(new T.PlaneGeometry(1, 1), puff, 26, (o: T.Object3D, b: Bit) => { const t = b.age / b.life; o.quaternion.copy(this.camera.quaternion); o.rotateZ(b.spin); o.scale.setScalar(b.size * (0.5 + 1.8 * Math.sqrt(t)) * Math.min(1, (1 - t) * 3)); });
    scene.add(this.sparks.mesh, this.smoke.mesh);

    const halo = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    halo.colorNode = vec3(0.13, 0.42, 1).mul(d.oneMinus().max(0).pow(4)).add(vec3(0.9, 2, 3.2).mul(d.oneMinus().max(0).pow(16))).mul(this.crown);
    this.corona = new T.Mesh(new T.PlaneGeometry(9, 9), halo);
    this.corona.renderOrder = 9;
    scene.add(this.corona);

    for (const [figure, n] of [['trooper', 2], ['berserker', 1], ['devastator', 1], ['salute', 1]] as const)
      this.spare.set(figure, Array.from({ length: n }, () => { const p = this.targets.make(figure); p.group.visible = false; p.holes.visible = false; scene.add(p.group); return p; }));
  }

  resize(w: number, h: number, run: WireRun): void {
    this.size = { w, h };
    const half = Math.tan((FOV * Math.PI) / 360), { top } = this.clear;
    const high = TOWER.ring + TOWER.lift + (run.wires.length - 1) * TOWER.out + 2.1;
    for (const [key, f] of [['near', NEAR], ['whole', { ...WHOLE, high }]] as const) {
      const bottom = this.clear.bottom + (key === 'whole' ? WHOLE.words : 0), open = (h - top - bottom) / h; // the verdict goes below the plates
      const far = Math.max((f.high - f.low) / 2 / (half * open), f.w / 2 / (half * (w / h)));
      // Room to spare goes to the top while you work, and is shared out for the big picture.
      const spare = 2 * half * far * open - (f.high - f.low), middle = f.low - (key === 'near' ? 0 : spare / 2) - (bottom / h) * 2 * half * far + half * far;
      this.looks[key].at.set(0, middle + f.eye, Math.sqrt(far * far - f.eye * f.eye));
      this.looks[key].to.set(0, middle, 0);
    }
    this.camera.aspect = w / h;
    this.monitorCamera.aspect = 0.82 / 0.56;
    this.monitorCamera.fov = w / h < 0.82 / 0.56 ? FOV : (2 * Math.atan((half * (w / h)) / (0.82 / 0.56)) * 180) / Math.PI;
    for (const c of [this.camera, this.monitorCamera]) c.updateProjectionMatrix();
    this.look(run);
  }

  /** From the hatch to the whole tower, once the wiring is over. */
  private look(run: WireRun, shake = 0): void {
    const { near, whole } = this.looks, back = after(run, 0.7, 1.8);
    const at = near.at.clone().lerp(whole.at, back), to = near.to.clone().lerp(whole.to, back), s = shake * (0.09 + 0.12 * back), t = run.time;
    at.x += s * Math.sin(t * 97); at.y += s * Math.sin(t * 83);
    for (const c of [this.camera, this.monitorCamera]) { c.position.copy(at); c.lookAt(to); c.updateMatrixWorld(); }
    const { sun } = this, r = back > 0 ? 15 : 7.5, cam = sun.shadow.camera;
    if (cam.right !== r) { Object.assign(cam, { left: -r, right: r, top: back > 0 ? 24 : 8, bottom: back > 0 ? -10 : -7, near: 2, far: 60 }); cam.updateProjectionMatrix(); }
  }

  /** Where on the board a spot on the page is. */
  toBoard(x: number, y: number, z = 0.35): Point {
    const c = this.camera, ray = new T.Vector3((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2, 0.5).unproject(c).sub(c.position);
    const p = c.position.clone().addScaledVector(ray, (z - c.position.z) / ray.z);
    return { x: p.x, y: p.y };
  }
  toPage(x: number, y: number, z = 0.35): Point {
    const v = new T.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }

  update(run: WireRun, dt: number, still: boolean): void {
    if (run !== this.run) this.begin(run);
    const t = run.time, step = Math.max(0, t - this.last);
    this.last = t;
    const zap = run.zaps.at(-1) ?? null, off = after(run, 0.8, 1.5);
    if (zap && zap !== this.seen) { this.seen = zap; this.shock(run, zap); }
    // The lamps go out with a shock, and come back slowly: one flash, no strobe.
    const dark = zap ? smooth(zap.at + 0.95, zap.at + 0.08, t) * (t >= zap.at ? 1 : 0) : 0;
    this.dim += ((1 - 0.72 * dark) * (1 - 0.42 * off) - this.dim) * Math.min(1, step * 22);
    this.hemi.intensity = this.dim; this.sun.intensity = 2.7 * this.dim;
    this.scene.environmentIntensity = 0.25 + 0.5 * this.dim;
    this.show.intensity = 26 * after(run, 1.4, 1.9) * (0.4 + 0.6 * this.dim);
    this.lamp.intensity *= Math.exp(-step * 9); this.sky.intensity *= Math.exp(-step * 6);
    this.jolt *= Math.exp(-step * 8);

    this.places.forEach((p) => this.lay(run, p, step, still));
    this.spark(run, still);
    this.point(run, still);
    this.finale(run, step, still);
    for (const b of [...this.arcs, ...this.strokes, ...this.places.map((p) => p.crawl)]) b.update(t);
    this.sparks.update(step, 12); this.smoke.update(step, -0.7);
    this.look(run, still ? 0 : this.jolt);
    this.corona.quaternion.copy(this.camera.quaternion);
  }

  /** Puts a cable and its plug where the game says they are. */
  private lay(run: WireRun, p: Place, dt: number, still: boolean): void {
    const { wire: w } = p, t = run.time, done = run.time > run.doneAt + 0.9;
    const want = w.state === 'held' ? HELD_Z : w.state === 'back' ? 0.8 : w.state === 'in' ? SEAT_Z : HOME_Z;
    p.z += (want - p.z) * Math.min(1, dt * (w.state === 'in' ? 30 : 16));
    const since = t - w.inAt, bump = w.state === 'in' && since < 0.3 ? 0.12 * Math.sin((since / 0.3) * Math.PI) * (1 - since / 0.3) : 0;
    // The path in even steps, so the bands on the cable do not swim.
    const { path } = w, lengths = [0];
    for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    const all = lengths.at(-1)!, points: T.Vector3[] = [];
    // The cable stops where the sleeve of the plug begins.
    const until = Math.max(0.05, all - 0.4);
    for (let i = 0, k = 1; i < RINGS; i++) {
      const at = (i / (RINGS - 1)) * until;
      while (k < path.length - 1 && lengths[k] < at) k++;
      const f = Math.min(1, (at - lengths[k - 1]) / Math.max(1e-6, lengths[k] - lengths[k - 1])), left = all - at;
      const out = smooth(0.85, 0.02, at); // out of the front of the duct, and down to the board
      const z = (at < 0.09 ? -0.24 : 0) + 0.12 + (p.z - 0.05 - 0.12) * smooth(Math.min(all, 0.7 + p.z * 0.9), 0.36, left) * (1 - out) + 0.36 * out;
      points.push(new T.Vector3(path[k - 1].x + (path[k].x - path[k - 1].x) * f, path[k - 1].y + (path[k].y - path[k - 1].y) * f, z));
    }
    for (let r = 0; r < 2; r++) for (let i = 1; i < RINGS - 1; i++) { points[i].x += ((points[i - 1].x + points[i + 1].x) / 2 - points[i].x) * 0.5; points[i].y += ((points[i - 1].y + points[i + 1].y) / 2 - points[i].y) * 0.5; }
    p.cable.lay(points);
    const { group, sleeve } = p.plug, end = points[RINGS - 1];
    group.position.set(w.plug.x, w.plug.y, p.z + bump);
    sleeve.rotation.z = Math.atan2(end.y - w.plug.y, end.x - w.plug.x);
    const live = run.live(w) && run.time < run.doneAt + 0.95 ? 1 : 0;
    p.lit += (live - p.lit) * Math.min(1, dt * 12);
    p.cable.live.value = p.lit;
    p.glow.value = p.lit * (still ? 0.62 : 0.6 + 0.1 * Math.sin(t * 7 + w.order * 2));
    p.haze.mesh.visible = p.lit > 0.01;
    if (p.haze.mesh.visible) p.haze.lay(points.map((q) => new T.Vector3(q.x, q.y, q.z + 0.02)), 0.5);
    p.tag.emissive.set(live ? 0x2f9dff : 0xf0b90d); p.tag.emissiveIntensity = live ? 1.1 : 0.32; p.tag.color.set(live ? 0x9fd6ff : 0xf0b90d);
    // Every now and then something runs along it.
    if (live && !done && t > p.next) {
      p.next = t + 0.5 + this.rng.next() * 1.3;
      const i = 6 + this.rng.int(RINGS - 22), a = points[i].clone(), b = points[i + 9 + this.rng.int(6)].clone();
      a.z = b.z = 0.26;
      p.crawl.strike(a, b, t, 0.2, { thick: 0.55, wild: 1.6, twigs: 1, power: 0.8 });
    }
  }

  /** The posts charge up, crackle, and jump. */
  private spark(run: WireRun, still: boolean): void {
    const t = run.time;
    let light = 0;
    run.gaps.forEach((g, i) => {
      const s = run.spark(g), a = this.ball(g.a), b = this.ball(g.b), arc = this.arcs[i];
      if (s.now === 'on') { arc.hold(a, b, t, { thick: 1.15, wild: 0.9, twigs: 2 }); light = 5; this.lamp.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, 1.3); }
      else if (s.now === 'warn') { // a first try, that does not get across
        if (!arc.busy && this.rng.next() < 0.5) { const from = i % 2 ? a : b, to = i % 2 ? b : a; arc.strike(from, from.clone().lerp(to, 0.14 + 0.16 * s.k).add(new T.Vector3(0, (this.rng.next() - 0.5) * 0.4, 0)), t, 0.09, { thick: 0.45, twigs: 1, wild: 1.5, power: 0.7 }); }
      } else if (t >= run.doneAt) arc.stop();
    });
    if (light && this.lamp.intensity < light) this.lamp.intensity = light;
    this.posts.forEach((p, i) => {
      if (i > run.gaps.length) return;
      const near = [run.gaps[i - 1], run.gaps[i]].filter(Boolean).map((g) => run.spark(g));
      p.charge.value = Math.max(...near.map((s) => (s.now === 'on' ? 1.6 : 0)));
      p.warn.value = p.charge.value ? 0 : Math.max(...near.map((s) => (s.now === 'warn' ? 0.35 + 0.65 * s.k : 0)));
    });
  }
  private ball(p: Point): T.Vector3 { return new T.Vector3(p.x, p.y, 0.4); }

  /** The hint: which one is next. */
  private point(run: WireRun, still: boolean): void {
    const w = run.next, idle = run.time - Math.max(1.15, ...run.wires.filter((q) => q.state === 'in').map((q) => q.inAt), ...run.zaps.map((z) => z.at)), eye = run.eye && !run.held ? run.eye : null;
    const told = run.zaps.at(-1)?.by === 'order' && run.time - run.zaps.at(-1)!.at < 3 && !run.held; // after a wrong one, it shows the right one
    const on = w && run.open && told ? smooth(0.5, 0.8, idle) : w && run.open && (run.rules.lit || idle > 6) ? smooth(0.2, 0.6, run.rules.lit ? idle : idle - 6) : 0;
    this.beacon.value = Math.max(on, eye ? 1 : 0) * (still ? 0.8 : 0.62 + 0.38 * Math.sin(run.time * 6));
    this.marker.visible = !!w && on > 0;
    this.pointer.visible = !!eye || (!!w && on > 0 && w.state === 'home');
    if (w) this.marker.position.set(w.socket.x, w.socket.y, 0.24);
    const p = eye ?? w;
    if (p) this.pointer.position.set(p.plug.x, p.plug.y, 0.36);
  }

  /** You touched it: from there it jumps to your hand, and out over the edges of the board toward you. */
  private shock(run: WireRun, zap: Zap): void {
    const { rng } = this, from = new T.Vector3(zap.x, zap.y, 0.4), t = run.time, tip = zap.wire.path.at(-1) ?? zap.wire.plug;
    this.jolt = 1.6;
    this.lamp.position.set(zap.x, zap.y, 2); this.lamp.intensity = 46;
    const turn = rng.next() * 6;
    for (let i = 0; i < 6; i++) {
      const a = turn + (i / 6) * Math.PI * 2 + (rng.next() - 0.5) * 0.6, far = 4 + rng.next() * 3.5;
      this.stroke(from, new T.Vector3(zap.x + Math.cos(a) * far, zap.y + Math.sin(a) * far, 3 + rng.next() * 2), t, 0.26 + rng.next() * 0.2, { thick: 1.5, power: 1.25 });
    }
    this.stroke(from, new T.Vector3(tip.x + 0.01, tip.y + 0.2, 1), t, 0.4, { thick: 1.6 });
    this.scatter(from, 46, 1.3);
  }
  private stroke(a: T.Vector3, b: T.Vector3, t: number, life: number, o: Parameters<Bolt['strike']>[4]): void { (this.strokes.find((s) => !s.busy) ?? this.strokes[0]).strike(a, b, t, life, o); }
  private scatter(at: T.Vector3, n: number, hard: number): void {
    const { rng } = this;
    for (let i = 0; i < n; i++) { const a = rng.next() * 6.3, v = (2 + rng.next() * 7) * hard; this.sparks.add({ x: at.x, y: at.y, z: at.z + 0.1, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 2, vz: rng.next() * 4, life: 0.25 + rng.next() * 0.5, size: 1 + rng.next() * 0.6 }); }
  }

  private finale(run: WireRun, dt: number, still: boolean): void {
    const t = run.time, { doneAt: done, wires } = run, n = wires.length, { rng, tower } = this, power = run.wired / n;
    const up = after(run, 0.85, 1.9), spring = up > 0.98 && !still ? 0.008 * Math.sin((t - run.mastAt) * 26) * Math.exp(-(t - run.mastAt - 0.3) * 6) : 0;
    const lit = this.tower.rings, shooting = t >= run.chargeAt;
    lit.forEach((r, i) => {
      const w = wires[i], on = !!w && w.state === 'in';
      // While you work each ring wakes with its wire. When it is switched on they fill up from the bottom.
      const play = on ? smooth(w.inAt + 0.15, w.inAt + 0.35, t) * (0.75 + 1.4 * Math.exp(-Math.max(0, t - w.inAt - 0.3) * 4)) : 0;
      const charge = on && done < Infinity ? smooth(run.mastAt + 0.2 + i * 0.1, run.mastAt + 0.35 + i * 0.1, t) * (shooting ? 1.1 : 1.7) : 0;
      r.glow.value = done < Infinity ? play * (1 - 0.6 * up) * (charge ? 0 : 1) + charge : play;
    });
    const glow = shooting ? (power === 1 ? 1 : 0.35 * power) * (still ? 1 : 0.85 + 0.15 * Math.sin(t * 43)) : done < Infinity ? smooth(run.mastAt + 0.5, run.chargeAt, t) * 0.6 * power : 0;
    this.crown.value = glow;
    tower.pose(up + spring, after(run, 0.55, 0.95), n, glow);
    const tip = tower.tip.getWorldPosition(new T.Vector3());
    this.corona.position.copy(tip); this.corona.visible = glow > 0.01;
    this.sky.position.set(tip.x, tip.y - 1, tip.z + 3);

    this.line.forEach((s, i) => this.stand(run, s, i, still));
    while (this.fired < run.bolts.length && t >= run.bolts[this.fired].at) {
      const b = run.bolts[this.fired++], s = this.line[b.spot], to = new T.Vector3(s.x, LINE.y + 1.5 * SCALE, LINE.z + 0.3);
      this.stroke(tip, to, t, 0.5, { thick: 3.4, power: 1.2, wild: 1.1 });
      this.stroke(tip, new T.Vector3(tip.x + (rng.next() - 0.5) * 9, tip.y + 1 + rng.next() * 2.5, tip.z), t, 0.32, { thick: 2, twigs: 2 });
      this.stroke(new T.Vector3(to.x - 0.7, to.y + 1.2, to.z + 0.1), new T.Vector3(to.x + 0.6, to.y - 1.6, to.z + 0.1), t, 0.55, { thick: 1.4, wild: 2 });
      this.sky.intensity = 420; this.lamp.position.set(to.x, to.y + 0.6, to.z + 2); this.lamp.intensity = 60;
      this.jolt = 1;
      this.scatter(to, 38, 1.5);
      for (let k = 0; k < 4; k++) this.smoke.add({ x: to.x + (rng.next() - 0.5), y: to.y - 0.6 + rng.next(), z: to.z + 0.4, vx: (rng.next() - 0.5) * 0.6, vy: 0.7 + rng.next() * 0.7, life: 1.5 + rng.next(), size: 1.5, spin: rng.next() * 6, age: -0.15 * k });
    }
    if (!shooting || t > run.saysAt + 2.6 || t < this.nextStray || !dt) return;
    // It never quite sits still. With coils missing this is all it can do.
    this.nextStray = t + (power === 1 ? 0.11 : 0.3) + rng.next() * 0.16;
    if (!run.wired) { if (t < run.chargeAt + 0.5) this.scatter(tip, 7, 0.4); return; }
    const a = rng.next() * Math.PI * 2, far = (power === 1 ? 1.4 + rng.next() * 2.2 : 0.5 + rng.next() * 0.9);
    this.stroke(tip, new T.Vector3(tip.x + Math.cos(a) * far, tip.y + Math.sin(a) * far, tip.z), t, 0.16, { thick: power === 1 ? 1.5 : 0.8, twigs: 2, wild: 1.4, power: power === 1 ? 1 : 0.6 });
    if (power === 1 && rng.next() < 0.3) { const y = TOWER.ring + rng.next() * (tip.y - TOWER.ring - 3); this.stroke(new T.Vector3(0.45, y, tip.z), new T.Vector3((rng.next() - 0.5) * 1.6, y + 2.2, tip.z), t, 0.2, { thick: 1, twigs: 1 }); }
  }

  /** The plates that find out whether it works. */
  private stand(run: WireRun, s: Workshop['line'][number], i: number, still: boolean): void {
    const t = run.time, at = run.doneAt + 1.6 + i * 0.07, { group } = s.plate;
    group.visible = t >= at;
    if (!group.visible) return;
    const rise = Math.min(1, (t - at) / RISE), since = t - at - RISE, hit = run.bolts.find((b) => b.spot === i)?.at ?? Infinity, d = t - hit, tall = SIZE.salute.y * SCALE + 0.5;
    let tip = !still && since > 0 ? 0.075 * Math.exp(-since * 9) * Math.sin(since * 38) : 0, turn = 0, x = s.x;
    if (d > 0) {
      const shakes = i === 3 ? 0.42 : 0.16, over = Math.min(1, Math.max(0, d - shakes) / TOPPLE);
      if (d < shakes && !still) { x += 0.07 * Math.sin(d * 95); turn = 0.05 * Math.sin(d * 71); }
      tip = -1.5 * (0.25 * over + 0.75 * over ** 2.3) + (over === 1 ? 0.1 * Math.max(0, Math.sin((d - shakes - TOPPLE) * 24)) * Math.exp(-(d - shakes - TOPPLE) * 9) : 0);
      turn += [-0.16, 0.22, -0.3, 0.2][i] * over;
    }
    group.position.set(x, LINE.y + 0.12 - (1 - rise * rise * (3 - 2 * rise)) * tall, LINE.z);
    group.rotation.set(tip, 0, turn);
  }

  /** What stands on the board belongs to one run. */
  private begin(run: WireRun): void {
    this.run = run; this.last = run.time; this.seen = null; this.fired = 0; this.nextStray = 0; this.jolt = 0; this.dim = 1;
    this.lamp.intensity = this.sky.intensity = 0;
    this.sparks.clear(); this.smoke.clear();
    this.hide();
    this.places = run.wires.map((wire, i) => {
      const { cable, haze: h, glow, crawl } = this.cables[i], p = this.plugs.get(wire.mark)!, key = `${wire.mark}${wire.order}`;
      let s = this.sockets.get(key);
      if (!s) { s = socket(wire.mark, wire.order, this.kit); this.sockets.set(key, s); this.scene.add(s.group); }
      s.group.visible = p.group.visible = cable.mesh.visible = true;
      s.group.position.set(wire.socket.x, wire.socket.y, 0);
      cable.ink.value.set(INKS[wire.mark]);
      this.tower.grommets[i].visible = true; this.tower.grommets[i].position.set(wire.home.x, PANEL.duct + 0.04, 0);
      return { wire, cable, haze: h, glow, crawl, plug: p, tag: s.tag, z: HOME_Z, next: 0, lit: 0 };
    });
    [run.gaps[0]?.a, ...run.gaps.map((g) => g.b)].forEach((q, i) => { if (q) { this.posts[i].group.visible = true; this.posts[i].group.position.set(q.x, q.y, 0); } });
    this.lanes.forEach((m, i) => { const g = run.gaps[i]; m.visible = !!g; if (g) { m.position.set((g.a.x + g.b.x) / 2, (g.a.y + g.b.y) / 2, 0.012); m.rotation.z = Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x); m.scale.x = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y); } });
    const second = run.seed % 2 ? 'berserker' : 'devastator', used = new Map<string, number>();
    this.line = ['trooper', second, 'trooper', 'salute'].map((name, i) => { const n = used.get(name) ?? 0; used.set(name, n + 1); return { plate: this.spare.get(name)![n], name, x: LINE.x[i] }; });
  }

  hide(): void {
    for (const b of [...this.arcs, ...this.strokes, ...this.cables.map((c) => c.crawl)]) b.stop();
    for (const c of this.cables) c.cable.mesh.visible = c.haze.mesh.visible = false;
    for (const p of this.plugs.values()) p.group.visible = false;
    for (const s of this.sockets.values()) s.group.visible = false;
    for (const p of [...this.posts.map((q) => q.group), ...this.tower.grommets, ...this.lanes]) p.visible = false;
    for (const list of this.spare.values()) for (const p of list) p.group.visible = false;
    this.marker.visible = this.pointer.visible = this.corona.visible = false;
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(run: WireRun): void {
    this.update(run, 0, true);
    for (const list of this.spare.values()) for (const p of list) { p.group.visible = true; p.group.position.set(0, 2, 3); }
    for (const c of this.cables) c.cable.mesh.visible = c.haze.mesh.visible = true;
    this.marker.visible = this.pointer.visible = this.corona.visible = true;
    const a = new T.Vector3(-1, 3, 1), b = new T.Vector3(1, 4, 1);
    for (const s of [...this.arcs, ...this.strokes, ...this.cables.map((c) => c.crawl)]) s.strike(a, b, 0, 1, {});
    this.lamp.intensity = this.sky.intensity = 1;
    this.run = null;
  }

  private buildRoom(): void {
    const { scene, kit: k } = this, g = positionGeometry;
    const deep = finish(0x20272b, { rough: 0.6, metal: 0.4, worn: 0.5 }), steel = finish(0x39434a, { rough: 0.5, metal: 0.45, worn: 0.7 });
    // The test chamber: walls of folded copper mesh and steel, to keep the lightning in.
    const panel = new T.MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0.35 });
    const cell = g.x.add(4).div(4), seam = smoothstep(0.012, 0.03, cell.fract().sub(0.5).abs().sub(0.5).abs()), rib = smoothstep(0.6, 0.95, g.y.div(0.42).fract().sub(0.5).abs().mul(2)), stain = patches(g.xy.mul(vec2(0.08, 0.13)));
    panel.colorNode = Fn(() => mix(vec3(0.13, 0.165, 0.18), vec3(0.2, 0.235, 0.25), stain).mul(rib.mul(0.5).oneMinus()).mul(seam.mul(0.8).add(0.2)))();
    const wall = mesh(new T.PlaneGeometry(80, 40), panel, scene);
    wall.position.set(0, 16, -8); wall.castShadow = false;
    const ground = finish(0x2a3034, { rough: 0.55, metal: 0.35, worn: 0.4 }), floor = mesh(new T.BoxGeometry(80, 0.4, 90), ground, scene);
    ground.colorNode = Fn(() => { const p = positionGeometry, tile = smoothstep(0.02, 0.05, p.x.div(3).fract().sub(0.5).abs().sub(0.5).abs().mul(3)).mul(smoothstep(0.02, 0.05, p.z.div(3).fract().sub(0.5).abs().sub(0.5).abs().mul(3))); return color(0x2c3337).mul(tile.mul(0.7).add(0.3)).mul(patches(p.xz.mul(0.12)).mul(0.4).add(0.7)); })();
    ground.roughnessNode = float(0.42).add(patches(positionGeometry.xz.mul(0.23)).mul(0.3));
    floor.position.set(0, TOWER.floor - 0.2, 6);
    const hazard = finish(0xffffff, { rough: 0.6, metal: 0.1, worn: 0.5 });
    hazard.colorNode = Fn(() => mix(color(0x15140f), color(0xd9a51c), smoothstep(0.46, 0.5, g.x.add(g.y).add(g.z).mul(0.9).fract().sub(0.5).abs().mul(2))).mul(patches(g.xy.mul(0.8)).mul(0.3).add(0.75)))();
    mesh(block(0, 0, 0, 30, 0.5, 0.1, 0.01), hazard, scene).position.set(0, TOWER.floor + 0.5, -7.9);
    // The slot the plates come out of.
    mesh([block(0, 0, 0.42, 12, 0.26, 0.2, 0.03), block(0, 0, -0.42, 12, 0.26, 0.2, 0.03)], steel, scene).position.set(0, TOWER.floor + 0.05, LINE.z);
    mesh(block(0, 0, 0, 12, 0.1, 0.04, 0), hazard, scene).position.set(0, TOWER.floor + 0.08, LINE.z + 0.54);
    for (const s of [-1, 1]) for (const x of [6.4, 12.4]) {
      mesh(block(0, 0, 0, 0.8, 40, 1.1, 0.06), deep, scene).position.set(s * x, 16, -7.2);
      // Grounding rods, one above the other.
      for (let i = 0; i < 6; i++) mesh([block(0, 0, 0, 0.3, 1.6, 0.3, 0.03), block(0, 0, 0.3, 0.1, 1.2, 0.3, 0.02)], k.copper, scene).position.set(s * x, 2 + i * 4.4, -6.5);
    }
    for (const y of [10.4, 17.4, 24.4]) mesh(block(0, 0, 0, 60, 0.5, 0.8, 0.05), deep, scene).position.set(0, y, -7.5);
    // Tall lamps on the wall, so the mast stands out against something.
    const tube = new T.MeshBasicMaterial({ color: new T.Color(0.5, 0.72, 0.8) });
    for (const s of [-1, 1]) {
      mesh(block(0, 0, 0, 0.7, 15, 0.3, 0.05), deep, scene).position.set(s * 4.1, 17.6, -7.85);
      for (const y of [13.9, 20.9]) { const o = new T.Mesh(new T.BoxGeometry(0.2, 5.8, 0.1), tube); o.position.set(s * 4.1, y, -7.65); scene.add(o); }
    }
    const rim = new T.DirectionalLight(0x86b4cc, 1.3);
    rim.position.set(16, 12, 3); rim.target.position.set(0, 6, 0);
    const rim2 = new T.DirectionalLight(0x86b4cc, 0.9);
    rim2.position.set(-16, 9, 1); rim2.target.position.set(0, 6, 0);
    scene.add(rim, rim.target, rim2, rim2.target);
  }
}
