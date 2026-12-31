import * as T from 'three/webgpu';
import { Fn, attribute, texture } from 'three/tsl';
import { DECKS, DOCK, END, FINISH, START, deckAt, place, spot, type Deck, type DeckId } from '../game/decks';
import { Rng } from '../game/rng';
import { paintDisplay, paintGlow } from './displays';
import { block, plate, turned } from './gear';
import { Batch, coating, type Coat } from './paint';

// Everything in the ship that stands still along the race. It is drawn as if the way were straight, with
// z = -s, and each corner is bent to where it belongs at the end. A stretch of it is one draw.

const LONG = 12; // meters of ship in one draw
const TAU = Math.PI * 2;

interface Mood { /** From above, from below, and how much of both. */ sky: number; ground: number; soft: number; /** The lamp that follows the drone. */ key: number; hard: number; fog: number }
export const MOODS: Record<DeckId, Mood> = {
  kennel: { sky: 0xffdca8, ground: 0x4a3a26, soft: 1.5, key: 0xffe2b4, hard: 1.8, fog: 0x1c150d }, hall: { sky: 0xd5e6f2, ground: 0x3c4048, soft: 1.5, key: 0xe9f4ff, hard: 1.9, fog: 0x12171c },
  mess: { sky: 0xffd49a, ground: 0x5a3c22, soft: 1.55, key: 0xffdca6, hard: 1.9, fog: 0x20150b }, duct: { sky: 0xffb27a, ground: 0x3a2a24, soft: 1.25, key: 0xffd0a0, hard: 1.5, fog: 0x160e0a },
  hangar: { sky: 0xb9d4ef, ground: 0x4c4238, soft: 1.6, key: 0xf2f4ff, hard: 2.2, fog: 0x111a24 }, bunks: { sky: 0xc4b4ee, ground: 0x4c3450, soft: 1.35, key: 0xffd9b8, hard: 1.4, fog: 0x15101f },
  reactor: { sky: 0x9fe0ff, ground: 0x28406a, soft: 1.6, key: 0xc4ecff, hard: 1.8, fog: 0x0a1626 }, ready: { sky: 0xffe2b0, ground: 0x4c3826, soft: 1.7, key: 0xfff0d0, hard: 2.2, fog: 0x1d160c },
};

interface Lamp { x: number; y: number; s: number; r: number; g: number; b: number; /** How far it reaches. */ reach: number }
type XY = [number, number];

/** Moves a corner from the straight ship into the bent one. */
export function bend(p: T.Vector3, n?: T.Vector3): void {
  const s = -p.z;
  if (n) { const q = spot(s), c = Math.cos(q.yaw), v = Math.sin(q.yaw), u = Math.sin(q.pitch), w = Math.cos(q.pitch), { x, y, z } = n; n.set(c * x - v * u * y - v * w * z, w * y - u * z, v * x + c * u * y + c * w * z); }
  p.fromArray(place(s, p.x, p.y));
}
const helper = new T.Matrix4(), ax = new T.Vector3(), ay = new T.Vector3(), az = new T.Vector3();
/** Puts something at a place along the way, upright on the deck there and looking along it. */
export function stand(o: T.Object3D, s: number, x: number, y: number, lift = 0): void {
  const q = spot(s), c = Math.cos(q.yaw), n = Math.sin(q.yaw), u = Math.sin(q.pitch), v = Math.cos(q.pitch);
  ax.set(c, 0, n); ay.set(-n * u, v, c * u); az.set(-n * v, -u, c * v);
  o.position.fromArray(place(s, x, y + lift));
  o.quaternion.setFromRotationMatrix(helper.makeBasis(ax, ay, az));
}

const HULL: Coat = { hex: 0x5a6266, rough: 0.62, metal: 0.25, tile: 'wall' }, DEEP: Coat = { hex: 0x2b3033, rough: 0.7, metal: 0.25, tile: 'wall' }, FRAME: Coat = { hex: 0x3b4247, rough: 0.55, metal: 0.4, worn: 0.9 }, BLACK: Coat = { hex: 0x131517, rough: 0.6, metal: 0.3, worn: 0.4 };
const STEEL: Coat = { hex: 0x8f979a, rough: 0.35, metal: 0.8, worn: 0.4 }, YELLOW: Coat = { hex: 0xd0a012, rough: 0.55, metal: 0.05, worn: 0.8 }, OLIVE: Coat = { hex: 0x4d5338, rough: 0.6, metal: 0.15, worn: 0.8 }, BLUE: Coat = { hex: 0x234c86, rough: 0.5, metal: 0.2, worn: 0.8 }, HAZARD: Coat = { hex: 0x16140f, rough: 0.6, metal: 0.1, tile: 'hazard', worn: 0.4 };
const glow = (hex: number, power: number): Coat => ({ hex, glow: power, rough: 0.7, metal: 0, worn: 0 });
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, bevel = 0.015) => block((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, bevel);
const post = (x: number, z: number, y0: number, y1: number, r: number, sides = 10) => turned([[y0, 0], [y0, r], [y1, r], [y1, 0]], 0, 0, sides).rotateZ(Math.PI / 2).translate(x, 0, z);
const lies = (r: number, z0: number, z1: number, x: number, y: number, sides = 12) => turned([[z0, 0], [z0, r], [z1, r], [z1, 0]], 0, 0, sides).rotateY(-Math.PI / 2).translate(x, y, 0);
/** A frame across the way, seen along it: an outline with an opening in it. */
const arch = (out: XY[], hole: XY[], thick: number, bevel = 0.03) => plate(out.map(([x, y]) => ({ x, y })), thick, 0, bevel, [hole.map(([x, y]) => ({ x, y }))]);
const cut = (x: number, y0: number, y1: number, c: number): XY[] => [[-x + c, y0], [x - c, y0], [x, y0 + c], [x, y1 - c], [x - c, y1], [-x + c, y1], [-x, y1 - c], [-x, y0 + c]];

/** The words over the doors. */
const SIGNS = ['MAIN HALL', 'MESS DECK', 'AIR DUCT 7', 'EAGLE HANGAR', 'CREW QUARTERS', 'FTL DRIVE', 'READY ROOM', 'TRAINING RUN'];
function paintSigns(): T.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 512; c.height = 64 * SIGNS.length;
  SIGNS.forEach((words, i) => {
    g.fillStyle = '#0d0f10'; g.fillRect(0, i * 64, 512, 64); g.fillStyle = '#f2b51d'; g.fillRect(0, i * 64 + 2, 512, 3); g.fillRect(0, i * 64 + 59, 512, 3);
    for (const x of [14, 470]) { g.beginPath(); for (let k = 0; k < 3; k++) { g.moveTo(x + k * 10, i * 64 + 16); g.lineTo(x + 7 + k * 10, i * 64 + 32); g.lineTo(x + k * 10, i * 64 + 48); g.lineTo(x + 5 + k * 10, i * 64 + 48); g.lineTo(x + 12 + k * 10, i * 64 + 32); g.lineTo(x + 5 + k * 10, i * 64 + 16); } g.fill(); }
    g.fillStyle = '#ffe7b0'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 44px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; g.fillText(words, 256, i * 64 + 34, 390);
  });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** The four screens on the walls, and what hangs in the mess. */
function paintScreens(): T.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 512; c.height = 512;
  (['map', 'rows', 'bars', 'map'] as const).forEach((k, i) => g.drawImage(paintDisplay(11 + i * 13, k), (i % 2) * 256, Math.floor(i / 2) * 170, 256, 170));
  // Posters: join up, eat up, sleep fast.
  const poster = (x: number, ground: string, ink: string, words: string[], draw: () => void) => { g.save(); g.translate(x, 342); g.beginPath(); g.rect(0, 0, 128, 170); g.clip(); g.fillStyle = ground; g.fillRect(0, 0, 128, 170); draw(); g.fillStyle = ink; g.textAlign = 'center'; g.font = '700 25px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; words.forEach((w, i) => g.fillText(w, 64, 166 - (words.length - 1 - i) * 25, 118)); g.restore(); };
  const rays = (ink: string) => { g.fillStyle = ink; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.beginPath(); g.moveTo(64, 62); g.lineTo(64 + Math.cos(a) * 140, 62 + Math.sin(a) * 140); g.lineTo(64 + Math.cos(a + 0.26) * 140, 62 + Math.sin(a + 0.26) * 140); g.fill(); } };
  poster(0, '#d9a21b', '#17140c', ['GOOD DOG'], () => { rays('#e8bd4a'); g.fillStyle = '#17140c'; g.beginPath(); g.ellipse(64, 80, 25, 20, 0, 0, 7); g.fill(); for (const [px, py] of [[32, 56], [51, 40], [77, 40], [96, 56]]) { g.beginPath(); g.ellipse(px, py, 10, 14, (px - 64) * 0.012, 0, 7); g.fill(); } });
  poster(128, '#7d1f14', '#f3dcb0', ['EAT FOR', 'LIBERTY'], () => { rays('#93291b'); g.fillStyle = '#f3dcb0'; g.beginPath(); g.arc(64, 66, 34, 0, Math.PI); g.fill(); g.fillRect(24, 60, 80, 7); for (let i = 0; i < 3; i++) { g.fillRect(44 + i * 18, 24 + (i % 2) * 6, 5, 26); } });
  poster(256, '#1c3a63', '#e9edf0', ['SLEEP', 'FASTER'], () => { rays('#22457a'); g.fillStyle = '#e9edf0'; g.font = '700 60px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; g.fillText('Z', 42, 84); g.font = '700 38px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; g.fillText('z', 72, 60); g.fillText('z', 90, 42); });
  poster(384, '#e4dcc6', '#1a1b1d', ['KEEP OFF', 'THE DUCT'], () => { g.strokeStyle = '#b3261a'; g.lineWidth = 11; g.beginPath(); g.arc(64, 62, 40, 0, 7); g.stroke(); g.fillStyle = '#1a1b1d'; g.fillRect(56, 34, 16, 34); g.beginPath(); g.arc(64, 82, 9, 0, 7); g.fill(); });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
export type Picture = 'map' | 'rows' | 'bars' | 'map2' | 'dog' | 'eat' | 'sleep' | 'duct';
const PICTURE: Record<Picture, [number, number, number, number]> = { map: [0, 0, 256, 170], rows: [256, 0, 256, 170], bars: [0, 170, 256, 170], map2: [256, 170, 256, 170], dog: [0, 342, 128, 170], eat: [128, 342, 128, 170], sleep: [256, 342, 128, 170], duct: [384, 342, 128, 170] };

/** Flat things with a picture or a glow on them: a corner list with its own colors. */
class Cards {
  private at: number[] = []; private uv: number[] = []; private hue: number[] = [];
  /** Corners go around from the bottom left. */
  add(corners: T.Vector3[], [u0, v0, u1, v1]: [number, number, number, number], r: number, g: number, b: number): void {
    const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    for (const i of [0, 1, 2, 0, 2, 3]) { const p = corners[i].clone(); bend(p); this.at.push(p.x, p.y, p.z); this.uv.push(...uv[i]); this.hue.push(r, g, b); }
  }
  build(): T.BufferGeometry | null {
    if (!this.at.length) return null;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(this.at), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(this.uv), 2)); g.setAttribute('hue', new T.BufferAttribute(new Float32Array(this.hue), 3));
    return g;
  }
}

export interface Stretch { from: number; to: number; group: T.Group }

/** Builds the whole ship once, from the kennel to the ready room. */
export class Shipway {
  readonly stretches: Stretch[] = [];
  private lamps: Lamp[] = [];
  private batches = new Map<number, Batch>(); private halos = new Map<number, Cards>(); private pictures = new Map<number, Cards>();
  private rng = new Rng(4242);
  corners = 0;

  constructor(private scene: T.Scene) {}

  /** Puts it together, a piece at a time: four hundred meters of ship are too much for one frame. */
  *build(): Generator<void> {
    const { scene } = this;
    for (const d of DECKS) { this.shell(d); this[d.id](d); yield; }
    this.gates();
    yield;
    const skin = coating(true), soft = new T.CanvasTexture(paintGlow()), hue = attribute('hue', 'vec3') as unknown as T.Node<'vec3'>;
    const shine = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide }), show = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
    shine.colorNode = Fn(() => hue.mul(texture(soft).a.pow(1.3)))();
    show.colorNode = Fn(() => hue.mul(texture(paintScreens()).rgb))();
    const signs = paintSigns(), name = new T.MeshBasicMaterial({ map: signs, color: new T.Color(1.5, 1.5, 1.5) });
    for (let i = 0; i * LONG < END + 12; i++) {
      const group = new T.Group(), b = this.batches.get(i), add = (g: T.BufferGeometry | null, m: T.Material, order = 0) => { if (!g) return; const o = new T.Mesh(g, m); o.renderOrder = order; group.add(o); };
      if (b && !b.empty) { const g = b.build(bend, (p, n, out) => this.light(p, n, out)); this.corners += g.attributes.position.count; add(g, skin); (group.children[0] as T.Mesh).receiveShadow = true; }
      add(this.pictures.get(i)?.build() ?? null, show); add(this.halos.get(i)?.build() ?? null, shine, 5);
      group.visible = false; scene.add(group);
      this.stretches.push({ from: i * LONG, to: (i + 1) * LONG, group });
      yield;
    }
    DECKS.slice(1).forEach((d, i) => {
      const w = 1.9, g = new T.PlaneGeometry(w, w / 8), uv = g.attributes.uv, n = SIGNS.length;
      for (let k = 0; k < 4; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / n);
      const m = new T.Mesh(g, name), before = DECKS[i], top = Math.min(d.ceil, before.ceil);
      stand(m, d.from - 0.5, 0, top + (before.ceil - top > 0.6 ? 0.42 : -0.3));
      this.stretches[Math.floor((d.from - 1) / LONG)].group.add(m);
    });
    this.batches.clear(); this.halos.clear(); this.pictures.clear();
  }

  /** How far apart things are drawn: everything from a bit behind you to as far as there is anything to see. */
  show(s: number, ahead = 82, behind = 9): void { for (const q of this.stretches) q.group.visible = q.to > s - behind && q.from < s + ahead; }

  // --- how it is put together

  private batch(s: number): Batch { const i = Math.max(0, Math.floor(s / LONG)); let b = this.batches.get(i); if (!b) this.batches.set(i, b = new Batch()); return b; }
  /** Pieces drawn around zero, moved to `s`. */
  private put(s: number, coat: Coat, ...pieces: T.BufferGeometry[]): void { this.batch(s).add(coat, ...pieces.map((g) => g.translate(0, 0, -s))); }
  private lamp(s: number, x: number, y: number, hex: number, power: number, reach: number): void { const c = new T.Color(hex); this.lamps.push({ s, x, y, r: c.r * power, g: c.g * power, b: c.b * power, reach }); }
  /** A soft glow around a light, facing whoever comes along. */
  private halo(s: number, x: number, y: number, w: number, h: number, hex: number, power: number): void {
    const c = new T.Color(hex), i = Math.max(0, Math.floor(s / LONG)); let k = this.halos.get(i); if (!k) this.halos.set(i, k = new Cards());
    k.add([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new T.Vector3(x + (a * w) / 2, y + (b * h) / 2, -s)), [0, 0, 1, 1], c.r * power, c.g * power, c.b * power);
  }
  /** A picture on the wall at x, facing the middle, or across the way when x is null. */
  private hang(s: number, x: number, y: number, w: number, h: number, what: Picture, bright = 1, facing: false | 1 | -1 = false): void {
    const i = Math.max(0, Math.floor(s / LONG)), [px, py, pw, ph] = PICTURE[what]; let k = this.pictures.get(i); if (!k) this.pictures.set(i, k = new Cards());
    const q = facing ? 0 : Math.sign(x), at = (a: number, b: number) => (q ? new T.Vector3(x, y + (b * h) / 2, -s + (a * w * q) / 2) : new T.Vector3(x + (a * w * (facing || 1)) / 2, y + (b * h) / 2, -s));
    k.add([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], [px / 512, 1 - (py + ph) / 512, (px + pw) / 512, 1 - py / 512], bright, bright, bright);
  }
  /** Pulls an outline along the way. The side to the left of the outline's direction is the one you see. */
  private loft(coat: Coat, outline: XY[], from: number, to: number, step = 1): void {
    const n = Math.max(1, Math.round((to - from) / step)), long = (to - from) / n;
    for (let i = 0; i < n; i++) {
      const at: number[] = [], z0 = -(from + i * long), z1 = z0 - long;
      for (let k = 1; k < outline.length; k++) {
        const [ax, ay] = outline[k - 1], [bx, by] = outline[k], m = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 0.8));
        for (let j = 0; j < m; j++) { const p = [ax + ((bx - ax) * j) / m, ay + ((by - ay) * j) / m], q = [ax + ((bx - ax) * (j + 1)) / m, ay + ((by - ay) * (j + 1)) / m]; at.push(p[0], p[1], z0, q[0], q[1], z0, q[0], q[1], z1, p[0], p[1], z0, q[0], q[1], z1, p[0], p[1], z1); }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(at), 3)); g.computeVertexNormals();
      this.batch(from + (i + 0.5) * long).add(coat, g);
    }
  }
  /** A beam along the way. */
  private beam(coat: Coat, x0: number, x1: number, y0: number, y1: number, from: number, to: number, step = 1.5): void { this.loft(coat, [[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]], from, to, step); }
  private pipe(coat: Coat, x: number, y: number, r: number, from: number, to: number, sides = 10): void { this.loft(coat, Array.from({ length: sides + 1 }, (_, i): XY => { const a = (-i / sides) * TAU; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; }), from, to, 1.5); }
  /** Flat, across the way, facing whoever comes. */
  private wall(coat: Coat, s: number, x0: number, x1: number, y0: number, y1: number, back = false): void {
    if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
    const n = Math.max(1, Math.round((x1 - x0) / 0.9)), m = Math.max(1, Math.round((y1 - y0) / 0.9)), g = new T.PlaneGeometry(x1 - x0, y1 - y0, n, m);
    if (back) g.rotateY(Math.PI);
    this.put(s, coat, g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0));
  }

  private moods: Record<string, { c: T.Color; low: T.Color }> = {};
  private near: Record<number, Lamp[]> = {};
  /** How much light falls on a corner of something. */
  private light(p: T.Vector3, n: T.Vector3, out: T.Color): void {
    const s = -p.z, d = deckAt(s), { c, low } = this.moods[d.id] ??= { c: new T.Color(MOODS[d.id].sky), low: new T.Color(MOODS[d.id].ground) }, up = n.y * 0.5 + 0.5, cell = Math.floor(s / 3);
    // Corners are darker, and so is what stands on the deck.
    const near = (far: number, facing: number) => 1 - 0.55 * Math.exp(-Math.max(0, far) / 0.45) * (1 - Math.min(1, Math.max(0, facing)));
    const open = near(p.y - d.floor, n.y) * near(d.ceil - p.y, -n.y) * near(d.half - Math.abs(p.x), -n.x * Math.sign(p.x)), soft = 0.13 * open;
    let r = (low.r + (c.r - low.r) * up) * soft, g = (low.g + (c.g - low.g) * up) * soft, b = (low.b + (c.b - low.b) * up) * soft;
    for (const l of this.near[cell] ??= this.lamps.filter((q) => Math.abs(q.s - (cell + 0.5) * 3) <= q.reach * 2.4 + 1.6)) { // the ship has hundreds of lamps, and each corner only sees a few
      const dz = -(l.s - s), dx = l.x - p.x, dy = l.y - p.y;
      if (Math.abs(dz) > l.reach * 2.4) continue;
      const far = Math.hypot(dx, dy, dz), k = far / l.reach, face = Math.max(0, (n.x * dx + n.y * dy + n.z * dz) / (far || 1)) * 0.85 + 0.15, e = (face / (1 + k * k * 5)) * Math.max(0, 1 - (k / 2.4) ** 2) * open;
      r += l.r * e; g += l.g * e; b += l.b * e;
    }
    out.setRGB(r, g, b);
  }

  // --- the rooms

  /** Deck, walls and ceiling, each with its own way of looking. */
  private shell(d: Deck): void {
    const { from, to, half: h, floor: f, ceil: c } = d;
    if (d.id === 'hangar' || d.id === 'reactor') return; // these build their own
    const coats: Record<string, { floor: Coat; wall: Coat; top: Coat; ceil: Coat }> = {
      kennel: { floor: { hex: 0x4b4a45, rough: 0.5, metal: 0.4, tile: 'tread' }, wall: { ...HULL, hex: 0x57503f }, top: { ...DEEP, hex: 0x38342b }, ceil: { ...DEEP, hex: 0x24221d } },
      hall: { floor: { hex: 0x4e565c, rough: 0.42, metal: 0.4, tile: 'floor' }, wall: HULL, top: DEEP, ceil: { ...DEEP, hex: 0x1f2427 } },
      mess: { floor: { hex: 0x6a5a48, rough: 0.4, metal: 0.05, tile: 'floor' }, wall: { ...HULL, hex: 0x8b7a5c }, top: { ...HULL, hex: 0x5b4f3d }, ceil: { ...DEEP, hex: 0x2e2820 } },
      duct: { floor: { hex: 0x8a8f90, rough: 0.34, metal: 0.75, tile: 'ribs' }, wall: { hex: 0x8a8f90, rough: 0.34, metal: 0.75, tile: 'ribs' }, top: { hex: 0x7f8485, rough: 0.36, metal: 0.75, tile: 'ribs' }, ceil: { hex: 0x6d7273, rough: 0.4, metal: 0.7, tile: 'ribs' } },
      bunks: { floor: { hex: 0x3c3a4a, rough: 0.8, metal: 0, tile: 'cloth' }, wall: { ...HULL, hex: 0x4b4a5e }, top: { ...DEEP, hex: 0x302e40 }, ceil: { ...DEEP, hex: 0x211f2d } },
      ready: { floor: { hex: 0x4a4a4a, rough: 0.4, metal: 0.4, tile: 'floor' }, wall: { ...HULL, hex: 0x5c5648 }, top: { ...DEEP, hex: 0x3a352b }, ceil: { ...DEEP, hex: 0x24221d } },
    }, q = coats[d.id], lean = d.id === 'duct' ? 0.42 : 0.5, knee = d.id === 'duct' ? f + lean : c - 1.5;
    this.loft(q.floor, [[-h, f], [h, f]], from, to);
    if (d.id === 'duct') for (const s of [-1, 1]) this.loft(q.wall, s > 0 ? [[h - lean, f + 0.001], [h, f + lean], [h, c - lean], [h - lean, c]] : [[-h + lean, c], [-h, c - lean], [-h, f + lean], [-h + lean, f + 0.001]], from, to);
    else for (const s of [-1, 1]) { this.loft(q.wall, s > 0 ? [[h, f], [h, knee]] : [[-h, knee], [-h, f]], from, to); this.loft(q.top, s > 0 ? [[h, knee], [h - lean, c]] : [[-h + lean, c], [-h, knee]], from, to); }
    this.loft(q.ceil, [[h - lean, c], [-h + lean, c]], from, to);
  }

  /** The doors between the rooms: a wall with a hole in it, and a heavy frame around the hole. */
  private gates(): void {
    DECKS.slice(1).forEach((b, i) => {
      const a = DECKS[i], s = b.from, h = Math.min(a.half, b.half), f = Math.max(a.floor, b.floor), c = Math.min(a.ceil, b.ceil), round = b.id === 'duct' || a.id === 'duct', k = round ? 0.42 : 0.34;
      const close = (d: Deck, at: number, back: boolean) => { const w: Coat = d.id === 'mess' ? { ...HULL, hex: 0x8b7a5c } : d.id === 'hangar' ? { ...HULL, hex: 0x566069, scale: 2.4 } : d.id === 'reactor' ? { ...HULL, hex: 0x3f5468, scale: 1.8 } : HULL; this.wall(w, at, -d.half, -h, d.floor, d.ceil, back); this.wall(w, at, h, d.half, d.floor, d.ceil, back); this.wall(w, at, -h, h, c, d.ceil, back); this.wall(w, at, -h, h, d.floor, f, back); };
      close(a, s - 0.02, false); close(b, s + 0.02, true);
      const inner = cut(h - 0.12, f + (round ? 0.05 : 0.02), c - 0.08, k), outer = cut(h + 0.35, f - 0.3, c + 0.32, k + 0.12);
      this.put(s, FRAME, arch(outer, inner, 0.7, 0.05)); this.put(s, { ...HAZARD, worn: 0 }, arch(cut(h + 0.1, f - 0.14, c + 0.12, k + 0.04), cut(h - 0.1, f + 0.03, c - 0.06, k), 0.76, 0.01));
      this.put(s, glow(0xffb02a, 1.3), arch(cut(h + 0.02, f - 0.5, c + 0.02, k), cut(h - 0.045, f - 0.4, c - 0.025, k), 0.8, 0));
      this.lamp(s - 0.9, 0, c - 0.5, 0xffb540, 0.7, 3); this.lamp(s + 0.9, 0, c - 0.5, 0xffb540, 0.5, 3);
      // A board for the name, with its own arms.
      const top = c + (a.ceil - c > 0.6 ? 0.42 : -0.3); this.put(s - 0.44, BLACK, block(0, top, -0.02, 2.0, 0.32, 0.06, 0.012)); this.put(s - 0.42, FRAME, ...[-0.8, 0.8].map((x) => block(x, top + 0.2, -0.08, 0.06, 0.4, 0.08, 0.01)));
    });
    // The first wall, and the last one.
    const [first] = DECKS, last = DECKS[DECKS.length - 1];
    this.wall({ ...HULL, hex: 0x57503f }, 0.05, -first.half, first.half, first.floor, first.ceil, true); this.wall({ ...HULL, hex: 0x5c5648 }, last.to, -last.half, last.half, last.floor, last.ceil);
  }

  /** What runs along under the ceiling: pipes, a tray of cables and an air duct, `mix` says which where. */
  private overhead(d: Deck, from: number, to: number, mix: number, tone: number): void {
    const c = d.ceil, x = d.half - 0.95, plain: Coat = { hex: tone, rough: 0.55, metal: 0.35, tile: 'ribs', scale: 0.5 }, q = mix % 2 ? 1 : -1;
    this.beam(plain, Math.min(q * x, q * (x - 0.62)), Math.max(q * x, q * (x - 0.62)), c - 0.4, c - 0.06, from, to, 1.5);
    this.pipe(STEEL, -q * x, c - 0.16, 0.07, from, to); this.pipe({ hex: 0x8e3a1a, rough: 0.5, metal: 0.2 }, -q * (x - 0.2), c - 0.13, 0.05, from, to); this.pipe({ hex: 0xb08a1c, rough: 0.5, metal: 0.2 }, -q * (x - 0.34), c - 0.12, 0.035, from, to);
    for (let s = from + 1.2; s < to; s += 2.4) { this.put(s, FRAME, block(-q * (x - 0.16), c - 0.14, 0, 0.62, 0.2, 0.07, 0.012), block(q * (x - 0.31), c - 0.23, 0, 0.7, 0.42, 0.09, 0.015)); if (Math.round((s - from) / 2.4) % 3 === 1) this.put(s + 0.9, glow([0xff4a2a, 0x58ff6a, 0xffb02a][mix % 3], 4), block(q * (x - 0.31), c - 0.405, 0, 0.05, 0.02, 0.05, 0)); }
  }

  /** Ribs that stand out from the walls and cross the ceiling. */
  private ribs(d: Deck, from: number, to: number, every: number, coat: Coat, trim: Coat | null, out = 0.22): void {
    const { half: h, floor: f, ceil: c } = d, k = d.id === 'duct' ? 0.42 : 0.5, knee = d.id === 'duct' ? 0.42 : 1.5, low = d.id === 'duct' ? 0.42 : 0.02;
    const shape = (o: number): XY[] => [[-h + o + (low > 0.1 ? k : 0), f + (low > 0.1 ? o : -0.1)], [h - o - (low > 0.1 ? k : 0), f + (low > 0.1 ? o : -0.1)], ...(low > 0.1 ? [[h - o, f + low] as XY] : []), [h - o, c - knee], [h - o - k + 0.02, c - o], [-h + o + k - 0.02, c - o], [-h + o, c - knee], ...(low > 0.1 ? [[-h + o, f + low] as XY] : [])];
    for (let s = from; s <= to; s += every) { this.put(s, coat, arch(cut(h + 0.2, f - 0.4, c + 0.2, 0.05), shape(out), 0.42, 0.04)); if (trim) this.put(s, trim, arch(cut(h + 0.2, f - 0.4, c + 0.2, 0.05), shape(out + 0.02), 0.12, 0.01)); }
  }

  private kennel(d: Deck): void {
    const { half: h, ceil: c } = d;
    this.ribs(d, 3, 22, 4, { ...FRAME, hex: 0x4c453a }, YELLOW);
    for (let s = 5; s < 23; s += 4) { this.put(s, glow(0xffe3b0, 4), block(-1.3, c - 0.06, 0, 0.9, 0.06, 0.22, 0.01), block(1.3, c - 0.06, 0, 0.9, 0.06, 0.22, 0.01)); for (const x of [-1.3, 1.3]) { this.lamp(s, x, c - 0.3, 0xffdba0, 1.5, 3.2); this.halo(s, x, c - 0.1, 2, 0.9, 0xffcf80, 0.22); } }
    this.overhead(d, 0.3, 23.6, 1, 0x554c3c);
    // Racks of drones at rest, two high, on both sides.
    for (let s = 1.2; s < 22; s += 2) for (const q of [-1, 1]) {
      if (s > 9.5 && s < 14.5) continue; // the crew stands here
      this.put(s, BLACK, box(q > 0 ? h - 0.55 : -h, q > 0 ? h : -h + 0.55, 0.1, 0.16, -0.8, 0.8, 0.01), box(q > 0 ? h - 0.55 : -h, q > 0 ? h : -h + 0.55, 1.25, 1.31, -0.8, 0.8, 0.01), ...[-0.8, 0.8].map((z) => block(q * (h - 0.5), 1.2, z, 0.06, 2.3, 0.06, 0.008)));
      this.put(s, FRAME, ...[-0.4, 0.4].flatMap((z) => [0.5, 1.65].map((y) => block(q * (h - 0.28), y, z, 0.34, 0.62, 0.5, 0.05)))); this.put(s, STEEL, ...[-0.4, 0.4].flatMap((z) => [0.5, 1.65].map((y) => block(q * (h - 0.44), y - 0.05, z, 0.05, 0.4, 0.09, 0.01))));
      const lights = [0xffb02a, 0x58ff6a, 0x58ff6a, 0xff4a2a];
      [-0.4, 0.4].forEach((z, i) => [0.5, 1.65].forEach((y, j) => this.put(s, glow(lights[(i + j * 2 + Math.floor(s)) % 4], 4), block(q * (h - 0.455), y + 0.22, z + 0.16, 0.02, 0.05, 0.05, 0.004))));
    }
    for (const q of [-1, 1]) { this.hang(1.6, q * 1.9, 3.1, 1.2, 1.55, 'dog', 0.6, -1); this.hang(12, q * (h - 0.03), 2.15, 1.1, 1.45, 'dog', 0.75); this.beam(YELLOW, q > 0 ? h - 1.12 : -h + 1.06, q > 0 ? h - 1.06 : -h + 1.12, 1.0, 1.06, 9.6, 14.6); this.put(12, YELLOW, ...[-2.3, 0, 2.3].map((z) => block(q * (h - 1.09), 0.5, z, 0.05, 1, 0.05, 0.008))); }
    // The line: squares across the deck, and the lamps over it.
    const line = START + 0.9; for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) this.put(line, { hex: 0xe8e4d8, rough: 0.5, metal: 0 }, block(-2.2 + (i + 0.5) * (4.4 / 12), 0.006, 0.18 - j * 0.36, 4.4 / 12, 0.008, 0.36, 0)); this.put(line, { hex: 0x101112, rough: 0.5, metal: 0 }, block(0, 0.002, 0, 4.4, 0.006, 0.72, 0));
    for (let i = 0; i < 5; i++) { const x = (i - 2) * 1.1; this.put(START - 0.2, { hex: 0xe8e4d8, rough: 0.6, metal: 0 }, block(x, 0.006, 0, 0.8, 0.008, 0.05, 0), block(x - 0.4, 0.006, 0.4, 0.05, 0.008, 0.8, 0), block(x + 0.4, 0.006, 0.4, 0.05, 0.008, 0.8, 0)); }
  }

  private hall(d: Deck): void {
    const { from, to, half: h, ceil: c } = d;
    this.ribs(d, from + 3, to - 2, 4, FRAME, BLUE);
    this.overhead(d, from + 0.4, to - 0.4, 2, 0x4a545b);
    // The blue runner with its gold edges, and a line of light along each wall.
    this.loft({ hex: 0x17305f, rough: 0.9, metal: 0, tile: 'cloth' }, [[-0.95, 0.012], [0.95, 0.012]], from + 0.5, to - 0.5); for (const q of [-1, 1]) { this.loft({ hex: 0xc0943a, rough: 0.7, metal: 0.1, tile: 'cloth' }, [[q * 0.87 - 0.035, 0.018], [q * 0.87 + 0.035, 0.018]], from + 0.5, to - 0.5); this.beam(glow(0x54b4ff, 3), q > 0 ? h - 0.09 : -h + 0.03, q > 0 ? h - 0.03 : -h + 0.09, 0.05, 0.1, from + 0.6, to - 0.6); }
    for (let s = from + 5; s < to; s += 8) { this.put(s, glow(0xe8f4ff, 4), block(0, c - 0.09, 0, 2.2, 0.06, 0.2, 0.01)); this.lamp(s, -0.7, c - 0.3, 0xdcecff, 1.7, 3.6); this.lamp(s, 0.7, c - 0.3, 0xdcecff, 1.7, 3.6); this.halo(s, 0, c - 0.12, 3.6, 1.1, 0x9fcfff, 0.25); }
    const shows: Picture[] = ['map', 'rows', 'bars', 'map2'];
    for (let i = 0, s = from + 5; s < to - 2; s += 4, i++) for (const q of [-1, 1]) {
      const kind = (i * 2 + (q > 0 ? 1 : 0) + Math.floor(i / 3)) % 5, X = (a: number, b: number): [number, number] => (q > 0 ? [h - b, h - a] : [-h + a, -h + b]);
      if (kind === 0) { // a desk of screens
        const [x0, x1] = X(0, 0.42); this.put(s, BLACK, box(x0, x1, 0.02, 0.86, -1.3, 1.3, 0.03)); const [y0, y1] = X(0, 0.1); this.put(s, BLACK, box(y0, y1, 1.15, 2.1, -1.25, 1.25, 0.03));
        for (const [j, z] of [-0.62, 0.62].entries()) { this.hang(s - z, q * (h - 0.12), 1.62, 1.1, 0.74, shows[(i + j) % 4], 1.5); } this.lamp(s, q * (h - 0.6), 1.6, 0xffb860, 0.5, 1.6);
        this.put(s, YELLOW, ...[-0.8, 0, 0.8].map((z) => block(q * (h - 0.425), 0.5, z, 0.012, 0.5, 0.6, 0.004)));
      } else if (kind === 1) { // banner between two pillars of light
        for (const z of [-1.05, 1.05]) { const [x0, x1] = X(0, 0.2); this.put(s, HULL, box(x0, x1, 0.05, 2.6, z - 0.2, z + 0.2, 0.04)); this.put(s, glow(0x8fd0ff, 3), block(q * (h - 0.215), 1.35, z, 0.02, 1.9, 0.05, 0)); this.lamp(s - z, q * (h - 0.5), 1.3, 0xff9a3c, 0.6, 1.5); }
        this.hang(s, q * (h - 0.04), 1.55, 1.25, 1.65, 'dog', 0.8);
      } else if (kind === 2) { // pipes and a locker
        this.pipe(STEEL, q * (h - 0.12), 0.7, 0.06, s - 1.9, s + 1.9); this.pipe(OLIVE, q * (h - 0.14), 0.95, 0.09, s - 1.9, s + 1.9); this.pipe({ ...STEEL, hex: 0xa8431c, metal: 0.2 }, q * (h - 0.1), 1.2, 0.045, s - 1.9, s + 1.9);
        const [x0, x1] = X(0, 0.34); this.put(s, HULL, box(x0, x1, 0.05, 2.1, -1.2, -0.3, 0.03)); this.put(s, YELLOW, block(q * (h - 0.345), 1.7, -0.75, 0.01, 0.08, 0.6, 0.002)); this.put(s, glow(0x5cff7a, 4), block(q * (h - 0.345), 1.4, -0.5, 0.012, 0.05, 0.05, 0));
      } else if (kind === 3) { // shelves
        const [x0, x1] = X(0, 0.42); this.put(s, BLACK, ...[0.2, 0.85, 1.5].map((y) => box(x0, x1, y, y + 0.05, -1.35, 1.35, 0.008)), ...[-1.35, 0, 1.35].map((z) => block(q * (h - 0.4), 1.1, z, 0.05, 2.2, 0.05, 0.006)));
        for (let k = 0; k < 9; k++) { const coat = [YELLOW, OLIVE, FRAME, OLIVE][this.rng.int(4)], hh = 0.3 + this.rng.next() * 0.25; this.put(s, coat, block(q * (h - 0.21), 0.25 + Math.floor(k / 3) * 0.65 + hh / 2, -0.9 + (k % 3) * 0.88 + this.rng.next() * 0.1, 0.34, hh, 0.5 + this.rng.next() * 0.2, 0.03)); }
      } else { const [x0, x1] = X(0, 0.14); this.put(s, HULL, box(x0, x1, 0.4, 2.4, -1.4, 1.4, 0.04)); this.put(s, BLACK, ...[0, 1, 2, 3, 4].map((k) => block(q * (h - 0.15), 0.75 + k * 0.32, 0, 0.02, 0.16, 2.2, 0.01))); this.put(s, glow(0x64c4ff, 2.6), ...[0, 1, 2, 3, 4].map((k) => block(q * (h - 0.162), 0.75 + k * 0.32, 0, 0.004, 0.03, 2, 0))); }
    }
  }

  private mess(d: Deck): void {
    const { from, to, half: h, ceil: c } = d, r = this.rng;
    this.ribs(d, from + 6, to - 4, 6, { ...FRAME, hex: 0x5a4c39 }, { ...YELLOW, hex: 0xa06a1c });
    this.overhead(d, from + 0.4, to - 0.4, 3, 0x6d5c43);
    // Cream and rust tiles down the middle.
    for (let s = from + 1; s < to - 1; s += 0.9) for (let i = 0; i < 6; i++) if ((i + Math.round((s - from - 1) / 0.9)) % 2) this.put(s, { hex: 0xb9a582, rough: 0.35, metal: 0 }, block(-2.25 + i * 0.9, 0.004, 0, 0.88, 0.006, 0.88, 0));
    for (let s = from + 3; s < to - 2; s += 6) for (const q of [-1, 1]) { this.put(s, BLACK, post(q * 2.75, 0, 2.9, c, 0.012, 6), turned([[2.62, 0.3], [2.64, 0.31], [2.82, 0.1], [2.86, 0]], 0, 0, 18).rotateZ(Math.PI / 2).translate(q * 2.75, 0, 0)); this.put(s, glow(0xffc46a, 5), turned([[2.6, 0], [2.6, 0.25], [2.64, 0.25]], 0, 0, 16).rotateZ(Math.PI / 2).translate(q * 2.75, 0, 0)); this.lamp(s, q * 2.6, 2.5, 0xffb760, 2.6, 2.6); this.halo(s, q * 2.75, 2.6, 2, 1.5, 0xffa848, 0.35); }
    // The counter on the left, with pots on it; long tables and benches on the right, and further on on both sides.
    const table = (s: number, q: number) => {
      this.put(s, { hex: 0x9a7b52, rough: 0.5, metal: 0, worn: 0.6 }, block(q * 2.75, 0.76, 0, 0.8, 0.06, 2.9, 0.02), ...[-0.62, 0.62].map((x) => block(q * 2.75 + x, 0.45, 0, 0.26, 0.05, 2.8, 0.016))); this.put(s, FRAME, ...[-1.1, 1.1].flatMap((z) => [block(q * 2.75, 0.37, z, 0.08, 0.74, 0.3, 0.012), block(q * 2.75, 0.4, z, 1.4, 0.06, 0.08, 0.01)]));
      for (let k = 0; k < 6; k++) { if (r.next() < 0.25) continue; const x = q * 2.75 + (k % 2 ? 0.2 : -0.2), z = -1 + Math.floor(k / 2) + (r.next() - 0.5) * 0.3; this.put(s, STEEL, block(x, 0.8, z, 0.3, 0.02, 0.42, 0.006)); this.put(s, { hex: [0xb8542a, 0x7c8c3a, 0xd9b45a][r.int(3)], rough: 0.8, metal: 0 }, block(x - 0.05, 0.825, z - 0.08, 0.15, 0.035, 0.16, 0.012)); this.put(s, { hex: 0xe8e2d2, rough: 0.4, metal: 0 }, post(x + 0.09, z + 0.1, 0.8, 0.9, 0.035, 8)); }
    };
    for (let s = from + 5; s < to - 3; s += 4.2) { table(s, 1); if (s > from + 20) table(s, -1); }
    const bar0 = from + 2.5, bar1 = from + 18; this.beam({ hex: 0x6a563c, rough: 0.55, metal: 0.1 }, -h + 0.9, -h + 1.35, 0, 1.0, bar0, bar1); this.beam(STEEL, -h + 0.85, -h + 1.45, 1.0, 1.06, bar0, bar1); this.beam(STEEL, -h, -h + 0.4, 0, 0.95, bar0, bar1); this.beam(YELLOW, -h + 1.35, -h + 1.37, 0.2, 0.28, bar0, bar1);
    for (let s = bar0 + 0.8; s < bar1 - 0.5; s += 1.5) { const k = r.int(3); if (k) this.put(s, { ...STEEL, hex: k > 1 ? 0xa9aeb0 : 0xa05a2c }, post(-h + 0.22, 0, 0.95, 1.2 + r.next() * 0.25, 0.17 + r.next() * 0.06, 16)); this.put(s, { hex: 0xe8e2d2, rough: 0.4, metal: 0 }, ...[0, 1, 2].map((i) => post(-h + 1.12, -0.3 + i * 0.05, 1.06 + i * 0.03, 1.085 + i * 0.03, 0.13, 12))); }
    this.beam(BLACK, -h + 0.1, -h + 1.0, 2.35, 2.6, bar0, bar1); this.beam(glow(0xffa040, 4), -h + 0.45, -h + 0.55, 2.31, 2.35, bar0, bar1); for (let s = bar0 + 2; s < bar1; s += 4) this.lamp(s, -h + 0.7, 2.1, 0xff9a40, 1.3, 1.9);
    for (let s = from + 8; s < to - 2; s += 8.4) { this.hang(s, h - 0.03, 2.05, 1.2, 1.55, 'eat', 0.85); if (s > from + 20) this.hang(s, -h + 0.03, 2.05, 1.2, 1.55, 'eat', 0.85); }
  }

  private duct(d: Deck): void {
    const { from, to, half: h, floor: f, ceil: c } = d;
    this.ribs(d, from + 2, to - 1, 3, { hex: 0x565b5d, rough: 0.4, metal: 0.7, worn: 0.8 }, null, 0.1);
    for (let i = 0, s = from + 3.5; s < to - 1; s += 6, i++) { const q = i % 2 ? 1 : -1; // grilles with the deck next door shining through
      this.put(s, BLACK, block(q * (h - 0.04), 2.4, 0, 0.08, 0.9, 1.5, 0.02)); this.put(s, glow(0xff6a2c, 2.6), ...[0, 1, 2, 3, 4].map((k) => block(q * (h - 0.085), 2.08 + k * 0.16, 0, 0.012, 0.07, 1.3, 0))); this.lamp(s, q * (h - 0.35), 2.4, 0xff8a3a, 2.2, 1.9); this.halo(s, q * (h - 0.12), 2.4, 1.2, 1.8, 0xff7a24, 0.3); this.lamp(s + 3, 0, c - 0.3, 0x9cc4e8, 0.9, 1.7); this.put(s + 3, glow(0xbfe0ff, 5), block(0, c - 0.03, 0, 0.5, 0.05, 0.16, 0.005)); }
    this.pipe({ hex: 0x2a2c2e, rough: 0.6, metal: 0.3 }, -h + 0.4, f + 0.12, 0.05, from, to); this.pipe({ hex: 0xa8431c, rough: 0.5, metal: 0.2 }, -h + 0.52, f + 0.1, 0.03, from, to); this.hang(from - 1.2, 3.1, 2.3, 1.05, 1.4, 'duct', 0.9, 1);
  }

  private hangar(d: Deck): void {
    const { from, to, half: h, floor: f, ceil: c } = d, skin: Coat = { ...HULL, hex: 0x566069, scale: 2.4 }, dark: Coat = { ...DEEP, hex: 0x2b333a, scale: 2.4 }, open = [from + 12, to - 16] as const, sill = f + 1.1, lintel = c - 2.2;
    this.loft({ hex: 0x596066, rough: 0.36, metal: 0.45, tile: 'floor', scale: 2 }, [[-h, f], [h, f]], from, to); this.loft(dark, [[h - 2, c], [-h + 2, c]], from, to); this.loft(skin, [[-h, c - 2], [-h, f]], from, to); for (const q of [-1, 1]) this.loft(dark, q > 0 ? [[h, c - 2], [h - 2, c]] : [[-h + 2, c], [-h, c - 2]], from, to);
    for (const [a, b] of [[from, open[0]], [open[1], to]]) this.loft(skin, [[h, f], [h, c - 2]], a, b); this.loft(skin, [[h, f], [h, sill]], ...open); this.loft(skin, [[h, lintel], [h, c - 2]], ...open);
    // The bay door: striped edges, blue light all around, and space behind it.
    for (const y of [sill, lintel]) { this.beam(HAZARD, h - 0.25, h + 0.3, y - 0.14, y + 0.14, ...open); this.beam(glow(0x4fb8ff, 6), h - 0.3, h - 0.25, y - 0.05, y + 0.05, ...open); } for (const s of open) { this.put(s, HAZARD, block(h, (sill + lintel) / 2, 0, 0.55, lintel - sill + 0.28, 0.4, 0.03)); this.put(s, glow(0x4fb8ff, 6), block(h - 0.3, (sill + lintel) / 2, 0, 0.05, lintel - sill, 0.08, 0)); }
    for (let s = open[0] + 3; s < open[1]; s += 6) this.lamp(s, h - 0.8, 2, 0x86c4ff, 2.3, 5);
    for (let s = from + 5; s < to - 2; s += 9) { // trusses with lamps under them
      this.put(s, FRAME, block(0, c - 0.5, 0, 2 * h - 3, 0.16, 0.3, 0.03), block(0, c - 1.15, 0, 2 * h - 4, 0.12, 0.24, 0.03), ...Array.from({ length: 11 }, (_, i) => block(0, 0, 0, 0.09, 0.82, 0.1, 0.01).rotateZ(i % 2 ? 0.8 : -0.8).translate(-6 + i * 1.2, c - 0.82, 0)));
      for (const x of [-4.5, 0, 4.5]) { this.put(s, BLACK, block(x, c - 1.3, 0, 1.1, 0.14, 0.5, 0.03)); this.put(s, glow(0xfff0d4, 5), block(x, c - 1.385, 0, 0.95, 0.03, 0.36, 0)); this.lamp(s, x, c - 1.8, 0xffeed2, 2.6, 5.5); this.halo(s, x, c - 1.4, 3.2, 1.8, 0xffe0a8, 0.25); }
      for (const q of [-1, 1]) if (q < 0 || s < open[0] || s > open[1]) this.put(s, FRAME, block(q * (h - 0.2), (f + c) / 2 - 1, 0, 0.42, c - f - 2, 0.6, 0.05)); 
    }
    // Where the Eagles roll: a yellow line on each side, and arrows between them.
    for (const x of [-4.4, 4.4]) this.loft({ hex: 0xc79a14, rough: 0.6, metal: 0, tile: 'plain' }, [[x - 0.09, f + 0.012], [x + 0.09, f + 0.012]], from + 2, to - 2); for (let s = from + 6; s < to - 4; s += 7) this.put(s, { hex: 0xd8d4c6, rough: 0.6, metal: 0 }, ...[-1, 1].map((q) => block(0, 0, 0, 0.3, 0.01, 1.7, 0).rotateY(q * 0.62).translate(q * 0.46, f + 0.01, 0)));
    // Bombs, crates and barrels along the sides.
    const r = this.rng; for (let s = from + 4; s < to - 3; s += 3.4) for (const q of [-1, 1]) {
      if (q < 0 && s > from + 22 && s < from + 44) continue; // an Eagle stands here
      const k = r.int(4), x = q * (h - 1.6 - r.next());
      if (k === 0) { this.put(s, OLIVE, block(x, f + 0.55, 0, 1.3, 1.1, 1.5, 0.05), block(x - 0.1, f + 1.5, 0.1, 1, 0.8, 1.1, 0.05)); this.put(s, YELLOW, block(x, f + 0.55, 0, 1.33, 0.12, 1.53, 0.02)); } else if (k === 1) { this.put(s, FRAME, block(x, f + 0.3, 0, 0.9, 0.1, 2.6, 0.03), ...[-0.9, 0.9].map((z) => block(x, f + 0.42, z, 0.8, 0.2, 0.12, 0.02))); this.put(s, OLIVE, ...[-0.24, 0.24].map((o) => turned([[-1.1, 0], [-1.05, 0.12], [-0.6, 0.21], [0.7, 0.21], [1.05, 0.1], [1.2, 0.1], [1.2, 0]], 0, 0, 16).rotateY(-Math.PI / 2).translate(x + o, f + 0.68, 0))); this.put(s, YELLOW, ...[-0.24, 0.24].map((o) => lies(0.215, -0.62, -0.52, x + o, f + 0.68, 16))); } else if (k === 2) this.put(s, { hex: [0xa8381a, 0x2c5a8c, 0xb58a18][r.int(3)], rough: 0.5, metal: 0.2, worn: 0.8 }, ...[[0, 0], [0.62, 0.15], [0.25, 0.6]].map(([a, b]) => post(x + a - 0.3, b - 0.3, f, f + 0.95, 0.29, 16)));
      else { this.put(s, { ...YELLOW, worn: 1 }, block(x, f + 0.5, 0, 1.1, 0.5, 1.9, 0.08), block(x, f + 0.95, 0.5, 0.95, 0.5, 0.7, 0.06)); this.put(s, BLACK, ...[-0.6, 0.6].flatMap((z) => [-0.5, 0.5].map((a) => turned([[-0.12, 0], [-0.12, 0.28], [0.12, 0.28], [0.12, 0]], 0, 0, 16).translate(x + a, f + 0.28, z)))); this.put(s, glow(0xff9c2a, 6), block(x, f + 1.24, 0.5, 0.16, 0.08, 0.16, 0.02)); }
    }
  }

  private bunks(d: Deck): void {
    const { from, to, half: h, ceil: c } = d, r = this.rng, sheets = [0x7c7f8c, 0x59658c, 0x8c6a5c, 0x6c7a68];
    this.ribs(d, from + 2.6, to - 2, 5, { ...FRAME, hex: 0x3a394c }, null); this.overhead(d, from + 0.4, to - 0.4, 4, 0x47445c);
    for (let s = from + 0.6 + 4.5; s < to; s += 5) { this.put(s, glow(0xb9a8ff, 3), block(0, c - 0.05, 0, 1.3, 0.05, 0.14, 0.01)); this.lamp(s, 0, c - 0.4, 0xb4a4f4, 1.5, 3); this.halo(s, 0, c - 0.1, 2.4, 0.9, 0x9a86ff, 0.22); }
    for (let i = 0, s = from + 5.1; s < to - 1.5; s += 5, i++) for (const q of [-1, 1]) {
      const x = q * (h - 0.42);
      this.put(s, FRAME, ...[0.42, 1.55, 2.62].map((y) => block(x, y - 0.06, 0, 0.84, 0.1, 2.15, 0.02)), ...[-1.1, 1.1].map((z) => block(x, 1.35, z, 0.84, 2.65, 0.07, 0.015)));
      for (const y of [0.42, 1.55]) {
        const coat: Coat = { hex: sheets[r.int(4)], rough: 0.95, metal: 0, tile: 'cloth', worn: 0 }; this.put(s, { hex: 0xb8b4ac, rough: 0.95, metal: 0, tile: 'cloth', worn: 0 }, block(x, y + 0.07, 0, 0.76, 0.14, 2.0, 0.05), block(x, y + 0.18, 0.78, 0.5, 0.12, 0.32, 0.05));
        if (r.next() < 0.7) this.put(s, coat, block(x, y + 0.17, -0.25, 0.78, 0.12, 1.4, 0.05)); if (r.next() < 0.4) this.put(s, coat, new T.CapsuleGeometry(0.2, 1.05, 4, 12).rotateX(Math.PI / 2).scale(1.3, 0.85, 1).translate(x, y + 0.27, -0.2)); // someone who can sleep through this
        this.put(s, glow(0xffb066, 6), block(q * (h - 0.05), y + 0.72, 0.85, 0.05, 0.06, 0.22, 0.01)); this.lamp(s - 0.85, q * (h - 0.35), y + 0.6, 0xff9a4c, 1.25, 1.1); this.halo(s - 0.7, q * (h - 0.2), y + 0.72, 0.9, 0.9, 0xff9040, 0.35);
        if (r.next() < 0.45) this.put(s, { hex: [0x74323a, 0x2e4c7a, 0x5a5a3a][r.int(3)], rough: 1, metal: 0, tile: 'cloth', worn: 0 }, ...Array.from({ length: 5 }, (_, k) => block(q * (h - 0.86) + (k % 2) * 0.03, y + 0.5, -0.95 + k * 0.13, 0.03, 0.96, 0.14, 0.01)));
      }
      this.put(s, STEEL, ...[0, 1, 2, 3, 4].map((k) => block(q * (h - 0.9), 0.4 + k * 0.38, 0.98, 0.03, 0.03, 0.3, 0.005)));
      this.put(s + 1.75, { ...HULL, hex: 0x5a5a72, worn: 0.8 }, block(q * (h - 0.3), 1.05, 0, 0.58, 2.1, 0.62, 0.03)); this.put(s + 1.75, BLACK, block(q * (h - 0.595), 1.62, 0, 0.012, 0.2, 0.3, 0.002)); if (i % 2 === (q > 0 ? 0 : 1)) this.hang(s + 1.75, q * (h - 0.61), 1.05, 0.46, 0.62, 'sleep', 0.7);
    }
    this.loft({ hex: 0x5c2f38, rough: 1, metal: 0, tile: 'cloth' }, [[-0.8, 0.012], [0.8, 0.012]], from + 1, to - 1);
  }

  private reactor(d: Deck): void {
    const { from, to, half: h, floor: f, ceil: c } = d, skin: Coat = { ...HULL, hex: 0x33485c, scale: 1.8 }, dark: Coat = { ...DEEP, hex: 0x1e2c3a, scale: 1.8 }, hole = [from + 9, from + 35] as const;
    this.loft({ hex: 0x38424c, rough: 0.5, metal: 0.5, tile: 'grate' }, [[-h, f], [h, f]], from, to); this.loft(dark, [[h - 1.6, c], [-h + 1.6, c]], from, to); this.loft(skin, [[h, f], [h, c - 1.6]], from, to); for (const [a, b] of [[from, hole[0]], [hole[1], to]]) this.loft(skin, [[-h, c - 1.6], [-h, f]], a, b);
    for (const q of [-1, 1]) this.loft(dark, q > 0 ? [[h, c - 1.6], [h - 1.6, c]] : [[-h + 1.6, c], [-h, c - 1.6]], from, to);
    // The left wall is open to the core, with a rail along the edge.
    for (const y of [f + 0.55, f + 1.05]) this.beam(YELLOW, -h - 0.03, -h + 0.03, y, y + 0.06, ...hole); for (const s of hole) this.put(s, HAZARD, block(-h, (f + c) / 2 - 0.8, 0, 0.5, c - f - 1.6, 0.4, 0.03)); for (let s = hole[0] + 2; s < hole[1]; s += 2) this.put(s, YELLOW, block(-h, f + 0.55, 0, 0.06, 1.1, 0.06, 0.008));
    for (let s = hole[0] + 1.5; s < hole[1]; s += 3) this.lamp(s, -h - 1, 2, 0x5cc8ff, 1.3, 5.5);
    // The coils: rings as wide as the room, with light in them.
    const ring = (r0: number, r1: number, thick: number, bevel = 0.05) => plate(Array.from({ length: 32 }, (_, i) => { const a = (i / 32) * TAU; return { x: Math.cos(a) * r1, y: 1.5 + Math.sin(a) * r1 }; }), thick, 0, bevel, [Array.from({ length: 32 }, (_, i) => { const a = (i / 32) * TAU; return { x: Math.cos(a) * r0, y: 1.5 + Math.sin(a) * r0 }; })]);
    for (let s = from + 6; s < to - 3; s += 7.5) { this.put(s, FRAME, ring(4.75, 5.5, 0.9)); this.put(s, { hex: 0xa85a26, rough: 0.32, metal: 0.9, worn: 0.5 }, ring(4.66, 5.4, 0.5)); this.put(s, glow(0x2a86c8, 1.3), ring(4.62, 4.9, 0.1, 0)); this.put(s, BLACK, ...Array.from({ length: 12 }, (_, i) => block(4.72, 0, 0, 0.34, 0.5, 1.1, 0.04).rotateZ((i / 12) * TAU + 0.26).translate(0, 1.5, 0))); for (const [x, y] of [[0, 5.6], [-3.6, 4], [3.6, 4], [3.8, -1], [-3.8, -1]]) this.lamp(s, x, y, 0x62ccff, 0.42, 2.8); }
    for (const [x, y, r, hex] of [[4.4, 3.4, 0.16, 0x9a4b22], [4.5, 2.9, 0.1, 0x6d767c], [4.55, -1.6, 0.22, 0x46525c], [4.3, -2.2, 0.12, 0xb58a18]] as const) this.pipe({ hex, rough: 0.4, metal: 0.6, worn: 0.5 }, x, y, r, from, to, 10);
    this.beam(glow(0x7fe0ff, 2), h - 0.06, h - 0.02, 0.4, 0.5, from + 1, to - 1); this.beam(glow(0x7fe0ff, 2), h - 0.06, h - 0.02, 0.62, 0.66, from + 1, to - 1);
    for (let s = from + 9.7; s < to - 4; s += 7.5) { this.put(s, BLACK, block(h - 0.3, f + 1.3, 0, 0.6, 2.2, 2.4, 0.06)); this.hang(s, h - 0.62, f + 1.7, 1.5, 0.95, 'bars', 1.4); this.put(s, HAZARD, block(h - 0.31, f + 0.25, 0, 0.62, 0.3, 2.42, 0.02)); }
  }

  private ready(d: Deck): void {
    const { from, half: h, ceil: c } = d;
    this.ribs(d, from + 4, 398, 4, { ...FRAME, hex: 0x4c453a }, { ...YELLOW, hex: 0xb8861a });
    for (let s = from + 6; s < 401; s += 4) { this.put(s, glow(0xfff0cc, 4.5), block(-1.4, c - 0.06, 0, 1.0, 0.06, 0.24, 0.01), block(1.4, c - 0.06, 0, 1.0, 0.06, 0.24, 0.01)); for (const x of [-1.4, 1.4]) { this.lamp(s, x, c - 0.3, 0xffe4b0, 2, 3.3); this.halo(s, x, c - 0.1, 2.2, 1, 0xffd890, 0.25); } }
    this.overhead(d, from + 0.4, 401, 5, 0x5a513f);
    // The finish: squares on the deck and a board overhead.
    this.put(FINISH, { hex: 0x101112, rough: 0.5, metal: 0 }, block(0, 0.002, 0, 2 * h, 0.006, 1.2, 0)); for (let i = 0; i < 16; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) this.put(FINISH, { hex: 0xe8e4d8, rough: 0.5, metal: 0 }, block(-h + (i + 0.5) * ((2 * h) / 16), 0.007, 0.4 - j * 0.4, (2 * h) / 16, 0.008, 0.4, 0));
    this.put(FINISH, BLACK, block(0, 3.72, 0, 2 * h - 0.6, 0.5, 0.12, 0.02), ...[-1, 1].map((q) => block(q * (h - 0.4), 2, 0, 0.16, 4, 0.16, 0.02))); for (let i = 0; i < 24; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) this.put(FINISH, { hex: 0xf0ecdf, rough: 0.5, metal: 0, glow: 0.35 }, block(-2.7 + (i + 0.5) * (5.4 / 24), 3.6 + j * 0.23, 0.065, 5.4 / 24, 0.23, 0.01, 0));
    // Five stands for five backpacks, on a low stage.
    this.put(DOCK, { hex: 0x3a3c3e, rough: 0.45, metal: 0.5, tile: 'tread' }, block(0, 0.1, -0.1, 2 * h - 0.4, 0.2, 2.6, 0.04)); this.put(DOCK, HAZARD, block(0, 0.1, 1.215, 2 * h - 0.38, 0.12, 0.02, 0.004)); for (const x of [-2.3, -1.15, 0, 1.15, 2.3]) { this.put(DOCK, FRAME, block(x, 0.5, -0.02, 0.5, 0.62, 0.36, 0.04)); this.put(DOCK, STEEL, block(x, 0.82, 0, 0.56, 0.04, 0.42, 0.01)); this.put(DOCK, glow(0xffc65a, 4), block(x, 0.62, 0.17, 0.3, 0.03, 0.01, 0)); this.lamp(DOCK - 0.6, x, 2.6, 0xffe6b8, 0.8, 1.7); }
    for (const q of [-1, 1]) { this.hang(from + 8, q * (h - 0.03), 2.2, 1.3, 1.7, 'dog', 0.85); this.hang(from + 16, q * (h - 0.03), 2.2, 1.3, 1.7, 'eat', 0.8); this.beam(YELLOW, q > 0 ? h - 0.96 : -h + 0.9, q > 0 ? h - 0.9 : -h + 0.96, 1.0, 1.06, from + 19, 390); this.put(382, YELLOW, ...[-6, -3, 0, 3, 6].map((z) => block(q * (h - 0.93), 0.5, z, 0.05, 1, 0.05, 0.008))); }
    this.put(401.6, { ...BLUE, hex: 0x14264c, tile: 'cloth', worn: 0, metal: 0, rough: 1 }, block(-2.1, 2.35, 0, 0.9, 3, 0.04, 0), block(2.1, 2.35, 0, 0.9, 3, 0.04, 0)); this.put(401.6, { ...YELLOW, tile: 'cloth', metal: 0, rough: 1, worn: 0 }, ...[-2.45, -1.75, 1.75, 2.45].map((x) => block(x, 2.35, 0.01, 0.07, 3, 0.04, 0)));
    this.hang(401.5, 0, 2.55, 1.95, 2.59, 'dog', 1.15, 1);
  }
}
