import * as T from 'three/webgpu';
import { Fn, attribute, mix, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LINGERS, SIZE, landAt, type Group, type SeekRun, type Shot, type Target } from '../game/seek';
import type { BotKind } from '../game/skirmish';
import { Band, smoke } from './airshow';
import { sunward, type BotModel } from './bots3d';
import { modelNear } from './closeup';
import { reflections } from './contact';
import type { Person } from './crew';
import { billow, enamel, glare, haze as thick, metal, mottle } from './daylight';
import { caped, cloth, farWoods, grassField, ground, ridge, turf, weave } from './outdoors';
import { conifer } from './trees';
import { Rng } from '../game/rng';
import { smooth } from './planet';
import { Bits } from './range';
import { JOINT, WHEEL, car, walker, wheel } from './vehicles';
import { missile } from './tanks';
import { Favorites, ON_CAPED } from './wardrobe';

// The simulator where a launcher learns what to lock onto, as its own sight sees it: a meadow with hills behind it, bots
// that walk around, and the squad among them. In meters, looking toward -z, and up from the ground. You stand on a hill.

const SUN = new T.Vector3(-0.56, 0.6, 0.57).normalize(); // over your left shoulder, so everybody is lit
const MOST = 6; // of one kind of bot at once
const PITCH = { wasp: -0.2, spear: -0.14 };
const ROOM = { w: 0.405, h: 0.95 }; // how much of the world has to fit on a phone, as the tangent of an angle
const BLASTS = 10, PUFFS = 13; // at once, and how many puffs each is made of
const BEAMS = 14;
const UP = new T.Vector3(0, 1, 0);
const roll = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };

const haze = (dir: T.Node<'vec3'>): T.Node<'vec3'> => mix(vec3(0.5, 0.58, 0.68), vec3(0.72, 0.66, 0.56), smoothstep(0.8, -0.8, dir.x));
const sky = (dir: T.Node<'vec3'>): T.Node<'vec3'> => {
  const up = dir.y.max(0), clear = mix(mix(vec3(0.03, 0.12, 0.36), vec3(0.14, 0.32, 0.62), up.mul(-2.3).exp()), haze(dir), up.mul(-7).exp());
  const at = vec2(dir.x.atan(dir.z.negate()), dir.y.mul(1.7)), wool = (p: T.Node<'vec2'>) => texture(mottle, p).r.mul(0.52).add(texture(mottle, p.mul(2.3)).g.mul(0.28)).add(texture(mottle, p.mul(5.3)).r.mul(0.13)).add(texture(mottle, p.mul(11.9)).g.mul(0.07));
  const p = at.mul(0.36).add(vec2(0.31, 0.17)), over = dir.y.sub(0.06).div(0.32), a = wool(p), b = wool(p.add(vec2(-0.012, 0.018))), need = over.max(0).pow(0.8).mul(0.22).add(0.45).add(smoothstep(0.08, -0.12, over).mul(0.4)), dense = smoothstep(need, need.add(0.06), a);
  const lit = a.sub(b).mul(5).add(over.mul(0.6)).add(0.36).sub(a.sub(need).mul(0.8)).clamp(0, 1);
  return mix(clear, mix(mix(vec3(0.36, 0.42, 0.52), vec3(1.12, 1.03, 0.9), lit), haze(dir), 0.25), dense.mul(0.94));
};

interface Herd { model: BotModel; body: T.InstancedMesh; legs: T.InstancedMesh | null; saws: T.InstancedMesh | null; top: T.InstancedMesh | null; n: number }
interface Blast { at: T.Vector3; born: number; size: number; seed: number }

export class Proving {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(50, 1, 0.5, 4000);
  readonly monitorCamera = new T.PerspectiveCamera(50, 0.82 / 0.56, 0.5, 4000);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 150 };
  private size = { w: 1, h: 1 };
  private focal = 800;
  private sun = new T.DirectionalLight(0xffe6c2, 4.6);
  private wind = uniform(0); private gust = uniform(1);
  private herds = new Map<BotKind, Herd>();
  private suits: T.InstancedMesh[]; private cars: T.InstancedMesh[];
  private squad: Person[]; private favorites: Favorites;
  private boxes: T.Group[]; private suited: { diver: T.Group[]; mech: T.Group[] }; private signs: { bot: T.Group; mech: T.Group }[] = [];
  private rockets: T.InstancedMesh; private flames: T.InstancedMesh; private trails: Band[];
  private beams: T.InstancedMesh; private beamInk: T.InstancedBufferAttribute;
  private puffs: T.InstancedMesh; private puffInk: T.InstancedBufferAttribute;
  private flashes: T.InstancedMesh; private flashInk: T.InstancedBufferAttribute;
  private dirt: Bits; private blasts: Blast[] = [];
  private run: SeekRun | null = null; private seen = 0; private burst = new Set<number>(); private shake = 0;
  private o = new T.Object3D(); private p = new T.Object3D(); private ink = new T.Color();

  constructor() {
    const { scene, sun } = this;
    scene.background = new T.Color(0x86a9d6); scene.environment = reflections(); scene.environmentIntensity = 0.4;
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 110 });
    const dome = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false }); dome.fragmentNode = Fn(() => vec4(sky(positionLocal.normalize()), 1))();
    const over = new T.Mesh(new T.SphereGeometry(1500, 40, 24), dome); over.renderOrder = -10; over.frustumCulled = false;
    scene.add(sun, sun.target, new T.HemisphereLight(0x9cc2ff, 0x8a8a58, 1.5), over);
    this.buildLand();

    for (const kind of ['devastator', 'berserker', 'strider', 'hulk', 'tank', 'factory'] as const) this.herds.set(kind, this.herd(modelNear(kind), kind === 'factory' ? 1 : kind === 'tank' ? 2 : MOST));
    const paint = enamel(1), many = (g: T.BufferGeometry, n: number) => { const m = new T.InstancedMesh(g, paint, n); m.frustumCulled = false; m.castShadow = true; m.renderOrder = 1; scene.add(m); return m; };
    const w = walker('mech')!, c = car('frv')!;
    this.suits = [many(mergeGeometries([w.hips, w.torso, ...w.mounts.map((m) => m.model.clone().translate(...m.at))])!, 2), many(w.thigh, 4), many(w.shin, 4), many(w.foot, 4)];
    this.cars = [many(mergeGeometries([c.body, c.mount.model.clone().translate(...c.mount.at)])!, 1), many(wheel(), 4)];
    this.squad = [0, 1, 2, 3].map((id) => { const who = caped(id, this.wind, this.gust); who.body.rotation.order = 'YXZ'; scene.add(who.body); return who; });
    this.favorites = new Favorites(this.squad, ...ON_CAPED);
    this.boxes = [this.costume(), this.costume()];
    this.suited = { diver: [this.playsDiver(), this.playsDiver()], mech: [this.playsMech()] };
    this.signs = [0, 1].map(() => ({ bot: this.sign('NOT A BOT', true), mech: this.sign('I AM A BOT', false) }));
    for (const s of this.signs) scene.add(s.bot, s.mech);

    // Missiles, the fire behind them, and seven thin lines of smoke.
    this.rockets = new T.InstancedMesh(missile(), paint, 8); this.rockets.frustumCulled = false; this.rockets.renderOrder = 6;
    const add = () => new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), fire = add(), r = uv().sub(0.5).length().mul(2);
    fire.colorNode = vec3(6, 2.6, 0.7).mul(smoothstep(1, 0, r).pow(2.6)).add(vec3(7, 6, 4).mul(smoothstep(0.3, 0.08, r)));
    this.flames = new T.InstancedMesh(new T.PlaneGeometry(1, 1), fire, 8); this.flames.frustumCulled = false; this.flames.renderOrder = 9;
    this.trails = Array.from({ length: 8 }, () => new Band(44, smoke([0.86, 0.88, 0.92], 1.25, 0.6)));
    // Whoever comes or goes does it in a column of light: nobody forgets that this is not real.
    const ray = add(), ink = attribute<'vec4'>('ink', 'vec4'), off = uv().x.sub(0.5).abs().mul(2);
    ray.colorNode = ink.rgb.mul(smoothstep(1, 0.1, off).pow(1.5).mul(0.35).add(smoothstep(0.86, 0.95, off).mul(smoothstep(1, 0.97, off)).mul(1.1))).mul(uv().y.oneMinus().pow(1.6)).mul(uv().y.mul(46).sub(ink.a.mul(9)).sin().mul(0.22).add(0.78)).mul(ink.a);
    const plane = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0); this.beamInk = new T.InstancedBufferAttribute(new Float32Array(BEAMS * 4), 4); plane.setAttribute('ink', this.beamInk);
    this.beams = new T.InstancedMesh(plane, ray, BEAMS); this.beams.frustumCulled = false; this.beams.renderOrder = 7;
    // Fire that turns into smoke. `ink` is how old it is, how hot, how much of it there is, and which way it is turned.
    const ball = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), at = uv().sub(0.5).mul(2), k = attribute<'vec4'>('ink', 'vec4'), look = texture(billow, uv().mul(0.42).add(vec2(k.w.mul(0.37), k.w.mul(0.71)))), side = look.rg.sub(0.5).mul(2), round = at.length();
    const face = vec3(side.x.add(at.x.mul(0.8)), side.y.add(at.y.mul(0.8)), 0.55).normalize(), sunny = face.dot(vec3(-0.6, 0.62, 0.5)).mul(0.6).add(0.42).clamp(0, 1), deep = look.b;
    const grey = mix(vec3(0.05, 0.048, 0.05), vec3(0.44, 0.38, 0.33), sunny.mul(deep.mul(0.6).add(0.5))), hot = mix(vec3(1.5, 0.22, 0.02), vec3(3.6, 1.55, 0.26), k.y.mul(1.3).sub(round.mul(0.55)).add(deep.sub(0.5)).clamp(0, 1));
    ball.colorNode = mix(grey, hot, smoothstep(0.05, 0.5, k.y.add(deep.mul(0.5)).sub(0.42))); ball.opacityNode = smoothstep(1, 0.62, round.add(deep.oneMinus().mul(0.42)).add(k.x.mul(0.25))).mul(k.z);
    const card = new T.PlaneGeometry(1, 1); this.puffInk = new T.InstancedBufferAttribute(new Float32Array(BLASTS * PUFFS * 4), 4); card.setAttribute('ink', this.puffInk);
    this.puffs = new T.InstancedMesh(card, ball, BLASTS * PUFFS); this.puffs.frustumCulled = false; this.puffs.renderOrder = 8;
    const glow = add(), f = attribute<'float'>('ink', 'float'); glow.colorNode = vec3(5, 2.7, 0.9).mul(smoothstep(1, 0, r).pow(2.2)).mul(f);
    const flash = new T.PlaneGeometry(1, 1); this.flashInk = new T.InstancedBufferAttribute(new Float32Array(BLASTS), 1); flash.setAttribute('ink', this.flashInk);
    this.flashes = new T.InstancedMesh(flash, glow, BLASTS); this.flashes.frustumCulled = false; this.flashes.renderOrder = 10;
    this.dirt = new Bits(new T.IcosahedronGeometry(0.16, 0), new T.MeshStandardMaterial({ color: 0x2c2620, roughness: 1 }), 120, (o, b) => o.rotation.set(b.spin * b.age, b.spin * b.age * 0.7, 0));
    scene.add(this.rockets, this.flames, ...this.trails.map((b) => b.mesh), this.beams, this.puffs, this.flashes, this.dirt.mesh);
  }

  private buildLand(): void {
    const m = new T.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }), far = smoothstep(40, 130, positionWorld.z.negate()), green = vec3(0.5, 0.86, 0.42), dry = vec3(0.86, 0.94, 0.58);
    const cover = turf(green, dry, 1.1).mul(texture(mottle, positionWorld.xz.div(160)).g.mul(0.9).add(0.55));
    m.colorNode = Fn(() => cover.mul(far.mul(0.5).oneMinus()))(); m.emissiveNode = haze(positionWorld.normalize()).mul(far.mul(far)).mul(0.36);
    const land = new T.Mesh(ground(landAt), m); land.receiveShadow = true;
    this.scene.add(land, ...grassField(this.wind, this.gust, green, dry, vec3(0.12, 0.12, 0.05), landAt), farWoods((d) => haze(d).mul(0.62), vec3(1.75, 1.5, 1.15), vec3(0.15, 0.21, 0.32), 0.26, landAt, 26, conifer(new Rng(5), 'spruce', 1)));
    [[130, 17, 0.2, 5], [210, 36, 0.4, 9], [380, 84, 0.56, 14]].forEach(([dist, tall, pale, seed], row) => {
      const high = uniform(tall), faded = uniform(pale), r = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, fog: false }), q = positionLocal, up = q.y.div(high), tex = texture(mottle, vec2(q.x.div(high.mul(2.6)).add(up.mul(0.35)), up.mul(0.42))), slope = texture(mottle, vec2(q.x.div(high.mul(1.7)).sub(up.mul(0.3)), up.mul(0.5))).b.mul(0.7).add(texture(mottle, vec2(q.x.div(high.mul(0.6)).add(up.mul(0.5)), up.mul(1.1))).b.mul(0.3));
      const lit = slope.mul(tex.g.add(0.5)).clamp(0, 1), rock = mix(vec3(0.05, 0.075, 0.07), uniform(row ? new T.Vector3(0.5, 0.5, 0.44) : new T.Vector3(0.32, 0.36, 0.13)), lit.mul(lit).mul(1.5).min(1)), snow = smoothstep(0.42, 0.56, up.add(tex.r.sub(0.5).mul(0.4))).mul(uniform(row > 1 ? 1 : 0));
      r.colorNode = Fn(() => mix(mix(rock, vec3(0.45, 0.52, 0.66).add(lit.mul(0.6)), snow), mix(haze(positionWorld.normalize()), vec3(0.42, 0.54, 0.76), uniform(row * 0.35)), faded.add(smoothstep(0.4, 0, up).mul(faded.oneMinus()).mul(0.7))))();
      const o = new T.Mesh(ridge(dist, tall, seed, row), r); o.position.z = -dist; o.renderOrder = -5 - row; this.scene.add(o);
    });
  }

  private herd(model: BotModel, n: number): Herd {
    const m = metal(), many = (g: T.BufferGeometry | undefined, k: number) => { if (!g) return null; const o = new T.InstancedMesh(g, m, k); for (let i = 0; i < k; i++) o.setColorAt(i, new T.Color(1, 1, 1)); o.frustumCulled = false; o.castShadow = true; o.count = 0; this.scene.add(o); return o; };
    return { model, body: many(model.body, n)!, legs: many(model.leg, n * 2 * (model.legZ?.length ?? 1)), saws: many(model.saw, n * 2), top: many(model.top, n), n: 0 };
  }

  /** Words by hand on cardboard. */
  private card(w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void): T.MeshStandardMaterial {
    const c = document.createElement('canvas'), W = (c.width = 512), H = (c.height = Math.round((512 * h) / w)), g = c.getContext('2d')!;
    g.fillStyle = '#b98a55'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? '#a3764522' : '#d2a46c2e'; g.fillRect(roll(i) * W, roll(i + 0.3) * H, 30 + 160 * roll(i + 0.6), 1.5); }
    for (let i = 0; i < W; i += 14) { g.fillStyle = '#8d633712'; g.fillRect(i, 0, 5, H); }
    draw(g, W, H);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    return new T.MeshStandardMaterial({ map: t, roughness: 0.95 });
  }
  private words(text: string, w: number, h: number): T.MeshStandardMaterial {
    return this.card(w, h, (g, W, H) => {
      g.fillStyle = '#17120d'; g.textAlign = 'center'; g.textBaseline = 'middle'; let size = H * 0.62; g.font = `900 ${size}px "Comic Sans MS", "Arial Black", sans-serif`; size *= Math.min(1, (W * 0.9) / g.measureText(text).width); g.font = `900 ${size}px "Comic Sans MS", "Arial Black", sans-serif`;
      g.translate(W / 2, H / 2); g.rotate(-0.035); g.fillText(text, 0, 0); g.strokeStyle = '#17120d'; g.lineWidth = 5; g.stroke();
    });
  }
  /** A board to hang on somebody big. A bot has a cape with it. */
  private sign(text: string, cape: boolean): T.Group {
    const all = new T.Group(), board = new T.Mesh(new T.BoxGeometry(1.9, 0.62, 0.05), this.words(text, 1.9, 0.62)), rope = new T.MeshStandardMaterial({ color: 0xcbb68a, roughness: 1 }); board.name = 'board'; board.rotation.y = Math.PI; board.castShadow = true; all.add(board);
    for (const s of [-1, 1]) { const r = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.75, 6), rope); r.position.set(s * 0.6, 0.6, 0.08); r.rotation.set(0.25, 0, s * 0.35); all.add(r); }
    if (cape) { const c = new T.Mesh(cloth(), weave(0x3f7fe0, this.wind, this.gust)); c.name = 'cape'; c.castShadow = true; all.add(c); }
    all.visible = false;
    return all;
  }
  /** A bot made of two boxes, a marker and a lot of confidence. It goes over somebody's chest and head. */
  private costume(): T.Group {
    const all = new T.Group(), plain = this.card(1, 1, () => {}), eyes = this.card(1, 1, (g, W, H) => {
      g.fillStyle = '#e01b10'; for (const x of [0.3, 0.7]) { g.beginPath(); g.arc(W * x, H * 0.4, W * 0.13, 0, 7); g.fill(); } g.fillStyle = '#ffd9d2'; for (const x of [0.33, 0.73]) { g.beginPath(); g.arc(W * x, H * 0.36, W * 0.04, 0, 7); g.fill(); }
      g.strokeStyle = '#17120d'; g.lineWidth = 14; g.strokeRect(W * 0.2, H * 0.66, W * 0.6, H * 0.18); for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(W * (0.2 + i * 0.12), H * 0.66); g.lineTo(W * (0.2 + i * 0.12), H * 0.84); g.stroke(); }
    }), front = this.card(1, 1, (g, W, H) => { g.fillStyle = '#17120d'; g.textAlign = 'center'; g.font = `900 ${H * 0.2}px "Comic Sans MS", "Arial Black", sans-serif`; g.fillText('BEEP', W / 2, H * 0.34); g.fillText('BOOP', W / 2, H * 0.57); g.fillStyle = '#e01b10'; for (const x of [0.28, 0.5, 0.72]) { g.beginPath(); g.arc(W * x, H * 0.77, W * 0.06, 0, 7); g.fill(); } });
    // They face -z.
    const faced = (own: T.Material) => [plain, plain, plain, plain, plain, own], head = new T.Mesh(new T.BoxGeometry(0.44, 0.42, 0.44), faced(eyes)), body = new T.Mesh(new T.BoxGeometry(0.62, 0.62, 0.44), faced(front)), foil = new T.MeshStandardMaterial({ color: 0xd7dde0, metalness: 0.9, roughness: 0.3 });
    head.position.set(0, 0.74, -0.02); body.position.set(0, 0.2, -0.03); head.rotation.z = 0.06; all.add(head, body);
    for (const s of [-1, 1]) { const rod = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.3, 6), foil), tip = new T.Mesh(new T.SphereGeometry(0.045, 12, 8), foil); rod.position.set(s * 0.13, 1.08, 0); rod.rotation.z = -s * 0.25; tip.position.set(s * 0.166, 1.23, 0); all.add(rod, tip); }
    all.traverse((o) => { o.castShadow = o.receiveShadow = true; }); all.visible = false; this.scene.add(all);
    return all;
  }

  /** Cardboard boxes in one mesh. What somebody drew on the front comes from the left of the sheet, as `u` and `v` from 0 to 1, and the other sides are bare. */
  private boxed(parts: { size: [number, number, number]; at: [number, number, number]; tilt?: number; front: [u0: number, v0: number, u1: number, v1: number] | null }[], extra: T.BufferGeometry[], art: T.Material): T.Mesh {
    const bare = (g: T.BufferGeometry) => { const q = g.attributes.uv; for (let i = 0; i < q.count; i++) q.setXY(i, 0.77 + 0.2 * q.getX(i), 0.04 + 0.9 * q.getY(i)); return g; };
    const made = parts.map(({ size, at, tilt = 0, front }) => {
      const g = bare(new T.BoxGeometry(...size)), q = g.attributes.uv; // the last four corners are the side that faces -z
      if (front) for (let i = 0; i < 4; i++) q.setXY(20 + i, i % 2 ? front[2] : front[0], i < 2 ? front[3] : front[1]);
      return g.rotateZ(tilt).translate(...at);
    });
    const m = new T.Mesh(mergeGeometries([...made, ...extra.map(bare)])!, art); m.castShadow = m.receiveShadow = true;
    return m;
  }
  /** Marker and leftover paint. The sheet is four wide and two high, and what is right of 0.75 stays bare. */
  private marker(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, ink = '#17120d', wide = 9e9): void {
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${size}px "Comic Sans MS", "Arial Black", sans-serif`; g.fillText(text, x, y, wide);
  }
  private daub(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ink: string, seed: number): void { // painted by hand: the ends of the strokes show
    g.strokeStyle = ink; g.lineCap = 'round'; const n = Math.ceil(h / 9), thick = (h / n) * 1.5; g.lineWidth = thick;
    for (let i = 0; i < n; i++) { const at = y + ((i + 0.5) / n) * h; g.beginPath(); g.moveTo(x + thick / 2 + 9 * roll(seed + i), at); g.lineTo(x + w - thick / 2 - 9 * roll(seed + i * 1.7), at + 2 * roll(i)); g.stroke(); }
  }
  /** A bot that plays a diver: a helmet and armor, both drawn on boxes, and a cape. */
  private playsDiver(): T.Group {
    const art = this.card(2, 1, (g, W, H) => {
      const u = W * 0.375; // the helmet on the left, the armor next to it
      this.daub(g, 10, 14, u - 20, H - 28, '#23262b', 1); this.daub(g, u * 0.12, H * 0.36, u * 0.76, H * 0.2, '#f0c419', 5); this.daub(g, u * 0.4, H * 0.5, u * 0.2, H * 0.26, '#f0c419', 9);
      g.strokeStyle = '#8a8f96'; g.lineWidth = 6; for (const x of [0.2, 0.28, 0.72, 0.8]) { g.beginPath(); g.moveTo(u * x, H * 0.68); g.lineTo(u * x, H * 0.86); g.stroke(); }
      this.daub(g, u + 10, 12, u - 20, H * 0.62, '#23262b', 13); this.daub(g, u + 10, H * 0.68, u - 20, H * 0.1, '#f0c419', 17);
      ['HELLO', 'FELLOW', 'DIVERS'].forEach((word, i) => this.marker(g, word, u * 1.5, H * (0.13 + i * 0.19), H * 0.19, '#f4ead2', u * 0.78));
      this.marker(g, 'THIS SIDE UP', u * 1.5, H * 0.89, H * 0.085, '#6b4a26', u * 0.8);
    });
    const all = new T.Group(); all.add(this.boxed([{ size: [1.02, 0.94, 0.98], at: [0, 3.2, -0.08], tilt: 0.06, front: [0, 0, 0.375, 1] }, { size: [1.76, 1.42, 1.3], at: [0, 2.02, -0.16], tilt: -0.025, front: [0.375, 0, 0.75, 1] }], [], art));
    const c = new T.Mesh(cloth(), weave(0xf0b429, this.wind, this.gust)); c.scale.setScalar(2.3); c.position.set(0, 2.78, 0.3); c.castShadow = true; all.add(c);
    all.visible = false; this.scene.add(all); return all;
  }
  /** A hulk that plays our mech: a cab with windows, a box of missiles on one side, and paper rolls for a gun. */
  private playsMech(): T.Group {
    const art = this.card(2, 1, (g, W, H) => {
      const u = W * 0.375, grey = '#7d8180';
      this.daub(g, 8, 8, u - 16, H - 16, grey, 1); for (const s of [0, 1]) { g.fillStyle = '#1c2630'; g.beginPath(); const x = u * (s ? 0.56 : 0.1); g.moveTo(x, H * 0.12); g.lineTo(x + u * 0.34, H * 0.12); g.lineTo(x + u * (s ? 0.28 : 0.34), H * 0.36); g.lineTo(x + u * (s ? 0 : 0.06), H * 0.36); g.fill(); g.strokeStyle = '#cfe6f2'; g.lineWidth = 5; g.beginPath(); g.moveTo(x + u * 0.12, H * 0.31); g.lineTo(x + u * 0.2, H * 0.17); g.stroke(); }
      this.marker(g, 'YOUR', u / 2, H * 0.52, H * 0.21, '#17120d', u * 0.76); this.marker(g, 'MECH', u / 2, H * 0.73, H * 0.21, '#17120d', u * 0.76);
      for (const x of [0.14, 0.86]) { g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(u * x, H * 0.88, H * 0.05, 0, 7); g.fill(); g.strokeStyle = '#17120d'; g.lineWidth = 5; g.stroke(); }
      this.daub(g, u + 8, 8, u - 16, H - 16, grey, 7); for (let i = 0; i < 12; i++) { g.fillStyle = '#17120d'; g.beginPath(); g.arc(u * (1.2 + 0.3 * (i % 3)), H * (0.14 + 0.24 * Math.floor(i / 3)), H * 0.075, 0, 7); g.fill(); g.fillStyle = '#e01b10'; g.beginPath(); g.arc(u * (1.2 + 0.3 * (i % 3)), H * (0.14 + 0.24 * Math.floor(i / 3)), H * 0.03, 0, 7); g.fill(); }
    });
    const rolls = [[-0.13, 0], [0.13, 0], [0, 0.22]].map(([x, y]) => new T.CylinderGeometry(0.125, 0.125, 1.9, 14, 1, false).rotateX(Math.PI / 2).translate(2.0 + x, 3.35 + y, -1.45));
    const all = new T.Group(); all.add(this.boxed([
      { size: [2.7, 2.25, 2.1], at: [0, 3.35, -0.12], tilt: 0.02, front: [0, 0, 0.375, 1] }, { size: [1.5, 0.75, 1.3], at: [0.05, 4.8, 0], tilt: -0.05, front: null },
      { size: [1.15, 1.6, 1.5], at: [-1.98, 4.15, -0.1], tilt: 0.05, front: [0.375, 0, 0.75, 1] }, { size: [0.7, 0.75, 0.9], at: [2.0, 3.42, -0.2], front: null }], rolls, art));
    all.visible = false; this.scene.add(all); return all;
  }
  /** A costume on whoever wears it. It is blown off, and it was the only thing that held them together. */
  private wear(suit: T.Group, on: T.Matrix4, size: number, dead: number, odd: number): void {
    const up = dead < 0 ? 0 : 7.5 * dead - 7 * dead * dead, turn = Math.max(0, dead);
    suit.visible = true; suit.matrixAutoUpdate = false; suit.matrix.copy(on).multiply(new T.Matrix4().compose(new T.Vector3(1.6 * odd * turn, up, 0.8 * turn), new T.Quaternion().setFromEuler(new T.Euler(1.5 * turn, 2.2 * odd * turn, 0.7 * turn)), new T.Vector3(size, size, size))); suit.matrixWorldNeedsUpdate = true;
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    this.focal = w < h ? Math.max(h / ROOM.h, w / ROOM.w) : h / ROOM.h;
    this.camera.aspect = w / h; this.camera.fov = (2 * Math.atan(h / 2 / this.focal) * 180) / Math.PI; this.camera.updateProjectionMatrix();
  }

  private v = new T.Vector3();
  /** Where on the page something is that lies so far to the side and up, in radians. */
  toPage(az: number, el: number): { x: number; y: number } {
    const c = Math.cos(el), v = this.v.set(Math.sin(az) * c, Math.sin(el), -Math.cos(az) * c).multiplyScalar(40).add(this.still).project(this.steady);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }
  /** Which way a place on the page is. */
  toSight(x: number, y: number): { az: number; el: number } {
    const v = this.v.set((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2, 0.5).unproject(this.steady).sub(this.still).normalize();
    return { az: Math.atan2(v.x, -v.z), el: Math.asin(v.y) };
  }
  /** Radians for one pixel on the page. */
  get grain(): number { return 1 / this.focal; }
  private steady = new T.PerspectiveCamera(); private still = new T.Vector3(); // the camera without the shaking, for fingers

  update(run: SeekRun, dt: number, still: boolean): void {
    if (run !== this.run) { this.run = run; this.seen = run.time; this.burst.clear(); this.blasts = []; this.dirt.clear(); this.shake = 0; this.favorites.wear(run.squad); }
    const t = run.time, since = Math.max(0, t - this.seen), { camera, sun } = this; this.seen = t;
    sunward.value.copy(SUN); thick.value = 0.0005; glare.power.value = 0;
    this.wind.value += since * (still ? 0 : 1); this.gust.value = still ? 0.5 : 0.9;
    run.half = Math.atan(this.size.w / 2 / this.focal);

    const eye = run.sight.eye, off = (this.clear.bottom - this.clear.top) / 2 / this.focal;
    camera.position.set(0, eye, 0); camera.rotation.set(PITCH[run.seeker] - off, -run.look, 0, 'YXZ'); camera.updateMatrixWorld();
    this.steady.copy(camera, false); this.still.copy(camera.position);
    const g = run.here ?? run.groups.at(-1)!, mid = new T.Vector3(g.x, 0, g.z);
    const wide = run.seeker === 'spear' ? 19 : 11, sc = sun.shadow.camera; if (sc.right !== wide) { sc.left = sc.bottom = -wide; sc.right = sc.top = wide; sc.updateProjectionMatrix(); }
    this.spot.lerp(mid, this.spot.distanceTo(mid) > 6 ? 1 : 0.2); sun.position.copy(SUN).multiplyScalar(55).add(this.spot); sun.target.position.copy(this.spot);

    this.fly(run, t);
    this.poseAll(run, t, still);
    this.boom(run, t, since);
    if (!still && this.shake > 0.001) { const k = this.shake * this.shake * 0.02; camera.rotation.x += k * Math.sin(t * 71); camera.rotation.y += k * Math.sin(t * 57 + 1); camera.rotation.z = k * Math.sin(t * 63 + 2); }
    this.shake *= Math.exp(-since * 4);
    this.monitorCamera.position.copy(camera.position); this.monitorCamera.quaternion.copy(camera.quaternion);
  }
  private spot = new T.Vector3(0, 0, -30);

  /** How far in or out of the simulator somebody is: 0 is not there. */
  private there(run: SeekRun, g: Group, q: Target): number {
    const t = run.time, came = smooth(0, 0.42, t - g.bornAt - (q.id % 5) * 0.05); if (g.exam && !run.over) return came;
    return came * (q.friend || q.hitAt === Infinity ? 1 - smooth(LINGERS - 0.42, LINGERS - 0.05, t - g.doneAt) : 1 - smooth(1.25, 1.65, t - q.hitAt));
  }

  private poseAll(run: SeekRun, t: number, still: boolean): void {
    const { o } = this, right = new T.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion), yaw = Math.atan2(-right.z, right.x);
    for (const h of this.herds.values()) h.n = 0;
    let suits = 0, cars = 0, boxes = 0, signs = 0, asDiver = 0, asMech = 0, mechSigns = 0, beams = 0; const seen = new Set<number>();
    for (const b of [...this.boxes, ...this.suited.diver, ...this.suited.mech]) b.visible = false;
    for (const s of this.signs) s.bot.visible = s.mech.visible = false;
    for (const g of run.groups) {
      if (t < g.bornAt || t > g.doneAt + (g.exam ? 99 : LINGERS)) continue;
      for (const q of g.targets) {
        const k = this.there(run, g, q), y = landAt(q.x, q.z), wide = SIZE[q.kind][1], going = q.friend || q.hitAt === Infinity ? t - g.doneAt - LINGERS + 0.55 : t - q.hitAt - 1.15, light = Math.max(0, 1 - Math.abs(t - g.bornAt - 0.22) * 2.4, g.exam ? 0 : 1 - Math.abs(going - 0.3) * 2.8);
        if (light > 0 && beams < BEAMS) {
          o.position.set(q.x, y - 0.1, q.z); o.rotation.set(0, yaw, 0); o.scale.set(wide * 1.5, SIZE[q.kind][0] * 3.2, 1); o.updateMatrix(); this.beams.setMatrixAt(beams, o.matrix); this.beamInk.setXYZW(beams++, 0.25, 1.5, 2.6, light);
        }
        if (k <= 0) continue;
        const dead = t - q.hitAt;
        if (q.kind === 'diver') { seen.add(q.who); const box = q.fake ? this.boxes[boxes++] : null; this.poseDiver(run, g, q, t, k, dead, y, box, still); }
        else if (q.kind === 'mech') { this.poseSuit(suits++, q, y, k, dead); if (q.fake) this.hang(this.signs[mechSigns++].mech, this.tip(q, y, k, dead), 3.1, -1.55, 1.15); }
        else if (q.kind === 'frv') this.poseCar(cars++, q, y, k, dead);
        else { const h = this.herds.get(q.kind as BotKind)!; if (h.n < h.body.instanceMatrix.count) this.poseBot(h, q, y, k, dead, t); if (q.suit) { if (dead < 1.2) { const big = q.kind === 'hulk', suit = big ? this.suited.mech[asMech++] : this.suited.diver[asDiver++]; if (suit) this.wear(suit, this.tip(q, y, k, -1), q.kind === 'berserker' ? 0.88 : 1, dead, q.id % 2 ? 1 : -1); } } else if (q.fake && dead < 0.05) { const big = q.kind === 'hulk'; this.hang(this.signs[signs++].bot, this.tip(q, y, k, -1), big ? 2.35 : 1.72, big ? -0.98 : -0.72, big ? 1.25 : 0.85, big ? 3.6 : 2.75); } }
      }
    }
    this.squad.forEach((w, i) => { w.body.visible = seen.has(i); });
    for (const h of this.herds.values()) for (const [m, n] of [[h.body, 1], [h.legs, 2 * (h.model.legZ?.length ?? 1)], [h.saws, 2], [h.top, 1]] as const) if (m) { m.count = h.n * n; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
    this.suits.forEach((m, i) => { m.count = suits * (i ? 2 : 1); m.instanceMatrix.needsUpdate = true; }); this.cars.forEach((m, i) => { m.count = cars * (i ? 4 : 1); m.instanceMatrix.needsUpdate = true; });
    this.beams.count = beams; this.beams.instanceMatrix.needsUpdate = this.beamInk.needsUpdate = true;
  }
  /** Where somebody stands and how they lean, with friends thrown over by what hits them. */
  private tip(q: Target, y: number, k: number, dead: number): T.Matrix4 {
    const { o } = this, hit = dead < 0 ? 0 : 1 - Math.exp(-dead * 6), rock = dead < 0 ? 0 : Math.exp(-dead * 2.4) * Math.sin(dead * 11);
    o.position.set(q.x, y + (dead < 0 ? 0 : 0.4 * Math.max(0, Math.sin(Math.min(1, dead * 2) * Math.PI))), q.z); o.rotation.set(0.24 * rock, -q.face, 0.3 * rock + 0.05 * hit, 'YXZ'); o.scale.set(k, k * (2 - k), k); o.updateMatrix();
    return o.matrix;
  }
  private hang(sign: T.Group, on: T.Matrix4, high: number, ahead: number, size: number, cape = 0): void {
    sign.visible = true; sign.matrixAutoUpdate = false; sign.matrix.copy(on).multiply(new T.Matrix4().compose(new T.Vector3(0, high, ahead), new T.Quaternion(), new T.Vector3(size, size, size)));
    const c = sign.getObjectByName('cape'); if (c) { c.scale.setScalar(2.1); c.position.set(0, (cape - high) / size, (-ahead + 0.12) / size); }
    sign.matrixWorldNeedsUpdate = true;
  }

  private poseBot(h: Herd, q: Target, y: number, k: number, dead: number, t: number): void {
    const { o, p, ink } = this, { model } = h, i = h.n++, size = model.scale ?? 1, odd = (n: number) => roll(q.id * 3.1 + n) - 0.5, swing = Math.sin((q.walked / Math.max(0.3, model.stride)) * 1.6), falls = !!model.leg && !model.turret, thrown = dead < 0 ? 0 : 1 - Math.exp(-dead * 5);
    ink.setScalar(dead < 0 ? 1 : 0.15 + 1.6 * Math.exp(-dead * 3));
    o.position.set(q.x, y + (dead < 0 ? Math.abs(swing) * 0.05 * model.hip : 0), q.z); o.rotation.set(falls ? -1.15 * thrown : 0.08 * thrown, -q.face + odd(1) * 1.2 * thrown, falls ? odd(2) * 0.9 * thrown : 0, 'XYZ'); o.scale.set(size * k, size * k * (dead < 0 ? 2 - k : 1 - 0.35 * thrown), size * k); o.updateMatrix();
    h.body.setMatrixAt(i, o.matrix); h.body.setColorAt(i, ink);
    const fling = (n: number, reach: number) => { const a = odd(n) * 6.283, far = reach * (0.8 + odd(n + 1) * 0.6) * thrown, up = Math.max(0, Math.sin(Math.min(1, dead * 1.7) * Math.PI)) * reach * 0.9; p.position.set(q.x + Math.cos(a) * far, y + up + 0.2, q.z + Math.sin(a) * far); p.rotation.set(1.45 * thrown + odd(n + 2), odd(n + 3) * 7 * thrown, odd(n + 4) * 1.4 * thrown); p.scale.setScalar(size * k); p.updateMatrix(); return p.matrix; };
    const on = (x: number, py: number, z: number, rx: number, ry: number) => { p.position.set(x, py, z); p.rotation.set(rx, ry, 0); p.scale.setScalar(1); p.updateMatrix(); return p.matrix.premultiply(o.matrix); };
    if (h.top) { if (dead < 0) h.top.setMatrixAt(i, o.matrix); else { const up = Math.max(0, Math.sin(Math.min(1, dead * 1.2) * Math.PI)) * 5; p.position.set(q.x + 2.6 * thrown * size, y + up - (model.turret ?? 0) * thrown * 0.8, q.z + 1.4 * thrown); p.rotation.set(0.25 * thrown, -q.face + 2.4 * thrown, 0.45 * thrown); p.scale.setScalar(size * k); p.updateMatrix(); h.top.setMatrixAt(i, p.matrix); } h.top.setColorAt(i, ink); }
    for (const s of [0, 1]) {
      const side = s ? 1 : -1, rows = model.legZ ?? [0];
      if (h.legs) rows.forEach((z, row) => { const n = (i * rows.length + row) * 2 + s, way = row % 2 ? -side : side; h.legs!.setMatrixAt(n, dead < 0 ? on(side * model.legX, model.hip, z, swing * way * (model.legZ ? 0.22 : 0.42), 0) : fling(10 + s * 7 + row * 3, model.hip * 1.3)); h.legs!.setColorAt(n, ink); });
      if (h.saws) { h.saws.setMatrixAt(i * 2 + s, dead < 0 ? on(side * 0.85, 1.55, -1.5, 0, t * 24 * side) : fling(30 + s * 7, 2.6)); h.saws.setColorAt(i * 2 + s, ink); }
    }
  }
  private poseSuit(i: number, q: Target, y: number, k: number, dead: number): void {
    const { p } = this, m = this.tip(q, y, k, dead).clone(), stride = q.walked * 0.95, [body, thigh, shin, foot] = this.suits, dip = 0.06 * Math.abs(Math.sin(stride)), from = new T.Matrix4();
    const put = (to: T.InstancedMesh, n: number, on: T.Matrix4, x: number, py: number, z: number, rx: number) => { p.position.set(x, py, z); p.rotation.set(rx, 0, 0); p.scale.setScalar(1); p.updateMatrix(); p.matrix.premultiply(on); to.setMatrixAt(n, p.matrix); return from.copy(p.matrix); };
    put(body, i, m, 0, JOINT.hip - dip, 0, 0);
    [1, -1].forEach((s, n) => { const a = Math.sin(stride) * s * 0.42, b = Math.max(0, Math.cos(stride) * s) * 0.5 + 0.1, hip = put(thigh, i * 2 + n, m, s * JOINT.out, JOINT.hip - dip, 0, a + b * 0.5).clone(), knee = put(shin, i * 2 + n, hip, 0, -JOINT.thigh, 0, -b).clone(); put(foot, i * 2 + n, knee, 0, -JOINT.shin, 0, b * 0.5 - a); });
  }
  private poseCar(i: number, q: Target, y: number, k: number, dead: number): void {
    const { p } = this, m = this.tip(q, y, k, dead).clone(), [body, tire] = this.cars; body.setMatrixAt(i, m);
    [[1, WHEEL.front], [-1, WHEEL.front], [1, WHEEL.back], [-1, WHEEL.back]].forEach(([s, z], n) => { p.position.set(s * WHEEL.out, WHEEL.r, z); p.rotation.set(-q.walked / WHEEL.r, 0, 0); p.scale.setScalar(1); p.updateMatrix(); p.matrix.premultiply(m); tire.setMatrixAt(i * 4 + n, p.matrix); });
  }

  private poseDiver(run: SeekRun, g: Group, q: Target, t: number, k: number, dead: number, y: number, box: T.Group | null, still: boolean): void {
    const who = this.squad[q.who], { body } = who, clock = still ? 0 : t + q.phase, marked = q.taggedAt !== null, exam = g.exam && t > g.doneAt;
    body.position.set(q.x, y, q.z); body.rotation.set(0, -q.face, 0); body.scale.setScalar(k * 1.08);
    if (dead >= 0) { // up, over, flat on the back, and up again: none of it is real
      const fly = Math.min(1, dead / 0.85), side = q.id % 2 ? 1 : -1;
      if (fly < 1) { who.flail(t); body.position.y = y + 3.4 * 4 * fly * (1 - fly) * 0.5 + 0.3; body.rotation.set(-7.85 * fly, -q.face, 0.4 * side * fly); body.position.x += side * 1.3 * fly; }
      else { body.position.x += side * 1.3; who.sprawl(clock); body.rotation.set(-Math.PI / 2, -q.face, 0); body.position.y = y + 0.16; }
    } else if (t > g.firedAt + 0.2 && g.firedAt < Infinity || exam) { who.cheer(clock); const to = Math.PI - run.look * 0; body.rotation.y = -to; }
    else if (marked && !still) { who.panic(q.walked * 2.2 + t * 9); body.rotation.y = Math.PI; }
    else if (box) who.robot(q.walked * 2.1 + q.phase);
    else who.stroll(q.walked * 2.1 + q.phase, false);
    if (box) { const chest = who.head.parent!; if (box.parent !== chest) chest.add(box); box.visible = true; }
  }

  /** Where a missile is, `k` 0 to 1 of the way. */
  private path(run: SeekRun, s: Shot, k: number, to: T.Vector3): T.Vector3 {
    const { target: q } = s, end = new T.Vector3(q.x, landAt(q.x, q.z) + SIZE[q.kind][0] * 0.45, q.z), eye = run.sight.eye, look = run.look, fwd = new T.Vector3(Math.sin(look), 0, -Math.cos(look)), side = new T.Vector3(-fwd.z, 0, fwd.x);
    const from = new T.Vector3(0, eye - 1.7, 0).addScaledVector(fwd, 2.2).addScaledVector(side, run.seeker === 'spear' ? 1.6 : 0.25), i = 1 - k;
    if (run.seeker === 'spear') { // up, and then down on the roof
      const a = from.clone().addScaledVector(fwd, 16).addScaledVector(side, 3).add(new T.Vector3(0, 10, 0)), b = end.clone().add(new T.Vector3(0, 34, 0)).addScaledVector(fwd, -5);
      return to.copy(from).multiplyScalar(i * i * i).addScaledVector(a, 3 * i * i * k).addScaledVector(b, 3 * i * k * k).addScaledVector(end, k * k * k);
    }
    // In all directions first, and then they come around.
    const turn = s.seed * 6.283 + s.id * 2.4, out = 5 + 4 * s.seed, a = from.clone().addScaledVector(fwd, 9).addScaledVector(side, Math.cos(turn) * out * 1.5).addScaledVector(UP, Math.abs(Math.sin(turn)) * out * 1.3 + 2), b = end.clone().addScaledVector(fwd, -9).addScaledVector(side, Math.cos(turn + 1.9) * out * 0.9).addScaledVector(UP, 4 + Math.sin(turn + 1.9) * 2);
    to.copy(from).multiplyScalar(i * i * i).addScaledVector(a, 3 * i * i * k).addScaledVector(b, 3 * i * k * k).addScaledVector(end, k * k * k);
    const curl = Math.sin(Math.PI * k) * 0.5; return to.addScaledVector(side, Math.cos(k * 15 + turn) * curl).addScaledVector(UP, Math.sin(k * 15 + turn) * curl);
  }
  private fly(run: SeekRun, t: number): void {
    const { rockets, flames, trails, p } = this, at = new T.Vector3(), next = new T.Vector3(), live = run.shots.filter((s) => t < s.lands + 1.2).slice(-8), z = new T.Vector3(0, 0, 1), small = run.seeker === 'wasp';
    let n = 0;
    for (let i = 0; i < 8; i++) {
      const s = live.find((q) => q.id % 8 === i) ?? null, band = trails[i];
      if (!s || t < s.from) { band.mesh.visible = false; continue; }
      const k = (time: number) => { const v = Math.max(0, Math.min(1, (time - s.from) / (s.lands - s.from))); return small ? v * v * 0.45 + v * 0.55 : v * 0.75 + v * v * 0.25; }, now = k(t);
      if (now < 1) {
        this.path(run, s, now, at); this.path(run, s, now + 0.01, next).sub(at).normalize();
        p.position.copy(at); p.quaternion.setFromUnitVectors(z, next); p.scale.setScalar(small ? 0.55 : 1.7); p.updateMatrix(); rockets.setMatrixAt(n, p.matrix);
        p.position.addScaledVector(next, small ? -0.3 : -0.9); p.quaternion.copy(this.camera.quaternion); p.scale.setScalar((small ? 0.95 : 2.2) * smooth(1, 26, at.distanceTo(this.camera.position)) * (0.85 + 0.15 * Math.sin(t * 90 + i))); p.updateMatrix(); flames.setMatrixAt(n++, p.matrix);
      }
      const end = Math.min(t, s.lands), long = Math.min(end - s.from, 1.1), points: number[][] = [], near: number[] = [];
      for (let j = 0; j <= 40; j++) { const when = end - long * (1 - j / 40), age = t - when, v = this.path(run, s, k(when), at), away = v.distanceTo(this.camera.position); near.push(away); points.push([v.x + age * 0.3, v.y + age * 0.15, v.z, age, smooth(0, 0.06, age) * smooth(3, 13, away)]); }
      band.lay(points, this.camera.position, (age) => ((small ? 0.09 : 0.2) + (small ? 0.4 : 0.6) * (1 - Math.exp(-age * 1.4))) * Math.min(1, near[Math.max(0, Math.min(40, Math.round((1 - (age - (t - end)) / long) * 40)))] / 24), s.seed * 50);
    }
    rockets.count = flames.count = n; rockets.instanceMatrix.needsUpdate = flames.instanceMatrix.needsUpdate = true;
  }

  private boom(run: SeekRun, t: number, since: number): void {
    const { o, puffs, flashes, blasts } = this, big = run.seeker === 'spear';
    for (const s of run.shots) if (t >= s.lands && !this.burst.has(s.id)) {
      this.burst.add(s.id); if (t - s.lands > 0.5) continue;
      const q = s.target, first = s.lands <= q.hitAt + 0.001, y = landAt(q.x, q.z), size = (big ? 2.5 : first ? 1.35 : 0.95) * (q.friend && !big ? 0.7 : 1);
      if (blasts.length >= BLASTS) blasts.shift(); blasts.push({ at: new T.Vector3(q.x + (roll(s.id) - 0.5) * 1.2, y + 0.8 * size, q.z + 0.6), born: s.lands, size, seed: s.id });
      this.shake = Math.min(1, this.shake + (big ? 0.75 : first ? 0.4 : 0.2));
      for (let i = 0; i < (big ? 26 : 9); i++) { const a = roll(s.id + i * 0.7) * 6.283, v = (2 + 7 * roll(s.id + i * 1.3)) * Math.sqrt(size); this.dirt.add({ x: q.x, y: y + 0.5, z: q.z, vx: Math.cos(a) * v * 0.7, vy: v * 1.3 + 2, vz: Math.sin(a) * v * 0.7, life: 0.7 + 0.7 * roll(i), size: (0.25 + 0.75 * roll(i + 0.4) ** 2) * Math.sqrt(size), spin: 9 }); }
    }
    this.dirt.update(since, 13, 0);
    this.blasts = blasts.filter((b) => t - b.born < 2.6);
    let n = 0, f = 0;
    for (const b of this.blasts) {
      const age = t - b.born, open = 1 - Math.exp(-age * 7);
      for (let i = 0; i < PUFFS; i++) {
        const a = roll(b.seed + i * 1.7) * 6.283, up = roll(b.seed + i * 0.9), out = (0.35 + 0.9 * roll(b.seed + i * 2.3)) * b.size * open, life = 0.9 + 1.5 * roll(b.seed + i * 3.1), k = age / life; if (k >= 1) continue;
        o.position.set(b.at.x + Math.cos(a) * out * 1.15, b.at.y + (up * 1.5 - 0.35) * b.size * open + age * (0.6 + up * 0.9) * Math.sqrt(b.size), b.at.z + Math.sin(a) * out * 0.7); o.quaternion.copy(this.camera.quaternion); o.rotateZ(b.seed + i + age * 0.25 * (i % 2 ? 1 : -1)); o.scale.setScalar(b.size * (0.8 + 1.7 * open + 1.1 * k) * (0.75 + 0.5 * roll(i + 0.2))); o.updateMatrix(); puffs.setMatrixAt(n, o.matrix);
        this.puffInk.setXYZW(n++, k, Math.max(0, 1.15 * Math.exp(-age * 3.4) - 0.1 * up), 0.92 * smooth(0, 0.03, age) * (1 - k) ** 0.9, (i * 0.37 + b.seed * 0.13) % 1);
      }
      const bright = Math.exp(-age * 11); if (bright > 0.01) { o.position.copy(b.at); o.quaternion.copy(this.camera.quaternion); o.scale.setScalar(b.size * 5.5); o.updateMatrix(); flashes.setMatrixAt(f, o.matrix); this.flashInk.setX(f++, bright * 0.55); }
    }
    puffs.count = n; flashes.count = f; puffs.instanceMatrix.needsUpdate = this.puffInk.needsUpdate = flashes.instanceMatrix.needsUpdate = this.flashInk.needsUpdate = true;
  }

  /** For building the shaders: one of everything. */
  showEverything(): void {
    const { o } = this, all = [this.rockets, this.flames, this.beams, this.puffs, this.flashes, this.dirt.mesh, ...this.suits, ...this.cars, ...[...this.herds.values()].flatMap((h) => [h.body, h.legs, h.saws, h.top].filter((m) => m !== null))];
    o.position.set(0, 1, -30); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix();
    for (const m of all) { m.count = Math.max(1, m.count); m.setMatrixAt(0, o.matrix); m.instanceMatrix.needsUpdate = true; }
    for (const b of this.trails) b.mesh.visible = true;
    this.squad.forEach((w) => { w.body.visible = true; w.body.position.set(0, 0, -30); w.body.scale.setScalar(1); });
    this.boxes.forEach((b, i) => { this.squad[i].head.parent!.add(b); b.visible = true; }); for (const g of [...this.signs.flatMap((s) => [s.bot, s.mech]), ...this.suited.diver, ...this.suited.mech]) { g.visible = true; g.matrixAutoUpdate = false; g.matrix.copy(o.matrix); }
  }
}
