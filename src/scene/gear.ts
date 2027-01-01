import * as T from 'three/webgpu';
import { Fn, attribute, mix, normalGeometry, positionGeometry, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TUBE_UNIT, gunPoint, tubePoint, type PartKind, type Point } from '../game/parts';
import { noiseTexture } from './planet';
import type { Coat } from './paint';

// The things that get loaded: modeled lying on their side, seen from above. z is up.

const data = Uint8Array.from(noiseTexture(5), (v) => v * 255);
export const grime = new T.DataTexture(data, 256, 256, T.RedFormat);
grime.wrapS = grime.wrapT = T.RepeatWrapping;
grime.minFilter = grime.magFilter = T.LinearFilter;
grime.needsUpdate = true;
/** 0 to 1, soft patches. Cheaper on a phone than working noise out for every dot. */
export const patches = (at: T.Node<'vec2'>): T.Node<'float'> => smoothstep(0.3, 0.72, texture(grime, at).r) as unknown as T.Node<'float'>;

type Num = T.Node<'float'>; type Vec = T.Node<'vec3'>;
function used(paint: Vec, bare: Vec, rough: Num, metal: Num, worn: Num): T.MeshStandardNodeMaterial {
  const m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide });
  const p = positionGeometry, smudge = patches(vec2(p.x.add(p.z.mul(0.7)), p.y.sub(p.z.mul(0.4))).mul(0.55)), streak = patches(vec2(p.x.mul(0.16), p.y.mul(3.3).add(p.z.mul(1.7)))).pow(3), grain = patches(vec2(p.x.add(p.z), p.y.sub(p.z)).mul(5.3));
  // On a flat plate only the bevels lean, so that is where the paint goes first.
  const lean = normalGeometry.z.abs(), edge = smoothstep(0.35, 0.6, lean).mul(smoothstep(0.985, 0.9, lean));
  const rubbed = edge.mul(smudge.mul(0.7).add(0.3)).mul(worn);
  m.colorNode = Fn(() => mix(paint.mul(smudge.mul(0.09).add(grain.mul(0.03)).add(0.88)), bare, rubbed.add(streak.mul(worn.mul(0.1)))))();
  m.roughnessNode = rough.add(smudge.sub(0.5).mul(0.07)).add(grain.sub(0.5).mul(0.03)).sub(rubbed.mul(0.15)).clamp(0.08, 1);
  m.metalnessNode = metal.add(rubbed.mul(0.3)).clamp(0, 1);
  return m;
}
/** What each `finish` was made with, for as long as nobody has painted anything else on it. */
const coats = new WeakMap<T.Material, { paint: { value: T.Color }; bare: { value: T.Color }; rough: { value: number }; metal: { value: number }; worn: { value: number }; glow: number; look: unknown; shine: unknown }>();
/** Whether parts of this can go into one shape with parts of another color: see `together`. */
export const plain = (m: T.Material): boolean => { const c = coats.get(m), q = m as T.MeshStandardNodeMaterial; return !!c && c.look === q.colorNode && !q.transparent && c.shine === q.emissiveNode && !q.positionNode && !q.polygonOffset && q.side === T.DoubleSide; };
/** The same paint for a `Batch`, for a model that goes into a room as one shape. */
export const coatOf = (m: T.Material): Coat | null => { const c = coats.get(m); return c ? { hex: c.paint.value.getHex(), rough: c.rough.value, metal: c.metal.value, worn: c.worn.value, glow: c.glow } : null; };
/** Used metal of any color: each corner knows its own. */
export const manyColored = (): T.MeshStandardNodeMaterial => {
  const at = (n: string) => attribute(n, 'vec4') as unknown as T.Node<'vec4'>, a = at('coat'), b = at('bared'), c = at('feel');
  const paint = a.rgb.mul(a.rgb), m = used(paint as never, b.rgb.mul(b.rgb) as never, c.x as never, c.y as never, c.z as never);
  m.emissiveNode = paint.mul(a.w);
  return m;
};
/**
 * One shape out of parts of different finishes. A phone pays for every mesh, small or large, and again for its shadow: a room had 350 of them,
 * most of them one bracket or one stripe. It looks the same, because the wear goes by where a part is in its own shape, and that stays.
 */
export function together(parts: [T.BufferGeometry, T.Material][]): T.BufferGeometry {
  const byte = (v: number) => Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 255);
  return mergeGeometries(parts.map(([from, m]) => {
    const c = coats.get(m)!, g = new T.BufferGeometry(), q = from.index ? from.toNonIndexed() : from, n = q.attributes.position.count, p = c.paint.value, b = c.bare.value;
    g.setAttribute('position', q.attributes.position); g.setAttribute('normal', q.attributes.normal);
    for (const [name, four] of [['coat', [byte(p.r), byte(p.g), byte(p.b), c.glow * 255]], ['bared', [byte(b.r), byte(b.g), byte(b.b), 255]], ['feel', [c.rough.value * 255, c.metal.value * 255, c.worn.value * 255, 255]]] as const) {
      const d = new Uint8Array(n * 4); for (let i = 0; i < n; i++) d.set(four, i * 4);
      g.setAttribute(name, new T.BufferAttribute(d, 4, true));
    }
    return g;
  }))!;
}

export interface Finish { rough?: number; metal?: number; /** How much bare metal shows on the edges. */ worn?: number; bare?: number; /** How much it shines of itself, in its own color. */ glow?: number }
/**
 * Painted or bare metal that has been used: smudges, scratches along it, and edges rubbed bright.
 * What differs from one to the next goes in as a `uniform` and not as a number, so that all of them are one and the same shader.
 * Translating shaders is what a phone spends its time on before a new place, and a room has up to thirty of these.
 */
export function finish(hex: number, look: Finish = {}): T.MeshStandardNodeMaterial {
  const c = { paint: uniform(new T.Color(hex)), bare: uniform(new T.Color(look.bare ?? 0x9aa3a6)), rough: uniform(look.rough ?? 0.5), metal: uniform(look.metal ?? 0.6), worn: uniform(look.worn ?? 0.5) }, glow = look.glow ?? 0;
  const m = used(c.paint as never, c.bare as never, c.rough as never, c.metal as never, c.worn as never);
  if (glow) m.emissiveNode = c.paint.mul(uniform(glow));
  coats.set(m, { ...c, glow, look: m.colorNode, shine: m.emissiveNode });
  return m;
}

const flat = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
/** A plate cut to an outline, `thick` through, with its middle at `z`. */
export function plate(points: Point[], thick: number, z = 0, bevel = 0.02, holes: Point[][] = []): T.BufferGeometry {
  const v = (o: Point[]) => o.map((p) => new T.Vector2(p.x, p.y)), s = new T.Shape(v(points));
  for (const h of holes) s.holes.push(new T.Path(v(h)));
  const b = Math.min(bevel, thick * 0.4);
  return flat(new T.ExtrudeGeometry(s, { depth: thick - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, z - thick / 2 + b));
}
export const block = (x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0.015) =>
  plate([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: x + (a * w) / 2, y: y + (b * h) / 2 })), d, z, bevel);
/** Round, lying along x, through [x, radius] steps. */
export const turned = (steps: [number, number][], y: number, z: number, sides = 20) =>
  flat(new T.LatheGeometry(steps.map(([x, r]) => new T.Vector2(r, x)), sides).rotateZ(-Math.PI / 2).translate(0, y, z));

/** Lettering sprayed on through a stencil. */
export function stencil(text: string, w: number, h: number, ink: string, font = 700): T.Mesh {
  const c = document.createElement('canvas');
  c.width = Math.round(w * 260); c.height = Math.round(h * 260);
  const g = c.getContext('2d')!;
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${font} ${c.height * 0.86}px "Barlow Semi Condensed", Console, "Arial Narrow", sans-serif`;
  g.fillText(text, c.width / 2, c.height * 0.55, c.width);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 70; i++) { const a = Math.sin(i * 12.9) * 43758.5, b = Math.sin(i * 78.2) * 12543.1; g.globalAlpha = 0.6; g.fillRect((a - Math.floor(a)) * c.width, (b - Math.floor(b)) * c.height, 1 + (i % 4), 1 + (i % 3)); }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.receiveShadow = true;
  return m;
}

export interface Kit { dark: T.Material; mid: T.Material; steel: T.Material; rubber: T.Material; brass: T.Material; copper: T.Material; yellow: T.Material; black: T.Material; blued: T.Material; mustard: T.Material; olive: T.Material; orange: T.Material }
export const kit = (): Kit => ({
  dark: finish(0x34393b, { rough: 0.46, metal: 0.55, worn: 0.75 }), mid: finish(0x4a4f4c, { rough: 0.55, metal: 0.4, worn: 0.7 }),
  steel: finish(0xa9afb0, { rough: 0.3, metal: 0.95, worn: 0.3, bare: 0xe6ecee }), rubber: finish(0x1b1d1e, { rough: 0.82, metal: 0.05, worn: 0.12 }),
  brass: finish(0xd9a03c, { rough: 0.26, metal: 1, worn: 0.3, bare: 0xffe2a0 }), copper: finish(0xc8693a, { rough: 0.3, metal: 1, worn: 0.2, bare: 0xffc09a }),
  yellow: finish(0xe0b21c, { rough: 0.6, metal: 0.1, worn: 0.6 }), blued: finish(0x565e64, { rough: 0.6, metal: 0.35, worn: 0.5 }), mustard: finish(0xb07a10, { rough: 0.6, metal: 0.1, worn: 0.4 }), olive: finish(0x555b3f, { rough: 0.55, metal: 0.3, worn: 0.6 }), orange: finish(0xb04a1c, { rough: 0.55, metal: 0.2, worn: 0.5 }), black: finish(0x101213, { rough: 0.7, metal: 0.2, worn: 0.15 }),
});

const mixed = new WeakMap<T.Material, T.Material>(); // one for each kit
export function assemble(k: Kit, list: Partial<Record<keyof Kit, T.BufferGeometry[]>>): T.Group {
  const g = new T.Group(), all: [T.BufferGeometry, T.Material][] = [], add = (shape: T.BufferGeometry, look: T.Material) => { const m = new T.Mesh(shape, look); m.castShadow = m.receiveShadow = true; g.add(m); };
  for (const [name, parts] of Object.entries(list)) { const m = k[name as keyof Kit]; if (plain(m)) for (const p of parts!) all.push([p, m]); else add(mergeGeometries(parts!)!, m); }
  if (all.length) { let look = mixed.get(k.dark); if (!look) mixed.set(k.dark, look = manyColored()); add(together(all), look); }
  return g;
}

/** One round lying along x, tip to the right, `long` from end to end. */
function round(long: number, r: number, x: number, y: number, z: number, turn = 0): { brass: T.BufferGeometry; copper: T.BufferGeometry } {
  const place = (g: T.BufferGeometry) => g.rotateZ(turn).translate(x, y, z), s = -long / 2, at = (q: number) => s + long * q;
  return {
    brass: place(turned([[at(0), 0], [at(0), r * 0.96], [at(0.03), r], [at(0.045), r * 0.8], [at(0.07), r * 0.82], [at(0.09), r], [at(0.56), r * 0.94], [at(0.65), r * 0.6], [at(0.72), r * 0.58]], 0, 0, 14)),
    copper: place(turned([[at(0.71), r * 0.53], [at(0.82), r * 0.48], [at(0.92), r * 0.3], [at(0.98), r * 0.1], [at(1), 0]], 0, 0, 14)),
  };
}

function gun(k: Kit): T.Group {
  const o = (...list: [number, number][]) => list.map(([x, y]) => gunPoint(x, y)).reverse();
  const rect = (x0: number, y0: number, x1: number, y1: number) => o([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
  const X = (px: number) => gunPoint(px, 0).x, Y = (py: number) => gunPoint(0, py).y;
  const dark = [
    plate(o([112, 300], [148, 299], [156, 312], [318, 300], [318, 400], [172, 402], [178, 430], [164, 442], [126, 428], [112, 440]), 0.24, 0, 0.045, [rect(140, 366, 184, 384)]), // stock
    plate(o([327, 300], [484, 297], [498, 284], [562, 284], [712, 298], [742, 306], [742, 358], [690, 380], [327, 380]), 0.34, 0, 0.05), // receiver
    plate(o([327, 376], [546, 376], [546, 410], [408, 410], [327, 400]), 0.24, 0, 0.02),
    plate(o([462, 404], [548, 404], [548, 458], [470, 458]), 0.1, 0, 0.015, [o([476, 416], [534, 416], [534, 448], [482, 448])]), // trigger guard
    plate(o([700, 364], [1364, 357], [1370, 386], [1368, 407], [700, 407]), 0.22, 0, 0.03), // rail under the barrel
    plate(rect(546, 372, 692, 438), 0.36, 0, 0.03, [rect(566, 392, 672, 430)]), // where a box of ammunition clips on
    plate(rect(588, 266, 656, 292), 0.16, 0, 0.02),
    turned([[X(560), 0], [X(560), 0.074], [X(566), 0.082], [X(658), 0.082], [X(664), 0.074], [X(664), 0]], Y(249), 0.02), // sight
    block(X(1326), Y(336), 0, 0.09, 0.2, 0.17), block(X(1352), Y(366), 0, 0.09, 0.09, 0.15),
  ];
  const mid = [
    plate(rect(500, 314, 572, 352), 0.4, 0, 0.02), plate(rect(664, 318, 738, 352), 0.4, 0, 0.02), plate(o([286, 324], [318, 322], [318, 356], [286, 356]), 0.31, 0, 0.05), plate(rect(328, 322, 374, 357), 0.41, 0, 0.05),
    plate(rect(400, 388, 540, 396), 0.29, 0, 0.01), plate(o([1000, 388], [1364, 386], [1366, 394], [1006, 394]), 0.25, 0, 0.008), plate(rect(704, 364, 798, 374), 0.27, 0, 0.012),
    ...Array.from({ length: 6 }, (_, i) => block(X(503 + i * 11), Y(284), 0, 0.018, 0.03, 0.14, 0.004)),
    turned([[X(524), 0.06], [X(524), 0.082], [X(556), 0.082], [X(560), 0.07]], Y(249), 0.02),
    ...[[345, 390], [518, 390], [715, 310], [352, 310], [728, 370]].map(([x, y]) => turned([[0, 0], [0, 0.024], [0.03, 0.024], [0.034, 0]], 0, 0, 10).rotateY(-Math.PI / 2).translate(X(x), Y(y), y > 372 && x < 600 ? 0.11 : 0.16)),
  ];
  const steel = [
    turned([[X(752), 0], [X(752), 0.052], [X(1312), 0.05], [X(1340), 0.038], [X(1360), 0.038], [X(1362), 0.03], [X(1372), 0.03], [X(1372), 0]], Y(329), 0.02),
    ...[740, 748].map((x) => turned([[X(x), 0.03], [X(x), 0.078], [X(x + 5), 0.078], [X(x + 5), 0.03]], Y(329), 0.02)),
    plate(o([494, 418], [500, 418], [501, 432], [506, 444], [500, 446], [494, 434]), 0.05, 0, 0.008), // trigger
    block(X(622), Y(303), 0.18, 0.2, 0.025, 0.05),
  ];
  const rubber = [
    plate(o([67, 301], [106, 299], [108, 446], [67, 448]), 0.32, 0, 0.04), ...Array.from({ length: 7 }, (_, i) => block(X(99), Y(316 + i * 19), 0, 0.03, 0.035, 0.345, 0.006)),
    plate(o([410, 408], [470, 410], [462, 470], [446, 544], [382, 532]), 0.23, 0, 0.055),
    ...Array.from({ length: 5 }, (_, i) => block(X(436 - i * 5), Y(440 + i * 18), 0, 0.13, 0.018, 0.25, 0.006)),
    plate(rect(569, 395, 669, 427), 0.24, 0, 0), // the dark inside of the clip
  ];
  const belt = [309, 322, 335, 348, 361].map((y) => round(0.27, 0.0245, X(620), Y(y), 0.19));
  const g = assemble(k, { dark, mid, steel, rubber, brass: belt.map((b) => b.brass), copper: belt.map((b) => b.copper), black: [309, 322, 335, 348, 361].flatMap((y) => [598, 616].map((x) => block(X(x), Y(y), 0.19, 0.022, 0.056, 0.058, 0.004))), yellow: [block(X(537), Y(249), 0.085, 0.018, 0.1, 0.04, 0.004), block(X(840), Y(385), 0, 0.02, 0.1, 0.235, 0.004), block(X(850), Y(385), 0, 0.012, 0.1, 0.235, 0.004)] });
  const name = stencil('MG-43', 0.34, 0.12, '#d8dccf');
  name.position.set(X(432), Y(334), 0.173);
  g.add(name);
  return g;
}

function box(k: Kit): T.Group {
  const o = (list: number[][]) => list.map(([x, y]) => ({ x, y }));
  const body = o([[-0.4, -0.5], [0.6, -0.5], [0.6, 0.24], [-0.6, 0.24], [-0.6, -0.3]]);
  const rounds = [0.2, 0.3, 0.4].map((x) => round(0.34, 0.045, x, 0.3, 0.075, Math.PI / 2));
  const g = assemble(k, {
    mid: [plate(body, 0.4, 0, 0.05), plate(o([[-0.36, -0.4], [0.5, -0.4], [0.5, 0.12], [-0.48, 0.12], [-0.48, -0.27]]), 0.44, 0, 0.02)],
    dark: [
      plate(o([[0.08, 0.2], [0.52, 0.2], [0.52, 0.5], [0.08, 0.5]]), 0.28, -0.03, 0.03, [o([[0.14, 0.24], [0.46, 0.24], [0.46, 0.46], [0.14, 0.46]])]), plate(o([[0.12, 0.2], [0.48, 0.2], [0.48, 0.48], [0.12, 0.48]]), 0.05, -0.13, 0),
      block(-0.55, -0.02, 0, 0.12, 0.42, 0.45, 0.03), block(0.555, -0.13, 0, 0.1, 0.62, 0.45, 0.03), block(-0.27, 0.215, 0, 0.44, 0.06, 0.46, 0.02), block(0.08, -0.47, 0, 0.74, 0.07, 0.46, 0.02),
    ],
    steel: [[-0.55, 0.14], [-0.55, -0.2], [0.555, 0.12], [0.555, -0.4]].map(([x, y]) => turned([[0, 0], [0, 0.026], [0.02, 0.026], [0.024, 0]], 0, 0, 10).rotateY(-Math.PI / 2).translate(x, y, 0.22)),
    yellow: [block(-0.3, -0.37, 0.215, 0.18, 0.07, 0.03, 0.006), block(0.36, -0.37, 0.215, 0.18, 0.07, 0.03, 0.006)],
    brass: rounds.map((r) => r.brass), copper: rounds.map((r) => r.copper),
  });
  const n = stencil('175', 0.52, 0.27, '#d8dccf');
  n.position.set(0.02, -0.08, 0.224);
  g.add(n);
  return g;
}

/** The EAT-17: a sealed tube with its sight and grip folded down. It flies out to the right. */
function tube(k: Kit): T.Group {
  const S = TUBE_UNIT, X = (px: number) => tubePoint(px, 0).x, Y = (py: number) => tubePoint(0, py).y, axis = Y(167.5), R = 94.5 / S;
  const o = (...list: [number, number][]) => list.map(([x, y]) => tubePoint(x, y)).reverse();
  const ring = (a: number, b: number, r: number, bevel = 0.008) => turned([[X(a), r - 0.05], [X(a), r - bevel], [X(a) + bevel, r], [X(b) - bevel, r], [X(b), r - bevel], [X(b), r - 0.05]], axis, 0, 40);
  /** Part of a sleeve around the tube, from `a` to `b` around it. 0 faces up, and more is nearer the bottom edge. */
  const sleeve = (x0: number, x1: number, r: number, a: number, b: number) => flat(new T.LatheGeometry([[X(x0), R - 0.02], [X(x0), r - 0.01], [X(x0) + 0.01, r], [X(x1) - 0.01, r], [X(x1), r - 0.01], [X(x1), R - 0.02]].map(([x, q]) => new T.Vector2(q, x)), 18, a, b - a).rotateZ(-Math.PI / 2).translate(0, axis, 0));
  const g = assemble(k, {
    blued: [
      turned([[X(110), 0], [X(110), R - 0.012], [X(118), R], [X(954), R], [X(958), R - 0.012], [X(958), 0]], axis, 0, 44),
      turned([[X(990), 0.2], [X(990), R], [X(1000), R], [X(1004), R - 0.02], [X(1004), R - 0.05], [X(994), R - 0.07], [X(994), 0]], axis, 0, 44),
    ],
    mid: [turned([[X(3), 0], [X(3), 0.22], [X(6), 0.237], [X(24), R], [X(86), R], [X(88), R - 0.01], [X(88), 0]], axis, 0, 44)],
    yellow: [ring(91, 106, R + 0.002), ring(966, 988, R + 0.002), turned([[0, 0], [0, 0.018], [0.03, 0.018], [0.03, 0]], 0, 0, 10).rotateY(-Math.PI / 2).translate(X(650), Y(121), 0.36)],
    black: [ring(86, 112, R - 0.012), ring(956, 992, R - 0.014), plate(o([600, 36], [770, 36], [770, 40], [600, 40]), 0.13, 0.05, 0)],
    dark: [
      sleeve(192, 416, R + 0.026, -0.32, 1.62), ring(551, 583, R + 0.022, 0.01), ring(785, 820, R + 0.022, 0.01),
      plate(o([30, 47], [257, 47], [286, 47], [296, 54], [296, 82], [116, 88], [30, 84]), 0.3, 0, 0.03), // the front mount, under the sight
      plate(o([204, 50], [226, 26], [257, 26], [257, 50]), 0.16, 0, 0.02),
      turned([[X(47), 0.03], [X(47), 0.054], [X(50), 0.06], [X(118), 0.06], [X(121), 0.05], [X(196), 0.05], [X(204), 0.04], [X(204), 0]], Y(28), 0.03),
      plate(o([134, 10], [160, 8], [200, 8], [204, 18], [134, 22]), 0.12, 0, 0.015),
      plate(o([508, 47], [826, 47], [826, 82], [508, 82]), 0.32, 0, 0.035), plate(o([537, 24], [780, 24], [812, 47], [537, 47]), 0.24, 0, 0.03), // the rear mount
      plate(o([545, 68], [676, 66], [692, 74], [692, 134], [654, 136], [650, 112], [630, 102], [628, 88], [545, 84]), 0.09, 0.32, 0.02), // the grip and its button
    ],
    steel: [
      ...[-0.05, 0.05].map((z) => turned([[X(290), 0], [X(290), 0.014], [X(514), 0.014], [X(514), 0]], Y(59), z, 10)),
      ...[[60, 66], [276, 66], [522, 66], [812, 66]].map(([x, y]) => turned([[0, 0], [0, 0.02], [0.02, 0.02], [0.024, 0]], 0, 0, 10).rotateY(-Math.PI / 2).translate(X(x), Y(y), 0.15)),
    ],
  });
  /** Words painted on the tube, `a` around from its top. */
  const paint = (words: string, px: number, a: number, w: number, h: number, r = R + 0.03) => { const m = stencil(words, w, h, '#d8dccf'); m.position.set(X(px), axis - Math.sin(a) * r, Math.cos(a) * r); m.rotation.x = a; g.add(m); };
  paint('CAUTION', 304, 0.02, 0.36, 0.1); paint('\u2192', 304, 0.5, 0.34, 0.2); paint('DIRECTION OF FLIGHT', 304, 0.84, 0.5, 0.065);
  paint('\u25BC', 567, -0.72, 0.06, 0.06); paint('\u25BC', 802, -0.72, 0.06, 0.06); paint('EAT-17', 890, 0.1, 0.27, 0.095, R + 0.004);
  return g;
}

/** Three rounds side by side, the mark on every ammunition box. */
const mark = (x: number, y: number, z: number, h: number) => [-1, 0, 1].map((i) => plate([[-0.09, -0.5], [0.09, -0.5], [0.09, 0.12], [0.045, 0.34], [0, 0.5], [-0.045, 0.34], [-0.09, 0.12]].map(([a, b]) => ({ x: x + i * h * 0.27 + a * h, y: y + b * h })), 0.012, z, 0));
export const rect = (x: number, y: number, w: number, h: number, c: number): Point[] => [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]].map(([a, b]) => ({ x: x + a, y: y + b }));

/** The B-1: a hard backpack with four boxes of supplies in it. */
function pack(k: Kit): T.Group {
  const cells = [[-0.43, 0.42], [0.43, 0.42], [-0.43, -0.49], [0.43, -0.49]], frame = rect(0, -0.06, 0.96, 1, 0.14);
  const corners = cells.flatMap(([x, y]) => [-1, 1].flatMap((a) => [-1, 1].map((b) => block(x + a * 0.335, y + b * 0.37, 0.3, 0.07, 0.05, 0.03, 0.006))));
  return assemble(k, {
    dark: [
      plate(frame, 0.4, -0.1, 0.05), plate(frame, 0.22, 0.2, 0.012, cells.map(([x, y]) => rect(x, y, 0.4, 0.43, 0.04))),
      ...[-1, 1].flatMap((s) => [plate(rect(s * 0.97, 0.55, 0.09, 0.17, 0.05), 0.3, 0, 0.04), block(s * 0.9, -0.5, 0.31, 0.06, 0.6, 0.05, 0.01)]), // where the straps hook on
      block(0, 1.075, 0, 0.56, 0.09, 0.14, 0.03), ...[-1, 1].map((s) => block(s * 0.25, 1, 0, 0.08, 0.2, 0.13, 0.025)), // handle
      ...[-0.6, 0.6].map((x) => block(x, -0.99, 0.3, 0.3, 0.1, 0.06, 0.015)),
    ],
    black: [plate(rect(0, -0.03, 0.86, 0.9, 0.05), 0.05, 0.1, 0), ...cells.flatMap(([x, y]) => mark(x, y + 0.02, 0.306, 0.3))],
    yellow: cells.map(([x, y]) => plate(rect(x, y, 0.365, 0.395, 0.03), 0.24, 0.18, 0.025)),
    steel: [...corners, ...[-1, 1].flatMap((s) => [0.86, -0.95].map((y) => turned([[0, 0], [0, 0.03], [0.02, 0.03], [0.024, 0]], 0, 0, 10).rotateY(-Math.PI / 2).translate(s * 0.78, y, 0.3)))],
    mid: [block(0, 0.905, 0.3, 0.5, 0.05, 0.05, 0.012), block(0, -0.035, 0.31, 1.5, 0.05, 0.03, 0.01), block(0, -0.035, 0.312, 0.05, 1.7, 0.03, 0.01)],
  });
}

/** One box of supplies, as it sits in the resupply pod: a yellow lid, its bracket and its roller. */
function crate(k: Kit): T.Group {
  const lie = (steps: [number, number][]) => turned(steps, -0.455, 0, 22);
  return assemble(k, {
    dark: [
      plate([[-0.54, -0.2], [0.44, -0.2], [0.44, 0.42], [-0.54, 0.42]].map(([x, y]) => ({ x, y })), 0.34, -0.03, 0.03),
      plate([[0.38, -0.07], [0.54, -0.07], [0.57, -0.04], [0.57, 0.24], [0.54, 0.27], [0.38, 0.27]].map(([x, y]) => ({ x, y })), 0.42, 0, 0.03),
      ...[-0.215, 0.215].map((x) => block(x, -0.355, 0, 0.09, 0.36, 0.24, 0.03)), lie([[-0.25, 0], [-0.25, 0.07], [0.25, 0.07], [0.25, 0]]), lie([[-0.09, 0.05], [-0.09, 0.092], [0.09, 0.092], [0.09, 0.05]]),
    ],
    yellow: [plate(rect(-0.07, 0.11, 0.43, 0.27, 0.02), 0.1, 0.16, 0.025)],
    steel: [
      lie([[-0.17, 0], [-0.17, 0.081], [-0.1, 0.081], [-0.1, 0]]), lie([[0.1, 0], [0.1, 0.081], [0.17, 0.081], [0.17, 0]]),
      block(0.39, 0.11, 0.17, 0.03, 0.56, 0.09, 0.008), ...[[-0.45, -0.14], [0.31, -0.14], [-0.45, 0.36], [0.31, 0.36]].map(([x, y]) => block(x, y, 0.21, 0.09, 0.05, 0.03, 0.006)),
    ],
    black: mark(-0.07, 0.11, 0.214, 0.26),
    mid: [block(0.5, 0.17, 0.2, 0.07, 0.11, 0.05, 0.012), block(0.5, 0.03, 0.2, 0.07, 0.11, 0.05, 0.012)],
  });
}

/** The G-12: a ribbed can with its lever down one side. */
function grenade(k: Kit): T.Group {
  const up = (steps: [number, number][], sides = 26) => turned(steps, 0, 0, sides).rotateZ(Math.PI / 2);
  const teeth = [-0.42, 0.29].flatMap((y) => Array.from({ length: 12 }, (_, i) => block(0, y, 0.262, 0.07, 0.05, 0.03, 0.006).rotateY((i * Math.PI) / 6)));
  return assemble(k, {
    dark: [up([[-0.55, 0], [-0.55, 0.15], [-0.5, 0.18], [-0.5, 0]]), up([[0.34, 0], [0.34, 0.15], [0.42, 0.13], [0.42, 0]])],
    rubber: [up([[-0.345, 0], [-0.345, 0.24], [-0.33, 0.258], [-0.24, 0.258], [-0.225, 0.226], [-0.2, 0.226], [-0.185, 0.254], [-0.11, 0.254], [-0.095, 0.226], [-0.07, 0.226], [-0.055, 0.254], [0.02, 0.254], [0.035, 0.226], [0.06, 0.226], [0.075, 0.258], [0.185, 0.258], [0.2, 0.24], [0.2, 0]])],
    orange: [up([[-0.39, 0], [-0.39, 0.247], [-0.345, 0.247], [-0.345, 0]]), up([[0.2, 0], [0.2, 0.247], [0.25, 0.247], [0.25, 0]])],
    steel: [
      up([[-0.5, 0], [-0.5, 0.24], [-0.48, 0.258], [-0.4, 0.258], [-0.385, 0.24], [-0.385, 0]]), up([[0.24, 0], [0.24, 0.24], [0.255, 0.258], [0.325, 0.258], [0.345, 0.23], [0.345, 0]]), ...teeth,
      plate([[-0.12, 0.4], [0.12, 0.4], [0.14, 0.47], [0.08, 0.545], [-0.09, 0.545], [-0.2, 0.52], [-0.2, 0.47], [-0.12, 0.46]].map(([x, y]) => ({ x, y })), 0.12, 0, 0.015),
      plate([[0.06, 0.5], [0.2, 0.44], [0.33, 0.26], [0.33, 0.02], [0.295, -0.08], [0.33, -0.09], [0.37, 0.01], [0.37, 0.27], [0.23, 0.48], [0.1, 0.545]].map(([x, y]) => ({ x, y })), 0.09, 0, 0.01),
    ],
    yellow: [block(-0.16, 0.495, 0.075, 0.06, 0.03, 0.02, 0.005)],
  });
}

/** One shot of the good stuff. The needle points right. */
function stim(k: Kit): T.Group {
  const g = assemble(k, {
    black: [turned([[-0.64, 0], [-0.64, 0.145], [-0.625, 0.158], [-0.58, 0.158], [-0.57, 0.145], [-0.57, 0]], 0, 0), turned([[-0.4, 0], [-0.4, 0.12], [-0.385, 0.127], [-0.19, 0.127], [-0.18, 0.12], [-0.18, 0]], 0, 0), turned([[0, 0], [0, 0.12], [0.012, 0.127], [0.24, 0.127], [0.24, 0]], 0, 0)],
    mustard: [turned([[-0.58, 0], [-0.58, 0.112], [-0.46, 0.112], [-0.46, 0]], 0, 0), turned([[-0.45, 0], [-0.45, 0.13], [-0.44, 0.142], [-0.42, 0.142], [-0.405, 0.13], [-0.405, 0]], 0, 0), turned([[-0.19, 0], [-0.19, 0.126], [-0.18, 0.134], [-0.15, 0.134], [-0.14, 0.126], [0.005, 0.126], [0.005, 0]], 0, 0), turned([[0.235, 0], [0.235, 0.129], [0.275, 0.1], [0.275, 0]], 0, 0)],
    dark: [-0.11, -0.085, -0.06, -0.035].map((x) => block(x, 0, 0.118, 0.012, 0.13, 0.03, 0.002)),
    steel: [turned([[0.27, 0], [0.27, 0.07], [0.33, 0.062], [0.37, 0.035], [0.37, 0]], 0, 0, 16), turned([[0.36, 0], [0.36, 0.017], [0.61, 0.014], [0.645, 0]], 0, 0, 10)],
  });
  const n = stencil('STIM', 0.17, 0.085, '#d8dccf');
  n.position.set(0.125, 0, 0.131);
  g.add(n);
  return g;
}

/** Half as thick as it is, for resting it on things. */
export const HALF: Record<PartKind, number> = { gun: 0.19, box: 0.22, tube: 0.31, pack: 0.31, bomb: 0.8, crate: 0.21, grenade: 0.27, stim: 0.15 };
/** Every part but the bomb, which lives and is in nuke.ts. */
export const model = (kind: Exclude<PartKind, 'bomb'>, k: Kit): T.Group => ({ gun, box, tube, pack, crate, grenade, stim })[kind](k);
