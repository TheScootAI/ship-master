import * as T from 'three/webgpu';
import { Fn, mix, mx_noise_float, positionGeometry, positionWorld, smoothstep, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AMMO, type AmmoId } from '../game/config';
import type { Point } from '../game/parts';
import { COMES, DECK, fromPlane, HOVER, RearmRun, type Ammo, type Pylon, type Ray, type Spot3 } from '../game/rearm';
import { casing, depth, shape, sign } from './ammo';
import { reflections } from './bay';
import { assemble, block, finish, kit, patches, plate, stencil, turned, type Kit } from './gear';
import { BACK, Crane, DOOR_Y, EagleBay, LIP } from './eaglebay';
import { smooth } from './planet';

const EYE = { y: 3.8, z: 10.5 };
/** What has to fit in the picture: her tail, the front of the deck, and the tips of her wings. */
const FRAME = { tail: fromPlane({ x: 0, y: 0.7, z: 0.2 }), front: { y: 0.25, z: DECK.front + 0.1 }, tip: fromPlane({ x: 4.1, y: 2.75, z: 0.3 }) };
const WING = 0.3; // how far the underside of the wings is from the middle of the plane
const HOLD = 0.78, CARRY = 0.95, FAR = 12.4; // where a held one hangs: this far under the plane, or this high over the deck, and in between this far from you
const LOOK = -0.09; // how far down you look while she comes in and goes out
const AWAY = -27; // where on the rail the crane picks her up
const FREE = new T.Color(0.5, 0.34, 0.04), CALL = new T.Color(2, 1.35, 0.12), YES = new T.Color(2.6, 2.4, 1.7), NO = new T.Color(2.2, 0.06, 0.02), FULL = new T.Color(0.06, 0.95, 0.28);

const mirror = (o: Point[]): Point[] => [...o, ...o.slice().reverse().map(({ x, y }) => ({ x: -x, y }))];
const pts = (...list: [number, number][]): Point[] => list.map(([x, y]) => ({ x, y }));
/** Round, standing along y, through [height, radius] steps, and flattened front to back. */
const standing = (steps: [number, number][], x = 0, z = 0, deep = 1, sides = 28) => turned(steps, 0, 0, sides).rotateZ(Math.PI / 2).scale(1, 1, deep).translate(x, 0, z);

/**
 * The plane that comes home to be loaded: straight stubby wings, two tail booms and one big scoop. x is across,
 * y along it, z out of its belly.
 */
function plane(k: Kit): T.Group {
  const navy = finish(0x2f4660, { rough: 0.46, metal: 0.35, worn: 0.75 }), cream = finish(0xcfc6ac, { rough: 0.52, metal: 0.15, worn: 0.7 }), coral = finish(0xd9602f, { rough: 0.5, metal: 0.1, worn: 0.6 });
  const g = new T.Group(), add = (parts: T.BufferGeometry[], m: T.Material) => { const o = new T.Mesh(mergeGeometries(parts)!, m); o.castShadow = o.receiveShadow = true; g.add(o); };
  const wing = mirror(pts([0.3, 5.55], [1.15, 5.3], [3.75, 4.75], [4.02, 4.45], [4.02, 3.3], [3.8, 3.12], [0.3, 2.62]));
  const inset = (x0: number, x1: number, y0: number, y1: number, lean = 0) => [-1, 1].map((s) => plate((s > 0 ? (p: Point[]) => p : (p: Point[]) => p.map(({ x, y }) => ({ x: -x, y })).reverse())(pts([x0, y0], [x1, y0 + lean], [x1, y1 + lean], [x0, y1])), 0.03, WING - 0.005, 0.008));
  add([plate(wing, 0.2, WING - 0.12, 0.05)], navy);
  add([
    standing([[1.05, 0], [1.05, 0.3], [1.5, 0.5], [2.6, 0.62], [5, 0.64], [6.2, 0.5], [7, 0.3], [7.5, 0.13], [7.85, 0]], 0, 0.12, 0.85),
    ...[-1, 1].map((s) => standing([[0.75, 0], [0.75, 0.3], [1.1, 0.33], [3, 0.31], [3.7, 0.2], [4, 0]], s * 1.02, 0.02, 0.9)),
  ], cream);
  add([
    ...inset(3.42, 3.72, 3.12, 4.72, -0.03), // stripes near the tips
    standing([[6.5, 0.3], [6.5, 0.425], [6.62, 0.402], [6.62, 0.3]], 0, 0.12, 0.86), standing([[7.42, 0], [7.42, 0.168], [7.5, 0.134], [7.85, 0.004], [7.85, 0]], 0, 0.12, 0.86),
    ...[-1, 1].map((s) => standing([[1.5, 0.3], [1.5, 0.336], [1.72, 0.336], [1.72, 0.3]], s * 1.02, 0.02, 0.9)),
  ], coral);
  add([
    plate(mirror(pts([0, 1.45], [2.1, 1.3], [2.35, 1.05], [2.35, 0.72], [0, 0.72])), 0.1, -0.02, 0.03), // tail
    ...inset(0.75, 3.3, 2.86, 3.02, 0.1), ...inset(1.55, 1.6, 3.1, 5.1, -0.05), ...inset(2.42, 2.47, 3.1, 4.95, -0.05),
    plate(mirror(pts([0, 5.55], [0.44, 5.55], [0.5, 5.3], [0.4, 3.5], [0.25, 3.05], [0, 3.05])), 0.34, 0.62, 0.09), // the scoop
    ...[-1, 1].map((s) => standing([[0.45, 0.2], [0.45, 0.26], [0.8, 0.31], [0.8, 0.2]], s * 1.02, 0.02, 1)),
  ], k.dark);
  add([plate(mirror(pts([0, 5.6], [0.38, 5.6], [0.38, 5.5], [0, 5.5])), 0.22, 0.63, 0.01), ...[-1, 1].map((s) => standing([[0.5, 0], [0.5, 0.24], [0.52, 0.24], [0.52, 0]], s * 1.02, 0.02, 1)), ...[-1, 1].flatMap((s) => [block(s * 0.27, 6.05, 0.525, 0.12, 0.5, 0.03, 0.01)])], k.black);
  add([...[1.9, 2.3].flatMap((y) => [block(0, y, 0.655, 0.5, 0.03, 0.02, 0.005)]), ...[-1, 1].flatMap((s) => [3.4, 4.05, 4.7].map((y) => block(s * 0.62, y, 0.45, 0.05, 0.24, 0.06, 0.012))), ...[-1, 1].map((s) => block(s * 4.0, 4.85, WING - 0.1, 0.05, 0.75, 0.05, 0.015))], k.steel);
  const say = (words: string, w: number, h: number, x: number, y: number, z: number, ink = '#e9e2cc', turn = 0) => { const m = stencil(words, w, h, ink); m.position.set(x, y, z); m.rotation.z = turn + Math.PI; g.add(m); };
  say('LUCKY', 0.62, 0.2, 0, 4, 0.795); say('7', 0.4, 0.5, 0, 4.45, 0.795, '#f0b22a');
  say('NO STEP', 0.55, 0.1, -2.9, 3.2, WING + 0.014); say('NO STEP', 0.55, 0.1, 2.9, 3.2, WING + 0.014);
  return g;
}

/** A rounded frame around a load, seen from the front. */
function outline(wide: number, tall: number, thick: number): T.BufferGeometry {
  const at = (w: number, h: number): Point[] => { const r = w / 2; return Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2 + 0.001; return { x: Math.cos(a) * r, y: Math.sin(a) * r + Math.sign(Math.sin(a)) * (h / 2 - r) }; }); };
  const s = new T.Shape(at(wide, tall).map((p) => new T.Vector2(p.x, p.y)));
  s.holes.push(new T.Path(at(wide - thick * 2, tall - thick * 2).map((p) => new T.Vector2(p.x, p.y))));
  return new T.ShapeGeometry(s);
}

interface Mark { group: T.Group; frame: T.Mesh; ink: T.Color; pylon: Pylon | null }
interface Spark { mesh: T.Mesh; vx: number; vy: number; vz: number; life: number }

/** The hangar: the plane hanging from the crane at the edge of the bay, and the deck under it, covered in ammunition. */
export class Hangar {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(50, 1, 3, 70);
  readonly monitorCamera = new T.PerspectiveCamera(50, 1, 3, 70);
  /** Looks in from the bridge, through the door behind your seat. */
  readonly doorCamera = new T.PerspectiveCamera(50, 1, 3, 90);
  /** Page pixels taken by the readouts. */
  clear = { top: 110, bottom: 56 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private plane: T.Group;
  private bay: EagleBay;
  private marks: Mark[] = [];
  private crane: Crane;
  private models = new Map<Ammo, T.Group>();
  private spares = new Map<AmmoId, T.Group[]>();
  private flames: T.Mesh[] = [];
  private glows: T.Mesh[] = [];
  private smoke: T.Mesh;
  private blown = uniform(0);
  private heat = uniform(0);
  private fire = new T.PointLight(0xff9a4c, 0, 16, 1.3);
  private pop = new T.PointLight(0xffe0a0, 0, 5, 1.6);
  private sparks: Spark[] = [];
  private run: RearmRun | null = null;
  private last = 0;
  private jolt = 0;
  private refused: RearmRun['refused'] = null;
  private shown = new Set<Ammo>();
  private base = new T.Vector3();

  constructor() {
    const { scene, kit: k } = this;
    scene.background = new T.Color(0x050609);
    scene.environment = reflections();
    scene.environmentIntensity = 0.7;
    scene.add(new T.HemisphereLight(0xa9bcd6, 0x2a2118, 0.85));
    const sun = new T.DirectionalLight(0xffe8c4, 3.1);
    sun.position.set(-6, 15, 12);
    sun.target.position.set(0, 2, 2.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 8, bottom: -7, near: 2, far: 32 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2.2;
    // Work lights on the deck, for the underside of the wings.
    const lamp = new T.DirectionalLight(0xffdcae, 2.6), cool = new T.DirectionalLight(0x7fb8ff, 1.3);
    lamp.position.set(-4, -5, 8); cool.position.set(8, -1, 2);
    scene.add(sun, sun.target, lamp, cool, this.fire, this.pop);
    this.buildRoom();
    this.bay = new EagleBay(k, scene);
    this.crane = new Crane(k);
    this.plane = plane(k);
    scene.add(this.crane.group, this.plane);

    const burn = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
    burn.colorNode = Fn(() => { // white at the nozzle, orange below, never still
      const down = uv().y.oneMinus(), off = uv().x.sub(0.5).abs().mul(2), rush = mx_noise_float(vec2(uv().x.mul(5), down.mul(4).sub(time.mul(11)))).mul(0.35);
      const body = smoothstep(down.mul(0.45).add(0.36), 0, off.add(rush.mul(down))).mul(down.oneMinus().max(0).pow(1.5));
      return vec3(2.6, 0.85, 0.2).mul(body).add(vec3(2.6, 2.3, 1.9).mul(body.pow(3)));
    })();
    for (const s of [-1, 1]) {
      const f = new T.Mesh(mergeGeometries([0, 1, 2].map((i) => new T.PlaneGeometry(1.1, 4.6).translate(0, -2.3, 0).rotateY((i * Math.PI) / 3)))!, burn);
      f.position.set(s * 1.02, 0.5, 0.1);
      f.renderOrder = 6;
      this.flames.push(f);
      this.plane.add(f);
    }
    // The nozzles, looking right into them.
    const glow = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    glow.colorNode = Fn(() => { const d = uv().sub(0.5).length().mul(2); return vec3(3, 1.25, 0.35).mul(d.mul(-4.5).exp()).add(vec3(3, 2.6, 2.1).mul(smoothstep(0.3, 0.12, d))).mul(smoothstep(1, 0.5, d)).mul(this.heat); })();
    for (const s of [-1, 1]) { const g = new T.Mesh(new T.PlaneGeometry(2.4, 2.4).rotateX(Math.PI / 2), glow); g.position.set(s * 1.02, 0.4, 0.05); g.renderOrder = 6; this.glows.push(g); this.plane.add(g); }
    // What the engines blow across the deck.
    const puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), age = this.blown, p = positionGeometry.xy, out = vec2(p.x.mul(0.8), p.y.add(4)).length(), front = age.mul(7).add(0.6);
    const curl = patches(vec2(p.x, p.y).mul(0.16).sub(vec2(0, age.mul(-0.22)))).mul(0.6).add(patches(vec2(p.x, p.y).mul(0.5).add(vec2(age.mul(0.2), age.mul(0.5)))).mul(0.4));
    puff.colorNode = mix(vec3(0.28, 0.27, 0.26), vec3(0.62, 0.58, 0.53), curl).add(vec3(1.4, 0.55, 0.14).mul(smoothstep(4, 0, out)).mul(age.mul(-1.6).exp()));
    puff.opacityNode = smoothstep(front, front.sub(2.4), out.add(curl.mul(1.6))).mul(smoothstep(0.12, 0.85, curl)).mul(smoothstep(0, 0.12, age)).mul(age.mul(-1.05).exp()).mul(0.92).mul(smoothstep(5.4, 3.6, p.x.abs())).mul(smoothstep(5.4, 2.4, p.y.abs()));
    this.smoke = new T.Mesh(new T.PlaneGeometry(11, 11), puff);
    this.smoke.rotation.x = -Math.PI / 2;
    this.smoke.scale.y = -1;
    this.smoke.position.set(0, 0.9, 4.4);
    this.smoke.renderOrder = 7;
    scene.add(this.smoke);

    // A frame for each spot under the wings, sized once the order is known.
    for (let i = 0; i < 8; i++) {
      const ink = FREE.clone(), mat = new T.MeshBasicNodeMaterial(), group = new T.Group();
      mat.colorNode = uniform(ink);
      const frame = new T.Mesh(outline(0.6, 1.72, 0.045), mat), rack = assemble(k, { dark: [block(0, 0, 0, 0.16, 0.95, 0.12, 0.03)], steel: [-0.3, 0.3].flatMap((y) => [-1, 1].map((s) => block(s * 0.1, y, 0.05, 0.05, 0.12, 0.1, 0.012))) });
      frame.position.z = 0.02;
      group.add(frame, rack);
      this.plane.add(group);
      this.marks.push({ group, frame, ink, pylon: null });
    }

    const bit = new T.BoxGeometry(0.13, 0.02, 0.02), hot = new T.MeshBasicMaterial({ color: new T.Color(3.4, 2, 0.6), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 40; i++) { const mesh = new T.Mesh(bit, hot); mesh.visible = false; scene.add(mesh); this.sparks.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0 }); }

    const paint = casing();
    for (const kind of Object.keys(AMMO) as AmmoId[]) {
      const body = shape(kind), top = sign(kind);
      this.spares.set(kind, Array.from({ length: 9 }, () => {
        const g = new T.Group(), m = new T.Mesh(body, paint);
        m.castShadow = m.receiveShadow = true;
        g.add(m);
        if (top) g.add(top.clone());
        return g;
      }));
    }
  }

  private buildRoom(): void {
    const { scene, kit: k } = this;

    // The deck: worn plates, and painted lines around where the loads lie.
    const deck = new T.MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0.35 }), at = positionWorld.xz;
    deck.colorNode = Fn(() => {
      const cell = vec2(at.x.div(2.4).add(0.5), at.y.div(1.9)), edge = vec2(cell.x.fract().sub(0.5).abs().mul(2.4), cell.y.fract().sub(0.5).abs().mul(1.9));
      const seam = smoothstep(1.17, 1.19, edge.x).max(smoothstep(0.92, 0.94, edge.y)), wear = patches(at.mul(0.21)), fine = patches(at.mul(1.3)), scratch = patches(vec2(at.x.mul(0.25).add(at.y.mul(0.1)), at.y.mul(2.6))).pow(4);
      const steel = mix(vec3(0.052, 0.054, 0.054), vec3(0.118, 0.118, 0.112), wear.mul(0.65).add(fine.mul(0.35))).add(scratch.mul(0.045));
      const line = smoothstep(0.07, 0.055, at.y.sub(DECK.back - 0.35).abs()).max(smoothstep(0.05, 0.035, at.x.abs().sub(4.25).abs()).mul(smoothstep(DECK.back - 0.4, DECK.back - 0.3, at.y))).mul(smoothstep(0.12, 0.5, fine.add(wear.mul(0.4))));
      const burnt = smoothstep(4.4, 1, vec2(at.x.abs().sub(1.02), at.y.sub(5.5).mul(0.6)).length().add(wear.mul(2.4)));
      return mix(mix(steel, vec3(0.62, 0.42, 0.05), line.mul(0.85)), vec3(0.02, 0.02, 0.022), burnt.mul(0.5)).mul(seam.mul(0.75).oneMinus());
    })();
    deck.roughnessNode = patches(at.mul(0.33)).mul(0.3).add(0.42);
    const floor = new T.Mesh(new T.PlaneGeometry(30, 19 - LIP).rotateX(-Math.PI / 2).translate(0, 0, (19 + LIP) / 2), deck);
    floor.receiveShadow = true;
    scene.add(floor);
    // Warm light from the floods on the gantries, and the cold end of the bay.
    for (const [hex, x, y, z, power] of [[0xffd27a, -4.6, 7.6, -5.2, 26], [0xffd27a, 4.6, 7.6, -5.2, 26], [0x8fa8ff, 0, 3, -9, 40]]) { const wash = new T.PointLight(hex, power, 13, 1.4); wash.position.set(x, y, z); scene.add(wash); }
    // Things nobody has tidied away, along both sides.
    const cart = assemble(k, { orange: [block(0, 0.55, 0, 0.8, 0.62, 0.55, 0.04)], steel: [0, 1, 2].map((i) => block(0, 0.36 + i * 0.2, 0.285, 0.7, 0.15, 0.03, 0.01)), dark: [block(0, 0.9, 0, 0.86, 0.05, 0.6, 0.015), ...[-0.3, 0.3].flatMap((x) => [-0.18, 0.18].map((z) => turned([[-0.04, 0], [-0.04, 0.11], [0.04, 0.11], [0.04, 0]], 0.11, z, 14).translate(x, 0, 0)))] });
    cart.position.set(4.5, 0, -1.35); cart.rotation.y = -0.35; scene.add(cart);
    const drums = assemble(k, { olive: [standing([[0, 0], [0, 0.29], [0.3, 0.29], [0.32, 0.31], [0.35, 0.29], [0.6, 0.29], [0.62, 0.31], [0.65, 0.29], [0.9, 0.29], [0.9, 0]], -3.5, 0.2), standing([[0, 0], [0, 0.29], [0.3, 0.29], [0.32, 0.31], [0.35, 0.29], [0.6, 0.29], [0.62, 0.31], [0.65, 0.29], [0.9, 0.29], [0.9, 0]], -2.86, -0.15)], dark: [standing([[0.9, 0], [0.9, 0.05], [0.93, 0.05], [0.93, 0]], -3.38, 0.28)] });
    drums.position.set(-1.1, 0, -1.4); scene.add(drums);
    const hose = new T.CatmullRomCurve3([[-4.4, 0.06, -1.5], [-3, 0.06, -1.1], [-1.2, 0.06, -1.55], [0.6, 0.06, -1.15], [2, 0.06, -1.6], [3.4, 0.06, -1.2], [5.4, 0.06, -1.7]].map(([x, y, z]) => new T.Vector3(x, y, z)));
    const pipe = new T.Mesh(new T.TubeGeometry(hose, 90, 0.055, 8), k.rubber); pipe.castShadow = pipe.receiveShadow = true; scene.add(pipe);
  }

  resize(w: number, h: number): void {
    if (this.size.w === w && this.size.h === h && this.base.z && this.fitted === `${this.clear.top}.${this.clear.bottom}`) return;
    this.size = { w, h };
    this.fitted = `${this.clear.top}.${this.clear.bottom}`;
    const { top, bottom } = this.clear, down = (p: { y: number; z: number }) => Math.atan2(EYE.y - p.y, EYE.z - p.z), high = down(FRAME.tail), low = down(FRAME.front);
    // Find the lens and the tilt that put her tail under the readouts and the front of the deck above the bottom ones.
    let tilt = (high + low) / 2, px = 1;
    for (let i = 0; i < 40; i++) {
      const span = Math.tan(low - tilt) - Math.tan(high - tilt), deep = Math.hypot(EYE.y - FRAME.tip.y, EYE.z - FRAME.tip.z) * Math.cos(down(FRAME.tip) - tilt);
      px = Math.min((h - top - bottom) / span, ((w / 2 - 3) / FRAME.tip.x) * deep);
      const middle = (Math.tan(low - tilt) + Math.tan(high - tilt)) / 2 * px, want = (top - bottom) / 2; // below the middle of the page
      tilt += Math.atan((middle - want) / px) * 0.8;
    }
    const fov = (2 * Math.atan(h / 2 / px) * 180) / Math.PI;
    this.camera.fov = fov; this.camera.aspect = w / h;
    this.monitorCamera.aspect = 0.82 / 0.56;
    this.monitorCamera.fov = w / h < 0.82 / 0.56 ? fov : (2 * Math.atan((Math.tan((fov * Math.PI) / 360) * (w / h)) / (0.82 / 0.56)) * 180) / Math.PI;
    this.base.set(0, EYE.y, EYE.z);
    for (const c of [this.camera, this.monitorCamera]) { c.updateProjectionMatrix(); c.position.copy(this.base); c.rotation.set(-tilt, 0, 0); c.updateMatrixWorld(); }
    this.tilt = tilt;
  }
  private tilt = 0;
  private fitted = '';

  /** The line of sight through a spot on the page. */
  ray(x: number, y: number): Ray {
    const way = new T.Vector3((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    return { from: { x: this.base.x, y: this.base.y, z: this.base.z }, way: { x: way.x, y: way.y, z: way.z } };
  }
  /** Where a held one goes for a finger on this spot: over the deck, or up under the wings, and never far off between the two. */
  carry(x: number, y: number): Spot3 {
    const { from, way } = this.ray(x, y), belly = fromPlane({ x: 0, y: 0, z: HOLD }), out = fromPlane({ x: 0, y: 0, z: HOLD + 1 }), n = { y: out.y - belly.y, z: out.z - belly.z };
    const down = way.y < -0.01 ? (CARRY - from.y) / way.y : FAR, face = way.y * n.y + way.z * n.z, up = face < -0.01 ? ((belly.y - from.y) * n.y + (belly.z - from.z) * n.z) / face : FAR;
    const k = Math.min(FAR, down, up);
    return { x: from.x + way.x * k, y: from.y + way.y * k, z: from.z + way.z * k };
  }
  /** Where a held one goes to be hung on this spot. */
  under(p: Pylon): Spot3 { return fromPlane({ x: p.x, y: p.y, z: HOLD }); }
  /** Page position of a place in the hangar. */
  toPage(p: Spot3): Point {
    const v = new T.Vector3(p.x, p.y, p.z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }

  /** How you are looking at it now, for the bridge camera to arrive with. */
  get gaze(): { pitch: number; focal: number } { return { pitch: this.camera.rotation.x, focal: this.size.h / 2 / Math.tan((this.camera.fov * Math.PI) / 360) }; }
  /** Puts the door camera where the bridge camera is. The bay lies behind the bridge, so it is turned around, and `ledge` is the bridge's name for the spot you play from. */
  lookFrom(eye: T.PerspectiveCamera, ledge: { y: number; z: number }): void {
    const c = this.doorCamera, p = eye.position;
    c.position.set(-p.x, EYE.y + p.y - ledge.y, EYE.z + ledge.z - p.z);
    c.quaternion.setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI).multiply(eye.quaternion);
    c.fov = eye.fov; c.aspect = eye.aspect; c.view = eye.view ? { ...eye.view } : null;
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  update(run: RearmRun, dt: number, still: boolean): void {
    if (run !== this.run) this.begin(run);
    const t = run.time, step = Math.max(0, t - this.last), gone = run.leaving;
    this.last = t;
    // The crane carries her in backwards from the far end and stops over the deck, and she swings a little.
    const come = 1 - Math.max(0, Math.min(1, (t - 0.7) / (COMES - 0.85))), after = t - COMES + 0.15, swing = after > 0 && !still ? 0.045 * Math.exp(-after * 2.6) * Math.sin(after * 6.5) : 0;
    const along = AWAY * come ** 2 * (1.6 - 0.6 * come), freed = t - run.doneAt;
    this.crane.set(along, smooth(0.1, 0.55, freed), 1.6 * smooth(0.35, 0.95, freed));
    // Let go, she drops clear of it, lights her engines and goes out at the far end.
    const fall = gone > 0 ? 1.5 * smooth(0, 0.75, gone) : 0, race = Math.max(0, gone - 0.3), ahead = 5 * race ** 2 + 5.5 * race ** 3, level = smooth(0.05, 0.9, gone);
    this.place(along - ahead, -fall - (HOVER.y - 1.5 - DOOR_Y) * smooth(9, -BACK, ahead), swing - HOVER.dip * level, gone > 0 && !still ? 0.1 * Math.sin(race * 5) * level : 0);
    this.plane.visible = this.plane.position.z > BACK - 6;
    const lit = smooth(0.05, 0.35, gone), ember = 0.12 * smooth(COMES + 6, COMES - 1, t);
    for (const f of this.flames) { f.visible = lit > 0; f.scale.set(0.75 + 0.5 * lit, lit * (still ? 1 : 1 + 0.07 * Math.sin(t * 83)), 0.75 + 0.5 * lit); }
    for (const g of this.glows) { g.visible = lit + ember > 0.01; g.scale.setScalar(0.4 + 0.75 * lit + 0.05 * ahead ** 0.6); }
    this.heat.value = lit + ember;
    this.bay.update(t);
    this.fire.position.set(0, this.plane.position.y - 0.8, this.plane.position.z + 4.6);
    this.fire.intensity = 80 * lit * Math.exp(-ahead * 0.05);
    this.blown.value = Math.max(0, gone - 0.1);
    this.smoke.visible = this.blown.value > 0;

    if (this.shown.size !== run.pylons.filter((p) => p.ammo).length) for (const p of run.pylons) if (p.ammo && !this.shown.has(p.ammo)) { this.shown.add(p.ammo); this.burst(p, 1); }
    if (run.refused !== this.refused) { this.refused = run.refused; if (run.refused) this.burst(run.refused.pylon, 0.55); }
    for (const a of run.ammo) this.pose(run, a);
    const { held, near } = run, right = !!held && run.wants(held.kind), wave = still ? 0.6 : 0.5 + 0.5 * Math.sin(t * 9);
    for (const m of this.marks) {
      const { pylon } = m;
      if (!pylon) continue;
      const no = run.refused?.pylon === pylon && t - run.refused.at < 0.5, want = pylon.ammo ? FULL : no ? NO : near === pylon ? (right ? YES : NO) : FREE;
      m.ink.lerp(want === FREE && right ? new T.Color().copy(FREE).lerp(CALL, wave) : want, Math.min(1, dt * 16));
      m.frame.scale.setScalar(near === pylon && right && !still ? 1.06 : 1);
      m.group.position.x = -pylon.x + (no && !still ? 0.05 * Math.sin((t - run.refused!.at) * 70) : 0);
    }
    this.pop.intensity *= Math.exp(-step * 8);
    this.jolt *= Math.exp(-step * 9);
    for (const s of this.sparks) {
      s.mesh.visible = s.life > 0;
      if (s.life <= 0) continue;
      s.life -= step; s.vy -= 12 * step;
      s.mesh.position.x += s.vx * step; s.mesh.position.y += s.vy * step; s.mesh.position.z += s.vz * step;
      s.mesh.scale.x = Math.max(0.05, s.life * 2.4);
    }
    // You look down the bay as she comes in, then at the work, and after her when she leaves.
    const look = still ? 0 : Math.max(smooth(COMES - 0.1, COMES - 1.7, t), 0.8 * smooth(0.35, 1.5, gone)), tilt = this.tilt + (LOOK - this.tilt) * look;
    const shake = still ? 0 : this.jolt * 0.045 + 0.07 * lit * Math.exp(-ahead * 0.12);
    for (const c of [this.camera, this.monitorCamera]) { c.position.set(this.base.x + shake * Math.sin(t * 91), this.base.y + shake * Math.sin(t * 77), this.base.z); c.rotation.x = -tilt; c.updateMatrixWorld(); }
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const f of [...this.flames, ...this.glows]) { f.visible = true; f.scale.setScalar(1); }
    this.smoke.visible = true;
    for (const s of this.sparks) s.mesh.visible = true;
  }

  private nose = new T.Vector3(); private face = new T.Vector3(); private side = new T.Vector3(); private frame = new T.Matrix4();
  /** Puts the plane in the bay, this far from where it is loaded. `lift` turns its nose up, and `bank` rolls it. */
  private place(z: number, y: number, lift: number, bank: number): void {
    const { plane, nose, face } = this, a = HOVER.dip + lift;
    nose.set(0, -Math.sin(a), -Math.cos(a)); face.set(0, -Math.cos(a), Math.sin(a));
    plane.quaternion.setFromRotationMatrix(this.frame.makeBasis(this.side.set(-1, 0, 0), nose, face));
    plane.rotateY(bank);
    // It turns about its middle, or about the rail while it swings from the crane.
    plane.position.set(0, HOVER.y + y, z).addScaledVector(nose, -HOVER.at);
    plane.updateMatrixWorld();
  }
  private pose(run: RearmRun, a: Ammo): void {
    const g = this.models.get(a)!, { nose, face, side } = this, up = a.pylon ? 1 : a.up, m = this.plane.matrixWorld.elements;
    // Lying, its sign looks up. Under a wing, it points the way the plane does and its sign looks down at you.
    const e = up * up * (3 - 2 * up), c = Math.cos(a.pitch), roll = a.roll * (1 - e);
    nose.set(Math.cos(a.yaw) * c, Math.sin(a.pitch), -Math.sin(a.yaw) * c).lerp(this.aim.set(m[4], m[5], m[6]), e).normalize();
    face.set(0, 1, 0).applyAxisAngle(nose, Math.PI * e * e).lerp(this.aim.set(m[8], m[9], m[10]), e);
    face.addScaledVector(nose, -face.dot(nose)).normalize();
    side.crossVectors(face, nose);
    face.multiplyScalar(Math.cos(roll)).addScaledVector(side, Math.sin(roll));
    side.crossVectors(face, nose);
    g.quaternion.setFromRotationMatrix(this.frame.makeBasis(nose, side, face));
    g.visible = true;
    if (!a.pylon) { g.position.set(a.x, a.y, a.z); return; }
    const k = Math.max(0, 1 - (run.time - a.inAt) / 0.1), rest = (a.pylon.x ? WING : 0.81) + depth(a.kind) + 0.03;
    this.plane.localToWorld(g.position.set(-a.pylon.x, a.pylon.y, rest)).lerp(this.aim.set(a.x, a.y, a.z), k);
    g.visible = this.plane.visible;
  }
  private aim = new T.Vector3();

  private burst(p: Pylon, size: number): void {
    this.jolt = Math.max(this.jolt, size);
    this.plane.localToWorld(this.pop.position.set(-p.x, p.y, 1.5)); this.pop.intensity = 9 * size;
    this.pop.color.set(size < 1 ? 0xff4020 : 0xffe0a0);
    this.sparks.filter((s) => s.life <= 0).slice(0, size < 1 ? 10 : 18).forEach((s, i, all) => {
      const a = (i / all.length) * Math.PI * 2 + Math.sin(i * 7) * 0.4, pace = 1.5 + 2 * Math.abs(Math.sin(i * 5.3));
      this.plane.localToWorld(s.mesh.position.set(Math.cos(a) * 0.3 - p.x, p.y + Math.sin(a) * 0.75, WING + 0.2));
      s.vx = Math.cos(a) * pace; s.vy = -0.4; s.vz = -Math.sin(a) * pace;
      s.life = 0.26 + 0.22 * Math.abs(Math.sin(i * 9.7));
      s.mesh.rotation.set(0, a, 0);
    });
  }

  /** Sets the hangar up for a new run. */
  private begin(run: RearmRun): void {
    this.run = run; this.last = run.time; this.jolt = 0; this.refused = null;
    this.shown.clear(); this.models.clear();
    for (const s of this.sparks) s.life = 0;
    const free = new Map([...this.spares].map(([k, list]) => [k, [...list]]));
    for (const list of this.spares.values()) for (const g of list) g.removeFromParent();
    for (const a of run.ammo) {
      const list = free.get(a.kind)!, g = list.shift() ?? this.spares.get(a.kind)![0].clone();
      this.scene.add(g);
      this.models.set(a, g);
    }
    const big = run.order.some((w) => w.kind === 'heavy');
    this.marks.forEach((m, i) => {
      const p = m.pylon = run.pylons[i] ?? null;
      m.group.visible = !!p;
      if (!p) return;
      m.frame.geometry.dispose();
      m.frame.geometry = outline(p.x ? 0.68 : 0.74, big ? 2 : 1.8, 0.05);
      m.group.position.set(-p.x, p.y, p.x ? WING + 0.05 : 0.86);
      m.ink.copy(FREE);
    });
  }
}
