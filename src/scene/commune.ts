import * as T from 'three/webgpu';
import { Fn, atan, float, mix, mx_noise_float, positionLocal, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { GRENADES, OPENS, PASS, REST, SLUMP, STUN, SWAP, ZAP, type HushRun } from '../game/hush';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { TALL, TRAVEL, calmed, casing, daisy, death, deescalator, peace } from './deescalator';
import { drum, rod, Shaft } from './emplacement';
import { ball, bare, bend, chance, fluffy, Puffs } from './fillings';
import { SHELL, TORSO, Form } from './forms';
import { block, grime, kit, plate } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

// The commune: five of the crew on pillows around a low table, which is the lid of a shaft. The one at the back faces you and does the work. One meter
// is one unit, the floor is at zero, and the middle of the circle is at zero too.

const FOV = 38, WALL = -2.05, HOLE = 0.52, TOP = 0.24, PILLOW = 0.11;
const CLOSE = { w: 0.86, y: 0.63, z: -0.5, pitch: 0.17 }, WHOLE = { w: 2.3, y: 0.73, z: -0.2, pitch: 0.24 };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
/** Where they sit: who works, the two beside them, and the two whose backs you see. */
const SEATS = [[0, -1], [-0.76, -0.56], [0.74, -0.6], [-0.78, 0.5], [0.78, 0.5]] as const;
const HELD = V(0, 0.43, -0.56), GUN = V(-0.31, TOP, -0.24), BIN = V(0.26, TOP, -0.13), BOWL = V(0.05, TOP, -0.07);
const SPOT = (i: number) => V((i - 2.5) * 0.084, TOP, 0.395 - 0.011 * (i - 2.5) ** 2);
/** The rainbow on the wall: where its middle is, and how wide. */
const ARCH = { y: 0.64, r: 0.4, band: 0.055 }, MURAL = { w: 3.4, h: 2.6, y: 1.42 };
const BANDS = [0x9a4fd0, 0x2f7fe0, 0x3fae4a, 0xf5d020, 0xf58a1a, 0xe2342b];
const GRIP = 0.082;
const GO = new T.Color(0.35, 2.2, 0.65), WAIT = new T.Color(2.3, 1.05, 0.12);
const rgb = (h: number) => { const c = new T.Color(h); return vec3(c.r, c.g, c.b); };

export class Commune {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 0.5, 30);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 0.5, 30);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private look3 = coating(false); private shaft = new Shaft(HOLE, kit(), 7);
  private key = new T.SpotLight(0xffe0b0, 34, 10, 0.72, 0.6, 1.4); private fill = new T.DirectionalLight(0xffb8b0, 0.95); private rim = new T.DirectionalLight(0x8fa8ff, 0.7); private air = new T.HemisphereLight(0xffe2c4, 0x6a3c50, 0.85); private flash = new T.PointLight(0xffffff, 0, 5, 1.4);
  private table = new T.Group(); private stays: T.InstancedMesh; private shell: T.Mesh; private red: T.Mesh; private blue: T.Mesh; private gone: T.Mesh; private handle: T.Mesh;
  private crew: Person[] = []; private faces: Face[] = []; private hair: T.Mesh[] = [];
  private ring: T.Mesh; private hue = uniform(GO.clone()); private ringOn = uniform(1); private full = uniform(0); private clock = uniform(0); private glow = uniform(0);
  private arrow: T.Mesh; private arrowOn = uniform(0);
  private arcs: T.Mesh; private arcOn = uniform(0); private bolt: T.Mesh; private boltOn = uniform(0);
  private petals: Bits; private smoke = new Puffs(46); private blobs: T.InstancedMesh;
  private run: HushRun | null = null; private last = 0; private upsets = 0; private jolt = 0; private gasp = -9; private stunned = false; private near = 0; private ready = false; private held = 0; private wisp = 0; private breath = 0; private tilt = 0;
  private o = new T.Object3D();

  constructor() {
    const { scene, key, fill, rim, look3 } = this;
    scene.background = new T.Color(0x120a10); scene.environment = reflections(); scene.environmentIntensity = 0.3;
    key.position.set(-1.2, 3.3, 2.1); key.target.position.set(0.05, 0.4, -0.5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.022; key.shadow.radius = 4; key.shadow.camera.near = 1; key.shadow.camera.far = 7;
    fill.position.set(2.4, 1.4, 3); rim.position.set(1.6, 2.4, -1.6); scene.add(key, key.target, fill, rim, this.air, this.flash);
    this.buildRoom(); scene.add(this.shaft.group);

    // The table, and what stands on it.
    const cloth = new T.Mesh(drum([[HOLE - 0.035, 0.0], [HOLE - 0.03, 0.05], [HOLE - 0.04, TOP - 0.02], [HOLE - 0.05, TOP - 0.004], [HOLE - 0.065, TOP], [0, TOP]], 64), this.dyed(0.5, [0x6a2f9a, 0xe0488f, 0xf39a2a, 0xf4d64a])); cloth.castShadow = cloth.receiveShadow = true; this.table.add(cloth); scene.add(this.table);
    const gun = this.solid(deescalator(), this.table); gun.position.copy(GUN); gun.rotation.y = 2.65;
    const b = new Batch(), flower = (x: number, y: number, z: number, r: number, hex?: number, lean = 0.5) => daisy(b, (g) => g.rotateX(lean).translate(x, y, z), r, hex), tin: Coat = { hex: 0xb8231a, rough: 0.45, metal: 0.3, worn: 0.8 };
    // A flower in the muzzle, as it has to be.
    b.add({ hex: 0x4f8a3a, rough: 0.9, metal: 0 }, bend([[GUN.x + 0.0, TOP + TALL - 0.06, GUN.z], [GUN.x + 0.004, TOP + TALL + 0.05, GUN.z + 0.004], [GUN.x + 0.02, TOP + TALL + 0.12, GUN.z + 0.02]], 0.0035, 6, 10)); flower(GUN.x + 0.022, TOP + TALL + 0.122, GUN.z + 0.024, 0.055, undefined, 0.9);
    b.add(tin, drum([[0, 0], [0.066, 0], [0.084, 0.13], [0.09, 0.132], [0.09, 0.14], [0.08, 0.14], [0.064, 0.008], [0, 0.008]], 34).translate(BIN.x, TOP, BIN.z)); b.add({ hex: 0x1a1412, rough: 0.9 }, drum([[0, 0.05], [0.07, 0.05]].reverse() as [number, number][], 24).translate(BIN.x, TOP, BIN.z));
    b.add({ hex: 0xa86c34, rough: 0.9, metal: 0, tile: 'cloth', scale: 0.1 }, drum([[0, 0], [0.07, 0], [0.1, 0.05], [0.104, 0.056], [0.096, 0.056], [0.066, 0.008], [0, 0.008]], 30).translate(BOWL.x, TOP, BOWL.z));
    for (const [x, z, r, h] of [[-0.14, 0.2, 0.026, 0xf6f1e2], [0.27, 0.2, 0.03, 0xf4a8c4], [-0.3, 0.22, 0.024, 0xf6d34a], [0.17, 0.0, 0.022, 0xf6f1e2], [-0.18, -0.22, 0.03, 0xf4a8c4]] as const) flower(x, TOP + 0.006, z, r, h, 0.08);
    this.solid(b.build(), this.table);
    const spare = new T.Mesh(peace().build(), look3); for (const [x, z, a, c] of [[-0.03, 0.01, 1.35, 0.4], [0.025, -0.02, 1.3, -0.5], [0, 0.03, 1.4, 1.2]]) { const m = spare.clone(); m.position.set(BOWL.x + x - 0.05 * Math.sin(a) * Math.cos(c), TOP + 0.045, BOWL.z + z); m.rotation.set(0, c, -a); m.castShadow = true; this.table.add(m); }
    this.stays = new T.InstancedMesh(calmed(), look3, GRENADES); this.stays.castShadow = this.stays.receiveShadow = true; this.stays.frustumCulled = false; this.table.add(this.stays);
    this.shell = this.solid(casing().build(), scene); this.red = this.solid(death(), scene); this.blue = this.solid(peace().build(), scene); this.gone = this.solid(death(), scene);
    const t = new Batch(), wood: Coat = { hex: 0xb9793c, rough: 0.6, metal: 0, worn: 0.3 }; t.add({ hex: 0xd8d4cc, rough: 0.25, metal: 0.9, worn: 0.2 }, rod([0, 0, 0], [0, 0.075, 0], 0.0035, 10), bare(new T.TorusGeometry(0.008, 0.0028, 6, 16)).translate(0, -0.004, 0)); t.add(wood, rod([-0.055, 0.082, 0], [0.055, 0.082, 0], 0.0105, 14), ball(0.014, -0.055, 0.082, 0), ball(0.014, 0.055, 0.082, 0)); this.handle = this.solid(t.build(), scene); // what charges are pulled with, and pushed
    this.seat();

    // The breath of the circle, around what it is for.
    const q = uv().sub(0.5).mul(2), r = q.length(), halo = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    halo.colorNode = this.hue.mul(smoothstep(0.1, 0.0, r.sub(0.84).abs()).pow(1.5).add(smoothstep(1, 0.5, r).mul(smoothstep(0.1, 0.84, r)).mul(0.16))).mul(this.ringOn);
    this.ring = new T.Mesh(new T.PlaneGeometry(2, 2), halo); this.ring.renderOrder = 4; scene.add(this.ring);
    const show = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }); show.colorNode = vec3(2.4, 2.4, 2.1); show.opacityNode = this.arrowOn as never;
const point = (o: number, z: number) => plate([{ x: -0.012 - o, y: -0.042 - o }, { x: 0.012 + o, y: -0.042 - o }, { x: 0.012 + o, y: 0.002 - o }, { x: 0.033 + o * 2.2, y: 0.002 - o }, { x: 0, y: 0.045 + o * 1.5 }, { x: -0.033 - o * 2.2, y: 0.002 - o }, { x: -0.012 - o, y: 0.002 - o }], 0.002, z, 0.0003), dark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }); dark.colorNode = vec3(0.02, 0.05, 0.03); dark.opacityNode = this.arrowOn.mul(0.8) as never;
    this.arrow = new T.Mesh(point(0, 0), show); this.arrow.renderOrder = 7; const edge = new T.Mesh(point(0.006, -0.002), dark); edge.renderOrder = 6; this.arrow.add(edge); scene.add(this.arrow);

    // What peace looks like when it gets out.
    this.arcs = this.lightning(SEATS.map(([x, z]) => [V(0, 0.5, 0.1), V(x * 0.92, 0.78, z * 0.92)]), this.arcOn); this.bolt = this.lightning([[HELD.clone().add(V(0, 0.1, 0.02)), V(-0.03, 1.02, -0.86)], [HELD.clone().add(V(0, 0.1, 0.03)), V(0.24, 0.66, -0.78)], [HELD.clone().add(V(0, 0.1, 0.03)), V(-0.24, 0.68, -0.78)]], this.boltOn);
    this.petals = new Bits(bare(new T.SphereGeometry(0.014, 6, 4).scale(1.6, 0.25, 0.9)), new T.MeshStandardMaterial({ color: 0xf6e8ea, roughness: 0.8 }), 60, (o, p) => { o.rotation.set(p.spin * p.age, p.spin * p.age * 0.7, p.spin); o.scale.setScalar(p.size); }); scene.add(this.petals.mesh, this.smoke.mesh);
    const wax = new T.MeshBasicMaterial({ color: new T.Color(3.2, 0.75, 0.1), fog: false }); this.blobs = new T.InstancedMesh(new T.SphereGeometry(0.03, 12, 9), wax, 5); this.blobs.frustumCulled = false; scene.add(this.blobs);
  }
  private solid(g: T.BufferGeometry, to: T.Object3D, m: T.Material = this.look3): T.Mesh { const q = new T.Mesh(g, m); q.castShadow = q.receiveShadow = true; to.add(q); return q; }

  /** Cloth that was tied in knots and dyed: a spiral of colors that run into each other. `big` is how far out it goes. */
  private dyed(big: number, hues: number[]): T.MeshStandardNodeMaterial {
    const m = new T.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 }), p = positionLocal.xz.div(big), r = p.length().add(positionLocal.y.mul(-0.9)), a = atan(p.y, p.x), n = mx_noise_float(vec2(p.x, p.y).mul(3.1)).mul(0.45).add(mx_noise_float(vec2(p.x, p.y).mul(9)).mul(0.22));
    m.colorNode = Fn(() => { const k = a.div(6.2832).mul(2).add(r.mul(1.9)).add(n.mul(0.5)).fract().mul(hues.length).toVar(), c = vec3(0).toVar(); hues.forEach((h, i) => { const d = k.sub(i + 0.5).abs(), near = d.min(float(hues.length).sub(d)); c.addAssign(rgb(h).mul(smoothstep(0.85, 0.15, near))); }); const streak = smoothstep(0.15, 0.95, sin(r.mul(34).add(n.mul(9)).add(a.mul(3))).mul(0.5).add(0.5)); return mix(c, vec3(0.92, 0.86, 0.74), streak.mul(0.3)).mul(0.72); })();
    return m;
  }
  /** Ribbons from one place to another, with a current that never takes the same way twice. */
  private lightning(ways: T.Vector3[][], on: { value: number }): T.Mesh {
    const at: number[] = [], side: number[] = [], wide = V();
    for (const [a, c] of ways) { wide.copy(c).sub(a).cross(V(0, 0.2, 1)).normalize().multiplyScalar(0.14); const p = [a.clone().sub(wide), a.clone().add(wide), c.clone().sub(wide), c.clone().add(wide)]; for (const [i, u, v] of [[0, 0, 0], [1, 1, 0], [2, 0, 1], [1, 1, 0], [3, 1, 1], [2, 0, 1]]) { at.push(...p[i].toArray()); side.push(u, v); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(side, 2));
    const m = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide }), q = uv(), line = (k: number) => { const n = texture(grime, vec2(q.y.mul(0.5 * k).add(this.clock.mul(1.3 * k)), positionLocal.x.mul(0.4).add(this.clock.mul(2.1)))).r.sub(0.5).mul(q.y.mul(3.1416).sin()).mul(1.5); return smoothstep(0.1, 0, q.x.sub(0.5).sub(n).abs()).pow(2.5); };
    m.colorNode = vec3(0.9, 2.3, 5.2).mul(line(1).add(line(1.9).mul(0.7))).mul(on as never); const mesh = new T.Mesh(g, m); mesh.renderOrder = 6; mesh.frustumCulled = false; this.scene.add(mesh); return mesh;
  }

  private buildRoom(): void {
    const { scene } = this, b = new Batch(), W = 1.95, wall: Coat = { hex: 0x4c4a44, tile: 'wall', rough: 0.65, metal: 0.25, scale: 0.85 }, cloth = (hex: number): Coat => ({ hex, rough: 0.95, metal: 0, tile: 'cloth', scale: 0.25, worn: 0 }), wood: Coat = { hex: 0xa9743f, rough: 0.8, metal: 0, worn: 0.3 };
    const flat = (r: number, y: number, m: T.Material) => { const hole = new T.Path(); hole.absarc(0, 0, HOLE, 0, Math.PI * 2, true); const s = new T.Shape(); s.absellipse(0, 0, r, r * 1.35, 0, Math.PI * 2, false, 0); s.holes.push(hole); const q = new T.Mesh(bare(new T.ShapeGeometry(s, 64).rotateX(-Math.PI / 2)).translate(0, y, 0), m); q.receiveShadow = true; scene.add(q); };
    const ground = new T.Shape([[-W, -3.2], [W, -3.2], [W, 2.2], [-W, 2.2]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(0, 0, HOLE + 0.02, 0, Math.PI * 2, true); ground.holes.push(hole);
    b.add({ hex: 0x565c5a, tile: 'floor', rough: 0.5, metal: 0.4, scale: 0.8 }, bare(new T.ShapeGeometry(ground, 40).rotateX(-Math.PI / 2))); flat(1.86, 0.012, this.dyed(1.5, [0xb5401c, 0xe08a1e, 0x2f8f8a, 0x8a2f6a]));
    b.add(wall, block(0, 1.7, WALL - 0.1, W * 2, 3.5, 0.14, 0.01)); for (const s of [-1, 1]) b.add(wall, block(s * W, 1.7, -0.4, 0.1, 3.5, 3.4, 0.01));
    // Curtains on both sides, in folds, and beads in front of them.
    for (const s of [-1, 1]) { const hues = s < 0 ? [0x7a2f8a, 0xa23f9a] : [0xc2571c, 0xdd7a24]; for (let i = 0; i < 9; i++) b.add(cloth(hues[i % 2]), drum([[0.05, 0.02], [0.06, 0.3], [0.045, 1.4], [0.05, 2.9]], 10).scale(1.25, 1, 0.8).translate(s * (W - 0.12 + 0.04 * (i % 2)), 0, WALL + 0.12 + i * 0.13));
      for (let i = 0; i < 9; i++) for (let k = 0; k < 15; k++) b.add({ hex: [0xe8a512, 0xd9482b, 0x3f9fae, 0xf1e6cc][(i + k * 2) % 4], rough: 0.3, metal: 0, worn: 0 }, bare(new T.OctahedronGeometry(0.017, 1)).translate(s * (1.36 + i * 0.045), 2.62 - k * 0.085 - 0.02 * chance(i), WALL + 0.16)); b.add(wood, rod([s * 1.3, 2.66, WALL + 0.16], [s * 1.8, 2.66, WALL + 0.16], 0.014, 8)); }
    // Lamps of paper on a string, and a lava lamp on a stack of records.
    const wire = (x: number) => 2.38 - 0.2 * Math.cos((x / 1.6) * 1.5708); b.add({ hex: 0x2a1c18, rough: 0.9 }, bend([-1.6, -0.8, 0, 0.8, 1.6].map((x) => [x, wire(x), -1.5]), 0.005, 5, 30));
    [[-1.15, 0xff9a3c, 0.13], [-0.55, 0xf0588c, 0.11], [0.05, 0xffd24a, 0.14], [0.62, 0x53c0a0, 0.11], [1.2, 0xb070e0, 0.13]].forEach(([x, hex, r]) => b.add({ hex, rough: 0.9, metal: 0, glow: 0.9 }, ...Array.from({ length: 7 }, (_, i) => { const a = ((i + 0.5) / 7 - 0.5) * 2.9; return drum([[Math.cos(a - 0.2) * r * 0.96, Math.sin(a - 0.2) * r], [Math.cos(a) * r * 1.03, Math.sin(a) * r], [Math.cos(a + 0.2) * r * 0.96, Math.sin(a + 0.2) * r]], 20).translate(x, wire(x) - r - 0.02, -1.5); })));
    const L = V(1.24, 0, -1.55); b.add(wood, block(L.x, 0.2, L.z, 0.42, 0.4, 0.34, 0.01)); b.add({ hex: 0xd8a24a, rough: 0.3, metal: 0.8 }, drum([[0, 0.4], [0.07, 0.4], [0.045, 0.49], [0.056, 0.5]], 24).translate(L.x, 0, L.z), drum([[0.04, 0.8], [0.03, 0.87], [0, 0.875]], 24).translate(L.x, 0, L.z)); b.add({ hex: 0xe83a8a, rough: 0.15, metal: 0, glow: 0.5 }, drum([[0.056, 0.5], [0.062, 0.56], [0.04, 0.8]], 24).translate(L.x, 0, L.z));
    // A guitar that somebody has just put down.
    const body = new T.Shape(); body.moveTo(0, -0.24); body.bezierCurveTo(0.24, -0.25, 0.22, 0, 0.12, 0.03); body.bezierCurveTo(0.2, 0.12, 0.13, 0.24, 0, 0.23); body.bezierCurveTo(-0.13, 0.24, -0.2, 0.12, -0.12, 0.03); body.bezierCurveTo(-0.22, 0, -0.24, -0.25, 0, -0.24);
    const tip = (g: T.BufferGeometry) => g.rotateZ(0.16).rotateX(-0.2).translate(-1.22, 0.32, -1.66); b.add({ hex: 0xd08a3a, rough: 0.3, metal: 0, worn: 0.2 }, tip(bare(new T.ExtrudeGeometry(body, { depth: 0.08, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 14 })))); b.add({ hex: 0x1c120c, rough: 0.6, metal: 0 }, tip(drum([[0, 0], [0.045, 0]].reverse() as [number, number][], 22).rotateX(Math.PI / 2).translate(0, 0.04, 0.0905)), tip(block(0, 0.42, 0.095, 0.045, 0.6, 0.016, 0.003)), tip(block(0, 0.76, 0.088, 0.07, 0.13, 0.014, 0.004)), tip(block(0, -0.12, 0.095, 0.13, 0.02, 0.014, 0.003))); b.add({ hex: 0xe8e0d0, rough: 0.3, metal: 0.6 }, ...[-2, -1, 0, 1, 2].map((i) => tip(block(i * 0.007, 0.28, 0.105, 0.0012, 0.8, 0.0012, 0))));
    // Their pillows.
    SEATS.forEach(([x, z], i) => { const hex = [0xd9482b, 0x3f8f9f, 0xe8a512, 0x8a3f9a, 0x5f9a3f][i], turn = (g: T.BufferGeometry) => g.rotateY(Math.atan2(x, z) + 0.12 * (i - 2)).translate(x * 1.03, 0.012, z * 1.03); b.add(cloth(hex), turn(ball(1, 0, 0.06, 0, 0.34, 0.075, 0.32, 26))); b.add({ hex: 0xf3e4c0, rough: 0.95, metal: 0 }, turn(bare(new T.TorusGeometry(0.325, 0.009, 6, 40).rotateX(Math.PI / 2).scale(1.03, 1, 0.97).translate(0, 0.06, 0)))); for (const c of [0.785, 2.356, 3.927, 5.498]) b.add({ hex: 0xf3c33a, rough: 0.9, metal: 0 }, turn(ball(0.022, Math.sin(c) * 0.345, 0.05, Math.cos(c) * 0.33))); });
    const room = new T.Mesh(b.build(), this.look3); room.receiveShadow = true; scene.add(room);
  }

  /** What is painted and written there. Not before the letters are loaded. */
  private letter(): void {
    this.ready = true; const c = document.createElement('canvas'), N = 1024, H = 1024, WALLS = 784; c.width = N; c.height = H; const g = c.getContext('2d')!, font = (px: number) => { g.font = `700 ${px}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; };
    const px = N / MURAL.w, my = WALLS - (ARCH.y - (MURAL.y - MURAL.h / 2)) * px; // the middle of the sun is the middle of the rainbow
    g.fillStyle = '#f2c98a'; g.fillRect(0, 0, N, WALLS); for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.2832; g.fillStyle = ['#e58a2c', '#f6ddb0', '#d9602a', '#f4bd55'][i % 4]; g.beginPath(); g.moveTo(N / 2, my); g.arc(N / 2, my, 1300, a, a + 6.2832 / 28 + 0.002); g.fill(); }
    const bloom = (x: number, y: number, r: number, hue: string, eye = '#f6c62a') => { g.fillStyle = hue; for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.2832 + x; g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.45, r * 0.33, a, 0, 7); g.fill(); } g.fillStyle = eye; g.beginPath(); g.arc(x, y, r * 0.32, 0, 7); g.fill(); };
    for (const [x, y, r, h] of [[120, 560, 62, '#e0488f'], [905, 575, 66, '#7a3fb0'], [66, 300, 44, '#fff6e2'], [960, 330, 48, '#fff6e2'], [226, 690, 46, '#fff6e2'], [800, 700, 44, '#e0488f'], [205, 420, 34, '#2f8f9f'], [835, 440, 36, '#d9402a'], [300, 170, 30, '#7a3fb0'], [735, 175, 32, '#2f8f9f'], [60, 700, 40, '#d9402a'], [965, 715, 42, '#2f8f9f']] as const) bloom(x, y, r, h);
    g.fillStyle = '#6a2f8a'; g.beginPath(); g.moveTo(130, 62); g.quadraticCurveTo(N / 2, 18, N - 130, 62); g.lineTo(N - 138, 158); g.quadraticCurveTo(N / 2, 114, 138, 158); g.fill(); font(74); g.fillStyle = '#fff3d6'; g.fillText('GIVE PEACE A TRIGGER', N / 2, 92, 700);
    // Two signs from the last march, and a label each for the bin and the bowl.
    const sign = (x: number, y: number, w: number, h: number, ground: string, ink: string, ...words: string[]) => { g.fillStyle = ground; g.fillRect(x, y, w, h); g.fillStyle = ink; const size = Math.min(56, (h / words.length) * 0.86); font(size); words.forEach((q, i) => g.fillText(q, x + w / 2, y + (h * (i + 0.55)) / words.length, w - 22)); };
    sign(0, WALLS, 300, 240, '#f6efe0', '#c2321c', 'MAKE ARCS,', 'NOT', 'CRATERS'); sign(300, WALLS, 300, 240, '#f4d64a', '#3f2a7a', 'HUGS,', 'NOT BUGS'); sign(600, WALLS, 210, 80, '#1a1412', '#ffe9d0', 'DEATH'); sign(600, WALLS + 80, 210, 80, '#f6efe0', '#2f6fc0', 'PEACE');
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    const m = this.mural.material as T.MeshStandardNodeMaterial; this.paper.value = t; m.needsUpdate = false; (this.signs.material as T.MeshStandardMaterial).map = t;
  }
  private paper = texture(blank()); private mural!: T.Mesh; private signs!: T.Mesh;

  /** The wall with the rainbow, which gets one color for each grenade, and the signs. */
  private paint(): void {
    const m = new T.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 }), at = uv(), p = vec2(at.x.sub(0.5).mul(MURAL.w), at.y.mul(MURAL.h).add(MURAL.y - MURAL.h / 2 - ARCH.y)), r = p.length(), k = r.sub(ARCH.r).div(ARCH.band), n = k.floor(), low = smoothstep(-0.006, 0.006, p.y), inside = smoothstep(0, 0.06, k).mul(smoothstep(GRENADES, GRENADES - 0.06, k)).mul(low);
    const hue = Fn(() => { const c = vec3(0).toVar(); BANDS.forEach((h, i) => c.addAssign(rgb(h).mul(n.equal(i).select(1, 0)))); return c; })(), way = atan(p.y, p.x.negate()).div(Math.PI), lit = smoothstep(way.sub(0.04), way.add(0.02), this.full.sub(n)).mul(inside);
    // The peace sign that whoever works has for a halo.
    const R = 0.315, line = 0.021, edge = (d: T.Node<'float'>) => smoothstep(line + 0.003, line - 0.003, d), bar = edge(p.x.abs()).max(edge(p.x.abs().add(p.y).abs().mul(0.7071)).mul(smoothstep(0.004, -0.004, p.y))).mul(smoothstep(R + 0.002, R - 0.004, r)), sign = bar.max(edge(r.sub(R).abs())), disc = smoothstep(R + 0.05, R + 0.045, r);
    const puffs = ([[0, 0, 0.13], [0.14, -0.03, 0.1], [-0.14, -0.03, 0.1], [0.07, 0.06, 0.095], [-0.08, 0.055, 0.09]] as const).map(([x, y, q]) => vec2(p.x.abs().sub(ARCH.r + ARCH.band * 3 + x), p.y.sub(y - 0.01)).length().sub(q)).reduce((u, v) => u.min(v) as never), cloud = smoothstep(0.003, -0.003, puffs); // what the rainbow ends in
    const wall = texture(this.paper.value, vec2(at.x, at.y.mul(784 / 1024).add(240 / 1024))); this.paper = wall as never;
    m.colorNode = Fn(() => { const c = wall.rgb.mul(0.8).toVar(); c.assign(mix(c, hue.mul(mix(float(0.2), float(0.85), lit)).add(vec3(0.1, 0.09, 0.09).mul(lit.oneMinus())), inside)); c.assign(mix(c, vec3(0.92, 0.88, 0.8).mul(smoothstep(0.02, -0.12, puffs).mul(0.25).add(0.75)), cloud)); c.assign(mix(c, vec3(0.16, 0.05, 0.24), disc)); return mix(c, vec3(0.95, 0.9, 0.8), sign); })();
    m.emissiveNode = hue.mul(lit).mul(cloud.oneMinus()).mul(this.glow.mul(1.2).add(0.42)).add(vec3(1, 0.92, 0.75).mul(sign).mul(this.glow.mul(1.1).add(0.1)));
    this.mural = new T.Mesh(new T.PlaneGeometry(MURAL.w, MURAL.h), m); this.mural.position.set(0, MURAL.y, WALL); this.mural.receiveShadow = true; this.scene.add(this.mural);
    const sheet = (x: number, y: number, w: number, h: number, wide: number, at2: (g: T.BufferGeometry) => T.BufferGeometry) => { const g = new T.PlaneGeometry(wide, (wide * h) / w), q = g.attributes.uv; for (let i = 0; i < q.count; i++) q.setXY(i, (x + q.getX(i) * w) / 1024, (1024 - (784 + y + h) + q.getY(i) * h) / 1024); return at2(g); };
    const list = [sheet(0, 0, 300, 240, 0.52, (g) => g.rotateZ(0.13).rotateY(0.25).translate(-1.02, 1.62, WALL + 0.14)), sheet(300, 0, 300, 240, 0.48, (g) => g.rotateZ(-0.11).rotateY(-0.25).translate(1.02, 1.56, WALL + 0.14)), sheet(600, 0, 210, 80, 0.12, (g) => g.translate(BIN.x, TOP + 0.078, BIN.z + 0.0805)), sheet(600, 80, 210, 80, 0.09, (g) => g.rotateX(-0.45).translate(BOWL.x, TOP + 0.03, BOWL.z + 0.0985))];
    const one = (l: T.BufferGeometry[]) => { const g = new T.BufferGeometry(); for (const [n, s] of [['position', 3], ['normal', 3], ['uv', 2]] as const) g.setAttribute(n, new T.Float32BufferAttribute(l.flatMap((q) => [...q.toNonIndexed().attributes[n].array]), s)); return g; };
    const ink = new T.MeshStandardMaterial({ map: blank(), roughness: 0.9 }); this.signs = new T.Mesh(one(list.slice(0, 2)), ink); this.signs.receiveShadow = true; this.scene.add(this.signs); this.table.add(new T.Mesh(one(list.slice(2)), ink));
    const sticks = new Batch().add({ hex: 0xb98a52, rough: 0.9, metal: 0 }, block(0, -0.45, 0, 0.032, 1.3, 0.02, 0.003).rotateZ(0.13).translate(-1.02, 1.62, WALL + 0.11), block(0, -0.45, 0, 0.032, 1.3, 0.02, 0.003).rotateZ(-0.11).translate(1.02, 1.56, WALL + 0.11)); this.scene.add(new T.Mesh(sticks.build(), this.look3));
  }

  /** Five of them, dressed for the occasion over what they have to wear. */
  private seat(): void {
    const patch: [number, [number, number], number, number][] = [[0xe8822a, [0xf2d04a, 0xb8347a], 1, 0x5b3320], [0x4a9fae, [0xf0e2b0, 0x7a3f9a], 0, 0x1a120e], [0xc2478a, [0xf3b53a, 0x3f8f9f], 3, 0xb0602a], [0x6fae4a, [0xf2e04a, 0x2f7f9f], 2, 0x120d0a], [0x8a4fb0, [0xf08ab0, 0xf3c33a], 1, 0xc9a04a]];
    // A knitted blanket over every lap, in zigzags.
    const knit = new T.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }), q = positionLocal, row = q.z.mul(3.6).add(q.x.mul(5).fract().sub(0.5).abs().mul(0.75)).add(8), n = row.fract().mul(5).floor(), wool = [0x7a3b1c, 0xe08a1e, 0xf1e2bd, 0x2f8f8a, 0xc23f22];
    knit.colorNode = Fn(() => { const c = vec3(0).toVar(); wool.forEach((h, i) => c.addAssign(rgb(h).mul(n.equal(i).select(1, 0)))); return c.mul(sin(row.mul(190)).mul(sin(q.x.mul(150))).mul(0.16).add(0.72)); })();
    patch.forEach(([hex, two, skin, fur], i) => {
      const p = new Person(skin), [x, z] = SEATS[i], band: Coat = { hex: [0x7a2f9a, 0xe8a512, 0x2f8fae, 0xd9482b, 0xf1e6cc][i], rough: 0.9, metal: 0, tile: 'cloth', scale: 0.1, worn: 0 };
      p.wear({ suit: { hex, rough: 0.95, patch: two }, trim: { hex: 0xf3e4c0, rough: 0.9 } }); p.bare(); p.body.position.set(x, 0, z); p.body.rotation.y = Math.atan2(x, z); this.scene.add(p.body); this.crew.push(p);
      const lap = this.solid(new T.SphereGeometry(1, 30, 14, 0, 6.2832, 0, 1.75), p.body, knit); lap.scale.set(0.47, 0.15, 0.33); lap.position.set(0, PILLOW + 0.055, -0.21);
      if (i < 3) { const f = new Face(fur, i !== 1, skin, 1.4); p.head.add(f.group); this.faces.push(f); }
      const back = (g: T.BufferGeometry) => g.rotateY(Math.PI), b = new Batch(), chest = new Batch();
      b.add(band, back(SHELL.ring(0.185, 0.213, i === 2 || i === 3 ? 0.012 : 0.021))); const [fx, fy, fz] = SHELL.point(0.2, i === 2 ? -0.7 : 0.7, i === 2 || i === 3 ? 0.022 : 0.03); daisy(b, (g) => back(g.rotateX(Math.PI / 2).rotateY(i === 2 ? -0.7 : 0.7).translate(fx, fy, fz)), 0.034, i % 2 ? 0xf4a8c4 : 0xf6f1e2);
      if (i === 0) { const wire: Coat = { hex: 0xd8a63a, rough: 0.25, metal: 0.9, worn: 0 }; for (const s of [-1, 1]) { b.add({ hex: 0xe0568c, rough: 0.1, metal: 0, worn: 0 }, bare(new T.CylinderGeometry(0.0235, 0.0235, 0.002, 24).rotateX(Math.PI / 2)).translate(s * 0.036, 0.107, -0.1205)); b.add(wire, bare(new T.TorusGeometry(0.0245, 0.0018, 6, 28)).translate(s * 0.036, 0.107, -0.1205), bend([[s * 0.06, 0.112, -0.12], [s * 0.09, 0.114, -0.085], [s * 0.099, 0.112, 0]], 0.0016, 5, 10)); } b.add(wire, bend([[-0.0125, 0.112, -0.122], [0, 0.117, -0.126], [0.0125, 0.112, -0.122]], 0.0016, 5, 8)); }
      this.solid(b.build(), p.head);
      // Flowers around the neck.
      for (let k = 0; k < 15; k++) { const a = (k / 15) * 6.283, y = 0.345 - 0.1 * Math.cos(a), [u, v, w] = TORSO.point(y, a, 0.028); daisy(chest, (g) => back(g.rotateX(Math.PI / 2 - 0.3).rotateY(a).translate(u, v, w)), 0.031, [0xf6f1e2, 0xf4a8c4, 0xf6d34a][k % 3]); }
      this.solid(chest.build(), p.neck.bones[0]);
      const wig = i === 2 || i === 3 ? this.solid(new T.SphereGeometry(i === 2 ? 0.185 : 0.17, 22, 16).translate(0, 0.2, 0.035), p.head, fluffy(fur)) : this.solid(this.locks(fur), p.head); this.hair.push(wig);
    });
    this.paint();
  }
  /** Hair that nobody has cut since the last election: parted in the middle, and down over the shoulders. */
  private locks(hex: number): T.BufferGeometry {
    const b = new Batch(), head = new Form([[-0.2, 0.15, 0.07, 0.13, 2.4], [-0.1, 0.143, 0.09, 0.128, 2.3], [0, 0.118, 0.1, 0.125, 2.2], [0.1, 0.116, 0.116, 0.14, 2.2], [0.2, 0.113, 0.12, 0.142, 2.1], [0.26, 0.09, 0.098, 0.115, 2], [0.295, 0.045, 0.05, 0.058, 2], [0.304, 0.002, 0.002, 0.002, 2]]), coat: Coat = { hex, rough: 0.7, metal: 0, worn: 0 }, N = 44;
    for (let i = 0; i < N; i++) { const a0 = 0.72 + (i / (N - 1)) * (6.283 - 1.44), len = -0.17 + 0.05 * chance(i * 3), pts = [0.302, 0.285, 0.25, 0.2, 0.12, 0.03, -0.07, len].map((y, k) => { const a = Math.PI + (a0 - Math.PI) * [1.29, 1.28, 1.25, 1.12, 1, 1, 1, 1][k], [x, yy, z] = head.point(Math.max(-0.195, y), a, 0.006 + 0.006 * chance(i + k * 7)); return [-x, yy, -z]; }); b.add({ ...coat, hex: chance(i * 11) > 0.5 ? hex : new T.Color(hex).multiplyScalar(1.35).getHex() }, bend(pts, 0.0135, 6, 14)); }
    b.add(coat, ball(1, 0, 0.288, 0.012, 0.062, 0.024, 0.062, 16)); return b.build();
  }

  resize(w: number, h: number): void { this.size = { w, h }; this.look(0, 0); }
  private look(dx: number, dy: number): void {
    const { w, h } = this.size, { top, bottom } = this.clear, k = this.near, half = Math.tan((FOV * Math.PI) / 360), mixed = (a: number, b: number) => a + (b - a) * k;
    for (const [c, a, open, slide] of [[this.camera, w / h, Math.max(0.3, (h - top - bottom) / h), (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 1, 0]] as const) {
      const far = (f: typeof CLOSE) => Math.max(f.w / 2 / (half * a), (f.w * 1.18) / 2 / (half * open)), d = mixed(far(WHOLE), far(CLOSE)), pitch = mixed(WHOLE.pitch, CLOSE.pitch), y = mixed(WHOLE.y, CLOSE.y) - slide * 2 * half * d, z = mixed(WHOLE.z, CLOSE.z);
      if (c.aspect !== a) { c.aspect = a; c.updateProjectionMatrix(); }
      c.position.set(dx, y + dy + Math.sin(pitch) * d, z + Math.cos(pitch) * d); c.lookAt(dx, y + dy, z); c.updateMatrixWorld();
    }
  }
  /** Where the grenade is on the page. */
  get spot(): { x: number; y: number } { const v = HELD.clone().add(V(0, 0.07, 0)).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: HushRun, dt: number, still: boolean): void {
    if (!this.ready) this.letter();
    const t = run.time;
    if (run !== this.run) { this.run = run; this.last = t; this.jolt = 0; this.upsets = run.upsets; this.gasp = run.gaspAt; this.stunned = run.since > STUN; this.held = 0;  this.full.value = run.peace; this.petals.clear(); this.smoke.clear(); this.breath = run.air; }
    const step = Math.min(0.5, Math.max(0, t - this.last)), k = still ? 0 : t, { since } = run; this.last = t; this.clock.value = still ? 2 : (t * 1) % 600;
    this.breath += (run.air - this.breath) * (1 - Math.exp(-step * 20));
    const sunk = this.shaft.update(run.leaving, this.camera); this.table.position.y = -sunk; this.table.visible = sunk < 9;
    this.near = smooth(0.25, OPENS, t) * (1 - smooth(1.2, 2.4, since));
    this.full.value = run.peace > this.full.value ? Math.min(run.peace, this.full.value + step / 0.75) : run.peace; this.glow.value = run.good ? smooth(0, 0.9, since) * (0.75 + 0.25 * Math.sin(k * 2.2)) : 0;
    this.happen(run, still); this.poseGrenades(run, k); this.poseCrew(run, k, still, step);

    // The ring breathes with them, and its color says what to do. So do its size and the arrow.
    const on = run.open && run.way !== 0, wait = !run.out; this.ringOn.value += ((on ? 1 : 0) - this.ringOn.value) * (1 - Math.exp(-step * 12)); this.ring.visible = this.ringOn.value > 0.01; this.ring.position.set(0, HELD.y + 0.1, HELD.z - 0.05); this.ring.scale.setScalar(0.145 + 0.125 * this.breath); this.hue.value.lerp(wait ? WAIT : GO, 1 - Math.exp(-step * 22));
    const s = (k * 1.1) % 1; this.arrowOn.value = on && !wait ? (still ? 0.9 : Math.min(1, s * 5, (1 - s) * 3)) : 0; this.arrow.visible = this.arrowOn.value > 0.01; this.arrow.rotation.z = run.way < 0 ? Math.PI : 0; this.arrow.position.set(0.098, HELD.y + 0.09 + run.way * (still ? 0 : (s - 0.5) * 0.11), HELD.z + 0.08);

    const shock = run.stage === 'shock' && run.last.kind === 'zap' && run.doneAt === Infinity ? 1 - smooth(0.6, 0.9, t - run.last.at) : 0, stun = run.good && since > STUN ? 1 - smooth(0.75, 1.05, since - STUN) : 0, flick = still ? 0.8 : 0.65 + 0.35 * Math.sin(t * 73) * Math.sin(t * 41);
    this.boltOn.value = shock * flick; this.bolt.visible = shock > 0; this.arcOn.value = stun * flick; this.arcs.visible = stun > 0;
    const bang = Math.max(run.last.kind === 'bang' ? Math.exp(-(t - run.last.at) * 11) : 0, !run.good && since > STUN ? Math.exp(-(since - STUN) * 11) : 0); this.flash.color.setRGB(bang > 0.02 ? 1 : 0.55, bang > 0.02 ? 0.62 : 0.8, bang > 0.02 ? 0.3 : 1); this.flash.position.set(0, 0.75, -0.28); this.flash.intensity = bang * 13 + (shock + stun * 1.6) * flick * 5;
    const alarm = run.omen?.kind === 'guns' && t >= run.omen.from ? 1 : 0, shot = run.gaspKind === 'guns' ? t - run.gaspAt : 9; this.key.intensity = 34 * (1 - 0.3 * alarm * (0.5 + 0.5 * Math.sin(k * 21))) * (shot < 0.6 ? 0.75 + 0.25 * Math.cos(shot * 60) * +!still : 1);

    const { o } = this; for (let i = 0; i < 5; i++) { const u = (k * 0.035 * (1 + 0.3 * chance(i)) + chance(i * 7)) % 1, up = 0.5 - 0.5 * Math.cos(u * 6.283); o.position.set(1.24 + 0.012 * Math.sin(i * 2 + k * 0.3), 0.53 + 0.24 * up, -1.55 + 0.047 - 0.02 * up); o.rotation.set(0, 0, 0); o.scale.set(0.55 + 0.3 * chance(i), 0.6 + 0.5 * chance(i + 3), 0.45); o.updateMatrix(); this.blobs.setMatrixAt(i, o.matrix); } this.blobs.instanceMatrix.needsUpdate = true;
    if (!still && (this.wisp += step) > 0.5) { this.wisp = 0; this.smoke.add(1.06, 0.5, -1.5, 0.01, 0.13, 0.05, 3.4, [0.7, 0.66, 0.66, 0.13]); }
    this.petals.update(step, 0.9, 0.02); this.smoke.update(step, this.camera.quaternion);
    this.jolt *= Math.exp(-step * 6); const shake = still ? 0 : this.jolt * 0.016 + 0.04 * this.shaft.shakes; this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private happen(run: HushRun, still: boolean): void {
    const puff = (x: number, y: number, z: number, n: number) => { for (let i = 0; i < n; i++) this.smoke.add(x + (chance(i) - 0.5) * 0.2, y + (chance(i * 3) - 0.3) * 0.2, z + 0.1, (chance(i * 5) - 0.5) * 0.9, 0.2 + chance(i * 7) * 0.6, 0.24 + 0.2 * chance(i), 1.2 + 0.9 * chance(i * 9), [0.1, 0.09, 0.09, 0.8]); }, shed = (n: number) => { for (let i = 0; i < n; i++) { const a = chance(i * 3) * 6.283; this.petals.add({ x: Math.cos(a) * 0.15, y: 0.75 + 0.2 * chance(i), z: -0.75 + Math.sin(a) * 0.1, vx: Math.cos(a) * 1.3 * chance(i + 5), vy: 0.7 + chance(i * 7) * 1.1, vz: 0.4 + Math.sin(a) * 0.6, life: 1.8 + chance(i), size: 0.8 + 0.6 * chance(i * 2), spin: 5 }); } };
    if (run.upsets > this.upsets) { this.jolt = 1; if (run.last.kind === 'bang') { if (!still) { puff(0, 0.62, -0.5, 16); shed(26); } } } this.upsets = run.upsets;
    if (run.gaspAt > this.gasp) { this.gasp = run.gaspAt; if (run.gaspKind === 'guns') this.jolt = 1; else { this.jolt = 0.25; if (!still) for (let i = 0; i < 14; i++) this.petals.add({ x: 0.5, y: 0.95, z: -0.52, vx: -1.2 - chance(i) * 1.2, vy: 0.3 + 0.6 * chance(i * 3), vz: 0.5 + chance(i * 5) * 0.8, life: 1.2 + chance(i), size: 0.8, spin: 7 }); } }
    if (!this.stunned && run.since >= STUN) { this.stunned = true; this.jolt = run.good ? 0.6 : 1; if (!run.good) { if (!still) { puff(0, 0.6, -0.3, 22); shed(34); } } else if (!still) shed(20); }
  }

  /** The one in the hands, what comes out of it, what goes in, and the ones that are done. */
  private poseGrenades(run: HushRun, k: number): void {
    const { shell, red, blue, gone, o } = this, { stage, staged, moved } = run, live = run.doneAt === Infinity || stage === 'rest', n = run.peace, at = HELD.clone(), turn = V();
    const come = stage === 'pass' ? 1 - smooth(0, PASS, staged) : 0; at.x -= 0.62 * come; at.z += 0.12 * come; at.y += 0.07 * Math.sin(come * 3.1416); turn.z = 0.5 * come;
    const rest = stage === 'rest' ? smooth(0.08, REST, staged) : 0; if (rest) { const to = SPOT(n - 1); at.lerp(to, rest); at.y += 0.16 * Math.sin(rest * 3.1416); }
    const shake = run.upset > 0 && run.open ? run.upset * 0.006 : 0; at.x += shake * Math.sin(k * 97); at.y += shake * Math.sin(k * 83);
    const shocked = stage === 'shock' && run.last.kind === 'bang', put = (m: T.Mesh, up: number) => { m.position.copy(at).add(V(0, up, 0).applyEuler(new T.Euler(turn.x, 0, turn.z))); m.rotation.set(turn.x, m === shell ? 0 : run.upset * 2 * Math.sin(k * 9), turn.z); };
    shell.visible = live && !shocked && (stage !== 'rest' || rest < 1) && run.since < 0.6; put(shell, 0);
    red.visible = shell.visible && (stage === 'pass' || stage === 'out'); put(red, 0.02 + TRAVEL * (stage === 'out' ? moved : 0)); red.rotation.y += 0.45 * Math.sin(moved * 9.42);
    const inside = stage === 'rest' ? 1 : stage === 'in' ? moved : 0; blue.visible = shell.visible && (stage === 'swap' || stage === 'in' || stage === 'rest' || (stage === 'shock' && !shocked)); put(blue, 0.02 + TRAVEL * (1 - inside));
    if (stage === 'swap') { const q = smooth(0.18, SWAP, staged), from = V(BOWL.x, TOP + 0.08, BOWL.z); blue.position.lerpVectors(from, blue.position.clone(), q); blue.position.y += 0.08 * Math.sin(q * 3.1416); blue.rotation.z = -1.2 * (1 - q); }
    const fly = stage === 'swap' ? staged / 0.4 : 9; gone.visible = fly < 1; if (fly < 1) { gone.position.lerpVectors(HELD.clone().add(V(0, 0.02 + TRAVEL, 0)), V(BIN.x, TOP + 0.04, BIN.z), fly); gone.position.y += 0.34 * Math.sin(fly * 3.1416); gone.rotation.set(0, 0, -4.5 * fly); }
    for (let i = 0; i < GRENADES; i++) { const on = i < n - (stage === 'rest' && rest < 1 && run.since < 0.6 ? 1 : 0), p = SPOT(i), hop = on && run.good ? Math.max(0, Math.sin((run.since - 0.4 - i * 0.09) * 9)) * +(run.since > 0.4 + i * 0.09 && run.since < 0.75 + i * 0.09) * 0.03 : 0; o.position.set(p.x, p.y + hop, p.z); o.rotation.set(0, (chance(i) - 0.5) * 0.7, 0); o.scale.setScalar(on ? 1 : 0.0001); o.updateMatrix(); this.stays.setMatrixAt(i, o.matrix); } this.stays.instanceMatrix.needsUpdate = true;
  }

  /** They breathe, all five of them, and one of them works. */
  private poseCrew(run: HushRun, k: number, still: boolean, step: number): void {
    const t = run.time, { since, stage } = run, air = this.breath, stun = since - STUN, shock = stage === 'shock' && run.doneAt === Infinity ? t - run.last.at : 9, zap = run.last.kind === 'zap' && shock < ZAP ? 1 - smooth(0.6, 0.95, shock) : 0, singed = run.last.kind === 'bang' && shock < 1.5 ? 1 - smooth(1, 1.5, shock) : 0;
    const gasping = smooth(0, 0.08, t - run.gaspAt) * (1 - smooth(0.5, 1, t - run.gaspAt)), tickle = run.omen?.kind === 'sneeze' && t >= run.omen.from ? smooth(0, 0.35, t - run.omen.from) : 0, sneeze = run.gaspKind === 'sneeze' ? t - run.gaspAt : 9, choo = sneeze < 1.1 ? smooth(0, 0.06, sneeze) * (1 - smooth(0.25, 1.1, sneeze)) : 0;
    const joy = run.good ? smooth(0.15, 0.55, since) * (1 - smooth(1.5, 2, since)) : 0;
    this.tilt += (Math.max(tickle, choo) - this.tilt) * (1 - Math.exp(-step * 14));
    this.crew.forEach((p, i) => {
      const sway = 0.07 * Math.sin(k * 0.9) * (i ? 1 : 0.5) * (1 - gasping), [, z] = SEATS[i], late = stun - 0.9 - 0.16 * ((i * 2) % 5), down = run.good && late > 0 ? Math.min(1, late / 0.5) ** 2 + 0.07 * Math.sin(Math.max(0, late - 0.5) * 9) * Math.exp(-Math.max(0, late - 0.5) * 5) * +(late > 0.5) : 0;
      p.body.position.y = 0.03 * gasping * +(run.gaspKind === 'guns'); p.lotus(PILLOW, Math.min(1.3, air + 0.5 * gasping), sway * (z > 0 ? -1 : 1));
      if (i === 2 && this.tilt > 0.01) { p.bow(0.35 * tickle - 0.75 * choo, 0.3 * this.tilt); p.head.rotation.x += 0.4 * tickle - 0.35 * choo; } // into the picture
      if (joy) { p.body.updateMatrixWorld(true); for (const h of [0, 1]) { const was = p.armed(h), s = h ? 1 : -1; p.touch(h, p.body.localToWorld(V(s * (0.25 + 0.025 * Math.sin(k * 5 + i)), 1.1 + 0.05 * Math.sin(k * 5 + i), -0.16)), 1.1); p.relax(h); p.palm(h, V(s * 0.15, 1, 0).transformDirection(p.body.matrixWorld), V(0, 0, 1).transformDirection(p.body.matrixWorld)); const up = p.armed(h); p.blend(h, was, 1); p.blend(h, up, joy); } }
      if (i && zap) p.head.rotation.x += 0.12 * zap;
      if (!i) this.work(run, k, Math.max(joy, smooth(0.6, 1, since), singed * 0), step);
      const hit = Math.max(i ? 0 : zap, run.good && stun > 0 && late < 0 ? 1 : 0); if (hit && !still) p.twitch(t + i, hit);
      if (down) { // like a flower that opens: back and out, so there are faces to see
        p.bow([0.2, 0.24, 0.2, 0.3, 0.26][i] * down, [0.16, -0.3, 0.34, 0.26, -0.3][i] * down); p.head.rotation.x += ([-0.3, 0.1, 0.12, 0.35, 0.3][i] + 0.02 * Math.sin(k * 1.8 + i)) * down; p.head.rotation.z += [0.42, -0.35, 0.4, 0.3, -0.35][i] * down;
        p.body.updateMatrixWorld(true); for (const h of [0, 1]) { const was = p.armed(h); p.touch(h, p.body.localToWorld(V((h ? 1 : -1) * 0.43, 0.17, 0.02)), 0.7); p.relax(h); const lie = p.armed(h); p.blend(h, was, 1); p.blend(h, lie, Math.min(1, down)); } }
      const up = Math.max(hit, i ? 0 : singed * 0.7); this.hair[i].scale.set(1 + 0.16 * up, 1 + 0.3 * up, 1 + 0.16 * up);
    });
    const [me, left, right] = this.faces, asleep = stun > 0.95 ? 1 : 0, stunned = stun > 0 && !asleep && run.good;
    me.set(stunned || zap ? 1 : singed ? 0.25 : joy || since > 0 ? 0.55 : 0.07 + 0.12 * (1 - air), stunned || zap || singed || gasping > 0.2 || run.upset > 0.15 ? 1 : -0.75, asleep && run.good ? 1 : 0); me.look(0.04 * Math.sin(k), since > 0 ? 0 : -0.42);
    left.set(stunned ? 1 : gasping * 0.8 + 0.08, stunned || gasping > 0.2 || singed ? 1 : -0.7, (asleep && run.good) || (run.open && gasping < 0.1 && !singed && !zap) ? 1 : 0); left.look(0.3 * +(singed > 0 || zap > 0), 0);
    right.set(stunned ? 1 : tickle ? 0.7 : choo ? 0.9 : 0.08, stunned || tickle || choo || singed || gasping > 0.2 ? 1 : -0.7, asleep || choo > 0.3 || (run.open && !tickle && gasping < 0.1 && !singed && !zap) ? 1 : 0);
  }
  /** One hand on the case, and the other one on the charge. They only take the blame for what the thumb does. */
  private work(run: HushRun, k: number, free: number, step: number): void {
    const p = this.crew[0], { stage, staged } = run; this.held += (run.effort - this.held) * (1 - Math.exp(-step * 16));
    p.bow(-0.2 * (1 - free), 0.02 * Math.sin(k * 31) * run.upset); p.head.rotation.x -= 0.17 * (1 - free); p.head.rotation.y = 0.03 * Math.sin(k * 0.7); p.body.updateMatrixWorld(true);
    if (free >= 1) { this.handle.visible = false; return; }
    const shock = stage === 'shock' && run.last.kind === 'bang', charge = stage === 'out' || stage === 'pass' ? this.red : this.blue, was = [p.armed(0), p.armed(1)];
    // His right hand is on our left: that one has the case.
    const grip = shock ? V(-0.13, 0.53, -0.56) : this.shell.position.clone().add(V(-0.012, -0.022, -0.012)), away = stage === 'rest' ? smooth(0.2, REST, staged) : 0; if (away) grip.lerp(HELD.clone().add(V(-0.05, -0.01, 0)), away);
    if (stage === 'pass') grip.lerp(HELD.clone().add(V(-0.1, 0, 0)), 1 - smooth(0.2, PASS, staged));
    p.touch(1, grip, 0.9, 0.2); p.relax(1); p.palm(1, V(0.8, 0.06, 0.6), V(0.05, -1, 0.1)); // it stands on the palm
    const top = shock ? V(0.13, 0.58, -0.56) : stage === 'pass' || stage === 'rest' ? HELD.clone().add(V(0.07, 0.26, 0)) : charge.position.clone().add(V(0, 0.122 + GRIP, 0)); if (stage === 'swap' && staged < 0.3) top.copy(HELD).add(V(0.05 + 0.15 * smooth(0, 0.15, staged) - 0.05 * smooth(0.15, 0.3, staged), 0.34, 0.05));
    p.clasp(0, top.clone().add(V(0, -0.022, 0.03)), V(1, 0, 0.25), 1, V(0, 1, 0.35), V(0, -0.35, 1)); this.handle.visible = free < 0.5; this.handle.position.copy(top).add(V(0, -GRIP, 0)); this.handle.rotation.y = -0.24;
    if (free > 0) for (const i of [0, 1]) { const now = p.armed(i); p.blend(i, was[i], 1); p.blend(i, now, 1 - free); }
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const m of [this.ring, this.arrow, this.arcs, this.bolt, this.shell, this.red, this.blue, this.gone, this.handle, this.table]) m.visible = true;
    this.smoke.add(0, 1, 0, 0, 0, 0.01, 1, [0, 0, 0, 0]); this.smoke.update(0.01); this.shaft.show(); this.run = null;
  }
}
/** One dot, until the real one is painted. */
function blank(): T.DataTexture { const t = new T.DataTexture(new Uint8Array([240, 200, 140, 255]), 1, 1); t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t; }
void SLUMP;
