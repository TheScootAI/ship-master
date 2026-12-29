import { noiseTexture, smooth } from './planet';

// The shape of the land past the edge of the map. On its own, so that tools/bake-land.mjs can work out its light and its snow from the same numbers.

export const SIDE = 150; // meters of ground on the map itself
/** The road, by how far along it runs. It carries on past the edge of the map. */
export const roadX = (z: number) => 9 * Math.sin(z * 0.045 + 0.6) + 4 * Math.sin(z * 0.11);
export const EDGE = SIDE / 2, FAR = 2600;

const N = 256, noise = noiseTexture(41);
/** Smooth noise, x and z in its cells. */
export const rough = (x: number, z: number): number => {
  const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0;
  const q = (a: number, b: number) => noise[(b & (N - 1)) * N + (a & (N - 1))];
  return (q(x0, z0) * (1 - fx) + q(x0 + 1, z0) * fx) * (1 - fz) + (q(x0, z0 + 1) * (1 - fx) + q(x0 + 1, z0 + 1) * fx) * fz;
};
const sharp = (v: number) => 1 - Math.abs(v * 2 - 1); // a ridge where the noise crosses its middle
/** How much of the land is wood here, 0 to 1. */
export const wooded = (x: number, z: number): number => smooth(0.522, 0.56, rough(x * 0.37 + 33, z * 0.37 + 120) * 0.62 + rough(x * 0.83 + 7, z * 0.83 + 50) * 0.38);

export function landHeight(x: number, z: number): number {
  const out = Math.max(Math.abs(x), Math.abs(z)), far = Math.hypot(x, z), rise = smooth(EDGE, 170, out);
  const valley = smooth(5, 60, Math.abs(x - roadX(z))) * 0.8 + 0.2;
  const hills = (rough(x * 0.42 + 90, z * 0.42 + 40) - 0.42) * 42 * valley + (rough(x * 2.6, z * 2.6 + 9) - 0.5) * 3.4 * valley;
  if (far < 640) return hills * rise;
  // Mountains: long ridges, with spurs that only grow on the high ones, and crags on the spurs.
  const bend = (rough(x * 0.2 + 5, z * 0.2 + 77) - 0.5) * 26, ridge = sharp(rough(x * 0.082 + 20 + bend, z * 0.082 + 74 - bend)) ** 1.7, spur = sharp(rough(x * 0.19 + 60, z * 0.19 + 10)), crag = sharp(rough(x * 0.47 + 14, z * 0.47 + 200));
  return hills * rise * (1 - 0.6 * smooth(640, 1000, far)) + smooth(620, 1500, far) * (18 + ridge * (170 + 120 * spur ** 1.5 + 60 * crag ** 1.5 * spur) + 26 * spur);
}
