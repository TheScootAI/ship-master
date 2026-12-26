import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The people who keep the ship running. One meter is one unit, feet at zero, facing away from you (toward -z).

const flat = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
const cloth = (hex: number, rough = 0.95) => new T.MeshStandardMaterial({ color: hex, roughness: rough });
const MAT = { suit: cloth(0x8b887c), dark: cloth(0x1d1f20, 0.6), trim: cloth(0xc99a1d, 0.6), vest: cloth(0xe25a12, 0.8), glint: new T.MeshStandardMaterial({ color: 0xf2f4e6, roughness: 0.5, emissive: 0x8a8c70, emissiveIntensity: 0.5 }), steel: new T.MeshStandardMaterial({ color: 0x8d9294, roughness: 0.4, metalness: 0.7 }) };
const SKIN = [0x8d5a3b, 0xc98f6b, 0x5b3a28, 0xe0ac86].map((c) => cloth(c, 0.7));
/** The cart's handlebar, from whoever pushes it. */
const BAR = { y: 1.06, ahead: 0.49 }, ARM = 0.28; // and half of an arm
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

  constructor(who = 0, vest = false) {
    const skin = SKIN[who % SKIN.length];
    this.hips.add(limb({ suit: [ball(0.165, 0, 0, 0, 1.05, 0.8, 0.8)], dark: [tube(0.165, 0.163, 0.06, 0, 0.1, 0, 1.04, 0.82)], steel: [lump(0.06, 0.05, 0.02, 0, 0.1, -0.14)] }, skin));
    this.chest.add(limb({
      suit: [tube(0.155, 0.2, 0.36, 0, 0.19, 0, 1.05, 0.74), ball(0.2, 0, 0.37, 0, 1.12, 0.62, 0.76), tube(0.075, 0.07, 0.09, 0, 0.5, 0.005)],
      dark: [lump(0.05, 0.42, 0.012, -0.1, 0.22, 0.148), lump(0.05, 0.42, 0.012, 0.1, 0.22, 0.148), lump(0.26, 0.05, 0.014, 0, 0.27, 0.155)],
      trim: [lump(0.11, 0.022, 0.09, -0.17, 0.468, 0), lump(0.11, 0.022, 0.09, 0.17, 0.468, 0)],
    }, skin));
    if (vest) this.chest.add(limb({ vest: [tube(0.168, 0.212, 0.36, 0, 0.19, 0, 1.05, 0.78), ball(0.206, 0, 0.37, 0, 1.08, 0.5, 0.78)], glint: [tube(0.181, 0.187, 0.045, 0, 0.13, 0, 1.06, 0.79), tube(0.2, 0.206, 0.045, 0, 0.28, 0, 1.06, 0.79)] }, skin)); // so that nobody runs them over
    this.chest.position.y = 0.1;
    this.head.add(limb({
      skin: [ball(0.105, 0, 0.1, 0, 0.9, 1.18, 1.02), tube(0.05, 0.05, 0.08, 0, -0.01, 0.005), ball(0.022, -0.097, 0.09, 0.005, 0.6, 1.2, 1), ball(0.022, 0.097, 0.09, 0.005, 0.6, 1.2, 1)],
      suit: [tube(0.108, 0.116, 0.075, 0, 0.185, 0.004, 0.96, 1.08), lump(0.15, 0.012, 0.09, 0, 0.155, -0.135)], trim: [tube(0.111, 0.111, 0.018, 0, 0.158, 0.004, 0.965, 1.085)],
    }, skin));
    this.head.position.y = 0.55;
    this.chest.add(this.head);
    for (const s of [-1, 1]) {
      const top = new T.Group(), low = new T.Group();
      top.add(limb({ suit: [pill(0.056, 0.2, 0, -0.14, 0), ball(0.066, 0, -0.012, 0)], trim: [tube(0.0585, 0.0585, 0.03, 0, -0.12, 0)] }, skin));
      low.add(limb({ suit: [pill(0.047, 0.17, 0, -0.11, 0)], dark: [ball(0.052, 0, -0.27, -0.005, 0.85, 1.25, 1), tube(0.047, 0.052, 0.06, 0, -0.2, 0)] }, skin));
      low.position.y = -0.28; top.position.set(s * 0.245, 0.4, 0);
      top.add(low); this.chest.add(top); this.arms.push({ top, low });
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
  shove(phase: number, effort: number, twist: number): void {
    this.walk(phase, effort, 0.2 + effort * 0.32);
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
    this.arms[1].top.rotation.set(1.1, 0, 1.15); this.arms[1].low.rotation.set(1.2, 0, -1.9);
  }
}
