import * as T from 'three/webgpu';
import { Break, Fn, If, Loop, dFdx, dFdy, cross, float, getViewPosition, mix, normalView, positionView, positionWorld, rtt, screenCoordinate, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { patches } from './gear';
import hangarLight from '../light/hangar.bin?inline';

// What makes things look like they are in the same room: the light of that room in everything shiny, and a soft shadow where two things meet.

let lamps: T.DataTexture | null = null;
/** What shows in shiny metal: a dark hangar with rows of lamps, far brighter than white (tools/bake-light.mjs). One for all places, or each would keep 6 MB of its own. */
export function reflections(): T.Texture {
  if (lamps) return lamps;
  const raw = atob(hangarLight.slice(hangarLight.indexOf(',') + 1)), W = 256, H = 128, half = new Uint16Array(W * H * 4), one = T.DataUtils.toHalfFloat(1), step = Uint16Array.from({ length: 256 }, (_, v) => T.DataUtils.toHalfFloat((v / 255) ** 4 * 24));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const from = (y * W + x) * 3, to = ((H - 1 - y) * W + x) * 4; for (let c = 0; c < 3; c++) half[to + c] = step[raw.charCodeAt(from + c)]; half[to + 3] = one; }
  lamps = new T.DataTexture(half, W, H, T.RGBAFormat, T.HalfFloatType);
  lamps.mapping = T.EquirectangularReflectionMapping; lamps.colorSpace = T.LinearSRGBColorSpace; lamps.minFilter = lamps.magFilter = T.LinearFilter; lamps.generateMipmaps = false; lamps.needsUpdate = true;
  return lamps;
}

type Float = T.Node<'float'>;
type Flat = { level(n: number): T.Node<'vec4'> }; // a look at a picture that says which size it wants, as it must inside an If
/** A normal that leans with a pattern of highs and lows, `deep` meters of them. Only for patterns that are read from a picture anyway. */
export const embossed = (high: Float, deep: Float | number): T.Node<'vec3'> => Fn(() => {
  const n = normalView, px = dFdx(positionView), py = dFdy(positionView), k = smoothstep(0.016, 0.004, px.length().max(py.length())).mul(deep), hx = dFdx(high).mul(k), hy = dFdy(high).mul(k); // from far away it would only glitter
  const a = cross(py, n), b = cross(n, px), d = px.dot(a);
  return n.mul(d.abs()).sub(a.mul(hx).add(b.mul(hy)).mul(d.sign())).normalize();
})() as unknown as T.Node<'vec3'>;

/** 1 with contact shadows, 0 without. A phone that cannot keep up does without them first. */
export const contacts = uniform(1);

/**
 * How open each dot of the picture is, 0 to 1: dark in corners and where things stand on something. Worked out from the depth of the
 * picture alone, at half its size. `reach` is how far a thing darkens what is next to it, in meters. Gives two pictures: as it was worked out, and made even, which is the one to use.
 */
export function openness(depth: T.TextureNode, camera: T.PerspectiveCamera, reach = 0.8): (T.Node & { setSize(w: number, h: number): void })[] {
  const back = uniform(camera.projectionMatrixInverse), lens = uniform(new T.Vector2()).onRenderUpdate(() => new T.Vector2(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5])), TAPS = 10, r2 = reach * reach;
  const work = Fn(() => {
    const size = vec2(depth.size(0 as never) as never), dot = vec2(2, 2).div(size);
    // The middle of a dot at half the size is the corner between four dots of the picture. Which of them that is may not be left to rounding, or it changes from row to row.
    const at = screenCoordinate.xy.floor().mul(2).add(0.5).div(size).toVar();
    // Each depth belongs to the middle of its own dot. Taken for a place beside that, a floor seen at a slant would lie in stripes.
    const spot = (seen: T.Node<'vec2'>): T.Node<'vec3'> => { const mid = seen.mul(size).floor().add(0.5).div(size).toVar(); return getViewPosition(mid, depth.sample(mid).r as never, back) as unknown as T.Node<'vec3'>; }, p = spot(at).toVar();
    // The nearer neighbor on each side, or edges would get normals of neither side.
    const l = spot(at.sub(vec2(dot.x, 0))), r = spot(at.add(vec2(dot.x, 0))), u = spot(at.sub(vec2(0, dot.y))), d = spot(at.add(vec2(0, dot.y)));
    const px = r.z.sub(p.z).abs().lessThan(p.z.sub(l.z).abs()).select(r.sub(p), p.sub(l)), py = d.z.sub(p.z).abs().lessThan(p.z.sub(u.z).abs()).select(d.sub(p), p.sub(u));
    const n = cross(px, py).normalize().toVar(); n.assign(n.mul(n.dot(p).sign().negate())); // always toward the camera
    const far = p.z.negate(), wide = lens.mul(reach / 2).div(far).min(0.16), cell = screenCoordinate.xy.floor().mod(4), nth = cell.x.mul(4).add(cell.y.mul(5)).mod(16), turn = nth.mul(6.2832 / 16), out = nth.mul(7).add(3).mod(16).add(0.5).div(16).sub(0.5); // sixteen turns, four by four, and every one of them looks a little nearer or farther: the same rings for all draw ripples along straight edges
    let sum: Float = float(0);
    for (let i = 0; i < TAPS; i++) {
      const k = out.add(i + 0.6).div(TAPS), a = turn.add(i * 2.39996), q = spot(at.add(vec2(a.cos(), a.sin()).mul(k).mul(wide))).sub(p), qq = q.dot(q), up = q.dot(n).sub(far.mul(0.0022).add(0.004));
      sum = sum.add(float(r2).sub(qq).max(0).div(r2).mul(up.max(0)).div(qq.add(r2 * 0.02).sqrt()));
    }
    return vec4(float(1).sub(sum.mul(4.6 / TAPS)).clamp(0, 1), 0, 0, 1);
  })();
  const half = (what: T.Node) => rtt(what as never, null as never, null as never, { type: T.UnsignedByteType, format: T.RedFormat, depthBuffer: false, resolutionScale: 0.5 } as never), raw = half(work as never);
  // One look at a whole square of turns is not enough beside an edge: a fine grid stays, like static. Two squares, one after the other, leave nothing of it. This is the first, and `grounded` takes the second.
  const even = Fn(() => { const map = raw as unknown as T.TextureNode, dot = vec2(1).div(vec2(map.size(0 as never) as never)), at = screenCoordinate.xy.floor().add(1).mul(dot); return vec4(square(map, at, dot), 0, 0, 1); })();
  return [raw, half(even as never)] as never;
}

/** The mean of four by four dots around the corner between them. The turns repeat every four dots, and four looks, each right between four dots, take in one whole square of them. */
const square = (map: T.TextureNode, at: T.Node<'vec2'>, dot: T.Node<'vec2'>): Float => map.sample(at.add(dot.mul(vec2(-1, -1)))).r.add(map.sample(at.add(dot.mul(vec2(1, -1)))).r).add(map.sample(at.add(dot.mul(vec2(-1, 1)))).r).add(map.sample(at.add(dot.mul(vec2(1, 1)))).r).mul(0.25);

/** The picture with its corners darkened. What shines by itself keeps its light. */
export const grounded = (picture: T.Node<'vec3'>, open: T.Node): T.Node<'vec3'> => {
  const map = open as unknown as T.TextureNode, size = vec2(map.size(0 as never) as never), dot = vec2(1).div(size), at = uv().mul(size).floor().div(size); // half a dot back, which the first square went ahead
  const seen = square(map, at, dot);
  const bright = smoothstep(0.7, 1.8, picture.r.max(picture.g).max(picture.b)), dark = mix(seen, float(1), bright.max(contacts.oneMinus()));
  return picture.mul(vec3(dark.pow(1.12), dark.pow(1.2), dark.pow(1.24)));
};

/** 1 with polished floors, 0 without. The very first thing a phone that cannot keep up does without. */
export const polish = uniform(1);

/**
 * What a polished floor shows of the room above it: the lamps, the walls, and whoever stands there. Followed in the finished picture itself, ray by
 * ray, and only for the dots that lie on the floor, `level` meters up. What is not in the picture is not in the floor either, so it fades out toward
 * the edges. At half the size, and a little soft. It has to hold still while the camera moves: see docs/how-it-works.md. `lay` puts it in a picture.
 */
export function mirrored(picture: T.TextureNode, depth: T.TextureNode, camera: T.PerspectiveCamera, level = 0) {
  const STEPS = 18, FINER = 6, LONG = 9, v = () => new T.Vector3(), turned = (x: number, y: number, z: number) => { const o = v(); return uniform(o).onRenderUpdate(() => o.set(x, y, z).transformDirection(camera.matrixWorldInverse)); };
  const lens = uniform(camera.projectionMatrix), back = uniform(camera.projectionMatrixInverse), home = uniform(camera.matrixWorld), up = turned(0, 1, 0);
  const eye = v(), high = uniform(0).onRenderUpdate(() => eye.setFromMatrixPosition(camera.matrixWorld).y - level);
  const size = vec2(depth.size(0 as never) as never);
  const spot = (seen: T.Node<'vec2'>): T.Node<'vec3'> => { const mid = seen.mul(size).floor().add(0.5).div(size); return getViewPosition(mid, (depth.sample(mid) as unknown as Flat).level(0).r as never, back) as unknown as T.Node<'vec3'>; };
  /** How much a dot belongs to the floor. */
  const lies = (p: T.Node<'vec3'>): Float => smoothstep(0.05, 0.02, p.dot(up).add(high).abs().sub(p.z.abs().mul(0.002))) as never;
  const work = Fn(() => {
    const at = screenCoordinate.xy.floor().mul(2).add(0.5).div(size).toVar(), p = spot(at).toVar(), floor = lies(p).toVar(), seen = vec4(0, 0, 0, floor).toVar();
    If(floor.greaterThan(0.01).and(polish.greaterThan(0)), () => {
      const way = p.normalize().reflect(up).toVar();
      // Where the look ends: after LONG meters, or just before it comes back to the camera. `far` is how much of that is on the screen.
      const long = way.z.greaterThan(0.001).select(p.z.negate().sub(0.1).div(way.z.max(0.001)), LONG).min(LONG).toVar();
      const page = (q: T.Node<'vec3'>) => { const c = lens.mul(vec4(q, 1)); return vec2(c.x.div(c.w).mul(0.5).add(0.5), c.y.div(c.w).mul(-0.5).add(0.5)); };
      const from = page(p).toVar(), path = page(p.add(way.mul(long))).sub(from).toVar();
      const room = (a: Float, d: Float): Float => d.greaterThan(1e-5).select(a.oneMinus().div(d.max(1e-5)), d.lessThan(-1e-5).select(a.div(d.negate().max(1e-5)), 1)) as never;
      const far = room(from.x as never, path.x as never).min(room(from.y as never, path.y as never)).min(1).toVar();
      /** How deep the look is behind what is in the picture, `k` of the way: in even steps over the screen, so nothing is skipped far away. */
      const meters = (k: Float) => { const near = p.z.negate(), end = p.z.add(way.z.mul(long)).negate(); return k.mul(near).div(k.oneMinus().mul(end).add(k.mul(near))).mul(long); };
      const deep = (k: Float) => { const t = meters(k); return spot(from.add(path.mul(k))).z.sub(p.z.add(way.z.mul(t))); };
      /** Just behind what the picture shows there. Far behind it means only that something nearer stands in the way. */
      const behind = (k: Float, most: Float) => { const d = deep(k); return d.greaterThan(0).and(d.lessThan(most)); };
      const before = float(0).toVar(), open = float(1).toVar(), was = float(0).toVar(), hit = float(-1).toVar();
      Loop({ start: 0, end: STEPS, type: 'int', condition: '<' } as never, ({ i }: { i: T.Node<'int'> }) => {
        const k = float(i).add(1).div(STEPS).mul(far).toVar(), d = deep(k as never).toVar(), near = meters(k as never).sub(meters(before as never)).mul(way.z.abs().add(0.35)).max(0.5).toVar();
        // Out in the open, the first thing it goes behind counts. Coming out from behind something nearer, only what is close to it.
        const now = d.greaterThan(0).and(d.lessThan(near)).toVar(), most = open.greaterThan(0.5).select(1e4, near).toVar();
        If(d.greaterThan(0).and(open.greaterThan(0.5).or(now.and(was.lessThan(0.5)))), () => {
          // It went in during this step. Find the place, always the same one, however the steps fall: else the reflection swims when the camera moves.
          const a = before.toVar(), b = k.toVar();
          for (let n = 0; n < FINER; n++) { const mid = a.add(b).mul(0.5).toVar(), in_ = behind(mid as never, most as never).toVar(); b.assign(in_.select(mid, b)); a.assign(in_.select(a, mid)); }
          If(deep(b as never).lessThan(meters(b as never).mul(0.02).add(0.08)), () => { hit.assign(b); Break(); });
        });
        was.assign(now.select(1, 0)); open.assign(d.greaterThan(0).select(0, 1)); before.assign(k);
      });
      If(hit.greaterThan(0), () => {
        const on = from.add(path.mul(hit)), edge = smoothstep(0, 0.09, on.x).mul(smoothstep(1, 0.91, on.x)).mul(smoothstep(0, 0.12, on.y)).mul(smoothstep(LONG, LONG * 0.45, meters(hit as never)));
        seen.assign(vec4((picture.sample(on) as unknown as Flat).level(0).rgb.min(vec3(5)).mul(edge).mul(floor), floor));
      });
    });
    return seen;
  })();
  const half = (what: T.Node) => rtt(what as never, null as never, null as never, { type: T.HalfFloatType, depthBuffer: false, resolutionScale: 0.5 } as never) as unknown as T.TextureNode;
  // Every ray goes straight, and the softness comes from two rounds of blur. Rays thrown about by chance crawl when the camera moves.
  const around = (map: T.TextureNode, at: T.Node<'vec2'>, wide: number) => { const dot = vec2(1).div(vec2(map.size(0 as never) as never)), look = (x: number, y: number) => map.sample(at.add(dot.mul(vec2(x * wide, y * wide)))); return look(-1.5, -0.5).add(look(-1.5, 1.5)).add(look(-0.5, -1.5)).add(look(-0.5, 0.5)).add(look(0.5, -0.5)).add(look(0.5, 1.5)).add(look(1.5, -1.5)).add(look(1.5, 0.5)); };
  const raw = half(work as never), map = half(Fn(() => around(raw, screenCoordinate.xy.floor().add(0.5).div(vec2(raw.size(0 as never) as never)), 1).mul(0.125))() as never);
  const lay = (to: T.Node<'vec3'>, gloss: number): T.Node<'vec3'> => {
    const all = around(map, uv(), 2);
    const p = spot(uv()), flat = p.normalize().dot(up).abs(), sheen = flat.oneMinus().pow(4).mul(0.6).add(0.16);
    const w = home.mul(vec4(p, 1)).xz, worn = patches(w.mul(0.23)).mul(0.12).add(0.66);
    return to.add(all.rgb.div(all.a.max(0.2)).mul(lies(p)).mul(sheen).mul(worn).mul(gloss).mul(polish));
  };
  return { maps: [raw, map], lay };
}

/** The film for everything on board: deeper shadows that lean to blue, lamps that lean to gold, and a little more color in between. */
export const graded = (picture: T.Node<'vec3'>): T.Node<'vec3'> => {
  const p = picture.max(0), light = p.dot(vec3(0.25, 0.65, 0.1)).max(1e-5), k = light.div(0.2).pow(0.24).min(1.18), tone = smoothstep(0.02, 0.5, light); // around a middle gray that stays where it is
  return mix(vec3(light), p, 1.1).max(0).mul(k).mul(mix(vec3(0.93, 1, 1.12), vec3(1.035, 1.005, 0.95), tone));
};

/**
 * Breaks up the main lamp of a room, as if it hung above rafters and pipes: bright pools with soft bands of half light between them.
 * A lamp that follows somebody along x (`userData.runs`) has its rafters stay where they are.
 * An even lamp makes a room look like a drawing of one. The bands lie across the way the light falls, so they bend over whatever they meet.
 */
export function rafters(lamp: T.DirectionalLight): void {
  const across = new T.Vector3(), up = new T.Vector3(), way = new T.Vector3(), mid = new T.Vector3(), view = lamp.shadow.camera, span = Math.min(view.right - view.left, view.top - view.bottom), light = new T.Color();
  const look = () => { mid.setFromMatrixPosition(lamp.target.matrixWorld); way.setFromMatrixPosition(lamp.matrixWorld).sub(mid).normalize(); if (lamp.userData.runs) mid.x = 0; across.set(0, 1, 0).cross(way); if (across.lengthSq() < 0.01) across.set(1, 0, 0); across.normalize(); up.crossVectors(way, across); };
  const color = uniform(light).onFrameUpdate(() => { look(); return light.copy(lamp.color).multiplyScalar(lamp.intensity); }), a = uniform(across), b = uniform(up), c = uniform(mid);
  const at = positionWorld.sub(c), x = at.dot(a).div(span), y = at.dot(b).div(span);
  const band = (v: Float, every: number, wide: number, soft: number) => smoothstep(wide, wide + soft, v.mul(every).fract().sub(0.5).abs());
  const lean = x.add(y.mul(0.32)), beams = band(lean.add(0.13), 3.1, 0.05, 0.16).mul(0.5).add(0.5), cross = band(y.sub(x.mul(0.1)).add(0.21), 1.7, 0.03, 0.12).mul(0.35).add(0.65), pool = x.mul(5.1).sin().mul(y.mul(4.3).add(1).sin()).mul(0.16).add(0.98);
  (lamp as unknown as { colorNode: T.Node }).colorNode = color.mul(beams.mul(cross).mul(pool).mul(1.22) as never) as never;
}
