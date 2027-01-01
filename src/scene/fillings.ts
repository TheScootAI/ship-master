import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, color, float, mix, normalView, normalWorld, positionGeometry, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LABEL, type Filling, type Shell } from '../game/stash';
import { finish, grime, patches, type Finish } from './gear';

// What can be in a shell that nobody has opened for years: the shell with its label, what flies out, and what stays behind.

export const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
export const bare = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
export const ball = (r: number, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, sides = 14) => bare(new T.SphereGeometry(r, sides, Math.ceil(sides * 0.7)).scale(sx, sy, sz).translate(x, y, z));
export const bend = (points: number[][], r: number, sides = 8, steps = 24) => bare(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), steps, r, sides));
export const plain = (hex: number, rough = 0.9, metal = 0) => new T.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });

/** Wool and spun sugar: strands instead of a skin, an edge that frays, and light that gets through where it is thin. */
export function fluffy(hex: number, strand = 1): T.MeshStandardNodeMaterial {
  const m = new T.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }), p = positionGeometry, look = cameraPosition.sub(positionWorld).normalize(), k = 17 / strand;
  const fine = texture(grime, vec2(p.x.add(p.z.mul(0.6)).mul(k), p.y.sub(p.z.mul(0.5)).mul(k * 0.55))).r.mul(0.5).add(texture(grime, vec2(p.y.sub(p.x.mul(0.4)).mul(k * 1.9), p.z.add(p.x).mul(k * 0.8))).g.mul(0.5));
  const facing = normalWorld.dot(look).abs(), thread = smoothstep(0.3, 0.7, fine);
  m.normalNode = normalView.add(vec3(thread.sub(0.5), fine.sub(0.5).mul(2), 0).mul(0.5)).normalize();
  const own = uniform(new T.Color(hex)); m.colorNode = own.mul(thread.mul(0.35).add(0.75)); m.emissiveNode = own.mul(facing.oneMinus().pow(2).mul(0.12)).mul(thread);
  m.opacityNode = smoothstep(0.02, 0.5, facing).add(thread.sub(0.5).mul(0.9)); m.alphaTest = 0.32;
  return m;
}

const DUST = vec3(0.2, 0.17, 0.13);
/** Years of dust on whatever faces up. `all` is how much there is on the sides too. */
export function dusty(hex: number, how: Finish = {}, all = 0.12): T.MeshStandardNodeMaterial {
  const m = finish(hex, how), p = positionWorld, thick = patches(vec2(p.x.add(p.y.mul(0.3)), p.z.sub(p.y.mul(0.6))).mul(0.8));
  const lies = smoothstep(0.35, 0.85, normalWorld.y).mul(thick.mul(0.35).add(0.62)).add(thick.mul(uniform(all))).clamp(0, 1);
  m.colorNode = mix(m.colorNode as T.Node<'vec3'>, DUST.mul(thick.mul(0.3).add(0.8)), lies);
  m.roughnessNode = mix(m.roughnessNode as T.Node<'float'>, float(1), lies); m.metalnessNode = (m.metalnessNode as T.Node<'float'>).mul(lies.oneMinus());
  return m;
}

// The labels.
const TILE = { w: 512, h: 248 }, ORDER: (Filling | 'gone')[] = ['smoke', 'sheep', 'soup', 'popcorn', 'laundry', 'party', 'candy', 'gone'];
const INK = '#16181a', PAPER = '#ded6bd';

/** The same cloud on every label. */
function cloud(g: CanvasRenderingContext2D, x: number, y: number, s: number, fill = '#fffdf4'): void {
  const lumps = [[-0.95, 0.1, 0.42], [-0.5, -0.24, 0.5], [0.08, -0.42, 0.56], [0.62, -0.16, 0.48], [1, 0.12, 0.4], [0.5, 0.2, 0.42], [0, 0.2, 0.5], [-0.5, 0.2, 0.42]];
  for (const [ink, grow] of [[INK, 0.1], [fill, 0]] as const) { g.fillStyle = ink; g.beginPath(); for (const [a, b, r] of lumps) { g.moveTo(x + (a + r + grow) * s, y + b * s); g.arc(x + a * s, y + b * s, (r + grow) * s, 0, 7); } g.fill(); }
  g.strokeStyle = INK; g.lineWidth = s * 0.075; g.lineCap = 'round';
  for (const [a, b, r, from] of [[-0.5, -0.1, 0.3, 3.5], [0.12, -0.2, 0.36, 3.7], [0.62, 0, 0.26, 4]]) { g.beginPath(); g.arc(x + a * s, y + b * s, r * s, from, from + 1.5); g.stroke(); }
}
function picture(g: CanvasRenderingContext2D, what: Filling | 'gone'): void {
  const { w, h } = TILE, x = w / 2, s = 62, y = 92;
  g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip();
  g.fillStyle = PAPER; g.fillRect(0, 0, w, h);
  g.strokeStyle = INK; g.lineWidth = 7; g.strokeRect(13, 13, w - 26, h - 26); g.fillStyle = '#c42f1f'; g.fillRect(17, 17, 26, h - 34); g.fillRect(w - 43, 17, 26, h - 34);
  g.lineWidth = 9; g.lineJoin = g.lineCap = 'round';
  const line = (...p: number[]) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const solid = (fill: string, ...p: number[]) => { g.fillStyle = fill; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); g.stroke(); };
  if (what === 'smoke') { g.lineWidth = 11; for (const [a, up] of [[-46, 0], [0, 12], [46, 0]]) { g.beginPath(); g.moveTo(x + a, 226); g.bezierCurveTo(x + a - 26, 206, x + a + 26, 186 + up, x + a, 148); g.stroke(); } cloud(g, x, y - 4, s); }
  if (what === 'sheep') {
    g.lineWidth = 17; for (const a of [-44, -14, 28, 58]) line(x + a, 130, x + a, 212);
    cloud(g, x + 8, y + 4, s);
    g.fillStyle = INK; g.beginPath(); g.ellipse(x - 92, 108, 27, 37, 0.2, 0, 7); g.fill(); g.beginPath(); g.ellipse(x - 58, 86, 22, 9, 0.5, 0, 7); g.fill(); g.beginPath(); g.ellipse(x - 122, 84, 20, 8, -0.4, 0, 7); g.fill();
    g.fillStyle = '#fffdf4'; for (const a of [-104, -84]) { g.beginPath(); g.arc(x + a, 100, 6.5, 0, 7); g.fill(); }
  }
  if (what === 'soup') { cloud(g, x, y - 16, s * 0.82); g.lineWidth = 9; g.fillStyle = '#e2701d'; g.beginPath(); g.moveTo(x - 92, 146); g.lineTo(x + 92, 146); g.bezierCurveTo(x + 84, 232, x - 84, 232, x - 92, 146); g.fill(); g.stroke(); g.lineWidth = 15; line(x + 40, 140, x + 128, 82); }
  if (what === 'popcorn') { solid('#fffdf4', x - 70, 116, x + 70, 116, x + 52, 224, x - 52, 224); g.fillStyle = '#c42f1f'; for (const a of [-2, 0, 2]) { g.beginPath(); g.moveTo(x + a * 23 - 11, 120); g.lineTo(x + a * 23 + 11, 120); g.lineTo(x + a * 17 + 8, 220); g.lineTo(x + a * 17 - 8, 220); g.fill(); } cloud(g, x, y - 8, s * 0.84); }
  if (what === 'laundry') {
    solid('#6f9fb8', x - 92, 128, x + 92, 128, x + 72, 222, x - 72, 222);
    cloud(g, x, y - 4, s * 0.9);
    solid('#c42f1f', x + 62, 108, x + 98, 108, x + 98, 168, x + 134, 180, x + 130, 206, x + 82, 200, x + 62, 180); // somebody's sock
    g.lineWidth = 5; for (const [a, b, r] of [[-104, 70, 13], [-124, 108, 8], [112, 52, 11]]) { g.beginPath(); g.arc(x + a, b, r, 0, 7); g.stroke(); }
  }
  if (what === 'party') {
    solid('#e9b91d', x, 226, x - 44, 118, x + 44, 118); line(x - 30, 156, x + 22, 170); line(x - 18, 188, x + 16, 194);
    cloud(g, x, y - 8, s * 0.82);
    for (const [a, b, c] of [[-116, 60, '#c42f1f'], [-128, 124, '#2f6fae'], [-88, 176, '#4a9a3c'], [114, 50, '#2f6fae'], [134, 112, '#e9b91d'], [92, 178, '#c42f1f']] as const) { g.save(); g.translate(x + a, b); g.rotate(a + b); g.fillStyle = c; g.fillRect(-12, -7, 24, 14); g.restore(); }
  }
  if (what === 'candy') { g.lineWidth = 17; line(x, 130, x, 226); cloud(g, x, y - 4, s * 0.96, '#f59ac0'); }
  if (what === 'gone') { g.fillStyle = INK; g.globalAlpha = 0.5; cloud(g, x, y - 8, s * 0.9); g.globalAlpha = 1; }
  // Years of being moved about, and one label that lost.
  for (let i = 0; i < (what === 'gone' ? 420 : 40); i++) {
    const n = i + ORDER.indexOf(what) * 71, long = (what === 'gone' ? 40 : 18) + chance(n) * 80; g.save(); g.translate(chance(n + 0.2) * w, (what === 'gone' ? 0.3 + 0.8 * Math.sqrt(chance(n + 0.4)) : chance(n + 0.4)) * h); g.rotate(-0.35 + chance(n + 0.6) * 0.5);
    g.fillStyle = what === 'gone' ? (chance(n + 0.8) > 0.35 ? '#4d5244' : '#8b8773') : '#8b877355'; g.fillRect(-long / 2, 0, long, 1 + chance(n + 0.9) * (what === 'gone' ? 13 : 3)); g.restore();
  }
  g.restore();
}
let printed: T.CanvasTexture | null = null;
function labels(): T.CanvasTexture {
  if (printed) return printed;
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = TILE.w * 4; c.height = TILE.h * 2;
  ORDER.forEach((what, i) => { g.save(); g.translate((i % 4) * TILE.w, Math.floor(i / 4) * TILE.h); picture(g, what); g.restore(); });
  printed = new T.CanvasTexture(c); printed.colorSpace = T.SRGBColorSpace; printed.anisotropy = 4;
  return printed;
}

/** How thick a shell is, and how far it goes either way from the middle of its label. */
export const SHELL = { r: 0.37, back: -0.84, front: 0.98 };
/** One shell, lying along x with its nose to the right. Its label looks at you. */
export class ShellModel {
  readonly group = new T.Group();
  private mask: T.DataTexture;
  private bytes = new Uint8Array(LABEL.cols * LABEL.rows).fill(255);
  private tile = uniform(new T.Vector2());
  private seen = -1;
  private was: Float32Array | null = null;

  constructor(n: number) {
    const mask = this.mask = new T.DataTexture(this.bytes, LABEL.cols, LABEL.rows, T.RedFormat);
    mask.minFilter = mask.magFilter = T.LinearFilter; mask.needsUpdate = true;
    const { r, back, front } = SHELL, steps = [[back, 0], [back, r * 0.9], [back + 0.03, r * 0.96], [back + 0.05, r * 0.96], [back + 0.06, r * 1.0], [back + 0.13, r * 1.0], [back + 0.14, r * 0.965], [0.64, r * 0.965], [0.7, r * 0.95], [0.78, r * 0.86], [0.86, r * 0.68], [0.92, r * 0.44], [0.93, r * 0.36], [front - 0.02, r * 0.26], [front, r * 0.16], [front, 0]];
    const g = bare(new T.LatheGeometry(steps.map(([x, q]) => new T.Vector2(q, x)), 44).rotateZ(-Math.PI / 2));
    const m = new T.MeshStandardNodeMaterial(), nth = uniform(n), p = positionGeometry, wear = patches(vec2(p.x.mul(0.5), p.y.add(p.z).mul(0.8)).add(nth.mul(0.37))), fine = patches(vec2(p.x.mul(1.9), p.y.sub(p.z).mul(2.3)).add(nth.mul(0.21))), streak = patches(vec2(p.x.mul(0.25), p.y.mul(3.1).add(p.z)).add(nth.mul(0.5))).pow(3);
    const round = p.y.atan(p.z).mul(r), at = vec2(p.x.div(LABEL.w).add(0.5), round.div(LABEL.h).add(0.5)), inside = smoothstep(0.5, 0.49, at.x.sub(0.5).abs()).mul(smoothstep(0.5, 0.485, at.y.sub(0.5).abs())).mul(smoothstep(-0.01, 0.01, p.z));
    const ring = (a: number, b: number) => smoothstep(a - 0.004, a, p.x).mul(smoothstep(b + 0.004, b, p.x));
    const paint = uniform(new T.Color([0x4d5244, 0x565d62, 0x5b4a3c, 0x46525e][n % 4])), copper = ring(back + 0.055, back + 0.135), nose = ring(0.68, 0.76), tip = ring(0.925, 1);
    const off = texture(mask, at).r, dust = mix(wear.mul(0.35).add(0.6).add(fine.mul(0.1)), off, inside).mul(0.985);
    // Where a thumb has been the edge of the dust is torn, not soft.
    const lies = mix(dust, smoothstep(0.3, 0.62, off.add(fine.sub(0.5).mul(0.35))).mul(0.985), inside).clamp(0, 1);
    m.colorNode = Fn(() => {
      const metal = mix(paint, color(0x9aa39c), streak.mul(0.25).add(fine.mul(0.05)));
      const banded = mix(mix(mix(metal, color(0xb8663a), copper), color(0xd3a11c), nose), color(0x8d9294), tip);
      const print = texture(labels(), vec2(at.x.clamp(0.004, 0.996), at.y.clamp(0.008, 0.992)).add(this.tile).mul(vec2(0.25, 0.5))).rgb;
      return mix(mix(banded, print.mul(wear.mul(0.12).add(0.88)), inside), DUST.mul(fine.mul(0.35).add(wear.mul(0.25)).add(0.68)), lies);
    })();
    m.roughnessNode = mix(float(0.42).add(inside.mul(0.25)), float(1), lies); m.metalnessNode = mix(copper.max(tip).mul(0.85).add(0.2).mul(inside.oneMinus()), float(0), lies);
    const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; this.group.add(o);
  }

  show(s: Shell): void {
    const i = ORDER.indexOf(s.worn ? 'gone' : s.filling ?? 'smoke');
    this.tile.value.set(i % 4, 1 - Math.floor(i / 4));
    if (this.seen === s.clean && this.was === s.dust) return;
    this.seen = s.clean; this.was = s.dust;
    for (let k = 0; k < this.bytes.length; k++) this.bytes[k] = s.dust[k] * 255;
    this.mask.needsUpdate = true;
  }
}

// What flies out.
const lump = (n: number, r: number, wide: number, sides = 8) => mergeGeometries(Array.from({ length: n }, (_, i) => ball(r * (0.7 + 0.5 * chance(i)), (chance(i + 0.3) - 0.5) * wide, (chance(i + 0.5) - 0.5) * wide, (chance(i + 0.7) - 0.5) * wide, 1, 1, 1, sides)))!;
/** A flat piece of cloth. Two numbers go to a point, four bend on the way there. */
const cloth = ([[x, y], ...rest]: number[][], deep = 0.022) => {
  const s = new T.Shape().moveTo(x, y); for (const [a, b, c, d] of rest) if (c === undefined) s.lineTo(a, b); else s.quadraticCurveTo(a, b, c, d);
  return bare(new T.ExtrudeGeometry(s, { depth: deep, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 7 }).translate(0, 0, -deep / 2));
};
export const sock = () => cloth([[-0.045, 0.17], [0.045, 0.17], [0.04, 0.08, 0.045, 0.01], [0.055, -0.03, 0.12, -0.045], [0.175, -0.06, 0.165, -0.1], [0.155, -0.13, 0.11, -0.125], [0.03, -0.125, -0.01, -0.11], [-0.06, -0.09, -0.05, -0.02], [-0.04, 0.08, -0.045, 0.17]]);
/** Roomy ones, with two legs. */
export const pants = () => cloth([[-0.15, 0.12], [0, 0.108, 0.15, 0.12], [0.175, 0, 0.2, -0.13], [0.12, -0.155, 0.035, -0.14], [0.03, -0.08, 0, -0.045], [-0.03, -0.08, -0.035, -0.14], [-0.12, -0.155, -0.2, -0.13], [-0.175, 0, -0.15, 0.12]]);
/** What is sewn and printed on them. */
export const hearts = () => [cloth([[-0.153, 0.125], [0, 0.113, 0.153, 0.125], [0.157, 0.098], [0, 0.086, -0.157, 0.098], [-0.153, 0.125]], 0.032),
  ...[[-0.1, 0.04, 1], [0.03, 0.045, 0.85], [0.115, 0.0, 1.05], [-0.045, -0.02, 0.9], [-0.125, -0.075, 1], [0.1, -0.09, 0.9]].map(([x, y, k]) => cloth([[0, -0.02], [-0.032, 0.004, -0.017, 0.018], [-0.006, 0.026, 0, 0.012], [0.006, 0.026, 0.017, 0.018], [0.032, 0.004, 0, -0.02]], 0.028).scale(k, k, 1).translate(x, y, 0))];
interface Spray { of: () => T.BufferGeometry; count: number; inks: number[]; drag: number; falls: number; size: [number, number]; rough?: number; glow?: number; clear?: number }
const SPRAYS: Record<Exclude<Filling, 'smoke'>, Spray[]> = {
  sheep: [{ of: () => lump(5, 0.05, 0.09), count: 60, inks: [0xf3efe2, 0xe4dfcf], drag: 3.4, falls: 1.6, size: [0.5, 1.2] }],
  soup: [{ of: () => ball(0.05, 0, 0, 0, 1, 1, 1, 8), count: 120, inks: [0xdb5a14, 0xe8761c, 0xc4440e], drag: 1.3, falls: 9, size: [0.4, 1.5], rough: 0.25 }, { of: () => bend([[-0.12, 0, 0], [-0.05, 0.05, 0.03], [0.03, -0.04, -0.02], [0.12, 0.03, 0.02]], 0.012, 6, 14), count: 26, inks: [0xf2d98a], drag: 1.6, falls: 8, size: [0.9, 1.5], rough: 0.4 }],
  popcorn: [{ of: () => lump(5, 0.032, 0.06), count: 170, inks: [0xe8dab2, 0xe6c98a, 0xd9b458], drag: 1.7, falls: 6.5, size: [0.55, 1.05] }],
  laundry: [{ of: sock, count: 12, inks: [0xc42f1f, 0x3f6f9e, 0xe9b91d, 0x5c8a4a], drag: 2.1, falls: 5, size: [1, 1.4] }, { of: pants, count: 7, inks: [0xf0ece0, 0xe7a7b8, 0x9fc3d6], drag: 2.5, falls: 4, size: [1, 1.3] }, { of: () => ball(0.06, 0, 0, 0, 1, 1, 1, 12), count: 34, inks: [0xdff3ff, 0xffffff], drag: 3.2, falls: -0.35, size: [0.25, 0.95], rough: 0.04, clear: 0.34 }],
  party: [{ of: () => bare(new T.PlaneGeometry(0.07, 0.045)), count: 230, inks: [0xe8402a, 0x2f7fd0, 0xf0c42a, 0x4cb048, 0xe667a8, 0xffffff], drag: 3, falls: 2.1, size: [0.8, 1.5], glow: 0.35 }, { of: () => bend([[-0.2, 0, 0], [-0.1, 0.05, 0.04], [0, -0.03, -0.03], [0.1, 0.05, 0.03], [0.2, 0, 0]], 0.01, 5, 18), count: 16, inks: [0xf0c42a, 0xe667a8, 0x2f7fd0], drag: 2.6, falls: 2.2, size: [1, 1.7], glow: 0.35 }],
  candy: [{ of: () => lump(9, 0.058, 0.13, 14), count: 66, inks: [0xf79cc4, 0xffb8d6, 0xee7fb2], drag: 3.1, falls: 1.8, size: [0.5, 1.3] }],
};

/** Everything that comes out of one kind of shell, out of the open gun and all over the room. */
export class Spill {
  private lots: { mesh: T.InstancedMesh; how: Spray }[];
  constructor(what: Exclude<Filling, 'smoke'>, readonly from: T.Vector3) {
    this.lots = SPRAYS[what].map((how) => {
      const m = what === 'candy' ? fluffy(0xffffff) : new T.MeshStandardMaterial({ roughness: how.rough ?? 0.85, side: T.DoubleSide }), mesh = new T.InstancedMesh(how.of(), m, how.count);
      if (how.clear) { m.transparent = true; m.opacity = how.clear; m.depthWrite = false; }
      if (how.glow && 'emissive' in m) { m.emissive.set(0xffffff); m.emissiveIntensity = how.glow * 0.25; }
      for (let i = 0; i < how.count; i++) mesh.setColorAt(i, new T.Color(how.inks[i % how.inks.length]));
      mesh.frustumCulled = false; mesh.castShadow = !how.clear; mesh.visible = false;
      return { mesh, how };
    });
  }
  get meshes(): T.InstancedMesh[] { return this.lots.map((l) => l.mesh); }
  /** `age` seconds after it went off. */
  pose(age: number, desk: number): void {
    const m = new T.Matrix4(), at = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(), axis = new T.Vector3();
    for (const [l, { mesh, how }] of this.lots.entries()) {
      mesh.visible = age >= 0 && age < 6.5;
      if (!mesh.visible) continue;
      for (let i = 0; i < how.count; i++) {
        const r = (k: number) => chance(i * 3.71 + k * 17.3 + l * 91), late = r(0) * 0.22, t = Math.max(0, age - late), slow = (1 - Math.exp(-how.drag * t)) / how.drag;
        const push = (how.drag * 0.62 + 1.4) * (0.35 + 0.85 * r(1));
        const vx = -push * (0.25 + 1.05 * r(2)), vy = push * (0.1 + 1.25 * r(3)), vz = push * (r(4) - 0.72) * 1.25;
        at.set(this.from.x + vx * slow, this.from.y + vy * slow - how.falls * (t - slow) / how.drag * 1.2, this.from.z + vz * slow);
        if (how.falls > 0) at.x += 0.07 * Math.sin(t * 5 + i) * Math.min(1, t);
        const floor = at.z > 0.1 && at.z < 1.25 && Math.abs(at.x) < 1.6 ? desk + 0.012 : -1;
        const lies = how.falls > 0 && at.y < floor; if (lies) at.y = floor;
        q.setFromAxisAngle(axis.set(r(5) - 0.5, r(6) - 0.5, r(7) - 0.5).normalize(), lies ? i : i + t * (4 + 9 * r(8)));
        s.setScalar((how.size[0] + (how.size[1] - how.size[0]) * r(9)) * Math.min(1, t * 14) * Math.max(0, Math.min(1, (6.4 - age) * 1.2)) * (at.y < -0.9 ? 0 : 1));
        mesh.setMatrixAt(i, m.compose(at, q, s));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/** It was in there the whole time, and it is not impressed. Feet at zero, looking at you. */
export class Sheep {
  readonly group = new T.Group();
  private head = new T.Group();
  private lids: T.Mesh;
  private jaw: T.Mesh;
  constructor() {
    const wool = fluffy(0xf4eedd), face = plain(0x241f1d, 0.8), white = plain(0xf6f3ea, 0.35), ink = plain(0x0d0b0a, 0.3), put = (to: T.Object3D, m: T.Material, ...g: T.BufferGeometry[]) => { const o = new T.Mesh(mergeGeometries(g)!, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const curls = Array.from({ length: 90 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 90, a = i * 2.39996, r = Math.sqrt(1 - y * y); return ball(0.05 + 0.025 * chance(i), Math.cos(a) * r * 0.2, 0.36 + y * 0.165, Math.sin(a) * r * 0.27 - 0.08, 1, 1, 1, 9); });
    put(this.group, wool, ball(0.2, 0, 0.36, -0.08, 0.98, 0.82, 1.3), ...curls);
    put(this.group, face, ...[[-0.11, 0.1], [0.11, 0.1], [-0.11, -0.24], [0.11, -0.24]].map(([x, z]) => bare(new T.CylinderGeometry(0.03, 0.026, 0.26, 10).translate(x, 0.13, z))));
    const { head } = this;
    head.position.set(0, 0.47, 0.22);
    put(head, face, ball(0.092, 0, 0, 0.03, 0.88, 1.2, 1.15), ball(0.066, 0, -0.06, 0.09, 0.95, 0.8, 1), ...[-1, 1].map((s) => ball(0.055, s * 0.12, 0.03, -0.01, 1.15, 0.42, 0.6)));
    put(head, wool, ...Array.from({ length: 11 }, (_, i) => ball(0.042, 0.075 * Math.cos(i * 2.4) * (i % 3) * 0.5, 0.105 + 0.012 * (i % 2), 0.02 + 0.06 * Math.sin(i * 2.4) * (i % 3) * 0.5, 1, 1, 1, 8)));
    put(head, white, ball(0.026, -0.042, 0.03, 0.112), ball(0.026, 0.042, 0.03, 0.112));
    put(head, ink, ...[-1, 1].map((s) => ball(0.012, s * 0.04, 0.028, 0.133, 1.5, 0.75, 0.5)), ball(0.011, -0.02, -0.05, 0.152, 1, 0.7, 0.6), ball(0.011, 0.02, -0.05, 0.152, 1, 0.7, 0.6));
    this.lids = put(head, face, ball(0.0275, -0.042, 0.034, 0.112), ball(0.0275, 0.042, 0.034, 0.112));
    this.jaw = put(head, face, ball(0.045, 0, -0.095, 0.085, 1, 0.55, 1));
    this.group.add(head);
  }
  /** It chews, and looks at whoever is talking. */
  pose(t: number, still: boolean): void {
    if (still) t = 1;
    this.head.rotation.set(0.05 * Math.sin(t * 0.9), 0.35 * Math.sin(t * 0.7) + 0.1, 0.08 * Math.sin(t * 0.5));
    this.jaw.position.x = 0.012 * Math.sin(t * 7); this.jaw.position.y = 0.008 * Math.cos(t * 7);
    this.lids.visible = t % 2.7 < 0.13;
  }
}

/** A cobweb: spokes and the threads between them, a little more torn every time. */
export function cobweb(seed: number): T.CanvasTexture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, S = 256, m = S / 2;
  c.width = c.height = S; g.clearRect(0, 0, S, S);
  const r = (k: number) => chance(seed * 13.7 + k), n = 11, at = Array.from({ length: n }, (_, i) => ({ a: ((i + 0.55 * (r(i) - 0.5)) / n) * Math.PI * 2, l: 0.72 + 0.28 * r(i + 40) }));
  const haze = g.createRadialGradient(m, m, 0, m, m, m); haze.addColorStop(0, '#ffffff40'); haze.addColorStop(0.45, '#ffffff14'); haze.addColorStop(0.8, '#ffffff00'); g.fillStyle = haze; g.fillRect(0, 0, S, S);
  g.strokeStyle = '#ffffff'; g.lineCap = 'round';
  g.lineWidth = 2; for (const s of at) { g.beginPath(); g.moveTo(m, m); g.lineTo(m + Math.cos(s.a) * s.l * m, m + Math.sin(s.a) * s.l * m); g.stroke(); }
  for (let k = 1; k <= 8; k++) for (let i = 0; i < n; i++) {
    if (r(k * 31 + i) > 0.9) continue;
    const p = at[i], q = at[(i + 1) % n], f = k / 8.6, x = (s: typeof p) => m + Math.cos(s.a) * s.l * m * f, y = (s: typeof p) => m + Math.sin(s.a) * s.l * m * f;
    g.lineWidth = 1 + 0.8 * r(k + i * 7); g.beginPath(); g.moveTo(x(p), y(p)); g.quadraticCurveTo(m + ((x(p) + x(q)) / 2 - m) * 0.84, m + ((y(p) + y(q)) / 2 - m) * 0.84, x(q), y(q)); g.stroke();
  }
  for (let i = 0; i < 26; i++) { g.fillStyle = '#ffffffcc'; g.beginPath(); g.arc(m + (r(i + 200) - 0.5) * S * 0.8, m + (r(i + 300) - 0.5) * S * 0.8, 1 + 2.4 * r(i + 400), 0, 7); g.fill(); }
  const t = new T.CanvasTexture(c); t.anisotropy = 4;
  return t;
}

/** Soft little clouds of dust, or anything else that puffs. */
export class Puffs {
  readonly mesh: T.InstancedMesh;
  private ink: T.InstancedBufferAttribute;
  private live: { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; life: number; age: number; ink: [number, number, number, number]; turn: number }[] = [];
  constructor(readonly most = 90) {
    const plane = new T.PlaneGeometry(1, 1), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    this.ink = new T.InstancedBufferAttribute(new Float32Array(most * 4), 4); plane.setAttribute('ink', this.ink);
    this.mesh = new T.InstancedMesh(plane, m, most);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.count = 0;
    this.paint(m);
  }
  private paint(m: T.MeshBasicNodeMaterial): void {
    const q = uv().sub(0.5).mul(2), ink = attribute<'vec4'>('ink', 'vec4'), curl = patches(q.mul(0.33).add(ink.a.mul(0.2)).add(ink.r)).mul(0.6).add(patches(q.mul(0.9).sub(ink.a.mul(0.3))).mul(0.4));
    m.colorNode = ink.rgb.mul(curl.mul(0.6).add(0.6)).mul(q.y.mul(0.18).add(0.95));
    m.opacityNode = smoothstep(1, 0.15, q.length().add(curl.oneMinus().mul(0.5))).mul(ink.a);
  }
  add(x: number, y: number, z: number, vx: number, vy: number, size: number, life: number, ink: [number, number, number, number], vz = 0): void {
    if (this.live.length >= this.most) this.live.shift();
    this.live.push({ x, y, z, vx, vy, vz, size, life, age: 0, ink, turn: Math.random() * 6 });
  }
  clear(): void { this.live = []; this.mesh.count = 0; }
  /** They face straight ahead, or whichever way `facing` is turned. */
  update(dt: number, facing?: T.Quaternion): void {
    if (!this.live.length) { this.mesh.count = 0; return; }
    const m = new T.Matrix4(), q = new T.Quaternion(), z = new T.Vector3(0, 0, 1), s = new T.Vector3(), at = new T.Vector3();
    this.live = this.live.filter((p) => (p.age += dt) < p.life);
    this.live.sort((a, b) => a.z - b.z);
    this.live.forEach((p, i) => {
      const k = p.age / p.life, slow = (1 - Math.exp(-2.6 * p.age)) / 2.6;
      at.set(p.x + p.vx * slow, p.y + p.vy * slow + 0.03 * p.age, p.z + p.vz * slow + p.vz * slow); q.setFromAxisAngle(z, p.turn + p.age * 0.3); if (facing) q.premultiply(facing);
      this.mesh.setMatrixAt(i, m.compose(at, q, s.setScalar(p.size * (0.45 + 1.1 * Math.sqrt(k)))));
      this.ink.setXYZW(i, p.ink[0], p.ink[1], p.ink[2], p.ink[3] * Math.min(1, k * 12) * (1 - k) ** 1.3);
    });
    this.mesh.count = this.live.length;
    this.mesh.instanceMatrix.needsUpdate = this.ink.needsUpdate = true;
  }
}
