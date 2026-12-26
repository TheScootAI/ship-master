import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { BAY, LoadRun, type Part } from '../src/game/load';
import { OUTLINES, REACH, grow, quarter, type Point } from '../src/game/parts';
import { STRATAGEMS } from '../src/game/stratagems';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const until = (run: LoadRun, done: () => boolean) => { const seen: string[] = []; for (let i = 0; i < 60 * 40 && !done(); i++) seen.push(...run.step()); return seen; };
const opened = (level: typeof LEVELS[number], seed: number, wide = false) => { const run = new LoadRun(level, seed, 'Almo', wide); until(run, () => run.open); return run; };
const slotFor = (run: LoadRun, p: Part) => run.slots.find((s) => s.kind === p.kind && !s.part)!;
/** Taps until it is the right way around, then drags it over. */
function seat(run: LoadRun, p: Part): void {
  const s = slotFor(run, p);
  while ((((s.turn - p.turn) % 4) + 4) % 4) { run.grab(p.x, p.y); run.turn(); run.release(); }
  expect(run.grab(p.x, p.y)).toBe(p);
  run.moveTo(s.x, s.y);
  until(run, () => p.inAt !== null);
}
const placed = (o: Point[], at: { x: number; y: number; turn: number }) => o.map((p) => { const q = quarter(p, at.turn); return { x: q.x + at.x, y: q.y + at.y }; });
const inside = (p: Point, poly: Point[]) => poly.reduce((hit, a, i) => { const b = poly[(i + 1) % poly.length]; return (a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? !hit : hit; }, false);

describe('loading a pod', () => {
  it.each(LEVELS)('%s: the cut-outs fit the pod, never touch each other, and every part has one', (level) => {
    for (const wide of [false, true]) for (let seed = 0; seed < 150; seed++) {
      const run = new LoadRun(level, seed, 'Almo', wide), { pod } = run.board;
      expect(run.slots.map((s) => s.kind).sort()).toEqual(run.parts.map((p) => p.kind).sort());
      const cuts = run.slots.map((s) => placed(grow(OUTLINES[s.kind], 0.1), s));
      cuts.forEach((c, i) => {
        for (const p of c) { const q = quarter({ x: p.x - pod.x, y: p.y - pod.y }, -pod.turn); expect(Math.abs(q.x)).toBeLessThan(BAY.x); expect(Math.abs(q.y)).toBeLessThan(BAY.y); }
        cuts.forEach((d, k) => { if (k !== i) for (const p of c) expect(inside(p, d), `${level} ${seed} ${run.slots[i].kind} in ${run.slots[k].kind}`).toBe(false); });
      });
      for (const p of run.parts) {
        expect((p.turn - run.slots.find((s) => s.kind === p.kind)!.turn) % 4, 'no part starts the right way around').not.toBe(0);
        for (const c of placed(OUTLINES[p.kind], p)) { expect(Math.abs(c.x - run.board.tray.x)).toBeLessThan(2.45); expect(Math.abs(c.y - run.board.tray.y)).toBeLessThan(1.5); }
      }
    }
  });
  it.each(LEVELS)('%s: turning and dragging each part in shuts the hatch', (level) => {
    for (const wide of [false, true]) for (let seed = 0; seed < 25; seed++) {
      const run = opened(level, seed, wide);
      for (const p of run.parts) seat(run, p);
      const seen = until(run, () => run.over);
      expect(seen.filter((e) => e === 'hatch' || e === 'pod-away')).toEqual(['hatch', 'pod-away']);
      expect(run.result.missing).toEqual([]);
      expect(run.result.seconds).toBeLessThan(run.seconds);
    }
  });
  it('will not take a part that is the wrong way around, until it is tapped', () => {
    const run = opened('standard', 5), p = run.parts[1], s = slotFor(run, p);
    run.grab(p.x, p.y); run.moveTo(s.x, s.y);
    for (let i = 0; i < 60; i++) run.step();
    run.release();
    expect(run.step()).toContain('part-no');
    expect(p.inAt).toBeNull();
    for (let i = 0; i < 3 && p.inAt === null; i++) { expect(run.grab(p.x, p.y)).toBe(p); run.release(); run.turn(p); for (let k = 0; k < 40; k++) run.step(); }
    expect(p.inAt).not.toBeNull();
  });
  it('puts a part back on the tray when it is let go outside the pod', () => {
    const run = opened('standard', 5), [p] = run.parts;
    run.grab(p.x, p.y); run.moveTo(p.x + 0.4, p.y); for (let i = 0; i < 20; i++) run.step();
    run.release(); for (let i = 0; i < 60; i++) run.step();
    expect(Math.hypot(p.x - p.home.x, p.y - p.home.y)).toBeLessThan(0.02);
  });
  it('shuts on whatever is in when the time is up', () => {
    const run = opened('standard', 9);
    seat(run, run.parts[0]);
    run.grab(run.parts[1].x, run.parts[1].y);
    until(run, () => run.over);
    expect(run.held).toBeNull();
    expect(run.result).toMatchObject({ seconds: null, total: 3 });
    expect(run.result.missing.sort()).toEqual(['belt', 'box']);
  });
  it('can be done with the keyboard', () => {
    const run = opened('standard', 12);
    until(run, () => {
      const p = run.next;
      if (!p) return true;
      const s = slotFor(run, p), dx = s.x - p.x, dy = s.y - p.y;
      if ((((s.turn - p.turn) % 4) + 4) % 4) run.turn();
      run.push = { x: Math.abs(dx) > 0.1 ? Math.sign(dx) : 0, y: Math.abs(dy) > 0.1 ? Math.sign(dy) : 0 };
      return run.shutAt < Infinity;
    });
    expect(run.result.missing).toEqual([]);
  });
  it('gives every part something to hold on to', () => { for (const r of Object.values(REACH)) expect(Math.min(r.x, r.y)).toBeGreaterThan(0.3); });
});

describe('the machine gun', () => {
  const asking = () => { for (let seed = 0; ; seed++) { const g = new Game('standard', seed); if (g.active.stratagemId === 'machinegun') return g; } };
  it('launches its pod once it is loaded, with a note of what is missing', () => {
    const g = asking(), { id } = g.active, events: string[] = [];
    g.onEvent = (e) => events.push(e);
    g.lock('machinegun');
    expect(g.load).not.toBeNull();
    expect(g.drops).toEqual([]);
    g.lock('eat'); // the console is not listening
    expect(g.stats.calls).toBe(1);
    while (g.load) g.advance(0.1);
    expect(g.lastLoad).toMatchObject({ requestId: id, seconds: null });
    expect(g.drops).toHaveLength(1);
    expect(g.drops[0]).toMatchObject({ requestId: id, stratagemId: 'machinegun' });
    expect(g.drops[0].missing).toHaveLength(3);
    for (let i = 0; i < 45; i++) g.advance(0.1);
    expect(g.landed?.requestId).toBe(id);
    expect(events).toEqual(expect.arrayContaining(['hatch', 'pod-away', 'run-done', 'landed']));
  });
  it('launches at once where there is nothing to show the loading on', () => {
    const g = asking();
    g.miniGames = false;
    g.lock('machinegun');
    expect(g.load).toBeNull();
    expect(g.drops).toHaveLength(1);
  });
  it('is the only one loaded by hand for now', () => { expect(STRATAGEMS.filter((s) => s.minigame === 'load').map((s) => s.id)).toEqual(['machinegun']); });
});
