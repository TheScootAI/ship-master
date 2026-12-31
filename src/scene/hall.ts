import * as T from 'three/webgpu';
import { Fn, color, float, mix, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DOLLY, DOOR, HALL, STOP, type Block, type CartRun, type Item } from '../game/cart';
import { HaulRun, PATS } from '../game/haul';
import { OUTLINES, type PartKind } from '../game/parts';
import { reflections } from './contact';
import { Person } from './crew';
import { paintDisplay, paintGlow } from './displays';
import { fuse } from './fuse';
import { assemble, block, finish, kit, model, patches, plate, rect, stencil, turned } from './gear';
import { Nuke } from './nuke';
import { smooth } from './planet';

const STEP = 4, SLOTS = 16; // meters from one rib of the hall to the next, and how many stretches are kept
const WALL = 2.42, HIGH = 5;
const BED = 0.3, SCALE = 0.42; // the cart's floor, and how big the gear is next to a person
const LIGHT = 0xe6eff5; // the ship's lamps are cool; what the crew looks at is warm

const zBlock = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, bevel = 0.015) => block((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, bevel);
/** A slab along the hall whose cross-section runs from one point to the next. */
const slab = (x0: number, y0: number, x1: number, y1: number, thick: number, z0: number, z1: number, bevel = 0.015) => {
  const long = Math.hypot(x1 - x0, y1 - y0);
  return block(0, 0, 0, long, thick, z1 - z0, bevel).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
};
const star = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.4 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  g.closePath(); g.fill();
};
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; };
const picture = (c: HTMLCanvasElement) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };

/** Eight meters of deck: worn plates, a lane line on each side, and the blue runner down the middle. */
function paintDeck(): T.Texture {
  const W = 2 * WALL, K = 180, [c, g] = canvas(Math.round(W * K), 8 * K), r = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
  const X = (m: number) => (m + WALL) * K;
  g.fillStyle = '#454c52'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 900; i++) { g.globalAlpha = 0.05; g.fillStyle = r(i) > 0.5 ? '#7f8a92' : '#15191c'; const s = 10 + r(i + 7) * 120; g.fillRect(r(i + 1) * c.width - s / 2, r(i + 2) * c.height - s / 4, s, s * (0.1 + r(i + 3) * 0.4)); }
  g.globalAlpha = 1;
  // Plates, two meters long, with their corners cut.
  for (let k = 0; k < 4; k++) for (const [a, b, off] of [[-WALL, -1.05, 0], [-1.05, 1.05, 0.7], [1.05, WALL, 0.3]]) {
    const y = ((k * 2 + off) % 8) * K, x0 = X(a) + 3, x1 = X(b) - 3, h = 2 * K - 6;
    for (const yy of [y, y - 8 * K]) {
      g.beginPath(); g.moveTo(x0 + 16, yy); g.lineTo(x1 - 16, yy); g.lineTo(x1, yy + 16); g.lineTo(x1, yy + h - 16); g.lineTo(x1 - 16, yy + h); g.lineTo(x0 + 16, yy + h); g.lineTo(x0, yy + h - 16); g.lineTo(x0, yy + 16); g.closePath();
      g.fillStyle = `rgba(${r(k + off) > 0.5 ? '255,250,235' : '0,0,0'},${0.03 + r(k * 3 + off) * 0.06})`; g.fill();
      g.strokeStyle = '#12161a'; g.lineWidth = 7; g.stroke(); g.strokeStyle = '#8a969f55'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#26241f'; for (const [px, py] of [[x0 + 26, yy + 26], [x1 - 26, yy + 26], [x0 + 26, yy + h - 26], [x1 - 26, yy + h - 26]]) { g.beginPath(); g.arc(px, py, 5, 0, 7); g.fill(); }
    }
  }
  // The runner.
  const half = 0.72;
  g.fillStyle = '#17305f'; g.fillRect(X(-half), 0, 2 * half * K, c.height);
  g.fillStyle = '#c9a24a'; for (const s of [-1, 1]) { g.fillRect(X(s * (half - 0.03)) - 5, 0, 10, c.height); g.fillRect(X(s * (half - 0.2)) - 2, 0, 4, c.height); }
  g.fillStyle = '#dfe3e6'; for (const s of [-1, 1]) for (let y = 0; y < 8 * K; y += K / 4) g.fillRect(X(s * (half - 0.115)) - 6, y + 10, 12, 20);
  for (let k = 0; k < 4; k++) {
    const y = (k * 2 + 1) * K;
    g.strokeStyle = '#c9a24a'; g.lineWidth = 5; g.beginPath(); g.ellipse(X(0), y, 0.38 * K, 0.52 * K, 0, 0, 7); g.stroke();
    g.fillStyle = '#e6e9ea'; star(g, X(0), y, 0.27 * K);
    g.fillStyle = '#c9a24a'; star(g, X(0), y - K, 0.07 * K);
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(0), y - K + s * 0.28 * K); g.lineTo(X(-0.2), y - K + s * 0.16 * K); g.lineTo(X(-0.2), y - K + s * 0.21 * K); g.lineTo(X(0), y - K + s * 0.33 * K); g.lineTo(X(0.2), y - K + s * 0.21 * K); g.lineTo(X(0.2), y - K + s * 0.16 * K); g.fill(); }
  }
  // Lane lines, and years of boots and wheels.
  g.fillStyle = '#d8d5ca'; for (const s of [-1, 1]) g.fillRect(X(s * 1.86) - 7, 0, 14, c.height);
  g.fillStyle = '#3f464b'; for (let i = 0; i < 1500; i++) { g.globalAlpha = 0.04 + r(i) * 0.14; const across = i % 3 ? (r(i + 4) - 0.5) * 2 * half : (r(i + 5) - 0.5) * 2 * WALL; g.fillRect(X(across), r(i + 6) * c.height, 1 + r(i + 8) * 2, 8 + r(i + 9) * 60); }
  g.globalAlpha = 1;
  const t = picture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}

/** Yellow and black, for the edges of things that move. */
function paintHazard(): T.Texture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#17150f'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#d9a41c';
  for (const x of [-128, 0, 128]) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 64, 128); g.lineTo(x + 192, 0); g.lineTo(x + 128, 0); g.fill(); }
  const t = picture(c); t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}

/** A long banner in the ship's blue and gold. */
function paintFlag(): T.Texture {
  const [c, g] = canvas(256, 640);
  g.fillStyle = '#14264c'; g.fillRect(0, 0, 256, 640); g.strokeStyle = '#c9a24a'; g.lineWidth = 9; g.strokeRect(14, -20, 228, 645); g.lineWidth = 3; g.strokeRect(28, -20, 200, 630);
  g.fillStyle = '#e2e6ea'; g.beginPath(); g.arc(128, 170, 78, 0, 7); g.fill(); g.fillStyle = '#14264c'; star(g, 128, 174, 66);
  g.fillStyle = '#c9a24a'; for (let i = 0; i < 6; i++) g.fillRect(56 + i * 26, 300, 14, 190 + (i % 2 ? 0 : 34)); g.fillStyle = '#e2e6ea'; star(g, 128, 566, 24);
  return picture(c);
}

interface Walker { person: Person; block: Block | null; phase: number }
interface Lost { item: Item; mesh: T.Object3D; vx: number; vy: number; vz: number; spin: number }

/** The inside of the open pod, as you see it from the hall: a lit, ribbed wall with a space the shape of a backpack, or of a bomb. */
function paintPod(bomb = false): HTMLCanvasElement {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 256; c.height = 470;
  g.fillStyle = '#2b78bd'; g.fillRect(0, 0, 256, 470);
  g.fillStyle = '#dfe6e6'; g.fillRect(20, 20, 216, 430);
  g.fillStyle = '#aab5b8'; for (let x = 32; x < 232; x += 13) g.fillRect(x, 20, 4, 430);
  if (bomb) {
    g.beginPath(); OUTLINES.bomb.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](128 + p.x * 78, 252 - p.y * 78)); g.closePath(); g.fillStyle = '#10171b'; g.fill(); g.lineWidth = 11; g.strokeStyle = '#f4c531'; g.stroke();
    return c;
  }
  for (const [x, y, w, h, r] of [[52, 236, 152, 176, 22], [44, 96, 74, 92, 10], [146, 84, 62, 112, 26]]) {
    g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = '#10171b'; g.fill(); g.lineWidth = 11; g.strokeStyle = '#f4c531'; g.stroke();
  }
  return c;
}

/** Seconds that somebody hangs in the air before the legs start. */
const FRIGHT = 0.42;

/** The hall between storage and the pod bay, seen from behind whoever is pushing the cart. */
export class Hall {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(60, 1, 0.1, 90);
  readonly monitorCamera = new T.PerspectiveCamera(50, 0.82 / 0.56, 0.1, 90);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 56 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private stretches: T.Group[] = [];
  private strips: T.PointLight[] = [];
  private key = new T.DirectionalLight(LIGHT, 1.7);
  private lantern = new T.PointLight(0xbfe8ff, 16, 14, 1.4);
  private fill = new T.HemisphereLight(0xc3cbd0, 0x3a332b, 0.81);
  private cart = new T.Group();
  private pile = new T.Group();
  private wheels: T.Mesh[] = [];
  private gear = new Map<PartKind, T.Group>();
  private nuke: Nuke;
  private rack = new T.Group(); // what it stands on
  /** Has never met a bomb that a friendly pat did not help. */
  private friend = new Person(3, true);
  private pusher = new Person(1);
  private walkers: Walker[] = [];
  private guards: { person: Person; at: number; side: number }[] = [];
  private crates: T.Group[] = [];
  private tools: T.Group[] = [];
  private doors: T.Group[] = [];
  private props = new Map<Block, T.Group>();
  private marks: T.Mesh[] = [];
  private end = new T.Group();
  private podFor = { pack: picture(paintPod()), bomb: picture(paintPod(true)) }; private pod!: T.MeshBasicMaterial;
  private beacons: T.Material[] = []; // the pod's own light, which shows through the haze
  private lost: Lost[] = [];
  private shine = uniform(0); // how far the cart has come: the light on the deck follows
  private run: CartRun | null = null;
  private last = 0;
  private jolt = 0;
  /** Fly off whatever the bomb runs into. */
  private sparks: T.Mesh[] = [];
  private look = { x: 0, fov: 60 };

  constructor() {
    const { scene } = this;
    this.nuke = new Nuke(this.kit, picture(paintGlow()));
    scene.background = new T.Color(0x0f1214);
    scene.fog = new T.Fog(0x14171a, 16, 62);
    scene.environment = reflections();
    scene.environmentIntensity = 0.5;
    scene.add(this.fill);
    const { key } = this;
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 3; key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 9, bottom: -5, near: 1, far: 18 });
    scene.add(key, key.target);
    for (let i = 0; i < 4; i++) { const l = new T.PointLight(LIGHT, 0, 9, 1.5); this.strips.push(l); scene.add(l); }
    this.buildDeck(); this.buildWalls(); this.buildCart(); this.buildThings(); this.buildEnd();
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const wide = w / h;
    // Both walls of the lane have to be in the picture where the cart is.
    this.look.fov = wide < 1 ? Math.min(74, (2 * Math.atan(0.37 / wide * 0.82) * 180) / Math.PI) : 52;
    this.fill.intensity = wide < 1 ? 0.8 : 1.5; // a wide picture shows more of the walls, away from the lamps
    this.camera.fov = this.look.fov; this.camera.aspect = wide;
    const off = ((this.clear.bottom - this.clear.top) / 2) * 0.6;
    if (off) this.camera.setViewOffset(w, h, 0, off, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix(); this.monitorCamera.updateProjectionMatrix();
  }
  /** Where in the hall a page position is, from side to side, at the cart. */
  laneAt(px: number): number { return this.look.x + (px - this.size.w / 2) * this.metersPerPixel; }
  /** How many meters the cart moves for one pixel of the thumb. */
  get metersPerPixel(): number { return (2 * Math.tan((this.look.fov * Math.PI) / 360) * 6.05 * (this.size.w / this.size.h)) / this.size.w; }

  update(run: CartRun, dt: number, still: boolean): void {
    if (run !== this.run) this.begin(run);
    const haul = run instanceof HaulRun ? run : null, t = run.time, step = Math.max(0, t - this.last), { x, y } = run;
    this.last = t;
    this.shine.value = y;
    // Stretches of hall leapfrog ahead.
    this.stretches.forEach((s, j) => { const first = Math.floor((y - 7) / STEP), i = first + ((((j - first) % SLOTS) + SLOTS) % SLOTS); s.position.z = -i * STEP; s.visible = i * STEP < run.length + 1; });
    if (run.blocks.some((b) => b.hitAt !== null && b.hitAt > t - step - 1e-6)) this.bump(1);
    const near = Math.floor((y - 2) / 8);
    this.strips.forEach((l, j) => { const i = near + ((((j - near) % 4) + 4) % 4), at = i * 8 + 4, ahead = at - y; l.position.set(0, HIGH - 0.5, -at); l.intensity = 7 * smooth(-7, -3, ahead) * smooth(24, 14, ahead); });
    this.key.position.set(x * 0.3 - 2.2, 8, -y + 1.5); this.key.target.position.set(x * 0.3, 0, -y - 2.5);

    const pace = run.speed / run.top, tilt = run.vx * -0.035;
    this.cart.position.set(x, 0, -y); this.cart.rotation.y = -run.vx * 0.07;
    for (const w of this.wheels) w.rotation.x = -y / 0.1;
    const rattle = still ? 0 : pace * 0.006;
    this.pile.rotation.z = -run.lean * 0.75; this.pile.position.set(0, BED + rattle * Math.sin(t * 61), 0);
    run.aboard.forEach((item, i) => { const g = this.gear.get(item.kind)!; g.rotation.z = (g.userData.turn as number) - (i ? run.lean * (0.35 + i * 0.2) : 0); });
    this.pusher.body.position.set(x - run.vx * 0.09, 0, -y + 1.16); this.pusher.body.rotation.y = -run.vx * 0.09;
    this.pusher.shove(haul && haul.standing > 0.6 ? 0 : y * 2.25, Math.min(1, pace * 1.1) * (run.time < 1.1 ? 0 : 1), tilt, haul?.armed ? 0.12 * pace : 0);
    if (haul) this.carry(haul, t, dt, still);
    for (const item of run.items) if (item.offAt !== null && item.offAt <= t && !this.lost.some((l) => l.item === item) && run.phase === 'roll') this.fling(item);
    for (const l of this.lost) {
      const m = l.mesh, floor = 0.13;
      l.vy -= 11 * step; m.position.x += l.vx * step; m.position.y += l.vy * step; m.position.z += l.vz * step;
      if (m.position.y < floor) { m.position.y = floor; if (l.vy < -0.6) { l.vy *= -0.38; l.spin *= 0.6; } else l.vy = 0; l.vx *= 0.72; l.vz *= 0.72; if (!l.vy) l.spin = 0; }
      if (Math.abs(m.position.x) > WALL - 0.3) { m.position.x = Math.sign(m.position.x) * (WALL - 0.3); l.vx *= -0.4; }
      m.rotation.x += l.spin * step; m.rotation.z += l.spin * 0.8 * step;
    }
    this.blocks(run, t);
    for (const g of this.guards) { const d = g.at - y; g.person.body.visible = d > -8 && d < 40; g.person.body.rotation.y = g.side * -Math.PI / 2 + Math.max(-0.5, Math.min(0.5, d * 0.12)) * -g.side; }
    const left = run.length + DOOR - y;
    this.end.visible = left < 62;
    for (const m of this.beacons) m.opacity = smooth(60, 46, left);

    this.jolt *= Math.exp(-dt * 7);
    const bob = still ? 0 : Math.sin(y * 4.5) * 0.012 * pace, shake = still ? 0 : this.jolt * 0.05;
    this.look.x += (x * 0.5 - this.look.x) * Math.min(1, dt * 5);
    const start = 1 - smooth(0, 1.1, t), back = 4.9 + start * 1.3 + pace * 0.35, up = 4.15 + start * 0.25;
    const near_ = haul && !haul.armed ? smooth(0.25, 1.0, haul.standing) : 0; // comes closer for the pat
    for (const c of [this.camera, this.monitorCamera]) {
      c.position.set(this.look.x + shake * Math.sin(t * 91) - near_ * 0.35, up + bob + shake * Math.sin(t * 77) - near_ * 1.5, -y + back - near_ * 1.35);
      c.lookAt(this.look.x * 0.9 + near_ * 0.42, 0.95 + near_ * 0.42, -y - 2.9 + near_ * 2.9);
      c.rotation.z += still ? 0 : run.vx * -0.004;
      c.updateMatrixWorld();
    }
  }

  /** The bomb, whoever is about to pat it, and the alarm. */
  private carry(run: HaulRun, t: number, dt: number, still: boolean): void {
    this.nuke.follow(run, still, this.camera);
    const on = run.armed ? (still ? 0.6 : 0.35 + 0.65 * Math.exp(-run.beeped * 4)) : 0;
    this.alarm(on);
    if (run.armed && run.beeped < dt && !still) this.bump(0.25);
    this.nuke.near = 1 - smooth(0.2, 0.8, run.standing);
    this.knock(run, t, still);
    if (!run.armed && run.standing > 0.3) { // steps aside, to see what the other one is up to
      const { pusher } = this, k = smooth(0.35, 0.85, run.standing);
      pusher.body.position.set(run.x - 0.82 * k, 0, -run.y + 1.16 - 0.36 * k); pusher.body.rotation.y = -1.0 * k;
      if (k < 0.9) pusher.stroll(run.standing * 11, false); else pusher.stand();
    }
    const { friend, nuke } = this, stop = run.length + STOP, s = run.standing;
    friend.body.visible = stop - run.y < 40;
    friend.body.position.set(0.73, 0, -stop + 0.48); friend.body.rotation.y = Math.PI / 2 - 0.1;
    if (run.armed) { this.flee(run, t, stop); return; }
    friend.stand();
    const reach = smooth(0.5, 0.85, s) * smooth(PATS[1] + 0.42, PATS[1] + 0.2, s), hit = PATS.reduce((m, p) => Math.max(m, s < p ? smooth(p - 0.16, p, s) : 1 - smooth(p, p + 0.16, s)), 0);
    if (s <= 0) return;
    if (!still) nuke.group.rotation.z += 0.035 * hit; // it rocks a little
    nuke.group.updateWorldMatrix(true, false);
    const spot = nuke.group.localToWorld(new T.Vector3(0.8, 0.5, 0.84)), rest = friend.hand(0).clone(), up_ = spot.clone().add(new T.Vector3(0.15, 0.1, 0.12));
    friend.touch(0, rest.lerp(up_.lerp(spot, hit), reach));
  }

  /** Hears it, sees it, and is gone: through the bay door and around the corner, whichever side the cart leaves time for. */
  private flee(run: HaulRun, t: number, stop: number): void {
    const { friend } = this, s = t - run.fledAt;
    if (s < 0) { friend.stand(); friend.body.rotation.y = Math.PI * 0.8; return; } // is that beeping?
    if (s < FRIGHT) { friend.body.rotation.y = Math.PI; friend.leap(s / FRIGHT); return; }
    const far = this.escape(run), k = (s - FRIGHT) * 6, turn = Math.min(1, k / 0.6);
    const x0 = 0.73, z0 = -stop + 0.48, dx = (far ? -2.7 : 2.7) - x0, dz = -2.6, long = Math.hypot(dx, dz), at = Math.min(k, long);
    friend.body.visible = k < long;
    friend.body.position.set(x0 + (dx * at) / long, 0, z0 + (dz * at) / long);
    const to = Math.atan2(-dx, -dz); friend.body.rotation.y = to + (Math.PI - to) * (1 - turn);
    friend.panic(k * 2.9);
  }
  /** Whether there is time to cross in front of it. */
  private escape(run: HaulRun): boolean { return run.fledFrom > 11; }

  /** What a knock does to the cart, and to whoever pushes it. */
  private knock(run: HaulRun, t: number, still: boolean): void {
    const hit = run.blocks.reduce<Block | null>((m, b) => (b.hitAt !== null && b.hitAt <= t && (!m || b.hitAt > m.hitAt!) ? b : m), null), since = hit ? t - hit.hitAt! : 9;
    const side = hit && ((hit.from + hit.to) / 2 > run.x) !== (hit.kind === 'door') ? 1 : -1, tip = still ? 0 : Math.exp(-since * 6.5) * Math.sin(Math.min(since * 17, Math.PI * 5));
    this.cart.rotation.z = side * 0.2 * tip; this.cart.position.y = 0.08 * Math.abs(tip); this.pusher.body.rotation.x = -0.16 * Math.max(0, tip); this.pusher.body.rotation.z = side * 0.06 * tip;
    this.sparks.forEach((m, i) => {
      const a = i * 2.4, far = 0.06 + since * (2.6 + (i % 4) * 1.1), life = 0.34 + (i % 3) * 0.14;
      m.visible = since < life && !still;
      if (m.visible) { m.position.set(run.x + side * 0.55 - side * far * Math.abs(Math.cos(a)) * 0.8, 0.75 + far * (0.5 + 0.5 * Math.sin(a)) - 4.5 * since * since, -hit!.y - run.speed * since + 0.35 + far * 0.4 * Math.sin(a * 1.7)); m.rotation.set(0, 0, a); m.scale.set(1 - since / life, 1, 1); }
    });
  }

  /** Red light in the whole hall, `k` 0 to 1. */
  private alarm(k: number): void {
    const red = (from: number, much: number) => new T.Color(from).lerp(new T.Color(0xff2a14), k * much);
    for (const l of this.strips) { l.color.copy(red(LIGHT, 0.92)); l.intensity *= 1 + k * 1.4; }
    this.fill.color.copy(red(0xc3cbd0, 0.6)); this.key.color.copy(red(LIGHT, 0.45));
    (this.scene.fog as T.Fog).color.copy(new T.Color(0x14171a).lerp(new T.Color(0x3a0a06), k * 0.8));
  }

  bump(size: number): void { this.jolt = Math.max(this.jolt, size); }

  showEverything(): void {
    for (const g of [...this.stretches, ...this.marks, ...this.sparks, this.end, this.nuke.group, this.rack, this.friend.body, ...this.crates, ...this.tools, ...this.doors, ...this.guards.map((q) => q.person.body), ...this.walkers.map((w) => w.person.body)]) g.visible = true;
  }

  /** Puts everything in its place for a new run. */
  private begin(run: CartRun): void {
    this.run = run; this.last = run.time; this.jolt = 0; this.look.x = 0;
    for (const l of this.lost) l.mesh.removeFromParent();
    this.lost = []; this.props.clear();
    const pools = { crates: [...this.crates], tools: [...this.tools], door: [...this.doors] };
    for (const g of [...this.crates, ...this.tools, ...this.doors]) g.visible = false;
    for (const w of this.walkers) { w.block = null; w.person.body.visible = false; (w.person.body.userData.box as T.Object3D | undefined)?.position.setY(0); }
    // Stripes on the deck in front of whatever stands there: the plain part is the way through.
    const shut = run.blocks.flatMap((b) => (b.kind === 'crew' ? [] : b.kind === 'door' ? [[b, -HALL.half - 0.2, b.from], [b, b.to, HALL.half + 0.2]] : [[b, b.from, b.to]]) as [Block, number, number][]);
    this.marks.forEach((m, i) => { m.visible = i < shut.length; if (!m.visible) return; const [b, from, to] = shut[i]; m.scale.x = to - from; m.position.set((from + to) / 2, 0.012, -b.y + b.deep + 0.42); });
    for (const b of run.blocks) {
      if (b.kind === 'crew') { const w = this.walkers.find((q) => !q.block); if (w) { w.block = b; w.phase = b.y; } continue; }
      const g = pools[b.kind].shift();
      if (!g) continue;
      this.props.set(b, g);
      g.visible = true; g.rotation.set(0, 0, 0);
      g.position.set(b.kind === 'door' ? 0 : (b.from + b.to) / 2, 0, -b.y);
      if (b.kind !== 'door') g.scale.x = (b.to - b.from) / (b.kind === 'crates' ? 1.5 : 1.05);
      else { g.children[0].position.x = b.from; g.children[1].position.x = b.to; }
    }
    const haul = run instanceof HaulRun;
    this.pod.map = haul ? this.podFor.bomb : this.podFor.pack;
    for (const m of this.sparks) m.visible = false;
    this.cart.rotation.z = this.cart.position.y = 0; this.pusher.body.rotation.x = this.pusher.body.rotation.z = 0;
    this.rack.visible = haul; this.friend.body.visible = false; this.friend.body.position.y = 0;
    if (!haul) this.alarm(0);
    for (const [kind, g] of this.gear) { g.visible = run.items.some((i) => i.kind === kind); this.pile.add(g); }
    this.stack(run);
    // Somebody always has time to salute.
    this.guards.forEach((g, i) => {
      g.at = 7 + i * 13 + (run.seed % 5); g.side = i % 2 ? 1 : -1;
      while (run.blocks.some((b) => Math.abs(b.y - g.at) < 1.4)) g.at += 1.5;
      g.person.body.position.set(g.side * 2.12, 0, -g.at); g.person.body.visible = g.at < run.length - 3;
    });
    this.end.position.z = -run.length - DOOR; this.lantern.position.set(0, 3.1, this.end.position.z - 1.9);
  }

  /** The pile: the backpack stands on the cart, and the rest sits on top of it. */
  private stack(run: CartRun): void {
    let top = 0.39;
    if (run instanceof HaulRun) { this.nuke.group.position.set(0, 0.59 + 1.44 * SCALE, 0); this.nuke.group.scale.setScalar(SCALE); this.nuke.group.rotation.set(-0.1, 0, 0); this.nuke.group.userData.turn = 0; return; }
    for (const { kind } of run.items) {
      const g = this.gear.get(kind)!, size = kind === 'pack' ? SCALE : kind === 'crate' ? 0.46 : kind === 'grenade' ? 0.4 : 0.5, low = { pack: 1.06, crate: 0.56, grenade: 0.56, stim: 0.16 }[kind as 'pack'], high = { pack: 0.98, crate: 0.44, grenade: 0.56, stim: 0.16 }[kind as 'pack'];
      g.scale.setScalar(size); g.rotation.set(0, 0, 0); g.userData.turn = 0;
      g.position.set(kind === 'grenade' ? 0.02 : 0, top + low * size, 0);
      top += (low + high) * size;
    }
  }

  private fling(item: Item): void {
    const g = this.gear.get(item.kind)!;
    this.scene.attach(g);
    this.lost.push({ item, mesh: g, vx: item.side * 2.6, vy: 2.4, vz: -(this.run!.speed * 0.75), spin: 7 * item.side });
    this.bump(0.6);
  }

  private blocks(run: CartRun, t: number): void {
    for (const [b, g] of this.props) {
      const since = b.hitAt === null ? -1 : t - b.hitAt;
      if (b.kind === 'door') { g.children[0].position.x = b.from; g.children[1].position.x = b.to; g.position.x = since < 0 ? 0 : Math.sin(since * 50) * 0.02 * Math.exp(-since * 7); continue; }
      const mid = (b.from + b.to) / 2;
      if (since < 0) { g.position.set(mid, 0, -b.y); continue; }
      // Shoved out of the way, tipping as it goes.
      const k = 1 - Math.exp(-since * 6), free = b.side > 0 ? Math.max(0, run.x + DOLLY.x + 0.06 - b.from) : Math.max(0, b.to - run.x + DOLLY.x + 0.06);
      const push = since < 0.02 ? free : Math.max(g.userData.push ?? 0, Math.abs(b.y - run.y) < 1.2 ? free : 0);
      g.userData.push = push;
      g.position.set(mid + b.side * push * k, Math.sin(Math.min(1, since * 3.4) * Math.PI) * 0.1, -b.y - 0.35 * k);
      g.rotation.set(0, b.side * -0.32 * k, b.side * -0.14 * Math.sin(Math.min(1, since * 2.6) * Math.PI));
    }
    for (const w of this.walkers) {
      const b = w.block, { person } = w;
      if (!b) continue;
      const mid = (b.from + b.to) / 2, d = b.y - run.y;
      person.body.visible = d > -8 && d < 46;
      if (!person.body.visible) continue;
      if (b.hitAt === null) {
        const runs = run instanceof HaulRun && run.armed && d < 24, there = Math.abs(mid) > HALL.half - 0.13;
        if (runs) { const box = person.body.userData.box as T.Object3D | undefined; if (box) { box.position.y += (-1.02 - box.position.y) * 0.16; box.rotation.y = 0.5; } } // whatever it was, it can lie there
        if (runs && there) { person.body.position.set(mid, 0, -b.y); person.body.rotation.y += (Math.sign(mid) * Math.PI * 0.62 - person.body.rotation.y) * 0.25; person.attend(t + b.y, 1, 1); continue; } // against the wall, ears shut
        if (runs) { person.body.position.set(mid, 0, -b.y); person.body.rotation.y += (-Math.sign(b.pace) * Math.PI / 2 - person.body.rotation.y) * 0.3; person.sprint(mid * 5); continue; }
        w.phase = mid * 4.4 * Math.sign(b.pace);
        person.body.position.set(mid, 0, -b.y);
        const want = b.pace > 0 ? -Math.PI / 2 : Math.PI / 2;
        person.body.rotation.y += (want - person.body.rotation.y) * 0.16;
        person.stroll(w.phase, !!person.body.userData.box);
      } else {
        const k = t - b.hitAt, go = 1 - Math.exp(-k * 5);
        person.body.position.set(Math.max(-1.95, Math.min(1.95, mid + b.side * 0.95 * go)), 0, -b.y - 0.2 * go);
        person.body.rotation.y = Math.PI * 0.85 * b.side * -1;
        person.leap(k);
      }
    }
  }

  private buildDeck(): void {
    const map = paintDeck(), deck = new T.MeshStandardNodeMaterial(), at = vec2(positionWorld.x.div(2 * WALL).add(0.5), positionWorld.z.div(-8));
    const paint = texture(map, at).rgb, wear = patches(positionWorld.xz.mul(0.35)), runner = smoothstep(0.75, 0.7, positionWorld.x.abs());
    deck.colorNode = paint.mul(wear.mul(0.25).add(0.72));
    deck.roughnessNode = mix(float(0.36).add(wear.mul(0.22)), float(0.88), runner);
    deck.metalnessNode = mix(float(0.35), float(0), runner);
    // The strips overhead, smeared in the polished steel.
    const z = positionWorld.z.negate().add(this.shine.mul(0)).div(8).fract().sub(0.5).abs().mul(8);
    deck.emissiveNode = Fn(() => vec3(0.72, 0.88, 1).mul(smoothstep(1.7, 0, z).pow(2)).mul(smoothstep(WALL, 0.4, positionWorld.x.abs())).mul(mix(float(0.05), float(0.018), runner)).mul(wear.mul(0.6).add(0.5)))();
    const m = new T.Mesh(new T.PlaneGeometry(2 * WALL + 2, 160).rotateX(-Math.PI / 2), deck);
    m.position.z = -65; m.receiveShadow = true;
    this.scene.add(m);
  }

  /** One stretch: a rib, and what is on the wall on each side of it. */
  private buildWalls(): void {
    const k = this.kit, hull = finish(0x5d6264, { rough: 0.74, metal: 0.15, worn: 0.3 }), deep = finish(0x2f3436, { rough: 0.8, metal: 0.15, worn: 0.2 }), blue = finish(0x2a4f86, { rough: 0.5, metal: 0.2, worn: 0.7 });
    const lamp = new T.MeshBasicMaterial({ color: new T.Color(2.1, 2.35, 2.5) }), cool = new T.MeshBasicMaterial({ color: new T.Color(0.42, 1.15, 1.9) }), ember = new T.MeshBasicMaterial({ color: new T.Color(2.4, 1.05, 0.24) });
    const flag = new T.MeshStandardMaterial({ map: paintFlag(), roughness: 0.95, emissive: 0xffffff, emissiveMap: paintFlag(), emissiveIntensity: 0.16 });
    const screens = [11, 23, 37, 52].map((s, i) => { const t = picture(paintDisplay(s, (['map', 'rows', 'bars', 'map'] as const)[i])); return new T.MeshBasicMaterial({ map: t, color: i % 2 ? new T.Color(1.25, 1.2, 1.1) : new T.Color(1.35, 0.86, 0.5) }); });
    const halo = new T.MeshBasicMaterial({ map: picture(paintGlow()), color: 0xff9a3c, transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    type Side = Partial<Record<'hull' | 'deep' | 'dark' | 'steel' | 'yellow' | 'lamp' | 'ember' | 'cool' | 'blue' | 'black' | 'olive', T.BufferGeometry[]>>;
    const mats = { hull, deep, blue, lamp, ember, cool, dark: k.dark, steel: k.steel, yellow: k.yellow, black: k.black, olive: k.olive };
    const Z0 = -STEP, Z1 = 0; // the wall between two ribs
    const wall: Side = { // drawn for the right-hand side
      deep: [slab(WALL + 0.06, 0, WALL + 0.06, 1.95, 0.1, Z0, Z1), slab(WALL + 0.04, 1.9, 1.5, HIGH, 0.1, Z0, Z1)],
      hull: [zBlock(WALL - 0.18, WALL + 0.1, 0, 0.17, Z0, Z1), ...[0, 1, 2].map((i) => slab(WALL - 0.04 - i * 0.27, 2.06 + i * 0.7, WALL - 0.29 - i * 0.27, 2.68 + i * 0.7, 0.05, Z0 + 0.12, Z1 - 0.12, 0.02))],
      cool: [zBlock(WALL - 0.21, WALL - 0.17, 0.035, 0.085, Z0 + 0.6, Z1 - 0.6, 0)],
    };
    const pipe = (y: number, x: number, r: number) => turned([[-(Z1 - Z0) / 2, r], [(Z1 - Z0) / 2, r]], 0, 0, 12).rotateY(Math.PI / 2).translate(x, y, (Z0 + Z1) / 2);
    const mid = (Z0 + Z1) / 2;
    const kinds: { parts: Side; more?: (g: T.Group, s: number) => void }[] = [
      { // a desk of screens
        parts: { dark: [zBlock(WALL - 0.42, WALL, 0.17, 0.86, mid - 1.25, mid + 1.25, 0.03), slab(WALL - 0.46, 0.88, WALL - 0.02, 1.12, 0.07, mid - 1.3, mid + 1.3), zBlock(WALL - 0.12, WALL, 1.15, 1.98, mid - 1.2, mid + 1.2, 0.03)], yellow: [zBlock(WALL - 0.44, WALL - 0.4, 0.17, 0.24, mid - 1.25, mid + 1.25, 0.005)], deep: [-0.8, -0.27, 0.27, 0.8].map((z) => zBlock(WALL - 0.435, WALL - 0.41, 0.3, 0.8, mid + z - 0.22, mid + z + 0.22, 0.008)) },
        more: (g, s) => { for (const [i, z] of [-0.62, 0.62].entries()) { const m = new T.Mesh(new T.PlaneGeometry(1.08, 0.66), screens[i * 2 + (s > 0 ? 0 : 1)]); m.position.set(s * (WALL - 0.135), 1.56, mid + z); m.rotation.y = -s * Math.PI / 2; g.add(m); } },
      },
      { // a banner between two pillars of light
        parts: { hull: [zBlock(WALL - 0.24, WALL, 0.1, 2.0, mid - 1.25, mid - 0.85, 0.04), zBlock(WALL - 0.24, WALL, 0.1, 2.0, mid + 0.85, mid + 1.25, 0.04)], ember: [-1.05, 1.05].map((z) => zBlock(WALL - 0.27, WALL - 0.235, 0.3, 1.8, mid + z - 0.018, mid + z + 0.018, 0)), dark: [zBlock(WALL - 0.16, WALL, 2.0, 2.1, mid - 0.7, mid + 0.7, 0.02)] },
        more: (g, s) => { const m = new T.Mesh(new T.PlaneGeometry(0.92, 1.85), flag); m.position.set(s * (WALL - 0.13), 1.12, mid); m.rotation.y = -s * Math.PI / 2; g.add(m); for (const z of [-1.05, 1.05]) { const h = new T.Mesh(new T.PlaneGeometry(1.3, 2.6), halo); h.position.set(s * (WALL - 0.29), 1.05, mid + z); h.rotation.y = -s * Math.PI / 2; g.add(h); } },
      },
      { // pipes and a locker
        parts: { steel: [pipe(0.62, WALL - 0.12, 0.055), pipe(1.42, WALL - 0.1, 0.035)], olive: [pipe(0.82, WALL - 0.13, 0.075)], dark: [pipe(1.6, WALL - 0.1, 0.05), ...[-1.3, 0.1, 1.3].map((z) => zBlock(WALL - 0.24, WALL, 0.5, 1.7, mid + z - 0.05, mid + z + 0.05, 0.02))], hull: [zBlock(WALL - 0.3, WALL, 0.17, 1.86, mid + 0.3, mid + 1.05, 0.03)], yellow: [zBlock(WALL - 0.315, WALL - 0.295, 1.55, 1.63, mid + 0.4, mid + 0.95, 0.004)], black: [zBlock(WALL - 0.315, WALL - 0.295, 0.9, 1.1, mid + 0.42, mid + 0.47, 0.004)] },
      },
      { // supplies waiting for a pod
        parts: { dark: [0.2, 0.78, 1.36].map((y) => zBlock(WALL - 0.42, WALL, y, y + 0.05, mid - 1.35, mid + 1.35, 0.01)).concat([-1.33, 0, 1.33].map((z) => zBlock(WALL - 0.42, WALL - 0.36, 0.05, 1.95, mid + z - 0.03, mid + z + 0.03, 0.008))), yellow: [[0.25, -0.95], [0.25, 0.4], [0.83, -0.35], [0.83, 0.95], [1.41, 0.45]].map(([y, z]) => zBlock(WALL - 0.4, WALL - 0.06, y + 0.02, y + 0.36, mid + z - 0.24, mid + z + 0.24, 0.03)), olive: [[0.25, -0.35], [0.25, 0.98], [0.83, -1], [0.83, 0.32], [1.41, -0.7]].map(([y, z]) => zBlock(WALL - 0.38, WALL - 0.06, y + 0.02, y + 0.42, mid + z - 0.26, mid + z + 0.26, 0.03)) },
      },
    ];
    /** An eight-sided frame across the hall. */
    const arch = (out: number, cut: number, z0: number, z1: number, x = WALL - 0.24) => {
      const inner = [[x, 0.02], [x, 1.8], [x - 0.86, HIGH - 0.42], [-x + 0.86, HIGH - 0.42], [-x, 1.8], [-x, 0.02]].map(([a, b]) => ({ x: a, y: b })), outer = [[-x - out, 0], [-x - out, 1.8 + cut], [-x + 0.86 - cut, HIGH - 0.42 + out], [x - 0.86 + cut, HIGH - 0.42 + out], [x + out, 1.8 + cut], [x + out, 0]].map(([a, b]) => ({ x: a, y: b }));
      return plate([...inner, ...outer].reverse(), z1 - z0, (z0 + z1) / 2, 0.03);
    };
    const built = [[0, 3], [2, 1], [3, 2], [1, 0]].map(([left, right], j) => {
      const list: Side = {
        hull: [arch(0.5, 0.2, -0.5, 0.02)], blue: [arch(0.3, 0.12, -0.4, -0.08, WALL - 0.3)],
        deep: [zBlock(-1.6, 1.6, HIGH - 0.02, HIGH + 0.06, -STEP, 0, 0)],
      };
      if (j % 2) list.lamp = [zBlock(-0.95, 0.95, HIGH - 0.2, HIGH - 0.13, -2.08, -1.98, 0)];
      const add = (from: Side, mirror: boolean) => { for (const [m, parts] of Object.entries(from)) (list[m as keyof Side] ??= []).push(...parts.map((p) => { const g = p.clone(); if (mirror) { g.scale(-1, 1, 1); const pos = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < pos.count; i += 3) for (const a of [pos, n]) { const v = [1, 2].map((q) => [a.getX(i + q), a.getY(i + q), a.getZ(i + q)]); a.setXYZ(i + 1, v[1][0], v[1][1], v[1][2]); a.setXYZ(i + 2, v[0][0], v[0][1], v[0][2]); } } return g; })); };
      add(wall, false); add(wall, true); add(kinds[right].parts, false); add(kinds[left].parts, true);
      const g = new T.Group();
      for (const [m, parts] of Object.entries(list)) { const mesh = new T.Mesh(mergeGeometries(parts)!, mats[m as keyof typeof mats]); mesh.receiveShadow = !['lamp', 'cool', 'ember'].includes(m); g.add(mesh); }
      fuse(g);
      if (j % 2) for (const s of [-1, 1]) { const m = new T.Mesh(new T.PlaneGeometry(0.56, 1.4), flag); m.position.set(s * 1.32, HIGH - 1.15, 0.05); g.add(m); } // pennants under every other rib
      kinds[right].more?.(g, 1); kinds[left].more?.(g, -1);
      return g;
    });
    for (let j = 0; j < SLOTS; j++) { const g = built[j % 4].clone(); this.stretches.push(g); this.scene.add(g); }
  }

  private buildCart(): void {
    const { kit: k, cart, pile } = this, { x: w, y: d } = DOLLY;
    const bar = (x0: number, x1: number, y: number, z: number, r: number) => turned([[x0, 0], [x0, r], [x1, r], [x1, 0]], y, z, 12);
    const post = (x: number, z: number) => turned([[0.2, 0.02], [1.02, 0.02]], 0, 0, 10).rotateZ(Math.PI / 2).translate(x, 0, z);
    cart.add(assemble(k, {
      mid: [plate(rect(0, 0, w, d, 0.06), 0.06, 0, 0.015).rotateX(-Math.PI / 2).translate(0, BED - 0.03, 0)],
      dark: [zBlock(-w + 0.05, w - 0.05, BED - 0.13, BED - 0.05, -d + 0.1, d - 0.1, 0.01), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => zBlock(a * (w - 0.09) - 0.03, a * (w - 0.09) + 0.03, 0.1, BED - 0.06, b * (d - 0.15) - 0.05, b * (d - 0.15) + 0.05, 0.01))), bar(-w + 0.06, w - 0.06, 1.02, d + 0.12, 0.028)],
      steel: [post(-w + 0.1, d + 0.1), post(w - 0.1, d + 0.1), bar(-w + 0.1, w - 0.1, 0.62, d + 0.1, 0.014)],
      yellow: [-1, 1].flatMap((a) => [-1, 1].map((b) => zBlock(a * (w - 0.04) - 0.05, a * (w - 0.04) + 0.05, BED - 0.1, BED + 0.035, b * (d - 0.05) - 0.055, b * (d - 0.05) + 0.055, 0.015))),
    }));
    const wheel = mergeGeometries([turned([[-0.028, 0], [-0.028, 0.09], [-0.018, 0.1], [0.018, 0.1], [0.028, 0.09], [0.028, 0]], 0, 0, 20)])!;
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const m = new T.Mesh(wheel, k.black); m.position.set(a * (w - 0.09) + a * 0.05, 0.1, b * (d - 0.15)); m.castShadow = true; cart.add(m); this.wheels.push(m); }
    // Two boxes lie in front, and straps hold the backpack.
    pile.add(assemble(k, { olive: [zBlock(-0.41, -0.01, 0, 0.38, -0.4, 0.4, 0.035), zBlock(0.01, 0.41, 0, 0.38, -0.4, 0.4, 0.035)], dark: [-0.21, 0.21].flatMap((x) => [-0.22, 0.22].map((z) => zBlock(x - 0.205, x + 0.205, -0.002, 0.39, z - 0.03, z + 0.03, 0.01))), yellow: [-0.21, 0.21].map((x) => zBlock(x - 0.1, x + 0.1, 0.12, 0.26, 0.39, 0.412, 0.005)), black: [zBlock(-0.46, 0.46, 0.82, 0.86, 0.135, 0.15, 0.004)], steel: [zBlock(-0.05, 0.05, 0.81, 0.87, 0.145, 0.168, 0.006)] }));
    for (const kind of ['pack', 'crate', 'grenade', 'stim'] as const) { const g = model(kind, k); this.gear.set(kind, g); pile.add(g); }
    this.gear.set('bomb', this.nuke.group); pile.add(this.nuke.group);
    // The bomb stands in a cradle, and somebody has put a cushion under it.
    this.rack.add(assemble(k, { orange: [zBlock(-0.36, 0.36, 0.385, 0.6, -0.3, 0.3, 0.06)], dark: [...[-1, 1].flatMap((s) => [zBlock(s * 0.4 - 0.03, s * 0.4 + 0.03, 0.385, 0.86, -0.31, -0.23, 0.01), zBlock(s * 0.4 - 0.03, s * 0.4 + 0.03, 0.385, 0.86, 0.2, 0.28, 0.01)])], yellow: [-1, 1].map((s) => zBlock(s * 0.4 - 0.035, s * 0.4 + 0.035, 0.84, 0.89, -0.32, 0.29, 0.01)) }));
    pile.add(this.rack); this.scene.add(this.friend.body);
    const spark = new T.MeshBasicMaterial({ color: new T.Color(3.2, 1.7, 0.5) }), thin = new T.BoxGeometry(0.15, 0.022, 0.022);
    for (let i = 0; i < 14; i++) { const m = new T.Mesh(thin, spark); m.visible = false; this.sparks.push(m); this.scene.add(m); }
    pile.position.y = BED;
    cart.add(pile);
    this.scene.add(cart, this.pusher.body);
  }

  private buildThings(): void {
    const k = this.kit, shell = finish(0xb7bec2, { rough: 0.6, metal: 0.2, worn: 0.6 }), hazard = new T.MeshStandardMaterial({ map: paintHazard(), roughness: 0.65 });
    const add = (g: T.Group, list: T.Group[]) => { g.visible = false; g.traverse((o) => { if (o instanceof T.Mesh) o.castShadow = o.receiveShadow = true; }); this.scene.add(g); list.push(g); };
    const case_ = (x0: number, x1: number, y0: number, y1: number, d: number) => ({
      mid: [zBlock(x0, x1, y0, y1, -d, d, 0.04)],
      dark: [zBlock(x0 - 0.012, x1 + 0.012, y0 + (y1 - y0) * 0.62, y0 + (y1 - y0) * 0.68, -d - 0.012, d + 0.012, 0.006), ...[0.2, 0.8].map((q) => { const x = x0 + (x1 - x0) * q; return zBlock(x - 0.04, x + 0.04, y0, y1 + 0.012, -d - 0.018, d + 0.018, 0.012); })],
      yellow: [zBlock(x0 + (x1 - x0) * 0.36, x0 + (x1 - x0) * 0.64, y0 + (y1 - y0) * 0.2, y0 + (y1 - y0) * 0.46, d - 0.005, d + 0.012, 0.004), ...[x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [-d, d].map((z) => zBlock(x - 0.055, x + 0.055, y - 0.012, y + 0.05, z - 0.055, z + 0.055, 0.015))))],
    });
    const word = (text: string, w: number, x: number, y: number, z: number, ink = '#e8e4d6') => { const m = stencil(text, w, w / 4.6, ink); m.position.set(x, y, z); return m; };
    for (let i = 0; i < 6; i++) {
      const parts = [case_(-0.75, 0.75, 0.02, 0.62, 0.42), i % 2 ? case_(-0.62, 0.06, 0.63, 1.05, 0.34) : case_(-0.1, 0.66, 0.63, 1.12, 0.36)], g = new T.Group();
      g.add(assemble({ ...k, mid: shell }, { mid: parts.flatMap((p) => p.mid), dark: parts.flatMap((p) => p.dark), yellow: parts.flatMap((p) => p.yellow) }));
      g.add(word(['FRAGILE', 'LIBERTY', 'THIS WAY UP'][i % 3], 0.5, 0, 0.53, 0.434));
      add(g, this.crates);
    }
    for (let i = 0; i < 3; i++) { // a tool cabinet somebody left out
      const g = new T.Group(), y = [0.16, 0.32, 0.5, 0.72];
      g.add(assemble(k, {
        orange: [zBlock(-0.5, 0.5, 0.12, 0.92, -0.32, 0.32, 0.03)], dark: [zBlock(-0.52, 0.52, 0.92, 0.97, -0.34, 0.34, 0.015), ...y.map((v, n) => zBlock(-0.46, 0.46, v - 0.004, v + 0.004, 0.31, 0.327, 0.001 * (n + 1))), ...[-0.42, 0.42].flatMap((x) => [-0.25, 0.25].map((z) => zBlock(x - 0.03, x + 0.03, 0, 0.13, z - 0.06, z + 0.06, 0.02)))],
        steel: [...y.map((v) => zBlock(-0.3, 0.3, v + 0.07, v + 0.095, 0.32, 0.35, 0.006)), turned([[-0.3, 0], [-0.3, 0.02], [0.1, 0.02], [0.12, 0.045], [0.2, 0.045], [0.22, 0]], 1.0, 0.05, 10), turned([[-0.1, 0], [-0.1, 0.025], [0.3, 0.025], [0.3, 0]], 1.0, -0.12, 10)],
      }));
      add(g, this.tools);
    }
    const pale = finish(0xc3cac6, { rough: 0.6, metal: 0.1, worn: 0.5 });
    for (let i = 0; i < 4; i++) { // half a bulkhead door on each side, stuck
      const g = new T.Group();
      for (const s of [-1, 1]) {
        const leaf = new T.Group();
        leaf.add(assemble(k, {
          mid: [zBlock(Math.min(0, s * 3), Math.max(0, s * 3), 0.03, 2.35, -0.11, 0.11, 0.03)], dark: [0.5, 1.05, 1.6].map((x) => zBlock(s * x - 0.03, s * x + 0.03, 0.12, 2.26, -0.13, 0.13, 0.01)),
          yellow: [zBlock(s * 0.32 - 0.05, s * 0.32 + 0.05, 1.0, 1.34, 0.1, 0.14, 0.01)],
        }));
        leaf.add(assemble({ ...k, steel: pale }, { steel: [zBlock(Math.min(s * 0.5, s * 2.9), Math.max(s * 0.5, s * 2.9), 1.5, 1.72, 0.1, 0.13, 0.01), zBlock(Math.min(s * 0.5, s * 2.9), Math.max(s * 0.5, s * 2.9), 0.55, 0.63, 0.1, 0.13, 0.01)] })); // so that it shows from far away, also in the dark
        const edge = new T.BoxGeometry(0.17, 2.32, 0.235), q = edge.attributes.uv; for (let n = 0; n < q.count; n++) q.setXY(n, q.getX(n) * 0.5, q.getY(n) * 6);
        const strip = new T.Mesh(edge, hazard); strip.position.set(s * 0.085, 1.19, 0); leaf.add(strip);
        const beacon = new T.Mesh(new T.CylinderGeometry(0.06, 0.07, 0.1, 14), new T.MeshBasicMaterial({ color: new T.Color(2.6, 0.9, 0.14) })); beacon.position.set(s * 0.1, 2.42, 0); leaf.add(beacon);
        g.add(leaf);
      }
      add(g, this.doors);
    }
    const paint = new T.MeshStandardNodeMaterial({ roughness: 0.75, transparent: true, depthWrite: false }), band = positionWorld.x.add(positionWorld.z).mul(3.6).fract().sub(0.5).abs();
    paint.colorNode = mix(color(0x15130d), color(0xe3b01f), smoothstep(0.23, 0.27, band)); paint.opacityNode = patches(positionWorld.xz.mul(1.7)).mul(0.35).add(0.62);
    for (let i = 0; i < 20; i++) { const m = new T.Mesh(new T.PlaneGeometry(1, 0.42).rotateX(-Math.PI / 2), paint); m.visible = false; m.receiveShadow = true; this.marks.push(m); this.scene.add(m); }
    for (let i = 0; i < 6; i++) {
      const person = new Person(i, true);
      if (i % 2) { const b = person.body.userData.box = assemble(k, { olive: [zBlock(-0.17, 0.17, 1.02, 1.26, -0.48, -0.2, 0.02)], yellow: [zBlock(-0.12, 0.12, 1.255, 1.27, -0.42, -0.26, 0.004)] }); person.body.add(b); }
      person.body.visible = false; this.scene.add(person.body); this.walkers.push({ person, block: null, phase: 0 });
    }
    for (let i = 0; i < 7; i++) { const person = new Person(i + 2); person.salute(); this.scene.add(person.body); this.guards.push({ person, at: 0, side: 1 }); }
  }

  /** The way into the pod bay, with a pod waiting in the light. */
  private buildEnd(): void {
    const { kit: k, end } = this, hull = finish(0x53595b, { rough: 0.74, metal: 0.15, worn: 0.3 }), glow = new T.MeshBasicMaterial({ map: this.podFor.pack, color: new T.Color(1.1, 1.18, 1.22), fog: false, transparent: true });
    this.beacons.push(glow); this.pod = glow;
    const hole = [[1.45, 0], [1.45, 2.2], [0.85, 3.05], [-0.85, 3.05], [-1.45, 2.2], [-1.45, 0]].map(([x, y]) => ({ x, y })), out = [[3, 0], [3, HIGH + 0.3], [-3, HIGH + 0.3], [-3, 0]].map(([x, y]) => ({ x, y }));
    const add = (g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g, m); end.add(o); return o; };
    add(plate([...hole, ...out.reverse()].reverse(), 0.35, -0.2, 0.05), hull);
    const rim = [[1.62, 0], [1.62, 2.27], [0.93, 3.23], [-0.93, 3.23], [-1.62, 2.27], [-1.62, 0]].map(([x, y]) => ({ x, y }));
    add(plate([...hole, ...rim.slice().reverse()].reverse(), 0.12, 0.03, 0.03), k.yellow);
    const sign = stencil('HELLPOD BAY', 2.3, 0.36, '#f6e9b8'); sign.position.set(0, 3.62, 0.01); (sign.material as T.MeshStandardMaterial).emissive = new T.Color(0xf6d365); (sign.material as T.MeshStandardMaterial).emissiveMap = (sign.material as T.MeshStandardMaterial).map; (sign.material as T.MeshStandardMaterial).emissiveIntensity = 0.9; end.add(sign);
    // The bay beyond it.
    const room = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 0.8 });
    room.colorNode = color(0x3c4347); room.emissiveNode = vec3(0.16, 0.24, 0.28).mul(smoothstep(0, 0.9, uv().y).mul(0.8).add(0.35));
    const shell = add(new T.CylinderGeometry(3.4, 3.4, 5, 24, 1, true, Math.PI / 2, Math.PI), room); shell.position.set(0, 2.5, -3.6);
    const body = (g: T.BufferGeometry, m: T.Material) => { const o = add(g, m); o.scale.setScalar(0.84); o.position.set(0, 1.36, -3.4); o.castShadow = false; return o; };
    body(new T.CylinderGeometry(0.92, 0.92, 2.7, 28, 1, true, Math.PI * 0.28, Math.PI * 1.44), k.mid); body(new T.CylinderGeometry(0.5, 0.95, 0.5, 28).translate(0, 1.6, 0), finish(0x2b78bd, { rough: 0.45, metal: 0.25, worn: 0.8 }));
    body(new T.PlaneGeometry(1.42, 2.6).translate(0, 0, 0.5), glow);
    for (const s of [-1, 1]) body(new T.CylinderGeometry(0.92, 0.92, 2.7, 10, 1, true, 0, 0.75).rotateY(s > 0 ? 1.1 : -1.85).translate(s * 0.95, 0, 0.55), k.steel);
    // What holds it, and the lamps beside it.
    const bars = new T.MeshBasicMaterial({ color: new T.Color(0.9, 2, 2.6), fog: false, transparent: true });
    this.beacons.push(bars);
    for (const s of [-1, 1]) {
      add(zBlock(s * 1.12 - 0.13, s * 1.12 + 0.13, 0, 3.4, -4, -3.7, 0.03), k.dark); add(zBlock(s * 0.92 - 0.16, s * 0.92 + 0.16, 0.7, 0.98, -3.75, -3.1, 0.03), k.yellow); add(zBlock(s * 0.92 - 0.16, s * 0.92 + 0.16, 1.8, 2.08, -3.75, -3.1, 0.03), k.yellow);
      add(zBlock(s * 1.32 - 0.03, s * 1.32 + 0.03, 0.3, 3, -3.9, -3.85, 0), bars);
    }
    this.scene.add(this.lantern); // not in the end itself, which is only there when it is near: a light that comes or goes has every shader in the hall made anew
    fuse(end);
    const spill = new T.Mesh(new T.PlaneGeometry(4.4, 7).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: picture(paintGlow()), color: 0x5fa8c8, transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false })); spill.position.set(0, 0.02, 1.2); end.add(spill);
    this.scene.add(end);
  }
}
