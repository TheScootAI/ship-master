import * as T from 'three/webgpu';
import { Fn, attribute, cameraViewMatrix, float, mix, positionGeometry, positionWorld, smoothstep, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { sunward } from './bots3d';
import { billow, mottle, smokeLight } from './daylight';
import { SUN } from './outlands';
import { Rng } from '../game/rng';

const PUFFS = 176;

/** One cloud right now: where its middle is on the ground, how wide it is, and how much of it is left, 0 to 1. */
export interface Cloud { at: T.Vector3; reach: number; left: number }
/** `tall` is how high it stands for its width, `thick` how little you can see through it. */
interface Kind { color: [number, number, number]; shade: [number, number, number]; tall: number; thick: number; each: number }
export const SMOKE_CLOUD: Kind = { color: [0.47, 0.465, 0.455], shade: [0.2, 0.225, 0.27], tall: 1.15, thick: 1, each: 22 };
export const GAS_CLOUD: Kind = { color: [0.3, 0.29, 0.06], shade: [0.05, 0.075, 0.018], tall: 0.62, thick: 0.42, each: 44 };

/**
 * Banks of smoke or gas that stand on the ground for a while. Each is a heap of soft balls,
 * lit like balls and torn by the same noise, and sorted from back to front so they add up to one body.
 */
export class Clouds {
  readonly mesh: T.InstancedMesh;
  private data: T.InstancedBufferAttribute; // for each puff: how thick, its own dice, the height of the ground, how much of the sun gets to it
  private color = uniform(new T.Vector3());
  private shade = uniform(new T.Vector3());
  private gas = uniform(0); // thin and streaky, or thick
  private kind = SMOKE_CLOUD;
  private seats: { x: number; y: number; z: number; size: number; dice: number; late: number }[] = [];

  constructor() {
    const plane = new T.PlaneGeometry(2, 2), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    this.data = new T.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
    this.data.setUsage(T.DynamicDrawUsage);
    plane.setAttribute('puff', this.data);
    m.fragmentNode = Fn(() => {
      const puff = attribute<'vec4'>('puff', 'vec4'), at = positionGeometry.xy, far = at.length();
      // Balls on balls, slowly turning over, each puff from its own corner of the picture, and a little soft noise so that it frays.
      const from = vec2(puff.y.mul(7.13), puff.y.mul(3.71)), roll = time.mul(0.011), gas = this.gas;
      const lump = texture(billow, uv().mul(0.6).add(from).add(vec2(roll, roll.negate()))), crumb = texture(billow, uv().mul(1.5).add(from.yx).sub(vec2(roll.mul(1.6), 0))), wisp = texture(mottle, uv().mul(0.75).add(from).add(vec2(0, roll.mul(2)))).r.sub(0.5);
      const out = lump.a.mul(0.45).add(lump.b.mul(0.35)).add(crumb.b.mul(0.2)).sub(0.5), edge = far.sub(out.mul(mix(0.95, 0.55, gas))).sub(wisp.mul(mix(1.1, 2.2, gas)));
      const body = smoothstep(mix(0.72, 0.8, gas), mix(0.38, 0.05, gas), edge).mul(smoothstep(1, 0.8, far));
      // Lit as the ball it stands for, pushed about by the lumps, and darker on the far side and at the foot of the whole heap.
      const n = vec3(at, float(1).sub(far.mul(far)).max(0.02).sqrt().mul(0.9)).add(vec3(lump.rg.sub(0.5).mul(3).add(crumb.rg.sub(0.5).mul(1.8)).mul(gas.mul(-0.55).add(1)), 0)).normalize();
      const sun = cameraViewMatrix.mul(vec4(sunward, 0)).xyz, top = n.dot(sun).mul(0.6).add(0.4).clamp(0, 1), high = positionWorld.y.sub(puff.z), deep = smoothstep(-0.35, 0.16, out).mul(0.5).add(0.5);
      const bright = top.mul(0.6).add(puff.w.mul(0.75)).sub(0.3).mul(deep).mul(smoothstep(-2, 5, high).mul(0.6).add(0.4)).clamp(0, 1);
      const color = mix(vec3(this.shade), vec3(this.color), bright).mul(smokeLight(bright.pow(1.3)));
      const low = smoothstep(0, 1.6, high); // no hard line where it meets the ground
      return vec4(color, body.mul(puff.x).mul(low).min(1));
    })();
    this.mesh = new T.InstancedMesh(plane, m, PUFFS);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 8; // over the marks on the ground, under the jet
    this.mesh.count = 0;
  }

  begin(kind: Kind, seed: number): void {
    const d = new Rng(seed ^ 991);
    this.kind = kind; this.gas.value = +(kind === GAS_CLOUD);
    this.color.value.set(...kind.color); this.shade.value.set(...kind.shade);
    this.mesh.visible = false;
    this.seats = Array.from({ length: PUFFS }, () => { // spread through a low dome, with the big ones low
      const a = d.next() * 6.283, out = Math.sqrt(d.next()), up = d.next() ** 1.3 * (1 - out * out * 0.7);
      return { x: Math.cos(a) * out * 0.72, z: Math.sin(a) * out * 0.72, y: up, size: 0.34 + 0.2 * d.next() - up * 0.07, dice: d.next(), late: d.next() };
    });
  }

  update(list: Cloud[], camera: T.Camera, t: number): void {
    const { kind, seats, mesh } = this, o = new T.Object3D(), all: { x: number; y: number; z: number; size: number; thick: number; dice: number; ground: number; out: number; far: number }[] = [];
    list.forEach((c, k) => {
      if (c.reach <= 0.2 || c.left <= 0) return;
      for (let i = 0; i < kind.each; i++) {
        const s = seats[(k * kind.each + i) % PUFFS], r = c.reach, churn = t * (0.25 + s.dice * 0.3) + s.dice * 6.28;
        const x = c.at.x + (s.x + 0.05 * Math.sin(churn)) * r, z = c.at.z + (s.z + 0.05 * Math.cos(churn * 0.8)) * r, y = c.at.y + s.y * r * kind.tall * 0.72 + r * s.size * 0.5 + 0.05 * r * Math.sin(churn * 0.7);
        all.push({ x, y, z, size: r * s.size * (1 + 0.25 * (1 - c.left)), thick: kind.thick * Math.max(0, Math.min(1, c.left * 1.7 - s.late * 0.7)), dice: s.dice, ground: c.at.y, out: Math.max(0, Math.min(1, 0.32 + s.y * 0.6 + (s.x * SUN.x + s.z * SUN.z) * 0.55)), far: (x - camera.position.x) ** 2 + (y - camera.position.y) ** 2 + (z - camera.position.z) ** 2 });
      }
    });
    all.sort((a, b) => b.far - a.far);
    mesh.count = Math.min(PUFFS, all.length);
    mesh.visible = mesh.count > 0;
    for (let i = 0; i < mesh.count; i++) {
      const p = all[i];
      o.position.set(p.x, p.y, p.z); o.quaternion.copy(camera.quaternion); o.scale.setScalar(p.size); o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      this.data.setXYZW(i, p.thick, p.dice, p.ground, p.out);
    }
    mesh.instanceMatrix.needsUpdate = this.data.needsUpdate = true;
  }
}
