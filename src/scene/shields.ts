import * as T from 'three/webgpu';
import { Fn, abs, cameraPosition, color, dot, float, length, mix, mod, normalWorld, normalize, positionWorld, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { Point } from '../game/parts';
import { drum, rod } from './emplacement';
import { ball, bend } from './fillings';
import { block, patches, plate } from './gear';
import { Batch, type Coat } from './paint';

// The two shields a Helldiver can carry, shaped after the pictures on the Helldivers Wiki. In meters, and in the frame of whoever holds them:
// the front is at -z, and zero is between the two handles.

const BLACK: Coat = { hex: 0x2a2d30, rough: 0.5, metal: 0.45, worn: 1 }, DEEP: Coat = { hex: 0x17191b, rough: 0.6, metal: 0.4, worn: 0.8 }, EDGE: Coat = { hex: 0x3a3f43, rough: 0.42, metal: 0.55, worn: 1 }, RUBBER: Coat = { hex: 0x101112, rough: 0.9, metal: 0 }, STEEL: Coat = { hex: 0xaab0b3, rough: 0.28, metal: 0.9 }, YELLOW: Coat = { hex: 0xd9ab1c, rough: 0.5, metal: 0.1 };
const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
/** How far from the middle the handles are, and how far below the top of the big one. */
export const BAR = 0.13, SLAB = { front: -0.15, half: 0.3, low: -0.78, high: 0.47 };
const handles = (b: Batch, back: number) => { for (const s of [-1, 1]) { b.add(RUBBER, rod([s * BAR, -0.075, 0], [s * BAR, 0.075, 0], 0.016, 12)); b.add(STEEL, rod([s * BAR, 0.085, 0], [s * BAR, 0.085, back], 0.01, 8), rod([s * BAR, -0.085, 0], [s * BAR, -0.085, back], 0.01, 8), ...[-1, 1].map((k) => ball(0.0165, s * BAR, k * 0.085, 0, 1, 1, 1, 10))); } };

/** The SH-20 Ballistic Shield: a slab nearly as tall as a person, with six plates on it, a step beside the head and a window over it. */
export function slab(): T.BufferGeometry {
  const b = new Batch(), { half: w, low, high, front } = SLAB, step = 0.24, in_ = -0.1; // seen from behind, the step is on the right, beside the head
  const out = P([-w, low + 0.07], [-w + 0.06, low], [w - 0.06, low], [w, low + 0.07], [w, step - 0.04], [w - 0.05, step], [0.1, step], [0.06, step + 0.05], [0.06, high - 0.06], [0, high], [-w + 0.06, high], [-w, high - 0.07]);
  const eye = P([-0.235, 0.3], [-0.095, 0.3], [-0.095, 0.385], [-0.235, 0.385]);
  b.add(DEEP, plate(out, 0.03, in_, 0.008, [eye.slice().reverse()]));
  const panel = (x0: number, x1: number, y0: number, y1: number, holes: Point[][] = []) => { const c = 0.035; return plate(P([x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]), 0.034, front + 0.018, 0.014, holes); };
  b.add(BLACK, panel(-w + 0.012, 0.045, 0.07, high - 0.016, [eye.slice().reverse()]), panel(0.055, w - 0.014, 0.07, step - 0.016), ...[[-0.33, 0.06], [low + 0.016, -0.34]].flatMap(([a, c]) => [panel(-w + 0.012, 0.045, a, c), panel(0.055, w - 0.014, a, c)]));
  // A rib up the joint, a frame for the window, bolts, and grooves that catch the light.
  b.add(EDGE, block(0.05, -0.3, front + 0.008, 0.018, 0.9, 0.02, 0.004), plate(P([-0.25, 0.285], [-0.08, 0.285], [-0.08, 0.4], [-0.25, 0.4]), 0.022, front - 0.004, 0.005, [eye.slice().reverse()]), ...[-1, 1].map((s) => block(s * (w - 0.004), -0.25, in_ - 0.005, 0.022, 0.5, 0.05, 0.006)));
  b.add({ hex: 0x9fc4cc, rough: 0.08, metal: 0.4 }, block(-0.165, 0.3425, in_ - 0.005, 0.15, 0.095, 0.008, 0));
  b.add(DEEP, ...[-0.14, -0.53].flatMap((y) => [-0.13, 0.17].map((x) => block(x, y, front - 0.001, 0.11, 0.012, 0.006, 0.001)))); b.add(STEEL, ...[[-0.265, 0.1], [0.255, 0.1], [-0.265, -0.3], [0.255, -0.3], [-0.265, -0.37], [0.255, -0.37], [-0.265, -0.73], [0.255, -0.73], [-0.265, 0.43]].map(([x, y]) => ball(0.008, x, y, front + 0.001, 1, 1, 0.5, 8)));
  b.add(YELLOW, block(0.17, -0.06, front - 0.001, 0.09, 0.018, 0.005, 0.001), block(0.145, -0.09, front - 0.001, 0.04, 0.01, 0.005, 0.001));
  // Behind it: a pad for the arm, a frame, and the two handles.
  b.add({ hex: 0x33383b, rough: 0.9, metal: 0, tile: 'cloth', scale: 0.15 }, block(0, 0, in_ + 0.03, 0.36, 0.2, 0.035, 0.012)); b.add(EDGE, ...[-1, 1].map((s) => block(s * 0.215, -0.15, in_ + 0.024, 0.03, 0.9, 0.02, 0.004)), ...[0.2, -0.45].map((y) => block(0, y, in_ + 0.026, 0.46, 0.03, 0.02, 0.004))); handles(b, in_ + 0.03);
  return b.build();
}

/** What throws the SH-51 Directional Shield: a round box for the arm. The light itself is `Curtain`. */
export function thrower(): T.BufferGeometry {
  const b = new Batch(), round = (steps: [number, number][], n = 40) => drum(steps.map(([z, r]) => [r, -z] as [number, number]).sort((a, c) => a[1] - c[1]), n).rotateX(-Math.PI / 2);
  b.add(BLACK, round([[-0.06, 0.15], [-0.06, 0.17], [-0.085, 0.185], [-0.12, 0.185], [-0.135, 0.17], [-0.135, 0.12]])); b.add(DEEP, round([[-0.061, 0], [-0.061, 0.16]]), round([[-0.132, 0], [-0.132, 0.13]])); b.add({ hex: 0xffc24a, glow: 4 }, round([[-0.137, 0.112], [-0.14, 0.114], [-0.14, 0.126], [-0.137, 0.128]]), round([[-0.1345, 0], [-0.15, 0.02], [-0.14, 0.045], [-0.1335, 0.05]].reverse() as [number, number][], 24));
  for (let i = 0; i < 6; i++) b.add(EDGE, block(0, 0.083, -0.137, 0.045, 0.05, 0.014, 0.003).rotateZ((i * Math.PI) / 3)); for (let i = 0; i < 12; i++) b.add(DEEP, block(0, 0.1855, -0.1, 0.05, 0.008, 0.03, 0.002).rotateZ((i * Math.PI) / 6));
  b.add(YELLOW, block(0, 0.16, -0.137, 0.05, 0.014, 0.004, 0.001)); b.add(STEEL, bend([[0.12, -0.14, -0.08], [0.17, -0.2, -0.02], [0.13, -0.19, 0.03], [0.1, -0.11, -0.03]], 0.009, 8)); handles(b, -0.06);
  return b.build();
}

/** How far out the light stands, and how high it is. */
export const CURTAIN = { r: 0.86, low: 0.12, high: 1.68 };
/** A wall of light bent around whoever stands behind it, made of honeycomb: nearly clear in the middle, and bright cells along a torn rim. Zero is at the feet. */
export class Curtain {
  readonly mesh: T.Mesh;
  private age = uniform(0);
  /** 0 to 1: how much of it there is. */
  readonly power = uniform(0);
  private hits = [0, 1, 2].map(() => ({ at: uniform(new T.Vector2()), age: uniform(9), hard: uniform(0) }));
  private turn = 0;
  constructor(private half: number) {
    const { r, low, high } = CURTAIN, tall = high - low, long = 2 * half * r, g = new T.PlaneGeometry(1, 1, 48, 8), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i) * 2 * half, y = p.getY(i) + 0.5, q = r * (0.9 + 0.1 * Math.sin(Math.PI * y)); p.setXYZ(i, Math.sin(a) * q, low + y * tall, -Math.cos(a) * q); }
    g.computeVertexNormals();
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false });
    m.colorNode = Fn(() => {
      const at = uv().sub(0.5).mul(vec2(long, tall)).toVar(), k = 11.5, cell = at.mul(k), s = vec2(1, 1.7320508), h = s.mul(0.5);
      const a = mod(cell, s).sub(h), b = mod(cell.sub(h), s).sub(h), near = dot(a, a).lessThan(dot(b, b)).select(a, b).toVar(), mid = cell.sub(near).div(k).toVar(), q = abs(near);
      const edge = float(0.5).sub(dot(q, normalize(s)).max(q.x)), line = smoothstep(0.1, 0.02, edge), id = mid.x.mul(91.7).add(mid.y.mul(47.3)).sin().mul(437.5).fract();
      const out = length(abs(mid.div(vec2(long / 2, tall / 2))).pow(vec2(2.5))).pow(0.4), there = smoothstep(1.0, 0.94, out.add(id.mul(0.07))), rim = smoothstep(0.7, 0.96, out);
      const drift = this.age.mul(0.06), cloud = patches(at.mul(0.5).add(vec2(drift, drift.mul(-1.3)))).mul(patches(at.mul(0.9).sub(vec2(drift.mul(1.6), 0)))), flick = this.age.mul(2.6).add(id.mul(40)).sin().mul(0.5).add(0.5);
      let hit: T.Node<'float'> = float(0);
      for (const w of this.hits) { const d = mid.sub(w.at).length(); hit = hit.add(d.sub(w.age.mul(2.4)).mul(6).pow(2).negate().exp().mul(w.age.mul(-3).exp()).mul(w.hard)).add(d.mul(-7).exp().mul(w.age.mul(-8).exp()).mul(w.hard).mul(2.5)); }
      const lean = normalize(cameraPosition.sub(positionWorld)).dot(normalWorld).abs().oneMinus().pow(2.5), gold = mix(color(0xffa41e), color(0xffdd80), cloud.add(rim.mul(0.4)));
      const light = line.mul(0.16).add(0.035).add(cloud.mul(0.12)).add(rim.mul(flick.mul(0.35).add(0.35)).mul(line.mul(0.7).add(0.5))).add(lean.mul(0.25));
      return vec3(gold.mul(light).add(mix(color(0xffcf70), color(0xffffff), 0.45).mul(hit).mul(line.mul(0.9).add(0.35)))).mul(there).mul(smoothstep(id.mul(0.7), id.mul(0.7).add(0.3), this.power));
    })();
    this.mesh = new T.Mesh(g, m); this.mesh.renderOrder = 6; this.mesh.frustumCulled = false;
  }
  /** Something hit it `side` radians from its middle, that high over the floor. */
  struck(side: number, up: number, hard: number): void { const h = this.hits[(this.turn = (this.turn + 1) % 3)]; h.at.value.set(Math.max(-this.half, Math.min(this.half, side)) * CURTAIN.r, up - (CURTAIN.low + CURTAIN.high) / 2); h.age.value = 0; h.hard.value = hard; }
  forget(): void { for (const h of this.hits) h.age.value = 9; }
  update(dt: number, still: boolean): void { if (!still) this.age.value += dt; for (const h of this.hits) h.age.value += dt; }
}
