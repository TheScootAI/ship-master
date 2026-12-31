import * as T from 'three/webgpu';
import { Fn, cameraPosition, float, mix, normalWorld, positionLocal, positionWorld, smoothstep, texture, time, uniform, vec3 } from 'three/tsl';
import { DOGS, RACE, type DogId } from '../game/config';
import { DECKS, DOCK, START, deckAt, place, room, spot, type Deck } from '../game/decks';
import { BLADE, GO, LAMPS, RaceRun, type Dummy, type Hazard, type Hoop } from '../game/race';
import { Rng } from '../game/rng';
import { reflections } from './contact';
import { Person } from './crew';
import { Kennel, kennelPack, type Drone } from './drones';
import { eagle1 } from './eagle1';
import { block, kit, plate, turned } from './gear';
import { Batch, type Coat } from './paint';
import { MOODS, Shipway, stand } from './shipway';
import { noiseTexture, smooth } from './planet';
import { Puffs, Streaks } from './sparks';
import { SCALE, Targets } from './targets';

const TAU = Math.PI * 2, FAR = 78; // how many meters ahead there is anything to see
const RUBBER: Coat = { hex: 0x17191b, rough: 0.7, metal: 0.2, worn: 0.4 }, PLATE: Coat = { hex: 0x596167, rough: 0.5, metal: 0.4, tile: 'wall', worn: 1 }, STRIPE: Coat = { hex: 0x16140f, rough: 0.6, metal: 0.1, tile: 'hazard', worn: 0.3 }, STEEL: Coat = { hex: 0x9aa1a3, rough: 0.32, metal: 0.85, worn: 0.4 };
const lamp = (hex: number, glow: number): Coat => ({ hex, glow, rough: 0.7, metal: 0, worn: 0 });
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, bevel = 0.02) => block((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, bevel);
const mix1 = (a: number, b: number, k: number) => a + (b - a) * k;
const v3 = () => new T.Vector3();

interface Thing { h: Hazard; mesh: T.Object3D; /** What moves in it. */ part: T.Object3D | null; /** It has arrows on it. */ signed: boolean }
interface Ring { h: Hoop; group: T.Group; light: T.Mesh }
interface Bot { d: Dummy; group: T.Object3D }
interface Fan { person: Person; s: number; x: number; y: number; turn: number; mood: 'salute' | 'cheer' | 'watch' }

/** The planet under the open bay door, and the stars over it. */
function paintOutside(): HTMLCanvasElement {
  const W = 1536, H = 512, c = document.createElement('canvas'), g = c.getContext('2d')!, r = new Rng(77);
  c.width = W; c.height = H; g.fillStyle = '#04070c'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) { const v = r.next() ** 3; g.fillStyle = `rgba(${200 + r.next() * 55},${215 + r.next() * 30},255,${0.15 + v * 0.85})`; const q = 0.5 + v * 1.3; g.fillRect(r.next() * W, r.next() * H, q, q); }
  const R = 1500, cx = W * 0.5, cy = H * 0.5 + R, disc = () => { g.beginPath(); g.arc(cx, cy, R, 0, TAU); };
  const air = g.createRadialGradient(cx, cy, R - 6, cx, cy, R + 90); air.addColorStop(0, 'rgba(120,190,255,.95)'); air.addColorStop(0.15, 'rgba(80,150,255,.45)'); air.addColorStop(1, 'rgba(40,90,200,0)'); g.fillStyle = air; g.beginPath(); g.arc(cx, cy, R + 90, 0, TAU); g.fill();
  g.save(); disc(); g.clip(); g.fillStyle = '#3f4c58'; g.fillRect(0, 0, W, H);
  // Land, sea and cloud from soft noise, squeezed toward the edge as on a ball.
  const n = noiseTexture(9), m = noiseTexture(23), img = g.getImageData(0, 0, W, H), at = (a: Float32Array, x: number, y: number) => a[(((Math.floor(y) % 256) + 256) % 256) * 256 + (((Math.floor(x) % 256) + 256) % 256)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - cx) / R, dy = (y - cy) / R, q = 1 - dx * dx - dy * dy; if (q <= 0) continue;
    const z = Math.sqrt(q), u = (dx / (z + 0.35)) * 420, v = (dy / (z + 0.35)) * 420, land = at(n, u, v) * 0.65 + at(m, u * 2.3, v * 2.3) * 0.35, cloud = smooth(0.5, 0.72, at(m, u * 1.1 + 90, v * 2.1) * 0.6 + at(n, u * 3.7, v * 4.1) * 0.4), sun = Math.max(0, dx * -0.55 + dy * -0.5 + z * 0.75), k = smooth(0.48, 0.56, land), haze = Math.pow(1 - z, 2.2), i = (y * W + x) * 4;
    for (let j = 0; j < 3; j++) { const sea = [30, 62, 84][j], dry = [150, 104, 66][j], base = mix1(mix1(sea, dry, k) * (0.75 + land * 0.5), 236, cloud * 0.9) * (0.1 + sun * 1.05); img.data[i + j] = Math.min(255, mix1(base, [120, 178, 235][j], haze * 0.8)); }
  }
  g.putImageData(img, 0, 0); g.restore();
  return c;
}

/** Red hearts on white. */
function paintUndies(): T.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 128; g.fillStyle = '#efe9dc'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#cf2d3a';
  for (const [x, y] of [[32, 30], [96, 30], [64, 78], [0, 78], [128, 78], [32, 120], [96, 120]]) { g.beginPath(); g.moveTo(x, y + 12); g.bezierCurveTo(x - 22, y - 4, x - 10, y - 18, x, y - 6); g.bezierCurveTo(x + 10, y - 18, x + 22, y - 4, x, y + 12); g.fill(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; return t;
}
/** Boxer shorts, hung by the waist from y = 0. */
function shorts(w = 0.72, h = 0.62): T.BufferGeometry {
  const o: [number, number][] = [[-0.36, 0], [0.36, 0], [0.5, -0.86], [0.08, -1], [0, -0.46], [-0.08, -1], [-0.5, -0.86]], s = new T.Shape(o.map(([x, y]) => new T.Vector2(x * w, y * h))), g = new T.ShapeGeometry(s, 1), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 2.6, p.getY(i) * 2.6);
  return g;
}

/** The same with somebody in them: a waist, and two legs that stand open. Down is where the feet go. */
function boxers(w: number, h: number): T.BufferGeometry {
  const at: number[] = [], uv: number[] = [], N = 20, M = 7, corner = (leg: number, i: number, j: number) => {
    const a = (i / N) * TAU, d = j / M, split = smooth(0.38, 0.62, d), wide = mix1(1, 1.12, d), x = Math.cos(a), z = Math.sin(a) * 0.46;
    const whole = { x: x * w * 0.5 * wide, z: z * w * 0.5 * wide }, one = { x: leg * w * 0.3 + x * w * 0.29, z: Math.sin(a) * w * 0.25 };
    at.push(mix1(whole.x, one.x, split), -d * h, mix1(whole.z, one.z, split)); uv.push(((i / N) * 2.2 * w * 2.6) / 1.4, d * h * 2.6);
  };
  for (const leg of [-1, 1]) for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { if (j < 3 && (leg > 0 ? i >= N / 4 && i < (N * 3) / 4 : i < N / 4 || i >= (N * 3) / 4)) continue; corner(leg, i, j); corner(leg, i, j + 1); corner(leg, i + 1, j + 1); corner(leg, i, j); corner(leg, i + 1, j + 1); corner(leg, i + 1, j); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return g;
}

/** The ship is shown to the graphics chip in this many pieces, so that no single one takes long. */
const TOUR = 6;

/** The race through the ship, seen from right behind your drone. */
export class Raceway {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(74, 1, 0.08, 260);
  readonly monitorCamera = new T.PerspectiveCamera(60, 0.82 / 0.56, 0.08, 260);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 56 };
  private size = { w: 1, h: 1 };
  private ship: Shipway | null = null; // 400 meters of it, so it is built when somebody first comes to race
  private kennel = new Kennel();
  private own: Drone | null = null;
  private pack = new Map<DogId, Drone>();
  private packs = new Map<DogId, T.Mesh>();
  private stands = new T.Group();
  private sky = new T.HemisphereLight(0xffffff, 0x444444, 1.5);
  private key = new T.DirectionalLight(0xffffff, 2);
  private jets = new T.PointLight(0x9a6bff, 0, 2.8, 1.6);
  private flash = new T.PointLight(0xffffff, 0, 12, 1.6);
  private haze = new T.Fog(0x14171a, 12, 95);
  private things: Thing[] = []; private rings: Ring[] = []; private bots: Bot[] = [];
  private walkers: { person: Person; h: Hazard | null }[] = []; private crowd: Fan[] = [];
  private targets: Targets | null = null;
  private lights = { next: this.ink(4.6, 2.1, 0.32), far: this.ink(1.5, 0.62, 0.1), gone: this.ink(0.5, 0.05, 0.03), took: new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }) };
  /** The arrows on whatever is in the way: they light up one after the other, toward the way past it. */
  private arrows = [0, 1, 2].map(() => this.ink(0.1, 1.2, 0.3));
  private lamps: T.Mesh[] = []; private lampInk = { off: this.ink(0.06, 0.02, 0.02), red: this.ink(5, 0.35, 0.15), green: this.ink(0.5, 5, 0.9) };
  private streaks = new Streaks(220); private puffs = new Puffs(260);
  private hot = new Map<DogId, T.Color>([['guarddog', new T.Color(2.6, 1.7, 0.7)], ['rover', new T.Color(4.5, 2.6, 0.3)], ['hotdog', new T.Color(3, 1.1, 0.2)], ['k9', new T.Color(1.2, 2.6, 4.6)], ['dogbreath', new T.Color(0.35, 1.7, 0.35)]]);
  private outside = new T.Group(); private core = new T.Group(); private wheels: T.Group[] = []; private jet: T.Group | null = null;
  private pants: T.Mesh; private fabric: T.Material[] = [];
  private pulse = uniform(0);
  private run: RaceRun | null = null;
  private lastTime = 0;
  private look = { x: 0, y: 1.5, roll: 0, fov: 74, jolt: 0, way: 0, gun: 0 };
  private dust = Array.from({ length: 46 }, (_, i) => { const r = new Rng(300 + i); return { x: r.next() * 2 - 1, y: r.next() * 2 - 1, s: r.next() * 46 }; });

  constructor() {
    const { scene, key } = this;
    scene.background = new T.Color(0x06080a); scene.fog = this.haze; scene.environment = reflections(); scene.environmentIntensity = 0.6;
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 3; key.shadow.bias = -0.0012; key.shadow.normalBias = 0.03;
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 9, bottom: -5, near: 0.5, far: 22 });
    scene.add(this.sky, key, key.target, this.jets, this.flash, this.streaks.mesh, this.puffs.mesh, this.stands, this.outside, this.core);
    this.fabric = [new T.MeshStandardMaterial({ map: paintUndies(), side: T.DoubleSide, roughness: 1, emissive: 0x40352c }), ...[0xe8e4da, 0x5f6f8f, 0x8a8472].map((c) => new T.MeshStandardMaterial({ color: c, side: T.DoubleSide, roughness: 1, emissive: new T.Color(c).multiplyScalar(0.12) }))];
    this.pants = new T.Mesh(boxers(0.62, 0.6), this.fabric[0]); this.pants.castShadow = true;
  }

  private ink(r: number, g: number, b: number): T.MeshBasicMaterial { return new T.MeshBasicMaterial({ color: new T.Color(r, g, b) }); }
  private solid(b: Batch): T.Mesh { const m = new T.Mesh(b.build(), this.kennel.coat); m.castShadow = m.receiveShadow = true; return m; }

  resize(w: number, h: number): void {
    this.size = { w, h };
    this.camera.aspect = w / h;
    this.aim();
  }
  private aim(): void {
    const { w, h } = this.size, wide = w / h;
    this.camera.fov = wide < 1 ? this.look.fov : this.look.fov * 0.72; this.monitorCamera.fov = this.look.fov * 0.8;
    const off = ((this.clear.bottom - this.clear.top) / 2) * 0.5;
    if (off) this.camera.setViewOffset(w, h, 0, off, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix(); this.monitorCamera.updateProjectionMatrix();
  }
  /** Meters at the drone for one pixel of the thumb. */
  get metersPerPixel(): number { return (2 * Math.tan((this.camera.fov * Math.PI) / 360) * 3.1) / this.size.h; }

  // --- what is built once

  private work: Generator<void> | null = null;
  /** The ship and all that belongs in it, a piece at a time. It goes on from wherever it was left. */
  get pieces(): Generator<void> { return this.work ??= this.furnish(); }
  private *furnish(): Generator<void> {
    const { scene } = this, ship = new Shipway(scene);
    yield* ship.build();
    this.ship = ship;
    // Space, seen through the bay door.
    const map = new T.CanvasTexture(paintOutside()); map.colorSpace = T.SRGBColorSpace;
    map.generateMipmaps = false; map.minFilter = T.LinearFilter;
    const view = new T.Mesh(new T.CylinderGeometry(150, 150, 150, 40, 1, true, -Math.PI * 0.62, Math.PI * 1.24), new T.MeshBasicMaterial({ map, fog: false, side: T.BackSide, color: new T.Color(1.5, 1.5, 1.5) })); // half of a drum around the bay
    this.outside.add(view);
    stand(this.outside, 210, 0, -6); view.rotation.y = Math.PI / 2;
    const { group, fold } = eagle1(undefined, { stores: false, racks: true });
    fold(0.98); this.jet = group; stand(group, 203, -6.1, -1.7); scene.add(group);
    yield;
    this.reactor();
    yield;
    for (let i = 0; i < 5; i++) { // the lamps over the line
      const m = new T.Mesh(new T.CircleGeometry(0.17, 20), this.lampInk.off); this.lamps.push(m); stand(m, START + 6.98, (i - 2) * 0.55, 3.38); scene.add(m);
    }
    const gantry = new Batch().add(RUBBER, block(0, 3.4, 0, 3.4, 0.62, 0.16, 0.03), ...[-1.4, 1.4].map((x) => block(x, 3.95, 0, 0.08, 0.6, 0.08, 0.01))).add({ ...STRIPE }, block(0, 3.06, 0.02, 3.4, 0.07, 0.15, 0.01)).add(STEEL, ...[0, 1, 2, 3, 4].map((i) => turned([[0, 0.17], [0, 0.21], [0.05, 0.22], [0.12, 0.19]], 0, 0, 20).rotateY(-Math.PI / 2).translate((i - 2) * 0.55, 3.38, 0.08)));
    const g = this.solid(gantry); g.castShadow = false; stand(g, START + 7.1, 0, 0); scene.add(g); g.userData.s = START + 7; this.fixed.push(g);
    this.fixed.push(...this.lamps); for (const m of this.lamps) m.userData.s = START + 7;
    for (const dog of Object.keys(DOGS) as DogId[]) { const m = new T.Mesh(kennelPack(dog), this.kennel.coat); m.castShadow = m.receiveShadow = true; m.scale.setScalar(0.98); this.packs.set(dog, m); this.stands.add(m); }
    this.targets = new Targets(kit());
    yield;
    for (let i = 0; i < 5; i++) { const person = new Person(i, true); this.walkers.push({ person, h: null }); scene.add(person.body); }
    const seats: [number, number, number, Fan['mood']][] = [[10.6, -2.6, Math.PI * 1.5, 'cheer'], [12.4, -2.65, Math.PI * 1.4, 'watch'], [11.4, 2.6, Math.PI * 0.5, 'cheer'], [13.4, 2.65, Math.PI * 0.6, 'cheer'], [47, 2.1, Math.PI * 0.5, 'salute'], [70, -2.1, Math.PI * 1.5, 'salute'], [92, -3.05, Math.PI * 1.5, 'watch'], [100, -3.05, Math.PI * 1.5, 'cheer'], [213, 5.4, Math.PI * 0.62, 'cheer'], [215, 6.2, Math.PI * 0.6, 'watch'], [378, -2.75, Math.PI * 1.5, 'cheer'], [380.5, -2.7, Math.PI * 1.4, 'cheer'], [386, -2.75, Math.PI * 1.5, 'cheer'], [379, 2.75, Math.PI * 0.5, 'cheer'], [381.5, 2.7, Math.PI * 0.55, 'cheer'], [387, 2.75, Math.PI * 0.5, 'cheer'], [397.5, 0.9, Math.PI, 'salute']];
    this.crowd = seats.map(([s, x, turn, mood], i) => ({ person: this.folk[i % this.folk.length] ??= new Person(i + 1), s, x, y: deckAt(s).floor, turn, mood }));
    for (const p of this.folk) scene.add(p.body);
  }
  private folk: Person[] = Array(9);
  private fixed: T.Object3D[] = [];

  /** The heart of the ship, in its own hall beside the way. */
  private reactor(): void {
    const { core } = this, s = 320; stand(core, s, -15.5, 1.4);
    const ball = new T.MeshBasicNodeMaterial({ fog: false }), n = normalWorld, view = cameraPosition.sub(positionWorld).normalize(), rim = float(1).sub(n.dot(view).clamp(0, 1)), noise = new T.DataTexture(Uint8Array.from(noiseTexture(5), (v) => v * 255), 256, 256, T.RedFormat);
    noise.wrapS = noise.wrapT = T.RepeatWrapping; noise.minFilter = noise.magFilter = T.LinearFilter; noise.needsUpdate = true;
    ball.colorNode = Fn(() => { const p = positionLocal.normalize(), a = texture(noise, p.xy.mul(0.42).add(time.mul(0.05))).r, b = texture(noise, p.yz.mul(0.7).sub(time.mul(0.07))).r, swirl = smoothstep(0.35, 0.75, a.mul(b).mul(2.1)); return mix(vec3(0.25, 1.35, 3.1), vec3(3.4, 5, 6), swirl).mul(rim.mul(0.9).add(0.35)).add(vec3(0.3, 1.8, 4).mul(rim.pow(3))).mul(this.pulse.mul(0.25).add(0.9)); })();
    core.add(new T.Mesh(new T.SphereGeometry(3.1, 40, 28), ball));
    for (const [r, tilt] of [[4.3, 0.5], [5.2, -0.7], [6.1, 1.35]]) {
      const b = new Batch(), arcs = 36, ring = (r0: number, r1: number, thick: number) => plate(Array.from({ length: arcs }, (_, i) => { const a = (i / arcs) * TAU; return { x: Math.cos(a) * r1, y: Math.sin(a) * r1 }; }), thick, 0, 0.03, [Array.from({ length: arcs }, (_, i) => { const a = (i / arcs) * TAU; return { x: Math.cos(a) * r0, y: Math.sin(a) * r0 }; })]);
      b.add({ hex: 0x48545f, rough: 0.35, metal: 0.8, worn: 1 }, ring(r, r + 0.36, 0.5)); b.add(lamp(0x6fd8ff, 5), ring(r - 0.02, r + 0.2, 0.09)); b.add({ hex: 0xb06a2c, rough: 0.3, metal: 0.9, worn: 0.5 }, ...Array.from({ length: 8 }, (_, i) => block(r + 0.2, 0, 0, 0.5, 0.9, 0.62, 0.04).rotateZ((i / 8) * TAU)));
      const g = new T.Group(), m = this.solid(b); m.castShadow = false; m.rotation.x = tilt; g.add(m); core.add(g); this.wheels.push(g);
    }
    // The hall around it: dark, with rows of light far off, and a column above and below.
    const hall = new Batch(); hall.add({ hex: 0x18242f, rough: 0.7, metal: 0.4, tile: 'wall', worn: 0 }, new T.CylinderGeometry(17, 17, 34, 40, 6, true).scale(-1, 1, 1)); hall.add({ hex: 0x33424f, rough: 0.5, metal: 0.5, worn: 0.6 }, ...[-1, 1].flatMap((q) => [new T.CylinderGeometry(2.6, 4.6, 7, 20).rotateX(q > 0 ? 0 : Math.PI).translate(0, q * -9, 0)]));
    for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; hall.add(lamp(0x3fa8e8, i % 3 ? 1.2 : 3), block(0, 0, 0, i % 3 ? 0.16 : 0.3, i % 3 ? 5 : 13, 0.1, 0).rotateY(-a - Math.PI / 2).translate(Math.cos(a) * 16.7, (i % 3) * 3 - 3, Math.sin(a) * 16.7)); }
    const m = this.solid(hall); m.castShadow = m.receiveShadow = false; m.position.x = -3; core.add(m);
  }

  // --- a new race

  private begin(run: RaceRun): void {
    while (!this.pieces.next().done) { /* all that is left of it */ }
    this.run = run; this.lastTime = run.time; Object.assign(this.look, { x: 0, y: 1.5, roll: 0, jolt: 0, way: 0, gun: 0 });
    for (const t of [...this.things, ...this.rings.map((r) => ({ mesh: r.group }))]) { t.mesh.removeFromParent(); t.mesh.traverse((o) => { if (o instanceof T.Mesh && o.userData.mine) o.geometry.dispose(); }); }
    for (const b of this.bots) b.group.removeFromParent();
    this.own?.group.removeFromParent();
    for (const d of this.pack.values()) d.group.removeFromParent();
    this.own = this.kennel.drone(run.dog); this.scene.add(this.own.group); this.own.frame.add(this.pants); this.pants.visible = false;
    this.pack = new Map(run.rivals.map((r) => { const d = this.kennel.drone(r.dog); this.scene.add(d.group); return [r.dog, d]; }));
    for (const [dog, m] of this.packs) { stand(m, DOCK, run.slotOf(dog), 0.84); m.rotateY(Math.PI); } // their good side toward the photographer
    this.rings = run.hoops.map((h) => this.ring(h, RACE[run.level].hoop));
    for (const w of this.walkers) { w.h = null; w.person.body.visible = false; }
    this.things = run.hazards.filter((h) => h.kind !== 'crew').map((h) => this.thing(h));
    run.hazards.filter((h) => h.kind === 'crew').forEach((h, i) => { if (this.walkers[i]) this.walkers[i].h = h; });
    this.bots = run.dummies.map((d) => { const holder = new T.Group(), tip = new T.Group(), { group } = this.targets!.make(d.kind); group.scale.multiplyScalar(0.9 / SCALE); tip.add(group); holder.add(tip); if (d.hangs) { const b = new Batch().add(STEEL, ...[-0.3, 0.3].map((x) => block(x, 5.4, 0, 0.025, 7.6, 0.025, 0))); const m = this.solid(b); m.userData.mine = true; holder.add(m); } holder.userData.tip = tip; stand(holder, d.s, d.x, d.y); this.scene.add(holder); return { d, group: holder }; });
  }

  private ring(h: Hoop, wide: number): Ring {
    const group = new T.Group(), r = wide + 0.12, light = new T.Mesh(new T.TorusGeometry(r, 0.035, 8, 72), this.lights.far), b = new Batch(), arc = (r0: number, r1: number, a0: number, a1: number, thick: number) => plate([...Array.from({ length: 6 }, (_, i) => { const a = mix1(a0, a1, i / 5); return { x: Math.cos(a) * r1, y: Math.sin(a) * r1 }; }), ...Array.from({ length: 6 }, (_, i) => { const a = mix1(a1, a0, i / 5); return { x: Math.cos(a) * r0, y: Math.sin(a) * r0 }; })], thick, 0, 0.012);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + TAU / 8; b.add(RUBBER, arc(r - 0.02, r + 0.13, a - 0.34, a + 0.34, 0.16)); b.add(STRIPE, arc(r + 0.13, r + 0.17, a - 0.2, a + 0.2, 0.12)); b.add(STEEL, arc(r - 0.05, r + 0.02, a - 0.08, a + 0.08, 0.2)); }
    const body = this.solid(b); body.userData.mine = light.userData.mine = true; body.castShadow = false;
    group.add(body, light); stand(group, h.s, h.x, h.y); this.scene.add(group);
    return { h, group, light };
  }

  /** What is in the way, built to the size it has in this race. */
  private thing(h: Hazard): Thing {
    const b = new Batch(), d: Deck = deckAt(h.s), group = new T.Group(), big = d.half > 4, { x0, x1, y0, y1 } = h.box, r = new Rng(h.id * 31 + 7), D = h.deep;
    let part: T.Object3D | null = null;
    const L = big ? Math.max(x0, -5) : x0, R = big ? Math.min(x1, 5) : x1;
    if (h.kind === 'panel') { // a blast door that is half shut
      const left = Math.abs(x0) > Math.abs(x1) ? true : x0 < 0 && x1 < d.half - 0.01, e = left ? x1 : x0, s = left ? -1 : 1, a = left ? L : R, X = (p: number, q: number): [number, number] => [Math.min(p, q), Math.max(p, q)];
      b.add(PLATE, box(...X(e + s * 0.16, a), y0, y1, -D, D, 0.03)); b.add(STRIPE, box(...X(e, e + s * 0.17), y0, y1, -D - 0.02, D + 0.02, 0.02)); b.add(RUBBER, box(d.half * -1, d.half, y1 - 0.12, y1, -D - 0.08, D + 0.08), box(-d.half, d.half, y0, y0 + 0.05, -D - 0.08, D + 0.08, 0.01));
      for (let y = y0 + 0.7; y < y1 - 0.5; y += 1.1) b.add(STEEL, box(...X(e + s * 0.3, a), y, y + 0.08, D - 0.01, D + 0.05, 0.012)); b.add(lamp(0xff3a1c, 5), box(...X(e + s * 0.05, e + s * 0.12), y0 + 0.3, y1 - 0.3, D + 0.005, D + 0.035, 0.005));
    } else if (h.kind === 'shutter') {
      if (big) { // a container on its way across the hall
        b.add({ hex: d.id === 'hangar' ? 0xa6481d : 0x2f5a78, rough: 0.55, metal: 0.25, tile: 'ribs', worn: 1 }, box(-4.4, 4.4, y0 + 0.16, y0 + 2.7, -D - 0.7, D + 0.7, 0.05)); b.add(STRIPE, box(-4.42, 4.42, y0, y0 + 0.2, -D - 0.72, D + 0.72, 0.02)); b.add(STEEL, ...[-3.6, 3.6].flatMap((x) => [block(x, (y0 + 2.7 + d.ceil) / 2, 0, 0.05, d.ceil - y0 - 2.7, 0.05, 0)])); b.add(lamp(0xff3a1c, 5), ...[-3, -1, 1, 3].map((x) => block(x, y0 + 0.02, D + 0.735, 0.4, 0.05, 0.02, 0)));
      } else { b.add(PLATE, box(L, R, y0 + 0.2, y1, -D, D, 0.03)); for (let y = y0 + 0.45; y < y1 - 0.2; y += 0.36) b.add(RUBBER, box(L + 0.1, R - 0.1, y, y + 0.06, D - 0.01, D + 0.03, 0.01)); b.add(STRIPE, box(L, R, y0, y0 + 0.22, -D - 0.03, D + 0.03, 0.02)); b.add(lamp(0xff3a1c, 5), ...[-0.6, 0, 0.6].map((k) => block(k * d.half, y0 + 0.02, D + 0.045, 0.34, 0.05, 0.02, 0))); }
    } else if (h.kind === 'stack') { // crates, as high as they go
      const wide = R - L, size = big ? 1.75 : 1.15, n = Math.max(3, Math.round(wide / size)), w = wide / n, tall = y1 - y0, rows = Math.max(1, Math.round(tall / (size * 0.74))), t = tall / rows, tones = [0x4d5338, 0xc99a14, 0x5b6468, 0x4d5338, 0x7b3a20];
      for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const c = L + (i + 0.5) * w, y = y0 + (j + 0.5) * t, hex = tones[r.int(tones.length)]; b.add({ hex, rough: 0.6, metal: 0.15, worn: 1 }, block(c, y, (r.next() - 0.5) * 0.08, w * 0.95, t * 0.96, 2 * D, 0.045)); b.add(RUBBER, ...[-0.3, 0.3].map((k) => block(c + k * w, y, 0, 0.07, t * 0.98, 2 * D + 0.03, 0.01))); b.add({ hex: 0xd8d4c4, rough: 0.7, metal: 0 }, block(c, y + t * 0.12, D + 0.045, w * 0.3, t * 0.14, 0.012, 0.002)); }
      b.add(lamp(0xff3a1c, 5), box(L + 0.1, R - 0.1, y1 - 0.045, y1 + 0.005, D - 0.02, D + 0.02, 0));
    } else if (h.kind === 'crate') {
      const c = (x0 + x1) / 2, m = (y0 + y1) / 2, wx = (x1 - x0) / 2, wy = (y1 - y0) / 2, top = d.ceil;
      b.add({ hex: 0xc4920f, rough: 0.55, metal: 0.1, worn: 1 }, block(0, 0, 0, 2 * wx, 2 * wy, 2 * D, 0.05)); b.add(RUBBER, ...[-0.55, 0.55].map((k) => block(k * wx, 0, 0, 0.09, 2 * wy + 0.03, 2 * D + 0.03, 0.012)), block(0, wy + 0.24, 0, 0.16, 0.2, 0.12, 0.03)); b.add(STEEL, ...[-1, 1].map((k) => block(0, 0, 0, 0.03, Math.hypot(wx * 0.9, 0.3), 0.03, 0).rotateZ(k * Math.atan2(wx * 0.9, 0.3)).translate(k * wx * 0.45, wy + 0.17, 0)), block(0, (top - m + wy + 0.3) / 2, 0, 0.035, top - m - wy - 0.3, 0.035, 0)); b.add(STRIPE, block(0, -wy * 0.72, 0, 2 * wx + 0.02, 0.14, 2 * D + 0.02, 0.01));
      const o = this.solid(b); o.userData.mine = true; part = new T.Group(); part.position.set(c, m, 0); part.add(o); group.add(part);
    } else if (h.kind === 'fan') {
      const hole = Array.from({ length: 32 }, (_, i) => { const a = (i / 32) * TAU; const bow = (v: number) => Math.sign(v) * Math.abs(v) ** 0.7; return { x: bow(Math.cos(a)) * (d.half - 0.14), y: BLADE.middle + bow(Math.sin(a)) * ((d.ceil - d.floor) / 2 - 0.12) }; }), T1 = BLADE.long;
      b.add({ hex: 0x6b7173, rough: 0.4, metal: 0.7, worn: 1 }, plate([[-d.half, d.floor], [d.half, d.floor], [d.half, d.ceil], [-d.half, d.ceil]].map(([x, y]) => ({ x, y })), 0.3, 0, 0.02, [hole])); b.add(STRIPE, plate(hole.map((p) => ({ x: p.x * 1.0, y: p.y })), 0.34, 0, 0.004, [hole.map((p) => ({ x: p.x * 0.94, y: BLADE.middle + (p.y - BLADE.middle) * 0.94 }))]));
      const blade = new Batch(), wing = (s: number) => plate([[0.1, -0.1], [0.5, -BLADE.thick], [T1 - 0.08, -BLADE.thick], [T1, -0.05], [T1, BLADE.thick * 0.7], [0.6, BLADE.thick], [0.1, 0.1]].map(([x, y]) => ({ x: s * x, y: s * y })), 0.05, 0, 0.01).rotateX(s * 0.35);
      blade.add({ hex: 0xb9441a, rough: 0.4, metal: 0.3, worn: 1 }, wing(1), wing(-1)); blade.add(STRIPE, ...[-1, 1].map((s) => block(s * (T1 - 0.14), 0, 0, 0.26, BLADE.thick * 1.6, 0.075, 0.01).rotateX(s * 0.35))); blade.add(RUBBER, turned([[-0.16, 0], [-0.16, 0.13], [0.12, 0.17], [0.2, 0.08], [0.2, 0]], 0, 0, 20).rotateY(-Math.PI / 2));
      part = this.solid(blade); part.userData.mine = true; part.position.y = BLADE.middle; group.add(part);
    } else { // washing day
      const a = Math.min(x0, x1), e = Math.max(x0, x1), line = 2.75, X = d.half; b.add({ hex: 0xcfc7b4, rough: 0.9, metal: 0 }, block(0, line + 0.02, 0, 2 * X, 0.015, 0.015, 0)); const sorts = Math.max(2, Math.round((e - a) / 0.72)), w = (e - a) / sorts; part = new T.Group();
      for (let i = 0; i < sorts; i++) { const k = (i + (h.id % 3)) % 4, x = a + (i + 0.5) * w, o = k === 0 || i === 0 ? new T.Mesh(shorts(0.74, 0.85), this.fabric[0]) : k === 1 ? new T.Mesh(this.shirt(), this.fabric[1 + (i % 3)]) : k === 2 ? new T.Mesh(shorts(0.66, 1.5), this.fabric[2]) : new T.Mesh(new T.PlaneGeometry(0.5, 1.2, 3, 5).translate(0, -0.6, 0), this.fabric[1]); o.position.set(x, line, 0); o.userData.mine = o.castShadow = true; o.userData.at = i * 1.7; part.add(o); b.add({ hex: 0xb98d57, rough: 0.8, metal: 0 }, ...[-0.2, 0.2].map((q) => block(x + q, line + 0.02, 0, 0.025, 0.1, 0.04, 0.003))); }
      group.add(part);
    }
    const signed = this.sign(h, L, R, b, group);
    if (h.kind !== 'crate') { const m = this.solid(b); m.userData.mine = true; group.add(m); }
    stand(group, h.s, 0, 0); this.scene.add(group);
    return { h, mesh: group, part, signed };
  }
  /** A dark board with three arrows of light, on the face of what can't be flown through. It points to where there is room: no hoop can be seen behind a wall. */
  private sign(h: Hazard, L: number, R: number, b: Batch, group: T.Group): boolean {
    const { x0, x1, y0, y1 } = h.box, d = deckAt(h.s), wide = 1.8, inside = (v: number, a: number, e: number) => (a > e ? (a + e) / 2 : Math.max(a, Math.min(e, v)));
    let u: [number, number], edge: number, mids: number[], long: number, half: number, front = h.deep + 0.06; // which way, where the wall ends, the middle across, the room along and across
    if (h.kind === 'panel' || h.kind === 'laundry') {
      const go = h.x > (x0 + x1) / 2 ? 1 : -1; u = [go, 0]; edge = go > 0 ? R : L; long = R - L - 0.4;
      const top = Math.min(y1, d.ceil) - 0.25, low = y0 + 0.25; half = Math.min(h.kind === 'panel' ? wide / 2 : 0.5, (top - low) / 2); mids = [inside(h.y + 1.1, low + half, top - half)]; // over your own drone, where you see it
    } else if (h.kind === 'shutter' || h.kind === 'stack') {
      const go = h.kind === 'stack' ? 1 : -1, big = d.half > 4; u = [0, go]; edge = go > 0 ? y1 : y0; long = Math.min(2.2, (go < 0 && big ? 2.7 : Math.min(y1, d.ceil) - y0) - 0.4); half = Math.min(go > 0 ? 0.65 : wide / 2, (R - L) / 2 - 0.2); const across = (x: number) => inside(x, L + half + 0.15, R - half - 0.15); mids = go > 0 ? [across(h.x - 1.35), across(h.x + 1.35)] : big ? [-2.9, 0, 2.9] : [across(h.x)]; // a container is wide, and there is room under all of it
      if (mids.length > 1 && mids[1] - mids[0] < 2 * half + 0.2) mids.pop(); // on both sides of your own drone
      if (go < 0 && big) front += 0.7;
    } else return false;
    half = Math.min(half, long * 0.62); const tip = half * 0.55, step = Math.min(0.52, (long - tip) / 3), ink = step * 0.58, all = 3 * step + tip, from = 0.26;
    const to = (mid: number, p: number, q: number) => (u[0] ? { x: edge - u[0] * p, y: mid + q } : { x: mid + q, y: edge - u[1] * p });
    for (const mid of mids) { const board = [to(mid, from - 0.07, -half - 0.09), to(mid, from + all + 0.05, half + 0.09)]; b.add({ hex: 0x0b0e10, rough: 0.55, metal: 0.2, worn: 0 }, box(Math.min(board[0].x, board[1].x), Math.max(board[0].x, board[1].x), Math.min(board[0].y, board[1].y), Math.max(board[0].y, board[1].y), front - 0.05, front, 0.012)); }
    for (let i = 0; i < 3; i++) { // the last one is next to the way out
      const p = from + (2 - i) * step, m = new T.Mesh(new T.ShapeGeometry(mids.map((mid) => new T.Shape([[p, 0], [p + tip, half], [p + tip + ink, half], [p + ink, 0], [p + tip + ink, -half], [p + tip, -half]].map(([a, q]) => { const o = to(mid, a, q); return new T.Vector2(o.x, o.y); })))), this.arrows[i]);
      m.position.z = front + 0.012; m.userData.mine = true; group.add(m);
    }
    return true;
  }
  private shirt(): T.BufferGeometry { return new T.ShapeGeometry(new T.Shape([[-0.12, 0], [0.12, 0], [0.42, -0.14], [0.36, -0.36], [0.24, -0.3], [0.24, -0.95], [-0.24, -0.95], [-0.24, -0.3], [-0.36, -0.36], [-0.42, -0.14]].map(([x, y]) => new T.Vector2(x, y)))); }

  // --- every frame

  private a = v3(); private b = v3(); private c = v3(); private e = v3();
  private at(out: T.Vector3, s: number, x: number, y: number): T.Vector3 { return out.fromArray(place(s, x, y)); }

  update(run: RaceRun, dt: number, still: boolean): void {
    if (run !== this.run) this.begin(run);
    const t = run.time, step = Math.max(0, t - this.lastTime), { s, x, y } = run;
    this.lastTime = t;
    this.ship!.show(s, FAR + 4, run.finishedAt === null ? 9 : 80);
    this.streaks.clear(); this.puffs.clear();
    this.mood(s, x, y);
    this.pulse.value = Math.sin(t * 3.1) * 0.5 + 0.5;
    // Drones: they lean into where they go, nose down when they are fast.
    this.fly(this.own!, s, x, y, run.vx, run.vy, run.speed, t, 0, still);
    this.wear(run, t);
    for (const r of run.rivals) { const o = this.pack.get(r.dog)!, near = r.s - s; o.group.visible = near > (run.finishedAt === null ? -7 : -40) && near < FAR && this.at(this.a, r.s, r.x, r.y).distanceTo(this.camera.position) > 1.35; if (!o.group.visible) continue; const lane = this.aside(run, r, near); if (lane === null) { o.group.visible = false; continue; } const v = (o.group.userData.v ??= { x: r.x, y: r.y, vx: 0, vy: 0 }) as { x: number; y: number; vx: number; vy: number }; if (step > 0) { v.vx = mix1(v.vx, (r.x - v.x) / step, 0.2); v.vy = mix1(v.vy, (r.y - v.y) / step, 0.2); v.x = r.x; v.y = r.y; } this.fly(o, r.s, lane, r.y, v.vx, v.vy, r.speed, t, r.phase + 1, still); if (t < r.slippedAt + 0.7) this.crash(r.s, r.x, r.y, t - r.slippedAt, r.phase); }
    this.showRings(run, t); this.showThings(run, t, still); this.showBots(run, t); this.showPeople(run, t);
    for (const o of this.fixed) o.visible = Math.abs((o.userData.s as number) - s) < 40;
    this.lamps.forEach((m, i) => { const lit = t >= GO ? 'green' : t >= LAMPS[[0, 1, 2, 1, 0][i]] ? 'red' : 'off'; m.material = this.lampInk[lit]; });
    this.stands.visible = s > DOCK - FAR; this.outside.visible = s > 125 && s < 262; this.jet!.visible = s > 130 && s < 212; this.core.visible = s > 262 && s < 345;
    if (this.core.visible) { this.wheels.forEach((w, i) => { w.rotation.set(t * [0.5, -0.37, 0.24][i], t * [0.3, 0.42, -0.31][i], 0); }); }
    this.film(run, dt, step, still);
    this.fire(run, t);
    if (run.bumpedAt > t - 0.7) this.crash(s, x, y, t - run.bumpedAt, run.bumps);
    this.wind(run, still);
    this.streaks.done(); this.puffs.done();
  }

  /** The light of the room it is in, blended at the doors. */
  private mood(s: number, x: number, y: number): void {
    const here = deckAt(s), i = DECKS.indexOf(here), ahead = s > here.to - 5 && DECKS[i + 1] ? DECKS[i + 1] : null, behind = s < here.from + 5 && DECKS[i - 1] ? DECKS[i - 1] : null, other = ahead ?? behind, k = other ? 0.5 * (1 - Math.min(1, (ahead ? here.to - s : s - here.from) / 5)) : 0, a = MOODS[here.id], b = other ? MOODS[other.id] : a, c = new T.Color();
    this.sky.color.setHex(a.sky).lerp(c.setHex(b.sky), k); this.sky.groundColor.setHex(a.ground).lerp(c.setHex(b.ground), k); this.sky.intensity = mix1(a.soft, b.soft, k);
    this.key.color.setHex(a.key).lerp(c.setHex(b.key), k); this.key.intensity = mix1(a.hard, b.hard, k) * 0.55; this.haze.color.setHex(a.fog).lerp(c.setHex(b.fog), k); (this.scene.background as T.Color).copy(this.haze.color).multiplyScalar(0.5);
    const turned = this.run && this.run.finishedAt !== null ? smooth(0, 1.2, this.run.time - this.run.finishedAt) : 0; // at the finish the light comes from the camera's side
    this.at(this.key.position, s + 1.5 + turned * 5, x * 0.5 - 1.6, y * 0.4 + 9 - turned * 2.5); this.at(this.key.target.position, s + 3 - turned * 3, x * 0.5, y * 0.4 - 1);
  }

  /** It hangs a little loose while it waits, buzzes when it is fast, and stands perfectly still over its backpack. */
  private fly(o: Drone, s: number, x: number, y: number, vx: number, vy: number, speed: number, t: number, phase: number, still: boolean): void {
    stand(o.group, s, x, y); const { frame, gun } = o, k = Math.min(1, speed / 12), parked = smooth(2, 0.3, DOCK - s), idle = still ? 0 : (1 - k) * (1 - parked), buzz = still ? 0 : k * (1 - parked), bend = spot(s).bend * speed * 0.09;
    const roll = Math.max(-0.75, Math.min(0.75, -vx * 0.105 - bend)), pitch = -0.3 * k + Math.max(-0.35, Math.min(0.35, vy * 0.05)), yaw = Math.max(-0.3, Math.min(0.3, -vx * 0.045));
    frame.rotation.set(pitch, yaw, roll, 'YXZ'); frame.position.set(0, idle * 0.03 * Math.sin(t * 2.7 + phase) + buzz * 0.008 * Math.sin(t * 43 + phase), 0);
    gun.rotation.set(-pitch * 0.8, (o === this.own ? this.look.gun : 0) - yaw * 0.6 + idle * 0.12 * Math.sin(t * 1.3 + phase), -roll * 0.35);
    o.thrust = 0.55 + 0.55 * k + (o === this.own ? this.run!.rush * 0.5 : 0.1);
  }

  /** Where a rival is shown. Nobody flies between you and the camera: they pass beside you, or are not there for a moment. */
  private aside(run: RaceRun, r: { x: number; s: number }, near: number): number | null {
    const k = run.flying ? smooth(-3.6, -2.6, near) * (1 - smooth(-0.3, 0.7, near)) : 0, dx = r.x - run.x;
    if (!k || Math.abs(dx) > 1.3) return r.x;
    const wall = deckAt(r.s).half - 0.5, x = Math.max(-wall, Math.min(wall, r.x + (Math.sign(dx) || 1) * (1.3 - Math.abs(dx)) * k));
    return k > 0.5 && Math.abs(x - run.x) < 0.8 ? null : x;
  }

  /** Somebody's underpants. */
  private wear(run: RaceRun, t: number): void {
    const on = !run.undressed, since = run.dressedUntil - t, { pants } = this; pants.visible = on;
    if (!on) return;
    const off = smooth(0.45, 0, since); // the wind gets under them at last
    const flap = Math.sin(t * 19) * 0.06; pants.scale.set(1 + flap, 1 + flap * 0.7, 1 - flap * 1.5);
    pants.position.set(off * 0.5, 0.03 + off * 1.3, -0.3 + off * 2.2); pants.rotation.set(-1.4 + Math.sin(t * 13) * 0.06 + off * 2.4, Math.sin(t * 11) * 0.06, 0.06 + off * 1.5);
  }

  private showRings(run: RaceRun, t: number): void {
    const next = run.hoops.find((h) => h.took === null);
    for (const { h, group, light } of this.rings) {
      const ahead = h.s - run.s, since = t - h.at, flash = h.took !== null && h.took !== 'missed'; group.visible = ahead > -6 && ahead < FAR && !(flash && since > 0.3);
      if (!group.visible) continue;
      light.material = flash ? this.lights.took : h.took ? this.lights.gone : h === next ? this.lights.next : this.lights.far;
      group.scale.setScalar(flash ? 1 + since * 0.9 : h === next ? 1 + 0.018 * Math.sin(t * 9) : 1); (group.children[0] as T.Mesh).visible = !flash; if (flash) this.lights.took.color.setRGB(0.1, 0.75, 0.32).multiplyScalar(Math.max(0, 1 - since / 0.2) ** 1.5); light.visible = !flash || since < 0.2;
      if (flash && since < 0.3) { const k = 1 - since / 0.3, n = h.took === 'perfect' ? 16 : 7; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + h.id, r0 = 0.9 + since * 3, r1 = r0 + 0.5; this.at(this.a, h.s + since * 4, h.x + Math.cos(a) * r0, h.y + Math.sin(a) * r0); this.at(this.b, h.s + since * 4 - 0.6, h.x + Math.cos(a) * r1, h.y + Math.sin(a) * r1); this.streaks.add(this.a, this.b, 0.03, this.camera.position, 0.35 * k, 1.15 * k, 0.6 * k); } }
      if (h === next && ahead > 0) { this.at(this.a, h.s, h.x, h.y); this.puffs.add(this.a, 3.4, this.camera.quaternion, 0.2, 0.085, 0.012); }
    }
  }

  private showThings(run: RaceRun, t: number, still: boolean): void {
    let close = 1; for (const { h, signed } of this.things) if (signed) close = Math.min(close, Math.abs(h.s - run.s + 2.75) / 6); // they don't dazzle when the camera goes right past them
    this.arrows.forEach((m, i) => { const k = still ? 0.6 : Math.exp(-3.2 * ((((t * 1.5 - i * 0.22) % 1) + 1) % 1)); m.color.setRGB(0.06, 1.1, 0.3).multiplyScalar((0.55 + 2.6 * k) * (0.12 + 0.88 * close)); });
    for (const { h, mesh, part } of this.things) {
      const ahead = h.s - run.s; mesh.visible = ahead > -6 && ahead < FAR; if (!mesh.visible) continue;
      const since = h.hitAt === null ? -1 : t - h.hitAt;
      if (h.kind === 'fan') part!.rotation.z = run.bladeAt(h, t);
      else if (h.kind === 'crate') { const c = (h.box.x0 + h.box.x1) / 2, go = since < 0 ? 0 : (1 - Math.exp(-since * 4)) * 1.1 * -h.side; part!.position.x = c + run.shift(h) + go; part!.rotation.z = -run.shift(h) * 0.16 + (since < 0 ? 0 : Math.sin(since * 9) * 0.3 * Math.exp(-since * 2)); part!.rotation.y = since < 0 ? 0 : since * 1.6 * -h.side; }
      else if (h.kind === 'laundry') { for (const [i, o] of part!.children.entries()) { const w = o.userData.at as number; o.rotation.x = still ? 0 : 0.1 * Math.sin(t * 2.3 + w) - (since > 0 && since < 1.6 ? Math.sin(since * 14) * Math.exp(-since * 2.4) * 0.8 : 0); if (i === 0) o.visible = since < 0; } }
      else for (const o of mesh.children) o.position.x = since >= 0 && since < 0.6 ? Math.sin(since * 60) * 0.03 * Math.exp(-since * 6) : 0;
    }
  }

  private showBots(run: RaceRun, t: number): void {
    for (const { d, group } of this.bots) {
      const ahead = d.s - run.s; group.visible = ahead > -6 && ahead < FAR * 0.8; if (!group.visible) continue;
      const tip = group.userData.tip as T.Group;
      if (d.flatAt === null) { tip.rotation.set(0, d.hangs ? Math.sin(t * 1.1 + d.id) * 0.18 : 0, 0); if (run.mark === d) this.sight(d, Math.min(1, run.aimed / DOGS[run.dog].aims)); continue; }
      const k = t - d.flatAt; if (d.hangs) { tip.rotation.set(-1.9 * Math.sin(Math.min(1.4, k * 5)) * Math.exp(-k * 0.6), k * 7 * Math.exp(-k), 0); } else tip.rotation.x = -Math.min(Math.PI / 2 - 0.03, k * k * 26 + k * 3) + (k > 0.24 && k < 0.5 ? Math.sin((k - 0.24) * 24) * 0.05 : 0);
    }
  }
  /** Four corners that close around the bot it takes aim at. */
  private sight(d: Dummy, k: number): void {
    const w = mix1(1.1, 0.5, k), h = mix1(1.5, 1.05, k), blink = 1 - k * 0.9, m = 1;
    for (const [q, p] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { this.at(this.a, d.s - 0.4, d.x + q * w, d.y + m + p * h); this.at(this.b, d.s - 0.4, d.x + q * (w - 0.28), d.y + m + p * h); this.at(this.c, d.s - 0.4, d.x + q * w, d.y + m + p * (h - 0.28)); this.streaks.add(this.a, this.b, 0.09, this.camera.position, 3.2, blink * 2.6, blink * 2.4); this.streaks.add(this.a, this.c, 0.09, this.camera.position, 3.2, blink * 2.6, blink * 2.4); }
  }

  private showPeople(run: RaceRun, t: number): void {
    for (const { person, h } of this.walkers) {
      if (!h) continue; const ahead = h.s - run.s, { body } = person; body.visible = ahead > -6 && ahead < 60; if (!body.visible) continue;
      const mid = (h.box.x0 + h.box.x1) / 2, pace = h.swing * h.pace * Math.cos(t * h.pace + h.phase);
      if (h.hitAt === null) { stand(body, h.s, mid + run.shift(h), h.box.y0); body.rotateY(pace > 0 ? -Math.PI / 2 : Math.PI / 2); person.stroll(run.shift(h) * 4.4 * Math.sign(pace || 1), false); } else { const k = t - h.hitAt, go = 1 - Math.exp(-k * 5); stand(body, h.s + 0.3 * go, mid + run.shift(h) - h.side * 0.8 * go, h.box.y0); body.rotateY(Math.PI * 0.85); person.leap(k); }
    }
    const taken = new Set<Person>();
    for (const p of this.folk) p.body.visible = false;
    for (const f of this.crowd) {
      const ahead = f.s - run.s; if (ahead < (run.finishedAt === null ? -7 : -20) || ahead > 46 || taken.has(f.person)) continue; taken.add(f.person);
      const { person } = f; person.body.visible = true; stand(person.body, f.s, f.x, f.y); person.body.rotateY(-f.turn + (f.mood === 'salute' ? 0 : Math.max(-0.7, Math.min(0.7, ahead * 0.06)) * -Math.sign(f.x)));
      const wild = f.mood === 'cheer' || (f.mood === 'watch' && Math.abs(ahead) < 7 && run.opened); if (f.mood === 'salute' && !(run.phase === 'done' && f.s > DOCK)) person.salute(); else if (wild || f.s > DOCK) person.cheer(t * 0.8 + f.s); else { person.salute(); person.stroll(Math.PI / 2, false); }
    }
  }

  /** The camera: past their faces first, then behind yours all the way, and still at the end. */
  private film(run: RaceRun, dt: number, step: number, still: boolean): void {
    const { look } = this, t = run.time, r = room(run.s), d = deckAt(run.s), follow = (k: number) => 1 - Math.exp(-(step || 0) * k);
    if (step === 0 && dt === 0) { look.x = run.x; look.y = run.y; }
    look.x = mix1(look.x, run.x, follow(9)); look.y = mix1(look.y, run.y, follow(8)); look.way = mix1(look.way, run.lineAt(run.s + 11).x, follow(3.5)); look.jolt *= Math.exp(-dt * 6); if (run.bumpedAt > t - step - 1e-6 && step > 0) look.jolt = 1;
    look.roll = mix1(look.roll, still ? 0 : Math.max(-0.12, Math.min(0.12, -run.vx * 0.012 - spot(run.s).bend * run.speed * 0.022)), follow(5));
    const rush = run.flying ? run.rush : 0; look.gun = mix1(look.gun, run.flying && !run.mark && t > (run.shots.at(-1)?.at ?? -9) + 0.7 ? 0.42 : 0, follow(7)); // at ease, you see what it carries
    look.fov = mix1(look.fov, 74 + (still ? 0 : rush * 13), follow(3.5) || (t < 0.1 ? 1 : 0)); this.aim();
    const back = 2.75 + rush * 0.35, wall = d.half - 0.35, cx = Math.max(-wall, Math.min(wall, look.x * 0.86)), cy = Math.max(d.floor + 0.5, Math.min(d.ceil - 0.3, look.y + 0.78));
    let eye = { s: run.s - back, x: cx, y: Math.min(cy, r.high + 0.6) }, to = { s: run.s + 6.5, x: mix1(look.x * 0.93, look.way, 0.3), y: look.y - 0.32 };
    const ends = run.finishedAt === null ? 0 : smooth(0, 1.7, t - run.finishedAt); // it lands on its backpack, and that is what you look at
    if (ends) { const arc = Math.sin(ends * Math.PI); eye = { s: mix1(eye.s, DOCK + 2.5, ends), x: mix1(eye.x, 0.75, ends) + arc * 1.9, y: mix1(eye.y, 1.98, ends) + arc * 1.2 }; const see = Math.min(1, ends * 4); to = { s: mix1(to.s, run.s, see), x: mix1(to.x, run.x, see), y: mix1(to.y, run.y - 0.36, see) }; } // around it, to look it in the face
    const intro = still ? (t < 1.3 ? 1 : 0) : 1 - smooth(1.15, 2.75, t);
    if (intro) { // from one face to the next, then up and over
      const w = still ? 0.5 : smooth(-0.6, 1.9, t), side = mix1(-2.5, 1.7, w), front = { s: START + 2.6 - (1 - intro) * 0.6, x: side, y: 1.62 }, k = 1 - intro, over = Math.sin(k * Math.PI);
      const a = k * Math.PI, rs = (START + 2.4 + eye.s) / 2, rr = (START + 2.4 - eye.s) / 2; // half a circle around the line
      eye = { s: k > 0 ? rs + Math.cos(a) * rr : front.s, x: mix1(side, eye.x, smooth(0, 0.8, k)) + over * 2.35 * (1 - smooth(0.45, 0.9, k)), y: mix1(front.y, eye.y, k) + over * 0.75 };
      eye.x = Math.max(-2.75, Math.min(2.75, eye.x));
      to = { s: mix1(START - 0.2, to.s, smooth(0.35, 1, k)), x: mix1(side * 0.72, to.x, k), y: mix1(1.5, to.y, k) };
    }
    const shake = still ? 0 : look.jolt * 0.09 + rush * 0.006;
    for (const c of [this.camera, this.monitorCamera]) {
      this.at(c.position, eye.s, eye.x + shake * Math.sin(t * 71), eye.y + shake * Math.sin(t * 93)); this.at(this.a, to.s, to.x, to.y);
      const q = spot(run.s); c.up.set(-Math.sin(q.yaw) * Math.sin(q.pitch), Math.cos(q.pitch), Math.cos(q.yaw) * Math.sin(q.pitch)); c.lookAt(this.a); if (!intro && !ends) { c.updateMatrixWorld(); const at = this.at(this.b, run.s, run.x, run.y).project(c).x, tan = Math.tan((c.fov * Math.PI) / 360) * c.aspect, out = Math.max(0, Math.abs(at) - 0.44); if (out && Math.abs(at) < 4) c.rotateY(-Math.sign(at) * (Math.atan(Math.abs(at) * tan) - Math.atan(0.44 * tan))); } c.rotateZ(look.roll + shake * 0.4 * Math.sin(t * 57)); c.updateMatrixWorld();
    }
    this.at(this.jets.position, run.s + 0.1, run.x, run.y - 0.45); this.jets.intensity = 0.5 + rush * 0.7;
  }

  /** Whatever it shoots with. */
  private fire(run: RaceRun, t: number): void {
    this.flash.intensity = 0;
    const shot = run.shots[run.shots.length - 1]; if (!shot || t > shot.at + 1.1) return;
    const k = t - shot.at, { dog } = run, hot = this.hot.get(dog)!, from = this.own!.muzzle(this.e), eye = this.camera.position, face = this.camera.quaternion, r = new Rng(Math.floor(shot.at * 60));
    const aim = (i: number, out: T.Vector3) => this.at(out, shot.to[i].s - 0.15, shot.to[i].x, shot.to[i].y + 1.15), lit = Math.max(0, 1 - k / 0.3);
    if (lit) { this.flash.color.copy(hot); this.flash.position.copy(from); this.flash.intensity = 5 * lit; }
    if (dog === 'guarddog' && k < 0.34) for (let i = 0; i < 4; i++) { const q = (k - i * 0.055) / 0.11; if (q < 0 || q > 1.1) continue; aim(0, this.b); this.b.x += (r.next() - 0.5) * 0.5; this.b.y += (r.next() - 0.5) * 0.7; this.a.lerpVectors(from, this.b, Math.max(0, q - 0.35)); this.c.lerpVectors(from, this.b, Math.min(1, q)); this.streaks.add(this.a, this.c, 0.07, eye, 5, 3.2, 1.2); this.puffs.add(from, 0.4 + r.next() * 0.35, face, 3, 1.7, 0.6); if (q > 0.85) this.puffs.add(this.b, 0.5, face, 3, 1.8, 0.8); }
    else if (dog === 'rover' && k < 0.36) { aim(0, this.b); const p = 1 - (k / 0.36) ** 2; this.streaks.add(from, this.b, 0.09, eye, 6 * p, 4.6 * p, 2 * p); this.streaks.add(from, this.b, 0.4, eye, 1.1 * p, 0.55 * p, 0.05 * p); this.puffs.add(this.b, 0.7 * p, face, 4, 2.2, 0.4); this.puffs.add(from, 0.16, face, 3 * p, 1.8 * p, 0.3 * p); }
    else if (dog === 'hotdog' && k < 0.85) { aim(0, this.b); for (let i = 0; i < 46; i++) { const born = (i / 46) * 0.4, age = k - born, a = r.next(), b = r.next(), q = age / 0.32; if (age < 0 || q > 1.15) continue; this.a.lerpVectors(from, this.b, q); const w = 0.1 + q * 0.75; this.a.x += (a - 0.5) * w; this.a.y += (b - 0.4) * w; const p = (1.15 - q) * 0.8; this.puffs.add(this.a, 0.22 + q * 0.95, face, 2.6 * p, (1.25 - q * 0.75) * p, (0.4 - q * 0.36) * p); } if (k > 0.2) for (let i = 0; i < 10; i++) { const q = (k * 1.8 + r.next()) % 1; this.puffs.add(this.a.set(this.b.x + (r.next() - 0.5) * 0.7, this.b.y - 0.9 + q * 1.7, this.b.z + (r.next() - 0.5) * 0.3), 0.7 * (1 - q * 0.6), face, 1.8 * (1 - q), 0.65 * (1 - q), 0.08 * (1 - q)); } }
    else if (dog === 'k9' && k < 0.4) { const p = (1 - k / 0.4) * (0.75 + 0.25 * Math.sin(k * 160)), jump = new Rng(Math.floor(t * 24) + 5); let last = from.clone(); shot.to.forEach((_, i) => { const end = aim(i, v3()), n = 9; for (let j = 1; j <= n; j++) { const q = last.clone().lerp(end, 1 / (n - j + 1)); if (j < n) q.add(this.c.set(jump.next() - 0.5, jump.next() - 0.5, jump.next() - 0.5).multiplyScalar(0.55)); this.streaks.add(last, q, 0.07, eye, 3 * p, 5 * p, 8 * p); this.streaks.add(last, q, 0.42, eye, 0.12 * p, 0.45 * p, 1.2 * p); if (j % 3 === 1) this.streaks.add(q, this.a.copy(q).add(this.c.set(jump.next() - 0.5, jump.next() - 0.5, jump.next() - 0.5).multiplyScalar(1.1)), 0.035, eye, 1.5 * p, 3 * p, 5 * p); last = q; } this.puffs.add(end, 0.9, face, 0.4 * p, 1 * p, 2 * p); }); }
    else if (dog === 'dogbreath') { aim(0, this.b); for (let i = 0; i < 40; i++) { const born = (i / 40) * 0.35, age = k - born, a = r.next(), b = r.next(), q = Math.min(1, age / 0.4), late = age / 0.95; if (age < 0 || late > 1) continue; this.a.lerpVectors(from, this.b, 1 - (1 - q) ** 2); const w = 0.12 + q * 1.3 + late * 0.8; this.a.x += (a - 0.5) * w; this.a.y += (b - 0.45) * w; const p = (1 - late) * 0.3; this.puffs.add(this.a, 0.3 + q * 1.3 + late, face, 0.28 * p, 1.1 * p, 0.22 * p); } }
  }

  /** Sparks where something was hit. */
  private crash(s: number, x: number, y: number, k: number, seed: number): void {
    const r = new Rng(Math.floor(seed * 97) + 3), n = 16, p = Math.max(0, 1 - k / 0.7); if (!p) return;
    for (let i = 0; i < n; i++) { const a = r.next() * TAU, v = 1.5 + r.next() * 3.5, f = 2 + r.next() * 5, q = (u: number, out: T.Vector3) => this.at(out, s + 0.4 + f * u, x + Math.cos(a) * v * u, y + Math.sin(a) * v * u + 1.2 * u - 5 * u * u); q(k, this.a); q(Math.max(0, k - 0.05), this.b); this.streaks.add(this.a, this.b, 0.035, this.camera.position, 5 * p, 2.6 * p, 0.7 * p); }
    if (k < 0.12) { this.at(this.a, s + 0.5, x, y); this.puffs.add(this.a, 1.4, this.camera.quaternion, 2, 1.2, 0.5); }
  }

  /** Dust in the air that turns into lines when it is fast. */
  private wind(run: RaceRun, still: boolean): void {
    if (still || !run.flying) return; const { rush, s, speed } = run, long = 0.25 + (speed / 12) * 0.5 + rush * 2.2, d = deckAt(s);
    for (const p of this.dust) { const at = s - 2 + ((((p.s - s) % 46) + 46) % 46), h = Math.min(d.half - 0.15, 4.2), low = Math.max(d.floor, -2.6), high = Math.min(d.ceil, 5.6), x = p.x * h, y = mix1(low, high, p.y * 0.5 + 0.5); if (Math.hypot(x - run.x, y - run.y) < 0.9) continue; this.at(this.a, at, x, y); this.at(this.b, at + long, x, y); const k = (0.05 + rush * 0.4) * smooth(44, 26, at - s); this.streaks.add(this.a, this.b, 0.014 + rush * 0.01, this.camera.position, 1.5 * k, 1.7 * k, 2 * k); }
  }

  /** Everything there is, so that all of it gets built before the first race. */
  showEverything(): void {
    this.outside.visible = this.core.visible = this.stands.visible = this.jet!.visible = this.pants.visible = true;
    for (const o of [...this.things.map((t) => t.mesh), ...this.rings.map((r) => r.group), ...this.bots.map((b) => b.group), ...this.walkers.map((w) => w.person.body), ...this.folk.map((p) => p.body), ...[...this.pack.values()].map((p) => p.group), ...this.fixed]) o.visible = true;
    for (const q of this.ship!.stretches) q.group.visible = true;
  }

  private toured = false;
  /** How many looks it takes to have seen everything: what is new in this race, and the ship itself only once. */
  get looks(): number { return this.toured ? 1 : 1 + TOUR; }
  /** One of those looks. Draw it with nothing left out, and nothing on the way will be new to the graphics chip. */
  lookAt(i: number): void {
    this.showEverything();
    this.rings.forEach(({ light }, k) => { light.visible = true; light.material = Object.values(this.lights)[k % 4]; }); this.lamps.forEach((m, k) => { m.material = Object.values(this.lampInk)[k % 3]; });
    const { stretches } = this.ship!;
    stretches.forEach((q, k) => { q.group.visible = Math.floor((k / stretches.length) * TOUR) === i - 1; });
    if (i === TOUR) this.toured = true;
  }
}
