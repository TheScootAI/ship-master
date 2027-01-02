import * as T from 'three/webgpu';
import { Fn, attribute, float, mix, normalView, positionLocal, positionViewDirection, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { BIG, GULP, IN, MOUTH, SWALLOWS, UP, type Dot, type GlowRun } from '../game/glow';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, rod, Shaft } from './emplacement';
import { ball, bare, bend, chance, Puffs } from './fillings';
import { block, grime, kit, stencil } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { GLASS, MUZZLE, quasar, shining } from './quasar';
import { Bits, type Bit } from './range';

// The bright room: a light that is far too big hangs over the cannon it belongs in, which stands on end with a funnel in its muzzle. One meter is
// one unit, the floor is at zero, and the light and the funnel are in the plane z = 0, which faces you. Whoever holds the beam stands beside it.

const FOV = 27, PITCH = 0.13;
const FRAME = { w: 2.42, low: -0.02, high: 3.46 };
const HOLE = 0.5, LIES = 0.56, STAND = -0.2, TILT = 1.3; // the shaft, how high the middle of the cannon is, where that is, and how far up it looks
const STEP = { y: 0.52, front: -0.82, back: -2.3 }, WALL = -2.42;
const MOST = 30, RINGS = 3, TONGUES = 7, REACH = 0.34;
const GARY = { x: -0.74, z: -1.42, turn: 0.3 }, MATE = { x: 0.8, z: 0.02, turn: 2.05 };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const DOWNED = 0.72; // how long they sit there
const PALE = new T.Color(0xe0ac8c), BURNT = new T.Color(0xc2341c);

export class BrightRoom {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 1, 40);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 1, 40);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private look3 = coating(false); private kit = kit();
  private shaft = new Shaft(HOLE, this.kit, 7);
  private cannon = new T.Group(); private cradle: T.Mesh; private shine = shining(); private leak: T.Mesh;
  private sun = new T.SpotLight(0xfff0cf, 0, 9, 1.28, 0.25, 1.1); private near = new T.PointLight(0xffe9bd, 0, 7, 1.3);
  private lamp = new T.DirectionalLight(0xb4cce0, 1.1); private sky = new T.HemisphereLight(0xc8d6e4, 0x4a4034, 0.5);
  private orb: T.Mesh; private glare: T.Mesh; private rays: T.Mesh; private clock = uniform(0); private heat = uniform(1); private hurt = uniform(0);
  private tongues: T.InstancedMesh; private hot: T.InstancedBufferAttribute;
  private rings: T.InstancedMesh; private held = uniform(0); private rage = uniform(0);
  private line: T.Mesh; private at: T.BufferAttribute; private side: T.BufferAttribute; private round = uniform(0); private guide: T.Mesh; private shows = uniform(0);
  private gary = new Person(1); private face = new Face(0xd8d4c8, true, 1, 1.5, 4); private shades: T.Mesh; private marks: T.Mesh; private foil: T.Mesh;
  private mate = new Person(3, true); private brow = new Face(0x7a4a1c, true, 3, 1.5); private gun: T.Mesh; private funnel: T.Mesh;
  private sparks: Bits; private motes: Bits; private smoke = new Puffs(60);
  private run: GlowRun | null = null; private last = 0; private shrink = BIG; private jolt = 0; private broke = -9; private spat = -9; private gulped = -9; private grabs = 0; private air = 0; private hard = 0; private red = 0; private puffed = 0; private ready = false;
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];
  private o = new T.Object3D();

  constructor() {
    const { scene, look3, sun, near, lamp } = this;
    scene.background = new T.Color(0x07090c); scene.environment = reflections(); scene.environmentIntensity = 0.3;
    // The light itself throws the shadows of everybody behind it against the wall.
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4; sun.shadow.camera.near = 0.3; sun.shadow.camera.far = 6;
    lamp.position.set(-1.5, 2.6, 5); scene.add(sun, sun.target, near, lamp, this.sky);
    this.buildRoom(); this.shaft.group.position.x = STAND; scene.add(this.shaft.group);
    const solid = (g: T.BufferGeometry, to: T.Object3D, m: T.Material = look3) => { const q = new T.Mesh(g, m); q.castShadow = q.receiveShadow = true; to.add(q); return q; };

    solid(quasar(), this.cannon); this.cannon.add(this.shine.group); scene.add(this.cannon);
    const c = new Batch(), yellow: Coat = { hex: 0xd6a51a, rough: 0.5, metal: 0.15, worn: 0.8 }, iron: Coat = { hex: 0x3a4246, rough: 0.45, metal: 0.55, worn: 0.7 };
    for (const s of [-1, 1]) { c.add(iron, rod([0, 0, s * 0.1], [-0.2, -LIES, s * 0.2], 0.024, 10), rod([0, 0, s * 0.1], [0.2, -LIES, s * 0.2], 0.024, 10)); c.add(yellow, ball(0.05, 0, 0, s * 0.1, 1, 1, 0.45, 16), rod([-0.1, -0.3, s * 0.152], [0.1, -0.3, s * 0.152], 0.015, 8)); }
    c.add(iron, block(0, -LIES + 0.02, 0, 0.64, 0.05, 0.5, 0.012)); this.cradle = solid(c.build(), scene);
    // So that nobody has to ask where the light goes.
    const funnel = new T.Mesh(new Batch().add({ hex: 0xf0b21a, rough: 0.42, metal: 0.1, worn: 0.25 }, drum([[0.058, -0.1], [0.066, 0], [0.215, 0.14], [0.235, 0.145], [0.238, 0.158], [0.222, 0.16], [0.052, 0.008], [0.046, -0.1]], 40)).add({ hex: 0x1a1a18, rough: 0.6 }, drum([[0.15, 0.072], [0.172, 0.091], [0.176, 0.089], [0.153, 0.068]], 40)).build(), look3); funnel.castShadow = funnel.receiveShadow = true; scene.add(funnel); this.funnel = funnel;
    // What gets out when it does not really fit.
    const seam = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), f = uv().sub(0.5).mul(2), flick = texture(grime, vec2(uv().x.mul(1.3).add(this.clock.mul(0.9)), uv().y.mul(0.4).sub(this.clock.mul(0.35)))).r;
    seam.colorNode = vec3(4.2, 2.7, 0.9).mul(smoothstep(1, 0.1, f.y.abs()).pow(2)).mul(smoothstep(1, 0.7, f.x.abs())).mul(smoothstep(0.42, 0.75, flick)).mul(this.hurt);
    this.leak = new T.Mesh(new T.PlaneGeometry(1.25, 0.5), seam); this.leak.position.set(0.02, 0.03, 0.14); this.leak.renderOrder = 6; this.cannon.add(this.leak);

    // The light: a ball of white threads, the glare around it, and its tongues.
    const { clock, heat } = this, thread = (q: T.Node<'vec2'>, k: number) => { const n = texture(grime, q).r.sub(0.5).abs(); return smoothstep(0.13 * k, 0, n); };
    const orb = new T.MeshBasicNodeMaterial({ fog: false }), p = positionLocal, face = normalView.dot(positionViewDirection).clamp(0, 1), spin = clock.mul(0.13);
    orb.colorNode = Fn(() => {
      const a = thread(p.xy.mul(0.26).add(vec2(spin, p.z.mul(0.11))) as never, 0.7), b = thread(p.yx.mul(0.41).sub(vec2(spin.mul(1.4), p.z.mul(0.15).add(0.3))) as never, 0.6), body = mix(vec3(1.25, 0.34, 0.03), vec3(1.15, 0.66, 0.16), face.pow(0.7));
      const red = mix(vec3(1.1, 0.02, 0.005), vec3(0.95, 0.06, 0.01), face.pow(0.7)), rage = this.rage, calmly = body.add(vec3(2.6, 1.9, 0.85).mul(a.max(b.mul(0.8))).mul(face.mul(0.6).add(0.4))).add(vec3(0.5, 0.42, 0.22).mul(face.pow(5)));
      return mix(calmly, red.add(vec3(1.9, 0.3, 0.03).mul(a.max(b.mul(0.8))).mul(face.mul(0.6).add(0.4))), rage);
    })();
    this.orb = new T.Mesh(new T.IcosahedronGeometry(1, 5), orb); this.orb.renderOrder = 2; scene.add(this.orb);
    const halo = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), h = f.length().mul(3.2), turn = f.y.atan(f.x);
    halo.colorNode = mix(vec3(1, 0.7, 0.3), vec3(0.8, 0.06, 0.01), this.rage).mul(h.sub(0.9).max(0).mul(-2.6).exp().mul(0.5)).mul(smoothstep(1, 0.5, f.length())).mul(heat);
    this.glare = new T.Mesh(new T.PlaneGeometry(6.4, 6.4), halo); this.glare.renderOrder = 1; scene.add(this.glare);
    const ray = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    ray.colorNode = mix(vec3(1, 0.72, 0.32), vec3(1.4, 0.2, 0.05), this.rage).mul(turn.mul(7).add(clock.mul(0.5)).sin().mul(turn.mul(4).sub(clock.mul(0.33)).sin()).max(0).pow(2)).mul(smoothstep(1, 0.25, f.length()).pow(2)).mul(smoothstep(0.24, 0.34, f.length())).mul(0.2).mul(heat);
    this.rays = new T.Mesh(new T.PlaneGeometry(7.4, 7.4), ray); this.rays.renderOrder = 1; scene.add(this.rays);

    // `hot`: how far it is out, how much it is about to, and which one it is.
    const strip = new T.PlaneGeometry(1, 1, 14, 1).translate(0.5, 0, 0); this.hot = new T.InstancedBufferAttribute(new Float32Array(TONGUES * 3), 3); strip.setAttribute('hot', this.hot);
    const fire = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), hot = attribute<'vec3'>('hot', 'vec3'), x = uv().x, y = uv().y.sub(0.5).mul(2), lick = texture(grime, vec2(x.mul(0.35).sub(clock.mul(1.1)).add(hot.z), y.mul(0.14).add(hot.z))).r;
    const wide = float(0.34).sub(x.mul(0.2)).mul(smoothstep(0, 0.12, hot.x)), lean = lick.sub(0.5).mul(0.5).mul(x), edge = y.add(lean).abs().div(wide.max(0.01)), tongue = smoothstep(1.15, 0.75, edge.add(smoothstep(0.72, 1, x).mul(0.8))).mul(smoothstep(0, 0.06, hot.x));
    const boil = vec2(x.mul(3.1), y.mul(1.2)).length(), sign = smoothstep(1, 0.2, boil).mul(hot.y), dots = smoothstep(0.16, 0.06, y.abs()).mul(smoothstep(0.3, 0.2, x.mul(7).sub(clock.mul(3)).fract().sub(0.5).abs())).mul(hot.y).mul(0.85).mul(smoothstep(1, 0.85, x));
    fire.colorNode = mix(vec3(2.2, 0.16, 0.02), mix(vec3(1.7, 0.1, 0.01), vec3(2.4, 0.85, 0.1), smoothstep(0.75, 0, edge)), tongue); fire.opacityNode = tongue.max(sign).max(dots).clamp(0, 1);
    this.tongues = this.many(strip, fire, TONGUES, 4);

    // What holds it. The rings turn around it, each its own way.
    const band = new T.MeshBasicNodeMaterial({ fog: false }); band.colorNode = mix(vec3(0.02, 0.1, 0.5), vec3(0.5, 2.4, 4.6), smoothstep(0.15, 0.85, face)).mul(this.held.mul(0.7).add(1));
    this.rings = this.many(new T.TorusGeometry(1, 0.026, 8, 72), band, RINGS, 3);
    // The beam, from the gun to the light: blue while it holds, and red when it is about to give.
    { const g = new T.BufferGeometry(); this.at = new T.BufferAttribute(new Float32Array(MOST * 6), 3); this.side = new T.BufferAttribute(new Float32Array(MOST * 4), 2); const ids: number[] = []; for (let i = 0; i < MOST - 1; i++) ids.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      g.setAttribute('position', this.at); g.setAttribute('uv', this.side); g.setIndex(ids); g.setDrawRange(0, (MOST - 1) * 6); const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide }), across = uv().x.abs(), long = uv().y, twist = long.mul(21).sub(clock.mul(16)), s1 = uv().x.sub(twist.sin().mul(0.5)).abs(), s2 = uv().x.add(twist.sin().mul(0.5)).abs(), core = smoothstep(0.26, 0.06, s1.min(s2)), body = smoothstep(0.95, 0.3, across);
      m.colorNode = mix(mix(vec3(0.05, 0.5, 1.5), vec3(2.2, 5, 6), core), mix(vec3(1.6, 0.1, 0.02), vec3(6, 1.6, 0.4), core), this.round); m.opacityNode = core.max(body.mul(0.55)); this.line = new T.Mesh(g, m); this.line.frustumCulled = false; this.line.renderOrder = 7; scene.add(this.line); }
    // Where to, until the first gulp: arrows from the light to the funnel.
    const show = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }), v = uv().y.mul(5).sub(f.x.abs().mul(0.5)).add(clock.mul(1.3)).fract().sub(0.5).abs(), chevron = smoothstep(0.17, 0.13, v).mul(smoothstep(0.9, 0.8, f.x.abs())), rim = smoothstep(0.25, 0.21, v).mul(smoothstep(1, 0.95, f.x.abs()));
    show.colorNode = mix(vec3(0.01, 0.04, 0.12), vec3(1.6, 4, 5), chevron); show.opacityNode = rim.mul(smoothstep(0, 0.12, uv().y)).mul(smoothstep(1, 0.88, uv().y)).mul(this.shows); this.guide = new T.Mesh(new T.PlaneGeometry(1, 1), show); this.guide.renderOrder = 8; scene.add(this.guide);

    [this.shades, this.marks, this.foil] = this.dressGary(); this.gun = this.dressMate();
    const spark = new T.MeshBasicMaterial({ color: new T.Color(5, 2.2, 0.5), fog: false }), cold = new T.MeshBasicMaterial({ color: new T.Color(0.8, 3.2, 5.5), fog: false }), way = V(), X = V(1), fly = (q: T.Object3D, b: Bit) => { way.set(b.vx, b.vy, b.vz); const v = way.length(), k = 1 - b.age / b.life; if (v > 0.01) q.quaternion.setFromUnitVectors(X, way.divideScalar(v)); q.scale.set(b.size * (0.5 + v * 0.9) * k, b.size * k, b.size * k); };
    this.sparks = new Bits(new T.BoxGeometry(0.045, 0.014, 0.014), spark, 90, fly); this.motes = new Bits(new T.BoxGeometry(0.045, 0.014, 0.014), cold, 90, fly); scene.add(this.sparks.mesh, this.motes.mesh, this.smoke.mesh);
  }
  private many(g: T.BufferGeometry, m: T.Material, n: number, order: number): T.InstancedMesh { const i = new T.InstancedMesh(g, m, n); i.frustumCulled = false; i.count = 0; i.renderOrder = order; this.scene.add(i); return i; }

  /** Gary from the smoke office has not been outside for thirty-one years, and this is as good as a beach. */
  private dressGary(): [T.Mesh, T.Mesh, T.Mesh] {
    const { gary, face, look3, scene } = this, { head } = gary, put = (b: Batch, to: T.Object3D) => { const m = new T.Mesh(b.build(), look3); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
    head.add(face.group); gary.bare(); gary.wear({ suit: { hex: 0xd85a3a, rough: 0.95 }, dark: { hex: 0xf0d9a0, rough: 0.9 }, trim: { hex: 0xf4f0e0, rough: 0.8 }, glove: { hex: 0xc98f6b, rough: 0.6 }, cuffs: { hex: 0xd85a3a, rough: 0.9 } });
    const seat = new T.Group(); seat.position.set(GARY.x, STEP.y, GARY.z); seat.rotation.y = GARY.turn; scene.add(seat); seat.add(gary.body); gary.body.rotation.y = Math.PI;
    const fur: Coat = { hex: 0xcfcabd, rough: 0.95, metal: 0, worn: 0 }, locks = Array.from({ length: 15 }, (_, i) => { const a = (i / 14 - 0.5) * 2, long = 0.3 - 0.15 * Math.abs(a) ** 1.6, x = a * 0.082, z = -0.088 + 0.062 * a * a; return bend([[x, 0.05 + 0.02 * Math.abs(a), z + 0.012], [x * 1.1, -long * 0.2, z - 0.026], [x * 0.9, -long * 0.6, z - 0.034], [x * 0.5, -long, z - 0.02]], 0.0205 - 0.004 * Math.abs(a), 7, 8); });
    put(new Batch().add(fur, ...locks, ball(0.07, 0, -0.045, -0.07, 1.05, 1.5, 0.6), ...[-1, 1].flatMap((s) => [ball(0.03, s * 0.086, 0.075, -0.03, 0.6, 1.5, 1), ball(0.034, s * 0.092, 0.125, 0.035, 0.62, 1.1, 1.1)])), head);
    const shades = put(new Batch().add({ hex: 0x0b0c0d, rough: 0.12, metal: 0.2, worn: 0 }, ...[-1, 1].flatMap((s) => [ball(0.034, s * 0.037, 0, 0, 1, 0.86, 0.3, 18), bend([[s * 0.066, 0.006, 0.004], [s * 0.093, 0.006, 0.03], [s * 0.098, 0.002, 0.1]], 0.004, 6, 10)]), block(0, 0.009, -0.002, 0.03, 0.008, 0.008, 0.002)), head); shades.position.set(0, 0.114, -0.117);
    const marks = put(new Batch().add({ hex: 0xf0c8ac, rough: 0.6, metal: 0, worn: 0 }, ...[-1, 1].map((s) => bare(new T.TorusGeometry(0.0285, 0.0075, 8, 26).scale(1, 0.88, 0.45)).rotateY(s * -0.32).translate(s * 0.037, 0, Math.abs(s) * 0.004))), head); marks.position.set(0, 0.114, -0.108); marks.castShadow = false;
    // The chair: two long rails, crossed legs, and a striped cloth between them.
    const wood: Coat = { hex: 0xa9743c, rough: 0.6, metal: 0 }, chair = new Batch(), sling: [number, number][] = [[1.02, -0.72], [0.9, -0.62], [0.66, -0.43], [0.46, -0.24], [0.36, -0.06], [0.36, 0.14], [0.4, 0.36], [0.41, 0.62], [0.38, 0.9]];
    for (const s of [-1, 1]) chair.add(wood, rod([s * 0.31, 1.06, -0.74], [s * 0.31, 0.3, 0.04], 0.018, 8), rod([s * 0.31, 0.37, -0.1], [s * 0.31, 0.4, 0.94], 0.018, 8), rod([s * 0.33, 0, 0.5], [s * 0.33, 0.66, -0.34], 0.016, 8), rod([s * 0.33, 0, -0.42], [s * 0.33, 0.37, 0.1], 0.016, 8), rod([s * 0.31, 0, 0.84], [s * 0.31, 0.4, 0.84], 0.016, 8), block(s * 0.345, 0.64, -0.14, 0.05, 0.022, 0.5, 0.006), rod([s * 0.345, 0.64, 0.06], [s * 0.33, 0.37, 0.1], 0.013, 8)); chair.add(wood, rod([-0.31, 1.05, -0.73], [0.31, 1.05, -0.73], 0.018, 8), rod([-0.31, 0.4, 0.93], [0.31, 0.4, 0.93], 0.018, 8));
    const strip = (x: number, hex: number) => { const g = new T.BufferGeometry(), v: number[] = []; for (let i = 1; i < sling.length; i++) { const [a, b] = [sling[i - 1], sling[i]], q = [[x - 0.0345, ...a], [x + 0.0345, ...a], [x + 0.0345, ...b], [x - 0.0345, ...b]]; for (const k of [0, 2, 1, 0, 3, 2]) v.push(...q[k]); } g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); chair.add({ hex, tile: 'cloth', rough: 0.95, metal: 0, worn: 0, scale: 0.3 }, g); };
    for (let i = 0; i < 8; i++) strip((i - 3.5) * 0.069, i % 2 ? 0xf2ecd8 : 0x2b6f9c); put(chair, seat);
    // A drink, a bottle of lotion, and a parasol that is not open.
    const extras = new Batch(); extras.add({ hex: 0x6e4a2a, rough: 0.7 }, block(0.52, 0.34, 0.1, 0.24, 0.02, 0.24, 0.006), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => rod([0.52 + a * 0.09, 0, 0.1 + b * 0.09], [0.52 + a * 0.09, 0.34, 0.1 + b * 0.09], 0.01, 6)))); extras.add({ hex: 0xf28a1c, rough: 0.15, glow: 0.05 }, drum([[0, 0.35], [0.026, 0.35], [0.036, 0.47], [0, 0.47]], 18).translate(0.47, 0, 0.1)); extras.add({ hex: 0xf4f4ee, rough: 0.4 }, rod([0.47, 0.36, 0.1], [0.5, 0.56, 0.12], 0.004, 6)); extras.add({ hex: 0xe23a5a, rough: 0.6 }, drum([[0.045, 0], [0, 0.022]], 10).rotateZ(-0.3).translate(0.445, 0.5, 0.12)); extras.add({ hex: 0xf0b020, rough: 0.4 }, drum([[0, 0], [0.024, 0], [0.026, 0.09], [0.012, 0.11], [0.012, 0.13], [0, 0.13]], 16).translate(0.58, 0.35, 0.06)); put(extras, seat);
    const fold = (i: number) => block(0, 0, 0, 0.105, 0.006, 0.26, 0.001).rotateZ((i % 2 ? 1 : -1) * 0.38).translate((i - 1.5) * 0.097, 0, 0), foil = put(new Batch().add({ hex: 0xd4dade, rough: 0.3, metal: 0.55, worn: 0 }, fold(0), fold(2)).add({ hex: 0x8f999f, rough: 0.3, metal: 0.55, worn: 0 }, fold(1), fold(3)), seat);
    return [shades, marks, foil];
  }

  /** Whoever holds the light: a pack on the back, and a gun with a coil that does not shoot anything away but holds on to it. */
  private dressMate(): T.Mesh {
    const { mate, brow, look3, scene } = this, lens = new Batch(), put = (b: Batch, to: T.Object3D) => { const m = new T.Mesh(b.build(), look3); m.castShadow = m.receiveShadow = true; to.add(m); return m; }; mate.head.add(brow.group); scene.add(mate.body); mate.body.rotation.y = MATE.turn;
    lens.add({ hex: 0x1a1c1e, rough: 0.5, metal: 0.3 }, ...[-1, 1].map((s) => rod([s * 0.036, 0.113, -0.1], [s * 0.036, 0.113, -0.124], 0.032, 18)), block(0, 0.116, -0.112, 0.02, 0.014, 0.014, 0.002), ...[-1, 1].map((s) => bend([[s * 0.066, 0.113, -0.1], [s * 0.094, 0.115, -0.03], [s * 0.092, 0.12, 0.06]], 0.01, 6, 8))); lens.add({ hex: 0x1d5a34, rough: 0.08, metal: 0.4, glow: 0.05 }, ...[-1, 1].map((s) => rod([s * 0.036, 0.113, -0.1235], [s * 0.036, 0.113, -0.126], 0.026, 18))); put(lens, mate.head);
    const pack = new T.Group(), p = new Batch(), yellow: Coat = { hex: 0xd6a51a, rough: 0.5, metal: 0.15, worn: 0.8 }, iron: Coat = { hex: 0x3a4246, rough: 0.45, metal: 0.55, worn: 0.7 }, glow: Coat = { hex: 0x7fd8ff, glow: 2.4 };
    p.add(iron, block(0, 0.2, 0.19, 0.3, 0.42, 0.1, 0.02)); for (const s of [-1, 1]) { p.add(yellow, drum([[0, 0], [0.05, 0], [0.066, 0.02], [0.066, 0.36], [0.05, 0.4], [0, 0.4]], 20).translate(s * 0.075, 0.01, 0.285)); p.add(glow, drum([[0.0675, 0.17], [0.0675, 0.2]], 20).translate(s * 0.075, 0.01, 0.285)); p.add({ hex: 0x15181a, rough: 0.8 }, bend([[s * 0.125, 0.42, 0.16], [s * 0.14, 0.49, 0.03], [s * 0.14, 0.4, -0.13], [s * 0.125, 0.24, -0.165], [s * 0.13, 0.08, -0.155]], 0.017, 6, 14)); } put(p, pack); mate.strap(pack);
    // The gun, along +z: the coil in front, a handle below, and one on the side for the other hand.
    const g = new Batch(); g.add(iron, rod([0, 0, -0.2], [0, 0, 0.16], 0.042, 18), block(0, -0.015, -0.14, 0.07, 0.09, 0.16, 0.012), rod([0, -0.04, -0.12], [0, -0.17, -0.15], 0.017, 10), rod([0, -0.04, 0.1], [0, -0.16, 0.1], 0.017, 10)); g.add(yellow, rod([0, 0, 0.14], [0, 0, 0.17], 0.06, 20), rod([0, 0, -0.05], [0, 0, -0.02], 0.048, 18)); g.add({ hex: 0xc77a3a, rough: 0.3, metal: 0.8 }, ...[0.2, 0.235, 0.27, 0.305].map((z, i) => bare(new T.TorusGeometry(0.05 + i * 0.006, 0.009, 8, 24)).translate(0, 0, z))); g.add(iron, ...[0, 1, 2].map((i) => { const a = i * 2.094 + 0.5; return rod([Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0.16], [Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0.34], 0.008, 6); })); g.add(glow, ball(0.026, 0, 0, 0.25, 1, 1, 1.6, 14)); g.add({ hex: 0x15181a, rough: 0.8 }, bend([[0, 0, -0.2], [0.03, -0.04, -0.3], [0.1, -0.12, -0.33], [0.16, -0.16, -0.24]], 0.018, 6, 14));
    return put(g, scene);
  }

  private buildRoom(): void {
    const { scene } = this, b = new Batch(), W = 2.5, lead: Coat = { hex: 0x2b333b, tile: 'wall', rough: 0.62, metal: 0.35, scale: 0.9 }, steel: Coat = { hex: 0x1c2226, rough: 0.5, metal: 0.55 }, hazard: Coat = { hex: 0xc79a16, tile: 'hazard', rough: 0.6, scale: 0.28 };
    const floor = new T.Shape([[-W, -3], [W, -3], [W, 2.4], [-W, 2.4]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(STAND, 0, HOLE, 0, Math.PI * 2, true); floor.holes.push(hole);
    b.add({ hex: 0x555f64, tile: 'floor', rough: 0.5, metal: 0.4, scale: 0.8 }, bare(new T.ShapeGeometry(floor, 48).rotateX(-Math.PI / 2))); b.add(hazard, bare(new T.RingGeometry(HOLE + 0.08, HOLE + 0.17, 64).rotateX(-Math.PI / 2)).translate(STAND, 0.004, 0));
    // The step that they watch from, and the wall behind it: lead, in big plates with bolts.
    b.add({ hex: 0x3a4348, tile: 'tread', rough: 0.55, metal: 0.45, scale: 0.5 }, block(0, STEP.y - 0.03, (STEP.front + STEP.back) / 2, W * 2, 0.06, STEP.front - STEP.back, 0.008)); b.add(hazard, block(0, STEP.y - 0.06, STEP.front + 0.012, W * 2, 0.1, 0.03, 0.005)); b.add(lead, block(0, STEP.y / 2 - 0.05, STEP.front - 0.02, W * 2, STEP.y - 0.1, 0.04, 0.005));
    b.add(lead, block(0, 2.6, WALL - 0.1, W * 2, 5.4, 0.16, 0.01)); for (const x of [-1.5, 0, 1.5]) b.add(steel, block(x, 2.6, WALL + 0.02, 0.12, 5, 0.1, 0.015)); for (const y of [1.0, 2.9]) b.add(steel, block(0, y, WALL + 0.03, W * 2, 0.1, 0.1, 0.015)); b.add({ hex: 0x9aa2a6, rough: 0.3, metal: 0.8 }, ...[-1.5, 0, 1.5].flatMap((x) => [1, 2.9].flatMap((y) => [-0.2, 0.2].map((d) => ball(0.022, x + d, y, WALL + 0.085, 1, 1, 0.5, 8)))));
    for (const s of [-1, 1]) { b.add(lead, block(s * (W - 0.9), 2, -0.9, 0.1, 5, 3.4, 0.01)); b.add(steel, ...[-0.3, 0.55].map((z) => block(s * (W - 0.98), 2, z, 0.12, 5, 0.16, 0.02))); b.add({ hex: 0xd6ecff, glow: 2.2 }, block(s * (W - 0.97), 1.6, 0.12, 0.03, 0.9, 0.05, 0.008)); }
    // Pipes, and a thick hose to the cradle.
    b.add({ hex: 0x8d5a30, rough: 0.35, metal: 0.8 }, ...[0, 1, 2].map((i) => rod([-1.0 + i * 0.1, 3.0, WALL + 0.1], [-1.0 + i * 0.1, 5, WALL + 0.1], 0.03, 10))); b.add({ hex: 0x15181a, rough: 0.8 }, bend([[-1.5, 0.05, -0.55], [-1.2, 0.04, -0.1], [-1.0, 0.05, 0.2], [-0.74, 0.05, 0.1]], 0.035, 8, 24));
    const room = new T.Mesh(b.build(), this.look3); room.receiveShadow = true; scene.add(room);
  }
  private letter(): void {
    this.ready = true; const { scene } = this, wall = (words: string, x: number, y: number, w: number, h: number, ink: string) => { const s = stencil(words, w, h, ink); s.position.set(x, y, WALL + 0.006); scene.add(s); };
    wall('DO NOT LOOK', 0.72, 2.5, 1.2, 0.2, '#e8c33a'); wall('AT THE LIGHT', 0.72, 2.27, 1.2, 0.2, '#e8c33a');
    const s = stencil('NO SUNBATHING', 0.92, 0.12, '#d8dcd0'); s.position.set(-0.74, 2.12, WALL + 0.006); scene.add(s);
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.98, 0]] as const).map(([c, a, share, slide]) => {
      const far = Math.max((FRAME.high - FRAME.low) / 2 / (half * share), FRAME.w / 2 / (half * a)), seen = 2 * half * far;
      c.aspect = a; c.updateProjectionMatrix(); return { c, y: (FRAME.high + FRAME.low) / 2 - slide * seen, far };
    });
    this.look(0, 0);
  }
  private look(dx: number, dy: number): void { for (const { c, y, far } of this.aims) { c.position.set(dx, y + dy + Math.sin(PITCH) * far, Math.cos(PITCH) * far); c.lookAt(dx, y + dy, 0); c.updateMatrixWorld(); } }
  /** Where a finger is, in the plane of the light. */
  under(px: number, py: number): Dot { const c = this.camera, v = V((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 0.5).unproject(c).sub(c.position), k = -c.position.z / v.z; return { x: c.position.x + v.x * k, y: c.position.y + v.y * k }; }
  toPage(x: number, y: number): Point { const v = V(x, y, 0).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: GlowRun, dt: number, still: boolean): void {
    if (!this.ready) this.letter();
    const t = run.time;
    if (run !== this.run) { this.run = run; this.last = t; this.shrink = run.size; this.jolt = 0; this.broke = run.snapAt; this.spat = run.spitAt; this.gulped = run.gulps; this.air = this.hard = this.red = this.grabs = 0; this.puffed = 0; for (const b of [this.sparks, this.motes]) b.clear(); this.smoke.clear(); }
    const step = Math.min(0.5, Math.max(0, t - this.last)); this.last = t; this.clock.value = still ? 3 : t % 600;
    const ease = (k: number) => 1 - Math.exp(-step * k), since = run.since, share = since > 0 ? (run.late ? run.gulps / run.total : (run.total - 1 + smooth(UP, IN, since)) / run.total) : run.gulps / run.total, leaks = run.late && since > 0 ? 1 - run.gulps / run.total : 0;
    const sunk = this.shaft.update(run.leaving, this.camera), full = since > IN, pulling = run.pulling;
    this.red += ((run.raging ? 1 : run.warning ? 0.45 + 0.4 * Math.sin(t * 30) : 0) - this.red) * ease(run.raging ? 16 : 22); this.rage.value = Math.max(0, this.red);
    this.grabs += (+pulling - this.grabs) * ease(16); this.hard += ((pulling ? 0.5 + 0.5 * +run.raging : run.gulping ? 0.3 : 0) - this.hard) * ease(9); this.air += ((pulling && run.raging ? 0.35 + 0.65 * run.strain : 0) - this.air) * ease(pulling ? 9 : 13);

    // The cannon: it swallows, hiccups, and in the end it is not comfortable with what it has inside.
    const g = run.gulping && since < 0 ? t - run.gulpAt : since > UP ? since - UP + SWALLOWS : -1, gulp = g < SWALLOWS ? 0 : Math.exp(-(g - SWALLOWS) * 5) * Math.sin((g - SWALLOWS) * 24), spit = Math.exp(-Math.max(0, t - run.spitAt) * 6), upset = full && !still ? (0.25 + leaks * 1.5) * (0.5 + 0.5 * Math.sin(t * 2.3)) : 0, tilt = TILT + 0.05 * gulp + 0.012 * upset * Math.sin(t * 47) + (still ? 0 : 0.012 * this.grabs * Math.sin(t * 29)), dip = 0.05 * Math.max(0, gulp) + 0.07 * spit;
    const ux = Math.cos(tilt), uy = Math.sin(tilt), base = V(STAND + 0.006 * upset * Math.sin(t * 61) - ux * dip, LIES - sunk - uy * dip * 0.6 + 0.006 * upset * Math.sin(t * 53), 0);
    this.cannon.position.copy(base); this.cannon.rotation.z = tilt; this.cannon.scale.set(1, 1 + 0.16 * Math.max(0, gulp), 1 + 0.16 * Math.max(0, gulp)); this.cradle.position.set(STAND, LIES - sunk, 0); this.cannon.visible = this.cradle.visible = sunk < 9;
    const mouth = base.clone().add(V(ux * MUZZLE, uy * MUZZLE, 0));

    // The light.
    this.shrink += (run.size - this.shrink) * ease(run.gulping ? 14 : 7);
    const goes = smooth(UP - 0.1, IN, since), at = V(run.at.x, run.at.y, 0), r0 = this.shrink, suck = run.gulping && since < 0 ? smooth(0.1, SWALLOWS, g) * (1 - smooth(SWALLOWS, GULP, g)) : 0;
    if (since > 0) { const k = smooth(0, UP, since); at.lerp(V(mouth.x + ux * r0, mouth.y + uy * r0, 0), k); at.lerp(base.clone().add(V(ux * GLASS, uy * GLASS, 0)), goes * goes); if (leaks && !still && !full) at.x += 0.02 * leaks * Math.sin(t * 50); }
    const pop = Math.exp(-Math.max(0, t - run.spitAt) * 7), r = Math.max(0.001, r0 * (still ? 1 : 1 + 0.012 * Math.sin(t * 9) + 0.03 * this.red * Math.sin(t * 38)) * (1 - goes ** 3 * 0.9)), shown = !full, lean = Math.atan2(run.at.vy, run.at.vx), speed = still || since > 0 ? 0 : Math.min(0.3, Math.hypot(run.at.vx, run.at.vy) * 0.13);
    this.orb.visible = shown; this.orb.position.copy(at); this.orb.scale.set(r, r, r); this.orb.rotation.set(0, 0, 0);
    if (goes > 0 || suck > 0) { const k = Math.max(goes, suck); this.orb.scale.set(r * (1 - k * 0.42), r * (1 + k * 0.6), r * (1 - k * 0.42)); this.orb.rotation.z = tilt - Math.PI / 2; this.orb.position.add(V(-ux, -uy).multiplyScalar(r * 0.12 * suck)); }
    else if (speed > 0.01) { this.orb.scale.set(r * (1 + speed + 0.3 * pop), r * (1 - speed * 0.5), r); this.orb.rotation.z = lean; }
    const power = shown ? 0.3 + 0.7 * (1 - share) * (1 - goes) : 0, blink = still ? 1 : 1 + 0.05 * Math.sin(t * 23) * Math.sin(t * 7.1);
    for (const o of [this.glare, this.rays]) { o.visible = shown; o.position.set(at.x, at.y, o === this.glare ? -0.02 : -0.04); o.scale.setScalar(r); } this.heat.value = (0.55 + 0.45 * power) * blink;
    // Once it is in there, the glass is the only lamp left.
    const after = smooth(IN - 0.3, IN - 0.05, since), tube = base.clone().add(V(ux * GLASS + 0.1, uy * GLASS + 0.1, 0.5)), glow = after * (0.75 + 0.25 * Math.sin(t * 5 + Math.sin(t * 13)) * +!still);
    this.sun.position.set(at.x, at.y, 0.12); this.sun.target.position.set(at.x * 0.6, at.y - 0.5, -2.4); this.sun.intensity = shown ? 30 * power * blink : 0; for (const l of [this.sun, this.near]) l.color.setRGB(1, 0.86 - 0.55 * this.rage.value, 0.58 - 0.5 * this.rage.value);
    this.near.position.set(at.x, at.y - 0.1, 0.65).lerp(tube, after); this.near.intensity = 6 * (power * blink * (1 - after) + glow * +(sunk < 2));
    this.sky.intensity = 0.3 + 0.4 * power + 0.35 * after; this.lamp.intensity = 1.0 + 0.1 * after; this.scene.environmentIntensity = 0.18 + 0.25 * power;
    this.shine.lit.value = Math.max(glow, 0.7 * Math.exp(-Math.max(0, t - run.spitAt) * 2), 0.16 * run.gulps / run.total); this.shine.full.value = share; this.hurt.value = after * leaks * 1.3 * +(sunk < 2); this.leak.visible = leaks > 0 && full;

    this.poseMate(run, t, since, still, at, r);
    this.poseTongues(run, r, at); this.poseRings(run, r, at, still); this.fly(run, r, at, still, mouth, ux, uy);
    const way = V(MOUTH.x - run.at.x, MOUTH.y + 0.1 - run.at.y, 0), long = Math.max(0.1, way.length() - run.size);
    this.shows.value += ((run.open && !run.gulps && !run.gulping && !run.raging ? 1 : 0) - this.shows.value) * ease(9); this.guide.visible = this.shows.value > 0.01; way.normalize(); this.guide.position.set(MOUTH.x - way.x * long / 2, MOUTH.y + 0.1 - way.y * long / 2, 0.3); this.guide.rotation.z = Math.atan2(-way.x, way.y) + Math.PI; this.guide.scale.set(0.2, long, 1);
    this.poseGary(run, t, since, still); this.poseFunnel(since, mouth, tilt);
    this.sparks.update(step, 2.5); this.motes.update(step, 0); this.smoke.update(step, this.camera.quaternion);
    if (run.snapAt > this.broke) { this.broke = run.snapAt; this.jolt = 1; } if (run.gulps > this.gulped) { this.gulped = run.gulps; this.jolt = Math.max(this.jolt, 0.5); }
    this.jolt *= Math.exp(-step * 7); const shake = still ? 0 : this.jolt * 0.025 + 0.045 * this.shaft.shakes + 0.004 * leaks * after + 0.004 * this.air; this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private matrix(mesh: T.InstancedMesh, i: number): void { this.o.updateMatrix(); mesh.setMatrixAt(i, this.o.matrix); }

  /** While it fights, flames stand out all around it. */
  private poseTongues(run: GlowRun, r: number, at: T.Vector3): void {
    const { tongues, o, hot } = this, t = run.time, k = run.since > 0 ? 0 : this.rage.value; let n = 0;
    if (k > 0.05) for (let i = 0; i < TONGUES; i++) { const a = (i * 6.283) / TONGUES + t * 0.9 + 0.3 * Math.sin(t * 5 + i * 2), out = Math.min(1, k * (0.65 + 0.35 * Math.sin(t * 13 + i * 2.4))); o.position.set(at.x + Math.cos(a) * r * 0.9, at.y + Math.sin(a) * r * 0.9, -0.01); o.rotation.set(0, 0, a); o.scale.set(Math.max(0.02, (REACH * 0.7 + r * 0.3) * out), 0.1 + r * 0.55, 1); this.matrix(tongues, n); hot.setXYZ(n, out, 0, chance(i)); n++; }
    tongues.count = n; if (n) { tongues.instanceMatrix.needsUpdate = true; hot.needsUpdate = true; }
  }

  /** What the beam does when it gets there: three rings that hold on to the light. They fly apart when it tears loose. */
  private poseRings(run: GlowRun, r: number, at: T.Vector3, still: boolean): void {
    const { rings, o } = this, t = still ? 0 : run.time, k = this.grabs, off = run.time - run.snapAt; let n = 0; this.held.value = 0.25 * k;
    if (k > 0.04 || off < 0.3) for (let i = 0; i < RINGS; i++) { const a = t * (2.2 + i * 0.5) * (i % 2 ? 1 : -1), tip = 1 + 0.22 * i; o.position.copy(at); o.rotation.set(tip * Math.cos(i * 2.1 + a), tip * Math.sin(i * 2.1 + a), 0); o.scale.setScalar(off < 0.3 ? r * 1.1 + off * (1.1 + i * 0.4) : r * (1.08 + 0.05 * i + 0.9 * (1 - k) + 0.05 * this.air * Math.sin(t * 40 + i))); this.matrix(rings, n++); }
    rings.count = n; if (n) rings.instanceMatrix.needsUpdate = true;
  }

  /** What falls off it, and what comes out of the seams. */
  private fly(run: GlowRun, r: number, at: T.Vector3, still: boolean, mouth: T.Vector3, ux: number, uy: number): void {
    if (still) return; const c = (i: number) => chance(i + run.time);
    if (run.spitAt > this.spat) { this.spat = run.spitAt; for (let i = 0; i < 26; i++) { const a = 0.3 + 2.5 * c(i), v = 1 + 2 * c(i * 2); this.sparks.add({ x: mouth.x + ux * 0.15, y: mouth.y + uy * 0.15, z: 0.1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 0.3, life: 0.35 + 0.4 * c(i * 3), size: 1 }); } for (let i = 0; i < 5; i++) this.smoke.add(mouth.x + (c(i) - 0.5) * 0.3, mouth.y + 0.15, 0.1, (c(i * 4) - 0.5) * 0.7, 0.5, 0.16, 0.9, [0.4, 0.38, 0.34, 0.3]); }
    if (run.snapAt > this.broke) for (let i = 0; i < 30; i++) { const a = c(i) * 6.283, v = 1 + c(i * 2) * 1.5; this.motes.add({ x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r, z: 0.06, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3 + 0.3 * c(i * 3), size: 1.1 }); }
    const n = Math.floor(run.time * 24); if (n === this.puffed) return; this.puffed = n;
    if (run.since < IN) { const a = chance(n) * 6.283, v = (0.25 + 0.5 * chance(n + 5)) * (1 + this.red); this.sparks.add({ x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r, z: 0.02, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 0.25, life: 0.35 + 0.4 * chance(n + 9), size: 0.55 }); }
    else if (run.leaving < 0 && n % 3 === 0 && run.since > IN + 0.6) { const k = (chance(n) - 0.4) * 1, x = STAND + ux * k, y = LIES + uy * k; this.smoke.add(x + 0.08, y, 0.12, 0.05, 0.28, 0.14, 1.3, [0.34, 0.33, 0.31, 0.16 + (run.late ? 0.2 : 0)]); if (run.late) this.sparks.add({ x, y, z: 0.12, vx: (chance(n + 2) - 0.5) * 1.5, vy: 0.8 + chance(n + 3), vz: 0.4, life: 0.5, size: 0.8 }); }
  }

  private poseGary(run: GlowRun, t: number, since: number, still: boolean): void {
    const { gary, face, shades, marks, foil } = this, k = still ? 0 : t, wakes = smooth(IN + 0.55, IN + 1.0, since), red = Math.min(1, t / 26); gary.lounge(k, wakes);
    face.tan(PALE, BURNT, since > 0 ? Math.max(0.55, red) : red);
    const off = since > IN + 0.9; shades.position.set(0, off ? 0.2 : 0.114, off ? -0.1 : -0.117); shades.rotation.x = off ? 0.5 : 0; marks.visible = off; face.set(off ? 0.35 + 0.35 * Math.abs(Math.sin(t * 9)) * +(since < 5) : 0.06, off ? 0.7 : -0.9, off ? 0 : 1);
    if (off) gary.head.rotation.set(0.02, 0.22 * Math.sin(since * 2.2), 0.05 * Math.sin(since * 3)); // where did it go?
    const body = gary.body; body.updateMatrixWorld(true); foil.position.set(0, 0.8 - 0.04 * wakes, 0.08 + 0.2 * wakes); foil.rotation.set(0.75 - 0.5 * wakes, 0, 0); foil.updateWorldMatrix(true, false);
    for (const i of [0, 1]) gary.touch(i, foil.localToWorld(V(i ? -0.2 : 0.2, 0.02, 0.02)), 0.9);
  }

  private poseMate(run: GlowRun, t: number, since: number, still: boolean, at: T.Vector3, r: number): void {
    const { mate, brow, gun, line } = this, k = still ? 0 : t, { body } = mate, { air, hard } = this, fell = t - run.snapAt, aim = V();
    body.rotation.set(0, MATE.turn + 0.75 * smooth(IN, IN + 0.4, since), 0); body.position.set(MATE.x, 0, MATE.z);
    const lit = since > IN + 0.1, hip = V(MATE.x - 0.3, 1.14, MATE.z + 0.17);
    if (run.down && since < 0) { // flat on the behind, and up again
      const up = smooth(DOWNED, DOWNED + 0.35, fell), drop = smooth(0, 0.2, fell);
      if (up < 0.5) { mate.lounge(k, 1); body.position.y = 0.3 * (1 - drop) - 0.34 * drop; hip.set(MATE.x - 0.3, 0.72 + 0.3 * (1 - drop), MATE.z + 0.2); } else { mate.tug(k, 0, 0, (1 - up) * 1.7); hip.y -= 0.3 * (1 - up) * 2; }
      brow.set(0.7, 1); aim.set(-0.5, 0.75, 0.25);
    } else if (lit && run.leaving < 0) { if (run.late) { mate.fidget(k, 0.1, 0.5, 0); brow.set(0.5, 1); } else { mate.rejoice(k); brow.set(0.8, -0.8); } }
    else if (run.leaving > 0) { mate.watch(k, 0, 0); brow.set(0.1, 0.5); }
    else { mate.tug(k, hard, air); body.position.x -= 0.1 * air; body.position.y = 0.3 * air; hip.x -= 0.1 * air + 0.03 * hard; hip.y += 0.3 * air + 0.1 * air; if (!still) { hip.x += 0.008 * hard * Math.sin(t * 43); hip.y += 0.008 * hard * Math.sin(t * 37); } brow.set(run.raging ? 0.85 : hard > 0.3 ? 0.4 : 0.08, run.raging ? 1 : hard > 0.3 ? -0.9 : 0.2); if (since > 0) aim.set(-0.55, 0.6, 0.1); else aim.copy(at).sub(hip).normalize(); }
    body.updateMatrixWorld(true); const holds = aim.lengthSq() > 0;
    if (holds) { aim.normalize(); gun.position.copy(hip); gun.quaternion.setFromUnitVectors(V(0, 0, 1), aim); gun.updateMatrixWorld(true); mate.touch(1, gun.localToWorld(V(0, -0.1, -0.13)), 0.7); mate.touch(0, gun.localToWorld(V(0, -0.1, 0.1)), 0.7); }
    else { gun.position.set(MATE.x - 0.28, 0.05, MATE.z + 0.42); gun.rotation.set(0, -1.9, 1.4); gun.updateMatrixWorld(true); }
    // The beam sags a little, and when it is overdone it whips.
    const on = this.grabs > 0.1 && run.open && !run.down; line.visible = on; this.round.value = run.raging ? 0.35 + 0.65 * run.strain : this.rage.value * 0.3; if (!on) return;
    const from = gun.localToWorld(V(0, 0, 0.3)), to = at.clone().addScaledVector(at.clone().sub(from).normalize(), -r * 0.95), dx = to.x - from.x, dy = to.y - from.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, wild = still ? 0 : 0.012 + 0.05 * run.strain;
    for (let i = 0; i < MOST; i++) { const q = i / (MOST - 1), b = Math.sin(q * Math.PI), o = b * (-0.1 * (1 - air) * Math.sign(nx || 1) * 0.5 + wild * Math.sin(q * 11 - t * 34)), w = 0.035 + 0.03 * q + 0.012 * run.strain, x = from.x + dx * q + nx * o, y = from.y + dy * q + ny * o, z = from.z + (to.z - from.z) * q + 0.02; this.at.setXYZ(i * 2, x + nx * w, y + ny * w, z); this.at.setXYZ(i * 2 + 1, x - nx * w, y - ny * w, z); this.side.setXY(i * 2, -1, q * l); this.side.setXY(i * 2 + 1, 1, q * l); }
    this.at.needsUpdate = true; this.side.needsUpdate = true;
  }

  /** The funnel has done its job, pops out of the muzzle and comes down on a head. */
  private poseFunnel(since: number, mouth: T.Vector3, tilt: number): void {
    const { funnel, mate } = this, k = Math.max(0, Math.min(1, (since - IN - 0.05) / 0.85)); mate.hat(k < 1);
    if (!k) { funnel.position.copy(mouth); funnel.rotation.set(0, 0, tilt - Math.PI / 2); return; }
    mate.head.updateWorldMatrix(true, false); const top = mate.head.localToWorld(V(0, 0.36, 0.01));
    funnel.position.lerpVectors(mouth, top, k); funnel.position.y += Math.sin(k * Math.PI) * 0.75; funnel.position.z += Math.sin(k * Math.PI) * 0.2;
    if (k < 1) funnel.rotation.set(0, 0, tilt - Math.PI / 2 - (Math.PI * 3 + tilt - Math.PI / 2) * k); else { mate.head.getWorldQuaternion(funnel.quaternion); funnel.quaternion.multiply(new T.Quaternion().setFromAxisAngle(V(1), Math.PI + 0.12)); }
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const m of [this.orb, this.glare, this.rays, this.line, this.guide, this.marks, this.leak, this.cannon, this.cradle]) m.visible = true;
    this.tongues.count = this.rings.count = 1;
    this.smoke.add(0, 1, 0, 0, 0, 0.01, 1, [0, 0, 0, 0]); this.smoke.update(0.01); this.shaft.show(); this.run = null;
  }
}
