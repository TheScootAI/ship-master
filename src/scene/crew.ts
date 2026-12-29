import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The people who keep the ship running. One meter is one unit, feet at zero, facing away from you (toward -z).

const flat = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
const cloth = (hex: number, rough = 0.95) => new T.MeshStandardMaterial({ color: hex, roughness: rough });
const MAT = { suit: cloth(0x8b887c), dark: cloth(0x1d1f20, 0.6), trim: cloth(0xc99a1d, 0.6), vest: cloth(0xe25a12, 0.8), coat: cloth(0xcdd0cc, 0.9), glint: new T.MeshStandardMaterial({ color: 0xf2f4e6, roughness: 0.5, emissive: 0x8a8c70, emissiveIntensity: 0.5 }), steel: new T.MeshStandardMaterial({ color: 0x8d9294, roughness: 0.4, metalness: 0.7 }) };
const SKIN = [0x8d5a3b, 0xc98f6b, 0x5b3a28, 0xe0ac86].map((c) => cloth(c, 0.7));
/** The cart's handlebar, from whoever pushes it. */
const BAR = { y: 1.06, ahead: 0.49 }, ARM = 0.28; // and half of an arm
const SOOT = cloth(0x45423f, 1);
type Cloth = keyof typeof MAT | 'skin';

const pill = (r: number, long: number, x: number, y: number, z: number, sx = 1, sz = 1) => flat(new T.CapsuleGeometry(r, long, 4, 14).scale(sx, 1, sz).translate(x, y, z));
const lump = (w: number, h: number, d: number, x: number, y: number, z: number) => flat(new T.BoxGeometry(w, h, d, 1, 1, 1).translate(x, y, z));
const tube = (r0: number, r1: number, h: number, x: number, y: number, z: number, sx = 1, sz = 1) => flat(new T.CylinderGeometry(r1, r0, h, 18).scale(sx, 1, sz).translate(x, y, z));
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => flat(new T.SphereGeometry(r, 18, 12).scale(sx, sy, sz).translate(x, y, z));

function limb(list: Partial<Record<Cloth, T.BufferGeometry[]>>, skin: T.Material): T.Group {
  const g = new T.Group();
  for (const [k, parts] of Object.entries(list)) { const m = new T.Mesh(mergeGeometries(parts!)!, k === 'skin' ? skin : MAT[k as keyof typeof MAT]); m.castShadow = true; g.add(m); }
  return g;
}

export interface Pose { stride: number; /** 0 standing, 1 running */ effort: number; lean: number }

/** Someone in the ship's gray: boots, belt, cap and all. */
export class Person {
  readonly body = new T.Group();
  private hips = new T.Group();
  private chest = new T.Group();
  readonly head = new T.Group();
  private arms: { top: T.Group; low: T.Group }[] = [];
  private legs: { top: T.Group; low: T.Group }[] = [];

  private coated = false;
  constructor(who = 0, vest = false, coat = false) {
    const skin = SKIN[who % SKIN.length];
    this.hips.add(limb({ suit: [ball(0.165, 0, 0, 0, 1.05, 0.8, 0.8)], dark: [tube(0.165, 0.163, 0.06, 0, 0.1, 0, 1.04, 0.82)], steel: [lump(0.06, 0.05, 0.02, 0, 0.1, -0.14)] }, skin));
    this.chest.add(limb({
      suit: [tube(0.155, 0.2, 0.36, 0, 0.19, 0, 1.05, 0.74), ball(0.2, 0, 0.37, 0, 1.12, 0.62, 0.76), tube(0.075, 0.07, 0.09, 0, 0.5, 0.005)],
      dark: [lump(0.05, 0.42, 0.012, -0.1, 0.22, 0.148), lump(0.05, 0.42, 0.012, 0.1, 0.22, 0.148), lump(0.26, 0.05, 0.014, 0, 0.27, 0.155)],
      trim: [lump(0.11, 0.022, 0.09, -0.17, 0.468, 0), lump(0.11, 0.022, 0.09, 0.17, 0.468, 0)],
    }, skin));
    if (vest) this.chest.add(limb({ vest: [tube(0.168, 0.212, 0.36, 0, 0.19, 0, 1.05, 0.78), ball(0.206, 0, 0.37, 0, 1.08, 0.5, 0.78)], glint: [tube(0.181, 0.187, 0.045, 0, 0.13, 0, 1.06, 0.79), tube(0.2, 0.206, 0.045, 0, 0.28, 0, 1.06, 0.79)] }, skin)); // so that nobody runs them over
    this.coated = coat;
    if (coat) { // open in front, down to the knees
      const lapel = (k: number) => flat(new T.ExtrudeGeometry(new T.Shape([[0.012, 0.19], [0.03, 0.43], [0.092, 0.45], [0.1, 0.35], [0.075, 0.335]].map(([x, y]) => new T.Vector2(k * x, y))), { depth: 0.012, bevelEnabled: false }).rotateX(0.03).translate(0, 0, -0.18)), round = (r: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => flat(new T.SphereGeometry(r, 44, 26).scale(sx, sy, sz).translate(x, y, z));
      this.chest.add(limb({ coat: [flat(new T.CylinderGeometry(0.21, 0.186, 0.42, 44).scale(1.07, 1, 0.82).translate(0, 0.165, 0.004)), round(0.2235, 0, 0.375, 0.004, 1.075, 0.6, 0.822), lapel(1), lapel(-1), lump(0.085, 0.09, 0.012, -0.1, 0.075, -0.15)], dark: [lump(0.006, 0.25, 0.012, 0, 0.065, -0.157), ball(0.0085, 0.024, 0.13, -0.166), ball(0.0085, 0.024, 0.04, -0.16)], suit: [lump(0.05, 0.22, 0.01, 0, 0.36, -0.174)], trim: [lump(0.02, 0.17, 0.008, 0, 0.35, -0.181)], steel: [lump(0.012, 0.06, 0.012, 0.13, 0.27, -0.166)] }, skin));
      this.hips.add(limb({ coat: [flat(new T.CylinderGeometry(0.186, 0.272, 0.47, 32, 4, true, 0.1 + Math.PI, Math.PI * 2 - 0.2).scale(1.07, 1, 0.86).translate(0, -0.125, 0))] }, skin));
    }
    this.chest.position.y = 0.1;
    this.head.add(limb({
      skin: [ball(0.105, 0, 0.1, 0, 0.9, 1.18, 1.02), tube(0.05, 0.05, 0.08, 0, -0.01, 0.005), ball(0.022, -0.097, 0.09, 0.005, 0.6, 1.2, 1), ball(0.022, 0.097, 0.09, 0.005, 0.6, 1.2, 1)],
      suit: [tube(0.108, 0.116, 0.075, 0, 0.185, 0.004, 0.96, 1.08), lump(0.15, 0.012, 0.09, 0, 0.155, -0.135)], trim: [tube(0.111, 0.111, 0.018, 0, 0.158, 0.004, 0.965, 1.085)],
    }, skin));
    this.head.position.y = 0.55;
    this.chest.add(this.head);
    for (const s of [-1, 1]) {
      const top = new T.Group(), low = new T.Group();
      top.add(limb({ [coat ? 'coat' : 'suit']: [pill(0.056, 0.2, 0, -0.14, 0), ball(0.066, 0, -0.012, 0)], trim: [tube(0.0585, 0.0585, 0.03, 0, -0.12, 0)] }, skin));
      low.add(limb({ [coat ? 'coat' : 'suit']: [pill(0.047, 0.17, 0, -0.11, 0)], dark: [ball(0.052, 0, -0.27, -0.005, 0.85, 1.25, 1), tube(0.047, 0.052, 0.06, 0, -0.2, 0)] }, skin));
      low.position.y = -0.28; top.position.set(s * 0.245, 0.4, 0);
      top.add(low); this.chest.add(top); this.arms.push({ top, low });
      if (s > 0) { this.grip.position.set(0, -0.31, -0.02); low.add(this.grip); }
      const thigh = new T.Group(), shin = new T.Group();
      thigh.add(limb({ suit: [pill(0.078, 0.28, 0, -0.2, 0)] }, skin));
      shin.add(limb({ suit: [pill(0.06, 0.2, 0, -0.13, 0)], dark: [tube(0.066, 0.07, 0.2, 0, -0.29, 0), lump(0.11, 0.075, 0.25, 0, -0.395, -0.04)] }, skin));
      shin.position.y = -0.42; thigh.position.set(s * 0.095, -0.04, 0);
      thigh.add(shin); this.hips.add(thigh); this.legs.push({ top: thigh, low: shin });
    }
    this.hips.add(this.chest);
    this.hips.position.y = 0.9;
    this.body.add(this.hips);
  }

  /** Gloves, for hands that have to be seen from far away. */
  glove(m: T.Material, cuff?: T.Material): void {
    this.arms.forEach(({ low }, i) => {
      for (const [g, k] of [[mergeGeometries([ball(0.058, 0, -0.285, -0.004, 0.88, 1.12, 1.02), ball(0.024, i ? -0.044 : 0.044, -0.275, -0.026, 1, 1.7, 1)])!, m], ...(cuff ? [[tube(0.06, 0.056, 0.035, 0, -0.215, 0), cuff] as const] : [])] as const) { const o = new T.Mesh(g, k); o.castShadow = true; low.add(o); }
    });
  }
  /** What the right hand holds goes in here. */
  readonly grip = new T.Group();
  private clean = new Map<T.Mesh, T.Material>();
  /** After an explosion: black all over, except for the eyes and where the goggles were. */
  soot(on: boolean): void {
    if (on === this.clean.size > 0) return;
    this.body.traverse((o) => { if (o.userData.goggles) o.visible = on; });
    if (!on) { for (const [m, was] of this.clean) m.material = was; this.clean.clear(); return; }
    this.body.traverse((o) => { if (o instanceof T.Mesh && !o.userData.eye) { this.clean.set(o, o.material as T.Material); o.material = SOOT; } });
  }

  private walk(phase: number, effort: number, lean: number): void {
    const reach = 0.42 + effort * 0.38;
    this.legs.forEach((l, i) => {
      const p = phase + i * Math.PI, swing = Math.sin(p);
      l.top.rotation.x = swing * reach + lean * 0.5;
      l.low.rotation.x = -Math.max(0, Math.cos(p)) * (0.7 + effort * 0.75) - 0.12 - lean * 0.35;
    });
    this.hips.position.y = 0.88 - 0.05 * effort + Math.abs(Math.cos(phase)) * (0.035 + 0.02 * effort) - lean * 0.12;
    this.hips.rotation.y = Math.sin(phase) * 0.1;
    this.chest.rotation.set(-lean, -Math.sin(phase) * 0.16, 0);
    this.head.rotation.x = lean * 0.75;
  }
  /** Behind a cart, both hands on its bar. */
  shove(phase: number, effort: number, twist: number, extra = 0): void {
    this.walk(phase, effort, 0.2 + effort * 0.32 + extra);
    this.chest.rotation.y *= 0.3; this.chest.rotation.z = twist * 0.4;
    // Both arms reach for the bar, wherever the shoulders are now.
    const lean = -this.chest.rotation.x, down = this.hips.position.y + 0.1 + 0.4 * Math.cos(lean) - BAR.y, ahead = BAR.ahead - 0.4 * Math.sin(lean), far = Math.min(0.55, Math.hypot(down, ahead));
    const open = Math.acos(far / 2 / ARM);
    for (const [i, a] of this.arms.entries()) { a.top.rotation.set(Math.atan2(ahead, down) - open + lean, 0, (i ? 1 : -1) * 0.1); a.low.rotation.x = 2 * open; }
  }
  stroll(phase: number, carrying: boolean): void {
    this.walk(phase, 0, 0.03);
    this.arms.forEach((a, i) => {
      if (carrying) { a.top.rotation.set(0.35, 0, (i ? 1 : -1) * 0.02); a.low.rotation.x = 1.25; } else { a.top.rotation.set(-Math.sin(phase + i * Math.PI) * 0.5, 0, (i ? 1 : -1) * 0.07); a.low.rotation.x = 0.35; }
    });
  }
  /** It comes, `k` 0 to 1: the head goes back and a hand comes up. And it is out, `out` 1 at first and then less. */
  sneeze(k: number, out: number, t: number): void {
    this.squat(0.02 + 0.12 * out, 0.12);
    const gasp = k * (1 - out);
    this.chest.rotation.set(0.2 * gasp - 0.75 * out, 0, 0.02 * Math.sin(t * 21) * gasp);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.15 + 0.75 * gasp * i - 0.5 * out, 0, s * (0.16 + 0.35 * out + 0.2 * gasp * (1 - i))); a.low.rotation.set(0.35 + 1.5 * gasp * i, 0, -s * 0.35 * gasp * i); });
    this.head.rotation.set(0.42 * gasp - 0.35 * out + 0.03 * gasp * Math.sin(t * 27), 0, 0);
  }
  /** Not where he was a moment ago, and only half there. `t` moves the arms. */
  stuck(t: number): void {
    this.squat(0, 0.1);
    this.chest.rotation.set(0.05, Math.sin(t * 2.1) * 0.12, Math.sin(t * 1.4) * 0.06);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1, w = Math.sin(t * 4 + i * 2.2); a.top.rotation.set(0.5 + 0.35 * w, 0, s * (0.75 + 0.3 * w)); a.low.rotation.set(0.7 + 0.3 * w, 0, 0); });
    this.head.rotation.set(0.12, Math.sin(t * 1.7) * 0.35, 0.1 * Math.sin(t * 2.6));
  }
  /** Flat out, arms pumping. With `phase` 0, ready to go. */
  sprint(phase: number): void {
    this.walk(phase, phase ? 1 : 0.2, phase ? 0.36 : 0.2);
    this.arms.forEach((a, i) => { a.top.rotation.set(-Math.sin(phase + i * Math.PI) * 0.9 + 0.1, 0, (i ? 1 : -1) * 0.12); a.low.rotation.x = 1.5; });
  }
  /** Out of the way, arms in the air. */
  leap(k: number): void {
    const up = Math.sin(Math.min(1, k * 1.6) * Math.PI);
    this.walk(0.8, 0.8 * up, -0.12 * up); this.hips.position.y = 0.88 + up * 0.32;
    this.arms.forEach((a, i) => { a.top.rotation.set(0.5, 0, (i ? 1 : -1) * (0.3 + 2.1 * Math.min(1, k * 5) * (1 - 0.55 * Math.max(0, k * 1.2 - 0.8)))); a.low.rotation.x = 0.35; });
  }
  salute(): void {
    this.walk(Math.PI / 2, -1, 0);
    this.legs.forEach((l, i) => { l.top.rotation.set(0, 0, (i ? 1 : -1) * 0.02); l.low.rotation.x = 0; }); this.hips.position.y = 0.9; this.hips.rotation.y = this.chest.rotation.y = 0;
    this.arms[0].top.rotation.set(0.03, 0, -0.06); this.arms[0].low.rotation.x = 0.08;
    this.raise(1);
  }

  /** The arm of the salute of Super Earth: the elbow low and out, the forearm straight up, the fist beside the head. */
  private raise(k: number): void { this.arms[1].top.rotation.set(0.6 * k, 0, 0.1 + 0.72 * k); this.arms[1].low.rotation.set(2.3 * k, 0, 0.6 * k); }

  /** A salute to somebody up there, one that reads from behind. */
  hail(k = 1): void {
    this.squat(0, 0.05);
    this.chest.rotation.set(0.03, 0, 0);
    this.arms[0].top.rotation.set(0.03, 0, -0.08); this.arms[0].low.rotation.set(0.08, 0, 0);
    this.raise(k);
    this.head.rotation.set(0, 0, 0);
  }

  /** On a bicycle. `crank` is in half turns, with the left foot down on the odd ones; `effort` 0 to 1; `hurt` 0 to 1 just after a knock on the head; `spent` 0 to 1, over the handlebar. */
  ride(crank: number, effort: number, hurt: number, spent: number, t: number): void {
    const { hips: [up, back], crank: [cy, cz], arm, bar: [by, bz], wide } = BIKE, a = crank * Math.PI, rock = Math.sin(a) * 0.05 * effort, bob = Math.abs(Math.cos(a)) * 0.018 * effort;
    this.hips.position.set(rock * 0.4, up + bob + 0.05 * effort * effort, back - 0.05 * effort);
    this.hips.rotation.set(0, 0, rock);
    this.legs.forEach((l, i) => {
      const s = i ? -1 : 1, fy = cy + s * arm * Math.cos(a) + 0.02, fz = cz - s * arm * Math.sin(a) + 0.03, dy = this.hips.position.y - 0.04 - fy, ahead = this.hips.position.z - fz, A = 0.42, B = 0.4325;
      const far = Math.min(A + B - 0.004, Math.hypot(dy, ahead)), open = Math.acos((A * A + far * far - B * B) / (2 * A * far)), knee = Math.PI - Math.acos((A * A + B * B - far * far) / (2 * A * B));
      l.top.rotation.set(Math.atan2(ahead, dy) + open, 0, (i ? 1 : -1) * 0.03); l.low.rotation.set(-knee, 0, 0);
    });
    const breath = Math.sin(t * (spent ? 5 : 3)) * 0.02, lean = 0.42 + 0.2 * effort + 0.42 * spent - 0.3 * hurt + breath;
    this.chest.rotation.set(-lean, -rock * 1.6, -rock * 1.2 + 0.16 * hurt * Math.sin(t * 19));
    // Both hands stay on the bar.
    const down = this.hips.position.y + 0.1 + 0.4 * Math.cos(lean) - by, ahead = this.hips.position.z - 0.4 * Math.sin(lean) - bz, far = Math.max(0.12, Math.min(0.55, Math.hypot(down, ahead))), open = Math.acos(far / 2 / ARM);
    this.arms.forEach((m, i) => { m.top.rotation.set(Math.atan2(ahead, down) - open + lean, 0, (i ? 1 : -1) * (wide - 0.245 + 0.14 * open)); m.low.rotation.set(2 * open, 0, 0); });
    this.head.rotation.set(lean * 0.72 - 0.05 - 0.6 * spent - 0.35 * hurt, 0.1 * Math.sin(a * 0.5) * effort - 0.22 * (1 - spent), 0.4 * hurt * Math.sin(t * 13));
  }
  /** Behind a railing with something in the right hand. `back` 0 to 1 is the arm going back, `through` 0 to 1 the throw, `down` 0 to 1 is ducking. */
  hurl(back: number, through: number, down: number, t: number): void {
    this.squat(0.02 + 0.5 * down, 0.12);
    this.hips.rotation.set(0, 0, 0);
    this.chest.rotation.set(-0.34 + 0.5 * back * (1 - through) - 0.55 * through - 0.3 * down, 0.55 * back * (1 - through) * -1 + 0.4 * through, 0);
    this.arms[1].top.rotation.set(0.35 + 2.9 * back - 2.1 * through, 0, 0.12 + 0.2 * back); this.arms[1].low.rotation.set(0.5 + 0.9 * back * (1 - through), 0, 0);
    this.arms[0].top.rotation.set(0.82 - 0.3 * back + 1.6 * down, 0, -0.2); this.arms[0].low.rotation.set(0.55 + 0.7 * down, 0, 0);
    this.head.rotation.set(-0.02 - 0.3 * back + 0.05 * Math.sin(t * 2.1), 0, 0.05 * Math.sin(t * 1.3));
  }
  /** Very pleased with what they see down there: both fists up, `high` from straight down. */
  cheer(t: number, high = 2.45): void {
    const up = Math.abs(Math.sin(t * 6));
    this.squat(0.03 + 0.07 * (1 - up), 0.12);
    this.chest.rotation.set(-0.12, Math.sin(t * 3) * 0.1, 0);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.2, 0, (i ? 1 : -1) * (high + 0.3 * up)); a.low.rotation.set(0.35, 0, 0); });
    this.head.rotation.set(-0.12, 0, Math.sin(t * 6) * 0.06);
  }

  /** Eyes on the sky, and easy. `point` 0 to 1 brings the right arm up at it, and `wave` both of them, so that somebody up there sees it. */
  watch(t: number, point: number, wave: number): void {
    const up = Math.abs(Math.sin(t * 5)) * wave, sway = Math.sin(t * 1.3);
    this.squat(0.02 + 0.05 * (wave - up), 0.11);
    this.chest.rotation.set(0.04 + 0.05 * point, 0.06 * sway - 0.16 * point, 0.02 * sway);
    this.arms.forEach((a, i) => {
      const s = i ? 1 : -1, high = i ? Math.max(point * 0.72, wave) : wave;
      a.top.rotation.set(0.1 + (i ? 1.9 * point * (1 - wave) : 0), 0, s * (0.13 + 2.45 * wave * high + 0.35 * up + (i ? 0.1 * point : 0)));
      a.low.rotation.set(0.28 * (1 - high), 0, s * 0.45 * wave * Math.sin(t * 10));
    });
    this.head.rotation.set(0, 0, 0.03 * sway);
  }

  /** At a table: watching what happens on it, with the hands on the edge. `ears` 0 to 1 puts them over the ears instead, and `duck` 0 to 1 is how far down that goes. */
  attend(t: number, ears: number, duck: number): void {
    this.squat(0.02 + 0.3 * duck, 0.12);
    const nod = Math.sin(t * 1.7) * 0.03;
    this.chest.rotation.set(-0.2 - 0.16 * duck + nod, Math.sin(t * 0.9) * 0.05 * (1 - ears), 0);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.12 * (1 - ears) + 0.12 * ears, 0, s * (0.16 + 2.42 * ears)); a.low.rotation.set(1.9 * (1 - ears), 0, s * (-0.12 * (1 - ears) + 2.16 * ears)); });
    this.head.rotation.set(0.05 + nod - 0.1 * duck, Math.sin(t * 1.3) * 0.12 * (1 - ears), Math.sin(t * 2.3) * 0.03);
  }

  /** In the seat of a gun, with both hands on it. `shake` 0 to 1 is what the gun does to them, and `look` turns the head. */
  man(shake: number, look: number, t: number): void {
    const j = shake * 0.03 * Math.sin(t * 90);
    this.hips.position.set(0, 0.56, 0.02 * shake * Math.abs(Math.sin(t * 34))); this.hips.rotation.set(0, 0, 0);
    this.legs.forEach((l, i) => { l.top.rotation.set(1.42, 0, (i ? 1 : -1) * 0.2); l.low.rotation.set(-1.25, 0, 0); });
    this.chest.rotation.set(-0.12 + j, 0, j * 0.6);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.95 + j * 2, 0, (i ? 1 : -1) * 0.1); a.low.rotation.set(0.75 - j * 2, 0, 0); });
    this.head.rotation.set(0.04 - j * 2, look, 0);
  }
  /** Round and round has been too much. `k` 0 to 1 is how bad it is: the knees give, and nothing is where it was. */
  sway(phase: number, k: number, t: number): void {
    this.walk(phase, 0, 0.02);
    const a = Math.sin(t * 3.1), b = Math.cos(t * 2.3);
    this.hips.rotation.z = 0.12 * k * a;
    this.chest.rotation.set(-0.1 * k * b, 0.2 * k * b, 0.3 * k * a);
    this.arms.forEach((m, i) => { const s = i ? 1 : -1; m.top.rotation.set(0.2 + 0.3 * k * b * s, 0, s * (0.25 + 0.6 * k) + 0.25 * k * a); m.low.rotation.set(0.5, 0, 0); });
    this.head.rotation.set(0.1 * k * a, 0.2 * k * b, -0.35 * k * Math.sin(t * 3.1 - 0.6));
  }
  /** Flat on the back, all four in the air a little. `body` has to be laid down for it. */
  sprawl(t: number): void {
    this.legs.forEach((l, i) => { l.top.rotation.set(0.25 + 0.12 * Math.sin(t * 2 + i), 0, (i ? 1 : -1) * 0.28); l.low.rotation.set(-0.35, 0, 0); });
    this.hips.position.set(0, 0.9, 0); this.hips.rotation.set(0, 0, 0);
    this.chest.rotation.set(0.05, 0, 0.04 * Math.sin(t * 1.7));
    this.arms.forEach((a, i) => { a.top.rotation.set(0.1, 0, (i ? 1 : -1) * (1.7 + 0.08 * Math.sin(t * 2.4 + i))); a.low.rotation.set(0.35, 0, 0); });
    this.head.rotation.set(0.1, 0.3 * Math.sin(t * 1.9), 0);
  }

  /** At one end of a sheet, with a corner in each hand. `dip` 0 to 1 is how deep the knees go, and `up` how far back the head is. */
  hold(phase: number, effort: number, dip: number, up: number): void {
    if (effort > 0.04) { this.walk(phase, effort * 0.8, 0.04); this.hips.position.y -= 0.12 * dip; } else this.squat(0.05 + 0.3 * dip, 0.14);
    this.hips.rotation.y *= 0.3;
    this.chest.rotation.set(0.05 - 0.12 * dip, 0, 0);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.72 + 0.1 * dip, 0, (i ? 1 : -1) * 0.24); a.low.rotation.set(0.7 - 0.15 * dip, 0, 0); });
    this.head.rotation.set(up, 0, 0);
  }
  /** Still at one end of it, but with a good deal of current going through. `side` is the leg that is in the air. */
  jolted(side: number, t: number, still: boolean): void {
    const j = still ? 0 : 1, q = (f: number) => j * 0.045 * Math.sin(t * f);
    this.legs.forEach((l, i) => { l.top.rotation.set((i === side ? 1.15 : 0) + q(83), 0, (i ? 1 : -1) * (i === side ? 0.5 : 0.12)); l.low.rotation.set(i === side ? -0.15 : 0, 0, 0); });
    this.hips.position.set(0, 0.96 + q(97) * 0.4, 0); this.hips.rotation.set(0, 0, 0);
    this.chest.rotation.set(0.12 + q(71), 0, q(89));
    this.arms.forEach((a, i) => { a.top.rotation.set(1.3 + q(79), 0, (i ? 1 : -1) * 0.12); a.low.rotation.set(0, 0, 0); });
    this.head.rotation.set(0.25, q(101) * 3, (side ? 1 : -1) * 0.32 + q(61));
  }
  /** Where a hand is in the world, 0 the left one. The body has to be in its place. */
  hand(i: number, out = new T.Vector3()): T.Vector3 { const { low } = this.arms[i]; low.updateWorldMatrix(true, false); return low.localToWorld(out.set(0, -0.3, -0.01)); }

  /** In a chair, fast asleep: the chin has dropped to one side, and only the breath moves. */
  doze(t: number, twitch = 0): void {
    const breath = 0.5 + 0.5 * Math.sin(t * 1.7);
    this.squat(0.3, 0.14);
    this.chest.rotation.set(0.08 + 0.05 * breath, 0, -0.07);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.45, 0, (i ? 1 : -1) * 0.16); a.low.rotation.set(1.05, 0, (i ? -1 : 1) * 0.5); });
    this.head.rotation.set(-0.16 + 0.12 * breath, 0.12, 0.3 + twitch * 0.2 * Math.sin(t * 31));
  }
  /** Beside himself. Both hands wring in front of the chest, and he bounces. `lean` 0 to 1 is over the desk, `turn` which way he looks. */
  fidget(t: number, lean: number, turn: number, joy: number): void {
    const hop = Math.abs(Math.sin(t * 7)) * joy;
    this.squat(0.03 + 0.05 * hop, 0.1);
    this.chest.rotation.set(-0.08 - 0.5 * lean, turn * 0.5, 0);
    const wring = Math.sin(t * 9) * 0.1;
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.62 + 0.3 * lean + wring * s, 0, s * 0.12); a.low.rotation.set(1.45 - 0.75 * lean - wring * s, 0, -s * 0.72 * (1 - lean * 0.6)); });
    this.head.rotation.set(-0.02 + 0.12 * lean, turn * 0.7, 0.07 * Math.sin(t * 3.1));
  }
  /** It goes off: arms over the head, and then slowly down again. */
  flinch(k: number, t: number): void {
    const up = Math.max(0, 1 - Math.max(0, k - 0.45) * 2.2);
    this.squat(0.02 + 0.3 * up, 0.14);
    this.chest.rotation.set(-0.3 * up - 0.02, 0.3 * up, 0.12 * up);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.1 + 1.6 * up, 0, s * (0.12 + 0.75 * up)); a.low.rotation.set(0.25 + 1.75 * up, 0, -s * 0.5 * up); });
    this.head.rotation.set(-0.2 * up, 0.3 * up, 0.12 * up + 0.05 * Math.sin(t * 2) * (1 - up));
  }
  /** The left hand is over the button, and cannot do it. */
  dither(t: number): void {
    this.squat(0.03, 0.1);
    this.chest.rotation.set(-0.2, 0.18, 0);
    const shake = Math.sin(t * 38) * 0.05 + Math.sin(t * 53) * 0.03;
    this.arms[0].top.rotation.set(1.05 + shake, 0, -0.45); this.arms[0].low.rotation.set(0.55 - shake, 0, 0);
    this.arms[1].top.rotation.set(0.7, 0, 0.1); this.arms[1].low.rotation.set(1.95, 0, -0.35); // the other one is on his heart
    this.head.rotation.set(0.04, 0.22 + shake * 0.6, 0.1);
  }
  /** Over the top of a screen, with both hands on it. `joy` 0 to 1, and then they go up. */
  behold(t: number, joy: number): void {
    this.squat(0.04 + 0.05 * joy * Math.abs(Math.sin(t * 7)), 0.1);
    this.chest.rotation.set(-0.34 + 0.24 * joy, 0, 0.05 * Math.sin(t * 6) * joy);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.75 - 0.5 * joy, 0, s * (0.35 + 1.95 * joy + 0.2 * joy * Math.sin(t * 13))); a.low.rotation.set(0.55, 0, -s * 0.35 * (1 - joy)); });
    this.head.rotation.set(0.1 + 0.12 * joy, 0.05 * Math.sin(t * 1.7), 0.08 * Math.sin(t * 2.3));
  }

  // The packer, who jumps on things for a living. `sink` is how far the hips are down, in meters, with the feet where they are.
  private squat(sink: number, apart = 0.1): void {
    if (this.coated) { sink = Math.min(0.02, sink * 0.3); apart = Math.min(0.1, apart); } // or the knees come through it
    const tilt = 0.32, high = (b: number) => 0.0475 + 0.42 * Math.cos(b) + 0.4325 * Math.cos(b * tilt);
    let bend = 0, step = 0.8;
    for (let i = 0; i < 12; i++, step /= 2) if (high(bend + step) > 0.9 - sink) bend += step;
    const back = bend * tilt;
    this.legs.forEach((l, i) => { l.top.rotation.set(bend, 0, (i ? 1 : -1) * apart); l.low.rotation.set(-bend - back, 0, 0); });
    this.hips.position.set(0, high(bend), 0.42 * Math.sin(bend) - 0.4 * Math.sin(back));
    this.hips.rotation.set(0, 0, 0);
  }
  private reach(ahead: number, wide: number, bent: number): void {
    this.arms.forEach((a, i) => { a.top.rotation.set(ahead, 0, (i ? 1 : -1) * wide); a.low.rotation.set(bent, 0, 0); });
  }
  /** On something that moves: arms out, more so the higher up it is. */
  balance(t: number, fear: number, sink = 0): void {
    this.squat(0.02 + sink + 0.05 * fear, 0.09 + 0.05 * fear);
    const sway = Math.sin(t * 5.3) * 0.5 + Math.sin(t * 8.1) * 0.5;
    this.chest.rotation.set(-0.06 - 0.12 * fear - sink * 1.4, sway * 0.05, sway * 0.1 * fear);
    this.reach(0.15, 0.2 + 0.85 * fear + sink * 1.6, 0.35);
    this.arms.forEach((a, i) => { a.top.rotation.z += sway * 0.3 * fear * (i ? 1 : -1) * (i ? 1 : -1); });
    this.head.rotation.set(0.2 + 0.16 * fear + sink * 1.2, -sway * 0.12, 0); // chin up, or the peak of the cap hides the eyes
  }
  /** Winding up for it. `k` is how far down, `shake` how much the legs have had enough. */
  windUp(k: number, shake: number, t: number): void {
    const r = shake * 0.02 * Math.sin(t * 83);
    this.squat(0.02 + 0.52 * k, 0.12 + 0.26 * k);
    this.hips.position.x = r;
    this.chest.rotation.set(-0.08 - 0.75 * k, 0, r * 2);
    this.reach(-0.15 - 1.05 * k, 0.2 + 0.12 * k, 0.15);
    this.head.rotation.set(0.05 + 0.62 * k, r * 6, 0);
  }
  /** In the air: `k` 0 to 1 from leaving to landing. Arms up, knees up, and then feet first. */
  fly(k: number, much: boolean): void {
    const tuck = Math.sin(Math.min(1, k * 1.15) * Math.PI) * (much ? 0.5 : 1), drop = Math.max(0, k * 2 - 1);
    this.squat(0.02, 0.12);
    this.legs.forEach((l, i) => { l.top.rotation.set(1.15 * tuck, 0, (i ? 1 : -1) * (0.12 + 0.25 * tuck)); l.low.rotation.set(-1.7 * tuck, 0, 0); });
    this.chest.rotation.set(-0.1 - 0.2 * tuck, 0, 0);
    const ouch = much ? Math.max(0, Math.min(1, (k - 0.44) / 0.07)) : 0, up = 0.6 + 1.9 * Math.min(1, k * 4) * (1 - 0.45 * drop);
    this.reach(0.2, up + (0.3 + 1.5 * drop - up) * ouch, 0.25 + 0.5 * ouch * (1 - drop)); // a knock on the head, and the arms drop
    this.head.scale.y = 1 - 0.3 * ouch * Math.max(0, 1 - drop * 2.5);
    this.head.rotation.set(much && k > 0.45 ? 0.55 * (1 - drop * 0.6) : -0.12, 0, much && k > 0.45 ? 0.3 : 0);
  }
  /** From a bar, by both hands, which are at `HANG` over the feet. */
  dangle(t: number): void {
    this.squat(0, 0.03);
    this.legs.forEach((l, i) => { const kick = Math.sin(t * 7 + i * Math.PI); l.top.rotation.x = 0.22 + 0.32 * kick; l.low.rotation.x = -0.45 + 0.3 * kick; });
    this.chest.rotation.set(0, Math.sin(t * 3.1) * 0.08, 0);
    this.reach(0, 2.98, 0.05);
    this.head.rotation.set(-0.3, Math.sin(t * 2.3) * 0.25, 0);
  }
  /** Hand over hand, down a rope or a belt. `phase` is in half turns, and `k` how hard. */
  haul(phase: number, k: number): void {
    const p = phase * Math.PI;
    this.squat(0.02 + 0.09 * k * (0.5 + 0.5 * Math.sin(p * 2)), 0.14);
    this.chest.rotation.set(0.02 - 0.12 * k, 0.12 * k * Math.sin(p), 0);
    this.arms.forEach((a, i) => { const up = 0.5 + 0.5 * Math.sin(p + i * Math.PI); a.top.rotation.set(1.15 + 1.5 * up, 0, (i ? 1 : -1) * -0.12); a.low.rotation.set(1.05 - 0.75 * up, 0, 0); });
    this.head.rotation.set(0.12, 0, 0);
  }
  /** With the back against something that will surely stay shut now, and the arms crossed. */
  smug(t: number): void {
    this.squat(0.05, 0.1);
    this.legs.forEach((l, i) => { l.top.rotation.x += 0.2 + 0.08 * i; });
    this.chest.rotation.set(0.14 + 0.015 * Math.sin(t * 2), 0, 0);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.62, 0, s * -0.12); a.low.rotation.set(1.35 + 0.1 * i, 0, s * -1.05); });
    this.head.rotation.set(0.02 + 0.05 * Math.sin(t * 2.6), 0.2 * Math.sin(t * 0.9), 0);
  }
  /** One hand on the nose, the other one waving it away. `bad` is how bad it is, 0 to 1. */
  gag(t: number, bad: number): void {
    this.squat(0.02 + 0.05 * bad, 0.1);
    this.chest.rotation.set(-0.05 - 0.2 * bad + 0.03 * Math.sin(t * 2), -0.1, 0.04 * Math.sin(t * 1.3));
    this.arms[1].top.rotation.set(0.95 + 0.1 * bad, 0, -0.32); this.arms[1].low.rotation.set(1.95, 0, -0.35);
    this.arms[0].top.rotation.set(0.35 + 0.85 * bad, 0, -0.25 - 0.3 * bad); this.arms[0].low.rotation.set(0.5 + 0.9 * bad, 0, 0.6 * bad * Math.sin(t * 13));
    this.head.rotation.set(-0.05 + 0.12 * bad, 0.25 * bad * Math.sin(t * 3), 0.05 * Math.sin(t * 1.7));
  }
  /** On the way down with something that was supposed to go alone. */
  flail(t: number): void {
    this.squat(0.12, 0.3);
    this.chest.rotation.set(0, Math.sin(t * 9) * 0.2, 0);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.2, 0, (i ? 1 : -1) * (2.3 + 0.5 * Math.sin(t * 21 + i * 2))); a.low.rotation.set(0.5, 0, 0); });
    this.head.rotation.set(0.42, Math.sin(t * 9) * 0.25, 0);
  }
}
/** Where everything on the bicycle is that somebody has to reach, for a rider who faces -z. */
export const BIKE = { hips: [0.99, 0.13], crank: [0.36, -0.09], arm: 0.165, bar: [1.2, -0.43], wide: 0.23 } as const; // [up, back]
/** How far over a hanging person's soles the bar is. */
export const HANG = 1.98;

/** A face for someone you see from close by: it goes on `head`. The mouth can open and the brows can move. */
export class Face {
  readonly group = new T.Group();
  private mouth: T.Mesh;
  private brows: T.Mesh[] = [];
  private lids: T.Mesh[] = [];
  constructor(hair: number, moustache = true, skin = 1, /** How big a mouth. */ private wide = 1) {
    const add = (g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g, m); this.group.add(o); return o; };
    const white = cloth(0xf3efe4, 0.4), ink = cloth(0x17120f, 0.35), fur = cloth(hair, 0.9), inside = cloth(0x3a0f0c, 0.7), pink = SKIN[skin], bare = pink.color.clone().multiplyScalar(0.35);
    add(mergeGeometries([-1, 1].map((s) => ball(0.021, s * 0.037, 0.117, -0.092, 1, 1.15, 0.6)))!, white).userData.eye = true;
    add(mergeGeometries([-1, 1].map((s) => ball(0.0105, s * 0.035, 0.117, -0.1035, 1, 1.15, 0.5)))!, ink).userData.eye = true;
    const goggles = add(mergeGeometries([-1, 1].map((s) => ball(0.044, s * 0.04, 0.11, -0.079, 1, 1, 0.62)))!, new T.MeshStandardMaterial({ color: pink.color, roughness: 0.7, emissive: bare }));
    goggles.userData.eye = goggles.userData.goggles = true; goggles.visible = false;
    add(ball(0.021, 0, 0.089, -0.112, 0.95, 1, 1.05), pink);
    // The moustache, which arrives a little before he does.
    if (moustache) add(mergeGeometries([-1, 1].flatMap((s) => [flat(new T.CapsuleGeometry(0.0155, 0.044, 4, 10).rotateZ(Math.PI / 2 - s * 0.28).translate(s * 0.03, 0.061, -0.112)), flat(new T.CapsuleGeometry(0.0095, 0.026, 4, 8).rotateZ(Math.PI / 2 + s * 0.55).translate(s * 0.066, 0.058, -0.098))]))!, fur);
    this.mouth = add(ball(0.024, 0, 0, 0, 1, 1, 0.5), inside); this.mouth.position.set(0, 0.033, -0.094);
    for (const s of [-1, 1]) {
      const b = add(flat(new T.CapsuleGeometry(0.0075, 0.03, 4, 8).rotateZ(Math.PI / 2)), fur); b.position.set(s * 0.038, 0.147, -0.102); this.brows.push(b);
      const l = add(ball(0.0228, 0, 0, 0, 1, 1.15, 0.68), pink); l.position.set(s * 0.037, 0.117, -0.0955); this.lids.push(l);
    }
  }
  /** `open` is the mouth, `worry` -1 (determined) to 1 (alarmed), `shut` the eyes. */
  set(open: number, worry: number, shut = 0): void {
    this.mouth.scale.set((0.75 + 0.35 * open) * (1 + (this.wide - 1) * open), Math.max(0.12, open) * this.wide, 1); this.mouth.position.y = 0.036 - 0.012 * open * this.wide;
    this.brows.forEach((b, i) => { b.rotation.z = (i ? 1 : -1) * -0.42 * worry; b.position.y = 0.148 + 0.011 * Math.max(0, worry) - 0.008 * Math.max(0, -worry); });
    this.lids.forEach((l) => { l.visible = shut > 0.5; });
  }
}
