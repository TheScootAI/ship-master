import * as T from 'three/webgpu';
import { Fn, float, fog, mix, positionView, positionWorld, smoothstep, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from '../game/parts';
import { Rng } from '../game/rng';
import { Person } from './crew';
import { fuse } from './fuse';
import { posed } from './people';
import { paintBanner } from './displays';
import { block, finish, patches, plate, turned, type Kit } from './gear';

/** Where the deck you stand on ends. Behind it the bay drops away to the racks. */
export const LIP = -2.15;
/** The far end, and the middle of the way out there. */
export const BACK = -31, DOOR_Y = 4;
const PIT = -7.2, RAIL = 11.3;
/** The ribs lean in like the rafters of a church: from the wall, up to the rail. */
const RIB = { foot: { x: 9.6, y: 1.2 }, knee: { x: 3.3, y: 12.6 } };
const RIBS = [-5, -11, -17, -23, -29];
const SIDES = [-1, 1];

/** A straight bar from one place to another. */
function bar(a: [number, number, number], b: [number, number, number], r: number, sides = 8): T.BufferGeometry {
  const from = new T.Vector3(...a), way = new T.Vector3(...b).sub(from), g = new T.CylinderGeometry(r, r, way.length(), sides, 1).toNonIndexed();
  g.deleteAttribute('uv');
  return g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.clone().normalize())).translate(from.x + way.x / 2, from.y + way.y / 2, from.z + way.z / 2);
}
/** A square beam lying along z. */
const beam = (x: number, y: number, w: number, h: number, near: number, far: number, bevel = 0.03) => block(x, y, (near + far) / 2, w, h, near - far, bevel);
/** Something modeled upright, leaned over to follow the rafters on one side. `along` is 0 at the foot and 1 at the knee. */
function leaning(g: T.BufferGeometry, s: number, along: number, z: number): T.BufferGeometry {
  const { foot, knee } = RIB, lean = Math.atan2(foot.x - knee.x, knee.y - foot.y);
  return g.rotateZ(s * lean).translate(s * (foot.x + (knee.x - foot.x) * along), foot.y + (knee.y - foot.y) * along, z);
}
const RAFTER = Math.hypot(RIB.foot.x - RIB.knee.x, RIB.knee.y - RIB.foot.y);

/** One mesh for each material, so that somebody standing still costs next to nothing. `light` is how well lit they are. */
export function still(who: T.Object3D, light = 0.28): T.Mesh[] {
  who.updateMatrixWorld(true);
  const parts = new Map<T.Material, T.BufferGeometry[]>(), whose = new Map<T.Material, T.Mesh>();
  who.traverse((o) => { if (o instanceof T.Mesh) { const m = o.material as T.Material; parts.set(m, [...(parts.get(m) ?? []), posed(o)]); whose.set(m, o); } });
  return [...parts].map(([m, list]) => Object.assign(new T.Mesh(mergeGeometries(list)!, shaded(m, light)), { userData: whose.get(m)!.userData }));
}
/** The same cloth in poor light. */
function shaded(m: T.Material, light = 0.28): T.Material { const d = m.clone() as T.MeshStandardMaterial; d.color.multiplyScalar(light); d.emissiveIntensity *= 0.35; return d; }

/**
 * The bay the Eagle lives in, after the picture Scott sent: rafters leaning in
 * over a deep blue haze, a double rail along the roof with the claw that holds
 * the plane, a gantry on each side hung with banners, yellow floodlights, and
 * bombs standing in rows down below. Nothing here moves but the mist and the
 * dust, and nothing casts a shadow.
 */
export class EagleBay {
  readonly group = new T.Group();
  private walker = new Person(2, true);
  private dust: T.Mesh;

  constructor(k: Kit, scene: T.Scene) {
    const { group } = this;
    // The air: clear by the plane, blue and bright far off and down in the pit, dark under the roof.
    const deep = positionView.z.negate(), low = smoothstep(9, -6, positionWorld.y), near = smoothstep(13, 1, positionWorld.x.abs());
    scene.fogNode = fog(mix(vec3(0.018, 0.02, 0.028), vec3(0.05, 0.058, 0.098), low.mul(0.75).add(0.25).mul(near.mul(0.65).add(0.35))), smoothstep(19, 50, deep).mul(low.mul(0.5).add(0.5)).mul(0.96));

    const hull = finish(0x161616, { rough: 0.68, metal: 0.3, worn: 0.1 }), dim = finish(0x0f0f10, { rough: 0.66, metal: 0.35, worn: 0.1 }), red = finish(0x340906, { rough: 0.6, metal: 0.1, worn: 0.1 }), tan = finish(0x38372f, { rough: 0.56, metal: 0.4, worn: 0.35 }), pale = finish(0x4c4e4c, { rough: 0.5, metal: 0.5, worn: 0.25 }), ocher = finish(0x5e430f, { rough: 0.6, metal: 0.2, worn: 0.3 }), brass = finish(0x5a4426, { rough: 0.5, metal: 0.4, worn: 0.15 }), chest = finish(0x24271c, { rough: 0.65, metal: 0.2, worn: 0.4 });
    const add = (parts: T.BufferGeometry[], m: T.Material) => { const o = new T.Mesh(mergeGeometries(parts)!, m); group.add(o); return o; };

    // Rafters, and between them the lining: red behind gray slats.
    const ribs: T.BufferGeometry[] = [], slats: T.BufferGeometry[] = [], lining: T.BufferGeometry[] = [];
    for (const s of SIDES) {
      for (const z of RIBS) {
        ribs.push(leaning(block(0, 0, 0, 0.95, RAFTER + 0.6, 1.1, 0.12), s, 0.5, z), block(s * (RIB.foot.x + 0.1), -3, z, 1.3, 9, 1.2, 0.1), block(s * 1.6, RIB.knee.y + 0.35, z, 3.9, 0.9, 1.1, 0.1));
        for (const u of [0.22, 0.5, 0.78]) slats.push(leaning(block(-s * 0.5, 0, 0, 0.16, 0.7, 1.3, 0.04), s, u, z));
      }
      for (let i = 0; i < RIBS.length - 1; i++) {
        const z = (RIBS[i] + RIBS[i + 1]) / 2;
        lining.push(leaning(block(s * 0.75, 0, 0, 0.1, RAFTER, 5, 0.01), s, 0.5, z));
        for (let j = 0; j < 9; j++) slats.push(leaning(block(s * 0.66, 0, 0, 0.08, 0.5, 5, 0.02), s, 0.06 + j * 0.11, z));
        for (const u of [0.33, 0.66]) ribs.push(leaning(block(s * 0.3, 0, 0, 0.5, 0.45, 5, 0.06), s, u, z));
        slats.push(block(s * (RIB.foot.x + 0.7), -3, z, 0.4, 9, 5, 0.05));
      }
    }
    // The near end of the roof stands a little wider, clear of her wings.
    for (const s of SIDES) {
      const out = (g: T.BufferGeometry) => g.translate(s * 1.7, 0, 0);
      ribs.push(out(leaning(block(0, 0, 0, 0.95, RAFTER + 0.6, 1.1, 0.12), s, 0.5, 4.2)));
      lining.push(out(leaning(block(s * 0.75, 0, 0, 0.1, RAFTER, 9.4, 0.01), s, 0.5, -0.3)));
      for (let j = 3; j < 10; j++) slats.push(out(leaning(block(s * 0.66, 0, 0, 0.08, 0.5, 9.4, 0.02), s, 0.06 + j * 0.11, -0.3)));
    }
    // A dark ceiling, with a beam across it here and there.
    slats.push(block(0, 13.6, (17 + BACK) / 2, 30, 0.2, 17 - BACK, 0.02));
    for (const z of [11, 7.6, 4.2, 0.9]) ribs.push(block(0, 13.1, z, 14, 0.8, 0.9, 0.1));
    for (const s of SIDES) for (const x of [2.9, 4.4]) ribs.push(beam(s * x, 13.2, 0.35, 0.5, 17, -4.4, 0.06));
    add(ribs, hull); add(slats, dim); add(lining, red);

    // The rail the crane runs on, all the way from the far end to over your head.
    const slab: T.BufferGeometry[] = [], tubes: T.BufferGeometry[] = [], cheeks: T.BufferGeometry[] = [], rungs: T.BufferGeometry[] = [];
    for (const [a, b] of [[17, BACK]]) {
      slab.push(beam(0, RAIL + 0.35, 0.95, 0.5, a, b, 0.05), beam(0, RAIL + 0.75, 3.6, 0.3, a, b, 0.05));
      for (const s of SIDES) {
        tubes.push(bar([s * 1.85, RAIL, a], [s * 1.85, RAIL, b], 0.2, 14));
        cheeks.push(beam(s * 0.72, RAIL + 0.12, 0.2, 0.75, a, b, 0.04));
        for (let z = a - 0.4; z > b + 0.4; z -= 0.85) rungs.push(block(s * 1.27, RAIL + 0.22, z, 0.95, 0.2, 0.4, 0.03));
      }
    }
    add(slab, hull); add(tubes, pale); add(cheeks, brass); add(rungs, dim);

    // A gantry on each side, with a railing, crates and people, and banners hanging under it.
    const floor: T.BufferGeometry[] = [], rails: T.BufferGeometry[] = [], crates: T.BufferGeometry[] = [], chains: T.BufferGeometry[] = [], hazard: T.BufferGeometry[] = [], gy = 4.35;
    const art: T.CanvasTexture = new T.CanvasTexture(paintBanner(() => { art.needsUpdate = true; }));
    art.colorSpace = T.SRGBColorSpace; art.anisotropy = 4;
    const cloth = new T.MeshStandardNodeMaterial({ map: art, roughness: 0.9, side: T.DoubleSide });
    cloth.emissiveNode = Fn(() => { // lit from a lamp under the hem
      const up = uv().y, glow = smoothstep(0.55, 0, up), paint = vec3(1, 0.74, 0.2);
      return paint.mul(glow.pow(2).mul(0.22)).add(vec3(1, 0.5, 0.1).mul(smoothstep(0.4, 0.5, uv().x.sub(0.5).abs())).mul(0.5));
    })();
    for (const s of SIDES) {
      floor.push(beam(s * 5.75, gy - 0.12, 5.3, 0.24, -4.6, -9.2, 0.04), beam(s * 5.75, gy - 0.5, 0.3, 0.6, -4.8, -9, 0.04), block(s * 5.75, gy - 0.4, -4.75, 5.3, 0.42, 0.2, 0.04));
      for (const y of [0.55, 1.05]) rails.push(bar([s * 3.2, gy + y, -4.75], [s * 8.4, gy + y, -4.75], 0.035), bar([s * 3.2, gy + y, -4.75], [s * 3.2, gy + y, -9], 0.035));
      for (let x = 3.2; x < 8.5; x += 1.3) rails.push(bar([s * x, gy, -4.75], [s * x, gy + 1.05, -4.75], 0.04));
      hazard.push(block(s * 4.6, gy - 0.2, -4.63, 1.1, 0.16, 0.05, 0.01), block(s * 7.2, gy - 0.2, -4.63, 1.1, 0.16, 0.05, 0.01));
      crates.push(block(s * 6.5, gy + 0.75, -7.6, 1.9, 1.5, 1.4, 0.06), block(s * 4.9, gy + 0.45, -8.2, 1, 0.9, 1, 0.05));
      for (const [x, l] of [[2.95, 3.4], [3.12, 2.7]]) for (let i = 0; i < l / 0.17; i++) { const g = new T.TorusGeometry(0.075, 0.026, 5, 9).toNonIndexed(); g.deleteAttribute('uv'); chains.push(g.scale(0.75, 1.3, 1).rotateY((i % 2) * Math.PI / 2).translate(s * x, gy - 0.2 - i * 0.17, -4.7)); }
      for (const [x, z, w, l] of [[3.95, -4.5, 1.15, 4.4], [6.15, -4.5, 1.15, 4.4], [5.4, -12, 1.5, 7]]) {
        const b = new T.Mesh(new T.PlaneGeometry(w, l), cloth); b.position.set(s * x, (z < -10 ? 6 : gy - 0.35) - l / 2, z); group.add(b);
        crates.push(block(s * x, b.position.y + l / 2, z, w + 0.2, 0.14, 0.16, 0.03), block(s * x, b.position.y - l / 2, z, w + 0.06, 0.1, 0.1, 0.02));
      }
    }
    add(floor, dim); add(rails, ocher); add(crates, chest); add(chains, ocher); add(hazard, k.mustard);

    // Down below: a floor, racks of bombs in rows, and one big bright door at the far end.
    const ground = new T.Mesh(new T.PlaneGeometry(26, 32).rotateX(-Math.PI / 2).translate(0, PIT, LIP - 16), dim); group.add(ground);
    const casings: T.BufferGeometry[] = [], bands: T.BufferGeometry[] = [], racks: T.BufferGeometry[] = [];
    for (const [z, y] of [[-7.6, -2.9], [-10.4, -2.4], [-13.4, -1.8], [-16.6, -1.2]]) {
      for (let i = -5; i <= 5; i++) {
        const put = (g: T.BufferGeometry) => g.rotateZ(Math.PI / 2).rotateX(-0.42).translate(i * 0.86 + (z % 2 ? 0.2 : 0), y, z);
        casings.push(put(turned([[0, 0], [0, 0.2], [0.5, 0.33], [1.6, 0.34], [2.2, 0.22], [2.5, 0]], 0, 0, 12)));
        bands.push(put(turned([[1.45, 0.3], [1.45, 0.355], [1.6, 0.355], [1.6, 0.3]], 0, 0, 12)));
      }
      racks.push(block(0, y + 0.3, z + 0.45, 10, 0.16, 0.16, 0.03), block(0, y - 0.3, z, 10, 0.5, 1.4, 0.05));
      for (const x of [-5, 5]) racks.push(block(x, y + 0.6, z, 0.2, 2.4, 0.3, 0.04));
    }
    add(casings, finish(0x55585c, { rough: 0.4, metal: 0.6, worn: 0.3 })); add(bands, k.mustard); add(racks, k.dark);

    const end = new T.MeshBasicNodeMaterial({ fog: false });
    end.colorNode = Fn(() => {
      const p = positionWorld, d = vec2(p.x, p.y.sub(DOOR_Y)).length(), ring = smoothstep(0.16, 0.03, d.sub(5).abs()).add(smoothstep(0.1, 0.02, d.sub(3.6).abs()).mul(0.6));
      const haze = patches(vec2(p.x.mul(0.03).add(time.mul(0.004)), p.y.mul(0.04))).mul(0.35).add(0.75);
      return mix(vec3(0.02, 0.023, 0.035), vec3(0.052, 0.062, 0.108), smoothstep(16, 1, d)).mul(haze).add(vec3(0.75, 0.85, 1.25).mul(d.mul(-0.52).exp().mul(1.5).add(ring.mul(0.3))));
    })();
    const wall = new T.Mesh(new T.PlaneGeometry(50, 44).translate(0, 3, BACK - 1), end); group.add(wall);

    // Floodlights in the rafters: a bright lamp, its glow, and a cone of dust.
    const flare = (hex: number, x: number, y: number, z: number, size: number, power: number) => {
      const m = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), q = new T.Mesh(new T.PlaneGeometry(size, size), m), c = uniform(new T.Color(hex)), strong = uniform(power);
      m.colorNode = Fn(() => { const d = uv().sub(0.5).length().mul(2); return c.mul(d.mul(-5.5).exp().add(smoothstep(0.17, 0.09, d).mul(1.6))).mul(smoothstep(1, 0.4, d)).mul(strong); })();
      q.position.set(x, y, z); group.add(q);
    };
    const shaft = (hex: number, power: number) => {
      const m = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }), c = uniform(new T.Color(hex)), strong = uniform(power);
      m.colorNode = Fn(() => {
        const down = uv().y.oneMinus(), off = uv().x.sub(0.5).abs().mul(2), body = smoothstep(down.mul(0.85).add(0.12), 0, off).pow(1.4);
        const air = patches(vec2(uv().x.mul(0.5).add(time.mul(0.012)), down.mul(0.5).sub(time.mul(0.008)))).mul(0.6).add(0.55);
        return c.mul(body).mul(down.mul(-2.3).exp()).mul(smoothstep(1, 0.6, down)).mul(air).mul(strong);
      })();
      return m;
    };
    const warm = shaft(0xffd55e, 0.5), cold = shaft(0x9db8ff, 0.4);
    for (const s of SIDES) for (const [z, along, m, hex, size] of [[-7.4, 0.46, warm, 0xffdc7a, 2.6], [-12.6, 0.6, warm, 0xffdc7a, 2.4], [-19.5, 0.5, cold, 0xc4d4ff, 3.2], [-25, 0.66, cold, 0xc4d4ff, 3.2]] as const) {
      const x = s * (RIB.foot.x + (RIB.knee.x - RIB.foot.x) * along - 0.7), y = RIB.foot.y + (RIB.knee.y - RIB.foot.y) * along - 0.1;
      add([block(x, y, z, 0.5, 0.16, 0.5, 0.03)], k.black);
      flare(hex, x - s * 0.05, y - 0.12, z + 0.3, size, 1.5);
      const c = new T.Mesh(new T.PlaneGeometry(4.6, 6.4).translate(0, -3.2, 0), m);
      c.position.set(x, y, z + 0.25); c.rotation.z = -s * 0.5; c.renderOrder = 2; group.add(c);
    }
    for (const s of SIDES) for (const z of RIBS.slice(0, 3)) flare(0xffa040, s * (RIB.foot.x - 5.2), RIB.foot.y + 8.4, z + 0.65, 0.9, 1.3);

    // Mist over the racks, in sheets.
    const mist = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide });
    mist.colorNode = mix(vec3(0.045, 0.053, 0.09), vec3(0.19, 0.215, 0.32), patches(vec2(positionWorld.x.mul(0.05), positionWorld.y.mul(0.06))));
    mist.opacityNode = patches(vec2(positionWorld.x.mul(0.045).add(time.mul(0.006)).add(positionWorld.z.mul(0.13)), positionWorld.y.mul(0.07).sub(time.mul(0.003)))).mul(smoothstep(4.5, -4, positionWorld.y)).mul(smoothstep(0, 0.12, uv().y)).mul(smoothstep(0.5, 0.3, uv().x.sub(0.5).abs())).mul(float(0.42));
    for (const z of [-6.2, -10, -19]) { const m = new T.Mesh(new T.PlaneGeometry(24, 14), mist); m.position.set(0, -1.5, z); m.renderOrder = 1; group.add(m); }

    // The edge of your own deck, and its railing, with a ring on every other post.
    const edge: T.BufferGeometry[] = [block(0, -0.16, LIP + 0.1, 30, 0.42, 0.4, 0.05)], guard: T.BufferGeometry[] = [];
    for (const s of SIDES) {
      for (const y of [0.52, 1]) guard.push(bar([s * 1.95, y, LIP + 0.12], [s * 8, y, LIP + 0.12], 0.04));
      for (const [i, x] of [1.95, 3.35, 4.75, 6.15].entries()) {
        guard.push(bar([s * x, 0, LIP + 0.12], [s * x, i % 2 ? 1 : 1.16, LIP + 0.12], 0.05));
        if (i % 2 === 0) { const g = new T.TorusGeometry(0.12, 0.035, 8, 16).toNonIndexed(); g.deleteAttribute('uv'); guard.push(g.translate(s * x, 1.28, LIP + 0.12)); }
      }
    }
    add(edge, dim); add(guard, tan);

    // Sparks and dust, drifting up.
    const r = new Rng(41), bits: T.BufferGeometry[] = [];
    for (let i = 0; i < 46; i++) bits.push(new T.PlaneGeometry(0.035, 0.035).translate((r.next() - 0.5) * 13, r.next() * 15 - 6, -3 - r.next() * 9));
    this.dust = new T.Mesh(mergeGeometries(bits)!, new T.MeshBasicMaterial({ color: new T.Color(1.7, 1.35, 0.8), transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    group.add(this.dust);

    // People: two at the rails looking on, one walking his rounds.
    for (const [who, x, z, turn] of [[0, -4.6, -5.35, Math.PI - 0.5], [3, 5.05, -5.3, Math.PI + 0.6], [1, 7, -5.6, Math.PI + 0.2]]) {
      const p = new Person(who); p.stroll(Math.PI / 2 + 0.4 * who, who === 3);
      p.body.position.set(x, gy, z); p.body.rotation.y = turn;
      group.add(...still(p.body));
    }
    const worn = new Map<T.Material, T.Material>();
    this.walker.body.traverse((o) => { if (o instanceof T.Mesh) { const m = o.material as T.Material; o.material = worn.get(m) ?? worn.set(m, shaded(m)).get(m)!; } });
    group.add(this.walker.body);
    group.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    fuse(group);
    scene.add(group);
  }

  update(t: number): void {
    this.dust.position.set(Math.sin(t * 0.21) * 0.4, (t * 0.12) % 1.5, 0);
    // Back and forth along the left gantry.
    const far = 3.1, pace = 0.95, at = (t * pace) % (far * 2), out = at < far, { body } = this.walker;
    body.position.set(-4.7 - (out ? at : far * 2 - at), 4.35, -6.3);
    body.rotation.y = out ? Math.PI / 2 : -Math.PI / 2;
    this.walker.stroll(t * pace * 4.2, false);
  }
}

/**
 * The crane that holds the Eagle: a carriage on the roof rail, a mast down to
 * a head with two drums on its shoulders, a beam back over the plane, and two
 * long legs that reach down and in under its nose. z 0 is straight over the
 * middle of the plane.
 */
export class Crane {
  readonly group = new T.Group();
  private head = new T.Group();
  private mast: T.Mesh;
  private legs: T.Group[] = [];

  constructor(k: Kit) {
    const tan = finish(0x4a493f, { rough: 0.56, metal: 0.4, worn: 0.35 }), pale = finish(0x6a6d6b, { rough: 0.45, metal: 0.55, worn: 0.25 }), ocher = finish(0x9a6d12, { rough: 0.55, metal: 0.2, worn: 0.5 });
    const put = (to: T.Object3D, parts: T.BufferGeometry[], m: T.Material) => { const o = new T.Mesh(mergeGeometries(parts)!, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const wheels = SIDES.flatMap((s) => [-0.9, 0.9].map((z) => turned([[-0.12, 0], [-0.12, 0.3], [0.12, 0.3], [0.12, 0]], 0, 0, 18).translate(s * 1.85, RAIL - 0.42, CLAW.z + z)));
    put(this.group, [block(0, RAIL - 0.55, CLAW.z, 4.3, 0.42, 2.5, 0.08), block(0, RAIL - 0.95, CLAW.z, 1.5, 0.5, 1.5, 0.08)], tan);
    put(this.group, wheels, k.dark);
    put(this.group, SIDES.map((s) => block(s * 1.6, RAIL - 0.55, CLAW.z + 1.27, 0.7, 0.2, 0.04, 0.01)), k.yellow);
    this.mast = put(this.group, [block(0, -0.5, CLAW.z, 0.62, 1, 0.62, 0.06), ...SIDES.map((s) => block(s * 0.42, -0.5, CLAW.z, 0.1, 1, 0.16, 0.02))], pale);
    this.mast.position.y = RAIL - 1;

    const { head } = this, y = CLAW.y, z = CLAW.z;
    const cutOff = (w: number, h: number, c: number): Point[] => [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]].map(([x, q]) => ({ x, y: q + y }));
    const drum = (s: number, steps: [number, number][]) => turned(steps, 0, 0, 26).rotateY(-Math.PI / 2).translate(s * 1.62, y + 0.42, z + 0.25);
    put(head, [plate(cutOff(1.5, 0.5, 0.26), 1, z, 0.08), block(0, y + 0.75, z, 1, 0.7, 0.9, 0.08), block(0, y + 1.42, z + 2.6, 0.5, 0.36, 5.4, 0.06), block(0, y + 1.2, z + 4.3, 0.4, 0.5, 0.8, 0.05), ...SIDES.map((s) => drum(s, [[-0.6, 0], [-0.6, 0.5], [0.42, 0.5], [0.5, 0.46], [0.5, 0.36], [0.38, 0.34], [0.38, 0]]))], tan);
    put(head, [plate(cutOff(1.1, 0.3, 0.18), 0.14, z + 0.52, 0.04), ...SIDES.map((s) => block(s * 1.95, y - 0.12, z, 0.7, 0.42, 0.6, 0.08))], k.dark);
    put(head, SIDES.flatMap((s) => [drum(s, [[0.38, 0], [0.46, 0], [0.46, 0.13], [0.38, 0.15]]), drum(s, [[0.4, 0.22], [0.44, 0.22], [0.44, 0.27], [0.4, 0.27]])]), pale);
    put(head, SIDES.map((s) => turned([[-0.12, 0], [-0.12, 0.17], [0.12, 0.17], [0.12, 0]], 0, 0, 16).rotateY(-Math.PI / 2).translate(s * CLAW.wide, y - 0.12, z + 0.4)), ocher);
    for (const s of SIDES) {
      const leg = new T.Group(), foot: [number, number, number] = [-s * (CLAW.wide - 0.36), CLAW.grip.y - y, CLAW.grip.z - z];
      const part = (u: number, out = 0): [number, number, number] => [foot[0] * u + s * out, foot[1] * u - out * 0.6, foot[2] * u];
      leg.position.set(s * CLAW.wide, y, z);
      put(leg, [bar([0, 0, 0], part(0.96), 0.12, 12), bar(part(0.12, 0.2), part(0.6, 0.16), 0.055)], pale);
      put(leg, [block(...part(0.55), 0.36, 0.5, 0.36, 0.05), block(...part(0.98), 0.34, 0.26, 0.9, 0.05)], k.dark);
      put(leg, [block(...part(1), 0.36, 0.1, 0.96, 0.03), bar(part(0.24), part(0.36), 0.135, 12)], ocher);
      head.add(leg); this.legs.push(leg);
    }
    this.group.add(head);
    for (const g of [head, ...this.legs]) fuse(g);
    fuse(this.group, [this.mast]);
  }

  /** `along` is how far down the rail it is, `open` lets go, and `up` is how far the head is hoisted. */
  set(along: number, open: number, up: number): void {
    this.group.position.z = along;
    this.head.position.y = up;
    this.mast.scale.y = RAIL - 1 - (CLAW.y + 1 + up);
    this.legs.forEach((leg, i) => { leg.rotation.z = SIDES[i] * open * 1.9; });
  }
}
/** Where the head of the crane is, how far apart its shoulders are, and where the legs meet under the nose. */
const CLAW = { y: 7.1, z: -4.5, wide: 2.2, grip: { y: 5.82, z: -2.7 } };
