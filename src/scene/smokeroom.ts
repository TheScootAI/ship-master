import * as T from 'three/webgpu';
import { color, float, mix, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMES, LANDS, LOADS, RISES, TOLD, WRONG, type Filling, type Shell, type StashRun, type Web } from '../game/stash';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { Puffs, SHELL, Sheep, ShellModel, Spill, ball, bare, bend, chance, cobweb, dusty, fluffy, hearts, pants, plain, sock } from './fillings';
import { block, patches, stencil } from './gear';
import { LandingPicture } from './landing';
import { smooth } from './planet';

const FOV = 34;
const SHELF = { z: -1.15, low: 1.92, step: 1.09, wide: 0.66, size: 0.53 }; // two boards, four shells on each
const DESK = { top: 0.92, back: 0.36, front: 1.2, wide: 2.5 };
const TRAY = new T.Vector3(-0.19, 0.72, 1.95), BIG = 1.02; // where a shell lies while you look at it, and how much bigger it is there
const MOUTH = 0.82, INSIDE = 2.35; // where the gun starts, and how far a shell goes in
const CHEST = new T.Vector3(0.2, 1.2, 0.34); // the middle of the smoke officer's chest while he sleeps, for the cobwebs
const SCREEN = new T.Vector3(-0.8, 1.27, 0.7), TV = 0.88;
const GARY = { x: 0.2, z: -0.06, size: 1.12, head: 1.34 };
const DUST: [number, number, number] = [0.3, 0.26, 0.2];

const HOLD = 1.05; // how long we look at the gun after the shot
interface Shot { at: T.Vector3; w: number; h: number; pitch: number }
const SHOTS: Record<'wake' | 'hunt' | 'ready' | 'fire' | 'show', Shot> = {
  wake: { at: new T.Vector3(0.09, 1.2, 0.3), w: 1.62, h: 2.2, pitch: 0.06 },
  hunt: { at: new T.Vector3(0, 1.62, 0.3), w: 2.5, h: 3.9, pitch: 0.17 },
  ready: { at: new T.Vector3(0.14, 1.26, 0.5), w: 1.9, h: 2.25, pitch: 0.1 },
  fire: { at: new T.Vector3(0.5, 1.16, 0.7), w: 1.75, h: 2.3, pitch: 0.08 },
  show: { at: new T.Vector3(-0.79, 1.42, 0.7), w: 0.82, h: 1.35, pitch: 0.05 },
};

/** The smoke desk: nobody ever comes here. The smoke officer, everything he has kept, and a gun that has never been fired. */
export class SmokeRoom {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 1, 40);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 1, 40);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 170 };
  private size = { w: 1, h: 1 };
  private gary = new Person(1);
  private face = new Face(0xb9b4a6, true, 1, 1.75, 4);
  private beard: T.Mesh;
  private furs = [plain(0xb9b4a6), plain(0xf28cba)];
  private under = new Map<T.Mesh, { clean: T.Material; dusty: T.Material }>(); // what he looks like under the dust
  private webs: { mesh: T.Mesh; left: { value: number }; fade: { value: number } }[] = [];
  private shells = Array.from({ length: 8 }, (_, i) => new ShellModel(i));
  private tray = new T.Group();
  private button = new T.Group();
  private lamp = new T.MeshBasicMaterial();
  private spills: Partial<Record<Filling, Spill>> = {};
  private mess: Partial<Record<Filling, T.Object3D[]>> = {};
  private sheep = new Sheep();
  private puffs = new Puffs();
  private landing = new LandingPicture();
  private screen: T.Mesh;
  private sun = new T.SpotLight(0xffd9a0, 0, 12, 0.72, 0.6, 1.3);
  private fill = new T.HemisphereLight(0xb8c4cc, 0x4a3b28, 0.5);
  private red = new T.PointLight(0xff3020, 0, 3.4, 1.5);
  private glow = new T.PointLight(0xffb040, 0, 2.6, 1.4);
  private bang = new T.PointLight(0xffa04a, 0, 7, 1.2);
  private age = uniform(0);
  private lit = uniform(0);
  private run: StashRun | null = null;
  private view = { from: 'wake' as keyof typeof SHOTS, to: 'wake' as keyof typeof SHOTS, k: 1 };
  private jolt = 0;
  private seen = { rub: -9, webs: 0, up: false, went: 0, fired: false, land: false, shell: -1 };
  private painted = false;
  private turn = 0;

  constructor() {
    const { scene, sun } = this;
    scene.background = new T.Color(0x070605); scene.fog = new T.Fog(0x0c0a08, 9, 17);
    scene.environment = reflections(); scene.environmentIntensity = 0.42;
    sun.position.set(-0.75, 4.6, 3.6); sun.target.position.set(0, 1.25, -0.2);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3; sun.shadow.camera.near = 1; sun.shadow.camera.far = 9;
    const rim = new T.DirectionalLight(0x86b4d8, 0.9); rim.position.set(2.4, 3.6, -1.2); rim.target.position.set(0, 1.4, 0);
    this.red.position.set(-1.0, 1.75, 0.95); this.glow.position.set(-0.7, 1.35, 1.3); this.bang.position.set(0.75, 1, 1.9);
    scene.add(sun, sun.target, this.fill, rim, rim.target, this.red, this.glow, this.bang, this.puffs.mesh);

    this.beard = this.dressGary();
    this.screen = this.buildDesk();
    this.buildShelves();
    this.buildGun();
    for (const s of this.shells) scene.add(s.group);
    this.buildMess();
    this.buildWebs();
    this.buildMotes(); this.buildZs();
  }

  private add(g: T.BufferGeometry | T.BufferGeometry[], m: T.Material, to: T.Object3D = this.scene, shade = true): T.Mesh { const o = new T.Mesh(Array.isArray(g) ? mergeGeometries(g)! : g, m); o.castShadow = o.receiveShadow = shade; to.add(o); return o; }

  /** A gray beard down to his belt, brows to match, and glasses. Under all of it, somebody who has been ready for years. */
  private dressGary(): T.Mesh {
    const { gary, face, furs: [fur] } = this, { head } = gary;
    head.add(face.group); head.scale.setScalar(GARY.head);
    gary.body.position.set(GARY.x, 0, GARY.z); gary.body.rotation.y = Math.PI; gary.body.scale.setScalar(GARY.size);
    this.scene.add(gary.body);
    // The beard: long locks, side by side, that end in a point.
    const locks = Array.from({ length: 17 }, (_, i) => {
      const a = (i / 16 - 0.5) * 2, long = 0.35 - 0.17 * Math.abs(a) ** 1.6 + 0.03 * (chance(i) - 0.5), x = a * 0.082, z = -0.088 + 0.062 * a * a;
      return bend([[x, 0.052 + 0.02 * Math.abs(a), z + 0.012], [x * 1.12, 0.0 - long * 0.18, z - 0.026], [x * 0.95 + 0.01 * Math.sin(i * 2.1), -long * 0.58, z - 0.03], [x * 0.5 + 0.012 * Math.sin(i * 1.3), -long, z - 0.012 + 0.012 * chance(i + 2)]], 0.0205 - 0.004 * Math.abs(a), 7, 9);
    });
    const beard = this.add([...locks, ball(0.07, 0, -0.045, -0.07, 1.05, 1.5, 0.6), ball(0.04, 0, -0.17, -0.085, 1, 2, 0.7), ...[-1, 1].flatMap((s) => [ball(0.03, s * 0.086, 0.075, -0.03, 0.6, 1.5, 1), ball(0.034, s * 0.092, 0.125, 0.035, 0.62, 1.1, 1.1), ball(0.03, s * 0.088, 0.105, 0.07, 0.7, 1.2, 1)])], fur, head);
    this.add([-1, 1].flatMap((s) => [ball(0.0135, s * 0.03, 0.153, -0.105, 1.5, 0.8, 0.8), ball(0.0115, s * 0.05, 0.155, -0.098, 1.5, 0.8, 0.9), ball(0.008, s * 0.067, 0.151, -0.088, 1.4, 0.8, 0.9)]), fur, head);
    const rim = plain(0x2a1f14, 0.35), glasses = new T.Group();
    this.add([-1, 1].flatMap((s) => [bare(new T.TorusGeometry(0.031, 0.0042, 8, 26)).translate(s * 0.037, 0, 0), bend([[s * 0.068, 0.004, 0], [s * 0.095, 0.006, 0.03], [s * 0.1, 0.002, 0.1]], 0.0035, 6, 10)]).concat(bend([[-0.007, 0.004, 0], [0, 0.009, -0.003], [0.007, 0.004, 0]], 0.0036, 6, 6)), rim, glasses);
    const glass = new T.Mesh(mergeGeometries([-1, 1].map((s) => bare(new T.CircleGeometry(0.03, 22).rotateY(Math.PI)).translate(s * 0.037, 0, 0)))!, new T.MeshStandardMaterial({ color: 0xdfeefc, transparent: true, opacity: 0.12, roughness: 0.05, side: T.DoubleSide }));
    glasses.add(glass); glasses.position.set(0, 0.112, -0.117); head.add(glasses);
    gary.body.traverse((o) => { o.receiveShadow = true; });
    // The same man, under years of dust.
    const twins = new Map<T.Material, T.Material>();
    gary.body.traverse((o) => {
      if (!(o instanceof T.Mesh) || !(o.material instanceof T.MeshStandardMaterial) || o.userData.soot !== undefined || o === glass) return; // clothes and skin do it themselves
      const clean = o.material;
      if (!twins.has(clean)) twins.set(clean, dusty(clean.color.getHex(), { rough: 0.95, metal: 0, worn: 0 }, clean === fur ? 0.75 : 0.42));
      this.under.set(o, { clean, dusty: twins.get(clean)! });
    });
    return beard;
  }

  private buildDesk(): T.Mesh {
    const { scene } = this, wood = dusty(0x5a3d25, { rough: 0.7, metal: 0, worn: 0.1 }), dark = dusty(0x34393b, { rough: 0.5, metal: 0.5, worn: 0.7 }), tan = dusty(0x9a9382, { rough: 0.6, metal: 0.05, worn: 0.35 }, 0.2), { top, back, front, wide } = DESK, mid = (back + front) / 2;
    this.add([block(0, top - 0.035, mid, wide, 0.07, front - back, 0.018), block(0, 0.44, front - 0.06, wide - 0.1, 0.86, 0.05, 0.01), ...[-1, 1].map((s) => block(s * (wide / 2 - 0.09), 0.42, mid, 0.08, 0.84, front - back - 0.1, 0.012)), block(0, 0.835, front - 0.02, wide - 0.04, 0.045, 0.05, 0.01), block(0, 0.1, front - 0.02, wide - 0.04, 0.08, 0.05, 0.01)], wood);
    // The screen, from a time when screens were deep.
    const tv = new T.Group(); tv.position.copy(SCREEN); tv.rotation.set(-0.06, 0.12, 0); tv.scale.setScalar(TV); scene.add(tv);
    this.add([block(0, 0.345, 0, 0.86, 0.075, 0.12, 0.02), block(0, -0.33, 0, 0.86, 0.105, 0.12, 0.02), block(-0.395, 0, 0, 0.075, 0.68, 0.12, 0.02), block(0.395, 0, 0, 0.075, 0.68, 0.12, 0.02)], tan, tv);
    this.add([bare(new T.CylinderGeometry(0.5, 0.36, 0.34, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2).scale(1.15, 0.94, 1)).translate(0, 0, -0.22), block(0, -0.4, -0.12, 0.5, 0.08, 0.34, 0.015)], tan, tv);
    this.add([bare(new T.CylinderGeometry(0.018, 0.018, 0.03, 14).rotateX(Math.PI / 2)).translate(0.3, -0.33, 0.07), bare(new T.CylinderGeometry(0.018, 0.018, 0.03, 14).rotateX(Math.PI / 2)).translate(0.23, -0.33, 0.07)], dark, tv);
    const m = new T.MeshBasicNodeMaterial(), q = uv(), grime = patches(q.mul(vec2(1.3, 1))), dust = smoothstep(0.35, 0.9, grime.add(q.sub(0.5).length().mul(0.55))).mul(this.wiped.oneMinus()).mul(0.8);
    m.colorNode = mix(texture(this.landing.map, q).rgb.mul(1.5).mul(float(1).sub(q.sub(0.5).length().pow(2.6).mul(1.2))), vec3(0.16, 0.135, 0.1), dust);
    const screen = this.add(new T.PlaneGeometry(0.73, 0.574), m, tv, false); screen.position.set(0, 0.015, 0.045);

    // The button. It is very clean, compared to everything else.
    const b = this.button; b.position.set(0.7, top, 0.95); scene.add(b);
    this.add([bare(new T.CylinderGeometry(0.17, 0.19, 0.06, 32)).translate(0, 0.03, 0), bare(new T.TorusGeometry(0.125, 0.014, 8, 32).rotateX(Math.PI / 2)).translate(0, 0.062, 0)], plain(0xe0b21c, 0.5), b);
    this.cap = this.add([bare(new T.SphereGeometry(0.115, 30, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1)).translate(0, 0.05, 0), bare(new T.CylinderGeometry(0.115, 0.115, 0.05, 30)).translate(0, 0.03, 0)], new T.MeshStandardMaterial({ color: 0xd31912, roughness: 0.28, emissive: 0xff1a08, emissiveIntensity: 0 }), b);
    // The order lamp, a mug that he never finished, a bell, a plant, and the form for the orders.
    const post = plain(0x2a2d2e, 0.5, 0.5);
    this.add([bare(new T.CylinderGeometry(0.075, 0.085, 0.05, 20)).translate(-0.28, 0.4, -0.06), bare(new T.CylinderGeometry(0.062, 0.062, 0.03, 20)).translate(-0.28, 0.43, -0.06)], post, tv);
    this.add(ball(0.062, -0.28, 0.455, -0.06, 1, 1.3, 1), this.lamp, tv, false);
    const mug = dusty(0xe4dcc6, { rough: 0.5, metal: 0, worn: 0 }, 0.35);
    this.add([bare(new T.LatheGeometry([[0, 0], [0.05, 0], [0.056, 0.02], [0.056, 0.125], [0.049, 0.125], [0.047, 0.02], [0, 0.02]].map(([r, y]) => new T.Vector2(r, y)), 24)), bend([[0.05, 0.1, 0], [0.095, 0.095, 0], [0.095, 0.04, 0], [0.05, 0.03, 0]], 0.009)].map((g) => g.translate(0.27, top, 1.02)), mug);
    this.add([ball(0.055, 0.02, top + 0.012, 1.02, 1, 0.9, 1), bare(new T.CylinderGeometry(0.068, 0.072, 0.022, 24)).translate(0.02, top + 0.012, 1.02), ball(0.009, 0.02, top + 0.068, 1.02)], dusty(0xc49a3a, { rough: 0.3, metal: 0.9, worn: 0.2 }));
    const pot = dusty(0x8a4a2c, { rough: 0.9, metal: 0, worn: 0 }, 0.3), dead = dusty(0x5c4a2a, { rough: 1, metal: 0, worn: 0 }, 0.3);
    this.add(bare(new T.LatheGeometry([[0, 0], [0.055, 0], [0.078, 0.11], [0.085, 0.11], [0.085, 0.135], [0.07, 0.135], [0.066, 0.1], [0, 0.1]].map(([r, y]) => new T.Vector2(r, y)), 22)).translate(1.03, top, 0.66), pot);
    this.add(Array.from({ length: 7 }, (_, i) => { const a = i * 0.9, r = 0.1 + 0.09 * chance(i + 6), up = 0.22 + 0.2 * chance(i + 8); return bend([[1.03, top + 0.1, 0.66], [1.03 + Math.cos(a) * r * 0.4, top + up, 0.66 + Math.sin(a) * r * 0.3], [1.03 + Math.cos(a) * r * 1.3, top + up * 0.75, 0.66 + Math.sin(a) * r * 0.8]], 0.006, 5, 10); }), dead);
    return screen;
  }
  private cap!: T.Mesh;
  private wiped = uniform(0);

  private buildShelves(): void {
    const frame = dusty(0x3c4a4a, { rough: 0.6, metal: 0.4, worn: 0.7 }), board = dusty(0x55432d, { rough: 0.9, metal: 0, worn: 0.1 }), { z, low, step, wide } = SHELF, half = wide * 2 + 0.08, crates = [0x6a5136, 0x59603f, 0x59483a].map((c) => dusty(c, { rough: 0.9, metal: 0, worn: 0.2 }, 0.2));
    const wall = new T.MeshStandardNodeMaterial({ roughness: 0.95 }), p = positionWorld, stain = patches(vec2(p.x.mul(0.35), p.y.mul(0.22))), fine = patches(vec2(p.x.mul(1.7), p.y.mul(0.9))), seam = smoothstep(0.012, 0.004, p.x.div(0.62).fract().sub(0.5).abs().mul(0.62)).max(smoothstep(0.012, 0.004, p.y.add(0.3).div(1.5).fract().sub(0.5).abs().mul(1.5)));
    wall.colorNode = mix(mix(color(0x3d4643), color(0x2a2c26), stain), color(0x60543f), fine.mul(0.35)).mul(seam.mul(0.6).oneMinus());
    this.add(new T.PlaneGeometry(16, 10).translate(0, 3, z - 0.42), wall).castShadow = false;
    const ground = new T.MeshStandardNodeMaterial({ roughness: 0.9 }), f = positionWorld, tile = smoothstep(0.012, 0.004, f.x.div(0.8).fract().sub(0.5).abs().mul(0.8)).max(smoothstep(0.012, 0.004, f.z.div(0.8).fract().sub(0.5).abs().mul(0.8))), dirt = patches(vec2(f.x.mul(0.9), f.z.mul(1.3))).mul(0.5).add(patches(vec2(f.x.mul(3.1), f.z.mul(3.7))).mul(0.5));
    ground.colorNode = mix(color(0x23231f), color(0x4c4436), dirt.mul(0.55)).mul(tile.mul(0.65).oneMinus());
    const floor = this.add(new T.PlaneGeometry(16, 10).rotateX(-Math.PI / 2), ground); floor.castShadow = false;
    const uprights: T.BufferGeometry[] = [], boards: T.BufferGeometry[] = [];
    for (const s of [-1, 1]) for (const d of [-0.28, 0.26]) uprights.push(block(s * half, 2.2, z + d, 0.07, 4.6, 0.05, 0.01));
    for (const y of [0.55, 1.18, low, low + step, low + step * 2]) { boards.push(block(0, y - 0.025, z, half * 2, 0.045, 0.6, 0.01)); uprights.push(block(0, y - 0.035, z + 0.3, half * 2 + 0.07, 0.07, 0.025, 0.006)); }
    // A strip along the front, or they would roll.
    for (const y of [low, low + step]) uprights.push(bare(new T.CylinderGeometry(0.012, 0.012, half * 2, 8).rotateZ(Math.PI / 2)).translate(0, y + 0.16, z + 0.3));
    for (let x = -1; x <= 1; x += 2) uprights.push(bend([[x * half, low + step * 2 - 0.05, z - 0.3], [-x * half, low - 0.03, z - 0.3]], 0.012, 6, 3));
    this.add(uprights, frame); this.add(boards, board);
    // What else he has kept.
    const box = (x: number, y: number, w: number, h: number, d: number, m: T.Material) => this.add(block(0, h / 2, 0, w, h, d, 0.012), m).position.set(x, y, z + 0.04);
    box(-1.02, 1.18, 0.62, 0.4, 0.42, crates[0]); box(-0.32, 1.18, 0.56, 0.5, 0.42, crates[1]); box(0.4, 1.18, 0.66, 0.42, 0.42, crates[2]); box(1.06, 1.18, 0.5, 0.52, 0.42, crates[0]);
    box(-0.95, 0.55, 0.7, 0.5, 0.42, crates[2]); box(0.95, 0.55, 0.7, 0.5, 0.42, crates[1]);
    box(-0.86, low + step * 2, 0.7, 0.34, 0.42, crates[1]); box(0.02, low + step * 2, 0.6, 0.42, 0.42, crates[0]); box(0.85, low + step * 2, 0.7, 0.3, 0.42, crates[2]);
    for (let i = 0; i < 5; i++) this.add(bare(new T.CylinderGeometry(0.055, 0.055, 0.5, 14, 1).rotateX(Math.PI / 2)).translate(-1.05 + i * 0.12 + (i > 3 ? -0.3 : 0), low + step * 2 + 0.4 + (i > 3 ? 0.1 : 0), z + 0.02), dusty(0xcfc3a0, { rough: 0.95, metal: 0, worn: 0 }, 0.2)); // plans for the big day
  }

  private buildGun(): void {
    const steel = dusty(0x7f8886, { rough: 0.4, metal: 0.75, worn: 0.5 }, 0.06), dark = dusty(0x2c3132, { rough: 0.5, metal: 0.5, worn: 0.7 }, 0.06), yellow = plain(0xd3a11c, 0.6), R = SHELL.r * BIG, { tray } = this;
    // A ring as thick as your arm, open to the left. The inside is black.
    const ring = (steps: number[][]) => bare(new T.LatheGeometry(steps.map(([x, r]) => new T.Vector2(r, x)), 56).rotateZ(-Math.PI / 2));
    const gun = new T.Group();
    this.add([ring([[0, R + 0.03], [0, R + 0.2], [0.05, R + 0.24], [0.22, R + 0.24], [0.25, R + 0.2], [0.5, R + 0.2], [0.53, R + 0.26], [1.2, R + 0.26]])], steel, gun);
    this.add(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return bare(new T.CylinderGeometry(0.024, 0.024, 0.03, 6).rotateZ(Math.PI / 2)).translate(-0.01, Math.sin(a) * (R + 0.115), Math.cos(a) * (R + 0.115)); }), dark, gun);
    this.add(ring([[0.27, R + 0.215], [0.48, R + 0.215]]), yellow, gun);
    const hole = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }); hole.colorNode = vec3(0.012, 0.011, 0.01).add(vec3(6, 2, 0.4).mul(this.hot));
    this.add(ring([[0.01, R + 0.032], [2.4, R + 0.032], [2.4, 0]]), hole, gun, false);
    this.add([bend([[0.36, R + 0.2, 0.1], [0.3, R + 0.46, 0.16], [0.12, R + 0.6, 0.2]], 0.024, 10, 16), ball(0.055, 0.1, R + 0.61, 0.2)], dark, gun);
    gun.position.set(MOUTH, 0, 0);
    // The cradle: two rails and two saddles, low enough to leave the label alone.
    const rails = [-1, 1].map((s) => bare(new T.CylinderGeometry(0.032, 0.032, 2.3, 14).rotateZ(Math.PI / 2)).translate(-0.12, -R * 0.86, s * R * 0.62));
    const saddle = (x: number) => { const n = 14, out = Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI + 0.86 + ((Math.PI - 1.72) * i) / n; return { x: Math.cos(a) * (R + 0.012), y: Math.sin(a) * (R + 0.012) }; }); return bare(new T.ExtrudeGeometry(new T.Shape([...out, { x: R * 0.98, y: -R * 0.72 }, { x: R * 0.8, y: -R * 1.32 }, { x: -R * 0.8, y: -R * 1.32 }, { x: -R * 0.98, y: -R * 0.72 }].map((q) => new T.Vector2(q.x, q.y))), { depth: 0.09, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 }).rotateY(Math.PI / 2)).translate(x, 0, 0); };
    this.add(rails, steel, tray); this.add([saddle(-0.98), saddle(0.66), block(-0.1, -R * 1.5, 0, 2.5, 0.14, R * 1.8, 0.02)], dark, tray);
    tray.add(gun); tray.position.copy(TRAY); this.scene.add(tray);
    gun.position.x = MOUTH - TRAY.x;
  }
  private hot = uniform(0);

  /** What stays behind after the wrong one. It is only there once it has happened. */
  private buildMess(): void {
    const { gary: { head }, scene, screen } = this, { top } = DESK, from = new T.Vector3(MOUTH - 0.05, TRAY.y + 0.05, TRAY.z - 0.15);
    for (const w of WRONG) { const s = this.spills[w] = new Spill(w, from); scene.add(...s.meshes); }
    const tv = screen.parent!, keep = (what: Filling, ...o: T.Object3D[]) => { (this.mess[what] ??= []).push(...o); for (const q of o) q.visible = false; };
    const group = (to: T.Object3D) => { const g = new T.Group(); to.add(g); return g; };
    // A party hat over the cap, and what fell on the desk.
    const party = group(head), stripes = [0xe8402a, 0xf0c42a, 0x2f7fd0, 0xe667a8];
    party.position.set(0.02, 0.215, 0); party.rotation.z = -0.14;
    for (let i = 0; i < 4; i++) this.add(bare(new T.CylinderGeometry(0.075 - (i + 1) * 0.0175, 0.075 - i * 0.0175, 0.05, 24)).translate(0, 0.025 + i * 0.05, 0), plain(stripes[i], 0.6), party);
    this.add(ball(0.022, 0, 0.205, 0), plain(0xffffff, 0.9), party);
    const bits = group(scene); for (const [i, c] of [...stripes, 0x4cb048].entries()) this.add(Array.from({ length: 13 }, (_, k) => bare(new T.PlaneGeometry(0.05, 0.032).rotateX(-Math.PI / 2 + 0.2 * (chance(k + i) - 0.5)).rotateY(k * 2 + i)).translate((chance(k * 3 + i * 7) - 0.4) * 2, top + 0.006 + 0.004 * chance(k), DESK.back + 0.1 + chance(k * 5 + i * 3) * 0.7)), plain(c, 0.7), bits);
    keep('party', party, bits);
    // Popcorn.
    const pop = plain(0xfff0c4, 0.85), kernel = (x: number, y: number, z: number, n: number, r = 0.021) => [0, 1, 2, 3].map((k) => ball(r * (0.8 + 0.4 * chance(n + k)), x + (chance(n + k * 0.3) - 0.5) * r * 2.2, y + chance(n + k * 0.7) * r * 1.4, z + (chance(n + k * 0.9) - 0.5) * r * 2.2, 1, 1, 1, 7));
    const heap = group(scene); this.add(Array.from({ length: 44 }, (_, i) => { const r = 0.3 * Math.sqrt(chance(i + 0.2)), a = i * 2.4; return kernel(0.34 + Math.cos(a) * r * 1.3, top + 0.012 + Math.max(0, 0.11 - r * 0.42), 0.8 + Math.sin(a) * r * 0.75, i); }).flat(), pop, heap);
    const cap = group(head); this.add(Array.from({ length: 9 }, (_, i) => { const a = i * 0.7 + 3.3; return kernel(Math.cos(a) * 0.088, 0.222 + 0.008 * (i % 2), Math.sin(a) * 0.092 - 0.01, i + 60, 0.014); }).flat(), pop, cap);
    keep('popcorn', heap, cap);
    // Laundry: a sock on his head, and somebody's underpants on the screen.
    const odd = group(head); this.add(sock().scale(0.66, 0.66, 0.8).rotateZ(-0.12).rotateY(-0.62).translate(0.07, 0.178, -0.098), plain(0xc42f1f), odd);
    const under = group(tv); this.add(pants(), plain(0xb9b19c), under); this.add(hearts(), plain(0xb3261a), under); under.position.set(0.25, 0.2, 0.15); under.rotation.set(0.06, 0, -0.16); under.scale.setScalar(1.05);
    const more = group(scene); this.add(sock().rotateX(-Math.PI / 2).rotateY(0.6).translate(0.36, top + 0.03, 0.78), plain(0x3f6f9e), more); this.add(pants().rotateX(-Math.PI / 2).rotateY(-0.4).translate(0.0, top + 0.03, 0.74), plain(0xe7a7b8), more);
    keep('laundry', odd, under, more);
    // Soup: noodles over the cap, and the rest everywhere.
    const noodles = group(head), dough = plain(0xf0d684, 0.35), soup = plain(0xd9560f, 0.12);
    this.add([ball(0.085, 0.01, 0.216, -0.01, 1.05, 0.3, 1.1), ...[-0.085, -0.05, 0.03, 0.075, 0.098].map((x, i) => ball(0.014, x, 0.185 - 0.02 * chance(i), -0.09 + 0.05 * (i % 2 ? 0 : 1) * Math.abs(x) * 8, 1, 2.4, 1))], soup, noodles);
    this.add(Array.from({ length: 11 }, (_, i) => { const a = i * 1.7, x = (chance(i) - 0.5) * 0.15; return i < 6 ? bend([[x, 0.236, 0.05], [x + 0.03, 0.247, -0.03], [x * 1.3 + 0.01, 0.222, -0.105], [x * 1.35, 0.16 - 0.05 * chance(i + 4), -0.13]], 0.0062, 6, 16) : bend([[Math.cos(a) * 0.07, 0.24, Math.sin(a) * 0.07], [0, 0.252, 0.01 * i - 0.08], [-Math.cos(a) * 0.08, 0.236, -Math.sin(a) * 0.05]], 0.0062, 6, 12); }), dough, noodles);
    const pool = group(scene); this.add([[0.3, 0.8, 0.2], [0.14, 0.95, 0.11], [0.52, 0.72, 0.09], [-0.12, 0.7, 0.07], [0.42, 1.0, 0.06], [0.05, 0.62, 0.05]].map(([x, z, r]) => ball(r, x, top, z, 1.25, 0.09, 0.9, 22)), soup, pool);
    this.add(Array.from({ length: 5 }, (_, i) => bend([[0.16 + i * 0.05, top + 0.02, 0.7 + 0.05 * i], [0.24 + i * 0.05, top + 0.022, 0.78], [0.3 + i * 0.04, top + 0.02, 0.72 + 0.04 * i], [0.4 + i * 0.02, top + 0.02, 0.84]], 0.0075, 6, 18)), dough, pool);
    keep('soup', noodles, pool);
    // The sheep stays.
    this.sheep.group.position.set(0.36, top, 0.72); this.sheep.group.rotation.y = -0.35; this.sheep.group.scale.setScalar(0.86); scene.add(this.sheep.group);
    keep('sheep', this.sheep.group);
    // Cotton candy: the beard was in the way.
    const fluff = group(head), pink = fluffy(0xffa3cb); this.add([ball(0.06, 0.03, 0.235, -0.02, 1.2, 0.7, 1), ball(0.042, -0.05, 0.226, 0.01), ball(0.04, 0.0, 0.265, 0.0), ball(0.032, 0.09, 0.215, 0.02)], pink, fluff);
    const blob = group(scene); this.add([[0.3, 0.82, 0.1], [0.42, 0.76, 0.075], [0.2, 0.76, 0.07], [0.34, 0.7, 0.08], [-0.05, 0.92, 0.05]].map(([x, z, r]) => ball(r, x, top + r * 0.5, z, 1.1, 0.8, 1)), pink, blob);
    keep('candy', fluff, blob);
  }

  private web(seed: number, left = uniform(1), fade = uniform(1), ink = 0.62): T.MeshBasicNodeMaterial {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, fog: false }), q = uv(), nth = uniform(seed), torn = patches(q.mul(0.9).add(nth.mul(0.31))).mul(0.65).add(patches(q.mul(2.3).add(nth.mul(0.17))).mul(0.35));
    m.colorNode = vec3(1, 0.96, 0.86).mul(uniform(ink)).mul(this.lit.mul(0.5).add(0.7));
    m.opacityNode = texture(cobweb(seed), q).a.mul(smoothstep(-0.02, 0.1, torn.add(left.mul(1.3)).sub(1.02))).mul(fade);
    return m;
  }
  private buildWebs(): void {
    for (let i = 0; i < 5; i++) {
      const left = uniform(1), fade = uniform(1), mesh = new T.Mesh(new T.PlaneGeometry(2.3, 2.3), this.web(i + 1, left, fade, 0.8));
      mesh.renderOrder = 4; this.scene.add(mesh); this.webs.push({ mesh, left, fade });
    }
    // The ones that nobody will ever remove.
    const { low, step, wide, z } = SHELF, half = wide * 2, put = (seed: number, x: number, y: number, d: number, size: number, turn: number, lean = 0) => { const o = new T.Mesh(new T.PlaneGeometry(size, size), this.web(seed, undefined, undefined, 0.42)); o.position.set(x, y, d); o.rotation.set(0, turn, lean); o.renderOrder = 3; this.scene.add(o); };
    put(11, -half + 0.12, low + step * 2 - 0.18, z + 0.3, 0.75, 0.2); put(12, half - 0.05, low + step - 0.2, z + 0.3, 0.6, -0.2, 1); put(13, half - 0.14, low + step * 2 + 0.3, z + 0.2, 0.9, 0, 2); put(14, -half, low - 0.2, z + 0.32, 0.6, 0.3, 2.4); put(15, 1.12, DESK.top + 0.32, 0.5, 0.42, -0.4, 0.4);
  }

  /** He snores: letters that rise from under the cobwebs, and get bigger. */
  private buildZs(): void {
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 96;
    g.font = '900 88px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#15120c'; g.fillStyle = '#fff3d0'; g.strokeText('z', 48, 42); g.fillText('z', 48, 42);
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace;
    for (let i = 0; i < 3; i++) { const o = new T.Mesh(new T.PlaneGeometry(0.2, 0.2), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false })); o.renderOrder = 5; this.scene.add(o); this.zs.push(o); }
  }
  private zs: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[] = [];
  private poseZs(run: StashRun, still: boolean): void {
    this.zs.forEach((o, i) => {
      const k = still ? 0.25 + i * 0.25 : (run.time / 3.7 + i / 3) % 1;
      o.visible = run.asleep && (run.phase !== 'wake' || run.time > 0.4); if (!o.visible) return;
      o.position.set(GARY.x + 0.2 + 0.3 * k + 0.03 * Math.sin(k * 11), 1.62 + 0.42 * k, CHEST.z + 0.1); o.rotation.z = 0.22 * Math.sin(k * 8 + i); o.scale.setScalar(0.45 + 0.75 * k); o.material.opacity = Math.min(1, k * 6) * Math.min(1, (1 - k) * 4);
    });
  }

  /** Dust in the light. */
  private buildMotes(): void {
    const n = 70, m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), g = new T.PlaneGeometry(1, 1), mesh = new T.InstancedMesh(g, m, n), at = new T.Matrix4();
    m.colorNode = vec3(1, 0.86, 0.6).mul(smoothstep(0.5, 0.05, uv().sub(0.5).length())).mul(0.5).mul(this.lit);
    for (let i = 0; i < n; i++) { const s = 0.007 + 0.011 * chance(i + 0.9); mesh.setMatrixAt(i, at.makeScale(s, s, s).setPosition((chance(i) - 0.5) * 2.8, 0.7 + chance(i + 0.3) * 3.2, -0.6 + chance(i + 0.6) * 2.6)); }
    mesh.frustumCulled = false; mesh.renderOrder = 6; this.scene.add(mesh); this.motes = mesh;
  }
  private motes!: T.InstancedMesh;

  resize(w: number, h: number): void { this.size = { w, h }; }
  private place(c: T.PerspectiveCamera, a: number, open: number, slide: number, dx: number, dy: number): void {
    const half = Math.tan((FOV * Math.PI) / 360), { from, to, k } = this.view, A = SHOTS[from], B = SHOTS[to], e = k * k * (3 - 2 * k), fit = (s: Shot) => Math.max(s.h / 2 / (half * open), s.w / 2 / (half * a)), far = fit(A) + (fit(B) - fit(A)) * e, pitch = A.pitch + (B.pitch - A.pitch) * e;
    const at = A.at.clone().lerp(B.at, e); at.y -= slide * 2 * half * far;
    if (c.aspect !== a) { c.aspect = a; c.updateProjectionMatrix(); }
    c.position.set(at.x + dx, at.y + Math.sin(pitch) * far + dy, at.z + Math.cos(pitch) * far); c.lookAt(at.x + dx * 0.5, at.y, at.z); c.updateMatrixWorld();
  }
  private look(dx: number, dy: number): void {
    const { w, h } = this.size, { top, bottom } = this.clear;
    this.place(this.camera, w / h, Math.max(0.3, (h - top - bottom) / h), (bottom - top) / 2 / h, dx, dy);
    this.place(this.monitorCamera, 0.82 / 0.56, 1, 0, 0, 0);
  }

  private puff(n: number, at: T.Vector3, wide: number, push: number, size: number, life: number, ink = DUST, alpha = 0.6): void {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * wide; this.puffs.add(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r, at.z + (Math.random() - 0.3) * 0.2, Math.cos(a) * push * Math.random(), Math.sin(a) * push * Math.random() + push * 0.25, size * (0.6 + 0.8 * Math.random()), life * (0.6 + 0.6 * Math.random()), [ink[0], ink[1], ink[2], alpha]); }
  }

  update(run: StashRun, dt: number, still: boolean): void {
    if (!this.painted) { this.painted = true; this.paint(); } // by now the lettering is there
    if (run !== this.run) {
      this.run = run; this.jolt = 0; this.turn = 0; this.view = { from: 'wake', to: 'wake', k: 1 };
      this.seen = { rub: run.rubbed.at, webs: 0, up: false, went: 0, fired: false, land: false, shell: -1 }; this.puffs.clear();
    }
    const t = run.time;
    this.age.value += still ? 0 : dt;
    this.aim(run, dt, still);
    this.notice(run);
    this.poseGary(run, dt, still);
    this.poseWebs(run); this.poseZs(run, still);
    this.poseShells(run, still);
    this.poseMess(run, still);
    this.puffs.update(dt);
    if (!still) this.motes.position.set(0.05 * Math.sin(this.age.value * 0.21), 0.09 * Math.sin(this.age.value * 0.13), 0);
    this.landing.draw(run);
    // Light: somebody turns the lamp on again, and it needs a moment.
    const up = run.phase === 'wake' || run.asleep ? -9 : t - this.woke(run), on = up < 0.55 ? 0 : up < 0.62 ? 1 : up < 0.85 ? 0.15 : up < 0.92 ? 0.9 : up < 1.05 ? 0.3 : 1, k = 1 - Math.exp(-dt * 26);
    this.lit.value += (on - this.lit.value) * (dt ? k : 1);
    const l = this.lit.value, show = this.view.to === 'show' ? this.view.k : this.view.from === 'show' ? 1 - this.view.k : 0;
    this.sun.intensity = (10 + 28 * l) * (1 - 0.6 * show); this.fill.intensity = (0.5 + 0.75 * l) * (1 - 0.45 * show); this.glow.intensity = 0.7 + 1.1 * l + 1.6 * show; this.wiped.value = smooth(0.2, 1, up);
    const ready = run.phase === 'ready', blink = !run.asleep && run.fired === null ? 0.5 + 0.5 * Math.sin(t * 7) : run.phase === 'wake' ? +(t % 1.6 < 0.14) : 0;
    this.lamp.color.setRGB(0.25 + 5 * blink, 0.03 + 0.35 * blink, 0.02 + 0.2 * blink); this.red.intensity = 2.4 * blink * (1 - show);
    const c = this.cap.material as T.MeshStandardMaterial, pushed = run.flown >= 0 && run.flown < 0.5; c.emissiveIntensity = ready ? 0.35 + 0.9 * (0.5 + 0.5 * Math.sin(t * 8)) : 0; this.cap.position.y = pushed ? -0.03 : 0;
    this.jolt *= Math.exp(-dt * 6);
    const s = still ? 0 : this.jolt * 0.035;
    this.look(s * Math.sin(t * 83), s * Math.sin(t * 97));
  }
  private woke(run: StashRun): number { return Math.max(...run.webs.map((w) => w.goneAt ?? 0)); }

  private aim(run: StashRun, dt: number, still: boolean): void {
    const { phase, flown } = run, to: keyof typeof SHOTS = run.fired ? (flown < HOLD ? 'fire' : 'show') : phase === 'wake' || phase === 'away' ? 'wake' : phase === 'rise' ? (run.time - run.phaseAt < RISES - 0.9 ? 'wake' : 'hunt') : phase === 'ready' ? 'ready' : 'hunt';
    if (to !== this.view.to) this.view = { from: this.view.to, to, k: 0 };
    this.view.k = still ? 1 : Math.min(1, this.view.k + dt / (to === 'fire' ? 0.22 : 0.85));
  }

  /** Things that happen once: dust, bangs and the smoke of the gun. */
  private notice(run: StashRun): void {
    const { seen } = this, t = run.time;
    if (run.rubbed.at > seen.rub) {
      seen.rub = run.rubbed.at;
      if (run.phase === 'wake' || run.phase === 'rise') this.puff(2, new T.Vector3(CHEST.x + run.rubbed.x, CHEST.y + run.rubbed.y, CHEST.z + 0.1), 0.05, 0.35, 0.16, 0.7, DUST, 0.4);
      else this.puff(2, new T.Vector3(TRAY.x + run.rubbed.x * BIG, TRAY.y + run.rubbed.y * BIG, TRAY.z + 0.5), 0.05, 0.4, 0.17, 0.75, DUST, 0.45);
    }
    const webs = run.webs.filter((w) => w.goneAt !== null).length;
    if (webs > seen.webs) { for (const w of run.webs) if (w.goneAt !== null && t - w.goneAt < 0.05) this.puff(7, new T.Vector3(CHEST.x + w.x, CHEST.y + w.y, CHEST.z + 0.05), w.r * 0.7, 0.4, 0.26, 1, DUST, 0.45); seen.webs = webs; }
    if (!seen.up && run.phase !== 'wake' && t - this.woke(run) > 0.42 && run.fired === null && !run.asleep) { seen.up = true; this.puff(30, new T.Vector3(GARY.x, 1.4, 0.35), 0.35, 1.5, 0.42, 1.9, DUST, 0.6); } // years of it, all at once
    const s = run.shells.find((q) => q.is === 'held' && t - q.at >= COMES);
    if (s && seen.shell !== s.id) { seen.shell = s.id; if (!s.clean) this.puff(9, new T.Vector3(TRAY.x, TRAY.y - 0.2, TRAY.z + 0.4), 0.6, 0.35, 0.25, 0.9, DUST, 0.4); this.jolt = Math.max(this.jolt, 0.25); }
    if (!s) seen.shell = -1;
    if (run.went.length > seen.went) { seen.went = run.went.length; this.jolt = 1.5; const what = run.went.at(-1)!, ink: [number, number, number] = what === 'candy' ? [0.95, 0.45, 0.65] : what === 'soup' ? [0.75, 0.4, 0.16] : [0.6, 0.57, 0.5]; this.puff(16, new T.Vector3(MOUTH - 0.1, TRAY.y, TRAY.z), 0.25, 1.6, 0.5, 1.1, ink, 0.55); }
    if (run.fired && !seen.fired) { seen.fired = true; this.jolt = 2.4; this.puff(34, new T.Vector3(MOUTH - 0.1, TRAY.y + 0.3, TRAY.z + 0.15), 0.24, 2, 0.62, 1.5, [0.86, 0.85, 0.81], 0.8); this.puff(24, new T.Vector3(0, 2.6, -0.2), 1.3, 0.5, 0.5, 2, DUST, 0.45); } // and what was on the shelves comes down
    const since = Math.min(run.went.length && run.phase === 'bang' ? t - run.phaseAt : 9, run.fired ? run.flown : 9);
    this.bang.intensity = since < 1 ? 24 * Math.exp(-since * 9) : 0; this.hot.value = since < 1 ? Math.exp(-since * 7) : 0;
  }

  private poseGary(run: StashRun, dt: number, still: boolean): void {
    const { gary, face, seen } = this, { phase, time: now } = run, t = still ? 0 : now, since = now - run.phaseAt, s = run.held;
    const dirty = !seen.up;
    gary.dirty(dirty ? -1 : 0);
    for (const [m, how] of this.under) { const to = dirty ? how.dusty : how.clean; if (m !== this.beard && m.material !== to) m.material = to; }
    this.beard.material = dirty ? this.under.get(this.beard)!.dusty : this.furs[+run.went.includes('candy')];
    const over = run.fired ? smooth(HOLD, HOLD + 0.75, run.flown) : 0; // he has to see this
    gary.body.position.x = GARY.x + (SCREEN.x + 0.05 - GARY.x) * over;
    let look = 0, lean = 0, joy = 0;
    if (phase === 'wake' || run.asleep) {
      const rubs = now - run.rubbed.at < 0.25 ? 1 : 0; gary.doze(t, still ? 0 : rubs);
      face.set(0.2 + 0.24 * (0.5 + 0.5 * Math.sin(t * 1.7)), -0.2, run.webs.filter((w) => w.goneAt !== null).length >= 4 && now % 0.9 < 0.16 ? 0 : 1); // one eye on it
      return;
    }
    if (phase === 'rise') {
      if (since < 0.42) { gary.doze(t); face.set(0.1, 0.9, 0); gary.head.rotation.set(0, 0, 0.3 * (1 - since / 0.42)); return; }
      const q = smooth(0.42, 0.75, since);
      if (since < 1.5) { gary.flinch(0.9, t); face.set(0.5 * q, 1, 0); gary.head.rotation.y = 0.55 * Math.sin((since - 0.5) * 7) * (since < 1.4 ? 1 : 0); return; } // where, what, who?
      gary.cheer(t); face.set(1, 0.6); return; // smoke!
    } else if (phase === 'bang') {
      const [open, worry] = since < 0.6 ? [0.2, 1] : since < 1.5 ? [0.1, 0.7] : [0.45, 0.4];
      gary.flinch(since * 0.9, t); face.set(open, worry, since < 0.45 || (since > 0.95 && since < 1.05) || (since > 1.2 && since < 1.3) ? 1 : 0);
      return;
    } else if (phase === 'ready' || (run.fired && run.flown < HOLD)) {
      if (run.fired) { gary.flinch(run.flown * 0.5, t); face.set(0.9, 1, run.flown < 0.2 ? 1 : 0); return; }
      if (since < 0.8) { gary.cheer(t); face.set(1, 0.2); return; }
      gary.dither(t); face.set(0.3 + 0.2 * Math.sin(t * 17), 1, 0); return;
    } else if (run.fired) {
      const told = run.flown > TOLD, glad = run.fired === 'smoke' && run.flown > LANDS + 0.4;
      gary.behold(t, told ? 1 : glad ? 0.25 : 0);
      face.set(told ? 0.85 : glad ? 0.55 : 0.25, run.fired === 'smoke' ? (told ? 0 : 0.8) : 1, t % 2.3 < 0.12 ? 1 : 0);
      gary.head.rotation.y += told ? 0 : -0.05;
      return;
    } else if (phase === 'load') { look = 0.75; lean = 0.35; joy = run.grabbed ? 1 : 0.4; }
    else if (s) { look = Math.max(-0.5, Math.min(0.5, run.rubbed.x * 0.8)) * +(now - run.rubbed.at < 0.5); lean = 0.55; joy = s.read ? 0.6 : 0.15; }
    else { look = 0.5 * Math.sin(t * 0.9); joy = 0.35; }
    this.turn += (look - this.turn) * (1 - Math.exp(-dt * 7));
    this.leans += (lean - this.leans) * (1 - Math.exp(-dt * 6));
    gary.fidget(t, this.leans, this.turn, joy); gary.head.rotation.x += 0.2; // the brim is long, and we are above him
    const wow = s?.read && s.filling === 'smoke' && !s.worn;
    face.set(joy > 0.5 ? 0.6 + 0.25 * Math.sin(t * 9) : 0.18, s && !s.read ? 0.5 : wow ? 0.9 : 0.1, t % 2.9 < 0.12 ? 1 : 0);
  }
  private leans = 0;

  private poseWebs(run: StashRun): void {
    this.webs.forEach(({ mesh, left, fade }, i) => {
      const w: Web = run.webs[i], gone = w.goneAt === null ? 0 : run.time - w.goneAt;
      mesh.visible = gone < 0.7 && (run.phase === 'wake' || run.phase === 'rise' || run.phase === 'away' && run.fired === null);
      left.value = w.left; fade.value = 1 - smooth(0, 0.7, gone);
      mesh.position.set(CHEST.x + w.x, CHEST.y + w.y - gone * gone * 0.9, CHEST.z + i * 0.004); mesh.rotation.z = i * 1.3 + gone * 0.8 * (i % 2 ? 1 : -1); mesh.scale.setScalar(w.r * (1 - 0.35 * gone));
    });
  }

  private onShelf(s: Shell, out: T.Object3D): void {
    out.position.set(((s.spot % 4) - 1.5) * SHELF.wide, SHELF.low - SHELL.back * SHELF.size, SHELF.z); if (s.spot >= 4) out.position.y += SHELF.step;
    out.rotation.set(0, (chance(s.id * 3.1) - 0.5) * 0.24, Math.PI / 2 + (chance(s.id * 5.3) - 0.5) * 0.05); out.scale.setScalar(SHELF.size);
  }
  private spare = new T.Object3D();
  private poseShells(run: StashRun, still: boolean): void {
    const { tray, spare } = this, t = run.time, opened = run.phase === 'wake' || run.phase === 'rise' && t - run.phaseAt < RISES - 0.8 || run.asleep ? 0 : run.phase === 'rise' ? smooth(RISES - 0.8, RISES + 0.05, t - run.phaseAt) : 1, down = run.fired ? smooth(HOLD - 0.1, HOLD + 0.45, run.flown) : 0, since = run.phase === 'bang' ? t - run.phaseAt : run.fired ? run.flown : 9, kick = still || since > 0.8 ? 0 : 0.2 * Math.min(1, since / 0.04) * Math.exp(-since * 6);
    tray.position.set(TRAY.x + kick, TRAY.y - 2.1 * (1 - opened) - 2.4 * down, TRAY.z); tray.visible = opened > 0 && down < 1;
    this.shells.forEach((model, i) => {
      const s = run.shells[i], { group: g } = model;
      g.visible = !!s && s.is !== 'gone' && (s.is !== 'gun' || run.phase === 'load');
      if (!g.visible) return;
      model.show(s);
      this.onShelf(s, g);
      if (!still && s.id === run.eye) g.position.y += 0.02 + 0.02 * Math.sin(t * 9);
      if (s.is === 'shelf' && t - s.at >= COMES) return;
      spare.position.copy(TRAY); spare.position.y = tray.position.y; spare.rotation.set(0, 0, 0); spare.scale.setScalar(BIG); spare.updateMatrix();
      const k = s.is === 'held' ? smooth(0, COMES, t - s.at) : s.is === 'shelf' ? 1 - smooth(0, COMES, t - s.at) : 1;
      g.position.lerp(spare.position, k); g.position.y += 0.32 * Math.sin(k * Math.PI); g.quaternion.slerp(spare.quaternion, k); g.scale.setScalar(SHELF.size + (BIG - SHELF.size) * k);
      if (s.is === 'gun') { const q = Math.max(0, (t - s.at) / LOADS - 0.12) / 0.88; g.position.x += INSIDE * q * q * (3 - 2 * q); }
      const shook = t - run.shookAt;
      if (s.is === 'held' && shook < 0.6 && !still) { const f = Math.sin((shook / 0.6) * Math.PI); g.position.y += 0.12 * f + 0.05 * f * Math.sin(shook * 52); g.position.x += 0.06 * f * Math.sin(shook * 43); g.rotation.z += 0.07 * f * Math.sin(shook * 47); }
    });
  }

  private poseMess(run: StashRun, still: boolean): void {
    const since = run.time - run.phaseAt, last = run.went.at(-1);
    for (const w of WRONG) {
      const s = this.spills[w]!; if (run.phase === 'bang' && w === last && !still) this.bangs[w] = run.phaseAt;
      const at = run.went.includes(w) ? this.bangs[w] : undefined;
      if (at === undefined) for (const m of s.meshes) m.visible = false; else s.pose(run.time - at, DESK.top);
      const lies = run.went.includes(w) && !(w === last && run.phase === 'bang' && since < 0.34);
      for (const o of this.mess[w]!) o.visible = lies;
    }
    if (this.sheep.group.visible) this.sheep.pose(run.time, still);
  }
  private bangs: Partial<Record<Filling, number>> = {};

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const w of WRONG) { for (const o of this.mess[w]!) o.visible = true; for (const m of this.spills[w]!.meshes) m.visible = true; this.spills[w]!.pose(0.6, DESK.top); }
    for (const m of [...this.webs.map((w) => w.mesh), ...this.shells.map((s) => s.group), ...this.zs, this.tray]) m.visible = true;
    this.puff(6, new T.Vector3(0, 1.4, 0.6), 0.4, 0.2, 0.3, 1); this.puffs.update(0.05);
    // Both of him: clean on the left of the picture, so to say.
    for (const [m, how] of this.under) m.material = how.clean;
  }

  // Where a finger is, in the room.
  private ray(x: number, y: number): T.Ray { const c = new T.Raycaster(); c.setFromCamera(new T.Vector2((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2), this.camera); return c.ray; }
  /** Meters from the middle of his chest. */
  chestAt(x: number, y: number): Point { const { origin: o, direction: d } = this.ray(x, y), k = (CHEST.z - o.z) / d.z; return { x: o.x + d.x * k - CHEST.x, y: o.y + d.y * k - CHEST.y }; }
  /** A place on the label of the shell in the tray, or as near to it as it gets. Null when it is nowhere near. */
  labelAt(x: number, y: number): Point | null {
    const { origin: o, direction: d } = this.ray(x, y), R = SHELL.r * BIG, py = o.y - TRAY.y, pz = o.z - TRAY.z, a = d.y * d.y + d.z * d.z, b = py * d.y + pz * d.z, off = b * b - a * (py * py + pz * pz - R * R), k = (-b - Math.sqrt(Math.max(0, off))) / a, u = (o.x + d.x * k - TRAY.x) / BIG, near = Math.sqrt(Math.max(0, py * py + pz * pz - (b * b) / a));
    if (near > R * 1.7 || u < SHELL.back - 0.25 || u > SHELL.front + 0.25) return null;
    return { x: u, y: Math.atan2(py + d.y * k, pz + d.z * k) * SHELL.r };
  }
  /** The shell on the shelves under a finger. */
  shelfAt(x: number, y: number, run: StashRun): Shell | null {
    let best: Shell | null = null, near = 1;
    for (const s of run.shells) { if (s.is !== 'shelf') continue; const p = this.shellPage(s), far = Math.max(Math.abs(p.x - x) / (p.w * 0.62), Math.abs(p.y - y) / (p.h * 0.6)); if (far < near) { near = far; best = s; } }
    return best;
  }
  private page(v: T.Vector3): Point { v.project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** Where a shell stands on the page, and how much room it takes. */
  shellPage(s: Shell): Point & { w: number; h: number } {
    this.onShelf(s, this.spare); const { x, y, z } = this.spare.position, mid = this.page(new T.Vector3(x, y + 0.04, z)), side = this.page(new T.Vector3(x + SHELF.wide / 2, y, z)), top = this.page(new T.Vector3(x, y + SHELF.step / 2, z));
    return { ...mid, w: (side.x - mid.x) * 2, h: (mid.y - top.y) * 2 };
  }
  /** Where the tray, his head and a place on his chest are on the page. */
  trayPage(): Point { return this.page(TRAY.clone()); }
  labelPage(u: number, v: number): Point { const a = v / SHELL.r, R = SHELL.r * BIG; return this.page(new T.Vector3(TRAY.x + u * BIG, TRAY.y + Math.sin(a) * R, TRAY.z + Math.cos(a) * R)); }
  chestPage(x: number, y: number): Point { return this.page(new T.Vector3(CHEST.x + x, CHEST.y + y, CHEST.z)); }
  headPage(): Point { return this.page(this.gary.head.localToWorld(new T.Vector3(0, 0.26, 0))); }

  private sign(w: number, h: number, paper: string, ink: string, lines: [string, number][], edge = ink): T.Mesh {
    const u = 340, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = w * u; c.height = h * u;
    g.fillStyle = paper; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = edge; g.lineWidth = 7; g.strokeRect(9, 9, c.width - 18, c.height - 18);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    const all = lines.reduce((n, [, s]) => n + s, 0), gap = (h - 0.06 - all) / (lines.length + 1); let y = 0.03;
    for (const [text, s] of lines) { y += gap + s / 2; g.font = `800 ${s * u * 1.16}px "Barlow Semi Condensed", Console, "Arial Narrow", sans-serif`; g.fillText(text, c.width / 2, y * u + s * u * 0.05, c.width - 44); y += s / 2; }
    for (let i = 0; i < 220; i++) { g.fillStyle = chance(i) > 0.45 ? '#6b5f4730' : '#ffffff10'; const s = 3 + chance(i + 0.4) * 40; g.fillRect(chance(i + 0.1) * c.width, chance(i + 0.2) ** 0.6 * c.height, s, s * 0.35); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, roughness: 0.85 })); m.receiveShadow = true; this.scene.add(m); return m;
  }
  private paint(): void {
    const { low, step, z } = SHELF, put = (m: T.Mesh, x: number, y: number, d: number, lean = 0) => { m.position.set(x, y, d); m.rotation.z = lean; this.scene.add(m); };
    put(this.sign(1.24, 0.5, '#e2d9be', '#1b1712', [['SMOKE DESK', 0.17], ['ORDERS SO FAR: 0', 0.115]], '#a3281a'), 0, 0.54, DESK.front - 0.03, 0.008);
    const ink = '#d8ccae'; let i = 0;
    for (const [text, x, y, w] of [['SMOKE', -1.02, 1.38, 0.44], ['MORE SMOKE', -0.32, 1.42, 0.5], ['OLD SMOKE', 0.4, 1.39, 0.54], ['MAYBE SMOKE', 1.06, 1.43, 0.46], ['SMOKE', -0.86, low + step * 2 + 0.15, 0.46], ['SMOKE FLUTE', 0.02, low + step * 2 + 0.2, 0.5], ['SMOKE?', 0.85, low + step * 2 + 0.14, 0.44]] as const) put(stencil(text, w, 0.12, ink), x, y, z + 0.256, 0.015 * (i++ % 2 ? 1 : -1));
  }
}
