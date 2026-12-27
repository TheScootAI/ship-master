import * as T from 'three/webgpu';
import { Fn, attribute, float, instanceColor, mix, normalLocal, normalWorld, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Burst, ConfettiRun } from '../game/confetti';
import { WHISTLE } from '../game/confetti';
import { MODELS, sunward } from './bots3d';
import type { Confetti } from './cards';
import type { Person } from './crew';
import { mottle } from './daylight';
import { finish } from './gear';
import { helmet } from './helmet';
import { smooth } from './planet';
import { DIVERS, soldier } from './skies';

// The same shell, from below: four divers who called for help from orbit, the bots they called it for, and the sky.
// In meters. You stand behind them and look over their heads.

const SUN = new T.Vector3(-0.44, 0.2, -0.88).normalize(); // about to set, and ahead: it shines through the paper
const EYE = 1.35, TILT = 0.17; // how high you are, and how far you look up
const SQUAD: [x: number, z: number, turn: number][] = [[-1.3, -7, 0.1], [-0.44, -6.3, -0.05], [0.42, -6.9, 0.06], [1.25, -6.4, -0.12]];
const FACTORY: [kind: keyof typeof MODELS, x: number, z: number, turn: number][] = [['devastator', -5.6, -47, 2.9], ['trooper', 2.4, -38, 3.3], ['trooper', -2.1, -41, 3], ['trooper', 5.4, -43, 3.5], ['devastator', 7.4, -55, 3.4], ['trooper', -8.6, -44, 2.8], ['trooper', 0.4, -52, 3.1]];
/** Where the shell goes off, how far the paper is thrown, how fast it comes down, and for how long it takes to get there. */
const BURSTS: Record<Burst, { at: T.Vector3; reach: number[]; lift: number; sink: number; size: number }> = {
  good: { at: new T.Vector3(0.2, 9.6, -13), reach: [6.6, 5.4, 9.5], lift: 0.4, sink: 1.45, size: 0.3 },
  low: { at: new T.Vector3(-0.12, 0.5, -8.6), reach: [6.5, 6, 6], lift: 4.4, sink: 1.5, size: 0.28 },
  high: { at: new T.Vector3(1, 46, -52), reach: [15, 9, 15], lift: 0, sink: 1.3, size: 0.62 },
  room: { at: new T.Vector3(), reach: [1, 1, 1], lift: 0, sink: 1, size: 0.3 },
};
const GLOVE = new T.MeshStandardMaterial({ color: 0x9a9484, roughness: 0.7 }), GILT = new T.MeshStandardMaterial({ color: 0xd8a51f, roughness: 0.4, metalness: 0.4 });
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
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
const hill = (x: number, z: number) => 0.55 * Math.sin(x * 0.13 + 1.2) * Math.sin(z * 0.11) + 0.16 * Math.sin(x * 0.51 + z * 0.33) + Math.max(0, -z - 46) * 0.035;

export class Meadow {
  readonly group = new T.Group();
  private squad: { who: Person; x: number; z: number; turn: number; id: number }[] = [];
  private bots: { body: T.InstancedMesh; leg: T.InstancedMesh | null; list: { x: number; z: number; turn: number; k: number; hip: number; legX: number }[] }[] = [];
  private beam: T.Mesh; private beamUp = uniform(1);
  private trail: T.Mesh; private since = uniform(9); private falling = uniform(0);
  private pop: T.Mesh; private popped = uniform(9);
  private shell: T.Mesh;
  private lit = uniform(0);

  constructor() {
    const { group } = this;
    const dome = new T.Mesh(new T.SphereGeometry(1500, 40, 24), new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false }));
    (dome.material as T.MeshBasicNodeMaterial).fragmentNode = Fn(() => vec4(sky(positionLocal.normalize()), 1))(); dome.renderOrder = -10; dome.frustumCulled = false; group.add(dome);
    this.buildLand();
    SQUAD.forEach(([x, z, turn], id) => {
      const who = soldier(DIVERS[id]); who.body.position.set(x, hill(x, z), z); who.body.rotation.y = turn; group.add(who.body);
      // The helmet everybody knows, from behind.
      const h = helmet(), dark = finish(0x15181a, { rough: 0.3, metal: 0.5, worn: 0.3 }), p = positionLocal, band = smoothstep(0.375, 0.39, p.x.abs()).mul(smoothstep(0.618, 0.605, p.x.abs())).mul(smoothstep(-0.02, 0, p.y));
      dark.colorNode = mix(dark.colorNode as T.Node<'vec3'>, vec3(0.86, 0.57, 0.03), band) as unknown as T.Node<'vec3'>;
      const chest = who.head.parent!; chest.children.at(-1)!.removeFromParent(); // the cape made for far away
      const cloak = new T.Mesh(this.cloth, this.weave(DIVERS[id])); cloak.position.set(0, 0.46, 0.0); cloak.castShadow = cloak.receiveShadow = true; chest.add(cloak);
      for (const o of [...who.head.children]) o.removeFromParent();
      const top = new T.Group(); top.scale.setScalar(0.138); top.position.y = 0.13;
      for (const [g, m] of [[h.dome, dark], [mergeGeometries([h.spine, h.pale].map((q) => q))!, finish(0x5b5146, { rough: 0.5, metal: 0.4, worn: 0.6 })], [mergeGeometries([h.skirt, h.dark])!, finish(0x1c2023, { rough: 0.4, metal: 0.5, worn: 0.6 })], [h.steel, finish(0x6a7276, { rough: 0.3, metal: 0.9, worn: 0.5 })]] as const) { const o = new T.Mesh(g, m); o.castShadow = true; top.add(o); }
      who.head.add(top); who.glove(GLOVE, GILT);
      this.squad.push({ who, x, z, turn, id });
    });
    this.buildBots();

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
  /** A cape: around the shoulders, and down in folds that get deeper. */
  private cloth = (() => {
    const AROUND = 72, DOWN = 26, pos: number[] = [], uvs: number[] = [], index: number[] = [];
    for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= AROUND; i++) {
      const v = j / DOWN, u = i / AROUND, a = (u - 0.5) * (2.5 + 0.35 * (1 - v)), fold = smooth(0.05, 0.6, v) * (0.03 * Math.sin(u * 46 + 1.4 * Math.sin(v * 3)) + 0.022 * Math.sin(u * 27 + 2 + v * 2)), wide = 0.255 + 0.13 * smooth(0, 0.9, v) + fold, deep = 0.185 + 0.13 * v + fold * 1.4;
      pos.push(Math.sin(a) * wide * 1.06, 0.045 - 0.05 * Math.abs(Math.sin(a)) ** 3 - 1.13 * v - 0.02 * Math.cos(u * 46) * v, Math.cos(a) * deep); uvs.push(u, v);
      if (i && j) { const n = AROUND + 1, q = j * n + i; index.push(q - n - 1, q - 1, q - n, q - n, q - 1, q); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(uvs), 2)); g.setIndex(index); g.computeVertexNormals();
    return g;
  })();
  private weave(hex: number): T.Material {
    const m = new T.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, side: T.DoubleSide }), q = uv(), own = new T.Color(hex), v3 = vec3(own.r, own.g, own.b), worn = texture(mottle, q.mul(vec2(1.4, 1.1)).add(own.r)).r, thread = q.x.mul(900).sin().mul(q.y.mul(760).sin()).mul(0.12).add(0.94);
    const edge = smoothstep(0.045, 0.04, q.x.min(q.x.oneMinus())).max(smoothstep(0.955, 0.96, q.y)).max(smoothstep(0.012, 0.009, q.y.sub(0.9).abs()));
    // A star between the shoulders, like on everything else.
    const at = q.sub(vec2(0.5, 0.34)).mul(vec2(0.86, 1.15)), r = at.length().div(0.115), turn = at.x.atan(at.y.negate()).add(Math.PI / 5).div((Math.PI * 2) / 5).fract().sub(0.5).abs().mul((Math.PI * 2) / 5), star = smoothstep(0.02, -0.02, r.mul(turn.cos().mul(0.588).add(turn.sin().mul(0.809))).sub(0.36).max(r.sub(1)));
    m.colorNode = Fn(() => mix(v3.mul(0.42).add(0.006), mix(vec3(0.75, 0.5, 0.06), v3.mul(1.15), 0.12), edge.max(star).mul(worn.mul(0.5).add(0.6)).min(1)).mul(worn.mul(0.5).add(0.68)).mul(thread))();
    const p = positionLocal, blow = q.y.mul(q.y); m.positionNode = p.add(vec3(this.wind.mul(1.9).add(q.x.mul(3)).sin().mul(0.045), 0, this.wind.mul(2.6).add(q.x.mul(7)).add(q.y.mul(3)).sin().mul(0.035).add(0.05)).mul(blow));
    return m;
  }

  private buildLand(): void {
    const g = new T.PlaneGeometry(260, 200, 90, 90).rotateX(-Math.PI / 2).translate(0, 0, -90), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, hill(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const m = new T.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }), at = positionWorld.xz, wide = texture(mottle, at.div(41)), mid = texture(mottle, at.div(9.7)), fine = texture(mottle, at.div(2.3)), grit = texture(mottle, at.div(0.71)), far = smoothstep(14, 95, positionWorld.z.negate());
    const grass = smoothstep(0.42, 0.58, wide.r.mul(0.5).add(mid.g.mul(0.35)).add(fine.r.mul(0.15))), soil = mix(vec3(0.17, 0.115, 0.07), vec3(0.34, 0.25, 0.155), mid.r), turf = mix(vec3(0.05, 0.075, 0.026), vec3(0.2, 0.18, 0.07), fine.g.mul(0.6).add(mid.r.mul(0.4)));
    // The light of the party reaches the grass as well.
    m.colorNode = Fn(() => mix(soil, turf, grass).mul(grit.r.mul(0.85).add(0.5)).mul(fine.b.mul(0.7).add(0.6)).mul(far.oneMinus()))();
    m.emissiveNode = air(positionWorld.normalize()).mul(far).mul(0.62).add(vec3(0.5, 0.3, 0.06).mul(this.lit).mul(mix(soil, turf, grass)));
    const land = new T.Mesh(g, m); land.receiveShadow = true; this.group.add(land);
    // Tufts near by, so there is a scale to it.
    const blade: T.BufferGeometry[] = [];
    for (let i = 0; i < 1500; i++) {
      const z = -2.6 - 26 * chance(i) ** 1.6, x = (chance(i + 0.3) - 0.5) * (5 + -z * 1.1), h = 0.05 + 0.15 * chance(i + 0.6) ** 2, a = chance(i + 0.9) * 6.283, w = 0.012 + 0.01 * chance(i * 3.1), b = new T.BufferGeometry(), y = hill(x, z) - 0.01, lean = (chance(i * 1.7) - 0.5) * 0.14;
      if (Math.sin(x * 0.7 + 1) * Math.sin(z * 0.45) < -0.25) continue;
      b.setAttribute('position', new T.BufferAttribute(new Float32Array([x - Math.cos(a) * w, y, z - Math.sin(a) * w, x + Math.cos(a) * w, y, z + Math.sin(a) * w, x + lean, y + h, z + lean * Math.sin(a * 3)]), 3));
      b.setAttribute('normal', new T.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); blade.push(b);
    }
    const green = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 1 }); green.colorNode = mix(vec3(0.05, 0.075, 0.025), vec3(0.34, 0.3, 0.11), texture(mottle, positionWorld.xz.div(1.9)).g);
    this.group.add(new T.Mesh(mergeGeometries(blade)!, green));
    // Mountains, one row behind the other, each with more air in front of it.
    [[95, 13, 0.16, 5], [170, 34, 0.34, 9], [330, 92, 0.5, 14]].forEach(([dist, tall, faded, seed], row) => {
      const N = 150, wideness = dist * 1.7, pos: number[] = [], index: number[] = [];
      for (let i = 0; i <= N; i++) {
        const k = i / N, x = (k - 0.5) * wideness * 2; let h = 0, a = 1; // ridges: every step half as large
        for (let o = 0; o < 6; o++) { const v = k * (3 + row) * 2 ** o + seed * (o + 1) * 1.37, n = Math.floor(v), f = v - n, e = f * f * (3 - 2 * f), val = chance(n * 0.91 + o * 31 + seed) * (1 - e) + chance((n + 1) * 0.91 + o * 31 + seed) * e; h += a * (1 - Math.abs(val * 2 - 1)); a *= 0.5; }
        pos.push(x, -4, 0, x, tall * (0.12 + 0.5 * h), 0); if (i) { const n = i * 2; index.push(n - 2, n, n - 1, n - 1, n, n + 1); }
      }
      const s = new T.BufferGeometry(); s.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); s.setIndex(index);
      const r = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, fog: false }), q = positionLocal, up = q.y.div(tall), tex = texture(mottle, vec2(q.x.div(tall * 2.6).add(up.mul(0.35)), up.mul(0.42))), slope = texture(mottle, vec2(q.x.div(tall * 0.9).sub(up.mul(0.8)), up.mul(0.9))).b;
      const rock = mix(vec3(0.012, 0.018, 0.034), vec3(0.16, 0.085, 0.05), slope.mul(tex.g.add(0.4)).pow(1.6)), snow = vec3(0.5, 0.34, 0.3).mul(slope.mul(0.9).add(0.35)).mul(smoothstep(0.62, 0.8, up.add(tex.r.sub(0.5).mul(0.4)))).mul(row > 1 ? 0.6 : 0);
      r.colorNode = Fn(() => mix(rock.add(snow), air(positionWorld.normalize()), float(faded).add(smoothstep(0.35, 0, up).mul(1 - faded).mul(0.85))))();
      const o = new T.Mesh(s, r); o.position.set(0, 0, -dist); o.renderOrder = -5 + row * -1; this.group.add(o);
    });
  }

  private buildBots(): void {
    const m = new T.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => {
      const warm = attribute<'float'>('temp', 'float'), n = normalWorld, sun = n.dot(sunward).max(0), rust = texture(mottle, positionLocal.xz.add(positionLocal.y.mul(0.7)).div(6)).r;
      const plate = mix(vec3(0.035, 0.036, 0.04), vec3(0.17, 0.155, 0.145), warm.clamp(0, 1).pow(1.6)).mul(mix(vec3(1), vec3(1.4, 0.75, 0.5), smoothstep(0.5, 0.62, rust))), eyes = smoothstep(1.25, 1.45, warm).mul(smoothstep(-0.45, -0.7, normalLocal.z)).mul(smoothstep(0.5, 0.3, normalLocal.y.abs()));
      const lit = plate.mul(vec3(5, 2.3, 0.9).mul(sun).add(mix(vec3(0.06, 0.05, 0.05), vec3(0.2, 0.28, 0.5), n.y.mul(0.5).add(0.5)))).add(vec3(0.5, 0.33, 0.08).mul(this.lit).mul(plate));
      return vec4(mix(mix(lit, air(positionWorld.normalize()), smoothstep(15, 130, positionWorld.z.negate()).mul(0.7)), vec3(9, 0.35, 0.12), eyes.mul(instanceColor.r)), 1);
    })();
    for (const kind of new Set(FACTORY.map(([k]) => k))) {
      const model = MODELS[kind](), list = FACTORY.filter(([k]) => k === kind).map(([, x, z, turn], i) => ({ x, z, turn, k: i, hip: model.hip, legX: model.legX })), scale = 'scale' in model ? (model as { scale?: number }).scale ?? 1 : 1;
      const make = (g: T.BufferGeometry, n: number) => { const o = new T.InstancedMesh(g, m, n); for (let i = 0; i < n; i++) o.setColorAt(i, new T.Color(1, 1, 1)); o.frustumCulled = false; this.group.add(o); return o; };
      this.bots.push({ body: make(model.body.clone().scale(scale, scale, scale), list.length), leg: model.leg ? make(model.leg.clone().scale(scale, scale, scale), list.length * 2) : null, list: list.map((b) => ({ ...b, hip: b.hip * scale, legX: b.legX * scale })) });
    }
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
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
    for (const { body, leg, list } of this.bots) {
      list.forEach((o, i) => {
        const wait = smooth(0.2 + 0.2 * o.k, 0.9 + 0.2 * o.k, near), step = still || wait > 0 ? 0 : t * 5 + o.k * 2, y = hill(o.x, o.z), ahead = Math.min(t, WHISTLE + 0.3) * 0.8;
        q.setFromEuler(e.set(-0.3 * wait, o.turn + 0.25 * wait * Math.sin(t * 1.4 + o.k), 0.06 * Math.sin(step), 'YXZ'));
        const px = o.x - Math.sin(o.turn) * ahead, pz = o.z - Math.cos(o.turn) * ahead;
        body.setMatrixAt(i, m.compose(new T.Vector3(px, y + 0.03 * Math.abs(Math.sin(step)), pz), q, new T.Vector3(1, 1, 1)));
        if (leg) for (const s of [0, 1]) { const swing = (step ? 0.45 * Math.sin(step + s * Math.PI) : 0), side = (s ? 1 : -1) * o.legX; q.setFromEuler(e.set(swing, o.turn, 0, 'YXZ')); leg.setMatrixAt(i * 2 + s, m.compose(new T.Vector3(px + Math.cos(o.turn) * side, y + o.hip, pz - Math.sin(o.turn) * side), q, new T.Vector3(1, 1, 1))); }
      });
      body.instanceMatrix.needsUpdate = true; if (leg) leg.instanceMatrix.needsUpdate = true;
    }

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
