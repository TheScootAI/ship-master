import * as T from 'three/webgpu';
import { Fn, attribute, float, mix, normalLocal, positionLocal, positionWorld, smoothstep, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TANKS, type OilRun } from '../game/oil';
import { Rng } from '../game/rng';
import { enamel, light, noise } from './daylight';
import type { Pelican } from './pelican';
import { AMBER, DARK, PALE, RED, RUST, STEEL, TIRE, WARN, bar, block, flat, tube, type P3, type Skin } from './pelican';
import { smooth } from './planet';

/** What it shares with the place where the squad is picked up: the ground, the mountains, stones and dust, all with their shaders. */
export interface Land { ground: T.Material; ridge: T.BufferGeometry; range: T.Material; stones: T.BufferGeometry[]; stone: T.Material; dust: T.Material; washed: (c: T.Node<'vec3'>) => T.Node<'vec4'> }

/** Far enough from the landing zone that nobody sees one from the other, and turned so that the sun comes over your left shoulder. */
const SITE = new T.Vector3(0, 0, 1500), TURN = -1.02;
const RADIUS = 2.15, TOWER: P3 = [3.3, 0, -3.4], RISE = 3.55, LOWEST = 3.1;
const HOVER = 13.6, NOSE = 1.3; // how high the Pelican hangs, and how far it is turned: nearly from the side, like in the picture Scott sent
const PLUG = 1.25; // the top of the pipe in the ground
const AFT = 1.7; // the hose goes on behind the engines, where you can see it
const DROPS = 420, DUST = 18;
const TANK: Skin = [0.19, 0.2, 0.2, 0.4], CONCRETE: Skin = [0.27, 0.255, 0.23, 0.05], BLUEISH: Skin = [0.1, 0.17, 0.27, 0.4];

/** One tower of round tanks in its cage. */
function tower([x, , z]: P3, sides: number): T.BufferGeometry[] {
  const out: T.BufferGeometry[] = [];
  for (let i = 0; i < TANKS; i++) {
    const y = LOWEST + (TANKS - 1 - i) * RISE, ball = flat(new T.SphereGeometry(RADIUS, sides, Math.round(sides * 0.7)).translate(x, y, z), TANK);
    // Round, and not cut like plate.
    const p = ball.attributes.position, n = ball.attributes.normal, v = new T.Vector3();
    for (let k = 0; k < p.count; k++) { v.set(p.getX(k) - x, p.getY(k) - y, p.getZ(k) - z).normalize(); n.setXYZ(k, v.x, v.y, v.z); }
    out.push(ball);
    for (const [dy, r] of [[0, RADIUS + 0.05], [-1.2, 1.86], [1.2, 1.86]]) out.push(flat(new T.TorusGeometry(r, dy ? 0.05 : 0.1, 5, sides).rotateX(Math.PI / 2).translate(x, y + dy, z), dy ? STEEL : BLUEISH));
    out.push(tube(DARK, 0.7, 0.5, [x, y + RADIUS + 0.05, z], 'y', 0.62, 14));
  }
  const top = LOWEST + (TANKS - 1) * RISE + 1.5;
  for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283 + 0.35, c = Math.cos(a) * (RADIUS + 0.22), s = Math.sin(a) * (RADIUS + 0.22); out.push(tube(k % 2 ? BLUEISH : STEEL, 0.12, top, [x + c, top / 2, z + s], 'y', 0.12, 8), block(CONCRETE, [0.8, 0.5, 0.8], [x + c, 0.25, z + s])); }
  for (let i = 0; i <= TANKS; i++) out.push(flat(new T.TorusGeometry(RADIUS + 0.22, 0.07, 5, 24).rotateX(Math.PI / 2).translate(x, Math.min(top, LOWEST - RISE / 2 + i * RISE), z), STEEL));
  return out;
}

/** Where Frank really is: a tower of E-710 with his Pelican over it, and the hose between them. After the oil mission in the real game. */
export class OilField {
  readonly group = new T.Group();
  private top = uniform(new T.Vector3(0, HOVER, 0));
  private foot = uniform(new T.Vector3(0, PLUG, 0));
  private bend = uniform(0);
  private flow = uniform(0);
  private strain = uniform(0);
  private clock = uniform(0);
  private full = uniform(new T.Vector3(1, 1, 1));
  private wind = uniform(0);
  private puddle: T.Mesh;
  private wet = uniform(0);
  private gush = uniform(0);
  private collar = new T.Group();
  private drops: T.InstancedMesh;
  private flights: { v: T.Vector3; size: number; late: number }[] = [];
  private dust: { mesh: T.Mesh; a: number; far: number; size: number; at: number }[] = [];
  private blown = 0;

  constructor(land: Land) {
    const { group } = this, add = (g: T.BufferGeometry, m: T.Material, order = 0) => { const q = new T.Mesh(g, m); q.renderOrder = order; group.add(q); return q; };
    group.position.copy(SITE); group.rotation.y = TURN;
    add(new T.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), land.ground);
    const hills = add(land.ridge, land.range); hills.rotation.y = -0.25 - TURN;

    const r = new Rng(710), parts: T.BufferGeometry[] = [...tower(TOWER, 40), ...tower([-13.5, 0, -17], 22), ...tower([14.5, 0, -24], 22)];
    // The yard it stands in, and the plug the hose goes on.
    parts.push(block(CONCRETE, [19, 0.16, 13], [1.5, 0.02, -2.2], { cut: 0.03 }), tube(DARK, 1.05, 0.4, [0, 0.28, 0], 'y', 0.95, 18), tube(STEEL, 0.62, 0.75, [0, 0.8, 0], 'y', 0.52, 18), flat(new T.TorusGeometry(0.62, 0.09, 6, 20).rotateX(Math.PI / 2).translate(0, PLUG - 0.12, 0), WARN));
    for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; parts.push(tube(AMBER, 0.07, 0.22, [Math.cos(a) * 0.82, 0.55, Math.sin(a) * 0.82], 'y', 0.07, 6)); }
    // Pipes from the tower to the plug, with a wheel on them.
    parts.push(tube(RUST, 0.22, 3.4, [1.9, 0.5, -0.6], 'x', 0.22, 10), tube(RUST, 0.22, 2.9, [3.4, 0.5, -1.9], 'z', 0.22, 10), tube(STEEL, 0.32, 0.3, [1.7, 0.5, -0.6], 'x', 0.32, 12), tube(STEEL, 0.06, 0.8, [1.7, 0.95, -0.6], 'y', 0.06, 6), flat(new T.TorusGeometry(0.4, 0.06, 6, 18).rotateX(Math.PI / 2 - 0.3).translate(1.7, 1.35, -0.6), RED));
    for (const [y, w] of [[0.35, 0.22], [0.75, 0.16]] as const) parts.push(tube(RUST, w, 34, [-1, y, -10.5 - y], 'x', w, 8));
    // A fence with a gap in it, a lamp, crates and barrels.
    for (let i = 0; i < 13; i++) { const x = -15 + i * 2.6; if (i === 6) continue; parts.push(tube(STEEL, 0.06, 2.3, [x, 1.15, -8.6], 'y', 0.06, 6)); if (i !== 5 && i < 12) for (const y of [0.35, 1.2, 2.1]) parts.push(bar(STEEL, [x, y, -8.6], [x + 2.6, y - (i === 7 ? 0.35 : 0), -8.6], 0.05)); }
    parts.push(tube(DARK, 0.09, 6, [-6.3, 3, -5.2], 'y', 0.07, 8), block(DARK, [1, 0.5, 0.35], [-6.3, 6, -5], { turn: [0.4, 0, 0] }), block(WARN, [0.8, 0.32, 0.05], [-6.3, 5.93, -4.8], { turn: [0.4, 0, 0] }));
    for (const [x, z, h, t] of [[-5.4, -3.3, 1.1, 0.2], [-6.9, -3, 0.8, -0.3], [-5.5, -3.2, 0.7, 0.5]] as const) parts.push(block(t === 0.5 ? AMBER : PALE, [1.5, h, 1.1], [x, h / 2 + (t === 0.5 ? 1.1 : 0.08), z], { turn: [0, t, 0], cut: 0.06 }));
    for (const [x, z] of [[7.6, 0.2], [8.35, -0.5], [7.5, -1], [-3.4, -4.6]] as const) parts.push(tube(x < 0 ? RED : BLUEISH, 0.36, 1.05, [x, 0.6, z], 'y', 0.36, 14), flat(new T.TorusGeometry(0.37, 0.035, 5, 14).rotateX(Math.PI / 2).translate(x, 0.75, z), STEEL));
    for (let i = 0; i < 4; i++) parts.push(tube(TIRE, 0.5, 0.3, [6.2 + (i % 2) * 0.1, 0.24 + i * 0.3, 1.6], 'y', 0.5, 14));
    parts.push(tube(STEEL, 0.07, 15, [-8.6, 4.6, -7.4], 'y', 0.07, 7).translate(0, 2.9, 0));
    add(mergeGeometries(parts)!, enamel(1));
    for (let i = 0; i < 26; i++) { const a = r.next() * 6.283, far = 13 + r.next() ** 1.5 * 60, q = add(land.stones[i % land.stones.length], land.stone); q.position.set(Math.cos(a) * far, 0.05, Math.sin(a) * far - 6); if (q.position.z > 6) { q.removeFromParent(); continue; } q.scale.setScalar(0.35 + r.next() ** 3 * 2.6); q.rotation.y = r.next() * 6; }

    // How much is left, behind a strip of glass on every tank.
    const glass = new T.MeshBasicNodeMaterial(), mark = attribute<'float'>('mark', 'float');
    glass.fragmentNode = Fn(() => {
      const q = uv(), left = this.full.x.mul(float(1).sub(mark.abs().min(1))).add(this.full.y.mul(float(1).sub(mark.sub(1).abs().min(1)))).add(this.full.z.mul(float(1).sub(mark.sub(2).abs().min(1))));
      const wave = q.x.mul(9).add(this.clock.mul(5)).sin().mul(0.012), line = q.y.sub(left.mul(0.94).add(0.03)).sub(wave), under = smoothstep(0.012, -0.012, line).mul(smoothstep(0, 0.004, left)), froth = smoothstep(0.045, 0, line.abs()).mul(smoothstep(0, 0.02, left));
      const oil = mix(vec3(0.16, 0.045, 0.004), vec3(0.95, 0.38, 0.03), q.y.div(left.max(0.05)).clamp(0, 1).pow(3)).add(vec3(0.5, 0.32, 0.14).mul(smoothstep(0.1, 0, q.x.sub(0.2).abs()))), dark = mix(vec3(0.42, 0.5, 0.52), vec3(0.62, 0.7, 0.7), q.x).add(vec3(0.5).mul(smoothstep(0.1, 0, q.x.sub(0.2).abs())));
      const tick = smoothstep(0.42, 0.46, q.y.mul(8).fract().sub(0.5).abs()).mul(smoothstep(0.7, 0.72, q.x)), rim = smoothstep(0.44, 0.47, q.x.sub(0.5).abs()).max(smoothstep(0.475, 0.485, q.y.sub(0.5).abs()));
      return vec4(mix(mix(dark, oil, under).add(vec3(1.7, 1, 0.3).mul(froth)).mul(tick.mul(0.75).oneMinus()), vec3(0.03, 0.032, 0.035), rim), 1);
    })();
    const face = Math.atan2(28 - TOWER[2], TOWER[0] - 1.6) - 0.2, strips = Array.from({ length: TANKS }, (_, i) => {
      const wide = 0.5, g = new T.SphereGeometry(RADIUS + 0.06, 6, 24, face - wide / 2, wide, 0.62, Math.PI - 1.24); g.scale(1, 1, 1).translate(TOWER[0], LOWEST + (TANKS - 1 - i) * RISE, TOWER[2]);
      g.setAttribute('mark', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(i), 1)); return g;
    });
    add(mergeGeometries(strips)!, glass);

    // The hose. It hangs from the ship to the plug, bulges with what goes up it, shakes when there is too much on it, and whips about when it is off.
    const hose = new T.MeshBasicNodeMaterial(), k = positionLocal.y;
    const middle = (at: T.Node<'float'>) => {
      const p = mix(this.foot, this.top, at), arc = at.mul(Math.PI).sin(), shake = at.mul(17).add(this.clock.mul(61)).sin().mul(arc).mul(this.strain).mul(0.13);
      return p.add(vec3(this.bend.mul(arc).mul(-0.24).add(shake), arc.mul(this.bend.abs()).mul(-0.12), arc.mul(this.bend.abs()).mul(0.2)));
    };
    const lump = k.mul(10).sub(this.clock.mul(7.5)).sin().max(0).pow(3).mul(this.flow.min(1.2)), wide = lump.mul(this.strain.mul(0.75).add(0.34)).add(1).add(this.strain.mul(0.1));
    hose.positionNode = Fn(() => middle(k).add(vec3(positionLocal.x.mul(wide), 0, positionLocal.z.mul(wide))))();
    hose.fragmentNode = Fn(() => {
      const q = uv(), ring = smoothstep(0.36, 0.42, q.y.mul(13).fract().sub(0.5).abs()), rib = q.y.mul(150).sin().mul(0.2).add(0.8), worn = noise(vec2(q.x.mul(3), q.y.mul(14)), 2.6).r;
      const coat = mix(vec3(0.1, 0.105, 0.11).mul(rib), mix(vec3(0.34, 0.34, 0.33), vec3(0.6, 0.37, 0.04), smoothstep(0.5, 0.6, q.y.mul(6.5).fract())), ring).mul(worn.mul(0.6).add(0.65));
      return vec4(coat.mul(light(1, 0.35, vec3(normalLocal.x, 0.15, normalLocal.z).normalize())).add(vec3(0.5, 0.2, 0.02).mul(lump).mul(0.6)).add(vec3(1.9, 0.13, 0.03).mul(this.strain).mul(lump.mul(0.95).add(0.09))), 1);
    })();
    add(new T.CylinderGeometry(0.27, 0.27, 1, 14, 60, true).translate(0, 0.5, 0), hose).frustumCulled = false;

    this.collar.add(new T.Mesh(mergeGeometries([tube(DARK, 0.62, 0.7, [0, 0.1, 0], 'y', 0.8, 18), tube(STEEL, 0.42, 0.5, [0, -0.35, 0], 'y', 0.5, 18), flat(new T.TorusGeometry(0.46, 0.08, 6, 20).rotateX(Math.PI / 2).translate(0, -0.55, 0), WARN)])!, enamel(1))); group.add(this.collar);

    // What comes out of the pipe when the hose is off: thick below, and torn to pieces further up.
    const jet = new T.MeshBasicNodeMaterial({ transparent: true, side: T.DoubleSide });
    jet.positionNode = Fn(() => { const y = positionLocal.y, sway = y.mul(5).sub(this.clock.mul(9)).sin().mul(y).mul(0.3), fat = noise(vec2(y.mul(2).sub(this.clock.mul(3)), 0.3), 1.9).r.mul(0.9).add(0.55); return vec3(positionLocal.x.mul(fat).add(sway), y.mul(this.gush).mul(6.6), positionLocal.z.mul(fat)); })();
    jet.fragmentNode = Fn(() => {
      const q = uv(), at = vec2(q.x.mul(5), q.y.mul(2.6).sub(this.clock.mul(3.4))), torn = noise(at, 1.7).r.add(noise(at.mul(2.3), 1.3).g.mul(0.5)).div(1.5);
      const shine = smoothstep(0.52, 0.66, noise(at.mul(vec2(1.7, 0.6)).add(4), 1.9).r);
      return vec4(vec3(0.013, 0.009, 0.006).add(vec3(0.55, 0.42, 0.28).mul(shine).mul(0.55)), smoothstep(0, 0.09, torn.sub(q.y.pow(1.4).mul(0.62)).sub(0.03)).mul(smoothstep(0, 0.15, this.gush)));
    })();
    const spout = add(new T.CylinderGeometry(0.75, 0.3, 1, 18, 26, true).translate(0, 0.5, 0), jet, 4); spout.position.set(0, PLUG - 0.2, 0); spout.frustumCulled = false;

    // Their flag, which shows where the wind comes from.
    const flag = new T.MeshBasicNodeMaterial({ side: T.DoubleSide }), out = uv().x;
    flag.positionNode = Fn(() => { const blow = this.wind, wave = out.mul(7).sub(time.mul(blow.abs().mul(5).add(4))).sin().mul(out).mul(0.22); return vec3(positionLocal.x.mul(mix(float(0.75), blow.sign(), blow.abs().min(1))), positionLocal.y.sub(out.mul(out).mul(blow.abs().oneMinus().max(0)).mul(0.8)).add(wave.mul(0.4)), wave); })();
    flag.fragmentNode = Fn(() => {
      const q = uv().sub(vec2(0.48, 0.5)).mul(vec2(1.6, 1)), d = q.length(), white = smoothstep(0.03, 0.015, d.sub(0.27).abs()).max(smoothstep(0.17, 0.155, d)), band = smoothstep(0.41, 0.42, q.y.abs());
      return land.washed(mix(mix(vec3(0.03, 0.09, 0.27), vec3(0.62, 0.62, 0.58), white), vec3(0.6, 0.4, 0.04), band).mul(light(1, 0.9, vec3(0, 0.6, 0.8))));
    })();
    add(new T.PlaneGeometry(3, 1.9, 18, 4).translate(1.5, 0, 0), flag).position.set(-8.6, 13.7, -7.4);

    // What a burst leaves behind: oil in the air, and a puddle.
    const slick = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    slick.fragmentNode = Fn(() => { const q = uv().sub(0.5).mul(2), edge = noise(positionWorld.xz, 9).r.sub(0.5).mul(0.7), d = q.length().add(edge), sky = noise(positionWorld.xz.add(time.mul(0.15)), 3.1).g; return vec4(mix(vec3(0.012, 0.01, 0.008), vec3(0.34, 0.25, 0.16), smoothstep(0.5, 0.75, sky).mul(0.5)), smoothstep(this.wet, this.wet.sub(0.08), d).mul(smoothstep(0, 0.05, this.wet)).mul(0.95)); })();
    this.puddle = add(new T.PlaneGeometry(9.5, 7).rotateX(-Math.PI / 2), slick, 2); this.puddle.position.set(0.4, 0.13, 1.3);
    const drop = new T.MeshBasicNodeMaterial(); drop.fragmentNode = Fn(() => vec4(vec3(0.014, 0.01, 0.007).mul(light()).add(vec3(0.3, 0.2, 0.1).mul(smoothstep(0.75, 0.95, normalLocal.x.negate()).mul(0.5))), 1))();
    this.drops = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), drop, DROPS); this.drops.frustumCulled = false; group.add(this.drops);
    for (let i = 0; i < DROPS; i++) { const a = r.next() * 6.283, up = 6 + r.next() ** 0.6 * 9, off = r.next() ** 1.6 * 3.6; this.flights.push({ v: new T.Vector3(Math.cos(a) * off, up, Math.sin(a) * off), size: 0.025 + r.next() ** 4 * 0.09, late: r.next() * 1.3 }); }
    for (let i = 0; i < DUST; i++) {
      const g = new T.PlaneGeometry(1, 1); g.setAttribute('mark', new T.BufferAttribute(new Float32Array(4), 1));
      const mesh = add(g, land.dust, 7); this.dust.push({ mesh, a: r.next() * 6.283, far: 4 + r.next() * 8, size: 4 + r.next() * 4, at: r.next() });
    }
    this.still();
  }

  private still(): void { const none = new T.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < DROPS; i++) this.drops.setMatrixAt(i, none); this.drops.instanceMatrix.needsUpdate = true; this.raining = false; }
  private raining = false;

  /** Puts everything where it is, the ship and the camera too. `leaving` is how long ago he was done, or below zero. */
  update(run: OilRun, dt: number, ship: Pelican, camera: T.PerspectiveCamera, leaving: number, still: boolean): void {
    const t = run.time, { group } = this, x = run.x, up = Math.max(0, leaving), away = up * up * 15, calm = still ? 0 : 1, since = t - run.burstAt, gust = run.gust && t < run.gust.until ? run.gust.way * smooth(0, 0.35, t - run.gust.at) * (1 - smooth(-0.5, 0, t - run.gust.until)) : 0;
    this.clock.value = t; this.full.value.fromArray(run.tanks);
    this.flow.value += (run.flow - this.flow.value) * Math.min(1, dt * 9 + +(dt === 0));
    this.strain.value = run.phase === 'fly' ? smooth(run.red - 0.06, 1, run.pressure) * 0.9 : 0;
    this.blown += (gust - this.blown) * Math.min(1, dt * 5); this.wind.value = this.blown || 0.001;

    // The ship: it rocks a little, and leans into the wind.
    const hurt = since > 0 ? Math.exp(-since * 2.4) : 0, at = new T.Vector3(x, HOVER + (Math.sin(t * 1.4) * 0.16 + hurt * Math.sin(t * 24) * 0.25) * calm + away, Math.sin(t * 0.9) * 0.2 * calm);
    at.x -= away * 0.5 + AFT; ship.group.position.copy(at.clone().applyAxisAngle(new T.Vector3(0, 1, 0), TURN).add(SITE));
    ship.group.rotation.set(Math.sin(t * 1.1) * 0.02 * calm + run.vx * 0.012 + up * 0.35, TURN + NOSE, this.blown * 0.05 + hurt * 0.09 * Math.sin(t * 19) * calm);
    ship.pose(1 - up * 0.7, 0, 1.1 + 0.15 * Math.sin(t * 9) + up * 1.4); ship.lamps.value = t % 1.1 < 0.12 ? 1 : 0.12;

    // The hose: on, off and whipping, on its way back, or being pulled in.
    const belly = this.top.value.set(at.x + AFT, at.y - 0.35, at.z), foot = this.foot.value.set(0, PLUG - 0.15, 0);
    this.bend.value = x; this.collar.position.copy(belly); this.gush.value = run.loose && since >= 0 && !still ? smooth(0, 0.22, since) * (1 - smooth(1.2, 1.9, since)) : 0;
    if (run.loose && since >= 0) { const free = smooth(0, 0.12, since) * (1 - smooth(1.5, 2.25, since)), whip = Math.exp(-since * 0.35); foot.x += free * (belly.x * 0.7 + Math.sin(since * 9) * 2.6 * whip * calm); foot.y += free * (3.4 + Math.cos(since * 13) * 0.9 * whip * calm); foot.z += free * Math.sin(since * 7) * 1.5 * whip * calm; }
    if (up > 0) foot.lerp(belly, smooth(0, 0.6, up)); // up it goes

    this.wet.value += (Math.min(0.92, run.bursts && 0.5 + run.bursts * 0.15) - this.wet.value) * Math.min(1, dt * 1.6);
    if (since >= 0 && since < 2.6 && !still) {
      const m = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), s = new T.Vector3(), way = new T.Vector3(), above = new T.Vector3(0, 1, 0); this.raining = true;
      this.flights.forEach(({ v, size, late }, i) => { const a = since - late, y = PLUG + v.y * a - 9.8 * a * a; const on = a > 0 && y > 0.1 ? size : 0; way.set(v.x, v.y - 19.6 * a, v.z); const fast = way.length(); q.setFromUnitVectors(above, way.normalize()); m.compose(p.set(v.x * a, y, v.z * a), q, s.set(on, on * (1.2 + fast * 0.28), on)); this.drops.setMatrixAt(i, m); });
      this.drops.instanceMatrix.needsUpdate = true;
    } else if (this.raining) this.still();

    // Dust under the engines, and all of it to one side in a gust.
    camera.position.set(0.9 + x * 0.12, 4.8, 31).applyAxisAngle(new T.Vector3(0, 1, 0), TURN).add(SITE);
    camera.up.set(0, 1, 0); camera.lookAt(new T.Vector3(0.2 + x * 0.16, 10.1 + away * 0.25, 0).applyAxisAngle(new T.Vector3(0, 1, 0), TURN).add(SITE));
    camera.updateMatrixWorld();
    const turn = camera.quaternion.clone().premultiply(group.quaternion.clone().invert());
    for (const d of this.dust) {
      const age = (d.at + t * 0.32) % 1, off = d.far * (0.5 + age * 1.1), mesh = d.mesh;
      mesh.position.set(Math.cos(d.a) * off + x * 0.5 + this.blown * age * 15, 0.7 + age * 2.4, Math.sin(d.a) * off * 0.6 - 1); mesh.scale.setScalar(d.size * (0.6 + age * 0.9)); mesh.quaternion.copy(turn);
      const m = mesh.geometry.attributes.mark as T.BufferAttribute; (m.array as Float32Array).fill(Math.sin(age * Math.PI) * (0.17 + Math.abs(this.blown) * 0.34)); m.needsUpdate = true;
    }
  }
}
