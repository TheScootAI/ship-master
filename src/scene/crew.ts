import * as T from 'three/webgpu';
import { SCULPTED, UNIFORM, complexion, dress, fabric, handJoints, headShape, sleeveless } from './people';
import type { Outfit, Palette } from './people';

// The people who keep the ship running. One meter is one unit, feet at zero, facing away from you (toward -z).

/** Skin, hair and eyes of the four of them there are in stock. */
const SKIN = [0x8d5a3b, 0xc98f6b, 0x5b3a28, 0xe0ac86], HAIR = [0x17120f, 0x4a2f1c, 0x120d0a, 0xa5592a], IRIS = [0x4a2c14, 0x3f6f86, 0x2c1a0e, 0x4f7a48, 0x5d7f92, 0x4f6f8a, 0x3a2412];
/** The cart's handlebar, from whoever pushes it. */
const BAR = { y: 1.06, ahead: 0.49 }, ARM = 0.28; // and half of an arm
/** What only one of them has, for the materials that everybody shares. */
const looks = (skin: number, hair: number, iris: number, stubble: number) => ({ skin: new T.Color(skin), hair: new T.Color(hair), iris: new T.Color(iris), stubble, gaze: new T.Vector2(), soot: 0 });
const SOOT = new T.MeshStandardMaterial({ color: 0x2a2826, roughness: 1 });
/** Call this in `showEverything` with whoever can get blown black, or the shaders for it are made right when it goes bang, and the picture stops. */
export function sootReady(scene: T.Scene, ...people: Person[]): void {
  const specks: T.Mesh[] = []; // a tiny black copy of all they carry: how a shape is packed and its shadows decide which shader it gets
  for (const p of people) p.body.traverse((o) => { if (!(o instanceof T.Mesh) || o.userData.soot !== undefined) return; const m = new T.Mesh(o.geometry, SOOT); m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.frustumCulled = false; m.scale.setScalar(0.001); specks.push(m); });
  scene.add(...specks);
  queueMicrotask(() => { for (const m of specks) m.visible = false; }); // they stay, so that they go when the place goes
}
const NOWHERE = new T.Matrix4(), HALF = new T.Quaternion();
/** Whose head it is, for a face that is put on it. */
const owners = new WeakMap<T.Object3D, Person>();

/** A joint that goes a part of the way with another one, so that sleeves and trouser legs bend instead of breaking. */
class Between extends T.Bone {
  constructor(private of: T.Object3D, private share = 0.5) { super(); this.position.copy(of.position); }
  updateMatrixWorld(force?: boolean): void { this.quaternion.copy(HALF).slerp(this.of.quaternion, this.share); super.updateMatrixWorld(force); }
}
interface Arm { top: T.Bone; low: T.Bone; wrist: T.Bone; f1: T.Bone; f2: T.Bone; thumb: T.Bone }
interface Leg { top: T.Bone; low: T.Bone; foot: T.Bone }

/** The middle of a crank, from the feet of whoever turns it, and how far out its handle is. */
export const CRANK = { up: 1.2, ahead: 0.44, r: 0.13 };
export interface Pose { stride: number; /** 0 standing, 1 running */ effort: number; lean: number }

/** Someone in the ship's gray: boots, belt, cap and all. */
export class Person {
  readonly body = new T.Group();
  private hips = new T.Bone();
  private chest = new T.Bone();
  readonly head = new T.Bone();
  private arms: Arm[] = [];
  private legs: Leg[] = [];
  /** For each side the bones that a sleeve hangs on: half a shoulder, upper arm, half an elbow, lower arm. */
  private sleeves: T.Bone[][] = [[], []];
  /** What the right hand holds goes in here. */
  readonly grip = new T.Group();
  /** The bones that a head and its neck hang on. */
  readonly neck: T.Skeleton;
  private clothes: T.SkinnedMesh;
  private cap: T.Mesh;
  private ownFace: T.SkinnedMesh;
  private palette = UNIFORM;
  private outfit: Outfit;

  private coated = false;
  constructor(who = 0, vest = false, coat = false) {
    const { hips, chest, head, body } = this, sides: T.Bone[][] = [[], []], bone = (to: T.Object3D, x: number, y: number, z: number) => { const b = new T.Bone(); b.position.set(x, y, z); to.add(b); return b; }, between = (of: T.Object3D, to: T.Object3D, share?: number) => { const b = new Between(of, share); to.add(b); return b; };
    this.coated = coat; this.outfit = coat ? 'coat' : vest ? 'vest' : 'shirt';
    hips.position.y = 0.9; body.add(hips); chest.position.y = 0.1; hips.add(chest); head.position.y = 0.55; chest.add(head);
    const belly = between(chest, hips), at = handJoints();
    for (const s of [-1, 1]) {
      const top = bone(chest, s * 0.245, 0.4, 0), low = bone(top, 0, -ARM, 0), wrist = bone(low, 0, -0.212, 0), finger = (j: number[], to: T.Object3D, from: number[]) => bone(to, s * (j[0] - from[0]), j[1] - from[1], j[2] - from[2]), f1 = finger(at.f1, wrist, [0, -0.492, 0]), f2 = finger(at.f2, f1, at.f1), thumb = finger(at.thumb, wrist, [0, -0.492, 0]);
      const thigh = bone(hips, s * 0.095, -0.04, 0), shin = bone(thigh, 0, -0.42, 0), foot = bone(shin, 0, -0.352, 0);
      sides[s > 0 ? 1 : 0] = [between(top, chest), top, between(low, top), low, between(wrist, low), wrist, f1, f2, thumb, between(thigh, hips), thigh, between(shin, thigh), shin, foot];
      sides[s > 0 ? 1 : 0][4].position.set(0, 0, 0);
      this.sleeves[s > 0 ? 1 : 0] = sides[s > 0 ? 1 : 0].slice(0, 4);
      this.arms.push({ top, low, wrist, f1, f2, thumb }); this.legs.push({ top: thigh, low: shin, foot });
      if (s > 0) { this.grip.position.set(0, -0.31, -0.02); low.add(this.grip); }
      top.rotation.z = s * SCULPTED.arm; thigh.rotation.z = s * SCULPTED.leg; // as they were on the sculptor's stand
    }
    body.updateMatrixWorld(true);
    this.clothes = new T.SkinnedMesh(dress(this.outfit), fabric()); this.clothes.userData.soot = 0; this.clothes.bind(new T.Skeleton([hips, belly, chest, ...sides[1], ...sides[0]]), NOWHERE); this.clothes.castShadow = true; body.add(this.clothes);
    this.arms.forEach((a) => a.top.rotation.set(0, 0, 0)); this.legs.forEach((l) => l.top.rotation.set(0, 0, 0));
    this.neck = new T.Skeleton([chest, head], [new T.Matrix4().makeTranslation(0, 0.55, 0), new T.Matrix4()]);
    const k = who % SKIN.length;
    this.ownFace = this.wearHead(new T.SkinnedMesh(headShape(k, false, false), complexion())); this.ownFace.userData = looks(SKIN[k], HAIR[k], IRIS[k], k === 3 ? 0.25 : 0.6);
    this.cap = new T.Mesh(dress('cap'), fabric()); this.cap.userData.soot = 0; this.cap.castShadow = true; head.add(this.cap);
    this.rest(); owners.set(head, this);
  }
  /** Hangs a head on the neck. */
  wearHead(m: T.SkinnedMesh): T.SkinnedMesh { m.bind(this.neck, NOWHERE); m.castShadow = true; m.boundingSphere = m.geometry.boundingSphere; if (!m.parent) this.head.add(m); return m; }
  /** Somebody in particular, instead of one of the four. */
  become(m: T.SkinnedMesh): void { this.ownFace.removeFromParent(); this.wearHead(m); this.dirty(this.grime); }
  sleeve(i: number): T.Bone[] { return this.sleeves[i]; }
  /** Without sleeves, for arms of another kind. Call it after `wear`. */
  strip(): void { this.clothes.geometry = sleeveless(this.outfit, this.palette); }
  /** Without the cap. */
  bare(): void { this.cap.removeFromParent(); }
  /** The cap on or off, for somebody who can lose it. */
  hat(on: boolean): void { this.cap.visible = on; }
  /** Another one like it, to fly off. */
  spare(): T.Mesh { const m = new T.Mesh(this.cap.geometry, this.cap.material); m.userData.soot = 0; m.castShadow = true; return m; }
  get colors(): Palette { return this.palette; }
  /** Other colors, or other cloth, for some of what they have on. */
  wear(change: Partial<Palette>): void { this.palette = { ...this.palette, ...change }; this.clothes.geometry = dress(this.outfit, this.palette); this.cap.geometry = dress('cap', this.palette); }
  /** Gloves, for hands that have to be seen from far away. */
  glove(hex: number, cuff = hex): void { this.wear({ glove: { hex, rough: 0.6 }, cuffs: { hex: cuff, rough: 0.55 } }); }
  private grime = 0;
  /** After an explosion: black all over, except for the eyes and where the goggles were. */
  soot(on: boolean): void {
    if (on === this.grime > 0) return; this.dirty(on ? 1 : 0);
    this.body.traverse((o) => { if (!(o instanceof T.Mesh) || o.userData.soot !== undefined) return; if (o.userData.clean) { o.material = o.userData.clean; delete o.userData.clean; } else if (on) { o.userData.clean = o.material; o.material = SOOT; } }); // what they wear besides
  }
  /** Soot is 1, and years of dust are -1. */
  dirty(k: number): void { this.grime = k; this.body.traverse((o) => { if (o.userData.soot !== undefined) o.userData.soot = k; }); }

  /** The hands: how far they are closed, 0 flat to 1.6 a fist, and how far they are turned, 1 palms down when the forearms point ahead. */
  private hands(left: number, right = left, turn = 0, turnRight = turn): void {
    this.arms.forEach((a, i) => { const s = i ? 1 : -1, c = i ? right : left; a.f1.rotation.set(0, 0, -s * c); a.f2.rotation.set(0, 0, -s * c * 1.1); a.thumb.rotation.set(0, s * c * 1.05, 0); a.wrist.rotation.set(0, s * 1.3 * (i ? turnRight : turn), 0); });
  }
  /** Easy hands on something flat, after a pose. */
  easy(): void { this.hands(0.5, 0.5, 0.9); }
  /** The soles as good as flat on the ground, `k` 1 all the way. */
  private feet(k: number): void { for (const l of this.legs) l.foot.rotation.set(Math.max(-0.75, Math.min(0.7, -(l.top.rotation.x + l.low.rotation.x) * k)), 0, -l.top.rotation.z * k); }
  private rest(): void { this.hands(0.32); this.feet(1); }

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
    this.hands(0.35 + 0.65 * effort);
    // The sole of the leg that carries is on the floor; the other one swings.
    this.legs.forEach((l, i) => { const on = Math.max(0, -Math.cos(phase + i * Math.PI)); l.foot.rotation.set(Math.max(-0.6, Math.min(0.6, -(l.top.rotation.x + l.low.rotation.x) * (0.3 + 0.5 * on))), 0, -l.top.rotation.z); });
  }
  /** Behind a cart, both hands on its bar. */
  shove(phase: number, effort: number, twist: number, extra = 0): void {
    this.walk(phase, effort, 0.2 + effort * 0.32 + extra);
    this.chest.rotation.y *= 0.3; this.chest.rotation.z = twist * 0.4;
    // Both arms reach for the bar, wherever the shoulders are now.
    const lean = -this.chest.rotation.x, down = this.hips.position.y + 0.1 + 0.4 * Math.cos(lean) - BAR.y, ahead = BAR.ahead - 0.4 * Math.sin(lean), far = Math.min(0.55, Math.hypot(down, ahead));
    const open = Math.acos(far / 2 / ARM);
    for (const [i, a] of this.arms.entries()) { a.top.rotation.set(Math.atan2(ahead, down) - open + lean, 0, (i ? 1 : -1) * 0.1); a.low.rotation.x = 2 * open; }
    this.hands(1.25, 1.25, 1);
  }
  stroll(phase: number, carrying: boolean): void {
    this.walk(phase, 0, 0.03);
    this.arms.forEach((a, i) => {
      if (carrying) { a.top.rotation.set(0.35, 0, (i ? 1 : -1) * 0.02); a.low.rotation.x = 1.25; } else { a.top.rotation.set(-Math.sin(phase + i * Math.PI) * 0.5, 0, (i ? 1 : -1) * 0.07); a.low.rotation.x = 0.35; }
    });
    if (carrying) this.hands(1.1, 1.1, -0.6);
  }
  /** The walk of somebody inside a cardboard robot: elbows out past the box, and the hands go up and down in turn. */
  robot(phase: number): void {
    this.walk(phase, 0, 0);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.1, 0, s * 0.8); a.low.rotation.set(1.45 + 0.4 * Math.sin(phase + i * Math.PI), 0, -s * 0.55); });
    this.hands(0.12, 0.12, 0.2);
  }
  /** It comes, `k` 0 to 1: the head goes back and a hand comes up. And it is out, `out` 1 at first and then less. */
  sneeze(k: number, out: number, t: number): void {
    this.squat(0.02 + 0.12 * out, 0.12);
    const gasp = k * (1 - out);
    this.chest.rotation.set(0.2 * gasp - 0.75 * out, 0, 0.02 * Math.sin(t * 21) * gasp);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.15 + 0.75 * gasp * i - 0.5 * out, 0, s * (0.16 + 0.35 * out + 0.2 * gasp * (1 - i))); a.low.rotation.set(0.35 + 1.5 * gasp * i, 0, -s * 0.35 * gasp * i); });
    this.head.rotation.set(0.42 * gasp - 0.35 * out + 0.03 * gasp * Math.sin(t * 27), 0, 0);
    this.hands(0.4, 0.4 + 0.5 * k);
  }
  /** Not where he was a moment ago, and only half there. `t` moves the arms. */
  stuck(t: number): void {
    this.squat(0, 0.1);
    this.chest.rotation.set(0.05, Math.sin(t * 2.1) * 0.12, Math.sin(t * 1.4) * 0.06);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1, w = Math.sin(t * 4 + i * 2.2); a.top.rotation.set(0.5 + 0.35 * w, 0, s * (0.75 + 0.3 * w)); a.low.rotation.set(0.7 + 0.3 * w, 0, 0); });
    this.head.rotation.set(0.12, Math.sin(t * 1.7) * 0.35, 0.1 * Math.sin(t * 2.6));
    this.hands(0.1);
  }
  /** Flat out, arms pumping. With `phase` 0, ready to go. */
  sprint(phase: number): void {
    this.walk(phase, phase ? 1 : 0.2, phase ? 0.36 : 0.2);
    this.arms.forEach((a, i) => { a.top.rotation.set(-Math.sin(phase + i * Math.PI) * 0.9 + 0.1, 0, (i ? 1 : -1) * 0.12); a.low.rotation.x = 1.5; });
  }
  /** Away from here, with both arms up and waving. */
  panic(phase: number): void {
    this.walk(phase, 1, 0.16);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1, w = Math.sin(phase * 1.3 + i * 1.9); a.top.rotation.set(0.2 + 0.2 * w, 0, s * (2.45 + 0.3 * w)); a.low.rotation.set(0.45 - 0.3 * w, 0, 0); });
    this.head.rotation.set(0.1, 0, 0.08 * Math.sin(phase));
    this.hands(0.1);
  }
  /** Out of the way, arms in the air. */
  leap(k: number): void {
    const up = Math.sin(Math.min(1, k * 1.6) * Math.PI);
    this.walk(0.8, 0.8 * up, -0.12 * up); this.hips.position.y = 0.88 + up * 0.32;
    this.arms.forEach((a, i) => { a.top.rotation.set(0.5, 0, (i ? 1 : -1) * (0.3 + 2.1 * Math.min(1, k * 5) * (1 - 0.55 * Math.max(0, k * 1.2 - 0.8)))); a.low.rotation.x = 0.35; });
    this.hands(0.1); this.feet(0.5);
  }
  salute(): void {
    this.walk(Math.PI / 2, -1, 0);
    this.legs.forEach((l, i) => { l.top.rotation.set(0, 0, (i ? 1 : -1) * 0.02); l.low.rotation.x = 0; }); this.hips.position.y = 0.9; this.hips.rotation.y = this.chest.rotation.y = 0;
    this.arms[0].top.rotation.set(0.03, 0, -0.06); this.arms[0].low.rotation.x = 0.08;
    this.raise(1);
    this.rest(); this.hands(0.3, 1.5);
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
    this.hands(0.3, 0.3 + 1.2 * k);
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
    this.hands(1.3, 1.3, 1); this.feet(0.8);
  }
  /** Behind a railing with something in the right hand. `back` 0 to 1 is the arm going back, `through` 0 to 1 the throw, `down` 0 to 1 is ducking. */
  hurl(back: number, through: number, down: number, t: number): void {
    this.squat(0.02 + 0.5 * down, 0.12);
    this.hips.rotation.set(0, 0, 0);
    this.chest.rotation.set(-0.34 + 0.5 * back * (1 - through) - 0.55 * through - 0.3 * down, 0.55 * back * (1 - through) * -1 + 0.4 * through, 0);
    this.arms[1].top.rotation.set(0.35 + 2.9 * back - 2.1 * through, 0, 0.12 + 0.2 * back); this.arms[1].low.rotation.set(0.5 + 0.9 * back * (1 - through), 0, 0);
    this.arms[0].top.rotation.set(0.82 - 0.3 * back + 1.6 * down, 0, -0.2); this.arms[0].low.rotation.set(0.55 + 0.7 * down, 0, 0);
    this.head.rotation.set(-0.02 - 0.3 * back + 0.05 * Math.sin(t * 2.1), 0, 0.05 * Math.sin(t * 1.3));
    this.hands(1.1, 1.2 * (1 - through) + 0.2, 1, 0);
  }
  /** Very pleased with what they see down there: both fists up, `high` from straight down. */
  cheer(t: number, high = 2.45): void {
    const up = Math.abs(Math.sin(t * 6));
    this.squat(0.03 + 0.07 * (1 - up), 0.12);
    this.chest.rotation.set(-0.12, Math.sin(t * 3) * 0.1, 0);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.2, 0, (i ? 1 : -1) * (high + 0.3 * up)); a.low.rotation.set(0.35, 0, 0); });
    this.head.rotation.set(-0.12, 0, Math.sin(t * 6) * 0.06);
    this.hands(1.5);
  }

  /** A job well done: elbows bent, both fists beside the head, and they go up and down. For somebody who is seen from the front and close by. */
  rejoice(t: number): void {
    const up = Math.abs(Math.sin(t * 6));
    this.squat(0.03 + 0.07 * (1 - up), 0.12);
    this.chest.rotation.set(0.04, Math.sin(t * 3) * 0.1, 0);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.7 + 0.5 * up, 0, s * (0.32 + 0.08 * up)); a.low.rotation.set(2.25 - 0.35 * up, 0, s * 0.12); });
    this.head.rotation.set(0.1, 0, Math.sin(t * 6) * 0.06);
    this.hands(1.5, 1.5, 0);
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
    this.hands(0.15 + 0.2 * (1 - wave), 0.15 + 0.2 * (1 - wave));
  }

  /** At a table: watching what happens on it, with the hands on the edge. `ears` 0 to 1 puts them over the ears instead, and `duck` 0 to 1 is how far down that goes. */
  attend(t: number, ears: number, duck: number): void {
    this.squat(0.02 + 0.3 * duck, 0.12);
    const nod = Math.sin(t * 1.7) * 0.03;
    this.chest.rotation.set(-0.2 - 0.16 * duck + nod, Math.sin(t * 0.9) * 0.05 * (1 - ears), 0);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.12 * (1 - ears) + 0.12 * ears, 0, s * (0.16 + 2.42 * ears)); a.low.rotation.set(1.9 * (1 - ears), 0, s * (-0.12 * (1 - ears) + 2.16 * ears)); });
    this.head.rotation.set(0.05 + nod - 0.1 * duck, Math.sin(t * 1.3) * 0.12 * (1 - ears), Math.sin(t * 2.3) * 0.03);
    this.hands(0.45 * (1 - ears) + 0.1, 0.45 * (1 - ears) + 0.1, 0.9 * (1 - ears));
  }

  /** In the seat of a gun, with both hands on it. `shake` 0 to 1 is what the gun does to them, and `look` turns the head. */
  man(shake: number, look: number, t: number): void {
    const j = shake * 0.03 * Math.sin(t * 90);
    this.hips.position.set(0, 0.56, 0.02 * shake * Math.abs(Math.sin(t * 34))); this.hips.rotation.set(0, 0, 0);
    this.legs.forEach((l, i) => { l.top.rotation.set(1.42, 0, (i ? 1 : -1) * 0.2); l.low.rotation.set(-1.25, 0, 0); });
    this.chest.rotation.set(-0.12 + j, 0, j * 0.6);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.95 + j * 2, 0, (i ? 1 : -1) * 0.1); a.low.rotation.set(0.75 - j * 2, 0, 0); });
    this.head.rotation.set(0.04 - j * 2, look, 0);
    this.hands(1.3, 1.3, 0.35); this.feet(0.6);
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
    this.hands(0.35); this.feet(0.25);
  }

  /** At one end of a sheet, with a corner in each hand. `dip` 0 to 1 is how deep the knees go, and `up` how far back the head is. */
  hold(phase: number, effort: number, dip: number, up: number): void {
    if (effort > 0.04) { this.walk(phase, effort * 0.8, 0.04); this.hips.position.y -= 0.12 * dip; } else this.squat(0.05 + 0.3 * dip, 0.14);
    this.hips.rotation.y *= 0.3;
    this.chest.rotation.set(0.05 - 0.12 * dip, 0, 0);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.72 + 0.1 * dip, 0, (i ? 1 : -1) * 0.24); a.low.rotation.set(0.7 - 0.15 * dip, 0, 0); });
    this.head.rotation.set(up, 0, 0);
    this.hands(1.35, 1.35, 0.3);
  }
  /** After `hold`: bent over a cough. `c` 0 to 1 is how far, and `k` how much of all of it there is. */
  cough(c: number, k = 1): void { this.chest.rotation.x -= k * (0.16 + 0.14 * c); this.head.rotation.x += (-0.35 - 0.25 * c - this.head.rotation.x) * k; }
  /** After `hold`: the feet know where they are going, and the rest does not. `k` 0 to 1 is how bad it is, `w` and `v` where it swings to, -1 to 1. */
  reel(k: number, w: number, v: number): void { this.chest.rotation.y += 0.12 * k * v; this.chest.rotation.z += 0.16 * k * w; this.head.rotation.set(-0.05 + 0.12 * k * v, 0.3 * k * v, -0.42 * k * w); }
  /** Still at one end of it, but with a good deal of current going through. `side` is the leg that is in the air. */
  jolted(side: number, t: number, still: boolean): void {
    const j = still ? 0 : 1, q = (f: number) => j * 0.045 * Math.sin(t * f);
    this.legs.forEach((l, i) => { l.top.rotation.set((i === side ? 1.15 : 0) + q(83), 0, (i ? 1 : -1) * (i === side ? 0.5 : 0.12)); l.low.rotation.set(i === side ? -0.15 : 0, 0, 0); });
    this.hips.position.set(0, 0.96 + q(97) * 0.4, 0); this.hips.rotation.set(0, 0, 0);
    this.chest.rotation.set(0.12 + q(71), 0, q(89));
    this.arms.forEach((a, i) => { a.top.rotation.set(1.3 + q(79), 0, (i ? 1 : -1) * 0.12); a.low.rotation.set(0, 0, 0); });
    this.head.rotation.set(0.25, q(101) * 3, (side ? 1 : -1) * 0.32 + q(61));
    this.hands(1.35, 1.35, 0.3); this.feet(0.4);
  }
  /** Turning a crank in front of the belly with the right hand, `CRANK` from it. `a` is where the handle is, in radians, `effort` 0 to 1 how fast that goes, and `look` where they look. */
  crank(a: number, effort: number, t: number, look = 0): void {
    const { up, ahead, r } = CRANK, x = r * Math.cos(a), y = r * Math.sin(a), lean = 0.1 + 0.2 * effort - 0.05 * Math.sin(a) * (0.4 + effort), puff = Math.sin(t * (3 + 4 * effort)) * 0.015;
    this.squat(0.03 + 0.025 * effort * (1 - Math.sin(a)), 0.14);
    this.chest.rotation.set(-lean - puff, 0.12 * Math.cos(a) * (0.5 + effort), -0.05 * Math.cos(a) * effort);
    const down = this.hips.position.y + 0.1 + 0.4 * Math.cos(lean) - (up + y), out = ahead - 0.4 * Math.sin(lean) + this.hips.position.z, far = Math.max(0.16, Math.min(0.55, Math.hypot(down, out))), open = Math.acos(far / 2 / ARM), side = Math.max(-0.7, Math.min(0.7, (x - 0.2) / far));
    this.arms[1].top.rotation.set(Math.atan2(out, down) - open + lean, 0, side); this.arms[1].low.rotation.set(2 * open, 0, 0);
    this.arms[0].top.rotation.set(0.12 + lean, 0, -0.5 - 0.08 * effort * Math.sin(a)); this.arms[0].low.rotation.set(0.9, 0, 1.15); // the other hand is on the hip
    this.head.rotation.set(lean * 0.9 + 0.2, look, 0.06 * Math.sin(a) * effort);
    this.hands(1.1, 1.4, 0, 0.8);
  }
  /** With something heavy that takes both hands, which go where `clasp` puts them. `up` 0 to 1 is how far it is over the head, `lean` how far they are bent over, and `strain` how much the legs shake. */
  wield(up: number, lean: number, strain: number, t: number): void {
    const j = strain * 0.012 * Math.sin(t * 71);
    this.squat(0.05 + 0.1 * lean + 0.03 * strain, 0.2); this.hips.position.x += j;
    this.legs.forEach((l, i) => { const s = i ? -1 : 1; l.top.rotation.x += s * 0.16; l.foot.rotation.x -= s * 0.16; }); // one foot ahead of the other
    this.chest.rotation.set(0.08 * up - 0.62 * lean, 0, j * 2);
    this.head.rotation.set(0.05 + 0.3 * lean, 0, 0);
  }
  /** Behind a shield, which both hands hold where `clasp` puts them. `brace` 0 to 1 is how far down and into it they lean, and `shake` how much of that is nerves. */
  guard(brace: number, shake: number, t: number): void {
    const j = shake * 0.012 * Math.sin(t * 61);
    this.squat(0.06 + 0.14 * brace, 0.2); this.hips.position.x += j; this.hips.position.z -= 0.05 * brace;
    this.legs.forEach((l, i) => { const s = i ? -1 : 1; l.top.rotation.x += s * (0.16 + 0.12 * brace); l.foot.rotation.x -= s * (0.16 + 0.12 * brace); });
    this.chest.rotation.set(-0.1 - 0.16 * brace, 0, j * 2); this.head.rotation.set(0.08 + 0.1 * brace, 0, 0);
  }
  /** Where a hand is in the world, 0 the left one. The body has to be in its place. */
  hand(i: number, out = new T.Vector3()): T.Vector3 { const { low } = this.arms[i]; low.updateWorldMatrix(true, false); return low.localToWorld(out.set(0, -0.3, -0.01)); }

  shoulder(i: number, out = new T.Vector3()): T.Vector3 { return this.arms[i].top.getWorldPosition(out); }

  /** Puts a hand on a spot in the world, elbow out and down, after a pose and with the body in its place. 0 is the left one. `rear` is how far the elbow points back, below zero ahead. */
  touch(i: number, to: T.Vector3, out = 1, rear = 0.35): void {
    const { top, low } = this.arms[i], from = top.parent!; from.updateWorldMatrix(true, false);
    const d = from.worldToLocal(to.clone()).sub(top.position), hand = 0.3, far = Math.min(ARM + hand - 0.004, Math.max(0.12, d.length())); d.normalize();
    const bend = Math.PI - Math.acos((ARM * ARM + hand * hand - far * far) / (2 * ARM * hand)), off = Math.acos((ARM * ARM + far * far - hand * hand) / (2 * ARM * far));
    const pole = new T.Vector3((i ? 1 : -1) * out, -0.6, rear).addScaledVector(d, -d.dot(new T.Vector3((i ? 1 : -1) * out, -0.6, rear))).normalize();
    const u = d.clone().multiplyScalar(Math.cos(off)).addScaledVector(pole, Math.sin(off)), w = d.clone().addScaledVector(u, -d.dot(u)).normalize(); // down the upper arm, and where the lower one bends to
    top.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(u.clone().cross(w), u.clone().negate(), w.clone().negate())); low.rotation.set(bend, 0, 0);
  }

  /** Closes a hand around a pole at a spot in the world. `along` is the way the pole goes. After a pose and with the body in its place. 0 is the left one. `over` is where the back of the hand has to face, for a bar that is pushed or carried, and `fingers` which way they go over it, if that is not simply the way of the forearm. */
  clasp(i: number, at: T.Vector3, along: T.Vector3, out = 0.6, over?: T.Vector3, fingers?: T.Vector3): void {
    const { top, low, wrist, f1, f2, thumb } = this.arms[i], s = i ? 1 : -1, from = top.parent!; from.updateWorldMatrix(true, false);
    const turn = from.getWorldQuaternion(new T.Quaternion()).invert(), pole = along.clone().normalize().applyQuaternion(turn), spot = from.worldToLocal(at.clone()).sub(top.position), fore = -wrist.position.y, knuckle = -f1.position.y;
    const outer = new T.Vector3(s * out, -1, 0.25), x = new T.Vector3(), y = new T.Vector3(), z = new T.Vector3(), goal = spot.clone(), back = over?.clone().applyQuaternion(turn), reach = fingers?.clone().applyQuaternion(turn);
    // The wrist goes beside the pole, and which side that is depends on how the forearm comes in. Three rounds settle it.
    for (let round = 0; round < 3; round++) {
      const far = Math.min(ARM + fore - 0.004, Math.max(0.12, goal.length())), d = goal.clone().normalize(), off = Math.acos((ARM * ARM + far * far - fore * fore) / (2 * ARM * far)), bend = Math.PI - Math.acos((ARM * ARM + fore * fore - far * far) / (2 * ARM * fore));
      const side = outer.clone().addScaledVector(d, -d.dot(outer)).normalize(), u = d.clone().multiplyScalar(Math.cos(off)).addScaledVector(side, Math.sin(off)), w = d.clone().addScaledVector(u, -d.dot(u)).normalize();
      top.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(u.clone().cross(w), u.clone().negate(), w.clone().negate())); low.rotation.set(bend, 0, 0);
      const arm = top.quaternion.clone().multiply(low.quaternion), ahead = new T.Vector3(0, -1, 0).applyQuaternion(arm);
      z.copy(pole); if (z.dot(new T.Vector3(0, 0, 1).applyQuaternion(arm)) < 0) z.negate();
      y.copy(ahead).addScaledVector(pole, -ahead.dot(pole)).normalize().negate(); x.crossVectors(y, z);
      if (back) { x.copy(back).addScaledVector(pole, -back.dot(pole)).normalize().multiplyScalar(s); z.copy(pole); y.crossVectors(z, x); if (y.dot(reach ?? ahead) > 0) { z.negate(); y.negate(); } }
      goal.copy(spot).addScaledVector(y, knuckle + 0.012).addScaledVector(x, s * 0.03);
      wrist.quaternion.copy(arm.invert()).multiply(new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)));
    }
    f1.rotation.set(0, 0, -s * 1.25); f2.rotation.set(0, 0, -s * 1.6); thumb.rotation.set(0, s * 1.75, 0);
  }

  /** A hand that lies on something round. */
  relax(i: number): void { const { wrist, f1, f2, thumb } = this.arms[i], s = i ? 1 : -1; wrist.rotation.set(0, 0, 0); f1.rotation.set(0, 0, -s * 0.35); f2.rotation.set(0, 0, -s * 0.35); thumb.rotation.set(0, s * 0.4, 0); }
  /** Turns a hand at the wrist, in the world: which way the fingers point and where the back of it faces, so the palm is on the other side. After `touch`. */
  palm(i: number, fingers: T.Vector3, back: T.Vector3): void {
    const { low, wrist } = this.arms[i]; low.updateWorldMatrix(true, false); const y = fingers.clone().negate().normalize(), x = back.clone().addScaledVector(y, -back.dot(y)).normalize().multiplyScalar(i ? 1 : -1);
    wrist.quaternion.copy(low.getWorldQuaternion(new T.Quaternion()).invert()).multiply(new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, x.clone().cross(y))));
  }
  /** How an arm and its hand are bent now, to go from one pose to another with `blend`. */
  armed(i: number): T.Quaternion[] { const { top, low, wrist, f1, f2, thumb } = this.arms[i]; return [top, low, wrist, f1, f2, thumb].map((b) => b.quaternion.clone()); }
  /** Brings an arm and its hand this far from the pose that it is in to another. */
  blend(i: number, to: T.Quaternion[], k: number): void { const { top, low, wrist, f1, f2, thumb } = this.arms[i]; [top, low, wrist, f1, f2, thumb].forEach((b, n) => b.quaternion.slerp(to[n], k)); }

  /** At ease: straight up, feet apart, hands behind the back. */
  stand(): void {
    this.hips.position.y = 0.895; this.hips.rotation.set(0, 0, 0); this.legs.forEach((l, i) => { l.top.rotation.set(0.02, 0, (i ? 1 : -1) * 0.14); l.low.rotation.set(-0.03, 0, 0); });
    this.chest.rotation.set(0.05, 0, 0); this.head.rotation.set(0.02, 0.12, 0);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(-0.5, 0, s * 0.3); a.low.rotation.set(0.75, 0, -s * 1.05); });
    this.hands(0.7); this.feet(1);
  }
  /** At a desk with keys and screens, for hours. The hips are where `body` is. `who` keeps two of them from moving alike. */
  operate(t: number, who: number): void {
    const wander = Math.sin(t * 0.31 + who) + 0.45 * Math.sin(t * 0.83 + who * 2.1), look = Math.max(-1, Math.min(1, wander * 1.6)), busy = Math.max(0, Math.sin(t * 0.47 + who * 1.7));
    this.hips.position.set(0, 0, 0); this.hips.rotation.set(0, 0, 0);
    this.legs.forEach((l, i) => { const s = i ? 1 : -1; l.top.rotation.set(1.42 + (i ? 0.05 : 0), 0, s * 0.13); l.low.rotation.set(-1.32 - (i ? 0.12 : 0), 0, 0); });
    this.chest.rotation.set(-0.1 - 0.05 * busy + 0.012 * Math.sin(t * 1.4 + who), -0.1 * look, 0);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1, tap = busy * (0.02 * Math.sin(t * 11 + i * 2 + who) + 0.012 * Math.sin(t * 17 + i)), roam = Math.sin(t * 0.6 + i * 2.4 + who) * 0.07; a.top.rotation.set(0.62 + roam * 0.6 + tap, 0, s * (0.1 + roam)); a.low.rotation.set(1.02 - roam - tap, 0, -s * 0.16); });
    this.head.rotation.set(0.05 - 0.1 * busy + 0.05 * Math.sin(t * 0.47 + who), 0.42 * look, 0);
    this.hands(0.45, 0.45, 1); this.feet(1);
  }
  /** In a chair, fast asleep: the chin has dropped to one side, and only the breath moves. */
  doze(t: number, twitch = 0): void {
    const breath = 0.5 + 0.5 * Math.sin(t * 1.7);
    this.squat(0.3, 0.14);
    this.chest.rotation.set(0.08 + 0.05 * breath, 0, -0.07);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.45, 0, (i ? 1 : -1) * 0.16); a.low.rotation.set(1.05, 0, (i ? -1 : 1) * 0.5); });
    this.head.rotation.set(-0.16 + 0.12 * breath, 0.12, 0.3 + twitch * 0.2 * Math.sin(t * 31));
    this.hands(0.5, 0.5, 0.8);
  }
  /** Cross-legged on a pillow that is `high`. `air` 0 to 1 is how full the chest is, and `sway` how far over to one side they are. The hands lie on the knees. */
  lotus(high: number, air: number, sway: number): void {
    this.hips.position.set(0, high + 0.13 + 0.01 * air, 0); this.hips.rotation.set(0, 0, 0);
    const X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3();
    this.legs.forEach((l, i) => { // down the thigh, out to the side and ahead, and down the shin, back across
      const s = i ? 1 : -1, d = new T.Vector3(s * 0.66, -0.2, -0.72).normalize(), e = new T.Vector3(-s * 0.95, 0.03 - 0.05 * i, i ? -0.3 : 0.06).normalize(), c = d.dot(e);
      Y.copy(d).negate(); Z.copy(e).addScaledVector(d, -c).normalize(); X.crossVectors(Y, Z);
      l.top.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(X, Y, Z)); l.low.rotation.set(-Math.acos(c), 0, 0); l.foot.rotation.set(-0.45, 0, 0);
    });
    this.chest.rotation.set(-0.1 + 0.13 * air, 0, -sway); this.head.rotation.set(0.03 + 0.06 * air, 0, sway * 0.55);
    this.body.updateMatrixWorld(true);
    for (const i of [0, 1]) { const s = i ? 1 : -1; this.touch(i, this.body.localToWorld(new T.Vector3(s * 0.33, high + 0.15, -0.27)), 0.9); this.relax(i); }
  }
  /** Current goes through them, or it has: a shake on top of any pose. */
  twitch(t: number, k: number): void { const q = (f: number) => k * 0.09 * Math.sin(t * f); this.chest.rotation.x += q(71); this.chest.rotation.z += q(89); this.head.rotation.x += q(101) * 1.6; this.head.rotation.z += q(61) * 1.6; for (const a of this.arms) { a.low.rotation.x += q(83) * 2; a.top.rotateZ(q(97) * 1.5); } }
  /** On a deck chair, half lying, with the feet toward whatever shines. The seat is 0.42 over the feet of `body`. `up` 0 to 1 is sitting up. */
  lounge(t: number, up = 0): void {
    const breath = Math.sin(t * 1.5), back = 0.78 - 0.6 * up;
    this.hips.position.set(0, 0.5, 0); this.hips.rotation.set(back * 0.75, 0, 0);
    this.legs.forEach((l, i) => { const s = i ? 1 : -1; l.top.rotation.set(1.62 - back * 0.75 - 0.04 * i, 0, s * 0.1); l.low.rotation.set(-0.2 - 0.1 * (1 - i), 0, 0); });
    this.chest.rotation.set(back * 0.25 + 0.02 * breath, 0, 0);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.25, 0, s * 0.3); a.low.rotation.set(0.9, 0, -s * 0.5); });
    this.head.rotation.set(-back * 0.72 + 0.02 * breath, 0, 0);
    this.hands(0.5); this.feet(0);
  }
  /** Holding on to something that pulls: leaning back, legs apart. `hard` 0 to 1 is how much it pulls, `air` 0 to 1 is off the floor, and then the legs run for nothing. `low` 0 to 1 is how deep the knees go, to get up. The hands come after this, with `clasp` or `touch`. */
  tug(t: number, hard: number, air: number, low = 0): void {
    const shake = 0.02 * hard * Math.sin(t * 31), ground = 1 - air, run = Math.sin(t * 15);
    this.hips.position.set(0, 0.88 - 0.07 * hard * ground - 0.84 * (1 - Math.cos(low)), 0); this.hips.rotation.set(0.1 + 0.16 * hard + shake, 0, 0); this.chest.rotation.set(0.05 + 0.14 * hard, 0, 0);
    this.legs.forEach((l, i) => { const s = i ? 1 : -1, ahead = i ? 1 : -1; l.top.rotation.set((ahead > 0 ? 0.42 + 0.12 * hard : -0.42) * ground - 0.08 + low + air * (0.35 + 0.75 * run * s), 0, s * (0.13 + 0.06 * hard)); l.low.rotation.set((ahead > 0 ? -0.42 - 0.1 * hard : -0.28) * ground - 2 * low - air * (0.75 - 0.5 * run * s), 0, 0); });
    this.head.rotation.set(0.1 - 0.16 * hard, 0, 0); this.hands(1.2); this.feet(ground);
  }
  /** Beside himself. Both hands wring in front of the chest, and he bounces. `lean` 0 to 1 is over the desk, `turn` which way he looks. */
  fidget(t: number, lean: number, turn: number, joy: number): void {
    const hop = Math.abs(Math.sin(t * 7)) * joy;
    this.squat(0.03 + 0.05 * hop, 0.1);
    this.chest.rotation.set(-0.08 - 0.5 * lean, turn * 0.5, 0);
    const wring = Math.sin(t * 9) * 0.1;
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.62 + 0.3 * lean + wring * s, 0, s * 0.12); a.low.rotation.set(1.45 - 0.75 * lean - wring * s, 0, -s * 0.72 * (1 - lean * 0.6)); });
    this.head.rotation.set(-0.02 + 0.12 * lean, turn * 0.7, 0.07 * Math.sin(t * 3.1));
    this.hands(0.7, 0.7, 0.5);
  }
  /** It goes off: arms over the head, and then slowly down again. */
  flinch(k: number, t: number): void {
    const up = Math.max(0, 1 - Math.max(0, k - 0.45) * 2.2);
    this.squat(0.02 + 0.3 * up, 0.14);
    this.chest.rotation.set(-0.3 * up - 0.02, 0.3 * up, 0.12 * up);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.1 + 1.6 * up, 0, s * (0.12 + 0.75 * up)); a.low.rotation.set(0.25 + 1.75 * up, 0, -s * 0.5 * up); });
    this.head.rotation.set(-0.2 * up, 0.3 * up, 0.12 * up + 0.05 * Math.sin(t * 2) * (1 - up));
    this.hands(0.3);
  }
  /** The left hand is over the button, and cannot do it. */
  dither(t: number): void {
    this.squat(0.03, 0.1);
    this.chest.rotation.set(-0.2, 0.18, 0);
    const shake = Math.sin(t * 38) * 0.05 + Math.sin(t * 53) * 0.03;
    this.arms[0].top.rotation.set(1.05 + shake, 0, -0.45); this.arms[0].low.rotation.set(0.55 - shake, 0, 0);
    this.arms[1].top.rotation.set(0.7, 0, 0.1); this.arms[1].low.rotation.set(1.95, 0, -0.35); // the other one is on his heart
    this.head.rotation.set(0.04, 0.22 + shake * 0.6, 0.1);
    this.hands(0.25, 0.3, 1, 0);
  }
  /** Over the top of a screen, with both hands on it. `joy` 0 to 1, and then they go up. */
  behold(t: number, joy: number): void {
    this.squat(0.04 + 0.05 * joy * Math.abs(Math.sin(t * 7)), 0.1);
    this.chest.rotation.set(-0.34 + 0.24 * joy, 0, 0.05 * Math.sin(t * 6) * joy);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.75 - 0.5 * joy, 0, s * (0.35 + 1.95 * joy + 0.2 * joy * Math.sin(t * 13))); a.low.rotation.set(0.55, 0, -s * 0.35 * (1 - joy)); });
    this.head.rotation.set(0.1 + 0.12 * joy, 0.05 * Math.sin(t * 1.7), 0.08 * Math.sin(t * 2.3));
    this.hands(0.7 * (1 - joy), 0.7 * (1 - joy), 1 - joy);
  }

  /** After another pose: the upper body bent this much further, back or ahead, and to the side. */
  bow(ahead: number, side: number): void { this.chest.rotation.x += ahead; this.chest.rotation.z += side; }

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
    this.rest();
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
    this.hands(0.1);
  }
  /** Winding up for it. `k` is how far down, `shake` how much the legs have had enough. */
  windUp(k: number, shake: number, t: number): void {
    const r = shake * 0.02 * Math.sin(t * 83);
    this.squat(0.02 + 0.52 * k, 0.12 + 0.26 * k);
    this.hips.position.x = r;
    this.chest.rotation.set(-0.08 - 0.75 * k, 0, r * 2);
    this.reach(-0.15 - 1.05 * k, 0.2 + 0.12 * k, 0.15);
    this.head.rotation.set(0.05 + 0.62 * k, r * 6, 0);
    this.hands(0.6 + 0.8 * k);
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
    this.hands(0.2); this.feet(0.5 + 0.5 * drop);
  }
  /** Something that is worn on the back, and goes wherever the back goes. The shoulders are at 0.4. */
  strap(pack: T.Object3D): void { this.chest.add(pack); }
  /** Hanging from a pack that flies: the legs trail behind the way they go (`side`, `up`, in meters a second) and do not know what to do. Arms come after this, with `clasp` or `touch`. */
  hover(t: number, side: number, up: number): void {
    this.squat(0, 0.08);
    this.legs.forEach((l, i) => { const k = Math.sin(t * 2.1 + i * 2.2), s = i ? 1 : -1; l.top.rotation.set(0.24 + 0.1 * k + 0.05 * up, 0, s * 0.07 - Math.max(-0.4, Math.min(0.4, side * 0.075))); l.low.rotation.set(-0.5 - 0.16 * k - 0.1 * Math.max(-2, Math.min(3, up)), 0, 0); });
    this.chest.rotation.set(-0.05, 0, 0.02 * Math.sin(t * 1.7)); this.head.rotation.set(0.28, 0, 0); this.feet(0.25);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.3, 0, (i ? 1 : -1) * 0.3); a.low.rotation.set(0.5, 0, 0); });
  }
  /** Up against a window, to see better. `k` 0 to 1 is how near the nose is. The hands come after this, with `touch`. */
  peer(k: number, t: number): void {
    this.squat(0.02 + 0.02 * Math.sin(t * 3) * k, 0.12); this.chest.rotation.set(-0.16 * k, 0, 0.03 * Math.sin(t * 2.2)); this.head.rotation.set(0.14 * k, 0.1 * Math.sin(t * 1.9) * k, 0); this.hands(0.05);
  }
  /** From a bar, by both hands, which are at `HANG` over the feet. */
  dangle(t: number): void {
    this.squat(0, 0.03);
    this.legs.forEach((l, i) => { const kick = Math.sin(t * 7 + i * Math.PI); l.top.rotation.x = 0.22 + 0.32 * kick; l.low.rotation.x = -0.45 + 0.3 * kick; });
    this.chest.rotation.set(0, Math.sin(t * 3.1) * 0.08, 0);
    this.reach(0, 2.98, 0.05);
    this.head.rotation.set(-0.3, Math.sin(t * 2.3) * 0.25, 0);
    this.hands(1.4, 1.4, 1); this.feet(0.35);
  }
  /** Out of the way of something that comes around at the height of the chest. `k` 0 to 1 is how far down, with the hands on the cap. */
  duck(k: number, t: number): void {
    this.squat(0.03 + 0.54 * k, 0.1 + 0.14 * k);
    this.chest.rotation.set(-0.08 - 0.72 * k, 0, 0.012 * k * Math.sin(t * 31));
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.12 + 1.95 * k, 0, s * (0.14 + 0.38 * k)); a.low.rotation.set(0.35 + 1.55 * k, 0, -s * 0.5 * k); });
    this.head.rotation.set(0.04 + 0.1 * k, 0, 0);
    this.hands(0.3, 0.3);
  }
  /** Folded over a bar that took him along: the bar is under the belly, `BELLY` over the feet of `body`, and the arms and legs hang on both sides. `k` 0 to 1 is how fast it goes. */
  drape(k: number, t: number): void {
    this.hips.position.set(0, 0.9, 0); this.hips.rotation.set(-0.5, 0, 0);
    this.legs.forEach((l, i) => { const s = i ? 1 : -1, kick = Math.sin(t * 17 + i * 2.6); l.top.rotation.set(0.5 + 0.38 * kick, 0, s * (0.16 + 0.2 * k)); l.low.rotation.set(-0.55 - 0.4 * Math.cos(t * 17 + i * 2.6), 0, 0); });
    this.chest.rotation.set(-1.3, 0, 0.05 * Math.sin(t * 9));
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(1.65 + 0.45 * Math.sin(t * 15 + i * 2.2), 0, s * (0.45 + 0.35 * k)); a.low.rotation.set(0.45, 0, 0); });
    this.head.rotation.set(0.95, 0.15 * Math.sin(t * 6), 0);
    this.hands(0.12); this.feet(0.2);
  }
  /** Hand over hand, down a rope or a belt. `phase` is in half turns, and `k` how hard. */
  haul(phase: number, k: number): void {
    const p = phase * Math.PI;
    this.squat(0.02 + 0.09 * k * (0.5 + 0.5 * Math.sin(p * 2)), 0.14);
    this.chest.rotation.set(0.02 - 0.12 * k, 0.12 * k * Math.sin(p), 0);
    this.arms.forEach((a, i) => { const up = 0.5 + 0.5 * Math.sin(p + i * Math.PI); a.top.rotation.set(1.15 + 1.5 * up, 0, (i ? 1 : -1) * -0.12); a.low.rotation.set(1.05 - 0.75 * up, 0, 0); });
    this.head.rotation.set(0.12, 0, 0);
    this.hands(1.4, 1.4, 0.4);
  }
  /** With the back against something that will surely stay shut now, and the arms crossed. */
  smug(t: number): void {
    this.squat(0.05, 0.1);
    this.legs.forEach((l, i) => { l.top.rotation.x += 0.2 + 0.08 * i; });
    this.chest.rotation.set(0.14 + 0.015 * Math.sin(t * 2), 0, 0);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.62, 0, s * -0.12); a.low.rotation.set(1.35 + 0.1 * i, 0, s * -1.05); });
    this.head.rotation.set(0.02 + 0.05 * Math.sin(t * 2.6), 0.2 * Math.sin(t * 0.9), 0);
    this.hands(0.5); this.feet(1);
  }
  /** One hand on the nose, the other one waving it away. `bad` is how bad it is, 0 to 1. */
  gag(t: number, bad: number): void {
    this.squat(0.02 + 0.05 * bad, 0.1);
    this.chest.rotation.set(-0.05 - 0.2 * bad + 0.03 * Math.sin(t * 2), -0.1, 0.04 * Math.sin(t * 1.3));
    this.arms[1].top.rotation.set(0.95 + 0.1 * bad, 0, -0.32); this.arms[1].low.rotation.set(1.95, 0, -0.35);
    this.arms[0].top.rotation.set(0.35 + 0.85 * bad, 0, -0.25 - 0.3 * bad); this.arms[0].low.rotation.set(0.5 + 0.9 * bad, 0, 0.6 * bad * Math.sin(t * 13));
    this.head.rotation.set(-0.05 + 0.12 * bad, 0.25 * bad * Math.sin(t * 3), 0.05 * Math.sin(t * 1.7));
    this.hands(0.1, 0.9);
  }
  /** On a seat that hangs from a rail, with a crate on the knees. `tip` 0 to 1 empties it to the front, and `swing` is how far the legs are behind. */
  crate(tip: number, swing: number, t: number): void {
    this.hips.position.set(0, 0, 0); this.hips.rotation.set(0, 0, 0);
    this.legs.forEach((l, i) => { const s = i ? 1 : -1; l.top.rotation.set(1.3 + 0.04 * Math.sin(t * 1.9 + i), 0, s * 0.2 + swing * 0.12); l.low.rotation.set(-1.3 - 0.1 * Math.sin(t * 2.3 + i * 2), 0, swing * 0.7); });
    this.chest.rotation.set(-0.12 - 0.22 * tip, 0, -swing * 0.2);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.62 + 0.42 * tip, 0, s * 0.16); a.low.rotation.set(1.02 - 0.42 * tip, 0, -s * 0.12); });
    this.head.rotation.set(0.06 - 0.1 * tip, 0.05 * Math.sin(t * 1.3), swing * 0.15);
    this.hands(1.1, 1.1, 0.4); this.feet(0.4);
  }
  /** Both arms around something as tall as they are. `work` 0 to 1 is how heavy it is, and `lean` which way it wants to go. */
  hug(lean: number, work: number, t: number): void {
    this.squat(0.03 + 0.05 * work, 0.2);
    const j = 0.02 * work * Math.sin(t * 23);
    this.chest.rotation.set(-0.17 + j, 0, -lean * 0.8);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(0.78 + j, 0, s * 0.42); a.low.rotation.set(0.42, 0, -s * 0.98); });
    this.head.rotation.set(0.12, 0.1 * Math.sin(t * 1.1), -lean * 1.4);
    this.hands(0.6, 0.6, 0.2);
  }
  /** Both feet have just left the floor, in front. `k` 0 to 1 is how far that is. `body` leans back for it. */
  slips(k: number, t: number): void {
    this.hips.position.set(0, 0.9, 0); this.hips.rotation.set(0, 0, 0);
    this.legs.forEach((l, i) => { const s = i ? 1 : -1; l.top.rotation.set((i ? 1.75 : 1.15) * k, 0, s * 0.3); l.low.rotation.set((i ? -0.25 : -0.9) * k, 0, 0); });
    this.chest.rotation.set(0.35 * k, 0, 0.12 * k);
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; a.top.rotation.set(1.1 + 0.5 * Math.sin(t * 24 + i * 2.4), 0, s * (0.9 + 0.35 * Math.cos(t * 24 + i * 2.4))); a.low.rotation.set(0.5, 0, 0); });
    this.head.rotation.set(-0.45 * k, 0, 0.1); this.hands(0.1); this.feet(0.1);
  }
  /** Sat down harder than planned: legs out in front, one hand on the head. The floor is at the feet of `body`. */
  pratfall(t: number): void {
    this.hips.position.set(0, 0.11, 0); this.hips.rotation.set(0.12, 0, 0);
    this.legs.forEach((l, i) => { const s = i ? 1 : -1; l.top.rotation.set(1.42, 0, s * 0.34); l.low.rotation.set(-0.12 - 0.1 * i, 0, 0); });
    this.chest.rotation.set(-0.12, 0, 0.07 * Math.sin(t * 2.6));
    this.arms.forEach((a, i) => { const s = i ? 1 : -1; if (i) { a.top.rotation.set(1.5, 0, 0.55); a.low.rotation.set(2.05, 0, -0.35); } else { a.top.rotation.set(-0.45, 0, s * 0.42); a.low.rotation.set(0.15, 0, 0); } });
    this.head.rotation.set(0.05 + 0.08 * Math.sin(t * 3.4), 0.25 * Math.sin(t * 2.6), 0.16 * Math.sin(t * 3.4 + 1));
    this.hands(0.3, 0.8); this.feet(0.15);
  }
  /** Flat out through the air, one fist ahead and the other arm at the side. `body` has to be laid forward for it. `wild` 0 to 1 is how far that is from going well. */
  soar(t: number, wild: number): void {
    const q = (f: number, i: number) => Math.sin(t * f + i * 2.3);
    this.hips.position.set(0, 0.9, 0); this.hips.rotation.set(0, 0, 0);
    this.legs.forEach((l, i) => { const s = i ? 1 : -1; l.top.rotation.set(-0.1 + 0.05 * q(5, i) + wild * (0.4 + 0.55 * q(15, i)), 0, s * (0.04 + 0.2 * wild)); l.low.rotation.set(-0.16 - 0.1 * i - wild * (0.5 + 0.4 * q(13, i + 1)), 0, 0); });
    this.chest.rotation.set(0.16 - 0.1 * wild, 0, 0.1 * wild * q(9, 0));
    this.arms.forEach((a, i) => { const s = i ? 1 : -1, calm = i ? 2.75 : -0.12; a.top.rotation.set(calm * (1 - wild) + wild * (1.3 + 0.9 * q(17, i)), 0, s * (i ? -0.12 * (1 - wild) : 0.16) + s * wild * (0.9 + 0.5 * q(14, i + 2))); a.low.rotation.set(0.12 + 0.5 * wild, 0, 0); });
    this.head.rotation.set(0.95 - 0.55 * wild, 0.25 * wild * q(7, 1), 0);
    this.hands(0.3 * (1 - wild) + 0.1, 1.5 * (1 - wild) + 0.1);
    this.legs.forEach((l) => l.foot.rotation.set(-0.7 * (1 - wild), 0, 0));
  }
  /** On the way down with something that was supposed to go alone. */
  flail(t: number): void {
    this.squat(0.12, 0.3);
    this.chest.rotation.set(0, Math.sin(t * 9) * 0.2, 0);
    this.arms.forEach((a, i) => { a.top.rotation.set(0.2, 0, (i ? 1 : -1) * (2.3 + 0.5 * Math.sin(t * 21 + i * 2))); a.low.rotation.set(0.5, 0, 0); });
    this.head.rotation.set(0.42, Math.sin(t * 9) * 0.25, 0);
    this.hands(0.15);
  }
}
/** Where everything on the bicycle is that somebody has to reach, for a rider who faces -z. */
export const BIKE = { hips: [0.99, 0.13], crank: [0.36, -0.09], arm: 0.165, bar: [1.2, -0.43], wide: 0.23 } as const; // [up, back]
/** How far over the feet of somebody folded over a bar that bar is, its top side. */
export const BELLY = 0.96;
/** How far over a hanging person's soles the bar is. */
export const HANG = 1.98;

/** A face for someone you see from close by: it goes on `head`. The mouth can open and the brows can move, and they blink. */
export class Face {
  readonly group = new T.Group();
  private mesh: T.SkinnedMesh;
  private shut = 0; private lifted = 0;
  constructor(hair: number, moustache = true, skin = 1, /** How big a mouth. */ private wide = 1, /** Which head: one for each skin, and then three old ones. */ who = skin) {
    const m = (this.mesh = new T.SkinnedMesh(headShape(who, moustache, true), complexion())), beat = 3.1 + ((skin * 7 + (hair & 255)) % 17) * 0.13;
    m.userData = looks(SKIN[skin], hair, IRIS[who], who > 3 ? 0.35 : skin === 3 ? 0.25 : 0.65);
    m.onBeforeRender = () => { const t = (performance.now() / 1000 + beat) % beat; m.morphTargetInfluences![3] = Math.max(this.shut - this.lifted * (1 - this.shut), t < 0.16 ? Math.sin((t / 0.16) * Math.PI) : 0); };
    this.group.addEventListener('added', () => { const who = owners.get(this.group.parent!); if (who) { this.group.add(m); who.become(m); } });
  }
  /** Something thin over the whole face that moves along with it, in a material of its own. */
  mask(m: T.Material): T.SkinnedMesh { const q = new T.SkinnedMesh(this.mesh.geometry, m); q.morphTargetInfluences = this.mesh.morphTargetInfluences; q.bind(this.mesh.skeleton, NOWHERE); q.boundingSphere = q.geometry.boundingSphere; q.renderOrder = 1; q.userData.soot = 0; this.group.add(q); return q; }
  /** Another color of skin, for somebody who has been in the sun. */
  tan(from: T.Color, to: T.Color, k: number): void { (this.mesh.userData.skin as T.Color).copy(from).lerp(to, k); }
  /** Where the eyes point, in radians: to the side and up. */
  look(x: number, y: number, lifted = 0): this { this.lifted = lifted; (this.mesh.userData.gaze as T.Vector2).set(x, y); return this; }
  /** `open` is the mouth, `worry` -1 (determined) to 1 (alarmed), `shut` the eyes. */
  set(open: number, worry: number, shut = 0): void {
    const to = this.mesh.morphTargetInfluences!, grin = open * Math.max(0, -worry);
    to[0] = Math.min(1.5, open * this.wide); to[1] = Math.max(0, worry); to[2] = Math.max(0, -worry) * (1 - 0.6 * Math.min(1, open * 2)); to[4] = Math.min(1, grin * 1.4); this.shut = shut;
  }
}
