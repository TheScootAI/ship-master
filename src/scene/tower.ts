import * as T from 'three/webgpu';
import { Fn, attribute, color, float, mix, normalView, positionGeometry, smoothstep, time, uniform, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from '../game/parts';
import type { Mark } from '../game/wire';
import { Dial, dial } from './bolt';
import { fuse } from './fuse';
import { block, finish, patches, plate, rect, stencil, type Kit } from './gear';

// The Tesla Tower, standing up with its service hatch toward you. The board behind the hatch is at
// z 0, and x and y are the same as in the game's rules.

const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
const flat = (g: T.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
export const disc = (r: number, x = 0, y = 0, sides = 32): Point[] => Array.from({ length: sides }, (_, i) => ({ x: x + Math.cos((i / sides) * 2 * Math.PI) * r, y: y + Math.sin((i / sides) * 2 * Math.PI) * r }));
/** Round, standing up, through [radius, height] steps. */
export const post = (steps: [number, number][], sides = 36) => flat(new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides));
/** Round, pointing at you, through [radius, z] steps. */
export const knob = (steps: [number, number][], x = 0, y = 0, sides = 30) => post(steps, sides).rotateX(Math.PI / 2).translate(x, y, 0);
export function mesh(g: T.BufferGeometry | T.BufferGeometry[], m: T.Material, to: T.Object3D): T.Mesh {
  const o = new T.Mesh(Array.isArray(g) ? mergeGeometries(g)! : g, m);
  o.receiveShadow = true; o.castShadow = !/^MeshBasic/.test(m.type); // a lamp throws light, not a shadow
  to.add(o);
  return o;
}

/** The marks on the plugs and sockets, about 1 across, and what color each one is. */
export const SHAPES: Record<Mark, Point[][]> = {
  ring: [disc(0.48)],
  bolt: [P([0.12, 0.56], [-0.36, -0.08], [-0.04, -0.08], [-0.14, -0.56], [0.36, 0.1], [0.04, 0.1])],
  square: [P([-0.42, -0.42], [0.42, -0.42], [0.42, 0.42], [-0.42, 0.42])],
  triangle: [P([-0.54, -0.4], [0.54, -0.4], [0, 0.52])],
  cross: [P([-0.17, -0.5], [0.17, -0.5], [0.17, -0.17], [0.5, -0.17], [0.5, 0.17], [0.17, 0.17], [0.17, 0.5], [-0.17, 0.5], [-0.17, 0.17], [-0.5, 0.17], [-0.5, -0.17], [-0.17, -0.17])],
  bars: [-0.34, 0, 0.34].map((x) => P([x - 0.11, -0.48], [x + 0.11, -0.48], [x + 0.11, 0.48], [x - 0.11, 0.48])),
};
export const INKS: Record<Mark, number> = { ring: 0xe9e4d2, bolt: 0xf4b90c, square: 0xd8301c, triangle: 0x2fae3f, cross: 0x2c6fe0, bars: 0xd64ba4 };

/** Heights: the top of the hull, the capsule on it, and the first ring of the folded mast. */
export const TOWER = { hull: 7.95, cap: 8.5, ring: 8.72, folded: 0.24, out: 1.62, lift: 1.7, floor: -1.75, face: 0.72 };
const HATCH = { x: 3.1, low: -0.12, high: 7.42 };

export class Tower {
  readonly group = new T.Group();
  readonly tip = new T.Object3D();
  /** How brightly each ring of the mast glows, 0 to 1. */
  readonly rings: { glow: Dial; group: T.Group }[] = [];
  /** Where each cable comes out of the duct. */
  readonly grommets: T.Group[] = [];
  private head = new T.Group();
  private drum = new T.Group();
  private door = new T.Group();
  private crown = uniform(0);

  constructor(private k: Kit) {
    this.buildHull(); this.buildBoard(); this.buildTop();
    for (const g of [this.group, this.door, ...this.door.children, this.head, this.drum]) fuse(g);
  }

  /** `out` is 0 for a folded mast and 1 for one that stands. `shut` closes the hatch. `coils` is how many rings there are. */
  pose(out: number, shut: number, coils: number, crown: number): void {
    const step = TOWER.folded + (TOWER.out - TOWER.folded) * out;
    this.rings.forEach((r, i) => { r.group.visible = i < coils; r.group.position.y = TOWER.ring + TOWER.lift * out + i * step; });
    this.drum.position.y = TOWER.cap - TOWER.lift * (1 - out);
    this.head.position.y = TOWER.ring + TOWER.lift * out + (coils - 1) * step + 0.2 + 0.25 * out;
    this.door.rotation.y = -2.15 * (1 - shut);
    this.crown.value = crown;
    this.group.updateMatrixWorld(true);
  }

  private buildHull(): void {
    const { k, group } = this, shell = finish(0x4a5157, { rough: 0.55, metal: 0.35, worn: 0.8, bare: 0xb4bec2 }), dark = finish(0x23282c, { rough: 0.58, metal: 0.4, worn: 0.7 });
    const { face, hull: top, floor } = TOWER, low = floor + 0.35;
    // Six sides, as the pod has from above: this one is the widest, with the hatch cut out of it.
    const front = P([-4.15, low + 0.9], [-3.5, low], [3.5, low], [4.15, low + 0.9], [4.15, top - 0.5], [3.7, top], [-3.7, top], [-4.15, top - 0.5]);
    const hole = P([-HATCH.x, HATCH.low], [HATCH.x, HATCH.low], [HATCH.x, HATCH.high], [-HATCH.x, HATCH.high]);
    mesh(plate(front, 0.34, face - 0.17, 0.06, [hole]), shell, group);
    for (const s of [-1, 1]) {
      const side = mesh(plate(P([0, low + 0.9], [3.4, low + 1.5], [3.4, top - 0.7], [0, top - 0.5]), 0.3, -0.15, 0.04), shell, group);
      side.position.set(s * 4.15, 0, face - 0.02); side.rotation.y = s > 0 ? 1.05 : Math.PI - 1.05; side.scale.z = s;
      mesh([block(s * 4.15, (top + low) / 2, face - 0.06, 0.16, top - low - 1.5, 0.16, 0.03)], k.yellow, group);
    }
    mesh(block(0, (top + low) / 2, -1.6, 8, top - low, 1.4, 0.05), dark, group);
    // The yellow line around the hatch, and what holds it shut.
    const line = rect(0, (HATCH.low + HATCH.high) / 2, HATCH.x + 0.15, (HATCH.high - HATCH.low) / 2 + 0.15, 0.12);
    mesh(plate(line, 0.05, face + 0.02, 0.012, [rect(0, (HATCH.low + HATCH.high) / 2, HATCH.x + 0.04, (HATCH.high - HATCH.low) / 2 + 0.04, 0.05)]), k.yellow, group);
    mesh([-3.62, 3.62].flatMap((x) => [0.5, 2, 3.65, 5.3, 6.8].map((y) => knob([[0, 0.07], [0.09, 0.06], [0.1, 0], [0.1, -0.1]], x, y, 6).translate(0, 0, face))), k.steel, group);
    // Below the hatch: a yellow band, and vents.
    mesh(block(0, low + 0.62, face, 7.2, 0.18, 0.06, 0.01), k.yellow, group);
    mesh([-2.2, -1.1, 1.1, 2.2].map((x) => block(x, low + 1.12, face + 0.01, 0.8, 0.14, 0.04, 0.02)), dark, group);
    // The stand it was wheeled in on.
    mesh([block(0, floor + 0.16, 0, 10.2, 0.32, 3.6, 0.05), ...[-3.9, 3.9].map((x) => block(x, floor + 0.7, 0.4, 0.5, 1, 1.6, 0.05))], dark, group);

    // The hatch itself, swung wide open.
    const { door } = this;
    door.position.set(-HATCH.x - 0.12, 0, face + 0.1);
    const lid = new T.Group();
    lid.position.set(HATCH.x + 0.12, 0, 0);
    mesh(plate(rect(0, (HATCH.low + HATCH.high) / 2, HATCH.x + 0.1, (HATCH.high - HATCH.low) / 2 + 0.1, 0.2), 0.16, 0, 0.05), shell, lid);
    mesh(plate(rect(0, 3.9, 2.4, 2.5, 0.35), 0.06, 0.09, 0.03, [rect(0, 3.9, 2.2, 2.3, 0.3)]), k.yellow, lid);
    mesh([0.9, 1.15, 6.75, 7].map((y) => block(0, y - 0.05, 0.09, 3.6, 0.1, 0.04, 0.02)), dark, lid);
    const warn = this.sign(1.7); warn.position.set(0, 4.35, 0.13); lid.add(warn);
    const words = stencil('A/ARC-3', 2.6, 0.7, '#d8dccf'); words.position.set(0, 2.6, 0.13); lid.add(words);
    door.add(lid);
    group.add(door);
  }

  /** The yellow triangle that means high voltage. */
  private sign(size: number): T.Group {
    const g = new T.Group(), tri = (r: number) => [90, 210, 330].map((a) => ({ x: Math.cos((a * Math.PI) / 180) * r, y: Math.sin((a * Math.PI) / 180) * r }));
    mesh(plate(tri(size * 0.62), 0.02, 0, 0), this.k.black, g); mesh(plate(tri(size * 0.52), 0.02, 0.012, 0), this.k.yellow, g);
    mesh(plate(SHAPES.bolt[0].map((p) => ({ x: p.x * size * 0.42, y: p.y * size * 0.46 })), 0.02, 0.024, 0), this.k.black, g);
    return g;
  }

  private buildBoard(): void {
    const { k, group } = this, g = positionGeometry;
    // A sheet of dark enamel, ruled in squares, that has been worked on for years.
    const sheet = new T.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.15 });
    const line = (v: T.Node<'float'>, every: number, w: number) => smoothstep(w, w * 0.3, v.div(every).fract().sub(0.5).abs().sub(0.5).abs().mul(every)) as unknown as T.Node<'float'>;
    const grid = line(g.x, 0.5, 0.014).max(line(g.y, 0.5, 0.014)), smudge = patches(g.xy.mul(0.21)), dust = patches(g.xy.mul(vec2(1.3, 0.7)));
    sheet.colorNode = Fn(() => mix(vec3(0.034, 0.056, 0.066), vec3(0.055, 0.084, 0.094), smudge).mul(dust.mul(0.25).add(0.85)).add(vec3(0.055, 0.1, 0.11).mul(grid).mul(smudge.mul(0.6).add(0.3))))();
    sheet.roughnessNode = float(0.5).add(smudge.sub(0.5).mul(0.25));
    const back = mesh(new T.PlaneGeometry(6.6, 7.9), sheet, group);
    back.position.set(0, 3.65, 0); back.castShadow = false;
    // The walls of the opening.
    const wall = finish(0x2b3236, { rough: 0.6, metal: 0.4, worn: 0.6 });
    mesh([block(-3.2, 3.65, 0.3, 0.2, 7.7, 0.75, 0.02), block(3.2, 3.65, 0.3, 0.2, 7.7, 0.75, 0.02), block(0, 7.5, 0.3, 6.5, 0.2, 0.75, 0.02), block(0, -0.2, 0.3, 6.5, 0.2, 0.75, 0.02)], wall, group);
    // A frame of bus bars inside, held down by bolts: where the current goes once it is in.
    mesh([block(-2.96, 4.35, 0.05, 0.09, 5.6, 0.06, 0.012), block(2.96, 4.35, 0.05, 0.09, 5.6, 0.06, 0.012), block(0, 7.2, 0.05, 6, 0.12, 0.06, 0.012)], k.copper, group);
    mesh([...[1.75, 3.2, 4.7, 6.2].flatMap((y) => [-2.96, 2.96].map((x) => knob([[0, 0.13], [0.055, 0.12], [0.065, 0.05]], x, y, 6))), ...[-2.2, -0.75, 0.75, 2.2].map((x) => knob([[0, 0.13], [0.06, 0.12], [0.07, 0.05]], x, 7.2, 6))], k.steel, group);
    // The duct the cables come out of.
    mesh([block(0, 0.12, 0.2, 6.1, 0.42, 0.42, 0.05)], wall, group);
    for (let i = 0; i < 6; i++) { const o = new T.Group(); mesh(knob([[0.1, 0.44], [0.13, 0.5], [0.18, 0.5], [0.2, 0.46], [0.2, 0.38]], 0, 0, 22), k.rubber, o); mesh(knob([[0.12, 0.42], [0, 0.42]], 0, 0, 18), k.black, o); this.grommets.push(o); group.add(o); }
    const hazard = finish(0xffffff, { rough: 0.6, metal: 0.1, worn: 0.5 });
    hazard.colorNode = Fn(() => mix(color(0x15140f), color(0xd9a51c), smoothstep(0.46, 0.5, g.x.add(g.y).mul(1.6).fract().sub(0.5).abs().mul(2))).mul(patches(g.xy.mul(0.8)).mul(0.3).add(0.75)))();
    mesh(block(0, 0.0, 0.42, 6.1, 0.15, 0.03, 0), hazard, group);
  }

  private buildTop(): void {
    const { k, group } = this, { hull, cap } = TOWER;
    const grey = finish(0x62696d, { rough: 0.5, metal: 0.4, worn: 0.8 }), pale = finish(0xc9ccc6, { rough: 0.38, metal: 0.5, worn: 0.5 }), dark = finish(0x24292d, { rough: 0.5, metal: 0.5, worn: 0.9 });
    // The shoulders of the hull, and the capsule the mast comes out of.
    mesh([block(0, hull + 0.06, -0.6, 7.4, 0.2, 2.6, 0.05)], dark, group);
    const turret = mesh([post([[1.55, hull], [1.55, hull + 0.3], [1.42, hull + 0.42], [1.2, hull + 0.42], [1.2, 0]].map(([r, y]) => [r, y || hull]))], pale, group); turret.position.z = -0.9;
    const band = mesh([post([[1.565, hull + 0.12], [1.565, hull + 0.25]])], k.yellow, group); band.position.z = -0.9;
    const neck = mesh([post([[1.02, hull], [1.02, cap - 0.05], [0.9, cap + 0.05], [0, cap + 0.05]])], dark, group); neck.position.z = -0.9;
    // Three armored petals with yellow edges fold out around it.
    const petal = P([-1.15, 0], [0.8, 0], [1.15, 0.9], [1.15, 2.1], [0.55, 2.75], [-0.35, 2.75], [-1.15, 1.2]), edge = (s: number) => petal.map((p) => ({ x: p.x * s, y: p.y }));
    for (const [x, z, turn, s] of [[-2.75, -0.5, 0.42, -1], [2.75, -0.5, -0.42, 1]] as const) {
      const leaf = new T.Group();
      leaf.position.set(x, hull + 0.05, z); leaf.rotation.set(0, turn, -s * 0.24);
      const o = s < 0 ? edge(-1).reverse() : edge(1);
      mesh(plate(o, 0.3, 0, 0.07), grey, leaf);
      mesh(plate(o, 0.12, -0.02, 0.02).scale(1.07, 1.022, 1), k.yellow, leaf);
      mesh(plate(o.map((p) => ({ x: p.x * 0.55, y: 0.42 + p.y * 0.62 })), 0.06, 0.16, 0.02), dark, leaf);
      mesh([0.75, 0.95, 1.15].map((y) => block(0, y, 0.2, 0.6, 0.07, 0.03, 0.01)), grey, leaf);
      group.add(leaf);
    }
    const rear = new T.Group(), back = P([-1.25, 0], [1.25, 0], [1.25, 1.5], [0.75, 2.7], [-0.75, 2.7], [-1.25, 1.5]);
    rear.position.set(0, hull, -2.6);
    mesh(plate(back, 0.3, 0, 0.07), grey, rear);
    mesh(plate(back, 0.12, 0, 0.02).scale(1.05, 1.022, 1), k.yellow, rear);
    group.add(rear);

    // The drum that lifts the mast out of the hull, in two stages.
    const { drum } = this;
    drum.position.z = -0.9;
    mesh(post([[0.86, -0.2], [0.86, 0.8], [0.8, 0.88], [0, 0.88]]), dark, drum);
    mesh(Array.from({ length: 10 }, (_, i) => flat(block(0, 0.42, 0.86, 0.16, 0.6, 0.06, 0.02).rotateY((i / 10) * Math.PI * 2))), grey, drum);
    mesh(post([[0.88, 0.76], [0.88, 0.85]]), k.yellow, drum);
    mesh(post([[0.62, 0.8], [0.62, 1.5], [0.68, 1.52], [0.68, 1.64], [0.55, 1.72], [0, 1.72]]), pale, drum);
    group.add(drum);

    // The mast: rings that stack up, each on a rod full of thorns.
    const thorns = Array.from({ length: 5 }, (_, i) => [0, 1, 2, 3].map((a) => flat(new T.ConeGeometry(0.055, 0.6, 5).translate(0, 0.3, 0).rotateZ(-0.95).translate(0.07, 0, 0).rotateY((a * Math.PI) / 2 + (i % 2) * 0.78).translate(0, -0.3 - i * 0.27, 0)))).flat();
    const rod = mergeGeometries([post([[0.13, 0], [0.13, -TOWER.out]], 12), ...thorns])!, collar = post([[0.15, -0.09], [0.54, -0.07], [0.54, 0.07], [0.15, 0.09]], 28), wound = mergeGeometries([-0.05, 0, 0.05].map((y) => flat(new T.TorusGeometry(0.58, 0.036, 8, 40).rotateX(Math.PI / 2).translate(0, y, 0))))!;
    const coil = finish(0xc8693a, { rough: 0.3, metal: 1, worn: 0.2, bare: 0xffc09a });
    coil.emissiveNode = vec3(0.3, 1.5, 3.6).mul(dial('glow')).mul(time.mul(31).sin().mul(0.08).add(1));
    for (let i = 0; i < 6; i++) {
      const g = new T.Group(), own = wound.clone(), glow = new Dial(own, 'glow');
      g.position.z = -0.9;
      mesh(rod, k.steel, g); mesh(collar, dark, g); mesh(own, coil, g);
      this.rings.push({ glow, group: g });
      group.add(g);
    }
    const { head } = this, lamp = finish(0xd9d9d2, { rough: 0.3, metal: 0.7, worn: 0.2 });
    lamp.emissiveNode = vec3(0.9, 2.6, 4.6).mul(this.crown);
    head.position.z = -0.9;
    mesh(post([[0.09, -0.5], [0.09, 0.1], [0.2, 0.14], [0.2, 0.5], [0.13, 0.56], [0, 0.56]], 18), k.steel, head);
    mesh(flat(new T.SphereGeometry(0.21, 24, 16).translate(0, 0.72, 0)), lamp, head);
    mesh(Array.from({ length: 6 }, (_, i) => flat(new T.ConeGeometry(0.035, 0.5, 5).translate(0, 0.25, 0).rotateZ(-1).translate(0.14, 0.52, 0).rotateY((i * Math.PI) / 3))), k.steel, head);
    this.tip.position.set(0, 0.72, 0);
    head.add(this.tip);
    group.add(head);
  }
}

/** Made once and shared: every material of its own costs time to build. */
const shared = new Map<string, ReturnType<typeof finish>>();
const once = (key: string, make: () => ReturnType<typeof finish>) => { let m = shared.get(key); if (!m) { m = make(); shared.set(key, m); } return m; };
const china = () => once('china', () => finish(0xd9d6c8, { rough: 0.22, metal: 0, worn: 0 })), cream = () => once('cream', () => finish(0xf3efe2, { rough: 0.5, metal: 0, worn: 0.1 }));
const enamel = (mark: Mark) => once(mark, () => finish(INKS[mark], { rough: 0.4, metal: 0.05, worn: 0.22, glow: 0.1 }));

/** What a cable is made of: rubber in the color of its plug, and light that runs along it once it is live. */
function jacket(): T.MeshStandardNodeMaterial {
  const m = new T.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0, side: T.DoubleSide }), far = dial('far'), ink = attribute('tint', 'vec3') as unknown as T.Node<'vec3'>;
  const round = normalView.z.max(0).pow(1.4).mul(0.8).add(0.2), band = smoothstep(0.05, 0.04, far.div(0.62).fract().sub(0.5).abs()), rush = far.mul(2.3).sub(time.mul(9)).sin().mul(0.5).add(0.5).pow(5);
  m.colorNode = Fn(() => mix(ink, ink.mul(0.12), band.mul(0.85)))();
  m.emissiveNode = Fn(() => mix(ink.mul(0.06), mix(ink.mul(0.62), vec3(0.1, 0.55, 1.2), rush.mul(0.85).add(0.08)).mul(round).add(vec3(0.5, 1.6, 2.8).mul(rush).mul(round.pow(2.2))), dial('live')))();
  return m;
}

const AROUND = 8;
/** A cable: a tube that is laid anew whenever its plug moves. */
export class Cable {
  readonly mesh: T.Mesh;
  readonly live: Dial;
  private tint: T.BufferAttribute;
  private at: T.BufferAttribute; private out: T.BufferAttribute; private far: T.BufferAttribute;
  constructor(readonly rings = 64, private r = 0.088) {
    const g = new T.BufferGeometry(), n = rings * (AROUND + 1), index: number[] = [];
    g.setAttribute('position', this.at = new T.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('normal', this.out = new T.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('far', this.far = new T.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('tint', this.tint = new T.BufferAttribute(new Float32Array(n * 3), 3));
    this.live = new Dial(g, 'live');
    for (let i = 1; i < rings; i++) for (let k = 0; k < AROUND; k++) { const a = (i - 1) * (AROUND + 1) + k, b = a + AROUND + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
    g.setIndex(index);
    this.mesh = new T.Mesh(g, once('cable', jacket));
    this.mesh.castShadow = true; // but it takes none: its own would fall on it
    this.mesh.frustumCulled = false;
  }
  set ink(hex: number) { const c = new T.Color(hex); for (let i = 0; i < this.tint.count; i++) this.tint.setXYZ(i, c.r, c.g, c.b); this.tint.needsUpdate = true; }
  lay(p: T.Vector3[]): void {
    const { at, out, far, rings, r } = this, along = new T.Vector3(), side = new T.Vector3(), up = new T.Vector3(), Z = new T.Vector3(0, 0, 1);
    let l = 0;
    for (let i = 0; i < rings; i++) {
      along.subVectors(p[Math.min(rings - 1, i + 1)], p[Math.max(0, i - 1)]);
      if (along.lengthSq() < 1e-9) along.set(0, 1, 0);
      along.normalize(); side.crossVectors(along, Z);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize(); up.crossVectors(side, along);
      if (i) l += p[i].distanceTo(p[i - 1]);
      for (let k = 0; k <= AROUND; k++) {
        const a = (k / AROUND) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = i * (AROUND + 1) + k, x = side.x * c + up.x * s, y = side.y * c + up.y * s, z = side.z * c + up.z * s;
        out.setXYZ(n, x, y, z); at.setXYZ(n, p[i].x + x * r, p[i].y + y * r, p[i].z + z * r); far.setX(n, l);
      }
    }
    at.needsUpdate = out.needsUpdate = far.needsUpdate = true;
  }
}

/** A plug seen from behind: a round cap with its mark, and the cable leaving at the side. */
export function plug(mark: Mark, k: Kit): { group: T.Group; sleeve: T.Group } {
  const group = new T.Group(), sleeve = new T.Group(), ink = enamel(mark);
  mesh(knob([[0, 0.2], [0.27, 0.2], [0.34, 0.15], [0.35, 0.02], [0.33, -0.04], [0, -0.04]]), ink, group);
  mesh([...Array.from({ length: 14 }, (_, i) => block(0.345, 0, 0.06, 0.05, 0.055, 0.15, 0.012).rotateZ((i / 14) * Math.PI * 2))], ink, group);
  mesh(knob([[0.28, -0.03], [0.28, -0.14], [0.2, -0.17], [0, -0.17]]), k.black, group);
  mesh(knob([[0.13, -0.15], [0.13, -0.42], [0.09, -0.48], [0, -0.48]], 0, 0, 14), k.brass, group);
  mesh(SHAPES[mark].map((o) => plate(o.map((p) => ({ x: p.x * 0.43, y: p.y * 0.43 })), 0.05, 0.205, 0.012)), mark === 'ring' || mark === 'bolt' ? k.black : cream(), group);
  if (mark === 'ring') mesh(knob([[0, 0.24], [0.11, 0.24], [0.11, 0.2]]), ink, group);
  mesh([knobAlong([[0.13, 0.28], [0.13, 0.42], [0.115, 0.44], [0.125, 0.47], [0.11, 0.5], [0.118, 0.53], [0.1, 0.57], [0.09, 0.62]])], k.rubber, sleeve);
  group.add(sleeve); fuse(group);
  return { group, sleeve };
}
const knobAlong = (steps: [number, number][]) => flat(new T.LatheGeometry(steps.map(([r, x]) => new T.Vector2(r, x)), 14).rotateZ(-Math.PI / 2));

/** The number tags: yellow until the wire is in, and pale blue once it is live. */
export const TAG = {
  wait: new T.MeshStandardMaterial({ color: 0xf0b90d, roughness: 0.5, emissive: 0xf0b90d, emissiveIntensity: 0.32 }),
  live: new T.MeshStandardMaterial({ color: 0x9fd6ff, roughness: 0.5, emissive: 0x2f9dff, emissiveIntensity: 1.1 }),
};

/** A socket: porcelain, a ring of its color, and a hole in the shape of its mark. Its number is on a tag above it. */
export function socket(mark: Mark, order: number, k: Kit): { group: T.Group; tag: T.Mesh } {
  const group = new T.Group(), ink = enamel(mark), shape = SHAPES[mark], s = 0.44;
  mesh(knob([[0.31, 0.16], [0.35, 0.18], [0.45, 0.16], [0.46, 0.1], [0.5, 0.09], [0.54, 0.05], [0.55, 0]], 0, 0, 40), china(), group);
  mesh(knob([[0.325, 0.183], [0.33, 0.2], [0.43, 0.185], [0.44, 0.165]], 0, 0, 40), ink, group);
  mesh(knob([[0.32, 0.17], [0.32, 0.08], [0, 0.08]], 0, 0, 40), k.black, group);
  mesh(shape.map((o) => plate(o.map((p) => ({ x: p.x * s, y: p.y * s })), 0.03, 0.09, 0)), ink, group);
  mesh(shape.map((o) => plate(o.map((p) => ({ x: p.x * s * 0.62, y: p.y * s * 0.62 })), 0.03, 0.1, 0)), k.black, group);
  const tag = mesh([plate(rect(0, 0.79, 0.25, 0.22, 0.05), 0.08, 0.26, 0.015)], TAG.wait, group);
  mesh([block(0, 0.6, 0.13, 0.12, 0.16, 0.24, 0.01)], k.steel, group);
  const n = stencil(String(order + 1), 0.4, 0.42, '#14110a', 800);
  n.position.set(0, 0.79, 0.31);
  group.add(n); fuse(group);
  return { group, tag };
}

/** One post of a spark gap: a brass ball on a porcelain foot. */
export function electrode(k: Kit): { group: T.Group; charge: Dial; warn: Dial } {
  const group = new T.Group(), g = flat(new T.SphereGeometry(0.145, 22, 16).translate(0, 0, 0.36)), charge = new Dial(g, 'charge'), warn = new Dial(g, 'warn');
  const ball = once('ball', () => {
    const m = finish(0xd9a03c, { rough: 0.24, metal: 1, worn: 0.2, bare: 0xffe2a0 });
    m.emissiveNode = vec3(0.35, 1.3, 2.6).mul(dial('charge')).add(vec3(3.2, 0.85, 0.05).mul(dial('warn')));
    return m;
  });
  mesh(knob([[0.12, 0.3], [0.17, 0.27], [0.13, 0.24], [0.2, 0.2], [0.15, 0.17], [0.23, 0.12], [0.18, 0.09], [0.25, 0.04], [0.25, 0]], 0, 0, 26), china(), group);
  mesh(g, ball, group);
  mesh(plate(disc(0.33), 0.03, 0.015, 0.008), k.steel, group);
  fuse(group);
  return { group, charge, warn };
}

export const HOME_Z = 0.3, SEAT_Z = 0.34, HELD_Z = 1.05;
