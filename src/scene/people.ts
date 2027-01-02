import * as T from 'three/webgpu';
import { Fn, attribute, diffuseColor, float, materialColor, mix, normalMap, normalView, normalWorld, positionViewDirection, positionGeometry, smoothstep, texture, userData, uniform, uv, vec2, vec3 } from 'three/tsl';
import { picture } from './picture';
import bodyData from '../people/body.bin?inline';
import handData from '../people/hand.bin?inline';
import headData from '../people/head.bin?inline';
import paintUrl from '../textures/face-paint.webp';
import clothUrl from '../textures/cloth.webp';
import creaseUrl from '../textures/face-normal.webp';

// What the people are made of: heads and clothes, sculpted offline by tools/people (which also tells the format), and their skin and cloth.

interface Block { name: string; at: number; n: number; kind: 'vec' | 'sparse' | 'index' | 'bytes' | 'json'; rows: number; cols: number; step: number; count: number }
/** Everything in one of the files, unpacked: columns of numbers, or indices. */
function unpack(url: string): (name: string) => Float32Array | Uint32Array | Uint8Array {
  const all = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)), size = new DataView(all.buffer).getUint32(0, true), blocks = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + size))) as Block[];
  return (name) => {
    const b = blocks.find((q) => q.name === name)!; let i = 4 + size + b.at;
    if (b.kind === 'bytes' || b.kind === 'json') return all.slice(i, i + b.n);
    const next = () => { let v = 0, k = 1, c; do { c = all[i++]; v += (c & 127) * k; k *= 128; } while (c > 127); return v & 1 ? -(v + 1) / 2 : v / 2; };
    if (b.kind === 'index') { const out = new Uint32Array(b.count); let high = 0; for (let k = 0; k < b.count; k++) { out[k] = high - next(); high = Math.max(high, out[k] + 1); } return out; }
    const { rows, cols, step } = b, out = new Float32Array(rows * cols), fill = (from: number, to: number) => { for (let c = 0; c < cols; c++) for (let r = from, v = 0; r < to; r++) out[r * cols + c] = (v += next()) * step; };
    if (b.kind === 'vec') fill(0, rows); else for (let r = 0; r < rows;) { r += next(); const n = next(), at = r, run = new Float32Array(cols); for (; r < at + n; r++) for (let c = 0; c < cols; c++) out[r * cols + c] = (run[c] += next()) * step; }
    return out;
  };
}

/** The other half of a list of vertices, which is a mirror image. */
const both = (half: Float32Array, turn = true): Float32Array => { const out = new Float32Array(half.length * 2); out.set(half); out.set(half, half.length); if (turn) for (let i = half.length; i < out.length; i += 3) out[i] *= -1; return out; };
const twice = (half: Uint32Array, n: number): Uint32Array => { const out = new Uint32Array(half.length * 2); out.set(half); for (let i = 0; i < half.length; i += 3) { out[half.length + i] = half[i] + n; out[half.length + i + 1] = half[i + 2] + n; out[half.length + i + 2] = half[i + 1] + n; } return out; };
/** Smooth normals over one half; where a seam or the middle of the face runs, both sides agree. */
function smoothed(pos: Float32Array, index: Uint32Array, same: Uint32Array): Float32Array {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const v of [a, b, c]) { const s = same[v / 3] * 3; n[s] += x; n[s + 1] += y; n[s + 2] += z; }
  }
  for (let i = pos.length / 3 - 1; i >= 0; i--) { const s = same[i] * 3, x = Math.abs(pos[i * 3]) < 1e-5 ? 0 : n[s], l = Math.hypot(x, n[s + 1], n[s + 2]) || 1; n[i * 3] = x / l; n[i * 3 + 1] = n[s + 1] / l; n[i * 3 + 2] = n[s + 2] / l; }
  return n;
}
/** For every vertex the first one in the same place. */
function welded(pos: Float32Array): Uint32Array { const seen = new Map<string, number>(), out = new Uint32Array(pos.length / 3); for (let i = 0; i < out.length; i++) { const k = `${Math.round(pos[i * 3] * 2e4)},${Math.round(pos[i * 3 + 1] * 2e4)},${Math.round(pos[i * 3 + 2] * 2e4)}`; if (!seen.has(k)) seen.set(k, i); out[i] = seen.get(k)!; } return out; }

/** What a face can do, in the order of its morph targets. */
export const LOOKS = ['open', 'alarm', 'cross', 'shut', 'smile'] as const;
type Verts = { pos: Float32Array; uv: T.BufferAttribute; kind: T.BufferAttribute; near: Uint32Array; tash: Uint32Array; far: Uint32Array; same: Uint32Array; looks: Float32Array[]; who: (i: number) => Float32Array };
let faces: Verts | null = null;
function openFaces(): Verts {
  if (faces) return faces;
  const read = unpack(headData), pos = read('pos') as Float32Array, k = read('kind') as Uint8Array, kind = new Uint8Array(k.length * 8);
  k.forEach((v, i) => { for (const o of [i * 4, (i + k.length) * 4]) { const what = v & 3; kind[o + (what ? what - 1 : 3)] = what ? 255 : (v >> 2) * 4; } });
  return (faces = {
    pos, uv: new T.BufferAttribute(both(read('uv') as Float32Array, false), 2), kind: new T.BufferAttribute(kind, 4, true), near: read('near') as Uint32Array, tash: read('tash') as Uint32Array, far: read('far') as Uint32Array, same: welded(pos),
    looks: LOOKS.map((n) => read(n) as Float32Array), who: (i) => { const d = i === 1 ? new Float32Array(pos.length) : (read(`who${i}`) as Float32Array); return d.map((v, q) => v + pos[q]); },
  });
}
const shapes = new Map<string, T.BufferGeometry>();
/** One of the seven heads, in head space. The one for far away has no expressions, and nothing in its mouth. */
export function headShape(who: number, tash: boolean, near: boolean): T.BufferGeometry {
  const key = `${who},${tash},${near}`, was = shapes.get(key); if (was) return was;
  const f = openFaces(), half = f.pos.length / 3, p = f.who(who), all = tash ? Uint32Array.from([...(near ? f.near : f.far), ...f.tash]) : near ? f.near : f.far, g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(both(p), 3)); g.setAttribute('normal', new T.BufferAttribute(both(smoothed(p, Uint32Array.from([...f.near, ...f.tash]), f.same)), 3)); g.setAttribute('uv', f.uv); g.setAttribute('kind', f.kind);
  g.setIndex(new T.BufferAttribute(twice(all, half), 1));
  if (near) {
    const n0 = g.attributes.normal.array;
    g.morphTargetsRelative = true;
    g.morphAttributes.position = f.looks.map((d) => new T.BufferAttribute(both(d), 3));
    g.morphAttributes.normal = f.looks.map((d) => new T.BufferAttribute(both(smoothed(p.map((v, i) => v + d[i]), Uint32Array.from([...f.near, ...f.tash]), f.same)).map((v, i) => v - n0[i]), 3));
  }
  // The neck stays in the collar: its lower end belongs to the chest, bone 0, and the rest to the head, bone 1.
  const n = half * 2, bone = new Uint8Array(n * 4), part = new Uint8Array(n * 4), at = g.attributes.position;
  for (let i = 0; i < n; i++) { const k = Math.max(0, Math.min(1, (at.getY(i) + 0.086) / 0.07)), up = Math.round(k * k * (3 - 2 * k) * 255); bone[i * 4] = 1; part[i * 4] = up; part[i * 4 + 1] = 255 - up; }
  g.setAttribute('skinIndex', new T.BufferAttribute(bone, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(part, 4, true));
  g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.08, 0), 0.24);
  shapes.set(key, g); return g;
}

export const load = (url: string, mean: [number, number, number], here?: () => void): T.Texture => { const t = picture(url, mean, here); t.flipY = false; t.anisotropy = 4; return t; };
let sheets: { paint: T.Texture; crease: T.Texture } | null = null;
/** 1 once the picture is there. Until then a face is plain, but it has its own color. */
const painted = uniform(0), creased = uniform(0);

/** Light that goes a little way around skin and comes out red. */
class SkinLight extends T.PhysicalLightingModel {
  direct(input: Parameters<T.PhysicalLightingModel['direct']>[0], builder: Parameters<T.PhysicalLightingModel['direct']>[1]): void {
    super.direct(input, builder);
    const { lightDirection, lightColor, reflectedLight } = input as unknown as { lightDirection: T.Node<'vec3'>; lightColor: T.Node<'vec3'>; reflectedLight: { directDiffuse: T.Node<'vec3'> } }, nl = normalView.dot(lightDirection);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(vec3(0.05, 0.016, 0.009)).mul(smoothstep(-0.4, 0.12, nl)).mul(smoothstep(0.75, 0.05, nl)));
  }
}
class SkinMaterial extends T.MeshStandardNodeMaterial { setupLightingModel(): T.PhysicalLightingModel { return new SkinLight(); } }
const DUST = vec3(0.3, 0.275, 0.235);
/** How much of it lies somewhere: all over, but more on what faces up. */
const settled = (grime: T.Node<'float'>) => grime.negate().max(0).mul(smoothstep(-0.7, 0.9, normalWorld.y).mul(0.55).add(0.4));
let skin: T.Material | null = null;
/** The material of every head. What makes it somebody's is in the mesh's `userData`: skin, hair and iris, all colors, stubble, 0 shaved this morning to 1 not, gaze, where the eyes point, in radians, and soot: 1 after an explosion, and -1 for years of dust. */
export function complexion(): T.Material {
  if (skin) return skin;
  sheets ??= { paint: load(paintUrl, [193, 30, 115], () => { painted.value = 1; }), crease: load(creaseUrl, [128, 128, 225], () => { creased.value = 1; }) };
  const m = (skin = new SkinMaterial()), q = uv(), map = mix(vec3(0.78, 0.12, 0), texture(sheets.paint, q).rgb, painted), bump = mix(vec3(0.5, 0.5, 1), texture(sheets.crease, q).rgb, creased), kind = attribute<'vec4'>('kind', 'vec4'), ndv = normalView.dot(positionViewDirection).clamp(0, 1);
  const own = (k: string) => userData(k, 'color') as unknown as T.Node<'vec3'>, flesh = own('skin'), fur = own('hair'), beard = userData('stubble', 'float') as unknown as T.Node<'float'>, grime = userData('soot', 'float') as unknown as T.Node<'float'>, soot = grime.max(0);
  const gaze = userData('gaze', 'vec2') as unknown as T.Node<'vec2'>, turned = q.sub(vec2(gaze.x.mul(positionGeometry.x.sign()), gaze.y).mul(0.052).mul(kind.y)), eye = turned.sub(vec2(0.93, 0.44)).div(0.062), away = eye.length(), glint = smoothstep(0.15, 0.09, eye.sub(vec2(-0.17, 0.2)).length());
  m.colorNode = Fn(() => {
    const tone = map.r.mul(1.26), red = map.g.mul(1.15), base = flesh.mul(tone), ruddy = flesh.mul(vec3(1.2, 0.62, 0.56)).mul(tone), skinny = mix(base, ruddy, red.min(1)).toVar();
    skinny.assign(mix(skinny, skinny.mul(0.45).add(fur.mul(0.12)), kind.w.mul(beard).mul(map.r.mul(0.9).add(0.1))));
    skinny.assign(mix(skinny, fur.mul(map.r.mul(0.9).add(0.2)), map.b.max(kind.z)));
    const plain = mix(vec3(0.3, 0.06, 0.05), vec3(smoothstep(0.17, 0.19, away).mul(0.8)), kind.y), raw = mix(plain, texture(sheets!.paint, turned).rgb.pow(2.2), painted), ball = raw.mul(mix(vec3(1), own('iris').mul(1.6), smoothstep(0.52, 0.47, away))).add(glint.mul(1.6));
    // Where the goggles were, there is no soot.
    const at = positionGeometry, goggles = vec2(at.x.abs().sub(0.037), at.y.sub(0.117)).length(), black = smoothstep(0.036, 0.041, goggles).mul(soot).mul(kind.y.oneMinus());
    skinny.assign(mix(skinny, vec3(0.018, 0.016, 0.015).add(skinny.mul(0.06)), black));
    skinny.assign(mix(skinny, DUST, settled(grime)));
    return mix(mix(skinny, raw, kind.x), ball, kind.y).mul(bump.b.mul(0.6).add(0.4)).mul(materialColor);
  })();
  // A lamp nobody sees, for the faces alone, like on a film set: without it all that is under the brim of a cap is a black hole. From a little above the camera, and a thin cool one along the edge.
  const seen = m.colorNode as unknown as T.Node<'vec3'>, lamp = normalView.dot(vec3(-0.35, 0.3, 0.88)).max(0);
  m.emissiveNode = seen.mul(vec3(1, 0.9, 0.78)).mul(lamp.mul(0.17).add(0.02)).add(vec3(0.4, 0.52, 0.68).mul(ndv.oneMinus().pow(3.5)).mul(0.055)).mul(bump.b.mul(0.5).add(0.5)).mul(soot.oneMinus().mul(0.7).add(0.3));
  m.roughnessNode = mix(mix(mix(float(0.52), float(0.36), map.g.mul(1.2).min(1).mul(0.8)), float(0.62), map.b.max(kind.z)), float(0.1), kind.y).add(ndv.oneMinus().pow(3).mul(0.1));
  m.metalnessNode = float(0); m.aoNode = bump.b;
  m.normalNode = normalMap(vec3(bump.rg, 1) as never, vec2(1, 1));
  return m;
}

/** The bones of the body, in the order the sculptor used; those after the chest come once for each side. */
export const BONES = ['hips', 'belly', 'chest', 'sh', 'top', 'elb', 'low', 'pro', 'wrist', 'f1', 'f2', 'thumb', 'hip', 'thigh', 'kn', 'shin', 'foot'] as const;
/** How far the arms and legs were out when it was sculpted, in radians. */
export const SCULPTED = { arm: 0.7, leg: 0.1 };
const ZONES = ['suit', 'dark', 'trim', 'steel', 'vest', 'glint', 'coat', 'glove', 'cuffs', 'sole'] as const;
export type Zone = (typeof ZONES)[number];
export interface Stuff { hex: number; rough: number; metal?: boolean; /** Camouflage: streaks of these over it. */ patch?: [number, number] }
export type Palette = Record<Zone, Stuff>;
export const UNIFORM: Palette = {
  suit: { hex: 0x8b887c, rough: 0.92 }, dark: { hex: 0x26282a, rough: 0.52 }, trim: { hex: 0xc99a1d, rough: 0.55 }, steel: { hex: 0xb4b9bb, rough: 0.34, metal: true }, vest: { hex: 0xe25a12, rough: 0.8 }, glint: { hex: 0xe6e8dc, rough: 0.5 },
  coat: { hex: 0xb3b8b4, rough: 0.88 }, glove: { hex: 0x232426, rough: 0.58 }, cuffs: { hex: 0x2b2c2e, rough: 0.62 }, sole: { hex: 0x101112, rough: 0.45 },
};
const PARTS = { shirt: ['base', 'bib', 'tunic', 'belt', 'shirt', 'harness'], vest: ['base', 'bib', 'tunic', 'belt', 'shirt', 'vest'], coat: ['base', 'bib', 'coat'], cap: ['cap'], jacket: ['bib', 'tunic'] } as const;
export type Outfit = keyof typeof PARTS;
type Hand = { f1: number[]; f2: number[]; thumb: number[] };
let clothes: { set: (g: T.BufferGeometry) => void; index: (o: Outfit) => T.BufferAttribute; zone: Uint8Array; hand: Hand } | null = null;
function openClothes(): NonNullable<typeof clothes> {
  if (clothes) return clothes;
  const read = unpack(bodyData), pos = read('pos') as Float32Array, half = pos.length / 3, own = read('bone') as Float32Array, share = read('weight') as Float32Array, bone = new Uint8Array(half * 8), part = new Uint8Array(half * 8), were = new Map<string, T.BufferAttribute>(), right = BONES.length - 3;
  for (let i = 0; i < half * 4; i++) { bone[i] = own[i]; bone[i + half * 4] = own[i] < 3 ? own[i] : own[i] < 3 + right ? own[i] + right : own[i] - right; part[i] = part[i + half * 4] = Math.round((share[i] / 31) * 255); }
  const all: Record<string, T.BufferAttribute> = { position: new T.BufferAttribute(both(pos), 3), normal: new T.BufferAttribute(both(read('normal') as Float32Array), 3), uv: new T.BufferAttribute(both(read('uv') as Float32Array, false), 2), skinIndex: new T.BufferAttribute(bone, 4), skinWeight: new T.BufferAttribute(part, 4, true) };
  return (clothes = {
    set: (g) => { for (const [k, a] of Object.entries(all)) g.setAttribute(k, a); }, zone: read('zone') as Uint8Array, hand: JSON.parse(new TextDecoder().decode(read('hand') as Uint8Array)) as Hand,
    index: (o) => { const lists = PARTS[o].map((p) => read(p) as Uint32Array), a = were.get(o) ?? new T.BufferAttribute(twice(Uint32Array.from(lists.flatMap((l) => [...l])), half), 1); were.set(o, a); return a; },
  });
}
/** Where the fingers bend, in the frame of an arm that hangs down from its shoulder. */
export const handJoints = (): Hand => openClothes().hand;
const suits = new Map<string, T.BufferGeometry>();
/** Clothes in the colors of a palette. Everybody in the same ones shares them. */
export function dress(o: Outfit, palette: Palette = UNIFORM): T.BufferGeometry {
  const key = o + JSON.stringify(palette), was = suits.get(key); if (was) return was;
  const c = openClothes(), g = new T.BufferGeometry(), n = c.zone.length, tint = new Uint8Array(n * 8), rgb = new T.Color(), looks = ZONES.map((z) => { const s = palette[z]; rgb.setHex(s.hex); return [Math.sqrt(rgb.r) * 255, Math.sqrt(rgb.g) * 255, Math.sqrt(rgb.b) * 255, s.metal ? s.rough * 120 : 128 + s.rough * 127]; });
  for (let i = 0; i < n; i++) { tint.set(looks[c.zone[i]], i * 4); tint.set(looks[c.zone[i]], (i + n) * 4); }
  c.set(g);
  ZONES.forEach((z, k) => { // camouflage: streaks that lean, from one corner of the cloth to the next
    const { patch } = palette[z]; if (!patch) return;
    const at = g.attributes.position, [gray, dark] = patch.map((h) => { rgb.setHex(h); return [rgb.r, rgb.g, rgb.b].map((v) => Math.sqrt(v) * 255); });
    for (let i = 0; i < n * 2; i++) { if (c.zone[i % n] !== k) continue; const x = at.getX(i), y = at.getY(i), q = at.getZ(i), u = x * 5 + q * 6 + y * 7, v = y * 12 - x * 5 + q * 4, w = Math.sin(u + 1.4 * Math.sin(v * 0.6)) + Math.sin(v + 1.1 * Math.sin(u * 0.9 + 2));
      const part = Math.min(1, Math.max(0, (w - 0.1) / 0.8)), q2 = Math.min(1, Math.max(0, (w - 1.1) / 0.8)); // soft at the edge, because the corners lie far apart along an arm
      if (part > 0) for (let e = 0; e < 3; e++) { const a = tint[i * 4 + e]; tint[i * 4 + e] = a + (gray[e] + (dark[e] - gray[e]) * q2 - a) * part; }
    }
  });
  g.setAttribute('tint', new T.BufferAttribute(tint, 4, true)); g.setIndex(c.index(o));
  g.boundingSphere = o === 'cap' ? new T.Sphere(new T.Vector3(0, 0.18, 0), 0.2) : new T.Sphere(new T.Vector3(0, 0.95, 0), 1.35);
  suits.set(key, g); return g;
}

/** The same clothes with the sleeves torn off. Gloves and cuffs stay. */
export function sleeveless(o: Outfit, palette: Palette): T.BufferGeometry {
  const key = `bare ${o}${JSON.stringify(palette)}`, was = suits.get(key); if (was) return was;
  const whole = dress(o, palette), g = new T.BufferGeometry(), { zone } = openClothes(), n = zone.length, { skinIndex: bone, skinWeight: part } = whole.attributes, hands = [ZONES.indexOf('glove'), ZONES.indexOf('cuffs')], from = whole.index!.array, keep: number[] = [], right = BONES.length - 3;
  const arm = (i: number) => { let k = 0; for (let c = 0; c < 4; c++) { const q = bone.getComponent(i, c), b = q < 3 ? -1 : (q - 3) % right; k += part.getComponent(i, c) * (b === 0 ? 0.5 : b > 0 && b < 9 ? 1 : 0); } return k; };
  for (let i = 0; i < from.length; i += 3) { const t = [from[i], from[i + 1], from[i + 2]]; if (t.every((v) => hands.includes(zone[v % n])) || t.every((v) => arm(v) < 0.34)) keep.push(...t); }
  for (const [k, a] of Object.entries(whole.attributes)) g.setAttribute(k, a);
  g.setIndex(keep); g.boundingSphere = whole.boundingSphere; suits.set(key, g); return g;
}

let threads: T.DataTexture | null = null;
/** Twill, a few threads of it. */
function twill(): T.DataTexture {
  if (threads) return threads;
  const n = 64, d = new Uint8Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const over = ((x >> 1) + (y >> 1)) % 4 < 2; d[y * n + x] = 128 + (over ? 46 : -46) * (0.6 + 0.4 * Math.sin(x * 12.9898 + y * 78.233)); }
  threads = new T.DataTexture(d, n, n, T.RedFormat); threads.wrapS = threads.wrapT = T.RepeatWrapping; threads.minFilter = T.LinearMipmapLinearFilter; threads.magFilter = T.LinearFilter; threads.generateMipmaps = true; threads.anisotropy = 4; threads.needsUpdate = true;
  return threads;
}
let folds: T.Texture | null = null;
/** Cloth, leather and brass: the color and the finish come with the vertices, folds and seams with the picture. */
let stuff: T.MeshStandardNodeMaterial | null = null;
export function fabric(): T.MeshStandardNodeMaterial {
  if (stuff) return stuff;
  folds ??= load(clothUrl, [128, 128, 234]);
  const m = (stuff = new T.MeshStandardNodeMaterial()), grime = userData('soot', 'float') as unknown as T.Node<'float'>, soot = grime.max(0), dust = settled(grime), q = uv(), fold = texture(folds, q), tint = attribute<'vec4'>('tint', 'vec4'), ndv = normalView.dot(positionViewDirection).clamp(0, 1), metal = tint.w.lessThan(0.49).select(float(1), float(0)), rough = tint.w.mul(255 / 127).sub(metal.oneMinus().mul(128 / 127)).clamp(0, 1), woven = smoothstep(0.72, 0.85, rough), thread = texture(twill(), q.mul(36)).r.sub(0.5);
  m.colorNode = Fn(() => {
    const own = tint.rgb.mul(tint.rgb).mul(woven.mul(thread).mul(0.16).add(1)).mul(ndv.oneMinus().pow(3).mul(woven).mul(0.55).add(1)).mul(mix(float(1), fold.b.mul(fold.b).mul(0.75).add(0.32), woven)); // dirt and shade sit down in the folds
    return mix(mix(own, own.mul(0.12).add(0.018), soot), DUST, dust).mul(materialColor);
  })();
  m.roughnessNode = mix(rough, float(0.95), soot.max(dust)); m.metalnessNode = metal.mul(soot.max(dust).oneMinus()); m.aoNode = fold.b;
  m.normalNode = normalMap(vec3(fold.rg, 1) as never, vec2(1, 1));
  return m;
}

/** A mesh as it is right now, in the world and without bones: only what it uses of its geometry. */
export function posed(o: T.Mesh): T.BufferGeometry {
  const from = o.geometry as T.BufferGeometry, bones = o instanceof T.SkinnedMesh ? o : null; if (!bones && !from.attributes.skinIndex) return from.clone().applyMatrix4(o.matrixWorld);
  const index = from.index!.array, now = new Map<number, number>(), to = Uint32Array.from(index, (i) => now.get(i) ?? now.set(i, now.size).get(i)!), g = new T.BufferGeometry(), a = new T.Vector3(), b = new T.Vector3();
  for (const [k, was] of Object.entries(from.attributes)) { if (k === 'skinIndex' || k === 'skinWeight') continue; const n = was.itemSize, list = was.array as Float32Array, out = new (list.constructor as Float32ArrayConstructor)(now.size * n); for (const [i, j] of now) for (let c = 0; c < n; c++) out[j * n + c] = list[i * n + c]; g.setAttribute(k, new T.BufferAttribute(out, n, was.normalized)); }
  g.setIndex(new T.BufferAttribute(to, 1));
  if (bones) for (const [i, j] of now) {
    a.fromBufferAttribute(from.attributes.position, i); b.fromBufferAttribute(from.attributes.normal, i).multiplyScalar(0.01).add(a); bones.applyBoneTransform(i, a); bones.applyBoneTransform(i, b); b.sub(a).normalize();
    g.attributes.position.setXYZ(j, a.x, a.y, a.z); g.attributes.normal.setXYZ(j, b.x, b.y, b.z);
  }
  return g.applyMatrix4(o.matrixWorld);
}

/** A bare right hand that hangs from its wrist, palm toward +z. Its one morph target closes it. With `left` it is the other one. */
export function bareHand(left: boolean): T.BufferGeometry {
  const read = unpack(handData), turn = (p: Float32Array) => (left ? p.map((v, i) => (i % 3 ? v : -v)) : p), open = turn(read('open') as Float32Array), more = turn(read('shut') as Float32Array), index = Uint32Array.from(read('index')), g = new T.BufferGeometry();
  if (left) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  g.setAttribute('position', new T.BufferAttribute(open, 3)); g.setIndex(new T.BufferAttribute(index, 1)); g.setAttribute('tone', new T.BufferAttribute(Float32Array.from(read('tone'), (v) => v / 255), 1)); g.computeVertexNormals();
  const shut = g.clone(); shut.setAttribute('position', new T.BufferAttribute(open.map((v, i) => v + more[i]), 3)); shut.computeVertexNormals();
  g.morphTargetsRelative = true; g.morphAttributes.position = [new T.BufferAttribute(more, 3)]; g.morphAttributes.normal = [new T.BufferAttribute((shut.attributes.normal.array as Float32Array).map((v, i) => v - g.attributes.normal.array[i]), 3)];
  return g;
}
/** The skin for it: redder at the knuckles, and with nails. */
export function flesh(hex: number): T.Material {
  const m = new SkinMaterial(), tone = attribute<'float'>('tone', 'float'), p = positionGeometry, fine = texture(twill(), vec2(p.x.add(p.z), p.y).mul(60)).r.sub(0.5), own = new T.Color(hex), skinny = vec3(own.r, own.g, own.b), nail = smoothstep(0.6, 0.85, tone);
  m.colorNode = mix(mix(skinny, skinny.mul(vec3(1.12, 0.66, 0.6)), tone.min(0.5).mul(1.3)).mul(fine.mul(0.06).add(1)), vec3(0.72, 0.45, 0.38), nail).mul(materialColor); m.roughnessNode = mix(float(0.56), float(0.28), nail); m.metalnessNode = float(0);
  return m;
}
/** The folds and the seams of the clothes, for a cloth of one's own over them: a normal, and how open to the light it is. */
export function creases(): { normal: T.Node<'vec3'>; open: T.Node<'float'> } { folds ??= load(clothUrl, [128, 128, 234]); const f = texture(folds, uv()); return { normal: normalMap(vec3(f.rg, 1) as never, vec2(1, 1)) as unknown as T.Node<'vec3'>, open: f.b as unknown as T.Node<'float'> }; }
