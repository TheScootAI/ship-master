import * as T from 'three/webgpu';
import { Fn, attribute, float, mix, mx_noise_float, positionLocal, smoothstep, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CANISTERS, ClusterRun } from '../game/cluster';
import { FALL, type EagleRun } from '../game/eagle';
import { GasRun } from '../game/gas';
import { SmokeRun } from '../game/smoke';
import { StrafeRun } from '../game/strafe';
import { HeavyRun } from '../game/heavy';
import { EACH, RocketRun, VOLLEYS, type Rocket } from '../game/rockets';
import { burnt, jetPaint, light, noise, paint } from './daylight';
import { eagle1Shape, MOUNTS, NOZZLE, SHADOW, WING, worn } from './eagle1';
import { snapped, sprig } from './grove';
import { smooth } from './planet';

const HIGH = 40; // meters up
const CLEAR = 30; // kept over any ground higher than the valley floor
const SCALE = 0.62;
const BANK = 0.95; // radians over at full stick
const PITCH = [-0.36, -0.52]; // the camera looks down more as the beacon gets close
const RED = new T.Color(1.9, 0.16, 0.08), PALE = new T.Color(0.95, 0.95, 0.85), READY = new T.Color(1.9, 1.5, 0.2), MIND = new T.Color(2.2, 0.12, 0.05), LANE = new T.Color(1.7, 1.35, 0.25), BREEZE = new T.Color(0.75, 1.5, 0.12);
const MOST = CANISTERS; // bombs in one go
const PODS = 4; // of rockets, under the wings
const LINKS = 26, TRAIL = 1.5; // pieces in the smoke behind a rocket, and seconds until it is gone
const LENS = 1.4; // for the rockets: a longer one, from further back, because what they are for is a long way ahead
const CHEVRONS = 22, APART = 14; // along the lane for the smoke, and meters from one to the next

type Place = (x: number, y: number, up: number) => T.Vector3;
/** Outline points, right side first: [across, along]. */
type Outline = [number, number][];

const heat = (g: T.BufferGeometry, temp: number): T.BufferGeometry => {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  flat.computeVertexNormals(); // hard edges, like folded metal
  flat.setAttribute('temp', new T.BufferAttribute(new Float32Array(flat.attributes.position.count).fill(temp), 1));
  return flat;
};
/** A flat plate cut to an outline. */
const slab = (points: Outline, thick: number, temp: number) =>
  heat(new T.ExtrudeGeometry(new T.Shape(points.map(([x, z]) => new T.Vector2(x, z))), { depth: thick, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, thick / 2, 0), temp);
/** A hull through eight-sided slices: [along, half width, top, bottom]. */
function loft(slices: [number, number, number, number][], temp: number, shift = 0): T.BufferGeometry {
  const ring = ([z, w, top, low]: [number, number, number, number]) => {
    const mid = (top + low) / 2, h = (top - low) / 2;
    return [[0.5, 1], [1, 0.25], [1, -0.3], [0.6, -1], [-0.6, -1], [-1, -0.3], [-1, 0.25], [-0.5, 1]].map(([x, y]) => [shift + x * w, mid + y * h, z]);
  };
  const out: number[] = [], rings = slices.map(ring);
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < 8; k++) {
    const a = rings[i][k], b = rings[i][(k + 1) % 8], c = rings[i + 1][k], d = rings[i + 1][(k + 1) % 8];
    out.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(out), 3));
  g.setAttribute('uv', new T.BufferAttribute(new Float32Array((out.length / 3) * 2), 2));
  return heat(g, temp);
}
const mirror = (points: Outline): Outline => points.map(([x, z]) => [-x, z]);

const bomb = () => mergeGeometries([
  heat(new T.CapsuleGeometry(0.3, 1.7, 3, 8).rotateX(Math.PI / 2), 0.32),
  heat(new T.SphereGeometry(0.24, 8, 6).translate(0, 0, -0.98), 1.5), // the fuse
  ...[0, 1].map((k) => heat(new T.BoxGeometry(0.8, 0.06, 0.5).rotateZ(Math.PI / 4 + (k * Math.PI) / 2).translate(0, 0, 1.1), 0.32)),
])!;

/** A pod of seven rockets: a blue honeycomb with their noses looking out, as it lies in the bay. */
const pod = () => {
  const seats: [number, number][] = [[0, 0], ...Array.from({ length: 6 }, (_, i): [number, number] => [Math.cos((i * Math.PI) / 3) * 0.27, Math.sin((i * Math.PI) / 3) * 0.27])];
  const drum = (r: number, long: number, z: number, temp: number, sides = 6) => heat(new T.CylinderGeometry(r, r, long, sides).rotateX(Math.PI / 2).translate(0, 0, z), temp);
  return mergeGeometries([drum(0.47, 2.1, 0, 0.6), drum(0.5, 0.14, -0.72, 0.9), drum(0.5, 0.14, 0.72, 0.9), drum(0.36, 0.2, 1.1, 0.3), ...seats.flatMap(([x, y]) => [drum(0.115, 0.06, -1.06, 0.3, 10).translate(x, y, 0), heat(new T.ConeGeometry(0.085, 0.3, 8).rotateX(-Math.PI / 2).translate(x, y, -1.18), 1.3)])])!;
};
/** One of them on its way, nose to -z. */
const rocket = () => mergeGeometries([
  heat(new T.CylinderGeometry(0.13, 0.13, 1.5, 8).rotateX(Math.PI / 2), 0.9), heat(new T.ConeGeometry(0.13, 0.45, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.97), 1.3),
  ...[0, 1].map((k) => heat(new T.BoxGeometry(0.72, 0.03, 0.34).rotateZ(Math.PI / 4 + (k * Math.PI) / 2).translate(0, 0, 0.66), 0.3)),
])!;

/** The 500kg: as long as a car, with a blunt nose, yellow bands and four fins that spring open. The nose is at the front, the middle at zero. */
const bigBomb = () => mergeGeometries([
  loft([[-2.5, 0.08, 0.08, -0.08], [-2.3, 0.3, 0.3, -0.3], [-1.7, 0.52, 0.52, -0.52], [-0.9, 0.62, 0.62, -0.62]], 0.32),
  loft([[-0.9, 0.63, 0.63, -0.63], [-0.55, 0.63, 0.63, -0.63]], 0.95),
  loft([[-0.55, 0.62, 0.62, -0.62], [0.75, 0.6, 0.6, -0.6]], 0.34),
  loft([[0.75, 0.61, 0.61, -0.61], [0.95, 0.58, 0.58, -0.58]], 0.95),
  loft([[0.95, 0.57, 0.57, -0.57], [2.1, 0.3, 0.3, -0.3], [2.5, 0.26, 0.26, -0.26]], 0.3),
])!;
/** One fin, hinged where it meets the tail. */
const fin = () => slab([[0, 0], [1.05, 0.55], [1.05, 1.15], [0, 1]], 0.09, 0.34);

/** Blue steel, with bands and noses in the colors they have in the bay. */
const tubes = () => { const m = new T.MeshBasicNodeMaterial(); m.fragmentNode = Fn(() => { const k = attribute<'float'>('temp', 'float'); return vec4(mix(mix(mix(vec3(0.04, 0.042, 0.046), vec3(0.05, 0.15, 0.27), smoothstep(0.4, 0.5, k)), vec3(0.42, 0.42, 0.4), smoothstep(0.7, 0.8, k)), vec3(0.8, 0.24, 0.03), smoothstep(1.1, 1.2, k)).mul(light(1, 0.3)), 1); })(); return m; };

/** Smoke for that many rockets. `puff` is how far across, meters along, how old (0 to 1), and something different for each. */
const wakes = (many: number) => {
  const g = new T.BufferGeometry(), corners = many * (LINKS + 1) * 2, index: number[] = [], m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide });
  for (const [name, size] of [['position', 3], ['puff', 4]] as const) g.setAttribute(name, new T.BufferAttribute(new Float32Array(corners * size), size));
  for (let i = 0; i < many; i++) for (let k = 0; k < LINKS; k++) { const v = i * (LINKS + 1) * 2 + k * 2; index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
  g.setIndex(index);
  const p = attribute<'vec4'>('puff', 'vec4'), lump = noise(vec2(p.y.mul(0.5).add(p.w), p.x.mul(0.5).add(p.w)), 5).r, body = float(1).sub(p.x.abs()), hot = smoothstep(0, 0.07, p.z).oneMinus();
  m.colorNode = mix(vec3(0.62, 0.6, 0.57).mul(lump.mul(0.5).add(0.6)), vec3(2.4, 1.05, 0.28), hot);
  m.opacityNode = smoothstep(0, 9, p.y).mul(smoothstep(lump.mul(0.8).mul(p.z.mul(0.6).add(0.5)), 0.9, body)).mul(float(1).sub(p.z).max(0).pow(1.4)).mul(0.85); // and it thins out toward the wing, so it has no cut end
  const mesh = new T.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = 7;
  return mesh;
};

/** Everything only the Eagle run needs: the jet, its bombs, the beacon, the sight on the ground, and the camera behind it all. */
export class Flight {
  readonly group = new T.Group();
  private jet = new T.Group();
  private shadow: T.Mesh;
  /** How that is drawn: over everything, and among the tall pines, for the guns. */
  private shade: T.Material[];
  private flames: T.Mesh[] = [];
  private bombs: T.Mesh[];
  private shapes: Record<'bomb' | 'cluster' | 'smoke' | 'gas' | 'pod', [T.BufferGeometry, T.Material]>;
  private rockets: T.Mesh[];
  private wakes: T.Mesh;
  private lane: T.Mesh[]; // the way to fly for the smoke
  private laneMat: T.MeshBasicMaterial;
  private trail: T.Mesh[]; // where the wind will take the gas
  private ghost: T.Mesh; // where the wind will have taken the gas
  private ours: T.Mesh[];
  private trailMat: T.MeshBasicMaterial;
  private aim = new T.Vector3(); // what the camera watches while smoke or gas stands
  private hang = 0; // how far the camera has dropped back to watch the bomblets
  private big = new T.Group();
  private fins: T.Mesh[] = [];
  private vapor: T.Mesh[] = []; // white lines off the wing tips
  private tree = snapped(); // that she brings home, if it comes to that
  private leaves: T.Object3D[] = [];
  private burn = 0; // how far the burners are lit
  private cut = false; // looking back at it from in front of the jet
  private drift = new T.Vector3();
  private beam: T.Mesh;
  private light: T.Mesh;
  private rings: T.Mesh[];
  private sight = new T.Group();
  private sightMat: T.MeshBasicMaterial;
  private frame: T.Mesh;
  private ticks: T.Mesh[];
  private run: EagleRun | null = null;
  private yaw = 0;
  private lift = 0; // extra height to get over hills and mountains
  private released = HIGH;
  private at = new T.Vector3();
  private look = new T.Euler(0, 0, 0, 'YXZ');
  private from = new T.Vector3(); // the camera when the bombs went

  constructor(glow: T.Texture) {
    const adding = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false } as const;
    const skin = new T.MeshBasicNodeMaterial({ transparent: true, side: T.DoubleSide }); // drawn after the marks on the ground, so it covers them
    skin.fragmentNode = jetPaint(worn(), attribute<'vec4'>('skin', 'vec4'));
    const casing = new T.MeshBasicNodeMaterial();
    casing.fragmentNode = vec4(paint(), 1);
    const hull = new T.Mesh(eagle1Shape({ racks: true }), skin);
    this.jet.add(hull);
    const flame = new T.MeshBasicNodeMaterial({ ...adding, side: T.DoubleSide });
    flame.colorNode = Fn(() => { // hot at the nozzle, thinning out behind, with the bright knots of a jet exhaust. Seen edge-on its corners can lie far outside 0 to 1, which once lit up the whole picture for a frame
      const back = uv().y.oneMinus().clamp(0, 1), off = uv().x.sub(0.5).abs().mul(2), wide = back.mul(0.5).add(0.32);
      const body = float(1).sub(smoothstep(0, 1, off.div(wide))).mul(back.oneMinus().max(0).pow(2.6)), knots = back.mul(34).sub(time.mul(3)).sin().mul(0.22).add(0.9);
      return vec3(2.6, 0.95, 0.28).mul(body).mul(knots).add(vec3(2, 1.8, 1.5).mul(body.pow(5))).mul(mx_noise_float(vec2(time.mul(22), back.mul(3))).mul(0.25).add(1));
    })();
    const plume = new T.PlaneGeometry(1.35, 7).translate(0, -3.5, 0).rotateX(-Math.PI / 2); // uv.y 1 at the nozzle
    for (const x of [NOZZLE.x, -NOZZLE.x]) for (const roll of [0, Math.PI / 2]) {
      const f = new T.Mesh(plume, flame);
      f.position.set(x, NOZZLE.y, NOZZLE.z - 0.15); f.rotation.z = roll;
      this.flames.push(f);
      this.jet.add(f);
    }
    const mist = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide });
    mist.fragmentNode = Fn(() => {
      const back = uv().y.oneMinus().clamp(0, 1), off = uv().x.sub(0.5).abs().mul(2);
      return vec4(vec3(1.15, 1.1, 1.05), float(1).sub(smoothstep(0.1, 1, off)).mul(back.oneMinus().max(0).pow(1.7)).mul(smoothstep(0, 0.03, back)).mul(0.6));
    })();
    const line = new T.PlaneGeometry(0.55, 34).translate(0, -17, 0).rotateX(-Math.PI / 2);
    for (const x of [WING.tip.x, -WING.tip.x]) for (const roll of [0, Math.PI / 2]) {
      const v = new T.Mesh(line, mist);
      v.position.set(x, WING.y, WING.tip.back); v.rotation.z = roll; v.renderOrder = 10; v.visible = false;
      this.vapor.push(v);
      this.jet.add(v);
    }
    // What the pines leave on her: a few branches along the front of the wings, or one whole tree through the middle of one.
    this.leaves = [[-5.5, -0.35, 0.9], [-3.4, -0.8, 0.7], [-0.35, -4.6, 0.55], [2.7, -1, 0.75], [4.7, -0.55, 1]].map(([x, z, size], i) => {
      const o = sprig();
      o.position.set(x, WING.y - 0.12, z); o.rotation.set(0.9 + i * 0.13, i * 1.3, (i % 2 ? 0.5 : -0.4)); o.scale.setScalar(size);
      return o;
    });
    this.jet.add(this.tree, ...this.leaves);
    this.jet.scale.setScalar(SCALE);
    // Its shadow, with the soft edge a shadow has from this high up.
    const c = document.createElement('canvas'), g = c.getContext('2d')!, N = 128, k = N / 18;
    c.width = c.height = N;
    g.shadowColor = '#000'; g.shadowBlur = 7; g.shadowOffsetX = 1000; // drawn off to the side, so only the blur lands on the picture
    g.beginPath();
    [...SHADOW, ...mirror(SHADOW).reverse()].forEach(([x, z], i) => { if (i) g.lineTo(x * k + N / 2 - 1000, z * k + N / 2); else g.moveTo(x * k + N / 2 - 1000, z * k + N / 2); });
    g.fill();
    const dark = new T.MeshBasicMaterial({ color: 0x04060a, map: new T.CanvasTexture(c), transparent: true, opacity: 0.62, depthTest: false, depthWrite: false });
    const low = dark.clone(); low.depthTest = true; this.shade = [dark, low];
    this.shadow = new T.Mesh(new T.PlaneGeometry(18 * SCALE, 18 * SCALE).rotateX(-Math.PI / 2), dark);
    // Fat steel drums, with a band and a tail in the color they lie in the bay in: cream, pale and green.
    const drum = () => mergeGeometries([heat(new T.CapsuleGeometry(0.34, 1.5, 4, 14).rotateX(Math.PI / 2), 0.32), heat(new T.CylinderGeometry(0.2, 0.33, 0.5, 14).rotateX(Math.PI / 2).translate(0, 0, 1.05), 0.32), ...[0, 1].map((k) => heat(new T.BoxGeometry(0.72, 0.04, 0.3).rotateZ(Math.PI / 4 + (k * Math.PI) / 2).translate(0, 0, 1.2), 0.32))])!;
    const tin = (r: number, g: number, b: number) => { const m = new T.MeshBasicNodeMaterial(); m.fragmentNode = Fn(() => { const z = positionLocal.z, band = smoothstep(0.52, 0.56, z).add(smoothstep(-0.5, -0.46, z).mul(smoothstep(-0.12, -0.16, z))).min(1); return vec4(mix(vec3(0.075, 0.08, 0.085), vec3(r, g, b), band).mul(light(1, 0.3)), 1); })(); return m; }, can = drum();
    this.shapes = { bomb: [bomb(), casing], cluster: [can, tin(0.36, 0.31, 0.2)], smoke: [can, tin(0.3, 0.33, 0.34)], gas: [can, tin(0.1, 0.23, 0.05)], pod: [pod(), tubes()] };
    const dart = rocket(), coat = tubes();
    this.rockets = Array.from({ length: VOLLEYS * EACH * 3 }, () => new T.Mesh(dart, coat)); // three salvos can be on their way at once
    this.wakes = wakes(this.rockets.length);
    this.bombs = Array.from({ length: MOST }, () => { const m = new T.Mesh(...this.shapes.bomb); m.scale.setScalar(0.85); return m; });
    const blade = fin();
    this.big.add(new T.Mesh(bigBomb(), casing), ...[0, 1, 2, 3].map((k) => {
      const hinge = new T.Group(), f = new T.Mesh(blade, casing);
      hinge.rotation.z = Math.PI / 4 + (k * Math.PI) / 2;
      f.position.set(0.24, 0, 1.4);
      hinge.add(f); this.fins.push(f);
      return hinge;
    }));

    const pillar = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide });
    pillar.fragmentNode = Fn(() => {
      const off = uv().x.sub(0.5).abs().mul(2), up = uv().y, pulse = up.mul(26).sub(time.mul(5)).sin().mul(0.16).add(0.9);
      const body = off.oneMinus().max(0); // hides the bright sky behind it, or it would wash out to pink
      return vec4(vec3(2.4, 0.07, 0.03).add(vec3(2.4, 1.1, 0.7).mul(body.pow(6))).mul(pulse), smoothstep(0, 0.55, body).mul(up.oneMinus().max(0).pow(1.1)).mul(up.mul(190).div(this.tip.max(0.01)).clamp(0, 1)).mul(0.95));
    })();
    this.beam = new T.Mesh(new T.PlaneGeometry(1, 190).translate(0, 95, 0), pillar);
    const pool = new T.MeshBasicNodeMaterial({ ...adding, depthTest: false });
    pool.colorNode = vec3(1, 0.05, 0.02).mul(texture(glow, uv()).a.pow(1.5));
    this.light = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pool);
    const mark = (c: T.Color, opacity = 1) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false });
    const flat = (g: T.BufferGeometry, m: T.Material) => new T.Mesh(g.rotateX(-Math.PI / 2), m);
    this.rings = [flat(new T.RingGeometry(0.9, 1, 48), mark(RED)), flat(new T.RingGeometry(0.95, 1, 48), mark(RED, 0.7))];
    this.sightMat = mark(PALE.clone());
    this.frame = new T.Mesh(new T.PlaneGeometry(1, 1), this.sightMat);
    this.ticks = Array.from({ length: MOST }, () => flat(new T.CircleGeometry(0.55, 14), this.sightMat));
    this.sight.add(this.frame, ...this.ticks);
    const chevron = new T.ShapeGeometry(new T.Shape([[0, 1.6], [2.4, -0.7], [2.4, -1.9], [0, 0.4], [-2.4, -1.9], [-2.4, -0.7]].map(([x, y]) => new T.Vector2(x, y)))).rotateX(-Math.PI / 2);
    this.laneMat = mark(LANE.clone()); this.trailMat = mark(BREEZE.clone());
    this.lane = Array.from({ length: CHEVRONS }, () => new T.Mesh(chevron, this.laneMat));
    this.ghost = new T.Mesh(this.frame.geometry, this.trailMat);
    const blue = (o: number) => mark(new T.Color(0.22, 0.6, 1.5), o);
    this.ours = [flat(new T.RingGeometry(0.94, 1, 56), blue(0.95)), flat(new T.CircleGeometry(0.94, 40), blue(0.13))];
    this.trail = Array.from({ length: 9 }, () => new T.Mesh(chevron, this.trailMat));
    this.group.add(this.jet, this.shadow, ...this.bombs, this.big, ...this.rockets, this.wakes, this.beam, this.light, ...this.rings, this.sight, ...this.lane, ...this.trail, this.ghost, ...this.ours);
    this.beam.renderOrder = 5; this.light.renderOrder = 4;
    for (const o of [...this.rings, this.frame, ...this.ticks, ...this.lane, ...this.trail, this.ghost, ...this.ours]) o.renderOrder = 6;
    hull.renderOrder = 11;
    for (const f of this.flames) f.renderOrder = 12;
    this.group.traverse((o) => { o.frustumCulled = false; });
    this.group.visible = false;
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed: the afterburner and the smoke of the rockets come late. `begin` puts it away again. */
  showEverything(): void {
    this.group.visible = this.wakes.visible = true;
    for (const v of this.vapor) v.visible = true;
    this.wakes.geometry.setDrawRange(0, 6);
    Object.values(this.shapes).forEach(([shape, coat], i) => { const o = this.bombs[i]; o.geometry = shape; o.material = coat; o.visible = true; }); // each Eagle brings a kind of her own
    Object.assign(this.bombs[Object.keys(this.shapes).length], { geometry: this.shadow.geometry, material: this.shade[1], visible: true });
  }

  get jetAt(): T.Vector3 { return this.jet.position; }
  /** -1 is the left one. */
  wingTip(side: number): T.Vector3 { return this.onJet(side * WING.tip.x, WING.y, WING.tip.back); }
  /** A point on the jet, from its own axes. */
  onJet(x: number, y: number, z: number): T.Vector3 { return new T.Vector3(x, y, z).multiplyScalar(SCALE).applyEuler(this.jet.rotation).add(this.jet.position); }

  begin(run: EagleRun): void {
    this.run = run;
    this.yaw = run.plane.heading;
    this.lift = -1;
    this.burn = burnt.value = 0;
    for (const v of this.vapor) v.visible = false;
    this.wakes.visible = false;
    this.cut = false;
    this.hang = 0;
    this.tree.visible = false;
    for (const o of this.leaves) o.visible = false;
    this.left.clear();
    const [shape, coat] = this.shapes[run instanceof ClusterRun ? 'cluster' : run instanceof SmokeRun ? 'smoke' : run instanceof GasRun ? 'gas' : run instanceof RocketRun ? 'pod' : 'bomb'];
    for (const o of this.bombs) { o.geometry = shape; o.material = coat; }
    for (const o of [...this.lane, ...this.trail, this.ghost, ...this.ours]) o.visible = false;
    // The sight is the shape of what will be hit: six circles run together.
    const outline = (r: number) => { const s = new T.Shape(); s.absarc(0, run.half, r, 0, Math.PI, false); s.absarc(0, -run.half, r, Math.PI, 2 * Math.PI, false); return s; };
    const wide = run instanceof ClusterRun ? 7.5 : run instanceof StrafeRun ? run.radius + 1 : run instanceof RocketRun ? run.ring : run.radius, s = outline(wide);
    s.holes.push(new T.Path(outline(wide - 0.45).getPoints(run instanceof RocketRun ? 48 : 24)));
    this.frame.geometry.dispose();
    this.frame.geometry = new T.ShapeGeometry(s, run instanceof RocketRun ? 48 : 24).rotateX(-Math.PI / 2);
    this.ghost.geometry = this.frame.geometry;
    this.ticks.forEach((o, i) => { o.visible = i < (run instanceof ClusterRun ? 1 : run.count); o.position.set(0, 0, run.half ? (i / (run.count - 1) - 0.5) * run.half * 2 : 0); });
  }

  /** How high the plane is, and how far its nose is up. It climbs away when the job is done. */
  private climb(run: EagleRun, t: number): { up: number; nose: number } {
    if (run instanceof StrafeRun && run.leg !== 'home') return { up: run.up + this.lift, nose: run.nose };
    if (run instanceof HeavyRun && run.leg !== 'home') return { up: run.up + this.lift, nose: run.nose };
    const since = Math.max(0, t - (run.droppedAt ?? (run.leg === 'home' ? run.seconds + 1.5 : t)) - 0.25);
    return { up: HIGH + this.lift + since ** 2 * 9, nose: Math.min(0.5, since * 0.45) };
  }

  update(run: EagleRun, t: number, dt: number, place: Place): void {
    // It follows the ground: over the valley that changes nothing, but nobody flies through a mountain.
    const guns = run instanceof StrafeRun ? run : null; // the road is level, and she is meant to get low
    let over = 0;
    for (const ahead of guns ? [0, 12, 26] : [-15, 0, 25, 50, 80, 120, 170]) over = Math.max(over, place(run.plane.x + Math.sin(run.plane.heading) * ahead, run.plane.y - Math.cos(run.plane.heading) * ahead, 0).y + (guns ? 8 - guns.up : CLEAR - HIGH));
    this.lift = this.lift < 0 ? over : this.lift + (over - this.lift) * Math.min(1, dt * (over > this.lift ? 2.4 : 0.7));
    const { plane, mark } = run, { up, nose } = this.climb(run, t), at = place(plane.x, plane.y, 0), since = run.droppedAt === null ? -1 : t - run.droppedAt;
    at.y = up;
    this.jet.position.copy(at);
    // A good drop earns a victory roll.
    const flip = since > 1.15 && run.miss < 6 && !((run instanceof ClusterRun || guns) && run.result.score < 0.7) ? smooth(1.15, 2.05, since) * Math.PI * 2 : 0;
    this.jet.rotation.set(nose + 0.012 * Math.sin(t * 3.1), -plane.heading, -plane.bank * BANK - flip + 0.02 * Math.sin(t * 2.3), 'YXZ');
    const heavy = run instanceof HeavyRun ? run : null;
    if (heavy) {
      const clean = heavy.blownAt !== null && heavy.escape === 'clean', hit = heavy.caughtAt === null ? -1 : t - heavy.caughtAt, bad = heavy.escape === 'caught' ? 1 : 0.45;
      const roll = clean ? smooth(0.75, 1.65, t - heavy.blownAt!) * Math.PI * 2 : hit > 0 ? bad * (0.9 * Math.sin(hit * 13) * Math.exp(-hit * 1.3) + (bad === 1 ? hit * hit * 1.6 : 0)) : 0;
      this.jet.rotation.z = -plane.bank * BANK - roll + 0.02 * Math.sin(t * 2.3);
      if (hit > 0) this.jet.rotation.x += bad * 0.35 * Math.sin(hit * 9 + 1) * Math.exp(-hit * 1.6);
      for (const v of this.vapor) { v.visible = this.burn > 0.05 && heavy.caughtAt === null; v.scale.z = this.burn * (heavy.blownAt === null ? 1 : Math.max(0.01, 1 - (t - heavy.blownAt) * 0.7)); }
      burnt.value = hit < 0 ? 0 : Math.min(1, hit * 5) * (bad === 1 ? 1 : 0.35);
      this.burn += ((heavy.punchedAt === null ? 0 : 1) - this.burn) * Math.min(1, dt * 9);
    }
    if (guns) {
      const hit = guns.treeAt === null ? guns.brushedAt === null ? -1 : t - guns.brushedAt : t - guns.treeAt, bad = guns.treeAt === null ? 0.3 : 1, side = guns.treeSide;
      if (hit > 0) { // it knocks her about, and after that one wing is a tree heavier than the other
        this.jet.rotation.z += bad * 0.75 * Math.sin(hit * 11) * Math.exp(-hit * 1.7) - (guns.treeAt === null ? 0 : side * 0.32 * smooth(0, 0.8, hit));
        this.jet.rotation.x += bad * 0.12 * Math.sin(hit * 15) * Math.exp(-hit * 2);
      } else if (guns.rounds.length) this.jet.rotation.x += 0.012 * Math.sin(t * 90) * Math.max(0, 1 - (t - guns.rounds.at(-1)!.firedAt) * 9); // the recoil
      this.tree.visible = guns.treeAt !== null;
      this.tree.position.set(side * 3.9, WING.y - 0.5, 0.35);
      this.tree.rotation.set(0.5 + 0.05 * Math.sin(t * 13), 0, -side * 0.5 + 0.05 * Math.sin(t * 9.1)); this.tree.scale.setScalar(1.05);
      for (const o of this.leaves) o.visible = guns.brushedAt !== null;
    }
    const kick = heavy?.punchedAt != null ? Math.exp(-(t - heavy.punchedAt) * 3.5) : 0;
    for (const f of this.flames) { f.scale.z = 1 + 0.35 * Math.min(1, Math.max(0, since)) + this.burn * 1.1 + kick * 1.2 + 0.05 * Math.sin(t * 47); f.scale.x = f.scale.y = 1 + this.burn * 0.45 + kick * 0.5; }
    // Its shadow runs along the ground ahead, off the right wing. The real one would often be out of the picture.
    const s = Math.sin(plane.heading), c = Math.cos(plane.heading), high = guns ? Math.min(1, guns.up / guns.top) : 1, ahead = guns ? 17 + 23 * high : 40, off = guns ? 3 + 10 * high : 13, sx = plane.x + s * ahead + c * off, sy = plane.y - c * ahead + s * off; // on a strafing run it slides in under her as she gets low
    this.shadow.position.copy(place(sx, sy, 0.9));
    this.shadow.rotation.set(0, -plane.heading, 0);
    this.shadow.material = this.shade[+!!guns];

    this.bombs.forEach((o, i) => {
      const b = run.bombs[i];
      o.visible = run instanceof RocketRun ? i < PODS : !heavy && !guns && i < run.count && (!b || t < b.at);
      if (!o.visible && !(heavy && !i)) return;
      const shape = heavy ? this.big : o;
      const [x, y, z] = MOUNTS[heavy ? 1 : Math.floor(i / 2) % MOUNTS.length], hung = new T.Vector3((i % 2 ? 1 : -1) * x, y - (heavy ? 1.15 : 0.5), z).multiplyScalar(SCALE);
      if (!run.release) this.released = up;
      if (!b) { shape.position.copy(hung).applyEuler(this.jet.rotation).add(at); shape.rotation.copy(this.jet.rotation); if (heavy) this.open(0); return; }
      const r = b.from ?? run.release!, q = Math.min(1, Math.max(0, b.from ? (t - b.from.time) / FALL : since / (b.at - run.droppedAt!))), land = place(b.x, b.y, 0), start = place(r.x, r.y, 0);
      const go = heavy ? q - 0.45 * q * (1 - q) : q; // the big one drops back at first, out from under the jet, where you can see it
      hung.applyEuler(new T.Euler(0, -r.heading, 0)).multiplyScalar(1 - q);
      shape.position.set(start.x + (land.x - start.x) * go + hung.x, land.y + (this.released - land.y) * (1 - q * q) + hung.y, start.z + (land.z - start.z) * go + hung.z);
      shape.rotation.set(-0.95 * q, -r.heading, 0, 'YXZ');
      if (!heavy) return;
      // It goes in up to its bands and stays there, shivering, with its fins in the air.
      const stuck = Math.max(0, t - b.at), ring = 0.12 * Math.sin(stuck * 60) * Math.exp(-stuck * 7);
      shape.rotation.set(-0.2 - 1.05 * q ** 0.8 + ring, -r.heading, 0, 'YXZ');
      if (q === 1) shape.position.y += 0.9;
      this.open(smooth(0.12, 0.45, since));
    });

    this.launch(run, t, place);
    this.big.visible = !!heavy && heavy.blownAt === null;

    const letGo = run.letGoAt === null ? -1 : t - run.letGoAt, lands = guns ? 0 : run instanceof ClusterRun ? 0.2 : FALL;
    const pods = run instanceof RocketRun, base = place(mark.x, mark.y, 0.5), far = base.distanceTo(this.at), gone = pods ? (run.release || run.leg === 'past' ? 0 : 1) : letGo > lands ? Math.max(0, 1 - (letGo - lands) * 2.5) : 1;
    this.beam.visible = this.light.visible = gone > 0;
    this.beam.position.copy(base);
    this.tip.value = pods ? 14 : guns ? 7 : 0;
    if (pods) this.beam.position.y += 6; // it ends above their heads: what is under it is the whole point
    this.beam.scale.set(Math.min(9, Math.max(1.6, far / 42)) * gone, 1, 1); // never thinner than a few pixels, however far off
    this.beam.rotation.y = Math.atan2(this.at.x - base.x, this.at.z - base.z);
    this.light.position.copy(base);
    this.light.scale.setScalar(((pods ? 12 : 22) + 2 * Math.sin(t * 6)) * gone);
    const beat = (t * 0.8) % 1;
    this.rings.forEach((o, i) => {
      o.visible = letGo < 0 && !pods && !guns; // the pods have a ring of their own, and one is enough
      o.position.copy(base);
      const q = i ? 3 + 13 * beat : 3;
      o.scale.set(q, 1, q);
      if (i) (o.material as T.MeshBasicMaterial).opacity = 0.7 * (1 - beat);
    });

    this.sight.visible = !run.ended && since < 0.6 && run.leg !== 'home' && t > 1;
    const p = run instanceof ClusterRun || run instanceof RocketRun || guns ? run.pip : run.release ? { x: (run.bombs[0].x + run.bombs.at(-1)!.x) / 2, y: (run.bombs[0].y + run.bombs.at(-1)!.y) / 2 } : run.pip;
    this.sight.position.copy(place(p.x, p.y, 0.6));
    this.sight.rotation.y = -(run.release ?? plane).heading;
    this.sight.scale.setScalar(guns?.rounds.length ? 1 + 0.14 * Math.exp(-Math.max(0, t - guns.rounds.at(-1)!.firedAt) * 16) : 1); // it jumps with every burst
    if ((run instanceof ClusterRun || run instanceof RocketRun || guns) && run.release) this.sight.visible = false;
    const near = run.ripe, mind = run.leg === 'mind';
    this.sightMat.color.copy(PALE).lerp(READY, near);
    if (mind) this.sightMat.color.copy(MIND);
    this.sightMat.opacity = mind ? 1 : 0.75 + 0.25 * near;
    this.mind(run, t, place);
    if (run instanceof SmokeRun) this.guide(run, t, place, since);
    if (run instanceof GasRun) this.windward(run, t, place, near);
  }

  /** Where a rocket is, and which way it points: out from under the wing, then straight at what it was sent to. Nothing before it leaves or after it hits. */
  rocketAt(run: RocketRun, i: number, t: number, place: Place): { at: T.Vector3; way: T.Vector3 } | null {
    const r = run.rockets[i], q = r ? (t - r.firedAt) / (r.at - r.firedAt) : -1;
    if (!(q >= 0 && q < 1)) return null;
    const spot = this.way(r, place), at = spot(q);
    return { at, way: spot(q + 0.02).sub(at).normalize() };
  }
  /** The way one of them flies, from 0 at the wing to 1 where it hits. */
  private way(r: Rocket, place: Place): (k: number) => T.Vector3 {
    let from = this.left.get(r);
    if (!from) { const [x, y, z] = MOUNTS[r.volley % 2]; this.left.set(r, from = this.onJet(r.side * x, y - 0.5, z - 1.2)); }
    const to = place(r.to.x + r.dx, r.to.y + r.dy, Math.min(3, r.to.size * 0.6)), side = new T.Vector3(to.z - from.z, 0, from.x - to.x).normalize().multiplyScalar(-r.side);
    // They spread a little as they leave, and close in on it.
    return (k) => new T.Vector3().lerpVectors(from, to, k ** 1.25).addScaledVector(side, (2.2 + r.volley * 0.7) * Math.sin(Math.PI * Math.min(1, k)) * (1 - k * 0.5)).add(new T.Vector3(0, 1.6 * Math.sin(Math.PI * Math.min(1, k)), 0));
  }
  private tip = uniform(0); // meters over which the foot of the beam fades in
  private left = new Map<object, T.Vector3>(); // where each of them left the wing
  private launch(run: EagleRun, t: number, place: Place): void {
    let n = 0;
    if (run instanceof RocketRun) for (let i = 0; i < run.rockets.length && n < this.rockets.length; i++) {
      const p = this.rocketAt(run, i, t, place);
      if (!p) continue;
      const o = this.rockets[n++];
      o.visible = true;
      o.position.copy(p.at); o.lookAt(p.at.clone().sub(p.way));
    }
    for (; n < this.rockets.length; n++) this.rockets[n].visible = false;
    this.wake(run, t, place);
  }
  /** The smoke behind them: one long strip each, turned to the camera, wider and thinner as it gets older. */
  private wake(run: EagleRun, t: number, place: Place): void {
    const { position, puff } = this.wakes.geometry.attributes as Record<string, T.BufferAttribute>, across = new T.Vector3(), here = new T.Vector3();
    let n = 0;
    if (run instanceof RocketRun) for (const r of run.rockets) {
      const lasts = r.at - r.firedAt, since = t - r.firedAt, reach = Math.min(1, since / lasts);
      if (since <= 0 || since > lasts + TRAIL || n >= this.rockets.length) continue;
      const spot = this.way(r, place), odd = r.firedAt * 7 + r.side;
      let last = spot(0), run_ = 0;
      for (let k = 0; k <= LINKS; k++) {
        const q = (reach * k) / LINKS, age = Math.max(0, since - q * lasts), p = spot(q);
        across.subVectors(spot(q + 0.02), p).cross(here.subVectors(p, this.at)).normalize();
        run_ += p.distanceTo(last); last = p;
        const curl = Math.min(1, age) * 0.35;
        here.set(p.x + Math.sin(run_ * 0.33 + odd) * curl, p.y + age * 0.7 + Math.sin(run_ * 0.21 + odd * 2) * curl, p.z + Math.cos(run_ * 0.27 + odd) * curl);
        const wide = 0.24 + 0.95 * Math.sqrt(age), v = n * (LINKS + 1) * 2 + k * 2;
        position.setXYZ(v, here.x - across.x * wide, here.y - across.y * wide, here.z - across.z * wide); position.setXYZ(v + 1, here.x + across.x * wide, here.y + across.y * wide, here.z + across.z * wide);
        const old = age / TRAIL + Math.max(0, since - lasts) * 3 * q * q; // the end goes first, or it would hang in front of the fire
        puff.setXYZW(v, -1, run_, old, odd); puff.setXYZW(v + 1, 1, run_, old, odd);
      }
      n++;
    }
    this.wakes.visible = n > 0;
    if (!n) return;
    this.wakes.geometry.setDrawRange(0, n * LINKS * 6);
    position.needsUpdate = puff.needsUpdate = true;
  }

  /** Arrows along the lane that the smoke belongs on, running the way she is going. */
  private guide(run: SmokeRun, t: number, place: Place, since: number): void {
    const back = Math.cos(run.plane.heading - run.lane) < 0 ? -1 : 1, s = Math.sin(run.lane) * back, c = Math.cos(run.lane) * back, left = since < 0 ? 1 : Math.max(0, 1 - since * 2.5), on = left > 0 && !run.ended && run.leg !== 'home';
    this.lane.forEach((o, i) => {
      const along = 32 - ((i - ((t * 1.1) % 1)) * APART);
      o.visible = on;
      if (!on) return;
      o.position.copy(place(run.mark.x + s * along, run.mark.y - c * along, 0.7));
      o.rotation.y = -run.lane + (back < 0 ? Math.PI : 0);
    });
    this.laneMat.color.copy(LANE).lerp(READY, run.ripe);
    this.laneMat.opacity = 0.85 * left;
  }

  /** Blue is for the squad: the piece of the column they are standing in, or the wall they want to get to. */
  private mind(run: EagleRun, t: number, place: Place): void {
    const squad = run.divers.filter((d) => d.burnedAt === null), smoke = run instanceof SmokeRun, on = (smoke || (run instanceof ClusterRun && !run.release)) && !run.ended && run.leg !== 'home' && squad.length > 0;
    for (const o of this.ours) o.visible = on;
    if (!on) return;
    const spots = squad.map((d) => (smoke ? d.goal : d)), x = spots.reduce((n, p) => n + p.x, 0) / spots.length, y = spots.reduce((n, p) => n + p.y, 0) / spots.length;
    const wide = Math.max(...spots.map((p) => Math.hypot(p.x - x, p.y - y))) + 2.4 + 0.25 * Math.sin(t * 5);
    for (const o of this.ours) { o.position.copy(place(x, y, 0.65)); o.scale.set(wide, 1, wide); }
  }

  /** The sight's own shape again where the wind will have taken it, and arrows in between. The middle of that has to be on the light. */
  private windward(run: GasRun, t: number, place: Place, near: number): void {
    const on = this.sight.visible && !run.release, blows = Math.atan2(run.wind.x, -run.wind.y), { heading } = run.plane, { spot, carry } = run;
    this.trail.forEach((o, i) => {
      const row = Math.floor(i / 3) - 1, q = ((i % 3) + ((t * 0.9) % 1)) / 3;
      o.visible = on;
      if (!on) return;
      const along = row * run.gap, x = spot.x + Math.sin(heading) * along + carry.x * q, y = spot.y - Math.cos(heading) * along + carry.y * q;
      o.position.copy(place(x, y, 0.7));
      o.rotation.y = -blows;
      o.scale.setScalar(0.95 * Math.min(1, q * 6, (1 - q) * 6) + 0.001);
    });
    const to = place(spot.x + carry.x, spot.y + carry.y, 0.7);
    this.ghost.visible = on;
    this.ghost.position.copy(to); this.ghost.rotation.y = -heading;
    this.trailMat.color.copy(BREEZE).lerp(READY, near);
  }

  /** The bomb's fins: folded back at 0, out at 1. */
  private open(q: number): void { for (const f of this.fins) f.scale.x = 0.25 + 0.75 * q; }

  /**
   * The way out. First from behind, so you see the climb you are asking for; then, just before
   * the bomb goes, from in front of the jet, looking back past it at what is coming.
   */
  private flee(run: HeavyRun, t: number, dt: number, still: boolean, tall: boolean): number {
    const { plane } = run, fwd = new T.Vector3(Math.sin(plane.heading), 0, -Math.cos(plane.heading)), side = new T.Vector3(-fwd.z, 0, fwd.x), jet = this.jet.position;
    const since = t - run.blowsAt, want = new T.Vector3();
    if (since < -0.3) {
      const back = 13 + 5 * this.burn, up = tall ? 9.5 : 8, k = Math.min(1, dt * 7);
      want.copy(jet).addScaledVector(fwd, -back).setY(jet.y + up - run.nose * 9);
      this.at.x = want.x; this.at.z = want.z; this.at.y += (want.y - this.at.y) * k;
      this.look.set(this.look.x + (-0.42 + run.nose * 0.8 - this.look.x) * k, -plane.heading, this.look.z * Math.exp(-dt * 4));
      this.from.copy(this.at);
      return still ? 1 : 1 - 0.2 * this.burn;
    }
    const b = this.big.position, first = !this.cut;
    this.cut = true;
    // It keeps ahead of the jet, then lets it go by and stays to watch.
    const stay = run.caughtAt !== null ? run.caughtAt - run.blowsAt + 0.9 : 1.35, hold = smooth(stay, stay + 0.7, since);
    want.copy(jet).addScaledVector(fwd, tall ? 25 : 27).addScaledVector(side, 2 + 6 * hold).setY(jet.y + (tall ? 9 : 6));
    if (first) { this.drift.set(0, 0, 0); this.at.copy(want); }
    else if (dt > 0) {
      const step = want.sub(this.at).divideScalar(dt);
      if (hold === 0) this.drift.copy(step); else this.drift.multiplyScalar(Math.exp(-dt * 3.4));
      this.at.addScaledVector(this.drift, dt);
    }
    // The fire stands in the upper part of the picture, and the jet flies at you below it.
    const far = Math.hypot(b.x - this.at.x, b.z - this.at.z), low = Math.atan2(jet.y - this.at.y, tall ? 25 : 27) + (tall ? 0.24 : 0.16) + hold, // never so high that the jet is under the picture
      pitch = Math.min(low, Math.atan2(b.y - this.at.y, far) + (tall ? 0.31 : 0.2)), yaw = Math.atan2(this.at.x - b.x, this.at.z - b.z);
    this.look.set(first ? pitch : this.look.x + (pitch - this.look.x) * Math.min(1, dt * 6), yaw, 0);
    return (tall ? 1.6 : 1.35) - (still ? 0 : 0.18 * smooth(0.8, 4.5, since));
  }

  /** Down the road behind her: the lower she gets, the closer it all is. The sight stays in the same part of the picture. */
  private dive(run: StrafeRun, t: number, dt: number, still: boolean, tall: boolean, place: Place): void {
    const { plane } = run, { up } = this.climb(run, t), low = smooth(run.top + 12, 13, run.up), back = tall ? 11.5 : 12, above = (tall ? 15.5 : 12) - 2.5 * low;
    this.yaw += Math.atan2(Math.sin(plane.heading - this.yaw), Math.cos(plane.heading - this.yaw)) * Math.min(1, dt * 6);
    this.at.copy(place(plane.x, plane.y, 0)).setY(up + above).add(new T.Vector3(-Math.sin(this.yaw) * back, 0, Math.cos(this.yaw) * back));
    const down = Math.atan2(up + above, run.lead + back), far = smooth(run.length * 2.2, run.length * 0.7, Math.abs(run.reached));
    this.look.set(-(down - (tall ? 0.13 : 0.1)) * (0.75 + 0.25 * far), -this.yaw, still ? 0 : -plane.bank * 0.3);
    this.from.copy(this.at);
  }
  /** The way up: from behind first, and then from in front, looking back past her at the road and at what she has brought. */
  private leave(run: StrafeRun, t: number, dt: number, still: boolean, tall: boolean, road: T.Vector3): number {
    const { plane } = run, fwd = new T.Vector3(Math.sin(plane.heading), 0, -Math.cos(plane.heading)), side = new T.Vector3(-fwd.z, 0, fwd.x), jet = this.jet.position, s = t - run.pulledAt!, want = new T.Vector3();
    if (s < 0.75) {
      want.copy(jet).addScaledVector(fwd, -15).setY(jet.y + 9.5 - run.nose * 12);
      const k = Math.min(1, dt * 6);
      this.at.x = want.x; this.at.z = want.z; this.at.y += (want.y - this.at.y) * k;
      this.look.set(this.look.x + (-0.3 + run.nose * 0.75 - this.look.x) * k, -plane.heading, this.look.z * Math.exp(-dt * 4));
      return 1;
    }
    const first = !this.cut, hold = smooth(2.7, 3.4, s);
    this.cut = true;
    // She flies up at you, over what she did, and goes by.
    want.copy(jet).addScaledVector(fwd, tall ? 19 : 20).addScaledVector(side, -run.treeSide * (3 + 5 * hold)).setY(jet.y + (run.treeAt !== null ? 0.6 : tall ? 7.5 : 5.5)); // a tree shows best against the sky
    if (first) { this.drift.set(0, 0, 0); this.at.copy(want); }
    else if (dt > 0) {
      const step = want.sub(this.at).divideScalar(dt);
      if (hold === 0) this.drift.copy(step); else this.drift.multiplyScalar(Math.exp(-dt * 2.2));
      this.at.addScaledVector(this.drift, dt);
    }
    const see = jet.clone().lerp(road, smooth(2.5, 3.3, s)), flat = Math.hypot(see.x - this.at.x, see.z - this.at.z) || 1, pitch = Math.atan2(see.y - this.at.y, flat) + (tall ? 0.1 : 0.05), yaw = Math.atan2(this.at.x - see.x, this.at.z - see.z), k = first ? 1 : Math.min(1, dt * 9);
    this.look.set(first ? pitch : this.look.x + (pitch - this.look.x) * k, first ? yaw : this.look.y + Math.atan2(Math.sin(yaw - this.look.y), Math.cos(yaw - this.look.y)) * k, 0);
    return (tall ? 1.35 : 1.2) + (still ? 0 : 0.12 * smooth(0.8, 3.5, s));
  }

  /** Smoke and gas take their time, so she circles back to watch what happens around them. */
  private lingers(run: EagleRun): run is SmokeRun | GasRun { return run instanceof SmokeRun || run instanceof GasRun; }
  private linger(run: SmokeRun | GasRun, t: number, dt: number, tall: boolean, place: Place): void {
    const s = t - run.droppedAt!, { heading } = run.release!, { mark } = run, all = run.bombs.length;
    // The place itself, and for gas partly where the wind has taken it.
    let x = mark.x, y = mark.y;
    if (run instanceof GasRun) { // and the bots that are still up
      const up = run.bots.filter((b) => b.diedAt === null), n = up.length || 1;
      if (up.length) { x = x * 0.5 + (up.reduce((q, b) => q + b.x, 0) / n) * 0.5; y = y * 0.5 + (up.reduce((q, b) => q + b.y, 0) / n) * 0.5; }
      for (const b of run.bombs) { const c = run.cloud(b); x += ((c.x - mark.x) * 0.5) / all; y += ((c.y - mark.y) * 0.5) / all; }
    } else { const mid = run.bots.reduce((q, b) => ({ x: q.x + b.x / run.bots.length, y: q.y + b.y / run.bots.length }), { x: 0, y: 0 }); x += (mid.x - x) * 0.2; y += (mid.y - y) * 0.2; }
    const gas = run instanceof GasRun, at = place(x, y, 0), back = tall ? (gas ? 27 : 32) : 30, up = tall ? (gas ? 29 : 34) : 24, q = smooth(0, 2.3, s);
    if (s < 0.05) this.aim.copy(at); else this.aim.lerp(at, Math.min(1, dt * 3));
    const to = new T.Vector3(this.aim.x - Math.sin(heading) * back, this.aim.y + up, this.aim.z + Math.cos(heading) * back);
    this.at.lerpVectors(this.from, to, q);
    const far = Math.hypot(this.aim.x - this.at.x, this.aim.z - this.at.z), pitch = Math.atan2(this.aim.y - this.at.y, far) + (tall ? 0.03 : 0), yaw = Math.atan2(this.at.x - this.aim.x, this.at.z - this.aim.z);
    this.yaw += Math.atan2(Math.sin(heading - this.yaw), Math.cos(heading - this.yaw)) * Math.min(1, dt * 6);
    const turn = Math.atan2(Math.sin(yaw + this.yaw), Math.cos(yaw + this.yaw)) * q;
    this.look.x += (pitch - this.look.x) * Math.min(1, dt * 3 * q);
    this.look.y = -this.yaw + turn;
    this.look.z *= Math.exp(-dt * 4);
  }

  /** The chase camera. When the bombs go it hangs back to watch them, and the plane flies on. */
  fly(cameras: T.PerspectiveCamera[], run: EagleRun, t: number, dt: number, shake: number, still: boolean, tall: boolean, place: Place): void {
    if (this.run !== run) return;
    let near = 0;
    const { plane, release } = run, far = run instanceof RocketRun ? LENS : 1, [back, above] = tall ? [13 * far, 13.5 * far] : [13 * far, 11.5 * far];
    if (run instanceof StrafeRun && !(run.leg === 'home')) { if (release) near = this.leave(run, t, dt, still, tall, place(run.path(0).x, run.path(0).y, 0)); else { this.dive(run, t, dt, still, tall, place); near = (tall ? 1.16 : 1.05) - 0.09 * smooth(run.top * 0.75, 12, run.up); /* the lens opens as the ground comes up, which reads as speed */ } }
    else if (!release) {
      this.yaw += Math.atan2(Math.sin(plane.heading - this.yaw), Math.cos(plane.heading - this.yaw)) * Math.min(1, dt * 6);
      const close = smooth(run.speed * 5, run.lead * 1.1, run.range) * smooth(1.2, 0.3, Math.abs(run.bearing));
      const { up } = this.climb(run, t);
      if (run.letGoAt !== null && !(run instanceof RocketRun)) this.hang += (1 - this.hang) * Math.min(1, dt * 1.6); // back a little, to see what is landing under her
      const behind = back + 26 * this.hang;
      this.at.copy(place(plane.x, plane.y, 0)).setY(up + above).add(new T.Vector3(-Math.sin(this.yaw) * behind, 0, Math.cos(this.yaw) * behind));
      this.look.set(PITCH[0] + (PITCH[1] - PITCH[0]) * (far > 1 ? 0.6 : close) - (tall ? 0 : 0.03), -this.yaw, still ? 0 : -plane.bank * 0.32);
      this.from.copy(this.at);
    } else if (run instanceof HeavyRun) near = this.flee(run, t, dt, still, tall);
    else if (this.lingers(run)) this.linger(run, t, dt, tall, place);
    else {
      const s = t - run.droppedAt!, reach = 42, k = 1 - Math.exp((-s * run.speed) / reach), ahead = reach * k; // slows down without a jolt
      // Toward the bombs, or whatever the last salvo went for, which can be well to one side.
      const last = run instanceof RocketRun ? run.rockets.at(-1)!.to : null, face = last ? Math.atan2(last.x - release.x + Math.sin(release.heading) * (back - ahead), release.y + Math.cos(release.heading) * (back - ahead) - last.y) : release.heading;
      this.yaw += Math.atan2(Math.sin(face - this.yaw), Math.cos(face - this.yaw)) * Math.min(1, dt * (last ? 2.6 : 6));
      this.at.set(this.from.x + Math.sin(release.heading) * ahead, this.from.y - 25 * smooth(0, 1.6, s), this.from.z - Math.cos(release.heading) * ahead);
      // The rockets go a long way: down on what they went for, a little above the middle of the picture.
      const aim = last && place(last.x, last.y, 2), down = aim ? -Math.atan2(this.at.y - aim.y, Math.hypot(aim.x - this.at.x, aim.z - this.at.z)) - 0.05 : tall ? -0.56 : -0.5;
      this.look.x += (down - this.look.x) * Math.min(1, dt * 2.5);
      this.look.y = -this.yaw;
      this.look.z *= Math.exp(-dt * 4);
    }
    const s = still ? 0 : shake, hum = still ? 0 : 0.05;
    const zoom = near || (release && !this.lingers(run) ? 1 + (run instanceof ClusterRun ? 0.18 : 0.45) * smooth(0.5, 1.7, t - run.droppedAt!) : 1) * far; // leans in to watch
    for (const c of cameras) {
      if (c.zoom !== zoom) { c.zoom = zoom; c.updateProjectionMatrix(); }
      c.position.copy(this.at).add(new T.Vector3(s * 0.7 * Math.sin(t * 83) + hum * Math.sin(t * 31), s * 0.7 * Math.sin(t * 71) + hum * Math.sin(t * 37), 0));
      c.rotation.copy(this.look);
      c.updateMatrixWorld();
    }
  }
}
