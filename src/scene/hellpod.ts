import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, mix, normalGeometry, normalWorld, positionGeometry, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Rng } from '../game/rng';
import { clock, fiery, noise, plated, sun, world } from './heavens';
import { bar, block, flat, join, tube, type P3, type Skin } from './pelican';
import { Press, plates } from './plating';

/**
 * A hellpod: a six-sided steel can with a hatch on top, three air brakes folded against its sides, and a blunt shield in
 * front that takes the heat. The top and the brakes are the same parts that you look down on when it lands.
 */

type Float = T.Node<'float'>;
type Vec3 = T.Node<'vec3'>;
const IRON: Skin = [0.055, 0.056, 0.06, 0.35], EDGE: Skin = [0.14, 0.14, 0.145, 0.6], BRASS: Skin = [0.5, 0.33, 0.03, 0.3], HOT: Skin = [1, 0.36, 0.07, 2.4];
/** A pod from above, where the divers never see it: a six-sided lid with a hatch wheel on it. 0 is its middle. */
export const lid = () => join([
  tube(IRON, 1.02, 0.7, [0, -0.35, 0], 'y', 1.08, 6), tube(EDGE, 1.1, 0.1, [0, 0.03, 0], 'y', 1.02, 6), tube(IRON, 0.9, 0.12, [0, 0.1, 0], 'y', 0.82, 6), tube(EDGE, 0.55, 0.1, [0, 0.19, 0], 'y', 0.5, 20), tube(IRON, 0.43, 0.12, [0, 0.21, 0], 'y', 0.42, 20), tube(BRASS, 0.17, 0.1, [0, 0.27, 0], 'y', 0.14, 6),
  ...[0, 1, 2].map((i) => { const a = (i * Math.PI) / 3 + 0.3; return bar(EDGE, [Math.cos(a) * 0.4, 0.29, Math.sin(a) * 0.4], [-Math.cos(a) * 0.4, 0.29, -Math.sin(a) * 0.4], 0.05); }),
  ...[0, 1, 2, 3, 4, 5].flatMap((i) => { const a = (i * Math.PI) / 3 + Math.PI / 6; return [tube(EDGE, 0.055, 0.06, [Math.sin(a) * 0.74, 0.18, Math.cos(a) * 0.74], 'y', 0.055, 6), block(BRASS, [0.2, 0.03, 0.05], [Math.sin(a) * 0.9, 0.085, Math.cos(a) * 0.9], { cut: 0, turn: [0, a, 0] })]; }),
  can(),
]);
/** One air brake, lying along +z from its hinge. */
export const flap = () => join([block(IRON, [0.62, 0.2, 1.05], [0, 0, 0.5], { front: [1.15, 1], cut: 0.05 }), block(EDGE, [0.5, 0.05, 0.8], [0, 0.12, 0.5], { cut: 0.02 }), block(IRON, [0.3, 0.3, 0.34], [0, 0.02, 0]), block(BRASS, [0.62, 0.03, 0.08], [0, 0.155, 0.78], { cut: 0 }), ...[-0.18, 0.18].flatMap((x) => [tube(EDGE, 0.1, 0.24, [x, 0.02, 1.08], 'z', 0.13, 8), tube(HOT, 0.09, 0.03, [x, 0.02, 1.2], 'z', 0.09, 8)])]);


/** Turned on a lathe, along a smooth line through these places. */
const round = (line: [number, number][], steps: number, around: number) => new T.LatheGeometry(new T.SplineCurve(line.map(([x, y]) => new T.Vector2(x, y))).getPoints(steps).map((p) => p.setX(Math.max(0, p.x))), around);
/** From under the lid down to the shield, in the measure of the lid: its corners are 1 from the middle. */
function can(): T.BufferGeometry {
  const press = new Press(new Rng(31)), PLATE: Skin = [0.085, 0.086, 0.09, 0.5], PLATE2: Skin = [0.066, 0.068, 0.072, 0.45], DARK: Skin = [0.03, 0.03, 0.033, 0.3], COAL: Skin = [0.038, 0.034, 0.031, 0.12], S = Math.PI / 3;
  for (let i = 0; i < 6; i++) { // a face between two corners
    const a = (i + 0.5) * S, n: P3 = [Math.sin(a), 0, Math.cos(a)], u: P3 = [Math.cos(a), 0, -Math.sin(a)], at = (q: number, y: number): P3 => [n[0] * q, y, n[2] * q];
    press.face(at(0.815, -1.78), u, [0, 1, 0], n).clad(0.78, 1.36, [PLATE, PLATE2, PLATE], { size: 0.5, thick: 0.035, gap: 0.03, holes: 0.16, dark: DARK });
    if (i % 2) { press.plate(-0.3, 0.34, 0.6, 0.12, 0.03, 0.062, BRASS, 0.01); press.plate(-0.3, -0.52, 0.07, 0.5, 0.03, 0.055, BRASS, 0.005); }
    press.face(at(0.735, -2.98), u, [0, 1, 0], [n[0], -0.2, n[2]]).clad(0.62, 0.62, [PLATE2, DARK, PLATE2], { size: 0.4, thick: 0.03, gap: 0.03, holes: 0.2, dark: COAL });
  }
  const shield = round([[0, -4.42], [0.2, -4.4], [0.42, -4.29], [0.62, -4.06], [0.76, -3.74], [0.81, -3.5], [0.8, -3.39]], 16, 32).toNonIndexed();
  const soft = shield.attributes.normal.clone(), cap = flat(shield, COAL); cap.setAttribute('normal', soft);
  return join([
    press.done(), cap, tube(DARK, 0.9, 0.34, [0, -0.86, 0], 'y', 0.94, 6), tube(IRON, 0.94, 1.6, [0, -1.8, 0], 'y', 0.94, 6), tube(EDGE, 1.0, 0.09, [0, -1.02, 0], 'y', 1.03, 6), tube(EDGE, 1.02, 0.14, [0, -2.58, 0], 'y', 1.0, 6), tube(IRON, 0.98, 0.06, [0, -2.5, 0], 'y', 0.98, 6),
    tube(IRON, 0.74, 0.8, [0, -3.0, 0], 'y', 0.95, 6), tube(EDGE, 0.84, 0.07, [0, -3.38, 0], 'y', 0.84, 24),
    ...Array.from({ length: 6 }, (_, i) => { const a = i * S, x = Math.sin(a), z = Math.cos(a); return [bar(PLATE, [x * 0.95, -1.0, z * 0.95], [x * 0.95, -2.5, z * 0.95], 0.1), bar(DARK, [x * 0.8, -3.36, z * 0.8], [x * 0.98, -2.64, z * 0.98], 0.07), tube(EDGE, 0.05, 0.1, [x * 0.99, -2.58, z * 0.99], 'y', 0.05, 6)]; }).flat(),
    // Three strakes that keep it nose down: deep at the back, and sharp in front.
    ...[0, 1, 2].flatMap((i) => { const a = (i * 2 * Math.PI) / 3, x = Math.sin(a), z = Math.cos(a); return [block(PLATE, [0.09, 1.0, 0.42], [x * 1.1, -2.72, z * 1.1], { turn: [0, a, 0], top: [1, 1.4], cut: 0.02 }), block(EDGE, [0.05, 1.12, 0.05], [x * 1.28, -2.74, z * 1.28], { turn: [0, a, 0], cut: 0.01 })]; }),
  ]);
}

/** The whole pod as it falls, its nose at 0 and its hatch 2.5 above, with the brakes shut. */
let whole: T.BufferGeometry | null = null;
export function podShape(): T.BufferGeometry {
  if (whole) return whole.clone();
  const brake = flap(), parts = [lid()], m = new T.Matrix4(), turn = new T.Matrix4();
  for (let k = 0; k < 3; k++) parts.push(brake.clone().applyMatrix4(m.makeRotationX(1.52).setPosition(0, -0.2, 1.12).premultiply(turn.makeRotationY(Math.PI + (k * Math.PI * 2) / 3))));
  whole = join(parts).scale(0.55, 0.55, 0.55).translate(0, 0.55 * 4.42, 0);
  return whole.clone();
}

/** What changes from pod to pod: how hot it is, how fast its fire runs, and a number of its own. */
interface Heat { heat: T.UniformNode<'float', number>; seed: number }
/** The color of hot steel and hot air: dull red, orange, yellow, white. */
const ember = (t: Float): Vec3 => vec3(t.max(0).pow(1.7).mul(3.6), t.max(0).pow(3.1).mul(2.1), t.max(0).pow(5.4).mul(1.25));

/** The steel in the fire: white hot in front, black with soot behind that, and lit from below by its own flames. */
function burning({ heat, seed }: Heat): T.MeshBasicNodeMaterial {
  const m = new T.MeshBasicNodeMaterial(), p = positionGeometry, way = p.xz.div(p.xz.length().max(0.001));
  const lick = noise(vec2(way.x.mul(0.45).add(seed), p.y.mul(0.13).add(way.y.mul(0.4)))).r.mul(0.6).add(noise(vec2(way.y.mul(1.3).add(seed), p.y.mul(0.16).add(way.x.mul(1.1)))).g.mul(0.4)), run = noise(vec2(way.x.mul(0.5).add(way.y.mul(0.3)).add(seed), p.y.mul(0.25).sub(clock.mul(1.3)))).g;
  // Whatever looks into the wind gets hot: the shield most of all, then every edge that sticks out.
  const windward = normalGeometry.y.negate().max(0), front = smoothstep(0.95, -0.1, p.y.add(lick.sub(0.5).mul(0.9))), shield = smoothstep(0.62, 0.35, p.y), cell = texture(plates, vec2(way.x.atan(way.y).mul(0.32), p.y.mul(0.55))).w;
  const t = front.mul(0.42).add(shield.mul(0.24)).add(smoothstep(0.32, 0, p.y).mul(0.24)).add(windward.mul(p.y.mul(-0.5).exp()).mul(0.36)).add(run.sub(0.5).mul(0.22)).mul(cell.mul(0.18).add(0.86)).mul(heat.mul(0.82).add(0.14)).clamp(0, 1);
  const soot = smoothstep(2.2, 0.35, p.y.add(lick.sub(0.5).mul(2.4))).mul(0.86), glow = heat.mul(p.y.mul(-0.75).exp().mul(1.5).add(0.1)).mul(run.mul(0.7).add(0.65));
  m.fragmentNode = plated(sun, { sunny: 1.3, size: 1.5, bump: 1.2, fire: glow, char: soot, ember: ember(t) });
  return m;
}

/** The air in front of it, pressed until it shines: it wraps the nose, stands off a little, and streams away past the sides. Brightest where you look along it. */
const bow = (): T.BufferGeometry => round([[0, -0.2], [0.16, -0.19], [0.32, -0.13], [0.47, 0], [0.58, 0.2], [0.7, 0.5], [0.8, 0.9], [0.87, 1.4], [0.93, 2.1], [0.98, 3], [1.02, 4.2], [1.05, 5.8]], 30, 40);
function sheath({ heat, seed }: Heat): T.MeshBasicNodeMaterial {
  const m = fiery(new T.MeshBasicNodeMaterial());
  m.fragmentNode = Fn(() => {
    const p = positionGeometry, way = p.xz.div(p.xz.length().max(0.02)), eye = cameraPosition.sub(positionWorld).normalize(), along = normalWorld.dot(eye).abs().oneMinus(), run = clock.mul(2.6);
    const s1 = noise(vec2(way.x.mul(0.8).add(seed), p.y.mul(0.05).add(way.y.mul(0.8)).sub(run))).r, s2 = noise(vec2(way.y.mul(2.2).add(seed * 2), p.y.mul(0.09).add(way.x.mul(2.2)).sub(run.mul(1.6)))).g, streak = smoothstep(0.34, 0.72, s1.mul(0.55).add(s2.mul(0.45)));
    const nose = p.y.mul(-3.2).exp().min(1.6), back = smoothstep(5.8, 0.6, p.y).pow(1.6), rim = smoothstep(1, mix(float(0.66), float(0.9), nose.min(1)), along), skin = along.pow(2.2).mul(rim).mul(1.25).add(0.025);
    const hot = vec3(2.6, 1.5, 0.75).mul(nose.mul(along.mul(rim).mul(0.95).add(0.05))), side = mix(vec3(0.95, 0.2, 0.2), vec3(1.7, 0.62, 0.14), p.y.mul(-0.75).exp()).mul(skin.mul(streak.mul(1.9).add(0.05))).mul(back);
    // Down in wet air it wears a skirt of mist instead, that comes and goes.
    const wet = smoothstep(0.5, 0.2, heat).mul(smoothstep(0.1, 0.5, p.y)).mul(smoothstep(3.4, 0.9, p.y)).mul(smoothstep(0.38, 0.7, s1.mul(0.6).add(s2.mul(0.4)))).mul(along.pow(1.3).mul(rim)).mul(0.5);
    return vec4(hot.add(side).mul(heat.max(0).pow(1.4)).mul(0.8).add(world.cloud.mul(1.6).add(0.1).mul(wet)), wet);
  })();
  return m;
}

/** The fire that runs back from it, many pods long. Across its card from -1 to 1, and up from the nose. */
function trail({ heat, seed }: Heat, long: number, wide: number): T.MeshBasicNodeMaterial {
  const m = fiery(new T.MeshBasicNodeMaterial());
  m.fragmentNode = Fn(() => {
    const x = uv().x.mul(2).sub(1).mul(wide), y = uv().y.mul(long), run = clock.mul(2.1), far = uv().y;
    const sway = noise(vec2(seed, y.mul(0.022).sub(run.mul(0.35)))).g.sub(0.5).mul(far.mul(2.4).min(1)).mul(0.9), u = x.sub(sway);
    const wake = mix(float(0.62), float(1.15), smoothstep(1.4, 7, y)).mul(far.mul(-0.5).add(1)), a = u.abs().div(wake);
    const n1 = noise(vec2(u.mul(0.19).add(seed), y.mul(0.018).sub(run.mul(0.6)))).r, n2 = noise(vec2(u.mul(0.47).add(seed * 3), y.mul(0.034).sub(run))).g, n3 = noise(vec2(u.mul(1.3), y.mul(0.07).sub(run.mul(1.5)))).r;
    const lick = n1.mul(0.4).add(n2.mul(0.35)).add(n3.mul(0.25)), body = smoothstep(1, 0.1, a.add(lick.sub(0.5).mul(1.1))), start = smoothstep(1.7, 3.1, y), fade = far.oneMinus().pow(mix(float(3.4), float(1.35), heat));
    // Right behind it the fire closes in two sheets, and further back it is one torn ribbon that cools from yellow to a dark, almost violet red.
    const sheets = smoothstep(0.5, 0, a.sub(0.72).abs().add(lick.sub(0.5).mul(0.5))).mul(y.sub(1.5).mul(-0.3).exp().min(1)), t = body.mul(smoothstep(far.mul(0.3).add(0.3), far.mul(0.16).add(0.68), lick)).mul(0.8).add(sheets.mul(0.55)).mul(fade).clamp(0, 1);
    const fire = vec3(t.pow(1.25).mul(2.6), t.pow(2.3).mul(1.5), t.pow(4).mul(0.8)).add(vec3(0.2, 0.025, 0.055).mul(body).mul(fade)), threads = smoothstep(0.62, 0.8, n2.mul(0.55).add(n3.mul(0.45))).mul(body).mul(fade.pow(0.7));
    const white = body.mul(y.mul(-0.13).exp()).mul(n1.mul(0.8).add(0.3)).mul(heat.oneMinus().pow(2)); // when it cools, it leaves steam behind
    const color = fire.mul(heat.mul(1.05).add(0.02)).add(vec3(2.6, 1.05, 0.24).mul(threads).mul(heat)).add(vec3(0.62, 0.64, 0.67).mul(white).mul(0.62));
    return vec4(color.mul(start), t.mul(0.35).mul(heat).add(white.mul(0.62)).mul(start).clamp(0, 0.9));
  })();
  return m;
}

/** What it lights up around itself. */
function aura({ heat }: Heat): T.MeshBasicNodeMaterial {
  const m = fiery(new T.MeshBasicNodeMaterial());
  m.fragmentNode = Fn(() => {
    const q = uv().sub(0.5).mul(vec2(5, 7)), nose = vec2(q.x, q.y.add(1.05).max(0).mul(0.42).add(q.y.add(1.05).min(0))).length(), edge = smoothstep(1, 0.55, uv().sub(0.5).length().mul(2));
    return vec4(vec3(1.25, 0.42, 0.1).mul(nose.mul(-2.9).exp().mul(0.62).add(nose.mul(-1.15).exp().mul(0.09))).mul(edge).mul(heat.pow(1.5)), 0);
  })();
  return m;
}

/** Bits of the shield that come off and burn up on the way back. All of them are one mesh, and the card moves them. */
function bits(seed: number, many = 44): T.BufferGeometry {
  const r = new Rng(900 + seed), at: number[] = [], own: number[] = [], index: number[] = [];
  for (let i = 0; i < many; i++) { const q = [r.next(), r.next(), r.next(), r.next()]; for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { at.push(x, y, 0); own.push(...q); } index.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.setAttribute('own', new T.Float32BufferAttribute(own, 4)); g.setIndex(index); return g;
}
function flying({ heat }: Heat): T.MeshBasicNodeMaterial {
  const m = fiery(new T.MeshBasicNodeMaterial()), q = attribute<'vec4'>('own', 'vec4'), age = clock.mul(q.x.mul(0.8).add(0.75)).add(q.y.mul(9)).fract(), side = q.z.mul(6.283).sin();
  const big = q.w.pow(5).mul(1.6).add(0.55), wobble = age.mul(q.y.mul(9).add(4)).add(q.z.mul(6)).sin().mul(0.12);
  m.positionNode = vec3(side.mul(age.mul(q.w.mul(1.5).add(0.25)).add(0.46)).add(wobble).add(positionLocal.x.mul(0.011).mul(big)), age.pow(1.25).mul(13).add(0.1).add(positionLocal.y.mul(big).mul(age.mul(0.75).add(0.16))), q.y.mul(6.283).cos().mul(0.4).add(0.35));
  const across = positionGeometry.x.abs().oneMinus().max(0), life = age.oneMinus(); // hottest at its own front end
  m.fragmentNode = vec4(ember(life.mul(0.55).add(0.42)).mul(across).mul(positionGeometry.y.oneMinus().max(0)).mul(smoothstep(0, 0.06, age)).mul(smoothstep(0, 0.35, life)).mul(heat.mul(1.5).sub(0.3).max(0)), 0);
  return m;
}

export class Comet {
  readonly group = new T.Group();
  readonly heat = uniform(1);
  readonly tail: T.Mesh;
  constructor(seed: number, geometry: T.BufferGeometry, long: number) {
    const own = { heat: this.heat, seed: seed * 0.37 };
    this.tail = new T.Mesh(new T.PlaneGeometry(3.4, long).translate(0, long / 2 + 0.2, -0.1), trail(own, long, 1.7));
    const glow = new T.Mesh(new T.PlaneGeometry(5, 7).translate(0, 0.95, 0.05), aura(own)), body = new T.Mesh(geometry, burning(own)), wrap = new T.Mesh(bow(), sheath(own)), sparks = new T.Mesh(bits(seed), flying(own));
    body.rotation.y = seed * 1.3; this.tail.renderOrder = 2; glow.renderOrder = 3; body.renderOrder = 1; wrap.renderOrder = 4; sparks.renderOrder = 5;
    this.tail.frustumCulled = glow.frustumCulled = wrap.frustumCulled = sparks.frustumCulled = false;
    this.group.add(body, this.tail, glow, wrap, sparks);
  }
}
