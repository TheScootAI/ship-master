import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, instanceColor, mix, normalLocal, normalWorld, positionLocal, positionView, positionWorld, smoothstep, step, texture, time, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { sunward } from './bots3d';
import { SUN } from './outlands';
import { noiseTexture } from './planet';
import { Rng } from '../game/rng';

/**
 * The planet as a person sees it, for when you fly low with Eagle-1: late sun,
 * blue shade, haze and drifting cloud. The strikes from orbit use the heat
 * camera instead.
 */

type Float = T.Node<'float'>;
type Vec2 = T.Node<'vec2'>;
type Vec3 = T.Node<'vec3'>;

const SUNLIGHT = vec3(4.2, 2.95, 1.75), SHADE = vec3(0.21, 0.3, 0.46), BOUNCE = vec3(0.13, 0.1, 0.07);
/** How thick the air is. None for the strikes from orbit. */
export const haze = uniform(0);

/** Soft noise that repeats without a seam, far cheaper than working it out per pixel: two kinds in red and green, and in blue how the red one is lit from the sun's side. */
export const mottle = (() => {
  const N = 256, a = noiseTexture(301), b = noiseTexture(302), d = new Uint8Array(N * N * 4);
  const sx = SUN.x * 5.5, sz = SUN.z * 5.5;
  for (let i = 0; i < N * N; i++) {
    const x = i % N, y = Math.floor(i / N), from = a[((Math.round(y + sz) + N) % N) * N + ((Math.round(x + sx) + N) % N)];
    d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 2] = Math.max(0, Math.min(1, 0.5 + (a[i] - from) * 2)) * 255; d[i * 4 + 3] = 255;
  }
  const t = new T.DataTexture(d, N, N);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
})();
/** Dry grass from above: thousands of blades, some in the light and some in shade. */
const blades = (() => {
  const N = 512, c = document.createElement('canvas'), g = c.getContext('2d')!, r = new Rng(88);
  c.width = c.height = N;
  g.fillStyle = '#6a6a6a';
  g.fillRect(0, 0, N, N);
  g.lineCap = 'round';
  for (let i = 0; i < 2100; i++) { // tufts, each a small fan
    const x = r.next() * N, y = r.next() * N, turn = r.next() * 6.283, many = 3 + Math.floor(r.next() * 5), base = r.next();
    for (let k = 0; k < many; k++) {
      const a = turn + (r.next() - 0.5) * 2.4, l = 5 + r.next() * 13, v = Math.round(255 * Math.min(1, 0.12 + base * 0.55 + r.next() * 0.33));
      g.strokeStyle = `rgba(${v},${v},${v},.75)`;
      g.lineWidth = 0.7 + r.next() * 1.1;
      for (const ox of x < 20 ? [0, N] : x > N - 20 ? [0, -N] : [0]) for (const oy of y < 20 ? [0, N] : y > N - 20 ? [0, -N] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); }
    }
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
})();
export const noise = (at: Vec2, meters: number) => texture(mottle, at.div(meters));

export const toEye = () => cameraPosition.sub(positionWorld).normalize();
/** How much a look this way is into the sun. */
const intoSun = (dir: Vec3): Float => dir.xz.normalize().dot(sunward.xz.normalize()).mul(0.5).add(0.5);
/** The color of far-off air. */
export const air = (dir: Vec3): Vec3 => mix(vec3(0.27, 0.36, 0.46), vec3(0.92, 0.62, 0.37), intoSun(dir).pow(4).mul(0.72));

/** Haze over distance, thicker down in the valleys. */
export const hazeOver = Fn(() => {
  const far = positionView.length().mul(haze), low = positionWorld.y.div(-26).exp().min(1.5).mul(0.55).add(0.6);
  return vec4(air(toEye().negate()), float(1).sub(far.mul(low).pow(1.35).negate().exp()));
});

/** Broken cloud, lit from the side. `dir` is the way you look. */
export const sky = Fn(([dir]: [Vec3]) => {
  const up = dir.y.max(0), sheet = dir.xz.div(up.add(0.16)), drift = time.mul(0.0012);
  const big = texture(mottle, sheet.mul(0.052).add(drift)).r, small = texture(mottle, sheet.mul(0.19).add(drift.mul(1.7))).g;
  const thick = smoothstep(0.42, 0.68, big.mul(0.68).add(small.mul(0.32))).mul(smoothstep(0.015, 0.16, up));
  const lit = texture(mottle, sheet.mul(0.052).add(drift).add(sunward.xz.mul(0.012))).r.sub(big).mul(-5).add(0.6).clamp(0, 1);
  const clear = mix(vec3(0.075, 0.17, 0.36), air(dir), up.mul(-5.5).exp());
  const cloud = mix(vec3(0.34, 0.37, 0.43), vec3(1.25, 1.03, 0.82), lit).mul(intoSun(dir).mul(0.35).add(0.8));
  const sun = dir.dot(sunward).max(0);
  return mix(clear, mix(cloud, air(dir), up.mul(-7).exp()), thick.mul(0.88)).add(vec3(1.4, 0.85, 0.42).mul(sun.pow(24)).mul(0.45)).add(vec3(5, 4, 2.6).mul(smoothstep(0.9993, 0.9997, sun)));
}, { dir: 'vec3', return: 'vec3' });

/** The light of one enormous explosion, for everything near it. */
export const glare = { at: uniform(new T.Vector3()), power: uniform(0) };
const glareOn = (normal: Vec3): Vec3 => {
  const to = glare.at.sub(positionWorld), far = to.length();
  return vec3(1, 0.6, 0.2).mul(glare.power.div(far.mul(far).mul(0.00055).add(1))).mul(normal.dot(to.div(far.max(1))).mul(0.7).add(0.3).max(0.06));
};

/** What light does to a surface. `open` is 0 where something keeps the sun off it. */
export const light = (open: Float | number = 1, wrap = 0): Vec3 => {
  const cloud = smoothstep(0.47, 0.62, noise(positionWorld.xz.add(time.mul(5)), 1500).g).mul(0.62).oneMinus();
  const sun = normalWorld.dot(sunward).add(wrap).div(1 + wrap).max(0).mul(open).mul(cloud);
  return SUNLIGHT.mul(sun).add(mix(BOUNCE, SHADE, normalWorld.y.mul(0.5).add(0.5))).add(glareOn(normalWorld));
};

/** Bare ground, dry grass, rock on the steep parts, a dirt road, and snow up high. */
export function ground(gravel: T.Texture, open: Float, char: Float): Vec3 {
  const at = positionLocal.xz, wide = noise(at, 460), mid = noise(at.add(37), 97), fine = noise(at.add(11), 21);
  // Small rises and hollows the mesh is too coarse for, shaded by how the noise falls away from the sun.
  const lumps = mid.b.sub(0.5).mul(1.9).add(fine.b.sub(0.5).mul(1.5)).add(wide.b.sub(0.5).mul(3).mul(smoothstep(40, 110, positionLocal.y))).add(1).clamp(0.45, 1.5), tufts = noise(at, 9).g;
  const straw = texture(blades, at.div(9.5)).r.mul(texture(blades, vec2(at.y, at.x.negate()).div(23.7)).r.add(0.42)).mul(2.3);
  const stones = texture(gravel, at.div(11)).r.mul(texture(gravel, at.div(29).add(0.37)).r).mul(3.6);
  const off = at.y.mul(0.045).add(0.6).sin().mul(9).add(at.y.mul(0.11).sin().mul(4)).sub(at.x).abs().add(fine.r.sub(0.5).mul(1.6));
  const road = float(1).sub(smoothstep(2, 3.5, off)), ruts = off.sub(1.1).div(0.34).pow(2).negate().exp().mul(road);
  const grass = smoothstep(0.4, 0.56, wide.r.mul(0.45).add(mid.g.mul(0.36)).add(fine.g.mul(0.19))).mul(road.oneMinus());
  const soil = mix(vec3(0.2, 0.125, 0.07), vec3(0.36, 0.245, 0.145), mid.r.mul(0.6).add(fine.r.mul(0.6)).clamp(0, 1));
  const turf = mix(vec3(0.052, 0.082, 0.03), vec3(0.2, 0.172, 0.075), smoothstep(0.34, 0.66, wide.g.mul(0.42).add(mid.r.mul(0.38)).add(tufts.mul(0.2)))).mul(tufts.mul(0.9).add(0.55));
  const rock = mix(vec3(0.13, 0.115, 0.105), vec3(0.3, 0.26, 0.225), fine.g);
  const steep = smoothstep(0.1, 0.32, normalWorld.y.oneMinus().add(fine.r.sub(0.5).mul(0.12)));
  const snow = smoothstep(80, 125, positionLocal.y.add(mid.r.mul(70)).sub(35)).mul(smoothstep(0.7, 0.84, normalWorld.y.add(fine.r.sub(0.5).mul(0.25)).add(mid.g.sub(0.5).mul(0.3))));
  const packed = mix(vec3(0.38, 0.285, 0.19), vec3(0.2, 0.14, 0.09), ruts);
  const bare = mix(mix(mix(soil, turf, grass.mul(0.92)), packed, road), rock, steep);
  const grit = mix(mix(stones.pow(1.1).mul(0.85).add(0.2), straw.mul(0.5).add(0.56), grass), stones.mul(0.3).add(0.72), road);
  return mix(bare.mul(grit), vec3(0.4, 0.43, 0.48).mul(fine.g.mul(0.5).add(0.75)), snow).mul(char).mul(light(open.mul(lumps)));
}

const cache = new Map<string, T.MeshBasicNodeMaterial>();
const made = (key: string, color: () => Vec3, side: T.Side = T.FrontSide): T.MeshBasicNodeMaterial => {
  let m = cache.get(key);
  if (!m) {
    m = new T.MeshBasicNodeMaterial({ side });
    // Straight to the output: the color given to each copy is its heat, which means something else here.
    m.fragmentNode = Fn(() => vec4(color(), 1))();
    cache.set(key, m);
  }
  return m;
};
const temp = () => attribute<'float'>('temp', 'float');
/** The sun caught on something hard. */
const shine = (sharp: number, much: number): Vec3 => SUNLIGHT.mul(normalWorld.dot(sunward.add(toEye()).normalize()).max(0).pow(sharp).mul(much));
/** Patches fixed to the thing itself, not to the world. */
const patches = (meters: number) => texture(mottle, positionLocal.xz.add(positionLocal.y.mul(0.7)).div(meters)).rg;
/** Sprays of needles, going around the trunk. */
const needles = (): Float => { const p = positionLocal; return smoothstep(0.34, 0.66, texture(mottle, vec2(p.x.div(p.z.abs().add(p.x.abs()).add(0.05)).mul(0.42).add(p.z.sign().mul(0.3)), p.y.mul(0.075).add(p.xz.length().mul(0.05)))).r).mul(0.85).add(0.55); };

/** Dark gunmetal and rust, with eyes and vents that burn red. A wreck glows, then goes black. */
export const metal = () => made('metal', () => {
  const warm = temp(), alive = instanceColor.r, whole = smoothstep(0.05, 0.9, alive), worn = patches(14);
  const plate = mix(vec3(0.03, 0.031, 0.035), vec3(0.17, 0.16, 0.15), warm.clamp(0, 1).pow(1.6)), rust = vec3(0.23, 0.085, 0.035);
  const bone = smoothstep(1.07, 1.1, warm).mul(smoothstep(1.2, 1.25, warm).oneMinus()); // a bare steel skull
  const paint = mix(mix(plate, rust, smoothstep(0.5, 0.62, worn.r).mul(0.75)), vec3(0.4, 0.375, 0.34), bone).mul(whole.mul(0.72).add(0.28));
  const vent = smoothstep(1.25, 1.45, warm).mul(whole), eyes = vent.mul(smoothstep(-0.16, -0.05, positionLocal.z).oneMinus().mul(0.94).add(0.06));
  const rim = normalWorld.dot(toEye()).abs().oneMinus().max(0).pow(3);
  return paint.mul(light()).add(shine(28, 0.5).mul(whole)).add(vec3(0.3, 0.36, 0.44).mul(rim).mul(whole.mul(0.3))).mul(eyes.mul(0.9).oneMinus()).add(vec3(2.1, 0.07, 0.025).mul(eyes)).add(vec3(0.3, 0.75, 0.03).mul(instanceColor.g.sub(instanceColor.r).max(0)).mul(rim.mul(1.5).add(0.45))).add(vec3(0.75, 0.12, 0.012).mul(alive.sub(1.1).max(0)).mul(smoothstep(0.46, 0.66, patches(3).g).mul(1.5).add(0.12)));
});
/** Black armor with yellow on it, and a cape in the player's own color. */
export const armor = () => made('armor', () => {
  const warm = temp(), own = instanceColor.sub(0.5).max(0), alive = smoothstep(0.1, 0.5, instanceColor.g);
  const cape = float(1).sub(smoothstep(0.46, 0.5, warm)), helmet = smoothstep(1.4, 1.5, warm);
  const plate = smoothstep(0.68, 0.72, warm), trim = smoothstep(0.84, 0.87, warm).mul(smoothstep(1.2, 1.3, warm).oneMinus()), visor = smoothstep(1.58, 1.62, warm);
  const kit = mix(mix(mix(vec3(0.035, 0.036, 0.04), vec3(0.1, 0.1, 0.105), plate), vec3(0.62, 0.4, 0.035), trim), vec3(0.12, 0.12, 0.125), helmet);
  const eye = toEye(), rim = normalWorld.dot(eye).abs().oneMinus().max(0).pow(3);
  const lit = mix(kit, own.mul(0.75).add(0.04), cape).mul(light(1, 0.3)).add(shine(24, 0.3).mul(cape.oneMinus())).add(vec3(0.3, 0.36, 0.44).mul(rim).mul(0.35));
  return mix(lit, vec3(0.9, 0.5, 0.06).mul(rim.add(0.25)), visor).mul(alive.mul(0.85).add(0.15));
});
/** Things that stand around. `usual` is the heat a normal one was given, so the odd ones come out a little lighter or darker. */
const still = (key: string, usual: number, color: (odd: Float) => Vec3, wrap = 0, side: T.Side = T.FrontSide) => () => made(key, () => color(instanceColor.r.div(usual)).mul(light(1, wrap)), side);
export const rock = still('rock', 0.07, (odd) => mix(mix(vec3(0.12, 0.105, 0.095), vec3(0.34, 0.295, 0.25), patches(5).r), vec3(0.1, 0.12, 0.04), smoothstep(0.62, 0.95, normalWorld.y).mul(patches(3).g).mul(0.9)).mul(odd.mul(0.5).add(0.5)).mul(temp().mul(0.6).add(0.4)));
export const stone = still('stone', 0.07, (odd) => mix(vec3(0.12, 0.105, 0.092), vec3(0.24, 0.205, 0.17), patches(2).r).mul(odd.mul(0.4).add(0.6)));
export const wall = still('wall', 0.095, (odd) => mix(vec3(0.3, 0.235, 0.17), vec3(0.58, 0.47, 0.35), noise(positionWorld.xz.add(positionWorld.y), 14).g).mul(odd.mul(0.6).add(0.4)).mul(smoothstep(-0.45, 0.5, positionLocal.y).mul(0.6).add(0.4)));
export const scrub = still('scrub', 0.14, (odd) => mix(vec3(0.05, 0.062, 0.022), vec3(0.15, 0.135, 0.05), odd.mul(0.6).clamp(0, 1)), 0.4);
const pine = (odd: Float) => mix(vec3(0.032, 0.056, 0.026), vec3(0.11, 0.108, 0.035), odd.sub(0.55).clamp(0, 1).pow(1.6));
export const woods = (usual = 0.1) => still(`woods${usual}`, usual, (odd) => pine(odd).mul(temp().mul(0.85).add(0.12)).mul(needles()).mul(1.35), 0.4, T.DoubleSide)();

/** Scraps in the air: dirt and metal, still glowing at first. */
export const scraps = () => made('scraps', () => vec3(0.085, 0.066, 0.052).mul(light()).add(instanceColor.mul(0.9)));

/** How scorched the jet is. */
export const burnt = uniform(0);
/** Eagle-1's paint: grey, with yellow bands, a dark canopy and hot engines. Also on the bombs. */
export const paint = Fn(() => {
  const p = positionLocal, seam = (v: Float, every: number) => float(1).sub(smoothstep(0.008, 0.028, v.div(every).fract().sub(0.5).abs().mul(every)));
  const seams = seam(p.z.add(p.x.abs().mul(0.45)), 1.35).max(seam(p.x.abs().add(p.z.mul(0.06)), 1.18)).mul(0.26).oneMinus();
  const worn = texture(mottle, vec2(p.x.mul(0.16), p.z.mul(0.028))).r.mul(0.5).add(texture(mottle, p.xz.mul(0.045)).g.mul(0.3)).add(0.6);
  const warm = temp(), band = smoothstep(0.86, 0.9, warm), hot = smoothstep(1.3, 1.5, warm), canopy = float(1).sub(smoothstep(0.24, 0.3, warm)).mul(smoothstep(0.15, 0.2, warm));
  const grey = mix(vec3(0.05, 0.057, 0.068), vec3(0.155, 0.17, 0.185), smoothstep(0.3, 0.72, warm)), coat = mix(grey, vec3(0.5, 0.31, 0.045), band.mul(smoothstep(0.62, 0.7, texture(mottle, p.xz.mul(0.13)).g).mul(0.8).oneMinus())).mul(seams).mul(worn).mul(smoothstep(1.5, 5.6, p.z).mul(smoothstep(2.6, 1.2, p.x.abs())).mul(0.5).oneMinus());
  const eye = toEye(), rim = normalWorld.dot(eye).abs().oneMinus().max(0).pow(4);
  const glass = vec3(0.015, 0.02, 0.028).add(vec3(0.5, 0.62, 0.8).mul(rim.mul(0.8).add(0.1)));
  const soot = smoothstep(0.62, 0.3, texture(mottle, p.xz.mul(0.09)).r.add(p.z.mul(-0.022))).mul(0.85).mul(burnt).oneMinus(); // worst at the back
  // Against the flash it is a dark shape, with orange only on what faces the fire.
  const to = glare.at.sub(positionWorld), away = to.length(), blaze = glare.power.div(26).min(1);
  const fire = vec3(1, 0.4, 0.09).mul(blaze.mul(3).div(away.mul(0.006).add(1))).mul(normalWorld.dot(to.div(away.max(1))).add(0.12).max(0));
  return mix(mix(coat.mul(light().sub(glareOn(normalWorld))).mul(soot), glass, canopy).mul(blaze.mul(0.6).oneMinus()).add(fire).add(shine(36, 0.16)).add(vec3(0.4, 0.5, 0.62).mul(rim).mul(0.3)), vec3(4, 1.5, 0.4), hot);
});
/** Eagle-1's jet: `coat` is her paint, chips and all, and `skin` how glossy it is or how it glows. */
export const jetPaint = (coat: T.Node<'vec4'>, skin: T.Node<'vec4'>) => Fn(() => {
  const p = positionLocal, eye = toEye(), rim = normalWorld.dot(eye).abs().oneMinus().max(0).pow(4), gloss = skin.a.min(1), glow = smoothstep(1.2, 1.6, skin.a), blaze = glare.power.div(26).min(1);
  const soot = smoothstep(0.62, 0.3, texture(mottle, p.xz.mul(0.09)).r.add(p.z.mul(-0.022))).mul(0.85).mul(burnt).oneMinus();
  const to = glare.at.sub(positionWorld), away = to.length(), fire = vec3(1, 0.4, 0.09).mul(blaze.mul(3).div(away.mul(0.006).add(1))).mul(normalWorld.dot(to.div(away.max(1))).add(0.12).max(0));
  const sky = mix(vec3(0.17, 0.14, 0.1), vec3(0.62, 0.7, 0.8), smoothstep(-0.25, 0.45, eye.negate().reflect(normalWorld).y));
  const lit = coat.rgb.mul(light().sub(glareOn(normalWorld))).mul(soot).add(sky.mul(rim.mul(0.55).add(coat.a.mul(0.16)).add(smoothstep(0.92, 1, gloss).mul(0.4)).add(0.035)).mul(gloss));
  return vec4(mix(lit.mul(blaze.mul(0.6).oneMinus()).add(fire).add(shine(36, 0.2).mul(gloss)), skin.rgb.mul(skin.a), glow), 1);
})();
/**
 * The Pelican and what it brings: worn paint in the colors of its plates, dirt in long
 * streaks, bright metal on the edges, and lamps. `skin` holds the color, then the gloss
 * from 0 to 1, or over 1 how brightly it glows. `power` turns the lamps on.
 */
export const enamel = (power: Float | number = 1) => {
  // Solid, but drawn along with the see-through things, so it can go on top of the marks and shadows on the ground.
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, transparent: true, forceSinglePass: true });
  m.fragmentNode = Fn(() => {
    const skin = attribute<'vec4'>('skin', 'vec4'), p = positionLocal, n = normalLocal.abs();
    // The same grime on every side, whichever way the plate faces.
    const face = mix(mix(p.xy, p.zy, step(n.z, n.x)), p.xz, step(n.x.max(n.z), n.y));
    const patch = texture(mottle, face.div(5.3)).rg, streak = texture(mottle, vec2(face.x.mul(0.55), face.y.mul(0.07))).r, speck = texture(mottle, face.mul(0.8)).g;
    const line = (v: Float, every: number) => float(1).sub(smoothstep(0.006, 0.022, v.div(every).fract().sub(0.5).abs().mul(every)));
    const seams = line(face.x.add(0.31), 1.24).max(line(face.y.add(0.17), 0.93)).mul(0.42).oneMinus();
    const grime = patch.r.mul(0.34).add(streak.mul(0.42)).add(speck.mul(0.16)).add(0.52), bare = smoothstep(0.63, 0.7, patch.g.mul(0.6).add(speck.mul(0.42)));
    const coat = mix(skin.rgb.mul(grime), vec3(0.24, 0.235, 0.225), bare.mul(0.3).mul(smoothstep(0.02, 0.08, skin.g))).mul(seams);
    const eye = toEye(), rim = normalWorld.dot(eye).abs().oneMinus().max(0).pow(4), gloss = skin.a.min(1), sky = mix(vec3(0.16, 0.13, 0.1), vec3(0.5, 0.56, 0.64), smoothstep(-0.25, 0.4, eye.negate().reflect(normalWorld).y));
    const lit = coat.mul(light()).add(shine(30, 0.3).mul(gloss)).add(sky.mul(rim.mul(0.7).add(0.045)).mul(gloss));
    return vec4(mix(lit, skin.rgb.mul(skin.a).mul(power), smoothstep(1.2, 1.6, skin.a)), 1);
  })();
  return m;
};
/** Light on smoke: `top` is 1 on its sunny side. */
export const smokeLight = (top: Float): Vec3 => SUNLIGHT.mul(top.mul(0.75).add(0.2)).add(SHADE);
/** Ragged edges for smoke and fire, about -0.5 to 0.5. Moves with the place, so no two puffs match. */
export const ragged = (meters: number): Float => { const p = positionWorld, q = texture(mottle, vec2(p.x.add(p.z.mul(0.6)), p.y.add(p.z.mul(0.4))).div(meters)); return q.r.add(q.g).sub(1).mul(1.5); };
export const churn = (at: Vec2): Float => { const q = texture(mottle, at); return q.r.add(q.g).sub(1).mul(1.6); };
