import * as T from 'three/webgpu';
import { Fn, float, mix, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Rng } from '../game/rng';
import { orbit } from './heavens';
import { patches } from './gear';
import { bar, block, join, plate, tube, type Skin } from './pelican';
import { Press } from './plating';
import { smooth } from './planet';

// What one wrong move looks like from outside: a quiet ship, then no ship, and then, because that is how it is done, the next one.

/** Seconds after the last touch: when it is seen from outside, when it goes, and when the new one is there. */
export const CUT = 1.05, GOES = 2.2, COMES = 4.5;
const CHUNKS = 150, EMBERS = 260;
const SHIP = { x: 0, y: 1.6, turn: 0.72, tip: 0.13 };

const PALE: Skin = [0.2, 0.215, 0.245, 0.4], GREY: Skin = [0.115, 0.124, 0.142, 0.35], DARK: Skin = [0.045, 0.048, 0.055, 0.3], YELLOW: Skin = [0.5, 0.29, 0.008, 0.3], HOT: Skin = [1, 0.3, 0.05, 5], WARM: Skin = [1, 0.16, 0.02, 2.4];
/** A piece of hull that was torn out: plates on one side, ribs on the other, and an edge that is still hot. */
function sheet(): T.BufferGeometry {
  const r = new Rng(3), press = new Press(new Rng(5)), n = 11, rim = Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283, d = 0.42 + r.next() * 0.3; return [Math.cos(a) * d, Math.sin(a) * d * 0.72] as const; }), parts: T.BufferGeometry[] = [];
  rim.forEach(([x, z], i) => { const [u, w] = rim[(i + 1) % n], y = 0.03 * Math.sin(i * 2.1), v = 0.03 * Math.sin((i + 1) * 2.1); parts.push(plate(GREY, [0, 0.035, 0], [u, 0.03 + v, w], [x, 0.03 + y, z]), plate(DARK, [0, -0.035, 0], [x, -0.03 + y, z], [u, -0.03 + v, w]), plate(i % 3 ? WARM : HOT, [x, 0.03 + y, z], [u, 0.03 + v, w], [u, -0.03 + v, w], [x, -0.03 + y, z])); });
  press.face([0, 0.035, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]).clad(0.72, 0.5, [PALE, PALE, GREY], { size: 0.34, thick: 0.03, gap: 0.02, holes: 0.2 });
  for (const x of [-0.26, 0, 0.24]) parts.push(block(DARK, [0.035, 0.09, 0.62 - Math.abs(x)], [x, -0.06, 0], { cut: 0.01 })); parts.push(bar(DARK, [-0.4, -0.09, 0.1], [0.42, -0.09, 0.02], 0.03));
  return join([press.done(), ...parts]);
}
/** A length of the gun deck: beams, braces and a rail, bent. */
function deck(): T.BufferGeometry {
  const L = 0.75;
  return join([block(DARK, [0.34, 0.05, L * 2], [0, 0, 0], { cut: 0.01 }), ...[-0.17, 0.17].flatMap((x) => [block(GREY, [0.04, 0.09, L * 2 + 0.1], [x, 0, 0], { cut: 0.01 }), bar(GREY, [x, 0.17, -L], [x + 0.05, 0.13, L * 0.5], 0.018), ...[0, 1, 2, 3, 4, 5].flatMap((i) => [bar(GREY, [x, 0, -L + i * 0.25], [x + 0.01 * i, 0.16, -L + i * 0.25], 0.016), bar(PALE, [x, -0.03, -L + i * 0.25], [x * 0.3, -0.24, -L + i * 0.25 + 0.12], 0.024)])]), bar(PALE, [0, -0.24, -L], [0.03, -0.24, L * 0.8], 0.05), ...[-1, 1].map((s) => block(s > 0 ? HOT : WARM, [0.3, 0.035, 0.02], [0, 0, s * (L + 0.005)], { cut: 0 }))]);
}
/** A corner of the armor with its yellow edge, and pipes that went somewhere once. */
function corner(): T.BufferGeometry {
  const press = new Press(new Rng(21)); press.face([0, 0, 0.09], [1, 0, 0], [0, 1, 0], [0, 0, 1]).clad(0.56, 0.4, [PALE, GREY], { size: 0.26, thick: 0.03, gap: 0.02 });
  return join([press.done(), block(GREY, [0.62, 0.46, 0.17], [0, 0, 0], { cut: 0.05, top: [0.7, 0.8] }), block(YELLOW, [0.07, 0.48, 0.18], [0.33, 0, 0], { cut: 0.02 }), tube(DARK, 0.05, 0.5, [-0.4, 0.08, 0.02], 'x', 0.05, 8), tube(GREY, 0.035, 0.34, [-0.36, -0.08, -0.03], 'x', 0.035, 8), tube(HOT, 0.045, 0.01, [-0.655, 0.08, 0.02], 'x', 0.045, 8), block(WARM, [0.03, 0.3, 0.12], [-0.29, 0, 0], { cut: 0 })]);
}

export class Doomsday {
  readonly group = new T.Group();
  private sky = orbit();
  private old = this.sky.hull(new T.Euler(SHIP.tip, SHIP.turn, 0, 'YXZ'));
  private fresh = this.sky.hull(new T.Euler(SHIP.tip, -0.95, 0, 'YXZ'));
  private age = uniform(0);
  private puffs: { mesh: T.Mesh; way: T.Vector3; big: number; late: number; k: T.UniformNode<'float', number> }[] = [];
  private flare: T.Mesh; private flareUp = uniform(0);
  private ring: T.Mesh; private ringAt = uniform(0);
  private jump: T.Mesh; private jumpUp = uniform(0);
  private chunks: T.InstancedMesh[] = []; private ways: { from: T.Vector3; way: T.Vector3; spin: T.Vector3; size: number }[] = [];
  private embers: T.InstancedMesh; private sparks: { from: T.Vector3; way: T.Vector3; size: number; life: number }[] = [];
  private cool = uniform(1);

  constructor() {
    const { group, sky } = this, r = new Rng(404);
    group.add(sky.dome, this.old, this.fresh);
    for (const s of [this.old, this.fresh]) { s.rotation.order = 'YXZ'; s.position.set(SHIP.x, SHIP.y, 0); s.rotation.set(SHIP.tip, s === this.old ? SHIP.turn : -0.95, 0); } // the next one looks the other way, so that nobody takes it for the last one
    const light = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false } as const, q = uv().sub(0.5).mul(2), d = q.length();
    // Fire that rolls outward, cools to brown, and is gone. In space nobody minds that it is round.
    for (let i = 0; i < 13; i++) {
      const k = uniform(0), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }), at = q.mul(0.42).add(uniform(new T.Vector2(i * 0.37, i * 0.21)));
      m.fragmentNode = Fn(() => {
        const lump = patches(at.sub(q.mul(k.mul(0.12)))).mul(0.55).add(patches(at.mul(2.7).sub(q.mul(k.mul(0.2)))).mul(0.3)).add(patches(at.mul(6.3)).mul(0.15)), body = smoothstep(1, 0.42, d.add(lump.oneMinus().mul(0.6))), hot = lump.mul(1.15).sub(k.mul(1.25)).add(0.12);
        const fire = mix(mix(vec3(0.05, 0.03, 0.026), vec3(0.95, 0.17, 0.02), smoothstep(0.12, 0.5, hot)), vec3(2.3, 1.15, 0.36), smoothstep(0.55, 1.05, hot)), much = body.mul(smoothstep(1, 0.55, k)).toVar();
        return vec4(fire.mul(much), much.mul(0.86));
      })();
      const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), m); mesh.renderOrder = 4 + (i % 3); mesh.rotation.z = r.next() * 6.3; group.add(mesh);
      const along = i < 9 ? (i / 8 - 0.5) * 11 : (r.next() - 0.5) * 5; // along the ship, and then around it
      this.puffs.push({ mesh, k, way: new T.Vector3(0, 0, along).applyEuler(new T.Euler(SHIP.tip, SHIP.turn, 0, 'YXZ')).add(new T.Vector3((r.next() - 0.5) * 2, (r.next() - 0.5) * 3, r.next() * 2)), big: 3 + r.next() * 2.6, late: Math.abs(along) * 0.045 + r.next() * 0.08 });
    }
    const star = (k: T.UniformNode<'float', number>, tint: T.Node<'vec3'>) => { const m = new T.MeshBasicNodeMaterial({ ...light, depthTest: false }), spike = q.y.abs().mul(-34).exp().mul(q.x.abs().oneMinus().max(0).pow(2)).add(q.x.abs().mul(-60).exp().mul(q.y.abs().oneMinus().max(0).pow(3)).mul(0.5)); m.colorNode = tint.mul(d.mul(-7).exp().mul(3).add(spike).add(d.oneMinus().max(0).pow(3).mul(0.4))).mul(k).mul(smoothstep(1, 0.8, d)); const o = new T.Mesh(new T.PlaneGeometry(1, 1), m); o.renderOrder = 9; group.add(o); return o; };
    this.flare = star(this.flareUp, vec3(3.4, 2.6, 1.7)); this.flare.scale.setScalar(46); this.flare.position.set(0, SHIP.y, 5);
    this.jump = star(this.jumpUp, vec3(0.9, 1.9, 3.6)); this.jump.scale.setScalar(26);
    const wave = new T.MeshBasicNodeMaterial({ ...light, side: T.DoubleSide }), edge = d.sub(0.9);
    wave.colorNode = vec3(0.5, 1.1, 2.2).mul(smoothstep(0.1, 0, edge.max(0))).mul(smoothstep(-0.55, 0, edge).pow(3)).mul(patches(vec2(q.y.atan(q.x).mul(0.9), float(0.3))).mul(0.6).add(0.5)).mul(this.ringAt.oneMinus().max(0).pow(1.4));
    this.ring = new T.Mesh(new T.PlaneGeometry(2, 2), wave); this.ring.position.set(0, SHIP.y, 0); this.ring.rotation.set(-1.18, 0.2, 0.3); this.ring.renderOrder = 8; group.add(this.ring);

    // What is left of it.
    const shapes = [sheet(), deck(), corner()], n = CHUNKS / 3;
    for (const g of shapes) { const m = new T.InstancedMesh(g, sky.paint, n); m.frustumCulled = false; this.chunks.push(m); group.add(m); }
    const turn = new T.Euler(SHIP.tip, SHIP.turn, 0, 'YXZ'), aim = () => new T.Vector3(r.next() - 0.5, r.next() - 0.5, r.next() - 0.5).normalize();
    for (let i = 0; i < CHUNKS; i++) { const from = new T.Vector3((r.next() - 0.5) * 3, (r.next() - 0.5) * 2, (r.next() - 0.5) * 11).applyEuler(turn), way = from.clone().multiplyScalar(0.25).add(aim().multiplyScalar(1)).normalize().multiplyScalar(0.6 + r.next() ** 2 * 5); this.ways.push({ from, way, spin: aim().multiplyScalar(1 + r.next() * 4), size: 0.25 + r.next() ** 3 * 1.7 }); }
    const ember = new T.MeshBasicNodeMaterial(light); ember.colorNode = mix(vec3(1.6, 0.25, 0.03), vec3(5, 2.6, 0.9), this.cool).mul(smoothstep(1, 0.2, d)).mul(this.cool.mul(0.9).add(0.1));
    this.embers = new T.InstancedMesh(new T.PlaneGeometry(1, 1), ember, EMBERS); this.embers.frustumCulled = false; this.embers.renderOrder = 7; group.add(this.embers);
    for (let i = 0; i < EMBERS; i++) this.sparks.push({ from: new T.Vector3((r.next() - 0.5) * 2, (r.next() - 0.5) * 2, (r.next() - 0.5) * 9).applyEuler(turn), way: aim().multiplyScalar(2 + r.next() * 9), size: 0.06 + r.next() * 0.13, life: 0.7 + r.next() * 2.2 });
  }

  /** Where to look from. */
  frame(camera: T.PerspectiveCamera, t: number, still: boolean): void {
    const wide = Math.max(1, 0.62 / camera.aspect), far = (45 - (still ? 0 : 1.1 * Math.min(8, t))) * wide, hit = still ? 0 : Math.max(0, 1 - Math.abs(t - GOES - 0.25) * 2.4), s = hit * 0.35;
    camera.position.set(s * Math.sin(t * 83), SHIP.y + 0.15 * far + s * Math.sin(t * 71), far); camera.lookAt(0, SHIP.y - 1.3, 0); camera.updateMatrixWorld();
  }

  /** `t` counts from the last touch. */
  update(t: number, camera: T.Camera, still: boolean): void {
    const { old, fresh } = this, gone = t - GOES, here = t - COMES, o = new T.Object3D();
    this.sky.hold(t); this.age.value = t; this.sky.dome.position.copy(camera.position);
    const bob = still ? 0 : 0.06 * Math.sin(t * 1.1);
    old.visible = gone < 0.1; old.position.y = SHIP.y + bob;
    // A moment before it goes, light comes out of every seam.
    this.flareUp.value = gone < 0 ? 0.13 * smooth(-0.28, 0, gone) : (still ? 0.5 : 1) * Math.exp(-gone * 6.5) + 0.03 * Math.exp(-gone * 1.5);
    this.flare.visible = this.flareUp.value > 0.004; this.flare.quaternion.copy(camera.quaternion);
    this.ringAt.value = Math.max(0, gone) / 1.7; this.ring.visible = gone > 0.05 && gone < 1.7; this.ring.scale.setScalar(2 + 17 * (1 - Math.exp(-Math.max(0, gone) * 1.9)));
    for (const p of this.puffs) { const a = gone - p.late, k = Math.max(0, a) / 2.7; p.mesh.visible = a > 0 && k < 1; p.k.value = k; p.mesh.position.copy(p.way).multiplyScalar(1 + 0.5 * k).add(new T.Vector3(0, SHIP.y, 1)); p.mesh.scale.setScalar(p.big * (0.25 + 1.1 * (1 - Math.exp(-Math.max(0, a) * 2.6)))); }
    const d = Math.max(0, gone), out = 1.5 * (1 - Math.exp(-d * 1.4)) + d * 0.34 + 2.4 * (1 - Math.exp(-Math.max(0, here + 0.05) * 2.2)); // the new ship pushes them out of its way
    for (const m of this.chunks) m.visible = gone > 0;
    if (gone > 0) {
      this.ways.forEach((w, i) => { o.position.copy(w.from).addScaledVector(w.way, out).add(new T.Vector3(0, SHIP.y, 0)); o.rotation.set(w.spin.x * d, w.spin.y * d, w.spin.z * d); o.scale.setScalar(w.size); o.updateMatrix(); this.chunks[i % 3].setMatrixAt(Math.floor(i / 3), o.matrix); });
      for (const m of this.chunks) m.instanceMatrix.needsUpdate = true;
      this.sparks.forEach((s, i) => { o.position.copy(s.from).addScaledVector(s.way, 1.1 * (1 - Math.exp(-d * 1.2))).add(new T.Vector3(0, SHIP.y, 0)); o.quaternion.copy(camera.quaternion); o.scale.setScalar(s.size * Math.max(0, 1 - d / s.life)); o.updateMatrix(); this.embers.setMatrixAt(i, o.matrix); });
      this.embers.instanceMatrix.needsUpdate = true;
    }
    this.embers.visible = gone > 0 && gone < 3; this.cool.value = Math.exp(-d * 0.9); this.sky.heat.value = Math.exp(-d * 0.55) * 1.3;
    // The next one, a little too fast, and it stops exactly where the last one was.
    const k = Math.min(1, Math.max(0, (here + 0.34) / 0.34)), away = 420 * (1 - k) ** 2.2, dir = new T.Vector3(0, 0, 1).applyEuler(fresh.rotation), rock = still || here < 0 ? 0 : Math.exp(-here * 2.6) * Math.sin(here * 9);
    fresh.visible = here > -0.34; fresh.position.set(SHIP.x, SHIP.y + bob, 0).addScaledVector(dir, away - 0.7 * rock); fresh.scale.set(1, 1, 1 + 9 * (1 - k)); fresh.rotation.x = SHIP.tip - 0.05 * rock;
    this.jumpUp.value = here < -0.05 ? 0 : (still ? 0.4 : 0.85) * Math.exp(-Math.max(0, here) * 7); this.jump.visible = this.jumpUp.value > 0.004; this.jump.position.copy(dir).multiplyScalar(4.5).add(new T.Vector3(0, SHIP.y, 0)); this.jump.quaternion.copy(camera.quaternion);
  }
}
