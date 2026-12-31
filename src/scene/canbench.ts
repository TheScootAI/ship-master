import * as T from 'three/webgpu';
import { CANS, GUNS, LID, NEXT, OPENS, type StowGun, type StowRun } from '../game/stow';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { board } from './depot';
import { rod } from './emplacement';
import { bare, bend, chance } from './fillings';
import { block, stencil } from './gear';
import { carried } from './guns';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

// The bench where belts for the machine guns are folded into cans, seen from the front. y is up, x to the right, and the can under the belt stands in the
// middle. The belt comes down from a reel upstairs. A round lies with its base to whoever looks, so a layer in the can is a row of brass discs.

/** The can as it is modelled: half its inside, where its floor and its rim are, and how deep it is. */
const MODEL = { half: 1.3, floor: 0.5, rim: 1.98, deep: 1.42 };
/** How big it stands on the bench, with all that goes into it: a can for somebody of the crew, not a trunk. */
const SCALE = 0.66;
const CAN = { half: MODEL.half * SCALE, floor: MODEL.floor * SCALE, rim: MODEL.rim * SCALE, deep: MODEL.deep * SCALE };
/** How high a layer is, how thick and how long a round is against the one that is modelled. */
const SIZES: Record<StowGun, { high: number; thick: number; long: number }> = { machinegun: { high: 0.186, thick: 1, long: 1 }, stalwart: { high: 0.158, thick: 0.77, long: 0.84 }, heavygun: { high: 0.262, thick: 1.4, long: 1.14 } };
const sized = (gun: StowGun): { high: number; thick: number; long: number } => { const { high, thick, long } = SIZES[gun]; return { high: high * SCALE, thick: thick * SCALE, long: long * SCALE }; };
const REEL = { x: 0.5, y: 5.12, z: -0.12 };
const BENDS = 0.3 * SCALE; // how wide the belt turns up to the hand
const CREW = { size: 4, z: -1.55, y: -2.72 };
const PITCH = 0.34; // how far down the camera looks
const AWAY = 5.4; // out of the picture
const BRASS: Coat = { hex: 0xe0a63c, rough: 0.24, metal: 0.8 }, COPPER: Coat = { hex: 0xc4622c, rough: 0.26, metal: 0.75 }, STEEL: Coat = { hex: 0xaab2b4, rough: 0.28, metal: 0.9 };
const BLACK: Coat = { hex: 0x1c2022, rough: 0.5, metal: 0.45 }, YELLOW: Coat = { hex: 0xe0b21c, rough: 0.55, metal: 0.15 }, OLIVE: Coat = { hex: 0x565c3c, rough: 0.5, metal: 0.3, worn: 0.7 };
const WHITE = new T.Color(1, 1, 1), RED = new T.Color(2.6, 0.32, 0.2), GOLD = new T.Color(3.2, 2.5, 0.25);

/** Where one link of the belt is right now: `up` is how many links over the hand. */
interface Spot { up: number; x: number; y: number; z: number }

export class CanBench {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(22, 1, 2, 90);
  readonly monitorCamera = new T.PerspectiveCamera(22, 0.82 / 0.56, 2, 90);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private coat = coating(false);
  private rounds: T.InstancedMesh; private signs: T.InstancedMesh; private tag: T.Mesh;
  private cans: { body: T.Group; lid: T.Group }[] = []; private walls: T.Mesh[];
  /** The gun with its three cans, and what lifts it. */
  private rack = new T.Group(); private hooks = new T.Group(); private guns = {} as Record<StowGun, T.Group>;
  private rollers: T.Mesh[] = [];
  private crew: { body: T.Group; person: Person; face: Face };
  private sparks: Bits;
  private alarm = new T.PointLight(0xff3a1c, 0, 9, 1.3);
  private run: StowRun | null = null; private last = 0; private jolt = 0; private rolled = 0; private knot = 0; private leans = 0; private beat = 0;
  private spots: { c: T.PerspectiveCamera; at: T.Vector3 }[] = [];
  private lettered = false; private was = '';
  /** The part of the belt that hangs, for a finger that wants to cut it. */
  private line: Spot[] = [];

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x07090b); scene.fog = new T.Fog(0x0a0d10, 30, 52);
    scene.environment = reflections(); scene.environmentIntensity = 0.8;
    scene.add(new T.HemisphereLight(0xc4d2de, 0x4a3826, 0.6));
    const key = new T.DirectionalLight(0xffe2b8, 3.3); key.position.set(-6, 13, 8); key.target.position.set(0, 1.5, 0);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.025; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 6, bottom: -5, near: 4, far: 30 });
    const cold = new T.PointLight(0x6fb4ff, 34, 13, 1.4); cold.position.set(4, 4.6, -1.6);
    const warm = new T.PointLight(0xffc07a, 34, 14, 1.4); warm.position.set(-3.4, 5.6, -2.6);
    const into = new T.PointLight(0xffdcb0, 9, 5, 1.4); into.position.set(0.2, 2.9, 1.5); // so that one can see what is in the can
    this.alarm.position.set(0, 4, 1.4);
    scene.add(key, key.target, cold, warm, into, this.alarm, this.rack);
    this.buildRoom();

    const many = (g: T.BufferGeometry, n: number, m: T.Material, shade: boolean) => { const o = new T.InstancedMesh(g, m, n); o.castShadow = shade; o.receiveShadow = shade; o.frustumCulled = false; o.count = 0; o.setColorAt(0, WHITE); scene.add(o); return o; };
    this.rounds = many(round(), 300, this.coat, true); this.signs = many(chevron(), 6, new T.MeshBasicMaterial({ color: 0xffffff }), false);
    this.tag = new T.Mesh(frame(), new T.MeshBasicMaterial({ color: GOLD })); this.tag.frustumCulled = false; scene.add(this.tag);
    for (let i = 0; i < 2; i++) this.cans.push(this.makeCan());
    this.walls = [-1, 1].map((s) => { const m = new T.Mesh(block(s * (CAN.half + 0.012), (CAN.floor + CAN.rim) / 2 + 0.03, CAN.deep / 2 + 0.035, 0.1, CAN.rim - CAN.floor - 0.14, 0.03, 0.01), new T.MeshBasicMaterial({ color: 0x000000 })); scene.add(m); return m; });
    this.makeRack();

    const person = new Person(1, true), face = new Face(0x5a3a20, true, 1), body = new T.Group(); person.head.add(face.group); person.glove(0x2c2f2a, 0xd0a21c); body.add(person.body);
    body.scale.setScalar(CREW.size); body.position.set(0, CREW.y, CREW.z); scene.add(body); body.rotation.y = Math.PI; this.crew = { body, person, face };
    this.sparks = new Bits(new T.SphereGeometry(0.03, 6, 4), new T.MeshBasicMaterial({ color: new T.Color(4, 2.6, 0.7) }), 60, (o, b) => o.scale.multiplyScalar(Math.max(0, 1 - b.age / b.life)));
    scene.add(this.sparks.mesh);
  }

  private add(b: Batch, to: T.Object3D = this.scene): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = true; to.add(m); return m; }

  private buildRoom(): void {
    const b = new Batch();
    // The bench: a steel top with the track that the cans slide on, and its front.
    b.add({ hex: 0x4e5862, tile: 'floor', rough: 0.45, metal: 0.45, scale: 1.5 }, block(0, -0.2, 0.32, 14, 0.3, 2.56, 0.02));
    b.add({ hex: 0x14181a, rough: 0.8, metal: 0.2, tile: 'ribs', scale: 0.4 }, block(0, -0.04, 0, 14, 0.05, 1.3, 0.01)); b.add(STEEL, ...[-0.72, 0.72].map((z) => block(0, -0.01, z, 14, 0.08, 0.07, 0.015)));
    b.add(STEEL, block(0, -0.08, -0.97, 14, 0.14, 0.07, 0.015)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.4 }, block(0, -0.1, 1.62, 14, 0.18, 0.08, 0.01)); b.add({ hex: 0x2e363a, rough: 0.55, metal: 0.45, tile: 'wall', scale: 1.4 }, block(0, -1.9, 1.5, 14, 3.4, 0.2, 0.02));
    // What the belt comes out of: a yellow box under the ceiling with a slot between two rollers.
    const { x, y, z } = REEL; b.add(YELLOW, block(x - 0.98, y + 0.35, z, 0.22, 0.8, 1.7, 0.04), block(x + 0.98, y + 0.35, z, 0.22, 0.8, 1.7, 0.04), block(x, y + 0.35, z - 0.78, 1.9, 0.8, 0.16, 0.03)); b.add({ ...YELLOW, tile: 'hazard', scale: 0.35 }, block(x, y + 0.62, z + 0.84, 2.18, 0.3, 0.08, 0.02));
    b.add({ hex: 0x343b3f, rough: 0.45, metal: 0.6 }, block(x, y + 0.92, z, 2.5, 0.34, 1.9, 0.05), rod([x - 0.9, y + 1, z], [x - 0.9, y + 6, z], 0.09), rod([x + 0.9, y + 1, z], [x + 0.9, y + 6, z], 0.09));
    // Behind it: a wall with a shelf full of empty cans, pipes and a lamp.
    b.add({ hex: 0x47505a, tile: 'wall', rough: 0.7, metal: 0.25, scale: 2.4 }, block(0, 2, -4.3, 18, 14, 0.3, 0.02)); b.add({ hex: 0x252d31, rough: 0.5, metal: 0.5 }, block(-2.62, 2, -4, 0.42, 14, 0.4, 0.05), block(2.9, 2, -4, 0.42, 14, 0.4, 0.05));
    b.add({ hex: 0x8a5a34, rough: 0.35, metal: 0.8 }, rod([2.2, -4, -3.95], [2.2, 9, -3.95], 0.1), rod([2.48, -4, -4], [2.48, 9, -4], 0.06)); b.add({ hex: 0xffdfa8, glow: 4 }, block(-0.4, 6.1, -4.05, 2, 0.16, 0.1, 0.02));
    b.add(STEEL, block(1.35, 2.55, -3.75, 1.5, 0.06, 0.8, 0.01)); for (const [px, py, ry] of [[0.98, 2.84, 0.1], [1.68, 2.84, -0.16], [1.36, 3.36, 0.24]]) { b.add(OLIVE, block(0, 0, 0, 0.62, 0.5, 0.44, 0.03).rotateY(ry).translate(px, py, -3.72)); b.add(YELLOW, block(-0.17, -0.17, 0.225, 0.13, 0.05, 0.02, 0.004).rotateY(ry).translate(px, py, -3.72), block(0.17, -0.17, 0.225, 0.13, 0.05, 0.02, 0.004).rotateY(ry).translate(px, py, -3.72)); }
    this.add(b);
    for (const s of [-1, 1]) { const r = new Batch(); r.add(BLACK, bare(new T.CylinderGeometry(0.15, 0.15, 1.6, 18).rotateX(Math.PI / 2))); r.add(STEEL, ...[0, 1, 2].map((i) => block(0, 0.12, 0.81, 0.05, 0.05, 0.03, 0.004).rotateZ((i / 3) * 6.283))); const m = this.add(r); m.position.set(x + s * 0.72, y, z); this.rollers.push(m); }
  }

  /** A can with a window in its front, open at the top, and its lid beside it on a hinge. */
  private makeCan(): { body: T.Group; lid: T.Group } {
    const body = new T.Group(), lid = new T.Group(), b = new Batch(), l = new Batch(), { half: w, floor, rim, deep } = MODEL, h = rim - 0.02, z = deep / 2, side: Coat = { ...OLIVE, hex: 0x4c5236 };
    b.add({ hex: 0x14170f, rough: 0.85, metal: 0.15 }, block(0, floor - 0.06, 0, w * 2, 0.06, deep, 0.005), block(0, (h + floor) / 2, -z + 0.01, w * 2, h - floor, 0.03, 0.004));
    b.add(OLIVE, block(0, h / 2 + 0.02, -z - 0.05, w * 2 + 0.2, h - 0.04, 0.08, 0.02), ...[-1, 1].map((s) => block(s * (w + 0.07), h / 2 + 0.02, 0, 0.12, h - 0.04, deep + 0.1, 0.03)));
    b.add(OLIVE, block(0, floor / 2 - 0.01, z + 0.02, w * 2 + 0.26, floor - 0.06, 0.12, 0.025), ...[-1, 1].map((s) => block(s * (w + 0.09), h / 2 + 0.06, z + 0.02, 0.17, h - 0.1, 0.12, 0.025))); b.add(side, block(0, rim - 0.05, z + 0.02, w * 2 + 0.3, 0.1, 0.14, 0.025), ...[-1, 1].map((s) => block(s * (w + 0.08), rim - 0.05, 0, 0.18, 0.1, deep + 0.1, 0.025)), block(0, rim - 0.05, -z - 0.04, w * 2 + 0.3, 0.1, 0.12, 0.025));
    b.add(side, ...[-1, 1].flatMap((s) => [0.8, 1.25, 1.7].map((y) => block(s * (w + 0.145), y, 0, 0.05, 0.1, deep * 0.8, 0.015)))); b.add(YELLOW, ...[-1, 1].map((s) => block(s * (w - 0.12), 0.13, z + 0.085, 0.34, 0.09, 0.02, 0.005)));
    b.add(STEEL, ...[-1, 1].flatMap((s) => [0.4, 1.76].map((y) => bare(new T.CylinderGeometry(0.035, 0.035, 0.03, 8).rotateX(Math.PI / 2)).translate(s * (w + 0.1), y, z + 0.09))), block(w + 0.17, rim - 0.2, 0, 0.05, 0.26, 0.3, 0.015), rod([-w - 0.17, rim + 0.02, -0.55], [-w - 0.17, rim + 0.02, 0.55], 0.04));
    // The lid is drawn shut, and turns around its hinge on the left.
    const o = w + 0.17; l.add(side, block(o, 0.08, 0, w * 2 + 0.3, 0.1, deep + 0.22, 0.035)); l.add(OLIVE, block(o, 0.14, 0, w * 2 - 0.3, 0.06, deep - 0.3, 0.025)); l.add(BLACK, bend([[o - 0.5, 0.16, 0], [o - 0.44, 0.34, 0], [o + 0.44, 0.34, 0], [o + 0.5, 0.16, 0]], 0.05, 8, 30)); l.add(STEEL, block(2 * o + 0.05, -0.02, 0, 0.04, 0.24, 0.26, 0.012)); l.add({ hex: 0x15170f, rough: 0.9 }, block(o, 0.02, 0, w * 2 - 0.1, 0.03, deep - 0.1, 0.005));
    this.add(b, body); this.add(l, lid); lid.position.set(-w - 0.17, rim, 0); body.add(lid); body.scale.setScalar(SCALE); this.scene.add(body);
    return { body, lid };
  }

  /** What leaves in the end: the gun on two forks, and its cans in a row below. */
  private makeRack(): void {
    const b = new Batch(), hooks = new Batch(), { rack } = this;
    b.add(BLACK, block(0, 0.08, 0, 3.3, 0.14, 1.1, 0.03)); b.add(YELLOW, ...[-1.58, 1.58].flatMap((x) => [block(x, 0.75, -0.3, 0.12, 1.4, 0.12, 0.02)]), block(0, 1.02, -0.32, 3.2, 0.1, 0.1, 0.02), ...[-1, 0.85].flatMap((x) => [block(x, 1.32, -0.2, 0.1, 0.6, 0.1, 0.02), block(x, 1.6, 0, 0.12, 0.08, 0.46, 0.02)]));
    for (let i = 0; i < CANS; i++) { const x = (i - 1) * 0.98; b.add(OLIVE, block(x, 0.52, 0.12, 0.78, 0.66, 0.5, 0.04)); b.add({ ...OLIVE, hex: 0x4c5236 }, block(x, 0.87, 0.12, 0.84, 0.08, 0.56, 0.02)); b.add(YELLOW, block(x - 0.24, 0.27, 0.375, 0.16, 0.05, 0.02, 0.004), block(x + 0.24, 0.27, 0.375, 0.16, 0.05, 0.02, 0.004)); b.add(BRASS, ...[-0.12, -0.04, 0.04, 0.12].map((q) => bare(new T.CylinderGeometry(0.034, 0.034, 0.02, 12).rotateX(Math.PI / 2)).translate(x + q, 0.72, 0.375))); }
    this.add(b, rack);
    for (const s of [-1.58, 1.58]) { hooks.add(YELLOW, block(s, 1.55, -0.3, 0.2, 0.3, 0.2, 0.04)); hooks.add(STEEL, rod([s, 1.6, -0.3], [s * 0.2, 3.6, -0.3], 0.035)); } hooks.add(BLACK, block(0, 3.7, -0.3, 0.9, 0.3, 0.4, 0.06)); hooks.add(STEEL, rod([0, 3.8, -0.3], [0, 20, -0.3], 0.04)); this.add(hooks, this.hooks); rack.add(this.hooks);
    for (const kind of Object.keys(GUNS) as StowGun[]) { const g = new T.Group(), m = new T.Mesh(carried(kind), this.coat); m.castShadow = m.receiveShadow = true; m.scale.setScalar(0.98); g.add(m); g.position.set(-0.02, { machinegun: 1.92, stalwart: 1.98, heavygun: 2.26 }[kind], 0.12); rack.add(g); this.guns[kind] = g; }
  }

  private names: Record<StowGun, T.Group> | null = null;
  private letter(): void {
    this.lettered = true;
    const names = {} as Record<StowGun, T.Group>;
    for (const [gun, [left, right]] of Object.entries({ machinegun: ['MG-43', '175'], stalwart: ['M-105', '250'], heavygun: ['MG-206', '100'] }) as [StowGun, [string, string]][]) {
      names[gun] = new T.Group(); const a = stencil(left, 0.86, 0.26, '#d8dccf'), n = stencil(right, 0.56, 0.26, '#d8dccf'); a.position.x = -0.42; n.position.x = 0.5; names[gun].add(a, n); names[gun].scale.setScalar(SCALE); names[gun].position.set(0, 0.24 * SCALE, (MODEL.deep / 2 + 0.082) * SCALE); this.scene.add(names[gun]);
    }
    this.names = names;
    // Somebody has had to write this down.
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 512; c.height = 600; g.fillStyle = '#e9e2c8'; g.fillRect(0, 0, 512, 600); g.fillStyle = '#c42f1f'; g.fillRect(0, 0, 512, 118); g.textAlign = 'center'; g.textBaseline = 'middle';
    const font = (px: number) => `800 ${px}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`; g.fillStyle = '#fff'; g.font = font(92); g.fillText('REMINDER', 256, 64); g.fillStyle = '#17150f'; g.font = font(96); ['THE BELT', 'IS NOT', 'A SCARF'].forEach((s, i) => g.fillText(s, 256, 202 + i * 104)); g.font = font(44); g.fillStyle = '#5a5444'; g.fillText('Yes, Kevin, we saw you.', 256, 528);
    const paper = new T.Mesh(new T.PlaneGeometry(1.36, 1.6), new T.MeshStandardMaterial({ map: board(c), roughness: 0.8 })); paper.position.set(-1.55, 4.32, -4.12); paper.rotation.z = 0.03; paper.receiveShadow = true; this.scene.add(paper);
  }

  resize(w: number, h: number): void {
    const now = `${this.clear.top} ${this.clear.bottom}`;
    if (this.size.w === w && this.size.h === h && this.spots.length && this.was === now) return;
    this.size = { w, h }; this.was = now;
    const { top, bottom } = this.clear, back = new T.Vector3(0, Math.sin(PITCH), Math.cos(PITCH)), up = new T.Vector3(0, Math.cos(PITCH), -Math.sin(PITCH)), v = new T.Vector3();
    const high = [0, REEL.y + 0.32, 0], low = [0, -0.16, 1.3], wide = CAN.half + 0.42;
    this.spots = ([[this.camera, w / h, 1 - (2 * top) / h, (2 * bottom) / h - 1], [this.monitorCamera, 0.82 / 0.56, 1, -1]] as const).map(([c, a, hi, lo]) => {
      c.aspect = a; c.rotation.set(-PITCH, 0, 0); c.updateProjectionMatrix();
      let slide = 0; const at = new T.Vector3(), y = (q: number[]) => v.set(q[0], q[1], q[2]).project(c).y;
      for (let far = 8; far < 70; far += 0.2) {
        const tan = Math.tan((c.fov * Math.PI) / 360) * far;
        for (let i = 0; i < 4; i++) { at.copy(back).multiplyScalar(far).addScaledVector(up, slide); c.position.copy(at); c.updateMatrixWorld(); slide += ((y(high) + y(low)) / 2 - (hi + lo) / 2) * tan; }
        if (y(high) <= hi && y(low) >= lo && Math.abs(v.set(wide, 1.2, CAN.deep / 2).project(c).x) <= 1) break;
      }
      return { c, at };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void { for (const { c, at } of this.spots) { c.position.set(at.x + dx, at.y + dy, at.z); c.updateMatrixWorld(); } }
  /** Where a place is on the page. */
  toPage(x: number, y: number, z: number): Point { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** What a finger is measured with, in page pixels: a bit more than half a can, or a small swipe would run past the wall. */
  get half(): number { return (this.toPage(CAN.half, 1.2, 0).x - this.toPage(0, 1.2, 0).x) / SCALE; }
  /** Where the belt hangs on the page, so many links over the hand. */
  spot(up: number): Point | null { const i = this.line.findIndex((s) => s.up >= up); if (i < 0) return null; const s = this.line[i]; return this.toPage(s.x, s.y, s.z); }
  /** Where a finger that went from one place to another crossed the belt, in links over the hand, or -1. A tap has to be close to it. */
  crossed(from: Point, to: Point): number {
    const p = this.line.map((s) => ({ up: s.up, ...this.toPage(s.x, s.y, s.z) })), far = Math.hypot(to.x - from.x, to.y - from.y);
    if (far < 4) { let best = -1, least = 40; for (const q of p) { const d = Math.hypot(q.x - to.x, (q.y - to.y) * 1.4); if (d < least) { least = d; best = q.up; } } return best; }
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], side = (q: Point) => (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x), f = side(from), t = side(to); if (f * t > 0 || f === t) continue;
      const k = f / (f - t), x = from.x + (to.x - from.x) * k, y = from.y + (to.y - from.y) * k, along = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1);
      if (along >= -0.02 && along <= 1.02) return a.up + (b.up - a.up) * along;
    }
    return -1;
  }

  update(run: StowRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time;
    if (run !== this.run) { this.run = run; this.last = t; this.jolt = this.rolled = this.knot = this.leans = this.beat = 0; this.sparks.clear(); }
    const step = Math.min(0.1, Math.max(0, t - this.last)), was = this.last; this.last = t;
    const passed = (at: number) => was < at && t >= at;
    const { called, now, gun } = run, over = called > 0, shut = run.phase === 'shut' ? t - run.since : run.late && over ? called : 0;
    // The cans: a full one slides off to the right, and the next one comes in from the left.
    const [a, b] = this.cans, opening = Math.min(1, t / OPENS), last = run.can === CANS - 1, goes = last ? (over ? smooth(run.late ? 0.8 : 0, run.late ? 1.4 : 0.6, called) : 0) : smooth(LID + 0.12, NEXT, shut), off = goes * goes * AWAY, comes = smooth(0.62, 0.95, opening);
    a.body.position.x = off - (1 - comes) * AWAY; b.body.position.x = last || run.phase !== 'shut' ? -AWAY : (goes - 1) * AWAY; b.body.visible = !last && shut > LID;
    const long = now.cut && now.cut.off > 0, turn = smooth(LID - 0.3, LID, shut), hit = passed((run.phase === 'shut' ? run.since : run.doneAt) + LID), pops = long ? 0.13 + 0.05 * Math.max(0, 1 - (shut - LID) * 4) * Math.sin(shut * 40) : 0;
    a.lid.rotation.z = Math.PI * 1.32 * (1 - turn * turn) + (shut > LID ? pops : 0); b.lid.rotation.z = Math.PI * 1.32;
    if (hit) this.jolt = 1;
    for (const kind of Object.keys(this.guns) as StowGun[]) { this.guns[kind].visible = kind === gun; this.names![kind].visible = kind === gun; } this.names![gun].position.x = a.body.position.x;
    // The gun waits in the picture until it starts, and again at the end.
    const wait = run.late ? 0.9 : 0.15, back = smooth(wait, wait + 0.75, called), gone = Math.max(0, run.leaving), up = gone * gone * 7;
    this.rack.position.set(over ? (back - 1) * AWAY : smooth(0.4, 0.78, opening) * AWAY, up, 0); this.rack.visible = (over || t < OPENS) && up < 26; this.hooks.position.y = 11 * (1 - smooth(1.6, 2.2, called)); this.hooks.visible = called > 1.5; this.rack.rotation.z = still ? 0 : 0.02 * Math.sin(gone * 6) * Math.min(1, gone);
    // Which wall is next, in blue light.
    const lit = run.open && run.phase === 'fold'; this.walls.forEach((m, i) => { const k = lit && run.way === (i ? 1 : -1) ? 0.75 + 0.25 * Math.sin(t * 9) : 0; (m.material as T.MeshBasicMaterial).color.setRGB(0.12 * k, 1.5 * k, 2 * k); m.visible = k > 0; });
    const red = run.phase === 'twist' ? 0.5 + 0.5 * Math.sin(t * 11) : 0; this.alarm.intensity = 12 * red * (run.level === 'recruit' ? 0.6 : 1);
    this.poseBelt(run, t, step, shut, still);
    this.poseSigns(run, t);
    this.poseCrew(run, t, step, shut, still);
    if (passed(run.flickAt)) this.jolt = Math.max(this.jolt, 0.5);
    this.jolt *= Math.exp(-step * 9); this.sparks.update(step, 9);
    const shake = still ? 0 : this.jolt * 0.04; this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private m = new T.Matrix4(); private q = new T.Quaternion(); private e = new T.Euler(0, 0, 0, 'YXZ'); private p = new T.Vector3(); private s = new T.Vector3(); private tint = new T.Color();
  private put(x: number, y: number, z: number, yaw: number, pitch: number, roll: number, thick: number, long: number, color: T.Color): void {
    const o = this.rounds; if (o.count >= o.instanceMatrix.count) return;
    o.setMatrixAt(o.count, this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(pitch, yaw, roll)), this.s.set(thick, thick, long))); o.setColorAt(o.count++, color);
  }

  /** Where the hand with the belt is. */
  hand = new T.Vector3();
  private poseBelt(run: StowRun, t: number, step: number, shut: number, still: boolean): void {
    const { rounds: o, line } = this, { belt, now } = run, { high, thick, long } = sized(run.gun), pitch = (CAN.half * 2) / belt.per, slide = this.cans[0].body.position.x, fresh = run.phase === 'shut' || run.called > 0;
    o.count = 0; line.length = 0;
    const layerY = (n: number) => CAN.floor + high * (n + 0.5) + 0.01, across = (n: number, way: 1 | -1) => { const layer = Math.floor(n / belt.per), k = (n - layer * belt.per + 0.5) / belt.per; return { layer, x: way * (layer % 2 ? -1 : 1) * (2 * k - 1) * (CAN.half - pitch * 0.02) }; };
    // What is in the can. While it slides away it takes that along.
    const full = belt.layers * belt.per, hidden = run.phase === 'shut' && shut > NEXT - 0.02, inCan = Math.min(full, Math.floor(run.laid + 1e-6));
    if (!hidden && slide < AWAY - 0.1) for (let n = 0; n < inCan; n++) {
      const { layer, x } = across(n, now.way), fromTop = run.laid - n, sag = 0.025 * high * (chance(n * 3) - 0.5) / 0.19, bump = fromTop < 3 ? 0.02 * (3 - fromTop) : 0;
      this.put(slide + x, layerY(layer) + sag + bump, 0.03 * (chance(n * 7) - 0.5), 0.05 * (chance(n * 5) - 0.5), 0, n * 2.4, thick, long, WHITE);
    }
    // The hand, and the belt that hangs from the reel into it.
    const topY = layerY(Math.min(belt.layers, run.layer)), wayX = run.x * (CAN.half - pitch * 0.5), room = Math.max(0.05, Math.min(BENDS, CAN.half + 0.02 - run.way * wayX)), cutting = run.phase === 'cut' || fresh;
    let x = cutting ? now.way * (belt.layers % 2 ? 1 : -1) * (CAN.half - 0.16) : wayX + run.way * room, y = topY + BENDS + (run.phase === 'twist' ? run.y * 0.62 : 0);
    // After the cut the rest of it comes down to the next can.
    let from = 0; if (run.phase === 'shut') { const next = smooth(LID + 0.1, NEXT, shut); from = (now.cut?.up ?? 0) + 1.2 * Math.sin(Math.min(1, shut * 5) * Math.PI) * Math.exp(-shut * 3); if (run.can === CANS - 1) from += (34 / SCALE) * next * next; else { from *= 1 - next; y += (layerY(0) + BENDS - y) * next; } } else if (run.called > 0) from = 80;
    if (run.time < OPENS) { const k = smooth(0.55, 0.95, run.time / OPENS); from = (14 / SCALE) * (1 - k); x = -CAN.half + pitch * 0.5 + 0.05; y = layerY(0) + BENDS; }
    this.hand.set(x, y, 0);
    const since = t - run.flickAt, whip = still ? 0 : 0.34 * Math.exp(-since * 3.2), sway = still ? 0 : 0.025 * Math.sin(t * 2.3);
    this.leans += ((run.phase === 'fold' ? run.x : 0) - this.leans) * Math.min(1, step * 7);
    const lag = (this.leans * CAN.half - (run.phase === 'fold' ? wayX : 0)) * 0.55, tall = REEL.y - y;
    const place = (u: number) => { // 0 at the hand, 1 at the reel, and on from there straight up into the box
      if (u > 1) return { x: REEL.x, y: REEL.y + (u - 1) * tall, z: REEL.z };
      const w = u * u * (3 - 2 * u), bow = Math.sin(u * Math.PI), d = u * tall, wave = whip * bow * Math.sin(d * 3.1 - since * 21) * (run.flicks % 2 ? 1 : -1);
      return { x: x + (REEL.x - x) * w + lag * bow * (1 - u) + wave + sway * bow, y: y + d, z: REEL.z * w + 0.25 * bow * (1 - u) + wave * 0.4 };
    };
    // How far it is twisted: a good turn or two in a short stretch, that comes down with it.
    const goal = run.phase === 'twist' ? Math.max(1, Math.round((run.turns / run.knot) * 2)) / 2 : 0; // whole turns only, or the rest of the belt would hang the wrong way around
    this.knot += (goal - this.knot) * Math.min(1, step * 14); if (run.phase === 'twist' && t - run.since < step + 0.001) this.knot = 1;
    const knots = run.phase === 'shut' || run.called > 0 ? (run.cans[run.can + 1]?.twists ?? []).map((k) => ({ at: k * belt.per + from, turns: 1, loose: 1 })) : now.twists.map((k, i) => ({ at: (k - run.layer - run.front) * belt.per, turns: i || run.phase !== 'twist' ? 1 : this.knot, loose: i || run.phase !== 'twist' ? 1 : 1 + 0.7 * (1 - Math.min(1, run.turns / run.knot)) }));
    if (run.phase === 'fold' && this.knot > 0.02) knots.unshift({ at: 0, turns: this.knot, loose: 1.6 });
    const wide = (0.95 * SCALE) / pitch, lift = (0.75 * SCALE) / pitch, pulse = 0.6 + 0.4 * Math.sin(t * 11);
    const arc = cutting || run.time < OPENS ? 0 : (Math.PI / 2) * room / pitch, part = run.laid - Math.floor(run.laid + 1e-6);
    // Along the way in steps, so that the links keep their distance whatever shape it has.
    let u = 0, gone = 0, at = place(0); const end = 1 + 0.75 / tall;
    this.tag.visible = false;
    for (let up = 0.5 - part; u < end && o.count < o.instanceMatrix.count; up += 1) {
      if (up < arc) { // around the bend, from lying down to hanging
        const a = (up / arc) * Math.PI / 2, bx = wayX + run.way * room * Math.sin(a), by = topY + BENDS * (1 - Math.cos(a)) + (y - topY - BENDS) * (up / arc); if (up >= 0) this.put(bx, by, 0, 0, 0, up * 2.4, thick, long, WHITE); continue;
      }
      const want = (up - arc) * pitch;
      while (gone < want && u < end) { u += 0.004; const n = place(u); gone += Math.hypot(n.x - at.x, n.y - at.y, n.z - at.z); at = n; }
      if (u >= end) break;
      if (up < from - 0.5) continue;
      let yaw = 1.12 * smooth(0.12, 0.72, u), hot = 0;
      for (const k of knots) { const d = (up - k.at - lift) / (wide * k.loose); yaw += k.turns * Math.PI * 4 * smooth(-1, 1, d); if (Math.abs(d) < 1) hot = Math.max(hot, k.turns > 0.05 ? 1 - d * d * d * d : 0); }
      const marked = !fresh && run.open && Math.abs(run.mark - up) <= 0.5; line.push({ up, x: at.x, y: at.y, z: at.z });
      this.put(at.x, at.y, at.z, yaw, 0, up * 0.2, thick, long, marked ? GOLD : hot > 0 ? this.tint.copy(WHITE).lerp(RED, hot * (run.phase === 'twist' ? pulse : 0.55)) : WHITE);
      if (marked) { this.tag.visible = true; this.tag.position.set(at.x, at.y, at.z); this.tag.rotation.y = yaw; const big = run.phase === 'cut' ? 1 + 0.1 * Math.sin(t * 9) : 1; this.tag.scale.set(thick * big, thick * big, long * big); }
    }
    // What was cut off falls in, and too much of it hangs over the edge.
    if (run.phase === 'shut' && now.cut && slide < AWAY - 0.1 && !hidden) {
      const { up, off } = now.cut, n = Math.ceil(up), side = x > 0 ? 1 : -1, a = shut;
      for (let i = 0; i < n; i++) {
        const u0 = Math.min(1, ((i + 0.5) * pitch) / Math.max(0.1, tall)), start = place(u0), hangs = i - (n - Math.max(0, off)), late = 0.02 * i, k = Math.max(0, Math.min(1, (a - late * 0.5) / 0.34)), f = k * k;
        const to = hangs >= 0 ? { x: side * (CAN.half + 0.24), y: CAN.rim - 0.02 - hangs * pitch, z: 0.1 } : { x: side * (CAN.half - pitch * (0.5 + (i % belt.per))), y: layerY(belt.layers) - 0.03 + 0.05 * chance(i), z: 0.06 * (chance(i * 3) - 0.5) };
        this.put(slide + start.x + (to.x - start.x) * f, start.y + (to.y - start.y) * f, start.z + (to.z - start.z) * f, 1.12 * smooth(0.12, 0.72, u0) * (1 - f), 0, i + 3 * f, thick, long, WHITE);
      }
      if (a < step + 0.001) { const s = place(Math.min(1, (up * pitch) / tall)); for (let i = 0; i < 22; i++) this.sparks.add({ x: s.x, y: s.y, z: s.z + 0.3, vx: 5 * (chance(i) - 0.5), vy: 3 * chance(i * 3), vz: 2.5 * chance(i * 7), life: 0.25 + 0.3 * chance(i * 5) }); this.jolt = 0.6; }
    }
    this.rolled += (run.phase === 'fold' ? Math.abs(run.laid - this.beat) : 0) * pitch * 6; this.beat = run.laid; this.rollers.forEach((m, i) => { m.rotation.z = (i ? 1 : -1) * this.rolled; });
    o.instanceMatrix.needsUpdate = true; o.instanceColor!.needsUpdate = true;
  }

  /** Arrows of light: which way to fold at first, up and down for a twist, and where to cut. */
  private poseSigns(run: StowRun, t: number): void {
    const { signs: o, hand } = this; o.count = 0;
    const put = (x: number, y: number, z: number, turn: number, k: number, color: [number, number, number], size = 1) => { o.setMatrixAt(o.count, this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(0, 0, turn)), this.s.setScalar(size))); o.setColorAt(o.count++, this.tint.setRGB(color[0] * k, color[1] * k, color[2] * k)); };
    if (!run.open) return void (o.instanceMatrix.needsUpdate = true);
    if (run.phase === 'twist') { const side = hand.x > 0 ? -1 : 1; for (let i = 0; i < 3; i++) for (const s of [1, -1]) put(hand.x + side * 1.02, 2.5 + s * (0.3 + i * 0.27), 0.7, s > 0 ? 0 : Math.PI, 0.25 + 0.75 * Math.max(0, Math.sin(t * 8 - i * 0.9)), [2.6, 1.5, 0.2], 1.15); }
    else if (run.phase === 'cut') { const s = this.line.find((q) => q.up >= run.mark - 0.5), far = 0.78 + 0.06 * Math.sin(t * 9); if (s) for (const side of [-1, 1]) put(Math.max(-1.6, Math.min(1.6, s.x + side * far)), s.y, s.z + 0.2, side * Math.PI / 2, 1, [2.6, 2, 0.2], 1.1); }
    else if (run.can === 0 && run.layer < 3) for (let i = 0; i < 3; i++) put(run.way * (i - 1) * 0.36, CAN.rim + 0.42, 0.75, -run.way * Math.PI / 2, 0.2 + 0.8 * Math.max(0, Math.sin(t * 8 - i * 0.9)), [0.2, 1.6, 2.1], 1.1);
    o.instanceMatrix.needsUpdate = true; o.instanceColor!.needsUpdate = true;
  }

  private poseCrew(run: StowRun, t: number, step: number, shut: number, still: boolean): void {
    const { person: p, face, body } = this.crew, { hand } = this, over = run.called, r = run.result, fine = run.cans.every((c) => c.cut);
    const to = over > 0 ? (fine && !r.long ? 0 : -0.55) : hand.x * 0.42 - 0.42; body.position.x += (to - body.position.x) * Math.min(1, step * 9); body.position.y = CREW.y;
    if (over > 0.3) { if (fine && !r.long) { p.rejoice(still ? 0.26 : t); face.set(0.6, 0.3); } else { p.watch(t, 0, 0); p.head.rotation.y = 0.35 * Math.sin(t * 7); face.set(0.1, 0.8); } return; }
    p.attend(t, 0, 0);
    if (run.time < OPENS) { p.head.rotation.set(-0.05, 0.25 * Math.sin(t * 2), 0); face.set(0.1, -0.2); if (run.time < OPENS * 0.7) return; }
    if (run.phase === 'twist') { const since = t - run.flickAt, k = still ? 0 : Math.exp(-since * 6); body.position.y += 0.1 * k * Math.sin(since * 30); p.head.rotation.set(0.32 + 0.15 * k * Math.sin(since * 32), 0.1 * Math.sin(t * 3), 0.2 * k * Math.sin(since * 26)); face.set(0.25 + 0.6 * k, 0.9, 0.7 * k); }
    else if (run.phase === 'cut') { p.head.rotation.set(0.12, 0, 0.05 * Math.sin(t * 2)); face.set(0.05, -0.5); }
    else if (run.phase === 'shut') { const bad = !!run.now.cut?.off; p.head.rotation.set(-0.1, 0, bad ? 0.12 * Math.sin(t * 14) : 0); face.set(bad ? 0.4 : 0.15, bad ? 0.8 : -0.5); }
    else { p.head.rotation.set(-0.18, -0.35 * run.x, 0.03 * Math.sin(t * 9)); face.set(0.08, -0.35); }
    // Both hands on the belt, one over the other, and on the lid when that comes down.
    const lid = run.phase === 'shut' && shut > 0.2, cut = run.phase === 'cut' || (run.phase === 'shut' && !lid), v = this.v;
    if (lid) { for (const i of [0, 1]) p.touch(i, v.set((i ? -1 : 1) * 0.55, CAN.rim + 0.3 + 0.5 * (1 - smooth(LID - 0.25, LID, shut)), -0.3)); return; }
    const pinch = cut ? 0.3 : 0; p.touch(0, v.set(hand.x + 0.13, hand.y + 0.16, 0.02 - pinch)); p.touch(1, v.set(hand.x * 0.94 - 0.12, hand.y + 0.52, -0.1 - pinch));
  }
  private v = new T.Vector3();

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const c of this.cans) c.body.visible = true; for (const m of this.walls) m.visible = true; this.rack.visible = this.hooks.visible = this.tag.visible = true; this.signs.count = 1; for (const g of Object.values(this.guns)) g.visible = true; for (const n of Object.values(this.names!)) n.visible = true;
    this.sparks.add({ x: 0, y: 1, z: 0, life: 1 }); this.sparks.update(0.01, 0); this.run = null;
  }
}

/** One round with the black link that holds it to the next, its base to the front. */
function round(): T.BufferGeometry {
  const b = new Batch(), r = 0.082, back = -0.52, tip = 0.56, lying = (steps: [number, number][], n: number) => bare(new T.LatheGeometry(steps.map(([q, z]) => new T.Vector2(q, z)), n).rotateX(-Math.PI / 2));
  b.add(BRASS, lying([[0.04, back + 0.01], [0.045, back], [r, back], [r + 0.003, back + 0.015], [r + 0.003, back + 0.04], [r - 0.016, back + 0.055], [r - 0.016, back + 0.075], [r, back + 0.095], [r - 0.004, 0.12], [r - 0.03, 0.22], [r - 0.031, 0.29]], 12)); b.add({ hex: 0xb06a30, rough: 0.4, metal: 0.8 }, lying([[0, back + 0.012], [0.04, back + 0.012]], 10));
  b.add(COPPER, lying([[r - 0.032, 0.29], [r - 0.032, 0.35], [r - 0.042, 0.44], [r - 0.062, 0.52], [0, tip]], 12));
  for (const [z, wide] of [[-0.3, 0.13], [0.02, 0.16]]) b.add({ hex: 0x3f474b, rough: 0.38, metal: 0.7 }, lying([[r + 0.002, z - wide / 2], [r + 0.013, z - wide / 2], [r + 0.013, z + wide / 2], [r + 0.002, z + wide / 2]], 10));
  return b.build();
}
/** What glows around the link where it has to be cut. */
const frame = (): T.BufferGeometry => { const b = new Batch(), w = 0.13, l = 0.66; b.add({ hex: 0xffffff }, block(-w, 0, 0, 0.035, 0.035, l * 2, 0.004), block(w, 0, 0, 0.035, 0.035, l * 2, 0.004), block(0, 0, -l, w * 2, 0.035, 0.035, 0.004), block(0, 0, l, w * 2, 0.035, 0.035, 0.004)); return b.build(); };
/** An arrowhead that points up. */
const chevron = (): T.BufferGeometry => { const b = new Batch(); b.add({ hex: 0xffffff }, ...[-1, 1].map((s) => block(0, 0, 0, 0.3, 0.085, 0.03, 0.008).rotateZ(s * -0.72).translate(s * 0.095, 0, 0))); return b.build(); };
