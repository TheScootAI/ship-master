import * as T from 'three/webgpu';
import { Fn, attribute, float, mix, normalView, positionGeometry, positionLocal, positionViewDirection, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { BIG, DOWN, IN, REACH, UP, WIDE, type Dot, type GlowRun } from '../game/glow';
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

// The bright room: a light that is far too big hangs over the cannon it belongs in. One meter is one unit, the floor is at zero, and the light,
// the line and the cannon are all in the plane z = 0, which faces you. Behind it, on a step, two of the crew make the best of it.

const FOV = 27, PITCH = 0.13;
const FRAME = { w: 2.42, low: -0.02, high: 3.34 };
const HOLE = 0.74, LIES = 0.56, STAND = -0.16; // the shaft, how high the cannon lies, and where what it turns around is
const STEP = { y: 0.52, front: -0.82, back: -2.3 }, WALL = -2.42;
const MOST = 380, RINGS = 16, TONGUES = 8;
const GARY = { x: -0.74, z: -1.42, turn: 0.3 }, MATE = { x: 0.86, z: -1.3 };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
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
  private lamp = new T.DirectionalLight(0xb4cce0, 1.1); private air = new T.HemisphereLight(0xc8d6e4, 0x4a4034, 0.5);
  private orb: T.Mesh; private glare: T.Mesh; private rays: T.Mesh; private clock = uniform(0); private heat = uniform(1); private hurt = uniform(0);
  private tongues: T.InstancedMesh; private hot: T.InstancedBufferAttribute;
  private rings: T.InstancedMesh; private held = uniform(0);
  private line: T.Mesh; private at: T.BufferAttribute; private side: T.BufferAttribute; private round = uniform(0); private tip: T.Mesh; private guide: T.Mesh; private shows = uniform(0);
  private ash: T.Mesh; private ashAt: T.BufferAttribute; private gone = uniform(1);
  private gary = new Person(1); private face = new Face(0xd8d4c8, true, 1, 1.5, 4); private shades: T.Mesh; private marks: T.Mesh; private foil: T.Mesh;
  private mate = new Person(3, true); private brow = new Face(0x7a4a1c, true, 3, 1.5); private stick: T.Mesh; private crust: T.MeshStandardMaterial; private flame: T.Mesh;
  private sparks: Bits; private motes: Bits; private smoke = new Puffs(60);
  private run: GlowRun | null = null; private last = 0; private shrink = BIG; private jolt = 0; private broke = -9; private closed = 0; private toast = 0; private lit = -9; private puffed = 0; private ready = false;
  private aims: { c: T.PerspectiveCamera; y: number; far: number }[] = [];
  private o = new T.Object3D();

  constructor() {
    const { scene, look3, sun, near, lamp } = this;
    scene.background = new T.Color(0x07090c); scene.environment = reflections(); scene.environmentIntensity = 0.3;
    // The light itself throws the shadows of everybody behind it against the wall.
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4; sun.shadow.camera.near = 0.3; sun.shadow.camera.far = 6;
    lamp.position.set(-1.5, 2.6, 5); scene.add(sun, sun.target, near, lamp, this.air);
    this.buildRoom(); scene.add(this.shaft.group);
    const solid = (g: T.BufferGeometry, to: T.Object3D, m: T.Material = look3) => { const q = new T.Mesh(g, m); q.castShadow = q.receiveShadow = true; to.add(q); return q; };

    solid(quasar(), this.cannon); this.cannon.add(this.shine.group); scene.add(this.cannon);
    const c = new Batch(), yellow: Coat = { hex: 0xd6a51a, rough: 0.5, metal: 0.15, worn: 0.8 }, iron: Coat = { hex: 0x3a4246, rough: 0.45, metal: 0.55, worn: 0.7 };
    for (const s of [-1, 1]) { c.add(iron, rod([0, 0, s * 0.1], [-0.2, -LIES, s * 0.2], 0.024, 10), rod([0, 0, s * 0.1], [0.2, -LIES, s * 0.2], 0.024, 10)); c.add(yellow, ball(0.05, 0, 0, s * 0.1, 1, 1, 0.45, 16), rod([-0.1, -0.3, s * 0.152], [0.1, -0.3, s * 0.152], 0.015, 8)); }
    c.add(iron, block(0, -LIES + 0.02, 0, 0.64, 0.05, 0.5, 0.012)); this.cradle = solid(c.build(), scene);
    // What gets out when it does not really fit.
    const seam = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), f = uv().sub(0.5).mul(2), flick = texture(grime, vec2(uv().x.mul(1.3).add(this.clock.mul(0.9)), uv().y.mul(0.4).sub(this.clock.mul(0.35)))).r;
    seam.colorNode = vec3(4.2, 2.7, 0.9).mul(smoothstep(1, 0.1, f.y.abs()).pow(2)).mul(smoothstep(1, 0.7, f.x.abs())).mul(smoothstep(0.42, 0.75, flick)).mul(this.hurt);
    this.leak = new T.Mesh(new T.PlaneGeometry(1.25, 0.5), seam); this.leak.position.set(0.02, 0.03, 0.14); this.leak.renderOrder = 6; this.cannon.add(this.leak);

    // The light: a ball of white threads, the glare around it, and its tongues.
    const { clock, heat } = this, thread = (q: T.Node<'vec2'>, k: number) => { const n = texture(grime, q).r.sub(0.5).abs(); return smoothstep(0.13 * k, 0, n); };
    const orb = new T.MeshBasicNodeMaterial({ fog: false }), p = positionLocal, face = normalView.dot(positionViewDirection).clamp(0, 1), spin = clock.mul(0.13);
    orb.colorNode = Fn(() => {
      const a = thread(p.xy.mul(0.26).add(vec2(spin, p.z.mul(0.11))) as never, 0.7), b = thread(p.yx.mul(0.41).sub(vec2(spin.mul(1.4), p.z.mul(0.15).add(0.3))) as never, 0.6), body = mix(vec3(1.25, 0.34, 0.03), vec3(1.15, 0.66, 0.16), face.pow(0.7));
      return body.add(vec3(2.6, 1.9, 0.85).mul(a.max(b.mul(0.8))).mul(face.mul(0.6).add(0.4))).add(vec3(0.5, 0.42, 0.22).mul(face.pow(5)));
    })();
    this.orb = new T.Mesh(new T.IcosahedronGeometry(1, 5), orb); this.orb.renderOrder = 2; scene.add(this.orb);
    const halo = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), h = f.length().mul(3.2), turn = f.y.atan(f.x);
    halo.colorNode = vec3(1, 0.7, 0.3).mul(h.sub(0.9).max(0).mul(-2.6).exp().mul(0.5)).mul(smoothstep(1, 0.5, f.length())).mul(heat);
    this.glare = new T.Mesh(new T.PlaneGeometry(6.4, 6.4), halo); this.glare.renderOrder = 1; scene.add(this.glare);
    const ray = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    ray.colorNode = vec3(1, 0.72, 0.32).mul(turn.mul(7).add(clock.mul(0.5)).sin().mul(turn.mul(4).sub(clock.mul(0.33)).sin()).max(0).pow(2)).mul(smoothstep(1, 0.25, f.length()).pow(2)).mul(smoothstep(0.24, 0.34, f.length())).mul(0.2).mul(heat);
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
    const ribbon = (color: T.Node<'vec3'>, opacity: T.Node<'float'>, order: number): [T.Mesh, T.BufferAttribute, T.BufferAttribute] => {
      const g = new T.BufferGeometry(), at = new T.BufferAttribute(new Float32Array(MOST * 6), 3), side = new T.BufferAttribute(new Float32Array(MOST * 4), 2), ids: number[] = []; for (let i = 0; i < MOST - 1; i++) ids.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      g.setAttribute('position', at); g.setAttribute('uv', side); g.setIndex(ids); g.setDrawRange(0, 0); const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, side: T.DoubleSide }); m.colorNode = color as never; m.opacityNode = opacity as never; const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; scene.add(o); return [o, at, side];
    };
    const across = uv().x.abs(), core = smoothstep(0.5, 0.3, across), beat = uv().y.mul(9).sub(clock.mul(7)).sin().mul(0.2).add(0.9);
    [this.line, this.at, this.side] = ribbon(mix(vec3(0, 0.05, 0.32), mix(vec3(0.35, 2.2, 5), vec3(2.6, 5, 6), this.round), core.mul(beat)) as never, smoothstep(1, 0.62, across) as never, 7);
    [this.ash, this.ashAt] = ribbon(mix(vec3(2.6, 0.3, 0.03), vec3(6, 3, 0.7), core) as never, smoothstep(1, 0.3, across).mul(this.gone.oneMinus()) as never, 7);
    const dot = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }), d = f.length(); dot.colorNode = mix(vec3(0.5, 2.4, 5), vec3(6, 6, 6), smoothstep(0.5, 0.3, d)); dot.opacityNode = smoothstep(1, 0.4, d); this.tip = new T.Mesh(new T.PlaneGeometry(0.11, 0.11), dot); this.tip.renderOrder = 8; scene.add(this.tip);
    // How it is done, until the first ring is on: a dashed way around it, and a dot that goes ahead.
    const show = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }), q = positionGeometry.xy, off = q.length(), a = q.x.atan(q.y).div(6.2832), lead = clock.mul(0.42).fract(), behind = lead.sub(a).fract(), knob = smoothstep(0.1, 0.08, vec2(off.sub(1), behind.add(0.5).fract().sub(0.5).mul(6.28)).length());
    show.colorNode = mix(vec3(0.02, 0.1, 0.4), vec3(1.2, 3.6, 5), smoothstep(0.03, 0.018, off.sub(1).abs()).max(knob)); show.opacityNode = smoothstep(0.045, 0.032, off.sub(1).abs()).mul(smoothstep(0.34, 0.3, a.mul(26).fract().sub(0.5).abs())).mul(0.45).add(smoothstep(0.05, 0.035, off.sub(1).abs()).mul(smoothstep(0.3, 0, behind))).max(knob).clamp(0, 1).mul(this.shows);
    this.guide = new T.Mesh(new T.RingGeometry(0.85, 1.15, 72, 1), show); this.guide.renderOrder = 6; scene.add(this.guide);

    [this.shades, this.marks, this.foil] = this.dressGary(); [this.stick, this.crust, this.flame] = this.dressMate();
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

  /** Whoever tells you what to do has brought marshmallows. */
  private dressMate(): [T.Mesh, T.MeshStandardMaterial, T.Mesh] {
    const { mate, brow, look3, scene } = this, lens = new Batch(); mate.head.add(brow.group); scene.add(mate.body); mate.body.rotation.y = Math.PI + MATE.x * -0.55; mate.body.position.set(MATE.x, STEP.y, MATE.z);
    lens.add({ hex: 0x1a1c1e, rough: 0.5, metal: 0.3 }, ...[-1, 1].map((s) => rod([s * 0.036, 0.113, -0.1], [s * 0.036, 0.113, -0.124], 0.032, 18)), block(0, 0.116, -0.112, 0.02, 0.014, 0.014, 0.002), ...[-1, 1].map((s) => bend([[s * 0.066, 0.113, -0.1], [s * 0.094, 0.115, -0.03], [s * 0.092, 0.12, 0.06]], 0.01, 6, 8))); lens.add({ hex: 0x1d5a34, rough: 0.08, metal: 0.4, glow: 0.05 }, ...[-1, 1].map((s) => rod([s * 0.036, 0.113, -0.1235], [s * 0.036, 0.113, -0.126], 0.026, 18))); const g = new T.Mesh(lens.build(), look3); g.castShadow = true; mate.head.add(g);
    const stick = new T.Mesh(new Batch().add({ hex: 0x8a6a42, rough: 0.8, metal: 0 }, rod([0, 0, -0.12], [0, 0, 0.5], 0.007, 7)).build(), look3); stick.castShadow = true; scene.add(stick);
    const crust = new T.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.8 }), marsh = new T.Mesh(drum([[0, -0.034], [0.026, -0.034], [0.033, -0.024], [0.034, 0.02], [0.028, 0.034], [0, 0.036]], 18).rotateX(Math.PI / 2).translate(0, 0, 0.5), crust); marsh.castShadow = true; stick.add(marsh);
    const burn = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), q = uv(), x = q.x.sub(0.5).mul(2), n = texture(grime, vec2(q.x.mul(0.3), q.y.mul(0.35).sub(this.clock.mul(0.9)))).r, body = smoothstep(1, 0.2, x.add(n.sub(0.5).mul(q.y)).abs().mul(2.1).add(q.y.pow(1.5)).add(smoothstep(0.15, 0, q.y))); burn.colorNode = mix(vec3(3.4, 0.9, 0.1), vec3(5, 3.4, 1.2), body).mul(body);
    const flame = new T.Mesh(new T.PlaneGeometry(0.16, 0.26).translate(0, 0.09, 0), burn); flame.renderOrder = 5; flame.visible = false; scene.add(flame); return [stick, crust, flame];
  }

  private buildRoom(): void {
    const { scene } = this, b = new Batch(), W = 2.5, lead: Coat = { hex: 0x2b333b, tile: 'wall', rough: 0.62, metal: 0.35, scale: 0.9 }, steel: Coat = { hex: 0x1c2226, rough: 0.5, metal: 0.55 }, hazard: Coat = { hex: 0xc79a16, tile: 'hazard', rough: 0.6, scale: 0.28 };
    const floor = new T.Shape([[-W, -3], [W, -3], [W, 2.4], [-W, 2.4]].map(([x, y]) => new T.Vector2(x, y))), hole = new T.Path(); hole.absarc(0, 0, HOLE, 0, Math.PI * 2, true); floor.holes.push(hole);
    b.add({ hex: 0x555f64, tile: 'floor', rough: 0.5, metal: 0.4, scale: 0.8 }, bare(new T.ShapeGeometry(floor, 48).rotateX(-Math.PI / 2))); b.add(hazard, bare(new T.RingGeometry(HOLE + 0.08, HOLE + 0.17, 64).rotateX(-Math.PI / 2)).translate(0, 0.004, 0));
    // The step that they watch from, and the wall behind it: lead, in big plates with bolts.
    b.add({ hex: 0x3a4348, tile: 'tread', rough: 0.55, metal: 0.45, scale: 0.5 }, block(0, STEP.y - 0.03, (STEP.front + STEP.back) / 2, W * 2, 0.06, STEP.front - STEP.back, 0.008)); b.add(hazard, block(0, STEP.y - 0.06, STEP.front + 0.012, W * 2, 0.1, 0.03, 0.005)); b.add(lead, block(0, STEP.y / 2 - 0.05, STEP.front - 0.02, W * 2, STEP.y - 0.1, 0.04, 0.005));
    b.add(lead, block(0, 2.6, WALL - 0.1, W * 2, 5.4, 0.16, 0.01)); for (const x of [-1.5, 0, 1.5]) b.add(steel, block(x, 2.6, WALL + 0.02, 0.12, 5, 0.1, 0.015)); for (const y of [1.0, 2.9]) b.add(steel, block(0, y, WALL + 0.03, W * 2, 0.1, 0.1, 0.015)); b.add({ hex: 0x9aa2a6, rough: 0.3, metal: 0.8 }, ...[-1.5, 0, 1.5].flatMap((x) => [1, 2.9].flatMap((y) => [-0.2, 0.2].map((d) => ball(0.022, x + d, y, WALL + 0.085, 1, 1, 0.5, 8)))));
    for (const s of [-1, 1]) { b.add(lead, block(s * (W - 0.9), 2, -0.9, 0.1, 5, 3.4, 0.01)); b.add(steel, ...[-0.3, 0.55].map((z) => block(s * (W - 0.98), 2, z, 0.12, 5, 0.16, 0.02))); b.add({ hex: 0xd6ecff, glow: 2.2 }, block(s * (W - 0.97), 1.6, 0.12, 0.03, 0.9, 0.05, 0.008)); }
    // Pipes, and a thick hose to the cradle.
    b.add({ hex: 0x8d5a30, rough: 0.35, metal: 0.8 }, ...[0, 1, 2].map((i) => rod([-1.0 + i * 0.1, 3.0, WALL + 0.1], [-1.0 + i * 0.1, 5, WALL + 0.1], 0.03, 10))); b.add({ hex: 0x15181a, rough: 0.8 }, bend([[1.5, 0.05, -0.6], [1.2, 0.04, -0.1], [1.0, 0.05, 0.25], [0.82, 0.05, 0.1]], 0.035, 8, 24));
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
    if (run !== this.run) { this.run = run; this.last = t; this.shrink = run.size; this.jolt = 0; this.broke = run.brokeAt; this.closed = run.closed.length; this.toast = 0; this.lit = -9; this.puffed = 0; this.gone.value = 1; for (const b of [this.sparks, this.motes]) b.clear(); this.smoke.clear(); }
    const step = Math.min(0.5, Math.max(0, t - this.last)); this.last = t; this.clock.value = still ? 3 : t % 600;
    const since = run.since, share = run.rings / run.total, leaks = since > 0 ? 1 - share : 0;
    const sunk = this.shaft.update(run.leaving, this.camera);

    // The cannon: it looks up, swallows, lies down again, and is not comfortable with it.
    const raise = smooth(0, UP, since) * (1 - smooth(IN + 0.25, DOWN, since)), full = since > IN, upset = full && !still ? (0.25 + leaks * 1.5) * (0.5 + 0.5 * Math.sin(t * 2.3)) : 0, gulp = full ? Math.exp(-(since - IN) * 5) * Math.sin((since - IN) * 26) : 0, tilt = raise * 1.12 + 0.04 * gulp + 0.012 * upset * Math.sin(t * 47);
    this.cannon.position.set(STAND + 0.006 * upset * Math.sin(t * 61) - 0.05 * Math.max(0, gulp) * Math.cos(tilt), LIES - sunk + 0.006 * upset * Math.sin(t * 53), 0); this.cannon.rotation.z = tilt; this.cradle.position.set(STAND, LIES - sunk, 0); this.cannon.visible = this.cradle.visible = sunk < 9;

    // The light.
    this.shrink += (run.size - this.shrink) * (1 - Math.exp(-step * 7));
    const hit = run.closed.length ? t - run.closed[run.closed.length - 1].at : 9, squeeze = still ? 0 : 0.12 * Math.exp(-hit * 7) * Math.cos(hit * 22), goes = smooth(UP - 0.15, IN, since), mouth = V(STAND + Math.cos(tilt) * (MUZZLE + 0.3), LIES + Math.sin(tilt) * (MUZZLE + 0.3), 0), inside = V(STAND + Math.cos(tilt) * GLASS, LIES + Math.sin(tilt) * GLASS, 0), at = V(run.at.x, run.at.y, 0);
    if (since > 0) { at.lerp(mouth, smooth(0, UP, since)); at.lerp(inside, goes * goes); if (leaks && !still && since < IN) at.x += 0.02 * leaks * Math.sin(t * 50); }
    const r = Math.max(0.001, (this.shrink * (1 + squeeze) * (still ? 1 : 1 + 0.012 * Math.sin(t * 9))) * (1 - goes ** 3 * 0.93)), shown = since < IN;
    this.orb.visible = shown; this.orb.position.copy(at); this.orb.scale.set(r * (1 - squeeze * 0.5), r * (1 + squeeze * 0.5), r); if (goes > 0) { this.orb.scale.set(r * (1 - goes * 0.4), r * (1 + goes * 0.7), r); this.orb.rotation.z = tilt - Math.PI / 2; } else this.orb.rotation.set(t * 0.2 * +!still, t * 0.31 * +!still, 0);
    const power = shown ? 0.3 + 0.7 * (1 - share) * (1 - goes) : 0, blink = still ? 1 : 1 + 0.05 * Math.sin(t * 23) * Math.sin(t * 7.1);
    for (const o of [this.glare, this.rays]) { o.visible = shown; o.position.set(at.x, at.y, o === this.glare ? -0.02 : -0.04); o.scale.setScalar(r); } this.heat.value = (0.55 + 0.45 * power) * blink;
    // Once it is in there, the glass is the only lamp left.
    const after = smooth(IN - 0.3, IN - 0.05, since), tube = V(STAND + Math.cos(tilt) * GLASS, LIES - sunk + Math.sin(tilt) * GLASS + 0.4, 0.5), glow = after * (0.75 + 0.25 * Math.sin(t * 5 + Math.sin(t * 13)) * +!still);
    this.sun.position.set(at.x, at.y, 0.12); this.sun.target.position.set(at.x * 0.6, at.y - 0.5, -2.4); this.sun.intensity = shown ? 30 * power * blink : 0;
    this.near.position.set(at.x, at.y - 0.1, 0.55).lerp(tube, after); this.near.intensity = 6 * (power * blink * (1 - after) + glow * +(sunk < 2));
    this.air.intensity = 0.3 + 0.4 * power + 0.35 * after; this.lamp.intensity = 1.0 + 0.1 * after; this.scene.environmentIntensity = 0.18 + 0.25 * power;
    this.shine.lit.value = glow; this.shine.full.value = after ? 1 : share * 0.96; this.hurt.value = after * leaks * 1.3 * +(sunk < 2); this.leak.visible = leaks > 0 && full;

    this.poseTongues(run, r, at); this.poseRings(run, r, at, step, still); this.poseLine(run, still); this.fly(run, r, at, still);
    this.guide.visible = this.shows.value > 0.01; this.shows.value += ((run.open && !run.closed.length && !run.snaps && run.line.length < 6 ? 1 : 0) - this.shows.value) * (1 - Math.exp(-step * 9)); this.guide.position.set(run.at.x, run.at.y, 0); this.guide.scale.setScalar(run.size + 0.17);
    this.poseGary(run, t, since, still); this.poseMate(run, t, since, step, still, at, r);
    this.sparks.update(step, 2.5); this.motes.update(step, 0); this.smoke.update(step, this.camera.quaternion);
    this.jolt *= Math.exp(-step * 9); const shake = still ? 0 : this.jolt * 0.02 + 0.045 * this.shaft.shakes + 0.004 * leaks * after; this.look(shake * Math.sin(t * 91), shake * Math.sin(t * 77));
  }

  private matrix(mesh: T.InstancedMesh, i: number): void { this.o.updateMatrix(); mesh.setMatrixAt(i, this.o.matrix); }

  private poseTongues(run: GlowRun, r: number, at: T.Vector3): void {
    const { tongues, o, hot } = this, t = run.time; let n = 0;
    for (const f of run.flares) {
      if (n >= TONGUES) break;
      const out = run.out(f), soon = t < f.outAt ? smooth(f.warnAt, f.warnAt + 0.2, t) * (0.72 + 0.28 * Math.sin((t - f.warnAt) * 26)) : 0;
      o.position.set(at.x + Math.cos(f.angle) * r * 0.93, at.y + Math.sin(f.angle) * r * 0.93, 0.05); o.rotation.set(0, 0, f.angle); o.scale.set((REACH + r * 0.07) * (soon ? 1 : Math.max(0.05, out)), WIDE * 6.2, 1); this.matrix(tongues, n); hot.setXYZ(n, out, soon, chance(f.id)); n++;
    }
    tongues.count = n; if (n) { tongues.instanceMatrix.needsUpdate = true; hot.needsUpdate = true; }
  }

  private poseRings(run: GlowRun, r: number, at: T.Vector3, dt: number, still: boolean): void {
    const { rings, o } = this, t = run.time; let n = 0;
    this.held.value = this.held.value * Math.exp(-dt * 6);
    if (run.closed.length > this.closed) { this.held.value = 1; this.jolt = Math.min(1, this.jolt + 0.35); const c = run.closed[run.closed.length - 1]; for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283, v = -0.6 - chance(i + t) * 0.8; this.motes.add({ x: run.at.x + Math.cos(a) * c.r, y: run.at.y + Math.sin(a) * c.r, z: 0.06, vx: Math.cos(a + c.way * 1.2) * v, vy: Math.sin(a + c.way * 1.2) * v, life: 0.3 + 0.25 * chance(i * 3 + t), size: 1 }); } }
    this.closed = run.closed.length;
    if (run.since < IN) run.closed.slice(-RINGS + 1).forEach((c, i) => {
      const age = t - c.at, k = smooth(0, 0.26, age), a = still ? 0 : (age - 0.2) * (0.5 + 0.12 * (i % 3)) * (i % 2 ? 1 : -1), tip = k * (0.95 + 0.25 * (i % 3));
      o.position.copy(at); o.rotation.set(tip * Math.cos(i * 2.4 + a), tip * Math.sin(i * 2.4 + a), 0); o.scale.setScalar(c.r + (r * (1.05 + 0.012 * (i % 5)) - c.r) * k); this.matrix(rings, n++);
    });
    const off = t - run.looseAt; if (off < 0.5) { o.position.copy(at); o.rotation.set(0.5 + off * 3, off * 2, 0); o.scale.setScalar(r * 1.05 + off * 3.4); this.matrix(rings, n++); } // one that it has shaken off
    rings.count = n; if (n) rings.instanceMatrix.needsUpdate = true;
  }

  /** A band along some points, `wide` to each side. */
  private lay(mesh: T.Mesh, at: T.BufferAttribute, side: T.BufferAttribute | null, line: Dot[], wide: number): void {
    const n = Math.min(MOST, line.length), from = line.length - n; let long = 0;
    for (let i = 0; i < n; i++) {
      const p = line[from + i], a = line[Math.max(from, from + i - 1)], b = line[Math.min(line.length - 1, from + i + 1)], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, w = wide * Math.min(1, 0.35 + i / 10);
      at.setXYZ(i * 2, p.x - (dy / d) * w, p.y + (dx / d) * w, 0.07); at.setXYZ(i * 2 + 1, p.x + (dy / d) * w, p.y - (dx / d) * w, 0.07); long += Math.hypot(p.x - a.x, p.y - a.y); side?.setXY(i * 2, -1, long); side?.setXY(i * 2 + 1, 1, long);
    }
    mesh.geometry.setDrawRange(0, n > 1 ? (n - 1) * 6 : 0); mesh.visible = n > 1; if (n > 1) { at.needsUpdate = true; if (side) side.needsUpdate = true; }
  }
  private poseLine(run: GlowRun, still: boolean): void {
    this.lay(this.line, this.at, this.side, run.line, 0.03); this.round.value = run.round ** 3;
    const f = run.line.at(-1); this.tip.visible = !!f && run.open; if (f) this.tip.position.set(f.x, f.y, 0.08);
    const age = run.time - run.brokeAt;
    if (run.brokeAt > this.broke) { this.broke = run.brokeAt; this.lay(this.ash, this.ashAt, this.ash.geometry.attributes.uv as T.BufferAttribute, run.snapped, 0.036); this.jolt = Math.min(1, this.jolt + 0.5); if (!still) run.snapped.forEach((p, i) => { if (i % 3 === 0) this.sparks.add({ x: p.x, y: p.y, z: 0.08, vx: (chance(i + run.time) - 0.5) * 1.6, vy: 0.3 + chance(i * 2 + run.time) * 1.1, vz: 0.3, life: 0.3 + 0.35 * chance(i * 5), size: 0.9 }); }); }
    this.gone.value = Math.min(1, age / 0.28); if (age > 0.3) this.ash.visible = false;
  }

  /** What falls off it, and what comes out of the seams. */
  private fly(run: GlowRun, r: number, at: T.Vector3, still: boolean): void {
    const n = Math.floor(run.time * 24); if (still || n === this.puffed) return; this.puffed = n;
    if (run.since < IN) { const a = chance(n) * 6.283, v = 0.25 + 0.5 * chance(n + 5); this.sparks.add({ x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r, z: 0.02, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 0.25, life: 0.35 + 0.4 * chance(n + 9), size: 0.55 }); }
    else if (run.leaving < 0 && n % 3 === 0 && run.since > DOWN) { const x = STAND + (chance(n) - 0.6) * 0.9; this.smoke.add(x, LIES + 0.16, 0.05, 0.05, 0.28, 0.14, 1.3, [0.34, 0.33, 0.31, 0.16 + 0.2 * (1 - run.rings / run.total)]); if (run.rings < run.total) this.sparks.add({ x, y: LIES + 0.05, z: 0.12, vx: (chance(n + 2) - 0.5) * 1.5, vy: 0.8 + chance(n + 3), vz: 0.4, life: 0.5, size: 0.8 }); }
  }

  private poseGary(run: GlowRun, t: number, since: number, still: boolean): void {
    const { gary, face, shades, marks, foil } = this, k = still ? 0 : t, wakes = smooth(IN + 0.55, IN + 1.0, since), red = Math.min(1, t / 26); gary.lounge(k, wakes);
    face.tan(PALE, BURNT, since > 0 ? Math.max(0.55, red) : red);
    const off = since > IN + 0.9; shades.position.set(0, off ? 0.2 : 0.114, off ? -0.1 : -0.117); shades.rotation.x = off ? 0.5 : 0; marks.visible = off; face.set(off ? 0.35 + 0.35 * Math.abs(Math.sin(t * 9)) * +(since < 5) : 0.06, off ? 0.7 : -0.9, off ? 0 : 1);
    if (off) gary.head.rotation.set(0.02, 0.22 * Math.sin(since * 2.2), 0.05 * Math.sin(since * 3)); // where did it go?
    const body = gary.body; body.updateMatrixWorld(true); foil.position.set(0, 0.8 - 0.04 * wakes, 0.08 + 0.2 * wakes); foil.rotation.set(0.75 - 0.5 * wakes, 0, 0); foil.updateWorldMatrix(true, false);
    for (const i of [0, 1]) gary.touch(i, foil.localToWorld(V(i ? -0.2 : 0.2, 0.02, 0.02)), 0.9);
  }

  private poseMate(run: GlowRun, t: number, since: number, dt: number, still: boolean, at: T.Vector3, r: number): void {
    const { mate, brow, stick, crust, flame } = this, k = still ? 0 : t, { body } = mate, scared = run.time - run.brokeAt, out = run.flares.some((f) => t > f.outAt) ? 1 : 0;
    const shy = Math.max(0, 1 - Math.max(0, scared) / 0.9);
    if (since > IN + 0.1 && since < 6) { if (run.rings === run.total) { mate.rejoice(k); brow.set(0.8, -0.8); } else { mate.fidget(k, 0.1, 0.5, 0); brow.set(0.5, 1); } } else if (run.leaving > 0) { mate.watch(k, 0, 0); brow.set(0.1, 0.5); } else { mate.fidget(k * 0.35, 0.05 + 0.12 * shy, 0.15, 0); brow.set(shy > 0.3 ? 0.8 : out ? 0.35 : 0.12, shy > 0.3 ? 1 : -0.3); }
    body.updateMatrixWorld(true);
    // The marshmallow goes as near as it can. What comes near enough burns.
    const hold = since < IN + 0.1; stick.visible = true;
    const hand = V(MATE.x - 0.3, STEP.y + 1.06 + 0.02 * Math.sin(k * 2.1), MATE.z + 0.34), to = V(-0.62 + 0.18 * (at.x - r), 0.3 + 0.25 * (at.y - 2), 0.45).normalize();
    if (hold) { stick.position.copy(hand); stick.quaternion.setFromUnitVectors(V(0, 0, 1), to); mate.touch(1, hand, 0.7); mate.touch(0, V(MATE.x + 0.2, STEP.y + 1.02, MATE.z + 0.06), 0.3); } else { stick.position.set(MATE.x - 0.34, STEP.y + 0.02, MATE.z + 0.16); stick.rotation.set(0, -1.9, 0); }
    if (run.open) this.toast = Math.min(1, this.toast + dt / 24); if (run.snaps && this.lit < 0) this.lit = run.brokeAt + 0.15;
    const burns = this.lit > 0 && t > this.lit && t < this.lit + 3.2; if (this.lit > 0 && t > this.lit + 0.8) this.toast = 1.6; crust.color.setHex(0xfff6e8).lerp(new T.Color(0xb06a22), Math.min(1, this.toast)).lerp(new T.Color(0x14100c), Math.max(0, (this.toast - 1) / 0.6));
    flame.visible = burns && hold; if (burns) { stick.updateMatrixWorld(true); flame.position.copy(stick.localToWorld(V(0, 0.01, 0.5))); flame.quaternion.copy(this.camera.quaternion); }
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const m of [this.orb, this.glare, this.rays, this.line, this.ash, this.tip, this.guide, this.flame, this.marks, this.leak, this.cannon, this.cradle]) m.visible = true;
    this.line.geometry.setDrawRange(0, 6); this.ash.geometry.setDrawRange(0, 6); this.tongues.count = this.rings.count = 1;
    this.smoke.add(0, 1, 0, 0, 0, 0.01, 1, [0, 0, 0, 0]); this.smoke.update(0.01); this.shaft.show(); this.run = null;
  }
}
