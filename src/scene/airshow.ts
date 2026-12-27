import * as T from 'three/webgpu';
import { Fn, attribute, float, mix, positionLocal, positionWorld, smoothstep, texture, transformNormalToView, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLARES, INTRO, type FlybyRun, type Point } from '../game/flyby';
import { sunward } from './bots3d';
import { reflections } from './bay';
import type { Person } from './crew';
import { mottle } from './daylight';
import { NOZZLE, WING, eagle1Shape, metalwork } from './eagle1';
import { Crowd, caped, ground, hill, ridge, tufts, type Post } from './outdoors';
import { smooth } from './planet';

// Eagle Fly-By, from the grass: four divers with their backs to you, the bots they should be shooting at, and a very
// large sky for Eagle-1 to write on. In meters, looking toward -z. The sheet the game flies on is bent around you:
// so many meters to the side is an angle, and so many meters up is one too.

const SUN = new T.Vector3(-0.5, 0.58, 0.64).normalize(); // behind you, so everything you look at is lit
const EYE = 1.35, FOV = 64, FEET = -0.188; // how high you are, how wide the view is, and how far down the squad's boots are, in radians
const LIFT = 0.075; // radians from the horizon to the bottom of the sheet
const FAR = 66, NEAR = 25; // she is that far away, and that close when she comes down
const SIZE = 0.66; // of the real plane, or it would fill the sky
const SQUAD: [x: number, z: number, turn: number][] = [[-1.75, -9.3, -0.06], [-0.6, -8.7, 0.05], [0.58, -9.2, -0.04], [1.72, -8.8, 0.07]];
const AUDIENCE: Post[] = [['devastator', -7.2, -46, 3], ['trooper', 2.6, -37, 3.3], ['trooper', -2.7, -40, 3], ['trooper', 6.4, -42, 3.5], ['devastator', 7.6, -54, 3.4], ['trooper', -9.8, -43, 2.8], ['trooper', 0.2, -50, 3.1]];
const GAP = 0.5; // meters between two points of a trail, at least
const LIFE = 4.6; // seconds a trail hangs there
const COLORS = [[0.03, 0.2, 0.95], [1, 1, 1], [1, 0.62, 0.02]]; // left wing, engines, right wing

const haze = (dir: T.Node<'vec3'>): T.Node<'vec3'> => mix(vec3(0.42, 0.58, 0.78), vec3(0.62, 0.7, 0.76), smoothstep(-0.9, 0.7, dir.x));
const sky = (dir: T.Node<'vec3'>): T.Node<'vec3'> => {
  const up = dir.y.max(0), sheet = dir.xz.div(up.add(0.13)), clear = mix(mix(vec3(0.018, 0.085, 0.36), vec3(0.085, 0.27, 0.68), up.mul(-2.3).exp()), haze(dir), up.mul(-8).exp());
  // Fair weather: heaps of white along the horizon with flat bottoms, and next to nothing where she flies.
  const wool = (at: T.Node<'vec2'>) => texture(mottle, at).r.mul(0.5).add(texture(mottle, at.mul(2.3)).g.mul(0.27)).add(texture(mottle, at.mul(5.3)).r.mul(0.15)).add(texture(mottle, at.mul(11.9)).g.mul(0.08));
  const pile = (big: number, base: number, tall: number, off: number) => {
    const at = vec2(dir.x.atan(dir.z.negate()), dir.y.mul(1.5)).mul(big).add(vec2(off, off * 0.37)), over = dir.y.sub(base).div(tall), a = wool(at), b = wool(at.add(vec2(-0.016, 0.026).mul(big * 1.6)));
    const need = over.max(0).pow(0.8).mul(0.3).add(0.44).add(smoothstep(0.1, -0.12, over).mul(0.4)), thick = smoothstep(need, need.add(0.045), a);
    return { thick, lit: a.sub(b).mul(4.6).add(over.mul(0.75)).add(0.34).sub(a.sub(need).mul(0.8)).clamp(0, 1) };
  };
  const heap = (c: T.Node<'vec3'>, p: ReturnType<typeof pile>, air: number) => mix(c, mix(mix(vec3(0.3, 0.38, 0.52), vec3(1.08, 1.05, 1), p.lit), haze(dir), air), p.thick.mul(0.97));
  const veil = texture(mottle, sheet.mul(vec2(0.021, 0.16)).add(0.4)).g, high = smoothstep(0.5, 0.86, veil).mul(0.16);
  return heap(heap(mix(clear, vec3(0.8, 0.86, 0.95), high), pile(0.42, 0.05, 0.2, 0.23), 0.42), pile(0.21, 0.1, 0.36, 0.71), 0.1);
};

/** A band of smoke through points that were left behind, always seen from its broad side. */
class Band {
  readonly mesh: T.Mesh;
  private pos: Float32Array; private info: Float32Array; private side: Float32Array;
  private at = new T.Vector3(); private to = new T.Vector3(); private out = new T.Vector3(); private was = new T.Vector3();
  constructor(readonly most: number, material: T.Material) {
    const g = new T.BufferGeometry(), index: number[] = [];
    this.pos = new Float32Array(most * 6); this.side = new Float32Array(most * 6); this.info = new Float32Array(most * 8);
    for (let i = 1; i < most; i++) { const k = i * 2; index.push(k - 2, k - 1, k, k, k - 1, k + 1); }
    for (const [name, a, n] of [['position', this.pos, 3], ['side', this.side, 3], ['info', this.info, 4]] as const) { const b = new T.BufferAttribute(a, n); b.setUsage(T.DynamicDrawUsage); g.setAttribute(name, b); }
    g.setIndex(index);
    this.mesh = new T.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  /** `points` are x, y, z, how old, and how thick it is there from 0 to 1. The oldest comes first. */
  lay(every: readonly (readonly number[])[], eye: T.Vector3, wide: (age: number) => number, start = 0): void {
    const points: (readonly number[])[] = []; // too close together, and a tight turn fans out like a hand of cards
    for (const p of every) { const q = points.at(-1); if (!q || p === every.at(-1) || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > GAP) points.push(p); }
    const { pos, info, side, at, to, out, was } = this, n = Math.min(this.most, points.length), from = points.length - n;
    let along = start;
    was.set(0, 0, 0);
    for (let i = 0; i < n; i++) {
      const p = points[from + i], a = points[from + Math.max(0, i - 1)], b = points[from + Math.min(n - 1, i + 1)], w = wide(p[3]) * Math.max(0.4, Math.min(1, Math.hypot(p[0], p[1], p[2]) / FAR)), a2 = points[from + Math.max(0, i - 2)], b2 = points[from + Math.min(n - 1, i + 2)];
      to.set(b[0] - a[0] + b2[0] - a2[0], b[1] - a[1] + b2[1] - a2[1], b[2] - a[2] + b2[2] - a2[2]); at.set(p[0], p[1], p[2]);
      out.copy(to).cross(at.clone().sub(eye)); const broad = out.length() / Math.max(1e-6, to.length() * at.distanceTo(eye)); if (out.lengthSq() < 1e-8) out.copy(was); out.normalize(); // seen end-on it has no broad side
      if (out.dot(was) < 0) out.negate();
      if (i) out.lerp(was, 0.4).normalize();
      was.copy(out);
      if (i) along += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
      for (const s of [0, 1]) {
        const k = i * 2 + s, m = s ? 1 : -1;
        pos[k * 3] = p[0] + out.x * w * m; pos[k * 3 + 1] = p[1] + out.y * w * m; pos[k * 3 + 2] = p[2] + out.z * w * m;
        side[k * 3] = out.x; side[k * 3 + 1] = out.y; side[k * 3 + 2] = out.z;
        info[k * 4] = m; info[k * 4 + 1] = p[3]; info[k * 4 + 2] = along; info[k * 4 + 3] = p[4] * smooth(0.04, 0.2, broad);
      }
    }
    const g = this.mesh.geometry; g.setDrawRange(0, Math.max(0, n - 1) * 6);
    for (const name of ['position', 'side', 'info']) (g.attributes[name] as T.BufferAttribute).needsUpdate = true;
    this.mesh.visible = n > 1;
  }
}
/** Colored smoke in the sun: round, soft, and more and more ragged. */
const smoke = (color: number[], life: number, much: number): T.Material => {
  const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, fog: false }), i = attribute<'vec4'>('info', 'vec4'), across = i.x, age = i.y, own = vec3(color[0], color[1], color[2]);
  const old = age.div(life).clamp(0, 1), q = vec2(i.z.mul(0.043), across.mul(0.1).mul(old.add(0.5)).add(color[2] * 0.37)), puff = texture(mottle, q).r.mul(0.55).add(texture(mottle, q.mul(vec2(2.6, 2.2))).g.mul(0.45)), round = across.mul(across).oneMinus().max(0).sqrt();
  const ragged = across.abs().add(puff.sub(0.5).mul(old.mul(2.1).add(0.35))), sun = attribute<'vec3'>('side', 'vec3').dot(vec3(SUN.x, SUN.y, SUN.z)).mul(across).add(round.mul(0.62)).add(puff.sub(0.5).mul(0.9)).clamp(0, 1);
  const pale = mix(own, vec3(0.9, 0.93, 1), old.mul(0.22));
  m.colorNode = pale.mul(mix(vec3(0.42, 0.5, 0.66), vec3(1.22, 1.17, 1.06), sun)).add(own.mul(0.06));
  m.opacityNode = smoothstep(0.98, 0.42, ragged).mul(smoothstep(1, 0.5, old)).mul(old.mul(0.5).oneMinus()).mul(i.w).mul(much);
  return m;
};
/** Soft round things that always face you: dust, and the light of a flare. */
class Puffs {
  readonly mesh: T.Mesh;
  private pos: Float32Array; private info: Float32Array; private n = 0;
  constructor(private most: number, material: T.Material) {
    const g = new T.BufferGeometry(), index: number[] = [], corner = new Float32Array(most * 8);
    this.pos = new Float32Array(most * 12); this.info = new Float32Array(most * 8);
    for (let i = 0; i < most; i++) { const k = i * 4; index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); corner.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); }
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3)); g.setAttribute('info', new T.BufferAttribute(this.info, 2)); g.setAttribute('uv', new T.BufferAttribute(corner, 2)); g.setIndex(index);
    this.mesh = new T.Mesh(g, material); this.mesh.frustumCulled = false;
  }
  clear(): void { this.n = 0; }
  add(at: T.Vector3, size: number, much: number, seed: number, right: T.Vector3, up: T.Vector3): void {
    if (this.n >= this.most) return;
    const k = this.n++;
    for (let c = 0; c < 4; c++) { const x = (c % 2 ? 1 : -1) * size, y = (c > 1 ? 1 : -1) * size; this.pos.set([at.x + right.x * x + up.x * y, at.y + right.y * x + up.y * y, at.z + right.z * x + up.z * y], (k * 4 + c) * 3); this.info.set([much, seed], (k * 4 + c) * 2); }
  }
  done(): void { const g = this.mesh.geometry; g.setDrawRange(0, this.n * 6); for (const name of ['position', 'info']) (g.attributes[name] as T.BufferAttribute).needsUpdate = true; this.mesh.visible = this.n > 0; }
}

interface Flown { at: T.Vector3; turn: T.Quaternion; time: number; much: number }
// From under her wings and not from the tips: three colors close together read as one line, the one that was drawn.
const TIPS = [new T.Vector3(-2.5, WING.y, WING.root.back), new T.Vector3(0, NOZZLE.y, NOZZLE.z), new T.Vector3(2.5, WING.y, WING.root.back)];
const UP = new T.Vector3(0, 1, 0);

export class Airshow {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 0.3, 4000);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 0.3, 4000);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private tilt = 0.25;
  private scale = 78; // meters of the sheet in one radian
  private wind = uniform(0); private gust = uniform(1);
  private squad: { who: Person; x: number; z: number; turn: number; id: number }[] = [];
  private bots = new Crowd(AUDIENCE, (dir) => haze(dir).mul(0.5), vec3(1.75, 1.55, 1.25), vec3(0.1, 0.11, 0.06), vec3(0.15, 0.21, 0.32), uniform(0));
  private jet = new T.Group(); private flames: T.Mesh; private thrust = uniform(0.5);
  private flown: Flown[] = []; private trails: Band[];
  private flares: Band[]; private lights: Puffs; private dust: Puffs;
  private beam: T.Mesh; private beamUp = uniform(1);
  private ring: Puffs;
  private shade = { at: uniform(new T.Vector2()), way: uniform(new T.Vector2(0, 1)), much: uniform(0) };
  private up = new T.Vector3(0, 1, 0); private leans = new T.Vector3(0, 1, 0); private run: FlybyRun | null = null; private seen = 0; private flicker = 0;
  private boomFrom = new T.Vector3(); private flareFrom: T.Vector3[] = []; private puffs: { at: T.Vector3; born: number; seed: number }[] = [];

  constructor() {
    const { scene } = this, sun = new T.DirectionalLight(0xfff2dc, 4.1), soft = new T.HemisphereLight(0x9cc2ff, 0x8a8a58, 1.7);
    scene.background = new T.Color(0x86a9d6);
    scene.environment = reflections(); scene.environmentIntensity = 0.4;
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.014; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4, bottom: -4, near: 1, far: 40 });
    sun.position.copy(SUN).multiplyScalar(20).add(new T.Vector3(0.4, 0.6, -9.2)); sun.target.position.set(0.4, 0.6, -9.2);
    const dome = new T.Mesh(new T.SphereGeometry(1500, 40, 24), new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false }));
    (dome.material as T.MeshBasicNodeMaterial).fragmentNode = Fn(() => vec4(sky(positionLocal.normalize()), 1))(); dome.renderOrder = -10; dome.frustumCulled = false;
    scene.add(sun, sun.target, soft, dome, this.bots.group);
    this.buildLand();
    SQUAD.forEach(([x, z, turn], id) => { const who = caped(id, this.wind, this.gust); who.body.position.set(x, hill(x, z), z); scene.add(who.body); this.squad.push({ who, x, z, turn, id }); });

    // Eagle-1, with the fire behind her.
    const hull = new T.Mesh(eagle1Shape({ pods: false }), metalwork()), fire = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), f = uv(), off = f.x.sub(0.5).abs().mul(2), core = f.y;
    fire.colorNode = mix(vec3(2.4, 0.8, 0.22), vec3(3.4, 2.9, 2.6), core.pow(4)).mul(smoothstep(core.mul(0.75).add(0.2), 0, off).pow(1.6)).mul(core.pow(1.4)).mul(this.thrust);
    const flame = (x: number, turn: number) => new T.PlaneGeometry(0.95, 4.6).translate(0, -2.3, 0).scale(1, -1, 1).rotateX(Math.PI / 2).rotateZ(turn).translate(x, NOZZLE.y, NOZZLE.z - 0.1);
    this.flames = new T.Mesh(mergeGeometries([-1, 1].flatMap((s) => [flame(s * NOZZLE.x, 0), flame(s * NOZZLE.x, Math.PI / 2)]))!, fire); this.flames.renderOrder = 6; this.flames.frustumCulled = false;
    this.jet.add(hull, this.flames); this.jet.scale.setScalar(SIZE); hull.frustumCulled = false; scene.add(this.jet);
    this.trails = COLORS.map((c, i) => new Band(300, smoke(c, LIFE, i === 1 ? 0.92 : 0.96)));
    this.flares = Array.from({ length: FLARES }, () => new Band(26, smoke([1, 0.95, 0.86], 4.4, 0.8)));

    const light = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), r = uv().sub(0.5).length().mul(2), i2 = attribute<'vec2'>('info', 'vec2');
    light.colorNode = vec3(3.2, 1.35, 0.3).mul(smoothstep(1, 0, r).pow(2.4).mul(0.75)).add(vec3(9, 6.4, 3.2).mul(smoothstep(0.13, 0.05, r))).mul(i2.x);
    this.lights = new Puffs(FLARES, light); this.lights.mesh.renderOrder = 7;
    const dirt = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), d = uv().sub(0.5).mul(2), lump = texture(mottle, d.mul(0.2).add(i2.y)).r.mul(0.6).add(texture(mottle, d.mul(0.55).add(i2.y)).g.mul(0.4));
    dirt.colorNode = mix(vec3(0.3, 0.25, 0.17), vec3(0.8, 0.7, 0.5), lump.add(d.y.mul(0.25))); dirt.opacityNode = smoothstep(1, 0.2, d.length().add(lump.oneMinus().mul(0.7))).mul(i2.x);
    this.dust = new Puffs(40, dirt); this.dust.mesh.renderOrder = 4;
    scene.add(...this.trails.map((b) => b.mesh), ...this.flares.map((b) => b.mesh), this.lights.mesh, this.dust.mesh);

    // Blue for once, because there is nothing to be afraid of.
    const ray = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), o = uv().x.sub(0.5).abs().mul(2);
    ray.colorNode = vec3(0.12, 0.7, 2.6).mul(smoothstep(1, 0, o).pow(3).mul(0.55).add(smoothstep(0.22, 0.05, o).mul(1.3))).mul(this.beamUp);
    this.beam = new T.Mesh(new T.PlaneGeometry(0.7, 160).translate(0, 80, 0), ray); this.beam.position.set(0.1, 0, -21); this.beam.renderOrder = 3;
    // The ring of cloud where she breaks through.
    const cloud = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), c = uv().sub(0.5).mul(2), wisp = texture(mottle, c.mul(0.17).add(i2.y)).r.mul(0.6).add(texture(mottle, c.mul(0.5).add(i2.y)).g.mul(0.4));
    cloud.colorNode = mix(vec3(0.62, 0.7, 0.84), vec3(1.16, 1.15, 1.12), c.y.mul(0.5).add(wisp).clamp(0, 1)); cloud.opacityNode = smoothstep(1, 0.25, c.length().add(wisp.oneMinus().mul(0.75))).mul(i2.x);
    this.ring = new Puffs(HEAPS, cloud); this.ring.mesh.renderOrder = 5;
    scene.add(this.beam, this.ring.mesh);
  }

  private buildLand(): void {
    const m = new T.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }), at = positionWorld.xz, wide = texture(mottle, at.div(41)), mid = texture(mottle, at.div(9.7)), fine = texture(mottle, at.div(2.3)), grit = texture(mottle, at.div(0.71)), far = smoothstep(14, 105, positionWorld.z.negate());
    const grass = smoothstep(0.36, 0.52, wide.r.mul(0.5).add(mid.g.mul(0.35)).add(fine.r.mul(0.15))), soil = mix(vec3(0.17, 0.12, 0.07), vec3(0.36, 0.28, 0.17), mid.r), turf = mix(vec3(0.05, 0.1, 0.022), vec3(0.22, 0.27, 0.07), fine.g.mul(0.6).add(mid.r.mul(0.4)));
    // Her shadow, when she is low enough for one.
    const { at: s, way, much } = this.shade, p = at.sub(s), u = vec2(p.dot(vec2(way.y, way.x.negate())), p.dot(way)).abs(), bar = (w: number, l: number) => smoothstep(w, w * 0.6, u.x).mul(smoothstep(l, l * 0.8, u.y)), dark = bar(1.5, 4).max(bar(4.6, 1)).mul(much).mul(0.75).oneMinus();
    const cover = mix(soil, turf, grass).mul(grit.r.mul(0.7).add(0.6)).mul(fine.b.mul(0.6).add(0.66)).mul(texture(mottle, at.div(160)).g.mul(0.9).add(0.5));
    m.colorNode = Fn(() => cover.mul(far.mul(0.6).oneMinus()).mul(dark))(); m.emissiveNode = haze(positionWorld.normalize()).mul(far.mul(far)).mul(0.42);
    const land = new T.Mesh(ground(), m); land.receiveShadow = true;
    const green = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 1 }); green.colorNode = mix(vec3(0.05, 0.1, 0.022), vec3(0.36, 0.38, 0.12), texture(mottle, positionWorld.xz.div(1.9)).g); green.normalNode = transformNormalToView(vec3(0, 1, 0)); // as if it were the ground
    this.scene.add(land, new T.Mesh(tufts(), green));
    [[95, 12, 0.18, 5], [170, 30, 0.36, 9], [330, 84, 0.52, 14]].forEach(([dist, tall, faded, seed], row) => {
      const r = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, fog: false }), q = positionLocal, up = q.y.div(tall), tex = texture(mottle, vec2(q.x.div(tall * 2.6).add(up.mul(0.35)), up.mul(0.42))), slope = texture(mottle, vec2(q.x.div(tall * 1.7).sub(up.mul(0.3)), up.mul(0.5))).b.mul(0.7).add(texture(mottle, vec2(q.x.div(tall * 0.6).add(up.mul(0.5)), up.mul(1.1))).b.mul(0.3));
      const lit = slope.mul(tex.g.add(0.5)).clamp(0, 1), rock = mix(vec3(0.05, 0.075, 0.07), row ? vec3(0.62, 0.55, 0.44) : vec3(0.3, 0.36, 0.13), lit.mul(lit).mul(1.5).min(1)), snow = smoothstep(0.42, 0.56, up.add(tex.r.sub(0.5).mul(0.4))).mul(row > 1 ? 1 : 0);
      r.colorNode = Fn(() => mix(mix(rock, vec3(0.45, 0.52, 0.66).add(lit.mul(0.6)), snow), haze(positionWorld.normalize()), float(faded).add(smoothstep(0.4, 0, up).mul(1 - faded).mul(0.7))))();
      const o = new T.Mesh(ridge(dist, tall, seed, row), r); o.position.z = -dist; o.renderOrder = -5 - row; this.scene.add(o);
    });
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    // The boots go right above the button, and the top of the sheet right below the readouts.
    const half = Math.tan((FOV * Math.PI) / 360), low = Math.atan(half * (1 - (2 * this.clear.bottom) / h)), high = Math.atan(half * (1 - (2 * this.clear.top) / h));
    this.tilt = FEET + low;
    this.elevation = this.tilt + high;
  }
  private elevation = 0.7;

  /** Where in the world a place on the sheet is. */
  private place(x: number, y: number, away = 0, to = new T.Vector3()): T.Vector3 {
    const az = x / this.scale, el = LIFT + y / this.scale, far = NEAR + (FAR - NEAR) * smooth(4, 26, y) + away;
    return to.set(Math.sin(az) * Math.cos(el) * far, EYE + Math.sin(el) * far, -Math.cos(az) * Math.cos(el) * far);
  }
  private seenAt(v: T.Vector3): Point { v.project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** Where on the page a place on the sheet is. */
  toPage(x: number, y: number): Point { return this.seenAt(this.place(x, y)); }
  /** Where on the sheet a place on the page is. */
  toSky(px: number, py: number): Point {
    const v = new T.Vector3((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    return { x: Math.atan2(v.x, -v.z) * this.scale, y: (Math.asin(v.y) - LIFT) * this.scale };
  }
  /** Where on the page a diver's head is. */
  toHead(i: number): Point { const { x, z } = this.squad[i]; return this.seenAt(new T.Vector3(x, hill(x, z) + 1.95, z)); }
  /** Where on the page she is. */
  toJet(): Point { return this.seenAt(this.jet.position.clone()); }

  /** Where she is, and which way she goes. */
  private whereabouts(run: FlybyRun, at: T.Vector3, ahead: T.Vector3): void {
    const { plane: p } = run, k = 1 - run.behind, away = run.boomAt === null ? 0 : 15 * (run.time - run.boomAt) ** 1.2;
    if (k < 1) { // over your head, and then up in front of you
      const on = (s: number, to: T.Vector3) => { const q = 1 - s, end = this.place(0, 12); return to.set(-7, 26, 82).multiplyScalar(q * q * q).addScaledVector(new T.Vector3(-0.5, 7, 12), 3 * q * q * s).addScaledVector(new T.Vector3(0, 5.2, end.z + 4), 3 * q * s * s).addScaledVector(end, s * s * s); };
      on(k, at); on(Math.min(1, k + 0.01), ahead).sub(at).normalize(); if (!Number.isFinite(ahead.x) || ahead.lengthSq() < 0.5) ahead.copy(UP);
      return;
    }
    const e = 0.05; this.place(p.x, p.y, away, at); this.place(p.x + Math.cos(p.heading) * e, p.y + Math.sin(p.heading) * e, away * 1.004, ahead).sub(at).normalize();
  }

  update(run: FlybyRun, dt: number, still: boolean): void {
    if (run !== this.run) { this.run = run; this.seen = run.time; this.flown = []; this.puffs = []; this.flareFrom = []; this.up.set(0, 1, 0); this.leans.set(0, 1, 0); this.boomFrom.set(0, 0, 0); }
    this.scale = run.top / Math.max(0.3, this.elevation - LIFT - 0.05);
    sunward.value.copy(SUN);
    const t = run.time, since = Math.max(0, t - this.seen), { jet, camera, up } = this, { plane: p } = run; this.seen = t; this.flicker += dt;
    this.aim(run, still);

    // She leans into every turn, and otherwise shows the crowd a little of her back.
    const at = new T.Vector3(), way = new T.Vector3(), was = this.flown.at(-1);
    this.whereabouts(run, at, way);
    const left = new T.Vector3(-Math.sin(p.heading), Math.cos(p.heading), 0), pull = run.behind > 0 ? 0 : p.turning * p.speed, look = camera.position.clone().sub(at).normalize();
    const wish = UP.clone().multiplyScalar(16).addScaledVector(left, pull * 1.2).addScaledVector(look, run.behind > 0 ? 0 : 11);
    wish.addScaledVector(way, -wish.dot(way)); const sure = Math.min(1, wish.length() / 12); wish.normalize();
    up.addScaledVector(way, -up.dot(way)).normalize(); this.leans.lerp(wish, 1 - Math.exp(-since * 9 * sure)); up.lerp(this.leans, 1 - Math.exp(-since * 9)); // eased twice, so that the smoke from her wings has no steps in it
    if (up.lengthSq() < 0.02) up.copy(look); up.addScaledVector(way, -up.dot(way)).normalize();
    const top = up.clone().applyAxisAngle(way, run.rolled), side = way.clone().cross(top);
    jet.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(side, top, way.clone().negate())); jet.position.copy(at); jet.visible = !run.gone && !(run.told && t > run.boomAt! + 7);
    this.thrust.value = (0.55 + Math.min(1.1, p.speed / 48) + (run.boomAt !== null ? 1 : 0)) * (still ? 1 : 0.92 + 0.08 * Math.sin(this.flicker * 71)); this.flames.scale.z = 0.7 + 0.35 * this.thrust.value;
    jet.updateMatrixWorld();

    // Smoke comes out of her in three colors, as long as there is somebody to see it.
    if (since > 0 && !run.gone) {
      const off = run.finaleAt !== null && run.behind === 0 && run.boomAt === null && t < run.finaleAt + 1.6, much = (off ? smooth(0.5, 0, t - run.finaleAt!) : 1) * (run.behind > 0 ? 0 : run.finaleAt === null ? smooth(INTRO - 0.05, INTRO + 0.45, t) : 1) * (run.boomAt !== null ? smooth(2.4, 1.2, t - run.boomAt) : 1);
      const jump = !was || was.at.distanceTo(at) > 16 + since * 220, n = jump ? 1 : Math.max(1, Math.round(since * 60));
      // On a slow phone she comes a long way from one picture to the next, so the smoke bends the way she did.
      const long = jump ? 0 : was!.at.distanceTo(at), out = way.clone().multiplyScalar(long), into = jump ? out : new T.Vector3(0, 0, -long).applyQuaternion(was!.turn);
      const between = (k: number) => was!.at.clone().multiplyScalar(1 + k * k * (2 * k - 3)).addScaledVector(into, k * (1 - k) * (1 - k)).addScaledVector(at, k * k * (3 - 2 * k)).addScaledVector(out, k * k * (k - 1));
      for (let i = 1; i <= n; i++) { const k = i / n; this.flown.push({ at: jump ? at.clone() : between(k), turn: jump ? jet.quaternion.clone() : was!.turn.clone().slerp(jet.quaternion, k), time: t - since * (1 - k), much: jump ? 0 : much }); }
    }
    while (this.flown.length && t - this.flown[0].time > LIFE) this.flown.shift();
    const stale = run.begunAt === null ? 1 : 1 - 0.68 * smooth(0, 0.7, t - run.begunAt); // a new figure gets the sky
    this.trails.forEach((band, i) => {
      const tip = TIPS[i], v = new T.Vector3();
      band.lay(this.flown.map((f) => { v.copy(tip).multiplyScalar(SIZE).applyQuaternion(f.turn).add(f.at); const age = t - f.time; return [v.x + age * 0.35, v.y + age * 0.12, v.z, age, f.much * smooth(0, 0.05, age) * (f.time < run.begunAt! ? stale : 1)]; }), camera.position, (age) => (i === 1 ? 0.34 : 0.2) + 0.95 * (1 - Math.exp(-age * 0.8)), Math.floor((this.flown[0]?.time ?? 0) * 60) * 0.4);
    });

    this.poseShow(run, t, at);
    this.poseGround(run, t, at, way, since, still);
    this.poseSquad(run, t, at, still);
  }

  /** The big finish: a ring of cloud, and then the flares. */
  private poseShow(run: FlybyRun, t: number, at: T.Vector3): void {
    const { ring, lights, camera } = this, right = new T.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), high = new T.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), since = run.boomAt === null ? 9 : t - run.boomAt;
    if (run.boomAt !== null && !this.boomFrom.lengthSq()) this.boomFrom.copy(at);
    ring.clear();
    const wide = 1.5 + 14 * (1 - Math.exp(-since * 3)), much = 0.8 * smooth(0, 0.06, since) * smooth(3.2, 0.4, since);
    if (much > 0) for (let i = 0; i < HEAPS; i++) { const a = (i / HEAPS) * Math.PI * 2, far = wide * (1 + 0.07 * Math.sin(i * 5.3)); ring.add(new T.Vector3(this.boomFrom.x + Math.cos(a) * far, this.boomFrom.y + Math.sin(a) * far * 0.3 + 0.4 * Math.sin(i * 2.9), this.boomFrom.z - Math.sin(a) * far * 0.9), 1.1 + 2.5 * (1 - Math.exp(-since * 1.5)), much, (i * 0.37) % 1, right, high); }
    ring.done();
    lights.clear();
    this.flares.forEach((band, i) => {
      const from = run.flares[i];
      if (from === undefined) { band.mesh.visible = false; return; }
      this.flareFrom[i] ??= at.clone();
      const age = t - from, burn = 3.1, pair = Math.floor(i / 2), a = (i % 2 ? 1 : -1) * (0.42 + 0.31 * ((pair * 2) % 5)), v = [Math.sin(a) * 30, 7 + Math.cos(a) * 13], k = 1.25, now = Math.min(age, burn);
      const spot = (s: number): number[] => { const g = (1 - Math.exp(-k * s)) / k, o = this.flareFrom[i]; return [o.x + v[0] * g, o.y + v[1] * g - 3.4 * s * s + 1.1 * s, o.z + 6 * g, age - s, smooth(0, 0.12, s)]; };
      band.lay(Array.from({ length: 26 }, (_, j) => spot((now * j) / 25)), camera.position, (old) => 0.22 + 0.62 * (1 - Math.exp(-old * 0.9)), i * 31);
      if (age < burn) lights.add(new T.Vector3().fromArray(spot(now)), 4.4 * (0.86 + 0.14 * Math.sin(age * 57 + i)) * smooth(burn, burn - 0.7, age), 1, i, right, high);
    });
    lights.done();
  }

  /** The beacon, her shadow, and what she blows off the ground. */
  private poseGround(run: FlybyRun, t: number, at: T.Vector3, way: T.Vector3, since: number, still: boolean): void {
    const { shade, dust, camera } = this, low = run.behind > 0 ? 0 : smooth(13, 5, run.plane.y) * +(run.finaleAt === null), k = at.y / SUN.y;
    this.beamUp.value = 1 - smooth(0.9, 1.7, t); this.beam.visible = this.beamUp.value > 0;
    shade.at.value.set(at.x - SUN.x * k, at.z - SUN.z * k); shade.way.value.set(way.x, way.z).normalize(); shade.much.value = low;
    if (low > 0.6 && since > 0 && (this.puffs.at(-1)?.born ?? -9) < t - 0.07) this.puffs.push({ at: new T.Vector3(at.x, 0.2, at.z), born: t, seed: (t * 7.3) % 1 });
    this.puffs = this.puffs.filter((q) => t - q.born < 2.2);
    const right = new T.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), high = new T.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), v = new T.Vector3();
    dust.clear();
    for (const q of this.puffs) { const age = t - q.born; dust.add(v.copy(q.at).add(new T.Vector3(age * 0.8, 0.3 + age * 0.9, age * 1.6)), 1 + 2.6 * (1 - Math.exp(-age * 1.6)), 0.5 * smooth(0, 0.12, age) * smooth(2.2, 0.5, age), q.seed, right, high); }
    dust.done();
    const over = run.behind > 0 && run.behind < 0.75 ? 1 : 0, storm = Math.max(low, over);
    this.gust.value += ((still ? 0.6 : 0.8 + 3.4 * storm) - this.gust.value) * Math.min(1, since * (storm ? 7 : 1.6)); this.wind.value += since * (still ? 0 : 1 + 2.4 * storm);
  }

  private poseSquad(run: FlybyRun, t: number, at: T.Vector3, still: boolean): void {
    const { last, request } = run, since = last ? t - last.at : 9, low = run.finaleAt === null && run.behind === 0 ? smooth(LOW_AT, 5, run.plane.y) * smooth(16, 7, Math.abs(run.plane.x)) : 0, over = run.behind > 0.25 && run.behind < 0.72 ? 1 : 0, duck = still ? 0 : Math.max(low, over * 0.8);
    this.ducked += (duck - this.ducked) * (still ? 1 : 0.22);
    for (const { who, x, z, turn, id } of this.squad) {
      const beat = t + id * 0.37, clock = still ? 0 : beat, glad = last && !last.again && since < 1.5 && since > id * 0.07 && (last.gain > 9 || (id + run.done.length) % 2 === 0), end = run.boomAt !== null && t > run.boomAt + 0.35 + id * 0.09;
      const seen = run.gone ? 0 : 1 - smooth(0.2, 0.7, run.behind), dx = at.x - x, dz = at.z - z, yaw = Math.atan2(-dx, -dz) * seen, pitch = seen ? Math.atan2(at.y - 1.7, Math.hypot(dx, dz)) * seen + 0.2 * (1 - seen) : 0.12;
      who.body.position.y = hill(x, z); who.body.rotation.y = turn + yaw * 0.45;
      if (end) who.hail(still ? 1 : smooth(0, 0.22, t - run.boomAt! - 0.35 - id * 0.09));
      else if (this.ducked > 0.12) who.windUp(0.6 * this.ducked, 0.2 * this.ducked, clock);
      else if (glad && !still && (id * 3 + run.done.length) % 4 === 0) who.watch(clock * 1.2, 0, smooth(0, 0.2, since - id * 0.07)); // one of them only waves
      else if (glad || (run.told && !run.showers)) who.cheer(clock * 0.95 + (still ? 0.26 : 0), 2.6);
      else who.watch(clock, smooth(0.35, 0.8, Math.sin(beat * 0.55 + id * 2.1)), request?.diver === id ? smooth(0, 0.25, t - request.at) : 0);
      const nod = this.ducked > 0.12 && !end ? 0.25 : 1;
      who.head.rotation.x = Math.min(0.85, pitch * 0.9) * nod + (1 - nod) * 0.5; who.head.rotation.y = yaw * 0.5;
    }
    this.bots.pose((o) => {
      const walked = Math.min(t, 2.4 + 0.25 * o.k), step = still || t > walked ? 0 : t * 5 + o.k * 2, gaze = smooth(0, 0.8, t - walked), hop = glad(o.k) && !still ? Math.abs(Math.sin(t * 8 + o.k)) : 0, yaw = Math.atan2(at.x - o.x, -(at.z - o.z));
      return { lean: -0.12 * gaze - 0.3 * gaze * smooth(6, 40, run.plane.y) + 0.35 * this.ducked, turn: gaze * Math.max(-0.5, Math.min(0.5, yaw * 0.6)), rock: 0.06 * Math.sin(step) + (still ? 0 : 0.03 * Math.sin(t * 1.5 + o.k * 2) * gaze), step, ahead: walked * 0.8, up: 0.3 * hop - 0.25 * this.ducked };
    });
    function glad(k: number): boolean { return !!last && !last.again && since < 1.3 && since > 0.25 + k * 0.1 && (k + run.done.length) % 3 !== 0; } // not that they would ever admit it
  }
  private ducked = 0;

  private aim(run: FlybyRun, still: boolean): void {
    const t = run.time, low = run.behind === 0 && run.finaleAt === null ? smooth(9, 4, run.plane.y) * smooth(22, 4, Math.abs(run.plane.x)) : 0, near = run.behind > 0 ? Math.max(0, 1 - Math.abs(run.behind - 0.5) * 3) : 0, boom = run.boomAt === null ? 0 : Math.exp(-(t - run.boomAt) * 3.4), shake = still ? 0 : 0.007 * low + 0.011 * near + 0.013 * boom;
    for (const [c, a] of [[this.camera, this.size.w / this.size.h], [this.monitorCamera, 0.82 / 0.56]] as const) {
      c.aspect = a; c.updateProjectionMatrix();
      c.position.set(0, EYE, 0); c.rotation.set(this.tilt + shake * Math.sin(t * 83), shake * Math.sin(t * 71), shake * 0.6 * Math.sin(t * 59)); c.updateMatrixWorld();
    }
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    const line = [[0, 20, -50, 0.1, 1], [3, 22, -50, 0, 1]], v = new T.Vector3(0, 3, -30), x = new T.Vector3(1, 0, 0);
    for (const b of [...this.trails, ...this.flares]) b.lay(line, this.camera.position, () => 1);
    for (const q of [this.lights, this.dust, this.ring]) { q.clear(); q.add(v, 0.1, 0.1, 0.3, x, UP); q.done(); }
    for (const o of [this.beam, this.jet]) o.visible = true;
    this.run = null;
  }
}
const LOW_AT = 9.5;
const HEAPS = 40; // of cloud in the ring where she breaks through
