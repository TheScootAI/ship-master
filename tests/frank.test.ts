import { describe, expect, it } from 'vitest';
import { EXTRACT_AFTER, EXTRACT_CLOCK, FLIGHT } from '../src/game/config';
import { FrankRun, PELICAN_HALF, SKY_LANE } from '../src/game/frank';
import { LINES } from '../src/ui/lines';
import { Game } from '../src/game/game';
import { byId } from '../src/game/stratagems';
import { mind } from './drive';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const until = (run: FrankRun, done: () => boolean, each: () => void = () => {}) => { const seen: string[] = []; for (let i = 0; i < 60 * 90 && !done(); i++) { each(); seen.push(...run.step()); } return seen; };

describe('an empty Pelican, and why it takes three minutes', () => {
  it.each(LEVELS)('%s: someone who pays attention gets him through his list, unseen and unscratched', (level) => {
    let left = 0, full = 0, clean = 0;
    for (let seed = 0; seed < 200; seed++) {
      const run = new FrankRun(level, seed, 'Almo');
      until(run, () => run.over, () => mind(run));
      expect(run.over).toBe(true);
      const r = run.result;
      full += +(r.done.length === r.list.length); clean += +(!r.dents && !r.caught.length); left += (run.timed ? r.left : EXTRACT_CLOCK - r.waited) / 200;
    }
    expect(full).toBeGreaterThan(190);
    expect(clean).toBeGreaterThan(190);
    expect(left).toBeGreaterThan(15); // on the clock, so there is time for a mistake or two
    expect(left).toBeLessThan(90);
  });
  it.each(LEVELS)('%s: left alone he is seen, hits things, and is late', (level) => {
    let late = 0, trouble = 0;
    for (let seed = 0; seed < 100; seed++) {
      const run = new FrankRun(level, seed, 'Almo');
      until(run, () => run.over);
      late += +(run.result.left === 0 && run.result.done.length < FLIGHT[level].chores);
      trouble += (run.result.caught.length + run.result.dents) / 100;
    }
    if (level === 'recruit') expect(late).toBe(0); // nobody is counting
    else expect(late).toBeGreaterThan(65); // now and then he is lucky
    expect(trouble).toBeGreaterThan(level === 'recruit' ? 3 : 5);
  });
  it('gets nothing done with his hands on the stick', () => {
    const run = new FrankRun('standard', 4, 'Almo');
    until(run, () => run.over, () => run.hold(true));
    expect(run.result.done).toEqual([]);
    expect(run.result.caught).toEqual([]);
  });
  it('starts a thing over when he is seen at it, and when he flies into a mountain', () => {
    const run = new FrankRun('standard', 4, 'Almo');
    until(run, () => run.busy);
    for (let i = 0; i < 6000 && !run.over; i++) {
      const at = run.at, seen = run.step();
      if (seen.includes('call-caught')) expect(run.progress[at]).toBe(0);
      if (seen.includes('peak-hit')) expect(run.progress[at]).toBe(0);
    }
  });
  it('is in a hurry as soon as the list is done, and nothing is in the way then', () => {
    const run = new FrankRun('recruit', 9, 'Almo'), seen = until(run, () => run.phase === 'rush', () => mind(run));
    expect(seen).toContain('list-done');
    const clock = run.waited;
    expect(clock).toBeGreaterThan(0); expect(clock).toBeLessThan(EXTRACT_CLOCK);
    const rest = until(run, () => run.over);
    expect(rest).not.toContain('peak-hit'); expect(rest).not.toContain('call-on');
    expect(rest.filter((e) => ['touchdown', 'ramp', 'frank-verdict'].includes(e))).toEqual(['touchdown', 'ramp', 'frank-verdict']);
    expect(run.result.waited).toBe(clock);
  });
  it('stays inside its lane, and steers only with a hand on the stick', () => {
    const run = new FrankRun('standard', 4, 'Almo');
    until(run, () => run.busy);
    run.steer(5);
    until(run, () => run.time > 5);
    expect(run.x).toBe(0);
    run.hold(true);
    until(run, () => run.time > 8, () => run.steer(99));
    expect(run.x).toBeCloseTo(SKY_LANE, 1);
  });
  it('is the same flight for the same seed and hands', () => {
    const [a, b] = [0, 1].map(() => { const run = new FrankRun('veteran', 77, 'Almo'); return until(run, () => run.over, () => mind(run)).join(); });
    expect(a).toBe(b);
  });
  it('comes for the squad after enough calls, and then the shift goes on', () => {
    const g = new Game('standard', 5), events: string[] = [];
    const go = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) { if (g.run) g.run.over || (g.run.time < 0); g.advance(1 / 60); } };
    for (let i = 0; i < EXTRACT_AFTER; i++) {
      expect(g.frank).toBeNull();
      g.miniGames = i === EXTRACT_AFTER - 1; g.lock('shield'); // calls without anything to play, and one where nobody pedals
      while (g.pedal) go(0.1);
      go(2.5);
    }
    go(15);
    expect(g.frank).not.toBeNull();
    expect(g.away).toBe(true);
    g.onEvent = (e) => events.push(e);
    for (let i = 0; i < 60 * 80 && g.frank; i++) g.advance(1 / 60);
    expect(g.frank).toBeNull();
    expect(events.slice(-2)[0]).toBe('run-done');
    expect(g.lastPay).toMatchObject({ practice: false, requestId: 0 });
    expect(g.lastFlight).not.toBeNull();
    expect(g.away).toBe(false);
  });
});

it.each(['all of it', 'one arrow'])('waits for a call that is already being worked on: %s', (typed) => {
  const g = new Game('standard', 7), go = (s: number) => { for (let i = 0; i < s * 60; i++) g.advance(1 / 60); };
  const relay = () => { g.lock('shield'); while (g.pedal) g.advance(1 / 60); g.errorLeft = 0; }; // nobody pedals, and it goes down as it is
  g.stats.calls = EXTRACT_AFTER - 1;
  g.miniGames = true; relay(); // its pod is on the way down, and the next diver is calling
  expect(g.drops).toHaveLength(1);
  const id = g.activeId, { code } = byId.get(g.active.stratagemId)!;
  for (const a of typed === 'all of it' ? code : code.slice(0, 1)) g.arrow(a);
  go(10);
  expect(g.drops).toHaveLength(0);
  expect(g.frank).toBeNull();
  expect(g.activeId).toBe(id);
  g.errorLeft = 0; relay(); go(0.1);
  expect(g.frank).not.toBeNull(); // straight after it, before another call can be started
  while (g.frank) { g.frank.step(); g.advance(1 / 60); }
  expect(g.active.entered).toHaveLength(0);
  g.arrow(byId.get(g.active.stratagemId)!.code[0]);
  expect(g.active.entered).toHaveLength(1); // the arrows work
  go(30);
  expect(g.frank).toBeNull(); // and he does not come twice
});

it('in a hurry he goes around the mountain that was still ahead', () => {
  let met = 0;
  for (const level of LEVELS) for (let seed = 0; seed < 200; seed++) {
    const run = new FrankRun(level, seed, 'Almo');
    until(run, () => run.phase === 'rush', () => mind(run));
    const ahead = run.peaks.filter((p) => p.at > run.time), [next] = ahead, { dents } = run;
    if (!next || !run.left) continue;
    if (next.at - run.time < 0.45) continue; // that one he had already dealt with
    met++;
    until(run, () => next.at <= run.time || run.phase === 'land');
    expect(run.phase, `${level} ${seed}`).toBe('rush');
    expect(Math.abs(next.x - run.x), `${level} ${seed}`).toBeGreaterThan(next.half + PELICAN_HALF - 0.4);
    expect(run.dents).toBe(dents);
  }
  expect(met).toBeGreaterThan(20);
});

describe('what is said on the way', () => {
  it('Frank has a line for everything on his list, and an excuse for being seen at it', () => {
    const said: Record<string, string[]> = LINES.frank;
    for (const chore of new FrankRun('veteran', 1, 'Almo').list) { expect(said[chore]?.length, chore).toBeGreaterThan(0); expect(said[`seen${chore}`]?.length, chore).toBeGreaterThan(0); }
  });
});

it('pays a practice flight as practice', () => {
  const g = new Game('recruit', 3);
  g.practiceFrank();
  for (let i = 0; i < 60 * 80 && g.frank; i++) g.advance(1 / 60);
  expect(g.lastPay).toMatchObject({ practice: true });
});

it.each(LEVELS)('%s: the way around that is pointed out always has room, and gets him past', (level) => {
  let met = 0;
  for (let seed = 0; seed < 150; seed++) {
    const run = new FrankRun(level, seed, 'Almo');
    let last = 0;
    // Someone who only looks at the arrow, and hugs whichever edge it sends him to.
    until(run, () => run.phase !== 'fly' && run.phase !== 'leave', () => {
      const d = run.danger;
      if (d) { const way = run.wayAround(d.peak); expect(Math.abs(d.peak.x + way * (d.peak.half + PELICAN_HALF))).toBeLessThan(SKY_LANE); run.hold(true); run.steer(way * SKY_LANE); last = run.time; met++; }
      else if (run.call) run.hold(true); else if (run.time > last + 0.2) run.hold(false);
    });
    expect(run.dents, `${level} ${seed}`).toBe(0);
  }
  expect(met).toBeGreaterThan(100);
});

it.each(LEVELS)('%s: a careful player who waits for every call to end is on time, with room for a mistake', (level) => {
  let left = 0, late = 0, score = 0;
  for (let seed = 0; seed < 150; seed++) {
    const run = new FrankRun(level, seed, 'Almo');
    let keep = 0;
    until(run, () => run.over, () => {
      const { danger: d, call: c } = run;
      if ((c && run.time > c.ringAt + 0.45) || (d && d.eta < 1.5 && run.time > d.peak.seenAt + 0.45)) keep = run.time + 0.4;
      run.hold(run.time < keep);
      if (d) run.steer(d.peak.x + run.wayAround(d.peak) * (d.peak.half + PELICAN_HALF + 0.7));
    });
    left += (run.timed ? run.result.left : EXTRACT_CLOCK - run.result.waited) / 150; late += +(run.result.left <= 0); score += run.result.score / 150;
  }
  expect(late).toBeLessThan(4);
  expect(left).toBeGreaterThan(20); // a mistake costs about that much of the clock
  expect(score).toBeGreaterThan(0.55); expect(score).toBeLessThan(0.9);
});

it('takes as long as it takes on Recruit, and leaves less time on Veteran', () => {
  const run = new FrankRun('recruit', 5, 'Almo');
  until(run, () => run.phase === 'fly');
  run.hold(true); // and nothing gets done
  for (let i = 0; i < 60 * 300; i++) { const d = run.danger; if (d) run.steer(d.peak.x + run.wayAround(d.peak) * (d.peak.half + PELICAN_HALF + 0.7)); expect(run.step()).not.toContain('time-up'); }
  expect(run.phase).toBe('fly');
  until(run, () => run.over, () => mind(run));
  const r = run.result;
  expect(r.done).toEqual(r.list);
  expect(r.waited).toBeGreaterThan(EXTRACT_CLOCK);
  expect(r.score).toBeGreaterThan(0.6); expect(r.score).toBeLessThan(0.9);
  expect(FLIGHT.veteran.seconds).toBeLessThan(FLIGHT.standard.seconds);
});
