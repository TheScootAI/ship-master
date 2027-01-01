import * as T from 'three/webgpu';
import { abs, mix, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import type { Point } from '../game/parts';
import { CLEAN, LEAVES, OPENS, SNAPPED, STITCH, SWAP, type Pin, type SewRun } from '../game/sew';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, rod } from './emplacement';
import { ball, bare, bend, chance } from './fillings';
import { FlagCloth, POLE, TABLE } from './flagcloth';
import { block, stencil } from './gear';
import { Batch, coating } from './paint';
import { OwnArm } from './ownarm';
import { smooth } from './planet';
import { Bits } from './range';

// Where the One True Flag is sewn. One meter is one unit, the floor is at zero, and the needle comes down at x = z = 0. Somebody stands at the far side
// of the table and pushes the cloth toward you. When it is done, the camera looks up and it hangs on its pole at the back.

const PITCH = 0.92, FAR = 5.2, WIDE = 0.47; // how steeply it looks down, from how far, and what is left and right of the needle at least
const SHOW = { x: 0, y: 1.98, z: -1.5, far: 9.5, pitch: 0.06, half: 1.36, tall: 4.1 };
const LEAN = 0.72, UP = { x: Math.sin(LEAN), y: Math.cos(LEAN) }; // the machine leans away, so that you can see what comes
const CUSHION = new T.Vector3(0.345, 1.39, 0.12), WALL = -3.3, SIDE = 2.5;
const THREADS = [0xf0b428, 0x24508f, 0xf4f1e6, 0x24508f], HEADS = [0xff3b2a, 0xffe14a, 0xff7ac0, 0x5fe0ff];
const STEEL = { hex: 0xb8c0c3, rough: 0.25, metal: 0.9 }, DARK = { hex: 0x22282b, rough: 0.55, metal: 0.4 }, ENAMEL = { hex: 0xc9c3ae, rough: 0.32, metal: 0.1 }, GOLD = { hex: 0xb98a2c, rough: 0.35, metal: 0.8 };

interface One { person: Person; face: Face }

export class SewingRoom {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(24, 1, 1, 40);
  readonly monitorCamera = new T.PerspectiveCamera(24, 0.82 / 0.56, 1, 40);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 110 };
  private size = { w: 1, h: 1 };
  private coat = coating(false);
  private cloth = new FlagCloth();
  private pole = new T.Group();
  private bar = new T.Group(); private needle: T.Mesh; private wheel: T.Mesh; 
  private ring: T.Mesh; private off = uniform(0); private near = uniform(1);
  private mark: T.Mesh; private beat = uniform(0);
  private shafts: T.InstancedMesh; private heads: T.InstancedMesh;
  private ink = uniform(new T.Color(THREADS[0]));
  private lamp = new T.PointLight(0xffd9a0, 0.7, 1.6, 1.6); private show = new T.PointLight(0xfff0d8, 0, 6, 1.2); private bad = new T.PointLight(0xff3010, 0, 2, 1.5);
  private sewer: One; private guests: One[] = [];
  private arm = new OwnArm(this.coat);
  private bits: Bits; private lint: Bits;
  private run: SewRun | null = null; private last = 0; private jolt = 0; private turned = 0; private lettered = false; private snaps = 0;
  private views: { c: T.PerspectiveCamera; from: T.Vector3; to: T.Vector3; fov: [number, number] }[] = [];

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x07090b); scene.fog = new T.Fog(0x0a0e12, 11, 26);
    scene.environment = reflections(); scene.environmentIntensity = 0.5;
    scene.add(new T.HemisphereLight(0xb8cbe0, 0x4a3b2a, 0.62));
    const key = new T.DirectionalLight(0xffe6c2, 3.3); key.position.set(-3.6, 8, 4.2); key.target.position.set(0, 1.3, -1);
    key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 2.9, bottom: -2.3, near: 3, far: 16 });
    const cold = new T.PointLight(0x7fb0f0, 5, 7, 1.5); cold.position.set(2, 2.6, -2.2);
    const warm = new T.PointLight(0xff9a3c, 7, 6, 1.5); warm.position.set(-2, 1.4, -2.2);
    this.lamp.position.set(-0.1, 1.28, -0.12); this.show.position.set(0.2, 3.1, -0.5); this.bad.position.set(0.05, 1.15, 0.2);
    scene.add(key, key.target, cold, warm, this.lamp, this.show, this.bad);
    this.buildRoom(); this.buildTable(); this.buildPole();
    ({ needle: this.needle, wheel: this.wheel } = this.buildMachine());
    scene.add(this.cloth.group); this.cloth.group.children[0].castShadow = true;

    const ring = new T.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false }), far = uv().sub(0.5).length().mul(2);
    ring.colorNode = mix(vec3(0.25, 2.2, 0.5), vec3(3, 0.22, 0.06), this.off); ring.opacityNode = smoothstep(0.1, 0.03, abs(far.sub(0.84))).mul(this.near);
    this.ring = new T.Mesh(new T.PlaneGeometry(0.066, 0.066).rotateX(-Math.PI / 2), ring); this.ring.position.set(0, TABLE.top + 0.012, 0); this.ring.renderOrder = 6; scene.add(this.ring);

    // And one around the pin that has to go next.
    const mark = new T.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false });
    mark.colorNode = vec3(3, 2.4, 0.5); mark.opacityNode = smoothstep(0.12, 0.05, abs(far.sub(this.beat.mul(0.3).add(0.56)))).mul(smoothstep(0, 0.15, this.beat));
    this.mark = new T.Mesh(new T.PlaneGeometry(0.13, 0.13).rotateX(-Math.PI / 2), mark); this.mark.renderOrder = 7; scene.add(this.mark);

    // A pin lies along x, with its head on the right.
    this.shafts = new T.InstancedMesh(bare(new T.CylinderGeometry(0.0022, 0.0022, 0.12, 6).rotateZ(Math.PI / 2)), new T.MeshStandardMaterial({ color: 0xe4e9ea, metalness: 0.7, roughness: 0.22 }), 16);
    this.heads = new T.InstancedMesh(new T.SphereGeometry(0.0145, 18, 12).translate(0.064, 0, 0), new T.MeshStandardMaterial({ roughness: 0.18 }), 16);
    for (const o of [this.shafts, this.heads]) { o.frustumCulled = false; o.castShadow = true; o.count = 0; scene.add(o); } this.heads.setColorAt(0, new T.Color(1, 1, 1));

    const one = (i: number, hair: number, x: number, z: number): One => { const person = new Person(i), face = new Face(hair, i % 2 === 1, i % 4); person.head.add(face.group); person.body.position.set(x, 0, z); scene.add(person.body); return { person, face }; };
    this.sewer = one(2, 0x4a2a16, 0, -0.98); this.sewer.person.bare(); this.sewer.person.head.add(this.visor());
    this.guests = [one(1, 0x17120f, -0.98, -1.25), one(0, 0x5a3a20, 1.0, -1.3)];
    this.bits = new Bits(bare(new T.CylinderGeometry(0.0035, 0.002, 0.05, 6)), new T.MeshStandardMaterial({ color: 0xf0f4f4, metalness: 0.8, roughness: 0.2, emissive: 0x555550 }), 8, (o, b) => o.rotation.set(b.spin * b.age, b.spin * b.age * 0.6, 0));
    this.lint = new Bits(new T.SphereGeometry(0.004, 5, 4), new T.MeshBasicMaterial({ color: new T.Color(1.6, 1.3, 0.7) }), 40, (o, b) => o.scale.multiplyScalar(Math.max(0, 1 - b.age / b.life)));
    scene.add(this.bits.mesh, this.lint.mesh, this.arm.group);
  }

  private solid(b: Batch, to: T.Object3D = this.scene): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = true; to.add(m); return m; }

  /** For somebody who looks at small things all day: a green shade over the eyes, and a tape around the neck. */
  private visor(): T.Mesh {
    const b = new Batch(), s = new T.Shape(); s.absellipse(0, 0.075, 0.125, 0.135, 0, Math.PI, false); s.lineTo(-0.1, 0.07); s.absellipse(0, 0.07, 0.1, 0.06, Math.PI, 0, true);
    b.add({ hex: 0x1f8a4a, rough: 0.2, metal: 0 }, bare(new T.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2 + 0.16)).translate(0, 0.155, -0.02));
    b.add({ hex: 0x2a2d2c, rough: 0.8, metal: 0 }, drum([[0.098, 0.135], [0.103, 0.137], [0.103, 0.165], [0.098, 0.167]], 32).scale(1, 1, 1.18).translate(0, 0, 0.012));
    const m = new T.Mesh(b.build(), this.coat); m.castShadow = true; return m;
  }

  private buildTable(): void {
    const b = new Batch(), { top, side, far, near } = TABLE, y = top - 0.03, z = (near - far) / 2, deep = near + far;
    b.add({ hex: 0x767c78, rough: 0.5, metal: 0.02, worn: 0.5 }, block(0, y, z, 2 * side, 0.055, deep, 0.012));
    b.add({ hex: 0x4d555a, rough: 0.4, metal: 0.7 }, block(0, y - 0.012, near + 0.004, 2 * side + 0.02, 0.05, 0.02, 0.004), block(0, y - 0.012, -far - 0.004, 2 * side + 0.02, 0.05, 0.02, 0.004), ...[-1, 1].map((s) => block(s * (side + 0.004), y - 0.012, z, 0.02, 0.05, deep, 0.004)));
    b.add({ hex: 0x39434a, rough: 0.5, metal: 0.45 }, ...[-1, 1].flatMap((s) => [-far + 0.08, near - 0.08].map((q) => block(s * (side - 0.08), (y - 0.03) / 2, q, 0.07, y - 0.03, 0.07, 0.008))), block(0, 0.24, near - 0.1, 2 * side - 0.2, 0.06, 0.05, 0.006), block(-0.35, y - 0.12, near - 0.12, 0.5, 0.16, 0.12, 0.01)); b.add(STEEL, rod([-0.42, y - 0.12, near - 0.045], [-0.28, y - 0.12, near - 0.045], 0.007, 8));
    // A measure along the edges: every five centimeters.
    b.add({ hex: 0xd9b21e, rough: 0.55, metal: 0 }, block(-side + 0.035, top - 0.0022, z, 0.034, 0.003, deep - 0.06, 0), block(0, top - 0.0022, near - 0.035, 2 * side - 0.12, 0.003, 0.034, 0));
    b.add({ hex: 0x1c1a14, rough: 0.7, metal: 0 }, ...Array.from({ length: 23 }, (_, i) => block(-side + (i % 2 ? 0.027 : 0.031), top - 0.0004, -far + 0.06 + i * 0.05, i % 2 ? 0.014 : 0.024, 0.001, 0.0024, 0)), ...Array.from({ length: 27 }, (_, i) => block(-0.65 + i * 0.05, top - 0.0004, near - (i % 2 ? 0.027 : 0.031), 0.0024, 0.001, i % 2 ? 0.014 : 0.024, 0)));
    b.add(STEEL, block(0, top - 0.0015, 0, 0.11, 0.005, 0.15, 0)); // under the needle
    this.solid(b);
  }

  /** It leans to the right. Its head hangs over the needle, and its foot stands next to the table. */
  private buildMachine(): { needle: T.Mesh; wheel: T.Mesh } {
    const b = new Batch(), lean = (g: T.BufferGeometry) => g.rotateZ(-LEAN).translate(0, TABLE.top, 0), at = (h: number, z = 0) => [UP.x * h, TABLE.top + UP.y * h, z];
    // Head: a tapered housing with a lid, screws and a lamp.
    b.add(ENAMEL, lean(block(0.012, 0.37, -0.002, 0.105, 0.31, 0.12, 0.03)), lean(drum([[0, 0.17], [0.026, 0.17], [0.03, 0.18], [0.034, 0.225]], 24)));
    b.add({ hex: 0x9b2f1c, rough: 0.35, metal: 0.1 }, lean(block(0.012, 0.44, 0.061, 0.075, 0.09, 0.006, 0.002)));
    b.add(STEEL, lean(block(0.012, 0.33, 0.061, 0.082, 0.1, 0.007, 0.002)), ...[[-0.02, 0.29], [0.044, 0.29], [-0.02, 0.37], [0.044, 0.37]].map(([x, y]) => lean(bare(new T.CylinderGeometry(0.006, 0.006, 0.006, 8).rotateX(Math.PI / 2)).translate(x, y, 0.067))), lean(drum([[0.0, 0.1], [0.012, 0.1], [0.012, 0.18]], 16).translate(0.028, 0, -0.012)));
    // Arm and column, one bent casting.
    b.add(ENAMEL, bend([at(0.46, -0.01), at(0.62, -0.02), [0.62, 1.47, -0.03], [0.86, 1.45, -0.03], [0.97, 1.3, -0.03], [0.985, 1.0, -0.03], [0.985, 0.7, -0.03]], 0.078, 20, 40), block(0.985, 0.42, -0.03, 0.26, 0.86, 0.3, 0.03)); b.add(DARK, block(0.985, 0.03, -0.03, 0.42, 0.06, 0.46, 0.012), drum([[0.08, -0.04], [0.09, -0.035], [0.09, 0.035], [0.08, 0.04]], 26).translate(0.985, 0.86, -0.03));
    b.add(GOLD, bend([at(0.5, 0.071), at(0.62, 0.062), [0.62, 1.47, 0.052], [0.82, 1.455, 0.052]], 0.0045, 6, 24), bend([at(0.5, 0.055), [0.42, 1.38, 0.045], [0.62, 1.43, 0.045], [0.82, 1.415, 0.045]], 0.003, 6, 24));
    b.add({ hex: 0xffe9c0, glow: 2.6 }, lean(block(-0.03, 0.212, 0.025, 0.02, 0.006, 0.05, 0.002)));
    // The foot: two toes with room for the needle and for your eyes.
    b.add(STEEL, ...[-1, 1].map((s) => block(s * 0.0155, TABLE.top + 0.0085, 0.006, 0.0085, 0.006, 0.06, 0.002)), block(0, TABLE.top + 0.0085, 0.032, 0.039, 0.006, 0.012, 0.002), rod([0.016, TABLE.top + 0.012, 0.012], [UP.x * 0.13 + 0.02, TABLE.top + UP.y * 0.13, -0.008], 0.004, 8));
    // Thread stand, and a cushion that everybody knows from their grandmother.
    b.add(DARK, rod([0.66, 1.53, -0.03], [0.66, 1.82, -0.03], 0.006, 8), drum([[0, 1.538], [0.05, 1.538], [0.05, 1.55], [0, 1.55]].map(([r, y]) => [r, y] as [number, number]), 24).translate(0.66, 0, -0.03), rod([0.66, 1.8, -0.03], [0.6, 1.83, 0.02], 0.004, 8));
    const c = CUSHION; b.add({ hex: 0xc22a18, rough: 0.95, metal: 0 }, ...Array.from({ length: 8 }, (_, k) => ball(0.036, c.x + 0.024 * Math.cos((k / 4) * Math.PI), c.y, c.z + 0.024 * Math.sin((k / 4) * Math.PI), 1, 0.92, 1, 14))); b.add({ hex: 0x2f7a35, rough: 0.9, metal: 0 }, ...Array.from({ length: 5 }, (_, k) => bare(new T.ConeGeometry(0.009, 0.036, 4).scale(1, 1, 0.3).rotateX(Math.PI / 2).translate(0, 0, 0.016).rotateY(k * 1.257)).translate(c.x, c.y + 0.034, c.z))); b.add({ hex: 0x17191a, rough: 0.8 }, block(c.x + 0.02, c.y - 0.036, c.z - 0.03, 0.05, 0.014, 0.07, 0.004));
    this.solid(b);

    const n = new Batch(); n.add(STEEL, drum([[0, 0.004], [0.0015, 0.012], [0.0034, 0.024], [0.0036, 0.085], [0.006, 0.09], [0.006, 0.1]], 10));
    const m = new Batch(); m.add(STEEL, drum([[0, 0.095], [0.009, 0.095], [0.009, 0.24], [0, 0.24]], 14), block(0.012, 0.106, 0, 0.012, 0.012, 0.012, 0.002));
    this.bar.position.y = TABLE.top; this.bar.rotation.z = -LEAN; this.scene.add(this.bar); this.solid(m, this.bar); const needle = this.solid(n, this.bar);
    const w = new Batch(); w.add({ hex: 0x33393c, rough: 0.35, metal: 0.6 }, drum([[0.06, -0.014], [0.085, -0.016], [0.092, -0.008], [0.092, 0.008], [0.085, 0.016], [0.06, 0.014]], 36), ...[0, 1, 2].map((k) => block(0, 0, 0, 0.13, 0.012, 0.018, 0.003).rotateY((k / 3) * Math.PI))); w.add(STEEL, drum([[0, 0.02], [0.02, 0.02], [0.024, 0.012], [0.024, -0.012]], 18));
    const wheel = this.solid(w); wheel.rotation.z = -Math.PI / 2; wheel.position.set(1.09, 1.36, -0.03);
    // The thread: from the spool to the needle, and always the right color.
    const yarn = new T.MeshStandardNodeMaterial({ roughness: 0.6 }); yarn.colorNode = this.ink.mul(uv().y.mul(260).sin().mul(0.13).add(0.87));
    const spool = new T.Mesh(new T.LatheGeometry([[0, 1.55], [0.04, 1.552], [0.041, 1.57], [0.022, 1.7], [0, 1.702]].map(([r, y]) => new T.Vector2(r, y)), 24).translate(0, 0, 0), yarn); spool.position.set(0.66, 0, -0.03); spool.castShadow = true; this.scene.add(spool);
    const line = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([[0.66, 1.7, -0.03], [0.6, 1.83, 0.02], [0.5, 1.52, 0.06], [UP.x * 0.5 - 0.03, TABLE.top + UP.y * 0.5, 0.075], [UP.x * 0.32 - 0.03, TABLE.top + UP.y * 0.32 + 0.02, 0.075], [UP.x * 0.12 - 0.008, TABLE.top + UP.y * 0.12, 0.014], [0.012, TABLE.top + 0.022, 0.005]].map((p) => new T.Vector3(...p)), false, 'catmullrom', 0.2), 60, 0.0016, 5), yarn); line.castShadow = true; this.scene.add(line);
    return { needle, wheel };
  }

  /** Steel, with a black grip, a spearhead in brass and a sharp end. */
  private buildPole(): void {
    const b = new Batch(), r = 0.017, x = POLE.x + 0.05, up = POLE.high, move = (g: T.BufferGeometry) => g.translate(x, 0, POLE.z), lathe = (s: [number, number][], n = 20) => move(drum(s, n));
    b.add(STEEL, lathe([[r, 0.35], [r, up]])); b.add({ hex: 0x15181a, rough: 0.8 }, lathe([[r, 1.05], [0.023, 1.06], [0.023, 1.55], [r, 1.56]]), lathe([[r, 1.9], [0.028, 1.905], [0.028, 1.955], [r, 1.96]]), lathe([[r, up - 0.24], [0.028, up - 0.235], [0.028, up - 0.185], [r, up - 0.18]]));
    b.add({ hex: 0xd6a83a, rough: 0.28, metal: 0.9 }, lathe([[0.012, 0.12], [0.026, 0.3], [0.026, 0.37], [r, 0.38]]), lathe([[r, up - 0.02], [0.03, up - 0.01], [0.03, up + 0.03], [0.014, up + 0.05]]), move(bare(new T.OctahedronGeometry(0.06).scale(0.8, 2.5, 0.3)).translate(0, up + 0.17, 0)));
    this.solid(b, this.pole); this.scene.add(this.pole);
    const s = new Batch(); s.add({ hex: 0x2b3338, rough: 0.45, metal: 0.6 }, lathe([[0.034, 0.32], [0.05, 0.3], [0.055, 0.1], [0.2, 0.06], [0.22, 0.03], [0.22, 0]], 32)); s.add({ hex: 0xe0b21c, tile: 'hazard', rough: 0.5, scale: 0.2 }, lathe([[0.056, 0.2], [0.056, 0.26]], 32)); this.solid(s);
  }

  private buildRoom(): void {
    const b = new Batch(), W = SIDE;
    b.add({ hex: 0x565f64, tile: 'floor', rough: 0.45, metal: 0.4, scale: 0.8 }, bare(new T.PlaneGeometry(2 * W + 1, 9).rotateX(-Math.PI / 2)).translate(0, 0, WALL + 4.5));
    b.add({ hex: 0x46525a, tile: 'wall', rough: 0.62, metal: 0.3, scale: 0.9 }, block(0, 2.6, WALL - 0.1, 2 * W + 1, 5.4, 0.2, 0.01), ...[-1, 1].map((s) => block(s * (W + 0.1), 2.6, WALL + 3, 0.2, 5.4, 6, 0.01)));
    // A frame around the place where it will hang, with a light down each side.
    for (const s of [-1, 1]) { b.add({ hex: 0x252d32, rough: 0.5, metal: 0.5 }, block(s * 1.45, 2.5, WALL + 0.14, 0.2, 5, 0.3, 0.03)); b.add({ hex: s > 0 ? 0xbfe0ff : 0xffd9a0, glow: 3 }, block(s * 1.45, 2.75, WALL + 0.3, 0.035, 2.6, 0.02, 0.004)); }
    b.add({ hex: 0x2b3338, rough: 0.5, metal: 0.5 }, block(0, 4.35, WALL + 0.3, 2 * W, 0.24, 0.4, 0.03), block(0, 0.95, WALL + 0.1, 2.7, 0.1, 0.2, 0.02)); b.add({ hex: 0xffe3b4, glow: 6 }, block(-0.7, 4.215, WALL + 0.36, 1, 0.03, 0.14, 0.006), block(0.7, 4.215, WALL + 0.36, 1, 0.03, 0.14, 0.006));
    // Bolts of cloth on shelves, on both sides and under it.
    const dyes = [0x14305c, 0x14305c, 0xd2c61a, 0xe4dfd0, 0x1d2a3c, 0x14305c, 0x8d2418, 0xe4dfd0];
    b.add({ hex: 0x5f6a70, rough: 0.4, metal: 0.7 }, ...[0.12, 0.52].map((y) => block(0, y, WALL + 0.36, 2.6, 0.03, 0.5, 0.005)), ...[-1.28, 0, 1.28].map((x) => block(x, 0.45, WALL + 0.6, 0.035, 0.9, 0.035, 0.004)), ...[-1, 1].flatMap((s) => [0.5, 1.1, 1.7, 2.3, 2.9].map((y) => block(s * (W - 0.24), y, WALL + 1.2, 0.46, 0.03, 1.8, 0.005))));
    for (let i = 0; i < 9; i++) for (const y of [0.225, 0.625]) { const x = -1.13 + i * 0.282, r = 0.078 + 0.018 * chance(i * 3 + y * 10), n = Math.floor(chance(i * 7 + y * 31) * 8); b.add({ hex: dyes[n], rough: 0.95, metal: 0, tile: 'cloth', scale: 0.3 }, bare(new T.CylinderGeometry(r, r, 0.44, 20).rotateX(Math.PI / 2)).translate(x, y + r - 0.078, WALL + 0.4)); b.add({ hex: 0x9c7a4c, rough: 0.9, metal: 0 }, bare(new T.CylinderGeometry(0.022, 0.022, 0.5, 12).rotateX(Math.PI / 2)).translate(x, y + r - 0.078, WALL + 0.4)); }
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) for (let k = 0; k < 6; k++) { const v = chance(i * 11 + k * 5 + s), r = 0.09 + 0.03 * v, z = WALL + 0.5 + k * 0.28; if (v > 0.9) continue; b.add({ hex: dyes[Math.floor(chance(i * 5 + k * 9 + s * 2) * 8)], rough: 0.95, metal: 0 }, bare(new T.CylinderGeometry(r, r, 0.4, 18).rotateZ(Math.PI / 2)).translate(s * (W - 0.24), 0.52 + i * 0.6 + r, z)); }
    // Cones of thread on pegs, in the colors that are needed, to the left and right of the flag.
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) { const x = s * (1.72 + k * 0.17), y = 1.3 + i * 0.36; b.add({ hex: [0xd98a12, 0xf4f1e6, 0x1b3a6e, 0xd2c61a][(i + k) % 4], rough: 0.8, metal: 0 }, drum([[0.06, 0], [0.062, 0.02], [0.034, 0.2], [0, 0.202]], 16).translate(x, y, WALL + 0.12)); b.add({ hex: 0x7b858a, rough: 0.4, metal: 0.7 }, block(x, y - 0.012, WALL + 0.1, 0.15, 0.018, 0.17, 0.003)); }
    // A mat where everybody has stood and saluted before.
    b.add({ hex: 0x4a1814, rough: 0.98, metal: 0, tile: 'cloth', scale: 0.4 }, block(0, 0.008, -2, 2.5, 0.016, 1.3, 0.006)); b.add({ hex: 0xb98a2c, rough: 0.7, metal: 0.2 }, ...[-1, 1].flatMap((s) => [block(s * 1.17, 0.018, -2, 0.03, 0.006, 1.18, 0), block(0, 0.018, -2 + s * 0.58, 2.36, 0.006, 0.03, 0)]));
    // The stool of whoever sews.
    b.add({ hex: 0x5a3420, rough: 0.6, metal: 0 }, drum([[0, 0.53], [0.16, 0.53], [0.175, 0.515], [0.175, 0.475], [0.16, 0.465], [0, 0.465]], 30).translate(0, 0, -0.86)); b.add(DARK, rod([0, 0.47, -0.86], [0, 0.05, -0.86], 0.026), drum([[0, 0.05], [0.05, 0.05], [0.2, 0.02], [0.2, 0], [0, 0]], 30).translate(0, 0, -0.86));
    this.solid(b);
  }

  private letter(): void {
    this.lettered = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z: number) => { const m = stencil(text, w, h, ink); m.position.set(x, y, z); this.scene.add(m); };
    say('ONE FLAG. TRUE.', 1.9, 0.3, '#d8c98a', 0, 3.98, WALL + 0.02); say('NO SOLDERING', 0.44, 0.07, '#15181a', -0.35, TABLE.top - 0.11, TABLE.near - 0.055);
  }

  resize(w: number, h: number): void {
    this.size = { w, h }; const { top, bottom } = this.clear, q = new T.Quaternion(), look = (pitch: number) => q.setFromEuler(new T.Euler(-pitch, 0, 0));
    this.views = ([[this.camera, w, h, top, bottom], [this.monitorCamera, 82, 56, 0, 0]] as const).map(([c, W, H, up, down]) => {
      const free = H - up - down;
      // While it is sewn the needle is a bit below the middle. On a short screen there is less to see of what comes, never a smaller seam.
      const one = (at: number[], far: number, pitch: number, scale: number, y: number) => { look(pitch); const o = new T.Vector3(0, (y - H / 2) / scale, far).applyQuaternion(q).add(new T.Vector3(...at)); return { o, fov: (Math.atan(H / 2 / scale / far) * 360) / Math.PI }; };
      const a = one([0, TABLE.top, 0], FAR, PITCH, W / 2 / WIDE, up + free * 0.66), s = Math.min(W / 2 / SHOW.half, free / SHOW.tall), b = one([SHOW.x, SHOW.y, SHOW.z], SHOW.far, SHOW.pitch, s, up + free / 2);
      c.aspect = W / H; return { c, from: a.o, to: b.o, fov: [a.fov, b.fov] as [number, number] };
    });
    this.look(0, 0, 0);
  }
  private look(k: number, dx: number, dy: number): void {
    for (const { c, from, to, fov } of this.views) {
      c.position.lerpVectors(from, to, k); c.position.x += dx; c.position.y += dy; c.rotation.set(-(PITCH + (SHOW.pitch - PITCH) * k), 0, 0);
      const f = fov[0] + (fov[1] - fov[0]) * k; c.fov = f; c.updateProjectionMatrix(); c.updateMatrixWorld();
    }
  }
  toPage(x: number, y: number, z: number): Point { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** How many page pixels a meter of cloth is at the needle. */
  get scale(): number { return this.size.w / 2 / WIDE; }
  /** Where the head of a pin is on the page. */
  spot(run: SewRun, p: Pin): Point & { flat: boolean } { const q = run.spot(p.seam, p.at, run.way(p.at, p.seam) + 0.055 * p.side), s = this.cloth.spot(q.x, q.y); return { ...this.toPage(s.x, TABLE.top + 0.02, s.z), flat: s.flat }; }
  /** The pin under a finger. */
  pick(run: SewRun, x: number, y: number): Pin | undefined {
    let best: Pin | undefined, least = 36;
    for (const p of run.pins) { if (p.seam !== run.seam || p.outAt < Infinity || p.hitAt < Infinity || p.at < run.s) continue; const q = this.spot(run, p), far = Math.hypot(q.x - x, q.y - y); if (q.flat && far < least) { least = far; best = p; } }
    return best;
  }

  update(run: SewRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time; if (run !== this.run) { this.run = run; this.last = t; this.jolt = this.turned = 0; this.snaps = run.snapped; this.bits.clear(); this.lint.clear(); this.cloth.mark(run); }
    const step = Math.min(0.1, Math.max(0, t - this.last)); this.last = t;
    const { cloth, pole } = this, up = run.raised, goes = smooth(-0.15, 1.15, up), hung = Math.max(0, Math.min(1.12, up / 1.15)), away = Math.max(0, t - run.salutedAt - LEAVES), rise = away * away * 16;
    const pose = run.pose; cloth.lay(pose, run.phase === 'done' ? 9 : run.phase === 'swap' ? (t > run.swapAt + SWAP - 0.3 ? run.seam + 1 : run.seam) : run.seam, run.phase === 'sew' ? run.s : run.phase === 'swap' && t > run.swapAt + SWAP - 0.3 ? 0 : 99, hung, still ? 1 : t, rise); cloth.stitch(run.stitches); pole.position.y = rise;
    // What lies on it: everything up to the piece that is being sewn. In the end the rest is on it too, with tape.
    const done = run.each.length, strips: [number, number, number][] = [];
    for (const i of [0, 1, 2] as const) {
      const seam = i + 1, comes = run.phase === 'swap' && run.seam + 1 === seam ? (t - run.swapAt - SWAP + 0.62) / 0.27 : seam <= run.seam ? 1 : 0, taped = run.phase === 'done' && done <= seam, there = taped || comes > 0;
      const bad = done > seam ? Math.max(0, CLEAN - run.each[seam]) * 0.5 : taped ? 0.09 * (i - 0.6) : 0; cloth.piece(i, +there, taped ? 1 - smooth(0, 0.2, run.called - 0.1 * i) : 1 - Math.min(1, comes) ** 2, (i % 2 ? -1 : 1) * bad);
      if (taped) strips.push(...TAPE[seam]);
    }
    if (run.phase === 'done' && !done) strips.push(...TAPE[0]); cloth.stick(run.called > 0.25 ? strips : []);
    cloth.droop(done ? Math.max(0, CLEAN - run.each[0]) * 0.6 : 0.3);

    // The machine. The needle goes down once for every stitch.
    const sews = run.phase === 'sew', v = run.v; this.turned += (v * step * Math.PI * 2) / STITCH; const high = still && v ? 0.4 : 0.5 - 0.5 * Math.cos(this.turned), broken = run.broken;
    this.bar.position.set(UP.x * 0.034 * high, TABLE.top + UP.y * 0.034 * high, 0); if (!sews) this.bar.position.add(this.p.set(UP.x * 0.045, UP.y * 0.045, 0)); this.wheel.rotation.x = still ? 0 : this.turned * 0.5;
    const fresh = (t - run.snapAt - SNAPPED + 0.4) / 0.35; this.needle.visible = !broken || fresh > 0; this.needle.position.y = broken ? 0.05 * (1 - Math.min(1, Math.max(0, fresh))) : 0;
    this.ink.value.setHex(THREADS[Math.min(3, run.phase === 'swap' ? run.seam + 1 : run.seam)]);
    if (run.snapped > this.snaps) { this.snaps = run.snapped; this.jolt = 1.2; this.bad.intensity = 5; for (let k = 0; k < 2; k++) this.bits.add({ x: 0.01, y: TABLE.top + 0.05, z: 0, vx: k ? 0.7 : -0.8, vy: 1.8 + k * 0.5, vz: 0.9 - k * 0.4, life: 0.9, spin: 17 + 9 * k }); for (let k = 0; k < 16; k++) this.lint.add({ x: 0, y: TABLE.top + 0.03, z: 0, vx: chance(k) * 1.6 - 0.8, vy: 0.5 + chance(k + 9), vz: chance(k + 5) * 1.6 - 0.8, life: 0.35 + 0.3 * chance(k + 3), size: 1.5 }); }
    this.bad.intensity *= Math.exp(-step * 5); this.bits.update(step, 6); this.lint.update(step, 4);
    this.off.value += (Math.max(0, Math.min(1, (Math.abs(run.off) - 0.007) / 0.02)) - this.off.value) * Math.min(1, step * 16); this.near.value = sews && run.time > OPENS - 0.8 ? 0.95 : 0;
    this.posePins(run, t); this.poseCrew(run, t, up, still);
    this.show.intensity = 3 * smooth(0.5, 1.4, up); this.lamp.intensity = 0.7 * (1 - 0.6 * goes); if (away > 0 && away - step <= 0) this.jolt = 1.4;
    this.jolt *= Math.exp(-step * 8); const shake = still ? 0 : this.jolt * 0.012 + v * 0.0012; this.look(goes, shake * Math.sin(t * 91), shake * Math.sin(t * 77)); this.arm.pose(this.camera, t - run.salutedAt, still);
  }
  private p = new T.Vector3(); private m = new T.Matrix4(); private q = new T.Quaternion(); private s = new T.Vector3(1, 1, 1); private c = new T.Color();

  private posePins(run: SewRun, t: number): void {
    const { shafts, heads, m, q, p, s, c, cloth } = this, side = new T.Vector3(), rise = new T.Vector3(), way = new T.Vector3(), basis = new T.Matrix4(); let n = 0; this.beat.value = 0;
    run.pins.forEach((pin, i) => {
      const on = run.way(pin.at, pin.seam), seam = run.spot(pin.seam, pin.at, on), top = run.spot(pin.seam, pin.at, on + 0.055 * pin.side), here = cloth.spot(seam.x, seam.y), head = cloth.spot(top.x, top.y), out = t - pin.outAt, comes = pin.seam === run.seam || pin.outAt < Infinity ? 1 : run.phase === 'swap' && pin.seam === run.seam + 1 && t > run.swapAt + SWAP - 0.36 ? 1 : 0;
      if (!comes || pin.hitAt < Infinity || (run.phase === 'done' && pin.outAt === Infinity) || (pin.outAt === Infinity && !(here.flat && head.flat))) return;
      side.set(head.x - here.x, 0, head.z - here.z).normalize(); p.set(here.x, TABLE.top + 0.013, here.z); side.y = 0.12; side.normalize();
      if (out >= 0) { // up and away, and into the cushion
        const k = Math.min(1, out / 0.42), e = k * k * (3 - 2 * k), a = i * 2.4, r = 0.016 + 0.02 * chance(i), to = way.set(CUSHION.x + r * Math.cos(a) * 1.8, CUSHION.y + 0.075, CUSHION.z + r * Math.sin(a) * 1.8);
        if (!pin.outAt) return; const from = this.left.get(i) ?? this.left.set(i, p.clone()).get(i)!; p.lerpVectors(from, to, e); p.y += 0.12 * Math.sin(Math.PI * k); side.lerp(rise.set(r * Math.cos(a) * 14, 1, r * Math.sin(a) * 14).normalize(), Math.min(1, k * 1.6)).normalize();
      } else this.left.delete(i);
      rise.set(0, 1, 0.01); way.crossVectors(side, rise).normalize(); rise.crossVectors(way, side); q.setFromRotationMatrix(basis.makeBasis(side, rise, way));
      // The next one wants to be seen.
      const next = pin === run.nextPin && pin.at - run.s < 0.55, pulse = next ? 0.5 + 0.5 * Math.sin(t * 9) : 0; if (next && out < 0) { this.beat.value = 0.2 + 0.8 * pulse; this.mark.position.set(head.x, TABLE.top + 0.03, head.z); }
      m.compose(p, q, s.setScalar(1 + 0.18 * pulse)); shafts.setMatrixAt(n, m); heads.setMatrixAt(n, m); heads.setColorAt(n, c.setHex(HEADS[i % 4]).multiplyScalar(1 + 0.9 * pulse)); n++;
    });
    shafts.count = heads.count = n; shafts.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true; if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  }
  private left = new Map<number, T.Vector3>();

  private poseCrew(run: SewRun, t: number, up: number, still: boolean): void {
    const { person: p, face } = this.sewer, s = still ? 1 : t, turn = smooth(0.25, 0.95, up), good = run.result.score > 0.55;
    p.body.rotation.y = Math.PI * (1 - turn); p.body.position.set(0, 0, -0.86 - 0.42 * turn);
    if (turn > 0.5) p.hail(smooth(0.05, 0.35, t - run.salutedAt));
    else if (run.phase === 'done') { p.attend(s, 0, 0); face.set(good ? 0.6 : 0.3, good ? -0.8 : 0.8); }
    else {
      const v = run.v / run.rules.speed; p.man(0, -run.at * 2, s); p.easy(); p.head.rotation.x += 0.02 + 0.03 * Math.sin(s * 1.9); p.head.rotation.z = 0.05 * Math.sin(s * 1.1); p.body.updateMatrixWorld(true);
      const swap = run.phase === 'swap' ? Math.sin(Math.min(1, (t - run.swapAt) / SWAP) * Math.PI) : 0, twist = run.phase === 'sew' && run.turning < 1 ? Math.sin(run.turning * Math.PI) : 0, hurt = run.broken ? 1 - Math.min(1, (t - run.snapAt) / 1.1) : 0, j = still ? 0 : 0.003 * v * Math.sin(t * 60);
      for (const i of [0, 1]) p.touch(i, this.p.set((i ? -1 : 1) * (i ? 0.3 : 0.33) + run.at * 0.6, TABLE.top + 0.045 + 0.16 * swap + 0.02 * twist + 0.13 * hurt + j, -0.4 + 0.03 * Math.sin(t * 2.2 + i * 2) * v - 0.06 * hurt + (i ? -0.1 : 0.14) * twist).clone());
      face.set(hurt > 0.2 ? 0.9 : 0.05 + 0.12 * v, hurt > 0.2 ? 1 : Math.abs(run.off) > 0.03 ? 0.8 : -0.3); face.look(-run.off * 2, -0.35);
    }
    this.guests.forEach((g, i) => { if (up > 0.8) g.person.hail(smooth(0.12 + i * 0.12, 0.42 + i * 0.12, t - run.salutedAt)); else g.person.stand(); });
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    this.arm.group.visible = true; this.cloth.showEverything(); this.shafts.count = this.heads.count = 1; this.needle.visible = true; this.bits.add({ y: 1 }); this.bits.update(0.01, 0); this.lint.add({ y: 1 }); this.lint.update(0.01, 0); this.run = null;
  }
}
/** Where the tape goes on a piece that nobody got to: [x, y, turn]. */
const TAPE: [number, number, number][][] = [
  [[0.09, 0.6, 0.1], [0.1, 0.05, -0.15], [0.09, -0.55, 0.08]],
  [[0.8, -0.62, 1.4], [1.28, -0.64, 1.7], [1.76, -0.62, 1.5]],
  [[0.8, 0.1, 0.15], [1.02, -0.4, 0.9], [1.52, -0.38, -0.85], [1.72, 0.12, -0.2]],
  [[0.98, 0.34, -0.75], [1.54, 0.34, 0.8], [1.26, -0.4, 0.06]],
];
