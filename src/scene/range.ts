import * as T from 'three/webgpu';
import { Fn, color, float, mix, positionGeometry, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { DrillRun, Figure, Target } from '../game/drill';
import type { Point } from '../game/parts';
import { Rng } from '../game/rng';
import { reflections } from './contact';
import { block, finish, kit, patches, stencil } from './gear';
import { fuse } from './fuse';
import { smooth } from './planet';
import { GUN, Sentry } from './sentry';
import { SCALE, SIZE, Targets, type Plate } from './targets';

const FOV = 27;
const STEP = { up: 3.95, back: 3.1 }; // from one row of plates to the next
const EDGE = 0.42; // how far the plates stand behind the edge of their step
const POST = { x: 0, z: 10.2, floor: -1.1 }; // where the sentry stands
const WIDE = 26; // half the width of the range
const RISE = 0.13, SINK = 0.17, DROP = 0.3, FLIGHT = 0.05; // seconds
/** What has to fit in the picture: across, and from the bottom to the top, at the plates. */
const FRAME = { tall: { w: 9.5, low: -4.7, high: 11.7, eye: 9.6, far: 36 }, wide: { w: 20.8, low: -3.5, high: 7.7, eye: 5.4, far: 36 } };
const ROUNDS = 4, BETWEEN = 0.048; // to a burst
const COOL = new T.Color(0.45, 0.56, 0.6), ALARM = new T.Color(0.95, 0.1, 0.035), PALE = new T.Color(0.25, 0.27, 0.272), LIT = new T.Color(2.4, 2.5, 2.4), OUT = new T.Color(0.1, 0.05, 0.045);

export interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; spin: number }
/** Many of one small thing, drawn in one go. */
export class Bits {
  readonly mesh: T.InstancedMesh;
  private list: Bit[] = [];
  private next = 0;
  private o = new T.Object3D();
  private idle = false;
  constructor(g: T.BufferGeometry, m: T.Material, private count: number, private shape: (o: T.Object3D, b: Bit) => void) {
    this.mesh = new T.InstancedMesh(g, m, count);
    this.mesh.frustumCulled = false;
    this.clear();
  }
  add(b: Partial<Bit>): void { this.list[this.next] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 1, spin: 0, ...b }; this.next = (this.next + 1) % this.count; this.idle = false; }
  clear(): void { this.list = []; this.next = 0; this.idle = false; this.update(0, 0); }
  /** Only what is in the air goes to the graphics chip, and nothing at all while there is none. One always stays, as small as a point, so that its shaders are ready. */
  update(dt: number, fall: number, floor = -Infinity): void {
    if (this.idle) return;
    const { o, mesh } = this; let n = 0, waits = false;
    for (const b of this.list) {
      b.age += dt;
      if (b.age > 0) {
        b.vy -= fall * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        if (b.y < floor) { b.y = floor; b.vy = Math.abs(b.vy) * 0.32; b.vx *= 0.55; b.vz *= 0.55; b.spin *= 0.4; if (b.vy < 0.5) b.vy = b.vx = b.vz = b.spin = 0; }
      }
      if (b.age < 0) { waits = true; continue; }
      if (b.age >= b.life) continue;
      o.position.set(b.x, b.y, b.z); o.scale.setScalar(b.size); this.shape(o, b); o.updateMatrix(); mesh.setMatrixAt(n++, o.matrix);
    }
    if (!n) { o.scale.setScalar(0); o.updateMatrix(); mesh.setMatrixAt(0, o.matrix); this.idle = !waits; }
    mesh.count = Math.max(1, n); mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Years of practice, as light and dark around the middle grey: dents, scrapes and where the paint has run. */
function paintScars(): HTMLCanvasElement {
  const c = document.createElement('canvas'), r = new Rng(41);
  c.width = 2560; c.height = 632; // 160 to a meter, five panels before it repeats
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 42; i++) { // runs and stains
    const x = r.next() * c.width, y = r.next() * 260, w = 5 + r.next() * 26, l = 90 + r.next() * 330, run = g.createLinearGradient(0, y, 0, y + l);
    run.addColorStop(0, `rgba(50,42,30,${0.1 + r.next() * 0.16})`); run.addColorStop(1, 'rgba(50,42,30,0)');
    g.fillStyle = run; g.fillRect(x, y, w, l);
  }
  for (let i = 0; i < 100; i++) { // scrapes
    g.strokeStyle = r.next() < 0.5 ? 'rgba(210,210,205,.35)' : 'rgba(30,30,30,.35)'; g.lineWidth = 1 + r.next() * 1.6;
    const x = r.next() * c.width, y = r.next() * c.height, a = r.next() * 6.3, l = 8 + r.next() * 46;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.5); g.stroke();
  }
  for (let i = 0; i < 20; i++) { // bursts of holes
    const x = r.next() * c.width, y = 60 + r.next() * (c.height - 130);
    for (let k = 0; k < 2 + r.int(6); k++) {
      const px = x + (r.next() - 0.5) * 110, py = y + (r.next() - 0.5) * 120, s = 3 + r.next() * 3.4, soot = g.createRadialGradient(px, py, s, px, py, s * 4.5);
      soot.addColorStop(0, 'rgba(25,22,20,.55)'); soot.addColorStop(1, 'rgba(25,22,20,0)');
      g.fillStyle = soot; g.beginPath(); g.arc(px, py, s * 4.5, 0, 7); g.fill();
      g.fillStyle = 'rgba(200,200,195,.7)'; g.beginPath(); g.arc(px + s * 0.25, py + s * 0.35, s * 1.25, 0, 7); g.fill();
      g.fillStyle = '#0c0b0a'; g.beginPath(); g.arc(px, py, s, 0, 7); g.fill();
    }
  }
  return c;
}

/**
 * The ship's firing range, seen over the shoulder of the sentry: three steps
 * of lit steel, each with slots that plates pop out of.
 */
export class Range {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 3, 160);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 1, 3, 160);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 56 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private sentry = new Sentry(this.kit);
  private targets = new Targets(this.kit);
  private spare = new Map<Figure, Plate[]>();
  private shown = new Map<Target, Plate>();
  private tubes = new T.MeshBasicMaterial({ color: LIT.clone() });
  private header = new T.Group(); // closes off the top where there are only two steps
  private lamps: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>[] = [];
  private run: DrillRun | null = null;
  private last = 0;
  private alarm = uniform(0);
  private hemi = new T.HemisphereLight(0xb7cdd6, 0x1a140c, 0.51);
  private sun = new T.DirectionalLight(0xfff1dc, 2.9);
  private flash = new T.PointLight(0xffb25c, 0, 16, 1.3);
  private flame: T.Mesh;
  private hit = new T.PointLight(0xffa04a, 0, 9, 1.4);
  private tracers: Bits; private sparks: Bits; private cases: Bits; private smoke: Bits;
  private aim = { yaw: 0, pitch: 0 };
  private volleys: { at: Point & { z: number }; from: number; left: number; hits: boolean }[] = [];
  private fired: DrillRun['last'] = null;
  private jolt = 0;
  private rng = new Rng(3);
  private beacons: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>[] = [];
  private wash = new T.PointLight(0xff2a10, 0, 22, 1.1);

  constructor() {
    const { scene, sun } = this;
    scene.background = new T.Color(0x030405);
    scene.environment = reflections();
    scene.environmentIntensity = 0.7;
    scene.fog = new T.Fog(0x0a1013, 40, 92);
    sun.position.set(-9, 19, 17);
    sun.target.position.set(0, 3, -1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -12, near: 4, far: 48 });
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5;
    scene.add(this.hemi, sun, sun.target, this.flash, this.hit, this.wash);
    this.buildRange(); fuse(scene); fuse(this.header);
    this.sentry.group.position.set(POST.x, POST.floor, POST.z);
    scene.add(this.sentry.group);

    // Fire from the muzzle: a hot star that is never the same twice.
    const burn = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    burn.colorNode = Fn(() => {
      const p = uv().sub(0.5).mul(2), d = p.length(), out = d.mul(2.1), a = p.y.atan(p.x), rays = a.mul(5).sin().mul(0.5).add(0.5).pow(3).mul(0.6).add(a.mul(3).add(1).sin().mul(0.18)).add(0.3);
      return vec3(3.2, 1.5, 0.42).mul(smoothstep(rays, 0, out).pow(1.7))
        .add(vec3(4, 3.6, 2.8).mul(smoothstep(0.16, 0.01, d))).add(vec3(0.9, 0.4, 0.12).mul(d.oneMinus().max(0).pow(3)));
    })();
    this.flame = new T.Mesh(new T.PlaneGeometry(1, 1), burn);
    this.flame.visible = false;
    this.flame.renderOrder = 9;
    scene.add(this.flame);

    const hot = new T.MeshBasicMaterial({ color: new T.Color(5, 2.3, 0.5), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const along = new T.Vector3(), X = new T.Vector3(1, 0, 0);
    const streak = (o: T.Object3D, b: Bit) => { along.set(b.vx, b.vy, b.vz); const v = along.length(); if (v > 0.01) o.quaternion.setFromUnitVectors(X, along.divideScalar(v)); return v; };
    this.tracers = new Bits(new T.CylinderGeometry(0.045, 0.006, 3.4, 6).rotateZ(-Math.PI / 2), hot, 24, (o, b) => { streak(o, b); });
    this.sparks = new Bits(new T.BoxGeometry(1, 0.035, 0.035), hot, 150, (o, b) => { const v = streak(o, b), k = 1 - b.age / b.life; o.scale.set(b.size * (0.06 + v * 0.045) * k, k, k); });
    this.cases = new Bits(new T.CylinderGeometry(0.035, 0.04, 0.2, 7).rotateZ(Math.PI / 2), this.kit.brass, 90, (o, b) => { o.rotation.set(b.spin * b.age, b.spin * b.age * 0.7 + b.z * 9, b.vy ? b.spin * b.age * 1.3 : 0); });
    this.cases.mesh.castShadow = true;
    const puff = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const q = uv().sub(0.5).mul(2);
    puff.colorNode = vec3(0.3, 0.31, 0.32);
    puff.opacityNode = smoothstep(1, 0.1, q.length()).mul(patches(uv().mul(0.55))).mul(0.24);
    this.smoke = new Bits(new T.PlaneGeometry(1, 1), puff, 16, (o, b) => { const t = b.age / b.life; o.quaternion.copy(this.camera.quaternion); o.rotateZ(b.spin); o.scale.setScalar(b.size * (0.5 + 1.6 * Math.sqrt(t)) * Math.min(1, (1 - t) * 3)); });
    for (const b of [this.tracers, this.sparks, this.cases, this.smoke]) scene.add(b.mesh);

    // Enough of each for the last act, when they are all up at once.
    for (const [figure, n] of [['trooper', 3], ['spy', 2], ['devastator', 3], ['berserker', 3], ['hulk', 2], ['diver', 4], ['salute', 4]] as const) {
      this.spare.set(figure, Array.from({ length: n }, () => { const p = this.targets.make(figure); p.group.visible = false; scene.add(p.group); return p; }));
    }
  }

  /** Where a plate is hinged. */
  private slot(run: DrillRun, t: Target): T.Vector3 { const s = run.spots[t.spot]; return new T.Vector3(s.x, s.row * STEP.up, -s.row * STEP.back); }

  resize(w: number, h: number, run: DrillRun): void {
    this.size = { w, h };
    // Lying down, the readouts at the bottom are in the corners and the sentry fits between them.
    const f = run.wide ? FRAME.wide : FRAME.tall, { top } = this.clear, bottom = run.wide ? 6 : this.clear.bottom, open = (h - top - bottom) / h, half = Math.tan((FOV * Math.PI) / 360);
    // Far enough back to fit it all, whichever way is the tighter one.
    const far = Math.max((f.high - f.low) / 2 / (half * open), f.w / 2 / (half * (w / h)));
    // Room to spare goes to the floor, where the sentry is.
    const middle = f.high + (top / h) * 2 * half * far - half * far;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.monitorCamera.aspect = 0.82 / 0.56;
    this.monitorCamera.fov = w / h < 0.82 / 0.56 ? FOV : (2 * Math.atan((half * (w / h)) / (0.82 / 0.56)) * 180) / Math.PI;
    this.monitorCamera.updateProjectionMatrix();
    const lean = Math.atan2(f.eye - middle, far);
    for (const c of [this.camera, this.monitorCamera]) {
      c.position.set(0, f.eye, Math.cos(lean) * far);
      c.up.set(0, 1, 0);
      c.lookAt(0, middle, 0);
      c.updateMatrixWorld();
    }
  }

  /** The plate under a spot on the page, or the closest one a finger could have meant. One that is just falling still counts, so a double tap on it does not hit its neighbor. */
  pick(run: DrillRun, x: number, y: number): Target | null {
    let best: Target | null = null, least = Infinity;
    for (const t of run.up) {
      const b = this.box(run, t), dx = Math.max(b.left - x, 0, x - b.right), dy = Math.max(b.top - y, 0, y - b.bottom), off = Math.hypot(dx, dy) + 0.05 * Math.hypot(x - (b.left + b.right) / 2, y - (b.top + b.bottom) / 2);
      if (Math.hypot(dx, dy) < 26 && off < least) { least = off; best = t; }
    }
    const on = (t: Target) => { const b = this.box(run, t); return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom; };
    if (best && on(best)) return best;
    return run.targets.find((t) => t.shotAt !== null && run.time < t.shotAt + FLIGHT + DROP && on(t)) ?? best;
  }
  /** Where a standing plate is on the page. */
  box(run: DrillRun, t: Target): { left: number; right: number; top: number; bottom: number } {
    const p = this.slot(run, t), s = SIZE[t.figure], a = this.toPage(p.x - s.x * SCALE, p.y, p.z), b = this.toPage(p.x + s.x * SCALE, p.y + s.y * SCALE, p.z);
    return { left: a.x, right: b.x, top: b.y, bottom: a.y };
  }
  private toPage(x: number, y: number, z: number): Point {
    const v = new T.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }

  update(run: DrillRun, dt: number, still: boolean): void {
    if (run !== this.run) this.begin(run);
    const t = run.time, step = Math.max(0, t - this.last);
    this.last = t;
    const solo = run.teaching ? 0 : smooth(run.soloAt - 1, run.soloAt - 0.5, t) * smooth(run.endAt + 0.6, run.endAt + 0.1, t);
    this.alarm.value = solo;
    this.hemi.intensity = 0.51 - 0.3 * solo; this.sun.intensity = 2.9 - 1.3 * solo;
    this.tubes.color.lerpColors(LIT, OUT, solo);
    const beat = still ? 0.7 : 0.5 + 0.5 * Math.sin(t * 11);
    this.beacons.forEach((b, i) => { const k = solo * (i ? beat : 1 - beat); b.material.color.setRGB(0.25 + 7 * k, 0.02 + 0.5 * k, 0.01 + 0.15 * k); });
    this.wash.position.set(beat > 0.5 ? 4.4 : -4.4, 3 * STEP.up, -5.2); this.wash.intensity = solo * 60 * Math.abs(beat - 0.5);

    this.follow(run, step);
    if (run.last !== this.fired) { this.fired = run.last; if (run.last) this.burst(run, run.last); }
    this.fire(run, step);

    for (const target of run.targets) this.stand(run, target, still);
    run.spots.forEach((_, i) => {
      const on = run.targets.find((q) => q.spot === i && t >= q.upAt - 0.12 && t < q.downAt + 0.1), lamp = this.lamps[i].material.color;
      if (!on || t > run.endAt + 0.3) lamp.setRGB(0.12, 0.12, 0.1); else if (on.shotAt === null) lamp.setRGB(2.2, 1.7, 0.5); else if (on.diver) lamp.setRGB(4, 0.12, 0.05); else lamp.setRGB(0.3, 2.6, 0.4);
    });

    this.flash.intensity *= Math.exp(-step * 38); this.hit.intensity *= Math.exp(-step * 16);
    this.jolt *= Math.exp(-step * 11);
    this.tracers.update(step, 0); this.sparks.update(step, 13); this.cases.update(step, 15, POST.floor + 0.05); this.smoke.update(step, -0.5);
    const shake = still ? 0 : this.jolt * 0.06;
    for (const c of [this.camera, this.monitorCamera]) { c.position.x += shake * Math.sin(t * 97); c.position.y += shake * Math.sin(t * 83); c.updateMatrixWorld(); }
  }

  /** Turns the sentry to what it is shooting, or to what is up. */
  private follow(run: DrillRun, dt: number): void {
    const t = run.time, turn = run.solo.find((s) => t < s.at + (s.does === 'spare' ? 0 : s.does === 'wonder' ? 0.3 : 0.24) && t >= s.at - s.looks - 0.05);
    const recent = run.last && t - run.last.at < 0.5 ? run.last.target : null, up = run.up, target = turn?.target ?? recent ?? run.eye;
    let to: T.Vector3 | null = null;
    if (target) { to = this.slot(run, target); to.y += 1.5 * SCALE; }
    else if (run.teaching && up.length) { to = new T.Vector3(); for (const q of up) to.add(this.slot(run, q)); to.divideScalar(up.length); to.y += 2; } // it is watching
    if (!to) to = new T.Vector3(run.teaching ? 5 * Math.sin(t * 1.1) : 0, 3.4, 0);
    const from = this.eyeOfGun(), yaw = Math.atan2(from.x - to.x, from.z - to.z), pitch = Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z));
    const quick = 1 - Math.exp(-dt * (turn ? 17 : recent ? 45 : 7));
    this.aim.yaw += (yaw - this.aim.yaw) * quick; this.aim.pitch += (pitch - this.aim.pitch) * quick;
    if (turn?.does === 'wonder' && t > turn.at - 0.2) this.aim.pitch += 0.012 * Math.sin((t - turn.at) * 34); // it shakes its head
    const out = smooth(0.7, 1.4, t) * (run.teaching ? 1 : smooth(run.endAt + 2.5, run.endAt + 1.9, t));
    this.sentry.pose(out, this.aim.yaw, this.aim.pitch * smooth(0.6, 1, out), dt);
  }
  private eyeOfGun(): T.Vector3 { return new T.Vector3(POST.x, POST.floor + GUN.up, POST.z); }

  private burst(run: DrillRun, last: NonNullable<DrillRun['last']>): void {
    const { target } = last, at = target ? this.slot(run, target) : new T.Vector3(this.wild.x, this.wild.y, this.wild.z);
    if (target) at.add(new T.Vector3(0, 1.45 * SCALE, 0.35));
    const long = target?.diver && !run.teaching ? 7 : ROUNDS;
    this.volleys.push({ at, from: last.at, left: long, hits: true });
    if (target) this.jolt = Math.max(this.jolt, target.diver ? 1.6 : 0.9);
    // It has to look there at once: the tap is the shot.
    const from = this.eyeOfGun();
    this.aim.yaw += (Math.atan2(from.x - at.x, from.z - at.z) - this.aim.yaw) * 0.75;
    this.aim.pitch += (Math.atan2(at.y - from.y, Math.hypot(at.x - from.x, at.z - from.z)) - this.aim.pitch) * 0.75;
  }
  /** Where a shot at nothing goes. The page says where the finger was. */
  private wild = { x: 0, y: 4, z: -4 };
  missAt(x: number, y: number): void {
    const c = this.camera, ray = new T.Vector3((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2, 0.5).unproject(c).sub(c.position);
    // The first thing in the way: the front of a step.
    let at = c.position.clone().addScaledVector(ray, (-3 * STEP.back + EDGE - c.position.z) / ray.z);
    for (const row of [3, 2, 1, 0]) { const p = c.position.clone().addScaledVector(ray, (EDGE + 0.1 - row * STEP.back - c.position.z) / ray.z); if (p.y < row * STEP.up) at = p; }
    this.wild = { x: at.x, y: Math.max(at.y, POST.floor + 0.1), z: at.z };
  }

  private fire(run: DrillRun, dt: number): void {
    const t = run.time, { rng } = this, muzzle = this.sentry.muzzle.getWorldPosition(new T.Vector3());
    let lit = false;
    for (const v of this.volleys) {
      while (v.left > 0 && t >= v.from) {
        v.left--; v.from += BETWEEN; lit = true;
        const to = new T.Vector3(v.at.x + (rng.next() - 0.5) * 0.7, v.at.y + (rng.next() - 0.5) * 1.1, v.at.z), way = to.clone().sub(muzzle), speed = way.length() / FLIGHT;
        way.normalize();
        this.tracers.add({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: way.x * speed, vy: way.y * speed, vz: way.z * speed, life: FLIGHT });
        for (let i = 0; i < 9; i++) this.sparks.add({ x: to.x, y: to.y, z: to.z + 0.1, vx: (rng.next() - 0.5) * 11, vy: rng.next() * 8 - 1.5, vz: 1 + rng.next() * 6, age: -FLIGHT, life: 0.16 + rng.next() * 0.3, size: 1.4 });
        this.cases.add({ x: 0.3, y: POST.floor + GUN.up - 0.05, z: POST.z - 0.1, vx: 1.4 + rng.next() * 1.8, vy: 2 + rng.next() * 1.6, vz: 0.4 + rng.next() * 1.6, life: 60, spin: 14 + rng.next() * 16 });
        this.hit.position.set(to.x, to.y, to.z + 1.2); this.hit.intensity = 12;
        this.sentry.recoil();
      }
      if (!v.left) this.smoke.add({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: (rng.next() - 0.5) * 0.4, vy: 0.4, vz: -0.3, life: 1, size: 1, spin: rng.next() * 6 });
    }
    this.volleys = this.volleys.filter((v) => v.left > 0);
    if (lit) { this.flash.position.copy(muzzle).add(new T.Vector3(0, 0.2, 0)); this.flash.intensity = 22; }
    this.flame.visible = this.flash.intensity > 5;
    if (!this.flame.visible) return;
    const s = lit || !dt ? 2.7 + rng.next() * 1.4 : this.flame.scale.x * 0.8;
    this.flame.position.copy(muzzle); this.flame.quaternion.copy(this.camera.quaternion); this.flame.rotateZ(rng.next() * 6);
    this.flame.scale.set(s * (0.65 + 0.7 * rng.next()), s * (0.65 + 0.7 * rng.next()), 1);
  }

  private stand(run: DrillRun, target: Target, still: boolean): void {
    const t = run.time, gone = target.shotAt !== null ? t > target.shotAt + 0.62 : t > target.downAt + 0.05 + SINK, up = t >= target.upAt && !gone && !(target.shotAt === null && t > run.endAt + 0.45);
    let p = this.shown.get(target);
    if (!up) { if (p) { p.group.visible = false; this.spare.get(target.figure)!.push(p); this.shown.delete(target); } return; }
    if (!p) {
      p = this.spare.get(target.figure)!.pop();
      if (!p) return;
      this.shown.set(target, p);
      p.group.visible = true; p.holes.visible = false;
    }
    const at = this.slot(run, target), tall = SIZE[target.figure].y * SCALE + 0.35, { group } = p;
    let down = 0, tip = 0, swing = 0;
    const rise = Math.min(1, (t - target.upAt) / RISE);
    down = 1 - rise * rise * (3 - 2 * rise);
    const since = t - target.upAt - RISE; // it stops with a clank and rocks
    if (!still && since > 0) tip = 0.075 * Math.exp(-since * 9) * Math.sin(since * 38);
    const seen = Math.min(t, target.shotAt ?? t); // hit on its way down, it stops there
    if (seen > target.downAt) down = Math.min(1, ((seen - target.downAt) / SINK) ** 1.6);
    if (target.shotAt === null && t > run.endAt + 0.15) down = Math.min(1, ((t - run.endAt - 0.15) / 0.25) ** 1.6);
    if (target.shotAt !== null) {
      const d = t - target.shotAt - FLIGHT;
      if (d > 0) {
        p.holes.visible = true;
        // Knocked over backward, a bounce off the step behind it, and out of sight.
        const over = Math.min(1, d / DROP), side = target.id % 2 ? 1 : -1;
        tip = -1.46 * (0.3 * over + 0.7 * over ** 2.3) + (over === 1 ? 0.13 * Math.max(0, Math.sin((d - DROP) * 24)) * Math.exp(-(d - DROP) * 9) : 0);
        swing = side * 0.16 * Math.sin(Math.min(1, d / 0.12) * Math.PI * 0.5) * (1 - 0.6 * over);
        down = Math.max(down, smooth(DROP + 0.12, DROP + 0.26, d));
      }
    }
    group.position.set(at.x, at.y - down * tall * Math.max(0.35, Math.cos(tip)), at.z);
    group.rotation.set(tip, swing * 0.6, swing);
  }

  /** Something the page wants to point at: the top of a plate, as it stands. */
  labelAt(run: DrillRun, t: Target): Point { const b = this.box(run, t); return { x: (b.left + b.right) / 2, y: b.top }; }

  private begin(run: DrillRun): void {
    this.run = run; this.last = run.time; this.fired = null; this.volleys = []; this.jolt = 0;
    this.aim = { yaw: 0, pitch: 0 };
    this.flash.intensity = this.hit.intensity = 0;
    for (const b of [this.tracers, this.sparks, this.cases, this.smoke]) b.clear();
    for (const [t, p] of this.shown) { p.group.visible = false; this.spare.get(t.figure)!.push(p); }
    this.shown.clear();
    this.header.visible = run.wide;
    this.lamps.forEach((l, i) => {
      const s = run.spots[i];
      l.visible = !!s;
      if (s) l.position.set(s.x, s.row * STEP.up - 0.14, EDGE + 0.17 - s.row * STEP.back);
    });
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(run: DrillRun): void {
    let i = 0;
    for (const [figure, list] of this.spare) for (const p of list.slice(0, 1)) { p.group.visible = true; p.holes.visible = true; const s = run.spots[i++ % run.spots.length]; p.group.position.set(s.x, s.row * STEP.up, -s.row * STEP.back); p.group.rotation.set(0, 0, 0); void figure; }
    this.flame.visible = true;
    this.flash.intensity = this.hit.intensity = 5;
    this.run = null;
  }
  /** After that: puts it all away again. */
  hide(): void { for (const list of this.spare.values()) for (const p of list) p.group.visible = false; }

  private buildRange(): void {
    const { scene, kit: k } = this, add = (g: T.BufferGeometry, m: T.Material, to: T.Object3D = scene) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const steel = finish(0x39434a, { rough: 0.5, metal: 0.45, worn: 0.7 }), deep = finish(0x20272b, { rough: 0.6, metal: 0.4, worn: 0.5 });

    // The lit wall behind each row: ribbed panels, scarred by years of practice.
    const panel = new T.MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 }), g = positionGeometry;
    const bay = smoothstep(0.012, 0.03, g.x.add(1.6).div(3.2).fract().sub(0.5).abs().sub(0.5).abs()), rib = smoothstep(0.7, 0.98, g.y.div(0.2).fract().sub(0.5).abs().mul(2));
    const scars = new T.CanvasTexture(paintScars());
    scars.wrapS = scars.wrapT = T.RepeatWrapping; scars.anisotropy = 4;
    const scar = patches(g.xy.mul(vec2(0.35, 0.6))), marks = texture(scars, g.xy.div(vec2(16, STEP.up)).add(0.5)).r.mul(2), fade = g.y.div(STEP.up).add(0.5).clamp(0, 1);
    const cool = uniform(COOL), red = uniform(ALARM);
    // Each sheet has been swapped at its own time, and the light falls on the middle of it.
    const sheet = g.x.add(1.6).div(3.2), age = sheet.floor().mul(12.9898).sin().mul(43758.5453).fract(), pool = sheet.fract().sub(0.5).abs().mul(2).pow(2).mul(-0.3).add(1).mul(age.mul(0.24).add(0.8));
    panel.colorNode = mix(uniform(PALE), uniform(PALE.clone().multiply(new T.Color(0.8, 0.16, 0.12))), this.alarm).mul(pool).mul(rib.mul(0.45).oneMinus()).mul(bay.mul(0.8).add(0.2)).mul(scar.mul(-0.2).add(1)).mul(marks);
    panel.emissiveNode = mix(cool, red, this.alarm).mul(fade.pow(1.7).mul(0.8).add(0.07)).mul(rib.mul(0.5).oneMinus()).mul(bay).mul(marks).mul(pool).mul(0.5);
    const hazard = finish(0xffffff, { rough: 0.6, metal: 0.1, worn: 0.5 });
    hazard.colorNode = Fn(() => mix(color(0x15140f), color(0xd9a51c), smoothstep(0.46, 0.5, g.x.add(g.y).mul(1.25).fract().sub(0.5).abs().mul(2))).mul(patches(g.xy.mul(0.8)).mul(0.3).add(0.75)))();

    for (let row = 0; row < 4; row++) {
      const y = row * STEP.up, z = -row * STEP.back;
      if (row) { // the wall under this step, which is the one behind the row in front
        const wall = add(new T.PlaneGeometry(WIDE * 2, STEP.up).translate(row * 6.4, 0, 0), panel); // so no two walls have the same scars
        wall.position.set(row * -6.4, y - STEP.up / 2 - 0.1, z + EDGE); wall.castShadow = false;
      }
      if (row === 3) { add(block(0, 0, 0, WIDE * 2, 0.7, 1.2, 0.04), deep).position.set(0, y + 0.2, z + EDGE - 0.4); continue; }
      const top = add(new T.BoxGeometry(WIDE * 2, 0.2, STEP.back - EDGE - 0.25), deep);
      top.position.set(0, y - 0.36, z - (STEP.back - EDGE) / 2 - 0.12);
      // The lip in front of the plates, with a slot behind it.
      add(block(0, 0, 0, WIDE * 2, 0.5, 0.26, 0.03), steel).position.set(0, y - 0.15, z + EDGE);
      add(block(0, 0, 0, WIDE * 2, 0.12, 0.03, 0), hazard).position.set(0, y - 0.32, z + EDGE + 0.135);
      add(block(0, 0, 0, WIDE * 2, 0.06, 0.3, 0.01), k.steel).position.set(0, y + 0.11, z + EDGE);
      for (let i = -8; i <= 7; i++) add(block(0, 0, 0, 0.16, 0.56, 0.34, 0.02), deep).position.set(i * 3.2 + 1.6, y - 0.15, z + EDGE);
      const n = stencil(String(row + 1), 0.8, 1.2, '#e9b21c');
      for (const x of [-4.36, 4.36, -10.1, 10.1]) { const m = n.clone(); m.position.set(x, y + 0.95, z + EDGE - STEP.back + 0.02); scene.add(m); }
    }
    // Pillars at the sides, and lamps along the ceiling.
    for (const s of [-1, 1]) for (const x of [5.35, 11.2, 17.6]) {
      const pillar = add(block(0, 0, 0, 0.5, 17, 0.7, 0.05), deep);
      pillar.position.set(s * x, 7, -3 * STEP.back + EDGE + 0.6);
    }
    for (const x of [-16, -9.6, -3.2, 3.2, 9.6, 16]) {
      add(block(0, 0, 0, 3.4, 0.34, 0.8, 0.05), deep).position.set(x, 3 * STEP.up + 1.1, -7.6);
      const tube = new T.Mesh(new T.BoxGeometry(2.9, 0.09, 0.2), this.tubes);
      tube.position.set(x, 3 * STEP.up + 0.9, -7.3);
      scene.add(tube);
    }
    // A phone lying down shows two steps: a gantry closes off the third, and bulkheads the sides.
    const gantry = 2 * STEP.up, front = EDGE - 2 * STEP.back;
    add(block(0, gantry + 3.1, front + 0.5, WIDE * 2, 6, 0.8, 0.05), deep, this.header);
    add(block(0, gantry + 0.32, front + 0.96, WIDE * 2, 0.5, 0.2, 0.03), steel, this.header);
    add(block(0, gantry + 0.98, front + 0.93, WIDE * 2, 0.12, 0.05, 0), hazard, this.header);
    for (let i = -8; i <= 7; i++) add(block(i * 3.2 + 1.6, gantry + 2, front + 0.95, 0.3, 4, 0.24, 0.03), steel, this.header);
    for (const x of [-9.6, -3.2, 3.2, 9.6]) { const tube = new T.Mesh(new T.BoxGeometry(2.9, 0.09, 0.2), this.tubes); tube.position.set(x, gantry + 0.02, front + 1); this.header.add(tube); }
    for (const s of [-1, 1]) {
      add(block(s * 20.4, 4, 0.9, 16, 11, 1.4, 0.06), deep, this.header);
      add(block(s * 12.6, 4, 1.3, 0.5, 11, 1, 0.05), steel, this.header);
      add(block(s * 12.6, 1.6, 1.82, 0.26, 3.4, 0.03, 0), hazard, this.header);
      for (const y of [0.6, 2.7, 4.8, 6.9]) add(block(s * 16.4, y, 1.62, 5.6, 1.6, 0.08, 0.03), steel, this.header);
    }
    this.header.traverse((o) => { o.castShadow = false; });
    scene.add(this.header);
    // The floor: plates, a yellow line you do not cross, and the ring the sentry is bolted to.
    const deck = new T.MeshStandardNodeMaterial(), q = positionGeometry.xy, dirt = patches(q.mul(0.13)), fine = patches(q.mul(0.9));
    const seam = (v: T.Node<'float'>, every: number) => smoothstep(0.015, 0.045, v.div(every).fract().sub(0.5).abs().mul(every)).oneMinus();
    const line = smoothstep(0.16, 0.14, q.y.add(4.6).abs()).max(smoothstep(0.06, 0.045, q.y.add(4.98).abs())), ring = smoothstep(0.07, 0.05, vec2(q.x, q.y.add(POST.z)).length().sub(2.25).abs());
    const paint = line.max(ring).mul(smoothstep(0.1, 0.4, fine.add(dirt.mul(0.5))));
    deck.colorNode = Fn(() => mix(mix(color(0x343d42), color(0x252c30), dirt).mul(fine.mul(0.14).add(0.86)), color(0xd2a21a), paint).mul(seam(q.x.add(1.6), 3.2).max(seam(q.y, 2.4)).mul(0.7).oneMinus()))();
    deck.roughnessNode = float(0.46).add(dirt.mul(0.2)).add(paint.mul(0.1));
    deck.metalnessNode = float(0.45).mul(paint.oneMinus());
    const floor = add(new T.PlaneGeometry(WIDE * 2, 44), deck);
    floor.geometry.translate(0, -14, 0); floor.rotation.x = -Math.PI / 2; floor.position.set(0, POST.floor, 0); floor.castShadow = false;
    // Below the first step: a sloped steel skirt.
    const skirt = add(block(0, 0, 0, WIDE * 2, 0.72, 0.12, 0.02), steel);
    skirt.position.set(0, -0.76, EDGE + 0.1);
    for (let i = -7; i <= 7; i++) add(block(0, 0, 0, 1.1, 0.16, 0.05, 0.01), k.black).position.set(i * 3.2, -0.8, EDGE + 0.18);

    const bulb = new T.CylinderGeometry(0.1, 0.12, 0.07, 14).rotateX(Math.PI / 2);
    for (let i = 0; i < 10; i++) { const l = new T.Mesh(bulb, new T.MeshBasicMaterial({ color: 0x222018 })); scene.add(l); this.lamps.push(l); }
    // Two warning lamps for when it is on its own.
    for (const x of [-4.4, 4.4]) {
      const b = new T.Mesh(new T.SphereGeometry(0.24, 14, 10), new T.MeshBasicMaterial({ color: new T.Color(0, 0, 0) })), cap = add(block(0, 0, 0, 0.62, 0.2, 0.5, 0.04), deep);
      b.position.set(x, 3 * STEP.up + 0.42, -7.95); cap.position.set(x, 3 * STEP.up + 0.62, -8);
      this.beacons.push(b); scene.add(b);
    }
  }
}
