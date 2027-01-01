import * as T from 'three/webgpu';
import { attribute, positionLocal, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { COVERS, CRASH, FETCH, FIRES, FLIES, GUNS, LEAVES, LOCKS, OPENS, PICKED, ROUNDS, SHEET, SHUT, SPOTS, STOWED, around, wayTo, type ParryRun } from '../game/parry';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, rod } from './emplacement';
import { ball, bare, chance, Puffs } from './fillings';
import { block, plate, stencil } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { Bits } from './range';
import { ringGuns, type RingGun } from './ringguns';
import { rocketShape } from './rocketsentry';
import { BAR, CURTAIN, Curtain, SLAB, slab, thrower } from './shields';
import { Puffs as Glows, Streaks } from './sparks';

// Where the ship tests its shields: somebody in the middle of a round floor, a sentry on every corner, and one more straight ahead under a
// sheet. One meter is one unit, the floor is at zero, and he stands at zero. The pod waits to the right, out of the picture until it is needed.

const WALL = -3.95, FAR = 10, DOWN = 0.74; // how far the camera is, and how steeply it looks down, in radians
const POD = { x: 2.95, z: -0.75, r: 0.53, open: 0.98 }, SEAT = V3(0.32, 0, 2.35), LIES = V3(0.35, 0, 0.3), BOARD = 0.1;
/** What has to be in the picture: during the tests, and for the packing. */
const TEST = [[-1.93, 0, 1.9], [1.93, 0, 1.9], [-1.9, 1.3, -1.5], [1.9, 1.3, -1.5], [0, 1.9, -2.75], [0, 0, 2.3]], PACK = [[-0.25, 0, 2.3], [3.75, 0, 2.3], [-0.2, 1.9, -2.75], [3.7, 2.1, -0.75]];
const DARK: Coat = { hex: 0x23272a, rough: 0.48, metal: 0.45, worn: 0.3 }, YELLOW: Coat = { hex: 0xe0b21c, rough: 0.5, metal: 0.15 }, STEEL: Coat = { hex: 0x98a1a4, rough: 0.3, metal: 0.85 }, BLUE: Coat = { hex: 0x2f78b4, rough: 0.45, metal: 0.2 }, CREAM: Coat = { hex: 0xeadfc2, rough: 0.7, metal: 0 };
function V3(x = 0, y = 0, z = 0) { return new T.Vector3(x, y, z); }
const Y = V3(0, 1, 0), M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), C = new T.Color();
const MARKS = 90, FIRE = 90, CHEST = 1.0;
/** How far from him each shield stops things. */
const STOPS = { ballistic: 0.56, directional: CURTAIN.r };

interface One { body: T.Group; person: Person; face: Face }
interface Stand { gun: RingGun; group: T.Group; yoke: T.Group; head: T.Group; yaw: number; pitch: number; kick: number }

export class ShieldRing {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(30, 1, 1, 60);
  readonly monitorCamera = new T.PerspectiveCamera(30, 0.82 / 0.56, 1, 60);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 160 };
  private size = { w: 1, h: 1 };
  private coat = coating(false);
  private stands: Stand[] = [];
  private rings: T.InstancedMesh; private closing: T.InstancedMesh; private lamps: T.InstancedMesh;
  private man: One; private mate: One;
  private slab: T.Mesh; private thrower: T.Mesh; private shield = new T.Group(); private curtain = new Curtain(COVERS.directional); private marks: T.InstancedMesh; private marked = 0;
  private arc!: T.Mesh; private arcs!: T.BufferGeometry[]; private glow = uniform(0); private scorch!: T.Mesh; private burnt = uniform(0); private wave!: T.Mesh; private ripple = uniform(0);
  private sheet!: T.Mesh; private rope!: T.Mesh; private rocket!: T.Mesh;
  private pod = new T.Group(); private door = new T.Group();
  private one: T.Mesh[] = []; private none: T.Mesh[] = [];
  private flash = new T.PointLight(0xffa040, 0, 12, 1.3);
  private puffs = new Puffs(150); private sparks: Bits; private scraps: Bits; private streaks = new Streaks(40); private fire = new Glows(FIRE + 30);
  private run: ParryRun | null = null; private last = 0; private jolt = 0; private banged = false; private gone = false; private crashed = false; private lettered = false; private shot = -1; private home = V3(); private push = 0; private since = 0;
  private held = { at: V3(), q: new T.Quaternion() };

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x050608); scene.fog = new T.Fog(0x0b0c0e, 15, 34);
    scene.environment = reflections(); scene.environmentIntensity = 0.5;
    scene.add(new T.HemisphereLight(0xb4c0d6, 0x4a3a2c, 0.62));
    const key = new T.DirectionalLight(0xffe2ba, 3.1); key.position.set(-3.4, 8.2, 4.6); key.target.position.set(0.9, 0.4, -0.2);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -4, right: 4.2, top: 3.6, bottom: -3.4, near: 2, far: 17 });
    const warm = new T.PointLight(0xffa850, 7, 6, 1.5); warm.position.set(-2.6, 2.4, -2.9);
    const cold = new T.PointLight(0x6fa8e0, 9, 7, 1.5); cold.position.set(3.4, 2.9, -2.4);
    this.flash.position.set(0, 1, -0.6); scene.add(key, key.target, warm, cold, this.flash);
    this.buildRoom(); this.buildFloorLights(); this.buildPod(); this.buildSheet();

    const guns = ringGuns();
    for (const kind of GUNS) {
      const gun = guns[kind], group = new T.Group(), yoke = new T.Group(), head = new T.Group(), put = (g: T.BufferGeometry, to: T.Object3D) => { const m = new T.Mesh(g, gun.paint ?? this.coat); m.castShadow = m.receiveShadow = true; to.add(m); };
      put(gun.foot, group); put(gun.yoke, yoke); put(gun.head, head); yoke.position.y = gun.up; yoke.add(head); group.add(yoke); scene.add(group); this.stands.push({ gun, group, yoke, head, yaw: 0, pitch: 0, kick: 0 });
    }
    const light = (most: number, g: T.BufferGeometry) => { const m = new T.InstancedMesh(g, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), most); m.frustumCulled = false; for (let i = 0; i < most; i++) { m.setMatrixAt(i, M.makeScale(0, 0, 0)); m.setColorAt(i, C.setRGB(0, 0, 0)); } scene.add(m); return m; };
    this.rings = light(5, new T.RingGeometry(0.72, 0.8, 56).rotateX(-Math.PI / 2)); this.closing = light(5, new T.RingGeometry(0.8, 0.84, 56).rotateX(-Math.PI / 2)); this.rings.renderOrder = this.closing.renderOrder = 2;
    this.lamps = new T.InstancedMesh(new T.SphereGeometry(0.055, 14, 10), new T.MeshBasicMaterial(), 5); this.lamps.frustumCulled = false; for (let i = 0; i < 5; i++) this.lamps.setColorAt(i, C.setRGB(0.2, 0.05, 0.03)); scene.add(this.lamps);

    this.slab = new T.Mesh(slab(), this.coat); this.thrower = new T.Mesh(thrower(), this.coat); for (const m of [this.slab, this.thrower]) { m.castShadow = m.receiveShadow = true; this.shield.add(m); } scene.add(this.shield);
    const dent = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), at = uv().sub(0.5).length().mul(2), ink = attribute<'vec4'>('ink', 'vec4'); dent.colorNode = ink.rgb.mul(smoothstep(0.5, 0.15, at).mul(1.0).add(0.1)); dent.opacityNode = smoothstep(1, 0.25, at).mul(ink.a);
    const spot = new T.PlaneGeometry(1, 1).rotateY(Math.PI); spot.setAttribute('ink', new T.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4)); this.marks = new T.InstancedMesh(spot, dent, MARKS); this.marks.frustumCulled = false; this.slab.add(this.marks);

    const one = (i: number, hair: number, tash: boolean, vest: boolean): One => { const person = new Person(i, vest), face = new Face(hair, tash, i % 4, 1.2), body = new T.Group(); person.head.add(face.group); body.rotation.order = 'YXZ'; body.add(person.body); scene.add(body); return { body, person, face }; };
    this.man = one(3, 0x8a4a20, true, false); this.mate = one(0, 0x17120f, false, true); this.man.body.add(this.curtain.mesh, this.arc);
    this.man.person.wear({ shirt: { hex: 0x8d9aa0, rough: 0.85 } } as never);
    const lit = (r: number, g: number, b: number) => new T.MeshBasicMaterial({ color: new T.Color(r, g, b) });
    this.sparks = new Bits(new T.BoxGeometry(0.012, 0.012, 0.06), lit(4, 2.1, 0.5), 110, (o, b) => { o.lookAt(b.x + b.vx, b.y + b.vy, b.z + b.vz); o.scale.multiplyScalar(Math.max(0, 1 - b.age / b.life)); });
    this.scraps = new Bits(new T.BoxGeometry(0.07, 0.012, 0.05), new T.MeshStandardMaterial({ color: 0x3a3d3f, metalness: 0.6, roughness: 0.5 }), 26, (o, b) => o.rotation.set(b.age * b.spin, b.age * b.spin * 0.7, b.spin)); this.scraps.mesh.castShadow = true;
    scene.add(this.sparks.mesh, this.scraps.mesh, this.puffs.mesh, this.streaks.mesh, this.fire.mesh);
  }

  private add(b: Batch, to: T.Object3D = this.scene, shade = true): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = shade; to.add(m); return m; }

  private buildRoom(): void {
    const b = new Batch(), wall: Coat = { hex: 0x4b5258, tile: 'wall', rough: 0.62, metal: 0.3, scale: 0.85 };
    b.add({ hex: 0x565f64, tile: 'floor', rough: 0.42, metal: 0.4, scale: 0.8 }, block(1, -0.05, 1.2, 13, 0.1, 10.4, 0));
    b.add(wall, block(1, 2.4, WALL - 0.1, 13, 4.9, 0.2, 0.01)); b.add(DARK, ...[-4.4, -2.2, 2.3, 5.2].map((x) => block(x, 2.4, WALL + 0.06, 0.22, 4.9, 0.16, 0.02)), block(1, 0.09, WALL + 0.04, 13, 0.18, 0.1, 0.01));
    // The round floor he stands on, with a line to each of them and a mark for his feet.
    b.add({ hex: 0x3c4347, tile: 'tread', rough: 0.5, metal: 0.5, scale: 0.5 }, drum([[0, 0.012], [1.16, 0.012], [1.17, 0.006], [1.17, 0]], 72)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.25 }, drum([[1.17, 0.002], [1.17, 0.013], [1.3, 0.013], [1.31, 0.002]], 72)); b.add({ ...CREAM, worn: 0 }, drum([[0.36, 0.0125], [0.36, 0.0145], [0.395, 0.0145], [0.395, 0.0125]], 48));
    SPOTS.forEach((s, i) => { const a = wayTo(i), d = Math.hypot(s.x, s.z); b.add({ ...CREAM, hex: 0xbfb591 }, block(0, 0.0135, -0.78, 0.035, 0.002, 0.6, 0).rotateY(-a)); b.add({ hex: 0x434a4f, tile: 'tread', rough: 0.55, metal: 0.4, scale: 0.5 }, drum([[0.66, 0], [0.66, 0.016], [0.64, 0.02], [0, 0.02]], 48).translate(s.x, 0, s.z)); b.add(DARK, rod([s.x - Math.sign(s.x || 1) * -0.55, 0, s.z - 0.45], [s.x + Math.sign(s.x || 1) * 0.55, 1.42, s.z - 0.45], 0.014, 8)); void d; });
    // What earlier tests have left on the wall, sand bags, and the shelf with the shields that did not make it.
    b.add({ hex: 0x17140f, rough: 1, metal: 0 }, ...Array.from({ length: 26 }, (_, i) => bare(new T.CircleGeometry(0.02 + 0.03 * chance(i), 10)).translate(-2 + 4 * chance(i + 50), 0.6 + 1.6 * chance(i + 80), WALL + 0.004)));
    for (let i = 0; i < 9; i++) for (let k = 0; k < 2; k++) b.add({ hex: [0x8a7a52, 0x7c6e4a, 0x94855c][(i + k) % 3], rough: 1, metal: 0, tile: 'cloth', scale: 0.2, worn: 0 }, ball(0.24, -3.3 + i * 0.4 + k * 0.2, 0.09 + k * 0.15, WALL + 0.38, 1, 0.42, 0.7, 14).rotateY(0));
    const rack = new Batch(); rack.add({ ...BLUE, hex: 0x33424c, worn: 1 }, plate([{ x: -0.3, y: 0 }, { x: 0.3, y: 0 }, { x: 0.3, y: 1.1 }, { x: 0.1, y: 1.2 }, { x: 0.02, y: 0.95 }, { x: -0.12, y: 1.15 }, { x: -0.3, y: 1.05 }], 0.04, 0, 0.008, [Array.from({ length: 9 }, (_, i) => { const a = (-i / 9) * Math.PI * 2, r = 0.11 + 0.035 * chance(i); return { x: 0.03 + Math.cos(a) * r, y: 0.55 + Math.sin(a) * r }; })]).rotateX(-0.2).translate(1.35, 0.03, WALL + 0.42)); this.add(rack);
    b.add(DARK, block(-1.15, 2.25, WALL + 0.05, 1.5, 0.86, 0.06, 0.02)); b.add(CREAM, block(-1.15, 2.25, WALL + 0.085, 1.42, 0.78, 0.02, 0.006));
    b.add({ ...YELLOW, tile: 'hazard', scale: 0.25 }, drum([[POD.r + 0.08, 0], [POD.r + 0.08, 0.012], [POD.r + 0.24, 0.012], [POD.r + 0.26, 0]], 48).translate(POD.x, 0, POD.z)); b.add({ hex: 0x070809, rough: 1, metal: 0 }, drum([[0, 0.008], [POD.r + 0.09, 0.008]], 40).translate(POD.x, 0, POD.z));
    b.add(DARK, ...[5.1, 5.75].flatMap((x) => [0.36, 1.06].map((y) => block(x, y, WALL + 0.5, 0.58, 0.66, 0.6, 0.03)))); b.add({ hex: 0xffcf8c, glow: 4 }, block(-3.3, 2.9, WALL + 0.12, 1.1, 0.06, 0.08, 0.01)); b.add({ hex: 0xbfe0ff, glow: 4 }, block(3.75, 3.1, WALL + 0.12, 1.6, 0.06, 0.08, 0.01));
    this.add(b);
  }

  private buildFloorLights(): void {
    const soft = (to: (m: T.MeshBasicNodeMaterial) => void, adds = true) => { const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, ...(adds ? { blending: T.AdditiveBlending } : {}) }); to(m); return m; };
    // How far around him the shield reaches, as light on the floor.
    const at = positionLocal.xz.length(); this.arcs = (['ballistic', 'directional'] as const).map((k) => { const half = COVERS[k]; return new T.RingGeometry(0.42, 1.14, 48, 1, Math.PI / 2 - half, 2 * half).rotateX(-Math.PI / 2).translate(0, 0.022, 0); });
    this.arc = new T.Mesh(this.arcs[0], soft((m) => { m.colorNode = vec3(0.2, 0.62, 1).mul(smoothstep(0.42, 1.14, at).pow(2).mul(0.5).add(smoothstep(1.1, 1.12, at).mul(0.9)).add(0.05)).mul(this.glow); })); this.arc.renderOrder = 1;
    this.scorch = new T.Mesh(new T.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2), soft((m) => { const q = uv().sub(0.5).mul(2), a = q.y.atan(q.x), r = q.length().add(a.mul(5).sin().mul(0.05)).add(a.mul(11).add(1).sin().mul(0.04)); m.colorNode = vec3(0.012, 0.01, 0.009); m.opacityNode = smoothstep(0.95, 0.15, r).mul(0.9).mul(this.burnt); }, false)); this.scorch.position.y = 0.024; this.scorch.renderOrder = 1;
    this.wave = new T.Mesh(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), soft((m) => { const r = uv().sub(0.5).length().mul(2); m.colorNode = vec3(0.5, 0.3, 0.14).mul(smoothstep(0.7, 0.95, r).mul(smoothstep(1, 0.96, r))).mul(this.ripple); })); this.wave.position.y = 0.03; this.wave.renderOrder = 3; this.scene.add(this.scorch, this.wave);
  }

  private buildSheet(): void {
    // Draped over something with a head and a wide foot: folds that get deeper toward the floor.
    const around_ = 72, steps = 22, pos: number[] = [], at = (i: number, j: number) => { const a = (i / around_) * Math.PI * 2, v = j / steps, y = 1.66 * (1 - v) * (1 - 0.06 * v), top = Math.min(1, v * 5), r = (0.4 * Math.sqrt(top) + 0.09 * smooth(0.15, 0.45, v) + 0.24 * smooth(0.4, 1, v)) * (1 + 0.16 * Math.max(0, Math.cos(4 * a)) * smooth(0.05, 0.3, v) * (1 - v * 0.6)), fold = smooth(0.15, 1, v) * (0.055 * Math.sin(a * 9 + 1.3 * Math.sin(a * 2)) + 0.03 * Math.sin(a * 17 + 2)); return [Math.cos(a) * (r + fold), Math.max(0.02, y + (v === 0 ? 0 : 0.02 * Math.sin(a * 3) * (1 - v)) + 0.03 * smooth(0.9, 1, v) * Math.sin(a * 9)), Math.sin(a) * (r + fold)]; };
    for (let j = 0; j < steps; j++) for (let i = 0; i < around_; i++) for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) pos.push(...at((i + di) % around_, j + dj));
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); // flat ones first, then the same ones shared
    const p = g.attributes.position, n = g.attributes.normal, sums = new Map<string, T.Vector3>(), key = (i: number) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; for (let i = 0; i < p.count; i++) { const k = key(i), s = sums.get(k) ?? V3(); s.add(S.fromBufferAttribute(n, i)); sums.set(k, s); } for (let i = 0; i < p.count; i++) { const s = sums.get(key(i))!; S.copy(s).normalize(); n.setXYZ(i, S.x, S.y, S.z); }
    const b = new Batch(); b.add({ hex: 0xd8d2c0, rough: 0.95, metal: 0, worn: 0 }, g); this.sheet = this.add(b); const on = this.sheet.geometry.attributes.across, c = this.sheet.geometry.attributes.position; for (let i = 0; i < on.count; i++) on.setXY(i, (c.getX(i) + 0.6 * c.getZ(i)) / 2, c.getY(i) / 2); this.sheet.receiveShadow = false; (this.sheet.material as T.Material).side = T.DoubleSide; // one way all around, or it shows where the pattern turns
    const r = new Batch(); r.add({ hex: 0x9a7f4e, rough: 1, metal: 0 }, rod([0, 0, 0], [0, 5, 0], 0.014, 8), ball(0.03, 0, 0.01, 0)); this.rope = this.add(r);
    this.rocket = new T.Mesh(rocketShape(), this.coat); this.scene.add(this.rocket);
  }

  private buildPod(): void {
    const b = new Batch(), { r, open } = POD, side = (steps: [number, number][]) => bare(new T.LatheGeometry(steps.map(([q, y]) => new T.Vector2(q, y)), 40, open, 2 * Math.PI - 2 * open)), shell: Coat = { hex: 0x667278, rough: 0.45, metal: 0.4, worn: 0.8 };
    b.add(shell, side([[r, 0.15], [r, 1.78]]), drum([[0, -2.4], [r, -2.4], [r, 0.15], [r - 0.03, 0.19], [0, 0.19]], 48), drum([[0, 1.72], [r - 0.03, 1.72], [r, 1.77], [r, 1.86], [r - 0.05, 1.95], [r - 0.2, 2.03], [0, 2.06]], 48)); b.add(BLUE, drum([[r + 0.001, 1.79], [r + 0.004, 1.795], [r + 0.004, 1.84], [r + 0.001, 1.845]], 48), drum([[r + 0.001, 0.05], [r + 0.004, 0.055], [r + 0.004, 0.11], [r + 0.001, 0.115]], 48)); b.add(STEEL, ...[-1, 1].map((s) => block(0, 0.96, r - 0.012, 0.03, 1.56, 0.05, 0.006).rotateY(s * open)));
    b.add({ hex: 0x2a3034, rough: 0.8, metal: 0.1, tile: 'cloth', scale: 0.16 }, block(0, 0.955, BOARD - 0.04, 0.98, 1.56, 0.08, 0.01)); b.add({ hex: 0xbfe0ff, glow: 2.2 }, block(0, 1.715, 0.3, 0.5, 0.012, 0.05, 0.003)); b.add(YELLOW, ...[-1, 1].map((s) => block(s * 0.34, 0.95, BOARD + 0.01, 0.04, 1.3, 0.03, 0.006)));
    this.add(b, this.pod); const d = new Batch(), front = (steps: [number, number][]) => bare(new T.LatheGeometry(steps.map(([q, y]) => new T.Vector2(q, y)), 30, -open - 0.05, 2 * open + 0.1));
    d.add({ ...shell, hex: 0x6f7b82 }, front([[r + 0.012, 0.16], [r + 0.016, 0.17], [r + 0.016, 1.75], [r + 0.012, 1.76]]), front([[r + 0.006, 1.76], [r + 0.006, 0.16]])); d.add(BLUE, front([[r + 0.017, 1.38], [r + 0.02, 1.385], [r + 0.02, 1.5], [r + 0.017, 1.505]])); this.add(d, this.door); this.pod.add(this.door); this.pod.position.set(POD.x, 0, POD.z); this.scene.add(this.pod);
  }

  private letter(): void {
    this.lettered = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z: number, to: T.Object3D = this.scene) => { const m = stencil(text, w, h, ink, 800); m.position.set(x, y, z); to.add(m); return m; };
    say('TESTERS LEFT', 1.3, 0.2, '#1a1710', -1.15, 2.5, WALL + 0.1); this.one.push(say('1', 0.5, 0.46, '#1f7a24', -1.15, 2.14, WALL + 0.1)); this.none.push(say('0', 0.5, 0.46, '#a3180c', -1.15, 2.14, WALL + 0.1));
    say('SHIELD', 0.5, 0.12, '#dfe6ea', 0, 1.2, POD.r + 0.03, this.door);
    const tag = say('SAVE FOR LAST', 0.66, 0.13, '#a3180c', 0, 0.9, 0.66, this.sheet); tag.rotation.set(-0.27, 0, 0.05);
  }

  resize(w: number, h: number): void { this.size = { w, h }; this.aim(); }
  private aimed = -1;
  private aim(): void {
    const { w, h } = this.size, { top, bottom } = this.clear, k = this.aimed < 0 ? 0 : this.aimed, tan = (pts: number[][], c: T.PerspectiveCamera) => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const q of pts) { S.fromArray(q).applyMatrix4(c.matrixWorldInverse); const x = S.x / -S.z, y = S.y / -S.z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, x1, y0, y1 }; };
    for (const [c, W, H, up, down] of [[this.camera, w, h, top, bottom], [this.monitorCamera, 82, 56, 0, 0]] as const) {
      // How each of the two views has to stand, and then somewhere between them.
      const views = [TEST, PACK].map((pts) => { const mid = V3((Math.min(...pts.map((q) => q[0])) + Math.max(...pts.map((q) => q[0]))) / 2, 0.6, 0); let scale = 1; for (let n = 0; n < 5; n++) { c.position.set(mid.x, mid.y + FAR * Math.sin(DOWN), mid.z + FAR * Math.cos(DOWN)); c.lookAt(mid); c.updateMatrixWorld(); const e = tan(pts, c), tall = H - up - down; scale = Math.min((W - 8) / (e.x1 - e.x0), tall / (e.y1 - e.y0)); const off = (e.y0 + e.y1) / 2 - (H / 2 - up - tall / 2) / scale; mid.y += off * FAR * Math.cos(DOWN); mid.z -= off * FAR * Math.sin(DOWN); mid.x += ((e.x0 + e.x1) / 2) * FAR; } return { mid, scale }; });
      const mid = views[0].mid.clone().lerp(views[1].mid, k), scale = views[0].scale * (views[1].scale / views[0].scale) ** k;
      c.aspect = W / H; c.fov = (Math.atan(H / 2 / scale) * 360) / Math.PI; c.position.set(mid.x, mid.y + FAR * Math.sin(DOWN), mid.z + FAR * Math.cos(DOWN)); c.lookAt(mid); c.updateProjectionMatrix(); c.updateMatrixWorld();
      if (c === this.camera) this.home.copy(c.position);
    }
  }
  private toPage(v: T.Vector3): Point { const p = v.clone().project(this.camera); return { x: ((p.x + 1) / 2) * this.size.w, y: ((1 - p.y) / 2) * this.size.h }; }
  /** Where a place is on the page: the foot and the head of whatever stands there. */
  spotOnPage(spot: number): Point { const s = SPOTS[spot]; return this.toPage(V3(s.x, 0.7, s.z)); }
  /** The sentry under a finger, with some room for a thumb, or -1. */
  spotAt(x: number, y: number): number {
    let best = -1, near = 64;
    SPOTS.forEach((s, i) => { const a = this.toPage(V3(s.x, 0.1, s.z)), b = this.toPage(V3(s.x, 1.25, s.z)), dx = b.x - a.x, dy = b.y - a.y, k = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy))), d = Math.hypot(x - a.x - dx * k, y - a.y - dy * k); if (d < near) { near = d; best = i; } });
    return best;
  }

  update(run: ParryRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time;
    if (run !== this.run) {
      this.run = run; this.last = t; this.jolt = this.push = 0; this.banged = this.gone = this.crashed = false; this.shot = -1; this.marked = 0; this.marks.count = 1; this.marks.setMatrixAt(0, M.makeScale(0, 0, 0)); this.marks.instanceMatrix.needsUpdate = true;
      this.puffs.clear(); this.sparks.clear(); this.scraps.clear(); this.curtain.forget(); this.flash.intensity = 0; this.man.person.soot(false); this.mate.person.soot(false); this.arc.geometry = this.arcs[run.shield === 'ballistic' ? 0 : 1];
      const mine = run.shield === 'ballistic'; this.slab.scale.setScalar(mine ? 1 : 0.0001); this.thrower.scale.setScalar(mine ? 0.0001 : 1); this.curtain.mesh.scale.setScalar(mine ? 0.0001 : 1);
      this.stands.forEach((s, i) => { const p = SPOTS[run.places[i]]; s.group.position.set(p.x, 0.02, p.z); s.yaw = this.toHim(i) + 0.9 * (i % 2 ? 1 : -1); s.pitch = -0.25; s.kick = 0; });
    }
    const step = Math.min(0.1, Math.max(0, t - this.last)), s = still ? 1 : t, since = this.since = run.since; this.last = t; void dt;
    const k = smooth(PICKED + 0.45, STOWED - 0.5, since); if (k !== this.aimed || this.dirtyAim()) { this.aimed = k; this.aim(); }
    this.streaks.clear(); this.fire.clear();
    this.poseMan(run, t, s, step); this.poseShield(run, t); this.poseMate(run, t, s); this.poseGuns(run, t, step, still); this.shoot(run, t, step); this.finish(run, t, step, still); this.posePod(since);
    this.streaks.done(); this.fire.done();
    this.flash.intensity *= Math.exp(-step * 6); this.jolt *= Math.exp(-step * 6); this.push *= Math.exp(-step * 9); this.curtain.update(step, still);
    this.puffs.update(step); this.sparks.update(step, 6, 0.02); this.scraps.update(step, 9, 0.02);
    if (since > CRASH) { this.flash.position.set(SEAT.x + 0.5, 2, SEAT.z + 1.1); this.flash.intensity = 5 * smooth(CRASH, CRASH + 0.5, since); }
    const shake = still ? 0 : this.jolt * 0.03; this.camera.position.set(this.home.x + shake * Math.sin(t * 91), this.home.y + shake * Math.sin(t * 77), this.home.z); this.camera.updateMatrixWorld();
  }
  private fit = '';
  private dirtyAim(): boolean { const now = `${this.clear.top},${this.clear.bottom}`; if (now === this.fit) return false; this.fit = now; return true; }
  private toHim(i: number): number { const p = SPOTS[this.run!.places[i]]; return Math.atan2(p.x, p.z); }

  /** Where a shot toward him ends: on the shield, or on him. */
  private stop(run: ParryRun, spot: number, up = CHEST): T.Vector3 { const a = wayTo(spot), r = run.covers(spot) ? STOPS[run.shield] : 0.17; return V3(Math.sin(a) * r, up, -Math.cos(a) * r).add(this.man.body.position); }
  private muzzle(i: number): T.Vector3 { const s = this.stands[i]; s.head.updateWorldMatrix(true, false); return s.head.localToWorld(s.gun.muzzle.clone()); }

  private poseMan(run: ParryRun, t: number, s: number, step: number): void {
    const { body, person: p, face } = this.man, since = this.since, { heading } = run; this.arc.scale.setScalar(since > 0 ? 0.001 : 1); this.glow.value = smooth(0.3, 1.1, t) * (since > 0 ? 0 : 1);
    if (since > 0) { // up, over, and down on the seat of his trousers
      const k = Math.min(1, since / CRASH), a = run.boomAt < Infinity ? k : 0;
      if (k < 1) { const turn = -a * (Math.PI * 2.5 + 0.0), mid = V3().lerp(SEAT, k); mid.y = 0.9 + 4 * 2.1 * k * (1 - k) - 0.7 * k * k; body.rotation.set(turn, -2.1 * k, 0.4 * Math.sin(k * 6)); body.position.copy(mid).sub(V3(0, 0.9 * (1 - 0.75 * k), 0).applyEuler(body.rotation)); p.slips(0.5 + 0.5 * k, s); p.head.rotation.set(0, 0, 0); face.set(1.2, 1); face.look(0, 0); return; }
      const q = since - CRASH, hop = 0.16 * Math.exp(-q * 6) * Math.abs(Math.sin(q * 15)); body.position.copy(SEAT); body.position.y = hop; body.rotation.set(0, Math.PI - 0.35, 0); p.pratfall(s); const dizzy = smooth(2.5, 1, q); face.set(0.25 + 0.3 * smooth(SHUT, SHUT + 0.3, since) * Math.abs(Math.sin(s * 9)) * smooth(SHUT + 1.9, SHUT + 1.5, since), 0.5, q < 0.5 ? 1 : 0); face.look(0.5 * Math.sin(s * 5) * dizzy, 0.3 * Math.cos(s * 5) * dizzy); return;
    }
    // Shots push him back, and what gets past the shield makes him hop.
    const hurt = t - run.hurtAt, ow = hurt < 0.75 ? 1 - hurt / 0.75 : 0, hots = run.hot, now = hots.find((h) => h.firing), next = hots.find((h) => !h.firing), last = t > run.sheetAt + LOCKS, calm = t < OPENS - 0.5 && !hots.length;
    void step; const back = this.push * 0.16, a = heading; body.position.set(-Math.sin(a) * back, ow * 0.17 * Math.abs(Math.sin(hurt * 12)), Math.cos(a) * back); body.rotation.set(0, -a, ow * 0.12 * Math.sin(hurt * 30));
    const firm = run.covers(now?.spot ?? run.facing) && now ? 1 : 0; p.guard(calm ? 0 : last ? 0.95 : 0.35 + 0.5 * firm, last ? 1 : now ? 0.8 : 0.25, s); p.bow(0.35 * ow, 0);
    // His eyes are on what comes next.
    const seen = next?.spot ?? now?.spot ?? (t > run.sheetAt ? SHEET : -1), to = seen >= 0 ? -around(a, wayTo(seen)) : calm || t < run.sheetAt ? 0.75 * Math.sin(s * 2.1) : 0; p.head.rotation.y = Math.max(-1.15, Math.min(1.15, to)); p.head.rotation.x += t > run.sheetAt && !last ? 0.12 : 0;
    face.set(ow > 0 ? 1.1 : last ? 0.5 : next && !run.covers(next.spot) ? 0.55 : 0.08, ow > 0 || last || next ? 1 : now ? -0.8 : 0.2, ow > 0.6 || (now && firm && !next) ? 1 : 0); face.look(Math.max(-0.4, Math.min(0.4, -to * 0.3)), 0);
  }

  private poseShield(run: ParryRun, t: number): void {
    const { shield, held } = this, since = this.since, { person: p, body } = this.man, mine = run.shield === 'ballistic';
    this.curtain.power.value = since > 0 ? smooth(0.25, 0, since) : smooth(0.25, 1.15, t);
    if (since <= 0) {
      body.updateMatrixWorld(true); const grip = V3(0, mine ? 1.0 : 1.1, mine ? -0.37 : -0.4); shield.position.copy(body.localToWorld(grip)); shield.quaternion.copy(body.quaternion); shield.updateMatrixWorld(true);
      for (const i of [0, 1]) p.clasp(i, shield.localToWorld(V3((i ? 1 : -1) * BAR, 0, 0)), V3(0, 1, 0).transformDirection(shield.matrixWorld), 0.5);
      held.at.copy(shield.position); held.q.copy(shield.quaternion); return;
    }
    // It goes straight up, comes down flat on its back, and slides a little.
    const flat = new T.Quaternion().setFromAxisAngle(Y, 0.5).multiply(new T.Quaternion().setFromAxisAngle(V3(1, 0, 0), Math.PI / 2)), low = V3(LIES.x, mine ? 0.17 : 0.16, LIES.z);
    if (since < PICKED) { const k = Math.min(1, since / 1.02), q = since - 1.02; shield.position.copy(held.at).lerp(low, k); shield.position.y += 4 * 1.5 * k * (1 - k) + (q > 0 ? 0.13 * Math.exp(-q * 7) * Math.abs(Math.sin(q * 13)) : 0); shield.quaternion.copy(held.q).slerp(flat, smooth(0.3, 1, k)); if (k < 1) shield.quaternion.premultiply(Q.setFromAxisAngle(V3(1, 0, 0.2).normalize(), 2 * Math.PI * 2 * k)); else shield.rotateX(0.1 * Math.exp(-q * 6) * Math.sin(q * 26)); return; }
    // Then in the hands of whoever came for it, and into the pod, with its front to you.
    const m = this.mate.body; m.updateMatrixWorld(true); const up = smooth(PICKED, PICKED + 0.45, since), carried = m.localToWorld(V3(0, mine ? 1.02 : 1.08, -0.36)), into = smooth(STOWED - 0.5, STOWED, since), home = V3(POD.x, mine ? 1.07 : 0.98, POD.z + BOARD + (mine ? 0.05 : 0.04)).add(V3(0, this.pod.position.y, 0)), faces = m.quaternion.clone().multiply(Q.setFromAxisAngle(Y, Math.PI * 0));
    shield.position.copy(low).lerp(carried, up).lerp(home, into); shield.quaternion.copy(flat).slerp(faces, up).slerp(new T.Quaternion().setFromAxisAngle(Y, Math.PI), into);
  }

  private poseMate(run: ParryRun, t: number, s: number): void {
    const { body, person: p, face } = this.mate, since = this.since, mine = run.shield === 'ballistic', come = smooth(FETCH - 0.35, PICKED - 0.3, since), go = smooth(PICKED + 0.5, STOWED - 0.55, since), from = V3(4.4, 0, 0.4), pick = V3(LIES.x + 0.62, 0, 0.25), stand = V3(POD.x - 0.02, 0, POD.z + 1.18); void t;
    body.visible = since > FETCH - 0.4; if (!body.visible) { body.position.set(4.4, 0, 0.4); return; }
    body.position.copy(from).lerp(pick, come).lerp(stand, go); if (go > 0) body.position.z = pick.z + (stand.z - pick.z) * smooth(0.3, 1, go);
    const left = Math.PI / 2, right = -Math.PI / 2, turned = smooth(PICKED + 0.3, PICKED + 0.6, since), last = smooth(STOWED - 0.85, STOWED - 0.5, since), out = smooth(STOWED + 0.05, STOWED + 0.45, since); body.rotation.set(0, left + (right - left) * -1 * 0 + (-Math.PI) * turned + (Math.PI / 2) * last, 0);
    if (out > 0) { body.position.x -= 0.78 * out; body.position.z += 0.1 * out; body.rotation.y = out * 3.0; if (out < 1) p.stroll(out * 3, false); else if (since > LEAVES + 0.25) p.rejoice(s); else p.stand(); p.head.rotation.y = 0; face.set(since > LEAVES ? 0.6 : 0.1, -0.6); face.look(0, 0); return; }
    const bend = smooth(PICKED - 0.35, PICKED - 0.05, since) * smooth(PICKED + 0.45, PICKED + 0.1, since);
    if (come < 1) p.stroll(come * 13, false); else if (bend > 0 || (go <= 0)) { p.wield(0, 1.15 * bend, 0, s); p.head.rotation.x = 0.1; } else p.stroll(go < 1 ? go * 9 : 0, true);
    face.set(since < PICKED + 0.2 && since > FETCH ? 0.3 + 0.3 * Math.abs(Math.sin(s * 9)) : 0.1, -0.4); face.look(0, 0);
    const grabs = smooth(PICKED - 0.2, PICKED, since); if (grabs > 0) { this.shield.updateMatrixWorld(true); body.updateMatrixWorld(true); for (const i of [0, 1]) p.clasp(i, this.shield.localToWorld(V3((i ? 1 : -1) * BAR, 0, 0)), V3(0, 1, 0).transformDirection(this.shield.matrixWorld), 0.5); } void mine;
  }

  private poseGuns(run: ParryRun, t: number, step: number, still: boolean): void {
    const hots = run.hot, since = this.since, aim = V3(), ease = 1 - Math.exp(-step * 11); this.rings.instanceColor!.needsUpdate = this.closing.instanceColor!.needsUpdate = this.lamps.instanceColor!.needsUpdate = true;
    this.stands.forEach((g, i) => {
      const spot = run.places[i], p = SPOTS[spot], hot = hots.find((h) => h.gun === i), last = i === SHEET, locks = last && t > run.sheetAt + LOCKS && since <= 0, lit = hot || locks, base = this.toHim(i);
      // The one that is lit looks at him. The others look around, and after the bang all of them look where he went.
      if (since > 0) aim.copy(SEAT).setY(0.5).lerp(V3(0, 2, 0), smooth(0.9, 0, since)); else aim.copy(this.man.body.position).setY(CHEST);
      const d = aim.sub(g.group.position), far = Math.hypot(d.x, d.z), yaw = Math.atan2(-d.x, -d.z), pitch = Math.atan2(d.y - g.gun.up, far), idle = still ? 0.6 : 0.75 + 0.28 * Math.sin(t * 0.9 + i * 1.7), side = i % 2 ? 1 : -1, slow = since > 0 ? 0.35 : 1;
      const wantYaw = lit || since > 0 ? yaw : last ? base : base + side * idle, wantPitch = lit || since > 0 ? pitch : last ? -0.2 : -0.22 + 0.06 * Math.sin(t * 1.3 + i); g.yaw += around(g.yaw, wantYaw) * ease * slow; g.pitch += (wantPitch - g.pitch) * ease * slow; g.kick *= Math.exp(-step * 20);
      const burst = hot?.firing && GUNS[i] !== 'laser' ? 0.012 * Math.sin(t * 90) : 0; g.yoke.rotation.y = g.yaw + burst; g.head.rotation.x = g.pitch; g.head.position.set(0, 0, 0).addScaledVector(V3(0, 0, 1).applyAxisAngle(V3(1, 0, 0), g.pitch), 0.13 * g.kick);
      const r = lit ? (hot?.firing ? 1 : 0.55 + 0.45 * Math.abs(Math.sin(t * 9))) : 0, red = hot?.firing || locks; C.setRGB(r * (red ? 1.5 : 1.1), r * (red ? 0.09 : 0.42), r * 0.02);
      this.rings.setMatrixAt(i, M.makeTranslation(p.x, 0.028, p.z)); this.rings.setColorAt(i, C); this.lamps.setMatrixAt(i, M.makeTranslation(p.x + Math.sign(p.x || 1) * 0.55, 1.45, p.z - 0.45)); this.lamps.setColorAt(i, lit ? C.multiplyScalar(3) : C.setRGB(0.16, 0.05, 0.03));
      const k = hot && !hot.firing ? 1.75 - 0.75 * hot.k : 0; this.closing.setMatrixAt(i, M.makeScale(k, 1, k).setPosition(p.x, 0.029, p.z)); this.closing.setColorAt(i, C.setRGB(0.8, 0.3, 0.02));
    });
    this.rings.instanceMatrix.needsUpdate = this.closing.instanceMatrix.needsUpdate = this.lamps.instanceMatrix.needsUpdate = true;
  }

  /** A mark on the slab where something hit it, or a wave through the light. */
  private struck(run: ParryRun, spot: number, at: T.Vector3, size: number, hard: number, ink: [number, number, number, number]): void {
    if (run.shield === 'directional') return this.curtain.struck(around(run.heading, wayTo(spot)), at.y, hard);
    const p = this.slab.worldToLocal(at.clone()), i = this.marked++ % MARKS; this.marks.setMatrixAt(i, M.makeScale(size, size, size).setPosition(Math.max(-SLAB.half + 0.05, Math.min(SLAB.half - 0.05, p.x)), Math.max(SLAB.low + 0.06, Math.min(p.x > 0.05 ? 0.2 : SLAB.high - 0.05, p.y)), SLAB.front - 0.006)); (this.marks.geometry.attributes.ink as T.InstancedBufferAttribute).setXYZW(i, ...ink); this.marks.geometry.attributes.ink.needsUpdate = true; this.marks.instanceMatrix.needsUpdate = true; this.marks.count = Math.min(MARKS, this.marked);
  }
  /** Sparks that fly back from where something hit. */
  private spray(at: T.Vector3, spot: number, n: number, v: number): void { const a = wayTo(spot), ox = Math.sin(a), oz = -Math.cos(a); for (let i = 0; i < n; i++) { const q = Math.random, side = (q() - 0.5) * 2.2, out = 0.25 + 0.5 * q(); this.sparks.add({ x: at.x, y: at.y, z: at.z, vx: (ox * out - oz * side) * v, vy: (q() * 1.3 - 0.25) * v, vz: (oz * out + ox * side) * v, life: 0.2 + 0.35 * q() }); } }

  private shoot(run: ParryRun, t: number, step: number): void {
    const eye = this.camera.position, facing = this.camera.quaternion, tick = Math.floor(t * 15), fresh = tick !== this.shot && step > 0; this.shot = tick;
    for (const h of run.hot) {
      if (!h.firing) continue; const kind = GUNS[h.gun], f = t - h.volley.fireAt; if (f > FIRES[kind]) continue;
      const from = this.muzzle(h.gun), covered = run.covers(h.spot), to = this.stop(run, h.spot), g = this.stands[h.gun], on = Math.min(1, (FIRES[kind] - f) * 8);
      if (kind === 'machinegun') {
        const jig = V3(0.34 * (chance(tick) - 0.5), 0.5 * (chance(tick + 9) - 0.5), 0), at = to.clone().add(jig.applyAxisAngle(Y, -wayTo(h.spot))), k = (t * 15) % 1; if (fresh) { g.kick = 0.5; this.push = Math.max(this.push, 0.25); this.spray(at, h.spot, 4, 2.6); if (covered) this.struck(run, h.spot, at, 0.055, 0.5, [0.75, 0.72, 0.66, 0.95]); }
        const a = from.clone().lerp(at, Math.max(0, k * 1.3 - 0.35)), b = from.clone().lerp(at, Math.min(1, k * 1.3 + 0.1)); this.streaks.add(a, b, 0.05, eye, 5, 3.2, 1.1); if (k < 0.5) this.fire.add(from, 0.42 + 0.14 * chance(tick), facing, 3.5, 2, 0.7); this.fire.add(at, 0.24, facing, 2.2 * (1 - k), 1.3 * (1 - k), 0.4 * (1 - k));
      } else if (kind === 'laser') {
        const sweep = V3(0.16 * Math.sin(f * 5.5), 0.24 * Math.cos(f * 4) - 0.05, 0).applyAxisAngle(Y, -wayTo(h.spot)), at = to.clone().add(sweep); this.streaks.add(from, at, 0.15 * on, eye, 2.6, 0.2, 0.08); this.streaks.add(from, at, 0.045 * on, eye, 5, 3, 2.4); this.fire.add(at, 0.45 + 0.08 * Math.sin(t * 70), facing, 3 * on, 0.7 * on, 0.25 * on); this.fire.add(from, 0.3, facing, 2, 0.35, 0.12); if (fresh) { this.spray(at, h.spot, 2, 1.8); if (covered) this.struck(run, h.spot, at, 0.085, 0.35, [0.3, 0.07, 0.02, 0.7]); }
      } else if (kind === 'flame') {
        const dir = to.clone().sub(from), far = dir.length(), a = wayTo(h.spot), side = V3(Math.cos(a), 0, Math.sin(a)), outward = V3(Math.sin(a), 0, -Math.cos(a)), lead = Math.min(1, f * 4);
        for (let i = 0; i < FIRE; i++) { const k = (t * 2.3 + i / FIRE) % 1, n = chance(i) - 0.5, m = chance(i + 200) - 0.5, v = Math.min(1, k / 0.55), w = Math.max(0, (k - 0.55) / 0.45), age = k * on; if (k > lead * 1.2) continue; const at = from.clone().addScaledVector(dir, v).addScaledVector(side, n * (0.05 + 0.34 * v) + Math.sign(n) * w * (0.45 + 0.5 * Math.abs(n))).addScaledVector(outward, w * 0.14); at.y += m * (0.05 + 0.3 * v) + w * (0.3 + 0.9 * m) + 0.08 * v * v; const heat = (1 - w) ** 1.4 * on; this.fire.add(at, 0.1 + 0.3 * v + 0.25 * w, facing, (1.5 - 0.5 * v) * heat, (0.62 - 0.32 * age) * heat, (0.2 - 0.15 * v) * heat); } void far;
        if (fresh) { this.push = Math.max(this.push, 0.3); this.flash.position.copy(to); this.flash.intensity = Math.max(this.flash.intensity, 7); if (covered) this.struck(run, h.spot, to.clone().add(V3((chance(tick) - 0.5) * 0.5, chance(tick + 3) * 0.9 - 0.5, 0).applyAxisAngle(Y, -a)), 0.3, 0.25, [0.02, 0.015, 0.01, 0.35]); if (tick % 2) this.puffs.add(to.x, to.y + 0.6, to.z, 0.2 * (chance(tick) - 0.5), 1.3, 0.34, 0.8, [0.06, 0.055, 0.05, 0.4]); }
      } else for (const r of ROUNDS) { // one heavy shell at a time
        const q = f - r, was = q - step; if (q >= 0 && was < 0) { g.kick = 1; this.push = covered ? 1.35 : 1.7; this.jolt = Math.max(this.jolt, 1.1); this.flash.position.copy(to); this.flash.intensity = 22; const at = to.clone(); at.y += 0.2 * (r - 0.38); this.spray(at, h.spot, 14, 4); if (covered) { this.struck(run, h.spot, at, 0.26, 1.5, [0.02, 0.02, 0.02, 0.9]); this.struck(run, h.spot, at, 0.1, 0, [0.8, 0.76, 0.7, 1]); } for (let i = 0; i < 7; i++) this.puffs.add(at.x, at.y, at.z, 2 * (chance(i) - 0.5), 1.2 * chance(i + 4), 0.3 + 0.2 * chance(i), 0.55, i < 3 ? [2.4, 1.3, 0.4, 0.8] : [0.3, 0.29, 0.27, 0.5], 1.5 * (chance(i + 8) - 0.5)); }
        if (q >= 0 && q < 0.09) { const k = 1 - q / 0.09; this.streaks.add(from, to, 0.13 * k, eye, 6 * k, 3.6 * k, 1.2 * k); this.fire.add(from, 0.9 * k, facing, 4 * k, 2.3 * k, 0.8 * k); this.fire.add(to, 1.1 * k, facing, 4 * k, 2.4 * k, 1 * k); }
      }
      if (!covered && fresh && kind !== 'machinegun') this.man.person.dirty(Math.min(0.75, 0.3 + 0.1 * run.volleys.filter((v) => v.hitAt.length).length));
    }
  }

  /** The sheet, the look it gives him, the rocket, and what is left. */
  private finish(run: ParryRun, t: number, step: number, still: boolean): void {
    const p = SPOTS[SHEET], off = t - run.sheetAt, k = Math.max(0, off - 0.15), lift = off > 0 ? 9.5 * k * k : 0, since = this.since, sway = still ? 0 : 1;
    const thin = 1 - 0.55 * smooth(0, 0.6, k); this.sheet.position.set(p.x, 0.02 + lift, p.z); this.sheet.scale.set(thin, 1 + 0.35 * smooth(0, 0.5, k), thin).multiplyScalar(lift > 6 ? 0.001 : 1); this.sheet.rotation.set(0, 0, 0.05 * sway * Math.sin(k * 11)); this.rope.position.set(p.x, 1.67 * this.sheet.scale.y + lift, p.z); this.rope.scale.setScalar(lift > 6 ? 0.001 : 1);
    if (off > 0.15 && off - step <= 0.15) for (let i = 0; i < 14; i++) this.puffs.add(p.x + (chance(i) - 0.5), 0.1 + 0.5 * chance(i + 2), p.z + 0.3, 1.4 * (chance(i + 5) - 0.5), 0.5 * chance(i), 0.45, 1, [0.5, 0.48, 0.42, 0.28], chance(i + 9));
    const g = this.stands[SHEET], from = this.muzzle(SHEET), a = wayTo(SHEET), goal = V3(Math.sin(a) * STOPS[run.shield], CHEST, -Math.cos(a) * STOPS[run.shield]);
    if (off > LOCKS && t < run.rocketAt) { const on = Math.sin(t * (10 + 14 * smooth(LOCKS, LOCKS + 1.5, off))) > -0.3 ? 1 : 0.25; this.streaks.add(from, goal, 0.035, this.camera.position, 3 * on, 0.15 * on, 0.1 * on); this.fire.add(goal, 0.22, this.camera.quaternion, 3 * on, 0.2 * on, 0.1 * on); }
    const fly = (t - run.rocketAt) / FLIES; this.rocket.scale.setScalar(fly > 0 && fly < 1 ? 1 : 0.001); this.rocket.position.copy(from).lerp(goal, Math.max(0, Math.min(1, fly * fly)));
    if (fly > 0 && fly - step / FLIES <= 0) { g.kick = 1.3; for (let i = 0; i < 12; i++) this.puffs.add(from.x, from.y, from.z - 0.2, 2.2 * (chance(i) - 0.5), chance(i + 3) - 0.2, 0.5, 1.1, [0.55, 0.54, 0.52, 0.5], -1.5 * chance(i + 7)); }
    if (fly > 0 && fly < 1) this.puffs.add(this.rocket.position.x, this.rocket.position.y, this.rocket.position.z - 0.25, 0, 0.1, 0.24, 0.7, [0.7, 0.68, 0.64, 0.6]);
    if (since >= 0 && !this.banged) {
      this.banged = true; this.jolt = still ? 1 : 5; this.flash.position.set(0, 1.1, -0.5); this.flash.intensity = still ? 30 : 95;
      for (let i = 0; i < 46; i++) { const q = chance(i) * Math.PI * 2, v = 1.4 + 4.2 * chance(i + 40), e = chance(i + 77), hot = i < 24; this.puffs.add(goal.x + 0.2 * Math.cos(q), goal.y * 0.9 + 0.2 * e, goal.z + 0.2 * Math.sin(q), Math.cos(q) * v * (1 - 0.6 * e), 0.4 + v * e, 0.55 + 0.8 * chance(i + 9), hot ? 0.4 + 0.35 * chance(i) : 1.4 + 1.2 * chance(i), hot ? [3.2, 1.1 + 0.8 * chance(i + 1), 0.18, 0.95] : [0.12, 0.11, 0.105, 0.6], Math.sin(q) * v * (1 - 0.6 * e)); }
      for (let i = 0; i < 60; i++) { const q = chance(i + 5) * Math.PI * 2, v = 2 + 5.5 * chance(i + 60), e = chance(i + 31); this.sparks.add({ x: goal.x, y: goal.y, z: goal.z, vx: Math.cos(q) * v, vy: v * e, vz: Math.sin(q) * v, life: 0.5 + 0.8 * chance(i + 8) }); }
      for (let i = 0; i < 20; i++) { const q = chance(i + 15) * Math.PI * 2, v = 1 + 2.6 * chance(i + 30); this.scraps.add({ x: goal.x, y: 0.5, z: goal.z, vx: Math.cos(q) * v, vy: 2 + 2.5 * chance(i), vz: Math.sin(q) * v, life: 8, size: 0.5 + 0.9 * chance(i + 2), spin: 9 + 8 * chance(i) }); }
      this.man.person.dirty(1); this.stands.forEach((s) => { s.pitch += 0.3; s.kick = 0.7; });
    }
    this.burnt.value = smooth(0, 0.1, since); this.ripple.value = since > 0 && !still ? Math.max(0, 1 - since / 0.55) : 0; const w = since > 0 ? 0.4 + 2.9 * Math.min(1, since / 0.55) : 0.001; this.wave.scale.set(w, 1, w);
    if (since > 0 && since < CRASH && step) { const m = this.man.body.position; this.puffs.add(m.x, m.y + 0.6, m.z, 0, 0.1, 0.5, 1.1, [0.16, 0.15, 0.14, 0.5]); }
    if (since > CRASH && !this.crashed) { this.crashed = true; this.jolt = Math.max(this.jolt, 1.6); for (let i = 0; i < 16; i++) { const q = (i / 16) * Math.PI * 2; this.puffs.add(SEAT.x, 0.08, SEAT.z, Math.cos(q) * 1.6, 0.25, 0.4, 0.9, [0.5, 0.47, 0.42, 0.4], Math.sin(q) * 1.6); } }
    if (since > CRASH && since < 8 && step && Math.floor(t * 7) !== Math.floor((t - step) * 7)) this.puffs.add(SEAT.x - 0.05, 0.95, SEAT.z - 0.05, 0.1 * (chance(Math.floor(t * 7)) - 0.5), 0.5, 0.2, 1.3, [0.3, 0.3, 0.3, 0.3]);
    for (const m of this.one) m.scale.setScalar(since > 0.3 ? 0.001 : 1); for (const m of this.none) m.scale.setScalar(since > 0.3 ? 1 : 0.001);
  }

  private posePod(since: number): void {
    const shuts = smooth(STOWED + 0.1, SHUT, since), leaves = Math.max(0, since - LEAVES); this.door.rotation.y = Math.PI * (1 - shuts); this.pod.position.y = -7 * leaves * leaves; this.pod.visible = leaves < 0.95; this.shield.visible = leaves < 0.95;
    if (leaves > 0 && !this.gone) { this.gone = true; this.jolt = 1.6; for (let i = 0; i < 26; i++) this.puffs.add(POD.x + (chance(i) - 0.5) * 1.2, 0.1, POD.z + 0.4 + 0.4 * chance(i + 3), (chance(i + 2) - 0.5) * 1.6, 0.5 + 1.2 * chance(i + 5), 0.5 + 0.6 * chance(i), 1.1 + 0.8 * chance(i + 7), [0.36, 0.35, 0.33, 0.45]); }
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const m of [this.curtain.mesh, this.slab, this.thrower, this.sheet, this.rope, this.rocket, this.wave, this.arc, ...this.one, ...this.none]) m.scale.setScalar(1); this.pod.visible = this.shield.visible = this.mate.body.visible = true; this.curtain.power.value = this.glow.value = this.burnt.value = this.ripple.value = 1; this.marks.count = 1; this.marks.setMatrixAt(0, M.makeScale(0.1, 0.1, 0.1).setPosition(0, 0, SLAB.front - 0.01)); this.marks.instanceMatrix.needsUpdate = true;
    for (const b of [this.sparks, this.scraps]) { b.add({ x: 0, y: 1, z: 1, vx: 1 }); b.update(0.01, 0); } this.puffs.add(0, 1, 0, 0, 0, 1, 1, [0.5, 0.5, 0.5, 0.5]); this.puffs.update(0.01); this.streaks.clear(); this.streaks.add(V3(0, 1, 0), V3(1, 1, 0), 0.1, this.camera.position, 1, 1, 1); this.streaks.done(); this.fire.clear(); this.fire.add(V3(0, 1, 0), 0.3, this.camera.quaternion, 1, 1, 1); this.fire.done(); this.run = null;
  }
}
