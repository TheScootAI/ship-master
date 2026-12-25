import * as T from 'three/webgpu';
import type { PodColor } from '../game/stratagems';

export interface PodMark { id: number; color: PodColor; x: number; /** 0 at the hatch, 1 on the ground. */ fall: number }

const PAINT: Record<PodColor, number> = { yellow: 0xffc93c, blue: 0x4fb4ff, green: 0x6fd65a };
const EYE = new T.Vector3(0, 2.05, 0);
const GLASS = 12; // how far the windows are from your seat
const NEAR = 15;
const PUFFS = 26;
const LANDING_SECONDS = 1.8;
/** Shrinks more than distance alone would, so it looms at the window and still reads on the ground. */
const sizeAt = (fall: number) => 0.7 + 1.2 * (1 - Math.max(0, Math.min(1, fall))) ** 2;

interface Pod { mark: PodMark; body: T.Group; heat: T.Sprite; flame: T.Sprite; puffs: T.Sprite[]; foot: T.Vector3; from: T.Vector3; to: T.Vector3; far: number }
interface Landing { age: number; flash: T.Sprite; ring: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>; dust: T.Sprite[]; dirs: number[] }

/** Supply pods: out of the hatch overhead, past the windows, down the beam, and onto the ground. */
export class Pods {
  readonly group = new T.Group();
  private pods = new Map<number, Pod>();
  private landings: Landing[] = [];

  constructor(private glow: T.Texture) {}

  /** Returns true when a new pod has just left the ship. */
  set(marks: PodMark[], footOf: (x: number) => T.Vector3): boolean {
    let launched = false;
    for (const [id, p] of this.pods) if (!marks.some((m) => m.id === id)) {
      // Gone near the end of its fall means it landed. Gone earlier means a new game.
      if (p.mark.fall > 0.9) this.land(p);
      this.discard(p.body, p.heat, p.flame, ...p.puffs);
      this.pods.delete(id);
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
    this.landings = this.landings.filter((l) => {
      l.age += dt;
      const t = l.age / LANDING_SECONDS;
      if (t >= 1) { this.discard(l.flash, l.ring, ...l.dust); return false; }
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
    p.heat.scale.setScalar(3.4 * size);
    p.heat.material.opacity = hot * 0.95;
    p.flame.position.copy(now).addScaledVector(way, -1.9 * size);
    p.flame.scale.setScalar(2.6 * size);
    p.flame.material.opacity = 0.9 * (1 - hot);
    p.puffs.forEach((s, i) => {
      const then = fall - (i + 1) * 0.013;
      s.visible = then > 0;
      if (!s.visible) return;
      const old = i / PUFFS;
      s.position.copy(this.at(p, then));
      s.scale.setScalar((0.75 + 1.1 * old) * sizeAt(then));
      s.material.opacity = (1 - old) ** 1.5 * (0.3 + 0.35 * hot);
      s.material.color.setHex(0x9db4b8).lerp(new T.Color(0xff7a30), hot * (1 - old));
    });
  }

  private make(mark: PodMark, foot: T.Vector3): Pod {
    const paint = PAINT[mark.color];
    const body = new T.Group();
    const steel = new T.MeshStandardMaterial({ color: 0x59646a, roughness: 0.45, metalness: 0.4, emissive: 0x232c30, fog: false });
    const color = new T.MeshStandardMaterial({ color: paint, roughness: 0.5, emissive: paint, emissiveIntensity: 0.55, fog: false });
    const part = (g: T.BufferGeometry, m: T.Material, y: number) => { const o = new T.Mesh(g, m); o.position.y = y; body.add(o); return o; };
    part(new T.CylinderGeometry(0.5, 0.5, 1.7, 8), steel, 0.25);
    part(new T.CylinderGeometry(0.5, 0.16, 0.75, 8), color, -0.97);
    part(new T.CylinderGeometry(0.53, 0.53, 0.3, 8), color, 0.55);
    part(new T.CylinderGeometry(0.3, 0.42, 0.3, 8), steel, 1.25);
    for (let i = 0; i < 4; i++) {
      const fin = part(new T.BoxGeometry(0.42, 0.75, 0.07), color, 1.0);
      fin.position.x = Math.cos((i * Math.PI) / 2) * 0.66;
      fin.position.z = Math.sin((i * Math.PI) / 2) * 0.66;
      fin.rotation.y = (-i * Math.PI) / 2;
    }
    const p: Pod = {
      mark, body, foot, far: EYE.z - foot.z - 0.5,
      heat: this.light(0xff9040), flame: this.light(0xffd9a0),
      puffs: Array.from({ length: PUFFS }, () => this.light(0x9db4b8)),
      to: foot.clone().sub(EYE).multiplyScalar(GLASS / (EYE.z - foot.z)).add(EYE), from: new T.Vector3(),
    };
    // Leaves on the same side of the big slanted strut as the beam it is heading for.
    const left = p.to.x < -0.45;
    p.from.set(left ? Math.min(-1.7, p.to.x * 0.4 - 1.2) : Math.max(2.9, p.to.x * 0.4 + 2), 5.7, 0);
    p.from.z = p.to.z = -GLASS;
    this.group.add(...p.puffs, body, p.flame, p.heat);
    return p;
  }

  private land(p: Pod): void {
    const flash = this.light(0xffe2b0);
    const ring = new T.Mesh(new T.RingGeometry(0.82, 1, 40), new T.MeshBasicMaterial({ color: PAINT[p.mark.color], transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    const dust = Array.from({ length: 8 }, () => this.light(0xd9b98a));
    for (const o of [flash, ring, ...dust]) { o.position.copy(p.foot); o.position.z += 0.3; }
    this.group.add(ring, ...dust, flash);
    this.landings.push({ age: 0, flash, ring, dust, dirs: dust.map((_, i) => 0.25 + (i / 7) * (Math.PI - 0.5)) });
  }

  private light(color: number): T.Sprite {
    return new T.Sprite(new T.SpriteMaterial({ map: this.glow, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  }

  private discard(...things: T.Object3D[]): void {
    for (const thing of things) {
      this.group.remove(thing);
      thing.traverse((o) => {
        if (o instanceof T.Sprite) o.material.dispose(); // sprites share one geometry
        else if (o instanceof T.Mesh) { o.geometry.dispose(); (o.material as T.Material).dispose(); }
      });
    }
  }
}
