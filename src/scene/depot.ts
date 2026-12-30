import * as T from 'three/webgpu';
import { mix, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { ASKS, BELTS, LINKS, ODDS, OPENS, type FeedRun, type Toss } from '../game/feed';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { CRANK, Face, Person } from './crew';
import { drum, rod } from './emplacement';
import { ball, bare, bend, chance } from './fillings';
import { block, stencil } from './gear';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Bits } from './range';

// The bench where grenades go into belts, seen from above. One unit is one link, y is up, and the belt runs over the bench at
// y 0: in from the right at the back, around the wheel on the left, to the right along the front, and down into the drum of the backpack.

const { mouth: MOUTH } = BELTS.beltlauncher;
const BACK = -1.75, BEND = 1.12, LEFT = -1.33, FRONT = BACK + 2 * BEND;
const DRUM = { x: 0.83, r: 1.46, z: FRONT + 1.46, wall: 0.52, rim: 0.86 };
const TURN = Math.PI * BEND, ALONG = DRUM.x - LEFT, RIGHT = LEFT + MOUTH - TURN - ALONG;
/** How deep the belt gets in one time around the drum: a bit more than a grenade is tall. */
const SINKS = 1.66;
/** Where the grenades come from: a slope with rollers, from somewhere below the picture up to the belt, in two rows that stand between each other. */
const SLOPE = { x: -2.2, y: 0.17, z: 1.5, turn: 0.13, rise: 0.09, step: 0.72, apart: 0.62, long: 6, shown: 8 };
const ROLLS = 0.17, LATE = 0.028; // seconds until the next one stands where the last one was, and how much later each one behind it sets off
const CREW = { x: -1.05, z: -4.35, size: 4.1, table: 0.97 };
const PITCH = 0.9; // how far down the camera looks
const TALL = 1.36; // a grenade
const FLIES = 0.15; // seconds from the slope to the belt
const EMPTY = new T.Color(0.62, 1.75, 2.05), RED = new T.Color(1.6, 0.05, 0.03);

/** Where the belt is after `s` links, and which way it goes there, in radians around y. */
export function route(s: number, out = { x: 0, y: 0, z: 0, turn: 0 }): { x: number; y: number; z: number; turn: number } {
  const bent = s - (MOUTH - TURN - ALONG), front = s - (MOUTH - ALONG), round = s - MOUTH;
  out.y = 0;
  if (bent < 0) { out.x = RIGHT - s; out.z = BACK; out.turn = 0; } else if (front < 0) { const a = bent / BEND; out.x = LEFT - BEND * Math.sin(a); out.z = BACK + BEND * (1 - Math.cos(a)); out.turn = a; } else if (round < 0) { out.x = LEFT + front; out.z = FRONT; out.turn = Math.PI; } else {
    const a = round / DRUM.r; out.x = DRUM.x + DRUM.r * Math.sin(a); out.z = DRUM.z - DRUM.r * Math.cos(a); out.turn = Math.PI - a;
    const k = Math.max(0, a - 0.25) / (Math.PI * 2 - 0.25); out.y = -SINKS * k;
  }
  return out;
}

/** Where a grenade in one of the two rows on the slope stands, `back` places from the front. */
function queue(row: number, back: number): { x: number; y: number; z: number } {
  const far = (back + row / 2) * SLOPE.step, side = (row - 0.5) * SLOPE.apart, c = Math.cos(SLOPE.turn), s = Math.sin(SLOPE.turn);
  return { x: SLOPE.x + s * far + c * side, y: SLOPE.y + SLOPE.rise * far, z: SLOPE.z + c * far - s * side };
}

export class Depot {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(22, 1, 2, 80);
  readonly monitorCamera = new T.PerspectiveCamera(22, 0.82 / 0.56, 2, 80);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private coat = coating(false);
  private grenades: T.InstancedMesh; private clips: T.InstancedMesh; private lights: T.InstancedMesh; private crosses: T.InstancedMesh;
  private odds: T.InstancedMesh[]; private duds: T.InstancedMesh;
  private wheel: T.Group; private rotor: T.Mesh; private pack = new T.Group(); private lid = new T.Group(); private handle: T.Mesh; private hooks: T.Group;
  private crank: T.Group; private needle: T.Mesh;
  private filled = uniform(0.5); private bad = uniform(0); private talks = uniform(0);
  private crew: { body: T.Group; person: Person; face: Face };
  private sparks: Bits;
  private alarm = new T.PointLight(0xff3a1c, 0, 7, 1.3);
  private run: FeedRun | null = null; private last = 0; private jolt = 0; private turned = 0; private dial = 0; private landed = new Set<number>();
  private spots: { c: T.PerspectiveCamera; at: T.Vector3 }[] = [];
  private lettered = false;

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x07090b); scene.fog = new T.Fog(0x0a0e12, 26, 46);
    scene.environment = reflections(); scene.environmentIntensity = 0.55;
    scene.add(new T.HemisphereLight(0xb9cede, 0x4a3a28, 0.66));
    const key = new T.DirectionalLight(0xffe6c0, 3.5); key.position.set(-7, 15, -1.5); key.target.position.set(0, 0, 0.6);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 4, far: 32 });
    const front = new T.DirectionalLight(0xffdcae, 1.15); front.position.set(4, 7, 12);
    const cold = new T.PointLight(0x6fb4ff, 26, 14, 1.4); cold.position.set(4.2, 4, -3.4);
    const lamp = new T.PointLight(0xffc88a, 44, 18, 1.4); lamp.position.set(-0.8, 6.3, -5.9);
    this.alarm.position.set(DRUM.x, 2.4, DRUM.z);
    scene.add(key, key.target, front, cold, lamp, this.alarm);
    this.buildBench();

    const many = (g: T.BufferGeometry, n: number, m: T.Material = this.coat, shade = true) => { const o = new T.InstancedMesh(g, m, n); o.castShadow = shade; o.receiveShadow = shade; o.frustumCulled = false; o.count = 0; scene.add(o); return o; };
    this.grenades = many(grenade(), 80); this.clips = many(clip(), 40); this.duds = many(dud(), 24); this.odds = [banana(), ketchup(), mug()].map((g) => many(g, 8));
    const glow = new T.MeshBasicMaterial({ color: 0xffffff }); this.lights = many(mergeRing(), 40, glow, false); this.lights.setColorAt(0, EMPTY);
    this.crosses = many(cross(), 8, new T.MeshBasicMaterial({ color: RED }), false);
    this.wheel = this.makeWheel();
    ({ rotor: this.rotor, handle: this.handle, hooks: this.hooks } = this.makePack());
    ({ crank: this.crank, needle: this.needle } = this.makeControls());

    const person = new Person(1), face = new Face(0x5a3a20, true, 1), body = new T.Group(); person.head.add(face.group); body.add(person.body);
    body.scale.setScalar(CREW.size); body.position.set(CREW.x, -CREW.table * CREW.size, CREW.z); body.rotation.y = Math.PI; scene.add(body); this.crew = { body, person, face };
    this.sparks = new Bits(new T.SphereGeometry(0.045, 6, 4), new T.MeshBasicMaterial({ color: new T.Color(4, 2.6, 0.7) }), 70, (o, b) => o.scale.multiplyScalar(Math.max(0, 1 - b.age / b.life)));
    scene.add(this.sparks.mesh);
  }

  private add(b: Batch, to: T.Object3D = this.scene): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = true; to.add(m); return m; }

  private buildBench(): void {
    const b = new Batch(), top = new T.Shape([[-7, -8], [7, -8], [7, 3.3], [-7, 3.3]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(DRUM.x, -DRUM.z, DRUM.r + DRUM.wall, 0, Math.PI * 2, true); top.holes.push(hole);
    b.add({ hex: 0x55625f, tile: 'floor', rough: 0.52, metal: 0.35, scale: 2.1 }, bare(new T.ShapeGeometry(top, 48).rotateX(-Math.PI / 2)).translate(0, -0.09, 0));
    b.add({ hex: 0x2a3134, rough: 0.5, metal: 0.5 }, block(0, -0.25, -3.34, 14, 0.5, 0.16, 0.04)); b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.6, scale: 0.55 }, block(0, -0.04, -3.18, 14, 0.09, 0.2, 0.01));
    b.add({ hex: 0xe0b21c, tile: 'hazard', rough: 0.6, scale: 0.6 }, drum([[DRUM.r + DRUM.wall + 0.26, -0.085], [DRUM.r + DRUM.wall + 0.02, -0.08]], 64).translate(DRUM.x, 0, DRUM.z)); b.add({ hex: 0x1b2224, rough: 0.7, metal: 0.4 }, drum([[DRUM.r + DRUM.wall + 0.03, -0.09], [DRUM.r + DRUM.wall + 0.03, -4.1], [0, -4.1]], 56).translate(DRUM.x, 0, DRUM.z));
    // The bed of the belt: black rubber between two rails, all the way to the drum.
    const strip = (from: number, to: number, wide: number, y: number, n: number) => { const g = new T.BufferGeometry(), at: number[] = [], q = { x: 0, y: 0, z: 0, turn: 0 }; for (let i = 0; i < n; i++) { const e = [i, i + 1].map((k) => { route(from + ((to - from) * k) / n, q); const nx = Math.sin(q.turn), nz = Math.cos(q.turn); return [[q.x + nx * wide, q.z + nz * wide], [q.x - nx * wide, q.z - nz * wide]]; }), [[a, c], [d, f]] = e; for (const [x, z] of [a, c, d, c, f, d]) at.push(x, y, z); } g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { const p = g.attributes.position.array as Float32Array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const v = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = v; } g.computeVertexNormals(); } return g; };
    const END = MOUTH - 0.2, RIM = MOUTH - ALONG + 0.62;
    b.add({ hex: 0x101314, rough: 0.75, metal: 0.1, tile: 'ribs', scale: 0.5 }, strip(-3, RIM, 0.5, -0.03, 90));
    const lip = new Batch(), way = strip(RIM, END, 0.5, -0.03, 12).translate(-DRUM.x, 0, -DRUM.z); lip.add({ hex: 0x101314, rough: 0.75, metal: 0.1, tile: 'ribs', scale: 0.5 }, way); this.add(lip, this.pack);
    b.add({ hex: 0xaab2b4, rough: 0.28, metal: 0.9 }, rod([LEFT + 0.6, -0.05, FRONT - 0.55], [LEFT + 0.6, -0.05, FRONT + 0.55], 0.07));
    const rail = (off: number, to: number, r: number, y: number) => bend(Array.from({ length: 70 }, (_, i) => { const q = route(-3 + ((to + 3) * i) / 69); return [q.x + Math.sin(q.turn) * off, y, q.z + Math.cos(q.turn) * off]; }), r, 7, 150);
    b.add({ hex: 0xaab2b4, rough: 0.28, metal: 0.9 }, rail(0.52, RIM, 0.035, 0.02), rail(-0.52, RIM, 0.035, 0.02));
    for (let i = 0; i < 9; i++) { const q = route(0.4 + i * 1.15), nx = Math.sin(q.turn), nz = Math.cos(q.turn); for (const s of [-1, 1]) b.add({ hex: 0x353d40, rough: 0.45, metal: 0.6 }, block(q.x + nx * 0.6 * s, -0.04, q.z + nz * 0.6 * s, 0.2, 0.1, 0.2, 0.02)); }
    // Where it comes in: a hatch in a yellow frame.
    b.add({ hex: 0xe0b21c, rough: 0.55, metal: 0.15 }, block(3.3, 1.75, BACK, 0.34, 0.16, 1.5, 0.03), block(3.3, 0.85, BACK - 0.72, 0.34, 1.9, 0.14, 0.03), block(3.3, 0.85, BACK + 0.72, 0.34, 1.9, 0.14, 0.03));
    // The slope that grenades come up on: rollers between two rails, on legs, with a stop at the end.
    const { long, apart } = SLOPE, from = -0.42, half = apart / 2 + 0.4, mid = from + long / 2, on = (g: T.BufferGeometry) => g.rotateX(-Math.atan(SLOPE.rise)).rotateY(SLOPE.turn).translate(SLOPE.x, SLOPE.y, SLOPE.z);
    b.add({ hex: 0x14181a, rough: 0.8, metal: 0.2 }, on(block(0, -0.13, mid, half * 2, 0.05, long, 0.01)));
    b.add({ hex: 0xaab2b4, rough: 0.3, metal: 0.85 }, ...Array.from({ length: Math.floor(long / 0.24) }, (_, i) => on(bare(new T.CylinderGeometry(0.055, 0.055, half * 2, 10).rotateZ(Math.PI / 2)).translate(0, -0.056, from + 0.14 + i * 0.24))));
    b.add({ hex: 0xc9971a, rough: 0.5, metal: 0.2 }, ...[-1, 1].map((s) => on(block(s * half, 0.02, mid, 0.07, 0.32, long, 0.02)))); b.add({ hex: 0xe0b21c, tile: 'hazard', rough: 0.6, scale: 0.4 }, on(block(0, 0.08, from, half * 2 + 0.07, 0.44, 0.08, 0.02)));
    b.add({ hex: 0x353d40, rough: 0.45, metal: 0.6 }, ...[0.1, 2.4, 4.7].flatMap((z) => [-1, 1].map((s) => on(block(s * (half + 0.03), -0.2, z, 0.1, 0.5, 0.16, 0.02)))));
    // Behind the bench: a wall with pipes and lamps.
    b.add({ hex: 0x3f4b51, tile: 'wall', rough: 0.7, metal: 0.25, scale: 3 }, block(0, 2, -7, 16, 16, 0.3, 0.02)); b.add({ hex: 0x252d31, rough: 0.5, metal: 0.5 }, block(-3.3, 2, -6.7, 0.7, 16, 0.5, 0.05), block(3.5, 2, -6.7, 0.7, 16, 0.5, 0.05));
    b.add({ hex: 0x8a5a34, rough: 0.35, metal: 0.8 }, rod([-2.6, -4, -6.6], [-2.6, 9, -6.6], 0.13), rod([-2.25, -4, -6.65], [-2.25, 9, -6.65], 0.08)); b.add({ hex: 0xffe3b4, glow: 4 }, block(0.3, 4.6, -6.75, 2.6, 0.2, 0.1, 0.02));
    this.add(b);
  }

  private makeWheel(): T.Group {
    const g = new T.Group(), b = new Batch(), r = BEND - 0.52;
    b.add({ hex: 0xc9971a, rough: 0.45, metal: 0.25 }, down([[0, 0.62], [0.24, 0.62], [0.26, 0.5], [r - 0.16, 0.46], [r - 0.1, 0.5], [r - 0.02, 0.5], [r, 0.46], [r, 0.2], [0, 0.2]], 40)); b.add({ hex: 0x31393c, rough: 0.4, metal: 0.7 }, ...Array.from({ length: 7 }, (_, i) => block(r + 0.05, 0.36, 0, 0.2, 0.14, 0.13, 0.03).rotateY((i / 7) * Math.PI * 2)), ...Array.from({ length: 5 }, (_, i) => down([[0, 0.482], [0.085, 0.482], [0.085, 0.475]], 16).translate((r - 0.27) * Math.cos((i / 5) * 6.283), 0, (r - 0.27) * Math.sin((i / 5) * 6.283))));
    b.add({ hex: 0xb9c0c2, rough: 0.25, metal: 0.9 }, bare(new T.CylinderGeometry(0.11, 0.11, 0.1, 6)).translate(0, 0.66, 0));
    this.add(b, g); g.position.set(LEFT, 0, BACK + BEND); this.scene.add(g);
    return g;
  }

  private makePack(): { rotor: T.Mesh; handle: T.Mesh; hooks: T.Group } {
    const { pack, lid } = this, R = DRUM.r + DRUM.wall, O = DRUM.r + DRUM.rim, b = new Batch(), olive = { hex: 0x5a5e2c, rough: 0.5, metal: 0.15 }, dark = { hex: 0x343a3d, rough: 0.5, metal: 0.45 }, steel = { hex: 0x9aa3a6, rough: 0.3, metal: 0.85 };
    pack.position.set(DRUM.x, 0, DRUM.z); this.scene.add(pack);
    // The drum: a wall going down, and a rim with a gap where the belt comes in.
    const wall = bare(new T.CylinderGeometry(R, R, 4, 56, 1, true)).translate(0, -1.94, 0), n = wall.attributes.normal, p = wall.attributes.position; for (let i = 0; i < p.count; i += 3) for (let k = 0; k < 3; k++) { const v = p.array[(i + 1) * 3 + k], u = n.array[(i + 1) * 3 + k]; p.array[(i + 1) * 3 + k] = p.array[(i + 2) * 3 + k]; p.array[(i + 2) * 3 + k] = v; n.array[(i + 1) * 3 + k] = n.array[(i + 2) * 3 + k]; n.array[(i + 2) * 3 + k] = u; } for (let i = 0; i < n.array.length; i++) n.array[i] *= -1; // seen from inside
    b.add({ ...dark, hex: 0x23292b, tile: 'ribs', scale: 0.6 }, wall); b.add({ hex: 0x0b0d0e, rough: 1 }, down([[0, -3.8], [R, -3.8]], 40)); b.add(dark, down([[R + 0.02, -0.1], [R + 0.02, -3.9], [0, -3.9]], 48));
    // In the plan that `rim` is drawn in, the gap is on the upper left, where the belt crosses it.
    const from = Math.PI * 0.56, gap = Math.PI * 0.27, arc = new T.Shape(); arc.absarc(0, 0, O, from + gap, from + Math.PI * 2, false); arc.absarc(0, 0, R, from + Math.PI * 2, from + gap, true);
    b.add(olive, bare(new T.ExtrudeGeometry(arc, { depth: 0.24, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 60 }).rotateX(-Math.PI / 2)).translate(0, -0.04, 0));
    b.add(steel, ...Array.from({ length: 9 }, (_, i) => { const a = from + gap + 0.2 + i * 0.6; return bare(new T.CylinderGeometry(0.06, 0.06, 0.05, 6)).translate(Math.cos(a) * (R + 0.17), 0.27, -Math.sin(a) * (R + 0.17)); }));
    // The hub that the belt winds around.
    b.add(dark, down([[0, 0.5], [0.92, 0.5], [0.98, 0.44], [0.98, -3.8]], 44)); b.add(olive, down([[0, 0.62], [0.42, 0.62], [0.5, 0.56], [0.5, 0.5]], 36));
    // The rest of the backpack lies this way: a case, the strip with the wings on it, and the straps.
    b.add(dark, block(0, -0.05, O + 0.95, 2.7, 0.9, 1.9, 0.06), block(-0.75, 0.42, O + 1.1, 0.7, 0.08, 0.9, 0.02), block(0.6, 0.42, O + 1.15, 1, 0.08, 0.8, 0.02)); b.add(olive, block(0, 0.1, O + 2.1, 3, 0.95, 0.55, 0.07)); b.add({ hex: 0xb8743c, rough: 0.5, metal: 0.3 }, block(-1.42, 0.2, O + 0.7, 0.16, 0.3, 0.4, 0.03)); b.add({ hex: 0xe0521a, glow: 0.4 }, block(1.05, 0.48, O + 0.62, 0.36, 0.05, 0.14, 0.01));
    this.add(b, pack);
    const gauge = new T.MeshBasicNodeMaterial({ fog: false }), q = uv().sub(0.5).mul(2), way = q.x.atan(q.y).div(Math.PI * 2).add(1).fract(), on = smoothstep(this.filled, this.filled.sub(0.006), way), tick = smoothstep(0.07, 0.04, way.mul(12).fract().sub(0.5).abs().sub(0.5).abs());
    gauge.colorNode = mix(mix(vec3(0.03, 0.034, 0.036), vec3(1.5, 0.36, 0.03), on), vec3(3, 0.12, 0.05), this.bad).add(tick.mul(0.25));
    const ring = new T.RingGeometry(0.58, 0.86, 64), at = ring.attributes.position, to = ring.attributes.uv; for (let i = 0; i < at.count; i++) to.setXY(i, at.getX(i) / 2 + 0.5, at.getY(i) / 2 + 0.5); const g = new T.Mesh(ring.rotateX(-Math.PI / 2), gauge); g.position.y = 0.512; pack.add(g);
    // It turns with the belt, and pulls.
    const teeth = new Batch(); teeth.add(steel, ...Array.from({ length: 9 }, (_, i) => block(1.03, 0.3, 0, 0.16, 0.12, 0.12, 0.03).rotateY((i / 9) * Math.PI * 2)));
    const rotor = this.add(teeth, pack);

    const l = new Batch(); l.add(olive, drum([[O + 0.02, 0.1], [O + 0.04, 0.95], [O - 0.1, 1.3], [O - 0.5, 1.56], [O - 0.62, 1.58], [O - 0.66, 1.5]], 64)); l.add(dark, drum([[O - 0.64, 1.5], [O - 0.95, 1.46], [O - 1.0, 1.52], [O - 1.1, 1.52], [O - 1.12, 1.44], [0.8, 1.42], [0.78, 1.5]], 64)); l.add(olive, drum([[0.79, 1.44], [0.76, 1.56], [0.7, 1.6], [0.3, 1.5], [0, 1.5]], 48));
    l.add({ hex: 0xe8641c, glow: 0.5, rough: 0.4 }, bare(new T.RingGeometry(O - 0.93, O - 0.72, 48, 1, 0.1, 4.2).rotateX(-Math.PI / 2)).translate(0, 1.505, 0)); l.add(steel, ...Array.from({ length: 6 }, (_, i) => bare(new T.CylinderGeometry(0.07, 0.07, 0.06, 6)).translate(Math.cos(i * 1.047) * (O - 0.32), 1.46, Math.sin(i * 1.047) * (O - 0.32))));
    this.add(l, lid); const h = new Batch(); h.add({ hex: 0x2a3033, rough: 0.5, metal: 0.5 }, block(0, 1.74, 0, 1.24, 0.17, 0.26, 0.05), block(-0.52, 1.62, 0, 0.2, 0.24, 0.24, 0.03), block(0.52, 1.62, 0, 0.2, 0.24, 0.24, 0.03)); h.add({ hex: 0xe0b21c, rough: 0.5 }, block(0.52, 1.835, 0, 0.13, 0.02, 0.13, 0.003));
    const handle = this.add(h, lid); lid.visible = false; pack.add(lid);
    // What takes it away.
    const k = new Batch(), hooks = new T.Group(), yellow = { hex: 0xe0b21c, rough: 0.5, metal: 0.2 }; for (const s of [-1, 1]) { k.add(yellow, block(s * (O + 0.16), 0.75, 0, 0.16, 1.7, 0.42, 0.05), block(s * (O - 0.02), -0.04, 0, 0.46, 0.16, 0.42, 0.05), block(s * (O - 0.5), 1.83, 0, 1.45, 0.18, 0.42, 0.05)); k.add(steel, bare(new T.CylinderGeometry(0.1, 0.1, 0.5, 14).rotateX(Math.PI / 2)).translate(s * (O + 0.12), 1.72, 0), rod([s * (O - 1), 1.9, 0], [s * 0.2, 3, 0], 0.05)); } k.add({ hex: 0x2a3033, rough: 0.5, metal: 0.5 }, block(0, 3.1, 0, 0.7, 0.34, 0.5, 0.08)); k.add(steel, rod([0, 3.2, 0], [0, 30, 0], 0.035)); hooks.rotation.y = -0.85;
    this.add(k, hooks); hooks.visible = false; pack.add(hooks);
    return { rotor, handle, hooks };
  }

  private makeControls(): { crank: T.Group; needle: T.Mesh } {
    const post = new Batch(), wheel = new Batch(), crank = new T.Group(), y = (CRANK.up - CREW.table) * CREW.size, z = CREW.z + CRANK.ahead * CREW.size - 0.1, r = CRANK.r * CREW.size;
    post.add({ hex: 0x343c40, rough: 0.5, metal: 0.5 }, block(CREW.x, y / 2 - 0.3, z + 0.1, 0.5, y + 0.6, 0.3, 0.05), bare(new T.CylinderGeometry(0.3, 0.3, 0.34, 24).rotateX(Math.PI / 2)).translate(CREW.x, y, z + 0.1));
    wheel.add({ hex: 0xc4301c, rough: 0.4, metal: 0.2 }, bare(new T.TorusGeometry(r + 0.12, 0.075, 10, 40))); wheel.add({ hex: 0xaab2b4, rough: 0.3, metal: 0.8 }, ...[0, 1, 2].map((i) => block(0, 0, 0, 2 * r + 0.1, 0.1, 0.07, 0.02).rotateZ((i / 3) * Math.PI)), bare(new T.CylinderGeometry(0.13, 0.13, 0.2, 16).rotateX(Math.PI / 2))); wheel.add({ hex: 0x17191a, rough: 0.6 }, rod([r, 0, 0.05], [r, 0, -0.5], 0.09));
    this.add(wheel, crank); crank.position.set(CREW.x, y, z + 0.3); this.scene.add(crank);
    // The board on the right: how fast it goes, and Almo on the radio.
    post.add({ hex: 0x3a4347, rough: 0.5, metal: 0.4 }, block(1.42, 1.32, -4.05, 2.72, 2.9, 0.4, 0.07)); post.add({ hex: 0xe0b21c, rough: 0.55 }, block(1.42, 2.82, -4, 2.72, 0.1, 0.44, 0.02));
    // Where the night shift put the tops: in a nice row.
    [0.42, 1.09, 1.76, 2.43].forEach((x, i) => nose(post, (g) => g.rotateY(i).translate(x, 2.87 - 0.93, -4.0)));
    this.add(post);
    const n = new Batch(); n.add({ hex: 0xe23a1c, rough: 0.4, glow: 0.6 }, block(0, 0.37, 0, 0.075, 0.86, 0.05, 0.01)); n.add({ hex: 0x17191a, rough: 0.4, metal: 0.5 }, bare(new T.CylinderGeometry(0.12, 0.12, 0.1, 20).rotateX(Math.PI / 2)));
    const needle = this.add(n); needle.position.set(1.42, 1.5, -3.78);
    return { crank, needle };
  }

  private letter(): void {
    this.lettered = true;
    const c = document.createElement('canvas'), g = c.getContext('2d')!, W = (c.width = 640), H = (c.height = 690), font = (px: number, w = 700) => `${w} ${px}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
    g.fillStyle = '#e9e2c8'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    // A dial that knows three speeds.
    const X = W / 2, Y = 330, arc = (a: number, b: number, color: string) => { g.strokeStyle = color; g.lineWidth = 44; g.beginPath(); g.arc(X, Y, 205, a, b); g.stroke(); };
    arc(Math.PI * 1.02, Math.PI * 1.34, '#4d9a3a'); arc(Math.PI * 1.34, Math.PI * 1.67, '#e0a91c'); arc(Math.PI * 1.67, Math.PI * 1.98, '#c42f1f');
    g.fillStyle = '#17150f'; g.font = font(62, 800); for (const [t, a] of [['SLOW', 1.18], ['FAST', 1.5], ['ALMO', 1.82]] as const) { g.save(); g.translate(X + 268 * Math.cos(a * Math.PI), Y + 268 * Math.sin(a * Math.PI)); g.rotate((a - 1.5) * Math.PI); g.fillText(t, 0, 0); g.restore(); }
    // The radio.
    g.fillStyle = '#23292b'; g.fillRect(24, 410, W - 48, 256); g.fillStyle = '#0c0f10'; for (let j = 0; j < 7; j++) for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(66 + i * 30, 448 + j * 30, 9, 0, 7); g.fill(); }
    g.fillStyle = '#e9e2c8'; g.fillRect(348, 578, 250, 64); g.fillStyle = '#17150f'; g.font = font(54, 800); g.fillText('ALMO', 473, 613);
    const face = new T.Mesh(new T.PlaneGeometry(2.46, 2.65), new T.MeshStandardMaterial({ map: board(c), roughness: 0.6 })); face.position.set(1.42, 1.32, -3.84); face.receiveShadow = true; this.scene.add(face);
    const lamp = new T.MeshBasicNodeMaterial({ fog: false }), q = uv().sub(0.5).mul(2).length(); lamp.colorNode = mix(vec3(0.1, 0.012, 0.008), vec3(4.4, 0.5, 0.12), this.talks).mul(smoothstep(1.3, 0, q).add(0.35));
    const l = new T.Mesh(new T.CircleGeometry(0.2, 28), lamp); l.position.set(2.02, 0.68, -3.8); this.scene.add(l);
    // A word from whoever was here before.
    const note = document.createElement('canvas'), k = note.getContext('2d')!; note.width = 480; note.height = 260; k.fillStyle = '#f3ecd2'; k.fillRect(0, 0, 480, 260); k.fillStyle = '#c9d6e4'; for (let i = 1; i < 6; i++) k.fillRect(0, i * 44, 480, 3); k.fillStyle = '#22304e'; k.textAlign = 'center'; k.font = '700 62px "Segoe Print", "Bradley Hand", "Barlow Semi Condensed", cursive'; k.fillText('Did most of it.', 240, 104); k.font = '600 48px "Segoe Print", "Bradley Hand", "Barlow Semi Condensed", cursive'; k.fillText('The night shift', 262, 196);
    const paper = new T.Mesh(new T.PlaneGeometry(1.5, 0.82).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: board(note), roughness: 0.95 })); paper.position.set(-0.3, 0.475, DRUM.r + DRUM.rim + 0.55); paper.scale.setScalar(0.86); paper.rotation.y = 0.09; paper.receiveShadow = true; this.pack.add(paper);
    const say = (t: string, w: number, h: number, ink: string, x: number, y: number, z: number, to: T.Object3D, flat = true) => { const m = stencil(t, w, h, ink); if (flat) m.geometry.rotateX(-Math.PI / 2); m.position.set(x, y, z); to.add(m); };
    say('GL-28', 0.72, 0.24, '#d8dccf', 0.98, 0.6, DRUM.r + DRUM.rim + 2.12, this.pack);
    const wings = document.createElement('canvas'), d = wings.getContext('2d')!; wings.width = 512; wings.height = 128; d.fillStyle = '#dfe3d6'; d.translate(256, 64);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { d.beginPath(); d.moveTo(s * 46, -34 + i * 17); d.lineTo(s * (232 - i * 42), -40 + i * 19); d.lineTo(s * (206 - i * 42), -26 + i * 19); d.lineTo(s * 46, -21 + i * 17); d.fill(); }
    d.beginPath(); d.arc(0, -10, 34, 0, 7); d.fill(); d.fillRect(-19, 10, 38, 34); d.globalCompositeOperation = 'destination-out'; for (const s of [-1, 1]) { d.beginPath(); d.ellipse(s * 14, -6, 10, 11, 0, 0, 7); d.fill(); d.fillRect(s * 8 - 2, 28, 4, 18); } d.beginPath(); d.moveTo(0, 8); d.lineTo(6, 19); d.lineTo(-6, 19); d.fill();
    const badge = new T.Mesh(new T.PlaneGeometry(1.72, 0.43).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: board(wings), transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 })); badge.position.set(-0.42, 0.6, DRUM.r + DRUM.rim + 2.1); badge.receiveShadow = true; this.pack.add(badge);
  }

  resize(w: number, h: number): void {
    if (this.size.w === w && this.size.h === h && this.spots.length && this.was === `${this.clear.top} ${this.clear.bottom}`) return;
    this.size = { w, h }; this.was = `${this.clear.top} ${this.clear.bottom}`;
    const { top, bottom } = this.clear, back = new T.Vector3(0, Math.sin(PITCH), Math.cos(PITCH)), up = new T.Vector3(0, Math.cos(PITCH), -Math.sin(PITCH)), v = new T.Vector3();
    const high = [0, 3.8, CREW.z], low = [0, 0, DRUM.z + DRUM.r + 1.15], sides = [[-2.92, 0, -0.6], [2.92, 0.2, DRUM.z]];
    this.spots = ([[this.camera, w / h, 1 - (2 * top) / h, (2 * bottom) / h - 1], [this.monitorCamera, 0.82 / 0.56, 1, -1]] as const).map(([c, a, hi, lo]) => {
      c.aspect = a; c.rotation.set(-PITCH, 0, 0); c.updateProjectionMatrix();
      let slide = 0; const at = new T.Vector3(), y = (q: number[]) => v.set(q[0], q[1], q[2]).project(c).y;
      for (let far = 14; far < 60; far += 0.2) {
        const tan = Math.tan((c.fov * Math.PI) / 360) * far;
        for (let i = 0; i < 4; i++) { at.copy(back).multiplyScalar(far).addScaledVector(up, slide); c.position.copy(at); c.updateMatrixWorld(); slide += ((y(high) + y(low)) / 2 - (hi + lo) / 2) * tan; }
        if (y(high) <= hi && y(low) >= lo && sides.every((q) => Math.abs(v.set(q[0], q[1], q[2]).project(c).x) <= 1)) break;
      }
      return { c, at };
    });
    this.look(0, 0);
  }
  private was = '';
  private look(dx: number, dy: number): void { for (const { c, at } of this.spots) { c.position.set(at.x + dx, at.y + dy, at.z); c.updateMatrixWorld(); } }
  /** Where a place is on the page. */
  toPage(x: number, y: number, z: number): Point { const v = new T.Vector3(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** Where a link is on the page: its middle. */
  spot(run: FeedRun, i: number, ahead = 0): Point { const q = route(run.at(i) + ahead); return this.toPage(q.x, q.y + 0.6, q.z); }
  /** The link under a finger, or -1. A hole is easier to hit than a grenade, because a hole is what they are after. */
  pick(run: FeedRun, x: number, y: number): number {
    const a = this.toPage(0, 0.6, FRONT), wide = this.toPage(1, 0.6, FRONT).x - a.x, tall = a.y - this.toPage(0, 0.6 + TALL, FRONT).y;
    let best = -1, least = 1;
    for (let i = run.eaten; i < LINKS && run.at(i) >= 0; i++) {
      const p = this.spot(run, i, -0.04 * run.speed), hole = run.links[i].holds !== 'good'; // a finger is a little behind what it sees
      const far = Math.hypot((x - p.x) / wide, ((y - p.y) / tall) * 0.62) / (hole ? 0.88 : 0.42);
      if (far < least) { least = far; best = i; }
    }
    return best;
  }

  update(run: FeedRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time;
    if (run !== this.run) { this.run = run; this.last = t; this.jolt = this.turned = this.dial = 0; this.landed.clear(); this.sparks.clear(); }
    const step = Math.min(0.1, Math.max(0, t - this.last)); this.last = t;
    const rolls = run.moved + 2.2 * smooth(0, 0.7, run.called), gone = Math.max(0, run.leaving), away = gone * gone * 9;
    this.poseBelt(run, rolls, t);
    this.wheel.rotation.y = rolls / BEND; this.rotor.rotation.y = -rolls / DRUM.r;
    this.filled.value = run.loaded / run.total;
    const since = t - run.gapAt; this.bad.value = since < 0.7 ? 0.5 + 0.5 * Math.cos(since * 27) : 0; this.alarm.intensity = since < 0.7 ? 20 * (1 - since / 0.7) : 0; if (since < step + 0.001) this.jolt = 1;
    // The lid, the handle, and up it goes.
    const { lid, pack, hooks } = this, falls = smooth(0.12, 0.5, run.called), grabs = smooth(1.45, 1.9, run.called);
    lid.visible = run.called > 0.12; lid.position.y = 9 * (1 - falls * falls); this.handle.rotation.y = -0.5 + (Math.PI / 2) * smooth(1, 1.32, run.called); if (run.called > 0.5 && run.called - step <= 0.5) this.jolt = 1.4;
    hooks.visible = run.called > 1.4; hooks.position.y = 12 * (1 - grabs); pack.position.y = away; pack.rotation.y = still ? 0 : 0.05 * Math.sin(gone * 5) * Math.min(1, gone); pack.visible = away < 26;
    this.poseCrew(run, t, step);
    this.jolt *= Math.exp(-step * 9); this.sparks.update(step, 9, 0);
    const shake = still ? 0 : this.jolt * 0.05; this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private m = new T.Matrix4(); private q = new T.Quaternion(); private e = new T.Euler(); private p = new T.Vector3(); private s = new T.Vector3();
  private put(to: T.InstancedMesh, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1): void { if (to.count >= to.instanceMatrix.count) return; to.setMatrixAt(to.count++, this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.set(sx, sy, sx))); }

  private poseBelt(run: FeedRun, rolls: number, t: number): void {
    const { grenades, duds, clips, lights, odds } = this, all = [grenades, duds, clips, lights, this.crosses, ...odds], more = rolls - run.moved, up = this.pack.position.y, gone = run.leaving > 0;
    for (const o of all) o.count = 0;
    for (let i = -34; i < LINKS + 1; i++) {
      const s = run.at(i) + more; if (s < -1 || s > MOUTH + 13) continue;
      const q = route(s), l = i < 0 ? { holds: 'good' as const, at: -9, what: -1, nth: -1 } : run.links[i]; if (gone && s > MOUTH - 0.4) q.y += up;
      if (!l) continue; // the end of it
      this.put(clips, q.x, q.y, q.z, 0, q.turn);
      const since = t - l.at, flies = since / FLIES;
      if (l.holds === 'good' && flies < 1 && l.at > 0) { // off the slope and into the link
        const k = flies * flies * (3 - 2 * flies), { x: bx, y: by, z: bz } = queue(l.nth % 2, 0);
        this.put(grenades, bx + (q.x - bx) * k, by + (q.y - by) * k + 2.1 * Math.sin(Math.PI * Math.min(1, k * 0.96 + 0.04)), bz + (q.z - bz) * k, 0.5 * (1 - k), 0, -0.4 * (1 - k)); this.landed.delete(i);
      } else if (l.holds === 'good') {
        const hit = since - FLIES, w = hit < 0.22 && l.at > 0 ? Math.exp(-hit * 16) * Math.cos(hit * 34) : 0; this.put(grenades, q.x, q.y, q.z, 0, q.turn, 0, 1 + 0.16 * w, 1 - 0.24 * w);
        if (l.at > 0 && hit < 0.1 && !this.landed.has(i)) { this.landed.add(i); for (let k = 0; k < 6; k++) { const a = (k + chance(i + k)) * 1.05; this.sparks.add({ x: q.x + 0.35 * Math.cos(a), y: 0.55, z: q.z + 0.35 * Math.sin(a), vx: 2.6 * Math.cos(a), vy: 2 + 2 * chance(k + i * 3), vz: 2.6 * Math.sin(a), life: 0.3 + 0.2 * chance(k), size: 1 }); } }
      } else if (l.holds === 'junk') { this.put(odds[l.what % ODDS], q.x, q.y, q.z, 0, l.what % ODDS ? q.turn + 0.4 : 0.5, 0.05 * Math.sin(t * 9 + i)); if (s < MOUTH) this.put(this.crosses, q.x, q.y + 1.95 + 0.06 * Math.sin(t * 7), q.z, -PITCH); }
      else if (l.holds === 'dud') this.put(duds, q.x, q.y, q.z, 0, q.turn + i); // nothing points at it: you have to see it
      if (l.holds !== 'good' && s < MOUTH + 6 && (l.holds !== 'dud' || s > MOUTH - 2.6)) { // it says that somebody has to do something about it
        const near = Math.max(0, Math.min(1, (s - MOUTH + 3.4) / 2.2)), beat = near > 0 ? 0.7 + 0.5 * Math.sin(t * 22) : 0.85 + 0.15 * Math.sin(t * 6 - i), hot = l.holds !== null || near > 0.4 || s > MOUTH;
        this.put(lights, q.x, q.y, q.z); lights.setColorAt(lights.count - 1, this.tint.copy(hot ? RED : EMPTY).multiplyScalar(s > MOUTH ? 0.7 : beat));
      }
    }
    this.poseSlope(run, t);
    for (const toss of run.tosses) this.poseToss(toss, t);
    for (const o of all) o.instanceMatrix.needsUpdate = true; if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
  }
  private tint = new T.Color();
  /** The grenades that wait on the slope. One goes, and everything behind it rolls up, one after the other. */
  private poseSlope(run: FeedRun, t: number): void {
    const { takes } = run;
    for (const row of [0, 1]) {
      const gone = Math.floor((takes.length + 1 - row) / 2);
      for (let j = 0; j < SLOPE.shown + 2; j++) {
        let back = j, lean = 0;
        for (let n = (gone - 1) * 2 + row; n >= 0 && t - takes[n] < 1.2; n -= 2) {
          const a = t - takes[n] - 0.04 - j * LATE, k = Math.max(0, Math.min(1, a / ROLLS)); back += 1 - k * k * (1.6 - 0.6 * k); // it gains speed, and stops at once
          if (a > 0) lean += a < ROLLS ? 0.13 * k : 0.13 * Math.exp(-(a - ROLLS) * 13) * Math.cos((a - ROLLS) * 30);
        }
        const p = queue(row, back), me = gone + j; // each one stays itself on its way up
        this.put(this.grenades, p.x, p.y, p.z, lean, me * 2.4 + row, 0.05 * (chance(me * 2 + row) - 0.5));
      }
    }
  }
  /** Away it goes, over your shoulder. */
  private poseToss(o: Toss, t: number): void {
    const a = t - o.at; if (a > 0.7) return;
    const q = route(o.s), side = q.x < 0.2 ? -1 : 1, vx = side * (11 + 3 * chance(o.link)), vz = 1.5 * chance(o.link + 1);
    this.put(o.what === 'good' ? this.grenades : o.what === 'dud' ? this.duds : this.odds[o.what % ODDS], q.x + vx * a, 0.3 + 7 * a - 9 * a * a, q.z + vz * a, a * 15, q.turn, side * a * -11);
  }

  private poseCrew(run: FeedRun, t: number, step: number): void {
    const { person: p, face, body } = this.crew, over = run.called, v = Math.min(1, run.speed / 3.8), good = run.loaded === run.total;
    this.turned += run.speed * step * 2.4; this.crank.rotation.z = this.turned;
    this.dial += ((over > 0 ? -0.22 : run.gear + (run.open ? 0 : -0.22)) - this.dial) * Math.min(1, step * 6);
    this.needle.rotation.z = 0.98 - this.dial * 0.98 + (run.open && run.gear === 2 ? 0.05 * Math.sin(t * 47) : 0);
    this.talks.value += (+this.almo(run, t) * (0.55 + 0.45 * Math.sin(t * 31) * Math.sin(t * 13)) - this.talks.value) * Math.min(1, step * 20);
    body.position.y = -CREW.table * CREW.size;
    if (over > 0.5) { if (good) { p.cheer(t, 2.72); p.head.rotation.x = 0.25; face.set(0.7, 0.2); } else { p.watch(t, 0, 0); p.head.rotation.y = 0.35 * Math.sin(t * 7); face.set(0.1, 0.8); } return; }
    if (run.waits) { p.attend(t, 0, 0); p.head.rotation.set(-0.25, 0, 0.12 * Math.sin(t * 2)); face.set(0.05, -0.5); return; }
    // Seen from the front its handle goes around the other way.
    p.crank(Math.PI - this.turned, v, t, run.time < OPENS ? 0 : 0.25 * Math.sin(t * 0.9)); face.set(0.12 + 0.6 * v * Math.abs(Math.sin(t * 3)), -0.3 + 1.2 * v, 0);
  }
  private asked = -9; private news = 0;
  /** Whether Almo is on the radio, asking. */
  private almo(run: FeedRun, t: number): boolean { const news = run.gear + +(run.filled >= ASKS); if (news !== this.news) { if (news > this.news) this.asked = t; this.news = news; } if (t < this.asked) this.asked = -9; return t - this.asked < 2.2; }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const o of [this.grenades, this.duds, this.clips, this.lights, this.crosses, ...this.odds]) { if (!o.count) this.put(o, 0, 0, 0); o.instanceMatrix.needsUpdate = true; }
    this.lid.visible = this.hooks.visible = true; this.sparks.add({ x: 0, y: 1, z: 0, life: 1 }); this.sparks.update(0.01, 0); this.run = null;
  }
}

export const board = (c: HTMLCanvasElement): T.CanvasTexture => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
/** The same as `drum`, for a shape that is written down from the top to the bottom. */
export const down = (p: [number, number][], n: number) => drum([...p].reverse(), n);
const lean = (g: T.BufferGeometry, a: number) => g.rotateZ(a);
/** One grenade, nose up: a brass case, an olive body, and a gold nose. */
function grenade(): T.BufferGeometry {
  const b = new Batch();
  b.add({ hex: 0xb9b4a4, rough: 0.3, metal: 0.8 }, drum([[0, 0], [0.33, 0], [0.35, 0.02], [0.35, 0.07], [0.315, 0.09], [0.315, 0.12], [0.34, 0.14], [0.34, 0.42], [0.33, 0.44]], 26)); b.add({ hex: 0x6c7a30, rough: 0.42, metal: 0.15 }, drum([[0.33, 0.44], [0.345, 0.46], [0.345, 0.8], [0.335, 0.86]], 26)); b.add({ hex: 0xf2c417, rough: 0.45, metal: 0.05 }, drum([[0.336, 0.855], [0.337, 0.86], [0.33, 0.93], [0.32, 0.935]], 26));
  nose(b);
  return b.build();
}
/** Its top. */
function nose(b: Batch, put = (g: T.BufferGeometry) => g): void {
  b.add({ hex: 0xf0b23e, rough: 0.27, metal: 0.72 }, put(drum([[0.322, 0.93], [0.3, 1.04], [0.24, 1.17], [0.15, 1.27], [0.1, 1.3]], 26))); b.add({ hex: 0x8a5418, rough: 0.35, metal: 0.8 }, put(drum([[0.1, 1.295], [0.1, 1.345], [0.07, TALL], [0, TALL]], 18)));
}
/** A grenade that has lost it: an open can with a spring sticking out. */
function dud(): T.BufferGeometry {
  const b = new Batch();
  b.add({ hex: 0xb9b4a4, rough: 0.3, metal: 0.8 }, drum([[0, 0], [0.33, 0], [0.35, 0.02], [0.35, 0.07], [0.315, 0.09], [0.315, 0.12], [0.34, 0.14], [0.34, 0.42], [0.33, 0.44]], 26)); b.add({ hex: 0x6c7a30, rough: 0.42, metal: 0.15 }, drum([[0.33, 0.44], [0.345, 0.46], [0.345, 0.8], [0.335, 0.86]], 26));
  b.add({ hex: 0xb9b4a4, rough: 0.35, metal: 0.8 }, drum([[0.336, 0.855], [0.337, 0.92], [0.32, 0.935], [0.285, 0.93], [0.28, 0.9]], 26)); b.add({ hex: 0x0c0d0c, rough: 1, metal: 0 }, down([[0.28, 0.93], [0.275, 0.66], [0, 0.66]].reverse() as [number, number][], 24));
  b.add({ hex: 0xd4dadb, rough: 0.25, metal: 0.85 }, bend(Array.from({ length: 34 }, (_, i) => { const a = i * 0.62, k = i / 33; return [0.12 * Math.cos(a) + 0.12 * k * k, 0.66 + 0.66 * k, 0.12 * Math.sin(a)]; }), 0.028, 5, 110));
  return b.build();
}
/** One link: a clip that is open at the back, and what holds it to the next one. */
function clip(): T.BufferGeometry {
  const b = new Batch(), steel = { hex: 0x474f53, rough: 0.35, metal: 0.8 }, band = (y: number) => { const s = new T.Shape(), a = 0.5; s.absarc(0, 0, 0.415, -Math.PI / 2 + a, Math.PI * 1.5 - a, false); s.absarc(0, 0, 0.362, Math.PI * 1.5 - a, -Math.PI / 2 + a, true); return bare(new T.ExtrudeGeometry(s, { depth: 0.13, bevelEnabled: false, curveSegments: 26 }).rotateX(-Math.PI / 2)).translate(0, y, 0); };
  b.add(steel, band(0.2), band(0.6)); b.add({ ...steel, hex: 0x6d777b }, block(0.5, 0.265, 0, 0.24, 0.09, 0.2, 0.02), block(0.5, 0.665, 0, 0.24, 0.09, 0.2, 0.02), bare(new T.CylinderGeometry(0.05, 0.05, 0.62, 10)).translate(0.5, 0.46, 0)); b.add({ hex: 0x15191a, rough: 0.8 }, drum([[0.35, 0.025], [0, 0.025]], 24));
  return b.build();
}
/** What is over a thing that does not belong there. */
const cross = (): T.BufferGeometry => { const b = new Batch(); b.add({ hex: 0xffffff }, block(0, 0, 0, 0.62, 0.15, 0.05, 0.01).rotateZ(Math.PI / 4), block(0, 0, 0, 0.62, 0.15, 0.05, 0.01).rotateZ(-Math.PI / 4)); return b.build(); };
/** What glows in a link with no grenade in it. */
const mergeRing = (): T.BufferGeometry => { const b = new Batch(); b.add({ hex: 0xffffff }, drum([[0.415, 0.735], [0.42, 0.785], [0.355, 0.785], [0.35, 0.735]], 32), drum([[0.33, 0.045], [0.17, 0.05]], 32), drum([[0.09, 0.05], [0, 0.05]], 16)); return b.build(); };
function banana(): T.BufferGeometry {
  const b = new Batch(), at = (k: number): number[] => { const a = Math.PI * (1.12 + 0.76 * k); return [0.74 * Math.cos(a), 1.62 + 0.72 * Math.sin(a), 0]; }; // it lies across the link
  b.add({ hex: 0xfff04a, rough: 0.5, metal: 0 }, bend(Array.from({ length: 9 }, (_, i) => at(0.1 + i * 0.1)), 0.2, 7, 24), ball(0.2, ...(at(0.1) as [number, number, number]), 1, 1, 1, 12), ball(0.2, ...(at(0.9) as [number, number, number]), 1, 1, 1, 12)); b.add({ hex: 0x5c3d12, rough: 0.8, metal: 0 }, rod(at(0.92), [at(1)[0] + 0.06, at(1)[1] + 0.2, 0], 0.075, 8), ball(0.12, at(0.02)[0], at(0.02)[1], 0));
  return b.build();
}
function ketchup(): T.BufferGeometry {
  const b = new Batch(); b.add({ hex: 0xd01f10, rough: 0.22, metal: 0 }, drum([[0, 0.02], [0.27, 0.02], [0.3, 0.06], [0.3, 0.72], [0.24, 0.92], [0.13, 1.05]], 26)); b.add({ hex: 0xf6f1e2, rough: 0.4, metal: 0 }, drum([[0.15, 1.03], [0.16, 1.06], [0.16, 1.2], [0.1, 1.25], [0.045, 1.5], [0, 1.52]], 20), drum([[0.3, 0.26], [0.308, 0.27], [0.308, 0.6], [0.3, 0.61]], 26)); b.add({ hex: 0x3f8f2e, rough: 0.6, metal: 0 }, ball(0.11, 0, 0.44, 0.29, 1, 1, 0.25)); return b.build();
}
function mug(): T.BufferGeometry {
  const b = new Batch(); b.add({ hex: 0xf4f2ea, rough: 0.2, metal: 0 }, drum([[0, 0.3], [0.28, 0.3], [0.33, 0.34], [0.34, 1.02], [0.31, 1.05], [0.28, 1.02], [0.28, 0.9]], 28), bend([[0.32, 0.9, 0], [0.56, 0.88, 0], [0.6, 0.62, 0], [0.5, 0.44, 0], [0.32, 0.46, 0]], 0.05, 8, 20)); b.add({ hex: 0x2b6fd0, rough: 0.3, metal: 0 }, drum([[0.336, 0.5], [0.345, 0.51], [0.348, 0.7], [0.338, 0.71]], 28)); b.add({ hex: 0x7a3c10, rough: 0.12, metal: 0 }, drum([[0.285, 0.92], [0, 0.92]], 24)); b.add({ hex: 0xf4f2ea, rough: 0.9, metal: 0 }, lean(block(0, 0, 0, 0.16, 0.2, 0.02, 0.003), 0.2).translate(-0.1, 0.8, 0.35)); return b.build();
}
