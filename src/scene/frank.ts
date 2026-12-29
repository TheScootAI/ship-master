import * as T from 'three/webgpu';
import { Fn, color, float, mix, normalView, positionGeometry, positionLocal, positionViewDirection, smoothstep, vec2 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../game/rng';
import { patches, stencil } from './gear';
import { BONES, SCULPTED, bareHand, complexion, creases, dress, flesh, headShape } from './people';

// Frank, who flies Pelican-1. In meters, facing you (toward +z), sitting with his hips at zero.

type V3 = [number, number, number];
const SKIN = 0xc98a68;
const HEAD = 1.27; // a big head reads better on a small screen
const SHOULDER = { x: 0.213, y: 0.475 }, UPPER = 0.265, FORE = 0.245;
const ball = (r: number, [x, y, z]: V3, [a, b, c]: V3 = [1, 1, 1], n = 24) => new T.SphereGeometry(r, n, Math.round(n * 0.7)).scale(a, b, c).translate(x, y, z);
const join = (g: T.BufferGeometry[]) => mergeGeometries(g.map((q) => { const f = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(f.attributes)) if (k !== 'position' && k !== 'normal') f.deleteAttribute(k); return f; }))!;

const TURN = new T.Quaternion(0, 1, 0, 0), Z = new T.Vector3(0, 0, 1), ONE = new T.Vector3(1, 1, 1), BROW = { x: 0.0335, y: 0.0365, z: 0.0935 };
/** A hair, or a lock of them: thick at one end and thin at the other, along a bend. */
function lock(a: V3, b: V3, c: V3, r0: number, r1: number): T.BufferGeometry {
  const path = new T.QuadraticBezierCurve3(new T.Vector3(...a), new T.Vector3(...b), new T.Vector3(...c)), g = new T.TubeGeometry(path, 7, 1, 6), p = g.attributes.position, m = new T.Vector3(), v = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    const k = Math.floor(i / 7) / 7;
    path.getPointAt(k, m); v.fromBufferAttribute(p, i).sub(m).multiplyScalar((r0 + (r1 - r0) * k) * (0.7 + 0.6 * Math.sin(Math.min(1, k * 1.6 + 0.15) * Math.PI)));
    p.setXYZ(i, m.x + v.x, m.y + v.y, m.z + v.z);
  }
  return g;
}

/** Skin over a stack of ovals. `at` gives half the width, half the depth and the middle for a height. */
function loft(from: number, to: number, rows: number, sides: number, at: (y: number) => { w: number; d: number; z?: number }, crease: (a: number, y: number) => number = () => 0): T.BufferGeometry {
  const pos: number[] = [], index: number[] = [];
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= sides; k++) {
    const y = from + ((to - from) * i) / rows, a = (k / sides) * Math.PI * 2, { w, d, z = 0 } = at(y), c = 1 + crease(a, y), s = Math.sin(a), q = Math.cos(a);
    pos.push(Math.sign(s) * Math.abs(s) ** 0.9 * w * c, y, z + Math.sign(q) * Math.abs(q) ** 0.9 * d * c);
    if (i < rows && k < sides) { const n = i * (sides + 1) + k; index.push(n, n + 1, n + sides + 1, n + 1, n + sides + 2, n + sides + 1); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  // The seam at the back, where the first and last side meet.
  const n = g.attributes.normal;
  for (let i = 0; i <= rows; i++) { const a = i * (sides + 1), b = a + sides, v = new T.Vector3().fromBufferAttribute(n, a).add(new T.Vector3().fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
const steps = (list: [number, number, number][]) => (y: number) => { // eases from one [height, width, depth] to the next
  const i = Math.max(0, Math.min(list.length - 2, list.findIndex((q) => q[0] > y) - 1 < 0 ? (y >= list.at(-1)![0] ? list.length - 2 : 0) : list.findIndex((q) => q[0] > y) - 1)), [a, b] = [list[i], list[i + 1]], k = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))), e = k * k * (3 - 2 * k) * 0.5 + k * 0.5;
  return { w: a[1] + (b[1] - a[1]) * e, d: a[2] + (b[2] - a[2]) * e };
};
const TRUNK = steps([[-0.08, 0.165, 0.125], [0.06, 0.186, 0.152], [0.17, 0.192, 0.162], [0.3, 0.19, 0.148], [0.4, 0.186, 0.124], [0.47, 0.16, 0.1], [0.525, 0.085, 0.078]]);
/** The front of his jacket at a spot on it. */
const front = (x: number, y: number) => { const { w, d } = TRUNK(y); return d * Math.max(0, 1 - Math.min(1, Math.abs(x) / w) ** 2.2) ** 0.5; };

/** Old leather over the folds of the sculpted sleeves: it shines where it is rubbed, and it is dark where it never is. In front it is open, over a shirt, with a brass zip on each side. */
function leather(hex: number): T.MeshStandardNodeMaterial {
  const m = new T.MeshStandardNodeMaterial(), p = positionGeometry, { normal, open } = creases(), wear = patches(vec2(p.x.add(p.z), p.y).mul(2.3)), grain = patches(vec2(p.x.sub(p.z), p.y).mul(13)), fine = patches(vec2(p.x.add(p.z.mul(0.7)), p.y).mul(47)), ndv = normalView.dot(positionViewDirection).clamp(0, 1);
  const gap = p.y.sub(1.13).max(0).mul(0.23).add(0.01), off = p.x.abs().sub(gap), fore = smoothstep(-0.02, -0.05, p.z), rib = p.x.mul(420).sin().mul(0.05).add(0.95), under = smoothstep(0.001, -0.001, off).mul(fore), zip = smoothstep(-0.011, -0.009, off).mul(under), rubbed = smoothstep(0.52, 0.78, wear.mul(0.8).add(grain.mul(0.2)));
  m.colorNode = Fn(() => {
    const hide = mix(color(hex).mul(grain.mul(0.2).add(wear.mul(0.25)).add(0.62)), color(0xa8683a), rubbed.mul(0.3)).mul(open.mul(0.75).add(0.25));
    return mix(hide, mix(color(0xc9c4b4).mul(rib), color(0xb98a35).mul(p.y.mul(900).sin().mul(0.25).add(0.8)), zip), under);
  })();
  m.roughnessNode = mix(mix(float(0.5), float(0.34), rubbed).add(fine.sub(0.5).mul(0.22)).add(ndv.oneMinus().mul(0.08)), float(0.9), under.mul(zip.oneMinus())); m.metalnessNode = zip.mul(0.8); m.aoNode = open; m.normalNode = normal;
  return m;
}
const cloth = (hex: number, rough = 0.9, metal = 0) => new T.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });

/** What he does with himself. Hands are where their wrists are in the cabin, where the fingers point and where the palm looks. */
export interface Pose {
  lean: number; turn: number; roll: number; lift: number;
  nod: number; look: number; tilt: number;
  /** 0 wide open, 1 shut. */ lids: number; /** -1 cross, 1 surprised. */ brows: number; jaw: number; smile: number;
  eyes: [number, number]; /** 1 with his sunglasses down. */ shades: number; mask: number;
  right: V3; rightFingers: V3; rightPalm: V3; left: V3; leftFingers: V3; leftPalm: V3; gripRight: number; gripLeft: number;
}
export const blend = (a: Pose, b: Pose, k: number): void => {
  for (const key of Object.keys(a) as (keyof Pose)[]) {
    const from = a[key], to = b[key];
    if (Array.isArray(from)) from.forEach((v, i) => { from[i] = v + ((to as number[])[i] - v) * k; });
    else (a as unknown as Record<string, number>)[key] = from + ((to as number) - from) * k;
  }
};

export class Pilot {
  readonly body = new T.Group();
  readonly chest = new T.Group();
  readonly head = new T.Group();
  private neck = new T.Group();
  private face: T.Mesh;
  private brows: T.Group[] = [];
  private lip: T.Group = new T.Group();
  private shades = new T.Group();
  private mask: T.Mesh;
  private arms: { side: number; upper: T.Group; fore: T.Group; wrist: T.Group; hand: T.Mesh }[] = [];
  private jacket: T.SkinnedMesh;

  constructor() {
    const { chest, head, neck, body } = this, add = (o: T.Object3D, g: T.BufferGeometry, m: T.Material) => { const q = new T.Mesh(g, m); q.castShadow = q.receiveShadow = true; o.add(q); return q; };
    const bare = flesh(SKIN), hair = cloth(0x6b5a4c, 0.62), pale = cloth(0x94877a, 0.62), black = cloth(0x17181a, 0.55), gold = cloth(0xd9a63a, 0.32, 0.85);
    body.add(chest); chest.add(neck); neck.add(head);

    // The jacket: the crew's tunic in leather, which `fit` hangs on him.
    this.jacket = new T.SkinnedMesh(dress('jacket'), leather(0x6b3d22)); this.jacket.bindMode = 'detached'; this.jacket.bind(new T.Skeleton(Array.from({ length: BONES.length * 2 - 3 }, () => new T.Bone()), Array.from({ length: BONES.length * 2 - 3 }, () => new T.Matrix4())), new T.Matrix4()); this.jacket.castShadow = this.jacket.receiveShadow = true; this.jacket.frustumCulled = false; chest.add(this.jacket);
    add(chest, loft(-0.12, 0.05, 20, 72, (y) => ({ w: 0.166 - 0.02 * Math.max(0, (y - 0.03) / 0.02) ** 2, d: 0.134 - 0.02 * Math.max(0, (y - 0.03) / 0.02) ** 2 }), (a) => 0.014 * Math.sin(a * 70)), cloth(0x3a2417, 0.95));
    const wool = new T.MeshStandardNodeMaterial(), q = positionLocal;
    wool.colorNode = color(0xd9c39a).mul(patches(vec2(q.x.add(q.z), q.y).mul(9)).mul(0.5).add(0.62)); wool.roughnessNode = float(1); wool.metalnessNode = float(0);
    const collar = (pts: V3[], r: number) => {
      const path = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), g = new T.TubeGeometry(path, 90, r, 22), p = g.attributes.position, n = g.attributes.normal, r2 = new Rng(5);
      const soft = Array.from({ length: 5 }, () => [90 + r2.next() * 170, 90 + r2.next() * 170, 90 + r2.next() * 170, r2.next() * 6]);
      for (let i = 0; i < p.count; i++) { let k = 0; for (const [a, b, c, d] of soft) k += Math.sin(p.getX(i) * a + d) * Math.sin(p.getY(i) * b + d * 2) * Math.sin(p.getZ(i) * c + d); const end = Math.min(1, Math.min(Math.floor(i / 23), 90 - Math.floor(i / 23)) / 7 + 0.35); p.setXYZ(i, p.getX(i) + n.getX(i) * (k * 0.0042 - r * (1 - end)), p.getY(i) + n.getY(i) * (k * 0.0042 - r * (1 - end)), p.getZ(i) + n.getZ(i) * (k * 0.0042 - r * (1 - end))); }
      g.computeVertexNormals();
      return g;
    };
    add(chest, collar([[-0.062, 0.33, 0.152], [-0.104, 0.42, 0.122], [-0.108, 0.5, 0.05], [-0.06, 0.545, -0.045], [0.06, 0.545, -0.045], [0.108, 0.5, 0.05], [0.104, 0.42, 0.122], [0.062, 0.33, 0.152]], 0.034), wool);
    // The harness, the name and the wings.
    const strap = (s: number, wide: number, lift: number) => { const pos: number[] = [], idx: number[] = []; for (let i = 0; i <= 24; i++) { const y = 0.1 + (i / 24) * 0.37, x = s * (0.03 + (i / 24) ** 0.8 * 0.118); for (const e of [-1, 1]) { const px = x + (e * wide) / 2; pos.push(px, y, front(px, y) + lift + 0.004); } if (i < 24) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; };
    const web = cloth(0x202224, 0.9), stripe = cloth(0xd8a51e, 0.75); web.side = stripe.side = T.DoubleSide;
    for (const s of [-1, 1]) { add(chest, strap(s, 0.036, 0.02), web); add(chest, strap(s, 0.007, 0.0225), stripe); }
    add(chest, join([new T.CylinderGeometry(0.034, 0.036, 0.016, 28).rotateX(Math.PI / 2).translate(0, 0.095, front(0, 0.095) + 0.024)]), cloth(0x9aa0a4, 0.35, 0.9));
    add(chest, join([new T.CylinderGeometry(0.02, 0.02, 0.01, 20).rotateX(Math.PI / 2).translate(0, 0.095, front(0, 0.095) + 0.034)]), cloth(0xb5301e, 0.5));
    const patch = new T.Group(), plate = add(patch, new T.BoxGeometry(0.104, 0.034, 0.004), cloth(0x1c2d4a, 0.9)); plate.castShadow = false;
    const name = stencil('FRANK', 0.32, 0.1, '#f0e4bf'); name.scale.setScalar(0.29); name.position.z = 0.0028; patch.add(name);
    patch.position.set(0.122, 0.305, front(0.122, 0.305) + 0.026); patch.rotation.set(-0.12, 0.6, 0); chest.add(patch);
    const wing = (s: number) => new T.Shape([[0, 0.004], [0.012, 0.008], [0.042, 0.009], [0.036, 0.003], [0.027, -0.001], [0.018, -0.004], [0, -0.006]].map(([x, y]) => new T.Vector2(x * s, y)));
    const badge = () => join([...[-1, 1].map((s) => new T.ExtrudeGeometry(wing(s), { depth: 0.003, bevelEnabled: false })), new T.CylinderGeometry(0.008, 0.008, 0.005, 5).rotateX(Math.PI / 2).translate(0, 0.001, 0.002)]);
    gold.side = T.DoubleSide;
    const pin = add(chest, badge(), gold); pin.position.set(-0.122, 0.305, front(0.122, 0.305) + 0.026); pin.rotation.set(-0.12, -0.6, 0); pin.scale.setScalar(1.25);

    head.scale.setScalar(HEAD);
    const own = headShape(7, false, true).clone(); own.deleteAttribute('skinIndex'); own.deleteAttribute('skinWeight');
    this.face = add(head, own, complexion()); this.face.userData = { skin: new T.Color(SKIN), hair: new T.Color(0x5e4e42), iris: new T.Color(0x4d7f9c), stubble: 0.75, gaze: new T.Vector2(), soot: 0 };
    this.face.scale.setScalar(0.86); this.face.rotation.y = Math.PI; this.face.position.y = -0.09;
    for (const s of [-1, 1]) {
      const brow = new T.Group(), r = new Rng(12 + s), locks: T.BufferGeometry[] = [];
      for (let i = 0; i < 16; i++) { const k = i / 15, x = s * (-0.018 + k * 0.042); locks.push(lock([x - s * 0.006, 0.0008 * r.next() - 0.002, 0.001], [x + s * 0.004, 0.004 + 0.003 * Math.sin(k * 3) + r.next() * 0.002, 0.004], [x + s * 0.013, 0.0015 - k * 0.004 + r.next() * 0.002, -0.001 - k * 0.003], 0.0028, 0.0012)); }
      add(brow, join(locks), hair); brow.position.set(s * BROW.x, BROW.y, BROW.z); head.add(brow); this.brows.push(brow);
    }
    // A mustache with a life of its own.
    const r = new Rng(31), dark: T.BufferGeometry[] = [], light: T.BufferGeometry[] = [];
    for (const s of [-1, 1]) for (let i = 0; i < 46; i++) {
      const u = r.next(), v = r.next(), far = 0.03 + u * 0.026, y = -0.0375 - v * 0.008;
      (r.next() < 0.3 ? light : dark).push(lock([s * (0.001 + u * 0.012), y + 0.003, 0.0985 + v * 0.004 - u * 0.002], [s * (0.01 + far * 0.55), y - 0.007 - v * 0.004, 0.1035 - u * 0.006], [s * (0.018 + far), y - 0.0075 - v * 0.004 + u * u * 0.014, 0.086 - u * 0.019], 0.0036, 0.0013));
    }
    add(this.lip, join(dark), hair); add(this.lip, join(light), pale); head.add(this.lip);
    // Hair at the sides, under the cap.
    const sides: T.BufferGeometry[] = [];
    for (const s of [-1, 1]) for (let i = 0; i < 40; i++) { const k = 0.3 + 0.7 * r.next(), z = 0.034 - k * 0.1, x = s * (0.074 + 0.004 * Math.sin((1 - k) * 3)), top = 0.05 - r.next() * 0.02, low = (k < 0.25 ? -0.02 : k < 0.45 ? 0.022 : -0.042) - r.next() * 0.008; sides.push(lock([x, top, z], [x * 1.045, (top + low) / 2, z - 0.002], [x * (k > 0.5 ? 0.93 : 0.985), low, z - 0.008], 0.0052, 0.0025)); }
    add(head, join(sides), hair);

    // The cap, pushed back a little, and a headset over it.
    const cap = new T.Group(), felt = cloth(0x3f4a57, 0.88), oval = (r0: number, r1: number, h: number, y: number) => new T.CylinderGeometry(r1, r0, h, 44).scale(0.87, 1, 1.05).translate(0, y, 0);
    add(cap, oval(0.0965, 0.0985, 0.026, 0), black); add(cap, oval(0.0992, 0.0992, 0.005, 0.0105), gold);
    const crown = new T.LatheGeometry([[0.0975, 0.012], [0.112, 0.03], [0.121, 0.044], [0.1205, 0.05], [0.112, 0.055], [0.06, 0.0585], [0, 0.057]].map(([a, b]) => new T.Vector2(a, b)), 48).scale(0.87, 1, 1.05), cv = crown.attributes.position;
    for (let i = 0; i < cv.count; i++) { const k = Math.max(0, (cv.getY(i) - 0.02) / 0.04); cv.setY(i, cv.getY(i) + cv.getZ(i) * 0.17 * k); }
    crown.computeVertexNormals(); add(cap, crown, felt); felt.side = T.DoubleSide;
    const peakAt = (a: number, out: number): V3 => { const l = 0.099 + out * 0.05 * Math.cos(a) ** 0.6; return [Math.sin(a) * l * 0.87, -0.01 - out * 0.021 * Math.cos(a) - out * out * 0.004, Math.cos(a) * l * 1.05]; };
    const vis: number[] = [], vi: number[] = [];
    for (let i = 0; i <= 30; i++) for (let k = 0; k <= 6; k++) { vis.push(...peakAt((i / 30 - 0.5) * 2.5, k / 6)); if (i < 30 && k < 6) { const n = i * 7 + k; vi.push(n, n + 1, n + 7, n + 1, n + 8, n + 7); } }
    const visor = new T.BufferGeometry(); visor.setAttribute('position', new T.Float32BufferAttribute(vis, 3)); visor.setIndex(vi); visor.computeVertexNormals();
    const shiny = cloth(0x101113, 0.16, 0.1); shiny.side = T.DoubleSide; add(cap, visor, shiny);
    const crest = add(cap, badge(), cloth(0xc08f2e, 0.62, 0.5)); (crest.material as T.Material).side = T.DoubleSide; crest.position.set(0, 0.031, 0.119); crest.rotation.x = -0.28; crest.scale.setScalar(0.95);
    cap.position.set(0, 0.073, 0.0); cap.rotation.x = -0.13; head.add(cap);
    const set = new T.Group();
    add(set, new T.TorusGeometry(0.098, 0.0055, 10, 40, Math.PI).scale(1, 1.38, 1).translate(0, 0.004, -0.014), black);
    for (const s of [-1, 1]) { add(set, new T.CylinderGeometry(0.029, 0.031, 0.022, 26).rotateZ(Math.PI / 2).translate(s * 0.095, -0.001, -0.006), black); add(set, new T.CylinderGeometry(0.018, 0.018, 0.005, 24).rotateZ(Math.PI / 2).translate(s * 0.108, -0.001, -0.006), stripe); }
    add(set, new T.TubeGeometry(new T.CatmullRomCurve3([[-0.1, -0.02, 0.008], [-0.092, -0.058, 0.055], [-0.058, -0.074, 0.098], [-0.036, -0.071, 0.111]].map((v) => new T.Vector3(...(v as V3)))), 24, 0.0026, 8), black); add(set, ball(0.0085, [-0.032, -0.069, 0.112], [1.25, 0.9, 0.9], 14), black);
    head.add(set);

    // Sunglasses, for when anybody is looking.
    const lens = (s: number) => { const l = new T.Shape(); l.moveTo(s * 0.006, 0.012); l.bezierCurveTo(s * 0.02, 0.0165, s * 0.044, 0.0165, s * 0.0545, 0.01); l.bezierCurveTo(s * 0.058, -0.008, s * 0.046, -0.022, s * 0.032, -0.0225); l.bezierCurveTo(s * 0.018, -0.0225, s * 0.008, -0.008, s * 0.006, 0.012); return l; };
    const glass = new T.MeshPhysicalMaterial({ color: 0x0c0d10, roughness: 0.06, metalness: 0.75, clearcoat: 1, side: T.DoubleSide }), wrap = (g: T.BufferGeometry) => { const v = g.attributes.position; for (let i = 0; i < v.count; i++) v.setZ(i, v.getZ(i) - v.getX(i) ** 2 * 6.5); g.computeVertexNormals(); return g; };
    for (const s of [-1, 1]) {
      add(this.shades, wrap(new T.ShapeGeometry(lens(s), 24)), glass);
      add(this.shades, new T.TubeGeometry(new T.CatmullRomCurve3(lens(s).getSpacedPoints(40).map((v) => new T.Vector3(v.x, v.y, 0.0005 - v.x ** 2 * 6.5)), true), 80, 0.0014, 6), gold);
      add(this.shades, new T.TubeGeometry(new T.LineCurve3(new T.Vector3(s * 0.0545, 0.009, -0.019), new T.Vector3(s * 0.082, 0.006, -0.085)), 4, 0.0014, 6), gold);
    }
    add(this.shades, new T.TubeGeometry(new T.QuadraticBezierCurve3(new T.Vector3(-0.007, 0.0115, 0), new T.Vector3(0, 0.0135, 0.004), new T.Vector3(0.007, 0.0115, 0)), 8, 0.0014, 6), gold);
    head.add(this.shades);
    // A sleep mask with somebody else's eyes on it.
    const k = document.createElement('canvas'); k.width = 512; k.height = 160; const g = k.getContext('2d')!;
    g.fillStyle = '#23366b'; g.fillRect(0, 0, 512, 160); g.strokeStyle = '#f0c851'; g.lineWidth = 7; g.strokeRect(5, 5, 502, 150); g.lineWidth = 9; g.lineCap = 'round'; g.strokeStyle = '#f6efdc';
    for (const x of [150, 362]) { g.beginPath(); g.arc(x, 52, 50, 0.45, Math.PI - 0.45); g.stroke(); for (const a of [0.62, 1.08, 1.57, 2.06, 2.52]) { g.beginPath(); g.moveTo(x + Math.cos(a) * 52, 52 + Math.sin(a) * 52); g.lineTo(x + Math.cos(a) * 74, 52 + Math.sin(a) * 74); g.stroke(); } }
    const print = new T.CanvasTexture(k); print.colorSpace = T.SRGBColorSpace;
    this.mask = add(head, new T.CylinderGeometry(0.093, 0.093, 0.044, 40, 1, true, -0.95, 1.9).scale(0.83, 1, 1.1), new T.MeshStandardMaterial({ map: print, roughness: 0.42, side: T.DoubleSide }));

    // Arms and hands.
    for (const side of [-1, 1]) {
      const upper = new T.Group(), fore = new T.Group(), wrist = new T.Group();
      add(fore, loft(-FORE - 0.004, -FORE + 0.05, 8, 60, (y) => ({ w: 0.0345 + 0.004 * Math.min(1, (y + FORE) * 24), d: 0.0335 + 0.004 * Math.min(1, (y + FORE) * 24) }), (a) => 0.035 * Math.sin(a * 24)), cloth(0x3a2417, 0.95));
      wrist.position.y = -FORE; fore.add(wrist);
      const hand = add(wrist, bareHand(side > 0), bare); hand.scale.setScalar(0.85);
      chest.add(upper, fore);
      this.arms.push({ side, upper, fore, wrist, hand });
    }
    neck.position.set(0, 0.565, 0.012); head.position.set(0, 0.112, 0.012);
  }

  /** Puts him in a pose. `t` keeps him breathing. */
  pose(p: Pose, t: number): void {
    const { chest, neck, head } = this, breath = Math.sin(t * 1.9);
    chest.rotation.set(p.lean, p.turn, p.roll); chest.position.y = p.lift + breath * 0.0022;
    neck.rotation.set(p.nod * 0.35, p.look * 0.35, p.tilt * 0.4); head.rotation.set(p.nod * 0.65, p.look * 0.65, p.tilt * 0.6);
    // Blinks, every few seconds.
    const wink = t % 3.7 < 0.13 || (t + 1.3) % 5.9 < 0.12 ? 1 : 0, shut = Math.max(p.lids, wink);
    const face = this.face.morphTargetInfluences!; face[0] = p.jaw * 0.85; face[1] = 0.15 + Math.max(0, p.brows) * 0.85; face[2] = Math.max(0, -p.brows) * 0.8; face[3] = Math.min(1, shut * 1.6); face[4] = 0.4 + Math.max(0, p.smile) * 0.6;
    (this.face.userData.gaze as T.Vector2).set(p.eyes[0], p.eyes[1]);
    this.brows.forEach((b, i) => { const s = i ? 1 : -1; b.position.y = BROW.y + (p.brows > 0 ? 0.0085 : 0.006) * p.brows - shut * 0.0015; b.rotation.z = s * (p.brows < 0 ? -p.brows * 0.32 : -p.brows * 0.1); });
    this.lip.scale.set(1 + p.smile * 0.1, 1 - p.smile * 0.06, 1); this.lip.position.y = p.jaw * 0.0025 + p.smile * 0.002; this.lip.rotation.z = Math.sin(t * 2.3) * 0.012;
    const d = p.shades;
    this.shades.position.set(0, 0.0125 + (1 - d) * 0.077, 0.106 + (1 - d) * 0.012); this.shades.rotation.x = -0.04 - (1 - d) * 0.62;
    this.mask.visible = p.mask > 0.03; this.mask.position.set(0, 0.0105 + (1 - p.mask) * 0.06, 0.004); this.mask.scale.setScalar(0.9 + 0.1 * p.mask);
    chest.updateWorldMatrix(true, false);
    this.reach(this.arms[0], p.right, p.rightFingers, p.rightPalm, p.gripRight); this.reach(this.arms[1], p.left, p.leftFingers, p.leftPalm, p.gripLeft);
    this.fit();
  }

  /** Bends one arm so that its wrist is where it should be. */
  private reach(a: Pilot['arms'][0], to: V3, fingers: V3, palm: V3, grip: number): void {
    const s = new T.Vector3(a.side * SHOULDER.x, SHOULDER.y - 0.03, 0), w = this.chest.worldToLocal(new T.Vector3(...to)), d = w.clone().sub(s), far = Math.min(UPPER + FORE - 0.004, Math.max(0.1, d.length()));
    d.normalize(); w.copy(s).addScaledVector(d, far);
    const along = (UPPER ** 2 - FORE ** 2 + far ** 2) / (2 * far), out = Math.sqrt(Math.max(0, UPPER ** 2 - along ** 2));
    const pole = new T.Vector3(a.side * 0.75, -1, -0.25), side = pole.addScaledVector(d, -pole.dot(d)).normalize(), e = s.clone().addScaledVector(d, along).addScaledVector(side, out);
    const point = (g: T.Group, from: T.Vector3, at: T.Vector3) => { // its own -y runs along the bone, and +z faces away from the elbow
      const y = from.clone().sub(at).normalize(), z = side.clone().negate().addScaledVector(y, side.dot(y)).normalize(), x = new T.Vector3().crossVectors(y, z);
      g.position.copy(from); g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
    };
    point(a.upper, s, e); point(a.fore, e, w);
    const back = this.chest.getWorldQuaternion(new T.Quaternion()).invert(), y = new T.Vector3(...fingers).normalize().negate().applyQuaternion(back), z = new T.Vector3(...palm).applyQuaternion(back);
    z.addScaledVector(y, -z.dot(y)).normalize();
    a.wrist.quaternion.copy(a.fore.quaternion).invert().multiply(new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3().crossVectors(y, z), y, z)));
    a.hand.morphTargetInfluences![0] = grip;
  }

  /** The jacket follows. It was sculpted for the crew, who face the other way and are built a little differently, so its bones stretch it. */
  private fit(): void {
    const { bones } = this.jacket.skeleton, right = BONES.length - 3, rest = new T.Matrix4(), size = new T.Vector3(), about = new T.Quaternion(), half = new T.Quaternion(), rose = SHOULDER.y - 0.03;
    const lay = (k: number, to: T.Vector3, q: T.Quaternion, s: [number, number, number], from: T.Vector3, out: number) => { rest.compose(from, about.setFromAxisAngle(Z, out), ONE).invert(); bones[k].matrixWorld.compose(to, q, size.set(...s)).multiply(rest); };
    for (let k = 0; k < 3; k++) lay(k, new T.Vector3(0, rose, 0), TURN, [0.9, 1.16, 1], new T.Vector3(0, 1.4, 0), 0);
    this.arms.forEach((a, i) => {
      const s = i ? -1 : 1, base = 3 + i * right, from = new T.Vector3(s * 0.245, 1.4, 0), bend = from.clone().add(new T.Vector3(0, -0.28, 0).applyAxisAngle(Z, s * SCULPTED.arm)), top = a.upper.quaternion.clone().multiply(TURN), low = a.fore.quaternion.clone().multiply(TURN), at = (n: (typeof BONES)[number]) => base + BONES.indexOf(n) - 3;
      lay(at('sh'), a.upper.position, half.copy(TURN).slerp(top, 0.5), [0.93, 1, 0.97], from, (s * SCULPTED.arm) / 2); lay(at('top'), a.upper.position, top, [0.96, UPPER / 0.28, 0.96], from, s * SCULPTED.arm);
      lay(at('elb'), a.fore.position, half.copy(top).slerp(low, 0.5), [0.96, 1.05, 0.96], bend, s * SCULPTED.arm); for (const n of ['low', 'pro', 'wrist'] as const) lay(at(n), a.fore.position, low, [0.94, FORE / 0.212, 0.94], bend, s * SCULPTED.arm);
    });
  }
}
