import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, mix, normalWorld, positionLocal, positionView, positionWorld, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { CRUISE, SKY_LANE, type FrankRun, type Peak } from '../game/frank';
import { Rng } from '../game/rng';
import { sunward } from './bots3d';
import { Person } from './crew';
import { air, churn, light, noise, sky, smokeLight } from './daylight';
import { SUN } from './outlands';
import { Pelican } from './pelican';
import { smooth } from './planet';

type Float = T.Node<'float'>;
type Vec3 = T.Node<'vec3'>;

/** The game's lane is narrow, to fit a thumb. Out here it is this many times wider. */
const WIDE = 3.2;
const SEA = -30; // the top of the clouds, below the ship
const PACE = 1.5; // how much faster the clouds go by than the game's meters
const POOL = 5, SIDES = 14, WISPS = 26, FLECKS = 60, DUST = 34;
const FEET = 1.8; // from the belly to the ground, with its feet down
export const DIVERS = [0xd8433c, 0x3f7fe0, 0x43b04a, 0x9a55d8];

/** A mountain top: a ragged cone, 1 high and about 1 wide halfway up, that comes out of the clouds. */
function peak(seed: number): T.BufferGeometry {
  const r = new Rng(seed), g = new T.ConeGeometry(1, 1, 34, 26, true), p = g.attributes.position;
  const waves = Array.from({ length: 7 }, (_, i) => ({ n: [2, 3, 4, 6, 9, 13, 19][i], at: r.next() * 6.3, tilt: (r.next() - 0.5) * 9, deep: [0.2, 0.17, 0.12, 0.1, 0.07, 0.05, 0.035][i] }));
  const lean = [(r.next() - 0.5) * 0.3, (r.next() - 0.5) * 0.3];
  for (let i = 0; i < p.count; i++) {
    const up = p.getY(i) + 0.5, a = Math.atan2(p.getZ(i), p.getX(i));
    let k = 1;
    for (const w of waves) k += w.deep * (1 - Math.abs(Math.sin((a * w.n) / 2 + w.at + up * w.tilt)) * 2);
    const out = ((1 - up) ** 0.86 * 1.02 + 0.015) * k, ledge = 0.018 * Math.sin(up * 46 + a * 3 + seed) + 0.012 * Math.sin(up * 91 - a * 5);
    p.setXYZ(i, Math.cos(a) * (out + ledge) + lean[0] * up * up, up + 0.03 * Math.sin(a * 7 + up * 20) * (1 - up), Math.sin(a) * (out + ledge) + lean[1] * up * up);
  }
  return toCreasedNormals(g, 0.75);
}

const washed = (color: Vec3, white: T.UniformNode<'float', number>, reach = 620): T.Node<'vec4'> => {
  const dir = positionWorld.sub(cameraPosition).normalize(), far = positionView.length().div(reach);
  return vec4(mix(mix(color, air(dir), float(1).sub(far.pow(1.6).negate().exp())), vec3(0.86, 0.8, 0.74), white), 1);
};

/** What there is to see outside: the Pelican from behind, a sea of clouds with mountains in it, and the place it lands. */
export class Skies {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(46, 1.4, 0.5, 2400);
  readonly pelican = new Pelican();
  /** How much cloud there is all around, 0 to 1. */
  readonly white = uniform(0);
  private slid = uniform(new T.Vector2());
  private high = new T.Group();
  private low = new T.Group();
  private peaks: { mesh: T.Mesh; skirt: T.Group; of: Peak | null }[] = [];
  private sides: { mesh: T.Mesh; skirt: T.Group; x: number; z: number; tall: number }[] = [];
  private wisps: { mesh: T.Mesh; x: number; y: number; z: number }[] = [];
  private flecks: { mesh: T.Mesh; at: T.Vector3; v: T.Vector3; born: number }[] = [];
  private dust: { mesh: T.Mesh; a: number; far: number; size: number; at: number }[] = [];
  private squad: Person[] = [];
  private legs = new T.Group();
  private beam: T.Mesh;
  private beamPower = uniform(1);
  private glow = uniform(0);
  private run: FrankRun | null = null;
  private far = 0;
  private last = 0;
  private shake = 0;
  private roll = 0;
  private hits = 0;
  private swing = 0;

  constructor() {
    const { scene, high, low } = this;
    scene.add(high, low, this.pelican.group);
    const dome = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false });
    dome.fragmentNode = Fn(() => vec4(mix(sky(positionWorld.sub(cameraPosition).normalize()), vec3(0.86, 0.8, 0.74), this.white), 1))();
    const ball = new T.Mesh(new T.SphereGeometry(1800, 32, 20), dome);
    ball.renderOrder = -5; ball.frustumCulled = false;
    scene.add(ball);
    high.add(this.clouds());

    // Rock with snow on whatever is flat enough to hold it.
    const rock = new T.MeshBasicNodeMaterial({ transparent: true });
    rock.fragmentNode = Fn(() => {
      const p = positionLocal, n = normalWorld, grain = noise(vec2(p.x.add(p.z), p.y.mul(1.6)), 0.7), wide = noise(vec2(p.x.sub(p.z).mul(1.3), p.y), 1.9);
      const face = mix(vec3(0.1, 0.095, 0.1), vec3(0.3, 0.255, 0.225), grain.r.mul(0.6).add(wide.g.mul(0.5)));
      const fine = noise(vec2(p.x.mul(1.3).add(p.z), p.y.mul(2.6)), 0.23), snow = smoothstep(0.2, 0.44, n.y.add(grain.g.sub(0.5).mul(0.7)).add(fine.r.sub(0.5).mul(0.35)).add(p.y.sub(0.62).mul(0.4)));
      const lumps = fine.b.sub(0.5).mul(1.3).add(grain.b.sub(0.5).mul(1.2)).add(1).clamp(0.4, 1.5);
      const rocky = mix(face.mul(fine.g.mul(0.5).add(0.75)), vec3(0.6, 0.64, 0.73), snow).mul(light(lumps, 0.12));
      // The clouds close softly around its foot.
      const bank = positionWorld.y.sub(SEA).add(noise(positionWorld.xz.add(this.slid), 60).r.mul(16)), color = mix(vec3(0.42, 0.42, 0.46), rocky, smoothstep(12, 30, bank));
      return vec4(washed(color.add(vec3(1.2, 0.12, 0.04).mul(this.glow).mul(attribute<'float'>('mark', 'float'))), this.white).rgb, smoothstep(9, 22, bank));
    })();
    const shapes = [7, 19, 31].map((s) => { const g = peak(s); g.setAttribute('mark', new T.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); return g; });
    const puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    puff.fragmentNode = Fn(() => {
      const q = uv().sub(0.5).mul(2), r = q.length(), edge = churn(uv().mul(0.55).add(positionWorld.xz.mul(0.0013)));
      const thick = float(1).sub(smoothstep(0.25, 0.95, r.add(edge.mul(0.42))));
      return vec4(washed(smokeLight(q.y.mul(0.5).add(0.62).add(edge.mul(0.3)).clamp(0.1, 1)).mul(0.27), this.white).rgb, thick.mul(0.93));
    })();
    const board = new T.PlaneGeometry(1, 1);
    const skirt = () => { const g = new T.Group(); for (let i = 0; i < 6; i++) { const m = new T.Mesh(board, puff); const a = (i / 6) * 6.28 + 0.4; m.position.set(Math.cos(a) * 0.92, 0, Math.sin(a) * 0.55 + 0.4); m.scale.set(1.5, 0.62, 1); m.renderOrder = 3; g.add(m); } return g; };
    for (let i = 0; i < POOL; i++) { const mesh = new T.Mesh(shapes[i % 3], rock), s = skirt(); mesh.visible = s.visible = false; high.add(mesh, s); this.peaks.push({ mesh, skirt: s, of: null }); }
    const r = new Rng(44);
    for (let i = 0; i < SIDES; i++) {
      const mesh = new T.Mesh(shapes[i % 3], rock), s = skirt();
      high.add(mesh, s);
      this.sides.push({ mesh, skirt: s, x: (i % 2 ? 1 : -1) * (75 + r.next() * 210), z: -(i / SIDES) * 1100, tall: 50 + r.next() * 75 });
      mesh.rotation.y = r.next() * 6;
    }
    const wisp = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const near = uniform(1);
    wisp.fragmentNode = Fn(() => {
      const q = uv().sub(0.5).mul(2), edge = churn(uv().mul(vec2(0.5, 0.2)).add(positionWorld.x.mul(0.004)));
      const thick = float(1).sub(smoothstep(0.1, 0.9, q.length().add(edge.mul(0.5)))), d = positionView.length();
      return vec4(washed(smokeLight(q.y.mul(0.4).add(0.6)).mul(0.29), this.white).rgb, thick.mul(0.42).mul(smoothstep(8, 40, d)).mul(near));
    })();
    for (let i = 0; i < WISPS; i++) { const m = new T.Mesh(board, wisp); m.scale.set(34 + r.next() * 40, 5 + r.next() * 8, 1); m.renderOrder = 6; high.add(m); this.wisps.push({ mesh: m, x: (r.next() - 0.5) * 150, y: -19 + r.next() * 44, z: -(i / WISPS) * 420 }); }
    const chip = new T.MeshBasicNodeMaterial();
    chip.fragmentNode = Fn(() => vec4(vec3(0.42, 0.4, 0.4).mul(light()), 1))();
    for (let i = 0; i < FLECKS; i++) { const m = new T.Mesh(new T.TetrahedronGeometry(0.3 + r.next() * 0.7), chip); m.visible = false; scene.add(m); this.flecks.push({ mesh: m, at: new T.Vector3(), v: new T.Vector3(), born: -9 }); }
    this.ground(low);
    for (const [x, z] of [[-1.25, -3.1], [1.25, -3.1], [-0.95, 4.3], [0.95, 4.3]]) { // the legs it stands on
      const leg = new T.Mesh(mergeGeometries([new T.CylinderGeometry(0.1, 0.13, 1.5, 10).translate(0, -0.9, 0), new T.CylinderGeometry(0.42, 0.55, 0.16, 14).translate(0, -FEET + 0.08, 0)])!, new T.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.5 }));
      leg.position.set(x, 0, z); this.legs.add(leg);
    }
    this.pelican.group.add(this.legs);
    this.beam = this.beacon();
    low.add(this.beam);
    const cloud = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    cloud.fragmentNode = Fn(() => {
      const q = uv().sub(0.5).mul(2), edge = churn(uv().mul(0.5).add(positionWorld.xz.mul(0.02)));
      const life = attribute<'float'>('mark', 'float');
      return vec4(vec3(0.3, 0.235, 0.17).mul(smokeLight(q.y.mul(0.5).add(0.6).clamp(0.1, 1))).mul(0.75), float(1).sub(smoothstep(0.15, 0.95, q.length().add(edge.mul(0.45)))).mul(life));
    })();
    for (let i = 0; i < DUST; i++) {
      const g = new T.PlaneGeometry(1, 1);
      g.setAttribute('mark', new T.BufferAttribute(new Float32Array(4), 1));
      const m = new T.Mesh(g, cloud);
      m.renderOrder = 7; low.add(m);
      this.dust.push({ mesh: m, a: r.next() * 6.283, far: 5 + r.next() * 16, size: 5 + r.next() * 7, at: r.next() });
    }
    // The squad, for whom this has been a long three minutes.
    this.scene.add(new T.HemisphereLight(0x9db4d8, 0x4a3a28, 1.6));
    const sun = new T.DirectionalLight(0xffd9a8, 3.4);
    sun.position.copy(SUN).multiplyScalar(40);
    this.scene.add(sun);
    DIVERS.forEach((c) => { const p = soldier(c); low.add(p.body); this.squad.push(p); });
  }

  resize(aspect: number): void {
    if (this.camera.aspect === aspect) return;
    this.camera.aspect = aspect; this.zoom(this.lens);
  }
  private lens = 40;
  /** Sets how wide the view is, and wider still on a tall picture, so that the Pelican fits. */
  private zoom(fov: number): void {
    this.lens = fov;
    this.camera.fov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.05 / this.camera.aspect)) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
  }

  /** Where the peak he is about to hit is on the picture, 0 to 1 from its top left. */
  mark(p: Peak): { x: number; y: number } | null {
    const one = this.peaks.find((q) => q.of === p);
    if (!one) return null;
    const v = one.mesh.position.clone().setY(4).project(this.camera);
    return v.z > 1 ? null : { x: v.x * 0.5 + 0.5, y: 0.5 - v.y * 0.5 };
  }

  showEverything(): void { this.low.visible = this.high.visible = true; for (const q of [...this.peaks, ...this.sides]) q.mesh.visible = q.skirt.visible = true; for (const f of this.flecks) f.mesh.visible = true; }

  update(run: FrankRun, still: boolean): void {
    if (run !== this.run) { this.run = run; this.last = run.time; this.far = 0; this.shake = this.roll = this.swing = 0; this.hits = 0; for (const p of this.peaks) p.of = null; for (const f of this.flecks) f.born = -9; }
    const dt = Math.max(0, Math.min(0.1, run.time - this.last)), t = run.time, land = run.phase === 'land', rush = run.phase === 'rush', q = t - run.since;
    this.last = t;
    sunward.value.copy(SUN);
    this.high.visible = !land; this.low.visible = this.legs.visible = land;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    // Into the cloud on the way down, and out of it over the landing zone.
    this.white.value = rush ? smooth(1.75, 2.45, q) : land ? 1 - smooth(0, 0.75, q) : 1 - smooth(0, 0.7, t);
    if (land) this.touchDown(run, q, still); else this.cruise(run, dt, t, rush ? q : -1, still);
    this.camera.updateMatrixWorld();
  }

  private cruise(run: FrankRun, dt: number, t: number, rush: number, still: boolean): void {
    const { pelican: ship, camera } = this, going = run.speed * PACE;
    this.far += going * dt;
    this.slid.value.set(0, -this.far);
    const x = run.x * WIDE, away = !run.onStick && !run.shaken && run.phase === 'fly', fast = rush < 0 ? 0 : smooth(0.35, 1.1, rush);
    // With nobody at the stick it holds its course, but wallows a little.
    const drunk = away && !still ? 1 : 0;
    this.swing += (drunk - this.swing) * Math.min(1, dt * 2.5);
    this.roll += (-run.vx * 0.062 - this.roll) * Math.min(1, dt * 9);
    const hurt = Math.exp(-Math.max(0, t - run.hitAt) * 2.6) * (t > run.hitAt ? 1 : 0);
    const rise = 1 - smooth(0.2, 3, t);
    ship.group.position.set(x, rise * 16 + Math.sin(t * 1.3) * 0.5 + this.swing * Math.sin(t * 2.1) * 0.9 - fast * 3 - smooth(1.2, 2.5, rush) * 14, rise * 10 - fast * 9);
    ship.group.rotation.set(-0.02 - rise * 0.16 - smooth(1, 2.2, rush) * 0.32 + this.swing * 0.05 * Math.sin(t * 1.7) + hurt * 0.25 * Math.sin(t * 27), -run.vx * 0.02 + this.swing * 0.07 * Math.sin(t * 0.9), this.roll + this.swing * 0.13 * Math.sin(t * 1.25) + hurt * 0.4 * Math.sin(t * 21));
    ship.pose(0.04 + 0.12 * Math.abs(run.vx) / 9, run.vx * 0.02, rush < 0 ? 0.9 : 0.9 + fast * 1.9);
    ship.lamps.value = t % 1.1 < 0.12 ? 1 : 0.12;

    const danger = run.danger;
    this.glow.value = danger ? 0.12 + 0.1 * Math.sin(t * 12) : 0;
    for (const one of this.peaks) if (one.of && !run.peaks.includes(one.of)) one.of = null;
    for (const p of run.peaks) {
      let one = this.peaks.find((o) => o.of === p);
      if (!one && p.at > t) { one = this.peaks.find((o) => !o.of || o.of.at < t - 0.8); if (one) { one.of = p; one.mesh.rotation.y = p.x * 7 + p.shape * 2; } }
      if (one) (one.mesh.geometry.attributes.mark as T.BufferAttribute).needsUpdate = false;
      if (p.hit && one && this.hits < run.dents && p === run.peaks.filter((o) => o.hit).at(-1)) { this.hits = run.dents; this.burst(t, x + Math.sign(p.x - run.x || 1) * 4); this.shake = 1; }
    }
    for (const { mesh, skirt, of } of this.peaks) {
      const z = of ? -(of.at - t) * CRUISE * PACE : 0;
      mesh.visible = skirt.visible = !!of && z < 34 && z > -420;
      if (!of || !mesh.visible) continue;
      // As wide at the ship's height as the rules say, so what looks clear is clear.
      const tall = 62, base = (of.half * WIDE) / 0.47, up = smooth(-1, 0.35, t - of.seenAt - 0.2);
      mesh.scale.set(base, tall, base * 0.8); mesh.position.set(of.x * WIDE, SEA - 6 - (1 - up) * 30, z);
      skirt.position.set(of.x * WIDE, SEA + 7, z); skirt.scale.set(base, 24, base * 0.8);
    }
    for (const s of this.sides) {
      let z = ((s.z + this.far) % 1100); if (z > 60) z -= 1100;
      s.mesh.scale.set(s.tall * 0.85, s.tall, s.tall * 0.85); s.mesh.position.set(s.x, SEA - 8, z);
      s.skirt.position.set(s.x, SEA + 7, z); s.skirt.scale.set(s.tall * 0.72, 26, s.tall * 0.7);
    }
    for (const w of this.wisps) { let z = (w.z + this.far * 1.25) % 420; if (z > 14) z -= 420; w.mesh.position.set(w.x + x * 0.3, w.y, z); }
    this.scraps(t, dt, going);

    const jolt = still ? 0 : this.shake * 0.7 + fast * 0.22;
    camera.position.set(x * 0.72 + jolt * Math.sin(t * 71), 7.2 + rise * 3 + jolt * Math.sin(t * 83) + fast * 1.4, 26 - fast * 1);
    camera.lookAt(x * 0.84, 1.4 + rise * 6 - smooth(1.2, 2.5, rush) * 8, -40);
    camera.rotateZ(-run.vx * 0.006);
    const fov = 40 + fast * 22;
    if (Math.abs(this.lens - fov) > 0.01) this.zoom(fov);
  }

  /** Down through the last cloud and onto the pad, as if it had been in a hurry all along. */
  private touchDown(run: FrankRun, q: number, still: boolean): void {
    const { pelican: ship, camera } = this, down = 1 - (1 - Math.min(1, q / 1.05)) ** 2.4, settle = Math.max(0, q - 0.95), squat = Math.exp(-settle * 5) * Math.sin(Math.min(1, settle * 3) * Math.PI) * 0.35;
    ship.group.position.set(0, FEET + (1 - down) * 21 - squat, (1 - down) * 16);
    ship.group.rotation.set((1 - down) * 0.2, 0.55, Math.sin(q * 5) * 0.05 * (1 - down));
    ship.pose(1, 0, 1.2 - 0.9 * smooth(0.9, 2, q));
    ship.lamps.value = q % 1.1 < 0.12 ? 1 : 0.12;
    this.beamPower.value = 1 - smooth(0.7, 1.4, q);
    const hatch = ship.group.localToWorld(new T.Vector3(0, 0, 6.5));
    this.squad.forEach((p, i) => {
      // From behind their rock and up the ramp, as fast as legs go.
      const k = smooth(0, 1, (q - 0.75 - i * 0.28) / 1.75), from = new T.Vector3(17 - i * 1.1, 0, 21 + (i % 2) * 2.4), to = hatch.clone().setY(0).add(new T.Vector3((i % 2) * 0.8 - 0.4, 0, 0));
      const at = from.clone().lerp(to, k);
      p.body.position.copy(at); p.body.rotation.y = Math.atan2(from.x - to.x, from.z - to.z);
      p.body.visible = k < 0.985;
      if (k > 0.001 && k < 1) p.sprint(q * 13 + i); else p.sprint(0);
    });
    for (const d of this.dust) {
      const age = (d.at + q * 0.75) % 1, on = smooth(0.25, 0.9, q) * (1 - smooth(1.6, 3.6, q)), out = d.far * (0.5 + age * 1.5);
      d.mesh.position.set(Math.cos(d.a) * out, 1 + age * 3.4, Math.sin(d.a) * out);
      d.mesh.scale.setScalar(d.size * (0.6 + age));
      d.mesh.quaternion.copy(camera.quaternion);
      const m = d.mesh.geometry.attributes.mark as T.BufferAttribute;
      (m.array as Float32Array).fill(Math.sin(age * Math.PI) * 0.62 * on); m.needsUpdate = true;
    }
    for (const f of this.flecks) f.mesh.visible = false;
    const jolt = still ? 0 : Math.exp(-settle * 4) * (settle > 0 ? 0.3 : 0.05), t = run.time;
    camera.position.set(19 - q * 0.35 + jolt * Math.sin(t * 77), 4.6 + jolt * Math.sin(t * 69), 25 - q * 0.6);
    camera.lookAt(0.5, 3.8 + (1 - down) * 9, 0);
    if (this.lens !== 40) this.zoom(40);
  }

  private burst(t: number, x: number): void {
    const r = new Rng(Math.floor(t * 1000));
    for (const f of this.flecks) { f.born = t; f.at.set(x + (r.next() - 0.5) * 5, (r.next() - 0.4) * 6, -4 + r.next() * 6); f.v.set((r.next() - 0.5) * 34, r.next() * 24, (r.next() - 0.5) * 20); }
  }
  private scraps(t: number, dt: number, going: number): void {
    for (const f of this.flecks) {
      f.mesh.visible = t - f.born < 1.4;
      if (!f.mesh.visible) continue;
      f.v.y -= 30 * dt; f.at.addScaledVector(f.v, dt); f.at.z += going * 0.25 * dt;
      f.mesh.position.copy(f.at); f.mesh.rotation.set(f.v.x * (t - f.born) * 0.3, f.v.z * (t - f.born) * 0.3, 0);
    }
  }

  /** The tops of the clouds: a wide sheet with soft hills that slide by underneath. */
  private clouds(): T.Mesh {
    const g = new T.PlaneGeometry(2400, 1800, 150, 130).rotateX(-Math.PI / 2).translate(0, 0, -780), m = new T.MeshBasicNodeMaterial();
    const at = () => positionLocal.xz.add(this.slid);
    const tall = (p: T.Node<'vec2'>): Float => noise(p, 760).level(float(0)).r.mul(34).add(noise(p.add(91), 230).level(float(0)).g.mul(15)) as unknown as Float;
    m.positionNode = Fn(() => positionLocal.add(vec3(0, tall(at()).sub(26), 0)))();
    m.fragmentNode = Fn(() => {
      const p = positionWorld.xz.add(this.slid), big = noise(p, 760), mid = noise(p.add(91), 230), low = noise(p, 71), fine = noise(p.add(17), 26);
      // Each scale of puff is lit from the sun's side, and it is dark down between them.
      const lit = big.b.sub(0.5).mul(1.5).add(mid.b.sub(0.5).mul(1.4)).add(low.b.sub(0.5).mul(1.3)).add(fine.b.sub(0.5).mul(0.5)).add(0.5).clamp(0, 1);
      const deep = smoothstep(0.32, 0.66, big.r.mul(0.42).add(mid.g.mul(0.33)).add(low.r.mul(0.25)));
      const color = mix(vec3(0.13, 0.185, 0.3), vec3(0.95, 0.68, 0.46), lit.mul(0.78).add(deep.mul(0.22)).pow(1.35)).mul(deep.mul(0.5).add(0.5));
      return washed(color, this.white, 900);
    })();
    const mesh = new T.Mesh(g, m);
    mesh.position.y = SEA; mesh.frustumCulled = false;
    return mesh;
  }

  /** The landing zone: a pad somebody has bled for, and hills behind it. */
  private ground(low: T.Group): void {
    const m = new T.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => {
      const p = positionWorld.xz, r = p.length(), wide = noise(p, 160), mid = noise(p.add(31), 37), fine = noise(p, 7);
      const soil = mix(vec3(0.17, 0.115, 0.07), vec3(0.35, 0.25, 0.155), mid.r.mul(0.6).add(fine.g.mul(0.5))), turf = mix(vec3(0.06, 0.085, 0.033), vec3(0.19, 0.165, 0.075), fine.r);
      const grass = mix(soil, turf, smoothstep(0.42, 0.58, wide.r.mul(0.5).add(mid.g.mul(0.5))).mul(smoothstep(10, 19, r)));
      const slab = mix(vec3(0.17, 0.17, 0.168), vec3(0.3, 0.295, 0.28), fine.g.mul(0.5).add(mid.r.mul(0.5))), cell = p.div(3.4).fract().sub(0.5).abs(), joint = float(1).sub(smoothstep(0.482, 0.49, cell.x.max(cell.y)));
      const ring = smoothstep(0.35, 0.28, r.sub(9.6).abs()).mul(smoothstep(0.35, 0.5, fine.r.add(0.2))), pad = smoothstep(11.6, 11.2, r.add(mid.g.sub(0.5).mul(1.1)));
      const color = mix(grass, mix(slab.mul(joint.mul(0.3).add(0.7)), vec3(0.62, 0.4, 0.05), ring), pad);
      return washed(color.mul(light(float(1).sub(smoothstep(9, 3, r).mul(0.55)))), this.white, 420);
    })();
    const plane = new T.PlaneGeometry(900, 900, 90, 90).rotateX(-Math.PI / 2), p = plane.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); p.setY(i, smooth(26, 170, r) * (7 * Math.sin(x * 0.031 + 1) * Math.cos(z * 0.027) + 9 * Math.sin(z * 0.013 + x * 0.008) + 6)); }
    plane.computeVertexNormals();
    low.add(new T.Mesh(plane, m));
    const stone = new T.MeshBasicNodeMaterial();
    stone.fragmentNode = Fn(() => { const n = noise(positionLocal.xz.add(positionLocal.y), 1.6); return washed(mix(vec3(0.11, 0.1, 0.09), vec3(0.32, 0.28, 0.235), n.r).mul(light(1, 0.1)), this.white, 420); })();
    const r = new Rng(9), shape = [3, 5, 8].map((s) => { const g = new T.IcosahedronGeometry(1, 5), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), k = 0.82 + 0.16 * Math.sin(x * 4 + s) * Math.sin(y * 5 + s * 2) + 0.1 * Math.sin(z * 9 + x * 7 + s); q.setXYZ(i, x * k, y * k * 0.7, z * k); } return toCreasedNormals(g, 0.6); });
    for (let i = 0; i < 42; i++) { const a = r.next() * 6.283, far = 13.5 + r.next() ** 1.6 * 80, s = 0.4 + r.next() ** 3 * (Math.sin(a) > -0.2 ? 1.1 : 4), q = new T.Mesh(shape[i % 3], stone); q.position.set(Math.cos(a) * far, 0.1, Math.sin(a) * far); if (q.position.x > 2 && q.position.x < 24 && q.position.z > 4) continue; q.scale.setScalar(s); q.rotation.y = r.next() * 6; low.add(q); }
    const range = new T.MeshBasicNodeMaterial();
    range.fragmentNode = Fn(() => { const q = positionLocal, n = noise(vec2(q.x.add(q.z), q.y), 0.9), snow = smoothstep(0.5, 0.75, q.y.add(n.g.mul(0.3))); return washed(mix(mix(vec3(0.12, 0.12, 0.11), vec3(0.28, 0.24, 0.2), n.r), vec3(0.6, 0.64, 0.7), snow).mul(light(1, 0.1)), this.white, 520); })();
    for (let i = 0; i < 11; i++) { const q = new T.Mesh(peak(60 + i), range), a = Math.PI * (1.02 + (i / 10) * 0.86), s = 90 + r.next() * 70; q.position.set(Math.cos(a) * 340, -14, Math.sin(a) * 340); q.scale.set(s * 1.3, s, s * 1.3); low.add(q); }
  }

  /** The blue light a squad sends up when it has had enough. */
  private beacon(): T.Mesh {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    m.colorNode = Fn(() => { const off = uv().x.sub(0.5).abs().mul(2); return vec3(0.25, 0.75, 2).mul(float(1).sub(off).pow(2.4).add(smoothstep(0.16, 0, off).mul(1.3))).mul(uv().y.oneMinus().mul(0.7).add(0.3)).mul(this.beamPower); })();
    const b = new T.Mesh(new T.PlaneGeometry(2.2, 150).translate(0, 75, 0), m);
    b.position.set(-4, 0, -2); b.rotation.y = 0.65; b.renderOrder = 8;
    return b;
  }
}

const GEAR = { plate: new T.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.5, metalness: 0.35 }), cloth: new T.MeshStandardMaterial({ color: 0x24262a, roughness: 0.9 }), gold: new T.MeshStandardMaterial({ color: 0xd9a514, roughness: 0.5 }), visor: new T.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.12, metalness: 0.6 }) };
/** A Helldiver: the crew's build in black armor, with a helmet and a cape in their own color. */
export function soldier(color: number): Person {
  const p = new Person();
  p.body.traverse((o) => { if (!(o instanceof T.Mesh)) return; const c = (o.material as T.MeshStandardMaterial).color.getHex(); o.material = c === 0x8b887c ? GEAR.cloth : c === 0xc99a1d ? GEAR.gold : c === 0x8d9294 ? GEAR.gold : GEAR.plate; });
  for (const o of [...p.head.children]) o.removeFromParent();
  const cape = new T.MeshStandardMaterial({ color, roughness: 0.85, side: T.DoubleSide });
  const put = (to: T.Object3D, m: T.Material, ...g: T.BufferGeometry[]) => { const q = new T.Mesh(mergeGeometries(g.map((x) => { const f = x.index ? x.toNonIndexed() : x; f.deleteAttribute('uv'); return f; }))!, m); q.castShadow = true; to.add(q); return q; };
  const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => new T.SphereGeometry(r, 20, 14).scale(sx, sy, sz).translate(x, y, z), slab = (w: number, h: number, d: number, x: number, y: number, z: number) => new T.BoxGeometry(w, h, d).translate(x, y, z);
  put(p.head, GEAR.plate, ball(0.135, 0, 0.11, 0, 0.95, 1.1, 1.08), slab(0.2, 0.07, 0.1, 0, 0.0, -0.08), slab(0.03, 0.1, 0.12, -0.13, 0.09, 0), slab(0.03, 0.1, 0.12, 0.13, 0.09, 0));
  put(p.head, GEAR.visor, ball(0.112, 0, 0.115, -0.045, 0.98, 0.62, 1));
  put(p.head, GEAR.gold, slab(0.03, 0.012, 0.24, 0, 0.262, 0), slab(0.012, 0.05, 0.02, -0.07, 0.03, -0.135), slab(0.012, 0.05, 0.02, 0.07, 0.03, -0.135));
  const chest = p.head.parent!;
  put(chest, GEAR.plate, slab(0.36, 0.26, 0.1, 0, 0.31, -0.14), slab(0.3, 0.12, 0.09, 0, 0.12, -0.13), ball(0.1, -0.25, 0.43, 0, 1.1, 0.8, 1.2), ball(0.1, 0.25, 0.43, 0, 1.1, 0.8, 1.2));
  put(chest, GEAR.gold, slab(0.04, 0.2, 0.012, -0.1, 0.32, -0.194), slab(0.04, 0.2, 0.012, 0.1, 0.32, -0.194), slab(0.09, 0.02, 0.17, -0.27, 0.52, 0), slab(0.09, 0.02, 0.17, 0.27, 0.52, 0));
  const cloth = new T.PlaneGeometry(0.5, 1.02, 8, 10).translate(0, -0.51, 0), v = cloth.attributes.position;
  for (let i = 0; i < v.count; i++) { const y = -v.getY(i), x = v.getX(i); v.setXYZ(i, x * (0.8 + y * 0.42), -y, 0.035 * Math.sin(x * 24) * y + 0.2 * y * y); }
  cloth.computeVertexNormals();
  const c = put(chest, cape, cloth);
  c.position.set(0, 0.47, 0.16);
  return p;
}
export { SKY_LANE };
