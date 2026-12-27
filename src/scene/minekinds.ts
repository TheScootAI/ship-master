import * as T from 'three/webgpu';
import { attribute, positionGeometry, vec2 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MineKind } from '../game/config';
import type { Point } from '../game/parts';
import { block, patches, plate } from './gear';

const POINTY = Math.PI / 6, SIDE = Math.PI / 3;
export const hex = (r: number, turn = 0): Point[] => Array.from({ length: 6 }, (_, i) => ({ x: Math.cos(i * SIDE + turn) * r, y: Math.sin(i * SIDE + turn) * r }));
export const ring = (r: number, sides = 40): Point[] => Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; });
/** Round, standing up: [radius, height] from the bottom. */
export const lathe = (steps: [number, number][], sides = 32) => { const g = new T.LatheGeometry(steps.map(([r, y]) => new T.Vector2(r, y)), sides).toNonIndexed(); g.deleteAttribute('uv'); return g; };
const around = (g: T.BufferGeometry, n: number, off = 0) => Array.from({ length: n }, (_, i) => g.clone().rotateZ((i / n) * Math.PI * 2 + off));

/** Where the holes are in a panel, from its hinge, and how big. */
export interface Seats { across: number[]; down: number[]; size: number; round: boolean }
/** Two and two, as in the real ones. */
const SMALL: Seats = { across: [-0.315, 0.315], down: [0.44, 1.13, 1.99, 2.68], size: 0.325, round: false };
/** The big mines sit on the panel, three in a row. */
const BIG: Seats = { across: [0], down: [0.57, 1.58, 2.59], size: 0.47, round: true };

export interface Look {
  seats: Seats;
  /** How far a mine sits out of its panel, and above the floor. */
  up: number; floor: number;
  /** Room for one on the belt, and how much bigger the next one is drawn. */
  gap: number; swell: number;
  /** How big they are on the racks. */
  racked: number;
  ember: T.Color; hot: T.Color;
  /** What comes out of one that fell. */
  leak: 'gas' | 'fire' | null;
  /** On every panel. Without it they are numbered. */
  words: string | null;
}
export const LOOKS: Record<MineKind, Look> = {
  mines: { seats: SMALL, up: 0.03, floor: 0, gap: 0.66, swell: 0.18, racked: 1.35, ember: new T.Color(1.1, 0.09, 0.03), hot: new T.Color(4.2, 0.6, 0.25), leak: null, words: null },
  incendiary: { seats: SMALL, up: 0.03, floor: 0, gap: 0.66, swell: 0.18, racked: 1.35, ember: new T.Color(1.7, 0.1, 0.03), hot: new T.Color(4.6, 0.75, 0.2), leak: 'fire', words: 'NO SMOKING' },
  gasmines: { seats: SMALL, up: 0.03, floor: 0, gap: 0.66, swell: 0.18, racked: 1.35, ember: new T.Color(0.12, 1.25, 0.14), hot: new T.Color(0.8, 4.2, 0.7), leak: 'gas', words: 'DO NOT SNIFF' },
  tankmines: { seats: BIG, up: 0.2, floor: 0.06, gap: 0.98, swell: 0.06, racked: 1.12, ember: new T.Color(1.9, 0.42, 0.05), hot: new T.Color(4.6, 1.7, 0.4), leak: null, words: 'LIFT WITH KNEES' },
};

/** Colors a piece. All the painted mines share one material, so they share its shader too. */
function paint(g: T.BufferGeometry, hexed: number, rough = 0.5, metal = 0.5): T.BufferGeometry {
  const n = g.attributes.position.count, c = new T.Color(hexed), tint = new Float32Array(n * 3), gloss = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { tint.set([c.r, c.g, c.b], i * 3); gloss.set([rough, metal], i * 2); }
  g.setAttribute('color', new T.BufferAttribute(tint, 3)); g.setAttribute('gloss', new T.BufferAttribute(gloss, 2));
  return g;
}
export function painted(): T.MeshStandardNodeMaterial {
  const m = new T.MeshStandardNodeMaterial({ side: T.DoubleSide }), p = positionGeometry, wear = patches(vec2(p.x.add(p.z.mul(0.7)), p.y.sub(p.z.mul(0.4))).mul(3.1));
  m.colorNode = attribute('color', 'vec3').mul(wear.mul(0.4).add(0.78));
  m.roughnessNode = attribute('gloss', 'vec2').x.add(wear.sub(0.5).mul(0.16)).clamp(0.08, 1);
  m.metalnessNode = attribute('gloss', 'vec2').y;
  return m;
}

export interface MineShape { dark?: T.BufferGeometry; copper?: T.BufferGeometry; body?: T.BufferGeometry; light: T.BufferGeometry; whiskers: T.BufferGeometry | null }

const rods = (n: number, long: number, foot: number, high: number) => mergeGeometries(Array.from({ length: n }, (_, i) => new T.CylinderGeometry(0.012, 0.016, long, 6).translate(0, long / 2, 0).rotateX(0.5).translate(0, high, foot).rotateX(Math.PI / 2).rotateZ(((i + 0.5) * Math.PI * 2) / n)))!;

/** One mine, lying on its back. z is up. `fine` is for close by. */
export function mineShape(kind: MineKind, fine: boolean): MineShape {
  const up = (steps: [number, number][], sides = fine ? 20 : 9) => lathe(steps, sides).rotateX(Math.PI / 2), bevel = fine ? 0.012 : 0;
  switch (kind) {
    case 'mines': { // a dark foot with six lugs, and a star of copper fins around its light
      const fin = plate([{ x: 0.045, y: 0 }, { x: 0.262, y: 0 }, { x: 0.27, y: 0.05 }, { x: 0.215, y: 0.13 }, { x: 0.12, y: 0.195 }, { x: 0.045, y: 0.2 }], 0.052, 0, bevel).rotateX(Math.PI / 2);
      return {
        dark: mergeGeometries([up([[0, -0.12], [0.2, -0.12], [0.24, -0.095], [0.24, -0.02], [0.215, 0], [0, 0.005]], fine ? 18 : 8), ...around(block(0.255, 0, -0.055, 0.075, 0.1, 0.1, fine ? 0.015 : 0), 6, POINTY)])!,
        copper: mergeGeometries([up([[0.2, 0], [0.185, 0.045], [0.13, 0.1], [0.09, 0.12], [0, 0.12]], fine ? 18 : 8), ...around(fin, 8)])!,
        light: up([[0.085, 0.1], [0.085, 0.185], [0.06, 0.205], [0, 0.21]], fine ? 18 : 8),
        whiskers: rods(4, 0.42, 0.12, 0.1),
      };
    }
    case 'incendiary': { // a steel dish, an olive cone with three glowing windows, and three red canisters between them
      const slope = 0.62, onCone = (g: T.BufferGeometry, r: number, z: number) => g.rotateY(slope).translate(r, 0, z); // lies on the side of the cone
      const window = (s: number, thick: number) => plate([{ x: -0.075 * s, y: -0.03 * s }, { x: -0.075 * s, y: 0.03 * s }, { x: 0.05 * s, y: 0.115 * s }, { x: 0.085 * s, y: 0.085 * s }, { x: 0.085 * s, y: -0.085 * s }, { x: 0.05 * s, y: -0.115 * s }], thick, 0, 0);
      const can = lathe([[0, -0.085], [0.052, -0.085], [0.062, -0.07], [0.062, 0.06], [0.045, 0.085], [0, 0.085]], fine ? 12 : 6).rotateZ(-Math.PI / 2);
      return {
        body: mergeGeometries([
          paint(up([[0, -0.12], [0.24, -0.12], [0.285, -0.085], [0.29, -0.05], [0.265, -0.03], [0.24, -0.035]]), 0x6d6a66, 0.4, 0.8),
          paint(up([[0.245, -0.035], [0.22, 0.02], [0.1, 0.13], [0.075, 0.145], [0, 0.145]]), 0x7c7a2c, 0.5, 0.35),
          paint(up([[0.06, 0.14], [0.06, 0.165], [0.035, 0.175], [0.03, 0.22], [0, 0.225]], fine ? 8 : 6), 0xb88a3a, 0.3, 0.9),
          ...around(paint(onCone(window(1.28, 0.03), 0.178, 0.072), 0x1d1c1a, 0.55, 0.5), 3, Math.PI / 2),
          ...around(paint(onCone(can, 0.165, 0.085), 0x8e2a1c, 0.38, 0.45), 3, -Math.PI / 2),
          ...(fine ? around(paint(onCone(plate([{ x: -0.028, y: 0 }, { x: 0.024, y: 0.032 }, { x: 0.024, y: -0.032 }], 0.01, 0.062, 0), 0.165, 0.085), 0xe0a82a, 0.5, 0.2), 3, -Math.PI / 2) : []),
        ])!,
        light: mergeGeometries(around(onCone(window(1, 0.03), 0.186, 0.082), 3, Math.PI / 2))!,
        whiskers: rods(3, 0.46, 0.07, 0.14),
      };
    }
    case 'gasmines': { // a dark green dome with slots, and a glowing green eye sunk in the top
      const slot = block(0, 0, 0, 0.15, 0.022, 0.02, 0), slots = [-0.24, 0, 0.24].flatMap((a) => around(slot.clone().rotateY(0.86).translate(0.229, 0, 0.051), 3, a + SIDE));
      return {
        body: mergeGeometries([
          paint(up([[0, -0.13], [0.2, -0.13], [0.265, -0.1], [0.29, -0.045], [0.285, -0.02], [0.185, 0.125], [0.175, 0.14], [0.155, 0.142], [0.15, 0.12]], fine ? 24 : 10), 0x3b4a40, 0.3, 0.75),
          paint(up([[0.152, 0.13], [0.14, 0.09], [0.12, 0.08], [0, 0.075]]), 0x1f6b45, 0.4, 0.4),
          ...slots.map((g) => paint(g, 0x070908, 0.8, 0.1)),
          ...around(paint(block(0.27, 0, -0.03, 0.05, 0.1, 0.15, bevel), 0x1a1f1c, 0.5, 0.5), 3, 0),
          ...around(paint(block(0.283, 0, -0.03, 0.045, 0.045, 0.12, bevel), 0xd2b01e, 0.45, 0.2), 3, 0),
        ])!,
        light: up([[0.118, 0.075], [0.118, 0.12], [0.1, 0.15], [0.06, 0.168], [0, 0.174]]),
        whiskers: null,
      };
    }
    case 'tankmines': { // as wide as two of the others: a stepped drum, a ring of lamps, and the skull on its lid
      const far = fine ? 40 : 20, lampZ = 0.055, lean = 0.42;
      const skull = plate([[-0.3, 0.66], [0.3, 0.66], [0.62, 0.48], [0.68, 0.1], [0.74, -0.16], [0.4, -0.26], [0.36, -0.52], [0.12, -0.6], [-0.12, -0.6], [-0.36, -0.52], [-0.4, -0.26], [-0.74, -0.16], [-0.68, 0.1], [-0.62, 0.48]].map(([x, y]) => ({ x: x * 0.15, y: y * 0.15 })), 0.008, 0.186, 0,
        [...[-1, 1].map((s) => ring(0.026, 10).map((p) => ({ x: p.x + s * 0.042, y: p.y + 0.004 }))), [{ x: -0.011, y: -0.045 }, { x: 0.011, y: -0.045 }, { x: 0, y: -0.022 }]]);
      return {
        body: mergeGeometries([
          paint(up([[0, -0.16], [0.42, -0.16], [0.45, -0.135], [0.455, -0.03], [0.44, 0.0], [0.325, 0.085], [0.32, 0.12], [0.3, 0.14], [0.25, 0.145], [0.245, 0.13], [0.19, 0.13], [0.185, 0.17], [0.17, 0.18], [0, 0.18]], far), 0x6e5f55, 0.46, 0.6),
          paint(up([[0.458, -0.075], [0.46, -0.07], [0.46, -0.058], [0.458, -0.053]], far), 0xd8942a, 0.5, 0.2),
          paint(up([[0.168, 0.181], [0.15, 0.183], [0, 0.183]]), 0x2b2928, 0.5, 0.5),
          ...around(paint(block(0, 0, 0, 0.135, 0.085, 0.07, bevel).rotateY(lean).translate(0.375, 0, lampZ - 0.012), 0x57493f, 0.5, 0.55), 8, Math.PI / 8),
          ...around(paint(block(0.245, 0, 0.15, 0.125, 0.07, 0.05, bevel), 0x4a4039, 0.45, 0.6), 6, POINTY),
          paint(skull, 0xe9e6dc, 0.6, 0.05),
        ])!,
        light: mergeGeometries([...around(block(0, 0, 0.036, 0.095, 0.045, 0.012, 0).rotateY(lean).translate(0.375, 0, lampZ - 0.012), 8, Math.PI / 8), up([[0.238, 0.138], [0.236, 0.142], [0.2, 0.142], [0.198, 0.138]], far)])!,
        whiskers: null,
      };
    }
  }
}

/** A dashed line around a hole, as on the real pods. */
export function dashes({ size, round }: Seats): T.BufferGeometry {
  const list: T.BufferGeometry[] = [], corners = round ? ring(size + 0.035, 24) : hex(size + 0.035, POINTY), n = round ? 1 : 3, all = corners.length;
  corners.forEach((a, i) => { const b = corners[(i + 1) % all]; for (let k = 0; k < n; k++) { const at = (k + 0.5) / n, g = new T.PlaneGeometry(0.088, 0.045); g.rotateZ(Math.atan2(b.y - a.y, b.x - a.x)).translate(a.x + (b.x - a.x) * at, a.y + (b.y - a.y) * at, 0); list.push(g); } });
  return mergeGeometries(list)!;
}
