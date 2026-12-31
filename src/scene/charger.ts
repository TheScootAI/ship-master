import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, color, float, int, mix, normalMap, normalView, normalWorld, positionGeometry, positionLocal, positionWorld, smoothstep, texture, uniform, uniformArray, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SACS, type SacId } from '../game/stink';
import { Rng } from '../game/rng';
import { patches } from './gear';
import { noiseTexture, smooth } from './planet';

// The stinky charger, from the side: head at +x, one side to you (+z), feet at zero. One meter is one unit.
// Traced from pictures of the real one, where a meter is 316 dots, his feet are at 945 and his middle is at 760.

type Px = readonly [number, number];
const at = (px: number, py: number): [number, number] => [(px - 760) / 316, (945 - py) / 316];
const IDS = Object.keys(SACS) as SacId[];
/** Where he turns when his rear goes up. */
const TURNS = { x: 1.2, y: 0.75 };

const N = 256, rough = noiseTexture(71), fine = noiseTexture(83);
const look = (map: Float32Array, u: number, v: number) => {
  const x = (((u % 1) + 1) % 1) * N, y = (((v % 1) + 1) % 1) * N, x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, x1 = (x0 + 1) % N, y1 = (y0 + 1) % N;
  return (map[(y0 % N) * N + (x0 % N)] * (1 - fx) + map[(y0 % N) * N + x1] * fx) * (1 - fy) + (map[y1 * N + (x0 % N)] * (1 - fx) + map[y1 * N + x1] * fx) * fy;
};

/** Cracked, creased hide: which way it leans (rg), and how deep the creases are (b). */
function hide(): T.DataTexture {
  const high = new Float32Array(N * N), out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { const a = 1 - Math.abs(rough[i] * 2 - 1.02) * 2.6, b = 1 - Math.abs(fine[(i * 3) % (N * N)] * 2 - 1) * 2.2; high[i] = rough[i] * 0.9 - 0.42 * Math.max(0, a) ** 3 - 0.14 * Math.max(0, b) ** 3; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, dx = high[y * N + ((x + 1) % N)] - high[y * N + ((x + N - 1) % N)], dy = high[((y + 1) % N) * N + x] - high[((y + N - 1) % N) * N + x], l = Math.hypot(dx * 5, dy * 5, 1);
    out.set([127.5 - (dx * 5 / l) * 127.5, 127.5 - (dy * 5 / l) * 127.5, 255 / l, Math.max(0, Math.min(255, 60 + high[i] * 260))], i * 4);
  }
  const t = new T.DataTexture(out, N, N, T.RGBAFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/**
 * A thick, bent sheet: `f` gives a place for u and v from 0 to 1, `thick` how deep the edge is. `shade` gives how much
 * light gets there (0 to 1) and how worn it is.
 */
function sheet(f: (u: number, v: number) => T.Vector3, nu: number, nv: number, thick: number, shade: (u: number, v: number) => [number, number], out = 1): T.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [], sh: number[] = [], index: number[] = [], grid: T.Vector3[] = [], row = nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) grid.push(f(i / nu, j / nv));
  const g = new T.BufferGeometry();
  const a = new T.Vector3(), b = new T.Vector3();
  const normal = (i: number, j: number) => {
    const l = grid[j * row + Math.max(0, i - 1)], r = grid[j * row + Math.min(nu, i + 1)], d = grid[Math.max(0, j - 1) * row + i], u = grid[Math.min(nv, j + 1) * row + i];
    return a.subVectors(r, l).cross(b.subVectors(u, d)).normalize().multiplyScalar(out).clone();
  };
  for (const side of thick ? [0, 1] : [0]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const k = j * row + i, p = grid[k], n = side ? normal(i, j) : null, edge = side ? Math.min(1, Math.min(i, nu - i, j, nv - j) / 2) : 0;
    pos.push(...(n ? p.clone().addScaledVector(n, -thick * edge) : p).toArray()); uvs.push(p.x * 0.55, (p.y - Math.abs(p.z) * 0.7) * 0.55); // as it is seen from the side
    const [light, worn] = shade(i / nu, j / nv); sh.push(side ? light * 0.25 : light, side ? 0 : worn);
  }
  const quad = (p: number, q: number, r: number, s: number, flip: boolean) => { if (flip) index.push(p, r, q, q, r, s); else index.push(p, q, r, q, s, r); };
  const total = row * (nv + 1);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * row + i; quad(k, k + 1, k + row, k + row + 1, out < 0); if (thick) quad(total + k, total + k + 1, total + k + row, total + k + row + 1, out > 0); }
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); g.setAttribute('shade', new T.Float32BufferAttribute(sh, 2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

const bare = (g: T.BufferGeometry) => { g.deleteAttribute('uv'); return g; };

/** Along a line of points, by how far along it is, 0 to 1. */
const along = (list: readonly (readonly number[])[]) => {
  const far = [0];
  for (let i = 1; i < list.length; i++) far.push(far[i - 1] + Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]) + 1e-6);
  return (t: number): number[] => { const d = t * far.at(-1)!; let i = 1; while (i < list.length - 1 && far[i] < d) i++; const k = (d - far[i - 1]) / (far[i] - far[i - 1]); return list[i - 1].map((v, n) => v + (list[i][n] - v) * k); };
};
/** Points on a jagged edge: 0 between them, 1 at the tip. */
const spikes = (list: readonly (readonly [number, number, number])[]) => (a: number) => { let k = 0; for (const [p, wide, tall] of list) k = Math.max(k, tall * Math.max(0, 1 - Math.abs(a - p) / wide) ** 1.35); return k; };

/** One plate of his back: x, height and lower edge at its rear end and at its front end, and how wide it is there. It opens to the rear, and the next one lies on top of its front. */
interface Roof { rear: [x: number, high: number, low: number, wide: number]; front: [x: number, high: number, low: number, wide: number]; tooth: number }
/** Across the back from the ridge down one side: out and down, both 0 to 1. It is folded in two places, and the teeth stand on the folds. */
const FOLDS = [0, 0.34, 0.7, 1], ACROSS = [[0, 0], [0.46, 0.22], [0.9, 0.6], [1, 1]];
const across = (a: number): [number, number] => {
  const seg = (q: number) => { let i = 1; while (i < 3 && FOLDS[i] < q) i++; const k = (q - FOLDS[i - 1]) / (FOLDS[i] - FOLDS[i - 1]); return ACROSS[i - 1].map((v, n) => v + (ACROSS[i][n] - v) * k); };
  const l = seg(Math.max(0, a - 0.035)), r = seg(Math.min(1, a + 0.035)), m = 0.5; return [l[0] * m + r[0] * m - (a < 0.035 ? l[0] * m : 0), l[1] * m + r[1] * m];
};
function roof({ rear, front, tooth }: Roof, seed: number): T.BufferGeometry {
  const r = new Rng(seed), jag = spikes([[0, 0.12, 1], [0.17, 0.07, 0.4 + r.next() * 0.25], [0.34, 0.1, 0.85], [0.52, 0.07, 0.35 + r.next() * 0.3], [0.7, 0.1, 0.9], [0.86, 0.07, 0.4], [1, 0.12, 1.1]]), hem = spikes([0.04, 0.27, 0.5, 0.74].map((p) => [p + r.next() * 0.05, 0.13, 0.5 + r.next() * 0.5] as const));
  return sheet((u, v) => {
    const s = u * 2 - 1, a = Math.abs(s), e = v ** 0.85, x = rear[0] + (front[0] - rear[0]) * v, high = rear[1] + (front[1] - rear[1]) * e, low = rear[2] + (front[2] - rear[2]) * e, wide = rear[3] + (front[3] - rear[3]) * e;
    const back = (1 - v) ** 3, j = jag(a), [o, d] = across(a), flare = 1.03 + 0.05 * back - 0.13 * smooth(0.35, 1, v) + 0.05 * j * back;
    const bump = (look(rough, u * 0.9 + seed * 0.37, v * 0.35 + seed * 0.11) - 0.5) * 0.11 + (look(fine, u * 2.1, v * 0.9 + seed * 0.23) - 0.5) * 0.045 + 0.028 * smooth(0.07, 0, Math.abs(v - 0.46 - 0.07 * Math.sin(a * 11 + seed)));
    const y = high - (high - low) * d, z = wide * o, k = flare + bump;
    return new T.Vector3(x - tooth * j * back - 0.02 * back, low + (y - low) * k - 0.13 * hem(v) * smooth(0.82, 1, a) + 0.06 * tooth * j * back, Math.sign(s) * z * k);
  }, 84, 18, 0.06, (u, v) => { const a = Math.abs(u * 2 - 1), fold = Math.max(smooth(0.05, 0, a), smooth(0.045, 0, Math.abs(a - 0.34)), smooth(0.045, 0, Math.abs(a - 0.7))); return [1 - 0.9 * smooth(0.16, 0.5, v) - 0.2 * smooth(0.8, 1, a), smooth(0.12, 0, v) * 0.85 + fold * 0.45 * (1 - v) + smooth(0.95, 1, a) * 0.5]; });
}

/** A leg like a blade: its two edges from the top to the tip, in dots, and how thick it is up there. */
function blade(one: Px[], other: Px[], thick: number, top: [number, number], tip: [number, number]): T.BufferGeometry {
  const l = along(one.map(([x, y]) => at(x, y))), r = along(other.map(([x, y]) => at(x, y)));
  const half = (front: number) => sheet((u, v) => {
    const [lx, ly] = l(v), [rx, ry] = r(v), lens = (4 * u * (1 - u)) ** 0.62, bump = (look(rough, u * 0.5, v * 0.8 + lx) - 0.5) * 0.09 * lens;
    const keel = 0.35 * smooth(0.2, 0, Math.abs(u - 0.42)) * (1 - v);
    return new T.Vector3(lx + (rx - lx) * u, ly + (ry - ly) * u, front * (thick * (1 - 0.55 * v) * lens * (0.8 + keel) + bump) + top[1] + (tip[1] - top[1]) * v + top[0] + (tip[0] - top[0]) * v);
  }, 18, 80, 0, (u, v) => [0.55 + 0.45 * smooth(0, 0.25, v), smooth(0.08, 0, Math.min(u, 1 - u)) * 0.9 + smooth(0.9, 1, v) * 0.6], -front);
  return mergeGeometries([half(1), half(-1)])!;
}

const HULL: Roof[] = (() => {
  const p = (x: number, high: number, low: number, wide: number): [number, number, number, number] => [at(x, 0)[0], at(0, high)[1], at(0, low)[1], wide];
  return [
    { rear: p(112, 278, 345, 0.2), front: p(230, 262, 352, 0.3), tooth: 0.16 }, { rear: p(196, 270, 362, 0.29), front: p(320, 256, 366, 0.38), tooth: 0.12 }, { rear: p(280, 264, 376, 0.37), front: p(400, 246, 382, 0.46), tooth: 0.12 },
    { rear: p(352, 256, 388, 0.45), front: p(480, 230, 398, 0.53), tooth: 0.12 }, { rear: p(432, 238, 404, 0.52), front: p(572, 190, 418, 0.6), tooth: 0.12 }, { rear: p(520, 178, 422, 0.6), front: p(700, 128, 462, 0.7), tooth: 0.13 },
    { rear: p(634, 100, 492, 0.71), front: p(850, 82, 492, 0.78), tooth: 0.14 }, { rear: p(790, 54, 508, 0.8), front: p(1080, 190, 398, 0.62), tooth: 0.15 },
  ];
})();

/** The plate on his head: like a shield from the front, and a beak from the side. */
function crest(): T.BufferGeometry {
  const top = along(([[1066, 138], [1120, 180], [1195, 218], [1290, 285], [1390, 328], [1454, 340]] as Px[]).map(([x, y]) => at(x, y))), low = along(([[1088, 340], [1180, 390], [1272, 440], [1330, 398], [1400, 372], [1454, 352]] as Px[]).map(([x, y]) => at(x, y)));
  const wide = along([[0, 0.5], [0.3, 0.64], [0.52, 0.56], [0.74, 0.24], [1, 0.035]]), jag = spikes([[0, 0.12, 1], [0.24, 0.1, 0.7], [0.45, 0.09, 0.85], [0.68, 0.1, 0.6], [0.9, 0.1, 0.9]]), hem = spikes([[0.03, 0.06, 0.8], [0.16, 0.06, 0.6], [0.3, 0.07, 1], [0.42, 0.05, 0.6], [0.54, 0.05, 0.4]]);
  return sheet((u, v) => {
    const s = u * 2 - 1, a = Math.abs(s), [tx, ty] = top(v), [lx, ly] = low(v), w = wide(v)[1], back = (1 - v) ** 4, j = jag(a), k = 0.55 * a + 0.45 * a * a;
    const bump = (look(rough, u * 0.7 + 0.3, v * 0.6) - 0.5) * 0.12 * (1 - v) + 0.045 * smooth(0.12, 0, Math.abs(a - 0.5 + v * 0.35)) * (1 - v), h = 0.11 * hem(v) * Math.max(0, a - 0.8) / 0.2;
    return new T.Vector3(tx + (lx - tx) * k - 0.17 * j * back, ty + (ly - ty) * k + bump + 0.11 * j * back - h, Math.sign(s) * (w * (1 - (1 - a) ** 1.55) + h + bump * 0.5));
  }, 60, 44, 0.05, (u, v) => { const a = Math.abs(u * 2 - 1); return [1 - 0.3 * smooth(0.8, 1, a), smooth(0.07, 0, v) * 0.9 + smooth(0.07, 0, a) * 0.5 + smooth(0.95, 1, a) * 0.6 + smooth(0.8, 1, v) * 0.5]; });
}

interface Bunch { sac: SacId; /** Middle and half sizes of the lump they sit on. */ on: [number, number, number]; size: [number, number, number]; many: number; ball: [number, number] }
/** A heap of round sacs, big ones first, none quite inside another. */
function bunch({ sac, on, size, many, ball }: Bunch, seed: number, front = -0.25): T.BufferGeometry[] {
  const r = new Rng(seed), got: { p: T.Vector3; r: number }[] = [], out: T.BufferGeometry[] = [];
  for (let i = 0; i < many * 14 && got.length < many; i++) {
    const z = front + (1 - front) * r.next(), a = r.next() * Math.PI * 2, k = Math.sqrt(Math.max(0, 1 - z * z)), radius = ball[0] + (ball[1] - ball[0]) * (1 - got.length / many) ** 1.6 * (0.7 + 0.5 * r.next());
    const p = new T.Vector3(on[0] + Math.cos(a) * k * size[0], on[1] + Math.sin(a) * k * size[1], on[2] + z * size[2]);
    if (got.some((q) => q.p.distanceTo(p) < (q.r + radius) * 0.66)) continue;
    got.push({ p, r: radius });
    const whole = roundBall(radius > 0.1 ? 5 : 3), q = new T.BufferGeometry(), pos = whole.attributes.position.clone(), count = pos.count, seat = new T.Vector3();
    for (let j = 0; j < count; j++) { seat.fromBufferAttribute(pos, j).multiplyScalar(radius); const w = 1 + (look(rough, seat.x * 1.7 / radius * 0.1 + i * 0.31, seat.y / radius * 0.17 + seat.z / radius * 0.1) - 0.5) * 0.42; pos.setXYZ(j, seat.x * w + p.x, seat.y * w * 1.03 + p.y, seat.z * w + p.z); }
    q.setAttribute('position', pos); q.setIndex(whole.index!.clone()); q.computeVertexNormals();
    const hue = r.next(), deep = 1 - 0.55 * smooth(0.55, 1.05, p.distanceTo(new T.Vector3(...on)) / Math.max(...size)) * 0;
    q.setAttribute('heart', new T.Float32BufferAttribute(many3(count, p.x, p.y, p.z), 3));
    q.setAttribute('sac', new T.Float32BufferAttribute(many3(count, IDS.indexOf(sac), hue, deep), 3));
    out.push(q);
  }
  return out;
}
const many3 = (n: number, a: number, b: number, c: number) => { const l = new Float32Array(n * 3); for (let i = 0; i < l.length; i += 3) { l[i] = a; l[i + 1] = b; l[i + 2] = c; } return l; };
/** A ball of 1 meter with shared corners. All sacs are made from these two, because joining the corners is most of the work. */
const roundBall = (() => { const made = new Map<number, T.BufferGeometry>(); return (detail: number) => { let g = made.get(detail); if (!g) made.set(detail, g = mergeVertices(new T.IcosahedronGeometry(1, detail))); return g; }; })();
/** Smooth shading for a ball that comes in loose triangles. */
function mergeVertices(g: T.BufferGeometry): T.BufferGeometry {
  const p = g.attributes.position, seen = new Map<string, number>(), index: number[] = [], pos: number[] = [];
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; let n = seen.get(k); if (n === undefined) { n = pos.length / 3; seen.set(k, n); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } index.push(n); }
  const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); q.setIndex(index); q.computeVertexNormals();
  return q;
}

export interface Stance {
  /** From the rules: how far his rear is up, and how far he has shifted. */
  up: number; x: number;
  /** Toward the bars, in meters, and how far he leans with it. */
  lunge: number; roll: number;
  /** Pawing the floor, 0 to 1, and how angry the eyes are. */
  paw: number; angry: number;
  mouth: number;
  /** Where the head turns: to you, and up. */
  turn: number; nod: number;
  /** How much of a breath he is in, 0 to 1. */
  breath: number;
  /** How far his far hind leg swings out behind him, in radians. Below zero it winds up. */
  kick?: number;
}

/** The stinky charger himself. */
export class Charger {
  readonly root = new T.Group();
  /** Everything over the legs. */
  readonly torso = new T.Group();
  readonly head = new T.Group();
  readonly mouthAt = new T.Object3D();
  private jaw = new T.Group();
  private legs: { g: T.Group; long: number; near: boolean; fore: boolean }[] = [];
  /** How swollen each sac is, in the order of SACS: 0 at rest, 1 about to blow. */
  readonly swell = IDS.map(() => 0);
  private swells = uniformArray<'float'>(this.swell, 'float');
  private anger = uniform(0);
  private eyes: T.MeshBasicNodeMaterial;

  constructor() {
    const shell = this.shellMaterial(), sacs = this.sacMaterial(), flesh = this.fleshMaterial();
    const put = (g: T.BufferGeometry, m: T.Material, to: T.Object3D) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const { torso, head, root, jaw } = this;
    root.add(torso);
    put(mergeGeometries(HULL.map((h, i) => roof(h, i + 3)))!, shell, torso);
    // What is under the plates.
    const lump = (px: number, py: number, w: number, h: number, d: number, lean = 0, z = 0) => { const g = new T.SphereGeometry(1, 40, 24); g.scale(w, h, d).rotateZ(lean).translate(...at(px, py), z); return g; };
    put(mergeGeometries([lump(700, 430, 1.45, 0.52, 0.52, 0.06), lump(330, 440, 0.62, 0.55, 0.5, 0.35), lump(1100, 370, 0.42, 0.52, 0.42), lump(860, 510, 0.5, 0.42, 0.5)])!, flesh, torso);
    const bunches: Bunch[] = [
      { sac: 'rump', on: [...at(335, 480), 0], size: [0.55, 0.52, 0.58], many: 74, ball: [0.07, 0.19] }, { sac: 'thigh', on: [...at(668, 585), 0.42], size: [0.13, 0.22, 0.2], many: 15, ball: [0.05, 0.13] },
      { sac: 'belly', on: [...at(872, 612), 0.1], size: [0.34, 0.24, 0.5], many: 30, ball: [0.06, 0.2] }, { sac: 'back', on: [...at(544, 266), 0.22], size: [0.06, 0.26, 0.3], many: 20, ball: [0.035, 0.095] }, { sac: 'back', on: [...at(658, 272), 0.33], size: [0.06, 0.38, 0.32], many: 30, ball: [0.035, 0.125] },
      { sac: 'ridge', on: [...at(808, 238), 0.32], size: [0.06, 0.44, 0.4], many: 32, ball: [0.035, 0.12] }, { sac: 'neck', on: [...at(1062, 268), 0.3], size: [0.13, 0.3, 0.34], many: 32, ball: [0.05, 0.11] },
      { sac: 'elbow', on: [...at(1052, 545), 0.62], size: [0.13, 0.2, 0.18], many: 14, ball: [0.05, 0.12] }, { sac: 'neck', on: [...at(1098, 415), 0.45], size: [0.12, 0.14, 0.2], many: 9, ball: [0.05, 0.09] },
    ];
    put(mergeGeometries(bunches.flatMap((b, i) => bunch(b, 40 + i)))!, sacs, torso);
    // Thin spines at the end of the tail.
    const spine = (a: Px, b: Px, z: number) => { const [x0, y0] = at(...a), [x1, y1] = at(...b), g = new T.TubeGeometry(new T.QuadraticBezierCurve3(new T.Vector3(x0, y0, z), new T.Vector3((x0 + x1) / 2, (y0 + y1) / 2 - 0.05, z * 1.3), new T.Vector3(x1, y1, z * 1.9)), 14, 1, 7), p = g.attributes.position, m = g.attributes.normal; for (let i = 0; i < p.count; i++) { const r = 0.034 * (1 - Math.floor(i / 8) / 14.5); p.setXYZ(i, p.getX(i) - m.getX(i) * (1 - r), p.getY(i) - m.getY(i) * (1 - r), p.getZ(i) - m.getZ(i) * (1 - r)); } return g; };
    put(mergeGeometries([spine([190, 300], [66, 256], 0.05), spine([190, 312], [48, 270], 0.12), spine([200, 330], [80, 298], 0.17), spine([240, 344], [132, 342], 0.2), spine([300, 352], [190, 374], 0.24), spine([190, 300], [92, 262], -0.08), spine([200, 330], [84, 300], -0.17)])!, new T.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.45 }), torso);

    // The head turns at the neck.
    const [hx, hy] = at(1090, 330);
    head.position.set(hx + 0.08, hy, 0.03); torso.add(head);
    const own = (g: T.BufferGeometry) => g.translate(-hx, -hy, 0);
    put(own(crest()), shell, head);
    put(own(lump(1205, 420, 0.36, 0.26, 0.34)), flesh, head);
    const snout = lump(1286, 446, 0.24, 0.21, 0.23), sn = snout.attributes.position; // gray as his plates, and as rough
    for (let i = 0; i < sn.count; i++) { const [cx, cy] = at(1286, 446), w = 1 + (look(rough, sn.getX(i) * 0.9, sn.getY(i) * 0.9 + sn.getZ(i) * 0.8) - 0.5) * 0.5; sn.setXYZ(i, cx + (sn.getX(i) - cx) * w, cy + (sn.getY(i) - cy) * w, sn.getZ(i) * w); }
    snout.computeVertexNormals(); snout.setAttribute('shade', new T.Float32BufferAttribute(Array.from({ length: sn.count }, () => [0.5, 0.05]).flat(), 2)); put(own(snout), shell, head);
    put(own(mergeGeometries([{ sac: 'mouth', on: [...at(1205, 470), 0.14], size: [0.27, 0.22, 0.36], many: 42, ball: [0.045, 0.12] } as Bunch, { sac: 'mouth', on: [...at(1170, 400), 0.3], size: [0.2, 0.16, 0.24], many: 14, ball: [0.05, 0.1] } as Bunch].flatMap((b, i) => bunch(b, 60 + i)))!), sacs, head);
    // A small mouth, for so much animal.
    const [mx, my] = at(1330, 480), gum = new T.MeshStandardMaterial({ color: 0x3a4040, roughness: 0.6 }), dark = new T.MeshStandardMaterial({ color: 0x120605, roughness: 0.6 }), tooth = new T.MeshStandardMaterial({ color: 0xd8cda4, roughness: 0.35 });
    const teeth = (up: number) => mergeGeometries([-3, -2, -1, 0, 1, 2, 3].map((i) => new T.ConeGeometry(0.017, 0.085 + 0.03 * +(Math.abs(i) === 2) - 0.007 * Math.abs(i), 6).rotateX(up > 0 ? 0 : Math.PI).translate(0.1 - 0.013 * i * i, up * 0.02, i * 0.036)))!;
    const face = new T.Group(); face.position.set(mx - hx, my - hy, 0.02); head.add(face);
    put(new T.SphereGeometry(0.13, 20, 14).scale(0.9, 0.8, 1.15), dark, face); put(new T.SphereGeometry(0.16, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42).scale(0.92, 0.6, 1.1).translate(-0.01, 0.045, 0), gum, face); put(teeth(-1).translate(0, 0.04, 0), tooth, face);
    face.add(jaw); jaw.position.set(-0.08, -0.02, 0); put(new T.SphereGeometry(0.15, 20, 12, 0, Math.PI * 2, Math.PI * 0.58, Math.PI * 0.42).scale(1, 0.7, 1.15).translate(0.09, 0.02, 0), gum, jaw); put(teeth(1).translate(0.08, -0.035, 0), tooth, jaw);
    // Two hooks, one on each side, that push the food in.
    const hook = () => bare(new T.TorusGeometry(0.13, 0.024, 7, 16, 2.1)), hooks = [1, -1].map((s) => { const g = hook(), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), k = 1 - 0.85 * smooth(0.5, 2.1, a), x = Math.cos(a) * 0.13, y = Math.sin(a) * 0.13; p.setXYZ(i, x + (p.getX(i) - x) * k, y + (p.getY(i) - y) * k, p.getZ(i) * k); } g.computeVertexNormals(); return g.rotateZ(-2.35).translate(0.02, 0.05, 0).rotateY(-s * 0.35).translate(0, 0, s * 0.15); });
    put(mergeGeometries(hooks)!, new T.MeshStandardMaterial({ color: 0x4a4436, roughness: 0.4 }), face);
    this.mouthAt.position.set(0.16, 0, 0.05); face.add(this.mouthAt);
    this.eyes = new T.MeshBasicNodeMaterial(); this.eyes.colorNode = mix(vec3(1.5, 1.05, 0.16), vec3(6.5, 0.5, 0.12), this.anger);
    const eye = (px: number, py: number, z: number, r: number) => new T.SphereGeometry(r, 12, 8).scale(1, 0.8, 0.8).translate(at(px, py)[0] - hx, at(px, py)[1] - hy, z);
    const sockets = put(mergeGeometries([[1318, 436, 0.17, 0.066], [1272, 452, 0.31, 0.042]].flatMap(([x, y, z, r]) => [1, -1].map((s) => eye(x, y, z * s, r))))!, dark, head); sockets.castShadow = false;
    const glows = put(mergeGeometries([[1329, 435, 0.186, 0.034], [1279, 451, 0.332, 0.02]].flatMap(([x, y, z, r]) => [1, -1].map((s) => eye(x, y, z * s, r))))!, this.eyes, head); glows.castShadow = false;

    // Legs: big blades outside, small ones and claws between them. `top` and `tip` say how far out they are.
    const hind = blade([[606, 380], [590, 398], [556, 412], [510, 422], [482, 470], [452, 530], [430, 640], [408, 760], [394, 880], [402, 940]], [[606, 380], [616, 420], [596, 446], [640, 462], [612, 492], [646, 536], [612, 582], [596, 612], [548, 716], [500, 800], [462, 890], [440, 944]], 0.17, [0, 0.74], [0, 0.98]);
    const fore = blade([[1124, 304], [1108, 392], [1132, 440], [1080, 484], [1118, 530], [1112, 560], [1152, 590], [1190, 650], [1236, 740], [1280, 830], [1312, 912], [1330, 940]], [[1124, 304], [1188, 356], [1200, 346], [1236, 396], [1226, 380], [1268, 442], [1290, 520], [1328, 610], [1352, 652], [1350, 740], [1366, 840], [1360, 938]], 0.17, [0, 0.8], [0, 1.02]);
    const shin = blade([[560, 640], [590, 690], [640, 740], [690, 762]], [[600, 560], [640, 600], [672, 660], [694, 760]], 0.13, [0, 0.45], [0, 0.55]), rib = blade([[640, 540], [664, 620], [682, 700], [692, 764]], [[760, 540], [758, 600], [736, 690], [698, 764]], 0.1, [0, 0.36], [0, 0.44]);
    const upper = blade([[905, 480], [930, 520], [960, 590], [990, 680], [1008, 738]], [[1085, 470], [1062, 520], [1030, 590], [1016, 660], [1014, 738]], 0.17, [0, 0.42], [0, 0.6]);
    const claw = blade([[1150, 560], [1060, 640], [1000, 712], [900, 742], [830, 778]], [[1190, 640], [1150, 700], [1070, 742], [960, 768], [832, 782]], 0.14, [0, 0.62], [0, 0.74]), thumb = blade([[990, 640], [930, 652], [870, 690], [834, 734]], [[1000, 690], [940, 690], [890, 708], [836, 738]], 0.07, [0, 0.62], [0, 0.72]);
    const cap = (px: number, py: number, w: number, h: number, seed: number, z: number) => sheet((u, v) => { const a = u * Math.PI, b = v * Math.PI * 0.5, bump = 1 + (look(rough, u + seed, v) - 0.5) * 0.2, [x, y] = at(px, py); return new T.Vector3(x - Math.cos(a) * Math.cos(b) * w * bump, y + Math.sin(b) * h * bump, z + Math.sin(a) * Math.cos(b) * 0.24 * bump); }, 24, 12, 0.03, (_, v) => [1, smooth(0.14, 0, v)]);
    const parts: [T.BufferGeometry, Px, boolean, boolean][] = [[hind, [560, 440], true, false], [fore, [1150, 440], true, true]];
    for (const s of [1, -1]) {
      for (const [geo, hip, , front] of parts) {
        const g = new T.Group(), [x, y] = at(...hip), m = put(geo.clone().translate(-x, -y, 0), shell, g);
        g.position.set(x, y, 0); if (s < 0) { m.scale.z = -1; m.position.x = front ? -0.16 : 0.2; } root.add(g); this.legs.push({ g, long: y, near: s > 0, fore: front });
      }
      const small = put(mergeGeometries([shin, rib, upper, claw, thumb, cap(985, 500, 0.3, 0.34, 0.3, 0.5), cap(1000, 455, 0.28, 0.2, 0.7, 0.56)].map((g) => g.clone()))!, shell, torso); small.scale.z = s;
    }
  }

  /** Slate plates: gray and green, dark in the creases, pale where they are worn. */
  private shellMaterial(): T.MeshStandardNodeMaterial {
    const m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide }), map = hide(), leaf = texture(map, uv()), close = texture(map, uv().mul(2.7).add(0.3)), shade = attribute<'vec2'>('shade', 'vec2');
    const cloudy = patches(uv().mul(0.9)), crease = smoothstep(0.55, 0.15, leaf.a.mul(0.65).add(close.a.mul(0.35)));
    m.colorNode = Fn(() => {
      const base = mix(color(0x38454a), color(0x56656b), cloudy).mul(leaf.a.mul(0.5).add(0.72));
      const mossy = mix(base, color(0x3b4021), crease.mul(0.75));
      return mix(mossy, color(0xa9b3ae), shade.y.mul(close.a.mul(0.9).add(0.25)).clamp(0, 0.75)).mul(shade.x.mul(0.85).add(0.15));
    })();
    m.normalNode = normalMap(vec3(leaf.rg.mul(0.65).add(close.rg.mul(0.35)), leaf.b), vec2(1.15, 1.15));
    m.roughnessNode = float(0.4).add(crease.mul(0.35)).add(cloudy.mul(0.12)); m.metalnessNode = float(0.12);
    return m;
  }

  /** Wet sacs with something in them that glows when there is too much of it. */
  private sacMaterial(): T.MeshStandardNodeMaterial {
    const m = new T.MeshStandardNodeMaterial(), heart = attribute<'vec3'>('heart', 'vec3'), sac = attribute<'vec3'>('sac', 'vec3'), full = this.swells.element(int(sac.x.add(0.5)));
    m.positionNode = heart.add(positionLocal.sub(heart).mul(full.mul(sac.y.mul(0.42).add(0.2)).add(1)));
    const blotch = patches(positionGeometry.xy.mul(1.35).add(positionGeometry.z.mul(0.9)).add(sac.y.mul(3))), eye = cameraPosition.sub(positionWorld).normalize(), facing = normalWorld.dot(eye).clamp(0, 1), heat = full.clamp(0, 1.4);
    const vein = patches(positionGeometry.yz.mul(4.2).add(positionGeometry.x.mul(3)));
    m.colorNode = Fn(() => mix(mix(color(0x54300f), color(0x6f7414), smoothstep(0.12, 0.7, blotch.add(sac.y.mul(0.3)))), color(0xb0b548), smoothstep(0.55, 1, normalWorld.y.mul(0.5).add(0.5)).mul(0.45)).mul(vein.mul(0.3).add(0.8)))();
    // Light goes a little way in: the middle of a sac shines, its rim does not.
    m.emissiveNode = mix(vec3(0.05, 0.055, 0.004), vec3(1.25, 1.5, 0.1), heat.pow(1.5)).mul(facing.pow(1.4).mul(0.85).add(0.15)).mul(blotch.mul(0.6).add(0.5));
    m.roughnessNode = float(0.36).add(vein.mul(0.26)); m.metalnessNode = float(0);
    return m;
  }

  private fleshMaterial(): T.MeshStandardNodeMaterial {
    const m = new T.MeshStandardNodeMaterial(), p = positionGeometry, thread = patches(vec2(p.x.mul(5.2).add(patches(p.xy.mul(1.1)).mul(0.6)), p.y.mul(0.7).add(p.z.mul(0.6)))), knot = patches(p.xy.mul(2.3));
    m.colorNode = Fn(() => mix(color(0x4e3414), color(0xb99a55), thread.mul(0.75).add(knot.mul(0.25))))(); m.roughnessNode = float(0.55); m.metalnessNode = float(0);
    m.normalNode = normalView.add(vec3(thread.sub(0.5).mul(0.35), 0, 0)).normalize();
    return m;
  }

  pose(s: Stance, t: number): void {
    const { root, torso, head, jaw } = this;
    this.anger.value = s.angry;
    // His feet stay where they are and the rest of him shifts, unless he jumps.
    torso.rotation.z = -s.up; torso.rotation.x = s.roll * 0.5;
    const c = Math.cos(-s.up), n = Math.sin(-s.up);
    torso.position.set(TURNS.x + s.x - TURNS.x * c + TURNS.y * n, TURNS.y - TURNS.x * n - TURNS.y * c + s.breath * 0.012 - 0.07 * s.paw, 0);
    torso.scale.set(1, 1 + 0.008 * s.breath, 1 + 0.02 * s.breath);
    root.position.z = s.lunge; root.rotation.x = s.roll * 0.3; root.position.y = 0.16 * Math.max(0, s.lunge) * (s.lunge > 0.1 ? 1 : 0);
    head.rotation.set(s.roll * 0.4, -s.turn, s.nod + 0.12 * s.paw);
    jaw.rotation.z = -0.75 * s.mouth;
    for (const l of this.legs) {
      const hip = l.fore ? 0 : Math.sin(-s.up) * -1.8, lift = l.fore && l.near ? s.paw * Math.max(0, Math.sin(t * 9)) : 0;
      l.g.rotation.z = -s.x / l.long + (l.fore ? 0 : hip * -0.08) - 0.42 * lift; l.g.rotation.x = -s.roll * 0.3;
      l.g.position.x = (l.fore ? 1.234 : -0.633) + s.x; l.g.position.y = l.long + (l.fore ? 0 : 0) + 0.06 * lift;
      if (s.kick && !l.fore && !l.near) { l.g.rotation.z -= s.kick; l.g.position.y += 0.12 * Math.abs(s.kick); }
    }
  }
}
