import { describe, expect, it } from 'vitest';
import { STRATAGEMS, colorOf } from '../src/game/stratagems';

// The wiki has some newer icons without the dark ground and the colored frame, and those look unfinished on a tile.
const files = import.meta.glob<string>('../src/icons/*.svg', { eager: true, query: '?raw', import: 'default' });
const GROUND = /fill:#(011419|190301|081901|363426)/;
// A square with a smaller square cut out of it: as the wiki traces it, or as we draw it.
const FRAME = /M276 15V0h256v15zM518 \.82|M276 256V0h256v256zM518 14H290v228h228z|M276 306h256v256H276zM290 320/;

describe('stratagem icons', () => {
  it.each(STRATAGEMS.map((s) => s.icon))('%s has its ground and its frame', (icon) => {
    const svg = files[`../src/icons/${icon}`];
    expect(svg).toMatch(GROUND);
    expect(svg).toMatch(FRAME);
  });

  // Scott noticed the ones we had drawn ourselves. Only the wiki's own icons go in.
  it.each(STRATAGEMS.map((s) => s.icon))('%s is the real one', (icon) => {
    expect(files[`../src/icons/${icon}`]).not.toMatch(/drawn (for|by|after)|ship master/i);
  });

  it.each(STRATAGEMS.map((s) => [s.name, s] as const))('%s has the color of its icon', (_n, s) => {
    const hues = [...files[`../src/icons/${s.icon}`].matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].flatMap(([, h]) => {
      const [r, g, b] = (h.length === 3 ? [...h].map((c) => c + c) : h.match(/../g)!).map((c) => parseInt(c, 16)), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
      if (max < 90 || d < max * 0.3) return []; // the ground and the white
      return [((max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360];
    });
    expect(hues.length).toBeGreaterThan(0);
    for (const h of hues) expect(h < 25 || h > 335 ? 'red' : h < 70 ? 'yellow' : h < 165 ? 'green' : 'blue').toBe(colorOf(s));
  });
});
