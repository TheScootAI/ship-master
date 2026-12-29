import * as T from 'three/webgpu';
import { Fn, attribute, float, positionLocal, positionWorld, mix, normalWorld, smoothstep, texture, uniform, uv, vec3, vec4 } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../game/rng';
import { bodyMaterial, sunward } from './bots3d';
import { ground, noise as mottled, rock, scrub, wall, woods } from './daylight';
import { Outlands, SIDE, SUN, bush, roadX } from './outlands';
import { type TreeKind, conifer } from './trees';
import { noiseTexture, smooth } from './planet';

const CELLS = 200;
const PICTURE = 1024;
const SCORCH = 384;
const SHADE = 768;

/** Something standing on the ground that can be taken away for a run, so nobody walks through it. */
interface Prop { mesh: T.InstancedMesh; index: number; matrix: T.Matrix4; x: number; z: number; wide: number; tall: number; solid: boolean; /** A piece of wall. */ box?: boolean; /** What stands there in daylight, if it is not the same. */ twin?: { mesh: T.InstancedMesh; index: number } }
/** Ground a bot will cover. */
export interface Track { x: number; z: number; radius: number; /** Trees may stay. */ solidOnly?: boolean }
type Surface = (x: number, z: number) => number;

/** The ground: a road, craters, rocks and ruins. Cold and dark to the heat camera, or in daylight for Eagle-1. */
export class Terrain {
  readonly group = new T.Group();
  /** Everything past the edge of the map, for when you fly over it. */
  readonly outlands: Outlands;
  readonly laserAt = uniform(new T.Vector2());
  readonly laserOn = uniform(0);
  /** The camera turns itself down when something very hot comes into view. */
  readonly gain = uniform(1);
  private heights = new Float32Array((CELLS + 1) ** 2);
  private scorch = document.createElement('canvas');
  private scorchMap: T.CanvasTexture;
  private dab = document.createElement('canvas');
  private props: Prop[] = [];
  private standing: Prop[] = []; // those that are there in this run
  private conifers!: T.InstancedMesh;
  private pines: T.InstancedMesh[] = []; // the trees, in daylight: of different kinds
  private looks: { mesh: T.Mesh; heat: T.Material; day: T.Material; shape: T.BufferGeometry; dayShape: T.BufferGeometry }[] = [];
  private shade = document.createElement('canvas'); // shadows the props throw
  private shadeMap: T.CanvasTexture;
  private cooling = 0; // seconds of cooling not painted yet
  private lastSpot: { x: number; z: number } | null = null;
  private turn = 0; // quarter turns, so the same ground looks new each time

  constructor() {
    // One touch of the laser. Its edge falls off steeply, so a spot that is held still does not burn a flat disc.
    this.dab.width = this.dab.height = 64;
    const dab = this.dab.getContext('2d')!, round = dab.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (let i = 0; i <= 10; i++) round.addColorStop(i / 10, `rgba(255,255,255,${(1 - i / 10) ** 4})`);
    dab.fillStyle = round;
    dab.fillRect(0, 0, 64, 64);
    this.scorch.width = this.scorch.height = SCORCH;
    this.scorchMap = new T.CanvasTexture(this.scorch);
    this.scorchMap.generateMipmaps = false;
    this.scorchMap.minFilter = T.LinearFilter;
    this.shade.width = this.shade.height = SHADE;
    this.shadeMap = new T.CanvasTexture(this.shade);
    const noise = noiseTexture(77), N = 256, r = new Rng(12);
    const at = (x: number, z: number) => { // smooth sample, x and z in noise cells
      const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0;
      const q = (a: number, b: number) => noise[(b & (N - 1)) * N + (a & (N - 1))];
      return (q(x0, z0) * (1 - fx) + q(x0 + 1, z0) * fx) * (1 - fz) + (q(x0, z0 + 1) * (1 - fx) + q(x0 + 1, z0 + 1) * fx) * fz;
    };
    const craters = Array.from({ length: 34 }, () => ({ x: (r.next() - 0.5) * SIDE, z: (r.next() - 0.5) * SIDE, q: 1.6 + r.next() ** 2 * 5 }));
    const height = (x: number, z: number) => {
      let y = (at(x * 1.1 + 60, z * 1.1 + 60) - 0.5) * 7 + (at(x * 4.3, z * 4.3) - 0.5) * 1.1;
      y *= smooth(1.5, 7, Math.abs(x - roadX(z))) * 0.85 + 0.15;
      for (const c of craters) {
        const d = Math.hypot(x - c.x, z - c.z) / c.q;
        if (d < 1.7) y += c.q * 0.3 * (d < 1 ? d * d * 1.5 - 1 : 0.5 * (1 - (d - 1) / 0.7) ** 2);
      }
      return y * (1 - smooth(62, 75, Math.max(Math.abs(x), Math.abs(z)))); // level at the edges, to meet the land beyond
    };
    const middle = (x: number, z: number) => 1 - smooth(60, 75, Math.max(Math.abs(x), Math.abs(z)));

    const land = new T.PlaneGeometry(SIDE, SIDE, CELLS, CELLS).rotateX(-Math.PI / 2);
    const p = land.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = height(p.getX(i), p.getZ(i)); p.setY(i, y); this.heights[i] = y; }
    land.computeVertexNormals();
    // For daylight: bare soil down in the craters, thrown out over their rims and further out in streaks.
    land.setAttribute('dug', new T.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => craters.reduce((most, c) => {
      const x = p.getX(i) - c.x, z = p.getZ(i) - c.z, d = Math.hypot(x, z) / c.q, ray = 0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 7 + c.x) * Math.sin(Math.atan2(z, x) * 3 + c.z);
      return Math.max(most, d < 1 ? 0.75 + 0.25 * d ** 4 : (1 - smooth(1, 1.35 + ray * 0.9, d)) * 0.9);
    }, 0)), 1));

    const pic = document.createElement('canvas');
    pic.width = pic.height = PICTURE;
    const g = pic.getContext('2d')!, img = g.createImageData(PICTURE, PICTURE), d = img.data;
    for (let j = 0; j < PICTURE; j++) for (let i = 0; i < PICTURE; i++) {
      const x = (i / PICTURE - 0.5) * SIDE, z = (j / PICTURE - 0.5) * SIDE;
      const off = Math.abs(x - roadX(z));
      let v = 55 + middle(x, z) * (74 * (at(x * 2.3 + 9, z * 2.3) - 0.5) + 40 * (at(x * 9, z * 9 + 31) - 0.5) + 26 * smooth(0.5, 0.75, at(x * 0.9, z * 0.9 + 100)) + 3);
      v += 34 * (1 - smooth(2.2, 3.4, off)) - 22 * Math.exp(-(((off - 1.1) / 0.28) ** 2));
      const k = (j * PICTURE + i) * 4;
      d[k] = v; d[k + 1] = 255 * smooth(2, 4, off); d[k + 2] = v; d[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this.scatter(r, at, height);
    const map = new T.CanvasTexture(pic);
    map.anisotropy = 4;

    const gravel = this.gravel(r);
    this.outlands = new Outlands();
    this.group.add(this.outlands.group);

    const m = new T.MeshBasicNodeMaterial();
    m.colorNode = Fn(() => {
      const land = texture(map, uv()); // red: warmth, green: how rough it is (the road is packed smooth)
      const rough = texture(gravel, uv().mul(SIDE / 11)).r.mul(texture(gravel, uv().mul(SIDE / 29).add(0.37)).r).mul(3.6).pow(1.25);
      const grit = mix(rough.mul(0.3).add(0.72), rough, land.g);
      const sun = normalWorld.dot(sunward).sub(0.36).mul(2.1).add(0.42).clamp(0.06, 2);
      const cold = land.r.pow(2).mul(float(1).sub(texture(this.shadeMap, uv()).a)).mul(sun).mul(grit).mul(1.05);
      const burnt = texture(this.scorchMap, uv()).a; // 1 just burned, slowly down to 0
      const hot = burnt.pow(4).mul(rough.mul(0.9).add(0.15)).min(1); // embers in the cracks, gone long before the char
      const char = float(1).sub(smoothstep(0.12, 0.6, burnt.mul(rough.mul(0.3).add(0.75))).mul(0.78));
      const away = positionWorld.xz.sub(this.laserAt).length();
      const lit = this.laserOn.mul(float(1).div(away.mul(away).mul(0.17).add(1))).mul(normalWorld.y.mul(0.6).add(0.4));
      const burn = mix(vec3(0.75, 0.1, 0.03), mix(vec3(1.7, 0.5, 0.1), vec3(2.6, 1.9, 1.2), smoothstep(0.55, 0.95, hot)), smoothstep(0.08, 0.5, hot)).mul(hot).mul(rough.mul(0.6).add(0.45));
      return vec3(cold, cold, cold.mul(0.97)).mul(char).mul(this.gain).add(vec3(1, 0.36, 0.13).mul(lit).mul(cold.mul(2.6).add(0.05)).mul(char)).add(burn);
    })();
    const day = new T.MeshBasicNodeMaterial();
    day.fragmentNode = Fn(() => {
      const shadow = texture(this.shadeMap, uv()).a, burnt = texture(this.scorchMap, uv()).a, rough = mottled(positionLocal.xz, 2.3).r;
      const away = positionWorld.xz.sub(this.laserAt).length(), lit = this.laserOn.mul(float(1).div(away.mul(away).mul(0.05).add(1)));
      const embers = burnt.pow(5).mul(smoothstep(0.42, 0.7, rough)).mul(vec3(2.2, 0.5, 0.08));
      return vec4(ground({ open: shadow.mul(1.15).oneMinus().max(0), char: shadow.mul(0.38).add(smoothstep(0.1, 0.6, burnt).mul(0.45)).oneMinus(), dug: attribute<'float'>('dug', 'float') }).mul(vec3(1, 0.5, 0.2).mul(lit).add(1)).add(embers), 1);
    })();
    const mesh = new T.Mesh(land, m);
    this.looks.push({ mesh, heat: m, day, shape: land, dayShape: land });
    this.group.add(mesh);
  }

  /** Daylight for Eagle-1, or the heat camera for everything fired from orbit. */
  daylight(on: boolean): void {
    for (const l of this.looks) { l.mesh.material = on ? l.day : l.heat; l.mesh.geometry = on ? l.dayShape : l.shape; }
    for (const m of this.pines) m.visible = on;
    this.conifers.visible = !on;
    if (on) this.castShadows();
  }

  /** The shadows once more, sharp and in the shape of what throws them. The heat camera sees only the cold patch they leave. */
  private castShadows(): void {
    const s = this.shade.getContext('2d')!, k = SHADE / SIDE, slant = Math.hypot(SUN.x, SUN.z) / SUN.y, sx = -SUN.x / SUN.y, sz = -SUN.z / SUN.y, v = new T.Vector3();
    s.clearRect(0, 0, SHADE, SHADE);
    for (const p of this.standing) {
      s.save();
      s.scale(k, k); s.translate(SIDE / 2, SIDE / 2);
      if (p.box) { // the outline of its eight corners, the upper ones pushed away from the sun
        const y0 = p.matrix.elements[13] - 0.5 * p.matrix.elements[5] + 0.4, dots = [-0.5, 0.5].flatMap((a) => [-0.5, 0.5].flatMap((b) => [-0.5, 0.5].map((c) => { v.set(a, b, c).applyMatrix4(p.matrix); const up = Math.max(0, v.y - y0); return [v.x + up * sx, v.z + up * sz]; })));
        const mx = dots.reduce((a, d) => a + d[0], 0) / 8, mz = dots.reduce((a, d) => a + d[1], 0) / 8, hull: number[][] = [];
        for (let a = 0; a < 6.283; a += 0.2) { const c = Math.cos(a), z = Math.sin(a), far = dots.reduce((m, d) => (d[0] - mx) * c + (d[1] - mz) * z > (m[0] - mx) * c + (m[1] - mz) * z ? d : m); if (hull.at(-1) !== far) hull.push(far); }
        s.fillStyle = 'rgba(0,0,0,.8)'; s.beginPath(); for (const [x, z] of hull) s.lineTo(x, z); s.fill();
      } else {
        s.translate(p.x, p.z);
        const foot = s.createRadialGradient(0, 0, 0, 0, 0, p.wide * 1.35); // where it stands, the sky does not reach either
        foot.addColorStop(0, 'rgba(0,0,0,.8)'); foot.addColorStop(0.6, 'rgba(0,0,0,.45)'); foot.addColorStop(1, 'rgba(0,0,0,0)');
        s.fillStyle = foot; s.fillRect(-p.wide * 1.4, -p.wide * 1.4, p.wide * 2.8, p.wide * 2.8);
        s.rotate(Math.atan2(-SUN.z, -SUN.x));
        const long = p.tall * slant * (p.solid ? 1 : 1.35), dark = s.createLinearGradient(0, 0, long, 0);
        dark.addColorStop(0, 'rgba(0,0,0,.84)'); dark.addColorStop(0.7, 'rgba(0,0,0,.7)'); dark.addColorStop(1, `rgba(0,0,0,${p.solid ? 0.6 : 0.3})`);
        s.fillStyle = dark; s.beginPath();
        if (p.solid) { s.ellipse(0, 0, p.wide * 0.95, p.wide * 0.95, 0, 0, 6.283); s.ellipse(long * 0.72, 0, p.wide * 0.7, p.wide * 0.62, 0, 0, 6.283); s.rect(0, -p.wide * 0.85, long * 0.72, p.wide * 1.7); } else {
          const n = 9, edge = (i: number, out: boolean) => [long * (0.1 + 0.9 * (i + (out ? 0.25 : 0.8)) / n), p.wide * (1 - i / n) * (out ? 1 : 0.6) * (0.8 + 0.35 * Math.abs(Math.sin(i * 7.3 + p.x * 9)))];
          s.moveTo(0, 0); for (let i = 0; i < n; i++) for (const q of [true, false]) { const [x, y] = edge(i, q); s.lineTo(x, y); }
          s.lineTo(long, 0); for (let i = n - 1; i >= 0; i--) for (const q of [false, true]) { const [x, y] = edge(i, q); s.lineTo(x, -y); }
        }
        s.fill();
      }
      s.restore();
    }
    this.shadeMap.needsUpdate = true;
  }

  /** New run: turn the ground, clear the burns, and clear the way for the bots. */
  reset(seed: number, tracks: Track[]): void {
    this.turn = seed % 4;
    this.group.rotation.y = (this.turn * Math.PI) / 2;
    sunward.value.copy(SUN).applyAxisAngle(new T.Vector3(0, 1, 0), this.group.rotation.y);
    const s = this.shade.getContext('2d')!, k = SHADE / SIDE, slant = Math.hypot(SUN.x, SUN.z) / SUN.y, gone = new T.Matrix4().makeScale(0, 0, 0);
    const local = tracks.map((t) => { const [x, z] = this.toLocal(t.x, t.z); return { ...t, x, z }; });
    s.clearRect(0, 0, SHADE, SHADE);
    this.standing = [];
    for (const p of this.props) {
      const inTheWay = local.some((t) => (p.solid || !t.solidOnly) && Math.hypot(t.x - p.x, t.z - p.z) < t.radius + p.wide);
      p.mesh.setMatrixAt(p.index, inTheWay ? gone : p.matrix);
      p.mesh.instanceMatrix.needsUpdate = true;
      if (p.twin) { p.twin.mesh.setMatrixAt(p.twin.index, inTheWay ? gone : p.matrix); p.twin.mesh.instanceMatrix.needsUpdate = true; }
      if (inTheWay) continue;
      this.standing.push(p);
      const len = p.tall * slant * 0.8;
      s.save();
      s.translate((p.x + SIDE / 2) * k, (p.z + SIDE / 2) * k);
      s.rotate(Math.atan2(-SUN.z, -SUN.x));
      s.translate((len / 2) * k, 0);
      s.scale((p.wide + len / 2) * k * 1.25, p.wide * k * 1.25);
      const soft = s.createRadialGradient(0, 0, 0, 0, 0, 1);
      soft.addColorStop(0, 'rgba(0,0,0,.85)'); soft.addColorStop(0.6, 'rgba(0,0,0,.65)'); soft.addColorStop(1, 'rgba(0,0,0,0)');
      s.fillStyle = soft;
      s.fillRect(-1, -1, 2, 2);
      s.restore();
    }
    this.shadeMap.needsUpdate = true;
    this.scorch.getContext('2d')!.clearRect(0, 0, SCORCH, SCORCH);
    this.scorchMap.needsUpdate = true;
  }

  /** Height of the ground at a spot in the world. */
  heightAt(x: number, z: number): number {
    [x, z] = this.toLocal(x, z);
    if (Math.max(Math.abs(x), Math.abs(z)) > SIDE / 2) return this.outlands.heightAt(x, z);
    const i = Math.round((x / SIDE + 0.5) * CELLS), j = Math.round((z / SIDE + 0.5) * CELLS);
    return this.heights[Math.max(0, Math.min(CELLS, j)) * (CELLS + 1) + Math.max(0, Math.min(CELLS, i))];
  }

  /** Cools old burns by `dt` seconds and lays a new one where the laser is. */
  burn(dt: number, spot: { x: number; z: number; radius: number } | null): void {
    if (dt <= 0) return;
    const s = this.scorch.getContext('2d')!;
    this.cooling += dt;
    if (this.cooling > 0.1) { // in steps big enough for the picture's 256 levels
      s.globalCompositeOperation = 'destination-out';
      s.fillStyle = `rgba(0,0,0,${1 - Math.exp(-this.cooling * 0.16)})`;
      s.fillRect(0, 0, SCORCH, SCORCH);
      s.globalCompositeOperation = 'source-over';
      this.cooling = 0;
    }
    if (spot) {
      const [x, z] = this.toLocal(spot.x, spot.z), from = this.lastSpot ?? { x, z }, k = SCORCH / SIDE, q = spot.radius * 1.7 * k;
      const dabs = Math.max(1, Math.ceil(Math.hypot(x - from.x, z - from.z) / 0.35)); // an unbroken line, however far it jumped
      s.globalAlpha = Math.min(1, (dt * 12) / dabs);
      for (let i = 1; i <= dabs; i++) s.drawImage(this.dab, (from.x + ((x - from.x) * i) / dabs + SIDE / 2) * k - q, (from.z + ((z - from.z) * i) / dabs + SIDE / 2) * k - q, q * 2, q * 2);
      s.globalAlpha = 1;
      this.lastSpot = { x, z };
    } else this.lastSpot = null;
    this.scorchMap.needsUpdate = true;
  }

  /** A shell came down: embers now, and a black star of thrown dirt that stays for the whole run. */
  blast(wx: number, wz: number, radius: number, close = false): void {
    const [x, z] = this.toLocal(wx, wz), r = new Rng(Math.round(wx * 31 + wz * 977));
    const s = this.scorch.getContext('2d')!, q = radius * 0.95 * (SCORCH / SIDE);
    s.globalAlpha = 0.9;
    for (let i = 0; i < 3; i++) s.drawImage(this.dab, (x / SIDE + 0.5) * SCORCH - q, (z / SIDE + 0.5) * SCORCH - q, q * 2, q * 2);
    s.globalAlpha = 1;
    this.scorchMap.needsUpdate = true;
    const g = this.shade.getContext('2d')!, k = SHADE / SIDE;
    g.save();
    g.translate((x + SIDE / 2) * k, (z + SIDE / 2) * k);
    const hole = g.createRadialGradient(0, 0, 0, 0, 0, radius * 0.75 * k);
    hole.addColorStop(0, 'rgba(0,0,0,.9)'); hole.addColorStop(0.45, 'rgba(0,0,0,.75)'); hole.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hole;
    g.fillRect(-radius * k, -radius * k, radius * 2 * k, radius * 2 * k);
    for (let i = 0; close && i < 46; i++) { // clods of thrown dirt, thick by the hole and thin further out
      const a = r.next() * 6.283, d = radius * (0.3 + r.next() ** 1.6 * 0.95) * k, q = radius * (0.05 + r.next() * 0.13) * k;
      g.fillStyle = `rgba(0,0,0,${0.18 + r.next() * 0.3})`;
      g.beginPath(); g.ellipse(Math.cos(a) * d, Math.sin(a) * d, q * (1.4 + r.next()), q * 0.7, a, 0, 6.283); g.fill();
    }
    for (let i = 0; !close && i < 26; i++) {
      const long = radius * (0.7 + r.next() * 0.8) * k, wide = (0.12 + r.next() * 0.3) * k;
      g.rotate(0.14 + r.next() * 0.2);
      g.fillStyle = `rgba(0,0,0,${0.2 + r.next() * 0.35})`;
      g.beginPath(); g.moveTo(0, -wide); g.lineTo(long, 0); g.lineTo(0, wide); g.fill();
    }
    g.restore();
    this.shadeMap.needsUpdate = true;
  }

  private toLocal(x: number, z: number): [number, number] {
    const a = (this.turn * Math.PI) / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
    return [x * c - z * s, x * s + z * c];
  }

  /** Small stones and dry grass, repeated all over at two sizes so the pattern never shows. */
  private gravel(r: Rng): T.CanvasTexture {
    const N = 512, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    g.fillStyle = '#838383';
    g.fillRect(0, 0, N, N);
    const wrap = (x: number, y: number, draw: (x: number, y: number) => void) => { for (const ox of [0, x < 40 ? N : -N]) for (const oy of [0, y < 40 ? N : -N]) draw(x + ox, y + oy); };
    for (let i = 0; i < 260; i++) {
      const q = 12 + r.next() * 34, v = r.next() < 0.5 ? 0 : 255, a = 0.05 + r.next() * 0.09;
      wrap(r.next() * N, r.next() * N, (x, y) => {
        const s = g.createRadialGradient(x, y, 0, x, y, q);
        s.addColorStop(0, `rgba(${v},${v},${v},${a})`); s.addColorStop(1, `rgba(${v},${v},${v},0)`);
        g.fillStyle = s; g.fillRect(x - q, y - q, q * 2, q * 2);
      });
    }
    for (let i = 0; i < 1500; i++) { // grass: short strokes
      const a = r.next() * 6.3, l = 3 + r.next() * 8, v = r.next() < 0.6 ? 40 : 215;
      g.strokeStyle = `rgba(${v},${v},${v},${0.12 + r.next() * 0.2})`;
      wrap(r.next() * N, r.next() * N, (x, y) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); });
    }
    for (let i = 0; i < 620; i++) { // broken stones, each with its shadow
      const q = 0.7 + r.next() ** 4 * 4.2, v = 105 + r.next() * 85, n = 4 + Math.floor(r.next() * 3), a = r.next() * 6.3;
      const corners = Array.from({ length: n }, (_, k) => { const t = a + ((k + r.next() * 0.6) / n) * 6.283, l = q * (0.7 + r.next() * 0.6); return [Math.cos(t) * l * 1.25, Math.sin(t) * l]; });
      const chip = (x: number, y: number) => { g.beginPath(); for (const [cx, cy] of corners) g.lineTo(x + cx, y + cy); g.fill(); };
      wrap(r.next() * N, r.next() * N, (x, y) => {
        g.fillStyle = 'rgba(20,20,20,.5)'; chip(x + q * 0.7, y + q * 0.55);
        g.fillStyle = `rgb(${v},${v},${v})`; chip(x, y);
      });
    }
    const map = new T.CanvasTexture(c);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    return map;
  }

  /** Puts things on the ground. */
  private scatter(r: Rng, at: Surface, height: Surface): void {
    const taken: { x: number; z: number; room: number }[] = [];
    const spot = (room = 0) => { // off the road and clear of anything else that needs room
      for (;;) {
        const x = (r.next() - 0.5) * (SIDE - 6), z = (r.next() - 0.5) * (SIDE - 6);
        if (Math.abs(x - roadX(z)) < 4 + room || (room && taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.room + room))) continue;
        if (room) taken.push({ x, z, room });
        return { x, z, y: height(x, z) };
      }
    };
    const place = ([day, dayShape]: [T.Material, T.BufferGeometry?], geometry: T.BufferGeometry, count: number, shade: () => number, pose: (o: T.Object3D) => { wide: number; tall: number; solid: boolean; box?: boolean } | void, temp = new Float32Array(geometry.attributes.position.count).fill(1)) => {
      geometry.setAttribute('temp', new T.BufferAttribute(temp, 1));
      const mesh = new T.InstancedMesh(geometry, bodyMaterial(), count), o = new T.Object3D(), c = new T.Color();
      for (let i = 0; i < count; i++) {
        o.rotation.set(0, 0, 0); o.scale.setScalar(1);
        const prop = pose(o);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.setScalar(shade()));
        if (prop) this.props.push({ mesh, index: i, matrix: o.matrix.clone(), x: o.position.x, z: o.position.z, ...prop });
      }
      mesh.frustumCulled = false;
      this.looks.push({ mesh, heat: mesh.material as T.Material, day, shape: geometry, dayShape: dayShape ?? geometry });
      this.group.add(mesh);
      return mesh;
    };
    // Ruined buildings: walls with gaps, a little warm from the day.
    const walls: { x: number; z: number; y: number; w: number; h: number; a: number }[] = [];
    for (let i = 0; i < 11; i++) {
      const s = spot(7), a = r.next() * 3, w = 6 + r.next() * 6, d = 5 + r.next() * 4;
      for (const [ox, oz, len, turn] of [[0, -d / 2, w, 0], [0, d / 2, w, 0], [-w / 2, 0, d, Math.PI / 2], [w / 2, 0, d, Math.PI / 2]]) {
        const bits = Math.round(len / 0.8);
        let tall = 0.6 + r.next() * 1.8;
        for (let k = 0; k < bits; k++) {
          tall = Math.max(0.15, Math.min(2.6, tall + (r.next() - 0.52) * 1.3)); // broken tops, down to rubble
          if (r.next() < 0.14) continue;
          const t = ((k + 0.5) / bits - 0.5) * len, lx = ox + Math.cos(turn) * t, lz = oz - Math.sin(turn) * t;
          const x = s.x + lx * Math.cos(a) + lz * Math.sin(a), z = s.z - lx * Math.sin(a) + lz * Math.cos(a);
          const h = tall;
          walls.push({ x, z, y: height(x, z), w: len / bits + 0.14, h, a: a + turn + (r.next() - 0.5) * 0.12 });
          if (r.next() < 0.5) walls.push({ x: x + (r.next() - 0.5) * 2.6, z: z + (r.next() - 0.5) * 2.6, y: height(x, z), w: 0.3 + r.next() * 0.5, h: 0.1 + r.next() * 0.3, a: r.next() * 3 });
        }
      }
    }
    let next = 0;
    place([wall()], new T.BoxGeometry(1, 1, 1), walls.length, () => 0.075 + r.next() * 0.045, (o) => {
      const q = walls[next++]; o.position.set(q.x, q.y + q.h / 2 - 0.4, q.z); o.scale.set(q.w, q.h + 0.8, 0.55); o.rotation.y = q.a;
      return { wide: q.w / 2, tall: q.h, solid: true, box: true };
    });
    // Boulders: a ball with flat faces broken off it, and rough all over.
    for (let kind = 0; kind < 3; kind++) {
      const cuts = Array.from({ length: 11 }, () => ({ n: new T.Vector3(r.next() - 0.5, r.next() * 0.9 - 0.3, r.next() - 0.5).normalize(), at: 0.55 + r.next() * 0.3 }));
      const ball = new T.IcosahedronGeometry(1, 5);
      ball.deleteAttribute('normal'); ball.deleteAttribute('uv');
      const boulder = mergeVertices(ball), p = boulder.attributes.position, v = new T.Vector3();
      const temp = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        for (const c of cuts) { const over = v.dot(c.n) - c.at; if (over > 0) v.addScaledVector(c.n, -over * 0.93); }
        const bump = at(v.x * 9 + 90 + kind * 31, v.z * 9 + v.y * 7 + 90) - 0.5;
        v.multiplyScalar(1 + bump * 0.22);
        p.setXYZ(i, v.x, v.y * 0.85, v.z);
        temp[i] = 0.85 + bump * 1.3 + v.y * 0.15;
      }
      boulder.computeVertexNormals();
      place([rock()], boulder, 48, () => 0.05 + r.next() * 0.04, (o) => {
        const q = 0.4 + r.next() ** 3 * 1.9, s = spot(q * 1.3);
        o.position.set(s.x, s.y + q * 0.1, s.z); o.scale.set(q * (0.8 + r.next() * 0.8), q, q); o.rotation.y = r.next() * 6.3;
        return { wide: q, tall: q * 0.8, solid: true };
      }, temp);
    }
    // Scrub: small dark tufts.
    const small = bush().scale(0.7, 0.7, 0.7);
    small.setAttribute('temp', new T.BufferAttribute(new Float32Array(small.attributes.position.count).fill(1), 1));
    place([scrub(), small], new T.ConeGeometry(0.45, 0.9, 5), 260, () => 0.09 + r.next() * 0.1, (o) => {
      const s = spot(); o.position.set(s.x, s.y + 0.25, s.z); o.scale.setScalar(0.4 + r.next()); o.rotation.set(r.next() * 0.5, r.next() * 6, r.next() * 0.5);
    });
    // Conifers: drooping branches that read as round, ragged crowns from above.
    const limbs: T.BufferGeometry[] = [];
    for (let k = 0; k < 5; k++) for (let i = 0; i < 13; i++) {
      const long = (1.9 - k * 0.34) * (0.7 + r.next() * 0.5);
      limbs.push(new T.ConeGeometry(0.27 - k * 0.025, long, 3).translate(0, long / 2, 0).rotateZ(-1.85 - r.next() * 0.25).rotateY((i / 9) * 6.283 + k * 0.37 + r.next() * 0.3).translate(0, 0.9 + k * 0.42, 0));
    }
    const tree = mergeGeometries(limbs)!;
    this.conifers = place([woods(0.055)], tree, 110, () => 0.04 + r.next() * 0.035, (o) => {
      const q = 0.6 + r.next() * 0.75, s = spot(q);
      o.position.set(s.x, s.y - 0.1, s.z); o.scale.set(q, q * (0.9 + r.next() * 0.5), q); o.rotation.set((r.next() - 0.5) * 0.2, r.next() * 6.3, (r.next() - 0.5) * 0.2);
      return { wide: 1.2 * q, tall: 3 * q, solid: false };
    });
    const own = this.props.filter((p) => p.mesh === this.conifers), grow = new Rng(9), kinds: TreeKind[] = ['spruce', 'old', 'young', 'spruce', 'dead', 'pine'], c = new T.Color();
    kinds.forEach((kind, k) => {
      const list = own.filter((_, i) => i % 11 % 7 % kinds.length === k), mesh = new T.InstancedMesh(conifer(grow, kind).scale(0.85, kind === 'young' ? 0.8 : 0.58, 0.85), woods(0.055), list.length);
      list.forEach((p, i) => { p.twin = { mesh, index: i }; mesh.setMatrixAt(i, p.matrix); this.conifers.getColorAt(p.index, c); mesh.setColorAt(i, c); });
      mesh.frustumCulled = false; mesh.visible = false; this.pines.push(mesh); this.group.add(mesh);
    });
  }
}
