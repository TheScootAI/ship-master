import * as T from 'three/webgpu';
import { Fn, color, float, mix, positionGeometry, positionWorld, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOXES, ORDERS, type PackRun, type Stray, type Stuff } from '../game/pack';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, HANG, Person } from './crew';
import { assemble, block, finish, kit, patches, plate, rect, stencil } from './gear';
import { smooth } from './planet';
import { BOX, SUPPLIES, THICK, clasp, lid, supplyPaint, tub } from './supplies';

const FOV = 25, PITCH = 0.115; // radians the camera looks down
const BENCH = 0.36, RIM = BENCH + BOX.h, BAR = 3.98; // how high the rollers are, the edge of a box on them, and the bar overhead
const HEAPS = [0.6, 0.74, 0.88, 1.02]; // how high each box is piled over its rim
const BURST = 14; // things that fly out and fall back in
const FRAME = { w: 2.62, low: -0.3, high: 4.1 };
const PODX = -3.1, TOP = 1.92, TUBE = 1.12; // where the pod stands, how high its cap is, and how wide the hole is
const CHUTE = new T.Vector3(0.9, 2.62, -0.12);
const WALL = -2.7;
const TOSS = 0.38, BIG = 1.15; // seconds, and how much larger than life the supplies are
/** Where things land that come out of a box. */
const SPOTS: [x: number, y: number, z: number][] = [[-0.5, 0, 0.8], [0.55, 0, 0.78], [-0.8, BENCH, 0.12], [0.8, BENCH, 0.14], [0.03, 0, 0.84], [-1.06, BENCH, -0.1]]; // on the deck and on the rollers, clear of the box and of the words below
const KINDS = Object.keys(SUPPLIES) as Stuff[];

const upright = (g: T.BufferGeometry) => g.rotateX(-Math.PI / 2);
const ring = (r: number, sides = 40): Point[] => Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; });
const lathe = (steps: [number, number][], sides = 40) => { const g = new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides).toNonIndexed(); g.deleteAttribute('uv'); return g; };
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
/** A point on the outside of a box, from the back of its right side (0) around the front to the back of its left (1), and which way out is. */
const around = (u: number): { x: number; z: number; nx: number; nz: number } => {
  const w = BOX.w / 2 - 0.05, d = BOX.d / 2 - 0.03, side = 2 * d, long = 2 * w, at = u * (2 * side + long);
  if (at < side) return { x: w, z: -d + at, nx: 1, nz: 0 };
  if (at < side + long) { const x = w - (at - side), lean = (x / w) ** 3 * 0.75; return { x, z: d, nx: lean, nz: Math.sqrt(1 - lean * lean) }; }
  return { x: -w, z: d - (at - side - long), nx: -1, nz: 0 };
};

/** One thing in a box: where it is in the pile, and how flat the pile has to be before it gives in. */
interface Item { kind: Stuff; nth: number; u: number; v: number; out: number; yields: number; turn: T.Quaternion; top: boolean; comes: number }

/** The packing line: a small box, a mountain of supplies, a chute that does not stop, and the crew member who makes it fit. */
export class Packing {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 2, 60);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 2, 60);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 56 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private paint = supplyPaint();
  private boxes: { group: T.Group; lid: T.Group; clasps: T.Mesh[] }[] = [];
  private stuff = new Map<Stuff, T.InstancedMesh>();
  private piles: Item[][];
  private core: T.Mesh;
  private packer = new Person(1, true);
  private face = new Face(0x5a3a20);
  private pod = new T.Group();
  private cap = new T.Group();
  private stowed: T.Group[] = [];
  private blast = uniform(0);
  private age = uniform(0);
  private smoke: T.Mesh;
  private fire = new T.PointLight(0xff8a3c, 0, 12, 1.2);
  private sun = new T.DirectionalLight(0xfff0d8, 3.1);
  private lamp: T.Mesh;
  private lampOn = new T.Color(0.2, 0.04, 0.01);
  private run: PackRun | null = null;
  private pan = 0;
  private jolt = 0;
  private bar!: T.Mesh;
  private straight!: Float32Array; // the bar as it was made
  private bent = false;
  private rung = { at: -9, x: 0 }; // when and where somebody last hit it
  private felt = { landed: 0, bonks: 0 }; // what the camera has already shaken for
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];

  constructor() {
    const { scene, sun } = this;
    scene.background = new T.Color(0x0b0e10);
    scene.fog = new T.Fog(0x0e1214, 13, 26);
    scene.environment = reflections();
    scene.environmentIntensity = 0.8;
    scene.add(new T.HemisphereLight(0xc3d2d8, 0x3a2f22, 0.69));
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 3.1, bottom: -2.6, near: 2, far: 18 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.015; sun.shadow.radius = 2.5;
    const back = new T.DirectionalLight(0x9fd4ff, 1.5);
    back.position.set(3, 5, -5);
    scene.add(sun, sun.target, back, this.fire);

    this.buildRoom();
    this.buildLine();
    this.buildPod();
    this.lamp = new T.Mesh(new T.CapsuleGeometry(0.058, 0.07, 6, 18), new T.MeshBasicMaterial({ color: this.lampOn }));
    this.lamp.position.set(CHUTE.x + 0.14, CHUTE.y + 0.72, CHUTE.z);
    scene.add(this.lamp);

    const parts = { tub: tub(), lid: lid(), clasp: clasp() };
    for (let i = 0; i < BOXES; i++) {
      const b = { group: new T.Group(), lid: new T.Group(), clasps: [] as T.Mesh[] };
      this.add(parts.tub, this.paint, b.group); this.add(parts.lid, this.paint, b.lid);
      for (const s of [-1, 1]) { const c = this.add(parts.clasp, this.paint, b.lid); c.position.set(s * 0.3, 0.035, BOX.d / 2 + 0.012); b.clasps.push(c); }
      b.group.add(b.lid);
      scene.add(b.group);
      this.boxes.push(b);
    }
    // The inside of the pile, which you only see between things.
    const lump = new T.BoxGeometry(BOX.w - 0.12, 1, BOX.d - 0.08, 10, 6, 6).translate(0, 0.5, 0), p = lump.attributes.position;
    for (let i = 0; i < p.count; i++) { const f = 1 + 0.16 * Math.sin(Math.PI * p.getY(i)) + 0.05 * (chance(Math.round(p.getX(i) * 90) + Math.round(p.getY(i) * 60) * 31 + Math.round(p.getZ(i) * 90) * 7) - 0.5); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); }
    lump.computeVertexNormals();
    this.core = this.add(lump, new T.MeshStandardMaterial({ color: 0x17191a, roughness: 0.9 }), scene);
    this.piles = ORDERS.map((o, i) => this.heapUp(o.stuff, i));
    for (const kind of KINDS) {
      const most = Math.max(...ORDERS.map((o) => o.stuff[kind] ?? 0)), m = new T.InstancedMesh(SUPPLIES[kind](), this.paint, most + SPOTS.length + BURST);
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
      this.stuff.set(kind, m); scene.add(m);
    }

    this.packer.head.add(this.face.group);
    scene.add(this.packer.body);

    const puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const q = uv().sub(0.5).mul(2), curl = patches(q.mul(vec2(0.5, 0.42)).add(vec2(0.2, this.age.mul(-0.22)))).mul(0.6).add(patches(q.mul(1.3).add(vec2(0, this.age.mul(-0.4)))).mul(0.4));
    puff.colorNode = vec3(0.34, 0.33, 0.31).mul(curl.mul(0.8).add(0.35)).add(vec3(1.7, 0.6, 0.14).mul(this.age.mul(-4).exp()));
    puff.opacityNode = smoothstep(1, 0.25, q.mul(vec2(1, 1.1)).length().add(curl.oneMinus().mul(0.5))).mul(smoothstep(0, 0.1, this.age)).mul(this.age.mul(-1.7).exp()).mul(0.95);
    this.smoke = new T.Mesh(new T.PlaneGeometry(1, 1), puff);
    this.smoke.renderOrder = 8;
    scene.add(this.smoke);
  }

  private add(g: T.BufferGeometry, m: T.Material, to: T.Object3D, shade = true): T.Mesh { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = shade; to.add(o); return o; }

  /** Finds a place in the pile for everything on the list. */
  private heapUp(list: Partial<Record<Stuff, number>>, box: number): Item[] {
    const all = (Object.entries(list) as [Stuff, number][]).flatMap(([kind, n]) => Array.from({ length: n }, (_, nth) => ({ kind, nth })));
    const odd = (k: Stuff) => ['rocket', 'belt', 'flag', 'boot', 'mug'].includes(k), plain = all.filter((a) => !odd(a.kind)).map((a, i) => ({ a, r: chance(i * 3.3 + box * 17) })).sort((p, q) => p.r - q.r).map((p) => p.a);
    const items: Item[] = [], lying = Math.round(plain.length * 0.15), wall = plain.length - lying, rows = Math.max(3, Math.round(HEAPS[box] / 0.125)), across = Math.ceil(wall / rows);
    const X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), basis = new T.Matrix4();
    const put = (thing: { kind: Stuff; nth: number }, u: number, v: number, out: number, way: T.Vector3, yields: number, top = false, roll = 0) => {
      const n = items.length, side = around(u);
      X.copy(way).normalize(); Z.set(side.nx, 0.12, side.nz); if (top) Z.set(0, 1, 0);
      if (Math.abs(Z.dot(X)) > 0.94) Z.set(0.1, 1, 0.1);
      Y.crossVectors(Z, X).normalize(); Z.crossVectors(X, Y);
      const turn = new T.Quaternion().setFromRotationMatrix(basis.makeBasis(X, Y, Z)).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), roll));
      items.push({ ...thing, u, v, out, yields, turn, top, comes: top ? 0.72 + 0.2 * chance(n) : 0.05 + 0.68 * v + 0.06 * chance(n * 5) });
    };
    plain.slice(0, wall).forEach((a, i) => {
      const row = i % rows, col = Math.floor(i / rows), r = (k: number) => chance(i * 7.7 + k * 13.1 + box * 101), u = Math.max(0.02, Math.min(0.98, (col + 0.5 + (row % 2 ? 0.25 : -0.25) + (r(1) - 0.5) * 0.4) / across)), v = (row + 0.5 + (r(2) - 0.5) * 0.35) / rows, s = around(u), along = (r(3) < 0.5 ? 1 : -1) * (r(4) < 0.28 ? 0.3 : 1);
      put(a, u, v, 0.02 + 0.07 * r(5), new T.Vector3(-s.nz * along + s.nx * (1.1 - Math.abs(along)), (r(6) - 0.5) * 1.5, s.nx * along + s.nz * (1.1 - Math.abs(along))), 0.08 + 0.82 * chance(i * 2.9 + box), false, r(7) * 6);
    });
    plain.slice(wall).forEach((a, i) => { const r = (k: number) => chance(i * 5.1 + k * 3.7 + box * 53); put(a, (i + 0.5) / lying, r(1), 0, new T.Vector3(r(2) - 0.5, 0.3 * (r(3) - 0.3), r(4) - 0.5), 0.99, true, r(5) * 6); });
    // And what will not lie down.
    all.filter((a) => odd(a.kind)).forEach((a, i) => {
      const r = (k: number) => chance(i * 9.1 + k * 4.3 + box * 71), left = i % 2 ? 1 : -1;
      if (a.kind === 'rocket') { const u = 0.5 + left * (0.27 + 0.16 * (a.nth >> 1)), s = around(u); put(a, u, 0.3 + 0.5 * r(1), 0.13, new T.Vector3(s.nx + 0.15 * left * -1, 0.35 + 0.35 * r(2), s.nz * 0.8 + 0.2), 0.1 + 0.12 * a.nth, false, r(3)); }
      if (a.kind === 'belt') put(a, a.nth ? 0.36 : 0.63, 0.5, 0.075, new T.Vector3(0.18 * left, -1, 0.08), 0.06, false, 0);
      if (a.kind === 'mug') put(a, 0.55, 0.7, 0.07, new T.Vector3(0.12, 1, 0.12), 0.2, false, 2.4);
      if (a.kind === 'flag') put(a, 0.3, 0.55, 0.13, new T.Vector3(0.62, 1, 0.3), 0.07, false, 0.5);
      if (a.kind === 'boot') put(a, 0.45, 0.42, 0.09, new T.Vector3(-0.2, -0.15, 1), 0.06, false, 0);
    });
    return items;
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = (h - top - bottom) / h;
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.96, 0]] as const).map(([c, a, share, slide]) => {
      const far = Math.max((FRAME.high - FRAME.low) / 2 / (half * share), FRAME.w / 2 / (half * a)), seen = 2 * half * far;
      // Room to spare goes over the packer's head.
      const y = (FRAME.high + FRAME.low) / 2 - slide * seen + Math.max(0, seen * share - (FRAME.high - FRAME.low)) * 0.4;
      c.aspect = a; c.updateProjectionMatrix();
      return { c, y, far };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void {
    const x = this.pan * PODX;
    for (const { c, y, far } of this.aims) { const cy = y + (y - 1) * 0; c.position.set(x + dx, cy + Math.sin(PITCH) * far + dy, Math.cos(PITCH) * far); c.lookAt(x + dx * 0.4, cy, 0); c.updateMatrixWorld(); }
    this.sun.position.set(x - 3.2, 8, 6.2); this.sun.target.position.set(x, 1.6, 0);
  }

  /** How far the lid is over the rim, in meters, with the bounce of the last landing in it. */
  private lidAt(run: PackRun, still: boolean): number {
    const { time: t, landed: l } = run, high = HEAPS[run.box], since = t - l.at, rest = run.heap;
    if (run.phase === 'latch') {
      const pull = 0.02 + 0.055 * smooth(0.1, 1, (t - run.phaseAt) / run.rules.holds), dip = l.from * Math.exp(-since * 45) * high;
      return dip + pull * (still ? 1 : 0.75 + 0.25 * Math.sin(t * 47)) * smooth(0, 0.15, since);
    }
    const going = (l.from - rest) * Math.exp(-since * 45), bounce = -0.2 * l.power * Math.sin(Math.min(since, 1) * 24) * Math.exp(-since * 7.5) * Math.min(1, rest * 3);
    const toss = run.strays.reduce((n, s) => n + (s.backAt === null ? 0 : 0.12 * Math.sin(Math.PI * smooth(0.12, 1, (t - s.backAt) / (TOSS * 1.3)))), 0);
    return Math.max(0, (rest + going + (still ? 0 : bounce)) * high + toss);
  }

  update(run: PackRun, dt: number, still: boolean): void {
    if (run !== this.run) { this.run = run; this.pan = 0; this.jolt = 0; this.felt = { landed: run.landed.at, bonks: run.bonks }; this.rung.at = -9; }
    if (run.landed.at !== this.felt.landed) { this.felt.landed = run.landed.at; this.jolt = Math.max(this.jolt, 0.25 + 1.1 * run.landed.power); }
    if (run.bonks !== this.felt.bonks) { this.felt.bonks = run.bonks; this.jolt = Math.max(this.jolt, 0.9); this.rung = { at: run.time, x: this.packer.body.position.x }; }
    this.ring(run.time - this.rung.at, still);
    const t = run.time, { phase } = run, pouring = phase === 'pour', since = t - run.phaseAt, swap = phase === 'swap' ? Math.min(1, since / 0.7) : 0;
    const atPod = phase === 'pod' || (phase === 'done' && run.done === BOXES);
    const go = atPod || phase === 'done' ? 1 : 0;
    this.pan = still ? go : this.pan + (go - this.pan) * (1 - Math.exp(-dt * (run.late ? 6 : 3.6)));
    if (Math.abs(go - this.pan) < 0.002) this.pan = go;

    const fill = pouring ? smooth(0, 1, since / 0.95) : 1, over = this.lidAt(run, still), high = pouring ? HEAPS[run.box] * smooth(0.02, 0.9, since / 0.95) : over;
    const moved = smooth(0, 1, swap);
    // The box on the line, the shut ones on their way to the pod, and the empty ones in the queue.
    this.boxes.forEach((b, i) => {
      const next = i - run.box, { group, lid: top } = b;
      const shut = i < run.done || i < run.box, here = i === run.box && !(phase === 'pod' || (phase === 'done' && run.done > i));
      group.visible = true;
      group.position.set(next * 1.62 - moved * 1.62 - (i < run.box ? 2 : 0) - (i === run.box ? moved ** 2 * 0.6 : 0), BENCH, 0);
      group.scale.set(1, 1, 1);
      if (i < run.box || (atPod && !here)) group.visible = false;
      const up = here && !shut ? over : 0, wild = here && phase === 'jump' ? Math.min(1, over * 1.6) : 0;
      const sway = still ? 0 : Math.sin(t * 5.3 + i) * 0.02 * wild;
      const [l, r] = run.latches, hold = here && phase === 'latch' ? ((l === null ? 1 : 0) - (r === null ? 1 : 0)) * 0.05 : 0;
      const land = pouring && here ? 1 : 0;
      top.visible = !(pouring && i === run.box) && i <= run.box; // it is on its way down with the packer
      top.position.set(0, BOX.h + up * (hold ? 0.6 : 1) + land, 0);
      top.rotation.set(0, 0, (chance(run.landed.at) - 0.5) * 0.16 * wild + sway - hold);
      b.clasps.forEach((c, s) => { const at = run.latches[s], k = shut || i > run.box ? 1 : at === null || !here ? 0 : Math.min(1, (t - at) / 0.07); c.rotation.x = -1.15 * (1 - k); });
      // It strains.
      if (here && !still) { const fat = phase === 'latch' ? 0.02 + 0.012 * Math.sin(t * 47) : 0.05 * Math.exp(-(t - run.landed.at) * 9) * run.landed.power; group.scale.set(1 + fat, 1 - fat * 0.5, 1 + fat); }
    });
    // The lid the packer brings along.
    const falls = pouring ? smooth(0.74, 1, since / 0.95) ** 2 : 0, b = this.boxes[run.box], lidTop = BENCH + BOX.h + HEAPS[run.box];
    if (pouring) { b.lid.visible = since > 0.7; b.lid.position.y = BOX.h + HEAPS[run.box] + (1 - falls) * (BAR - HANG - lidTop - 0.02); b.lid.rotation.z = 0.1 * (1 - falls); }

    this.poseStuff(run, high, fill, t, still);
    this.core.visible = !atPod && high > 0.03 && phase !== 'swap' && phase !== 'done';
    this.core.position.set(0, RIM - 0.05, 0); this.core.scale.set(1 + 0.12 * high, high + 0.05, 1 + 0.12 * high);

    this.posePacker(run, t, over, falls, dt, still);
    this.posePod(run, t, dt);
    const alarm = run.secondsLeft < 3 && run.shutAt === Infinity;
    this.lampOn.setRGB(3.4, 0.5, 0.08).multiplyScalar(pouring || alarm ? (still ? 0.7 : 0.25 + 0.75 * +(Math.sin(t * (alarm ? 13 : 24)) > 0)) : 0.07);
    this.jolt *= Math.exp(-dt * 9);
    const shake = still ? 0 : this.jolt * 0.035 + 0.05 * this.blast.value;
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  /** The bar gives where a head hits it, and hums for a while. */
  private ring(since: number, still: boolean): void {
    const p = this.bar.geometry.attributes.position as T.BufferAttribute, a = p.array as Float32Array, give = still || since > 1.2 ? 0 : 0.13 * Math.exp(-since * 5) * Math.cos(since * 46);
    if (!give && !this.bent) return;
    for (let i = 0; i < a.length; i += 3) a[i + 1] = this.straight[i + 1] + give * Math.exp(-((a[i] - this.rung.x) ** 2) * 1.6);
    p.needsUpdate = true; this.bent = !!give;
  }

  private poseStuff(run: PackRun, high: number, fill: number, t: number, still: boolean): void {
    const m = new T.Matrix4(), at = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(), none = new T.Matrix4().makeScale(0, 0, 0), spin = new T.Quaternion(), axis = new T.Vector3();
    const used = new Map(KINDS.map((k) => [k, 0])), next = (k: Stuff) => { const n = used.get(k)!; used.set(k, n + 1); return n; };
    const { phase } = run, busy = phase === 'pour' || phase === 'jump' || phase === 'latch', frac = high / HEAPS[run.box], pile = this.piles[run.box];
    const missing = new Map<Stuff, number>(); // what lies on the deck is not in the pile
    for (const x of run.strays) missing.set(x.kind, (missing.get(x.kind) ?? 0) + 1);
    if (busy) pile.forEach((it, i) => {
      if (it.nth < (missing.get(it.kind) ?? 0)) return;
      const settled = phase === 'pour' ? smooth(0, 1, (fill * 1.05 - it.comes) / 0.16) : 1;
      if (phase === 'pour' && fill * 1.05 < it.comes) return;
      const p = around(it.u), tight = phase === 'pour' ? 1 : smooth(it.yields - 0.1, it.yields + 0.05, frac), bulge = 0.2 * high ** 0.7 * Math.sin(Math.PI * Math.min(1, it.v)) ** 0.7;
      let size = (0.55 + 0.45 * tight) * BIG;
      if (it.top) {
        if (phase !== 'pour') return; // the lid is on them
        at.set((it.v - 0.5) * (BOX.w - 0.2), RIM + high + THICK[it.kind] * 0.5 + 0.05 * Math.sin(Math.PI * it.v), (it.u - 0.5) * (BOX.d - 0.16));
      } else {
        const out = it.out + bulge - (1 - tight) * 0.3 + (still || phase !== 'jump' ? 0 : 0.012 * Math.sin(t * 31 + i * 2.1) * Math.exp(-(t - run.landed.at) * 5));
        at.set(p.x + p.nx * out, RIM + 0.015 + it.v * high, p.z + p.nz * out);
        if (it.kind === 'belt') at.y -= 0.12 * (1 - Math.min(1, high * 2)); // it hangs out to the last
        if (tight < 0.02 || (phase === 'latch' && it.yields > 0.065)) return;
        if (phase === 'latch') size = 0.9;
      }
      q.copy(it.turn);
      if (settled < 1) { // out of the chute
        const k = settled, from = CHUTE;
        at.set(from.x + (at.x - from.x) * k, from.y + (at.y - from.y) * k * k + 0.1 * Math.sin(k * Math.PI), from.z + (at.z - from.z) * k);
        q.multiply(spin.setFromAxisAngle(axis.set(chance(i) - 0.5, chance(i + 9) - 0.5, 0.4).normalize(), (1 - k) * 7));
        size = BIG;
      }
      this.stuff.get(it.kind)!.setMatrixAt(next(it.kind), m.compose(at, q, s.setScalar(size)));
    });
    for (const x of run.strays) this.stuff.get(x.kind)!.setMatrixAt(next(x.kind), this.strayAt(run, x, high, m));
    const flew = t - run.burst; // most of what flies out falls back in
    if (flew < 0.75 && !still) for (let i = 0; i < BURST; i++) {
      const r = (n: number) => chance(run.burst * 7 + i * 3.7 + n * 11.3), kind = KINDS[i % 4], k = Math.max(0, Math.min(1, (flew - 0.08 * r(1)) / (0.42 + 0.25 * r(2)))), side = i % 2 ? 1 : -1, far = 4 * k * (1 - k);
      if (k <= 0 || k >= 1) continue;
      at.set(side * (0.34 + far * (0.25 + 0.4 * r(3))), RIM + high * 0.6 + far * (0.35 + 0.95 * r(4)), 0.3 + far * 0.3 * r(5));
      q.setFromAxisAngle(axis.set(r(6) - 0.5, r(7) - 0.5, 0.5).normalize(), k * 14 + i);
      this.stuff.get(kind)!.setMatrixAt(next(kind), m.compose(at, q, s.setScalar(1.1 * Math.min(1, 6 * k, 6 * (1 - k)))));
    }
    for (const [k, o] of this.stuff) { for (let i = used.get(k)!; i < o.count; i++) o.setMatrixAt(i, none); o.instanceMatrix.needsUpdate = true; }
  }

  /** Something that is out: up and over onto the deck, two bounces, and the same way back when it is thrown. */
  private strayAt(run: PackRun, x: Stray, high: number, m: T.Matrix4): T.Matrix4 {
    const [sx, sy, sz] = SPOTS[x.spot], side = Math.sign(sx), seam = new T.Vector3(side * 0.42, RIM + high * 0.6, 0.3), rest = new T.Vector3(sx, sy + THICK[x.kind] + (x.kind === 'mug' ? 0.02 : 0), sz), at = new T.Vector3(), age = run.time - x.outAt, FLY = 0.42;
    const lying = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, chance(x.id * 3.1) * 6));
    let roll = 0, size = 1.25; // a little larger than life, so you can hit it
    if (x.backAt !== null) {
      const k = Math.min(1, (run.time - x.backAt) / TOSS);
      at.lerpVectors(rest, seam, k); at.y += 1.1 * Math.sin(k * Math.PI) * (1 - 0.3 * k); roll = k * 9; size = 1.25 - 0.45 * k;
    } else if (age < FLY) { const k = age / FLY; at.lerpVectors(seam, rest, k); at.y += 0.75 * Math.sin(k * Math.PI); roll = (1 - k) * 11; } else {
      at.copy(rest);
      const b = (age - FLY) / 0.24;
      if (b < 1) { at.y += 0.17 * 4 * b * (1 - b); roll = (1 - b) * 1.4; } else if (b < 1.6) { const c = (b - 1) / 0.6; at.y += 0.04 * 4 * c * (1 - c); }
    }
    return m.compose(at, lying.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0.7, 0.7, 0), roll)), new T.Vector3(size, size, size));
  }

  private posePacker(run: PackRun, t: number, over: number, falls: number, dt: number, still: boolean): void {
    const { packer: p, face } = this, { body } = p, lidTop = RIM + over + BOX.lid, bar = BAR - HANG, zone = run.zone[1], since = t - run.phaseAt, hit = t - run.landed.at;
    body.rotation.set(0, Math.PI, 0);
    let x = 0, y = lidTop;
    const fear = Math.min(1, over * 1.1), soft = 0.34 * run.landed.power * Math.exp(-hit * 11);
    const time = still ? 0.4 : t;
    if (run.pose === 'gone') {
      y = TOP - 0.3 - Math.max(0, run.leaving) ** 2 * 9; x = PODX;
      p.flail(t); face.set(1, 1);
    } else if (run.phase === 'done' && run.done === BOXES && !run.stowaway && run.shutAt < Infinity && !run.late) { // off its lid and onto the bar, just in time
      const k = smooth(0, 1, (run.leaving + 0.04) / 0.28), lid = TOP - 0.3 * this.rammed(run, t);
      x = PODX; y = lid + (bar - lid) * k;
      if (k <= 0) p.balance(time, 0.25, soft); else if (k < 1) p.fly(k * 0.5, false); else p.dangle(time);
      face.set(0.55, -0.3, run.leaving > 0.9 && run.leaving < 1.05 ? 1 : 0);
    } else if (run.pose === 'leap') {
      const k = Math.min(1, since / 0.95), e = smooth(0, 1, k);
      x = PODX * e; y = bar + (TOP - bar) * k * k + 0.5 * Math.sin(k * Math.PI); y = Math.min(y, BAR - 1.8);
      p.fly(k, false); face.set(0.7, 0.4);
    } else if (run.pose === 'hang') {
      const k = run.phase === 'swap' ? smooth(0, 1, since / 0.2) : 1, top = lidTop;
      y = top + (bar - top) * k;
      if (falls) y = bar + (RIM + HEAPS[run.box] + BOX.lid - bar) * falls;
      if (k < 1 || falls > 0) p.fly(falls ? 0.5 + falls * 0.5 : k * 0.5, false); else p.dangle(time);
      face.set(falls ? 0.8 : 0.12, falls ? 0.8 : 0.35);
    } else {
      const pod = run.phase === 'pod' || (run.phase === 'done' && run.done === BOXES);
      if (pod) { x = PODX; y = TOP - 0.3 * this.rammed(run, t); }
      if (run.pose === 'air' && run.hop) {
        const k = (t - run.hop.at) / (run.hop.lands - run.hop.at);
        y = Math.min(y + run.up, BAR - 1.72);
        p.fly(k, run.hop.over);
        face.set(run.hop.over && k > 0.42 ? 0.9 : 0.35, run.hop.over && k > 0.42 ? 1 : -0.6, run.hop.over && k > 0.42 && k < 0.7 ? 1 : 0);
      } else if (run.pose === 'crouch') {
        const much = smooth(zone, 1, run.charge);
        p.windUp(run.charge, still ? 0 : 0.25 * smooth(run.zone[0], zone, run.charge) + much, t);
        face.set(0.08 + 0.5 * much, -1 + 1.7 * much);
      } else if (run.phase === 'latch') { p.balance(time * 1.8, 0.75, 0.05); face.set(0.75, 0.9); } else {
        p.balance(time, pod ? 0.25 : 0.2 + 0.8 * fear, soft);
        face.set(hit < 0.25 ? 0.6 : 0.1 + 0.2 * fear, hit < 0.25 ? -0.7 : -0.2 + fear);
      }
    }
    body.position.set(x, y, -0.02);
    body.visible = y > -2.5;
    void dt;
  }

  /** 0 to 1, how far the pod is shut: by the feet of the packer, or by itself when the time is up. */
  private rammed(run: PackRun, t: number): number { return run.phase !== 'done' ? 0 : smooth(0, 0.07, run.done === BOXES && !run.late ? t - run.landed.at : t - run.shutAt + 0.1); }

  private posePod(run: PackRun, t: number, dt: number): void {
    const gone = Math.max(0, run.leaving), full = run.done === BOXES, rammed = this.rammed(run, t);
    const open = full ? 0.26 * (run.phase === 'swap' ? smooth(0, 0.5, t - run.phaseAt) : 1) : 0; // the fourth box weighs it down as far as it opens its lid, so what the packer stands on is at TOP
    const deep = gone ** 2 * 9;
    this.pod.position.y = -open - 0.04 * rammed * +full - deep;
    this.pod.visible = deep < 14;
    this.cap.position.y = open * (1 - rammed);
    this.stowed.forEach((g, i) => { g.visible = i < run.done; g.position.z = 0.5 + (full ? 0.16 * (1 - rammed) * (i % 2 ? 1 : 0.6) : 0); });
    this.blast.value = smooth(0, 0.08, gone) * Math.exp(-gone * 2.6);
    this.age.value = gone; this.smoke.visible = gone > 0 && gone < 4;
    this.smoke.position.set(PODX, 0.6 + gone * 1.1, 0.9); this.smoke.scale.set(2.6 + gone * 2.4, 1.9 + gone * 2.4, 1);
    this.fire.position.set(PODX, -0.3, 0.4); this.fire.intensity = 60 * this.blast.value;
    void dt;
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void { this.smoke.visible = this.core.visible = true; }

  private toPage(v: T.Vector3): Point { v.project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** Page positions, for what the readouts point at. */
  strayPage(s: Stray): Point { const [x, y, z] = SPOTS[s.spot]; return this.toPage(new T.Vector3(x, y + 0.06, z)); }
  latchPage(side: 0 | 1): Point { return this.toPage(new T.Vector3(side ? 0.3 : -0.3, RIM - 0.04, BOX.d / 2)); }
  /** Beside the packer. */
  packerPage(): Point { const { x, y } = this.packer.body.position; return this.toPage(new T.Vector3(x, y + 0.85, 0)); }
  headPage(): Point { const { x, y } = this.packer.body.position; return this.toPage(new T.Vector3(x, y + 1.75, 0)); }

  private buildRoom(): void {
    const { scene, kit: k } = this, add = this.add.bind(this);
    const deck = new T.MeshStandardNodeMaterial(), q = positionGeometry.xy, d = q.sub(vec2(PODX, 0)).length();
    const dirt = patches(q.mul(0.34)), fine = patches(q.mul(2.1)), seam = (v: T.Node<'float'>, every: number) => smoothstep(0.006, 0.016, v.div(every).fract().sub(0.5).abs().mul(every)).oneMinus();
    const angle = q.y.atan(q.x.sub(PODX)).div(Math.PI * 2).mul(28).fract(), band = smoothstep(TUBE + 0.3, TUBE + 0.29, d).mul(smoothstep(TUBE + 0.09, TUBE + 0.1, d)).mul(smoothstep(0.12, 0.3, fine.add(dirt.mul(0.4))));
    const stripes = mix(color(0x14130f), color(0xd2a21a), smoothstep(0.47, 0.53, angle)), lines = seam(q.x.add(0.35), 1.3).max(seam(q.y.add(0.45), 1.3));
    deck.colorNode = Fn(() => mix(mix(color(0x3a4245), color(0x2a3134), dirt).mul(fine.mul(0.12).add(0.9)).mul(lines.mul(0.7).oneMinus()), stripes, band))();
    deck.roughnessNode = float(0.5).sub(dirt.mul(0.14)).add(band.mul(0.15)); deck.metalnessNode = float(0.5).mul(band.oneMinus());
    const s = new T.Shape([[-14, -5], [12, -5], [12, 5], [-14, 5]].map(([x, y]) => new T.Vector2(x, y)));
    s.holes.push(new T.Path(ring(TUBE, 56).map((p) => new T.Vector2(p.x + PODX, p.y))));
    const floor = add(new T.ShapeGeometry(s), deck, scene);
    floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    const wall = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), y = positionWorld.y, rung = smoothstep(0.035, 0.02, y.div(0.6).fract().sub(0.5).abs().mul(0.6));
    wall.colorNode = vec3(0.03, 0.034, 0.036).add(vec3(1.5, 0.95, 0.25).mul(rung).mul(0.7)).mul(smoothstep(-7, 0, y)).add(vec3(5, 1.5, 0.3).mul(this.blast).mul(smoothstep(-0.2, -3.4, y).add(0.05)));
    add(new T.CylinderGeometry(TUBE, TUBE, 8, 48, 1, true).translate(PODX, -4, 0), wall, scene, false);
    add(lathe([[TUBE - 0.01, -0.08], [TUBE - 0.01, 0.03], [TUBE + 0.07, 0.03], [TUBE + 0.08, 0]], 56).translate(PODX, 0, 0), k.steel, scene);

    // The wall: ribbed panels, uprights with a lit edge, and pipes along the top.
    const sheet = finish(0x55626a, { rough: 0.6, metal: 0.35, worn: 0.4 }), dark: T.BufferGeometry[] = [], mid: T.BufferGeometry[] = [], glow: T.BufferGeometry[] = [], steel: T.BufferGeometry[] = [];
    const panels: T.BufferGeometry[] = [];
    for (let i = -4; i <= 2; i++) {
      const x = i * 2.62 - 0.34;
      panels.push(block(x, 2.55, WALL - 0.12, 2.4, 4.2, 0.1, 0.03));
      for (let r = 0; r < 4; r++) mid.push(block(x, 0.62 + r * 0.1, WALL - 0.05, 2.1, 0.035, 0.05, 0.008));
      dark.push(block(x + 1.31, 2.7, WALL + 0.02, 0.17, 5.6, 0.34, 0.03));
      glow.push(block(x + 1.31, 2.9, WALL + 0.2, 0.03, 2.1, 0.02, 0.004));
    }
    dark.push(block(-1, 5, WALL, 18, 0.3, 0.5, 0.04), block(-1, 0.2, WALL, 18, 0.4, 0.3, 0.03));
    for (const [y, r] of [[4.62, 0.07], [4.42, 0.045]] as const) steel.push(new T.CylinderGeometry(r, r, 18, 10).toNonIndexed().rotateZ(Math.PI / 2).translate(-1, y, WALL + 0.3));
    for (const g of steel) g.deleteAttribute('uv');
    add(mergeGeometries(panels)!, sheet, scene, false);
    scene.add(assemble(k, { dark, mid, steel }));
    add(mergeGeometries(glow)!, new T.MeshBasicMaterial({ color: new T.Color(2, 1.45, 0.6) }), scene, false);

    const course = this.poster(); course.position.set(-0.98, 2.28, WALL + 0.03); scene.add(course);
    const note = this.notice(); note.scale.setScalar(0.84); note.position.set(PODX - 0.64, 2.66, WALL + 0.03); note.rotation.z = 0.03; scene.add(note);
    const more = this.notice2(); more.position.set(PODX + 0.82, 2.7, WALL + 0.03); more.rotation.z = -0.02; scene.add(more);
  }

  private picture(w: number, h: number, draw: (g: CanvasRenderingContext2D, u: number) => void): T.Mesh {
    const c = document.createElement('canvas'), u = 420, g = c.getContext('2d')!;
    c.width = w * u; c.height = h * u;
    draw(g, u);
    for (let i = 0; i < 260; i++) { g.fillStyle = chance(i) > 0.5 ? '#00000010' : '#ffffff12'; const s = 4 + chance(i + 0.4) * 60; g.fillRect(chance(i + 0.1) * c.width, chance(i + 0.2) * c.height, s, s * 0.3); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, roughness: 0.75 }));
    m.receiveShadow = true;
    return m;
  }
  /** The eight-week course, in full. */
  private poster(): T.Mesh {
    return this.picture(1.24, 1.9, (g, u) => {
      const font = (px: number, w = 700) => { g.font = `${w} ${px}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; }, W = 1.24 * u, H = 1.9 * u, mid = W / 2;
      g.fillStyle = '#e8e2cf'; g.fillRect(0, 0, W, H); g.fillStyle = '#1c3566'; g.fillRect(0, 0, W, 0.62 * u);
      g.fillStyle = '#f3cf35'; g.fillRect(0, 0.62 * u, W, 0.03 * u);
      g.textAlign = 'center'; g.fillStyle = '#f7f1dc'; font(0.17 * u); g.fillText('SUPERIOR', mid, 0.2 * u, W * 0.92); g.fillText('PACKING', mid, 0.36 * u, W * 0.92); font(0.13 * u); g.fillText('METHODOLOGY', mid, 0.51 * u, W * 0.92);
      const man = (x: number, y: number, s: number, jump: boolean) => { // a stick figure, as on every such sign
        g.strokeStyle = g.fillStyle = '#17191b'; g.lineWidth = s * 0.17; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); g.arc(x, y - s * 1.5, s * 0.2, 0, 7); g.fill();
        g.beginPath(); g.moveTo(x, y - s * 1.2); g.lineTo(x, y - s * 0.65);
        if (jump) { g.moveTo(x - s * 0.55, y - s * 1.6); g.lineTo(x, y - s * 1.12); g.lineTo(x + s * 0.55, y - s * 1.6); g.moveTo(x - s * 0.42, y - s * 0.22); g.lineTo(x - s * 0.36, y - s * 0.6); g.lineTo(x, y - s * 0.65); g.lineTo(x + s * 0.36, y - s * 0.6); g.lineTo(x + s * 0.42, y - s * 0.22); } else { g.moveTo(x, y - s * 1.1); g.lineTo(x + s * 0.62, y - s * 0.72); g.moveTo(x - s * 0.36, y); g.lineTo(x, y - s * 0.65); g.lineTo(x + s * 0.22, y); }
        g.stroke();
      };
      const box = (x: number, y: number, w: number, open: number) => { g.fillStyle = '#e9b91d'; g.strokeStyle = '#17191b'; g.lineWidth = 0.014 * u; g.fillRect(x - w / 2, y - w * 0.42, w, w * 0.42); g.strokeRect(x - w / 2, y - w * 0.42, w, w * 0.42); g.fillStyle = '#17191b'; if (open) for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(x - w * 0.4 + i * w * 0.1, y - w * 0.46 - chance(i) * open, w * 0.08, 0, 7); g.fill(); } g.fillRect(x - w * 0.55, y - w * 0.5 - open * 1.15, w * 1.1, w * 0.09); };
      g.textAlign = 'left'; g.fillStyle = '#17191b'; font(0.105 * u); g.fillText('WEEKS 1 TO 7', 0.08 * u, 0.8 * u); font(0.15 * u); g.fillText('PUSH.', 0.08 * u, 0.95 * u);
      man(0.72 * u, 1.14 * u, 0.2 * u, false); box(0.98 * u, 1.14 * u, 0.3 * u, 0.06 * u);
      g.fillStyle = '#17191b55'; g.fillRect(0.06 * u, 1.2 * u, W - 0.12 * u, 0.008 * u);
      g.fillStyle = '#17191b'; font(0.105 * u); g.fillText('WEEK 8', 0.08 * u, 1.35 * u); g.fillStyle = '#b3261c'; font(0.2 * u); g.fillText('JUMP.', 0.08 * u, 1.53 * u);
      man(0.86 * u, 1.66 * u, 0.26 * u, true); box(0.86 * u, 1.8 * u, 0.36 * u, 0);
    });
  }
  private notice(): T.Mesh {
    return this.picture(0.86, 0.62, (g, u) => { g.fillStyle = '#f0c62a'; g.fillRect(0, 0, 0.86 * u, 0.62 * u); g.strokeStyle = '#17150f'; g.lineWidth = 0.022 * u; g.strokeRect(0.03 * u, 0.03 * u, 0.8 * u, 0.56 * u); g.fillStyle = '#17150f'; g.textAlign = 'center'; g.font = `700 ${0.15 * u}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; g.fillText('MAXIMUM', 0.43 * u, 0.22 * u, 0.74 * u); g.fillText('4 BOXES', 0.43 * u, 0.37 * u, 0.74 * u); g.font = `600 ${0.085 * u}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; g.fillText('DO NOT ASK HOW', 0.43 * u, 0.51 * u, 0.74 * u); });
  }
  private notice2(): T.Mesh {
    return this.picture(0.8, 0.56, (g, u) => { g.fillStyle = '#e8e2cf'; g.fillRect(0, 0, 0.8 * u, 0.56 * u); g.fillStyle = '#b3261c'; g.fillRect(0, 0, 0.8 * u, 0.16 * u); g.textAlign = 'center'; g.font = `700 ${0.11 * u}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; g.fillStyle = '#fff6e6'; g.fillText('PACKERS', 0.4 * u, 0.122 * u, 0.7 * u); g.fillStyle = '#17150f'; g.fillText('EXIT BEFORE', 0.4 * u, 0.31 * u, 0.7 * u); g.fillText('LAUNCH', 0.4 * u, 0.45 * u, 0.7 * u); });
  }

  private buildLine(): void {
    const { scene, kit: k } = this, dark: T.BufferGeometry[] = [], steel: T.BufferGeometry[] = [], yellow: T.BufferGeometry[] = [], mid: T.BufferGeometry[] = [];
    const from = PODX + 1.75, to = 6.2, long = to - from, cx = (from + to) / 2, bare = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
    // Rollers between two rails.
    for (const s of [-1, 1]) { dark.push(block(cx, BENCH - 0.05, s * 0.4, long, 0.13, 0.06, 0.015)); yellow.push(block(cx, BENCH - 0.045, s * 0.434, long - 0.1, 0.03, 0.01, 0.002)); }
    for (let x = from + 0.09; x < to; x += 0.135) steel.push(bare(new T.CylinderGeometry(0.045, 0.045, 0.74, 12).rotateX(Math.PI / 2).translate(x, BENCH - 0.045, 0)));
    for (let x = from + 0.2; x < to; x += 1.32) for (const s of [-1, 1]) dark.push(block(x, 0.13, s * 0.36, 0.1, 0.28, 0.1, 0.015), block(x, 0.02, s * 0.36, 0.2, 0.04, 0.2, 0.01));
    // The stamping ground: a thick plate under the box, on springs.
    dark.push(block(0, 0.05, 0, 1.36, 0.1, 0.86, 0.02)); for (const x of [-0.5, 0.5]) for (const z of [-0.26, 0.26]) for (let i = 0; i < 4; i++) steel.push(bare(new T.TorusGeometry(0.06, 0.014, 6, 14).rotateX(Math.PI / 2).translate(x, 0.13 + i * 0.036, z)));
    // The bar, along the whole line.
    this.bar = this.add(new T.CylinderGeometry(0.026, 0.026, long + 6, 12, 90, true).rotateZ(Math.PI / 2).translate(cx - 2, BAR + 0.02, 0), k.steel, scene);
    this.straight = this.bar.geometry.attributes.position.array.slice() as Float32Array;
    for (let x = PODX - 1.4; x < to; x += 1.55) if (Math.abs(x) > 0.3 && Math.abs(x - PODX) > 0.3) dark.push(block(x, BAR + 0.42, 0, 0.07, 0.8, 0.07, 0.01), block(x, BAR + 0.02, 0, 0.1, 0.1, 0.1, 0.015));
    // The chute.
    const mouth = new T.Group(), sides = [-1, 1].map((s) => plate([{ x: -0.36, y: -0.1 }, { x: 0.9, y: 0.62 }, { x: 0.9, y: 1.1 }, { x: -0.3, y: 0.42 }], 0.03, s * 0.3, 0.006));
    mid.push(...sides.map((g) => g.translate(CHUTE.x + 0.26, CHUTE.y - 0.02, CHUTE.z)));
    const tray = (y0: number, y1: number) => { const a = Math.atan2(0.72, 1.26); return block(0, 0, 0, 1.45, 0.03, 0.6, 0.006).rotateZ(a).translate(CHUTE.x + 0.53, CHUTE.y + (y0 + y1) / 2, CHUTE.z); };
    dark.push(tray(0.2, 0.28), tray(0.72, 0.84));
    yellow.push(...[-1, 1].map((s) => block(0, 0, 0, 0.05, 0.54, 0.035, 0.008).rotateZ(-0.12).translate(CHUTE.x - 0.09, CHUTE.y + 0.14, CHUTE.z + s * 0.31)));
    const words = stencil('MISC.', 0.3, 0.13, '#e8e2cf'); words.position.set(CHUTE.x + 0.19, CHUTE.y + 0.36, CHUTE.z + 0.32); words.rotation.z = 0.52; mouth.add(words);
    scene.add(assemble(k, { dark, steel, yellow, mid }), mouth);
  }

  /** The resupply pod: a dark column with a wide cap, two racks to a side, and a drum for a foot. */
  private buildPod(): void {
    const { scene, kit: k, pod, cap } = this, add = this.add.bind(this), shell = finish(0x262b2f, { rough: 0.42, metal: 0.65, worn: 0.8 });
    pod.position.x = PODX; scene.add(pod); pod.add(cap);
    const w = 0.5, core = rect(0, 0, w, w, 0.12).map(({ x, y }) => ({ x: (x - y) * Math.SQRT1_2, y: (x + y) * Math.SQRT1_2 }));
    add(upright(plate(core, 1.72, 0, 0.02)).translate(0, 0.92, 0), shell, pod);
    add(lathe([[0, -4], [0.98, -4], [0.98, 0.2], [0.95, 0.24], [0.7, 0.25], [0.68, 0.3], [0, 0.3]]), shell, pod);
    add(lathe([[0.985, 0.04], [0.985, 0.1]]), k.yellow, pod);
    add(lathe([[0, TOP - 0.2], [0.62, TOP - 0.2], [0.78, TOP - 0.13], [0.9, TOP - 0.12], [0.93, TOP - 0.09], [0.93, TOP - 0.03], [0.9, TOP], [0.5, TOP], [0.48, TOP - 0.02], [0, TOP - 0.02]]), shell, cap);
    const lights = Array.from({ length: 10 }, (_, i) => block(0, TOP - 0.06, 0.93, 0.16, 0.035, 0.02, 0.004).rotateY((i / 10) * Math.PI * 2));
    add(mergeGeometries(lights)!, k.steel, cap);
    add(lathe([[0.4, TOP - 0.9], [0.42, TOP - 0.2]], 24), k.steel, cap); // the shaft it slides on
    const parts = { tub: tub(), lid: lid(), clasp: clasp() };
    for (const face of [-1, 1]) {
      const side = new T.Group(); side.rotation.y = face * 0.74; pod.add(side);
      const dark: T.BufferGeometry[] = [], steel: T.BufferGeometry[] = [];
      for (const y of [0.66, 1.38]) {
        for (const s of [-1, 1]) dark.push(block(s * 0.55, y, 0.5, 0.07, 0.56, 0.3, 0.02), block(s * 0.36, y - 0.33, 0.6, 0.1, 0.12, 0.2, 0.015));
        steel.push(new T.CylinderGeometry(0.05, 0.05, 0.62, 12).toNonIndexed().rotateZ(Math.PI / 2).translate(0, y - 0.335, 0.68));
      }
      for (const g of steel) g.deleteAttribute('uv');
      side.add(assemble(k, { dark, steel }));
      for (const y of [0.66, 1.38]) {
        const b = new T.Group(), lie = new T.Group();
        lie.rotation.x = Math.PI / 2; lie.position.set(0, 0, 0); // on its back, so that its lid faces you
        add(parts.tub, this.paint, lie); const top = new T.Group(); top.position.y = BOX.h; lie.add(top); add(parts.lid, this.paint, top);
        lie.scale.set(1, 0.8, 0.98);
        b.add(lie); b.position.set(0, y, 0.5); side.add(b); this.stowed.push(b);
      }
    }
  }
}
