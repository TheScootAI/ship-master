import * as T from 'three/webgpu';
import { attribute, mix, positionLocal, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { CLAMPS, FIRE, HUM, OPENS, RIB, RIBS, TRAVEL, type LatchRun } from '../game/latch';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, rod, Shaft } from './emplacement';
import { ball, bare, bend, chance, Puffs } from './fillings';
import { block, kit, plate, stencil } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { CLAMP, HINGE, MUZZLE, RAIL, S, clamp, current, rail, railgun } from './railgun';
import { Bits, type Bit } from './range';

// The spring shop: a Railgun stands on end over the hole that it will leave through, its two rails stick out at the top, and a press on each side
// has a strong spring under the handle of one of them. One meter is one unit, the floor is at zero, and the gun faces you in the plane z = 0.

const FOV = 27, PITCH = 0.05;
const CLOSE = { w: 0.84, low: 0.93, high: 2.16 }, WHOLE = { w: 1.36, low: -0.02, high: 2.34 };
const HOLE = 0.56, WALL = -1.9, STEP = { y: 0.3, front: -0.42 };
/** From the middle: the catches, the spring, the handle. And how far under its tip a rail is held. */
const CATCH = 0.136, POST = 0.2, GRIP = 0.305, HELD = 0.27, FRONT = 0.1, LOW = 0.935, BAR = 0.021;
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const AMBER = new T.Color(1.35, 0.42, 0.01), GREEN = new T.Color(0.25, 2.6, 0.5), SHUT = new T.Color(0.05, 0.42, 0.11), RED = new T.Color(2.6, 0.2, 0.08);
const YELLOW: Coat = { hex: 0xd6a51a, rough: 0.5, metal: 0.15, worn: 0.8 }, IRON: Coat = { hex: 0x3a4246, rough: 0.45, metal: 0.55, worn: 0.7 }, STEEL: Coat = { hex: 0xaab1b4, rough: 0.28, metal: 0.85, worn: 0.3 };

interface Side { press: T.Group; rail: T.Mesh; arm: T.Group; spring: T.Mesh; long: { value: number }; heat: { value: number }; jaws: T.Mesh[]; next: T.Group; lamp: { value: T.Color }; held: T.Group; heldLamp: { value: T.Color }; arrow: T.Mesh }

export class SpringShop {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 0.6, 30);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 0.6, 30);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private look3 = coating(false); private kit = kit();
  private shaft = new Shaft(HOLE, this.kit, 7);
  private gun = new T.Group(); private clamps: T.InstancedMesh; private power = current();
  private sides: Side[];
  private key = new T.SpotLight(0xffe2b8, 42, 9, 0.62, 0.55, 1.4); private fill = new T.DirectionalLight(0x9fc0e0, 0.75); private air = new T.HemisphereLight(0xb9c8d6, 0x4a3c2c, 0.5); private flash = new T.PointLight(0xbfe0ff, 0, 6, 1.4);
  private beam: T.Mesh; private shot = uniform(0); private slug: T.Mesh;
  private boss = new Person(2, true); private face = new Face(0x6a2f14, true, 2, 1.5); private bump: T.Mesh; private hat: T.Mesh; private stars: T.InstancedMesh;
  private clerk = new Person(1); private eyes = new Face(0x8a5a2a, false, 1, 1.2); private book: T.Mesh;
  private sparks: Bits; private chips: Bits; private smoke = new Puffs(50);
  private run: LatchRun | null = null; private last = 0; private jolt = 0; private locks = 0; private misses = 0; private fired = false; private lean = [0, 0]; private bonk = -9; private ready = false; private near = 0;
  private aims: { c: T.PerspectiveCamera; y: [number, number]; far: [number, number] }[] = [];
  private o = new T.Object3D();

  constructor() {
    const { scene, look3, key, fill, flash } = this;
    scene.background = new T.Color(0x07090b); scene.environment = reflections(); scene.environmentIntensity = 0.42;
    key.position.set(-1.3, 3.5, 2.6); key.target.position.set(0.05, 1.3, -0.2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 3; key.shadow.camera.near = 1; key.shadow.camera.far = 8;
    fill.position.set(2.2, 1.6, 3.5); flash.position.set(0, MUZZLE + 0.35, 0.45); scene.add(key, key.target, fill, this.air, flash);
    this.buildRoom(); scene.add(this.shaft.group);

    this.solid(railgun(), this.gun); this.gun.add(this.power.group); scene.add(this.gun);
    const foot = new Batch(), butt = MUZZLE - 1652 * S; foot.add(IRON, block(-0.045, butt / 2 - 0.01, 0, 0.3, butt - 0.02, 0.2, 0.01), block(-0.045, 0.01, 0, 0.5, 0.03, 0.3, 0.008)); foot.add(YELLOW, block(-0.045, butt + 0.03, 0.066, 0.26, 0.06, 0.02, 0.004)); this.solid(foot.build(), this.gun);
    this.clamps = new T.InstancedMesh(clamp(), look3, CLAMPS * 2); this.clamps.castShadow = this.clamps.receiveShadow = true; this.clamps.frustumCulled = false; this.gun.add(this.clamps);
    this.sides = [-1, 1].map((s) => this.buildSide(s));

    // The one shot, straight up, and what comes out instead when the rails are loose.
    const ray = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), x = uv().x.sub(0.5).mul(2).abs();
    ray.colorNode = vec3(0.5, 1.3, 3).mul(smoothstep(1, 0, x).pow(2)).add(vec3(5, 6, 7).mul(smoothstep(0.22, 0.08, x))).mul(smoothstep(0, 0.02, uv().y)).mul(this.shot);
    this.beam = new T.Mesh(new T.PlaneGeometry(0.15, 2.4).translate(0, 1.2, 0), ray); this.beam.position.set(0, MUZZLE - 0.06, 0.02); this.beam.renderOrder = 6; scene.add(this.beam);
    this.slug = this.solid(new Batch().add(STEEL, drum([[0, -0.026], [0.011, -0.026], [0.011, 0.012], [0.004, 0.03], [0, 0.031]], 14)).build(), scene);

    const { boss, face, clerk, eyes } = this;
    boss.head.add(face.group); boss.body.rotation.y = Math.PI; clerk.head.add(eyes.group); clerk.body.rotation.y = Math.PI - 0.22; clerk.body.position.set(-0.43, STEP.y, -1.42); scene.add(boss.body, clerk.body);
    const sore = new T.MeshStandardMaterial({ color: 0xc8402c, roughness: 0.45 }); this.bump = new T.Mesh(ball(0.021, 0, 0, 0, 1, 0.9, 0.9), sore); this.bump.position.set(0.02, 0.158, -0.102); boss.head.add(this.bump);
    this.hat = boss.spare(); this.hat.visible = false; scene.add(this.hat);
    const star = new T.MeshBasicMaterial({ color: new T.Color(3.4, 2.4, 0.4), fog: false }), five = Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 6.283 + 1.571, r = i % 2 ? 0.42 : 1; return { x: Math.cos(a) * r * 0.021, y: Math.sin(a) * r * 0.021 }; });
    this.stars = new T.InstancedMesh(plate(five, 0.006, 0, 0.001), star, 5); this.stars.frustumCulled = false; scene.add(this.stars);
    const paper: Coat = { hex: 0xe8e2d2, rough: 0.9, metal: 0, worn: 0 }, cover: Coat = { hex: 0xb8452a, rough: 0.7, metal: 0, worn: 0.3 }, leaf = (s: number, z: number, t: number, w: number, h: number, c: Coat, b: Batch) => b.add(c, block(s * w / 2, 0, z, w, h, t, 0.002).rotateY(s * 0.2)), pages = new Batch();
    for (const s of [-1, 1]) { leaf(s, 0, 0.007, 0.2, 0.29, cover, pages); leaf(s, -0.014, 0.018, 0.19, 0.275, paper, pages); } this.book = this.solid(pages.build(), scene);

    const way = V(), X = V(1), fly = (q: T.Object3D, b: Bit) => { way.set(b.vx, b.vy, b.vz); const v = way.length(), k = 1 - b.age / b.life; if (v > 0.01) q.quaternion.setFromUnitVectors(X, way.divideScalar(v)); q.scale.set(b.size * (0.5 + v * 0.8) * k, b.size * k, b.size * k); };
    this.sparks = new Bits(new T.BoxGeometry(0.02, 0.005, 0.005), new T.MeshBasicMaterial({ color: new T.Color(5.5, 3, 0.8), fog: false }), 80, fly);
    this.chips = new Bits(bare(new T.IcosahedronGeometry(0.011, 0)), new T.MeshStandardMaterial({ color: 0x8a8f90, roughness: 0.9 }), 40, (q, b) => { q.rotation.set(b.spin * b.age, b.spin * b.age * 0.7, 0); q.scale.setScalar(b.size); }); scene.add(this.sparks.mesh, this.chips.mesh, this.smoke.mesh);
  }
  private solid(g: T.BufferGeometry, to: T.Object3D, m: T.Material = this.look3): T.Mesh { const q = new T.Mesh(g, m); q.castShadow = q.receiveShadow = true; to.add(q); return q; }

  /** One rail and its press: a spring on a post, the arm that the handle is on, and the catches beside it. */
  private buildSide(s: number): Side {
    const { scene } = this, press = new T.Group(), r = this.solid(rail(s), scene), arm = new T.Group(), b = new Batch(); scene.add(press);
    b.add(IRON, block(s * 0.72, 0.9, 0.02, 0.12, 1.8, 0.14, 0.012), block(s * 0.42, LOW - 0.035, 0.06, 0.62, 0.05, 0.11, 0.008), block(s * 0.72, 0.03, 0.02, 0.26, 0.06, 0.3, 0.01)); b.add(YELLOW, block(s * 0.42, LOW - 0.035, 0.117, 0.6, 0.03, 0.006, 0.002));
    b.add(STEEL, rod([s * POST, LOW - 0.04, FRONT], [s * POST, MUZZLE + TRAVEL - HELD + 0.1, FRONT], 0.0085, 14)); b.add(IRON, drum([[0, 0], [0.03, 0], [0.033, 0.006], [0.033, 0.016], [0.012, 0.02], [0, 0.02]], 22).translate(s * POST, LOW - 0.01, FRONT)); b.add(YELLOW, ball(0.016, s * POST, MUZZLE + TRAVEL - HELD + 0.1, FRONT, 1, 1, 1, 14));
    // What the catches slide on.
    const from = LOW - 0.02, to = MUZZLE + TRAVEL - HELD + 0.05; b.add(IRON, block(s * CATCH, (from + to) / 2, FRONT - 0.05, 0.022, to - from, 0.012, 0.002)); b.add(STEEL, ...Array.from({ length: 43 }, (_, i) => block(s * CATCH, from + 0.02 + i * 0.0205, FRONT - 0.043, 0.014, 0.008, 0.006, 0.001)));
    this.solid(b.build(), press);

    const a = new Batch(), wide = GRIP - 0.045;
    a.add(IRON, block(s * RAIL, 0, 0.045, 0.034, 0.05, 0.06, 0.004)); a.add(STEEL, block(s * (wide + 0.02) / 2, 0, FRONT - 0.012, wide - 0.02, BAR, 0.02, 0.003)); a.add(IRON, drum([[0.01, -0.02], [0.024, -0.02], [0.027, -0.014], [0.027, 0.014], [0.024, 0.02], [0.01, 0.02]], 22).translate(s * POST, 0, FRONT), ball(0.007, s * RAIL, 0, 0.077, 1, 1, 0.5, 8));
    a.add(YELLOW, rod([s * (GRIP - 0.055), 0, FRONT], [s * (GRIP - 0.045), 0, FRONT], 0.027, 20), rod([s * (GRIP + 0.045), 0, FRONT], [s * (GRIP + 0.055), 0, FRONT], 0.027, 20)); a.add({ hex: 0xb5271c, rough: 0.55, metal: 0, worn: 0.2 }, bare(new T.LatheGeometry(Array.from({ length: 19 }, (_, i) => new T.Vector2(0.0155 + 0.002 * Math.cos(i * 2.1), (i / 18 - 0.5) * 0.092)), 22)).rotateZ(Math.PI / 2).translate(s * GRIP, 0, FRONT));
    this.solid(a.build(), arm); scene.add(arm);
    // The mark on the arm that has to end up in the catch.
    const mark = new T.MeshBasicMaterial({ color: new T.Color(2.2, 2.2, 2.1), fog: false }), dot = new T.Mesh(new T.PlaneGeometry(0.04, 0.008), mark); dot.position.set(s * CATCH, 0, FRONT + 0.0005); arm.add(dot);

    // A spring whose wire stays round however far it is pressed.
    const long = uniform(0.5), heat = uniform(0), turns = 9, wire = new T.TubeGeometry(new (class extends T.Curve<T.Vector3> { getPoint(t: number, out = V()) { const e = Math.min(1, t * turns, (1 - t) * turns); return out.set(Math.cos(t * turns * 6.283) * 0.026, t, Math.sin(t * turns * 6.283) * 0.026 * (0.999 + 0.001 * e)); } })(), turns * 20, 0.0072, 8), at = wire.attributes.position, mid = new Float32Array(at.count), round = new T.Vector3();
    const line = (wire.parameters.path as T.Curve<T.Vector3>), rings = turns * 20 + 1; for (let i = 0; i < at.count; i++) { line.getPointAt(Math.floor(i / 9) / (rings - 1), round); mid[i] = round.y; const a2 = (i % 9) / 8 * 6.283, out = V(round.x, 0, round.z).normalize(); at.setXYZ(i, round.x + out.x * Math.cos(a2) * 0.0072, round.y + Math.sin(a2) * 0.0072, round.z + out.z * Math.cos(a2) * 0.0072); wire.attributes.normal.setXYZ(i, out.x * Math.cos(a2), Math.sin(a2), out.z * Math.cos(a2)); }
    wire.setAttribute('mid', new T.BufferAttribute(mid, 1)); wire.computeBoundingSphere();
    const m = new T.MeshStandardNodeMaterial({ roughness: 0.3, metalness: 0.75 }), middle = attribute<'float'>('mid', 'float'); m.positionNode = vec3(positionLocal.x, middle.mul(long).add(positionLocal.y.sub(middle)), positionLocal.z); m.colorNode = mix(vec3(0.62, 0.66, 0.68), vec3(0.8, 0.16, 0.03), heat); m.emissiveNode = vec3(2.4, 0.42, 0.04).mul(heat.pow(2));
    const spring = this.solid(wire, scene, m); spring.frustumCulled = false; spring.position.set(s * POST, LOW + 0.008, FRONT);

    const [next, jaws, lamp] = this.buildCatch(s), [held, shut, heldLamp] = this.buildCatch(s); shut.forEach((j, i) => { j.position.y = (i ? 1 : -1) * (BAR / 2 + 0.001); });
    const show = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }); show.colorNode = vec3(2.6, 2.4, 1.6); show.opacityNode = uniform(0.9);
    const arrow = new T.Mesh(plate([{ x: -0.013, y: 0.05 }, { x: 0.013, y: 0.05 }, { x: 0.013, y: 0.0 }, { x: 0.032, y: 0.0 }, { x: 0, y: -0.042 }, { x: -0.032, y: 0.0 }, { x: -0.013, y: 0.0 }], 0.004, 0, 0.0005), show); arrow.renderOrder = 7; scene.add(arrow);
    return { press, rail: r, arm, spring, long, heat, jaws, next, lamp, held, heldLamp, arrow };
  }
  /** Two jaws that the arm fits between. They are exactly as far apart as it may be off. */
  private buildCatch(s: number): [T.Group, T.Mesh[], { value: T.Color }] {
    const g = new T.Group(), lamp = uniform(AMBER.clone()), m = new T.MeshStandardNodeMaterial({ color: 0x40382a, roughness: 0.4, metalness: 0.3 }); m.emissiveNode = lamp as never;
    const jaws = [-1, 1].map((d) => { const j = this.solid(plate([[-0.027, 0], [0.027, 0], [0.027, d * 0.012], [0.016, d * 0.022], [-0.016, d * 0.022], [-0.027, d * 0.012]].map(([x, y]) => ({ x, y })), 0.056, -0.012, 0.0015), g, m); return j; });
    this.solid(new Batch().add(IRON, block(0, 0, -0.036, 0.044, 0.1, 0.008, 0.002)).build(), g); g.position.set(s * CATCH, 1.5, FRONT); this.scene.add(g);
    return [g, jaws, lamp as unknown as { value: T.Color }];
  }

  private buildRoom(): void {
    const { scene } = this, b = new Batch(), W = 2, wall: Coat = { hex: 0x46503f, tile: 'wall', rough: 0.65, metal: 0.25, scale: 0.85 }, hazard: Coat = { hex: 0xc79a16, tile: 'hazard', rough: 0.6, scale: 0.24 };
    const floor = new T.Shape([[-W, -2.4], [W, -2.4], [W, 2], [-W, 2]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(0, 0, HOLE, 0, Math.PI * 2, true); floor.holes.push(hole);
    b.add({ hex: 0x565c5a, tile: 'floor', rough: 0.5, metal: 0.4, scale: 0.8 }, bare(new T.ShapeGeometry(floor, 48).rotateX(-Math.PI / 2))); b.add(hazard, bare(new T.RingGeometry(HOLE + 0.08, HOLE + 0.15, 64).rotateX(-Math.PI / 2)).translate(0, 0.004, 0));
    b.add({ hex: 0x3a4348, tile: 'tread', rough: 0.55, metal: 0.45, scale: 0.4 }, block(0, STEP.y - 0.03, -1.2, W * 2, 0.06, 1.5, 0.008)); b.add(hazard, block(0, STEP.y - 0.05, STEP.front + 0.0, W * 2, 0.07, 0.03, 0.005)); b.add(wall, block(0, STEP.y / 2, STEP.front - 0.03, W * 2, STEP.y - 0.06, 0.03, 0.004));
    b.add(wall, block(0, 2.4, WALL - 0.08, W * 2, 5, 0.14, 0.01)); for (const x of [-1.02, 1.02]) b.add(IRON, block(x, 2.3, WALL + 0.02, 0.09, 4.4, 0.08, 0.01)); for (const s of [-1, 1]) b.add(wall, block(s * 1.5, 2, -0.9, 0.1, 5, 2.4, 0.01));
    // Springs for every purpose, on two rails along the wall, each with its tag.
    const tints = [0xd6a51a, 0x3f7fae, 0xa9b0b2, 0xb0452a, 0x5f8f4a, 0xa9b0b2, 0xd6a51a, 0x3f7fae, 0xb0452a];
    [[2.62, 0.42, 9], [1.62, 0.36, 8]].forEach(([y, most, n], row) => { b.add(STEEL, rod([-0.95, y, WALL + 0.11], [0.95, y, WALL + 0.11], 0.012, 8)); for (let i = 0; i < n; i++) {
      const x = -0.86 + (1.72 * i) / (n - 1), l = most * (0.5 + 0.5 * chance(i * 7 + row * 31 + 2)), r = 0.028 + 0.034 * chance(i * 3 + row * 17), turns = Math.round(l / (0.021 + 0.012 * chance(i + 9))), w = 0.0045 + 0.005 * chance(i * 5 + row);
      b.add({ hex: tints[(i + row * 4) % 9], rough: 0.35, metal: 0.6, worn: 0 }, bare(new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: turns * 8 + 1 }, (_, k) => V(x + Math.cos(k * 0.785) * r, y - 0.05 - (k / (turns * 8)) * l, WALL + 0.11 + Math.sin(k * 0.785) * r))), turns * 10, w, 5))); b.add(STEEL, bend([[x, y + 0.012, WALL + 0.11], [x + 0.012, y - 0.02, WALL + 0.12], [x, y - 0.05, WALL + 0.11]], 0.004, 5, 8)); b.add({ hex: 0xe8e0c8, rough: 0.9, metal: 0 }, block(x, y + 0.05, WALL + 0.02, 0.07, 0.036, 0.006, 0.001)); } });
    b.add({ hex: 0xffe9c4, glow: 2.4 }, block(0, 3.02, WALL + 0.1, 1.1, 0.03, 0.05, 0.008)); b.add(IRON, block(0, 3.06, WALL + 0.1, 1.2, 0.05, 0.12, 0.01));
    const room = new T.Mesh(b.build(), this.look3); room.receiveShadow = true; scene.add(room);
  }
  private letter(): void {
    this.ready = true; const put = (to: T.Object3D, words: string, x: number, y: number, z: number, w: number, h: number, ink: string, turn = 0) => { const s = stencil(words, w * 4, h * 4, ink); s.scale.setScalar(0.25); s.position.set(x, y, z); s.rotation.y = turn; to.add(s); };
    put(this.scene, 'DO NOT LOOK', 0.43, 2.05, WALL + 0.004, 0.5, 0.085, '#e8c33a'); put(this.scene, 'INTO THE MUZZLE', 0.43, 1.95, WALL + 0.004, 0.5, 0.085, '#e8c33a');
    put(this.book, 'HOW A RAILGUN', 0.098, 0.07, 0.0245, 0.165, 0.03, '#f4ead0', 0.2); put(this.book, 'WORKS', 0.098, 0.03, 0.0245, 0.1, 0.034, '#f4ead0', 0.2); put(this.book, 'CLASSIFIED', 0.098, -0.07, 0.0245, 0.15, 0.03, '#1a1210', 0.2);
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const).map(([c, a, share, slide]) => {
      const fit = (f: typeof CLOSE): [number, number] => { const far = Math.max((f.high - f.low) / 2 / (half * share), f.w / 2 / (half * a)); return [(f.high + f.low) / 2 - slide * 2 * half * far, far]; }, [y0, f0] = fit(WHOLE), [y1, f1] = fit(CLOSE);
      c.aspect = a; c.updateProjectionMatrix(); return { c, y: [y0, y1], far: [f0, f1] };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void { const k = this.near; for (const { c, y, far } of this.aims) { const at = y[0] + (y[1] - y[0]) * k, d = far[0] + (far[1] - far[0]) * k; c.position.set(dx, at + dy + Math.sin(PITCH) * d, Math.cos(PITCH) * d); c.lookAt(dx, at + dy, 0); c.updateMatrixWorld(); } }
  /** How high a thumb is, in meters. */
  height(px: number, py: number): number { const c = this.camera, v = V((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 0.5).unproject(c).sub(c.position), k = (FRONT - c.position.z) / v.z; return c.position.y + v.y * k; }
  private page(v: T.Vector3): Point { v.project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** Where the handle of a rail is on the page. */
  handle(run: LatchRun, i: number): Point { return this.page(V((i ? 1 : -1) * GRIP, this.armAt(run.rails[i].depth), FRONT)); }
  private armAt(depth: number): number { return MUZZLE + TRAVEL - depth - HELD; }

  update(run: LatchRun, dt: number, still: boolean): void {
    if (!this.ready) this.letter();
    const t = run.time;
    if (run !== this.run) { this.run = run; this.last = t; this.jolt = 0; this.locks = run.locks; this.misses = run.misses; this.fired = run.since > FIRE; this.bonk = -9; run.rails.forEach((r, i) => { this.lean[i] = Math.max(0, run.base(r)) / TRAVEL; }); for (const b of [this.sparks, this.chips]) b.clear(); this.smoke.clear(); }
    const step = Math.min(0.5, Math.max(0, t - this.last)); this.last = t; this.power.clock.value = still ? 2 : t % 600;
    const { since, good } = run, sunk = this.shaft.update(run.leaving, this.camera), k = still ? 0 : t;
    this.near = smooth(0.25, OPENS, t) * (1 - smooth(FIRE + 0.5, FIRE + 1.7, since));

    // The gun, and its clamps, which close from the bottom to the top.
    const hum = since > HUM && since < FIRE ? ((since - HUM) / (FIRE - HUM)) ** 1.5 * (good ? 1 : 0.55) : 0, kick = since > FIRE && good ? Math.exp(-(since - FIRE) * 9) : 0, buzz = still ? 0 : hum * 0.0022;
    this.gun.position.set(buzz * Math.sin(t * 190), -sunk - 0.03 * kick, 0); this.gun.visible = sunk < 9;
    for (let i = 0; i < CLAMPS * 2; i++) { const n = i >> 1, s = i % 2 ? 1 : -1, c = good ? smooth(RIBS + n * RIB - 0.09, RIBS + n * RIB, since) : 0, a = 2.95 * (1 - c), { o } = this; o.position.set(s * HINGE, CLAMP(n), 0.0425); o.rotation.set(0, s * a, s < 0 ? 0 : Math.PI); o.scale.setScalar(1); o.updateMatrix(); this.clamps.setMatrixAt(i, o.matrix); }
    if (run.since > 0 || t < 0.3 || step === 0) this.clamps.instanceMatrix.needsUpdate = true;
    this.power.hum.value = hum * (0.75 + 0.25 * Math.sin(t * 61) * +!still) + kick * 1.5; this.power.full.value = since < FIRE ? Math.max(hum, 0.08 * (run.locks / run.total)) : 0;

    run.rails.forEach((r, i) => this.poseSide(run, i, sunk, buzz, k, step));
    this.happen(run, still);
    const shot = since - FIRE; this.shot.value = good && shot > 0 ? Math.exp(-shot * 7) * 1.2 : 0; this.beam.visible = this.shot.value > 0.005; this.beam.scale.x = 1 + Math.max(0, shot) * 3;
    this.flash.intensity = (good && shot > 0 ? 26 * Math.exp(-shot * 8) : 0) + hum * 1.6 * (0.7 + 0.3 * Math.sin(t * 47) * +!still);
    const pop = !good && shot > 0 && shot < 3; this.slug.visible = pop; if (pop) { const y = MUZZLE + 2.1 * shot - 4.9 * shot * shot; this.slug.position.set(0.16 * shot + 0.03, Math.max(0.02, y), 0.16 + 0.3 * shot); this.slug.rotation.set(shot * 9, 0, shot * 5); }

    this.poseBoss(run, k, still, step); this.poseClerk(run, k);
    this.sparks.update(step, 3); this.chips.update(step, 6, 0.01); this.smoke.update(step, this.camera.quaternion);
    this.jolt *= Math.exp(-step * 9); const shake = still ? 0 : this.jolt * 0.009 + 0.04 * this.shaft.shakes + 0.02 * kick + hum * 0.0012; this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private poseSide(run: LatchRun, i: number, sunk: number, buzz: number, k: number, dt: number): void {
    const side = this.sides[i], r = run.rails[i], s = i ? 1 : -1, t = run.time, strain = run.strain(r), base = run.base(r), pull = r.thumb ? Math.max(0, r.depth - base) / run.step_ : 0;
    // The press lets go of the rail before the gun leaves.
    const off = smooth(FIRE + 1.5, FIRE + 2.2, run.since) * 0.5 * s, tremble = k ? (pull * 0.0009 + strain ** 2 * 0.005) * Math.sin(k * 83 + i) : 0, y = this.armAt(r.depth) + tremble;
    side.rail.position.set(s * RAIL + buzz * Math.sin(k * 170 + i * 2), MUZZLE + TRAVEL - r.depth + tremble - sunk, 0); side.rail.visible = sunk < 9;
    side.press.position.x = off; side.arm.position.set(off, y, 0); side.spring.position.x = s * POST + off; side.long.value = Math.max(0.05, y - 0.02 - LOW - 0.008);
    side.heat.value += (Math.min(1, pull * 0.25 + strain * 0.85 + 0.12 * (r.depth / TRAVEL)) - side.heat.value) * (1 - Math.exp(-dt * 12));
    const more = r.locks < run.catches, waits = Math.min(1, (t - r.lockedAt) / 0.35), at = more ? run.catchAt(r) : 0, inside = run.ready(r);
    side.next.visible = more && run.since < 0.3; side.next.position.set(s * CATCH + off, this.armAt(at - (1 - waits) * run.step_ * 0.8 * +(r.lockedAt > 0)), FRONT); side.next.scale.setScalar(waits < 1 && r.lockedAt > 0 ? 0.6 + 0.4 * waits : 1);
    const gap = BAR / 2 + run.rules.room; side.jaws.forEach((j, n) => { j.position.y = (n ? 1 : -1) * gap; });
    side.lamp.value.copy(inside ? GREEN : strain > 0.6 || r.depth > at + run.rules.room ? RED : AMBER);
    side.held.visible = r.locks > 0; side.held.position.set(s * CATCH + off, this.armAt(base), FRONT); side.heldLamp.value.copy(GREEN).lerp(SHUT, Math.min(1, (t - r.lockedAt) * 2));
    const first = run.open && !run.locks && !r.thumb && !run.loose(r) && i === 0; side.arrow.visible = first; if (first) { const p = (k * 0.9) % 1; side.arrow.position.set(s * GRIP, y - 0.07 - 0.07 * p, FRONT + 0.03); }
  }

  /** Sparks, smoke, and what comes down from a ceiling with a new hole in it. */
  private happen(run: LatchRun, still: boolean): void {
    const t = run.time;
    if (run.locks > this.locks) { this.jolt = Math.min(1, this.jolt + 0.5); const r = run.rails[run.rails[0].lockedAt > run.rails[1].lockedAt ? 0 : 1], s = r === run.rails[0] ? -1 : 1, y = this.armAt(run.base(r)); if (!still) for (let n = 0; n < 14; n++) this.sparks.add({ x: s * CATCH, y, z: FRONT + 0.02, vx: (chance(n + t) - 0.5) * 1.6, vy: 0.2 + chance(n * 3 + t) * 0.9, vz: 0.5 * chance(n + 7), life: 0.25 + 0.25 * chance(n * 5), size: 1 }); }
    this.locks = run.locks;
    if (run.misses > this.misses) { this.jolt = Math.min(1, this.jolt + 0.8); this.bonk = t + 0.11; } this.misses = run.misses;
    if (!this.fired && run.since >= FIRE) {
      this.fired = true; if (still) return; const n = run.good ? 18 : 4;
      for (let i = 0; i < n; i++) this.smoke.add((chance(i) - 0.5) * 0.06, MUZZLE + 0.03 + i * (run.good ? 0.045 : 0.01), 0.05, (chance(i * 3) - 0.5) * 0.5, 0.25 + chance(i * 7) * 0.5, 0.16, 1.5, [0.5, 0.52, 0.55, 0.3]);
      if (run.good) { this.jolt = 1; for (let i = 0; i < 26; i++) { const a = chance(i) * 6.283; this.chips.add({ x: Math.cos(a) * (0.72 + 0.3 * chance(i + 40)), y: 2.7 + chance(i * 9) * 0.5, z: 0.72 + 0.4 * chance(i + 3), vx: 0, vy: -0.4, age: -0.1 - chance(i * 4) * 0.7, life: 2.6, size: 0.5 + chance(i * 2), spin: 8 }); } }
    }
  }

  /** He has a handle in each hand, and he knows better than to look in there. He looks in there. */
  private poseBoss(run: LatchRun, k: number, still: boolean, step: number): void {
    const { boss, face, hat, bump } = this, t = run.time, { body } = boss, since = run.since, hit = t - this.bonk, ease = 1 - Math.exp(-step * 14), [a, b] = run.rails.map((r, i) => (this.lean[i] += (Math.max(0, run.loose(r) ? run.base(r) : r.depth) / TRAVEL - this.lean[i]) * ease));
    const back = smooth(FIRE - 0.45, FIRE - 0.15, since), joy = since > 0.15 && since < HUM && run.good, proud = run.good && since > FIRE + 1.9, hurt = hit >= 0 && hit < 0.75 ? 1 - smooth(0.25, 0.75, hit) : 0;
    // The lower the handles are, the further down he goes, and to the side of the lower one.
    const low = (a + b) / 2 * (1 - back), tilt = (b - a) * (1 - back);
    if (proud) boss.rejoice(k); else boss.attend(still ? 0 : t, 0, 0.8 * low);
    body.position.set(0.19 * back * (1 - smooth(FIRE + 1.5, FIRE + 1.9, since)), STEP.y + 0.24 - 0.24 * back - 0.18 * low, -0.34 - 0.22 * back - 0.03 * hurt + 0.14 * Math.max(a, b) * (1 - back));
    if (!proud) { boss.bow(-0.06 * (1 - back) + 0.12 * hurt + 0.2 * back, 0.34 * tilt - 0.1 * back); boss.head.rotation.set(0.02 + 0.2 * low + 0.45 * hurt + 0.2 * back + 0.04 * +joy, 0.14 * Math.sin(k * 0.8) * (1 - back) + 0.25 * hurt * Math.sin(hit * 40), 0.08 * Math.sin(k * 0.53) - 0.28 * tilt); }
    body.updateMatrixWorld(true);
    // The hand of a rail that gets away goes to the sore spot, and back to its handle. At the shot both go to his cheeks. His right hand is on our left.
    if (!proud) for (const i of [0, 1]) {
      const n = 1 - i, s = n ? 1 : -1, r = run.rails[n], mine = r.flew ? t - r.freeAt : -1, sore = mine >= 0 ? smooth(0, 0.14, mine) * (1 - smooth(0.8, 1.05, mine)) : 0, off = Math.max(sore, back);
      if (off < 1) boss.clasp(i, V(s * GRIP, this.armAt(mine >= 0 && run.loose(r) ? run.base(r) : r.depth) + 0.008, FRONT + 0.05), V(1), 0.9, V(0, 1, 0.5));
      if (off > 0) { const held = boss.armed(i); boss.touch(i, boss.head.localToWorld(back > sore ? V((i ? 1 : -1) * 0.115, 0.07, -0.06) : V((i ? 1 : -1) * 0.045, 0.17, -0.155)), back > sore ? 0.3 : 1.2, back > sore ? -0.9 : 0.35); boss.relax(i); if (back > sore) boss.palm(i, V(-0.1 * s, 1, -0.1), V(s, 0, 0.25)); else boss.palm(i, V(-s, 0.45, 0), V(0, 0.2, 1)); const there = boss.armed(i); boss.blend(i, held, 1); boss.blend(i, there, off); }
    }
    const talk = hit >= 0 && hit < 1 ? 0.9 : back && since < FIRE + 1.6 ? 1 : proud ? 0.5 : 0.1; face.set(talk, hit >= 0 && hit < 1 ? 1 : back ? 1 : proud ? -0.7 : -0.1, hurt > 0.3 ? 1 : 0); face.look(0.05 * Math.sin(k * 1.3), -0.42 * (1 - back));
    const sore = Math.min(3, run.misses - +(hit < 0)); bump.visible = sore > 0; bump.scale.setScalar(0.55 + 0.25 * sore);
    for (let i = 0; i < 5; i++) { const on = hit >= 0 && hit < 1.1 ? Math.min(1, hit * 9, (1.1 - hit) * 5) : 0, a = i * 1.257 + k * 5, h = boss.head.localToWorld(V(0, 0.3, 0)), { o } = this; o.position.set(h.x + Math.cos(a) * 0.15, h.y + 0.015 * Math.sin(a * 2), h.z + Math.sin(a) * 0.15); o.rotation.set(0, a, 0); o.scale.setScalar(Math.max(0.001, on)); o.updateMatrix(); this.stars.setMatrixAt(i, o.matrix); } this.stars.visible = hit < 1.2; if (this.stars.visible) this.stars.instanceMatrix.needsUpdate = true;
    // The shot takes the cap along, and it comes back.
    const up = since - FIRE - 0.02, air = run.good && up > -0.28 && up < 1.75; boss.hat(!air); hat.visible = air;
    if (air) { const h = boss.head.getWorldPosition(V()); const u = Math.max(0, up), d = u / 1.75; hat.position.set(h.x * d, h.y + 0.02 * (1 - d) + 7.4 * u - 4.23 * u * u, -0.06 + (h.z + 0.06) * d); hat.rotation.set(u * 7.18, Math.PI, 0); }
  }

  /** He has the book. It is not a long one. */
  private poseClerk(run: LatchRun, k: number): void {
    const { clerk, eyes, book } = this, { body } = clerk, since = run.since, hides = since > FIRE - 0.5 && since < FIRE + 1.7 ? 1 : 0, turn = body.rotation.y;
    clerk.attend(k, 0, 0.25 * hides); clerk.head.rotation.set(-0.2 - 0.1 * hides, 0.05 * Math.sin(k * 0.7), 0); body.updateMatrixWorld(true);
    const out = V(0, 0, -1).applyAxisAngle(V(0, 1), turn), high = STEP.y + 1.3 - 0.0 * hides + 0.1 * hides; book.position.set(body.position.x + out.x * 0.34, high, body.position.z + out.z * 0.34); book.rotation.set(-0.25, turn + Math.PI, 0, 'YXZ'); book.updateMatrixWorld(true);
    for (const i of [0, 1]) { const s = i ? -1 : 1; clerk.clasp(i, book.localToWorld(V(s * 0.19, -0.06, -0.045)), V(0, 1).transformDirection(book.matrixWorld), 0.5, V(s).transformDirection(book.matrixWorld)); }
    eyes.set(hides ? 0.7 : 0.08, hides ? 1 : 0.4); eyes.look(0.25 * Math.sin(k * 1.1), -0.35);
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const m of [this.beam, this.slug, this.bump, this.hat, this.stars, this.gun, ...this.sides.flatMap((s) => [s.arrow, s.next, s.held, s.rail])]) m.visible = true;
    this.smoke.add(0, 1, 0, 0, 0, 0.01, 1, [0, 0, 0, 0]); this.smoke.update(0.01); this.shaft.show(); this.run = null;
  }
}
