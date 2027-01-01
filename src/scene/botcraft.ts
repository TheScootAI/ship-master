import * as T from 'three/webgpu';
import { drum, rod } from './emplacement';
import { block } from './gear';
import { Batch, type Coat } from './paint';

// What the bots fly, after the wiki's picture of their gunship: nearly black armor that is scraped bare at every edge, a slit of red light for a face,
// and maroon engines like coffins standing on end. Every one is a single mesh, with its nose to +z.

/** One step of an armored shape: how high, how wide, how deep, how much of its corners is cut off, and how far it is pushed to +z. */
type Ring = [y: number, w: number, d: number, cut: number, z?: number];
/** Armor: eight flat sides that go from ring to ring, closed above and below. */
function armor(rings: Ring[]): T.BufferGeometry {
  const at: number[] = [], loops = rings.map(([y, w, d, c, z = 0]) => [[w / 2, d / 2 - c], [w / 2 - c, d / 2], [c - w / 2, d / 2], [-w / 2, d / 2 - c], [-w / 2, c - d / 2], [c - w / 2, -d / 2], [w / 2 - c, -d / 2], [w / 2, c - d / 2]].map(([a, b]) => [a, y, b + z]));
  const tri = (...p: number[][]) => at.push(...p.flat());
  for (let r = 1; r < loops.length; r++) for (let i = 0; i < 8; i++) { const a = loops[r - 1][i], b = loops[r - 1][(i + 1) % 8], c = loops[r][(i + 1) % 8], d = loops[r][i]; tri(a, c, b); tri(a, d, c); }
  const low = loops[0], top = loops[loops.length - 1]; for (let i = 1; i < 7; i++) { tri(low[0], low[i], low[i + 1]); tri(top[0], top[i + 1], top[i]); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.computeVertexNormals(); return g;
}
/** The same lying down: its rings go from the tail to the nose. Here a ring is how far ahead, how wide, how high, the corners, and how far up. */
const lying = (rings: Ring[]) => armor(rings.map(([z, w, h, c, y = 0]) => [z, w, h, c, -y] as Ring)).rotateX(Math.PI / 2);

/** What everything is painted with. Shot down it is soot, with embers where it tore. */
function paints(dead: boolean) {
  const c = (hex: number, rest: Partial<Coat> = {}, glow = 0): Coat => ({ hex: dead ? 0x171210 : hex, rough: 0.5, metal: 0.55, worn: 0.85, ...rest, ...(glow && !dead ? { glow } : {}) });
  return {
    dark: c(0x35312f, { tile: 'wall', scale: 0.9 }), plain: c(0x3b3735), black: c(0x191819), trim: c(0x6d6a68, { rough: 0.38, metal: 0.75 }), cap: c(0xa6a8a8, { rough: 0.35, metal: 0.8 }), maroon: c(0x6b2018, { tile: 'ribs', scale: 0.62 }), skin: c(0x581a14), copper: c(0xc06a34, { rough: 0.45, metal: 0.7 }, 0.5),
    red: c(0xff1a08, {}, 7), fire: c(0xffb54a, {}, 9), flame: c(0xff6a14, {}, 4), ember: { hex: 0xff5a14, glow: dead ? 2.2 : 0 } as Coat,
  };
}
type Paints = ReturnType<typeof paints>;

/** One engine, standing on end at the middle of its own place. `k` is its size, `lean` tips its top back, `out` tips it to the side. */
function engine(b: Batch, p: Paints, [x, y, z]: number[], k: number, lean: number, out: number, torn = false): void {
  const s = Math.sign(x) || 1, set = (g: T.BufferGeometry) => g.scale(k, k, k).rotateX(-lean).rotateZ(-s * out).translate(x, y, z), add = (c: Coat, ...g: T.BufferGeometry[]) => b.add(c, ...g.map(set));
  const band = (y: number, w: number, d: number, h = 0.1) => armor([[y - h / 2, w, d, 0.3], [y + h / 2, w, d, 0.3]]);
  add({ ...p.maroon, worn: 0 }, armor([[-1.2, 0.9, 1.05, 0.2], [-0.62, 1.4, 1.75, 0.3], [0.85, 1.4, 1.9, 0.3], [1.16, 1.22, 1.56, 0.26]]));
  add({ ...p.cap, worn: 0 }, armor([[1.1, 1.26, 1.6, 0.27], [1.38, 1.24, 1.56, 0.27], [1.5, 1.04, 1.3, 0.22]])); // the light cap on top
  add(p.trim, band(0.85, 1.48, 1.98), band(-0.62, 1.48, 1.83), ...[-1, 1].flatMap((a) => [block(a * 0.4, 0.12, 0.92, 0.1, 1.44, 0.12, 0.04), block(a * 0.71, 0.12, 0.6, 0.08, 1.44, 0.12, 0.03), block(a * 0.71, 0.12, -0.6, 0.08, 1.44, 0.12, 0.03)]));
  add(p.skin, block(0, 0.42, 0.95, 0.66, 0.6, 0.12, 0.04), block(0, -0.28, 0.91, 0.66, 0.56, 0.12, 0.04), ...[-1, 1].map((a) => block(a * 0.72, 0.12, 0, 0.1, 1.2, 0.9, 0.04))); add(p.copper, ...[0, 1, 2].map((i) => block(0, 0.28 + i * 0.14, 1.02, 0.46, 0.06, 0.04, 0.01)));
  add({ ...p.black, worn: 0 }, armor([[-1.55, 0.6, 0.72, 0.14], [-1.12, 0.84, 1, 0.2]])); add(p.trim, block(0, -0.92, 0.72, 0.5, 0.24, 0.16, 0.05).rotateX(0.25));
  add(p.fire, armor([[-1.6, 0.48, 0.6, 0.12], [-1.53, 0.54, 0.66, 0.13]]));
  if (torn) add(p.ember, block(-s * 0.72, 0, 0.1, 0.14, 0.5, 0.6, 0.05)); else if (p.flame.glow) { add(p.flame, armor([[-2.9, 0.03, 0.04, 0.008, -0.12], [-2.2, 0.28, 0.36, 0.08, -0.05], [-1.58, 0.48, 0.6, 0.12]])); add(p.fire, armor([[-1.95, 0.3, 0.38, 0.08, 0.06], [-1.58, 0.5, 0.62, 0.12, 0.02]])); }
}

/** The gunship. Shot down, it has lost the two engines on one side: they go their own way. */
export function gunship(dead: boolean): T.BufferGeometry {
  const b = new Batch(), p = paints(dead);
  b.add({ ...p.dark, worn: 0 }, lying([[-4.9, 0.7, 0.6, 0.14, 0.35], [-4.4, 1.2, 1, 0.22, 0.35], [-0.9, 1.5, 1.25, 0.26, 0.2], [-0.5, 2.2, 1.9, 0.4, 0.05], [2.7, 2.45, 2.15, 0.46, 0], [3.6, 2, 1.75, 0.38, -0.05], [4.1, 1.35, 1.25, 0.24, -0.1]]));
  // The face: a frame, a dark plate in it, and the slit.
  b.add(p.black, block(0, -0.2, 4.1, 1.02, 0.78, 0.1, 0.03)); b.add(p.trim, ...[-1, 1].map((s) => block(s * 0.6, -0.1, 4.1, 0.1, 1.05, 0.14, 0.03)), block(0, 0.5, 4.04, 1.3, 0.1, 0.2, 0.03), block(0, 0.17, 4.12, 1.1, 0.06, 0.12, 0.02)); b.add(p.red, block(0, 0.33, 4.1, 0.96, 0.17, 0.1, 0.03));
  b.add(p.plain, // plates on top of plates
    lying([[0.6, 1.3, 0.5, 0.14, 1.1], [1, 1.5, 0.66, 0.18, 1.1], [2.5, 1.5, 0.66, 0.18, 1.08], [3.3, 1, 0.3, 0.1, 0.95]]), block(0, 1.48, 1.7, 0.8, 0.14, 0.9, 0.05), block(0, 1.05, -1.9, 1, 0.5, 1.9, 0.12), block(0, 1, -3.7, 0.8, 0.34, 1, 0.1),
    ...[-1, 1].flatMap((s) => [block(0, 0, 0, 0.16, 0.95, 1.1, 0.06).rotateZ(-s * 0.1).translate(s * 1.28, 0.1, 2.35), block(0, 0, 0, 0.16, 0.95, 1.1, 0.06).rotateZ(-s * 0.1).translate(s * 1.24, 0.1, 1.05), block(0, 0, 0, 0.14, 0.6, 0.9, 0.05).rotateY(s * 0.5).rotateZ(-s * 0.15).translate(s * 1.1, -0.15, 3.3), block(s * 0.8, 0.25, -2.6, 0.14, 0.6, 2.4, 0.05)]));
  b.add(p.trim, ...[-1, 1].flatMap((s) => [block(s * 1.27, 0.66, 1.7, 0.12, 0.09, 2.6, 0.03), block(s * 1.27, -0.5, 1.7, 0.12, 0.09, 2.6, 0.03), block(s * 0.5, 1.46, 1.7, 0.08, 0.1, 1.7, 0.03)])); b.add(p.copper, ...[0, 1, 2, 3].map((i) => block(0, 1.32, -1.4 - i * 0.28, 0.66, 0.08, 0.12, 0.02)));
  b.add(p.black, block(0, -1.2, 2.5, 0.9, 0.5, 1.2, 0.12), block(0, -1.25, 0.9, 0.7, 0.5, 1, 0.1), ...[0, 1, 2].flatMap((i) => [-1, 1].map((s) => drum([[0, -0.45], [0.16, -0.45], [0.16, 0.35], [0.05, 0.5]], 8).rotateX(Math.PI / 2).translate(s * (0.24 + 0.2 * (i % 2)), -1.55 - 0.16 * i, 0.9))));
  for (const s of [-1, 1]) {
    b.add(p.black, rod([s * 0.2, -1.45, 2.4], [s * 0.2, -1.5, 4.5], 0.1, 8), rod([s * 0.2, -1.5, 4.2], [s * 0.2, -1.5, 4.6], 0.15, 8)); b.add(p.red, block(s * 0.2, -1.5, 4.62, 0.16, 0.16, 0.05, 0.02));
    b.add(p.plain, block(0, 0, 0, 0.42, 1.5, 0.46, 0.1).rotateX(-0.3).rotateZ(-s * 0.38).translate(s * 0.98, 1.75, -0.45)); b.add(p.black, rod([s * 0.5, 0.95, -0.2], [s * 0.85, 1.25, -0.3], 0.3, 10)); b.add(p.copper, ...[0, 1, 2].map((i) => block(0, 0.36 + i * 0.11, 0.24, 0.26, 0.05, 0.03, 0.01).rotateX(-0.3).rotateZ(-s * 0.38).translate(s * 0.98, 1.75, -0.45))); // the stacks
    b.add(p.black, rod([s * 0.9, 0.1, 0.5], [s * 2.5, 0.15, 0.4], 0.24, 8), block(s * 1.55, 0.2, 0.4, 0.9, 0.5, 0.8, 0.1), rod([s * 0.5, 0.45, -3.7], [s * 1.9, 0.95, -3.8], 0.2, 8)); b.add(p.trim, block(s * 1.55, 0.2, 0.4, 0.2, 0.62, 0.92, 0.05));
    if (dead && s > 0) { b.add(p.ember, block(2.1, 0.2, 0.4, 0.3, 0.34, 0.4, 0.08), block(1.5, 0.75, -3.8, 0.24, 0.26, 0.3, 0.06)); continue; }
    engine(b, p, [s * 2.95, 0.1, 0.35], 1.12, 0.3, 0.14); engine(b, p, [s * 2.15, 1, -3.9], 0.74, 0.3, 0.14);
  }
  if (dead) b.add(p.ember, block(0.5, 0.95, 1.2, 0.9, 0.3, 1.1, 0.1), block(-0.9, 0.3, 2.9, 0.5, 0.5, 0.7, 0.1));
  return b.build();
}

/** What brings the bots: a carrier between four big engines, and a rack underneath where they hang in rows. */
export function dropship(dead: boolean): T.BufferGeometry {
  const b = new Batch(), p = paints(dead), bot: Coat = { hex: dead ? 0x171210 : 0x77706a, rough: 0.42, metal: 0.75, worn: 0.8 }, big = { dark: { ...p.dark, scale: 1.7, worn: 0 }, maroon: { ...p.maroon, scale: 1.5, worn: 0 } }, e = { ...p, maroon: { ...p.maroon, scale: 1.3 } };
  b.add(big.dark, lying([[-7.6, 3, 1.4, 0.4, 1.2], [-6.6, 6, 2.6, 0.7, 1], [3, 8, 3, 0.8, 0.9], [6.2, 7, 2.9, 0.8, 0.7], [7.6, 4.6, 1.8, 0.5, 0.5]])); b.add(big.maroon, lying([[-6, 4.4, 0.7, 0.25, 2.5], [-5, 5.4, 1.1, 0.35, 2.5], [1.4, 5.4, 1.1, 0.35, 2.5], [3, 4, 0.5, 0.2, 2.3]]));
  b.add(p.plain, block(0, 3.3, -2.4, 2.6, 0.9, 3.4, 0.25), block(0, -0.75, 0, 6.2, 0.6, 11.5, 0.15), ...[-1, 1].flatMap((s) => [block(0, 0, 0, 0.4, 2, 4.4, 0.14).rotateZ(-s * 0.06).translate(s * 4, 0.9, 2.2), block(0, 0, 0, 0.4, 2, 4.4, 0.14).rotateZ(-s * 0.06).translate(s * 3.7, 0.9, -2.8), block(0, 0, 0, 0.5, 1.8, 2.2, 0.15).rotateY(s * 0.6).translate(s * 3.3, 0.6, 6.6)]));
  b.add(p.trim, ...[-1, 1].flatMap((s) => [block(s * 2.4, 0.6, 7.55, 0.3, 1.7, 0.4, 0.08), block(s * 4.1, 2, 0, 0.35, 0.22, 9.4, 0.07), block(s * 2.75, 3, -1.6, 0.2, 0.3, 6.6, 0.07)]), block(0, 1.42, 7.45, 5, 0.24, 0.5, 0.08), block(0, 0.34, 7.64, 4.6, 0.14, 0.24, 0.05)); b.add(p.black, block(0, 0.45, 7.55, 4.4, 1.5, 0.22, 0.05), block(0, -0.5, 7, 4.6, 0.7, 1, 0.15), ...[-1, 1].flatMap((s) => [rod([s * 1.2, -0.7, 7], [s * 1.2, -0.75, 9.2], 0.2, 8), rod([s * 1.9, 3.2, 0.6], [s * 2.5, 5, 0], 0.16, 8)]));
  b.add(p.red, block(0, 0.92, 7.66, 4.1, 0.4, 0.12, 0.05), ...[-1.4, 0, 1.4].map((x) => block(x, -0.08, 7.66, 0.55, 0.2, 0.1, 0.03)), ...[-1, 1].map((s) => block(s * 1.2, -0.75, 9.25, 0.26, 0.26, 0.06, 0.02))); b.add(p.copper, ...[0, 1, 2, 3, 4].map((i) => block(0, 3.8, -1.3 - i * 0.5, 1.9, 0.12, 0.22, 0.03)), ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => block(s * 3.05, 0.25 + i * 0.3, 7.2, 0.7, 0.1, 0.1, 0.02))));
  for (const s of [-1, 1]) for (const [z, k, y] of [[4, 2.3, 0.7], [-4.5, 2.4, 1.9]]) {
    b.add(p.black, rod([s * 3.4, 0.9, z], [s * 9.4, y, z], 0.55, 10), block(s * 6, 1, z, 3.6, 1, 1.9, 0.2)); b.add(p.trim, block(s * 5.2, 1, z, 0.35, 1.25, 2.2, 0.08), block(s * 7.2, 1.1, z, 0.35, 1.25, 2.2, 0.08));
    engine(b, e, [s * 10.2, y, z], k, 0.16, 0.08); if (!dead) b.add(p.red, block(s * 10.2, y + 2.1, z + 2.45, 1, 0.2, 0.5, 0.04));
  }
  for (const s of [-1, 1]) { // the rack, and who hangs in it
    b.add(p.black, rod([s * 2.2, -1.1, -5.5], [s * 2.2, -1.1, 5.8], 0.14, 8));
    for (let i = 0; i < 5; i++) { const z = 5 - i * 2.4; b.add(bot, block(s * 2.2, -2, z, 0.95, 1, 0.6, 0.12), block(s * 2.2, -1.35, z + 0.05, 0.4, 0.4, 0.42, 0.1), ...[-1, 1].flatMap((k) => [block(s * 2.2 + k * 0.62, -2.05, z, 0.24, 1.15, 0.3, 0.06), block(s * 2.2 + k * 0.25, -3.05, z, 0.3, 1.25, 0.36, 0.06)])); b.add(p.red, block(s * 2.2, -1.33, z + 0.28, 0.24, 0.09, 0.04, 0.01)); }
  }
  if (dead) b.add(p.ember, block(1.6, 2.2, 3.6, 2.6, 0.6, 2, 0.2), block(-3.6, 1, 5.2, 1, 1.4, 1.6, 0.2), block(0, 2.9, -4.6, 2.2, 0.8, 1.4, 0.2));
  return b.build();
}

/** An engine that came off, still glowing where it was torn. */
export function tornEngine(): T.BufferGeometry { const b = new Batch(), p = paints(true); engine(b, { ...p, maroon: { ...p.maroon, hex: 0x3a1410 }, cap: { ...p.cap, hex: 0x55504c } }, [0, 0, 0], 1, 0, 0, true); return b.build(); }
/** A bent piece of armor, with one glowing edge. */
export function shard(): T.BufferGeometry {
  const b = new Batch(), sheet = (x: number[], y: number[]) => { const at: number[] = []; for (const [i, j, k] of [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]) for (const o of [[i, j, k, 0.07], [k, j, i, -0.07]]) for (const n of o.slice(0, 3)) at.push(x[n], (n === 4 ? 0.28 : 0) + o[3], y[n]); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.computeVertexNormals(); return g; };
  b.add({ hex: 0x2a2523, rough: 0.5, metal: 0.55, worn: 0.8 }, sheet([-1, 0.7, 1.05, -0.5, 0.1], [-0.6, -0.8, 0.35, 0.75, 0]), block(0.2, 0.3, 0, 0.16, 0.22, 1.1, 0.04)); b.add({ hex: 0x5a1c15, rough: 0.5, metal: 0.5, worn: 0.8 }, block(-0.35, 0.16, 0.05, 0.5, 0.08, 0.7, 0.02)); b.add({ hex: 0xff5a14, glow: 2.4 }, block(0.9, 0.05, -0.2, 0.12, 0.14, 0.8, 0.03)); return b.build();
}
