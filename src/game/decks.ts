// The way through the ship that the drones race: where it goes, and how much room there is.
// Everything on it is placed by `s`, meters along the way, and by x (to the right) and y (up) from its middle line.

export type DeckId = 'kennel' | 'hall' | 'mess' | 'duct' | 'hangar' | 'bunks' | 'reactor' | 'ready';
export interface Deck { id: DeckId; name: string; from: number; to: number; /** From the middle to each wall. */ half: number; floor: number; ceil: number }

const deck = (id: DeckId, name: string, from: number, to: number, half: number, floor: number, ceil: number): Deck => ({ id, name, from, to, half, floor, ceil });
export const DECKS: Deck[] = [
  deck('kennel', 'The kennel', 0, 24, 3.2, 0, 4.2),
  deck('hall', 'Main hall', 24, 84, 2.6, 0, 4.4),
  deck('mess', 'Mess deck', 84, 128, 3.7, 0, 4.3),
  deck('duct', 'Air duct', 128, 170, 2.1, 0.35, 3.95),
  deck('hangar', 'Eagle hangar', 170, 250, 9, -4, 8.5),
  deck('bunks', 'Crew quarters', 250, 298, 2.9, 0, 4.1),
  deck('reactor', 'FTL drive', 298, 356, 5, -3.5, 7.5),
  deck('ready', 'Ready room', 356, 402, 3.3, 0, 4.4),
];
/** Where the noses are at the start, where the race ends, and where the backpacks stand. */
export const START = 9, FINISH = 383, DOCK = 393, END = 402;

/** Bends, [from, to, degrees to the right], and slopes, [from, to, degrees up]. */
const BENDS: [number, number, number][] = [[34, 60, 58], [64, 86, -48], [131, 154, 46], [188, 244, -42], [260, 292, -44], [303, 351, 104], [358, 374, -16]];
const SLOPES: [number, number, number][] = [[134, 147, 20], [151, 166, -26]];

const STEP = 0.5, SOFT = 6; // meters between two points of the curve, and over how many a bend begins
const N = Math.round((END + 40) / STEP) + 1, FIRST = 40; // it goes on for a bit at both ends, for the camera
interface Spot { x: number; y: number; z: number; yaw: number; pitch: number; /** Radians to the right in a meter. */ bend: number }
const way: Spot[] = (() => {
  const count = N + FIRST / STEP, at = (i: number) => i * STEP - FIRST;
  const soft = (f: (s: number) => number) => { const raw = Array.from({ length: count }, (_, i) => f(at(i))), w = SOFT / STEP; return raw.map((_, i) => { let sum = 0, n = 0; for (let k = -w; k <= w; k++) { const q = w + 1 - Math.abs(k); sum += (raw[i + k] ?? 0) * q; n += q; } return sum / n; }); };
  const bend = soft((s) => BENDS.reduce((v, [a, b, d]) => v + (s >= a && s < b ? (d * Math.PI) / 180 / (b - a) : 0), 0)), slope = soft((s) => SLOPES.reduce((v, [a, b, d]) => v + (s >= a && s < b ? (d * Math.PI) / 180 : 0), 0));
  const out: Spot[] = [];
  let x = 0, y = 0, z = FIRST, yaw = 0;
  for (let i = 0; i < count; i++) {
    out.push({ x, y, z, yaw, pitch: slope[i], bend: bend[i] });
    yaw += bend[i] * STEP;
    const m = yaw - (bend[i] * STEP) / 2;
    x += Math.sin(m) * Math.cos(slope[i]) * STEP; z -= Math.cos(m) * Math.cos(slope[i]) * STEP; y += Math.sin(slope[i]) * STEP;
  }
  return out;
})();
/** The middle line at `s`: a point, which way it heads and how it bends. */
export function spot(s: number): Spot {
  const f = Math.max(0, Math.min(way.length - 1.001, (s + FIRST) / STEP)), i = Math.floor(f), k = f - i, a = way[i], b = way[i + 1], m = (p: number, q: number) => p + (q - p) * k;
  return { x: m(a.x, b.x), y: m(a.y, b.y), z: m(a.z, b.z), yaw: m(a.yaw, b.yaw), pitch: m(a.pitch, b.pitch), bend: m(a.bend, b.bend) };
}
/** From meters along, right and up to a point in the ship. */
export function place(s: number, x: number, y: number): [number, number, number] {
  const p = spot(s), c = Math.cos(p.yaw), n = Math.sin(p.yaw), u = Math.sin(p.pitch), v = Math.cos(p.pitch);
  return [p.x + c * x - n * u * y, p.y + v * y, p.z + n * x + c * u * y];
}

export const deckAt = (s: number): Deck => DECKS.find((d) => s < d.to) ?? DECKS[DECKS.length - 1];

/** How far a drone keeps from the walls, and how quickly the way narrows toward the next door and widens after it (meters a meter). */
const SKIRT = 0.55, FUNNEL = 0.75;
/** In the big rooms the race keeps to the middle. */
const LANE = { half: 3.6, below: -1.7, above: 4.6 };
export interface Room { x: number; low: number; high: number }
/** Where a drone can be at `s`: x to either side, and how low and high. */
export function room(s: number): Room {
  let x = 9, low = -9, high = 9;
  for (const d of DECKS) {
    const off = Math.max(0, d.from - s, s - d.to) * FUNNEL;
    if (off > 9) continue;
    x = Math.min(x, Math.min(LANE.half, d.half - SKIRT) + off); low = Math.max(low, Math.max(LANE.below, d.floor + SKIRT) - off); high = Math.min(high, Math.min(LANE.above, d.ceil - SKIRT) + off);
  }
  return { x, low, high };
}
