import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Figure } from '../game/drill';
import type { Point } from '../game/parts';
import { block, finish, plate, stencil, type Kit } from './gear';

// The steel plates on the ship's range: cut to shape, painted, and bolted together in layers.
// Feet at y 0, facing +z, in meters. They are drawn at life size and stood up larger.

const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
const mirror = (o: Point[]) => o.map((p) => ({ x: -p.x, y: p.y })).reverse();
/** A shape and its mirror image as one outline. Give the right half, from the bottom to the top. */
const whole = (...l: [number, number][]) => [...P(...l), ...mirror(P(...l))];
const both = (f: (side: (o: Point[]) => Point[], s: number) => T.BufferGeometry[]) => [...f((o) => o, 1), ...f(mirror, -1)];
const disc = (x: number, y: number, r: number, sides = 18): Point[] => Array.from({ length: sides }, (_, i) => ({ x: x + Math.cos((i / sides) * 2 * Math.PI) * r, y: y + Math.sin((i / sides) * 2 * Math.PI) * r }));
/** A bar from one spot to another, `a` wide where it starts and `b` where it ends, with its corners cut. */
function bar(x0: number, y0: number, x1: number, y1: number, a: number, b = a, cut = 0.25): Point[] {
  const l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l;
  const at = (along: number, side: number) => ({ x: x0 + ux * along - uy * side, y: y0 + uy * along + ux * side }), c = a * cut, d = b * cut;
  return [at(0, -a / 2 + c), at(c, -a / 2), at(l - d, -b / 2), at(l, -b / 2 + d), at(l, b / 2 - d), at(l - d, b / 2), at(c, a / 2), at(0, a / 2 - c)];
}
/** A chainsaw blade: a long bar with teeth all around. */
function saw(x0: number, y0: number, x1: number, y1: number, w: number, teeth: number): Point[] {
  const l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l, at = (along: number, side: number) => ({ x: x0 + ux * along - uy * side, y: y0 + uy * along + ux * side });
  const out: Point[] = [], step = l / teeth;
  for (let i = 0; i < teeth; i++) out.push(at(i * step, -w / 2), at(i * step + step * 0.75, -w * 0.82));
  out.push(at(l, -w / 2), at(l + w * 0.42, -w * 0.3), at(l + w * 0.3, 0), at(l + w * 0.5, w * 0.25), at(l, w / 2));
  for (let i = teeth - 1; i >= 0; i--) out.push(at(i * step + step * 0.75, w * 0.82), at(i * step, w / 2));
  return out;
}
/** The sign the Automatons paint on their shoulders. */
const glyph = (x: number, y: number, h: number, z: number) => [bar(x - h * 0.3, y - h / 2, x - h * 0.3, y + h / 2, h * 0.17), bar(x + h * 0.3, y - h * 0.5, x + h * 0.3, y + h * 0.5, h * 0.17), bar(x - h * 0.36, y + h * 0.42, x + h * 0.36, y + h * 0.42, h * 0.17), bar(x - h * 0.3, y - h * 0.02, x + h * 0.3, y - h * 0.02, h * 0.15)].map((o) => plate(o, 0.012, z, 0));

type Paint = 'bone' | 'gun' | 'grey' | 'pale' | 'rust' | 'ash' | 'black' | 'steel' | 'yellow' | 'cape' | 'capeDark' | 'eye' | 'ember' | 'visor' | 'white' | 'wood';
type Layers = Partial<Record<Paint, T.BufferGeometry[]>>;
export type Paints = Record<Paint, T.Material>;
export function paints(k: Kit): Paints {
  const lamp = (r: number, g: number, b: number) => new T.MeshBasicMaterial({ color: new T.Color(r, g, b) });
  const flat = (hex: number, worn = 0.55, rough = 0.55) => finish(hex, { rough, metal: 0.12, worn });
  return {
    bone: flat(0xd9ccae, 0.4), pale: flat(0x9b9a90, 0.6), grey: flat(0x565c5e, 0.75), gun: flat(0x2b3033, 0.7), ash: flat(0x3d4245, 0.8), rust: flat(0x8c2317, 0.6), black: k.black, steel: k.steel,
    yellow: flat(0xf0b90d, 0.5), cape: flat(0xe3a90c, 0.3, 0.75), capeDark: flat(0x17191a, 0.3, 0.8), white: flat(0xe6e6dc, 0.3), wood: flat(0xb98d57, 0.1, 0.85),
    eye: lamp(7, 0.32, 0.12), ember: lamp(1.15, 0.1, 0.035), visor: lamp(0.35, 1.5, 2.1),
  };
}

function skull(x: number, y: number, s: number, z: number): Layers {
  const q = (o: Point[]) => o.map((p) => ({ x: x + p.x * s, y: y + p.y * s }));
  return {
    bone: [plate(q(whole([0, -0.2], [0.075, -0.2], [0.095, -0.1], [0.15, -0.045], [0.17, 0.06], [0.14, 0.17], [0.07, 0.225], [0, 0.235])), 0.05, z, 0.014)],
    black: [...both((m) => [plate(q(m(disc(0.075, 0.03, 0.058, 12))), 0.012, z + 0.03, 0)]), plate(q(P([0, -0.06], [0.022, -0.075], [0, -0.03], [-0.022, -0.075])), 0.012, z + 0.03, 0), plate(q(bar(-0.062, -0.13, 0.062, -0.13, 0.05)), 0.012, z + 0.03, 0)],
    eye: both((m) => [plate(q(m(disc(0.075, 0.03, 0.04, 12))), 0.02, z + 0.038, 0)]),
    white: [-0.04, -0.013, 0.013, 0.04].map((t) => plate(q(bar(t, -0.15, t, -0.112, 0.018)), 0.012, z + 0.037, 0)),
  };
}
function join(...list: Layers[]): Layers {
  const out: Layers = {};
  for (const l of list) for (const [k, v] of Object.entries(l) as [Paint, T.BufferGeometry[]][]) (out[k] ??= []).push(...v);
  return out;
}

const trooper = (): Layers => join({
  gun: [
    ...both((m) => [plate(m(bar(0.27, 0.6, 0.2, 1, 0.17, 0.22)), 0.06, 0.02), plate(m(bar(0.5, 1.5, 0.54, 1.2, 0.12, 0.1)), 0.06, 0), plate(m(P([0.17, 0], [0.45, 0], [0.45, 0.06], [0.37, 0.15], [0.22, 0.15], [0.17, 0.07])), 0.12, 0.06)]),
    plate(whole([0, 1.06], [0.075, 1.06], [0.09, 1.3], [0, 1.3]), 0.05, -0.01), // spine
    plate(whole([0, 1.68], [0.06, 1.68], [0.06, 1.84], [0, 1.84]), 0.05, 0),
  ],
  grey: [
    ...both((m) => [plate(m(bar(0.31, 0.1, 0.27, 0.56, 0.21, 0.15)), 0.07, 0.03), plate(m(bar(0.255, 0.7, 0.215, 0.95, 0.1, 0.13)), 0.05, 0.065)]),
    plate(whole([0, 0.88], [0.11, 0.9], [0.27, 1.02], [0.25, 1.13], [0, 1.13]), 0.08, 0.03),
  ],
  pale: [plate(whole([0, 1.24], [0.13, 1.24], [0.23, 1.33], [0.36, 1.54], [0.34, 1.69], [0.13, 1.74], [0, 1.74]), 0.08, 0.03, 0.025), ...both((m) => [plate(m(bar(0.32, 0.18, 0.29, 0.44, 0.09, 0.08)), 0.04, 0.085)])],
  black: [plate(whole([0, 1.28], [0.14, 1.3], [0.22, 1.5], [0, 1.48]), 0.02, 0.035, 0)],
  ember: both((m) => [1.36, 1.41].map((y) => plate(m(bar(0.055, y, 0.13 + (y - 1.36), y + 0.012, 0.018)), 0.012, 0.052, 0))),
  rust: [
    ...both((m) => [plate(m(P([0.33, 1.47], [0.56, 1.4], [0.64, 1.46], [0.64, 1.62], [0.54, 1.76], [0.33, 1.74])), 0.1, 0.07), plate(m(bar(0.19, 1.0, 0.31, 1.06, 0.05)), 0.04, 0.08)]),
    plate(bar(0.54, 1.2, 0.16, 1.21, 0.13, 0.11), 0.07, 0.1), plate(bar(-0.54, 1.2, -0.34, 1.02, 0.13, 0.11), 0.07, 0.1),
  ],
  steel: [...both((m) => [plate(m(disc(0.275, 0.57, 0.082)), 0.05, 0.08), plate(m(disc(0.53, 1.2, 0.062)), 0.05, 0.11)]), plate(bar(0.52, 1.375, 0.8, 1.49, 0.045), 0.05, 0.17)],
  ash: [
    plate(bar(-0.5, 0.955, -0.16, 1.095, 0.13, 0.16), 0.08, 0.17), plate(bar(-0.2, 1.08, 0.3, 1.285, 0.17, 0.15), 0.1, 0.18), plate(bar(0.26, 1.27, 0.56, 1.392, 0.1, 0.085), 0.08, 0.18), // its gun
    plate(bar(0.0, 1.14, 0.06, 0.94, 0.1, 0.1), 0.07, 0.17), plate(bar(-0.02, 1.27, 0.14, 1.335, 0.06), 0.06, 0.19),
  ],
}, skull(0, 1.97, 1.08, 0.07));

const devastator = (): Layers => join({
  gun: [
    plate(Array.from({ length: 44 }, (_, i) => { const a = Math.PI * (i / 43) * 1.24 - 0.38, r = i % 4 < 2 ? 0.5 : 0.44; return { x: Math.cos(a) * r, y: 2.06 + Math.sin(a) * r }; }), 0.05, -0.05), // the gear behind its head
    ...both((m) => [plate(m(bar(0.36, 0.75, 0.32, 1.12, 0.26, 0.3)), 0.07, 0), plate(m(bar(0.88, 1.78, 0.98, 1.36, 0.2, 0.18)), 0.07, 0), plate(m(P([0.2, 0], [0.68, 0], [0.7, 0.08], [0.56, 0.2], [0.3, 0.2], [0.2, 0.1])), 0.16, 0.06)]),
    plate(bar(1, 1.4, 1.08, 0.78, 0.3, 0.27), 0.12, 0.08), plate(bar(-0.99, 1.4, -1.02, 0.98, 0.22, 0.26), 0.1, 0.06),
  ],
  grey: [
    plate(whole([0, 1.26], [0.32, 1.26], [0.54, 1.45], [0.62, 1.8], [0.54, 2.12], [0.32, 2.24], [0, 2.24]), 0.1, 0.04, 0.03),
    ...both((m) => [plate(m(P([0.24, 0.16], [0.6, 0.16], [0.56, 0.7], [0.5, 0.78], [0.3, 0.78], [0.26, 0.66])), 0.1, 0.05), plate(m(P([0.13, 0.82], [0.46, 0.8], [0.5, 1.12], [0.4, 1.2], [0.15, 1.2])), 0.08, 0.07)]),
    plate(whole([0, 0.86], [0.09, 0.86], [0.1, 1.2], [0, 1.2]), 0.08, 0.05),
  ],
  ash: [plate(whole([0, 1.32], [0.27, 1.32], [0.44, 1.48], [0.5, 1.74], [0, 1.78]), 0.05, 0.11), ...both((m) => [plate(m(P([0.32, 1.84], [0.52, 1.8], [0.46, 2.08], [0.32, 2.16])), 0.05, 0.1), plate(m(P([0.32, 0.24], [0.52, 0.24], [0.5, 0.6], [0.34, 0.6])), 0.04, 0.11)]), plate(bar(-1.12, 0.86, -0.92, 0.86, 0.22, 0.22), 0.12, 0.09)],
  black: [plate(whole([0, 1.84], [0.2, 1.84], [0.26, 1.95], [0.22, 2.14], [0, 2.16]), 0.03, 0.09, 0), plate(disc(1.02, 0.76, 0.05), 0.02, 0.15, 0), plate(disc(1.13, 0.775, 0.05), 0.02, 0.15, 0), ...[1.06, 0.98, 0.9].map((y) => plate(bar(-1.1, y - 0.18, -0.94, y - 0.18, 0.02), 0.02, 0.155, 0))],
  ember: [plate(whole([0, 1.17], [0.24, 1.17], [0.26, 1.29], [0, 1.29]), 0.05, 0.02, 0)],
  rust: both((m) => [plate(m(P([0.56, 1.74], [1.06, 1.62], [1.2, 1.7], [1.18, 2.02], [1.02, 2.24], [0.58, 2.24])), 0.14, 0.12, 0.03), plate(m(bar(0.18, 1.16, 0.43, 1.16, 0.05)), 0.04, 0.11)]),
  white: [...glyph(0.87, 1.96, 0.3, 0.2), ...glyph(-0.87, 1.96, 0.3, 0.2), plate(disc(0, 1.55, 0.09), 0.012, 0.142, 0)],
  steel: [...both((m) => [plate(m(disc(0.4, 0.79, 0.09)), 0.06, 0.11), plate(m(disc(0.98, 1.38, 0.09)), 0.06, 0.12), ...[[0.5, 1.5], [0.56, 1.76]].map(([x, y]) => plate(m(disc(x, y, 0.022, 8)), 0.02, 0.1, 0))]), plate(bar(1.03, 1.24, 1.07, 0.92, 0.1), 0.04, 0.15)],
}, { black: [plate(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 2 * Math.PI + Math.PI / 2, r = i % 2 ? 0.028 : 0.07; return { x: Math.cos(a) * r, y: 1.55 + Math.sin(a) * r }; }), 0.012, 0.152, 0)] }, skull(0, 2.0, 0.76, 0.12));

const berserker = (): Layers => join({
  gun: [
    ...both((m) => [plate(m(bar(0.33, 0.55, 0.26, 1.02, 0.22, 0.27)), 0.07, 0), plate(m(P([0.18, 0], [0.56, 0], [0.56, 0.08], [0.44, 0.18], [0.24, 0.18], [0.18, 0.08])), 0.14, 0.06), plate(m(bar(0.68, 1.72, 0.84, 1.4, 0.18, 0.16)), 0.07, 0)]),
    // The crown of spikes is what you see first.
    ...both((m) => [[0.3, 2.06, 0.38, 2.62], [0.48, 1.98, 0.7, 2.44], [0.62, 1.86, 0.98, 2.2], [0.13, 2.1, 0.15, 2.52]].map(([a, b, c, d]) => plate(m(bar(a, b, c, d, 0.13, 0.015)), 0.04, -0.03, 0.008))),
  ],
  rust: [
    plate(whole([0, 1.3], [0.24, 1.3], [0.45, 1.46], [0.58, 1.72], [0.54, 1.98], [0.3, 2.12], [0, 2.12]), 0.1, 0.03, 0.03),
    ...both((m) => [plate(m(P([0.5, 1.64], [0.78, 1.58], [0.88, 1.7], [0.8, 1.94], [0.56, 2]))
      , 0.12, 0.1, 0.03), plate(m(P([0.2, 0.62], [0.42, 0.6], [0.4, 1.0], [0.22, 1.02])), 0.05, 0.06)]),
  ],
  grey: [...both((m) => [plate(m(bar(0.36, 0.14, 0.33, 0.56, 0.26, 0.2)), 0.08, 0.04), plate(m(bar(0.83, 1.44, 0.94, 1.12, 0.21, 0.26)), 0.11, 0.09)]), plate(whole([0, 0.92], [0.14, 0.94], [0.34, 1.06], [0.3, 1.18], [0, 1.18]), 0.09, 0.04)],
  ash: [plate(whole([0, 1.38], [0.22, 1.38], [0.38, 1.54], [0.42, 1.76], [0.34, 1.98], [0, 2.02]), 0.05, 0.09)],
  black: [plate(whole([0, 1.44], [0.17, 1.46], [0.25, 1.62], [0.24, 1.84], [0.14, 1.92], [0, 1.92]), 0.02, 0.12, 0), ...both((m) => [plate(m(bar(1.0, 1.02, 1.2, 0.36, 0.06)), 0.02, 0.135, 0)])],
  ember: [plate(whole([0, 1.17], [0.2, 1.17], [0.23, 1.32], [0, 1.32]), 0.05, 0, 0), ...both((m) => [plate(m(bar(0.44, 1.6, 0.36, 1.88, 0.022)), 0.012, 0.12, 0)])],
  steel: [...both((m) => [plate(m(saw(0.95, 1.12, 1.22, 0.28, 0.2, 9)), 0.045, 0.1, 0.01), plate(m(disc(0.33, 0.57, 0.095)), 0.05, 0.09)])],
  bone: both((m) => [plate(m(disc(0.68, 1.79, 0.07)), 0.03, 0.17, 0.01)]),
}, skull(0, 1.7, 0.98, 0.14));

const hulk = (): Layers => join({
  gun: [
    ...both((m) => [plate(m(P([0.3, 0], [0.98, 0], [1, 0.1], [0.82, 0.26], [0.44, 0.26], [0.3, 0.12])), 0.2, 0.08), plate(m(bar(0.58, 0.7, 0.5, 1.05, 0.36, 0.4)), 0.08, 0), plate(m(bar(0.42, 2.26, 0.5, 2.72, 0.17, 0.13)), 0.08, -0.05), plate(m(bar(1.22, 1.86, 1.34, 1.42, 0.28)), 0.08, 0)]),
    plate(bar(1.36, 1.5, 1.46, 0.72, 0.4, 0.34), 0.16, 0.1), plate(bar(-1.36, 1.5, -1.46, 0.72, 0.4, 0.34), 0.16, 0.1),
  ],
  ash: [
    plate(whole([0, 1.0], [0.62, 1.0], [0.8, 1.3], [0.78, 2.0], [0.6, 2.36], [0, 2.4]), 0.12, 0.05, 0.035),
    ...both((m) => [plate(m(P([0.36, 0.2], [0.86, 0.2], [0.82, 0.72], [0.68, 0.84], [0.44, 0.8])), 0.12, 0.07, 0.03)]),
  ],
  grey: [plate(whole([0, 1.12], [0.36, 1.12], [0.5, 1.34], [0.46, 1.76], [0, 1.8]), 0.06, 0.13), plate(whole([0, 1.86], [0.44, 1.86], [0.52, 1.96], [0.44, 2.24], [0, 2.28]), 0.06, 0.12), ...both((m) => [plate(m(P([0.45, 0.3], [0.77, 0.3], [0.74, 0.62], [0.5, 0.64])), 0.05, 0.14), plate(m(bar(0.62, 1.2, 0.66, 1.9, 0.1)), 0.05, 0.12)])],
  black: [plate(whole([0, 1.95], [0.24, 1.95], [0.28, 2.06], [0.2, 2.17], [0, 2.17]), 0.03, 0.16, 0), ...both((m) => [plate(m(disc(1.46, 0.74, 0.12)), 0.02, 0.19, 0), plate(m(disc(1.46, 0.74, 0.06)), 0.02, 0.2, 0)])],
  rust: both((m) => [plate(m(P([0.82, 1.72], [1.42, 1.6], [1.62, 1.72], [1.6, 2.14], [1.36, 2.44], [0.86, 2.4])), 0.18, 0.12, 0.04)]),
  white: [...glyph(1.22, 2.06, 0.42, 0.22), ...glyph(-1.22, 2.06, 0.42, 0.22), ...glyph(0, 1.46, 0.3, 0.17)],
  eye: [plate(bar(-0.13, 2.06, 0.13, 2.06, 0.1), 0.03, 0.19, 0)],
  ember: both((m) => [plate(m(disc(0.505, 2.72, 0.05)), 0.03, 0, 0), plate(m(bar(0.62, 1.04, 0.72, 1.24, 0.03)), 0.012, 0.115, 0)]),
  steel: both((m) => [plate(m(disc(0.64, 0.86, 0.12)), 0.07, 0.13), plate(m(disc(1.35, 1.48, 0.12)), 0.06, 0.19), plate(m(bar(1.42, 1.1, 1.45, 0.86, 0.36, 0.34)), 0.05, 0.17)]),
});

/** One of ours. The two poses: rifle ready, and the salute of Super Earth, a fist beside the helmet. */
const diver = (salute: boolean): Layers => {
  const cape: [number, number][] = salute ? [[-0.3, 1.66], [-0.62, 0.9], [-0.78, 0.18], [-0.52, 0.27], [-0.3, 0.16], [0, 0.28], [0.3, 0.16], [0.52, 0.27], [0.78, 0.18], [0.62, 0.9], [0.3, 1.66]] : [[-0.3, 1.66], [-0.66, 1.1], [-1.02, 0.42], [-0.76, 0.45], [-0.6, 0.28], [-0.3, 0.38], [0, 0.26], [0.3, 0.34], [0.5, 0.5], [0.46, 1.1], [0.32, 1.66]];
  return join({
    cape: [plate(P(...cape), 0.03, -0.08, 0.008)],
    capeDark: [
      plate(P(...cape.map(([x, y], i): [number, number] => [x * 0.83, i === 0 || i === cape.length - 1 ? y - 0.05 : y + (y < 0.6 ? 0.12 : 0)])), 0.012, -0.06, 0),
      ...both((m) => [plate(m(bar(0.22, 0.3, 0.16, 0.95, 0.2, 0.25)), 0.08, 0), plate(m(P([0.1, 0], [0.38, 0], [0.38, 0.08], [0.33, 0.34], [0.14, 0.34], [0.1, 0.1])), 0.12, 0.05)]),
    ],
    gun: [
      plate(whole([0, 0.78], [0.14, 0.72], [0.36, 0.74], [0.3, 1.08], [0.27, 1.24], [0, 1.24]), 0.08, 0.05), // coat
      plate(whole([0, 1.18], [0.24, 1.18], [0.36, 1.4], [0.38, 1.62], [0.22, 1.72], [0, 1.72]), 0.1, 0.07, 0.03),
      ...(salute ? [plate(bar(-0.46, 1.56, -0.7, 1.4, 0.17, 0.15), 0.08, 0.06), plate(bar(-0.7, 1.38, -0.66, 1.84, 0.15, 0.11), 0.08, 0.12), plate(bar(0.48, 1.52, 0.52, 1.12, 0.16, 0.13), 0.08, 0.05), plate(bar(0.52, 1.12, 0.5, 0.82, 0.13, 0.1), 0.08, 0.06)]
        : both((m) => [plate(m(bar(0.48, 1.54, 0.55, 1.2, 0.16, 0.13)), 0.08, 0.05)])),
    ],
    ash: salute ? [plate(disc(0.5, 0.78, 0.075, 8), 0.08, 0.07), plate(P([-0.74, 1.87], [-0.57, 1.87], [-0.555, 2.0], [-0.6, 2.05], [-0.72, 2.05], [-0.76, 1.99]), 0.09, 0.14, 0.02)] : [
      plate(bar(0.55, 1.2, 0.2, 1.22, 0.14, 0.12), 0.08, 0.12), plate(bar(-0.55, 1.2, -0.3, 1.04, 0.14, 0.12), 0.08, 0.12),
      plate(bar(-0.5, 0.94, -0.16, 1.1, 0.12, 0.16), 0.08, 0.19), plate(bar(-0.18, 1.09, 0.34, 1.33, 0.16, 0.14), 0.1, 0.2), plate(bar(0.02, 1.16, 0.09, 0.95, 0.1), 0.07, 0.19),
    ],
    grey: [plate(whole([0, 1.24], [0.19, 1.26], [0.28, 1.42], [0.22, 1.56], [0, 1.52]), 0.05, 0.13), ...both((m) => [plate(m(bar(0.23, 0.36, 0.24, 0.52, 0.17, 0.19)), 0.08, 0.06)])],
    yellow: [
      ...both((m) => [plate(m(P([0.36, 1.46], [0.58, 1.38], [0.62, 1.54], [0.52, 1.7], [0.36, 1.7])), 0.09, 0.11), plate(m(bar(0.3, 1.42, 0.22, 1.64, 0.045)), 0.03, 0.14, 0.006), plate(m(bar(0.355, 0.745, 0.15, 0.725, 0.04)), 0.03, 0.1, 0.006), plate(m(bar(0.13, 0.73, 0.045, 1.1, 0.035)), 0.03, 0.1, 0.006), plate(m(P([0.15, 0.5], [0.33, 0.5], [0.34, 0.62], [0.24, 0.68], [0.14, 0.62])), 0.06, 0.11)]),
      plate(whole([0, 2.19], [0.05, 2.18], [0.05, 2.3], [0, 2.305]), 0.03, 0.155, 0.006), // stripe over the helmet
    ],
    black: [plate(whole([0, 1.66], [0.1, 1.66], [0.12, 1.82], [0, 1.82]), 0.06, 0.04), plate(whole([0, 1.13], [0.3, 1.13], [0.3, 1.2], [0, 1.2]), 0.05, 0.11), plate(whole([0, 1.86], [0.12, 1.88], [0.17, 1.99], [0.17, 2.1], [0, 2.13]), 0.02, 0.15, 0)],
    pale: [plate(whole([0, 1.79], [0.12, 1.79], [0.2, 1.9], [0.225, 2.06], [0.19, 2.21], [0.1, 2.295], [0, 2.31]), 0.09, 0.095, 0.03)],
    white: [plate(whole([0, 1.56], [0.05, 1.58], [0.17, 1.625], [0.05, 1.62], [0, 1.61]), 0.012, 0.137, 0)],
    visor: both((m) => [plate(m(P([0.02, 1.98], [0.13, 2.0], [0.145, 2.075], [0.02, 2.06])), 0.012, 0.166, 0)]),
    steel: [plate(whole([0, 1.8], [0.07, 1.8], [0.085, 1.9], [0, 1.93]), 0.05, 0.17, 0.01), plate(whole([0, 1.13], [0.045, 1.13], [0.045, 1.2], [0, 1.2]), 0.02, 0.145, 0), ...(salute ? [] : [plate(bar(0.33, 1.325, 0.6, 1.45, 0.05), 0.05, 0.2)])],
  });
};

/** A Trooper that found a cape. */
const spy = (): Layers => join(trooper(), {
  cape: [plate(P([-0.32, 1.72], [-0.68, 1.1], [-0.98, 0.34], [-0.7, 0.42], [-0.46, 0.26], [-0.16, 0.38], [0.16, 0.24], [0.46, 0.38], [0.8, 0.3], [0.62, 1.1], [0.32, 1.72]), 0.03, -0.08, 0.008), plate(whole([0, 1.68], [0.3, 1.7], [0.3, 1.78], [0, 1.8]), 0.05, 0.075)],
  wood: [plate(P([-0.56, 0.98], [0.58, 1.04], [0.56, 1.5], [-0.58, 1.44]), 0.03, 0.27, 0.006)],
  black: both((m) => [plate(m(bar(0.36, 1.44, 0.16, 1.74, 0.014)), 0.01, 0.25, 0)]),
});

const HOLES: Point[] = P([-0.1, 1.4], [0.16, 1.47], [0.02, 1.6], [-0.2, 1.57], [0.05, 1.31], [0.13, 1.65]);
/** How far forward the chest of each one is, where the holes go. */
const FRONT: Record<Figure, number> = { trooper: 0.14, spy: 0.31, devastator: 0.17, berserker: 0.17, hulk: 0.2, diver: 0.21, salute: 0.21 };
/** Taller than life, so they read from where you stand. */
export const SCALE = 1.4;
/** Half width and height of each, stood up. For fingers. */
export const SIZE: Record<Figure, Point> = { trooper: { x: 0.68, y: 2.25 }, spy: { x: 0.85, y: 2.25 }, devastator: { x: 1.18, y: 2.55 }, berserker: { x: 1.15, y: 2.6 }, hulk: { x: 1.45, y: 2.5 }, diver: { x: 0.8, y: 2.35 }, salute: { x: 0.8, y: 2.35 } };

export interface Plate { group: T.Group; holes: T.Object3D }
export class Targets {
  private paint: Paints;
  private made = new Map<Figure, [T.Material, T.BufferGeometry][]>();
  private punched: T.BufferGeometry;
  private rim: T.BufferGeometry;
  private hole = new T.MeshBasicMaterial({ color: 0x020202 });
  constructor(k: Kit) {
    this.paint = paints(k);
    this.punched = mergeGeometries(HOLES.map((p) => plate(disc(p.x, p.y, 0.034, 9), 0.004, 0, 0)))!;
    this.rim = mergeGeometries(HOLES.map((p, i) => plate(disc(p.x, p.y, 0.058, 7 + (i % 3)), 0.004, -0.004, 0)))!;
  }
  make(figure: Figure): Plate {
    let parts = this.made.get(figure);
    if (!parts) {
      const big = figure === 'hulk' ? 0.9 : 1, layers = { // or it does not fit its slot
         trooper, spy, devastator, berserker, hulk, diver: () => diver(false), salute: () => diver(true) }[figure]();
      parts = (Object.entries(layers) as [Paint, T.BufferGeometry[]][]).map(([p, list]) => [this.paint[p], mergeGeometries(list)!.scale(big, big, 1)]);
      // The plate it is all bolted to stands on a bar.
      parts.push([this.paint.steel, mergeGeometries([block(0, -0.12, -0.02, 0.9, 0.2, 0.08), block(-0.24, 0.2, -0.07, 0.07, 0.6, 0.05), block(0.24, 0.2, -0.07, 0.07, 0.6, 0.05)])!]);
      this.made.set(figure, parts);
    }
    const group = new T.Group(), holes = new T.Group();
    for (const [m, g] of parts) { const o = new T.Mesh(g, m); o.castShadow = !(m instanceof T.MeshBasicMaterial); o.receiveShadow = o.castShadow; group.add(o); }
    if (figure === 'spy') { const n = stencil('NOT A BOT', 1.06, 0.34, '#1a1410'); n.position.set(0, 1.24, 0.306); n.rotation.z = 0.053; group.add(n); }
    holes.add(new T.Mesh(this.rim, this.paint.steel), new T.Mesh(this.punched, this.hole));
    holes.position.set(0, figure === 'spy' ? -0.23 : 0, FRONT[figure]);
    group.add(holes);
    group.scale.setScalar(SCALE);
    return { group, holes };
  }
}
