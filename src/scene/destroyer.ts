import * as T from 'three/webgpu';
import { Rng } from '../game/rng';
import { bar, block, both, flat, hull, join, plate, tube, type P3, type Skin } from './pelican';
import { Press } from './plating';

/**
 * Your own ship from outside, after the picture that Scott sent, nose to -z and about 13 long: an engine house at
 * the back between two folded armor cheeks, a hangar in a block on each side, and a very long flat gun deck in two
 * lanes with railings, that reads the ship's name. The hellpods leave through the slots in its belly.
 */
const PALE: Skin = [0.16, 0.177, 0.21, 0.4], GREY: Skin = [0.115, 0.124, 0.142, 0.35], DARK: Skin = [0.062, 0.067, 0.077, 0.3], DECK: Skin = [0.036, 0.039, 0.046, 0.3], PIT: Skin = [0.012, 0.013, 0.016, 0], YELLOW: Skin = [0.5, 0.29, 0.008, 0.3], WHITE: Skin = [0.4, 0.42, 0.46, 0.5];
const PORT: Skin = [1, 0.86, 0.6, 2.4], JET: Skin = [0.22, 0.6, 1, 2.6], TINY: Skin = [0.95, 0.97, 1, 3], HATCH: Skin = [1, 0.42, 0.1, 3];
/** The engines, from the middle of the ship: across, up, how far back, and how wide. */
export const JETS: [number, number, number, number][] = [
  ...[[0, 0.34], [0, -0.42], [0.72, -0.04], [-0.72, -0.04], [0.74, 0.74], [-0.74, 0.74], [0.74, -0.82], [-0.74, -0.82]].map(([x, y]) => [x, y, 4.35, 0.335] as [number, number, number, number]),
  [2.3, 0, 4.15, 0.36], [-2.3, 0, 4.15, 0.36],
];
/** Where the four pods come out: one behind the other along the keel, from the bow to the engines, so that they fall side by side. */
export const SLOTS: [number, number, number][] = [[0, -0.62, -4.3], [0, -0.86, -2.1], [0, -1.5, 0.1], [0, -1.5, 2.3]];
/** The way into the hangar: how far out it is, where its middle is along the ship and up, and half its width and height. */
export const MOUTH = { x: 2.36, y: -0.28, z: 0.42, half: 0.72, tall: 0.4 };
/** The lanes of the gun deck: from and to across, and where they end. The name is on the first one. */
export const LANES = { top: 0.66, back: 1.5, name: { from: 0.14, to: 1.16, nose: -7.2 }, other: { from: -1.02, to: -0.3, nose: -8.3 } };

/** A plain box, for the things there are hundreds of. */
const CUBE = flat(new T.BoxGeometry(1, 1, 1), [0, 0, 0, 0]);
const bit = (skin: Skin, [w, h, d]: P3, [x, y, z]: P3) => {
  const c = CUBE.attributes.position.array, p = new Float32Array(108), s = new Float32Array(144), g = new T.BufferGeometry();
  for (let i = 0; i < 36; i++) { p[i * 3] = c[i * 3] * w + x; p[i * 3 + 1] = c[i * 3 + 1] * h + y; p[i * 3 + 2] = c[i * 3 + 2] * d + z; s.set(skin, i * 4); }
  g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', CUBE.attributes.normal); g.setAttribute('skin', new T.BufferAttribute(s, 4)); return g;
};

/** An engine bell, open to the back: ribs outside, and inside it gets hotter the deeper you look. */
const bell = ([x, y, z, w]: readonly number[]): T.BufferGeometry => {
  const steel: Skin = [0.07, 0.072, 0.078, 0.6], ring: Skin = [0.17, 0.175, 0.185, 0.7], profile: [number, number, Skin][] = [
    [0.62, -0.42, steel], [0.66, -0.3, steel], [0.78, -0.29, ring], [0.78, -0.24, ring], [0.76, -0.23, steel], [0.9, -0.1, steel], [0.98, -0.09, ring], [0.98, -0.045, ring], [0.95, -0.04, steel], [1.05, 0.09, steel], [1.12, 0.095, ring], [1.12, 0.13, ring], [1.02, 0.135, ring],
    [0.97, 0.1, [0.03, 0.05, 0.09, 0.9]], [0.9, 0.0, [0.02, 0.05, 0.13, 1.7]], [0.78, -0.12, [0.035, 0.11, 0.32, 1.9]], [0.6, -0.24, [0.08, 0.27, 0.75, 2.2]], [0.44, -0.3, [0.25, 0.6, 1, 3.2]], [0.3, -0.31, [0.7, 0.9, 1, 7]], [0, -0.31, [0.85, 0.95, 1, 9]],
  ];
  const n = 20, at: number[] = [], coat: number[] = [], put = ([q, d, s]: [number, number, Skin], i: number) => { const a = (i / n) * Math.PI * 2; at.push(x + Math.cos(a) * q * w, y + Math.sin(a) * q * w, z + d * (w / 0.335)); coat.push(...s); };
  for (let k = 0; k < profile.length - 1; k++) for (let i = 0; i < n; i++) { const a = profile[k], b = profile[k + 1]; put(a, i); put(a, i + 1); put(b, i + 1); put(a, i); put(b, i + 1); put(b, i); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.computeVertexNormals(); g.setAttribute('skin', new T.Float32BufferAttribute(coat, 4)); return g;
};

/** A wall you see from inside, whichever side of the ship it is on. */
const inner = (skin: Skin, ...c: P3[]) => join([plate(skin, ...c), plate(skin, ...[...c].reverse())]);

let made: T.BufferGeometry | null = null;
/** One ship, for every place that shows one: it is the same steel, and it takes a while to cut. */
export const destroyer = (): T.BufferGeometry => made ??= build();
function build(): T.BufferGeometry {
  const r = new Rng(77), press = new Press(new Rng(1944)), bits: T.BufferGeometry[] = [], { top, back, name, other } = LANES;
  /** Small boxes all over a flat stretch, which is what makes a ship look large. */
  const clutter = (n: number, x: [number, number], y: number, z: [number, number], up: number, size = 1) => {
    for (let i = 0; i < n; i++) {
      const w = (0.06 + r.next() * 0.24) * size, d = (0.08 + r.next() * 0.42) * size, h = (0.03 + r.next() * 0.12) * up * size;
      bits.push(bit(r.next() < 0.45 ? DARK : r.next() < 0.7 ? GREY : PALE, [w, Math.abs(h), d], [x[0] + r.next() * (x[1] - x[0]), y + h / 2, z[0] + r.next() * (z[1] - z[0])]));
    }
  };
  const lights = (at: (t: number) => P3, n: number, size: P3, skin: Skin = PORT, often = 0.78) => { for (let i = 0; i < n; i++) if (r.next() < often) bits.push(bit(skin, size, at(i / (n - 1)))); };

  // The gun deck: two lanes, with a trench between them that has lights in it, and a railing along every edge.
  for (const lane of [name, other]) {
    const { from, to, nose } = lane, wide = to - from, mid = (from + to) / 2, long = back - nose, z = (back + nose) / 2;
    bits.push(block(DECK, [wide, 0.09, long], [mid, top - 0.045, z], { cut: 0.015 }), block(DARK, [wide * 0.86, 0.34, long - 0.25], [mid, top - 0.25, z + 0.1], { cut: 0.05, top: [1.1, 1] }), block(GREY, [wide * 0.5, 0.2, long - 1.2], [mid, top - 0.5, z + 0.5], { cut: 0.05 }));
    for (let i = 0; i * 0.62 < long - 0.4; i++) bits.push(bit(DARK, [wide - 0.1, 0.012, 0.018], [mid, top + 0.004, back - 0.4 - i * 0.62])); // seams between its plates
    for (const x of [from, to]) {
      const s = x === from ? -1 : 1;
      bits.push(bit(GREY, [0.035, 0.07, long], [x, top - 0.03, z]), bit(PALE, [0.014, 0.012, long], [x, top + 0.15, z]), bit(GREY, [0.01, 0.009, long], [x, top + 0.1, z]), bit(GREY, [0.01, 0.009, long], [x, top + 0.05, z]));
      for (let k = 0; k * 0.2 < long; k++) bits.push(bit(PALE, [0.013, 0.16, 0.013], [x, top + 0.07, back - k * 0.2]));
      // Under the edge hang trusses and boxes, all of them different.
      for (let k = 0; k * 0.3 < long - 0.6; k++) {
        const at = back - 0.5 - k * 0.3, q = r.next(), deep = 0.1 + r.next() * 0.16;
        bits.push(bit(q < 0.4 ? DARK : q < 0.75 ? GREY : PALE, [0.07, deep, 0.13 + r.next() * 0.12], [x + s * 0.01, top - 0.08 - deep / 2, at]));
        if (k % 4 === 1) bits.push(bar(PALE, [x + s * 0.03, top - 0.05, at], [x - s * 0.02, top - 0.4, at - 0.26], 0.022), bar(PALE, [x + s * 0.03, top - 0.05, at - 0.52], [x - s * 0.02, top - 0.4, at - 0.26], 0.022));
      }
      lights((t) => [x + s * 0.045, top - 0.17, back - 1.4 - t * (long - 1.9)], 26, [0.012, 0.022, 0.05], TINY, 0.5);
    }
    // The end: a step down, and long thin guns below it.
    bits.push(block(GREY, [wide * 0.96, 0.26, 0.5], [mid, top - 0.24, nose - 0.12], { cut: 0.04, front: [0.92, 0.7] }), block(PALE, [wide * 0.3, 0.42, 0.34], [mid + wide * 0.3, top - 0.28, nose + 0.05], { cut: 0.04 }), block(DARK, [wide * 0.6, 0.16, 0.6], [mid - wide * 0.08, top - 0.46, nose - 0.05], { cut: 0.03 }));
    for (const x of [-0.22, 0.02, 0.24]) { const long2 = 0.7 + r.next() * 0.7; bits.push(tube(GREY, 0.022, long2, [mid + x * wide, top - 0.47, nose - 0.3 - long2 / 2], 'z', 0.016, 6), bit(TINY, [0.02, 0.02, 0.03], [mid + x * wide, top - 0.47, nose - 0.32 - long2])); }
    for (const x of [from + 0.03, to - 0.03]) bits.push(bit(PALE, [0.05, 0.34, 0.05], [x, top + 0.14, nose + 0.03]));
    bits.push(bit(YELLOW, [wide * 0.62, 0.012, 0.03], [mid, top + 0.005, back - 0.62]), bit(YELLOW, [0.03, 0.012, 1.1], [from + 0.1, top + 0.005, back - 1.3]));
  }
  bits.push(block(PIT, [name.from - other.to - 0.06, 0.2, 8.4], [(name.from + other.to) / 2, top - 0.28, -2.7], { cut: 0 }));
  lights((t) => [(name.from + other.to) / 2 + (r.next() - 0.5) * 0.18, top - 0.16, 1.2 - t * 7.6], 34, [0.03, 0.014, 0.07], TINY, 0.6);
  clutter(40, [other.to + 0.05, name.from - 0.05], top - 0.18, [-6.8, 1.2], 1, 0.62);
  clutter(46, [-1, 1], 0.95, [1.6, 3.9], 1); clutter(34, [-0.85, 0.85], -1.18, [0.2, 3.8], -1); clutter(30, [-0.8, 0.9], top - 0.62, [-5.6, -0.6], -1, 0.8);

  // The hangar on each side: a block you can see into, with the way in on its outer side.
  const { x: X, y: Y, z: Z, half: H, tall: K } = MOUTH, IN = 1.02, deep = X - IN, mid = (X + IN) / 2, Z0 = -0.72, Z1 = 1.62, Y0 = -0.86, Y1 = 0.42;
  const bay = both((s) => {
    const slab = (skin: Skin, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, cut = 0.03) => block(skin, [x1 - x0, y1 - y0, z1 - z0], [s * (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], { cut });
    const glow = (k: number, blue = 0.35): Skin => [0.72 * (1 - blue * 0.55), 0.8 * (1 - blue * 0.2), 0.98, k * 1.7];
    return [
      slab(PALE, IN, X, Y + K, Y1, Z0, Z1), slab(GREY, IN, X, Y0, Y - K, Z0, Z1), slab(PALE, IN, X, Y - K, Y + K, Z0, Z - H), slab(PALE, IN, X, Y - K, Y + K, Z + H, Z1), slab(GREY, 0.6, IN + 0.02, Y0 + 0.1, Y1, Z0 + 0.1, Z1),
      // Inside: a bright back wall, a floor with a lit lane, lamps under the roof.
      inner([0.105, 0.14, 0.22, 1.42], [s * (IN + 0.03), Y - K, Z - H], [s * (IN + 0.03), Y - K, Z + H], [s * (IN + 0.03), Y + K, Z + H], [s * (IN + 0.03), Y + K, Z - H]), tube(glow(0.62), 0.2, 0.02, [s * (IN + 0.05), Y + 0.02, Z], 'x', 0.2, 20), tube([0.02, 0.027, 0.05, 1.7], 0.3, 0.012, [s * (IN + 0.045), Y + 0.02, Z], 'x', 0.3, 20),
      inner([0.07, 0.085, 0.115, 1.38], [s * IN, Y - K + 0.004, Z - H], [s * X, Y - K + 0.004, Z - H], [s * X, Y - K + 0.004, Z + H], [s * IN, Y - K + 0.004, Z + H]), inner([0.03, 0.036, 0.055, 1.4], [s * IN, Y + K - 0.004, Z - H], [s * X, Y + K - 0.004, Z - H], [s * X, Y + K - 0.004, Z + H], [s * IN, Y + K - 0.004, Z + H]),
      ...[-1, 1].flatMap((q) => [inner([0.06, 0.075, 0.115, 1.4], [s * IN, Y - K, Z + q * (H - 0.004)], [s * X, Y - K, Z + q * (H - 0.004)], [s * X, Y + K, Z + q * (H - 0.004)], [s * IN, Y + K, Z + q * (H - 0.004)]), ...[0, 1, 2, 3].map((i) => bit(glow(1.7, 0.1), [0.05, 0.02, 0.2], [s * (IN + 0.2 + i * 0.32), Y + K - 0.02, Z + q * 0.36])), bit([1, 0.72, 0.1, 1.9], [deep, 0.012, 0.022], [s * mid, Y - K + 0.012, Z + q * 0.44])]),
      // What makes it a place where people work: ribs and rails on the walls, a tall door at the back, crates, hoses, and the crew that waits for him.
      ...[-1, 1].flatMap((q) => {
        const wall = (skin: Skin, x: number, y: number, w: number, h: number, deep2 = 0.03) => bit(skin, [w, h, deep2], [s * (IN + x), Y - K + y, Z + q * (H - deep2 / 2)]), pile = (skin: Skin, x: number, w: number, h: number, d: number, up = 0) => bit(skin, [w, h, d], [s * (IN + x), Y - K + up + h / 2, Z + q * (H - 0.05 - d / 2)]);
        return [
          ...[0.12, 0.42, 0.72, 1.02, 1.28].map((x) => wall([0.022, 0.028, 0.042, 1.4], x, K, 0.05, K * 2, 0.045)), wall(glow(1.25, 0.2), 0.67, 0.52, 1.2, 0.014, 0.05), wall([0.62, 0.38, 0.03, 1.45], 0.67, 0.2, 1.24, 0.016, 0.035), wall([0.03, 0.038, 0.055, 1.4], 0.67, 0.66, 1.24, 0.05, 0.07),
          ...[0.27, 0.57, 0.87].flatMap((x, i) => [wall([0.045, 0.056, 0.085, 1.4], x, 0.36, 0.2, 0.2, 0.02), wall(i === 1 ? [0.9, 0.55, 0.08, 1.7] : [0.2, 0.55, 0.9, 1.6], x - 0.05, 0.41, 0.035, 0.02, 0.026)]),
          pile([0.16, 0.13, 0.05, 1.42], 0.26, 0.15, 0.09, 0.1), pile([0.1, 0.085, 0.035, 1.4], 0.25, 0.12, 0.07, 0.09, 0.092), pile([0.05, 0.075, 0.1, 1.42], 0.44, 0.13, 0.12, 0.09), pile([0.15, 0.03, 0.02, 1.42], 0.9 + q * 0.06, 0.07, 0.11, 0.06), pile([0.05, 0.075, 0.1, 1.42], 1.12, 0.12, 0.08, 0.08),
          // Two of the crew on each side: boots, a coat, a face and a cap.
          ...[0.62, 0.8].flatMap((x, i) => { const at = Z + q * (H - 0.17 - i * 0.02), put = (skin: Skin, y: number, w: number, h: number) => bit(skin, [w, h, w], [s * (IN + x), Y - K + y, at]); return [put([0.02, 0.022, 0.03, 1.4], 0.022, 0.02, 0.044), put(i ? [0.2, 0.19, 0.16, 1.45] : [0.42, 0.3, 0.05, 1.45], 0.066, 0.03, 0.046), put([0.3, 0.19, 0.13, 1.42], 0.098, 0.016, 0.018), put([0.34, 0.33, 0.29, 1.45], 0.11, 0.021, 0.008)]; }),
        ];
      }),
      ...[-1, 1].flatMap((q) => [bit([0.03, 0.038, 0.06, 1.4], [0.03, 0.62, 0.035], [s * (IN + 0.05), Y - K + 0.31, Z + q * 0.4]), bit([0.62, 0.38, 0.03, 1.45], [0.012, 0.6, 0.012], [s * (IN + 0.068), Y - K + 0.3, Z + q * 0.4]), bit(glow(1.5, 0.3), [0.02, 0.3, 0.018], [s * (IN + 0.05), Y - K + 0.32, Z + q * 0.55])]), bit([0.03, 0.038, 0.06, 1.4], [0.03, 0.05, 0.84], [s * (IN + 0.05), Y - K + 0.63, Z]), bit(glow(1.4, 0.1), [0.02, 0.025, 0.5], [s * (IN + 0.06), Y - K + 0.7, Z]),
      ...[0.18, 0.36, 0.54].map((y) => bit([0.035, 0.045, 0.072, 1.4], [0.02, 0.008, 0.78], [s * (IN + 0.045), Y - K + y, Z])), tube([0.55, 0.34, 0.03, 1.45], 0.3, 0.004, [s * 1.72, Y - K + 0.007, Z], 'y', 0.3, 28), tube([0.05, 0.06, 0.082, 1.38], 0.272, 0.006, [s * 1.72, Y - K + 0.007, Z], 'y', 0.272, 28), ...[0, 1, 2].map((i) => bit([0.026, 0.032, 0.048, 1.4], [0.05, 0.06, H * 2], [s * (IN + 0.28 + i * 0.4), Y + K - 0.035, Z])),
      // The frame around it, in yellow, and three windows over the way in.
      ...[-1, 1].flatMap((q) => [bit(YELLOW, [0.05, K * 2 + 0.1, 0.055], [s * (X + 0.012), Y, Z + q * (H + 0.028)]), bit(YELLOW, [0.05, 0.05, H * 2 + 0.1], [s * (X + 0.012), Y + q * (K + 0.024), Z])]),
      ...[-0.5, 0, 0.5].flatMap((q) => [bit(YELLOW, [0.03, 0.19, 0.42], [s * (X + 0.004), Y1 - 0.13, Z + q]), bit(PIT, [0.03, 0.14, 0.37], [s * (X + 0.012), Y1 - 0.13, Z + q]), ...[-0.135, -0.081, -0.027, 0.027, 0.081, 0.135].map((w, i) => bit(i === (q + 1) * 2 ? [0.1, 0.16, 0.24, 1.7] : [1, 0.74, 0.42, 1.75], [0.012, 0.052, 0.04], [s * (X + 0.026), Y1 - 0.125, Z + q + w]))]),
      bit(YELLOW, [deep - 0.1, 0.02, 0.05], [s * mid, Y1 + 0.005, Z0 + 0.1]), bit(YELLOW, [0.05, 0.02, 1.7], [s * (X - 0.12), Y1 + 0.005, Z]), ...[0, 1].map((i) => block(DARK, [0.5, 0.06, 0.62], [s * mid, Y1 + 0.02, 0.05 + i * 0.86], { cut: 0.02 })),
      // Small blue engines in front, two of them, and a face for them.
      block(DARK, [deep * 0.8, 0.95, 0.12], [s * mid, Y + 0.02, Z0 - 0.04], { cut: 0.05 }), ...[-0.26, 0.22].flatMap((y) => [tube(GREY, 0.12, 0.12, [s * (mid + 0.28), Y + y, Z0 - 0.12], 'z', 0.14, 14), tube(JET, 0.095, 0.02, [s * (mid + 0.28), Y + y, Z0 - 0.19], 'z', 0.095, 14)]),
      // A white tank under the deck in front of it, held by two rings.
      tube(WHITE, 0.24, 1.05, [s * 1.2, -0.02, -1.6], 'z', 0.24, 16), tube(WHITE, 0.24, 0.16, [s * 1.2, -0.02, -2.2], 'z', 0.13, 16), ...[-1.25, -1.95].map((z) => tube(DARK, 0.262, 0.07, [s * 1.2, -0.02, z], 'z', 0.262, 16)), bar(DARK, [s * 0.7, 0.16, -1.6], [s * 1.2, 0, -1.6], 0.12),
      // The cheek: two thick plates that meet in a ridge, with a yellow edge in front, and an engine in between.
      ...[-1, 1].flatMap((v) => {
        const turn: P3 = [0, 0, s * v * 0.5], at = (out: number, up: number): [number, number] => [s * (2.62 + out * Math.cos(0.5) - up * Math.sin(0.5)), v * (0.86 + out * Math.sin(0.5) + up * Math.cos(0.5))], [ax, ay] = at(0, 0.02), [cx, cy] = at(0.03, 0.05);
        return [
          block(PALE, [0.2, 1.75, 2.5], [ax, ay, 3.02], { turn, cut: 0.05, ...(v > 0 ? { top: [0.8, 0.86] as [number, number] } : {}) }), block(YELLOW, [0.21, 1.66, 0.07], [cx, cy, 1.76], { turn, cut: 0.01 }),
          tube(GREY, 0.11, 0.12, [s * 2.16, v * 0.3, 1.72], 'z', 0.13, 14), tube(JET, 0.09, 0.02, [s * 2.16, v * 0.3, 1.65], 'z', 0.09, 14),
        ];
      }),
      block(GREY, [0.34, 0.42, 2.7], [s * 3.02, 0, 3.02], { cut: 0.08 }), ...[0, 1, 2].map((i) => bit(DARK, [0.02, 0.1, 0.34], [s * 3.195, 0.02, 2.3 + i * 0.5])), bit(PORT, [0.02, 0.05, 0.2], [s * 3.195, 0.03, 3.75]),
      block(GREY, [1.4, 0.7, 2.3], [s * 1.95, 0, 2.95], { cut: 0.1 }), block(DARK, [0.9, 1.1, 1.7], [s * 1.7, 0, 3], { cut: 0.1 }),
    ];
  });
  for (const s of [-1, 1]) {
    lights((t) => [s * 1.335, 0.62, 1.7 + t * 2], 11, [0.03, 0.035, 0.085]);
    for (const [out, up, from, long, n] of [[1.31, 0.42, 1.6, 2.2, 30], [1.3, 0.5, 1.6, 2.2, 26], [1.05, 0.24, 0.1, 1.3, 16], [2.4, 0.3, 1.85, 2, 26], [2.4, 0.2, 1.85, 2, 22], [3.2, 0.13, 1.8, 2.5, 34], [3.2, -0.09, 1.8, 2.5, 30]]) lights((t) => [s * out, up, from + t * long], n, [0.012, 0.014, 0.022], TINY, 0.62); // decks full of people
    lights((t) => [s * 1.2, -0.92, 0.2 + t * 3.4], 15, [0.4, 0.03, 0.06]);
    bits.push(bar(PALE, [s * 0.72, 1.15, 1.9], [s * 0.74, 2.05, 1.94], 0.026), bar(GREY, [s * 0.5, 1.15, 2.25], [s * 0.5, 1.75, 2.3], 0.022), bar(PALE, [s * 0.86, 1.1, 2.1], [s * 0.86, 1.6, 2.1], 0.018));
  }
  // Armor on every large face, in plates that throw shadows on each other.
  const ARMOR: Skin[] = [PALE, PALE, [0.142, 0.157, 0.187, 0.4], [0.186, 0.202, 0.232, 0.35], GREY], SOFT: Skin[] = [GREY, GREY, [0.13, 0.14, 0.158, 0.35], [0.098, 0.105, 0.12, 0.35]], lean = Math.cos(0.5), rise = Math.sin(0.5);
  for (const s of [-1, 1]) {
    for (const v of [-1, 1]) { // the cheeks, outside and inside
      const at = (out: number, up: number, z: number): P3 => [s * (2.62 + out * lean - up * rise), v * (0.86 + out * rise + up * lean), z], n: P3 = [s * lean, v * rise, 0], up: P3 = [-s * rise, v * lean, 0], back: P3 = [0, 0, 1];
      press.face(at(0.1, 0.0, 2.18), back, up, n).clad(0.62, 1.56, ARMOR, { size: 0.55, thick: 0.035 });
      press.face(at(0.1, -0.45, 3.3), back, up, n).clad(1.6, 0.66, ARMOR, { size: 0.5, thick: 0.03 }); press.face(at(0.1, 0.52, 3.3), back, up, n).clad(1.5, 0.44, ARMOR, { size: 0.6, thick: 0.045, holes: 0.05 });
      press.face(at(0.1, 0.1, 3.3), back, up, n); for (let i = 0; i < 26; i++) press.plate(-0.78 + i * 0.06, -0.17, 0.028, 0.36, 0, 0.034, i % 7 ? DARK : GREY, 0.004); // a radiator
      press.plate(-0.82, -0.21, 1.62, 0.03, 0, 0.05, PALE); press.plate(-0.82, 0.2, 1.62, 0.03, 0, 0.05, PALE);
      press.face(at(-0.1, 0, 3.02), back, up, [-n[0], -n[1], 0]).clad(2.3, 1.45, SOFT, { size: 0.42, thick: 0.03, holes: 0.3 }); for (let i = 0; i < 7; i++) press.plate(-1.12 + i * 0.36, -0.8, 0.05, 1.56, 0, 0.09, GREY, 0.012); // ribs
      press.face([s * 3.19, 0.0, 3.02], back, [0, 1, 0], [s, 0, 0]).clad(2.6, 0.24, SOFT, { size: 0.36, thick: 0.02, holes: 0.2 });
    }
    // The block of the hangar: above, in front of and behind the way in, and its roof.
    const out: P3 = [s, 0, 0], back: P3 = [0, 0, 1], up: P3 = [0, 1, 0], roof: P3 = [0, 1, 0], [mz0, mz1] = [Z - H - 0.06, Z + H + 0.06];
    press.face([s * X, (Y - K + Y0) / 2 - 0.02, (Z0 + Z1) / 2], back, up, out).clad(Z1 - Z0 - 0.1, Y - K - Y0 - 0.1, ARMOR, { size: 0.32 });
    press.face([s * X, Y, (Z0 + mz0) / 2], back, up, out).clad(mz0 - Z0 - 0.06, K * 2, ARMOR, { size: 0.3 }); press.face([s * X, Y, (Z1 + mz1) / 2], back, up, out).clad(Z1 - mz1 - 0.06, K * 2, ARMOR, { size: 0.3 });
    press.face([s * mid, Y1, 0.62], [1, 0, 0], back, roof).clad(deep - 0.32, 1.7, SOFT, { size: 0.34, thick: 0.018, holes: 0.25 }); press.face([s * mid, Y0, 0.45], [1, 0, 0], back, [0, -1, 0]).clad(deep - 0.1, 2.1, SOFT, { size: 0.4, holes: 0.25 });
    press.face([s * mid, Y - 0.02, Z0 - 0.1], [1, 0, 0], up, [0, 0, -1]).clad(deep * 0.68, 0.84, SOFT, { size: 0.24, thick: 0.014, holes: 0.2 });
    // The long keel under the deck, and the sides of the engine house.
    press.face([s * 0.8, 0.55, 2.7], back, [-s * 0.28, 1, 0], [s, 0.28, 0]).clad(2.4, 0.5, ARMOR, { size: 0.4 }); press.face([s * 1.28, 0.5, 2.72], back, [-s * 0.42, 1, 0], [s, 0.42, 0]).clad(2.4, 0.7, ARMOR, { size: 0.38, thick: 0.022, holes: 0.2 });
    press.face([s * 1.13, -0.55, 2.75], back, [-s * 0.33, -1, 0], [s, -0.33, 0]).clad(2.4, 0.95, SOFT, { size: 0.4, holes: 0.25 });
    press.face([s * 0.92, -0.4, 0.4], back, [-s * 0.3, -1, 0], [s, -0.3, 0]).clad(1.8, 0.8, SOFT, { size: 0.36, holes: 0.25 });
  }
  press.face([0, 1.09, 2.95], [1, 0, 0], [0, 0, 1], [0, 1, 0]).clad(1.7, 1.7, ARMOR, { size: 0.36, thick: 0.03, holes: 0.24 }); press.face([0, -1.2, 2.9], [1, 0, 0], [0, 0, 1], [0, -1, 0]).clad(1.6, 1.9, SOFT, { size: 0.4, thick: 0.03, holes: 0.3 });
  press.face([0, 0, 4.1], [1, 0, 0], [0, 1, 0], [0, 0, 1]).clad(2.2, 2.1, SOFT, { size: 0.2, thick: 0.04, holes: 0.4 }); // machinery around the engines
  for (const lane of [name, other]) { // plates on the deck, kept flat under the name
    const mx = (lane.from + lane.to) / 2, wide = lane.to - lane.from; if (lane === other) press.face([mx, top - 0.002, (back + lane.nose) / 2], [1, 0, 0], [0, 0, 1], [0, 1, 0]).clad(wide - 0.08, back - lane.nose - 0.2, [DECK, DECK, [0.045, 0.048, 0.056, 0.3], [0.03, 0.033, 0.039, 0.3]], { size: 0.5, thick: 0.006, holes: 0 });
    for (const x of [lane.from, lane.to]) press.face([x, top - 0.2, (back + lane.nose) / 2 + 0.2], [0, 0, 1], [0, 1, 0], [x === lane.from ? -1 : 1, 0, 0]).clad(back - lane.nose - 1, 0.2, SOFT, { size: 0.3, thick: 0.03, holes: 0.3 });
  }

  return join([press.done(),
    // Engine house, with the bridge low on top of it, looking over the deck.
    hull(GREY, [[-0.9, 0.9, 0.55, 0.6, 0.42, 0.05, -0.75], [0, 1.02, 0.78, 0.85, 0.5, 0.1, -1.12], [1.5, 1.1, 0.8, 0.88, 0.6, 0.1, -1.18]]), hull(PALE, [[1.45, 1.26, 0.92, 0.88, 0.98, 0.1, -1.16], [3.4, 1.34, 0.96, 0.88, 1.14, 0.1, -1.2], [4, 1.22, 0.86, 0.8, 1.08, 0.05, -1.16]]),
    hull(GREY, [[-7, 0.3, 0.2, 0.2, 0.3, 0.16, -0.02], [-6.4, 0.5, 0.3, 0.3, 0.34, 0.1, -0.16], [-3.6, 0.62, 0.42, 0.4, 0.34, 0.02, -0.4], [-0.8, 0.86, 0.6, 0.6, 0.34, 0, -0.72]]),
    block(GREY, [1.5, 0.26, 1.7], [0, 1.15, 2.5], { front: [0.86, 0.7], cut: 0.05 }), block(PALE, [1.02, 0.24, 0.95], [0, 1.36, 2.25], { front: [0.82, 0.8], cut: 0.05 }), bit(PORT, [0.74, 0.06, 0.02], [0, 1.36, 1.765]), block(DARK, [0.4, 0.22, 0.5], [0, 1.56, 2.5], { cut: 0.05 }), bit(YELLOW, [1.3, 0.02, 0.08], [0, 1.29, 3.1]),
    bar(PALE, [0.12, 1.6, 2.45], [0.12, 2.5, 2.5], 0.03), bit(HATCH, [0.035, 0.035, 0.035], [0.12, 2.52, 2.5]),
    // Engine wall, with its nozzles.
    block(DARK, [2.3, 2.2, 0.2], [0, 0, 4]), ...JETS.flatMap(([x, y, z, w]) => [bell([x, y, z, w]), tube(DARK, w * 0.66, 0.3, [x, y, z - 0.5], 'z', w * 0.8, 10)]),
    // The launch bay in the belly.
    block(GREY, [1.5, 0.34, 3.1], [0, -1.28, 1.2], { front: [0.9, 0.7] }), ...SLOTS.slice(0, 2).map(([x, y, z]) => block(GREY, [0.7, 0.44, 0.9], [x, y + 0.26, z], { front: [0.85, 0.6] })), ...SLOTS.flatMap(([x, y, z]) => [tube(PIT, 0.27, 0.04, [x, y + 0.045, z], 'y', 0.27, 6), tube(HATCH, 0.16, 0.05, [x, y + 0.04, z], 'y', 0.16, 6)]),
    plate(YELLOW, [-0.7, -1.462, 1.15], [0.7, -1.462, 1.15], [0.7, -1.462, 1.25], [-0.7, -1.462, 1.25]),
    ...bay, ...bits,
  ]);
}

/** What is painted on the deck: the name, along the lane, and three stripes behind it. Reads from the right side of the ship. */
export function nameplate(name: string): { map: T.CanvasTexture; geometry: T.BufferGeometry } {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 2048; c.height = 160;
  g.fillStyle = '#fff'; g.font = '600 104px Console, system-ui, sans-serif'; g.textBaseline = 'middle';
  const long = Math.min(1660, g.measureText(name).width); g.fillText(name, 30, 84, 1660);
  for (let i = 0; i < 3; i++) { g.beginPath(); const x = 30 + long + 44, y = 40 + i * 32, w = 300 - i * 52; g.moveTo(x + i * 9, y); g.lineTo(x + w, y); g.lineTo(x + w - 12, y + 22); g.lineTo(x + i * 9, y + 22); g.fill(); }
  // Paint wears off where boots and landing gear go.
  g.globalCompositeOperation = 'destination-out'; const r = new Rng(5);
  for (let i = 0; i < 260; i++) { g.globalAlpha = 0.15 + 0.5 * r.next(); g.fillRect(r.next() * 2048, r.next() * 160, 2 + r.next() * 26, 1 + r.next() * 2.5); }
  const map = new T.CanvasTexture(c); map.anisotropy = 8; map.generateMipmaps = true;
  const { from, to, nose } = LANES.name, L = 6.4, W = L * 160 / 2048, mid = (from + to) / 2;
  return { map, geometry: new T.PlaneGeometry(L, W).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate(mid, LANES.top + 0.012, nose + 0.55 + L / 2) };
}
