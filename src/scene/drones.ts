import * as T from 'three/webgpu';
import { Fn, attribute, float, smoothstep, time, vec3 } from 'three/tsl';
import type { DogId } from '../game/config';
import { block, plate, rect, turned } from './gear';
import { Batch, coating, type Coat } from './paint';

// The five Guard Dogs and their backpacks. One meter is one unit, nose toward -z, and zero is the middle of the drone.

type P3 = [number, number, number];
const CHAR: Coat = { hex: 0x2c2e31, rough: 0.5, metal: 0.35, worn: 0.75 }, DARK: Coat = { hex: 0x17181a, rough: 0.55, metal: 0.3, worn: 0.5 }, PIT: Coat = { hex: 0x050506, rough: 0.8, metal: 0, worn: 0 };
const PALE: Coat = { hex: 0xb9bcb8, rough: 0.42, metal: 0.5, worn: 0.3 }, STEEL: Coat = { hex: 0x9a9f9f, rough: 0.28, metal: 0.95, worn: 0.2 }, GOLD: Coat = { hex: 0xc28a2e, rough: 0.28, metal: 0.95, worn: 0.3 }, AMBER: Coat = { hex: 0xb8761a, rough: 0.55, metal: 0.1, worn: 0.4 }, GLASS: Coat = { hex: 0x04060a, rough: 0.08, metal: 0.2, worn: 0 };
const lamp = (hex: number, glow: number): Coat => ({ hex, glow, rough: 0.6, metal: 0, worn: 0 });

/** What each one is known by from behind: its color, how brightly it burns, and its number in the race. */
export const BREED: Record<DogId, { hex: number; lamp: number; number: string; back: string }> = {
  guarddog: { hex: 0xd8dad4, lamp: 0xffe9c4, number: '1', back: '#d9dcd6' }, rover: { hex: 0xe3b912, lamp: 0xffc21a, number: '2', back: '#f0c416' }, hotdog: { hex: 0xc8371a, lamp: 0xff4a18, number: '3', back: '#e2502a' },
  k9: { hex: 0x2f6fc4, lamp: 0x3f9dff, number: '4', back: '#4d97f0' }, dogbreath: { hex: 0x3f8f3a, lamp: 0x55ff5a, number: '5', back: '#5ccf55' },
};

/** Round and upright, through [height, radius] steps. */
const upright = (steps: [number, number][], x: number, y: number, z: number, sides = 20) => turned(steps, 0, 0, sides).rotateZ(Math.PI / 2).translate(x, y, z);
/** Round, lying along the way it looks; more is further back. */
const lying = (steps: [number, number][], x: number, y: number, z: number, sides = 20) => turned(steps, 0, 0, sides).rotateY(-Math.PI / 2).translate(x, y, z);
/** Cut to an outline seen from above, [x, z]. */
const slab = (outline: [number, number][], y: number, thick: number, bevel = 0.012) => plate(outline.map(([x, z]) => ({ x, y: -z })), thick, y, bevel).rotateX(-Math.PI / 2);
/** Cut to an outline seen from its right-hand side, [z, y]. */
const side = (outline: [number, number][], x: number, thick: number, bevel = 0.01) => plate(outline.map(([z, y]) => ({ x: -z, y })), thick, 0, bevel).rotateY(Math.PI / 2).translate(x, 0, 0);
const both = (f: (s: number) => T.BufferGeometry[]) => [-1, 1].flatMap(f);
/** An outline for the right-hand side, or for the left. */
const flip = (s: number, half: [number, number][]): [number, number][] => (s > 0 ? half : half.map(([x, z]): [number, number] => [-x, z]).reverse());
/** An outline and its mirror image. */
const whole = (half: [number, number][]): [number, number][] => [...half, ...half.map(([x, z]): [number, number] => [-x, z]).reverse()];

/** Where the four engines are. */
export const ENGINES: P3[] = [[-0.33, 0.045, -0.13], [0.33, 0.045, -0.13], [-0.3, 0.075, 0.33], [0.3, 0.075, 0.33]];
/** Where the flames come out, and the muzzle of each gun, seen from the neck that turns it. */
const NOZZLE = -0.175, NECK: P3 = [0, -0.11, 0.02];
export const MUZZLE: Record<DogId, P3> = { guarddog: [0, -0.2, -0.47], rover: [0, -0.2, -0.6], hotdog: [0, -0.19, -0.56], k9: [0, -0.2, -0.56], dogbreath: [0, -0.2, -0.52] };

function airframe(b: Batch, dog: DogId): void {
  const own = BREED[dog], color: Coat = { hex: own.hex, rough: 0.5, metal: 0.1, worn: 0.6 };
  // The body: flat, six-sided, with a thinner deck on top of it.
  b.add(CHAR, slab(whole([[0.13, -0.33], [0.225, -0.24], [0.225, -0.02], [0.15, 0.1], [0.15, 0.27], [0.1, 0.33]]), 0.02, 0.115, 0.02));
  b.add(DARK, slab(whole([[0.1, -0.26], [0.165, -0.2], [0.165, -0.03], [0.11, 0.06], [0.11, 0.22], [0.07, 0.27]]), 0.085, 0.03, 0.01), slab(whole([[0.12, -0.2], [0.17, -0.12], [0.1, 0.16]]), -0.05, 0.04));
  b.add(color, block(0, 0.103, -0.2, 0.2, 0.012, 0.045, 0.004), ...both((s) => [slab(flip(s, [[0.055, -0.13], [0.1, -0.13], [0.1, 0], [0.055, 0.05]]), 0.103, 0.012, 0.004)]));
  b.add(CHAR, block(0, 0.105, 0.17, 0.13, 0.03, 0.13, 0.012)); // where the backpack takes hold of it
  b.add(STEEL, ...both((s) => [block(s * 0.045, 0.125, 0.17, 0.02, 0.02, 0.09, 0.005)]));
  // The back: vents, two lamps in its own color, and a plate for its number.
  b.add(DARK, block(0, 0.02, 0.335, 0.2, 0.085, 0.03, 0.01)); b.add(PIT, ...[-0.012, 0.012, 0.036].map((y) => block(0, 0.004 + y, 0.352, 0.1, 0.01, 0.006, 0.001)));
  b.add(lamp(own.lamp, 4.5), ...both((s) => [block(s * 0.075, 0.02, 0.353, 0.026, 0.05, 0.01, 0.003)]));
  // The face.
  const face = (o: [number, number][], z: number, thick: number, bevel: number) => plate(o.map(([x, y]) => ({ x: -x, y })), thick, 0, bevel).rotateY(Math.PI).translate(0, 0, z);
  b.add(CHAR, face([[-0.215, -0.035], [-0.165, -0.075], [0.165, -0.075], [0.215, -0.035], [0.215, 0.045], [0.165, 0.09], [-0.165, 0.09], [-0.215, 0.045]], -0.33, 0.05, 0.014));
  b.add({ ...CHAR, hex: 0x3d4045 }, face([[-0.19, -0.03], [-0.15, -0.06], [0.15, -0.06], [0.19, -0.03], [0.19, 0.04], [0.15, 0.074], [-0.15, 0.074], [-0.19, 0.04]], -0.358, 0.022, 0.006));
  const eye = (x: number, y: number, r: number) => { b.add(PIT, lying([[-0.004, 0], [-0.004, r], [0.02, r]], x, y, -0.37)); b.add(GLASS, new T.SphereGeometry(r * 0.86, 20, 12).scale(1, 1, 0.5).translate(x, y, -0.372)); };
  eye(0, 0.008, 0.05); eye(-0.118, 0.034, 0.024); eye(-0.118, -0.026, 0.022); eye(0.115, 0.004, 0.031);
  b.add(GOLD, lying([[-0.018, 0.05], [-0.018, 0.059], [0.012, 0.062], [0.012, 0.05]], 0, 0.008, -0.37, 28));
  b.add({ ...STEEL, hex: 0x55585a }, lying([[-0.012, 0.031], [-0.012, 0.036], [0.01, 0.038]], 0.115, 0.004, -0.37), lying([[-0.012, 0.024], [-0.012, 0.028], [0.01, 0.03]], -0.118, 0.034, -0.37), lying([[-0.012, 0.022], [-0.012, 0.026], [0.01, 0.028]], -0.118, -0.026, -0.37));
  b.add(lamp(own.lamp, 5), new T.SphereGeometry(0.017, 12, 8).translate(0, 0.008, -0.39));
  b.add(AMBER, block(-0.17, 0.066, -0.371, 0.026, 0.006, 0.006, 0.001), block(0.17, 0.066, -0.371, 0.026, 0.006, 0.006, 0.001));
  // Four arms and four engines.
  b.add(CHAR, ...both((s) => [
    block(s * 0.245, 0.03, -0.13, 0.1, 0.075, 0.13, 0.014), // front
    slab(flip(s, [[0.1, 0.12], [0.27, 0.26], [0.27, 0.38], [0.1, 0.27]]), 0.045, 0.07, 0.012),
  ]));
  b.add(DARK, ...both((s) => [block(s * 0.245, 0.072, -0.13, 0.05, 0.02, 0.07, 0.006), block(s * 0.17, 0.09, 0.23, 0.05, 0.02, 0.07, 0.006)]));
  for (const [x, y, z] of ENGINES) {
    b.add(CHAR, upright([[-0.085, 0], [-0.085, 0.066], [-0.07, 0.083], [0.06, 0.092], [0.066, 0.092], [0.066, 0.086], [0.082, 0.086]], x, y, z, 24), upright([[0.08, 0.086], [0.08, 0.09], [0.12, 0.08], [0.13, 0.07], [0.13, 0.058], [0.11, 0.055]], x, y, z, 24));
    b.add(PALE, upright([[0.066, 0.085], [0.066, 0.0895], [0.08, 0.0895], [0.08, 0.085]], x, y, z, 24));
    b.add(DARK, ...both((s) => [block(x + s * 0.088, y - 0.005, z, 0.014, 0.075, 0.05, 0.004)]), block(x, y - 0.005, z + 0.089, 0.05, 0.075, 0.014, 0.004));
    b.add(color, block(x, y + 0.03, z + 0.093, 0.05, 0.018, 0.01, 0.003));
    b.add(AMBER, ...[0.8, 2.4, 3.9, 5.5].map((a) => block(0, 0, 0.0875, 0.03, 0.009, 0.004, 0.001).rotateX(-0.24).rotateY(a).translate(x, y + 0.1, z)));
    b.add({ ...PALE, hex: 0xd2d2cc, metal: 0.55, rough: 0.35 }, upright([[-0.205, 0.04], [-0.205, 0.045], [-0.09, 0.072], [-0.085, 0.072], [-0.085, 0]], x, y, z, 24));
    b.add(lamp(0xb9a4ff, 3), upright([[-0.198, 0], [-0.198, 0.04]], x, y, z, 14));
    // The fan: a dark well, and a grille over it.
    b.add(PIT, upright([[0.1, 0.057], [0.1, 0]], x, y, z)); 
    b.add(STEEL, upright([[0.121, 0.05], [0.121, 0.06], [0.133, 0.06], [0.133, 0.05], [0.121, 0.05]], x, y, z), upright([[0.12, 0.018], [0.132, 0.018], [0.134, 0]], x, y, z, 12), ...[0, 1, 2, 3, 4].map((i) => block(0.034, 0, 0, 0.04, 0.008, 0.008, 0.001).rotateY((i * 2 * Math.PI) / 5 + x).translate(x, y + 0.126, z)));
  }
}

function weapon(b: Batch, dog: DogId): void {
  // The neck: a joint that turns, and one that nods.
  b.add(DARK, upright([[-0.03, 0], [-0.03, 0.045], [0.05, 0.045], [0.05, 0]], 0, 0, 0), block(0, -0.075, 0.01, 0.13, 0.03, 0.17, 0.01));
  b.add(CHAR, ...both((s) => [turned([[-0.016, 0], [-0.016, 0.034], [0.016, 0.034], [0.016, 0]], 0, 0, 16).translate(s * 0.05, -0.04, 0)]));
  b.add(STEEL, ...both((s) => [turned([[-0.004, 0], [-0.004, 0.014], [0.004, 0.014], [0.004, 0]], 0, 0, 10).translate(s * 0.067, -0.04, 0)]));
  const y = -0.17;
  if (dog === 'guarddog') {
    b.add(DARK, side([[-0.12, 0.075], [0.12, 0.075], [0.12, -0.06], [0.05, -0.085], [-0.12, -0.085]], 0, 0.115, 0.014).translate(0, y, 0), ...both((s) => [block(s * 0.044, y - 0.005, -0.24, 0.022, 0.105, 0.26, 0.006)]), block(0, y + 0.052, -0.24, 0.1, 0.018, 0.26, 0.006), block(0, y - 0.062, -0.24, 0.1, 0.018, 0.26, 0.006));
    b.add({ hex: 0x7a4526, rough: 0.5, metal: 0.5, worn: 0.8 }, block(0, y - 0.005, -0.367, 0.108, 0.125, 0.012, 0.004)); b.add(PIT, block(0, y - 0.005, -0.374, 0.07, 0.08, 0.004, 0));
    b.add(STEEL, lying([[-0.47, 0], [-0.47, 0.014], [-0.4, 0.014], [-0.4, 0.01], [-0.1, 0.01]], 0, y, 0, 12));
    b.add(PALE, side([[0.1, 0.055], [0.33, 0.045], [0.33, -0.05], [0.27, -0.05], [0.25, -0.012], [0.1, -0.025]], 0, 0.055, 0.008).translate(0, y, 0), block(0, y + 0.062, 0.16, 0.03, 0.022, 0.12, 0.005), ...both((s) => [block(s * 0.057, y + 0.02, -0.11, 0.006, 0.05, 0.08, 0.002)]));
    b.add(CHAR, side([[0.14, -0.02], [0.2, -0.02], [0.225, -0.2], [0.165, -0.21]], 0, 0.042, 0.008).translate(0, y, 0)); // magazine
    b.add(PIT, ...both((s) => [0, 1, 2].map((i) => block(s * 0.056, y + 0.028 - i * 0.035, -0.25, 0.003, 0.012, 0.18, 0))).flat());
  } else if (dog === 'rover') {
    const yellow: Coat = { hex: 0xd3a80a, rough: 0.5, metal: 0.05, worn: 0.9 };
    b.add(yellow, block(0, y - 0.01, -0.28, 0.1, 0.15, 0.42, 0.016)); b.add({ ...yellow, hex: 0xa88405 }, block(0, y - 0.01, -0.28, 0.108, 0.02, 0.3, 0.004));
    b.add(STEEL, ...[-0.075, 0.0].map((z) => block(0, y - 0.01, z, 0.12, 0.175, 0.016, 0.005)), ...both((s) => [block(s * 0.056, y + 0.03, -0.037, 0.012, 0.03, 0.09, 0.003), block(s * 0.05, y + 0.06, -0.535, 0.01, 0.01, 0.1, 0.002), block(s * 0.05, y - 0.08, -0.535, 0.01, 0.01, 0.1, 0.002)]));
    b.add(GOLD, block(0, y - 0.01, -0.495, 0.108, 0.158, 0.014, 0.004), side([[-0.02, 0.0], [0.1, 0.014], [0.12, -0.02], [0.03, -0.05], [-0.02, -0.07]], 0, 0.125, 0.012).translate(0, y, 0));
    b.add({ hex: 0x7b7466, rough: 0.4, metal: 0.8, worn: 0.6 }, block(0, y + 0.062, -0.588, 0.115, 0.012, 0.012, 0.003), block(0, y - 0.082, -0.588, 0.115, 0.012, 0.012, 0.003), ...both((s) => [block(s * 0.055, y - 0.01, -0.588, 0.012, 0.15, 0.012, 0.003)]));
    b.add(lamp(0xffd23a, 5), new T.SphereGeometry(0.026, 14, 10).translate(0, y - 0.01, -0.515));
    b.add(DARK, block(0, y - 0.004, 0.19, 0.085, 0.12, 0.26, 0.014), ...[0, 1, 2, 3].map((i) => block(0, y + 0.062, 0.1 + i * 0.055, 0.06, 0.02, 0.03, 0.005)));
    b.add({ hex: 0x151412, rough: 0.6, metal: 0.1, tile: 'hazard', worn: 0.3 }, ...both((s) => [block(s * 0.0445, y - 0.03, 0.2, 0.004, 0.045, 0.2, 0.001)]));
    // A skull on a shield.
    const badge = (o: [number, number][], out: number, coat: Coat) => b.add(coat, ...both((s) => [side(o.map(([z, h]): [number, number] => [z - 0.17, h + y]), s * out, 0.004, 0.001)]));
    badge([[-0.034, 0.045], [0.034, 0.045], [0.034, -0.02], [0, -0.055], [-0.034, -0.02]], 0.0515, { ...DARK, hex: 0x25272a }); badge([[-0.02, 0.03], [0.02, 0.03], [0.026, 0.008], [0.013, -0.01], [0.012, -0.028], [-0.012, -0.028], [-0.013, -0.01], [-0.026, 0.008]], 0.054, PALE);
    badge([[-0.016, 0.012], [-0.005, 0.012], [-0.005, 0.001], [-0.016, 0.001]], 0.0562, PIT); badge([[0.005, 0.012], [0.016, 0.012], [0.016, 0.001], [0.005, 0.001]], 0.0562, PIT);
  } else if (dog === 'hotdog') {
    const olive: Coat = { hex: 0x474a2c, rough: 0.6, metal: 0.15, worn: 0.7 };
    b.add(olive, side([[-0.26, 0.05], [-0.2, 0.082], [0.16, 0.082], [0.2, 0.04], [0.2, -0.03], [0.12, -0.05], [-0.2, -0.055], [-0.26, -0.03]], 0, 0.12, 0.018).translate(0, y, 0), ...[-0.17, -0.09, -0.01].map((z) => side([[z - 0.02, 0.07], [z + 0.03, 0.07], [z + 0.01, 0.105], [z - 0.02, 0.105]], 0, 0.09, 0.006).translate(0, y, 0)));
    b.add({ ...olive, hex: 0x34371f }, ...both((s) => [0, 1, 2, 3, 4].map((i) => block(0, 0, 0, 0.008, 0.016, 0.055, 0.002).rotateX(0.7).translate(s * 0.061, y + 0.012, -0.18 + i * 0.08))).flat());
    b.add(CHAR, lying([[-0.5, 0.028], [-0.5, 0.044], [-0.24, 0.05], [-0.24, 0]], 0, y + 0.02, 0, 16)); b.add(PIT, ...[0, 1, 2, 3].flatMap((i) => [0.5, 1.57, 2.64, 3.7, 4.71, 5.8].map((a) => block(0.0475, 0, 0, 0.004, 0.018, 0.034, 0.001).rotateZ(a).translate(0, y + 0.02, -0.29 - i * 0.055))));
    b.add(GOLD, lying([[-0.535, 0.03], [-0.535, 0.05], [-0.5, 0.05], [-0.5, 0.03]], 0, y + 0.02, 0, 12), block(0, y - 0.045, -0.53, 0.018, 0.07, 0.03, 0.004));
    b.add(lamp(0xff7a1e, 4), new T.SphereGeometry(0.013, 10, 8).translate(0, y - 0.02, -0.552));
    b.add(STEEL, lying([[-0.13, 0], [-0.13, 0.025], [-0.1, 0.042], [0.2, 0.042], [0.23, 0.025], [0.23, 0]], 0, y - 0.085, 0, 18)); b.add({ hex: 0xb02a14, rough: 0.45, metal: 0.2, worn: 0.6 }, lying([[0.02, 0.0425], [0.02, 0.0445], [0.12, 0.0445], [0.12, 0.0425]], 0, y - 0.085, 0, 18), block(0, y + 0.02, 0.205, 0.09, 0.05, 0.02, 0.006));
  } else if (dog === 'k9') {
    const blue: Coat = { hex: 0x24579c, rough: 0.45, metal: 0.3, worn: 0.7 };
    b.add(DARK, side([[-0.2, 0.07], [0.13, 0.085], [0.13, -0.02], [0.02, -0.09], [-0.2, -0.09]], 0, 0.12, 0.014).translate(0, y, 0), block(0, y + 0.055, -0.33, 0.075, 0.02, 0.28, 0.005), block(0, y - 0.068, -0.33, 0.085, 0.04, 0.28, 0.008), block(0, y, 0.22, 0.095, 0.1, 0.13, 0.012));
    b.add(blue, ...both((s) => [side([[-0.2, 0.045], [0.12, 0.06], [0.12, 0.05], [-0.2, 0.033]], s * 0.061, 0.006, 0.002).translate(0, y, 0), block(s * 0.049, y, 0.22, 0.006, 0.1, 0.02, 0.002)]), block(0, y - 0.01, -0.475, 0.09, 0.15, 0.022, 0.006), block(0, y + 0.02, 0.288, 0.07, 0.05, 0.012, 0.004));
    b.add({ ...STEEL, rough: 0.4 }, lying(Array.from({ length: 41 }, (_, i): [number, number] => [-0.46 + i * 0.0065, i % 2 ? 0.036 : 0.029]), 0, y, 0, 18)); b.add(PALE, ...both((s) => [block(s * 0.044, y - 0.068, -0.33, 0.004, 0.018, 0.2, 0.001)]));
    b.add({ hex: 0xc7795a, rough: 0.35, metal: 0.9, worn: 0.2 }, ...[0, 1, 2].map((i) => block(0, 0.02, 0, 0.01, 0.01, 0.08, 0.002).rotateZ((i * 2 * Math.PI) / 3).translate(0, y, -0.52))); b.add(lamp(0x7fc4ff, 5), new T.SphereGeometry(0.016, 10, 8).translate(0, y, -0.5), ...both((s) => [block(s * 0.0622, y - 0.03, -0.06, 0.003, 0.014, 0.11, 0)]));
  } else {
    b.add(CHAR, side([[-0.16, 0.06], [-0.1, 0.08], [0.17, 0.08], [0.2, 0.04], [0.2, -0.05], [-0.1, -0.06], [-0.16, -0.03]], 0, 0.125, 0.016).translate(0, y, 0), ...[0, 1, 2].map((i) => block(0, y + 0.085, -0.06 + i * 0.08, 0.085, 0.02, 0.04, 0.005)));
    b.add({ ...DARK, metal: 0.6 }, lying([[-0.45, 0], [-0.45, 0.024], [-0.15, 0.028], [-0.15, 0]], 0, y + 0.02, 0, 16), lying([[-0.4, 0], [-0.4, 0.017], [-0.15, 0.017], [-0.15, 0]], 0, y - 0.04, 0, 14));
    b.add({ hex: 0x1f6b2c, rough: 0.4, metal: 0.3, worn: 0.6 }, lying([[-0.52, 0.02], [-0.52, 0.034], [-0.43, 0.036], [-0.42, 0.028], [-0.42, 0]], 0, y + 0.02, 0, 16), lying([[-0.44, 0], [-0.44, 0.021], [-0.38, 0.023], [-0.38, 0]], 0, y - 0.04, 0, 14), ...both((s) => [block(s * 0.063, y + 0.03, 0.03, 0.006, 0.022, 0.2, 0.002)]));
    b.add({ hex: 0xc9a80f, rough: 0.45, metal: 0.1, worn: 0.7 }, lying([[-0.1, 0], [-0.1, 0.03], [-0.07, 0.048], [0.16, 0.048], [0.19, 0.03], [0.19, 0]], 0, y - 0.09, 0, 18)); b.add(DARK, ...[-0.03, 0.09].map((z) => lying([[z, 0.0482], [z, 0.052], [z + 0.03, 0.052], [z + 0.03, 0.0482]], 0, y - 0.09, 0, 18)));
    b.add(lamp(0x5dff62, 3.5), new T.SphereGeometry(0.014, 10, 8).translate(0, y + 0.02, -0.505), block(0, y + 0.02, 0.202, 0.05, 0.016, 0.006, 0.001));
  }
}

const flameLevel = (name: string) => attribute(name, 'vec2') as unknown as T.Node<'vec2'>;
/** Purple, forked, and never still. `strip` is how far down the flame and where around it. */
function flame(): T.MeshBasicNodeMaterial {
  const m = new T.MeshBasicNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }), at = flameLevel('strip'), down = at.x, flick = time.mul(37).add(at.y.mul(9)).sin().mul(0.12).add(time.mul(61).add(at.y.mul(5)).sin().mul(0.08));
  m.colorNode = Fn(() => {
    const fork = at.y.mul(9.42).sin().mul(0.22).add(0.78), body = smoothstep(fork.add(flick), float(0), down);
    return vec3(0.62, 0.17, 2.1).mul(body.pow(1.5)).add(vec3(1.3, 0.95, 2.2).mul(smoothstep(0.3, 0, down).pow(2)));
  })();
  return m;
}
function flames(): T.BufferGeometry {
  const at: number[] = [], strip: number[] = [], SIDES = 14, RINGS = 5, LONG = 0.19;
  for (const [x, y, z] of ENGINES) for (let j = 0; j < RINGS; j++) for (let i = 0; i < SIDES; i++) {
    const c = (a: number, d: number) => { const w = (a / SIDES) * 2 * Math.PI, r = 0.036 * (1 + 0.25 * Math.sin(d * Math.PI)) * (1 - d * 0.72); at.push(x + Math.cos(w) * r, y - 0.2 - d * LONG - NOZZLE, z + Math.sin(w) * r); strip.push(d, a / SIDES); };
    const [d0, d1] = [j / RINGS, (j + 1) / RINGS];
    c(i, d0); c(i, d1); c(i + 1, d1); c(i, d0); c(i + 1, d1); c(i + 1, d0);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(at), 3)); g.setAttribute('strip', new T.BufferAttribute(new Float32Array(strip), 2));
  return g;
}

/** The number on its back, for the race. */
export function numberPlate(text: string, ink: string, ground = '#141516'): T.MeshStandardMaterial {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 128;
  g.fillStyle = ground; g.fillRect(0, 0, 128, 128); g.strokeStyle = ink; g.lineWidth = 7; g.strokeRect(9, 9, 110, 110);
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 104px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; g.fillText(text, 64, 71);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return new T.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22 });
}

export class Kennel {
  readonly coat = coating(false);
  private fire = flame();
  private burning = flames();
  private skins = new Map<DogId, { body: T.BufferGeometry; gun: T.BufferGeometry; plate: T.Material }>();
  private square = new T.PlaneGeometry(0.1, 0.1).rotateX(-Math.PI / 2);
  skin(dog: DogId) {
    let s = this.skins.get(dog);
    if (!s) { const body = new Batch(), gun = new Batch(); airframe(body, dog); weapon(gun, dog); this.skins.set(dog, s = { body: body.build(), gun: gun.build(), plate: numberPlate(BREED[dog].number, BREED[dog].back) }); }
    return s;
  }
  drone(dog: DogId): Drone { return new Drone(dog, this.skin(dog), this.coat, this.fire, this.burning, this.square); }
}

/** One Guard Dog in the air. */
export class Drone {
  readonly group = new T.Group();
  /** Everything but where it is: it leans and shakes in here. */
  readonly frame = new T.Group();
  readonly gun = new T.Group();
  private fire: T.Mesh;
  constructor(readonly dog: DogId, skin: { body: T.BufferGeometry; gun: T.BufferGeometry; plate: T.Material }, coat: T.Material, fire: T.Material, burning: T.BufferGeometry, square: T.BufferGeometry) {
    const body = new T.Mesh(skin.body, coat), gun = new T.Mesh(skin.gun, coat), number = new T.Mesh(square, skin.plate);
    body.castShadow = gun.castShadow = true; body.receiveShadow = gun.receiveShadow = true;
    number.position.set(0, 0.112, -0.09); this.gun.position.set(...NECK); this.gun.add(gun);
    this.fire = new T.Mesh(burning, fire); this.fire.position.y = NOZZLE; this.fire.renderOrder = 6;
    this.frame.add(body, number, this.gun, this.fire); this.group.add(this.frame);
  }
  /** How hard the engines work, 0 to 1.5 or so. */
  set thrust(v: number) { this.fire.visible = v > 0.02; this.fire.scale.set(0.8 + 0.25 * v, 0.25 + v, 0.8 + 0.25 * v); }
  muzzle(out = new T.Vector3()): T.Vector3 { return this.gun.localToWorld(out.set(...MUZZLE[this.dog])); }
}

/** The backpack it lives on, standing up with its back toward +z and its bottom at zero. */
export function kennelPack(dog: DogId): T.BufferGeometry {
  const b = new Batch(), own = BREED[dog], W = 0.24, H = 0.62, edge: Coat = dog === 'k9' ? { hex: 0x24579c, rough: 0.45, metal: 0.3, worn: 0.6 } : CHAR;
  b.add(DARK, plate(rect(0, 0.36, W, H / 2, 0.035), 0.2, 0, 0.02)); b.add(edge, ...both((s) => [block(s * (W - 0.012), 0.36, 0.03, 0.045, H * 0.96, 0.19, 0.012)]), block(0, 0.36 + H / 2 - 0.02, 0.02, 0.36, 0.06, 0.2, 0.012));
  b.add(CHAR, block(0, 0.35, 0.115, 0.075, H * 0.92, 0.05, 0.01), turned([[-0.14, 0], [-0.14, 0.032], [0.14, 0.032], [0.14, 0]], 0.36 + H / 2 + 0.012, 0.03, 16));
  if (dog === 'guarddog') b.add(CHAR, ...both((s) => [0, 1, 2, 3].map((i) => block(s * 0.115, 0.13 + i * 0.145, 0.115, 0.13, 0.12, 0.05, 0.012))).flat()); // magazines
  else { b.add(PIT, ...both((s) => [block(s * 0.115, 0.35, 0.1, 0.12, H * 0.86, 0.02, 0)])); b.add(STEEL, ...both((s) => Array.from({ length: 8 }, (_, i) => block(s * 0.115, 0.115 + i * 0.066, 0.118, 0.11, 0.022, 0.02, 0.006)))); }
  b.add({ hex: 0xc9a80f, rough: 0.5, metal: 0.1, worn: 0.5 }, ...both((s) => [block(s * 0.115, 0.075, 0.118, 0.1, 0.014, 0.022, 0.003)]), block(0, 0.63, 0.142, 0.06, 0.02, 0.006, 0.001));
  b.add(STEEL, block(0, 0.012, 0.06, 0.34, 0.02, 0.02, 0.006), ...both((s) => [block(s * 0.17, 0.03, 0.06, 0.02, 0.05, 0.02, 0.006)]), block(0, 0.7, 0.02, 0.12, 0.014, 0.08, 0.004));
  if (dog === 'rover') b.add(lamp(0xffcf1c, 2.4), ...both((s) => [block(s * 0.262, 0.33, 0.06, 0.016, 0.4, 0.05, 0.004)]));
  if (dog === 'k9') b.add({ hex: 0x101113, rough: 0.7, metal: 0, worn: 0 }, ...both((s) => [new T.TubeGeometry(new T.CatmullRomCurve3([[s * 0.22, 0.6, 0.12], [s * 0.3, 0.5, 0.13], [s * 0.32, 0.3, 0.13], [s * 0.28, 0.1, 0.12], [s * 0.2, 0.06, 0.1]].map((p) => new T.Vector3(...(p as P3)))), 20, 0.013, 8)]));
  if (dog === 'hotdog' || dog === 'dogbreath') {
    const red = dog === 'hotdog', can = (z0: number, z1: number, r: number, s: number) => upright([[z0, 0], [z0, r], [z1, r], [z1, 0]], s * 0.3, 0, 0.05, 20);
    b.add(red ? { hex: 0x3a3c3e, rough: 0.4, metal: 0.6, worn: 0.6 } : { hex: 0xb4b8b8, rough: 0.22, metal: 0.9, worn: 0.2 }, ...both((s) => [upright([[0.06, 0], [0.07, 0.02], [0.12, 0.055], [0.14, 0.062], [0.56, 0.062], [0.6, 0.05], [0.63, 0.02], [0.635, 0]], s * 0.3, 0, 0.05, 20)]));
    b.add({ hex: red ? 0xb31c10 : 0xc9ab10, rough: 0.35, metal: 0.3, worn: 0.5 }, ...both((s) => [can(0.23, 0.42, 0.0655, s)])); b.add(CHAR, ...both((s) => [can(0.17, 0.225, 0.069, s), can(0.425, 0.48, 0.069, s)]));
    b.add(lamp(red ? 0xffd21c : 0xeaff3a, 2), ...both((s) => [block(s * 0.3, 0.325, 0.117, 0.018, 0.13, 0.006, 0.002)]));
  }
  b.add(lamp(own.lamp, 3), block(0, 0.05, 0.13, 0.05, 0.014, 0.008, 0.002));
  return b.build();
}
