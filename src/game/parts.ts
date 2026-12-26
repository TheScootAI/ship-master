/** What goes into a pod. The outlines are what the player matches, and what the pod's panel is cut to. */
export type PartKind = 'gun' | 'box' | 'belt';
export interface Point { x: number; y: number }

/** Traced side on: 310 to one unit along, 258 to one unit up, from the middle of the gun. */
export const gunPoint = (px: number, py: number): Point => ({ x: (px - 718) / 310, y: (345 - py) / 258 });
const GUN: Point[] = ([
  [67, 300], [108, 298], [148, 298], [156, 311], [318, 299], [484, 296], [498, 282], [524, 280], [524, 226], [664, 226], [664, 284], [712, 296], [752, 308],
  [1312, 310], [1372, 316], [1372, 408], [700, 408], [690, 440], [470, 456], [447, 546], [380, 534], [408, 408], [325, 402], [172, 404], [176, 430], [164, 444], [125, 430], [108, 450], [67, 450],
] as const).map(([x, y]) => gunPoint(x, y)).reverse();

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

/** Outlines run counterclockwise, y up, around the point the part turns on. */
export const OUTLINES: Record<PartKind, Point[]> = {
  gun: GUN,
  box: [[-0.4, -0.5], [0.6, -0.5], [0.6, 0.24], [0.52, 0.24], [0.52, 0.5], [0.08, 0.5], [0.08, 0.24], [-0.6, 0.24], [-0.6, -0.3]].map(([x, y]) => ({ x, y })),
  belt: beltOutline(),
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
