import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, mix, normalView, positionLocal, positionViewDirection, positionWorld, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import type { Point } from '../game/parts';
import type { PrismGun } from '../game/config';
import { BACK, BESIDE, BURNS, CHARGE, COLS, facing, FAR, LOOKS, MID, NEXT, OPENS, RISES, ROWS, SWAP, type Burnt, type PrismRun } from '../game/prism';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, rod } from './emplacement';
import { ball, bend, chance, Puffs } from './fillings';
import { block, kit, plate, stencil } from './gear';
import { cannon } from './lasercannon';
import { barrel, foot as footing, TALL, TURNS, yoke } from './lasersentry';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { Bits } from './range';
import { Targets } from './targets';

// The bench where the light of a Laser Cannon is put straight. One meter is one unit, the top of the bench is at zero, and the cannon lies on it
// pointing away from you (-z), in two parts with a tray of crystals between them. You look down on that, and the range shows in a viewer behind it.
// A Laser Sentry is put straight here too. Its barrel hangs from a hook and goes after its target from column to column, and at the end the sentry gets up.

const CELL = 0.125, BEAM = 0.1, TRAY = 0.058; // how far apart the crystals are, how high the light runs, and the tray under it
const FLOOR = -0.92, EDGE = 0.425; // where the tray ends, and the parts of the cannon begin
const BLACK: Coat = { hex: 0x1f2426, rough: 0.45, metal: 0.5, worn: 0.5 }, STEEL: Coat = { hex: 0xaab2b4, rough: 0.26, metal: 0.9 }, YELLOW: Coat = { hex: 0xe0b21c, rough: 0.5, metal: 0.1 }, OLIVE: Coat = { hex: 0x4a4d33, rough: 0.55, metal: 0.3, worn: 0.6 }, RUBBER: Coat = { hex: 0x101213, rough: 0.85, metal: 0.05 };
const MOST = 15, LINES = 18; // crystals on a tray, and pieces of light
const xOf = (x: number) => (x - MID) * CELL, zOf = (y: number) => ((ROWS - 1) / 2 - y) * CELL;
/** The figures on the range: how big each is, and how high its chest is. */
const FIGURES = [{ figure: 'trooper', size: 1, chest: 1.5 }, { figure: 'devastator', size: 0.9, chest: 1.55 }, { figure: 'hulk', size: 0.88, chest: 1.46 }] as const;
const VIEW = { w: 0.5, h: 0.25, deep: 0.55, figure: 0.085, stand: 0.052 };
const TILT = 0.98; // how steeply you look down

interface Thing { group: T.Group; loose: T.Group; base: T.Vector3 }

export class LightBench {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(30, 1, 0.1, 30);
  readonly monitorCamera = new T.PerspectiveCamera(34, 0.82 / 0.56, 0.1, 30);
  /** Page pixels taken by the readouts. */
  clear = { top: 110, bottom: 80 };
  private size = { w: 1, h: 1 };
  private seat = { at: new T.Vector3(), to: new T.Vector3(), dx: 0, dy: 0 }; private fitted = '';
  private coat = coating(false);
  private guns: Record<PrismGun, { back: T.Mesh; front: T.Mesh; wall: T.Mesh }>; private claw = new T.Group();
  private plate: T.Mesh; private post: T.Mesh; private hook: T.Mesh; private arrows: T.Mesh; private gates: T.InstancedMesh;
  private glass: T.InstancedMesh; private mounts: T.InstancedMesh; private posts: T.InstancedMesh; private lit: T.InstancedBufferAttribute;
  private cores: T.InstancedMesh; private halos: T.InstancedMesh; private pools: T.InstancedMesh; private spots: T.InstancedMesh; private fans: T.InstancedMesh; private shut: T.Mesh;
  private viewer = new T.Group(); private figures: { group: T.Group; falls: T.Group; hole: T.Mesh; sign: T.Mesh }[] = []; private far: T.Mesh; private farHalo: T.Mesh; private burn: T.Mesh;
  private things = {} as Record<Exclude<Burnt, 'crew'>, Thing>; private flames: T.InstancedMesh; private bread: T.Object3D; private leaves: T.Object3D; private stump: T.Object3D;
  private crew: { body: T.Group; person: Person; face: Face };
  private puffs = new Puffs(60); private crumbs: Bits;
  private red = new T.PointLight(0xff3a18, 0, 2.4, 1.6); private near = new T.PointLight(0xffe2ba, 1.1, 5, 1.4);
  private power = uniform(0.4); private hum = uniform(0); private picked = uniform(0); private ring: T.Mesh;
  private what: PrismGun = 'lasercannon'; private run: PrismRun | null = null; private last = 0; private smoke = 0; private o = new T.Object3D(); private lifts: number[] = [];

  constructor() {
    const { scene, camera } = this;
    scene.background = new T.Color(0x07090c); scene.environment = reflections(); scene.environmentIntensity = 0.55;
    scene.add(new T.HemisphereLight(0xb8c8dc, 0x3a3022, 0.6), camera, this.red, this.near); this.red.position.set(0, 0.35, 0); this.near.position.set(-0.7, 0.9, 0.9);
    const key = new T.DirectionalLight(0xffe2ba, 2.5); key.position.set(-1.5, 3.4, -0.9); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.006; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.1, bottom: -1.1, near: 1, far: 6 }); scene.add(key, key.target);
    this.buildRoom();
    this.guns = { lasercannon: { back: this.mesh(cannon('drum')), front: this.mesh(cannon('rest')), wall: this.mesh(this.farWall('lasercannon')) }, lasersentry: { back: this.mesh(yoke()), front: this.mesh(barrel()), wall: this.mesh(this.farWall('lasersentry')) } };
    for (const g of Object.values(this.guns)) scene.add(g.back, g.front, g.wall);
    this.plate = this.mesh(footing('plate')); this.post = this.mesh(footing('post')); scene.add(this.plate, this.post); for (const o of [this.plate, this.post]) o.position.z = EDGE + TURNS;
    const hang = new Batch(); hang.add(YELLOW, block(0, 0, 0, 0.05, 0.016, 0.16, 0.004), ...[-1, 1].map((s) => block(0, -0.02, s * 0.074, 0.05, 0.05, 0.012, 0.003)), block(0, 0.024, 0, 0.03, 0.036, 0.04, 0.004)); hang.add(STEEL, rod([0, 0.04, 0], [0, 4, 0], 0.006, 8)); this.hook = this.mesh(hang.build()); scene.add(this.hook);
    const arrows = new Batch();arrows.add({ ...YELLOW, glow: 0.35 }, ...[0, 0.022].flatMap((z) => [-1, 1].map((s) => block(0, TRAY + 0.0015, 0, 0.03, 0.002, 0.008, 0.0005).rotateY(-s * 0.7).translate(s * 0.0105, 0, -0.388 + z)))); this.arrows = this.mesh(arrows.build(), false); scene.add(this.arrows); // this way in
    const gate = new Batch(); gate.add({ hex: 0x343b3e, rough: 0.4, metal: 0.6, worn: 0.7 }, block(0, 0, 0, 0.093, 0.078, 0.012, 0.003)); gate.add({ ...YELLOW, tile: 'hazard', scale: 0.06 }, block(0, 0.0395, 0, 0.088, 0.002, 0.011, 0.0005)); gate.add(STEEL, ...[-1, 1].map((s) => block(s * 0.03, 0.01, 0.007, 0.006, 0.04, 0.003, 0.001)));
    this.gates = this.many(gate.build(), this.coat, COLS); this.gates.castShadow = this.gates.receiveShadow = true;

    // The crystals: glass with a gold back, each on a dial of its own. All of them are one shape.
    const L = BACK * CELL, high = 0.078, up = (g: T.BufferGeometry) => g.rotateX(-Math.PI / 2); // drawn as the rules see the tray, from above
    const q = Math.SQRT1_2 * L, corners = [{ x: q, y: -q }, { x: q, y: q }, { x: -q, y: q }]; // the open corner looks to the upper right
    const inner = corners.map(({ x, y }) => ({ x: x * 0.95 + 0.0015, y: y * 0.95 + 0.0015 }));
    const g = up(plate(inner, high, 0, 0.004)).translate(0, BEAM, 0); this.lit = new T.InstancedBufferAttribute(new Float32Array(MOST * 2), 2); g.setAttribute('spark', this.lit);
    this.glass = this.many(g, this.crystal(), MOST); this.glass.renderOrder = 4; this.glass.castShadow = false;
    const m = new Batch(), foot = TRAY + 0.004, slant = (geo: T.BufferGeometry) => geo.rotateY(-Math.PI / 4), leg = 2 * L;
    m.add({ hex: 0x343b3e, rough: 0.35, metal: 0.75 }, drum([[0.0585, foot - 0.006], [0.0585, foot + 0.002], [0.054, foot + 0.005], [0, foot + 0.005]], 40)); for (let i = 0; i < 24; i++) m.add(i % 6 ? STEEL : { hex: 0xf2ecd8, rough: 0.5, glow: 0.1 }, block(0.0545, foot + 0.0045, 0, i % 6 ? 0.004 : 0.008, 0.002, i % 6 ? 0.0012 : 0.003, 0.0002).rotateY((i / 24) * Math.PI * 2));
    m.add({ hex: 0xd9a441, rough: 0.24, metal: 0.55, worn: 0.2 }, slant(block(0, BEAM + 0.001, 0.0035, leg * 0.97, high + 0.008, 0.005, 0.0012))); // behind it, away from the open corner
    m.add(BLACK, slant(block(0, BEAM + 0.002, 0.009, leg * 0.42, high * 0.62, 0.008, 0.002)), ...[-1, 1].map((s) => slant(block(s * L * 0.97, BEAM, 0.002, 0.007, high + 0.014, 0.011, 0.002)))); m.add(STEEL, ...[-1, 1].map((s) => slant(ball(0.0035, s * L * 0.97, BEAM + high / 2 + 0.008, 0.002, 1, 0.5, 1, 8))));
    this.mounts = this.many(m.build(), this.coat, MOST); this.mounts.castShadow = this.mounts.receiveShadow = true;
    const c = new Batch(); c.add({ hex: 0x7c2418, rough: 0.4, metal: 0.2, worn: 0.7 }, drum([[0.041, TRAY], [0.041, 0.13], [0.036, 0.137], [0, 0.137]], 28)); c.add(STEEL, drum([[0.049, TRAY], [0.049, 0.066], [0.041, 0.068]], 28), drum([[0.0425, 0.112], [0.0425, 0.12]], 28), drum([[0.0425, 0.084], [0.0425, 0.09]], 28)); c.add(BLACK, drum([[0.017, 0.137], [0.017, 0.148], [0.012, 0.151], [0, 0.151]], 18), bend([[0.012, 0.146, 0], [0.034, 0.156, 0.01], [0.054, 0.12, 0.016], [0.053, TRAY, 0.018]], 0.0045, 7, 18));
    c.add(STEEL, ...[0, 1, 2, 3].map((k) => drum([[0.005, 0.066], [0.005, 0.071], [0, 0.072]], 6).translate(0.0455 * Math.cos(k * 1.57 + 0.8), 0, 0.0455 * Math.sin(k * 1.57 + 0.8))));
    this.posts = this.many(c.build(), this.coat, 3); this.posts.castShadow = this.posts.receiveShadow = true;

    // The light: a hard core, what it does to the air, what it does to the tray, a spot at every end and corner, and colors at every crystal.
    const glow = (color: (k: T.Node<'float'>, l: T.Node<'float'>) => unknown) => { const mat = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }); mat.colorNode = color(uv().y.sub(0.5).abs().mul(2) as never, uv().sub(0.5).length().mul(2) as never) as never; return mat; };
    const flat = () => new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), { power, hum } = this, ripple = positionWorld.x.add(positionWorld.z).mul(60).sub(hum).sin().mul(0.12).add(1);
    const core = new T.MeshBasicNodeMaterial({ fog: false }); core.colorNode = mix(vec3(5, 0.55, 0.22), vec3(6, 2.3, 1.2), power.clamp(0, 1)) as never;
    this.cores = this.many(new T.CylinderGeometry(1, 1, 1, 8, 1).rotateZ(Math.PI / 2), core, LINES);
    this.halos = this.many(flat(), glow((k) => vec3(1, 0.13, 0.045).mul(float(1).sub(k).max(0).pow(2.4)).mul(power.mul(0.55).add(0.5)).mul(ripple)), LINES);
    this.pools = this.many(flat(), glow((k) => vec3(1, 0.12, 0.04).mul(float(1).sub(k).max(0).pow(2)).mul(power.mul(0.3).add(0.17))), LINES);
    this.spots = this.many(flat(), glow((_, l) => vec3(1, 0.2, 0.07).mul(float(1).sub(l).max(0).pow(2.6)).mul(power.mul(0.5).add(1.1))), LINES);
    const hue = Fn(() => { const a = uv().y, r = uv().x, band = (at: number) => smoothstep(0.26, 0, a.sub(at).abs()); return vec3(band(0.2).add(band(0.42).mul(0.8)), band(0.42).mul(0.7).add(band(0.6)), band(0.82).add(band(0.66).mul(0.3))).mul(smoothstep(0, 0.12, r)).mul(smoothstep(1, 0.2, r)); });
    const fan = new T.BufferGeometry(), N = 10, at: number[] = [], uvs: number[] = [], ids: number[] = []; for (let i = 0; i <= N; i++) { const a = -0.36 + (0.72 * i) / N; at.push(0, 0, 0, Math.cos(a), 0, -Math.sin(a)); uvs.push(0, i / N, 1, i / N); if (i < N) ids.push(i * 2, i * 2 + 1, i * 2 + 3); } fan.setAttribute('position', new T.Float32BufferAttribute(at, 3)); fan.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); fan.setAttribute('normal', new T.Float32BufferAttribute(at.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); fan.setIndex(ids);
    const fanMat = glow(() => hue().mul(power.mul(0.8).add(0.55))); fanMat.side = T.DoubleSide; this.fans = this.many(fan, fanMat, MOST);
    for (const [m2, order] of [[this.pools, 2], [this.fans, 3], [this.cores, 5], [this.halos, 6], [this.spots, 7]] as const) { m2.renderOrder = order; m2.castShadow = m2.receiveShadow = false; }
    const lens = new T.MeshBasicNodeMaterial({ fog: false }); lens.colorNode = mix(vec3(0.05, 0.02, 0.02), vec3(8, 3, 1.4), this.power.sub(0.45).mul(2).clamp(0, 1)) as never; this.shut = new T.Mesh(new T.CircleGeometry(0.021, 24), lens); this.shut.position.z = 0.005; this.guns.lasercannon.front.add(this.shut);
    const mark = glow((_, l) => vec3(1, 0.85, 0.3).mul(smoothstep(0.78, 0.86, l).mul(smoothstep(1, 0.93, l))).mul(this.picked)); this.ring = new T.Mesh(flat(), mark); this.ring.scale.setScalar(0.15); this.ring.renderOrder = 3; scene.add(this.ring);

    this.buildViewer(); this.far = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 8), core); this.farHalo = new T.Mesh(new T.PlaneGeometry(1, 1), glow(() => vec3(1, 0.13, 0.045).mul(float(1).sub(uv().x.sub(0.5).abs().mul(2)).max(0).pow(2.2)).mul(power.mul(1.1)))); this.burn = new T.Mesh(new T.PlaneGeometry(1, 1), glow((_, l) => vec3(1.6, 0.5, 0.12).mul(float(1).sub(l).max(0).pow(2)).mul(1.3)));
    for (const o of [this.far, this.farHalo, this.burn]) { o.renderOrder = 9; this.viewer.add(o); }

    const flame = new T.MeshBasicMaterial({ color: new T.Color(6, 2.6, 0.5) }); this.flames = this.many(drum([[0, 0.02], [0.0022, 0.009], [0.0026, 0.005], [0, 0]].reverse() as [number, number][], 8), flame, 5); this.flames.castShadow = false;
    const [bread, leaves, stump] = this.buildThings(); this.bread = bread; this.leaves = leaves; this.stump = stump;
    const person = new Person(2, true), face = new Face(0x7a3b1d, true, 2, 1.6), body = new T.Group(); person.head.add(face.group); body.add(person.body); scene.add(body); this.crew = { body, person, face };
    const specs = new Batch(); specs.add({ hex: 0x1a1c1e, rough: 0.3, metal: 0.2 }, ...[-1, 1].map((s) => rod([s * 0.036, 0.107, -0.104], [s * 0.036, 0.107, -0.118], 0.03, 18)), block(0, 0.11, -0.108, 0.03, 0.01, 0.012, 0.002), ...[-1, 1].map((s) => rod([s * 0.066, 0.11, -0.1], [s * 0.092, 0.1, 0.01], 0.005, 6))); specs.add({ hex: 0xb8401c, rough: 0.12, metal: 0.4, glow: 0.06 }, ...[-1, 1].map((s) => rod([s * 0.036, 0.107, -0.117], [s * 0.036, 0.107, -0.1195], 0.025, 18))); person.head.add(this.mesh(specs.build()));
    this.crumbs = new Bits(new T.BoxGeometry(0.006, 0.004, 0.005), new T.MeshStandardMaterial({ color: 0x8a5a26, roughness: 0.9 }), 24, (o, b) => o.rotation.set(b.age * b.spin, b.age * b.spin, b.spin));
    scene.add(this.crumbs.mesh, this.puffs.mesh);
  }

  private mesh(g: T.BufferGeometry, shade = true): T.Mesh { const m = new T.Mesh(g, this.coat); m.castShadow = m.receiveShadow = shade; return m; }
  private many(g: T.BufferGeometry, m: T.Material, n: number): T.InstancedMesh { const i = new T.InstancedMesh(g, m, n); i.frustumCulled = false; i.count = 0; this.scene.add(i); return i; }

  /** Clear glass: you see the edges, the lamps in it, and the light when it is in there. `spark` is how much of that there is, and whether a finger is on it. */
  private crystal(): T.Material {
    const m = new T.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: T.FrontSide }), spark = attribute('spark', 'vec2') as unknown as T.Node<'vec2'>;
    const face = normalView.dot(positionViewDirection).clamp(0, 1), rim = float(1).sub(face).pow(2.2), high = positionLocal.y.sub(TRAY).div(0.085).clamp(0, 1), bands = positionWorld.xz.dot(vec3(130, 170, 0).xy as never).add(cameraPosition.x).sin().mul(0.5).add(0.5).pow(6);
    m.colorNode = mix(vec3(0.42, 0.66, 0.74), vec3(0.85, 0.96, 1), rim) as never; m.roughness = 0.04; m.metalness = 0; m.envMapIntensity = 2.6;
    m.emissiveNode = vec3(0.06, 0.15, 0.18).mul(rim.add(bands.mul(0.3)).add(0.3)).add(vec3(1, 0.17, 0.06).mul(spark.x).mul(high.mul(0.35).add(rim.mul(1.3)).add(0.2))).add(vec3(0.5, 0.45, 0.25).mul(spark.y).mul(rim.add(0.12))) as never;
    m.opacityNode = rim.mul(0.55).add(0.34).add(spark.x.mul(0.12)).clamp(0, 0.95) as never;
    return m;
  }

  /** What the light runs into at the far end of the tray: one hole for the cannon, and five with a gate in each for the sentry. */
  private farWall(what: PrismGun): T.BufferGeometry {
    const b = new Batch(), grey: Coat = { hex: 0x3b4347, rough: 0.42, metal: 0.6, worn: 0.8 }, z = -(EDGE + 0.008), hazard: Coat = { ...YELLOW, tile: 'hazard', scale: 0.06 }, post = (x: number, w: number) => { b.add(grey, block(x, BEAM - 0.022, z, w + 0.009, 0.085, 0.02, 0.004)); b.add(hazard, block(x, BEAM + 0.021, z, w, 0.004, 0.017, 0.001)); };
    if (what === 'lasercannon') for (const s of [-1, 1]) post(s * 0.217, 0.255); else { for (let i = 0; i < COLS - 1; i++) post(xOf(i + 0.5), 0.02); for (const s of [-1, 1]) post(s * 0.33, 0.029); }
    return b.build();
  }

  private buildRoom(): void {
    const b = new Batch(), W = 0.62, D = 0.86, SHIFT = -0.12;
    // The bench: oak that has seen a lot, a steel edge, and a slot along the middle for what hangs under the cannon.
    for (let i = 0; i < 9; i++) { const x = -W + (2 * W * (i + 0.5)) / 9; if (i === 4) { for (const s of [-1, 1]) b.add({ hex: 0x5c4128, rough: 0.72, metal: 0 }, block(s * 0.047, -0.022, SHIFT, 0.04, 0.044, D * 2, 0.004)); continue; } b.add({ hex: [0x64462a, 0x5a3f26, 0x6b4c2f, 0x553b23][i % 4], rough: 0.72, metal: 0 }, block(x, -0.022, SHIFT, (2 * W) / 9 - 0.003, 0.044, D * 2, 0.004)); }
    b.add({ hex: 0x343c41, rough: 0.45, metal: 0.6 }, ...[-1, 1].map((s) => block(s * (W + 0.012), -0.03, SHIFT, 0.024, 0.075, D * 2 + 0.05, 0.005)), ...[-1, 1].map((s) => block(0, -0.03, SHIFT + s * (D + 0.012), W * 2 + 0.05, 0.075, 0.024, 0.005)), ...[-1, 1].flatMap((s) => [-1, 1].map((k) => block(s * (W - 0.06), FLOOR / 2 - 0.02, SHIFT + k * (D - 0.08), 0.08, -FLOOR - 0.04, 0.08, 0.01)))); b.add({ hex: 0x070808, rough: 0.95 }, block(0, -0.33, SHIFT, 0.2, 0.02, D * 2, 0.002));
    // The tray, with rails for the two parts of the cannon.
    const TW = 0.345;
    b.add({ hex: 0x2c3336, rough: 0.4, metal: 0.55, tile: 'plain', scale: 0.12 }, block(0, TRAY - 0.012, 0, TW * 2, 0.024, EDGE * 2 - 0.01, 0.004)); b.add({ hex: 0x20272a, rough: 0.55, metal: 0.4 }, block(0, 0.017, 0, TW * 2 - 0.02, 0.034, EDGE * 2 - 0.03, 0.004));
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) { b.add({ hex: 0x171c1e, rough: 0.5, metal: 0.5 }, drum([[0.0625, TRAY - 0.001], [0.0625, TRAY + 0.0012], [0, TRAY + 0.0012]], 30).translate(xOf(x), 0, zOf(y))); b.add({ hex: 0x4a5458, rough: 0.4, metal: 0.7 }, drum([[0.012, TRAY], [0.012, TRAY + 0.0025], [0, TRAY + 0.0025]], 14).translate(xOf(x), 0, zOf(y))); }
    b.add(YELLOW, ...[-1, 1].map((s) => block(s * (TW - 0.006), TRAY + 0.001, 0, 0.006, 0.002, EDGE * 2 - 0.03, 0.0005)));
    for (const s of [-1, 1]) { b.add(STEEL, rod([s * 0.062, 0.012, -0.98], [s * 0.062, 0.012, 0.7], 0.009, 10)); if (s < 0) continue; b.add({ hex: 0x3b4347, rough: 0.42, metal: 0.6, worn: 0.8 }, ...[-1, 1].map((k) => block(k * 0.217, BEAM - 0.022, EDGE + 0.008, 0.264, 0.085, 0.02, 0.004))); b.add({ ...YELLOW, tile: 'hazard', scale: 0.06 }, ...[-1, 1].map((k) => block(k * 0.217, BEAM + 0.021, EDGE + 0.008, 0.255, 0.004, 0.017, 0.001))); }
    // What lies about.
    b.add({ hex: 0x6e2318, rough: 0.5, metal: 0.3, worn: 0.8 }, block(-0.52, 0.03, 0.6, 0.12, 0.06, 0.2, 0.01)); b.add(STEEL, block(-0.52, 0.046, 0.6, 0.123, 0.004, 0.203, 0.002), bend([[-0.52, 0.058, 0.55], [-0.52, 0.085, 0.555], [-0.52, 0.085, 0.645], [-0.52, 0.058, 0.65]], 0.004, 7, 12)); b.add(STEEL, rod([-0.3, 0.008, 0.62], [-0.16, 0.008, 0.68], 0.006, 8), rod([0.3, 0.007, 0.6], [0.42, 0.007, 0.66], 0.005, 8)); b.add(YELLOW, rod([0.27, 0.01, 0.585], [0.32, 0.01, 0.61], 0.011, 10));
    // The room around it, for whoever has a wide screen.
    for (let x = -4; x < 4; x++) for (let z = -5; z < 3; z++) b.add({ hex: 0x4e565a, tile: 'floor', rough: 0.45, metal: 0.4 }, block(x + 0.5, FLOOR - 0.05, z + 0.5, 1, 0.1, 1, 0.001));
    b.add({ hex: 0x59636b, tile: 'wall', rough: 0.6, metal: 0.3 }, block(0, 0.7, -4, 8, 3.4, 0.2, 0.01), ...[-1, 1].map((s) => block(s * 3, 0.7, -1, 0.2, 3.4, 8, 0.01)));
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const h = 0.4 + 0.4 * chance(i + s * 9), w = 0.5 + 0.2 * chance(i + 20), z = 0.6 - i * 1.05; b.add({ hex: [0x4a5a38, 0x6b5a34, 0x3e4a55][(i + (s > 0 ? 1 : 0)) % 3], rough: 0.6, metal: 0.25 }, block(s * 2.3, FLOOR + h / 2, z, w, h, 0.7, 0.03)); b.add(YELLOW, block(s * (2.3 - w / 2 - 0.005), FLOOR + h * 0.7, z, 0.02, 0.05, 0.6, 0.004)); }
    this.scene.add(this.mesh(b.build()));
    const c = new Batch(); for (const z of [-0.3, 0.32]) { c.add(YELLOW, block(0, 0.125, z, 0.24, 0.03, 0.06, 0.006), ...[-1, 1].map((s) => block(s * 0.115, 0, z, 0.022, 0.25, 0.06, 0.005)), ...[-1, 1].map((s) => block(s * 0.095, -0.115, z, 0.06, 0.02, 0.06, 0.004))); c.add(STEEL, rod([0, 0.13, z], [0, 4, z], 0.009, 8)); }
    this.claw.add(this.mesh(c.build())); this.scene.add(this.claw);
  }

  /** The viewer: a box with a small range in it, that looks as far as it says. Its own zero is the middle of the glass, and it looks at you. */
  private buildViewer(): void {
    const { viewer } = this, { w, h, deep } = VIEW, b = new Batch(), W = w / 2, H = h / 2, T2 = 0.024, s2 = 0.36; // how much smaller the far end is
    const frame = plate([[-W - 0.035, -H - 0.03], [W + 0.035, -H - 0.03], [W + 0.035, H + 0.03], [-W - 0.035, H + 0.03]].map(([x, y]) => ({ x, y })), 0.05, 0, 0.006, [[[-W, -H], [-W, H], [W, H], [W, -H]].map(([x, y]) => ({ x, y }))]);
    b.add(OLIVE, frame); b.add(STEEL, ...[-1, 1].flatMap((x) => [-1, 1].map((y) => ball(0.007, x * (W + 0.018), y * (H + 0.015), 0.026, 1, 1, 0.5, 8)))); b.add(BLACK, plate([[-W - 0.05, H + 0.028], [W + 0.05, H + 0.028], [W + 0.05, H + 0.044], [-W - 0.05, H + 0.044]].map(([x, y]) => ({ x, y })), 0.12, 0.03, 0.004));
    const box = new Batch(), quad = (coat: Coat, p: number[][]) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]], 3)); g.computeVertexNormals(); box.add(coat, g); };
    const at = (x: number, y: number, k: number): number[] => { const s = 1 - (1 - s2) * k; return [x * W * s, y * H * s, -T2 - deep * k]; }, N = 9, tint = [0xa07040, 0x8a6a3a, 0x3a5a78];
    for (let i = 0; i < N; i++) { const a = i / N, z = (i + 1) / N, dark = i % 2 ? 1 : 0.86, hex = (v: number) => new T.Color(v).multiplyScalar(dark).getHex(), glow = 0.05; quad({ hex: hex(0x4c5458), glow, rough: 0.7 }, [at(-1, -1, a), at(1, -1, a), at(1, -1, z), at(-1, -1, z)]); quad({ hex: hex(0x59636b), glow, rough: 0.7 }, [at(-1, 1, a), at(-1, -1, a), at(-1, -1, z), at(-1, 1, z)]); quad({ hex: hex(0x59636b), glow, rough: 0.7 }, [at(1, -1, a), at(1, 1, a), at(1, 1, z), at(1, -1, z)]); quad({ hex: hex(0x343c41), glow: 0.03, rough: 0.7 }, [at(1, 1, a), at(-1, 1, a), at(-1, 1, z), at(1, 1, z)]);
      for (const s of [-1, 1]) { quad({ hex: tint[Math.floor(i / 3)], glow: 7 }, [at(s * 0.62 + 0.07, 0.985, a + 0.02), at(s * 0.62 - 0.07, 0.985, a + 0.02), at(s * 0.62 - 0.07, 0.985, z - 0.03), at(s * 0.62 + 0.07, 0.985, z - 0.03)]); quad({ hex: 0xc9a11c, glow: 0.12 }, [at(s * 0.66 - 0.02, -0.985, a), at(s * 0.66 + 0.02, -0.985, a), at(s * 0.66 + 0.02, -0.985, z), at(s * 0.66 - 0.02, -0.985, z)]); quad({ hex: 0x8a7420, glow: 0.1 }, [at(s * 0.985 - 0.03, 1, a), at(s * 0.985 - 0.03, -1, a), at(s * 0.985 - 0.03, -1, a + 0.025), at(s * 0.985 - 0.03, 1, a + 0.025)].slice(0, s < 0 ? 4 : 4)); } }
    quad({ hex: 0x2a6a94, glow: 0.35 }, [at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)]);
    const inside = new T.Mesh(box.build(), coating(false, true)); inside.receiveShadow = false; viewer.add(this.mesh(b.build()), inside);
    const shell = new Batch(); shell.add(BLACK, block(0, H + 0.02, -deep / 2 - 0.02, w + 0.05, 0.016, deep, 0.004), ...[-1, 1].map((s) => block(s * (W + 0.02), 0, -deep / 2 - 0.02, 0.016, h + 0.05, deep, 0.004))); shell.add({ ...BLACK, metal: 0.3, rough: 0.6 }, rod([0, H + 0.02, -0.12], [0, 1.6, -0.9], 0.02, 12), rod([0, H + 0.02, -0.3], [0, 1.6, -0.96], 0.012, 10)); shell.add(OLIVE, block(0, -H + VIEW.stand / 2 - 0.002, -0.15, 0.44, VIEW.stand - 0.004, 0.09, 0.004)); viewer.add(this.mesh(shell.build())); // they stand on a box, or the cannon hides them
    const targets = new Targets(kit());
    FIGURES.forEach((f, i) => {
      const group = new T.Group(), falls = new T.Group(), p = targets.make(f.figure), k = VIEW.figure * f.size; group.position.set(0, -H + VIEW.stand, -0.15); viewer.add(group); group.add(falls); p.group.scale.setScalar(k); p.holes.visible = false; falls.add(p.group); p.group.traverse((o) => { o.castShadow = o.receiveShadow = false; });
      const chest = f.chest * k, disc = (r: number, hex: number, z: number, glow = 0) => { const m = new T.Mesh(new T.CircleGeometry(r, 28), new T.MeshStandardMaterial({ color: hex, roughness: 0.8, emissive: hex, emissiveIntensity: glow })); m.position.set(0, chest, z); falls.add(m); return m; };
      disc(0.034, 0xe6dcc0, 0.05, 0.16); disc(0.024, 0x1c1a16, 0.0506); disc(0.0215, 0xe6dcc0, 0.0512, 0.16); disc(0.0115, 0xe01c0c, 0.0518, 0.6); const hole = disc(0.012, 0x050302, 0.0524);
      const sign = stencil(`${FAR[i]} M`, 1.5, 0.5, '#fff0c0'); (sign.material as T.MeshStandardMaterial).emissive = new T.Color(0xfff0c0); (sign.material as T.MeshStandardMaterial).emissiveMap = (sign.material as T.MeshStandardMaterial).map; (sign.material as T.MeshStandardMaterial).emissiveIntensity = 0.5; sign.scale.setScalar(0.072); sign.position.set(0.165, 0.055, -0.02); viewer.add(sign);
      this.figures.push({ group, falls, hole, sign });
    });
    this.scene.add(viewer);
  }

  /** Things that people put down beside a laser. */
  private buildThings(): [T.Object3D, T.Object3D, T.Object3D] {
    const thing = (kind: Exclude<Burnt, 'crew'>, fixed: Batch | null, loose: Batch | null) => { const group = new T.Group(), l = new T.Group(); group.add(l); if (fixed) group.add(this.mesh(fixed.build())); if (loose) l.add(this.mesh(loose.build())); this.scene.add(group); this.things[kind] = { group, loose: l, base: new T.Vector3() }; };
    const mug = new Batch(); mug.add({ hex: 0xe9e2d0, rough: 0.3, metal: 0 }, drum([[0, 0], [0.034, 0], [0.036, 0.004], [0.036, 0.105], [0.031, 0.105], [0.03, 0.09], [0, 0.09]], 26), bend([[-0.034, 0.085, 0], [-0.06, 0.08, 0], [-0.06, 0.035, 0], [-0.034, 0.026, 0]], 0.0055, 8, 18)); mug.add({ hex: 0x2a1408, rough: 0.12, metal: 0 }, drum([[0.031, 0.092], [0, 0.093]], 24)); mug.add({ hex: 0xc22a18, rough: 0.35, metal: 0 }, drum([[0.0364, 0.035], [0.0364, 0.07]], 26)); thing('mug', mug, null);
    const cake = new Batch(); cake.add({ hex: 0xd8d8d4, rough: 0.35, metal: 0.1 }, drum([[0.03, 0], [0.056, 0.006], [0.058, 0.008], [0, 0.008]], 30)); cake.add({ hex: 0x6a3a1c, rough: 0.9, metal: 0 }, drum([[0.044, 0.008], [0.044, 0.058]], 28)); cake.add({ hex: 0xf3c9d2, rough: 0.5, metal: 0 }, drum([[0.0455, 0.05], [0.047, 0.056], [0.044, 0.063], [0, 0.064]], 28), ...Array.from({ length: 9 }, (_, i) => ball(0.006, 0.043 * Math.cos(i * 0.698), 0.049 - 0.005 * (i % 3), 0.043 * Math.sin(i * 0.698), 1, 1.7, 1, 8))); cake.add({ hex: 0xfff4ea, rough: 0.6 }, drum([[0.0445, 0.03], [0.0445, 0.034]], 28)); cake.add({ hex: 0x4aa3dc, rough: 0.6 }, ...this.candles.map(([x, z]) => rod([x, 0.062, z], [x, 0.096, z], 0.0032, 8))); thing('cake', cake, null);
    const toaster = new Batch(), bread = new Batch(); toaster.add({ hex: 0xc4cccc, rough: 0.16, metal: 0.92 }, plate([[-0.042, 0], [0.042, 0], [0.044, 0.07], [0.036, 0.088], [-0.036, 0.088], [-0.044, 0.07]].map(([x, y]) => ({ x, y })), 0.12, 0, 0.006)); toaster.add(RUBBER, block(0, 0.004, 0, 0.09, 0.01, 0.126, 0.003), ...[-0.017, 0.017].map((x) => block(x, 0.0925, 0, 0.017, 0.003, 0.098, 0.0005)), block(0, 0.05, 0.066, 0.02, 0.012, 0.018, 0.003)); toaster.add({ hex: 0xc22a18, rough: 0.35 }, block(0, 0.022, 0.0625, 0.05, 0.01, 0.004, 0.001));
    const slice = (x: number) => plate([[-0.036, -0.036], [0.036, -0.036], [0.036, 0.02], [0.042, 0.03], [0.034, 0.042], [-0.034, 0.042], [-0.042, 0.03], [-0.036, 0.02]].map(([a, y]) => ({ x: a, y })), 0.011, 0, 0.002).rotateY(Math.PI / 2).translate(x, 0.066, 0); bread.add({ hex: 0xb87a3a, rough: 0.9, metal: 0 }, slice(-0.017), slice(0.017)); bread.add({ hex: 0x7a4518, rough: 0.95, metal: 0 }, ...[-0.017, 0.017].map((x) => block(x, 0.1085, 0, 0.0105, 0.003, 0.07, 0.001))); thing('toaster', toaster, bread);
    const pot = new Batch(), leaf = new Batch(), stem = new Batch(); pot.add({ hex: 0xb4562c, rough: 0.8, metal: 0 }, drum([[0, 0], [0.03, 0], [0.04, 0.052], [0.045, 0.053], [0.045, 0.068], [0.038, 0.068], [0.037, 0.058], [0, 0.058]], 26)); pot.add({ hex: 0x2a1a10, rough: 1, metal: 0 }, drum([[0.038, 0.06], [0, 0.062]], 20));
    for (let i = 0; i < 15; i++) { const a = i * 2.4, r = 0.018 + 0.035 * Math.sqrt((i + 0.5) / 15), y = 0.148 - r * 0.9 + 0.012 * chance(i); leaf.add({ hex: [0x3f8a35, 0x57a344, 0x2f7030][i % 3], rough: 0.6, metal: 0 }, ball(0.021, 0, 0, 0, 1, 0.28, 0.62, 10).rotateZ(-0.5).rotateY(-a).translate(Math.cos(a) * r, y, Math.sin(a) * r)); } leaf.add({ hex: 0xf2e23a, rough: 0.6 }, ball(0.011, 0, 0.16, 0, 1, 0.7, 1, 10)); leaf.add({ hex: 0xf4f4ea, rough: 0.7 }, ...[0, 1, 2, 3, 4, 5].map((i) => ball(0.011, 0.018 * Math.cos(i * 1.047), 0.158, 0.018 * Math.sin(i * 1.047), 1, 0.35, 1, 8)));
    stem.add({ hex: 0x161210, rough: 1, metal: 0 }, bend([[0, 0.058, 0], [0.004, 0.09, 0.003], [-0.003, 0.125, 0]], 0.0045, 6, 10), bend([[0.002, 0.095, 0], [0.018, 0.112, 0.006], [0.028, 0.11, 0.01]], 0.003, 5, 8), bend([[0.001, 0.1, 0], [-0.016, 0.12, -0.004]], 0.003, 5, 6)); thing('plant', pot, leaf); const stump = this.mesh(stem.build()); this.things.plant.group.add(stump);
    return [this.things.toaster.loose, this.things.plant.loose, stump];
  }
  private candles: readonly (readonly [number, number])[] = [[0, 0], [0.024, 0.01], [-0.022, 0.014], [0.008, -0.025], [-0.014, -0.02]];

  resize(w: number, h: number, run?: PrismRun): void { this.size = { w, h }; if (run) this.what = run.what; const { top, bottom } = this.clear, key = [this.what, w, h, Math.round(top), Math.round(bottom)].join(); if (key !== this.fitted) { this.fitted = key; this.fit(); } }
  /** Finds the seat from which all that matters fits between the readouts. */
  private fit(): void {
    const { camera, size: { w, h }, clear, seat } = this, way = new T.Vector3(0, Math.sin(TILT), Math.cos(TILT)), v = new T.Vector3(), room = { w: w - 6, h: Math.max(120, h - clear.top - clear.bottom - 6) };
    const side = 2 * CELL + BESIDE * CELL + 0.036, must = [[0, 0.02, EDGE + 0.1], [-side, BEAM, EDGE], [side, BEAM, EDGE], [-side, BEAM, 0], [side, BEAM, 0]]; this.poseViewer(0); this.viewer.updateMatrixWorld();
    for (const x of [-1, 1]) for (const y of [-1, 1]) { v.set(x * (VIEW.w / 2 + 0.03), y * (VIEW.h / 2 + 0.034), 0.03).applyMatrix4(this.viewer.matrixWorld); must.push(v.toArray()); }
    camera.clearViewOffset(); camera.fov = 26; camera.near = 0.2; camera.far = 14; camera.aspect = w / h; seat.to.set(0, 0.04, -0.08);
    let near = 0.6, far = 9, box = { x0: 0, x1: 0, y0: 0, y1: 0 };
    for (let i = 0; i < 26; i++) {
      const d = (near + far) / 2; camera.position.copy(seat.to).addScaledVector(way, d); camera.lookAt(seat.to); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      box = { x0: 9, x1: -9, y0: 9, y1: -9 }; for (const p of must) { v.fromArray(p).project(camera); box.x0 = Math.min(box.x0, v.x); box.x1 = Math.max(box.x1, v.x); box.y0 = Math.min(box.y0, v.y); box.y1 = Math.max(box.y1, v.y); }
      if (((box.x1 - box.x0) / 2) * w > room.w || ((box.y1 - box.y0) / 2) * h > room.h) near = d; else far = d;
    }
    seat.at.copy(camera.position); seat.dx = (((box.x0 + box.x1) / 2) * w) / 2; seat.dy = -(((box.y0 + box.y1) / 2) * h) / 2 - (clear.top + (h - clear.bottom) - h) / 2;
  }
  /** Closer to you over the sentry, whose barrel is too tall for it. That looks the same from your seat. */
  private poseViewer(away: number): void { const { viewer } = this, near = this.what === 'lasersentry' ? 0.19 : 0; viewer.position.set(0, 0.35 + near * Math.sin(TILT) + 1.6 * away, -0.64 + near * Math.cos(TILT) - 0.58 * away); viewer.rotation.set(-TILT * 0.82, 0, 0); viewer.scale.set(1 - near * 0.35, 1 - near * 0.35, near ? 0.36 : 1); }

  /** The spot on the tray, in cells, under a spot on the page. */
  under(x: number, y: number): Point {
    const { camera, size } = this, v = new T.Vector3((x / size.w) * 2 - 1, 1 - (y / size.h) * 2, 0.5).unproject(camera).sub(camera.position), k = (BEAM + 0.01 - camera.position.y) / v.y;
    return { x: (camera.position.x + v.x * k) / CELL + MID, y: (ROWS - 1) / 2 - (camera.position.z + v.z * k) / CELL };
  }
  /** And the other way around. */
  toPage(p: Point): Point { const v = new T.Vector3(xOf(p.x), BEAM + 0.01, zOf(p.y)).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: PrismRun, dt: number, still: boolean): void {
    void dt; const { time: t } = run; if (run !== this.run) this.start(run);
    const step = Math.min(0.1, Math.max(0, t - this.last)); this.last = t;
    if (run.what === 'lasersentry') this.poseSentry(run, t, still); else this.poseCannon(run); this.poseCamera(run, t); this.poseCrystals(run, t, step); this.drawLight(run, t, still); this.poseRange(run, t, still); this.poseThings(run, t, still); this.poseCrew(run, t, still);
    this.crumbs.update(step, 4, 0.004); this.puffs.update(step);
    this.monitorCamera.position.set(-0.9, 1.15, 1.3); this.monitorCamera.lookAt(0, 0.05, -0.1);
  }
  private start(run: PrismRun): void {
    this.run = run; this.what = run.what; this.last = run.time; this.arrows.position.x = 0; this.puffs.clear(); this.crumbs.clear(); this.lifts = []; this.smoke = 0;
    const sentry = run.what === 'lasersentry', { guns } = this; for (const k of ['lasercannon', 'lasersentry'] as const) { const here = k === run.what; guns[k].back.visible = guns[k].front.visible = guns[k].wall.visible = here; } guns[run.what].front.add(this.shut); guns.lasersentry.back.rotation.y = guns.lasersentry.front.rotation.y = 0; this.hook.visible = this.plate.visible = this.post.visible = sentry; this.claw.visible = false; this.gates.count = sentry ? COLS : 0;
    const put = (kind: Exclude<Burnt, 'crew'>) => { const { side, row } = run.spotOf(kind), o = this.things[kind]; o.base.set(side * (2 * CELL + BESIDE * CELL + 0.012), 0, zOf(row)); o.group.position.copy(o.base); o.group.scale.x = side < 0 ? 1 : -1; if (kind !== 'mug') o.group.scale.x = 1; }; put('mug'); put('cake'); put('toaster'); put('plant');
  }
  /** How far the two parts are from each other: 0 is shut, 1 is open. */
  private gap(run: PrismRun): number { return run.called > 0 ? 1 - smooth(0.35, 1.3, run.called) : smooth(0.55, 1.35, run.time); }

  private poseCannon(run: PrismRun): void {
    const k = this.gap(run), up = Math.max(0, run.leaving), high = up * up * 3.4, since = run.since, kick = since > CHARGE && since < BURNS ? 0.0022 * Math.sin(since * 170) : 0;
    const { back, front } = this.guns.lasercannon; back.position.set(kick, BEAM + high, EDGE * k); front.position.set(-kick, BEAM + high, -EDGE * k + (since > CHARGE ? 0.012 * Math.exp(-(since - CHARGE) * 6) : 0));
    back.visible = front.visible = up < 1.1; const down = smooth(1.3, 2.2, run.called); this.claw.visible = run.called > 1 && up < 1.1; this.claw.position.set(0, BEAM + 2.2 * (1 - down) + high, -0.22);
  }

  /** The barrel hangs from a hook until it is over the far wall, and then it goes from column to column. At the end the sentry gets up, looks around, and finds the engineer. */
  private poseSentry(run: PrismRun, t: number, still: boolean): void {
    const { back, front } = this.guns.lasersentry, { hook, plate, post } = this, { outs } = run, c = run.called, since = run.since, up = Math.max(0, run.leaving), high = up * up * 3.4, over = c > 0, shakes = since > CHARGE && since < BURNS ? 0.0016 * Math.sin(since * 170) : 0;
    // How far it is over the tray: 0 is on the yoke, 1 behind the far wall.
    const away = over ? 1 - smooth(0.4, 1.2, c) : smooth(0.45, 1.3, t), lift = 0.14 * Math.sin(Math.PI * away) ** 0.7, was = run.round && since >= SWAP ? outs[run.round - 1] : null, goal = xOf(outs[run.round]);
    const x = over ? goal * (1 - smooth(0, 0.35, c)) : was !== null ? xOf(was) + (goal - xOf(was)) * smooth(SWAP, NEXT, since) : goal * smooth(1.3, 1.85, t);
    // Up on its foot. It looks to one side, to the other, and then it has somebody.
    const rise = TALL * smooth(RISES, RISES + 0.55, c), turn = 0.55 * smooth(2.05, 2.3, c) - 0.95 * smooth(2.45, LOOKS, c), yaw = turn + (still ? 0 : 0.006 * Math.sin(t * 31) * smooth(2, 2.1, c));
    const y = BEAM + rise + high, z0 = EDGE + TURNS, at = (o: T.Object3D, along: number, side: number, lifted: number) => { o.position.set(side * Math.cos(yaw) + (along - TURNS) * Math.sin(yaw), y + lifted, z0 + (along - TURNS) * Math.cos(yaw) - side * Math.sin(yaw)); o.rotation.y = yaw; };
    at(back, 0, shakes, 0); at(front, -2 * EDGE * away, x - shakes, lift); front.position.z += since > CHARGE ? 0.012 * Math.exp(-(since - CHARGE) * 6) : 0;
    plate.position.y = high; post.position.y = 0.012 + high; post.scale.y = Math.max(0.05, rise / TALL + 0.02); back.visible = front.visible = plate.visible = post.visible = up < 1.1;
    // The hook has the barrel while that is in the air, and comes back for all of it.
    const drops = over ? (c < 2 ? Math.max(1 - smooth(0, 0.4, c), smooth(1.2, 1.6, c)) : 1 - smooth(3.7, 4.7, c)) : smooth(1.3, 1.8, t), whole = c >= 2; hook.visible = drops < 0.999 && up < 1.1; hook.rotation.y = yaw;
    if (whole) { at(hook, 0.23, 0, 0.165); hook.position.y += 1.9 * drops; } else { at(hook, -2 * EDGE * away - 0.2, x, lift + 0.118 + 1.9 * drops); }
    this.arrows.position.x = x; const { gates, o } = this; for (let i = 0; i < COLS; i++) { const open = away < 0.9 ? 0 : 1 - smooth(0.03, 0.085, Math.abs(x - xOf(i))); o.position.set(xOf(i), BEAM - 0.022 - 0.1 * open, -(EDGE + 0.008)); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix(); gates.setMatrixAt(i, o.matrix); } gates.instanceMatrix.needsUpdate = true;
  }

  private poseCamera(run: PrismRun, t: number): void {
    const { camera, seat, size: { w, h } } = this, tall = h > w, leaving = run.called > 0, k = leaving ? 1 - smooth(0.1, 1.1, run.called) : smooth(1.2, OPENS - 0.35, t), drift = leaving ? 0.12 * smooth(0, 5, run.called) : 0.05 * t * (1 - k);
    camera.clearViewOffset(); camera.aspect = w / h; camera.near = 0.2; camera.far = 14;
    const from = new T.Vector3(tall ? -1.25 : -1.2, tall ? 1.02 : 0.8, tall ? 1.75 : 1.25).multiplyScalar(1 + drift), to = new T.Vector3(tall ? -0.02 : 0.1, tall ? 0.06 : 0.08, -0.24);
    if (leaving && run.what === 'lasersentry') { from.set(tall ? -1.05 : -1.15, tall ? 1.12 : 0.85, tall ? 2.1 : 1.75); to.set(tall ? 0.16 : 0.2, tall ? 0.22 : 0.26, -0.24); }
    camera.fov = 26 + (tall ? 25 : 14) * (1 - k); camera.position.lerpVectors(from, seat.at, k); camera.lookAt(to.lerp(seat.to, k));
    if (run.since > CHARGE && run.since < BURNS) { const j = 0.0016 * Math.exp(-(run.since - CHARGE) * 2); camera.position.x += j * Math.sin(t * 91); camera.position.y += j * Math.sin(t * 77); }
    if (k > 0) camera.setViewOffset(w, h, seat.dx * k, seat.dy * k, w, h); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    this.poseViewer(leaving ? smooth(0, 1, run.called) : 1 - smooth(1, OPENS - 0.4, t));
  }

  /** How far they are out of the tray: they come up one after the other, and go down together. */
  private poseCrystals(run: PrismRun, t: number, step: number): void {
    const { o, glass, mounts, posts, lit } = this, { crystals } = run, seen = new Set(run.ray.through), since = run.since, born = run.round === 0 ? 1.45 : run.inAt[run.round - 1] + SWAP, light = this.strength(run, t);
    const up = (i: number) => { const rise = smooth(0, 0.3, t - born - i * 0.02), sink = run.called > 0 ? smooth(0, 0.3, run.called) : run.phase === 'fire' && since < SWAP ? smooth(BURNS + 0.1, BURNS + 0.38, since) : 0; return Math.max(0.001, rise * (1 - sink) * (1 + 0.14 * Math.sin(Math.min(1, rise) * Math.PI))); };
    glass.count = mounts.count = crystals.length;
    crystals.forEach((c, i) => {
      const s = up(i), hold = this.lifts[i] = (this.lifts[i] ?? 0) + ((c.held || run.picked === i ? 1 : 0) - (this.lifts[i] ?? 0)) * Math.min(1, step * 16);
      o.position.set(xOf(c.x), TRAY * (1 - s) - 0.0005, zOf(c.y)); o.rotation.set(0, (c.angle * Math.PI) / 2, 0); o.scale.set(Math.min(1, 0.7 + 0.3 * s) * (s < 0.01 ? 0.001 : 1), s, Math.min(1, 0.7 + 0.3 * s) * (s < 0.01 ? 0.001 : 1)); o.updateMatrix(); mounts.setMatrixAt(i, o.matrix); glass.setMatrixAt(i, o.matrix);
      lit.setXY(i, seen.has(i) ? light * (0.8 + this.power.value * 1.4) : 0, hold);
    });
    glass.instanceMatrix.needsUpdate = mounts.instanceMatrix.needsUpdate = lit.needsUpdate = true;
    posts.count = run.layout.posts.length; run.layout.posts.forEach((p, i) => { const s = up(i + 4); o.position.set(xOf(p.x), TRAY * (1 - s), zOf(p.y)); o.rotation.set(0, i * 2.2, 0); o.scale.set(s < 0.01 ? 0.001 : 1, s, s < 0.01 ? 0.001 : 1); o.updateMatrix(); posts.setMatrixAt(i, o.matrix); }); posts.instanceMatrix.needsUpdate = true;
    const p = run.picked === null ? null : crystals[run.picked]; this.picked.value = p ? 1.4 : 0; if (p) this.ring.position.set(xOf(p.x), TRAY + 0.012, zOf(p.y));
  }
  /** Whether there is any light, 0 to 1. */
  private strength(run: PrismRun, t: number): number {
    if (run.phase === 'done') return run.late ? 1 - smooth(0, 0.3, t - run.lateAt) : 0;
    if (run.phase === 'fire') return run.since < SWAP ? 1 - smooth(BURNS - 0.12, BURNS, run.since) : smooth(NEXT - 0.25, NEXT, run.since);
    return run.round === 0 ? smooth(OPENS - 0.4, OPENS - 0.1, t) : 1;
  }

  private drawLight(run: PrismRun, t: number, still: boolean): void {
    const { o, cores, halos, pools, spots, fans, power } = this, since = run.since, on = this.strength(run, t), firing = since >= CHARGE && since < BURNS;
    // A thin light to aim with. Once it is in, it swells, and then all of it comes.
    power.value = since < 0 || since >= SWAP ? 0 : since < CHARGE ? 0.35 * (since / CHARGE) ** 2 : firing ? 1 + (still ? 0 : 0.06 * Math.sin(t * 60)) : Math.max(0, 1 - (since - BURNS) * 6); this.hum.value = still ? 0 : t * 22;
    this.red.intensity = on * (0.25 + 2.6 * power.value ** 2);
    const { points, through, end } = run.ray, n = on < 0.01 ? 0 : Math.min(LINES, points.length - 1), thick = (0.0026 + 0.0062 * power.value) * on;
    cores.count = halos.count = pools.count = n; spots.count = n; fans.count = n ? Math.min(MOST, through.length) : 0;
    for (let i = 0; i < n; i++) {
      const a = points[i], b = points[i + 1], ax = xOf(a.x), az = zOf(a.y), bx = xOf(b.x), bz = zOf(b.y), long = Math.hypot(bx - ax, bz - az) + (i === n - 1 && end === 'barrel' ? 0.05 : 0), way = Math.atan2(-(bz - az), bx - ax), mx = ax + (Math.cos(way) * long) / 2, mz = az - (Math.sin(way) * long) / 2;
      const put = (m: T.InstancedMesh, y: number, w: number, h: number) => { o.position.set(mx, y, mz); o.rotation.set(0, way, 0); o.scale.set(long, h, w); o.updateMatrix(); m.setMatrixAt(i, o.matrix); };
      put(cores, BEAM, thick, thick); put(halos, BEAM + 0.002, (0.034 + 0.075 * power.value) * on, 1); put(pools, TRAY + 0.0062, (0.13 + 0.16 * power.value) * on, 1);
      const last = i === n - 1, r = (last ? (end === 'barrel' ? 0.07 : 0.085) : 0.05) * (1 + 1.1 * power.value) * on * (still ? 1 : 1 + 0.06 * Math.sin(t * 37 + i)); o.position.set(bx, BEAM + (last ? 0.016 : 0.045), bz); o.rotation.set(0, 0, 0); o.scale.set(r, 1, r); o.updateMatrix(); spots.setMatrixAt(i, o.matrix);
    }
    for (let i = 0; i < fans.count; i++) { const c = run.crystals[through[i]], f = facing(c.angle); o.position.set(xOf(c.x), TRAY + 0.0075, zOf(c.y)); o.rotation.set(0, Math.atan2(f.y, f.x), 0); const r = 0.105 * on; o.scale.set(r, 1, r); o.updateMatrix(); fans.setMatrixAt(i, o.matrix); }
    for (const m of [cores, halos, pools, spots, fans]) m.instanceMatrix.needsUpdate = true;
  }

  /** What the viewer shows: who stands there, and what is left of them. */
  private poseRange(run: PrismRun, t: number, still: boolean): void {
    const since = run.since, k = run.round, shot = since >= CHARGE && since < SWAP ? since - CHARGE : -1, end = run.phase === 'done' && !run.late ? since - CHARGE : shot;
    this.figures.forEach((f, i) => {
      const here = i === k; f.group.visible = f.sign.visible = here; if (!here) return;
      const side = run.what === 'lasersentry' ? xOf(run.outs[k]) * 0.5 : 0; f.group.position.x = side; f.sign.position.x = side > 0 ? -0.165 : 0.165;
      const fresh = run.round > 0 && since >= SWAP ? smooth(SWAP, SWAP + 0.35, since) : 1; 
      f.hole.visible = end > 0.12; f.hole.scale.setScalar(Math.min(1.9, 0.5 + Math.max(0, end))); f.falls.rotation.x = fresh < 1 ? -1.5 * (1 - fresh) : end > 0 ? -1.5 * smooth(0.95, 1.35, end) + (still ? 0 : 0.02 * Math.sin(t * 80) * (end < 0.95 ? 1 : 0)) : 0;
    });
    const on = shot >= 0 && shot < BURNS - CHARGE, chest = FIGURES[k].chest * FIGURES[k].size * VIEW.figure, off = run.what === 'lasersentry' ? xOf(run.outs[k]) : 0, to = new T.Vector3(off * 0.5, -VIEW.h / 2 + VIEW.stand + chest, -0.095), from = new T.Vector3(off * 0.86, -VIEW.h / 2 - 0.006, 0.028), way = to.clone().sub(from), long = way.length() * Math.min(1, shot / 0.1 + 0.05);
    this.far.visible = this.farHalo.visible = on; this.burn.visible = end > 0.1 && end < 2; if (on) { const mid = from.clone().addScaledVector(way.normalize(), long / 2); this.far.position.copy(mid); this.far.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), way); this.far.scale.set(0.0045, long, 0.0045); this.farHalo.position.copy(mid).add(new T.Vector3(0, 0, 0.004)); this.farHalo.quaternion.copy(this.far.quaternion); this.farHalo.scale.set(0.05, long, 1); }
    if (this.burn.visible) { this.burn.position.copy(to).add(new T.Vector3(0, 0, 0.006)); this.burn.scale.setScalar(on ? 0.11 * (1 + (still ? 0 : 0.1 * Math.sin(t * 50))) : 0.06 * Math.max(0, 1 - (end - 1.2) * 1.4)); }
  }

  private poseThings(run: PrismRun, t: number, still: boolean): void {
    const { things, puffs } = this, ago = (k: Burnt) => t - run.burntAt(k), r = Math.random, puff = t - this.smoke > 0.09; if (puff) this.smoke = t;
    const { end } = run.ray, on = run.open && end in things ? things[end as Exclude<Burnt, 'crew'>] : null, up = (k: Exclude<Burnt, 'crew'>, y: number, ink: [number, number, number, number], big = 0.05) => { const p = things[k].base; if (puff && !still) puffs.add(p.x + (r() - 0.5) * 0.03, y, p.z, (r() - 0.5) * 0.05, 0.12 + r() * 0.08, big, 0.9, ink); };
    if (on && puff && !still) puffs.add(on.base.x - Math.sign(on.base.x) * 0.045, BEAM, on.base.z, 0, 0.12, 0.03, 0.5, [0.7, 0.7, 0.7, 0.35]);
    const boil = ago('mug'); if (boil >= 0 && boil < 2.6) up('mug', 0.11, [0.95, 0.96, 1, 0.5], 0.06); things.mug.group.position.y = boil >= 0 && boil < 1.4 && !still ? 0.002 * Math.abs(Math.sin(boil * 60)) : 0;
    const lit = ago('cake') >= 0 && ago('cake') < 90, { flames, o } = this; flames.count = 5; this.candles.forEach(([x, z], i) => { const p = things.cake.base, s = lit ? Math.min(1, Math.max(0.001, (ago('cake') - i * 0.12) * 5)) * (still ? 1 : 1 + 0.16 * Math.sin(t * 19 + i * 2)) : 0.001; o.position.set(p.x + x, 0.0965, p.z + z); o.rotation.set(0, 0, 0); o.scale.set(s * 1.4, s * 1.5, s * 1.4); o.updateMatrix(); flames.setMatrixAt(i, o.matrix); }); flames.instanceMatrix.needsUpdate = true;
    const pop = ago('toaster'), fly = 0.72; this.bread.position.y = pop >= 0 && pop < fly ? 0.34 * 4 * (pop / fly) * (1 - pop / fly) + 0.02 * (pop / fly) : pop >= fly && pop < 90 ? 0.02 : 0; this.bread.rotation.x = pop >= 0 && pop < fly ? (pop / fly) * Math.PI * 2 : 0;
    if (pop >= 0 && pop < 0.05) for (let i = 0; i < 6; i++) { const p = things.toaster.base; this.crumbs.add({ x: p.x, y: 0.12, z: p.z + (r() - 0.5) * 0.06, vx: (r() - 0.5) * 0.7, vy: 0.5 + r() * 0.7, vz: (r() - 0.5) * 0.7, life: 3, spin: 6 }); } if (pop >= 0 && pop < 1.6) up('toaster', 0.12, [0.35, 0.33, 0.32, 0.4]);
    const gone = ago('plant'), dead = gone >= 0 && gone < 1e4, left = dead ? 1 - smooth(0.15, 0.8, gone) : 1; this.leaves.visible = left > 0.02; this.leaves.scale.set(0.35 + 0.65 * left, 0.6 + 0.4 * left, 0.35 + 0.65 * left); this.stump.visible = dead; if (dead && gone < 2.4) { up('plant', 0.12, [0.16, 0.15, 0.15, 0.6], 0.07); if (gone < 0.8) up('plant', 0.13, [1, 0.45, 0.1, 0.7], 0.05); }
  }

  private poseCrew(run: PrismRun, t: number, still: boolean): void {
    const { body, person: p, face } = this.crew, hot = t - run.burntAt('crew'), shot = run.since >= CHARGE ? run.since - CHARGE : -1, happy = run.called > 0 && !run.late; body.position.set(0.56, FLOOR, -1.24); body.rotation.y = Math.PI - 0.42;
    if (hot >= 0 && hot < 1.3) { p.flinch(still ? 0.3 : hot / 1.3, t); face.set(1, 1); if (hot < 0.1 && !still) this.puffs.add(0.5, 0.3, -0.72, 0, 0.3, 0.09, 0.9, [0.4, 0.4, 0.4, 0.6]); body.position.x += 0.06 * Math.sin(Math.min(1, hot * 3) * Math.PI); return; }
    if (run.what === 'lasersentry' && run.called > LOOKS - 0.1 && run.leaving < 0.3) { p.cheer(still ? 0 : 0.02 * Math.sin(t * 23), 2.75); p.head.rotation.set(0.12, 0, 0); face.set(0.5, 1); return; } // it has found somebody
    if (happy || (shot > 0.3 && run.since < NEXT)) { p.rejoice(still ? 0.26 : t); face.set(0.9, -0.9); return; }
    if (run.late) { p.stand(); p.head.rotation.x = -0.35; p.head.rotation.y = 0.3 * Math.sin(t * 5); face.set(0.05, 0.8); return; }
    p.attend(still ? 0 : t, 0, 0); face.set(run.since >= 0 ? 0.6 : 0.1, 0.2);
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const m of [this.glass, this.mounts, this.posts, this.cores, this.halos, this.pools, this.spots, this.fans, this.flames, this.gates]) m.count = Math.max(1, m.count);
    for (const o of [this.claw, this.far, this.farHalo, this.burn, this.leaves, this.stump, this.hook, this.plate, this.post, ...Object.values(this.guns).flatMap((g) => [g.back, g.front, g.wall]), ...this.figures.flatMap((f) => [f.group, f.sign, f.hole])]) o.visible = true;
    this.crumbs.add({ life: 1 }); this.puffs.add(0, 0.2, 0, 0, 0, 0.1, 1, [1, 1, 1, 1]); this.crumbs.update(0.01, 0); this.puffs.update(0.01); this.run = null;
  }
}
