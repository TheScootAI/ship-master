import * as T from 'three/webgpu';
import { attribute, smoothstep, vec3 } from 'three/tsl';
import type { Rng } from '../game/rng';

// Lightning, and the glow around things that are live. Everything here faces +z, where the camera is.

type Node = T.Node<'float'>;
/**
 * A number for one mesh, kept in its geometry. Meshes that differ only in this can share a material,
 * and every material of its own costs time to build.
 */
export class Dial {
  private last = 0;
  private at: T.BufferAttribute;
  constructor(geometry: T.BufferGeometry, name: string) {
    this.at = new T.BufferAttribute(new Float32Array(geometry.getAttribute('position').count), 1);
    geometry.setAttribute(name, this.at);
  }
  get value(): number { return this.last; }
  set value(v: number) { if (v === this.last) return; this.last = v; (this.at.array as Float32Array).fill(v); this.at.needsUpdate = true; }
}
export const dial = (name: string) => attribute(name, 'float') as unknown as Node;

/** A flat strip along a line of points, for light that has no thickness of its own. */
export class Ribbon {
  readonly mesh: T.Mesh<T.BufferGeometry, T.Material>;
  readonly level: Dial;
  private at: T.BufferAttribute;
  constructor(readonly points: number, material: T.Material) {
    const g = new T.BufferGeometry(), index: number[] = [], strip = new Float32Array(points * 4);
    for (let i = 0; i < points; i++) { strip.set([-1, i / (points - 1), 1, i / (points - 1)], i * 4); if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); }
    g.setAttribute('position', this.at = new T.BufferAttribute(new Float32Array(points * 6), 3));
    g.setAttribute('strip', new T.BufferAttribute(strip, 2)); // across, and along
    g.setIndex(index);
    this.level = new Dial(g, 'level');
    this.at.setUsage(T.DynamicDrawUsage);
    this.mesh = new T.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }
  /** `wide` is half its width, and may differ along the way. */
  lay(p: T.Vector3[], wide: number | ((k: number) => number)): void {
    const { at, points: n } = this;
    for (let i = 0; i < n; i++) {
      const c = p[Math.min(i, p.length - 1)], a = p[Math.max(0, Math.min(i, p.length - 1) - 1)], b = p[Math.min(p.length - 1, i + 1)];
      let x = -(b.y - a.y), y = b.x - a.x;
      const l = Math.hypot(x, y) || 1, w = typeof wide === 'number' ? wide : wide(i / (n - 1));
      x *= w / l; y *= w / l;
      at.setXYZ(i * 2, c.x - x, c.y - y, c.z); at.setXYZ(i * 2 + 1, c.x + x, c.y + y, c.z);
    }
    at.needsUpdate = true;
  }
}

const across = () => (attribute('strip', 'vec2') as unknown as T.Node<'vec2'>).x.abs() as unknown as Node;
const along = () => (attribute('strip', 'vec2') as unknown as T.Node<'vec2'>).y as unknown as Node;
const additive = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide } as const;

/** The soft blue around a live cable. */
export const haze = new T.MeshBasicNodeMaterial(additive);
haze.colorNode = vec3(0.1, 0.42, 1).mul(across().oneMinus().max(0).pow(2.2)).mul(smoothstep(0, 0.06, along())).mul(dial('level'));
const core = new T.MeshBasicNodeMaterial(additive), halo = new T.MeshBasicNodeMaterial(additive);
core.colorNode = vec3(3.2, 6, 8.5).mul(smoothstep(1, 0.25, across())).mul(dial('level'));
halo.colorNode = vec3(0.14, 0.5, 1.15).mul(across().oneMinus().max(0).pow(3)).mul(smoothstep(0, 0.12, along())).mul(smoothstep(1, 0.88, along())).mul(dial('level'));

/** The colors of a stroke: the line itself, and the glow around it. */
export interface Paint { core: T.Material; halo: T.Material }
const BLUE: Paint = { core, halo };
/** Lightning in another color. Make it once: every material costs time to build. */
export function paint(line: [number, number, number], glow: [number, number, number]): Paint {
  const c = new T.MeshBasicNodeMaterial(additive), h = new T.MeshBasicNodeMaterial(additive);
  c.colorNode = vec3(...line).mul(smoothstep(1, 0.25, across())).mul(dial('level'));
  h.colorNode = vec3(...glow).mul(across().oneMinus().max(0).pow(3)).mul(smoothstep(0, 0.12, along())).mul(smoothstep(1, 0.88, along())).mul(dial('level'));
  return { core: c, halo: h };
}

const FINE = 40, BRANCHES = 3, TWIG = 14;

/** One stroke of lightning that keeps finding a new way for as long as it lives. */
export class Bolt {
  readonly group = new T.Group();
  private core: Ribbon;
  private halo: Ribbon;
  private twigs: Ribbon[];
  private from = new T.Vector3();
  private to = new T.Vector3();
  private born = -1; private life = 0; private thick = 1; private wild = 1; private power = 1; private jumpAt = 0; private twigsOut = 0;
  constructor(private rng: Rng, paint = BLUE) {
    this.core = new Ribbon(FINE + 1, paint.core); this.halo = new Ribbon(FINE + 1, paint.halo);
    this.twigs = Array.from({ length: BRANCHES }, () => new Ribbon(TWIG + 1, paint.core));
    this.group.add(this.halo.mesh, this.core.mesh, ...this.twigs.map((t) => t.mesh));
    this.group.visible = false;
  }
  get busy(): boolean { return this.group.visible; }
  /** `thick` is its width, `wild` how far it strays, and `twigs` how many smaller ones leave it. */
  strike(from: T.Vector3, to: T.Vector3, t: number, life: number, { thick = 1, wild = 1, power = 1, twigs = BRANCHES } = {}): void {
    this.from.copy(from); this.to.copy(to);
    Object.assign(this, { born: t, life, thick, wild, power, twigsOut: twigs, jumpAt: t });
    this.group.visible = true;
    this.update(t);
  }
  /** Keeps a stroke going between two things that may have moved. */
  hold(from: T.Vector3, to: T.Vector3, t: number, options: Parameters<Bolt['strike']>[4]): void {
    if (!this.busy) return this.strike(from, to, t, 0.12, options);
    this.from.copy(from); this.to.copy(to); this.born = t;
  }
  stop(): void { this.group.visible = false; }
  update(t: number): void {
    if (!this.busy) return;
    const age = (t - this.born) / this.life;
    if (age >= 1 || age < 0) { this.group.visible = false; return; }
    const level = this.power * (1 - age ** 3) * (0.82 + 0.18 * Math.sin(t * 90));
    for (const r of [this.core, this.halo, ...this.twigs]) r.level.value = level;
    if (t < this.jumpAt) return;
    this.jumpAt = t + 0.05 + this.rng.next() * 0.03;
    const { from, to, thick } = this, far = from.distanceTo(to), path = this.wander(from, to, FINE, far * 0.13 * this.wild);
    this.core.lay(path, (k) => 0.036 * thick * (1.15 - 0.4 * k));
    // The glow follows a calmer line, or its corners would show.
    const short = far < 1.6, calm = path.map((p, i) => (short ? from.clone().lerp(to, i / FINE) : p.clone())); // a short one is wider than it is long, and would fold
    if (!short) for (let r = 0; r < 14; r++) for (let i = 1; i < calm.length - 1; i++) calm[i].lerp(calm[i - 1].clone().add(calm[i + 1]).multiplyScalar(0.5), 0.6);
    this.halo.lay(calm, short ? (k) => Math.min(0.62 * thick, far * 0.6) * Math.sqrt(Math.sin(Math.PI * (0.03 + 0.94 * k))) : 0.62 * thick);
    this.twigs.forEach((w, i) => {
      w.mesh.visible = i < this.twigsOut;
      if (!w.mesh.visible) return;
      const at = path[4 + this.rng.int(FINE - 12)], a = Math.atan2(to.y - from.y, to.x - from.x) + (this.rng.next() < 0.5 ? -1 : 1) * (0.5 + this.rng.next() * 0.9), l = far * (0.12 + this.rng.next() * 0.24);
      w.lay(this.wander(at, new T.Vector3(at.x + Math.cos(a) * l, at.y + Math.sin(a) * l, at.z), TWIG, l * 0.16), (k) => 0.024 * thick * (1 - k * 0.85));
    });
  }
  /** Halfway between two points, then a step aside, and again for each half. */
  private wander(a: T.Vector3, b: T.Vector3, n: number, stray: number): T.Vector3[] {
    const { rng } = this, p: T.Vector3[] = [];
    p[0] = a.clone(); p[n] = b.clone();
    const split = (i: number, k: number, s: number) => {
      if (k - i < 2) return;
      const m = (i + k) >> 1, dx = p[k].x - p[i].x, dy = p[k].y - p[i].y, l = Math.hypot(dx, dy) || 1, off = (rng.next() + rng.next() - 1) * 2 * s;
      p[m] = p[i].clone().lerp(p[k], (m - i) / (k - i));
      p[m].x += (-dy / l) * off; p[m].y += (dx / l) * off; p[m].z += (rng.next() - 0.5) * s * 0.5;
      split(i, m, s * 0.56); split(m, k, s * 0.56);
    };
    split(0, n, stray);
    return p;
  }
}
