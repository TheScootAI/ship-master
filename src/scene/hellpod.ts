import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, mix, normalGeometry, normalWorld, positionGeometry, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Rng } from '../game/rng';
import { clock, fiery, noise, plated, sun, world } from './heavens';
import { block, join, tube, type Skin } from './pelican';
import { plates } from './plating';

/**
 * A hellpod: a round steel can, smooth all around (Scott: "They should just be smooth all around"), with a hatch on top
 * and a blunt shield in front that takes the heat. The top is the same part that you look down on when it lands.
 * Three pieces of the divers' hull are brakes. They lie flush in it all the way down and swing out only to land
 * (Scott: "When the divers pods are landing they are not deploying their brakes now").
 */

type Float = T.Node<'float'>;
type Vec3 = T.Node<'vec3'>;
const EDGE: Skin = [0.14, 0.14, 0.145, 0.6], BRASS: Skin = [0.5, 0.33, 0.03, 0.3], HOT: Skin = [1, 0.36, 0.07, 2.4];
const DARK: Skin = [0.022, 0.022, 0.025, 0.3], COAL: Skin = [0.038, 0.034, 0.031, 0.12], PLATE: Skin = [0.085, 0.086, 0.09, 0.5], PLATE2: Skin = [0.068, 0.069, 0.073, 0.45], PLATE3: Skin = [0.115, 0.117, 0.122, 0.5];

/** Turned on a lathe, along a smooth line through these places. */
const line = (at: [number, number][], steps: number) => new T.SplineCurve(at.map(([x, y]) => new T.Vector2(x, y))).getPoints(steps).map((p) => p.setX(Math.max(0, p.x)));
const round = (at: [number, number][], steps: number, around: number) => new T.LatheGeometry(line(at, steps), around);

/** A stretch of the side in a coat of its own, from one height to another. Nothing on the side stands out: joints and stripes are only paint. */
type Band = [from: number, to: number, skin: Skin];
const JOINTS: Band[] = [[-3.4, -3.36, DARK], [-2.52, -2.495, DARK], [-1.62, -1.595, DARK], [-0.42, -0.39, DARK]], STRIPE: Band[] = [[-0.76, -0.7, BRASS]];
/** Where the brakes are: from one joint of the side to the next, half as wide as this, and a thin gap around them. All in the measure of the lid. */
const BRAKES = { many: 3, low: -1.595, high: -0.42, half: 0.56, gap: 0.02, hinge: 0.9 };
/** How far a place on the side is from the middle of the nearest brake, around the pod. */
const beside = (way: number) => { const step = (Math.PI * 2) / BRAKES.many; return Math.abs(way - Math.round(way / step) * step); };
const spread = (from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
/** From the hatch down to the shield, in the measure of the lid: it is 1 from the middle to the side. The brakes are not there, drawn on it as thin lines, or left out so that they can open. */
function can(bands: Band[], brakes: 'none' | 'drawn' | 'open' = 'none'): T.BufferGeometry {
  const side = [...line([[0, -4.42], [0.2, -4.4], [0.42, -4.31], [0.62, -4.13], [0.78, -3.86], [0.9, -3.48], [0.97, -3.0], [1, -2.4]], 40), ...line([[1, -2.4], [1, -0.4]], 4).slice(1), ...line([[1, -0.4], [0.99, -0.18], [0.955, -0.02], [0.89, 0.075], [0.8, 0.11]], 14).slice(1), new T.Vector2(0.4, 0.125), new T.Vector2(0, 0.125)];
  // A corner wherever the coat changes, so that every joint is a clean line.
  for (const y of bands.flatMap(([from, to]) => [from, to])) { const i = side.findIndex((p) => p.y >= y - 1e-6), a = side[i - 1], b = side[i]; if (b.y - y > 1e-4) side.splice(i, 0, new T.Vector2(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y), y)); }
  const { many, low, high, half, gap } = BRAKES, step = (Math.PI * 2) / many, ways = brakes === 'none' ? spread(0, Math.PI * 2, 48) : [...Array.from({ length: many }, (_, k) => [...spread(k * step - half, k * step + half, 9), ...spread(k * step + half + gap, (k + 1) * step - half - gap, 6)]).flat(), many * step - half];
  const lathe = new T.LatheGeometry(side, ways.length - 1), at = lathe.attributes.position, out = lathe.attributes.normal, v = new T.Vector3(), up = new T.Vector3(0, 1, 0), whole = lathe.attributes.uv;
  for (let i = 0; i < at.count; i++) { const k = Math.round(whole.getX(i) * (ways.length - 1)), turn = ways[k] - (k / (ways.length - 1)) * Math.PI * 2; for (const q of [at, out]) { v.fromBufferAttribute(q, i).applyAxisAngle(up, turn); q.setXYZ(i, v.x, v.y, v.z); } }
  const g = lathe.toNonIndexed(), p = g.attributes.position, skin = new Float32Array(p.count * 4), kept: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, off = beside(Math.atan2(p.getX(i) + p.getX(i + 1) + p.getX(i + 2), p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2))), here = brakes !== 'none' && y > low && y < high && off < half + gap;
    const own = here && off > half ? DARK : bands.find(([from, to]) => y > from && y < to)?.[2] ?? (y < -3.4 ? COAL : y < -2.5 ? PLATE2 : y > 0.02 ? PLATE3 : PLATE);
    for (let k = i; k < i + 3; k++) { skin.set(own, k * 4); if (!(here && brakes === 'open')) kept.push(k); }
  }
  g.deleteAttribute('uv'); g.setAttribute('skin', new T.BufferAttribute(skin, 4)); g.setIndex(kept); return g.toNonIndexed();
}
/** A bent piece of the side: the places on it by how far out, which way and how high. Its front is where the ways run to the right and the heights go up. */
function sheet(skin: Skin, rows: number, cols: number, place: (across: number, up: number) => [out: number, way: number, y: number]): T.BufferGeometry {
  const at: number[] = [], index: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const [out, way, y] = place(i / cols, j / rows); at.push(Math.sin(way) * out, y, Math.cos(way) * out); if (i && j) { const c = j * (cols + 1) + i; index.push(c - cols - 2, c - cols - 1, c, c - cols - 2, c, c - 1); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.setIndex(index); g.computeVertexNormals();
  const flat = g.toNonIndexed(); flat.setAttribute('skin', new T.Float32BufferAttribute(Array.from({ length: flat.attributes.position.count }, () => skin).flat(), 4)); return flat;
}
/** One brake: a piece of the hull with its own curve, as thick as a door, and two nozzles on its inside. Shut it hangs down from its hinge, which is at 0, and its outside is flush with the pod. */
export function brake(): T.BufferGeometry {
  const { low, high, half, hinge } = BRAKES, from = low + 0.012, to = high - 0.012, thin = 0.93, mix = T.MathUtils.lerp, way = (t: number) => mix(-half, half, t);
  const coats: Band[] = [[from, -0.76, PLATE], [-0.76, -0.7, BRASS], [-0.7, to, PLATE]];
  return join([
    ...coats.map(([a, b, skin]) => sheet(skin, 1, 12, (t, u) => [1, way(t), mix(a, b, u)])), sheet(DARK, 1, 12, (t, u) => [thin, -way(t), mix(from, to, u)]),
    ...[[from, false], [to, true]].map(([y, top]) => sheet(EDGE, 1, 12, (t, u) => [top ? mix(1, thin, u) : mix(thin, 1, u), way(t), y as number])),
    ...[-1, 1].map((s) => sheet(EDGE, 1, 1, (t, u) => [s > 0 ? mix(1, thin, t) : mix(thin, 1, t), s * half, mix(from, to, u)])),
    ...[-0.26, 0.26].flatMap((x) => [tube(EDGE, 0.085, 0.3, [x, from + 0.16, 0.82], 'y', 0.07, 10), tube(HOT, 0.06, 0.02, [x, from + 0.004, 0.82], 'y', 0.06, 10), block(PLATE2, [0.05, 0.7, 0.07], [x, -0.82, 0.89], { cut: 0 })]),
  ]).translate(0, -high, -hinge);
}
/** Where a brake hangs: on this height and this far out, once for every turn. Closed it is at 0, and open it stands out nearly flat. */
export const HINGE = { y: BRAKES.high, out: BRAKES.hinge, turns: Array.from({ length: BRAKES.many }, (_, k) => (k * Math.PI * 2) / BRAKES.many), open: -1.42 };
/** The hollow that a brake leaves behind, dark, with the arm that pushes it. */
const bay = (turn: number) => {
  const { low, high, half, gap } = BRAKES, w = half + gap, deep = 0.72, mix = T.MathUtils.lerp;
  return [
    sheet(DARK, 1, 10, (t, u) => [deep, turn + mix(-w, w, t), mix(low, high, u)]), sheet(EDGE, 1, 10, (t, u) => [mix(1, deep, u), turn + mix(-w, w, t), low]), sheet(DARK, 1, 10, (t, u) => [mix(deep, 1, u), turn + mix(-w, w, t), high]),
    ...[-1, 1].map((s) => sheet(DARK, 1, 1, (t, u) => [s > 0 ? mix(deep, 1, t) : mix(1, deep, t), turn + s * w, mix(low, high, u)])),
  ];
};
/** A pod from above, where the divers never see it: a lid as smooth as the sides, with two doors that shut in the middle and a yellow line around them. 0 is about its middle. */
export const lid = (bands = STRIPE, brakes: 'none' | 'drawn' | 'open' = 'none') => join([
  can([...JOINTS, ...bands], brakes), ...(brakes === 'open' ? HINGE.turns.flatMap(bay) : []), tube(BRASS, 0.76, 0.012, [0, 0.124, 0], 'y', 0.755, 48), tube(PLATE, 0.7, 0.014, [0, 0.127, 0], 'y', 0.695, 48), tube(DARK, 0.585, 0.014, [0, 0.13, 0], 'y', 0.585, 48), tube(PLATE3, 0.56, 0.018, [0, 0.133, 0], 'y', 0.555, 48),
  block(DARK, [0.035, 0.012, 1.11], [0, 0.138, 0], { cut: 0 }), ...[-1, 1].flatMap((s) => [block(DARK, [0.1, 0.012, 0.34], [s * 0.17, 0.139, 0], { cut: 0.03 }), block(EDGE, [0.035, 0.016, 0.3], [s * 0.17, 0.141, 0], { cut: 0 }), block(BRASS, [0.1, 0.012, 0.045], [s * 0.4, 0.138, 0], { cut: 0 })]),
]);

/** The whole pod as it falls, its nose at 0 and its hatch 2.5 above. `own` is the color of a pod's call: it gets broad stripes in it. */
let whole: T.BufferGeometry | null = null;
export function podShape(own?: Skin): T.BufferGeometry {
  const make = (bands?: Band[]) => lid(bands, bands ? 'none' : 'drawn').scale(0.55, 0.55, 0.55).translate(0, 0.55 * 4.42, 0);
  if (own) return make([[-0.84, -0.53, own], [-2.44, -2.28, own], [-3.2, -3.02, own]]);
  return (whole ??= make()).clone();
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
  m.fragmentNode = plated(sun, { sunny: 1.3, size: 2.6, bump: 0, calm: 0.85, fire: glow, char: soot, ember: ember(t) });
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
