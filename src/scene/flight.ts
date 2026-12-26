import * as T from 'three/webgpu';
import { Fn, float, mx_noise_float, smoothstep, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOMBS, FALL, type EagleRun } from '../game/eagle';
import { HeavyRun } from '../game/heavy';
import { burnt, paint } from './daylight';
import { smooth } from './planet';

const HIGH = 40; // meters up
const CLEAR = 30; // kept over any ground higher than the valley floor
const SCALE = 0.62;
const BANK = 0.95; // radians over at full stick
const PITCH = [-0.36, -0.52]; // the camera looks down more as the beacon gets close
const RED = new T.Color(1.9, 0.16, 0.08), PALE = new T.Color(0.95, 0.95, 0.85), READY = new T.Color(1.9, 1.5, 0.2);

type Place = (x: number, y: number, up: number) => T.Vector3;
/** Outline points, right side first: [across, along]. */
type Outline = [number, number][];

const heat = (g: T.BufferGeometry, temp: number): T.BufferGeometry => {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  flat.computeVertexNormals(); // hard edges, like folded metal
  flat.setAttribute('temp', new T.BufferAttribute(new Float32Array(flat.attributes.position.count).fill(temp), 1));
  return flat;
};
/** A flat plate cut to an outline. */
const slab = (points: Outline, thick: number, temp: number) =>
  heat(new T.ExtrudeGeometry(new T.Shape(points.map(([x, z]) => new T.Vector2(x, z))), { depth: thick, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, thick / 2, 0), temp);
/** A hull through eight-sided slices: [along, half width, top, bottom]. */
function loft(slices: [number, number, number, number][], temp: number, shift = 0): T.BufferGeometry {
  const ring = ([z, w, top, low]: [number, number, number, number]) => {
    const mid = (top + low) / 2, h = (top - low) / 2;
    return [[0.5, 1], [1, 0.25], [1, -0.3], [0.6, -1], [-0.6, -1], [-1, -0.3], [-1, 0.25], [-0.5, 1]].map(([x, y]) => [shift + x * w, mid + y * h, z]);
  };
  const out: number[] = [], rings = slices.map(ring);
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < 8; k++) {
    const a = rings[i][k], b = rings[i][(k + 1) % 8], c = rings[i + 1][k], d = rings[i + 1][(k + 1) % 8];
    out.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(out), 3));
  g.setAttribute('uv', new T.BufferAttribute(new Float32Array((out.length / 3) * 2), 2));
  return heat(g, temp);
}
const mirror = (points: Outline): Outline => points.map(([x, z]) => [-x, z]);

/** Eagle-1's jet: broad cranked wings, two engines, two leaning tails. Nose to -z, in meters. */
function jet(): T.BufferGeometry {
  const wing: Outline = [[0.8, -2.6], [2.5, -0.5], [6.2, 2], [6.5, 3.1], [5.2, 3.3], [2.6, 2.7], [0.8, 3]];
  const flap: Outline = [[2.7, 2.15], [5.1, 2.7], [5.1, 3.2], [2.7, 2.65]], stripe: Outline = [[4.1, 0.75], [4.7, 1.15], [4.7, 2.95], [4.1, 2.85]];
  const tip: Outline = [[5.9, 1.95], [6.25, 2.1], [6.45, 3.05], [6.05, 3.1]], back: Outline = [[1.5, 3.9], [3.7, 5.2], [3.8, 6], [1.5, 5.7]];
  const parts = [
    loft([[-7.2, 0.06, -0.02, -0.12], [-5.8, 0.42, 0.28, -0.34], [-3.6, 0.8, 0.72, -0.55], [-1, 1.05, 0.95, -0.62], [2.4, 1.1, 0.8, -0.55], [5, 0.7, 0.5, -0.3]], 0.56),
    loft([[-5, 0.12, 0.4, 0.2], [-4, 0.42, 1.02, 0.4], [-2.6, 0.46, 1.3, 0.6], [-0.9, 0.2, 1, 0.7]], 0.22), // canopy
    loft([[-0.8, 0.13, 1.06, 0.8], [2, 0.13, 1.16, 0.7], [4.6, 0.08, 0.7, 0.4]], 0.9), // spine
  ];
  for (const s of [1, -1]) {
    const side = (o: Outline) => (s > 0 ? o : mirror(o));
    parts.push(
      slab(side(wing), 0.2, 0.44), slab(side(flap), 0.27, 0.33), slab(side(stripe), 0.24, 0.92), slab(side(tip), 0.34, 0.95), slab(side(back), 0.16, 0.48),
      loft([[-1.9, 0.42, 0.52, -0.34], [0, 0.6, 0.72, -0.5], [3.4, 0.64, 0.7, -0.5], [5.3, 0.5, 0.52, -0.36]], 0.62, s * 1.42), // engine
      loft([[-1.95, 0.32, 0.42, -0.24], [-1.9, 0.32, 0.42, -0.24]], 0.12, s * 1.42),
      heat(new T.CylinderGeometry(0.52, 0.47, 0.55, 14, 1, true).rotateX(Math.PI / 2).translate(s * 1.42, 0.08, 5.5), 0.34), // nozzle: a cool rim around a hot throat
      heat(new T.CircleGeometry(0.42, 14).translate(s * 1.42, 0.08, 5.45), 1.55),
      heat(new T.ExtrudeGeometry(new T.Shape([[2.6, 0], [4.6, 2.5], [5.7, 2.6], [5.5, 0]].map(([z, y]) => new T.Vector2(z, y))), { depth: 0.14, bevelEnabled: false })
        .rotateY(-Math.PI / 2).translate(0.07, 0, 0).rotateZ(-s * 0.36).translate(s * 1.75, 0.5, 0), 0.7), // tail
    );
  }
  return mergeGeometries(parts)!;
}

/** Its outline from above, right half, nose to tail. */
const SHADOW: Outline = [[0, -7.2], [0.42, -5.8], [0.8, -3.6], [1.1, -2.4], [2.5, -0.5], [6.2, 2], [6.5, 3.1], [5.2, 3.3], [2.6, 2.9], [2.1, 3.8], [3.7, 5.2], [3.8, 6], [1.9, 5.8], [0, 5.2]];

const bomb = () => mergeGeometries([
  heat(new T.CapsuleGeometry(0.3, 1.7, 3, 8).rotateX(Math.PI / 2), 0.4),
  heat(new T.SphereGeometry(0.24, 8, 6).translate(0, 0, -0.98), 1.5), // the fuse
  ...[0, 1].map((k) => heat(new T.BoxGeometry(1.05, 0.06, 0.5).rotateZ(Math.PI / 4 + (k * Math.PI) / 2).translate(0, 0, 1.1), 0.5)),
])!;

/** The 500kg: as long as a car, with a blunt nose, yellow bands and four fins that spring open. The nose is at the front, the middle at zero. */
const bigBomb = () => mergeGeometries([
  loft([[-2.5, 0.08, 0.08, -0.08], [-2.3, 0.3, 0.3, -0.3], [-1.7, 0.52, 0.52, -0.52], [-0.9, 0.62, 0.62, -0.62]], 0.4),
  loft([[-0.9, 0.63, 0.63, -0.63], [-0.55, 0.63, 0.63, -0.63]], 0.95),
  loft([[-0.55, 0.62, 0.62, -0.62], [0.75, 0.6, 0.6, -0.6]], 0.44),
  loft([[0.75, 0.61, 0.61, -0.61], [0.95, 0.58, 0.58, -0.58]], 0.95),
  loft([[0.95, 0.57, 0.57, -0.57], [2.1, 0.3, 0.3, -0.3], [2.5, 0.26, 0.26, -0.26]], 0.36),
])!;
/** One fin, hinged where it meets the tail. */
const fin = () => slab([[0, 0], [1.05, 0.55], [1.05, 1.15], [0, 1]], 0.09, 0.5);

/** Everything only the Eagle run needs: the jet, its bombs, the beacon, the sight on the ground, and the camera behind it all. */
export class Flight {
  readonly group = new T.Group();
  private jet = new T.Group();
  private shadow: T.Mesh;
  private flames: T.Mesh[] = [];
  private bombs: T.Mesh[];
  private big = new T.Group();
  private fins: T.Mesh[] = [];
  private vapor: T.Mesh[] = []; // white lines off the wing tips
  private burn = 0; // how far the burners are lit
  private cut = false; // looking back at it from in front of the jet
  private drift = new T.Vector3();
  private beam: T.Mesh;
  private light: T.Mesh;
  private rings: T.Mesh[];
  private sight = new T.Group();
  private sightMat: T.MeshBasicMaterial;
  private frame: T.Mesh;
  private ticks: T.Mesh[];
  private run: EagleRun | null = null;
  private yaw = 0;
  private lift = 0; // extra height to get over hills and mountains
  private released = HIGH;
  private at = new T.Vector3();
  private look = new T.Euler(0, 0, 0, 'YXZ');
  private from = new T.Vector3(); // the camera when the bombs went

  constructor(glow: T.Texture) {
    const adding = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false } as const;
    const shape = jet();
    const skin = new T.MeshBasicNodeMaterial({ transparent: true, side: T.DoubleSide }); // drawn after the marks on the ground, so it covers them
    skin.fragmentNode = vec4(paint(), 1);
    const casing = new T.MeshBasicNodeMaterial();
    casing.fragmentNode = vec4(paint(), 1);
    const hull = new T.Mesh(shape, skin);
    this.jet.add(hull);
    const flame = new T.MeshBasicNodeMaterial({ ...adding, side: T.DoubleSide });
    flame.colorNode = Fn(() => { // hot at the nozzle, thinning out behind, with the bright knots of a jet exhaust
      const back = uv().y.oneMinus(), off = uv().x.sub(0.5).abs().mul(2), wide = back.mul(0.5).add(0.32);
      const body = float(1).sub(smoothstep(0, 1, off.div(wide))).mul(back.oneMinus().pow(2.6)), knots = back.mul(34).sub(time.mul(3)).sin().mul(0.22).add(0.9);
      return vec3(2.6, 0.95, 0.28).mul(body).mul(knots).add(vec3(2, 1.8, 1.5).mul(body.pow(5))).mul(mx_noise_float(vec2(time.mul(22), back.mul(3))).mul(0.25).add(1));
    })();
    const plume = new T.PlaneGeometry(1.5, 7).translate(0, -3.5, 0).rotateX(-Math.PI / 2); // uv.y 1 at the nozzle
    for (const x of [1.42, -1.42]) for (const roll of [0, Math.PI / 2]) {
      const f = new T.Mesh(plume, flame);
      f.position.set(x, 0.08, 5.5); f.rotation.z = roll;
      this.flames.push(f);
      this.jet.add(f);
    }
    const mist = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide });
    mist.fragmentNode = Fn(() => {
      const back = uv().y.oneMinus(), off = uv().x.sub(0.5).abs().mul(2);
      return vec4(vec3(1.15, 1.1, 1.05), float(1).sub(smoothstep(0.1, 1, off)).mul(back.oneMinus().pow(1.7)).mul(smoothstep(0, 0.03, back)).mul(0.6));
    })();
    const line = new T.PlaneGeometry(0.55, 34).translate(0, -17, 0).rotateX(-Math.PI / 2);
    for (const x of [6.3, -6.3]) for (const roll of [0, Math.PI / 2]) {
      const v = new T.Mesh(line, mist);
      v.position.set(x, 0, 3.4); v.rotation.z = roll; v.renderOrder = 10; v.visible = false;
      this.vapor.push(v);
      this.jet.add(v);
    }
    this.jet.scale.setScalar(SCALE);
    // Its shadow, with the soft edge a shadow has from this high up.
    const c = document.createElement('canvas'), g = c.getContext('2d')!, N = 128, k = N / 18;
    c.width = c.height = N;
    g.shadowColor = '#000'; g.shadowBlur = 7; g.shadowOffsetX = 1000; // drawn off to the side, so only the blur lands on the picture
    g.beginPath();
    [...SHADOW, ...mirror(SHADOW).reverse()].forEach(([x, z], i) => { if (i) g.lineTo(x * k + N / 2 - 1000, z * k + N / 2); else g.moveTo(x * k + N / 2 - 1000, z * k + N / 2); });
    g.fill();
    const dark = new T.MeshBasicMaterial({ color: 0x04060a, map: new T.CanvasTexture(c), transparent: true, opacity: 0.62, depthTest: false, depthWrite: false });
    this.shadow = new T.Mesh(new T.PlaneGeometry(18 * SCALE, 18 * SCALE).rotateX(-Math.PI / 2), dark);
    const one = bomb();
    this.bombs = Array.from({ length: BOMBS }, () => { const m = new T.Mesh(one, casing); m.scale.setScalar(0.85); return m; });
    const blade = fin();
    this.big.add(new T.Mesh(bigBomb(), casing), ...[0, 1, 2, 3].map((k) => {
      const hinge = new T.Group(), f = new T.Mesh(blade, casing);
      hinge.rotation.z = Math.PI / 4 + (k * Math.PI) / 2;
      f.position.set(0.24, 0, 1.4);
      hinge.add(f); this.fins.push(f);
      return hinge;
    }));

    const pillar = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide });
    pillar.fragmentNode = Fn(() => {
      const off = uv().x.sub(0.5).abs().mul(2), up = uv().y, pulse = up.mul(26).sub(time.mul(5)).sin().mul(0.16).add(0.9);
      const body = off.oneMinus().max(0); // hides the bright sky behind it, or it would wash out to pink
      return vec4(vec3(2.4, 0.07, 0.03).add(vec3(2.4, 1.1, 0.7).mul(body.pow(6))).mul(pulse), smoothstep(0, 0.55, body).mul(up.oneMinus().pow(1.1)).mul(0.95));
    })();
    this.beam = new T.Mesh(new T.PlaneGeometry(1, 190).translate(0, 95, 0), pillar);
    const pool = new T.MeshBasicNodeMaterial({ ...adding, depthTest: false });
    pool.colorNode = vec3(1, 0.05, 0.02).mul(texture(glow, uv()).a.pow(1.5));
    this.light = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pool);
    const mark = (c: T.Color, opacity = 1) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false });
    const flat = (g: T.BufferGeometry, m: T.Material) => new T.Mesh(g.rotateX(-Math.PI / 2), m);
    this.rings = [flat(new T.RingGeometry(0.9, 1, 48), mark(RED)), flat(new T.RingGeometry(0.95, 1, 48), mark(RED, 0.7))];
    this.sightMat = mark(PALE.clone());
    this.frame = new T.Mesh(new T.BufferGeometry(), this.sightMat);
    this.ticks = Array.from({ length: BOMBS }, () => flat(new T.CircleGeometry(0.55, 14), this.sightMat));
    this.sight.add(this.frame, ...this.ticks);
    this.group.add(this.jet, this.shadow, ...this.bombs, this.big, this.beam, this.light, ...this.rings, this.sight);
    this.beam.renderOrder = 5; this.light.renderOrder = 4;
    for (const o of [...this.rings, this.frame, ...this.ticks]) o.renderOrder = 6;
    hull.renderOrder = 11;
    for (const f of this.flames) f.renderOrder = 12;
    this.group.traverse((o) => { o.frustumCulled = false; });
    this.group.visible = false;
  }

  get jetAt(): T.Vector3 { return this.jet.position; }
  /** -1 is the left one. */
  wingTip(side: number): T.Vector3 { return this.onJet(side * 6.3, 0, 3); }
  /** A point on the jet, from its own axes. */
  onJet(x: number, y: number, z: number): T.Vector3 { return new T.Vector3(x, y, z).multiplyScalar(SCALE).applyEuler(this.jet.rotation).add(this.jet.position); }

  begin(run: EagleRun): void {
    this.run = run;
    this.yaw = run.plane.heading;
    this.lift = -1;
    this.burn = burnt.value = 0;
    for (const v of this.vapor) v.visible = false;
    this.cut = false;
    // The sight is the shape of what will be hit: six circles run together.
    const outline = (r: number) => { const s = new T.Shape(); s.absarc(0, run.half, r, 0, Math.PI, false); s.absarc(0, -run.half, r, Math.PI, 2 * Math.PI, false); return s; };
    const s = outline(run.radius);
    s.holes.push(new T.Path(outline(run.radius - 0.45).getPoints(24)));
    this.frame.geometry.dispose();
    this.frame.geometry = new T.ShapeGeometry(s, 24).rotateX(-Math.PI / 2);
    this.ticks.forEach((o, i) => { o.visible = i < run.count; o.position.set(0, 0, run.count > 1 ? (i / (run.count - 1) - 0.5) * run.half * 2 : 0); });
  }

  /** How high the plane is, and how far its nose is up. It climbs away when the job is done. */
  private climb(run: EagleRun, t: number): { up: number; nose: number } {
    if (run instanceof HeavyRun && run.leg !== 'home') return { up: run.up + this.lift, nose: run.nose };
    const since = Math.max(0, t - (run.droppedAt ?? (run.leg === 'home' ? run.seconds + 1.5 : t)) - 0.25);
    return { up: HIGH + this.lift + since ** 2 * 9, nose: Math.min(0.5, since * 0.45) };
  }

  update(run: EagleRun, t: number, dt: number, place: Place): void {
    // It follows the ground: over the valley that changes nothing, but nobody flies through a mountain.
    let over = 0;
    for (const ahead of [-15, 0, 25, 50, 80, 120, 170]) over = Math.max(over, place(run.plane.x + Math.sin(run.plane.heading) * ahead, run.plane.y - Math.cos(run.plane.heading) * ahead, 0).y + CLEAR - HIGH);
    this.lift = this.lift < 0 ? over : this.lift + (over - this.lift) * Math.min(1, dt * (over > this.lift ? 2.4 : 0.7));
    const { plane, mark } = run, { up, nose } = this.climb(run, t), at = place(plane.x, plane.y, 0), since = run.droppedAt === null ? -1 : t - run.droppedAt;
    at.y = up;
    this.jet.position.copy(at);
    // A good drop earns a victory roll.
    const flip = since > 1.15 && run.miss < 6 ? smooth(1.15, 2.05, since) * Math.PI * 2 : 0;
    this.jet.rotation.set(nose + 0.012 * Math.sin(t * 3.1), -plane.heading, -plane.bank * BANK - flip + 0.02 * Math.sin(t * 2.3), 'YXZ');
    const heavy = run instanceof HeavyRun ? run : null;
    if (heavy) {
      const clean = heavy.blownAt !== null && heavy.escape === 'clean', hit = heavy.caughtAt === null ? -1 : t - heavy.caughtAt, bad = heavy.escape === 'caught' ? 1 : 0.45;
      const roll = clean ? smooth(0.75, 1.65, t - heavy.blownAt!) * Math.PI * 2 : hit > 0 ? bad * (0.9 * Math.sin(hit * 13) * Math.exp(-hit * 1.3) + (bad === 1 ? hit * hit * 1.6 : 0)) : 0;
      this.jet.rotation.z = -plane.bank * BANK - roll + 0.02 * Math.sin(t * 2.3);
      if (hit > 0) this.jet.rotation.x += bad * 0.35 * Math.sin(hit * 9 + 1) * Math.exp(-hit * 1.6);
      for (const v of this.vapor) { v.visible = this.burn > 0.05 && heavy.caughtAt === null; v.scale.z = this.burn * (heavy.blownAt === null ? 1 : Math.max(0.01, 1 - (t - heavy.blownAt) * 0.7)); }
      burnt.value = hit < 0 ? 0 : Math.min(1, hit * 5) * (bad === 1 ? 1 : 0.35);
      this.burn += ((heavy.punchedAt === null ? 0 : 1) - this.burn) * Math.min(1, dt * 9);
    }
    const kick = heavy?.punchedAt != null ? Math.exp(-(t - heavy.punchedAt) * 3.5) : 0;
    for (const f of this.flames) { f.scale.z = 1 + 0.35 * Math.min(1, Math.max(0, since)) + this.burn * 1.1 + kick * 1.2 + 0.05 * Math.sin(t * 47); f.scale.x = f.scale.y = 1 + this.burn * 0.45 + kick * 0.5; }
    // Its shadow runs along the ground ahead, off the right wing. The real one would often be out of the picture.
    const s = Math.sin(plane.heading), c = Math.cos(plane.heading), sx = plane.x + s * 40 + c * 13, sy = plane.y - c * 40 + s * 13;
    this.shadow.position.copy(place(sx, sy, 0.9));
    this.shadow.rotation.set(0, -plane.heading, 0);

    this.bombs.forEach((o, i) => {
      const b = run.bombs[i];
      o.visible = !heavy && (!b || t < b.at);
      if (heavy && i) return;
      const shape = heavy ? this.big : o;
      const side = (i % 2 ? 1 : -1) * (2.3 + Math.floor(i / 2) * 1.05) * SCALE, hung = heavy ? new T.Vector3(0, -1.25, 0) : new T.Vector3(side, -0.42, 0.7);
      if (!run.release) this.released = up;
      if (!b) { shape.position.copy(hung).applyEuler(this.jet.rotation).add(at); shape.rotation.copy(this.jet.rotation); if (heavy) this.open(0); return; }
      const r = run.release!, q = Math.min(1, Math.max(0, since / (b.at - run.droppedAt!))), land = place(b.x, b.y, 0), start = place(r.x, r.y, 0);
      const go = heavy ? q - 0.45 * q * (1 - q) : q; // the big one drops back at first, out from under the jet, where you can see it
      hung.applyEuler(new T.Euler(0, -r.heading, 0)).multiplyScalar(1 - q);
      shape.position.set(start.x + (land.x - start.x) * go + hung.x, land.y + (this.released - land.y) * (1 - q * q) + hung.y, start.z + (land.z - start.z) * go + hung.z);
      shape.rotation.set(-0.95 * q, -r.heading, 0, 'YXZ');
      if (!heavy) return;
      // It goes in up to its bands and stays there, shivering, with its fins in the air.
      const stuck = Math.max(0, t - b.at), ring = 0.12 * Math.sin(stuck * 60) * Math.exp(-stuck * 7);
      shape.rotation.set(-0.2 - 1.05 * q ** 0.8 + ring, -r.heading, 0, 'YXZ');
      if (q === 1) shape.position.y += 0.9;
      this.open(smooth(0.12, 0.45, since));
    });

    this.big.visible = !!heavy && heavy.blownAt === null;

    const base = place(mark.x, mark.y, 0.5), far = base.distanceTo(this.at), gone = since > FALL ? Math.max(0, 1 - (since - FALL) * 2.5) : 1;
    this.beam.visible = this.light.visible = gone > 0;
    this.beam.position.copy(base);
    this.beam.scale.set(Math.min(9, Math.max(1.6, far / 42)) * gone, 1, 1); // never thinner than a few pixels, however far off
    this.beam.rotation.y = Math.atan2(this.at.x - base.x, this.at.z - base.z);
    this.light.position.copy(base);
    this.light.scale.setScalar((22 + 2 * Math.sin(t * 6)) * gone);
    const beat = (t * 0.8) % 1;
    this.rings.forEach((o, i) => {
      o.visible = since < 0;
      o.position.copy(base);
      const q = i ? 3 + 13 * beat : 3;
      o.scale.set(q, 1, q);
      if (i) (o.material as T.MeshBasicMaterial).opacity = 0.7 * (1 - beat);
    });

    this.sight.visible = !run.ended && since < 0.6 && run.leg !== 'home' && t > 1;
    const p = run.release ? { x: (run.bombs[0].x + run.bombs.at(-1)!.x) / 2, y: (run.bombs[0].y + run.bombs.at(-1)!.y) / 2 } : run.pip;
    this.sight.position.copy(place(p.x, p.y, 0.6));
    this.sight.rotation.y = -(run.release ?? plane).heading;
    const near = smooth(26, 6, run.miss); // warms up before it is time, so nobody is caught out
    this.sightMat.color.copy(PALE).lerp(READY, near);
    this.sightMat.opacity = 0.75 + 0.25 * near;
  }

  /** The bomb's fins: folded back at 0, out at 1. */
  private open(q: number): void { for (const f of this.fins) f.scale.x = 0.25 + 0.75 * q; }

  /**
   * The way out. First from behind, so you see the climb you are asking for; then, just before
   * the bomb goes, from in front of the jet, looking back past it at what is coming.
   */
  private flee(run: HeavyRun, t: number, dt: number, still: boolean, tall: boolean): number {
    const { plane } = run, fwd = new T.Vector3(Math.sin(plane.heading), 0, -Math.cos(plane.heading)), side = new T.Vector3(-fwd.z, 0, fwd.x), jet = this.jet.position;
    const since = t - run.blowsAt, want = new T.Vector3();
    if (since < -0.3) {
      const back = 13 + 5 * this.burn, up = tall ? 9.5 : 8, k = Math.min(1, dt * 7);
      want.copy(jet).addScaledVector(fwd, -back).setY(jet.y + up - run.nose * 9);
      this.at.x = want.x; this.at.z = want.z; this.at.y += (want.y - this.at.y) * k;
      this.look.set(this.look.x + (-0.42 + run.nose * 0.8 - this.look.x) * k, -plane.heading, this.look.z * Math.exp(-dt * 4));
      this.from.copy(this.at);
      return still ? 1 : 1 - 0.2 * this.burn;
    }
    const b = this.big.position, first = !this.cut;
    this.cut = true;
    // It keeps ahead of the jet, then lets it go by and stays to watch.
    const stay = run.caughtAt !== null ? run.caughtAt - run.blowsAt + 0.9 : 1.35, hold = smooth(stay, stay + 0.7, since);
    want.copy(jet).addScaledVector(fwd, tall ? 25 : 27).addScaledVector(side, 2 + 6 * hold).setY(jet.y + (tall ? 9 : 6));
    if (first) { this.drift.set(0, 0, 0); this.at.copy(want); }
    else if (dt > 0) {
      const step = want.sub(this.at).divideScalar(dt);
      if (hold === 0) this.drift.copy(step); else this.drift.multiplyScalar(Math.exp(-dt * 3.4));
      this.at.addScaledVector(this.drift, dt);
    }
    // The fire stands in the upper part of the picture, and the jet flies at you below it.
    const far = Math.hypot(b.x - this.at.x, b.z - this.at.z), low = Math.atan2(jet.y - this.at.y, tall ? 25 : 27) + (tall ? 0.24 : 0.16) + hold, // never so high that the jet is under the picture
      pitch = Math.min(low, Math.atan2(b.y - this.at.y, far) + (tall ? 0.31 : 0.2)), yaw = Math.atan2(this.at.x - b.x, this.at.z - b.z);
    this.look.set(first ? pitch : this.look.x + (pitch - this.look.x) * Math.min(1, dt * 6), yaw, 0);
    return (tall ? 1.6 : 1.35) - (still ? 0 : 0.18 * smooth(0.8, 4.5, since));
  }

  /** The chase camera. When the bombs go it hangs back to watch them, and the plane flies on. */
  fly(cameras: T.PerspectiveCamera[], run: EagleRun, t: number, dt: number, shake: number, still: boolean, tall: boolean, place: Place): void {
    if (this.run !== run) return;
    let near = 0;
    const { plane, release } = run, [back, above] = tall ? [13, 13.5] : [13, 11.5];
    if (!release) {
      this.yaw += Math.atan2(Math.sin(plane.heading - this.yaw), Math.cos(plane.heading - this.yaw)) * Math.min(1, dt * 6);
      const close = smooth(run.speed * 5, run.lead * 1.1, run.range) * smooth(1.2, 0.3, Math.abs(run.bearing));
      const { up } = this.climb(run, t);
      this.at.copy(place(plane.x, plane.y, 0)).setY(up + above).add(new T.Vector3(-Math.sin(this.yaw) * back, 0, Math.cos(this.yaw) * back));
      this.look.set(PITCH[0] + (PITCH[1] - PITCH[0]) * close - (tall ? 0 : 0.03), -this.yaw, still ? 0 : -plane.bank * 0.32);
      this.from.copy(this.at);
    } else if (run instanceof HeavyRun) near = this.flee(run, t, dt, still, tall);
    else {
      const s = t - run.droppedAt!, reach = 42, k = 1 - Math.exp((-s * run.speed) / reach), ahead = reach * k; // slows down without a jolt
      this.yaw += Math.atan2(Math.sin(release.heading - this.yaw), Math.cos(release.heading - this.yaw)) * Math.min(1, dt * 6);
      this.at.set(this.from.x + Math.sin(release.heading) * ahead, this.from.y - 25 * smooth(0, 1.6, s), this.from.z - Math.cos(release.heading) * ahead);
      this.look.x += ((tall ? -0.56 : -0.5) - this.look.x) * Math.min(1, dt * 2.5);
      this.look.y = -this.yaw;
      this.look.z *= Math.exp(-dt * 4);
    }
    const s = still ? 0 : shake, hum = still ? 0 : 0.05;
    const zoom = near || (release ? 1 + 0.45 * smooth(0.5, 1.7, t - run.droppedAt!) : 1); // leans in to watch
    for (const c of cameras) {
      if (c.zoom !== zoom) { c.zoom = zoom; c.updateProjectionMatrix(); }
      c.position.copy(this.at).add(new T.Vector3(s * 0.7 * Math.sin(t * 83) + hum * Math.sin(t * 31), s * 0.7 * Math.sin(t * 71) + hum * Math.sin(t * 37), 0));
      c.rotation.copy(this.look);
      c.updateMatrixWorld();
    }
  }
}
