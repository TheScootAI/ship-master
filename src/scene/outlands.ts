import * as T from 'three/webgpu';
import { Fn, cameraPosition, float, mix, positionWorld, smoothstep, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Rng } from '../game/rng';
import { churn, ground, scrub, smokeLight, stone, woods } from './daylight';
import { paintGlow } from './displays';
import { type TreeKind, conifer, distant } from './trees';
import { EDGE, FAR, SIDE, landHeight, roadX, wooded } from './highland';

export { SIDE, roadX };
export const SUN = new T.Vector3(-0.66, 0.55, -0.5).normalize();
const TREES = 7000, WOODS = 660; // how many, and how far out they grow
const PATCH = 70, NEAR = 175; // how big a patch of wood is, and how close it must be to be drawn in full
const KINDS: [TreeKind, number][] = [['spruce', 0.52], ['old', 0.18], ['young', 0.16], ['pine', 0.09], ['dead', 0.05]]; // and how common each is
/** Burning wrecks: where, and how high their smoke goes. Written down, so that a change to the trees does not put one in the way of a jet. */
const FIRES = [[338, 57, 104], [212, 140, 97], [55, 537, 90], [-132, 431, 56], [-152, 136, 120], [-432, 4, 90], [-290, -205, 121], [-260, -319, 60], [-3, -148, 100], [134, -185, 65], [417, -235, 111]];
const SLANT = Math.hypot(SUN.x, SUN.z) / SUN.y; // how long a shadow is for each meter of height

/** The pine that covers this planet, about seven meters tall. */
export const spruce = (r: Rng): T.BufferGeometry => conifer(r);

/** A low bush: stiff sprigs that spread out from one root, about half a meter high. */
export function bush(leaves = 46): T.BufferGeometry {
  const r = new Rng(17), spots: number[] = [], facing: number[] = [], temp: number[] = [];
  for (let i = 0; i < leaves; i++) {
    const a = r.next() * 6.283, out = Math.sqrt(r.next()), c = Math.cos(a), s = Math.sin(a), long = 0.5 + r.next() * 0.32, x = c * out * long * 1.15, y = Math.sqrt(1 - out * out * 0.85) * long * 0.8, z = s * out * long * 1.15, w = 0.1 + r.next() * 0.09, turn = r.next() * 3.14, wx = Math.cos(turn) * w, wz = Math.sin(turn) * w;
    // A leaf shape: narrow at the root, widest past the middle, with a point.
    const root = [x * 0.15, 0, z * 0.15], left = [x * 0.62 + wx, y * 0.62, z * 0.62 + wz], right = [x * 0.62 - wx, y * 0.62 - 0.03, z * 0.62 - wz], tip = [x, y, z];
    for (const [v, t] of [[root, 0.1], [left, 0.72], [right, 0.62], [left, 0.72], [tip, 1.05], [right, 0.62]] as const) { spots.push(...v); const l = Math.hypot(c * out, 0.8, s * out); facing.push((c * out) / l, 0.8 / l, (s * out) / l); temp.push(t); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(spots, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(facing, 3)); g.setAttribute('temp', new T.Float32BufferAttribute(temp, 1));
  return g;
}

/** The shadow of a tree on the ground, from its foot at one end to its top: ragged like the boughs, sharp at the foot and soft further out. */
export const treeShadow = (much = 0.86): T.Node<'float'> => Fn(() => {
  const along = uv().x, off = uv().y.sub(0.5).abs().mul(2), ring = along.mul(9).fract(), torn = churn(vec2(along.mul(1.9), uv().y.mul(0.55)).add(positionWorld.xz.mul(0.013))).mul(0.16);
  const wide = along.oneMinus().mul(0.72).add(0.05).mul(ring.mul(0.34).add(0.74)).add(torn.mul(along.oneMinus())), soft = along.mul(0.1).add(0.05);
  return smoothstep(wide.add(soft), wide.sub(soft), off).mul(smoothstep(0, 0.02, along)).mul(smoothstep(1, 0.75, along)).mul(along.mul(-0.25).add(1)).mul(much);
})();

/** Hills, woods, burning wrecks and mountains around the map. Only drawn when you fly over it. */
export class Outlands {
  readonly group = new T.Group();
  private glow = new T.CanvasTexture(paintGlow());
  private columns: T.Mesh[] = [];
  private patches: { x: number; z: number; trees: { kind: number; tree: T.Matrix4; shadow: T.Matrix4; shade: number }[] }[] = [];
  private near: T.InstancedMesh[] = []; private afar: T.InstancedMesh[] = []; private cast!: T.InstancedMesh; // every kind of tree close by, the same far off, and their shadows
  private seen = ''; // which patches are drawn now, and how
  private dark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x000000 }); // soft shadows

  constructor() {
    this.group.visible = false;
    const r = new Rng(23);
    this.dark.opacityNode = treeShadow();
    this.group.add(...this.land(), ...this.woods(r), ...this.rubble(r));
    this.fires();
  }

  /** Keeps the smoke turned to the camera, and draws only the woods in front of it, those near by in full. */
  face(camera: T.Camera): void {
    const at = this.group.worldToLocal(camera.getWorldPosition(new T.Vector3())), way = this.group.worldToLocal(camera.localToWorld(new T.Vector3(0, 0, -1))).sub(at).setY(0).normalize();
    for (const c of this.columns) c.rotation.y = Math.atan2(at.x - c.position.x, at.z - c.position.z);
    const list = this.patches.map((p) => { const x = p.x - at.x, z = p.z - at.z, ahead = x * way.x + z * way.z; return ahead < -PATCH * 0.7 || Math.abs(x * way.z - z * way.x) > ahead * 1.3 + PATCH * 1.6 ? 0 : Math.hypot(x, z) < NEAR ? 2 : 1; }), key = list.join('');
    if (key === this.seen) return;
    this.seen = key;
    for (const m of [...this.near, ...this.afar, this.cast]) m.count = 0;
    const c = new T.Color();
    this.patches.forEach((p, i) => { if (list[i]) for (const t of p.trees) {
      const m = (list[i] === 2 ? this.near : this.afar)[t.kind];
      m.setMatrixAt(m.count, t.tree); m.setColorAt(m.count++, c.setScalar(t.shade)); this.cast.setMatrixAt(this.cast.count++, t.shadow);
    } });
    for (const m of [...this.near, ...this.afar, this.cast]) { m.visible = m.count > 0; for (const a of [m.instanceMatrix, m.instanceColor]) if (a && m.count) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true; } } // only what is drawn goes to the chip
  }

  heightAt(x: number, z: number): number { return landHeight(x, z); }

  /** Lays a flat thing along the slope of the ground. */
  private lay(o: T.Object3D, x: number, y: number, z: number, turn: number): void {
    const n = new T.Vector3(this.heightAt(x - 3, z) - this.heightAt(x + 3, z), 6, this.heightAt(x, z - 3) - this.heightAt(x, z + 3)).normalize();
    o.position.set(x, y, z);
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), n).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), turn));
  }

  /** A sheet with a hole the size of the map in it. Its squares grow with distance. */
  private land(): T.Mesh[] {
    const out: number[] = [];
    for (let x = EDGE, step = 5; x < FAR; x += step, step = Math.min(x < 640 ? 15 : x < 1700 ? 26 : 50, step * 1.07)) out.push(x);
    const line = [...out.map((v) => -v).reverse(), ...Array.from({ length: 14 }, (_, i) => -EDGE + ((i + 1) / 15) * SIDE), ...out], n = line.length;
    const spots = new Float32Array(n * n * 3), parts: number[][] = Array.from({ length: 11 }, () => []);
    line.forEach((z, j) => line.forEach((x, i) => { const k = (j * n + i) * 3; spots[k] = x; spots[k + 1] = Math.hypot(x, z) > FAR + 80 ? 0 : this.heightAt(x, z); spots[k + 2] = z; }));
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      if (line[i] >= -EDGE && line[i + 1] <= EDGE && line[j] >= -EDGE && line[j + 1] <= EDGE) continue;
      if (Math.hypot(line[i], line[j]) > FAR) continue; // the corners are behind the mountains
      const a = j * n + i, slice = Math.hypot(line[i], line[j]) < 420 ? 10 : Math.floor((Math.atan2(line[j], line[i]) / 6.2832 + 0.5) * 9.999);
      parts[slice].push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(spots, 3));
    g.setIndex(parts.flat());
    g.computeVertexNormals();
    const m = new T.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => vec4(ground(null), 1))(); // the same as the map's, so the two meet without a line
    // Cut like a cake with a hole in it, so that the slices behind the camera cost nothing.
    return parts.map((faces) => {
      const slice = new T.BufferGeometry().setIndex(faces), box = new T.Box3(), v = new T.Vector3();
      for (const name of ['position', 'normal']) slice.setAttribute(name, g.attributes[name]);
      for (const i of faces) box.expandByPoint(v.fromArray(spots, i * 3));
      slice.boundingBox = box; slice.boundingSphere = box.getBoundingSphere(new T.Sphere());
      return new T.Mesh(slice, m);
    });
  }

  /** Pines in woods with a clear edge and a few on their own, each with the long shadow of a low sun. */
  private woods(r: Rng): T.Object3D[] {
    const flat = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.47, 0, 0), patches = new Map<string, Outlands['patches'][number]>(), many = KINDS.map(() => 0);
    const o = new T.Object3D(), turn = Math.atan2(SUN.z, -SUN.x), taken = new Set<string>();
    for (let i = 0; i < TREES;) {
      const a = r.next() * 6.283, d = EDGE + 8 + (WOODS - EDGE) * r.next() ** 0.62, x = Math.cos(a) * d, z = Math.sin(a) * d, thick = wooded(x, z), room = `${Math.floor(x / 2.6)},${Math.floor(z / 2.6)}`;
      if (Math.max(Math.abs(x), Math.abs(z)) < EDGE + 4 || Math.abs(x - roadX(z)) < 7 || r.next() > thick + 0.009 || taken.has(room)) continue;
      taken.add(room);
      const lone = thick < 0.35, dice = r.next(), y = this.heightAt(x, z), key = `${Math.floor(x / PATCH)},${Math.floor(z / PATCH)}`;
      let kind = 0; for (let sum = KINDS[0][1]; dice > sum && kind < KINDS.length - 1;) sum += KINDS[++kind][1];
      if (thick < 0.8 && r.next() < 0.3) kind = 2; // young ones along the edge
      const q = 0.8 + r.next() * 0.5, up = q * (kind === 0 ? 0.85 + r.next() * 0.55 : 0.9 + r.next() * 0.35) * (lone ? 0.9 : 1.05), high = [7.5, 7.3, 4, 7, 6.6][kind] * up, wide = [1.7, 2.2, 1.2, 2.1, 0.5][kind] * q;
      o.position.set(x, y - 0.15, z); o.rotation.set((r.next() - 0.5) * 0.1, r.next() * 6, (r.next() - 0.5) * 0.1); o.scale.set(q, up, q); o.updateMatrix();
      const tree = o.matrix.clone(), shade = 0.062 + r.next() * 0.07;
      this.lay(o, x, y + 0.3, z, turn); o.scale.set(high * SLANT, 1, wide * 2.1); o.updateMatrix();
      if (!patches.has(key)) { const [m, n] = key.split(',').map(Number); patches.set(key, { x: (m + 0.5) * PATCH, z: (n + 0.5) * PATCH, trees: [] }); }
      patches.get(key)!.trees.push({ kind, tree, shadow: o.matrix.clone(), shade });
      many[kind]++; i++;
    }
    this.patches = [...patches.values()];
    const pool = (g: T.BufferGeometry, m: T.Material, n: number, colors = true) => { const mesh = new T.InstancedMesh(g, m, n); if (colors) for (let i = 0; i < n; i++) mesh.setColorAt(i, new T.Color(0.1, 0.1, 0.1)); mesh.frustumCulled = false; return mesh; };
    this.near = KINDS.map(([kind], i) => pool(conifer(r, kind, kind === 'spruce' || kind === 'old' ? 2 : 3), woods(), many[i])); this.afar = KINDS.map(([kind], i) => pool(kind === 'dead' ? conifer(r, kind, 0) : distant(r, kind), woods(), many[i]));
    this.cast = pool(flat, this.dark, TREES, false);
    return [...this.near, ...this.afar, this.cast];
  }

  /** Stones and scrub, thick by the map and thinning out, so nobody can see where the map stops. */
  private rubble(r: Rng): T.Object3D[] {
    const pebble = new T.IcosahedronGeometry(1, 1), p = pebble.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.3 * Math.sin(p.getX(i) * 7 + p.getY(i) * 5 + p.getZ(i) * 9); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k); }
    pebble.computeVertexNormals();
    const dark = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.36, 0, 0), this.dark, 420), turn = Math.atan2(SUN.z, -SUN.x);
    dark.frustumCulled = false;
    const things = ([[pebble, stone(), 420, 0.05, 0.4, 1.9], [bush(26), scrub(), 900, 0.1, 0.3, 0.6]] as const).map(([g, look, many, shade, small, more]) => {
      if (!g.attributes.temp) g.setAttribute('temp', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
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
  private fires(): void {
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
      return vec4(mix(soot, fire, flame), body.max(flame).mul(smoothstep(20, 65, positionWorld.sub(cameraPosition).length()))); // never a brown sheet in front of the camera
    })();
    const ember = new T.MeshBasicNodeMaterial({ ...adding, depthTest: false });
    ember.colorNode = vec3(0.75, 0.2, 0.05).mul(texture(this.glow, uv()).a.pow(1.6));
    for (const [x, z, tall] of FIRES) {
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
