import * as T from 'three/webgpu';
import { Fn, float, mix, normalWorld, smoothstep, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SQUAD } from '../game/config';
import type { Call, FrankRun } from '../game/frank';
import { reflections } from './contact';
import { churn, noise } from './daylight';
import { smooth } from './planet';
import { DIVERS } from './skies';
import { SUITS, chestOf, helmetOf, shawl } from './wardrobe';

/** Capes, in the order of the squad. */
const CAPES = [...DIVERS, 0xe08a2c, 0xe35fa0];
const HEAD = 0;

interface Bust { body: T.Group; head: T.Group; brows: T.Group[]; /** How high the brows are when nothing is the matter. */ level: number }
const steel = new T.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.42, metalness: 0.45 }), dark = new T.MeshStandardMaterial({ color: 0x1c1f23, roughness: 0.7 }), gold = new T.MeshStandardMaterial({ color: 0xe0a91c, roughness: 0.45, metalness: 0.2 });
/** The sky and a fire, mirrored in the visor. */
const visor = new T.MeshBasicNodeMaterial();
visor.colorNode = Fn(() => { const n = normalWorld, up = n.y; return mix(mix(vec3(0.02, 0.025, 0.035), vec3(1.5, 0.55, 0.12), smoothstep(-0.55, 0.02, up)), mix(vec3(0.35, 0.55, 0.75), vec3(0.05, 0.1, 0.18), smoothstep(0.05, 0.6, up)), smoothstep(-0.02, 0.05, up)).mul(float(0.55).add(n.x.mul(-0.5).add(0.5).pow(3).mul(0.9))); })();

/** Head and shoulders of a diver, facing -z, with the middle of the helmet at zero. */
function bust(color: number): Bust {
  const body = new T.Group(), head = new T.Group(), own = new T.MeshStandardMaterial({ color, roughness: 0.6 }), cape = new T.MeshStandardMaterial({ color, roughness: 0.95, side: T.DoubleSide });
  const put = (to: T.Object3D, m: T.Material, g: T.BufferGeometry, x = 0, y = 0, z = 0) => { const q = new T.Mesh(g, m); q.position.set(x, y, z); to.add(q); return q; };
  const slab = (w: number, h: number, d: number, r = 0.012) => new RoundedBoxGeometry(w, h, d, 4, r), round = (r: number, h: number, r2 = r) => new T.CylinderGeometry(r, r2, h, 32).rotateZ(Math.PI / 2);
  // The dome, a visor set into it, and a jaw guard with a grille.
  put(head, steel, new T.SphereGeometry(0.135, 48, 32, 0, 6.2832, 0, 1.72).scale(0.98, 1.12, 1.08));
  put(head, dark, new T.CylinderGeometry(0.13, 0.112, 0.1, 40).scale(0.98, 1, 1.06), 0, -0.065, 0);
  put(head, visor, new T.SphereGeometry(0.134, 40, 20, Math.PI * 1.13, Math.PI * 0.74, 1.27, 0.5).scale(1.02, 1.05, 1.12), 0, -0.004, 0);
  put(head, dark, new T.TorusGeometry(0.139, 0.008, 10, 44, Math.PI * 0.8).rotateX(-Math.PI / 2).rotateY(0.1 * Math.PI).scale(1.01, 1, 1.1), 0, -0.037, 0);
  const jaw = put(head, steel, slab(0.15, 0.085, 0.09, 0.024), 0, -0.088, -0.092); jaw.rotation.x = 0.12;
  for (const x of [-0.03, -0.01, 0.01, 0.03]) put(head, dark, slab(0.009, 0.042, 0.012, 0.003), x, -0.09, -0.138);
  for (const s of [-1, 1]) {
    put(head, gold, slab(0.012, 0.05, 0.02, 0.004), s * 0.062, -0.086, -0.128).rotation.z = s * 0.12;
    put(head, dark, round(0.047, 0.03, 0.05), s * 0.137, -0.03, 0.005); put(head, own, round(0.03, 0.036), s * 0.139, -0.03, 0.005); put(head, gold, round(0.01, 0.04), s * 0.14, -0.03, 0.005);
  }
  put(head, own, new T.TorusGeometry(0.1395, 0.0105, 10, 40, Math.PI * 0.62).scale(1, 1.1, 2).rotateY(Math.PI / 2).scale(1, 1, 1.05), 0, 0.004, 0).rotation.x = 0.35;
  put(head, dark, new T.CylinderGeometry(0.003, 0.004, 0.13, 8), 0.14, 0.075, 0.03); put(head, gold, new T.SphereGeometry(0.007, 12, 8), 0.14, 0.142, 0.03);
  // Two plates over the visor. You can tell a lot from how they are held.
  const brows = [-1, 1].map((s) => { const b = new T.Group(); put(b, steel, slab(0.086, 0.02, 0.03, 0.008), s * 0.04, 0, 0); put(b, gold, slab(0.05, 0.006, 0.006, 0.002), s * 0.043, 0.002, -0.0155); b.position.set(s * 0.006, 0.05, -0.136); b.rotation.y = -s * 0.36; head.add(b); return b; });
  // Neck, collar, shoulders and the cape.
  put(body, dark, new T.CylinderGeometry(0.075, 0.09, 0.14, 28), 0, -0.17, 0.01);
  put(body, steel, new T.TorusGeometry(0.105, 0.025, 14, 40).rotateX(Math.PI / 2).scale(1.1, 1, 1), 0, -0.2, 0.01);
  put(body, dark, slab(0.44, 0.3, 0.22, 0.07), 0, -0.37, 0.02); put(body, steel, slab(0.31, 0.24, 0.08, 0.03), 0, -0.37, -0.095);
  for (const s of [-1, 1]) {
    put(body, steel, new T.SphereGeometry(0.105, 30, 20, 0, 6.2832, 0, 1.9).scale(1.05, 0.95, 1.1), s * 0.255, -0.31, 0).rotation.z = -s * 0.25; put(body, own, new T.TorusGeometry(0.108, 0.008, 8, 40).rotateX(Math.PI / 2).scale(1.05, 1, 1.1), s * 0.262, -0.34, 0).rotation.z = -s * 0.25;
    put(body, gold, slab(0.05, 0.13, 0.012, 0.004), s * 0.085, -0.37, -0.138);
    const fold = put(body, cape, new T.CylinderGeometry(0.03, 0.045, 0.24, 16).rotateZ(Math.PI / 2 - s * 0.22), s * 0.15, -0.215, 0.075); fold.scale.z = 1.3;
  }
  body.add(head);
  return { body, head, brows, level: 0.052 };
}
/** Somebody with an outfit of their own, all of it. Nothing on such a helmet moves, so what tells you how it is going is two lids over the glass. */
function dressed(name: string, color: number): Bust {
  const body = new T.Group(), head = new T.Group(), one: Bust = { body, head, brows: [], level: 0.03 }, top = helmetOf(name), chest = new T.Group();
  chest.add(chestOf(name, true), shawl(color)); chest.rotation.y = Math.PI; chest.scale.setScalar(1.038); chest.position.y = -0.655; body.add(chest, head);
  top.rotation.y = Math.PI; top.scale.setScalar(1.1); top.position.y = -0.175; head.add(top);
  one.brows = [-1, 1].map((s) => { const b = new T.Group(), lid = new T.Mesh(new RoundedBoxGeometry(0.1, 0.03, 0.012, 2, 0.004), dark); lid.position.x = s * 0.048; b.add(lid); b.position.set(s * 0.002, 0.03, -0.147); b.rotation.y = -s * 0.3; head.add(b); return b; });
  return one;
}

/** A diver on a video call, from the middle of a battle: the helmet, right up against the camera. */
export class Caller {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(37, 0.86, 0.05, 20);
  /** 0 to 1 for how far the picture has opened. */
  open = 0;
  private divers = CAPES.map((c, i) => (SUITS[SQUAD[i]] ? dressed(SQUAD[i], c) : bust(c)));
  private flash = new T.PointLight(0xffa040, 0, 9, 1.2);
  private bang = uniform(0);

  constructor() {
    const { scene } = this;
    scene.environment = reflections(); scene.environmentIntensity = 0.75;
    const sun = new T.DirectionalLight(0xffd9a8, 3.6), rim = new T.DirectionalLight(0xff7a3c, 3.2);
    sun.position.set(-1.6, 1.5, -2.4); rim.position.set(2.4, 0.9, 1.6); this.flash.position.set(1.1, 0.6, 0.7);
    scene.add(new T.HemisphereLight(0xb9c6da, 0x5a3d24, 1.4), sun, rim, this.flash);
    for (const d of this.divers) scene.add(d.body);
    // Smoke, a hill, and something that is on fire.
    const m = new T.MeshBasicNodeMaterial({ depthWrite: false });
    m.colorNode = Fn(() => {
      const p = uv(), slow = time.mul(0.02), puffs = churn(p.mul(vec2(0.5, 0.42)).add(vec2(slow, slow.negate()))), hill = noise(vec2(p.x.mul(9), 3), 21).r.mul(0.16).add(0.4);
      const sky = mix(vec3(0.95, 0.5, 0.2), vec3(0.3, 0.33, 0.4), smoothstep(0.35, 0.95, p.y.add(puffs.mul(0.12)))).mul(float(1).sub(smoothstep(0.1, 0.7, puffs).mul(0.6)));
      const fire = smoothstep(0.3, 0, p.sub(vec2(0.3, 0.45)).mul(vec2(1.25, 1)).length()).pow(2);
      return mix(vec3(0.05, 0.035, 0.03), sky.mul(0.3), smoothstep(hill.sub(0.015), hill.add(0.015), p.y)).add(vec3(2.4, 0.9, 0.25).mul(fire).mul(this.bang.add(0.35)));
    })();
    const back = new T.Mesh(new T.PlaneGeometry(9, 8), m);
    back.position.set(0, HEAD + 0.2, 4); back.rotation.y = Math.PI; back.renderOrder = -1; scene.add(back);
  }

  /** The call that is on screen now: from the first ring until just after the diver has hung up. */
  static on(run: FrankRun): Call | null { return run.phase === 'fly' ? (run.calls.find((c) => run.time >= c.ringAt && run.time < c.offAt + 0.18) ?? null) : null; }

  showEverything(): void { this.divers.forEach((d) => { d.body.visible = true; }); this.open = 1; }

  update(run: FrankRun, still: boolean): void {
    const call = Caller.on(run), t = run.time;
    this.open = call ? (still ? 1 : smooth(0, 0.16, t - call.ringAt) * (1 - smooth(0, 0.16, t - call.offAt))) : 0;
    if (!call) return;
    const who = SQUAD.indexOf(call.diver), air = t - call.onAt, k = still ? 0.25 : 1;
    this.divers.forEach((d, i) => { d.body.visible = i === who; });
    const { body, head, brows, level } = this.divers[who];
    // Looking around for that shuttle, then at you, and then very close at you.
    const near = smooth(-0.15, 0.15, air), shocked = call.caught ? smooth(0.12, 0.35, air) : 0, fine = call.answered && !call.caught ? 1 : 0;
    const about = (1 - near) * Math.sin((t - call.ringAt) * 4.2 + who);
    head.rotation.set((1 - near) * 0.1 + fine * Math.sin(Math.max(0, air) * 9) * 0.13 * Math.exp(-Math.max(0, air) * 1.2), about * 0.65 * k + shocked * Math.sin(air * 15) * 0.2 * k, shocked * 0.12);
    // Worried while it rings; flat when all is well; and then this.
    const mood = (1 - near) * 0.24 - shocked * 0.4 - 0.05; brows.forEach((b, i) => { b.rotation.z = (i ? -1 : 1) * mood; b.position.y = level + (1 - near) * 0.012 - shocked * 0.012; });
    body.position.set(about * 0.03, Math.sin(t * 7) * 0.006 * k, -shocked * 0.2);
    const bang = Math.exp(-((t * 1.3 + who * 0.37) % 1) * 7);
    this.flash.intensity = bang * 6; this.bang.value = bang * k;
    const jolt = bang * 0.012 * k;
    this.camera.position.set(0.05 + Math.sin(t * 2.3) * 0.012 * k + Math.sin(t * 61) * jolt, HEAD - 0.01 + Math.sin(t * 3.1) * 0.01 * k + Math.sin(t * 53) * jolt, -0.86);
    this.camera.lookAt(0, HEAD - 0.062, 0);
    this.camera.rotateZ(0.05 + Math.sin(t * 1.7) * 0.03 * k);
  }
}
