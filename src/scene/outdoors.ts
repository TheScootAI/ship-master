import * as T from 'three/webgpu';
import { Fn, attribute, float, instanceColor, mix, normalLocal, normalWorld, positionLocal, positionWorld, smoothstep, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODELS, sunward } from './bots3d';
import type { Person } from './crew';
import { mottle } from './daylight';
import { finish } from './gear';
import { helmet } from './helmet';
import { smooth } from './planet';
import { DIVERS, soldier } from './skies';

// What the places down on the planet share, seen by someone who stands there: the hills, the grass, the mountains,
// divers with a cape from close by, and bots from far away. In meters, looking toward -z. The light is up to each place.

type Wind = T.Node<'float'>;
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
/** How high the ground is. */
export const hill = (x: number, z: number) => 0.55 * Math.sin(x * 0.13 + 1.2) * Math.sin(z * 0.11) + 0.16 * Math.sin(x * 0.51 + z * 0.33) + Math.max(0, -z - 46) * 0.035;


/** The land around you, and up to where the mountains start. */
export function ground(): T.BufferGeometry {
  const g = new T.PlaneGeometry(260, 200, 90, 90).rotateX(-Math.PI / 2).translate(0, 0, -90), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, hill(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  return g;
}
/** Grass near by, so there is a scale to it. */
export function tufts(): T.BufferGeometry {
  const blade: T.BufferGeometry[] = [];
  for (let i = 0; i < 1500; i++) {
    const z = -2.6 - 26 * chance(i) ** 1.6, x = (chance(i + 0.3) - 0.5) * (5 + -z * 1.1), h = 0.05 + 0.15 * chance(i + 0.6) ** 2, a = chance(i + 0.9) * 6.283, w = 0.012 + 0.01 * chance(i * 3.1), b = new T.BufferGeometry(), y = hill(x, z) - 0.01, lean = (chance(i * 1.7) - 0.5) * 0.14;
    if (Math.sin(x * 0.7 + 1) * Math.sin(z * 0.45) < -0.25) continue;
    b.setAttribute('position', new T.BufferAttribute(new Float32Array([x - Math.cos(a) * w, y, z - Math.sin(a) * w, x + Math.cos(a) * w, y, z + Math.sin(a) * w, x + lean, y + h, z + lean * Math.sin(a * 3)]), 3));
    b.setAttribute('normal', new T.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); blade.push(b);
  }
  return mergeGeometries(blade)!;
}
/** One row of mountains, `dist` away. */
export function ridge(dist: number, tall: number, seed: number, row: number): T.BufferGeometry {
  const N = 150, wideness = dist * 1.7, pos: number[] = [], index: number[] = [];
  for (let i = 0; i <= N; i++) {
    const k = i / N, x = (k - 0.5) * wideness * 2; let h = 0, a = 1; // ridges: every step half as large
    for (let o = 0; o < 6; o++) { const v = k * (3 + row) * 2 ** o + seed * (o + 1) * 1.37, n = Math.floor(v), f = v - n, e = f * f * (3 - 2 * f), val = chance(n * 0.91 + o * 31 + seed) * (1 - e) + chance((n + 1) * 0.91 + o * 31 + seed) * e; h += a * (1 - Math.abs(val * 2 - 1)); a *= 0.5; }
    pos.push(x, -4, 0, x, tall * (0.12 + 0.5 * h), 0); if (i) { const n = i * 2; index.push(n - 2, n, n - 1, n - 1, n, n + 1); }
  }
  const s = new T.BufferGeometry(); s.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); s.setIndex(index);
  return s;
}

const GLOVE = new T.MeshStandardMaterial({ color: 0x9a9484, roughness: 0.7 }), GILT = new T.MeshStandardMaterial({ color: 0xd8a51f, roughness: 0.4, metalness: 0.4 });
/** A cape: around the shoulders, and down in folds that get deeper. */
let sewn: T.BufferGeometry | null = null;
export const cloth = () => sewn ??= (() => {
  const AROUND = 72, DOWN = 26, pos: number[] = [], uvs: number[] = [], index: number[] = [];
  for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= AROUND; i++) {
    const v = j / DOWN, u = i / AROUND, a = (u - 0.5) * (2.5 + 0.35 * (1 - v)), fold = smooth(0.05, 0.6, v) * (0.03 * Math.sin(u * 46 + 1.4 * Math.sin(v * 3)) + 0.022 * Math.sin(u * 27 + 2 + v * 2)), wide = 0.255 + 0.13 * smooth(0, 0.9, v) + fold, deep = 0.185 + 0.13 * v + fold * 1.4;
    pos.push(Math.sin(a) * wide * 1.06, 0.045 - 0.05 * Math.abs(Math.sin(a)) ** 3 - 1.13 * v - 0.02 * Math.cos(u * 46) * v, Math.cos(a) * deep); uvs.push(u, v);
    if (i && j) { const n = AROUND + 1, q = j * n + i; index.push(q - n - 1, q - 1, q - n, q - n, q - 1, q); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(uvs), 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
})();
export const weave = (hex: number | T.Node<'vec3'>, wind: Wind, gust: Wind, trim = 0.045): T.Material => {
  const m = new T.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, side: T.DoubleSide }), q = uv(), own = typeof hex === 'number' ? new T.Color(hex) : null, v3 = own ? vec3(own.r, own.g, own.b) : (hex as T.Node<'vec3'>), worn = texture(mottle, q.mul(vec2(1.4, 1.1)).add(own?.r ?? 0.4)).r, thread = q.x.mul(900).sin().mul(q.y.mul(760).sin()).mul(0.12).add(0.94);
  const edge = smoothstep(trim, trim - 0.005, q.x.min(q.x.oneMinus())).max(smoothstep(1 - trim, 1.005 - trim, q.y)).max(smoothstep(0.012, 0.009, q.y.sub(0.9).abs()));
  // A star between the shoulders, like on everything else.
  const at = q.sub(vec2(0.5, 0.34)).mul(vec2(0.86, 1.15)), r = at.length().div(0.115), turn = at.x.atan(at.y.negate()).add(Math.PI / 5).div((Math.PI * 2) / 5).fract().sub(0.5).abs().mul((Math.PI * 2) / 5), star = smoothstep(0.02, -0.02, r.mul(turn.cos().mul(0.588).add(turn.sin().mul(0.809))).sub(0.36).max(r.sub(1)));
  m.colorNode = Fn(() => mix(v3.mul(0.42).add(0.006), mix(vec3(0.75, 0.5, 0.06), v3.mul(1.15), 0.12), edge.max(star).mul(worn.mul(0.5).add(0.6)).min(1)).mul(worn.mul(0.5).add(0.68)).mul(thread))();
  const p = positionLocal, blow = q.y.mul(q.y); m.positionNode = p.add(vec3(wind.mul(1.9).add(q.x.mul(3)).sin().mul(0.045), 0, wind.mul(2.6).add(q.x.mul(7)).add(q.y.mul(3)).sin().mul(0.035).add(0.05)).mul(blow).mul(gust));
  return m;
};

/** A diver as you see one from behind: the helmet everybody knows, and a cape in their own color. */
export function caped(id: number, wind: Wind, /** How hard it blows. */ gust: Wind = float(1)): Person {
  const who = soldier(DIVERS[id]);
  // The helmet everybody knows, from behind.
  const h = helmet(), dark = finish(0x15181a, { rough: 0.3, metal: 0.5, worn: 0.3 }), p = positionLocal, band = smoothstep(0.375, 0.39, p.x.abs()).mul(smoothstep(0.618, 0.605, p.x.abs())).mul(smoothstep(-0.02, 0, p.y));
  dark.colorNode = mix(dark.colorNode as T.Node<'vec3'>, vec3(0.86, 0.57, 0.03), band) as unknown as T.Node<'vec3'>;
  const chest = who.head.parent!; chest.children.at(-1)!.removeFromParent(); // the cape made for far away
  const cloak = new T.Mesh(cloth(), weave(DIVERS[id], wind, gust)); cloak.position.set(0, 0.46, 0.0); cloak.castShadow = cloak.receiveShadow = true; chest.add(cloak);
  for (const o of [...who.head.children]) o.removeFromParent();
  const top = new T.Group(); top.scale.setScalar(0.138); top.position.y = 0.13;
  for (const [g, m] of [[h.dome, dark], [mergeGeometries([h.spine, h.pale].map((q) => q))!, finish(0x5b5146, { rough: 0.5, metal: 0.4, worn: 0.6 })], [mergeGeometries([h.skirt, h.dark])!, finish(0x1c2023, { rough: 0.4, metal: 0.5, worn: 0.6 })], [h.steel, finish(0x6a7276, { rough: 0.3, metal: 0.9, worn: 0.5 })]] as const) { const o = new T.Mesh(g, m); o.castShadow = true; top.add(o); }
  who.head.add(top); who.glove(GLOVE, GILT);
  return who;
}

export interface Stand { /** Backward is negative. */ lean: number; turn: number; rock: number; /** Where in a step it is, or 0 for standing. */ step: number; /** How far it has walked. */ ahead: number; up: number }
export type Post = readonly [kind: keyof typeof MODELS, x: number, z: number, turn: number];
/** Bots at a distance, one draw for each kind of part. */
export class Crowd {
  readonly group = new T.Group();
  private kinds: { body: T.InstancedMesh; leg: T.InstancedMesh | null; list: { x: number; z: number; turn: number; k: number; hip: number; legX: number }[] }[] = [];

  constructor(factory: readonly Post[], air: (dir: T.Node<'vec3'>) => T.Node<'vec3'>, sunlight: T.Node<'vec3'>, ground: T.Node<'vec3'>, shade: T.Node<'vec3'>, /** Something gold that goes off near by. */ lit: T.Node<'float'>) {
    const m = new T.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => {
      const warm = attribute<'float'>('temp', 'float'), n = normalWorld, sun = n.dot(sunward).max(0), rust = texture(mottle, positionLocal.xz.add(positionLocal.y.mul(0.7)).div(6)).r;
      const plate = mix(vec3(0.035, 0.036, 0.04), vec3(0.17, 0.155, 0.145), warm.clamp(0, 1).pow(1.6)).mul(mix(vec3(1), vec3(1.4, 0.75, 0.5), smoothstep(0.5, 0.62, rust))), eyes = smoothstep(1.25, 1.45, warm).mul(smoothstep(-0.45, -0.7, normalLocal.z)).mul(smoothstep(0.5, 0.3, normalLocal.y.abs()));
      const seen = plate.mul(sunlight.mul(sun).add(mix(ground, shade, n.y.mul(0.5).add(0.5)))).add(vec3(0.5, 0.33, 0.08).mul(lit).mul(plate));
      return vec4(mix(mix(seen, air(positionWorld.normalize()), smoothstep(15, 130, positionWorld.z.negate()).mul(0.7)), vec3(9, 0.35, 0.12), eyes.mul(instanceColor.r)), 1);
    })();
    for (const kind of new Set(factory.map(([k]) => k))) {
      const model = MODELS[kind](), list = factory.filter(([k]) => k === kind).map(([, x, z, turn], i) => ({ x, z, turn, k: i, hip: model.hip, legX: model.legX })), scale = 'scale' in model ? (model as { scale?: number }).scale ?? 1 : 1;
      const make = (g: T.BufferGeometry, n: number) => { const o = new T.InstancedMesh(g, m, n); for (let i = 0; i < n; i++) o.setColorAt(i, new T.Color(1, 1, 1)); o.frustumCulled = false; this.group.add(o); return o; };
      this.kinds.push({ body: make(model.body.clone().scale(scale, scale, scale), list.length), leg: model.leg ? make(model.leg.clone().scale(scale, scale, scale), list.length * 2) : null, list: list.map((b) => ({ ...b, hip: b.hip * scale, legX: b.legX * scale })) });
    }
  }

  pose(how: (bot: { x: number; z: number; turn: number; k: number }) => Stand): void {
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1);
    for (const { body, leg, list } of this.kinds) {
      list.forEach((o, i) => {
        const { lean, turn, rock, step, ahead, up } = how(o), y = hill(o.x, o.z) + up;
        q.setFromEuler(e.set(lean, o.turn + turn, rock, 'YXZ'));
        const px = o.x - Math.sin(o.turn) * ahead, pz = o.z - Math.cos(o.turn) * ahead;
        body.setMatrixAt(i, m.compose(new T.Vector3(px, y + 0.03 * Math.abs(Math.sin(step)), pz), q, one));
        if (leg) for (const s of [0, 1]) { const swing = step ? 0.45 * Math.sin(step + s * Math.PI) : 0, side = (s ? 1 : -1) * o.legX; q.setFromEuler(e.set(swing, o.turn, 0, 'YXZ')); leg.setMatrixAt(i * 2 + s, m.compose(new T.Vector3(px + Math.cos(o.turn) * side, y + o.hip, pz - Math.sin(o.turn) * side), q, one)); }
      });
      body.instanceMatrix.needsUpdate = true; if (leg) leg.instanceMatrix.needsUpdate = true;
    }
  }
}
