import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, color, float, mix, normalize, positionLocal, positionWorld, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { patches } from './gear';

// The Shield Relay's bubble, after the real one: gold, made of honeycomb, with clouds of light that drift through it and a bright line where it meets the ground.

const FINE = 4; // how many times each side of a triangle is cut, so that the outline is round

/**
 * A ball that knows its honeycomb. The corners of the coarse triangles are the middles of the cells, so
 * whichever corner a dot is closest to is its cell, and it is on an edge where two are equally close.
 */
function comb(detail: number): T.BufferGeometry {
  const from = new T.IcosahedronGeometry(1, detail).toNonIndexed().attributes.position, pos: number[] = [], near: number[] = [], ids: number[] = [];
  const v = [0, 1, 2].map(() => new T.Vector3()), p = new T.Vector3(), id = (q: T.Vector3) => { const n = Math.sin(Math.round(q.x * 997) * 12.9898 + Math.round(q.y * 997) * 78.233 + Math.round(q.z * 997) * 37.719) * 43758.5453; return n - Math.floor(n); };
  for (let i = 0; i < from.count; i += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(from, i + k));
    const mine = v.map(id), put = (a: number, b: number) => {
      const w = [1 - (a + b) / FINE, a / FINE, b / FINE];
      p.set(0, 0, 0); v.forEach((q, k) => p.addScaledVector(q, w[k])); p.normalize();
      pos.push(p.x, p.y, p.z); near.push(...w); ids.push(...mine);
    };
    for (let a = 0; a < FINE; a++) for (let b = 0; b < FINE - a; b++) { put(a, b); put(a + 1, b); put(a, b + 1); if (a + b < FINE - 1) { put(a + 1, b); put(a + 1, b + 1); put(a, b + 1); } }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('near', new T.Float32BufferAttribute(near, 3)); g.setAttribute('ids', new T.Float32BufferAttribute(ids, 3));
  return g;
}

export class Shield {
  readonly mesh: T.Mesh;
  private age = uniform(0);
  /** 0 to 1: how much of it there is, how hot it is, and how far it has come apart. */
  readonly power = uniform(0);
  readonly heat = uniform(0);
  readonly burst = uniform(0);
  /** The last two things that hit it: which way from the middle, how long ago, and how hard. */
  private hits = [0, 1].map(() => ({ at: uniform(new T.Vector3(0, 1, 0)), age: uniform(9), hard: uniform(0) }));
  private turn = 0;

  constructor() {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false });
    const near = attribute<'vec3'>('near', 'vec3'), ids = attribute<'vec3'>('ids', 'vec3'), p = positionLocal;
    m.colorNode = Fn(() => {
      const top = near.x.max(near.y).max(near.z), low = near.x.min(near.y).min(near.z), mid = float(1).sub(top).sub(low), edge = top.sub(mid);
      const cell = near.x.greaterThanEqual(near.y).and(near.x.greaterThanEqual(near.z)).select(ids.x, near.y.greaterThanEqual(near.z).select(ids.y, ids.z)).toVar();
      const line = smoothstep(0.16, 0.02, edge), soft = smoothstep(0.55, 0, edge);
      const eye = normalize(cameraPosition.sub(positionWorld)), facing = eye.dot(normalize(p)).abs(), rim = facing.oneMinus().pow(3.2), clear = facing.oneMinus().mul(0.62).add(0.38); // whoever is inside should still be seen
      // Two layers of cloud sliding over each other.
      const drift = this.age.mul(0.05), cloud = patches(vec2(p.x.add(p.z.mul(0.7)).mul(0.36).add(drift), p.y.sub(p.z.mul(0.3)).mul(0.36).sub(drift.mul(1.4)))).mul(patches(vec2(p.x.sub(p.z.mul(0.5)).mul(0.62).sub(drift.mul(1.7)), p.y.mul(0.62).add(p.z.mul(0.4)).add(drift))));
      const flick = this.age.mul(3).add(cell.mul(40)).sin().mul(0.5).add(0.5);
      let hit: T.Node<'float'> = float(0), dazzle: T.Node<'float'> = float(0);
      for (const h of this.hits) {
        const d = p.sub(h.at).length(), wave = d.sub(h.age.mul(2.6)).mul(5).pow(2).negate().exp().mul(h.age.mul(-2.4).exp()).mul(h.hard);
        hit = hit.add(wave.mul(soft.mul(1.6).add(0.25))); dazzle = dazzle.add(d.mul(-5).exp().mul(h.age.mul(-6).exp()).mul(h.hard).mul(3));
      }
      const floor = smoothstep(0.07, 0, positionWorld.y).mul(1.5);
      const hot = this.heat.mul(smoothstep(0, 0.6, flick.add(this.heat).sub(0.35)));
      const gold = mix(color(0xffb52a), color(0xffe08a), cloud), tint = mix(gold, color(0xff3a14), hot.mul(0.92));
      // Thinner in front of the rider, so that you can see what he makes of it.
      const seen = smoothstep(0, 0.5, p.z).mul(smoothstep(0.62, 0.22, p.xy.sub(vec2(-0.26, 0.24)).length())).mul(0.6).oneMinus();
      const light = line.mul(0.3).add(soft.mul(0.04)).add(cloud.mul(line.mul(1.3).add(0.26))).mul(clear).mul(seen).add(rim.mul(0.8)).add(floor).add(0.02).add(hot.mul(cell.mul(0.32).add(line.mul(0.7))).mul(seen));
      const gone = smoothstep(this.burst.mul(1.25).sub(0.12), this.burst.mul(1.25), cell.add(0.02)), flash = this.burst.mul(this.burst.oneMinus()).mul(5);
      return vec3(tint.mul(light.add(flash)).add(mix(color(0xffd070), color(0xffffff), 0.5).mul(hit.add(dazzle)))).mul(gone).mul(smoothstep(0, 0.12, this.power)).mul(positionWorld.y.greaterThan(-0.02).select(1, 0));
    })();
    this.mesh = new T.Mesh(comb(4), m);
    this.mesh.renderOrder = 6; this.mesh.frustumCulled = false;
  }

  /** Something hit it at this place in the room. */
  struck(at: T.Vector3, hard: number): void {
    const h = this.hits[this.turn ^= 1];
    h.at.value.copy(at).sub(this.mesh.position).normalize(); h.age.value = 0; h.hard.value = hard;
  }
  forget(): void { for (const h of this.hits) h.age.value = 9; }
  update(dt: number, still: boolean): void { if (!still) this.age.value += dt; for (const h of this.hits) h.age.value += dt; }
}
