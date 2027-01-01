import * as T from 'three/webgpu';
import { float, mix, mx_noise_float, smoothstep, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { CUP, ENJOYS, FOAM, FOAMED, HEAD, LEARNED, LONG, MATCH, OPENS, OUT, PIVOT, READY, TURNS, type CigarRun } from '../game/cigar';
import type { Point } from '../game/parts';
import { Brasch, ROLL, TEETH } from './brasch';
import { reflections } from './contact';
import { Face, Person, sootReady } from './crew';
import { paintBanner } from './displays';
import { drum, rod } from './emplacement';
import { ball, bare, bend, chance, Puffs } from './fillings';
import { foot, head, MUZZLE, PILOT, UP, yoke } from './flamesentry';
import { block, plate, stencil } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

// General Brasch's study, where the Flame Sentry learns to be careful. One meter is one unit, the floor is at zero. Everything that
// matters happens in one upright plane, z = 0, which the camera looks straight at: the nozzle, the flame, the cigar and his cup.
// The sentry stands on a round lift on the left, he stands behind his desk on the right, and somebody waits in the back with an extinguisher.

const FROM = 6, EYE = 1.52, FIT = { mid: 0.07, half: 0.79, low: 0.16, high: 2.3 };
const WALL = -1.9, DESK = 0.78, HOLE = 0.52, LIFT = PIVOT.y - UP - MUZZLE[1];
/** Where the general stands, which way he faces, and from the middle of his head to his teeth. */
const HOME = new T.Vector3(0.46, 0, -0.075), FACES = 2.2, MOUTH = { x: LONG - HEAD.x, y: 0.015 - HEAD.y };
const AIDE = { x: -0.58, z: -1.2, yaw: -2.48 };
const WOOD: Coat = { hex: 0x5a3018, rough: 0.42, metal: 0, worn: 0.25 }, PANEL: Coat = { hex: 0x3d2416, rough: 0.55, metal: 0, worn: 0.15 }, BRASS: Coat = { hex: 0xc99a35, rough: 0.28, metal: 0.8 }, DARK: Coat = { hex: 0x24282a, rough: 0.5, metal: 0.45, worn: 0.3 }, STEEL: Coat = { hex: 0xa4acae, rough: 0.3, metal: 0.85 }, RED: Coat = { hex: 0xc02418, rough: 0.3, metal: 0.15 }, PAPER: Coat = { hex: 0xe9e2cc, rough: 0.8, metal: 0 };
const circle = (x: number, y: number, r: number, n = 48): Point[] => Array.from({ length: n }, (_, i) => ({ x: x + r * Math.cos((i / n) * 2 * Math.PI), y: y + r * Math.sin((i / n) * 2 * Math.PI) }));
/** Something flat drawn on the floor plan, x and z, `high` thick, with its top at `top`. */
const flat = (pts: Point[], high: number, top: number, bevel = 0.01, holes: Point[][] = []) => plate(pts.map((p) => ({ x: p.x, y: -p.y })), high, 0, bevel, holes.map((h) => h.map((p) => ({ x: p.x, y: -p.y })))).rotateX(-Math.PI / 2).translate(0, top - high / 2, 0);
const AHEAD = new T.Vector3(0, 0, -1);

export class Study {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(24, 1, 1, 40);
  readonly monitorCamera = new T.PerspectiveCamera(24, 0.82 / 0.56, 1, 40);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 110 };
  private size = { w: 1, h: 1 }; private base = new T.Vector3();
  private coat = coating(false);
  private kit = new T.Group(); private yoke = new T.Group(); private gun = new T.Group();
  private general = new Brasch(); private aide: { body: T.Group; person: Person; face: Face }; private tank = new T.Group();
  private jet: T.Mesh; private long = uniform(0.5); private blaze = uniform(0); private pilot: T.Mesh;
  private hair: T.Mesh; private hairy = uniform(0); private match = new T.Group(); private lather: T.Mesh[] = [];
  private glow = new T.PointLight(0xff8a3c, 0, 3.2, 1.5); private tip = new T.PointLight(0xff5a1c, 0, 1.6, 1.6);
  private puffs = new Puffs(120); private sparks: Bits; private foam: Bits; private tea: Bits;
  private run: CigarRun | null = null; private last = 0; private smoked = 0; private jolt = 0; private singed = 0; private seen = new Set<string>(); private held = 0; private ember = 0;
  private lettered = false;

  constructor() {
    const { scene, kit, yoke: y, gun, general } = this;
    scene.background = new T.Color(0x0a0705); scene.environment = reflections(); scene.environmentIntensity = 0.5;
    scene.add(new T.HemisphereLight(0xc8ccd6, 0x4a2c18, 0.6));
    const key = new T.DirectionalLight(0xffdcae, 3.1); key.position.set(-3.2, 5.6, 5.2); key.target.position.set(0, 1, -0.3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -1.9, right: 1.9, top: 2.2, bottom: -1.9, near: 2, far: 13 });
    const cold = new T.PointLight(0x7fb0e6, 4, 5, 1.5); cold.position.set(1.25, 2.35, -0.55); const shade = new T.PointLight(0xffc070, 1.1, 2.4, 1.5); shade.position.set(0.95, 1.06, 0.5);
    scene.add(key, key.target, cold, shade, this.glow, this.tip);
    this.buildRoom();

    // The sentry on its lift. It looks to the right.
    const b = new Batch(); b.add({ hex: 0x4d575c, tile: 'tread', rough: 0.5, metal: 0.45, scale: 0.3 }, drum([[HOLE - 0.03, LIFT - 0.05], [HOLE - 0.03, LIFT - 0.006], [HOLE - 0.036, LIFT], [0, LIFT]], 56)); b.add({ hex: 0xe0b21c, tile: 'hazard', rough: 0.5, metal: 0.1, scale: 0.2 }, drum([[HOLE - 0.034, 0.002], [HOLE - 0.034, LIFT - 0.05]], 56)); b.add(STEEL, rod([0, 0, 0], [0, -3.4, 0], 0.2, 24)); this.add(b, kit);
    const part = (g: T.BufferGeometry, to: T.Object3D) => { const m = new T.Mesh(g, this.coat); m.castShadow = m.receiveShadow = true; to.add(m); };
    const stands = new T.Group(); stands.position.y = LIFT; kit.add(stands); part(foot(), stands); y.position.y = UP; stands.add(y); part(yoke(), y); part(head(), gun); gun.rotation.order = 'YXZ'; y.add(gun); kit.position.x = PIVOT.x; scene.add(kit);
    this.jet = this.makeJet(); this.pilot = this.makePilot(); this.hair = this.makeHair(); this.makeMatch(); this.makeLather();

    // He carries his cigar himself no longer: it goes exactly where the rules have it.
    scene.add(general.body, general.cigar); general.cigar.scale.setScalar(LONG / ROLL);
    const person = new Person(3), face = new Face(0xa5592a, false, 3, 1.2), body = new T.Group(); person.head.add(face.group); body.add(person.body); body.position.set(AIDE.x, 0, AIDE.z); body.rotation.y = AIDE.yaw; scene.add(body); this.aide = { body, person, face }; this.makeTank();

    const lit = (hex: [number, number, number]) => new T.MeshBasicMaterial({ color: new T.Color(...hex) });
    this.sparks = new Bits(new T.SphereGeometry(0.006, 6, 5), lit([3.4, 1.5, 0.3]), 40, (o, q) => o.scale.multiplyScalar(1 - q.age / q.life)); this.foam = new Bits(new T.SphereGeometry(0.03, 10, 8), new T.MeshStandardMaterial({ color: 0xf6f8f8, roughness: 0.7 }), 70, () => {}); this.tea = new Bits(new T.SphereGeometry(0.008, 8, 6), new T.MeshStandardMaterial({ color: 0xa85a1c, roughness: 0.2 }), 16, () => {});
    scene.add(this.sparks.mesh, this.foam.mesh, this.tea.mesh, this.puffs.mesh);
  }

  private add(b: Batch, to: T.Object3D = this.scene): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = true; to.add(m); return m; }

  /** One long flame that lies along x, from the nozzle to its tip: blue where it comes out, white inside, and it frays at the edges. */
  private makeJet(): T.Mesh {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide }), HIGH = 0.3, u = uv().x, v = uv().y.sub(0.5).mul(HIGH), x = u.mul(this.long);
    const big = mx_noise_float(vec3(x.mul(8).sub(time.mul(13)), v.mul(13), time.mul(1.7))), small = mx_noise_float(vec3(x.mul(21).sub(time.mul(25)), v.mul(34), time.mul(3)));
    const bends = mx_noise_float(vec2(x.mul(3.4).sub(time.mul(6)), time.mul(0.8))).mul(0.045).mul(u), half = mix(float(0.011), float(0.052), smoothstep(0, 0.6, u)).mul(u.oneMinus().max(0).pow(0.55)).add(0.001);
    const hot = float(1).sub(v.sub(bends).abs().div(half)).add(big.mul(u.mul(0.9).add(0.15))).add(small.mul(u.mul(0.5).add(0.12))).mul(this.blaze).toVar();
    const warm = mix(mix(vec3(1.5, 0.13, 0.01), vec3(3, 0.85, 0.07), smoothstep(0.05, 0.4, hot)), vec3(3.8, 2.7, 1.25), smoothstep(0.42, 0.95, hot));
    m.colorNode = mix(vec3(0.35, 0.8, 3.1), warm, smoothstep(0.03, 0.17, x)); m.opacityNode = smoothstep(0.02, 0.28, hot).mul(mix(float(0.72), float(0.96), smoothstep(0.03, 0.2, x)));
    const o = new T.Mesh(new T.PlaneGeometry(1, HIGH).translate(0.5, 0, 0), m); o.renderOrder = 7; o.scale.set(0.001, 0.001, 1); this.scene.add(o); return o;
  }
  /** The small flame that never goes out. */
  private makePilot(): T.Mesh {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), y = uv().y, x = uv().x.sub(0.5).mul(2).add(mx_noise_float(vec2(y.mul(2).sub(time.mul(4)), time)).mul(0.5).mul(y)), d = x.abs().div(y.oneMinus().mul(y.add(0.25)).mul(2.2).max(0.01));
    m.colorNode = mix(vec3(0.3, 0.7, 2.6), vec3(3, 1.3, 0.25), smoothstep(0.12, 0.5, y)); m.opacityNode = smoothstep(1, 0.55, d).mul(0.95);
    const o = new T.Mesh(new T.PlaneGeometry(0.035, 0.07).translate(0, 0.03, 0), m); o.renderOrder = 7; this.scene.add(o); return o;
  }
  /** What a little too much flame does to his hair. */
  private makeHair(): T.Mesh {
    const w = 0.3, h = 0.34, m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), q = uv(), p = vec2(q.x.sub(0.5).mul(w), q.y.mul(h)), n = mx_noise_float(vec3(p.x.mul(19), p.y.mul(9).sub(time.mul(5)), time)).add(mx_noise_float(vec3(p.x.mul(44), p.y.mul(20).sub(time.mul(9)), 3)).mul(0.4)), side = q.x.sub(0.5).abs().mul(2);
    const hot = float(1).sub(q.y.mul(1.25)).sub(side.pow(2).mul(0.95)).add(n.mul(q.y.mul(0.9).add(0.25))).mul(this.hairy).toVar(); m.colorNode = mix(mix(vec3(1.4, 0.12, 0.01), vec3(2.8, 0.75, 0.05), smoothstep(0.08, 0.4, hot)), vec3(3.5, 2.3, 0.85), smoothstep(0.5, 0.95, hot)); m.opacityNode = smoothstep(0.04, 0.25, hot).mul(smoothstep(0, 0.12, q.y)).mul(0.95);
    const o = new T.Mesh(new T.PlaneGeometry(w, h).translate(0, h / 2, 0), m); o.renderOrder = 7; o.scale.setScalar(0.001); this.scene.add(o); return o;
  }
  private makeMatch(): void {
    const b = new Batch(); b.add({ hex: 0xd9b67c, rough: 0.8, metal: 0 }, rod([0, -0.085, 0], [0, 0, 0], 0.0032, 6)); b.add({ hex: 0x2a1a14, rough: 1, metal: 0 }, ball(0.006, 0, 0, 0, 1, 1.5, 1, 8)); this.add(b, this.match); const f = new T.Mesh(this.pilot.geometry, this.pilot.material); f.scale.setScalar(1.1); f.renderOrder = 7; this.match.add(f); this.match.scale.setScalar(0.001); this.scene.add(this.match);
  }
  /** What the extinguisher leaves on him: a hat, a beard and two epaulettes of foam. */
  private makeLather(): void {
    const white: Coat = { hex: 0xf4f7f8, rough: 0.75, metal: 0, glow: 0.06 }, { person: p } = this.general, hat = new Batch(), rest = new Batch();
    for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.088 * Math.sqrt(i / 26); hat.add(white, ball(0.03 + 0.022 * chance(i), Math.cos(a) * r, 0.215 + 0.05 * (1 - (r / 0.088) ** 2) + 0.012 * chance(i + 9), Math.sin(a) * r + 0.012, 1, 0.85, 1, 10)); }
    for (let i = 0; i < 15; i++) { const a = -1.25 + (2.5 * i) / 14, low = Math.cos(a); hat.add(white, ball(0.022 + 0.014 * chance(i + 40), 0.088 * Math.sin(a), 0.03 - 0.045 * low + 0.01 * chance(i), -0.032 - 0.083 * low, 1, 1, 1, 10)); }
    for (const s of [-1, 1]) for (let i = 0; i < 10; i++) rest.add(white, ball(0.035 + 0.03 * chance(i + s), s * (0.13 + 0.16 * chance(i + 4)), 0.47 + 0.045 * chance(i + 7), -0.07 + 0.15 * chance(i + 12), 1, 0.8, 1, 10));
    this.lather = [this.add(hat, p.head), this.add(rest, p.head.parent!)]; for (const o of this.lather) o.scale.setScalar(0.001);
  }
  private makeTank(): void {
    const b = new Batch(); b.add(RED, drum([[0, -0.24], [0.06, -0.24], [0.075, -0.225], [0.075, 0.13], [0.06, 0.175], [0.03, 0.195], [0.026, 0.215], [0, 0.215]], 28)); b.add(PAPER, drum([[0.0757, -0.1], [0.0765, -0.1], [0.0765, 0.04], [0.0757, 0.04]], 28)); b.add(DARK, drum([[0.03, 0.2], [0.03, 0.235], [0, 0.235]], 16), block(0, 0.25, -0.03, 0.022, 0.018, 0.13, 0.004), block(0, 0.285, -0.035, 0.022, 0.014, 0.14, 0.004), bend([[0, 0.22, 0], [0.08, 0.24, -0.02], [0.13, 0.1, -0.06], [0.11, 0.1, -0.16], [0.05, 0.19, -0.2]], 0.011, 8, 24), rod([0.05, 0.19, -0.19], [0.02, 0.215, -0.28], 0.017, 12));
    this.add(b, this.tank); this.scene.add(this.tank);
  }

  private buildRoom(): void {
    const b = new Batch(), W = 2.3;
    // Boards on the floor, with a round hole for the lift, and a red carpet under the desk.
    b.add({ hex: 0x6a4328, tile: 'floor', rough: 0.4, metal: 0, scale: 0.7 }, flat([{ x: -W, y: WALL }, { x: W, y: WALL }, { x: W, y: 3 }, { x: -W, y: 3 }], 0.1, 0, 0, [circle(PIVOT.x, 0, HOLE)])); b.add(BRASS, flat(circle(PIVOT.x, 0, HOLE + 0.05), 0.012, 0.008, 0.002, [circle(PIVOT.x, 0, HOLE)])); b.add({ hex: 0x0b0a0a, rough: 1 }, bare(new T.CylinderGeometry(HOLE, HOLE, 3, 40, 1, true).scale(-1, 1, 1)).translate(PIVOT.x, -1.6, 0));
    b.add({ hex: 0x6c1a16, tile: 'cloth', rough: 1, metal: 0, scale: 0.2 }, flat([{ x: 0.0, y: -0.8 }, { x: 1.9, y: -0.8 }, { x: 1.9, y: 1.2 }, { x: 0.0, y: 1.2 }], 0.012, 0.01, 0.003));
    // Panels of dark wood, with ribs of the ship between them, for it still is one.
    b.add(PANEL, block(0, 1.7, WALL - 0.05, 2 * W, 3.6, 0.1, 0)); for (let i = -3; i <= 3; i++) { const x = i * 0.62 - 0.02; for (const [y, h] of [[0.55, 0.72], [1.78, 1.5]]) { b.add({ ...WOOD, hex: 0x4b2a18 }, block(x, y, WALL + 0.008, 0.5, h, 0.03, 0.012)); b.add({ ...WOOD, hex: 0x5f361d }, block(x, y, WALL + 0.02, 0.4, h - 0.1, 0.03, 0.012)); } }
    b.add(WOOD, block(0, 0.08, WALL + 0.03, 2 * W, 0.16, 0.06, 0.01), block(0, 0.97, WALL + 0.035, 2 * W, 0.07, 0.07, 0.012), block(0, 2.63, WALL + 0.04, 2 * W, 0.09, 0.09, 0.015)); b.add(BRASS, block(0, 1.012, WALL + 0.05, 2 * W, 0.012, 0.05, 0.003)); b.add({ hex: 0x3b4347, rough: 0.45, metal: 0.5, worn: 0.3 }, ...[-1.5, 1.5].map((x) => block(x, 1.6, WALL + 0.1, 0.16, 3.2, 0.2, 0.02)), block(0, 2.8, WALL + 0.1, 2 * W, 0.18, 0.2, 0.02)); b.add({ hex: 0xffdca2, glow: 3.2 }, ...[-0.75, 0.75].map((x) => block(x, 2.695, WALL + 0.13, 0.5, 0.025, 0.05, 0.006)));
    // What he brought home from the first war: a head.
    const red: Coat = { hex: 0xff2a14, glow: 1.3 }, bot: Coat = { hex: 0x5a5350, rough: 0.5, metal: 0.55, worn: 0.8 }, X = -0.02, Y = 2.3, Z = WALL + 0.04; b.add({ ...WOOD, hex: 0x6e3f20 }, plate([{ x: -0.2, y: 0.2 }, { x: 0.2, y: 0.2 }, { x: 0.2, y: -0.06 }, { x: 0, y: -0.28 }, { x: -0.2, y: -0.06 }], 0.05, 0, 0.012).translate(X, Y, Z)); b.add(BRASS, block(X, Y - 0.17, Z + 0.035, 0.17, 0.055, 0.01, 0.003));
    b.add(bot, block(X, Y + 0.03, Z + 0.12, 0.17, 0.2, 0.18, 0.03), block(X, Y - 0.07, Z + 0.14, 0.13, 0.07, 0.16, 0.02), block(X, Y + 0.11, Z + 0.15, 0.2, 0.05, 0.2, 0.012), ...[-1, 1].map((s) => rod([X + s * 0.085, Y + 0.02, Z + 0.1], [X + s * 0.125, Y + 0.02, Z + 0.1], 0.035, 14))); b.add({ hex: 0x141212, rough: 0.6 }, block(X, Y + 0.055, Z + 0.212, 0.14, 0.045, 0.01, 0.004), ...[-1, 0, 1].map((k) => block(X + k * 0.035, Y - 0.07, Z + 0.222, 0.02, 0.045, 0.008, 0.002))); b.add(red, ...[-1, 1].map((s) => ball(0.016, X + s * 0.035, Y + 0.055, Z + 0.218, 1, 1, 0.5, 12)));
    // A round window. There is a war out there.
    const P = { x: 1.02, y: 2.02 }; b.add(BRASS, drum([[0.27, 0], [0.33, 0.005], [0.34, 0.03], [0.32, 0.06], [0.28, 0.062], [0.262, 0.03]], 48).rotateX(Math.PI / 2).translate(P.x, P.y, WALL + 0.03), ...Array.from({ length: 10 }, (_, i) => ball(0.014, P.x + 0.302 * Math.cos(i * 0.628), P.y + 0.302 * Math.sin(i * 0.628), WALL + 0.092, 1, 1, 0.6, 8)));
    // The desk: he stands behind it, and its short end, with the cup and the ashtray, is between him and the sentry.
    const top = [{ x: -0.07, y: -0.17 }, { x: 0.24, y: -0.17 }, { x: 0.24, y: 0.36 }, { x: 1.36, y: 0.36 }, { x: 1.36, y: 0.84 }, { x: -0.07, y: 0.84 }]; b.add(WOOD, flat(top, 0.045, DESK, 0.008)); b.add({ hex: 0x1f4a33, tile: 'cloth', rough: 0.95, metal: 0, scale: 0.15 }, flat([{ x: 0.2, y: 0.43 }, { x: 1.28, y: 0.43 }, { x: 1.28, y: 0.76 }, { x: 0.2, y: 0.76 }], 0.004, DESK + 0.002, 0));
    b.add({ ...WOOD, hex: 0x4a2815 }, block(0.645, 0.37, 0.6, 1.36, 0.73, 0.4, 0.01), block(0.085, 0.37, 0.12, 0.25, 0.73, 0.5, 0.01)); for (const [x, w] of [[0.14, 0.28], [0.5, 0.38], [1.01, 0.56]]) { b.add({ ...WOOD, hex: 0x66391d }, block(x, 0.38, 0.802, w, 0.58, 0.02, 0.01)); b.add(BRASS, ...[-1, 1].flatMap((s) => [block(x + s * (w / 2 - 0.03), 0.38, 0.814, 0.006, 0.52, 0.006, 0.001), block(x, 0.38 + s * 0.26, 0.814, w - 0.054, 0.006, 0.006, 0.001)])); } b.add(WOOD, block(0.645, 0.04, 0.61, 1.42, 0.08, 0.44, 0.012));
    // On it: a cup of Liber-tea, the ashtray nobody uses, orders, a box of cigars, a lamp and his name.
    b.add({ hex: 0xf2eee2, rough: 0.25, metal: 0 }, drum([[0, DESK + 0.004], [0.028, DESK + 0.004], [0.036, DESK + 0.016], [0.042, CUP.y], [0.039, CUP.y], [0.033, DESK + 0.02]], 28).translate(CUP.x, 0, 0), bare(new T.TorusGeometry(0.021, 0.0055, 8, 20).scale(0.8, 1, 1)).translate(CUP.x + 0.05, DESK + 0.045, 0), drum([[0, DESK], [0.055, DESK + 0.001], [0.068, DESK + 0.009], [0.066, DESK + 0.011], [0.03, DESK + 0.005]], 28).translate(CUP.x, 0, 0)); b.add({ hex: 0x2c5fa8, rough: 0.3, metal: 0 }, drum([[0.0405, CUP.y - 0.02], [0.0412, CUP.y - 0.02], [0.0416, CUP.y - 0.012], [0.041, CUP.y - 0.012]], 28).translate(CUP.x, 0, 0)); b.add({ hex: 0x7a3a10, rough: 0.12, metal: 0 }, drum([[0, CUP.y - 0.012], [0.039, CUP.y - 0.012]], 24).translate(CUP.x, 0, 0));
    b.add({ hex: 0x9db4bc, rough: 0.12, metal: 0.3 }, drum([[0, DESK + 0.006], [0.04, DESK + 0.006], [0.045, DESK + 0.03], [0.055, DESK + 0.032], [0.06, DESK + 0.002], [0, DESK]], 8).translate(-0.005, 0, 0.17)); b.add(PAPER, ...[0, 1, 2].map((i) => block(0, DESK + 0.006 + i * 0.003, 0, 0.21, 0.002, 0.29, 0).rotateY(0.2 - i * 0.17).translate(0.55, 0, 0.6)));
    b.add({ ...WOOD, hex: 0x7c3c1a }, block(0.28, DESK + 0.035, 0.6, 0.24, 0.07, 0.17, 0.006)); b.add(BRASS, block(0.28, DESK + 0.05, 0.687, 0.03, 0.02, 0.006, 0.002), block(0.28, DESK + 0.071, 0.6, 0.244, 0.003, 0.174, 0.001)); b.add(BRASS, drum([[0, DESK], [0.07, DESK], [0.07, DESK + 0.012], [0.02, DESK + 0.025], [0.011, DESK + 0.05], [0.011, DESK + 0.27], [0, DESK + 0.28]], 24).translate(0.96, 0, 0.5)); b.add({ hex: 0x1d6a48, rough: 0.2, metal: 0, glow: 0.5 }, bare(new T.CylinderGeometry(0.062, 0.062, 0.24, 24, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2)).translate(0.96, DESK + 0.25, 0.5)); b.add({ hex: 0xffe2b0, glow: 2.6 }, block(0.96, DESK + 0.246, 0.5, 0.2, 0.012, 0.07, 0.004));
    b.add(BRASS, block(0.5, 0.52, 0.826, 0.36, 0.075, 0.008, 0.003)); this.add(b);

    const sky = new T.MeshBasicNodeMaterial(), q = uv().sub(0.5).mul(2), limb = q.sub(vec2(-0.45, -1.15)).length(), cloud = mx_noise_float(q.mul(vec2(2.6, 6))).mul(0.5).add(0.5), stars = smoothstep(0.62, 0.7, mx_noise_float(q.mul(24))); const land = mix(vec3(0.02, 0.07, 0.16), vec3(0.34, 0.44, 0.5), cloud).mul(smoothstep(-0.6, 1, q.y.add(q.x.mul(0.5)).add(0.9)));
    sky.colorNode = mix(land, mix(vec3(0.25, 0.55, 1), vec3(0.006, 0.01, 0.022).add(stars.mul(0.7)), smoothstep(1.1, 1.24, limb)), smoothstep(1.08, 1.12, limb)); const pane = new T.Mesh(new T.CircleGeometry(0.28, 40), sky); pane.position.set(P.x, P.y, WALL + 0.045); this.scene.add(pane);
    const map: T.CanvasTexture = new T.CanvasTexture(paintBanner(() => { map.needsUpdate = true; })); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4; const cloth = new T.Mesh(new T.PlaneGeometry(0.4, 1.28), new T.MeshStandardMaterial({ map, roughness: 0.95 })); cloth.position.set(-1.02, 1.9, WALL + 0.06); cloth.receiveShadow = true; this.scene.add(cloth);
  }
  private letter(): void {
    this.lettered = true; const say = (text: string, w: number, h: number, x: number, y: number, z: number) => { const m = stencil(text, w, h, '#1c1408', 800); m.position.set(x, y, z); this.scene.add(m); };
    say('GEN. BRASCH', 0.32, 0.062, 0.5, 0.52, 0.831); say('STEVE', 0.15, 0.05, -0.02, 2.13, WALL + 0.082);
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, mid = (FIT.high + FIT.low) / 2;
    for (const [c, W, H, up, down] of [[this.camera, w, h, top, bottom], [this.monitorCamera, 82, 56, 0, 0]] as const) {
      const tall = H - up - down, scale = Math.min(W / 2 / FIT.half, tall / (FIT.high - FIT.low)), at = mid + (up + tall / 2 - H / 2) / scale;
      c.aspect = W / H; c.fov = (Math.atan(H / 2 / scale / Math.hypot(FROM, EYE - at)) * 360) / Math.PI; c.position.set(FIT.mid, EYE, FROM); c.lookAt(FIT.mid, at, 0); c.updateProjectionMatrix(); c.updateMatrixWorld();
      if (c === this.camera) this.base.copy(c.position);
    }
  }
  toPage(x: number, y: number, z = 0): Point { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** What a spot on the page is in the plane where everything happens. */
  toPlane(px: number, py: number): Point { const from = this.camera.position, v = new T.Vector3((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 0.5).unproject(this.camera).sub(from), k = -from.z / v.z; return { x: from.x + v.x * k, y: from.y + v.y * k }; }

  /** True once in a round, when `when` is so for the first time. */
  private once(name: string, when: boolean): boolean { if (!when || this.seen.has(name)) return false; this.seen.add(name); return true; }

  update(run: CigarRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time;
    if (run !== this.run) {
      this.run = run; this.last = t; this.smoked = this.jolt = this.held = this.singed = 0; this.ember = 0; this.seen.clear(); this.puffs.clear(); this.sparks.clear(); this.foam.clear(); this.tea.clear(); this.general.person.soot(false);
    }
    const step = Math.min(0.1, Math.max(0, t - this.last)); this.last = t;
    this.poseSentry(run, t, step, still); this.poseGeneral(run, t, step, still); this.poseAide(run, t, step, still);
    this.jolt *= Math.exp(-step * 7); this.puffs.update(step); this.sparks.update(step, 2.5); this.foam.update(step, 3, 0.02); this.tea.update(step, 9, DESK);
    const shake = still ? 0 : this.jolt * 0.02; this.camera.position.set(this.base.x + shake * Math.sin(t * 91), this.base.y + shake * Math.sin(t * 77), this.base.z); this.camera.updateMatrixWorld();
  }

  private poseSentry(run: CigarRun, t: number, step: number, still: boolean): void {
    const { kit, yoke: y, gun, jet } = this, gone = Math.max(0, run.leaving), called = run.called, c = run.late ? -9 : called;
    kit.position.y = -2.1 * (1 - smooth(0.3, OPENS - 0.9, t)) - 5 * gone * gone; kit.visible = gone < 0.85;
    // It looks around once when it gets here. After the foam it looks at you, and then it knows what to do.
    const looks = smooth(OPENS - 1.3, OPENS - 0.9, t) * (1 - smooth(OPENS - 0.6, OPENS - 0.15, t)) * 0.9 + smooth(FOAMED - 0.1, FOAMED + 0.2, c) * (1 - smooth(TURNS - 0.1, TURNS + 0.35, c)) * 1.1 + smooth(LEARNED + 0.5, LEARNED + 0.9, c) * 1.1;
    y.rotation.y = -Math.PI / 2 + looks; const shy = Math.max(0, 1 - (t - run.singedAt) / 0.9), buzz = run.burning && !still ? 0.006 * Math.sin(t * 83) : 0; gun.rotation.x = run.angle + buzz - (shy > 0 && run.singes ? 0.25 * Math.sin(shy * Math.PI) : 0);
    kit.updateMatrixWorld(true);
    const from = gun.localToWorld(new T.Vector3(...MUZZLE)), small = gun.localToWorld(new T.Vector3(...PILOT)), tip = run.tip, dx = tip.x - from.x, dy = tip.y - from.y, long = Math.hypot(dx, dy);
    this.pilot.position.copy(small).setZ(small.z + 0.02); this.pilot.scale.setScalar(kit.visible ? 1 : 0.001);
    const on = run.reach > 0.02; this.long.value = Math.max(0.05, long * 1.06); this.blaze.value = on ? Math.min(1, run.reach * 7) : 0; jet.position.set(from.x, from.y, 0.03); jet.rotation.z = Math.atan2(dy, dx); jet.scale.set(on ? long * 1.06 : 0.001, on ? 1 : 0.001, 1);
    this.glow.position.set(tip.x - 0.06 * Math.cos(run.angle), tip.y, 0.22); this.glow.intensity = on ? (still ? 1.5 : 1.35 + 0.3 * Math.sin(t * 37) + 0.2 * Math.sin(t * 61)) * Math.min(1, run.reach * 5) : 0;
    if (step && on && Math.random() < step * 16) { const k = 0.5 + 0.5 * Math.random(); this.sparks.add({ x: from.x + dx * k, y: from.y + dy * k, z: 0.04, vx: dx * 1.5, vy: 0.5 + Math.random(), vz: 0.2 * (Math.random() - 0.3), life: 0.45, size: 0.8 }); }
    if (run.singes > this.singed) { this.singed = run.singes; this.jolt = 1; for (let i = 0; i < 7; i++) this.puffs.add(from.x, from.y, 0.03, 0.3 + 0.5 * chance(i), 0.2 * chance(i + 2), 0.1 + 0.1 * chance(i + 4), 0.7, [0.16, 0.15, 0.14, 0.5]); }
    if (this.once('gone', gone > 0)) { this.jolt = 1; for (let i = 0; i < 16; i++) this.puffs.add(PIVOT.x + (chance(i) - 0.5) * 0.9, 0.08, 0.1 + 0.4 * chance(i + 3), (chance(i + 2) - 0.5) * 1, 0.3 + 0.8 * chance(i + 5), 0.35 + 0.4 * chance(i), 1 + 0.6 * chance(i + 7), [0.4, 0.37, 0.33, 0.4]); }
  }

  private poseGeneral(run: CigarRun, t: number, step: number, still: boolean): void {
    const { general: g } = this, { person: p, face, body, cigar } = g, s = still ? 1 : t, e = run.end, pause = run.pause, done = run.called, over = run.doneAt < Infinity, won = over && !run.late, after = Math.min(pause, won ? done : Infinity);
    const way = new T.Vector3(Math.cos(e.dip), Math.sin(e.dip), 0), end = new T.Vector3(e.x, e.y, 0), tells = run.open || t < OPENS || run.telling, story = run.round === 1, hurt = t - run.singedAt, foamed = won ? smooth(FOAM, FOAMED, done) : 0;
    cigar.position.copy(end).addScaledVector(way, LONG); cigar.quaternion.setFromUnitVectors(AHEAD, way.clone().negate());

    // The body goes along with the cigar for as long as that is between his teeth.
    const draws = run.pull, boom = run.round === 2 ? smooth(OUT - 0.35, OUT, pause) * (1 - smooth(OUT + 0.3, OUT + 0.8, pause)) : 0;
    p.stand(); body.rotation.set(0, FACES, 0); body.position.copy(HOME); p.bow(-0.05 * draws + 0.06 * boom, 0.02 * Math.sin(s * 1.7)); p.head.rotation.set(0.02 - 0.06 * draws + 0.05 * boom + 0.02 * Math.sin(s * 4.1) * +tells, story && tells ? 0.1 * Math.sin(s * 1.1) : 0, 0.02 * Math.sin(s * 2.3));
    body.updateMatrixWorld(true); const m = p.head.localToWorld(TEETH.clone()), h = run.head; body.position.x += h.x + MOUTH.x - m.x; body.position.y += h.y + MOUTH.y - m.y; body.position.z -= m.z; body.updateMatrixWorld(true);

    // The left hand is on his hip until he has something to tell, and in the air when it goes boom. The right one hangs down, or holds the cigar.
    const left = new T.Vector3(0.47, 1.1 + 0.008 * Math.sin(s * 1.7), 0.2).lerp(new T.Vector3(0.82, 1.74, 0.3), boom); if (story && run.telling) left.lerp(new T.Vector3(0.72, 1.3 + 0.1 * Math.sin(s * 3.1), 0.36), smooth(-0.1, 0.7, Math.sin(s * 1.25))); p.touch(0, left, 0.8);
    const rest = body.localToWorld(new T.Vector3(0.36, 0.9, -0.1)), fingers = new T.Vector3(run.hand.x, run.hand.y, 0), lights = run.late ? smooth(MATCH - 0.7, MATCH - 0.15, done) * (1 - smooth(MATCH + 0.9, MATCH + 1.4, done)) : 0;
    const wants = run.inHand || (run.round === 1 && pause > ENJOYS - 0.3) || (run.round === 2 && pause < READY - 0.05) ? 1 : 0; this.held += (wants - this.held) * (step ? 1 - Math.exp(-step * 11) : 1);
    if (this.held > 0.9) p.clasp(1, fingers, way, 0.9); else {
      const pinch = new T.Vector3(-0.04, -0.075, 0), flame = end.clone().add(new T.Vector3(-0.004, -0.03, 0.015)), at = rest.lerp(lights ? flame.add(pinch) : fingers, Math.max(lights, this.held)); p.touch(1, at, 0.9);
      this.match.position.copy(at).sub(pinch); this.match.rotation.z = -0.5;
    }
    this.match.scale.setScalar(lights > 0.05 ? 1 : 0.001);

    // His face: he talks, he enjoys it, and not much else gets through to him.
    const enjoys = after < ENJOYS + 0.2 ? smooth(0, 0.2, after) * (1 - smooth(ENJOYS - 0.1, ENJOYS + 0.2, after)) : won ? smooth(LEARNED + 0.2, LEARNED + 0.5, done) * (1 - smooth(LEARNED + 1.3, LEARNED + 1.6, done)) : 0, mouth = tells && !run.gasp && hurt > 0.5 ? (run.telling ? 0.16 + 0.36 * Math.abs(Math.sin(s * 8.3) * Math.sin(s * 2.9 + 1)) : run.round === 0 && t > OPENS && t < OPENS + 2.9 ? 0.06 + 0.16 * Math.abs(Math.sin(s * 9)) : 0.02) : 0.02;
    face.set(Math.max(mouth, 0.95 * boom, hurt < 0.5 && run.singes ? 0.25 : 0), hurt < 0.5 && run.singes ? 0.6 : -0.5 + 0.3 * run.gasp - 0.3 * enjoys + 0.5 * boom, Math.max(0.85 * enjoys, 0.45 * draws, foamed * (1 - smooth(FOAMED, FOAMED + 0.5, done)))); face.look(foamed && done < TURNS + 1 ? 0.5 : -0.1, draws ? -0.35 : story ? 0.05 : -0.05);

    // How it glows. What is dark is as black as coal.
    const burns = won ? (done < FOAM + 0.2 ? 1 : done > LEARNED ? 1 : 0) : run.late ? (done > MATCH + 0.2 ? 1 : 0) : pause < OUT ? 1 : run.heat * 0.85; this.ember += (burns - this.ember) * (step ? 1 - Math.exp(-step * 14) : 1); const hot = this.ember * (1 + 0.6 * enjoys + 0.5 * draws); g.ember.value = -0.226 + 0.226 * Math.min(1, hot * 2) + 0.7 * hot;
    this.tip.position.set(e.x - 0.02, e.y, 0.06); this.tip.intensity = 0.3 * hot;
    this.smoked += step * (burns === 1 ? 1 : run.heat > 0.1 ? 0.5 : 0); while (this.smoked > 0.09) { this.smoked -= 0.09; const r = Math.random(); this.puffs.add(e.x, e.y + 0.012, 0.02, (r - 0.5) * 0.12, 0.25 + 0.14 * r, 0.06 + 0.07 * r, 1.2 + 0.5 * r, [0.62, 0.62, 0.64, 0.26]); }
    const lips = body.localToWorld(new T.Vector3()).copy(p.head.localToWorld(TEETH.clone())); if (step && enjoys > 0.6 && Math.random() < step * 30) { const r = Math.random(); this.puffs.add(lips.x - 0.03, lips.y, 0.05, -0.5 - 0.4 * r, 0.16 * r, 0.1 + 0.08 * r, 1.1, [0.74, 0.74, 0.76, 0.3]); }
    const puff = (n: number, ink: [number, number, number, number], up = 0.3) => { for (let i = 0; i < n; i++) this.puffs.add(e.x, e.y, 0.03, (chance(i) - 0.5) * 0.7, up * (0.4 + chance(i + 3)), 0.07 + 0.09 * chance(i + 5), 0.8 + 0.4 * chance(i + 8), ink); };
    if (this.once(`lit${run.round}${over}`, after < 0.3)) { puff(6, [0.8, 0.78, 0.74, 0.35]); for (let i = 0; i < 10; i++) this.sparks.add({ x: e.x, y: e.y, z: 0.03, vx: (chance(i) - 0.6) * 1.2, vy: 0.3 + chance(i + 2), vz: 0.2, life: 0.5, size: 1 }); }
    if (this.once('boom', run.round === 2 && pause > OUT && pause < 9)) { puff(9, [0.55, 0.54, 0.53, 0.45], 0.5); for (let i = 0; i < 16; i++) this.sparks.add({ x: e.x, y: e.y, z: 0.03, vx: (chance(i) - 0.5) * 2, vy: 0.4 + 1.3 * chance(i + 2), vz: 0.3, life: 0.6, size: 1.2 }); }
    if (this.once('tea', run.round === 1 && pause > OUT && pause < 9)) { puff(12, [0.9, 0.9, 0.9, 0.4], 0.9); for (let i = 0; i < 12; i++) this.tea.add({ x: CUP.x, y: CUP.y, z: 0.02, vx: (chance(i) - 0.5) * 0.7, vy: 0.6 + 0.7 * chance(i + 2), vz: 0.3 * chance(i + 4), life: 0.5, size: 0.7 + 0.5 * chance(i) }); }

    // Too much of it. The second time all of him is black.
    const fire = run.singes ? smooth(0, 0.1, hurt) * (1 - smooth(0.9, 1.5, hurt)) : 0, crown = p.head.localToWorld(new T.Vector3(0, 0.185, 0)); this.hairy.value = fire; this.hair.position.set(crown.x, crown.y, crown.z + 0.1); this.hair.scale.setScalar(fire > 0.01 ? 0.5 + 0.5 * fire : 0.001);
    if (this.once('soot', run.singes > 1)) p.soot(true);
    if (step && run.singes && hurt > 0.9 && hurt < 4 && Math.random() < step * 9) this.puffs.add(crown.x, crown.y, crown.z + 0.1, 0, 0.3, 0.1, 1.1, [0.2, 0.2, 0.2, 0.4]);

    // And then somebody puts him out.
    for (const o of this.lather) o.scale.setScalar(Math.max(0.001, foamed));
  }

  private poseAide(run: CigarRun, t: number, step: number, still: boolean): void {
    const { body, person: p, face } = this.aide, s = still ? 1 : t, done = run.late ? -9 : run.called, c = done, sprays = smooth(FOAM - 0.25, FOAM, c) * (1 - smooth(FOAMED, FOAMED + 0.3, c)), hurt = t - run.singedAt, scare = run.singes ? Math.exp(-hurt * 1.2) : 0, worry = Math.max(run.touching ? 0.45 : 0.25, run.gasp, scare);
    p.stand(); p.bow(-0.08 * sprays - 0.04 * worry - 0.07 * smooth(0, 0.3, run.sorry) * (1 - smooth(2.8, 3.3, run.sorry)), 0); p.head.rotation.set(0.02, still ? 0 : 0.06 * Math.sin(s * 1.9), 0); body.updateMatrixWorld(true);
    const up = 1.06 + 0.1 * Math.max(sprays, 0.7 * scare) + (still ? 0 : 0.006 * Math.sin(s * 23) * worry), at = body.localToWorld(new T.Vector3(0.03, up, -0.34)); this.tank.position.copy(at); this.tank.rotation.set(0, AIDE.yaw, 0); this.tank.rotation.order = 'YXZ'; this.tank.rotation.x = 0.12 - 0.3 * sprays; this.tank.updateMatrixWorld(true);
    const at2 = (x: number, y: number, z: number) => this.tank.localToWorld(new T.Vector3(x, y, z)), ahead = new T.Vector3(0, 0, -1).transformDirection(this.tank.matrixWorld), up2 = new T.Vector3(0, 1, 0).transformDirection(this.tank.matrixWorld);
    p.clasp(1, at2(0, 0.265, -0.03), ahead, 0.8); p.touch(0, at2(-0.07, -0.1, -0.02), 0.9); void up2;
    const says = run.sorry > 0.15 && run.sorry < 3.3 ? 0.1 + 0.3 * Math.abs(Math.sin(s * 8.7) * Math.sin(s * 3.1 + 1)) : 0;
    face.set(Math.max(says, 0.08 + 0.5 * Math.max(scare, 0.5 * sprays)), sprays > 0.1 ? -0.3 : worry * 1.4 - 0.1, 0); face.look(0.15, -0.03);
    if (step && sprays > 0.5) { const from = at2(0.02, 0.215, -0.29), h = this.general.person.head.getWorldPosition(new T.Vector3()); for (let i = 0; i < 3; i++) { const r = () => Math.random() - 0.5, T0 = 0.34; this.foam.add({ x: from.x, y: from.y, z: from.z, vx: (h.x - from.x) / T0 + r() * 0.5, vy: (h.y + 0.08 - from.y) / T0 + 0.5 + r() * 0.6, vz: (h.z - from.z) / T0 + r() * 0.4, life: T0 + 0.05 * r(), size: 0.5 + Math.random() * 0.8 }); } if (Math.random() < 0.5) this.puffs.add(h.x + (Math.random() - 0.5) * 0.3, h.y + Math.random() * 0.2, 0.1, 0, 0.2, 0.2, 0.7, [0.9, 0.93, 0.95, 0.3]); }
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    this.kit.position.y = 0; this.kit.visible = true; this.long.value = 0.5; this.blaze.value = this.hairy.value = 1; this.jet.scale.set(0.5, 1, 1); this.hair.scale.setScalar(1); this.match.scale.setScalar(1); this.pilot.scale.setScalar(1); for (const o of this.lather) o.scale.setScalar(1);
    this.puffs.add(0, 1, 0, 0, 0, 1, 1, [0.5, 0.5, 0.5, 0.5]); this.puffs.update(0.01); sootReady(this.scene, this.general.person); this.run = null;
  }
}
