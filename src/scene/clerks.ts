import * as T from 'three/webgpu';
import { Fn, color, float, mix, positionGeometry, positionLocal, positionWorld, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLY, FUSE_END, MATCHBOX, NOSE, SLIDE, type ConfettiRun } from '../game/confetti';
import type { Point } from '../game/parts';
import { reflections } from './bay';
import { Confetti, INKED, Paper, printCards } from './cards';
import { Face, Person } from './crew';
import { assemble, block, finish, kit, patches } from './gear';
import { Meadow } from './meadow';
import { smooth } from './planet';
import { Puffs } from './sparks';

// The election office: a table for cutting up cards that have been counted, the shell they go into, and the clerk who
// has been looking forward to this. One unit is a third of a meter. The table is at zero, and y in the rules is away from you.

const FOV = 27, PITCH = 0.79; // radians the camera looks down
const FRAME = { w: 2.12, low: -0.78, high: 2.5 }; // what has to be in the picture, as you see it
const SHELL = new T.Vector3(0, 0, -1.34), R = 0.34, MOUTH = 0.8; // the shell stands in its tube, and this much of it is over the table
const BOX = new T.Vector3(-0.74, 0, -1.32), CONE = new T.Vector3(0.8, 0, -1.38);
const CLERK = { at: new T.Vector3(0.62, -2.58, -2.1), size: 2.05 };
const WALL = -3.05, HOLE = 0.4;
/** The fuse, from the end you light to where it goes into the shell. */
const FUSE = [[FUSE_END.x, 0.03, -FUSE_END.y], [-0.86, 0.03, 0.3], [-0.52, 0.03, -0.02], [0.02, 0.03, -0.02], [0.5, 0.03, -0.24], [0.5, 0.03, -0.66], [0.12, 0.03, -0.74], [0, 0.05, -0.92], [0, 0.16, -1.02]].map((p) => new T.Vector3(...p));

const bare = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
const lathe = (steps: [number, number][], sides = 40) => bare(new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides));
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
const bend = (points: number[][], r: number, sides = 8, steps = 28) => bare(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), steps, r, sides));
const FONT = '"Barlow Semi Condensed", "Arial Narrow", sans-serif';
const GAY = [0xd8433c, 0x3f7fe0, 0xf0c22a, 0x43b04a, 0xf3efe4];

/** Cutting, loading and lighting, and then the same thing from below. */
export class Office {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 0.3, 4000);
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 0.82 / 0.56, 0.3, 60);
  /** Page pixels taken by the readouts. */
  clear = { top: 74, bottom: 120 };
  private size = { w: 1, h: 1 };
  private room = new T.Group();
  private meadow = new Meadow();
  private kit = kit();
  private paper = new Paper();
  private confetti = new Confetti();
  private lamp = new T.DirectionalLight(0xfff0d8, 3);
  private back = new T.DirectionalLight(0x9fd4ff, 1.1);
  private soft = new T.HemisphereLight(0xcfdadd, 0x4a3a26, 1.15);
  private glow = new T.PointLight(0xffa040, 0, 5, 1.5);
  private clerk = new Person(1);
  private face = new Face(0x9a9890, true, 1);
  private hat = new T.Group();
  private shell = new T.Group();
  private cone = new T.Group();
  private level = uniform(0); private loaded!: T.Mesh;
  private shears: { all: T.Group; blades: T.Group[] } = { all: new T.Group(), blades: [] };
  private stamp = new T.Group();
  private box = new T.Group();
  private stick = new T.Group(); private burntHead = uniform(0);
  private flame: T.Mesh; private flicker = uniform(0);
  private fuse!: T.Mesh; private ash!: T.Mesh; private burned = uniform(0); private green = uniform(new T.Vector2(0.6, 0.8)); private inGreen = uniform(0);
  private curve = new T.CatmullRomCurve3(FUSE, false, 'centripetal');
  private flags: T.Group;
  private sparks = new Puffs(70);
  private puff: T.Mesh; private puffed = uniform(9); private thick = uniform(0);
  private run: ConfettiRun | null = null;
  private painted = false;
  private aims: { c: T.PerspectiveCamera; at: T.Vector3; look: T.Vector3 }[] = [];
  private heading = 2.2; private last: Point = { x: 0, y: 0 }; private snap = 0; private pieces = 0;
  private age = 0; private loadedFor: ConfettiRun | null = null;

  constructor() {
    const { scene, room, lamp } = this;
    scene.background = new T.Color(0x0b0e10);
    scene.environment = reflections(); scene.environmentIntensity = 0.7;
    lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024);
    Object.assign(lamp.shadow.camera, { left: -1.9, right: 1.9, top: 2.4, bottom: -2, near: 1, far: 14 });
    lamp.shadow.bias = -0.0006; lamp.shadow.normalBias = 0.012; lamp.shadow.radius = 2.5;
    lamp.position.set(-2.6, 6.4, 1.9); lamp.target.position.set(0, 0, -0.75);
    this.back.position.set(2.5, 3, -4);
    scene.add(lamp, lamp.target, this.back, this.soft, this.glow, room, this.meadow.group, this.confetti.mesh);
    this.buildTable(); this.buildShell(); this.buildTools();
    this.flags = this.buildFuse();

    // The clerk, dressed for the occasion.
    const cap = this.clerk.head.children[0]; // the head comes first, and then what is on it
    for (const o of cap.children.slice(1)) o.removeFromParent(); // no cap today
    const { clerk, hat, face } = this, hair = new T.MeshStandardMaterial({ color: 0x9a9890, roughness: 0.95 }), stripes = new T.MeshStandardNodeMaterial({ roughness: 0.6 }), h = positionLocal;
    stripes.colorNode = Fn(() => mix(color(0xc92f28), color(0xf6c927), smoothstep(0.46, 0.54, h.y.mul(9).add(h.x.atan(h.z).div(6.2832)).fract())))();
    this.add(mergeGeometries([bare(new T.SphereGeometry(0.108, 18, 10, 0, Math.PI * 2, 0, 1.25).scale(0.98, 1.05, 1.08)).translate(0, 0.118, 0.012), ...[-1, 1].map((s) => bare(new T.SphereGeometry(0.036, 10, 8).scale(0.7, 1.3, 1.2)).translate(s * 0.094, 0.1, 0.035))])!, hair, clerk.head);
    this.add(new T.ConeGeometry(0.078, 0.2, 28, 1, true).translate(0, 0.1, 0), stripes, hat);
    this.add(mergeGeometries(Array.from({ length: 14 }, (_, i) => bare(new T.SphereGeometry(0.014, 7, 5)).translate(Math.sin(i * 2.4) * 0.018, 0.205 + chance(i) * 0.026, Math.cos(i * 2.4) * 0.018)))!, new T.MeshStandardMaterial({ color: 0xf6c927, roughness: 0.9 }), hat);
    hat.position.set(0.02, 0.2, 0.0); hat.rotation.z = -0.2; clerk.head.add(hat, face.group);
    // And in his good uniform: boards that lie on the shoulders, brass buttons, a collar and white gloves.
    const chest = clerk.head.parent as T.Group, brass = finish(0xe3b02c, { rough: 0.36, metal: 0.45, worn: 0.4, bare: 0xffe9a8 }), board = (s: number) => mergeGeometries([block(0, 0, 0, 0.13, 0.014, 0.08, 0.005), block(s * 0.05, 0.008, 0, 0.012, 0.012, 0.08, 0.003), block(s * 0.025, 0.008, 0, 0.012, 0.012, 0.08, 0.003)])!.rotateZ(s * -0.52).translate(s * 0.166, 0.459, 0);
    chest.children[0].children[2].removeFromParent();
    this.add(mergeGeometries([board(-1), board(1), ...[0.1, 0.18, 0.26, 0.34].map((y) => bare(new T.SphereGeometry(0.0125, 10, 8).scale(1, 1, 0.6)).translate(0, y, -0.118 - 0.086 * y))])!, brass, chest);
    this.add(new T.CylinderGeometry(0.079, 0.088, 0.05, 24, 1, true).translate(0, 0.485, 0.004), new T.MeshStandardMaterial({ color: 0x1f3d74, roughness: 0.8, side: T.DoubleSide }), chest);
    clerk.glove(new T.MeshStandardMaterial({ color: 0xeeeadf, roughness: 0.8 }), brass);
    clerk.body.position.copy(CLERK.at); clerk.body.scale.setScalar(CLERK.size); clerk.body.rotation.y = Math.PI - 0.24;
    room.add(clerk.body, this.paper.mesh, this.sparks.mesh);

    // A flame, and the smoke that comes with it.
    const fire = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), f = uv(), lick = patches(vec2(f.x.mul(0.35), f.y.mul(0.4).sub(this.flicker.mul(1.3)))).sub(0.5).mul(f.y).mul(0.42), side = f.x.sub(0.5).add(lick).abs(), body = f.y.mul(1.12).pow(0.55).mul(f.y.oneMinus().max(0)).mul(0.62);
    const inside = smoothstep(0.05, -0.12, side.sub(body)), core = smoothstep(0.02, -0.1, side.sub(body.mul(0.55)).add(f.y.sub(0.3).abs().mul(0.16)));
    fire.colorNode = vec3(2.6, 0.85, 0.12).mul(inside).add(vec3(2.3, 1.5, 0.5).mul(core)).add(vec3(0.05, 0.2, 0.9).mul(inside).mul(smoothstep(0.16, 0.02, f.y))).mul(smoothstep(0, 0.05, f.y));
    this.flame = new T.Mesh(new T.PlaneGeometry(0.24, 0.38).translate(0, 0.135, 0), fire); this.flame.renderOrder = 9; room.add(this.flame);
    const smoke = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), q = uv().sub(0.5).mul(2), since = this.puffed;
    const curl = patches(q.mul(0.42).add(vec2(0.2, since.mul(-0.2)))).mul(0.6).add(patches(q.mul(1.2).add(vec2(0, since.mul(-0.35)))).mul(0.4));
    smoke.colorNode = mix(vec3(0.5, 0.47, 0.42), vec3(3.4, 2.2, 0.7), since.mul(-7).exp()).mul(curl.mul(0.8).add(0.35));
    smoke.opacityNode = smoothstep(1, 0.2, q.length().add(curl.oneMinus().mul(0.5))).mul(since.mul(-1.5).exp()).mul(this.thick);
    this.puff = new T.Mesh(new T.PlaneGeometry(1, 1), smoke); this.puff.renderOrder = 8; room.add(this.puff);
  }

  private add(g: T.BufferGeometry, m: T.Material, to: T.Object3D, shade = true): T.Mesh { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = shade; to.add(o); return o; }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const { top, bottom } = this.clear, half = Math.tan((FOV * Math.PI) / 360), open = Math.max(0.3, (h - top - bottom) / h);
    this.aims = ([[this.camera, w / h, open, (bottom - top) / 2 / h], [this.monitorCamera, 0.82 / 0.56, 0.96, 0]] as const).map(([c, a, share, slide]) => {
      const far = Math.max((FRAME.high - FRAME.low) / 2 / (half * share), FRAME.w / 2 / (half * a)), mid = (FRAME.high + FRAME.low) / 2 - slide * 2 * half * far;
      const up = new T.Vector3(0, Math.cos(PITCH), -Math.sin(PITCH)), look = up.clone().multiplyScalar(mid), at = new T.Vector3(0, Math.sin(PITCH), Math.cos(PITCH)).multiplyScalar(far).add(look);
      return { c, at, look };
    });
  }

  /** Where on the table a place on the page is. */
  toTable(x: number, y: number): Point {
    const v = new T.Vector3((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2, 0.5).unproject(this.camera), o = this.camera.position, k = -o.y / (v.y - o.y || -1e-6);
    return { x: o.x + (v.x - o.x) * k, y: -(o.z + (v.z - o.z) * k) };
  }
  /** Where on the page a place on the table is. */
  toPage(x: number, y: number): Point { const v = new T.Vector3(x, 0, -y).project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }; }

  update(run: ConfettiRun, dt: number, still: boolean): void {
    if (!this.painted) { this.painted = true; this.paint(); }
    if (run !== this.run) { this.run = run; this.age = 0; this.pieces = 0; this.loadedFor = null; this.heading = 2.2; this.snap = 0; this.green.value.set(...run.rules.green); this.puffed.value = 9; }
    const t = run.time, below = run.phase === 'party';
    this.age += still ? 0 : dt;
    if (run.fuseAt !== null && this.loadedFor !== run) { this.loadedFor = run; this.confetti.load(run); }
    this.room.visible = !below; this.meadow.group.visible = below;
    this.confetti.mesh.visible = run.sinceBurst >= 0;
    if (below) {
      this.glow.intensity = 0;
      this.meadow.light(this.scene, this.lamp, this.back, this.soft);
      this.meadow.update(run, this.confetti, this.camera, this.monitorCamera, this.size, dt, still);
      return;
    }
    const { lamp, back, soft } = this;
    lamp.position.set(-2.6, 6.4, 1.9); lamp.target.position.set(0, 0, -0.75); lamp.color.setHex(0xfff0d8); lamp.intensity = 3; back.position.set(2.5, 3, -4); back.color.setHex(0x9fd4ff); back.intensity = 1.1; soft.color.setHex(0xcfdadd); soft.groundColor.setHex(0x4a3a26); soft.intensity = 1.15;
    Object.assign(lamp.shadow.camera, { left: -1.9, right: 1.9, top: 2.4, bottom: -2, near: 1, far: 14 }); lamp.shadow.camera.updateProjectionMatrix();
    this.scene.environmentIntensity = 0.7;

    this.posePaper(run, t);
    this.poseTools(run, t, dt);
    const hot = this.poseFire(run, t, still);
    this.poseShell(run, t);
    this.poseClerk(run, t, still);

    // It went off in here.
    const { confetti } = this, since = run.sinceBurst;
    if (run.phase === 'room') {
      confetti.age.value = since; confetti.from.value.set(SHELL.x, MOUTH + 0.2, SHELL.z); confetti.reach.value.set(2.3, 1.5, 2.1); confetti.lift.value = 1.3; confetti.sink.value = 0.95; confetti.size.value = 0.34; confetti.floor.value = 0.02; confetti.much.value = 0.62;
      confetti.sun.value.set(-0.35, 0.86, 0.3).normalize(); confetti.bright.value.set(1.1, 1, 0.82); confetti.shade.value.set(0.4, 0.4, 0.42);
      this.glow.position.set(SHELL.x, 1.2, SHELL.z + 0.4); this.glow.intensity = 60 * Math.exp(-since * 7);
      this.puffed.value = since; this.thick.value = 0.95; this.puff.position.set(0, 1 + since * 0.4, SHELL.z + 0.5); this.puff.scale.setScalar(1.4 + 1.8 * (1 - Math.exp(-since * 6)) + since * 0.3);
    } else if (run.phase === 'fall') { this.puffed.value = t - run.phaseAt; this.thick.value = 0.8; this.puff.position.set(0, 0.2 + (t - run.phaseAt) * 0.7, SHELL.z + 0.45); this.puff.scale.setScalar(0.7 + (t - run.phaseAt) * 1.3); }
    this.puff.visible = this.puffed.value < 4; this.puff.quaternion.copy(this.camera.quaternion);
    const jolt = still ? 0 : (run.phase === 'fall' ? Math.exp(-(t - run.phaseAt) * 5) : run.phase === 'room' ? 2.4 * Math.exp(-since * 5) : 0) + 0.6 * this.thump(run, t) + 0.12 * hot * smooth(0.5, 1, run.burned);
    for (const { c, at, look } of this.aims) {
      if (c.fov !== FOV) c.fov = FOV;
      c.aspect = c === this.camera ? this.size.w / this.size.h : 0.82 / 0.56; c.updateProjectionMatrix();
      c.position.copy(at); c.position.x += Math.sin(t * 91) * 0.022 * jolt; c.position.y += Math.sin(t * 77) * 0.022 * jolt; c.lookAt(look); c.updateMatrixWorld();
    }
  }
  private thump(run: ConfettiRun, t: number): number { const c = run.card; return c && t > c.stampedAt + 0.05 ? Math.exp(-(t - c.stampedAt - 0.05) * 14) : 0; }

  private posePaper(run: ConfettiRun, t: number): void {
    const { paper } = this, at = new T.Vector3(), to = new T.Vector3();
    paper.clear();
    run.pieces.forEach((p, n) => {
      const card = run.cards[p.card], up = 0.008 + 0.0011 * (n % 9);
      if (p.goneAt === null || t < p.goneAt) {
        // Out of the slot of the box, turning over once on the way.
        const k = smooth(0, 1, (t - card.inAt) / SLIDE), in_ = 1 - k, marks = t > card.stampedAt + 0.05 ? card.stamps : card.stamps - 1;
        at.set(p.x + (BOX.x - p.x) * in_, up + in_ * 0.42 + 0.5 * k * in_, -p.y + (BOX.z + 0.3 + p.y) * in_);
        paper.put(p, card.print, Math.max(0, marks), at, p.turn + in_ * 1.4, in_ * 0.9, 0, 0.3 + 0.7 * k);
        return;
      }
      const k = (t - p.goneAt) / FLY;
      if (k >= 1) return;
      const wild = chance(p.id + 0.3) - 0.5, e = k * k * (3 - 2 * k); // up, over, and in
      to.set(SHELL.x + wild * 0.2, MOUTH - 0.1, SHELL.z + (chance(p.id + 0.7) - 0.5) * 0.2);
      at.set(p.x + (to.x - p.x) * e, up + (to.y - up) * smooth(0, 0.85, k) + 1.15 * 4 * k * (1 - k) * 0.62, -p.y + (to.z + p.y) * e);
      const small = Math.min(1, 0.3 / Math.sqrt(p.area)); // or it would not fit
      paper.put(p, card.print, card.stamps, at, p.turn + k * (5 + 6 * wild), k * (9 + wild * 7), wild * k * 4, 1 + (small - 1) * smooth(0.25, 0.9, k));
    });
    paper.done();
  }

  private poseTools(run: ConfettiRun, t: number, dt: number): void {
    // The scissors: they point where the finger goes, and every cut closes them.
    const { all, blades } = this.shears, hand = run.phase === 'cut' ? run.hand : null, left = run.pieces.length;
    if (left !== this.pieces) { if (left > this.pieces) this.snap = 1; this.pieces = left; }
    this.snap = Math.max(0, this.snap - dt * 7);
    all.visible = !!hand;
    if (hand) {
      const dx = hand.x - this.last.x, dy = hand.y - this.last.y, far = Math.hypot(dx, dy);
      if (far > 0.004) { let d = Math.atan2(dy, dx) - this.heading; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; this.heading += d * (1 - Math.exp(-far * 14)); }
      this.last = { ...hand };
      all.position.set(hand.x, 0.05, -hand.y); all.rotation.set(0, this.heading, 0);
      const open = 0.34 * (1 - Math.sin(Math.min(1, this.snap) * Math.PI)) * (0.75 + 0.25 * Math.sin(t * 17));
      blades.forEach((b, i) => { b.rotation.y = (i ? 1 : -1) * open; });
    }
    // The stamp, with nobody's hand on it, because everybody can see whose it is.
    const card = run.card, s = card ? t - card.stampedAt : 9;
    this.stamp.visible = s < 0.5;
    if (card && s < 0.5) {
      const p = run.pieces.find((q) => q.card === run.at) ?? { x: 0, y: 0, turn: card.lean }, twice = card.stamps > 1, x = INKED.x - (twice ? 0.13 : 0), y = INKED.y + (twice ? 0.13 : 0), c = Math.cos(p.turn), n = Math.sin(p.turn);
      this.stamp.position.set(p.x + c * x - n * y, s < 0.05 ? 0.9 * (1 - s / 0.05) : 1.5 * smooth(0.1, 0.5, s) ** 1.5, -(p.y + n * x + c * y)); this.stamp.rotation.y = p.turn + (twice ? -0.22 : 0.09); this.stamp.scale.y = s < 0.12 && s > 0.05 ? 0.88 : 1;
    }
    // The matches come in from the right when it is time.
    const on = run.phase === 'match' ? smooth(0, 0.32, t - run.phaseAt) : run.phase === 'fuse' ? 1 - smooth(0.2, 0.6, t - run.phaseAt) : 0;
    this.box.visible = on > 0; this.box.position.set(MATCHBOX.x + (1 - on) * 1.6, 0, -MATCHBOX.y);
    this.box.rotation.y = 0.03 * Math.sin(run.rub * 40);
  }

  /** The match and the fuse. Gives back how much is on fire, 0 to 1. */
  private poseFire(run: ConfettiRun, t: number, still: boolean): number {
    const { stick, flame, sparks, glow } = this, burning = run.fuseAt !== null && run.phase !== 'room', part = run.burned;
    this.flicker.value = still ? 0 : t % 60;
    stick.visible = run.phase === 'match' && t > run.phaseAt + 0.25;
    this.burntHead.value = run.burnsSince === null ? 0 : smooth(0, 0.7, t - run.burnsSince);
    stick.position.set(run.match.x, run.holding ? 0.2 : 0.045, -run.match.y); stick.rotation.set(0, run.holding ? -0.72 : -0.1, run.holding ? 0.13 : 0);
    const flare = run.burnsSince === null ? 0 : 1 + 1.3 * Math.exp(-(t - run.burnsSince) * 7);
    flame.visible = flare > 0 && stick.visible;
    flame.position.set(run.match.x, 0.21, -run.match.y); flame.quaternion.copy(this.camera.quaternion);
    const left = run.burnsSince === null || run.rules.match === Infinity ? 1 : 1 - smooth(0.75, 1, (t - run.burnsSince) / run.rules.match) * 0.6; flame.scale.setScalar(Math.max(0.01, flare * left));
    sparks.clear();
    const eye = this.camera.quaternion, at = new T.Vector3();
    if (run.phase === 'match' && run.burnsSince === null && run.rub > 0.02) for (let i = 0; i < 7; i++) sparks.add(at.set(run.match.x - chance(i + Math.floor(t * 30)) * 0.14, 0.12 + chance(i * 3 + t) * 0.05, -run.match.y + (chance(i * 7 + t) - 0.5) * 0.08), 0.03, eye, 3, 1.5, 0.4);
    if (run.phase === 'match' && run.lit) { const beat = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 7); sparks.add(at.set(FUSE_END.x, 0.06, -FUSE_END.y), 0.2 + 0.12 * beat, eye, 1.5 * beat + 0.3, 0.9 * beat + 0.18, 0.12); } // here
    if (flame.visible) { glow.position.set(run.match.x, 0.42, -run.match.y); glow.intensity = (1.6 + 0.35 * Math.sin(t * 31)) * flare; }
    // The fuse burns down, and throws sparks.
    this.fuse.visible = this.ash.visible = run.phase !== 'room' && run.phase !== 'cut' && !(run.phase === 'nose' && t < run.phaseAt);
    this.burned.value = run.phase === 'fall' ? part + (1.01 - part) * smooth(0.03, 0.2, t - run.phaseAt) : part; this.inGreen.value = run.green ? 1 : 0; this.flags.visible = this.fuse.visible && part < 0.01; // what is left of it goes along with the shell
    if (burning && run.phase === 'fuse') {
      const p = this.curve.getPointAt(Math.min(0.999, part)), beat = 0.8 + 0.4 * Math.abs(Math.sin(t * 37));
      sparks.add(at.copy(p).setY(p.y + 0.02), 0.34 * beat, eye, 1.7, 0.85, 0.22); sparks.add(at, 0.13 * beat, eye, 7, 5, 2.6);
      for (let i = 0; i < 34; i++) { const n = i * 7.7, life = 0.22 + 0.32 * chance(n), k = ((t + chance(n + 1) * life) / life) % 1, turn = Math.floor((t + chance(n + 1) * life) / life), a = chance(n + turn * 1.37) * 6.283, v = 0.25 + 0.75 * chance(n + turn * 2.71); sparks.add(at.set(p.x + Math.cos(a) * v * 0.42 * k, p.y + 0.03 + (0.5 + v * 0.5) * 0.62 * k - 0.5 * k * k, p.z + Math.sin(a) * v * 0.42 * k), 0.034 * (1 - k * 0.7), eye, 4.6 * (1 - k), 2.6 * (1 - k), 0.8 * (1 - k)); }
      glow.position.set(p.x, p.y + 0.34, p.z); glow.intensity = 1.5 * beat;
    } else if (!flame.visible && run.phase !== 'room') glow.intensity = 0;
    sparks.done();
    return burning ? 1 : 0;
  }

  private poseShell(run: ConfettiRun, t: number): void {
    const { shell, cone } = this, gone = run.phase === 'fall' ? t - run.phaseAt : 0;
    this.level.value = run.phase === 'room' ? 0 : Math.min(1, run.filled); this.loaded.position.y = -0.12 + 0.76 * this.level.value; this.loaded.visible = run.filled > 0.005 && run.phase !== 'room';
    const drop = gone > 0.06 ? (gone - 0.06) ** 2 * 26 : 0;
    shell.position.set(SHELL.x, -drop, SHELL.z); shell.visible = drop < 12;
    // The nose: up, over, and screwed on.
    const k = run.phase === 'cut' ? 0 : run.phase === 'nose' ? (t - run.phaseAt) / NOSE : 1, over = smooth(0.02, 0.5, k), down = smooth(0.5, 0.72, k), screw = smooth(0.66, 1, k);
    cone.position.set(CONE.x + (SHELL.x - CONE.x) * over, 0.3 * Math.sin(over * Math.PI) + (MOUTH + 0.42 * (1 - down)) * over - drop, CONE.z + (SHELL.z - CONE.z) * over);
    cone.rotation.y = 0.5 + screw * 9; cone.visible = shell.visible;
    if (run.phase === 'room') { const s = run.sinceBurst; cone.position.set(0.15 * s, MOUTH + 9 * s, SHELL.z); cone.rotation.set(s * 5, 0, s * 3); cone.visible = s < 1; } else cone.rotation.x = cone.rotation.z = 0;
  }

  private poseClerk(run: ConfettiRun, t: number, still: boolean): void {
    const { clerk, face, hat } = this, fire = run.fuseAt !== null, s = run.sinceBurst, live = still ? 0 : t, lost = run.card?.lost && run.phase === 'cut', twice = !!run.card && run.card.stamps > 1;
    if (run.phase === 'room') {
      clerk.attend(live, 0, 0.25 * Math.exp(-s * 2)); face.set(0.1, 0.7, Math.sin(s * 6) > 0.8 || s < 0.5 ? 1 : 0); hat.position.set(0.05, 0.19, 0); hat.rotation.z = -0.7;
      return;
    }
    hat.position.set(0.02, 0.2, 0); hat.rotation.z = -0.2;
    if (run.phase === 'fall') { if (still) clerk.attend(0, 0, 0); else clerk.cheer(t); face.set(1, -0.3); return; }
    if (fire) { const k = smooth(0, 0.35, t - run.fuseAt!); clerk.attend(live, k, k * (0.35 + 0.4 * run.burned)); face.set(run.green ? 1 : 0.35 + 0.4 * run.burned, 1, run.burned > 0.4 && !run.green ? 1 : 0); return; }
    clerk.attend(live, 0, 0);
    if (lost) face.set(0.85, 1); else if (twice) face.set(0.5, -1); else face.set(this.snap > 0.2 ? 0.55 : 0.14 + 0.06 * Math.sin(live * 2), run.phase === 'match' ? 0.5 : -0.15, Math.sin(live * 1.1) > 0.985 ? 1 : 0);
  }

  /** Puts everything in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    this.room.visible = this.meadow.group.visible = this.confetti.mesh.visible = true;
    for (const o of [this.shears.all, this.stamp, this.box, this.stick, this.flame, this.fuse, this.ash, this.flags, this.puff, this.loaded, this.paper.mesh]) o.visible = true;
    this.sparks.clear(); this.sparks.add(new T.Vector3(), 0.01, this.camera.quaternion, 1, 1, 1); this.sparks.done();
  }

  private buildTable(): void {
    const { room, kit: k } = this, add = this.add.bind(this);
    // The top, with a hole for the shell.
    const s = new T.Shape([[-4, -2.6], [4, -2.6], [4, 1.86], [-4, 1.86]].map(([x, y]) => new T.Vector2(x, y))), wood = new T.MeshStandardNodeMaterial(), p = positionGeometry.xy;
    s.holes.push(new T.Path(Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return new T.Vector2(SHELL.x + Math.cos(a) * HOLE, -SHELL.z + Math.sin(a) * HOLE); })));
    const dirt = patches(p.mul(0.34)), fine = patches(p.mul(2.1)), brush = patches(vec2(p.x.mul(0.3), p.y.mul(9)));
    wood.colorNode = mix(color(0x4b5457), color(0x363e42), dirt).mul(fine.mul(0.08).add(brush.mul(0.1)).add(0.86)); wood.roughnessNode = float(0.5).sub(dirt.mul(0.12)); wood.metalnessNode = float(0.45);
    const top = add(new T.ShapeGeometry(s), wood, room); top.rotation.x = -Math.PI / 2; top.position.y = -0.03; top.castShadow = false;
    // A cutting mat: green, with a grid, and with the marks of everybody who sat here before.
    const mat = new T.MeshStandardNodeMaterial(), q = positionWorld.xz, W = 1.12, D = 0.98, g = uv().sub(0.5).mul(vec2(W * 2, D * 2));
    const line = (v: T.Node<'float'>, every: number, wide: number) => smoothstep(wide * 1.8, wide * 0.8, v.div(every).add(0.5).fract().sub(0.5).abs().mul(every)), inside = smoothstep(W - 0.05, W - 0.056, g.x.abs()).mul(smoothstep(D - 0.05, D - 0.056, g.y.abs()));
    const grid = line(g.x, 0.1, 0.0016).max(line(g.y, 0.1, 0.0016)).mul(0.34).max(line(g.x, 0.5, 0.0028).max(line(g.y, 0.5, 0.0028)).mul(0.75)).mul(inside).max(smoothstep(0.008, 0.004, g.x.abs().sub(W - 0.05).abs()).mul(smoothstep(D - 0.04, D - 0.05, g.y.abs())).max(smoothstep(0.008, 0.004, g.y.abs().sub(D - 0.05).abs()).mul(smoothstep(W - 0.04, W - 0.05, g.x.abs()))).mul(0.8));
    const slits = smoothstep(0.9, 0.98, patches(vec2(g.x.mul(0.5).add(g.y.mul(4.1)), g.y.mul(0.4).sub(g.x.mul(2.1))))).mul(0.2);
    mat.colorNode = Fn(() => mix(mix(color(0x0f3d2c), color(0x0b2f23), patches(q.mul(0.6))), color(0xd8c65a), grid.mul(0.8).mul(patches(q.mul(1.7)).mul(0.35).add(0.65))).mul(slits.oneMinus()))(); mat.roughnessNode = float(0.72); mat.metalnessNode = float(0);
    const pad = add(new T.PlaneGeometry(W * 2, D * 2), mat, room); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.002; pad.castShadow = false;
    add(block(0, 0, 0, W * 2 + 0.012, D * 2 + 0.012, 0.03, 0.006).rotateX(-Math.PI / 2).translate(0, -0.015, 0), k.rubber, room);
    // The tube the shell stands in.
    add(lathe([[HOLE - 0.045, -0.4], [HOLE - 0.045, 0.02], [HOLE - 0.02, 0.05], [HOLE + 0.05, 0.05], [HOLE + 0.08, 0.02], [HOLE + 0.08, -0.03]], 56).translate(SHELL.x, 0, SHELL.z), k.steel, room);
    const tube = new T.MeshBasicNodeMaterial({ side: T.BackSide }), y = positionWorld.y;
    tube.colorNode = vec3(0.03, 0.034, 0.036).add(vec3(1.5, 0.95, 0.25).mul(smoothstep(0.03, 0.015, y.div(0.42).fract().sub(0.5).abs().mul(0.42))).mul(0.7)).mul(smoothstep(-5, 0, y));
    add(new T.CylinderGeometry(HOLE - 0.04, HOLE - 0.04, 6, 40, 1, true).translate(SHELL.x, -3, SHELL.z), tube, room, false);
    add(mergeGeometries(Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + 0.2; return bare(new T.CylinderGeometry(0.018, 0.018, 0.02, 6)).translate(SHELL.x + Math.cos(a) * (HOLE + 0.035), 0.055, SHELL.z + Math.sin(a) * (HOLE + 0.035)); }))!, k.dark, room);
    // The wall behind the clerk.
    const panels: T.BufferGeometry[] = [], dark: T.BufferGeometry[] = [], lamps: T.BufferGeometry[] = [];
    for (let i = -3; i <= 3; i++) { const x = i * 1.5 - 0.57; panels.push(block(x, -0.8, WALL, 1.42, 5, 0.1, 0.03)); dark.push(block(x + 0.75, -0.8, WALL + 0.05, 0.1, 5, 0.12, 0.02)); lamps.push(block(x + 0.75, 0.2, WALL + 0.12, 0.02, 1.4, 0.02, 0.004)); }
    add(mergeGeometries(panels)!, finish(0x5a6a70, { rough: 0.6, metal: 0.3, worn: 0.4 }), room, false); room.add(assemble(k, { dark }));
    add(mergeGeometries(lamps)!, new T.MeshBasicMaterial({ color: new T.Color(2, 1.45, 0.6) }), room, false);
    add(new T.PlaneGeometry(20, 6).rotateX(-Math.PI / 2).translate(0, -3.15, -1), k.dark, room, false);
    // Somebody has hung up a string of flags.
    const cord = new T.CatmullRomCurve3([[-1.7, 1.12, WALL + 0.2], [-0.85, 0.82, WALL + 0.25], [0.12, 1.08, WALL + 0.2], [0.95, 0.8, WALL + 0.25], [1.9, 1.12, WALL + 0.2]].map((v) => new T.Vector3(...v)));
    add(new T.TubeGeometry(cord, 40, 0.008, 5), k.rubber, room, false);
    GAY.forEach((hex, c) => { const flags: T.BufferGeometry[] = []; for (let i = c; i < 22; i += GAY.length) { const v = cord.getPointAt((i + 0.5) / 22), f = new T.BufferGeometry(); f.setAttribute('position', new T.BufferAttribute(new Float32Array([-0.06, 0, 0, 0.06, 0, 0, 0, -0.17, 0.015]), 3)); f.computeVertexNormals(); flags.push(f.rotateZ((chance(i) - 0.5) * 0.2).translate(v.x, v.y, v.z + 0.01)); } add(mergeGeometries(flags)!, new T.MeshStandardMaterial({ color: hex, roughness: 0.8, side: T.DoubleSide }), room); });
    // The ballot box.
    const blue = finish(0x24406e, { rough: 0.55, metal: 0.25, worn: 0.6 }), gold = finish(0xd9a03c, { rough: 0.35, metal: 0.8, worn: 0.3, bare: 0xffe2a0 }), o = new T.Group();
    add(mergeGeometries([block(0, 0.3, 0, 0.62, 0.56, 0.5, 0.03), block(0, 0.6, 0, 0.68, 0.06, 0.56, 0.02)])!, blue, o);
    add(mergeGeometries([block(0, 0.632, 0, 0.36, 0.012, 0.07, 0.004), block(0, 0.42, 0.253, 0.5, 0.03, 0.02, 0.006), block(0, 0.02, 0, 0.66, 0.05, 0.54, 0.015), ...[-1, 1].flatMap((x) => [-1, 1].map((z) => block(x * 0.3, 0.3, z * 0.24, 0.05, 0.6, 0.05, 0.012)))])!, gold, o);
    add(block(0, 0.1, 0.254, 0.5, 0.05, 0.02, 0.004), k.black, o); add(block(0, 0.64, 0, 0.3, 0.012, 0.022, 0.002), k.black, o, false);
    o.position.copy(BOX); o.rotation.y = 0.14; room.add(o); this.ballot = o;
  }
  private ballot = new T.Group();

  private buildShell(): void {
    const { shell, cone, room } = this, add = this.add.bind(this), navy = finish(0x1f3d74, { rough: 0.34, metal: 0.35, worn: 0.5 }), gold = finish(0xe3b02c, { rough: 0.36, metal: 0.45, worn: 0.45, bare: 0xffe9a8 });
    // Half of the front is a window, so everybody can see how full it is.
    const GAP = 0.62, wall = (r: number, y0: number, y1: number, from: number, long: number) => bare(new T.CylinderGeometry(r, r, y1 - y0, 48, 1, true, from, long)).translate(0, (y0 + y1) / 2, 0);
    navy.side = T.DoubleSide;
    add(mergeGeometries([wall(R, -1.6, 0.14, 0, Math.PI * 2), wall(R, 0.14, 0.62, GAP, Math.PI * 2 - GAP * 2), wall(R, 0.62, MOUTH - 0.03, 0, Math.PI * 2), wall(R - 0.035, -0.4, MOUTH - 0.02, GAP, Math.PI * 2 - GAP * 2)])!, navy, shell);
    add(mergeGeometries([lathe([[R - 0.04, MOUTH - 0.05], [R - 0.04, MOUTH], [R + 0.012, MOUTH], [R + 0.02, MOUTH - 0.02], [R + 0.012, MOUTH - 0.06]]), lathe([[R + 0.001, 0.09], [R + 0.014, 0.095], [R + 0.014, 0.135], [R + 0.001, 0.14]]), lathe([[R + 0.001, 0.62], [R + 0.014, 0.625], [R + 0.014, 0.665], [R + 0.001, 0.67]]), ...[-1, 1].map((s) => block(0, 0.38, R, 0.03, 0.5, 0.03, 0.006).rotateY(s * GAP))])!, gold, shell);
    // The paper in it, from the side and from above. The same pattern of scraps does for both.
    const scraps = (at: T.Node<'vec2'>) => Fn(() => {
      const one = (p: T.Node<'vec2'>, n: number) => { const c = p.floor(), f = p.fract().sub(0.5), a = c.x.mul(12.9898).add(c.y.mul(78.233)).add(n).sin().mul(43758.5).fract(), b = c.x.mul(39.35).add(c.y.mul(11.14)).add(n).sin().mul(24634.6).fract(), t = a.mul(6.28), u = vec2(f.x.mul(t.cos()).add(f.y.mul(t.sin())), f.y.mul(t.cos()).sub(f.x.mul(t.sin()))).abs(); return { on: smoothstep(0.42, 0.38, u.x.max(u.y.mul(1.35))), tone: b }; };
      const lay = (v: T.Node<'vec3'>, p: T.Node<'vec2'>, n: number, dim: number) => { const { on, tone } = one(p, n); return mix(v, mix(mix(vec3(0.82, 0.75, 0.6), vec3(0.82, 0.5, 0.09), smoothstep(0.55, 0.57, tone)), vec3(0.16, 0.25, 0.5), smoothstep(0.9, 0.91, tone)).mul(tone.mul(3.7).fract().mul(0.45).add(dim)), on); };
      return lay(lay(lay(vec3(0.12, 0.1, 0.07), at.mul(9), 1, 0.3), at.mul(8.3).add(0.4), 5, 0.45), at.mul(7.4).add(0.7), 9, 0.6);
    })();
    const seen = new T.MeshStandardNodeMaterial({ roughness: 0.8 }), v = positionGeometry, high = v.y.add(0.12).div(0.76);
    seen.colorNode = Fn(() => { const edge = high.sub(patches(vec2(v.x.mul(3), 0.3)).sub(0.5).mul(0.07)); return mix(vec3(0.018, 0.022, 0.03), scraps(vec2(v.x.atan(v.z).mul(R), v.y)), smoothstep(0.004, -0.004, edge.sub(this.level))); })();
    add(wall(R - 0.03, -0.12, 0.66, -GAP - 0.1, GAP * 2 + 0.2), seen, shell, false).receiveShadow = true;
    const glass = new T.MeshStandardMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false }); add(wall(R - 0.004, 0.13, 0.63, -GAP, GAP * 2), glass, shell, false).renderOrder = 3;
    const pile = new T.MeshStandardNodeMaterial({ roughness: 0.85 }); pile.colorNode = scraps(positionGeometry.xz);
    const heap = new T.CircleGeometry(R - 0.04, 32).rotateX(-Math.PI / 2); this.loaded = add(heap, pile, shell, false); this.loaded.receiveShadow = true;
    // The nose, with a fuse cap on top.
    add(lathe([[R - 0.045, -0.06], [R - 0.045, 0.0], [R + 0.004, 0.0], [R + 0.004, 0.06], [R - 0.02, 0.2], [R - 0.09, 0.4], [R - 0.17, 0.54]]), navy, cone);
    add(mergeGeometries([lathe([[R - 0.17, 0.54], [R - 0.16, 0.56], [0.11, 0.66], [0.05, 0.72], [0, 0.73]]), lathe([[R + 0.005, 0.005], [R + 0.014, 0.01], [R + 0.014, 0.05], [R + 0.004, 0.056]])])!, gold, cone);
    room.add(shell, cone);
  }

  private buildTools(): void {
    const { room, kit: k, shears, stamp, box, stick } = this, add = this.add.bind(this), o = (l: number[][]) => l.map(([x, y]) => ({ x, y }));
    // Scissors, pointing along x, with the place where they cut at zero.
    const flat = (g: T.BufferGeometry) => g.rotateX(-Math.PI / 2), red = finish(0xc22f24, { rough: 0.35, metal: 0.1, worn: 0.2 });
    for (const s of [-1, 1]) {
      const b = new T.Group(), shape = new T.Shape(o([[-0.05, -0.028 * s], [0.3, -0.004 * s], [0.33, 0.004 * s], [0.3, 0.012 * s], [-0.05, 0.03 * s]].map(([x, y]) => [x, y])).map((p) => new T.Vector2(p.x, p.y)));
      add(flat(bare(new T.ExtrudeGeometry(shape, { depth: 0.009, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 }))).translate(0, s > 0 ? 0.012 : 0, 0), k.steel, b);
      add(flat(bare(new T.TorusGeometry(0.085, 0.021, 10, 30).scale(1.3, 0.82, 1))).translate(-0.32, 0.012, s * 0.092), red, b);
      add(bend([[-0.04, 0.012, s * -0.01], [-0.12, 0.012, s * 0.012], [-0.22, 0.012, s * 0.05]], 0.022, 8, 10), red, b);
      b.position.x = -0.14; shears.all.add(b); shears.blades.push(b);
    }
    add(bare(new T.CylinderGeometry(0.02, 0.02, 0.04, 14)).translate(-0.14, 0.014, 0), k.brass, shears.all);
    room.add(shears.all);
    // The stamp.
    add(mergeGeometries([block(0, 0.05, 0, INKED.w + 0.05, 0.08, INKED.h + 0.05, 0.02)])!, k.dark, stamp); add(block(0, 0.008, 0, INKED.w, 0.016, INKED.h, 0.004), red, stamp);
    add(lathe([[0.075, 0.09], [0.07, 0.12], [0.036, 0.17], [0.034, 0.3], [0.05, 0.34], [0.088, 0.4], [0.088, 0.46], [0.05, 0.51], [0, 0.52]], 28), finish(0x8a4a22, { rough: 0.3, metal: 0.05, worn: 0.2, bare: 0xc98a52 }), stamp); room.add(stamp);
    // The matchbox, on its back, with the strip toward you.
    const { w, h, strip } = MATCHBOX, thick = 0.17, sand = new T.MeshStandardNodeMaterial({ roughness: 0.98 }), grit = patches(positionGeometry.xz.mul(6)), worn = patches(vec2(positionGeometry.x.mul(0.5), positionGeometry.z.mul(5)));
    sand.colorNode = Fn(() => mix(color(0x3a1a12), color(0x6a3524), grit).mul(worn.mul(0.35).add(0.75)))();
    add(mergeGeometries([block(0, thick / 2 - 0.02, 0, w * 2, thick - 0.03, h * 2, 0.012)])!, finish(0xd9b93c, { rough: 0.75, metal: 0, worn: 0.2, bare: 0xf4e6b0 }), box);
    add(mergeGeometries([block(-w - 0.03, thick / 2 - 0.02, 0, 0.08, thick - 0.06, h * 2 - 0.04, 0.01)])!, finish(0xefe6cf, { rough: 0.8, metal: 0, worn: 0.1 }), box);
    const mid = -(strip[0] + strip[1]) / 2 + MATCHBOX.y; add(bare(new T.BoxGeometry(w * 2 - 0.04, 0.008, strip[1] - strip[0])).translate(0, thick - 0.034, mid), sand, box);
    this.matchTop = new T.Mesh(new T.PlaneGeometry(w * 2 - 0.05, h * 2 - (strip[1] - strip[0]) - 0.07), new T.MeshStandardMaterial({ roughness: 0.7 })); this.matchTop.rotation.x = -Math.PI / 2; this.matchTop.position.set(0, thick - 0.03, -h + 0.025 + (h * 2 - (strip[1] - strip[0]) - 0.07) / 2); this.matchTop.receiveShadow = true; box.add(this.matchTop);
    room.add(box);
    // One match. The head is at zero.
    const twig = new T.MeshStandardNodeMaterial({ roughness: 0.85 }), x = positionGeometry.x; twig.colorNode = Fn(() => mix(mix(color(0xd9b98a), color(0xb98f5a), patches(vec2(x.mul(0.8), positionGeometry.y.mul(9)))), color(0x14100d), smoothstep(-0.22, -0.05, x).mul(this.burntHead)))();
    add(block(-0.4, 0, 0, 0.8, 0.042, 0.042, 0.005), twig, stick); const tip = new T.MeshStandardNodeMaterial({ roughness: 0.7 }); tip.colorNode = mix(color(0xc4281c), color(0x120c0a), this.burntHead);
    add(bare(new T.SphereGeometry(0.046, 16, 12).scale(1.45, 1, 1)), tip, stick); room.add(stick);
  }
  private matchTop!: T.Mesh;

  /** The fuse across the table, the ash it leaves, and two pegs where the green begins and ends. */
  private buildFuse(): T.Group {
    const { curve, room } = this, along = uv().x, around = uv().y, cord = new T.MeshStandardNodeMaterial({ roughness: 0.9 });
    const twist = along.mul(160).add(around.mul(2)).fract().sub(0.5).abs().mul(2), good = smoothstep(this.green.x.sub(0.001), this.green.x.add(0.001), along).mul(smoothstep(this.green.y.add(0.001), this.green.y.sub(0.001), along));
    cord.colorNode = Fn(() => { along.lessThan(this.burned).discard(); return mix(mix(color(0xd8c9a0), color(0x8a7440), twist), mix(color(0x4bd23a), color(0x1f8a1c), twist), good); })();
    cord.emissiveNode = vec3(0.12, 0.85, 0.08).mul(good).mul(this.inGreen.mul(1.6).add(0.32)).add(vec3(5, 1.6, 0.2).mul(smoothstep(0.012, 0, along.sub(this.burned)).mul(smoothstep(0, 0.002, this.burned))));
    this.fuse = this.add(new T.TubeGeometry(curve, 220, 0.027, 10), cord, room);
    const char = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); char.colorNode = vec3(0.012, 0.01, 0.009);
    char.opacityNode = smoothstep(this.burned, this.burned.sub(0.01), along).mul(smoothstep(0, 0.3, around)).mul(smoothstep(1, 0.7, around)).mul(patches(vec2(along.mul(9), around)).mul(0.5).add(0.4));
    const line = new T.BufferGeometry(), pos: number[] = [], us: number[] = [], index: number[] = [], N = 160;
    for (let i = 0; i <= N; i++) { const p = curve.getPointAt(i / N), d = curve.getTangentAt(i / N), n = new T.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(0.05); for (const s of [-1, 1]) { pos.push(p.x + n.x * s, 0.006, p.z + n.z * s); us.push(i / N, (s + 1) / 2); } if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
    line.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); line.setAttribute('uv', new T.BufferAttribute(new Float32Array(us), 2)); line.setIndex(index);
    char.side = T.DoubleSide; this.ash = this.add(line, char, room, false);
    const g = new T.Group(); room.add(g);
    // The loose end, frayed.
    this.add(mergeGeometries(Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * 6.28; return bend([[FUSE_END.x, 0.03, -FUSE_END.y], [FUSE_END.x + 0.02 + Math.cos(a) * 0.022, 0.03 + Math.sin(a) * 0.012, -FUSE_END.y + 0.05], [FUSE_END.x + 0.03 + Math.cos(a) * 0.05, 0.025 + Math.sin(a) * 0.018, -FUSE_END.y + 0.095]], 0.006, 5, 6); }))!, new T.MeshStandardMaterial({ color: 0xcdb98a, roughness: 0.95 }), g);
    return g;
  }

  /** The lettering, once it is there. */
  private paint(): void {
    printCards();
    const picture = (w: number, h: number, u: number, draw: (g: CanvasRenderingContext2D, font: (px: number, weight?: number) => void) => void) => {
      const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = Math.round(w * u); c.height = Math.round(h * u);
      g.textAlign = 'center'; g.textBaseline = 'middle'; draw(g, (px, weight = 700) => { g.font = `${weight} ${px}px ${FONT}`; });
      for (let i = 0; i < 120; i++) { g.fillStyle = chance(i) > 0.5 ? '#0000000e' : '#ffffff10'; const s = 3 + chance(i + 0.4) * 40; g.fillRect(chance(i + 0.1) * c.width, chance(i + 0.2) * c.height, s, s * 0.3); }
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
    };
    const star = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.42 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); };
    const { room } = this;
    // On the wall.
    const poster = new T.Mesh(new T.PlaneGeometry(1.02, 1.24), new T.MeshStandardMaterial({ roughness: 0.75, map: picture(1.02, 1.24, 380, (g, font) => {
      g.fillStyle = '#17325f'; g.fillRect(0, 0, 388, 471); g.save(); g.translate(194, 205); for (let i = 0; i < 24; i += 2) { g.fillStyle = '#23457f'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 420, (i / 24) * 6.2832, ((i + 1) / 24) * 6.2832); g.fill(); } g.restore();
      g.fillStyle = '#f3cf35'; star(g, 194, 214, 104); g.fillStyle = '#17325f'; g.save(); g.translate(194, 222); g.rotate(-0.12); g.fillStyle = '#f7f1dc'; g.fillRect(-36, -48, 72, 96); g.strokeStyle = '#a32a1c'; g.lineWidth = 9; g.beginPath(); g.moveTo(-19, 2); g.lineTo(-4, 20); g.lineTo(24, -24); g.stroke(); g.restore();
      g.fillStyle = '#f7f1dc'; font(66); g.fillText('EVERY VOTE', 194, 62, 350); g.fillText('COUNTS', 194, 362, 350); g.fillStyle = '#f3cf35'; font(50); g.fillText('ONCE', 194, 422, 350);
    }) })); poster.position.set(-0.56, 0.02, WALL + 0.07); poster.receiveShadow = true; room.add(poster);
    // On the box.
    const plate = new T.Mesh(new T.PlaneGeometry(0.44, 0.24), new T.MeshStandardMaterial({ roughness: 0.6, map: picture(0.44, 0.24, 560, (g, font) => { g.fillStyle = '#f7f1dc'; g.fillRect(0, 0, 246, 134); g.strokeStyle = '#a32a1c'; g.lineWidth = 6; g.strokeRect(6, 6, 234, 122); g.fillStyle = '#a32a1c'; font(56); g.fillText('OLD VOTES', 123, 48, 216); g.fillStyle = '#17325f'; font(34, 600); g.fillText('ALREADY COUNTED', 123, 97, 216); }) })); plate.position.set(0, 0.275, 0.256); this.ballot.add(plate);
    // Around the shell, over the window. And on the matches.
    const band = new T.Mesh(new T.CylinderGeometry(R + 0.0145, R + 0.0145, 0.075, 40, 1, true, -0.8, 1.6).translate(0, 0.705, 0), new T.MeshStandardMaterial({ roughness: 0.5, transparent: true, map: picture(0.56, 0.075, 900, (g, font) => { g.fillStyle = '#f3cf35'; font(66); g.fillText('★ CONFETTI ★', 252, 37, 480); }) })); this.shell.add(band);
    const m = this.matchTop.material as T.MeshStandardMaterial, { width: w, height: h } = (this.matchTop.geometry as T.PlaneGeometry).parameters;
    m.map = picture(w, h, 460, (g, font) => { const W = w * 460, H = h * 460; g.fillStyle = '#a32a1c'; g.fillRect(0, 0, W, H); g.strokeStyle = '#f3cf35'; g.lineWidth = 5; g.strokeRect(9, 9, W - 18, H - 18); g.fillStyle = '#f3cf35'; star(g, 50, H / 2, 28); star(g, W - 50, H / 2, 28); g.fillStyle = '#f7f1dc'; font(H * 0.42); g.fillText('LIBERTY', W / 2, H * 0.37, W - 170); font(H * 0.24, 600); g.fillText('MATCHES', W / 2, H * 0.73, W - 170); }); m.needsUpdate = true;
  }
}
