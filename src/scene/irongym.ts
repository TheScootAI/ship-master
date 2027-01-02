import * as T from 'three/webgpu';
import { attribute, float, positionGeometry, positionLocal, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { DAZED, DOOR, LIE, LOOKED, PAN, PANS, PHOTO, POSED, SWAP, WALKS, YELL, type CurlRun } from '../game/curl';
import { Brasch } from './brasch';
import { Brawn } from './brawn';
import { COMMANDO, commando } from './commando';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { drum, rod } from './emplacement';
import { ball, bare, chance, Puffs } from './fillings';
import { block, stencil } from './gear';
import { Batch, coating, type Coat } from './paint';
import { smooth } from './planet';
import { posters } from './posters';
import { Bits, type Bit } from './range';

// The ship's gym, where everything heavy is a Commando: three places next to each other along x. Curls, triceps pulldowns, and a corner with a green
// screen for the picture. One meter is one unit, the floor is at zero, and everybody faces you.

const FOV = 27, PITCH = 0.035, CURLS = 0, PULLS = 2.3, CORNER = 4.9, WALL = -1.75, HALF = Math.PI / 2;
interface Shot { x: number; w: number; low: number; high: number }
const SHOTS: Record<'curls' | 'pulls' | 'pose' | 'room', Shot> = { curls: { x: -0.06, w: 1.42, low: -0.05, high: 2.72 }, pulls: { x: PULLS + 0.1, w: 1.42, low: -0.05, high: 2.72 }, pose: { x: CORNER + 0.01, w: 1.06, low: 0.86, high: 1.98 }, room: { x: CORNER + 0.36, w: 1.9, low: -0.05, high: 2.45 } };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const IRON: Coat = { hex: 0x33393c, rough: 0.45, metal: 0.5, worn: 0.7 }, STEEL: Coat = { hex: 0xb4babd, rough: 0.25, metal: 0.9, worn: 0.2 }, YELLOW: Coat = { hex: 0xd6a51a, rough: 0.5, metal: 0.1, worn: 0.8 }, RUBBER: Coat = { hex: 0x17181a, rough: 0.85, metal: 0, worn: 0 };
/** How far out the weights of the barbell are, the hands on it, and the hands on the other bar. */
const WEIGHT = 0.52, GRIP = 0.2, HANDLE = 0.17;
/** The pile of weights: how many, how high one is, where, and how far it goes up. */
const PILE = { n: 3, up: 0.245, x: 0.5, z: -0.22, low: 0.3, rises: 0.44 }, PULLEY = { y: 2.24, z: 0.34 };
const SKINS = [0xc98f6b, 0x5b3a28];
const LEANING = 13;

export class IronGym {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 0.6, 30);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 0.6, 30);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private look3 = coating(false);
  private key = new T.SpotLight(0xffe0b4, 46, 9, 0.6, 0.55, 1.4); private fill = new T.DirectionalLight(0x9fb8e0, 0.85); private air = new T.HemisphereLight(0xc2cad6, 0x4a3a2c, 0.55); private rim = new T.DirectionalLight(0xff8a4a, 0.9); private flash = new T.PointLight(0xffffff, 0, 7, 1);
  /** One of them lifts first, and then poses in front. The other one has the mustache. */
  private crew = [new Person(1, true), new Person(2)]; private faces = [new Face(0x3d2412, false, 1, 1.25), new Face(0x120d0a, true, 2, 1.3)]; private arms: Brawn[]; private paint = uniform(0); private general = new Brasch();
  private guns: T.InstancedMesh; private bar: T.Mesh; private handle: T.Mesh; private straps: T.Mesh; private cable: T.Mesh; private tail: T.Mesh;
  private sweat: Bits; private chalk = new Puffs(40); private smoke = new Puffs(40);
  private run: CurlRun | null = null; private last = 0; private pumped = [0, 0]; private pops = [-9, -9]; private at = 0; private speed = 0; private swing = 0; private reps = 0; private slips = 0; private jolt = 0; private smoked = 0; private flashed = false; private ready = false;
  private o = new T.Object3D();

  constructor() {
    const { scene, key, fill, rim, flash, crew, faces, look3 } = this;
    scene.background = new T.Color(0x08090b); scene.environment = reflections(); scene.environmentIntensity = 0.42;
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 3; key.shadow.camera.near = 1; key.shadow.camera.far = 8;
    fill.position.set(2.2, 1.6, 3.5); rim.position.set(-2.5, 2.4, -1.6); flash.position.set(CORNER, 1.7, 2.6); scene.add(key, key.target, fill, rim, this.air, flash);
    this.buildRoom();

    crew.forEach((p, i) => { p.head.add(faces[i].group); p.bare(); scene.add(p.body); });
    crew[0].wear({ suit: { hex: 0x4d5338, rough: 0.92 }, vest: { hex: 0x1b1e1d, rough: 0.72 }, glint: { hex: 0x3a3f38, rough: 0.6 }, trim: { hex: 0x2a2c2a, rough: 0.6 }, glove: { hex: 0x1d1e1f, rough: 0.6 } });
    crew[1].wear({ suit: { hex: 0x8b2a1c, rough: 0.92 }, trim: { hex: 0xd6a51a, rough: 0.6 } });
    for (const p of crew) p.strip();
    this.arms = crew.map((p, i) => new Brawn(p, SKINS[i]));
    this.dress();

    this.guns = new T.InstancedMesh(commando(), look3, 2 + PILE.n + 1); this.guns.castShadow = this.guns.receiveShadow = true; this.guns.frustumCulled = false; scene.add(this.guns);
    const spare = new T.InstancedMesh(commando(true), look3, LEANING); spare.castShadow = spare.receiveShadow = true; spare.frustumCulled = false; scene.add(spare); // the ones that nobody lifts right now, on end along the wall
    for (let i = 0; i < LEANING; i++) { const { o } = this; o.position.set(-0.78 + i * 0.322, 0.53, WALL + 0.24); o.rotation.set(HALF - 0.1, 0, 0.04 * (chance(i * 7) - 0.5), 'YXZ'); o.updateMatrix(); spare.setMatrixAt(i, o.matrix); }
    const bar = new Batch(); bar.add(STEEL, rod([-WEIGHT - 0.17, 0, 0], [WEIGHT + 0.17, 0, 0], 0.014, 14)); bar.add(IRON, ...[-1, 1].flatMap((s) => [-1, 1].map((d) => rod([s * WEIGHT + d * 0.118, 0, 0], [s * WEIGHT + d * 0.142, 0, 0], 0.036, 18)))); bar.add(RUBBER, ...[-1, 1].map((s) => rod([s * (GRIP - 0.06), 0, 0], [s * (GRIP + 0.06), 0, 0], 0.0165, 14)));
    this.bar = this.solid(bar.build(), scene);
    const short = new Batch(); short.add(STEEL, rod([-0.27, 0, 0], [0.27, 0, 0], 0.014, 14), rod([0, 0, 0], [0, 0.05, 0], 0.012, 10)); short.add(RUBBER, ...[-1, 1].map((s) => rod([s * (HANDLE - 0.06), 0, 0], [s * 0.28, 0, 0], 0.0175, 14))); short.add(YELLOW, ball(0.022, 0, 0.055, 0, 1, 1, 1, 12)); this.handle = this.solid(short.build(), scene);
    const belt = new Batch(), high = PILE.n * PILE.up; belt.add(YELLOW, ...[-0.2, 0.2].flatMap((z) => [block(-0.129, high / 2, z, 0.012, high + 0.02, 0.05, 0.002), block(0.129, high / 2, z, 0.012, high + 0.02, 0.05, 0.002), block(0, high + 0.008, z, 0.27, 0.012, 0.05, 0.002), block(0, -0.008, z, 0.27, 0.012, 0.05, 0.002)])); belt.add(IRON, block(0, high + 0.03, 0, 0.44, 0.03, 0.08, 0.006), rod([0, high + 0.03, 0], [0, high + 0.11, 0], 0.014, 10)); belt.add(STEEL, drum([[0.018, -0.03], [0.026, -0.03], [0.026, 0.03], [0.018, 0.03]], 16).translate(-0.2, high + 0.03, 0), drum([[0.018, -0.03], [0.026, -0.03], [0.026, 0.03], [0.018, 0.03]], 16).translate(0.2, high + 0.03, 0)); this.straps = this.solid(belt.build(), scene);
    const line = new Batch().add({ hex: 0x1a1b1c, rough: 0.5, metal: 0.4, worn: 0 }, bare(new T.CylinderGeometry(0.0055, 0.0055, 1, 8).translate(0, -0.5, 0))).build(); this.cable = this.solid(line, scene); this.tail = this.solid(line, scene);
    scene.add(this.general.body);

    const drop = new T.MeshStandardMaterial({ color: 0xcfe4f0, roughness: 0.1, emissive: 0x31414a }); this.sweat = new Bits(ball(0.008, 0, 0, 0, 1, 1.3, 1, 8), drop, 40, (q, b: Bit) => { q.scale.setScalar(b.size * (1 - b.age / b.life)); }); scene.add(this.sweat.mesh, this.chalk.mesh, this.smoke.mesh);
  }
  private solid(g: T.BufferGeometry, to: T.Object3D, m: T.Material = this.look3): T.Mesh { const q = new T.Mesh(g, m); q.castShadow = q.receiveShadow = true; to.add(q); return q; }

  /** What makes them look the part: a headband, a watch, and stripes on the faces for the picture. */
  private dress(): void {
    const { crew, faces } = this, band = new Batch().add({ hex: 0xc4261a, rough: 0.9, metal: 0, worn: 0, tile: 'cloth', scale: 0.1 }, bare(new T.TorusGeometry(0.0915, 0.014, 8, 40).scale(1, 1.17, 1.3).rotateX(HALF + 0.1).translate(0, 0.17, -0.005)));
    this.solid(band.build(), crew[1].head);
    const watch = new Batch(); watch.add(RUBBER, bare(new T.TorusGeometry(0.037, 0.011, 8, 26).scale(1, 1, 1.5).rotateX(HALF))); watch.add(STEEL, rod([-0.034, 0, 0], [-0.052, 0, 0], 0.025, 22)); watch.add({ hex: 0x0a0f12, rough: 0.2, metal: 0.2, worn: 0 }, rod([-0.05, 0, 0], [-0.0535, 0, 0], 0.02, 20)); watch.add({ hex: 0xe8f0d0, glow: 0.3, worn: 0 }, block(-0.054, 0.006, 0, 0.002, 0.013, 0.0025, 0.0005), block(-0.054, 0, 0.005, 0.002, 0.0025, 0.01, 0.0005));
    const w = this.solid(watch.build(), crew[0].sleeve(0)[3]); w.position.y = -0.165;
    faces.forEach((f, i) => {
      const m = new T.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), p = positionGeometry, kind = attribute<'vec4'>('kind', 'vec4'), s = i ? -1 : 1, rough = sin(p.x.mul(310)).mul(0.0035).add(sin(p.y.mul(430).add(p.x.mul(190))).mul(0.0025));
      const stripe = (x: number, y: number, slope: number, wide: number, from: number, to: number) => { const px = p.x.mul(s), d = p.y.sub(y).sub(px.sub(x).mul(slope)).add(rough).abs(); return smoothstep(wide, wide * 0.55, d).mul(smoothstep(from, from + 0.01, px.add(rough))).mul(smoothstep(to, to - 0.01, px.add(rough))); };
      // From the forehead over one eye to the cheek, over the nose, and down the other cheek.
      const all = stripe(-0.03, 0.122, -0.75, 0.017, -0.075, 0.016).max(stripe(0.045, 0.082, -0.8, 0.013, 0.012, 0.08)).max(stripe(-0.045, 0.06, -0.7, 0.01, -0.08, -0.02)).max(stripe(0.035, 0.158, -0.5, 0.009, 0, 0.07));
      m.colorNode = vec3(0.022, 0.026, 0.02); m.opacityNode = all.mul(smoothstep(-0.02, -0.06, p.z)).mul(float(1).sub(kind.y)).mul(float(1).sub(kind.x)).mul(0.9).mul(this.paint); f.mask(m);
    });
  }

  private buildRoom(): void {
    const { scene } = this, b = new Batch(), from = -2.2, to = 7.4, mid = (from + to) / 2, W = to - from, wall: Coat = { hex: 0x5a6a66, tile: 'wall', rough: 0.7, metal: 0.1, scale: 0.9 }, low: Coat = { hex: 0x8a2f20, tile: 'plain', rough: 0.55, metal: 0.1, scale: 0.6 };
    b.add({ hex: 0x2b2d30, tile: 'plain', rough: 0.85, metal: 0, scale: 0.5 }, block(mid, -0.05, -0.2, W, 0.1, 3.6, 0.002)); for (let x = from + 0.4; x < to; x += 0.8) b.add({ hex: 0x17181a, rough: 0.9, metal: 0, worn: 0 }, block(x, 0.0005, -0.2, 0.008, 0.002, 3.4, 0.0005)); b.add({ hex: 0x17181a, rough: 0.9, metal: 0, worn: 0 }, ...[-1, -0.2, 0.6].map((z) => block(mid, 0.0005, z, W, 0.002, 0.008, 0.0005)));
    b.add(wall, block(mid, 2, WALL - 0.06, W, 4.4, 0.12, 0.004)); b.add(low, block(mid, 0.55, WALL + 0.012, W, 1.1, 0.02, 0.003)); b.add(YELLOW, block(mid, 1.13, WALL + 0.016, W, 0.05, 0.03, 0.004)); b.add(IRON, block(mid, 0.06, WALL + 0.03, W, 0.12, 0.04, 0.004));
    b.add(IRON, block(mid, 3.28, WALL + 0.25, W, 0.16, 0.5, 0.01)); for (const x of [CURLS, PULLS, CORNER - 0.0]) b.add({ hex: 0xffe3b0, glow: 2.6 }, block(x, 3.19, WALL + 0.3, 1.1, 0.02, 0.07, 0.006));
    for (const x of [-1.15, 1.15, 3.45, 6.35]) b.add(IRON, block(x, 1.7, WALL + 0.05, 0.13, 3.4, 0.12, 0.01));
    // The stand that the spare weights lean in.
    b.add(IRON, block(1.15, 0.03, WALL + 0.24, 4.1, 0.06, 0.34, 0.008), block(1.15, 0.72, WALL + 0.07, 4.1, 0.05, 0.06, 0.006)); b.add({ hex: 0xc79a16, tile: 'hazard', rough: 0.6, scale: 0.2 }, block(1.15, 0.03, WALL + 0.412, 4.08, 0.05, 0.006, 0.001));
    // A mat and a box of chalk for the curls.
    b.add({ hex: 0x1d4a6a, tile: 'cloth', rough: 0.9, metal: 0, worn: 0.1, scale: 0.4 }, block(CURLS, 0.012, 0.05, 1.3, 0.022, 0.9, 0.006)); b.add({ hex: 0x1d4a6a, tile: 'cloth', rough: 0.9, metal: 0, worn: 0.1, scale: 0.4 }, block(PULLS - 0.08, 0.012, 0.1, 0.8, 0.022, 0.8, 0.006));
    // The machine: two posts, a beam, an arm with a wheel at its end, and the rods of its pile.
    const m = PULLS, px = m + PILE.x, blue: Coat = { hex: 0x2c5f8c, rough: 0.4, metal: 0.25, worn: 0.8 };
    b.add(blue, block(m - 0.52, 1.18, -0.62, 0.09, 2.34, 0.1, 0.012), block(px + 0.27, 1.18, -0.3, 0.07, 2.34, 0.1, 0.012), block(m + 0.13, 2.33, -0.62, 1.4, 0.09, 0.1, 0.012), block(px + 0.27, 2.33, -0.44, 0.07, 0.09, 0.4, 0.01), block(m, 2.38, -0.13, 0.07, 0.08, 1.02, 0.01), block(m - 0.52, 0.03, -0.45, 0.14, 0.06, 0.6, 0.008), block(px + 0.27, 0.03, -0.25, 0.12, 0.06, 0.6, 0.008), block((m + px) / 2, 2.38, PILE.z, PILE.x + 0.6, 0.07, 0.07, 0.01));
    for (const [x, z] of [[m, PULLEY.z], [px, PILE.z]]) { b.add(IRON, block(x - 0.022, PULLEY.y + 0.06, z, 0.008, 0.17, 0.06, 0.002), block(x + 0.022, PULLEY.y + 0.06, z, 0.008, 0.17, 0.06, 0.002)); b.add(STEEL, rod([x - 0.014, PULLEY.y + 0.02, z - 0.045], [x + 0.014, PULLEY.y + 0.02, z - 0.045], 0.045, 24)); b.add(YELLOW, rod([x - 0.027, PULLEY.y + 0.02, z - 0.045], [x + 0.027, PULLEY.y + 0.02, z - 0.045], 0.012, 10)); }
    b.add(STEEL, ...[-0.2, 0.2].map((x) => rod([px + x, 0.06, PILE.z], [px + x, 2.35, PILE.z], 0.011, 10))); b.add(IRON, block(px, 0.07, PILE.z, 0.5, 0.14, 0.5, 0.01)); b.add(RUBBER, block(px, 0.155, PILE.z, 0.3, 0.03, 0.4, 0.006));
    // The corner for the picture: a roll of green paper on two stands, and a lamp under an umbrella.
    const c = CORNER - 0.05; b.add(IRON, ...[-0.98, 0.98].flatMap((x) => [rod([c + x, 0, -1.02], [c + x, 2.62, -1.02], 0.016, 10), rod([c + x - 0.2, 0.02, -1.02], [c + x + 0.2, 0.02, -1.02], 0.014, 8), rod([c + x, 0.02, -1.2], [c + x, 0.02, -0.84], 0.014, 8)])); b.add({ hex: 0xb7a98a, rough: 0.9, metal: 0 }, rod([c - 1, 2.6, -1.02], [c + 1, 2.6, -1.02], 0.04, 18));
    const room = new T.Mesh(b.build(), this.look3); room.receiveShadow = true; scene.add(room);

    const sheet = new T.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 }), q = positionLocal, soft = sin(q.x.mul(5.1).add(q.y.mul(1.7))).mul(sin(q.y.mul(3.3).sub(q.x.mul(2.1)).add(1))).mul(0.5).add(0.5), line = smoothstep(0.09, 0, q.y.sub(1.52).add(sin(q.x.mul(2)).mul(0.03)).abs()); // out of focus, as if there were something behind him
    sheet.colorNode = vec3(0.25, 0.32, 0.15).mul(soft.mul(0.35).add(0.75)).mul(line.mul(-0.16).add(1)).mul(smoothstep(0.1, 1.9, q.y).mul(0.35).add(0.75));
    const paper = new T.PlaneGeometry(1.86, 3.2, 1, 24), at = paper.attributes.position; for (let i = 0; i < at.count; i++) { const d = 1.6 - at.getY(i); const down = 2.6 - d, bent = Math.max(0, 0.35 - down); at.setXYZ(i, at.getX(i), down > 0.35 ? down : 0.35 * (1 - Math.sin(Math.min(HALF, bent / 0.35 * 0.9))) + 0.005, down > 0.35 ? 0 : 0.35 * (1 - Math.cos(Math.min(HALF, bent / 0.35 * 0.9))) + Math.max(0, bent - 0.6) ); } paper.computeVertexNormals();
    const roll = new T.Mesh(paper, sheet); roll.position.set(c, 0, -1); roll.receiveShadow = true; scene.add(roll);
  }
  private letter(): void {
    this.ready = true; const put = (words: string, x: number, y: number, w: number, h: number, ink: string) => { const s = stencil(words, w * 2, h * 2, ink); s.scale.setScalar(0.5); s.position.set(x, y, WALL + 0.004); this.scene.add(s); };
    put('NO PAIN', CURLS, 3.02, 0.62, 0.17, '#f0c23a'); put('NO DEMOCRACY', PULLS, 3.02, 1, 0.17, '#f0c23a');
    const { mesh, place } = posters(5); [[-0.47, 2.3, 0, 0.02], [0.47, 2.34, 1, -0.015], [PULLS - 0.19, 2.32, 2, -0.02], [PULLS + 0.53, 2.3, 0, 0.012], [CORNER + 1.45, 2.3, 1, 0.02]].forEach(([x, y, n, turn], i) => place(i, n, x, y, WALL + 0.012, turn)); this.scene.add(mesh);
  }

  resize(w: number, h: number): void { this.size = { w, h }; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.monitorCamera.updateProjectionMatrix(); this.frame(SHOTS.curls, SHOTS.curls, 0, 0, 0); }
  /** From one picture to the next one, and as much of it as fits between the readouts. */
  private frame(a: Shot, b: Shot, k: number, dx: number, dy: number): void {
    const { top, bottom } = this.clear, { h } = this.size, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    for (const [c, share, slide] of [[this.camera, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.98, 0]] as const) {
      const fit = (f: Shot): number[] => { const far = Math.max((f.high - f.low) / 2 / (half * share), f.w / 2 / (half * c.aspect)); return [f.x, (f.high + f.low) / 2 - slide * 2 * half * far, far]; }, p = fit(a), q = fit(b), [x, y, far] = p.map((v, i) => v + (q[i] - v) * k);
      c.position.set(x + dx, y + dy + Math.sin(PITCH) * far, Math.cos(PITCH) * far); c.lookAt(x + dx, y + dy, 0); c.updateMatrixWorld();
    }
  }

  update(run: CurlRun, dt: number, still: boolean): void {
    if (!this.ready) this.letter();
    const t = run.time, fresh = run !== this.run, { since } = run;
    if (fresh) { this.run = run; this.last = t; this.pumped = [run.pump(0), run.pump(1)]; this.pops = [-9, -9]; this.at = run.p; this.speed = this.swing = 0; this.reps = run.count; this.slips = run.slips; this.jolt = 0; this.flashed = since > PHOTO; this.sweat.clear(); this.chalk.clear(); this.smoke.clear(); }
    const step = Math.min(0.5, Math.max(0, t - this.last)); this.last = t;
    const k = still ? 0 : t, swap = run.swapAt < Infinity ? (t - run.swapAt) / SWAP : run.set ? 1 : 0, corner = smooth(PAN, PAN + PANS, since), posing = since > PAN + PANS * 0.5;

    // Which place we look at.
    const wide = smooth(PHOTO + LOOKED - 0.1, PHOTO + LOOKED + 0.75, since), last = run.set ? SHOTS.pulls : SHOTS.curls, shake = still ? 0 : this.jolt * 0.012; this.jolt *= Math.exp(-step * 8);
    const dx = shake * Math.sin(t * 91), dy = shake * Math.sin(t * 77);
    if (wide > 0) this.frame(SHOTS.pose, SHOTS.room, wide, dx, dy); else if (corner > 0) this.frame(last, SHOTS.pose, corner, dx, dy); else this.frame(SHOTS.curls, SHOTS.pulls, smooth(0.3, 0.95, swap), dx, dy);
    const x = this.camera.position.x; this.key.position.set(x - 1.25 + 1.75 * corner * (1 - wide * 0.4), 3.3 - 0.5 * corner, 2.7); this.key.target.position.set(x + 0.02, 1.15, -0.15); this.key.target.updateMatrixWorld();

    // How big the arms are: each rep blows them up a little too far, and then they settle.
    this.happen(run, still);
    for (const i of [0, 1]) { const goal = run.pump(i); this.pumped[i] += (goal - this.pumped[i]) * (1 - Math.exp(-step * 7)); }
    const size = (i: number) => { const s = t - this.pops[i], pop = s >= 0 && s < 0.9 && !still ? 0.16 * Math.sin(s * 13) * Math.exp(-s * 5) : 0; return Math.max(0, this.pumped[i] + pop); };

    this.poseCurls(run, k, step, size(0), posing); this.posePulls(run, k, size(1), posing, swap); this.posePicture(run, k, still, size, posing); this.poseGeneral(run, k, step, still);
    this.guns.instanceMatrix.needsUpdate = true;
    const shot = since - PHOTO; this.flash.intensity = shot > 0 ? 34 * Math.exp(-shot * 5.5) : 0;
    this.sweat.update(step, 6, 0.01); this.chalk.update(step, this.camera.quaternion); this.smoke.update(step, this.camera.quaternion);
  }

  private gun(n: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1): void { const { o } = this; o.position.set(x, y, z); o.rotation.set(rx, ry, rz, 'YXZ'); o.scale.setScalar(s); o.updateMatrix(); this.guns.setMatrixAt(n, o.matrix); }

  private happen(run: CurlRun, still: boolean): void {
    const t = run.time, head = (i: number) => this.crew[i].head.getWorldPosition(V());
    if (run.count > this.reps) { const i = run.set; this.pops[i] = t; if (!still) { const h = head(i); for (let n = 0; n < 7; n++) this.sweat.add({ x: h.x + (chance(n + t) - 0.5) * 0.16, y: h.y + 0.12, z: h.z + 0.1, vx: (chance(n * 3 + t) - 0.5) * 1.5, vy: 0.5 + chance(n * 5 + t), vz: 0.3 + chance(n * 7), life: 0.7, size: 0.7 + chance(n * 9) }); } } this.reps = run.count;
    if (run.slips > this.slips && run.time - run.bonkAt < 0.1) { this.jolt = 1; if (!still) for (let n = 0; n < 8; n++) this.chalk.add((run.set ? PULLS : CURLS) + (chance(n) - 0.5) * 0.3, run.set ? 0.75 : 1.5, 0.3, (chance(n * 3) - 0.5) * 0.8, 0.2 * chance(n * 5), 0.09, 0.8, [0.9, 0.9, 0.88, 0.3]); } this.slips = run.slips;
    if (!this.flashed && run.since > PHOTO) this.flashed = true;
  }

  /** Somebody who stands at `x`, turned by `turn` from facing you. */
  private stands(p: Person, x: number, z: number, turn: number): (to: T.Vector3) => T.Vector3 { p.body.position.set(x, 0.022, z); p.body.rotation.set(0, Math.PI + turn, 0); p.body.updateMatrixWorld(true); return (v) => p.body.localToWorld(v); }
  /** Both arms up and bent, the way it is done in front of a mirror. */
  private flaunt(p: Person, k: number, t: number): void {
    p.body.updateMatrixWorld(true); const j = Math.sin(t * 23) * 0.003 * k;
    for (const i of [0, 1]) { const s = i ? 1 : -1, was = p.armed(i), at = p.shoulder(i).sub(p.body.position), q = p.body.quaternion, out = V(s).applyQuaternion(q); at.add(p.body.position).addScaledVector(out, 0.19 + j).add(V(0, 0.31, 0)).addScaledVector(V(0, 0, -1).applyQuaternion(q), 0.05); p.clasp(i, at, V(0, 0, 1).applyQuaternion(q), 7, out); if (k < 1) { const to = p.armed(i); p.blend(i, was, 1); p.blend(i, to, k); } }
  }

  private poseCurls(run: CurlRun, k: number, step: number, size: number, posing: boolean): void {
    const p = this.crew[0], face = this.faces[0], t = run.time, mine = run.set === 0, { swapAt } = run, done = swapAt < Infinity ? t - swapAt : run.set ? 9 : run.since > 0 ? run.since : -1;
    const was = mine && done < 0 ? run.p : 0, v = step ? (run.p - this.at) / step : 0; if (mine) { this.speed += (v - this.speed) * Math.min(1, step * 14); this.at = run.p; }
    const hurt = mine && t - run.bonkAt < DAZED ? 1 - smooth(0.25, DAZED, t - run.bonkAt) : 0, down = smooth(0, 0.35, done), lift = done >= 0 ? Math.max(0, run.p) : was, effort = mine && run.held ? 0.35 + 0.65 * lift : lift * 0.3;
    // The bar goes around the elbows, and at the very end the elbows come along, up to the chin.
    const a = 0.42 + 2.0 * lift, far = lift ** 4, y = 1.105 - 0.3 * Math.cos(a) + 0.13 * far, z = 0.05 + 0.3 * Math.sin(a) + 0.05 * far - 0.02 * hurt, tremble = k ? effort * 0.0035 * Math.sin(k * 67) : 0, tilt = k ? 0.02 * Math.sin(k * 2.3) * lift : 0, rest = posing ? 0 : 1;
    const low = y * (1 - down) + 0.14 * down, back = z + 0.1 * down; this.swing += ((-this.speed * 0.13) - this.swing) * Math.min(1, step * 9);
    this.bar.position.set(CURLS, low + tremble, back); this.bar.rotation.set(0, 0, tilt);
    for (const i of [0, 1]) { const s = i ? 1 : -1; this.gun(i, CURLS + s * WEIGHT, low + tremble + s * WEIGHT * Math.sin(tilt), back, this.swing + 0.02 * s * Math.sin(k * 3.1 + i), Math.PI, tilt); }
    if (!rest) return;
    p.wield(0, done >= 0 ? 0.5 * smooth(0, 0.18, done) * (1 - smooth(0.22, 0.5, done)) : -0.05 - 0.13 * effort, effort, k); const at = this.stands(p, CURLS, -0.02, 0);
    p.head.rotation.set(-0.02 + 0.16 * effort + 0.5 * hurt, 0.03 * Math.sin(k * 1.1), 0.05 * Math.sin(k * 0.7) * (1 - effort) + 0.1 * hurt * Math.sin(k * 31)); p.body.updateMatrixWorld(true); at(V());
    const palm = V(0, -Math.sin(a), -Math.cos(a)).applyAxisAngle(V(1), 0.35);
    for (const i of [0, 1]) { const s = i ? -1 : 1; p.clasp(i, V(CURLS + s * GRIP, low + tremble, back), V(1), 0.15, palm); }
    if (done > 0.2) this.flaunt(p, smooth(0.25, 0.6, done), k);
    this.arms[0].set(size, done > 0.3 ? smooth(0.3, 0.6, done) : smooth(0.35, 1, lift) * 0.8);
    face.set(hurt ? 1 : done > 0.3 ? 0.9 : mine && run.held ? 0.35 + 0.4 * lift : 0.12, hurt ? 1 : -0.9 * (done > 0.3 ? 1 : 0.3 + 0.7 * effort), hurt > 0.4 ? 1 : 0); face.look(0, done > 0.3 ? 0 : -0.25 * (1 - lift));
  }

  private posePulls(run: CurlRun, k: number, size: number, posing: boolean, swap: number): void {
    const p = this.crew[1], face = this.faces[1], t = run.time, mine = run.set === 1, done = mine && run.since > 0 ? run.since : -1, lift = mine ? run.p : 0, hurt = mine && t - run.bonkAt < DAZED ? 1 - smooth(0.25, DAZED, t - run.bonkAt) : 0, effort = mine && run.held && done < 0 ? 0.35 + 0.65 * lift : lift * 0.3, turn = -0.32;
    const a = 2.25 - 1.95 * lift, free = done >= 0 ? smooth(0.05, 0.4, done) : 0, tremble = k ? effort * 0.0035 * Math.sin(k * 71) : 0, far = lift ** 5, lean = 0.1 + 0.16 * lift + 0.3 * hurt;
    p.wield(0, 0.25 * lean + 0.1 * effort, effort, k); const at = this.stands(p, PULLS, 0.02, turn);
    const grip = at(V(0, 1.12 - 0.24 * Math.cos(a) - 0.03 * far + tremble, -(0.1 + 0.27 * Math.sin(a) + 0.03 * far))), up = V(PULLS, 2.02, PULLEY.z), bar = grip.clone().lerp(up, free), along = V(1).applyAxisAngle(V(0, 1), turn);
    this.handle.position.copy(bar); this.handle.rotation.set(0, turn, 0); const top = V(PULLS, PULLEY.y + 0.02, PULLEY.z), end = bar.clone().add(V(0, 0.06, 0)); this.string(this.cable, top, end);
    const rises = PILE.rises * lift * (1 - free), x = PULLS + PILE.x, y = PILE.low - 0.115 + rises + tremble; for (let i = 0; i < PILE.n; i++) this.gun(3 + i - 1, x, y + PILE.up * (i + 0.5), PILE.z, 0, Math.PI, 0); this.straps.position.set(x, y, PILE.z); this.string(this.tail, V(x, PULLEY.y, PILE.z), V(x, y + PILE.n * PILE.up + 0.1, PILE.z));
    if (posing) return;
    p.head.rotation.set(0.02 + 0.14 * effort - 0.4 * hurt, 0.25 - 0.05 * Math.sin(k * 1.1), 0.05 * Math.sin(k * 0.8) * (1 - effort) + 0.1 * hurt * Math.sin(k * 31)); p.body.updateMatrixWorld(true);
    const back = V(0, Math.sin(a), -Math.cos(a)).applyQuaternion(p.body.quaternion);
    for (const i of [0, 1]) { const s = i ? -1 : 1; p.clasp(i, grip.clone().addScaledVector(along, s * HANDLE), along, 0.15, back); }
    if (done > 0) this.flaunt(p, smooth(0.1, 0.45, done), k); else if (swap < 0.5) this.flaunt(p, 0, k);
    this.arms[1].set(size, done > 0.2 ? smooth(0.2, 0.5, done) : 0.25 * smooth(0.3, 0, lift));
    face.set(hurt ? 1 : done > 0.3 ? 0.9 : mine && run.held ? 0.35 + 0.4 * lift : 0.12, hurt ? 1 : -0.9 * (done > 0.3 ? 1 : 0.3 + 0.7 * effort), hurt > 0.4 ? 1 : 0); face.look(-0.2, hurt ? -0.4 : 0);
  }
  private string(m: T.Mesh, from: T.Vector3, to: T.Vector3): void { const d = to.clone().sub(from), l = d.length(); m.position.copy(from); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(V(0, -1), d.divideScalar(l)); }

  /** Like on the poster: the launcher on the shoulder, and do not smile. */
  private posePicture(run: CurlRun, k: number, still: boolean, size: (i: number) => number, posing: boolean): void {
    const N = 2 + PILE.n; this.paint.value = posing ? 1 : 0;
    if (!posing) { this.gun(N, CORNER - 0.3, 0.52, -0.2, HALF, 0, 0); return; }
    const [a, b] = this.crew, [fa, fb] = this.faces, since = run.since, weak = 1 - Math.min(run.pump(0), 1), up = smooth(PAN + PANS * 0.7, POSED, since), frozen = since > PHOTO && since < PHOTO + LOOKED, s = frozen || still ? 0 : k, caught = smooth(YELL - 0.05, YELL + 0.15, since), hide = smooth(YELL + 0.2, YELL + 0.75, since), jump = caught * (1 - smooth(YELL + 0.1, YELL + 0.45, since)), lies = since > LIE;
    const sag = weak * (0.05 + 0.02 * Math.sin(s * 9)) * up, wob = weak * 0.05 * Math.sin(s * 11) * +(!frozen);
    // The one in front, three quarters to you.
    a.attend(s * 0.5, 0, 0.12 * weak); a.bow(0.16, 0.03 * weak * Math.sin(s * 6)); a.body.position.set(CORNER + 0.11, 0.008 + 0.05 * jump, 0.1); a.body.rotation.set(0, Math.PI - 0.42 * (1 - hide) + 0.25 * hide, 0);
    a.head.rotation.set(0.06 - 0.02 * hide, -0.3 * (1 - hide) - 0.5 * hide, 0.07 * (1 - hide)); a.body.updateMatrixWorld(true);
    const held = V(CORNER - 0.25, 1.57 - sag - 0.3 * (1 - up), 0.14), lowered = V(CORNER + 0.08, 1.02, -0.16), gun = held.clone().lerp(lowered, hide), arc = Math.sin(hide * Math.PI) * 0.28; gun.x -= arc; gun.y += 0.05 * jump;
    const yaw = Math.PI + 0.26 + (HALF - 0.36) * hide, dip = 0.02 - 0.35 * (1 - up) + wob - 0.1 * weak * up; this.gun(N, gun.x, gun.y, gun.z, dip * (1 - hide), yaw, 0);
    const { o } = this, spot = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(o.matrix);
    // Both hands under the front of it. Behind the back, each has an end.
    const right = spot(0.02, -COMMANDO.half - 0.012, -0.31), left = spot(-0.05, -COMMANDO.half - 0.04, -0.2);
    for (const i of [1, 0]) {
      a.touch(i, (i ? right : left).clone(), i ? 0.25 : 0.2, i ? 0.1 : 0); a.relax(i); a.palm(i, i ? V(0.55, 0.15, 0.8) : V(-0.85, 0.25, 0.45), V(0.1, -1, 0.25));
      if (hide > 0) { const was = a.armed(i), to = a.body.localToWorld(V((i ? 1 : -1) * 0.2, 1.02, 0.17)); a.touch(i, to, 1.6, 1); a.relax(i); const then = a.armed(i); a.blend(i, was, 1); a.blend(i, then, hide); }
    }
    this.arms[0].set(size(0), 0.75 * (1 - 0.8 * hide), 1);
    const open = lies && since < LIE + 1.2 && !still ? 0.35 + 0.35 * Math.abs(Math.sin(k * 11)) : 0;
    fa.set(caught ? Math.max(open, 0.5 * (1 - hide)) : 0.03, caught ? 0.9 : weak > 0.5 ? 0.3 : -0.55); fa.look(caught ? 0.45 : -0.02, caught ? 0.04 : -0.04, caught);
    // And the one behind, who does what he can without one.
    b.attend(s * 0.7, 0, 0); b.body.position.set(CORNER + 0.4 + 0.02 * hide, 0.03 * jump, -0.42); b.body.rotation.set(0, Math.PI + 0.14 - 0.1 * hide, 0); b.bow(0.18, 0); b.head.rotation.set(0.05, 0.16 * (1 - hide) - 0.55 * hide, -0.1 * (1 - hide)); b.body.updateMatrixWorld(true);
    for (const i of [0, 1]) { const t = i ? 1 : -1; b.touch(i, b.body.localToWorld(V(t * 0.24, 1.0, -0.06).lerp(V(t * 0.27, 0.86, -0.02), hide)), 2.2 - 1.9 * hide, 0.5); b.relax(i); } // on the hips, and then nowhere near a weapon
    this.arms[1].set(size(1), 0.3 * (1 - hide), 1); fb.set(caught ? 0.35 * (1 - hide) + 0.1 : 0.02, caught ? 1 : -0.7); fb.look(caught ? 0.4 : 0, 0.02, caught);
  }

  /** He counts them every evening. */
  private poseGeneral(run: CurlRun, k: number, step: number, still: boolean): void {
    const { general: g } = this, { person: p, face, body } = g, since = run.since, here = since - DOOR, on = here > -0.1; body.visible = on; if (!on) { body.position.set(CORNER + 3, 0, 0); return; }
    const walk = Math.max(0, Math.min(1, here / WALKS)), far = 1.75 * (1 - walk * (2 - walk)), x = CORNER + 0.96 + far, yells = since > YELL && since < LIE - 0.25, pulse = still ? 0.5 : Math.abs(Math.sin(k * 10)), turn = smooth(0.75, 1, walk);
    body.position.set(x, 0, 0.16); body.rotation.set(0, HALF + 0.12 + 0.62 * turn, 0);
    if (walk < 1) p.stroll(-far * 5.2, false); else p.stand();
    const fury = yells && walk >= 1 ? 1 : 0; p.bow(-0.1 * fury - 0.05 * fury * pulse, 0); p.head.rotation.set(-0.02 + 0.07 * fury * pulse, 0.14 - 0.3 * +(since > YELL + 2.4 && since < YELL + 3.6), 0.03 * fury * Math.sin(k * 17)); body.updateMatrixWorld(true);
    if (walk > 0.7) { // one hand points at the thing behind his back, the other one asks for the rest
      const up = smooth(0.7, 1, walk) * (since > LIE ? 1 - smooth(LIE + 0.1, LIE + 0.5, since) : 1), was = p.armed(1), to = body.localToWorld(V(0.16, 1.38 + 0.05 * pulse * fury, -0.44)); p.touch(1, to, 0.8); p.palm(1, V(-0.9, 0.05, 0.35), V(0, 1, 0)); const then = p.armed(1); p.blend(1, was, 1); p.blend(1, then, up);
      const w0 = p.armed(0), hip = body.localToWorld(V(-0.27, 1.02, -0.06)); p.touch(0, hip, 2.5, 0.6); p.relax(0); const h = p.armed(0); p.blend(0, w0, 1); p.blend(0, h, smooth(0.7, 1, walk));
    }
    g.smokes(yells ? 1 : 0.1, k); face.set(yells ? 0.35 + 0.75 * pulse : 0.05, -1); face.look(-0.05, -0.05); g.ember.value = yells ? 0.9 : 0.35; g.cigar.scale.setScalar(1.35);
    this.smoked += step; while (this.smoked > 0.13) { this.smoked -= 0.13; if (still) continue; const e = g.end(), r = Math.random(); this.smoke.add(e.x, e.y + 0.02, e.z + 0.02, (r - 0.5) * 0.15, 0.26 + 0.12 * r, 0.06 + 0.05 * r, 1.3, [0.6, 0.6, 0.62, 0.28]); }
  }

  /** Everything at once, for the shaders. */
  showEverything(): void { this.general.body.visible = true; this.paint.value = 1; this.chalk.add(0, 1, 0, 0, 0, 0.01, 1, [0, 0, 0, 0]); this.chalk.update(0.01); this.smoke.add(0, 1, 0, 0, 0, 0.01, 1, [0, 0, 0, 0]); this.smoke.update(0.01); this.run = null; }
}

