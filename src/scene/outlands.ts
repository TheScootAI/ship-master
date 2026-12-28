import * as T from 'three/webgpu';
import { Fn, float, mix, smoothstep, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Rng } from '../game/rng';
import { churn, ground, scrub, smokeLight, stone, woods } from './daylight';
import { paintGlow } from './displays';
import { noiseTexture, smooth } from './planet';

export const SIDE = 150; // meters of ground on the map itself
export const SUN = new T.Vector3(-0.66, 0.55, -0.5).normalize();
/** The road, by how far along it runs. It carries on past the edge of the map. */
export const roadX = (z: number) => 9 * Math.sin(z * 0.045 + 0.6) + 4 * Math.sin(z * 0.11);
const EDGE = SIDE / 2, FAR = 2600;
const TREES = 4200, WOODS = 640; // how many, and how far out they grow
const PATCH = 110, NEAR = 230; // how big a patch of wood is, and how close it must be to be drawn in full
const FIRES = 11;

/** A pine of the kind that covers this planet, about seven meters tall. */
export function spruce(r: Rng): T.BufferGeometry {
  // Rings of drooping branches, each a folded leaf shape. Together they read as one ragged crown.
  const spots: number[] = [], facing: number[] = [], temp: number[] = [];
  for (let k = 0; k < 9; k++) for (let i = 0; i < 9; i++) {
    const long = (1.75 - k * 0.165) * (0.62 + r.next() * 0.5), y = 1.3 + k * 0.68 + r.next() * 0.45, a = ((i + k * 0.5 + r.next() * 0.5) / 9) * 6.283, c = Math.cos(a), s = Math.sin(a), droop = long * 0.62, wide = long * 0.3;
    const at = (out: number, side: number, down: number) => [c * out - s * side, y - down, s * out + c * side];
    const base = at(0, 0, -0.35), tip = at(long, 0, droop), left = at(long * 0.5, wide, droop * 0.62), right = at(long * 0.5, -wide, droop * 0.62);
    for (const v of [base, left, tip, base, tip, right]) {
      const out = Math.hypot(v[0], v[2]), n = new T.Vector3(v[0], 0.45 + out * 0.35, v[2]).normalize(); // lit as one soft shape and not as flat plates
      spots.push(...v); facing.push(n.x, n.y, n.z); temp.push(Math.min(1, 0.3 + 0.4 * out + 0.055 * v[1]));
    }
  }
  // The tip.
  const top = 1.3 + 8 * 0.68;
  for (let i = 0; i < 3; i++) for (const [q, y] of [[i + 1, top], [i, top], [0, top + 1.1]]) { const x = y > top ? 0 : Math.cos(q * 2.094) * 0.32, z = y > top ? 0 : Math.sin(q * 2.094) * 0.32; spots.push(x, y, z); facing.push(x * 2, 0.6, z * 2); temp.push(0.85); }
  const tree = new T.BufferGeometry();
  tree.setAttribute('position', new T.Float32BufferAttribute(spots, 3));
  tree.setAttribute('normal', new T.Float32BufferAttribute(facing, 3));
  tree.setAttribute('temp', new T.Float32BufferAttribute(temp, 1));
  return tree;
}

/** The same tree from so far off that only its outline shows. */
function distantSpruce(): T.BufferGeometry {
  const spots: number[] = [], facing: number[] = [], temp: number[] = [];
  for (let k = 0; k < 4; k++) for (let i = 0; i < 5; i++) {
    const wide = 1.5 - k * 0.32, low = 0.9 + k * 1.35, top = low + 2.5 - k * 0.12, point = (n: number) => [Math.cos(((n + k * 0.5) / 5) * 6.283) * wide, Math.sin(((n + k * 0.5) / 5) * 6.283) * wide];
    const [ax, az] = point(i), [bx, bz] = point(i + 1);
    for (const [x, y, z] of [[ax, low, az], [0, top, 0], [bx, low, bz]]) { const n = new T.Vector3(x || (ax + bx) / 2, 0.8, z || (az + bz) / 2).normalize(); spots.push(x, y, z); facing.push(n.x, n.y, n.z); temp.push(y === top ? 0.6 : 0.72); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(spots, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(facing, 3));
  g.setAttribute('temp', new T.Float32BufferAttribute(temp, 1));
  return g;
}

/** A low thorny bush: a ball with its surface pushed about. */
export function bush(): T.BufferGeometry {
  const g = new T.IcosahedronGeometry(0.62, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.78 + 0.34 * Math.sin(x * 13 + y * 7) * Math.sin(z * 11 + y * 5 + 1); p.setXYZ(i, x * k * 1.15, y * k * 0.75, z * k * 1.15); }
  g.computeVertexNormals();
  return g;
}

/** Hills, woods, burning wrecks and mountains around the map. Only drawn when you fly over it. */
export class Outlands {
  readonly group = new T.Group();
  private noise = noiseTexture(41);
  private glow = new T.CanvasTexture(paintGlow());
  private columns: T.Mesh[] = [];
  private patches: { x: number; z: number; close: T.Mesh; distant: T.Mesh }[] = [];
  private dark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x000000 }); // soft shadows

  constructor(gravel: T.Texture) {
    this.group.visible = false;
    const r = new Rng(23);
    this.dark.opacityNode = Fn(() => { // a long cone, starting at the foot of whatever throws it
      const along = uv().x, off = uv().y.sub(0.5).abs().mul(2), wide = along.oneMinus().mul(0.8).add(0.12);
      return float(1).sub(smoothstep(wide.mul(0.45), wide.add(0.12), off)).mul(smoothstep(0, 0.05, along)).mul(along.oneMinus().pow(0.7)).mul(0.8);
    })();
    this.group.add(this.land(gravel), ...this.woods(r), ...this.rubble(r));
    this.fires(r);
  }

  /** Keeps the smoke turned to the camera, and draws the woods near it in full. `at` is where it is, on this ground's own axes. */
  face(at: T.Vector3): void {
    for (const c of this.columns) c.rotation.y = Math.atan2(at.x - c.position.x, at.z - c.position.z);
    for (const p of this.patches) { p.close.visible = Math.hypot(at.x - p.x, at.z - p.z) < NEAR; p.distant.visible = !p.close.visible; }
  }

  heightAt(x: number, z: number): number {
    const out = Math.max(Math.abs(x), Math.abs(z)), far = Math.hypot(x, z), rise = smooth(EDGE, 170, out);
    const valley = smooth(5, 60, Math.abs(x - roadX(z))) * 0.8 + 0.2;
    const hills = (this.at(x * 0.42 + 90, z * 0.42 + 40) - 0.42) * 42 * valley + (this.at(x * 2.6, z * 2.6 + 9) - 0.5) * 3.4 * valley;
    const ridge = 1 - Math.abs(this.at(x * 0.17 + 20, z * 0.17 + 70) * 2 - 1); // sharp where the noise crosses its middle
    const gully = 1 - Math.abs(this.at(x * 0.5 + 60, z * 0.5 + 10) * 2 - 1);
    return hills * rise + smooth(640, 1200, far) * (12 + 150 * ridge ** 2.4 + 70 * gully ** 1.6 + 42 * (this.at(x * 0.7, z * 0.7) - 0.4));
  }

  /** Lays a flat thing along the slope of the ground. */
  private lay(o: T.Object3D, x: number, y: number, z: number, turn: number): void {
    const n = new T.Vector3(this.heightAt(x - 3, z) - this.heightAt(x + 3, z), 6, this.heightAt(x, z - 3) - this.heightAt(x, z + 3)).normalize();
    o.position.set(x, y, z);
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), n).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), turn));
  }

  private at(x: number, z: number): number {
    const N = 256, x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0;
    const q = (a: number, b: number) => this.noise[(b & (N - 1)) * N + (a & (N - 1))];
    return (q(x0, z0) * (1 - fx) + q(x0 + 1, z0) * fx) * (1 - fz) + (q(x0, z0 + 1) * (1 - fx) + q(x0 + 1, z0 + 1) * fx) * fz;
  }

  /** A sheet with a hole the size of the map in it. Its squares grow with distance. */
  private land(gravel: T.Texture): T.Mesh {
    const out: number[] = [];
    for (let x = EDGE, step = 5; x < FAR; x += step, step = Math.min(x < 640 ? 15 : x < 1300 ? 32 : 80, step * 1.07)) out.push(x);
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
    m.fragmentNode = Fn(() => vec4(ground(gravel, float(1), float(1)), 1))(); // the same as the map's, so the two meet without a line
    const mesh = new T.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Pines in clumps, each with the long shadow of a low sun. */
  private woods(r: Rng): T.Object3D[] {
    // In square patches, so only the ones in view are drawn, and simply once they are far away.
    const near = spruce(r), far = distantSpruce(), flat = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.46, 0, 0);
    const patches = new Map<string, { x: number; z: number; tree: T.Matrix4; shadow: T.Matrix4; shade: number }[]>();
    const o = new T.Object3D(), c = new T.Color(), turn = Math.atan2(SUN.z, -SUN.x);
    for (let i = 0; i < TREES;) {
      const a = r.next() * 6.283, d = EDGE + 8 + (WOODS - EDGE) * Math.sqrt(r.next()), x = Math.cos(a) * d, z = Math.sin(a) * d;
      const thick = smooth(0.5, 0.6, this.at(x * 0.9 + 33, z * 0.9 + 120));
      if (Math.max(Math.abs(x), Math.abs(z)) < EDGE + 4 || Math.abs(x - roadX(z)) < 7 || r.next() > thick + 0.015) continue;
      const q = 0.8 + r.next() * 0.65, y = this.heightAt(x, z), key = `${Math.floor(x / PATCH)},${Math.floor(z / PATCH)}`;
      o.position.set(x, y - 0.9, z); o.rotation.set((r.next() - 0.5) * 0.12, r.next() * 6, (r.next() - 0.5) * 0.12); o.scale.set(q, q * (0.75 + r.next() * 0.6), q); o.updateMatrix();
      const tree = o.matrix.clone(), shade = 0.07 + r.next() * 0.06;
      this.lay(o, x, y + 0.35, z, turn); o.scale.set(12 * q, 1, 4 * q); o.updateMatrix();
      if (!patches.has(key)) patches.set(key, []);
      patches.get(key)!.push({ x, z, tree, shadow: o.matrix.clone(), shade });
      i++;
    }
    const all: T.Object3D[] = [];
    for (const [key, trees] of patches) {
      const many = (g: T.BufferGeometry, m: T.Material) => { const mesh = new T.InstancedMesh(g, m, trees.length); all.push(mesh); return mesh; };
      const close = many(near, woods()), distant = many(far, woods()), shadows = many(flat, this.dark);
      trees.forEach((t, i) => {
        for (const mesh of [close, distant]) { mesh.setMatrixAt(i, t.tree); mesh.setColorAt(i, c.setScalar(t.shade)); }
        shadows.setMatrixAt(i, t.shadow);
      });
      const [i, j] = key.split(',').map(Number);
      this.patches.push({ x: (i + 0.5) * PATCH, z: (j + 0.5) * PATCH, close, distant });
    }
    return all;
  }

  /** Stones and scrub, thick by the map and thinning out, so nobody can see where the map stops. */
  private rubble(r: Rng): T.Object3D[] {
    const pebble = new T.IcosahedronGeometry(1, 1), p = pebble.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.3 * Math.sin(p.getX(i) * 7 + p.getY(i) * 5 + p.getZ(i) * 9); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k); }
    pebble.computeVertexNormals();
    const dark = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.36, 0, 0), this.dark, 420), turn = Math.atan2(SUN.z, -SUN.x);
    dark.frustumCulled = false;
    const things = ([[pebble, stone(), 420, 0.05, 0.4, 1.9], [bush(), scrub(), 900, 0.1, 0.3, 0.6]] as const).map(([g, look, many, shade, small, more]) => {
      g.setAttribute('temp', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
      const mesh = new T.InstancedMesh(g, look, many), o = new T.Object3D(), c = new T.Color();
      for (let i = 0; i < many;) {
        const spread = EDGE + 190 * r.next() ** 1.7, x = (r.next() * 2 - 1) * spread, z = (r.next() * 2 - 1) * spread;
        if (Math.max(Math.abs(x), Math.abs(z)) < EDGE - 2 || Math.abs(x - roadX(z)) < 4) continue;
        const q = small + r.next() ** 3 * more;
        o.position.set(x, this.heightAt(x, z) + q * 0.15, z); o.rotation.set(r.next() * 0.4, r.next() * 6, r.next() * 0.4); o.scale.set(q * (0.8 + r.next() * 0.7), q, q); o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.setScalar(shade * (0.8 + r.next() * 0.9)));
        if (g === pebble) { this.lay(o, x, this.heightAt(x, z) + 0.3, z, turn); o.scale.set(q * 5.5, 1, q * 3.6); o.updateMatrix(); dark.setMatrixAt(i, o.matrix); }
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
    const smoke = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide });
    smoke.fragmentNode = Fn(() => {
      const up = uv().y, lean = up.mul(up).mul(0.3), across = uv().x.sub(0.28).sub(lean).div(up.mul(0.17).add(0.035));
      const torn = churn(vec2(uv().x.mul(0.3), up.mul(0.3).sub(time.mul(0.011)))).mul(0.5).add(churn(vec2(uv().x.mul(0.8), up.mul(0.75).sub(time.mul(0.02)))).mul(0.3));
      const body = float(1).sub(smoothstep(0.2, 1, across.abs().add(torn.mul(0.5)))).mul(up.oneMinus().pow(0.8)).mul(0.92).clamp(0, 1);
      // Tongues of flame at the foot of it, thinner and more torn the higher they reach.
      const tall = up.div(0.1), lick = churn(vec2(uv().x.mul(1.6), up.mul(1.15).sub(time.mul(0.1)))).add(churn(vec2(uv().x.mul(3.9), up.mul(2.8).sub(time.mul(0.16)))).mul(0.5));
      const burn = float(1).sub(uv().x.sub(0.28).abs().div(0.034)).sub(tall.mul(0.75)).add(lick.mul(tall.mul(0.9).add(0.35)));
      const flame = smoothstep(0, 0.3, burn).mul(smoothstep(0, 0.008, up)), fire = mix(vec3(2.6, 0.5, 0.05), vec3(4, 2.2, 0.6), smoothstep(0.25, 0.8, burn));
      const soot = mix(vec3(0.03, 0.027, 0.026), vec3(0.13, 0.12, 0.115), up).mul(smokeLight(torn.mul(1.1).add(0.45).clamp(0, 1)));
      return vec4(mix(soot, fire, flame), body.max(flame));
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
