import * as T from 'three/webgpu';
import { attribute, fwidth, mix, normalWorld, positionLocal, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Rng } from '../game/rng';
import { made, bright, light, noise, rockPhoto, soilPhoto } from './daylight';

/**
 * What is left of eleven houses: brick under plaster, walls broken off in steps, holes where the windows were,
 * a heap of rubble at the foot of each and the odd beam. All of it is one mesh. It comes in chunks that can be taken
 * away for a run, so nobody walks through a wall.
 */
type Surface = (x: number, z: number) => number;
export interface Chunk { x: number; z: number; w: number; h: number; matrix: T.Matrix4; from: number; to: number }
type Point = [along: number, up: number, out: number];

const STEP = 0.2, THICK = 0.21, COLUMNS = 4; // to a chunk
/** What is left of a wall where people have to get through: they step over it. */
const FOOTING = 0.13;
const BRICK = 0, WOOD = 1;

export class Ruins {
  readonly mesh: T.Mesh;
  readonly chunks: Chunk[] = [];
  /** Where a house stood, for the bare ground in and around it. */
  readonly yards: { x: number; z: number; a: number; w: number; d: number }[] = [];
  private at: number[] = [];
  private facing: number[] = [];
  /** Height over the ground, how far below the broken edge, what it is made of, and a number of its own. */
  private info: number[] = [];
  private whole!: Float32Array;
  private flat!: Float32Array;

  constructor(r: Rng, height: Surface, spot: () => { x: number; z: number }) {
    for (let i = 0; i < 11; i++) {
      const s = spot(), a = r.next() * 3, w = 6 + r.next() * 6, d = 5 + r.next() * 4;
      this.yards.push({ x: s.x, z: s.z, a, w, d });
      for (const [ox, oz, len, turn] of [[0, -d / 2, w, 0], [0, d / 2, w, 0], [-w / 2, 0, d, Math.PI / 2], [w / 2, 0, d, Math.PI / 2]]) this.wall(r, height, s, a, ox, oz, len, turn);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.at, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.facing, 3)); g.setAttribute('info', new T.Float32BufferAttribute(this.info, 4));
    this.whole = new Float32Array(this.at); this.flat = this.whole.map((v, i) => i % 3 === 1 ? v - Math.max(0, this.info[((i - 1) / 3) * 4] - FOOTING) : v); this.at = this.facing = this.info = [];
    this.mesh = new T.Mesh(g, masonry());
    this.mesh.frustumCulled = false;
  }

  /** Takes a chunk away down to its footing, or puts it back. */
  stand(chunk: Chunk, there: boolean): void {
    const p = this.mesh.geometry.attributes.position as T.BufferAttribute;
    (p.array as Float32Array).set((there ? this.whole : this.flat).subarray(chunk.from * 3, chunk.to * 3), chunk.from * 3);
    p.needsUpdate = true;
  }

  private wall(r: Rng, height: Surface, s: { x: number; z: number }, a: number, ox: number, oz: number, len: number, turn: number): void {
    const n = Math.round(len / STEP / COLUMNS) * COLUMNS, step = len / n, tops: number[] = [], ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(turn), st = Math.sin(turn);
    // The top: long runs that slope a little, and drops of a few bricks between them. Highest at one corner.
    let h = 1.2 + r.next() * 1.9, left = 0, slope = 0;
    for (let i = 0; i <= n; i++) {
      if (left-- <= 0) { left = 1 + Math.floor(r.next() * 6); h += (r.next() - 0.54) * 1.5; slope = (r.next() - 0.55) * 0.16; if (r.next() < 0.13) h = 0.1; else if (h < 0.35 && r.next() < 0.5) h = 1 + r.next(); }
      h = Math.max(0.08, Math.min(2.9, h + slope));
      tops.push(Math.round(h / 0.1) * 0.1 + (r.next() - 0.5) * 0.07);
    }
    const holes: [number, number, number, number][] = [];
    for (let i = 3; i < n - 7; i += 9 + Math.floor(r.next() * 5)) holes.push(r.next() < 0.25 ? [i, i + 5, -1, 2.05] : [i, i + 5, 0.85, 1.95]);
    const place = (t: number, up: number, out: number): [number, number, number, number] => { // along the wall, over the ground, through it
      const lx = ox + ct * t + st * out, lz = oz - st * t + ct * out, x = s.x + lx * ca + lz * sa, z = s.z - lx * sa + lz * ca, y = height(x, z);
      return [x, y + up, z, up];
    };
    const spans = (i: number): [number, number][] => { // which heights of this column are wall
      const top = Math.min(tops[i], tops[i + 1]), hole = holes.find(([from, to, , over]) => i >= from && i < to && top > over + 0.12);
      return hole ? (hole[2] < 0 ? [[hole[3], -1]] : [[-0.5, hole[2]], [hole[3], -1]]) : [[-0.5, -1]]; // -1: up to the broken edge
    };
    for (let c = 0; c < n; c += COLUMNS) {
      const from = this.at.length / 3, own = r.next();
      const quad = (q: Point[], kind = BRICK, top = 0) => this.face(q.map(([t, up, out]) => { const [x, y, z, over] = place(t, up, out); return [x, y, z, over, top ? 0 : Math.max(0, this.edge(tops, step, len, t) - up)]; }), kind, own);
      for (let i = c; i < c + COLUMNS; i++) {
        const t0 = i * step - len / 2, t1 = (i + 1) * step - len / 2, list = spans(i), next = i < n - 1 ? spans(i + 1) : [], prev = i > 0 ? spans(i - 1) : [];
        for (const [low, up] of list) {
          const h0 = up < 0 ? tops[i] : up, h1 = up < 0 ? tops[i + 1] : up;
          quad([[t0, low, THICK], [t1, low, THICK], [t1, h1, THICK], [t0, h0, THICK]]);
          quad([[t1, low, -THICK], [t0, low, -THICK], [t0, h0, -THICK], [t1, h1, -THICK]]);
          quad([[t0, h0, THICK], [t1, h1, THICK], [t1, h1, -THICK], [t0, h0, -THICK]], BRICK, 1);
          if (low > 0) quad([[t0, low, -THICK], [t1, low, -THICK], [t1, low, THICK], [t0, low, THICK]], BRICK, 1);
          if (i === c || !prev.some(([a]) => a === low) || prev.length !== list.length) { const t = t0 + (i === c && i ? 0.012 : 0); quad([[t, low, -THICK], [t, low, THICK], [t, h0, THICK], [t, h0, -THICK]], BRICK, 1); } // a hair inside, or it shines through the joint
          if (i === c + COLUMNS - 1 || !next.some(([a]) => a === low) || next.length !== list.length) { const t = t1 - (i === c + COLUMNS - 1 && i < n - 1 ? 0.012 : 0); quad([[t, low, THICK], [t, low, -THICK], [t, h1, -THICK], [t, h1, THICK]], BRICK, 1); }
        }
      }
      // Rubble: most of it where most of the wall is missing.
      const mid = (c + COLUMNS / 2) * step - len / 2, tall = tops.slice(c, c + COLUMNS).reduce((m, v) => Math.max(m, v), 0), gone = 1 - Math.min(1, tall / 2.6);
      for (let k = 0; k < 4 + gone * 13; k++) {
        const out = (r.next() + r.next() - 1) * (0.7 + gone * 0.9), size = 0.07 + r.next() ** 2.5 * 0.34, [x, y, z] = place(mid + (r.next() - 0.5) * step * COLUMNS * 1.3, 0, out + Math.sign(out) * THICK);
        this.lump(r, x, y + size * 0.25 + Math.max(0, 0.32 * gone - Math.abs(out) * 0.3), z, size * (1 + r.next()), size * 0.62, size * (0.7 + r.next() * 0.5), BRICK, r.next());
      }
      if (r.next() < 0.1 && tall > 1.1) { // a beam that came down from the roof and leans here
        const long = 2 + r.next() * 1.6, side = r.next() < 0.5 ? 1 : -1, [x0, y0, z0] = place(mid, 0.03, side * long * 0.72), [x1, y1, z1] = place(mid + (r.next() - 0.5) * 0.9, Math.min(tall + 0.05, long * 0.7), side * THICK * 0.5);
        this.beam(new T.Vector3(x0, y0, z0), new T.Vector3(x1, y1, z1), 0.075, own);
      }
      const t = (c + COLUMNS / 2) * step - len / 2, [x, y, z] = place(t, 0, 0), w = step * COLUMNS;
      this.chunks.push({ x, z, w, h: tall, from, to: this.at.length / 3, matrix: new T.Matrix4().compose(new T.Vector3(x, y + tall / 2 - 0.4, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), a + turn), new T.Vector3(w, tall + 0.8, THICK * 2)) });
    }
  }

  /** How high the broken edge is at a place along the wall. */
  private edge(tops: number[], step: number, len: number, t: number): number { const k = Math.max(0, Math.min(tops.length - 1.001, (t + len / 2) / step)), i = Math.floor(k); return tops[i] + (tops[i + 1] - tops[i]) * (k - i); }

  private face(q: number[][], kind: number, own: number): void {
    const [a, b, c] = q, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    for (const i of [0, 1, 2, 0, 2, 3]) { const p = q[i]; this.at.push(p[0], p[1], p[2]); this.facing.push(n[0] / l, n[1] / l, n[2] / l); this.info.push(p[3], p[4], kind, own); }
  }

  /** A broken piece: a box with its corners knocked about. */
  private lump(r: Rng, x: number, y: number, z: number, w: number, h: number, d: number, kind: number, own: number): void {
    const turn = new T.Euler((r.next() - 0.5) * 0.9, r.next() * 6.3, (r.next() - 0.5) * 0.9), v = new T.Vector3();
    const p = Array.from({ length: 8 }, (_, i) => { v.set((i & 1 ? 0.5 : -0.5) * w * (0.75 + r.next() * 0.5), (i & 2 ? 0.5 : -0.5) * h * (0.7 + r.next() * 0.6), (i & 4 ? 0.5 : -0.5) * d * (0.75 + r.next() * 0.5)).applyEuler(turn); return [x + v.x, y + v.y, z + v.z, 0.25 + v.y, 0.1]; });
    for (const f of [[0, 4, 5, 1], [2, 3, 7, 6], [0, 1, 3, 2], [5, 4, 6, 7], [4, 0, 2, 6], [1, 5, 7, 3]]) if (f[0] !== 0 || f[1] !== 4) this.face(f.map((i) => p[i]).reverse(), kind, own);
  }

  private beam(a: T.Vector3, b: T.Vector3, r: number, own: number): void {
    const to = b.clone().sub(a).normalize(), side = to.clone().cross(new T.Vector3(0, 1, 0)).normalize().multiplyScalar(r), up = side.clone().cross(to).normalize().multiplyScalar(r * 1.4);
    const ring = (p: T.Vector3) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([s, u]) => { const q = p.clone().addScaledVector(side, s).addScaledVector(up, u); return [q.x, q.y, q.z, 1, 1]; }), A = ring(a), B = ring(b);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.face([A[i], B[i], B[j], A[j]], WOOD, own); }
    this.face([...B].reverse(), WOOD, own); this.face(A, WOOD, own);
  }
}

/** Old plaster over brick, soot over both. */
const masonry = (): T.Material => made('masonry', () => {
  const info = attribute<'vec4'>('info', 'vec4'), over = info.x, below = info.y, wood = info.z, own = info.w, p = positionLocal, n = normalWorld.abs();
  const along = mix(p.x, p.z, smoothstep(0.35, 0.65, n.x)).add(p.y.mul(smoothstep(0.6, 0.8, n.y).mul(0.4))), wide = noise(vec2(along, p.y.add(p.x.mul(0.3))), 7).r, fine = noise(vec2(along, p.y), 1.9), grain = bright(texture(soilPhoto, vec2(along, p.y.add(p.z.mul(0.5))).div(2.3)).rgb), slab = bright(texture(rockPhoto, vec2(along, p.y).div(3.1)).rgb);
  // Courses of brick, every other one moved by half. From far off they run together into one color.
  const row = p.y.div(0.105), shift = row.floor().mul(0.5).fract(), col = along.div(0.27).add(shift), far = smoothstep(0.35, 1.1, fwidth(row).max(fwidth(along).div(0.27))), gap = smoothstep(0.06, 0.13, row.fract()).mul(smoothstep(0.03, 0.07, col.fract())), each = col.floor().mul(12.9898).add(row.floor().mul(78.233)).sin().mul(43758.5).fract();
  const brick = mix(mix(vec3(0.24, 0.215, 0.18), mix(vec3(0.2, 0.082, 0.05), vec3(0.34, 0.165, 0.1), each), gap), vec3(0.265, 0.13, 0.082), far).mul(grain.mul(0.6).add(0.4));
  const plaster = mix(vec3(0.42, 0.37, 0.3), vec3(0.52, 0.475, 0.4), wide).mul(slab.mul(0.3).add(0.7)).mul(fine.g.mul(0.35).add(0.82)).mul(own.mul(0.16).add(0.9));
  const bare = smoothstep(0.02, 0.09, wide.mul(0.75).add(fine.r.mul(0.4)).sub(0.565).add(smoothstep(0.75, 0, below).mul(0.42)).add(own.sub(0.5).mul(0.08))); // the plaster went first along the break
  const soot = smoothstep(0.5, 0.78, noise(vec2(along.mul(1.6), p.y.mul(0.35)), 5).g.add(smoothstep(1.2, 0, below).mul(0.1))).mul(0.72), damp = smoothstep(0.75, 0.05, over.add(fine.r.mul(0.5))).mul(0.62);
  const stone = mix(mix(mix(plaster, brick, bare), vec3(0.035, 0.031, 0.028), soot), vec3(0.085, 0.082, 0.04), damp);
  const timber = mix(vec3(0.03, 0.024, 0.019), vec3(0.1, 0.07, 0.048), fine.r).mul(grain);
  // Close to the ground and between the stones, less of the sky gets in.
  return mix(stone, timber, wood).mul(light()).mul(smoothstep(-0.3, 0.9, over).mul(0.4).add(0.6));
});
