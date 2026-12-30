import * as T from 'three/webgpu';
import { uniform, uv, vec2, vec3 } from 'three/tsl';
import { RINGS } from '../game/core';
import type { Point } from '../game/parts';
import { fuse } from './fuse';
import { block, finish, plate, rect, stencil, type Kit } from './gear';
import { smooth } from './planet';
import { knob, mesh, post } from './tower';

// The NUX-223 Hellbomb, standing up with its side open toward you. The rings of its reactor are at z 0, and x and y
// are the same as in the game's rules.

/** Where it stands, how high its body, its shoulder and its cap go, and how far back its middle is. */
export const BOMB = { floor: -6.5, foot: -5.5, body: 3.85, shoulder: 4.6, collar: 5.35, cone: 6.45, top: 7.15, mid: -3.75, face: 0.3, hole: RINGS[0] + 0.42 };
const P = (...l: [number, number][]): Point[] => l.map(([x, y]) => ({ x, y }));
const HINGE = -3.75;

/** What is on the plate: a skull with the world in it, two triangles, and a lot of small print that nobody reads. */
function placard(): T.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 620;
  const g = c.getContext('2d')!, white = '#eef0ea', yellow = '#f0c419';
  g.fillStyle = '#07090a'; g.fillRect(0, 0, 1024, 620);
  g.strokeStyle = '#8b9290'; g.lineWidth = 4; g.strokeRect(22, 22, 980, 576);
  g.fillStyle = '#9aa19d'; g.font = '600 21px "Barlow Semi Condensed", "Arial Narrow", sans-serif';
  ['NUX-223', 'CONTENTS: ONE (1) SMALL STAR', 'DO NOT DROP. DROP FROM ORBIT ONLY.', 'DO NOT SHAKE, TURN, POKE OR NAME', 'IF YOU CAN READ THIS, STAND BACK', 'IF IT HUMS, STAND FURTHER BACK', 'PROPERTY OF SUPER EARTH'].forEach((s, i) => g.fillText(s, 48, 66 + i * 29));
  const tri = (x: number, y: number) => { g.strokeStyle = yellow; g.lineWidth = 15; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x, y - 82); g.lineTo(x + 84, y + 62); g.lineTo(x - 84, y + 62); g.closePath(); g.stroke(); g.fillStyle = yellow; g.fillRect(x - 8, y - 36, 16, 58); g.fillRect(x - 8, y + 32, 16, 15); };
  tri(200, 420); tri(824, 420);
  // The skull, with a globe where its brain should be.
  g.fillStyle = white; g.beginPath(); g.arc(512, 300, 150, Math.PI * 0.86, Math.PI * 2.14); g.lineTo(606, 446); g.lineTo(590, 520); g.lineTo(434, 520); g.lineTo(418, 446); g.closePath(); g.fill();
  g.fillStyle = '#07090a'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(512 + s * 26, 392); g.lineTo(512 + s * 108, 372); g.lineTo(512 + s * 100, 432); g.lineTo(512 + s * 44, 440); g.closePath(); g.fill(); }
  g.beginPath(); g.moveTo(512, 436); g.lineTo(530, 474); g.lineTo(494, 474); g.closePath(); g.fill();
  for (let i = -3; i <= 3; i++) g.fillRect(512 + i * 22 - 3, 486, 6, 40);
  g.strokeStyle = '#07090a'; g.lineWidth = 7; g.beginPath(); g.arc(512, 262, 84, 0, 7); g.stroke(); g.beginPath(); g.ellipse(512, 262, 38, 84, 0, 0, 7); g.moveTo(430, 262); g.lineTo(594, 262); g.moveTo(441, 220); g.lineTo(583, 220); g.moveTo(441, 304); g.lineTo(583, 304); g.stroke();
  g.fillStyle = white; g.font = '700 44px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.fillText('HELLBOMB', 512, 576);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class Hellbomb {
  readonly group = new T.Group();
  /** Goes over the reactor, on hinges to the left. */
  private door = new T.Group();
  private petals: T.Group[] = [];
  /** The cap glows once there is something in there. */
  readonly lit = uniform(0);

  constructor(private k: Kit) {
    this.buildBody(); this.buildTop(); this.buildPetals(); this.buildDoor();
    for (const g of [this.group, ...this.group.children, ...this.petals, ...this.door.children, ...this.door.children[0].children]) fuse(g);
    const m = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), q = uv().sub(0.5).mul(2), d = vec2(q.x, q.y.mul(1.25)).length();
    m.colorNode = vec3(1.9, 0.95, 0.24).mul(d.oneMinus().max(0).pow(2.4)).mul(this.lit);
    const glow = new T.Mesh(new T.PlaneGeometry(7.4, 6), m); glow.position.set(0, (BOMB.cone + BOMB.top) / 2 + 0.1, BOMB.mid - 1.4); glow.renderOrder = 6; this.group.add(glow);
  }
  /** `shut` 0 to 1 is the door, and `folded` 0 to 1 the four petals of the pod around it. */
  pose(shut: number, folded: number): void {
    this.door.rotation.y = -2.2 * (1 - shut);
    this.door.position.z = BOMB.face + 0.1 + 0.25 * smooth(0, 0.2, shut) * smooth(1, 0.85, shut);
    this.petals.forEach((p, i) => { p.rotation.x = 1.62 - (1.62 - 0.03) * smooth(i * 0.06, 0.82 + i * 0.06, folded); });
  }

  private buildBody(): void {
    const { k, group } = this, shell = finish(0x2b3033, { rough: 0.42, metal: 0.6, worn: 0.55, bare: 0x8b9396 }), panel = finish(0x363c40, { rough: 0.5, metal: 0.5, worn: 0.7, bare: 0x99a1a3 });
    const { foot, body, mid, face, hole, floor } = BOMB, high = body - foot, y = (body + foot) / 2;
    // The side toward you is flat, and has a hole in it as wide as the reactor. The way in for the star is under that.
    const throat = P([-0.86, -hole + 0.5], [-0.86, -4.62], [-0.6, -4.9], [0.6, -4.9], [0.86, -4.62], [0.86, -hole + 0.5]), a0 = Math.asin(0.86 / hole);
    const cut = [...Array.from({ length: 61 }, (_, i) => { const a = -Math.PI / 2 + a0 + (i / 60) * (2 * Math.PI - 2 * a0); return { x: Math.cos(a) * hole, y: Math.sin(a) * hole }; }), throat[0], ...throat.slice(1, 5), throat[5]].filter((p, i, all) => !i || Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y) > 0.03);
    mesh(plate(P([-3.75, foot + 0.5], [-3.3, foot], [3.3, foot], [3.75, foot + 0.5], [3.75, body - 0.25], [3.5, body], [-3.5, body], [-3.75, body - 0.25]), 0.36, face - 0.18, 0.05, [cut.slice(0, -1)]), shell, group);
    // Eight sides, more or less, each with a panel of its own.
    const sides: [number, number, number][] = [[3.75, 0, 0.95], [5.4, -2.2, 1.57], [5.4, -5.3, 2.2]];
    for (const s of [-1, 1]) for (const [x, z, turn] of sides) {
      const w = 2.9, one = new T.Group(); one.position.set(s * x, y, face + z); one.rotation.y = s > 0 ? turn : -turn;
      mesh(block(s * w * 0.5, 0, -0.2, w, high, 0.4, 0.05), shell, one); mesh([block(s * w * 0.5, 0.3, 0.03, w - 0.7, high - 2.4, 0.12, 0.05)], panel, one);
      mesh(block(s * w * 0.5, -high / 2 + 0.75, 0.06, w - 0.9, 0.16, 0.06, 0.02), k.yellow, one);
      group.add(one);
    }
    mesh(block(0, y, mid - 2.6, 8.4, high, 2.4, 0.1), shell, group);
    // Bolts around the hole, a yellow line, and grips to carry it by. Nobody ever has.
    const bolts = Array.from({ length: 20 }, (_, i) => { const a = Math.PI / 2 + ((i + 0.5) / 20) * Math.PI * 2; return knob([[0, 0.07], [0.075, 0.06], [0.085, 0], [0.085, -0.05]], Math.cos(a) * (hole + 0.17), Math.sin(a) * (hole + 0.17), 6).translate(0, 0, face); }).filter((_, i) => i !== 9 && i !== 10);
    mesh(bolts, k.steel, group);
    mesh([block(-3.3, foot + 0.9, face, 0.22, 0.7, 0.1), block(3.3, foot + 0.9, face, 0.22, 0.7, 0.1)], k.yellow, group);
    for (const s of [-1, 1]) { const w = stencil(s < 0 ? 'NUX' : '223', 0.95, 0.42, '#d6b02a'); w.position.set(s * 2.35, -4.55, face + 0.012); group.add(w); }
    // The ring it stands on, and the yellow box at its foot that is always there, and that nobody has ever opened.
    const at = (g: T.BufferGeometry) => g.translate(0, 0, mid);
    mesh([at(post([[4.6, floor], [6.4, floor], [6.4, floor + 0.35], [6.1, floor + 0.55], [5.5, floor + 0.55], [5.4, floor + 0.95], [4.9, foot + 0.05], [0, foot + 0.05]], 48))], k.steel, group);
    mesh(at(post([[6.38, floor - 0.02], [6.75, floor - 0.02], [6.75, floor + 0.22], [6.4, floor + 0.3]], 48)), k.black, group);
    mesh(Array.from({ length: 24 }, (_, i) => post([[0.13, 0], [0.13, 0.1], [0, 0.12]], 8).translate(Math.sin((i / 24) * 6.2832) * 5.8, floor + 0.55, mid + Math.cos((i / 24) * 6.2832) * 5.8)), k.dark, group);
    mesh([block(0, floor + 1.1, mid + 5.6, 1.5, 0.95, 0.7, 0.12)], k.yellow, group); mesh([-0.3, 0.3].map((x) => block(x, floor + 1.05, mid + 5.96, 0.3, 0.3, 0.05, 0.02)), k.black, group);
  }

  private buildTop(): void {
    const { k, group } = this, { body, shoulder, collar, cone, top, mid } = BOMB, at = (g: T.BufferGeometry) => g.translate(0, 0, mid);
    const gloss = finish(0x0c0e0f, { rough: 0.16, metal: 0.75, worn: 0.3, bare: 0x8f979a }), shell = finish(0x202325, { rough: 0.45, metal: 0.55, worn: 0.8, bare: 0x9aa2a4 });
    mesh(at(post([[0, body - 0.05], [4.3, body - 0.05], [4.45, body + 0.1], [4.45, shoulder - 0.18], [4.25, shoulder], [2.5, shoulder], [2.5, shoulder - 0.1]], 16).rotateY(Math.PI / 16)), shell, group);
    mesh(at(post([[2.35, shoulder - 0.05], [2.42, shoulder + 0.05], [2.42, collar - 0.08], [2.3, collar + 0.02], [1.9, collar + 0.02]], 40)), k.black, group);
    // The collar is in six pieces, with a notch between each two.
    mesh(Array.from({ length: 6 }, (_, i) => at(new T.LatheGeometry([[2.42, shoulder + 0.02], [2.56, shoulder + 0.06], [2.56, collar - 0.06], [2.44, collar + 0.05], [2.2, collar + 0.05]].map(([r, y]) => new T.Vector2(r, y)), 10, (i / 6) * Math.PI * 2 + 0.13, Math.PI / 3 - 0.26).toNonIndexed().deleteAttribute('uv'))), k.yellow, group);
    mesh(at(post([[2.2, collar], [2.15, collar + 0.14], [1.2, cone - 0.05], [1.12, cone], [0, cone]], 48)), gloss, group);
    mesh(at(post([[1.02, cone - 0.05], [1.02, cone + 0.12], [0.9, cone + 0.16], [0.9, cone + 0.24], [0.98, cone + 0.28], [0.98, top - 0.12], [0.9, top], [0.62, top + 0.02], [0.58, top - 0.04], [0, top - 0.04]], 40)), k.brass, group);
    mesh(Array.from({ length: 22 }, (_, i) => block(0, (cone + top) / 2 + 0.1, 0.98, 0.09, 0.3, 0.08, 0.02).rotateY((i / 22) * Math.PI * 2).translate(0, 0, mid)), k.brass, group);
    // Something to hold on to, for whoever is up there.
    mesh([-1, 1].flatMap((s) => [block(s * 3.3, shoulder + 0.06, mid, 0.5, 0.14, 1.9, 0.04)]), k.dark, group);
  }

  private buildPetals(): void {
    const { k } = this, skin = finish(0x17191b, { rough: 0.5, metal: 0.5, worn: 0.6, bare: 0x8d9598 }), { mid, floor, top } = BOMB, tall = top - floor + 1.7;
    const stripes = document.createElement('canvas'); stripes.width = stripes.height = 128;
    const g = stripes.getContext('2d')!; g.fillStyle = '#0c0d0e'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#c79a16'; for (const x of [-128, 0, 128]) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 64, 128); g.lineTo(x + 192, 0); g.lineTo(x + 128, 0); g.fill(); }
    const map = new T.CanvasTexture(stripes); map.colorSpace = T.SRGBColorSpace; map.wrapS = map.wrapT = T.RepeatWrapping; map.repeat.set(1.2, 2.2);
    const warn = new T.MeshStandardMaterial({ map, roughness: 0.65 });
    // Wide at the foot, and stepped at the top, as in the pictures.
    const shape = (e: number): Point[] => P([-1.6 + e, e], [1.6 - e, e], [1.6 - e, tall * 0.72 - e], [1.15 - e, tall * 0.76 - e], [1.15 - e, tall - e], [-1.15 + e, tall - e], [-1.15 + e, tall * 0.76 - e], [-1.6 + e, tall * 0.72 - e]);
    for (const a of [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
      const turn = new T.Group(), hinge = new T.Group(); turn.position.set(0, floor + 0.35, mid); turn.rotation.y = a; hinge.position.set(0, 0, 6.25); hinge.rotation.order = 'XYZ';
      mesh(plate(shape(0.02), 0.34, 0, 0.05), skin, hinge); mesh(plate(shape(0), 0.42, 0, 0.05, [shape(0.24)]), k.yellow, hinge);
      mesh([block(0, tall * 0.4, 0.2, 0.16, tall * 0.5, 0.12, 0.04), block(0, 1.2, 0.22, 1.6, 0.3, 0.14, 0.05)], skin, hinge);
      const strip = new T.Mesh(new T.PlaneGeometry(1.5, 2.8), warn); strip.position.set(0, tall * 0.86, -0.22); strip.rotation.y = Math.PI; strip.receiveShadow = true; hinge.add(strip);
      const name = stencil('HELLBOMB', 4.4, 0.85, '#d6b02a'); name.position.set(0.55, tall * 0.4, 0.19); name.rotation.z = Math.PI / 2; hinge.add(name);
      turn.add(hinge); this.group.add(turn); this.petals.push(hinge);
    }
  }

  private buildDoor(): void {
    const { k, door } = this, lid = new T.Group(), skin = finish(0x1c1f21, { rough: 0.42, metal: 0.6, worn: 0.7, bare: 0x8b9396 });
    door.position.set(HINGE - 0.05, 0, BOMB.face + 0.1); lid.position.set(-HINGE + 0.05, 0, 0);
    mesh(plate(rect(0, -0.55, 3.7, 4.3, 0.5), 0.3, 0.1, 0.06), skin, lid); mesh([-2.6, 2.6].map((x) => block(x, -0.5, 0.27, 0.7, 6.6, 0.1, 0.05)), skin, lid);
    // The inside, for as long as it is open.
    mesh(plate(rect(0, -0.55, 3.3, 3.9, 0.5), 0.08, -0.08, 0.03), k.mid, lid); mesh([knob([[3.1, 0], [3.1, 0.12], [2.8, 0.12], [2.8, 0]], 0, 0, 44).rotateY(Math.PI).translate(0, 0, -0.1)], k.rubber, lid);
    const board = new T.Group(); board.position.set(0, 0.85, 0.78); board.rotation.x = -0.2;
    mesh(plate(rect(0, 0, 3, 1.85, 0.3), 0.26, 0, 0.05), k.dark, board);
    const face = new T.Mesh(new T.PlaneGeometry(5.6, 3.39), new T.MeshStandardMaterial({ map: placard(), roughness: 0.38 })); face.position.z = 0.137; face.receiveShadow = true; board.add(face);
    mesh([-1, 1].flatMap((x) => [-1, 1].map((y) => plate(P([x * 3.1, y * 1.0], [x * 3.1, y * 1.62], [x * 2.75, y * 1.97], [x * 1.95, y * 1.97], [x * 2.3, y * 1.6], [x * 2.72, y * 1.25]), 0.34, 0.02, 0.04))), k.yellow, board);
    mesh([-2, 2].map((x) => block(x, 0, -0.35, 0.4, 1.2, 0.6, 0.05)), k.dark, board);
    lid.add(board);
    mesh([block(0, -3.3, 0.3, 2.4, 0.9, 0.14, 0.05)], k.dark, lid); mesh([block(0, -3.3, 0.38, 2.1, 0.16, 0.08, 0.03)], k.yellow, lid);
    door.add(lid); this.group.add(door);
  }
}
