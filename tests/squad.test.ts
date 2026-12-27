import { describe, expect, it, vi } from 'vitest';
import { SQUAD } from '../src/game/config';
import { CAST, LINES } from '../src/ui/lines';

describe('who lands first', () => {
  it('draws four different divers each time the page opens, and everyone gets a turn', async () => {
    const seen = new Set<string>(), squads = new Set<string>();
    for (let i = 0; i < 80; i++) {
      vi.resetModules();
      const { LANDING } = await import('../src/game/squad');
      expect(new Set(LANDING.map((d) => d.name)).size).toBe(4);
      LANDING.forEach((d, at) => { seen.add(d.name); expect(d.id).toBe(`${d.name[0]}${at + 1}`); });
      squads.add(LANDING.map((d) => d.name).join());
    }
    expect([...seen].sort()).toEqual([...SQUAD].sort());
    expect(squads.size).toBeGreaterThan(20);
  });

  it('gives every diver something to say on the way down', () => {
    for (const name of SQUAD) expect((LINES[CAST[name]] as Record<string, string[]>).plunge?.length, name).toBeGreaterThan(0);
  });
});
