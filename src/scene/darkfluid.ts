import * as T from 'three/webgpu';
import { float, mix, normalView, positionLocal, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { ORANGE, RED } from '../game/fluid';
import { patches } from './gear';

// Dark fluid: black in the middle, and light only where it bends around the edge. Purple is fine, orange is not, and red is too late.

type Num = T.UniformNode<'float', number>;
const ball = new T.SphereGeometry(1, 48, 32), card = new T.PlaneGeometry(2, 2);

/** The color of it at this mood: the edge, and what is just inside. */
function moods(mad: Num) {
  const warm = smoothstep(ORANGE - 0.06, ORANGE + 0.08, mad), hot = smoothstep(RED - 0.06, RED + 0.08, mad);
  return { edge: mix(mix(vec3(0.5, 0.16, 2.6), vec3(3.2, 0.95, 0.08), warm), vec3(4.2, 0.1, 0.06), hot), inside: mix(mix(vec3(0.62, 0.06, 1.5), vec3(1.7, 0.34, 0.05), warm), vec3(2, 0.03, 0.07), hot) };
}
const ORANGE_LAMP = new T.Color(0xff8a20), RED_LAMP = new T.Color(0xff2014);
/** The same for lamps. */
export const glowOf = (mad: number, to: T.Color): T.Color => to.setHex(0x8a3cff).lerp(ORANGE_LAMP, T.MathUtils.smoothstep(mad, ORANGE - 0.06, ORANGE + 0.08)).lerp(RED_LAMP, T.MathUtils.smoothstep(mad, RED - 0.06, RED + 0.08));

/** One body of it, any size: a drop, what is in the ring, or a hole in the room. */
export class DarkFluid {
  readonly group = new T.Group();
  private mad: Num = uniform(0);
  private age: Num = uniform(0);
  private jig: Num = uniform(0);
  private shine: Num = uniform(1);
  private twist: Num = uniform(0);
  private pull = uniform(new T.Vector3());
  constructor(order = 6) {
    const { mad, age, jig, pull, shine, twist } = this, m = new T.MeshBasicNodeMaterial({ fog: false }), p = positionLocal;
    // It hangs behind the way it is pulled, and never holds quite still.
    const far = pull.length().max(0.0001), way = pull.div(far), along = p.dot(way), side = p.sub(way.mul(along));
    const wave = p.x.mul(4.2).add(age.mul(9)).sin().add(p.y.mul(5.1).sub(age.mul(11)).sin()).add(p.z.mul(4.6).add(p.x.mul(2)).add(age.mul(7)).sin()).mul(jig).mul(0.055);
    m.positionNode = side.mul(far.mul(0.34).oneMinus()).add(way.mul(along.mul(far.mul(along.mul(0.35).add(0.75)).add(1)))).mul(wave.add(1));
    const { edge, inside } = moods(mad), lean = normalView.z.abs().oneMinus(), swirl = patches(vec2(p.x.mul(0.3).add(age.mul(0.05)), p.y.mul(0.3).sub(p.z.mul(0.2)).add(age.mul(0.09)))).mul(0.6).add(patches(vec2(p.y.mul(0.9).sub(age.mul(0.21)), p.x.mul(0.7).add(p.z.mul(0.6)))).mul(0.4));
    // A hole in the room turns, and takes the light down with it. A drop has more color in its body.
    const n = normalView, arms = n.y.atan(n.x).mul(3).add(lean.mul(9)).add(age.mul(14)).add(swirl.mul(5)).sin().mul(0.5).add(0.5).pow(3).mul(smoothstep(0.02, 0.6, lean)).mul(twist);
    m.colorNode = inside.mul(arms.mul(0.8).add(smoothstep(0.05, 0.75, lean.add(swirl.mul(0.3))).mul(twist.oneMinus()).mul(0.3))).add(vec3(0.006, 0.002, 0.014).add(inside.mul(smoothstep(0.34, 0.92, lean.add(swirl.sub(0.5).mul(0.42)))).mul(0.62)).add(edge.mul(smoothstep(0.72, 1, lean)).mul(0.95))).mul(shine);
    const mesh = new T.Mesh(ball, m); mesh.frustumCulled = false; mesh.renderOrder = order;
    const g = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), r = uv().sub(0.5).length().mul(2);
    g.colorNode = inside.mul(smoothstep(1, 0.3, r).pow(2.4)).mul(shine).mul(jig.mul(0.12).add(0.42)); g.opacityNode = float(1);
    const glow = new T.Mesh(card, g); glow.renderOrder = order - 1; glow.scale.setScalar(2.3);
    this.group.add(glow, mesh); this.group.visible = false;
  }
  /** `pull` is how it is stretched, 1 being twice as long, `jig` 0 to 1 how much it shivers, and `twist` 1 for a hole that turns. */
  set(x: number, y: number, z: number, r: number, mad: number, jig: number, t: number, pull?: T.Vector3, shine = 1, twist = 0): void {
    this.group.visible = r > 0.002;
    this.group.position.set(x, y, z); this.group.scale.setScalar(Math.max(0.002, r));
    this.mad.value = mad; this.jig.value = jig; this.age.value = t; this.shine.value = shine; this.twist.value = twist;
    if (pull) this.pull.value.copy(pull); else this.pull.value.set(0, 0, 0);
  }
  hide(): void { this.group.visible = false; }
}

/** A hole that opens, swallows somebody and shuts: how big it is, `s` seconds after it opened. */
export const gulp = (s: number, holds = 0.26): number => {
  if (s < 0) return 0;
  const out = 1 - Math.max(0, 1 - s / 0.13) ** 3, shut = Math.max(0, (s - 0.13 - holds) / 0.2);
  return shut >= 1 ? 0 : out * (1 + 0.05 * Math.sin(s * 40)) * (1 - shut ** 2.2);
};
