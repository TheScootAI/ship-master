import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { BELTS, FeedRun, GRACE, LINKS, OPENS, type BeltKind, type FeedEvent } from '../src/game/feed';
import { Game } from '../src/game/game';
import { byId } from '../src/game/stratagems';
import { send } from './drive';
import { Feeder } from './feeder';

const { total: DRUM, mouth: MOUTH } = BELTS.beltlauncher, belts: BeltKind[] = ['beltlauncher', 'maxigun'];
const levels: DifficultyId[] = ['recruit', 'standard', 'veteran'], seeds = Array.from({ length: 16 }, (_, i) => i + 1), mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
const play = (level: DifficultyId, seed: number, beat: number | null = 0.27, slips = 0, belt: BeltKind = 'beltlauncher') => { const r = new FeedRun(level, seed, 'Almo', belt), b = beat === null ? null : new Feeder(r, beat, slips), seen: FeedEvent[] = []; for (let i = 0; i < 60 * 120 && !r.over; i++) { b?.step(); seen.push(...r.step()); } return { r, seen }; };
const until = (r: FeedRun, done: () => boolean) => { const seen: FeedEvent[] = []; for (let i = 0; i < 60 * 60 && !done(); i++) seen.push(...r.step()); return seen; };

describe('filling the belt', () => {
  it.each(levels)('%s: quick hands fill all of it', (level) => {
    const runs = seeds.map((s) => play(level, s, 0.2).r);
    expect(runs.every((r) => r.over && r.loaded === DRUM && !r.gaps)).toBe(true); expect(mean(runs.map((r) => r.result.score))).toBeGreaterThan(0.9);
  });
  it('pays for speed: slow hands leave holes, and nobody at all gets nothing', () => {
    const at = (beat: number | null, slips = 0) => mean(seeds.map((s) => play('standard', s, beat, slips).r.result.score));
    const usual = at(0.4, 0.05), slow = at(0.6, 0.05), idle = at(null); // a tap somewhere else every 0.4 seconds, and one in twenty beside it
    expect(usual).toBeGreaterThan(0.85); expect(usual).toBeLessThan(0.97); expect(slow).toBeLessThan(usual - 0.2); expect(slow).toBeGreaterThan(0.15); expect(idle).toBe(0);
  });
  it('lets good hands and eyes keep up', () => { // Scott, 2026-12-30: with stuck things in it, it was too hard
    expect(mean(seeds.map((s) => play('standard', s, 0.4).r.bad))).toBeLessThan(1); expect(mean(seeds.map((s) => play('standard', s, 0.5).r.bad))).toBeGreaterThan(0.5);
  });
  it('is over after exactly as many seconds as the clock says', () => {
    for (const level of ['standard', 'veteran'] as const) { const { r, seen } = play(level, 3, null); expect(r.doneAt).toBeGreaterThan(OPENS + r.seconds - 0.1); expect(r.doneAt).toBeLessThan(OPENS + r.seconds + 0.1); expect(seen.filter((e) => e === 'feed-last')).toHaveLength(1); }
  });
  it('is the same run for the same seed', () => { expect(play('standard', 7, 0.4).r.result).toEqual(play('standard', 7, 0.4).r.result); expect(play('standard', 7).r.links).not.toEqual(play('standard', 8).r.links); });

  it('starts with half a drum, and with holes where the night shift was tired', () => {
    for (const level of levels) for (const seed of seeds) {
      const r = new FeedRun(level, seed, 'Almo'); expect(r.loaded).toBe(DRUM - LINKS); expect(r.links).toHaveLength(LINKS);
      expect(r.links.filter((l) => l.early)).toHaveLength(r.rules.done); expect(r.links.filter((l) => l.holds === 'junk')).toHaveLength(r.rules.junk); expect(r.links.filter((l) => l.holds === 'dud')).toHaveLength(r.rules.topless);
      expect(r.links.slice(0, 4).every((l) => !l.holds)).toBe(true);
    }
  });
  it('puts a grenade in with one tap, and takes it out with another, but not by accident', () => {
    const r = new FeedRun('standard', 1, 'Almo'); r.tap(0); expect(r.links[0].holds).toBeNull(); until(r, () => r.open);
    r.tap(0); expect(r.links[0].holds).toBe('good'); r.tap(0); expect(r.links[0].holds).toBe('good'); expect(r.step()).toContain('link-in');
    until(r, () => r.time > r.links[0].at + GRACE); r.tap(0); expect(r.links[0].holds).toBeNull(); expect(r.knocked).toBe(1); expect(r.tosses.at(-1)!.what).toBe('good'); expect(r.step()).toContain('link-out');
  });
  it.each(['junk', 'dud'] as const)('a %s comes out with one tap, and the next one puts a grenade in', (kind) => { // Scott, 2026-12-30: one tap is enough
    const r = new FeedRun('standard', 2, 'Almo'), i = r.links.findIndex((l) => l.holds === kind), what = kind === 'dud' ? 'dud' : r.links[i].what; until(r, () => r.at(i) > 1);
    r.tap(i); expect(r.links[i].holds).toBeNull(); expect(r.tosses.at(-1)!.what).toBe(what); expect(r.knocked).toBe(0); expect(r.step()).toContain(kind === 'dud' ? 'link-dud' : 'link-junk');
    r.tap(i); expect(r.links[i].holds).toBe('good'); r.tap(i); expect(r.links[i].holds).toBe('good');
  });
  it('takes every grenade from the supply, one after the other, also one that replaces another', () => {
    const { r } = play('standard', 6, 0.4, 0.1), mine = r.links.filter((l) => l.at > 0 && l.holds === 'good'); expect(r.knocked).toBeGreaterThan(0); expect(r.takes).toHaveLength(r.filled);
    for (const l of mine) expect(r.takes[l.nth]).toBe(l.at); expect(new Set(mine.map((l) => l.nth)).size).toBe(mine.length); expect(r.links.filter((l) => l.early).every((l) => l.nth === -1 || l.at > 0)).toBe(true);
  });
  it('hides the ones without a top next to good ones', () => {
    for (const level of levels) { let near = 0, all = 0; for (const seed of seeds) { const { links } = new FeedRun(level, seed, 'Almo'); links.forEach((l, i) => { if (l.holds === 'dud') { all++; near += +(links[i - 1].holds === 'good' || links[i + 1].holds === 'good'); } }); } expect(near / all).toBeGreaterThan(0.7); }
  });
  it('cannot reach what has not come yet, or what is in the drum', () => {
    const r = new FeedRun('standard', 2, 'Almo'); until(r, () => r.open); const far = r.links.findIndex((l, i) => i > 8 && !l.holds); r.tap(far); expect(r.links[far].holds).toBeNull(); until(r, () => r.eaten > 2); r.tap(0); expect(r.links[0].holds).toBeNull(); expect(r.gaps).toBeGreaterThan(1);
  });
  it('swallows a banana if nobody takes it out, and says so', () => {
    const { r, seen } = play('veteran', 5, null); expect(r.junk).toHaveLength(r.rules.junk); expect(seen.filter((e) => e === 'feed-junk')).toHaveLength(r.rules.junk); expect(r.duds).toBe(r.rules.topless); expect(seen.filter((e) => e === 'feed-dud')).toHaveLength(r.rules.topless); expect(r.loaded + r.gaps + r.junk.length + r.duds).toBe(DRUM);
  });
  it('goes faster twice, every time Almo asks, and never slower', () => {
    const r = new FeedRun('standard', 4, 'Almo'), seen: FeedEvent[] = []; let was = 0; until(r, () => r.open); while (r.open) { seen.push(...r.step()); if (r.open) { expect(r.speed).toBeGreaterThanOrEqual(was - 1e-9); was = r.speed; } }
    expect(seen.filter((e) => e === 'feed-faster')).toHaveLength(2); expect(was).toBeLessThan(4.2);
  });
  it('waits for a Recruit, and goes on when the hole is filled', () => {
    const r = new FeedRun('recruit', 1, 'Almo'), seen = until(r, () => r.time > 40); expect(seen.filter((e) => e === 'feed-waits')).toHaveLength(1); expect(r.waits).toBe(true); expect(r.gaps).toBe(0); expect(r.eaten).toBe(0); expect(r.at(0)).toBeLessThan(MOUTH);
    const { moved } = r; r.tap(0); r.tap(1); r.tap(2); until(r, () => r.moved > moved + 1); expect(r.waits).toBe(false);
    for (const s of seeds) expect(play('recruit', s, 1.4).r.gaps).toBe(0);
  });
  it('ends with the lid, the handle, and off it goes', () => expect(play('standard', 1).seen.filter((e) => /lid|shut|told|away/.test(e))).toEqual(['feed-lid', 'feed-shut', 'belt-away', 'feed-told']));
  it('goes down in a blue pod with what was put in it', () => {
    const g = new Game('standard', 3); g.practice('beltlauncher'); expect(g.feed).not.toBeNull(); expect(byId.get('beltlauncher')!.pod).toBe('blue');
    const h = new Game('standard', 3); send(h, 'beltlauncher'); const bot = new Feeder(h.feed!); while (h.feed) { bot.step(); h.advance(1 / 60); } expect(h.lastFeed!.loaded).toBe(DRUM); expect(h.drops.at(-1)!.belt!.loaded).toBe(DRUM);
  });
});

// Scott, 2026-12-30: "Can do the same thing for the belt fed mini gun stratagem but with bullets".
describe('the same with bullets', () => {
  it.each(levels)('%s: quick hands load all thousand', (level) => {
    const runs = seeds.map((s) => play(level, s, 0.2, 0, 'maxigun')); for (const { r, seen } of runs) { expect(r.loaded).toBe(1000); expect(seen.filter((e) => e === 'gun-spins')).toHaveLength(1); expect(seen.filter((e) => e === 'rounds-gone')).toHaveLength(LINKS); }
    expect(mean(runs.map(({ r }) => r.result.score))).toBeGreaterThan(0.9);
  });
  it('is about as hard as the one with grenades', () => {
    for (const beat of [0.4, 0.5]) { const [a, b] = belts.map((belt) => mean(seeds.map((s) => play('standard', s, beat, 0.05, belt).r.result.score))); expect(Math.abs(a - b)).toBeLessThan(0.08); }
    expect(mean(seeds.map((s) => play('standard', s, null, 0, 'maxigun').r.result.score))).toBe(0);
  });
  it('counts five rounds for every link', () => {
    const { r, seen } = play('veteran', 5, null, 0, 'maxigun'); expect(r.loaded).toBe(1000 - 5 * (r.gaps + r.junk.length + r.duds)); expect(r.duds).toBe(r.rules.topless); expect(seen).not.toContain('gun-spins'); expect(seen).not.toContain('link-in');
    expect(new FeedRun('standard', 1, 'Fibi', 'maxigun').loaded).toBe(700);
  });
  it.each(['junk', 'dud'] as const)('takes a %s out with one tap', (kind) => {
    const r = new FeedRun('standard', 2, 'Fibi', 'maxigun'), i = r.links.findIndex((l) => l.holds === kind); until(r, () => r.at(i) > 1); r.tap(i); expect(r.links[i].holds).toBeNull(); expect(r.knocked).toBe(0); expect(r.step()).toContain(kind === 'dud' ? 'rounds-back' : 'link-junk'); r.tap(i); expect(r.links[i].holds).toBe('good'); expect(r.step()).toContain('rounds-in');
  });
  it('waits for a Recruit', () => { const r = new FeedRun('recruit', 1, 'Fibi', 'maxigun'); until(r, () => r.time > 40); expect(r.waits).toBe(true); expect(r.bad).toBe(0); for (const s of seeds) expect(play('recruit', s, 1.4, 0, 'maxigun').r.bad).toBe(0); });
  it('goes down in a blue pod, for anybody', () => {
    const h = new Game('standard', 3); send(h, 'maxigun'); expect(h.feed!.belt).toBe('maxigun'); const bot = new Feeder(h.feed!); while (h.feed) { bot.step(); h.advance(1 / 60); } expect(h.lastFeed!.loaded).toBe(1000); expect(h.drops.at(-1)!.belt!.belt).toBe('maxigun');
  });
});
