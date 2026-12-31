import { onGround } from '../game/squad';
import { Favorites, ON_SOLDIER } from './wardrobe';
import * as T from 'three/webgpu';
import { Fn, cameraPosition, color, float, mix, normalView, positionGeometry, positionLocal, positionViewDirection, positionWorld, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Doing, FrankRun } from '../game/frank';
import { OilRun } from '../game/oil';
import { SKY_LANE } from '../game/frank';
import { Rng } from '../game/rng';
import { reflections } from './contact';
import type { Person } from './crew';
import { paintDisplay, paintGlow } from './displays';
import { EMPTY, alt, clock, deck, empty, fires, gone, heavensAlong, nebula, paintWorld, sun } from './heavens';
import { LOOKS } from './planet';
import { Pilot, blend, type Pose } from './frank';
import { assemble, block, kit, patches, stencil, turned } from './gear';
import { DIVERS, soldier } from './skies';

// The camera on the dashboard of Pelican-1, which nobody ever told Frank about. In meters: his hips at zero, facing +z, the floor half a meter under them.

type V3 = [number, number, number];
const FOV = 41, FLOOR = -0.5, WALL = -0.72, REAR = -4.7;
const EYE = new T.Vector3(0, 0.7, 1.47), AIM = new T.Vector3(0, 0.545, 0);
/** Where the camera swings to when there is something to see outside, and how far around the window it looks. */
const ASIDE = new T.Vector3(-0.31, 0.665, 1.24), PAST = new T.Vector3(0.23, 0.57, 0);
/** How much wider the window shows the outside than it is, how far down that looks, and how the edge leans. */
const WIDER = 3, LOWER = -0.55, BANK = 0.16;
const LEVER: V3 = [0.3, 0.16, 0.3];
const YOKE: V3 = [0, 0.27, 0.42];

const v3 = (a: V3) => new T.Vector3(...a);
const zBlock = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, bevel = 0.01) => block((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, bevel);
const flat = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
const tube = (pts: V3[], r: number, n = 40, closed = false) => flat(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(v3), closed), n, r, 10, closed));
const plain = (hex: number, rough = 0.7, metal = 0, more: T.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, ...more });
const mesh = (g: T.BufferGeometry | T.BufferGeometry[], m: T.Material, to?: T.Object3D) => { const q = new T.Mesh(Array.isArray(g) ? mergeGeometries(g.map(flat))! : g, m); q.castShadow = q.receiveShadow = true; to?.add(q); return q; };
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; };
const picture = (c: HTMLCanvasElement) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const FONT = '"Barlow Semi Condensed", Console, "Arial Narrow", sans-serif';
const ease = (k: number) => { const q = Math.max(0, Math.min(1, k)); return q * q * (3 - 2 * q); };

/** The sign every workplace has. */
function paintSign(): T.Texture {
  const [c, g] = canvas(512, 384);
  g.fillStyle = '#ded9c6'; g.fillRect(0, 0, 512, 384); g.fillStyle = '#d6a21d'; g.fillRect(0, 0, 512, 92); g.strokeStyle = '#16181a'; g.lineWidth = 12; g.strokeRect(6, 6, 500, 372);
  g.fillStyle = '#16181a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 66px ${FONT}`; g.fillText('PELICAN-1', 256, 54, 470);
  g.font = `700 54px ${FONT}`; g.fillText('DAYS SINCE', 170, 172, 290); g.fillText('LAST DELAY', 170, 232, 290);
  g.fillStyle = '#16181a'; g.fillRect(342, 122, 132, 158); g.fillStyle = '#f5efda'; g.font = `800 150px ${FONT}`; g.fillText('0', 408, 208);
  g.fillStyle = '#7c786a'; g.font = `600 34px ${FONT}`; g.fillText('SAFETY IS ALMOST FIRST', 256, 330, 470);
  return picture(c);
}
/** Why it takes him three minutes, for anyone who reads the notices. */
function paintPay(): T.Texture {
  const [c, g] = canvas(420, 520);
  g.fillStyle = '#e9e1c8'; g.fillRect(0, 0, 420, 520); g.fillStyle = '#23366b'; g.fillRect(0, 0, 420, 96);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f5efda'; g.font = `800 64px ${FONT}`; g.fillText('PILOT PAY', 210, 52, 380);
  g.fillStyle = '#16181a'; g.font = `600 46px ${FONT}`; g.fillText('DELIVERY', 210, 146); g.fillText('EXTRACTION', 210, 316, 380);
  g.font = `800 66px ${FONT}`; g.fillText('BY THE DROP', 210, 212, 380); g.fillStyle = '#b5301e'; g.fillText('BY THE MINUTE', 210, 386, 380);
  g.strokeStyle = '#b5301e'; g.lineWidth = 9; g.beginPath(); g.ellipse(210, 384, 198, 50, -0.05, 0, 6.6); g.stroke();
  g.fillStyle = '#7c786a'; g.font = `600 30px ${FONT}`; g.fillText('MINISTRY OF PROSPERITY', 210, 478, 380);
  return picture(c);
}
/** Wrist, fingers and palm of a hand around something at `at`. */
const around = (at: V3, fingers: V3, palm: V3, deep = 0.036): { at: V3; f: V3; p: V3 } => {
  const f = v3(fingers).normalize(), p = v3(palm); p.addScaledVector(f, -p.dot(f)).normalize();
  const w = v3(at).addScaledVector(f, -0.078).addScaledVector(p, -deep);
  return { at: w.toArray() as V3, f: f.toArray() as V3, p: p.toArray() as V3 };
};
type Grip = ReturnType<typeof around>;
const STILL = { lean: 0, turn: 0, roll: 0, lift: 0, nod: 0, look: 0, tilt: 0, lids: 0.25, brows: 0, jaw: 0, smile: 0, eyes: [0, 0] as [number, number], shades: 0, mask: 0 };
const pose = (right: Grip, left: Grip, gripRight: number, gripLeft: number, more: Partial<Pose>): Pose => ({ ...STILL, ...more, right: right.at, rightFingers: right.f, rightPalm: right.p, left: left.at, leftFingers: left.f, leftPalm: left.p, gripRight, gripLeft });

/** One thing he does, and where its props are while he does it. */
interface Act { pose: Pose; props: { group: T.Group; at: V3; turn?: V3; by: 'right' | 'left' }[] }
interface Loose { group: T.Group; v: T.Vector3; spin: T.Vector3; held: boolean; by: 'right' | 'left' }

export class Cabin {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 0.08, 30);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 1, 0.08, 30);
  readonly frank = new Pilot();
  private yoke = new T.Group();
  private sun = new T.DirectionalLight(0xffe2b8, 4.6);
  private alarm = new T.PointLight(0xff2a12, 0, 4, 1.6);
  private fill = new T.PointLight(0xffe3c4, 0.62, 3, 1.4); // the glow of the panel, from under his chin
  private hold = new T.PointLight(0x9fc4e6, 5, 6, 1.6);
  private outside = new T.PointLight(0xffd7a0, 0, 7, 1.5);
  private beacon!: T.MeshStandardMaterial;
  private daylight = uniform(0);
  private ramp = new T.Group();
  private wobbler = new T.Group();
  private trophy!: T.Group;
  private dice: T.Group[] = [];
  private washing: T.Group[] = [];
  private divers: Person[] = [];
  private favorites!: Favorites;
  private legs = new T.Group();
  private props: Record<'mug' | 'saucer' | 'bowl' | 'flakes' | 'uke', T.Group>;
  private loose = new Map<T.Group, Loose>();
  private steam: T.Sprite[] = [];
  private zeds: T.Sprite[] = [];
  private notes: T.Sprite[] = [];
  private food: T.Mesh[] = [];
  private fish = new T.Group();
  private now: Pose;
  private run: FrankRun | null = null;
  private last = 0;
  private doing: Doing | null = null;
  /** The handle of the pump, how far it is down, and what the oil goes into. */
  private pump = new T.Group();
  private pulled = 0;
  private barrels: T.Mesh[] = [];
  private since = -9;
  private space = uniform(0); // whether it is out in space
  private drift = uniform(0);
  private gaze = 0; // how far the camera has gone over to the window
  private earth = new T.PointLight(0x9fcaff, 0, 3, 1.2); // what the planet throws in
  private sway = { x: 0, v: 0, y: 0, w: 0, dive: 0 };

  constructor() {
    const { scene, sun } = this;
    scene.background = new T.Color(0x07090b);
    scene.environment = reflections(); scene.environmentIntensity = 0.7;
    scene.add(new T.HemisphereLight(0xbfd6e6, 0x3a2c1c, 0.51), this.frank.body, this.yoke, this.alarm, this.fill, this.hold, this.outside, this.earth, sun, sun.target, this.legs);
    sun.position.set(0.95, 1.75, 2.1); sun.target.position.set(0, 0.45, 0); sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536); Object.assign(sun.shadow.camera, { left: -0.95, right: 0.95, top: 0.95, bottom: -0.95, near: 0.6, far: 5 });
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.006; sun.shadow.radius = 3;
    this.hold.position.set(-0.3, 1.25, -2.2); this.outside.position.set(-0.2, 0.7, -4.2); this.fill.position.set(-0.22, 0.42, 1.05); this.alarm.position.set(0.42, 1.12, 0.35);
    this.props = { mug: this.buildMug(), saucer: this.buildSaucer(), bowl: this.buildBowl(), flakes: this.buildFlakes(), uke: this.buildUke() };
    for (const g of Object.values(this.props)) { g.visible = false; scene.add(g); this.loose.set(g, { group: g, v: new T.Vector3(), spin: new T.Vector3(), held: false, by: 'right' }); }
    this.buildShell(); this.buildWindow(); this.buildDash(); this.buildHold(); this.buildLegs(); this.buildAir(); this.buildPump();
    this.now = this.flight(null, 0).pose;
  }

  // ---- What he keeps on board

  private buildMug(): T.Group {
    const g = new T.Group(), [c, q] = canvas(512, 192);
    q.fillStyle = '#e9e4d6'; q.fillRect(0, 0, 512, 192); q.fillStyle = '#27447f'; q.fillRect(0, 160, 512, 32); q.textAlign = 'center'; q.textBaseline = 'middle';
    for (const x of [128, 384]) { q.fillStyle = '#b5301e'; q.font = `800 62px ${FONT}`; q.fillText('No.1', x, 48); q.fillStyle = '#27447f'; q.font = `800 54px ${FONT}`; q.fillText('PILOT', x, 112); }
    const side = plain(0xffffff, 0.22); side.map = picture(c);
    mesh(new T.CylinderGeometry(0.039, 0.036, 0.088, 40, 1, true).rotateY(Math.PI * 0.5), side, g);
    const china = plain(0xe9e4d6, 0.22, 0, { side: T.DoubleSide });
    mesh([new T.CylinderGeometry(0.0355, 0.034, 0.08, 36, 1, true).scale(-1, 1, 1), new T.TorusGeometry(0.0373, 0.0022, 8, 40).rotateX(Math.PI / 2).translate(0, 0.044, 0), new T.TorusGeometry(0.024, 0.0055, 10, 24, Math.PI).rotateZ(-Math.PI / 2).translate(0.036, 0.002, 0)], china, g);
    mesh(new T.CircleGeometry(0.0358, 32).rotateX(-Math.PI / 2).translate(0, 0.03, 0), plain(0x6e3110, 0.08), g);
    mesh(tube([[0.02, 0.031, 0.028], [0.0245, 0.046, 0.033], [0.026, 0.03, 0.037], [0.025, 0.006, 0.038]], 0.0007, 16), plain(0xffffff), g);
    mesh(new T.BoxGeometry(0.014, 0.017, 0.001).rotateY(0.6).translate(0.0245, -0.002, 0.0385), plain(0xd6a21d), g);
    return g;
  }
  private buildSaucer(): T.Group {
    const g = new T.Group(), china = plain(0xe9e4d6, 0.22, 0, { side: T.DoubleSide });
    mesh(new T.LatheGeometry([[0, 0], [0.03, 0], [0.045, 0.006], [0.068, 0.013], [0.069, 0.0145], [0.044, 0.009], [0.03, 0.003], [0, 0.003]].map(([x, y]) => new T.Vector2(x, y)), 44), china, g);
    mesh(new T.TorusGeometry(0.0665, 0.0013, 6, 44).rotateX(Math.PI / 2).translate(0, 0.0145, 0), plain(0x27447f, 0.3), g);
    for (const [x, z, r] of [[0.034, 0.018, 0.4], [0.022, 0.04, 1.3]]) mesh(new T.CylinderGeometry(0.019, 0.019, 0.007, 18).scale(1, 1, 0.75).rotateY(r).rotateX(0.14).translate(x, 0.0135, z), plain(0xb87a3c, 0.9), g);
    return g;
  }
  private buildBowl(): T.Group {
    const g = new T.Group(), R = 0.088, glass = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), water = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const rimmed = float(1).sub(normalView.dot(positionViewDirection).abs()), shine = smoothstep(0.965, 0.985, normalView.dot(vec3(-0.45, 0.6, 0.66).normalize())); // the window, mirrored in it
    glass.colorNode = vec3(0.86, 0.95, 1); glass.opacityNode = rimmed.pow(3).mul(0.6).add(0.03).max(shine.mul(0.55));
    water.colorNode = vec3(0.05, 0.36, 0.55); water.opacityNode = rimmed.pow(2).mul(0.4).add(0.17);
    const shell = mesh(new T.SphereGeometry(R, 44, 30, 0, 6.2832, 0.62, 2.1), glass, g); shell.castShadow = false; shell.renderOrder = 3;
    const rim = mesh(new T.TorusGeometry(R * Math.sin(0.62), 0.0032, 10, 44).rotateX(Math.PI / 2).translate(0, R * Math.cos(0.62), 0), glass, g); rim.renderOrder = 3;
    const wet = mesh([new T.SphereGeometry(R * 0.965, 40, 20, 0, 6.2832, 1.12, 1.62), new T.CircleGeometry(R * 0.965 * Math.sin(1.12), 36).rotateX(-Math.PI / 2).translate(0, R * 0.965 * Math.cos(1.12), 0)], water, g); wet.castShadow = false; wet.renderOrder = 2;
    const r = new Rng(3), pebbles = [0, 1, 2].map(() => [] as T.BufferGeometry[]);
    for (let i = 0; i < 90; i++) { const a = r.next() * 6.28, d = Math.sqrt(r.next()) * 0.05; pebbles[i % 3].push(new T.IcosahedronGeometry(0.0055 + r.next() * 0.003, 0).translate(Math.cos(a) * d, -0.0665 + r.next() * 0.004 + d * d * 4, Math.sin(a) * d)); }
    [0x2f6fc4, 0xd9c48a, 0xc9ced0].forEach((h, i) => mesh(pebbles[i], plain(h, 0.6), g));
    mesh([new T.CylinderGeometry(0.0022, 0.0022, 0.045, 8).translate(0.034, -0.045, -0.02), new T.BoxGeometry(0.026, 0.016, 0.0012).translate(0.0475, -0.031, -0.02)], plain(0xd6a21d, 0.5), g); // his flag
    // Admiral Bubbles.
    const gold = plain(0xf04a04, 0.35, 0, { emissive: 0xff3c00, emissiveIntensity: 0.22 }), fin = plain(0xffb04d, 0.45, 0, { side: T.DoubleSide, transparent: true, opacity: 0.9, emissive: 0x7a2c00, emissiveIntensity: 0.4 });
    mesh([new T.SphereGeometry(0.017, 22, 16).scale(1.32, 1, 0.72), new T.SphereGeometry(0.009, 14, 10).scale(1.2, 0.9, 0.7).translate(0.017, -0.001, 0)], gold, this.fish);
    const leaf = (pts: number[][]) => new T.ShapeGeometry(new T.Shape(pts.map(([x, y]) => new T.Vector2(x, y))));
    const tail = new T.Group(); mesh([leaf([[0, 0.002], [-0.022, 0.019], [-0.026, 0.009], [-0.016, 0], [-0.026, -0.009], [-0.022, -0.019], [0, -0.002]])], fin, tail); tail.position.x = -0.02; this.fish.add(tail); this.fish.userData.tail = tail;
    mesh([leaf([[0.008, 0.015], [-0.004, 0.029], [-0.014, 0.024], [-0.012, 0.012]]), leaf([[0.002, -0.014], [-0.01, -0.023], [-0.01, -0.012]])], fin, this.fish);
    for (const s of [-1, 1]) { mesh(new T.SphereGeometry(0.0046, 12, 10).translate(0.0145, 0.005, s * 0.0098), plain(0xffffff, 0.2), this.fish); mesh(new T.SphereGeometry(0.0028, 10, 8).translate(0.0165, 0.005, s * 0.0132), plain(0x050505, 0.1), this.fish); }
    mesh([new T.CylinderGeometry(0.0085, 0.0075, 0.006, 16).translate(0.006, 0.0205, 0), new T.CylinderGeometry(0.0075, 0.0085, 0.003, 16).scale(1.5, 1, 1).translate(0.0095, 0.017, 0)], plain(0x1d2b52, 0.5), this.fish); // rank has to be seen
    mesh(new T.CylinderGeometry(0.0082, 0.0082, 0.0018, 16).translate(0.006, 0.0185, 0), plain(0xe0b03a, 0.3, 0.8), this.fish);
    this.fish.scale.setScalar(1.6); g.add(this.fish);
    return g;
  }
  private buildFlakes(): T.Group {
    const g = new T.Group(), [c, q] = canvas(256, 256);
    q.fillStyle = '#b5301e'; q.fillRect(0, 0, 256, 256); q.fillStyle = '#f1d37a'; q.fillRect(0, 70, 256, 116); q.fillStyle = '#17181a'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = `800 64px ${FONT}`; for (const x of [64, 192]) { q.fillText('FISH', x, 104, 116); q.fillText('FUEL', x, 158, 116); }
    const label = plain(0xffffff, 0.5); label.map = picture(c);
    mesh(new T.CylinderGeometry(0.024, 0.024, 0.085, 28), label, g); mesh(new T.CylinderGeometry(0.0247, 0.0247, 0.014, 28).translate(0, 0.049, 0), plain(0xe9e4d6, 0.4), g);
    return g;
  }
  private buildUke(): T.Group {
    // Lying along x: the head toward +x, strings toward +z.
    const g = new T.Group(), wood = new T.MeshStandardNodeMaterial(), p = positionGeometry;
    wood.colorNode = mix(color(0xb86a26), color(0x7c3f12), patches(vec2(p.x.mul(1.4), p.y.mul(21))).mul(0.6).add(smoothstep(0.06, 0.1, p.y.abs()).mul(0.5))); wood.roughnessNode = float(0.28); wood.metalnessNode = float(0);
    const s = new T.Shape(), half: [number, number][] = [[0.085, 0], [0.083, 0.03], [0.06, 0.056], [0.025, 0.054], [0, 0.046], [-0.03, 0.052], [-0.065, 0.077], [-0.105, 0.072], [-0.13, 0.04], [-0.137, 0]];
    s.setFromPoints(new T.CatmullRomCurve3([...half, ...half.slice(1, -1).reverse().map(([x, y]) => [x, -y])].map(([x, y]) => new T.Vector3(x, y, 0)), true).getPoints(80).map((q) => new T.Vector2(q.x, q.y)));
    mesh(new T.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3 }).translate(0, 0, -0.045), wood, g);
    const dark = plain(0x2a1a10, 0.5), pale = plain(0xe8dcc0, 0.4);
    mesh([new T.CylinderGeometry(0.023, 0.023, 0.002, 28).rotateX(Math.PI / 2).translate(-0.005, 0, 0.0045), new T.BoxGeometry(0.21, 0.031, 0.013).translate(0.178, 0, 0.004), new T.BoxGeometry(0.014, 0.06, 0.008).translate(-0.078, 0, 0.007), new T.BoxGeometry(0.068, 0.044, 0.012).translate(0.312, 0, -0.001)], dark, g);
    mesh(new T.TorusGeometry(0.0255, 0.0018, 6, 32).translate(-0.005, 0, 0.0052), pale, g);
    mesh([...Array.from({ length: 9 }, (_, i) => new T.BoxGeometry(0.0014, 0.031, 0.002).translate(0.09 + i * 0.021, 0, 0.0112)), ...[-0.0105, -0.0035, 0.0035, 0.0105].map((y) => new T.CylinderGeometry(0.0007, 0.0007, 0.36, 5).rotateZ(Math.PI / 2).translate(0.102, y, 0.0135)), ...[-1, 1].flatMap((a) => [0.295, 0.325].map((x) => new T.SphereGeometry(0.0065, 10, 8).translate(x, a * 0.03, 0)))], pale, g);
    const star = new T.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.006 : 0.014; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    mesh(new T.ShapeGeometry(star).translate(-0.095, 0.042, 0.0048), plain(0xf2d24a, 0.4), g);
    return g;
  }

  // ---- The place

  private buildShell(): void {
    const k = kit(), { scene } = this, door = { l: -0.62, r: 0.16, t: 1.2 };
    // The wall behind him, with a doorway to the hold.
    scene.add(assemble(k, {
      mid: [zBlock(door.r, 1.3, FLOOR, 1.7, WALL - 0.06, WALL, 0.012), zBlock(-1.4, door.l, FLOOR, 1.7, WALL - 0.06, WALL, 0.012), zBlock(door.l, door.r, door.t, 1.7, WALL - 0.06, WALL, 0.012)],
      dark: [zBlock(door.l - 0.05, door.l + 0.02, FLOOR, door.t + 0.05, WALL - 0.08, WALL + 0.035, 0.012), zBlock(door.r - 0.02, door.r + 0.05, FLOOR, door.t + 0.05, WALL - 0.08, WALL + 0.035, 0.012), zBlock(door.l - 0.05, door.r + 0.05, door.t - 0.02, door.t + 0.05, WALL - 0.08, WALL + 0.035, 0.012),
        zBlock(0.25, 0.62, 0.36, 0.62, WALL, WALL + 0.03), zBlock(0.25, 0.62, 0.04, 0.32, WALL, WALL + 0.03)],
      steel: [...[0.1, 0.35, 0.6, 0.85, 1.1].flatMap((y) => [door.l - 0.015, door.r + 0.015].map((x) => turned([[0, 0], [0, 0.009], [0.006, 0.008], [0.008, 0]], 0, 0, 10).rotateY(-Math.PI / 2).translate(x, y, WALL + 0.035)))],
      rubber: [tube([[0.2, 1.7, WALL + 0.04], [0.225, 1.2, WALL + 0.04], [0.215, 0.7, WALL + 0.05], [0.24, 0.2, WALL + 0.04]], 0.014), tube([[0.245, 1.7, WALL + 0.035], [0.255, 1.1, WALL + 0.04], [0.235, 0.66, WALL + 0.05], [0.26, 0.45, WALL + 0.03]], 0.009)],
      yellow: [zBlock(door.l + 0.02, door.r - 0.02, door.t - 0.03, door.t - 0.012, WALL - 0.03, WALL + 0.04, 0.003)],
    }));
    const sign = mesh(new T.PlaneGeometry(0.31, 0.232), new T.MeshStandardMaterial({ map: paintSign(), roughness: 0.6 }), scene); sign.position.set(0.42, 0.86, WALL + 0.008); sign.rotation.z = -0.035;
    const pay = mesh(new T.PlaneGeometry(0.25, 0.31), new T.MeshStandardMaterial({ map: paintPay(), roughness: 0.8 }), scene); pay.position.set(-0.83, 0.8, WALL + 0.008); pay.rotation.z = 0.03;
    // A breaker panel and a small screen under the sign.
    const lit = new T.MeshBasicMaterial({ map: picture(paintDisplay(11, 'bars')) }); lit.color.setScalar(0.75); mesh(new T.PlaneGeometry(0.19, 0.125), lit, scene).position.set(0.375, 0.49, WALL + 0.032);
    const on = new T.MeshBasicMaterial({ color: 0xffb52e }), off = plain(0x3a3f42), sw: T.BufferGeometry[][] = [[], []], nubs: T.BufferGeometry[] = [], r = new Rng(4);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) { const x = 0.285 + j * 0.049, y = 0.27 - i * 0.062; nubs.push(new T.BoxGeometry(0.013, 0.026, 0.02).rotateX(r.next() > 0.5 ? 0.4 : -0.4).translate(x, y, WALL + 0.04)); sw[r.next() < 0.6 ? 0 : 1].push(new T.BoxGeometry(0.016, 0.005, 0.004).translate(x, y + 0.024, WALL + 0.031)); }
    for (let i = 0; i < 4; i++) sw[i % 3 ? 0 : 1].push(new T.BoxGeometry(0.03, 0.016, 0.004).translate(0.55, 0.57 - i * 0.05, WALL + 0.031));
    mesh(nubs, plain(0xc9cdcb, 0.4, 0.6), scene); mesh(sw[0], on, scene); mesh(sw[1], off, scene);
    // His seat.
    const pad = new T.MeshStandardNodeMaterial(), p = positionLocal; pad.colorNode = color(0x333a35).mul(patches(vec2(p.x, p.y).mul(2.3)).mul(0.35).add(0.8)).mul(smoothstep(0, 0.05, p.y.mul(7.7).fract().sub(0.5).abs()).mul(0.5).add(0.5)); pad.roughnessNode = float(0.72); pad.metalnessNode = float(0);
    const cushion = (w: number, h: number, d: number, y: number, z: number) => { const s = new T.Shape(), c = 0.05, a = w / 2, b = h / 2; s.moveTo(-a + c, -b); s.lineTo(a - c, -b); s.quadraticCurveTo(a, -b, a, -b + c); s.lineTo(a, b - c); s.quadraticCurveTo(a, b, a - c, b); s.lineTo(-a + c, b); s.quadraticCurveTo(-a, b, -a, b - c); s.lineTo(-a, -b + c); s.quadraticCurveTo(-a, -b, -a + c, -b); return new T.ExtrudeGeometry(s, { depth: d - 0.05, bevelThickness: 0.025, bevelSize: 0.022, bevelSegments: 5 }).rotateX(-0.05).translate(0, y, z); };
    mesh([cushion(0.44, 0.62, 0.11, 0.26, -0.28), cushion(0.27, 0.17, 0.09, 0.71, -0.31)], pad, scene);
    scene.add(assemble(k, { dark: [zBlock(-0.27, 0.27, -0.1, 0.55, -0.34, -0.27, 0.03)], steel: [-0.07, 0.07].map((x) => turned([[-0.1, 0], [-0.1, 0.009], [0.1, 0.009], [0.1, 0]], 0, 0, 12).rotateZ(Math.PI / 2).translate(x, 0.6, -0.29)) }));
    // Over his head.
    scene.add(assemble(k, { dark: [zBlock(-0.55, 0.55, 1.07, 1.2, -0.25, 0.36, 0.02)], mid: [zBlock(-0.3, 0.3, 1.055, 1.08, -0.2, 0.33, 0.008)], yellow: [zBlock(-0.55, 0.55, 1.066, 1.078, 0.345, 0.366, 0.002)] }));
    const lamp = this.beacon = new T.MeshStandardMaterial({ color: 0x5a0d06, roughness: 0.25, emissive: 0xff2a10, emissiveIntensity: 0 }); mesh(new T.SphereGeometry(0.032, 24, 12, 0, 6.2832, 0, 1.5708).rotateX(Math.PI).translate(0.24, 1.056, 0.27), lamp, scene);
  }

  /** The side of the cockpit, with the window he is supposed to look out of for the mission. */
  private buildWindow(): void {
    const k = kit(), side = new T.Group(), L = 1.5, [x0, x1, y0, y1] = [0.13, 1.02, 0.34, 0.97];
    side.position.set(0.67, 0, WALL); side.rotation.y = -Math.atan2(1.47, 0.23); this.scene.add(side); // its x runs forward along the wall, its z into the room
    const round = <S extends T.Path>(s: S, grow: number, c: number): S => { const [l, r, b, t] = [x0 - grow, x1 + grow, y0 - grow, y1 + grow]; s.moveTo(l + c, b); s.lineTo(r - c, b); s.quadraticCurveTo(r, b, r, b + c); s.lineTo(r, t - c); s.quadraticCurveTo(r, t, r - c, t); s.lineTo(l + c, t); s.quadraticCurveTo(l, t, l, t - c); s.lineTo(l, b + c); s.quadraticCurveTo(l, b, l + c, b); return s; };
    const ring = (grow: number, hole: number, deep: number, z: number, c: number) => { const s = round(new T.Shape(), grow, c + grow * 0.6); s.holes.push(round(new T.Path(), hole, c)); return flat(new T.ExtrudeGeometry(s, { depth: deep, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3, curveSegments: 14 }).translate(0, 0, z)); };
    const bolts = [0.02, 0.27, 0.5, 0.73, 0.98].flatMap((u) => [y0 - 0.034, y1 + 0.034].map((y) => [x0 + u * (x1 - x0), y])).concat([0.3, 0.7].flatMap((u) => [x0 - 0.034, x1 + 0.034].map((x) => [x, y0 + u * (y1 - y0)])));
    side.add(assemble(k, {
      mid: [zBlock(0, x0 - 0.03, FLOOR, 1.7, -0.06, 0), zBlock(x1 + 0.03, L, FLOOR, 1.7, -0.06, 0), zBlock(0, L, FLOOR, y0 - 0.03, -0.06, 0), zBlock(0, L, y1 + 0.03, 1.7, -0.06, 0)],
      dark: [ring(0.065, 0, 0.03, -0.004, 0.11)], rubber: [ring(0.012, -0.018, 0.05, -0.05, 0.1)],
      steel: bolts.map(([x, y]) => turned([[0, 0], [0, 0.011], [0.006, 0.0095], [0.008, 0]], 0, 0, 10).rotateY(-Math.PI / 2).translate(x, y, 0.031)),
      yellow: [zBlock(0.02, L - 0.02, y0 - 0.1, y0 - 0.086, 0, 0.004, 0.001)],
    }));
    const glass = new T.MeshBasicNodeMaterial();
    glass.fragmentNode = Fn(() => {
      // From where the camera ends up, the planet's edge runs through the middle of the glass. Seen wider than it is, so that the edge is round.
      const ray = positionWorld.sub(cameraPosition).normalize(), ahead = vec3(0.53, 0, -0.848), a = ray.dot(vec3(0.848, 0, 0.53)).mul(WIDER), u = ray.y.mul(WIDER).add(LOWER), f = ray.dot(ahead);
      const s = Math.sin(BANK), c = Math.cos(BANK), out = heavensAlong(vec3(a.mul(c).sub(u.mul(s)), a.mul(s).add(u.mul(c)), f.negate()));
      // A little of the cockpit in the glass.
      const q = uv(), streak = smoothstep(0.09, 0, q.x.add(q.y.mul(0.35)).sub(0.42).abs()).add(smoothstep(0.03, 0, q.x.add(q.y.mul(0.35)).sub(0.56).abs()).mul(0.7));
      // On the way down there it is a day like any other: haze, and the tops of the clouds.
      const n = patches(vec2(a.mul(1.3).add(this.drift), u.mul(4.2))), day = mix(mix(vec3(0.3, 0.32, 0.38), vec3(0.85, 0.7, 0.56), n), mix(vec3(0.62, 0.55, 0.48), vec3(0.09, 0.2, 0.42), smoothstep(-0.05, 0.16, ray.y)), smoothstep(-0.075, -0.045, ray.y.sub(n.mul(0.03))));
      return vec4(mix(day, out, this.space).mul(0.96).add(vec3(0.018, 0.021, 0.026).mul(streak.add(0.25))), 1);
    })();
    side.traverse((o) => { o.castShadow = false; }); // or it would stand in the sun, which comes in from the front on this side
    const pane = new T.Mesh(new T.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, -0.03), glass); side.add(pane);
    this.earth.position.set(0.6, 0.8, -0.05);
  }

  private buildDash(): void {
    const k = kit(), { scene, yoke } = this;
    const top = new T.MeshStandardNodeMaterial(), p = positionGeometry; top.colorNode = color(0x24282a).mul(patches(vec2(p.x, p.z).mul(6)).mul(0.25).add(0.85)); top.roughnessNode = float(0.86); top.metalnessNode = float(0);
    // A padded hood along the bottom of the picture.
    const hood = new T.ExtrudeGeometry((() => { const s = new T.Shape(); s.moveTo(-0.95, 0.31); s.quadraticCurveTo(-0.67, 0.315, -0.63, 0.24); s.quadraticCurveTo(-0.6, 0.16, -0.55, -0.2); s.lineTo(-1.3, -0.2); s.lineTo(-1.3, 0.2); return s; })(), { depth: 1.4, bevelEnabled: false, curveSegments: 14 }).rotateY(Math.PI / 2).translate(-0.7, 0, 0);
    mesh(hood, top, scene);
    // The stick: a post and a wheel with two grips.
    const wheel = new T.Group(); yoke.add(wheel); yoke.userData.wheel = wheel;
    wheel.add(assemble(k, {
      dark: [block(0, 0, 0, 0.17, 0.05, 0.034, 0.012), tube([[-0.075, 0, 0], [-0.115, -0.012, 0], [-0.13, 0.02, 0]], 0.014, 20), tube([[0.075, 0, 0], [0.115, -0.012, 0], [0.13, 0.02, 0]], 0.014, 20)],
      rubber: [-1, 1].map((s) => turned([[-0.05, 0], [-0.05, 0.015], [-0.035, 0.0185], [0.05, 0.0175], [0.062, 0.02], [0.07, 0.014], [0.07, 0]], 0, 0, 18).rotateZ(Math.PI / 2 + s * 0.1).translate(s * 0.133, 0.03, 0)),
      steel: [turned([[-0.004, 0], [-0.004, 0.017], [0.004, 0.015], [0.004, 0]], 0, 0, 20).rotateY(-Math.PI / 2).translate(0, 0, 0.02)], yellow: [block(-0.052, 0, 0.018, 0.012, 0.03, 0.004, 0.001), block(0.052, 0, 0.018, 0.012, 0.03, 0.004, 0.001)],
    }));
    yoke.add(assemble(k, { dark: [tube([[0, -0.02, 0], [0, -0.09, 0.04], [0, -0.26, 0.07]], 0.021, 20)] }));
    yoke.position.set(...YOKE);
    // A helldiver with a nodding head, saluting. It never stops believing in him.
    const base = new T.Group(), fig = this.wobbler, armor = plain(0x232628, 0.4, 0.2), gold = plain(0xe0b01c, 0.35, 0.3), cape = plain(0x1f3f8a, 0.7, 0, { side: T.DoubleSide });
    mesh(new T.CylinderGeometry(0.029, 0.032, 0.012, 28), gold, base);
    mesh([new T.CapsuleGeometry(0.0085, 0.022, 4, 10).translate(-0.01, 0.022, 0), new T.CapsuleGeometry(0.0085, 0.022, 4, 10).translate(0.01, 0.022, 0), new T.CapsuleGeometry(0.0155, 0.018, 5, 14).translate(0, 0.053, 0), new T.CapsuleGeometry(0.006, 0.026, 4, 8).rotateZ(0.25).translate(0.021, 0.05, 0), new T.CapsuleGeometry(0.006, 0.018, 4, 8).rotateZ(-1).translate(-0.024, 0.066, 0.002)], armor, base);
    mesh(new T.CylinderGeometry(0.017, 0.028, 0.05, 20, 1, true, 1.9, 2.5).translate(0, 0.044, 0), cape, base);
    mesh([new T.SphereGeometry(0.0265, 24, 18).scale(1, 0.98, 1.05), new T.CylinderGeometry(0.0265, 0.0245, 0.015, 24).translate(0, -0.013, 0)], armor, fig);
    mesh([new T.BoxGeometry(0.031, 0.0075, 0.008).translate(0, 0.001, 0.0245), new T.BoxGeometry(0.006, 0.02, 0.05).translate(0, 0.0205, 0)], gold, fig);
    mesh(new T.CapsuleGeometry(0.0055, 0.022, 4, 8).rotateZ(0.85).translate(-0.031, -0.006, 0.012), armor, fig);
    fig.position.y = 0.099; base.add(fig); base.position.set(0.2, 0.305, 0.7); base.scale.setScalar(0.8); base.rotation.y = -0.25; scene.add(base); this.trophy = base;
    // Fuzzy dice.
    const [c, g] = canvas(128, 128); g.fillStyle = '#c62f4a'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#f8ecec'; for (const [x, y] of [[32, 32], [96, 32], [64, 64], [32, 96], [96, 96]]) { g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); }
    const fuzz = plain(0xffffff, 1); fuzz.map = picture(c);
    for (const [i, x, l] of [[0, -0.262, 0.2], [1, -0.222, 0.25]] as const) { const d = new T.Group(); mesh(tube([[0, 0, 0], [0, -l / 2, 0], [0, -l, 0]], 0.0013, 4), plain(0xe8dcc0), d); const cube = mesh(new T.BoxGeometry(0.043, 0.043, 0.043, 5, 5, 5), fuzz, d), q = cube.geometry.attributes.position; for (let n = 0; n < q.count; n++) { const v = new T.Vector3().fromBufferAttribute(q, n), f = v.clone().normalize().multiplyScalar(0.0285); v.lerp(f, 0.3); q.setXYZ(n, v.x, v.y, v.z); } cube.geometry.computeVertexNormals(); cube.position.y = -l - 0.018; cube.rotation.set(0.3 + i, 0.6 + i, 0.2); d.position.set(x, 1.06, 0.335); this.dice.push(d); scene.add(d); }
  }

  private buildHold(): void {
    const k = kit(), { scene } = this, W = 1.15, ribs = [-1.2, -1.95, -2.7, -3.45, -4.2];
    const frame = (z: number) => [zBlock(-W, -W + 0.1, FLOOR, 1.5, z - 0.05, z + 0.05), zBlock(W - 0.1, W, FLOOR, 1.5, z - 0.05, z + 0.05), zBlock(-W, W, 1.42, 1.54, z - 0.05, z + 0.05)];
    scene.add(assemble(k, {
      mid: [zBlock(-W - 0.05, -W, FLOOR, 1.6, REAR, WALL), zBlock(W, W + 0.05, FLOOR, 1.6, REAR, WALL), zBlock(-W, W, 1.54, 1.6, REAR, WALL)],
      dark: [...ribs.flatMap(frame), zBlock(-W, W, FLOOR - 0.05, FLOOR, REAR, WALL)],
      steel: [-1, 1].flatMap((s) => [zBlock(s * 0.8 - 0.012, s * 0.8 + 0.012, -0.08, -0.06, REAR + 0.3, WALL - 0.3, 0.004), zBlock(s * 1.03 - 0.012, s * 1.03 + 0.012, 0.42, 0.44, REAR + 0.3, WALL - 0.3, 0.004)]),
      yellow: [zBlock(-0.5, -0.46, FLOOR, FLOOR + 0.004, REAR, WALL, 0.001), zBlock(0.46, 0.5, FLOOR, FLOOR + 0.004, REAR, WALL, 0.001)],
    }));
    // Folding seats of red webbing, all of them empty.
    const web = plain(0xa52a1c, 0.9), seats: T.BufferGeometry[] = [];
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const z = -1.4 - i * 0.62; for (const q of [-0.14, 0, 0.14]) seats.push(new T.BoxGeometry(0.02, 0.52, 0.09).translate(s * 1.0, 0.2, z + q), new T.BoxGeometry(0.26, 0.015, 0.09).translate(s * 0.88, -0.065, z + q)); }
    mesh(seats, web, scene).castShadow = false;
    // Lamps along the ceiling.
    mesh(ribs.slice(0, 4).map((z) => new T.BoxGeometry(0.5, 0.02, 0.07).translate(-0.1, 1.41, z - 0.37)), new T.MeshBasicMaterial({ color: new T.Color(1.5, 1.75, 1.95) }), scene).castShadow = false;
    // His washing.
    mesh(tube([[-1.05, 1.16, -1.75], [-0.3, 1.08, -1.72], [0.5, 1.13, -1.7], [1.05, 1.2, -1.7]], 0.005, 20), plain(0xd9d2bd), scene);
    const sock = new T.Shape(); sock.moveTo(-0.045, 0); sock.lineTo(0.045, 0); sock.lineTo(0.045, -0.15); sock.quadraticCurveTo(0.05, -0.17, 0.11, -0.19); sock.quadraticCurveTo(0.14, -0.25, 0.08, -0.25); sock.lineTo(-0.01, -0.24); sock.quadraticCurveTo(-0.05, -0.23, -0.045, -0.16);
    const pants = new T.Shape(); pants.moveTo(-0.13, 0); pants.lineTo(0.13, 0); pants.lineTo(0.17, -0.18); pants.lineTo(0.05, -0.21); pants.lineTo(0, -0.12); pants.lineTo(-0.05, -0.21); pants.lineTo(-0.17, -0.18);
    for (const [x, shape, ink, ring] of [[-0.64, sock, 0xd9a21d, 0x23366b], [-0.42, sock, 0x3f7fe0, 0xf0e4bf], [-0.12, pants, 0xe9e4d6, 0xc0392b]] as const) {
      const g = new T.Group(), m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide }), at = positionGeometry;
      const a = uniform(new T.Color(ink)), b = uniform(new T.Color(ring)); m.colorNode = shape === sock ? mix(a, b, at.y.mul(22).fract().sub(0.5).abs().mul(4).sub(0.5).clamp(0, 1)) : mix(a, b, smoothstep(0.013, 0.011, vec2(at.x.mul(20).fract().sub(0.5), at.y.mul(20).fract().sub(0.5)).length().mul(0.05))); m.roughnessNode = float(0.95); m.metalnessNode = float(0);
      mesh(new T.ShapeGeometry(shape, 8), m, g).castShadow = false; g.position.set(x, 1.1, -1.71); this.washing.push(g); scene.add(g);
    }
    // The ramp at the far end, and daylight behind it.
    const sky = new T.MeshBasicNodeMaterial(); sky.colorNode = mix(vec3(1.5, 1.12, 0.68), vec3(1.5, 1.62, 1.75), smoothstep(0.32, 0.6, uv().y)).mul(this.daylight); 
    const back = mesh(new T.PlaneGeometry(4.5, 3), sky, scene); back.position.set(0, 0.5, REAR - 1.2); back.castShadow = false;
    this.ramp.add(assemble(k, { dark: [zBlock(-W, W, 0, 2.06, -0.08, 0, 0.02)], mid: [0.25, 0.75, 1.25, 1.75].map((y) => zBlock(-W + 0.1, W - 0.1, y - 0.05, y + 0.05, 0, 0.05, 0.015)), yellow: [zBlock(-W + 0.1, W - 0.1, 1.92, 1.98, 0, 0.01, 0.002)] }));
    const n = stencil('MIND THE GAP', 1.1, 0.17, '#d8b23a'); n.position.set(0, 1.5, 0.012); this.ramp.add(n);
    this.ramp.position.set(0, FLOOR, REAR); scene.add(this.ramp);
    for (const c of DIVERS) { const d = soldier(c); d.body.rotation.y = Math.PI; d.body.visible = false; this.divers.push(d); scene.add(d.body); }
    this.favorites = new Favorites(this.divers, ...ON_SOLDIER);
  }

  /** On the oil run: a handle beside him with a red grip, and a barrel for every seat in the hold. */
  private buildPump(): void {
    const k = kit(), { pump, scene } = this, box = new T.Group();
    pump.add(assemble(k, { steel: [tube([[0, 0, 0], [0, 0.09, 0.012], [0, 0.2, 0]], 0.0115, 16)], rubber: [turned([[-0.052, 0], [-0.052, 0.019], [-0.02, 0.021], [0.03, 0.02], [0.052, 0.018], [0.052, 0]], 0, 0, 18).rotateY(Math.PI / 2).translate(0, 0.2, 0)] }));
    mesh([new T.CylinderGeometry(0.0225, 0.0225, 0.022, 20).rotateZ(Math.PI / 2).translate(-0.05, 0.2, 0), new T.CylinderGeometry(0.0225, 0.0225, 0.022, 20).rotateZ(Math.PI / 2).translate(0.05, 0.2, 0)], plain(0xc22a1a, 0.4), pump);
    box.add(assemble(k, { dark: [block(0, -0.09, 0, 0.13, 0.2, 0.12, 0.015)], steel: [turned([[-0.075, 0], [-0.075, 0.03], [0.075, 0.03], [0.075, 0]], 0, 0, 20).rotateY(Math.PI / 2)], yellow: [block(0, -0.03, 0.061, 0.1, 0.012, 0.003, 0.001)] }));
    box.position.set(...LEVER); pump.position.set(...LEVER); this.pumpBox = box; pump.visible = box.visible = false; scene.add(pump, box);
    const [c, g] = canvas(512, 256); g.fillStyle = '#23292c'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#d8a51e'; g.fillRect(0, 60, 512, 130); g.fillStyle = '#17130a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 92px ${FONT}`; for (const x of [128, 384]) g.fillText('E-710', x, 128, 230);
    const label = plain(0xffffff, 0.45, 0.2); label.map = picture(c);
    const drum = new T.CylinderGeometry(0.165, 0.165, 0.5, 28), belt = new T.TorusGeometry(0.169, 0.009, 6, 28).rotateX(Math.PI / 2), black = plain(0x15181a, 0.6);
    for (let i = 0; i < 10; i++) { const s = i % 2 ? 1 : -1, z = -1.4 - Math.floor(i / 2) * 0.62, b = mesh(drum, label, scene), hoop = mesh([belt.clone().translate(0, 0.1, 0), belt.clone().translate(0, -0.1, 0)], black, b); b.position.set(s * 0.84, 0.2, z); b.rotation.y = -s * 1.1 + i; b.visible = b.castShadow = hoop.castShadow = false; this.barrels.push(b); } // the seat belts are on
  }
  private pumpBox!: T.Group;
  private idle = 0;
  /** Where the grip is by now. */
  private gripAt(): V3 { const a = this.pump.rotation.x; return [LEVER[0], LEVER[1] + 0.2 * Math.cos(a), LEVER[2] + 0.2 * Math.sin(a)]; }
  private work(run: FrankRun, dt: number): void {
    const oil = run instanceof OilRun ? run : null, on = !!oil && oil.pumping && !oil.loose; this.pump.visible = this.pumpBox.visible = !!oil; this.trophy.position.x = oil ? -0.2 : 0.2; // not in front of the handle
    if (!oil) { for (const b of this.barrels) b.visible = false; return; }
    this.idle = on || run.phase !== 'fly' ? 0 : this.idle + dt; this.pulled += ((on ? 1 : 0) - this.pulled) * (1 - Math.exp(-dt * 13)); this.pump.rotation.x = 0.15 + this.pulled * 0.85 + (on ? Math.sin(run.time * 15) * 0.03 : 0);
    this.barrels.forEach((b, i) => { const full = oil.got * this.barrels.length - i - 0.5; b.visible = full > 0; b.scale.setScalar(Math.min(1, 0.7 + full * 2)); }); // one more for every tenth of it
  }

  /** Feet on the dashboard, for when he is off his feet. */
  private buildLegs(): void {
    const suit = plain(0x59604f, 0.9), knit = (a: number, b: number) => { const m = new T.MeshStandardNodeMaterial(), at = positionGeometry; m.colorNode = mix(uniform(new T.Color(a)), uniform(new T.Color(b)), smoothstep(0.44, 0.5, at.y.mul(26).fract().sub(0.5).abs().mul(2).sub(0.03))).mul(patches(at.xy.mul(30)).mul(0.25).add(0.8)); m.roughnessNode = float(1); m.metalnessNode = float(0); return m; };
    [[-0.075, -0.16, knit(0xc0392b, 0xf0e4bf)], [0.055, 0.2, knit(0x2f6fc4, 0xf0c851)]].forEach(([x, turn, m], i) => {
      const g = new T.Group();
      // The sole faces you, the toes point up.
      const foot = new T.CapsuleGeometry(0.037, 0.115, 10, 22), q = foot.attributes.position;
      for (let n = 0; n < q.count; n++) { const y = q.getY(n), k = (y + 0.095) / 0.19; q.setXYZ(n, q.getX(n) * (0.82 + 0.34 * k) + 0.008 * Math.sin(k * 3) * (i ? -1 : 1), y, q.getZ(n) * (0.95 - 0.38 * k)); }
      foot.computeVertexNormals(); mesh(foot, m as T.Material, g);
      mesh(new T.CapsuleGeometry(0.034, 0.1, 8, 16).rotateX(Math.PI / 2).translate(0, -0.062, -0.07), m as T.Material, g);
      mesh(new T.CylinderGeometry(0.052, 0.075, 0.5, 20).rotateX(Math.PI / 2).translate(0, -0.066, -0.37), suit, g);
      if (!i) mesh(new T.SphereGeometry(0.0125, 14, 10).scale(1, 1, 0.7).translate(-0.017, 0.083, 0.012), plain(0xd99a78, 0.55), g); // a hole in one
      g.position.set(x as number, 0, 0); g.rotation.z = turn as number; this.legs.add(g);
    });
  }

  /** Steam, snores and notes. */
  private buildAir(): void {
    const glow = picture(paintGlow());
    const add = (map: T.Texture, list: T.Sprite[], n: number, tint = 0xffffff) => { for (let i = 0; i < n; i++) { const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false, color: tint })); s.visible = false; list.push(s); this.scene.add(s); } };
    add(glow, this.steam, 7, 0xaab4ba);
    const glyph = (t: string, ink: string) => { const [c, g] = canvas(128, 128); g.font = `800 104px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 12; g.lineJoin = 'round'; g.strokeStyle = '#14181c'; g.strokeText(t, 64, 68); g.fillStyle = ink; g.fillText(t, 64, 68); return picture(c); };
    add(glyph('Z', '#dfeaf5'), this.zeds, 4);
    const note = (two: boolean) => { const [c, g] = canvas(128, 128); for (const [w, ink] of [[12, '#14181c'], [0, '#ffd24a']] as const) { g.fillStyle = g.strokeStyle = ink; for (const x of two ? [36, 88] : [56]) { g.beginPath(); g.ellipse(x, 96, 16 + w / 2, 12 + w / 2, -0.4, 0, 7); g.fill(); g.lineWidth = 7 + w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + 13, 92); g.lineTo(x + 13, 30); g.stroke(); } g.lineWidth = 13 + w; g.beginPath(); if (two) { g.moveTo(49, 32); g.lineTo(101, 28); } else { g.moveTo(69, 32); g.quadraticCurveTo(92, 40, 90, 62); } g.stroke(); } return picture(c); };
    add(note(false), this.notes, 2); add(note(true), this.notes, 2);
    const bit = plain(0xc8702a, 0.8); for (let i = 0; i < 9; i++) this.food.push(mesh(new T.BoxGeometry(0.005, 0.0012, 0.004), i % 2 ? bit : plain(0x8a9c3a, 0.8), this.scene));
  }

  // ---- What he is up to

  /** On the stick, as if he had never let go of it. */
  private flight(run: FrankRun | null, t: number): Act {
    const roll = this.yoke.userData.roll as number ?? 0, at = (s: number): V3 => { const a = s * 0.133, b = 0.03; return [YOKE[0] + a * Math.cos(roll) - b * Math.sin(roll), this.yoke.position.y + a * Math.sin(roll) + b * Math.cos(roll), this.yoke.position.z]; };
    const hands = [-1, 1].map((s) => around(at(s), [-s * 0.12 + Math.sin(roll) * 0.4, 0.28, 0.9], [-s, Math.sin(roll) * -s, -0.12], 0.034)), rush = run?.phase === 'rush', land = run?.phase === 'land';
    const look = -(this.yoke.userData.roll as number ?? 0);
    const p = pose(hands[0], hands[1], 1, 1, { lean: 0.05, nod: -0.05, look: look * 0.45, turn: look * 0.14, tilt: look * -0.12, shades: 1, brows: -0.45, smile: 0.05, lids: 0.1 });
    if (rush) Object.assign(p, { lean: 0.2, nod: -0.16, jaw: 0.75 + 0.2 * Math.sin(t * 17), smile: 1, brows: 1, shades: 0, lids: 0, lift: 0.01 * Math.sin(t * 41) });
    if (run && land) { // "Came as fast as I could!"
      const since = run.time - run.since, up = since > 0.9;
      if (up) { const wave = Math.sin(t * 9) * 0.22 * (since < 3.4 ? 1 : 0.15), h = around([-0.235 + wave * 0.12, 0.63, 0.17], [wave, 1, 0.1], [0.05, -0.1, 1], 0.02); Object.assign(p, { right: h.at, rightFingers: h.f, rightPalm: h.p, gripRight: 0, smile: 1, jaw: since < 3 ? 0.35 + 0.3 * Math.abs(Math.sin(t * 9.5)) : 0.1, brows: 0.8, shades: 0, lids: 0.05, look: -0.42, turn: -0.12, tilt: 0.1, eyes: [-0.25, 0] }); }
    }
    return { pose: p, props: [] };
  }

  private act(chore: Doing, t: number, k: number, shock: boolean): Act {
    const { mug, saucer, bowl, flakes, uke } = this.props;
    let out: Act;
    if (chore === 'oil') { // one hand works the pump, and the other one has better things to do
      const pull = ease(this.pulled), sip = ease((this.idle - 0.35) / 0.4), at: V3 = [-0.105 + sip * 0.092, 0.4 + sip * 0.178, 0.25 - sip * 0.058], grip = this.gripAt(), work = pull * Math.sin(t * 15) * 0.004;
      out = { pose: pose(around(at, [0.3, 0.15, 1], [1, 0.12, -0.25], 0.045), around([grip[0], grip[1] + work, grip[2]], [-0.55, 0.12, 0.8], [0.1, -1, 0.1], 0.03), 1, 1, { turn: 0.07 + pull * 0.07, roll: -0.03 - pull * 0.05, lean: 0.02 + pull * 0.05, look: 0.12 * (1 - sip), nod: 0.04 + pull * 0.04 - sip * 0.24, lids: 0.3 + sip * 0.5, brows: 0.25 + sip * 0.4, smile: 0.75 - sip * 0.5, jaw: 0.04 + sip * 0.08, eyes: [0.3 * (1 - sip), -0.1], lift: work }), props: [{ group: mug, at, turn: [-sip * 0.62, 0, 0], by: 'right' }] };
    } else if (chore === 'tea') {
      const c = (t % 2.5) / 2.5, sip = ease((c - 0.3) / 0.16) * ease((0.86 - c) / 0.14), at: V3 = [-0.085 + sip * 0.072, 0.43 + sip * 0.148, 0.235 - sip * 0.043], dish: V3 = [0.075, 0.31, 0.27];
      out = { pose: pose(around(at, [0.3, 0.15, 1], [1, 0.12, -0.25], 0.045), around(dish, [-0.75, 0.05, 0.6], [0, 1, 0], 0.012), 1, 0, { nod: 0.1 - sip * 0.24, look: 0.04, lids: 0.32 + sip * 0.55, brows: 0.35 + sip * 0.5, smile: 0.8 - sip * 0.6, jaw: sip * 0.1, eyes: [-0.12, -0.2], lean: -0.05 }), props: [{ group: mug, at, turn: [-sip * 0.62, 0, 0.0], by: 'right' }, { group: saucer, at: dish, by: 'left' }] };
    } else if (chore === 'fish') {
      const at: V3 = [0.055, 0.372, 0.31], shake = Math.sin(t * 15) * (t % 1.9 < 1.05 ? 1 : 0), can: V3 = [-0.07, 0.535 + shake * 0.012, 0.3];
      out = { pose: pose(around([can[0] - 0.022, can[1] + 0.012, can[2] - 0.004], [0.5, 0.55, 0.65], [0.75, -0.3, -0.35], 0.03), around([at[0] + 0.012, at[1] - 0.088, at[2]], [-0.85, 0, 0.5], [0, 1, 0], 0.014), 1, 0, { nod: 0.17, look: 0.14, tilt: -0.14, lids: 0.22, brows: 0.7, smile: 1, jaw: 0.3 + 0.2 * Math.sin(t * 5.3) * Math.sin(t * 2.1), eyes: [0.12, -0.42], lean: 0.02 }), props: [{ group: bowl, at, by: 'left' }, { group: flakes, at: can, turn: [0.5, 0, 2.55 + shake * 0.12], by: 'right' }] };
    } else if (chore === 'view') {
      // Chin in hand, elbow by the window, and a sigh now and then.
      const sigh = Math.sin(t * 1.15), chin: V3 = [0.085, 0.513, 0.15];
      out = { pose: pose(around([0.145, 0.275, 0.215], [1, 0.1, -0.1], [0.1, -0.6, -1], 0.02), around(chin, [-0.5, 0.75, 0.1], [-0.3, 0.2, -1], 0.03), 0.3, 0.85, { turn: 0.2, look: 0.36, nod: -0.05 + 0.025 * sigh, tilt: -0.12, lids: 0.34 + 0.16 * Math.max(0, sigh), brows: 0.8, smile: 1, jaw: 0.08 + 0.08 * Math.max(0, sigh), eyes: [0.55, 0.12], lean: 0.05, lift: 0.006 * sigh }), props: [] };
    } else if (chore === 'song') {
      const beat = t * 7.6, strum = Math.sin(beat), at: V3 = [-0.055, 0.31, 0.235], turn: V3 = [-0.12, 0.1, 0.3], frets = 0.17 + 0.035 * Math.sign(Math.sin(t * 1.9)), nx = at[0] + frets * Math.cos(0.3), ny = at[1] + frets * Math.sin(0.3);
      out = { pose: pose(around([-0.095, 0.335 + strum * 0.03, 0.262], [0.82, -0.25 - strum * 0.35, 0.3], [0.1, -0.1, -1], 0.024), around([nx + 0.01, ny, 0.222], [-0.12, 0.55, 0.75], [-0.7, 0.55, -0.35], 0.022), 0, 1, { nod: -0.12 + 0.09 * Math.sin(beat / 2), tilt: 0.16 * Math.sin(beat / 4), look: 0.1 * Math.sin(beat / 8), lids: 0.82, brows: 0.95, jaw: 0.35 + 0.65 * Math.abs(Math.sin(t * 4.3) * Math.sin(t * 1.7 + 0.5)), smile: 0.7, roll: 0.05 * Math.sin(beat / 4) }), props: [{ group: uke, at, turn, by: 'right' }] };
    } else {
      const breath = Math.sin(t * 2.2);
      out = { pose: pose(around([0.02, 0.24, 0.215 + breath * 0.004], [1, 0.12, 0.25], [0.1, 0, -1], 0.018), around([-0.015, 0.2, 0.225 + breath * 0.004], [-1, 0.12, 0.25], [-0.1, 0, -1], 0.018), 0, 0, { lean: -0.16 + breath * 0.012, nod: -0.13 + breath * 0.04, tilt: 0.3, look: 0.08, lids: 1, mask: 1, jaw: 0.32 + breath * 0.3, brows: 0.2, lift: -0.02 }), props: [] };
    }
    if (shock) Object.assign(out.pose, { lids: 0, brows: 1.4, jaw: 0.85, smile: -0.2, nod: -0.08, look: 0, tilt: 0, eyes: [0, 0.05], lift: 0.012, mask: chore === 'nap' ? 0.05 : 0 });
    void k;
    return out;
  }

  resize(aspect: number): void { if (this.camera.aspect !== aspect) { this.camera.aspect = this.monitorCamera.aspect = aspect; for (const c of [this.camera, this.monitorCamera]) { c.fov = aspect < 0.72 ? Math.min(54, (2 * Math.atan((Math.tan((FOV * Math.PI) / 360) * 0.72) / aspect) * 180) / Math.PI) : FOV; c.updateProjectionMatrix(); } } }

  /** Everything at once, to have it all ready before it is needed. */
  showEverything(): void {
    for (const g of Object.values(this.props)) { g.visible = true; g.position.set(0, 0.4, 0.3); }
    for (const s of [...this.steam, ...this.zeds, ...this.notes]) s.visible = true;
    for (const d of this.divers) { d.body.visible = true; d.body.position.set(0, FLOOR, -2.5); }
    this.legs.visible = this.pump.visible = true; for (const b of this.barrels) b.visible = true; this.run = null;
  }

  update(run: FrankRun, still: boolean): void {
    const fresh = run !== this.run; if (fresh) { this.run = run; this.favorites.wear(onGround(run.diver)); this.last = run.time; this.doing = null; this.since = -9; this.sway = { x: 0, v: 0, y: 0, w: 0, dive: 0 }; for (const l of this.loose.values()) { l.held = false; l.group.visible = false; } }
    const t = run.time, dt = Math.min(0.1, Math.max(0, t - this.last)); this.last = t;
    // What is in his hands. He drops everything for the stick, and fishes it out from under the panel again.
    const want = run.doing;
    // Over his shoulder with it, except for the Admiral, who is set down.
    if (want !== this.doing) { for (const l of this.loose.values()) if (l.held) { l.held = false; const out = l.by === 'right' ? -1 : 1; if (l.group === this.props.bowl) { l.v.set(0.1, -1.7, 0); l.spin.set(0, 0, 0); } else { l.v.set(out * 1.9, 0.9, -0.1); l.spin.set(4, 1, out * -11); } } this.doing = want; this.since = t; }
    const bend = Math.max(-1, Math.min(1, (run.onStick && run.phase === 'fly' ? (run.hand - run.x) * 0.3 : 0) + run.vx / 14)), rush = run.phase === 'rush' ? 1 : 0;
    const roll = (this.yoke.userData.roll as number ?? 0); this.yoke.userData.roll = roll + (-bend * 0.75 - roll) * (1 - Math.exp(-dt * 13));
    (this.yoke.userData.wheel as T.Group).rotation.z = this.yoke.userData.roll; const down = this.yoke.userData.down as number ?? 0; this.yoke.userData.down = down + ((want ? 1 : 0) - down) * (1 - Math.exp(-dt * (want ? 9 : 26))); // it folds away while he has better things to do
    this.yoke.position.set(YOKE[0], YOKE[1] - this.yoke.userData.down * 0.13, YOKE[2] + rush * 0.05 + this.yoke.userData.down * 0.05); this.yoke.rotation.x = this.yoke.userData.down * 0.5;
    this.work(run, dt);
    const shock = run.phase === 'fly' && run.shaken, act = want ? this.act(want, t, run.progress[run.at] ?? 0, shock) : this.flight(run, t), age = t - this.since;
    const to = act.pose;
    const goal = { right: [...to.right], left: [...to.left] }; // where the hands will be with it
    if (want && age < 0.44) { const dip = Math.sin((age / 0.44) * Math.PI) ** 0.7 * 0.34; to.right[1] -= dip; to.left[1] -= dip; }
    if (run.time < run.hitAt + 0.7) { const j = Math.exp(-(t - run.hitAt) * 6); to.lift += 0.05 * j; to.nod += 0.3 * Math.sin((t - run.hitAt) * 26) * j; }
    blend(this.now, to, fresh ? 1 : 1 - Math.exp(-dt * (want ? 15 : 24)));
    this.now.gripRight = to.gripRight; this.now.gripLeft = to.gripLeft;
    const n = this.now; this.frank.pose(n, t);
    // Props go where the hands went.
    for (const p of act.props) {
      const l = this.loose.get(p.group)!; if (!l.held && age > 0.2) { l.held = true; l.by = p.by; p.group.visible = true; }
      if (!l.held) continue;
      const lag = p.by === 'right' ? [n.right, goal.right] : [n.left, goal.left]; p.group.position.set(p.at[0] + lag[0][0] - lag[1][0], p.at[1] + lag[0][1] - lag[1][1], p.at[2] + lag[0][2] - lag[1][2]); p.group.rotation.set(...(p.turn ?? [0, 0, 0]));
    }
    for (const l of this.loose.values()) if (!l.held && l.group.visible) { l.v.y -= 9.8 * dt; l.group.position.addScaledVector(l.v, dt); l.group.rotation.x += l.spin.x * dt; l.group.rotation.z += l.spin.z * dt; if (l.group.position.y < -0.25) l.group.visible = false; }
    this.swim(t); this.breathe(t, want, shock);
    const nap = want === 'nap' && !shock ? 1 : 0, feet = this.legs.userData.up as number ?? 0; this.legs.userData.up = feet + (nap - feet) * (1 - Math.exp(-dt * (nap ? 9 : 22)));
    this.legs.position.set(0, 0.02 + 0.34 * this.legs.userData.up, 0.62); this.legs.visible = this.legs.userData.up > 0.02; this.legs.rotation.z = Math.sin(t * 2.2) * 0.015;
    this.move(run, t, dt, still);
    this.board(run, t);
  }

  /** The planet's numbers are shared with every other view of space, so they are set again before each picture. */
  outdoors(): void { paintWorld(LOOKS.tundra); empty.value.copy(EMPTY); clock.value = this.last; alt.value = 0.16; nebula.value = 0.6; fires.value = 1; deck.value = 0; gone.value = 0.9 + this.last * 0.006; sun.value.set(0.55, 0.3, -0.75).normalize(); }

  private swim(t: number): void {
    const { bowl } = this.props; if (!bowl.visible) return;
    const eat = t % 1.9 < 1.2 ? 1 : 0, a = t * 1.7, x = Math.sin(a) * 0.04, z = Math.cos(a) * 0.028, up = -0.012 + eat * 0.022 + Math.sin(t * 3) * 0.005;
    this.fish.position.set(x, up, z); this.fish.rotation.set(0, Math.atan2(Math.sin(a) * 0.028, Math.cos(a) * 0.04), 0.12 + eat * 0.3); (this.fish.userData.tail as T.Group).rotation.y = Math.sin(t * 17) * 0.55;
    const can = this.props.flakes; this.food.forEach((f, i) => { const k = (t * 1.5 + i / 9) % 1; f.visible = can.visible && this.loose.get(can)!.held && t % 1.9 < 1.3; f.position.set(can.position.x + 0.03 + k * 0.075 + Math.sin(i * 7) * 0.012, can.position.y - 0.03 - k * k * 0.1, can.position.z + Math.sin(i * 4) * 0.014); f.rotation.set(t * 5 + i, i, t * 3); });
  }
  private breathe(t: number, want: Doing | null, shock: boolean): void {
    const mug = this.props.mug.position, on = (want === 'tea' || want === 'oil') && this.loose.get(this.props.mug)!.held;
    this.steam.forEach((s, i) => { const k = (t * 0.55 + i / 7) % 1; s.visible = on; s.position.set(mug.x + Math.sin(k * 5 + i * 2) * 0.014, mug.y + 0.045 + k * 0.17, mug.z + 0.004); s.scale.setScalar(0.03 + k * 0.075); (s.material as T.SpriteMaterial).opacity = 0.24 * Math.sin(k * Math.PI); });
    this.zeds.forEach((s, i) => { const k = (t * 0.4 + i / 4) % 1; s.visible = want === 'nap' && !shock && t - this.since > 0.6; s.position.set(0.1 + k * 0.13 + Math.sin(k * 7) * 0.018, 0.68 + k * 0.3, 0.2); s.scale.setScalar(0.03 + k * 0.055); (s.material as T.SpriteMaterial).opacity = Math.min(1, k * 6, (1 - k) * 4); });
    this.notes.forEach((s, i) => { const k = (t * 0.6 + i * 0.27) % 1; s.visible = want === 'song' && !shock && t - this.since > 0.5; s.position.set((i % 2 ? 1 : -1) * (0.13 + k * 0.1) + Math.sin(k * 8 + i) * 0.02, 0.62 + k * 0.32, 0.16); s.scale.setScalar(0.055 + k * 0.03); (s.material as T.SpriteMaterial).opacity = Math.min(1, k * 6, (1 - k) * 4); });
  }

  /** The way it leans, shakes and is lit. */
  private move(run: FrankRun, t: number, dt: number, still: boolean): void {
    const s = this.sway, push = -run.vx / 9 * 0.5 + (run.phase === 'rush' ? Math.sin(t * 23) * 0.12 : 0);
    s.v += ((push - s.x) * 90 - s.v * 5) * dt; s.x += s.v * dt; // whatever hangs, swings
    const hit = Math.exp(-(t - run.hitAt) * 4.5) * (t > run.hitAt ? 1 : 0), buzz = still ? 0 : hit * 0.03 + (run.phase === 'rush' ? 0.0055 : 0) + (run.phase === 'land' ? 0.012 * Math.exp(-(t - run.since) * 5) : 0) + 0.0007;
    this.dice.forEach((d, i) => { d.rotation.z = s.x * (1.15 - i * 0.2) + Math.sin(t * 2.1 + i) * 0.03; d.rotation.x = Math.sin(t * 1.7 + i * 2) * 0.05 + (run.phase === 'rush' ? 0.6 : 0) * Math.min(1, (t - run.since) * 5); });
    this.washing.forEach((w, i) => { w.rotation.z = s.x * 0.7 + Math.sin(t * 1.6 + i * 1.3) * 0.04; });
    this.wobbler.rotation.set(Math.sin(t * 11) * 0.09 + hit * Math.sin(t * 40) * 0.5, Math.sin(t * 3.1) * 0.08, s.x * 0.7 + Math.sin(t * 8.3) * 0.05);
    const tilt = still ? 0 : run.vx * 0.006;
    const shift = new T.Vector3(Math.sin(t * 57) * buzz, Math.sin(t * 71 + 1) * buzz, 0);
    // It drifts over to the window with him, and is back at once when he takes the stick.
    const out = run.phase === 'fly' && !run.flying && run.chore === 'view' ? 1 : 0; this.gaze = still ? out : this.gaze + (out - this.gaze) * (1 - Math.exp(-dt * (out ? 3.2 : 13))); const g = this.gaze;
    this.camera.position.lerpVectors(EYE, ASIDE, g).add(shift).add(new T.Vector3(run.vx * 0.0016, 0, 0)); this.camera.up.set(Math.sin(tilt), Math.cos(tilt), 0); this.camera.lookAt(AIM.clone().lerp(PAST, g).add(shift.multiplyScalar(0.4)));
    this.space.value = ease(g * 1.6); this.drift.value = run.far * 0.004; this.earth.intensity = g * 0.9;
    this.monitorCamera.position.copy(EYE); this.monitorCamera.lookAt(AIM);
    // The sun comes and goes with the clouds, and moves over him as he turns.
    const cloud = 0.5 + 0.5 * Math.sin(run.far * 0.013) * Math.sin(run.far * 0.0051 + 1), land = run.phase === 'land';
    this.sun.intensity = (land ? 3.4 : 3.5 + cloud * 1.7) * (1 - 0.45 * this.gaze); this.sun.position.set(0.95 - (run.x / SKY_LANE) * 0.5 - run.vx * 0.04, 1.75, 2.1);
    const near = run.phase === 'fly' && run.danger && run.danger.eta < 2.1 && !run.onStick ? 1 : 0, red = near * (0.55 + 0.45 * Math.sin(t * 13)) + hit * 0.8;
    this.alarm.intensity = red * 2.2; this.beacon.emissiveIntensity = red * 5;
  }

  /** The ramp comes down, and here they are. */
  private board(run: FrankRun, t: number): void {
    const open = run.rampOpen, since = run.phase === 'land' ? t - run.since : -1;
    this.ramp.rotation.x = -ease(open) * 1.92; this.ramp.visible = true; this.daylight.value = open > 0 ? 1.15 : 0; this.outside.intensity = open * 9;
    this.divers.forEach((d, i) => {
      const go = since - 2.1 - i * 0.5; d.body.visible = go > 0; if (go <= 0) return;
      const stop = -2.05 - i * 0.6, side = i % 2 ? 0.42 : -0.5, z = Math.min(stop, REAR - 0.6 + go * 2.9), there = z >= stop, k = Math.min(1, Math.max(0, (z - REAR) / (stop - REAR)));
      d.body.position.set(-0.15 + (side + 0.15) * k, FLOOR, z); if (there) d.salute(); else d.sprint(go * 11);
    });
  }
}
