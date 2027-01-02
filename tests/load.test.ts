import { describe, expect, it } from 'vitest';
import { CARGO, type CargoId } from '../src/game/config';
import { Game } from '../src/game/game';
import { BAY, LoadRun, type Part } from '../src/game/load';
import { OUTLINES, REACH, grow, quarter, type Point } from '../src/game/parts';
import { STRATAGEMS } from '../src/game/stratagems';
import { tapped } from '../src/ui/loading';
import { send } from './drive';

const LEVELS = ['recruit', 'standard', 'veteran'] as const, CARGOES = Object.keys(CARGO) as CargoId[];
const EACH = CARGOES.flatMap((cargo) => LEVELS.map((level) => [cargo, level] as const));
const until = (run: LoadRun, done: () => boolean) => { const seen: string[] = []; for (let i = 0; i < 60 * 40 && !done(); i++) seen.push(...run.step()); return seen; };
const opened = (level: typeof LEVELS[number], seed: number, wide = false, cargo: CargoId = 'machinegun') => { const run = new LoadRun(level, seed, 'Almo', wide, cargo); until(run, () => run.open); return run; };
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
/** How far a spot is from the edge of an outline. */
const away = (p: Point, o: Point[]) => Math.min(...o.map((a, i) => { const b = o[(i + 1) % o.length], x = b.x - a.x, y = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y))); return Math.hypot(p.x - a.x - t * x, p.y - a.y - t * y); }));

describe('a tap that slides', () => {
  it('turns a part on the tray, and is still a drag over the pod unless it was quick', () => {
    expect(tapped(3, 900, true)).toBe(true);
    expect(tapped(20, 900, false)).toBe(true); // a thumb that has to stretch
    expect(tapped(20, 120, true)).toBe(true);
    expect(tapped(20, 900, true)).toBe(false); // nudged into its place
    expect(tapped(90, 120, false)).toBe(false); // taken out and put back
  });
  it('never gets a part from the tray over the pod', () => {
    for (const cargo of ['machinegun', 'eat'] as const) for (let seed = 0; seed < 200; seed++) {
      const run = new LoadRun('standard', seed, 'Almo', false, cargo);
      for (const p of run.parts) expect(run.overPod({ x: p.x, y: p.y + 0.4 }), `${cargo} ${seed} ${p.kind}`).toBe(false);
    }
  });
});

describe('loading a pod', () => {
  it.each(EACH)('%s, %s: the cut-outs fit the pod, never touch each other, and every part has one', (cargo, level) => {
    for (const wide of [false, true]) for (let seed = 0; seed < 150; seed++) {
      const run = new LoadRun(level, seed, 'Almo', wide, cargo), { pod } = run.board;
      expect(run.slots.map((s) => s.kind).sort()).toEqual(run.parts.map((p) => p.kind).sort());
      const cuts = run.slots.map((s) => placed(grow(OUTLINES[s.kind], 0.1), s)), bare = run.slots.map((s) => placed(OUTLINES[s.kind], s));
      cuts.forEach((c, i) => {
        for (const p of c) { const q = quarter({ x: p.x - pod.x, y: p.y - pod.y }, -pod.turn); expect(Math.abs(q.x)).toBeLessThan(BAY.x); expect(Math.abs(q.y)).toBeLessThan(BAY.y); }
        cuts.forEach((d, k) => { if (k !== i) for (const p of c) expect(inside(p, d), `${level} ${seed} ${run.slots[i].kind} in ${run.slots[k].kind}`).toBe(false); });
        // The yellow line around each one reaches out to 0.115, and some white has to show between two of them.
        bare.forEach((d, k) => { if (k !== i) expect(Math.min(...bare[i].map((p) => away(p, d))), `${seed} ${run.slots[i].kind} by ${run.slots[k].kind}`).toBeGreaterThan(0.3); });
      });
      for (const p of run.parts) {
        expect((p.turn - run.slots.find((s) => s.kind === p.kind)!.turn) % 4, 'no part starts the right way around').not.toBe(0);
        for (const c of placed(OUTLINES[p.kind], p)) { expect(Math.abs(c.x - run.board.tray.x)).toBeLessThan(2.45); expect(Math.abs(c.y - run.board.tray.y)).toBeLessThan(1.5); }
      }
    }
  });
  it.each(EACH)('%s, %s: no part lies on another one on the tray', (cargo, level) => {
    for (const wide of [false, true]) for (let seed = 0; seed < 150; seed++) {
      const run = new LoadRun(level, seed, 'Almo', wide, cargo), lying = run.parts.map((p) => placed(OUTLINES[p.kind], p));
      lying.forEach((c, i) => lying.forEach((d, k) => { if (k !== i) for (const p of c) expect(inside(p, d), `${seed} ${wide} ${run.parts[i].kind} on ${run.parts[k].kind}`).toBe(false); }));
    }
  });
  it.each(EACH)('%s, %s: turning and dragging each part in shuts the hatch', (cargo, level) => {
    for (const wide of [false, true]) for (let seed = 0; seed < 25; seed++) {
      const run = opened(level, seed, wide, cargo);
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
    expect(run.result).toMatchObject({ seconds: null, total: 4 });
    expect(run.result.missing).toEqual(['box', 'box', 'box']);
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
  it('has no part thinner than a finger can find, with the slack that grab() allows', () => { for (const r of Object.values(REACH)) expect(Math.min(r.x, r.y)).toBeGreaterThan(0.15); });
});

describe('a pod that is loaded by hand', () => {
  const asking = () => { for (let seed = 0; ; seed++) { const g = new Game('standard', seed); if (g.active.stratagemId === 'eat') return g; } };
  it('launches its pod once it is loaded, with a note of what is missing', () => {
    const g = asking(), { id } = g.active, events: string[] = [];
    g.onEvent = (e) => events.push(e);
    send(g, 'eat');
    expect(g.load).not.toBeNull();
    expect(g.drops).toEqual([]);
    g.lock('precision'); // the console is not listening
    expect(g.stats.calls).toBe(1);
    while (g.load) g.advance(0.1);
    expect(g.lastLoad).toMatchObject({ requestId: id, seconds: null });
    expect(g.drops).toHaveLength(1);
    expect(g.drops[0]).toMatchObject({ requestId: id, stratagemId: 'eat' });
    expect(g.drops[0].missing).toEqual(['tube', 'tube']);
    for (let i = 0; i < 45; i++) g.advance(0.1);
    expect(g.landed?.requestId).toBe(id);
    expect(events).toEqual(expect.arrayContaining(['hatch', 'pod-away', 'run-done', 'landed']));
  });
  it('launches at once where there is nothing to show the loading on', () => {
    const g = asking();
    g.miniGames = false;
    send(g, 'eat');
    expect(g.load).toBeNull();
    expect(g.drops).toHaveLength(1);
  });
  it('is every blue one that does not fly', () => {
    expect(STRATAGEMS.filter((s) => s.pod === 'blue' && s.minigame !== 'race' && s.minigame !== 'fluid' && s.minigame !== 'cram' && s.minigame !== 'sew' && s.minigame !== 'spear' && s.minigame !== 'pump' && s.minigame !== 'bell' && s.minigame !== 'parry' && s.minigame !== 'wash' && s.minigame !== 'glow' && s.minigame !== 'jet' && s.minigame !== 'curl' && s.minigame !== 'latch' && s.minigame !== 'hush' && s.minigame !== 'feed' && s.minigame !== 'bullets' && s.minigame !== 'seek' && s.minigame !== 'stow' && s.minigame !== 'canisters' && s.minigame !== 'zero' && s.minigame !== 'prism' && s.minigame !== 'crank').map((s) => s.id).sort()).toEqual(CARGOES.filter((c) => c !== 'machinegun').sort()); // the drones fly to theirs: tests/race.test.ts, the Warp Pack warps: tests/fluid.test.ts, the missiles are poured full: tests/cram.test.ts, and the flag is sewn: tests/sew.test.ts, and the machine guns' belts are folded: tests/stow.test.ts, and Stinky fills the canisters: tests/stink.test.ts
    expect(STRATAGEMS.filter((s) => s.minigame === 'load').map((s) => s.id).sort()).toEqual(['eat']);
    expect(STRATAGEMS.filter((s) => s.minigame === 'cart').map((s) => s.id)).toEqual(['supplypack']); expect(STRATAGEMS.filter((s) => s.minigame === 'haul').map((s) => s.id)).toEqual(['portablehellbomb']); // both wheeled over from storage: tests/cart.test.ts and tests/haul.test.ts
  });
  it('the EAT-17 goes with its two launchers and nothing else, and has less time', () => {
    for (const level of LEVELS) expect(new LoadRun(level, 2, 'Almo', false, 'eat').slots.map((s) => s.kind)).toEqual(['tube', 'tube']);
    for (const level of ['standard', 'veteran'] as const) expect(new LoadRun(level, 2, 'Almo', false, 'eat').seconds).toBeLessThan(new LoadRun(level, 2, 'Almo').seconds);
  });
  it.each(LEVELS)('the Machine Gun goes with three ammo crates and nothing else, on %s', (level) => { expect(new LoadRun(level, 2, 'Almo').slots.map((s) => s.kind)).toEqual(['gun', 'box', 'box', 'box']); });
  it.each(CARGOES.filter((c) => c !== 'machinegun'))('%s: opens its own pod', (cargo) => {
    const g = new Game('veteran', 3);
    send(g, cargo);
    const load = g.load ?? g.cart!.pod;
    expect(!!g.cart).toBe(cargo === 'supplypack' || cargo === 'portablehellbomb');
    expect(load.cargo).toBe(cargo);
    expect(new Set(load.parts.map((p) => p.kind))).toEqual(new Set({ machinegun: ['gun', 'box'], eat: ['tube'], supplypack: ['pack', 'crate', 'grenade', 'stim'], portablehellbomb: ['bomb'] }[cargo]));
  });
});
