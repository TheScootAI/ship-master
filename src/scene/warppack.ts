import * as T from 'three/webgpu';
import { uniform, uv, mix, smoothstep, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assemble, block, finish, plate, type Kit } from './gear';

// The LIFT-182 Warp Pack: a tan shell like a beetle's, a dark foot, and on a short neck the ring that the dark fluid hangs in.
// The middle of the ring is at zero, and the side that shows on somebody's back faces +z.

const bare = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
/** Turned around z, through [radius, z] steps. */
const hoop = (steps: [number, number][], sides = 56, from = 0, long = Math.PI * 2) => bare(new T.LatheGeometry(steps.map(([r, z]) => new T.Vector2(r, z)), sides, from, long).rotateX(Math.PI / 2));
const at = (list: [number, number][]) => list.map(([x, y]) => ({ x, y }));
const both = (make: (s: 1 | -1) => T.BufferGeometry[]) => [...make(-1), ...make(1)];
/** An outline given for the right side, for either side, in the same direction around. */
const side = (s: number, list: [number, number][]) => at(s > 0 ? list : list.map(([x, y]) => [-x, y] as [number, number]).reverse());

export const HOLE = 0.178; // how wide the ring is on the inside, from its middle
export const FOOT = -1.06; // where it stands

export class WarpPack {
  readonly group = new T.Group();
  /** Its lights: which color, and how bright. */
  readonly lamp = uniform(new T.Color(0x8a3cff));
  readonly power = uniform(0.25);
  /** How many of its three lights are on. */
  readonly loaded = uniform(0);
  constructor(k: Kit) {
    const { group } = this, tan = finish(0xa89a80, { rough: 0.5, metal: 0.15, worn: 0.45, bare: 0x6d6557 }), foot = finish(0x3b332b, { rough: 0.55, metal: 0.3, worn: 0.5 });
    const put = (m: T.Material, parts: T.BufferGeometry[]) => { const o = new T.Mesh(mergeGeometries(parts)!, m); o.castShadow = o.receiveShadow = true; group.add(o); return o; };
    put(tan, [
      // The two halves of the shell, each in three layers, with a gap in the middle.
      ...both((s) => [
        plate(side(s, [[0.05, -0.79], [0.14, -0.79], [0.225, -0.7], [0.315, -0.5], [0.315, -0.39], [0.24, -0.29], [0.095, -0.27], [0.085, -0.52], [0.05, -0.6]]), 0.24, 0.02, 0.035),
        plate(side(s, [[0.09, -0.735], [0.135, -0.735], [0.2, -0.655], [0.275, -0.49], [0.275, -0.41], [0.22, -0.335], [0.125, -0.315], [0.115, -0.54], [0.09, -0.61]]), 0.06, 0.155, 0.018),
        plate(side(s, [[0.145, -0.475], [0.245, -0.475], [0.245, -0.415], [0.205, -0.362], [0.145, -0.35]]), 0.03, 0.193, 0.01),
        plate(side(s, [[0.13, -0.695], [0.182, -0.625], [0.232, -0.515], [0.145, -0.515], [0.135, -0.6]]), 0.025, 0.19, 0.008),
      ]),
      // The neck, and what holds the ring.
      plate(at([[-0.062, -0.5], [0.062, -0.5], [0.056, -0.245], [0.036, -0.205], [-0.036, -0.205], [-0.056, -0.245]]), 0.09, 0.075, 0.018),
      hoop([[HOLE + 0.012, -0.05], [HOLE + 0.05, -0.062], [HOLE + 0.068, -0.045], [HOLE + 0.068, 0.045], [HOLE + 0.05, 0.062], [HOLE + 0.012, 0.05]], 64),
      ...[0.62, 2.52, 3.75, 5.67].map((a) => block(HOLE + 0.056, 0, 0, 0.042, 0.13, 0.142, 0.012).rotateZ(a)),
    ]);
    put(foot, [
      plate(at([[-0.13, FOOT], [0.13, FOOT], [0.165, -0.99], [0.175, -0.8], [0.12, -0.72], [-0.12, -0.72], [-0.175, -0.8], [-0.165, -0.99]]), 0.2, 0.01, 0.035), plate(at([[-0.095, -1.03], [0.095, -1.03], [0.12, -0.9], [0.09, -0.86], [-0.09, -0.86], [-0.12, -0.9]]), 0.05, 0.125, 0.014),
    ]);
    const teeth = Array.from({ length: 40 }, (_, i) => block(HOLE + 0.004, 0, 0, 0.022, 0.0165, 0.074, 0.003).rotateZ((i / 40) * Math.PI * 2));
    put(finish(0xe9e7df, { rough: 0.35, metal: 0.1, worn: 0.1 }), teeth);
    group.add(assemble(k, {
      dark: [plate(at([[-0.1, -0.66], [0.1, -0.66], [0.11, -0.3], [-0.11, -0.3]]), 0.17, 0.02, 0.01), plate(at([[-0.042, -0.42], [0.042, -0.42], [0.034, -0.285], [-0.034, -0.285]]), 0.02, 0.124, 0.006), hoop([[HOLE + 0.014, -0.04], [HOLE + 0.006, -0.036], [HOLE + 0.006, 0.036], [HOLE + 0.014, 0.04]], 48), ...both((s) => [block(s * 0.327, -0.45, 0.02, 0.03, 0.11, 0.13, 0.008)])],
      // The slot in the middle has a yellow edge, and so have the shoulders.
      yellow: [plate(at([[-0.082, -0.625], [0.082, -0.625], [0.1, -0.33], [0.086, -0.33], [0.07, -0.61], [-0.07, -0.61], [-0.086, -0.33], [-0.1, -0.33]]), 0.03, 0.115, 0.004), ...both((s) => [block(s * 0.262, -0.352, 0.147, 0.075, 0.008, 0.02, 0.002).translate(s * -0.262, 0.352, 0).rotateZ(-s * 0.92).translate(s * 0.262, -0.352, 0), block(s * 0.085, -0.965, 0.152, 0.018, 0.05, 0.008, 0.002)]), plate(at([[-0.02, -0.455], [0.02, -0.455], [0, -0.43]]), 0.012, 0.127, 0)],
      steel: [hoop([[0, 0.205], [0.032, 0.205], [0.034, 0.2], [0.034, 0.185], [0.05, 0.185], [0.054, 0.178], [0.054, 0.12], [0, 0.12]], 32).translate(0, -0.755, 0), block(0, -0.755, 0.206, 0.052, 0.012, 0.012, 0.003).rotateZ(0), ...both((s) => [[-0.44, 0.268], [-0.66, 0.178]].map(([y, x]) => hoop([[0, 0.02], [0.009, 0.018], [0.01, 0]], 10).translate(s * x, y, 0.19)))],
      // What you put it on with.
      black: [plate(at([[-0.2, -0.86], [0.2, -0.86], [0.24, -0.4], [0.17, -0.26], [-0.17, -0.26], [-0.24, -0.4]]), 0.09, -0.14, 0.03), ...both((s) => [bare(new T.TubeGeometry(new T.CatmullRomCurve3([[0.13, -0.29, -0.16], [0.2, -0.22, -0.26], [0.24, -0.3, -0.4], [0.27, -0.52, -0.44], [0.29, -0.74, -0.36], [0.24, -0.84, -0.18]].map(([x, y, z]) => new T.Vector3(s * x, y, z))), 40, 0.034, 10)), block(s * 0.25, -0.88, -0.2, 0.17, 0.09, 0.2, 0.03)])],
    }));
    // A light on each shoulder, and one for every load.
    const glow = new T.MeshBasicNodeMaterial(); glow.colorNode = vec3(0.012, 0.01, 0.018).add(this.lamp.mul(this.power.mul(5)));
    group.add(new T.Mesh(mergeGeometries(both((s) => [plate(side(s, [[0.153, -0.6], [0.166, -0.6], [0.196, -0.565], [0.166, -0.53], [0.153, -0.53], [0.181, -0.565]]), 0.012, 0.207, 0)]))!, glow));
    const count = new T.MeshBasicNodeMaterial(), n = uv().x.mul(3).floor(); count.colorNode = mix(vec3(0.03, 0.026, 0.045), vec3(1.5, 0.7, 5), smoothstep(n.add(0.45), n.add(0.55), this.loaded));
    const strip = mergeGeometries([0, 1, 2].map((i) => { const g = new T.PlaneGeometry(0.07, 0.034), a = g.attributes.uv; for (let j = 0; j < a.count; j++) a.setX(j, (i + 0.5) / 3); return g.translate(0, -0.575 + i * 0.052, 0.112); }))!;
    group.add(new T.Mesh(strip, count));
  }
}
