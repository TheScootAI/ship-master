import * as T from 'three/webgpu';
import type { Node } from 'three/webgpu';
import { atan, float, mix, mx_noise_float, mx_worley_noise_float, normalView, positionLocal, positionViewDirection, sin, smoothstep, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { ASH, BRIM, CAP, FALLS, OPENS, STRIDE, type PumpRun } from '../game/pump';
import type { Point } from '../game/parts';
import { Brasch } from './brasch';
import { reflections } from './contact';
import { CRANK, Face, Person } from './crew';
import { drum, rod } from './emplacement';
import { bare, bend, chance, Puffs } from './fillings';
import { block, stencil } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

// Where the Cremator gets its fuel. One meter is one unit, the floor is at zero. The two tanks of its backpack stand in front, on
// a bench on a lift, open at the top; the hose hangs from a rail over them. Behind them a few steps lead up to a long corridor, and
// down that comes General Brasch.

const FROM = 8, EYE = 2.95, FIT = { half: 1.14, low: 0, high: 2.8 };
const TANK = { x: 0.5, y: 0.26, r: 0.4, open: 0.62 };
/** Up the outside of a tank: radius and height over its foot. */
const HULL: [number, number][] = [[0, 0], [0.26, 0.005], [0.35, 0.04], [0.392, 0.11], [0.4, 0.17], [0.4, 1.04], [0.392, 1.12], [0.362, 1.2], [0.3, 1.275], [0.22, 1.325], [0.15, 1.345], [0.14, 1.36], [0.14, 1.46]];
/** The backpack is drawn at `K` of the sizes in here and stands on a bench, so that it is as big as something on a back. */
const K = 0.52, BENCH = 0.9, HOLE = 0.66, up = (y: number) => BENCH + K * (y - 0.12), AT = TANK.x * K, MOUTH = up(TANK.y + 1.46), LID = MOUTH + 0.26 * K;
const LOW = 0.05, HIGH = 1.12, NECK = 1.46;
const WALL = -1.55, STEP = 0.5, STOPS = -0.92, DOOR = { half: 0.72, high: 2.45 }, END = -21, RAIL = 3.16, SPOUT = up(1.98);
const CREW = { x: -0.86, z: -0.3 };
const PUDDLE = { x: 0.12, z: 0.86 };
const DARK: Coat = { hex: 0x23272a, rough: 0.48, metal: 0.45, worn: 0.3 }, GRAY: Coat = { hex: 0x8d9495, rough: 0.46, metal: 0.3, worn: 0.4 }, RED: Coat = { hex: 0xb82a1c, rough: 0.42, metal: 0.15, worn: 0.5 }, YELLOW: Coat = { hex: 0xe0b21c, rough: 0.5, metal: 0.15 }, STEEL: Coat = { hex: 0x98a1a4, rough: 0.3, metal: 0.85 };
/** How high something is that fills a tank up to here, over its foot. */
const height = (v: number) => LOW + v * (HIGH - LOW);
const wide = (y: number) => { let i = 1; while (i < HULL.length - 1 && HULL[i][1] < y) i++; const [a, p] = HULL[i - 1], [b, q] = HULL[i]; return a + (b - a) * Math.max(0, Math.min(1, (y - p) / (q - p))); };

/** Bubbles: pale, with a darker rim where they meet. `at` in meters. */
const froths = (at: Node<'vec2'>, big: Node<'float'>) => { const d = mx_worley_noise_float(at.mul(30)).toVar(), fine = mx_worley_noise_float(at.mul(71)); return mix(vec3(1, 0.89, 0.67), vec3(0.72, 0.52, 0.28), smoothstep(0.3, 0.95, d).mul(0.6).add(smoothstep(0.35, 1, fine).mul(0.25)).add(big.mul(0.18)).clamp(0, 1)); };
interface One { body: T.Group; person: Person; face: Face }
interface Vat { group: T.Group; cap: T.Group; fuel: { value: number }; foam: { value: number }; boil: { value: number }; lid: T.Mesh; froth: { value: number }; head: T.Mesh; blob: { value: number } }

export class PumpRoom {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(24, 1, 1, 60);
  readonly monitorCamera = new T.PerspectiveCamera(24, 0.82 / 0.56, 1, 60);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 110 };
  private size = { w: 1, h: 1 };
  private coat = coating(false);
  private kit = new T.Group(); private pack = new T.Group(); private vats: Vat[] = [];
  private hose = new T.Group(); private valve = uniform(0); private stream: T.Mesh; private runs = uniform(0);
  private wheel = new T.Group(); private mop = new T.Group();
  private wet = uniform(0);
  private general = new Brasch(); private pumper: One; private mopper: One;
  private flash = new T.PointLight(0xff8a30, 0, 9, 1.3); private lamp = new T.PointLight(0xffdcae, 0, 5, 1.4); private tip = new T.PointLight(0xff5a1c, 0, 2.2, 1.6);
  private puffs = new Puffs(150); private drops: Bits; private suds: Bits; private ash: Bits;
  private run: PumpRun | null = null; private last = 0; private turned = 0; private sway = 0; private jolt = 0; private smoked = 0; private overs = [-9, -9]; private lit = false; private fell = false; private gone = false; private sooty = false; private mopping = 0; private at = 0; private base = new T.Vector3();
  private floorFire: T.Mesh[]; private tankFire: T.Mesh[];
  private lettered = false;

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x050608); scene.fog = new T.Fog(0x0b0c0e, 13, 34);
    scene.environment = reflections(); scene.environmentIntensity = 0.5;
    scene.add(new T.HemisphereLight(0xb4c4d6, 0x4c3424, 0.55));
    const key = new T.DirectionalLight(0xffe0b6, 3.3); key.position.set(-3.4, 8, 6.4); key.target.position.set(0.1, 1, -0.2);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, top: 2.8, bottom: -2.2, near: 3, far: 16 });
    const cold = new T.PointLight(0x6fa8e0, 8, 6, 1.5); cold.position.set(1.7, 2.7, -0.9);
    scene.add(key, key.target, cold, this.flash, this.lamp, this.tip);
    this.buildRoom();
    for (let i = 0; i < 2; i++) this.vats.push(this.makeTank(i));
    this.makeRack(); this.pack.scale.setScalar(K); this.pack.position.y = up(0); this.kit.add(this.pack); scene.add(this.kit);
    this.stream = this.makeHose(); this.makePool(); this.floorFire = [this.flames(1.7, 0.85, PUDDLE.x, 0, PUDDLE.z - 0.1, this.scene, 1), this.flames(1.3, 0.6, PUDDLE.x + 0.05, 0, PUDDLE.z + 0.14, this.scene, 7)]; this.tankFire = [0, 1].map((i) => this.flames(0.85, 2.5, 0, NECK - 0.05, 0.03, this.vats[i].group, 3 + i * 4)); this.makeWheel(); this.makeMop();

    const one = (i: number, hair: number, tash: boolean): One => { const person = new Person(i, i === 2), face = new Face(hair, tash, i % 4, 1.2), body = new T.Group(); person.head.add(face.group); body.rotation.order = 'YXZ'; body.add(person.body); scene.add(body); return { body, person, face }; };
    this.pumper = one(3, 0x8a4a1c, false); this.mopper = one(2, 0x17120f, true);
    this.pumper.body.position.set(CREW.x, 0, CREW.z); scene.add(this.general.body);
    const drop = (hex: [number, number, number]) => new T.MeshBasicMaterial({ color: new T.Color(...hex) });
    this.drops = new Bits(new T.SphereGeometry(0.016, 8, 6), drop([0.95, 0.42, 0.05]), 40, () => {});
    this.suds = new Bits(new T.SphereGeometry(0.02, 10, 7).scale(1, 0.75, 1), new T.MeshStandardMaterial({ color: 0xf3dfae, roughness: 0.6 }), 60, (o, b) => o.scale.multiplyScalar(Math.max(0, 1 - (b.age / b.life) ** 3)));
    this.ash = new Bits(new T.SphereGeometry(0.013, 8, 6), drop([3.2, 0.9, 0.18]), 8, () => {});
    scene.add(this.drops.mesh, this.suds.mesh, this.ash.mesh, this.puffs.mesh);
  }

  private add(b: Batch, to: T.Object3D = this.scene): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = true; to.add(m); return m; }

  /** Cut open in front, neck and all, so that you see what is going on in there. */
  private makeTank(i: number): Vat {
    const group = new T.Group(), b = new Batch(), inside = new Batch(), { r, open } = TANK;
    const around = (steps: [number, number][], from = open, to = 2 * Math.PI - open, sides = 40) => bare(new T.LatheGeometry(steps.map(([q, y]) => new T.Vector2(q, y)), sides, from, to - from));
    b.add(GRAY, around(HULL.slice(2)), drum(HULL.slice(0, 4), 48)); b.add(RED, around([[r + 0.001, 0.4], [r + 0.005, 0.405], [r + 0.005, 0.815], [r + 0.001, 0.82]]));
    for (const y of [0.3, 0.93]) { b.add(DARK, drum([[r - 0.004, y - 0.055], [r + 0.02, y - 0.05], [r + 0.02, y + 0.05], [r - 0.004, y + 0.055]], 48).scale(1, 1, 1)); }
    b.add(STEEL, ...[0.3, 0.93].flatMap((y) => [-1, 1].map((s) => block(0, 0, 0, 0.1, 0.05, 0.02, 0.006).translate(0, y, r + 0.028).rotateY(s * 0.83))), drum([[0.14, NECK - 0.02], [0.156, NECK - 0.015], [0.156, NECK + 0.01], [0.128, NECK + 0.012]], 36));
    b.add(YELLOW, drum([[0.142, 1.375], [0.15, 1.378], [0.15, 1.4], [0.142, 1.403]], 36), ...[0, 1, 2, 3].map((k) => block(0, 0, 0, 0.09, 0.03, 0.004, 0).rotateZ(0.45).translate(0, 0.49 + k * 0.08, r + 0.008).rotateY((i ? 1 : -1) * 0.8)), ...[0, 1, 2, 3].map((k) => block(0, 0, 0, 0.09, 0.03, 0.004, 0).rotateZ(-0.45).translate(0, 0.49 + k * 0.08, r + 0.008).rotateY((i ? -1 : 1) * 0.8)));
    // Its edges, where it has been cut.
    for (const s of [-1, 1]) b.add(STEEL, bend(HULL.slice(3).map(([q, y]) => [Math.sin(s * open) * (q + 0.001), y, Math.cos(open) * (q + 0.001)]), 0.011, 6, 40));
    this.add(b, group);
    inside.add({ hex: 0x4e5452, rough: 0.55, metal: 0.4 }, around([...HULL.slice(2)].reverse().map(([q, y]) => [q - 0.008, y])));
    // The line: full is here.
    inside.add({ hex: 0xffffff, rough: 0.4, glow: 0.35 }, around([[wide(height(1)) - 0.01, height(1) + 0.008], [wide(height(1)) - 0.01, height(1) - 0.008]]));
    this.add(inside, group).castShadow = false;
    const mark = new Batch(); for (const s of [-1, 1]) mark.add({ hex: 0x7dff6a, glow: 1.1 }, block(0, 0, 0, 0.075, 0.02, 0.012, 0.003).translate(0, height(1), wide(height(1)) + 0.012).rotateY(s * (open - 0.1))); this.add(mark, group).castShadow = false;

    // What is in it: amber below, froth on top, and nothing over that.
    const fuel = uniform(0), foam = uniform(0), boil = uniform(0), froth = uniform(0), y = positionLocal.y, m = new T.MeshStandardNodeMaterial({ roughness: 0.25, metalness: 0, alphaTest: 0.5 }), at = positionLocal;
    const wave = sin(at.x.mul(17).add(time.mul(7))).mul(0.006).add(sin(at.x.mul(31).sub(time.mul(11))).mul(0.003)).mul(boil.mul(1.3).add(0.25)), fuelTop = fuel.mul(HIGH - LOW).add(LOW).add(wave), top = fuelTop.add(foam.mul(HIGH - LOW)).add(0.017);
    const big = mx_noise_float(vec3(at.x.mul(13), at.y.mul(13).sub(time.mul(0.9)), at.z.mul(13).add(3))), rising = smoothstep(0.42, 0.55, mx_noise_float(vec3(at.x.mul(22), at.y.mul(16).sub(time.mul(5)), at.z.mul(22)))).mul(boil);
    const isFoam = smoothstep(-0.012, 0.01, y.sub(fuelTop)), deep = fuelTop.sub(y).clamp(0, 1), edge = normalView.dot(positionViewDirection).clamp(0, 1);
    const amber = mix(vec3(0.86, 0.23, 0.012), vec3(0.34, 0.05, 0.004), deep.mul(1.1).clamp(0, 1)).add(vec3(0.5, 0.24, 0.05).mul(rising)), white = froths(vec2(atan(at.x, at.z).mul(0.4), at.y.sub(time.mul(0.012))), big).mul(smoothstep(-0.02, 0.09, y.sub(fuelTop)).mul(0.3).add(0.7));
    m.colorNode = mix(amber, white, isFoam); m.emissiveNode = mix(amber.mul(edge.mul(0.35).add(0.12)), white.mul(0.1), isFoam); m.roughnessNode = mix(float(0.12), float(0.8), isFoam); m.opacityNode = y.lessThan(top).select(float(1), float(0));
    const body = new T.Mesh(bare(new T.LatheGeometry(HULL.map(([q, v]) => new T.Vector2(Math.max(0, q - 0.014), v + 0.01)), 40)), m); body.receiveShadow = true; group.add(body);
    const spread = uniform(0.38), f = new T.MeshStandardNodeMaterial({ roughness: 0.6 }); f.colorNode = mix(vec3(0.62, 0.17, 0.012), froths(vec2(at.x.mul(spread), at.z.mul(spread)), float(0)), froth);
    const lid = new T.Mesh(new T.CircleGeometry(1, 36).rotateX(-Math.PI / 2), f); lid.receiveShadow = true; group.add(lid);
    // Glass in front of it.
    const glass = new T.MeshPhysicalNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.05, metalness: 0 }); glass.colorNode = vec3(0.75, 0.85, 0.9); glass.opacityNode = edge.oneMinus().pow(2.4).mul(0.45).add(0.04);
    const pane = new T.Mesh(bare(new T.LatheGeometry(HULL.slice(3).map(([q, v]) => new T.Vector2(q - 0.004, v)), 26, -open, 2 * open)), glass); pane.renderOrder = 4; group.add(pane);
    // When it is too much: a head on it, like on a glass of beer.
    const blob = uniform(0), h = new T.MeshStandardNodeMaterial({ roughness: 0.75 }), n = mx_noise_float(positionLocal.mul(9).add(vec3(0, time.mul(-0.8), i * 5))); h.positionNode = positionLocal.mul(n.mul(0.28).add(1)); h.colorNode = froths(vec2(positionLocal.x, positionLocal.y.sub(time.mul(0.03))), n); h.emissiveNode = vec3(0.08, 0.06, 0.03).mul(blob);
    const head = new T.Mesh(new T.SphereGeometry(0.2, 30, 20).scale(1, 0.75, 1), h); head.position.y = NECK + 0.02; head.castShadow = true; group.add(head);

    // The cap, on a hinge behind the neck.
    const cap = new T.Group(), c = new Batch(), C = (g: T.BufferGeometry) => g.translate(0, 0, 0.17);
    c.add({ hex: 0x565d61, rough: 0.42, metal: 0.4, worn: 0.4 }, C(drum([[0, 0.255], [0.05, 0.255], [0.055, 0.235], [0.12, 0.225], [0.143, 0.2], [0.146, 0.03], [0.16, 0.02], [0.16, 0], [0, 0]], 36)), block(0, 0.02, 0, 0.09, 0.05, 0.1, 0.01)); c.add(YELLOW, C(drum([[0.147, 0.045], [0.153, 0.05], [0.153, 0.075], [0.147, 0.08]], 36))); c.add(STEEL, C(drum([[0, 0.272], [0.034, 0.27], [0.036, 0.25]], 20)), rod([-0.06, 0, 0], [0.06, 0, 0], 0.017, 10));
    this.add(c, cap); cap.position.set(0, NECK + 0.012, -0.17); group.add(cap);
    group.position.set(i ? TANK.x : -TANK.x, TANK.y, 0); this.pack.add(group);
    return { group, cap, fuel, foam, boil, lid, froth, head, blob };
  }

  /** What the tanks stand on, and what makes two tanks a backpack: a frame, a gauge between them, and the small tank below. */
  private makeRack(): void {
    const b = new Batch(), l = new Batch(), wide = 2 * HOLE - 0.12;
    // The lift, and the bench on it.
    l.add({ hex: 0x39434a, tile: 'tread', rough: 0.5, metal: 0.45, scale: 0.4 }, block(0, 0.05, 0.04, wide, 0.1, 1.02, 0.015)); l.add({ ...YELLOW, tile: 'hazard', scale: 0.22 }, block(0, 0.05, 0.555, wide, 0.075, 0.02, 0.004), block(0, BENCH - 0.035, 0.262, 1.0, 0.05, 0.012, 0.003));
    l.add({ hex: 0x4d575c, tile: 'tread', rough: 0.5, metal: 0.45, scale: 0.3 }, block(0, BENCH - 0.035, 0, 1.02, 0.07, 0.52, 0.012)); l.add(GRAY, block(0, 0.46, 0, 0.56, 0.74, 0.3, 0.02)); l.add(DARK, block(0, 0.12, 0, 0.7, 0.06, 0.42, 0.012), block(0, 0.81, 0, 0.7, 0.06, 0.4, 0.012), ...[-1, 1].map((s) => block(s * 0.3, 0.46, 0, 0.05, 0.7, 0.34, 0.01)));
    l.add(STEEL, rod([0, 0, 0], [0, -5, 0], 0.16, 24), ...[-1, 1].map((s) => rod([s * 0.44, 0.1, 0.12], [s * 0.44, BENCH - 0.06, 0.12], 0.022, 12))); this.add(l, this.kit);
    // What makes it a backpack: padded straps, one on each side.
    b.add({ hex: 0x6a5a3c, tile: 'cloth', rough: 0.9, metal: 0, scale: 0.12 }, ...[-1, 1].map((s) => bend([[s * 0.3, 1.3, -0.3], [s * 0.82, 1.34, -0.32], [s * 1.16, 1.0, -0.26], [s * 1.12, 0.5, -0.2], [s * 0.88, 0.2, -0.24], [s * 0.4, 0.22, -0.32]], 0.05, 8, 40))); b.add(STEEL, ...[-1, 1].map((s) => block(s * 1.14, 0.62, -0.215, 0.14, 0.1, 0.12, 0.01)));
    for (const s of [-1, 1]) b.add(DARK, drum([[0.3, 0.12], [0.3, 0.2], [0.27, 0.27], [0.2, 0.27]], 40).translate(s * TANK.x, 0, 0));
    b.add(DARK, block(0, 0.86, -0.3, 0.7, 1.2, 0.08, 0.03), block(0, 0.92, 0.02, 0.15, 0.98, 0.3, 0.02), block(0, 1.44, 0.02, 0.12, 0.1, 0.2, 0.02)); b.add(STEEL, bend([[-0.36, 1.68, -0.02], [-0.16, 1.62, 0.02], [0, 1.5, 0.05]], 0.024, 8, 20), bend([[0.36, 1.68, -0.02], [0.16, 1.62, 0.02], [0, 1.5, 0.05]], 0.024, 8, 20), bend([[0, 0.44, 0.12], [0, 0.34, 0.24], [-0.1, 0.26, 0.4], [-0.3, 0.24, 0.42]], 0.022, 8, 20));
    b.add({ ...GRAY, hex: 0x4a5053 }, drum([[0, -0.36], [0.05, -0.355], [0.1, -0.32], [0.12, -0.26], [0.12, 0.26], [0.1, 0.32], [0.05, 0.355], [0, 0.36]], 32).rotateZ(Math.PI / 2).translate(0, 0.25, 0.43)); b.add(DARK, ...[-0.2, 0.2].map((x) => drum([[0.121, -0.025], [0.128, -0.02], [0.128, 0.02], [0.121, 0.025]], 32).rotateZ(Math.PI / 2).translate(x, 0.25, 0.43)));
    this.add(b, this.pack);
    // How much is in both, in one line of light.
    const m = new T.MeshBasicNodeMaterial(), v = uv().y; m.colorNode = mix(vec3(0.05, 0.05, 0.045), mix(vec3(2, 0.95, 0.12), vec3(0.4, 2.4, 0.5), smoothstep(0.985, 1, this.level)), smoothstep(v.sub(0.012), v.add(0.012), this.level)).mul(smoothstep(0.44, 0.36, v.mul(12).fract().sub(0.5).abs()).mul(0.85).add(0.15));
    const line = new T.Mesh(new T.PlaneGeometry(0.055, 0.78), m); line.position.set(0, 0.92, 0.176); this.pack.add(line);
  }
  private level = uniform(0);

  /** From the rail down: a carriage, the hose, and a brass spout. Returns what comes out of it. */
  private makeHose(): T.Mesh {
    const b = new Batch(), top = (RAIL - SPOUT) / K;
    b.add(YELLOW, block(0, top - 0.09, 0, 0.26, 0.1, 0.16, 0.02)); b.add({ hex: 0x17191a, rough: 0.85, metal: 0.05, tile: 'ribs', scale: 0.09 }, rod([0, 0.3, 0], [0, top - 0.1, 0], 0.036, 14));
    b.add({ hex: 0xc4902e, rough: 0.28, metal: 0.8 }, drum([[0.02, 0], [0.03, 0], [0.036, 0.1], [0.05, 0.12], [0.05, 0.22], [0.056, 0.23], [0.056, 0.3], [0.04, 0.31]], 24)); b.add(RED, block(0.075, 0.18, 0, 0.07, 0.035, 0.04, 0.008), block(0.115, 0.13, 0, 0.022, 0.16, 0.04, 0.008));
    this.add(b, this.hose);
    const l = new T.MeshBasicNodeMaterial(); l.colorNode = mix(vec3(2.4, 0.16, 0.06), vec3(0.3, 2.4, 0.4), this.valve); const lamp = new T.Mesh(new T.SphereGeometry(0.02, 14, 10), l); lamp.position.set(0, 0.265, 0.056); this.hose.add(lamp);
    this.hose.scale.setScalar(K); this.hose.position.set(-AT, SPOUT, 0); this.scene.add(this.hose);
    const m = new T.MeshStandardNodeMaterial({ roughness: 0.15 }), n = mx_noise_float(vec2(positionLocal.x.mul(40), positionLocal.y.mul(5).add(time.mul(9)))); m.colorNode = mix(vec3(0.75, 0.26, 0.02), vec3(1, 0.62, 0.16), smoothstep(-0.2, 0.4, n)); m.emissiveNode = vec3(0.3, 0.11, 0.01);
    m.positionNode = positionLocal.mul(vec3(this.runs.mul(n.mul(0.25).add(1)), 1, this.runs));
    const s = new T.Mesh(new T.CylinderGeometry(0.024, 0.03, 1, 12, 8, true).translate(0, -0.5, 0), m); s.scale.set(K, 1, K); this.scene.add(s); return s;
  }

  /** Flames that stand on a line: tongues of noise that rush up, white at the foot and red at the tips. */
  private flames(w: number, h: number, x: number, y: number, z: number, to: T.Object3D, seed: number): T.Mesh {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide }), q = uv(), p = vec2(q.x.sub(0.5).mul(w), q.y.mul(h)), n = mx_noise_float(vec3(p.x.mul(6.5), p.y.mul(2.4).sub(time.mul(3.4)), time.mul(0.9).add(seed))).add(mx_noise_float(vec3(p.x.mul(15), p.y.mul(6).sub(time.mul(5.6)), seed)).mul(0.45));
    const side = q.x.sub(0.5).abs().mul(2), hot = float(1).sub(q.y.mul(1.25)).sub(side.pow(2.5).mul(0.75)).add(n.mul(q.y.mul(0.9).add(0.25))).mul(this.burning).toVar();
    m.colorNode = mix(mix(vec3(1.3, 0.1, 0.01), vec3(2.6, 0.62, 0.04), smoothstep(0.08, 0.4, hot)), vec3(3.4, 2.1, 0.75), smoothstep(0.5, 0.95, hot)); m.opacityNode = smoothstep(0.03, 0.24, hot).mul(0.95).mul(smoothstep(0, 0.05, q.y));
    const o = new T.Mesh(new T.PlaneGeometry(w, h).translate(0, h / 2, 0), m); o.position.set(x, y, z); o.renderOrder = 7; o.scale.setScalar(0.001); to.add(o); return o;
  }
  private burning = uniform(0);

  private makePool(): void {
    const m = new T.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.06, metalness: 0.1 }), q = uv().sub(0.5).mul(2), n = mx_noise_float(q.mul(2.1).add(4)).mul(0.24), far = q.length().add(n), foam = smoothstep(0.1, 0.45, mx_noise_float(q.mul(9)).add(mx_noise_float(q.mul(25)).mul(0.5)));
    const inside = this.wet.sub(far); m.opacityNode = smoothstep(0, 0.05, inside).mul(smoothstep(0, 0.3, inside).mul(0.3).add(0.5)); m.colorNode = mix(mix(vec3(0.5, 0.17, 0.012), vec3(0.75, 0.32, 0.03), smoothstep(0.12, 0, inside)), vec3(0.95, 0.84, 0.6), foam.mul(smoothstep(0.3, 0.06, inside)).mul(0.5)); m.emissiveNode = vec3(0.1, 0.035, 0.002);
    const o = new T.Mesh(new T.PlaneGeometry(2.1, 0.9).rotateX(-Math.PI / 2), m); o.position.set(PUDDLE.x, 0.008, PUDDLE.z); o.receiveShadow = true; this.scene.add(o);
  }

  private makeWheel(): void {
    const b = new Batch(), w = new Batch(), x = CREW.x, z = CREW.z + CRANK.ahead;
    // A pump on a pillar, with the wheel in front of whoever turns it.
    b.add(DARK, block(x, 0.05, z + 0.16, 0.34, 0.1, 0.34, 0.02), block(x, 0.98, z + 0.17, 0.26, 0.4, 0.2, 0.04)); b.add(GRAY, rod([x, 0.08, z + 0.17], [x, 0.82, z + 0.17], 0.06, 20)); b.add(RED, rod([x, CRANK.up, z + 0.02], [x, CRANK.up, z + 0.2], 0.05, 18)); b.add(GRAY, block(x, 1.17, z + 0.17, 0.2, 0.2, 0.16, 0.03)); b.add({ hex: 0xe9e4d2, rough: 0.6, metal: 0 }, bare(new T.CylinderGeometry(0.075, 0.075, 0.02, 24).rotateX(Math.PI / 2)).translate(x, 0.99, z + 0.28)); b.add(STEEL, drum([[0.074, 0], [0.086, 0.004], [0.086, 0.024], [0.074, 0.028]], 28).rotateX(Math.PI / 2).translate(x, 0.99, z + 0.27), bend([[x, 1.05, z + 0.22], [x - 0.16, 1.32, z + 0.1], [x - 0.34, 1.9, z - 0.35], [x - 0.36, RAIL + 0.3, z - 0.4]], 0.03, 8, 30)); this.add(b);
    w.add(RED, bare(new T.TorusGeometry(CRANK.r + 0.02, 0.016, 10, 36)), ...[0, 1, 2].map((k) => block(0, 0, 0, 2 * CRANK.r, 0.022, 0.014, 0.004).rotateZ((k * Math.PI) / 3))); w.add(DARK, rod([CRANK.r, 0, 0], [CRANK.r, 0, -0.1], 0.016, 10)); this.add(w, this.wheel); this.wheel.position.set(x, CRANK.up, z); this.scene.add(this.wheel);
  }
  private makeMop(): void {
    const b = new Batch(); b.add({ hex: 0x9a6a34, rough: 0.7, metal: 0 }, rod([0, 0.1, 0], [0, 1.45, 0], 0.014, 10)); b.add(DARK, block(0, 0.09, 0, 0.26, 0.04, 0.07, 0.01)); b.add({ hex: 0xd8d2c0, rough: 1, metal: 0, tile: 'cloth', scale: 0.1 }, ...Array.from({ length: 13 }, (_, i) => bend([[-0.12 + i * 0.02, 0.08, 0], [-0.13 + i * 0.022, 0.03, 0.03 * (i % 2 ? 1 : -1)], [-0.15 + i * 0.025, 0.012, 0.09 * (i % 2 ? 1 : -1)]], 0.012, 5, 8)));
    this.add(b, this.mop); this.scene.add(this.mop);
  }

  private buildRoom(): void {
    const b = new Batch(), W = 2.4, D = DOOR.half, H = STEP + DOOR.high;
    b.add({ hex: 0x596369, tile: 'floor', rough: 0.42, metal: 0.4, scale: 0.8 }, block(0, -0.05, 2.95 + 0.62, 2 * W, 0.1, 5.9, 0), ...[-1, 1].map((s) => block((s * (W + HOLE)) / 2, -0.05, -0.45, W - HOLE, 0.1, 2.2, 0)), block(0, -0.05, -1.02, 2.2, 0.1, 1.06, 0));
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.7, scale: 0.25 }, block(0, 0.002, 0.64, 2 * HOLE + 0.08, 0.008, 0.08, 0), ...[-1, 1].map((s) => block(s * HOLE, 0.002, 0.08, 0.08, 0.008, 1.2, 0))); b.add({ hex: 0x0b0e10, rough: 1 }, block(0, -2.4, -0.52, 2 * HOLE, 4.6, 0.04, 0), ...[-1, 1].map((s) => block(s * (HOLE + 0.02), -2.4, 0.05, 0.04, 4.6, 1.2, 0)));
    // The wall, with a door in it that somebody should have closed.
    const wall: Coat = { hex: 0x4a4f52, tile: 'wall', rough: 0.62, metal: 0.3, scale: 0.85 }; for (const s of [-1, 1]) b.add(wall, block(s * (D + (W - D) / 2), 2.1, WALL - 0.1, W - D, 4.4, 0.2, 0.01), block(s * (W - 0.1), 2.1, 0.6, 0.2, 4.4, 4.4, 0.01)); b.add(wall, block(0, H + 0.7, WALL - 0.1, 2 * D, 1.4, 0.2, 0.01));
    for (const s of [-1, 1]) { b.add({ ...YELLOW, tile: 'hazard', scale: 0.25 }, block(s * (D + 0.05), STEP + DOOR.high / 2, WALL + 0.03, 0.1, DOOR.high, 0.1, 0.01)); b.add(DARK, block(s * (D + 0.17), H / 2 + 0.1, WALL + 0.06, 0.15, H + 0.2, 0.16, 0.03)); } b.add(DARK, block(0, H + 0.07, WALL + 0.06, 2 * D + 0.48, 0.14, 0.16, 0.03));
    // The landing in front of it.
    b.add({ hex: 0x4d575c, tile: 'tread', rough: 0.5, metal: 0.45, scale: 0.4 }, block(0, STEP / 2, (WALL - 0.62) / 2, 2 * D + 0.1, STEP, WALL * -1 - 0.62, 0.015)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.22 }, block(0, STEP - 0.035, -0.61, 2 * D + 0.1, 0.07, 0.02, 0.004));
    // The corridor: ribs, a grating, pipes, and a lamp every three meters.
    const long = WALL - END, mid = (WALL + END) / 2, pale: Coat = { hex: 0x5b646a, tile: 'wall', rough: 0.6, metal: 0.35, scale: 0.8 };
    b.add({ hex: 0x666f74, tile: 'grate', rough: 0.5, metal: 0.5, scale: 0.5 }, block(0, STEP - 0.05, mid, 2 * D + 0.6, 0.1, long, 0)); b.add(pale, ...[-1, 1].map((s) => block(s * (D + 0.32), STEP + 1.3, mid, 0.1, 2.9, long, 0)), block(0, H + 0.22, mid, 2 * D + 0.6, 0.1, long, 0), block(0, STEP + 1.3, END, 2 * D + 0.6, 2.9, 0.1, 0));
    for (let z = WALL - 0.7, i = 0; z > END + 0.5; z -= 1.5, i++) { b.add({ hex: 0x272d31, rough: 0.5, metal: 0.5 }, ...[-1, 1].map((s) => block(s * (D + 0.2), STEP + 1.3, z, 0.16, 2.6, 0.16, 0.02)), block(0, H + 0.1, z, 2 * D + 0.5, 0.16, 0.16, 0.02)); if (i % 2) { b.add({ hex: 0xffcf8c, glow: 4.5 }, block(0, H + 0.005, z, 0.7, 0.03, 0.1, 0.006)); b.add({ hex: 0xff9a4a, glow: 1.1 }, ...[-1, 1].map((s) => block(s * (D + 0.11), STEP + 0.25, z, 0.02, 0.05, 0.14, 0.004))); } }
    b.add({ hex: 0x8a5a34, rough: 0.4, metal: 0.7 }, rod([-D - 0.14, STEP + 2.0, WALL], [-D - 0.14, STEP + 2.0, END], 0.05), rod([D + 0.14, STEP + 1.9, WALL], [D + 0.14, STEP + 1.9, END], 0.035)); b.add({ hex: 0x9fc4f0, glow: 1.3 }, block(0, STEP + 1.35, END + 0.08, 0.9, 1.7, 0.03, 0.02)); b.add(DARK, block(0, STEP + 1.35, END + 0.12, 0.09, 1.8, 0.06, 0.01), ...[-0.55, 0, 0.55].map((y) => block(0, STEP + 1.35 + y, END + 0.12, 1, 0.08, 0.06, 0.01)));
    // The rail of the hose, drums along the walls, and what everybody can read.
    b.add(STEEL, block(0, RAIL + 0.02, 0, 2 * W, 0.05, 0.05, 0.006)); b.add({ hex: 0x2b3338, rough: 0.5, metal: 0.5 }, block(0, RAIL + 0.11, 0, 2 * W, 0.12, 0.2, 0.02)); b.add({ hex: 0xffe3b4, glow: 5 }, ...[-1, 1].map((s) => block(s * 1.25, 3.05, WALL + 0.04, 0.44, 0.05, 0.04, 0.01)));
    b.add(RED, ...[[1.22, 0], [1.5, 0.34], [1.78, -0.1]].map(([x, z]) => drum([[0, 0.02], [0.2, 0.02], [0.21, 0.05], [0.205, 0.28], [0.215, 0.3], [0.205, 0.32], [0.205, 0.56], [0.215, 0.58], [0.205, 0.6], [0.21, 0.84], [0.2, 0.86], [0.18, 0.84], [0, 0.84]], 28).translate(x, 0, -1.22 + z * 0.5))); b.add(DARK, ...[1.2, 1.31].map((x) => bare(new T.CylinderGeometry(0.03, 0.03, 0.03, 10)).translate(x, 0.86, -1.18)));
    b.add({ hex: 0xe9e4d2, rough: 0.7, metal: 0 }, block(1.15, 2.35, WALL + 0.02, 0.35, 0.48, 0.02, 0.01)); b.add({ hex: 0xe9e4d2, rough: 0.7, metal: 0 }, block(-1.15, 2.42, WALL + 0.02, 0.35, 0.36, 0.02, 0.01));
    const all = this.add(b); all.castShadow = true;
  }

  private letter(): void {
    this.lettered = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z: number, turn = 0, to: T.Object3D = this.scene) => { const m = stencil(text, w, h, ink, 800); m.position.set(x, y, z); m.rotation.z = turn; to.add(m); };
    // A sign with a cigar in a red ring.
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 230; c.height = 310; g.textAlign = 'center'; g.fillStyle = '#17150f'; g.lineCap = 'round';
    g.strokeStyle = '#6b3d1c'; g.lineWidth = 26; g.beginPath(); g.moveTo(62, 118); g.lineTo(150, 118); g.stroke(); g.fillStyle = '#ff5a1c'; g.fillRect(158, 105, 12, 26); g.strokeStyle = '#8b8b86'; g.lineWidth = 7; g.beginPath(); g.moveTo(168, 92); g.bezierCurveTo(150, 74, 184, 66, 166, 46); g.stroke();
    g.strokeStyle = '#c4271a'; g.lineWidth = 18; g.beginPath(); g.arc(115, 105, 84, 0, 7); g.moveTo(56, 164); g.lineTo(174, 46); g.stroke(); g.fillStyle = '#17150f'; g.font = '800 46px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; g.fillText('NO', 115, 242); g.fillText('SMOKING', 115, 290);
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4; const sign = new T.Mesh(new T.PlaneGeometry(0.33, 0.445), new T.MeshStandardMaterial({ map, transparent: true, roughness: 0.7 })); sign.position.set(1.15, 2.35, WALL + 0.035); this.scene.add(sign);
    say('YES, SIR,', 0.31, 0.1, '#a3180c', -1.15, 2.52, WALL + 0.035); say('THIS MEANS', 0.31, 0.093, '#a3180c', -1.15, 2.42, WALL + 0.035); say('YOU TOO', 0.31, 0.1, '#a3180c', -1.15, 2.32, WALL + 0.035);
    say('B/FLAM-80', 0.42, 0.09, '#17150f', 0, 0.52, 0.153, 0, this.kit); say(`FUEL DEPOT`, 0.8, 0.12, '#e0b21c', 0, STEP + DOOR.high + 0.07, WALL + 0.146);
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, reach = Math.hypot(FROM, EYE - 1.6);
    for (const [c, W, H, up, down] of [[this.camera, w, h, top, bottom], [this.monitorCamera, 82, 56, 0, 0]] as const) {
      const tall = H - up - down, scale = Math.min(W / 2 / FIT.half, tall / (FIT.high - FIT.low)), mid = (FIT.high + FIT.low) / 2 + (up + tall / 2 - H / 2) / scale;
      c.aspect = W / H; c.fov = (Math.atan(H / 2 / scale / reach) * 360) / Math.PI; c.position.set(0, EYE, FROM); c.lookAt(0, mid, 0); c.updateProjectionMatrix(); c.updateMatrixWorld();
      if (c === this.camera) this.base.copy(c.position);
    }
  }
  toPage(x: number, y: number, z = 0): Point { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** Under one of the tanks, for its number. */
  foot(i: number): Point { return this.toPage(i ? AT : -AT, BENCH - 0.1, 0.27); }

  update(run: PumpRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time;
    if (run !== this.run) {
      this.run = run; this.last = t; this.turned = this.sway = this.jolt = this.smoked = this.mopping = 0; this.overs = [-9, -9]; this.lit = this.fell = this.gone = this.sooty = false; this.at = run.side;
      this.puffs.clear(); this.drops.clear(); this.suds.clear(); this.ash.clear(); this.flash.intensity = 0;
      for (const o of [this.pumper.person, this.mopper.person]) o.soot(false);
    }
    const step = Math.min(0.1, Math.max(0, t - this.last)); this.last = t;
    const leaves = Math.max(0, run.leaving), rise = 1 - smooth(0.4, OPENS - 0.5, t); this.kit.position.y = -2.4 * rise - 6 * leaves * leaves; this.kit.visible = leaves < 1.2;
    run.tanks.forEach((_, i) => this.poseTank(run, i, t, step, still));
    this.level.value = (run.tanks[0].fuel + run.tanks[1].fuel) / 2;
    this.poseHose(run, t, step);
    this.wet.value += ((run.puddle ? 0.3 + 0.62 * Math.sqrt(run.puddle) : 0) - this.wet.value) * Math.min(1, step * 5);
    this.poseGeneral(run, t, step, still);
    this.posePumper(run, t, step, still);
    this.poseMopper(run, t, step, still);
    this.burn(run, t, step);
    if (leaves > 0 && !this.gone) { this.gone = true; this.jolt = 1.4; for (let i = 0; i < 26; i++) this.puffs.add((chance(i) - 0.5) * 2, 0.1, 0.2 + 0.4 * chance(i + 3), (chance(i + 2) - 0.5) * 1.6, 0.5 + 1.2 * chance(i + 5), 0.5 + 0.6 * chance(i), 1.1 + 0.8 * chance(i + 7), [0.36, 0.35, 0.33, 0.45]); }
    this.flash.intensity *= Math.exp(-step * 5); this.jolt *= Math.exp(-step * 7);
    this.puffs.update(step); this.drops.update(step, 9, 0.01); this.suds.update(step, 7, 0.02); this.ash.update(step, 0);
    const shake = still ? 0 : this.jolt * 0.03; this.camera.position.set(this.base.x + shake * Math.sin(t * 91), this.base.y + shake * Math.sin(t * 77), this.base.z); this.camera.updateMatrixWorld();
  }

  private poseTank(run: PumpRun, i: number, t: number, step: number, still: boolean): void {
    const q = run.tanks[i], v = this.vats[i], busy = run.pouring && run.x === i, g = run.gurgling(i) && !run.shut(i) ? (t - q.gurgleAt) : 0;
    const lift = Math.min(1, step * 18 + +(step === 0)); v.fuel.value += (q.fuel - v.fuel.value) * lift; v.foam.value += (q.foam - v.foam.value) * lift; v.boil.value += ((busy ? 0.6 : 0) + (g ? 1.2 : 0) - v.boil.value) * Math.min(1, step * 8);
    const top = height(Math.min(BRIM, v.fuel.value + v.foam.value)); v.lid.position.y = top + 0.003; v.lid.scale.setScalar(Math.max(0.01, wide(top - 0.01) - 0.0145)); v.froth.value = smooth(0.004, 0.03, v.foam.value);
    v.group.rotation.z = g && !still ? 0.022 * Math.sin(t * 47) * Math.min(1, g * 1.5) : 0; v.group.position.y = TANK.y + (g && !still ? 0.008 * Math.abs(Math.sin(t * 31)) : 0);
    const over = t - q.overAt, head = over < 1.6 && !run.shut(i) ? smooth(0, 0.12, over) * (1 - smooth(0.7, 1.6, over)) : 0; v.head.scale.setScalar(Math.max(0.001, head)); v.blob.value = head;
    if (q.overAt > this.overs[i]) { this.overs[i] = q.overAt; this.jolt = Math.max(this.jolt, 0.5); }
    if (step && over < 0.7) for (let k = 0; k < 2; k++) { const a = -1.9 + 3.8 * Math.random(); this.suds.add({ x: K * (v.group.position.x + 0.17 * Math.sin(a)), y: MOUTH, z: K * 0.17 * Math.cos(a) + 0.03, vx: Math.sin(a) * (0.3 + 0.6 * Math.random()), vy: 0.6 * Math.random(), vz: 0.8 + 0.6 * Math.random(), life: 0.75, size: 0.3 + 0.9 * Math.random() ** 2 }); }
    const shut = smooth(0, CAP * 0.62, t - q.capAt), blown = run.burnt === 'tanks' ? smooth(ASH + FALLS + 0.9, ASH + FALLS + 1.15, run.here) : 0, on = Math.max(shut, blown); v.cap.rotation.x = -2.05 * (1 - on) + (on === 1 ? 0.05 * Math.exp(-(t - q.capAt - 0.35) * 14) : 0); v.cap.position.y = NECK + 0.012;
    if (step && t - q.capAt > CAP * 0.62 && t - q.capAt - step <= CAP * 0.62) for (let n = 0; n < 10; n++) this.puffs.add(K * v.group.position.x, MOUTH, 0.06, (n - 4.5) * 0.14, 0.06, 0.08, 0.5, [0.9, 0.85, 0.7, 0.35]);
  }

  private poseHose(run: PumpRun, t: number, step: number): void {
    const x = AT * (run.x * 2 - 1), v = step ? (x - this.at) / step / K : 0; this.at = x;
    this.sway += (Math.max(-1, Math.min(1, -v * 0.14)) - this.sway) * Math.min(1, step * 9);
    const raised = run.doneAt < Infinity && !run.late ? smooth(0, 0.7, t - run.doneAt) : run.leaving > 0 ? smooth(0, 0.3, run.leaving) : 0, aside = run.doneAt < Infinity ? smooth(0, 0.9, t - run.doneAt) : 0, home = x + (Math.sign(x || 1) * 0.6 - x) * aside;
    this.hose.position.set(home + Math.sin(this.sway * 0.12) * (RAIL - SPOUT), SPOUT + 0.2 * raised, 0); this.hose.rotation.z = this.sway * 0.12; this.valve.value = run.flow;
    const i = run.side, on = run.pouring && run.x === i, floor = up(TANK.y + height(Math.min(BRIM, run.tanks[i].fuel + run.tanks[i].foam * 0.4))); this.runs.value = on ? 0.5 + 0.5 * run.flow : 0;
    this.stream.position.set(this.hose.position.x, SPOUT, 0); this.stream.scale.y = on ? Math.max(0.05, SPOUT - floor) : 0.001;
    if (step && on && Math.random() < step * 26) this.drops.add({ x, y: floor + 0.02, z: 0.06, vx: (Math.random() - 0.5) * 0.5, vy: 0.5 + Math.random() * 0.5, vz: 0.1, life: 0.16, size: 0.5 });
  }

  private poseGeneral(run: PumpRun, t: number, step: number, still: boolean): void {
    const { general: g } = this, { person: p, face, body } = g, here = run.here, away = run.away, z = STOPS - away, s = still ? 1 : t, tap = here - ASH;
    body.position.set(0.08 * Math.sin(away * 0.7) * Math.min(1, away), STEP, z); body.rotation.set(0, Math.PI, 0);
    const talks = !run.walking && here < 0;
    if (run.walking) p.stroll(-away * (Math.PI / STRIDE), false); else p.stand();
    body.updateMatrixWorld(true);
    let draw = 0.35 + 0.35 * Math.sin(s * 1.9);
    if (here > 0) { // he takes it out of his mouth, taps it, and puts it back
      const out = smooth(-0.62, -0.3, tap), over = smooth(-0.35, -0.05, tap), back = smooth(0.75, 1.15, tap), mouth = p.head.localToWorld(new T.Vector3(-0.03, 0.03, -0.24)), far = new T.Vector3(-0.3, 1.98, STOPS + 0.52), knock = tap > -0.05 && tap < 0.3 ? Math.abs(Math.sin((tap + 0.05) * 18)) * 0.035 : 0;
      const reach = Math.max(0, out - back), at = mouth.clone().lerp(far, Math.max(0, over - back)); at.y -= knock; p.bow(-0.12 * Math.max(0, over - back), 0.12 * Math.max(0, over - back));
      if (tap > -0.8 && tap < 1.35) { body.updateMatrixWorld(true); const low = new T.Vector3(-0.35, 1.5, STOPS + 0.05), k = smooth(-0.8, -0.55, tap) * (1 - smooth(1.05, 1.35, tap)); p.touch(1, low.lerp(at, k), 0.7); }
      if (reach > 0.5) g.offers(p.hand(1).add(new T.Vector3(0, 0.02, 0.05)), 0.3 + 0.5 * Math.max(0, over - back)); else g.smokes();
      face.set(tap > 1.7 && tap < 3.6 ? 0.3 + 0.3 * Math.abs(Math.sin(t * 11)) : 0.04, run.burnt === 'nothing' ? -0.45 : -0.8); face.look(0, tap < 1.2 ? -0.12 : 0);
      p.head.rotation.set(tap > -0.4 && tap < 1.6 ? -0.2 : 0.02, 0.1 * Math.sin(s * 0.9), 0); draw = tap > 1.3 ? 1 : 0.3;
    } else {
      g.smokes(talks ? 0.8 : 0.15, s); face.set(talks || run.telling ? 0.12 + 0.2 * Math.abs(Math.sin(s * 9)) : 0.02, -0.55); face.look(0, -0.15);
      if (talks) { p.head.rotation.set(0.05, 0.35 * Math.sin(s * 0.8), 0.04 * Math.sin(s * 2.1)); const k = 0.5 + 0.5 * Math.sin(s * 1.3); p.touch(1, body.localToWorld(new T.Vector3(0.26 + 0.1 * k, 1.28 + 0.14 * k, -0.42)), 1); }
    }
    g.ember.value += (draw - g.ember.value) * Math.min(1, step * 5);
    // The lamps in the corridor pass over him, and the cigar does the rest.
    const near = Math.abs((((WALL - 2.2 - z) % 3) + 4.5) % 3 - 1.5) / 1.5; this.lamp.position.set(0, STEP + 2.3, z + 0.5); this.lamp.intensity = away > 0.8 ? 5 + 9 * near * near : 3.4; g.far(away);
    const end = g.end(); this.tip.position.set(end.x, end.y + 0.02, end.z + 0.06); this.tip.intensity = 0.12 + 0.28 * g.ember.value;
    this.smoked += step; const every = here > 0 ? 0.11 : 0.15;
    while (this.smoked > every) { this.smoked -= every; const r = Math.random(); this.puffs.add(end.x, end.y + 0.02, end.z + 0.03, (r - 0.5) * 0.18, 0.28 + 0.12 * r, 0.12 + 0.12 * r, 1.5 + 0.7 * r, [0.6, 0.6, 0.62, 0.32]); }
    if (here > ASH && !this.fell) { this.fell = true; const to = new T.Vector3(-AT, run.shut(0) ? LID : MOUTH, 0); for (let k = 0; k < 3; k++) this.ash.add({ x: end.x, y: end.y, z: end.z, vx: (to.x - end.x) / FALLS + 0.05 * (k - 1), vy: (to.y - end.y) / FALLS, vz: (to.z - end.z) / FALLS, life: k ? FALLS * 0.9 : FALLS, size: k ? 0.8 : 1.6 }); }
  }

  private posePumper(run: PumpRun, t: number, step: number, still: boolean): void {
    const { body, person: p, face } = this.pumper, here = run.here, s = still ? 1 : t; this.turned += step * (run.pouring ? 9.5 : 0.35 * +(run.open)); body.rotation.y = Math.PI;
    if (this.sooty) { this.stunned(this.pumper, s, 0); return; }
    if (run.doneAt < Infinity && t > run.doneAt + 0.35) { this.wince(this.pumper, run, s, 0); return; }
    p.crank(this.turned, run.flow, s, run.away < 6 ? -0.55 : 0); this.wheel.rotation.z = Math.PI - this.turned;
    const scared = run.timed ? smooth(7, 1, run.away) : 0; face.set(0.12 + 0.3 * run.flow, run.gurgling(0) || run.gurgling(1) ? 1 : 0.2 + 0.7 * scared); face.look(0.35, here > -2 ? 0 : -0.15);
  }

  private poseMopper(run: PumpRun, t: number, step: number, still: boolean): void {
    const { body, person: p, face } = this.mopper, s = still ? 1 : t, wants = run.puddle > 0.001 && run.here < 0 ? 1 : 0; this.mopping += (wants - this.mopping) * Math.min(1, step * 6);
    const k = this.mopping, swing = Math.sin(s * 7.5); body.position.set(0.92 - 0.06 * k, 0, 0.1 + 0.34 * k); body.rotation.set(0, Math.PI - 0.25 + 0.1 * k, 0);
    const m = this.mop; m.position.set(0.825 - (0.325 + 0.17 * swing) * k, 0, 0.375 + (0.505 + 0.06 * Math.cos(s * 7.5)) * k); const hands = 0.71 - 0.02 * swing; m.rotation.set(-0.07 * k, 0, -Math.atan((hands - m.position.x) / 1.12) * k); const drops = run.burnt === 'floor' ? smooth(0, 0.45, run.here - ASH - FALLS - 0.1) ** 2 : 0; m.rotation.x += 1.5 * drops; m.position.y += 0.03 * drops; m.updateMatrixWorld(true);
    // The broom turns about his hands, so that it never swings into him.
    const holds = (i: number, y: number) => { body.updateMatrixWorld(true); p.clasp(i, m.localToWorld(new T.Vector3(0, y, 0)), new T.Vector3(0, 1, 0).transformDirection(m.matrixWorld), i ? 1.2 : 0.6); };
    if (this.sooty) { this.stunned(this.mopper, s, 1); holds(1, 1.24); holds(0, 1.06); return; }
    if (run.doneAt < Infinity && t > run.doneAt + 0.35 && k < 0.3) { this.wince(this.mopper, run, s, 1); if (!drops) holds(0, 1.06); return; }
    p.attend(s, 0, 0.15 * k); if (k > 0.4) p.bow(-0.22, 0.2 * swing); p.head.rotation.set(k > 0.4 ? -0.1 : 0.04, k > 0.4 ? 0 : 0.5 * smooth(-0.2, 0.6, Math.sin(s * 0.9)), 0); holds(1, 1.24); holds(0, 1.02);
    face.set(0.1 + 0.25 * k, k > 0.4 ? 0.7 : 0.1); face.look(k > 0.4 ? 0.2 : 0, k > 0.4 ? -0.5 : 0);
  }

  /** At attention while the general is here, with an eye on that cigar. */
  private wince(o: One, run: PumpRun, s: number, i: number): void {
    const { person: p, face } = o, here = run.here, tap = here - ASH, fear = smooth(-0.5, 0, tap) * (1 - smooth(FALLS + 0.1, FALLS + 0.8, tap)), hop = run.burnt === 'floor' && tap < 3 ? 1 : 0;
    if (hop) { p.panic(s * 13 + i); face.set(0.9, 1); return; }
    if (fear > 0.15) { p.flinch(0.45 * (1 - fear), s); face.set(0.15, 1, 1); return; }
    if (tap > FALLS) { p.attend(s, 0, 0); p.bow(-0.1, 0); face.set(0.5, 0.4); face.look(0, 0); return; }
    p.salute(); if (i) p.head.rotation.y = -0.4; face.set(0.03, 0.55); face.look(i ? -0.5 : 0.5, 0.1);
  }
  private stunned(o: One, s: number, i: number): void { const { person: p, face } = o; p.stand(); p.head.rotation.set(0.02, 0.15 * Math.sin(s * 0.7 + i), 0); face.set(0.25, 1, 0); face.look(0, 0); }

  /** What the ash finds. */
  private burn(run: PumpRun, t: number, step: number): void {
    const since = run.here - ASH - FALLS, floor = run.burnt === 'floor', lasting = floor ? 1.9 : 1.25, grows = since < 0 || run.burnt === 'nothing' ? 0 : smooth(0, floor ? 0.3 : 0.12, since) * (1 - smooth(lasting * 0.6, lasting, since));
    this.burning.value = 0.55 + 0.45 * grows; for (const o of this.floorFire) o.scale.set(floor && grows ? 0.35 + 0.65 * grows : 0.001, floor && grows ? grows : 0.001, 1); this.tankFire.forEach((o, i) => { const k = run.burnt === 'tanks' && grows && !run.shut(i) ? grows : 0.001; o.scale.set(k, k, 1); });
    if (since < 0) return;
    if (!this.lit) {
      this.lit = true; if (run.burnt === 'nothing') { for (let i = 0; i < 4; i++) this.puffs.add(-AT + (i - 1.5) * 0.02, LID + 0.01, 0.04, (i - 1.5) * 0.15, 0.2, 0.09, 0.8, [0.7, 0.68, 0.65, 0.5]); return; }
      const big = run.burnt === 'tanks'; this.jolt = big ? 3 : 0.8; this.flash.position.set(0, big ? 2.2 : 0.4, 0.9); this.flash.intensity = big ? 60 : 22;
    }
    if (run.burnt === 'nothing' || !step) return;
    const big = run.burnt === 'tanks', lasts = big ? 0.75 : 1.6; if (since < lasts) this.flash.intensity = Math.max(this.flash.intensity, (big ? 34 : 14) * (0.7 + 0.3 * Math.sin(t * 41)) * (1 - since / lasts));
    if (big) {
      if (since > 0.18 && !this.sooty) { this.sooty = true; this.pumper.person.soot(true); this.mopper.person.soot(true); }
      if (since < lasts) for (let k = 0; k < 3; k++) { const r = Math.random(), i = +(Math.random() > 0.5); if (run.shut(i)) continue; this.puffs.add((i ? 1 : -1) * AT + (r - 0.5) * 0.06, MOUTH, 0.1 + 0.25 * Math.random(), (Math.random() - 0.5) * 2.1, 2.6 + 3.2 * r, 0.42 + 0.4 * r, 0.5 + 0.35 * r, k < 1 ? [2.3, 0.5 + 0.35 * r, 0.05, 0.85] : [0.1, 0.09, 0.09, 0.6]); }
      else if (since < 2.4 && Math.random() < step * 22) this.puffs.add((Math.random() - 0.5) * 2, 1.4 + Math.random(), 0.2, 0, 0.5, 0.5, 1.4, [0.07, 0.07, 0.07, 0.4]);
    } else if (since < lasts) if (Math.random() < step * 26) { const r = Math.random(); this.puffs.add(PUDDLE.x + (r - 0.5) * 1.2, 0.6 + 0.3 * r, PUDDLE.z - 0.15, 0, 0.9, 0.3 + 0.2 * r, 1, [0.06, 0.055, 0.05, 0.4]); }
    if (!big && since > 1.1) this.wet.value *= Math.exp(-step * 6);
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    this.kit.position.y = 0; this.kit.visible = true; this.runs.value = 1; this.stream.scale.y = 0.5; this.wet.value = 0.8; for (const v of this.vats) { v.head.scale.setScalar(1); v.fuel.value = 0.5; v.foam.value = 0.2; }
    this.burning.value = 1; for (const o of [...this.floorFire, ...this.tankFire]) o.scale.setScalar(1);
    this.puffs.add(0, 1, 0, 0, 0, 1, 1, [0.5, 0.5, 0.5, 0.5]); this.puffs.update(0.01); this.run = null;
  }
}
