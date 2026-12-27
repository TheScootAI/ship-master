import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, frontFacing, mix, positionWorld, smoothstep, texture, uniform, varying, vec2, vec3 } from 'three/tsl';
import { CARD, PRINTS, type ConfettiRun, type Piece } from '../game/confetti';
import type { Point } from '../game/parts';
import { patches } from './gear';

// Voting cards: what is printed on them, the paper while somebody cuts it, and what is left of it afterward, by the thousand.

const COLS = 4, W = 400, H = Math.round((W * CARD.h) / CARD.w); // pixels of one card
const FONT = '"Barlow Semi Condensed", Console, "Arial Narrow", sans-serif';
/** What people were asked, and what they could answer. The crosses are where they put them. */
const ASKED: { on: string; ask: string[]; answers: [string, boolean][]; ink: string }[] = [
  { on: 'THE LARGE QUESTION', ask: ['DO YOU LOVE', 'DEMOCRACY?'], answers: [['YES', true], ['ALSO YES', false]], ink: '#1d3f78' },
  { on: 'REFERENDUM 0451', ask: ['MORE', 'FREEDOM?'], answers: [['MORE', true], ['MUCH MORE', false]], ink: '#a32a1c' },
  { on: 'FOREIGN AFFAIRS', ask: ['SHOULD ROBOTS', 'VOTE?'], answers: [['NO', false], ['NO', true]], ink: '#1f5d3a' },
  { on: 'TRANSPORT', ask: ['IS FRANK', 'LATE?'], answers: [['YES', true], ['VERY', false]], ink: '#6a3f12' },
  { on: 'HOUSEHOLD', ask: ['TEA OR', 'COFFEE?'], answers: [['LIBER-TEA', true], ['TREASON', false]], ink: '#7a5a10' },
  { on: 'WELFARE SURVEY', ask: ['ARE YOU', 'HAPPY?'], answers: [['YES', true], ['REPORT ME', false]], ink: '#40307c' },
  { on: 'THIS ELECTION', ask: ['WAS THIS', 'VOTE FAIR?'], answers: [['YES', true], ['ASK AGAIN', false]], ink: '#1b5a66' },
  { on: 'DEFENSE BUDGET', ask: ['BIGGER', 'EXPLOSIONS?'], answers: [['BIGGER', true], ['MANY', true]], ink: '#8a2458' },
];
/** Where the stamp goes on a card, and how large it is, in meters from the middle. */
export const INKED = { x: 0.27, y: -0.6, w: 0.56, h: 0.27 };

const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
const prints = document.createElement('canvas'), stampArt = document.createElement('canvas');
prints.width = COLS * W; prints.height = Math.ceil(PRINTS / COLS) * H; stampArt.width = 256; stampArt.height = 124;
const sheet = (c: HTMLCanvasElement) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const faces = sheet(prints), inked = sheet(stampArt);
let drawn = false;

/** A star, which goes on everything. */
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number): void { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.42 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); }

/** Prints them. Not before a run begins, because the lettering has to be there. */
export function printCards(): void {
  if (drawn) return;
  drawn = true;
  const g = prints.getContext('2d')!, px = W / CARD.w;
  const say = (text: string, x: number, y: number, size: number, most: number, weight = 700, align: CanvasTextAlign = 'left') => { g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.fillText(text, x, y, most); };
  for (let i = 0; i < PRINTS; i++) {
    const { on, ask, answers, ink } = ASKED[i];
    g.save(); g.translate((i % COLS) * W, Math.floor(i / COLS) * H);
    g.beginPath(); g.rect(0, 0, W, H); g.clip();
    g.fillStyle = '#efe6cf'; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 900; k++) { g.fillStyle = chance(k + i * 991) > 0.5 ? '#ffffff40' : '#7a603018'; g.fillRect(chance(k * 1.7 + i) * W, chance(k * 2.3 + i) * H, 2 + chance(k * 3.1) * 16, 1.4); }
    // A border like money has, and a head with a star on each side.
    g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(11, 11, W - 22, H - 22); g.lineWidth = 1.3; g.strokeRect(17, 17, W - 34, H - 34);
    g.fillStyle = ink; g.fillRect(17, 17, W - 34, 74);
    g.fillStyle = '#f6eed9'; star(g, 45, 54, 16); star(g, W - 45, 54, 16);
    g.textBaseline = 'middle'; say('VOTING CARD', W / 2, 44, 38, 270, 700, 'center'); say('SUPER EARTH · ONE CITIZEN, ONE VOTE', W / 2, 75, 15, 270, 600, 'center');
    g.fillStyle = `${ink}16`; star(g, W / 2, 300, 175);
    g.fillStyle = ink; say(on, 34, 116, 19, 240, 600); say(`No. ${String(Math.floor(chance(i + 0.5) * 9e6 + 1e6))}`, W - 34, 116, 17, 120, 500, 'right');
    g.fillStyle = '#1b1712'; ask.forEach((l, k) => say(l, 34, 165 + k * 54, 57, W - 68));
    answers.forEach(([text, crossed], k) => {
      const y = 288 + k * 62;
      g.strokeStyle = '#1b1712'; g.lineWidth = 4; g.strokeRect(36, y - 21, 42, 42);
      g.fillStyle = '#1b1712'; say(text, 95, y + 2, 43, 270, 600);
      if (!crossed) return;
      g.strokeStyle = '#1c3fae'; g.lineWidth = 6.5; g.lineCap = 'round'; // by hand, in a hurry
      const o = (n: number) => (chance(i * 7 + k * 3 + n) - 0.5) * 10;
      g.beginPath(); g.moveTo(33 + o(1), y - 27 + o(2)); g.quadraticCurveTo(58 + o(3), y + o(4), 86 + o(5), y + 25 + o(6)); g.moveTo(84 + o(7), y - 29 + o(8)); g.quadraticCurveTo(56 + o(9), y - 3, 29 + o(10), y + 28 + o(11)); g.stroke();
    });
    // Where the stamp belongs.
    const sx = W / 2 + INKED.x * px, sy = H / 2 - INKED.y * px, sw = INKED.w * px, sh = INKED.h * px;
    g.setLineDash([9, 7]); g.lineWidth = 2.5; g.strokeStyle = '#1b171280'; g.strokeRect(sx - sw / 2, sy - sh / 2, sw, sh); g.setLineDash([]);
    g.fillStyle = '#1b171266'; say('STAMP HERE', sx, sy - 13, 25, sw - 20, 600, 'center'); say('WHEN COUNTED', sx, sy + 14, 25, sw - 20, 600, 'center');
    g.fillStyle = ink; for (let k = 0, x = 36; x < 158; k++) { const w = 2 + Math.floor(chance(k + i * 13) * 4) * 1.7; g.fillRect(x, sy - 36, w, 52); x += w + 2.5 + chance(k * 3 + i) * 4; } say('KEEP FOR YOUR RECORDS', 36, sy + 30, 13, 122, 600);
    g.restore();
  }
  faces.needsUpdate = true;
  const s = stampArt.getContext('2d')!;
  s.clearRect(0, 0, 256, 124); s.strokeStyle = s.fillStyle = '#c4161c'; s.lineWidth = 11; s.lineJoin = 'round'; s.strokeRect(9, 9, 238, 106);
  s.textAlign = 'center'; s.textBaseline = 'middle'; s.lineWidth = 11; s.font = `700 80px ${FONT}`; s.fillText('COUNTED', 128, 66, 216); s.lineWidth = 3; s.strokeText('COUNTED', 128, 66, 216);
  s.globalCompositeOperation = 'destination-out'; // a stamp never takes everywhere
  for (let k = 0; k < 420; k++) { s.globalAlpha = 0.2 + chance(k) * 0.5; s.fillRect(chance(k * 1.3) * 256, chance(k * 2.9) * 124, 1 + chance(k * 5) * 5, 1 + chance(k * 7) * 3); }
  inked.needsUpdate = true;
}

/** Where on the sheet of prints a place on a card is. */
export const onSheet = (print: number, p: Point): [number, number] => [((print % COLS) + p.x / CARD.w + 0.5) / COLS, 1 - (Math.floor(print / COLS) + 0.5 - p.y / CARD.h) / Math.ceil(PRINTS / COLS)];
/** The picture on a card with the stamps it has. `at` is where on the card, and `marks` how many stamps. */
function card(at: T.Node<'vec2'>, spot: T.Node<'vec2'>, marks: T.Node<'float'>): T.Node<'vec3'> {
  const press = (dx: number, dy: number, turn: number, on: T.Node<'float'>) => {
    const c = Math.cos(turn), s = Math.sin(turn), p = at.sub(vec2(INKED.x + dx, INKED.y + dy)), q = vec2(p.x.mul(c).add(p.y.mul(s)).div(INKED.w), p.y.mul(c).sub(p.x.mul(s)).div(INKED.h)).add(0.5);
    const box = smoothstep(0, 0.01, q.x).mul(smoothstep(1, 0.99, q.x)).mul(smoothstep(0, 0.01, q.y)).mul(smoothstep(1, 0.99, q.y));
    return texture(inked, q).a.mul(box).mul(on);
  };
  const ink = press(0, 0.005, 0.09, marks.min(1)).max(press(-0.13, 0.13, -0.22, marks.sub(1).clamp(0, 1)));
  return mix(texture(faces, spot).rgb, vec3(0.5, 0.006, 0.012), ink.mul(0.96));
}

const MOST = 6000; // corners
/** All the paper on the table, and on its way into the shell, in one shape. */
export class Paper {
  readonly mesh: T.Mesh;
  private at = new Float32Array(MOST * 3); private turned = new Float32Array(MOST * 3); private spot = new Float32Array(MOST * 2); private place = new Float32Array(MOST * 3);
  private n = 0;
  private eul = new T.Euler(); private rot = new T.Matrix4(); private v = new T.Vector3(); private up = new T.Vector3();

  constructor() {
    const g = new T.BufferGeometry();
    for (const [name, a, size] of [['position', this.at, 3], ['normal', this.turned, 3], ['spot', this.spot, 2], ['place', this.place, 3]] as const) g.setAttribute(name, new T.BufferAttribute(a, size).setUsage(T.DynamicDrawUsage));
    const m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, metalness: 0 }), place = attribute('place', 'vec3') as unknown as T.Node<'vec3'>, spot = attribute('spot', 'vec2') as unknown as T.Node<'vec2'>;
    const crease = patches(place.xy.mul(0.42)).mul(0.07).add(0.93);
    m.colorNode = Fn(() => mix(vec3(0.95, 0.5, 0.07), card(place.xy, spot, place.z).mul(crease), float(frontFacing)))();
    m.roughnessNode = mix(float(0.3), float(0.86), float(frontFacing)); m.metalnessNode = mix(float(0.45), float(0), float(frontFacing));
    this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true;
  }
  clear(): void { this.n = 0; }
  /** One piece, with its middle at `where`, turned over by `flip` and around by `turn`. */
  put(p: Pick<Piece, 'outline' | 'mid'>, print: number, stamps: number, where: T.Vector3, turn: number, flip: number, roll: number, size: number): void {
    this.rot.makeRotationFromEuler(this.eul.set(-Math.PI / 2 + flip, roll, turn, 'YXZ')); this.up.set(0, 0, 1).applyMatrix4(this.rot);
    const { outline: o, mid } = p;
    for (let i = 1; i < o.length - 1; i++) for (const q of [o[0], o[i], o[i + 1]]) {
      if (this.n >= MOST) return;
      const n = this.n++, v = this.v.set((q.x - mid.x) * size, (q.y - mid.y) * size, 0).applyMatrix4(this.rot).add(where);
      v.toArray(this.at, n * 3); this.up.toArray(this.turned, n * 3); this.spot.set(onSheet(print, q), n * 2); this.place[n * 3] = q.x; this.place[n * 3 + 1] = q.y; this.place[n * 3 + 2] = stamps;
    }
  }
  done(): void {
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.n); this.mesh.visible = this.n > 0;
    for (const a of Object.values(g.attributes)) { (a as T.BufferAttribute).clearUpdateRanges(); (a as T.BufferAttribute).addUpdateRange(0, this.n * (a as T.BufferAttribute).itemSize); a.needsUpdate = true; }
  }
}

const SCRAPS = 1500, CORNERS = 12; // in the air at once, and the most corners one has here
/** Everything the player cut, thrown into the air at once. It works itself out on the graphics chip. */
export class Confetti {
  readonly mesh: T.Mesh;
  /** Seconds since it went off. */
  readonly age = uniform(-1);
  /** Where it goes off, how far it is thrown, which way it goes, how fast it comes down, and how large one piece is. */
  readonly from = uniform(new T.Vector3()); readonly reach = uniform(new T.Vector3(10, 10, 10)); readonly lift = uniform(0); readonly sink = uniform(1.6); readonly size = uniform(0.3); readonly floor = uniform(-99); readonly much = uniform(1);
  /** The light on it: from where, how strong, and what is left in the shade. */
  readonly sun = uniform(new T.Vector3(0, 1, 0)); readonly bright = uniform(new T.Vector3(3, 2.5, 1.8)); readonly shade = uniform(new T.Vector3(0.5, 0.55, 0.65));
  private corner = new Float32Array(SCRAPS * CORNERS * 3); private spot = new Float32Array(SCRAPS * CORNERS * 2); private seed = new Float32Array(SCRAPS * CORNERS * 4);

  constructor() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(this.corner, 3)); g.setAttribute('spot', new T.BufferAttribute(this.spot, 2)); g.setAttribute('seed', new T.BufferAttribute(this.seed, 4));
    const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, fog: false }), seed = attribute('seed', 'vec4') as unknown as T.Node<'vec4'>, spot = attribute('spot', 'vec2') as unknown as T.Node<'vec2'>, corner = attribute('position', 'vec3') as unknown as T.Node<'vec3'>;
    const { age } = this, a = seed.x.mul(6.2832), odd = seed.z, other = seed.w;
    // Out in no time, held up by the air, and then down slowly, swinging from side to side.
    const flat = seed.y.mul(2).sub(1), ring = flat.mul(flat).oneMinus().max(0).sqrt(), way = vec3(a.cos().mul(ring), flat, a.sin().mul(ring)).mul(odd.pow(0.42).mul(0.9).add(0.1));
    const t = age.max(0), out = t.mul(other.mul(2.4).add(2.2)).negate().exp().oneMinus(), falls = t.sub(float(1).sub(t.mul(1.9).negate().exp()).div(1.9)).mul(this.sink).mul(other.mul(0.7).add(0.65));
    const swing = t.mul(other.mul(2.2).add(1.6)).add(a.mul(3)), sway = vec3(swing.sin(), 0, swing.mul(0.83).cos()).mul(t.min(1)).mul(0.42);
    const free = this.from.add(way.mul(this.reach).mul(out)).add(vec3(0, this.lift.mul(out), 0)).add(sway).sub(vec3(0, falls, 0)), rest = this.floor.add(odd.mul(0.02)), lying = smoothstep(0.12, 0, free.y.sub(rest));
    const mid = vec3(free.x, free.y.max(rest), free.z);
    const spin = t.mul(other.mul(7).add(4)).mul(lying.oneMinus()).add(a.mul(5)), tilt = mix(t.mul(odd.mul(5).add(3)).add(seed.y.mul(9)), seed.x.sub(0.36).sign().mul(Math.PI / 2), lying);
    const turn = (v: T.Node<'vec3'>) => { const cs = spin.cos(), sn = spin.sin(), ct = tilt.cos(), st = tilt.sin(), p = vec3(v.x, v.y.mul(ct).sub(v.z.mul(st)), v.y.mul(st).add(v.z.mul(ct))); return vec3(p.x.mul(cs).sub(p.z.mul(sn)), p.y, p.x.mul(sn).add(p.z.mul(cs))); };
    const there = smoothstep(0, 0.04, age).mul(smoothstep(this.much.add(0.001), this.much, seed.y.mul(7.31).add(odd).fract()));
    m.positionNode = mid.add(turn(corner).mul(this.size).mul(there));
    const face = varying(turn(vec3(0, 0, 1))) as unknown as T.Node<'vec3'>, kind = varying(odd.mul(17.3).add(other.mul(5.1)).fract()) as unknown as T.Node<'float'>;
    m.colorNode = Fn(() => {
      const n = face.normalize(), eye = cameraPosition.sub(positionWorld).normalize(), seen = n.mul(n.dot(eye).sign()), front = smoothstep(-0.02, 0.02, n.dot(eye));
      // Paper lets light through from behind. The gold on the back only gives back what hits it just right.
      const lit = this.shade.add(this.bright.mul(seen.dot(this.sun).max(0).add(seen.dot(this.sun).negate().max(0).mul(0.55)))), gleam = seen.dot(this.sun.add(eye).normalize()).max(0).pow(26);
      const paper = mix(texture(faces, spot).rgb, vec3(1, 0.86, 0.5), 0.2).mul(lit), gold = vec3(0.92, 0.53, 0.09).mul(lit.mul(0.62)).add(vec3(1, 0.66, 0.2).mul(gleam).mul(this.bright.x.mul(1.5)));
      const usual = mix(gold, paper, front.mul(smoothstep(0.32, 0.34, kind)));
      return mix(mix(usual, vec3(4.6, 3, 0.3), smoothstep(0.94, 0.945, kind)), vec3(0.25, 1.1, 4.6), smoothstep(0.972, 0.976, kind)); // a few that glow
    })();
    this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false;
  }

  /** Takes the pieces of this run, again and again, until the air is full of them. */
  load(run: ConfettiRun): void {
    const pieces = run.pieces.filter((p) => p.fine), { corner, spot, seed } = this;
    if (!pieces.length) { const w = 0.16, h = 0.12; pieces.push({ outline: [{ x: -w, y: -h }, { x: w, y: -h }, { x: w, y: h }, { x: -w, y: h }], mid: { x: 0, y: 0 }, card: 0 } as Piece); }
    let r = run.seed % 9973;
    const next = () => { r += 1; return chance(r); };
    for (let i = 0; i < SCRAPS; i++) {
      const p = pieces[i % pieces.length], o = p.outline, s = [next(), next(), next(), next()], print = run.cards[p.card].print, size = 0.62 + 0.6 * next(), fan = Math.min(CORNERS / 3, o.length - 2);
      for (let k = 0; k < CORNERS / 3; k++) for (const [j, q] of [o[0], o[Math.min(k, fan - 1) + 1], o[Math.min(k, fan - 1) + 2]].entries()) {
        const n = (i * CORNERS) + k * 3 + j, none = k >= fan;
        corner[n * 3] = none ? 0 : (q.x - p.mid.x) * size; corner[n * 3 + 1] = none ? 0 : (q.y - p.mid.y) * size; spot.set(onSheet(print, q), n * 2); seed.set(s, n * 4);
      }
    }
    for (const a of Object.values(this.mesh.geometry.attributes)) a.needsUpdate = true;
  }
}
export { faces };
