import { describe, expect, it } from 'vitest';
import { ABREAST, CORNER, mirrored, MUDDLED, CatchRun, GOOD, OPENS, REACH, SETTLE, SHEET_UP, SHELVES, SPOTS, USED_TO_IT, type CatchEvent, type Thing } from '../src/game/catch';
import type { DifficultyId, MortarKind } from '../src/game/config';
import { Catcher } from './catcher';

const levels: DifficultyId[] = ['recruit', 'standard', 'veteran'], seeds = Array.from({ length: 16 }, (_, i) => i + 1), mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
/** Plays all of it, badly by `off` meters and `slow` seconds, or not at all. */
const play = (level: DifficultyId, seed: number, off: number | null = 0.25, slow = 0.25, what: MortarKind = 'mortar') => { const r = new CatchRun(level, seed, 'Almo', what), b = off === null ? null : new Catcher(r, off, slow), seen: CatchEvent[] = []; for (let i = 0; i < 60 * 150 && !r.over; i++) { b?.step(); seen.push(...r.step()); } return { r, seen }; };
/** Until the first shell is about to come down, with the sheet this far beside it. */
const under = (off: number, what: MortarKind = 'mortar', level: DifficultyId = 'standard', fits = (q: Thing) => q.spot === 0) => {
  for (let seed = 1; ; seed++) {
    const r = new CatchRun(level, seed, 'Almo', what); while (!r.things.length) r.step();
    const [q] = r.things; if (!fits(q)) continue;
    r.aim(q.leg.to - off); while (r.time < q.leg.lands - 0.05) r.step();
    if (Math.abs(q.leg.to - r.x - off) > 0.02) continue; // the wall was in the way
    const seen: CatchEvent[] = [], { lands } = q.leg; while (r.time < lands + 0.001) seen.push(...r.step());
    return { r, q, seen };
  }
};
const until = (r: CatchRun, done: () => boolean) => { const seen: CatchEvent[] = []; for (let i = 0; i < 60 * 60 && !done(); i++) seen.push(...r.step()); return seen; };

describe('catching shells', () => {
  it.each(levels)('%s: two who know what they are doing fill the pod in time', (level) => {
    const runs = seeds.map((s) => play(level, s).r);
    expect(runs.every((r) => r.over && r.shells === r.total)).toBe(true); expect(mean(runs.map((r) => r.result.score))).toBeGreaterThan(0.85);
  });
  it('pays for care: clumsy hands get less, and nobody at all gets next to nothing', () => {
    const good = mean(seeds.map((s) => play('veteran', s).r.result.score)), bad = mean(seeds.map((s) => play('veteran', s, 0.75, 0.6).r.result.score)), idle = mean(seeds.map((s) => play('veteran', s, null).r.result.score));
    expect(good).toBeGreaterThan(bad + 0.2); expect(bad).toBeGreaterThan(idle + 0.1); expect(idle).toBeLessThan(0.2);
  });
  it('is the same run for the same seed', () => { expect(play('standard', 7, 0.7, 0.5).r.result).toEqual(play('standard', 7, 0.7, 0.5).r.result); expect(play('standard', 7).seen).not.toEqual(play('standard', 8).seen); });

  it('bounces a shell one spot closer, and from the very middle straight into the pod', () => {
    const a = under(0.3); expect(a.seen).toContain('shell-bounce'); expect(a.q.leg.goal).toBe('sheet'); expect(Math.abs(a.q.leg.to - SPOTS[1])).toBeLessThan(0.15);
    const b = under(0); expect(b.seen).toContain('shell-swish'); expect(b.q.leg.goal).toBe('pod'); expect(until(b.r, () => b.q.end !== null)).toContain('shell-in'); expect(b.r.shells).toBe(1); expect(b.r.swishes).toBe(1);
    const c = under(0.3, 'mortar', 'standard', (q) => q.spot === 2); expect(c.seen).toContain('shell-bounce'); expect(c.q.leg.goal).toBe('pod');
  });
  it('gives one more try for a corner, and none for a miss', () => {
    const a = under((GOOD + CORNER) / 2, 'mortar', 'standard', (q) => q.spot === 1); expect(a.seen).toContain('shell-corner'); expect(a.q.leg.goal).toBe('sheet'); expect(a.q.missed).toBe(false);
    const b = under(CORNER + 0.1, 'mortar', 'standard', (q) => q.spot === 1); expect(b.q.missed).toBe(true); expect(until(b.r, () => b.q.end !== null)).toContain('shell-clonk'); expect(b.r.dropped).toBe(1); expect(b.r.stunned).toBe(true);
  });
  it('lets every third shell on the floor go off, and then nobody holds the sheet', () => {
    const { r, seen } = play('standard', 3, null), booms = seen.filter((e) => /shell-(clonk|bang|zap)/.test(e));
    expect(booms.length).toBe(r.dropped); booms.forEach((e, i) => expect(e).toBe(i % 3 === 2 ? 'shell-bang' : 'shell-clonk'));
    const q = new CatchRun('standard', 3, 'Almo'); until(q, () => q.hurt?.by === 'bang'); expect(q.holding).toBe(false); const { x } = q; q.aim(REACH[1]); for (let i = 0; i < 30; i++) q.step(); expect(q.x).toBe(x); until(q, () => !q.stunned); expect(q.holding).toBe(true);
  });
  it('makes them stiff with an EMS shell, for a moment, with the sheet in their hands', () => {
    const { r, q } = under(CORNER + 0.1, 'emsmortar', 'standard', (a) => a.spot === 1); expect(until(r, () => q.end !== null)).toContain('shell-zap');
    expect(r.hurt!.by).toBe('zap'); expect(r.holding).toBe(true); const { x } = r; r.aim(REACH[0]); for (let i = 0; i < 60; i++) r.step(); expect(r.x).toBe(x);
    expect(until(r, () => !r.stunned)).toContain('crew-up'); r.aim(REACH[0]); for (let i = 0; i < 40; i++) r.step(); expect(r.x).toBeCloseTo(REACH[0], 1);
    expect(play('standard', 3, null, 0, 'emsmortar').seen).not.toContain('shell-bang');
  });
  it('mixes them up with a gas shell: for a while they run the other way, and then to where the finger is', () => {
    const { r, q } = under(CORNER + 0.1, 'gasmortar', 'standard', (a) => a.spot === 1); expect(until(r, () => q.end !== null)).toContain('shell-gas');
    expect(r.hurt!.by).toBe('gas'); expect(r.stunned).toBe(true); expect(r.muddled).toBe(false); r.aim(REACH[0]);
    until(r, () => r.muddled); expect(r.stunned).toBe(false); for (let i = 0; i < 40; i++) r.step(); expect(r.x).toBeCloseTo(REACH[1], 1); // without touching it again
    r.aim(-0.9); for (let i = 0; i < 35; i++) r.step(); expect(r.x).toBeCloseTo(mirrored(-0.9), 1);
    const { until: ends } = r.fumes!; r.aim(REACH[0]); expect(until(r, () => !r.muddled)).toContain('gas-gone'); expect(r.time).toBeGreaterThanOrEqual(ends); expect(ends - r.fumes!.at).toBeCloseTo(MUDDLED); for (let i = 0; i < 40; i++) r.step(); expect(r.x).toBeCloseTo(REACH[0], 1);
  });
  it('turns the arrow keys around too, and does not jump when the air is clear', () => {
    const { r } = under(CORNER + 0.1, 'gasmortar', 'recruit', (a) => a.spot === 1); until(r, () => r.muddled); r.push = 1; r.step(); r.push = -1; const from = r.x; for (let i = 0; i < 12; i++) r.step(); expect(r.x).toBeGreaterThan(from); r.push = 0;
    until(r, () => r.time > r.fumes!.until - 0.05); const { x } = r; for (let i = 0; i < 12; i++) r.step(); expect(r.x).toBeCloseTo(x, 1);
  });
  it.each(levels)('%s: more gas does not keep them dizzy for good, and nobody is dizzy when the chief falls', (level) => {
    for (const seed of seeds) {
      const r = new CatchRun(level, seed, 'Almo', 'gasmortar'), b = new Catcher(r, 0.75, 0.6); let dizzy = 0, longest = 0;
      for (let i = 0; i < 60 * 240 && !r.over; i++) { b.step(); r.step(); dizzy = r.muddled ? dizzy + 1 / 60 : 0; longest = Math.max(longest, dizzy); if (r.chief && !r.chief.end) expect(r.muddled).toBe(false); }
      expect(r.over).toBe(true); expect(longest).toBeLessThan(MUDDLED + 0.05);
    }
  });
  // Scott, Dec 30, 2026: "they stay dizzy too long. You can never recover from dropping one shell". It was up to sixteen more.
  it.each(levels)('%s: one gas shell on the floor does not lead to the next, however long it takes to see that left is right', (level) => {
    for (const wits of [0, 0.7, 1.2, Infinity]) {
      const runs = seeds.flatMap((seed) => [2, 5].map((nth) => {
        const r = new CatchRun(level, seed, 'Almo', 'gasmortar'), b = new Catcher(r, 0.25, 0.3, wits);
        for (let i = 0; i < 60 * 240 && !r.over; i++) {
          const q = r.dropped || r.shells < nth ? undefined : r.flying.filter((a) => !a.missed && a.kind === 'shell' && a.leg.goal === 'sheet').sort((a, c) => a.leg.lands - c.leg.lands)[0];
          if (q) r.aim(q.leg.to > -0.6 ? REACH[0] : REACH[1]); else b.step(); // lets that one go
          r.step();
        }
        return r;
      }));
      expect(runs.every((r) => r.dropped >= 1 && r.shells === r.total && r.result.saved)).toBe(true);
      expect(Math.max(...runs.map((r) => r.dropped))).toBeLessThanOrEqual(3); expect(mean(runs.map((r) => r.dropped))).toBeLessThan(1.5);
    }
  });
  it('has them wait upstairs while the crew below is dizzy, and only makes them cough if more gas follows at once', () => {
    for (const seed of seeds) {
      const r = new CatchRun('veteran', seed, 'Almo', 'gasmortar'); until(r, () => !!r.fumes); const { until: ends } = r.fumes!, up = new Set(r.things.map((q) => q.id));
      until(r, () => { for (const q of r.things) if (!up.has(q.id)) expect(q.leg.lands).toBeGreaterThanOrEqual(ends + SETTLE); return r.time > ends + USED_TO_IT - 0.05; }); expect(r.fumes!.until).toBe(ends);
    }
  });
  it.each(levels)('%s: somebody careful fills the pod with gas shells, and clumsy hands get less', (level) => {
    const good = seeds.map((s) => play(level, s, 0.25, 0.25, 'gasmortar').r), bad = seeds.map((s) => play(level, s, 0.75, 0.6, 'gasmortar').r);
    expect(good.every((r) => r.shells === r.total)).toBe(true); expect(mean(good.map((r) => r.result.score))).toBeGreaterThan(0.85); expect(mean(bad.map((r) => r.result.score))).toBeLessThan(mean(good.map((r) => r.result.score)) - 0.05); expect(mean(bad.map((r) => r.result.score))).toBeGreaterThan(0.3);
  });
  it('puts whatever else is caught into the pod too, and does not mind if it is not', () => {
    const { r } = play('veteran', 2); expect(r.things.filter((q) => q.kind === 'junk').length).toBe(r.rules.junk);
    const caught = new CatchRun('veteran', 2, 'Almo'), bot = new Catcher(caught); let odd: Thing | undefined;
    const seen = until(caught, () => { odd = caught.flying.find((q) => q.kind === 'junk'); if (odd && !odd.bounces) caught.aim(odd.leg.to); else bot.step(); return caught.junk > 0; });
    expect(seen).toContain('junk-in'); expect(caught.hurt?.at ?? 0).not.toBe(caught.time);
    const { r: s, seen: all } = play('standard', 3), fell = all.indexOf('junk-floor'); expect(fell).toBeGreaterThan(0); expect(s.dropped + s.junk).toBeLessThan(3);
  });
  it('drops the chief last, and gets them back upstairs if somebody holds the sheet there', () => {
    const { r, seen } = play('standard', 1), end = seen.filter((e) => /chief|told|away/.test(e)); expect(end).toEqual(['chief-leans', 'chief-falls', 'chief-saved', 'mortar-away', 'sheet-told']); expect(r.chief!.end).toBe('top'); expect(r.result.saved).toBe(true);
    const s = new CatchRun('standard', 1, 'Almo'), bot = new Catcher(s), after = until(s, () => { if (s.phase === 'chief') s.aim(REACH[1]); else bot.step(); return s.over; }); expect(after).toContain('chief-splat'); expect(s.result.saved).toBe(false); expect(s.result.score).toBeLessThan(r.result.score);
  });
  it('is over when the time is, but only once the air is clear', () => {
    const { r, seen } = play('veteran', 1, null); expect(seen).toContain('sheet-last'); expect(r.fullAt).toBeGreaterThanOrEqual(OPENS + r.seconds); expect(r.shells).toBeLessThan(r.total); expect(r.over).toBe(true);
    for (const q of r.things) if (q.kind !== 'chief') expect(q.leg.at).toBeLessThan(OPENS + r.seconds + r.rules.wind + 6);
  });
  it.each(levels)('%s: the last shell fills the last shelf', (level) => {
    const r = new CatchRun(level, 1, 'Almo'); expect(r.shelves * ABREAST).toBe(r.total); expect(r.shelves).toBeLessThanOrEqual(SHELVES);
  });
  it('waits for a Recruit', () => { const r = new CatchRun('recruit', 1, 'Almo'); for (let i = 0; i < 60 * 180; i++) r.step(); expect(r.phase).toBe('catch'); expect(r.secondsLeft).toBe(Infinity); });
  it('never asks for two places at once', () => {
    for (const level of levels) for (const seed of seeds) {
      const r = new CatchRun(level, seed, 'Almo'), bot = new Catcher(r, 0.05, 0); for (let i = 0; i < 60 * 150 && !r.over; i++) { bot.step(); r.step(); }
      expect(r.dropped, `${level} ${seed}`).toBeLessThanOrEqual(1); expect(r.shells).toBe(r.total);
    }
  });
  it('stays between the wall and the pod, and flies in one line from hand to sheet', () => {
    const r = new CatchRun('standard', 4, 'Almo'); r.aim(-9); expect(r.target).toBe(REACH[0]); r.aim(9); expect(r.target).toBe(REACH[1]);
    until(r, () => r.things.length > 0); const [q] = r.things; expect(r.where(q, q.leg.lands).x).toBeCloseTo(q.leg.to, 3); expect(r.where(q, q.leg.lands).y).toBeCloseTo(SHEET_UP, 3);
    r.push = -1; for (let i = 0; i < 120; i++) r.step(); r.push = 1; for (let i = 0; i < 200; i++) { r.step(); expect(r.x).toBeLessThanOrEqual(REACH[1] + 0.02); } expect(r.x).toBeGreaterThan(0.5);
  });
});
