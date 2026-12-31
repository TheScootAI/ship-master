import * as T from 'three/webgpu';
import { attribute, mix, positionGeometry, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CANS, type StinkRun } from '../game/stink';
import { assemble, block, finish, patches, plate, type Kit } from './gear';
import { smooth } from './planet';

// The TX-41 Sterilizer on its rack, muzzle up, and its four canisters on a turntable. One of them stands under the hose, in front.
// When the last lid is on, the gun hops over to them, and all of it goes down the tube.

/** How far out they stand, how thick one is, and where its neck ends. */
const ORBIT = 0.365, R = 0.225, TOP = 1.02, TURNS = 0.42;
/** Where the gun stands, and how many meters a pixel of the wiki's picture is. */
const STANDS = 0.16, K = 1.9 / 1500;
/** Its rack, seen from the middle of the turntable, and when it leaves that and gets there, in seconds after the last lid. */
const RACK = { x: -0.86, z: -0.22 }, HOPS = [0.2, 0.8] as const;

const bare = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
const lathe = (steps: [number, number][], sides = 36) => bare(new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides));
type Parts = Partial<Record<keyof Kit, T.BufferGeometry[]>>;
const join = (...all: Parts[]): Parts => { const out: Parts = {}; for (const p of all) for (const [k, v] of Object.entries(p)) (out[k as keyof Kit] ??= []).push(...v!); return out; };
const moved = (p: Parts, m: T.Matrix4): Parts => { for (const v of Object.values(p)) for (const g of v!) g.applyMatrix4(m); return p; };

/** One canister, standing on its ribbed foot, valve up. In the gun it is the same one, only smaller. */
function canister(window: boolean): Parts {
  const ribs = Array.from({ length: 14 }, (_, i) => block(0, 0.065, 0.15, 0.03, 0.1, 0.03, 0.008).rotateY((i / 14) * Math.PI * 2));
  return {
    rubber: [lathe([[0, 0], [0.13, 0], [0.15, 0.02], [0.155, 0.12], [0.12, 0.13]]), ...ribs],
    dark: [lathe([[0.15, 0.115], [0.2, 0.125], [0.21, 0.14], [0.21, 0.185], [0.19, 0.2]]), lathe([[R, 0.775], [R + 0.012, 0.785], [R + 0.012, 0.85], [R - 0.02, 0.88], [0.17, 0.885]]),
      ...(window ? [-1, 1].map((s) => block(s * 0.1, 0.545, R - 0.03, 0.04, 0.43, 0.1, 0.012)).concat([0.335, 0.755].map((y) => block(0, y, R - 0.03, 0.24, 0.04, 0.1, 0.012))) : []),
      ...[0.9, 2.4, 3.9, 5.4].map((a) => block(0, 0.8, R - 0.005, 0.09, 0.09, 0.05, 0.012).rotateY(a))],
    copper: [lathe([[0.185, 0.19], [0.195, 0.2], [0.195, 0.212], [0.188, 0.222], [0.195, 0.232], [0.195, 0.244], [0.188, 0.254], [0.185, 0.26]])],
    mustard: [...[-1.45, 1.45].map((a) => bare(new T.CylinderGeometry(0.03, 0.034, 0.02, 16).rotateX(Math.PI / 2)).translate(0, 0.56, R + 0.004).rotateY(a)),
      lathe([[R + 0.001, 0.31], [R + 0.003, 0.314], [R + 0.003, 0.366], [R + 0.001, 0.37]], 44)],
    yellow: [lathe([[0.18, 0.255], [R - 0.012, 0.265], [R, 0.28], [R, 0.78]], 44)],
    steel: [lathe([[0.17, 0.88], [0.17, 0.93], [0.155, 0.945], [0.12, 0.95], [0.115, 0.965], [0.122, 0.975], [0.115, 0.985], [0.122, 0.995], [0.115, 1.005], [0.11, TOP], [0.085, TOP], [0.08, 0.96], [0, 0.95]], 30)],
  };
}

/** The gun, from the picture: along it in pixels from the butt, and down from its top. It stands on its butt, and the canister sticks out to the left. */
function sterilizer(): Parts {
  const at = (px: number, py: number) => ({ x: (85 - py) * K, y: STANDS + px * K }), flat = (points: [number, number][], thick: number, z = 0, bevel = 0.01) => plate(points.map(([x, y]) => at(x, y)), thick, z, bevel);
  const round = (steps: [number, number][], py: number, sides = 20) => lathe(steps.map(([px, r]) => [r * K, STANDS + px * K]), sides).translate(at(0, py).x, 0, 0);
  const wire = (points: [number, number][], r: number, z = 0) => bare(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(([x, y]) => { const p = at(x, y); return new T.Vector3(p.x, p.y, z); }), false, 'catmullrom', 0.15), 40, r, 8));
  const low = at(575, 441), high = at(965, 228), way = new T.Vector2(high.x - low.x, high.y - low.y), size = way.length() / 0.95;
  const inIt = new T.Matrix4().compose(new T.Vector3(low.x, low.y, 0), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.atan2(-way.x, way.y)), new T.Vector3(size, size, size));
  return join({
    rubber: [round([[0, 0], [0, 44], [18, 46], [18, 20]], 95), round(Array.from({ length: 15 }, (_, i): [number, number] => [30 + i * 13, i % 2 ? 24 : 30]), 70), flat([[498, 148], [548, 142], [628, 268], [612, 292], [572, 288]], 0.05)],
    mid: [flat([[212, 30], [336, 26], [338, 130], [272, 132], [236, 182], [204, 184], [222, 128]], 0.12), flat([[336, 110], [600, 112], [600, 130], [336, 132]], 0.07), flat([[715, 126], [868, 126], [900, 176], [768, 212]], 0.05), flat([[1005, 58], [1195, 58], [1200, 106], [1030, 108]], 0.085), wire([[20, 120], [24, 176], [60, 190], [140, 190], [215, 178]], 0.013)],
    dark: [round([[338, 0], [338, 50], [352, 50], [352, 0]], 72), round([[436, 0], [436, 48], [450, 48], [450, 0]], 72), round([[560, 0], [560, 50], [574, 50], [574, 0]], 72), round([[918, 0], [918, 54], [940, 58], [975, 58], [996, 50], [996, 0]], 82, 26), round([[606, 0], [606, 34], [900, 34], [900, 0]], 74, 22).scale(1, 1, 1.75),
      flat([[552, 352], [580, 318], [846, 196], [930, 152], [968, 156], [976, 186], [900, 232], [640, 352], [600, 400], [566, 396]], 0.085), flat([[455, 4], [555, 4], [555, 14], [455, 14]], 0.03), flat([[640, 6], [905, 6], [905, 15], [640, 15]], 0.03), round([[1455, 0], [1455, 17], [1492, 19], [1500, 13], [1500, 0]], 85, 16)],
    olive: [round([[352, 0], [352, 42], [436, 42], [436, 0]], 72), flat([[450, 16], [560, 14], [560, 112], [450, 112]], 0.125, 0, 0.016), flat([[574, 26], [604, 26], [622, 10], [905, 10], [922, 26], [922, 128], [880, 128], [880, 52], [850, 44], [640, 44], [640, 92], [820, 92], [850, 122], [655, 122], [655, 146], [618, 146], [618, 124], [574, 124]], 0.125, 0, 0.014)],
    steel: [round([[1195, 0], [1195, 13], [1456, 13], [1456, 0]], 85, 14), wire([[414, 14], [414, 128], [430, 138], [545, 142]], 0.0085, 0.075), wire([[604, 112], [770, 110], [815, 134], [930, 134], [948, 118], [948, 14], [930, 8]], 0.0085, 0.075), wire([[1186, 100], [1190, 40], [1000, 92], [1040, 148]], 0.0085, 0.03)],
  }, moved(canister(false), inIt));
}

export class Canisters {
  readonly root = new T.Group();
  private table = new T.Group();
  private gun = new T.Group();
  private rack: T.Group;
  private caps: T.Group[] = [];
  private clamp: T.Group;
  private levels = uniform(new T.Vector4());
  private now = uniform(new T.Vector4()); // which one the gas goes into
  private boil = uniform(0);
  private full = uniform(0);

  /** `x` and `z`: the middle of the tube it goes down. */
  constructor(k: Kit, private spot: T.Vector3, age: T.UniformNode<'float', number>) {
    const { root, table } = this, coat: Kit = { ...k, yellow: finish(0xd9b91c, { rough: 0.42, metal: 0.15, worn: 0.5 }), mustard: finish(0x9c5b12, { rough: 0.6, metal: 0.1, worn: 0.4 }) }, panes: T.BufferGeometry[] = [];
    root.position.set(spot.x, 0, spot.z);
    const parts: Parts[] = [{ dark: [lathe([[0, 0.05], [0.56, 0.05], [0.585, 0.035], [0.585, 0], [0, 0]], 56), lathe([[0.13, 0.05], [0.13, 0.1], [0.07, 0.13], [0, 0.13]], 24)], steel: [lathe([[0.575, 0.045], [0.6, 0.045], [0.605, 0.03], [0.605, 0.005]], 56)] }];
    for (let i = 0; i < CANS; i++) {
      const a = (i / CANS) * Math.PI * 2, m = new T.Matrix4().makeRotationY(a).multiply(new T.Matrix4().makeTranslation(0, 0.05, ORBIT));
      parts.push({ steel: [lathe([[0.17, 0], [0.2, 0], [0.2, 0.02], [0.17, 0.035]], 30).applyMatrix4(m)] }, moved(canister(true), m));
      const pane = new T.PlaneGeometry(0.165, 0.385).translate(0, 0.545, R + 0.006).applyMatrix4(m), n = pane.attributes.position.count; pane.setAttribute('whose', new T.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, j) => +(j % 4 === i)), 4)); panes.push(pane);
      const cap = assemble(coat, { steel: [lathe([[0.13, 0], [0.135, 0.01], [0.135, 0.075], [0.11, 0.095], [0, 0.1]], 30)], copper: [lathe([[0.137, 0.02], [0.145, 0.028], [0.145, 0.045], [0.137, 0.053]], 30)], dark: Array.from({ length: 6 }, (_, j) => block(0, 0.05, 0.135, 0.035, 0.07, 0.035, 0.008).rotateY((j / 6) * Math.PI * 2)).concat([block(0, 0.115, 0, 0.15, 0.04, 0.035, 0.01)]) });
      cap.position.set(Math.sin(a) * ORBIT, 0, Math.cos(a) * ORBIT); cap.visible = false; table.add(cap); this.caps.push(cap);
    }
    table.add(assemble(coat, join(...parts)));
    // The windows, all in one: each one knows whose it is.
    const glass = new T.MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0 }), q = uv(), p = positionGeometry, whose = attribute<'vec4'>('whose', 'vec4'), level = whose.dot(vec4(this.levels)), mine = whose.dot(vec4(this.now));
    const wave = q.x.mul(5).add(age.mul(6)).sin().mul(0.014).mul(this.boil.mul(mine).add(0.2)), off = q.y.mul(1.04).sub(0.02).sub(level).add(wave), inside = smoothstep(0.012, -0.012, off), line = smoothstep(0.035, 0.005, off.abs()).mul(smoothstep(0.005, 0.02, level));
    const at = vec2(q.x.mul(0.4).add(p.x), q.y.mul(0.55)), curl = patches(at.add(vec2(age.mul(0.11), age.mul(-0.35)))).mul(0.6).add(patches(at.mul(2.4).add(vec2(age.mul(-0.2), age.mul(-0.6)))).mul(0.4)), marks = smoothstep(0.02, 0.01, q.y.mul(4).fract().sub(0.5).abs().mul(0.25)).mul(smoothstep(0.66, 0.7, q.x));
    glass.colorNode = mix(vec3(0.02, 0.026, 0.024), vec3(0.2, 0.23, 0.02), inside);
    glass.emissiveNode = vec3(0.75, 0.9, 0.06).mul(inside).mul(curl.mul(1.15).add(0.25)).mul(this.full.mul(mine).mul(0.9).add(1)).add(vec3(1.6, 1.8, 0.4).mul(line)).add(vec3(0.5, 0.5, 0.42).mul(marks));
    table.add(new T.Mesh(mergeGeometries(panes)!, glass));
    this.gun.add(assemble(coat, sterilizer())); root.add(table, this.gun);
    const x = RACK.x - 0.13, z = RACK.z - 0.17;
    this.rack = assemble({ ...k, blued: finish(0x7d857f, { rough: 0.7, metal: 0.2, worn: 0.5 }) }, { blued: [block(x, 0.86, z, 0.7, 1.5, 0.04, 0.02)], dark: [block(x - 0.36, 0.84, z, 0.05, 1.66, 0.08, 0.015), block(x + 0.36, 0.84, z, 0.05, 1.66, 0.08, 0.015), block(x, 1.64, z, 0.76, 0.05, 0.08, 0.015), block(x, 0.04, z + 0.12, 0.84, 0.08, 0.42, 0.02), block(RACK.x, 0.12, RACK.z, 0.16, 0.1, 0.16, 0.015), ...[-1, 1].map((s) => block(RACK.x + s * 0.045, 1.52, z + 0.1, 0.02, 0.06, 0.2, 0.006))] });
    this.rack.position.set(spot.x, 0, spot.z);
    // What brings the last lid: a claw on a rail that comes in from the right.
    this.clamp = assemble(k, { yellow: [block(0.95, 0.15, 0, 1.6, 0.07, 0.08, 0.015)], dark: [lathe([[0.15, 0.08], [0.18, 0.08], [0.18, 0.13], [0.14, 0.13]], 28), block(0.2, 0.14, 0, 0.12, 0.13, 0.14, 0.02)] });
    root.add(this.clamp);
  }

  /** Where the hose goes in, in the room. It lifts off while the table turns. */
  neck(run: StinkRun): T.Vector3 { const s = Math.max(0, Math.min(1, (run.time - run.swappedAt) / TURNS)); return new T.Vector3(this.spot.x, TOP + 0.03 + 0.24 * Math.sin(s * Math.PI), this.spot.z + ORBIT); }
  /** The middle of the one under the hose. */
  get front(): T.Vector3 { return new T.Vector3(this.spot.x, 0.6, this.spot.z + ORBIT + R); }

  pose(run: StinkRun, sunk: number, still: boolean): void {
    const { root, table, caps, clamp } = this, t = run.time, s = (t - run.swappedAt) / TURNS, turned = s >= 1 ? 1 + (still ? 0 : 0.07 * Math.exp(-(s - 1) * 6) * Math.sin((s - 1) * 14)) : smooth(0.08, 1, s);
    root.position.y = -sunk; root.visible = sunk < 9;
    const hop = smooth(HOPS[0], HOPS[1], t - run.doneAt); this.gun.position.set(RACK.x * (1 - hop), 0.28 * Math.sin(hop * Math.PI), RACK.z * (1 - hop)); this.gun.rotation.z = -0.22 * Math.sin(hop * Math.PI);
    table.rotation.y = -(run.can - 1 + (run.can ? turned : 1)) * (Math.PI * 2 / CANS);
    table.position.x = still ? 0 : 0.005 * run.drawing * Math.sin(t * 81);
    this.levels.value.fromArray(run.cans); this.now.value.set(0, 0, 0, 0).setComponent(run.can, 1); this.boil.value = Math.min(1, run.drawing);
    this.full.value = run.brim ? (still ? 0.7 : 0.6 + 0.6 * Math.sin((t - (run.brimAt ?? t)) * 11)) : 0;
    // The full ones get theirs while the table turns. The last one is screwed on by hand.
    const near = smooth(0, 0.3, t - run.lidAt), down = smooth(0.12, 0.5, t - run.lidAt), { turns } = run.rules, since = Math.min(1, (t - run.turnedAt) / 0.12), at = run.phase === 'done' ? turns : Math.max(0, run.turned - 1 + since * +(run.turned > 0)), left = t - run.doneAt, free = smooth(0.1, 0.55, left);
    const last = t >= run.lidAt || run.phase === 'done', high = TOP + 0.02 + 0.5 * (1 - down) + 0.1 * (1 - at / turns), over = (1 - near) * 1.1;
    caps.forEach((cap, i) => {
      const a = (i / CANS) * Math.PI * 2, before = i < run.can, fall = i === run.can - 1 ? smooth(0.35, 0.95, s) : 1, mine = last && i === run.can;
      cap.visible = before && fall > 0 || mine;
      if (mine) { // on its way from the right, whichever way the table has turned
        const b = -table.rotation.y; cap.position.set(Math.sin(a) * ORBIT + Math.cos(b) * over, high, Math.cos(a) * ORBIT + Math.sin(b) * over); cap.rotation.y = a - at * Math.PI * 0.55;
      } else { cap.position.set(Math.sin(a) * ORBIT, TOP + 0.02 + 0.3 * (1 - fall), Math.cos(a) * ORBIT); cap.rotation.y = a + (1 - fall) * 4; }
    });
    clamp.visible = last && free < 1; clamp.position.set(over + free * 1.3, high + 0.25 * free, ORBIT);
  }
  /** Whether any of it is in the room. */
  show(on: boolean): void { this.root.visible = this.rack.visible = on; }
  /** Where it all goes. */
  addTo(scene: T.Scene): void { scene.add(this.root, this.rack); }
  /** Everything at once, so its shaders are made before anybody waits for them. */
  showEverything(): void { this.show(true); this.root.visible = this.clamp.visible = true; for (const c of this.caps) c.visible = true; }
}
