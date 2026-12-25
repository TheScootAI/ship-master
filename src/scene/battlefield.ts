import * as T from 'three/webgpu';
import { Fn, cameraViewMatrix, float, max, mx_noise_float, normalView, positionViewDirection, positionWorld, smoothstep, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOTS, LaserRun, type Bot, type BotKind } from '../game/laser';
import { Rng } from '../game/rng';
import { DIVER, MODELS, bodyMaterial, sunward, type BotModel } from './bots3d';
import { paintGlow } from './displays';
import { Terrain, type Track } from './terrain';

const FOV = 26;
const TILT = 0.36; // how far the gunship looks off straight-down, in radians
const MAX_PER_KIND = 12;
const CHUNKS = 300, SPARKS = 460, SMOKE = 200, TRACERS = 26, SHADES = 48;
const RED = new T.Color(1.5, 0.3, 0.1), GONE = new T.Color(0.09, 0.09, 0.09);
/** Squad colors by place: 1 red, 2 blue, 3 green, 4 purple. The tags use the same ones, in style.css. */
const PLAYER = [new T.Color(1.5, 0.05, 0.09), new T.Color(0.1, 0.5, 1.9), new T.Color(0.1, 1.2, 0.12), new T.Color(0.85, 0.14, 1.8)];

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; grow: number; heat: number; spin: number; drag: number; fall: number; r: number; g: number; b: number; streak: boolean }

/** A fixed pool of flying things drawn in one go. */
class Swarm {
  readonly mesh: T.InstancedMesh;
  private bits: Bit[] = [];
  private next = 0;
  private o = new T.Object3D();
  private c = new T.Color();
  private v = new T.Vector3();
  private turn = new T.Quaternion();
  constructor(geometry: T.BufferGeometry, material: T.Material, private count: number, private facing: boolean) {
    this.mesh = new T.InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.o.scale.setScalar(0);
    this.o.updateMatrix();
    for (let i = 0; i < count; i++) { this.mesh.setMatrixAt(i, this.o.matrix); this.mesh.setColorAt(i, this.c.setScalar(0)); }
  }
  clear(): void { this.bits = []; this.next = 0; this.write(null); }
  add(b: Partial<Bit>): void {
    this.bits[this.next] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 1, grow: 0, heat: 1, spin: 0, drag: 0, fall: 0, r: 1, g: 1, b: 1, streak: false, ...b };
    this.next = (this.next + 1) % this.count;
  }
  update(dt: number, camera: T.Camera, floor: ((x: number, z: number) => number) | null, shade: (b: Bit, t: number) => number): void {
    for (const b of this.bits) {
      b.age += dt;
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow; b.vz *= slow; b.vy = b.vy * slow - b.fall * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (!floor || b.y >= floor(b.x, b.z) + b.size * 0.3) continue;
      b.y = floor(b.x, b.z) + b.size * 0.3;
      b.vy = Math.abs(b.vy) * 0.3; b.vx *= 0.5; b.vz *= 0.5; b.spin *= 0.5;
      if (b.vy < 0.6) { b.vy = 0; b.vx = b.vz = b.spin = 0; b.fall = 0; }
    }
    this.write(camera, shade);
  }
  private write(camera: T.Camera | null, shade?: (b: Bit, t: number) => number): void {
    const { o, c, mesh } = this;
    for (let i = 0; i < this.count; i++) {
      const b = this.bits[i];
      if (!b || b.age >= b.life || !shade) { o.scale.setScalar(0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); continue; }
      const t = b.age / b.life, s = shade(b, t);
      o.position.set(b.x, b.y, b.z);
      const q = b.size + b.grow * Math.sqrt(t);
      if (this.facing && camera) {
        o.scale.setScalar(q);
        o.quaternion.copy(camera.quaternion);
        if (b.streak) { // drawn out along the way it flies
          const v = this.v.set(b.vx, b.vy, b.vz).applyQuaternion(this.turn.copy(camera.quaternion).invert());
          o.rotateZ(Math.atan2(v.y, v.x));
          o.scale.set(q * (1 + Math.hypot(v.x, v.y) * 0.22), q * 0.55, 1);
        }
      } else { o.scale.set(q * (0.6 + (i % 5) * 0.4), q * (0.35 + (i % 3) * 0.3), q); o.rotation.set(b.spin * b.age + i, i * 2.4, b.spin * b.age * 0.7); }
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.setRGB(b.r * s, b.g * s, b.b * s));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }
}

interface Crowd { model: BotModel; body: T.InstancedMesh; legs: T.InstancedMesh | null; saws: T.InstancedMesh | null; top: T.InstancedMesh | null }

/** The ground under the ship, seen by the gunship camera, while the laser burns. */
export class Battlefield {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 10, 400);
  /** The same view cut to the shape of a crew monitor, for the zoom in. */
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 1, 10, 400);
  /** Brief white-out from an explosion. */
  readonly flash = uniform(0);
  private glow = paintGlow();
  private terrain = new Terrain();
  private crowds = new Map<BotKind, Crowd>();
  private diver: Crowd;
  private chunks: Swarm;
  private sparks: Swarm;
  private smoke: Swarm;
  private tracers: T.InstancedMesh;
  private shade: T.InstancedMesh; // soft shadows under everything that walks
  private beam = new T.Group();
  private power = uniform(0);
  private spot: T.Mesh;
  private aim = new T.Group();
  private leash: T.Mesh;
  private charge: T.Mesh;
  private boxes: { group: T.Group; mat: T.MeshBasicMaterial }[] = [];
  private run: LaserRun | null = null;
  private lastTime = 0;
  private shake = 0;
  private dice = new Rng(4);
  private fuses: { at: number; where: T.Vector3; size: number }[] = []; // explosions still to come
  private seen = new Set<Bot>();
  private burnedSeen = new Set<string>();
  private look = new T.Vector3();
  private distance = 100;
  private slide = 0;
  private size = { w: 1, h: 1 };
  /** Pixels at the top and bottom of the page covered by readouts. */
  clear = { top: 74, bottom: 70 };

  constructor() {
    const { scene } = this;
    scene.background = new T.Color(0x070707);
    scene.add(this.terrain.group);
    const crowd = (model: BotModel, count: number): Crowd => {
      const many = (g: T.BufferGeometry | undefined, n: number) => {
        if (!g) return null;
        const m = new T.InstancedMesh(g, bodyMaterial(), n);
        m.frustumCulled = false;
        for (let i = 0; i < n; i++) m.setColorAt(i, new T.Color(1, 1, 1));
        scene.add(m);
        return m;
      };
      return { model, body: many(model.body, count)!, legs: many(model.leg, count * 2), saws: many(model.saw, count * 2), top: many(model.top, count) };
    };
    for (const kind of Object.keys(MODELS) as BotKind[]) this.crowds.set(kind, crowd(MODELS[kind](), MAX_PER_KIND));
    this.diver = crowd(DIVER(), PLAYER.length);

    const glowMap = new T.CanvasTexture(this.glow);
    const adding = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: false } as const;
    const puff = new T.MeshBasicNodeMaterial(adding);
    // Torn by noise fixed to the place, so no two puffs are the same round blob.
    puff.opacityNode = texture(glowMap, uv()).a.pow(1.35).mul(smoothstep(-0.55, 0.5, mx_noise_float(positionWorld.mul(1.15)).add(mx_noise_float(positionWorld.mul(3)).mul(0.5)))).mul(1.15);
    // Torn plate: a slab with its corners knocked about.
    const shard = new T.BoxGeometry(1, 0.4, 1.3).toNonIndexed(), sp = shard.attributes.position;
    const bend = (v: number, k: number) => 0.38 * Math.sin(v * 7.3 + k * 2.1);
    for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), k = x * 2 + y * 9 + z * 5; sp.setXYZ(i, x + bend(k, 1), y + bend(k, 2) * 0.6, z + bend(k, 3)); }
    shard.computeVertexNormals();
    shard.setAttribute('temp', new T.BufferAttribute(new Float32Array(sp.count).fill(1), 1));
    this.chunks = new Swarm(shard, bodyMaterial(), CHUNKS, false);
    const dark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x000000 });
    dark.opacityNode = texture(glowMap, uv()).a.pow(0.6).mul(0.85);
    this.shade = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), dark, SHADES);
    this.shade.frustumCulled = false;
    scene.add(this.shade);
    this.sparks = new Swarm(new T.PlaneGeometry(1, 1), puff, SPARKS, true);
    this.smoke = new Swarm(new T.PlaneGeometry(1, 1), puff, SMOKE, true);
    this.tracers = new T.InstancedMesh(new T.BoxGeometry(0.16, 0.16, 1.8), new T.MeshBasicMaterial({ color: new T.Color(3, 2.6, 2.2) }), TRACERS);
    this.tracers.frustumCulled = false;
    scene.add(this.chunks.mesh, this.smoke.mesh, this.sparks.mesh, this.tracers);

    // The beam: white core, orange sheath, deep red skin, all torn by noise rushing down it.
    this.beam.rotation.set(-0.16, 0, -0.1);
    const lean = new T.Vector3(0, 1, 0).applyEuler(this.beam.rotation);
    const tall = 90, heat = new T.MeshBasicNodeMaterial(adding);
    // Only its near wall is drawn, which would reach the ground in front of the pool, so it fades out above that.
    heat.colorNode = Fn(() => {
      // -1 to 1 across the beam, however steeply the camera looks along it.
      const along = cameraViewMatrix.mul(vec4(lean.x, lean.y, lean.z, 0)).xyz;
      const side = normalView.dot(along.cross(positionViewDirection).normalize());
      const facing = float(1).sub(side.mul(side)).max(0).sqrt();
      const down = uv().y.mul(tall);
      const rush = mx_noise_float(vec2(side.mul(2.2), down.mul(0.34).add(time.mul(19))));
      const fine = mx_noise_float(vec2(side.mul(6), down.mul(0.9).add(time.mul(34))));
      const off = side.abs().add(rush.mul(0.13)).add(fine.mul(0.06));
      const core = float(1).sub(smoothstep(0.1, 0.27, off));
      const sheath = float(1).sub(smoothstep(0.16, 0.55, off));
      const skin = max(float(1).sub(off), 0).pow(1.7);
      const strand = (k: number, turn: number, wide: number) => float(0.011).div(side.sub(down.mul(k).add(time.mul(turn)).sin().mul(wide)).abs().add(0.012));
      const strands = strand(0.42, 23, 0.42).add(strand(-0.31, -17, 0.34)).add(strand(0.6, 31, 0.24)).min(1.4).mul(facing);
      const c = vec3(0.62, 0.055, 0.015).mul(skin).add(vec3(1.5, 0.5, 0.04).mul(sheath).mul(rush.mul(0.6).add(0.9))).add(vec3(2.4, 2.1, 1.7).mul(core)).add(vec3(1.5, 0.62, 0.2).mul(strands));
      return c.mul(smoothstep(0.012, 0.075, uv().y)).mul(float(1).sub(uv().y).mul(0.75).add(0.25)).mul(this.power);
    })();
    const column = new T.Mesh(new T.CylinderGeometry(1.75, 1.5, tall, 40, 1, true), heat);
    column.position.y = tall / 2;
    column.renderOrder = 6;
    this.beam.add(column);

    // Where it lands: a ragged molten pool lying on the ground, with shock rings running out of it.
    const pool = new T.MeshBasicNodeMaterial(adding);
    pool.colorNode = Fn(() => {
      const at = uv().sub(0.5).mul(2), d = at.length();
      const ragged = mx_noise_float(vec3(at.mul(5), time.mul(5))).mul(0.12).add(mx_noise_float(vec3(at.mul(13), time.mul(8))).mul(0.07));
      const q = d.add(ragged.mul(smoothstep(0, 0.2, d)));
      const white = float(1).sub(smoothstep(0.1, 0.19, q)), orange = float(1).sub(smoothstep(0.17, 0.3, q)), glow = max(float(1).sub(d), 0).pow(3.4);
      const ring = (shift: number) => { const t = time.mul(3.4).add(shift).fract(); return float(1).sub(smoothstep(0, 0.05, d.sub(t.mul(0.75).add(0.16)).abs())).mul(float(1).sub(t).pow(2)); };
      return vec3(2.6, 2.3, 1.9).mul(white).add(vec3(1.9, 0.5, 0.08).mul(orange)).add(vec3(0.75, 0.13, 0.03).mul(glow)).add(vec3(0.9, 0.34, 0.1).mul(ring(0).add(ring(0.5)))).mul(max(float(1).sub(d), 0).mul(6).min(1)).mul(this.power);
    })();
    this.spot = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pool);
    this.spot.renderOrder = 5;
    scene.add(this.beam, this.spot);

    // Marks drawn by the monitor, not part of the ground: always on top.
    const mark = (c: T.Color, opacity = 1) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity, depthTest: false, depthWrite: false });
    const redMat = mark(RED);
    const flat = (g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g.rotateX(-Math.PI / 2), m); o.renderOrder = 9; return o; };
    const shadeMat = mark(new T.Color(0, 0, 0), 0.6); // a dark edge keeps it readable over the beam
    const edge = flat(new T.RingGeometry(1.08, 1.48, 40), shadeMat);
    edge.renderOrder = 8;
    this.aim.add(edge, flat(new T.RingGeometry(1.2, 1.36, 40), redMat));
    for (let i = 0; i < 4; i++) { const tick = flat(new T.PlaneGeometry(0.22, 1.2), redMat); tick.position.set(Math.sin(i * Math.PI / 2) * 1.6, 0, Math.cos(i * Math.PI / 2) * 1.6); tick.rotation.y = i * Math.PI / 2; this.aim.add(tick); }
    this.leash = flat(new T.PlaneGeometry(0.16, 1), mark(RED, 0.5));
    this.charge = flat(mergeGeometries(Array.from({ length: 6 }, (_, i) => new T.RingGeometry(0.975, 1, 14, 1, (i / 6) * 6.283, 0.82)))!, mark(RED));
    this.boxes = PLAYER.map((c) => {
      const box = { group: new T.Group(), mat: mark(c) };
      scene.add(box.group);
      return box;
    });
    for (const { group, mat } of this.boxes) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (const [w, d] of [[0.9, 0.22], [0.22, 0.9]]) {
      const bar = flat(new T.PlaneGeometry(w, d), mat);
      bar.position.set(sx * (1.9 - w / 2), 0, sz * (1.9 - d / 2));
      group.add(bar);
    }
    scene.add(this.aim, this.leash, this.charge);
  }

  /** Fits the whole field between the readouts, for a page of this many pixels. */
  resize(w: number, h: number, run: LaserRun): void {
    this.size = { w, h };
    const { top, bottom } = this.clear;
    const half = Math.tan((FOV * Math.PI) / 360), clear = (h - top - bottom) / h;
    // The near edge of the ground is closer to the camera, so it needs a little more room than the middle.
    this.distance = Math.max(((run.height / 2) * 1.04) / (half * clear), ((run.width / 2) * 1.09) / (half * (w / h)));
    this.slide = ((bottom - top) / 2 / h) * 2 * half * this.distance;
    this.camera.aspect = w / h;
    this.camera.fov = FOV;
    this.camera.updateProjectionMatrix();
    // The monitor shows exactly this view in its middle.
    this.monitorCamera.aspect = 0.82 / 0.56;
    this.monitorCamera.fov = w / h < 0.82 / 0.56 ? FOV : (2 * Math.atan((half * (w / h)) / (0.82 / 0.56)) * 180) / Math.PI;
    this.monitorCamera.updateProjectionMatrix();
  }

  /** Where a page position lands on the ground, in the run's own meters. */
  toGround(x: number, y: number, run: LaserRun): { x: number; y: number } {
    const ray = new T.Vector3((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const k = -this.camera.position.y / ray.y;
    return { x: this.camera.position.x + ray.x * k + run.width / 2, y: this.camera.position.z + ray.z * k + run.height / 2 };
  }
  get metersPerPixel(): number { return (2 * Math.tan((FOV * Math.PI) / 360) * this.distance) / this.size.h; }

  /** Page position of the top of each diver's box, for their tags. */
  tagsAt(run: LaserRun): { x: number; y: number }[] {
    return run.divers.map((d) => {
      const v = this.place(run, d.x, d.y, 0.4).add(new T.Vector3(0, 0, -2.1)).project(this.camera);
      return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
    });
  }

  update(run: LaserRun, still: boolean): void {
    if (this.run !== run) this.begin(run);
    const dt = Math.max(0, Math.min(0.1, run.time - this.lastTime)), t = run.time;
    this.lastTime = t;
    const { laser: l } = run, r = run.rules.radius;
    const spot = this.place(run, l.x, l.y, 0);

    this.power.value += ((run.firing ? 0.93 + 0.07 * Math.sin(t * 53) * Math.sin(t * 37) : 0) - this.power.value) * (1 - Math.exp(-dt * 16));
    this.terrain.laserAt.value.set(spot.x, spot.z);
    this.terrain.laserOn.value = this.power.value * (1.5 + 0.2 * Math.sin(t * 61));
    this.terrain.gain.value = 1 - this.power.value * 0.22 - this.flash.value * 0.5;
    this.terrain.burn(dt, run.firing ? { x: spot.x, z: spot.z, radius: r } : null);
    this.beam.visible = this.spot.visible = this.power.value > 0.01;
    this.beam.position.copy(spot);
    const wide = r * (1 + 0.05 * Math.sin(t * 131) + 0.04 * Math.sin(t * 87));
    this.beam.scale.set(wide, 1, wide);
    this.spot.position.copy(spot).add(new T.Vector3(0, 0.3, 0));
    this.spot.scale.setScalar(r * 7);
    if (run.firing && dt > 0) this.spray(run, spot, dt);

    for (const b of run.bots) if (b.diedAt !== null && !this.seen.has(b)) { this.seen.add(b); this.destroy(this.place(run, b.x, b.y, 0), BOTS[b.kind].size, t); }
    for (const d of run.divers) if (d.burnedAt !== null && !this.burnedSeen.has(d.tag)) { this.burnedSeen.add(d.tag); this.explode(this.place(run, d.x, d.y, 0), 0.8); }
    for (const f of this.fuses) if (t >= f.at) this.explode(f.where, f.size);
    this.fuses = this.fuses.filter((f) => t < f.at);
    this.poseBots(run, t);
    this.poseDivers(run, t);
    this.shoot(run, t);
    this.marks(run, spot, t);

    this.shake *= Math.exp(-dt * 5);
    this.flash.value *= Math.exp(-dt * 7);
    this.fly(t, still);
    const floor = (x: number, z: number) => this.terrain.heightAt(x, z);
    this.chunks.update(dt, this.camera, floor, (b) => 0.035 + b.heat * Math.exp(-b.age * 1.5));
    this.sparks.update(dt, this.camera, null, (_b, q) => (1 - q) ** 1.6);
    this.smoke.update(dt, this.camera, null, (_b, q) => Math.min(1, q * 8) * (1 - q) ** 1.5);
  }

  private begin(run: LaserRun): void {
    this.run = run;
    this.lastTime = run.time;
    this.seen.clear();
    this.burnedSeen.clear();
    this.fuses = [];
    this.shake = this.power.value = this.flash.value = 0;
    this.dice = new Rng(run.seed);
    this.terrain.reset(run.seed, this.tracks(run));
    this.chunks.clear(); this.sparks.clear(); this.smoke.clear();
  }

  /** Where everyone will walk if nobody stops them, found by playing the run through ahead of time. */
  private tracks(run: LaserRun): Track[] {
    const ahead = new LaserRun(run.level, run.seed, '', run.wide), out: Track[] = [];
    for (let tick = 0; !ahead.over; ahead.step(), tick++) {
      if (tick % 20) continue;
      for (const b of ahead.bots) out.push({ x: b.x - run.width / 2, z: b.y - run.height / 2, radius: BOTS[b.kind].size });
    }
    // The squad runs all over its camp, so nothing solid stands there. They can pass under trees.
    out.push({ x: run.camp.x - run.width / 2, z: run.camp.y - run.height / 2, radius: 13, solidOnly: true });
    return out;
  }

  private place(run: LaserRun, x: number, y: number, up: number): T.Vector3 {
    const wx = x - run.width / 2, wz = y - run.height / 2;
    return new T.Vector3(wx, this.terrain.heightAt(wx, wz) + up, wz);
  }

  /** The gunship circles slowly, so nothing ever sits quite still. */
  private fly(t: number, still: boolean): void {
    const sway = still ? 0 : 1, a = 0.05 * Math.sin(t * 0.21) * sway, tilt = TILT + 0.02 * Math.sin(t * 0.33) * sway;
    const s = still ? 0 : this.shake;
    this.look.set(0.4 * Math.sin(t * 0.4) * sway + s * Math.sin(t * 83), 0, this.slide + 0.4 * Math.cos(t * 0.31) * sway + s * Math.sin(t * 71));
    for (const c of [this.camera, this.monitorCamera]) {
      c.position.set(this.look.x + Math.sin(a) * Math.sin(tilt) * this.distance, Math.cos(tilt) * this.distance, this.look.z + Math.cos(a) * Math.sin(tilt) * this.distance);
      c.lookAt(this.look);
      c.updateMatrixWorld();
    }
  }

  private poseBots(run: LaserRun, t: number): void {
    const index = new Map<BotKind, number>(), flat = new T.Object3D();
    let shades = 0;
    const shadow = (x: number, y: number, size: number, tall: number) => {
      if (shades >= SHADES) return;
      flat.position.copy(this.place(run, x, y, 0.7)).add(new T.Vector3(-sunward.value.x, 0, -sunward.value.z).multiplyScalar(tall * 1.1));
      flat.scale.setScalar(size); flat.updateMatrix();
      this.shade.setMatrixAt(shades++, flat.matrix);
    };
    for (const d of run.divers) shadow(d.x, d.y, 3, 1);
    for (const b of run.bots) {
      const i = index.get(b.kind) ?? 0;
      index.set(b.kind, i + 1);
      const cooked = Math.min(1, b.heat / BOTS[b.kind].burn), dead = b.diedAt === null ? -1 : t - b.diedAt;
      const glow = dead < 0 ? 1.05 + cooked * 1.6 : 0.045 + 3 * Math.exp(-dead * 1.7);
      const at = this.place(run, b.x, b.y, 0);
      if (cooked > 0 && dead < 0) at.x += 0.08 * Math.sin(t * 70 + b.x);
      const size = BOTS[b.kind].size;
      shadow(b.x, b.y, 1.6 + size * 3.6, dead < 0 ? 0.8 + size : 0.4);
      this.pose(this.crowds.get(b.kind)!, i, at, b.face, b.walked, glow, dead, t);
    }
    this.shade.count = shades;
    this.shade.instanceMatrix.needsUpdate = true;
    for (const [kind, c] of this.crowds) this.show(c, index.get(kind) ?? 0);
  }

  private poseDivers(run: LaserRun, t: number): void {
    run.divers.forEach((d, i) => {
      const dead = d.burnedAt === null ? -1 : t - d.burnedAt;
      this.pose(this.diver, i, this.place(run, d.x, d.y, 0), d.face, d.walked, dead < 0 ? 1 : 0.06 + 2 * Math.exp(-dead * 1.5), dead, t, PLAYER[i]);
    });
    this.show(this.diver, run.divers.length);
  }

  private pose(c: Crowd, i: number, at: T.Vector3, face: number, walked: number, glow: number, dead: number, t: number, cast?: T.Color): void {
    const { model } = c, base = new T.Object3D(), part = new T.Object3D(), tint = new T.Color().setScalar(glow);
    if (cast && dead < 0) tint.setRGB(0.5 + cast.r * 0.75, 0.5 + cast.g * 0.75, 0.5 + cast.b * 0.75).multiplyScalar(glow);
    // Dice that always fall the same way for this body.
    const odd = (k: number) => { const v = Math.sin(i * 12.9 + k * 78.2 + model.legX * 40) * 43758.5; return v - Math.floor(v) - 0.5; };
    const size = model.scale ?? 1, thrown = dead < 0 ? 0 : 1 - Math.exp(-dead * 5);
    base.position.copy(at);
    base.rotation.set(0, -face, 0);
    const swing = Math.sin((walked / Math.max(0.3, model.stride)) * 1.6);
    base.scale.setScalar(size);
    if (dead >= 0) { // blown open: the body caves in, and the rest lands around it
      base.rotation.set(model.leg ? -1.1 * thrown : 0.06 * thrown, -face + odd(1) * 1.4 * thrown, odd(2) * (model.leg ? 0.9 : 0.12) * thrown);
      base.scale.set(size, size * (1 - 0.5 * thrown), size);
      base.position.y += model.leg ? 0.15 : -0.2 * thrown;
    } else if (model.leg) base.position.y += Math.abs(swing) * 0.06 * model.hip;
    base.updateMatrix();
    c.body.setMatrixAt(i, base.matrix); c.body.setColorAt(i, tint);
    /** Lands a torn-off part some way from the body. */
    const fling = (k: number, reach: number, lift: number) => {
      const a = odd(k) * 6.283, far = reach * (0.7 + odd(k + 1) * 0.6) * thrown, up = Math.max(0, Math.sin(Math.min(1, dead * 1.8) * Math.PI)) * reach * 0.8;
      part.position.set(at.x + Math.cos(a) * far, at.y + up + lift, at.z + Math.sin(a) * far);
      part.rotation.set(1.45 * thrown + odd(k + 2) * 0.5, odd(k + 3) * 6 * thrown, odd(k + 4) * 1.2 * thrown);
      part.scale.setScalar(size);
      part.updateMatrix();
      return part.matrix;
    };
    if (c.top) {
      if (dead < 0) c.top.setMatrixAt(i, base.matrix);
      else if (c === this.crowds.get('tank')) { // the turret goes up and comes down beside the hull
        const a = odd(5) * 6.283, up = Math.max(0, Math.sin(Math.min(1, dead * 1.3) * Math.PI)) * 5;
        part.position.set(at.x + Math.cos(a) * 3.2 * thrown, at.y + up - 1.3 * thrown, at.z + Math.sin(a) * 3.2 * thrown);
        part.rotation.set(0.25 * thrown, -face + 2.2 * thrown, 0.4 * thrown); part.scale.setScalar(1); part.updateMatrix();
        c.top.setMatrixAt(i, part.matrix);
      } else { // a roof falls in
        const drop = Math.min(1, Math.max(0, dead - 0.7) * 2.2) ** 2;
        part.position.copy(at); part.position.y -= 2.6 * drop; part.rotation.set(0.3 * drop, -face, -0.24 * drop); part.scale.setScalar(1); part.updateMatrix();
        c.top.setMatrixAt(i, part.matrix);
      }
      c.top.setColorAt(i, tint);
    }
    for (const s of [0, 1]) {
      const side = s ? 1 : -1;
      if (c.legs) {
        if (dead < 0) { part.scale.setScalar(1); part.position.set(side * model.legX, model.hip, 0); part.rotation.set(swing * side * 0.5, 0, 0); part.updateMatrix(); part.matrix.premultiply(base.matrix); } else fling(10 + s * 7, model.hip * 1.5, 0.2);
        c.legs.setMatrixAt(i * 2 + s, part.matrix); c.legs.setColorAt(i * 2 + s, tint);
      }
      if (c.saws) {
        if (dead < 0) { part.scale.setScalar(1); part.position.set(side * 0.85, 1.55, -1.5); part.rotation.set(0, t * 24 * side, 0); part.updateMatrix(); part.matrix.premultiply(base.matrix); } else fling(30 + s * 7, 2.6, 0.15);
        c.saws.setMatrixAt(i * 2 + s, part.matrix); c.saws.setColorAt(i * 2 + s, tint);
      }
    }
  }

  private show(c: Crowd, n: number): void {
    for (const [m, k] of [[c.body, 1], [c.legs, 2], [c.saws, 2], [c.top, 1]] as const) if (m) { m.count = n * k; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
  }

  /** Bots and divers in range of each other trade shots. */
  private shoot(run: LaserRun, t: number): void {
    const o = new T.Object3D();
    let n = 0;
    const shot = (a: { x: number; y: number }, b: { x: number; y: number }, beat: number, wild: number) => {
      if (n >= TRACERS || beat > 0.3) return;
      const from = this.place(run, a.x, a.y, 1.4), to = this.place(run, b.x + wild, b.y, 0.8);
      o.position.lerpVectors(from, to, 0.1 + (beat / 0.3) * 0.85); o.lookAt(to); o.updateMatrix();
      this.tracers.setMatrixAt(n++, o.matrix);
    };
    const closest = <P extends { x: number; y: number }>(list: P[], to: { x: number; y: number }, reach: number): P | null => {
      let best: P | null = null, near = reach;
      for (const p of list) { const d = Math.hypot(p.x - to.x, p.y - to.y); if (d < near) { near = d; best = p; } }
      return best;
    };
    const divers = run.divers.filter((d) => d.burnedAt === null), bots = run.bots.filter((b) => b.diedAt === null);
    if (t > 1.5) {
      bots.forEach((b, i) => {
        const at = BOTS[b.kind].speed ? closest(divers, b, 13) : null;
        if (at) shot(b, at, (t * 1.6 + i * 0.37) % 1, 0.8 * Math.sin(i * 5 + Math.floor(t * 1.6)));
      });
      divers.forEach((d, i) => {
        const at = closest(bots, d, 17);
        if (at) shot(d, at, (t * 3.1 + i * 0.29) % 1, 0.9 * Math.sin(i * 3 + Math.floor(t * 3.1)));
      });
    }
    this.tracers.count = n;
    this.tracers.visible = n > 0;
    this.tracers.instanceMatrix.needsUpdate = true;
  }

  private marks(run: LaserRun, spot: T.Vector3, t: number): void {
    const at = this.place(run, run.aim.x, run.aim.y, 0.4), gap = at.distanceTo(spot), r = run.rules.radius;
    this.aim.visible = !run.ended;
    this.aim.position.copy(at);
    this.leash.visible = !run.ended && gap > r + 1.6;
    if (this.leash.visible) {
      const len = gap - r - 1.4, dir = at.clone().sub(spot).normalize();
      this.leash.position.copy(spot).addScaledVector(dir, r + len / 2);
      this.leash.rotation.y = Math.atan2(dir.x, dir.z);
      this.leash.scale.set(1, 1, len);
    }
    const p = Math.min(1, t / 1.5);
    this.charge.visible = !run.firing && !run.ended;
    this.charge.position.copy(spot).y += 0.4;
    this.charge.scale.setScalar(r + 11 * (1 - p) ** 1.6);
    this.boxes.forEach(({ group, mat }, i) => {
      const d = run.divers[i];
      group.position.copy(this.place(run, d.x, d.y, 0.4));
      mat.color.copy(d.burnedAt === null ? PLAYER[i] : GONE);
    });
  }

  /** Sparks and steam where the beam meets the ground. */
  private spray(run: LaserRun, at: T.Vector3, dt: number): void {
    const d = this.dice, r = run.rules.radius;
    for (let n = (run.biting ? 190 : 80) * dt + d.next(); n > 1; n--) {
      const a = d.next() * 6.283, out = 7 + d.next() * (run.biting ? 24 : 15);
      this.sparks.add({ x: at.x + Math.cos(a) * r * 0.5, y: at.y + 0.4, z: at.z + Math.sin(a) * r * 0.5, vx: Math.cos(a) * out, vy: 5 + d.next() * 13, vz: Math.sin(a) * out, life: 0.25 + d.next() * 0.45, size: 0.3 + d.next() * 0.35, fall: 26, drag: 1.2, r: 2.6, g: 1, b: 0.25, streak: true });
    }
    for (let n = 34 * dt + d.next(); n > 1; n--) { // dust pushed out along the ground
      const a = d.next() * 6.283, out = 5 + d.next() * 5;
      this.smoke.add({ x: at.x + Math.cos(a) * r, y: at.y + 0.5, z: at.z + Math.sin(a) * r, vx: Math.cos(a) * out, vy: 0.8 + d.next() * 1.5, vz: Math.sin(a) * out, life: 0.7 + d.next() * 0.9, size: 1.1, grow: 4, drag: 2.2, r: 0.15, g: 0.085, b: 0.055 });
    }
  }

  /** The bigger it is, the longer it goes on blowing up. */
  private destroy(at: T.Vector3, size: number, t: number): void {
    this.explode(at, size);
    const more = size > 3 ? 6 : size > 2.5 ? 3 : size > 1.5 ? 1 : 0;
    for (let i = 0; i < more; i++) this.fuses.push({ at: t + 0.16 + i * 0.17, where: at.clone().add(new T.Vector3((this.dice.next() - 0.5) * size * 1.7, 0.5, (this.dice.next() - 0.5) * size * 1.7)), size: i === more - 1 ? size : size * 0.45 });
  }

  private explode(at: T.Vector3, size: number): void {
    const d = this.dice, big = size > 1.5;
    this.shake = Math.max(this.shake, size * 0.17);
    this.flash.value = Math.max(this.flash.value, big ? size * 0.12 : 0.05);
    const glow = (life: number, across: number, grow: number, [r, g, b]: number[]) => this.sparks.add({ x: at.x, y: at.y + size, z: at.z, life, size: across, grow, r, g, b });
    glow(0.1, size * 4.5, size, [2.4, 2, 1.6]); // a white pop
    glow(0.5, size * 3.5, size * 4, [1, 0.27, 0.05]);
    for (let i = 0; i < 6 + size * 6; i++) { // fireball, ragged because every puff flies its own way
      const a = d.next() * 6.283, s = size * (0.8 + d.next() * 2.4), hot = d.next();
      this.sparks.add({ x: at.x + Math.cos(a) * size * 0.4, y: at.y + size * 0.6, z: at.z + Math.sin(a) * size * 0.4, vx: Math.cos(a) * s * 3.4, vy: 2 + d.next() * size * 4, vz: Math.sin(a) * s * 3.4, life: 0.35 + d.next() * 0.55, size: size * (0.7 + d.next() * 0.8), grow: size * 1.7, drag: 4, r: 1.5 + hot, g: 0.42 + hot * 0.9, b: 0.08 + hot * 0.5 });
    }
    for (let i = 0; i < 10 + size * 14; i++) { // burning bits with tails
      const a = d.next() * 6.283, s = 9 + d.next() * 20;
      this.sparks.add({ x: at.x, y: at.y + 1, z: at.z, vx: Math.cos(a) * s, vy: 6 + d.next() * 14, vz: Math.sin(a) * s, life: 0.4 + d.next() * 0.7, size: 0.28 + d.next() * 0.3, fall: 24, drag: 0.9, r: 2.6, g: 1.2, b: 0.4, streak: true });
    }
    for (let i = 0; i < 3 + size * 5; i++) {
      const a = d.next() * 6.283, s = 2 + d.next() * 5 * Math.sqrt(size);
      this.chunks.add({ x: at.x, y: at.y + size * 0.8, z: at.z, vx: Math.cos(a) * s, vy: 5 + d.next() * 8, vz: Math.sin(a) * s, life: 60, size: size ** 0.7 * (0.08 + d.next() ** 2 * 0.22), heat: 1 + d.next() * 1.6, spin: 5 + d.next() * 9, fall: 22 });
    }
    for (let i = 0; i < 5 + size * 4; i++) { // smoke: warm at first, then thin and grey, drifting off
      const v = 0.1 + d.next() * 0.08;
      this.smoke.add({ x: at.x + (d.next() - 0.5) * size * 2, y: at.y + size, z: at.z + (d.next() - 0.5) * size * 2, vx: 1.2 + d.next() * 1.6, vy: 1.5 + d.next() * 3, vz: -1.4 + d.next(), life: 1.4 + d.next() * 2.2, size: size * 1.1, grow: size * 4, drag: 0.4, r: v * 1.15, g: v * 0.95, b: v * 0.85 });
    }
  }
}
