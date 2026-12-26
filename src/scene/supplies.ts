import * as T from 'three/webgpu';
import { attribute, positionGeometry, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Stuff } from '../game/pack';
import type { Point } from '../game/parts';
import { block, patches, plate, turned } from './gear';

// Everything that goes into a resupply box, small enough to have a hundred of each. One meter is one unit, and
// everything lies along x. The paint is in the corners of the shapes, so all of it shares one material.

type Paint = [hex: number, rough: number, metal: number];
const P = {
  gun: [0x3a4044, 0.42, 0.65], black: [0x15181a, 0.75, 0.1], brass: [0xe0a73f, 0.28, 0.9], copper: [0xc8683a, 0.32, 0.9], steel: [0xb4bbbd, 0.3, 0.9], mustard: [0xd39a1c, 0.5, 0.15], yellow: [0xf0cf2e, 0.5, 0.05],
  orange: [0xd9541a, 0.5, 0.1], olive: [0x6d7550, 0.55, 0.2], sand: [0xa79b78, 0.6, 0.15], white: [0xe9e6da, 0.4, 0], tea: [0x5a2a10, 0.15, 0], blue: [0x1f438f, 0.7, 0], gold: [0xe2b651, 0.6, 0.1], leather: [0x3c2a1d, 0.6, 0], red: [0xc22a22, 0.45, 0.05],
} satisfies Record<string, Paint>;

const paint = (g: T.BufferGeometry, [hex, rough, metal]: Paint) => {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new T.Color(hex);
  q.deleteAttribute('uv');
  q.setAttribute('color', new T.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  q.setAttribute('feel', new T.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => (i % 2 ? metal : rough)), 2));
  return q;
};
const all = (...parts: [Paint, ...T.BufferGeometry[]][]) => mergeGeometries(parts.flatMap(([p, ...list]) => list.map((g) => paint(g, p))))!;
const lie = (steps: [number, number][], sides = 12) => turned(steps, 0, 0, sides);
const shape = (list: number[][]): Point[] => list.map(([x, y]) => ({ x, y }));

/** A curved magazine, with its top rounds showing. */
function mag(): T.BufferGeometry {
  const body = shape([[-0.17, -0.05], [-0.02, -0.066], [0.15, -0.045], [0.15, 0.055], [-0.02, 0.034], [-0.17, 0.05]]);
  return all([P.gun, plate(body, 0.062, 0, 0.01)], [P.black, block(-0.175, 0, 0, 0.03, 0.115, 0.074, 0.008), ...[-0.1, -0.05, 0, 0.05, 0.1].map((x) => block(x, -0.008, 0, 0.012, 0.08, 0.068, 0.002))],
    [P.yellow, block(0.115, 0.005, 0, 0.022, 0.098, 0.066, 0.002)], [P.brass, ...[-0.016, 0.016].map((z) => turned([[0, 0], [0, 0.014], [0.05, 0.014], [0.062, 0.009]], 0, 0, 7).rotateZ(Math.PI / 2).translate(0.158, -0.035, z))]);
}
function shell(): T.BufferGeometry {
  return all([P.brass, lie([[-0.17, 0], [-0.17, 0.047], [-0.155, 0.047], [-0.15, 0.04], [-0.14, 0.044], [0.03, 0.041], [0.05, 0.034], [0.06, 0.034]])], [P.olive, lie([[0.05, 0.033], [0.09, 0.034], [0.15, 0.022], [0.18, 0]])], [P.orange, lie([[0.066, 0.0352], [0.086, 0.0352]])]);
}
function grenade(): T.BufferGeometry {
  return all([P.black, lie([[-0.12, 0], [-0.12, 0.05], [-0.11, 0.058], [-0.075, 0.058], [-0.065, 0.049], [-0.055, 0.058], [-0.015, 0.058], [-0.005, 0.049], [0.005, 0.058], [0.05, 0.058], [0.06, 0.05], [0.06, 0]])],
    [P.orange, lie([[-0.095, 0.059], [-0.082, 0.059]]), lie([[0.05, 0.057], [0.05, 0.0595], [0.063, 0.0595], [0.063, 0]])], [P.steel, lie([[0.06, 0.04], [0.085, 0.038], [0.09, 0.02], [0.13, 0.018], [0.13, 0]]), block(0.075, 0.05, 0, 0.13, 0.014, 0.03, 0.004), block(0.0, 0.07, 0, 0.09, 0.012, 0.028, 0.004)]);
}
function stim(): T.BufferGeometry {
  return all([P.black, lie([[-0.19, 0], [-0.19, 0.045], [-0.17, 0.045], [-0.17, 0]]), lie([[-0.12, 0.036], [-0.12, 0.04], [-0.07, 0.04], [-0.07, 0.036]]), lie([[0.02, 0.036], [0.02, 0.041], [0.08, 0.041], [0.08, 0]])],
    [P.mustard, lie([[-0.17, 0.03], [-0.125, 0.03]]), lie([[-0.07, 0.039], [0.02, 0.039]]), lie([[0.08, 0.041], [0.09, 0.034], [0.09, 0]])], [P.white, block(-0.025, 0, 0.038, 0.05, 0.016, 0.006, 0.001), block(-0.025, 0, 0.038, 0.016, 0.05, 0.006, 0.001)], [P.steel, lie([[0.09, 0.022], [0.115, 0.014], [0.12, 0.006], [0.2, 0.004], [0.205, 0]], 8)]);
}
function rocket(): T.BufferGeometry {
  return all([P.olive, lie([[0.02, 0.02], [0.03, 0.082], [0.15, 0.085], [0.25, 0.036], [0.25, 0]], 16)], [P.yellow, lie([[0.06, 0.0845], [0.085, 0.0852]], 16)], [P.gun, lie([[-0.36, 0], [-0.36, 0.032], [-0.03, 0.032], [0.025, 0.075]]), ...[0, 1, 2, 3].map((i) => plate(shape([[-0.35, 0.02], [-0.22, 0.02], [-0.25, 0.115], [-0.35, 0.115]]), 0.01, 0, 0).rotateX((i * Math.PI) / 2 + 0.4))],
    [P.steel, lie([[0.25, 0.034], [0.31, 0.024], [0.33, 0]])], [P.red, lie([[-0.2, 0.0335], [-0.17, 0.0335]])]);
}
/** A belt of rounds that has given up and hangs over the side. */
function belt(): T.BufferGeometry {
  const brass: T.BufferGeometry[] = [], tips: T.BufferGeometry[] = [], links: T.BufferGeometry[] = [];
  for (let i = 0; i < 13; i++) {
    const a = i / 12, x = -0.36 + a * 0.72, y = 0.055 * Math.sin(a * 7), put = (g: T.BufferGeometry) => g.rotateZ(Math.PI / 2 + 0.38 * Math.cos(a * 7)).translate(x, y, 0);
    brass.push(put(turned([[-0.085, 0], [-0.085, 0.021], [0.03, 0.021], [0.045, 0.013]], 0, 0, 8))); tips.push(put(turned([[0.043, 0.012], [0.07, 0.009], [0.095, 0]], 0, 0, 8)));
    links.push(put(block(-0.02, 0, 0, 0.03, 0.062, 0.05, 0.004)));
  }
  return all([P.brass, ...brass], [P.copper, ...tips], [P.black, ...links]);
}
/** A cup of tea. Nobody can say who put it in. */
function mug(): T.BufferGeometry {
  return all([P.white, lie([[-0.1, 0], [-0.1, 0.072], [-0.09, 0.08], [0.1, 0.082], [0.1, 0.07], [0.07, 0.068]], 20), new T.TorusGeometry(0.052, 0.013, 8, 16).translate(0, 0.1, 0)], [P.blue, lie([[-0.03, 0.0818], [0.04, 0.0826]], 20)], [P.gold, lie([[-0.042, 0.0815], [-0.03, 0.0819]], 20), lie([[0.04, 0.0825], [0.052, 0.0828]], 20)], [P.tea, lie([[0.072, 0.07], [0.072, 0]], 20)]);
}
/** On a stick, for the end of a mission. */
function flag(): T.BufferGeometry {
  const cloth = new T.PlaneGeometry(0.34, 0.24, 12, 1), p = cloth.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.022 * Math.sin((p.getX(i) + 0.17) * 19));
  cloth.computeVertexNormals();
  const star = shape(Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.03 : 0.072; return [Math.cos(a) * r, Math.sin(a) * r]; }));
  const hung = (g: T.BufferGeometry) => g.rotateZ(-Math.PI / 2).translate(0.27, -0.182, 0);
  const back = cloth.clone().scale(1, 1, -1).translate(0, 0, -0.004); back.index!.array.reverse(); back.computeVertexNormals();
  return all([P.steel, lie([[-0.42, 0], [-0.42, 0.01], [0.46, 0.01], [0.46, 0]], 8)], [P.gold, lie([[0.45, 0], [0.45, 0.02], [0.49, 0.02], [0.5, 0]], 10), hung(block(0, 0.125, 0, 0.34, 0.014, 0.05, 0.003)), hung(block(0, -0.119, 0, 0.34, 0.014, 0.05, 0.003))], [P.blue, hung(cloth), hung(back)], [P.white, hung(plate(star, 0.05, 0, 0))]);
}
function boot(): T.BufferGeometry {
  return all([P.leather, plate(shape([[-0.17, -0.06], [0.1, -0.06], [0.14, -0.045], [0.155, 0], [0.1, 0.03], [0.02, 0.055], [-0.02, 0.22], [-0.16, 0.22]]), 0.115, 0, 0.03)], [P.black, plate(shape([[-0.175, -0.09], [0.12, -0.09], [0.16, -0.07], [0.15, -0.05], [-0.175, -0.05]]), 0.125, 0, 0.01), plate(shape([[-0.165, 0.205], [-0.015, 0.205], [-0.02, 0.235], [-0.165, 0.235]]), 0.12, 0, 0.012)], [P.sand, ...[0.03, 0.07, 0.11, 0.15].map((y, i) => block(0.008 - i * 0.012, y, 0, 0.02, 0.012, 0.095, 0.003))]);
}

/** The box itself, open at the top, from its bottom up, and the lid from its underside up. x is across. */
export const BOX = { w: 1, h: 0.4, d: 0.58, lid: 0.085 };
const upright = (g: T.BufferGeometry) => g.rotateX(-Math.PI / 2); // from lying flat to standing up: z becomes y
const mark = (z: number, h: number) => [-1, 0, 1].map((i) => plate([[-0.09, -0.5], [0.09, -0.5], [0.09, 0.12], [0.045, 0.34], [0, 0.5], [-0.045, 0.34], [-0.09, 0.12]].map(([a, b]) => ({ x: i * h * 0.27 + a * h, y: b * h })), 0.006, z, 0));
export function tub(): T.BufferGeometry {
  const { w, h, d } = BOX, x = w / 2, z = d / 2, wall = (cx: number, cz: number, lx: number, lz: number, y0: number, y1: number) => block(cx, (y0 + y1) / 2, cz, lx, y1 - y0, lz, 0.012);
  return all(
    [P.yellow, wall(0, z - 0.02, w - 0.13, 0.05, 0.03, h - 0.035), wall(0, -z + 0.02, w - 0.13, 0.05, 0.03, h - 0.035)],
    [P.gun, wall(-x + 0.035, 0, 0.09, d, 0, h - 0.01), wall(x - 0.035, 0, 0.09, d, 0, h - 0.01), wall(0, 0, w - 0.06, d - 0.03, 0, 0.05), wall(0, z - 0.012, w - 0.1, 0.05, h - 0.055, h - 0.01), wall(0, -z + 0.012, w - 0.1, 0.05, h - 0.055, h - 0.01), wall(0, z - 0.012, w - 0.1, 0.05, 0, 0.045)],
    [P.black, ...mark(z + 0.007, 0.17).map((g) => g.translate(0, h / 2 - 0.01, 0)), wall(0, 0, w - 0.1, d - 0.08, 0.04, 0.09)],
    [P.steel, ...[-1, 1].flatMap((s) => [wall(s * (x - 0.09), z + 0.004, 0.03, 0.018, 0.05, h - 0.05), wall(s * (x - 0.12), z + 0.004, 0.07, 0.018, 0.05, 0.085), wall(s * (x - 0.12), z + 0.004, 0.07, 0.018, h - 0.09, h - 0.055)])],
  );
}
export function lid(): T.BufferGeometry {
  const { w, d, lid: t } = BOX, x = w / 2, z = d / 2;
  return all(
    [P.yellow, block(0, t / 2 + 0.008, 0, w - 0.12, t - 0.01, d - 0.02, 0.018)],
    [P.gun, ...[-1, 1].map((s) => block(s * (x - 0.03), t / 2, 0, 0.09, t, d + 0.02, 0.02)), block(0, 0.02, 0, w - 0.1, 0.04, d + 0.012, 0.012)],
    [P.black, ...mark(0, 0.3).map((g) => upright(g).translate(0, t + 0.006, 0))],
    [P.steel, ...[-1, 1].flatMap((s) => [-1, 1].map((q) => block(s * (x - 0.13), t, q * (z - 0.05), 0.12, 0.02, 0.05, 0.005)))],
  );
}
/** Hangs from the front of the lid by its top edge. */
export const clasp = (): T.BufferGeometry => all([P.steel, block(0, -0.075, 0.012, 0.1, 0.16, 0.022, 0.006), block(0, -0.16, 0.022, 0.12, 0.03, 0.035, 0.008), block(0, 0.0, 0.006, 0.13, 0.03, 0.04, 0.008)], [P.red, block(0, -0.085, 0.026, 0.06, 0.075, 0.008, 0.003)]);

export const SUPPLIES: Record<Stuff, () => T.BufferGeometry> = { mag, stim, grenade, shell, rocket, belt, mug, flag, boot };
/** About how thick each one is, lying down. */
export const THICK: Record<Stuff, number> = { mag: 0.05, stim: 0.045, grenade: 0.06, shell: 0.047, rocket: 0.1, belt: 0.03, mug: 0.085, flag: 0.02, boot: 0.06 };

/** What all of it is painted with. */
export function supplyPaint(): T.MeshStandardNodeMaterial {
  const m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide }), at = attribute<'vec3'>('color', 'vec3'), feel = attribute<'vec2'>('feel', 'vec2'), p = positionGeometry;
  const smudge = patches(vec2(p.x.add(p.z.mul(0.7)), p.y.sub(p.z.mul(0.4))).mul(1.7)), grain = patches(vec2(p.x.add(p.z), p.y.sub(p.z)).mul(9));
  m.colorNode = at.mul(smudge.mul(0.16).add(grain.mul(0.06)).add(0.8)).mul(vec3(1));
  m.roughnessNode = feel.x.add(smudge.sub(0.5).mul(0.12));
  m.metalnessNode = feel.y;
  return m;
}
