import { describe, expect, it } from 'vitest';
import { STRATAGEMS } from '../src/game/stratagems';

// The wiki has some newer icons without the dark ground and the colored frame, and those look unfinished on a tile.
const files = import.meta.glob<string>('../src/icons/*.svg', { eager: true, query: '?raw', import: 'default' });
const GROUND = /fill:#(011419|190301|081901|363426)/;
// A square with a smaller square cut out of it: as the wiki traces it, or as we draw it.
const FRAME = /M276 15V0h256v15zM518 \.82|M276 306h256v256H276zM290 320/;

describe('stratagem icons', () => {
  it.each(STRATAGEMS.map((s) => s.icon))('%s has its ground and its frame', (icon) => {
    const svg = files[`../src/icons/${icon}`];
    expect(svg).toMatch(GROUND);
    expect(svg).toMatch(FRAME);
  });
});
