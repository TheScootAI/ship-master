import * as T from 'three/webgpu';
import { abs, float, max, mix, normalView, positionViewDirection, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { ACROSS, AGAIN, BALL, BIN, CONE, FLOOR, LOAD_OF, OPENS, PLACES, SPOUT, TUBE, type Ball, type CramRun } from '../game/cram';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person, sootReady } from './crew';
import { drum, rod } from './emplacement';
import { ball, bare, chance, Puffs } from './fillings';
import { block, stencil } from './gear';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

// Where airburst rockets get their grenades. One meter is one unit, the floor is at zero, and everything falls at z = 0.
// Three missiles stand in a rack that comes up out of the floor, open at the top, and somebody rides along above them.

const WALL = -1.75, SIDE = 1.62, RAIL = 3.62, SEAT = { y: 2.6, z: -0.42 }, CRATE = { y: 2.8, z: 0.04 };
const FAR = 9.2; // from the camera to where things fall
const FIT = { half: 1.29, low: -0.2, high: 3.6 }; // what has to be in the picture
const DEEP = 2.6; // how far the rack goes down
const PIT = { half: 1.12, back: -0.36, front: 0.3 };
const HAIR = [0x5a3a20, 0x17120f, 0x7a3b1d, 0x2c2622];
const GREEN = 0x3f4b38, DARK = 0x252b2e, STEEL = 0x6b757a, YELLOW = 0xe0b21c;
const MOST = 220; // grenades that can be in the picture at once
const PARKED = { y: 2.02, z: -0.86 }; // the cones, before they are wanted

interface One { body: T.Group; person: Person; face: Face }
interface Missile { group: T.Group; cone: T.Group; arm: T.Mesh; claw: T.Mesh; clamp: T.Mesh; torn: T.Mesh; full: { value: number }; near: { value: number } }

export class RocketRoom {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(24, 1, 1, 40);
  readonly monitorCamera = new T.PerspectiveCamera(24, 0.82 / 0.56, 1, 40);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 110 };
  private size = { w: 1, h: 1 };
  private coat = coating(false);
  private missiles: Missile[] = [];
  private rack = new T.Group(); private sled = new T.Group(); private crate = new T.Group();
  private rider: One; private holders: One[] = [];
  private grenades: T.InstancedMesh; private heap: T.InstancedMesh; private hot: T.Mesh[] = []; private halo: T.Mesh[] = [];
  private lid: T.Mesh; private bar: T.Group; private beacon = uniform(0); private spot: T.Mesh; private aim = uniform(0);
  private flash = new T.PointLight(0xffa040, 0, 9, 1.4); private glow = new T.PointLight(0xffb050, 0, 5, 1.6);
  private puffs = new Puffs(80); private sparks: Bits; private pins: Bits;
  private kept = new Map<number, { x: number; y: number; tube: number; rack: number }>();
  private run: CramRun | null = null; private last = 0; private jolt = 0; private bangAt = -9; private away = false; private sooty = -1;
  private swing = 0; private lettered = false; private spin = new Map<number, number>(); private base = { x: 0, y: 0 };

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x07090b); scene.fog = new T.Fog(0x0a0e12, 10, 24);
    scene.environment = reflections(); scene.environmentIntensity = 0.55;
    scene.add(new T.HemisphereLight(0xb4c8dc, 0x4a3a28, 0.6));
    const key = new T.DirectionalLight(0xffe4bd, 3.5); key.position.set(-3.2, 8, 6.2); key.target.position.set(0.1, 1.2, -0.3);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -2.3, right: 2.3, top: 2.9, bottom: -2.3, near: 3, far: 16 });
    const front = new T.DirectionalLight(0xffd9a8, 0.8); front.position.set(3, 2.4, 9);
    const cold = new T.PointLight(0x5fa8ff, 9, 6, 1.5); cold.position.set(1.35, 2.6, -1.2);
    const warm = new T.PointLight(0xff9a3c, 5, 4.5, 1.5); warm.position.set(-1.4, 1.5, -1.2);
    scene.add(key, key.target, front, cold, warm, this.flash, this.glow);
    this.buildRoom();
    for (let i = 0; i < ACROSS; i++) this.missiles.push(this.makeMissile(i));
    this.makeRack(); scene.add(this.rack);

    const one = (i: number): One => { const person = new Person(i), face = new Face(HAIR[i], i % 2 === 0, i % 4), body = new T.Group(); person.head.add(face.group); body.rotation.order = 'YXZ'; body.add(person.body); person.bare(); person.head.add(this.helmet(i)); return { body, person, face }; };
    this.rider = one(2); this.holders = [one(0), one(1), one(3)]; for (const h of this.holders) scene.add(h.body);
    this.makeSled(); scene.add(this.sled);
    const ammo = this.grenade(); this.grenades = new T.InstancedMesh(ammo, this.coat, MOST); this.grenades.frustumCulled = false; this.grenades.castShadow = this.grenades.receiveShadow = true; this.grenades.count = 0; scene.add(this.grenades);
    this.heap = this.makeHeap(ammo); this.crate.add(this.heap);
    for (let i = 0; i < 3; i++) this.makeHot();
    this.lid = this.makeBin(); this.bar = this.makeBar();
    this.spot = this.makeSpot();
    this.sparks = new Bits(new T.SphereGeometry(0.013, 6, 4), new T.MeshBasicMaterial({ color: new T.Color(4, 2.4, 0.6) }), 90, (o, b) => o.scale.multiplyScalar(Math.max(0, 1 - b.age / b.life)));
    this.pins = new Bits(new T.TorusGeometry(0.03, 0.006, 6, 14), new T.MeshStandardMaterial({ color: 0xd8dcd6, metalness: 0.9, roughness: 0.25 }), 6, (o, b) => o.rotation.set(b.spin * b.age, b.spin * b.age * 0.7, 0));
    scene.add(this.sparks.mesh, this.pins.mesh, this.puffs.mesh);
  }

  /** A round one, with a lever, a pin and a yellow band. */
  private grenade(): T.BufferGeometry {
    const b = new Batch(), r = BALL * 0.97;
    b.add({ hex: 0x59683a, rough: 0.42, metal: 0.25 }, ball(r, 0, 0, 0, 1, 1, 1, 16));
    b.add({ hex: 0xe8b61e, rough: 0.45, metal: 0.1 }, drum([[r * 0.985, -0.009], [r * 1.02, -0.007], [r * 1.02, 0.007], [r * 0.985, 0.009]], 20));
    b.add({ hex: 0xaab2b4, rough: 0.28, metal: 0.85 }, bare(new T.CylinderGeometry(0.014, 0.017, 0.016, 10)).translate(0, r, 0), block(0.021, r - 0.006, 0, 0.044, 0.007, 0.013, 0.002).rotateZ(-0.25));
    return b.build();
  }

  private helmet(i: number): T.Mesh {
    const b = new Batch(), brim = new T.Shape(); brim.absellipse(0, 0.01, 0.158, 0.19, 0, Math.PI * 2);
    b.add({ hex: i === 2 ? 0xd9d4c4 : YELLOW, rough: 0.32, metal: 0.05 }, bare(new T.SphereGeometry(0.142, 26, 12, 0, Math.PI * 2, 0, 1.68).scale(0.98, 1.02, 1.12)).translate(0, 0.13, 0.008), bare(new T.ExtrudeGeometry(brim, { depth: 0.012, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2 + 0.1)).translate(0, 0.122, 0.01));
    b.add({ hex: DARK, rough: 0.6 }, block(0, 0.268, 0.01, 0.05, 0.02, 0.22, 0.008));
    const m = new T.Mesh(b.build(), this.coat); m.castShadow = true; return m;
  }

  /** Cut open in front, so that you can see how full it is. Its own zero is where it leans around. */
  private makeMissile(i: number): Missile {
    const group = new T.Group(), b = new Batch(), inside = new Batch(), { half, wall, low, rim, foot } = TUBE, R = half + wall, y = (v: number) => v - foot, open = 1.08; // radians of the front that are missing, to each side
    const add = (g: T.BufferGeometry, m: T.Material = this.coat, to: T.Object3D = group) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    /** Around the back only. Zero faces you. */
    const around = (steps: [number, number][], from = open, to = 2 * Math.PI - open, sides = 34) => bare(new T.LatheGeometry(steps.map(([r, v]) => new T.Vector2(r, y(v))), sides, from, to - from));
    b.add({ hex: GREEN, rough: 0.42, metal: 0.35 }, around([[R, low + 0.02], [R, rim - 0.05], [R - 0.006, rim - 0.045], [R - 0.006, rim]]), drum([[0, y(0.2)], [0.142, y(0.2)], [0.142, y(0.3)], [0.15, y(0.305)], [0.15, y(0.315)], [0.142, y(0.32)], [0.142, y(0.45)], [0.206, y(0.458)], [0.212, y(0.475)], [0.18, y(0.555)], [0.178, y(0.57)], [0.178, y(0.615)], [0.19, y(0.63)], [R, y(low - 0.012)], [R, y(low + 0.02)]], 44));
    b.add({ hex: YELLOW, rough: 0.42, metal: 0.1 }, drum([[0.178, y(0.57)], [0.184, y(0.573)], [0.184, y(0.607)], [0.178, y(0.61)]], 44));
    b.add({ hex: 0x8b9496, rough: 0.3, metal: 0.85 }, around([[R - 0.006, rim - 0.038], [R + 0.002, rim - 0.036], [R + 0.002, rim - 0.004], [half + 0.004, rim + 0.002], [half, rim - 0.03]]), ...[-1, 1].map((s) => block(0, 0, 0, 0.02, rim - low, 0.045, 0.005).rotateY(s * open).translate(Math.sin(s * open) * (R - 0.008), y((rim + low) / 2), Math.cos(open) * (R - 0.008))), around([[R + 0.002, low + 0.018], [R + 0.002, low - 0.004], [half - 0.01, low - 0.004], [half - 0.01, low + 0.012]], -open, open, 20), ...Array.from({ length: 8 }, (_, k) => block(0, 0, 0, 0.03, 0.06, 0.012, 0.003).rotateX(-0.4).translate(0, 0, 0.2).rotateY((k / 8) * Math.PI * 2 + 0.39).translate(0, y(0.505), 0)));
    add(b.build());
    inside.add({ hex: 0x9aa294, rough: 0.6, metal: 0.25 }, around([[half, rim], [half, low]])); inside.add({ hex: 0x4a5250, rough: 0.6, metal: 0.4 }, bare(new T.CircleGeometry(half, 32).rotateX(-Math.PI / 2)).translate(0, y(low + 0.004), 0));
    inside.add({ hex: YELLOW, rough: 0.5 }, around([[half - 0.003, rim - 0.028], [half - 0.003, rim - 0.046]]));
    add(inside.build());
    // A sheet of glass in front, and a line of lamps down each side that says how full it is.
    const full = uniform(0), near = uniform(0), glass = new T.MeshPhysicalNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.06, metalness: 0, side: T.FrontSide });
    glass.colorNode = vec3(0.6, 0.8, 0.85); glass.opacityNode = float(1).sub(normalView.dot(positionViewDirection).clamp(0, 1)).pow(2.2).mul(0.5).add(0.05);
    const pane = add(around([[R - 0.012, low], [R - 0.012, rim - 0.01]], -open, open, 24), glass); pane.castShadow = false; pane.renderOrder = 4;
    const lamps = new T.MeshBasicNodeMaterial(), up = uv().y;
    lamps.colorNode = mix(vec3(0.05, 0.06, 0.055), mix(vec3(2.2, 1.1, 0.1), vec3(0.35, 2.8, 0.5), smoothstep(0.985, 1, full)), smoothstep(up.sub(0.02), up.add(0.02), full)).mul(smoothstep(0.42, 0.34, abs(up.mul(10).fract().sub(0.5))).mul(0.85).add(0.15)).mul(near.mul(0.6).add(1));
    for (const s of [-1, 1]) { const p = new T.PlaneGeometry(0.018, rim - low - 0.09), m = new T.Mesh(p, lamps); m.position.set(Math.sin(s * open) * (R + 0.004), y((rim + low) / 2 - 0.02), Math.cos(open) * (R + 0.02) + 0.012); m.rotation.y = s * 0.5; group.add(m); }
    group.position.set(PLACES[i], foot, 0); this.rack.add(group);

    // Its nose: a long point, and a claw that brings it.
    const cone = new T.Group(), c = new Batch(), nose: [number, number][] = [[half - 0.012, -0.05], [half - 0.012, 0], [R - 0.004, 0], [R, 0.012], [R, 0.05], [R - 0.004, 0.066], [R - 0.016, 0.084], [0.176, 0.168], [0.17, 0.178], [0.17, 0.19], [0.163, 0.194], [0.158, 0.26], [0.143, 0.335], [0.116, 0.415], [0.077, 0.49], [0.036, 0.545], [0.012, 0.562], [0, 0.564]];
    c.add({ hex: GREEN, rough: 0.38, metal: 0.35 }, drum(nose, 44)); c.add({ hex: 0x8b9496, rough: 0.3, metal: 0.85 }, drum([[half - 0.01, -0.05], [half - 0.002, -0.048], [half - 0.002, -0.004], [half - 0.01, 0]], 40), drum([[R, 0.012], [R + 0.005, 0.014], [R + 0.005, 0.034], [R, 0.036]], 44));
    c.add({ hex: 0x8b9496, rough: 0.35, metal: 0.8 }, ...[0, 1, 2, 3].map((k) => block(0, 0.06, R + 0.003, 0.05, 0.03, 0.012, 0.003).rotateY((k / 4) * Math.PI * 2 + 0.4)));
    add(c.build(), this.coat, cone); this.scene.add(cone);
    const a = new Batch(); a.add({ hex: YELLOW, rough: 0.5, metal: 0.2 }, block(0, 0, 0.32, 0.075, 0.075, 0.64, 0.01)); a.add({ hex: 0x9aa3a6, rough: 0.3, metal: 0.85 }, block(0, 0, 0.8, 0.045, 0.045, 0.42, 0.006));
    const h = new Batch(); h.add({ hex: YELLOW, rough: 0.5, metal: 0.2 }, drum([[0.172, 0.2], [0.2, 0.2], [0.2, 0.25], [0.166, 0.25]], 40), block(-0.225, 0.225, 0, 0.09, 0.09, 0.1, 0.015)); h.add({ hex: DARK, rough: 0.6, metal: 0.4 }, block(0.2, 0.225, 0, 0.05, 0.07, 0.08, 0.01), bare(new T.CylinderGeometry(0.03, 0.03, 0.12, 14)).translate(-0.26, 0.225, 0));
    const claw = add(h.build(), this.coat, this.scene);
    const arm = add(a.build(), this.coat, this.scene);

    // What should keep it straight, and what is left of that.
    const good = new Batch(), bad = new Batch(), band = (g: T.BufferGeometry) => g.translate(PLACES[i], 0, 0);
    good.add({ hex: YELLOW, tile: 'hazard', rough: 0.5, scale: 0.16 }, ...[-1, 1].map((s) => band(block(s * 0.176, 0.385, 0, 0.06, 0.1, 0.24, 0.012))), band(block(0, 0.385, 0.152, 0.3, 0.075, 0.035, 0.01))); good.add({ hex: STEEL, rough: 0.35, metal: 0.8 }, ...[-1, 1].flatMap((s) => [band(rod([s * 0.23, 0.2, 0], [s * 0.23, 0.4, 0], 0.02, 10)), band(bare(new T.CylinderGeometry(0.017, 0.017, 0.03, 10).rotateX(Math.PI / 2)).translate(s * 0.11, 0.385, 0.17))]));
    bad.add({ hex: STEEL, rough: 0.35, metal: 0.8 }, band(rod([-0.23, 0.2, 0], [-0.236, 0.36, 0.02], 0.02, 10)), band(rod([0.23, 0.2, 0], [0.26, 0.29, 0.05], 0.02, 10))); bad.add({ hex: YELLOW, tile: 'hazard', rough: 0.5, scale: 0.16 }, band(block(0, 0, 0, 0.05, 0.1, 0.2, 0.012).rotateZ(-1.1).rotateY(0.4).translate(-0.27, 0.24, 0.12)));
    bad.add({ hex: 0xe9e4d2, rough: 0.9, metal: 0 }, band(block(-0.02, 0.35, 0.156, 0.27, 0.09, 0.006, 0).rotateZ(0.04)));
    const clamp = add(good.build(), this.coat, this.rack), torn = add(bad.build(), this.coat, this.rack);
    return { group, cone, arm, claw, clamp, torn, full, near };
  }

  private makeRack(): void {
    const b = new Batch(), w = PIT.half - 0.03, d = PIT.front - PIT.back - 0.05, z = (PIT.front + PIT.back) / 2;
    b.add({ hex: 0x39434a, tile: 'tread', rough: 0.5, metal: 0.45, scale: 0.4 }, block(0, 0.1, z, 2 * w, 0.2, d, 0.015)); b.add({ hex: YELLOW, tile: 'hazard', rough: 0.5, scale: 0.22 }, block(0, 0.165, PIT.front - 0.012, 2 * w, 0.07, 0.03, 0.006));
    for (const x of PLACES) { b.add({ hex: DARK, rough: 0.5, metal: 0.5 }, drum([[0.2, 0.19], [0.195, 0.235], [0.172, 0.262], [0.152, 0.262], [0.15, 0.2]], 36).translate(x, 0, 0)); b.add({ hex: 0x9aa3a6, rough: 0.3, metal: 0.85 }, drum([[0.17, 0.262], [0.172, 0.268], [0.156, 0.271], [0.15, 0.262]], 36).translate(x, 0, 0), ...[0, 1, 2, 3, 4, 5].map((k) => bare(new T.CylinderGeometry(0.013, 0.013, 0.02, 6)).translate(x + Math.cos(k * 1.047 + 0.5) * 0.183, 0.252, Math.sin(k * 1.047 + 0.5) * 0.183))); }
    b.add({ hex: STEEL, rough: 0.4, metal: 0.7 }, ...[-0.95, 0.95].map((x) => rod([x, 0.02, z], [x, -DEEP - 1, z], 0.06)));
    const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = true; this.rack.add(m);
  }

  /** A seat on a rail, whoever sits on it, and the crate. */
  private makeSled(): void {
    const { sled, crate, rider } = this, b = new Batch(), z = SEAT.z;
    b.add({ hex: YELLOW, rough: 0.5, metal: 0.2 }, block(0, RAIL - 0.13, z - 0.1, 0.34, 0.1, 0.16, 0.02), ...[-1, 1].map((s) => rod([s * 0.13, RAIL - 0.14, z - 0.12], [s * 0.26, SEAT.y + 0.05, z - 0.2], 0.018, 8))); b.add({ hex: DARK, rough: 0.6, metal: 0.4 }, block(0, SEAT.y - 0.1, z - 0.02, 0.44, 0.05, 0.36, 0.02), block(0, SEAT.y + 0.14, z - 0.22, 0.42, 0.26, 0.04, 0.015)); b.add({ hex: 0xa23a1c, rough: 0.85 }, block(0, SEAT.y - 0.065, z - 0.02, 0.4, 0.04, 0.33, 0.018)); b.add({ hex: 0xa23a1c, rough: 0.85 }, block(0, SEAT.y - 0.005, z + 0.24, 0.37, 0.21, 0.07, 0.03)); b.add({ hex: YELLOW, rough: 0.5 }, block(0, SEAT.y - 0.06, z + 0.277, 0.33, 0.02, 0.004, 0)); b.add({ hex: DARK, rough: 0.6, metal: 0.4 }, rod([-0.29, SEAT.y + 0.1, z + 0.2], [0.29, SEAT.y + 0.1, z + 0.2], 0.018, 10));
    b.add({ hex: STEEL, rough: 0.35, metal: 0.85 }, ...[-1, 1].map((s) => bare(new T.CylinderGeometry(0.05, 0.05, 0.03, 18).rotateX(Math.PI / 2)).translate(s * 0.11, RAIL - 0.02, z - 0.02)));
    const m = new T.Mesh(b.build(), this.coat); m.castShadow = true; sled.add(m);
    rider.body.position.set(0, SEAT.y, z); rider.body.rotation.y = Math.PI; sled.add(rider.body);
    // Open at the top, with a lip in front that they roll over.
    const c = new Batch(), W = 0.4, H = 0.24, D = 0.32, t = 0.018;
    c.add({ hex: 0x5f6a3a, rough: 0.6, metal: 0.15 }, block(0, 0, D / 2, W, H, t, 0.004), block(0, 0.02, -D / 2, W, H + 0.04, t, 0.004), block(-W / 2, 0, 0, t, H, D, 0.004), block(W / 2, 0, 0, t, H, D, 0.004), block(0, -H / 2, 0, W, t, D, 0.004));
    c.add({ hex: YELLOW, rough: 0.5 }, block(0, 0.082, D / 2 + 0.011, W, 0.026, 0.004, 0), block(0, -0.082, D / 2 + 0.011, W, 0.026, 0.004, 0)); c.add({ hex: STEEL, rough: 0.4, metal: 0.8 }, ...[-1, 1].flatMap((s) => [block(s * (W / 2 + 0.012), 0.03, 0, 0.02, 0.05, 0.15, 0.006), block(s * (W / 2 - 0.012), 0, D / 2 + 0.008, 0.03, H, 0.01, 0.002)]));
    const o = new T.Mesh(c.build(), this.coat); o.castShadow = o.receiveShadow = true; crate.add(o); sled.add(crate);
  }
  private makeHeap(g: T.BufferGeometry): T.InstancedMesh {
    const h = new T.InstancedMesh(g, this.coat, 24), m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1);
    for (let i = 0; i < 24; i++) h.setMatrixAt(i, m.compose(new T.Vector3(((i % 4) - 1.5) * 0.093 + (chance(i) - 0.5) * 0.02, i < 16 ? 0.06 + 0.02 * chance(i + 3) : 0.125, (Math.floor((i % 16) / 4) - 1.5) * 0.072), q.setFromEuler(e.set(i * 1.3, i * 2.1, i)), one));
    h.castShadow = true; return h;
  }

  /** One without a pin. It is meant to be seen. */
  private makeHot(): void {
    const m = new T.MeshStandardNodeMaterial({ roughness: 1, metalness: 0, depthTest: false }), blink = uniform(0); m.colorNode = vec3(0.06, 0.002, 0.001); m.emissiveNode = mix(vec3(0.5, 0.01, 0.005), vec3(2.4, 0.14, 0.06), blink.pow(3)).add(vec3(1.5, 0.03, 0.01).mul(blink)).mul(mix(float(0.12), float(1), smoothstep(0.15, 0.45, normalView.z)));
    const o = new T.Mesh(new T.SphereGeometry(BALL * 1.45, 20, 14), m); o.userData.blink = blink; o.visible = false; o.renderOrder = 5; this.scene.add(o); this.hot.push(o);
    const h = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }), q = uv().sub(0.5).mul(2), r = q.length(), close = uniform(0);
    h.colorNode = vec3(2.4, 0.1, 0.03); h.opacityNode = max(smoothstep(0.045, 0.02, abs(r.sub(close.oneMinus().mul(0.55).add(0.36)))), smoothstep(0.75, 0, r).pow(2).mul(0.4).mul(blink));
    const ring = new T.Mesh(new T.PlaneGeometry(0.62, 0.62), h); ring.userData.close = close; ring.visible = false; ring.renderOrder = 9; this.scene.add(ring); this.halo.push(ring);
  }

  private makeBin(): T.Mesh {
    const b = new Batch(), l = new Batch(), at = (g: T.BufferGeometry) => g.translate(BIN.x, 0, BIN.z);
    b.add({ hex: 0x8c2a18, rough: 0.5, metal: 0.25 }, at(drum([[0, 0.01], [0.15, 0.01], [0.165, 0.03], [0.172, 0.4], [0.165, 0.4], [0.15, 0.06], [0, 0.05]], 36))); b.add({ hex: STEEL, rough: 0.4, metal: 0.8 }, ...[0.1, 0.31].map((y) => at(drum([[0.168, y - 0.014], [0.182, y - 0.008], [0.182, y + 0.008], [0.168, y + 0.014]], 36))), at(drum([[0.172, 0.385], [0.184, 0.39], [0.184, 0.405], [0.16, 0.405]], 36)));
    b.add({ hex: 0xe9e4d2, rough: 0.8, metal: 0 }, at(bare(new T.CylinderGeometry(0.1755, 0.1735, 0.13, 20, 1, true, -0.75, 1.5)).translate(0, 0.205, 0)));
    const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = true; this.scene.add(m);
    l.add({ hex: 0x6b757a, rough: 0.35, metal: 0.8 }, drum([[0, 0.05], [0.06, 0.046], [0.15, 0.02], [0.19, 0.016], [0.19, 0], [0, 0]], 36), rod([-0.05, 0.05, 0], [-0.05, 0.085, 0], 0.009, 8), rod([0.05, 0.05, 0], [0.05, 0.085, 0], 0.009, 8), rod([-0.055, 0.085, 0], [0.055, 0.085, 0], 0.01, 8));
    const lid = new T.Mesh(l.build(), this.coat); lid.castShadow = true; lid.position.set(BIN.x, 0.405, BIN.z); this.scene.add(lid); return lid;
  }

  /** It pushes whatever lies about off to the side. */
  private makeBar(): T.Group {
    const g = new T.Group(), b = new Batch(), long = FLOOR.front - 0.28, z = (FLOOR.front + 0.32) / 2;
    b.add({ hex: YELLOW, tile: 'hazard', rough: 0.5, scale: 0.2 }, block(-0.05, 0.11, z, 0.05, 0.14, long, 0.01)); b.add({ hex: 0x15181a, rough: 0.9 }, block(-0.03, 0.03, z, 0.03, 0.05, long, 0.004)); b.add({ hex: STEEL, rough: 0.4, metal: 0.7 }, block(-0.15, 0.12, 0.45, 0.2, 0.12, 0.2, 0.02));
    const m = new T.Mesh(b.build(), this.coat); m.castShadow = true; g.add(m);
    const l = new T.MeshBasicNodeMaterial(); l.colorNode = mix(vec3(0.5, 0.12, 0.02), vec3(5, 1.7, 0.2), this.beacon); const lamp = new T.Mesh(new T.SphereGeometry(0.04, 14, 10), l); lamp.position.set(-0.15, 0.2, 0.45); g.add(lamp); g.visible = false; this.scene.add(g); return g;
  }

  /** The light under the crate that shows where it is going to land. */
  private makeSpot(): T.Mesh {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending }), q = uv(), across = abs(q.x.sub(0.5)).mul(2);
    m.colorNode = mix(vec3(0.8, 0.5, 0.14), vec3(0.3, 1.1, 0.35), this.aim); m.opacityNode = smoothstep(1, 0.72, across).mul(smoothstep(0.45, 1, across).mul(0.5).add(0.14)).mul(smoothstep(0, 0.12, q.y)).mul(smoothstep(1, 0.75, q.y)).mul(0.42);
    const o = new T.Mesh(new T.PlaneGeometry(0.2, 1), m); o.renderOrder = 6; this.scene.add(o); return o;
  }

  private buildRoom(): void {
    const { scene } = this, b = new Batch(), W = SIDE + 0.9;
    const floor = new T.Shape([[-W, -7], [W, -7], [W, -WALL], [-W, -WALL]].map(([x, y]) => new T.Vector2(x, y))), pit = new T.Path([[-PIT.half, -PIT.front], [-PIT.half, -PIT.back], [PIT.half, -PIT.back], [PIT.half, -PIT.front]].map(([x, y]) => new T.Vector2(x, y))); floor.holes.push(pit);
    b.add({ hex: 0x566066, tile: 'floor', rough: 0.45, metal: 0.4, scale: 0.8 }, bare(new T.ShapeGeometry(floor).rotateX(-Math.PI / 2)));
    const edge = (x: number, z: number, w: number, d: number) => bare(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2)).translate(x, 0.006, z), mid = (PIT.front + PIT.back) / 2, long = PIT.front - PIT.back;
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.7, scale: 0.25 }, edge(0, PIT.front + 0.045, 2 * PIT.half + 0.18, 0.09), edge(0, PIT.back - 0.045, 2 * PIT.half + 0.18, 0.09), edge(-PIT.half - 0.045, mid, 0.09, long), edge(PIT.half + 0.045, mid, 0.09, long));
    b.add({ hex: 0x0b0e10, rough: 1 }, block(0, -2, PIT.back - 0.03, 2 * PIT.half, 4, 0.05, 0), ...[-1, 1].map((s) => block(s * (PIT.half + 0.02), -2, mid, 0.05, 4, long, 0))); b.add({ hex: 0xffb347, glow: 2.4 }, ...[-0.5, -1.1, -1.8].map((y) => block(0, y, PIT.back + 0.004, 2 * PIT.half - 0.1, 0.025, 0.01, 0)));
    // The wall behind them, and a niche in it for the ones that are done.
    b.add({ hex: 0x46525a, tile: 'wall', rough: 0.62, metal: 0.3, scale: 0.85 }, block(0, 2.1, WALL - 0.1, 2 * W, 4.4, 0.2, 0.01));
    for (const s of [-1, 1]) {
      b.add({ hex: 0x3a454c, tile: 'wall', rough: 0.62, metal: 0.3, scale: 0.85 }, block(s * (SIDE + 0.6), 2.1, 0.2, 0.2, 4.4, 5, 0.01));
      b.add({ hex: 0x232b30, rough: 0.5, metal: 0.5 }, block(s * (SIDE - 0.05), 2.1, WALL + 0.16, 0.2, 4.4, 0.34, 0.03), block(s * 0.62, 3.2, WALL + 0.06, 0.09, 2, 0.14, 0.02)); b.add({ hex: s > 0 ? 0xbfe0ff : 0xffd9a0, glow: 3.2 }, block(s * (SIDE - 0.05), 2.2, WALL + 0.34, 0.035, 2.3, 0.02, 0.004));
    }
    // Shelves with more grenades than anybody should keep in one place.
    b.add({ hex: 0x5f6a70, rough: 0.4, metal: 0.7 }, ...[0.62, 1.22, 1.82, 2.42].flatMap((y) => [-1, 1].map((s) => block(s * 1.02, y, WALL + 0.22, 0.86, 0.035, 0.36, 0.006))), ...[-1, 1].flatMap((s) => [0.6, 1.44].map((x) => block(s * x, 1.4, WALL + 0.38, 0.035, 2.5, 0.035, 0.004))));
    for (const [i, y] of [0.62, 1.22, 1.82].entries()) for (const s of [-1, 1]) for (let k = 0; k < 2; k++) { if (chance(i * 7 + k * 3 + s) > 0.86) continue; const x = s * (0.82 + k * 0.41), h = 0.3 + 0.1 * chance(i + k * 5 + s); b.add({ hex: chance(i * 3 + k + s) > 0.5 ? 0x474f2c : 0x3a442b, rough: 0.7, metal: 0.1 }, block(x, y + 0.02 + h / 2, WALL + 0.22, 0.36, h, 0.3, 0.012)); b.add({ hex: YELLOW, rough: 0.6 }, block(x, y + h - 0.03, WALL + 0.374, 0.36, 0.022, 0.006, 0)); b.add({ hex: 0xa39e8c, rough: 0.8 }, block(x, y + 0.02 + h * 0.42, WALL + 0.374, 0.16, 0.09, 0.006, 0)); }
    b.add({ hex: 0x59683a, rough: 0.42, metal: 0.25 }, ...Array.from({ length: 26 }, (_, i) => ball(0.05, (i % 2 ? 1 : -1) * (0.68 + 0.105 * (Math.floor(i / 2) % 7) + 0.02 * chance(i)), 2.485 + (i > 13 ? 0.082 : 0), WALL + 0.2 + 0.09 * chance(i + 4), 1, 1, 1, 12)));
    // The rail over their heads, and what holds it.
    b.add({ hex: STEEL, rough: 0.35, metal: 0.8 }, block(0, RAIL - 0.02, SEAT.z - 0.1, 2 * W, 0.05, 0.05, 0.006)); b.add({ hex: 0x2b3338, rough: 0.5, metal: 0.5 }, block(0, RAIL + 0.07, SEAT.z - 0.1, 2 * W, 0.12, 0.2, 0.02), ...[-1.35, 1.35].map((x) => block(x, RAIL + 0.35, SEAT.z - 0.1, 0.16, 0.6, 0.16, 0.02)), block(0, RAIL + 0.5, WALL + 0.6, 2 * W, 0.2, 0.3, 0.03)); b.add({ hex: 0xffe3b4, glow: 6 }, block(-0.75, RAIL + 0.37, WALL + 0.6, 0.8, 0.03, 0.12, 0.006), block(0.75, RAIL + 0.37, WALL + 0.6, 0.8, 0.03, 0.12, 0.006));
    for (const x of PLACES) { b.add({ hex: 0x2b3338, rough: 0.5, metal: 0.5 }, block(x - 0.4, PARKED.y + 0.3, WALL + 0.14, 0.17, 0.26, 0.28, 0.025)); b.add({ hex: 0x9aa3a6, rough: 0.3, metal: 0.85 }, ball(0.06, x - 0.4, PARKED.y + 0.3, WALL + 0.3, 1, 1, 1, 16)); }
    b.add({ hex: 0x5e6a70, rough: 0.4, metal: 0.7 }, rod([-1.5, 0, WALL + 0.08], [-1.5, 4, WALL + 0.08], 0.035), rod([0.5, 0, WALL + 0.06], [0.5, 4, WALL + 0.06], 0.022), rod([-0.5, 0, WALL + 0.06], [-0.5, 4, WALL + 0.06], 0.022)); b.add({ hex: 0x9a3a1a, rough: 0.5 }, ...[0.9, 2.7].map((y) => drum([[0.036, y - 0.05], [0.045, y - 0.045], [0.045, y + 0.045], [0.036, y + 0.05]], 16).translate(-1.5, 0, WALL + 0.08)));
    // What everybody needs to know.
    b.add({ hex: YELLOW, rough: 0.6, metal: 0.1 }, block(0, 2.82, WALL + 0.05, 1.06, 0.56, 0.04, 0.02));
    b.add({ hex: 0xf0ead6, rough: 0.95, metal: 0 }, block(0, 0, 0, 0.7, 0.17, 0.008, 0).rotateZ(-0.05).translate(0.06, 2.66, WALL + 0.085));
    const all = new T.Mesh(b.build(), this.coat); all.receiveShadow = all.castShadow = true; scene.add(all);
  }

  private letter(): void {
    this.lettered = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z: number, turn = 0, to: T.Object3D = this.scene) => { const m = stencil(text, w, h, ink); m.position.set(x, y, z); m.rotation.z = turn; to.add(m); };
    say(`${LOAD_OF} PER MISSILE`, 0.94, 0.22, '#17150f', 0, 2.94, WALL + 0.075); say('LEAVE THE PINS IN', 0.64, 0.12, '#a3180c', 0.06, 2.66, WALL + 0.095, -0.05);
    say('NO PIN?', 0.2, 0.1, '#a3180c', BIN.x, 0.205, BIN.z + 0.178); say('GRENADES', 0.3, 0.1, '#e0b21c', 0, 0, 0.172, 0, this.crate);
    PLACES.forEach((x, i) => say(['HOLD THIS', 'HOLD THIS', 'HOLD THIS'][i], 0.24, 0.07, '#a3180c', x - 0.034, 0.349, 0.161, 0.04, this.missiles[i].torn));
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear;
    for (const [c, W, H, up, down] of [[this.camera, w, h, top, bottom], [this.monitorCamera, 82, 56, 0, 0]] as const) {
      // Flat on to the wall, and moved up or down until everything is between the readouts.
      const tall = H - up - down, scale = Math.min(W / 2 / FIT.half, tall / (FIT.high - FIT.low)), mid = (FIT.high + FIT.low) / 2, y = mid + (up + tall / 2 - H / 2) / scale;
      c.aspect = W / H; c.fov = (Math.atan(H / 2 / scale / FAR) * 360) / Math.PI; c.position.set(0, y, FAR); c.rotation.set(0, 0, 0); c.updateProjectionMatrix(); c.updateMatrixWorld();
      if (c === this.camera) this.base = { x: 0, y };
    }
  }
  toPage(x: number, y: number, z = 0): Point { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** The place where things fall that a finger points at. */
  toRoom(px: number, py: number): Point { const a = this.toPage(0, 0), b = this.toPage(1, 1); return { x: (px - a.x) / (b.x - a.x), y: (py - a.y) / (b.y - a.y) }; }

  update(run: CramRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time;
    if (run !== this.run) {
      this.run = run; this.last = t; this.jolt = this.swing = 0; this.bangAt = -9; this.away = false; this.sooty = -1; this.kept.clear(); this.spin.clear(); this.puffs.clear(); this.sparks.clear(); this.pins.clear(); this.flash.intensity = 0;
      for (const h of [this.rider, ...this.holders]) h.person.soot(false);
    }
    const step = Math.min(0.1, Math.max(0, t - this.last)); this.last = t;
    const gone = Math.max(0, run.leaving), sunk = run.sunk * DEEP + (gone > 0 ? gone * gone * 7 : 0);
    this.rack.position.y = -sunk; this.rack.visible = gone < 1.6;
    this.bangs(run, t);
    run.tubes.forEach((_, i) => this.poseMissile(run, i, t, sunk, step));
    this.poseRider(run, t, step, still);
    this.holders.forEach((h, i) => this.poseHolder(run, h, i, t, still));
    this.poseBalls(run, t, sunk, still);
    this.poseHot(run, t, step);
    const under = run.under, on = run.open && !run.stunned; this.spot.visible = on; this.aim.value += (+(under >= 0) - this.aim.value) * Math.min(1, step * 14);
    const low = under >= 0 ? TUBE.rim - 0.1 : 0.05, high = SPOUT - 0.02; this.spot.position.set(run.x, (low + high) / 2, 0.03); this.spot.scale.y = high - low;
    const k = (t - run.sweepAt) / 1.3; this.bar.visible = k > -0.1 && k < 1.15; this.bar.position.x = run.bar; this.beacon.value = 0.5 + 0.5 * Math.sin(t * 16);
    const since = t - run.bang.at, bin = run.bang.by === 'bin' && since < 0.9 ? since : 9; this.lid.position.y = 0.405 + (bin < 0.9 ? 0.62 * Math.max(0, Math.sin(Math.min(1, bin / 0.62) * Math.PI)) + 0.05 * Math.exp(-bin * 4) : 0); this.lid.rotation.z = bin < 0.62 ? bin * 9 : 0;
    const air = run.balls.find((b) => b.at === 'flung'); if (air && t - air.flungAt > 0.3) { this.lid.position.y += 0.25 * smooth(0.3, 0.45, t - air.flungAt); this.lid.position.x = BIN.x + 0.22 * smooth(0.3, 0.45, t - air.flungAt); } else this.lid.position.x = BIN.x;
    if (gone > 0 && !this.away) { this.away = true; this.jolt = 1.6; this.flash.position.set(0, -0.3, 0.2); this.flash.intensity = 45; for (let i = 0; i < 30; i++) this.puffs.add((chance(i) - 0.5) * 2.2, 0.05, 0.1 + 0.3 * chance(i + 3), (chance(i + 2) - 0.5) * 1.6, 0.6 + 1.5 * chance(i + 5), 0.5 + 0.6 * chance(i), 1.1 + 0.8 * chance(i + 7), i < 10 ? [1.4, 0.6, 0.16, 0.6] : [0.36, 0.35, 0.33, 0.5]); }
    this.flash.intensity *= Math.exp(-step * 8); this.jolt *= Math.exp(-step * 7);
    this.puffs.update(step); this.sparks.update(step, 6, 0.02); this.pins.update(step, 9, 0.02);
    const shake = still ? 0 : this.jolt * 0.03; this.camera.position.set(this.base.x + shake * Math.sin(t * 91), this.base.y + shake * Math.sin(t * 77), FAR); this.camera.updateMatrixWorld();
  }

  /** Whatever has just gone off. */
  private bangs(run: CramRun, t: number): void {
    const { bang } = run; if (bang.at <= this.bangAt || t - bang.at > 0.2) return; this.bangAt = bang.at;
    const { x, y, z, by } = bang, big = by === 'missile' ? 1.7 : by === 'floor' ? 1.3 : 0.7;
    this.jolt = by === 'bin' ? 0.9 : 2.6; this.flash.position.set(x, y + 0.45, z + 0.5); this.flash.intensity = by === 'bin' ? 12 : 26;
    for (let i = 0; i < 24 * big; i++) this.puffs.add(x + (chance(i) - 0.5) * 0.3 * big, y + chance(i + 7) * 0.2, z + 0.1 + 0.3 * chance(i + 1), (chance(i + 2) - 0.5) * 2.6 * big, (0.3 + 1.6 * chance(i + 5)) * big, (0.22 + 0.3 * chance(i)) * big, 0.7 + 0.8 * chance(i + 3), i < 8 ? [1.7, 0.7, 0.16, 0.85] : [0.17, 0.165, 0.16, 0.7]);
    for (let i = 0; i < 24; i++) this.sparks.add({ x, y, z: z + 0.1, vx: (chance(i + 1) - 0.5) * 6 * big, vy: 1 + 3.5 * chance(i + 4), vz: chance(i + 6), life: 0.5 + 0.5 * chance(i), size: 1.3 });
    if (by !== 'bin') { this.sooty = run.rack; for (const h of [this.rider, ...this.holders]) h.person.soot(true); }
  }

  private poseMissile(run: CramRun, i: number, t: number, sunk: number, step: number): void {
    const q = run.tubes[i], m = this.missiles[i], lost = t - q.lostAt, gone = lost < AGAIN, slip = run.slipped === i && run.slipping ? t - run.slipAt : -1;
    m.clamp.visible = !q.held; m.torn.visible = q.held;
    // One that leaves by itself goes up through the ceiling, and the next one comes up from below.
    const up = !gone ? 0 : lost < 0.75 ? 26 * lost * lost : -1.35 * (1 - smooth(0.8, AGAIN, lost));
    m.group.position.y = TUBE.foot + up; m.group.rotation.set(slip >= 0 ? 0.75 * smooth(0, 0.22, slip) * (1 - smooth(1.5, 2.2, slip)) : 0, gone && lost < 0.75 ? lost * 9 : 0, -q.lean);
    if (gone && lost < 0.6 && step) for (let k = 0; k < 2; k++) { this.puffs.add(q.x + (chance(t * 99 + k) - 0.5) * 0.2, 0.35 + up, 0.05, (chance(t * 77 + k) - 0.5) * 0.8, -0.6, 0.4, 0.8, k ? [1.6, 0.7, 0.18, 0.8] : [0.4, 0.38, 0.36, 0.6]); this.sparks.add({ x: q.x, y: 0.4 + up, z: 0.1, vx: (chance(t * 55 + k) - 0.5) * 3, vy: -1, life: 0.5, size: 1.4 }); }
    m.full.value += (run.inside(i) / LOAD_OF - m.full.value) * Math.min(1, step * 16 + +(step === 0)); m.near.value = +(run.under === i);
    // The cone: from the wall, over the opening, and on with two turns.
    const k = q.capAt < Infinity ? t - q.capAt : -1, over = smooth(0, CONE * 0.55, k), down = smooth(CONE * 0.4, CONE, k), on = run.mouth(i), back = k > 0 ? smooth(CONE + 0.12, CONE + 0.5, k) : 0, fresh = run.phase === 'swap' && run.rack ? smooth(0.1, 0.7, t - run.rackAt) : run.rack || t > OPENS ? 1 : smooth(0.9, 1.5, t);
    const c = m.cone; c.position.set(q.x + (on.x - q.x) * over, PARKED.y + (on.y + 0.16 - PARKED.y) * over - 0.16 * down - sunk * +(k > CONE), PARKED.z * (1 - over)); c.rotation.set(0, down * Math.PI * 2, -q.lean * down);
    if (k < 0) c.position.z = WALL + 0.45 + (PARKED.z - WALL - 0.45) * fresh; c.visible = !(k < 0 && fresh < 0.15);
    // The arm that brings it holds on to it by the collar, and goes back to the wall with that.
    const w = m.claw, hub = { x: q.x - 0.4, y: PARKED.y + 0.3, z: WALL + 0.3 }; w.position.copy(c.position); if (k > CONE) w.position.y += sunk; w.rotation.copy(c.rotation); w.rotation.y = 0;
    if (back > 0) { w.position.y += 0.42 * Math.min(1, back * 2.2) + (PARKED.y - w.position.y - 0.42) * smooth(0.45, 1, back); w.position.z += (PARKED.z - w.position.z) * smooth(0.45, 1, back); w.rotation.z *= 1 - back; }
    const at = new T.Vector3(-0.26, 0.225, 0).applyEuler(w.rotation).add(w.position), way = at.clone().sub(new T.Vector3(hub.x, hub.y, hub.z)); m.arm.position.set(hub.x, hub.y, hub.z); m.arm.scale.z = way.length(); m.arm.lookAt(at); w.visible = c.visible || k > 0;
    if (k >= CONE && k - step < CONE) { this.jolt = Math.max(this.jolt, 0.35); for (let n = 0; n < 12; n++) { const a = (n / 12) * Math.PI * 2; this.sparks.add({ x: on.x + Math.cos(a) * 0.26, y: on.y, z: Math.sin(a) * 0.26, vx: Math.cos(a) * 1.6, vy: 0.8 + chance(n), vz: Math.sin(a) * 1.6, life: 0.4, size: q.clean ? 1.5 : 0.9 }); } }
  }

  private poseRider(run: CramRun, t: number, step: number, still: boolean): void {
    const { sled, crate, rider: { person: p, face } } = this, flung = run.stunned && run.bang.by !== 'bin', since = t - run.bang.at;
    this.swing += (Math.max(-1, Math.min(1, -run.vx * 0.35)) - this.swing) * Math.min(1, step * 7);
    const wild = flung ? 0.35 * Math.exp(-since * 2) * Math.sin(since * 11) : 0;
    sled.position.x = run.x; sled.rotation.z = 0; const lean = this.swing * 0.1 + wild; sled.position.x += Math.sin(lean) * 0.4; sled.rotation.z = lean * 0.6;
    const shake = run.pouring && !still ? 0.012 * Math.sin(t * 46) : 0, tip = run.tip;
    crate.position.set(shake, CRATE.y - 0.15 * tip + 0.008 * Math.sin(t * 2), CRATE.z - 0.08 * (1 - tip)); crate.rotation.set(0.06 + 1.2 * tip, 0, shake * 2);
    p.crate(tip, this.swing + wild * 2, still ? 1 : t); sled.updateMatrixWorld(true); for (const i of [0, 1]) p.touch(i, crate.localToWorld(new T.Vector3((i ? -1 : 1) * 0.232, 0.02, 0.06)), 1.8); face.set(flung ? 1 : run.called > 0.6 ? 0.7 : 0.12 + 0.35 * tip, flung ? 1 : run.called > 0.6 ? -0.8 : -0.35); face.look(0, -0.3);
    if (run.called > 0.7 && !still) p.head.rotation.x = -0.1;
  }

  /** Where to look out from between two missiles, once theirs is closed. */
  private gap(run: CramRun, i: number): number { return i === 1 ? (run.tubes[2].held ? -0.38 : 0.38) : i ? 0.38 : -0.38; }
  /** Behind the missile they hold, or off to the side with nothing to do. */
  private poseHolder(run: CramRun, one: One, i: number, t: number, still: boolean): void {
    const q = run.tubes[i], { body, person: p, face } = one, s = still ? i : t, slip = run.slipped === i && run.slipping ? t - run.slipAt : -1, away = run.called > 0.7, hit = run.helmet.tube === i ? t - run.helmet.at : 9;
    body.visible = q.held; if (!q.held) return;
    if (this.sooty >= 0 && this.sooty !== run.rack) { this.sooty = -1; for (const h of this.holders) h.person.soot(false); }
    p.body.position.set(0, 0, 0);
    const come = run.rack ? smooth(0.3, 1.1, t - run.rackAt) : smooth(0.6, 1.5, t); body.rotation.set(0, Math.PI, 0); body.position.set(q.x, 0, -0.37 - 0.5 * (1 - come));
    if (away) { if (run.packed > run.total * 0.6) p.cheer(s + i * 0.3, 2.65); else p.watch(s, 0, 0); body.position.z = -0.5; body.position.x = this.gap(run, i); face.set(0.7, -0.6); face.look(0, 0); return; }
    if (slip >= 0) { // the feet go first
      const side = smooth(0, 0.35, slip), up = smooth(1.7, 2.3, slip), fly = Math.min(1, slip / 0.38); body.position.x = q.x + (this.gap(run, i) - q.x) * side * (1 - up); body.position.z = -0.42;
      if (fly < 1) { p.slips(smooth(0, 0.4, fly), t); body.position.y = 0.55 * Math.sin(Math.PI * fly) - 0.35 * fly * fly; body.rotation.x = 0.95 * smooth(0, 0.7, fly); face.set(1, 1); return; }
      if (up < 0.5) { p.pratfall(s); body.position.y = 0.2 + 0.09 * Math.exp(-(slip - 0.38) * 7) * Math.abs(Math.sin((slip - 0.38) * 16)); face.set(0.45, 1, slip < 0.8 ? 1 : 0); face.look(0.4 * Math.sin(t * 5), 0.4 * Math.cos(t * 5)); return; }
      p.stand(); body.position.y = -0.3 * (1 - up); face.set(0.1, 0.6); face.look(0, 0); return;
    }
    if (t < q.lostAt + AGAIN) { p.attend(s, 1, 0.4 * (1 - smooth(0.5, 1.2, t - q.lostAt))); face.set(0.8, 1); face.look(0, 0.4); return; }
    const full = run.inside(i) / LOAD_OF, down = run.sunk > 0.02 || q.capAt < Infinity;
    if (down) body.position.x += (this.gap(run, i) - q.x) * smooth(0.25, 0.7, t - Math.min(q.capAt, t));
    if (down || come < 1) { p.stand(); face.set(0.1, -0.2); face.look(0, 0); if (q.capAt < Infinity && t - q.capAt < 1.2 && q.clean) { p.cheer(s, 2.6); face.set(0.8, -0.8); } return; }
    p.hug(q.lean, full, s); body.position.x = q.x + q.lean * 0.55; const m = this.missiles[i].group; m.updateWorldMatrix(true, false); for (const k of [0, 1]) p.touch(k, m.localToWorld(new T.Vector3((k ? -1 : 1) * 0.2, (k ? 1.16 : 1.02) - TUBE.foot, 0.215)), 2.6); const ow = hit < 0.5 ? Math.exp(-hit * 7) : 0;
    p.head.rotation.x -= 0.35 * ow; p.head.rotation.z += 0.2 * ow; face.set(ow > 0.1 ? 0.9 : 0.12 + 0.25 * full, ow > 0.1 ? 1 : 0.35, ow > 0.3 ? 1 : 0); face.look((run.x - q.x) * 0.3, 0.45);
  }

  private poseBalls(run: CramRun, t: number, sunk: number, still: boolean): void {
    const { grenades: g } = this, m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), at = new T.Vector3(), one = new T.Vector3(1, 1, 1), up = new T.Vector3(); let n = 0;
    for (const b of run.balls) {
      if (b.live !== null || n >= MOST) continue;
      let { x, y, z } = b;
      if (b.at === 'in') {
        const tube = run.tubes[b.tube], shut = t > tube.capAt + CONE; let k = this.kept.get(b.id);
        if (shut && !k) { const l = run.local(b.tube, x, y); k = { x: l.x, y: l.y, tube: b.tube, rack: run.rack }; this.kept.set(b.id, k); }
        if (k) { x = tube.x + k.x + Math.sin(tube.lean) * (k.y - TUBE.foot); y = k.y; }
        // Not all in one plane: it is round in there.
        const l = x - run.mouth(b.tube).x, deep = Math.sqrt(Math.max(0, (TUBE.half - BALL) ** 2 - l * l)); z = deep * 0.95 * Math.sin(b.id * 2.4); y -= sunk;
      }
      const roll = still ? 0 : -(x + z * 0.4) / BALL; q.setFromEuler(e.set(b.id * 1.7 + (b.at === 'air' ? (b.y - SPOUT) * 6 : 0), b.id * 2.9, b.id * 0.9));
      if (b.at !== 'air') q.premultiply(new T.Quaternion().setFromAxisAngle(up.set(0, 0, 1), roll));
      g.setMatrixAt(n++, m.compose(at.set(x, y, z), q, one));
    }
    g.count = n; g.instanceMatrix.needsUpdate = true;
  }

  private poseHot(run: CramRun, t: number, step: number): void {
    const live = run.balls.filter((b) => b.live !== null).slice(0, this.hot.length); let light = 0;
    this.hot.forEach((o, i) => {
      const b: Ball | undefined = live[i], h = this.halo[i]; o.visible = h.visible = !!b; if (!b) return;
      const left = b.live === Infinity ? 0.5 : Math.max(0, Math.min(1, (b.live! - t) / run.rules.fuse)), rate = 5 + 16 * (1 - left), blink = 0.5 + 0.5 * Math.sin(t * rate * 2), z = b.at === 'in' ? 0.12 : b.z;
      if (!this.spin.has(b.id)) { this.spin.set(b.id, t); this.pins.add({ x: b.x, y: b.y + 0.05, z: 0.1, vx: 0.9, vy: 1.2, vz: 0.35, life: 2.2, size: 1, spin: 14 }); }
      o.position.set(b.x, b.y, z); (o.userData.blink as { value: number }).value = blink; h.visible = b.at !== 'flung'; h.position.set(b.x, b.y, z + 0.1); h.scale.setScalar(1 + 0.06 * blink); (h.userData.close as { value: number }).value = 1 - left;
      if (step && Math.random() < 0.7) this.sparks.add({ x: b.x, y: b.y + 0.04, z: z + 0.05, vx: (Math.random() - 0.5) * 1.4, vy: 0.8 + Math.random(), vz: 0.3, life: 0.35, size: 0.9 });
      this.glow.position.set(b.x, b.y + 0.05, z + 0.3); light = 0.9 + 1.4 * blink;
    });
    this.glow.color.setHex(0xff4a20); this.glow.intensity = light;
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    sootReady(this.scene, ...[this.rider, ...this.holders].map((h) => h.person));
    const all: T.Object3D[] = [...this.hot, ...this.halo, this.bar, this.spot, ...this.holders.map((h) => h.body), ...this.missiles.flatMap((m) => [m.torn, m.clamp, m.cone])]; for (const o of all) o.visible = true;
    this.rack.position.y = 0; this.rack.visible = true; this.grenades.count = 1; this.puffs.add(0, 1, 0, 0, 0, 1, 1, [0.5, 0.5, 0.5, 0.5]); this.puffs.update(0.01); this.run = null;
    queueMicrotask(() => { for (const o of [...this.hot, ...this.halo, this.bar]) o.visible = false; });
  }
}
