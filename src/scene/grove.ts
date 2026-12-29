import * as T from 'three/webgpu';
import { Fn, float, positionWorld, smoothstep, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Rng } from '../game/rng';
import type { StrafeRun } from '../game/strafe';
import { sunward } from './bots3d';
import { bright, light, noise, soilPhoto, woods } from './daylight';
import { spruce } from './outlands';
import { conifer } from './trees';

const MOST = 380;
const CLEAR = 6.6; // meters from the middle of the road to the first trunks
const DEEP = 24; // and to the last ones
const PAST = 13; // meters of open road past either end of the row, before the trees close over it
const RUTS = 90; // pieces the road is made of
type Place = (x: number, y: number, up: number) => T.Vector3;

/** The tall pines on both sides of the road that the Strafing Run follows, and across it at the ends, and the road itself. */
export class Grove {
  readonly group = new T.Group();
  private trees: T.InstancedMesh;
  private deep: T.InstancedMesh; // the ones behind them, of which nobody sees much, with fewer twigs
  private shadows: T.InstancedMesh;
  private road: T.Mesh;
  private o = new T.Object3D();
  private c = new T.Color();

  constructor() {
    this.trees = new T.InstancedMesh(conifer(new Rng(61), 'spruce', 2), woods(), MOST);
    this.deep = new T.InstancedMesh(conifer(new Rng(62), 'spruce', 1), woods(), MOST);
    for (let i = 0; i < MOST; i++) for (const t of [this.trees, this.deep]) t.setColorAt(i, this.c.setScalar(0.1));
    const dark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x000000 });
    dark.opacityNode = Fn(() => { // a long cone, starting at the foot of the tree
      const along = uv().x, off = uv().y.sub(0.5).abs().mul(2), wide = along.oneMinus().mul(0.8).add(0.12);
      return float(1).sub(smoothstep(wide.mul(0.4), wide.add(0.14), off)).mul(smoothstep(0, 0.05, along)).mul(along.oneMinus().max(0).pow(0.6)).mul(0.6);
    })();
    this.shadows = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.47, 0, 0), dark, MOST);
    const dirt = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    dirt.fragmentNode = Fn(() => { // two ruts with dry grass between them, worn away unevenly at the edges
      const wander = noise(positionWorld.xz, 23).r.sub(0.5).mul(0.2), off = uv().x.sub(0.5).add(wander.mul(0.5)).abs().mul(2), lump = noise(positionWorld.xz, 7).r, near = texture(soilPhoto, positionWorld.xz.div(3.7)).rgb, wide = texture(soilPhoto, positionWorld.zx.div(11)).rgb, grit = bright(near).mul(0.7).add(bright(wide).mul(0.3));
      const deep = smoothstep(0.2, 0.08, off.sub(0.4).abs()), ends = smoothstep(0, 0.06, uv().y).mul(smoothstep(0, 0.06, uv().y.oneMinus()));
      // The wall of a rut that faces the sun is bright and the other one is dark.
      const wall = uv().x.sub(0.5).add(wander.mul(0.5)).sign().mul(off.sub(0.4)).mul(-6).clamp(-1, 1).mul(deep), c = near.mul(1.12).mul(bright(wide).mul(0.4).add(0.6)).mul(deep.mul(-0.32).add(1)).mul(wall.mul(0.32).add(1));
      return vec4(c.mul(light()), smoothstep(-0.12, 0.12, float(0.86).sub(off).add(lump.sub(0.5).mul(0.7)).add(grit.sub(1).mul(0.22)).sub(smoothstep(0.17, 0.02, off).mul(0.72))).mul(ends).mul(0.94));
    })();
    const strip = new T.BufferGeometry(), index: number[] = [], side: number[] = [];
    strip.setAttribute('position', new T.BufferAttribute(new Float32Array((RUTS + 1) * 6), 3));
    strip.setAttribute('normal', new T.BufferAttribute(new Float32Array((RUTS + 1) * 6).map((_, i) => +(i % 3 === 1)), 3));
    for (let i = 0; i <= RUTS; i++) { side.push(0, i / RUTS, 1, i / RUTS); if (i < RUTS) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
    strip.setAttribute('uv', new T.Float32BufferAttribute(side, 2));
    strip.setIndex(index);
    dirt.side = T.DoubleSide;
    this.road = new T.Mesh(strip, dirt);
    this.road.renderOrder = -2; this.shadows.renderOrder = -1;
    this.group.add(this.road, this.shadows, this.trees, this.deep);
    this.group.traverse((q) => { q.frustumCulled = false; });
    this.group.visible = false;
  }

  begin(run: StrafeRun, place: Place): void {
    const r = new Rng(run.seed + 505), half = run.length / 2, { o } = this, sun = sunward.value, turn = Math.atan2(sun.z, -sun.x), long = Math.hypot(sun.x, sun.z) / sun.y;
    const at = (s: number, aside: number) => { const p = run.path(s); return { x: p.x + aside, y: p.y }; };
    let n = 0, full = 0;
    const grown: { x: number; y: number }[] = [];
    const plant = (s: number, aside: number, tall = 1) => {
      const p = at(s, aside);
      if (n >= MOST || run.divers.some((d) => Math.hypot(d.home.x - p.x, d.home.y - p.y) < 6.5) || grown.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 2.3)) return;
      grown.push(p);
      const q = (1.2 + r.next() * 0.35) * (0.75 + tall * 0.25), up = (1.62 + r.next() * 0.34) * tall, foot = place(p.x, p.y, 0);
      o.position.copy(foot).setY(foot.y - 1.3); o.rotation.set((r.next() - 0.5) * 0.08, r.next() * 6.283, (r.next() - 0.5) * 0.08); o.scale.set(q, up, q); o.updateMatrix();
      const far = Math.abs(aside) > CLEAR + 8.5, to = far ? this.deep : this.trees, i = far ? n - full : full++;
      to.setMatrixAt(i, o.matrix); to.setColorAt(i, this.c.setScalar(0.055 + r.next() * 0.095));
      o.position.setY(foot.y + 0.3); o.rotation.set(0, turn, 0); o.scale.set(6.6 * up * long * 0.8, 1, 4.6 * q); o.updateMatrix();
      this.shadows.setMatrixAt(n++, o.matrix);
    };
    for (const side of [-1, 1]) for (let s = -half - PAST - 24; s < half + PAST + 24; s += 3.3 + r.next() * 1.7) plant(s, side * (CLEAR + r.next() * 1.7)); // the edge of the wood
    for (const end of [-1, 1]) for (let i = 0; i < 30; i++) plant(end * (half + PAST + r.next() * 26), (r.next() - 0.5) * 17, 0.94 + r.next() * 0.12); // where the road is gone
    for (let i = 0; i < 260; i++) plant((r.next() * 2 - 1) * (half + PAST + 26), (r.next() < 0.5 ? -1 : 1) * (CLEAR + 3 + (DEEP - CLEAR) * r.next() ** 1.3), 0.7 + r.next() * 0.35);
    for (let i = 0; i < 90; i++) plant((r.next() * 2 - 1) * (half + PAST + 44), (r.next() < 0.5 ? -1 : 1) * (DEEP + 1 + 26 * r.next() ** 1.6), 0.5 + r.next() * 0.4); // stragglers, so the wood thins out into the field
    this.trees.count = full; this.deep.count = n - full; this.shadows.count = n;
    this.trees.instanceMatrix.needsUpdate = this.trees.instanceColor!.needsUpdate = this.deep.instanceMatrix.needsUpdate = this.deep.instanceColor!.needsUpdate = this.shadows.instanceMatrix.needsUpdate = true;
    const { position } = this.road.geometry.attributes;
    for (let i = 0; i <= RUTS; i++) for (const k of [0, 1]) {
      const p = at((i / RUTS - 0.5) * (run.length + PAST * 2 + 16), (k - 0.5) * 9.6), v = place(p.x, p.y, 0.16);
      position.setXYZ(i * 2 + k, v.x, v.y, v.z);
    }
    position.needsUpdate = true;
  }

  showEverything(): void { this.group.visible = true; this.trees.count = this.deep.count = this.shadows.count = 1; }
}

/** One whole pine, trunk and all, with its foot broken off: about nine meters. It stands on zero, with the splintered end below. */
export function snapped(): T.Group {
  const g = new T.Group(), bark = new T.MeshBasicNodeMaterial(), trunk = new T.CylinderGeometry(0.1, 0.24, 6.4, 9, 6).translate(0, 1.6, 0), p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -1.5) p.setY(i, -1.6 - Math.abs(Math.sin(p.getX(i) * 40 + p.getZ(i) * 23)) * 0.85); // torn, not sawn
  trunk.computeVertexNormals();
  bark.fragmentNode = Fn(() => vec4(vec3(0.115, 0.075, 0.048).mul(noise(vec2(uv().x.mul(4), uv().y.mul(1.2)), 1.3).r.mul(0.9).add(0.5)).mul(light(1, 0.3)), 1))();
  const crown = new T.InstancedMesh(spruce(new Rng(12)), woods(), 1);
  crown.setMatrixAt(0, new T.Matrix4()); crown.setColorAt(0, new T.Color().setScalar(0.12));
  g.add(new T.Mesh(trunk, bark), crown);
  g.traverse((q) => { q.frustumCulled = false; });
  return g;
}
/** A branch or two of one. */
export function sprig(): T.InstancedMesh {
  const m = new T.InstancedMesh(spruce(new Rng(3)).scale(0.42, 0.24, 0.42), woods(), 1);
  m.setMatrixAt(0, new T.Matrix4()); m.setColorAt(0, new T.Color().setScalar(0.13)); m.frustumCulled = false;
  return m;
}
