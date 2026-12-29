import { describe, expect, it, vi } from 'vitest';
import { SQUAD } from '../src/game/config';
import { launchOrder, squadPods } from '../src/game/squad';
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

  it('sends the four pods in any order, a new one for every launch', () => {
    const orders = Array.from({ length: 600 }, () => launchOrder());
    for (const o of orders) expect([...o].sort()).toEqual([0, 1, 2, 3]);
    expect(new Set(orders.map(String)).size).toBe(24);
    for (const spot of [0, 1, 2, 3]) { const first = orders.filter((o) => o[0] === spot).length; expect(first).toBeGreaterThan(90); expect(first).toBeLessThan(220); }
  });

  it('keeps every pod on its own spot, whatever the order is', () => {
    for (const order of [[0, 1, 2, 3], [2, 0, 3, 1]]) {
      const all = squadPods(1.5, order); expect(all.map((p) => p.x)).toEqual(order.map((spot) => squadPods(1.5, [0, 1, 2, 3])[spot].x));
      expect(all.map((p) => p.fall)).toEqual([...all.map((p) => p.fall)].sort((a, b) => b - a));
      expect(squadPods(0.1, order)).toHaveLength(1); expect(squadPods(4.3, order)).toHaveLength(0);
    }
  });

  it('gives every diver something to say on the way down', () => {
    for (const name of SQUAD) expect((LINES[CAST[name]] as Record<string, string[]>).plunge?.length, name).toBeGreaterThan(0);
  });
});
