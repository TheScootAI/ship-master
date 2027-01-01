import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, instanceColor, mix, normalWorld, normalWorldGeometry, positionLocal, positionWorld, smoothstep, texture, transformNormalToView, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type MODELS, sunward } from './bots3d';
import { modelNear } from './closeup';
import type { Person } from './crew';
import { bright, grassPhoto, mottle, rockPhoto, soilPhoto } from './daylight';
import { distant } from './trees';
import { Rng } from '../game/rng';
import { finish } from './gear';
import { helmet } from './helmet';
import { smooth } from './planet';
import { DIVERS, soldier } from './skies';

// What the places down on the planet share, seen by someone who stands there: the hills, the grass, the mountains,
// divers with a cape from close by, and bots from far away. In meters, looking toward -z. The light is up to each place.

type Wind = T.Node<'float'>;
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
/** How high the ground is. */
export const hill = (x: number, z: number) => 0.55 * Math.sin(x * 0.13 + 1.2) * Math.sin(z * 0.11) + 0.16 * Math.sin(x * 0.51 + z * 0.33) + Math.max(0, -z - 46) * 0.035;

/** How high the ground is somewhere. */
export type Land = (x: number, z: number) => number;
/** The land around you, and up to where the mountains start. */
export function ground(high: Land = hill): T.BufferGeometry {
  const g = new T.PlaneGeometry(260, 200, 90, 90).rotateX(-Math.PI / 2).translate(0, 0, -90), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, high(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  return g;
}
/** Where the grass has given up, 0 to 1. The same in the picture on the ground and for the blades that stand on it. */
const bareAt = (x: number, z: number) => smooth(0.42, 0.75, 0.5 + 0.3 * Math.sin(x * 0.62 + 1.1 + 0.8 * Math.sin(z * 0.37)) * Math.sin(z * 0.41 + 0.6 * Math.sin(x * 0.5)) + 0.16 * Math.sin(x * 1.7 + z * 1.3));
/** Turf and bare soil out of photographs, seen by someone who stands on them. */
export const turf = (green: T.Node<'vec3'>, dry: T.Node<'vec3'>, /** More soil in one part and less in another: seen from a hill, the spots would stand in rows. */ odd = 0): T.Node<'vec3'> => {
  const at = positionWorld.xz, wide = texture(mottle, at.div(41)), mid = texture(mottle, at.div(9.7)), pushed = at.add(mid.rg.mul(1.6)), near = texture(grassPhoto, pushed.div(4.6)).rgb, broad = texture(grassPhoto, vec2(pushed.y, pushed.x.negate()).div(19)).rgb, soil = texture(soilPhoto, at.div(3.1)).rgb;
  const x = at.x, z = at.y, worn = float(0.5).add(x.mul(0.62).add(1.1).add(z.mul(0.37).sin().mul(0.8)).sin().mul(z.mul(0.41).add(x.mul(0.5).sin().mul(0.6)).sin()).mul(0.3)).add(x.mul(1.7).add(z.mul(1.3)).sin().mul(0.16));
  const bare = smoothstep(0.62, 0.74, worn.add(bright(soil).sub(bright(near)).mul(0.07)).add(mid.r.sub(0.5).mul(0.25)).add(odd ? texture(mottle, at.div(67)).r.sub(0.56).mul(odd) : 0));
  return mix(near.mul(mix(green, dry, smoothstep(0.36, 0.64, wide.g.mul(0.5).add(mid.g.mul(0.5))))).mul(bright(broad).mul(0.5).add(0.5)), soil.mul(0.95), bare);
};
/**
 * Grass that stands up, with flowers in it: clumps of bent blades that move in the wind. Thick by your feet and thinner further out,
 * where the picture on the ground takes over. `glow` is the light that comes through the blades from behind them.
 */
export function grassField(wind: Wind, gust: Wind, green: T.Node<'vec3'>, dry: T.Node<'vec3'>, glow: T.Node<'vec3'>, land: Land = hill): T.Object3D[] {
  const MANY = 1900, spots: number[] = [], up: number[] = [], index: number[] = [], o = new T.Object3D(), c = new T.Color();
  for (let i = 0; i < 15; i++) {
    const a = chance(i) * 6.283, q = 0.15 * Math.sqrt(chance(i + 0.31)), x = Math.cos(a) * q, z = Math.sin(a) * q, h = 0.13 + 0.2 * chance(i + 0.62) ** 1.4, w = 0.0055 + 0.003 * chance(i + 0.17), face = chance(i + 0.8) * 3.14, wx = Math.cos(face) * w, wz = Math.sin(face) * w, bend = 0.03 + 0.12 * chance(i + 0.44), bx = Math.cos(a + chance(i * 1.9) - 0.5) * bend, bz = Math.sin(a + chance(i * 1.9) - 0.5) * bend, n = spots.length / 3;
    const rows = i % 5 < 2 ? [[0, 1], [0.45, 0.85], [0.8, 0.55]] : [[0, 1], [0.6, 0.75]]; // the longer ones bend in more places
    for (const [t, k] of rows) for (const e of [-1, 1]) { spots.push(x + bx * t * t + wx * e * k, h * t * (1 - 0.12 * t), z + bz * t * t + wz * e * k); up.push(t); }
    spots.push(x + bx, h * 0.9, z + bz); up.push(1);
    for (let k = 0; k < rows.length; k++) { const q = n + k * 2; index.push(q, q + 1, q + 2); if (k < rows.length - 1) index.push(q + 2, q + 1, q + 3); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(spots, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(spots.map((_, i) => +(i % 3 === 1)), 3)); g.setAttribute('up', new T.Float32BufferAttribute(up, 1)); g.setIndex(index);
  const high = attribute<'float'>('up', 'float'), p = positionLocal, blow = (much: number) => { const wave = wind.mul(1.7).add(p.x.mul(0.55)).add(p.z.mul(0.35)); return p.add(vec3(wave.sin().mul(0.6).add(wave.mul(2.7).add(p.x.mul(5)).sin().mul(0.25)).add(0.35), 0, wave.mul(1.3).cos().mul(0.4)).mul(high.mul(high)).mul(gust).mul(much)); };
  const m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 1 }), patch = texture(mottle, positionWorld.xz.div(9.7)).g, tip = mix(green, dry, instanceColor.r.mul(0.75).add(patch.mul(0.5)).sub(0.1).clamp(0, 1)).mul(instanceColor.g);
  m.colorNode = Fn(() => tip.mul(mix(vec3(0.045, 0.045, 0.012), vec3(0.4, 0.34, 0.1), high)))(); m.emissiveNode = tip.mul(glow).mul(high.mul(high)); m.positionNode = blow(0.055); m.normalNode = transformNormalToView(vec3(0, 1, 0)); // lit as if it were the ground
  const field = new T.InstancedMesh(g, m, MANY); let n = 0;
  for (let i = 0; n < MANY; i++) {
    const z = -1.55 - 30 * chance(i + 0.13) ** 1.9, x = (chance(i + 0.57) - 0.5) * (3.4 - z * 1.25), bare = bareAt(x, z);
    if (chance(i + 0.77) < bare * 1.15) continue;
    const q = (0.62 + 0.75 * chance(i + 0.29)) * (1 - 0.4 * bare) * (1 - z * 0.014);
    o.position.set(x, land(x, z) - 0.015, z); o.rotation.y = chance(i + 0.91) * 6.283; o.scale.set(q * (1 - z * 0.03), q, q * (1 - z * 0.03)); o.updateMatrix();
    field.setMatrixAt(n, o.matrix); field.setColorAt(n++, c.setRGB(chance(i + 0.37), 0.75 + 0.5 * chance(i + 0.49), 0));
  }
  field.frustumCulled = false; field.receiveShadow = true;
  // Flowers: a stem, and petals around a yellow middle.
  const parts: number[] = [], hues: number[] = [], where: number[] = [];
  const leaf = (list: number[][], hue: number, tall: number) => { for (const v of list) { parts.push(...v); hues.push(hue); where.push(tall); } };
  leaf([[-0.003, 0, 0], [0.003, 0, 0], [0, 0.2, 0]], 0, 0.6);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283, b = a + 0.62, k = 0.024; leaf([[0, 0.2, 0], [Math.cos(a) * k, 0.206, Math.sin(a) * k], [Math.cos((a + b) / 2) * k * 1.15, 0.203, Math.sin((a + b) / 2) * k * 1.15]], 1, 1); leaf([[0, 0.2, 0], [Math.cos((a + b) / 2) * k * 1.15, 0.203, Math.sin((a + b) / 2) * k * 1.15], [Math.cos(b) * k, 0.206, Math.sin(b) * k]], 1, 1); leaf([[0, 0.213, 0], [Math.cos(a) * 0.009, 0.207, Math.sin(a) * 0.009], [Math.cos(a + 0.9) * 0.009, 0.207, Math.sin(a + 0.9) * 0.009]], 2, 1); }
  const f = new T.BufferGeometry(), hue = attribute<'float'>('hue', 'float');
  f.setAttribute('position', new T.Float32BufferAttribute(parts, 3)); f.setAttribute('normal', new T.Float32BufferAttribute(parts.map((_, i) => +(i % 3 === 1)), 3)); f.setAttribute('hue', new T.Float32BufferAttribute(hues, 1)); f.setAttribute('up', new T.Float32BufferAttribute(where, 1));
  const bloom = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 0.9 }), petal = mix(mix(vec3(0.1, 0.16, 0.04), instanceColor, smoothstep(0.4, 0.6, hue)), vec3(0.85, 0.5, 0.03), smoothstep(1.4, 1.6, hue));
  bloom.colorNode = petal; bloom.emissiveNode = petal.mul(glow).mul(0.5); bloom.positionNode = blow(0.05); bloom.normalNode = transformNormalToView(vec3(0, 1, 0));
  const flowers = new T.InstancedMesh(f, bloom, 240); n = 0;
  for (let i = 0; n < 240; i++) {
    const row = i % 9, cx = (chance(row + 0.21) - 0.5) * 9, cz = -2.4 - 12 * chance(row + 0.63), a = chance(i + 0.33) * 6.283, d = 0.2 + 1.9 * chance(i + 0.71) ** 0.7, x = cx + Math.cos(a) * d, z = Math.min(-1.7, cz + Math.sin(a) * d);
    o.position.set(x, land(x, z) - 0.01, z); o.rotation.set((chance(i + 0.5) - 0.3) * 0.5, a, 0); o.scale.setScalar(0.85 + 0.7 * chance(i + 0.19)); o.updateMatrix(); flowers.setMatrixAt(n, o.matrix);
    flowers.setColorAt(n++, row % 3 === 0 ? c.setRGB(0.42, 0.14, 0.55) : row % 3 === 1 ? c.setRGB(0.9, 0.88, 0.82) : c.setRGB(0.9, 0.62, 0.04));
  }
  flowers.frustumCulled = false;
  // And stones, half sunk into it.
  const lump = new T.IcosahedronGeometry(1, 3), v = lump.attributes.position;
  for (let i = 0; i < v.count; i++) { const x = v.getX(i), y = v.getY(i), z = v.getZ(i), k = 0.85 + 0.12 * Math.sin(x * 4 + y * 3 + 1) + 0.07 * Math.sin(z * 9 - x * 5); v.setXYZ(i, Math.max(-0.8, x * k), Math.min(0.62, y * k * 0.8), z * k); }
  lump.computeVertexNormals();
  const grey = new T.MeshStandardNodeMaterial({ roughness: 0.95 }); grey.colorNode = Fn(() => vec3(0.3, 0.285, 0.26).mul(bright(texture(rockPhoto, positionWorld.xy.add(positionWorld.z).div(1.7)).rgb).mul(0.5).add(0.5)).mul(bright(texture(soilPhoto, positionWorld.zy.add(positionWorld.x).div(0.9)).rgb).mul(0.5).add(0.5)))();
  const stones = new T.InstancedMesh(lump, grey, 26);
  for (let i = 0; i < 26; i++) { const z = -3 - 26 * chance(i + 0.41) ** 1.4, x = (i % 2 ? 1 : -1) * (1.2 - z * 0.12 + chance(i + 0.83) * -z * 0.5), q = 0.06 + 0.24 * chance(i + 0.27) ** 3; o.position.set(x, land(x, z) + q * 0.1, z); o.rotation.set(0.2, chance(i) * 6, 0.1); o.scale.set(q * 1.4, q, q); o.updateMatrix(); stones.setMatrixAt(i, o.matrix); }
  stones.frustumCulled = false; stones.castShadow = stones.receiveShadow = true;
  return [field, flowers, stones];
}
/** Woods at the foot of the mountains, far enough off to be outlines with air in front of them. */
export function farWoods(air: (dir: T.Node<'vec3'>) => T.Node<'vec3'>, sunlight: T.Node<'vec3'>, shade: T.Node<'vec3'>, faded: number, high: Land = hill, /** So much further away. */ back = 0, tree = distant(new Rng(5))): T.InstancedMesh {
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, fog: false }), lit = attribute<'float'>('temp', 'float').clamp(0, 1);
  m.fragmentNode = Fn(() => vec4(mix(vec3(0.045, 0.07, 0.03).mul(instanceColor.r).mul(lit.mul(1.3).add(0.2)).mul(sunlight.mul(normalWorldGeometry.dot(sunward).mul(0.6).add(0.4).max(0)).add(shade)), air(positionWorld.normalize()), float(faded).add(smoothstep(2.4, -0.5, positionWorld.y.sub(2)).mul(0.12)).add(smoothstep(60, 96, positionWorld.z.negate().sub(back)).mul(0.2))), 1))();
  const mesh = new T.InstancedMesh(tree, m, 330), o = new T.Object3D(), c = new T.Color();
  for (let i = 0; i < 330; i++) {
    const grove = Math.floor(i / 14), gx = (chance(grove + 0.4) - 0.5) * 190, gz = -62 - back - 30 * chance(grove + 0.8), x = gx + (chance(i + 0.12) + chance(i + 0.52) - 1) * 17, z = Math.min(-58 - back, gz + (chance(i + 0.32) - 0.5) * 9), q = 0.36 + 0.3 * chance(i + 0.72);
    o.position.set(x, high(x, z) - 0.2, z); o.rotation.y = chance(i) * 6; o.scale.set(q, q * (0.9 + 0.5 * chance(i + 0.9)), q); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.setScalar(0.7 + 0.6 * chance(i + 0.65)));
  }
  mesh.frustumCulled = false;
  return mesh;
}
/** One row of mountains, `dist` away. */
export function ridge(dist: number, tall: number, seed: number, row: number): T.BufferGeometry {
  const N = 150, wideness = dist * 1.7, pos: number[] = [], index: number[] = [];
  for (let i = 0; i <= N; i++) {
    const k = i / N, x = (k - 0.5) * wideness * 2; let h = 0, a = 1; // ridges: every step half as large
    for (let o = 0; o < 6; o++) { const v = k * (3 + row) * 2 ** o + seed * (o + 1) * 1.37, n = Math.floor(v), f = v - n, e = f * f * (3 - 2 * f), val = chance(n * 0.91 + o * 31 + seed) * (1 - e) + chance((n + 1) * 0.91 + o * 31 + seed) * e; h += a * (1 - Math.abs(val * 2 - 1)); a *= 0.5; }
    pos.push(x, -4, 0, x, tall * (0.12 + 0.5 * h), 0); if (i) { const n = i * 2; index.push(n - 2, n, n - 1, n - 1, n, n + 1); }
  }
  const s = new T.BufferGeometry(); s.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); s.setIndex(index);
  return s;
}

/** A cape: around the shoulders, and down in folds that get deeper. */
let sewn: T.BufferGeometry | null = null;
export const cloth = () => sewn ??= (() => {
  const AROUND = 72, DOWN = 26, pos: number[] = [], uvs: number[] = [], index: number[] = [];
  for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= AROUND; i++) {
    const v = j / DOWN, u = i / AROUND, a = (u - 0.5) * (2.5 + 0.35 * (1 - v)), fold = smooth(0.05, 0.6, v) * (0.03 * Math.sin(u * 46 + 1.4 * Math.sin(v * 3)) + 0.022 * Math.sin(u * 27 + 2 + v * 2)), wide = 0.255 + 0.13 * smooth(0, 0.9, v) + fold, deep = 0.185 + 0.13 * v + fold * 1.4;
    pos.push(Math.sin(a) * wide * 1.06, 0.045 - 0.05 * Math.abs(Math.sin(a)) ** 3 - 1.13 * v - 0.02 * Math.cos(u * 46) * v, Math.cos(a) * deep); uvs.push(u, v);
    if (i && j) { const n = AROUND + 1, q = j * n + i; index.push(q - n - 1, q - 1, q - n, q - n, q - 1, q); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(uvs), 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
})();
export const weave = (hex: number | T.Node<'vec3'>, wind: Wind, gust: Wind, trim = 0.045): T.Material => {
  const m = new T.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, side: T.DoubleSide }), q = uv(), own = typeof hex === 'number' ? new T.Color(hex) : null, v3 = own ? (uniform(own) as unknown as T.Node<'vec3'>) : (hex as T.Node<'vec3'>), worn = texture(mottle, q.mul(vec2(1.4, 1.1)).add(uniform(own?.r ?? 0.4))).r, thread = q.x.mul(900).sin().mul(q.y.mul(760).sin()).mul(0.12).add(0.94);
  const edge = smoothstep(trim, trim - 0.005, q.x.min(q.x.oneMinus())).max(smoothstep(1 - trim, 1.005 - trim, q.y)).max(smoothstep(0.012, 0.009, q.y.sub(0.9).abs()));
  // A star between the shoulders, like on everything else.
  const at = q.sub(vec2(0.5, 0.34)).mul(vec2(0.86, 1.15)), r = at.length().div(0.115), turn = at.x.atan(at.y.negate()).add(Math.PI / 5).div((Math.PI * 2) / 5).fract().sub(0.5).abs().mul((Math.PI * 2) / 5), star = smoothstep(0.02, -0.02, r.mul(turn.cos().mul(0.588).add(turn.sin().mul(0.809))).sub(0.36).max(r.sub(1)));
  m.colorNode = Fn(() => mix(v3.mul(0.42).add(0.006), mix(vec3(0.75, 0.5, 0.06), v3.mul(1.15), 0.12), edge.max(star).mul(worn.mul(0.5).add(0.6)).min(1)).mul(worn.mul(0.5).add(0.68)).mul(thread))();
  const p = positionLocal, blow = q.y.mul(q.y); m.positionNode = p.add(vec3(wind.mul(1.9).add(q.x.mul(3)).sin().mul(0.045), 0, wind.mul(2.6).add(q.x.mul(7)).add(q.y.mul(3)).sin().mul(0.035).add(0.05)).mul(blow).mul(gust));
  return m;
};

/** A diver as you see one from behind: the helmet everybody knows, and a cape in their own color. */
export function caped(id: number, wind: Wind, /** How hard it blows. */ gust: Wind = float(1)): Person {
  const who = soldier(DIVERS[id]);
  // The helmet everybody knows, from behind.
  const h = helmet(), dark = finish(0x15181a, { rough: 0.3, metal: 0.5, worn: 0.3 }), p = positionLocal, band = smoothstep(0.375, 0.39, p.x.abs()).mul(smoothstep(0.618, 0.605, p.x.abs())).mul(smoothstep(-0.02, 0, p.y));
  dark.colorNode = mix(dark.colorNode as T.Node<'vec3'>, vec3(0.86, 0.57, 0.03), band) as unknown as T.Node<'vec3'>;
  const chest = who.head.parent!; chest.children.at(-1)!.removeFromParent(); // the cape made for far away
  const cloak = new T.Mesh(cloth(), weave(DIVERS[id], wind, gust)); cloak.position.set(0, 0.46, 0.0); cloak.castShadow = cloak.receiveShadow = true; chest.add(cloak);
  for (const o of [...who.head.children]) o.removeFromParent();
  const top = new T.Group(); top.scale.setScalar(0.138); top.position.y = 0.13;
  for (const [g, m] of [[h.dome, dark], [mergeGeometries([h.spine, h.pale].map((q) => q))!, finish(0x5b5146, { rough: 0.5, metal: 0.4, worn: 0.6 })], [mergeGeometries([h.skirt, h.dark])!, finish(0x1c2023, { rough: 0.4, metal: 0.5, worn: 0.6 })], [h.steel, finish(0x6a7276, { rough: 0.3, metal: 0.9, worn: 0.5 })]] as const) { const o = new T.Mesh(g, m); o.castShadow = true; top.add(o); }
  who.head.add(top); who.glove(0x9a9484, 0xd8a51f);
  return who;
}

export interface Stand { /** Backward is negative. */ lean: number; turn: number; rock: number; /** Where in a step it is, or 0 for standing. */ step: number; /** How far it has walked. */ ahead: number; up: number }
export type Post = readonly [kind: keyof typeof MODELS, x: number, z: number, turn: number];
/** Bots at a distance, one draw for each kind of part. */
export class Crowd {
  readonly group = new T.Group();
  private kinds: { body: T.InstancedMesh; leg: T.InstancedMesh | null; list: { x: number; z: number; turn: number; k: number; hip: number; legX: number }[] }[] = [];

  constructor(factory: readonly Post[], air: (dir: T.Node<'vec3'>) => T.Node<'vec3'>, sunlight: T.Node<'vec3'>, ground: T.Node<'vec3'>, shade: T.Node<'vec3'>, /** Something gold that goes off near by. */ lit: T.Node<'float'>) {
    const m = new T.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => {
      const warm = attribute<'float'>('temp', 'float'), n = normalWorld, sun = n.dot(sunward).max(0), dirt = texture(mottle, positionLocal.xz.add(positionLocal.y.mul(0.7)).div(5)), fine = texture(mottle, positionLocal.xy.add(positionLocal.z).div(1.3)).g, eye = cameraPosition.sub(positionWorld).normalize(), rim = n.dot(eye).abs().oneMinus().max(0).pow(4);
      const rust = smoothstep(0.52, 0.62, dirt.r.mul(0.8).add(fine.mul(0.2))), bone = smoothstep(1.07, 1.1, warm).mul(smoothstep(1.2, 1.25, warm).oneMinus()), low = smoothstep(1, -0.2, positionLocal.y.add(fine)).mul(0.5);
      const plate = mix(mix(mix(vec3(0.03, 0.031, 0.036), vec3(0.17, 0.165, 0.16), warm.clamp(0, 1).pow(1.6)), vec3(0.22, 0.075, 0.03), rust.mul(0.7)), vec3(0.42, 0.4, 0.36), bone).mul(fine.mul(0.8).add(0.6)), body = mix(plate, vec3(0.12, 0.1, 0.05), low);
      const glows = smoothstep(1.25, 1.45, warm), eyes = glows.mul(smoothstep(-0.05, -0.16, positionLocal.z)), mirror = mix(ground, shade.mul(2.2), smoothstep(-0.2, 0.4, eye.negate().reflect(n).y));
      const seen = body.mul(sunlight.mul(sun).add(mix(ground, shade, n.y.mul(0.5).add(0.5)))).add(mirror.mul(rim.mul(0.8).add(0.09)).mul(rust.mul(0.7).oneMinus())).add(sunlight.mul(n.dot(sunward.add(eye).normalize()).max(0).pow(30)).mul(0.14)).add(vec3(0.5, 0.33, 0.08).mul(lit).mul(plate)).mul(glows.mul(0.8).oneMinus());
      return vec4(mix(mix(seen, air(positionWorld.normalize()), smoothstep(15, 130, positionWorld.z.negate()).mul(0.7)), vec3(9, 0.35, 0.12), eyes.mul(instanceColor.r)), 1);
    })();
    for (const kind of new Set(factory.map(([k]) => k))) {
      const model = modelNear(kind), list = factory.filter(([k]) => k === kind).map(([, x, z, turn], i) => ({ x, z, turn, k: i, hip: model.hip, legX: model.legX })), scale = 'scale' in model ? (model as { scale?: number }).scale ?? 1 : 1;
      const make = (g: T.BufferGeometry, n: number) => { const o = new T.InstancedMesh(g, m, n); for (let i = 0; i < n; i++) o.setColorAt(i, new T.Color(1, 1, 1)); o.frustumCulled = false; this.group.add(o); return o; };
      this.kinds.push({ body: make(model.body.clone().scale(scale, scale, scale), list.length), leg: model.leg ? make(model.leg.clone().scale(scale, scale, scale), list.length * 2) : null, list: list.map((b) => ({ ...b, hip: b.hip * scale, legX: b.legX * scale })) });
    }
  }

  pose(how: (bot: { x: number; z: number; turn: number; k: number }) => Stand): void {
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1);
    for (const { body, leg, list } of this.kinds) {
      list.forEach((o, i) => {
        const { lean, turn, rock, step, ahead, up } = how(o), y = hill(o.x, o.z) + up;
        q.setFromEuler(e.set(lean, o.turn + turn, rock, 'YXZ'));
        const px = o.x - Math.sin(o.turn) * ahead, pz = o.z - Math.cos(o.turn) * ahead;
        body.setMatrixAt(i, m.compose(new T.Vector3(px, y + 0.03 * Math.abs(Math.sin(step)), pz), q, one));
        if (leg) for (const s of [0, 1]) { const swing = step ? 0.45 * Math.sin(step + s * Math.PI) : 0, side = (s ? 1 : -1) * o.legX; q.setFromEuler(e.set(swing, o.turn, 0, 'YXZ')); leg.setMatrixAt(i * 2 + s, m.compose(new T.Vector3(px + Math.cos(o.turn) * side, y + o.hip, pz - Math.sin(o.turn) * side), q, one)); }
      });
      body.instanceMatrix.needsUpdate = true; if (leg) leg.instanceMatrix.needsUpdate = true;
    }
  }
}
