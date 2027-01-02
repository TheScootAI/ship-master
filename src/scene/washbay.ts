import * as T from 'three/webgpu';
import { Fn, cameraPosition, float, mix, positionWorld, smoothstep, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { ARMS, CELL, COLS, GLASS, IN, LEAVES, LOOSE, NOSES, OFF, OPENS, PAD, POD_UP, POD_X, PRINT, RISES, ROWS, SHUT, SITS, SPOT, TOLD, YELLS, loose, type WashRun } from '../game/wash';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { eagle1Shape, metalwork } from './eagle1';
import { drum, rod } from './emplacement';
import { ball, bare, bend, chance, Puffs } from './fillings';
import { block, stencil } from './gear';
import { EMPTY, alt, clock, deck, empty, fiery, fires, gone, heavensAlong, nebula, noise, paintWorld, sun } from './heavens';
import { LAMPS, jets, lampAt, packShape } from './hoverpack';
import { Batch, coating, type Coat } from './paint';
import { LOOKS, smooth } from './planet';
import { Bits } from './range';
import { Puffs as Glows } from './sparks';

// The long wall of the hangar bay, with its tall windows, seen from inside. One meter is one unit, the floor is at zero, the glass stands at
// z 0 and space is behind it. The middle window is yours. Two others wash the ones beside it, which you see at the start and never again.

const V3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const FAR = 11, DOWN = 0.07, NEXT = GLASS.half * 2 + 0.8; // how far the camera is, how steeply it looks down, and how far it is from window to window
/** What has to be in the picture: at the start, while you wash, and at the end. */
const VIEWS = [[[-4.1, 0, 1.2], [4.1, 0, 1.2], [-4.1, 7, 0], [4.1, 7, 0]], [[-2, 0, 0.95], [2, 0, 0.95], [-2, 6.32, 0], [2, 6.32, 0]], [[-2.08, 0, 1.95], [2.08, 0, 1.95], [-2.08, 6.32, 0], [2.08, 6.32, 0]]];
const DARK: Coat = { hex: 0x23282c, rough: 0.48, metal: 0.5, worn: 0.4 }, WALL: Coat = { hex: 0x566069, tile: 'wall', rough: 0.55, metal: 0.35, scale: 0.9 }, YELLOW: Coat = { hex: 0xe0b21c, rough: 0.5, metal: 0.15 }, STEEL: Coat = { hex: 0x98a1a4, rough: 0.3, metal: 0.85 }, BLUE: Coat = { hex: 0x2f78b4, rough: 0.45, metal: 0.2 }, CREAM: Coat = { hex: 0xeadfc2, rough: 0.7, metal: 0 };
const POD = { x: POD_X, z: 0.98, r: 0.47, open: 1.0 };
/** Where somebody is who washes, in front of the glass, and where the pad is. */
const STANDS = 0.56, PADS = 0.07, GRIP = 0.17, TAKES = 0.95;
/** Dirt that is thicker than this is oil. One byte of the picture holds this much of it. */
const OIL = 5;
const Y = V3(0, 1, 0), M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), S = V3(), C = new T.Color();

interface One { body: T.Group; person: Person; face: Face; hook: T.Object3D; pack: T.Group; push: T.UniformNode<'float', number>; pad: T.Group; brush: T.Mesh }

export class WashBay {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(30, 1, 1, 120);
  readonly monitorCamera = new T.PerspectiveCamera(30, 0.82 / 0.56, 1, 120);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private coat = coating(false);
  /** What is on the glass: dirt, prints, how wet, and oil or soot. */
  private film = new T.DataTexture(new Uint8Array(COLS * ROWS * 4), COLS, ROWS); private filmed = -1; private sooty = new Uint8Array(COLS * ROWS);
  private glints = Array.from({ length: GLASS.cols * GLASS.rows }, () => uniform(-1)); private light = uniform(0);
  private crew: One[] = []; private chief: { body: T.Group; person: Person; face: Face };
  private lamps: T.InstancedMesh; private eagle = new T.Group(); private burn = uniform(1);
  private bucket = new T.Group(); private pod = new T.Group(); private door = new T.Group(); private hatch!: T.Mesh; private ring!: T.Mesh; private ringed = uniform(0);
  private day = new T.DirectionalLight(0xbfd8ff, 0); private blow = new T.PointLight(0x8fc4ff, 0, 4.5, 1.6);
  private before: T.Mesh[] = []; private after: T.Mesh[] = [];
  private puffs = new Puffs(110); private drops: Bits; private bubbles: Bits; private glows = new Glows(40);
  private run: WashRun | null = null; private last = 0; private lettered = false; private walked = 0; private from = V3(); private jolt = 0; private left = false; private sat = false; private since = 0; private home = V3(); private pace = [0, 0];

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x020304); scene.environment = reflections(); scene.environmentIntensity = 0.42;
    scene.add(new T.HemisphereLight(0xb9c6dc, 0x54422f, 0.5));
    const key = new T.DirectionalLight(0xffe0b4, 2.7); key.position.set(-3.6, 9.5, 8.5); key.target.position.set(0.2, 2.4, 0);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -3.6, right: 3.6, top: 4.6, bottom: -4, near: 3, far: 20 });
    this.day.position.set(1.4, 3.4, -6); this.day.target.position.set(0, 1.6, 2); scene.add(key, key.target, this.day, this.day.target, this.blow);
    this.film.magFilter = this.film.minFilter = T.LinearFilter; this.film.needsUpdate = true;
    this.buildOutside(); this.buildWall(); this.buildGlass(); this.buildFloorLights(); this.buildProps(); this.buildPod();

    const shape = packShape(), pad = this.padShape();
    const person = (i: number, hair: number, tash: boolean, vest: boolean) => { const p = new Person(i, vest), face = new Face(hair, tash, i % 4, 1.2), body = new T.Group(); p.head.add(face.group); body.rotation.order = 'YXZ'; body.add(p.body); scene.add(body); return { body, person: p, face }; };
    for (const [i, hair, tash] of [[1, 0x4a2f1c, true], [0, 0x17120f, false], [3, 0xa5592a, false]] as [number, number, boolean][]) {
      const one = person(i, hair, tash, false), hook = new T.Object3D(), pack = new T.Group(), fire = jets(), body = new T.Mesh(shape, this.coat); hook.position.set(0, 0.14, 0.1); one.person.strap(hook); body.castShadow = body.receiveShadow = true; pack.add(body, fire.mesh); scene.add(pack);
      const tool = new T.Group(), frame = new T.Mesh(pad.frame, this.coat), brush = new T.Mesh(pad.brush, this.coat); frame.castShadow = brush.castShadow = true; tool.add(frame, brush); scene.add(tool); one.person.glove(0xe8b323, 0xd79f17);
      this.crew.push({ ...one, hook, pack, push: fire.push, pad: tool, brush });
    }
    this.chief = person(2, 0x120d0a, true, true);
    this.lamps = new T.InstancedMesh(new T.SphereGeometry(0.013, 10, 8), new T.MeshBasicMaterial(), LAMPS * 3); this.lamps.frustumCulled = false; for (let i = 0; i < LAMPS * 3; i++) this.lamps.setColorAt(i, C.setRGB(0, 0, 0)); scene.add(this.lamps);
    this.drops = new Bits(new T.SphereGeometry(0.014, 6, 5), new T.MeshBasicMaterial({ color: new T.Color(0.55, 0.75, 0.95), transparent: true, opacity: 0.75 }), 90, (o, b) => o.scale.set(b.size, b.size * (1 + Math.min(2.5, Math.abs(b.vy) * 0.5)), b.size));
    const soap = fiery(new T.MeshBasicNodeMaterial({ fog: false })), rim = uv().sub(0.5).length().mul(2), hue = uv().x.mul(5).add(uv().y.mul(3)).add(time.mul(0.6));
    soap.fragmentNode = Fn(() => { const edge = smoothstep(0.62, 0.95, rim).mul(smoothstep(1, 0.96, rim)), spot = smoothstep(0.2, 0.06, uv().sub(vec2(0.34, 0.68)).length()); return vec4(vec3(hue.sin(), hue.add(2).sin(), hue.add(4).sin()).mul(0.22).add(0.5).mul(edge).add(vec3(1.3).mul(spot)), edge.mul(0.15)); })();
    this.bubbles = new Bits(new T.PlaneGeometry(1, 1), soap, 46, (o, b) => { o.position.x += 0.05 * Math.sin(b.age * 2.6 + b.spin); o.scale.setScalar(b.size * smooth(0, 0.25, b.age) * (b.age > b.life - 0.08 ? 1.35 : 1)); });
    this.bubbles.mesh.renderOrder = 9; scene.add(this.drops.mesh, this.bubbles.mesh, this.puffs.mesh, this.glows.mesh);
  }

  private add(b: Batch, to: T.Object3D = this.scene, shade = true): T.Mesh { const m = new T.Mesh(b.build(), this.coat); m.castShadow = m.receiveShadow = shade; to.add(m); return m; }

  private buildOutside(): void {
    const m = new T.MeshBasicNodeMaterial({ fog: false, depthWrite: false }), b = 0.3, s = Math.sin(b), c = Math.cos(b);
    m.fragmentNode = Fn(() => { const ray = positionWorld.sub(cameraPosition).normalize(), a = ray.x.mul(1.55), u = ray.y.mul(1.55).sub(1.0); return vec4(heavensAlong(vec3(a.mul(c).sub(u.mul(s)), a.mul(s).add(u.mul(c)), ray.z)).mul(1.1), 1); })();
    const sky = new T.Mesh(new T.PlaneGeometry(90, 90).translate(0, 4, -70), m); sky.renderOrder = -10; this.scene.add(sky);
    const paint = metalwork().clone() as T.MeshStandardNodeMaterial; paint.colorNode = (metalwork() as T.MeshStandardNodeMaterial).colorNode!.mul(2.6); // black against black would be lost
    const hull = new T.Mesh(eagle1Shape({ pods: false }), paint), fire = fiery(new T.MeshBasicNodeMaterial({ fog: false })), off = uv().x.sub(0.5).abs().mul(2), far = uv().y;
    fire.fragmentNode = Fn(() => vec4(mix(vec3(0.5, 1.1, 2.4), vec3(2.2, 2.4, 2.8), smoothstep(0.5, 0, off)).mul(smoothstep(1, 0.1, off.div(far.mul(0.6).add(0.3)))).mul(far.pow(2.2)).mul(this.burn), 0))();
    this.eagle.add(hull); for (const x of [-1.17, 1.17]) for (const turn of [0, Math.PI / 2]) this.eagle.add(new T.Mesh(new T.PlaneGeometry(1.1, 5).translate(0, -2.5, 0).rotateX(-Math.PI / 2).rotateZ(turn).translate(x, 1.13, 4.6), fire)); this.eagle.scale.setScalar(0.001); this.scene.add(this.eagle);
  }

  private buildWall(): void {
    const b = new Batch(), { half, low, high, cols, rows } = GLASS, w = (half * 2) / cols, h = (high - low) / rows, TOP = 9;
    for (const n of [-1, 0, 1]) {
      const x = n * NEXT, g = 0.16;
      b.add({ ...WALL, hex: 0x4c565e }, block(x, low / 2, -0.16, half * 2 + 0.34, low, 0.3, 0.01), block(x, (TOP + high) / 2, -0.16, half * 2 + 0.34, TOP - high, 0.3, 0.01));
      // The frame is flush with the glass, so that the pad goes over its edge. The bars are on the outside.
      b.add(DARK, block(x - half - g / 2, (low + high) / 2, -0.05, g, high - low + 2 * g, 0.14, 0.02), block(x + half + g / 2, (low + high) / 2, -0.05, g, high - low + 2 * g, 0.14, 0.02), block(x, low - g / 2, -0.05, half * 2, g, 0.14, 0.02), block(x, high + g / 2, -0.05, half * 2, g, 0.14, 0.02));
      b.add({ hex: 0x171b1e, rough: 0.95, metal: 0, worn: 0 }, ...Array.from({ length: cols - 1 }, (_, i) => block(x - half + (i + 1) * w, (low + high) / 2, -0.07, 0.1, high - low, 0.1, 0.012)), ...Array.from({ length: rows - 1 }, (_, i) => block(x, low + (i + 1) * h, -0.07, half * 2, 0.1, 0.1, 0.012)));
      b.add(STEEL, ...Array.from({ length: 9 }, (_, i) => [-1, 1].map((s) => drum([[0, 0], [0.022, 0], [0.018, 0.012], [0, 0.014]], 8).rotateX(Math.PI / 2).translate(x + s * (half + g / 2), low + 0.1 + (i * (high - low - 0.2)) / 8, 0.02))).flat());
      b.add({ ...YELLOW, tile: 'hazard', scale: 0.22 }, block(x, low - g - 0.1, 0, half * 2 + 0.1, 0.09, 0.012, 0.002));
    }
    for (const s of [-1, 1]) for (const n of [0.5, 1.5]) { const x = s * n * NEXT; b.add(WALL, block(x, TOP / 2, -0.1, 0.5, TOP, 0.34, 0.03)); b.add(DARK, block(x, TOP / 2, 0.1, 0.16, TOP, 0.1, 0.02)); b.add({ hex: 0xffc983, glow: 5 }, block(x, 3.3, 0.16, 0.05, 0.9, 0.03, 0.008)); }
    b.add({ hex: 0x565f64, tile: 'floor', rough: 0.34, metal: 0.45, scale: 0.8 }, block(0, -0.05, 3.4, 20, 0.1, 7.6, 0)); b.add(DARK, block(0, 0.08, 0.05, 20, 0.16, 0.1, 0.01)); b.add({ ...YELLOW, worn: 1 }, block(0, 0.002, 2.15, 20, 0.004, 0.07, 0));
    // The board over the window.
    b.add(DARK, block(0, 6.0, 0.05, 3.7, 0.5, 0.1, 0.02)); b.add(CREAM, block(0, 6.0, 0.103, 3.6, 0.4, 0.012, 0.004)); b.add(STEEL, ...[-1.2, 1.2].map((x) => block(x, 6.4, 0.04, 0.05, 0.5, 0.05, 0.005))); b.add({ hex: 0x14181a, rough: 0.35, metal: 0.3 }, block(1.28, 6.0, 0.112, 0.92, 0.32, 0.012, 0.004));
    for (const x of [-3.1, 3.1]) b.add({ hex: 0xbfe0ff, glow: 4 }, block(x, 7.1, 0.1, 1.9, 0.07, 0.1, 0.01));
    this.add(b);
  }

  /** What fingers have written in the dust (red), and what two faces leave behind (green). */
  private scribble(): T.CanvasTexture {
    const c = document.createElement('canvas'), W = (c.width = 608), H = (c.height = Math.round((W * (GLASS.high - GLASS.low)) / (GLASS.half * 2))), g = c.getContext('2d')!, k = W / (GLASS.half * 2), X = (x: number) => (x + GLASS.half) * k, Y_ = (y: number) => (GLASS.high - y) * k;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round'; g.filter = 'blur(1.1px)';
    const line = (ink: string, wide: number, ...pts: number[][]) => { g.strokeStyle = ink; g.lineWidth = wide * k; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y_(y)) : g.moveTo(X(x), Y_(y)))); g.stroke(); };
    /** Strokes for the letters, in a box of 1 by 1.4. */
    const ABC: Record<string, number[][][]> = { W: [[[0, 1.4], [0.25, 0], [0.5, 0.95], [0.78, 0], [1, 1.4]]], A: [[[0, 0], [0.5, 1.4], [1, 0]], [[0.2, 0.5], [0.82, 0.5]]], S: [[[0.95, 1.2], [0.6, 1.4], [0.15, 1.25], [0.12, 0.9], [0.5, 0.7], [0.9, 0.5], [0.85, 0.12], [0.4, 0], [0, 0.2]]], H: [[[0, 1.4], [0.04, 0]], [[0.9, 1.4], [0.94, 0]], [[0, 0.72], [0.92, 0.68]]], M: [[[0, 0], [0.1, 1.4], [0.5, 0.5], [0.9, 1.4], [1, 0]]], E: [[[0.9, 1.4], [0.05, 1.36], [0, 0], [0.9, 0.04]], [[0, 0.7], [0.7, 0.72]]], O: [[[0.5, 1.4], [0.1, 1.1], [0, 0.6], [0.2, 0.1], [0.6, 0], [0.95, 0.35], [0.95, 0.95], [0.55, 1.4]]], T: [[[0, 1.4], [1, 1.36]], [[0.5, 1.38], [0.46, 0]]], L: [[[0.05, 1.4], [0, 0], [0.85, 0.02]]], P: [[[0, 0], [0.05, 1.4], [0.7, 1.35], [0.9, 1], [0.6, 0.7], [0.05, 0.66]]] };
    const say = (text: string, x: number, y: number, size: number, lean = 0) => [...text].forEach((l, i) => { for (const s of ABC[l] ?? []) line('rgb(235,0,0)', 0.034, ...s.map(([a, b]) => { const dx = (i * 1.32 + a) * size, dy = (b + 0.1 * Math.sin(i * 2.3)) * size; return [x + dx * Math.cos(lean) - dy * Math.sin(lean), y + dx * Math.sin(lean) + dy * Math.cos(lean)]; })); });
    say('WASH', -1.55, 3.42, 0.24, 0.05); say('ME', -1.2, 2.93, 0.24, 0.05); say('HELP', 0.55, 4.45, 0.17, -0.07);
    // A smile, and somebody's points at a game for two.
    const ring = (x: number, y: number, r: number, a = 0, b = Math.PI * 2) => Array.from({ length: 25 }, (_, i) => { const q = a + ((b - a) * i) / 24; return [x + r * Math.cos(q), y + r * Math.sin(q)]; });
    line('rgb(225,0,0)', 0.032, ...ring(1.05, 3.25, 0.24)); line('rgb(225,0,0)', 0.032, ...ring(1.05, 3.25, 0.14, Math.PI * 1.12, Math.PI * 1.88)); for (const x of [0.97, 1.13]) line('rgb(225,0,0)', 0.045, [x, 3.33], [x, 3.335]);
    for (const x of [0.62, 0.84]) line('rgb(210,0,0)', 0.026, [x, 1.3], [x + 0.03, 1.92]); for (const y of [1.5, 1.71]) line('rgb(210,0,0)', 0.026, [0.42, y], [1.06, y + 0.03]); line('rgb(210,0,0)', 0.026, [0.47, 1.77], [0.58, 1.9]); line('rgb(210,0,0)', 0.026, [0.58, 1.77], [0.47, 1.9]); line('rgb(210,0,0)', 0.026, ...ring(0.74, 1.61, 0.06)); line('rgb(210,0,0)', 0.026, [0.91, 1.35], [1.03, 1.47]); line('rgb(210,0,0)', 0.026, [1.03, 1.35], [0.91, 1.47]);
    // Forehead, nose, mouth and two hands, on both sides.
    for (const s of [-1, 1]) {
      const cx = s * NOSES.x, blot = (x: number, y: number, a: number, b: number, v: number, turn = 0) => { g.fillStyle = `rgb(0,${v},0)`; g.beginPath(); g.ellipse(X(cx + x * 1.15), Y_(PRINT.y + y * 1.3), a * k * (a < 0.3 ? 1.35 : 1), b * k * (a < 0.3 ? 1.35 : 1), turn, 0, 7); g.fill(); };
      g.filter = 'blur(9px)'; blot(0, 0.02, 0.4, 0.3, 105); g.filter = 'blur(1px)'; // the fog of their breath
      blot(0, 0.19, 0.075, 0.03, 130); blot(0, 0.09, 0.024, 0.045, 230); blot(0, 0.065, 0.04, 0.022, 160); blot(0, -0.02, 0.055, 0.02, 200); blot(0, -0.055, 0.04, 0.016, 190); blot(-0.08, 0.03, 0.028, 0.045, 80); blot(0.08, 0.03, 0.028, 0.045, 80);
      for (const q of [-1, 1]) { blot(q * 0.27, -0.03, 0.042, 0.05, 190); for (let i = 0; i < 4; i++) blot(q * 0.27 + (i - 1.5) * 0.026, 0.07 + 0.012 * (i % 3 ? 1 : 0), 0.0105, 0.045, 215, (i - 1.5) * 0.12); blot(q * 0.27 - q * 0.058, -0.015, 0.012, 0.038, 200, -q * 0.6); }
    }
    const t = new T.CanvasTexture(c); t.anisotropy = 4; return t;
  }

  private buildGlass(): void {
    const { half, low, high, cols, rows } = GLASS, W = half * 2, H = high - low, marks = this.scribble(), idle = new T.DataTexture(new Uint8Array(16 * 20 * 4), 16, 20);
    for (let i = 0; i < 320; i++) { const x = i % 16, y = Math.floor(i / 16), done = y > 12 + 2 * Math.sin(x * 0.7) || (y > 6 && x < 6 + Math.sin(y)); idle.image.data![i * 4] = done ? 8 : 235; } idle.magFilter = idle.minFilter = T.LinearFilter; idle.needsUpdate = true;
    const glass = (film: T.Texture, mine: boolean) => {
      const m = fiery(new T.MeshBasicNodeMaterial({ fog: false })); m.depthWrite = true; // or the floor's mirror goes on to the horizon, as a bright line across the sky
      m.fragmentNode = Fn(() => {
        const at = uv(), p = vec2(at.x.mul(W), at.y.mul(H)), f = texture(film, at.add(vec2(noise(p.mul(0.9)).g, noise(p.mul(0.9).add(0.5)).g).sub(0.5).mul(mine ? 0.022 : 0.1))), ink = texture(marks, at);
        // Dust: thicker toward the bars of every pane, thin where old rain ran down, and with a grain.
        const q = vec2(at.x.mul(cols), at.y.mul(rows)).fract(), edge = q.x.min(q.x.oneMinus()).mul(W / cols).min(q.y.min(q.y.oneMinus()).mul(H / rows)), big = noise(p.mul(0.31)).r, runs = noise(vec2(p.x.mul(1.1).add(0.2), p.y.mul(0.07))).g, fine = noise(p.mul(0.93).add(0.3)).r, grain = noise(vec2(p.x.add(p.y.mul(0.4)), p.y.sub(p.x.mul(0.4))).mul(1.7)).g;
        const body = big.mul(0.4).add(runs.mul(0.34)).add(fine.mul(0.26)).sub(0.5).mul(1.1).add(0.8).add(smoothstep(0.2, 0, edge).mul(0.25)), had = f.r.mul(1.08), dirt = had.mul(body).mul(mine ? ink.r.mul(0.82).oneMinus() : float(1)).add(had.mul(grain.sub(0.5)).mul(0.14)).clamp(0, 1), rimmed = smoothstep(0.04, 0.3, had).mul(smoothstep(0.85, 0.35, had));
        const through = vec3(0.16, 0.21, 0.29).mul(smoothstep(0.9, 0, at.y).mul(0.7).add(0.3)), dust = vec3(0.235, 0.2, 0.145).mul(grain.mul(0.35).add(0.82)).mul(big.mul(0.4).add(runs.sub(0.5).mul(0.9)).add(0.8).max(0.3)).add(through.mul(dirt.oneMinus().mul(0.9).add(0.12))), cover = dirt.pow(0.7).mul(big.mul(0.22).add(runs.mul(0.14)).add(0.74)).min(0.97);
        // Oil, and soot.
        const oil = smoothstep(0.03, 0.3, f.a.mul(fine.mul(0.5).add(0.75))), slick = vec3(0.035, 0.022, 0.012).add(vec3(0.3, 0.27, 0.22).mul(smoothstep(0.62, 0.8, noise(p.mul(1.9).add(0.4)).g)).mul(0.5));
        // Faces, and the fog that they breathe on it.
        const print = f.g.mul(ink.g.add(0.14)).clamp(0, 1);
        // Suds: bubbles of two sizes that run down and go.
        const wet = f.b, slide = time.mul(0.045), foam = smoothstep(0.5, 0.74, noise(vec2(p.x.add(p.y.mul(0.35)).mul(0.87), p.y.sub(p.x.mul(0.35)).mul(0.87).add(slide))).r.mul(0.5).add(noise(p.mul(2.1).add(vec2(0.3, slide.mul(2)))).g.mul(0.5)).add(wet.mul(0.34)).sub(0.2)).mul(smoothstep(0.05, 0.6, wet)), drip = smoothstep(0.6, 0.78, noise(vec2(p.x.mul(1.3), p.y.mul(0.13).add(time.mul(0.05)))).r).mul(wet);
        // What is clean has lamps in it.
        const clean = had.oneMinus().mul(oil.oneMinus()).mul(print.oneMinus()).max(0), lean = p.x.add(p.y.mul(0.42)), lamp = smoothstep(0.16, 0, lean.sub(2.15).abs()).add(smoothstep(0.05, 0, lean.sub(2.48).abs()).mul(0.7)).add(smoothstep(0.1, 0, lean.sub(4.4).abs()).mul(0.6));
        let glint = float(0) as unknown as T.Node<'float'>;
        if (mine) this.glints.forEach((g, i) => { const c = i % cols, r = Math.floor(i / cols), on = smoothstep(0, 0.002, at.x.mul(cols).sub(c).mul(at.x.mul(cols).sub(c).oneMinus())).mul(smoothstep(0, 0.002, at.y.mul(rows).sub(r).mul(at.y.mul(rows).sub(r).oneMinus()))); glint = glint.add(smoothstep(0.2, 0, q.x.add(q.y.mul(0.5)).sub(g).abs()).pow(2).mul(on)) as unknown as T.Node<'float'>; });
        const a = cover.max(oil.mul(0.94)).max(print.mul(0.92)), color = mix(mix(mix(vec3(0), dust, cover), mix(vec3(0.46, 0.5, 0.52), vec3(0.42, 0.29, 0.2), smoothstep(0.48, 0.8, ink.g)), print.mul(0.92)), slick, oil.mul(0.94));
        const soap = foam.mul(0.72), over = soap.oneMinus();
        return vec4(color.mul(over).add(vec3(0.66, 0.74, 0.8).mul(soap)).add(vec3(0.2, 0.26, 0.32).mul(rimmed.mul(0.25))).add(vec3(0.3, 0.38, 0.46).mul(drip.mul(0.35))).add(vec3(0.05, 0.06, 0.075).mul(lamp).mul(clean)).add(vec3(1.5, 1.7, 1.9).mul(glint).mul(mine ? 1 : 0)), a.mul(over).add(soap).add(0.02).clamp(0, 1));
      })();
      return m;
    };
    const plane = () => new T.PlaneGeometry(W, H).translate(0, (low + high) / 2, 0), own = new T.Mesh(plane(), glass(this.film, true)), others = new T.Mesh(plane(), glass(idle, false)), third = new T.Mesh(others.geometry, others.material);
    others.position.x = -NEXT; third.position.x = NEXT; third.scale.x = 1; for (const m of [own, others, third]) { m.renderOrder = 1; this.scene.add(m); }
  }

  private buildFloorLights(): void {
    const soft = () => new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
    // The daylight of the planet falls in through whatever is clean.
    const m = soft(), at = uv(), q = vec2(at.x.mul(GLASS.cols), at.y.mul(GLASS.rows)).fract(), bars = smoothstep(0, 0.09, q.x.min(q.x.oneMinus())).mul(smoothstep(0, 0.12, q.y.min(q.y.oneMinus()))), f = texture(this.film, vec2(at.x, at.y));
    m.colorNode = vec3(0.16, 0.25, 0.4).mul(f.r.add(f.a).oneMinus().clamp(0, 1)).mul(bars).mul(smoothstep(1, 0.25, at.y)).mul(smoothstep(0, 0.05, at.x.min(at.x.oneMinus()))).mul(this.light);
    const spill = new T.Mesh(new T.PlaneGeometry(GLASS.half * 2, 3.1).rotateX(Math.PI / 2).translate(0, 0.006, 1.75), m); (spill.geometry.attributes.uv as T.BufferAttribute).needsUpdate = true; m.side = T.DoubleSide; this.scene.add(spill);
    const r = soft(), d = uv().sub(0.5).length().mul(2), beat = time.mul(5).sin().mul(0.25).add(0.75); r.colorNode = vec3(0.3, 1.5, 0.4).mul(smoothstep(0.78, 0.84, d).mul(smoothstep(0.98, 0.92, d)).add(smoothstep(0.9, 0.1, d).mul(0.1))).mul(beat).mul(this.ringed);
    this.ring = new T.Mesh(new T.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2).translate(SPOT.x, 0.008, STANDS + 0.12), r); this.ring.renderOrder = 2; this.scene.add(this.ring);
  }

  private padShape(): { frame: T.BufferGeometry; brush: T.BufferGeometry } {
    const f = new Batch(), b = new Batch(), flat = (g: T.BufferGeometry) => g.rotateX(Math.PI / 2);
    f.add(STEEL, flat(drum([[0, 0.02], [0.13, 0.02], [0.13, 0.07], [0.09, 0.1], [0, 0.1]], 28))); f.add(DARK, ...[-1, 1].flatMap((s) => [rod([s * GRIP, -0.11, 0.1], [s * GRIP, 0.11, 0.1], 0.018, 10), rod([s * GRIP, -0.1, 0.1], [0, -0.06, 0.06], 0.013, 8), rod([s * GRIP, 0.1, 0.1], [0, 0.06, 0.06], 0.013, 8)]));
    b.add({ hex: 0xc9ced0, rough: 0.5, metal: 0.1, worn: 0.8 }, flat(drum([[0, 0], [PAD - 0.1, 0], [PAD - 0.08, 0.015], [PAD - 0.1, 0.03], [0, 0.034]], 48))); b.add({ hex: 0x2b2f31, rough: 0.7, metal: 0.1 }, ...Array.from({ length: 6 }, (_, i) => block(0.24, 0, 0.034, 0.16, 0.03, 0.008, 0.003).rotateZ((i * Math.PI) / 3)));
    b.add({ hex: 0xe0a51c, rough: 0.5, metal: 0.1, worn: 0.5 }, flat(drum([[PAD - 0.135, 0.032], [PAD - 0.135, 0.04], [PAD - 0.105, 0.04], [PAD - 0.1, 0.03]], 48)));
    // Strands of a mop, in three rings that cover each other.
    for (const [hex, r, n, off] of [[0x2f7fae, PAD - 0.05, 46, 0], [0x4b9fcd, PAD - 0.085, 40, 0.5], [0x78bfe2, PAD - 0.03, 23, 0.25]] as const) b.add({ hex, rough: 1, metal: 0, tile: 'cloth', scale: 0.1, worn: 0 }, ...Array.from({ length: n }, (_, i) => ball(0.05, r + 0.012 * (chance(i) - 0.5), 0, -0.03 + 0.016 * off, 1.15, 0.5, 0.5, 8).rotateZ(((i + off) / n) * Math.PI * 2 + 0.06 * (chance(i + 9) - 0.5))));
    return { frame: f.build(), brush: b.build() };
  }

  private buildProps(): void {
    const b = new Batch(), x = 1.86, z = 0.36;
    b.add(YELLOW, block(x, 0.31, z, 0.3, 0.62, 0.02, 0.008).applyMatrix4(M.makeTranslation(x, 0.62, z).multiply(new T.Matrix4().makeRotationX(-0.24)).multiply(new T.Matrix4().makeTranslation(-x, -0.62, -z))), block(x, 0.31, z, 0.3, 0.62, 0.02, 0.008).applyMatrix4(M.makeTranslation(x, 0.62, z).multiply(new T.Matrix4().makeRotationX(0.24)).multiply(new T.Matrix4().makeTranslation(-x, -0.62, -z))));
    this.add(b); const c = new Batch();
    c.add({ hex: 0xc23c2c, rough: 0.42, metal: 0.05 }, drum([[0, 0], [0.125, 0], [0.13, 0.01], [0.165, 0.27], [0.175, 0.28], [0.165, 0.29], [0.155, 0.27], [0.12, 0.02], [0, 0.02]], 32)); c.add(STEEL, bend([[-0.17, 0.26, 0], [-0.12, 0.16, 0.13], [0, 0.12, 0.17], [0.12, 0.16, 0.13], [0.17, 0.26, 0]], 0.006, 6, 20)); c.add({ hex: 0xe7edf0, rough: 0.9, metal: 0, worn: 0 }, ...Array.from({ length: 11 }, (_, i) => ball(0.035 + 0.025 * chance(i), 0.1 * Math.cos(i * 2.4) * Math.sqrt(chance(i + 7)), 0.255, 0.1 * Math.sin(i * 2.4) * Math.sqrt(chance(i + 7)), 1, 0.6, 1, 10)));
    this.add(c, this.bucket); this.scene.add(this.bucket);
  }

  private buildPod(): void {
    const b = new Batch(), { r, open } = POD, side = (steps: [number, number][]) => bare(new T.LatheGeometry(steps.map(([q, y]) => new T.Vector2(q, y)), 40, open, 2 * Math.PI - 2 * open)), shell: Coat = { hex: 0x667278, rough: 0.45, metal: 0.4, worn: 0.8 };
    b.add(shell, side([[r, 0.15], [r, 1.6]]), drum([[0, -2.2], [r, -2.2], [r, 0.15], [r - 0.03, 0.19], [0, 0.19]], 48), drum([[0, 1.55], [r - 0.03, 1.55], [r, 1.6], [r, 1.68], [r - 0.05, 1.77], [r - 0.18, 1.85], [0, 1.88]], 48)); b.add(BLUE, drum([[r + 0.001, 1.61], [r + 0.004, 1.615], [r + 0.004, 1.66], [r + 0.001, 1.665]], 48), drum([[r + 0.001, 0.05], [r + 0.004, 0.055], [r + 0.004, 0.11], [r + 0.001, 0.115]], 48)); b.add(STEEL, ...[-1, 1].map((s) => block(0, 0.87, r - 0.012, 0.03, 1.4, 0.05, 0.006).rotateY(s * open)));
    b.add({ hex: 0x2a3034, rough: 0.8, metal: 0.1, tile: 'cloth', scale: 0.16 }, block(0, 0.87, -0.14, 0.84, 1.4, 0.08, 0.01)); b.add({ hex: 0xbfe0ff, glow: 2.6 }, block(0, 1.54, 0.25, 0.42, 0.012, 0.05, 0.003)); b.add(YELLOW, ...[-1, 1].map((s) => block(s * 0.3, 0.87, -0.09, 0.04, 1.2, 0.03, 0.006)));
    this.add(b, this.pod); const d = new Batch(), front = (steps: [number, number][]) => bare(new T.LatheGeometry(steps.map(([q, y]) => new T.Vector2(q, y)), 30, -open - 0.05, 2 * open + 0.1));
    d.add({ ...shell, hex: 0x6f7b82 }, front([[r + 0.012, 0.16], [r + 0.016, 0.17], [r + 0.016, 1.57], [r + 0.012, 1.58]]), front([[r + 0.006, 1.58], [r + 0.006, 0.16]])); d.add(BLUE, front([[r + 0.017, 1.22], [r + 0.02, 1.225], [r + 0.02, 1.34], [r + 0.017, 1.345]])); this.add(d, this.door); this.pod.add(this.door); this.pod.position.set(POD.x, -7, POD.z); this.scene.add(this.pod);
    const h = new Batch(); h.add({ ...YELLOW, tile: 'hazard', scale: 0.25 }, drum([[r + 0.05, 0.002], [r + 0.05, 0.012], [r + 0.17, 0.012], [r + 0.19, 0.002]], 48).translate(POD.x, 0, POD.z)); this.add(h);
    const lid = new Batch(); lid.add({ hex: 0x3c4347, tile: 'tread', rough: 0.5, metal: 0.5, scale: 0.5 }, drum([[0, 0.009], [r + 0.05, 0.009]], 40)); this.hatch = this.add(lid, this.scene, false); this.hatch.receiveShadow = true; this.hatch.position.set(POD.x, 0, POD.z);
  }

  private letter(): void {
    this.lettered = true;
    const say = (text: string, w: number, h: number, ink: string, x: number, y: number, z: number, to: T.Object3D = this.scene) => { const m = stencil(text, w, h, ink, 800); m.position.set(x, y, z); to.add(m); return m; };
    say('DAYS SINCE THE WINDOWS', 2.3, 0.17, '#1a1710', -0.6, 6.085, 0.115); say('WERE LAST WASHED', 2.3, 0.17, '#1a1710', -0.6, 5.91, 0.115); this.before.push(say('4,012', 0.86, 0.31, '#ffb02e', 1.28, 5.995, 0.125)); this.after.push(say('0', 0.86, 0.31, '#74f06a', 1.28, 5.995, 0.125));
    const wet = say('WET', 0.24, 0.11, '#1a1710', 1.86, 0.42, 0.435), sign = say('WALLS', 0.24, 0.09, '#1a1710', 1.86, 0.29, 0.467); wet.rotation.x = sign.rotation.x = -0.24;
    say('HOVER', 0.44, 0.11, '#dfe6ea', 0, 1.05, POD.r + 0.03, this.door);
  }

  resize(w: number, h: number): void { this.size = { w, h }; this.aim(); }
  private aimed = { open: 1, end: 0 }; private fit = '';
  private aim(): void {
    const { w, h } = this.size, { top, bottom } = this.clear, { open, end } = this.aimed;
    for (const [c, W, H, up, down] of [[this.camera, w, h, top, bottom], [this.monitorCamera, 82, 56, 0, 0]] as const) {
      const views = VIEWS.map((pts) => {
        const mid = V3(0, 3, 0); let scale = 1;
        for (let n = 0; n < 5; n++) { c.position.set(mid.x, mid.y + FAR * Math.sin(DOWN), FAR * Math.cos(DOWN)); c.lookAt(mid); c.updateMatrixWorld(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const q of pts) { S.fromArray(q).applyMatrix4(c.matrixWorldInverse); x0 = Math.min(x0, S.x / -S.z); x1 = Math.max(x1, S.x / -S.z); y0 = Math.min(y0, S.y / -S.z); y1 = Math.max(y1, S.y / -S.z); } const tall = H - up - down; scale = Math.min((W - 6) / (x1 - x0), tall / (y1 - y0)); mid.y += ((y0 + y1) / 2 - (H / 2 - up - tall / 2) / scale) * FAR; }
        return { y: mid.y, scale };
      });
      const mix2 = (f: (v: { y: number; scale: number }) => number) => { const a = f(views[1]), q = a + (f(views[2]) - a) * end; return q + (f(views[0]) - q) * open; }, y = mix2((v) => v.y), scale = Math.exp(mix2((v) => Math.log(v.scale)));
      c.aspect = W / H; c.fov = (Math.atan(H / 2 / scale) * 360) / Math.PI; c.position.set(0, y + FAR * Math.sin(DOWN), FAR * Math.cos(DOWN)); S.set(0, y, 0); c.lookAt(S); c.updateProjectionMatrix(); c.updateMatrixWorld(); if (c === this.camera) this.home.copy(c.position);
    }
  }
  /** Where a place on the glass is on the page. */
  toPage(p: Point): Point { const v = V3(p.x, p.y, PADS).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }
  /** The place on the glass under a spot on the page. */
  toGlass(x: number, y: number): Point { const v = V3((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2, 0.5).unproject(this.camera).sub(this.camera.position), k = (PADS - this.camera.position.z) / v.z; return { x: this.camera.position.x + v.x * k, y: this.camera.position.y + v.y * k }; }

  update(run: WashRun, dt: number, still: boolean): void {
    if (!this.lettered) this.letter();
    const t = run.time;
    if (run !== this.run) { this.run = run; this.last = t; this.filmed = -1; this.sooty.fill(0); this.left = this.sat = false; this.jolt = this.walked = 0; this.puffs.clear(); this.drops.clear(); this.bubbles.clear(); this.aimed = { open: 1, end: 0 }; this.fit = ''; }
    const step = Math.min(0.1, Math.max(0, t - this.last)), s = still ? 1 : t; this.last = t; this.since = run.since; void dt;
    const open = still ? 0 : 1 - smooth(0.35, OPENS, t), end = smooth(0.1, POD_UP, t - run.doneAt), fit = `${this.clear.top},${this.clear.bottom}`; if (open !== this.aimed.open || end !== this.aimed.end || fit !== this.fit) { this.aimed = { open, end }; this.fit = fit; this.aim(); }
    this.outdoors(s); this.glows.clear();
    this.poseWasher(run, t, s, step); this.poseOthers(run, t, s, step); this.poseChief(run, t, s); this.posePacks(run, t, s, step); this.posePod(run, t); this.poseBucket(run, t); this.soil(run, t, step); this.fly(run, t); this.glows.done();
    const clean = run.result.clean; this.light.value += (clean - this.light.value) * Math.min(1, step * 3); this.day.intensity = 0.45 * this.light.value;
    this.ringed.value = run.wanted ? smooth(run.doneAt + POD_UP, run.doneAt + POD_UP + 0.3, t) : 0;
    const zero = !run.late && t > run.doneAt + 0.25; for (const m of this.before) m.scale.setScalar(zero ? 0.001 : 1); for (const m of this.after) m.scale.setScalar(zero ? 1 : 0.001);
    this.puffs.update(step); this.drops.update(step, 7, 0.02); this.bubbles.update(step, -0.05); this.jolt *= Math.exp(-step * 7);
    const shake = still ? 0 : this.jolt * 0.03; this.camera.position.set(this.home.x + shake * Math.sin(t * 91), this.home.y + shake * Math.sin(t * 77), this.home.z); this.camera.updateMatrixWorld();
  }
  /** The sky outside is the same for every place that has one: this is how it looks from here. */
  private outdoors(t: number): void { paintWorld(LOOKS.tundra); empty.value.copy(EMPTY); clock.value = t; alt.value = 0.42; nebula.value = 0.7; fires.value = 1; deck.value = 0; gone.value = 2.3 + t * 0.004; sun.value.set(0.5, 0.42, -0.5).normalize(); }

  /** What is on the glass, as bytes, and only when it has changed. */
  private soil(run: WashRun, t: number, step: number): void {
    run.cleanAt.forEach((at, i) => { const k = (t - at) / 0.75; this.glints[i].value = k > 0 && k < 1 ? k * 2 - 0.25 : -1; });
    const { doneAt } = run, k = (this.since - LOOSE) / (IN - LOOSE);
    if (k > 0.1 && k < 0.95 && step) { const p = loose(k), r = 3; const cx = (p.x + GLASS.half) / CELL, cy = (p.y - 0.25 - GLASS.low) / CELL; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const i = Math.round(cx) + x, j = Math.round(cy) + y; if (i < 0 || j < 0 || i >= COLS || j >= ROWS) continue; const o = j * COLS + i; this.sooty[o] = Math.min(70, Math.max(this.sooty[o], 78 * (1 - Math.hypot(x, y) / (r + 1)))); } this.filmed = -1; }
    if (this.filmed === run.changes) return; this.filmed = run.changes; void doneAt;
    const d = this.film.image.data as Uint8Array; for (let i = 0; i < run.dirt.length; i++) { const v = run.dirt[i], o = i * 4; d[o] = Math.min(1, v) * 236; d[o + 1] = run.prints[i] * 255; d[o + 2] = run.wet[i] * 255; d[o + 3] = Math.max(this.sooty[i], Math.max(0, Math.min(1, (v - 1.3) / (OIL - 1.3))) * 255); }
    this.film.needsUpdate = true;
  }

  /** The pad in somebody's hands. */
  private hold(one: One, x: number, y: number, spin: number, hands = 2): void {
    one.pad.position.set(x, y, PADS); one.pad.rotation.set(0, 0, 0); one.brush.rotation.z = spin; one.body.updateMatrixWorld(true);
    for (let i = 0; i < hands; i++) one.person.clasp(i, V3(x + (i ? GRIP : -GRIP), y, PADS + 0.1), Y, 0.9);
  }

  private poseWasher(run: WashRun, t: number, s: number, step: number): void {
    const one = this.crew[0], { body, person: p, face } = one, { pad, speed, feet } = run, since = this.since; let push = 0;
    this.walked += Math.abs(speed.x) * step * 3.4;
    if (since > 0) { this.part(run, t, s); return; }
    if (run.fellAt !== null || run.satAt !== null) {
      const q = run.fellAt !== null ? t - run.fellAt : 0, sit = run.satAt !== null ? t - run.satAt : -1, up = smooth(RISES, SITS, sit);
      if (run.fellAt !== null && q - step <= 0) this.from.set(pad.x, pad.y, 0);
      const drop = Math.max(PAD, this.from.y - 5 * q * q), low = sit >= 0 ? PAD : drop; one.pad.position.set(this.from.x + (pad.x - this.from.x) * up, low + (ARMS - low) * up, PADS + 0.02 * (1 - up)); one.pad.rotation.set(-0.06 * (1 - up), 0, 0.5 * q);
      if (sit < 0) { body.position.set(pad.x, feet, STANDS + 0.35 * smooth(0, 0.3, q)); body.rotation.set(0.15 * Math.sin(q * 9), Math.PI * smooth(0, 0.35, q), 0.25 * Math.sin(q * 13)); p.slips(smooth(0, 0.3, q), s); face.set(1.2, 1, 0); face.look(0, -0.3); }
      else { const hop = 0.14 * Math.exp(-sit * 7) * Math.abs(Math.sin(sit * 14)); body.position.set(pad.x, hop * (1 - up), STANDS + 0.35 * (1 - up)); body.rotation.set(0, Math.PI * (1 - up), 0); if (up > 0.5) p.stand(); else p.pratfall(s); face.set(0.3, 0.8, 1); if (!this.sat) { this.sat = true; this.jolt = 1.5; for (let i = 0; i < 12; i++) this.puffs.add(pad.x, 0.06, STANDS + 0.35, 1.8 * Math.cos(i), 0.3, 0.35, 0.8, [0.5, 0.48, 0.44, 0.34], 1.2 * Math.sin(i)); } }
      one.push.value = 0; return;
    }
    this.sat = false;
    const fly = smooth(0, 0.25, feet), low = smooth(ARMS, 1.1, pad.y), yelled = t > run.doneAt + YELLS, work = run.scrubbing;
    body.position.set(pad.x, feet + (run.flying ? 0.012 * Math.sin(s * 5.3) : 0), STANDS); body.rotation.set(0.04 * fly, 0, -0.045 * speed.x * fly);
    if (run.flying) p.hover(s, speed.x, speed.y); else if (Math.abs(speed.x) > 0.25) { p.stroll(this.walked, false); p.bow(-0.1 * low, 0); } else p.wield(0, 0.25 * low, 0.12 * work, s);
    p.head.rotation.y = yelled ? 1.1 * smooth(0, 0.3, t - run.doneAt - YELLS) * Math.sign(pad.x + 1.25) * (run.wanted ? Math.cos(s * 1.6) : 1) : Math.max(-0.5, Math.min(0.5, -speed.x * 0.2)); face.set(yelled ? 0.5 : work * 0.25, yelled ? 0.6 : run.fuel < 0.27 && run.flying ? 1 : -0.4); face.look(0, 0);
    push = run.flying ? 0.75 + 0.1 * speed.y + 0.06 * Math.abs(speed.x) : 0; if (run.flying && run.fuel < 0.27 && run.open) push *= 0.55 + 0.45 * Math.sign(Math.sin(t * 31) + 0.3); one.push.value += (Math.max(0, Math.min(1.3, push)) - one.push.value) * Math.min(1, step * 16);
    this.hold(one, pad.x, pad.y, -s * 9, 2);
    if (run.open && step && Math.floor(t * 20) !== Math.floor((t - step) * 20)) {
      const n = Math.floor(t * 20), a = chance(n) * Math.PI * 2; if (work > 0.05 || n % 3 === 0) this.drops.add({ x: pad.x + PAD * Math.cos(a), y: pad.y + PAD * Math.sin(a) * 0.9, z: 0.08, vx: -1.3 * Math.sin(a) * (0.4 + work), vy: 1.2 * Math.cos(a) * (0.4 + work), vz: 0.25 * chance(n + 1), life: 1.1, size: 0.6 + 0.8 * chance(n + 2) });
      if (work > 0.15 && n % 3 === 0) this.bubbles.add({ x: pad.x + PAD * 0.9 * Math.cos(a * 3), y: pad.y + PAD * 0.9 * Math.sin(a * 3), z: 0.22 + 0.5 * chance(n + 5), vx: 0.3 * (chance(n + 3) - 0.5), vy: 0.12 + 0.25 * chance(n + 4), life: 1.3 + 1.8 * chance(n + 6), size: 0.045 + 0.09 * chance(n + 7) ** 2, spin: n });
    }
    // The floor gets blown clean.
    if (run.flying && feet < 1 && step && Math.floor(t * 12) !== Math.floor((t - step) * 12)) { const n = Math.floor(t * 12); this.puffs.add(pad.x + 0.3 * (chance(n) - 0.5), 0.05, 0.8, 2.2 * (chance(n + 1) - 0.5), 0.15, 0.3, 0.7, [0.6, 0.62, 0.66, 0.14 * (1 - feet)], 1.2 * chance(n + 2)); }
  }

  /** The end: turns around, takes it off, and it goes off without them. */
  private part(run: WashRun, t: number, s: number): void {
    const one = this.crew[0], { body, person: p, face } = one, since = this.since, turn = smooth(0, 0.42, since), off = smooth(0.4, OFF - 0.05, since), k = since - LOOSE, x = run.pad.x + (SPOT.x - run.pad.x) * turn, bad = run.result.panes * 2 < run.total;
    body.position.set(x, 0, STANDS + (TAKES - STANDS) * turn); body.rotation.set(0, Math.PI * turn, 0); one.push.value = k > 0 ? 1.15 : 0;
    one.pad.position.set(run.pad.x - 0.62 * turn, run.pad.y + (PAD - run.pad.y) * turn, PADS + 0.05); one.pad.rotation.set(-0.08 * turn, 0, 1.3 * turn);
    if (k < 0) { p.hold(0, 0, 0.15 * off, -0.15 * off); face.set(0.15, -0.6); face.look(0, -0.2 * off); return; }
    const at = loose(Math.max(0, Math.min(1, k / (IN - LOOSE)))), told = since > TOLD && !bad;
    if (k < 0.35) { p.hold(0, 0, 0, 0.3); body.position.y = 0.12 * Math.sin((k / 0.35) * Math.PI); face.set(1.2, 1); body.updateMatrixWorld(true); for (const i of [0, 1]) p.touch(i, V3(at.x + (i ? -0.25 : 0.25), at.y, 1.2)); return; }
    if (told) { p.rejoice(s); face.set(0.8, -0.9); face.look(0, 0); return; }
    p.behold(s, since < IN ? 0.25 : 0); const dx = at.x - x; p.head.rotation.set(since < IN ? Math.min(0.7, Math.max(0, (at.y - 1.5) * 0.28)) : 0, Math.max(-0.9, Math.min(0.9, dx * 0.7)), 0); face.set(since < IN ? 0.9 : 0.1, since < IN ? 1 : 0); face.look(Math.max(-0.4, Math.min(0.4, dx * 0.4)), 0.25);
    void t;
  }

  /** The two who wash next door: they come to see Eagle-1, and at the end they know who has a pack to spare. */
  private poseOthers(run: WashRun, t: number, s: number, step: number): void {
    this.crew.slice(1).forEach((one, i) => {
      const { body, person: p, face } = one, side = i ? 1 : -1, v = run.visit, q = v ? t - v.at : 99, end = t - run.doneAt - POD_UP + 0.5;
      if (end > 0) { // in from the side, with a finger pointing
        const k = smooth(0, 0.9, end), me = this.crew[0].body.position, since = this.since, y = 2.5 + 0.5 * i + 0.06 * Math.sin(s * 2.2 + i * 2), x = side * (3.1 - 1.5 * k) + 0.04 * Math.sin(s * 1.7 + i), loosed = since > LOOSE && since < IN, goal = loosed ? V3(loose((since - LOOSE) / (IN - LOOSE)).x, loose((since - LOOSE) / (IN - LOOSE)).y, 0.5) : V3(me.x, me.y + 1.3, me.z);
        body.position.set(x, y, 1.0); const to = Math.atan2(-(goal.x - x), -(goal.z - 1.0 - (loosed ? 0 : 0.5))), turned = since > IN ? Math.PI - side * -0.4 : side * 1.9; body.rotation.set(0, since > IN ? turned : to * 0 + side * 1.95, -side * 0.12 * (1 - k)); p.hover(s + i * 3, 0, 0); one.push.value = 0.8; body.updateMatrixWorld(true);
        if (since < IN) p.touch(i ? 0 : 1, goal, 0.3); p.head.rotation.set(-0.25, 0, 0); face.set(since > LOOSE && since < IN ? 1.1 : 0.7 * Math.abs(Math.sin(s * 8 + i)), since > LOOSE && since < IN ? 1 : -0.3); one.pad.position.set(side * 4.5, 2, PADS); return;
      }
      if (q < NOSES.gone) {
        const k = smooth(0.15, NOSES.on - 0.1, q) * smooth(NOSES.gone, NOSES.off + 0.15, q), on = smooth(NOSES.on - 0.2, NOSES.on, q) * smooth(NOSES.off + 0.2, NOSES.off, q), x = side * (3.0 - (3.0 - NOSES.x) * k), leaving = q > NOSES.off; this.pace[i] += step * 7.5;
        body.position.set(x, 0, 0.62 - 0.36 * on); body.rotation.set(0, side * (Math.PI / 2) * (leaving ? -1 : 1) * (1 - smooth(NOSES.on - 0.35, NOSES.on - 0.05, q) * smooth(NOSES.off + 0.35, NOSES.off + 0.05, q)), 0);
        if (on > 0.02) { p.peer(on, s * 1.4 + i); body.updateMatrixWorld(true); for (const h of [0, 1]) p.touch(h, V3(x + (h ? 0.27 : -0.27), PRINT.y - 0.04 + 0.01 * Math.sin(s * 9 + h), 0.02 + 0.3 * (1 - on)), 1.1); } else p.stroll(this.pace[i], false);
        face.set(0.7, -0.7); one.push.value = 0; one.pad.position.set(side * 4.5, 2, PADS); return;
      }
      const x = side * (NEXT - 0.9 + 0.55 * Math.sin(s * 1.3 + i * 2)), y = 2.3 + 1.1 * i + 0.5 * Math.sin(s * 1.9 + i), vx = 0.7 * Math.cos(s * 1.3 + i * 2) * side; body.position.set(x, y, STANDS); body.rotation.set(0.04, 0, -0.045 * vx); p.hover(s + 1 + i * 2, vx, 0.9 * Math.cos(s * 1.9 + i)); one.push.value = 0.85; face.set(0.1, -0.5); this.hold(one, x, y + ARMS, -s * 9);
    });
  }

  private poseChief(run: WashRun, t: number, s: number): void {
    const { body, person: p, face } = this.chief, q = t - run.doneAt - 0.05, k = smooth(-0.2, YELLS + 0.15, q), since = this.since; if (q < 0) { body.position.set(-4.5, 0, 1.55); body.scale.setScalar(0.001); return; }
    body.scale.setScalar(1); body.position.set(-3.6 + 2.45 * k, 0, 1.45); const in_ = smooth(YELLS - 0.1, YELLS + 0.25, q);
    body.rotation.set(0, -Math.PI / 2 - 0.55 * in_, 0);
    if (k < 0.97) { p.sprint(q * 13); face.set(0.8, 0.8); return; }
    const flown = since > LOOSE && since < IN, told = since > TOLD;
    if (told) { p.hail(1); body.rotation.y = -Math.PI + 0.25; face.set(0.2, -0.6); return; }
    if (flown) { p.behold(s, 0.5); p.head.rotation.set(0.45, 0, 0); face.set(1.1, 1); return; }
    const shout = q < POD_UP + 0.6 ? 1 : 0; p.watch(s, since > 0 ? 0 : 1 - shout * 0.999, shout); if (!shout && since <= 0) { body.updateMatrixWorld(true); p.touch(1, V3(SPOT.x, 0.15, STANDS + 0.3), 0.3); } p.head.rotation.x = 0.25; face.set(shout ? 0.5 + 0.8 * Math.abs(Math.sin(s * 9)) : 0.3, 0.5);
  }

  /** The packs are on the backs, all but the one that has had enough. */
  private posePacks(run: WashRun, t: number, s: number, step: number): void {
    const since = this.since, k = (since - LOOSE) / (IN - LOOSE);
    this.crew.forEach((one, i) => {
      const { hook, pack } = one; hook.updateWorldMatrix(true, false); hook.matrixWorld.decompose(pack.position, pack.quaternion, pack.scale); pack.visible = true;
      if (i === 0 && since > 0) {
        const off = smooth(0.4, OFF - 0.05, since), hands = V3(SPOT.x, 1.06, TAKES + 0.34);
        if (k <= 0) { // around the side, and in both hands, with its straps to the one who wore it
          pack.position.lerp(hands, off); pack.position.x -= 0.5 * Math.sin(off * Math.PI); pack.quaternion.slerp(Q.setFromEuler(E.set(0, 0, 0)), off); const shiver = smooth(OFF, LOOSE, since) * 0.02; pack.position.x += shiver * Math.sin(t * 90); pack.position.y += shiver * Math.sin(t * 77);
          if (off > 0.3) { one.body.updateMatrixWorld(true); for (const h of [0, 1]) one.person.touch(h, V3(pack.position.x + (h ? -0.3 : 0.3), pack.position.y - 0.05, pack.position.z), 0.6); }
          one.push.value = smooth(OFF + 0.1, LOOSE, since) * 0.7;
        } else if (k < 1) {
          const a = loose(k), b = loose(Math.min(1, k + 0.012)), dive = smooth(0.78, 1, k), z = k < 0.2 ? TAKES + 0.34 + (0.5 - TAKES - 0.34) * smooth(0, 0.2, k) : 0.5 + 1.4 * smooth(0.78, 0.9, k) * (1 - smooth(0.93, 1, k)) + (POD.z + 0.02 - 0.5) * smooth(0.93, 1, k); pack.position.set(a.x, a.y, z);
          const way = Math.atan2(-(b.x - a.x), b.y - a.y), wild = smooth(0.02, 0.12, k) * (1 - smooth(0.93, 1, k)); pack.quaternion.setFromEuler(E.set(0.3 * Math.sin(t * 13) * wild, 0.5 * Math.sin(t * 9) * wild, way * wild)); void dive;
          if (step && Math.floor(t * 40) !== Math.floor((t - step) * 40)) { const n = Math.floor(t * 40), d = V3(0, -0.45, 0.12).applyQuaternion(pack.quaternion).add(pack.position); this.puffs.add(d.x, d.y, d.z, 0.4 * (chance(n) - 0.5), 0.2, 0.2, 1.5, [0.2, 0.2, 0.21, 0.42]); }
        } else { pack.position.set(POD.x, 1.0 + this.pod.position.y, POD.z + 0.02); pack.quaternion.identity(); one.push.value = Math.max(0, 1 - (since - IN) * 6); const q = since - IN; pack.position.x += 0.03 * Math.exp(-q * 9) * Math.sin(q * 60); }
      }
      pack.updateMatrixWorld(true);
      const full = i || since > 0 ? 1 : run.fuel, lit = Math.ceil(full * LAMPS - 0.02), low = full < 0.27; for (let n = 0; n < LAMPS; n++) { const [x, y, z] = lampAt(n), on = n < lit && (!low || Math.sin(t * 25) > 0); this.lamps.setMatrixAt(i * LAMPS + n, M.makeTranslation(x, y, z).premultiply(pack.matrixWorld)); this.lamps.setColorAt(i * LAMPS + n, on ? (low ? C.setRGB(4, 0.35, 0.1) : C.setRGB(0.5, 2.6, 0.7)) : C.setRGB(0.03, 0.05, 0.05)); }
      if (one.push.value > 0.05) for (const x of [-0.055, 0.055, -0.245, 0.245]) this.glows.add(S.set(x, Math.abs(x) > 0.1 ? -0.25 : -0.34, 0.14).applyMatrix4(pack.matrixWorld), Math.abs(x) > 0.1 ? 0.2 : 0.3, this.camera.quaternion, 0.5 * one.push.value, 0.75 * one.push.value, 1.3 * one.push.value);
    });
    this.lamps.instanceMatrix.needsUpdate = true; if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
    const p = this.crew[0].pack.position; this.blow.position.set(p.x, p.y - 0.55, p.z + 0.5); this.blow.intensity = 0.6 * this.crew[0].push.value * (0.9 + 0.1 * Math.sin(s * 40));
  }

  private poseBucket(run: WashRun, t: number): void {
    const { bucket } = this, home = V3(-0.62, 0, 1.42), sit = run.satAt !== null ? t - run.satAt : -1, fall = run.fellAt !== null; bucket.position.copy(home); bucket.quaternion.identity(); if (fall || sit < 0) return;
    const head = this.crew[0].person.head; head.updateWorldMatrix(true, false); const on = head.localToWorld(V3(0, 0.33, 0)), q = head.getWorldQuaternion(new T.Quaternion()).multiply(Q.setFromEuler(E.set(Math.PI, 0, 0.1)));
    const k = smooth(0, 0.3, sit) * (1 - smooth(RISES, SITS - 0.05, sit)); bucket.position.lerp(on, k); bucket.position.y += 0.9 * Math.sin(Math.min(1, k) * Math.PI); bucket.quaternion.slerp(q, k);
  }

  private posePod(run: WashRun, t: number): void {
    const since = this.since, up = smooth(POD_UP - 0.75, POD_UP, t - run.doneAt), leaves = Math.max(0, since - LEAVES), shuts = smooth(IN + 0.1, SHUT, since); this.door.rotation.y = -Math.PI * (1 - shuts) * 0.97; this.pod.position.y = -2.3 * (1 - up) - 7 * leaves * leaves; const seen = up > 0 && leaves < 0.95; this.pod.scale.setScalar(seen ? 1 : 0.001); this.crew[0].pack.scale.setScalar(seen || since < IN ? 1 : 0.001);
    this.hatch.scale.setScalar(up > 0 && leaves < 0.8 ? 0.001 : 1);
    if (leaves > 0 && !this.left) { this.left = true; this.jolt = 1.6; for (let i = 0; i < 24; i++) this.puffs.add(POD.x + (chance(i) - 0.5), 0.1, POD.z + 0.3 + 0.4 * chance(i + 3), (chance(i + 2) - 0.5) * 1.6, 0.5 + 1.2 * chance(i + 5), 0.5 + 0.6 * chance(i), 1.1 + 0.8 * chance(i + 7), [0.4, 0.41, 0.43, 0.4]); }
  }

  /** Eagle-1, past the window, with a wave of the wings. */
  private fly(run: WashRun, t: number): void {
    const v = run.visit, k = v ? (t - v.at - 0.75) / 2.3 : -1; if (k <= 0 || k >= 1) { this.eagle.scale.setScalar(0.001); return; }
    this.eagle.scale.setScalar(1); this.eagle.position.set(-26 + 52 * k, 1 + 9 * k * k, -34); this.eagle.rotation.set(0, -Math.PI / 2, 0); this.eagle.rotateZ(-0.75 + 0.55 * Math.sin(k * 15)); this.eagle.rotateX(0.16 + 0.1 * k); this.burn.value = 0.9 + 0.1 * Math.sin(t * 57);
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const o of [this.eagle, this.pod, this.chief.body, this.hatch, ...this.before, ...this.after]) o.scale.setScalar(1); this.pod.position.y = 0; this.ringed.value = this.light.value = 1; for (const o of this.crew) o.push.value = 1;
    this.drops.add({ x: 0, y: 1, z: 1 }); this.drops.update(0.01, 0); this.bubbles.add({ x: 0, y: 1, z: 1, size: 0.1 }); this.bubbles.update(0.01, 0); this.puffs.add(0, 1, 0, 0, 0, 1, 1, [0.5, 0.5, 0.5, 0.5]); this.puffs.update(0.01); this.glows.clear(); this.glows.add(V3(0, 1, 0), 0.3, this.camera.quaternion, 1, 1, 1); this.glows.done(); this.run = null;
  }
}
