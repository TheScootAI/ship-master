import * as T from 'three/webgpu';
import { Fn, float, positionWorld, vec3, vec4 } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../game/rng';
import type { RocketRun, Thing } from '../game/rockets';
import { enamel, light, noise, rock } from './daylight';
import { JOINT, walker } from './vehicles';

const ROCKS = 2; // different ones
const LUMPS = 22; // that one of them breaks into
type Place = (x: number, y: number, up: number) => T.Vector3;

/** A boulder the size of a house: a ball with flat faces broken off it, then cracked and weathered. About one meter around, standing on zero. */
function boulder(seed: number, fine = 24): T.BufferGeometry {
  const r = new Rng(seed), cuts = Array.from({ length: 15 }, (_, i) => ({ n: new T.Vector3(r.next() - 0.5, i < 3 ? 0.55 + r.next() * 0.4 : r.next() * 0.8 - 0.25, r.next() - 0.5).normalize(), at: 0.62 + r.next() * 0.26 }));
  const waves = Array.from({ length: 26 }, (_, i) => ({ n: new T.Vector3(r.next() - 0.5, r.next() - 0.5, r.next() - 0.5).normalize().multiplyScalar(3 + i * 1.25), at: r.next() * 6.28, big: 0.055 / (1 + i * 0.32) }));
  const ball = new T.IcosahedronGeometry(1, fine);
  ball.deleteAttribute('normal'); ball.deleteAttribute('uv');
  const g = mergeVertices(ball), p = g.attributes.position, v = new T.Vector3(), temp = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const c of cuts) { const over = v.dot(c.n) - c.at; if (over > 0) v.addScaledVector(c.n, -over * 0.95); }
    let bump = 0;
    for (const w of waves) bump += w.big * Math.sin(v.dot(w.n) + w.at);
    // Layers, as if it had been laid down flat once: each stands out a little further than the one below.
    const layer = v.y * 6.5 + bump * 9 + v.x * 0.8, step = Math.abs(layer - Math.round(layer)) * 2;
    v.multiplyScalar(1 + bump * 0.5 - 0.035 * (1 - step) ** 5);
    temp[i] = Math.max(0.2, 0.85 + bump * 2.2 - 0.6 * (1 - step) ** 4 + v.y * 0.12);
    p.setXYZ(i, v.x, (v.y + 0.42) * 0.92, v.z);
  }
  g.computeVertexNormals();
  g.setAttribute('temp', new T.BufferAttribute(temp, 1));
  return g;
}

/** The squad's Patriot, standing, in one piece. */
function mech(): T.BufferGeometry {
  const p = walker('mech')!, at = (g: T.BufferGeometry, x: number, y: number, z: number) => g.clone().translate(x, y, z);
  return mergeGeometries([
    at(p.hips, 0, JOINT.hip, 0), at(p.torso, 0, JOINT.hip, 0), ...p.mounts.map((m) => at(m.model, m.at[0], JOINT.hip + m.at[1], m.at[2])),
    ...[1, -1].flatMap((s) => [at(p.thigh, s * JOINT.out, JOINT.hip, 0), at(p.shin, s * JOINT.out, JOINT.hip - JOINT.thigh, 0), at(p.foot, s * JOINT.out, JOINT.hip - JOINT.thigh - JOINT.shin, 0)]),
  ])!;
}

/** Whatever is larger than what you wanted to hit, for the Rocket Pods. The old wreck is a dead bot, and is drawn with those. */
export class Junk {
  readonly group = new T.Group();
  private rocks: T.InstancedMesh[];
  private rubble: T.InstancedMesh[]; // what is left of each
  private suit: T.Mesh;
  private charred: T.Mesh;
  private o = new T.Object3D();

  constructor() {
    this.rocks = Array.from({ length: ROCKS }, (_, i) => { const m = new T.InstancedMesh(boulder(31 + i * 8), rock(), 1); m.setColorAt(0, new T.Color().setScalar(0.085)); return m; });
    this.rubble = this.rocks.map((r, i) => { const m = new T.InstancedMesh(boulder(70 + i, 5), r.material, LUMPS); for (let k = 0; k < LUMPS; k++) m.setColorAt(k, new T.Color().setScalar(0.085)); return m; });
    const shape = mech(), burnt = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
    burnt.fragmentNode = Fn(() => { const soot = noise(positionWorld.xz.add(positionWorld.y), 3).r; return vec4(vec3(0.05, 0.042, 0.038).mul(soot.add(0.5)).mul(light()).add(vec3(1.6, 0.34, 0.04).mul(soot.sub(0.62).max(0)).mul(float(1.6))), 1); })();
    this.suit = new T.Mesh(shape, enamel(1)); this.charred = new T.Mesh(shape, burnt);
    this.suit.renderOrder = 8;
    this.group.add(...this.rocks, ...this.rubble, this.suit, this.charred);
    this.group.traverse((q) => { q.frustumCulled = false; });
    this.group.visible = false;
  }

  /** Everything at once, so its shaders are ready before it is needed. */
  showEverything(): void { this.group.visible = true; for (const q of this.group.children) q.visible = true; }

  update(run: RocketRun, t: number, place: Place): void {
    const { o } = this;
    let n = 0;
    for (const r of [...this.rocks, ...this.rubble]) r.visible = false;
    this.suit.visible = this.charred.visible = false;
    for (const j of run.junk) {
      if (j.what === 'rock' && n < ROCKS) {
        const m = this.rocks[n++];
        m.visible = j.brokenAt === null; // after that it is gravel
        o.position.copy(place(j.x, j.y, 0)); o.rotation.set(0, j.face, 0); o.scale.set(j.size * 1.18, j.size * 1.12, j.size * 1.02); o.updateMatrix();
        m.setMatrixAt(0, o.matrix); m.instanceMatrix.needsUpdate = true;
        if (j.brokenAt !== null) this.crumble(this.rubble[n - 1], j, t - j.brokenAt, place);
      }
      if (j.what === 'mech') this.stand(j, t, place);
    }
  }

  /** Lumps of it, thrown up and coming down around where it stood. Each one stops where it lands. */
  private crumble(m: T.InstancedMesh, j: Thing, since: number, place: Place): void {
    const { o } = this, r = new Rng(Math.round(j.x * 97 + j.y * 31));
    m.visible = true;
    for (let i = 0; i < LUMPS; i++) {
      const a = r.next() * 6.283, from = r.next() * j.size * 0.7, up = 5 + r.next() * 13, out = 1.5 + r.next() * 8, high = r.next() * j.size * 0.7, size = j.size * (0.09 + r.next() ** 2 * 0.24), spin = (2 + r.next() * 5) * (r.next() < 0.5 ? -1 : 1);
      const lands = (up + Math.sqrt(up * up + 2 * 26 * high)) / 26, s = Math.min(since, lands), away = from + out * s;
      o.position.copy(place(j.x + Math.cos(a) * away, j.y + Math.sin(a) * away, Math.max(0, high + up * s - 13 * s * s) - size * 0.12));
      o.rotation.set(spin * s, a * 3, spin * 0.6 * s); o.scale.setScalar(size); o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }

  /** It looks around until something lands on it. Then it sits down. */
  private stand(j: Thing, t: number, place: Place): void {
    const since = j.brokenAt === null ? -1 : t - j.brokenAt, m = since < 0 ? this.suit : this.charred, down = since < 0 ? 0 : 1 - Math.exp(-since * 3.4);
    m.visible = true;
    m.position.copy(place(j.x, j.y, 0.05 - 1.1 * down));
    m.rotation.set(0.34 * down, -j.face + (since < 0 ? 0.25 * Math.sin(t * 0.7) : 0.4 * down), 0.24 * down, 'YXZ');
  }
}
