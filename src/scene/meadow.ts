import * as T from 'three/webgpu';
import { Fn, float, mix, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Burst, ConfettiRun } from '../game/confetti';
import { WHISTLE } from '../game/confetti';
import { sunward } from './bots3d';
import type { Confetti } from './cards';
import type { Person } from './crew';
import { mottle } from './daylight';
import { finish } from './gear';
import { Crowd, caped, ground, hill, ridge, tufts, type Post } from './outdoors';
import { smooth } from './planet';

// The same shell, from below: four divers who called for help from orbit, the bots they called it for, and the sky.
// In meters. You stand behind them and look over their heads.

const SUN = new T.Vector3(-0.44, 0.2, -0.88).normalize(); // about to set, and ahead: it shines through the paper
const EYE = 1.35, TILT = 0.17; // how high you are, and how far you look up
const SQUAD: [x: number, z: number, turn: number][] = [[-1.3, -7, 0.1], [-0.44, -6.3, -0.05], [0.42, -6.9, 0.06], [1.25, -6.4, -0.12]];
const FACTORY: Post[] = [['devastator', -5.6, -47, 2.9], ['trooper', 2.4, -38, 3.3], ['trooper', -2.1, -41, 3], ['trooper', 5.4, -43, 3.5], ['devastator', 7.4, -55, 3.4], ['trooper', -8.6, -44, 2.8], ['trooper', 0.4, -52, 3.1]];
/** Where the shell goes off, how far the paper is thrown, how fast it comes down, and for how long it takes to get there. */
const BURSTS: Record<Burst, { at: T.Vector3; reach: number[]; lift: number; sink: number; size: number }> = {
  good: { at: new T.Vector3(0.2, 9.6, -13), reach: [6.6, 5.4, 9.5], lift: 0.4, sink: 1.45, size: 0.3 },
  low: { at: new T.Vector3(-0.12, 0.5, -8.6), reach: [6.5, 6, 6], lift: 4.4, sink: 1.5, size: 0.28 },
  high: { at: new T.Vector3(1, 46, -52), reach: [15, 9, 15], lift: 0, sink: 1.3, size: 0.62 },
  room: { at: new T.Vector3(), reach: [1, 1, 1], lift: 0, sink: 1, size: 0.3 },
};
/** Evening air: gold where the sun goes down, and blue everywhere else. */
const air = (dir: T.Node<'vec3'>): T.Node<'vec3'> => { const near = dir.xz.normalize().dot(vec2(SUN.x, SUN.z).normalize()).mul(0.5).add(0.5); return mix(vec3(0.085, 0.11, 0.21), vec3(0.95, 0.38, 0.12), near.pow(9)); };
const sky = (dir: T.Node<'vec3'>): T.Node<'vec3'> => {
  const up = dir.y.max(0), sheet = dir.xz.div(up.add(0.2)), sun = dir.dot(vec3(SUN.x, SUN.y, SUN.z)).max(0), low = up.mul(-6.5).exp();
  const clear = mix(mix(vec3(0.012, 0.032, 0.095), vec3(0.055, 0.125, 0.27), up.mul(-2.1).exp()), air(dir), low);
  // Two decks of cloud, lit from underneath by the last of the sun.
  const deck = (wide: number, thin: number, off: number) => { const at = sheet.mul(wide).add(off), a = texture(mottle, at).r.mul(0.6).add(texture(mottle, at.mul(2.9)).g.mul(0.28)).add(texture(mottle, at.mul(7.3)).r.mul(0.12)), b = texture(mottle, at.add(vec2(SUN.x, SUN.z).mul(0.035))).r.mul(0.6).add(texture(mottle, at.mul(2.9)).g.mul(0.28)).add(texture(mottle, at.mul(7.3)).r.mul(0.12)); return { thick: smoothstep(thin, thin + 0.2, a).mul(smoothstep(0.02, 0.2, up)), lit: a.sub(b).mul(4.5).add(0.42).clamp(0, 1) }; };
  const over = (c: T.Node<'vec3'>, { thick, lit }: ReturnType<typeof deck>, much: number) => mix(c, mix(vec3(0.024, 0.034, 0.07), vec3(0.95, 0.36, 0.15), lit.mul(sun.pow(3).mul(0.62).add(0.12))), thick.mul(much));
  return over(over(clear, deck(0.055, 0.5, 0.31), 0.9), deck(0.13, 0.55, 0.77), 0.7).add(vec3(1.5, 0.62, 0.2).mul(sun.pow(26)).mul(0.42));
};

export class Meadow {
  readonly group = new T.Group();
  private squad: { who: Person; x: number; z: number; turn: number; id: number }[] = [];
  private lit = uniform(0);
  private bots = new Crowd(FACTORY, (at) => air(at), vec3(5, 2.3, 0.9), vec3(0.06, 0.05, 0.05), vec3(0.2, 0.28, 0.5), this.lit);
  private beam: T.Mesh; private beamUp = uniform(1);
  private trail: T.Mesh; private since = uniform(9); private falling = uniform(0);
  private pop: T.Mesh; private popped = uniform(9);
  private shell: T.Mesh;

  constructor() {
    const { group } = this;
    const dome = new T.Mesh(new T.SphereGeometry(1500, 40, 24), new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false }));
    (dome.material as T.MeshBasicNodeMaterial).fragmentNode = Fn(() => vec4(sky(positionLocal.normalize()), 1))(); dome.renderOrder = -10; dome.frustumCulled = false; group.add(dome);
    this.buildLand();
    SQUAD.forEach(([x, z, turn], id) => {
      const who = caped(id, this.wind); who.body.position.set(x, hill(x, z), z); who.body.rotation.y = turn; group.add(who.body);
      this.squad.push({ who, x, z, turn, id });
    });
    group.add(this.bots.group);

    const ray = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), q = uv(), off = q.x.sub(0.5).abs().mul(2);
    ray.colorNode = vec3(3.4, 0.22, 0.16).mul(smoothstep(1, 0, off).pow(3).mul(0.5).add(smoothstep(0.22, 0.05, off).mul(1.2))).mul(this.beamUp);
    this.beam = new T.Mesh(new T.PlaneGeometry(0.62, 160).translate(0, 80, 0), ray); this.beam.position.set(0.2, 0, -21); this.beam.renderOrder = 4; group.add(this.beam);
    // The shell comes down out of the clouds with a streak behind it.
    const streak = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false });
    streak.colorNode = vec3(3.6, 2.5, 1.1).mul(smoothstep(1, 0.1, off).pow(2)).mul(q.y.oneMinus().pow(2)).mul(this.falling);
    this.trail = new T.Mesh(new T.PlaneGeometry(0.7, 26).translate(0, 13, 0), streak); this.trail.renderOrder = 5; group.add(this.trail);
    const turned = (list: number[][]) => new T.LatheGeometry(list.map(([r, y]) => new T.Vector2(r, y)), 28), band = (y: number, h: number) => new T.CylinderGeometry(0.183, 0.183, h, 28).translate(0, y, 0);
    this.shell = new T.Mesh(turned([[0.075, -0.31], [0.12, -0.2], [0.152, -0.09], [0.17, 0.03], [0.17, 0.66], [0.15, 0.7], [0, 0.7]]), finish(0x23468a, { rough: 0.36, metal: 0.35, worn: 0.5 }));
    const gold = new T.Mesh(mergeGeometries([turned([[0, -0.4], [0.035, -0.385], [0.06, -0.35], [0.08, -0.29]]), band(0.05, 0.035), band(0.6, 0.05), band(0.16, 0.02), band(0.5, 0.02)])!, finish(0xe3b02c, { rough: 0.34, metal: 0.45, worn: 0.4, bare: 0xffe9a8 }));
    const full = new T.MeshStandardNodeMaterial({ roughness: 0.7 }), bits = uv().mul(vec2(9, 7)).add(uv().yx.mul(vec2(3, -4)).mul(1.7).sin().mul(0.5)), bit = bits.floor().dot(vec2(127.1, 311.7)).sin().mul(43758.5).fract(), rim = bits.fract().sub(0.5).abs();
    full.colorNode = mix(vec3(0.1, 0.07, 0.03), mix(vec3(0.95, 0.9, 0.78), vec3(0.95, 0.6, 0.1), bit.step(0.55)), smoothstep(0.5, 0.4, rim.x.max(rim.y))); full.emissiveNode = (full.colorNode as T.Node<'vec3'>).mul(0.12); // the window, and what is behind it
    this.shell.add(gold, new T.Mesh(new T.CylinderGeometry(0.174, 0.174, 0.32, 16, 1, true, -0.55, 1.1).translate(0, 0.33, 0), full));
    for (const o of [this.shell, gold]) o.castShadow = true;
    group.add(this.shell);
    // And opens: a flash, a ring of smoke, and then it is all paper.
    const bang = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), f = uv().sub(0.5).mul(2), s = this.popped, lump = texture(mottle, f.mul(0.23).add(vec2(0.1, s.mul(-0.02)))).r.mul(0.6).add(texture(mottle, f.mul(0.6)).g.mul(0.4)), r = f.length();
    bang.colorNode = mix(vec3(0.62, 0.42, 0.24), vec3(9, 6, 2.2), s.mul(-9).exp()).mul(lump.mul(0.9).add(0.5));
    bang.opacityNode = smoothstep(1, 0.15, r.add(lump.oneMinus().mul(0.55))).mul(s.mul(-2.6).exp()).mul(0.85);
    this.pop = new T.Mesh(new T.PlaneGeometry(1, 1), bang); this.pop.renderOrder = 6; group.add(this.pop);
  }

  private wind = uniform(0);

  private buildLand(): void {
    const g = ground();
    const m = new T.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }), at = positionWorld.xz, wide = texture(mottle, at.div(41)), mid = texture(mottle, at.div(9.7)), fine = texture(mottle, at.div(2.3)), grit = texture(mottle, at.div(0.71)), far = smoothstep(14, 95, positionWorld.z.negate());
    const grass = smoothstep(0.42, 0.58, wide.r.mul(0.5).add(mid.g.mul(0.35)).add(fine.r.mul(0.15))), soil = mix(vec3(0.17, 0.115, 0.07), vec3(0.34, 0.25, 0.155), mid.r), turf = mix(vec3(0.05, 0.075, 0.026), vec3(0.2, 0.18, 0.07), fine.g.mul(0.6).add(mid.r.mul(0.4)));
    // The light of the party reaches the grass as well.
    m.colorNode = Fn(() => mix(soil, turf, grass).mul(grit.r.mul(0.85).add(0.5)).mul(fine.b.mul(0.7).add(0.6)).mul(far.oneMinus()))();
    m.emissiveNode = air(positionWorld.normalize()).mul(far).mul(0.62).add(vec3(0.5, 0.3, 0.06).mul(this.lit).mul(mix(soil, turf, grass)));
    const land = new T.Mesh(g, m); land.receiveShadow = true; this.group.add(land);
    // Tufts near by, so there is a scale to it.
    const green = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 1 }); green.colorNode = mix(vec3(0.05, 0.075, 0.025), vec3(0.34, 0.3, 0.11), texture(mottle, positionWorld.xz.div(1.9)).g);
    this.group.add(new T.Mesh(tufts(), green));
    // Mountains, one row behind the other, each with more air in front of it.
    [[95, 13, 0.16, 5], [170, 34, 0.34, 9], [330, 92, 0.5, 14]].forEach(([dist, tall, faded, seed], row) => {
      const s = ridge(dist, tall, seed, row);
      const r = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, fog: false }), q = positionLocal, up = q.y.div(tall), tex = texture(mottle, vec2(q.x.div(tall * 2.6).add(up.mul(0.35)), up.mul(0.42))), slope = texture(mottle, vec2(q.x.div(tall * 0.9).sub(up.mul(0.8)), up.mul(0.9))).b;
      const rock = mix(vec3(0.012, 0.018, 0.034), vec3(0.16, 0.085, 0.05), slope.mul(tex.g.add(0.4)).pow(1.6)), snow = vec3(0.5, 0.34, 0.3).mul(slope.mul(0.9).add(0.35)).mul(smoothstep(0.62, 0.8, up.add(tex.r.sub(0.5).mul(0.4)))).mul(row > 1 ? 0.6 : 0);
      r.colorNode = Fn(() => mix(rock.add(snow), air(positionWorld.normalize()), float(faded).add(smoothstep(0.35, 0, up).mul(1 - faded).mul(0.85))))();
      const o = new T.Mesh(s, r); o.position.set(0, 0, -dist); o.renderOrder = -5 + row * -1; this.group.add(o);
    });
  }

  /** Late sun, ahead of you. */
  light(scene: T.Scene, sun: T.DirectionalLight, back: T.DirectionalLight, soft: T.HemisphereLight): void {
    sunward.value.copy(SUN);
    sun.position.copy(SUN).multiplyScalar(22).add(new T.Vector3(0, 0, -6)); sun.target.position.set(0, 0, -6); sun.color.setRGB(1, 0.55, 0.24); sun.intensity = 6.5;
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 7, bottom: -7, near: 4, far: 46 }); sun.shadow.camera.updateProjectionMatrix();
    back.position.set(1.5, 3, 5); back.color.setRGB(0.5, 0.66, 1); back.intensity = 0.9;
    soft.color.setRGB(0.42, 0.56, 1); soft.groundColor.setRGB(0.3, 0.2, 0.14); soft.intensity = 1.15;
    scene.environmentIntensity = 0.35;
  }

  update(run: ConfettiRun, confetti: Confetti, camera: T.PerspectiveCamera, monitor: T.PerspectiveCamera, size: { w: number; h: number }, dt: number, still: boolean): void {
    void dt;
    if (!still) this.wind.value = run.time;
    const t = run.party, since = run.sinceBurst, { burst } = run, b = BURSTS[burst], down = burst === 'low', land = hill(b.at.x, b.at.z);
    // Down it comes. A low one lands first, and makes everybody wait.
    const k = Math.min(1, t / WHISTLE), end = down ? new T.Vector3(b.at.x, land + 0.26, b.at.z) : b.at, from = end.clone().add(new T.Vector3(3, 120, -30));
    this.shell.visible = since < 0 || down; this.shell.position.lerpVectors(from, end, k ** 0.9); this.shell.scale.setScalar(burst === 'high' ? 3 : down ? 2 : 1.6); this.shell.rotation.set(k < 1 || !down ? -0.12 : 0.16, 0, k < 1 ? 0.03 : -0.22);
    if (down && k === 1 && since < 0) this.shell.position.x += still ? 0 : Math.sin(t * 60) * 0.012 * smooth(0.6, 1.6, t - WHISTLE);
    this.trail.visible = k < 1; this.trail.position.copy(this.shell.position); this.trail.rotation.z = -0.025; this.falling.value = smooth(0, 0.12, k); this.trail.scale.set(burst === 'high' ? 3 : 1.2, 1, 1);
    this.since.value = since; this.beamUp.value = 1 - smooth(0, 0.16, since);
    this.popped.value = since < 0 ? 9 : since; this.pop.visible = since >= 0 && since < 3; this.pop.position.copy(b.at); if (down) this.pop.position.y += 0.4 + since; this.pop.scale.setScalar((burst === 'high' ? 14 : down ? 3.2 : 5.5) * (0.5 + 1.1 * (1 - Math.exp(-since * 7)) + since * 0.2));
    const dust = down && since < 0 ? t - WHISTLE : -1;
    if (dust >= 0 && dust < 1.2) { this.pop.visible = true; this.popped.value = 0.38 + dust; this.pop.position.y = land + 0.3 + dust * 0.4; this.pop.scale.setScalar(2.2 + 2.4 * (1 - Math.exp(-dust * 6))); } // it hits the sand
    this.lit.value = since < 0 || burst === 'high' ? 0 : 2.6 * Math.exp(-since * 2.2);

    confetti.age.value = since; confetti.from.value.copy(b.at); confetti.reach.value.fromArray(b.reach); confetti.lift.value = b.lift; confetti.sink.value = b.sink; confetti.size.value = b.size; confetti.floor.value = down ? 0.02 : -0.4;
    confetti.much.value = burst === 'high' ? 0.5 : 1; confetti.sun.value.copy(SUN); confetti.bright.value.set(3.1, 1.95, 0.95); confetti.shade.value.set(0.34, 0.36, 0.46);

    const near = Math.max(0, since);
    for (const { who, x, z, turn, id } of this.squad) {
      const beat = t + id * 0.37;
      who.body.position.set(x + (down ? Math.sign(x) * (Math.abs(x) < 1 ? 0.24 : 0.06) * smooth(0.25, 0.7, t - WHISTLE) : 0), hill(x, z), z + (down ? 0.5 * smooth(0.2, 0.7, t - WHISTLE) : 0));
      who.body.rotation.y = turn;
      if (since > 0.55 + id * 0.12 && burst !== 'high') { if (still) who.cheer(0.26, 2.74); else who.cheer(beat * 0.92, 2.74); who.head.rotation.x += 0.28; }
      else if (down && t > WHISTLE + 0.1) { who.windUp(0.32, 0.3 * +!still, still ? 0 : t); who.head.rotation.x += 0.1; } // they all know what it usually is
      else { who.attend(still ? 0 : beat, 0, 0); who.head.rotation.x = 0.18 + 0.3 * smooth(0.1, 0.8, t) + 0.06 * Math.sin(beat * 0.8) * +!still; who.head.rotation.y = 0.16 * Math.sin(beat * 0.6 + id * 2); }
    }
    // The bots have been told about explosions, but not about this.
    this.bots.pose((o) => {
      const wait = smooth(0.2 + 0.2 * o.k, 0.9 + 0.2 * o.k, near), step = still || wait > 0 ? 0 : t * 5 + o.k * 2;
      return { lean: -0.3 * wait, turn: 0.25 * wait * Math.sin(t * 1.4 + o.k), rock: 0.06 * Math.sin(step), step, ahead: Math.min(t, WHISTLE + 0.3) * 0.8, up: 0 };
    });

    // You look up with them, and a little around.
    const shake = still || since < 0 ? 0 : 0.012 * Math.exp(-since * 4) * +(burst !== 'high'), rise = burst === 'high' ? 0.4 * smooth(0, 1, t) : down ? -0.04 : 0.05 * smooth(0, 1.2, t);
    for (const [c, a] of [[camera, size.w / size.h], [monitor, 0.82 / 0.56]] as const) {
      const fov = a < 1 ? 54 : 40; if (c.fov !== fov) c.fov = fov;
      c.aspect = a; c.updateProjectionMatrix();
      c.position.set(0.02 + (still ? 0 : 0.05 * Math.sin(t * 0.7)), EYE + (still ? 0 : 0.02 * Math.sin(t * 1.1)) - 0.12 * +down, 0.1 - 0.25 * smooth(0, 6, t));
      c.rotation.set(TILT + rise + shake * Math.sin(t * 83), shake * Math.sin(t * 71), 0); c.updateMatrixWorld();
    }
  }
}
