import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, instanceColor, mix, normalWorld, positionLocal, positionWorld, smoothstep, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { LIFT, type LiftRun } from '../game/lift';
import { reflections } from './bay';
import { mottle } from './daylight';
import { drum, rod } from './emplacement';
import { block } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { DIVERS } from './skies';
import { BOTH, FIST, HIPS, PONDER, SALUTE, SHOW, STAND, OUTFITS, Trooper, between, gauntlet, type Stance } from './trooper';

// The hangar, with the lift that brings a squad back up. You stand in front of it. In meters, looking toward -z,
// with the plate of the lift around zero. After the picture that Scott sent.

const FOV = 31, DEEP = 3.1; // how far down the plate starts
const HOLE = 1.52;
/** Where each of the four stands, in the order of the squad: two in front, and two half a step behind them. */
export const SPOTS: readonly [x: number, z: number, turn: number][] = [[-0.4, 0.46, 0.1], [0.45, 0.46, -0.1], [-1, -0.24, 0.24], [1.07, -0.24, -0.24]];
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };

/** The lamps, as the walls see them: where, what color, and how far they carry. */
const LAMPS: readonly [x: number, y: number, z: number, r: number, g: number, b: number, reach: number][] = [
  [-1.2, 3.7, -1.2, 4.6, 3.1, 1.6, 1.1], [1.2, 3.7, -1.2, 4.6, 3.1, 1.6, 1.1], [0, 1.35, -7.6, 2.2, 2.6, 4, 1.3], [0, 0.5, 0.3, 1.3, 1.35, 1.45, 0.8], [-2.6, 1.0, -2.6, 2.6, 1.2, 0.35, 0.6], [2.6, 1.0, -2.6, 2.6, 1.2, 0.35, 0.6], [-2.6, 1.0, 0.6, 2.2, 1, 0.3, 0.6], [2.6, 1.0, 0.6, 2.2, 1, 0.3, 0.6], [0, 4.2, 2.6, 1.7, 1.2, 0.7, 1.2],
  // On the way from the door to the steps.
  [-1.5, -0.1, 4.2, 2.6, 1.5, 0.6, 0.9], [1.5, -0.1, 4.2, 2.6, 1.5, 0.6, 0.9], [-1.5, -0.1, 6.2, 2.6, 1.5, 0.6, 0.9], [1.5, -0.1, 6.2, 2.6, 1.5, 0.6, 0.9], [0, 3.6, 5.4, 2.6, 1.9, 1.1, 1.1],
];

/** The globe on the plate: a planet in stripes, with arcs around it. Red: how bright. */
function emblem(): T.CanvasTexture {
  const N = 1024, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = N; g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.translate(N / 2, N / 2); g.fillStyle = g.strokeStyle = '#fff';
  g.save(); g.beginPath(); g.arc(0, 0, 300, 0, 7); g.clip();
  for (let y = -300; y < 300; y += 13) g.fillRect(-300, y, 600, 8.5);
  // Land: whatever is dark. Rough coasts, the same every time.
  g.fillStyle = '#000';
  const land = (points: number[][]) => { g.beginPath(); points.forEach(([x, y], i) => { const n = points[(i + 1) % points.length]; if (!i) g.moveTo(x, y); for (let k = 1; k <= 5; k++) { const q = k / 5, w = k < 5 ? 13 : 0; g.lineTo(x + (n[0] - x) * q + (chance(x + k * 3.1) - 0.5) * w, y + (n[1] - y) * q + (chance(y + k * 7.7) - 0.5) * w); } }); g.closePath(); g.fill(); };
  land([[-235, -170], [-120, -262], [10, -250], [60, -190], [20, -150], [40, -100], [-20, -60], [-40, -5], [-90, -20], [-70, 30], [-30, 52], [-60, 60], [-130, 5], [-160, -70], [-215, -95]]);
  land([[-40, 62], [40, 58], [120, 105], [138, 150], [70, 235], [40, 290], [10, 285], [0, 190], [-45, 125]]);
  land([[190, -215], [262, -150], [300, -60], [300, 60], [250, 90], [212, 30], [160, 0], [150, -60], [205, -95], [170, -150]]);
  land([[85, -275], [140, -262], [130, -225], [92, -235]]);
  g.restore(); g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 306, 0, 7); g.stroke();
  const arc = (r: number, w: number, from: number, to: number) => { g.lineWidth = w; for (const s of [0, Math.PI]) { g.beginPath(); g.arc(0, 0, r, from + s, to + s); g.stroke(); } };
  arc(352, 26, -0.92, 0.92); arc(398, 17, -0.72, 0.72); arc(434, 12, -0.5, 0.5);
  for (let i = -3; i <= 3; i++) { g.save(); g.rotate(i * 0.085); g.fillRect(-9, -404, 18, 62); g.fillRect(-9, 342, 18, 62); g.restore(); }
  g.lineWidth = 12; for (const s of [-1, 1]) for (const v of [-1, 1]) { g.beginPath(); g.moveTo(s * 262, v * 330); g.lineTo(s * 330, v * 392); g.stroke(); }
  const t = new T.CanvasTexture(c); t.anisotropy = 8; return t;
}

/** A cape on a rail: gathered at the top, folds all the way down, and a hem that has seen a war. Faces +z, hangs from zero. */
function drape(wide: number, long: number, seed: number): T.BufferGeometry {
  const N = 30, M = 7, p = (i: number, j: number) => { const u = i / N, v = j / M, f = Math.sin(u * 21 + seed + v * 0.8) * 0.6 + Math.sin(u * 37 + seed * 2.3) * 0.3; return [(u - 0.5) * wide * (0.86 + 0.14 * v), -v * long * (1 + 0.05 * f - (j === M ? 0.12 * chance(i * 3 + seed) : 0)), f * 0.03 * (0.5 + v)]; }, out: number[] = [], normals: number[] = [];
  const n = (i: number, j: number) => { const a = p(Math.max(0, i - 1), j), b = p(Math.min(N, i + 1), j), x = b[0] - a[0], z = b[2] - a[2], l = Math.hypot(x, z); return [-z / l, 0, x / l]; };
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) { out.push(...p(i + a, j + b)); normals.push(...n(i + a, j + b)); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(out), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(normals), 3)); return g;
}

/** The squad comes home. */
export class Homecoming {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 0.3, 60);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 0.3, 60);
  /** Page pixels taken by what is written. */
  clear = { top: 60, bottom: 190 };
  private size = { w: 1, h: 1 };
  private wind = uniform(0); private gust = uniform(0.35);
  private shine = uniform(1); private back = uniform(1); private fog = uniform(0);
  private lift = new T.Group();
  private all = new Map<string, Trooper>();
  private squad: { who: Trooper; name: string; from: Stance; to: Stance; at: number; speed: number; look: number }[] = [];
  private spin = new T.Group();
  private warn: T.Mesh[] = [];
  private puffs: { m: T.Mesh; seed: number }[] = [];
  private glow = new T.PointLight(0xdfe8ff, 0, 6, 1.6);
  private spots: T.SpotLight[] = [];
  private coat = coating(true); private plain = coating(false);
  private run: LiftRun | null = null;
  private last = 0;
  private eye = new T.Vector3(); private to = new T.Vector3();
  private settled = false;
  private aims: { c: T.PerspectiveCamera; far: number; slide: number; near: number }[] = [];

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x060708); scene.fog = new T.Fog(0x0d0c10, 9, 26);
    scene.environment = reflections(); scene.environmentIntensity = 0.2;
    scene.add(new T.HemisphereLight(0x9a8f80, 0x5a5046, 0.24));
    // Two warm lamps over their heads, a cold one behind them, and enough from where you stand to see their faces.
    for (const s of [-1, 1]) {
      const l = new T.SpotLight(0xffd9a8, 60, 9, 0.62, 0.7, 1.7); l.position.set(s * 1.25, 4.3, 1.5); l.target.position.set(s * -0.1, 0.9, 0); this.spots.push(l); scene.add(l, l.target);
    }
    const [key] = this.spots; key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.018; key.shadow.radius = 2.5; key.shadow.camera.near = 1.5; key.shadow.camera.far = 8;
    const cold = new T.SpotLight(0xa9c4ff, 46, 12, 0.25, 0.8, 1.7); cold.position.set(0, 1.75, -6.5); cold.target.position.set(0, 1.72, 0);
    const front = new T.DirectionalLight(0xffe4c4, 0.62); front.position.set(-2.2, 2.4, 6);
    this.glow.position.set(0, 0.55, 0.9); this.lift.add(this.glow);
    scene.add(cold, cold.target, front, this.lift);
    this.build(); this.buildLift(); this.buildAir(); this.buildArm();
  }

  private lit = (p: T.Vector3, n: T.Vector3, out: T.Color): void => {
    out.setRGB(0.014, 0.0125, 0.011);
    for (const [x, y, z, r, g, b, reach] of LAMPS) {
      const dx = x - p.x, dy = y - p.y, dz = z - p.z, d = Math.max(0.35, Math.hypot(dx, dy, dz)), k = (Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / d) * 0.85 + 0.15) / (1 + (d / reach) ** 2) * 0.3;
      out.r += r * k; out.g += g * k; out.b += b * k;
    }
    const low = p.y < -0.3 && p.z < 2.6 ? Math.exp((p.y + 0.3) * 0.9) : 1; out.multiplyScalar(low);
  };

  private build(): void {
    const b = new Batch(), { scene } = this, box = (x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0.012) => block(x, y, z, w, h, d, bevel), two = (f: (s: number) => T.BufferGeometry[]) => [...f(1), ...f(-1)];
    const wall: Coat = { hex: 0x3b3832, rough: 0.62, metal: 0.4, tile: 'wall', scale: 0.8 }, dark: Coat = { hex: 0x1d1e1f, rough: 0.55, metal: 0.5, scale: 0.7 }, beam: Coat = { hex: 0x57503f, rough: 0.55, metal: 0.45, scale: 0.6 }, steel: Coat = { hex: 0x7c8080, rough: 0.35, metal: 0.8, worn: 0.4, scale: 0.6 }, pipe: Coat = { hex: 0x6d675a, rough: 0.45, metal: 0.55, scale: 0.6 };
    const lamp = (hex: number, glow: number): Coat => ({ hex, glow, rough: 0.5 });
    // The floor, with a round hole in it, and the steps down to where you are.
    const hole = new T.Shape(); hole.moveTo(-5, -9); hole.lineTo(5, -9); hole.lineTo(5, 2.05); hole.lineTo(-5, 2.05); hole.closePath(); const o = new T.Path(); o.absarc(0, 0, HOLE, 0, Math.PI * 2, true); hole.holes.push(o);
    const floor = new T.ExtrudeGeometry(hole, { depth: 0.14, bevelEnabled: false, curveSegments: 48 }).rotateX(Math.PI / 2); // up is -z of the shape
    b.add({ hex: 0x2c2822, rough: 0.55, metal: 0.45, tile: 'floor', scale: 0.7 }, floor);
    b.add({ hex: 0x15140f, rough: 0.6, tile: 'hazard', scale: 0.28 }, box(0, 0.006, 2.0, 5, 0.02, 0.1, 0.004), box(0, -0.214, 2.46, 5.6, 0.02, 0.1, 0.004));
    b.add({ hex: 0x3a352c, rough: 0.55, metal: 0.45, scale: 0.6 }, box(0, -0.12, 2.1, 5.4, 0.23, 0.1), box(0, -0.34, 2.53, 6.4, 0.24, 0.06));
    for (let i = -5; i <= 5; i++) { b.add(dark, box(i * 0.46, -0.12, 2.152, 0.36, 0.13, 0.012, 0.004), box(i * 0.46 + 0.23, -0.35, 2.562, 0.36, 0.13, 0.012, 0.004)); b.add(steel, ...[-1, 0, 1].map((k) => box(i * 0.46, -0.12 + k * 0.034, 2.158, 0.34, 0.008, 0.012, 0.002)), ...[-1, 0, 1].map((k) => box(i * 0.46 + 0.23, -0.35 + k * 0.034, 2.568, 0.34, 0.008, 0.012, 0.002))); } b.add({ hex: 0x2c2822, rough: 0.6, metal: 0.4, tile: 'floor', scale: 0.7 }, box(0, -0.235, 2.32, 5.4, 0.03, 0.42)); b.add({ hex: 0x4a443a, rough: 0.6, metal: 0.4, tile: 'grate', scale: 0.4 }, box(0, -0.47, 6.3, 9, 0.04, 7.5)); b.add(lamp(0xffb45e, 1.5), ...two((s) => Array.from({ length: 6 }, (_, i) => box(s * 1.5, -0.435, 3.3 + i * 0.72, 0.045, 0.02, 0.4, 0.004)))); b.add({ hex: 0x15140f, rough: 0.6, tile: 'hazard', scale: 0.3 }, box(0, -0.43, 7.4, 5.2, 0.03, 0.16, 0.004));
    b.add(steel, drum([[HOLE + 0.1, 0.0], [HOLE + 0.1, 0.02], [HOLE + 0.02, 0.022], [HOLE + 0.02, -0.12]], 72), drum([[HOLE + 0.32, 0], [HOLE + 0.32, 0.012], [HOLE + 0.27, 0.012], [HOLE + 0.27, 0]], 72));
    // The shaft, with lamps all the way down.
    const inside = (r: number, y0: number, y1: number) => new T.CylinderGeometry(r, r, y1 - y0, 48, 1, true).translate(0, (y0 + y1) / 2, 0).scale(-1, 1, 1);
    const turnIn = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, n = q.attributes.normal; for (let i = 0; i < p.count; i += 3) { const a = [p.getX(i), p.getY(i), p.getZ(i)], c = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)]; p.setXYZ(i, c[0], c[1], c[2]); p.setXYZ(i + 1, a[0], a[1], a[2]); } for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); n.setXYZ(i, -x / r, 0, -z / r); } return q; };
    b.add({ ...wall, tile: 'ribs', scale: 0.5 }, turnIn(inside(HOLE + 0.03, -4.6, -0.1)));
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283 + 0.3; b.add(steel, box(0, -2.2, 0, 0.07, 4.2, 0.05).translate(0, 0, -HOLE).rotateY(a)); for (let k = 0; k < 4; k++) b.add(lamp(0xffb45e, 1.6), box(0, -0.7 - k * 1, 0.04, 0.05, 0.22, 0.03, 0.004).translate(0.16, 0, -HOLE).rotateY(a)); }

    // Walls that lean in over you, on frames. The slope is where the capes hang to dry.
    const IN = 0.52, slope = (s: number, z: number, w: number, d: number, off: number, along: number, h: number) => box(0, along, 0, w, h, d).rotateZ(s * IN).translate(s * (3.02 - off * Math.cos(IN)), 1.35 - off * Math.sin(IN), z);
    b.add(wall, ...two((s) => [box(s * 3.1, 0.45, -0.3, 0.1, 1.9, 17.6), slope(s, -0.3, 0.08, 17.6, 0, 1.9, 3.8)]));
    b.add(dark, box(0, 4.85, -0.3, 3, 0.1, 17.6));
    for (let i = -3; i < 10; i++) {
      const z = 3.4 - i * 1.2;
      b.add(beam, ...two((s) => [box(s * 2.96, 0.62, z, 0.2, 1.5, 0.22, 0.02), slope(s, z, 0.24, 0.2, 0.12, 1.9, 3.9)])); b.add(steel, ...two((s) => [slope(s, z, 0.05, 0.24, 0.25, 1.9, 3.7)]));
      if (i < 9) {
        b.add(pipe, ...two((s) => [slope(s, z - 0.6, 0.07, 1.0, 0.24, 2.05, 0.06), slope(s, z - 0.6, 0.07, 1.0, 0.24, 3.05, 0.06)]));
        for (const s of [1, -1]) for (const up of [0, 1]) for (const k of [0, 1]) { const q = chance(i * 13 + k * 5 + up * 31 + s), deep = q < 0.12 ? 0x2c2a26 : [0x64100c, 0x7a1611, 0x4a0d0b][Math.floor(q * 3)]; b.add({ hex: deep, rough: 0.95, metal: 0, tile: 'cloth', scale: 0.2 }, drape(0.44 + 0.06 * q, 0.8 + 0.12 * q, i * 7 + k * 3 + up + s).rotateY(-s * Math.PI / 2).translate(-s * 0.27, 2.02 + up, z - 0.36 - k * 0.48).rotateZ(s * IN).translate(s * 3.02, 1.35, 0)); }
        b.add(lamp(0xffa040, 3.6), ...two((s) => [slope(s, z - 0.6, 0.03, 0.16, 0.3, 1.08, 0.035)]));
      }
      if (i % 2 === 0) b.add(lamp(0xffa040, 3.2), ...two((s) => [box(s * 2.84, 0.95, z, 0.03, 0.07, 0.05, 0.004), box(s * 2.84, 0.95, z + 0.09, 0.03, 0.07, 0.05, 0.004)]));
      b.add(dark, ...two((s) => [box(s * 2.93, 1.45, z - 0.6, 0.18, 0.12, 1)]));
    }
    // The rail in the ceiling, with a rib on each side for every half meter, and what runs along it.
    b.add(dark, box(0, 4.42, -2.3, 0.46, 0.5, 13.6)); b.add(beam, ...two((s) => [box(s * 0.36, 4.3, -2.3, 0.1, 0.6, 13.6, 0.02), box(s * 0.46, 4.04, -2.3, 0.26, 0.05, 13.6)]), box(0, 4.13, -2.3, 0.09, 0.05, 13.6)); b.add(steel, ...two((s) => [rod([s * 0.13, 4.12, 4], [s * 0.13, 4.12, -8.6], 0.032, 10), rod([s * 0.72, 4.2, 4], [s * 0.72, 4.2, -8.6], 0.05, 12), rod([s * 0.86, 4.3, 4], [s * 0.86, 4.3, -8.6], 0.032, 10)]));
    for (let i = 0; i < 30; i++) { const z = 4 - i * 0.43; b.add({ hex: 0x7a5c2c, rough: 0.5, metal: 0.45, scale: 0.5 }, ...two((s) => [box(s * 0.27, 4.12, z, 0.12, 0.09, 0.15, 0.02), box(s * 0.47, 4.17, z, 0.2, 0.2, 0.06, 0.02)])); }
    // Railings, out to both sides.
    for (const s of [1, -1]) {
      const bars: T.BufferGeometry[] = [], q: Coat = { hex: 0x7d7564, rough: 0.42, metal: 0.55, scale: 0.4 };
      for (const z of [1.7, 0.3, -1.1, -2.5]) { bars.push(rod([s * 1.98, 0, z], [s * 1.98, 1.02, z], 0.03, 12), box(s * 1.98, 0.02, z, 0.13, 0.04, 0.13)); if (z > -2) bars.push(rod([s * 1.98, 0.06, z], [s * 1.98, 0.98, z - 1.4], 0.017, 8)); }
      for (const y of [1.02, 0.56]) bars.push(rod([s * 1.98, y, 1.7], [s * 1.98, y, -2.5], 0.028, 12), rod([s * 1.98, y, 1.7], [s * 2.9, y, 1.7], 0.028, 12));
      bars.push(rod([s * 2.88, 0, 1.7], [s * 2.88, 1.02, 1.7], 0.03, 12), rod([s * 2.86, 0.06, 1.7], [s * 2, 0.98, 1.7], 0.017, 8)); b.add(q, ...bars);
      b.add({ hex: 0x15140f, rough: 0.5, tile: 'hazard', scale: 0.2 }, box(s * 1.98, 0.5, 1.7, 0.09, 0.3, 0.09, 0.006));
      // Crates and a cart, so that somebody works here.
      b.add({ hex: 0x4d5238, rough: 0.6, metal: 0.25, tile: 'wall', scale: 0.4 }, box(s * 2.45, 0.24, -2.2 - s * 0.3, 0.6, 0.46, 0.8, 0.03), box(s * 2.5, 0.63, -2.3 - s * 0.3, 0.5, 0.3, 0.6, 0.03)); b.add({ hex: 0xd8a51f, rough: 0.5 }, box(s * 2.45, 0.3, -1.79 - s * 0.3, 0.3, 0.05, 0.02, 0.003));
    }
    // Behind the lift you look past two gates and more railing, down the hangar.
    for (const s of [1, -1]) {
      const q: Coat = { hex: 0x5f594c, rough: 0.42, metal: 0.55, scale: 0.4 }, bars: T.BufferGeometry[] = [];
      for (const y of [1.0, 0.54]) bars.push(rod([s * 0.62, y, -1.9], [s * 1.9, y, -1.9], 0.026, 10), rod([s * 1.0, y, -3.2], [s * 1.0, y, -7.6], 0.024, 8));
      for (const x of [0.62, 1.26, 1.9]) bars.push(rod([s * x, 0, -1.9], [s * x, 1, -1.9], 0.028, 10)); bars.push(rod([s * 0.62, 0.06, -1.9], [s * 1.26, 0.95, -1.9], 0.015, 8), rod([s * 1.26, 0.06, -1.9], [s * 1.9, 0.95, -1.9], 0.015, 8));
      for (let i = 0; i < 5; i++) { const z = -3.2 - i * 1.1; bars.push(rod([s, 0, z], [s, 1, z], 0.026, 8)); if (i < 4) bars.push(rod([s, 0.06, z], [s, 0.95, z - 1.1], 0.014, 6)); }
      b.add(q, ...bars);
      // Struts across the slope, and a frame with a lamp in it halfway.
      b.add({ hex: 0x3f3a30, rough: 0.5, metal: 0.5, scale: 0.5 }, box(s * 1.72, 1.6, -4.6, 0.2, 3.2, 0.26, 0.03), rod([s * 1.72, 2.6, -4.6], [s * 0.5, 4.1, -4.6], 0.08, 10), rod([s * 1.72, 1.4, -4.6], [s * 2.6, 0.1, -4.6], 0.06, 10));
      b.add({ hex: 0x15140f, rough: 0.5, tile: 'hazard', scale: 0.2 }, box(s * 1.72, 0.9, -4.455, 0.16, 0.9, 0.03, 0.004)); b.add(lamp(0xffa040, 3.4), box(s * 1.72, 2.1, -4.455, 0.07, 0.14, 0.03, 0.004));
    }
    // The far end: a wall with the door that a Pelican sits behind, a gate in front of it, and fans above.
    const Z = -8.4, gate: Coat = { hex: 0x41464c, rough: 0.5, metal: 0.55, scale: 0.6 };
    const back = new T.Shape(); back.moveTo(-3.2, 0); back.lineTo(3.2, 0); back.lineTo(3.2, 1.4); back.lineTo(1.2, 4.9); back.lineTo(-1.2, 4.9); back.lineTo(-3.2, 1.4); back.closePath(); const door = new T.Path(); door.absarc(0, 1.45, 0.86, 0, Math.PI * 2, true); back.holes.push(door);
    b.add(wall, new T.ExtrudeGeometry(back, { depth: 0.2, bevelEnabled: false, curveSegments: 40 }).translate(0, 0, Z - 0.2));
    b.add(gate, ...two((s) => [box(s * 1.05, 1.5, Z + 0.1, 0.3, 3, 0.35, 0.03), box(s * 1.5, 0.9, Z + 0.06, 0.4, 1.8, 0.2, 0.03)]), box(0, 2.86, Z + 0.1, 2.3, 0.35, 0.4, 0.04)); b.add(beam, box(0, 3.3, Z + 0.3, 0.72, 0.62, 0.5, 0.05), box(0, 3.06, Z + 0.58, 0.5, 0.2, 0.2, 0.03), ...two((s) => [box(s * 0.26, 3.34, Z + 0.58, 0.12, 0.36, 0.12, 0.02)])); b.add({ hex: 0xd8a51f, rough: 0.5 }, box(0, 3.4, Z + 0.56, 0.24, 0.12, 0.04, 0.01));
    for (const s of [1, -1]) { // fans
      const at = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2).translate(s * 0.86, 3.4, Z + 0.24); b.add(steel, at(drum([[0.36, 0], [0.36, 0.14], [0.31, 0.16], [0.29, 0.04], [0, 0.04]], 36))); b.add(dark, at(drum([[0.09, 0.03], [0.09, 0.12], [0, 0.13]], 20)));
      for (let i = 0; i < 14; i++) b.add(dark, at(box(0.19, 0.07, 0, 0.2, 0.012, 0.055, 0.002).rotateX(0.6).rotateY((i / 14) * 6.283)));
      b.add(lamp(0xfff0d8, 4), box(s * 1.22, 3.92, -0.6, 0.34, 0.03, 0.16, 0.006), box(s * 1.9, 2.86, Z + 0.08, 0.5, 0.05, 0.05, 0.006)); b.add(dark, box(s * 1.22, 3.98, -0.6, 0.44, 0.1, 0.24, 0.02), rod([s * 1.25, 4.0, 1.5], [s * 0.8, 4.4, 1.5], 0.03, 8)); // what the light comes out of
      b.add(dark, drum([[0.16, 0], [0.12, 0.16], [0.05, 0.22], [0, 0.22]], 24).rotateZ(-s * 0.16).translate(s * 1.25, 4.28, 1.5));
      b.add(lamp(0xffe2b4, 9), drum([[0, 0], [0.13, 0]], 20).rotateX(Math.PI).rotateZ(-s * 0.16).translate(s * 1.25, 4.275, 1.5));
    }
    const room = new T.Mesh(b.build(undefined, this.lit), this.coat); room.receiveShadow = true; scene.add(room);

    // Behind the round door: a wheel with teeth, and all the light of the hangar bay.
    const w = new Batch(), ring: Coat = { hex: 0x5a626b, rough: 0.35, metal: 0.8, scale: 0.4 }, facing = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2);
    w.add(ring, facing(drum([[0.5, 0], [0.5, 0.12], [0.78, 0.12], [0.8, 0.06], [0.8, -0.05], [0.5, 0]], 64))); for (let i = 0; i < 20; i++) w.add(ring, box(0, 0.84, 0.04, 0.13, 0.12, 0.12, 0.012).rotateZ((i / 20) * 6.283)); for (let i = 0; i < 10; i++) w.add({ hex: 0x23272c, rough: 0.5, metal: 0.5 }, facing(drum([[0.045, 0.11], [0.045, 0.145], [0, 0.145]], 12)).translate(0, 0.65, 0).rotateZ((i / 10) * 6.283));
    for (let i = 0; i < 3; i++) w.add(ring, box(0, 0.36, 0, 0.09, 0.36, 0.08, 0.01).rotateZ((i / 3) * 6.283)); w.add(ring, facing(drum([[0.17, -0.03], [0.17, 0.08], [0.1, 0.1], [0.1, -0.03]], 32)));
    const wheel = new T.Mesh(w.build(undefined, (p, n, out) => out.setRGB(0.3 + n.z * 0.12, 0.4 + n.z * 0.14, 0.62 + n.z * 0.18)), this.coat); this.spin.add(wheel); this.spin.position.set(0, 1.45, Z + 0.02); scene.add(this.spin);
    const bright = new T.MeshBasicNodeMaterial(); bright.colorNode = Fn(() => { const r = uv().sub(0.5).length().mul(2); return mix(vec3(2.6, 3, 4), vec3(0.22, 0.32, 0.7), smoothstep(0, 0.9, r)).mul(this.back); })();
    const sun = new T.Mesh(new T.CircleGeometry(0.88, 40), bright); sun.position.set(0, 1.45, Z - 0.16); scene.add(sun);
    // Two lamps that turn while the lift moves.
    const alarm = new T.MeshBasicNodeMaterial(), on = attribute('side', 'float') as unknown as T.Node<'float'>; alarm.colorNode = mix(vec3(0.16, 0.05, 0.008), vec3(5, 1.7, 0.2), this.fog.mul(smoothstep(0.1, 0.9, time.mul(6.6).add(on.mul(Math.PI)).sin())));
    for (const s of [1, -1]) { const g = drum([[0.055, 0], [0.055, 0.09], [0.03, 0.12], [0, 0.125]], 18).translate(s * 1.98, 1.06, 1.7); g.setAttribute('side', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(s > 0 ? 1 : 0), 1)); const m = new T.Mesh(g, alarm); this.warn.push(m); scene.add(m); }
  }

  private buildLift(): void {
    const b = new Batch(), R = HOLE - 0.02, steel: Coat = { hex: 0x6f7270, rough: 0.4, metal: 0.7, worn: 0.4, scale: 0.6 }, { lift } = this;
    b.add({ hex: 0x4a463d, rough: 0.45, metal: 0.55, tile: 'floor', scale: 0.55 }, drum([[R, -0.12], [R, -0.012], [R - 0.012, 0], [0, 0]], 72)); b.add(steel, drum([[1.26, 0], [1.26, 0.008], [1.215, 0.008], [1.215, 0]], 72), drum([[R, 0], [R - 0.01, 0.009], [R - 0.06, 0.009], [R - 0.07, 0]], 72));
    b.add({ hex: 0x2a2b2b, rough: 0.6, metal: 0.4 }, drum([[0.5, -4], [0.5, -0.5], [1.1, -0.12], [R, -0.12]], 32)); b.add(steel, ...Array.from({ length: 24 }, (_, i) => block(0, 0.004, 1.37, 0.1, 0.012, 0.05, 0.003).rotateY((i / 24) * 6.283)));
    const m = new T.Mesh(b.build(), this.plain); m.receiveShadow = m.castShadow = true; lift.add(m);
    // The light in the plate. Boots leave no mark on it, soot does.
    const map = emblem(), lamp = new T.MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 }), on = texture(map, uv()).r; lamp.colorNode = mix(vec3(0.09, 0.086, 0.078), vec3(0.42, 0.43, 0.46), on);
    lamp.emissiveNode = vec3(0.72, 0.76, 0.84).mul(on).mul(this.shine).mul(texture(mottle, uv().mul(1.7)).r.mul(0.5).add(0.72));
    const face = new T.Mesh(new T.CircleGeometry(1.2, 64).rotateX(-Math.PI / 2), lamp); face.position.y = 0.0045; face.receiveShadow = true; lift.add(face);
  }

  /** Your own right arm, for the salute you give back: the dark sleeve of the bridge crew, and a glove. It hangs in front of the camera. */
  private arm = new T.Group();
  private buildArm(): void {
    const b = new Batch(), cloth: Coat = { hex: 0x5b6672, rough: 0.92, metal: 0, tile: 'cloth', scale: 0.1 }, piping: Coat = { hex: 0xf0b820, rough: 0.55 }, hem: Coat = { hex: 0x2a2c30, rough: 0.8 };
    gauntlet(b, piping); b.add(hem, drum([[0.03, 0.006], [0.0415, 0.008], [0.0432, 0.013], [0.0425, 0.02]], 32));
    b.add(cloth, drum([[0.03, 0.012], [0.041, 0.016], [0.043, 0.03], [0.044, 0.075], [0.0425, 0.079], [0.046, 0.14], [0.051, 0.21], [0.056, 0.3], [0.06, 0.4], [0.06, 0.6]], 32));
    for (const y of [0.036, 0.064]) b.add(piping, drum([[0.0435, y], [0.0458, y + 0.001], [0.0459, y + 0.008], [0.0437, y + 0.009]], 32));
    const m = new T.Mesh(b.build(), this.plain); m.rotation.set(Math.PI, 0, 0); this.arm.add(m); this.arm.visible = false; this.scene.add(this.arm); // it was made hanging, and it stands up
  }

  /** Light you can see in the air, dust in it, and steam from the brakes. */
  private buildAir(): void {
    const { scene } = this, shaft = (power: T.Node<'float'>, tone: T.Node<'vec3'>) => { const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }); const slant = normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs(), smoke = texture(mottle, vec2(positionWorld.x.mul(0.35).add(time.mul(0.012)), positionWorld.y.mul(0.22).sub(time.mul(0.01)))).r.mul(0.9).add(0.35); m.colorNode = tone.mul(slant.pow(2.2)).mul(power).mul(smoke); return m; };
    const cone = shaft(smoothstep(0, 0.95, uv().y).pow(1.6).mul(0.075), vec3(1, 0.78, 0.5));
    for (const s of [-1, 1]) { const g = new T.CylinderGeometry(0.12, 1.15, 4.1, 40, 1, true).translate(0, -2.05, 0).rotateZ(-s * 0.3), m = new T.Mesh(g, cone); m.position.set(s * 1.25, 4.25, 1.5 - 0.2); m.rotation.x = 0.32; m.renderOrder = 3; scene.add(m); }
    // From the door behind them, and out of the shaft while the plate is down there.
    const halo = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), d = uv().sub(0.5).length().mul(2); halo.colorNode = vec3(0.34, 0.46, 0.9).mul(smoothstep(1, 0, d).pow(2.4)).mul(0.13).mul(this.back); const h = new T.Mesh(new T.PlaneGeometry(6.4, 5.4), halo); h.position.set(0, 1.5, -6.6); h.renderOrder = 2; scene.add(h);
    const rise = shaft(smoothstep(0.98, 0.1, uv().y).pow(1.5).mul(smoothstep(0, 0.3, uv().y)).mul(0.22).mul(this.fog), vec3(0.75, 0.85, 1)); const up = new T.Mesh(new T.CylinderGeometry(1.75, 1.3, 2.6, 48, 1, true).translate(0, 1.3, 0), rise); up.renderOrder = 3; scene.add(up);
    const speck = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }); speck.colorNode = instanceColor.mul(smoothstep(1, 0.1, uv().sub(0.5).length().mul(2)));
    const N = 70, dust = new T.InstancedMesh(new T.PlaneGeometry(1, 1), speck, N), at = new T.Matrix4(), hue = new T.Color(); for (let i = 0; i < N; i++) { const s = 0.007 + 0.013 * chance(i + 0.2), v = 0.2 + 0.7 * chance(i * 3.3); dust.setMatrixAt(i, at.makeScale(s, s, s).setPosition((chance(i) - 0.5) * 3.4, chance(i + 0.5) * 3.8, (chance(i + 0.8) - 0.5) * 3.4 + 0.5)); dust.setColorAt(i, hue.setRGB(v, v * 0.82, v * 0.6)); }
    speck.positionNode = positionLocal.add(vec3(time.mul(0.21).add(instanceColor.r.mul(60)).sin().mul(0.16), time.mul(0.16).add(instanceColor.r.mul(90)).sin().mul(0.2), 0)); dust.frustumCulled = false; dust.renderOrder = 4; scene.add(dust);
    for (let i = 0; i < 12; i++) {
      const seen = uniform(0), age = uniform(0), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), n = texture(mottle, uv().mul(0.42).add(vec2(i * 0.17, age.mul(-0.06)))), r = uv().sub(0.5).length().mul(2); m.colorNode = vec3(0.42, 0.44, 0.48).mul(n.g.mul(0.5).add(0.6)); m.opacityNode = smoothstep(1, 0.1, r).mul(smoothstep(0.25, 0.75, n.r.add(n.g).mul(0.62))).mul(seen);
      const p = new T.Mesh(new T.PlaneGeometry(1, 1), m); p.userData = { seen, age }; p.visible = false; p.renderOrder = 5; scene.add(p); this.puffs.push({ m: p, seed: i });
    }
  }

  /** Each of them is made when they come home, unless they did last time. */
  private trooper(name: string, i: number): Trooper {
    let made = this.all.get(name);
    if (!made) { made = new Trooper(name, this.wind, this.gust, Object.keys(OUTFITS).indexOf(name)); this.all.set(name, made); this.lift.add(made.body); }
    made.dress(DIVERS[i]);
    return made;
  }

  /** Gets one of them ready before the others, because each takes a moment to make. */
  enlist(run: LiftRun, i: number): void { this.trooper(run.squad[i], i); }

  /** How you are looking at it now, for the bridge camera to arrive with. */
  get gaze(): { pitch: number; focal: number } { return { pitch: this.camera.rotation.x, focal: this.size.h / 2 / Math.tan((this.camera.fov * Math.PI) / 360) }; }
  /** What you see from the bridge, through the door behind your seat. */
  readonly doorCamera = new T.PerspectiveCamera(FOV, 1, 0.3, 60);
  /** Puts the door camera where the bridge camera is. This place lies behind the bridge, so it is turned around, and `ledge` is the bridge's name for where you end up. */
  lookFrom(eye: T.PerspectiveCamera, ledge: { y: number; z: number }): void {
    const c = this.doorCamera, p = eye.position, own = this.camera.position;
    c.position.set(own.x - p.x, own.y + p.y - ledge.y, own.z + ledge.z - p.z);
    c.quaternion.setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI).multiply(eye.quaternion);
    c.fov = eye.fov; c.aspect = eye.aspect; c.view = eye.view ? { ...eye.view } : null;
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.35, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.94, 0]] as const).map(([c, a, share, slide]) => { c.aspect = a; c.updateProjectionMatrix(); return { c, far: Math.max(2.5 / 2 / (half * share), 2.62 / 2 / (half * a)), near: Math.max(1.02 / 2 / (half * share), 0.98 / 2 / (half * a)), slide }; });
    this.settled = false;
  }
  /** Where something is on the page. */
  private toPage(v: T.Vector3): { x: number; y: number } { v.project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** Where the name of one of them goes, just over the helmet. */
  over(i: number): { x: number; y: number } { return this.toPage(this.squad[i].who.face(new T.Vector3()).add(new T.Vector3(0, 0.24, 0))); }
  /** Who is under a finger. */
  under(px: number, py: number): number | null {
    let best: number | null = null, off = Infinity;
    this.squad.forEach(({ who }, i) => { const top = who.face(new T.Vector3()), low = top.clone(); low.y -= 1.5; const a = this.toPage(top.clone()), b = this.toPage(low), tall = b.y - a.y, dx = Math.abs(px - a.x) / tall; if (py > a.y - tall * 0.2 && py < b.y + tall * 0.1 && dx < 0.26 && dx < off) { best = i; off = dx; } });
    return best;
  }

  update(run: LiftRun, dt: number, still: boolean): void {
    const t = run.time, { lift } = this;
    if (run !== this.run) {
      this.run = run; this.last = t; this.settled = false;
      for (const [name, who] of this.all) if (!run.squad.includes(name)) { who.dispose(); this.all.delete(name); } // four of them are enough to keep
      this.squad = run.squad.map((name, i) => { const who = this.trooper(name, i), from = [STAND, HIPS, STAND, STAND][i]; who.soot.value = run.fresh.includes(name) ? 0 : 0.62 + 0.16 * chance(i + run.seed % 13); return { who, name, from, to: from, at: -9, speed: 1, look: 0 }; });
    }
    const step = Math.min(0.2, Math.max(0, t - this.last)); this.last = t;
    const y = -DEEP * (1 - run.height), moving = smooth(LIFT.still - 0.6, LIFT.still, t) * smooth(LIFT.still + LIFT.rise + 0.5, LIFT.still + LIFT.rise - 0.1, t), knock = t - LIFT.still - LIFT.rise;
    lift.position.y = y + (knock > 0 && !still ? 0.016 * Math.exp(-knock * 7) * Math.sin(knock * 34) : moving && !still ? 0.0025 * Math.sin(t * 47) * moving : 0);
    this.fog.value = Math.max(0, 1 - run.height) * smooth(0, 0.5, t) + 0.25 * moving; for (const m of this.warn) m.visible = true;
    this.wind.value += step * 1.5; this.gust.value = 0.22 + 0.4 * moving; this.spin.rotation.z += step * (0.12 + 0.75 * moving);
    this.shine.value = still ? 1 : 1 - 0.06 * Math.max(0, Math.sin(t * 3)) * moving; this.glow.intensity = 0.7;
    this.poseAll(run, t, dt, still);
    this.steam(knock, still);
    this.film(run, step, still);
  }

  private act(i: number, to: Stance, t: number, speed = 2.6): void { const s = this.squad[i]; if (s.to === to) return; s.from = this.now(i, t); s.to = to; s.at = t; s.speed = speed; }
  private now(i: number, t: number): Stance { const { from, to, at, speed } = this.squad[i]; return between(from, to, smooth(0, 1, (t - at) * speed)); }

  private poseAll(run: LiftRun, t: number, dt: number, still: boolean): void {
    const { squad, lift } = this, tale = run.tale, who = tale ? squad.findIndex((s) => s.name === tale.diver) : -1, since = t - run.since, poked = run.poked && t < run.poked.at + 1.5 ? run.poked.i : -1, k = 1 - Math.exp(-dt * 5);
    squad.forEach((s, i) => {
      const rest = [STAND, HIPS, STAND, STAND][i], show = tale?.about === 'down' || tale?.about === 'frank' ? PONDER : i % 2 ? SHOW : BOTH;
      if (run.ended) { const d = t - run.salutedAt; if (d > 0.12 * chance(i + 7)) this.act(i, d < 1.75 ? SALUTE : FIST, t, 4.2); }
      else if (i === poked) this.act(i, SALUTE, t, 5);
      else if (i === who) this.act(i, since < 0.25 ? rest : since % 2.8 < 2 ? show : i % 2 ? BOTH : SHOW, t, 2.4);
      else this.act(i, rest, t, 2);
      const p = this.now(i, t), breath = still ? 0 : Math.sin(t * 1.5 + i * 1.9), sway = still ? 0 : Math.sin(t * 0.53 + i * 2.3), talk = i === who && !still && since > 0.2 && since < 4 ? Math.sin(t * 8.2) * Math.sin(t * 2.9) : 0, bounce = run.ended && !still ? Math.max(0, smooth(1.9, 2.3, t - run.salutedAt)) * Math.abs(Math.sin(t * 7 + i)) : 0;
      // They look at whoever talks, and otherwise at you.
      const aim = who >= 0 && i !== who && !run.ended ? Math.max(-0.6, Math.min(0.6, Math.atan2(SPOTS[who][0] - SPOTS[i][0], 1.7))) * (0.8 + 0.2 * sway) : -SPOTS[i][2] * 0.7 - Math.atan2(SPOTS[i][0] - this.eye.x, 6) * 0.9 + (run.up ? 0 : 0.18 * sway);
      s.look += (aim - s.look) * k;
      const nod = i !== who && who >= 0 && !still ? 0.05 * Math.max(0, Math.sin(t * 2.3 + i * 2)) : 0;
      s.who.pose({ ...p, sink: p.sink + 0.004 * breath + 0.05 * bounce, shift: p.shift + 0.012 * sway, tilt: p.tilt - 0.02 * sway * (p.sink ? 1 : 0), chest: [p.chest[0] + 0.012 * breath + 0.03 * talk, p.chest[1] + 0.02 * sway, p.chest[2] + 0.015 * sway], head: [p.head[0] + 0.07 * talk + nod - 0.02 * breath - (run.up ? 0 : 0.16 * (1 - run.height)), p.head[1] + s.look, p.head[2] + 0.03 * sway] });
      s.who.ground.value = lift.position.y; s.who.body.position.set(SPOTS[i][0], 0.007, SPOTS[i][1]); s.who.body.rotation.y = SPOTS[i][2] + (i === who && !run.ended ? -SPOTS[i][2] * 0.6 * smooth(0, 0.6, since) : 0);
    });
    this.scene.updateMatrixWorld();
  }

  private steam(knock: number, still: boolean): void {
    for (const { m, seed } of this.puffs) {
      const a = (seed / 12) * 6.283 + 0.26, k = knock - 0.02 - 0.12 * chance(seed), life = 1.7 + 0.9 * chance(seed + 3), on = !still && k > 0 && k < life; m.visible = on;
      if (!on) continue;
      const q = k / life, out = HOLE + 0.05 + 0.75 * (1 - Math.exp(-k * 2.6)); m.position.set(Math.sin(a) * out, 0.1 + 0.42 * q + 0.1 * chance(seed), Math.cos(a) * out); m.scale.setScalar(0.35 + 1.25 * Math.sqrt(q)); m.quaternion.copy(this.camera.quaternion);
      m.userData.seen.value = 0.34 * smooth(0, 0.08, q) * (1 - q) ** 1.6; m.userData.age.value = k;
    }
  }

  /** The camera: wide while they come up, near whoever talks, and wide again for the salute. */
  private film(run: LiftRun, step: number, still: boolean): void {
    const { tale } = run, who = tale ? this.squad.findIndex((s) => s.name === tale.diver) : -1, eye = new T.Vector3(), to = new T.Vector3(), k = this.settled ? 1 - Math.exp(-step * 3.1) : 1, t = run.time;
    this.aims.forEach(({ c, far, near, slide }, n) => {
      const seen = 2 * Math.tan((FOV * Math.PI) / 360), closer = who >= 0 && !run.ended;
      let dist: number;
      if (closer) { const [x, z] = SPOTS[who], tall = this.squad[who].who.face(new T.Vector3()).y; dist = near; to.set(x * 0.93, tall - 0.16 - slide * seen * dist, z); eye.set(x * (Math.abs(x) > 0.6 ? 1.34 : 0.72), tall - 0.12 - slide * seen * dist, z + dist); }
      else { dist = far * (run.up ? run.ended ? 1.12 : 1.03 : 1.06 - 0.03 * run.height); const low = run.up ? 0 : 0.34 * (1 - run.height); to.set(0, 1.28 - low - slide * seen * dist, 0); eye.set(still ? 0 : 0.1 * Math.sin(t * 0.22), 2.2 + 0.4 * low - slide * seen * dist, 0.2 + dist); }
      if (n) { c.position.copy(eye); c.lookAt(to); } else { this.eye.lerp(eye, k); this.to.lerp(to, k); c.position.copy(this.eye); c.lookAt(this.to); }
      c.updateMatrixWorld();
    });
    this.settled = true;
    const d = t - run.salutedAt, up = still ? +(d > 0 && d < 1.9) : smooth(0, 0.34, d) * smooth(2.25, 1.85, d);
    this.arm.visible = up > 0;
    if (up > 0) { const { camera, arm } = this; arm.quaternion.copy(camera.quaternion).multiply(this.bent.setFromEuler(this.angle.set(-0.2 - 0.5 * (1 - up), -1.85, 0.13 - 0.5 * (1 - up)))); arm.position.set(0.41 * Math.min(0.42, camera.aspect * 0.62) + 0.06 * (1 - up), -0.225 - 0.4 * (1 - up), -1.45).applyQuaternion(camera.quaternion).add(camera.position); arm.updateMatrixWorld(true); }
  }
  private bent = new T.Quaternion(); private angle = new T.Euler();

  /** Everything at once, so that all of it gets built. */
  showEverything(): void { for (const { m } of this.puffs) m.visible = true; for (const m of this.warn) m.visible = true; this.arm.visible = true; }
}
