import * as T from 'three/webgpu';
import { Fn, color, float, mix, normalGeometry, positionGeometry, smoothstep, texture, vec2 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BELT, gunPoint, type PartKind, type Point } from '../game/parts';
import { noiseTexture } from './planet';

// The things that get loaded: modeled lying on their side, seen from above. z is up.

const data = Uint8Array.from(noiseTexture(5), (v) => v * 255);
const grime = new T.DataTexture(data, 256, 256, T.RedFormat);
grime.wrapS = grime.wrapT = T.RepeatWrapping;
grime.minFilter = grime.magFilter = T.LinearFilter;
grime.needsUpdate = true;
/** 0 to 1, soft patches. Cheaper on a phone than working noise out for every dot. */
export const patches = (at: T.Node<'vec2'>): T.Node<'float'> => smoothstep(0.3, 0.72, texture(grime, at).r) as unknown as T.Node<'float'>;

export interface Finish { rough?: number; metal?: number; /** How much bare metal shows on the edges. */ worn?: number; bare?: number }
/** Painted or bare metal that has been used: smudges, scratches along it, and edges rubbed bright. */
export function finish(hex: number, { rough = 0.5, metal = 0.6, worn = 0.5, bare = 0x9aa3a6 }: Finish = {}): T.MeshStandardNodeMaterial {
  const m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide });
  const p = positionGeometry, smudge = patches(vec2(p.x.add(p.z.mul(0.7)), p.y.sub(p.z.mul(0.4))).mul(0.55)), streak = patches(vec2(p.x.mul(0.16), p.y.mul(3.3).add(p.z.mul(1.7)))).pow(3), grain = patches(vec2(p.x.add(p.z), p.y.sub(p.z)).mul(5.3));
  // On a flat plate only the bevels lean, so that is where the paint goes first.
  const lean = normalGeometry.z.abs(), edge = smoothstep(0.35, 0.6, lean).mul(smoothstep(0.985, 0.9, lean));
  const rubbed = edge.mul(smudge.mul(0.7).add(0.3)).mul(worn);
  m.colorNode = Fn(() => mix(color(hex).mul(smudge.mul(0.09).add(grain.mul(0.03)).add(0.88)), color(bare), rubbed.add(streak.mul(worn * 0.1))))();
  m.roughnessNode = float(rough).add(smudge.sub(0.5).mul(0.07)).add(grain.sub(0.5).mul(0.03)).sub(rubbed.mul(0.15)).clamp(0.08, 1);
  m.metalnessNode = float(metal).add(rubbed.mul(0.3)).clamp(0, 1);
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
const turned = (steps: [number, number][], y: number, z: number, sides = 20) =>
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

export interface Kit { dark: T.Material; mid: T.Material; steel: T.Material; rubber: T.Material; brass: T.Material; copper: T.Material; yellow: T.Material; black: T.Material }
export const kit = (): Kit => ({
  dark: finish(0x34393b, { rough: 0.46, metal: 0.55, worn: 0.75 }), mid: finish(0x4a4f4c, { rough: 0.55, metal: 0.4, worn: 0.7 }),
  steel: finish(0xa9afb0, { rough: 0.3, metal: 0.95, worn: 0.3, bare: 0xe6ecee }), rubber: finish(0x1b1d1e, { rough: 0.82, metal: 0.05, worn: 0.12 }),
  brass: finish(0xd9a03c, { rough: 0.26, metal: 1, worn: 0.3, bare: 0xffe2a0 }), copper: finish(0xc8693a, { rough: 0.3, metal: 1, worn: 0.2, bare: 0xffc09a }),
  yellow: finish(0xe0b21c, { rough: 0.6, metal: 0.1, worn: 0.6 }), black: finish(0x101213, { rough: 0.7, metal: 0.2, worn: 0.15 }),
});

function assemble(k: Kit, list: Partial<Record<keyof Kit, T.BufferGeometry[]>>): T.Group {
  const g = new T.Group();
  for (const [name, parts] of Object.entries(list)) {
    const m = new T.Mesh(mergeGeometries(parts!)!, k[name as keyof Kit]);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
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

function belt(k: Kit): T.Group {
  const { rounds, step, inner, outer, down } = BELT, long = outer - inner, mid = inner + long / 2, brass = [], copper = [], black = [], steel = [];
  for (let i = 0; i < rounds; i++) {
    const a = (i - (rounds - 1) / 2) * step, put = (g: T.BufferGeometry, r: number) => g.rotateZ(-a).translate(Math.sin(a) * r, Math.cos(a) * r - down, 0);
    const one = round(long, 0.066, Math.sin(a) * mid, Math.cos(a) * mid - down, 0, Math.PI / 2 - a);
    brass.push(one.brass); copper.push(one.copper);
    black.push(put(block(0, 0, 0, 0.15, 0.06, 0.15, 0.02), inner + 0.15), put(block(0, 0, 0, 0.158, 0.06, 0.15, 0.02), inner + 0.32));
    if (i < rounds - 1) { const b = a + step / 2; steel.push(block(0, 0, 0.055, 0.05, 0.1, 0.03, 0.006).rotateZ(-b).translate(Math.sin(b) * (inner + 0.235), Math.cos(b) * (inner + 0.235) - down, 0)); }
  }
  return assemble(k, { brass, copper, black, steel });
}

/** Half as thick as it is, for resting it on things. */
export const HALF: Record<PartKind, number> = { gun: 0.19, box: 0.22, belt: 0.075 };
export const model = (kind: PartKind, k: Kit): T.Group => ({ gun, box, belt })[kind](k);
