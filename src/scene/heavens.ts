import * as T from 'three/webgpu';
import { Fn, atan, attribute, cameraPosition, float, fwidth, mix, normalWorld, positionGeometry, positionLocal, positionWorld, rand, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHIP } from '../game/squad';
import { mottle } from './daylight';
import { JETS, destroyer, nameplate } from './destroyer';
import { LOOKS, type Look } from './planet';
import { faced, inSun, plating, sunlit, unshut, type Crowd, type Sunlit } from './plating';
import { CROWD, orbital } from './skytex';

/** Space, a planet under you, and the light both throw on steel. Everything here lights itself, so the shots can share one scene. */

type Float = T.Node<'float'>;
type Vec2 = T.Node<'vec2'>;
type Vec3 = T.Node<'vec3'>;
export const noise = (at: Vec2) => texture(mottle, at);
/** Added to what is behind it, and with alpha also covering it: fire and smoke in one. */
export const fiery = (m: T.MeshBasicNodeMaterial) => Object.assign(m, { transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor });
const linear = ([r, g, b]: readonly number[], k = 1) => { const c = new T.Color().setRGB(r / 255, g / 255, b / 255, T.SRGBColorSpace); return new T.Vector3(c.r * k, c.g * k, c.b * k); };

/** What the planet looks like, for every material in here. */
export const world = { low: uniform(new T.Vector3()), high: uniform(new T.Vector3()), cloud: uniform(new T.Vector3()), air: uniform(new T.Vector3()), clouds: uniform(1), lava: uniform(0) };
/** How high we are, in planets; which way the sun is; how far the ground has gone by; and how bright the dust in space is. */
export const alt = uniform(0.1), sun = uniform(new T.Vector3(0, 0.1, -1)), gone = uniform(0), nebula = uniform(0), fires = uniform(1), clock = uniform(0), deck = uniform(0), dim = uniform(1);
/** What space looks like where there is nothing. */
export const EMPTY = new T.Vector3(0.0025, 0.0035, 0.005), empty = uniform(EMPTY.clone());
export const UP = new T.Vector3(0, 1, 0), SUN_SHIP = new T.Vector3(-0.5, 0.62, 0.6).normalize();
/** How the ship hangs in the first shot. */
export const TURN = new T.Euler(0.2, -0.98, 0.07, 'YXZ');

/** Space, the planet's edge and its ground, all worked out from the way you look: straight up is +y. */
export const heavensAlong = (look: Vec3): Vec3 => Fn(() => {
  const d = look.normalize(), up = alt.add(1), sky = (at: Vec2) => texture(orbital, at);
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
  const soil = mix(world.high.mul(noise(s.mul(6.1)).r.mul(0.9).add(0.55)).mul(smoothstep(0.52, 0.86, land).mul(0.5).add(0.8)), world.high.mul(land.mul(1.5).add(0.25)), bare), ground = mix(world.low.mul(1.35).mul(world.lava.mul(3).min(1).mul(0.93).oneMinus()), soil.mul(1.1), dry);
  const glint = d.negate().add(sun).normalize().dot(n).max(0).pow(90).mul(dry.oneMinus()).mul(world.lava.oneMinus()).mul(bare.oneMinus());
  const shadow = smoothstep(0.06, 0.4, c2).mul(world.clouds).mul(0.66).oneMinus(), under = world.air.mul(0.2).mul(day);
  const below = ground.mul(beam.mul(relief).mul(shadow).mul(1.25).add(under)).add(beam.mul(glint).mul(shadow).mul(0.5));
  const above = world.cloud.mul(beam.mul(shaped).mul(1.7).add(world.air.mul(0.24).mul(day)));
  // A sea of lava: black crust that drifts, cracks that glow between the rafts, and a few lakes where it lies open.
  const bend = noise(s.mul(5)).rg.sub(0.5).mul(0.07), crack = (k: number, w: number) => noise(s.add(bend).mul(k)).r.sub(0.5).abs().mul(w).oneMinus().max(0), open = smoothstep(0.58, 0.78, noise(s.mul(3.1).add(0.4)).r.mul(0.6).add(noise(s.mul(11)).g.mul(0.4))), vein = crack(6.5, 9).pow(2).add(crack(17, 6).pow(2).mul(0.7)).mul(noise(s.mul(2.3).add(0.7)).g.mul(2.2).sub(0.5).clamp(0.08, 1.4));
  const lava = mix(world.low, vec3(1.1, 0.42, 0.09), vein.mul(0.5).min(1)).mul(dry.oneMinus().mul(world.lava)).mul(vein.mul(2.6).add(open.mul(1.5)).add(noise(s.mul(29)).r.mul(0.12)));
  // People and the war: towns that light up after dark, and whole fronts on fire, in clusters, some of it seen through the clouds.
  const veil = thick.mul(0.85).oneMinus(), towns = sky(s.mul(3.7).add(0.27)).y, ruin = sky(turn(s).mul(5.3).add(0.55)).y, dark = smoothstep(0.24, -0.02, high);
  const front = smoothstep(0.56, 0.7, noise(s.mul(1.15).add(0.62)).r.mul(0.65).add(noise(s.mul(4.3)).g.mul(0.35))), beat = noise(vec2(clock.mul(0.35), 0.4).add(s.mul(9))).r.mul(1.7).add(0.1), blaze = ruin.pow(1.2).mul(front).mul(beat);
  const lamps = vec3(2.6, 1.4, 0.55).mul(towns.pow(1.6)).mul(dry.mul(0.92).add(0.08)).mul(dark).mul(veil).add(vec3(3.4, 0.72, 0.09).mul(blaze).add(vec3(2.4, 1.7, 0.8).mul(blaze.pow(3))).mul(dark.mul(0.75).add(0.4)).mul(veil.mul(0.8).add(0.2))).mul(fires);
  // Air: thin overhead and thick at the edge, blue-white by day and red where the sun goes down.
  const depth = float(1).sub(float(-0.06).div(slant.add(0.02)).exp()), dusk = mix(world.air.mul(1.25).add(0.05), vec3(0.85, 0.34, 0.13), low.mul(0.5)).mul(day), haze = depth.mul(0.93).clamp(0, 1);
  // Low over the clouds they are a sea of white, far too fine to see from orbit.
  const s2 = turn(s), glow = toSun.pow(6).mul(0.9).add(0.55), sea1 = noise(s2.mul(29)).r.mul(0.5).add(noise(s2.mul(vec2(71, 90))).g.mul(0.3)).add(noise(s2.mul(190)).r.mul(0.2)), foam = mix(world.air.mul(0.42).add(0.05), vec3(0.95, 0.95, 0.96), smoothstep(0.3, 0.72, sea1)).mul(glow.mul(0.6).add(0.25));
  const orbiting = mix(mix(below, above, thick.mul(0.94)).add(lava.mul(veil)), dusk, haze).add(lamps.mul(haze.oneMinus())), low1 = mix(foam, world.air.mul(glow).mul(1.5), slant.mul(-4.2).exp().mul(0.92).clamp(0, 1));
  // The rim: a white line on the ground, then the color of this air, fading fast into black.
  const off = near.sub(1).max(0).add(d.y.max(0).mul(0.034)), edge = d.mul(b).add(vec3(0, up, 0)).normalize().dot(sun), round = smoothstep(-0.16, 0.3, edge), tint = mix(vec3(1.5, 0.45, 0.1), mix(world.air, vec3(1), 0.45).mul(1.7), smoothstep(-0.05, 0.34, edge)), thin = mix(float(0.0062), float(0.016), deck);
  const rim = tint.mul(off.div(thin.mul(-0.32)).exp()).mul(0.8).add(world.air.mul(off.div(thin.negate()).exp()).mul(1.5)).add(world.air.mul(off.div(thin.mul(-3.4)).exp()).mul(0.2)).mul(round.mul(toSun.pow(3).mul(1.1).add(0.75))).mul(smoothstep(0.02, 0.12, world.air.length()));
  return mix(space.mul(off.div(thin.negate()).exp().oneMinus().max(0.05)), mix(orbiting, low1, deck), inside).add(rim.mul(inside.oneMinus()));
})() as unknown as Vec3;
export const heavens = (): Vec3 => heavensAlong(positionLocal);

/** How a painted thing is lit. `sunny` is how strong the sun is, `fire` how much light comes from flames under it, `size` how much of it one picture of plating covers, and `bump` how deep that is. `turned` is where the sun is as the thing itself sees it. */
interface Plated { fire?: Float | number; sunny?: number; size?: number; bump?: number; /** How much of the plating is painted over, 0 to 1. */ calm?: number; near?: Crowd; shade?: Sunlit; at?: Vec3; copies?: boolean; /** Black from fire, 0 to 1. */ char?: Float; /** How bright its lamps and hot parts are. */ power?: Float; /** What it gives off itself. */ ember?: Vec3 }
/** The ship, the pods, and what stands on the ground: painted plate in hard light, with the planet's shine from below and next to nothing from above. */
export const plated = (toward: T.Vector3 | Vec3, { fire = 0, sunny = 1, size = 2.6, bump = 1, calm = 0, near, shade, at = positionLocal, copies = false, char, ember, power = float(1) }: Plated = {}) => Fn(() => {
  const skin = attribute<'vec4'>('skin', 'vec4'), face = faced(), light = toward instanceof T.Vector3 ? vec3(toward.x, toward.y, toward.z) : toward, eye = cameraPosition.sub(positionWorld).normalize();
  const k = plating(size, copies ? 0 : smoothstep(0.2, 0.1, skin.r.sub(skin.b)).mul(bump).mul(0.62), 1, calm) /* narrow painted edges stay flat */, n = copies ? normalWorld : k.normal, glow = smoothstep(1.2, 1.6, skin.a), gloss = skin.a.min(1);
  // Paint: sheets of it that aged apart, then plate by plate, then streaks and soot that run along, and bare metal on the edges.
  const sheet = noise(face.div(size * 3.1)).r, grime = noise(face.div(size).mul(vec2(0.55, 2.6)).add(0.3)).g, drip = noise(face.div(size).mul(vec2(3.7, 0.42))).r, speck = noise(face.div(size * 0.11)).g;
  const age = smoothstep(0.34, 0.66, sheet).mul(0.3).add(0.84), soot = smoothstep(0.46, 0.7, grime.mul(0.6).add(drip.mul(0.4))).mul(0.5).oneMinus();
  const chips = smoothstep(0.68, 0.84, k.tone.add(speck.sub(0.5).mul(0.3))).mul(gloss), clean = mix(skin.rgb.mul(k.tone.mul(1.25).add(0.12)).mul(age).mul(soot).mul(speck.mul(0.3).add(0.85)), vec3(0.3, 0.31, 0.33), chips.mul(0.35)), coat = char ? mix(clean, vec3(0.011, 0.01, 0.0095), char) : clean;
  const open = near ? unshut(near) : float(1), gap = open.mul(k.open), lit = shade ? inSun(shade, at) : float(1);
  const key = n.dot(light).max(0).mul(smoothstep(0, 0.06, normalWorld.dot(light))).mul(lit), below = n.y.mul(-0.5).add(0.5), hot = vec3(3.2, 1.15, 0.28).mul(fire);
  const lamp = vec3(3.7, 3.5, 3.2).mul(sunny).mul(key).add(world.air.mul(below.pow(1.6)).mul(1.15).mul(gap)).add(vec3(0.02, 0.025, 0.036).mul(gap)).add(hot.mul(below).mul(gap));
  // What a satin coat mirrors: a black sky, the bright edge of the planet, and its ground.
  const back = eye.negate().reflect(n), rim = n.dot(eye).max(0).oneMinus().pow(5), mirror = world.air.mul(smoothstep(0.32, -0.12, back.y)).mul(1.1).add(hot.mul(smoothstep(0.2, -0.6, back.y)).mul(0.35)), rough = k.tone.mul(0.7).add(speck.mul(0.5));
  const shine = vec3(4.2 * sunny).mul(n.dot(light.add(eye).normalize()).max(0).pow(mix(float(70), float(16), rough.clamp(0, 1)))).mul(key.min(1)).mul(gloss).mul(rough.oneMinus().max(0.15)).mul(0.55);
  return vec4(mix(coat.mul(lamp).add(shine).add(mirror.mul(rim.mul(0.7).add(0.05)).mul(gloss).mul(gap)), skin.rgb.mul(skin.a).mul(power), glow).add(ember ?? vec3(0)), 1);
})();
const suns = new Map<string, Sunlit>();
/** What the sun reaches of your ship, for a sun as the ship sees it. Worked out once. */
export function shipShade(own: T.Vector3): Sunlit {
  const key = own.toArray().map((v) => v.toFixed(3)).join();
  if (!suns.has(key)) suns.set(key, sunlit(destroyer(), own, 1408));
  return suns.get(key)!;
}
/** Your ship's paint, for a sun and a way the ship is turned: its shadows stay as long as it does not turn. */
export const shipPaint = (toward: T.Vector3, turned = new T.Euler(), sunny = 1): T.Node<'vec4'> =>
  plated(toward, { sunny, near: CROWD, shade: shipShade(toward.clone().applyQuaternion(new T.Quaternion().setFromEuler(turned).invert()).normalize()), at: positionGeometry });

/** The planet and one ship over it, for other scenes with a look outside. `hold` puts the sky the way this view wants it. */
export function orbit(toward = SUN_SHIP, sunny = 1): { dome: T.Mesh; /** How hot the torn edges of what has `paint` on it still are. */ heat: T.UniformNode<'float', number>; hull: (turned?: T.Euler) => T.Group; paint: T.Material; hold: (t: number, sky?: Partial<Sky>) => void } {
  const dome = new T.Mesh(new T.SphereGeometry(3000, 48, 32), new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, depthTest: false, fog: false })), paint = new T.MeshBasicNodeMaterial({ fog: false }), jets = fiery(new T.MeshBasicNodeMaterial({ fog: false })), heat = uniform(1);
  (dome.material as T.MeshBasicNodeMaterial).fragmentNode = Fn(() => vec4(heavens(), 1))();
  dome.renderOrder = -10; dome.frustumCulled = false;
  paint.fragmentNode = plated(toward, { sunny, copies: true, size: 1.7, power: heat });
  jets.fragmentNode = shine();
  const g = destroyer(), glow = jetGlow(), sign = named(toward, sunny);
  return {
    dome, paint, heat, hull: (turned) => { const s = new T.Group(), own = new T.MeshBasicNodeMaterial({ fog: false }); own.fragmentNode = shipPaint(toward, turned, sunny); s.add(new T.Mesh(g, own), new T.Mesh(glow, jets), sign()); return s; },
    hold: (t, { biome = 'tundra', high = 0.055, dust = 0.35, from = 0.9, blue = null, tall = 1 } = {}) => { empty.value.copy(blue ?? EMPTY); paintWorld(LOOKS[biome ?? 'tundra'] ?? LOOKS.tundra); clock.value = t; alt.value = high; nebula.value = dust; fires.value = 1; deck.value = 0; gone.value = from + t * 0.003; sun.value.set(toward.x, toward.y * tall, toward.z).applyAxisAngle(UP, -dome.rotation.y).normalize(); },
  };
}
/** What is under you, how high you are in planets, how much dust there is between the stars, and over which part of it you are. */
interface Sky { biome: string | null; high: number; dust: number; from: number; blue: T.Vector3 | null; /** How high the planet's sun stands, next to the one on the ship. */ tall: number }
/** The name on the deck, in worn yellow paint. */
export function named(toward: T.Vector3, sunny = 1): () => T.Mesh {
  const { map, geometry } = nameplate(SHIP), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, map });
  m.fragmentNode = Fn(() => vec4(vec3(0.8, 0.56, 0.015).mul(vec3(2.9, 2.85, 2.7).mul(Math.max(0, toward.y) * sunny).add(world.air.mul(0.46)).add(0.06)), texture(map, uv()).a))();
  return () => new T.Mesh(geometry, m);
}
/** The blue behind the engines: a glow in every mouth, and a plume that thins out behind it (its cards have 2 added to their v). */
export const shine = () => Fn(() => {
  const r = uv().sub(0.5).length().mul(2), f = r.mul(-5.2).exp().mul(smoothstep(1, 0.4, r)).mul(0.62), back = uv().y.sub(2), side = uv().x.sub(0.5).abs().mul(2), wide = back.mul(0.45).add(0.4);
  const jet = side.div(wide).pow(2).mul(-3.5).exp().mul(smoothstep(1, 0.55, side)).mul(back.mul(-3.6).exp()).mul(smoothstep(1, 0.6, back)).mul(back.mul(26).sub(clock.mul(3)).sin().mul(back.mul(-5).exp()).mul(0.22).add(1)).mul(0.34);
  return vec4(mix(vec3(0.09, 0.24, 0.5).mul(f), vec3(0.1, 0.27, 0.62).mul(jet), step(1.5, uv().y)).mul(clock.mul(31).sin().mul(0.05).add(0.95)), 0);
})();
export const jetGlow = () => mergeGeometries(JETS.flatMap(([x, y, z, w]) => [new T.PlaneGeometry(w * 5, w * 5).translate(x, y, z + 0.22), ...[0, 1.57].map((a) => { const g = new T.PlaneGeometry(w * 3, w * 9).translate(0, w * 4.5, 0).rotateX(Math.PI / 2).rotateZ(a).translate(x, y, z), q = g.attributes.uv; for (let i = 0; i < q.count; i++) q.setY(i, q.getY(i) + 2); return g; })]))!;
export function paintWorld(k: Look): void {
  world.low.value.copy(linear(k.low, 1.15)); world.high.value.copy(linear(k.high, 1.15)); world.cloud.value.copy(linear(k.cloud, 1.1)); world.air.value.copy(linear(k.air, 1));
  dim.value = Math.min(1, 0.16 / Math.max(...world.high.value.toArray())); // white ground must not outshine the fire
  world.clouds.value = k.clouds ?? 1; world.lava.value = k.glow ?? 0;
}

