import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraViewMatrix, float, mix, normalView, positionViewDirection, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Rng } from '../game/rng';
import { sunward } from './bots3d';
import { billow, glare, mottle, smokeLight } from './daylight';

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
      const state = attribute<'vec4'>('state', 'vec4'), heat = state.x, seed = state.z, dusty = state.w, at = uv().sub(0.5).mul(2), d = at.length();
      const from = vec2(seed.mul(7.31), seed.mul(3.77)), roll = vec2(0, heat.mul(0.05)); // it keeps turning over as it cools
      const lump = texture(billow, uv().mul(0.62).add(from).add(roll)), crumb = texture(billow, uv().mul(1.75).sub(from.yx).sub(roll)), wisp = texture(mottle, uv().mul(0.5).add(from)).r.sub(0.5);
      const out = lump.b.mul(0.68).add(crumb.b.mul(0.32)), loose = dusty.mul(0.75); // how far this spot stands out, and how much more dust is a veil than a body
      const edge = d.mul(1.2).sub(0.06).sub(lump.a.mul(0.6).add(out.mul(0.4)).sub(0.5).mul(1.15)).sub(wisp.mul(0.9)), body = smoothstep(float(0.68).add(loose.mul(0.16)), float(0.46).sub(loose.mul(0.45)), edge).mul(smoothstep(1, 0.8, d));
      // Lit as a ball with balls on it: by the sun, by the sky, and by its own fire from underneath.
      const face = vec3(at.mul(0.95), float(1).sub(d.mul(d)).max(0).sqrt().mul(0.9).add(0.25)).add(vec3(lump.rg.sub(0.5).mul(3.4).add(crumb.rg.sub(0.5).mul(2.2)), 0)).normalize();
      const sun = face.dot(cameraViewMatrix.mul(vec4(sunward, 0)).xyz).mul(0.8).add(0.2).clamp(0, 1), deep = smoothstep(0.2, 0.66, lump.b.mul(0.8).add(crumb.b.mul(0.2)));
      const spot = positionWorld.sub(cameraPosition).div(PULL).add(cameraPosition), to = glare.at.sub(spot), away = to.length(), warm = face.dot(cameraViewMatrix.mul(vec4(to.div(away.max(1)), 0)).xyz).mul(0.5).add(0.55).max(0);
      const lit = vec3(1.7, 0.66, 0.14).mul(glare.power.mul(0.2).div(away.mul(away).mul(0.0009).add(1))).mul(warm);
      const up = face.dot(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz), sky = up.mul(0.5).add(0.72).max(0.22); // the top of each ball sees the sky, and its belly sees the smoke under it
      const soot = mix(vec3(0.052, 0.043, 0.038), vec3(0.34, 0.26, 0.185), dusty.mul(dusty.mul(0.4).add(0.6))), open = smoothstep(-48, 38, spot.sub(glare.at).dot(sunward)).mul(0.8).add(0.2), smoke = soot.mul(smokeLight(sun.mul(sun).mul(open).mul(2.1)).mul(deep.mul(0.85).add(0.15)).mul(sky).add(lit));
      // Fire: it cools from the outside, so soot crusts over the balls while the cracks between them still glow. Color by temperature.
      const h = heat.add(float(0.62).sub(out).mul(heat.oneMinus().clamp(0.5, 1)).mul(1.35)).sub(d.mul(0.16)).add(wisp.mul(0.5)), burning = smoothstep(0.14, 0.4, h);
      const flame = mix(mix(vec3(0.32, 0.018, 0.002), vec3(1.9, 0.36, 0.022), smoothstep(0.26, 0.52, h)), mix(vec3(2.7, 0.92, 0.085), vec3(4.6, 3.1, 1.3), smoothstep(0.95, 1.5, h)), smoothstep(0.5, 0.95, h)).mul(deep.mul(0.62).add(0.42)).mul(face.z.mul(0.35).add(0.7));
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
      // No line around it: it is thickest a little way in from the edge, and torn.
      const edge = float(1).sub(normalView.dot(positionViewDirection).abs()), low = float(1).sub(uv().y.sub(0.5).mul(2).clamp(0, 1));
      const torn = texture(mottle, vec2(uv().x.mul(5), uv().y.mul(2.2))).r.mul(0.6).add(texture(mottle, vec2(uv().x.mul(14), uv().y.mul(7))).g.mul(0.4)), veil = smoothstep(0.45, 0.86, edge).mul(smoothstep(1, 0.88, edge));
      return vec4(vec3(1.3, 1.2, 1.08), veil.mul(smoothstep(0.3, 0.72, torn)).mul(0.42).add(low.pow(10).mul(0.2).mul(torn)).mul(this.power).min(0.7));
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
      q.w = (14 + 13 * ease(s, 2.4)) * p.wide; q.h = q.w * (1.25 + 0.8 * Math.exp(-s * 1.5));
      q.heat = 1.45 * Math.exp(-s * (0.4 + 0.34 * p.late + 0.16 * p.top)) - 0.07 * s;
      q.solid = ramp(0, 0.05, s) * (1 - ramp(4 + p.late, 7.4 + p.late, s));
    } else if (p.kind === 'plume') { // smoke around and above it, rolling outward as it climbs
      const high = 22 + 108 * p.top ** 0.8, y = high * ease(s, 1.5 * p.pace) + s * 7, curl = ramp(0.55, 1, p.top);
      const out = (10 + 17 * p.out + curl * (4 + 15 * p.seed)) * ease(s, 2.2), blown = (y / 100) ** 2 * s * 1.1; // the wind takes the top
      q.p.set(c * out + blown, y - curl * 26 * p.seed * p.late, z * out - blown * 0.5);
      q.w = q.h = (11 + (20 + curl * 11) * ease(s, 1.3)) * p.wide * (0.7 + 0.6 * p.late);
      q.roll = (p.seed - 0.5) * s * 0.9;
      q.heat = 1.2 * Math.exp(-s * (0.36 + 1.05 * p.late)) - 0.05; // some of it burns on its way up
      const sunny = (c * sunward.value.x + z * sunward.value.z) / Math.hypot(sunward.value.x, sunward.value.z);
      q.dust = 0.04 + 0.22 * p.seed + 0.34 * ramp(-0.5, 0.9, sunny) * (0.5 + 0.5 * p.top); // pale where the sun gets at it, sooty on the other side
      q.solid = 0.94 * ramp(0.02, 0.22, s) * (1 - ramp(4.6 + p.late, 7.8 + p.late, s));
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
