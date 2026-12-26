import * as T from 'three/webgpu';
import { Fn, attribute, float, mix, normalGeometry, positionGeometry, smoothstep, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AMMO, type AmmoId } from '../game/config';
import type { Point } from '../game/parts';
import { block, patches, plate, turned } from './gear';

// What an Eagle carries, lying along x with its nose to the right, in meters. Every kind has a
// shape, a color and a sign of its own, so it can be told apart by any one of the three.

/** Paint: a color, how rough it is and how much of a metal. */
type Coat = [hex: number, rough: number, metal: number];
const COATS = {
  olive: [0x5d6238, 0.55, 0.2], khaki: [0xa58d5a, 0.6, 0.1], yellow: [0xe8b410, 0.5, 0.1], black: [0x17191a, 0.7, 0.15], dark: [0x33383b, 0.45, 0.6], steel: [0xaab0b2, 0.3, 0.95],
  brass: [0xd9a03c, 0.27, 1], cream: [0xd9d2bd, 0.5, 0.05], purple: [0x5b3f86, 0.45, 0.25], red: [0xb8321a, 0.42, 0.2], pale: [0xb4bec2, 0.5, 0.1], green: [0x3f8a3a, 0.42, 0.2],
  lime: [0xa6d92e, 0.5, 0.05], blue: [0x24587f, 0.45, 0.3], orange: [0xe06a1c, 0.5, 0.1], slate: [0x4a4f55, 0.42, 0.45],
} satisfies Record<string, Coat>;
type Paint = keyof typeof COATS;

/** One material for all of them: the paint is in the shape, so each one is drawn in one go. */
export function casing(): T.MeshStandardNodeMaterial {
  const m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide }), hard = attribute<'vec2'>('hard', 'vec2'), p = positionGeometry;
  const smudge = patches(vec2(p.x.add(p.z.mul(0.7)), p.y.sub(p.z.mul(0.4))).mul(0.8)), streak = patches(vec2(p.x.mul(0.3), p.y.mul(4.3).add(p.z.mul(2.7)))).pow(3);
  const chips = smoothstep(0.86, 0.98, patches(vec2(p.x.mul(2.1).add(p.z), p.y.mul(2.3).sub(p.z)))).mul(smoothstep(0.55, 0.9, normalGeometry.x.abs().mul(0.5).add(smudge.mul(0.75))));
  m.colorNode = Fn(() => mix(attribute<'vec3'>('tint', 'vec3').mul(smudge.mul(0.2).add(0.82)), vec3(0.42, 0.44, 0.45), chips.mul(0.8).add(streak.mul(0.05))))();
  m.roughnessNode = hard.x.add(smudge.sub(0.5).mul(0.12)).sub(chips.mul(0.15)).clamp(0.12, 1);
  m.metalnessNode = float(hard.y).add(chips.mul(0.5)).clamp(0, 1);
  return m;
}

/** Joins painted parts into one shape. */
export function painted(list: Partial<Record<Paint, T.BufferGeometry[]>>): T.BufferGeometry {
  const all = Object.entries(list).flatMap(([name, parts]) => parts!.map((g) => {
    const [hex, rough, metal] = COATS[name as Paint], c = new T.Color(hex), n = g.attributes.position.count, tint = new Float32Array(n * 3), hard = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { tint.set([c.r, c.g, c.b], i * 3); hard.set([rough, metal], i * 2); }
    return g.setAttribute('tint', new T.BufferAttribute(tint, 3)).setAttribute('hard', new T.BufferAttribute(hard, 2));
  }));
  return mergeGeometries(all)!;
}

const lathe = (steps: [number, number][], sides = 26) => turned(steps, 0, 0, sides);
const ring = (x: number, wide: number, r: number) => lathe([[x, r - 0.04], [x, r], [x + wide, r], [x + wide, r - 0.04]]);
/** Copies of a part around the long axis. */
const around = (n: number, part: () => T.BufferGeometry, from = 0) => Array.from({ length: n }, (_, i) => part().rotateX(from + (i * Math.PI * 2) / n));
const fin = (points: [number, number][], thick = 0.03) => () => plate(points.map(([x, y]): Point => ({ x, y })), thick, 0, 0.006);
/** Two lugs on its back, where the Eagle takes hold. They face away from you once it hangs. */
const lugs = (apart: number, r: number) => [-apart, apart].map((x) => block(x, 0, -r - 0.02, 0.12, 0.08, 0.09, 0.01));

const BUILD: Record<AmmoId, () => T.BufferGeometry> = {
  // A gun you hang under a wing: a square housing, three barrels in front, a round drum of shells behind.
  strafing: () => {
    const r = 0.21, barrels = around(3, () => turned([[0.2, 0], [0.2, 0.05], [0.76, 0.045], [0.76, 0.06], [0.8, 0.06], [0.8, 0]], 0, 0.085, 12), 0.5);
    return painted({
      slate: [block(0.02, 0, 0, 0.62, 0.4, 0.38, 0.06), block(-0.68, 0, 0, 0.2, 0.26, 0.26, 0.05)],
      dark: [ring(0.5, 0.05, 0.155), lathe([[0.3, 0], [0.3, 0.16], [0.36, 0.13], [0.36, 0]]), block(0.02, 0, 0, 0.44, 0.43, 0.2, 0.02), ...lugs(0.2, 0.18)],
      steel: barrels,
      yellow: [lathe([[-0.6, 0], [-0.6, r + 0.02], [-0.56, r + 0.045], [-0.52, r + 0.02], [-0.52, 0]]), lathe([[-0.34, 0], [-0.34, r + 0.02], [-0.3, r + 0.045], [-0.26, r + 0.02], [-0.26, 0]])],
      brass: around(14, () => turned([[-0.53, 0], [-0.53, 0.036], [-0.34, 0.036], [-0.32, 0.02], [-0.32, 0]], 0, r, 8)),
      black: [lathe([[-0.55, 0], [-0.55, r - 0.01], [-0.3, r - 0.01], [-0.3, 0]])],
    });
  },
  // Plain and round, with a flat steel nose and a box tail.
  airstrike: () => {
    const r = 0.25;
    return painted({
      olive: [lathe([[-0.42, 0], [-0.42, 0.13], [-0.3, 0.19], [-0.08, r], [0.34, r], [0.5, 0.21], [0.6, 0.15], [0.6, 0]])],
      yellow: [ring(0.3, 0.07, r + 0.006), ring(0.18, 0.03, r + 0.006)],
      steel: [lathe([[0.58, 0], [0.58, 0.12], [0.63, 0.1], [0.66, 0.05], [0.725, 0.04], [0.725, 0]], 14)],
      dark: [...around(4, fin([[-0.72, 0.03], [-0.36, 0.03], [-0.5, 0.25], [-0.72, 0.25]]), Math.PI / 4), ...around(4, () => block(-0.63, 0, 0.177, 0.18, 0.37, 0.025, 0.006)), lathe([[-0.72, 0], [-0.72, 0.07], [-0.42, 0.13], [-0.42, 0]], 14), ...lugs(0.18, r)],
    });
  },
  // A drum with a glass-smooth cream skin and bomblets showing in rows of open windows.
  cluster: () => {
    const r = 0.28, balls: T.BufferGeometry[] = [], rims: T.BufferGeometry[] = [];
    for (const x of [-0.27, 0, 0.27]) for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + (x ? 0 : Math.PI / 8), put = (g: T.BufferGeometry) => g.translate(x, 0, 0).rotateX(a), ball = new T.SphereGeometry(0.082, 10, 7).toNonIndexed();
      ball.deleteAttribute('uv');
      balls.push(put(ball.translate(0, 0, r - 0.03)));
      const hoop = new T.TorusGeometry(0.095, 0.014, 5, 14).toNonIndexed(); hoop.deleteAttribute('uv');
      rims.push(put(hoop.translate(0, 0, r - 0.004)));
    }
    return painted({
      cream: [lathe([[-0.46, 0], [-0.46, r - 0.03], [-0.43, r], [0.45, r], [0.52, r - 0.04], [0.56, 0.16], [0.56, 0]])],
      orange: balls, dark: [...rims, ring(-0.46, 0.05, r + 0.012), ring(0.4, 0.05, r + 0.012), lathe([[-0.6, 0], [-0.6, 0.13], [-0.45, 0.2], [-0.45, 0]]), ...lugs(0.16, r)],
      purple: [ring(-0.145, 0.03, r + 0.004), ring(0.12, 0.03, r + 0.004), lathe([[0.55, 0], [0.55, 0.15], [0.68, 0.12], [0.725, 0.05], [0.725, 0]], 18)],
      steel: around(6, fin([[-0.72, 0.1], [-0.48, 0.12], [-0.52, 0.27], [-0.72, 0.27]])),
    });
  },
  // A long red tank, pointed at both ends, with a seam and two filler caps.
  napalm: () => {
    const r = 0.25, side = (s: number): [number, number][] => [[0.82, 0], [0.76, 0.06], [0.6, 0.155], [0.42, 0.215], [0.2, r], [0, r]].map(([x, q]) => [x * s, q]);
    return painted({
      red: [lathe([...side(-1), ...side(1).reverse()], 30)],
      yellow: [ring(-0.2, 0.055, r + 0.004), ring(0.145, 0.055, r + 0.004)],
      black: [ring(-0.255, 0.05, r + 0.002), ring(0.205, 0.05, r + 0.002)],
      steel: [-0.36, 0.36].flatMap((x) => [turned([[0, 0], [0, 0.055], [0.04, 0.055], [0.05, 0.04], [0.05, 0]], 0, 0, 12).rotateY(-Math.PI / 2).translate(x, 0.05, 0.205)]),
      dark: [block(0, 0, 0, 1.36, 0.02, 0.32, 0.004).rotateX(Math.PI / 2), ...lugs(0.2, r)],
    });
  },
  // Pale, ribbed like a drain pipe, blunt at both ends, with a ring of vents.
  smoke: () => {
    const r = 0.25, ribs: [number, number][] = [];
    for (let x = -0.36; x < 0.3; x += 0.11) ribs.push([x, r - 0.03], [x + 0.02, r], [x + 0.065, r], [x + 0.085, r - 0.03]);
    return painted({
      pale: [lathe([[-0.4, 0], [-0.4, r - 0.03], ...ribs, [0.36, r - 0.03], [0.36, 0]])],
      slate: [lathe([[0.34, 0], [0.34, r], [0.42, r], [0.54, 0.2], [0.62, 0.11], [0.65, 0]]), lathe([[-0.65, 0], [-0.65, 0.16], [-0.6, 0.21], [-0.42, r], [-0.38, r], [-0.38, 0]]), ...lugs(0.16, r)],
      black: around(8, () => block(-0.51, 0, 0.222, 0.1, 0.07, 0.05, 0.01)),
    });
  },
  // A fat green bottle in a cage, with a valve and a hand wheel for a nose.
  gas: () => {
    const r = 0.24, wheel = new T.TorusGeometry(0.1, 0.018, 6, 20).rotateY(Math.PI / 2).translate(0.62, 0, 0).toNonIndexed();
    wheel.deleteAttribute('uv');
    return painted({
      green: [lathe([[-0.52, 0], [-0.52, 0.1], [-0.46, 0.19], [-0.36, r], [0.22, r], [0.36, 0.19], [0.44, 0.1], [0.47, 0.07], [0.47, 0]])],
      lime: [ring(-0.24, 0.07, r + 0.005), ring(0.08, 0.07, r + 0.005)],
      black: [...around(4, () => block(-0.05, 0, r + 0.012, 1.02, 0.045, 0.035, 0.01), Math.PI / 4), ring(-0.57, 0.05, r + 0.03), ring(0.42, 0.05, r + 0.03), ...around(4, () => block(0.445, 0, 0.17, 0.045, 0.04, 0.2, 0.008), Math.PI / 4), ...around(4, () => block(-0.545, 0, 0.13, 0.045, 0.04, 0.26, 0.008), Math.PI / 4), ...lugs(0.18, r + 0.02)],
      brass: [lathe([[0.45, 0], [0.45, 0.06], [0.56, 0.06], [0.57, 0.035], [0.67, 0.035], [0.67, 0]], 12)],
      steel: [wheel, ...[0, 1].map((k) => block(0.62, 0, 0, 0.02, 0.2, 0.025, 0.004).rotateX((k * Math.PI) / 2))],
    });
  },
  // A short blue honeycomb with the points of its rockets looking out.
  rockets: () => {
    const r = 0.31, seats: [number, number][] = [[0, 0], ...Array.from({ length: 6 }, (_, i): [number, number] => [Math.cos((i * Math.PI) / 3) * 0.18, Math.sin((i * Math.PI) / 3) * 0.18])];
    return painted({
      blue: [turned([[-0.42, 0], [-0.42, r - 0.05], [-0.36, r], [0.38, r], [0.42, r - 0.02], [0.42, 0]], 0, 0, 6)],
      black: [...seats.map(([y, z]) => turned([[0.41, 0], [0.41, 0.075], [0.424, 0.075], [0.424, 0]], y, z, 14)), ...seats.map(([y, z]) => turned([[-0.44, 0], [-0.44, 0.06], [-0.41, 0.06], [-0.41, 0]], y, z, 10))],
      steel: [turned([[0.3, 0.1], [0.3, r + 0.012], [0.35, r + 0.012], [0.35, 0.1]], 0, 0, 6), turned([[-0.32, 0.1], [-0.32, r + 0.012], [-0.27, r + 0.012], [-0.27, 0.1]], 0, 0, 6), ...lugs(0.15, r - 0.04)],
      orange: seats.map(([y, z]) => turned([[0.42, 0.055], [0.47, 0.05], [0.55, 0.022], [0.57, 0]], y, z, 12)),
      cream: seats.map(([y, z]) => turned([[0.36, 0], [0.36, 0.056], [0.43, 0.056], [0.43, 0]], y, z, 12)),
    });
  },
  // The big one. Black, with a yellow nose, and fins to match.
  heavy: () => {
    const r = 0.37;
    return painted({
      slate: [lathe([[-0.74, 0], [-0.74, 0.17], [-0.5, 0.28], [-0.2, r], [0.42, r], [0.62, 0.335], [0.62, 0]], 34)],
      yellow: [lathe([[0.62, 0.335], [0.62, 0.34], [0.78, 0.27], [0.92, 0.17], [1, 0.07], [1, 0]], 34), ring(0.3, 0.06, r + 0.006), ring(-0.2, 0.06, r + 0.004)],
      steel: [lathe([[0.98, 0], [0.98, 0.06], [1.05, 0.045], [1.05, 0]], 14), ...around(8, () => block(0.52, 0, r - 0.012, 0.05, 0.05, 0.03, 0.006))],
      dark: [...around(4, fin([[-1.05, 0.08], [-0.52, 0.2], [-0.72, 0.47], [-1.05, 0.47]], 0.045), Math.PI / 4), lathe([[-1.02, 0], [-1.02, 0.13], [-0.74, 0.17], [-0.74, 0]], 18), ...lugs(0.28, r)],
    });
  },
};
export const shape = (kind: AmmoId): T.BufferGeometry => BUILD[kind]();

/** The sign on each kind, in a box of 24 by 24. Also on the order. */
export const SIGN: Record<AmmoId, string> = {
  strafing: 'M4 20V9l2-5 2 5v11zM10 20V9l2-5 2 5v11zM16 20V9l2-5 2 5v11z',
  airstrike: 'M12 21l-5-7V4h3v3h4V4h3v10z',
  cluster: 'M12 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM5 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM19 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM8 16a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM16 16a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  napalm: 'M13 1c1 5 7 7 7 13a8 8 0 0 1-16 0c0-4 3-5 3-9 2 1 3 3 3 5 2-2 3-5 3-9z',
  smoke: 'M7 19a5 5 0 0 1-1-9.9A6 6 0 0 1 17.5 8 5.5 5.5 0 0 1 17 19z',
  gas: 'M12 2l10 18H2zM10.6 8.5l.6 6h1.6l.6-6zM12 16a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  rockets: 'M12 1l4 6v9l4 5h-5l-1 2h-4l-1-2H4l4-5V7z',
  heavy: 'M2 5h20v14H2zM5 8v3.5h3.4A2 2 0 0 1 8.4 13H5v3h3.5a3.2 3.2 0 0 0 0-6.3H7V8zM12.5 8a2 2 0 0 0-2 2v4a2 2 0 0 0 4 0v-4a2 2 0 0 0-2-2zM18 8a2 2 0 0 0-2 2v4a2 2 0 0 0 4 0v-4a2 2 0 0 0-2-2z',
};
/** Ink for the sign, and what it is painted on. */
const INKS: Record<AmmoId, [ink: string, on: string | null]> = {
  strafing: ['#f3c21c', '#17191a'], airstrike: ['#f3c21c', null], cluster: ['#fff', '#5b3f86'], napalm: ['#ffd23a', '#17191a'], smoke: ['#f4f7f8', '#3c4247'], gas: ['#17191a', '#a6d92e'], rockets: ['#fff', null], heavy: ['#f3c21c', null],
};
/** Where on the body the sign goes: along it, and how big. */
const PLACE: Record<AmmoId, [x: number, size: number, r: number]> = {
  strafing: [0.02, 0.28, 0], airstrike: [0.08, 0.26, 0.25], cluster: [0.13, 0, 0.28], napalm: [-0.02, 0.27, 0.25], smoke: [-0.01, 0.3, 0.25], gas: [-0.05, 0.22, 0.24], rockets: [0, 0.36, 0.31], heavy: [0.05, 0.4, 0.37],
};

/** The sign as it is painted on the body, bent around it. `side` turns it for the other side. */
export function sign(kind: AmmoId): T.Mesh | null {
  const [x, size, r] = PLACE[kind], [ink, on] = INKS[kind];
  if (!size) return null;
  const c = document.createElement('canvas'), N = 128, g = c.getContext('2d')!;
  c.width = c.height = N;
  if (on) { g.fillStyle = on; g.beginPath(); g.roundRect(3, 3, N - 6, N - 6, 14); g.fill(); }
  g.translate(N / 2, N / 2); g.rotate(kind === 'airstrike' ? Math.PI : 0); g.scale(N / 30, N / 30); g.translate(-12, -12);
  g.fillStyle = ink; g.fill(new Path2D(SIGN[kind]), 'evenodd');
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
  const flat = kind === 'strafing' || kind === 'rockets', out = flat ? (kind === 'strafing' ? 0.192 : 0.31 * Math.cos(Math.PI / 6) + 0.004) : r + 0.007, angle = size / Math.max(0.1, r);
  // Read with the nose down, the way you see it under a wing. The patch is drawn standing, then laid along x.
  const patch = flat ? new T.PlaneGeometry(size, size).rotateZ(Math.PI / 2) : new T.CylinderGeometry(out, out, size, 10, 1, true, -angle / 2, angle).rotateZ(Math.PI / 2);
  if (flat) patch.translate(0, 0, out);
  const m = new T.Mesh(patch.translate(x, 0, 0), new T.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.receiveShadow = true;
  return m;
}
/** How far the lugs of a load stand off the wing. */
export const depth = (kind: AmmoId): number => AMMO[kind].round + 0.06;
