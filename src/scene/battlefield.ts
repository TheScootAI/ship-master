import * as T from 'three/webgpu';
import { Fn, If, attribute, cameraViewMatrix, float, fog, instanceColor, instanceIndex, max, mix, mx_noise_float, normalView, normalWorldGeometry, positionViewDirection, positionWorld, smoothstep, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Strike } from '../game/game';
import { LaserRun } from '../game/laser';
import { FALL, PrecisionRun, hitReach } from '../game/precision';
import { RailRun, sizeOf } from '../game/rail';
import { BeatRun } from '../game/beat';
import { GatlingRun, type Hit } from '../game/gatling';
import { RhythmRun, type Burst } from '../game/rhythm';
import { ClusterRun } from '../game/cluster';
import { EagleRun } from '../game/eagle';
import { GasRun, LINGER } from '../game/gas';
import { DROP, EmsRun, GOOD, SWEEP } from '../game/ems';
import { HeavyRun } from '../game/heavy';
import { noteAt } from '../game/horns';
import { PelicanRun } from '../game/pelican';
import { NapalmRun } from '../game/napalm';
import { RocketRun, VOLLEYS, type Thing } from '../game/rockets';
import { SalvoRun } from '../game/salvo';
import { SmokeRun } from '../game/smoke';
import { FLY, StrafeRun } from '../game/strafe';
import { BOTS, INTRO, type Bot, type BotKind, type Diver } from '../game/skirmish';
import { Rng } from '../game/rng';
import { MODELS, bodyMaterial, hotMaterial, sunward, type BotModel } from './bots3d';
import { DIVER_CLOSE, modelNear } from './closeup';
import { armor, billow, glare, haze, hazeOver, light, metal, mottle, ragged, scraps, sky, smokeLight } from './daylight';
import { Blast } from './blast';
import { Bolt } from './bolt';
import { Clouds, GAS_CLOUD, SMOKE_CLOUD } from './clouds';
import { paintGlow } from './displays';
import { Delivery } from './delivery';
import { Flight } from './flight';
import { Grove } from './grove';
import { Junk } from './junk';
import { Terrain, type Track } from './terrain';
import { Wildfire } from './wildfire';

const NAMES_AT = 125; // meters from the strafing run's beacon at which the squad's tags take the place of the distance
const FORESEEN = 45; // seconds
const FOV = 26;
const CHASE = { tall: 72, wide: 62 }; // the same behind Eagle-1, on a tall page and a wide one
const ESCORT = { tall: 62, wide: 50 }; // and behind the Pelican
const TILT = 0.36; // how far the gunship looks off straight-down, in radians
const MAX_PER_KIND = 28;
const CHUNKS = 300, SPARKS = 760, SMOKE = 340, TRACERS = 26, TRACER = 0.07, SHADES = 64, FALLING = 3;
const TRACE = new T.Color(3, 2.6, 2.2), TRACE_DAY = new T.Color(4, 1.1, 0.25);
const DUST = new T.Color(0.95, 0.62, 0.4), STATIC = new T.Color(0.32, 0.85, 1.7);
const ARCS = 7;
const RED = new T.Color(1.5, 0.3, 0.1), GONE = new T.Color(0.09, 0.09, 0.09), SIGHT = new T.Color(1.6, 0.1, 0.05), QUARRY = new T.Color(1.5, 1.05, 0.16);
/** Squad colors by place: 1 red, 2 blue, 3 green, 4 purple. The tags use the same ones, in style.css. */
const PLAYER = [new T.Color(1.5, 0.05, 0.09), new T.Color(0.1, 0.5, 1.9), new T.Color(0.1, 1.2, 0.12), new T.Color(0.85, 0.14, 1.8)];

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; grow: number; heat: number; spin: number; drag: number; fall: number; r: number; g: number; b: number; streak: boolean }

/** A fixed pool of flying things drawn in one go. */
class Swarm {
  readonly mesh: T.InstancedMesh;
  private bits: Bit[] = [];
  /** How much of each is left, apart from its color. Smoke in daylight needs the two separately. */
  private left: T.InstancedBufferAttribute;
  private next = 0;
  /** How far each is moved toward the camera, in its own sizes. It is shrunk to match, so it looks the same but does not slice into the ground. */
  closer = 0;
  private o = new T.Object3D();
  private c = new T.Color();
  private v = new T.Vector3();
  private turn = new T.Quaternion();
  constructor(geometry: T.BufferGeometry, material: T.Material, private count: number, private facing: boolean) {
    this.left = new T.InstancedBufferAttribute(new Float32Array(count), 1);
    geometry.setAttribute('left', this.left);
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
        const far = o.position.distanceTo(camera.position), near = 1 - Math.min(0.5, (q * this.closer) / Math.max(far, 1));
        o.position.lerpVectors(camera.position, o.position, near);
        o.scale.setScalar(q * near);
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
      this.left.setX(i, s);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = this.left.needsUpdate = true;
  }
}

interface Crowd { model: BotModel; body: T.InstancedMesh; legs: T.InstancedMesh | null; saws: T.InstancedMesh | null; top: T.InstancedMesh | null }

/** The ground under the ship, seen by the gunship camera, while a strike is on. */
export class Battlefield {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(FOV, 1, 10, 400);
  /** The same view cut to the shape of a crew monitor, for the zoom in. */
  readonly monitorCamera = new T.PerspectiveCamera(FOV, 1, 10, 400);
  /** Brief white-out from an explosion. */
  readonly flash = uniform(0);
  /** 1 when this is a view with your own eyes and not the heat camera. */
  readonly natural = uniform(0);
  readonly calm = uniform(1); // less glow while the 500kg goes off, or its light would wash out the jet
  private looks: { mesh: T.Mesh; heat: T.Material; day: T.Material }[] = [];
  private shadeDepth = uniform(0.85);
  private glow = paintGlow();
  private flight: Flight;
  readonly delivery: Delivery;
  private blast = new Blast();
  private terrain = new Terrain();
  private clouds = new Clouds();
  private junk = new Junk();
  private grove = new Grove();
  private gone = new Set<Thing>(); // the junk that has already gone up
  private walls = new T.Group(); // the two that the squad runs between, under the smoke
  private crowds = new Map<BotKind, Crowd>();
  private diver: Crowd;
  private chunks: Swarm;
  private sparks: Swarm;
  private smoke: Swarm;
  private tracers: T.InstancedMesh;
  private tint = new T.Color();
  private shade: T.InstancedMesh; // soft shadows under everything that walks
  private beam = new T.Group();
  private power = uniform(0);
  private spot: T.Mesh;
  private aim = new T.Group();
  private leash: T.Mesh;
  private charge: T.Mesh;
  /** One for each 380 shell that can be in the air: its mark on the ground, the shell, and the ring it sends out. */
  private shells: { mark: T.Group; closing: T.Mesh; body: T.Mesh }[] = [];
  private rings: { mesh: T.Mesh; age: { value: number }; born: number; size: number }[] = [];
  private reach: T.Mesh; // how wide a shell would hit, around the pointer
  private limit = new T.Group(); // the circle a barrage can reach, and the dark outside it
  private limitEdge!: T.Mesh;
  private limitColor = new T.MeshBasicMaterial({ color: RED.clone(), transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, fog: false });
  private outside = new T.MeshBasicMaterial({ color: 0x000000, transparent: true, depthTest: false, depthWrite: false, fog: false });
  private wildfire = new Wildfire();
  private bolt: T.Mesh;
  private boltPower = uniform(0);
  private sight = new T.Group(); // the Precision Strike's floating sight, and the brackets on what it is for
  private sightRing!: T.Mesh;
  private sightColor = new T.MeshBasicMaterial({ color: SIGHT.clone(), transparent: true, depthTest: false, depthWrite: false, fog: false });
  private quarry = new T.Group();
  private burst: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>; // the light of its one shell
  private smolder = 0;
  private answer = new T.Group(); // around the one the railcannon should have hit
  private craters = 0;
  private flying = false; // behind Eagle-1 or the Pelican, much closer to it all than the gunship
  private shots = 0; private hits = 0; private stung = 0; private parted = 0; private arrived = 0; private bounces = 0; private touched = false; private tooted = -1; // how much of a delivery's shooting has been drawn
  private touches = 0; // how often the trees have got hold of her
  private lit = 0; // time not yet spent on flames in the bomb craters
  private ringColor = uniform(DUST.clone());
  private live = uniform(0); // 1 when the ring is a spark, not dust
  /** Lightning that jumps from bot to bot. It is drawn standing up, so its group lies down. */
  private arcs = Array.from({ length: ARCS }, (_, i) => new Bolt(new Rng(90 + i)));
  private arcing = new T.Group();
  /** How many of the Airburst's shells are on their way down. */
  private incoming = 0;
  /** Set while there is a mouse or keyboard to aim with. A thumb needs no marker. */
  pointer = false;
  private boxes: { group: T.Group; mat: T.MeshBasicMaterial }[] = [];
  private run: Strike | null = null;
  private lastTime = 0;
  private shake = 0;
  private kick = 0; // how far a blow has thrown the camera at the ground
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
    scene.add(this.terrain.group);
    const crowd = (model: BotModel, count: number, day: T.Material): Crowd => {
      const many = (part: 'body' | 'leg' | 'saw' | 'top', n: number) => {
        const g = model[part];
        if (!g) return null;
        const m = new T.InstancedMesh(g, hotMaterial(), n);
        m.frustumCulled = false;
        for (let i = 0; i < n; i++) m.setColorAt(i, new T.Color(1, 1, 1));
        this.looks.push({ mesh: m, heat: hotMaterial(), day });
        scene.add(m);
        return m;
      };
      return { model, body: many('body', count)!, legs: many('leg', count * 2 * (model.legZ?.length ?? 1)), saws: many('saw', count * 2), top: many('top', count) };
    };
    for (const kind of Object.keys(MODELS) as BotKind[]) this.crowds.set(kind, crowd(modelNear(kind), MAX_PER_KIND, metal()));
    this.diver = crowd(DIVER_CLOSE(), PLAYER.length, armor());

    const glowMap = new T.CanvasTexture(this.glow);
    this.flight = new Flight(glowMap);
    this.delivery = new Delivery(glowMap);
    scene.add(this.flight.group, this.delivery.group, this.blast.group, this.clouds.mesh, this.walls, this.junk.group, this.grove.group);
    // Slabs of concrete, chipped along the top, three to a wall.
    const slab = new T.CylinderGeometry(0.5, 0.95, 1.9, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 2.9).toNonIndexed(), cp = slab.attributes.position;
    for (let i = 0; i < cp.count; i++) if (cp.getY(i) > 0) cp.setY(i, cp.getY(i) + 0.16 * Math.sin(cp.getZ(i) * 5 + cp.getX(i) * 3));
    slab.computeVertexNormals();
    const concrete = new T.MeshBasicNodeMaterial();
    concrete.fragmentNode = Fn(() => vec4(vec3(0.36, 0.34, 0.31).mul(ragged(9).mul(0.5).add(0.9)).mul(light()), 1))();
    for (let i = 0; i < 6; i++) this.walls.add(new T.Mesh(slab, concrete));
    this.walls.visible = false;
    // Haze and sky. Only Eagle-1 and the Pelican fly low enough to see either.
    const air = hazeOver();
    scene.fogNode = fog(air.rgb, air.a);
    scene.backgroundNode = sky(normalWorldGeometry);
    const adding = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, fog: false } as const;
    const puff = new T.MeshBasicNodeMaterial(adding);
    // Fire is lumps with dark cracks between them, and it burns away from the cracks outward. Each puff has its own piece of the picture.
    const own = float(instanceIndex), piece = vec2(own.mul(0.379).fract(), own.mul(0.713).fract());
    puff.fragmentNode = Fn(() => {
      const left = attribute<'float'>('left', 'float').clamp(0, 1), glow = texture(glowMap, uv()).a, q = texture(billow, uv().mul(0.55).add(piece)), fine = texture(billow, uv().mul(1.5).sub(piece.yx));
      const lump = q.b.mul(0.62).add(fine.b.mul(0.38)), body = smoothstep(0.02, 0.3, glow.add(lump.sub(0.55).mul(1.15)).sub(left.oneMinus().mul(0.42))), heat = lump.mul(1.7).pow(1.7).mul(0.85).add(glow.pow(3).mul(0.75));
      return vec4(instanceColor.mul(heat).mul(body).mul(glow.pow(0.5)), 1);
    })();
    // Its smoke stays a little warm, and hides some of the ground.
    const fume = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    fume.fragmentNode = Fn(() => {
      const left = attribute<'float'>('left', 'float'), glow = texture(glowMap, uv()).a, q = texture(billow, uv().mul(0.42).add(piece)), fine = texture(billow, uv().mul(1.15).sub(piece.yx)), lump = q.b.mul(0.65).add(fine.b.mul(0.35));
      const side = q.rg.sub(0.5).mul(1.3).add(fine.rg.sub(0.5)).dot(vec2(-0.75, 0.65)).mul(1.5).add(0.62).clamp(0.12, 1.7), body = smoothstep(0.08, 0.62, glow.mul(1.2).add(lump.sub(0.6).mul(0.9)).sub(left.oneMinus().mul(0.25))).mul(smoothstep(0.02, 0.3, glow)).mul(smoothstep(0.3, 0.62, texture(mottle, positionWorld.xz.div(17).add(positionWorld.y.mul(0.05)).sub(time.mul(vec2(0.03, -0.05)))).r).mul(0.75).add(0.25)); // torn once more by the wind, the same for all of them
      const warm = instanceColor.div(left.max(0.004)), grey = warm.dot(vec3(0.34, 0.56, 0.1));
      return vec4(mix(vec3(grey), warm, left.mul(left)).mul(side).mul(lump.mul(0.7).add(0.5)).mul(1.5), body.mul(left.mul(1.1).min(0.55)));
    })();
    // By day smoke hides what is behind it. The orbital camera only sees its heat.
    const cloud = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    cloud.fragmentNode = Fn(() => {
      const left = attribute<'float'>('left', 'float'), torn = ragged(26), glow = texture(glowMap, uv()).a;
      // Torn once at the size of a big cloud and once at that of a small puff, or the small ones are plain balls.
      const body = glow.pow(0.8).mul(smoothstep(-0.7, 0.35, torn)).mul(1.5).min(1).mul(smoothstep(0.12, 0.62, glow.add(ragged(5.5).mul(0.42))));
      return vec4(instanceColor.div(left.max(0.004)).mul(vec3(0.66, 0.6, 0.55)).mul(smokeLight(uv().y.mul(0.8).add(torn.mul(0.35)).clamp(0, 1))), body.mul(left.mul(2.3).min(1)));
    })();
    const fire = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }); // keeps its orange against a bright field
    fire.fragmentNode = Fn(() => {
      const left = attribute<'float'>('left', 'float'), torn = ragged(17);
      const body = texture(glowMap, uv()).a.mul(smoothstep(-0.6, 0.4, torn)).mul(1.5).min(1);
      return vec4(instanceColor.div(left.max(0.004)).mul(vec3(1.25, 0.8, 0.55)).mul(body.mul(0.7).add(0.45)), body.mul(left.mul(1.6).min(1)));
    })();
    // Torn plate: a slab with its corners knocked about.
    const shard = new T.BoxGeometry(1, 0.4, 1.3).toNonIndexed(), sp = shard.attributes.position;
    const bend = (v: number, k: number) => 0.38 * Math.sin(v * 7.3 + k * 2.1);
    for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), k = x * 2 + y * 9 + z * 5; sp.setXYZ(i, x + bend(k, 1), y + bend(k, 2) * 0.6, z + bend(k, 3)); }
    shard.computeVertexNormals();
    shard.setAttribute('temp', new T.BufferAttribute(new Float32Array(sp.count).fill(1), 1));
    this.chunks = new Swarm(shard, bodyMaterial(), CHUNKS, false);
    const dark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x000000 });
    dark.opacityNode = texture(glowMap, uv()).a.pow(0.6).mul(this.shadeDepth);
    this.shade = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), dark, SHADES);
    this.shade.frustumCulled = false;
    scene.add(this.shade);
    this.sparks = new Swarm(new T.PlaneGeometry(1, 1), puff, SPARKS, true);
    this.smoke = new Swarm(new T.PlaneGeometry(1, 1), fume, SMOKE, true);
    this.looks.push({ mesh: this.chunks.mesh, heat: bodyMaterial(), day: scraps() }, { mesh: this.smoke.mesh, heat: fume, day: cloud }, { mesh: this.sparks.mesh, heat: puff, day: fire });
    this.tracers = new T.InstancedMesh(new T.CylinderGeometry(0.095, 0.02, 1.8, 6).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: TRACE.clone() }), TRACERS);
    for (let i = 0; i < TRACERS; i++) this.tracers.setColorAt(i, this.tint.set(0xffffff));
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
    const mark = (c: T.Color, opacity = 1) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false });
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

    // The 380: a dashed circle where a shell will hit, a second one closing on it, and the shell itself.
    const dashes = (n: number, inner: number) => mergeGeometries(Array.from({ length: n }, (_, i) => new T.RingGeometry(inner, 1, 10, 1, (i / n) * 6.283, 4.6 / n)))!;
    for (let i = 0; i < FALLING; i++) {
      const target = new T.Group(), closing = flat(new T.RingGeometry(0.965, 1, 56), mark(RED, 0.7));
      const cross = [0, 1].map((k) => { const m = flat(new T.PlaneGeometry(0.06, 0.44), redMat); m.rotation.y = k * Math.PI / 2; return m; });
      target.add(flat(dashes(12, 0.95), redMat), ...cross);
      const body = new T.Mesh(new T.CylinderGeometry(0.42, 0.2, 5, 8).translate(0, 2.5, 0), new T.MeshBasicMaterial({ color: new T.Color(4, 2.6, 1.3) }));
      body.rotation.copy(this.beam.rotation);
      this.shells.push({ mark: target, closing, body });
      const age = uniform(0), wave = new T.MeshBasicNodeMaterial(adding);
      wave.colorNode = Fn(() => {
        const at = uv().sub(0.5).mul(2), d = at.length(), front = age.oneMinus().pow(2).oneMinus().mul(0.9);
        const light = vec3(0).toVar();
        If(this.live.greaterThan(0.5), () => { // a thin white-hot line that jumps about, in a blue haze
          const jag = mx_noise_float(vec3(at.mul(11), age.mul(9))).mul(0.045).add(mx_noise_float(vec3(at.mul(38), age.mul(30))).mul(0.022));
          const off = d.add(jag).sub(front).abs(), haze = float(1).sub(smoothstep(0, 0.075, off)).pow(2);
          light.assign(float(1).sub(smoothstep(0.002, 0.013, off)).mul(vec3(2.4, 3.6, 4.6)).add(this.ringColor.mul(haze).mul(0.9)));
        }).Else(() => {
          const torn = mx_noise_float(vec3(at.mul(7), uniform(i * 5))).mul(0.05);
          light.assign(this.ringColor.mul(float(1).sub(smoothstep(0, age.mul(0.1).add(0.035), d.add(torn).sub(front).abs()))));
        });
        return light.mul(age.oneMinus().pow(1.8)).mul(this.natural.mul(-0.5).add(0.75));
      })();
      const mesh = new T.Mesh(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), wave);
      mesh.renderOrder = 4;
      this.rings.push({ mesh, age, born: -9, size: 1 });
      scene.add(target, closing, body, mesh);
    }
    this.burst = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: glowMap, ...adding }));
    this.burst.renderOrder = 7;
    scene.add(this.burst);
    this.arcing.rotation.x = -Math.PI / 2;
    this.arcing.add(...this.arcs.map((a) => a.group));
    scene.add(this.arcing);
    this.reach = flat(dashes(12, 0.965), mark(RED, 0.55));
    const beyond = flat(new T.RingGeometry(1, 9, 72), this.outside), ticks = Array.from({ length: 24 }, (_, i) => new T.PlaneGeometry(0.008, i % 6 ? 0.026 : 0.06).translate(0, i % 6 ? 1.019 : 1.036, 0).rotateZ((i / 24) * 6.283));
    beyond.renderOrder = 2; // over the ground and the smoke, under every mark
    this.limitEdge = flat(mergeGeometries(ticks)!, this.limitColor);
    this.limit.add(beyond, flat(new T.RingGeometry(0.988, 1.002, 96), this.limitColor), this.limitEdge);
    scene.add(this.limit, this.wildfire.mesh);
    // The railcannon: a line of light from the ship to the target, there and gone.
    const streak = new T.MeshBasicNodeMaterial(adding);
    streak.colorNode = Fn(() => {
      const along = cameraViewMatrix.mul(vec4(lean.x, lean.y, lean.z, 0)).xyz;
      const off = normalView.dot(along.cross(positionViewDirection).normalize()).abs();
      const core = float(1).sub(smoothstep(0.05, 0.3, off)), halo = max(float(1).sub(off), 0).pow(2.2);
      const wisps = mx_noise_float(vec2(off.mul(3), uv().y.mul(26).sub(time.mul(3)))).mul(0.5).add(0.8);
      return vec3(3, 3.2, 3.6).mul(core).mul(this.boltPower).add(vec3(0.3, 0.62, 1.5).mul(halo).mul(wisps).mul(this.boltPower.pow(0.6)));
    })();
    this.bolt = new T.Mesh(new T.CylinderGeometry(1, 1, tall, 24, 1, true).translate(0, tall / 2, 0), streak);
    this.bolt.rotation.copy(this.beam.rotation);
    this.bolt.renderOrder = 6;
    this.answer.add(flat(new T.RingGeometry(1.2, 1.3, 48), mark(new T.Color(1.5, 1.35, 0.4))));
    scene.add(this.reach, this.bolt, this.answer);

    // The Precision Strike: cross hairs with a gap in the middle, inside a dashed ring as wide as the blast.
    const lines = (w: number, from: number, to: number) => [0, 1, 2, 3].map((k) => new T.PlaneGeometry(w, to - from).translate(0, (from + to) / 2, 0).rotateZ((k * Math.PI) / 2));
    const hairs = (grow: number) => mergeGeometries([new T.RingGeometry(1.45 - grow, 1.76 + grow, 48), new T.CircleGeometry(0.26 + grow, 16), ...lines(0.3 + grow * 2, 2.2 - grow, 4.2 + grow)])!;
    const under = flat(hairs(0.13), shadeMat);
    under.renderOrder = 8;
    this.sightRing = flat(dashes(16, 0.94), this.sightColor);
    this.sight.add(under, flat(hairs(0), this.sightColor), this.sightRing);
    const amber = mark(QUARRY);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (const [w, d] of [[0.42, 0.09], [0.09, 0.42]]) {
      const bar = flat(new T.PlaneGeometry(w, d), amber);
      bar.position.set(sx * (1 - w / 2), 0, sz * (1 - d / 2));
      this.quarry.add(bar);
    }
    scene.add(this.sight, this.quarry);
  }

  /** Fits the whole field between the readouts, for a page of this many pixels. */
  resize(w: number, h: number, run: Strike): void {
    this.size = { w, h };
    const { top, bottom } = this.clear;
    const lens = run instanceof EagleRun ? CHASE : run instanceof PelicanRun ? ESCORT : null, chase = !!lens, fov = !lens ? FOV : w > h ? lens.wide : lens.tall;
    const half = Math.tan((fov * Math.PI) / 360), clear = (h - top - bottom) / h;
    // The near edge of the ground is closer to the camera, so it needs a little more room than the middle.
    this.distance = Math.max(((run.height / 2) * 1.04) / (half * clear), ((run.width / 2) * 1.09) / (half * (w / h)));
    this.distance = Math.min(this.distance, 64 / (half * (w / h))); // never past the edge of the ground
    this.slide = ((bottom - top) / 2 / h) * 2 * half * this.distance;
    this.camera.aspect = w / h;
    this.camera.fov = fov;
    for (const c of [this.camera, this.monitorCamera]) { c.near = chase ? 2 : 10; c.far = chase ? 3000 : 400; }
    this.camera.updateProjectionMatrix();
    // The monitor shows exactly this view in its middle.
    this.monitorCamera.aspect = 0.82 / 0.56;
    this.monitorCamera.fov = w / h < 0.82 / 0.56 ? fov : (2 * Math.atan((half * (w / h)) / (0.82 / 0.56)) * 180) / Math.PI;
    this.monitorCamera.updateProjectionMatrix();
  }

  /** Where a page position lands on the ground, in the run's own meters. */
  toGround(x: number, y: number, run: Strike): { x: number; y: number } {
    const ray = new T.Vector3((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const k = -this.camera.position.y / ray.y;
    return { x: this.camera.position.x + ray.x * k + run.width / 2, y: this.camera.position.z + ray.z * k + run.height / 2 };
  }
  get metersPerPixel(): number { return (2 * Math.tan((FOV * Math.PI) / 360) * this.distance) / this.size.h; }

  /** Page position of the top of each diver's box, for their tags. */
  tagsAt(run: Strike): { x: number; y: number }[] {
    const far = run instanceof StrafeRun ? run.letGoAt !== null || Math.hypot(run.mark.x - run.plane.x, run.mark.y - run.plane.y) > NAMES_AT : run instanceof ClusterRun ? !run.release : run instanceof SmokeRun ? run.dashAt === null : run instanceof GasRun && run.release ? false : run instanceof EagleRun && (run.range > 240 || (run instanceof RocketRun && (!run.release || run.time < run.droppedAt! + 1.5)) || (run instanceof HeavyRun && run.blownAt !== null)); // from there they would only cover each other
    return run.divers.map((d) => (d.aboard && run instanceof PelicanRun && run.make.crew ? this.onPage(this.delivery.hatch(run.crew[1] === d).add(new T.Vector3(0, 1.1, 0))) : far || d.aboard ? { x: -999, y: -999 } : this.labelAt(run, d.x, d.y, this.flying ? (run instanceof EagleRun ? 4 : 3.4) : 2.1)));
  }

  /** Page position just above a spot on the ground. From behind an aircraft, "above" is up in the air, and things can be behind you. */
  labelAt(run: Strike, x: number, y: number, up: number): { x: number; y: number } {
    const v = this.flying ? this.place(run, x, y, up) : this.place(run, x, y, 0.4).add(new T.Vector3(0, 0, -up));
    return this.onPage(v);
  }
  private onPage(v: T.Vector3): { x: number; y: number } {
    if (v.project(this.camera).z > 1) return { x: -999, y: -999 };
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }

  /** The bot closest to a spot on the page, if there is one within that many pixels that the cannon can hit. */
  botAt(run: PelicanRun, x: number, y: number, within: number): Bot | null {
    let best: Bot | null = null, near = within;
    for (const b of run.bots) {
      if (b.diedAt !== null || !run.inReach(b)) continue;
      const p = this.labelAt(run, b.x, b.y, BOTS[b.kind].size), d = Math.hypot(p.x - x, p.y - y);
      if (d < near) { near = d; best = b; }
    }
    return best;
  }

  /** Puts every kind of thing in the picture once, so its shaders are ready before it is needed. */
  showEverything(): void {
    this.flight.showEverything();
    this.terrain.outlands.group.visible = this.blast.group.visible = this.walls.visible = this.clouds.mesh.visible = true;
    this.junk.showEverything();
    this.grove.showEverything();
    this.clouds.mesh.count = 1;
    this.delivery.showEverything();
    for (const c of this.crowds.values()) this.show(c, 1);
    for (const o of [this.beam, this.spot, this.burst, this.bolt, this.reach, this.limit, this.wildfire.mesh, this.answer, this.sight, this.quarry, this.leash, this.charge, this.aim, this.tracers, this.arcing, ...this.arcs.map((q) => q.group), ...this.rings.map((q) => q.mesh), ...this.shells.flatMap((q) => [q.mark, q.closing, q.body])]) o.visible = true;
  }

  update(run: Strike, still: boolean): void {
    if (this.run !== run) this.begin(run);
    const dt = Math.max(0, Math.min(0.1, run.time - this.lastTime)), t = run.time;
    this.lastTime = t;

    if (run instanceof LaserRun) this.burnGround(run, t, dt);
    else {
      this.beam.visible = this.spot.visible = this.leash.visible = this.charge.visible = false;
      this.terrain.laserOn.value *= Math.exp(-dt * 6); // the light of the last bang
      this.terrain.burn(dt, null);
    }
    this.terrain.gain.value = 1 - this.power.value * 0.22 - this.flash.value * 0.5;
    this.poseShells(run, t);
    this.poseBolt(run, t);
    if (run instanceof EagleRun) {
      this.flight.update(run, t, dt, (x, y, up) => this.place(run, x, y, up));
      if (dt > 0) this.rushBy(run, t, dt);
      if (run instanceof RocketRun) this.barrage(run, t, dt);
      if (run instanceof StrafeRun) this.stitch(run, t);
      if (run instanceof HeavyRun) this.big(run, t, dt);
      else if (run instanceof ClusterRun) this.scatter(run, t);
      else if (run instanceof SmokeRun || run instanceof GasRun) this.puffs(run, t, dt);
      else for (; this.craters < run.landed; this.craters++) this.bang(run, run.bombs[this.craters].x, run.bombs[this.craters].y, run.radius, t);
    }
    if (run instanceof PelicanRun) this.deliver(run, t, dt);
    if (run instanceof NapalmRun && dt > 0) this.blaze(run, dt);
    if (run instanceof EmsRun) this.hush(run, t, dt);
    if (run instanceof RhythmRun) for (; this.incoming < run.bursts.length; this.incoming++) { // the shell itself, straight down past the camera
      const { x, y, at: lands } = run.bursts[this.incoming], to = this.place(run, x, y, 4), life = Math.max(0.05, lands - t);
      this.sparks.add({ x: to.x + 3, y: to.y + 24, z: to.z - 5, vx: -3 / life, vy: -24 / life, vz: 5 / life, life, size: 1.1, r: 3, g: 2.4, b: 1.6, streak: true });
    }
    if (run instanceof RhythmRun) for (; this.craters < run.bursts.length && run.bursts[this.craters].at <= t; this.craters++) this.airburst(run, run.bursts[this.craters], t);

    if (run instanceof GatlingRun) {
      for (; this.incoming < run.hits.length && run.hits[this.incoming].at - TRACER <= t; this.incoming++) { // each one draws a line of light down to where it lands
        const h = run.hits[this.incoming], to = this.place(run, h.x, h.y, 0.4), life = Math.max(0.03, h.at - t);
        this.sparks.add({ x: to.x + 2.5, y: to.y + 20, z: to.z - 7, vx: -2.5 / life, vy: -20 / life, vz: 7 / life, life, size: 0.75, r: 3, g: 2, b: 1, streak: true });
      }
      for (; this.craters < run.hits.length && run.hits[this.craters].at <= t; this.craters++) this.strafe(run, run.hits[this.craters]);
    }

    for (const b of run.bots) if (b.diedAt !== null && !this.seen.has(b)) { this.seen.add(b); if (!(run instanceof HeavyRun)) this.destroy(this.place(run, b.x, b.y, 0), BOTS[b.kind].size * b.scale, t); } // the big one hides them all
    for (const d of run.divers) if (d.burnedAt !== null && !this.burnedSeen.has(d.tag)) { this.burnedSeen.add(d.tag); this.explode(this.place(run, d.x, d.y, 0), 0.8); }
    for (const f of this.fuses) if (t >= f.at) this.explode(f.where, f.size);
    this.fuses = this.fuses.filter((f) => t < f.at);
    this.poseBots(run, t);
    this.poseDivers(run, t);
    this.shoot(run, t);
    this.marks(run, t);

    const huge = run instanceof HeavyRun && run.blownAt !== null;
    this.shake *= Math.exp(-dt * (huge ? 2.2 : run instanceof PrecisionRun ? 3.4 : 5));
    this.kick *= Math.exp(-dt * 4);
    this.flash.value *= Math.exp(-dt * (huge ? 4.5 : 7));
    if (run instanceof EagleRun) {
      this.flight.fly([this.camera, this.monitorCamera], run, t, dt, this.shake, still, this.size.h > this.size.w, (x, y, up) => this.place(run, x, y, up));
      if (run instanceof HeavyRun) this.blow(run, t);
      if (run instanceof SmokeRun) this.clouds.update(run.bombs.map((b) => ({ at: this.place(run, b.x, b.y, 0), reach: run.size(b) * 1.08, left: 1 })), this.camera, t);
      if (run instanceof GasRun) this.clouds.update(run.bombs.map((b) => { const c = run.cloud(b); return { at: this.place(run, c.x, c.y, 0), reach: c.reach || run.radius, left: c.reach ? Math.min(1, (LINGER - (t - b.at)) / 1.3) : 0 }; }), this.camera, t);
      this.terrain.outlands.face(this.camera);
    } else if (run instanceof PelicanRun) {
      this.delivery.fly([this.camera, this.monitorCamera], run, t, dt, this.shake, still, this.size.h > this.size.w, (x, y, up) => this.place(run, x, y, up));
      this.terrain.outlands.face(this.camera);
    } else this.fly(t, still);
    const floor = (x: number, z: number) => this.terrain.heightAt(x, z);
    this.chunks.update(dt, this.camera, floor, (b) => 0.035 + b.heat * Math.exp(-b.age * 1.5));
    this.sparks.update(dt, this.camera, null, (_b, q) => (1 - q) ** 1.6);
    this.smoke.closer = this.flying ? 0.6 : 0;
    const eye = this.camera.position, close = run instanceof PelicanRun; // no puff may drift into the lens
    this.smoke.update(dt, this.camera, null, (b, q) => Math.min(1, q * 8) * (1 - q) ** 1.5 * b.heat * (close ? Math.min(1, Math.max(0, (Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z) - 9) / 11)) : 1));
  }

  private burnGround(run: LaserRun, t: number, dt: number): void {
    const { laser: l, radius: r } = run, spot = this.place(run, l.x, l.y, 0);
    this.power.value += ((run.firing ? 0.93 + 0.07 * Math.sin(t * 53) * Math.sin(t * 37) : 0) - this.power.value) * (1 - Math.exp(-dt * 16));
    this.terrain.laserAt.value.set(spot.x, spot.z);
    this.terrain.laserOn.value = this.power.value * (1.5 + 0.2 * Math.sin(t * 61));
    this.terrain.burn(dt, run.firing ? { x: spot.x, z: spot.z, radius: r } : null);
    this.beam.visible = this.spot.visible = this.power.value > 0.01;
    this.beam.position.copy(spot);
    const wide = r * (1 + 0.05 * Math.sin(t * 131) + 0.04 * Math.sin(t * 87));
    this.beam.scale.set(wide, 1, wide);
    this.spot.position.copy(spot).add(new T.Vector3(0, 0.3, 0));
    this.spot.scale.setScalar(r * 7);
    if (run.firing && dt > 0) this.spray(run, spot, dt);

    const at = this.place(run, run.aim.x, run.aim.y, 0.4), gap = at.distanceTo(spot);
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
  }

  /** The 380's marks, falling shells and shock rings. */
  private poseShells(run: Strike, t: number): void {
    const one = run instanceof PrecisionRun ? run : null, falling: { x: number; y: number; landsAt: number }[] = run instanceof SalvoRun ? run.shells : run instanceof EmsRun && t < run.landsAt && run.sentAt !== null ? [{ x: run.width / 2, y: run.height / 2, landsAt: run.landsAt }] : one?.shot && !one.landed ? [one.shot] : [];
    const radius = run instanceof SalvoRun || run instanceof PrecisionRun ? run.radius : 5, flight = run instanceof SalvoRun ? run.gun.flight : run instanceof EmsRun ? DROP : FALL, light = run.kind === 'salvo120';
    const lean = new T.Vector3(0, 1, 0).applyEuler(this.beam.rotation);
    this.shells.forEach(({ mark, closing, body }, i) => {
      const s = falling[i];
      mark.visible = closing.visible = !!s;
      body.visible = false;
      if (!s) return;
      const at = this.place(run, s.x, s.y, 0.4), left = s.landsAt - t, p = 1 - left / flight;
      mark.visible = !one; // it has its own
      mark.position.copy(at); closing.position.copy(at);
      const pop = 1 + 0.35 * Math.max(0, 1 - p * 8);
      mark.scale.set(radius * pop, 1, radius * pop);
      const c = radius * (0.16 + 1.35 * (1 - p) ** 1.2);
      closing.scale.set(c, 1, c);
      const up = left * (one ? 1100 : 135);
      body.visible = up < 95;
      const thick = one ? 2.6 : light ? 0.6 : 1;
      body.scale.set(thick, one ? 14 : light ? 0.7 : 1, thick); // the big one is only ever a line of light
      body.position.copy(at).addScaledVector(lean, up);
      if (body.visible && !one) for (let k = 0; k < 2; k++) this.sparks.add({ x: body.position.x + lean.x * (5 + k * 1.2), y: body.position.y + lean.y * (5 + k * 1.2), z: body.position.z + lean.z * (5 + k * 1.2), life: 0.28, size: light ? 0.9 : 1.5, grow: -0.6, r: 1.5, g: 0.62, b: 0.2 });
    });
    this.burst.visible = !!one?.landed && t - one.shot!.landsAt < 0.9;
    if (one?.landed) {
      const since = t - one.shot!.landsAt, at = this.place(run, one.shot!.x, one.shot!.y, 1), hot = Math.exp(-since * 14), warm = Math.exp(-since * 4.5);
      this.burst.position.copy(at); // at its biggest the moment it lands
      this.burst.scale.setScalar(one.radius * (5 + 5 * hot));
      this.burst.material.color.setRGB(1.9 * hot + 0.7 * warm, 1.5 * hot + 0.24 * warm, 1.1 * hot + 0.05 * warm);
      const { body } = this.shells[0], thin = 1 - since / 0.2; // the line it drew through the air goes last
      if (thin > 0) { body.visible = true; body.position.copy(at); body.scale.set(2.6 * thin, 18, 2.6 * thin); }
      this.crater(one, t);
    }
    if (run instanceof SalvoRun) for (; this.craters < run.landed.length; this.craters++) {
      const s = run.landed[this.craters];
      if (run instanceof NapalmRun) this.splash(run, s.x, s.y, t); else this.bang(run, s.x, s.y, run.radius, t, light ? 0.5 : 1);
    }
    if (run instanceof NapalmRun) this.wildfire.update(run); else this.wildfire.mesh.visible = false;
    for (const q of this.rings) { q.age.value = Math.min(1, (t - q.born) / SWEEP); q.mesh.visible = q.age.value < 1; }
  }

  /** A naval shell going off: fire in the middle, a ring racing out, and dirt thrown everywhere. */
  private bang(run: Strike, x: number, y: number, radius: number, t: number, force = 1): void {
    const at = this.place(run, x, y, 0), d = this.dice;
    this.explode(at, radius * (this.flying ? 0.38 : 0.5)); // the fire fills the dashed circle and no more
    this.shake = 0.95 * force;
    this.flash.value = 0.55 * force;
    this.terrain.laserAt.value.set(at.x, at.z);
    this.terrain.laserOn.value = 4 * force;
    this.terrain.blast(at.x, at.z, radius, this.flying);
    if (!this.flying) this.ring(at, radius * 2.1, t);
    for (let i = 0; i < 30; i++) { // dust rolling out along the ground
      const a = (i / 30) * 6.283 + d.next() * 0.2, out = radius * (3.4 + d.next() * 2.2), v = 0.1 + d.next() * 0.07;
      this.smoke.add({ x: at.x + Math.cos(a) * radius * 0.4, y: at.y + 0.6, z: at.z + Math.sin(a) * radius * 0.4, vx: Math.cos(a) * out, vy: 1 + d.next() * 2, vz: Math.sin(a) * out, life: 0.9 + d.next() * 1.1, size: 1.6, grow: 5, drag: 3.4, r: v * 1.2, g: v * 0.95, b: v * 0.8 });
    }
    for (let i = 0; i < 16; i++) { // clods
      const a = d.next() * 6.283, s = 5 + d.next() * 11;
      this.chunks.add({ x: at.x, y: at.y + 0.6, z: at.z, vx: Math.cos(a) * s, vy: 9 + d.next() * 14, vz: Math.sin(a) * s, life: 60, size: (0.16 + d.next() ** 2 * 0.4) * (this.flying ? 0.6 : 1), heat: d.next() < 0.3 ? 1.4 : 0.12, ...this.ember(), spin: 6 + d.next() * 9, fall: 26 });
    }
  }

  /** A napalm shell: a dull thump, then burning jelly thrown out all around, which is what does the work. */
  private splash(run: NapalmRun, x: number, y: number, t: number): void {
    const at = this.place(run, x, y, 0), d = this.dice, r = run.radius;
    this.explode(at, r * 0.3);
    this.shake = 0.6;
    this.flash.value = 0.3;
    this.terrain.laserAt.value.set(at.x, at.z);
    this.terrain.laserOn.value = 5;
    this.terrain.blast(at.x, at.z, r * 0.6);
    for (let i = 0; i < 30; i++) { // gobs of it, in arcs that come down where the fire will be
      const a = d.next() * 6.283, out = r * Math.sqrt(0.08 + d.next() * 0.9), air = 0.35 + d.next() * 0.55, hot = d.next();
      this.sparks.add({ x: at.x, y: at.y + 1, z: at.z, vx: (Math.cos(a) * out) / air, vy: 13 * air, vz: (Math.sin(a) * out) / air, life: air * 1.25, size: 0.7 + d.next() * 1.3, grow: 0.8, fall: 26, r: 1.7 + hot, g: 0.38 + hot * 0.4, b: 0.05 + hot * 0.1, streak: true });
    }
    for (let i = 0; i < 26; i++) { // a wall of flame rolling outward
      const a = (i / 26) * 6.283 + d.next() * 0.2, v = r * (1.5 + d.next() * 0.8);
      this.sparks.add({ x: at.x + Math.cos(a) * r * 0.2, y: at.y + 0.8, z: at.z + Math.sin(a) * r * 0.2, vx: Math.cos(a) * v, vy: 2 + d.next() * 3, vz: Math.sin(a) * v, life: 0.55 + d.next() * 0.5, size: 1.5 + d.next(), grow: 3.4, drag: 1.4, r: 1.1, g: 0.24 + d.next() * 0.16, b: 0.03 });
    }
  }

  /** Flames that stand up out of the fire, embers and thin smoke. The same few however much of it burns. */
  private blaze(run: NapalmRun, dt: number): void {
    const d = this.dice, { side, corner, lit } = run;
    for (let n = 80 * dt + d.next(); n > 1; n--) {
      const i = Math.floor(d.next() * side), j = Math.floor(d.next() * side), since = run.time - lit[j * side + i];
      if (!(since > 0)) continue;
      const p = this.place(run, corner.x + i + d.next(), corner.y + j + d.next(), 0.5), hot = d.next();
      if (hot < 0.62) this.sparks.add({ x: p.x, y: p.y, z: p.z, vx: d.next() - 0.5, vy: 4 + d.next() * 4, vz: -1 - d.next(), life: 0.4 + d.next() * 0.4, size: 1.1 + d.next() * 1.6, grow: -0.9, r: 0.7 + hot * 0.6, g: 0.16 + hot * 0.3, b: 0.02 });
      else if (hot < 0.8) this.sparks.add({ x: p.x, y: p.y, z: p.z, vx: d.next() * 3, vy: 9 + d.next() * 9, vz: -2 - d.next() * 3, life: 0.8 + d.next() * 0.9, size: 0.24, r: 2.6, g: 1.1, b: 0.3 });
      else this.smoke.add({ x: p.x, y: p.y + 2, z: p.z, vx: 1.4, vy: 5 + d.next() * 3, vz: -1.6, life: 1.6 + d.next(), size: 1.8, grow: 4, drag: 0.3, r: 0.16, g: 0.1, b: 0.075 });
    }
  }

  /** The one big shell: everything a 380 does and then some, and a hole that goes on burning. */
  private crater(run: PrecisionRun, t: number): void {
    const { x, y } = run.shot!, at = this.place(run, x, y, 0), d = this.dice, since = t - run.shot!.landsAt;
    if (!this.craters) {
      this.craters = 1;
      this.bang(run, x, y, run.radius * 1.15, t);
      this.shake = 3.2;
      this.kick = 1;
      this.flash.value = 1.5;
      this.terrain.laserOn.value = 9;
      this.ring(at, run.radius * 5.2, t + 0.04);
      for (let i = 0; i < 54; i++) { // a wall of dust, going out fast
        const a = (i / 54) * 6.283 + d.next() * 0.1, out = run.radius * (6 + d.next() * 3.5), v = 0.16 + d.next() * 0.1;
        this.smoke.add({ x: at.x + Math.cos(a) * run.radius * 0.6, y: at.y + 0.7, z: at.z + Math.sin(a) * run.radius * 0.6, vx: Math.cos(a) * out, vy: 1.5 + d.next() * 3, vz: Math.sin(a) * out, life: 1.1 + d.next() * 1.2, size: 2.2, grow: 7, drag: 3.2, r: v * 1.25, g: v, b: v * 0.8 });
      }
      for (let i = 0; i < 26; i++) { // and big pieces of the ground
        const a = d.next() * 6.283, s = 8 + d.next() * 20;
        this.chunks.add({ x: at.x, y: at.y + 0.8, z: at.z, vx: Math.cos(a) * s, vy: 14 + d.next() * 22, vz: Math.sin(a) * s, life: 60, size: 0.3 + d.next() ** 2 * 0.75, heat: d.next() < 0.4 ? 1.6 : 0.12, ...this.ember(), spin: 6 + d.next() * 9, fall: 30 });
      }
      for (let i = 0; i < 90; i++) { // a crown of white-hot dirt
        const a = d.next() * 6.283, s = 18 + d.next() * 44;
        this.sparks.add({ x: at.x, y: at.y + 1, z: at.z, vx: Math.cos(a) * s, vy: 10 + d.next() * 26, vz: Math.sin(a) * s, life: 0.5 + d.next() * 0.9, size: 0.4 + d.next() * 0.4, fall: 30, drag: 1.1, r: 2.8, g: 1.7, b: 0.8, streak: true });
      }
      for (let i = 0; i < 3; i++) this.fuses.push({ at: t + 0.09 + i * 0.09, where: at.clone().add(new T.Vector3((d.next() - 0.5) * run.radius, 1.5 + i * 2, (d.next() - 0.5) * run.radius)), size: run.radius * (0.42 - i * 0.07) });
    }
    if (since > 2.6 || t <= this.smolder) return;
    this.smolder = t + 0.02;
    const a = d.next() * 6.283, out = Math.sqrt(d.next()) * run.radius * 0.7, hot = Math.exp(-since * 1.2);
    this.smoke.add({ x: at.x + Math.cos(a) * out, y: at.y + 1, z: at.z + Math.sin(a) * out, vx: 1.2 + d.next(), vy: 7 + d.next() * 5, vz: -1.5 - d.next() * 2, life: 1.5 + d.next() * 1.4, size: 2.6, grow: 6.5, drag: 1.1, r: 0.2 + hot * 0.5, g: 0.17 + hot * 0.2, b: 0.15 + hot * 0.05 });
    this.sparks.add({ x: at.x + Math.cos(a) * out, y: at.y + 0.5, z: at.z + Math.sin(a) * out, vy: 3 + d.next() * 4, life: 0.4 + d.next() * 0.5, size: 1.6 + d.next() * 1.6, r: 1.6 * hot + 0.6, g: 0.55 * hot + 0.13, b: 0.12 * hot + 0.02 });
  }

  /** One gatling round hitting the ground: a snap of light, a spurt of dirt and a small scar. */
  private strafe(run: Strike, h: Hit): void {
    const at = this.place(run, h.x, h.y, 0), d = this.dice, stray = h.how === 'stray';
    this.shake = Math.max(this.shake, 0.24);
    this.flash.value = Math.max(this.flash.value, 0.05);
    this.terrain.laserAt.value.set(at.x, at.z);
    this.terrain.laserOn.value = Math.max(this.terrain.laserOn.value, 1.1);
    this.terrain.blast(at.x, at.z, 0.9);
    this.sparks.add({ x: at.x, y: at.y + 0.5, z: at.z, life: 0.1, size: 2.6, grow: 6, r: 2.6, g: stray ? 0.8 : 2, b: stray ? 0.5 : 1.2 });
    this.sparks.add({ x: at.x, y: at.y + 0.5, z: at.z, life: 0.32, size: 1.5, grow: 2, r: 2, g: 0.7, b: 0.2 });
    for (let i = 0; i < 4; i++) {
      const a = d.next() * 6.283, s = 5 + d.next() * 9;
      this.sparks.add({ x: at.x, y: at.y + 0.4, z: at.z, vx: Math.cos(a) * s, vy: 5 + d.next() * 8, vz: Math.sin(a) * s, life: 0.16 + d.next() * 0.2, size: 0.32, fall: 24, r: 2.6, g: 1.6, b: 0.7, streak: true });
    }
    for (let i = 0; i < 2; i++) this.smoke.add({ x: at.x, y: at.y + 0.5, z: at.z, vx: (d.next() - 0.5) * 3, vy: 4 + d.next() * 4, vz: (d.next() - 0.5) * 3, life: 0.7 + d.next() * 0.6, size: 0.8, grow: 2.6, drag: 3, r: 0.3, g: 0.26, b: 0.22 });
  }

  /** A shell going off above the ground: a crack of light, then shrapnel raining down in a cone. */
  private airburst(run: Strike, s: Burst, t: number): void {
    const at = this.place(run, s.x, s.y, 0), d = this.dice, high = 4, full = s.how === 'perfect', stray = s.how === 'stray';
    const [r, g, b] = stray ? [2.4, 0.5, 0.3] : [2.6, 1.9, 1];
    this.shake = Math.max(this.shake, full ? 0.4 : 0.22);
    this.flash.value = Math.max(this.flash.value, full ? 0.26 : 0.12);
    this.terrain.laserAt.value.set(at.x, at.z);
    this.terrain.laserOn.value = full ? 2.6 : 1.4;
    this.terrain.blast(at.x, at.z, s.radius * 0.4);
    if (full) this.ring(at, s.radius * 1.35, t);
    this.sparks.add({ x: at.x, y: at.y + high, z: at.z, life: 0.12, size: s.radius * 1.7, grow: 2, r: 2.4, g: 2.1, b: 1.7 });
    this.sparks.add({ x: at.x, y: at.y + high, z: at.z, life: 0.45, size: s.radius * 1.1, grow: s.radius, r: r * 0.5, g: g * 0.3, b: b * 0.12 });
    const n = full ? 56 : 28, fall = 0.2;
    for (let i = 0; i < n; i++) { // each piece lands somewhere under the burst
      const a = d.next() * 6.283, out = s.radius * Math.sqrt(d.next()), x = Math.cos(a) * out, z = Math.sin(a) * out;
      this.sparks.add({ x: at.x, y: at.y + high, z: at.z, vx: x / fall, vy: -high / fall, vz: z / fall, life: fall * 1.25, size: 0.5, r, g, b, streak: true });
      if (i % 2) this.sparks.add({ x: at.x + x, y: at.y + 0.3, z: at.z + z, life: 0.22 + d.next() * 0.3, size: 0.9 + d.next() * 0.8, r: r * 0.9, g: g * 0.55, b: b * 0.3 }); // where it bites the ground
      if (i % 2) this.smoke.add({ x: at.x + x, y: at.y + 0.4, z: at.z + z, vx: x * 0.3, vy: 1.6 + d.next() * 2, vz: z * 0.3, life: 0.5 + d.next() * 0.6, size: 0.7, grow: 2, drag: 2, r: 0.34, g: 0.28, b: 0.23 });
    }
  }

  /** The EMS shell: a crack of light, and static that runs over the ground and stays on whatever it stopped. It breaks nothing. */
  private hush(run: EmsRun, t: number, dt: number): void {
    const since = t - run.landsAt, d = this.dice, mid = this.place(run, run.width / 2, run.height / 2, 0);
    if (since < 0) return;
    const front = run.reach * (1 - (1 - Math.min(1, since / SWEEP)) ** 2);
    if (!this.craters) {
      this.craters = 1;
      this.shake = 0.7;
      this.flash.value = 1.1;
      this.ring(mid, run.reach / 0.9, run.landsAt); // it freezes whatever it runs over
      for (let i = 0; i < 70; i++) {
        const a = d.next() * 6.283, s = 16 + d.next() * 38;
        this.sparks.add({ x: mid.x, y: mid.y + 1.5, z: mid.z, vx: Math.cos(a) * s, vy: 2 + d.next() * 8, vz: Math.sin(a) * s, life: 0.35 + d.next() * 0.6, size: 0.3 + d.next() * 0.35, drag: 1.4, r: 0.9, g: 1.9, b: 3, streak: true });
      }
    }
    const hot = Math.exp(-since * 9), warm = Math.max(0, 1 - since / 5.5);
    this.burst.visible = warm > 0;
    this.burst.position.copy(mid).y += 1.2;
    this.burst.scale.setScalar(front * 2.7 + 6);
    this.burst.material.color.setRGB(1.2 * hot + 0.018 * warm, 1.7 * hot + 0.085 * warm, 2.3 * hot + 0.2 * warm);
    if (dt <= 0) return;
    const still = run.bots.filter((b) => b.diedAt === null && run.stunned(b));
    for (let n = 70 * dt * warm + d.next(); n > 1; n--) { // static crawling over the ground
      const a = d.next() * 6.283, out = Math.sqrt(d.next()) * front, at = this.place(run, run.width / 2 + Math.cos(a) * out, run.height / 2 + Math.sin(a) * out, 0.5);
      this.sparks.add({ x: at.x, y: at.y, z: at.z, vx: (d.next() - 0.5) * 16, vz: (d.next() - 0.5) * 16, life: 0.12 + d.next() * 0.2, size: 0.26, r: 0.5, g: 1.2, b: 2.2, streak: true });
      if (d.next() < 0.3) this.smoke.add({ x: at.x, y: at.y + 0.4, z: at.z, vx: Math.cos(a) * 1.5, vy: 0.4, vz: Math.sin(a) * 1.5, life: 1.2 + d.next(), size: 3, grow: 3.5, r: 0.02, g: 0.075, b: 0.16 });
    }
    for (const b of still) if (d.next() < dt * 5) {
      const at = this.place(run, b.x, b.y, 1), size = BOTS[b.kind].size;
      this.sparks.add({ x: at.x + (d.next() - 0.5) * size, y: at.y + size * 0.6, z: at.z + (d.next() - 0.5) * size, vx: (d.next() - 0.5) * 12, vy: 4, vz: (d.next() - 0.5) * 12, life: 0.16 + d.next() * 0.16, size: 0.3, r: 1, g: 2.1, b: 3.2, streak: true });
    }
    // The first arcs run out from the shell, and into each bot as the shock gets to it; the rest go around between those who stand still.
    const fresh = still.filter((b) => t - run.reaches(b) < 0.14);
    for (const [i, arc] of this.arcs.entries()) {
      const flat = (p: T.Vector3) => new T.Vector3(p.x, -p.z, p.y + 1.6);
      if (!arc.busy) {
        const b = fresh.pop();
        if (b) arc.strike(flat(mid.clone().lerp(this.place(run, b.x, b.y, 0), 0.25 + d.next() * 0.3)), flat(this.place(run, b.x, b.y, 0.5)), t, 0.2 + d.next() * 0.16, { thick: 4, wild: 0.8, power: 0.9 });
        else if (since < 0.3) { const a = (i / ARCS) * 6.283 + d.next() * 0.7, r = Math.max(6, front) * (0.7 + d.next() * 0.3); arc.strike(flat(mid), flat(this.place(run, run.width / 2 + Math.cos(a) * r, run.height / 2 + Math.sin(a) * r, 0)), t, 0.16 + d.next() * 0.14, { thick: 5, wild: 0.9, power: 0.8 }); } else if (still.length && d.next() < dt * 2.2 * warm + dt) {
          const b = still[d.int(still.length)], near = still.filter((q) => q !== b && Math.hypot(q.x - b.x, q.y - b.y) < 11), q = near[d.int(Math.max(1, near.length))];
          const from = this.place(run, b.x, b.y, 0.5), to = q ? this.place(run, q.x, q.y, 0.5) : from.clone().add(new T.Vector3((d.next() - 0.5) * 7, 0, (d.next() - 0.5) * 7));
          arc.strike(flat(from), flat(to), t, 0.16 + d.next() * 0.2, { thick: 3, wild: 1.1, power: 0.6, twigs: 1 });
        }
      }
      arc.update(t);
    }
  }

  private ring(at: T.Vector3, size: number, t: number): void {
    const q = this.rings.reduce((a, b) => (b.born < a.born ? b : a));
    q.born = t;
    q.mesh.position.copy(at).y += 0.9;
    q.mesh.scale.set(size, 1, size);
  }

  private poseBolt(run: Strike, t: number): void {
    const since = run instanceof RailRun && run.picked ? t - run.hitAt : -1;
    this.bolt.visible = since >= 0 && since < 1.2;
    this.boltPower.value = since < 0 ? 0 : Math.exp(-since * 4.5);
    if (!this.bolt.visible || !(run instanceof RailRun)) return;
    const at = this.place(run, run.picked!.x, run.picked!.y, 0), wide = 0.7 + 2.2 * Math.exp(-since * 13);
    this.bolt.position.copy(at);
    this.bolt.scale.set(wide, 1, wide);
    if (this.craters) return;
    this.craters = 1;
    const d = this.dice, big = sizeOf(run.picked!);
    this.shake = 1.1;
    this.flash.value = 0.9;
    this.terrain.laserAt.value.set(at.x, at.z);
    this.terrain.laserOn.value = 4;
    this.terrain.blast(at.x, at.z, 2 + big * 0.7);
    this.ring(at, 8 + big * 2.5, t);
    for (let i = 0; i < 46; i++) { // it goes right through, and a fan of white metal comes out
      const a = d.next() * 6.283, s = 16 + d.next() * 34;
      this.sparks.add({ x: at.x, y: at.y + 1, z: at.z, vx: Math.cos(a) * s, vy: 3 + d.next() * 12, vz: Math.sin(a) * s, life: 0.25 + d.next() * 0.45, size: 0.35 + d.next() * 0.3, fall: 22, drag: 1.6, r: 2.2, g: 2.3, b: 2.8, streak: true });
    }
  }

  private begin(run: Strike): void {
    this.run = run;
    this.lastTime = run.time;
    this.seen.clear();
    this.burnedSeen.clear();
    this.fuses = [];
    this.craters = this.incoming = this.smolder = this.shots = this.hits = this.touches = 0;
    for (const q of this.rings) q.born = -9;
    this.ringColor.value.copy(run instanceof EmsRun ? STATIC : DUST);
    this.live.value = +(run instanceof EmsRun);
    for (const a of this.arcs) a.stop();
    this.arcing.visible = run instanceof EmsRun;
    this.shake = this.kick = this.power.value = this.flash.value = this.terrain.laserOn.value = 0;
    this.dice = new Rng(run.seed);
    this.terrain.reset(run.seed, this.tracks(run));
    this.chunks.clear(); this.sparks.clear(); this.smoke.clear();
    const flying = this.flying = run instanceof EagleRun || run instanceof PelicanRun;
    this.terrain.outlands.group.visible = flying;
    this.flight.group.visible = run instanceof EagleRun;
    this.delivery.group.visible = run instanceof PelicanRun;
    haze.value = flying ? 0.00145 : 0;
    this.natural.value = flying ? 1 : 0;
    this.calm.value = 1;
    this.shadeDepth.value = flying ? 0.78 : 0.85;
    (this.tracers.material as T.MeshBasicMaterial).color.copy(flying ? TRACE_DAY : TRACE);
    this.terrain.daylight(flying);
    for (const l of this.looks) l.mesh.material = flying ? l.day : l.heat;
    this.smoke.mesh.renderOrder = run instanceof PelicanRun ? 10 : 0; this.sparks.mesh.renderOrder = run instanceof PelicanRun ? 11 : run instanceof RocketRun ? 1 : 0; // over the aircraft, and for the rockets the fire over its own smoke
    this.camera.zoom = this.monitorCamera.zoom = 1;
    this.blast.group.visible = this.clouds.mesh.visible = this.walls.visible = false;
    this.junk.group.visible = run instanceof RocketRun;
    this.grove.group.visible = run instanceof StrafeRun;
    if (run instanceof StrafeRun) this.grove.begin(run, (x, y, up) => this.place(run, x, y, up));
    this.gone.clear();
    if (run instanceof RocketRun) for (const w of run.wrecks) this.seen.add(w); // nobody saw that happen
    if (run instanceof SmokeRun || run instanceof GasRun) this.clouds.begin(run instanceof GasRun ? GAS_CLOUD : SMOKE_CLOUD, run.seed);
    if (run instanceof SmokeRun) {
      this.walls.visible = true;
      this.walls.children.forEach((o, i) => {
        const w = run.walls[i < 3 ? 0 : 1], k = (i % 3) - 1, s = Math.sin(run.lane), c = Math.cos(run.lane), at = this.place(run, w.x + s * k * 3.3, w.y - c * k * 3.3, 0.8);
        o.position.copy(at); o.rotation.set(0, -run.lane + k * 0.09 * (i < 3 ? 1 : -1), 0);
      });
    }
    glare.power.value = 0;
    if (run instanceof HeavyRun) this.smoke.mesh.renderOrder = this.sparks.mesh.renderOrder = 13; // in front of the blast, and of the jet when it is on fire
    if (run instanceof NapalmRun) this.wildfire.begin(run, (x, z) => this.terrain.heightAt(x, z));
    if (run instanceof EagleRun) this.flight.begin(run);
    if (run instanceof PelicanRun) { this.delivery.begin(run); this.shots = this.hits = this.stung = this.parted = this.arrived = this.bounces = 0; this.touched = false; this.tooted = -1; }
  }

  /** Where everyone will walk if nobody stops them, found by playing the run through ahead of time. Without a time limit nothing would end it, and by then they have all arrived. */
  private tracks(run: Strike): Track[] {
    const Same = run.constructor as typeof LaserRun, ahead = new Same(run.level, run.seed, '', run.wide), out: Track[] = [];
    for (let tick = 0; !ahead.over && ahead.time < FORESEEN; ahead.step(), tick++) {
      if (tick % 20) continue;
      for (const b of ahead.bots) out.push({ x: b.x - run.width / 2, z: b.y - run.height / 2, radius: BOTS[b.kind].size * b.scale });
    }
    for (const c of run.clearings) out.push({ x: c.x - run.width / 2, z: c.y - run.height / 2, radius: c.radius });
    // Clear ground where a vehicle comes down, and between it and the camera.
    if (run instanceof PelicanRun) for (let k = -1; k < 5; k++) out.push({ x: run.mark.x - run.width / 2 + Math.max(0, k), z: run.mark.y - run.height / 2 + k * 7, radius: k < 2 ? 7 : 6 });
    // Each diver runs all over their own corner, so nothing solid stands there. They can pass under trees.
    for (const d of run.divers) out.push({ x: d.home.x - run.width / 2, z: d.home.y - run.height / 2, radius: 9.5, solidOnly: true });
    return out;
  }

  private place(run: Strike, x: number, y: number, up: number): T.Vector3 {
    const wx = x - run.width / 2, wz = y - run.height / 2;
    return new T.Vector3(wx, this.terrain.heightAt(wx, wz) + up, wz);
  }

  /** The gunship circles slowly, so nothing ever sits quite still. */
  private fly(t: number, still: boolean): void {
    const sway = still ? 0 : 1, a = 0.05 * Math.sin(t * 0.21) * sway, tilt = TILT + 0.02 * Math.sin(t * 0.33) * sway;
    const s = still ? 0 : this.shake, far = this.distance * (1 - 0.1 * (still ? 0 : this.kick));
    this.look.set(0.4 * Math.sin(t * 0.4) * sway + s * Math.sin(t * 83), 0, this.slide + 0.4 * Math.cos(t * 0.31) * sway + s * Math.sin(t * 71));
    for (const c of [this.camera, this.monitorCamera]) {
      c.position.set(this.look.x + Math.sin(a) * Math.sin(tilt) * far, Math.cos(tilt) * far, this.look.z + Math.cos(a) * Math.sin(tilt) * far);
      c.lookAt(this.look);
      c.updateMatrixWorld();
    }
  }

  private poseBots(run: Strike, t: number): void {
    const index = new Map<BotKind, number>(), flat = new T.Object3D();
    let shades = 0;
    const shadow = (x: number, y: number, size: number, tall: number) => {
      if (shades >= SHADES) return;
      flat.position.copy(this.place(run, x, y, 0.7)).add(new T.Vector3(-sunward.value.x, 0, -sunward.value.z).multiplyScalar(tall * (this.flying ? 0.7 : 1.1)));
      flat.scale.setScalar(size); flat.updateMatrix();
      this.shade.setMatrixAt(shades++, flat.matrix);
    };
    for (const d of run.divers) if (!d.aboard) shadow(d.x, d.y, 3, 1);
    const ems = run instanceof EmsRun ? run : null, blue = new T.Color();
    /** The kind on the console is yellow like its tab, tuned in is a little blue, and stopped is a lot. */
    const now = ems?.sentAt === null && ems.firing ? ems.band : null, beat = 0.5 + 0.5 * Math.sin(t * 7);
    const gas = run instanceof GasRun ? run : null, sick = (b: Bot) => (gas!.mad(b) ? blue.setRGB(0.6, 1.05 + 0.5 * Math.sin(t * 9 + b.x * 5), 0.3) : undefined);
    const charge = (b: Bot) => { if (now?.kind === b.kind && now.match === null) return blue.setRGB(0.1, -0.02, -0.75).multiplyScalar(0.7 + 0.3 * beat); const on = ems!.stunned(b), k = on ? 0.75 + 0.45 * Math.sin(t * 47 + b.x * 9) * Math.sin(t * 31 + b.y) : 0; return on ? blue.setRGB(-0.45, 0.35 * k, 1.9 * k) : (ems!.bands.find((q) => q.kind === b.kind)!.match ?? 0) >= GOOD ? blue.setRGB(-0.12, 0.12, 0.42) : undefined; };
    for (const b of run.bots) {
      const i = index.get(b.kind) ?? 0;
      index.set(b.kind, i + 1);
      const cooked = Math.min(1, b.hurt), dead = b.diedAt === null ? -1 : t - b.diedAt;
      const glow = dead < 0 ? (1.05 + (ems || gas ? 0 : cooked * 1.6)) * (!now ? 1 : now.kind === b.kind ? 1.15 + 0.5 * beat : 0.62) : 0.045 + 3 * Math.exp(-dead * 1.7);
      const at = this.place(run, b.x, b.y, 0);
      if (cooked > 0 && dead < 0 && run.kind === 'laser') at.x += 0.08 * Math.sin(t * 70 + b.x);
      const size = BOTS[b.kind].size * b.scale, reels = dead < 0 && gas?.mad(b) ? 0.5 * Math.sin(t * 6 + b.x * 3) : 0; // drunk on it
      shadow(b.x, b.y, 1.6 + size * 3.6, dead < 0 ? 0.8 + size : 0.4);
      this.pose(this.crowds.get(b.kind)!, i, at, b.face + reels, b.walked, glow, dead, t, ems ? charge(b) : gas ? sick(b) : undefined, b.scale);
    }
    if (run instanceof GasRun || run instanceof SmokeRun) for (const b of run.bombs) { const c = run instanceof GasRun ? run.cloud(b) : { ...b, reach: run.size(b) }; if (c.reach > 0) shadow(c.x, c.y, c.reach * 2.7, c.reach * 0.5); }
    if (run instanceof RocketRun) for (const j of run.junk) if (j.what === 'mech' || (j.what === 'rock' && j.brokenAt === null)) shadow(j.x, j.y, j.size * (j.what === 'mech' ? 2.9 : 2.7), j.size * (j.what === 'mech' ? 1.2 : 0.75));
    this.shade.count = shades;
    this.shade.instanceMatrix.needsUpdate = true;
    for (const [kind, c] of this.crowds) this.show(c, index.get(kind) ?? 0);
  }

  private poseDivers(run: Strike, t: number): void {
    run.divers.forEach((d, i) => {
      if (d.aboard) { this.pose(this.diver, i, new T.Vector3(0, -60, 0), 0, 0, 1, -1, t, PLAYER[i]); return; }
      const dead = d.burnedAt === null ? -1 : t - d.burnedAt;
      this.pose(this.diver, i, this.place(run, d.x + (run.stunned(d) ? 0.09 * Math.sin(t * 80) : 0), d.y, 0), d.face, d.walked, dead < 0 ? 1 : 0.06 + 2 * Math.exp(-dead * 1.5), dead, t, PLAYER[i]);
    });
    this.show(this.diver, run.divers.length);
  }

  private pose(c: Crowd, i: number, at: T.Vector3, face: number, walked: number, glow: number, dead: number, t: number, cast?: T.Color, scale = 1): void {
    const { model } = c, base = new T.Object3D(), part = new T.Object3D(), tint = new T.Color().setScalar(glow);
    if (cast && dead < 0) tint.setRGB(0.5 + cast.r * 0.75, 0.5 + cast.g * 0.75, 0.5 + cast.b * 0.75).multiplyScalar(glow);
    // Dice that always fall the same way for this body.
    const odd = (k: number) => { const v = Math.sin(i * 12.9 + k * 78.2 + model.legX * 40) * 43758.5; return v - Math.floor(v) - 0.5; };
    const size = (model.scale ?? 1) * scale, thrown = dead < 0 ? 0 : 1 - Math.exp(-dead * 5);
    base.position.copy(at);
    base.rotation.set(0, -face, 0);
    const swing = Math.sin((walked / Math.max(0.3, model.stride)) * 1.6);
    base.scale.setScalar(size);
    if (dead >= 0) { // blown open: the body caves in, and the rest lands around it
      const falls = !!model.leg && !model.turret; // small walkers topple, heavy ones drop where they stood
      base.rotation.set(falls ? -1.1 * thrown : 0.06 * thrown, -face + odd(1) * (model.legZ ? 0.3 : 1.4) * thrown, odd(2) * (falls ? 0.9 : 0.12) * thrown);
      base.scale.set(size, size * (1 - 0.5 * thrown), size);
      base.position.y += falls ? 0.15 : (-0.2 - model.hip * 0.2) * thrown * size;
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
      else if (model.turret) { // the turret goes up and comes down beside the hull
        const a = odd(5) * 6.283, up = Math.max(0, Math.sin(Math.min(1, dead * 1.3) * Math.PI)) * 5;
        const far = (2.4 + model.turret * 0.6) * thrown * size;
        part.position.set(at.x + Math.cos(a) * far, at.y + up - model.turret * thrown * size, at.z + Math.sin(a) * far);
        part.rotation.set(0.25 * thrown, -face + 2.2 * thrown, 0.4 * thrown); part.scale.setScalar(size); part.updateMatrix();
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
      const rows = model.legZ ?? [0];
      if (c.legs) rows.forEach((z, row) => {
        const n = (i * rows.length + row) * 2 + s, way = row % 2 ? -side : side; // front and back pairs step in turn
        if (dead < 0) { part.scale.setScalar(1); part.position.set(side * model.legX, model.hip, z); part.rotation.set(swing * way * (model.legZ ? 0.22 : 0.5), 0, 0); part.updateMatrix(); part.matrix.premultiply(base.matrix); } else fling(10 + s * 7 + row * 3, model.hip * 1.5, 0.2);
        c.legs!.setMatrixAt(n, part.matrix); c.legs!.setColorAt(n, tint);
      });
      if (c.saws) {
        if (dead < 0) { part.scale.setScalar(1); part.position.set(side * 0.85, 1.55, -1.5); part.rotation.set(0, t * 24 * side, 0); part.updateMatrix(); part.matrix.premultiply(base.matrix); } else fling(30 + s * 7, 2.6, 0.15);
        c.saws.setMatrixAt(i * 2 + s, part.matrix); c.saws.setColorAt(i * 2 + s, tint);
      }
    }
  }

  private show(c: Crowd, n: number): void {
    for (const [m, k] of [[c.body, 1], [c.legs, 2 * (c.model.legZ?.length ?? 1)], [c.saws, 2], [c.top, 1]] as const) if (m) { m.count = n * k; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
  }

  /** Bots and divers in range of each other trade shots. */
  private shoot(run: Strike, t: number): void {
    const o = new T.Object3D();
    let n = 0;
    const shot = (a: { x: number; y: number }, b: { x: number; y: number }, beat: number, wild: number, mad = false) => {
      if (n >= TRACERS || beat > 0.3) return;
      const from = this.place(run, a.x, a.y, 1.4), to = this.place(run, b.x + wild, b.y, 0.8);
      o.position.lerpVectors(from, to, 0.1 + (beat / 0.3) * 0.85); o.lookAt(to); o.updateMatrix();
      this.tracers.setColorAt(n, this.tint.set(mad ? 0x3dff30 : 0xffffff));
      this.tracers.setMatrixAt(n++, o.matrix);
    };
    if (run instanceof StrafeRun) for (let i = run.hits; i < run.rounds.length && n < TRACERS; i++) { // from the gun under her nose to the road
      const r = run.rounds[i], q = (t - r.firedAt) / FLY;
      if (q < 0) continue;
      const from = this.flight.onJet(r.side * 0.1, -0.8, -4.4), to = this.place(run, r.x, r.y, 0.3);
      o.position.lerpVectors(from, to, Math.min(1, q + 0.06)); o.lookAt(to); o.scale.set(1.15, 1.15, 3.4); o.updateMatrix(); o.scale.setScalar(1);
      this.tracers.setColorAt(n, this.tint.setRGB(1.4, 1.8, 1.6));
      this.tracers.setMatrixAt(n++, o.matrix);
    }
    const closest = <P extends { x: number; y: number }>(list: P[], to: { x: number; y: number }, reach: number): P | null => {
      let best: P | null = null, near = reach;
      for (const p of list) { const d = Math.hypot(p.x - to.x, p.y - to.y); if (d < near) { near = d; best = p; } }
      return best;
    };
    const divers = run.divers.filter((d) => d.burnedAt === null && !d.aboard), bots = run.bots.filter((b) => b.diedAt === null), able = (q: Bot | Diver) => !run.stunned(q);
    if (t > 1.5) {
      bots.forEach((b, i) => {
        const own = run.shotAt(b), at = own !== undefined ? own : BOTS[b.kind].speed && able(b) ? closest(divers, b, 13) : null;
        if (at) shot(b, at, (t * 1.6 + i * 0.37) % 1, 0.8 * Math.sin(i * 5 + Math.floor(t * 1.6)), own !== undefined && run instanceof GasRun);
      });
      divers.forEach((d, i) => {
        const at = able(d) ? (run instanceof EmsRun && run.prey.get(d)) || closest(bots, d, 17) : null;
        if (at) shot(d, at, (t * 3.1 + i * 0.29) % 1, 0.9 * Math.sin(i * 3 + Math.floor(t * 3.1)));
      });
    }
    this.tracers.count = n;
    this.tracers.visible = n > 0;
    this.tracers.instanceMatrix.needsUpdate = this.tracers.instanceColor!.needsUpdate = true;
  }

  private marks(run: Strike, t: number): void {
    const rail = run instanceof RailRun ? run : null, picked = rail?.picked;
    this.aim.visible = picked ? !run.ended : !run.ended && (run.kind === 'laser' || (this.pointer && !(run instanceof BeatRun || run instanceof EagleRun || run instanceof PrecisionRun || run instanceof PelicanRun || run instanceof EmsRun)));
    this.aim.position.copy(this.place(run, run.aim.x, run.aim.y, 0.4));
    // The railcannon's marker snaps shut around whatever was picked.
    const snap = picked ? sizeOf(picked) * 0.95 * (1 + 2.2 * Math.max(0, 1 - (t - rail!.firedAt) / 0.18)) : 1;
    this.aim.scale.set(snap, 1, snap);
    this.reach.visible = run instanceof SalvoRun && this.pointer && !run.ended;
    if (run instanceof SalvoRun) { this.reach.position.copy(this.aim.position); this.reach.scale.set(run.radius, 1, run.radius); }
    const round = run.circle;
    this.limit.visible = !!round;
    if (round && run instanceof SalvoRun) { // it closes in from the edges, and lights up when someone taps outside it
      const near = Math.min(1, t / INTRO), wide = round.reach * (1 + 1.1 * (1 - near) ** 2.4), no = Math.max(0, 1 - (t - run.refusedAt) / 0.45), gone = run.ended ? Math.max(0, 1 - (t - run.endedAt) / 0.4) : 1;
      this.limit.position.copy(this.place(run, round.x, round.y, 0)).y = 0.4;
      this.limit.scale.set(wide, 1, wide);
      this.limitEdge.rotation.y = t * 0.05;
      this.limitColor.color.copy(RED).lerp(QUARRY, no).multiplyScalar(1 + no);
      this.limitColor.opacity = 0.85 * gone;
      this.outside.opacity = (0.46 + 0.2 * no) * near * gone;
    }
    this.answer.visible = !!rail && !!picked && picked !== rail.largest && t > rail.hitAt + 0.5;
    if (rail) { this.answer.position.copy(this.place(run, rail.largest.x, rail.largest.y, 0.4)); this.answer.scale.setScalar(sizeOf(rail.largest) * 1.05); }
    const one = run instanceof PrecisionRun && !run.landed ? run : null;
    this.sight.visible = this.quarry.visible = !!one;
    if (one) {
      const on = one.on || !!one.shot, wide = hitReach(one.target) * (1.02 + 0.05 * Math.sin(t * 7)) * (1 + 1.6 * Math.max(0, 1 - t / INTRO) ** 2);
      this.sight.position.copy(this.place(run, run.aim.x, run.aim.y, 0.5));
      this.sightColor.color.copy(on ? QUARRY : SIGHT);
      const pop = one.shot ? 1 + 0.5 * Math.max(0, 1 - (t - one.shot.firedAt) / 0.15) : 1;
      this.sight.scale.set(pop, 1, pop);
      this.sightRing.scale.set(one.radius, 1, one.radius);
      this.sightRing.rotation.y = -t * 0.7;
      this.quarry.position.copy(this.place(run, one.target.x, one.target.y, 0.4));
      this.quarry.scale.set(wide, 1, wide);
    }
    this.boxes.forEach(({ group, mat }, i) => {
      const d = run.divers[i];
      group.visible = !d.aboard && !(run instanceof HeavyRun && run.blownAt !== null) && !(run instanceof SmokeRun && run.release) && !(run instanceof StrafeRun && run.release); // nobody could see them through that, and in a line they are only confetti
      group.position.copy(this.place(run, d.x, d.y, 0.4));
      mat.color.copy(d.burnedAt === null ? PLAYER[i] : GONE);
    });
  }

  /** Sparks and steam where the beam meets the ground. */
  private spray(run: LaserRun, at: T.Vector3, dt: number): void {
    const d = this.dice, r = run.radius;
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

  /** The color of hot scrap: white to the gunship's camera, orange up close. */
  private ember(): Partial<Bit> { return this.flying ? { r: 0.9, g: 0.3, b: 0.09 } : {}; }

  /** Air rushing past, vapor off the wing tips in a turn, and fire in the craters afterwards. */
  private rushBy(run: EagleRun, t: number, dt: number): void {
    const d = this.dice, { plane } = run, sin = Math.sin(plane.heading), cos = Math.cos(plane.heading), at = this.flight.jetAt;
    this.lit += dt;
    if (!run.release) {
      for (let n = 26 * dt + d.next(); n > 1; n--) {
        const side = (d.next() - 0.5) * 34, ahead = 26 + d.next() * 30, v = 0.1 + d.next() * 0.14;
        this.sparks.add({ x: at.x + sin * ahead + cos * side, y: at.y - 12 + d.next() * 17, z: at.z - cos * ahead + sin * side, vx: -sin * 26, vy: 0, vz: cos * 26, life: 0.5, size: 0.13, r: v, g: v, b: v, streak: true });
      }
      if (Math.abs(plane.bank) > 0.35) for (const s of [-1, 1]) {
        const tip = this.flight.wingTip(s), v = 0.2 * Math.abs(plane.bank);
        for (let k = 0; k < 2; k++) this.smoke.add({ x: tip.x + sin * k * 0.5, y: tip.y, z: tip.z - cos * k * 0.5, life: 0.6, size: 0.35, grow: 0.9, r: v, g: v, b: v });
      }
    }
    if (this.lit < 0.05) return;
    this.lit = 0;
    for (const b of run.bombs) { // each crater keeps burning
      const since = run instanceof HeavyRun || run instanceof ClusterRun || run instanceof SmokeRun || run instanceof GasRun || run instanceof RocketRun || run instanceof StrafeRun ? -1 : t - b.at;
      if (since < 0.25) continue;
      const p = this.place(run, b.x + (d.next() - 0.5) * 2.4, b.y + (d.next() - 0.5) * 2.4, 0.4), hot = d.next();
      this.sparks.add({ x: p.x, y: p.y, z: p.z, vx: d.next() - 0.5, vy: 3 + d.next() * 3, vz: d.next() - 0.5, life: 0.45 + d.next() * 0.35, size: 0.8 + d.next() * 1.1, grow: -0.5, r: 1.3 + hot * 0.7, g: 0.36 + hot * 0.4, b: 0.07 });
      if (hot < 0.6) this.smoke.add({ x: p.x, y: p.y + 2, z: p.z, vx: 1.4, vy: 5 + d.next() * 3, vz: -0.8, life: 2 + d.next(), size: 1.4, grow: 5.5, drag: 0.25, r: 0.1, g: 0.088, b: 0.08 });
    }
  }

  /** Rockets on their way, with fire and smoke behind them, and what they do when they get there. */
  private barrage(run: RocketRun, t: number, dt: number): void {
    const d = this.dice, place = (x: number, y: number, up: number) => this.place(run, x, y, up);
    this.junk.update(run, t, place);
    if (dt > 0) run.rockets.forEach((r, i) => {
      const now = this.flight.rocketAt(run, i, t, place);
      if (!now) return;
      const { at, way } = now;
      if (!this.flight.rocketAt(run, i, t - dt, place)) { // it leaves the pod
        this.shake = Math.max(this.shake, 0.24);
        this.sparks.add({ x: at.x, y: at.y, z: at.z, life: 0.09, size: 2.2, grow: 2, r: 2.6, g: 1.7, b: 0.8 });
      }
      this.sparks.add({ x: at.x - way.x, y: at.y - way.y, z: at.z - way.z, life: 0.035, size: 1.5, r: 2.8, g: 1.9, b: 1 });
    });
    for (; this.craters < run.hits; this.craters++) {
      const r = run.rockets[this.craters], { to } = r, at = place(to.x + r.dx, to.y + r.dy, Math.min(2, to.size * 0.4));
      this.explode(at, 1.35);
      this.shake = Math.max(this.shake, 0.5);
      this.flash.value = Math.max(this.flash.value, 0.13);
      this.terrain.laserAt.value.set(at.x, at.z); this.terrain.laserOn.value = 2.6;
      if (r.volley === VOLLEYS - 1) this.terrain.blast(at.x, at.z, 3.4, true);
      for (let i = 0; i < 9; i++) { const a = d.next() * 6.283, s = 9 + d.next() * 15; this.sparks.add({ x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * s, vy: 5 + d.next() * 13, vz: Math.sin(a) * s, life: 0.3 + d.next() * 0.3, size: 0.32, fall: 26, r: 2.8, g: 1.5, b: 0.45, streak: true }); }
      if (to.what === 'rock') this.shatter(at, 5, 0.32);
    }
    for (const j of run.junk) if (j.brokenAt !== null && !this.gone.has(j)) {
      this.gone.add(j);
      const at = place(j.x, j.y, j.size * 0.4);
      if (j.what === 'rock') { this.shatter(at, 26, j.size); this.shake = 0.9; this.terrain.blast(at.x, at.z, j.size * 1.3, true); } else this.destroy(at.setY(at.y - j.size * 0.4), 2.6, t);
    }
    if (dt > 0) for (const q of [...run.marks, ...run.junk]) if (q.brokenAt !== null && q.what !== 'rock' && d.next() < dt * 26) { // what is left of it burns
      const p = place(q.x + (d.next() - 0.5) * q.size * 1.2, q.y + (d.next() - 0.5) * q.size * 1.2, 0.8), hot = d.next();
      this.sparks.add({ x: p.x, y: p.y, z: p.z, vx: d.next() - 0.5, vy: 3 + d.next() * 4, vz: d.next() - 0.5, life: 0.45 + d.next() * 0.4, size: 0.9 + d.next() * 1.4, grow: -0.6, r: 1.3 + hot * 0.7, g: 0.36 + hot * 0.4, b: 0.07 });
      if (hot < 0.5) this.smoke.add({ x: p.x, y: p.y + 2, z: p.z, vx: 1.4, vy: 5 + d.next() * 3, vz: -0.8, life: 2 + d.next(), size: 1.5, grow: 5.5, drag: 0.25, r: 0.09, g: 0.082, b: 0.076 });
    }
  }

  /** The strafing run: fire under her nose, brass going by, and a line of dirt jumping up along the road. And what the trees think of it. */
  private stitch(run: StrafeRun, t: number): void {
    const d = this.dice, { plane } = run, sin = Math.sin(plane.heading), cos = Math.cos(plane.heading);
    for (; this.shots < run.rounds.length && run.rounds[this.shots].firedAt <= t; this.shots++) {
      const r = run.rounds[this.shots], m = this.flight.onJet(r.side * 0.27, -0.8, -4.9);
      this.shake = Math.max(this.shake, 0.17);
      this.sparks.add({ x: m.x, y: m.y, z: m.z, vx: sin * run.speed, vz: -cos * run.speed, life: 0.06, size: 1.1 + d.next() * 0.5, grow: 1, r: 2.2, g: 1.5, b: 0.7 });
      if (this.shots % 2) this.chunks.add({ x: m.x + cos * r.side * 0.5, y: m.y - 0.2, z: m.z + sin * r.side * 0.5, vx: sin * run.speed * 0.45 + cos * r.side * (2 + d.next() * 3), vy: 1 + d.next() * 2, vz: -cos * run.speed * 0.45 + sin * r.side * (2 + d.next() * 3), life: 1.2, size: 0.055, heat: 1.5, r: 1, g: 0.62, b: 0.14, spin: 24, fall: 22 });
    }
    for (; this.hits < run.hits; this.hits++) {
      const r = run.rounds[this.hits], p = this.place(run, r.x, r.y, 0.1), grey = 0.2 + d.next() * 0.12;
      this.terrain.blast(p.x, p.z, 0.75 + d.next() * 0.3, true);
      this.terrain.laserAt.value.set(p.x, p.z); this.terrain.laserOn.value = Math.max(this.terrain.laserOn.value, 0.8);
      this.sparks.add({ x: p.x, y: p.y + 0.5, z: p.z, life: 0.09, size: 1.9, grow: 2.6, r: 2.8, g: 2, b: 1.1 });
      for (let i = 0; i < 3; i++) { const a = d.next() * 6.283, s = 3 + d.next() * 7; this.sparks.add({ x: p.x, y: p.y + 0.4, z: p.z, vx: Math.cos(a) * s, vy: 5 + d.next() * 9, vz: Math.sin(a) * s, life: 0.2 + d.next() * 0.25, size: 0.26, fall: 24, r: 2.6, g: 1.3, b: 0.4, streak: true }); }
      for (let i = 0; i < 2; i++) this.smoke.add({ x: p.x, y: p.y + 0.5 + i * 0.7, z: p.z, vx: (d.next() - 0.5) * 2, vy: 5 + i * 5 + d.next() * 3, vz: (d.next() - 0.5) * 2, life: 0.75 + d.next() * 0.7, size: 0.8, grow: 2.5 - i * 0.8, drag: 3, r: grey * 1.25, g: grey, b: grey * 0.72 }); // a spurt, and the cloud it leaves
      if (this.hits % 3 === 0) this.chunks.add({ x: p.x, y: p.y + 0.4, z: p.z, vx: (d.next() - 0.5) * 9, vy: 7 + d.next() * 7, vz: (d.next() - 0.5) * 9, life: 40, size: 0.09 + d.next() * 0.12, heat: 0.12, ...this.ember(), spin: 9, fall: 24 });
    }
    for (const [i, at] of [run.brushedAt, run.treeAt].entries()) if (at !== null && this.touches === i) { // needles everywhere
      this.touches++;
      this.shake = i ? 1.7 : 0.7;
      for (let k = 0; k < (i ? 110 : 70); k++) {
        const p = this.flight.onJet(i ? run.treeSide * (3 + d.next() * 2.4) : (d.next() * 2 - 1) * 6.3, -0.4 + d.next(), -1 + d.next() * 2), wild = i ? 13 : 9, back = 0.35 + d.next() * 0.6;
        this.chunks.add({ x: p.x, y: p.y, z: p.z, vx: sin * run.speed * back + (d.next() - 0.5) * wild, vy: (d.next() - 0.25) * wild, vz: -cos * run.speed * back + (d.next() - 0.5) * wild, life: 2.4, size: 0.05 + d.next() ** 2 * (i ? 0.24 : 0.16), heat: 0.4, ...(i && k % 5 === 0 ? { r: 0.55, g: 0.3, b: 0.14 } : { r: 0.12, g: 0.36, b: 0.06 }), spin: 8 + d.next() * 10, drag: 0.8, fall: 9 });
      }
    }
    if (run.treeAt !== null && t < run.treeAt + 3 && this.lit === 0) { const p = this.flight.onJet(run.treeSide * 3.9, 1 + d.next() * 4, 1.5 + d.next()); this.chunks.add({ x: p.x, y: p.y, z: p.z, vx: sin * run.speed * 0.7, vy: d.next() * 3, vz: -cos * run.speed * 0.7, life: 2, size: 0.06 + d.next() * 0.09, heat: 0.4, r: 0.12, g: 0.36, b: 0.06, spin: 12, drag: 0.5, fall: 8 }); } // it sheds
    if (this.lit === 0) for (const b of run.bots) if (b.diedAt !== null && t - b.diedAt > 0.2 && t - b.diedAt < 7 && d.next() < (BOTS[b.kind].tough ? 0.8 : 0.16)) { // the row burns behind her
      const big = BOTS[b.kind].size, p = this.place(run, b.x + (d.next() - 0.5) * big, b.y + (d.next() - 0.5) * big, 0.5), hot = d.next();
      this.sparks.add({ x: p.x, y: p.y, z: p.z, vx: d.next() - 0.5, vy: 3 + d.next() * 3, vz: d.next() - 0.5, life: 0.45 + d.next() * 0.35, size: 0.6 + big * 0.35 + d.next() * 0.6, grow: -0.5, r: 1.3 + hot * 0.7, g: 0.36 + hot * 0.4, b: 0.07 });
      if (hot < 0.45) this.smoke.add({ x: p.x, y: p.y + 1.6, z: p.z, vx: 1.4, vy: 4 + d.next() * 3, vz: -0.8, life: 1.8 + d.next(), size: 1.1, grow: 4.2, drag: 0.25, r: 0.1, g: 0.088, b: 0.08 });
    }
  }

  /** A very large rock becomes a great many small ones, and a lot of dust. */
  private shatter(at: T.Vector3, bits: number, wide: number): void {
    const d = this.dice;
    for (let i = 0; i < bits; i++) {
      const a = d.next() * 6.283, s = 4 + d.next() * 17, out = d.next() * wide * 0.8;
      this.chunks.add({ x: at.x + Math.cos(a) * out, y: at.y + d.next() * wide * 0.6, z: at.z + Math.sin(a) * out, vx: Math.cos(a) * s, vy: 7 + d.next() * 17, vz: Math.sin(a) * s, life: 60, size: 0.2 + d.next() * 0.35, heat: 0.05, r: 0.9, g: 0.84, b: 0.76, spin: 3 + d.next() * 8, fall: 26 });
    }
    for (let i = 0; i < bits * (wide > 1 ? 1.4 : 0.6); i++) {
      const a = d.next() * 6.283, s = 4 + d.next() * 15, q = 0.24 + d.next() * 0.1;
      this.smoke.add({ x: at.x + Math.cos(a) * wide * 0.4, y: at.y + d.next() * wide * 0.4, z: at.z + Math.sin(a) * wide * 0.4, vx: Math.cos(a) * s, vy: 1 + d.next() * 8, vz: Math.sin(a) * s, life: 1.1 + d.next() * 1.4, size: 1.6, grow: 5.5, drag: 2.6, r: q * 1.12, g: q, b: q * 0.85 });
    }
  }

  /** Canisters that crack open in the air, and what comes out of them going off all over the ground. */
  private scatter(run: ClusterRun, t: number): void {
    const d = this.dice;
    for (; this.incoming < run.landed; this.incoming++) {
      const c = run.bombs[this.incoming], q = 0.7, from = this.place(run, c.from!.x, c.from!.y, 0), to = this.place(run, c.x, c.y, 0), left = 1.2 * (1 - q);
      const at = from.clone().lerp(to, q).setY(to.y + 40 * (1 - q * q)), f = new T.Vector3((to.x - from.x) / 1.2, 0, (to.z - from.z) / 1.2);
      this.sparks.add({ x: at.x, y: at.y, z: at.z, vx: f.x * 0.6, vz: f.z * 0.6, life: 0.1, size: 3, grow: 3, r: 2.6, g: 2, b: 1.2 });
      for (let i = 0; i < 5; i++) { const a = d.next() * 6.283, s = 2 + d.next() * 4; this.smoke.add({ x: at.x, y: at.y, z: at.z, vx: f.x * 0.5 + Math.cos(a) * s, vy: Math.sin(a) * s, vz: f.z * 0.5 + (d.next() - 0.5) * 6, life: 0.7 + d.next() * 0.5, size: 0.7, grow: 2.2, drag: 2, r: 0.3, g: 0.28, b: 0.26 }); }
      for (let i = 0; i < 2; i++) this.chunks.add({ x: at.x, y: at.y, z: at.z, vx: f.x * 0.8 + (i ? 9 : -9), vy: 2, vz: f.z * 0.8, life: 60, size: 0.5, heat: 0.4, spin: 11, fall: 26 }); // the two halves of the drum
      for (const b of run.bomblets.slice(this.incoming * 8)) if (b.at > t) { // each on its own way down
        const p = this.place(run, b.x, b.y, 0.4), life = Math.max(0.05, b.at - t);
        this.sparks.add({ x: at.x, y: at.y, z: at.z, vx: (p.x - at.x) / life, vy: (p.y - at.y) / life, vz: (p.z - at.z) / life, life: life + left * 0.1, size: 0.42, r: 2.2, g: 1.5, b: 0.7, streak: true });
      }
    }
    for (; this.craters < run.burst; this.craters++) {
      const b = run.bomblets[this.craters], at = this.place(run, b.x, b.y, 0.2);
      this.pop(at, true, 1.6);
      for (let i = 0; i < 3; i++) { const a = d.next() * 6.283, s = 2 + d.next() * 5; this.chunks.add({ x: at.x, y: at.y + 0.5, z: at.z, vx: Math.cos(a) * s, vy: 9 + d.next() * 9, vz: Math.sin(a) * s, life: 60, size: 0.12 + d.next() * 0.2, heat: 0.1, spin: 9, fall: 26 }); }
      this.smoke.add({ x: at.x, y: at.y + 0.5, z: at.z, vy: 0.6, life: 0.55, size: 1.6, grow: 9, r: 0.34, g: 0.26, b: 0.17 }); // the dust it knocks loose, all around
      this.shake = Math.max(this.shake, 0.28);
      this.flash.value = Math.max(this.flash.value, 0.05);
      this.sparks.add({ x: at.x, y: at.y + 1, z: at.z, vy: 3, life: 0.3, size: 2.2, grow: 3.4, r: 2.2, g: 0.75, b: 0.14 });
      for (let i = 0; i < 2; i++) { const v = 0.1 + d.next() * 0.09; this.smoke.add({ x: at.x + d.next() - 0.5, y: at.y + 0.7, z: at.z + d.next() - 0.5, vx: 1 + (d.next() - 0.5) * 3, vy: 3 + d.next() * 6, vz: (d.next() - 0.5) * 3, life: 1.3 + d.next() * 1.4, size: 1.1, grow: 4, drag: 1.6, r: v * 1.25, g: v, b: v * 0.78 }); }
    }
  }

  /** Smoke and gas bombs: a thump, dirt, and a jet of whatever was in them. The cloud itself is drawn apart. */
  private puffs(run: SmokeRun | GasRun, t: number, dt: number): void {
    const d = this.dice, gas = run instanceof GasRun, [r, g, b] = gas ? [0.3, 0.42, 0.04] : [0.42, 0.42, 0.42];
    for (; this.craters < run.landed; this.craters++) {
      const at = this.place(run, run.bombs[this.craters].x, run.bombs[this.craters].y, 0);
      this.shake = Math.max(this.shake, gas ? 0.5 : 0.35);
      this.terrain.blast(at.x, at.z, 1.6, true);
      this.sparks.add({ x: at.x, y: at.y + 0.8, z: at.z, life: 0.1, size: 2.4, grow: 3, r: 2.4, g: 1.9, b: 1.2 });
      for (let i = 0; i < 9; i++) { const a = d.next() * 6.283, s = 4 + d.next() * 8; this.chunks.add({ x: at.x, y: at.y + 0.6, z: at.z, vx: Math.cos(a) * s, vy: 7 + d.next() * 10, vz: Math.sin(a) * s, life: 60, size: 0.12 + d.next() ** 2 * 0.3, heat: 0.1, spin: 8, fall: 26 }); }
      for (let i = 0; i < 16; i++) { // it blows out low, all around
        const a = (i / 16) * 6.283 + d.next() * 0.3, s = run.radius * (2 + d.next() * 1.4);
        this.smoke.add({ x: at.x, y: at.y + 0.8, z: at.z, vx: Math.cos(a) * s, vy: 1 + d.next() * 5, vz: Math.sin(a) * s, life: 0.7 + d.next() * 0.6, size: 1.3, grow: 4.5, drag: 3, r, g, b });
      }
    }
    if (!(run instanceof GasRun) || dt <= 0) return;
    for (const w of run.bots) if (w.diedAt === null && run.mad(w) && d.next() < dt * 1.4) { // sparks out of their heads
      const at = this.place(run, w.x, w.y, BOTS[w.kind].size * 1.5);
      for (let i = 0; i < 4; i++) this.sparks.add({ x: at.x, y: at.y, z: at.z, vx: (d.next() - 0.5) * 9, vy: 3 + d.next() * 5, vz: (d.next() - 0.5) * 9, life: 0.25 + d.next() * 0.2, size: 0.22, fall: 20, r: 2.6, g: 2.2, b: 0.6, streak: true });
    }
    for (const q of run.bombs.slice(0, run.landed)) { // wisps that the wind tears off and leaves behind
      const c = run.cloud(q);
      if (c.reach <= 0 || d.next() > dt * 9) continue;
      const a = Math.atan2(-run.wind.y, -run.wind.x) + (d.next() - 0.5) * 2.4, out = c.reach * (0.75 + d.next() * 0.3), p = this.place(run, c.x + Math.cos(a) * out, c.y + Math.sin(a) * out, 0.6 + d.next() * 2);
      this.smoke.add({ x: p.x, y: p.y, z: p.z, vx: run.wind.x * 0.35, vy: 0.3, vz: run.wind.y * 0.35, life: 1.4 + d.next(), size: 1.4, grow: 1.6, r: 0.2, g: 0.25, b: 0.04 });
    }
    if (run.letGoAt === null) for (let n = 16 * dt + d.next(); n > 1; n--) { // dust on the wind, so you can see which way it blows
      const x = run.mark.x + (d.next() - 0.5) * 70, y = run.mark.y + (d.next() - 0.5) * 70, p = this.place(run, x, y, 1 + d.next() * 3), v = 5 / Math.hypot(run.wind.x, run.wind.y);
      this.smoke.add({ x: p.x, y: p.y, z: p.z, vx: run.wind.x * v, vz: run.wind.y * v, vy: 0.2, life: 2, size: 1.5, grow: 2.5, heat: 0.2, r: 0.3, g: 0.26, b: 0.2 });
    }
  }

  /** The 500kg: the thud, the bang, and what the wave does to the jet. */
  private big(run: HeavyRun, t: number, dt: number): void {
    const d = this.dice, b = run.bombs[0], jet = this.flight.jetAt;
    if (this.craters < 1 && run.landed) { // it goes in like a nail, and dirt comes out
      this.craters = 1;
      const at = this.place(run, b.x, b.y, 0);
      this.shake = 0.35;
      for (let i = 0; i < 26; i++) {
        const a = d.next() * 6.283, s = 3 + d.next() * 9, v = 0.12 + d.next() * 0.08;
        this.smoke.add({ x: at.x, y: at.y + 1, z: at.z, vx: Math.cos(a) * s, vy: 6 + d.next() * 16, vz: Math.sin(a) * s, life: 1.2 + d.next(), size: 1.6, grow: 5, drag: 2, r: v * 1.25, g: v, b: v * 0.8 });
        this.chunks.add({ x: at.x, y: at.y + 0.6, z: at.z, vx: Math.cos(a) * s, vy: 12 + d.next() * 14, vz: Math.sin(a) * s, life: 60, size: 0.12 + d.next() ** 2 * 0.4, heat: 0.1, spin: 6 + d.next() * 9, fall: 26 });
      }
    }
    if (this.craters === 1 && run.blownAt !== null) {
      this.craters = 2;
      const at = this.place(run, b.x, b.y, 0);
      this.shake = 0.9;
      this.flash.value = 1.5;
      this.terrain.blast(at.x, at.z, 13, true);
      for (let i = 0; i < 90; i++) { // half the field goes up with it
        const a = d.next() * 6.283, s = 10 + d.next() * 46;
        this.chunks.add({ x: at.x, y: at.y + 3, z: at.z, vx: Math.cos(a) * s, vy: 26 + d.next() * 62, vz: Math.sin(a) * s, life: 60, size: 0.4 + d.next() ** 2 * 1.7, heat: 1 + d.next() * 1.4, r: 1.6, g: 0.7, b: 0.16, spin: 3 + d.next() * 7, fall: 26 });
      }
    }
    if (dt <= 0 || run.leg === 'home') return;
    const { heading } = run.plane, fx = Math.sin(heading), fz = -Math.cos(heading);
    if (run.scrapedAt !== null && t - run.scrapedAt < 0.25) for (let k = 0; k < 4; k++) this.chunks.add({ x: jet.x + (d.next() - 0.5) * 7, y: jet.y - 1, z: jet.z + (d.next() - 0.5) * 7, vx: fx * 20 + (d.next() - 0.5) * 14, vy: 4 + d.next() * 9, vz: fz * 20 + (d.next() - 0.5) * 14, life: 60, size: 0.25 + d.next() * 0.4, heat: 0, spin: 9, fall: 20 }); // tree tops
    if (run.caughtAt === null) return;
    const since = t - run.caughtAt, bad = run.escape === 'caught';
    if (since < dt * 1.5) {
      this.shake = bad ? 2.2 : 1.3;
      this.flash.value = Math.max(this.flash.value, 0.6);
      for (let i = 0; bad && i < 12; i++) this.chunks.add({ x: jet.x + (d.next() - 0.5) * 5, y: jet.y, z: jet.z + (d.next() - 0.5) * 5, vx: fx * 60 + (d.next() - 0.5) * 30, vy: (d.next() - 0.3) * 24, vz: fz * 60 + (d.next() - 0.5) * 30, life: 60, size: 0.12 + d.next() * 0.3, heat: 1.2, r: 1.4, g: 0.6, b: 0.14, spin: 14, fall: 22 }); // bits of it
    }
    for (let k = 0; k < (bad ? 3 : 1); k++) { // it leaves on fire, in torn lumps rather than a tube
      const v = 0.04 + d.next() ** 2 * 0.22, off = () => (d.next() - 0.5) * (bad ? 2.6 : 1), back = d.next() * run.going * dt;
      this.smoke.add({ x: jet.x - fx * back + off(), y: jet.y - 0.4 + off(), z: jet.z - fz * back + off(), vx: fx * run.going * 0.55 + off() * 2, vy: 1.5 + d.next() * 3, vz: fz * run.going * 0.55 + off() * 2, life: 0.8 + d.next() * 1.3, size: (bad ? 1.8 : 0.9) * (0.7 + d.next() * 0.6), grow: (bad ? 4.5 : 2.2) * (0.5 + d.next()), r: v * 1.1, g: v, b: v * 0.95 });
      if (bad && since < 2.6) { // one engine and that wing are burning
        const x = 1.5 + d.next() ** 2 * 3.6, p = this.flight.onJet(x, 0.6, 1.4 + d.next() * 2.6);
        this.sparks.add({ x: p.x, y: p.y, z: p.z, vx: fx * run.going * 0.93, vy: 2 + d.next() * 3, vz: fz * run.going * 0.93, life: 0.25 + d.next() * 0.3, size: (2.6 + d.next() * 2.2) * (1 - x * 0.1), grow: -1, r: 2.4, g: 0.85, b: 0.12 });
      }
    }
  }

  private blow(run: HeavyRun, t: number): void {
    const b = run.bombs[0], since = run.blownAt === null ? -1 : t - run.blownAt;
    if (!b) return;
    const at = this.place(run, b.x, b.y, 0);
    this.calm.value = since < 0 ? 1 : 1 - 0.7 * Math.exp(-since * 0.8);
    this.blast.update(at, since, run.wave, run.reach, (dx, dz) => this.terrain.heightAt(at.x + dx, at.z + dz) - at.y, this.camera);
  }

  /** Everything around the Pelican that flies, burns or blows about. */
  private deliver(run: PelicanRun, t: number, dt: number): void {
    const { delivery: v, dice: d } = this, place = (x: number, y: number, up: number) => this.place(run, x, y, up), { craft: c, cargo: g } = run;
    v.update(run, t, dt, place, sunward.value);
    for (; this.shots < run.fired.length; this.shots++) { // flash and smoke at the muzzle
      const m = v.muzzle();
      v.recoil();
      this.shake = Math.max(this.shake, 0.1);
      this.sparks.add({ x: m.x, y: m.y, z: m.z, life: 0.06, size: 1.5, grow: 1, r: 2.6, g: 1.7, b: 0.8 });
      this.sparks.add({ x: m.x, y: m.y, z: m.z, life: 0.12, size: 0.8, grow: 1.5, r: 1.8, g: 0.7, b: 0.2 });
      this.smoke.add({ x: m.x, y: m.y, z: m.z, vx: (d.next() - 0.5) * 2, vy: 1, vz: -3, life: 0.5, size: 0.5, grow: 1.5, r: 0.16, g: 0.15, b: 0.14 });
    }
    for (; this.hits < run.fired.length && run.fired[this.hits].lands <= t; this.hits++) this.pop(place(run.fired[this.hits].toX, run.fired[this.hits].toY, 0.3), run.fired[this.hits].hit);
    for (; this.stung < run.incoming.length && run.incoming[this.stung].lands <= t; this.stung++) { // sparks off the hull
      if (!run.incoming[this.stung].hit || run.flown) continue;
      const side = Math.sign(run.incoming[this.stung].x - c.x) || 1, at = v.craftAt.clone().add(new T.Vector3(side * (0.8 + d.next() * 1.4), d.next() * 1.4, -2 + d.next() * 5));
      this.shake = Math.max(this.shake, 0.3);
      this.sparks.add({ x: at.x, y: at.y, z: at.z, life: 0.09, size: 1.6, grow: 1.4, r: 2.6, g: 1.6, b: 0.9 });
      for (let i = 0; i < 12; i++) { const a = d.next() * 6.283, s = 4 + d.next() * 9; this.sparks.add({ x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * s + side * 4, vy: d.next() * 8 - 1, vz: Math.sin(a) * s, life: 0.3 + d.next() * 0.4, size: 0.24, fall: 20, r: 2.8, g: 1.4, b: 0.4, streak: true }); }
    }
    v.shots(run, t, place);
    if (dt <= 0) return;
    if (run.hull < 0.55 && !run.flown) for (let n = (1 - run.hull) * 16 * dt + d.next(); n > 1; n--) { // hurt: smoke out of the back
      const at = v.craftAt, q = 0.05 + d.next() * 0.05;
      this.smoke.add({ x: at.x + 1.1, y: at.y + 2, z: at.z + 2.6, vx: 1.5 + d.next(), vy: 1.6, vz: 2.5, life: 1.1 + d.next() * 0.8, size: 0.8, grow: 3, drag: 0.5, r: q, g: q, b: q });
    }
    // Dust blown out in a ring under the engines, more the lower it is.
    const under = place(c.x, c.y, 0), high = v.craftAt.y - under.y, blow = run.tilt * Math.max(0, 1 - Math.max(0, high - 16) / 14);
    for (let n = 34 * blow * dt + d.next(); n > 1; n--) {
      const a = d.next() * 6.283, s = 9 + d.next() * 7, q = 0.13 + d.next() * 0.08, x = c.x + Math.cos(a) * 5.5, y = c.y + Math.sin(a) * 5.5, p = place(x, y, 0.4);
      this.smoke.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * s, vy: 0.4 + d.next() * 0.7, vz: Math.sin(a) * s, life: 0.7 + d.next() * 0.8, size: 0.6, grow: 2.8, drag: 1.5, heat: 0.34 * blow, r: q, g: q, b: q * 0.86 });
    }
    const down = run.grounded || run.crashedAt !== null;
    if (down && !this.touched) { // five tons touch the ground, gently or not
      const hard = run.crashedAt !== null && g.fallen > 2.6, p = place(g.x, g.y, 0);
      this.shake = Math.max(this.shake, hard ? 1 : 0.4);
      for (let i = 0; i < (hard ? 34 : 22); i++) { const a = (i / 22) * 6.283 + d.next() * 0.3, s = (hard ? 9 : 5.5) + d.next() * 4, q = 0.13 + d.next() * 0.07; this.smoke.add({ x: p.x + Math.cos(a) * 1.4, y: p.y + 0.4, z: p.z + Math.sin(a) * 1.4, vx: Math.cos(a) * s, vy: 0.8 + d.next() * (hard ? 4 : 1.4), vz: Math.sin(a) * s, life: 0.8 + d.next() * 0.9, size: 0.8, grow: 3.2, drag: 2.6, heat: hard ? 0.8 : 0.55, r: q, g: q, b: q * 0.86 }); }
      if (hard) { this.explode(p, 1.3); this.terrain.blast(p.x, p.z, 3.2, true); }
    }
    if (run.make.crew && run.cutAt !== null && run.crashedAt !== null && d.next() < 20 * dt) { // what is left of a tank smokes from the back
      const p = v.hatch(true), q = 0.035 + d.next() * 0.035;
      this.smoke.add({ x: p.x + (d.next() - 0.5) * 1.6, y: p.y, z: p.z + (d.next() - 0.5) * 1.2, vx: 0.8 + d.next(), vy: 3 + d.next() * 1.6, vz: 0.4, life: 1.6 + d.next() * 1.2, size: 0.8, grow: 2.8, drag: 0.4, r: q, g: q, b: q });
    }
    this.touched = down;
    const note = run.horn ? noteAt(run.horn.is, t - run.horn.at) : -1;
    if (note >= 0 && note !== this.tooted) { // a horn so loud that it blows the dust away
      const force = run.horn!.is.broken || (run.horn!.is.soft && !note) ? 0.15 : Math.min(1, 0.35 + run.horn!.is.notes[note][1]), p = place(g.x, g.y, 0);
      this.shake = Math.max(this.shake, 0.5 * force);
      for (let i = 0; i < 26 * force; i++) { const a = (i / (26 * force)) * 6.283 + d.next() * 0.2, s = 9 + 9 * force + d.next() * 2, q = 0.15 + d.next() * 0.06; this.smoke.add({ x: p.x + Math.cos(a) * 2.6, y: p.y + 0.4, z: p.z + Math.sin(a) * 2.6, vx: Math.cos(a) * s, vy: 0.5 + d.next() * 0.5, vz: Math.sin(a) * s, life: 0.45 + d.next() * 0.4, size: 0.6, grow: 2.6, drag: 2.2, heat: 0.4, r: q, g: q, b: q * 0.86 }); }
    }
    this.tooted = note;
    const [back, out] = run.make.crew ? [3.6, 1.65] : [2, 1.2];
    if (!run.make.walks && run.aboardAt !== null && t - run.aboardAt > 0.45) for (const s of [-1, 1]) { // wheels throwing dirt
      const a = g.face, q = 0.13 + d.next() * 0.06, p = place(g.x - Math.sin(a) * back + Math.cos(a) * s * out, g.y + Math.cos(a) * back + Math.sin(a) * s * out, 0.3);
      if (d.next() < 0.7) this.smoke.add({ x: p.x, y: p.y, z: p.z, vx: -Math.sin(a) * 4, vy: 1.6 + d.next(), vz: Math.cos(a) * 4, life: 0.7 + d.next() * 0.6, size: 0.6, grow: 2.6, drag: 1.5, r: q * 1.2, g: q, b: q * 0.8 });
    }
    this.gunfire(run, t, dt);
  }

  /** What the vehicle does to the bots: flashes at its own guns, and whatever its rounds do where they land. */
  private gunfire(run: PelicanRun, t: number, dt: number): void {
    const { delivery: v, dice: d } = this, place = (x: number, y: number, up: number) => this.place(run, x, y, up);
    if (run.make.arms.some((a) => a.gun === 'missile')) for (let i = Math.max(0, run.parting.length - 160); i < run.parting.length; i++) { // the fire and smoke that each missile stands on
      if (run.make.arms[run.parting[i].arm!].gun !== 'missile') continue;
      for (let k = Math.ceil((t - Math.min(dt, 0.1)) * 60); k <= t * 60; k++) { // as thick on a slow phone as on a fast one
        const p = v.missile(run, i, k / 60 - 0.03, place), q = 0.27 + d.next() * 0.07;
        if (p) this.smoke.add({ x: p.x, y: p.y, z: p.z, vx: (d.next() - 0.5) * 0.4, vy: (d.next() - 0.5) * 0.4, vz: (d.next() - 0.5) * 0.4, life: 0.5 + d.next() * 0.25, size: 0.6, grow: 1.2, drag: 1, r: q, g: q * 0.97, b: q * 0.93 });
      }
      const p = v.missile(run, i, t - 0.02, place);
      if (p) this.sparks.add({ x: p.x, y: p.y, z: p.z, life: 0.05, size: 0.8, grow: 1, r: 2.6, g: 1.5, b: 0.6 });
    }
    for (; this.parted < run.parting.length; this.parted++) {
      const s = run.parting[this.parted], { gun } = run.make.arms[s.arm!], m = v.barrel(s.arm, this.parted), to = place(s.toX, s.toY, 0.9), way = to.clone().sub(m).normalize();
      if (gun === 'flamer') { // burning fuel: a tight jet that opens up and rolls
        const life = s.lands - s.at + 0.16, far = m.distanceTo(to);
        const gap = (far / (life - 0.12)) * run.make.arms[s.arm!].every; // how far the last bit got meanwhile
        for (let i = 0; i < 5; i++) {
          const v0 = (far / (life - 0.12)) * (0.85 + d.next() * 0.25), wild = 2.4, hot = d.next(), k = ((i + d.next()) / 5) * gap;
          this.sparks.add({ x: m.x + way.x * k, y: m.y + way.y * k, z: m.z + way.z * k, vx: way.x * v0 + (d.next() - 0.5) * wild, vy: way.y * v0 + (d.next() - 0.35) * wild, vz: way.z * v0 + (d.next() - 0.5) * wild, life: life * (0.8 + d.next() * 0.35), size: 0.62, grow: 3.2 + d.next() * 2, r: 1.7 + hot, g: 0.62 + hot * 0.6, b: 0.1 + hot * 0.2 });
        }
        this.sparks.add({ x: m.x, y: m.y, z: m.z, vx: way.x * 9, vy: way.y * 9, vz: way.z * 9, life: 0.07, size: 0.7, grow: 1, r: 2.4, g: 1.5, b: 0.7 });
        if (d.next() < 0.3) { const q = 0.05 + d.next() * 0.04, k = 0.5 + d.next() * 0.5; this.smoke.add({ x: m.x + (to.x - m.x) * k, y: m.y + (to.y - m.y) * k + 1, z: m.z + (to.z - m.z) * k, vx: 0.6, vy: 3 + d.next() * 2, vz: 0, life: 1 + d.next() * 0.8, size: 1, grow: 2.6, drag: 0.8, r: q, g: q, b: q }); }
        this.shake = Math.max(this.shake, 0.06);
        continue;
      }
      if (gun === 'missile') { // out of the box, with a cough of smoke
        this.shake = Math.max(this.shake, 0.2);
        this.sparks.add({ x: m.x, y: m.y + 0.2, z: m.z, life: 0.1, size: 1.6, grow: 1.4, r: 2.6, g: 1.6, b: 0.7 });
        for (let i = 0; i < 6; i++) { const q = 0.17 + d.next() * 0.07, a = d.next() * 6.283; this.smoke.add({ x: m.x, y: m.y + 0.1, z: m.z, vx: Math.cos(a) * 2.4, vy: 0.5 + d.next() * 2.5, vz: Math.sin(a) * 2.4 + 1, life: 0.6 + d.next() * 0.6, size: 0.45, grow: 2.6, drag: 2.2, r: q, g: q, b: q }); }
        continue;
      }
      const big = gun === 'tank-gun' ? 3 : gun === 'flak' ? 1.8 : gun === 'autocannon' ? 1.25 : 1;
      this.shake = Math.max(this.shake, gun === 'tank-gun' ? 0.7 : 0.12 * big);
      this.sparks.add({ x: m.x, y: m.y, z: m.z, life: 0.05 + 0.015 * big, size: 1.3 * big, grow: big, r: 2.6, g: 1.8, b: 0.9 });
      if (big > 1.5) for (let i = 0; i < 5 * big; i++) { // a long tongue of fire and a cloud of smoke
        const sp = (4 + d.next() * 16) * big * 0.6, q = 0.09 + d.next() * 0.05;
        this.sparks.add({ x: m.x, y: m.y, z: m.z, vx: way.x * sp + (d.next() - 0.5) * 3, vy: way.y * sp + (d.next() - 0.5) * 3, vz: way.z * sp + (d.next() - 0.5) * 3, life: 0.09 + d.next() * 0.1, size: 0.3 * big, grow: 3, r: 2.2, g: 1, b: 0.3 });
        if (i % 2) this.smoke.add({ x: m.x, y: m.y, z: m.z, vx: way.x * sp + (d.next() - 0.5) * 5, vy: 0.6 + d.next() * 2, vz: way.z * sp + (d.next() - 0.5) * 5, life: 0.35 + d.next() * 0.5, size: 0.26 * big, grow: 2.6, drag: 2.6, r: q, g: q, b: q * 0.94 });
      }
    }
    for (; this.arrived < run.parting.length && run.parting[this.arrived].lands <= t; this.arrived++) {
      const s = run.parting[this.arrived], { gun } = run.make.arms[s.arm!], p = place(s.toX + d.next() - 0.5, s.toY + d.next() - 0.5, 0.3);
      if (gun === 'missile') { this.explode(p, 1.15); this.terrain.blast(p.x, p.z, 2.2, true); }
      else if (gun === 'tank-gun') { this.explode(p, 2.1); this.terrain.blast(p.x, p.z, 3.4, true); }
      else if (gun === 'flak') this.shrapnel(p);
      else if (gun === 'flamer') this.lick(p);
      else this.pop(p, true);
    }
    for (; this.bounces < run.bounced.length && run.bounced[this.bounces].lands <= t; this.bounces++) {
      const p = v.shield(run.bounced[this.bounces].at);
      this.sparks.add({ x: p.x, y: p.y, z: p.z, life: 0.08, size: 1.3, grow: 1.4, r: 2.6, g: 1.7, b: 1 });
      for (let i = 0; i < 9; i++) { const a = d.next() * 6.283, sp = 5 + d.next() * 8; this.sparks.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 3, vz: -2 - d.next() * 5, life: 0.25 + d.next() * 0.3, size: 0.2, fall: 20, r: 2.8, g: 1.6, b: 0.5, streak: true }); }
    }
  }

  /** A flak shell goes off just above their heads: a hard black puff with hot splinters, and a carpet of small hits under it. */
  private shrapnel(at: T.Vector3): void {
    const d = this.dice, y = at.y + 2.6;
    this.shake = Math.max(this.shake, 0.22);
    this.terrain.laserAt.value.set(at.x, at.z); this.terrain.laserOn.value = Math.max(this.terrain.laserOn.value, 1.2);
    this.sparks.add({ x: at.x, y, z: at.z, life: 0.09, size: 4.4, grow: 3, r: 2.6, g: 1.9, b: 1.1 });
    this.sparks.add({ x: at.x, y, z: at.z, life: 0.24, size: 2.4, grow: 3, r: 1.8, g: 0.6, b: 0.14 });
    for (let i = 0; i < 22; i++) { const a = d.next() * 6.283, s = 6 + d.next() * 12; this.sparks.add({ x: at.x, y, z: at.z, vx: Math.cos(a) * s, vy: 3 - d.next() * 11, vz: Math.sin(a) * s, life: 0.22 + d.next() * 0.25, size: 0.26, fall: 14, r: 2.7, g: 1.3, b: 0.4, streak: true }); }
    for (let i = 0; i < 6; i++) { const a = i * 1.047, q = 0.045 + d.next() * 0.03; this.smoke.add({ x: at.x + Math.cos(a) * 0.8, y: y + d.next() - 0.5, z: at.z + Math.sin(a) * 0.8, vx: Math.cos(a) * 3, vy: 0.8, vz: Math.sin(a) * 3, life: 0.8 + d.next() * 0.6, size: 1.1, grow: 2, drag: 3.4, r: q, g: q, b: q }); }
    for (let i = 0; i < 7; i++) { const a = d.next() * 6.283, s = d.next() * 3.8, q = 0.13 + d.next() * 0.06; this.smoke.add({ x: at.x + Math.cos(a) * s, y: at.y + 0.2, z: at.z + Math.sin(a) * s, vx: 0, vy: 2.4 + d.next() * 2, vz: 0, life: 0.35 + d.next() * 0.35, size: 0.4, grow: 1.4, drag: 3, r: q * 1.2, g: q, b: q * 0.8 }); }
  }

  /** Where the jet of a flamethrower ends up: fire that stays for a moment. */
  private lick(at: T.Vector3): void {
    const d = this.dice;
    this.terrain.laserAt.value.set(at.x, at.z); this.terrain.laserOn.value = Math.max(this.terrain.laserOn.value, 0.8);
    if (d.next() < 0.25) this.terrain.blast(at.x, at.z, 1.1, true);
    for (let i = 0; i < 2; i++) { const hot = d.next(), a = d.next() * 6.283, s = d.next() * 1.5; this.sparks.add({ x: at.x + Math.cos(a) * s, y: at.y + 0.3, z: at.z + Math.sin(a) * s, vx: Math.cos(a) * 1.4, vy: 2 + d.next() * 3.4, vz: Math.sin(a) * 1.4, life: 0.4 + d.next() * 0.65, size: 0.9 + d.next() * 0.6, grow: 0.7, drag: 1, r: 1.1 + hot * 0.5, g: 0.3 + hot * 0.3, b: 0.05 }); }
    if (d.next() < 0.22) { const q = 0.04 + d.next() * 0.03; this.smoke.add({ x: at.x, y: at.y + 1.6, z: at.z, vx: 0.6, vy: 3 + d.next() * 1.5, vz: 0, life: 1.2 + d.next(), size: 1, grow: 2.4, drag: 0.5, r: q, g: q, b: q }); }
  }

  /** One cannon shell going off: a snap of fire, sparks, and a spurt of dirt. */
  private pop(at: T.Vector3, hit: boolean, hole = 1): void {
    const d = this.dice;
    this.terrain.laserAt.value.set(at.x, at.z);
    this.terrain.laserOn.value = Math.max(this.terrain.laserOn.value, 0.9);
    this.terrain.blast(at.x, at.z, hole, true);
    this.sparks.add({ x: at.x, y: at.y + 0.6, z: at.z, life: 0.08, size: 2.2, grow: 2.5, r: 2.6, g: 1.9, b: 1.1 });
    this.sparks.add({ x: at.x, y: at.y + 0.6, z: at.z, life: 0.2, size: 1.1, grow: 2, r: 1.9, g: 0.6, b: 0.14 });
    for (let i = 0; i < (hit ? 7 : 4); i++) { const a = d.next() * 6.283, s = 4 + d.next() * 8; this.sparks.add({ x: at.x, y: at.y + 0.5, z: at.z, vx: Math.cos(a) * s, vy: 4 + d.next() * 7, vz: Math.sin(a) * s, life: 0.2 + d.next() * 0.25, size: 0.26, fall: 24, r: 2.6, g: 1.3, b: 0.4, streak: true }); }
    for (let i = 0; i < 2; i++) { const q = 0.1 + d.next() * 0.07; this.smoke.add({ x: at.x, y: at.y + 0.4, z: at.z, vx: (d.next() - 0.5) * 3, vy: 3 + d.next() * 3, vz: (d.next() - 0.5) * 3, life: 0.6 + d.next() * 0.6, size: 0.7, grow: 2.6, drag: 2.6, r: q * 1.2, g: q, b: q * 0.8 }); }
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
      this.chunks.add({ x: at.x, y: at.y + size * 0.8, z: at.z, vx: Math.cos(a) * s, vy: 5 + d.next() * 8, vz: Math.sin(a) * s, life: 60, size: size ** 0.7 * (0.08 + d.next() ** 2 * 0.22) * (this.flying ? 0.55 : 1), heat: 1 + d.next() * 1.6, ...this.ember(), spin: 5 + d.next() * 9, fall: 22 });
    }
    if (this.junk.group.visible) for (let i = 0; i < 7 + size * 5; i++) { // for the rockets, which see it from further off: many small ones, climbing at their own pace
      const v = 0.035 + d.next() * 0.12, a = d.next() * 6.283, out = size * d.next() * 1.3;
      this.smoke.add({ x: at.x + Math.cos(a) * out, y: at.y + size * (0.4 + d.next()), z: at.z + Math.sin(a) * out, vx: 1 + d.next() * 2.4, vy: 2 + d.next() * 7, vz: -1.6 + d.next() * 1.6, life: 0.8 + d.next() ** 2 * 2.8, size: size * (0.45 + d.next() * 0.5), grow: size * (0.7 + d.next() * 1.1), drag: 0.6, r: v * 1.12, g: v * 0.96, b: v * 0.86 });
    } else for (let i = 0; i < 5 + size * 4; i++) { // smoke: warm at first, then thin and grey, drifting off
      const v = (0.1 + d.next() * 0.08) * (this.flying ? 0.45 + d.next() * 0.55 : 1); // by day, black smoke among the dust
      this.smoke.add({ x: at.x + (d.next() - 0.5) * size * 2, y: at.y + size, z: at.z + (d.next() - 0.5) * size * 2, vx: 1.2 + d.next() * 1.6, vy: 1.5 + d.next() * 3, vz: -1.4 + d.next(), life: 1.4 + d.next() * 2.2, size: size * 1.1, grow: size * 4, drag: 0.4, r: v * 1.15, g: v * 0.95, b: v * 0.85 });
    }
  }
}
