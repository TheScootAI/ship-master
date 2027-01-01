import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Fn, float, mix, positionGeometry, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { BALL, FLASK, METAL, OPENS, RINGS, THROAT, TIPS, type CoreRun, type Rod } from '../game/core';
import type { Point } from '../game/parts';
import type { Rng } from '../game/rng';
import { Bolt, Dial, dial } from './bolt';
import { fuse } from './fuse';
import { block, finish, patches, plate, turned, type Kit } from './gear';
import { smooth } from './planet';
import { Bits, type Bit } from './range';
import { knob, mesh } from './tower';

// The inside of a Hellbomb: three rings that turn, the rods, and the small star that goes in the middle.

const RIM = RINGS[0] + 0.34; // where the wall of the chamber is
const BACK = -1.7;
/** The star comes this far toward you when the rods have it, so that nothing is in front of it. */
export const HELD = 0.42;
const DEEP = [0.62, 0.56, 0.5]; // how thick the rings are, front to back
const ROD = 2.5; // how long a rod is

const arc = (r0: number, r1: number, a0: number, a1: number): Point[] => { const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 0.07)), at = (r: number, k: number) => { const a = a0 + ((a1 - a0) * k) / n; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }; return [...Array.from({ length: n + 1 }, (_, i) => at(r1, i)), ...Array.from({ length: n + 1 }, (_, i) => at(r0, n - i))]; };
const polar = (r: number, a: number, z = 0) => new T.Vector3(Math.cos(a) * r, Math.sin(a) * r, z);
const glowing = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false } as const;

/** A light on a machine: 0 is off, 1 orange, 2 red, 3 blue, 4 green. In between it fades. */
const lamp = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
{ const v = dial('lamp'), on = (n: number) => smoothstep(0.999, 0, v.sub(n).abs()); lamp.colorNode = vec3(0.03, 0.03, 0.032).add(vec3(3.2, 1.35, 0.12).mul(on(1))).add(vec3(4.6, 0.28, 0.1).mul(on(2))).add(vec3(0.35, 1.7, 3.6).mul(on(3))).add(vec3(0.16, 1.9, 0.36).mul(on(4))); }

/** The way through each gap of a ring, as a strip of light. How far across it is, is in its uv. */
function ways(R: number, turns: number[], half: number): T.BufferGeometry {
  const wide = 0.5, g = mergeGeometries(turns.map((a) => new T.RingGeometry(R - wide, R + wide, 14, 6, a - half, half * 2)))!, p = g.getAttribute('position'), q = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) q.setX(i, (Math.hypot(p.getX(i), p.getY(i)) - R) / wide / 2 + 0.5);
  return g;
}

interface Ring { group: T.Group; strip: Dial; ends: Dial; gates: T.Group[]; shuts: Dial[]; gate: number; vane: T.Group; way: T.Mesh; tip: Dial }
interface RodModel { turn: T.Group; slide: T.Group; tip: Dial; lamps: Dial[]; mark: T.Mesh; beam: T.Mesh }

export class Reactor {
  readonly group = new T.Group();
  /** Where the star is, for whoever wants to look at it. */
  readonly star = new T.Vector3();
  readonly light = new T.PointLight(0x9fd0ff, 0, 11, 1.5);
  private sets = new Map<string, { rings: Ring[]; rods: RodModel[]; group: T.Group }>();
  private set: { rings: Ring[]; rods: RodModel[]; group: T.Group } | null = null;
  private body = new T.Group();
  private heat = uniform(0); private age = uniform(0); private power = uniform(1);
  private well = uniform(0); private aim = uniform(0); private wave = uniform(1);
  private shock: T.Mesh;
  private target: T.Mesh;
  private flash = new T.PointLight(0xff8a4a, 0, 9, 1.4);
  private sparks: Bits;
  private feelers: Bolt[]; private arcs: Bolt[]; private strokes: Bolt[];
  private seen = 0;
  private paint = { white: finish(0xe8e2d4, { rough: 0.5, metal: 0.1, worn: 0.35 }), red: finish(0xd0200f, { rough: 0.45, metal: 0.1, worn: 0.3 }) };
  private warn = this.strip_(vec3(1.7, 0.12, 0.05), 0.75); private lure = this.strip_(vec3(0.1, 1.1, 0.4), 0.55); private need = this.strip_(vec3(2.2, 1.05, 0.12), 0.8);
  private run: CoreRun | null = null;

  constructor(private k: Kit, private rng: Rng) {
    this.buildChamber();
    this.buildStar();
    const make = (n: number) => Array.from({ length: n }, () => { const b = new Bolt(rng); this.group.add(b.group); return b; });
    this.feelers = make(3); this.arcs = make(3); this.strokes = make(6);
    const hot = new T.MeshBasicMaterial({ color: new T.Color(5, 2.6, 0.9), ...glowing }), way = new T.Vector3(), X = new T.Vector3(1, 0, 0);
    this.sparks = new Bits(new T.BoxGeometry(1, 0.025, 0.025), hot, 90, (o: T.Object3D, b: Bit) => { way.set(b.vx, b.vy, b.vz); const v = way.length(), q = 1 - b.age / b.life; if (v > 0.01) o.quaternion.setFromUnitVectors(X, way.divideScalar(v)); o.scale.set(b.size * (0.04 + v * 0.03) * q, q * b.size, q * b.size); });
    this.group.add(this.sparks.mesh, this.light, this.flash);

    const ring = new T.MeshBasicNodeMaterial({ ...glowing, depthTest: false }), d = uv().sub(0.5).length().mul(2);
    ring.colorNode = vec3(3, 1.5, 0.5).mul(smoothstep(0.16, 0, d.sub(this.wave.mul(0.9)).abs())).mul(this.wave.oneMinus().max(0).pow(1.5));
    this.shock = new T.Mesh(new T.PlaneGeometry(3.4, 3.4), ring); this.shock.renderOrder = 11; this.group.add(this.shock);
    // Where it should go: a ring that closes, over and over.
    const goal = new T.MeshBasicNodeMaterial({ ...glowing, depthTest: false }), beat = this.age.mul(0.8).fract();
    goal.colorNode = vec3(0.5, 2.6, 0.9).mul(smoothstep(0.07, 0, d.sub(0.42).abs()).mul(0.7).add(smoothstep(0.09, 0, d.sub(beat.oneMinus().mul(0.5).add(0.42)).abs()).mul(smoothstep(0, 0.25, beat)).mul(smoothstep(1, 0.8, beat)))).mul(this.aim);
    this.target = new T.Mesh(new T.PlaneGeometry(1.5, 1.5), goal); this.target.position.z = 0.1; this.target.renderOrder = 7; this.group.add(this.target);
  }

  /** A soft strip of light, brightest along its middle. */
  private strip_(hue: T.Node<'vec3'>, much: number): T.Material {
    const m = new T.MeshBasicNodeMaterial(glowing), q = uv().sub(0.5).abs().mul(2);
    m.colorNode = hue.mul(much).mul(smoothstep(1, 0.1, q.x)).mul(smoothstep(1, 0, q.y)).mul(this.age.mul(6).sin().mul(0.18).add(0.9));
    return m;
  }

  private buildChamber(): void {
    const { k, group } = this, open = Math.asin(0.86 / RIM), wall = finish(0x2b3034, { rough: 0.4, metal: 0.75, worn: 0.5, bare: 0x9fa8ab });
    // The back: terraces that step down to the middle, with the blue of the field between them.
    const back = new T.MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.6 }), p = positionGeometry.xy, r = p.length(), a = p.y.atan(p.x), rays = a.mul(12 / Math.PI).fract().sub(0.5).abs().mul(2);
    back.colorNode = Fn(() => mix(vec3(0.034, 0.042, 0.05), vec3(0.075, 0.088, 0.1), patches(p.mul(0.4))).mul(smoothstep(0.9, 0.97, rays).mul(0.7).oneMinus()))();
    const seam = [0.62, 1.4, 2.3].reduce((s, at) => s.add(smoothstep(0.05, 0.012, r.sub(at).abs())), float(0) as T.Node<'float'>);
    back.emissiveNode = vec3(0.011, 0.06, 0.14).mul(seam).mul(smoothstep(0.35, 0.5, rays)).mul(this.well.mul(0.8).add(0.35)).add(vec3(0.02, 0.1, 0.24).mul(smoothstep(2.6, 0, r).pow(1.5)).mul(this.well));
    const disc = new T.Mesh(new T.CircleGeometry(RIM + 0.05, 64), back); disc.position.z = BACK; disc.receiveShadow = true; group.add(disc);
    const steps = ([[2.3, 0.18], [1.4, 0.34]] as const).map(([q, up]) => plate(arc(q + 0.06, q + 0.55, 0, Math.PI * 2 - 0.0001), up, BACK + up / 2, 0.03)); mesh(steps, wall, group);
    // The wall, with copper wound all around it, open where the star comes in.
    const from = -Math.PI / 2 + open, to = (3 * Math.PI) / 2 - open;
    mesh([plate(arc(RIM - 0.02, RIM + 0.2, from, to), 0.5, -0.02, 0.03)], k.steel, group);
    mesh([plate(arc(RIM + 0.02, RIM + 0.22, from, to), -BACK - 0.2, BACK / 2 - 0.15, 0)], wall, group);
    const coils: T.BufferGeometry[] = [], clamps: T.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) coils.push(plate(arc(RIM - 0.14, RIM + 0.04, from + 0.05, to - 0.05), 0.15, -0.55 - i * 0.2, 0.06));
    for (let i = 0; i < 16; i++) { const at = from + 0.12 + ((to - from - 0.24) * i) / 15; clamps.push(block(RIM - 0.06, 0, -0.85, 0.26, 0.2, 0.86, 0.03).rotateZ(at)); }
    mesh(coils, k.copper, group); mesh(clamps, k.dark, group);
    // The cradle: four fingers around the middle.
    mesh([knob([[0, BACK + 0.6], [0.34, BACK + 0.6], [0.4, BACK + 0.5], [0.46, BACK]], 0, 0, 32)], wall, group);
    mesh([0, 1, 2, 3].map((i) => block(0.4, 0, -0.62, 0.1, 0.16, 1.1, 0.03).rotateZ(Math.PI / 4 + (i * Math.PI) / 2)), k.brass, group);
    // The throat: glass on both sides, brass at the bottom, and magnets that hold it until you do.
    const { low } = THROAT, glass = new T.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.08, metalness: 0, color: 0x8fb8c8, opacity: 0.2 });
    for (const s of [-1, 1]) {
      const pane = new T.Mesh(block(s * 0.86, (low - RIM) / 2 + 0.15, 0, 0.08, 1.05, 0.7, 0.03), glass); pane.renderOrder = 3; group.add(pane);
      mesh([block(s * 0.86, -RIM + 0.16, 0, 0.22, 0.24, 0.8, 0.04), block(s * 0.86, low - 0.2, 0, 0.26, 0.5, 0.84, 0.05)], k.brass, group);
      mesh([0, 1, 2].map((i) => block(s * 0.86, -RIM - 0.06 - i * 0.17, 0.02, 0.17, 0.05, 0.8, 0.015)), k.dark, group);
    }
    mesh([block(0, low - 0.62, 0, 1.9, 0.46, 0.8, 0.08)], k.dark, group); mesh([block(0, low - 0.36, 0, 1.5, 0.1, 0.6, 0.03)], k.brass, group); mesh([block(0, low - 0.62, 0.42, 1.5, 0.16, 0.04, 0.02)], k.yellow, group);
    mesh([block(0, -3.6, BACK + 0.6, 1.8, 1.46, 0.1, 0.02)], wall, group);
    fuse(group);
  }

  /** The rings and the rods of one level, which stay the same for every run. */
  private kitFor(run: CoreRun): { rings: Ring[]; rods: RodModel[]; group: T.Group } {
    const had = this.sets.get(run.level);
    if (had) return had;
    const { k } = this, group = new T.Group(), skin = finish(0x5b6468, { rough: 0.34, metal: 0.85, worn: 0.9, bare: 0xdfe7ea }), strip = new T.MeshBasicNodeMaterial(), calm = dial('calm'), level = dial('lamp');
    strip.colorNode = mix(vec3(1.9, 0.6, 0.05), vec3(0.07, 0.5, 1.25), calm).mul(level);
    const rings = RINGS.map((R, i): Ring => {
      const one = new T.Group(), n = run.rules.gaps[i], half = run.half(i), part = (Math.PI * 2) / n, deep = DEEP[i], metal: T.BufferGeometry[] = [], ribs: T.BufferGeometry[] = [], caps: T.BufferGeometry[] = [], lines: T.BufferGeometry[] = [], ends: T.BufferGeometry[] = [], bolts: T.BufferGeometry[] = [];
      for (let g = 0; g < n; g++) {
        const a0 = g * part + half, a1 = (g + 1) * part - half, cap = 0.1 / R;
        metal.push(plate(arc(R - METAL, R + METAL, a0, a1), deep, 0, 0.025));
        lines.push(plate(arc(R - 0.022, R + 0.022, a0 + cap * 2.4, a1 - cap * 2.4), 0.02, deep / 2 + 0.004, 0));
        const long = (a1 - a0) * R, m = Math.max(2, Math.round(long / 0.62));
        for (let j = 1; j < m; j++) { const at = a0 + ((a1 - a0) * j) / m; ribs.push(block(R, 0, 0, METAL * 2 + 0.035, 0.09, deep + 0.03, 0.012).rotateZ(at)); bolts.push(knob([[0, 0.03], [0.025, 0.02], [0.028, 0]], R, 0, 6).translate(0, 0, deep / 2 + 0.01).rotateZ(at)); }
        for (const [at, s] of [[a0, 1], [a1, -1]]) { caps.push(block(R, 0, 0, METAL * 2 + 0.03, 0.2, deep + 0.05, 0.04).rotateZ(at + (s * 0.07) / R)); ends.push(knob([[0, 0.05], [0.045, 0.035], [0.055, 0]], R, 0, 12).translate(0, 0, deep / 2 + 0.024).rotateZ(at + (s * 0.07) / R)); }
      }
      mesh(metal, skin, one); mesh(ribs, k.dark, one); mesh(bolts, k.steel, one); mesh(caps, k.yellow, one);
      const l = mesh(lines, strip, one), e = mesh(ends, lamp, one), gates: T.Group[] = [], shuts: Dial[] = [], lit = new Dial(l.geometry, 'lamp'); this.calm.set(lit, new Dial(l.geometry, 'calm'));
      for (let g = 0; g < n; g++) { const q = new T.Group(); mesh([plate(arc(R - METAL * 0.72, R + METAL * 0.72, g * part - half, g * part + half), deep * 0.7, 0, 0.015)], k.steel, q); const line = mesh([plate(arc(R - 0.02, R + 0.02, g * part - half * 0.86, g * part + half * 0.86), 0.02, deep * 0.35 + 0.004, 0)], strip, q); shuts.push(new Dial(line.geometry, 'lamp')); new Dial(line.geometry, 'calm').value = 1; q.visible = false; one.add(q); gates.push(q); }
      const vane = new T.Group(), r0 = R + METAL, r1 = i ? RINGS[i - 1] - 0.14 : R + 0.5;
      mesh([block((r0 + r1) / 2, 0, 0, r1 - r0, 0.14, deep * 0.9, 0.03)], this.paint.white, vane); mesh([0.17, 0.5, 0.83].map((f) => block(r0 + (r1 - r0) * f, 0, 0, (r1 - r0) * 0.2, 0.155, deep * 0.9 + 0.02, 0.015)), this.paint.red, vane);
      const edge = new T.Mesh(new T.PlaneGeometry(r1 - r0 + 0.3, 0.62), this.warn); edge.position.set((r0 + r1) / 2, 0, deep * 0.45 + 0.03); edge.renderOrder = 6; vane.add(edge);
      // Light in the gaps of the ring that is next: this way.
      const path = new T.Mesh(ways(R, Array.from({ length: n }, (_, g) => g * part), half * 0.9), this.lure); path.position.z = 0.05; path.renderOrder = 6; one.add(path);
      const t = mesh([knob([[0, 0.06], [0.06, 0.045], [0.075, 0]], r1 - 0.05, 0, 14).translate(0, 0, deep * 0.45 + 0.012)], lamp, vane);
      vane.rotation.z = part / 2; vane.visible = run.rules.vanes.includes(i); one.add(vane);
      group.add(one);
      return { group: one, strip: lit, ends: new Dial(e.geometry, 'lamp'), gates, shuts, gate: (half * 2 + 0.05), vane, way: path, tip: new Dial(t.geometry, 'lamp') };
    });
    const ceramic = finish(0xd9d4c6, { rough: 0.5, metal: 0.05, worn: 0.2 });
    const rods = run.rods.map((r): RodModel => {
      const turn = new T.Group(), slide = new T.Group(); turn.rotation.z = r.angle; turn.position.z = HELD; turn.add(slide); group.add(turn);
      const lie = (steps: [number, number][]) => turned(steps, 0, 0, 22);
      mesh([lie([[0.1, 0], [0.1, 0.1], [ROD, 0.1], [ROD, 0]])], k.steel, slide); mesh([lie([[0, 0], [0.01, 0.07], [0.06, 0.115], [0.2, 0.125], [0.22, 0.1]])], ceramic, slide);
      mesh([0.34, 0.42, 0.5].map((x) => lie([[x, 0.09], [x, 0.128], [x + 0.035, 0.128], [x + 0.035, 0.09]])), k.copper, slide); mesh([lie([[ROD - 0.1, 0.09], [ROD - 0.1, 0.17], [ROD, 0.17], [ROD, 0]])], k.yellow, slide);
      const tip = new Dial(mesh([lie([[0.225, 0.09], [0.225, 0.122], [0.3, 0.122], [0.3, 0.09]])], lamp, slide).geometry, 'lamp');
      // What it slides through, with a lamp for every notch.
      mesh([block(RIM + 0.12, 0, -0.06, 0.62, 0.62, 0.5, 0.06), lie([[RIM - 0.3, 0.1], [RIM - 0.3, 0.17], [RIM - 0.1, 0.2], [RIM - 0.1, 0.1]])], k.dark, turn); mesh([block(RIM + 0.12, 0.26, 0.2, 0.5, 0.08, 0.06, 0.02), block(RIM + 0.12, -0.26, 0.2, 0.5, 0.08, 0.06, 0.02)], k.yellow, turn);
      const { notches } = run.rules, lamps = Array.from({ length: notches }, (_, i) => new Dial(mesh([knob([[0, 0.05], [0.06, 0.04], [0.07, 0]], RIM - 0.02 + i * 0.26, 0, 14).translate(0, 0, 0.2)], lamp, turn).geometry, 'lamp'));
      const hint = new T.MeshBasicNodeMaterial({ ...glowing, depthTest: false }); { const q = uv().sub(0.5).abs().mul(2), edge = q.x.max(q.y); hint.colorNode = vec3(2.6, 1.9, 0.3).mul(smoothstep(0.78, 0.86, edge)).mul(smoothstep(1, 0.94, edge)).mul(this.age.mul(7).sin().mul(0.3).add(0.7)); }
      const mark = new T.Mesh(new T.PlaneGeometry(1.5, 0.66), hint); mark.position.set(RIM - 0.62, 0, 0.2); mark.renderOrder = 9; mark.visible = false; turn.add(mark);
      const beam = new T.Mesh(new T.PlaneGeometry(2.1, 0.7), this.need); beam.position.set(1.12, 0, 0.14); beam.renderOrder = 7; beam.visible = false; slide.add(beam);
      return { turn, slide, tip, lamps, mark, beam };
    });
    const made = { rings, rods, group };
    this.sets.set(run.level, made); this.group.add(group);
    return made;
  }
  private calm = new Map<Dial, Dial>();

  /** Small, round, and much too bright. The corners of its picture are empty. */
  private buildStar(): void {
    const { body, heat, age, power } = this;
    const q = uv().sub(0.5).mul(2), d = q.length(), a = q.y.atan(q.x);
    const hue = mix(mix(mix(vec3(0.2, 0.62, 1.6), vec3(1.05, 0.26, 1.7), smoothstep(0.05, 0.3, heat)), vec3(1.7, 0.62, 0.1), smoothstep(0.36, 0.5, heat)), vec3(1.9, 0.13, 0.05), smoothstep(0.55, 0.66, heat)); // blue, violet, orange, red
    const boil = patches(q.mul(0.13).add(vec2(age.mul(0.09), age.mul(-0.06)))).mul(0.6).add(patches(q.mul(0.3).add(vec2(age.mul(-0.13), age.mul(0.1)))).mul(0.4));
    const core = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    core.colorNode = mix(mix(hue.mul(1.5).add(0.45), mix(vec3(2.6, 2.55, 2.5), hue.mul(1.6).add(0.9), heat.mul(0.8)), smoothstep(0.2, 0.62, boil)), hue.mul(2.2).add(0.5), smoothstep(0.62, 0.98, d)).mul(power);
    core.opacityNode = smoothstep(1, 0.86, d);
    const ball = new T.Mesh(new T.PlaneGeometry(BALL * 2.1, BALL * 2.1), core); ball.renderOrder = 10; body.add(ball);
    // Its fire, licking outward, and the glow of all of it.
    const lick = patches(vec2(a.mul(0.08), d.mul(0.16).sub(age.mul(0.35)))).mul(0.6).add(patches(vec2(a.mul(0.19).add(0.4), d.mul(0.3).sub(age.mul(0.6)))).mul(0.4)), seam = smoothstep(Math.PI, Math.PI - 0.5, a.abs()), flame = mix(float(0.45), lick, seam);
    const fire = new T.MeshBasicNodeMaterial(glowing);
    fire.colorNode = hue.mul(smoothstep(0.19, 0.24, d)).mul(smoothstep(flame.mul(heat.mul(0.4).add(0.2)).add(0.24), 0.2, d)).mul(1.3).mul(power);
    const corona = new T.Mesh(new T.PlaneGeometry(BALL * 9, BALL * 9), fire); corona.renderOrder = 9; body.add(corona);
    const halo = new T.MeshBasicNodeMaterial({ ...glowing, depthTest: false });
    halo.colorNode = hue.mul(d.oneMinus().max(0).pow(4)).mul(0.34).mul(power).mul(age.mul(heat.mul(16).add(5)).sin().mul(heat.mul(0.16).add(0.05)).add(1));
    const glow = new T.Mesh(new T.PlaneGeometry(4.2, 4.2), halo); glow.renderOrder = 8; body.add(glow);
    this.group.add(body);
  }

  begin(run: CoreRun): void {
    this.run = run; this.seen = 0;
    for (const s of this.sets.values()) s.group.visible = false;
    this.set = this.kitFor(run); this.set.group.visible = true;
    for (const b of [...this.feelers, ...this.arcs, ...this.strokes]) b.stop();
    this.sparks.clear(); this.flash.intensity = 0; this.wave.value = 1;
  }

  /** `gone` is for an end that takes the star away. */
  update(run: CoreRun, dt: number, still: boolean): void {
    if (this.run !== run) this.begin(run);
    const { rules, time: t, ball, end } = run, { rings, rods } = this.set!, over = end ? t - run.doneAt : -1, rods0 = run.seatedAt < Infinity;
    if (!still) this.age.value += dt; else this.age.value += dt * 0.35;
    // The star.
    const lifted = rods0 ? smooth(run.seatedAt, run.seatedAt + 0.45, t) * HELD : 0, up = smooth(0.3, OPENS - 0.2, t);
    const at = this.star.set(ball.x, ball.y, lifted);
    let size = 0.25 + 0.75 * up, power = up;
    if (end === 'dud') { const k = smooth(0, 0.7, over); at.lerp(new T.Vector3(FLASK.x, FLASK.y - 0.1, 0), k); size = 1 - 0.55 * k; power = 1 - 0.6 * k; }
    if (end === 'armed') { size = 1 + 0.35 * smooth(0, 0.3, over) + (still ? 0 : 0.05 * Math.sin(t * 9)); at.set(0, 0, HELD); }
    if (end === 'boom') { const k = Math.min(1, over / 0.75); size = 1 + 0.5 * Math.sin(Math.min(1, k * 3) * Math.PI) - 0.3 * smooth(0.2, 0.55, k) + 16 * k ** 7; power = 1 + 2 * k; if (!still) at.x += 0.05 * Math.sin(t * 90) * k; }
    const hot = end === 'boom' ? 1 : end === 'armed' ? run.heat * (1 - smooth(0, 0.6, over)) : run.heat;
    this.heat.value += (hot - this.heat.value) * Math.min(1, dt * 8); if (!dt) this.heat.value = hot;
    const since = run.touches.length ? t - run.touches.at(-1)!.at : 9;
    if (!still) { size += 0.45 * Math.exp(-since * 5) + 0.05 * this.heat.value * Math.sin(t * 31); at.x += this.heat.value * 0.012 * Math.sin(t * 57); at.y += this.heat.value * 0.012 * Math.sin(t * 43); }
    this.body.visible = !(end === 'armed' || end === 'dud') || over < 1.28; this.body.position.copy(at); this.body.scale.setScalar(Math.max(0.01, size)); this.power.value = power;
    this.light.position.set(at.x, at.y, at.z + 0.75); this.light.intensity = (7 + 5 * this.heat.value) * power * Math.min(4, size ** 1.5) * (this.body.visible ? 1 : 0) * (rods0 && !end ? 0.5 : 1);
    this.light.color.setRGB(0.42 + 0.58 * smooth(0.05, 0.45, this.heat.value), 0.72 - 0.4 * smooth(0.05, 0.3, this.heat.value) + 0.2 * smooth(0.36, 0.5, this.heat.value) - 0.28 * smooth(0.55, 0.66, this.heat.value), 1 - 0.85 * smooth(0.36, 0.5, this.heat.value));
    this.well.value += ((end === 'armed' ? 1.2 : end === 'dud' ? 0 : run.progress * 0.55) - this.well.value) * Math.min(1, dt * 5);

    // The rings, their gates and their vanes.
    const blink = still ? 0.7 : 0.55 + 0.45 * Math.sin(t * 17);
    rings.forEach((r, i) => {
      const shut = run.shutAt[i], in_ = t - shut, spin = shut < Infinity ? run.turn(i, shut + 0.55 * (1 - Math.exp(-Math.max(0, in_) / 0.55))) : run.turn(i); // a ring that is shut comes to rest
      r.group.rotation.z = end === 'boom' && !still ? spin + over * over * (i % 2 ? -5 : 5) : spin;
      r.gates.forEach((g) => { g.visible = shut < Infinity; g.rotation.z = -r.gate * (1 - smooth(0, 0.16, in_)); });
      for (const l of r.shuts) l.value = 0.75 + 2 * Math.exp(-Math.max(0, in_) * 4);
      const s = run.spark(i), next = run.zone === i && run.open;
      r.strip.value = shut < Infinity ? 0.75 + 2 * Math.exp(-in_ * 4) : next ? 1 : 0.24; this.calm.get(r.strip)!.value = shut < Infinity ? 1 : 0;
      r.ends.value = shut < Infinity ? 3 : s.now === 'on' ? 2 : s.now === 'warn' ? 1 + 0.98 * blink : next ? 4 : 0;
      r.way.visible = next && s.now === 'off' && run.phase === 'carry';
      r.vane.visible = rules.vanes.includes(i) && !(rods0 && t > run.seatedAt + 0.6); r.tip.value = 2;
      if (shut < Infinity && in_ < 0.05 && in_ >= 0 && dt) for (const a of run.gaps(i, shut)) this.scatter(polar(RINGS[i], a, 0.3), 5, 0.6);
    });
    this.arcs.forEach((b, j) => {
      const i = rules.sparks.find((q) => run.spark(q).now !== 'off') ?? -1, list = i < 0 ? [] : run.gaps(i), g = list[j];
      if (g === undefined) return b.update(t);
      const s = run.spark(i), h = run.half(i), a = polar(RINGS[i], g - h, 0.2), c = polar(RINGS[i], g + h, 0.2);
      if (s.now === 'on') b.hold(a, c, t, { thick: 1.1, wild: 0.8, twigs: 2 });
      else if (!b.busy && this.rng.next() < 0.4) b.strike(a, a.clone().lerp(c, 0.18 + 0.2 * s.k), t, 0.09, { thick: 0.45, twigs: 1, wild: 1.6, power: 0.7 });
      b.update(t);
    });

    // The rods come in once it sits, and each push is felt.
    rods.forEach((m, i) => this.poseRod(run, m, run.rods[i], i, still));

    // It reaches out for metal that is close, and that is the warning.
    const near = run.nearest(ball), want = run.open && run.phase === 'carry' && !run.shy && near.d < 0.42, k = want ? smooth(0.42, 0.02, near.d) : 0;
    this.feelers.forEach((b, i) => {
      if (k > i * 0.3 && !b.busy && this.rng.next() < 0.25 + 0.6 * k) b.strike(at.clone(), new T.Vector3(near.x + (this.rng.next() - 0.5) * 0.25, near.y + (this.rng.next() - 0.5) * 0.25, 0.25), t, 0.1 + 0.05 * i, { thick: 0.4 + 0.5 * k, twigs: 1, wild: 1.5, power: 0.5 + 0.6 * k });
      b.update(t);
    });
    if (end === 'armed' && over < 1.4) rods.forEach((_, i) => { if (run.rods[i].depth && this.rng.next() < 0.35) this.stroke(at.clone(), polar(run.tip(run.rods[i]), run.rods[i].angle, HELD), t, 0.12, { thick: 0.5, twigs: 1, power: 0.7 }); });
    if (end === 'boom' && over < 0.75 && this.rng.next() < 0.6) { const a = this.rng.next() * 6.28; this.stroke(at.clone(), polar(2 + this.rng.next() * 2, a, 0.5), t, 0.16, { thick: 1.6, power: 1.2 }); }
    if (run.touches.length > this.seen) {
      this.seen = run.touches.length; const hit = run.touches.at(-1)!, p = new T.Vector3(hit.x, hit.y, 0.4);
      this.shock.position.set(hit.x, hit.y, 0.6); this.flash.position.set(hit.x, hit.y, 1.2); this.flash.intensity = 60; this.scatter(p, 34, 1);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.28 + this.rng.next(); this.stroke(p, new T.Vector3(hit.x + Math.cos(a) * 1.8, hit.y + Math.sin(a) * 1.8, 0.6), t, 0.22 + 0.1 * i, { thick: 1.1 }); }
    }
    this.wave.value = Math.min(1, since / 0.55); this.shock.visible = since < 0.55;
    this.flash.intensity *= Math.exp(-dt * 8);
    this.aim.value = run.zone === 3 && run.phase === 'carry' ? 1 : 0; this.target.visible = this.aim.value > 0;
    for (const b of this.strokes) b.update(t);
    this.sparks.update(dt, 7);
  }

  private poseRod(run: CoreRun, m: RodModel, r: Rod, i: number, still: boolean): void {
    const { time: t, end } = run, k = run.seatedAt < Infinity ? smooth(run.seatedAt + 0.2, run.seatedAt + 0.9, t) : 0, push = t - r.pushedAt, wrong = t - r.wrongAt, step = (TIPS.notch * 2) / run.rules.notches;
    let tip = RIM - 0.12 + (TIPS.out - RIM + 0.12) * k - step * r.depth;
    if (push < 0.5) tip += step * (1 - Math.min(1, push / 0.07)) + (still ? 0 : 0.05 * Math.exp(-push * 12) * Math.sin(push * 60));
    if (wrong < 0.4) tip -= 0.12 * Math.sin((wrong / 0.4) * Math.PI);
    if (end === 'dud') tip += smooth(0, 0.6, t - run.doneAt) * (RIM - TIPS.out);
    m.slide.position.x = tip;
    const leans = run.lean?.rod === i, far = leans ? run.lean!.far : 0, full = r.depth >= run.rules.notches;
    m.tip.value = end === 'armed' || full ? 3 : wrong < 0.4 ? 2 : leans ? 1 + smooth(0.3, 0.75, far) : 0;
    m.lamps.forEach((l, j) => { l.value = run.seatedAt === Infinity ? 0 : j < r.depth ? 4 : leans ? 1 : 0; });
    m.mark.visible = leans && run.rules.waits; m.beam.visible = leans || (push < 0.3 && !end);
    if (leans && !still && this.rng.next() < 0.1 + 0.3 * far) this.stroke(this.star.clone(), polar(run.tip(r) - 0.1, r.angle, HELD), t, 0.11, { thick: 0.6 + 0.7 * far, twigs: 1, wild: 1.2, power: 0.8 });
  }

  private stroke(a: T.Vector3, b: T.Vector3, t: number, life: number, o: Parameters<Bolt['strike']>[4]): void { (this.strokes.find((s) => !s.busy) ?? this.strokes[0]).strike(a, b, t, life, o); }
  private scatter(at: T.Vector3, n: number, hard: number): void { const { rng } = this; for (let i = 0; i < n; i++) { const a = rng.next() * 6.3, v = (1 + rng.next() * 5) * hard; this.sparks.add({ x: at.x, y: at.y, z: at.z + 0.1, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 1, vz: rng.next() * 3, life: 0.2 + rng.next() * 0.5, size: 0.8 + rng.next() * 0.6 }); } }

  /** Everything that only shows now and then. */
  showEverything(run: CoreRun): void {
    this.update(run, 0, true);
    const a = new T.Vector3(-1, 0, 1), b = new T.Vector3(1, 1, 1);
    for (const s of [...this.arcs, ...this.feelers, ...this.strokes]) s.strike(a, b, run.time, 9);
    this.shock.visible = this.target.visible = true; for (const r of this.set!.rods) r.mark.visible = r.beam.visible = true; for (const r of this.set!.rings) { r.way.visible = r.vane.visible = true; for (const g of r.gates) g.visible = true; }
    this.scatter(a, 3, 1); this.sparks.update(0.01, 0);
  }
}
