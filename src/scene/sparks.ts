import * as T from 'three/webgpu';
import { Fn, instanceColor, smoothstep, uv, vec2 } from 'three/tsl';

// Light that has no body: streaks between two points and soft puffs, many in one draw. They always face the camera.

const m = new T.Matrix4(), along = new T.Vector3(), across = new T.Vector3(), out = new T.Vector3(), mid = new T.Vector3(), q = new T.Color();

class Lights {
  readonly mesh: T.InstancedMesh;
  private used = 0;
  constructor(private most: number, material: T.Material) {
    this.mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1), material, most);
    this.mesh.setColorAt(0, q.setRGB(0, 0, 0));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  /** Call before the first one of a frame. */
  clear(): void { this.used = 0; }
  protected put(r: number, g: number, b: number): void { if (this.used >= this.most) return; this.mesh.setMatrixAt(this.used, m); this.mesh.setColorAt(this.used++, q.setRGB(r, g, b)); }
  /** Call after the last one. */
  done(): void { this.mesh.count = Math.max(1, this.used); if (!this.used) { m.makeScale(0, 0, 0); this.mesh.setMatrixAt(0, m); } this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}
const light = () => new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide });

/** Thin lines of light. */
export class Streaks extends Lights {
  constructor(most: number) {
    const mat = light(), at = uv();
    mat.colorNode = Fn(() => instanceColor.mul(smoothstep(0.5, 0, at.y.sub(0.5).abs()).pow(1.6)).mul(smoothstep(0, 0.12, at.x)).mul(smoothstep(1, 0.88, at.x)))();
    super(most, mat);
  }
  add(a: T.Vector3, b: T.Vector3, wide: number, eye: T.Vector3, r: number, g: number, bl: number): void {
    along.subVectors(b, a); mid.addVectors(a, b).multiplyScalar(0.5); out.subVectors(eye, mid); across.crossVectors(out, along).normalize().multiplyScalar(wide); out.normalize();
    m.makeBasis(along, across, out).setPosition(mid);
    this.put(r, g, bl);
  }
}
/** Soft round ones: fire, gas and glow. */
export class Puffs extends Lights {
  constructor(most: number) {
    const mat = light();
    mat.colorNode = Fn(() => instanceColor.mul(smoothstep(0.5, 0, uv().sub(vec2(0.5)).length()).pow(1.5)))();
    super(most, mat);
  }
  add(p: T.Vector3, size: number, facing: T.Quaternion, r: number, g: number, b: number): void { m.compose(p, facing, out.set(size, size, 1)); this.put(r, g, b); }
}
