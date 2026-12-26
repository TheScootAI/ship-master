import * as T from 'three/webgpu';
import { Fn, color, float, mix, mx_noise_float, positionGeometry, positionWorld, smoothstep, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { BAY, type LoadRun, type Part, type Slot } from '../game/load';
import { MAIN, OUTLINES, REACH, gunPoint, grow, tubePoint, type PartKind, type Point } from '../game/parts';
import { HALF, block, finish, kit, model, patches, plate, stencil } from './gear';
import { smooth } from './planet';

const FOV = 27, TILT = 0.17; // radians the camera leans, so the cut-outs show their depth
const AXIS = -0.35; // height of the middle of the pod. The deck is at 0
const PANEL = 0.35, DEEP = 0.3; // the lit panel inside the pod, and how deep the cut-outs go
const TRAY = 0.3, LIFT = 1.05;
const ROUND = 1.9, FLAT = 0.9; // the pod's radius, and how far above its middle the opening is
const MOUTH = Math.sqrt(ROUND ** 2 - FLAT ** 2), LONG = BAY.y + 0.12;
const PIT = { x: 2.12, low: -4.1, high: 4.6 };
const OPEN = 2.3; // radians each door swings
const YELLOW = new T.Color(1.7, 1.15, 0.1), WHITE = new T.Color(2.4, 2.2, 1.5), RED = new T.Color(0.95, 0.03, 0.01), OFF = new T.Color(0.62, 0.43, 0.05), DONE = new T.Color(0.01, 0.42, 1.35);

/** Places on each part where the pod's clips take hold: a spot on its edge, and the way out from there. */
const CLIPS: Record<PartKind, [Point, Point][]> = {
  gun: [[gunPoint(236, 306), { x: 0, y: 1 }], [gunPoint(236, 402), { x: 0, y: -1 }], [gunPoint(1010, 310), { x: 0, y: 1 }], [gunPoint(1010, 408), { x: 0, y: -1 }]],
  box: [[{ x: -0.6, y: 0 }, { x: -1, y: 0 }], [{ x: 0.6, y: -0.12 }, { x: 1, y: 0 }]],
  belt: [[{ x: -0.62, y: 0 }, { x: -1, y: 0 }], [{ x: 0.62, y: 0 }, { x: 1, y: 0 }]],
  tube: [[tubePoint(420, 47), { x: 0, y: 1 }], [tubePoint(480, 262), { x: 0, y: -1 }], [tubePoint(900, 73), { x: 0, y: 1 }], [tubePoint(900, 262), { x: 0, y: -1 }]],
  rocket: [[{ x: 0.13, y: 0.18 }, { x: 0, y: 1 }], [{ x: 0.13, y: -0.18 }, { x: 0, y: -1 }]],
  pack: [[{ x: -0.96, y: -0.3 }, { x: -1, y: 0 }], [{ x: 0.96, y: -0.3 }, { x: 1, y: 0 }]],
  crate: [[{ x: -0.56, y: 0.05 }, { x: -1, y: 0 }], [{ x: 0.58, y: 0.05 }, { x: 1, y: 0 }]],
  grenade: [[{ x: -0.27, y: -0.2 }, { x: -1, y: 0 }], [{ x: 0.27, y: -0.28 }, { x: 1, y: 0 }]],
  stim: [[{ x: -0.29, y: 0.13 }, { x: 0, y: 1 }], [{ x: -0.29, y: -0.13 }, { x: 0, y: -1 }]],
};
const T0 = (px: number, py: number): [number, number] => { const p = tubePoint(px, py); return [p.x, p.y]; };
const loop = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
/** Lines drawn on the floor of each cut-out: the part's own marks, to show which way around it goes. */
const MARKS: Record<PartKind, [number, number][][]> = {
  gun: [], box: [], belt: [],
  tube: [[T0(98, 80), T0(98, 255)], [T0(977, 80), T0(977, 255)], [T0(40, 86), T0(290, 86)], [T0(515, 86), T0(630, 86), T0(630, 112), T0(655, 134), T0(690, 134), T0(690, 78), T0(818, 86)]],
  rocket: [[[0.02, -0.12], [0.02, 0.12]], [[0.2, -0.12], [0.2, 0.12]], [[-0.48, 0], [-0.32, 0]]],
  pack: [...[[-0.43, 0.42], [0.43, 0.42], [-0.43, -0.49], [0.43, -0.49]].map(([x, y]) => loop(x - 0.35, y - 0.38, x + 0.35, y + 0.38)), [[-0.2, 1.02], [0.2, 1.02]]],
  crate: [loop(-0.47, -0.13, 0.32, 0.35), [[-0.17, -0.45], [0.17, -0.45]], [[0.48, 0], [0.48, 0.2]]],
  grenade: [[[-0.18, -0.38], [0.18, -0.38]], [[-0.18, 0.24], [0.18, 0.24]], [[0.29, 0], [0.29, 0.22]]],
  stim: [],
};
/** Whether a spot is inside an outline. */
const within = (p: Point, o: Point[]) => o.reduce((hit, a, i) => { const b = o[(i + 1) % o.length]; return (a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? !hit : hit; }, false);
/** Thin strips along some lines. */
function strips(lines: Point[][], thick: number): T.BufferGeometry {
  const out: number[] = [];
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], far = Math.hypot(b.x - a.x, b.y - a.y), x = (((b.x - a.x) / far) * thick) / 2, y = (((b.y - a.y) / far) * thick) / 2;
    const c = [[a.x - x + y, a.y - y - x], [b.x + x + y, b.y + y - x], [b.x + x - y, b.y + y + x], [a.x - x - y, a.y - y + x]];
    for (const k of [0, 1, 2, 0, 2, 3]) out.push(c[k][0], c[k][1], 0);
  }
  return new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(out), 3));
}
const smoothly = (a: number, b: number, v: number) => smooth(a, b, v);

/** The pod's cross-section up to height `cut`, as points around it. */
function hoop(r: number, cut: number, sides = 40): Point[] {
  const from = Math.asin(Math.min(1, cut / r)), span = Math.PI + 2 * from;
  return Array.from({ length: sides + 1 }, (_, i) => { const a = from - (span * i) / sides; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }).reverse();
}
/** Skin over a row of cross-sections: [along, radius, cut]. */
function hull(rows: [number, number, number][]): T.BufferGeometry {
  const out: number[] = [], rings = rows.map(([y, r, cut]) => hoop(r, cut).map((p) => [p.x, y, p.y]));
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < rings[i].length; k++) {
    const n = (k + 1) % rings[i].length, a = rings[i][k], b = rings[i][n], c = rings[i + 1][k], d = rings[i + 1][n];
    out.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
  for (const [at, flip] of [[rings[0], false], [rings.at(-1)!, true]] as const) for (let k = 1; k < at.length - 1; k++) out.push(...at[0], ...at[flip ? k + 1 : k], ...at[flip ? k : k + 1]);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(out), 3));
  return toCreasedNormals(g, 0.5);
}

/** What shows in shiny metal: a dark hangar with lamps along the ceiling. */
export function reflections(): T.Texture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!, sky = g.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#2c3437'); sky.addColorStop(0.5, '#12171a'); sky.addColorStop(1, '#0a0b0b');
  g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
  g.filter = 'blur(2px)';
  for (const [x, y, w, h, ink] of [[18, 16, 44, 7, '#fff6df'], [92, 10, 60, 6, '#e6f4ff'], [176, 20, 50, 8, '#fff1cf'], [40, 44, 10, 26, '#ffcf6a'], [150, 48, 8, 24, '#8fd0ff'], [222, 40, 9, 30, '#ffcf6a']] as const) { g.fillStyle = ink; g.fillRect(x, y, w, h); }
  const t = new T.CanvasTexture(c);
  t.mapping = T.EquirectangularReflectionMapping; t.colorSpace = T.SRGBColorSpace;
  return t;
}

interface Socket { slot: Slot; rim: T.Color; clips: { mesh: T.Mesh; at: Point; out: Point }[] }

/** The pod bay as its camera sees it: a pod in its cradle with the doors open, and a tray of parts to go in. */
export class Bay {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 3, 240);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 1, 3, 240);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 56 };
  private size = { w: 1, h: 1 };
  private distance = 20;
  private slide = 0;
  private kit = kit();
  private place = new T.Group(); // the pod's spot in the bay, turned to suit the screen
  private pod = new T.Group(); // tips and falls
  private inside = new T.Group(); // the panel, new for each layout
  private lids: T.Group[] = [];
  private names: T.Mesh[] = []; // what it says on the pod
  private hatches: T.Mesh[] = [];
  private tray = new T.Group();
  private models = new Map<Part, T.Group>();
  private spares = new Map<PartKind, T.Group[]>();
  private sockets: Socket[] = [];
  private flame: T.Mesh;
  private smoke: T.Mesh;
  private blown = uniform(0); // seconds since the engine lit
  private sparks: { mesh: T.Mesh; vx: number; vy: number; vz: number; life: number }[] = [];
  private lamp = new T.PointLight(0xbfe4ff, 0, 9, 1.4);
  private seat = new T.PointLight(0xffd27a, 0, 6, 1.6);
  private fire = new T.PointLight(0xff8a3c, 0, 14, 1.2);
  private sun = new T.DirectionalLight(0xfff0d8, 3.1);
  private glow = uniform(1);
  private white: T.MeshStandardNodeMaterial;
  private recess: T.MeshStandardNodeMaterial;
  private chalk = new T.MeshBasicNodeMaterial({ color: new T.Color(0.085, 0.13, 0.15) });
  private ledge: T.MeshStandardNodeMaterial;
  private run: LoadRun | null = null;
  private last = 0;
  private jolt = 0;
  private shown = new Set<Part>();

  constructor() {
    const { scene, kit: k } = this;
    scene.background = new T.Color(0x020304);
    scene.environment = reflections();
    scene.environmentIntensity = 0.75;
    scene.add(new T.HemisphereLight(0x9db9c2, 0x15110a, 0.75));
    const { sun } = this;
    sun.position.set(-5, 6, 13);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 6.5, bottom: -6.5, near: 4, far: 26 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2;
    scene.add(sun, this.seat);

    // The panel is lit from behind, ribbed, and the brightest thing in the room.
    const white = this.white = new T.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 });
    const ribs = positionGeometry.x.div(0.118).fract().sub(0.5).abs().mul(2), groove = smoothstep(0.72, 0.98, ribs);
    const fade = positionGeometry.y.abs().div(BAY.y).pow(4).mul(0.45).oneMinus();
    white.colorNode = vec3(0.36, 0.4, 0.42).mul(groove.mul(0.6).oneMinus());
    white.emissiveNode = vec3(0.42, 0.56, 0.62).mul(groove.mul(0.62).oneMinus()).mul(fade).mul(this.glow).mul(0.54);
    const recess = this.recess = new T.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 }); // black foam
    recess.colorNode = vec3(0.022, 0.028, 0.032).mul(patches(positionGeometry.xy.mul(7)).mul(0.3).add(0.85));
    this.ledge = new T.MeshStandardNodeMaterial({ color: 0x31515f, roughness: 0.6, emissive: 0x2a5668, emissiveIntensity: 0.35, side: T.DoubleSide }); // the cut edge of the panel glows a little

    this.buildDeck();
    this.buildTray();
    this.place.add(this.pod);
    this.pod.add(this.inside);
    this.buildPod(k);
    const burn = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: false });
    burn.colorNode = Fn(() => {
      // Looking straight up the exhaust: streaks run out from a white middle.
      const p = uv().sub(0.5).mul(2), d = p.length(), way = p.div(d.max(0.001));
      const rush = mx_noise_float(vec3(way.mul(2.6), d.mul(1.6).sub(time.mul(9)))).mul(0.3).add(mx_noise_float(vec3(way.mul(7), d.mul(2.4).sub(time.mul(13)))).mul(0.14)).mul(smoothstep(0.1, 0.5, d));
      const r = d.add(rush), rim = smoothstep(1, 0.75, d);
      return vec3(1.5, 0.42, 0.07).mul(smoothstep(0.95, 0.2, r).pow(1.6)).add(vec3(1.7, 0.95, 0.3).mul(smoothstep(0.55, 0.12, r))).add(vec3(2.4, 2.3, 2.1).mul(smoothstep(0.3, 0.08, d.add(rush.mul(0.4))))).mul(rim);
    })();
    this.flame = new T.Mesh(new T.PlaneGeometry(1, 1), burn);
    this.flame.renderOrder = 9;
    // What the engine leaves behind: a ring of smoke that rolls out to the walls of the pit.
    const puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), age = this.blown;
    const spread = positionGeometry.xy.add(vec2(0, (PIT.low + PIT.high) / 2)), out = spread.length(), front = age.mul(3.4).add(0.9);
    const curl = patches(spread.mul(age.mul(-0.12).add(0.34)).add(vec2(age.mul(0.05), 0.3))).mul(0.65).add(patches(spread.mul(age.mul(-0.2).add(0.95)).sub(vec2(0.2, age.mul(0.09)))).mul(0.35));
    const ring = smoothstep(front.add(0.5), front.sub(0.7), out.add(curl.mul(0.8))).mul(smoothstep(front.sub(3.4), front.sub(0.6), out).mul(0.85).add(0.15));
    puff.colorNode = vec3(0.17, 0.165, 0.16).mul(curl.mul(0.8).add(0.5)).add(vec3(1.3, 0.46, 0.12).mul(age.mul(-4.5).exp()));
    puff.opacityNode = ring.mul(smoothstep(0.7, 1.9, out).mul(0.75).add(0.25)).mul(smoothstep(0.12, 0.7, curl)).mul(smoothstep(0, 0.12, age)).mul(age.mul(-1.5).exp()).mul(0.9);
    this.smoke = new T.Mesh(new T.PlaneGeometry(PIT.x * 2, PIT.high - PIT.low), puff);
    this.smoke.position.set(0, (PIT.low + PIT.high) / 2, -1.6);
    this.smoke.renderOrder = 8;
    this.lamp.position.set(0, 0, 1.6);
    this.place.add(this.lamp, this.flame, this.smoke, this.fire);
    scene.add(this.place);

    const spark = new T.MeshBasicMaterial({ color: new T.Color(3, 1.9, 0.7), transparent: true, blending: T.AdditiveBlending, depthWrite: false }), bit = new T.BoxGeometry(0.11, 0.016, 0.016);
    for (let i = 0; i < 42; i++) { const mesh = new T.Mesh(bit, spark); mesh.visible = false; scene.add(mesh); this.sparks.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0 }); }
    for (const kind of ['gun', 'box', 'box', 'belt', 'tube', 'tube', 'rocket', 'rocket', 'pack', 'crate', 'grenade', 'stim'] as const) this.spares.set(kind, [...(this.spares.get(kind) ?? []), model(kind, k)]);
  }

  resize(w: number, h: number, run: LoadRun): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, { fit } = run.board, half = Math.tan((FOV * Math.PI) / 360), open = (h - top - bottom) / h;
    const wide = fit.x[1] - fit.x[0], tall = fit.y[1] - fit.y[0];
    this.distance = Math.max((tall / 2) * 1.035 / (half * open), ((wide / 2) * 1.035) / (half * (w / h))) + 0.4;
    this.slide = ((bottom - top) / 2 / h) * 2 * half * this.distance;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // The crew monitor shows exactly this view in its middle.
    this.monitorCamera.aspect = 0.82 / 0.56;
    this.monitorCamera.fov = w / h < 0.82 / 0.56 ? FOV : (2 * Math.atan((half * (w / h)) / (0.82 / 0.56)) * 180) / Math.PI;
    this.monitorCamera.updateProjectionMatrix();
    const cx = (fit.x[0] + fit.x[1]) / 2, cy = (fit.y[0] + fit.y[1]) / 2 - this.slide;
    for (const c of [this.camera, this.monitorCamera]) {
      c.position.set(cx, cy - Math.sin(TILT) * this.distance, Math.cos(TILT) * this.distance + 0.4);
      c.up.set(0, 1, 0);
      c.lookAt(cx, cy, 0.4);
      c.updateMatrixWorld();
    }
  }

  /** Where a page position points to, `up` above the deck. */
  toBoard(x: number, y: number, up = TRAY + 0.3): Point {
    const c = this.camera, ray = new T.Vector3((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2, 0.5).unproject(c).sub(c.position), k = (up - c.position.z) / ray.z;
    return { x: c.position.x + ray.x * k, y: c.position.y + ray.y * k };
  }
  /** Page position of a spot on the board. */
  toPage(x: number, y: number, up = TRAY + 0.3): Point {
    const v = new T.Vector3(x, y, up).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }
  get unitsPerPixel(): number { return (2 * Math.tan((FOV * Math.PI) / 360) * this.distance) / this.size.h; }

  update(run: LoadRun, dt: number, still: boolean): void {
    if (run !== this.run) this.begin(run);
    const t = run.time, step = Math.max(0, t - this.last);
    this.last = t;
    const { hatch } = run, leaving = run.leaving, gone = Math.max(0, leaving);
    // Doors: eased open, slammed shut.
    const swing = run.shutAt === Infinity ? hatch * hatch * (3 - 2 * hatch) : hatch ** 0.55;
    this.lids.forEach((l, i) => { l.rotation.y = (i ? -1 : 1) * OPEN * swing; });
    this.glow.value = 0.25 + 0.75 * Math.min(1, hatch * 1.4) + (still ? 0 : 0.015 * Math.sin(t * 40));
    this.lamp.intensity = 3 * this.glow.value * (hatch > 0.05 ? 1 : 0);
    // Tips its nose at the planet, lights up, and is gone.
    const tip = smoothly(0, 0.42, gone), fall = Math.max(0, gone - 0.3);
    this.pod.rotation.x = tip * (Math.PI / 2);
    const deep = fall ** 2 * 90, away = this.below(deep);
    // Swings back a little on the way, so the nose clears the tray.
    this.pod.position.set(away.x, away.y - tip * 0.2 + 2.6 * tip * (1 - tip), AXIS - tip * 1.1 - deep);
    const lit = smoothly(0.3, 0.4, gone) * smoothly(1.4, 1.2, leaving); // out of sight before the pit shuts
    this.flame.visible = this.fire.visible = lit > 0;
    this.blown.value = Math.max(0, gone - 0.32);
    this.smoke.visible = this.blown.value > 0;
    const turned = this.pod.rotation.x, nozzle = LONG + 1.4; // it burns in the mouth of the engine, also while the pod is still tipping
    this.flame.position.set(away.x, this.pod.position.y + Math.cos(turned) * nozzle, this.pod.position.z + Math.sin(turned) * nozzle);
    this.flame.scale.setScalar((3 + 2.4 * Math.min(1, fall * 5)) * lit * (still ? 1 : 1 + 0.05 * Math.sin(t * 90)));
    this.fire.position.copy(this.flame.position).setZ(Math.max(this.flame.position.z, 2.4)); // stays above the deck, so its light fades away and is not cut off
    this.fire.intensity = 80 * lit * Math.exp(-fall * 5);
    const doors = smoothly(-0.25, 0.2, leaving) * smoothly(1.45, 1.12, leaving);
    this.hatches.forEach((d, i) => { d.position.x = (i ? 1 : -1) * (PIT.x / 2 + doors * (PIT.x + 0.1)); });

    for (const p of run.parts) this.pose(run, p, dt);
    for (const s of this.sockets) this.light(run, s, t, dt, still);
    this.jolt *= Math.exp(-dt * 9);
    this.seat.intensity *= Math.exp(-dt * 7);
    for (const s of this.sparks) {
      if (s.life <= 0) { s.mesh.visible = false; continue; }
      s.life -= step; s.vz -= 9 * step;
      s.mesh.position.x += s.vx * step; s.mesh.position.y += s.vy * step; s.mesh.position.z += s.vz * step;
      s.mesh.scale.set(Math.max(0.05, s.life * 2.6), 1, 1);
    }
    const shake = still ? 0 : this.jolt * 0.05 + 0.05 * lit * Math.exp(-fall * 3);
    for (const c of [this.camera, this.monitorCamera]) {
      c.position.x += shake * Math.sin(t * 91); c.position.y += shake * Math.sin(t * 77);
      c.updateMatrixWorld();
    }
  }

  /** How far to move something `deep` under the pit, in the pod's own directions, so that it still shows in the middle of the pit. */
  private below(deep: number): Point {
    const c = this.camera.position, { x, y } = this.place.position, k = Math.max(0, deep) / c.z, a = -this.place.rotation.z, dx = (x - c.x) * k, dy = (y - c.y) * k;
    return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
  }

  /** Something banged: shake the picture a little. */
  bump(size: number): void { this.jolt = Math.max(this.jolt, size); }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    this.flame.visible = this.fire.visible = this.smoke.visible = true;
    this.flame.scale.setScalar(1);
    for (const s of this.sparks) s.mesh.visible = true;
    for (const list of this.spares.values()) for (const g of list) if (!g.parent) this.scene.add(g); // the next run takes them off again
  }

  private pose(run: LoadRun, p: Part, dt: number): void {
    const g = this.models.get(p)!, half = HALF[p.kind];
    if (p.inAt !== null) {
      if (!this.shown.has(p)) { // it goes with the pod from here on
        this.shown.add(p);
        this.pod.attach(g);
        this.burst(p);
      }
      const s = run.slots.find((q) => q.part === p)!, local = this.toPod(run, s), since = run.time - p.inAt;
      const down = PANEL - DEEP + half - AXIS, from = LIFT - AXIS;
      g.position.set(local.x, local.y, down + (from - down) * Math.max(0, 1 - since / 0.09) ** 1.5);
      g.rotation.set(0, 0, p.angle - (run.board.pod.turn * Math.PI) / 2);
      return;
    }
    const up = run.held === p ? LIFT + 0.12 : p.out ? LIFT : TRAY + half + 0.02;
    const k = Math.min(1, dt * 14);
    g.position.set(p.x, p.y, g.position.z + (up - g.position.z) * k);
    // Leans into the way it is going, like a load on a crane.
    const lean = run.held === p ? 1 : 0, vx = p.x - g.userData.x, vy = p.y - g.userData.y;
    g.userData.x = p.x; g.userData.y = p.y;
    g.rotation.set(T.MathUtils.lerp(g.rotation.x, lean * Math.max(-0.16, Math.min(0.16, vy * -1.1)), k), T.MathUtils.lerp(g.rotation.y, lean * Math.max(-0.16, Math.min(0.16, vx * 1.1)), k), p.angle);
  }

  private light(run: LoadRun, s: Socket, t: number, dt: number, still: boolean): void {
    const { slot } = s, on = run.held ?? run.parts.find((p) => p.inAt === null && p.out) ?? null, wave = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 9);
    const mine = on && on.kind === slot.kind && !slot.part, close = mine && run.near(on) === slot;
    const want = slot.part ? DONE : close ? (run.fits(on) ? WHITE : RED) : mine ? YELLOW : OFF;
    s.rim.lerp(mine && !close ? new T.Color().copy(OFF).lerp(YELLOW, wave) : want, Math.min(1, dt * 14));
    const grip = slot.part ? smoothly(0.05, 0.16, run.time - slot.part.inAt!) : 0, kind = slot.kind;
    for (const c of s.clips) {
      const off = 0.13 - 0.18 * grip;
      c.mesh.position.set(c.at.x + c.out.x * off, c.at.y + c.out.y * off, PANEL - AXIS + 0.05 + (HALF[kind] * 2 - DEEP) * grip + (kind === 'belt' ? 0.1 * grip : 0));
    }
  }

  private toPod(run: LoadRun, s: Point): Point {
    const { pod } = run.board, a = (-pod.turn * Math.PI) / 2, x = s.x - pod.x, y = s.y - pod.y;
    return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
  }

  private burst(p: Part): void {
    this.bump(MAIN.has(p.kind) ? 1 : 0.6);
    this.seat.position.set(p.x, p.y, 1.3); this.seat.intensity = 11;
    const r = REACH[p.kind], free = this.sparks.filter((s) => s.life <= 0).slice(0, MAIN.has(p.kind) ? 22 : 14);
    free.forEach((s, i) => {
      const a = (i / free.length) * Math.PI * 2 + Math.sin(i * 7) * 0.4, x = Math.cos(a) * r.x, y = Math.sin(a) * r.y, c = Math.cos(p.angle), q = Math.sin(p.angle), pace = 1.6 + 1.6 * Math.abs(Math.sin(i * 5.3));
      const way = Math.atan2(x * q + y * c, x * c - y * q);
      s.mesh.position.set(p.x + x * c - y * q, p.y + x * q + y * c, PANEL + 0.15);
      s.vx = Math.cos(way) * pace; s.vy = Math.sin(way) * pace; s.vz = 1.5 + 1.5 * Math.abs(Math.sin(i * 3.1));
      s.life = 0.28 + 0.2 * Math.abs(Math.sin(i * 9.7));
      s.mesh.rotation.z = way; s.mesh.visible = true;
    });
  }

  /** Sets the table for a new run. */
  private begin(run: LoadRun): void {
    this.run = run; this.last = run.time; this.jolt = 0;
    const { pod, tray } = run.board;
    this.place.position.set(pod.x, pod.y, 0);
    this.place.rotation.z = (pod.turn * Math.PI) / 2;
    this.pod.position.set(0, 0, AXIS); this.pod.rotation.set(0, 0, 0);
    this.place.updateMatrixWorld(true);
    this.tray.position.set(tray.x, tray.y, 0);
    this.names.forEach((m, i) => { m.visible = (run.cargo === 'supplypack') === !!i; });
    for (const s of this.sparks) s.life = 0;
    this.seat.intensity = 0;

    this.shown.clear(); this.models.clear();
    const free = new Map([...this.spares].map(([k, list]) => [k, [...list]]));
    for (const list of this.spares.values()) for (const g of list) g.removeFromParent();
    for (const p of run.parts) {
      const g = free.get(p.kind)!.shift()!;
      this.scene.add(g);
      g.position.set(p.x, p.y, TRAY + HALF[p.kind]); g.rotation.set(0, 0, p.angle); g.scale.setScalar(1);
      g.userData = { x: p.x, y: p.y };
      this.models.set(p, g);
    }

    this.inside.traverse((o) => { if (o instanceof T.Mesh && !o.userData.keep) { o.geometry.dispose(); if (o.userData.own) (o.material as T.Material).dispose(); } });
    this.inside.clear();
    this.sockets = [];
    const cut = (s: Slot, by: number) => {
      const c = this.toPod(run, s), a = ((s.turn - pod.turn) * Math.PI) / 2, cos = Math.round(Math.cos(a)), sin = Math.round(Math.sin(a));
      return { points: grow(OUTLINES[s.kind], by).map((p) => ({ x: c.x + p.x * cos - p.y * sin, y: c.y + p.x * sin + p.y * cos })), turn: (p: Point) => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos }), c };
    };
    const shape = (o: Point[]) => new T.Shape(o.map((p) => new T.Vector2(p.x, p.y)));
    const path = (o: Point[]) => new T.Path(o.map((p) => new T.Vector2(p.x, p.y)));
    const sheet = shape([{ x: -BAY.x - 0.08, y: -BAY.y - 0.08 }, { x: BAY.x + 0.08, y: -BAY.y - 0.08 }, { x: BAY.x + 0.08, y: BAY.y + 0.08 }, { x: -BAY.x - 0.08, y: BAY.y + 0.08 }]);
    for (const s of run.slots) sheet.holes.push(path(cut(s, 0.05).points));
    const panel = new T.Mesh(new T.ExtrudeGeometry(sheet, { depth: DEEP, bevelEnabled: false }), [this.white, this.ledge]);
    panel.position.z = PANEL - DEEP - AXIS;
    const floor = new T.Mesh(new T.PlaneGeometry(BAY.x * 2.1, BAY.y * 2.05), this.recess);
    floor.position.z = PANEL - DEEP - AXIS + 0.002;
    panel.receiveShadow = floor.receiveShadow = panel.castShadow = true;
    this.inside.add(panel, floor);
    for (const slot of run.slots) {
      const { c: mid, turn: way } = cut(slot, 0), marks = MARKS[slot.kind].map((l) => l.map(([x, y]) => { const q = way({ x, y }); return { x: q.x + mid.x, y: q.y + mid.y }; }));
      if (!marks.length) continue;
      const drawn = new T.Mesh(strips(marks, 0.022), this.chalk);
      drawn.position.z = floor.position.z + 0.006;
      this.inside.add(drawn);
    }
    const kept: Point[] = [], taken = run.slots.map((s) => cut(s, 0.13).points);
    for (const slot of run.slots) {
      const ring = shape(cut(slot, 0.115).points);
      ring.holes.push(path(cut(slot, 0.052).points));
      const rim = OFF.clone(), mat = new T.MeshBasicNodeMaterial();
      mat.colorNode = uniform(rim);
      const line = new T.Mesh(new T.ShapeGeometry(ring), mat);
      line.position.z = PANEL - AXIS + 0.012;
      line.userData.own = true;
      this.inside.add(line);
      const { turn, c } = cut(slot, 0), room = CLIPS[slot.kind].filter(([at, out]) => { // no clip where it would sit on another cut-out, or on another clip
        const o = turn(out), q = turn(at), spot = (along: number, side: number) => ({ x: c.x + q.x + o.x * along - o.y * side, y: c.y + q.y + o.y * along + o.x * side });
        const hit = [0.14, 0.24, 0.34].some((l) => [-0.1, 0, 0.1].some((w) => { const p = spot(l, w); return taken.some((t, i) => run.slots[i] !== slot && within(p, t)); }));
        const mid = spot(0.18, 0), free = !hit && kept.every((k) => Math.abs(k.x - mid.x) > 0.33 || Math.abs(k.y - mid.y) > 0.27);
        if (free) kept.push(mid);
        return free;
      }), clips = room.map(([at, out]) => {
        const o = turn(out), q = turn(at), mesh = new T.Mesh(this.clip, this.kit.yellow);
        mesh.userData.keep = true;
        mesh.rotation.z = Math.atan2(o.y, o.x);
        mesh.castShadow = mesh.receiveShadow = true;
        this.inside.add(mesh);
        return { mesh, at: { x: q.x + c.x, y: q.y + c.y }, out: o };
      });
      this.sockets.push({ slot, rim, clips });
    }
  }
  private clip = mergeGeometries([block(0, 0, 0, 0.13, 0.2, 0.09, 0.02), block(-0.07, 0, 0.02, 0.06, 0.13, 0.05, 0.01), block(0.1, 0, -0.01, 0.12, 0.1, 0.05, 0.012), block(0.17, 0, -0.2, 0.07, 0.17, 0.44, 0.02)])!;

  private buildPod(k: ReturnType<typeof kit>): void {
    const { pod } = this, add = (g: T.BufferGeometry, m: T.Material, to: T.Object3D = pod) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const skin = finish(0x4c5558, { rough: 0.5, metal: 0.55, worn: 0.8 }), blue = finish(0x2b78bd, { rough: 0.45, metal: 0.25, worn: 0.9 });
    // The body: a tube with its top cut off, and the box the panel sits in.
    const wall = hoop(ROUND, FLAT), inner = [{ x: -BAY.x - 0.08, y: FLAT }, { x: -BAY.x - 0.08, y: -0.05 }, { x: BAY.x + 0.08, y: -0.05 }, { x: BAY.x + 0.08, y: FLAT }];
    const along = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2).translate(0, LONG, 0); // drawn as x and height, pulled out along the pod
    add(along(new T.ExtrudeGeometry(new T.Shape([...wall, ...inner.slice().reverse()].map((p) => new T.Vector2(p.x, p.y))), { depth: 2 * LONG, bevelEnabled: false })), skin);
    for (const s of [-1, 1]) {
      add(block(s * (BAY.x + 0.16), 0, FLAT + 0.01, 0.15, 2 * LONG, 0.06), blue);
      add(block(0, s * (BAY.y + 0.15), FLAT - 0.24, 2 * MOUTH, 0.16, 0.56), skin);
      add(block(0, s * (BAY.y + 0.15), FLAT + 0.05, 2 * BAY.x, 0.13, 0.04), blue);
      for (let i = -2; i <= 2; i++) add(block(s * MOUTH, i * 1.05, FLAT + 0.02, 0.13, 0.34, 0.1), k.dark);
      for (const i of [-3, -2.4, 2.4, 3]) add(new T.CylinderGeometry(0.035, 0.035, 0.05, 8).rotateX(Math.PI / 2).translate(i * 0.42, s * (BAY.y + 0.15), FLAT + 0.08), k.steel);
    }
    // Ends: they step down at once at the nose, because the tray is there.
    add(hull([[-LONG, ROUND, FLAT], [-LONG - 0.14, ROUND, FLAT], [-LONG - 0.2, ROUND - 0.08, 0.35], [-LONG - 0.5, 1.7, 0.25], [-LONG - 0.95, 1.15, 0.1], [-LONG - 1.25, 0.5, 0.05]]), blue);
    add(hull([[LONG, ROUND, ROUND], [LONG + 0.3, ROUND, ROUND], [LONG + 0.34, ROUND - 0.12, ROUND], [LONG + 0.8, ROUND - 0.2, ROUND]]), skin);
    add(hull([[LONG + 0.3, ROUND + 0.05, ROUND + 0.05], [LONG + 0.55, ROUND + 0.05, ROUND + 0.05]]), blue);
    add(new T.CylinderGeometry(0.8, 1.1, 0.5, 24, 1, true).translate(0, LONG + 1, 0), k.dark);
    add(new T.CircleGeometry(1, 24).rotateX(-Math.PI / 2).translate(0, LONG + 0.81, 0), k.black);
    for (let i = 0; i < 4; i++) { const f = add(block(ROUND + 0.1, LONG + 0.6, 0, 0.55, 0.9, 0.09), blue); f.rotation.y = Math.PI / 4 + (i * Math.PI) / 2; }
    for (const words of ['SUPPORT WEAPON', 'BACKPACK']) { const m = stencil(words, words.length * 0.105, 0.13, '#e8eef0'); m.position.set(0, -BAY.y - 0.15, FLAT + 0.078); pod.add(m); this.names.push(m); }

    // Two curved doors, hinged along the edges of the opening.
    const top = Math.asin(FLAT / ROUND), arc = (r: number, a: number, b: number) => Array.from({ length: 13 }, (_, i) => { const q = a + ((b - a) * i) / 12; return new T.Vector2(Math.cos(q) * r - MOUTH, Math.sin(q) * r - FLAT); });
    const lid = along(new T.ExtrudeGeometry(new T.Shape([...arc(ROUND, top, Math.PI / 2), ...arc(ROUND - 0.09, Math.PI / 2, top + 0.02)]), { depth: 2 * LONG, bevelEnabled: false }));
    const bar = (y: number) => along(new T.ExtrudeGeometry(new T.Shape([...arc(ROUND + 0.05, top + 0.05, Math.PI / 2), ...arc(ROUND - 0.17, Math.PI / 2, top + 0.05)]), { depth: 0.16, bevelEnabled: false })).translate(0, y - LONG + 0.08, 0);
    const pane = along(new T.ExtrudeGeometry(new T.Shape([...arc(ROUND - 0.1, top + 0.14, Math.PI / 2 - 0.06), ...arc(ROUND - 0.12, Math.PI / 2 - 0.06, top + 0.14)]), { depth: 2 * LONG - 0.5, bevelEnabled: false })).translate(0, -0.25, 0);
    const cap = (y: number) => along(new T.ExtrudeGeometry(new T.Shape([...arc(ROUND - 0.03, top, Math.PI / 2), new T.Vector2(-MOUTH, 0)]), { depth: 0.06, bevelEnabled: false })).translate(0, y - LONG, 0);
    const lined = finish(0x8b989c, { rough: 0.5, metal: 0.2, worn: 0.4 });
    for (const s of [1, -1]) {
      const l = new T.Group();
      const flip = (g: T.BufferGeometry) => { // a mirror image, with its triangles turned back to face out
        const q = g.index ? g.toNonIndexed() : g.clone(), p = q.attributes.position;
        if (s < 0) for (let i = 0; i < p.count; i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => new T.Vector3().fromBufferAttribute(p, i + k));
          [a, c, b].forEach((v, k) => p.setXYZ(i + k, -v.x, v.y, v.z));
        }
        return toCreasedNormals(q, 0.5);
      };
      add(flip(lid), skin, l).material = skin;
      for (const y of [-LONG + 0.12, -0.9, 0.9, LONG - 0.12]) add(flip(bar(y)), y > -1 && y < 1 ? blue : k.dark, l);
      add(flip(pane), lined, l);
      for (const y of [-LONG + 0.06, LONG]) add(flip(cap(y)), skin, l);
      if (s > 0) { // a sealing strip with latches, where the doors meet
        add(block(-MOUTH, 0, ROUND - FLAT + 0.02, 0.2, 2 * LONG - 0.04, 0.07, 0.02), k.dark, l);
        for (const y of [-1.75, 0, 1.75]) add(block(-MOUTH, y, ROUND - FLAT + 0.06, 0.34, 0.42, 0.09, 0.03), k.yellow, l);
      }
      l.position.set(s * MOUTH, 0, FLAT);
      this.lids.push(l);
      pod.add(l);
    }
    for (const m of [skin, blue, lined]) m.side = T.DoubleSide;
  }

  /** The deck: steel plates, a pit with sliding doors under the pod, and the planet a long way below. */
  private buildDeck(): void {
    const deck = new T.MeshStandardNodeMaterial(), q = positionGeometry.xy; // drawn in the pod's own directions, so the stripes follow it
    const dirt = patches(q.mul(0.21)), fine = patches(q.mul(1.3));
    const seam = (v: T.Node<'float'>, every: number) => smoothstep(0.012, 0.03, v.div(every).fract().sub(0.5).abs().mul(every)).oneMinus();
    const lines = seam(q.x.add(0.7), 2.3).max(seam(q.y, 2.9)), studs = smoothstep(0.1, 0.06, vec2(q.x.mul(3.2).fract().sub(0.5), q.y.mul(3.2).fract().sub(0.5)).length());
    const edge = q.x.abs().sub(PIT.x).max(q.y.sub(PIT.high)).max(q.y.negate().add(PIT.low)), band = smoothstep(0.34, 0.33, edge);
    const slant = smoothstep(0.47, 0.5, q.x.add(q.y).mul(1.7).fract().sub(0.5).abs().mul(2)), paint = band.mul(smoothstep(0.12, 0.3, fine.add(dirt.mul(0.4))));
    const stripes = mix(color(0x14130f), color(0xd2a21a), slant);
    deck.colorNode = Fn(() => mix(mix(color(0x2a3032), color(0x212628), dirt).mul(fine.mul(0.1).add(0.9)).add(studs.mul(0.02).mul(band.oneMinus())), stripes, paint).mul(lines.mul(0.75).oneMinus()))();
    deck.roughnessNode = float(0.6).sub(dirt.mul(0.08)).add(paint.mul(0.1));
    deck.metalnessNode = float(0.55).mul(paint.oneMinus());
    const s = new T.Shape([[-22, -22], [22, -22], [22, 22], [-22, 22]].map(([x, y]) => new T.Vector2(x, y)));
    s.holes.push(new T.Path([[-PIT.x, PIT.low], [PIT.x, PIT.low], [PIT.x, PIT.high], [-PIT.x, PIT.high]].map(([x, y]) => new T.Vector2(x, y))));
    const floor = new T.Mesh(new T.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false }).translate(0, 0, -0.5), deck);
    floor.receiveShadow = true;
    const { kit: k, place } = this, mid = (PIT.low + PIT.high) / 2, tall = PIT.high - PIT.low;
    const add = (g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g, m); o.receiveShadow = true; place.add(o); return o; };
    place.add(floor);
    const hazard = finish(0xffffff, { rough: 0.6, metal: 0.1, worn: 0.4 });
    hazard.colorNode = mix(color(0x14130f), color(0xc2941a), smoothstep(0.47, 0.5, positionGeometry.x.add(positionGeometry.y).mul(1.7).fract().sub(0.5).abs().mul(2)));
    for (const x of [-1, 1]) {
      add(block(x * (PIT.x + 0.1), mid, -1.7, 0.2, tall, 2.6), k.dark);
      add(block(x * (PIT.x - 0.03), mid, -0.75, 0.05, tall, 0.07), new T.MeshBasicMaterial({ color: new T.Color(1.9, 1.25, 0.32) }));
      for (const y of [-1.7, 1.7]) add(block(x * 2, y, -0.12, 0.3, 0.7, 0.45, 0.04), k.yellow).castShadow = true; // the cradle's jaws
      const d = add(block(0, mid, -3.05, PIT.x, tall, 0.2, 0.03), k.mid);
      d.receiveShadow = false; // lit by the strips along the pit, not by the lamps above
      for (let y = -3; y <= 3; y++) d.add(new T.Mesh(block(-x * -0.16, mid + y * 1.2, -2.93, PIT.x - 0.32, 0.14, 0.12, 0.03), k.dark));
      const edge = new T.Mesh(block(-x * (PIT.x / 2 - 0.16), mid, -2.93, 0.3, tall, 0.08, 0.02), hazard);
      d.add(edge);
      this.hatches.push(d);
    }
    for (const y of [PIT.low - 0.1, PIT.high + 0.1]) add(block(0, y, -1.7, PIT.x * 2, 0.2, 2.6), k.dark);
    const far = new T.MeshBasicNodeMaterial();
    far.colorNode = Fn(() => { // the ground from orbit: sea, land and cloud, brighter toward the sunrise
      const p = positionWorld.xy.mul(0.0094), land = patches(p.mul(1.1)), hills = patches(p.mul(9)), drift = p.mul(vec2(1.9, 2.8)).add(vec2(time.mul(0.004), 0.3)), sun = smoothstep(-34, 38, positionWorld.x.add(positionWorld.y));
      const cloud = (at: T.Node<'vec2'>) => smoothstep(0.24, 0.62, patches(at).mul(0.45).add(patches(at.mul(3.1)).mul(0.3)).add(patches(at.mul(8.7)).mul(0.16)).add(patches(at.mul(21)).mul(0.09)).sub(0.16));
      const surface = mix(vec3(0.004, 0.04, 0.075), mix(vec3(0.035, 0.055, 0.03), vec3(0.075, 0.07, 0.04), hills), smoothstep(0.35, 0.6, land.add(hills.sub(0.5).mul(0.3))));
      const shaded = surface.mul(cloud(drift.add(vec2(-0.012, 0.016))).mul(0.55).oneMinus()); // clouds drop shadows on the sea
      return mix(shaded, vec3(0.42, 0.5, 0.54), cloud(drift).mul(0.8)).add(vec3(0.004, 0.018, 0.035)).mul(sun.mul(0.9).add(0.25));
    })();
    const ground = new T.Mesh(new T.PlaneGeometry(200, 200), far);
    ground.position.z = -140;
    this.scene.add(ground);
  }

  private buildTray(): void {
    const { tray, kit: k } = this, w = 4.9, h = 2.86, add = (g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; tray.add(o); return o; };
    const r = (x: number, y: number, c: number) => [[-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]].map(([a, b]) => ({ x: a, y: b }));
    add(plate(r(w / 2 + 0.03, h / 2, 0.16), 0.26, 0.13, 0.03), k.mid);
    add(plate(r(w / 2 + 0.03, h / 2, 0.16), 0.2, 0.32, 0.035, [r(w / 2 - 0.1, h / 2 - 0.12, 0.1)]), k.mid);
    const mat = new T.MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0 });
    const g = positionGeometry, rib = smoothstep(0.7, 1, g.y.div(0.11).fract().sub(0.5).abs().mul(2));
    mat.colorNode = vec3(0.075, 0.084, 0.088).mul(rib.mul(0.6).oneMinus()).mul(patches(g.xy.mul(5)).mul(0.16).add(0.92));
    const pad = add(new T.PlaneGeometry(w - 0.18, h - 0.22), mat);
    pad.position.z = TRAY; pad.castShadow = false;
    for (const x of [-1, 1]) for (const y of [-1, 1]) add(block(x * (w / 2 - 0.3), y * (h / 2 - 0.06), 0.43, 0.36, 0.07, 0.02, 0.006), k.yellow);
    this.scene.add(tray);
  }
}
