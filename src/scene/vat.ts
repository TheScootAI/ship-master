import * as T from 'three/webgpu';
import { Fn, attribute, color, float, instanceIndex, mix, normalView, positionGeometry, positionView, rand, smoothstep, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MEMORIES, isGood, type CloneRun } from '../game/clone';
import type { Point } from '../game/parts';
import { reflections } from './contact';
import { Dial, dial } from './bolt';
import { block, finish, kit, patches, plate, stencil } from './gear';
import { SUITS, helmetOf } from './wardrobe';
import { PORT, cape, collar, helmet, sleeper } from './helmet';
import sheetUrl from './memories.webp';
import { smooth } from './planet';
import { knob, post } from './tower';
import { picture } from './picture';

const FOV = 27, HALF = Math.tan((FOV * Math.PI) / 360);
/** What the camera frames: how wide, what height has to fit, and where its middle is. The whole diver, the plug, and the picture. */
const FRAME = { far: { w: 3.9, h: 4.3, y: -0.5, z: 1 }, plug: { w: 1.95, h: 1.9, y: PORT.y, z: 1.7 }, near: { w: 1.4, h: 1.5, y: PORT.y, z: 1.72 }, end: { w: 3.3, h: 3.6, y: -0.35, z: 1 } };
type Frame = (typeof FRAME)['far'];
/** The plug: how big the picture in it is, how big its middle is, and how far out the glass sits. */
const LENS = { r: 0.57, core: 0.15, z: 0.43 }, COLLAR = 0.685;
const REST = new T.Vector3(1.15, -0.75, 2.6); // where the plug hangs before it comes over, from the port
const DROP = 60;

/** One ring of the picture, flat, with how far each spot is from its inner to its outer edge. */
function annulus(r0: number, r1: number): T.BufferGeometry {
  const g = new T.RingGeometry(r0, r1, 96, 1), p = g.getAttribute('position'), span = new Float32Array(p.count), wide = new Float32Array(p.count).fill(r1 - r0);
  for (let i = 0; i < p.count; i++) span[i] = (Math.hypot(p.getX(i), p.getY(i)) - r0) / (r1 - r0);
  g.setAttribute('span', new T.BufferAttribute(span, 1)); g.setAttribute('wide', new T.BufferAttribute(wide, 1));
  return g;
}

/** The room nobody talks about: a fresh diver with their back to you, and rows of tanks with the next ones. */
export class Vat {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 1, 70);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 1, 70);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 170 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  /** The helmet that most of them have, and those of divers with an outfit of their own. The port is the same. */
  private usual!: T.Group; private own = new Map<string, T.Group>(); private gray = uniform(0); // and the cape that goes with it
  private diver = new T.Group(); // and everything that leaves with them
  private head = new T.Group();
  private plug = new T.Group();
  private grip = new T.Group(); // the part you twist
  private rings: { mesh: T.Mesh; lit: Dial; r0: number; r1: number }[] = [];
  private sets = new Map<number, T.Group>();
  private doors: T.Group[] = [];
  private name: { canvas: HTMLCanvasElement; map: T.CanvasTexture };
  private plates: { canvas: HTMLCanvasElement; map: T.CanvasTexture }[] = [];
  private cell = uniform(new T.Vector2());
  private noise = uniform(1); // 0 a clear picture, 1 nothing but static
  private bright = uniform(1);
  private stain = uniform(new T.Color(1, 1, 1));
  private zoom = uniform(1);
  private pulse = uniform(-1);
  private pulseInk = uniform(new T.Color(1, 1, 1));
  private lamp = new T.MeshBasicMaterial();
  private arrows: T.Mesh;
  /** The same for the first ring you ever turn. */
  private nudge: T.Mesh;
  private sheet: T.Mesh; // the name on the doors
  private ministry = this.board(640, 250);
  private shine = new T.PointLight(0xffffff, 0, 5, 1.5);
  private fire = new T.PointLight(0xff8a3c, 0, 18, 1.2);
  private puff: T.Mesh;
  private puffAge = uniform(9);
  private smoke: T.Mesh;
  private age = uniform(0);
  private look: Frame & { run: CloneRun | null } = { ...FRAME.far, run: null };
  private jolt = 0;
  private spun: number[] = [];
  private run: CloneRun | null = null;

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x04090a);
    scene.fog = new T.Fog(0x06110f, 17, 46);
    scene.environment = reflections();
    scene.environmentIntensity = 1.05;
    scene.add(new T.HemisphereLight(0xbcd0d2, 0x1c2a22, 0.51));
    const sun = new T.DirectionalLight(0xfff2dc, 3.3);
    sun.position.set(-4.5, 6.5, 8); sun.target.position.set(0, -0.8, 0);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 2.6, bottom: -6, near: 3, far: 20 });
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.015; sun.shadow.radius = 3;
    const green = new T.DirectionalLight(0x59ffb0, 2.3);
    green.position.set(5, 2.4, -5);
    scene.add(sun, sun.target, green, this.shine, this.fire);
    this.fire.position.set(0, -4.5, 2);
    scene.add(this.diver);
    this.name = this.board(512, 400);
    [this.arrows, this.nudge] = this.buildPlug();
    this.buildDiver();
    this.buildRoom();
    this.sheet = this.buildDoors();
    const steam = (age: T.Node<'float'>, ink: T.Node<'vec3'>, rate: number) => {
      const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
      const p = uv().sub(0.5).mul(2), curl = patches(p.mul(vec2(0.5, 0.42)).add(vec2(0.2, age.mul(-0.22)))).mul(0.6).add(patches(p.mul(1.3).add(vec2(0, age.mul(-0.4)))).mul(0.4));
      m.colorNode = ink.mul(curl.mul(0.8).add(0.35));
      m.opacityNode = smoothstep(1, 0.2, p.length().add(curl.oneMinus().mul(0.5))).mul(smoothstep(0, 0.06, age)).mul(age.mul(-rate).exp());
      const o = new T.Mesh(new T.PlaneGeometry(1, 1), m);
      o.renderOrder = 9; o.visible = false; scene.add(o);
      return o;
    };
    this.puff = steam(this.puffAge as unknown as T.Node<'float'>, vec3(0.75, 0.86, 0.86) as unknown as T.Node<'vec3'>, 2.4);
    this.smoke = steam(this.age as unknown as T.Node<'float'>, vec3(0.32, 0.3, 0.29).add(vec3(1.7, 0.6, 0.14).mul(this.age.mul(-4).exp())) as unknown as T.Node<'vec3'>, 1.7);
  }

  resize(w: number, h: number, _run: CloneRun): void { this.size = { w, h }; }

  /** Puts a camera where it frames `f` between the readouts. */
  private aim(c: T.PerspectiveCamera, f: Frame, aspect: number, share: number, slide: number, dx = 0, dy = 0): void {
    const away = Math.max(f.w / 2 / (HALF * aspect), f.h / 2 / (HALF * share)), y = f.y - slide * 2 * HALF * away;
    c.aspect = aspect; c.updateProjectionMatrix();
    c.position.set(dx, y + dy, f.z + away);
    c.lookAt(dx * 0.4, y + dy * 0.4, 0);
    c.updateMatrixWorld();
  }

  update(run: CloneRun, dt: number, still: boolean): void {
    if (run !== this.run) this.begin(run);
    const t = run.time, m = run.memory, end = t - run.doneAt, off = run.unplugged;
    // In from the whole diver to the plug, on to the picture once that is in, and all the way back at the end.
    const want = run.ended ? FRAME.end : run.pluggedAt < t ? FRAME.near : t > 1.25 ? FRAME.plug : FRAME.far, k = still ? 1 : 1 - Math.exp(-dt * (run.ended ? 3.4 : 4.2)), { look } = this;
    for (const q of ['w', 'h', 'y', 'z'] as const) look[q] += (want[q] - look[q]) * k;

    // The head hangs until the plug is there. How it wakes up depends on what you put in.
    const { mind } = run.result, breath = still ? 0 : Math.sin(t * 1.7) * 0.012, woken = smooth(0.15, 0.4, off), droop = 0.2 * (1 - smooth(0.8, 1.7, t));
    const h = this.head.rotation;
    h.set(-droop + breath * 0.4, 0, 0);
    if (run.ended) {
      if (mind === 'fine') h.x += -0.1 * woken * (1 - smooth(0.4, 0.62, off)) + 0.05 * smooth(0.45, 0.65, off) - 0.16 * Math.sin(Math.PI * smooth(0.85, 1.3, off));
      else if (mind === 'blank') { h.z = 0.36 * smooth(0.2, 1, off) + (still ? 0 : 0.02 * Math.sin(t * 6) * woken); h.x -= 0.05 * woken; }
      else { h.y = 1.15 * smooth(0.3, 0.75, off) - 1.7 * smooth(1.05, 1.5, off); h.x += 0.03 * woken * Math.sin(t * 31) * (still ? 0 : 1); }
    }
    this.jolt *= Math.exp(-dt * 8);
    h.x -= this.jolt * 0.045;
    this.diver.position.y = breath - DROP * Math.max(0, run.leaving) ** 2 * 0.9;
    this.diver.visible = run.leaving < 1;

    // The plug: over to the port, twisted in, and off again with a puff of whatever is in that hose.
    const near = smooth(1, 1.95, t), seat = run.pluggedAt < t ? 0 : 0.07 + 0.02 * (run.latch / 1.9), gone = Math.max(0, off), { plug } = this;
    plug.position.set(0, PORT.y, PORT.z + 0.02 + seat).addScaledVector(REST, 1 - near);
    plug.position.y += Math.sin(near * Math.PI) * 0.1;
    plug.rotation.set(0, (1 - near) * -0.5, (1 - near) * -0.35);
    if (gone > 0) { plug.position.z += gone * 5.5 + gone ** 2 * 3; plug.position.y -= gone ** 2 * 9 - gone * 1.1; plug.position.x += gone * 2.4; plug.rotation.set(-gone * 3, gone * 2, -gone * 2.5); }
    plug.visible = gone < 0.75;
    this.grip.rotation.z = run.latch;
    this.lamp.color.setRGB(...(run.pluggedAt < t ? [0.25, 2.3, 0.5] : [2.6, 0.5, 0.08]) as [number, number, number]).multiplyScalar(run.pluggedAt < t || still || Math.sin(t * 9) > 0 ? 1 : 0.15);
    const mat = this.arrows.material as T.MeshBasicMaterial;
    this.arrows.visible = run.twisting; this.arrows.rotation.z = run.latch - (still ? 0 : 0.18 * (1 + Math.sin(t * 4))) * (run.held === -1 ? 0 : 1); mat.opacity = 0.95;
    // Which way to go, for the first ring: the short way around.
    const fresh = run.at === 0 && run.open && run.held === null && run.eye === null && m!.in.filter(Boolean).length === 1, n = m ? m.rings.length : 2, turn = m ? m.rings[n - 2] : 1; // the outermost is in from the start, so it is the next one
    this.nudge.visible = fresh;
    if (fresh) { const [a, b] = Vat.edges(n, n - 2), size = ((a + b) / 2) * LENS.r / 0.8; this.nudge.scale.set(turn > 0 ? -size : size, size, 1); this.nudge.rotation.z = Math.sign(turn) * (still ? 0 : 0.3 * ((t * 0.8) % 1)); (this.nudge.material as T.MeshBasicMaterial).opacity = still ? 0.95 : 0.95 * Math.sin(Math.PI * ((t * 0.8) % 1)) ** 0.5; }
    this.puffAge.value = gone > 0 ? gone : 9; this.puff.visible = gone > 0 && gone < 2;
    this.puff.position.set(gone * 0.3, PORT.y + gone * 0.5, PORT.z + 0.3); this.puff.scale.setScalar(1.3 + gone * 2.6);

    this.pose(run, dt, still);

    // Off they go.
    const shut = run.closing, left = Math.max(0, run.leaving);
    this.doors.forEach((d, i) => { d.position.x = (i ? 1 : -1) * 3.2 * (1 - shut ** 2); d.visible = shut > 0; });
    if (shut === 1 && end - dt < 2.12 && end >= 2.1) this.jolt = 1;
    const stamp = smooth(2.1, 2.22, end); // the name comes down on the seam
    this.sheet.visible = stamp > 0; this.sheet.scale.setScalar(1.5 - 0.5 * stamp);
    this.fire.intensity = 160 * smooth(0, 0.08, left) * Math.exp(-left * 2.6);
    this.age.value = left; this.smoke.visible = left > 0;
    this.smoke.position.set(0, -2.6 + left * 2.4, 2.8); this.smoke.scale.set(5.5 + left * 4, 5 + left * 4, 1);

    const { top, bottom } = this.clear, { w, h: tall } = this.size, share = Math.max(0.2, (tall - top - bottom) / tall), slide = (bottom - top) / 2 / tall;
    const shake = still ? 0 : (this.jolt * 0.012 + 0.05 * smooth(0, 0.08, left) * Math.exp(-left * 2.6)) * (look.w / 1.4), sway = still ? 0 : 0.05 * Math.sin(t * 0.5) * (look.w / 3.9);
    this.aim(this.camera, look, w / tall, share, slide, shake * Math.sin(t * 91) + sway, shake * Math.sin(t * 77));
    this.aim(this.monitorCamera, look, 0.82 / 0.56, 0.95, 0);
    if (m) this.shine.position.set(0, PORT.y + 0.1, PORT.z + 1.3);
  }

  /** The picture in the glass: how it comes, how its rings lie, and where it goes. */
  private pose(run: CloneRun, dt: number, still: boolean): void {
    const m = run.memory, t = run.time, n = (m ?? run.memories[0]).rings.length;
    if (!this.sets.has(n)) this.lens(n);
    for (const [k, g] of this.sets) g.visible = k === n;
    this.rings = this.sets.get(n)!.userData.rings;
    const gone = m?.doneAt != null ? t - m.doneAt : -1, up = m ? smooth(0, 0.4, t - m.from) : 0;
    const good = m ? isGood(m.id) : true, away = gone >= 0 ? smooth(0.55, 1.05, gone) : 0;
    this.noise.value = !m || run.ended ? 1 : Math.max(1 - up, m.fate === 'forgotten' ? smooth(0.1, 0.8, gone) : away);
    this.bright.value = !m ? 0.42 : run.ended ? Math.max(0.05, 0.4 - (t - run.doneAt)) : 1 + (gone >= 0 && m.fate === 'loaded' ? 1.1 * Math.exp(-gone * 6) : 0) - (m.fate === 'forgotten' ? 0.45 * smooth(0, 0.5, gone) : 0);
    this.zoom.value = m?.fate === 'loaded' && !still ? 1 + 5 * away ** 2 : 1; // into the head
    this.stain.value.setRGB(1, 1, 1);
    if (m && gone >= 0) { const f = smooth(0, 0.25, gone); if (m.fate === 'forgotten' || !good) this.stain.value.lerp(good || m.fate === 'loaded' ? new T.Color(1.7, 0.35, 0.22) : new T.Color(0.4, 1.35, 0.6), f * 0.8); }
    if (m) { const i = MEMORIES.indexOf(m.id); this.cell.value.set(i % 4, Math.floor(i / 4)); }
    this.rings.forEach((r, i) => {
      if (!i) { r.lit.value = gone >= 0 ? Math.exp(-gone * 3) : 0; return; } // the middle never turns
      const a = m ? m.rings[i - 1] : 0, held = run.held === i - 1 || run.eye === i - 1;
      const spin = m && !still ? (1 - up) * (i % 2 ? 2.4 : -2.4) : 0;
      let to = -(a + spin);
      // A ring that has just clicked in slides the last bit.
      const was = this.spun[i] ?? to, d = to - was - Math.PI * 2 * Math.round((to - was) / (Math.PI * 2));
      to = was + (held || up < 1 ? d : d * (1 - Math.exp(-dt * 26)));
      r.mesh.rotation.z = this.spun[i] = to;
      const inn = m?.in[i - 1];
      r.lit.value = held ? 1 : inn ? -0.62 - (gone >= 0 ? Math.exp(-gone * 3) : 0) : 0; // below zero is green
    });
    // Light runs up the hose with every memory that goes in, and down again with one that does not.
    const run1 = gone >= 0 ? (m!.fate === 'loaded' ? 1 - gone * 1.4 : gone * 1.4) : m && t - m.from < 0.6 ? 1 - (t - m.from) * 1.9 : -1;
    this.pulse.value = run1 >= 0 && run1 <= 1 ? run1 : -1;
    this.pulseInk.value.setRGB(...(m && gone >= 0 && (m.fate === 'forgotten') !== !good ? [2.6, 0.3, 0.1] : [0.5, 2.4, 1.1]) as [number, number, number]);
    this.shine.intensity = run.ended ? 0 : 0.9 * this.bright.value;
    this.shine.color.setRGB(0.7, 0.95, 1).lerp(new T.Color(this.stain.value), 0.6);
  }

  bump(size: number): void { this.jolt = Math.max(this.jolt, size); }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    for (const n of [2, 3]) if (!this.sets.has(n)) this.lens(n);
    for (const o of [this.puff, this.smoke, this.arrows, this.nudge, this.sheet, this.plug, this.diver, this.usual, ...this.own.values(), ...this.doors]) o.visible = true;
    this.doors.forEach((d, i) => { d.position.x = i ? 2.6 : -2.6; });
  }

  private begin(run: CloneRun): void {
    this.run = run; this.own.forEach((h, name) => { h.visible = name === run.fallen; }); this.gray.value = run.fallen === 'Axeboy' ? 1 : this.own.has(run.fallen) ? 0.45 : 0; this.usual.visible = !this.own.has(run.fallen); this.jolt = 0; this.spun = [];
    Object.assign(this.look, FRAME.far);
    this.diver.position.y = 0;
    this.letter(this.name, (g) => {
      g.fillStyle = '#e0b21c'; g.fillRect(0, 0, 512, 400); g.fillStyle = '#14140f'; g.fillRect(14, 14, 484, 372);
      this.write(g, run.fallen.toUpperCase(), 256, 120, 118, '#e9c02c', 440); this.write(g, `No. ${run.copy + 1}`, 256, 250, 104, '#e8e6da', 440); this.write(g, 'THE ONE AND ONLY', 256, 345, 46, '#e9c02c', 440);
    });
    // The Ministry of Truth would like a word.
    this.letter(this.ministry, (g) => {
      g.fillStyle = '#d9d5c4'; g.fillRect(0, 0, 640, 250); g.fillStyle = '#14140f'; g.fillRect(12, 12, 616, 66);
      this.write(g, 'MINISTRY OF TRUTH', 320, 48, 50, '#e9c02c', 590); this.write(g, 'THERE ARE NO CLONES', 320, 137, 82, '#14140f', 600); this.write(g, 'If you see one, say hello and forget it', 320, 211, 40, '#14140f', 590);
    });
    this.plates.forEach((p, i) => this.letter(p, (g) => { g.fillStyle = '#d9d5c4'; g.fillRect(0, 0, 256, 128); this.write(g, `No. ${run.copy + 1 + i}`, 128, 70, 92, '#16160f', 230); }));
  }
  private board(w: number, h: number): { canvas: HTMLCanvasElement; map: T.CanvasTexture } {
    const canvas = document.createElement('canvas'), map = new T.CanvasTexture(canvas);
    canvas.width = w; canvas.height = h; map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
    return { canvas, map };
  }
  private letter(b: { canvas: HTMLCanvasElement; map: T.CanvasTexture }, paint: (g: CanvasRenderingContext2D) => void): void { paint(b.canvas.getContext('2d')!); b.map.needsUpdate = true; }
  private write(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, ink: string, most: number): void {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink; g.font = `700 ${size}px "Barlow Semi Condensed", Console, "Arial Narrow", sans-serif`; g.fillText(text, x, y, most);
  }

  /** Page position of the middle of the port, and how many pixels the picture is from there to its edge. */
  toPage(): Point & { r: number } {
    const at = (x: number) => new T.Vector3(x, PORT.y, PORT.z + LENS.z).project(this.camera), c = at(0), e = at(LENS.r);
    return { x: ((c.x + 1) / 2) * this.size.w, y: ((1 - c.y) / 2) * this.size.h, r: ((e.x - c.x) / 2) * this.size.w };
  }
  /** Where a ring is, as a share of the picture: its inner and outer edge. */
  static edges(rings: number, i: number): [number, number] { const c = LENS.core / LENS.r, w = (1 - c) / rings; return [c + w * i, c + w * (i + 1)]; }

  /** The loose ring that a finger on the page is on, or the nearest one: rings are narrow and fingers are not. */
  pick(run: CloneRun, x: number, y: number): number | null {
    const m = run.memory, p = this.toPage(), r = Math.hypot(x - p.x, y - p.y) / p.r;
    if (!m || r > 1.45) return null;
    let best: number | null = null, least = Infinity;
    m.in.forEach((inn, i) => { if (inn) return; const [a, b] = Vat.edges(m.in.length, i), d = Math.max(a - r, r - b, 0); if (d < least) { least = d; best = i; } });
    return best;
  }

  private add(g: T.BufferGeometry, m: T.Material, to: T.Object3D, shade = true): T.Mesh { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = shade; to.add(o); return o; }

  private picture: T.MeshBasicNodeMaterial | null = null;
  private lens(rings: number): void {
    const g = new T.Group(), k = this.kit;
    const material = this.picture ??= this.paintPicture();
    const list: Vat['rings'] = [];
    const c = LENS.core, w = (LENS.r - c) / rings, bezels: T.BufferGeometry[] = [];
    for (let i = -1; i < rings; i++) {
      const r0 = i < 0 ? 0.0001 : c + w * i, r1 = i < 0 ? c : c + w * (i + 1), geometry = annulus(r0, r1), lit = new Dial(geometry, 'lit'), mesh = new T.Mesh(geometry, material);
      mesh.position.z = LENS.z + 0.001 * i;
      g.add(mesh); list.push({ mesh, lit, r0, r1 });
      if (i < rings - 1) bezels.push(knob([[r1 - 0.0065, LENS.z - 0.01], [r1 - 0.005, LENS.z + 0.013], [r1 + 0.005, LENS.z + 0.013], [r1 + 0.0065, LENS.z - 0.01]], 0, 0, 72));
    }
    this.add(mergeGeometries(bezels)!, k.steel, g, false);
    g.userData.rings = list;
    this.plug.add(g); this.sets.set(rings, g);
  }

  private paintPicture(): T.MeshBasicNodeMaterial {
    const map = picture(sheetUrl, [152, 141, 130]);
    map.colorSpace = T.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = T.LinearFilter;
    const m = new T.MeshBasicNodeMaterial({ fog: false }), p = positionGeometry.xy.div(LENS.r), r = p.length();
    const span = attribute('span', 'float') as unknown as T.Node<'float'>, wide = attribute('wide', 'float') as unknown as T.Node<'float'>, lit = dial('lit');
    m.colorNode = Fn(() => {
      const q = p.mul(this.zoom.reciprocal()).mul(0.488).add(0.5), at = vec2(this.cell.x.add(q.x).div(4), float(1).sub(this.cell.y.add(q.y.oneMinus()).div(3)));
      const shot = texture(map, at).rgb, grain = rand(uv().mul(37).add(vec2(time.mul(0.37).fract(), time.mul(0.73).fract())));
      const lines = p.y.mul(150).sin().mul(0.035).add(1), snow = vec3(0.42, 0.56, 0.52).mul(grain.pow(2).mul(0.85).add(0.06)).mul(p.y.mul(7).add(time.mul(3)).sin().mul(0.25).add(0.8));
      const torn = smoothstep(this.noise.sub(0.12), this.noise.add(0.02), patches(p.mul(0.9).add(time.mul(0.05))).mul(0.86).add(grain.mul(0.14))).oneMinus();
      const picture = mix(mix(vec3(shot.dot(vec3(0.3, 0.6, 0.1))), shot, 1.22).max(0).mul(0.52), snow, torn).mul(lines).mul(this.stain).mul(this.bright);
      const inch = span.mul(wide), rim = smoothstep(0.004, 0.02, inch).mul(smoothstep(0.004, 0.02, wide.sub(inch))); // the glass of each ring is ground at its edges
      const angle = p.y.atan(p.x).div(Math.PI * 2).mul(48).fract().sub(0.5).abs(), tick = smoothstep(0.1, 0.05, angle).mul(smoothstep(0.03, 0.024, wide.sub(inch))).mul(smoothstep(0, 0.001, r.sub(LENS.core / LENS.r))); // so you can see it turn
      const edge = float(1).sub(r.pow(6).mul(0.5));
      return picture.mul(rim.mul(0.6).add(0.4)).mul(edge).mul(lit.abs().mul(0.16).add(1)).add(vec3(0.5, 0.46, 0.34).mul(tick).mul(0.5)).add(mix(vec3(1.5, 1.05, 0.2), vec3(0.25, 1.5, 0.45), lit.lessThan(0).toFloat()).mul(rim.oneMinus()).mul(lit.abs()).mul(0.9));
    })();
    return m;
  }

  private buildPlug(): [T.Mesh, T.Mesh] {
    const { plug, grip, kit: k } = this, add = this.add.bind(this), shell = finish(0x2b3032, { rough: 0.42, metal: 0.65, worn: 0.7 });
    add(knob([[0.1, -0.1], [0.22, -0.1], [0.24, -0.06], [0.24, 0.02], [0.5, 0.06], [0.6, 0.12], [0.62, 0.17]], 0, 0, 60), k.steel, plug);
    add(knob([[0.6, 0.12], [0.63, 0.14], [0.63, 0.39], [0.645, 0.4], [0.645, 0.45], [0.63, 0.475], [0.6, 0.48], [0.582, 0.462], [0.574, 0.42], [0, 0.42]], 0, 0, 90), shell, plug);
    // The grip: knurled, with yellow marks that come around to the lamp when it locks.
    const lugs: T.BufferGeometry[] = [], marks: T.BufferGeometry[] = [];
    for (let i = 0; i < 36; i++) (i % 12 ? lugs : marks).push(block(0, COLLAR, 0.27, i % 12 ? 0.075 : 0.11, 0.035, 0.2, 0.01).rotateZ((i / 36) * Math.PI * 2));
    add(mergeGeometries([knob([[0.62, 0.17], [0.675, 0.18], [0.675, 0.36], [0.62, 0.37]], 0, 0, 72), ...lugs])!, k.dark, grip); add(mergeGeometries(marks)!, k.yellow, grip);
    plug.add(grip);
    // Lamps in the rim, at the top.
    add(mergeGeometries([-0.1, 0, 0.1].map((a) => block(0, 0.613, 0.478, 0.04, 0.02, 0.012, 0.003).rotateZ(a)))!, this.lamp, plug, false);
    // A reflection on the glass.
    const glint = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), p = positionGeometry.xy.div(LENS.r), moon = smoothstep(0.93, 0.9, p.length()).mul(smoothstep(0.92, 1.12, p.sub(vec2(0.2, -0.24)).length()));
    glint.colorNode = vec3(0.75, 0.9, 1).mul(moon).mul(smoothstep(-0.1, 0.9, p.y)).mul(0.17);
    const glass = add(new T.CircleGeometry(LENS.r, 64).translate(0, 0, LENS.z + 0.02), glint, plug, false); glass.renderOrder = 4;

    // The hose: ribbed rubber that comes in from below, with light running through it.
    const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z), way = new T.CatmullRomCurve3([v(0, -0.5, 0.24), v(0, -0.74, 0.27), v(0.12, -1.02, 0.42), v(0.6, -1.42, 0.8), v(1.6, -1.8, 1.3), v(3.4, -2.1, 1.4), v(6, -2.2, 0.6)]);
    const tube = new T.TubeGeometry(way, 420, 0.105, 14), at = tube.getAttribute('position'), out = tube.getAttribute('normal'), w = tube.getAttribute('uv');
    for (let i = 0; i < at.count; i++) { const rib = 0.014 * Math.sin(w.getX(i) * way.getLength() * 72); at.setXYZ(i, at.getX(i) + out.getX(i) * rib, at.getY(i) + out.getY(i) * rib, at.getZ(i) + out.getZ(i) * rib); }
    tube.computeVertexNormals();
    const rubber = new T.MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.2 });
    rubber.colorNode = color(0x2a2d2c);
    rubber.emissiveNode = vec3(this.pulseInk.r, this.pulseInk.g, this.pulseInk.b).mul(smoothstep(0.07, 0, uv().x.sub(this.pulse.mul(0.55)).abs())).mul(uv().x.mul(way.getLength() * 72).sin().mul(-0.45).add(0.55)).mul(smoothstep(-0.5, 0, this.pulse));
    add(tube, rubber, plug);
    add(post([[0.13, -0.78], [0.14, -0.76], [0.14, -0.64], [0.17, -0.62], [0.17, -0.56]], 24).translate(0, 0, 0.27), k.steel, plug);
    // What it says it is for.
    const tag = new T.Group();
    add(plate([{ x: -0.36, y: -0.15 }, { x: 0.36, y: -0.15 }, { x: 0.36, y: 0.15 }, { x: -0.36, y: 0.15 }], 0.02, 0, 0.006), k.yellow, tag);
    const words = stencil('OXYGEN ONLY', 0.66, 0.19, '#14140f'); words.position.z = 0.014; tag.add(words);
    tag.position.set(0.5, -1.24, 0.96); tag.rotation.z = -0.26; tag.scale.setScalar(0.85); plug.add(tag);

    // Turn it this way.
    const S = 26, r = 0.8, sweep = 1.5, strip: Point[] = [], back: Point[] = [];
    for (let i = 0; i <= S; i++) { const a = Math.PI * 0.75 - (i / S) * sweep, q = 0.02 + 0.014 * (i / S); strip.push({ x: Math.cos(a) * (r + q), y: Math.sin(a) * (r + q) }); back.unshift({ x: Math.cos(a) * (r - q), y: Math.sin(a) * (r - q) }); }
    const a = Math.PI * 0.75 - sweep, tip = (da: number, rr: number) => ({ x: Math.cos(a + da) * rr, y: Math.sin(a + da) * rr });
    const g = plate([...strip, tip(0, r + 0.1), tip(-0.19, r), tip(0, r - 0.1), ...back].reverse(), 0.01, 0, 0);
    const arrows = this.add(mergeGeometries([0, 1].map((i) => g.clone().rotateZ(i * Math.PI)))!, new T.MeshBasicMaterial({ color: new T.Color(1.6, 1.15, 0.1), transparent: true, side: T.DoubleSide, depthTest: false }), plug, false);
    arrows.position.z = 0.42; arrows.renderOrder = 6;
    const nudge = this.add(arrows.geometry, (arrows.material as T.Material).clone(), plug, false);
    nudge.position.z = LENS.z + 0.03; nudge.renderOrder = 6;
    return [arrows, nudge];
  }

  private buildDiver(): void {
    const { diver, head, kit: k } = this, add = this.add.bind(this), h = helmet(), c = collar();
    // Glossy black with two yellow stripes, as in the picture.
    const paint = finish(0x0c0e10, { rough: 0.2, metal: 0.45, worn: 0.1 }), p = positionGeometry, x = p.x.abs(), band = smoothstep(0.375, 0.383, x).mul(smoothstep(0.618, 0.61, x)).mul(smoothstep(-0.02, 0.0, p.y));
    const scuff = patches(vec2(p.x.add(p.z), p.y).mul(1.9)).mul(patches(vec2(p.x.sub(p.z), p.y.mul(3)).mul(3.1))), chip = smoothstep(0.62, 0.8, scuff);
    paint.colorNode = mix(paint.colorNode as T.Node<'vec3'>, mix(color(0xf0c808), color(0x3a3014), chip.mul(0.75)), band) as unknown as T.Node<'vec3'>;
    paint.metalnessNode = mix(float(0.45), float(0), band); paint.roughnessNode = mix(float(0.2), float(0.38), band).add(scuff.mul(0.12));
    head.position.y = -1; const inner = new T.Group(); inner.position.y = 1; head.add(inner);
    inner.add(this.plug); // nods along
    const usual = new T.Group(); inner.add(usual); this.usual = usual;
    for (const name of Object.keys(SUITS)) { const h = helmetOf(name); h.rotation.y = Math.PI; h.scale.setScalar(8.4); h.position.y = -1.53; this.own.set(name, h); inner.add(h); }
    add(h.dome, paint, usual); add(h.spine, finish(0x3a322c, { rough: 0.5, metal: 0.35, worn: 0.6, bare: 0x8a7c6c }), usual);
    add(h.skirt, finish(0x16191b, { rough: 0.33, metal: 0.55, worn: 0.45 }), usual); add(h.dark, finish(0x24272a, { rough: 0.45, metal: 0.5, worn: 0.7 }), inner);
    add(h.steel, finish(0x3d4347, { rough: 0.27, metal: 0.9, worn: 0.5 }), inner); add(h.pale, finish(0x7b8285, { rough: 0.42, metal: 0.6, worn: 0.6 }), usual);
    diver.add(head);
    add(c.steel, k.steel, diver); add(c.pale, finish(0x777c7e, { rough: 0.24, metal: 0.85, worn: 0.4 }), diver); add(c.dark, k.rubber, diver);
    const cloth = new T.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, side: T.DoubleSide }), u = uv().mul(vec2(1300, 900)), weave = u.x.sin().mul(u.y.sin()).mul(0.5).add(0.5), worn = patches(uv().mul(vec2(2.1, 1.7)));
    cloth.colorNode = Fn(() => mix(mix(color(0x15130f), color(0x25282a), this.gray), mix(color(0x4a3f37), color(0x6d7376), this.gray), worn.mul(0.7).add(weave.mul(0.32))).mul(smoothstep(0, 0.05, uv().y).mul(0.6).add(0.4)))();
    add(cape(), cloth, diver);
  }

  private buildRoom(): void {
    const { scene, kit: k } = this, add = this.add.bind(this), LOW = -4.4, TALL = 6.6, R = 1.12;
    const spots: [number, number][] = [[-2.15, -4.6], [2.15, -4.6], [-2.5, -8.8], [2.5, -8.8], [-2.8, -13.4], [2.8, -13.4], [-3, -18.4], [3, -18.4], [-0.95, -23], [0.95, -23], [-4.9, -11], [4.9, -11], [-5.6, -16.5], [5.6, -16.5], [-7.6, -21], [7.6, -21]];
    const EMPTY = 1; // the one that this diver has just come out of
    const many = (g: T.BufferGeometry, m: T.Material, at: [number, number][]) => { const o = new T.InstancedMesh(g, m, at.length); at.forEach(([x, z], i) => o.setMatrixAt(i, new T.Matrix4().makeRotationY(-x * 0.06).setPosition(x, LOW, z))); o.frustumCulled = false; scene.add(o); return o; };
    const dim = smoothstep(34, 12, positionView.z.negate()).mul(0.8).add(0.2), y = positionGeometry.y.div(TALL), side = normalView.z.abs(), full = float(instanceIndex).sub(EMPTY).abs().min(1);
    // Lit from the top and the bottom, brighter toward the middle.
    const back = new T.MeshBasicNodeMaterial({ side: T.BackSide, fog: false });
    back.colorNode = mix(vec3(0.008, 0.09, 0.05), vec3(0.075, 0.55, 0.27), side.pow(1.4)).mul(y.sub(0.5).abs().mul(1.5).add(0.35)).mul(dim).mul(full.mul(0.55).add(0.3));
    many(new T.CylinderGeometry(R, R, TALL, 28, 1, true).translate(0, TALL / 2, 0), back, spots);
    const body = new T.MeshBasicNodeMaterial({ fog: false }), b = positionGeometry, edge = normalView.z.max(0).oneMinus().pow(2.2);
    const visor = smoothstep(0.03, 0, b.y.sub(5.18).abs().sub(0.075)).mul(smoothstep(0.03, 0, b.x.abs().sub(0.27))).mul(smoothstep(0.1, 0.16, b.z)), stripe = smoothstep(0.02, 0, b.x.abs().sub(0.2).abs().sub(0.045)).mul(smoothstep(5.29, 5.31, b.y));
    // Everything in the tank is seen through a lot of green: lit from above, and darker toward the feet.
    const lit = normalView.y.mul(0.5).add(0.5).pow(1.6), sides = normalView.x.abs().pow(3).mul(0.5);
    body.colorNode = Fn(() => mix(mix(mix(vec3(0.006, 0.03, 0.02), vec3(0.2, 0.24, 0.04), stripe), vec3(0.002, 0.012, 0.016), visor).add(vec3(0.02, 0.15, 0.075).mul(lit.mul(0.5).add(sides).add(edge.mul(0.5)))).add(vec3(0.1, 0.5, 0.45).mul(visor).mul(smoothstep(0.03, 0.06, b.y.sub(5.14)).mul(0.4))), vec3(0.03, 0.27, 0.135), smoothstep(4.1, 1.7, b.y).mul(0.9)).mul(dim))(); // the water is murky further down
    many(sleeper().scale(1, 1.02, 1).translate(0, 0.62, 0), body, spots.filter((_, i) => i !== EMPTY));
    const front = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const a = positionGeometry.x.atan(positionGeometry.z).mul(3.4), rise = vec2(a.add(float(instanceIndex).mul(3.7)), positionGeometry.y.mul(1.6).sub(time.mul(1.3))), cellAt = rise.floor(), odd = rand(cellAt.mul(0.137)), other = rand(cellAt.mul(0.731).add(4)), off = rise.fract().sub(vec2(odd.mul(0.6).add(0.2), other.mul(0.4).add(0.3))).mul(vec2(1, 1.9)), big = other.pow(2).mul(0.13).add(0.03), dot = off.length();
    const bubble = smoothstep(big, big.mul(0.75), dot).mul(smoothstep(0, big, dot).mul(0.7).add(0.25)).add(smoothstep(big.mul(0.3), 0, off.sub(vec2(big.mul(-0.35), big.mul(0.4))).length()).mul(1.4)).mul(smoothstep(0.62, 0.66, odd)).mul(full);
    front.colorNode = vec3(0.3, 1, 0.62).mul(side.oneMinus().pow(3).mul(0.5).add(bubble.mul(0.32)).add(smoothstep(0.88, 0.9, normalView.x.negate().mul(0.8).add(side.mul(0.6))).mul(smoothstep(0.98, 0.94, normalView.x.negate().mul(0.8).add(side.mul(0.6)))).mul(0.2)).add(0.025)).mul(dim);
    const glass = many(new T.CylinderGeometry(R, R, TALL, 28, 1, true).translate(0, TALL / 2, 0), front, spots); glass.renderOrder = 3;
    const cap = [post([[0, -1], [R + 0.3, -1], [R + 0.3, 0.1], [R + 0.18, 0.24], [R + 0.18, 0.34], [R - 0.04, 0.34]], 28), post([[R - 0.04, TALL - 0.3], [R + 0.16, TALL - 0.3], [R + 0.16, TALL - 0.1], [R + 0.3, TALL], [R + 0.3, TALL + 0.9], [R - 0.1, TALL + 1.4], [0.4, TALL + 1.6], [0.4, TALL + 5], [0, TALL + 5]], 28), ...[-1, 1].map((s) => block(s * (R + 0.14), TALL / 2, 0, 0.14, TALL, 0.26, 0.03))];
    many(mergeGeometries(cap)!, k.dark, spots);
    many(mergeGeometries([post([[R + 0.19, 0.27], [R + 0.2, 0.32]], 28), post([[R + 0.17, TALL - 0.24], [R + 0.17, TALL - 0.17]], 28)])!, new T.MeshBasicMaterial({ color: new T.Color(0.35, 1.6, 0.8), side: T.DoubleSide }), spots);
    // Numbers, so that nobody mixes them up.
    [1, 0, 2, 3, 4].forEach((s) => { const p = this.board(256, 128); this.plates.push(p); const [x, z] = spots[s], o = new T.Mesh(new T.PlaneGeometry(1.05, 0.52), new T.MeshStandardMaterial({ map: p.map, roughness: 0.6, emissive: 0xffffff, emissiveMap: p.map, emissiveIntensity: 0.25 })); o.scale.setScalar(s < 2 ? 0.76 : 1); o.position.set(x * (s < 2 ? 0.82 : 1), LOW + TALL + 0.5, z + R + 0.33); scene.add(o); });

    add(new T.PlaneGeometry(50, 40).rotateX(-Math.PI / 2).translate(0, LOW - 0.95, -14), finish(0x1b2422, { rough: 0.25, metal: 0.6, worn: 0.2 }), scene, false);
    add(new T.PlaneGeometry(60, 26).translate(0, 4, -27), new T.MeshBasicMaterial({ color: 0x030b09 }), scene, false);
    const beams = mergeGeometries([-8, -15, -22].flatMap((z) => [block(0, 5.4, z, 24, 0.5, 0.5, 0.05), ...[-1, 1].map((s) => block(s * 0.7, 5, z, 0.12, 0.5, 6, 0.02))]))!;
    add(beams, k.mid, scene, false);
    const sign = add(new T.BoxGeometry(2.2, 0.86, 0.05), new T.MeshStandardMaterial({ map: this.ministry.map, roughness: 0.65 }), scene); sign.position.set(0, 2.42, -1.9); sign.rotation.set(0.05, 0, 0.018);
    add(mergeGeometries([-1, 1].map((s) => new T.CylinderGeometry(0.014, 0.014, 5, 6).translate(s, 5.4, -1.92)))!, k.steel, scene, false);
  }

  /** The front of the pod, which shuts behind them. */
  private buildDoors(): T.Mesh {
    const k = this.kit, hull = finish(0x3b4144, { rough: 0.42, metal: 0.6, worn: 0.7 }), Z = 3.1;
    for (const s of [-1, 1]) {
      const g = new T.Group(), x = (v: number) => s * v;
      this.add(mergeGeometries([block(x(1.52), -0.9, Z, 3.06, 9.4, 0.3, 0.06), ...[1.9, -1, -3.9].map((y) => block(x(1.7), y, Z + 0.17, 2.4, 0.16, 0.12, 0.03)), block(x(2.4), -0.9, Z + 0.17, 0.2, 9, 0.12, 0.03)])!, hull, g);
      this.add(mergeGeometries([...[2.9, 0.45, -2.45, -4.6].map((y) => block(x(1.5), y, Z + 0.16, 1.2, 0.5, 0.06, 0.03)), block(x(0.09), -0.9, Z + 0.17, 0.1, 9.3, 0.06, 0.02)])!, k.dark, g);
      const stripes: T.BufferGeometry[] = [];
      for (let y = -5; y < 3.6; y += 0.52) stripes.push(plate([{ x: x(0.17), y }, { x: x(0.44), y: y + 0.27 }, { x: x(0.44), y: y + 0.53 }, { x: x(0.17), y: y + 0.26 }], 0.03, Z + 0.16, 0));
      this.add(mergeGeometries(stripes)!, k.yellow, g, false);
      g.traverse((q) => { q.castShadow = false; }); // it would lie across the cape like a plank
      this.doors.push(g); this.diver.add(g);
    }
    const o = this.add(new T.PlaneGeometry(1.4, 1.09), new T.MeshStandardMaterial({ map: this.name.map, roughness: 0.55 }), this.diver, false);
    o.position.set(0, 0.12, Z + 0.3);
    return o;
  }
}
