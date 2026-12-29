import { expect, test } from 'vitest';
import { looksLike } from '../src/scene/picture';

const plain = (r: number, g: number, b: number) => Uint8Array.from({ length: 64 * 64 * 4 }, (_, i) => [r, g, b, 255][i % 4]);
const PAINT: [number, number, number] = [193, 30, 115], RELIEF: [number, number, number] = [128, 128, 225];

test('a face never takes the relief of the skin for its color, as it did on an iPhone', () => {
  expect(looksLike(plain(...PAINT), PAINT)).toBe(true);
  expect(looksLike(plain(...RELIEF), PAINT)).toBe(false);
  expect(looksLike(plain(...PAINT), RELIEF)).toBe(false);
  expect(looksLike(plain(...RELIEF), RELIEF)).toBe(true);
});
test('a picture that came out empty is not taken either', () => {
  expect(looksLike(plain(0, 0, 0), PAINT)).toBe(false);
  expect(looksLike(new Uint8Array(0), PAINT)).toBe(false);
});
