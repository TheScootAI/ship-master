/** What goes into a pod. The outlines are what the player matches, and what the pod's panel is cut to. */
export type PartKind = 'gun' | 'box' | 'belt' | 'tube' | 'rocket' | 'pack' | 'crate' | 'grenade' | 'stim';
/** The parts a pod is really about. The rest goes in beside them. */
export const MAIN: ReadonlySet<PartKind> = new Set<PartKind>(['gun', 'tube', 'pack']);
export interface Point { x: number; y: number }

/** Traced side on: 310 to one unit along, 258 to one unit up, from the middle of the gun. */
export const gunPoint = (px: number, py: number): Point => ({ x: (px - 718) / 310, y: (345 - py) / 258 });
const GUN: Point[] = ([
  [67, 300], [108, 298], [148, 298], [156, 311], [318, 299], [484, 296], [498, 282], [524, 280], [524, 226], [664, 226], [664, 284], [712, 296], [752, 308],
  [1312, 310], [1372, 316], [1372, 408], [700, 408], [690, 440], [470, 456], [447, 546], [380, 534], [408, 408], [325, 402], [172, 404], [176, 430], [164, 444], [125, 430], [108, 450], [67, 450],
] as const).map(([x, y]) => gunPoint(x, y)).reverse();

/** The EAT-17, traced side on, from the middle of its outline. What stands out above the tube is drawn a third taller than it is, so it tells which way around the tube goes. */
export const TUBE_UNIT = 320;
export const tubePoint = (px: number, py: number): Point => ({ x: (px - 504) / TUBE_UNIT, y: (129 - (py < 73 ? 73 - (73 - py) * 1.35 : py)) / TUBE_UNIT });
const TUBE: Point[] = ([
  [3, 95], [24, 73], [30, 47], [47, 47], [47, 8], [205, 8], [257, 30], [257, 47], [296, 47], [508, 47], [537, 22], [780, 22], [826, 47], [826, 73],
  [1004, 73], [1004, 262], [424, 262], [416, 272], [192, 272], [184, 262], [24, 262], [3, 240],
] as const).map(([x, y]) => tubePoint(x, y)).reverse();

/** The belt lies in a curve: this many rounds, fanned around a point below it. */
export const BELT = { rounds: 7, step: 0.112, inner: 1.15, outer: 1.83, down: 1.5, half: 0.075 };
const fan = (r: number, a: number): Point => ({ x: Math.sin(a) * r, y: Math.cos(a) * r - BELT.down });
function beltOutline(): Point[] {
  const { rounds, step, inner, outer } = BELT, end = ((rounds - 1) / 2) * step, out: Point[] = [];
  for (let i = 0; i <= 8; i++) out.push(fan(inner, -end - step / 2 + ((2 * end + step) * i) / 8)); // along the case heads, left to right
  for (let i = rounds - 1; i >= 0; i--) { // back over the tips
    const a = -end + i * step;
    if (i === rounds - 1) out.push(fan(outer - 0.13, a + step * 0.5));
    out.push(fan(outer, a), fan(outer - (i ? 0.055 : 0.13), a - step * 0.5)); // shallow, so it still reads once it is cut a little wider
  }
  return out;
}

/** How big the rocket is, next to the numbers it is drawn with. */
export const ROCKET = 0.9;
const at = (...list: [number, number][]): Point[] => list.map(([x, y]) => ({ x, y }));

/** Outlines run counterclockwise, y up, around the point the part turns on. */
export const OUTLINES: Record<PartKind, Point[]> = {
  gun: GUN,
  box: [[-0.4, -0.5], [0.6, -0.5], [0.6, 0.24], [0.52, 0.24], [0.52, 0.5], [0.08, 0.5], [0.08, 0.24], [-0.6, 0.24], [-0.6, -0.3]].map(([x, y]) => ({ x, y })),
  belt: beltOutline(),
  tube: TUBE,
  rocket: at([-0.58, -0.21], [-0.36, -0.21], [-0.27, -0.08], [-0.1, -0.08], [0, -0.18], [0.24, -0.18], [0.46, -0.07], [0.58, -0.07], [0.58, 0.07], [0.46, 0.07], [0.24, 0.18], [0, 0.18], [-0.1, 0.08], [-0.27, 0.08], [-0.36, 0.21], [-0.58, 0.21]).map((p) => ({ x: p.x * ROCKET, y: p.y * ROCKET })),
  pack: at([-0.82, -1.06], [0.82, -1.06], [0.96, -0.92], [0.96, 0.3], [1.06, 0.38], [1.06, 0.72], [0.96, 0.8], [0.82, 0.94], [0.36, 0.94], [0.28, 1.12], [-0.28, 1.12], [-0.36, 0.94], [-0.82, 0.94], [-0.96, 0.8], [-1.06, 0.72], [-1.06, 0.38], [-0.96, 0.3], [-0.96, -0.92]),
  crate: at([-0.27, -0.56], [0.27, -0.56], [0.27, -0.22], [0.46, -0.22], [0.46, -0.08], [0.58, -0.08], [0.58, 0.28], [0.46, 0.28], [0.46, 0.44], [-0.56, 0.44], [-0.56, -0.22], [-0.27, -0.22]),
  grenade: at([-0.18, -0.56], [0.18, -0.56], [0.27, -0.47], [0.27, -0.1], [0.38, -0.1], [0.38, 0.28], [0.24, 0.5], [0.12, 0.56], [-0.22, 0.56], [-0.22, 0.42], [-0.27, 0.34], [-0.27, -0.47]),
  stim: at([-0.65, -0.17], [-0.55, -0.17], [-0.49, -0.13], [0.24, -0.13], [0.36, -0.06], [0.65, -0.06], [0.65, 0.06], [0.36, 0.06], [0.24, 0.13], [-0.49, 0.13], [-0.55, 0.17], [-0.65, 0.17]),
};

/** The same outline, this much bigger all around. */
export function grow(points: Point[], by: number): Point[] {
  return points.map((p, i) => {
    const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length];
    const l1 = Math.hypot(p.x - a.x, p.y - a.y), l2 = Math.hypot(b.x - p.x, b.y - p.y);
    const n1 = { x: (p.y - a.y) / l1, y: -(p.x - a.x) / l1 }, n2 = { x: (b.y - p.y) / l2, y: -(b.x - p.x) / l2 };
    const k = by / Math.max(0.45, 1 + n1.x * n2.x + n1.y * n2.y); // sharp corners are blunted
    return { x: p.x + (n1.x + n2.x) * k, y: p.y + (n1.y + n2.y) * k };
  });
}

/** Turned counterclockwise by this many quarters. */
export function quarter(p: Point, turns: number): Point {
  const t = ((turns % 4) + 4) % 4;
  return t === 0 ? { ...p } : t === 1 ? { x: -p.y, y: p.x } : t === 2 ? { x: -p.x, y: -p.y } : { x: p.y, y: -p.x };
}

/** Half sizes of the box each part fits in, for picking it up. */
export const REACH = Object.fromEntries(Object.entries(OUTLINES).map(([k, o]) => [k, {
  x: Math.max(...o.map((p) => Math.abs(p.x))), y: Math.max(...o.map((p) => Math.abs(p.y))),
}])) as Record<PartKind, Point>;
