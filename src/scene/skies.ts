import { onGround } from '../game/squad';
import { Favorites, ON_SOLDIER } from './wardrobe';
import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, mix, normalWorld, positionLocal, positionView, positionWorld, rand, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { CRUISE, SKY_LANE, type FrankRun, type Peak } from '../game/frank';
import { Rng } from '../game/rng';
import { sunward } from './bots3d';
import { Person } from './crew';
import { air, billow, bright, churn, grassPhoto, light, noise, rockPhoto, sky, smokeLight, soilPhoto } from './daylight';
import { castBy } from './delivery';
import { SUN } from './outlands';
import { Pelican } from './pelican';
import { smooth } from './planet';
import { OilRun } from '../game/oil';
import { OilField, type Land } from './oilfield';

type Float = T.Node<'float'>;
type Vec3 = T.Node<'vec3'>;

/** The game's lane is narrow, to fit a thumb. Out here it is this many times wider. */
const WIDE = 3.2;
const SEA = -30; // the top of the clouds, below the ship
const PACE = 1.5; // how much faster the clouds go by than the game's meters
const POOL = 5, SIDES = 14, WISPS = 26, FLECKS = 60, DUST = 34;
const PUFFS = 26;
const GONE = 1; // how long he can still be seen over the oil once he is done
/** Where the ramp turns, under the tail, and how far it has to turn to reach the ground. */
const HINGE = [0, 0.28, 3.5] as const, RAMP_LONG = 4.5, RAMP_TURN = 0.55;
const PARKED = 0.55; // how it is turned once it is down
const FEET = 1.8; // from the belly to the ground, with its feet down
export const DIVERS = [0xd8433c, 0x3f7fe0, 0x43b04a, 0x9a55d8];

/** A mountain top, 1 high and about 1 wide halfway up, that comes out of the clouds: ribs that split on their way down, worn gullies between them, and beds of hard rock that stand out as ledges. `fold` is how deep in a gully a spot is. */
function peak(seed: number): T.BufferGeometry {
  const r = new Rng(seed), g = new T.ConeGeometry(1, 1, 92, 46, true), p = g.attributes.position, fold = new Float32Array(p.count);
  const grid = Array.from({ length: 4096 }, () => r.next());
  const soft = (x: number, y: number, round: number) => { const a = Math.floor(x), b = Math.floor(y), u = smooth(0, 1, x - a), v = smooth(0, 1, y - b), at = (i: number, j: number) => grid[((((i % round) + round) % round) * 67 + (j + 40) * 131) & 4095]; return (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) + (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v; };
  const lean = [(r.next() - 0.5) * 0.3, (r.next() - 0.5) * 0.3], dip = r.next() * 6.3;
  for (let i = 0; i < p.count; i++) {
    const down = 0.5 - p.getY(i), up = 1 - down, a = Math.atan2(p.getZ(i), p.getX(i)), turn = a / 6.2832 + 0.5;
    let sum = 0, size = 0.5, many = 5, keep = 1;
    // The higher a rib, the more small ones sit on it, which is how water and ice cut rock.
    for (let o = 0; o < 4; o++) { const crest = (1 - Math.abs(2 * soft(turn * many + 0.13 * o + 0.5 * soft(turn * many, down * 5 + 9, many), down * (1.4 + o * 2.2) + o * 7, many) - 1)) ** 1.5 * keep; sum += crest * size; keep = Math.min(1, 0.35 + crest); size *= 0.52; many *= 2; }
    const beds = (up + 0.05 * Math.sin(a + dip)) * 13 + 0.6 * soft(turn * 6, 3, 6), step = beds - Math.floor(beds), ledge = (0.5 - smooth(0.55, 1, step)) * 0.013 * Math.min(1, down * 5);
    const out = (down ** 0.86 * 1.02 + 0.012) * (0.5 + 1.02 * sum) + ledge;
    fold[i] = 1 - smooth(0.25, 0.75, sum);
    p.setXYZ(i, Math.cos(a) * out + lean[0] * up * up, up + (sum - 0.5) * 0.16 * down * up * 2, Math.sin(a) * out + lean[1] * up * up);
  }
  g.setAttribute('fold', new T.BufferAttribute(fold, 1));
  g.computeVertexNormals();
  const n = g.attributes.normal; // the two sides of the seam share their light
  for (let j = 0; j <= 46; j++) { const a = j * 93, b = a + 92, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; for (const k of [a, b]) n.setXYZ(k, x / l, y / l, z / l); }
  return g;
}

// The sea of clouds, and how high it stands at a place.
const heap = (p: T.Node<'vec2'>, meters: number) => texture(billow, p.div(meters));
const tall = (p: T.Node<'vec2'>): Float => heap(p, 640).level(float(0)).a.mul(34).add(heap(p.add(91), 210).level(float(0)).b.mul(24)).sub(30) as unknown as Float;

const washed = (color: Vec3, white: T.UniformNode<'float', number>, reach = 620): T.Node<'vec4'> => {
  const dir = positionWorld.sub(cameraPosition).normalize(), far = positionView.length().div(reach);
  return vec4(mix(mix(color, air(dir), float(1).sub(far.pow(1.6).negate().exp())), vec3(0.86, 0.8, 0.74), white), 1);
};

/** Mountains around the landing zone, in a wide arc: sharp crests with worn valleys that run down from them. */
function ridge(): T.BufferGeometry {
  const ACROSS = 260, DEEP = 54, g = new T.PlaneGeometry(1, 1, ACROSS, DEEP), p = g.attributes.position;
  const spot = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  const soft = (x: number, y: number) => { const a = Math.floor(x), b = Math.floor(y), u = smooth(0, 1, x - a), v = smooth(0, 1, y - b); return (spot(a, b) * (1 - u) + spot(a + 1, b) * u) * (1 - v) + (spot(a, b + 1) * (1 - u) + spot(a + 1, b + 1) * u) * v; };
  const tall = (x: number, z: number) => {
    let sum = 0, size = 0.56, step = 1 / 135, weight = 1;
    // Bend the ground first, so the crests wander.
    const u = x + 46 * (soft(x / 90, z / 90) - 0.5), v = z + 46 * (soft(x / 90 + 7, z / 90 + 3) - 0.5);
    for (let i = 0; i < 5; i++) { const crest = (1 - Math.abs(2 * soft(u * step + i * 19, v * step + i * 7) - 1)) ** 2 * weight; sum += crest * size; weight = Math.min(1, crest * 1.7); size *= 0.5; step *= 2.07; }
    return sum;
  };
  for (let i = 0; i < p.count; i++) {
    const a = Math.PI * (0.93 + (p.getX(i) + 0.5) * 1.02), k = p.getY(i) + 0.5, r = 210 + 330 * k, x = Math.cos(a) * r, z = Math.sin(a) * r;
    p.setXYZ(i, x, -12 + smooth(0, 0.55, k) * (0.35 + 0.65 * smooth(0.1, 0.7, soft(a * 2.6, 4))) * 178 * tall(x, z) + 14 * k, z);
  }
  g.computeVertexNormals();
  return g;
}

/** A piece of mountain. */
function chunk(size: number, seed: number): T.BufferGeometry {
  const g = new T.IcosahedronGeometry(size, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.28 * Math.sin(p.getX(i) * 7 / size + seed) * Math.sin(p.getY(i) * 5 / size + seed * 2); p.setXYZ(i, p.getX(i) * k * 1.3, p.getY(i) * k * 0.8, p.getZ(i) * k); }
  return toCreasedNormals(g, 0.5);
}

/** What there is to see outside: the Pelican from behind, a sea of clouds with mountains in it, and the place it lands. */
export class Skies {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(46, 1.4, 0.5, 2400);
  readonly pelican = new Pelican();
  /** How much cloud there is all around, 0 to 1. */
  readonly white = uniform(0);
  /** How far the blue of the sky has gone, 0 to 1: Frank has taken it up a bit, for the view. */
  private space = uniform(0);
  private slid = uniform(new T.Vector2());
  private high = new T.Group();
  private low = new T.Group();
  /** Where he is on the oil run, before he comes for anybody. */
  private field: OilField;
  private dome: T.Mesh;
  private land: Partial<Land> = {};
  private peaks: { mesh: T.Mesh; skirt: T.Group; of: Peak | null }[] = [];
  private sides: { mesh: T.Mesh; skirt: T.Group; x: number; z: number; tall: number }[] = [];
  private wisps: { mesh: T.Mesh; x: number; y: number; z: number }[] = [];
  private flecks: { mesh: T.Mesh; at: T.Vector3; v: T.Vector3; born: number }[] = [];
  private dust: { mesh: T.Mesh; a: number; far: number; size: number; at: number }[] = [];
  private squad: Person[] = [];
  private favorites: Favorites;
  private legs = new T.Group();
  private beam: T.Mesh;
  private beamPower = uniform(1);
  private glow = uniform(0);
  private run: FrankRun | null = null;
  private far = 0;
  private last = 0;
  private shake = 0;
  private roll = 0;
  private hits = 0;
  private smoke: { mesh: T.Mesh; at: T.Vector3; v: T.Vector3; born: number; size: number }[] = [];
  private ramp = new T.Group();
  private inside = uniform(0);
  private swing = 0;

  constructor() {
    const { scene, high, low } = this;
    scene.add(high, low, this.pelican.group);
    const dome = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false });
    dome.fragmentNode = Fn(() => {
      const dir = positionWorld.sub(cameraPosition).normalize(), up = dir.y.max(0);
      // So high up that the blue is only a thin band over the clouds, with the stars out above it.
      const stars = (many: number, size: number, rare: number) => { const q = vec2(dir.x.div(dir.z.negate().max(0.2)), dir.y).mul(many), cell = q.floor(), much = rand(cell.add(19.7)).pow(rare), off = vec2(rand(cell), rand(cell.add(71.3))).sub(0.5).mul(0.7); return mix(vec3(1, 0.84, 0.66), vec3(0.76, 0.88, 1.1), rand(cell.add(5.1))).mul(smoothstep(much.mul(0.6).add(0.5).mul(size), 0, q.fract().sub(0.5).sub(off).length()).pow(1.6)).mul(much); };
      const dark = vec3(0.004, 0.007, 0.018).add(vec3(0.05, 0.17, 0.5).mul(up.mul(-13).exp())).add(air(dir).mul(up.mul(-34).exp())).add(stars(24, 0.085, 7).mul(2.8).add(stars(50, 0.12, 5).mul(0.7)).mul(smoothstep(0.06, 0.2, up)));
      return vec4(mix(mix(sky(dir), dark, this.space), vec3(0.86, 0.8, 0.74), this.white), 1);
    })();
    const ball = new T.Mesh(new T.SphereGeometry(1800, 32, 20), dome);
    ball.renderOrder = -5; ball.frustumCulled = false;
    scene.add(ball); this.dome = ball;
    high.add(this.clouds());

    // Rock with snow on whatever is flat enough to hold it.
    const rock = new T.MeshBasicNodeMaterial({ transparent: true });
    rock.fragmentNode = Fn(() => {
      // `p` is a place on the rock in meters, whatever size the mountain was given.
      const p = positionLocal.mul(vec3(46, 62, 40)), n = normalWorld, side = p.x.add(p.z), wide = noise(vec2(side, p.y), 61), fold = attribute<'float'>('fold', 'float').clamp(0, 1);
      const near = bright(texture(rockPhoto, vec2(side, p.y.mul(1.5)).div(21)).rgb), broad = bright(texture(rockPhoto, vec2(p.y.mul(1.2), p.x.sub(p.z)).div(57)).rgb), cut = near.mul(0.6).add(broad.mul(0.4));
      // Beds of rock, thick and thin, one pale and the next one dark.
      const bed = p.y.add(wide.r.mul(7)).add(p.x.mul(0.16)), beds = noise(vec2(bed.mul(0.9), 3.7), 23).g.mul(0.65).add(noise(vec2(bed, 9.1), 5.3).r.mul(0.35));
      const face = mix(vec3(0.062, 0.058, 0.064), vec3(0.34, 0.27, 0.215), smoothstep(0.34, 0.66, beds)).mul(cut.mul(0.75).add(0.3)).mul(fold.mul(0.4).oneMinus());
      const hold = n.y.add(cut.sub(1).mul(0.16)).add(wide.g.sub(0.5).mul(0.35)).add(positionLocal.y.sub(0.55).mul(0.3)).add(fold.mul(0.34)), snow = smoothstep(0.52, 0.62, hold);
      const rocky = mix(face, mix(vec3(0.6, 0.65, 0.75), vec3(0.8, 0.82, 0.86), near.mul(0.5)), snow).mul(light(fold.mul(0.45).oneMinus(), 0.06));
      // The clouds close softly around its foot.
      const over = positionWorld.xz.add(this.slid), bank = positionWorld.y.sub(SEA).sub(tall(over)).add(noise(over, 60).r.sub(0.5).mul(9)), color = mix(vec3(0.55, 0.52, 0.52), rocky, smoothstep(4, 14, bank));
      return vec4(washed(color.add(vec3(1.2, 0.12, 0.04).mul(this.glow).mul(attribute<'float'>('mark', 'float'))), this.white).rgb, smoothstep(0.5, 6, bank));
    })();
    const shapes = [7, 19, 31].map((s) => { const g = peak(s); g.setAttribute('mark', new T.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); return g; });
    const puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    puff.fragmentNode = Fn(() => {
      const q = uv().sub(0.5).mul(2), r = q.length(), edge = churn(uv().mul(0.55).add(positionWorld.xz.mul(0.0013)));
      const thick = float(1).sub(smoothstep(0.25, 0.95, r.add(edge.mul(0.42))));
      return vec4(washed(smokeLight(q.y.mul(0.3).add(0.72).add(edge.mul(0.3)).clamp(0.45, 1)).mul(0.27), this.white).rgb, thick.mul(0.93));
    })();
    const board = new T.PlaneGeometry(1, 1);
    const skirt = () => { const g = new T.Group(); for (let i = 0; i < 6; i++) { const m = new T.Mesh(board, puff); const a = (i / 6) * 6.28 + 0.4; m.position.set(Math.cos(a) * 0.92, 0, Math.sin(a) * 0.55 + 0.4); m.scale.set(1.5, 0.62, 1); m.renderOrder = 3; g.add(m); } return g; };
    for (let i = 0; i < POOL; i++) { const mesh = new T.Mesh(shapes[i % 3], rock), s = skirt(); mesh.visible = s.visible = false; high.add(mesh, s); this.peaks.push({ mesh, skirt: s, of: null }); }
    const r = new Rng(44);
    for (let i = 0; i < SIDES; i++) {
      const mesh = new T.Mesh(shapes[i % 3], rock), s = skirt();
      high.add(mesh, s);
      this.sides.push({ mesh, skirt: s, x: (i % 2 ? 1 : -1) * (75 + r.next() * 210), z: -(i / SIDES) * 1100, tall: 50 + r.next() * 75 });
      mesh.rotation.y = r.next() * 6;
    }
    const wisp = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const near = uniform(1);
    wisp.fragmentNode = Fn(() => {
      const q = uv().sub(0.5).mul(2), edge = churn(uv().mul(vec2(0.5, 0.2)).add(positionWorld.x.mul(0.004)));
      const thick = float(1).sub(smoothstep(0.1, 0.9, q.length().add(edge.mul(0.5)))), d = positionView.length();
      return vec4(washed(smokeLight(q.y.mul(0.4).add(0.6)).mul(0.29), this.white).rgb, thick.mul(0.42).mul(smoothstep(8, 40, d)).mul(near));
    })();
    for (let i = 0; i < WISPS; i++) { const m = new T.Mesh(board, wisp); m.scale.set(34 + r.next() * 40, 5 + r.next() * 8, 1); m.renderOrder = 6; high.add(m); this.wisps.push({ mesh: m, x: (r.next() - 0.5) * 150, y: -19 + r.next() * 44, z: -(i / WISPS) * 420 }); }
    const chip = new T.MeshBasicNodeMaterial();
    chip.fragmentNode = Fn(() => vec4(mix(vec3(0.2, 0.18, 0.18), vec3(0.62, 0.66, 0.74), smoothstep(0.1, 0.5, normalWorld.y.add(noise(positionLocal.xy, 1.3).r.sub(0.5)))).mul(light()), 1))();
    for (let i = 0; i < FLECKS; i++) { const m = new T.Mesh(chunk(0.25 + r.next() ** 2 * 1.1, i), chip); m.visible = false; scene.add(m); this.flecks.push({ mesh: m, at: new T.Vector3(), v: new T.Vector3(), born: -9 }); }
    // Snow and rock dust from a hit, and then what comes out of the engine that took it.
    for (let i = 0; i < PUFFS; i++) {
      const g = new T.PlaneGeometry(1, 1), n = new Float32Array(8);
      g.setAttribute('mark', new T.BufferAttribute(n, 2)); // how solid, and how dark
      const m = new T.Mesh(g, this.puffs()); m.visible = false; m.renderOrder = 9; m.frustumCulled = false; scene.add(m);
      this.smoke.push({ mesh: m, at: new T.Vector3(), v: new T.Vector3(), born: -9, size: 1 });
    }
    this.gangway();
    this.pelican.pose(1, 0, 1); this.shade(low);
    this.ground(low);
    for (const [x, z] of [[-1.25, -3.1], [1.25, -3.1], [-0.95, 4.3], [0.95, 4.3]]) { // the legs it stands on
      const leg = new T.Mesh(mergeGeometries([new T.CylinderGeometry(0.1, 0.13, 1.5, 10).translate(0, -0.9, 0), new T.CylinderGeometry(0.42, 0.55, 0.16, 14).translate(0, -FEET + 0.08, 0)])!, new T.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.5 }));
      leg.position.set(x, 0, z); this.legs.add(leg);
    }
    this.pelican.group.add(this.legs);
    this.beam = this.beacon();
    low.add(this.beam);
    const cloud = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    cloud.fragmentNode = Fn(() => {
      const q = uv().sub(0.5).mul(2), edge = churn(uv().mul(0.5).add(positionWorld.xz.mul(0.02)));
      const life = attribute<'float'>('mark', 'float');
      return vec4(vec3(0.3, 0.235, 0.17).mul(smokeLight(q.y.mul(0.5).add(0.6).clamp(0.1, 1))).mul(0.75), float(1).sub(smoothstep(0.15, 0.95, q.length().add(edge.mul(0.45)))).mul(life).mul(smoothstep(0, 2.4, positionWorld.y)).mul(smoothstep(9, 24, positionView.length()))); // thins out before it cuts into the sand, or into the camera
    })();
    for (let i = 0; i < DUST; i++) {
      const g = new T.PlaneGeometry(1, 1);
      g.setAttribute('mark', new T.BufferAttribute(new Float32Array(4), 1));
      const m = new T.Mesh(g, cloud);
      m.renderOrder = 7; low.add(m);
      this.dust.push({ mesh: m, a: r.next() * 6.283, far: 5 + r.next() * 16, size: 5 + r.next() * 7, at: r.next() });
    }
    this.field = new OilField({ ...this.land, dust: cloud, washed: (c) => washed(c, this.white, 420) } as Land); scene.add(this.field.group);
    // The squad, for whom this has been a long three minutes.
    this.scene.add(new T.HemisphereLight(0x9db4d8, 0x4a3a28, 1.6));
    const sun = new T.DirectionalLight(0xffd9a8, 3.4);
    sun.position.copy(SUN).multiplyScalar(40);
    this.scene.add(sun);
    DIVERS.forEach((c) => { const p = soldier(c); low.add(p.body); this.squad.push(p); });
    this.favorites = new Favorites(this.squad, ...ON_SOLDIER);
  }

  resize(aspect: number): void {
    if (this.camera.aspect === aspect) return;
    this.camera.aspect = aspect; this.zoom(this.lens);
  }
  private lens = 40;
  /** Sets how wide the view is, and wider still on a tall picture, so that the Pelican fits. */
  private zoom(fov: number): void {
    this.lens = fov;
    this.camera.fov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.05 / this.camera.aspect)) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
  }

  /** Where the peak he is about to hit is on the picture, 0 to 1 from its top left. */
  mark(p: Peak): { x: number; y: number } | null {
    const one = this.peaks.find((q) => q.of === p);
    if (!one) return null;
    const v = one.mesh.position.clone().setY(4).project(this.camera);
    return v.z > 1 ? null : { x: v.x * 0.5 + 0.5, y: 0.5 - v.y * 0.5 };
  }

  showEverything(): void { this.low.visible = this.high.visible = this.field.group.visible = true; for (const q of [...this.peaks, ...this.sides]) q.mesh.visible = q.skirt.visible = true; for (const f of [...this.flecks, ...this.smoke]) f.mesh.visible = true;
    // What the camera can't see would get its shaders later, in the middle of the landing. The next update puts this back.
    this.scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; this.shown.push(o); } });
  }
  private shown: T.Object3D[] = [];

  update(run: FrankRun, still: boolean): void {
    for (const o of this.shown.splice(0)) o.frustumCulled = true;
    if (run !== this.run) { this.run = run; this.favorites.wear(onGround(run.diver)); this.last = run.time; this.far = 0; this.shake = this.roll = this.swing = 0; this.hits = 0; for (const p of this.peaks) p.of = null; for (const f of [...this.flecks, ...this.smoke]) f.born = -9; }
    const dt = Math.max(0, Math.min(0.1, run.time - this.last)), t = run.time, land = run.phase === 'land', rush = run.phase === 'rush', q = t - run.since;
    this.last = t;
    sunward.value.copy(SUN);
    // The oil comes first, and for one more second he can be seen leaving.
    const pump = run instanceof OilRun && !land && (!rush || q < GONE) ? run : null;
    this.field.group.visible = !!pump; this.dome.position.set(0, 0, pump ? this.field.group.position.z : 0);
    this.high.visible = !land && !pump; this.low.visible = this.legs.visible = land;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    // Into the cloud on the way down, and out of it over the landing zone.
    this.white.value = rush ? Math.max(smooth(1.75, 2.45, q), run instanceof OilRun ? 1 - smooth(GONE, GONE + 0.4, q) : 0) : land ? 1 - smooth(0, 0.75, q) : Math.max(1 - smooth(0, 0.7, t), still ? 0 : 0.75 * (1 - smooth(0, 0.16, Math.abs(t - run.hitAt - 0.02))));
    if (pump) {
      this.white.value = Math.max(1 - smooth(0, 0.7, t), rush ? smooth(GONE - 0.35, GONE, q) : 0); this.space.value = 0;
      if (this.lens !== 40) this.zoom(40);
      this.field.update(pump, dt, this.pelican, this.camera, rush ? q : -1, still);
    } else if (land) this.touchDown(run, q, still); else this.cruise(run, dt, t, rush ? q : -1, still);
    this.camera.updateMatrixWorld();
  }

  private cruise(run: FrankRun, dt: number, t: number, rush: number, still: boolean): void {
    const { pelican: ship, camera } = this, going = run.speed * PACE;
    this.far += going * dt;
    this.slid.value.set(0, -this.far);
    const x = run.x * WIDE, away = !run.onStick && !run.shaken && run.phase === 'fly', fast = rush < 0 ? 0 : smooth(0.35, 1.1, rush);
    // With nobody at the stick it holds its course, but wallows a little.
    const drunk = away && !still ? 1 : 0;
    this.swing += (drunk - this.swing) * Math.min(1, dt * 2.5);
    this.roll += (-run.vx * 0.062 - this.roll) * Math.min(1, dt * 9);
    const hurt = Math.exp(-Math.max(0, t - run.hitAt) * 2.6) * (t > run.hitAt ? 1 : 0);
    const rise = 1 - smooth(0.2, 3, t);
    ship.group.position.set(x, rise * 16 + Math.sin(t * 1.3) * 0.5 + this.swing * Math.sin(t * 2.1) * 0.9 - fast * 3 - smooth(1.2, 2.5, rush) * 14, rise * 10 - fast * 9);
    ship.group.rotation.set(-0.02 - rise * 0.16 - smooth(1, 2.2, rush) * 0.32 + this.swing * 0.05 * Math.sin(t * 1.7) + hurt * 0.25 * Math.sin(t * 27), -run.vx * 0.02 + this.swing * 0.07 * Math.sin(t * 0.9), this.roll + this.swing * 0.13 * Math.sin(t * 1.25) + hurt * 0.4 * Math.sin(t * 21));
    ship.pose(0.04 + 0.12 * Math.abs(run.vx) / 9, run.vx * 0.02, rush < 0 ? 0.9 : 0.9 + fast * 1.9);
    ship.lamps.value = t % 1.1 < 0.12 ? 1 : 0.12;

    const up = run.phase === 'fly' && !run.flying && run.chore === 'view' ? 1 : 0; this.space.value = still ? up : this.space.value + (up - this.space.value) * (1 - Math.exp(-dt * (up ? 2.2 : 5)));
    const danger = run.danger;
    this.glow.value = danger ? 0.12 + 0.1 * Math.sin(t * 12) : 0;
    for (const one of this.peaks) if (one.of && !run.peaks.includes(one.of)) one.of = null;
    for (const p of run.peaks) {
      let one = this.peaks.find((o) => o.of === p);
      if (!one && p.at > t) { one = this.peaks.find((o) => !o.of || o.of.at < t - 0.8); if (one) { one.of = p; one.mesh.rotation.y = p.x * 7 + p.shape * 2; } }
      if (one) (one.mesh.geometry.attributes.mark as T.BufferAttribute).needsUpdate = false;
      if (p.hit && one && this.hits < run.dents && p === run.peaks.filter((o) => o.hit).at(-1)) { this.hits = run.dents; this.burst(t, x + Math.sign(p.x - run.x || 1) * 4); this.shake = 1; }
    }
    for (const { mesh, skirt, of } of this.peaks) {
      const z = of ? -(of.at - t) * CRUISE * PACE : 0;
      mesh.visible = skirt.visible = !!of && z < 34 && z > -420;
      if (!of || !mesh.visible) continue;
      // As wide at the ship's height as the rules say, so what looks clear is clear.
      // Once hit, the top breaks off and the rest goes down into the clouds.
      const since = of.hit ? t - of.at : 0, tall = 62 * (1 - 0.72 * smooth(0, 0.22, since)), base = (of.half * WIDE) / 0.47, up = smooth(-1, 0.35, t - of.seenAt - 0.2);
      mesh.scale.set(base, tall, base * 0.8); mesh.position.set(of.x * WIDE, SEA - 6 - (1 - up) * 30, z);
      skirt.position.set(of.x * WIDE, SEA + 3, z); skirt.scale.set(base, 17, base * 0.8);
    }
    for (const s of this.sides) {
      let z = ((s.z + this.far) % 1100); if (z > 60) z -= 1100;
      s.mesh.scale.set(s.tall * 0.85, s.tall, s.tall * 0.85); s.mesh.position.set(s.x, SEA - 8, z);
      s.skirt.position.set(s.x, SEA + 3, z); s.skirt.scale.set(s.tall * 0.72, 18, s.tall * 0.7);
    }
    for (const w of this.wisps) { let z = (w.z + this.far * 1.25) % 420; if (z > 14) z -= 420; w.mesh.position.set(w.x + x * 0.3, w.y, z); }
    this.scraps(t, dt, going); this.fume(t, dt, going, run);

    const jolt = still ? 0 : this.shake * 0.7 + fast * 0.22;
    camera.position.set(x * 0.72 + jolt * Math.sin(t * 71), 7.2 + rise * 3 + jolt * Math.sin(t * 83) + fast * 1.4, 26 - fast * 1 + hurt * 5);
    camera.lookAt(x * 0.84, 1.4 + rise * 6 - smooth(1.2, 2.5, rush) * 8, -40);
    camera.rotateZ(-run.vx * 0.006);
    const fov = 40 + fast * 22;
    if (Math.abs(this.lens - fov) > 0.01) this.zoom(fov);
  }

  /** Down through the last cloud and onto the pad, as if it had been in a hurry all along. */
  private touchDown(run: FrankRun, q: number, still: boolean): void {
    const { pelican: ship, camera } = this, down = 1 - (1 - Math.min(1, q / 1.05)) ** 2.4, settle = Math.max(0, q - 0.95), squat = Math.exp(-settle * 5) * Math.sin(Math.min(1, settle * 3) * Math.PI) * 0.35;
    ship.group.position.set(0, FEET + (1 - down) * 21 - squat, (1 - down) * 16);
    ship.group.rotation.set((1 - down) * 0.2, PARKED, Math.sin(q * 5) * 0.05 * (1 - down));
    ship.pose(1, 0, 1.2 - 0.9 * smooth(0.9, 2, q));
    ship.lamps.value = q % 1.1 < 0.12 ? 1 : 0.12;
    this.beamPower.value = 1 - smooth(0.7, 1.4, q);
    const { x: sx, y: up, z: sz } = SUN, high = ship.group.position; // it slides in along the light
    this.shadow.position.set(high.x - (sx / up) * high.y, 0.06, high.z - (sz / up) * high.y);
    (this.shadow.material as T.MeshBasicMaterial).opacity = 0.62 * smooth(16, 3, high.y);
    // The ramp comes down, and there is light inside.
    this.ramp.rotation.x = run.rampOpen ** 2 * (3 - 2 * run.rampOpen) * RAMP_TURN; this.inside.value = smooth(0, 0.5, run.rampOpen);
    ship.group.updateWorldMatrix(true, false);
    this.squad.forEach((p, i) => {
      // From behind their rock and up the ramp, as fast as legs go.
      const k = smooth(0, 1, (q - 0.75 - i * 0.28) / 1.75), from = new T.Vector3(13.5 - i * 0.9, 0, 15.5 + (i % 2) * 1.6), foot = ship.group.localToWorld(new T.Vector3((i % 2) * 0.5 - 0.25, 0, HINGE[2] + 4.1)).setY(0), up = ship.group.localToWorld(new T.Vector3(0, HINGE[1], HINGE[2] + 0.3)), on = Math.max(0, (k - 0.74) / 0.26), to = on > 0 ? up : foot;
      const at = on > 0 ? foot.clone().lerp(up, on) : from.clone().lerp(foot, k / 0.74);
      p.body.position.copy(at); p.body.rotation.y = Math.atan2(from.x - to.x, from.z - to.z);
      p.body.visible = k < 0.985;
      if (k > 0.001 && k < 1) p.sprint(q * 13 + i); else p.sprint(0);
    });
    for (const d of this.dust) {
      const age = (d.at + q * 0.75) % 1, on = smooth(0.25, 0.9, q) * (1 - smooth(1.6, 3.6, q)), out = d.far * (0.5 + age * 1.5);
      d.mesh.position.set(Math.cos(d.a) * out, 1 + age * 3.4, Math.sin(d.a) * out);
      d.mesh.scale.setScalar(d.size * (0.6 + age));
      d.mesh.quaternion.copy(camera.quaternion);
      const m = d.mesh.geometry.attributes.mark as T.BufferAttribute;
      (m.array as Float32Array).fill(Math.sin(age * Math.PI) * 0.62 * on); m.needsUpdate = true;
    }
    for (const f of [...this.flecks, ...this.smoke]) f.mesh.visible = false;
    const jolt = still ? 0 : Math.exp(-settle * 4) * (settle > 0 ? 0.3 : 0.05), t = run.time;
    camera.position.set(17.6 - q * 0.5 + jolt * Math.sin(t * 77), 2.7 + jolt * Math.sin(t * 69), 15.2 - q * 0.3);
    camera.lookAt(1.1, 2.7 + (1 - down) * 9, 1.6);
    if (this.lens !== 40) this.zoom(40);
  }

  private burst(t: number, x: number): void {
    const r = new Rng(Math.floor(t * 1000));
    for (const s of this.smoke.slice(0, 15)) { s.born = t; s.size = 4 + r.next() * 5; s.at.set(x + (r.next() - 0.5) * 8, (r.next() - 0.3) * 8, -3 + r.next() * 5); s.v.set((r.next() - 0.5) * 22, 3 + r.next() * 12, 0); }
    for (const f of this.flecks) { f.born = t; f.at.set(x + (r.next() - 0.5) * 5, (r.next() - 0.4) * 6, -4 + r.next() * 6); f.v.set((r.next() - 0.5) * 34, r.next() * 24, (r.next() - 0.5) * 20); }
  }
  /** Smoke with a mark on every corner: how solid it is, and how dark. */
  private puffs(): T.Material {
    if (this.puffy) return this.puffy;
    const m = this.puffy = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), mark = attribute<'vec2'>('mark', 'vec2');
    m.fragmentNode = Fn(() => {
      const q = uv().sub(0.5).mul(2), edge = churn(uv().mul(0.45).add(mark.y.mul(3.1)));
      return vec4(mix(vec3(0.78, 0.8, 0.86), vec3(0.075, 0.07, 0.07), mark.y).mul(smokeLight(q.y.mul(0.5).add(0.6).add(edge.mul(0.3)).clamp(0.1, 1))).mul(0.42), float(1).sub(smoothstep(0.1, 0.92, q.length().add(edge.mul(0.5)))).mul(mark.x));
    })();
    return m;
  }
  private puffy: T.MeshBasicNodeMaterial | null = null;
  /** The cloud of a hit, and the trail after it. */
  private fume(t: number, dt: number, going: number, run: FrankRun): void {
    const { smoke, pelican: ship, camera } = this, since = t - run.hitAt, side = Math.sign(run.x - (run.peaks.filter((p) => p.hit).at(-1)?.x ?? 0)) || 1;
    if (since >= 0 && since < 1.5 && dt > 0) { // from the engine on that side
      const s = smoke.find((q) => t - q.born > 1.3 && q.size < 3.2) ?? null;
      if (s && Math.floor(t * 22) !== Math.floor((t - dt) * 22)) { s.born = t; s.size = 1.5; s.at.copy(ship.group.localToWorld(new T.Vector3(-side * 4.7, 1.6, 2.4))); s.v.set(Math.sin(t * 40) * 1.5, 2.2 + Math.sin(t * 27), 0); }
    }
    smoke.forEach(({ mesh, at, v, born, size }) => {
      const age = t - born, snow = size > 3.2, k = age / (snow ? 0.95 : 1.3);
      mesh.visible = k >= 0 && k < 1; if (!mesh.visible) return;
      at.addScaledVector(v, dt); at.z += going * (snow ? 0.2 : 0.3) * dt;
      mesh.position.copy(at); mesh.quaternion.copy(camera.quaternion); mesh.scale.setScalar(size * (0.55 + k * 1.7));
      const m = mesh.geometry.attributes.mark as T.BufferAttribute, solid = Math.min(1, k * 14) * (1 - k) ** 1.2 * (snow ? 0.95 : 0.8);
      for (let i = 0; i < 4; i++) m.setXY(i, solid, snow ? 0.02 : 0.8);
      m.needsUpdate = true;
    });
  }

  /** What the sun throws on the pad. Its picture is made once, for the way the Pelican stands when it is down. */
  private shade(low: T.Group): void {
    const turned = SUN.clone().applyAxisAngle(new T.Vector3(0, 1, 0), -PARKED), { x, z, across, canvas } = castBy(this.pelican.group, turned, 0.9);
    const at = new T.Mesh(new T.PlaneGeometry(across, across).rotateX(-Math.PI / 2).translate(x, 0, z), new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false }));
    at.rotation.y = PARKED; at.renderOrder = 1;
    this.shadow = at; low.add(at);
  }
  private shadow!: T.Mesh;

  /** The way in, under the tail: a lit opening and a ramp that covers it until it is let down. */
  private gangway(): void {
    const { ramp, inside } = this, steel = new T.MeshStandardMaterial({ color: 0x4b4f53, roughness: 0.6, metalness: 0.5 }), dark = new T.MeshStandardMaterial({ color: 0x1d2023, roughness: 0.8 }), yellow = new T.MeshStandardMaterial({ color: 0xd8a51e, roughness: 0.6 });
    const add = (to: T.Object3D, m: T.Material, w: number, h: number, d: number, x: number, y: number, z: number) => { const q = new T.Mesh(new T.BoxGeometry(w, h, d).translate(x, y, z), m); to.add(q); return q; };
    add(ramp, steel, 1.9, 0.1, RAMP_LONG, 0, 0, RAMP_LONG / 2);
    for (const s of [-1, 1]) { add(ramp, dark, 0.12, 0.16, RAMP_LONG, s * 0.95, 0.05, RAMP_LONG / 2); add(ramp, yellow, 0.1, 0.02, RAMP_LONG - 0.2, s * 0.8, 0.06, RAMP_LONG / 2); }
    for (let i = 0; i < 9; i++) add(ramp, dark, 1.5, 0.05, 0.07, 0, 0.065, 0.4 + i * 0.46);
    ramp.position.set(...HINGE); ramp.rotation.x = 0;
    // A short box hangs under the tail, so that a squad fits through standing up.
    const bay = new T.Group(), glow = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
    glow.colorNode = Fn(() => mix(vec3(0.02, 0.022, 0.025), mix(vec3(0.5, 0.42, 0.3), vec3(2.1, 1.9, 1.55), smoothstep(0.15, 0.95, uv().y)).mul(smoothstep(0.5, 0.34, uv().x.sub(0.5).abs()).mul(0.6).add(0.4)), inside))();
    const mouth = new T.Mesh(new T.PlaneGeometry(1.75, 1.62), glow); mouth.position.set(0, 1.05, 3.62); bay.add(mouth);
    for (const s of [-1, 1]) { add(bay, steel, 0.12, 1.7, 1.5, s * 0.95, 1.05, 4.2); add(bay, yellow, 0.13, 1.7, 0.08, s * 0.95, 1.05, 4.97); }
    add(bay, steel, 2.02, 0.12, 1.5, 0, 1.92, 4.2);
    this.legs.add(ramp, bay);
  }

  private scraps(t: number, dt: number, going: number): void {
    for (const f of this.flecks) {
      f.mesh.visible = t - f.born < 1.4;
      if (!f.mesh.visible) continue;
      f.v.y -= 30 * dt; f.at.addScaledVector(f.v, dt); f.at.z += going * 0.25 * dt;
      f.mesh.position.copy(f.at); f.mesh.rotation.set(f.v.x * (t - f.born) * 0.3, f.v.z * (t - f.born) * 0.3, 0);
    }
  }

  /** The tops of the clouds: a wide sheet with soft hills that slide by underneath. */
  private clouds(): T.Mesh {
    const g = new T.PlaneGeometry(2400, 1800, 150, 130).rotateX(-Math.PI / 2).translate(0, 0, -780), m = new T.MeshBasicNodeMaterial();
    const at = () => positionLocal.xz.add(this.slid);
    m.positionNode = Fn(() => positionLocal.add(vec3(0, tall(at()), 0)))();
    m.fragmentNode = Fn(() => {
      const p = positionWorld.xz.add(this.slid), warp = noise(p, 190).rg.sub(0.5).mul(26), big = heap(p, 640), mid = heap(p.add(91).add(warp), 210), low = heap(p.add(warp.mul(1.4)).yx, 83), fine = heap(p.add(warp), 31);
      // Heaps on heaps: each is round, bright toward the sun, and dark where it meets the next.
      const lean = big.rg.sub(0.5).mul(0.9).add(mid.rg.sub(0.5).mul(1.2)).add(low.gr.sub(0.5).mul(0.9)).add(fine.rg.sub(0.5).mul(0.4)), lit = lean.dot(vec2(SUN.x, SUN.z)).mul(1.25).add(0.42).clamp(0, 1);
      const deep = smoothstep(0.3, 0.86, big.a.mul(0.32).add(mid.b.mul(0.38)).add(low.b.mul(0.2)).add(fine.b.mul(0.1)));
      const color = mix(vec3(0.12, 0.175, 0.3), vec3(1.05, 0.75, 0.5), lit.mul(0.68).add(deep.mul(0.32)).pow(1.3)).mul(deep.mul(0.55).add(0.45));
      return washed(color, this.white, 900);
    })();
    const mesh = new T.Mesh(g, m);
    mesh.position.y = SEA; mesh.frustumCulled = false;
    return mesh;
  }

  /** The landing zone: a pad somebody has bled for, and hills behind it. */
  private ground(low: T.Group): void {
    const m = new T.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => {
      const p = positionWorld.xz, r = p.length(), wide = noise(p, 160), mid = noise(p.add(31), 37), fine = noise(p, 7);
      const soil = texture(soilPhoto, p.div(4.3)).rgb.mul(mid.r.mul(0.7).add(0.65)), grit = bright(soil), blades = texture(grassPhoto, p.div(6.3)).rgb.mul(mix(vec3(0.62, 0.78, 0.55), vec3(1.15, 1, 0.75), fine.r));
      const grass = mix(soil, blades, smoothstep(0.47, 0.53, wide.r.mul(0.5).add(mid.g.mul(0.5)).add(bright(blades).sub(grit).mul(0.03))).mul(smoothstep(10, 17, r)));
      const slab = mix(vec3(0.17, 0.17, 0.168), vec3(0.3, 0.295, 0.28), fine.g.mul(0.5).add(mid.r.mul(0.5))).mul(grit.mul(0.3).add(0.7)), cell = p.div(3.4).fract().sub(0.5).abs(), joint = float(1).sub(smoothstep(0.482, 0.49, cell.x.max(cell.y)));
      const ring = smoothstep(0.35, 0.28, r.sub(9.6).abs()).mul(smoothstep(0.35, 0.5, fine.r.add(0.2))), pad = smoothstep(11.6, 11.2, r.add(mid.g.sub(0.5).mul(1.1)));
      const color = mix(grass, mix(slab.mul(joint.mul(0.3).add(0.7)), vec3(0.62, 0.4, 0.05), ring), pad);
      return washed(color.mul(light(float(1).sub(smoothstep(9, 3, r).mul(0.55)))), this.white, 420);
    })();
    const plane = new T.PlaneGeometry(900, 900, 90, 90).rotateX(-Math.PI / 2), p = plane.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); p.setY(i, smooth(26, 170, r) * (7 * Math.sin(x * 0.031 + 1) * Math.cos(z * 0.027) + 9 * Math.sin(z * 0.013 + x * 0.008) + 6)); }
    plane.computeVertexNormals();
    low.add(new T.Mesh(plane, m)); this.land.ground = m;
    const stone = new T.MeshBasicNodeMaterial();
    stone.fragmentNode = Fn(() => { const n = noise(positionLocal.xz.add(positionLocal.y), 1.6), cut = bright(texture(rockPhoto, positionLocal.xy.add(positionLocal.z).div(1.9)).rgb); return washed(mix(vec3(0.11, 0.1, 0.09), vec3(0.32, 0.28, 0.235), n.r).mul(cut.mul(0.6).add(0.4)).mul(light(1, 0.1)), this.white, 420); })();
    const r = new Rng(9), shape = [3, 5, 8].map((s) => { const g = new T.IcosahedronGeometry(1, 5), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), k = 0.82 + 0.16 * Math.sin(x * 4 + s) * Math.sin(y * 5 + s * 2) + 0.1 * Math.sin(z * 9 + x * 7 + s); q.setXYZ(i, x * k, y * k * 0.7, z * k); } return toCreasedNormals(g, 0.6); });
    this.land.stones = shape; this.land.stone = stone;
    for (let i = 0; i < 42; i++) { const a = r.next() * 6.283, far = 13.5 + r.next() ** 1.6 * 80, s = 0.4 + r.next() ** 3 * (Math.sin(a) > -0.2 ? 1.1 : 4), q = new T.Mesh(shape[i % 3], stone); q.position.set(Math.cos(a) * far, 0.1, Math.sin(a) * far); if (q.position.x > 2 && q.position.x < 24 && q.position.z > 4) continue; q.scale.setScalar(s); q.rotation.y = r.next() * 6; low.add(q); }
    const range = new T.MeshBasicNodeMaterial();
    range.fragmentNode = Fn(() => {
      const q = positionWorld, n = noise(q.xz.add(q.y.mul(0.7)), 46), fine = noise(q.xz.add(q.y), 13), flat = normalWorld.y;
      const rock = mix(vec3(0.075, 0.07, 0.068), vec3(0.24, 0.2, 0.165), n.r.mul(0.65).add(fine.g.mul(0.35))).mul(bright(texture(rockPhoto, q.xz.add(q.y.mul(0.8)).div(62)).rgb).mul(0.8).add(0.3)), low = mix(rock, vec3(0.15, 0.135, 0.075), smoothstep(34, 8, q.y).mul(smoothstep(0.5, 0.8, flat)));
      // Snow stays where it is high and not too steep.
      const snow = smoothstep(0.5, 0.72, flat.add(fine.r.sub(0.5).mul(0.35))).mul(smoothstep(34, 74, q.y.add(n.g.sub(0.5).mul(40))));
      return washed(mix(low, vec3(0.62, 0.66, 0.72), snow).mul(light(1, 0.1)), this.white, 560);
    })();
    const crest = ridge(); low.add(new T.Mesh(crest, range)); this.land.ridge = crest; this.land.range = range;
  }

  /** The blue light a squad sends up when it has had enough. */
  private beacon(): T.Mesh {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    m.colorNode = Fn(() => { const off = uv().x.sub(0.5).abs().mul(2); return vec3(0.25, 0.75, 2).mul(float(1).sub(off).pow(2.4).add(smoothstep(0.16, 0, off).mul(1.3))).mul(uv().y.oneMinus().mul(0.7).add(0.3)).mul(this.beamPower); })();
    const b = new T.Mesh(new T.PlaneGeometry(2.2, 150).translate(0, 75, 0), m);
    b.position.set(-4, 0, -2); b.rotation.y = 0.65; b.renderOrder = 8;
    return b;
  }
}

const GEAR = { plate: new T.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.5, metalness: 0.35 }), cloth: new T.MeshStandardMaterial({ color: 0x24262a, roughness: 0.9 }), gold: new T.MeshStandardMaterial({ color: 0xd9a514, roughness: 0.5 }), visor: new T.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.12, metalness: 0.6 }) };
/** A Helldiver: the crew's build in black armor, with a helmet and a cape in their own color. */
export function soldier(color: number): Person {
  const p = new Person();
  const plate = { hex: 0x1b1d20, rough: 0.5 }, gold = { hex: 0xd9a514, rough: 0.5 }; p.wear({ suit: { hex: 0x24262a, rough: 0.9 }, trim: gold, steel: gold, dark: plate, glove: plate, cuffs: plate });
  for (const o of [...p.head.children]) o.removeFromParent();
  const cape = new T.MeshStandardMaterial({ color, roughness: 0.85, side: T.DoubleSide });
  const put = (to: T.Object3D, m: T.Material, ...g: T.BufferGeometry[]) => { const q = new T.Mesh(mergeGeometries(g.map((x) => { const f = x.index ? x.toNonIndexed() : x; f.deleteAttribute('uv'); return f; }))!, m); q.castShadow = true; to.add(q); return q; };
  const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => new T.SphereGeometry(r, 20, 14).scale(sx, sy, sz).translate(x, y, z), slab = (w: number, h: number, d: number, x: number, y: number, z: number) => new T.BoxGeometry(w, h, d).translate(x, y, z);
  put(p.head, GEAR.plate, ball(0.135, 0, 0.11, 0, 0.95, 1.1, 1.08), slab(0.2, 0.07, 0.1, 0, 0.0, -0.08), slab(0.03, 0.1, 0.12, -0.13, 0.09, 0), slab(0.03, 0.1, 0.12, 0.13, 0.09, 0));
  put(p.head, GEAR.visor, ball(0.112, 0, 0.115, -0.045, 0.98, 0.62, 1));
  put(p.head, GEAR.gold, slab(0.03, 0.012, 0.24, 0, 0.262, 0), slab(0.012, 0.05, 0.02, -0.07, 0.03, -0.135), slab(0.012, 0.05, 0.02, 0.07, 0.03, -0.135));
  const chest = p.head.parent!;
  const steel = put(chest, GEAR.plate, slab(0.36, 0.26, 0.1, 0, 0.31, -0.14), slab(0.3, 0.12, 0.09, 0, 0.12, -0.13), ball(0.1, -0.25, 0.43, 0, 1.1, 0.8, 1.2), ball(0.1, 0.25, 0.43, 0, 1.1, 0.8, 1.2));
  steel.userData.usual = true; put(chest, GEAR.gold, slab(0.04, 0.2, 0.012, -0.1, 0.32, -0.194), slab(0.04, 0.2, 0.012, 0.1, 0.32, -0.194), slab(0.09, 0.02, 0.17, -0.27, 0.52, 0), slab(0.09, 0.02, 0.17, 0.27, 0.52, 0)).userData.usual = true;
  const cloth = new T.PlaneGeometry(0.5, 1.02, 8, 10).translate(0, -0.51, 0), v = cloth.attributes.position;
  for (let i = 0; i < v.count; i++) { const y = -v.getY(i), x = v.getX(i); v.setXYZ(i, x * (0.8 + y * 0.42), -y, 0.035 * Math.sin(x * 24) * y + 0.2 * y * y); }
  cloth.computeVertexNormals();
  const c = put(chest, cape, cloth);
  c.position.set(0, 0.47, 0.16);
  return p;
}
export { SKY_LANE };
