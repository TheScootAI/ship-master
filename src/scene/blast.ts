import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraViewMatrix, float, mix, normalView, positionViewDirection, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Rng } from '../game/rng';
import { sunward } from './bots3d';
import { glare, mottle, smokeLight } from './daylight';

/**
 * The 500kg going off, seen from a jet that is leaving: a curtain of yellow
 * fire as wide as it is hot, straight up, that burns out into brown smoke,
 * with dust racing out along the ground under the shock wave. All of it is
 * worked out from the seconds since the bang, so every frame can be repeated.
 */

type Kind = 'fire' | 'plume' | 'skirt' | 'front';
interface Puff { kind: Kind; turn: number; out: number; top: number; wide: number; late: number; pace: number; seed: number }
type Place = (dx: number, dz: number) => number; // height of the ground this far from the bomb

const COUNT: Record<Kind, number> = { fire: 54, plume: 92, skirt: 52, front: 60 };
const TOTAL = Object.values(COUNT).reduce((a, b) => a + b, 0);
export const BURNS = 9; // seconds until there is nothing left to draw
const SIZE = 1.35; // of everything but the wave
const PULL = 0.4; // all of it is drawn this much of the way out and that much smaller: it looks the same, and no hill or tree cuts a line through the fire
const ease = (s: number, k: number) => 1 - Math.exp(-Math.max(0, s) * k);
const ramp = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Blast {
  readonly group = new T.Group();
  private puffs: Puff[] = [];
  private mesh: T.InstancedMesh;
  private state: T.InstancedBufferAttribute; // heat, how solid, seed, how dusty
  private dome: T.Mesh;
  private power = uniform(0);
  private at = new T.Vector3();
  private order: { i: number; far: number }[] = [];
  private spots = Array.from({ length: TOTAL }, () => ({ p: new T.Vector3(), w: 0, h: 0, roll: 0, heat: 0, solid: 0, dust: 0 }));
  private o = new T.Object3D();

  constructor() {
    const r = new Rng(500);
    for (const kind of Object.keys(COUNT) as Kind[]) for (let i = 0; i < COUNT[kind]; i++) {
      const n = COUNT[kind];
      this.puffs.push({ kind, turn: ((i + r.next() * 0.8) / n) * 6.283 * (kind === 'fire' || kind === 'plume' ? 7.4 : 1), out: Math.sqrt(r.next()), top: (i + r.next()) / n, wide: 0.75 + r.next() * 0.55, late: r.next(), pace: 0.8 + r.next() * 0.45, seed: r.next() });
    }
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    m.fragmentNode = Fn(() => {
      const state = attribute<'vec4'>('state', 'vec4'), heat = state.x, seed = state.z, at = uv().sub(0.5).mul(2), d = at.length();
      const from = vec2(seed.mul(7.31), seed.mul(3.77)), tall = mix(vec2(1, 1), vec2(1.5, 0.55), heat.clamp(0, 1)); // flames are drawn out upward
      const big = texture(mottle, uv().mul(tall).mul(0.2).add(from)), small = texture(mottle, uv().mul(tall).mul(0.47).add(from.yx)), fine = texture(mottle, uv().mul(tall).mul(1.15).sub(from));
      const lump = big.r.mul(0.5).add(small.g.mul(0.32)).add(fine.r.mul(0.18)).sub(0.5).mul(2.3); // about -1 to 1
      const body = smoothstep(0.96, 0.4, d.sub(lump.mul(0.75)).add(0.08)).mul(smoothstep(1, 0.7, d));
      // Lit like a ball with lumps on it, by the sun and by the fire.
      const face = vec3(at.mul(0.8), float(1).sub(d.mul(d)).max(0).sqrt().add(0.3)).normalize();
      const sun = face.dot(cameraViewMatrix.mul(vec4(sunward, 0)).xyz).mul(0.36).add(0.4).add(big.b.sub(0.5).mul(0.85)).add(small.b.sub(0.5).mul(0.5)).add(fine.b.sub(0.5).mul(0.16)).clamp(0, 1);
      const away = positionWorld.sub(cameraPosition).div(PULL).add(cameraPosition).sub(glare.at).length(), lit = vec3(1.5, 0.72, 0.18).mul(glare.power.mul(0.13).div(away.mul(away).mul(0.0009).add(1)));
      const soot = mix(vec3(0.1, 0.078, 0.062), vec3(0.4, 0.29, 0.19), state.w).mul(lump.mul(0.35).add(0.8));
      const smoke = soot.mul(smokeLight(sun.mul(1.1).sub(0.12).max(0)).add(lit));
      // Fire: the thick parts stay hot longest, and what cools first turns to smoke.
      const h = heat.add(lump.mul(0.42)).add(float(1).sub(d).mul(0.1)), burning = smoothstep(0.14, 0.42, h);
      const flame = mix(mix(vec3(0.6, 0.06, 0.008), vec3(2.2, 0.62, 0.045), smoothstep(0.22, 0.55, h)), mix(vec3(3.2, 1.65, 0.24), vec3(5, 4.1, 2.3), smoothstep(1, 1.4, h)), smoothstep(0.55, 1, h));
      return vec4(mix(smoke, flame, burning), body.mul(state.y).min(1));
    })();
    const g = new T.PlaneGeometry(1, 1);
    this.state = new T.InstancedBufferAttribute(new Float32Array(TOTAL * 4), 4);
    g.setAttribute('state', this.state);
    this.mesh = new T.InstancedMesh(g, m, TOTAL);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    // The front of the shock wave: a skin of white vapor, thick only where you look along it.
    const skin = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.FrontSide, fog: false });
    skin.fragmentNode = Fn(() => {
      const edge = float(1).sub(normalView.dot(positionViewDirection).abs()), low = float(1).sub(uv().y.sub(0.5).mul(2).clamp(0, 1));
      const torn = texture(mottle, vec2(uv().x.mul(3), uv().y.mul(1.6))).r.mul(0.7).add(0.62);
      return vec4(vec3(1.5, 1.32, 1.1), edge.pow(6).add(edge.pow(2).mul(0.045)).add(low.pow(14).mul(0.12)).mul(torn).mul(this.power).min(0.9));
    })();
    this.dome = new T.Mesh(new T.SphereGeometry(1, 56, 28, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 2.5;
    const inside = skin.clone();
    inside.side = T.BackSide;
    const far = new T.Mesh(this.dome.geometry, inside); // the far half goes behind the fire, or the place where it meets the ground is a line across it
    far.frustumCulled = false;
    far.renderOrder = 1.9;
    this.dome.add(far);
    this.group.add(this.mesh, this.dome);
    this.group.visible = false;
  }

  /** `since` is seconds from the bang, `wave` how far out the shock wave is, `reach` how far it will get. */
  update(at: T.Vector3, since: number, wave: number, reach: number, ground: Place, camera: T.Camera): void {
    this.group.visible = since >= 0 && since < BURNS;
    glare.power.value = since < 0 ? 0 : ramp(0, 0.09, since) * (30 * Math.exp(-since * 1.5) * (1 + 0.12 * Math.sin(since * 41) * Math.sin(since * 23)) + 26 * Math.exp(-since * 7));
    if (!this.group.visible) return;
    this.at.copy(at);
    glare.at.value.copy(at).y += 26;
    const spent = wave / reach;
    this.dome.position.copy(at).y -= 6;
    this.dome.scale.setScalar(Math.max(0.1, wave));
    this.power.value = (1 - spent) ** 0.8 * ramp(0, 0.06, since);
    this.dome.visible = this.power.value > 0.01;
    this.puffs.forEach((p, i) => this.pose(p, i, since, wave, spent, ground));
    this.order = this.spots.map((s, i) => ({ i, far: s.p.distanceToSquared(camera.position) })).sort((a, b) => b.far - a.far);
    const { o, mesh, state } = this;
    this.order.forEach(({ i }, n) => { // far ones first, or near smoke would be drawn behind
      const s = this.spots[i];
      o.position.lerpVectors(camera.position, s.p, PULL);
      o.quaternion.copy(camera.quaternion);
      o.rotateZ(s.roll);
      o.scale.set(s.solid > 0.004 ? s.w * PULL : 0, s.h * PULL, 1);
      o.updateMatrix();
      mesh.setMatrixAt(n, o.matrix);
      state.setXYZW(n, s.heat, s.solid, this.puffs[i].seed, s.dust);
    });
    mesh.instanceMatrix.needsUpdate = state.needsUpdate = true;
  }

  private pose(p: Puff, i: number, s: number, wave: number, spent: number, ground: Place): void {
    const q = this.spots[i], c = Math.cos(p.turn), z = Math.sin(p.turn);
    q.roll = 0; q.heat = 0; q.dust = 0;
    if (p.kind === 'fire') { // the curtain
      const high = 5 + 98 * p.top, y = high * ease(s, 5.2 * p.pace) + s * 5 * p.top, out = (5 + 15 * p.out) * ease(s, 9) * (1 + 0.25 * p.top);
      q.p.set(c * out, y, z * out);
      q.w = (12 + 11 * ease(s, 2.4)) * p.wide; q.h = q.w * (1.25 + 0.8 * Math.exp(-s * 1.5));
      q.heat = 1.32 * Math.exp(-s * (0.62 + 0.42 * p.late + 0.3 * p.top)) - 0.1 * s;
      q.solid = ramp(0, 0.05, s) * (1 - ramp(3.4 + 2.4 * p.late, 6.2 + 2.6 * p.late, s));
    } else if (p.kind === 'plume') { // smoke around and above it, rolling outward as it climbs
      const high = 22 + 108 * p.top ** 0.8, y = high * ease(s, 1.5 * p.pace) + s * 7, curl = ramp(0.55, 1, p.top);
      const out = (10 + 17 * p.out + curl * (4 + 15 * p.seed)) * ease(s, 2.2), blown = (y / 100) ** 2 * s * 2.6; // the wind takes the top
      q.p.set(c * out + blown, y - curl * 26 * p.seed * p.late, z * out - blown * 0.5);
      q.w = q.h = (9 + (17 + curl * 10) * ease(s, 1.3)) * p.wide * (0.7 + 0.6 * p.late);
      q.roll = (p.seed - 0.5) * s * 0.9;
      q.heat = 1.05 * Math.exp(-s * (1.7 + p.late)) - 0.05;
      const sunny = (c * sunward.value.x + z * sunward.value.z) / Math.hypot(sunward.value.x, sunward.value.z);
      q.dust = 0.04 + 0.22 * p.seed + 0.34 * ramp(-0.5, 0.9, sunny) * (0.5 + 0.5 * p.top); // pale where the sun gets at it, sooty on the other side
      q.solid = 0.94 * ramp(0.02, 0.22, s) * (1 - ramp(4 + 3 * p.late, 7 + 2 * p.late, s));
    } else if (p.kind === 'skirt') { // the thick dust at the foot
      const out = (6 + 48 * p.out) * ease(s, 2.6 * p.pace);
      q.w = (11 + 17 * ease(s, 1.4)) * p.wide; q.h = q.w * 0.72;
      q.p.set(c * out, ground(c * out * SIZE, z * out * SIZE) / SIZE + q.h * 0.26 + s * 0.8, z * out);
      q.heat = 0.9 * Math.exp(-s * 4) - 0.05;
      q.dust = 1;
      q.solid = 0.9 * ramp(0, 0.12, s) * (1 - ramp(2.8 + 3 * p.late, 6.4 + 2.4 * p.late, s));
    } else { // and what the wave kicks up as it passes
      const out = wave * (0.955 - 0.05 * p.out);
      q.w = (12 + 34 * spent) * p.wide; q.h = q.w * (0.4 + 0.2 * p.late);
      q.p.set(c * out, ground(c * out, z * out) + q.h * 0.2, z * out);
      q.dust = 1;
      q.solid = 0.8 * ramp(0.05, 0.2, s) * (1 - ramp(0.5, 0.98, spent)) * (0.6 + 0.4 * p.seed);
    }
    if (p.kind !== 'front') { q.p.multiplyScalar(SIZE); q.w *= SIZE; q.h *= SIZE; }
    q.p.add(this.at);
  }
}
