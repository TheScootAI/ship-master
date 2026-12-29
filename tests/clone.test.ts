import { endless } from './endless';
import { describe, expect, it, vi } from 'vitest';
import { CLONE, SHARED, SQUAD } from '../src/game/config';
import { CloneRun, isGood, MEMORIES, type Memory } from '../src/game/clone';
import { Rng } from '../src/game/rng';
import { comment, hush, onCaption } from '../src/ui/voice';
import { helpFor, nameOf, wakingOf, wokenAs } from '../src/ui/clone';
import { send } from './drive';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const all = (m: Memory) => m.in.every(Boolean);

/** Plays a whole run: a turn takes `pace` seconds, and `keep` says which memories get loaded. */
function play(run: CloneRun, pace = 0.7, keep: (m: Memory) => boolean = (m) => isGood(m.id), idle = false): string[] {
  const seen: string[] = [], rng = new Rng(run.seed + 1);
  let busy = 0;
  for (let i = 0; i < 60 * 90 && !run.over; i++) {
    if (run.held === null && (run.open || run.twisting) && !idle) {
      const m = run.memory;
      // It takes a ring to see what a memory is, and then a moment to decide.
      if (run.open && m && !keep(m) && m.in.some(Boolean)) { if ((busy += SHARED.tickSeconds) > 0.6) { run.forget(); busy = 0; } }
      else { run.grab(run.twisting ? 0 : m!.in.lastIndexOf(false)); busy = 0; }
    } else if (run.held !== null) {
      const far = run.held < 0 ? -run.latch : run.memory!.rings[run.held];
      busy += SHARED.tickSeconds;
      if (busy < pace) run.turn(-far * Math.min(1, (SHARED.tickSeconds / (pace - busy + SHARED.tickSeconds)))); else { run.turn(-far + (run.held < 0 ? 0 : (rng.next() - 0.5) * 0.16)); run.release(); busy = 0; }
    }
    seen.push(...run.step());
  }
  expect(run.over).toBe(true);
  return seen;
}
const count = (list: string[], what: string) => list.filter((e) => e === what).length;

describe('waking a clone', () => {
  it.each(LEVELS)('%s: the first memory is a good one, some are bad, and every ring but the outermost has to be turned', (level) => {
    for (let seed = 0; seed < 80; seed++) {
      const run = new CloneRun(level, seed, 'Almo'), bad = run.memories.filter((m) => !isGood(m.id)).length;
      expect(SQUAD).toContain(run.fallen);
      expect(run.fallen).not.toBe('Almo'); // whoever calls is alive
      expect(run.memories).toHaveLength(CLONE[level].memories);
      expect(new Set(run.memories.map((m) => m.id)).size).toBe(run.memories.length);
      expect(isGood(run.memories[0].id)).toBe(true);
      expect(bad).toBeGreaterThanOrEqual(CLONE[level].bad[0]);
      expect(bad).toBeLessThanOrEqual(CLONE[level].bad[1]);
      for (const m of run.memories) {
        expect(m.rings.at(-1)).toBe(0);
        expect(m.in).toEqual(m.rings.map((_, i) => i === m.rings.length - 1));
        for (const a of m.rings.slice(0, -1)) expect(Math.abs(a)).toBeGreaterThan(CLONE[level].snap * 2);
      }
    }
  });

  it.each(LEVELS)('%s: a good hand gets them all, and is paid well for it', (level) => {
    let made = 0, score = 0;
    for (let seed = 0; seed < 60; seed++) {
      const run = new CloneRun(level, seed, 'Fibi', false, 47), seen = play(run, 1.6), r = run.result;
      if (r.seconds === null) continue;
      made++; score += r.score;
      expect(r).toMatchObject({ right: r.total, missing: [], knows: [], mind: 'fine', copy: 47, diver: 'Fibi' });
      expect(seen.filter((e) => ['plug-in', 'clone-done', 'hose-off', 'doors-shut', 'pod-away'].includes(e))).toEqual(['plug-in', 'clone-done', 'hose-off', 'doors-shut', 'pod-away']);
      expect(count(seen, 'memory-up')).toBe(r.total);
    }
    expect(made).toBeGreaterThan(54);
    expect(score / made).toBeGreaterThan(0.6);
    expect(score / made).toBeLessThan(0.95);
  });

  it('has no clock for a recruit, and less time for a veteran than for the others', () => {
    expect(CLONE.recruit.seconds).toBe(Infinity);
    expect(CLONE.veteran.seconds).toBeLessThan(CLONE.standard.seconds);
    const run = new CloneRun('recruit', 1, 'Almo');
    for (let i = 0; i < 60 * 300; i++) expect(run.step()).not.toContain('clone-done');
    expect(run.twisting).toBe(true);
    play(run);
    expect(run.result.seconds).toBeGreaterThan(290);
    expect(run.result.score).toBeGreaterThan(0.8); // and nobody minds
  });

  it.each(['standard', 'veteran'] as const)('%s: left alone the time runs out, and the clone is blank', (level) => {
    const run = new CloneRun(level, 5, 'Almo'), seen = play(run, 1, () => true, true);
    expect(count(seen, 'clone-hurry')).toBe(1);
    expect(run.result).toMatchObject({ seconds: null, right: 0, mind: 'blank', score: 0 });
    expect(run.memories.every((m) => m.fate === 'lost')).toBe(true);
  });

  it('knows too much if everything goes in, and nothing if it is all forgotten', () => {
    const full = new CloneRun('recruit', 9, 'Almo'), empty = new CloneRun('recruit', 9, 'Almo');
    expect(play(full, 0.7, () => true)).toContain('memory-bad');
    expect(full.result.mind).toBe('knows');
    expect(play(empty, 0.7, () => false)).toContain('forgot-good');
    expect(empty.result.mind).toBe('blank');
    expect(empty.result.score).toBeLessThan(full.result.score);
  });

  it('only takes a ring that is near its place, and leaves the others where you let go', () => {
    const run = new CloneRun('standard', 2, 'Almo');
    while (!run.twisting) run.step();
    expect(run.grab(2)).toBe(true); // the plug
    run.turn(-9); // the wrong way does nothing
    expect(run.pluggedAt).toBe(Infinity);
    run.turn(9);
    while (!run.open) run.step();
    const m = run.memory!;
    expect(run.grab(2)).toBe(false); // the outermost ring is in from the start
    run.grab(1); run.turn(-m.rings[1] + 0.5); run.release();
    expect(run.step()).toContain('ring-loose');
    expect(m.rings[1]).toBeCloseTo(0.5);
    run.grab(1); run.turn(-0.42); run.release();
    expect(run.step()).toContain('ring-in');
    expect(m.rings[1]).toBe(0);
    expect(run.grab(1)).toBe(false); // it is in
  });

  it('can be played with the keys', () => {
    const run = new CloneRun('standard', 4, 'Almo');
    for (let i = 0; i < 60 * 90 && !run.ended; i++) {
      if (run.twisting) run.push = 1;
      else if (run.open) {
        const m = run.memory!;
        if (run.eye === null || m.in[run.eye]) { run.push = 0; run.look(1); }
        if (run.eye !== null) { const a = m.rings[run.eye]; run.push = Math.abs(a) < 0.05 ? 0 : -Math.sign(a); if (!run.push) run.release(); }
      } else run.push = 0;
      run.step();
    }
    expect(run.ended).toBe(true);
    expect(run.memories.filter(all).length).toBeGreaterThan(3);
  });

  it('spells the name out as the rings go in', () => {
    const run = new CloneRun('standard', 3, 'Almo'), m = { ...run.memories[0], in: [false, false, false] };
    expect(nameOf(m)).toMatch(/^[_ ]+$/);
    expect(nameOf({ ...m, in: [true, false, false] })).toMatch(/_/);
    expect(nameOf({ ...m, in: [true, true, true] })).not.toMatch(/_/);
    for (const id of MEMORIES) expect(nameOf({ ...m, id, fate: 'forgotten' }).length).toBeGreaterThan(4);
    expect(helpFor(run)).toBe('');
  });

  it.each([['reborn', (m: Memory) => isGood(m.id)], ['blank', () => false], ['knows', () => true]] as const)('has them say how they feel (%s) as the pod goes, and nothing more when it lands', (_, keep) => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    try {
      const game = endless('recruit', 7);
      const heard: { name: string; at: number }[] = [], events: string[] = [];
      let went = 0;
      const off = onCaption((c) => { if (c) heard.push({ name: c.name, at: game.seconds }); });
      game.onEvent = (e) => { events.push(e); if (e === 'pod-away') went = game.seconds; comment(e, game); };
      send(game, 'reinforce');
      const clone = game.clone!, step = clone.step.bind(clone), forget = !keep({ id: 'salute' } as Memory);
      clone.step = () => { // a very quick hand
        const m = clone.memory;
        if (clone.twisting) { clone.grab(0); clone.turn(9); } else if (clone.open && m) { if (forget || !keep(m)) clone.forget(); else m.in.forEach((v, i) => { if (!v) { clone.grab(i); clone.turn(-m.rings[i]); clone.release(); } }); }
        return step();
      };
      for (let i = 0; i < 60 * 40 && !events.includes('landed'); i++) { game.advance(SHARED.tickSeconds); vi.advanceTimersByTime(1000 / 60); }
      off(); hush(true);
      const theirs = heard.filter((h) => h.name === clone.fallen);
      expect(events).toContain('landed');
      expect(theirs).toHaveLength(1);
      expect(theirs[0].at - went).toBeLessThan(0.5); // the ship may have to finish its sentence
      expect(theirs[0].at).toBeLessThan(game.seconds - 4);
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });

  it('is what the yellow Reinforce tile does, and the next copy has the next number', () => {
    const game = endless('recruit', 7);
    game.miniGames = false;
    let seen: string[] = [];
    game.onEvent = (e) => { seen.push(e); };
    for (let i = 0; i < 200 && game.active.stratagemId !== 'reinforce'; i++) { game.lock(game.active.stratagemId); game.advance(0.25); game.advance(0.25); }
    const { diver } = game.active;
    game.miniGames = true;
    send(game, 'reinforce');
    const clone = game.clone!, before = game.copies[clone.fallen];
    expect(clone.diver).toBe(diver);
    expect(clone.copy).toBe(before);
    seen = [];
    play(clone);
    game.advance(SHARED.tickSeconds);
    expect(game.clone).toBeNull();
    expect(game.lastClone).toMatchObject({ mind: 'fine', fallen: clone.fallen });
    expect(game.copies[clone.fallen]).toBe(before + 1);
    expect(seen).toContain('run-done');
    expect(game.lastPay).toBeTruthy();
    for (let i = 0; i < 60 * 12 && !game.landed?.fresh; i++) game.advance(SHARED.tickSeconds);
    expect(game.landed?.fresh).toEqual({ name: clone.fallen, mind: 'fine' });
    expect(wokenAs(game.lastClone!)).toContain('good as new');
    expect(wakingOf(game.lastClone!)).toMatchObject({ title: 'Good as new', bad: false });
  });
});
