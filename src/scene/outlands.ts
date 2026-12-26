import * as T from 'three/webgpu';
import { Fn, float, max, mix, mx_noise_float, normalWorld, positionLocal, smoothstep, texture, time, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../game/rng';
import { bodyMaterial, sunward } from './bots3d';
import { paintGlow } from './displays';
import { noiseTexture, smooth } from './planet';

export const SIDE = 150; // meters of ground on the map itself
export const SUN = new T.Vector3(-0.66, 0.55, -0.5).normalize();
/** The road, by how far along it runs. It carries on past the edge of the map. */
export const roadX = (z: number) => 9 * Math.sin(z * 0.045 + 0.6) + 4 * Math.sin(z * 0.11);
const EDGE = SIDE / 2, FAR = 1500;
const TREES = 3400, WOODS = 640; // how many, and how far out they grow
const FIRES = 11;

/** Hills, woods, burning wrecks and mountains around the map. Only drawn when you fly over it. */
export class Outlands {
  readonly group = new T.Group();
  private noise = noiseTexture(41);
  private glow = new T.CanvasTexture(paintGlow());
  private columns: T.Mesh[] = [];
  private dark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x000000 }); // soft shadows

  constructor(gravel: T.Texture) {
    this.group.visible = false;
    const r = new Rng(23);
    this.dark.opacityNode = texture(this.glow, uv()).a.pow(0.7).mul(0.8);
    this.group.add(this.land(gravel), ...this.woods(r), ...this.rubble(r));
    this.fires(r);
  }

  /** Keeps the smoke turned to the camera. `at` is where it is, on this ground's own axes. */
  face(at: T.Vector3): void { for (const c of this.columns) c.rotation.y = Math.atan2(at.x - c.position.x, at.z - c.position.z); }

  heightAt(x: number, z: number): number {
    const out = Math.max(Math.abs(x), Math.abs(z)), far = Math.hypot(x, z), rise = smooth(EDGE, 170, out);
    const valley = smooth(5, 60, Math.abs(x - roadX(z))) * 0.8 + 0.2;
    const hills = (this.at(x * 0.42 + 90, z * 0.42 + 40) - 0.42) * 42 * valley + (this.at(x * 2.6, z * 2.6 + 9) - 0.5) * 3.4 * valley;
    const ridge = 1 - Math.abs(this.at(x * 0.17 + 20, z * 0.17 + 70) * 2 - 1); // sharp where the noise crosses its middle
    const gully = 1 - Math.abs(this.at(x * 0.5 + 60, z * 0.5 + 10) * 2 - 1);
    return hills * rise + smooth(640, 1200, far) * (12 + 150 * ridge ** 2.4 + 70 * gully ** 1.6 + 42 * (this.at(x * 0.7, z * 0.7) - 0.4));
  }

  private at(x: number, z: number): number {
    const N = 256, x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0;
    const q = (a: number, b: number) => this.noise[(b & (N - 1)) * N + (a & (N - 1))];
    return (q(x0, z0) * (1 - fx) + q(x0 + 1, z0) * fx) * (1 - fz) + (q(x0, z0 + 1) * (1 - fx) + q(x0 + 1, z0 + 1) * fx) * fz;
  }

  /** A sheet with a hole the size of the map in it. Its squares grow with distance. */
  private land(gravel: T.Texture): T.Mesh {
    const out: number[] = [];
    for (let x = EDGE, step = 5; x < FAR; x += step, step = Math.min(26, step * 1.08)) out.push(x);
    const line = [...out.map((v) => -v).reverse(), ...Array.from({ length: 14 }, (_, i) => -EDGE + ((i + 1) / 15) * SIDE), ...out], n = line.length;
    const spots = new Float32Array(n * n * 3), faces: number[] = [];
    line.forEach((z, j) => line.forEach((x, i) => spots.set([x, this.heightAt(x, z), z], (j * n + i) * 3)));
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      if (line[i] >= -EDGE && line[i + 1] <= EDGE && line[j] >= -EDGE && line[j + 1] <= EDGE) continue;
      const a = j * n + i;
      faces.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(spots, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    const m = new T.MeshBasicNodeMaterial();
    m.colorNode = Fn(() => { // the same ground as the map's, so the two meet without a line
      const at = positionLocal.xz, away = max(at.x.abs(), at.y.abs()), beyond = smoothstep(EDGE, EDGE + 50, away);
      const rough = texture(gravel, at.div(11)).r.mul(texture(gravel, at.div(29).add(0.37)).r).mul(3.6).pow(1.25);
      const wander = mx_noise_float(at.mul(0.6)).mul(0.5), road = at.y.mul(0.045).add(0.6).sin().mul(9).add(at.y.mul(0.11).sin().mul(4)).sub(at.x).abs().add(wander);
      const patches = mx_noise_float(at.mul(0.011)).mul(0.13).add(mx_noise_float(at.mul(0.047)).mul(0.08)).add(mx_noise_float(at.mul(0.17)).mul(0.05));
      const warm = mix(float(0.215), float(0.243), smoothstep(EDGE, EDGE + 200, away)).add(patches.mul(beyond)).add(float(1).sub(smoothstep(2.2, 3.4, road)).mul(0.133)).sub(road.sub(1.1).div(0.3).pow(2).negate().exp().mul(0.08)).max(0.05);
      const grit = mix(rough.mul(0.3).add(0.72), rough, smoothstep(2, 4, road));
      const sun = normalWorld.dot(sunward).sub(0.36).mul(2.1).add(0.42).clamp(0.06, 2);
      const snow = smoothstep(60, 150, positionLocal.y).mul(0.1);
      return vec3(warm.pow(2).add(snow).mul(sun).mul(grit).mul(1.05));
    })();
    const mesh = new T.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Pines in clumps, each with the long shadow of a low sun. */
  private woods(r: Rng): T.Object3D[] {
    // A tier of drooping branches: a cone whose hem goes in and out.
    const tier = (wide: number, tall: number, y: number, turn: number) => {
      const g = new T.ConeGeometry(wide, tall, 12, 1, true), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { const k = (i % 13) % 2 ? 0.42 : 1; p.setXYZ(i, p.getX(i) * k, p.getY(i) + (1 - k) * tall * 0.55, p.getZ(i) * k); }
      return g.rotateY(turn).translate(0, y, 0);
    };
    const tree = mergeGeometries([tier(1.75, 2.1, 1.7, 0), tier(1.45, 2, 2.8, 0.4), tier(1.1, 1.9, 3.9, 0.9), tier(0.7, 1.9, 5, 0.2)])!, p = tree.attributes.position;
    tree.computeVertexNormals();
    tree.setAttribute('temp', new T.BufferAttribute(Float32Array.from({ length: p.count }, (_, i) => 0.5 + 0.17 * p.getY(i)), 1));
    const trees = new T.InstancedMesh(tree, bodyMaterial(), TREES);
    const shadows = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.42, 0, 0), this.dark, TREES);
    const o = new T.Object3D(), c = new T.Color(), turn = Math.atan2(SUN.z, -SUN.x);
    for (let i = 0; i < TREES;) {
      const a = r.next() * 6.283, d = EDGE + 8 + (WOODS - EDGE) * Math.sqrt(r.next()), x = Math.cos(a) * d, z = Math.sin(a) * d;
      const thick = smooth(0.5, 0.6, this.at(x * 0.9 + 33, z * 0.9 + 120));
      if (Math.max(Math.abs(x), Math.abs(z)) < EDGE + 4 || Math.abs(x - roadX(z)) < 7 || r.next() > thick + 0.015) continue;
      const q = 0.8 + r.next() * 0.65, y = this.heightAt(x, z);
      o.position.set(x, y - 0.5, z); o.rotation.set(0, r.next() * 6, 0); o.scale.set(q, q * (0.85 + r.next() * 0.5), q); o.updateMatrix();
      trees.setMatrixAt(i, o.matrix); trees.setColorAt(i, c.setScalar(0.07 + r.next() * 0.06));
      o.position.y = y + 0.6; o.rotation.set(0, turn, 0); o.scale.set(9.5 * q, 1, 3.8 * q); o.updateMatrix();
      shadows.setMatrixAt(i, o.matrix);
      i++;
    }
    trees.frustumCulled = shadows.frustumCulled = false;
    return [shadows, trees];
  }

  /** Stones and scrub, thick by the map and thinning out, so nobody can see where the map stops. */
  private rubble(r: Rng): T.Object3D[] {
    const stone = new T.IcosahedronGeometry(1, 1), p = stone.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.3 * Math.sin(p.getX(i) * 7 + p.getY(i) * 5 + p.getZ(i) * 9); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k); }
    stone.computeVertexNormals();
    const dark = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.3, 0, 0), this.dark, 420), turn = Math.atan2(SUN.z, -SUN.x);
    dark.frustumCulled = false;
    const things = ([[stone, 420, 0.05, 0.4, 1.9], [new T.ConeGeometry(0.45, 0.9, 5), 900, 0.1, 0.4, 1]] as const).map(([g, many, shade, small, more]) => {
      g.setAttribute('temp', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
      const mesh = new T.InstancedMesh(g, bodyMaterial(), many), o = new T.Object3D(), c = new T.Color();
      for (let i = 0; i < many;) {
        const spread = EDGE + 190 * r.next() ** 1.7, x = (r.next() * 2 - 1) * spread, z = (r.next() * 2 - 1) * spread;
        if (Math.max(Math.abs(x), Math.abs(z)) < EDGE - 2 || Math.abs(x - roadX(z)) < 4) continue;
        const q = small + r.next() ** 3 * more;
        o.position.set(x, this.heightAt(x, z) + q * 0.15, z); o.rotation.set(r.next() * 0.4, r.next() * 6, r.next() * 0.4); o.scale.set(q * (0.8 + r.next() * 0.7), q, q); o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.setScalar(shade * (0.8 + r.next() * 0.9)));
        if (g === stone) { o.position.y += 0.35; o.rotation.set(0, turn, 0); o.scale.set(q * 5.5, 1, q * 3.6); o.updateMatrix(); dark.setMatrixAt(i, o.matrix); }
        i++;
      }
      mesh.frustumCulled = false;
      return mesh;
    });
    return [dark, ...things];
  }

  /** The war goes on elsewhere: wrecks on fire, with smoke you can see from far off. */
  private fires(r: Rng): void {
    const adding = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide } as const;
    const smoke = new T.MeshBasicNodeMaterial(adding);
    smoke.colorNode = Fn(() => {
      const up = uv().y, lean = up.mul(up).mul(0.3), across = uv().x.sub(0.28).sub(lean).abs().div(up.mul(0.17).add(0.035));
      const torn = mx_noise_float(vec2(uv().x.mul(9), up.mul(9).sub(time.mul(0.35)))).mul(0.5).add(mx_noise_float(vec2(uv().x.mul(24), up.mul(22).sub(time.mul(0.6)))).mul(0.3)).add(0.62);
      const body = float(1).sub(smoothstep(0.1, 1, across)).mul(torn).mul(float(1).sub(up).pow(1.3)).max(0);
      const lick = mx_noise_float(vec2(uv().x.mul(40), up.mul(30).sub(time.mul(2.6)))).mul(0.035);
      const base = float(1).sub(smoothstep(0.15, 1, uv().x.sub(0.28).div(0.036).pow(2).add(up.sub(0.028).add(lick).div(0.05).pow(2)))).mul(smoothstep(0, 0.012, up));
      return vec3(0.1, 0.092, 0.088).mul(body).add(vec3(2.2, 0.62, 0.12).mul(base).mul(time.mul(9).add(positionLocal.x).sin().mul(0.12).add(0.9)));
    })();
    const ember = new T.MeshBasicNodeMaterial({ ...adding, depthTest: false });
    ember.colorNode = vec3(0.75, 0.2, 0.05).mul(texture(this.glow, uv()).a.pow(1.6));
    for (let i = 0; i < FIRES; i++) {
      const a = ((i + r.next() * 0.7) / FIRES) * 6.283, d = 130 + r.next() * 420, x = Math.cos(a) * d, z = Math.sin(a) * d, tall = 55 + r.next() * 70;
      const m = new T.Mesh(new T.PlaneGeometry(tall * 0.8, tall).translate(tall * 0.8 * 0.22, tall / 2, 0), smoke);
      m.position.set(x, this.heightAt(x, z) - 0.5, z);
      m.frustumCulled = false; m.renderOrder = 2;
      this.columns.push(m);
      const glow = new T.Mesh(new T.PlaneGeometry(tall * 0.3, tall * 0.3).rotateX(-Math.PI / 2), ember);
      glow.position.copy(m.position).y += 1.4;
      glow.frustumCulled = false; glow.renderOrder = 1;
      this.group.add(glow);
      this.group.add(m);
    }
  }
}
