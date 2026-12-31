import * as T from 'three/webgpu';
import { Fn, attribute, float, mix, normalView, positionViewDirection, smoothstep, texture, vec3 } from 'three/tsl';
import { Rng } from '../game/rng';
import { embossed } from './contact';

// Whole rooms in one draw call: every piece brings its own color, shine and pattern along in its corners.

export type Tile = 'plain' | 'floor' | 'grate' | 'wall' | 'ribs' | 'tread' | 'hazard' | 'cloth' | 'snow' | 'city';
const TILES: Tile[] = ['plain', 'floor', 'grate', 'wall', 'ribs', 'tread', 'hazard', 'cloth', 'snow', 'city'];
export interface Coat { hex: number; rough?: number; metal?: number; /** How brightly it shines by itself. */ glow?: number; tile?: Tile; /** How big the pattern is, 1 for two meters. */ scale?: number; /** How far the paint is rubbed off its edges. */ worn?: number }
/** How many meters one pattern covers. */
const COVERS = 2, N = 512;
/** The brightest a lamp and a lit corner can be: they are kept in one byte each. */
const GLOW = 12, LIT = 4;

/** All patterns in one stack. Red: how light it is, 128 is as painted. Green: how rough. Blue: where the second color goes. */
function patterns(): T.DataArrayTexture {
  const data = new Uint8Array(N * N * 4 * TILES.length), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
  c.width = c.height = N;
  const ink = (light: number, rough = 128, second = 0) => `rgb(${light},${rough},${second})`;
  TILES.forEach((tile, layer) => {
    const r = new Rng(91 + layer * 7), smudge = (n: number, most: number) => { for (let i = 0; i < n; i++) { const x = r.next() * N, y = r.next() * N, s = 14 + r.next() * most, v = r.next() > 0.5 ? 190 : 50; for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { if (x + dx < -s || x + dx > N + s || y + dy < -s || y + dy > N + s) continue; const f = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, s); f.addColorStop(0, `rgba(${v},${255 - v},0,.085)`); f.addColorStop(1, `rgba(${v},${255 - v},0,0)`); g.fillStyle = f; g.fillRect(x + dx - s, y + dy - s, 2 * s, 2 * s); } } };
    const scratch = (n: number, long: number) => { for (let i = 0; i < n; i++) { const v = r.next() > 0.6 ? 215 : 40; g.strokeStyle = `rgba(${v},90,0,${0.08 + r.next() * 0.2})`; g.lineWidth = 0.6 + r.next(); const x = r.next() * N, y = r.next() * N, a = r.next() * 6.28, l = r.next() * long; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } };
    const panel = (x: number, y: number, w: number, h: number, cut: number, light = 128, seam = 5) => {
      g.beginPath(); g.moveTo(x + cut, y); g.lineTo(x + w - cut, y); g.lineTo(x + w, y + cut); g.lineTo(x + w, y + h - cut); g.lineTo(x + w - cut, y + h); g.lineTo(x + cut, y + h); g.lineTo(x, y + h - cut); g.lineTo(x, y + cut); g.closePath();
      g.fillStyle = ink(light, 124); g.fill();
      g.save(); g.clip(); g.lineWidth = seam; g.strokeStyle = 'rgba(205,90,0,.55)'; g.strokeRect(x + seam * 0.8, y + seam * 0.8, w, h); g.strokeStyle = 'rgba(40,150,0,.5)'; g.strokeRect(x - seam * 0.8, y - seam * 0.8, w, h); g.restore();
    };
    const bolt = (x: number, y: number, q = 4) => { g.fillStyle = ink(38, 200); g.beginPath(); g.arc(x + 1, y + 1, q + 1.5, 0, 7); g.fill(); g.fillStyle = ink(170, 80); g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); g.fillStyle = ink(105, 120); g.beginPath(); g.arc(x + 0.8, y + 0.8, q * 0.6, 0, 7); g.fill(); };
    g.globalAlpha = 1; g.fillStyle = ink(tile === 'floor' || tile === 'wall' ? 26 : 128, 128); g.fillRect(0, 0, N, N);
    if (tile === 'floor') {
      for (const [x, y, w, h, v] of [[3, 3, 250, 506, 134], [259, 3, 250, 250, 118], [259, 259, 250, 250, 140]]) { panel(x, y, w, h, 16, v); for (const [a, b] of [[20, 20], [w - 20, 20], [20, h - 20], [w - 20, h - 20]]) bolt(x + a, y + b); }
      for (let i = 0; i < 9; i++) { g.fillStyle = ink(60, 200); g.fillRect(300, 300 + i * 18, 168, 7); g.fillStyle = 'rgba(200,90,0,.6)'; g.fillRect(300, 307 + i * 18, 168, 2); }
      g.fillStyle = ink(190, 150, 0); g.font = '700 34px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; g.globalAlpha = 0.34; g.fillText('C-07', 38, 82); g.globalAlpha = 1;
    } else if (tile === 'wall') {
      for (const [x, y, w, h, v] of [[3, 3, 336, 300, 132], [345, 3, 164, 146, 120], [345, 155, 164, 148, 138], [3, 309, 164, 200, 122], [173, 309, 336, 200, 134]]) { panel(x, y, w, h, 13, v, 4); for (const [a, b] of [[15, 15], [w - 15, 15], [15, h - 15], [w - 15, h - 15]]) bolt(x + a, y + b, 3); }
      for (let i = 0; i < 6; i++) { g.fillStyle = ink(44, 210); g.fillRect(372, 180 + i * 17, 110, 8); g.fillStyle = 'rgba(210,90,0,.6)'; g.fillRect(372, 188 + i * 17, 110, 2); }
      g.strokeStyle = ink(62, 180); g.lineWidth = 4; g.strokeRect(210, 350, 262, 118); g.strokeStyle = 'rgba(200,90,0,.5)'; g.lineWidth = 2; g.strokeRect(214, 354, 262, 118);
      g.fillStyle = ink(175, 140); g.globalAlpha = 0.5; g.fillRect(28, 252, 90, 9); g.fillRect(28, 267, 56, 5); g.globalAlpha = 1;
    } else if (tile === 'grate') {
      g.fillStyle = ink(14, 220); g.fillRect(0, 0, N, N);
      for (let i = 0; i < 16; i++) { g.fillStyle = ink(120, 110); g.fillRect(0, i * 32, N, 11); g.fillStyle = 'rgba(225,60,0,.8)'; g.fillRect(0, i * 32, N, 3); }
      for (let i = 0; i < 8; i++) { g.fillStyle = ink(105, 120); g.fillRect(i * 64, 0, 10, N); g.fillStyle = 'rgba(215,60,0,.7)'; g.fillRect(i * 64, 0, 2.5, N); }
      g.fillStyle = ink(132, 120); g.fillRect(0, 0, N, 20); g.fillRect(0, 0, 20, N);
    } else if (tile === 'ribs') {
      for (let i = 0; i < 16; i++) { const f = g.createLinearGradient(0, i * 32, 0, i * 32 + 32); for (const [k, v] of [[0, 45], [0.1, 150], [0.35, 165], [0.6, 118], [0.75, 60], [1, 45]]) f.addColorStop(k, ink(v, 130)); g.fillStyle = f; g.fillRect(0, i * 32, N, 32); }
      for (const x of [0, 256]) { g.fillStyle = ink(96, 140); g.fillRect(x, 0, 22, N); g.fillStyle = 'rgba(210,80,0,.5)'; g.fillRect(x + 20, 0, 3, N); for (let i = 0; i < 8; i++) bolt(x + 11, 32 + i * 64, 4); }
    } else if (tile === 'tread') {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.save(); g.translate(x * 32 + 16, y * 32 + 16); g.rotate((x + y) % 2 ? 0.785 : -0.785); g.fillStyle = 'rgba(45,190,0,.8)'; g.beginPath(); g.ellipse(1.5, 1.5, 13, 4.4, 0, 0, 7); g.fill(); g.fillStyle = ink(182, 80); g.beginPath(); g.ellipse(0, 0, 12, 3.6, 0, 0, 7); g.fill(); g.restore(); }
    } else if (tile === 'hazard') {
      for (let x = -N; x < 2 * N; x += 128) { g.fillStyle = ink(128, 140, 255); g.beginPath(); g.moveTo(x, N); g.lineTo(x + 64, N); g.lineTo(x + 64 + N, 0); g.lineTo(x + N, 0); g.fill(); }
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r.next() > 0.5 ? 150 : 60},150,0,.6)`; g.fillRect(r.next() * N, r.next() * N, 1 + r.next() * 9, 1 + r.next() * 5); }
    } else if (tile === 'cloth') {
      for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x += 4) { const v = 112 + r.next() * 26 + ((x + y) % 8 ? 0 : 14); g.fillStyle = ink(v, 235); g.fillRect(x, y, 4, 4); }
    }
    if (tile === 'city') { // camouflage for streets: round patches in three grays, some of them run together
      for (const [n, v, big] of [[26, 78, 0.9], [22, 52, 0.8], [18, 146, 0.65]]) for (let i = 0; i < n; i++) {
        let x = r.next() * N, y = r.next() * N; g.fillStyle = ink(v, 235);
        for (let k = 0; k < 5; k++) { const d = (17 + r.next() * 19) * big, a = r.next() * 6.28; for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.beginPath(); g.ellipse(x + dx, y + dy, d * 1.25, d * 0.85, a, 0, 6.29); g.fill(); } x += Math.cos(a) * d * 1.2; y += Math.sin(a) * d * 0.9; }
      }
    }
    if (tile === 'snow') { // camouflage for the cold: gray and dark streaks on white cloth, all leaning the same way
      for (const [n, v, big] of [[30, 84, 1], [17, 58, 0.85], [16, 128, 0.6]]) for (let i = 0; i < n; i++) {
        const x = r.next() * N, y = r.next() * N, long = (50 + r.next() * 62) * big, wide = long * (0.2 + r.next() * 0.16), lean = -0.5 + r.next() * 0.35, edge = Array.from({ length: 11 }, () => 0.62 + r.next() * 0.6);
        for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.save(); g.translate(x + dx, y + dy); g.rotate(lean); g.beginPath(); edge.forEach((e, k) => { const a = (k / 11) * Math.PI * 2; g.lineTo(Math.cos(a) * long * e, Math.sin(a) * wide * e); }); g.closePath(); g.fillStyle = ink(v, 235); g.fill(); g.restore(); }
      }
      for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x += 4) { g.fillStyle = `rgba(${(x + y) % 8 ? 0 : 160},235,0,${0.05 + r.next() * 0.08})`; g.fillRect(x, y, 4, 4); }
    } else if (tile !== 'cloth') { smudge(46, 90); scratch(tile === 'plain' ? 50 : 90, tile === 'tread' ? 14 : 60); }
    const px = g.getImageData(0, 0, N, N).data;
    data.set(px, layer * N * N * 4);
  });
  const t = new T.DataArrayTexture(data, N, N, TILES.length);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 4;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
let stack: T.DataArrayTexture | null = null;

/** What a batch is painted with. With `baked`, the light of the room's own lamps is in its corners too. */
export function coating(baked: boolean, seeThrough = false, relief: T.Node<'float'> | number = 0.011): T.MeshStandardNodeMaterial {
  stack ??= patterns();
  const m = new T.MeshStandardNodeMaterial({ side: seeThrough ? T.DoubleSide : T.FrontSide });
  const own = attribute('hue', 'vec4') as unknown as T.Node<'vec4'>, hue = own.rgb.mul(own.rgb), wear = own.w, surf = attribute('surf', 'vec4') as unknown as T.Node<'vec4'>, at = attribute('across', 'vec2') as unknown as T.Node<'vec2'>;
  const map = texture(stack, at).depth(surf.w.mul(255).add(0.5).floor().toInt() as never) as unknown as T.Node<'vec4'>, grime = texture(stack, at.mul(2.7).add(0.37)).depth(0 as never) as unknown as T.Node<'vec4'>;
  const rubbed = smoothstep(0.42, 0.6, wear.mul(0.7).add(grime.r.sub(0.5).mul(1.6)).add(wear.mul(0.18)));
  const paint = Fn(() => mix(mix(hue, vec3(0.62, 0.4, 0.03), map.b).mul(map.r.mul(2).pow(1.35)).mul(grime.r.sub(0.5).mul(0.7).add(1)), vec3(0.42, 0.44, 0.45), rubbed.mul(0.75)))().toVar();
  m.colorNode = paint;
  const polish = texture(stack, at.mul(0.31).add(0.11)).depth(0 as never) as unknown as T.Node<'vec4'>; // where boots and mops have been
  m.roughnessNode = surf.x.mul(map.g.add(0.5)).mul(smoothstep(0.47, 0.54, polish.r).mul(0.5).add(0.6)).sub(rubbed.mul(0.15)).clamp(0.12, 1);
  m.metalnessNode = surf.y.add(rubbed.mul(0.4)).clamp(0, 1);
  m.normalNode = embossed(map.r.mul(surf.w.mul(255).greaterThan(TILES.indexOf('snow') - 0.5).select(0.1, 1)).add(grime.r.mul(0.25)) as unknown as T.Node<'float'>, relief as number); // seams, bolts and slots catch the lamps
  const self = hue.mul(surf.z.mul(GLOW));
  if (baked) {
    const low = attribute('lit', 'vec4') as unknown as T.Node<'vec4'>, lit = low.rgb.mul(low.rgb).mul(LIT);
    // Metal has no color of its own in soft light, but it does pick up what is around it, most of all at a slant.
    const slant = float(1).sub(normalView.dot(positionViewDirection).clamp(0, 1)).pow(4).mul(float(1).sub(surf.x)).mul(0.6);
    m.emissiveNode = self.add(lit.mul(paint.add(slant.mul(0.5))));
  } else m.emissiveNode = self;
  return m;
}

const tint = new T.Color();
/** Gathers pieces and makes one shape out of them. */
export class Batch {
  private at: number[] = []; private normals: number[] = []; private hue: number[] = []; private surf: number[] = []; private wear: number[] = []; private across: number[] = [];
  get empty(): boolean { return !this.at.length; }
  add(coat: Coat, ...pieces: T.BufferGeometry[]): this {
    const { hex, rough = 0.6, metal = 0.2, glow = 0, tile = 'plain', worn = 0.6, scale = 1 } = coat, layer = TILES.indexOf(tile), span = COVERS * scale, c = tint.setHex(hex);
    for (const piece of pieces) {
      const g = piece.index ? piece.toNonIndexed() : piece, p = g.attributes.position;
      if (!g.attributes.normal) g.computeVertexNormals();
      const n = g.attributes.normal;
      for (let i = 0; i < p.count; i += 3) {
        // Which way this triangle faces decides how the pattern lies on it.
        const ax = p.getX(i + 1) - p.getX(i), ay = p.getY(i + 1) - p.getY(i), az = p.getZ(i + 1) - p.getZ(i), bx = p.getX(i + 2) - p.getX(i), by = p.getY(i + 2) - p.getY(i), bz = p.getZ(i + 2) - p.getZ(i);
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, size = Math.hypot(nx, ny, nz), fx = Math.abs(nx), fy = Math.abs(ny), fz = Math.abs(nz);
        if (size < 1e-10) continue;
        // Bevels are thin, flat and lean, and that is where the paint goes first. Round things are not flat.
        const thin = size / Math.max(Math.hypot(ax, ay, az), Math.hypot(bx, by, bz), Math.hypot(ax - bx, ay - by, az - bz)), bevel = thin < 0.07 && 1 - Math.max(fx, fy, fz) / size > 0.12 && [0, 1, 2].every((k) => (n.getX(i + k) * nx + n.getY(i + k) * ny + n.getZ(i + k) * nz) / size > 0.9995);
        for (let k = i; k < i + 3; k++) {
          const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
          this.at.push(x, y, z); this.normals.push(n.getX(k), n.getY(k), n.getZ(k)); this.hue.push(c.r, c.g, c.b); this.surf.push(rough, metal, glow, layer);
          this.wear.push(bevel ? worn : 0);
          if (fy >= fx && fy >= fz) this.across.push(x / span, z / span); else if (fx >= fz) this.across.push(z / span, y / span); else this.across.push(x / span, y / span);
        }
      }
    }
    return this;
  }
  /** `bend` moves each corner to where it belongs in the ship, and `light` says how much light gets there. */
  build(bend?: (p: T.Vector3, n: T.Vector3) => void, light?: (p: T.Vector3, n: T.Vector3, out: T.Color) => void): T.BufferGeometry {
    const g = new T.BufferGeometry(), count = this.at.length / 3, p = new T.Vector3(), n = new T.Vector3(), c = new T.Color(), at = new Float32Array(this.at), normals = new Int8Array(count * 4), lit = light ? new Uint8Array(count * 4) : null;
    const small = (v: number) => Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 255); // dark colors need the finer steps
    for (let i = 0; i < count; i++) {
      p.fromArray(at, i * 3); n.fromArray(this.normals, i * 3);
      if (light) { light(p, n, c); const k = i * 4; lit![k] = small(c.r / LIT); lit![k + 1] = small(c.g / LIT); lit![k + 2] = small(c.b / LIT); }
      if (bend) { bend(p, n); p.toArray(at, i * 3); }
      const k = i * 4; normals[k] = n.x * 127; normals[k + 1] = n.y * 127; normals[k + 2] = n.z * 127;
    }
    const hue = new Uint8Array(count * 4), surf = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      const k = i * 4, j = i * 3;
      hue[k] = small(this.hue[j]); hue[k + 1] = small(this.hue[j + 1]); hue[k + 2] = small(this.hue[j + 2]); hue[k + 3] = this.wear[i] * 255;
      surf[k] = this.surf[k] * 255; surf[k + 1] = this.surf[k + 1] * 255; surf[k + 2] = (this.surf[k + 2] / GLOW) * 255; surf[k + 3] = this.surf[k + 3];
    }
    g.setAttribute('position', new T.BufferAttribute(at, 3)); g.setAttribute('normal', new T.BufferAttribute(normals, 4, true)); g.setAttribute('across', new T.BufferAttribute(new Float32Array(this.across), 2));
    g.setAttribute('hue', new T.BufferAttribute(hue, 4, true)); g.setAttribute('surf', new T.BufferAttribute(surf, 4, true));
    if (lit) g.setAttribute('lit', new T.BufferAttribute(lit, 4, true));
    this.at = []; this.normals = []; this.hue = []; this.surf = []; this.wear = []; this.across = [];
    return g;
  }
}
