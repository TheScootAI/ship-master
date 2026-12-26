import * as T from 'three/webgpu';
import { Fn, color, float, mix, positionLocal, smoothstep, vec2 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../game/rng';
import { patches, stencil } from './gear';

// Frank, who flies Pelican-1. In meters, facing you (toward +z), sitting with his hips at zero.

type V3 = [number, number, number];
const SKIN = new T.Color(0xc98a68), FLUSH = new T.Color(0xc0604a), SHADOW = new T.Color(0x8d7468);
const HEAD = 1.27; // a big head reads better on a small screen
const SHOULDER = { x: 0.185, y: 0.475 }, UPPER = 0.265, FORE = 0.245;
const ball = (r: number, [x, y, z]: V3, [a, b, c]: V3 = [1, 1, 1], n = 24) => new T.SphereGeometry(r, n, Math.round(n * 0.7)).scale(a, b, c).translate(x, y, z);
const bump = (x: number, y: number, [ax, ay]: [number, number], [sx, sy]: [number, number]) => Math.exp(-(((x - ax) / sx) ** 2) - ((y - ay) / sy) ** 2);
const join = (g: T.BufferGeometry[]) => mergeGeometries(g.map((q) => { const f = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(f.attributes)) if (k !== 'position' && k !== 'normal') f.deleteAttribute(k); return f; }))!;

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

function leather(hex: number, opened = false): T.MeshStandardNodeMaterial {
  const m = new T.MeshStandardNodeMaterial(), p = positionLocal, wear = patches(vec2(p.x.add(p.z), p.y).mul(3.1)), grain = patches(vec2(p.x.sub(p.z), p.y).mul(17));
  m.colorNode = Fn(() => {
    const hide = color(hex).mul(wear.mul(0.42).add(grain.mul(0.2)).add(0.6));
    if (!opened) return hide;
    // Open at the neck: a shirt, and a brass zip on each side of it.
    const gap = p.y.sub(0.16).max(0).mul(0.23).add(0.01), off = p.x.abs().sub(gap), fore = smoothstep(0.02, 0.05, p.z), rib = p.x.mul(420).sin().mul(0.05).add(0.95);
    return mix(hide, mix(color(0xc9c4b4).mul(rib), color(0xb98a35), smoothstep(-0.011, -0.009, off)), smoothstep(0.001, -0.001, off).mul(fore));
  })();
  m.roughnessNode = float(0.72).sub(wear.mul(0.2)).add(grain.mul(0.08)); m.metalnessNode = float(0);
  return m;
}
const cloth = (hex: number, rough = 0.9, metal = 0) => new T.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });

/** A hand that hangs down from its wrist, with the palm toward +z. `curl` closes the fingers. */
function hand(side: number, curl: number, thumb = curl): T.BufferGeometry {
  const parts: T.BufferGeometry[] = [ball(0.03, [0, -0.012, 0], [0.95, 0.8, 0.72], 16), ball(0.04, [0, -0.052, 0.002], [1.02, 1.1, 0.48], 20), ball(0.022, [-side * 0.026, -0.036, 0.012], [1, 1.35, 0.9], 14)];
  const m = new T.Matrix4(), finger = (x: number, y: number, long: number, r: number, bend: number, splay: number, z = 0.002) => {
    const at = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, 0, splay)), new T.Vector3(1, 1, 1));
    for (const [k, part] of [0.44, 0.32, 0.26].entries()) {
      const l = long * part;
      at.multiply(m.makeRotationX(-bend * [0.75, 1.15, 0.8][k]));
      parts.push(new T.CapsuleGeometry(r * (1 - k * 0.08), l, 5, 10).translate(0, -l / 2, 0).applyMatrix4(at));
      at.multiply(m.makeTranslation(0, -l, 0));
    }
  };
  [-0.029, -0.0098, 0.0098, 0.028].forEach((x, i) => finger(x * side, -0.088 + Math.abs(i - 1.4) * 0.004, [0.068, 0.078, 0.073, 0.058][i], 0.0105 - i * 0.0004, curl * (1.42 - i * 0.02), side * (i - 1.5) * -0.05 * (1 - curl)));
  // The thumb comes around from the inside.
  const from = new T.Vector3(-side * 0.034, -0.03, 0.012), mid = from.clone().add(new T.Vector3(-side * 0.026 * (1 - thumb * 0.5), -0.03, 0.012 + thumb * 0.016)), tip = mid.clone().add(new T.Vector3(side * thumb * 0.026, -0.026, 0.004 + thumb * 0.014));
  for (const [a, b, r] of [[from, mid, 0.0135], [mid, tip, 0.0118]] as const) { const d = b.clone().sub(a), g = new T.CapsuleGeometry(r, d.length(), 5, 10); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize())); const c = a.clone().add(b).multiplyScalar(0.5); parts.push(g.translate(c.x, c.y, c.z)); }
  return join(parts);
}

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
  private lids: { up: T.Mesh; low: T.Mesh }[] = [];
  private balls: T.Group[] = [];
  private brows: T.Group[] = [];
  private jaw = new T.Group();
  private lip: T.Group = new T.Group();
  private shades = new T.Group();
  private mask: T.Mesh;
  private arms: { side: number; upper: T.Group; fore: T.Group; wrist: T.Group; open: T.Mesh; shut: T.Mesh }[] = [];

  constructor() {
    const { chest, head, neck, body } = this, add = (o: T.Object3D, g: T.BufferGeometry, m: T.Material) => { const q = new T.Mesh(g, m); q.castShadow = q.receiveShadow = true; o.add(q); return q; };
    const hide = leather(0x6b3d22), skin = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.56 }), bare = cloth(0xc58565, 0.56), hair = cloth(0x6b5a4c, 0.62), pale = cloth(0x94877a, 0.62), black = cloth(0x17181a, 0.55), gold = cloth(0xd9a63a, 0.32, 0.85);
    body.add(chest); chest.add(neck); neck.add(head);

    // The jacket, creased where it bends.
    add(chest, loft(-0.08, 0.525, 46, 72, TRUNK, (a, y) => 0.016 * Math.sin(y * 62 + Math.sin(a * 2) * 2.6) * Math.exp(-((y - 0.1) ** 2) * 70) + 0.012 * Math.sin(a * 5 + y * 31) * Math.sin(y * 17)), leather(0x6b3d22, true));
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
    for (const s of [-1, 1]) { add(chest, strap(s, 0.036, 0.004), web); add(chest, strap(s, 0.007, 0.0065), stripe); }
    add(chest, join([new T.CylinderGeometry(0.034, 0.036, 0.016, 28).rotateX(Math.PI / 2).translate(0, 0.095, front(0, 0.095) + 0.012)]), cloth(0x9aa0a4, 0.35, 0.9));
    add(chest, join([new T.CylinderGeometry(0.02, 0.02, 0.01, 20).rotateX(Math.PI / 2).translate(0, 0.095, front(0, 0.095) + 0.022)]), cloth(0xb5301e, 0.5));
    const patch = new T.Group(), plate = add(patch, new T.BoxGeometry(0.104, 0.034, 0.004), cloth(0x1c2d4a, 0.9)); plate.castShadow = false;
    const name = stencil('FRANK', 0.32, 0.1, '#f0e4bf'); name.scale.setScalar(0.29); name.position.z = 0.0028; patch.add(name);
    patch.position.set(0.122, 0.305, front(0.122, 0.305) + 0.013); patch.rotation.set(-0.12, 0.6, 0); chest.add(patch);
    const wing = (s: number) => new T.Shape([[0, 0.004], [0.012, 0.008], [0.042, 0.009], [0.036, 0.003], [0.027, -0.001], [0.018, -0.004], [0, -0.006]].map(([x, y]) => new T.Vector2(x * s, y)));
    const badge = () => join([...[-1, 1].map((s) => new T.ExtrudeGeometry(wing(s), { depth: 0.003, bevelEnabled: false })), new T.CylinderGeometry(0.008, 0.008, 0.005, 5).rotateX(Math.PI / 2).translate(0, 0.001, 0.002)]);
    gold.side = T.DoubleSide;
    const pin = add(chest, badge(), gold); pin.position.set(-0.122, 0.305, front(0.122, 0.305) + 0.012); pin.rotation.set(-0.12, -0.6, 0); pin.scale.setScalar(1.25);

    // The head: one ball, pushed and pulled into a face.
    const face = new T.SphereGeometry(1, 96, 72), p = face.attributes.position, tone = new Float32Array(p.count * 3), c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), fore = Math.max(0, z), down = Math.max(0, -y), ax = Math.abs(x);
      let w = 0.0765 * (1 - 0.2 * Math.max(0, down - 0.25) ** 1.3 - 0.05 * Math.max(0, y)), d = 0.092, h = 0.112;
      let out = 0;
      out -= 0.0115 * bump(ax, y, [0.4, 0.1], [0.2, 0.13]) * fore; // sockets
      out += 0.0062 * bump(ax, y, [0.36, 0.33], [0.32, 0.1]) * fore; // brow
      out += 0.0075 * bump(ax, y, [0.62, -0.13], [0.24, 0.2]) * fore; // cheeks
      out += 0.004 * bump(x, y, [0, -0.38], [0.36, 0.14]) * fore; // under the nose
      out += 0.0105 * bump(x, y, [0, -0.78], [0.3, 0.17]) * Math.max(0, z + 0.25); // chin
      out += 0.006 * bump(ax, y, [0.62, -0.62], [0.24, 0.25]); // jaw
      out -= 0.003 * bump(x, y, [0, -0.6], [0.4, 0.07]) * fore;
      if (z < 0) d = 0.1;
      p.setXYZ(i, x * (w + out * 0.6), y * h, z * (d + out) + 0.004 * down * fore);
      const red = 0.55 * bump(ax, y, [0.52, -0.18], [0.24, 0.17]) * fore, beard = 0.4 * Math.max(0, Math.min(1, (-y - 0.3) * 3.2)) * (0.45 + 0.55 * Math.max(0, z + 0.3)), deep = 0.2 * bump(ax, y, [0.4, 0.06], [0.2, 0.12]) * fore;
      c.copy(SKIN).lerp(FLUSH, red).lerp(SHADOW, Math.min(0.34, beard)).multiplyScalar(1 - deep); tone.set([c.r, c.g, c.b], i * 3);
    }
    face.setAttribute('color', new T.BufferAttribute(tone, 3)); face.computeVertexNormals();
    head.scale.setScalar(HEAD);
    add(head, face, skin);
    // Nose, ears and neck.
    const tinted = (g: T.BufferGeometry, mix: (y: number) => number) => { const v = g.attributes.position, t = new Float32Array(v.count * 3); for (let i = 0; i < v.count; i++) { c.copy(SKIN).lerp(FLUSH, mix(v.getY(i))); t.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new T.BufferAttribute(t, 3)); return g; };
    const nose = join([ball(0.0155, [0, -0.02, 0.1], [1, 0.92, 1.05]), ball(0.0095, [-0.0125, -0.0235, 0.0945], [1, 0.9, 1.15], 16), ball(0.0095, [0.0125, -0.0235, 0.0945], [1, 0.9, 1.15], 16), new T.CapsuleGeometry(0.0088, 0.032, 8, 16).scale(1, 1, 1.05).rotateX(-0.36).translate(0, 0.004, 0.0915)]);
    add(head, tinted(nose, (y) => 0.5 * Math.max(0, Math.min(1, (0.012 - y) * 30))), skin);
    for (const s of [-1, 1]) add(head, tinted(join([new T.TorusGeometry(0.0155, 0.0048, 10, 22).scale(0.75, 1.2, 1).rotateY(s * 1.15).translate(s * 0.0805, 0.002, -0.002), ball(0.0125, [s * 0.078, -0.002, 0.001], [0.5, 1.2, 0.9], 14)]), () => 0.3), skin);
    add(neck, loft(-0.12, 0.04, 8, 28, (y) => ({ w: 0.066 + (y < -0.05 ? 0.01 : 0), d: 0.066, z: -0.01 })), bare);
    // Eyes. Tired, but kind.
    const white = cloth(0xe9e3da, 0.22), iris = cloth(0x4d7f9c, 0.25), pupil = cloth(0x070809, 0.1), lid = cloth(0xb97a5c, 0.6), lash = cloth(0x241812, 0.8), fold = cloth(0x8a5440, 0.8);
    for (const s of [-1, 1]) {
      const eye = new T.Group(), look = new T.Group();
      eye.position.set(s * 0.0305, 0.0105, 0.0715);
      add(look, new T.SphereGeometry(0.0145, 24, 18), white); add(look, new T.SphereGeometry(0.0147, 24, 8, 0, 6.2832, 0, 0.5).rotateX(Math.PI / 2), iris); add(look, new T.SphereGeometry(0.0149, 20, 6, 0, 6.2832, 0, 0.24).rotateX(Math.PI / 2), pupil);
      eye.add(look); this.balls.push(look);
      const up = add(eye, new T.SphereGeometry(0.0161, 26, 12, 0, 6.2832, 0, Math.PI / 2).scale(1.06, 1, 1), lid), low = add(eye, new T.SphereGeometry(0.0157, 26, 12, 0, 6.2832, Math.PI / 2, Math.PI / 2).scale(1.06, 1, 1), lid);
      // A lash line along the edge, and the fold above it.
      const rim = (r: number, y: number, thick: number) => new T.TorusGeometry(r, thick, 7, 26, Math.PI * 0.92).rotateX(Math.PI / 2).rotateY(-0.04 * Math.PI).scale(1.06, 1, 1).translate(0, y, 0);
      for (const [g, m] of [[rim(0.0163, 0.0003, 0.00115), lash], [rim(0.0129, 0.0101, 0.0007), fold]] as const) { const q = new T.Mesh(g, m); up.add(q); }
      this.lids.push({ up, low }); head.add(eye);
      const brow = new T.Group(), r = new Rng(12 + s), locks: T.BufferGeometry[] = [];
      for (let i = 0; i < 16; i++) { const k = i / 15, x = s * (-0.018 + k * 0.042); locks.push(lock([x - s * 0.006, 0.0008 * r.next() - 0.002, 0.001], [x + s * 0.004, 0.004 + 0.003 * Math.sin(k * 3) + r.next() * 0.002, 0.004], [x + s * 0.013, 0.0015 - k * 0.004 + r.next() * 0.002, -0.001 - k * 0.003], 0.0028, 0.0012)); }
      add(brow, join(locks), hair); brow.position.set(s * 0.0315, 0.0335, 0.0865); head.add(brow); this.brows.push(brow);
    }
    // A mustache with a life of its own.
    const r = new Rng(31), dark: T.BufferGeometry[] = [], light: T.BufferGeometry[] = [];
    for (const s of [-1, 1]) for (let i = 0; i < 46; i++) {
      const u = r.next(), v = r.next(), far = 0.03 + u * 0.026, y = -0.0375 - v * 0.008;
      (r.next() < 0.3 ? light : dark).push(lock([s * (0.001 + u * 0.012), y + 0.003, 0.0985 + v * 0.004 - u * 0.002], [s * (0.01 + far * 0.55), y - 0.007 - v * 0.004, 0.1035 - u * 0.006], [s * (0.018 + far), y - 0.0075 - v * 0.004 + u * u * 0.014, 0.086 - u * 0.019], 0.0036, 0.0013));
    }
    add(this.lip, join(dark), hair); add(this.lip, join(light), pale); head.add(this.lip);
    // The mouth is under there somewhere.
    const gap = ball(0.0175, [0, 0, 0], [1.25, 0.7, 0.35], 28), gv = gap.attributes.position;
    for (let i = 0; i < gv.count; i++) if (gv.getY(i) > 0) gv.setY(i, gv.getY(i) * 0.3 + (gv.getX(i) / 0.022) ** 2 * 0.003); // flat on top, like a grin
    gap.computeVertexNormals(); add(this.jaw, gap, cloth(0x3a1412, 0.7)); add(this.jaw, ball(0.0145, [0, 0.0008, 0.0018], [1.2, 0.16, 0.36], 20), cloth(0xf2ece0, 0.3)); add(this.jaw, ball(0.0105, [0, -0.0085, 0.0008], [1.05, 0.34, 0.45], 18), cloth(0xa8483f, 0.6)); this.jaw.position.set(0, -0.0565, 0.0875);
    const lower = add(head, ball(0.0135, [0, 0, 0], [1.35, 0.42, 0.55], 18), cloth(0xb0644f, 0.5)); lower.position.set(0, -0.063, 0.0905); this.jaw.userData.lower = lower;
    head.add(this.jaw);
    // Hair at the sides, under the cap.
    const sides: T.BufferGeometry[] = [];
    for (const s of [-1, 1]) for (let i = 0; i < 40; i++) { const k = r.next(), z = 0.034 - k * 0.1, x = s * (0.074 + 0.004 * Math.sin((1 - k) * 3)), top = 0.05 - r.next() * 0.02, low = (k < 0.25 ? -0.02 : k < 0.45 ? 0.022 : -0.042) - r.next() * 0.008; sides.push(lock([x, top, z], [x * 1.045, (top + low) / 2, z - 0.002], [x * (k > 0.5 ? 0.93 : 0.985), low, z - 0.008], 0.0052, 0.0025)); }
    add(head, join(sides), hair);
    add(head, ball(0.1, [0, 0.012, -0.016], [0.8, 0.98, 0.92]), hair); // the back of it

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
      add(chest, ball(0.069, [side * SHOULDER.x, SHOULDER.y - 0.035, 0], [0.95, 1.05, 0.98]), hide);
      const wrinkle = (deep: number) => (a: number, y: number) => deep * Math.sin(y * 74 + Math.sin(a + side) * 1.9) + deep * 0.6 * Math.sin(y * 39 - a * 2);
      add(upper, loft(-UPPER - 0.012, 0.03, 34, 26, steps([[-UPPER - 0.02, 0.047, 0.05], [-0.16, 0.055, 0.057], [-0.05, 0.063, 0.063], [0.03, 0.05, 0.05]]), wrinkle(0.05)), hide);
      add(upper, ball(0.05, [0, -UPPER, 0], [0.98, 1, 1.02]), hide);
      add(fore, loft(-FORE + 0.035, 0.012, 32, 26, steps([[-FORE + 0.03, 0.038, 0.037], [-0.13, 0.046, 0.045], [-0.03, 0.05, 0.051], [0.012, 0.046, 0.047]]), wrinkle(0.045)), hide);
      add(fore, loft(-FORE + 0.004, -FORE + 0.042, 6, 24, () => ({ w: 0.036, d: 0.034 }), (a) => 0.03 * Math.sin(a * 24)), cloth(0x3a2417, 0.95));
      wrist.position.y = -FORE; fore.add(wrist);
      const open = add(wrist, hand(-side, 0.3, 0.25), bare), shut = add(wrist, hand(-side, 1, 0.95), bare);
      chest.add(upper, fore);
      this.arms.push({ side, upper, fore, wrist, open, shut });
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
    for (const { up, low } of this.lids) { up.rotation.x = -0.62 + shut * 1.02; low.rotation.x = 0.42 - shut * 0.34 - p.smile * 0.16; }
    for (const b of this.balls) b.rotation.set(-p.eyes[1], p.eyes[0], 0);
    this.brows.forEach((b, i) => { const s = i ? 1 : -1; b.position.y = 0.0335 + p.brows * 0.0065; b.rotation.z = s * (p.brows < 0 ? -p.brows * 0.32 : -p.brows * 0.1); });
    this.jaw.scale.set(1 - p.jaw * 0.15 + p.smile * 0.25, 0.25 + p.jaw * 1.35, 1); this.jaw.position.y = -0.0545 - p.jaw * 0.008;
    (this.jaw.userData.lower as T.Mesh).position.y = -0.0605 - p.jaw * 0.0155;
    this.lip.scale.set(1 + p.smile * 0.1, 1 - p.smile * 0.06, 1); this.lip.position.y = p.jaw * 0.0025 + p.smile * 0.002; this.lip.rotation.z = Math.sin(t * 2.3) * 0.012;
    const d = p.shades;
    this.shades.position.set(0, 0.0125 + (1 - d) * 0.077, 0.106 + (1 - d) * 0.012); this.shades.rotation.x = -0.04 - (1 - d) * 0.62;
    this.mask.visible = p.mask > 0.03; this.mask.position.set(0, 0.0105 + (1 - p.mask) * 0.06, 0.004); this.mask.scale.setScalar(0.9 + 0.1 * p.mask);
    chest.updateWorldMatrix(true, false);
    this.reach(this.arms[0], p.right, p.rightFingers, p.rightPalm, p.gripRight); this.reach(this.arms[1], p.left, p.leftFingers, p.leftPalm, p.gripLeft);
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
    a.open.visible = grip < 0.5; a.shut.visible = !a.open.visible;
  }
}
