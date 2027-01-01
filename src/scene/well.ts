import * as T from 'three/webgpu';
import { abs, float, max, mix, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { ABREAST, CHIEF, POD, SHEET_UP, SHELVES, THROWERS, type CatchRun, type Thing } from '../game/catch';
import type { MortarKind } from '../game/config';
import type { Point } from '../game/parts';
import { Rng } from '../game/rng';
import { reflections } from './contact';
import { Bolt } from './bolt';
import { Face, Person, sootReady } from './crew';
import { drum, rod, Shaft } from './emplacement';
import { ball, bare, bend, chance, Puffs } from './fillings';
import { block, kit, stencil } from './gear';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

// The shaft that shells come up from the magazine in, or came: the lift is stuck. One meter is one unit, the floor is
// at zero and the crew upstairs stands at UP. You look at it from ahead, and everything that falls does so at z = AT.

const UP = 6.2, AT = 0.35, WALL = -2.3, EDGE = -0.62, SIDE = 3.45;
const EYE = { y: 6.1, z: 15 }; // the camera
const LOW = { y: -0.3, z: 1.3 }, HIGH = { y: 8.2, z: -1 }, HALF = 3.16, MID = -0.17; // what has to be in the picture
const ENDS = 0.94; // from the middle of the sheet to whoever holds it
const POD_Z = -0.75, HOLE = 0.78;
const HAIR = [0x5a3a20, 0x17120f, 0x7a3b1d, 0x2c2622, 0xb9b4a8];
const ACROSS = 14, DEEP = 10; // the sheet, in squares
const SLOTS = ABREAST * SHELVES, SHELF = 0.275;

interface One { body: T.Group; person: Person; face: Face; phase: number }

export class Well {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(30, 1, 1, 60);
  readonly monitorCamera = new T.PerspectiveCamera(30, 0.82 / 0.56, 1, 60);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private coat = coating(false);
  private catchers: One[] = []; private throwers: One[] = []; private boss: One;
  private shells: Record<MortarKind, T.Mesh[]>;
  private odds: T.Mesh[];
  private sheet: T.Mesh; private hands = Array.from({ length: 4 }, () => new T.Vector3());
  private marks: { mesh: T.Mesh; near: { value: number }; bad: { value: number } }[] = [];
  private pod = new T.Group(); private shutter: T.Mesh; private funnel: T.Mesh; private rack: T.InstancedMesh; private lids: T.Mesh[]; private ready = uniform(0);
  private tails!: Record<MortarKind, T.BufferGeometry>;
  private shaft = new Shaft(HOLE, this.kit);
  private stars: T.Mesh[]; private leaked = 0;
  private flash = new T.PointLight(0xffa040, 0, 14, 1.4);
  private bolts: Bolt[]; private puffs = new Puffs(130); private bits: Bits; private sparks: Bits;
  private run: CatchRun | null = null; private last = 0; private jolt = 0; private popped = 0; private black = false;
  private done = new Set<string>();
  private lettered = false;
  private tilts: { c: T.PerspectiveCamera; tilt: number }[] = [];

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x07090b); scene.fog = new T.Fog(0x0a0e12, 15, 34);
    scene.environment = reflections(); scene.environmentIntensity = 0.5;
    scene.add(new T.HemisphereLight(0xb9cede, 0x4a3a28, 0.69));
    const key = new T.DirectionalLight(0xffe9c8, 3.4); key.position.set(-2.2, 20, 7.5); key.target.position.set(0, 2.6, -0.4);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 5.2, bottom: -4.2, near: 4, far: 30 });
    const front = new T.DirectionalLight(0xffdcae, 1.25); front.position.set(3, 7, 14);
    const cold = new T.PointLight(0x6fb4ff, 13, 12, 1.5); cold.position.set(-2.6, 3.4, -1.2);
    const above = new T.PointLight(0xffdfb0, 10, 7, 1.4); above.position.set(-0.4, 7.7, 1.9);
    scene.add(key, key.target, front, cold, above, this.flash);
    this.buildRoom();
    this.shells = { mortar: this.makeShells('mortar'), emsmortar: this.makeShells('emsmortar'), gasmortar: this.makeShells('gasmortar') };
    this.odds = this.makeOdds();

    // Two below in fire helmets, two above, and one with a clipboard who is in charge of all of it.
    const one = (i: number, vest = false): One => { const person = new Person(i, vest), face = new Face(HAIR[i], i % 2 === 0, i % 4), body = new T.Group(); person.head.add(face.group); body.rotation.order = 'YXZ'; body.add(person.body); scene.add(body); return { body, person, face, phase: 0 }; };
    this.catchers = [one(0), one(1)]; this.throwers = [one(2), one(3)]; this.boss = one(4, true);
    const hat = (hex: number, trim: number, to: One, comb: boolean) => {
      const b = new Batch(), brim = new T.Shape(); brim.absellipse(0, 0, 0.165, 0.205, 0, Math.PI * 2);
      b.add({ hex, rough: 0.3, metal: 0.1 }, bare(new T.SphereGeometry(0.142, 24, 12, 0, Math.PI * 2, 0, 1.7).scale(0.97, 1.05, 1.1)).translate(0, 0.13, 0.008), bare(new T.ExtrudeGeometry(brim, { depth: 0.014, bevelEnabled: false, curveSegments: 18 }).rotateX(-Math.PI / 2 + 0.1)).translate(0, 0.118, 0.03));
      if (comb) b.add({ hex: trim, rough: 0.4, metal: 0.3 }, block(0, 0.27, 0.01, 0.028, 0.045, 0.23, 0.008), block(0, 0.2, -0.142, 0.07, 0.075, 0.02, 0.008));
      const m = new T.Mesh(b.build(), this.coat); m.castShadow = true; to.person.bare(); to.person.head.add(m);
    };
    for (const c of this.catchers) hat(0xb92a16, 0xe0b21c, c, true); hat(0xbdb9ab, 0x20262a, this.boss, false);
    const board = new Batch(); board.add({ hex: 0x6b4a22, rough: 0.8 }, block(0, -0.02, -0.02, 0.24, 0.32, 0.014, 0.004)); board.add({ hex: 0xf2efe2, rough: 0.9 }, block(0, -0.03, -0.031, 0.2, 0.26, 0.006, 0)); board.add({ hex: 0xb9c0c2, rough: 0.3, metal: 0.8 }, block(0, 0.13, -0.034, 0.09, 0.03, 0.014, 0.003));
    const clip = new T.Mesh(board.build(), this.coat); clip.rotation.set(-0.5, Math.PI, 0); clip.position.set(-0.08, 0.02, -0.06); this.boss.person.grip.add(clip);

    this.stars = this.catchers.map(() => this.makeStars());
    this.sheet = this.makeSheet();
    for (let i = 0; i < 6; i++) this.marks.push(this.makeMark());
    ({ shutter: this.shutter, funnel: this.funnel, rack: this.rack, lids: this.lids } = this.makePod());
    this.shaft.group.position.set(POD.x, 0.004, POD_Z); scene.add(this.shaft.group);
    const r = new Rng(5); this.bolts = Array.from({ length: 5 }, () => new Bolt(r)); for (const b of this.bolts) scene.add(b.group);
    this.bits = new Bits(new T.BoxGeometry(0.12, 0.05, 0.08), new T.MeshStandardMaterial({ color: 0x2b2d2c, roughness: 0.8, metalness: 0.4 }), 40, (o, b) => o.rotation.set(b.spin * b.age, b.x * 7, b.spin * b.age * 0.7));
    this.sparks = new Bits(new T.SphereGeometry(0.028, 6, 4), new T.MeshBasicMaterial({ color: new T.Color(4, 2.6, 0.7) }), 60, (o, b) => o.scale.multiplyScalar(Math.max(0, 1 - b.age / b.life)));
    scene.add(this.bits.mesh, this.sparks.mesh, this.puffs.mesh);
  }

  /** A shell for a mortar, nose up: a fat drop with fins. */
  private makeShells(kind: MortarKind): T.Mesh[] {
    const b = new Batch(), ems = kind === 'emsmortar', gas = kind === 'gasmortar', body = ems ? 0xaeb9c4 : gas ? 0x3c4a2c : 0x9a9a55;
    b.add({ hex: body, rough: 0.38, metal: 0.25 }, drum([[0.05, -0.2], [0.1, -0.14], [0.142, -0.02], [0.15, 0.08], [0.138, 0.18], [0.105, 0.28]], 24));
    b.add({ hex: ems ? 0x2a6bd0 : gas ? 0xc4d62a : 0xc93a16, rough: 0.35, metal: 0.2 }, drum([[0.106, 0.278], [0.075, 0.345], [0.045, 0.375], [0.045, 0.41], [0, 0.415]], 24));
    if (ems) b.add({ hex: 0x5fd0ff, glow: 5 }, drum([[0.143, -0.02], [0.156, -0.01], [0.156, 0.03], [0.15, 0.045]], 24), drum([[0.146, 0.13], [0.152, 0.14], [0.147, 0.17], [0.139, 0.175]], 24));
    // Gas sloshes behind a round window, and the valve on top of it does not quite close.
    else if (gas) { b.add({ hex: 0x9dff2a, glow: 2.6 }, drum([[0.139, -0.03], [0.149, -0.02], [0.153, 0.06], [0.152, 0.1], [0.142, 0.11]], 24)); b.add({ hex: 0xc4d62a, rough: 0.45 }, drum([[0.144, 0.15], [0.149, 0.155], [0.14, 0.205], [0.13, 0.21]], 24)); b.add({ hex: 0x20262a, rough: 0.5, metal: 0.4 }, ...Array.from({ length: 6 }, (_, i) => block(0.15, 0.04, 0, 0.014, 0.16, 0.034, 0.004).rotateY((i / 6) * Math.PI * 2))); }
    else b.add({ hex: 0xf0c020, rough: 0.5 }, drum([[0.144, 0.13], [0.15, 0.14], [0.143, 0.19], [0.134, 0.195]], 24), drum([[0.147, -0.01], [0.153, 0], [0.155, 0.03], [0.15, 0.04]], 24));
    b.add({ hex: 0x4a5054, rough: 0.4, metal: 0.7 }, drum([[0, -0.36], [0.036, -0.36], [0.036, -0.17], [0.06, -0.17]], 14), ...Array.from({ length: 6 }, (_, i) => block(0.075, -0.295, 0, 0.085, 0.12, 0.012, 0.002).rotateY((i / 6) * Math.PI * 2)), drum([[0.116, -0.35], [0.122, -0.35], [0.122, -0.24], [0.116, -0.24], [0.116, -0.35]], 24));
    const g = b.build();
    return Array.from({ length: 16 }, () => { const m = new T.Mesh(g, this.coat); m.castShadow = true; m.visible = false; this.scene.add(m); return m; });
  }

  /** What else was lying around up there. */
  private makeOdds(): T.Mesh[] {
    const boot = new Batch(), duck = new Batch(), plant = new Batch();
    boot.add({ hex: 0xb8763a, rough: 0.55 }, drum([[0, -0.1], [0.1, -0.1], [0.105, 0.05], [0.125, 0.24], [0.118, 0.26], [0.1, 0.24], [0, 0.2]], 20).scale(1, 1, 1.12), ball(0.115, 0.13, -0.17, 0, 1.45, 0.85, 1), block(0.05, -0.15, 0, 0.26, 0.16, 0.2, 0.05)); boot.add({ hex: 0x3a3029, rough: 0.9 }, block(0.09, -0.27, 0, 0.42, 0.055, 0.23, 0.02), block(-0.05, -0.3, 0, 0.13, 0.06, 0.21, 0.01)); boot.add({ hex: 0xd8321c, rough: 0.8 }, ...[0, 1, 2, 3].map((i) => rod([0.1, 0.12 - i * 0.07, -0.07], [0.115 + i * 0.012, 0.1 - i * 0.07, 0.07], 0.01, 6)));
    duck.add({ hex: 0xffc917, rough: 0.3, metal: 0 }, ball(0.21, 0, -0.08, 0, 1.2, 0.82, 0.95, 24), ball(0.145, 0.13, 0.14, 0, 1, 1, 1, 22), ball(0.1, -0.23, 0.02, 0, 1.1, 0.8, 0.8), ball(0.11, -0.03, -0.05, 0.16, 1.4, 0.8, 0.5), ball(0.11, -0.03, -0.05, -0.16, 1.4, 0.8, 0.5)); duck.add({ hex: 0xf06a10, rough: 0.35, metal: 0 }, ball(0.06, 0.28, 0.12, 0, 1.3, 0.45, 1.1)); duck.add({ hex: 0x14110c, rough: 0.2 }, ball(0.024, 0.21, 0.19, 0.095), ball(0.024, 0.21, 0.19, -0.095));
    plant.add({ hex: 0xb4562c, rough: 0.8, metal: 0 }, drum([[0, -0.28], [0.12, -0.28], [0.165, -0.04], [0.185, -0.04], [0.185, 0.02], [0.15, 0.02], [0, 0]], 22)); plant.add({ hex: 0x2f7a2a, rough: 0.7, metal: 0 }, ...Array.from({ length: 11 }, (_, i) => bare(new T.SphereGeometry(0.1, 8, 6)).scale(0.42, 2, 0.16).translate(0, 0.19, 0).rotateZ(0.25 + 0.75 * chance(i)).rotateY(i * 2.4)));
    return [boot, duck, plant].map((b) => { const m = new T.Mesh(b.build(), this.coat); m.castShadow = true; m.visible = false; this.scene.add(m); return m; });
  }

  /** What goes round the head of somebody who is dizzy. */
  private makeStars(): T.Mesh {
    const star = new T.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.026 : 0.06, a = (i / 10) * Math.PI * 2 + Math.PI / 2; star[i ? 'lineTo' : 'moveTo'](r * Math.cos(a), r * Math.sin(a)); } star.closePath();
    const b = new Batch(); b.add({ hex: 0xffd83a, glow: 1.6 }, ...Array.from({ length: 5 }, (_, i) => bare(new T.ExtrudeGeometry(star, { depth: 0.016, bevelEnabled: false })).translate(0, 0, 0.29).rotateY((i / 5) * Math.PI * 2)));
    const m = new T.Mesh(b.build(), this.coat); m.visible = false; this.scene.add(m); return m;
  }

  private makeSheet(): T.Mesh {
    const g = new T.PlaneGeometry(1, 1, ACROSS, DEEP), m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 0.9, metalness: 0 }), q = uv().sub(0.5), r = q.mul(vec3(1.34, 1, 1).xy).length();
    const ring = smoothstep(0.012, 0, abs(r.sub(0.33)).sub(0.05)).max(smoothstep(0.125, 0.11, r)), hem = smoothstep(0.455, 0.462, max(abs(q.x), abs(q.y))), weave = uv().x.mul(330).sin().mul(uv().y.mul(260).sin()).mul(0.05).add(0.95);
    m.colorNode = mix(mix(vec3(0.5, 0.47, 0.4), vec3(0.5, 0.025, 0.015), ring), vec3(0.55, 0.33, 0.03), hem).mul(weave);
    const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.scene.add(o);
    return o;
  }

  /** On the floor, where something is about to come down. It closes in on the middle as that comes closer. */
  private makeMark(): { mesh: T.Mesh; near: { value: number }; bad: { value: number } } {
    const near = uniform(0), bad = uniform(0), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), q = uv().sub(0.5).mul(2), r = q.length();
    const line = (at: T.Node<'float'>, w: number) => smoothstep(w, w * 0.6, abs(r.sub(at))), cross = smoothstep(0.09, 0.06, abs(abs(q.x).sub(abs(q.y)))).mul(smoothstep(0.42, 0.38, r));
    m.colorNode = mix(vec3(0.95, 0.6, 0.06), vec3(1.3, 0.09, 0.03), bad);
    m.opacityNode = max(line(float(0.45), 0.05), line(near.oneMinus().mul(0.5).add(0.45), 0.045), mix(smoothstep(0.16, 0.12, r), cross, bad)).mul(smoothstep(0, 0.2, near)).mul(0.95);
    const mesh = new T.Mesh(new T.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), m); mesh.position.set(0, 0.02, AT); mesh.visible = false; mesh.renderOrder = 2; this.scene.add(mesh);
    return { mesh, near, bad };
  }

  private makePod(): { shutter: T.Mesh; funnel: T.Mesh; rack: T.InstancedMesh; lids: T.Mesh[] } {
    const { pod } = this, b = new Batch(), eight = (r: number, y: number, h: number, r2 = r) => bare(new T.CylinderGeometry(r2, r, h, 8).rotateY(Math.PI / 8)).translate(0, y + h / 2, 0), add = (g: T.BufferGeometry, to: T.Object3D = pod) => { const m = new T.Mesh(g, this.coat); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
    // A pod with its side open: the magazine in front, and the mortar folded up behind it.
    b.add({ hex: 0x3a4145, rough: 0.5, metal: 0.4 }, eight(0.62, 0.02, 0.3, 0.7), eight(0.7, 0.32, 0.12), eight(0.66, 1.62, 0.16, 0.56)); b.add({ hex: 0x252b2e, rough: 0.6, metal: 0.4 }, eight(0.6, 0.44, 1.18), block(0, 1.02, 0.5, 0.9, 1.2, 0.2, 0.02));
    b.add({ hex: 0x4f9a3a, rough: 0.5, metal: 0.1 }, block(-0.5, 1.02, 0.55, 0.09, 1.24, 0.2, 0.015), block(0.5, 1.02, 0.55, 0.09, 1.24, 0.2, 0.015), block(0, 1.62, 0.56, 1.09, 0.09, 0.2, 0.015), block(0, 0.42, 0.56, 1.09, 0.09, 0.2, 0.015));
    b.add({ hex: 0xe0b21c, rough: 0.5, metal: 0.1 }, eight(0.712, 0.36, 0.035)); b.add({ hex: 0x0b0d0e, rough: 0.9 }, block(0, 1.02, 0.602, 0.9, 1.1, 0.01, 0));
    b.add({ hex: 0x59636a, rough: 0.45, metal: 0.5 }, ...[1, 2, 3].map((i) => block(0, 0.47 + i * SHELF, 0.63, 0.9, 0.022, 0.06, 0.003)));
    const tube = (x: number) => drum([[0.13, 0], [0.13, 0.85], [0.16, 0.87], [0.16, 0.97], [0.115, 0.97], [0.11, 0.4]], 22).rotateZ(-0.09).translate(x, 1.75, -0.52);
    b.add({ hex: 0x454d50, rough: 0.4, metal: 0.6 }, tube(0.1), tube(0.44)); b.add({ hex: 0x2a3033, rough: 0.6, metal: 0.4 }, block(0.27, 1.86, -0.5, 0.78, 0.24, 0.32, 0.04)); b.add({ hex: 0xe0b21c, rough: 0.5 }, ...[0.1, 0.44].map((x) => drum([[0.134, 0], [0.137, 0.01], [0.137, 0.06], [0.134, 0.07]], 22).translate(0, 0.62, 0).rotateZ(-0.09).translate(x, 1.75, -0.52)));
    add(b.build());
    const f = new Batch(); f.add({ hex: 0xb9c0c2, rough: 0.35, metal: 0.7 }, drum([[0.2, 0], [0.24, 0.12], [0.52, 0.42], [0.5, 0.42], [0.22, 0.13], [0.18, 0]], 32)); f.add({ hex: 0xe0b21c, tile: 'hazard', rough: 0.5, scale: 0.25 }, drum([[0.52, 0.4], [0.56, 0.4], [0.56, 0.5], [0.52, 0.5], [0.52, 0.4]], 32)); f.add({ hex: 0x0a0c0d, rough: 1 }, drum([[0, 0.14], [0.225, 0.14]], 24));
    const funnel = add(f.build()); funnel.position.set(0, 1.78, 0.24);
    const s = new Batch(); s.add({ hex: 0x4f9a3a, tile: 'ribs', rough: 0.5, metal: 0.2, scale: 0.35 }, block(0, 0, 0, 0.94, 1.12, 0.03, 0.004)); s.add({ hex: 0xe0b21c, rough: 0.5 }, block(0, 0.1, 0.02, 0.5, 0.05, 0.02, 0.003), block(0, -0.54, 0.015, 0.94, 0.05, 0.03, 0.004));
    const shutter = add(s.build());
    // Shelves nobody needs this time are behind a plate, so the pod looks full when it is.
    const lids = Array.from({ length: SHELVES }, (_, n) => {
      const h = n * SHELF, l = new Batch(); if (n) { l.add({ hex: 0x4f9a3a, rough: 0.5, metal: 0.15 }, block(0, 1.575 - h / 2, 0.715, 0.93, h, 0.02, 0.004)); l.add({ hex: 0xe0b21c, tile: 'hazard', rough: 0.5, scale: 0.25 }, block(0, 1.6 - h, 0.72, 0.93, 0.05, 0.025, 0.004)); l.add({ hex: 0x2f6424, rough: 0.6, metal: 0.2 }, block(0, 1.6 - h / 2, 0.722, 0.62, h - 0.15, 0.012, 0.004)); }
      const m = n ? add(l.build()) : new T.Mesh(); m.visible = false; return m;
    });
    // What is in it so far: their tails, in rows of four.
    const tails = (hex: number, ring: number) => { const round = new Batch(); round.add({ hex, rough: 0.4, metal: 0.2 }, bare(new T.CylinderGeometry(0.096, 0.096, 0.1, 20).rotateX(Math.PI / 2))); round.add({ hex: ring, glow: 0.5 }, bare(new T.TorusGeometry(0.088, 0.012, 6, 22)).translate(0, 0, 0.05)); round.add({ hex: 0xd8dcd6, rough: 0.3, metal: 0.8 }, bare(new T.CylinderGeometry(0.03, 0.03, 0.05, 10).rotateX(Math.PI / 2)).translate(0, 0, 0.05), block(0, 0, 0.05, 0.15, 0.012, 0.03, 0), block(0, 0, 0.05, 0.012, 0.15, 0.03, 0)); return round.build(); };
    this.tails = { mortar: tails(0x9a9a55, 0xf0c020), emsmortar: tails(0xaeb9c4, 0x3fb8ff), gasmortar: tails(0x4c5e36, 0xa6f02a) };
    const rack = new T.InstancedMesh(this.tails.mortar, this.coat, SLOTS); rack.count = 0; rack.frustumCulled = false; pod.add(rack);
    const lamp = new T.MeshBasicNodeMaterial(); lamp.colorNode = mix(vec3(1.6, 0.6, 0.08), vec3(0.3, 2.6, 0.4), this.ready); const l = new T.Mesh(mergeLamps(), lamp); pod.add(l);
    pod.position.set(POD.x, 0, POD_Z); this.scene.add(pod);
    return { shutter, funnel, rack, lids };
  }

  private buildRoom(): void {
    const { scene } = this, b = new Batch(), W = SIDE, deep = 7;
    const floor = new T.Shape([[-W, -deep], [W, -deep], [W, -WALL], [-W, -WALL]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(POD.x, -POD_Z, HOLE, 0, Math.PI * 2, true); floor.holes.push(hole);
    b.add({ hex: 0x5b6468, tile: 'floor', rough: 0.5, metal: 0.35, scale: 1.3 }, bare(new T.ShapeGeometry(floor, 40).rotateX(-Math.PI / 2)));
    const flat = (x: number, z: number, w: number, d: number) => bare(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2)).translate(x, 0.008, z);
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.7, scale: 0.4 }, bare(new T.RingGeometry(HOLE + 0.09, HOLE + 0.24, 48).rotateX(-Math.PI / 2)).translate(POD.x, 0.009, POD_Z), flat(-0.9, AT + 1.05, 4.9, 0.12), flat(-1.05, AT - 0.95, 4.6, 0.12));
    // Walls, with the open lift on the left.
    b.add({ hex: 0x47535a, tile: 'wall', rough: 0.7, metal: 0.25, scale: 1.25 }, block(1.05, 4.6, WALL - 0.1, 4.8, 9.4, 0.2, 0.02), block(-3.3, 4.6, WALL - 0.1, 0.5, 9.4, 0.2, 0.02), block(-2.2, 8.6, WALL - 0.1, 1.9, 1.4, 0.2, 0.02));
    for (const s of [-1, 1]) { b.add({ hex: 0x3c474d, tile: 'wall', rough: 0.7, metal: 0.25, scale: 1.25 }, block(s * (W + 0.1), 4.6, 0, 0.2, 9.4, 10, 0.02)); b.add({ hex: 0x252d31, rough: 0.5, metal: 0.5 }, block(s * (W - 0.1), 4.6, WALL + 0.18, 0.34, 9.4, 0.36, 0.04), block(s * (W - 0.02), 4.6, 1.4, 0.2, 9.4, 0.3, 0.03)); b.add({ hex: 0xffe3b4, glow: 3 }, block(s * (W - 0.03), 3.1, -0.4, 0.05, 2.4, 0.09, 0.01)); }
    b.add({ hex: 0x5e6a70, rough: 0.4, metal: 0.7 }, rod([2.95, 0, WALL + 0.12], [2.95, 9, WALL + 0.12], 0.07), rod([2.72, 3.2, WALL + 0.1], [2.72, 9, WALL + 0.1], 0.04), rod([2.72, 3.2, WALL + 0.1], [2.95, 2.9, WALL + 0.12], 0.04), rod([-0.75, 0, WALL + 0.08], [-0.75, 6, WALL + 0.08], 0.03)); b.add({ hex: 0x8a2a1a, rough: 0.4, metal: 0.4 }, bare(new T.TorusGeometry(0.14, 0.02, 8, 24)).translate(2.95, 1.9, WALL + 0.24));
    // The lift: rails into the dark, a crooked cage halfway, and its cable, which had enough.
    b.add({ hex: 0x0c1013, rough: 1 }, block(-2.12, 4, WALL - 1.5, 2, 9, 0.1, 0), block(-3.06, 4, WALL - 0.8, 0.1, 9, 1.5, 0), block(-1.24, 4, WALL - 0.8, 0.1, 9, 1.5, 0)); b.add({ hex: 0x69757a, rough: 0.35, metal: 0.8 }, ...[-2.86, -1.42].map((x) => block(x, 4, WALL - 0.75, 0.07, 9, 0.1, 0.01)));
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.6, scale: 0.35 }, block(-3.02, 3.1, WALL + 0.03, 0.14, 6.2, 0.12, 0.01), block(-1.26, 3.1, WALL + 0.03, 0.14, 6.2, 0.12, 0.01));
    const crooked = (g: T.BufferGeometry) => g.rotateZ(0.2).translate(-2.14, 3.35, WALL - 0.42);
    b.add({ hex: 0x8d6b14, rough: 0.5, metal: 0.4 }, ...[block(0, -0.68, 0, 1.3, 0.12, 0.7, 0.02), block(0, 0.68, 0, 1.3, 0.09, 0.7, 0.02), block(-0.62, 0, 0.3, 0.07, 1.3, 0.07, 0.01), block(0.62, 0, 0.3, 0.07, 1.3, 0.07, 0.01), block(0, -0.2, 0.32, 1.24, 0.05, 0.04, 0.008)].map(crooked));
    b.add({ hex: 0x5d5a22, rough: 0.5, metal: 0.2 }, ...[-0.36, -0.08, 0.24].map((x) => crooked(drum([[0, -0.6], [0.09, -0.58], [0.13, -0.42], [0.09, -0.2], [0, -0.1]], 16).translate(x, 0, 0.1)))); b.add({ hex: 0x1a1c1d, rough: 0.6, metal: 0.4 }, bend([[-2.3, 4.05, WALL - 0.4], [-2.2, 4.5, WALL - 0.3], [-1.95, 4.75, WALL - 0.2], [-1.8, 4.45, WALL - 0.05], [-1.86, 4.2, WALL + 0.02]], 0.022, 7, 30), rod([-2.14, 5.35, WALL - 0.42], [-2.14, 9, WALL - 0.42], 0.022, 7), ...[0, 1, 2, 3].map((i) => rod([-2.14, 5.36, WALL - 0.42], [-2.14 + 0.09 * Math.cos(i * 1.7), 5.18 + 0.04 * (i % 2), WALL - 0.42 + 0.09 * Math.sin(i * 1.7)], 0.007, 5)));
    // Upstairs: a gallery with a rail, and more shells than anybody has asked for.
    b.add({ hex: 0x39444a, tile: 'grate', rough: 0.6, metal: 0.5, scale: 0.7 }, block(0, UP - 0.06, (WALL + EDGE) / 2, 2 * W, 0.12, EDGE - WALL, 0.01)); b.add({ hex: 0x20272b, rough: 0.5, metal: 0.5 }, block(0, UP - 0.17, EDGE - 0.02, 2 * W, 0.42, 0.12, 0.02));
    b.add({ hex: 0xe0b21c, rough: 0.5, metal: 0.15 }, ...[0.5, 0.95].map((y) => rod([-W, UP + y, EDGE], [W, UP + y, EDGE], y > 0.6 ? 0.036 : 0.022)), ...Array.from({ length: 8 }, (_, i) => rod([-3.3 + i * 0.943, UP, EDGE], [-3.3 + i * 0.943, UP + 0.95, EDGE], 0.024, 8)));
    for (const [x, y, w] of [[-2.55, 0, 0.8], [-2.65, 0.52, 0.7], [-0.55, 0, 0.7], [1.85, 0, 0.85], [1.75, 0.52, 0.75], [2.75, 0, 0.7]]) { b.add({ hex: 0x5c6238, rough: 0.8, metal: 0.05, tile: 'cloth' }, block(x, UP + 0.26 + y, -1.85, w, 0.48, 0.5, 0.02)); b.add({ hex: 0xe0b21c, rough: 0.7 }, block(x, UP + 0.26 + y, -1.595, w * 0.8, 0.05, 0.01, 0), block(x, UP + 0.4 + y, -1.595, w * 0.3, 0.05, 0.01, 0)); }
    b.add({ hex: 0x1b2124, rough: 0.7, metal: 0.3 }, block(0, 8.75, -0.9, 2 * W, 0.3, 0.4, 0.03)); b.add({ hex: 0xffe3b4, glow: 6 }, block(-1.6, 8.57, -0.9, 1.5, 0.05, 0.14, 0.01), block(1.6, 8.57, -0.9, 1.5, 0.05, 0.14, 0.01));
    // What everybody needs to know.
    b.add({ hex: 0xe0b21c, rough: 0.6, metal: 0.1 }, block(0.75, 4.35, WALL + 0.05, 2.7, 1.5, 0.07, 0.03)); b.add({ hex: 0x17150f, rough: 0.8 }, block(0.75, 5.0, WALL + 0.09, 2.5, 0.03, 0.02, 0.003), block(0.75, 3.7, WALL + 0.09, 2.5, 0.03, 0.02, 0.003));
    b.add({ hex: 0xf0ead6, rough: 0.95, metal: 0 }, block(0, 0, 0, 1.75, 0.52, 0.012, 0).rotateZ(0.06).translate(0.8, 4.02, WALL + 0.11));
    const all = new T.Mesh(b.build(), this.coat); all.receiveShadow = all.castShadow = true; scene.add(all);
  }

  private letter(): void {
    this.lettered = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z: number, turn = 0) => { const m = stencil(text, w, h, ink); m.position.set(x, y, z); m.rotation.z = turn; this.scene.add(m); };
    say('SHELL LIFT', 2.2, 0.55, '#17150f', 0.75, 4.68, WALL + 0.1); say('BROKEN. USE GRAVITY.', 1.62, 0.4, '#a3180c', 0.8, 4.02, WALL + 0.125, 0.06);
    say('DO NOT DROP SHELLS', 3, 0.33, '#e0b21c', 0, UP - 0.17, EDGE + 0.05);
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, far = EYE.z - AT, low = -Math.atan((EYE.y - LOW.y) / (EYE.z - LOW.z)), high = Math.atan((HIGH.y - EYE.y) / (EYE.z - HIGH.z));
    this.tilts = ([[this.camera, w / h, 1 - (2 * top) / h, (2 * bottom) / h - 1], [this.monitorCamera, 0.82 / 0.56, 1, -1]] as const).map(([c, a, up, down]) => {
      // Wide enough for the run, tall enough for the shaft, and what is left over goes above and below.
      const places = (half: number) => { let lo = low, hi = high; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (Math.tan(high - m) / Math.tan(half) - up > -(Math.tan(low - m) / Math.tan(half) - down)) lo = m; else hi = m; } return (lo + hi) / 2; };
      let half = Math.atan(HALF / (far * 1.04) / a);
      for (let i = 0; i < 60 && Math.tan(high - places(half)) / Math.tan(half) > up + 0.004; i++) half *= 1.012;
      c.aspect = a; c.fov = (half * 360) / Math.PI; c.updateProjectionMatrix();
      return { c, tilt: places(half) };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void { for (const { c, tilt } of this.tilts) { c.position.set(MID + dx, EYE.y + dy, EYE.z); c.rotation.set(tilt, 0, 0); c.updateMatrixWorld(); } }
  /** Where a place is on the page. Things fall at z = 0.35. */
  toPage(x: number, y: number, z = AT): Point { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** How far to the right in the shaft a finger is, as if it were on the sheet. */
  toShaft(px: number): number { const a = this.toPage(-1, SHEET_UP).x, b = this.toPage(1, SHEET_UP).x; return -1 + (2 * (px - a)) / (b - a); }

  /** Something that has to happen once. */
  private once(key: string): boolean { if (this.done.has(key)) return false; this.done.add(key); return true; }

  update(run: CatchRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time;
    if (run !== this.run) {
      this.run = run; this.rack.geometry = this.tails[run.what]; this.lids.forEach((l, i) => { l.visible = i > 0 && i === SHELVES - run.shelves; }); this.last = t; this.done.clear(); this.jolt = this.popped = 0; this.puffs.clear(); this.bits.clear(); this.sparks.clear(); this.flash.intensity = 0; this.black = false;
      for (const o of [...this.shells.mortar, ...this.shells.emsmortar, ...this.shells.gasmortar, ...this.odds]) o.visible = false;
      for (const b of this.bolts) b.stop(); for (const c of this.catchers) c.person.soot(false); this.boss.person.soot(false);
    }
    const step = Math.min(0.1, Math.max(0, t - this.last)); this.last = t;
    const sunk = this.shaft.update(run.leaving, this.camera);
    this.posePod(run, t, sunk);
    this.catchers.forEach((c, i) => this.poseCatcher(run, c, i, t, step, still));
    this.poseSheet(run, t, still);
    this.throwers.forEach((c, i) => this.poseThrower(run, c, i, t, still));
    this.poseChief(run, t, still);
    this.poseThings(run, t, still);
    this.poseMarks(run, t);
    this.poseFumes(run, t, step, still);
    this.flash.intensity *= Math.exp(-step * 9); this.jolt *= Math.exp(-step * 8);
    for (const b of this.bolts) b.update(t);
    this.puffs.update(step); this.bits.update(step, 9, 0.03); this.sparks.update(step, 7, 0.02);
    const shake = still ? 0 : this.jolt * 0.05 + this.shaft.shakes * 0.05;
    this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private posePod(run: CatchRun, t: number, sunk: number): void {
    const { pod, rack } = this, m = new T.Matrix4(), shut = smooth(0.35, 0.95, run.called), last = run.things.filter((q) => q.end === 'pod').at(-1), since = last ? t - last.endAt : 9;
    pod.position.y = -sunk - 0.05 * Math.exp(-since * 9) * Math.abs(Math.sin(since * 26)); pod.visible = sunk < 9; this.ready.value = +(run.shells >= run.total);
    this.shutter.position.set(0, 1.02 + 1.12 * (1 - shut) * 0.5, 0.75); this.shutter.scale.y = Math.max(0.02, shut); this.shutter.visible = shut > 0.02;
    const folds = smooth(0.7, 1.2, run.called); this.funnel.scale.set(1 - 0.45 * folds, 1 - 0.8 * folds, 1 - 0.45 * folds);
    rack.count = Math.min(SLOTS, run.shells);
    for (let i = 0; i < rack.count; i++) { const fresh = i === rack.count - 1 && last?.kind === 'shell' ? Math.max(0, 1 - since / 0.25) : 0; rack.setMatrixAt(i, m.makeTranslation(-0.33 + (i % ABREAST) * 0.22, 0.585 + Math.floor(i / ABREAST) * SHELF + 0.3 * fresh * fresh, 0.64)); }
    rack.instanceMatrix.needsUpdate = true;
    if (last && since < 0.2 && this.once(`in${last.id}`)) for (let i = 0; i < 9; i++) this.sparks.add({ x: POD.x + (chance(i) - 0.5) * 0.7, y: POD.up, z: POD_Z + 0.2, vx: (chance(i + 3) - 0.5) * 2, vy: 1.2 + 2 * chance(i + 5), vz: chance(i + 8), life: 0.5 + 0.3 * chance(i), size: 1 });
  }

  /** `i` 0 is on the left. They look at each other, and up. */
  private poseCatcher(run: CatchRun, one: One, i: number, t: number, step: number, still: boolean): void {
    const { body, person: p, face } = one, s = i ? 1 : -1, { hurt } = run, since = hurt ? t - hurt.at : 9, on = run.stunned, turn = s * (Math.PI / 2 + 0.38), over = run.called;
    const next = run.flying.filter((q) => q.leg.goal === 'sheet' && !q.missed && t > q.leg.at).sort((a, b) => a.leg.lands - b.leg.lands)[0], high = next ? Math.min(0.62, 0.12 + 0.1 * run.where(next).y) : 0.3;
    p.soot(this.black); body.rotation.set(0, turn, 0); p.body.position.set(0, 0, 0); body.position.set(run.x + s * ENDS, 0, AT);
    if (hurt?.by === 'bang' && since < 1.9) { // on their backs, and then up again
      const fly = Math.min(1, since / 0.3), up = smooth(1.15, 1.7, since), out = 0.45 * fly * (1 - up);
      body.position.x += s * out * 0.4; body.position.y = 0.17 * (1 - up) * fly + 0.5 * Math.sin(Math.PI * fly) * (1 - up); body.rotation.set((Math.PI / 2) * fly * (1 - up), turn, 0); p.body.position.y = -0.9 * (1 - up) * fly; p.sprawl(t); face.set(0.7, 1, since < 0.9 ? 1 : 0); return;
    }
    if (hurt?.by === 'zap' && on) { p.jolted(i, t, still); body.position.y = 0.03; face.set(1, 1, 0); return; }
    if (over > 0.5) { body.rotation.y = s * Math.PI * (0.5 + 0.5 * smooth(0.5, 0.9, over)) - (over > 0.9 ? s * 0.25 : 0); if (run.shells >= run.total * 0.6) p.cheer(t + i * 0.3, 2.2); else p.watch(t, 0, 0); face.set(0.6, 0.6); return; }
    const pace = Math.min(1, Math.abs(run.vx) / 4.5); one.phase += run.vx * step * 3.1 * -s; // one of them always runs backward
    const dipped = t - run.dip.at, dip = Math.max(0.7 * run.dip.hard * Math.exp(-dipped * 7) * Math.min(1, dipped * 25), hurt?.by === 'clonk' && on ? 1 : 0);
    p.hold(one.phase, pace, dip, hurt?.by === 'clonk' && on ? -0.35 : high); if (!pace) p.head.rotation.y = 0.05 * Math.sin(t * 1.7 + i);
    face.set(hurt?.by === 'clonk' && on ? 0.15 : 0.25 + 0.5 * +(!!next && next.leg.lands - t < 0.5), hurt ? 1 : 0.5, hurt?.by === 'clonk' && on ? 1 : 0); face.look(0, 0);
    if (hurt?.by === 'gas' && on) { const c = still ? 0.6 : Math.abs(Math.sin(since * 11 + i)); p.cough(c, smooth(0, 0.08, since) * (1 - smooth(hurt.until - 0.18, hurt.until, t))); face.set(0.35 + 0.6 * c, 1, 1); return; }
    const k = this.fog(run, t); if (k > 0) {
      const w = still ? 0.6 : Math.sin(t * 4.2 + i * 1.9), v = still ? 0.4 : Math.cos(t * 3.1 + i * 2.3); p.reel(k, w, v); body.position.z += 0.07 * k * v; body.rotation.z = 0.05 * k * w;
      face.set(0.45 + 0.25 * v, 0.6, 0.25 * k); face.look(0.4 * k * w, 0.3 * k * v);
    }
  }

  private poseSheet(run: CatchRun, t: number, still: boolean): void {
    const g = this.sheet.geometry, p = g.attributes.position, [a, b, c, d] = this.hands, { dip } = run, since = t - dip.at, floor = !run.holding || run.called > 0.5;
    const away = run.called > 0.5 ? smooth(0.5, 0.9, run.called) : run.hurt ? smooth(0, 0.35, t - run.hurt.at) : 0;
    // Left hands and right hands swap sides, because they look at each other.
    this.catchers[0].person.hand(0, a); this.catchers[0].person.hand(1, b); this.catchers[1].person.hand(1, c); this.catchers[1].person.hand(0, d);
    if (floor || (run.hurt?.by === 'bang' && t - run.hurt.at < 1.8)) { const y = (floor ? 1 - away : smooth(1.35, 1.8, t - run.hurt!.at)) * SHEET_UP + 0.03; [[-0.6, -0.42], [-0.6, 0.42], [0.6, -0.42], [0.6, 0.42]].forEach(([x, z], i) => this.hands[i].set(run.x + x, y, AT + z)); }
    const flat = Math.min(a.y, d.y) < 0.4, deep = flat ? 0 : 0.42 * dip.hard * Math.exp(-since * 5) * Math.cos(since * (still ? 6 : 17)) * +(since < 1.6 && since >= 0), at = dip.off / 1.2 + 0.5;
    const back = a.z < b.z ? [a, b] : [b, a], fore = c.z < d.z ? [c, d] : [d, c];
    for (let j = 0; j <= DEEP; j++) for (let i = 0; i <= ACROSS; i++) {
      const u = i / ACROSS, v = j / DEEP, n = j * (ACROSS + 1) + i, mix4 = (k: 'x' | 'y' | 'z') => (back[0][k] * (1 - v) + back[1][k] * v) * (1 - u) + (fore[0][k] * (1 - v) + fore[1][k] * v) * u;
      const edge = Math.min(1, 4 * u * (1 - u)) * (0.45 + 0.55 * 4 * v * (1 - v)), near = Math.exp(-((u - at) ** 2 * 9 + (v - 0.5) ** 2 * 5)), folds = flat ? 0.05 * Math.sin(u * 17 + v * 5) * Math.sin(v * 11) : 0.012 * Math.sin(u * 9 + v * 13 + (still ? 0 : run.x * 6));
      p.setXYZ(n, mix4('x'), mix4('y') - (flat ? 0 : 0.09 * edge) - deep * near * edge + folds * (flat ? 1 : edge), mix4('z'));
    }
    p.needsUpdate = true; g.computeVertexNormals(); // the other way up is lit too
  }

  private poseThrower(run: CatchRun, one: One, i: number, t: number, still: boolean): void {
    const { body, person: p, face } = one, mine = run.things.filter((q) => q.by === i).at(-1), s = still ? i : t + i * 1.7, { hurt } = run, shock = hurt && t - hurt.at < 0.9 ? t - hurt.at : -1;
    body.position.set(THROWERS[i], UP, EDGE - 0.34); body.rotation.set(0, Math.PI + (i ? 0.15 : -0.15), 0);
    if (shock > 0.08) { p.attend(s, 1, 0.5); face.set(0.9, 1, 0); return; }
    if (mine && t < mine.leg.at + 0.45) { const back = smooth(mine.seenAt, mine.leg.at - 0.12, t), through = smooth(mine.leg.at - 0.12, mine.leg.at + 0.08, t) * (1 - smooth(mine.leg.at + 0.2, mine.leg.at + 0.45, t)); p.hurl(back * (1 - smooth(mine.leg.at + 0.1, mine.leg.at + 0.45, t)), through, 0.12, t); face.set(0.3 + 0.6 * through, -0.6); return; }
    if (run.called > 0.6) { if (run.shells >= run.total) p.cheer(s, 2.3); else p.attend(s, 0, 0); face.set(0.7, 0.4); return; }
    p.attend(s, 0, 0); p.head.rotation.x = -0.35; face.set(0.12, 0.2);
  }

  /** Over the edge a little, and then a little more. */
  private poseChief(run: CatchRun, t: number, still: boolean): void {
    const { body, person: p, face } = this.boss, q = run.chief, over = t - run.leansAt, home = () => { body.position.set(CHIEF, UP, EDGE - 0.32); body.rotation.set(0, Math.PI, 0); p.body.position.set(0, 0, 0); };
    if (!q) {
      home(); const lean = smooth(0, 1.1, over), tips = smooth(1.1, 1.75, over), { hurt } = run, shock = !!hurt && t - hurt.at < 0.8;
      if (over <= 0) { p.attend(still ? 1 : t * 0.8, shock ? 1 : 0, shock ? 0.4 : 0); p.head.rotation.x = -0.3; face.set(shock ? 0.9 : 0.1, shock ? 1 : -0.3); return; }
      body.position.y += 0.62 * tips; body.position.z += 0.24 * lean + 0.3 * tips; body.rotation.x = -0.32 * lean - 1.05 * tips; if (tips > 0.05) p.flail(t); else p.attend(t, 0, 0.25 * lean); p.head.rotation.x = -0.3 + 0.7 * tips; face.set(0.15 + 0.85 * tips, tips > 0.05 ? 1 : 0.3); return;
    }
    if (q.end === 'top') { home(); const k = t - q.endAt; if (run.called > 0.8) p.hail(); else p.leap(Math.min(1, 0.55 + k)); face.set(0.6, 0.6); return; }
    const at = run.where(q), k = t - q.leg.at; p.body.position.set(0, -0.95, 0);
    if (q.end === 'floor') { const since = t - q.endAt; body.position.set(at.x, 0.17 + 0.35 * Math.abs(Math.sin(since * 9)) * Math.exp(-since * 6), AT); body.rotation.set(-Math.PI / 2, Math.PI / 2 + 0.5, 0); p.body.position.y = -0.9; p.sprawl(t); face.set(since < 0.8 ? 0.9 : 0.3, 1, since < 0.8 ? 1 : 0); return; }
    if (q.bounces) { body.position.set(at.x, at.y + 0.1, AT - 1.3 * smooth(0.75, 1, k / (q.leg.lands - q.leg.at))); body.rotation.set((-Math.PI / 2) * Math.exp(-k * 5), Math.PI, still ? 0 : 0); p.leap(0.3); face.set(1, 0.8); return; }
    body.position.set(at.x, at.y, EDGE + 0.2 + (AT - EDGE - 0.2) * smooth(0, 0.4, k)); body.rotation.set(-1.37 - 0.2 * k, Math.PI, 0.5 * smooth(0, 0.8, k)); p.flail(t); face.set(1, 1);
  }

  private poseThings(run: CatchRun, t: number, still: boolean): void {
    const pool = this.shells[run.what]; let n = 0; const used = new Set<T.Mesh>(), palm = new T.Vector3();
    for (const q of run.things) {
      if (q.kind === 'chief') { if (q.end === 'floor' && this.once('splat')) { this.jolt = 1; this.dust(run.where(q).x, 10); } continue; }
      if (q.end === 'pod' || (q.end === 'floor' && t - q.endAt > 14)) continue;
      const o = q.kind === 'junk' ? this.odds[q.what] : pool[n++ % pool.length], at = run.where(q), s = t - q.leg.at, spin = still ? 0.4 : q.id * 1.3 + (t - q.seenAt) * (q.id % 2 ? 4.6 : -4.6);
      used.add(o); o.visible = true; o.scale.setScalar(q.kind === 'junk' ? 1.15 : 1.12);
      if (q.end === 'floor') { // a few small hops, and it lies there
        const k = t - q.endAt, away = (1 - Math.exp(-k * 2.6)) * (0.35 + 0.5 * chance(q.id)), z = AT + (q.id % 2 ? 1 : -1) * away;
        if (this.once(`fell${q.id}`)) this.fell(run, q);
        if (run.what === 'mortar' && this.popped > q.endAt - 0.001 && q.kind === 'shell') { o.visible = false; continue; } // it went off, or it was close to one that did
        o.position.set(at.x + 0.2 * away, (q.kind === 'junk' ? 0.27 : 0.15) + 0.45 * Math.abs(Math.sin(k * 8)) * Math.exp(-k * 4.5), z); if (q.kind === 'junk') o.rotation.set(0, q.id, Math.sin(k * 8) * Math.exp(-k * 3)); else o.rotation.set(0, q.id * 2.1 + away, Math.PI / 2 + 0.02); continue;
      }
      if (s < 0) { if (t < q.seenAt) { o.visible = false; continue; } const r = this.throwers[q.by].person; o.position.copy(r.hand(1, palm)); o.position.y += 0.12; o.rotation.set(0, 0, 0.3); continue; }
      const { leg } = q, all = leg.lands - leg.at, toPod = leg.goal === 'pod' ? smooth(0.1, 0.9, s / all) : 0, vy = leg.vy - run.rules.g * s;
      o.position.set(at.x, at.y, AT + (POD_Z + 0.18 - AT) * toPod);
      if (!q.bounces) { const free = smooth(0, 0.16, s); if (free < 1) o.position.lerp(this.throwers[q.by].person.hand(1, palm).add(new T.Vector3(0, 0.12, 0)), 1 - free); o.position.z += (EDGE + 0.3 - AT) * (1 - smooth(0, 0.5, s)) * free; }
      if (q.kind === 'junk') o.rotation.set(0.3, spin * 0.3, spin); else o.rotation.set(0, spin * 0.5, -Math.atan2(leg.vx * 2.6, vy)); // nose first, both ways
      const turned = t - run.dip.at; if (q.bounces && turned < 0.12 && this.once(`hit${q.id}.${q.bounces}`)) { const swish = leg.goal === 'pod' && leg.vy > 8; if (run.what === 'emsmortar') this.bolts[4].strike(new T.Vector3(at.x, SHEET_UP, AT + 0.3), new T.Vector3(at.x + 0.5, SHEET_UP + 0.5, AT + 0.3), t, 0.12, { thick: 0.4, twigs: 0 }); if (run.what === 'gasmortar') for (let i = 0; i < 4; i++) this.cloud(at.x + (chance(i) - 0.5) * 0.3, SHEET_UP + 0.15, AT + 0.1, (chance(i + 2) - 0.5) * 1.6, 0.5, 0.3 + 0.2 * chance(i), 0.7, 0.45); for (let i = 0; i < (swish ? 14 : 5); i++) this.sparks.add({ x: at.x + (chance(i) - 0.5) * 0.4, y: SHEET_UP, z: AT + 0.1, vx: (chance(i + 3) - 0.5) * 4, vy: 1.5 + 3 * chance(i + 5), vz: chance(i + 8), life: 0.45, size: swish ? 1.2 : 0.7 }); }
    }
    for (const o of [...pool, ...this.odds]) if (!used.has(o)) o.visible = false;
  }

  private dust(x: number, n: number): void { for (let i = 0; i < n; i++) this.puffs.add(x + (chance(i) - 0.5) * 0.9, 0.12, AT + chance(i + 4) * 0.4, (chance(i + 2) - 0.5) * 2.6, 0.35, 0.6 + chance(i) * 0.4, 0.8, [0.5, 0.48, 0.43, 0.4]); }
  private fell(run: CatchRun, q: Thing): void {
    const { x } = run.where(q), t = run.time, here = run.hurt && Math.abs(run.hurt.at - q.endAt) < 0.03 && q.kind === 'shell' ? run.hurt.by : null;
    this.dust(x, 5); this.jolt = Math.max(this.jolt, 0.5);
    if (here === 'bang') {
      this.popped = t; this.black = true; this.jolt = 2.4; this.flash.color.setHex(0xff9a3a); this.flash.position.set(x, 1.5, AT - 0.7); this.flash.intensity = 210;
      for (let i = 0; i < 26; i++) this.puffs.add(x + (chance(i) - 0.5) * 1.1, 0.3 + chance(i + 7) * 1.2, AT + 0.5 * chance(i + 1), (chance(i + 2) - 0.5) * 5, 1 + 2.4 * chance(i + 5), 1.1 + chance(i) * 1.1, 1.1 + 0.8 * chance(i + 3), i < 9 ? [1.5, 0.62, 0.14, 0.85] : [0.16, 0.155, 0.15, 0.72]);
      for (let i = 0; i < 18; i++) this.bits.add({ x, y: 0.4, z: AT, vx: (chance(i) - 0.5) * 8, vy: 3 + 4 * chance(i + 3), vz: 3 * chance(i + 5), life: 2.2, size: 0.6 + chance(i + 9), spin: 9 });
      for (let i = 0; i < 26; i++) this.sparks.add({ x, y: 0.5, z: AT + 0.3, vx: (chance(i + 1) - 0.5) * 9, vy: 2 + 5 * chance(i + 4), vz: 2 * chance(i + 6), life: 0.7 + 0.5 * chance(i), size: 1.5 });
    } else if (here === 'gas') {
      this.flash.color.setHex(0xa6ff3a); this.flash.position.set(x, 1.2, AT - 0.5); this.flash.intensity = 34;
      for (let i = 0; i < 34; i++) this.cloud(x + (chance(i) - 0.5) * 0.7, 0.25 + 1.3 * chance(i + 7), AT - 0.3 + 0.9 * chance(i + 1), (chance(i + 2) - 0.5) * 7, 0.7 + 1.8 * chance(i + 5), 0.8 + 0.9 * chance(i), 1.5 + 1.3 * chance(i + 3), 0.62);
    } else if (here === 'zap') {
      this.jolt = 1.4; this.flash.color.setHex(0x66b8ff); this.flash.position.set(x, 1.5, AT - 0.7); this.flash.intensity = 170;
      for (let i = 0; i < 20; i++) this.sparks.add({ x, y: 0.3, z: AT + 0.3, vx: (chance(i + 1) - 0.5) * 7, vy: 1.5 + 4 * chance(i + 4), vz: 2 * chance(i + 6), life: 0.6, size: 1.1 });
    }
  }

  /** How dizzy they are, 0 to 1. */
  private fog(run: CatchRun, t: number): number { const { fumes: f } = run; return f ? smooth(f.at, f.at + 0.25, t) * (1 - smooth(f.until - 0.15, f.until + 0.25, t)) : 0; }
  /** The gas hangs around them for as long as it lasts, and stars go round their heads. */
  private poseFumes(run: CatchRun, t: number, step: number, still: boolean): void {
    const k = this.fog(run, t), at = new T.Vector3();
    this.stars.forEach((s, i) => { s.visible = k > 0.02; if (!s.visible) return; this.catchers[i].person.head.getWorldPosition(at); s.position.set(at.x, at.y + 0.36, at.z); s.rotation.set(0.22, still ? 0.5 : t * 4.4 * (i ? -1 : 1), 0.12 * (i ? 1 : -1)); s.scale.setScalar(1.3 * k); });
    const { fumes: f } = run; if (!f || t > f.until - 0.7) return;
    for (this.leaked += step * 15; this.leaked >= 1; this.leaked--) { const n = Math.floor(t * 60) + this.leaked * 7, side = chance(n) - 0.5; this.cloud(run.x + side * 2.9, 0.25 + 1.1 * chance(n + 3), AT + (chance(n + 5) - 0.6) * 0.9, side * 0.6, 0.2 + 0.4 * chance(n + 9), 0.75 + 0.5 * chance(n + 11), 1.5, 0.3); }
  }
  private cloud(x: number, y: number, z: number, vx: number, vy: number, size: number, life: number, thick: number): void { this.puffs.add(x, y, z, vx, vy, size, life, [0.42, 0.68, 0.07, thick]); }

  private poseMarks(run: CatchRun, t: number): void {
    // Current through both of them, for as long as it lasts.
    if (run.hurt?.by === 'zap' && run.stunned) {
      const from = run.things.filter((q) => q.end === 'floor').at(-1), x = from ? run.where(from).x : run.x; this.flash.intensity = Math.max(this.flash.intensity, 30 + 22 * Math.sin(t * 47));
      this.catchers.forEach(({ body: { position: p } }, i) => { const a = new T.Vector3(x, 0.15, AT + 0.35), foot = new T.Vector3(p.x, 0.35, AT + 0.3), low = new T.Vector3(p.x - 0.22, 0.4, AT + 0.38), high = new T.Vector3(p.x + 0.2, 1.75, AT + 0.38); this.bolts[i].hold(a, foot, t, { thick: 0.8 }); this.bolts[i + 2].hold(low, high, t, { thick: 0.7, wild: 1.8 }); });
    }
    let n = 0;
    for (const q of run.flying) {
      if (q.missed || q.leg.goal !== 'sheet' || n >= this.marks.length || (run.level === 'veteran' && !q.bounces && t < q.leg.at)) continue;
      const { mesh, near, bad } = this.marks[n++], from = q.bounces ? q.leg.at : q.kind === 'chief' ? q.leg.at : q.seenAt;
      mesh.visible = true; mesh.position.x = q.leg.to; near.value = Math.max(0, Math.min(1, (t - from) / (q.leg.lands - from))); bad.value = +(q.kind === 'junk');
    }
    for (; n < this.marks.length; n++) this.marks[n].mesh.visible = false;
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    sootReady(this.scene, ...this.catchers.map((c) => c.person));
    const all = [this.shells.mortar[0], this.shells.emsmortar[0], this.shells.gasmortar[0], ...this.stars, ...this.odds, ...this.marks.map((m) => m.mesh)]; for (const o of all) o.visible = true;
    this.shutter.visible = true; this.rack.count = 1; this.shaft.show(); this.puffs.add(0, 1, 0, 0, 0, 1, 1, [0.5, 0.5, 0.5, 0.5]); this.puffs.update(0.01);
    for (const b of this.bolts) b.strike(new T.Vector3(-1, 1, 1), new T.Vector3(1, 1, 1), 0, 1); this.run = null;
    queueMicrotask(() => { for (const o of all) o.visible = false; for (const b of this.bolts) b.stop(); });
  }
}

const mergeLamps = (): T.BufferGeometry => { const g = new T.BufferGeometry(), a = block(-0.3, 1.7, 0.6, 0.12, 0.05, 0.05, 0.01), b = block(0.3, 1.7, 0.6, 0.12, 0.05, 0.05, 0.01), join = (k: 'position' | 'normal') => new T.BufferAttribute(new Float32Array([...a.attributes[k].array, ...b.attributes[k].array]), 3); g.setAttribute('position', join('position')); g.setAttribute('normal', join('normal')); return g; };
