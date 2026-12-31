import * as T from 'three/webgpu';
import { float, mix, smoothstep, texture, uniform, uv, vec3 } from 'three/tsl';
import type { Point } from '../game/parts';
import { BOARDS, GLASS, OPENS, PAPER, STATIONS, SWINGS, type RifleKind, type Shot, type Station, type ZeroRun } from '../game/zero';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { board } from './depot';
import { drum, rod } from './emplacement';
import { ball, bare, bend, chance, Puffs } from './fillings';
import { block, kit, plate, stencil } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { Bits } from './range';
import { built, EYE } from './rifles';
import { Targets } from './targets';

// The only straight line of 200 meters on the ship: the service tunnel under the main deck. One unit is one meter, the floor is at zero,
// the targets stand toward -z, and the scope looks down the tunnel from the middle of the world. The rifle itself lies behind that, for the look from outside.

const HALF = 2.7, HIGH = 3.9, FROM = 6, TO = -222, RIB = 4;
/** How high the middle of each bull is, and who carries it: how big, and how high its chest is. */
const BULLS = [{ y: 1.38, figure: 'trooper', size: 0.92, chest: 1.5 }, { y: 1.86, figure: 'devastator', size: 1.2, chest: 1.55 }, { y: 2.08, figure: 'hulk', size: 1.42, chest: 1.46 }] as const;
const EYES = 1.42;
const RIG = 4; // how far in front of the camera the scope is
const BENCH = { x: 0, top: 0.94, butt: 3.05 };
const HAIR = [0x5a3a20, 0x17120f, 0x7a3b1d, 0x2c2622];
const BLACK: Coat = { hex: 0x1d2123, rough: 0.42, metal: 0.5, worn: 0.5 }, RUBBER: Coat = { hex: 0x101213, rough: 0.85, metal: 0.05 }, STEEL: Coat = { hex: 0xaab2b4, rough: 0.26, metal: 0.9 }, YELLOW: Coat = { hex: 0xe0b21c, rough: 0.5, metal: 0.1 }, OLIVE: Coat = { hex: 0x4a4d33, rough: 0.55, metal: 0.3, worn: 0.6 }, BRASS: Coat = { hex: 0xc9963a, rough: 0.28, metal: 0.8 };
/** What the lamps are like along the way: from here on, how bright, and in what color. */
const LAMPS: [number, number, number, number][] = [[FROM, 1, 0.82, 0.58], [-72, 1.05, 0.62, 0.28], [-128, 0.42, 0.72, 1.15]];
const lampAt = (z: number) => LAMPS.filter(([from]) => z <= from).at(-1) ?? LAMPS[0];

const last = <X,>(l: readonly X[], is: (x: X) => boolean): X | undefined => { for (let i = l.length - 1; i >= 0; i--) if (is(l[i])) return l[i]; return undefined; };

interface One { body: T.Group; person: Person; face: Face }
interface Stand { group: T.Group; falls: T.Group; boards: T.Mesh; bull: T.Mesh; crew: One; props: Map<string, T.Object3D>; base: Map<string, T.Vector3> }

/** The two wheels under the glass, in the glass's own measure: 1 is its radius. */
const WHEELS = { x: 0.74, y: 0, r: 0.3 };

export class LongRange {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(30, 1, 0.5, 260);
  readonly monitorCamera = new T.PerspectiveCamera(34, 0.82 / 0.56, 0.5, 260);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 110 };
  private size = { w: 1, h: 1 };
  /** On the page: the middle of the glass, its radius, and the middle of the wheels. */
  private eye = { x: 0, y: 0, r: 1, wheels: 0 };
  private coat = coating(false); private relief = uniform(0.011); private close = coating(false, false, this.relief as unknown as T.Node<'float'>); // the scope is drawn small and near, and its scratches have to shrink along
  private stands: Stand[] = [];
  private rig = new T.Group(); private cross = new T.Group(); private tall = new T.Group(); private wide = new T.Group(); private crank = new T.Group(); private button: T.Mesh; private deck = new T.Group();
  private rifles: Record<RifleKind, T.Group>; private tester: One; private claw = new T.Group();
  private holes: T.InstancedMesh; private rims: T.InstancedMesh; private ember: T.Mesh; private tracer: T.Mesh;
  private sparks: Bits; private shards: Bits; private puffs = new Puffs(70);
  private key: T.DirectionalLight; private lamp = new T.PointLight(0xffd9a0, 0, 5, 1.5); private flash = new T.PointLight(0xffb060, 0, 9, 1.4); private near = new T.PointLight(0xffe0b8, 0, 9, 1.3); private rim = new T.PointLight(0x6fb8ff, 0, 9, 1.3);
  private lit = uniform(1); private pressed = uniform(0); private remind = uniform(0); private iris = uniform(1); private veil = uniform(0); private hot = uniform(0);
  private run: ZeroRun | null = null; private last = 0; private seen = 0; private landed = -1; private kick = 0; private steam = 0; private lettered = false;

  constructor() {
    const { scene, camera } = this;
    scene.background = new T.Color(0x05070a); scene.fog = new T.Fog(0x0b1016, 90, 420);
    scene.environment = reflections(); scene.environmentIntensity = 0.5;
    scene.add(new T.HemisphereLight(0xb8c8dc, 0x3a3022, 0.62), camera, this.lamp, this.flash);
    const key = this.key = new T.DirectionalLight(0xffe2ba, 3.1); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 1, far: 16 }); scene.add(key, key.target);
    camera.add(this.rig, this.near, this.rim);
    this.buildTunnel(); this.rifles = { antimateriel: this.buildRifle('antimateriel'), apex: this.buildRifle('apex') }; this.buildBench(); this.button = this.buildRig();

    const targets = new Targets(kit());
    STATIONS.forEach((s, i) => this.stands.push(this.buildStand(s, i, targets)));
    this.tester = this.somebody(1, 0x7a3b1d); this.tester.body.position.set(0.82, 0, 2.2); this.tester.body.rotation.y = Math.PI / 2 - 0.45;

    const many = (g: T.BufferGeometry, m: T.Material, n: number) => { const o = new T.InstancedMesh(g, m, n); o.frustumCulled = false; o.count = 0; scene.add(o); return o; };
    const torn = (r: number, n: number, off: number) => new T.ShapeGeometry(new T.Shape(Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, k = r * (0.82 + 0.36 * chance(i * 3.7 + off)); return new T.Vector2(Math.cos(a) * k, Math.sin(a) * k); })));
    this.rims = many(torn(0.062, 15, 2), new T.MeshStandardMaterial({ color: 0xaab0ae, roughness: 0.35, metalness: 0.8 }), 48); this.holes = many(torn(0.042, 13, 9).translate(0, 0, 0.004), new T.MeshBasicMaterial({ color: 0x020202 }), 48);
    const glow = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), r = uv().sub(0.5).length().mul(2); // the newest hole glows, so it is never hard to find
    glow.colorNode = mix(vec3(3.4, 0.7, 0.08), vec3(5, 2.6, 0.6), this.hot); glow.opacityNode = smoothstep(0.42, 0.56, r).mul(smoothstep(1, 0.62, r)).mul(this.hot.mul(0.4).add(0.6));
    this.ember = new T.Mesh(new T.PlaneGeometry(1, 1), glow); this.ember.renderOrder = 3; this.ember.visible = false; scene.add(this.ember);
    this.tracer = new T.Mesh(new T.SphereGeometry(1, 10, 8), new T.MeshBasicMaterial({ color: new T.Color(6, 3.4, 1) })); this.tracer.visible = false; scene.add(this.tracer);
    this.sparks = new Bits(new T.SphereGeometry(0.012, 6, 4), new T.MeshBasicMaterial({ color: new T.Color(4, 2.4, 0.6) }), 60, (o, b) => o.scale.multiplyScalar(Math.max(0, 1 - b.age / b.life)));
    this.shards = new Bits(plate([{ x: -0.03, y: -0.02 }, { x: 0.035, y: -0.01 }, { x: 0, y: 0.035 }], 0.008, 0, 0), new T.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.4 }), 26, (o, b) => o.rotation.set(b.age * b.spin, b.age * b.spin * 1.3, b.spin));
    scene.add(this.sparks.mesh, this.shards.mesh, this.puffs.mesh);

    // What goes dark while the eye goes to the scope, and comes away from it.
    const dark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }); dark.colorNode = vec3(0.002, 0.002, 0.003); dark.opacityNode = this.veil;
    const veil = new T.Mesh(new T.PlaneGeometry(40, 40), dark); veil.position.z = -2; veil.renderOrder = 60; veil.frustumCulled = false; camera.add(veil);
  }

  private add(b: Batch, to: T.Object3D = this.scene, shade = true): T.Mesh { const m = new T.Mesh(b.build(), shade ? this.coat : this.close); m.castShadow = m.receiveShadow = shade; to.add(m); return m; }
  private somebody(who: number, hair: number): One {
    const person = new Person(who, true), face = new Face(hair, who % 2 === 0, who, 1.6), body = new T.Group();
    person.head.add(face.group);
    // Ear defenders, on everybody who works here.
    const b = new Batch(); b.add({ hex: 0xd8421c, rough: 0.4, metal: 0.05 }, ...[-1, 1].map((s) => ball(0.052, s * 0.098, 0.085, 0.005, 0.55, 1, 0.9, 14))); b.add(RUBBER, bend([[-0.1, 0.1, 0.01], [-0.085, 0.2, 0.01], [0, 0.262, 0.01], [0.085, 0.2, 0.01], [0.1, 0.1, 0.01]], 0.013, 7, 24)); this.add(b, person.head);
    body.add(person.body); this.scene.add(body);
    return { body, person, face };
  }

  /** Two hundred meters of the same, in one mesh, with the light of its lamps in its corners. */
  private buildTunnel(): void {
    const b = new Batch(), long = FROM - TO, floor = new Batch();
    const strips = (x: number, y: number, w: number, h: number, coat: Coat) => { for (let z = FROM; z > TO; z -= RIB) b.add(coat, block(x, y, z - RIB / 2, w, h, RIB, 0.001)); };
    strips(-HALF - 0.1, HIGH / 2, 0.2, HIGH, { hex: 0x59636b, tile: 'wall', rough: 0.6, metal: 0.3, scale: 1.4 }); strips(HALF + 0.1, HIGH / 2, 0.2, HIGH, { hex: 0x59636b, tile: 'wall', rough: 0.6, metal: 0.3, scale: 1.4 }); strips(0, HIGH + 0.1, HALF * 2, 0.2, { hex: 0x3d464c, tile: 'ribs', rough: 0.7, metal: 0.3 });
    for (let z = FROM; z > TO; z -= RIB) floor.add({ hex: 0x4e565a, tile: 'floor', rough: 0.42, metal: 0.4, scale: 1.2 }, block(0, -0.1, z - RIB / 2, HALF * 2, 0.2, RIB, 0.001));
    for (let z = FROM - RIB; z > TO; z -= RIB) {
      const heavy = Math.round(-z / RIB) % 3 === 0, coat: Coat = heavy ? { hex: 0x8a7420, rough: 0.55, metal: 0.25 } : { hex: 0x343c41, rough: 0.5, metal: 0.5 };
      b.add(coat, plate([[-HALF, 0], [-HALF + 0.24, 0], [-HALF + 0.24, 2.9], [-1.75, HIGH - 0.24], [1.75, HIGH - 0.24], [HALF - 0.24, 2.9], [HALF - 0.24, 0], [HALF, 0], [HALF, HIGH], [-HALF, HIGH]].map(([x, y]) => ({ x, y })), 0.3, z, 0.02));
      const [, r, g, bl] = lampAt(z), hex = new T.Color(r, g, bl).multiplyScalar(0.85).getHex();
      for (const s of [-1, 1]) b.add({ hex, glow: heavy ? 0 : 7, rough: 0.5 }, block(s * 1.5, HIGH - 0.16, z - RIB / 2, 0.16, 0.06, 2.1, 0.01)); // every third pair is broken
      if (heavy) b.add({ hex: 0xb3231a, glow: 3 }, block(-HALF + 0.3, 2.5, z + 0.05, 0.07, 0.16, 0.1, 0.02), block(HALF - 0.3, 2.5, z + 0.05, 0.07, 0.16, 0.1, 0.02));
    }
    for (const [x, y, r, hex] of [[-2.36, 3.05, 0.11, 0x7a4b2a], [-2.4, 2.76, 0.07, 0x9aa3a6], [2.38, 3.05, 0.13, 0x46535a], [2.42, 0.42, 0.09, 0x7d2a1c]] as const) b.add({ hex, rough: 0.4, metal: 0.6 }, rod([x, y, FROM], [x, y, TO], r, 10));
    for (const s of [-1, 1]) floor.add({ hex: 0xc9a11c, rough: 0.6, metal: 0.1 }, ...Array.from({ length: Math.floor(long / RIB) }, (_, i) => block(s * 1.62, 0.003, FROM - RIB * (i + 0.5), 0.09, 0.012, RIB, 0.001)));
    // Things that have been standing here for years.
    for (let i = 0; i < 26; i++) { const z = -9 - i * 8.1, s = i % 2 ? 1 : -1, w = 0.5 + 0.3 * chance(i), h = 0.4 + 0.5 * chance(i + 40); b.add({ hex: [0x4a5a38, 0x6b5a34, 0x3e4a55][i % 3], rough: 0.6, metal: 0.25 }, block(s * (2.32 - w / 2 + 0.1), h / 2, z, w, h, 0.7, 0.03)); b.add(YELLOW, block(s * (2.32 - w / 2 + 0.1), h * 0.7, z + 0.36, w * 0.9, 0.05, 0.02, 0.004)); }
    const lamps: { z: number; c: [number, number, number] }[] = []; for (let z = FROM; z > TO; z -= RIB) if (Math.round(-(z) / RIB) % 3 !== 0) { const [, r, g, bl] = lampAt(z); lamps.push({ z: z - RIB / 2, c: [r, g, bl] }); }
    const shine = (p: T.Vector3, n: T.Vector3, out: T.Color) => {
      out.setRGB(0.03, 0.04, 0.055);
      for (const { z, c } of lamps) { const dz = z - p.z; if (Math.abs(dz) > 9) continue; for (const s of [-1, 1]) { const dx = s * 1.5 - p.x, dy = HIGH - 0.2 - p.y, d2 = dx * dx + dy * dy + dz * dz + 0.35, k = Math.max(0.12, (dx * n.x + dy * n.y + dz * n.z) / Math.sqrt(d2)) * 1.5 / d2; out.r += c[0] * k; out.g += c[1] * k; out.b += c[2] * k; } }
      const blue = Math.max(0, 1 - (p.z - TO) / 34) * (0.2 + 0.8 * Math.max(0, -n.z)); out.r += 0.12 * blue; out.g += 0.32 * blue; out.b += 0.6 * blue;
    };
    const walls = coating(true); for (const q of [b, floor]) { const m = new T.Mesh(q.build(undefined, shine), walls); m.receiveShadow = true; this.scene.add(m); }
    // The far end is open, with a field over it, and the planet behind that.
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 512; const sky = g.createLinearGradient(0, 0, 0, 512); sky.addColorStop(0, '#02040a'); sky.addColorStop(0.55, '#061326'); g.fillStyle = sky; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 190; i++) { g.fillStyle = `rgba(230,240,255,${0.2 + 0.8 * chance(i)})`; g.fillRect(chance(i + 300) * 512, chance(i + 600) * 330, 1.6, 1.6); }
    const world = g.createRadialGradient(200, 1010, 640, 200, 1010, 745); for (const [k, v] of [[0, '#0e3a5c'], [0.55, '#2b7fae'], [0.72, '#8fd4f2'], [0.76, '#4aa3dc'], [1, 'rgba(20,70,130,0)']] as const) world.addColorStop(k, v); g.fillStyle = world; g.fillRect(0, 0, 512, 512);
    const out = new T.MeshBasicNodeMaterial({ fog: false }); out.colorNode = texture(board(c)).rgb.mul(2.4).add(vec3(0.02, 0.07, 0.13)); const end = new T.Mesh(new T.PlaneGeometry(HALF * 2, HIGH), out); end.position.set(0, HIGH / 2, TO + 0.05); this.scene.add(end);
  }

  private buildStand(s: Station, i: number, targets: Targets): Stand {
    const { scene } = this, bull = BULLS[i], group = new T.Group(), at = (x: number, y: number): [number, number] => [x * s.unit, bull.y + y * s.unit], Z = -s.far;
    group.position.z = Z; scene.add(group);
    // Boards that have caught a lot, each distance its own.
    const b = new Batch(), W = BOARDS.w * s.unit * 2, H = bull.y + (BOARDS.y + BOARDS.h) * s.unit, coats: Coat[] = i === 0 ? [0x9a7446, 0x8a6538, 0xa88152].map((hex) => ({ hex, rough: 0.85, metal: 0 })) : i === 1 ? [0x6d3a22, 0x7a4427].map((hex) => ({ hex, rough: 0.7, metal: 0.3, tile: 'ribs', scale: 0.5 })) : [0x49545a, 0x414c53].map((hex) => ({ hex, rough: 0.6, metal: 0.35, tile: 'wall', scale: 0.9 }));
    const N = i === 0 ? 9 : 6; for (let k = 0; k < N; k++) b.add(coats[k % coats.length], block(-W / 2 + (W * (k + 0.5)) / N, H / 2 - 0.03 * chance(k), -0.36 - 0.012 * (k % 2), W / N - 0.008, H - 0.05 * chance(k + 9), 0.05, 0.006));
    b.add({ hex: 0x2a3034, rough: 0.5, metal: 0.5 }, block(0, H + 0.02, -0.38, W + 0.1, 0.08, 0.12, 0.01), block(0, 0.06, -0.36, W + 0.1, 0.12, 0.2, 0.01)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.25 }, block(0, H + 0.02, -0.315, W + 0.1, 0.07, 0.01, 0.002));
    b.add({ hex: 0x050505, rough: 1, metal: 0 }, ...Array.from({ length: 16 }, (_, k) => bare(new T.CircleGeometry(0.02 + 0.012 * chance(k), 7)).translate((chance(k + 70) - 0.5) * W * 0.92, H * (0.2 + 0.75 * chance(k + 90)), -0.33)));
    const boards = this.add(b, group);
    const sign = stencil(`${s.far} M`, 5.2 * s.unit, 1.9 * s.unit, i === 0 ? '#2a1c10' : '#d8d2bd'); sign.position.set(...at(9.4, 10.2), -0.31); group.add(sign);
    // Who it is, with a piece of paper on the chest.
    const p = targets.make(bull.figure); p.group.scale.setScalar(bull.size); p.group.position.set(0, bull.y - bull.chest * bull.size, -0.18); p.holes.visible = false; const falls = new T.Group(); group.add(falls); falls.add(p.group);
    const paper = new T.Mesh(new T.CircleGeometry(PAPER * s.unit, 48), new T.MeshStandardMaterial({ map: rings(), roughness: 0.92 })); paper.position.set(0, bull.y, 0.16); paper.receiveShadow = true; falls.add(paper);
    const red = new T.Mesh(new T.CircleGeometry(s.unit, 36), new T.MeshStandardMaterial({ color: 0xd8180c, roughness: 0.7, emissive: 0xa01208, emissiveIntensity: 0.5 })); red.position.set(0, bull.y, 0.165); falls.add(red);
    // Somebody looks at the holes, from behind something thick.
    const c = new Batch(), [sx, sy] = at(s.shield.x, s.shield.y), sw = s.shield.w * s.unit * 2, sh = s.shield.h * s.unit * 2; void sy;
    c.add({ hex: 0x6a7378, rough: 0.4, metal: 0.6, worn: 0.8 }, block(sx, sh / 2, 0.22, sw, sh, 0.08, 0.015)); c.add({ ...YELLOW, tile: 'hazard', scale: 0.22 }, block(sx, sh - 0.07, 0.265, sw * 0.94, 0.1, 0.012, 0.003)); c.add({ hex: 0x2c3337, rough: 0.5, metal: 0.5 }, ...[-1, 1].map((k) => block(sx + k * sw * 0.36, sh / 2, 0.27, 0.05, sh * 0.8, 0.03, 0.008)), block(sx, 0.04, 0.2, sw * 1.15, 0.08, 0.4, 0.01)); c.add(STEEL, ...[0.2, 0.5, 0.78].flatMap((y) => [-1, 1].map((k) => ball(0.016, sx + k * sw * 0.36, sh * y, 0.288, 1, 1, 0.5, 8)))); this.add(c, group);
    const crew = this.somebody([0, 2, 3][i], HAIR[[0, 2, 3][i]]); crew.body.position.set(sx + 0.03, 0, Z - 0.16); crew.body.rotation.y = Math.PI;
    const props = new Map<string, T.Object3D>(), base = new Map<string, T.Vector3>();
    for (const q of s.props) { const [x, y] = at(q.x, q.y), o = this.buildProp(q.kind, q.w * s.unit, q.h * s.unit, y); o.position.set(q.kind === 'pipe' ? 0 : x, y, q.kind === 'pipe' ? 0.42 : 0.3); group.add(o); props.set(q.kind, o); base.set(q.kind, o.position.clone()); }
    return { group, falls, boards, bull: red, crew, props, base };
  }

  /** Things that somebody will miss. `w` and `h` are half their size, and `up` how high they are. */
  private buildProp(kind: string, w: number, h: number, up: number): T.Object3D {
    const g = new T.Group(), b = new Batch(), fixed = new Batch(), stand = (y: number) => { fixed.add({ hex: 0x3a4347, rough: 0.5, metal: 0.5 }, rod([0, -y, 0], [0, -h - 0.03, 0], 0.018, 8), block(0, -h - 0.015, 0, w * 2.4, 0.03, 0.24, 0.005), block(0, -y + 0.02, 0, 0.26, 0.04, 0.26, 0.008)); };
    const loose = new T.Group(); loose.name = 'loose'; g.add(loose);
    if (kind === 'bulb') { fixed.add(RUBBER, rod([0, h, 0], [0, HIGH - up, 0], 0.008, 6)); fixed.add(BLACK, drum([[0.02, h * 1.25], [0.035, h * 1.2], [0.035, h * 0.5], [0, h * 0.45]].reverse() as [number, number][], 14), drum([[w * 1.25, h * 0.1], [w * 0.5, h * 0.75], [0.03, h * 0.85]], 22)); b.add({ hex: 0xffd48a, glow: 9 }, ball(w * 0.62, 0, -h * 0.12, 0, 1, 1.15, 1, 16)); }
    if (kind === 'mug') { stand(up); b.add({ hex: 0xe9e2d0, rough: 0.3, metal: 0 }, drum([[0, -h], [w * 0.7, -h], [w * 0.74, -h * 0.9], [w * 0.74, h], [w * 0.64, h], [w * 0.62, h * 0.6], [0, h * 0.6]], 24), bend([[w * 0.7, h * 0.6, 0], [w * 1.2, h * 0.5, 0], [w * 1.2, -h * 0.4, 0], [w * 0.7, -h * 0.55, 0]], 0.012, 7, 18)); b.add({ hex: 0x2a1408, rough: 0.15, metal: 0 }, drum([[0, h * 0.64], [w * 0.63, h * 0.62]].reverse() as [number, number][], 24)); b.add({ hex: 0xc22a18, rough: 0.35, metal: 0 }, drum([[w * 0.745, -h * 0.35], [w * 0.755, -h * 0.35], [w * 0.755, h * 0.15], [w * 0.745, h * 0.15]], 24)); }
    if (kind === 'extinguisher') { fixed.add({ hex: 0x3a4347, rough: 0.5, metal: 0.5 }, rod([0, -up, -0.1], [0, h, -0.1], 0.02, 8), block(0, -h * 0.3, -0.08, w * 2, 0.04, 0.03, 0.005)); b.add({ hex: 0xcf2114, rough: 0.28, metal: 0.15 }, drum([[0, -h], [w * 0.62, -h], [w * 0.68, -h * 0.94], [w * 0.68, h * 0.45], [w * 0.5, h * 0.62], [w * 0.2, h * 0.68], [0, h * 0.68]], 24)); b.add(BLACK, block(0, h * 0.8, 0, w * 0.5, h * 0.2, 0.05, 0.01), block(w * 0.35, h * 0.97, 0, w * 1.1, 0.025, 0.04, 0.005), bend([[-w * 0.2, h * 0.8, 0], [-w * 1.05, h * 0.6, 0.02], [-w * 0.95, -h * 0.2, 0.03]], 0.016, 7, 20)); b.add({ hex: 0xe8e4d8, rough: 0.6, metal: 0 }, drum([[w * 0.685, -h * 0.35], [w * 0.69, -h * 0.35], [w * 0.69, h * 0.1], [w * 0.685, h * 0.1]], 24)); }
    if (kind === 'bell') { fixed.add(STEEL, rod([0, h, 0], [0, HIGH - up, 0], 0.014, 8)); loose.position.y = h; b.add(BRASS, drum([[w * 0.92, -h * 1.85], [w, -h * 1.8], [w * 0.8, -h * 1.45], [w * 0.62, -h * 0.75], [w * 0.5, -h * 0.35], [w * 0.2, -h * 0.12], [0, -h * 0.08]], 30)); b.add({ hex: 0x6a4a18, rough: 0.4, metal: 0.7 }, ball(w * 0.2, 0, -h * 1.85, 0)); }
    if (kind === 'pipe') { b.add({ hex: 0x8a9498, rough: 0.35, metal: 0.75 }, rod([-HALF, 0, 0], [HALF, 0, 0], h * 0.8, 18)); b.add({ hex: 0x6a747a, rough: 0.4, metal: 0.7 }, ...[-1.5, -0.5, 0.5, 1.5].map((x) => rod([x - 0.05, 0, 0], [x + 0.05, 0, 0], h * 1.1, 14))); b.add({ hex: 0xc8371c, rough: 0.45, metal: 0.1 }, ...[-1, 0.02, 1.04].map((x) => rod([x - 0.13, 0, 0], [x + 0.13, 0, 0], h * 0.83, 18))); }
    if (kind === 'duck') { stand(up); b.add({ hex: 0xf7c815, rough: 0.35, metal: 0 }, ball(w * 0.8, 0, -h * 0.35, 0, 1, 0.75, 0.8, 20), ball(w * 0.48, w * 0.32, h * 0.5, 0, 1, 1, 1, 18), ball(w * 0.28, -w * 0.75, -h * 0.1, 0, 1, 0.8, 0.7, 12)); b.add({ hex: 0xf0681a, rough: 0.4, metal: 0 }, ball(w * 0.24, w * 0.8, h * 0.42, 0, 1.2, 0.45, 0.9, 12)); b.add({ hex: 0x0a0a0a, rough: 0.2, metal: 0 }, ball(w * 0.075, w * 0.45, h * 0.66, w * 0.4, 1, 1, 1, 8)); }
    this.add(b, loose); if (!fixed.empty) this.add(fixed, g);
    return g;
  }

  private buildRifle(rifle: RifleKind): T.Group { const g = new T.Group(), m = new T.Mesh(built(rifle), this.coat); m.castShadow = m.receiveShadow = true; g.add(m); g.position.set(BENCH.x, BENCH.top + 0.02, BENCH.butt); this.scene.add(g); return g; }

  private buildBench(): void {
    const b = new Batch(), z = BENCH.butt - 0.95, y = BENCH.top;
    for (let i = 0; i < 5; i++) b.add({ hex: [0x5a3f26, 0x65482c, 0x523820, 0x604329, 0x573c24][i], rough: 0.75, metal: 0 }, block(-0.38 + i * 0.19, y - 0.04, z, 0.184, 0.07, 2.2, 0.006)); b.add({ hex: 0x343c41, rough: 0.5, metal: 0.5 }, ...[-1, 1].flatMap((s) => [-1, 1].map((k) => block(s * 0.4, (y - 0.08) / 2, z + k * 0.95, 0.08, y - 0.08, 0.08, 0.01))), block(0, y - 0.13, z, 0.9, 0.1, 2.1, 0.01)); b.add({ hex: 0x4a5a38, rough: 0.95, tile: 'cloth', scale: 0.4 }, block(0, y, z, 0.62, 0.012, 1.9, 0.004));
    b.add({ hex: 0x7a6a48, rough: 0.95, tile: 'cloth', scale: 0.3 }, ball(0.14, 0, y + 0.02, BENCH.butt - 0.2, 1.2, 0.55, 1, 16)); // sand in a bag, under the butt
    for (const [k, x] of [0, 1, 2, 3, 4].entries()) b.add(BRASS, drum([[0, 0], [0.013, 0], [0.013, 0.085], [0.007, 0.1], [0.007, 0.118], [0, 0.145]], 12).translate(-0.37, y, BENCH.butt - 0.5 - x * 0.05 - 0.004 * k));
    b.add({ hex: 0xc22a18, rough: 0.35, metal: 0.1 }, block(0.34, y + 0.05, z - 0.55, 0.16, 0.1, 0.34, 0.012)); b.add(STEEL, rod([-0.33, y + 0.012, z - 0.2], [-0.25, y + 0.012, z - 0.5], 0.01, 8), rod([-0.38, y + 0.012, z - 0.3], [-0.38, y + 0.012, z - 0.55], 0.008, 8));
    this.add(b);
    const c = new Batch(); for (const k of [-0.42, 0.36]) { c.add(YELLOW, block(0, 0.36, k, 0.26, 0.05, 0.08, 0.01), block(-0.13, 0.2, k, 0.035, 0.36, 0.08, 0.008), block(0.13, 0.2, k, 0.035, 0.36, 0.08, 0.008), block(0, 0.02, k, 0.26, 0.035, 0.08, 0.006)); c.add(STEEL, rod([0, 0.38, k], [0, 6, k], 0.012, 8)); }
    this.add(c, this.claw); this.scene.add(this.claw); this.claw.visible = false;
  }

  /** The scope as whoever looks through it sees it. One unit is the radius of the glass. */
  private buildRig(): T.Mesh {
    const { rig, deck } = this, face = new Batch(), hole = (r: number, n = 72): Point[] => Array.from({ length: n }, (_, i) => ({ x: Math.cos((-i / n) * Math.PI * 2) * r, y: Math.sin((-i / n) * Math.PI * 2) * r }));
    face.add({ ...OLIVE, hex: 0x2b2f26 }, plate([[-14, -14], [14, -14], [14, 14], [-14, 14]].map(([x, y]) => ({ x, y })), 0.08, -0.36, 0.01, [hole(1.0)]));
    // The eyepiece, and the wheel on top that only the maker may touch.
    const ring = (steps: [number, number][]) => drum(steps, 96).rotateX(Math.PI / 2);
    face.add(BLACK, ring([[1, -0.36], [1, 0.02], [1.03, 0.05], [1.05, 0.05]].reverse() as [number, number][]), ring([[1.04, 0.05], [1.12, 0.02], [1.15, -0.05], [1.16, -0.34]].reverse() as [number, number][])); face.add({ hex: 0x4d5559, rough: 0.35, metal: 0.8 }, ring([[1.05, 0.062], [1.075, 0.058], [1.075, 0.04]].reverse() as [number, number][]));
    face.add(BLACK, block(0, 1.27, -0.2, 0.62, 0.3, 0.3, 0.04)); for (let i = 0; i < 17; i++) face.add({ hex: i % 2 ? 0x15181a : 0x30363a, rough: 0.5, metal: 0.5 }, block(-0.48 + i * 0.06, 1.5, -0.12 + 0.12 * Math.cos((i - 8) / 5.4), 0.045, 0.26, 0.14, 0.012));
    this.add(face, rig, false);
    // The desk under it: two slots, and the middle. It slides along with the height of the screen.
    const d = new Batch(), { x: X, r } = WHEELS;
    d.add({ ...OLIVE, hex: 0x3c402d }, plate([[-1.32, -0.52], [1.32, -0.52], [1.32, 0.44], [1.22, 0.52], [-1.22, 0.52], [-1.32, 0.44]].map(([x, y]) => ({ x, y })), 0.12, -0.24, 0.02)); d.add({ hex: 0x090b0c, rough: 0.9, metal: 0.1 }, block(-X, 0, -0.16, 0.44, 0.8, 0.06, 0.02), block(X, 0, -0.16, 0.64, 0.5, 0.06, 0.02));
    d.add(STEEL, ...[[-1.22, 0.42], [1.22, 0.42], [-1.22, -0.42], [1.22, -0.42], [-0.4, 0.44], [0.33, 0.44], [-0.4, -0.44], [0.33, -0.44]].map(([x, y]) => ball(0.022, x, y, -0.18, 1, 1, 0.5, 8)));
    d.add(BLACK, drum([[0.37, 0], [0.37, 0.05], [0.33, 0.08], [0.27, 0.08], [0.27, 0]].reverse() as [number, number][], 56).rotateX(Math.PI / 2).translate(-0.02, 0, -0.18));
    this.add(d, deck, false);
    // The wheels themselves: black, ribbed, with one white line, like the ones on the real scope.
    const wheel = (long: number) => { const b = new Batch(), n = 26; b.add({ hex: 0x15181a, rough: 0.5, metal: 0.5 }, drum([[0, -long / 2], [r - 0.03, -long / 2], [r - 0.03, long / 2], [0, long / 2]], 40)); for (let i = 0; i < n; i++) b.add(i % 13 === 0 ? { hex: 0xf4f0e2, rough: 0.5, glow: 0.12 } : { hex: 0x3b4246, rough: 0.55, metal: 0.5 }, block(0, 0, r - 0.025, 0.046, long - 0.05, 0.05, 0.012).rotateY((i / n) * Math.PI * 2)); b.add({ hex: 0x4d5559, rough: 0.3, metal: 0.8 }, ...[-1, 1].map((s) => drum([[r - 0.03, s * (long / 2 - 0.03) - 0.02], [r + 0.012, s * (long / 2 - 0.03) - 0.015], [r + 0.012, s * (long / 2 - 0.03) + 0.015], [r - 0.03, s * (long / 2 - 0.03) + 0.02]], 40))); return b; };
    const w = this.add(wheel(0.54), this.wide, false), h = this.add(wheel(0.34), this.tall, false); void w;
    h.rotation.z = Math.PI / 2; this.tall.position.set(-X, 0, -0.2); this.wide.position.set(X, 0, -0.2); deck.add(this.tall, this.wide);
    // The trigger, and around it the crank of the Apex.
    const m = new T.MeshStandardNodeMaterial({ roughness: 0.32, metalness: 0.05 }); m.colorNode = mix(vec3(0.09, 0.02, 0.016), vec3(0.72, 0.03, 0.014), this.lit); m.emissiveNode = vec3(1, 0.05, 0.02).mul(this.lit.mul(0.35).sub(this.pressed.mul(0.2)).max(0));
    const button = new T.Mesh(drum([[0.255, 0], [0.255, 0.05], [0.235, 0.085], [0.12, 0.108], [0, 0.112]], 48).rotateX(Math.PI / 2), m); button.position.set(-0.02, 0, -0.16); deck.add(button);
    const k = new Batch(); k.add(STEEL, plate([[-0.085, 0.24], [0.085, 0.24], [0.065, 0.42], [-0.065, 0.42]].map(([x, y]) => ({ x, y })), 0.03, 0.03, 0.008)); k.add({ hex: 0x596064, rough: 0.3, metal: 0.85 }, drum([[0.262, 0.02], [0.262, 0.05], [0.31, 0.05], [0.31, 0.02]].reverse() as [number, number][], 56).rotateX(Math.PI / 2)); k.add(BLACK, drum([[0.095, 0.03], [0.108, 0.06], [0.108, 0.2], [0.092, 0.23], [0, 0.235]], 28).rotateX(Math.PI / 2).translate(0, 0.38, 0)); k.add(BRASS, drum([[0.06, 0.232], [0.05, 0.248], [0, 0.25]], 22).rotateX(Math.PI / 2).translate(0, 0.38, 0));
    const lamp = coating(false, false, this.relief as unknown as T.Node<'float'>), glow = vec3(1, 0.62, 0.08).mul(this.remind); lamp.emissiveNode = lamp.emissiveNode ? (lamp.emissiveNode as ReturnType<typeof vec3>).add(glow) : glow; // it flashes when somebody forgets to wind
    this.add(k, this.crank, false).material = lamp; this.crank.position.set(-0.02, 0, -0.13); deck.add(this.crank); rig.add(deck);

    // The cross, as in the real one: thin and full of marks in the middle, thick farther out. It lies behind the rim, so it ends there.
    const lines: T.BufferGeometry[] = [], under: T.BufferGeometry[] = [], bar = (x: number, y: number, w2: number, h2: number) => { lines.push(new T.PlaneGeometry(w2, h2).translate(x, y, 0)); under.push(new T.PlaneGeometry(w2 + 0.012, h2 + 0.012).translate(x, y, -0.004)); };
    for (const s of [-1, 1]) { bar(s * 0.27, 0, 0.44, 0.009); bar(0, s * 0.27, 0.009, 0.44); bar(s * 1.5, 0, 2, 0.026); bar(0, s * 1.5, 0.026, 2); for (let i = 1; i <= 7; i++) { const at = (s * i * 2) / GLASS / 1, long = i % 2 ? 0.035 : 0.06; if (Math.abs(at) < 0.5) { bar(at, 0, 0.007, long); bar(0, at, long, 0.007); } } }
    bar(0, 0, 0.02, 0.02);
    const all = (l: T.BufferGeometry[]) => { const g = new Batch(); g.add({ hex: 0xffffff }, ...l.map(bare)); return g.build(); };
    const cyan = new T.Mesh(all(lines), new T.MeshBasicMaterial({ color: new T.Color(0.02, 0.72, 0.95), fog: false })), black = new T.Mesh(all(under), new T.MeshBasicMaterial({ color: 0x03090b, transparent: true, opacity: 0.72, depthWrite: false, fog: false })); black.renderOrder = 4; cyan.renderOrder = 5; (cyan.material as T.Material).depthWrite = false; (cyan.material as T.Material).transparent = true;
    this.cross.add(black, cyan); this.cross.position.z = -0.42; rig.add(this.cross);
    // The edge of the glass is soft and dark, and a little blue shows in it.
    const g = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), far = uv().sub(0.5).length().mul(2.1), edge = smoothstep(this.iris.mul(0.8), this.iris.mul(1.02), far);
    g.colorNode = mix(vec3(0.02, 0.07, 0.11), vec3(0.001, 0.0015, 0.002), smoothstep(0.62, 0.95, far)); g.opacityNode = edge.max(smoothstep(0.35, 1, far).mul(0.16)).max(float(0.02)) as never;
    const glass = new T.Mesh(new T.PlaneGeometry(2.1, 2.1), g); glass.position.z = -0.4; glass.renderOrder = 6; rig.add(glass);
    return button;
  }

  private letter(): void {
    this.lettered = true;
    const say = (t: string, w: number, h: number, x: number, y: number, ink = '#e9e2c8', to: T.Object3D = this.deck, z = -0.172) => { const m = stencil(t, w, h, ink); m.position.set(x, y, z); m.receiveShadow = false; to.add(m); };
    const { x } = WHEELS; say('▲', 0.12, 0.1, -x - 0.32, 0.17); say('▼', 0.12, 0.1, -x - 0.32, -0.17); say('◀', 0.1, 0.12, x - 0.2, 0.36); say('▶', 0.1, 0.12, x + 0.2, 0.36);
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, desk = Math.min(168, Math.max(122, (h - top - bottom) * 0.27)), r = Math.min(w * 0.462, (h - top - bottom - desk - 12) / 2.2), tight = top + r * 1.1 + 4, spare = Math.max(0, h - bottom - desk - (tight + r * 1.1));
    this.eye = { x: w / 2, y: tight + spare * 0.35, r, wheels: 0 }; this.eye.wheels = Math.min(h - bottom - desk / 2, this.eye.y + r * 1.16 + desk / 2 + spare * 0.4);
    this.deck.position.y = -(this.eye.wheels - this.eye.y) / r; this.deck.position.z = 0.05; this.deck.scale.setScalar(Math.min(1, desk / r / 1.02, w / r / 2.24));
  }
  /** Everything on the page that a finger can be for: the glass, the wheels, and the middle. In page pixels. */
  get panel(): { x: number; y: number; r: number; wheels: number; middle: number; click: number } { const { x, y, r, wheels } = this.eye; return { x, y, r, wheels, middle: 0.38 * r * this.deck.scale.x, click: r / GLASS }; }
  /** Where something on the target is on the page, in clicks from the bull. For the test. */
  toPage(run: ZeroRun, x: number, y: number): Point { const e = run.eye, { r } = this.eye; return { x: this.eye.x + ((x - e.x) / GLASS) * r, y: this.eye.y - ((y - e.y) / GLASS) * r }; }

  update(run: ZeroRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const { time: t } = run;
    if (run !== this.run) this.start(run);
    const step = Math.min(0.1, Math.max(0, t - this.last)); this.last = t; void dt;
    const swing = run.phase === 'next' ? t - run.clearedAt.at(-1)! : 0, i = run.station;
    // The eye is at the scope from a moment after the start until a moment after the end.
    const inside = t > OPENS - 0.55 && run.called < 0.45, blink = Math.max(1 - Math.abs(t - (OPENS - 0.55)) / 0.4, 1 - Math.abs(run.called - 0.45) / 0.35, run.phase === 'next' ? 1 - Math.abs(swing - SWINGS) / 0.3 : 0);
    this.veil.value = Math.min(1, Math.max(0, blink * 1.5)); this.rig.visible = inside; this.iris.value = 1;
    this.shoot(run, t);
    for (const [k, s] of this.stands.entries()) this.poseStand(run, s, k, t, still, inside);
    this.lightUp(inside ? i : -1, run, t, step);
    if (inside) this.throughGlass(run, t, step, still); else this.fromOutside(run, t, still);
    this.poseTester(run, t, still, !inside);
    this.sparks.update(step, 6, -5); this.shards.update(step, 9.8, 0.01); this.puffs.update(step);
    this.monitorCamera.position.set(-1.05, 1.85, 4.3); this.monitorCamera.lookAt(0.1, 1.15, 0);
  }

  private start(run: ZeroRun): void {
    this.run = run; this.last = run.time; this.seen = 0; this.landed = -1; this.kick = 0; this.steam = 0;
    this.sparks.clear(); this.shards.clear(); this.puffs.clear(); this.holes.count = this.rims.count = 0; this.ember.visible = this.tracer.visible = false;
    for (const k of ['antimateriel', 'apex'] as const) { this.rifles[k].visible = k === run.rifle; this.rifles[k].position.y = BENCH.top + 0.02; }
    this.crank.visible = run.rifle === 'apex';
    for (const s of this.stands) { s.bull.scale.setScalar(run.rules.bull); for (const [k, o] of s.props) { const loose = o.getObjectByName('loose')!; o.position.copy(s.base.get(k)!); loose.visible = true; loose.rotation.set(0, 0, 0); loose.scale.setScalar(1); if (k !== 'bell') loose.position.set(0, 0, 0); } }
  }

  /** Where a spot on a target is in the tunnel. */
  private spot(k: number, x: number, y: number, z: number): [number, number, number] { const s = STATIONS[k]; return [x * s.unit, BULLS[k].y + y * s.unit, -s.far + z]; }

  /** Bullets: on their way, and what they do when they get there. */
  private shoot(run: ZeroRun, t: number): void {
    const s = run.last;
    if (run.shots.length > this.seen) { this.seen = run.shots.length; this.kick = 1; }
    this.tracer.visible = !!s && !s.landed;
    if (s && !s.landed) { const k = (t - s.at) / (s.lands - s.at), st = STATIONS[s.station], [x, y, z] = this.spot(s.station, s.x, s.y, 0), from = -Math.min(24, st.far * 0.4); this.tracer.position.set(x * k, EYES - 0.35 + (y - EYES + 0.35) * k, from + (z - from) * k); this.tracer.scale.setScalar(st.unit * 0.3 * (0.5 + 0.7 * k)); }
    const n = run.shots.length - 1;
    if (s?.landed && n > this.landed) { this.landed = n; this.hit(s); }
    // Only holes on what is still there.
    const o = new T.Object3D(); let c = 0;
    for (const q of run.shots.slice(-48)) {
      if (!q.landed || q.station !== run.station || !run.shows(q) || !['bull', 'fluke', 'plate', 'wall', 'shield', 'pipe'].includes(q.struck)) continue;
      const [x, y, z] = this.spot(q.station, q.x, q.y, this.depth(q)); o.position.set(x, y, z); o.rotation.z = q.at * 9; o.scale.setScalar(STATIONS[q.station].unit / 0.075); o.updateMatrix(); this.rims.setMatrixAt(c, o.matrix); this.holes.setMatrixAt(c, o.matrix); c++;
    }
    if (c !== this.holes.count || c) { this.holes.count = this.rims.count = this.gone(run, t) ? 0 : c; this.holes.instanceMatrix.needsUpdate = this.rims.instanceMatrix.needsUpdate = true; }
    const h = run.hole; this.ember.visible = !!h && h.struck !== 'gone' && run.shows(h);
    if (h) { const [x, y] = this.spot(h.station, h.x, h.y, 0), since = t - h.lands; this.ember.position.set(x, y, -STATIONS[h.station].far + 0.5); this.ember.scale.setScalar(STATIONS[h.station].unit * (2.1 + 5 * Math.exp(-since * 7)) * Math.min(1, Math.max(0.01, (run.rules.shows - since) / 0.08))); this.hot.value = 0.5 + 0.5 * Math.sin(since * 5); }
  }
  private depth(q: Shot): number { return q.struck === 'wall' ? -0.32 : q.struck === 'shield' ? 0.3 : q.struck === 'pipe' ? 0.52 : 0.19; }
  /** The target of this distance has gone down already. */
  private gone(run: ZeroRun, t: number): boolean { return run.phase === 'next' && t > run.clearedAt.at(-1)! + 0.45 || run.dialed === STATIONS.length && t > run.clearedAt.at(-1)! + 0.12; }

  private hit(s: Shot): void {
    const [x, y, z] = this.spot(s.station, s.x, s.y, 0.35), u = STATIONS[s.station].unit / 0.07, r = Math.random;
    const steel = !['wall', 'gone', 'mug', 'duck'].includes(s.struck);
    if (steel) for (let k = 0; k < 14; k++) this.sparks.add({ x, y, z, vx: (r() - 0.5) * 3.4 * u, vy: (r() - 0.2) * 2.6 * u, vz: r() * 2, life: 0.25 + r() * 0.35, size: u });
    if (s.struck === 'wall') for (let k = 0; k < 4; k++) this.puffs.add(x, y, z, (r() - 0.5) * 0.4, 0.1 + r() * 0.3, 0.16 * u, 0.6 + r() * 0.4, s.station ? [0.4, 0.4, 0.42, 0.5] : [0.62, 0.48, 0.32, 0.6]);
    if (s.struck === 'mug') { for (let k = 0; k < 12; k++) this.shards.add({ x, y, z, vx: (r() - 0.5) * 2.4, vy: r() * 2.4, vz: r() * 1.4, life: 1.4, spin: 4 + r() * 9 }); for (let k = 0; k < 5; k++) this.puffs.add(x, y, z, (r() - 0.5) * 0.9, r() * 0.6, 0.12, 0.5, [0.16, 0.07, 0.03, 0.8]); }
    if (s.struck === 'bulb') for (let k = 0; k < 8; k++) this.shards.add({ x, y, z, vx: (r() - 0.5) * 1.6, vy: r(), vz: r(), life: 1.2, spin: 4 + r() * 9, size: 0.6 });
  }

  private poseStand(run: ZeroRun, s: Stand, k: number, t: number, still: boolean, inside: boolean): void {
    const cleared = run.clearedAt[k] ?? Infinity, final = k === STATIONS.length - 1, since = t - cleared, sinks = final ? 0 : smooth(0.35, 0.95, since), here = k === run.station;
    // From outside they all stand there, small and far away. In the glass there is only the one they are at.
    s.group.visible = inside ? here : k >= run.station; s.crew.body.visible = inside && here;
    s.falls.rotation.x = since > 0 ? (final ? -1.45 * smooth(0.1, 0.55, since) : -0.1 * Math.exp(-since * 5) * Math.sin(since * 40)) : this.wobble(run, k, t); s.group.position.y = -3.6 * sinks;
    if (!s.group.visible || !inside) return;
    const at = STATIONS[k], hits = (kind: string) => last(run.broken, (b) => b.station === k && b.kind === kind)?.at ?? -99;
    for (const [kind, o] of s.props) {
      const h = t - hits(kind), loose = o.getObjectByName('loose')!, broken = h < 90;
      if (kind === 'bulb' || kind === 'mug') loose.visible = !broken;
      if (kind === 'bell') loose.rotation.z = broken ? 0.9 * Math.exp(-h * 0.9) * Math.sin(h * 9) : 0;
      if (kind === 'duck') { const j = Math.max(0, Math.sin(Math.min(1, h / 0.5) * Math.PI)); loose.position.y = broken ? j * 0.5 : 0; loose.rotation.z = broken && h < 0.5 ? (h / 0.5) * Math.PI * 2 : 0; loose.scale.set(1 + 0.2 * Math.exp(-h * 5) * Math.sin(h * 40), 1 - 0.25 * Math.exp(-h * 5) * Math.sin(h * 40), 1); }
      if (kind === 'extinguisher') { // off it goes
        const f = Math.max(0, h); loose.visible = f < 2.6 || !broken; if (broken) { loose.position.set(0.35 * Math.sin(f * 5) * f, 1.5 * f * f - 0.15 * f, 0.1); loose.rotation.z = -f * 7; }
        if (broken && f < 2.2 && t - this.steam > 0.035) { this.steam = t; const w = o.position; this.puffs.add(w.x + loose.position.x, w.y + loose.position.y, -at.far + 0.55, (Math.random() - 0.5) * 1.2, -0.9, 0.4, 1.3, [0.88, 0.92, 0.95, 0.7]); }
      }
      if (kind === 'pipe' && broken && !still && t - this.steam > 0.05) { this.steam = t; for (const q of run.shots.filter((v) => v.struck === 'pipe' && v.landed && run.shows(v)).slice(-2)) { const [x, y] = this.spot(k, q.x, q.y, 0); this.puffs.add(x, y, -at.far + 0.6, (Math.random() - 0.5) * 0.7, -1.9, 0.38, 0.9, [0.8, 0.86, 0.9, 0.42]); } }
    }
    // Whoever looks at the holes comes up when it is safe, says how it was, and goes down again.
    const { person: p, face, body } = s.crew, shot = last(run.shots, (q) => q.station === k), after = shot?.landed ? t - shot.lands : -1, up = after < 0 ? 0 : cleared < 1e9 ? smooth(0.05, 0.3, after) : smooth(0.35, 0.6, after) * (1 - smooth(1.9, 2.2, after)), tall = BULLS[k].y + at.shield.y * at.unit + at.shield.h * at.unit;
    if (cleared < 1e9) { p.rejoice(t); face.set(0.8, -0.8); } else if (up > 0.05) { p.watch(t, 0, 0); const side = shot!.x > at.shield.x ? 1 : -1; p.head.rotation.y = side * (0.75 + 0.3 * Math.sin(after * 11) * smooth(1, 1.15, after)); face.set(0.25, 0.7); } else { p.attend(t, 1, 1); face.set(0.1, 0.9, 0.8); }
    body.position.y = -Math.max(0, 1.62 - tall) * (1 - up) * 0.92 - 3.6 * sinks + (shot && shot.struck === 'shield' ? 0.05 * Math.exp(-after * 8) * Math.sin(after * 60) : 0);
  }
  private wobble(run: ZeroRun, k: number, t: number): number { const s = last(run.shots, (q) => q.station === k && q.landed && (q.struck === 'plate' || q.struck === 'fluke')); return s ? -0.07 * Math.exp(-(t - s.lands) * 5) * Math.sin((t - s.lands) * 38) : 0; }

  private lightUp(k: number, run: ZeroRun, t: number, step: number): void {
    const { key } = this, z = k < 0 ? BENCH.butt - 1 : -STATIONS[k].far, big = k < 0 ? 1 : STATIONS[k].unit / 0.07;
    key.target.position.set(0, k < 0 ? 1 : BULLS[k].y, z); key.position.copy(key.target.position).add(new T.Vector3(-3.1, 5.4, 4.2).multiplyScalar(k < 0 ? 0.9 : 1)); key.intensity = k < 0 ? 2.6 : [3.1, 3.2, 4.4][k];
    const wide = k < 0 ? 2 : 1.5 * big, view = key.shadow.camera; if (view.right !== wide) { Object.assign(view, { left: -wide, right: wide, top: wide, bottom: -wide }); view.updateProjectionMatrix(); }
    const bulb = k === 0 && !run.isBroken('bulb', 0), [bx, by, bz] = this.spot(0, STATIONS[0].props[0].x, STATIONS[0].props[0].y - 1, 0.7); this.lamp.position.set(bx, by, bz); this.lamp.intensity = bulb ? 3.2 * (1 + 0.03 * Math.sin(t * 23)) : 0;
    this.kick *= Math.exp(-step * 7.5);
    this.flash.position.set(0, k < 0 ? 1.4 : BULLS[k].y - 1, k < 0 ? 0 : z + 6); this.flash.intensity = run.last && t - run.last.at < 0.07 ? 16 : 0;
  }

  private throughGlass(run: ZeroRun, t: number, step: number, still: boolean): void {
    const { camera, eye, size, rig } = this, s = STATIONS[run.station], e = run.eye, reach = GLASS * s.unit, k = still ? 0 : this.kick, since = run.last ? t - run.last.at : 9;
    const up = k * 5 * Math.sin(Math.min(1, since / 0.09) * Math.PI / 2), tx = (e.x + k * 0.8 * Math.sin(since * 50)) * s.unit, ty = BULLS[run.station].y + (e.y + up) * s.unit;
    // The camera looks straight down the tunnel and slides sideways: the glass shows the same as when it turned, and the target never leans.
    const near = s.far - 30 * (1 - 0.4 * run.station); camera.position.set(tx * 0.55, EYES + (ty - EYES) * 0.55, -(s.far - near)); camera.near = 1; camera.far = 260;
    const deep = near, tan = (reach / deep) * (size.h / 2 / eye.r); camera.fov = (Math.atan(tan) * 360) / Math.PI; camera.aspect = size.w / size.h; camera.lookAt(tx, ty, -s.far);
    camera.setViewOffset(size.w, size.h, size.w / 2 - eye.x, size.h / 2 - eye.y, size.w, size.h); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const scale = (RIG * reach) / deep; rig.position.set(0, 0, -RIG); rig.scale.setScalar(scale); this.relief.value = 0.011 * scale; rig.rotation.set(still ? 0 : -k * 0.02, 0, still ? 0 : k * 0.012 * Math.sin(since * 45));
    const dim = scale ** 1.3; this.near.position.set(-1.1 * scale, 0.3 * scale, -RIG + 2.7 * scale); this.near.intensity = 13 * dim; this.rim.position.set(2 * scale, -2.4 * scale, -RIG + 1.6 * scale); this.rim.intensity = 7 * dim;
    const c = run.cross, w = run.wheel; this.cross.position.x += (c.x / GLASS - this.cross.position.x) * Math.min(1, step * 40 + (step ? 0 : 1)); this.cross.position.y += (c.y / GLASS - this.cross.position.y) * Math.min(1, step * 40 + (step ? 0 : 1));
    this.wide.rotation.y = (w.x / 26) * Math.PI * 2 * 1.5; this.tall.rotation.x = (-w.y / 26) * Math.PI * 2 * 1.5;
    const nag = run.time - run.nagged; this.remind.value = nag < 0 || nag > 1.2 ? 0 : still ? 0.8 : 1.3 * Math.sin((nag / 0.4) * Math.PI) ** 2; // three times
    this.crank.rotation.z = -run.handle; this.lit.value += ((run.ready ? 1 : 0.12) - this.lit.value) * Math.min(1, step * 14); this.pressed.value = since < 0.14 ? 1 : 0; this.button.position.z = -0.16 - (since < 0.14 ? 0.05 : 0);
  }

  private fromOutside(run: ZeroRun, t: number, still: boolean): void {
    const { camera, size } = this, tall = size.h > size.w; camera.clearViewOffset(); camera.near = 0.3; camera.far = 260; camera.aspect = size.w / size.h;
    const leaving = run.called > 0, k = leaving ? 0 : smooth(0.9, OPENS - 0.5, t), e = EYE[run.rifle], ey = BENCH.top + 0.02 + e.y, ez = BENCH.butt - e.z, a = leaving ? 0.25 * smooth(0, 4, run.called) : 0;
    camera.fov = (tall ? 54 : 36) * (1 - 0.35 * k); // toward the eyepiece, and in
    const from = new T.Vector3(-0.78 - 0.3 * a, 1.62 + 0.35 * a, BENCH.butt + 1.6 + 0.3 * a), to = new T.Vector3(0.34, 1.1 + 0.25 * a, 2), q = smooth(0, 1, k); from.lerp(new T.Vector3(0, ey, ez + 0.13), q * q); to.lerp(new T.Vector3(0, ey, ez - 1), q);
    camera.position.copy(from); camera.lookAt(to); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    this.near.position.set(-0.6, 0.8, -0.4); this.near.intensity = 1.6; this.rim.position.set(1.2, 0.4, -1.8); this.rim.intensity = 1.4;
    const rifle = this.rifles[run.rifle], gone = Math.max(0, run.leaving); this.claw.visible = run.called > 0.5; const down = smooth(0.7, 1.6, run.called); rifle.position.y = BENCH.top + 0.02 + gone * gone * 7; this.claw.position.set(0, BENCH.top + 0.04 + 3 * (1 - down) + gone * gone * 7, BENCH.butt - 0.72); rifle.visible = gone < 1.2; if (gone > 1.2) this.claw.visible = false; void still;
  }

  private poseTester(run: ZeroRun, t: number, still: boolean, seen: boolean): void {
    const { person: p, face, body } = this.tester; body.visible = seen; if (!seen) return;
    if (run.called > 0) { if (run.dialed === STATIONS.length) { p.rejoice(still ? 0.26 : t); face.set(0.9, -0.9); } else { p.stand(); p.head.rotation.x = -0.35; p.head.rotation.y = 0.3 * Math.sin(t * 5); face.set(0.05, 0.8); } return; }
    p.attend(t, smooth(0.7, 1.2, t), 0.1); p.head.rotation.y = 0.35; face.set(0.1, 0.4, smooth(1, 1.3, t));
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    this.rig.visible = this.crank.visible = this.claw.visible = this.ember.visible = this.tracer.visible = true; for (const r of Object.values(this.rifles)) r.visible = true;
    for (const s of this.stands) { s.group.visible = s.crew.body.visible = true; for (const o of s.props.values()) o.getObjectByName('loose')!.visible = true; } this.tester.body.visible = true;
    this.holes.count = this.rims.count = 1; this.holes.setMatrixAt(0, new T.Matrix4()); this.rims.setMatrixAt(0, new T.Matrix4());
    this.sparks.add({ life: 1 }); this.shards.add({ life: 1 }); this.puffs.add(0, 1, -5, 0, 0, 0.1, 1, [1, 1, 1, 1]); this.sparks.update(0.01, 0); this.shards.update(0.01, 0); this.puffs.update(0.01); this.veil.value = 0.01; this.run = null;
  }
}

let sheet: T.CanvasTexture | null = null;
/** What is on the paper: a ring for every two clicks. */
function rings(): T.CanvasTexture {
  if (sheet) return sheet;
  const N = 512, c = document.createElement('canvas'), g = c.getContext('2d')!, m = N / 2, k = m / PAPER; c.width = c.height = N; g.fillStyle = '#cbbf9f'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${i % 2 ? '90,70,40' : '240,232,210'},.06)`; g.beginPath(); g.arc(chance(i) * N, chance(i + 500) * N, 10 + 36 * chance(i + 900), 0, 7); g.fill(); }
  g.strokeStyle = '#1c1a16'; g.fillStyle = '#1c1a16'; g.lineWidth = 7; for (const r of [3, 4.75]) { g.beginPath(); g.arc(m, m, r * k, 0, 7); g.stroke(); } g.lineWidth = 4; for (const a of [0, 1, 2, 3]) { g.save(); g.translate(m, m); g.rotate((a * Math.PI) / 2); g.beginPath(); g.moveTo(2.2 * k, 0); g.lineTo(4.75 * k, 0); g.stroke(); g.restore(); }
  sheet = board(c); return sheet;
}
