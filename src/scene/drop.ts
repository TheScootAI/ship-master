import * as T from 'three/webgpu';
import { Fn, atan, attribute, cameraPosition, float, fwidth, instanceColor, mix, normalWorld, positionGeometry, positionLocal, positionView, positionWorld, rand, smoothstep, step, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../game/rng';
import { LANDING } from '../game/squad';
import { mottle } from './daylight';
import { orbital } from './skytex';
import { JETS, SLOTS, destroyer, nameplate } from './destroyer';
import { SHIP } from '../game/squad';
import { bar, block, join, tube, type Skin } from './pelican';
import { LOOKS, smooth, type Look } from './planet';
import { crowd, faced, inSun, plating, sunlit, unshut, type Crowd, type Sunlit } from './plating';

/**
 * The squad goes down: four hellpods leave the ship, burn through the sky,
 * brake, and hit the ground. Shot for shot after the drop in Helldivers 2.
 * Everything here lights itself, so the shots can share one scene.
 */

/** When each shot starts, in seconds. The first, `0`, is still on the bridge. */
export const SHOTS = { ship: 1.9, burn: 4.75, brake: 9.4, fins: 10.9, hit: 12.9, dark: 13.7, end: 14.1 };
/** When each of the four pods leaves the ship. */
export const LEAVES = [2.7, 2.92, 3.1, 3.34];

type Float = T.Node<'float'>;
type Vec2 = T.Node<'vec2'>;
type Vec3 = T.Node<'vec3'>;
const lerp = T.MathUtils.lerp;
const noise = (at: Vec2) => texture(mottle, at);
/** Added to what is behind it, and with alpha also covering it: fire and smoke in one. */
export const fiery = (m: T.MeshBasicNodeMaterial) => Object.assign(m, { transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor });
const linear = ([r, g, b]: readonly number[], k = 1) => { const c = new T.Color().setRGB(r / 255, g / 255, b / 255, T.SRGBColorSpace); return new T.Vector3(c.r * k, c.g * k, c.b * k); };

/** What the planet looks like, for every material in here. */
const world = { low: uniform(new T.Vector3()), high: uniform(new T.Vector3()), cloud: uniform(new T.Vector3()), air: uniform(new T.Vector3()), clouds: uniform(1), lava: uniform(0) };
/** How high we are, in planets; which way the sun is; how far the ground has gone by; and how bright the dust in space is. */
const alt = uniform(0.1), sun = uniform(new T.Vector3(0, 0.1, -1)), gone = uniform(0), nebula = uniform(0), fires = uniform(1), clock = uniform(0), deck = uniform(0), dim = uniform(1);
/** What space looks like where there is nothing. */
const EMPTY = new T.Vector3(0.0025, 0.0035, 0.005), empty = uniform(EMPTY.clone());
const UP = new T.Vector3(0, 1, 0), SUN_SHIP = new T.Vector3(-0.5, 0.62, 0.6).normalize();
/** How the ship hangs in the first shot. */
const TURN = new T.Euler(0.2, -0.98, 0.07, 'YXZ');

/** Space, the planet's edge and its ground, all worked out from the way you look. */
const heavens = Fn(() => {
  const d = positionLocal.normalize(), up = alt.add(1), sky = (at: Vec2) => texture(orbital, at);
  const b = d.y.negate().mul(up), miss = up.mul(up).sub(b.mul(b)).max(0).sqrt(), ahead = step(0, b);
  const near = mix(up, miss, ahead), blur = fwidth(near).max(0.00005), inside = smoothstep(blur, blur.negate(), near.sub(1));
  // Stars: very many faint ones, a few bright ones, blue and gold. They crowd in a band with dark lanes of dust in it.
  const at = vec2(atan(d.x, d.z.negate()), d.y.asin());
  const lane = at.y.sub(at.x.mul(0.55)).add(noise(at.mul(0.35)).r.sub(0.5).mul(0.7)).sub(0.18), band = lane.mul(lane).mul(-5.5).exp(), murk = noise(at.mul(0.9).add(0.13)).r.mul(0.5).add(noise(at.mul(2.7)).g.mul(0.3)).add(noise(at.mul(8.3)).r.mul(0.2)), lit = smoothstep(0.62, 0.34, murk);
  const stars = (many: number, size: number, power: number) => {
    const q = at.mul(many), cell = q.floor(), off = vec2(rand(cell), rand(cell.add(71.3))).sub(0.5).mul(0.8), much = rand(cell.add(19.7)).pow(power), big = much.mul(0.75).add(0.45).mul(size);
    return mix(vec3(1, 0.8, 0.58), vec3(0.72, 0.86, 1.1), rand(cell.add(5.1))).mul(smoothstep(big, 0, q.fract().sub(0.5).sub(off).length()).pow(2)).mul(much);
  };
  const seen = deck.mul(1.6).oneMinus().max(0).mul(band.mul(lit).mul(0.9).add(0.45));
  const space = vec3(empty).add(stars(27, 0.07, 9).mul(4.5).add(stars(74, 0.115, 4.5).mul(0.9)).add(stars(150, 0.24, 2.2).mul(0.22).mul(band.mul(lit).add(0.25))).mul(seen))
    .add(mix(vec3(0.034, 0.036, 0.05), world.air, 0.08).add(vec3(0.03, 0.016, 0.004).mul(noise(at.mul(1.7).add(0.6)).g)).mul(band).mul(lit.mul(0.9).add(0.1)).mul(nebula));
  const toSun = d.dot(sun).max(0);
  // The ground, and which way the light comes in over it.
  const t = b.sub(float(1).sub(miss.mul(miss)).max(0).sqrt()), p = d.mul(t), n = vec3(p.x, p.y.add(up), p.z), slant = n.dot(d.negate()).max(0), high = n.dot(sun), way = vec2(sun.x, sun.z).div(sun.y.max(0.32)), s = n.xz.mul(1.25).add(vec2(0.31, gone.mul(0.72)));
  const day = smoothstep(-0.1, 0.42, high), low = smoothstep(0.26, -0.02, high), beam = mix(vec3(1.06, 1.02, 0.96), vec3(1.25, 0.56, 0.2), low.pow(1.6)).mul(day);
  // Clouds: the weather, and smaller lumps that eat into it. They are lit from the side, and lie dark on the ground beside them.
  const turn = (q: Vec2) => vec2(q.x.mul(0.8).sub(q.y.mul(0.6)), q.x.mul(0.6).add(q.y.mul(0.8)));
  const cover = (q: Vec2) => { const big = sky(q).x, small = sky(turn(q).mul(5.3).add(0.21)).x; return big.mul(0.62).add(small.sub(0.22).mul(0.62).mul(smoothstep(0, 0.16, big))); };
  const c0 = cover(s), c1 = cover(s.add(way.mul(0.0024))), c2 = cover(s.add(way.mul(0.0062))), f0 = sky(s.mul(19)).x, wisp = f0.sub(0.25).mul(0.34).add(noise(s.mul(61)).g.sub(0.5).mul(0.1));
  const thick = smoothstep(0.03, 0.6, c0.add(wisp.mul(smoothstep(0.02, 0.2, c0)))).mul(world.clouds), shaped = c0.sub(c1).mul(1.15).add(f0.sub(sky(s.add(way.mul(0.0009)).mul(19)).x).mul(0.55)).add(c0.mul(0.2)).add(f0.mul(0.2)).add(0.24).clamp(0.12, 1.1);
  // Land and sea. Without any air there are craters instead.
  const bare = smoothstep(0.05, 0, world.clouds), lie = (q: Vec2) => { const l = sky(q.mul(1.31).add(0.44)), k = sky(turn(q).mul(5.3)); return mix(l.z.mul(0.84).add(k.z.mul(0.16)), sky(q.mul(1.7)).w.mul(0.7).add(sky(turn(q).mul(4.9)).w.mul(0.3)), bare); };
  const land = lie(s), fall = land.sub(lie(s.add(way.mul(0.0032)))), dry = smoothstep(0.44, 0.56, land), relief = fall.mul(mix(float(7), float(5), bare)).mul(dry.mul(0.8).add(0.2)).add(1).clamp(0.25, 1.9);
  const soil = mix(world.high.mul(noise(s.mul(6.1)).r.mul(0.9).add(0.55)).mul(smoothstep(0.52, 0.86, land).mul(0.5).add(0.8)), world.high.mul(land.mul(1.5).add(0.25)), bare), ground = mix(world.low.mul(1.35), soil.mul(1.1), dry);
  const glint = d.negate().add(sun).normalize().dot(n).max(0).pow(90).mul(dry.oneMinus()).mul(world.lava.oneMinus()).mul(bare.oneMinus());
  const shadow = smoothstep(0.06, 0.4, c2).mul(world.clouds).mul(0.66).oneMinus(), under = world.air.mul(0.2).mul(day);
  const below = ground.mul(beam.mul(relief).mul(shadow).mul(1.25).add(under)).add(beam.mul(glint).mul(shadow).mul(0.5));
  const above = world.cloud.mul(beam.mul(shaped).mul(1.7).add(world.air.mul(0.24).mul(day)));
  const lava = world.low.mul(dry.oneMinus().mul(world.lava)).mul(noise(s.mul(17)).r.mul(3).sub(0.4).max(0)).mul(1.6);
  // People and the war: towns that light up after dark, and whole fronts on fire, in clusters, some of it seen through the clouds.
  const veil = thick.mul(0.85).oneMinus(), towns = sky(s.mul(3.7).add(0.27)).y, ruin = sky(turn(s).mul(5.3).add(0.55)).y, dark = smoothstep(0.24, -0.02, high);
  const front = smoothstep(0.56, 0.7, noise(s.mul(1.15).add(0.62)).r.mul(0.65).add(noise(s.mul(4.3)).g.mul(0.35))), beat = noise(vec2(clock.mul(0.35), 0.4).add(s.mul(9))).r.mul(1.7).add(0.1), blaze = ruin.pow(1.2).mul(front).mul(beat);
  const lamps = vec3(2.6, 1.4, 0.55).mul(towns.pow(1.6)).mul(dark).mul(veil).add(vec3(3.4, 0.72, 0.09).mul(blaze).add(vec3(2.4, 1.7, 0.8).mul(blaze.pow(3))).mul(dark.mul(0.75).add(0.4)).mul(veil.mul(0.8).add(0.2))).mul(fires);
  // Air: thin overhead and thick at the edge, blue-white by day and red where the sun goes down.
  const depth = float(1).sub(float(-0.06).div(slant.add(0.02)).exp()), dusk = mix(world.air.mul(1.25).add(0.05), vec3(0.85, 0.34, 0.13), low.mul(0.5)).mul(day), haze = depth.mul(0.93).clamp(0, 1);
  // Low over the clouds they are a sea of white, far too fine to see from orbit.
  const s2 = turn(s), glow = toSun.pow(6).mul(0.9).add(0.55), sea1 = noise(s2.mul(29)).r.mul(0.5).add(noise(s2.mul(vec2(71, 90))).g.mul(0.3)).add(noise(s2.mul(190)).r.mul(0.2)), foam = mix(world.air.mul(0.42).add(0.05), vec3(0.95, 0.95, 0.96), smoothstep(0.3, 0.72, sea1)).mul(glow.mul(0.6).add(0.25));
  const orbiting = mix(mix(below, above, thick.mul(0.94)).add(lava.mul(veil)), dusk, haze).add(lamps.mul(haze.oneMinus())), low1 = mix(foam, world.air.mul(glow).mul(1.5), slant.mul(-4.2).exp().mul(0.92).clamp(0, 1));
  // The rim: a white line on the ground, then the color of this air, fading fast into black.
  const off = near.sub(1).max(0).add(d.y.max(0).mul(0.034)), edge = d.mul(b).add(vec3(0, up, 0)).normalize().dot(sun), round = smoothstep(-0.16, 0.3, edge), tint = mix(vec3(1.5, 0.45, 0.1), mix(world.air, vec3(1), 0.45).mul(1.7), smoothstep(-0.05, 0.34, edge)), thin = mix(float(0.0062), float(0.016), deck);
  const rim = tint.mul(off.div(thin.mul(-0.32)).exp()).mul(0.8).add(world.air.mul(off.div(thin.negate()).exp()).mul(1.5)).add(world.air.mul(off.div(thin.mul(-3.4)).exp()).mul(0.2)).mul(round.mul(toSun.pow(3).mul(1.1).add(0.75))).mul(smoothstep(0.02, 0.12, world.air.length()));
  return mix(space.mul(off.div(thin.negate()).exp().oneMinus().max(0.05)), mix(orbiting, low1, deck), inside).add(rim.mul(inside.oneMinus()));
});

/** How a painted thing is lit. `sunny` is how strong the sun is, `fire` how much light comes from flames under it, `size` how much of it one picture of plating covers, and `bump` how deep that is. `turned` is where the sun is as the thing itself sees it. */
interface Plated { fire?: Float | number; sunny?: number; size?: number; bump?: number; near?: Crowd; shade?: Sunlit; at?: Vec3; copies?: boolean }
/** The ship, the pods, and what stands on the ground: painted plate in hard light, with the planet's shine from below and next to nothing from above. */
export const plated = (toward: T.Vector3, { fire = 0, sunny = 1, size = 2.6, bump = 1, near, shade, at = positionLocal, copies = false }: Plated = {}) => Fn(() => {
  const skin = attribute<'vec4'>('skin', 'vec4'), face = faced(), light = vec3(toward.x, toward.y, toward.z), eye = cameraPosition.sub(positionWorld).normalize();
  const k = plating(size, copies ? 0 : smoothstep(0.2, 0.1, skin.r.sub(skin.b)).mul(bump).mul(0.62)) /* narrow painted edges stay flat */, n = copies ? normalWorld : k.normal, glow = smoothstep(1.2, 1.6, skin.a), gloss = skin.a.min(1);
  // Paint: sheets of it that aged apart, then plate by plate, then streaks and soot that run along, and bare metal on the edges.
  const sheet = noise(face.div(size * 3.1)).r, grime = noise(face.div(size).mul(vec2(0.55, 2.6)).add(0.3)).g, drip = noise(face.div(size).mul(vec2(3.7, 0.42))).r, speck = noise(face.div(size * 0.11)).g;
  const age = smoothstep(0.34, 0.66, sheet).mul(0.42).add(0.78), soot = smoothstep(0.46, 0.7, grime.mul(0.6).add(drip.mul(0.4))).mul(0.5).oneMinus();
  const chips = smoothstep(0.68, 0.84, k.tone.add(speck.sub(0.5).mul(0.3))).mul(gloss), coat = mix(skin.rgb.mul(k.tone.mul(1.25).add(0.12)).mul(age).mul(soot).mul(speck.mul(0.3).add(0.85)), vec3(0.3, 0.31, 0.33), chips.mul(0.35));
  const open = near ? unshut(near) : float(1), gap = open.mul(k.open), lit = shade ? inSun(shade, at) : float(1);
  const key = n.dot(light).max(0).mul(smoothstep(0, 0.06, normalWorld.dot(light))).mul(lit), below = n.y.mul(-0.5).add(0.5), hot = vec3(3.2, 1.15, 0.28).mul(fire);
  const lamp = vec3(3.7, 3.5, 3.2).mul(sunny).mul(key).add(world.air.mul(below.pow(1.6)).mul(1.15).mul(gap)).add(vec3(0.02, 0.025, 0.036).mul(gap)).add(hot.mul(below).mul(gap));
  // What a satin coat mirrors: a black sky, the bright edge of the planet, and its ground.
  const back = eye.negate().reflect(n), rim = n.dot(eye).max(0).oneMinus().pow(5), mirror = world.air.mul(smoothstep(0.32, -0.12, back.y)).mul(1.1).add(hot.mul(smoothstep(0.2, -0.6, back.y)).mul(0.35)), rough = k.tone.mul(0.7).add(speck.mul(0.5));
  const shine = vec3(4.2 * sunny).mul(n.dot(light.add(eye).normalize()).max(0).pow(mix(float(70), float(16), rough.clamp(0, 1)))).mul(key.min(1)).mul(gloss).mul(rough.oneMinus().max(0.15)).mul(0.55);
  return vec4(mix(coat.mul(lamp).add(shine).add(mirror.mul(rim.mul(0.7).add(0.05)).mul(gloss).mul(gap)), skin.rgb.mul(skin.a), glow), 1);
})();
const crowded = (() => { let k: Crowd | null = null; return () => k ??= crowd([destroyer()], 0.085); })();
const suns = new Map<string, Sunlit>();
/** Your ship's paint, for a sun and a way the ship is turned: its shadows are worked out once, and they stay as long as it does not turn. */
export function shipPaint(toward: T.Vector3, turned = new T.Euler(), sunny = 1): T.Node<'vec4'> {
  const own = toward.clone().applyQuaternion(new T.Quaternion().setFromEuler(turned).invert()).normalize(), key = own.toArray().map((v) => v.toFixed(3)).join();
  if (!suns.has(key)) suns.set(key, sunlit(destroyer(), own, 1536));
  return plated(toward, { sunny, near: crowded(), shade: suns.get(key), at: positionGeometry });
}

/** What changes from pod to pod: how hot it is, how fast its fire runs, and a number of its own. */
interface Heat { heat: T.UniformNode<'float', number>; seed: number }

/** A pod in the fire: too bright for anything but its shape. */
function glowing({ heat, seed }: Heat): T.MeshBasicNodeMaterial {
  const m = new T.MeshBasicNodeMaterial();
  m.fragmentNode = Fn(() => {
    const p = positionLocal, way = p.xz.div(p.xz.length().max(0.001)), eye = cameraPosition.sub(positionWorld).normalize(), edge = normalWorld.dot(eye).abs().oneMinus();
    const run = time.mul(1.7), streak = noise(vec2(way.x.mul(0.3).add(seed), way.y.mul(0.3).add(p.y.mul(0.035)).sub(run))).r.mul(0.6).add(noise(vec2(way.y.mul(0.75).add(seed), way.x.mul(0.75).add(p.y.mul(0.06)).sub(run.mul(1.4)))).g.mul(0.4));
    const hot = smoothstep(0.3, 0.68, streak), up = p.y.div(2.35);
    const body = mix(vec3(0.19, 0.05, 0.004), vec3(0.72, 0.29, 0.035), hot).mul(up.mul(-0.35).add(1.1));
    const lip = smoothstep(0.93, 0.985, up.add(noise(way.mul(0.4).add(seed)).r.sub(0.5).mul(0.05)));
    return vec4(mix(body.add(vec3(1.25, 0.56, 0.14).mul(edge.pow(2.4))).add(vec3(0.95, 0.42, 0.1).mul(up.mul(-6).exp())), vec3(0.16, 0.05, 0.01), lip.mul(0.75)).mul(heat.mul(0.55).add(0.6)), 1);
  })();
  return m;
}

/** The fire that runs back from it, many pods long. Across its card from -1 to 1, and up from the nose. */
function trail({ heat, seed }: Heat, long: number, wide: number): T.MeshBasicNodeMaterial {
  const m = fiery(new T.MeshBasicNodeMaterial());
  m.fragmentNode = Fn(() => {
    const x = uv().x.mul(2).sub(1).mul(wide), y = uv().y.mul(long), run = time.mul(2.1), far = uv().y;
    const sway = noise(vec2(seed, y.mul(0.022).sub(run.mul(0.35)))).g.sub(0.5).mul(far.mul(2.4).min(1)).mul(0.9);
    const u = x.sub(sway), wake = mix(float(0.56), float(1.05), smoothstep(0, 6, y)).mul(far.mul(-0.55).add(1)), a = u.abs().div(wake);
    const n1 = noise(vec2(u.mul(0.19).add(seed), y.mul(0.018).sub(run.mul(0.6)))).r, n2 = noise(vec2(u.mul(0.47).add(seed * 3), y.mul(0.034).sub(run))).g, n3 = noise(vec2(u.mul(1.1), y.mul(0.09).sub(run.mul(1.5)))).r;
    const lick = n1.mul(0.45).add(n2.mul(0.35)).add(n3.mul(0.2)), body = smoothstep(1, 0.15, a.add(lick.sub(0.5).mul(0.9)));
    const start = smoothstep(0.35, 1.3, y), fade = far.oneMinus().pow(mix(float(3.4), float(1.25), heat));
    const flame = body.mul(smoothstep(far.mul(0.26).add(0.26), far.mul(0.2).add(0.6), lick)).mul(fade), knots = smoothstep(0.66, 0.78, n2.mul(0.7).add(n3.mul(0.3))).mul(body).mul(fade.pow(0.6));
    const fire = mix(vec3(0.55, 0.07, 0.006), vec3(1.5, 0.52, 0.075), smoothstep(0.12, 0.8, flame)).mul(flame), sheath = body.mul(fade).mul(0.22);
    const white = vec3(0.75, 0.5, 0.36).mul(body).mul(y.mul(-0.16).exp()).mul(n1.mul(0.7).add(0.25)); // what is left of it when it cools
    const color = fire.mul(heat.mul(1.1).add(0.08)).add(vec3(2.2, 0.8, 0.13).mul(knots).mul(heat.add(0.1))).add(vec3(0.3, 0.042, 0.006).mul(sheath).mul(heat)).add(white.mul(heat.oneMinus()).mul(0.5));
    return vec4(color.mul(start), flame.mul(0.5).add(sheath).add(white.r.mul(heat.oneMinus()).mul(0.4)).mul(start).clamp(0, 0.9));
  })();
  return m;
}

/** The glow around it, hugging its shape. */
function aura({ heat }: Heat): T.MeshBasicNodeMaterial {
  const m = fiery(new T.MeshBasicNodeMaterial());
  m.fragmentNode = Fn(() => {
    const q = uv().sub(0.5).mul(vec2(4, 6)), y = q.y.clamp(-0.5, 1.4), w = smoothstep(-1.05, 0.2, q.y).mul(0.52), off = vec2(q.x.abs().sub(w).max(0), q.y.sub(y)).length();
    const rim = off.mul(-5.5).exp().add(off.mul(-2.6).exp().mul(0.13)).mul(smoothstep(1, 0.72, uv().sub(0.5).length().mul(2)));
    return vec4(vec3(1.35, 0.44, 0.075).mul(rim).mul(heat.mul(0.6).add(0.25)), rim.mul(0.12));
  })();
  return m;
}

/** Sides of a hellpod: a blunt drum on top that runs down into a point. */
const shell = () => {
  const g = new T.LatheGeometry([[0, 0], [0.13, 0.06], [0.28, 0.32], [0.42, 0.8], [0.51, 1.35], [0.545, 1.8], [0.52, 2.28], [0.47, 2.35], [0, 2.3]].map(([x, y]) => new T.Vector2(x, y)), 10).toNonIndexed();
  g.computeVertexNormals();
  return g;
};

class Comet {
  readonly group = new T.Group();
  readonly heat = uniform(1);
  constructor(seed: number, geometry: T.BufferGeometry, long: number) {
    const own = { heat: this.heat, seed: seed * 0.37 };
    const tail = new T.Mesh(new T.PlaneGeometry(2.8, long).translate(0, long / 2 + 0.2, -0.1), trail(own, long, 1.4)), glow = new T.Mesh(new T.PlaneGeometry(4, 6).translate(0, 0.95, 0.05), aura(own));
    const body = new T.Mesh(geometry, glowing(own));
    body.rotation.y = seed * 1.3; tail.renderOrder = 2; glow.renderOrder = 3; body.renderOrder = 1;
    tail.frustumCulled = glow.frustumCulled = false;
    this.group.add(body, tail, glow);
  }
}

// The landing zone.
const SIZE = 1700, INNER = 190;
const craters = (() => { const r = new Rng(404); return [...[[48, -96, 40], [-88, 34, 52], [-58, -54, 20], [40, 74, 26], [86, 10, 17], [-22, 118, 34], [14, 34, 6], [-17, -22, 8], [21, -31, 9], [-30, 8, 5], [96, -190, 60], [-120, -170, 48], [120, 150, 55]].map(([x, z, r]) => ({ x, z, r })), ...Array.from({ length: 74 }, (_, i) => { const big = i < 9, a = r.next() * 6.283, far = big ? 90 + r.next() * 500 : 16 + r.next() ** 1.4 * 620; return { x: Math.cos(a) * far, z: Math.sin(a) * far, r: big ? 38 + r.next() * 60 : 3 + r.next() * 15 }; })]; })();
const wave = (() => { const r = new Rng(9), v = Array.from({ length: 7 }, () => [r.next() * 6.283, r.next() * 6.283, r.next()]); return (x: number, z: number) => v.reduce((s, [a, p, q], i) => s + Math.sin((x * Math.cos(a) + z * Math.sin(a)) * (0.008 + i * 0.011 + q * 0.004) + p) * 5 / (1 + i * 1.1), 0); })();
function heightAt(x: number, z: number): number {
  let h = wave(x, z);
  for (const c of craters) {
    const d = Math.hypot(x - c.x, z - c.z) / c.r;
    if (d < 1.9) h += c.r * (d < 1 ? 0.46 * d ** 3 - 0.3 : 0.16 * ((1.9 - d) / 0.9) ** 2);
  }
  return h;
}
const HOME = heightAt(0, 0);

/** The ground from straight above, in the planet's colors, with the pods' fire on it. */
const flare = { power: uniform(0), near: uniform(0) };
const DUSK = new T.Vector3(-0.8, 0.4, -0.5).normalize();
const soil = Fn(() => {
  const at = positionWorld.xz, turn = (c: number, s: number) => vec2(at.x.mul(c).sub(at.y.mul(s)), at.x.mul(s).add(at.y.mul(c)));
  const wide = noise(turn(0.8, 0.6).div(530)), mid = noise(turn(0.28, 0.96).div(131)), fine = noise(turn(0.96, -0.28).div(29)), grit = noise(turn(0.6, -0.8).div(6.7)), dirt = noise(at.div(1.7));
  const dry = smoothstep(0.4, 0.62, wide.r.mul(0.5).add(mid.g.mul(0.3)).add(fine.r.mul(0.2)));
  const lumps = mid.b.sub(0.5).mul(1.2).add(fine.b.sub(0.5).mul(1.3)).add(grit.b.sub(0.5).mul(1.4)).add(dirt.b.sub(0.5).mul(1.1)).add(1).clamp(0.12, 2.1);
  const key = normalWorld.dot(vec3(DUSK.x, DUSK.y, DUSK.z)).max(0), steep = smoothstep(0.05, 0.3, normalWorld.y.oneMinus());
  const base = mix(mix(world.low, world.high, dry), world.high.mul(0.6).add(0.05), steep).mul(grit.r.mul(0.5).add(fine.g.mul(0.4)).add(0.5)).mul(dim);
  const lava = world.low.mul(world.lava).mul(smoothstep(0.42, 0.34, mid.g.mul(0.6).add(fine.r.mul(0.4)))).mul(3);
  const off = at.length(), hot = vec3(2.6, 0.72, 0.11).mul(flare.power).div(off.mul(off).mul(0.035).add(1)).mul(flare.near);
  const lit = base.mul(vec3(1.75, 1.45, 1.15).mul(key).mul(lumps).add(world.air.mul(lumps.mul(0.3).add(0.1))).add(0.02).add(hot.mul(lumps))).add(lava);
  return vec4(mix(lit, world.air.mul(0.2).add(0.006), positionView.length().mul(-0.00135).exp().oneMinus()), 1);
});

const IRON: Skin = [0.055, 0.056, 0.06, 0.35], EDGE: Skin = [0.14, 0.14, 0.145, 0.6], BRASS: Skin = [0.5, 0.33, 0.03, 0.3], HOT: Skin = [1, 0.36, 0.07, 4];
/** A pod from above, where the divers never see it: a six-sided lid with a hatch wheel on it. 0 is its middle. */
const lid = () => join([
  tube(IRON, 1.02, 0.7, [0, -0.35, 0], 'y', 1.08, 6), tube(EDGE, 1.1, 0.1, [0, 0.03, 0], 'y', 1.02, 6), tube(IRON, 0.9, 0.12, [0, 0.1, 0], 'y', 0.82, 6), tube(EDGE, 0.55, 0.1, [0, 0.19, 0], 'y', 0.5, 20), tube(IRON, 0.43, 0.12, [0, 0.21, 0], 'y', 0.42, 20), tube(BRASS, 0.17, 0.1, [0, 0.27, 0], 'y', 0.14, 6),
  ...[0, 1, 2].map((i) => { const a = (i * Math.PI) / 3 + 0.3; return bar(EDGE, [Math.cos(a) * 0.4, 0.29, Math.sin(a) * 0.4], [-Math.cos(a) * 0.4, 0.29, -Math.sin(a) * 0.4], 0.05); }),
  ...[0, 1, 2, 3, 4, 5].flatMap((i) => { const a = (i * Math.PI) / 3 + Math.PI / 6; return [tube(EDGE, 0.055, 0.06, [Math.sin(a) * 0.74, 0.18, Math.cos(a) * 0.74], 'y', 0.055, 6), block(BRASS, [0.2, 0.03, 0.05], [Math.sin(a) * 0.9, 0.085, Math.cos(a) * 0.9], { cut: 0, turn: [0, a, 0] })]; }),
  tube(IRON, 0.96, 2.2, [0, -1.8, 0], 'y', 1.02, 6),
]);
/** One air brake, lying along +z from its hinge. */
const flap = () => join([block(IRON, [0.62, 0.2, 1.05], [0, 0, 0.5], { front: [1.15, 1], cut: 0.05 }), block(EDGE, [0.5, 0.05, 0.8], [0, 0.12, 0.5], { cut: 0.02 }), block(IRON, [0.3, 0.3, 0.34], [0, 0.02, 0]), block(BRASS, [0.62, 0.03, 0.08], [0, 0.155, 0.78], { cut: 0 }), ...[-0.18, 0.18].flatMap((x) => [tube(EDGE, 0.1, 0.24, [x, 0.02, 1.08], 'z', 0.13, 8), tube(HOT, 0.09, 0.03, [x, 0.02, 1.2], 'z', 0.09, 8)])]);

/** Light and smoke that stream past a falling pod, from the middle of a round card. */
function rays(seed: number, brake: T.UniformNode<'float', number>): T.MeshBasicNodeMaterial {
  const m = fiery(new T.MeshBasicNodeMaterial());
  m.fragmentNode = Fn(() => {
    const q = uv().sub(0.5).mul(2), r = q.length(), way = q.div(r.max(0.001));
    const beams = noise(way.mul(0.34).add(seed).add(time.mul(0.045))).r.mul(0.6).add(noise(way.mul(0.9).sub(time.mul(0.07)).add(seed)).g.mul(0.4)), puff = noise(way.mul(0.4).add(vec2(r.mul(-0.5).add(time.mul(0.8)), seed))).g;
    const shaft = smoothstep(0.43, 0.7, beams).mul(r.mul(-2.6).exp()).mul(smoothstep(1, 0.5, r)), core = r.mul(-7.5).exp();
    const orange = vec3(1.05, 0.38, 0.055).mul(shaft.mul(1.1).add(core.mul(1.5))), pale = vec3(0.2, 0.205, 0.19).mul(shaft).mul(puff.add(0.4));
    const c = mix(orange.mul(1.2), orange.mul(0.55).add(pale.mul(1.5)), brake);
    return vec4(c, shaft.mul(0.25));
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
    const x = uv().x.mul(2).sub(1), y = uv().y, n = noise(vec2(x.mul(0.2).add(seed), y.mul(0.22).sub(time.mul(2.3)))).r.sub(0.5), w = y.oneMinus().pow(0.7).mul(0.62).mul(smoothstep(-0.12, 0.16, y)).add(0.02);
    const f = smoothstep(1, 0.1, x.add(n.mul(y).mul(1.2)).abs().div(w)).mul(y.oneMinus()).mul(smoothstep(0, 0.05, y)).mul(n.mul(1.6).add(1));
    return vec4(mix(vec3(2.2, 0.62, 0.1), vec3(4, 2.9, 1.5), f.pow(1.5)).mul(f).mul(power), f.mul(0.3).mul(power));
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

/** A bank of tall white cloud, painted puff by puff with the light from the upper right. */
function cumulus(seed: number): T.CanvasTexture {
  const W = 1024, H = 512, c = document.createElement('canvas'), g = c.getContext('2d')!, r = new Rng(seed);
  c.width = W; c.height = H;
  // Big round towers, each covered in small puffs that are lit by where on it they sit.
  const towers = Array.from({ length: 46 }, (_, i) => { const x = 0.12 + 0.76 * r.next(), crown = Math.sin(x * Math.PI) ** 0.8, up = i / 46; return { x: x * W, y: H * (1 - (0.72 * crown * (1 - up * 0.85) + 0.05) + r.next() * 0.1), s: 46 + r.next() * 52 * crown + 14 }; });
  for (const t of towers) for (let i = 0; i < 95; i++) {
    const a = r.next() * 6.283, far = Math.sqrt(r.next()), nx = Math.cos(a) * far, ny = Math.sin(a) * far, x = t.x + nx * t.s, y = t.y + ny * t.s * 0.85, s = t.s * (0.13 + 0.2 * r.next());
    if (y > H + 30) continue;
    const lit = Math.max(0, nx * 0.42 - ny * 0.66 + Math.sqrt(1 - far * far) * 0.42), v = (k: number, b = 0) => Math.round(255 * Math.min(1, (0.36 + 0.68 * lit) * k + b));
    const p = g.createRadialGradient(x + s * 0.34, y - s * 0.46, s * 0.04, x, y, s);
    p.addColorStop(0, `rgba(${v(1.12)},${v(1.12)},${v(1.12)},.9)`); p.addColorStop(0.5, `rgba(${v(0.98)},${v(0.98)},${v(0.98, 0.01)},.75)`); p.addColorStop(0.86, `rgba(${v(0.8)},${v(0.8)},${v(0.8, 0.03)},.4)`); p.addColorStop(1, `rgba(${v(0.7)},${v(0.7)},${v(0.72)},0)`);
    g.fillStyle = p; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill();
  }
  // It has no lower edge: the bottom melts into the haze.
  g.globalCompositeOperation = 'destination-out';
  const low = g.createLinearGradient(0, H * 0.62, 0, H); low.addColorStop(0, '#0000'); low.addColorStop(1, '#000'); g.fillStyle = low; g.fillRect(0, 0, W, H);
  for (const [a, b] of [[0, W * 0.12], [W, W * 0.88]]) { const side = g.createLinearGradient(a, 0, b, 0); side.addColorStop(0, '#000'); side.addColorStop(1, '#0000'); g.fillStyle = side; g.fillRect(0, 0, W, H); }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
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

interface Faller { group: T.Group; flaps: T.Group[]; at: T.Vector3; /** How far below you it falls. */ ahead: number; hit: number | null; ray: T.Mesh; flash: T.UniformNode<'float', number>; label: T.Sprite }

/** The planet and one ship over it, for other scenes with a look outside. `hold` puts the sky the way this view wants it. */
export function orbit(toward = SUN_SHIP, sunny = 1): { dome: T.Mesh; hull: (turned?: T.Euler) => T.Group; paint: T.Material; hold: (t: number, sky?: Partial<Sky>) => void } {
  const dome = new T.Mesh(new T.SphereGeometry(3000, 48, 32), new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, depthTest: false, fog: false })), paint = new T.MeshBasicNodeMaterial({ fog: false }), jets = fiery(new T.MeshBasicNodeMaterial({ fog: false }));
  (dome.material as T.MeshBasicNodeMaterial).fragmentNode = Fn(() => vec4(heavens(), 1))();
  dome.renderOrder = -10; dome.frustumCulled = false;
  paint.fragmentNode = plated(toward, { sunny, copies: true });
  jets.fragmentNode = shine();
  const g = destroyer(), glow = jetGlow(), sign = named(toward, sunny);
  return {
    dome, paint, hull: (turned) => { const s = new T.Group(), own = new T.MeshBasicNodeMaterial({ fog: false }); own.fragmentNode = shipPaint(toward, turned, sunny); s.add(new T.Mesh(g, own), new T.Mesh(glow, jets), sign()); return s; },
    hold: (t, { biome = 'tundra', high = 0.055, dust = 0.35, from = 0.9, blue = null, tall = 1 } = {}) => { empty.value.copy(blue ?? EMPTY); paintWorld(LOOKS[biome ?? 'tundra'] ?? LOOKS.tundra); clock.value = t; alt.value = high; nebula.value = dust; fires.value = 1; deck.value = 0; gone.value = from + t * 0.003; sun.value.set(toward.x, toward.y * tall, toward.z).applyAxisAngle(UP, -dome.rotation.y).normalize(); },
  };
}
/** What is under you, how high you are in planets, how much dust there is between the stars, and over which part of it you are. */
interface Sky { biome: string | null; high: number; dust: number; from: number; blue: T.Vector3 | null; /** How high the planet's sun stands, next to the one on the ship. */ tall: number }
/** The name on the deck, in worn yellow paint. */
function named(toward: T.Vector3, sunny = 1): () => T.Mesh {
  const { map, geometry } = nameplate(SHIP), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, map });
  m.fragmentNode = Fn(() => vec4(vec3(0.8, 0.56, 0.015).mul(vec3(2.9, 2.85, 2.7).mul(Math.max(0, toward.y) * sunny).add(world.air.mul(0.46)).add(0.06)), texture(map, uv()).a))();
  return () => new T.Mesh(geometry, m);
}
/** The blue behind the engines: a glow in every mouth, and a plume that thins out behind it (its cards have 2 added to their v). */
const shine = () => Fn(() => {
  const r = uv().sub(0.5).length().mul(2), f = r.mul(-5.2).exp().mul(smoothstep(1, 0.4, r)).mul(0.62), back = uv().y.sub(2), side = uv().x.sub(0.5).abs().mul(2), wide = back.mul(0.45).add(0.4);
  const jet = side.div(wide).pow(2).mul(-3.5).exp().mul(smoothstep(1, 0.55, side)).mul(back.mul(-3.6).exp()).mul(smoothstep(1, 0.6, back)).mul(back.mul(26).sub(clock.mul(3)).sin().mul(back.mul(-5).exp()).mul(0.22).add(1)).mul(0.34);
  return vec4(mix(vec3(0.09, 0.24, 0.5).mul(f), vec3(0.1, 0.27, 0.62).mul(jet), step(1.5, uv().y)).mul(clock.mul(31).sin().mul(0.05).add(0.95)), 0);
})();
const jetGlow = () => mergeGeometries(JETS.flatMap(([x, y, z, w]) => [new T.PlaneGeometry(w * 5, w * 5).translate(x, y, z + 0.22), ...[0, 1.57].map((a) => { const g = new T.PlaneGeometry(w * 3, w * 9).translate(0, w * 4.5, 0).rotateX(Math.PI / 2).rotateZ(a).translate(x, y, z), q = g.attributes.uv; for (let i = 0; i < q.count; i++) q.setY(i, q.getY(i) + 2); return g; })]))!;
function paintWorld(k: Look): void {
  world.low.value.copy(linear(k.low, 1.15)); world.high.value.copy(linear(k.high, 1.15)); world.cloud.value.copy(linear(k.cloud, 1.1)); world.air.value.copy(linear(k.air, 1));
  dim.value = Math.min(1, 0.16 / Math.max(...world.high.value.toArray())); // white ground must not outshine the fire
  world.clouds.value = k.clouds ?? 1; world.lava.value = k.glow ?? 0;
}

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
  private comets: Comet[] = [];
  private banks: T.Mesh[] = [];
  private mist: { mesh: T.Mesh; much: T.UniformNode<'float', number> }[] = [];
  private fallers: Faller[] = [];
  private brake = uniform(0);
  private power = uniform(0);
  private rags: { mesh: T.Mesh; y: number; much: T.UniformNode<'float', number> }[] = [];
  private dust: { mesh: T.Mesh; way: T.Vector3; much: T.UniformNode<'float', number> }[] = [];
  private clods!: T.InstancedMesh;
  private ways: T.Vector3[] = [];
  private bolts!: T.InstancedMesh;
  private shots: { at: T.Vector3; way: T.Vector3; from: number }[] = [];
  private disc = uniform(0);

  constructor() {
    (this.dome.material as T.MeshBasicNodeMaterial).fragmentNode = Fn(() => {
      const d = positionLocal.normalize(), k = d.dot(sun).max(0), away = k.min(1).acos();
      return vec4(heavens().add(mix(world.air, vec3(1, 0.96, 0.9), 0.75).mul(away.mul(-9).exp().mul(deck.mul(0.6).add(0.3)).add(away.mul(-34).exp().mul(1.6)).add(smoothstep(0.034, 0.03, away).mul(9))).mul(this.disc)), 1);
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
    const g2 = shell();
    this.falling = SLOTS.map((_, i) => new Comet(i + 11, g2, 30));
    for (const f of this.falling) this.ship.add(f.group);
  }

  private buildBurn(): void {
    const g = shell();
    this.comets = [0, 1, 2, 3].map((i) => new Comet(i + 1, g, 22));
    for (const c of this.comets) this.burn.add(c.group);
    [0, 1, 2].forEach((i) => {
      const map = cumulus(61 + i), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      m.fragmentNode = Fn(() => {
        const wob = noise(uv().mul(vec2(1.4, 0.7)).add(i * 0.3).add(clock.mul(0.006))).rg.sub(0.5).mul(0.028), q = texture(map, uv().add(wob)), eat = noise(uv().mul(vec2(5, 2.5)).add(i)).r;
        const away = positionWorld.normalize().dot(sun).min(1).acos(), near = away.mul(-3.4).exp();
        const lit = mix(world.air.mul(0.5).add(0.13), vec3(1.5, 1.47, 1.42), q.r.pow(1.5).mul(near.mul(0.75).add(0.5)).clamp(0, 1)).add(vec3(1.1, 1.05, 0.95).mul(near.pow(2.4)).mul(q.r).mul(0.8));
        return vec4(lit, smoothstep(0.12, 0.7, q.a.sub(eat.mul(0.16))));
      })();
      const b = new T.Mesh(new T.PlaneGeometry(1, 0.5).translate(0, -0.25, 0), m);
      b.renderOrder = -6 + i; b.frustumCulled = false;
      this.banks.push(b); this.burn.add(b);
    });
    for (let i = 0; i < 4; i++) { // haze that streams up past the camera
      const much = uniform(0), mesh = new T.Mesh(new T.PlaneGeometry(26, 26), rag(i * 0.23, mix(world.air.mul(0.8), vec3(1), 0.55), much));
      mesh.renderOrder = i % 2 ? 6 : -2; mesh.frustumCulled = false;
      this.mist.push({ mesh, much }); this.burn.add(mesh);
    }
  }

  private buildLand(): void {
    const dirt = new T.MeshBasicNodeMaterial(), { land } = this;
    dirt.fragmentNode = soil();
    const patch = (size: number, n: number, sink: (d: number) => number) => {
      const g = new T.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, heightAt(x, z) - HOME - sink(Math.max(Math.abs(x), Math.abs(z)))); }
      g.computeVertexNormals();
      return g;
    };
    land.add(new T.Mesh(mergeGeometries([patch(SIZE, 170, (d) => (d < INNER / 2 - 11 ? 8 : 0)), patch(INNER, 130, (d) => 1.4 * smooth(INNER / 2 - 45, INNER / 2, d))])!, dirt));
    // Boulders, and what the bots have put here.
    const r = new Rng(515), o = new T.Object3D(), ball = mergeVertices(new T.IcosahedronGeometry(1, 4).deleteAttribute('uv').deleteAttribute('normal')), bp = ball.attributes.position, v = new T.Vector3();
    for (let i = 0; i < bp.count; i++) { v.fromBufferAttribute(bp, i); const k = 0.84 + 0.24 * Math.sin(v.x * 3.1 + v.y * 2) * Math.cos(v.z * 2.7 - v.y) - 0.2 * Math.abs(Math.sin(v.x * 4.2 + v.z * 3.1 + v.y)) + 0.05 * Math.sin(v.x * 13 + v.z * 11); bp.setXYZ(i, v.x * k, v.y * k * 0.8, v.z * k); }
    ball.computeVertexNormals();
    const rock = new T.InstancedMesh(ball, dirt, 420);
    for (let i = 0; i < 420; i++) {
      const a = r.next() * 6.283, far = 4.5 + r.next() ** 2.2 * 420, x = Math.cos(a) * far, z = Math.sin(a) * far, s = (0.25 + r.next() ** 4 * 5) * (0.7 + far / 240);
      o.position.set(x, heightAt(x, z) - HOME + s * 0.05, z); o.rotation.set(r.next() * 6, r.next() * 6, r.next() * 6); o.scale.set(s, s * (0.6 + r.next() * 0.6), s * (0.7 + r.next() * 0.6)); o.updateMatrix(); rock.setMatrixAt(i, o.matrix);
    }
    land.add(rock);
    const STEEL: Skin = [0.05, 0.048, 0.05, 0.4], RUST: Skin = [0.13, 0.06, 0.035, 0.2], EYE: Skin = [1, 0.05, 0.02, 4];
    const post = join([block(STEEL, [9, 4, 6], [0, 1.6, 0], { top: [0.8, 0.8], cut: 0.6 }), block(RUST, [6.4, 0.5, 4], [0, 3.8, 0]), block(STEEL, [3, 1.6, 3], [0.8, 4.6, 0], { top: [0.7, 0.7] }), block(EYE, [4.6, 0.14, 0.24], [0, 4.1, 1.5], { cut: 0 }), block(EYE, [0.24, 0.14, 2.6], [-2.6, 4.1, 0], { cut: 0 }), tube(STEEL, 0.9, 5, [5.6, 2.4, 1.4], 'y', 0.7, 8), tube(EYE, 0.45, 0.12, [5.6, 4.96, 1.4], 'y', 0.45, 8), bar(RUST, [-4, 0.4, 3.4], [6, 0.4, 5.4], 0.7), bar(STEEL, [0.8, 5.2, 0.4], [1.6, 5.6, 4.4], 0.4)]);
    const iron = new T.MeshBasicNodeMaterial();
    iron.fragmentNode = plated(DUSK, { size: 7 });
    for (const [x, z, turn, s] of [[-26, -34, 0.5, 1], [31, -17, 2.1, 0.8], [-19, 39, 4, 0.9], [70, 60, 1, 1.4], [-78, -92, 3, 1.5], [52, -118, 0.2, 1.6], [-120, 40, 2.6, 1.5], [16, 128, 5, 1.7], [140, -60, 4.2, 1.8]]) {
      const m = new T.Mesh(post, iron); m.position.set(x, heightAt(x, z) - HOME - 0.6, z); m.rotation.y = turn; m.scale.setScalar(s); land.add(m);
    }
    // The four of them, from above.
    const metal = new T.MeshBasicNodeMaterial(), top = lid(), blade = flap();
    metal.fragmentNode = plated(DUSK, { fire: this.power.mul(0.5).add(0.25), size: 1.9 });
    const spots: [number, number, number][] = [[0, 0, 0], [-6.1, 8.5, 26], [7.4, -7.5, 34], [-9.5, -19, 47]];
    spots.forEach(([x, z, ahead], i) => {
      const group = new T.Group(), flaps: T.Group[] = [];
      group.add(new T.Mesh(top, metal));
      for (let k = 0; k < 3; k++) {
        const hinge = new T.Group(), a = Math.PI + (k * Math.PI * 2) / 3, turn = new T.Group();
        turn.rotation.y = a; hinge.position.set(0, -0.1, 0.86); hinge.add(new T.Mesh(blade, metal));
        for (const px of [-0.18, 0.18]) { const f = new T.Mesh(new T.PlaneGeometry(0.62, 1.5).translate(0, 0.75, 0).rotateX(Math.PI / 2), jet(k * 0.3 + i + px, this.power)); f.position.set(px, 0.07, 1.2); f.renderOrder = 6; hinge.add(f); }
        turn.add(hinge); group.add(turn); flaps.push(hinge);
      }
      const ray = new T.Mesh(new T.PlaneGeometry(19, 19).rotateX(-Math.PI / 2), rays(i * 0.31, this.brake));
      ray.position.y = -0.45; ray.renderOrder = 4; group.add(ray);
      const flash = uniform(0), blast = new T.Mesh(new T.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), burst(i * 0.4, flash));
      blast.position.y = 0.6; blast.renderOrder = 5; (blast.material as T.Material).depthTest = false; group.add(blast);
      const label = tagSprite(i);
      label.scale.set(0.93, 0.54, 1); label.position.set(1.7, 0.6, -0.9); label.center.set(0, 0.5); group.add(label);
      group.rotation.y = i * 0.7;
      label.position.applyAxisAngle(new T.Vector3(0, 1, 0), -i * 0.7);
      land.add(group);
      this.fallers.push({ group, flaps, at: new T.Vector3(x, heightAt(x, z) - HOME, z), ahead, hit: null, ray, flash, label });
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
    clod.fragmentNode = Fn(() => vec4(world.high.mul(0.35).add(0.02).mul(normalWorld.y.mul(0.5).add(0.7)).add(vec3(3, 0.9, 0.16).mul(instanceColor.r)), 1))();
    this.clods = new T.InstancedMesh(new T.TetrahedronGeometry(0.12, 1).scale(1, 0.6, 1.5), clod, 90); this.clods.frustumCulled = false; land.add(this.clods);
    for (let i = 0; i < 90; i++) { const a = r.next() * 6.283, out = 2 + r.next() * 7; this.ways.push(new T.Vector3(Math.cos(a) * out, 5 + r.next() * 15, Math.sin(a) * out)); this.clods.setColorAt(i, new T.Color(r.next() < 0.3 ? r.next() : 0, 0, 0)); }
    for (let i = 0; i < 12; i++) {
      const much = uniform(0), a = (i / 12) * 6.283 + r.next(), mesh = new T.Mesh(new T.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), rag(r.next(), mix(world.high, world.low, 0.3).mul(dim).mul(0.3).add(vec3(0.05, 0.034, 0.021)), much));
      mesh.renderOrder = 10 + i; this.dust.push({ mesh, way: new T.Vector3(Math.cos(a), 0.35 + r.next() * 1.1, Math.sin(a)), much }); land.add(mesh);
    }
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
      const s = t - (LEAVES[i] - SHOTS.ship), from = new T.Vector3(...SLOTS[i]).applyMatrix4(this.hull.matrixWorld), away = Math.max(0, s);
      c.group.visible = s > 0;
      c.group.position.set(from.x + away * 0.12 * (i - 1.5), from.y - 1.2 - 13 * away - 6 * away * away, from.z + (i - 1.5) * 0.4);
      c.group.scale.setScalar(0.3); c.heat.value = smooth(0, 0.5, s);
      c.group.children[1].scale.y = 0.15 + 0.85 * smooth(0, 0.9, s);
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
      o.children[1].scale.y = lerp(1, 0.6, cool);
    });
    // The clouds stand on the horizon and grow as you sink to them.
    this.banks.forEach((b, i) => {
      const far = 900 - i * 170, wide = far * [1.5, 1.25, 1.5][i];
      b.scale.set(wide, wide * [1, 0.9, 0.62][i], 1);
      b.position.set(far * [0.34, 0.3, -0.05][i], far * lerp([-0.16, -0.26, -0.3][i], [0.3, 0.17, 0.0][i], smooth(0.25, 1, k)), -far);
    });
    this.mist.forEach(({ mesh, much }, i) => {
      const z = [-30, -7, -44, -13][i], go = (t * [0.42, 1.1, 0.3, 0.8][i] + i * 0.37) % 1;
      mesh.position.set([3, -2.4, -6, 3][i], lerp(-1.05, 1.05, go) * -z * 0.8 , z).applyMatrix4(this.camera.matrixWorld);
      mesh.quaternion.copy(this.camera.quaternion);
      mesh.scale.setScalar(-z / 22);
      much.value = Math.sin(go * Math.PI) * smooth(0.5, 0.85, k) * [0.5, 0.3, 0.55, 0.34][i];
    });
    this.white.value = 0.25 * smooth(0.88, 1, k);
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
      f.ray.scale.setScalar(lerp(0.3, 1, smooth(0, 22, own))); // near the ground it would cut into it
      if (!down) f.hit = null; else f.hit ??= t;
      f.flash.value = f.hit === null ? 0 : Math.exp(-(t - f.hit) * 3.2);
      f.group.position.set(f.at.x * (1 + own * 0.0016) + 0.06 * Math.sin(t * 2.1 + i * 2), f.at.y + own + (down ? 0.5 : 1.9), f.at.z * (1 + own * 0.0016) + 0.06 * Math.cos(t * 1.7 + i));
      f.group.rotation.x = down ? 0.05 * (i - 1) : 0.03 * Math.sin(t * 2.3 + i); f.group.rotation.z = 0.03 * Math.sin(t * 1.9 + i * 3);
      for (const h of f.flaps) h.rotation.x = lerp(1.45, -0.12, smooth(cut + i * 0.05 - 0.05, cut + 0.16 + i * 0.05, t)) + 0.02 * Math.sin(t * 40 + i) * brake;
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
    this.dust.forEach(({ mesh, way, much }) => {
      const pre = smooth(26, 3, high), out = after ? 1.2 + 6.5 * (1 - Math.exp(-after * 3.4)) : 2.6; // the jets already blow dust before you are down
      mesh.position.set(way.x * out, 0.4 + (after ? way.y * out * 1.1 : 0.2), way.z * out);
      mesh.scale.setScalar(after ? 0.9 + 1.7 * (1 - Math.exp(-after * 3)) : 0.9);
      much.value = after ? 1.3 * smooth(0, 0.1, after) : 0.45 * pre;
    });
    this.white.value = after ? 0.42 * Math.exp(-after * 12) : 0.12 * kick;
  }
}
