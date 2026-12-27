import { describe, expect, it } from 'vitest';
import { LABEL, LEGIBLE, OPENS, StashRun, type StashEvent } from '../src/game/stash';
import { STASH, type DifficultyId } from '../src/game/config';
import { Finder } from './finder';
import { Game } from '../src/game/game';
import { comment } from '../src/ui/voice';

const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'];
const play = (r: StashRun, careless = false, seconds = 120): StashEvent[] => { const f = new Finder(r, careless), seen: StashEvent[] = []; for (let i = 0; i < seconds * 60 && !r.over; i++) { f.step(); seen.push(...r.step()); } return seen; };
const tick = (r: StashRun, seconds: number): StashEvent[] => { const seen: StashEvent[] = []; for (let i = 0; i < seconds * 60; i++) seen.push(...r.step()); return seen; };
const wake = (r: StashRun) => { tick(r, OPENS + 0.1); for (let i = 0; i < 99 && r.phase === 'wake'; i++) r.sweep(i % 2 ? 1 : -1); tick(r, 3); };
const clean = (r: StashRun) => { for (let i = 0; i < 9 && r.held && !r.held.read; i++) r.sweep(1); };
/** Awake, with the first shell behind him. */
const ready = (level: DifficultyId, seed: number) => { const r = new StashRun(level, seed, 'Almo'); wake(r); r.take(r.shells[0]); tick(r, 0.6); clean(r); tick(r, 4); return r; };

describe('the smoke desk', () => {
  it('is the same run for the same seed and hands', () => {
    const a = new StashRun('veteran', 5, 'Almo'), b = new StashRun('veteran', 5, 'Almo');
    expect(play(a)).toEqual(play(b)); expect(a.result).toEqual(b.result);
  });
  it('is won by someone who reads, at every level', () => {
    for (const level of LEVELS) for (let seed = 1; seed <= 40; seed++) { const r = new StashRun(level, seed, 'Almo'); play(r); expect(r.result).toMatchObject({ fired: 'smoke', misfires: [], byItself: false }); expect(r.result.score).toBeGreaterThan(0.8); }
  });
  it('pays less to someone who loads whatever they pick up', () => {
    let score = 0;
    for (let seed = 1; seed <= 40; seed++) { const r = new StashRun('standard', seed, 'Almo'); play(r, true); score += r.result.score / 40; }
    expect(score).toBeGreaterThan(0.3); expect(score).toBeLessThan(0.7);
  });
  it('lets him sleep until every cobweb is off', () => {
    const r = new StashRun('recruit', 1, 'Almo');
    r.brush(-1, 0, 1, 0); expect(r.webs.every((w) => w.left === 1)).toBe(true); // the camera is still on its way
    tick(r, OPENS + 0.1);
    for (const w of r.webs.slice(1)) for (let i = 0; i < 9 && w.goneAt === null; i++) r.brush(w.x - 0.2, w.y, w.x + 0.2, w.y);
    expect(r.phase).toBe('wake'); r.take(r.shells[0]); expect(r.held).toBeNull();
    const [w] = r.webs; for (let i = 0; i < 9 && r.phase === 'wake'; i++) r.brush(w.x - 0.2, w.y, w.x + 0.2, w.y);
    expect(r.phase).toBe('rise');
  });
  it('has him load the first one himself, and that is never the smoke, nor your fault', () => {
    for (const level of LEVELS) for (let seed = 1; seed <= 40; seed++) {
      const r = new StashRun(level, seed, 'Almo'); wake(r); r.take(r.shells[seed % r.shells.length]); tick(r, 0.6);
      expect(r.held!.filling).not.toBe('smoke'); clean(r);
      expect(r.grabbed).toBe(true); expect(r.held).toBeNull();
      expect(tick(r, 1)).toContain('misfire'); expect(r.went).toHaveLength(1); expect(r.result.misfires).toEqual([]);
    }
  });
  it('shows what is on a label only when most of it is clean', () => {
    const r = ready('recruit', 3); r.take(r.shells.find((s) => s.is === 'shelf')!); tick(r, 0.6);
    const s = r.held!; r.rub(-LABEL.w / 2, 0.2, LABEL.w / 2, 0.2); expect(s.read).toBe(false); expect(s.clean).toBeGreaterThan(0.15);
    clean(r); expect(s.read).toBe(true); expect(s.clean).toBeGreaterThanOrEqual(LEGIBLE);
    r.putBack(); tick(r, 0.6); r.take(s); tick(r, 0.6); expect(r.held).toBe(s); expect(s.read).toBe(true); // and it stays clean
  });
  it('has exactly one smoke, wherever you look', () => {
    for (const level of LEVELS) for (let seed = 1; seed <= 40; seed++) {
      const r = ready(level, seed), at: number[] = [];
      r.shells.filter((s) => s.is === 'shelf').forEach((s, i) => { r.take(s); tick(r, 0.6); if (s.filling === 'smoke') at.push(i + 2); });
      expect(at).toHaveLength(1); expect(STASH[level].smokeAt).toContain(at[0]);
    }
  });
  it('has labels without paint only from Standard on, and never on the first', () => {
    for (const level of LEVELS) for (let seed = 1; seed <= 40; seed++) { const r = ready(level, seed); expect(r.loaded!.worn).toBe(false); for (const s of r.shells.filter((q) => q.is === 'shelf')) { r.take(s); tick(r, 0.6); } expect(r.shells.filter((s) => s.worn)).toHaveLength(STASH[level].worn); }
  });
  it('goes off in the room when it is the wrong one, and he does not fire before you press', () => {
    const r = ready('recruit', 8), smoke = () => r.shells.find((s) => s.filling === 'smoke' && s.is === 'shelf');
    r.take(r.shells.find((s) => s.is === 'shelf')!); tick(r, 0.6); if (r.held!.filling !== 'smoke') { r.load(); expect(tick(r, 1)).toContain('misfire'); tick(r, 3); }
    for (const s of r.shells.filter((q) => q.is === 'shelf')) { r.take(s); tick(r, 0.6); }
    if (r.held?.filling !== 'smoke') { r.take(smoke()!); tick(r, 0.6); }
    r.load(); expect(tick(r, 1)).toContain('right-one'); tick(r, 60); expect(r.fired).toBeNull();
    r.press(); expect(tick(r, 9)).toEqual(expect.arrayContaining(['smoke-fired', 'smoke-lands', 'smoke-told'])); expect(r.over).toBe(true); expect(r.result.fired).toBe('smoke');
  });
  it('goes on when a quick thumb loads or puts back a shell in the moment its label is clean', () => {
    for (const quick of ['load', 'putBack'] as const) {
      const r = ready('recruit', 3), g = new Game('recruit', 3); g.stash = r;
      r.take(r.shells.find((s) => s.is === 'shelf')!); tick(r, 0.6); clean(r); r[quick]();
      const events = r.step();
      expect(events).toContain('label-read'); expect(r.held).toBeNull();
      expect(() => events.forEach((e) => comment(e, g))).not.toThrow();
    }
  });
  it('ends on time, whatever nobody does', () => {
    for (const level of ['standard', 'veteran'] as const) for (let seed = 1; seed <= 20; seed++) {
      const asleep = new StashRun(level, seed, 'Almo'), seen = tick(asleep, 60); expect(seen).toContain('gary-sleeps'); expect(asleep.over).toBe(true); expect(asleep.result).toMatchObject({ fired: null, score: 0 });
      const slow = new StashRun(level, seed, 'Almo'); wake(slow); const late = tick(slow, 70);
      expect(late).toContain('no-time'); expect(slow.over).toBe(true); expect(slow.result.byItself).toBe(true); expect(slow.result.fired).not.toBeNull();
    }
  });
});
