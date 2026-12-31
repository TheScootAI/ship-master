import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, fwidth, instanceColor, mix, normalLocal, normalWorld, normalWorldGeometry, positionLocal, positionView, positionWorld, smoothstep, step, texture, time, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { sunward } from './bots3d';
import grassUrl from '../textures/grass.webp';
import landUrl from '../textures/land.webp';
import rockUrl from '../textures/rock.webp';
import soilUrl from '../textures/soil.webp';
import { FAR } from './highland';
import { SUN } from './outlands';
import { Rng } from '../game/rng';
import { noiseTexture } from './planet';
import { picture } from './picture';

/**
 * The planet as a person sees it, for when you fly low with Eagle-1: late sun,
 * blue shade, haze and drifting cloud. The strikes from orbit use the heat
 * camera instead.
 */

type Float = T.Node<'float'>;
type Vec2 = T.Node<'vec2'>;
type Vec3 = T.Node<'vec3'>;

const SUNLIGHT = vec3(4.9, 3.35, 1.85), SHADE = vec3(0.15, 0.225, 0.38), BOUNCE = vec3(0.13, 0.1, 0.07);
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
/**
 * The surface of thick smoke, like cauliflower: balls on balls on balls, that repeat. Red and green are which way it faces (0.5 is straight
 * at you), blue how far it stands out, and alpha the same for the big balls alone. Soft noise makes fog, and this makes an explosion.
 */
export const billow = (() => {
  const N = 256, r = new Rng(64), h = new Float32Array(N * N), big = new Float32Array(N * N), d = new Uint8Array(N * N * 4), w = (v: number) => (v + N) % N;
  for (const [many, size, tall] of [[34, 46, 1], [170, 19, 0.42], [760, 8.5, 0.19]] as const) {
    const under = h.slice();
    for (let i = 0; i < many; i++) {
      const x = Math.floor(r.next() * N), y = Math.floor(r.next() * N), q = size * (0.65 + r.next() * 0.6), base = (size > 40 ? 0 : under[y * N + x] * 0.82 + 0.02) + r.next() * tall * 0.12, R = Math.ceil(q);
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const k = 1 - (a * a + b * b) / (q * q); if (k > 0) { const n = w(y + b) * N + w(x + a), v = base + Math.sqrt(k) * tall * 0.62 * (q / size); if (v > h[n]) h[n] = v; } }
    }
    if (size > 40) big.set(h);
  }
  let top = 0, topBig = 0; for (let i = 0; i < N * N; i++) { top = Math.max(top, h[i]); topBig = Math.max(topBig, big[i]); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, gx = (h[y * N + w(x - 1)] - h[y * N + w(x + 1)]) * 11, gy = (h[w(y - 1) * N + x] - h[w(y + 1) * N + x]) * 11, l = Math.hypot(gx, gy, 1);
    d[i * 4] = (gx / l * 0.5 + 0.5) * 255; d[i * 4 + 1] = (gy / l * 0.5 + 0.5) * 255; d[i * 4 + 2] = (h[i] / top) * 255; d[i * 4 + 3] = (big[i] / topBig) * 255;
  }
  const t = new T.DataTexture(d, N, N);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
})();
/** A picture that repeats, or data. It shows up a moment after the page loads, long before anybody flies. */
const sheet = (url: string, mean: [number, number, number], wrap: T.Wrapping = T.RepeatWrapping, color = true): T.Texture => {
  const t = picture(url, mean);
  t.wrapS = t.wrapT = wrap; t.flipY = false; t.anisotropy = 4; t.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
  return t;
};
// Real ground from above, already lit by this sun (tools/bake-ground.py). Each is 0.24 bright on average.
export const grassPhoto = sheet(grassUrl, [137, 126, 70]), soilPhoto = sheet(soilUrl, [149, 126, 96]), rockPhoto = sheet(rockUrl, [145, 122, 71]);
/** The land past the map: sunlight with the shadows of the mountains, wood to meadow to rock, and snow (tools/bake-land.mjs). */
const landMap = sheet(landUrl, [103, 204, 72], T.ClampToEdgeWrapping, false);
export const bright = (c: Vec3): Float => c.dot(vec3(0.3, 0.59, 0.11)).div(0.24);
export const noise = (at: Vec2, meters: number) => texture(mottle, at.div(meters));

export const toEye = () => cameraPosition.sub(positionWorld).normalize();
/** How much a look this way is into the sun. */
const intoSun = (dir: Vec3): Float => dir.xz.normalize().dot(sunward.xz.normalize()).mul(0.5).add(0.5);
/** The color of far-off air. */
export const air = (dir: Vec3): Vec3 => mix(vec3(0.24, 0.335, 0.45), vec3(0.9, 0.56, 0.3), intoSun(dir).pow(5).mul(0.72));

/** Haze over distance. It lies in the valleys, so each ridge stands out from the air behind it, and close by there is none. */
export const hazeOver = Fn(() => {
  const d = positionView.length(), low = positionWorld.y.max(-20).div(-42).exp().mul(0.85).add(0.36);
  return vec4(air(toEye().negate()), float(1).sub(d.mul(haze).mul(d.div(d.add(330))).mul(low).negate().exp()));
});

/** Which way north is, for whoever stays in the middle while the world turns around them: cosine and sine. */
export const north = uniform(new T.Vector2(1, 0));
/** Broken cloud, lit from the side. `dir` is the way you look. */
export const sky = Fn(([dir]: [Vec3]) => {
  const up = dir.y.max(0), sheet = vec2(dir.x.mul(north.x).sub(dir.z.mul(north.y)), dir.x.mul(north.y).add(dir.z.mul(north.x))).div(up.add(0.16)), drift = time.mul(0.0012);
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

/** The shadows of the clouds, sliding over the land. */
const passing = (): Float => smoothstep(0.52, 0.6, noise(positionWorld.xz.add(time.mul(5)), 1500).g).mul(0.62).mul(step(0.00001, haze)).oneMinus(); // from orbit you look under them
/** The same light, where a picture knows how much sun there is. */
const sunlight = (sun: Float, open: Float, high: Float): Vec3 => SUNLIGHT.mul(sun.mul(open).mul(mix(passing(), float(1), high))).add(mix(BOUNCE, SHADE, normalWorld.y.mul(0.5).add(0.5))).add(glareOn(normalWorld));

/** What light does to a surface. `open` is 0 where something keeps the sun off it. For leaves, `facing` is the way the whole crown faces there, whichever side of the leaf you see. */
export const light = (open: Float | number = 1, wrap = 0, facing: Vec3 = normalWorld): Vec3 => {
  const sun = facing.dot(sunward).add(wrap).div(1 + wrap).max(0).mul(open).mul(passing());
  return SUNLIGHT.mul(sun).add(mix(BOUNCE, SHADE, facing.y.mul(0.5).add(0.5))).add(glareOn(facing));
};

/**
 * Hill country in late summer: tufts of dry grass, dark heather, bare soil with stones, slabs of rock that come through, and a dirt road.
 * What lies next to each other meets along the blades and the stones, not in a blur. `map` is given on the map itself, where the ground
 * has real shapes; past it, sunlight and snow come out of a picture. 11 reads of textures with the shadows of clouds, and 12 past the map.
 */
export function ground(map: { open: Float; char: Float; dug: Float } | null): Vec3 {
  const at = positionLocal.xz, wide = noise(at, 460), mid = noise(at.add(37), 97), fine = noise(at.add(11), 21);
  const pushed = at.add(vec2(fine.r, fine.g).mul(1)).add(vec2(mid.g, mid.r).mul(6)); // so nobody sees that the pictures repeat
  const near = texture(grassPhoto, pushed.div(8.3)).rgb.mul(0.68).add(vec3(0.094, 0.078, 0.021)), broad = texture(grassPhoto, vec2(pushed.y.mul(0.83).add(pushed.x.mul(0.55)), pushed.x.mul(-0.83).add(pushed.y.mul(0.55))).div(21)).rgb, soil = texture(soilPhoto, at.div(5.6)).rgb;
  const slab = texture(rockPhoto, at.div(33)).rgb, land = map ? null : texture(landMap, at.div(FAR * 2).add(0.5));
  const tuft = bright(near), clump = bright(broad), stony = bright(soil);
  // Small rises and hollows the mesh is too coarse for, shaded by how the noise falls away from the sun.
  const lumps = mid.b.sub(0.5).mul(1.5).add(fine.b.sub(0.5).mul(1.1)).add(1).clamp(0.5, 1.5);

  const dry = smoothstep(0.38, 0.62, wide.g.mul(0.45).add(mid.r.mul(0.35)).add(clump.sub(1).mul(0.1)).add(fine.g.mul(0.2)));
  const tint = mix(vec3(0.34, 0.46, 0.5), vec3(0.6, 0.54, 0.8), dry).mul(mix(vec3(1), vec3(0.98, 0.78, 0.95), smoothstep(0.55, 0.68, mid.g.mul(0.7).add(fine.r.mul(0.3))).mul(0.7)));
  const grass = near.mul(tint).mul(clump.mul(0.45).add(0.55));
  const heather = smoothstep(0, 0.035, fine.r.mul(0.5).add(mid.r.mul(0.5)).sub(0.575).add(clump.sub(1).mul(0.05)).add(tuft.sub(1).mul(0.012)));
  const shrub = vec3(0.085, 0.058, 0.044).mul(tuft.mul(clump).mul(0.75).add(0.3));
  const cover = mix(grass, shrub, heather.mul(0.88));

  const worn = wide.r.mul(0.4).add(mid.g.mul(0.38)).add(fine.g.mul(0.22)); // where the grass gives up
  const thin = map ? map.dug : float(0), bare = smoothstep(0, 0.05, float(0.415).sub(worn).add(thin.mul(0.3)).add(stony.sub(tuft).mul(0.028)).add(clump.oneMinus().mul(0.03)));
  const earth = soil.mul(mix(vec3(0.62, 0.6, 0.62), vec3(1.05, 1, 0.95), smoothstep(0.3, 0.7, fine.r))).mul(clump.mul(0.2).add(0.8));
  let c = mix(cover, earth, bare);

  // Rock comes through where it is steep, and here and there on the flat. The photo has moss between its slabs: there the grass stays.
  const steep = land ? smoothstep(0.42, 0.75, land.g) : smoothstep(0.06, 0.2, normalWorld.y.oneMinus()), out = smoothstep(map ? 0.625 : 0.595, map ? 0.665 : 0.645, wide.g.mul(0.5).add(fine.g.mul(0.5))).max(steep);
  const high = land ? smoothstep(700, 1000, at.length()) : float(0), stone = smoothstep(0.3, 0.5, slab.b.div(slab.g.max(0.01)).add(steep.mul(0.25))).mul(out).mul(high.oneMinus());
  const rock = mix(slab.mul(stony.mul(0.5).add(0.5)), vec3(bright(slab).mul(0.22)), 0.55).mul(vec3(0.8, 0.75, 0.76));
  c = mix(c, rock, stone);

  if (map) { // the road: two wheel tracks pressed into it, grass and stones down the middle, and mud where water stands
    const from = at.x.sub(at.y.mul(0.045).add(0.6).sin().mul(9).add(at.y.mul(0.11).sin().mul(4))), off = from.abs().add(fine.r.sub(0.5).mul(1.1)).add(stony.sub(1).mul(0.12)), road = float(1).sub(smoothstep(2.1, 2.75, off));
    const across = from.abs().sub(1.05).add(mid.g.sub(0.5).mul(0.5)).div(0.36), rut = across.mul(across).negate().exp().mul(road), side = across.mul(rut).mul(from.sign()).mul(-SUN.x * 1.15);
    const middle = smoothstep(0.75, 0.3, from.abs().add(fine.g.sub(0.5).mul(0.9))), track = mix(soil.mul(1.12), soil.mul(vec3(0.7, 0.62, 0.55)), rut.mul(0.75));
    const wet = rut.mul(smoothstep(0.54, 0.6, fine.g.mul(0.6).add(mid.r.mul(0.4))));
    c = mix(c, mix(mix(track, grass.mul(0.8), middle.mul(smoothstep(0.8, 1.15, tuft)).mul(0.7)).mul(side.add(1)), vec3(0.12, 0.13, 0.14), wet.mul(0.75)), road);
  }
  if (!land) return c.mul(map!.char).mul(light(map!.open.mul(lumps)));
  // Under the trees lie needles, and on the far slopes, past the last tree that is really there, the wood is only a color.
  const inWood = smoothstep(0.32, 0.12, land.g.add(clump.sub(1).mul(0.03))), farWood = smoothstep(620, 800, at.length());
  c = mix(c, mix(mix(vec3(0.075, 0.058, 0.034), vec3(0.06, 0.072, 0.028), smoothstep(0.42, 0.58, fine.g.mul(0.6).add(mid.r.mul(0.4)))), vec3(0.028, 0.04, 0.022), farWood).mul(tuft.mul(0.5).add(clump.mul(0.5))), inWood.mul(0.85));
  // Mountains: moor at the foot, then scree, then beds of rock that were laid down flat and tilted later, and snow.
  const p = positionLocal, big = bright(texture(rockPhoto, at.div(390)).rgb).sub(1), bed = texture(mottle, vec2(p.y.add(p.x.mul(0.16)).add(p.z.mul(0.07)).div(120), wide.r.mul(0.3))).r;
  const chute = texture(mottle, vec2(p.x.sub(p.z).add(big.mul(14)).div(105), p.y.div(560).add(wide.g.mul(0.2)))).g, worked = big.mul(0.55).add(1).mul(smoothstep(0.32, 0.6, chute).mul(0.55).add(0.6)); // stones and water have been coming down here for a long time
  const moor = mix(vec3(0.05, 0.062, 0.026), vec3(0.088, 0.074, 0.038), dry).mul(worked), scree = mix(vec3(0.074, 0.068, 0.066), vec3(0.125, 0.112, 0.102), smoothstep(0.42, 0.6, chute)).mul(worked), cliff = mix(vec3(0.036, 0.035, 0.041), vec3(0.15, 0.13, 0.118), smoothstep(0.4, 0.58, bed)).mul(worked);
  const alp = mix(mix(moor, scree, smoothstep(0.5, 0.62, land.g.add(big.mul(0.1)))), cliff, smoothstep(0.7, 0.8, land.g.add(big.mul(0.12)).add(chute.sub(0.5).mul(0.15))));
  c = mix(c, mix(alp, vec3(0.03, 0.043, 0.026), inWood.mul(farWood)), high);
  c = mix(c, vec3(0.74, 0.79, 0.88), smoothstep(0.35, 0.55, land.b.add(big.mul(0.16)).add(chute.sub(0.5).mul(0.2))));
  return c.mul(sunlight(land.r, mix(lumps, float(1), high), high.mul(0.7)));
}

const cache = new Map<string, T.MeshBasicNodeMaterial>(), colors = new Map<T.Material, () => Vec3>();
/** The same surface for another kind of camera: `see` gets its color in daylight. */
export function through(day: T.Material, see: (c: Vec3) => Vec3): T.MeshBasicNodeMaterial {
  const m = new T.MeshBasicNodeMaterial({ side: day.side });
  m.fragmentNode = Fn(() => vec4(see(colors.get(day)!()), 1))();
  return m;
}
export const made = (key: string, color: () => Vec3, side: T.Side = T.FrontSide): T.MeshBasicNodeMaterial => {
  let m = cache.get(key);
  if (!m) {
    m = new T.MeshBasicNodeMaterial({ side });
    // Straight to the output: the color given to each copy is its heat, which means something else here.
    m.fragmentNode = Fn(() => vec4(color(), 1))();
    cache.set(key, m);
    colors.set(m, color);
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
  const warm = temp(), alive = instanceColor.r, whole = smoothstep(0.05, 0.9, alive), worn = patches(11), fine = patches(2.6), eye = toEye(), rim = normalWorld.dot(eye).abs().oneMinus().max(0);
  const q = positionLocal, plate = mix(vec3(0.02, 0.021, 0.024), vec3(0.098, 0.096, 0.094), warm.clamp(0, 1).pow(1.6)), rust = mix(vec3(0.13, 0.04, 0.017), vec3(0.24, 0.095, 0.042), fine.r), rusty = smoothstep(0.5, 0.58, worn.r.mul(0.7).add(fine.g.mul(0.3)));
  // Seams between the plates, and rows of bolts along them. Too far off to see, they are gone, not shimmering.
  const close = smoothstep(0.075, 0.03, fwidth(q.y).max(fwidth(q.x)).max(fwidth(q.z))), line = (v: Float) => smoothstep(0.035, 0.075, v.fract().sub(0.5).abs()), seams = mix(float(1), line(q.y.mul(1.55).add(0.2)).mul(line(q.x.abs().mul(1.7).add(0.85))).mul(line(q.z.mul(1.35).add(0.4))), close.mul(0.72)), scrape = smoothstep(0.6, 0.72, fine.g.mul(0.6).add(patches(0.9).r.mul(0.4)));
  const bone = smoothstep(1.07, 1.1, warm).mul(smoothstep(1.2, 1.25, warm).oneMinus()); // a bare steel skull
  const mud = smoothstep(1.1, -0.2, positionLocal.y.add(fine.r.mul(0.8))).mul(0.6), under = smoothstep(-0.9, 0.35, normalWorld.y).mul(0.5).add(0.5); // dirt from the road up to the knees, and no sky below
  const paint = mix(mix(mix(mix(plate, vec3(0.21, 0.2, 0.19), scrape.mul(0.5)), rust, rusty.mul(0.82)), vec3(0.4, 0.375, 0.34), bone).mul(fine.g.mul(0.9).add(0.52)).mul(seams), vec3(0.13, 0.095, 0.062), mud.mul(whole)).mul(whole.mul(0.72).add(0.28));
  const vent = smoothstep(1.25, 1.45, warm).mul(whole), slats = smoothstep(0.25, 0.45, q.y.mul(8).fract().sub(0.5).abs().mul(2)), eyes = vent.mul(smoothstep(-0.16, -0.05, positionLocal.z).oneMinus().mul(0.94).add(0.06)), back = smoothstep(-0.05, 0.1, q.z).mul(vent);
  // Bare metal shows the sky, and the ground when it looks down. Rust and mud do not.
  const bare = rusty.mul(0.8).oneMinus().mul(mud.oneMinus()).mul(whole), mirror = mix(vec3(0.15, 0.115, 0.075), vec3(0.62, 0.68, 0.76), smoothstep(-0.2, 0.5, eye.negate().reflect(normalWorld).y));
  return paint.mul(light()).mul(under).add(shine(26, 0.34).mul(bare.mul(0.85).add(0.15)).mul(scrape.mul(0.8).add(0.6)).mul(whole)).add(mirror.mul(rim.pow(4).mul(0.5).add(0.045)).mul(bare)).mul(eyes.mul(0.9).oneMinus()).mul(mix(float(1), slats.mul(0.8).add(0.2).mul(0.5), back)).add(vec3(1.1, 0.17, 0.02).mul(back).mul(slats).mul(fine.r.mul(1.2).add(0.2))).add(vec3(2.1, 0.07, 0.025).mul(eyes)).add(vec3(0.3, 0.75, 0.03).mul(instanceColor.g.sub(instanceColor.r).max(0)).mul(rim.pow(3).mul(1.5).add(0.45))).add(vec3(0.75, 0.12, 0.012).mul(alive.sub(1.1).max(0)).mul(smoothstep(0.46, 0.66, patches(3).g).mul(1.5).add(0.12)));
});
/** Black armor with yellow on it, and a cape in the player's own color. */
export const armor = () => made('armor', () => {
  const warm = temp(), own = instanceColor.sub(0.5).max(0), alive = smoothstep(0.1, 0.5, instanceColor.g);
  const cape = float(1).sub(smoothstep(0.46, 0.5, warm)), helmet = smoothstep(1.4, 1.5, warm);
  const plate = smoothstep(0.68, 0.72, warm), trim = smoothstep(0.84, 0.87, warm).mul(smoothstep(1.2, 1.3, warm).oneMinus()), visor = smoothstep(1.58, 1.62, warm);
  const kit = mix(mix(mix(vec3(0.035, 0.036, 0.04), vec3(0.1, 0.1, 0.105), plate), vec3(0.62, 0.4, 0.035), trim), vec3(0.12, 0.12, 0.125), helmet);
  const eye = toEye(), rim = normalWorld.dot(eye).abs().oneMinus().max(0).pow(3);
  const fold = positionLocal.x.mul(23).add(positionLocal.y.mul(2)).sin().mul(0.16).mul(smoothstep(1.6, 0.6, positionLocal.y)).add(1), mirror = mix(vec3(0.15, 0.115, 0.075), vec3(0.62, 0.68, 0.76), smoothstep(-0.2, 0.5, eye.negate().reflect(normalWorld).y));
  const lit = mix(kit, own.mul(0.75).add(0.04).mul(fold), cape).mul(light(1, 0.3)).add(shine(30, 0.6).mul(cape.oneMinus())).add(mirror.mul(rim.mul(0.5).add(0.05)).mul(cape.mul(0.7).oneMinus()));
  return mix(lit, vec3(0.9, 0.5, 0.06).mul(rim.add(0.25)), visor).mul(alive.mul(0.85).add(0.15));
});
/** Things that stand around. `usual` is the heat a normal one was given, so the odd ones come out a little lighter or darker. */
const still = (key: string, usual: number, color: (odd: Float) => Vec3, wrap = 0, side: T.Side = T.FrontSide) => () => made(key, () => color(instanceColor.r.div(usual)).mul(light(1, wrap, side === T.DoubleSide ? normalWorldGeometry : normalWorld)), side);
/** Weathered stone out of the photo, the same grain on every side: cracks, lichen, and moss on what faces up. */
const weathered = (meters: number): Vec3 => {
  const p = positionLocal, n = normalLocal.abs(), face = mix(mix(p.xy, p.zy, step(n.z, n.x)), p.xz, step(n.x.max(n.z), n.y)), c = texture(rockPhoto, face.div(meters).add(0.21)).rgb, grain = bright(texture(soilPhoto, face.div(meters * 0.5)).rgb);
  const moss = smoothstep(0.55, 0.95, normalWorld.y).mul(smoothstep(0.5, 0.25, c.b.div(c.g.max(0.01)))), grey = bright(c).mul(0.55).add(0.45).mul(grain.mul(0.5).add(0.5));
  return mix(vec3(0.24, 0.215, 0.195).mul(grey), vec3(0.13, 0.135, 0.04).mul(grey), moss.mul(0.85));
};
export const rock = still('rock', 0.07, (odd) => weathered(3.4).mul(odd.mul(0.4).add(0.6)).mul(temp().mul(0.7).add(0.3)));
export const stone = still('stone', 0.07, (odd) => weathered(4).mul(odd.mul(0.4).add(0.6)));
/** Juniper and broom: dark down inside, pale at the tips. */
export const scrub = still('scrub', 0.14, (odd) => mix(vec3(0.05, 0.068, 0.028), vec3(0.19, 0.155, 0.055), odd.mul(0.6).clamp(0, 1)).mul(temp().mul(temp()).mul(1.3).add(0.12)), 0.4, T.DoubleSide);
/** Conifers: dark by the trunk, pale at the tips, and bright green along the edges when the sun is behind them. Some are more yellow, some more blue. `usual` is as below. */
export const woods = (usual = 0.1) => made(`woods${usual}`, () => {
  const odd = instanceColor.r.div(usual), lit = temp(), bark = step(1.5, lit), open = lit.clamp(0, 1.2);
  const green = mix(vec3(0.026, 0.05, 0.032), vec3(0.098, 0.1, 0.038), odd.sub(0.5).clamp(0, 1)).mul(open.mul(open).mul(1.75).add(open.mul(0.5)).add(0.04)).mul(needles());
  const through = toEye().negate().dot(sunward).max(0).pow(3).mul(smoothstep(0.55, 1, open));
  const crown = green.mul(light(open.mul(0.75).add(0.3), 0.45, normalWorldGeometry)).add(vec3(0.42, 0.4, 0.07).mul(through).mul(0.5));
  return mix(crown, vec3(1.05, 0.78, 0.6).mul(lit.sub(2).clamp(0, 0.4)).mul(light(1, 0.2)), bark);
}, T.DoubleSide);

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
