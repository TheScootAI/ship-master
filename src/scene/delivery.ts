import * as T from 'three/webgpu';
import { Fn, smoothstep, texture, time, uniform, uv, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hornSeconds, noteAt } from '../game/horns';
import { type PelicanRun, type VehicleKind } from '../game/pelican';
import { enamel } from './daylight';
import { Pelican, clamp, frame } from './pelican';
import { smooth } from './planet';
import { HATCH, TANK, Tracks, missile, tank } from './tanks';
import { JOINT, WHEEL, car, walker, wheel, type Mount } from './vehicles';

const PALE = new T.Color(1.1, 1.1, 1.05), READY = new T.Color(1.9, 1.5, 0.2), BLUE = new T.Color(0.2, 0.75, 1.9);
/** The frame around each cargo: how wide and long, how far above its feet it sits, and how far its plates reach down. */
type Hold = 'walks' | 'drives' | 'tracks'; // everything on legs hangs the same way, and so does everything on wheels, and both tanks
const HOLDS: Hold[] = ['walks', 'drives', 'tracks'];
const GRIP: Record<Hold, { wide: number; long: number; up: number }> = { walks: { wide: 2.9, long: 2, up: 5 }, drives: { wide: 2.7, long: 3, up: 3 }, tracks: { wide: 3.9, long: 4.4, up: 3.3 } };
const CABLES = 4;
const ROUNDS = 40; // in the air at once
const OURS = new T.Color(4, 2.7, 0.9), THEIRS = new T.Color(4, 0.35, 0.12);

/** Black shapes with a soft edge. `across` is how many meters the picture is wide. */
function soften(across: number, soft: number, draw: (g: CanvasRenderingContext2D, k: number, half: number) => void): HTMLCanvasElement {
  const N = 256, c = document.createElement('canvas'), g = c.getContext('2d')!, k = N / across;
  c.width = c.height = N;
  // Drawn far outside the picture, so only its blurred shadow falls inside. That works on phones that lack canvas filters.
  g.shadowColor = '#000'; g.shadowBlur = soft * k; g.shadowOffsetX = N * 2; g.fillStyle = '#000';
  g.translate(-N * 2, 0);
  g.beginPath();
  draw(g, k, N / 2);
  g.fill();
  return c;
}
const boxes = (across: number, soft: number, list: [number, number, number, number][]) => new T.CanvasTexture(soften(across, soft, (g, k, half) => { for (const [x, z, w, l] of list) g.rect((x - w / 2) * k + half, (z - l / 2) * k + half, w * k, l * k); }));

/** What the sun throws on flat ground when it shines on a model that stands at 0: every face of it, pushed down along the light. */
export function castBy(model: T.Object3D, sun: T.Vector3, soft: number): { canvas: HTMLCanvasElement; x: number; z: number; across: number } {
  const v = new T.Vector3(), flat: number[] = [], home = model.matrix.clone();
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  model.updateMatrixWorld(true);
  const back = model.matrixWorld.clone().invert(), m = new T.Matrix4();
  model.traverse((o) => {
    if (!(o instanceof T.Mesh) || !o.geometry.attributes.skin) return;
    const p = o.geometry.attributes.position;
    m.multiplyMatrices(back, o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      const x = v.x - (sun.x / sun.y) * v.y, z = v.z - (sun.z / sun.y) * v.y;
      flat.push(x, z); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
  });
  model.matrix.copy(home);
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, across = Math.max(x1 - x0, z1 - z0) + soft * 3;
  // First as it is, a few faces at a time: all of them in one go with a soft edge take a phone half a second. Then the soft edge around the whole.
  const N = 256, hard = document.createElement('canvas'), h = hard.getContext('2d')!, k = N / across; hard.width = hard.height = N;
  for (let i = 0; i < flat.length;) {
    h.beginPath();
    for (const end = Math.min(flat.length, i + 6 * 200); i < end; i += 6) { // all turned the same way round, or two faces would cancel out
      const ax = (flat[i] - x) * k + N / 2, az = (flat[i + 1] - z) * k + N / 2, bx = (flat[i + 2] - x) * k + N / 2, bz = (flat[i + 3] - z) * k + N / 2, cx = (flat[i + 4] - x) * k + N / 2, cz = (flat[i + 5] - z) * k + N / 2;
      h.moveTo(ax, az); if ((bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0) { h.lineTo(bx, bz); h.lineTo(cx, cz); } else { h.lineTo(cx, cz); h.lineTo(bx, bz); } h.closePath();
    }
    h.fill();
  }
  return { x, z, across, canvas: soften(across, soft, (g) => { g.drawImage(hard, 0, 0); }) };
}
interface Cast { mesh: T.Mesh; x: number; z: number; sun: T.Vector3 }
/** A vehicle, in the parts that move. The gun mounts sit on the body, and `kicks` is how far each has jumped back. */
interface Vehicle { group: T.Group; body: T.Group; legs: { hip: T.Group; knee: T.Group; foot: T.Mesh }[]; wheels: T.Mesh[]; tracks: Tracks | null; mounts: (Mount & { mesh: T.Mesh; kicked: number; turned: number })[]; shadow: Cast }

// Shadows fall away from a low sun. The cargo's one runs in to meet it as it comes down.
const dark = (opacity: number, map: T.Texture) => {
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, depthTest: false, color: 0x05070b, map }));
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  return mesh;
};
const cast = (opacity: number): Cast => ({ mesh: dark(opacity, new T.CanvasTexture(soften(1, 0, () => {}))), x: 0, z: 0, sun: new T.Vector3() });

type Place = (x: number, y: number, up: number) => T.Vector3;

/** Everything only a delivery needs: the Pelican, what hangs under it, the light it was called to, and the camera behind it. */
export class Delivery {
  readonly group = new T.Group();
  readonly pelican = new Pelican();
  private power = uniform(0); // the lamps of the vehicle
  private readonly made = new Map<VehicleKind, Vehicle>(); // each is built the first time it is asked for
  private readonly paint: T.Material;
  private frames: Record<Hold, { group: T.Group; plates: T.Mesh[] }>;
  private cables: T.Mesh[];
  private beam: T.Mesh;
  private beamPower = uniform(1);
  private light: T.Mesh;
  private ring: T.Mesh;
  private ringMat: T.MeshBasicMaterial;
  private pulse: T.Mesh;
  private foot = new T.Group(); // straight below the cargo
  private footMat: T.MeshBasicMaterial;
  private plumb: T.Mesh;
  private plumbMat: T.MeshBasicMaterial;
  private shadow: Cast; // of the Pelican
  private under: Record<Hold, T.Mesh>; // the dark right below it, once it is near the ground
  private rounds: T.InstancedMesh;
  private missiles: T.InstancedMesh;
  private run: PelicanRun | null = null;
  private at = new T.Vector3();
  private aim = new T.Vector3();
  private base = 0;
  private lean = { x: 0, z: 0 };
  private kick = 0;
  private spin = 0;
  private shot = 0; // how many of its rounds have made a gun jump
  private jolted = 0;
  private readonly holes = new Map<number, T.Vector3>(); // where each missile came out
  private rolled = 0;
  private closeness = 0;
  private ended = 0;

  constructor(glow: T.Texture) {
    this.paint = enamel(this.power);
    const add = (o: T.Object3D, g: T.BufferGeometry, m: T.Material) => { const mesh = new T.Mesh(g, m); o.add(mesh); return mesh; };
    const steel = enamel(this.pelican.lamps), plate = clamp();
    const grip = (kind: Hold) => {
      const { wide, long } = GRIP[kind], group = new T.Group(), plates: T.Mesh[] = [];
      add(group, frame(wide, long), steel);
      for (const s of [1, -1]) for (const f of [1, -1]) { const c = add(group, plate, steel); c.position.set(s * (wide / 2 + 0.06), -0.1, f * (long / 2 - 0.55)); if (kind !== 'walks') c.scale.set(1, kind === 'drives' ? 0.62 : 0.9, 1); plates.push(c); }
      return { group, plates };
    };
    this.frames = { walks: grip('walks'), drives: grip('drives'), tracks: grip('tracks') };
    const line = new T.CylinderGeometry(0.045, 0.045, 1, 6).translate(0, -0.5, 0);
    const wire = new T.MeshBasicMaterial({ color: 0x0c0d0f });
    this.cables = Array.from({ length: CABLES }, () => new T.Mesh(line, wire));

    // The blue light the diver threw: thin and bright, and dim once you hang over it.
    const pillar = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide });
    pillar.fragmentNode = Fn(() => {
      const off = uv().x.sub(0.5).abs().mul(2), up = uv().y, body = off.oneMinus().max(0), pulse = up.mul(30).sub(time.mul(5)).sin().mul(0.13).add(0.92);
      return vec4(vec3(0.12, 0.6, 2.2).add(vec3(1.5, 1.9, 1.6).mul(body.pow(5))).mul(pulse), smoothstep(0, 0.6, body).mul(up.oneMinus().pow(1.1)).mul(this.beamPower));
    })();
    this.beam = new T.Mesh(new T.PlaneGeometry(1, 170).translate(0, 85, 0), pillar);
    const adding = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, depthTest: false } as const;
    const pool = new T.MeshBasicNodeMaterial(adding);
    pool.colorNode = vec3(0.03, 0.26, 0.8).mul(texture(glow, uv()).a.pow(1.5));
    this.light = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pool);
    const mark = (c: T.Color, opacity = 1) => new T.MeshBasicMaterial({ color: c.clone(), transparent: true, opacity, depthTest: false, depthWrite: false, fog: false });
    const flat = (g: T.BufferGeometry, m: T.Material) => new T.Mesh(g.rotateX(-Math.PI / 2), m);
    const dashes = (n: number, inner: number) => mergeGeometries(Array.from({ length: n }, (_, i) => new T.RingGeometry(inner, 1, 10, 1, (i / n) * 6.283, 4.7 / n)))!;
    this.ringMat = mark(BLUE);
    this.ring = flat(dashes(10, 0.93), this.ringMat);
    this.pulse = flat(new T.RingGeometry(0.96, 1, 48), mark(BLUE, 0.6));
    this.footMat = mark(PALE);
    this.foot.add(flat(new T.RingGeometry(0.62, 0.8, 32), this.footMat), ...[0, 1, 2, 3].map((k) => { const q = flat(new T.PlaneGeometry(0.16, 0.9), this.footMat); q.position.set(Math.sin(k * Math.PI / 2) * 1.35, 0, Math.cos(k * Math.PI / 2) * 1.35); q.rotation.y = k * Math.PI / 2; return q; }));
    this.plumbMat = mark(PALE, 0.4);
    this.plumbMat.depthTest = true;
    this.plumb = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 1, 5).translate(0, 0.5, 0), this.plumbMat);
    this.shadow = cast(0.55);
    this.under = { walks: dark(1, boxes(6, 0.55, [[0.86, -0.1, 1.1, 1.7], [-0.86, -0.1, 1.1, 1.7]])), drives: dark(1, boxes(9, 0.7, [[0, -0.1, 2.5, 4.6], [1.28, WHEEL.front, 0.7, 1.2], [-1.28, WHEEL.front, 0.7, 1.2], [1.28, WHEEL.back, 0.7, 1.2], [-1.28, WHEEL.back, 0.7, 1.2]])), tracks: dark(1, boxes(14, 0.8, [[0, 0, TANK.wide * 2, TANK.long * 2 - 1]])) };
    this.under.walks.scale.setScalar(6); this.under.drives.scale.setScalar(9); this.under.tracks.scale.setScalar(14);
    this.rounds = new T.InstancedMesh(new T.CylinderGeometry(0.075, 0.012, 1, 6).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ fog: false }), ROUNDS);
    for (let i = 0; i < ROUNDS; i++) this.rounds.setColorAt(i, OURS);
    this.missiles = new T.InstancedMesh(missile(), this.paint, 16);
    this.group.add(this.missiles, this.rounds, this.shadow.mesh, ...Object.values(this.under), this.pelican.group, ...HOLDS.map((k) => this.frames[k].group), ...this.cables, this.beam, this.light, this.ring, this.pulse, this.foot, this.plumb);
    this.light.renderOrder = 3;
    for (const o of [this.ring, this.pulse, ...this.foot.children]) o.renderOrder = 5;
    this.beam.renderOrder = 6; this.plumb.renderOrder = 6;
    for (const k of HOLDS) this.frames[k].group.traverse((q) => { q.renderOrder = 8; });
    this.pelican.group.traverse((q) => { q.renderOrder = 9; });
    this.group.traverse((o) => { o.frustumCulled = false; });
    this.group.visible = false;
    this.vehicle('mech'); this.vehicle('frv'); this.vehicle('bastion'); // the shaders are the same for all of them
  }

  private vehicle(kind: VehicleKind): Vehicle {
    const known = this.made.get(kind);
    if (known) return known;
    const add = (o: T.Object3D, g: T.BufferGeometry) => { const mesh = new T.Mesh(g, this.paint); o.add(mesh); return mesh; };
    const group = new T.Group(), body = new T.Group(), legs: Vehicle['legs'] = [], wheels: T.Mesh[] = [];
    group.add(body);
    const p = walker(kind), c = car(kind), k = tank(kind);
    let tracks: Tracks | null = null;
    if (p) { // joint by joint, so it can hang limp and then stand up
      add(body, p.hips); add(body, p.torso);
      for (const s of [1, -1]) {
        const hip = new T.Group(), knee = new T.Group();
        hip.position.x = s * JOINT.out; knee.position.y = -JOINT.thigh;
        add(hip, p.thigh); hip.add(knee); add(knee, p.shin);
        const foot = add(knee, p.foot);
        foot.position.y = -JOINT.shin;
        legs.push({ hip, knee, foot });
        group.add(hip);
      }
    } else if (k) {
      add(body, k.body);
      tracks = new Tracks(this.paint);
      group.add(tracks.shoes, tracks.wheels);
    } else {
      add(body, c!.body);
      const tire = wheel();
      for (const z of [WHEEL.front, WHEEL.back]) for (const s of [1, -1]) { const w = add(group, tire); w.position.set(s * WHEEL.out, WHEEL.r, z); wheels.push(w); }
    }
    const mounts = (p?.mounts ?? k?.mounts ?? [c!.mount]).map((m) => { const mesh = add(body, m.model); mesh.position.set(...m.at); return { ...m, mesh, kicked: 0, turned: 0 }; });
    group.traverse((q) => { q.renderOrder = 8; q.frustumCulled = false; });
    const made = { group, body, legs, wheels, tracks, mounts, shadow: cast(0.74) };
    this.group.add(group, made.shadow.mesh);
    this.made.set(kind, made);
    return made;
  }

  /** Puts all of it in the picture, so its shaders are ready before it is needed. */
  showEverything(): void { for (const o of this.group.children) o.visible = true; this.group.visible = true; }

  begin(run: PelicanRun): void {
    this.run = run;
    this.at.set(0, 0, 0);
    this.lean = { x: 0, z: 0 };
    this.kick = this.spin = this.rolled = this.closeness = this.ended = this.shot = this.jolted = 0;
    this.vehicle(run.kind).mounts.forEach((m) => { m.kicked = 0; m.mesh.rotation.set(0, 0, 0); });
    this.holes.clear();
    this.power.value = 0;
  }

  /** Where the muzzle is, for flashes and shells. */
  muzzle(): T.Vector3 { return this.pelican.gun.localToWorld(new T.Vector3(0, -0.22, -2.9)); }
  /** Where one of the vehicle's own guns ends. It has several: `shot` counts the rounds, and they take turns. */
  barrel(arm = 0, shot = 0): T.Vector3 {
    const guns = this.vehicle(this.run!.kind).mounts.filter((m) => m.arm === arm), m = guns[shot % guns.length];
    return m.mesh.localToWorld(new T.Vector3(...(m.ends?.[(shot * 7) % m.ends.length] ?? m.end)));
  }
  /** Right over the hatch that someone used to get into a tank. */
  hatch(gunner: boolean): T.Vector3 { const [x, y, z] = gunner ? HATCH.gunner : HATCH.driver; return this.vehicle(this.run!.kind).body.localToWorld(new T.Vector3(x, y, z)); }
  get craftAt(): T.Vector3 { return this.pelican.group.position; }
  /** The two streams of an engine. */
  exhaust(side: number): T.Vector3 { return this.pelican.group.localToWorld(new T.Vector3(side * 4.75, -2, 0.6)); }
  /** A shell just left. */
  recoil(): void { this.kick = 1; }

  update(run: PelicanRun, t: number, dt: number, place: Place, sun: T.Vector3): void {
    const { craft: c, cargo: g, mark } = run, walks = run.make.walks, hold: Hold = walks ? 'walks' : run.make.crew ? 'tracks' : 'drives', v = this.vehicle(run.kind), ease = (k: number) => 1 - Math.exp(-dt * k);
    this.base = place(mark.x, mark.y, 0).y;
    // The body: tips the way it speeds up, like anything that hangs from its engines.
    const at = place(c.x, c.y, 0).setY(this.base + c.up + (run.hovering ? 0.16 * Math.sin(t * 1.7) : 0));
    const over = run.hovering ? 0 : Math.max(0, ...[-20, -8, 0, 12, 30].map((k) => place(c.x, c.y - k, 0).y + 13 - at.y)); // nobody flies through a hill
    at.y += over;
    this.lean.x += ((run.tilt < 1 && !run.flown ? 0.13 : 0) + Math.max(-0.3, c.ay * 0.022) - (run.flown ? 0.12 * (1 - run.tilt) : 0) - this.lean.x) * ease(3.2);
    this.lean.z += (-c.ax * 0.03 - this.lean.z) * ease(3.2);
    const body = this.pelican.group;
    body.position.copy(at);
    body.rotation.set(this.lean.x + 0.012 * Math.sin(t * 2.1), -c.face, this.lean.z + 0.014 * Math.sin(t * 1.3), 'YXZ');
    this.pelican.pose(run.tilt, -(run.helm.x + run.push.x) * 0.05, run.flown ? 1.5 : 1 + 0.08 * Math.sin(t * 31) + (1 - run.tilt) * 0.5);
    this.pelican.lamps.value = (t * 1.1) % 1 < 0.12 ? 2.2 : 0.55;
    this.kick *= Math.exp(-dt * 20);
    const to = place(run.aim.x, run.aim.y, 1), down = Math.atan2(at.y - to.y, Math.hypot(run.aim.x - c.x, run.aim.y - c.y));
    this.pelican.gun.rotation.set(run.trigger && !run.flown ? -down - this.lean.x : -0.1, -(run.gun - c.face), 0);
    this.pelican.gun.children[0].position.z = this.kick * 0.32;
    body.updateMatrixWorld(true);

    // The cargo. Its height eases from the level of the light to the ground right under it.
    const ground = place(g.x, g.y, 0).y, feet = g.low + this.base + over + (ground - this.base) * smooth(7, 0, g.low), box = GRIP[hold], stands = run.grounded || run.releasedAt !== null || run.crashedAt !== null;
    const thing = v.group;
    for (const [k, q] of this.made) q.group.visible = q.shadow.mesh.visible = k === run.kind;
    thing.position.set(at.x + (g.x - c.x), feet, at.z + (g.y - c.y));
    thing.rotation.set(0, 0, 0, 'YXZ');
    const smashed = run.result.delivery!.smashed && run.crashedAt !== null, tumble = smashed ? smooth(0, 0.35, t - run.crashedAt!) : 0;
    const sway = stands ? 0 : 1 / Math.max(4, run.cable + 3);
    thing.rotation.set(g.sy * sway * -0.8 - (run.make.crew ? tumble * 0.15 : 0), -g.face, -g.sx * sway * 0.8 + tumble * (walks ? 1.42 : run.make.crew ? 0.17 : 2.7), 'YXZ');
    if (tumble) thing.position.y += tumble * (walks ? 1.1 : run.make.crew ? -0.62 : 2.3);
    this.power.value = smashed ? 0.12 * +(Math.sin(t * 37) > 0.4) : run.aboardAt !== null ? 1 : run.grounded || run.releasedAt !== null ? 0.35 : 0.12;
    if (run.horn && t - run.horn.at < hornSeconds(run.horn.is)) this.power.value = noteAt(run.horn.is, t - run.horn.at) < 0 ? 0.05 : run.horn.is.broken ? 0.7 : 2.6; // the lamps blink along
    if (walks) this.stand(v, run, t, dt, stands && !smashed, smashed); else if (v.tracks) this.crawl(v, run, t, dt, stands); else this.drive(v, run, t, dt, stands, smashed);
    this.recoils(v, run, t, dt);

    // Frame, plates and cables. Once it lets go, they run back up to the belly.
    for (const k of HOLDS) this.frames[k].group.visible = k === hold;
    const { group: grip, plates } = this.frames[hold], free = run.releasedAt ?? run.cutAt, open = free === null ? 0 : smooth(0, 0.3, t - free);
    if (free === null) { grip.position.copy(thing.position).setY(feet + box.up); grip.rotation.copy(thing.rotation); }
    else { const hung = body.localToWorld(new T.Vector3(0, -0.25 - run.cable, 0)); if (t - free < 0.3) hung.y = Math.max(hung.y, grip.position.y); grip.position.lerp(hung, Math.min(1, dt * 14)); grip.rotation.set(0, -c.face, 0); }
    plates.forEach((q, i) => { q.rotation.z = (i < 2 ? 1 : -1) * open * 0.75; });
    grip.updateMatrixWorld();
    this.cables.forEach((o, i) => {
      const sx = i % 2 ? 1 : -1, sz = i < 2 ? 1 : -1, from = body.localToWorld(new T.Vector3(sx * 0.98, -0.1, 0.4 + sz * box.long * 0.42)), end = grip.localToWorld(new T.Vector3(sx * (box.wide / 2 - 0.1), 0.05, sz * box.long * 0.45)), way = end.clone().sub(from), long = way.length();
      o.visible = long > 0.25;
      o.position.copy(from); o.scale.set(1, long, 1); o.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), way.normalize());
    });

    // Marks on the ground.
    const spot = place(mark.x, mark.y, 0.35), far = spot.distanceTo(this.at), gone = run.flown ? Math.max(0, 1 - (t - free!) * 2) : 1, ready = run.steady && !run.flown, near = smooth(24, 5, run.drift);
    this.beam.visible = this.light.visible = gone > 0;
    this.beam.position.copy(spot);
    this.beam.scale.set((Math.max(0.75, far / 95) * (1 - near) + 0.34 * near) * gone, 1, 1);
    this.beam.rotation.y = Math.atan2(this.at.x - spot.x, this.at.z - spot.z);
    this.beamPower.value = 0.95 - 0.55 * near;
    this.light.position.copy(spot); this.light.scale.setScalar(17 * gone * (1 - 0.5 * smooth(3, 0, g.low)));
    this.ring.visible = gone > 0; this.ring.position.copy(spot); this.ring.scale.set(run.ring, 1, run.ring); this.ring.rotation.y = t * 0.25;
    this.ringMat.color.lerp(ready ? READY : BLUE, ease(9));
    const beat = (t * 0.7) % 1;
    this.pulse.visible = !run.hovering; this.pulse.position.copy(spot); this.pulse.scale.set(run.ring + 9 * beat, 1, run.ring + 9 * beat);
    (this.pulse.material as T.MeshBasicMaterial).opacity = 0.7 * (1 - beat);
    this.foot.visible = this.plumb.visible = !run.flown && !run.grounded && run.tilt > 0.35 && t > 1;
    this.foot.position.copy(place(g.x, g.y, 0.4));
    this.footMat.color.lerp(ready ? READY : PALE, ease(9)); this.plumbMat.color.copy(this.footMat.color);
    this.footMat.opacity = smooth(0.35, 0.8, run.tilt);
    this.plumb.position.copy(this.foot.position); this.plumb.scale.set(1, Math.max(0.01, feet - this.foot.position.y), 1); this.plumbMat.opacity = 0.42 * this.footMat.opacity;
    // Shadows fall away from the sun, further the higher the thing is.
    this.shine(v, sun);
    const world = place(0, 0, 0), lay = (o: T.Mesh, x: number, z: number) => { o.position.set(x, place(x - world.x, z - world.z, 0.06).y, z); };
    const lands = ({ mesh, x, z }: Cast, from: T.Vector3, high: number, face: number) => {
      const k = high / sun.y, a = Math.cos(face), b = Math.sin(face);
      lay(mesh, from.x - sun.x * k + x * a - z * b, from.z - sun.z * k + x * b + z * a);
      mesh.rotation.y = -face;
    };
    lands(this.shadow, at, at.y - this.base, c.face * 0.5);
    lands(v.shadow, thing.position, Math.max(0, g.low), g.face * 0.5);
    (v.shadow.mesh.material as T.MeshBasicMaterial).opacity = 0.74 * (1 - 0.8 * tumble);
    for (const k of HOLDS) this.under[k].visible = k === hold;
    const below = this.under[hold];
    lay(below, thing.position.x, thing.position.z);
    below.rotation.y = -g.face;
    (below.material as T.MeshBasicMaterial).opacity = 0.9 * smooth(6, 0, g.low);
  }

  /** Draws the shadows again if the sun stands somewhere else over this battlefield, or if this vehicle never had one. */
  private shine(v: Vehicle, sun: T.Vector3): void {
    const draw = (q: Cast, model: T.Object3D, soft: number, pose?: () => void) => {
      if (q.sun.distanceToSquared(sun) < 1e-4) return;
      q.sun.copy(sun);
      pose?.();
      const { x, z, across, canvas } = castBy(model, sun, soft), m = q.mesh.material as T.MeshBasicMaterial;
      q.x = x; q.z = z; q.mesh.scale.setScalar(across);
      const old = m.map!;
      old.image = canvas; old.needsUpdate = true;
    };
    draw(this.shadow, this.pelican.group, 1.3);
    draw(v.shadow, v.group, 0.5, () => { // an exosuit stands up straight for its picture
      if (!v.legs.length) return;
      v.body.position.y = JOINT.thigh + JOINT.shin;
      for (const { hip, knee, foot } of v.legs) { hip.position.y = v.body.position.y; hip.rotation.x = 0.25; knee.rotation.x = -0.5; foot.rotation.x = 0.25; }
    });
  }

  /** Every shot in the air, as a line of light. */
  shots(run: PelicanRun, t: number, place: Place): void {
    const o = new T.Object3D(), a = new T.Vector3(), b = new T.Vector3();
    let n = 0, shells = 0;
    const draw = (from: T.Vector3, to: T.Vector3, at: number, lands: number, long: number, thick: number, color: T.Color) => {
      if (n >= ROUNDS || t < at || t >= lands) return;
      const far = from.distanceTo(to), p = (t - at) / (lands - at), l = Math.min(long, far * 0.4);
      o.position.lerpVectors(from, to, Math.min(1, p + l / 2 / far)); o.lookAt(to); o.scale.set(thick, thick, l); o.updateMatrix();
      this.rounds.setMatrixAt(n, o.matrix); this.rounds.setColorAt(n++, color);
    };
    const muzzle = this.muzzle();
    for (const s of run.fired.slice(-10)) draw(muzzle, place(s.toX, s.toY, 1), s.at, s.lands, 6, 1.3, OURS);
    for (const s of run.incoming.slice(-22)) draw(a.copy(place(s.x, s.y, 1.9)), b.copy(this.craftAt).add(new T.Vector3(s.toX - run.craft.x, s.hit ? 0.2 : 2.5, s.hit ? 0 : -3)), s.at, s.hit ? s.lands : s.lands + 0.1, 4, 1.4, THEIRS);
    for (let i = Math.max(0, run.parting.length - (run.make.arms.some((a) => a.gun === 'missile') ? 60 : 14)); i < run.parting.length; i++) {
      const s = run.parting[i], { gun } = run.make.arms[s.arm!];
      if (gun === 'missile') {
        const p = this.missile(run, i, t, place), q = p && this.missile(run, i, t + 0.02, place);
        if (!p || !q) continue;
        if (shells < this.missiles.instanceMatrix.count) { o.position.copy(p); o.lookAt(q); o.scale.setScalar(1.2); o.updateMatrix(); this.missiles.setMatrixAt(shells++, o.matrix); }
        const out = Math.min(5, p.distanceTo(this.holes.get(i)!) * 2); // its fire, behind it, and never through the box it came from
        if (out > 0.5) draw(p, p.clone().addScaledVector(q.sub(p).normalize(), -out), t, t + 1, 2.2, 1.7, OURS);
      }
      else if (gun !== 'flamer') draw(this.barrel(s.arm, i), place(s.toX, s.toY, 1.2), s.at, s.lands, gun === 'tank-gun' ? 9 : 7, gun === 'tank-gun' ? 2.6 : gun === 'autocannon' ? 1.5 : 1.1, OURS);
    }
    for (const s of run.bounced.slice(-12)) draw(a.copy(place(s.x, s.y, 1.7)), this.shield(s.at), s.at, s.lands, 4, 1.2, THEIRS);
    this.missiles.count = shells; this.missiles.visible = shells > 0; this.missiles.instanceMatrix.needsUpdate = true;
    this.rounds.count = n;
    this.rounds.visible = n > 0;
    this.rounds.instanceMatrix.needsUpdate = true;
    this.rounds.instanceColor!.needsUpdate = true;
  }

  /** The exosuit's knees: folded while it hangs, down in a crouch as it lands, and up when the pilot wakes it. */
  private stand(v: Vehicle, run: PelicanRun, t: number, dt: number, stands: boolean, smashed: boolean): void {
    const hit = run.crashedAt ?? (run.grounded ? this.ended || (this.ended = t) : null), awake = run.aboardAt === null ? 0 : smooth(0, 0.5, t - run.aboardAt);
    const squat = smashed ? 0.9 : stands ? 0.62 * (1 - awake) + 0.25 * Math.exp(-(t - (hit ?? t)) * 5) + 0.1 : 0.34 + 0.05 * Math.sin(t * 1.4);
    const bend = squat, hip = JOINT.thigh * Math.cos(bend) + JOINT.shin * Math.cos(bend * 0.95) + 0.2;
    v.body.position.y = stands ? hip : 2.2; // it hangs by its body, so there only the legs move
    for (const [i, { hip: h, knee, foot }] of v.legs.entries()) {
      const odd = smashed ? (i ? 0.5 : -0.3) : 0;
      h.position.y = v.body.position.y; h.rotation.x = bend + odd; knee.rotation.x = -bend * 1.95; foot.rotation.x = bend * 0.95;
    }
    const firing = run.parting.length > 0 && t - run.parting.at(-1)!.at < 0.2;
    v.body.rotation.x = stands ? 0.06 * (1 - awake) + (firing ? 0.012 * Math.sin(t * 90) : 0) : 0.05;
  }

  /** Where a shot hits the shield: anywhere on it, and the same place every time it is asked about the same shot. */
  shield(at: number): T.Vector3 {
    const m = this.vehicle(this.run!.kind).mounts.find((q) => q.arm < 0)!;
    return m.mesh.localToWorld(new T.Vector3(1.2 * Math.sin(at * 91.7), 0.4 + 1.6 * Math.sin(at * 57.3), -0.25));
  }

  /** Guns jump back when they fire, and barrels turn. The shield jumps when it is hit. */
  private recoils(v: Vehicle, run: PelicanRun, t: number, dt: number): void {
    for (; this.shot < run.parting.length; this.shot++) {
      const { arm } = run.parting[this.shot], guns = v.mounts.filter((m) => m.arm === arm), m = guns[this.shot % guns.length];
      m.kicked = 1; m.turned++;
    }
    for (; this.jolted < run.bounced.length && run.bounced[this.jolted].lands <= t; this.jolted++) for (const m of v.mounts) if (m.arm < 0) m.kicked = 1;
    const awake = run.aboardAt !== null && t - run.aboardAt > 0.35;
    this.spin += ((awake ? 34 : 0) - this.spin) * (1 - Math.exp(-dt * 5));
    for (const m of v.mounts) {
      m.kicked *= Math.exp(-dt * (m.kick > 0.6 ? 5 : 11));
      m.mesh.position.z = m.at[2] + m.kicked * m.kick;
      if (m.spins === 'steady') m.mesh.rotation.z += this.spin * dt;
      if (m.spins === 'steps') m.mesh.rotation.z += (m.turned * (Math.PI / 3) - m.mesh.rotation.z) * (1 - Math.exp(-dt * 14));
    }
  }

  /** Where a missile is: straight up out of its hole, and then over and down on what it was meant for. Null when it is not in the air. */
  missile(run: PelicanRun, i: number, t: number, place: Place): T.Vector3 | null {
    const s = run.parting[i], p = (t - s.at) / (s.lands - s.at);
    if (p < 0 || p >= 1) return null;
    const from = this.holes.get(i) ?? this.barrel(s.arm, i), to = place(s.toX, s.toY, 0.8), far = from.distanceTo(to), wild = Math.sin(i * 12.9), q = 1 - p;
    this.holes.set(i, from);
    const up = new T.Vector3(from.x + wild * 1.6, from.y + 8 + far * 0.2, from.z - 1), over = new T.Vector3(from.x + (to.x - from.x) * 0.62 + wild * 5, to.y + 9 + far * 0.24, from.z + (to.z - from.z) * 0.62);
    return from.clone().multiplyScalar(q * q * q).addScaledVector(up, 3 * q * q * p).addScaledVector(over, 3 * q * p * p).addScaledVector(to, p * p * p);
  }

  /** A tank sinks into its tracks as it lands, rocks when it fires, and squats when it sets off. */
  private crawl(v: Vehicle, run: PelicanRun, t: number, dt: number, stands: boolean): void {
    if (run.grounded && !this.ended) this.ended = t;
    const since = this.ended ? t - this.ended : 9, up = run.aboardAt === null ? 0 : t - run.aboardAt, speed = up > 0.45 ? 6 * smooth(0.45, 2.2, up) : 0;
    this.rolled += speed * dt;
    v.tracks!.roll(this.rolled);
    const kicked = Math.max(0, ...v.mounts.filter((m) => m.kick > 0.6).map((m) => m.kicked)), idle = up ? 0.006 * Math.sin(t * 61) : 0;
    v.body.position.set(0, stands ? -0.13 * Math.exp(-since * 3.4) * Math.cos(since * 9) + idle + (speed ? 0.02 * Math.sin(t * 11) + 0.012 * Math.sin(t * 27) : 0) : 0.05, 0);
    v.body.rotation.x = 0.03 * kicked + (speed ? 0.022 * smooth(0.45, 0.9, up) * smooth(2.4, 1.4, up) + 0.006 * Math.sin(t * 5.3) : 0);
    for (const m of v.mounts) if (m.turns) {
      const low = run.parting.length ? 0.012 : 0.09; // it rests with its nose up
      m.mesh.rotation.y = -run.traverse;
      m.mesh.rotation.x += ((run.crashedAt !== null && !run.aboardAt ? -0.13 : up > 0.3 ? low : m.kick > 0.6 ? 0.02 : 0.09) - m.mesh.rotation.x) * (1 - Math.exp(-dt * 4));
    }
  }

  /** The FRV settles on its springs, and its wheels turn as far as it rolls. */
  private drive(car: Vehicle, run: PelicanRun, t: number, dt: number, stands: boolean, smashed: boolean): void {
    if (run.grounded && !this.ended) this.ended = t;
    const since = this.ended ? t - this.ended : 9, last = run.parting.at(-1), up = run.aboardAt === null ? 0 : t - run.aboardAt;
    const v = up > 0.45 ? 15 * smooth(0.45, 1.6, up) : 0;
    this.rolled += (smashed ? 3 * Math.exp(-(t - run.crashedAt!) * 0.5) : v) * dt;
    car.body.position.y = stands ? -0.2 * Math.exp(-since * 4) * Math.cos(since * 13) + (v ? 0.05 * Math.sin(t * 23) : 0) : 0.16;
    car.body.rotation.x = v && up < 1.8 ? 0.07 * smooth(0.45, 0.8, up) * smooth(1.8, 1.2, up) : 0;
    car.wheels.forEach((w, i) => { w.position.y = WHEEL.r - (stands ? 0 : 0.2); w.rotation.set(-this.rolled / WHEEL.r, 0, 0); if (i < 2) w.rotation.y = 0; });
    const roof = car.mounts[0].mesh, want = last ? -(Math.atan2(last.toX - run.cargo.x, run.cargo.y - last.toY) - run.cargo.face) : 0;
    roof.rotation.y += Math.atan2(Math.sin(want - roof.rotation.y), Math.cos(want - roof.rotation.y)) * (1 - Math.exp(-dt * 22));
  }

  /** Behind and a little below, so the Pelican, its cargo and the spot stand one above the other. */
  fly(cameras: T.PerspectiveCamera[], run: PelicanRun, t: number, dt: number, shake: number, still: boolean, tall: boolean, place: Place): void {
    if (this.run !== run) return;
    const { craft: c, cargo: g, mark } = run, spot = place(mark.x, mark.y, 0), first = this.at.lengthSq() === 0, ease = (k: number) => (first ? 1 : 1 - Math.exp(-dt * k));
    const near = smooth(70, 8, c.y - mark.y), free = run.releasedAt ?? run.cutAt;
    this.closeness += (near - this.closeness) * ease(3);
    const k = this.closeness, hold = (v: number) => 0.5 * Math.max(-12, Math.min(12, v)), wide = run.flown ? 0 : Math.min(12, run.drift) * k, mid = run.flown ? place(g.x, g.y, 0) : place(c.x - hold(c.x - mark.x) * k, c.y - hold(c.y - mark.y) * k, 0);
    const after = free === null ? 0 : smooth(0.7, 2.7, t - free), chase = !run.make.walks && run.aboardAt !== null ? smooth(0.4, 1.6, t - run.aboardAt) : 0;
    const back = (tall ? 25 : 23) + 4 * k + Math.max(0, wide - 2) * 0.8 - after * (tall ? 9 : 10), side = (tall ? 4.5 : 6) * k * (1 + after * (run.make.shield ? 1.5 : run.make.walks ? 2.8 : run.make.crew ? 1.7 : 0.4)), high = c.up + 7.5 - k * (tall ? 12 : 13) - after * 4;
    const want = new T.Vector3(mid.x + side, spot.y + (run.flown ? (tall ? 12.5 : 11.5) - after * 4 : high), mid.z + back - chase * 4);
    want.y = Math.max(want.y, place(want.x + run.width / 2, want.z + run.height / 2, 0).y + 5);
    if (first) this.at.copy(want); else { this.at.x += (want.x - this.at.x) * ease(3.4); this.at.y += (want.y - this.at.y) * ease(3.2); this.at.z += (want.z - this.at.z) * ease(run.hovering ? 3.4 : 9); }
    // Looks between the Pelican and the ground, and then at what was delivered.
    const upAim = spot.y + (run.flown ? 8.6 * (1 - after) + (tall ? 3.2 : 2.8) * after : c.up * (0.86 - 0.38 * k - 0.5 * k * (1 - k)));
    const aim = new T.Vector3(mid.x, upAim, mid.z - 12 * (1 - k) - after * 3);
    if (first) this.aim.copy(aim); else this.aim.lerp(aim, ease(run.hovering ? 3.6 : 8));
    const s = still ? 0 : shake;
    for (const q of cameras) {
      q.position.copy(this.at).add(new T.Vector3(s * 0.5 * Math.sin(t * 83), s * 0.5 * Math.sin(t * 71), 0));
      q.lookAt(this.aim);
      if (!still) q.rotateZ(-c.vx * 0.006 * (1 - after));
      q.updateMatrixWorld();
    }
  }
}
