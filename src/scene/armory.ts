import * as T from 'three/webgpu';
import { smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { OPENS, type CoreRun } from '../game/core';
import type { Point } from '../game/parts';
import { Rng } from '../game/rng';
import { reflections } from './contact';
import { Face, Person } from './crew';
import { CUT, Doomsday } from './doomsday';
import { block, kit, stencil } from './gear';
import { BOMB, Hellbomb } from './hellbomb';
import { Batch, coating } from './paint';
import { smooth } from './planet';
import { Reactor } from './reactor';
import { mesh, post } from './tower';

const FOV = 27;
/** What has to fit in the picture: the reactor while you work, and before and after that the whole bomb. */
const NEAR = { w: 6.95, low: -4.45, high: 5.3, eye: 0.5 }, WHOLE = { w: 15.6, low: -8.2, high: 12.6, eye: 6.5 };
const TALL = 6.9; // how many units a meter of a person is
const WALL = -19, FLOOR = BOMB.floor;
const PERCH = { x: 3.65, z: -12.4, high: 2.95 }; // the box behind the bomb
interface Look { at: T.Vector3; to: T.Vector3 }

/** Where Hellbombs get their hearts: the bomb, the one who holds the lamp, and everyone else, behind thick glass. */
export class Armory {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 3, 190);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 3, 190);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 90 };
  private size = { w: 1, h: 1 };
  private kit = kit();
  private rng = new Rng(31);
  private bomb = new Hellbomb(this.kit);
  private reactor = new Reactor(this.kit, this.rng);
  private room = new T.Group();
  private whole = new T.Group();
  private end: Doomsday;
  private brave = new Person(1, true);
  private face = new Face(0x4a2a14, false, 1, 1.35);
  private others = [new Person(0), new Person(3), new Person(2)];
  private faces = [new Face(0x1a1410, true, 0), new Face(0x7a4a1c, false, 3), new Face(0x20140c, false, 2)];
  private lids: T.Group[] = [];
  private white: T.Mesh; private veil = uniform(0);
  private alarm = uniform(0);
  private beacons: T.PointLight[] = [];
  private hemi = new T.HemisphereLight(0xaebfc6, 0x1c1710, 0.54);
  private sun = new T.DirectionalLight(0xffefd8, 2.5);
  private fill = new T.DirectionalLight(0x86a8c8, 0.7);
  private run: CoreRun | null = null;
  private jolt = 0; private seen = 0; private last = 0;
  private looks: { near: Look; whole: Look }[] = [];

  constructor() {
    const { scene, sun } = this;
    scene.background = new T.Color(0x040607);
    scene.environment = reflections(); scene.environmentIntensity = 0.7;
    scene.fog = new T.Fog(0x070b0e, 46, 110);
    sun.position.set(-9, 17, 17); sun.target.position.set(0, 0, 0);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 15, bottom: -13, near: 2, far: 60 });
    this.fill.position.set(8, 3, 12);
    scene.add(this.hemi, sun, sun.target, this.fill, this.room);
    for (const s of [-1, 1]) { const l = new T.PointLight(0xff3018, 0, 26, 1.3); l.position.set(s * 6.5, 11, -8); this.beacons.push(l); this.room.add(l); }
    this.whole.add(this.bomb.group, this.reactor.group); this.room.add(this.whole);
    this.buildRoom(); this.buildCrew();
    this.end = new Doomsday(); this.end.group.visible = false; scene.add(this.end.group);
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false });
    m.colorNode = vec3(5, 4.9, 4.7); m.opacityNode = this.veil.mul(smoothstep(2, 0, uv().sub(0.5).length()));
    this.white = new T.Mesh(new T.PlaneGeometry(40, 40), m); this.white.renderOrder = 99; this.white.frustumCulled = false; scene.add(this.white);
  }

  private buildRoom(): void {
    const { room, kit: k } = this, b = new Batch(), W = 15;
    // A round hatch in the floor, a yellow line around it that says how far away to stand, and nobody does.
    const floor = new T.Shape(); floor.moveTo(-W, -40); floor.lineTo(W, -40); floor.lineTo(W, 20); floor.lineTo(-W, 20); floor.closePath(); const hole = new T.Path(); hole.absarc(0, -BOMB.mid, 6.9, 0, Math.PI * 2, true); floor.holes.push(hole);
    b.add({ hex: 0x3a4144, tile: 'floor', rough: 0.62, metal: 0.35, scale: 4.5 }, new T.ShapeGeometry(floor, 40).rotateX(-Math.PI / 2).translate(0, FLOOR, 0));
    b.add({ hex: 0xb98d14, tile: 'hazard', rough: 0.7, scale: 1.6 }, new T.RingGeometry(7.1, 7.9, 56).rotateX(-Math.PI / 2).translate(0, FLOOR + 0.03, BOMB.mid));
    b.add({ hex: 0x8a9295, rough: 0.35, metal: 0.85 }, post([[6.7, FLOOR - 0.6], [6.7, FLOOR + 0.08], [7.05, FLOOR + 0.08], [7.05, FLOOR - 0.1]], 56).translate(0, 0, BOMB.mid));
    b.add({ hex: 0x2b3135, tile: 'ribs', rough: 0.6, metal: 0.4, scale: 3 }, new T.CylinderGeometry(6.75, 6.75, 26, 44, 1, true).scale(-1, 1, 1).translate(0, FLOOR - 13, BOMB.mid));
    // The wall behind it, with the window that everyone else is looking through.
    const wall = (x: number, y: number, w: number, h: number) => b.add({ hex: 0x39424a, tile: 'wall', rough: 0.66, metal: 0.3, scale: 4 }, block(x, y, WALL, w, h, 0.8, 0.05));
    const [lo, hi, half] = [7.6, 13.6, 7.4];
    wall(0, (FLOOR + lo) / 2, W * 2, lo - FLOOR); wall(-(W + half) / 2, (lo + hi) / 2, W - half, hi - lo); wall((W + half) / 2, (lo + hi) / 2, W - half, hi - lo); wall(0, hi + 6, W * 2, 12);
    b.add({ hex: 0x20262a, rough: 0.5, metal: 0.6 }, block(0, lo, WALL + 0.6, half * 2 + 1, 0.6, 1.2, 0.1), block(0, hi, WALL + 0.6, half * 2 + 1, 0.6, 1.2, 0.1), ...[-1, 1].map((s) => block(s * half, (lo + hi) / 2, WALL + 0.6, 0.6, hi - lo + 0.6, 1.2, 0.1)), block(0, (lo + hi) / 2, WALL + 0.5, 0.35, hi - lo, 0.6, 0.05));
    b.add({ hex: 0xc79a16, tile: 'hazard', rough: 0.65, scale: 1.4 }, block(0, lo - 0.75, WALL + 0.5, half * 2 + 1, 0.8, 0.2, 0.02));
    b.add({ hex: 0x5a6d78, rough: 0.8, glow: 0.22 }, block(0, 11, WALL - 6, 18, 12, 0.3)); // their room is lit
    b.add({ hex: 0xfff0cf, glow: 9 }, ...[-4, 4].map((x) => block(x, 14.4, WALL - 3, 4.4, 0.16, 0.5)));
    // Side walls, pipes, a rail of lamps, and the racks that the others wait in.
    for (const s of [-1, 1]) {
      b.add({ hex: 0x2f373c, tile: 'wall', rough: 0.7, metal: 0.3, scale: 4 }, block(s * W, 5, 6, 0.8, 24, 52, 0.05));
      b.add({ hex: 0x59646a, rough: 0.4, metal: 0.7 }, ...[0, 1].map((i) => new T.CylinderGeometry(0.42 - i * 0.12, 0.42 - i * 0.12, 26, 14).translate(s * (11.6 + i * 1.1), FLOOR + 13, WALL + 1.2)));
      b.add({ hex: 0xb98d14, rough: 0.6 }, ...[0, 1, 2].map((i) => new T.CylinderGeometry(0.52, 0.52, 0.35, 14).translate(s * 11.6, FLOOR + 3 + i * 6, WALL + 1.2)));
      b.add({ hex: 0x22282c, rough: 0.5, metal: 0.5 }, block(s * 9.9, 2.4, WALL + 1, 1.7, 3.2, 1, 0.1)); b.add({ hex: 0xffa42a, glow: 5 }, block(s * 9.9, 3.1, WALL + 1.55, 1.1, 0.5, 0.05)); b.add({ hex: 0x45c8ff, glow: 2.4 }, block(s * 9.9, 2.1, WALL + 1.55, 1.1, 0.7, 0.05));
    }
    b.add({ hex: 0x1d2225, rough: 0.6, metal: 0.4 }, block(0, 15.8, -6, W * 2, 0.7, 2.4, 0.1)); b.add({ hex: 0xfff1d6, glow: 10 }, ...[-7, 0, 7].map((x) => block(x, 15.4, -6, 4.6, 0.14, 1.1)));
    const paint = coating(false), all = new T.Mesh(b.build(), paint); all.receiveShadow = true; room.add(all);
    const glass = new T.Mesh(new T.PlaneGeometry(half * 2, hi - lo), new T.MeshStandardMaterial({ color: 0x6a8c98, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2, depthWrite: false })); glass.position.set(0, (lo + hi) / 2, WALL + 0.45); glass.renderOrder = 2; room.add(glass);
    const sign = stencil('NO SUDDEN MOVES', 9.6, 1.05, '#e6c33a'); sign.position.set(0, hi + 1.15, WALL + 0.42); room.add(sign);
    const lamp = new T.MeshBasicNodeMaterial(); lamp.colorNode = vec3(0.12, 0.01, 0.008).add(vec3(6, 0.4, 0.14).mul(this.alarm));
    mesh([-1, 1].map((s) => post([[0.5, 0], [0.5, 0.5], [0.3, 0.75], [0, 0.8]], 18).translate(s * 8.6, hi + 0.6, WALL + 1.2)), lamp, room);
    // Something to stand on, for the one who has to see over the top.
    mesh([block(PERCH.x, FLOOR + PERCH.high / 2 - 0.15, PERCH.z, 4.2, PERCH.high - 0.3, 2.6, 0.1)], k.dark, room); mesh([block(PERCH.x, FLOOR + PERCH.high - 0.15, PERCH.z, 4.4, 0.3, 2.8, 0.05), block(PERCH.x, FLOOR + 0.5, PERCH.z + 1.32, 3.4, 0.3, 0.08, 0.02)], k.yellow, room);
    // The two halves of the hatch, which are open before anything else is.
    for (const s of [-1, 1]) { const g = new T.Group(), d = new T.Shape(); d.absarc(0, 0, 6.7, s > 0 ? -Math.PI / 2 : Math.PI / 2, s > 0 ? Math.PI / 2 : Math.PI * 1.5); d.closePath(); mesh([new T.ExtrudeGeometry(d, { depth: 0.5, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2).toNonIndexed().deleteAttribute('uv')], k.dark, g); mesh([block(s * 0.2, 0.52, 0, 0.3, 0.06, 13)], k.yellow, g); g.position.set(0, FLOOR - 0.55, BOMB.mid); room.add(g); this.lids.push(g); }
  }

  private buildCrew(): void {
    const { room, brave } = this, turn = (p: Person, f: Face) => { p.head.add(f.group); p.body.rotation.y = Math.PI; p.body.scale.setScalar(TALL); room.add(p.body); };
    turn(brave, this.face); brave.glove(0x1b1d1e, 0xd9a21b);
    this.others.forEach((p, i) => { turn(p, this.faces[i]); p.body.position.set([-4.4, 3.2, 5.6][i], 9.3 - 1.36 * TALL, WALL - 2.4 - (i % 2)); });
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const half = Math.tan((FOV * Math.PI) / 360), { top, bottom } = this.clear;
    this.looks = ([[w / h, top, bottom, h], [0.82 / 0.56, 0, 0, 1]] as const).map(([aspect, up, down, page]) => {
      const open = Math.max(0.3, (page - up - down) / page), frame = (f: { w: number; low: number; high: number; eye: number }, share: number): Look => {
        const far = Math.max((f.high - f.low) / 2 / (half * open), f.w / 2 / (half * aspect)), seen = 2 * half * far, spare = Math.max(0, seen * open - (f.high - f.low)), y = f.low - spare * share - (down / page) * seen + seen / 2;
        return { at: new T.Vector3(0, y + f.eye, Math.sqrt(far * far - f.eye * f.eye)), to: new T.Vector3(0, y, 0) };
      };
      return { near: frame(NEAR, 0.3), whole: frame(WHOLE, 0.5) };
    });
    this.camera.aspect = w / h;
    for (const c of [this.camera, this.monitorCamera]) c.updateProjectionMatrix();
    this.look(0, 0);
  }
  /** `back` 0 is the reactor, 1 the whole bomb. */
  private look(back: number, shake: number, t = 0): void {
    [this.camera, this.monitorCamera].forEach((c, i) => {
      const { near, whole } = this.looks[i], s = shake * (0.07 + 0.1 * back);
      c.position.copy(near.at).lerp(whole.at, back); c.position.x += s * Math.sin(t * 91); c.position.y += s * Math.sin(t * 77);
      c.lookAt(near.to.clone().lerp(whole.to, back)); c.updateMatrixWorld();
    });
  }
  /** How many units a page pixel is, where the rings are. */
  get units(): number { return (2 * Math.tan((FOV * Math.PI) / 360) * this.looks[0].near.at.distanceTo(this.looks[0].near.to)) / this.size.h; }
  /** A place on the page, in the units of the rules. */
  toBomb(px: number, py: number, z = 0): Point {
    const c = this.camera, v = new T.Vector3((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 0.5).unproject(c).sub(c.position), k = (z - c.position.z) / v.z;
    return { x: c.position.x + v.x * k, y: c.position.y + v.y * k };
  }
  /** And back. */
  toPage(p: Point, z = 0): Point { const v = new T.Vector3(p.x, p.y, z).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  private hidden = false;
  /** Leaves the room out of the picture, but not its lights: with fewer lights every shader is made anew, and that stopped the picture just when the ship blows up. */
  private hide(out: boolean): void {
    if (this.hidden === out) return;
    this.hidden = out;
    this.room.traverse((o) => { if (!(o instanceof T.Light)) o.layers.mask = out ? 0 : 1; else if (out) o.intensity = 0; });
  }

  update(run: CoreRun, dt: number, still: boolean): void {
    if (run !== this.run) { this.run = run; this.jolt = 0; this.seen = 0; this.last = run.time; }
    const t = run.time, step = Math.min(0.1, Math.max(0, t - this.last)), over = run.end ? t - run.doneAt : -1, boom = run.end === 'boom', out = boom && over > CUT;
    this.last = t;
    // The end of the ship is a picture of its own.
    this.hide(out); this.end.group.visible = out;
    const blast = boom ? smooth(0.55, 0.78, over) * (1 - smooth(CUT, CUT + 0.28, over)) : 0;
    this.veil.value = blast; this.white.visible = blast > 0;
    for (const c of [this.camera, this.monitorCamera]) { const far = out ? 4000 : 190; if (c.far !== far) { c.far = far; c.updateProjectionMatrix(); } }
    if (out) {
      for (const c of [this.monitorCamera, this.camera]) this.end.frame(c, over, still);
      this.end.update(over, this.camera, still);
      this.scene.environmentIntensity = 0; this.white.position.copy(this.camera.position).add(new T.Vector3(0, 0, -4).applyQuaternion(this.camera.quaternion)); this.white.quaternion.copy(this.camera.quaternion);
      return;
    }
    const leaves = run.end && !boom, shut = leaves ? smooth(0.75, 1.35, over) : 0, folded = leaves ? smooth(1.35, 2.35, over) : 0, fall = leaves ? Math.max(0, over - 2.95) : 0;
    const back = leaves ? smooth(0.55, 1.75, over) : still ? 0 : 1 - smooth(0.25, OPENS - 0.15, t);
    this.bomb.pose(shut, folded); this.bomb.lit.value = run.end === 'armed' ? smooth(0.1, 0.9, over) * (still ? 1 : 0.92 + 0.08 * Math.sin(t * 7)) : 0;
    this.whole.position.y = -30 * fall * fall; this.whole.rotation.y = 0; // far below by then, and it stays there: its lights belong to the room
    this.lids.forEach((l, i) => { l.position.x = (i ? 1 : -1) * 6.8 * (leaves ? smooth(2.3, 2.85, over) * (1 - smooth(3.8, 4.4, over)) : 0); });
    this.reactor.update(run, dt, still);

    if (run.touches.length > this.seen) { this.seen = run.touches.length; this.jolt = 1.7; }
    this.jolt *= Math.exp(-step * 6);
    const heat = run.end ? (boom ? 1 : 0) : run.touches.length ? (run.touches.length === run.rules.nerves - 1 ? 1 : 0.35) : 0, since = run.touches.length ? t - run.touches.at(-1)!.at : 9, cross = Math.max(heat === 1 ? 1 : 0, 1 - smooth(0.9, 1.5, since)) * (run.end && !boom ? 0 : 1);
    const blink = still ? 0.55 : 0.5 + 0.5 * Math.sin(t * (heat === 1 ? 7.5 : 11));
    this.alarm.value = cross * blink; for (const b of this.beacons) b.intensity = 130 * cross * blink;
    // Everything else gets darker while the star is out, and darker still when it is upset.
    const dim = 1.35 - 0.77 * (1 - back) - 0.18 * heat * (1 - back);
    this.hemi.intensity = 0.54 * dim; this.sun.intensity = 2.5 * dim; this.fill.intensity = 0.7 * dim; this.scene.environmentIntensity = 0.7 * (0.45 + 0.55 * dim);
    this.poseCrew(run, t, over, since, still);
    this.look(back, still ? 0 : this.jolt + (boom ? 2.2 * smooth(0, 0.7, over) : 0) + (fall > 0 && fall < 0.5 ? 0.6 : 0), t);
    if (blast) { this.white.position.copy(this.camera.position).add(new T.Vector3(0, 0, -4).applyQuaternion(this.camera.quaternion)); this.white.quaternion.copy(this.camera.quaternion); }
  }

  /** One of them had to stay with it, and looks over the top. The closer it is to going wrong, the less there is to see of them. */
  private poseCrew(run: CoreRun, t: number, over: number, since: number, still: boolean): void {
    const { brave, face } = this, at = this.reactor.star, near = run.open && run.phase === 'carry' ? smooth(0.32, 0.03, run.nearest().d) : run.lean ? smooth(0.4, 0.95, run.lean.far) : 0, tick = still ? 0 : t;
    const scare = Math.max(near * 0.35, 1 - smooth(0.75, 1.5, since)), done = run.end && run.end !== 'boom' ? smooth(0.35, 0.8, over) : 0, sink = 2.2 * scare * (1 - done), boom = run.end === 'boom';
    brave.body.position.set(PERCH.x, FLOOR + PERCH.high - sink - (boom ? 0.6 * smooth(0.3, 0.6, over) : 0), PERCH.z);
    const glad = run.end === 'armed', no = still ? 0 : 0.42 * Math.sin(t * 5.2); // or they shake their heads
    if (done && glad && over > 1.4) brave.cheer(tick); else if (done && !glad) brave.attend(tick, 0, 0.1); else brave.attend(tick, boom ? 1 : 0.9 * scare, 0.12);
    // Eyes on the star.
    const head = new T.Vector3(PERCH.x, 7.4, PERCH.z); brave.head.rotation.y = Math.max(-0.7, Math.min(0.7, Math.atan2(head.x - at.x, 9))) * -1 * (1 - done); brave.head.rotation.x = 0.16 - 0.1 * (1 - done) * smooth(3, -3, at.y);
    if (done && !glad) { brave.head.rotation.x = 0.02; brave.head.rotation.y = no; }
    face.set(boom ? 1 : done && !glad ? 0.12 : done ? 0.7 : Math.max(0.12, scare), done && glad ? -0.3 : 0.75 + 0.25 * scare, scare > 0.75 && since > 0.12 && !boom ? 1 : 0);
    this.others.forEach((p, i) => {
      const f = this.faces[i], duck = Math.max(1 - smooth(1, 1.9, since), boom ? 1 : 0);
      if (done && glad && over > 1.1 + i * 0.12) p.cheer(tick + i * 0.7); else p.attend(tick * 0.9 + i * 2, duck, 0.05 + duck * 0.9);
      if (done && !glad) { p.head.rotation.y = 0.42 * Math.sin(tick * 4.6 + i * 1.3); p.head.rotation.x = 0; }
      f.set(done && glad ? 0.8 : duck, done && glad ? -0.2 : 0.5 + 0.5 * duck);
    });
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(run: CoreRun): void {
    this.reactor.showEverything(run);
    this.hide(false); this.end.group.visible = this.white.visible = true;
    this.end.update(3, this.camera, true); this.end.group.traverse((o) => { o.visible = true; o.frustumCulled = false; });
    this.white.position.set(0, 0, 5);
  }
}
