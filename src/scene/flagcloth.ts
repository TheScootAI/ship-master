import * as T from 'three/webgpu';
import { Fn, abs, attribute, cross, float, fwidth, instanceColor, mix, normalLocal, positionGeometry, positionLocal, positionViewDirection, normalView, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { FLAG, PIECES, STITCHES, ZOOM, lengthOf, type SewRun, type Stitch } from '../game/sew';
import emblemUrl from '../textures/flag-emblem.webp';
import { embossed } from './contact';
import { patches } from './gear';
import { picture } from './picture';

// The One True Flag, on the table and on its pole. Everything on it (the cloth, the thread, the chalk and the tape) is made lying flat, in the
// meters of the flag, and one and the same function in the shader puts it where it is: over the edges of the table, or into the wind.

type F = T.Node<'float'>; type V2 = T.Node<'vec2'>; type V3 = T.Node<'vec3'>;
/** The table: how high it is and how far it goes from the needle, which is at x = z = 0. */
export const TABLE = { top: 0.92, side: 0.74, far: 0.6, near: 0.66 };
export const POLE = { x: -1.12, z: -2.1, mid: 2.72, high: 3.72 };
/** What the emblem's picture covers, in meters of the flag. */
const MAP = { x: 0.5585, y: -0.7011, size: 1.4022, reach: 0.02377 };
const NAVY = new T.Color(0x1b2e4a), BONE = new T.Color(0xe9e4d6), GOLD = new T.Color(0xe6cf12);

/** One tile of plain weave: how high each thread lies. */
function weave(): T.CanvasTexture {
  const N = 128, K = 8, c = document.createElement('canvas'), g = c.getContext('2d')!, d = g.createImageData(c.width = N, c.height = N), P = N / K;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = Math.floor(x / P), j = Math.floor(y / P), u = ((x + 0.5) / P) % 1, v = ((y + 0.5) / P) % 1, over = (i + j) % 2, h = (over ? Math.sin(u * Math.PI) * (0.55 + 0.45 * Math.sin(v * Math.PI)) : Math.sin(v * Math.PI) * (0.55 + 0.45 * Math.sin(u * Math.PI))), n = 60 + 170 * h + 14 * Math.sin(i * 5.1 + j * 9.7);
    d.data.set([n, n, n, 255], (y * N + x) * 4);
  }
  g.putImageData(d, 0, 0);
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
}

export class FlagCloth {
  readonly group = new T.Group();
  /** Where the needle is on it, which way that lies, how far it is up on its pole, and the wind. */
  private needle = uniform(new T.Vector2()); private turn = uniform(new T.Vector2(1, 0)); private up = uniform(0); private wind = uniform(0); private rise = uniform(0); private zoom = uniform(1);
  /** How far its upper corner hangs down, and for each piece whether it lies there and how crooked. Stars, laurels, globe. */
  private sag = uniform(0); private on = uniform(new T.Vector3()); private tilt = uniform(new T.Vector3()); private lift = uniform(new T.Vector3());
  private now = uniform(0); private gone = uniform(0);
  private line: T.Mesh; private thread: T.InstancedMesh; private tape: T.InstancedMesh; private sewn = 0; private lastOf: Stitch | null = null;
  private map = picture(emblemUrl, MEAN);
  private pose = { x: 0, y: 0, c: 1, s: 0, zoom: 1 };

  constructor() {
    this.map.wrapS = this.map.wrapT = T.ClampToEdgeWrapping; this.map.anisotropy = 4;
    const add = <M extends T.Mesh>(m: M): M => { m.frustumCulled = false; m.receiveShadow = true; this.group.add(m); return m; };
    add(new T.Mesh(new T.PlaneGeometry(FLAG.long, FLAG.high, 150, 90).translate(FLAG.long / 2, 0, 0), this.cloth()));
    this.line = add(new T.Mesh(ribbon(), this.chalk())); this.line.renderOrder = 2;
    this.thread = add(new T.InstancedMesh(new T.CapsuleGeometry(0.5, 1, 3, 8).rotateZ(Math.PI / 2), this.yarn(), STITCHES)); this.thread.count = 0; this.thread.setColorAt(0, new T.Color(1, 1, 1));
    this.tape = add(new T.InstancedMesh(new T.PlaneGeometry(1, 1, 10, 1), this.sticky(), 13)); this.tape.count = 0; this.tape.renderOrder = 3;
  }

  /** From the flat flag to the room. */
  private place = (p: V3): V3 => {
    const { needle, turn, up, wind } = this, d = p.xy.sub(needle).mul(this.zoom), x = d.x.mul(turn.y).sub(d.y.mul(turn.x)), z = d.x.mul(turn.x).add(d.y.mul(turn.y)).negate(), far = d.length();
    const crease = p.x.mul(8.1).add(p.y.mul(5.3)).sin().mul(p.y.mul(6.7).sub(p.x.mul(3.1)).sin()).mul(0.007).add(p.x.mul(17).sub(p.y.mul(11)).sin().mul(0.0022)).mul(smoothstep(0.06, 0.34, far)).add(smoothstep(0.06, 0.34, far).mul(0.006));
    const R = 0.05, fold = (v: F, edge: F | number) => { const over = v.abs().sub(edge).max(0), a = over.div(R).min(Math.PI / 2); return { to: v.sign().mul(v.abs().min(edge as never).add(a.sin().mul(R))), down: a.cos().oneMinus().mul(R).add(over.sub((R * Math.PI) / 2).max(0)) }; };
    const X = fold(x as never, TABLE.side), Z = fold(z as never, z.lessThan(0).select(float(TABLE.far), float(TABLE.near)) as never), down = X.down.add(Z.down), hang = smoothstep(0.02, 0.4, down).mul(0.028);
    const table = vec3(X.to.add(z.mul(9).sin().mul(hang)), float(TABLE.top + 0.004).add(crease).add(p.z).sub(down).max(0.03), Z.to.add(x.mul(9).sin().mul(hang)));
    // On the pole: it is held on the left, and the waves get larger the further they run.
    const run = p.x.mul(3.6).sub(wind.mul(3.1)), out = smoothstep(0, 1.2, p.x), high = p.y.div(FLAG.high).add(0.5);
    const air = vec3(float(POLE.x).add(p.x.mul(0.945)), float(POLE.mid).add(p.y).sub(p.x.mul(p.x).mul(0.022)).add(run.mul(0.8).sin().mul(0.028).mul(out)).sub(this.sag.mul(high).mul(p.x.mul(-2.6).exp()).mul(0.5)).add(this.rise), float(POLE.z + 0.03).add(run.add(p.y.mul(1.1)).sin().mul(0.21).add(run.mul(1.9).sub(p.y.mul(2.3)).sin().mul(0.075)).mul(out)).add(p.z));
    const k = smoothstep(0, 1, up.sub(p.x.mul(0.08)).div(0.8)); // the pole's side goes first
    return mix(table, air.add(vec3(0, k.mul(k.oneMinus()).mul(2.6), k.mul(k.oneMinus()).mul(2.6))), k) as unknown as V3;
  };
  /** Which way something points there. Good enough for thread. */
  private toward = (n: V3): V3 => { const { turn, up } = this; return mix(vec3(n.x.mul(turn.y).sub(n.y.mul(turn.x)), n.z, n.x.mul(turn.x).add(n.y.mul(turn.y)).negate()), n, up).normalize() as unknown as V3; };

  private cloth(): T.Material {
    const m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, metalness: 0 }), flat = positionGeometry, tile = weave();
    m.positionNode = Fn(() => {
      const p = vec3(flat.xy, 0), here = this.place(p as never).toVar(), e = 0.012;
      normalLocal.assign(cross(this.place(p.add(vec3(e, 0, 0)) as never).sub(here), this.place(p.add(vec3(0, e, 0)) as never).sub(here)).normalize());
      return here;
    })() as never;
    const q = flat.xy as unknown as V2, thread = texture(tile, q.div(0.034)).r, px = MAP.reach * (255 / 254);
    /** How far inside a piece this is, in meters. A piece that hangs crooked is looked up as if the flag were turned the other way. */
    const inside = (channel: 'r' | 'g' | 'b', tilt: F, lift: F, pin: [number, number]): F => {
      const d = q.sub(vec2(...pin)), c = tilt.cos(), s = tilt.sin(), r = vec2(d.x.mul(c).add(d.y.mul(s)), d.y.mul(c).sub(d.x.mul(s))).mul(lift.mul(0.1).oneMinus()).add(vec2(...pin));
      return texture(this.map, r.sub(vec2(MAP.x, MAP.y)).div(MAP.size))[channel].mul(2).sub(1).mul(px) as unknown as F;
    };
    const { on, tilt, lift } = this;
    const stars = inside('b', tilt.x as never, lift.x as never, [1.283, -0.64]).toVar(), leaves = inside('g', tilt.y as never, lift.y as never, [0.78, 0.05]).toVar(), globe = inside('r', tilt.z as never, lift.z as never, [1.0, 0.37]).toVar();
    const cut = (d: F, there: F) => { const w = fwidth(d).max(0.0006); return smoothstep(w.negate(), w, d).mul(there); }, a = cut(stars, on.x as never), b = cut(leaves, on.y as never), c = cut(globe, on.z as never);
    const under = (d: F, there: F, l: F) => smoothstep(-0.014, 0.002, d).mul(there).mul(l.mul(0.4).add(0.34)); // the shade a piece throws on the cloth around it
    const sleeve = smoothstep(0.172, 0.169, q.x), trim = smoothstep(0.0055, 0.004, abs(q.x.sub(0.175))), hem = smoothstep(0.018, 0.014, abs(q.y).negate().add(FLAG.high / 2).min(q.x.negate().add(FLAG.long)));
    m.colorNode = Fn(() => {
      const worn = patches(q.mul(0.9)).mul(0.2).add(patches(q.mul(3.7).add(0.3)).mul(0.1)).add(0.84), dye = vec3(NAVY.r, NAVY.g, NAVY.b), bone = vec3(BONE.r, BONE.g, BONE.b), gold = vec3(GOLD.r, GOLD.g, GOLD.b);
      const base = mix(mix(dye.mul(hem.mul(0.22).oneMinus()), dye.mul(0.5), sleeve), gold.mul(0.62), trim).mul(under(stars, on.x as never, lift.x as never).max(under(leaves, on.y as never, lift.y as never)).max(under(globe, on.z as never, lift.z as never)).oneMinus());
      const all = mix(mix(mix(base, gold, b), bone, c), bone, a), sheen = normalView.dot(positionViewDirection).abs().oneMinus().max(0).pow(3).mul(0.4).add(1);
      return all.mul(worn).mul(thread.mul(0.5).add(0.7)).mul(sheen);
    })();
    m.roughnessNode = float(0.9).sub(b.mul(0.22)).sub(c.max(a).mul(0.08));
    const edge = (d: F, there: F) => smoothstep(0, 0.007, d).mul(there);
    m.normalNode = embossed(thread.mul(0.12).add(edge(stars, on.x as never).max(edge(leaves, on.y as never)).max(edge(globe, on.z as never))).add(smoothstep(0.18, 0.168, q.x).mul(0.8)).add(hem.mul(0.4)) as never, 0.006);
    return m;
  }

  /** Draws the chalk lines of this run: they wind differently every time. */
  mark(run: SewRun): void {
    const g = this.line.geometry, at = g.attributes.position as T.BufferAttribute;
    PIECES.forEach((_, seam) => { for (let i = 0; i < DOTS; i++) {
      const s = (lengthOf(seam) * i) / (DOTS - 1), slope = (run.way(s + 0.004, seam) - run.way(s - 0.004, seam)) / 0.008, w = HALF / Math.hypot(1, slope);
      for (const side of [-1, 1]) { const p = run.spot(seam, s - slope * w * side * +(i > 0 && i < DOTS - 1 && seam !== 1), run.way(s, seam) + w * side); at.setXYZ((seam * DOTS + i) * 2 + +(side > 0), p.x, p.y, 0.0032); }
    } });
    at.needsUpdate = true;
  }
  private chalk(): T.Material {
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide }), mark = attribute<'vec3'>('mark', 'vec3'), along = mark.x, across = abs(mark.y);
    m.positionNode = this.place(positionGeometry as never) as never;
    const dash = smoothstep(0.36, 0.3, abs(along.div(0.034).fract().sub(0.5))), core = smoothstep(0.66, 0.5, across), dust = patches(vec2(along.mul(9), mark.y.mul(0.2))).mul(0.3).add(0.7);
    m.colorNode = mix(vec3(1, 0.96, 0.9), vec3(1.25, 0.1, 0.03), core); m.opacityNode = dash.mul(smoothstep(1, 0.86, across)).mul(core.mul(0.35).add(0.65)).mul(dust).mul(smoothstep(0.5, 0.4, abs(mark.z.sub(this.now)))).mul(smoothstep(0, 0.03, along.sub(this.gone))).mul(this.up.mul(8).oneMinus().clamp(0, 1));
    return m;
  }
  private yarn(): T.Material {
    const m = new T.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0 }), p = positionGeometry;
    m.positionNode = Fn(() => { const to = this.place(positionLocal as never), n = this.toward(normalLocal as never); normalLocal.assign(n); return to; })() as never;
    m.colorNode = (instanceColor as unknown as V3).mul(p.x.mul(9).add(p.y.mul(5)).mul(2).sin().mul(0.14).add(0.9)) as never; // twisted
    return m;
  }
  private sticky(): T.Material {
    const m = new T.MeshStandardNodeMaterial({ roughness: 0.5, side: T.DoubleSide, transparent: true }), p = positionGeometry;
    m.positionNode = Fn(() => { normalLocal.assign(this.toward(vec3(0, 0, 1) as never)); return this.place(positionLocal as never); })() as never;
    m.colorNode = vec3(0.62, 0.46, 0.22).mul(patches(p.xy.mul(vec2(0.7, 0.2)) as never).mul(0.3).add(0.8)); m.opacityNode = smoothstep(0.5, 0.485, abs(p.x).add(p.y.mul(40).sin().mul(0.006))).mul(0.94);
    return m;
  }

  /** Lays the flag so that this spot of it is under the needle. */
  lay(at: { x: number; y: number; a: number; zoom: number }, seam: number, gone: number, up: number, wind: number, rise: number): void {
    const c = Math.cos(at.a), s = Math.sin(at.a); this.pose = { x: at.x, y: at.y, c, s, zoom: at.zoom }; this.zoom.value = at.zoom;
    this.needle.value.set(at.x, at.y); this.turn.value.set(c, s); this.now.value = seam; this.gone.value = gone; this.up.value = up; this.wind.value = wind; this.rise.value = rise;
  }
  /** For one of the three pieces: 0 stars, 1 laurels, 2 globe. `lift` 1 is still in the air. */
  piece(i: 0 | 1 | 2, on: number, lift: number, tilt: number): void { this.on.value.setComponent(i, on); this.lift.value.setComponent(i, lift); this.tilt.value.setComponent(i, tilt); }
  droop(k: number): void { this.sag.value = k; }
  /** Where a spot of the flag is on the table, and whether it lies flat there. */
  spot(x: number, y: number): { x: number; z: number; flat: boolean } {
    const { pose: q } = this, dx = (x - q.x) * q.zoom, dy = (y - q.y) * q.zoom, X = dx * q.s - dy * q.c, z = -(dx * q.c + dy * q.s); return { x: X, z, flat: Math.abs(X) < TABLE.side - 0.05 && z > -TABLE.far + 0.03 && z < TABLE.near - 0.05 };
  }
  /** The thread, stitch by stitch: only the new ones. */
  stitch(all: readonly Stitch[]): void {
    if (all.length < this.sewn) { this.sewn = 0; this.lastOf = null; }
    const { thread } = this, m = new T.Matrix4(), q = new T.Quaternion(), z = new T.Vector3(0, 0, 1), fresh = this.sewn < all.length;
    for (; this.sewn < Math.min(all.length, STITCHES); this.sewn++) {
      const p = all[this.sewn], z1 = ZOOM[p.seam], o = this.lastOf?.seam === p.seam ? this.lastOf : { x: p.x - (Math.cos(p.a) * 0.018) / z1, y: p.y - (Math.sin(p.a) * 0.018) / z1 }, long = Math.hypot(p.x - o.x, p.y - o.y), fat = 0.0068 / z1 ** 0.8; this.lastOf = p;
      thread.setMatrixAt(this.sewn, m.compose(new T.Vector3((p.x + o.x) / 2, (p.y + o.y) / 2, 0.0035), q.setFromAxisAngle(z, Math.atan2(p.y - o.y, p.x - o.x)), new T.Vector3(Math.max(0.3 * long, long - 0.005 / z1) / 2, fat, fat)));
      thread.setColorAt(this.sewn, THREADS[p.seam]);
    }
    thread.count = Math.min(all.length, STITCHES); if (fresh) { thread.instanceMatrix.needsUpdate = true; thread.instanceColor!.needsUpdate = true; }
  }
  /** Strips of tape over what nobody got around to: [x, y, turn] each. */
  stick(strips: readonly (readonly [number, number, number])[]): void {
    const m = new T.Matrix4(), q = new T.Quaternion(), z = new T.Vector3(0, 0, 1);
    strips.forEach(([x, y, a], i) => this.tape.setMatrixAt(i, m.compose(new T.Vector3(x, y, 0.006), q.setFromAxisAngle(z, a), new T.Vector3(0.2, 0.05, 1))));
    if (this.tape.count !== strips.length) { this.tape.count = strips.length; this.tape.instanceMatrix.needsUpdate = true; }
  }
  showEverything(): void { this.thread.count = 1; this.tape.count = 1; }
}
const DOTS = 151, HALF = 0.0075; // of a chalk line: how many spots (one of them on every corner), and half of its width in meters
/** All four chalk lines in one shape, without their places. Only the one that is being sewn shows. */
function ribbon(): T.BufferGeometry {
  const mark: number[] = [], index: number[] = [];
  PIECES.forEach((_, seam) => { for (let i = 0; i < DOTS; i++) { const n = mark.length / 3; for (const s of [-1, 1]) mark.push((lengthOf(seam) * i) / (DOTS - 1), s, seam); if (i) index.push(n - 2, n, n - 1, n - 1, n, n + 1); } });
  const g = new T.BufferGeometry(), n = mark.length; g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(n), 3)); g.setAttribute('normal', new T.Float32BufferAttribute(mark.map((_, i) => +(i % 3 === 2)), 3)); g.setAttribute('mark', new T.Float32BufferAttribute(mark, 3)); g.setIndex(index); return g;
}
const THREADS = [0xf0b428, 0x24508f, 0xf4f1e6, 0x24508f].map((c) => new T.Color(c));
const MEAN: [number, number, number] = [51, 14, 3];
