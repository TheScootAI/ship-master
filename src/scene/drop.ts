import * as T from 'three/webgpu';
import { Fn, cameraPosition, float, instanceColor, mix, normalWorld, positionGeometry, positionLocal, positionView, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../game/rng';
import { LANDING, launchOrder } from '../game/squad';
import { SLOTS, destroyer } from './destroyer';
import { EMPTY, SUN_SHIP, TURN, alt, clock, deck, dim, empty, fiery, fires, gone, heavens, jetGlow, named, nebula, noise, paintWorld, plated, shine, shipPaint, sun, world } from './heavens';
import { Comet, HINGE, brake, lid, podShape } from './hellpod';
import { bar, block, join, tube, type Skin } from './pelican';
import { LOOKS, smooth } from './planet';
import { cumuli } from './skytex';

type Float = T.Node<'float'>;
type Vec2 = T.Node<'vec2'>;
type Vec3 = T.Node<'vec3'>;
const lerp = T.MathUtils.lerp;

/**
 * The squad goes down: four hellpods leave the ship, burn through the sky,
 * brake, and hit the ground. Shot for shot after the drop in Helldivers 2.
 * Everything here lights itself, so the shots can share one scene.
 */

/** When each shot starts, in seconds. The first, `0`, is still on the bridge. */
export const SHOTS = { ship: 1.9, burn: 4.75, brake: 9.4, fins: 10.9, hit: 12.9, dark: 13.7, end: 14.1 };
/** When each of the four pods leaves the ship. */
export const LEAVES = [2.7, 2.9, 3.07, 3.3];

// The landing zone.
const SIZE = 1700, INNER = 190;
const craters = (() => { const r = new Rng(404); return [...[[48, -96, 40], [-88, 34, 52], [-58, -54, 20], [40, 74, 26], [86, 10, 17], [-22, 118, 34], [14, 34, 6], [-17, -22, 8], [21, -31, 9], [-30, 8, 5], [96, -190, 60], [-120, -170, 48], [120, 150, 55]].map(([x, z, r]) => ({ x, z, r })), ...Array.from({ length: 74 }, (_, i) => { const big = i < 9, a = r.next() * 6.283, far = big ? 90 + r.next() * 500 : 16 + r.next() ** 1.4 * 620; return { x: Math.cos(a) * far, z: Math.sin(a) * far, r: big ? 38 + r.next() * 60 : 3 + r.next() * 15 }; })]; })();
const wave = (() => { const r = new Rng(9), v = Array.from({ length: 7 }, (_, i) => { const a = r.next() * 6.283, p = r.next() * 6.283, k = 0.008 + i * 0.011 + r.next() * 0.004; return { x: Math.cos(a) * k, z: Math.sin(a) * k, p, high: 5 / (1 + i * 1.1) }; }); return (x: number, z: number) => { let h = 0; for (const w of v) h += Math.sin(x * w.x + z * w.z + w.p) * w.high; return h; }; })();
function heightAt(x: number, z: number): number {
  let h = wave(x, z);
  for (const c of craters) {
    const a = x - c.x, b = z - c.z, q = (a * a + b * b) / (c.r * c.r);
    if (q >= 3.61) continue;
    const d = Math.sqrt(q); h += c.r * (d < 1 ? 0.46 * d ** 3 - 0.3 : 0.16 * ((1.9 - d) / 0.9) ** 2);
  }
  return h;
}
const HOME = heightAt(0, 0);

/** A broken boulder: a ball with flat pieces split off it, all the way around, and rough on what is left. */
function boulder(seed: number, fine = 4): T.BufferGeometry {
  const r = new Rng(seed), g = mergeVertices(new T.IcosahedronGeometry(1, fine).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position, v = new T.Vector3(), cuts = Array.from({ length: 13 }, () => ({ n: new T.Vector3(r.next() - 0.5, (r.next() - 0.5) * 0.9, r.next() - 0.5).normalize(), d: 0.6 + r.next() * 0.28 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const { n, d } of cuts) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over * 0.96); }
    const k = 1 + 0.035 * Math.sin(v.x * 11 + v.z * 7 + seed) * Math.sin(v.y * 13 + v.x * 5) + 0.018 * Math.sin(v.y * 31 + v.z * 19);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** The ground from straight above, in the planet's colors, with the pods' fire on it. */
const flare = { power: uniform(0), near: uniform(0) };
const DUSK = new T.Vector3(-0.8, 0.4, -0.5).normalize();
const soil = (shade: T.Texture, stone = false) => Fn(() => {
  const at = positionWorld.xz, turn = (c: number, s: number) => vec2(at.x.mul(c).sub(at.y.mul(s)), at.x.mul(s).add(at.y.mul(c)));
  const wide = noise(turn(0.8, 0.6).div(530)), mid = noise(turn(0.28, 0.96).div(131)), fine = noise(turn(0.96, -0.28).div(29)), grit = noise(turn(0.6, -0.8).div(6.7)), dirt = noise(at.div(1.7)), sand = noise(turn(0.8, -0.6).div(0.47));
  const dry = smoothstep(0.4, 0.62, wide.r.mul(0.5).add(mid.g.mul(0.3)).add(fine.r.mul(0.2)));
  const lumps = mid.b.sub(0.5).mul(1.2).add(fine.b.sub(0.5).mul(1.3)).add(grit.b.sub(0.5).mul(1.4)).add(dirt.b.sub(0.5).mul(1.2)).add(sand.b.sub(0.5).mul(1.1)).add(1).clamp(0.12, 2.2), open = smoothstep(INNER / 2, INNER / 2 - 12, at.x.abs().max(at.y.abs()));
  const key = normalWorld.dot(vec3(DUSK.x, DUSK.y, DUSK.z)).max(0), steep = smoothstep(0.05, 0.3, normalWorld.y.oneMinus());
  const base = mix(mix(world.low, world.high, dry), world.high.mul(0.6).add(0.05), steep).mul(grit.r.mul(0.5).add(fine.g.mul(0.4)).add(dirt.g.mul(0.35)).add(0.33)).mul(dim);
  // What the low sun leaves in the dark: hollows, and long shadows behind the stones. A stone is darkest where it stands on the ground, and has layers in it.
  const lee = mix(float(1), texture(shade, at.div(INNER).add(0.5)).r, open), foot = stone ? smoothstep(-0.75, 0.25, positionGeometry.y).mul(0.75).add(0.25).mul(noise(vec2(positionGeometry.y.mul(0.9).add(positionGeometry.x.mul(0.12)), 0.3)).g.mul(0.9).add(0.55)) : lee.mul(0.45).add(0.55);
  const lava = world.low.mul(world.lava).mul(smoothstep(0.42, 0.34, mid.g.mul(0.6).add(fine.r.mul(0.4)))).mul(3);
  const off = at.length(), hot = vec3(2.6, 0.72, 0.11).mul(flare.power).div(off.mul(off).mul(0.035).add(1)).mul(flare.near);
  const lit = base.mul(vec3(2.5, 1.95, 1.4).mul(key).mul(lumps).mul(stone ? float(1) : lee).add(world.air.mul(lumps.mul(0.3).add(0.1)).mul(foot)).add(0.02).add(hot.mul(lumps).mul(foot))).add(lava);
  return vec4(mix(lit, world.air.mul(0.2).add(0.006), positionView.length().mul(-0.00135).exp().oneMinus()), 1);
})();

/** Smoke that streams up past a falling pod and the light of its flames in it, from the middle of a round card: gusts of every width and length, never two alike. */
function rays(seed: number, brake: T.UniformNode<'float', number>): T.MeshBasicNodeMaterial {
  const m = fiery(new T.MeshBasicNodeMaterial());
  m.fragmentNode = Fn(() => {
    const q = uv().sub(0.5).mul(2), r = q.length(), way = q.div(r.max(0.001)), run = clock.mul(0.9);
    // Streaks lie along the way out: noise that is stretched a lot from the middle outward, and hardly turns.
    const gust = noise(way.mul(0.21).add(seed).add(clock.mul(0.03))).r, wide = noise(way.mul(0.52).add(vec2(r.mul(0.16).sub(run.mul(0.22)), seed))).g, thin = noise(way.mul(1.35).add(vec2(seed * 3, r.mul(0.3).sub(run.mul(0.5))))).r, curl = noise(way.mul(0.8).add(vec2(seed, r.mul(0.7).sub(run.mul(0.6))))).g;
    const long = gust.sub(0.3).mul(3.2).clamp(0.25, 1.7), body = wide.mul(0.55).add(thin.mul(0.25)).add(curl.mul(0.4)), shaft = smoothstep(0.44, 0.86, body).mul(r.div(long).mul(-2.7).exp()).mul(smoothstep(1, 0.45, r)), core = r.mul(-7.5).exp();
    const orange = vec3(1.05, 0.38, 0.055).mul(shaft.mul(1.3).add(core.mul(1.4))), smoke = mix(vec3(0.75, 0.29, 0.07), world.high.mul(dim).mul(0.55).add(world.air.mul(0.28)).add(0.045), smoothstep(0.05, 0.5, r)).mul(shaft).mul(curl.mul(1.1).add(0.35));
    return vec4(mix(orange.mul(1.2), orange.mul(0.42).add(smoke.mul(1.7)), brake), shaft.mul(mix(float(0.2), float(0.6), brake)).clamp(0, 0.8));
  })();
  return m;
}
/** The flash and thrown fire of a pod that hits the ground. */
function burst(seed: number, power: T.UniformNode<'float', number>): T.MeshBasicNodeMaterial {
  const m = fiery(new T.MeshBasicNodeMaterial());
  m.fragmentNode = Fn(() => {
    const q = uv().sub(0.5).mul(2), r = q.length(), n = noise(q.mul(0.8).add(seed)).r.mul(0.6).add(noise(q.mul(2.1).add(seed)).g.mul(0.4)), f = smoothstep(0.75, 0.05, r.add(n.oneMinus().mul(0.5)).add(power.oneMinus().mul(0.25)));
    return vec4(mix(vec3(1.4, 0.3, 0.03), vec3(4, 2.4, 1), f.mul(power)).mul(f).mul(power), f.mul(power).mul(0.6));
  })();
  return m;
}
/** A jet of flame along +y of its card. */
function jet(seed: number, power: T.UniformNode<'float', number>): T.MeshBasicNodeMaterial {
  const m = fiery(new T.MeshBasicNodeMaterial());
  m.fragmentNode = Fn(() => {
    const x = uv().x.mul(2).sub(1), y = uv().y, n = noise(vec2(x.mul(0.2).add(seed), y.mul(0.22).sub(clock.mul(2.3)))).r.sub(0.5), w = y.oneMinus().pow(0.7).mul(0.62).mul(smoothstep(-0.12, 0.16, y)).add(0.02);
    const f = smoothstep(1, 0.1, x.add(n.mul(y).mul(1.2)).abs().div(w)).mul(y.oneMinus()).mul(smoothstep(0, 0.05, y)).mul(n.mul(1.6).add(1));
    return vec4(mix(vec3(2.2, 0.62, 0.1), vec3(4, 2.9, 1.5), f.pow(1.5)).mul(f).mul(power), f.mul(0.3).mul(power));
  })();
  return m;
}
/** What a pod blows up from the ground, seen from above: `blow` is the dust that its jets chase over the ground, and `front` how far the wall of dust from its blow has come, in meters from the middle. Lit by the low sun on one side, and by the fire in the middle. */
const wash = { blow: uniform(0), front: uniform(0), run: uniform(0), fire: uniform(0), thin: uniform(1) }, WASH = 17;
function skirt(depthTest: boolean): T.MeshBasicNodeMaterial {
  const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest });
  m.fragmentNode = Fn(() => {
    const q = positionLocal.xz, side = vec2(DUSK.x, DUSK.z).normalize(), a = wash.run.fract(), b = wash.run.add(0.5).fract(), turnA = wash.run.floor().mul(0.37), turnB = wash.run.add(0.5).floor().mul(0.37).add(0.19), much = a.sub(0.5).abs().mul(2);
    // It flows outward: the same lumps grow from the middle, twice, and each pair fades out before it starts again.
    const lumps = (at: Vec2) => { const n = (k: Float, turn: Float) => { const g = at.div(k.mul(1.1).add(0.7)); return noise(g.div(21).add(turn)).r.mul(0.5).add(noise(g.div(8.3).add(turn)).g.mul(0.32)).add(noise(g.div(2.9).add(turn)).r.mul(0.18)); }; return mix(n(a, turnA), n(b, turnB), much); };
    const thick = (at: Vec2) => {
      const r = at.length(), n = lumps(at).sub(0.5), torn = r.add(n.mul(9)), wall = smoothstep(wash.front, wash.front.mul(0.55), torn).mul(smoothstep(-0.1, 0.75, torn.div(wash.front.max(0.1))).mul(0.6).add(0.4)).mul(wash.thin);
      return smoothstep(-0.16, 0.3, n).mul(smoothstep(0.4, 2.6, r)).mul(smoothstep(11, 3.5, r.add(n.mul(8)))).mul(wash.blow).mul(0.62).add(wall.mul(n.mul(1.6).add(0.95).max(0)));
    };
    const here = thick(q), sunward = thick(q.add(side.mul(0.9))), inward = thick(q.sub(q.normalize().mul(0.8))), r = q.length();
    const dust = mix(world.high, world.low, 0.3).mul(0.55).add(vec3(0.1, 0.068, 0.042)), lit = here.sub(sunward).mul(2.2).add(0.42).clamp(0.05, 1.7), glow = here.sub(inward).mul(2).add(0.55).clamp(0.06, 1.6);
    const c = dust.mul(vec3(2.3, 1.75, 1.25).mul(lit).mul(dim).add(world.air.mul(0.3)).add(vec3(4.2, 1.35, 0.26).mul(wash.fire).mul(glow).mul(r.mul(-0.26).exp())));
    return vec4(c, here.clamp(0, 0.96).mul(smoothstep(WASH, WASH * 0.75, r)));
  })();
  return m;
}
/** A rag of cloud or dust on a flat card. `much` is its own opacity. */
function rag(seed: number, color: Vec3, much: Float): T.MeshBasicNodeMaterial {
  const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide });
  m.fragmentNode = Fn(() => {
    const q = uv().sub(0.5), n = noise(q.mul(0.62).add(seed)).r.mul(0.6).add(noise(q.mul(1.7).add(seed * 2)).g.mul(0.4));
    const a = smoothstep(0.5, 0.05, q.length().add(n.oneMinus().mul(0.42)).sub(0.1));
    return vec4(color.mul(n.mul(0.9).add(0.55)), a.mul(much).clamp(0, 1));
  })();
  return m;
}

/** What the sun does to cloud in the place you look: how much of it comes straight through toward you. */
const beyond = () => positionWorld.sub(cameraPosition).normalize().dot(sun).clamp(-1, 1).acos();
/** A bank of cumulus far off, from a picture that knows its light: warm where the sun hits it, blue in the shade, and a burning edge where the sun stands behind it. */
function bank(map: T.Texture, i: number): T.MeshBasicNodeMaterial {
  const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide });
  m.fragmentNode = Fn(() => {
    const at = vec2(uv().x, uv().y.oneMinus()), curl = noise(at.mul(vec2(9, 4.5)).add(i * 0.37)).rg.sub(0.5).mul(0.011).add(noise(at.mul(vec2(26, 13)).sub(clock.mul(0.004))).rg.sub(0.5).mul(0.004)), q = texture(map, at.add(curl)), fray = noise(at.mul(vec2(34, 17)).add(i)).r;
    const away = beyond(), near = away.mul(-2.6).exp(), key = smoothstep(0.42, 0.95, q.r).pow(1.25), silver = q.g.pow(1.55);
    const shade = mix(world.air, world.cloud, 0.45).mul(q.b.pow(1.8).mul(0.46).add(0.045)), white = mix(world.cloud, mix(vec3(1, 0.88, 0.72), vec3(1.2, 0.76, 0.42), near.mul(1.2).min(1)), 0.74); // gold on the side of the low sun
    const lit = shade.add(white.mul(key).mul(0.8)).add(white.mul(silver).mul(near.mul(2.3).add(0.35))).add(vec3(4.6, 3.3, 1.9).mul(silver.pow(2.2)).mul(near.pow(4))), far = mix(world.air.mul(0.75).add(0.12), vec3(1.3, 1.02, 0.7), near.pow(1.5).mul(0.7));
    const thick = smoothstep(0.1, 0.62, q.a.sub(fray.mul(0.17).mul(q.a.oneMinus().add(0.25))));
    return vec4(mix(lit, far, Math.max(0.03, 0.2 - i * 0.06)), thick.mul(deck.mul(1.6).min(1)));
  })();
  return m;
}
/** Cloud right in front of you, which you fall through: a torn lump, thinner toward its rim, lit by how much of it lies between you and the sun. */
function vapor(seed: number, much: Float): T.MeshBasicNodeMaterial {
  const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide });
  m.fragmentNode = Fn(() => {
    const thick = (q: Vec2) => { const n = noise(q.mul(0.5).add(seed)).r.mul(0.5).add(noise(q.mul(1.4).add(seed * 2)).g.mul(0.32)).add(noise(q.mul(4.3).add(seed * 3)).r.mul(0.18)); return smoothstep(0.52, 0.02, q.length().add(n.oneMinus().mul(0.86)).sub(0.32)); };
    const q = uv().sub(0.5), here = thick(q), toward = thick(q.add(vec2(0.035, 0.05))), near = beyond().mul(-2.2).exp(), open = toward.mul(-1.9).exp();
    const white = mix(world.cloud, mix(vec3(1, 0.86, 0.68), vec3(1.2, 0.74, 0.38), near), 0.72), c = mix(world.air, world.cloud, 0.4).mul(0.26).add(white.mul(open.mul(near.mul(1.05).add(0.3)))).add(here.sub(toward).mul(0.8).max(0).mul(white));
    return vec4(c, here.mul(much).clamp(0, 1));
  })();
  return m;
}

const COLORS = ['#ff4a54', '#52a0ff', '#5cd65c', '#be68ff'];
function tagSprite(i: number): T.Sprite {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, name = LANDING[i].id, color = COLORS[i];
  c.width = 96; c.height = 56;
  g.fillStyle = '#0a0b0c'; g.fillRect(3, 3, 90, 50); g.fillStyle = color; g.globalAlpha = 0.34; g.fillRect(3, 3, 90, 50); g.globalAlpha = 1; g.fillRect(3, 3, 9, 50); g.strokeStyle = color; g.lineWidth = 3; g.strokeRect(3, 3, 90, 50);
  g.fillStyle = '#fff'; g.font = '700 38px Console, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 52, 30);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteNodeMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  s.renderOrder = 20;
  return s;
}

interface Faller { group: T.Group; brakes: T.Group[]; at: T.Vector3; /** How far below you it falls. */ ahead: number; hit: number | null; ray: T.Mesh; flash: T.UniformNode<'float', number>; label: T.Sprite }

/** Banks of cloud: how far to the side and off they stand, how wide they are (turned around if that is negative), how high they reach at the end, and which picture they are. All in shares of the distance. */
const BANKS: [x: number, far: number, wide: number, top: number, sheet: number][] = [[-0.12, 1100, 1.05, 0.1, 1], [0.5, 1000, -0.95, 0.2, 0], [-0.42, 800, 0.8, 0.16, 2], [0.3, 640, -0.95, 0.02, 1], [-0.2, 480, 1.15, -0.1, 2], [0.34, 340, -1.3, -0.17, 3]];
/** Lumps of cloud on the way: to which side, how far off, how fast they go by, when they start, and how thick they are. */
const PUFFS: [x: number, z: number, speed: number, from: number, thick: number][] = [[0.6, -34, 0.5, 0.2, 0.75], [-0.7, -28, 0.62, 0.72, 0.75], [0.3, -20, 0.8, 0.45, 0.6], [-0.5, -13.5, 1.05, 0.1, 0.62], [0.75, -7.6, 1.5, 0.55, 0.5], [-0.8, -6, 1.8, 0.05, 0.42]];

export class Drop {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(55, 1, 0.1, 4000);
  /** For the picture as a whole: how black it is, and how white. */
  readonly black = uniform(0);
  readonly white = uniform(0);
  private dome = new T.Mesh(new T.SphereGeometry(3000, 48, 32), new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, depthTest: false }));
  private ship = new T.Group();
  private burn = new T.Group();
  private land = new T.Group();
  private hull!: T.Mesh;
  private wing!: T.Mesh;
  private falling: Comet[] = [];
  private order = launchOrder(); // the page shows this only once
  private dust: T.Mesh[] = [];
  private shade: T.Texture | null = null;
  private comets: Comet[] = [];
  private banks: T.Mesh[] = [];
  private mist: { mesh: T.Mesh; much: T.UniformNode<'float', number> }[] = [];
  private fallers: Faller[] = [];
  private brake = uniform(0);
  private power = uniform(0);
  private rags: { mesh: T.Mesh; y: number; much: T.UniformNode<'float', number> }[] = [];
  private clods!: T.InstancedMesh;
  private ways: T.Vector3[] = [];
  private bolts!: T.InstancedMesh;
  private shots: { at: T.Vector3; way: T.Vector3; from: number }[] = [];
  private disc = uniform(0);

  constructor() {
    (this.dome.material as T.MeshBasicNodeMaterial).fragmentNode = Fn(() => {
      const d = positionLocal.normalize(), away = d.dot(sun).clamp(-1, 1).acos(), right = sun.cross(vec3(0, 1, 0)).normalize(), u = d.dot(right), v = d.dot(right.cross(sun)), out = vec2(u, v).div(away.max(0.0001));
      // A small disc, far too bright, and what a lens makes of it: a tight corona, six thin spikes and many faint ones. Down in the air it is a wide soft glare instead.
      const spike = (c: number, si: number, long: number) => u.mul(si).sub(v.mul(c)).abs().mul(-190).div(away.mul(5).add(1)).exp().mul(u.mul(c).add(v.mul(si)).abs().mul(-long).exp());
      const lens = spike(0.94, 0.34, 8).add(spike(-0.18, 0.98, 11).mul(0.8)).add(spike(0.77, -0.64, 13).mul(0.7)).mul(0.85).add(noise(out.mul(0.45).add(0.2)).r.sub(0.32).max(0).mul(away.mul(-17).exp()).mul(1.5)), corona = float(0.0005).div(away.mul(away).add(0.0003)).mul(smoothstep(0.7, 0.1, away));
      const glare = smoothstep(0.0155, 0.012, away).mul(26).add(corona.mul(0.85)).add(away.mul(-7).exp().mul(deck.mul(0.62).add(0.05))).add(lens.mul(0.72).mul(deck.mul(0.85).oneMinus()));
      return vec4(heavens().add(mix(world.air, vec3(1, 0.95, 0.87), 0.8).mul(glare).mul(this.disc)), 1);
    })();
    this.dome.renderOrder = -10; this.dome.frustumCulled = false;
    this.scene.add(this.dome, this.ship, this.burn, this.land);
    this.look(null);
    this.buildShip(); this.buildBurn(); this.buildLand();
  }

  look(biome: string | null): void {
    empty.value.copy(EMPTY);
    paintWorld(LOOKS[biome ?? 'tundra'] ?? LOOKS.tundra);
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 55 : 38;
    this.camera.updateProjectionMatrix();
  }

  /** Everything at once, so that all of it is ready to be drawn. */
  showEverything(): void { this.update(SHOTS.burn + 1); this.ship.visible = this.burn.visible = this.land.visible = this.dome.visible = true; for (const g of [this.ship, this.burn, this.land]) g.traverse((o) => { o.frustumCulled = false; }); }

  dispose(): void {
    for (const t of [this.shade, ...cumuli]) t?.dispose(); // they go back to the graphics chip when somebody drops again
    this.scene.traverse((o) => {
      if (!(o instanceof T.Mesh || o instanceof T.Sprite)) return;
      if (o instanceof T.Mesh) o.geometry.dispose();
      (o.material as T.Material & { map?: T.Texture }).map?.dispose(); (o.material as T.Material).dispose();
    });
  }

  private buildShip(): void {
    const paint = new T.MeshBasicNodeMaterial(), g = destroyer();
    paint.fragmentNode = shipPaint(SUN_SHIP, TURN); // the wingman is turned nearly the same way
    this.hull = new T.Mesh(g, paint); this.wing = new T.Mesh(g, paint);
    const exhaust = fiery(new T.MeshBasicNodeMaterial());
    exhaust.fragmentNode = shine();
    const glow = jetGlow();
    const sign = named(SUN_SHIP);
    for (const s of [this.hull, this.wing]) { s.rotation.order = 'YXZ'; s.add(new T.Mesh(glow, exhaust), sign()); this.ship.add(s); }
    const g2 = podShape();
    this.falling = SLOTS.map((_, i) => new Comet(i + 11, g2, 30));
    for (const f of this.falling) this.ship.add(f.group);
  }

  private buildBurn(): void {
    const g = podShape();
    this.comets = [0, 1, 2, 3].map((i) => new Comet(i + 1, g, 22));
    for (const c of this.comets) this.burn.add(c.group);
    const sheets = [0, 1, 2, 3].map((i) => bank(cumuli[i % 2], i));
    BANKS.forEach(([, , , , sheet], i) => {
      const b = new T.Mesh(new T.PlaneGeometry(1, 0.5).translate(0, -0.25, 0), sheets[sheet]);
      b.renderOrder = -20 + i; b.frustumCulled = false;
      this.banks.push(b); this.burn.add(b);
    });
    PUFFS.forEach(([, z], i) => { // cloud that streams up past the camera, in front of the pods and behind them
      const much = uniform(0), mesh = new T.Mesh(new T.PlaneGeometry(26, 26), vapor(i * 0.23 + 0.1, much));
      mesh.renderOrder = z > -9 ? 8 : -2; mesh.frustumCulled = false;
      this.mist.push({ mesh, much }); this.burn.add(mesh);
    });
  }

  private buildLand(): void {
    const dirt = new T.MeshBasicNodeMaterial(), { land } = this;
    // Shadows for the middle of the place, painted once: the hills first, and then behind every stone.
    const S = 512, paper = document.createElement('canvas'), pen = paper.getContext('2d')!, shade = new T.CanvasTexture(paper), px = S / INNER; paper.width = paper.height = S; shade.flipY = false; shade.generateMipmaps = true; this.shade = shade;
    const stone = new T.MeshBasicNodeMaterial(); dirt.fragmentNode = soil(shade); stone.fragmentNode = soil(shade, true);
    const patch = (size: number, n: number, sink: (d: number) => number) => {
      const g = new T.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, heightAt(x, z) - HOME - sink(Math.max(Math.abs(x), Math.abs(z)))); }
      g.computeVertexNormals();
      return g;
    };
    land.add(new T.Mesh(mergeGeometries([patch(SIZE, 170, (d) => (d < INNER / 2 - 11 ? 8 : 0)), patch(INNER, 130, (d) => 1.4 * smooth(INNER / 2 - 45, INNER / 2, d))])!, dirt));
    {
      const n = 96, cell = INNER / n, hills = Array.from({ length: (n + 1) ** 2 }, (_, i) => heightAt((i % (n + 1)) * cell - INNER / 2, Math.floor(i / (n + 1)) * cell - INNER / 2)), rise = DUSK.y / Math.hypot(DUSK.x, DUSK.z), wx = DUSK.x / Math.hypot(DUSK.x, DUSK.z), wz = DUSK.z / Math.hypot(DUSK.x, DUSK.z), small = document.createElement('canvas'), g = small.getContext('2d')!, d = new ImageData(n, n); small.width = small.height = n;
      for (let i = 0; i < n * n; i++) { const x = i % n, y = Math.floor(i / n), h = hills[y * (n + 1) + x]; let lit = 1; for (let k = 1.5; k < 26; k *= 1.22) { const a = Math.round(x + wx * k), b = Math.round(y + wz * k); if (a < 0 || b < 0 || a > n || b > n) break; lit = Math.min(lit, 1 - Math.max(0, Math.min(1, (hills[b * (n + 1) + a] - h - k * cell * rise) / (0.5 + k * 0.12)))); } d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = 30 + 225 * lit; d.data[i * 4 + 3] = 255; }
      g.putImageData(d, 0, 0); pen.imageSmoothingQuality = 'high'; pen.drawImage(small, 0, 0, S, S);
    }
    const behind = (x: number, z: number, s: number) => { // dark right behind the stone, and softer further off
      pen.save(); pen.translate((x + INNER / 2) * px, (z + INNER / 2) * px); pen.rotate(Math.atan2(-DUSK.z, -DUSK.x)); const long = s * 2.6 * px, wide = Math.max(1.2, s * 0.95 * px), q = pen.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, 'rgba(18,18,18,.95)'); q.addColorStop(0.55, 'rgba(18,18,18,.8)'); q.addColorStop(1, 'rgba(18,18,18,0)');
      pen.translate(long * 0.38, 0); pen.scale(long * 0.72, wide); pen.fillStyle = q; pen.beginPath(); pen.arc(0, 0, 1, 0, 7); pen.fill(); pen.restore();
    };
    // Boulders, and what the bots have put here.
    const r = new Rng(515), o = new T.Object3D();
    for (const kind of [0, 1, 2]) {
      const rock = new T.InstancedMesh(boulder(40 + kind), stone, 130); rock.frustumCulled = false;
      for (let i = 0; i < 130; i++) {
        const near = i % 5 > 2, a = r.next() * 6.283, far = 5.5 + r.next() ** 2.2 * 420, home = craters[6 + Math.floor(r.next() * 14)], x = near ? home.x + Math.cos(a) * home.r * (0.8 + r.next() * 0.9) : Math.cos(a) * far, z = near ? home.z + Math.sin(a) * home.r * (0.8 + r.next() * 0.9) : Math.sin(a) * far, off = Math.hypot(x, z); // many lie where a crater threw them
        const s = off < 4.5 ? 0 : (0.18 + r.next() ** 5 * 4.6) * (0.7 + off / 240) * (near ? 0.62 : 1);
        o.position.set(x, heightAt(x, z) - HOME - s * 0.22, z); o.rotation.set((r.next() - 0.5) * 0.7, r.next() * 6.283, (r.next() - 0.5) * 0.7); o.scale.set(s, s * (0.5 + r.next() * 0.45), s * (0.65 + r.next() * 0.6)); o.updateMatrix(); rock.setMatrixAt(i, o.matrix); if (s && Math.max(Math.abs(x), Math.abs(z)) < INNER / 2) behind(x, z, s);
      }
      land.add(rock);
    }
    const STEEL: Skin = [0.05, 0.048, 0.05, 0.4], RUST: Skin = [0.13, 0.06, 0.035, 0.2], EYE: Skin = [1, 0.05, 0.02, 4];
    const post = join([block(STEEL, [9, 4, 6], [0, 1.6, 0], { top: [0.8, 0.8], cut: 0.6 }), block(RUST, [6.4, 0.5, 4], [0, 3.8, 0]), block(STEEL, [3, 1.6, 3], [0.8, 4.6, 0], { top: [0.7, 0.7] }), block(EYE, [4.6, 0.14, 0.24], [0, 4.1, 1.5], { cut: 0 }), block(EYE, [0.24, 0.14, 2.6], [-2.6, 4.1, 0], { cut: 0 }), tube(STEEL, 0.9, 5, [5.6, 2.4, 1.4], 'y', 0.7, 8), tube(EYE, 0.45, 0.12, [5.6, 4.96, 1.4], 'y', 0.45, 8), bar(RUST, [-4, 0.4, 3.4], [6, 0.4, 5.4], 0.7), bar(STEEL, [0.8, 5.2, 0.4], [1.6, 5.6, 4.4], 0.4)]);
    const iron = new T.MeshBasicNodeMaterial();
    iron.fragmentNode = plated(DUSK, { size: 7 });
    for (const [x, z, turn, s] of [[-26, -34, 0.5, 1], [31, -17, 2.1, 0.8], [-19, 39, 4, 0.9], [70, 60, 1, 1.4], [-78, -92, 3, 1.5], [52, -118, 0.2, 1.6], [-120, 40, 2.6, 1.5], [16, 128, 5, 1.7], [140, -60, 4.2, 1.8]]) {
      const m = new T.Mesh(post, iron); m.position.set(x, heightAt(x, z) - HOME - 0.6, z); m.rotation.y = turn; m.scale.setScalar(s); land.add(m);
    }
    // The four of them, from above.
    const metal = new T.MeshBasicNodeMaterial(), top = lid(undefined, 'open'), blade = brake();
    metal.fragmentNode = plated(DUSK, { fire: this.power.mul(0.5).add(0.25), size: 1.9, bump: 0, calm: 0.7 });
    const spots: [number, number, number][] = [[0, 0, 0], [-6.1, 8.5, 26], [7.4, -7.5, 34], [-9.5, -19, 47]];
    spots.forEach(([x, z, ahead], i) => {
      const group = new T.Group(), brakes: T.Group[] = [];
      group.add(new T.Mesh(top, metal));
      HINGE.turns.forEach((way, k) => { // the brakes, shut and flush until they open, with the jets that slow it down in their ends
        const turn = new T.Group(), hinge = new T.Group(); turn.rotation.y = way; hinge.position.set(0, HINGE.y, HINGE.out); hinge.add(new T.Mesh(blade, metal));
        for (const x of [-0.26, 0.26]) { const f = new T.Mesh(new T.PlaneGeometry(0.62, 1.5).translate(0, 0.75, 0).rotateZ(Math.PI), jet(k * 0.3 + i + x, this.power)); f.position.set(x, -1.16, 0); f.renderOrder = 6; hinge.add(f); }
        turn.add(hinge); group.add(turn); brakes.push(hinge);
      });
      const ray = new T.Mesh(new T.PlaneGeometry(19, 19).rotateX(-Math.PI / 2), rays(i * 0.31, this.brake));
      ray.renderOrder = 4; group.add(ray);
      const flash = uniform(0), blast = new T.Mesh(new T.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), burst(i * 0.4, flash));
      blast.position.y = 0.6; blast.renderOrder = 5; (blast.material as T.Material).depthTest = false; group.add(blast);
      const label = tagSprite(i);
      label.scale.set(0.93, 0.54, 1); label.position.set(1.7, 0.6, -0.9); label.center.set(0, 0.5); group.add(label);
      group.rotation.y = i * 0.7;
      label.position.applyAxisAngle(new T.Vector3(0, 1, 0), -i * 0.7);
      land.add(group);
      this.fallers.push({ group, brakes, at: new T.Vector3(x, heightAt(x, z) - HOME, z), ahead, hit: null, ray, flash, label });
    });
    // Clouds on the way down, fire from the ground, and what flies up when you hit it.
    for (let i = 0; i < 11; i++) {
      const much = uniform(0), y = 40 + i * 46 + r.next() * 20, s = 60 + r.next() * 60, mesh = new T.Mesh(new T.PlaneGeometry(s, s).rotateX(-Math.PI / 2), rag(r.next(), world.air.mul(0.4).add(0.04).mul(dim.mul(0.6).add(0.4)), much)), a = r.next() * 6.283;
      mesh.position.set(Math.cos(a) * s * 0.36, y, Math.sin(a) * s * 0.36); mesh.renderOrder = 8;
      this.rags.push({ mesh, y, much }); land.add(mesh);
    }
    const red = new T.MeshBasicNodeMaterial(); red.fragmentNode = vec4(9, 0.8, 0.3, 1);
    this.bolts = new T.InstancedMesh(new T.BoxGeometry(0.16, 0.16, 5), red, 26); this.bolts.frustumCulled = false; land.add(this.bolts);
    for (let i = 0; i < 26; i++) { const a = r.next() * 6.283, far = 30 + r.next() * 110, at = new T.Vector3(Math.cos(a) * far, 2, Math.sin(a) * far), aim = new T.Vector3((r.next() - 0.5) * 34, 100 + r.next() * 90, (r.next() - 0.5) * 34); this.shots.push({ at, way: aim.sub(at).normalize(), from: 0.5 + r.next() * 2.7 }); }
    const clod = new T.MeshBasicNodeMaterial();
    clod.fragmentNode = Fn(() => vec4(world.high.mul(0.35).add(0.02).mul(normalWorld.dot(vec3(DUSK.x, DUSK.y, DUSK.z)).max(0).mul(2.4).add(0.3)).mul(vec3(1.5, 1, 0.62)).add(vec3(3, 0.9, 0.16).mul(instanceColor.r.mul(normalWorld.y.mul(-0.4).add(0.6)))), 1))();
    this.clods = new T.InstancedMesh(boulder(71, 1).scale(0.13, 0.09, 0.17), clod, 90); this.clods.frustumCulled = false; land.add(this.clods);
    for (let i = 0; i < 90; i++) { const a = r.next() * 6.283, out = 2 + r.next() * 7; this.ways.push(new T.Vector3(Math.cos(a) * out, 5 + r.next() * 15, Math.sin(a) * out)); this.clods.setColorAt(i, new T.Color(r.next() < 0.3 ? r.next() : 0, 0, 0)); }
    const over = new T.PlaneGeometry(WASH * 2, WASH * 2, 40, 40).rotateX(-Math.PI / 2), lie = over.attributes.position;
    for (let i = 0; i < lie.count; i++) lie.setY(i, heightAt(lie.getX(i), lie.getZ(i)) - HOME + 0.1); // it hugs the hills
    this.dust = [true, false].map((under) => { const d = new T.Mesh(over, skirt(under)); d.position.y = under ? 0.35 : 0.8; d.renderOrder = under ? 3 : 7; land.add(d); return d; }); // first it runs over the ground under the pod, and then the blow throws it over everything
  }

  /** The picture `t` seconds after the button. */
  update(t: number): void {
    clock.value = t;
    const shot = t < SHOTS.burn ? 'ship' : t < SHOTS.brake ? 'burn' : 'land', cam = this.camera;
    this.ship.visible = shot === 'ship'; this.burn.visible = shot === 'burn'; this.land.visible = shot === 'land'; this.dome.visible = shot !== 'land';
    this.white.value = 0;
    this.black.value = Math.max(smooth(SHOTS.brake - 0.2, SHOTS.brake, t) * smooth(SHOTS.brake + 0.45, SHOTS.brake + 0.05, t), smooth(SHOTS.dark - 0.35, SHOTS.dark, t));
    cam.rotation.order = 'YXZ'; cam.position.set(0, 0, 0); cam.rotation.set(0, 0, 0);
    if (shot === 'ship') this.pose(t - SHOTS.ship); else if (shot === 'burn') this.fly(t - SHOTS.burn, SHOTS.brake - SHOTS.burn); else this.fall(t);
    this.dome.position.copy(cam.position);
  }

  /** Outside, behind your ship. The pods drop out of it, and you look down after them. */
  private pose(t: number): void {
    alt.value = 0.13; nebula.value = 0.35; fires.value = 1; deck.value = 0; this.disc.value = 0; gone.value = 0.2 + t * 0.004;
    sun.value.set(SUN_SHIP.x, 0.25, SUN_SHIP.z).normalize();
    this.hull.position.set(-0.55 + t * 0.12, 2 + t * 0.03, -23); this.hull.rotation.copy(TURN);
    this.wing.position.set(9.6 + t * 0.05, 12.5, -62); this.wing.rotation.set(0.16, -0.9, -0.04);
    this.hull.updateMatrixWorld();
    const first = LEAVES[0] - SHOTS.ship, down = smooth(first + 0.12, first + 1.75, t);
    this.camera.rotation.set(-1.02 * down + 0.02, 0.01 * Math.sin(t * 1.3), -0.17 * down);
    this.falling.forEach((c, i) => {
      const s = t - (LEAVES[i] - SHOTS.ship), from = new T.Vector3(...SLOTS[this.order[i]]).applyMatrix4(this.hull.matrixWorld), away = Math.max(0, s);
      c.group.visible = s > 0;
      c.group.position.set(from.x, from.y - 0.2 - 13 * away - 6 * away * away, from.z); // straight down, each on its own line
      c.group.scale.setScalar(0.3); c.heat.value = smooth(0, 0.5, s);
      c.tail.scale.y = 0.15 + 0.85 * smooth(0, 0.9, s);
    });
  }

  /** Beside them on the way down, from black space into the clouds. */
  private fly(t: number, long: number): void {
    const k = t / long, sink = smooth(0.1, 0.8, k), cool = smooth(0.5, 0.86, k), land = this.camera.aspect > 1 ? 1 : 0;
    alt.value = lerp(0.1, 0.012, sink); nebula.value = 1 - sink; fires.value = 0; deck.value = smooth(0.35, 0.7, k); this.disc.value = 1; gone.value = 0.7 + t * 0.01;
    sun.value.set(0.16, 0.115, -1).normalize();
    const jolt = 0.0035 + 0.004 * cool;
    this.camera.rotation.set(lerp(0.52, -0.07, sink) + jolt * Math.sin(t * 43), jolt * Math.sin(t * 37 + 1), 0.02 * Math.sin(t * 0.7) + jolt * Math.sin(t * 51));
    this.camera.updateMatrixWorld();
    // From the camera, so they keep their place in the picture while the world turns up under them.
    const into = smooth(-0.1, 0.62, k), places: [number, number, number, number][] = [
      [lerp(0.1, 0.85, into), lerp(3.3, -1.5, into), -9.4, 0.4], [lerp(-1.9, -1.55, into) - land * 2, lerp(2.2, 1.5, into), -15.5, 1.7],
      [-3.9 - land * 5, lerp(-2.6, 0.2, into), -25, 3.1], [lerp(1.5, 2.2, into) - land * 2, lerp(7.5, 7.2, into), -33, 4.4],
    ];
    this.comets.forEach((c, i) => {
      const [x, y, z, p] = places[i], o = c.group;
      o.position.set(x + 0.05 * Math.sin(t * 1.9 + p), y + 0.09 * Math.sin(t * 1.3 + p * 2), z).applyMatrix4(this.camera.matrixWorld);
      o.quaternion.copy(this.camera.quaternion);
      o.rotateZ(0.23 - i * 0.012 + 0.008 * Math.sin(t * 5 + p));
      o.scale.setScalar(1.12);
      c.heat.value = lerp(1, 0.16, cool) + 0.04 * Math.sin(t * 17 + p);
      c.tail.scale.y = lerp(1, 0.6, cool);
    });
    // The clouds stand on the horizon and grow as you sink to them, the near ones faster.
    this.banks.forEach((b, i) => {
      const [x, far, wide, top] = BANKS[i], size = far * Math.abs(wide), up = smooth(0.25, 1.02, k);
      b.scale.set(Math.sign(wide) * size, size, 1);
      b.position.set(far * x + t * 0.6, far * lerp(-0.34, top, up), -far);
    });
    this.mist.forEach(({ mesh, much }, i) => {
      const [x, z, speed, from, thick] = PUFFS[i], go = (t * speed + from) % 1;
      mesh.position.set(x * -z * 0.3, lerp(-1.35, 1.35, go) * -z * 0.8, z).applyMatrix4(this.camera.matrixWorld);
      mesh.quaternion.copy(this.camera.quaternion); mesh.rotateZ(i * 1.7 + Math.floor(t * speed + from));
      mesh.scale.setScalar((-z / 20) * (1 + 0.25 * (i % 3)));
      much.value = Math.min(1, Math.sin(go * Math.PI) * 1.6) * smooth(0.52, 0.8, k) * thick * 0.72;
    });
    this.white.value = 0.12 * smooth(0.88, 1, k);
  }

  /** From above, straight down with them. */
  private fall(t: number): void {
    const cut = SHOTS.fins, s = t - SHOTS.brake, slow = Math.max(0, Math.min(1, (t - cut) / (SHOTS.hit - cut)));
    const high = t < cut ? lerp(620, 190, s / (cut - SHOTS.brake)) : 190 * ((1 - slow) ** 2 * 0.86 + (1 - slow) * 0.14), after = Math.max(0, t - SHOTS.hit);
    const brake = smooth(cut - 0.02, cut + 0.25, t), kick = Math.exp(-Math.max(0, t - cut) * 5) * brake;
    this.brake.value = brake; this.power.value = brake * (1 + 0.5 * kick) * (after ? Math.max(0, 1 - after * 5) : 1);
    flare.power.value = 1; flare.near.value = Math.min(1.6, 90 / (high * high * 0.05 + 40)) * (after ? 1 + 3 * Math.exp(-after * 7) : 1);
    this.fallers.forEach((f, i) => {
      const own = Math.max(0, high - f.ahead * smooth(0, 0.5, high / 60)), down = i ? high < f.ahead * 0.62 && own < 1.5 : after > 0;
      f.label.scale.set(0.93, 0.54, 1).multiplyScalar(Math.max(1, (0.75 * (f.group.position.y - high - 1.9 + 0) * -1 + 13.5) / 13.5));
      f.ray.scale.setScalar(lerp(0.3, 1, smooth(0, 22, own))); f.ray.position.y = -Math.min(1.75, own + 1.4); // under the open brakes, and near the ground it would cut into it
      if (!down) f.hit = null; else f.hit ??= t;
      f.flash.value = f.hit === null ? 0 : Math.exp(-(t - f.hit) * 3.2);
      f.group.position.set(f.at.x * (1 + own * 0.0016) + 0.06 * Math.sin(t * 2.1 + i * 2), f.at.y + own + (down ? 0.5 : 1.9), f.at.z * (1 + own * 0.0016) + 0.06 * Math.cos(t * 1.7 + i));
      f.group.rotation.x = down ? 0.05 * (i - 1) : 0.03 * Math.sin(t * 2.3 + i); f.group.rotation.z = 0.03 * Math.sin(t * 1.9 + i * 3);
      for (const b of f.brakes) { const go = t - cut - i * 0.07, open = go <= 0 ? 0 : 1 - Math.exp(-go * 9) * Math.cos(go * 13); b.rotation.x = HINGE.open * open + (0.02 * Math.sin(t * 40 + i) - 0.06 * kick) * brake; }
    });
    const me = this.fallers[0].group.position, shake = 0.03 + 0.05 * brake + 0.5 * kick + (after ? 1.1 * Math.exp(-after * 6) : 0);
    this.camera.position.set(me.x * 0.4 + shake * 0.3 * Math.sin(t * 71), me.y + 13.5 - 1.6 * kick + shake * 0.2 * Math.sin(t * 57), me.z * 0.4 - 0.9 + shake * 0.3 * Math.sin(t * 63 + 2));
    this.camera.rotation.set(-Math.PI / 2 + 0.01 * Math.sin(t * 0.9), 0, 0.06 * s + shake * 0.02 * Math.sin(t * 49));
    for (const { mesh, y, much } of this.rags) { const gap = this.camera.position.y - y; mesh.visible = gap > 0; much.value = 0.62 * smooth(0, 26, gap) * smooth(330, 120, gap); }
    const o = new T.Object3D(), far = new T.Vector3(0, 0, 1);
    this.shots.forEach((q, i) => { const age = s - q.from; o.position.copy(q.at).addScaledVector(q.way, age * 150); o.quaternion.setFromUnitVectors(far, q.way); o.scale.setScalar(age > 0 && age < 1.8 ? 1 : 0); o.updateMatrix(); this.bolts.setMatrixAt(i, o.matrix); });
    this.bolts.instanceMatrix.needsUpdate = true;
    this.clods.visible = after > 0;
    if (after > 0) {
      this.ways.forEach((w, i) => { o.position.set(w.x * after * 0.9 + w.x * 0.1, w.y * after - 9 * after * after, w.z * after * 0.9 + w.z * 0.1); o.rotation.set(after * 9 + i, after * 7 + i * 2, 0); o.scale.setScalar(0.35 + ((i * 37) % 11) / 8); o.updateMatrix(); this.clods.setMatrixAt(i, o.matrix); });
      this.clods.instanceMatrix.needsUpdate = true;
    }
    // The jets blow dust before you are down, and the blow throws up a wall of it.
    wash.blow.value = after ? Math.max(0, 1 - after * 4) : brake * smooth(34, 4, high); wash.front.value = after ? 3 + 10.5 * (1 - Math.exp(-after * 5)) : 0; wash.run.value = t * 1.7 + (after ? 1.5 * (1 - Math.exp(-after * 4)) : 0);
    this.dust[0].visible = !after; this.dust[1].visible = after > 0;
    wash.fire.value = after ? 0.25 + 1.5 * Math.exp(-after * 5) : 0.75 * smooth(30, 3, high); wash.thin.value = 1 - 0.35 * smooth(0.15, 0.8, after);
    this.white.value = after ? 0.3 * Math.exp(-after * 22) : 0.12 * kick;
  }
}
