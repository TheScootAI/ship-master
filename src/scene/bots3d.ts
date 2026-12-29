import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, normalWorld, positionLocal, positionWorld, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mottle } from './daylight';
import type { BotKind } from '../game/skirmish';
import { Rng } from '../game/rng';

/** Which way the evening sun is. Turns with the ground, so baked shadows always fall the right way. */
export const sunward = uniform(new T.Vector3(0, 1, 0));

let shared: T.MeshBasicNodeMaterial | null = null;

/**
 * How a warm thing looks to the camera: brightness is its temperature (per
 * vertex) times its own heat (per instance), shaded a little so shapes read.
 */
export function bodyMaterial(): T.MeshBasicNodeMaterial {
  if (shared) return shared;
  shared = new T.MeshBasicNodeMaterial();
  shared.colorNode = Fn(() => {
    // Heat decides the brightness. A little of the evening sun and darker edges are left in so shapes still read.
    const sun = normalWorld.dot(sunward).mul(0.22).add(0.86);
    const edge = normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).clamp(0, 1).pow(1.5).mul(0.6).add(0.4);
    return vec3(attribute<'float'>('temp', 'float').pow(2).mul(sun).mul(edge));
  })();
  return shared;
}

/** The same for the close-up shapes, whose `temp` says what a part is made of: armor is warm, joints less, eyes and vents burn. */
export function hotMaterial(): T.MeshBasicNodeMaterial {
  if (hot) return hot;
  hot = new T.MeshBasicNodeMaterial();
  hot.colorNode = Fn(() => {
    const part = attribute<'float'>('temp', 'float'), to = cameraPosition.sub(positionWorld).normalize(), rim = normalWorld.dot(to).clamp(0, 1);
    const spots = texture(mottle, positionLocal.xz.add(positionLocal.y.mul(0.6)).div(3.1)).r.mul(0.7).add(0.65); // no plate is warm all over
    const heat = part.clamp(0, 1.15).pow(1.6).mul(0.86).add(0.24).mul(spots).add(smoothstep(1.2, 1.5, part).mul(1.3));
    const sun = normalWorld.dot(sunward).mul(0.34).add(0.74), lines = smoothstep(0.05, 0.7, rim).mul(0.68).add(0.32); // dark edges, so one plate stands out from the next
    return vec3(heat.mul(sun).mul(lines));
  })();
  return hot;
}
let hot: T.MeshBasicNodeMaterial | null = null;

type Part = [shape: 'box' | 'hull' | 'ball' | 'tube', temp: number, x: number, y: number, z: number, w: number, h: number, d: number, tilt?: number];

/** A box with its edges cut off, narrower at the top if `taper` is under 1. */
export function plate(w: number, h: number, d: number, taper = 1): T.BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.2), p = g.attributes.position;
  if (taper < 1) for (let i = 0; i < p.count; i++) { const k = 1 - (1 - taper) * (p.getY(i) / h + 0.5); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.computeVertexNormals();
  return g;
}

function build(parts: Part[]): T.BufferGeometry {
  const r = new Rng(parts.length * 7 + 3), out: T.BufferGeometry[] = [];
  const add = (g: T.BufferGeometry, temp: number, x: number, y: number, z: number) => {
    g.translate(x, y, z);
    g.setAttribute('temp', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(temp), 1));
    g.deleteAttribute('uv');
    out.push(g.index ? g.toNonIndexed() : g);
  };
  for (const [shape, temp, x, y, z, w, h, d, tilt] of parts) {
    const taper = shape === 'hull' ? 0.78 : 1;
    const g = shape === 'ball' ? new T.SphereGeometry(0.5, 10, 8).scale(w, h, d) : shape === 'tube' ? new T.CylinderGeometry(0.5, 0.5, 1, 12).scale(w, h, d) : plate(w, h, d, taper);
    if (tilt) g.rotateX(tilt);
    add(g, temp, x, y, z);
    // Panels, hatches and vents on every surface big enough to see from above.
    if (tilt || (shape !== 'box' && shape !== 'hull') || w * d < 0.65 || h < 0.3) continue;
    const top = taper * 0.9;
    for (let i = 0; i < Math.min(16, 3 + w * d * 1.5); i++) {
      const pw = Math.min(w * 0.4, 0.12 + r.next() * 0.5), pd = Math.min(d * 0.4, 0.12 + r.next() * 0.6), hot = r.next() < 0.14;
      add(plate(pw, 0.12, pd), hot ? 1.35 : temp * (0.62 + r.next() * 0.75), x + (r.next() - 0.5) * (w * top - pw), y + h / 2 + 0.02 + r.next() * 0.05, z + (r.next() - 0.5) * (d * top - pd));
    }
  }
  const whole = mergeGeometries(out)!, p = whole.attributes.position, temp = whole.attributes.temp;
  // Heat soaks from engines and vents into the metal around them.
  for (let i = 0; i < p.count; i++) {
    let warm = temp.getX(i);
    if (warm < 1.2) for (const [, hot, x, y, z, w, h, d] of parts) {
      if (hot < 1.4) continue;
      const far = Math.hypot(Math.max(0, Math.abs(p.getX(i) - x) - w / 2), Math.max(0, Math.abs(p.getY(i) - y) - h / 2), Math.max(0, Math.abs(p.getZ(i) - z) - d / 2));
      warm += 0.26 * Math.exp(-far * 3.2);
    }
    temp.setX(i, warm);
  }
  return whole;
}

/** Facing -z, feet at 0, in meters. `legs` swing in turn; `spin` parts turn on the spot. */
export interface BotModel { scale?: number; /** Blown off when it dies: a turret, a roof. */ top?: T.BufferGeometry; body: T.BufferGeometry; leg?: T.BufferGeometry; legX: number; /** Where along the body each pair of legs is. */ legZ?: number[]; /** Its top is a turret: it flies off and drops this far. */ turret?: number; stride: number; hip: number; saw?: T.BufferGeometry }

const Q = Math.PI / 2;
export const MODELS: Record<BotKind, () => BotModel> = {
  trooper: () => ({
    scale: 1.24,
    body: build([['box', 0.75, 0, 1.25, 0, 0.85, 0.75, 0.45], ['box', 0.6, -0.52, 1.2, -0.12, 0.2, 0.7, 0.3], ['box', 0.6, 0.52, 1.25, -0.25, 0.2, 0.3, 0.75], ['box', 0.45, 0.42, 1.3, -0.95, 0.14, 0.16, 1.2], ['ball', 1.5, 0, 1.8, -0.05, 0.42, 0.45, 0.45], ['box', 1.7, 0, 1.35, 0.28, 0.4, 0.4, 0.16]]),
    leg: build([['box', 0.55, 0, -0.45, 0, 0.24, 0.95, 0.28], ['box', 0.5, 0, -0.86, -0.1, 0.26, 0.14, 0.5]]), legX: 0.25, stride: 0.6, hip: 0.92,
  }),
  berserker: () => ({
    scale: 1.1,
    body: build([['box', 0.7, 0, 1.6, 0, 1.25, 0.95, 0.6], ['box', 0.55, -0.85, 1.5, -0.55, 0.28, 0.3, 1.3], ['box', 0.55, 0.85, 1.5, -0.55, 0.28, 0.3, 1.3], ['ball', 1.4, 0, 2.2, -0.05, 0.42, 0.45, 0.45], ['box', 1.9, 0, 1.65, 0.34, 0.6, 0.5, 0.14], ['box', 1.5, 0, 1.5, -0.33, 0.35, 0.35, 0.1]]),
    leg: build([['box', 0.55, 0, -0.55, 0, 0.34, 1.15, 0.4], ['box', 0.5, 0, -1.05, -0.12, 0.36, 0.16, 0.62]]), legX: 0.36, stride: 0.65, hip: 1.12,
    saw: build([['tube', 1.8, 0, 0, 0, 1, 0.1, 1], ['box', 0.7, 0, 0.02, 0, 1.25, 0.12, 0.2], ['box', 0.7, 0, 0.02, 0, 0.2, 0.12, 1.25]]),
  }),
  devastator: () => ({
    body: build([['hull', 0.62, 0, 2, 0.05, 1.8, 1.15, 1.1], ['box', 0.75, -1.4, 2.35, 0.05, 1, 0.7, 1.15], ['box', 0.75, 1.4, 2.35, 0.05, 1, 0.7, 1.15], ['box', 0.55, 1.5, 1.8, -1, 0.42, 0.42, 1.9], ['box', 1.6, 1.5, 1.8, -1.98, 0.3, 0.3, 0.12], ['box', 0.55, -1.5, 1.75, -0.7, 0.36, 0.36, 1.3], ['ball', 1.4, 0, 2.6, -0.2, 0.45, 0.4, 0.45], ['box', 1.7, -0.42, 2.2, 0.62, 0.4, 0.7, 0.2], ['box', 1.7, 0.42, 2.2, 0.62, 0.4, 0.7, 0.2]]),
    leg: build([['box', 0.5, 0, -0.65, 0, 0.52, 1.4, 0.58], ['box', 0.46, 0, -1.3, -0.15, 0.6, 0.2, 0.95]]), legX: 0.5, stride: 0.45, hip: 1.4,
  }),
  strider: () => ({
    body: build([['hull', 0.7, 0, 2.9, 0, 1.3, 0.9, 1.6], ['box', 0.5, 0, 2.3, 0, 2.8, 0.3, 0.35], ['tube', 0.5, 0, 2.75, -1.35, 0.26, 1.5, 0.26, Q], ['ball', 1.5, 0, 3.5, 0.15, 0.5, 0.5, 0.5], ['box', 1.8, 0, 2.9, 0.75, 0.8, 0.45, 0.16]]),
    leg: build([['box', 0.75, 0, -0.1, 0.55, 0.36, 0.42, 1.5, 0.25], ['box', 0.6, 0, -1.1, 0.75, 0.26, 1.95, 0.32, 0.55], ['box', 0.6, 0, -2.05, -0.1, 0.7, 0.2, 1.6]]), legX: 1.35, stride: 0.5, hip: 2.2,
  }),
  hulk: () => ({
    body: build([['hull', 0.55, 0, 2.7, 0, 2.7, 1.8, 1.9], ['box', 0.68, -1.65, 3, 0, 0.95, 1, 1.3], ['box', 0.68, 1.65, 3, 0, 0.95, 1, 1.3], ['box', 0.5, -1.7, 2.2, -1, 0.7, 0.7, 1.7], ['box', 0.5, -1.95, 2.15, -2.05, 0.2, 0.6, 0.6], ['box', 0.5, -1.45, 2.15, -2.05, 0.2, 0.6, 0.6], ['tube', 0.6, 1.7, 2.3, -1.2, 0.6, 2.1, 0.6, Q], ['box', 1.1, 0, 3.72, -0.35, 0.8, 0.35, 0.6], ['tube', 2.2, -0.6, 3.4, 0.85, 0.62, 1.1, 0.62], ['tube', 2.2, 0.6, 3.4, 0.85, 0.62, 1.1, 0.62]]),
    leg: build([['box', 0.45, 0, -0.85, 0, 0.85, 1.8, 0.95], ['box', 0.42, 0, -1.7, -0.2, 1, 0.3, 1.5]]), legX: 0.8, stride: 0.38, hip: 1.85,
  }),
  tank: () => ({
    body: build([['box', 0.42, -1.7, 0.75, 0, 0.95, 1.4, 5.6], ['box', 0.42, 1.7, 0.75, 0, 0.95, 1.4, 5.6], ...Array.from({ length: 7 }, (_, i): Part => ['box', 0.75, i % 2 ? 1.7 : -1.7, 1.46, -2.4 + i * 0.8, 0.95, 0.08, 0.3]), ['box', 0.55, 0, 1.3, 0.1, 2.6, 1.1, 5], ['box', 2, -0.65, 1.9, 2.2, 0.8, 0.14, 0.9], ['box', 2, 0.65, 1.9, 2.2, 0.8, 0.14, 0.9]]),
    top: build([['hull', 0.5, 0, 2.3, 0.1, 2.5, 1, 2.8], ['box', 0.62, 0, 2.95, 0.5, 1, 0.35, 1], ['tube', 0.6, 0, 2.35, -2.5, 0.42, 3.6, 0.42, Q], ['box', 1.4, 0, 2.35, -4.25, 0.6, 0.6, 0.5]]),
    legX: 0, stride: 0, hip: 0, turret: 1.3,
  }),
  fabricator: () => ({
    body: build([
      ['box', 0.34, 0, 0.35, 0, 8, 0.7, 7], ['hull', 0.42, 0, 2.1, 0.4, 6.4, 3.2, 5.4],
      ['hull', 0.44, -2.1, 1.7, -2.4, 1.3, 2.9, 1.5], ['hull', 0.44, 2.1, 1.7, -2.4, 1.3, 2.9, 1.5], // the two towers beside the door
      ['box', 1.5, 0, 1.3, -2.45, 2.7, 2, 0.2], ['box', 0.36, 0, 0.55, -4, 2.8, 0.3, 2.2, 0.16], // glowing door and its ramp
      ...[-1, 1].flatMap((s): Part[] => [
        ['tube', 0.6, s * 3.5, 1.3, 0.6, 1.1, 4.2, 1.1, Q], ['box', 0.75, s * 3.5, 1.5, -0.8, 1.3, 1.2, 0.3], ['box', 0.75, s * 3.5, 1.5, 1.9, 1.3, 1.2, 0.3],
      ]),
    ]),
    top: build([
      ['hull', 0.5, 0, 4, 0.7, 3.6, 0.8, 3.4], ['tube', 0.5, -1.2, 5.1, -0.3, 0.12, 2.4, 0.12], ['box', 1.4, 0, 4.42, -0.4, 1.8, 0.1, 0.22],
      ...[-1, 1].flatMap((s): Part[] => [['tube', 0.62, s * 1.15, 4.7, 1.5, 1.25, 1.5, 1.25], ['tube', 2.4, s * 1.15, 5.47, 1.5, 0.85, 0.08, 0.85]]),
    ]),
    legX: 0, stride: 0, hip: 0,
  }),
  // The largest thing the Automatons send: a walking gun platform with troops inside.
  factory: () => ({
    body: build([
      ['hull', 0.5, 0, 5.6, 0.6, 4.6, 3, 9.6], ['box', 0.4, 0, 4.2, 0.6, 3, 1, 7.6],
      ['hull', 0.62, 0, 5.3, -5.6, 2.6, 1.9, 2.6], ['box', 0.5, 0, 6.3, -5.4, 2, 0.4, 1.8], ['box', 1.7, 0, 5.5, -6.95, 1.6, 0.4, 0.2], // the head, with its eyes
      ...[-1, 1].flatMap((s): Part[] => [
        ['tube', 0.7, s * 1.55, 4.7, -6.6, 0.7, 2.6, 0.7, Q], ['box', 1.6, s * 1.55, 4.7, -7.95, 0.5, 0.5, 0.2], // chin guns
        ['box', 0.55, s * 2.7, 5.9, -3, 1.3, 1.5, 2.6], ['box', 0.55, s * 2.7, 5.9, 3.7, 1.3, 1.5, 2.6], // hips
        ['box', 0.66, s * 2.15, 7.15, 0.4, 0.7, 0.3, 5.4], ['tube', 2.3, s * 1.2, 6.9, 5, 1.1, 1.2, 1.1],
      ]),
      ['box', 1.9, 0, 5.6, 5.5, 2.6, 0.9, 0.2],
    ]),
    top: build([['hull', 0.58, 0, 7.8, 1, 3, 1.3, 3.4], ['tube', 0.66, 0, 7.9, -2.7, 0.62, 5.4, 0.62, Q], ['box', 0.75, 0, 7.9, -1.1, 1, 1, 1.2], ['box', 1.5, 0, 7.9, -5.4, 0.9, 0.9, 0.7], ['box', 1.4, 0.7, 8.5, 1.6, 0.6, 0.2, 0.6]]),
    leg: build([['hull', 0.6, 0, -0.9, 0, 1.2, 2.6, 1.5], ['box', 0.8, 0, -2.1, -0.1, 1.35, 0.9, 1.7], ['box', 0.5, 0, -3.6, 0, 0.9, 2.6, 1.1], ['box', 0.55, 0, -4.95, -0.2, 1.9, 0.5, 2.5]]),
    legX: 3.7, legZ: [-3, 3.7], stride: 2.4, hip: 5.2, turret: 5.6,
  }),
};

/** The diver who called, with a cape. */
export const DIVER = (): BotModel => ({
  scale: 1.25,
  body: build([['box', 1, 0, 1.2, 0, 0.72, 0.72, 0.4], ['ball', 1.7, 0, 1.78, 0, 0.4, 0.42, 0.42], ['box', 0.45, 0, 1.1, 0.42, 0.9, 1, 0.08, 0.35], ['box', 0.9, 0.4, 1.3, -0.3, 0.2, 0.2, 0.7], ['box', 0.4, 0.3, 1.35, -0.7, 0.12, 0.14, 1]]),
  leg: build([['box', 0.85, 0, -0.42, 0, 0.26, 0.9, 0.3]]), legX: 0.2, stride: 0.8, hip: 0.88,
});
