import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ThingKind } from '../game/fluid';
import { assemble, block, finish, type Kit } from './gear';

// What people leave lying about in a lab. Everything is about as big as the rules say it is, with its middle at zero.

const bare = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
const lathe = (steps: [number, number][], sides = 26) => bare(new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides));
const lump = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => bare(new T.SphereGeometry(r, 20, 14).scale(sx, sy, sz).translate(x, y, z));
const bend = (points: number[][], r: number, sides = 10) => bare(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 24, r, sides));

export function clutter(k: Kit): Record<ThingKind, T.Group> {
  const more = {
    white: finish(0xe8e6dc, { rough: 0.35, metal: 0, worn: 0.05 }), duck: finish(0xf6c81a, { rough: 0.35, metal: 0, worn: 0.02 }), beak: finish(0xf0641e, { rough: 0.45, metal: 0, worn: 0.02 }), red: finish(0xc4311f, { rough: 0.45, metal: 0.05, worn: 0.15 }),
    leather: finish(0x5d4029, { rough: 0.6, metal: 0, worn: 0.12, bare: 0x96724f }), wood: finish(0xb98a52, { rough: 0.7, metal: 0, worn: 0.1 }), dark: new T.MeshStandardMaterial({ color: 0x140c08, roughness: 0.18 }),
  };
  /** A group of meshes, one for each material. */
  const of = (...list: [T.Material, T.BufferGeometry[]][]) => { const g = new T.Group(); for (const [m, parts] of list) { const o = new T.Mesh(mergeGeometries(parts)!, m); o.castShadow = o.receiveShadow = true; g.add(o); } return g; };
  return {
    mug: of(
      [more.white, [lathe([[0, -0.075], [0.058, -0.075], [0.064, -0.068], [0.066, 0.078], [0.062, 0.082], [0.057, 0.076], [0.056, -0.05], [0, -0.055]]), bend([[0.062, 0.05, 0], [0.105, 0.045, 0], [0.112, 0, 0], [0.095, -0.035, 0], [0.062, -0.04, 0]], 0.0095)]],
      [more.red, [lathe([[0.0655, 0.018], [0.0672, 0.02], [0.0672, 0.046], [0.0655, 0.048]])]], [more.dark, [lathe([[0, 0.05], [0.057, 0.05]])]]),
    duck: of(
      [more.duck, [lump(0.085, 0, -0.03, 0, 1.15, 0.82, 0.95), lump(0.058, 0.045, 0.062, 0), lump(0.04, -0.09, 0.002, 0, 1.3, 0.8, 0.8), ...[0.07, -0.07].map((z) => lump(0.045, -0.01, -0.02, z, 1.25, 0.7, 0.4))]],
      [more.beak, [lump(0.028, 0.108, 0.052, 0, 1.25, 0.42, 1)]], [more.dark, [0.034, -0.034].map((z) => lump(0.0095, 0.082, 0.082, z))]),
    boot: of(
      [more.leather, [bare(new T.CylinderGeometry(0.052, 0.05, 0.16, 20, 1, true).scale(1.05, 1, 0.95).translate(-0.045, 0.055, 0)), lump(0.056, -0.04, -0.05, 0, 1.05, 0.85, 0.9), lump(0.052, 0.045, -0.065, 0, 1.55, 0.66, 0.95)]],
      [k.rubber, [block(0.018, -0.104, 0, 0.215, 0.026, 0.1, 0.01), block(-0.055, -0.118, 0, 0.07, 0.02, 0.095, 0.006), lathe([[0.05, 0.128], [0.058, 0.13], [0.058, 0.145], [0.05, 0.147]]).translate(-0.045, 0, 0)]],
      [more.wood, [0, 1, 2, 3].map((i) => bend([[-0.012 + i * 0.006, 0.075 - i * 0.032, 0.04], [0.006 + i * 0.007, 0.078 - i * 0.032, 0], [-0.012 + i * 0.006, 0.075 - i * 0.032, -0.04]], 0.0045, 6))]),
    wrench: assemble(k, { steel: [block(0, 0, 0, 0.15, 0.03, 0.016, 0.005), ...[-1, 1].flatMap((s) => [block(s * 0.085, 0, 0, 0.035, 0.058, 0.02, 0.006), block(s * 0.107, 0.021, 0, 0.032, 0.018, 0.02, 0.005), block(s * 0.107, -0.021, 0, 0.032, 0.018, 0.02, 0.005)])] }),
    can: of([k.steel, [lathe([[0, -0.073], [0.045, -0.073], [0.05, -0.066], [0.05, 0.066], [0.045, 0.074], [0.041, 0.07], [0, 0.07]])]], [more.red, [lathe([[0.0502, -0.05], [0.0508, -0.049], [0.0508, 0.049], [0.0502, 0.05]])]]),
    plunger: of([more.red, [lathe([[0.062, -0.125], [0.068, -0.12], [0.06, -0.075], [0.034, -0.045], [0.016, -0.036], [0, -0.034]])]], [more.wood, [lathe([[0, 0.14], [0.012, 0.138], [0.013, -0.04], [0, -0.04]], 14)]]),
    roll: of(
      [more.white, [lathe([[0.022, -0.05], [0.066, -0.05], [0.068, -0.046], [0.068, 0.046], [0.066, 0.05], [0.022, 0.05]], 30).rotateX(Math.PI / 2), bend([[0.066, 0, 0], [0.07, -0.04, 0], [0.062, -0.085, 0.001], [0.075, -0.12, 0]], 0.003, 4).scale(1, 1, 14)]],
      [more.wood, [lathe([[0.022, 0.0505], [0.0195, 0.0505], [0.0195, -0.0505], [0.022, -0.0505]], 20).rotateX(Math.PI / 2)]]),
  };
}
