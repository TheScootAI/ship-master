import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, mix, normalWorld, positionGeometry, positionWorld, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import type { PodColor } from '../game/stratagems';
import { podShape } from './hellpod';
import type { Skin } from './pelican';
import { plating } from './plating';

export interface PodMark { id: number; color: PodColor; x: number; /** 0 at the hatch, 1 on the ground. */ fall: number; /** Leaves right above where it lands, instead of from the hatch for supplies. */ straight?: boolean }

const PAINT: Record<PodColor, number> = { yellow: 0xffc93c, blue: 0x4fb4ff, green: 0x6fd65a };
const EYE = new T.Vector3(0, 2.05, 0);
const GLASS = 12; // how far the windows are from your seat
const NEAR = 15;
const PUFFS = 26;
const LANDING_SECONDS = 1.8;
/** Shrinks more than distance alone would, so it looms at the window and still reads on the ground. */
const sizeAt = (fall: number) => 0.7 + 1.2 * (1 - Math.max(0, Math.min(1, fall))) ** 2;

const HULL = new Map<PodColor, T.BufferGeometry>();
/** The same pod as the ones divers ride in, with stripes in the color of its call. */
function shape(color: PodColor): T.BufferGeometry {
  let g = HULL.get(color);
  if (!g) {
    const c = new T.Color(PAINT[color]), own: Skin = [c.r, c.g, c.b, 1.1], steel = podShape(own), s = steel.attributes.skin, y = steel.attributes.position;
    for (let i = 0; i < s.count; i++) if ((s.getX(i) - s.getZ(i) > 0.3 || (y.getY(i) > 2.4 && s.getX(i) > 0.12)) && s.getW(i) < 1) s.setXYZW(i, ...own); // what is yellow on theirs, and the rims of the hatch: the end that you see longest
    g = steel.translate(0, -1.25, 0).scale(1.08, 1.08, 1.08);
    HULL.set(color, g);
  }
  return g;
}
/** Steel in the light of the planet, with the sun from the upper left, and a nose that starts to glow. The bands shine a little by themselves, so that you know which pod it is. */
function steel(hot: T.UniformNode<'float', number>): T.MeshBasicNodeMaterial {
  const m = new T.MeshBasicNodeMaterial({ fog: false, transparent: true }); // drawn after its fire, which burns in front of the nose: from behind you see a dark pod in a halo
  m.fragmentNode = Fn(() => {
    const skin = attribute<'vec4'>('skin', 'vec4'), k = plating(1.5, 0, 0.5, 0.85), own = smoothstep(1.02, 1.08, skin.a).mul(smoothstep(1.3, 1.2, skin.a)), glow = smoothstep(1.4, 1.8, skin.a), eye = cameraPosition.sub(positionWorld).normalize(), n = k.normal;
    const sun = vec3(-0.52, 0.66, 0.54), lamp = vec3(2.5, 2.35, 2.1).mul(n.dot(sun).max(0)).add(vec3(0.12, 0.27, 0.29).mul(n.y.mul(-0.5).add(0.6))).add(vec3(0.05)), rim = normalWorld.dot(eye).abs().oneMinus().pow(3);
    const coat = mix(skin.rgb, skin.rgb.mul(0.5), own).mul(k.tone.mul(0.9).add(0.5)).mul(k.open.mul(0.6).add(0.4)), heat = smoothstep(0.5, -1.35, positionGeometry.y).pow(1.8).mul(hot);
    return vec4(mix(coat.mul(lamp).add(skin.rgb.mul(own).mul(0.3)).add(vec3(0.3, 0.42, 0.45).mul(rim).mul(0.5)), skin.rgb.mul(skin.a), glow).add(vec3(3.6, 1.3, 0.35).mul(heat)), 1);
  })();
  return m;
}

/** Light without a rim: it fades all the way out. */
const HALO = (() => { const n = 64, d = new Uint8Array(n * n * 4).fill(255), t = new T.DataTexture(d, n, n); for (let i = 0; i < n * n; i++) { const r = Math.min(1, Math.hypot((i % n) - 31.5, Math.floor(i / n) - 31.5) / 31.5), v = 255 * (1 - r) ** 2.4; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; } t.magFilter = T.LinearFilter; t.needsUpdate = true; return t; })();
interface Pod { mark: PodMark; body: T.Mesh; hot: T.UniformNode<'float', number>; heat: T.Sprite; flame: T.Sprite; puffs: T.InstancedMesh; foot: T.Vector3; from: T.Vector3; to: T.Vector3; far: number }
interface Landing { age: number; flash: T.Sprite; ring: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>; dust: T.Sprite[]; dirs: number[] }

/** Supply pods: out of the hatch overhead, past the windows, down the beam, and onto the ground. */
export class Pods {
  readonly group = new T.Group();
  private pods = new Map<number, Pod>();
  private landings: Landing[] = [];

  /** Those that are down stay for the next ones. A pod made anew needs its shaders made anew, and that stops the picture just when it leaves. */
  private spare: Pod[] = [];
  private spent: Landing[] = [];
  /** So the first ones are drawn too small to see while the bridge comes up. */
  private first = 3;

  constructor(private glow: T.Texture) {
    const mark: PodMark = { id: NaN, color: 'blue', x: 0.5, fall: 0.5 }, p = this.make(mark, new T.Vector3(0, 0, -40));
    for (const c of Object.keys(PAINT) as PodColor[]) shape(c);
    this.pose(p);
    this.spare.push(p);
    this.land(p);
    this.spent.push(this.landings.pop()!);
    for (const o of [...this.partsOf(p), ...this.traces(this.spent[0])]) { o.scale.setScalar(1e-4); o.position.set(0, 2, -10); o.frustumCulled = false; }
  }
  private partsOf(p: Pod): T.Object3D[] { return [p.puffs, p.body, p.flame, p.heat]; }
  private traces(l: Landing): T.Object3D[] { return [l.ring, ...l.dust, l.flash]; }

  /** Returns true when a new pod has just left the ship. */
  set(marks: PodMark[], footOf: (x: number) => T.Vector3): boolean {
    let launched = false;
    for (const [id, p] of this.pods) if (!marks.some((m) => m.id === id)) {
      // Gone near the end of its fall means it landed. Gone earlier means a new game.
      if (p.mark.fall > 0.9) this.land(p);
      for (const o of this.partsOf(p)) o.visible = false;
      this.spare.push(p); this.pods.delete(id);
    }
    for (const m of marks) {
      let p = this.pods.get(m.id);
      if (!p) { p = this.make(m, footOf(m.x)); this.pods.set(m.id, p); launched = true; }
      p.mark = m;
      this.pose(p);
    }
    return launched;
  }

  update(dt: number): void {
    if (this.first && !--this.first) for (const o of [...this.spare.flatMap((p) => this.partsOf(p)), ...this.spent.flatMap((l) => this.traces(l))]) o.visible = false;
    this.landings = this.landings.filter((l) => {
      l.age += dt;
      const t = l.age / LANDING_SECONDS;
      if (t >= 1) { for (const o of this.traces(l)) o.visible = false; this.spent.push(l); return false; }
      const fade = (1 - t) ** 2;
      l.flash.material.opacity = Math.exp(-l.age * 3.5);
      l.flash.scale.setScalar(9 + 8 * t);
      l.ring.material.opacity = fade * 0.9;
      l.ring.scale.set(0.4 + 6.5 * Math.sqrt(t), (0.4 + 6.5 * Math.sqrt(t)) * 0.26, 1);
      l.dust.forEach((d, i) => {
        const out = Math.sqrt(t) * 3.2;
        d.position.set(l.flash.position.x + Math.cos(l.dirs[i]) * out, l.flash.position.y + Math.sin(l.dirs[i]) * out * 0.8, l.flash.position.z);
        d.material.opacity = fade * 0.6;
        d.scale.setScalar(1.2 + 2.2 * t);
      });
      return true;
    });
  }

  private at(p: Pod, fall: number): T.Vector3 {
    // Travels across the glass at first quickly, then settles onto the beam while it drops away from you.
    const f = Math.max(0, Math.min(1, fall));
    const across = 1 - (1 - f) ** 2.2;
    const depth = NEAR + (p.far - NEAR) * f ** 1.5;
    return p.from.clone().lerp(p.to, across).sub(EYE).multiplyScalar(depth / GLASS).add(EYE);
  }

  private pose(p: Pod): void {
    const { fall } = p.mark;
    const now = this.at(p, fall), ahead = this.at(p, fall + 0.02), back = this.at(p, fall - 0.02);
    const size = sizeAt(fall);
    const way = ahead.sub(back).normalize();
    p.body.position.copy(now);
    p.body.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), way);
    p.body.rotateY(fall * 9);
    p.body.scale.setScalar(size);
    const hot = Math.max(0, Math.min(1, (fall - 0.3) / 0.25));
    p.heat.position.copy(now).addScaledVector(way, 0.7 * size);
    p.heat.position.z += 0.8;
    p.heat.scale.setScalar(5.2 * size);
    p.heat.material.opacity = hot;
    p.flame.position.copy(now).addScaledVector(way, -1.9 * size);
    p.flame.scale.setScalar(3.6 * size);
    p.flame.material.opacity = 0.5 * (1 - hot);
    p.hot.value = hot;
    const o = this.dummy, c = this.shade;
    for (let i = 0; i < PUFFS; i++) {
      const then = fall - (i + 1) * 0.013, old = i / PUFFS, size = then > 0 ? (1 + 1.4 * old) * sizeAt(then) : 0;
      o.position.copy(this.at(p, Math.max(0, then))); o.scale.setScalar(size); o.updateMatrix(); p.puffs.setMatrixAt(i, o.matrix);
      p.puffs.setColorAt(i, c.setHex(0x9db4b8).lerp(this.fire, hot * (1 - old)).multiplyScalar((1 - old) ** 1.5 * (0.3 + 0.35 * hot)));
    }
    p.puffs.instanceMatrix.needsUpdate = true; p.puffs.instanceColor!.needsUpdate = true;
  }
  private dummy = new T.Object3D(); private shade = new T.Color(); private fire = new T.Color(0xff7a30);
  /** Smoke and fire behind a pod: cards that face the seat, all of them in one go, added to what is behind them. */
  private smoke = new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  private card = new T.PlaneGeometry(1, 1);

  private make(mark: PodMark, foot: T.Vector3): Pod {
    const p = this.spare.pop() ?? this.build(mark.color);
    p.mark = mark; p.foot = foot; p.far = EYE.z - foot.z - 0.5; p.body.geometry = shape(mark.color);
    for (const o of this.partsOf(p)) o.visible = true;
    p.puffs.scale.setScalar(1); p.puffs.position.set(0, 0, 0);
    p.to.copy(foot).sub(EYE).multiplyScalar(GLASS / (EYE.z - foot.z)).add(EYE);
    // Leaves on the same side of the big slanted strut as the beam it is heading for.
    const left = p.to.x < -0.45;
    p.from.set(left ? Math.min(-1.7, p.to.x * 0.4 - 1.2) : Math.max(2.9, p.to.x * 0.4 + 2), 5.7, 0);
    if (mark.straight) p.from.x = p.to.x * 1.12; // a line that goes away from you leans in a little
    p.from.z = p.to.z = -GLASS;
    return p;
  }

  private build(color: PodColor): Pod {
    const hot = uniform(0), body = new T.Mesh(shape(color), steel(hot)), puffs = new T.InstancedMesh(this.card, this.smoke, PUFFS); this.smoke.map = HALO; puffs.frustumCulled = false;
    body.renderOrder = 1;
    const p = { mark: null!, body, hot, foot: null!, far: 0, heat: this.light(0xff9040, HALO), flame: this.light(0xffd9a0, HALO), puffs, to: new T.Vector3(), from: new T.Vector3() } as Pod;
    this.group.add(...this.partsOf(p));
    return p;
  }

  private land(p: Pod): void {
    const l = this.spent.pop() ?? this.burst();
    l.age = 0; l.ring.material.color.setHex(PAINT[p.mark.color]);
    for (const o of this.traces(l)) { o.visible = true; o.position.copy(p.foot); o.position.z += 0.3; }
    this.landings.push(l);
  }
  private burst(): Landing {
    const flash = this.light(0xffe2b0), dust = Array.from({ length: 8 }, () => this.light(0xd9b98a));
    const ring = new T.Mesh(new T.RingGeometry(0.82, 1, 40), new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    const l = { age: 0, flash, ring, dust, dirs: dust.map((_, i) => 0.25 + (i / 7) * (Math.PI - 0.5)) };
    this.group.add(...this.traces(l));
    return l;
  }

  private light(color: number, map = this.glow): T.Sprite {
    return new T.Sprite(new T.SpriteMaterial({ map, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  }
}
