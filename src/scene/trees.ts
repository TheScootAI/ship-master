import * as T from 'three/webgpu';
import type { Rng } from '../game/rng';

// The conifers of the planet, about seven meters tall. Each bough is a spray of twigs that hang, drawn as solid shapes and not as
// pictures with holes: on a phone that is cheaper, and their edges are smooth.
// `temp` says how much light gets to a spot: 0 at the trunk to about 1 at the tips. Over 2 it is bark, that much over 2 bright.

type Spot = [number, number, number];
export type TreeKind = 'spruce' | 'old' | 'young' | 'pine' | 'dead';
interface Shape { /** Rings of boughs, and how many in each. */ rings: number; each: number; /** Height of the lowest ring and of the top. */ low: number; high: number; /** How far the lowest boughs reach, and how that shrinks. */ wide: number; shrink: number; droop: number; /** How uneven it is, and how many boughs are missing. */ odd: number; gone: number; trunk: number }
const SHAPES: Record<TreeKind, Shape> = {
  spruce: { rings: 11, each: 6, low: 0.9, high: 7.5, wide: 1.72, shrink: 0.95, droop: 0.62, odd: 0.3, gone: 0.04, trunk: 0.11 },
  old: { rings: 10, each: 6, low: 1.3, high: 7.3, wide: 2.25, shrink: 0.75, droop: 0.72, odd: 0.62, gone: 0.2, trunk: 0.15 },
  young: { rings: 7, each: 6, low: 0.25, high: 4, wide: 1.25, shrink: 1.05, droop: 0.3, odd: 0.35, gone: 0, trunk: 0.06 },
  pine: { rings: 5, each: 7, low: 4.1, high: 7, wide: 2.1, shrink: 0.5, droop: -0.18, odd: 0.6, gone: 0.16, trunk: 0.17 },
  dead: { rings: 8, each: 3, low: 1.2, high: 6.6, wide: 0.95, shrink: 0.8, droop: 0.3, odd: 0.9, gone: 0.25, trunk: 0.13 },
};

class Maker {
  spots: number[] = []; facing: number[] = []; temp: number[] = [];
  /** One leaf-like piece, with how much light its three corners get. */
  put(a: Spot, b: Spot, c: Spot, n: Spot, la: number, lb: number, lc: number): void {
    const l = Math.hypot(...n) || 1;
    for (const v of [a, b, c]) this.spots.push(...v);
    for (let i = 0; i < 3; i++) this.facing.push(n[0] / l, n[1] / l, n[2] / l);
    this.temp.push(la, lb, lc);
  }
  trunk(q: number, high: number, sides: number, lean: number, bark: number): void {
    for (let i = 0; i < sides; i++) {
      const [a, b] = [i, i + 1].map((k) => [Math.cos((k / sides) * 6.283), Math.sin((k / sides) * 6.283)]), n: Spot = [a[0] + b[0], 0.2, a[1] + b[1]];
      const p0: Spot = [a[0] * q, -0.6, a[1] * q], p1: Spot = [b[0] * q, -0.6, b[1] * q], top: Spot = [lean, high, 0];
      this.put(p0, top, p1, n, 2 + bark * 0.7, 2 + bark, 2 + bark * 0.7);
    }
  }
  done(): T.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.spots, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.facing, 3));
    g.setAttribute('temp', new T.Float32BufferAttribute(this.temp, 1));
    return g;
  }
}

/** One tree. `twigs` is how many hang on each side of a bough. */
export function conifer(r: Rng, kind: TreeKind = 'spruce', twigs = 4): T.BufferGeometry {
  const m = new Maker(), s = SHAPES[kind], tall = s.high - s.low, heavy = r.next() * 6.283; // the side that grew best
  m.trunk(s.trunk, s.high - 0.2, 5, 0, kind === 'dead' ? 0.3 : kind === 'pine' ? 0.2 : 0.09);
  for (let k = 0; k < s.rings; k++) for (let i = 0; i < s.each; i++) {
    if (r.next() < s.gone) continue;
    const up = (k + r.next() * 0.8) / s.rings, a = ((i + k * 0.38 + r.next() * 0.45) / s.each) * 6.283, c = Math.cos(a), z = Math.sin(a), y0 = s.low + tall * up;
    const long = (s.wide * (1 - up) ** s.shrink + 0.16) * (1 - s.odd * 0.5 + r.next() * s.odd) * (1 + 0.16 * Math.cos(a - heavy) * s.odd * 2), down = long * (s.droop + (r.next() - 0.5) * 0.2), wide = long * 0.3 + 0.05;
    // Down and then up again at the tip, like boughs that carry snow half the year.
    const along = (t: number, side = 0, hang = 0): Spot => [c * long * t - z * side, y0 - down * (t * 1.25 - t ** 3 * 0.32) - hang, z * long * t + c * side];
    if (kind === 'dead') { const w = 0.035; m.put(along(0, w), along(0, -w), along(1), [c, 0.8, z], 2.22, 2.22, 2.34); if (r.next() < 0.6) m.put(along(0.4, w * 0.7), along(0.5, -w * 0.7), along(0.85, long * 0.35 * (r.next() - 0.5) * 2, -0.12), [c, 0.8, z], 2.24, 2.24, 2.36); continue; }
    const shade = (t: number) => (0.16 + 0.72 * t) * (0.62 + 0.42 * up) + (kind === 'pine' ? 0.1 : 0), one = 0.86 + r.next() * 0.28;
    // The bough itself, folded down on both sides, then its twigs.
    for (const e of [-1, 1]) {
      const n: Spot = [c * 0.75 - z * e * 0.35, 0.75, z * 0.75 + c * e * 0.35];
      m.put(along(0.05), along(0.55, e * wide * 0.5, wide * 0.34), along(0.97), n, shade(0.05) * one, shade(0.5) * one * 0.85, shade(1) * one);
      for (let q = 0; q < twigs; q++) {
        const t = 0.2 + (q / twigs) * 0.66 + r.next() * 0.05, reach = wide * (1.12 - 0.62 * Math.abs(t - 0.4) * 1.6) * (0.75 + r.next() * 0.5), light = 0.8 + r.next() * 0.42;
        m.put(along(t), along(t + 0.15, e * wide * 0.12), along(t + 0.2, e * reach, reach * 0.62), [c * 0.7 - z * e * 0.75, 0.62 + r.next() * 0.3, z * 0.7 + c * e * 0.75], shade(t) * 0.72 * one, shade(t) * 0.8 * one, shade(t + 0.35) * light * one);
      }
    }
  }
  if (kind !== 'dead') {
    // Something dark inside, so nobody looks through it, and the leader on top.
    const inside = s.wide * 0.4;
    for (let k = 0; k < 3; k++) for (let i = 0; i < 5; i++) {
      const low = s.low + (tall * k) / 3.4 - (kind === 'pine' ? 0 : 0.25), q = inside * (1 - k / 3.3), [a, b] = [i + k * 0.5, i + 1 + k * 0.5].map((v) => [Math.cos((v / 5) * 6.283) * q, Math.sin((v / 5) * 6.283) * q]);
      m.put([a[0], low, a[1]], [0, low + tall * 0.52, 0], [b[0], low, b[1]], [a[0] + b[0], 0.3, a[1] + b[1]], 0.1, 0.2, 0.1);
    }
    for (let i = 0; i < 3; i++) { const a = i * 2.094, b = a + 2.094; m.put([Math.cos(a) * 0.14, s.high - 0.55, Math.sin(a) * 0.14], [Math.cos(b) * 0.14, s.high - 0.55, Math.sin(b) * 0.14], [0, s.high + 0.45, 0], [Math.cos(a + 1), 0.6, Math.sin(a + 1)], 0.6, 0.6, 1); }
  }
  return m.done();
}

/** The same from so far off that only its outline shows: rings of ragged points. */
export function distant(r: Rng, kind: TreeKind = 'spruce'): T.BufferGeometry {
  const m = new Maker(), s = SHAPES[kind], tall = s.high - s.low, flat = kind === 'pine', rings = flat ? 2 : 5, each = flat ? 5 : 4;
  if (flat) m.trunk(s.trunk * 1.3, s.low + 1, 3, 0, 0.16);
  for (let k = 0; k < rings; k++) for (let i = 0; i < each; i++) {
    const up = k / rings, a = ((i + k * 0.5) / each) * 6.283, b = ((i + 1 + k * 0.5) / each) * 6.283, q = (flat ? s.wide * (0.95 - 0.3 * k) : (s.wide * 0.98 * (1 - up) ** s.shrink + 0.12)) * (0.66 + r.next() * 0.55), low = s.low + tall * up - q * (flat ? -0.1 : 0.45), top = Math.min(s.high + 0.4, s.low + tall * (up + (flat ? 0.55 : 0.36))), mid = (a + b) / 2;
    m.put([Math.cos(a) * q * 0.72, low + q * 0.2, Math.sin(a) * q * 0.72], [0, top, 0], [Math.cos(mid) * q, low, Math.sin(mid) * q], [Math.cos(a + 0.2), 0.7, Math.sin(a + 0.2)], 0.5 + 0.2 * up, 0.42, 0.8);
    m.put([Math.cos(mid) * q, low, Math.sin(mid) * q], [0, top, 0], [Math.cos(b) * q * 0.72, low + q * 0.2, Math.sin(b) * q * 0.72], [Math.cos(b - 0.2), 0.7, Math.sin(b - 0.2)], 0.8, 0.42, 0.5 + 0.2 * up);
  }
  return m.done();
}
