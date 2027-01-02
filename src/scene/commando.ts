import * as T from 'three/webgpu';
import { drum, rod } from './emplacement';
import { ball, bare } from './fillings';
import { block, plate } from './gear';
import { Batch, type Coat } from './paint';

// The MLS-4X Commando, after its picture on the Helldivers Wiki: a long box around four tubes, slots along its upper edge, a perforated panel at the back,
// and under it a shoulder rest, a grip and a second grip in front. One meter is one unit. Its zero is the middle of the box, and it points toward -z.

export const COMMANDO = { long: 0.92, half: 0.115, muzzle: -0.47, tail: 0.45, tube: 0.056 };
const { half: H, muzzle: M, tube: TUBE } = COMMANDO;
const PAINT: Coat = { hex: 0x57554d, rough: 0.5, metal: 0.4, scale: 0.3, worn: 0.8 }, DEEP: Coat = { hex: 0x26272a, rough: 0.55, metal: 0.35, scale: 0.3, worn: 0.5 }, STEEL: Coat = { hex: 0xa9adae, rough: 0.24, metal: 0.9, scale: 0.4, worn: 0 }, YELLOW: Coat = { hex: 0xd6a51a, rough: 0.5, metal: 0.1, scale: 0.3, worn: 0.5 }, BLACK: Coat = { hex: 0x0a0b0c, rough: 0.9, metal: 0, worn: 0 };
const SPOTS = [[-TUBE, -TUBE], [TUBE, -TUBE], [-TUBE, TUBE], [TUBE, TUBE]];
/** A shape seen from the side, `u` from the muzzle to the tail, as thick as `thick`, with its middle at `x`. */
const side = (points: number[][], x: number, thick: number, holes: number[][][] = [], bevel = 0.003) => { const at = (l: number[][]) => l.map(([u, v]) => ({ x: u, y: v })); return plate(at(points), thick, -thick / 2, bevel, holes.map(at)).rotateY(-Math.PI / 2).translate(x, 0, 0); };
const round = (r: number, x: number, y: number, n = 22) => Array.from({ length: n }, (_, i) => ({ x: x + r * Math.cos((i / n) * 6.2832), y: y + r * Math.sin((i / n) * 6.2832) }));

/** With `far`, one that stands at the back: the same box with fewer corners, and nothing in its tubes. */
export function commando(far = false): T.BufferGeometry {
  const b = new Batch(), sides = far ? 10 : 20;
  // The four tubes, and a missile in each of them.
  for (const [x, y] of SPOTS) {
    b.add(STEEL, drum([[0.044, M + 0.02], [0.049, M + 0.02], [0.049, 0.45], [0.046, 0.45]], sides).rotateX(Math.PI / 2).translate(x, y, 0));
    b.add(BLACK, drum([[0.043, 0.28], [0.043, M + 0.02]], sides).rotateX(Math.PI / 2).translate(x, y, 0), bare(new T.CircleGeometry(0.047, 20)).translate(x, y, 0.44));
    if (far) continue;
    b.add({ hex: 0xb8331f, rough: 0.45, metal: 0.1, worn: 0 }, ball(0.03, x, y, M + 0.1, 1, 1, 1.5, 12)); b.add(STEEL, rod([x, y, M + 0.1], [x, y, M + 0.16], 0.037, 14), drum([[0.05, 0.395], [0.054, 0.4], [0.054, 0.412], [0.05, 0.417]], sides).rotateX(Math.PI / 2).translate(x, y, 0));
  }
  // Both faces with their four holes.
  const face = [[-H + 0.02, -H], [H - 0.02, -H], [H, -H + 0.02], [H, H - 0.02], [H - 0.02, H], [-H + 0.02, H], [-H, H - 0.02], [-H, -H + 0.02]].map(([x, y]) => ({ x, y })), holes = SPOTS.map(([x, y]) => round(0.0455, x, y, sides));
  b.add(PAINT, plate(face, 0.05, M, 0.004, holes), plate(face, 0.02, 0.33, 0.003, SPOTS.map(([x, y]) => round(0.05, x, y, sides))));
  if (!far) { for (const [x, y] of SPOTS) b.add(DEEP, bare(new T.RingGeometry(0.0455, 0.0515, 22).rotateY(Math.PI)).translate(x, y, M - 0.0012));
  for (const x of [-1, 1]) for (const y of [-1, 1]) b.add(STEEL, ball(0.0055, x * 0.1, y * 0.1, M - 0.001, 1, 1, 0.5, 8)); b.add(STEEL, ball(0.0065, 0, 0, M - 0.001, 1, 1, 0.5, 8)); }
  // The top, and the two sides: slots that lean, and a window that shows the tubes.
  b.add(PAINT, block(0, H - 0.006, -0.06, 2 * H - 0.016, 0.014, 0.8, 0.003), block(0, H + 0.008, 0.02, 0.09, 0.016, 0.34, 0.004)); b.add(DEEP, block(0, H + 0.017, 0.02, 0.06, 0.006, 0.28, 0.002));
  const slots = Array.from({ length: 8 }, (_, i) => { const u = -0.39 + i * 0.048; return [[u, 0.03], [u + 0.022, 0.03], [u + 0.037, 0.054], [u + 0.015, 0.054]]; });
  for (const s of [-1, 1]) {
    const x = s * (H - 0.007), out = s * (H + 0.0005);
    b.add(PAINT, side([[M + 0.04, -H], [-0.33, -H], [-0.24, -0.018], [-0.02, -0.018], [0.06, -H], [0.2, -H], [0.21, -0.07], [0.33, -0.07], [0.35, -0.05], [0.35, H - 0.01], [0.34, H], [M + 0.04, H]], x, 0.014, slots));
    b.add(PAINT, side([[-0.01, 0.052], [0.155, 0.052], [0.155, 0.002], [0.1, -0.02], [0.07, -0.02]], s * (H + 0.002), 0.01), block(s * (H + 0.002), 0.06, 0.262, 0.01, 0.075, 0.15, 0.003), block(s * (H + 0.004), -0.06, 0.13, 0.014, 0.07, 0.13, 0.004));
    if (far) continue;
    b.add(BLACK, ...Array.from({ length: 24 }, (_, i) => rod([out, 0.036 + (i % 4) * 0.0155, 0.2 + Math.floor(i / 4) * 0.022 + (i % 2) * 0.011], [s * (H + 0.0078), 0.036 + (i % 4) * 0.0155, 0.2 + Math.floor(i / 4) * 0.022 + (i % 2) * 0.011], 0.0052, 6)), ...[0.02, 0.034].map((v) => block(s * (H + 0.0005), -0.02 - v, 0.15, 0.003, 0.006, 0.075, 0.001)));
    b.add(YELLOW, block(s * (H + 0.001), -0.025, 0.295, 0.006, 0.036, 0.062, 0.002)); b.add({ hex: 0xd6a51a, tile: 'hazard', rough: 0.5, scale: 0.05 }, block(s * (H + 0.009), -0.088, 0.13, 0.006, 0.014, 0.12, 0.001));
    b.add(STEEL, rod([s * H, -0.022, 0.215], [s * (H + 0.008), -0.022, 0.215], 0.016, 16)); b.add(YELLOW, rod([s * H, -0.022, 0.215], [s * (H + 0.009), -0.022, 0.215], 0.007, 10));
    // The skull.
    const white: Coat = { hex: 0xdcdcd2, rough: 0.7, metal: 0, worn: 0 }, z = 0.085; b.add(white, ball(0.0125, s * (H + 0.0075), 0.027, z, 0.18, 0.95, 1, 12), block(s * (H + 0.0075), 0.014, z, 0.004, 0.011, 0.013, 0.001)); b.add(BLACK, ball(0.0035, s * (H + 0.0095), 0.026, z - 0.005, 0.3, 1, 1, 6), ball(0.0035, s * (H + 0.0095), 0.026, z + 0.005, 0.3, 1, 1, 6));
  }
  // What it is carried by: the rest for the shoulder, a grip with its guard, and the one in front.
  b.add(DEEP, side([[-0.19, -H], [0.2, -H], [0.2, -H - 0.02], [0.13, -H - 0.028], [0.085, -H - 0.06], [0.075, -H - 0.12], [0.035, -H - 0.12], [0.03, -H - 0.1], [-0.02, -H - 0.1], [-0.11, -H - 0.1], [-0.125, -H - 0.12], [-0.15, -H - 0.11], [-0.16, -H - 0.03], [-0.19, -H - 0.02]], 0, 0.034, [[[-0.03, -H - 0.025], [-0.03, -H - 0.085], [-0.1, -H - 0.085], [-0.13, -H - 0.025]]], 0.004));
  b.add(PAINT, block(0, -H - 0.012, -0.28, 0.06, 0.024, 0.1, 0.004)); b.add(BLACK, block(0, -H - 0.07, -0.28, 0.034, 0.1, 0.034, 0.006)); b.add(DEEP, ...[0, 1, 2, 3].map((i) => block(0, -H - 0.045 - i * 0.02, -0.28, 0.037, 0.006, 0.037, 0.001)));
  return b.build();
}
