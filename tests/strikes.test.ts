import { describe, expect, it } from 'vitest';
import { SQUAD } from '../src/game/config';
import { CAST, LINES } from '../src/ui/lines';
import { Game } from '../src/game/game';
import { LaserRun } from '../src/game/laser';
import { FALL as SHELL_FALL, PrecisionRun, hitReach } from '../src/game/precision';
import { RailRun, sizeOf } from '../src/game/rail';
import { RhythmRun } from '../src/game/rhythm';
import { arrowAt } from '../src/ui/beats';
import { NapalmRun } from '../src/game/napalm';
import { LightSalvoRun, SalvoRun } from '../src/game/salvo';
import { FALL, EagleRun } from '../src/game/eagle';
import { BOMBLETS, CANISTERS, ClusterRun } from '../src/game/cluster';
import { GasRun } from '../src/game/gas';
import { EACH, RocketRun, VOLLEYS } from '../src/game/rockets';
import { ROUNDS, StrafeRun } from '../src/game/strafe';
import { SmokeRun } from '../src/game/smoke';
import { HeavyRun } from '../src/game/heavy';
import { GatlingRun } from '../src/game/gatling';
import { coldest, gunner, pilot, shellAt } from './pilot';
import { INTRO, type Bot, type RunEvent, type Skirmish } from '../src/game/skirmish';
import { send } from './drive';

const TIMED = ['standard', 'veteran'] as const; // on Recruit nothing ends by itself: tests/levels.test.ts
const LEVELS = ['recruit', 'standard', 'veteran'] as const;
/** Plays a run to the end and returns everything that happened. */
function play<R extends Skirmish>(run: R, hand: (r: R) => void = () => {}): RunEvent[] {
  const all: RunEvent[] = [];
  for (let i = 0; !run.over; i++) { if (i > 60 * 60) throw new Error('never ended'); hand(run); all.push(...run.step()); }
  return all;
}
/** Shells the thickest crowd that is not next to a diver, like a decent player. */
const shell = (r: SalvoRun) => {
  if (r.loaded < 1) return;
  const best = shellAt(r);
  if (best) { r.aimAt(best.x, best.y); r.fire(); }
  else if (r.time > 30) r.fire(); // no safe shot left, and on Recruit nothing else ends it
};

describe('the 380', () => {
  it('waits 1.5 seconds between shells, however fast you tap', () => {
    const run = new SalvoRun('veteran', 3, 'Almo');
    const events = play(run, (r) => { r.aimAt(r.circle!.x, r.circle!.y); r.fire(); }); // tapping every tick
    expect(run.landed).toHaveLength(9);
    for (let i = 1; i < run.landed.length; i++) expect(run.landed[i].firedAt - run.landed[i - 1].firedAt).toBeGreaterThan(1.49);
    expect(events).toContain('not-ready');
    expect(events.filter((e) => e === 'shell-hit')).toHaveLength(9);
    expect(events.slice(-1)).toEqual(['verdict']); // the screen only redraws on events
  });
  it('lands each shell where it was tapped, even if the next tap comes first', () => {
    const run = new SalvoRun('recruit', 3, 'Almo');
    while (run.time < INTRO + 0.1) run.step();
    const { x, y } = run.circle!;
    run.aimAt(x - 5, y - 9); run.fire(); run.aimAt(x + 4, y + 6);
    while (!run.landed.length) run.step();
    expect(run.landed[0]).toMatchObject({ x: x - 5, y: y - 9 });
  });
  it.each(LEVELS)('%s: good shooting clears most of it', (level) => {
    let score = 0;
    for (let seed = 1; seed <= 40; seed++) { const run = new SalvoRun(level, seed, 'Almo', seed % 2 === 0); play(run, shell); score += run.result.score / 40; }
    expect(score).toBeGreaterThan(0.7);
  });
  it.each(TIMED)('%s: doing nothing clears none of it', (level) => {
    const idle = new SalvoRun(level, 1, 'Almo');
    play(idle);
    expect(idle.result.score).toBe(0);
  });
  it('a shell on the squad costs score', () => {
    const run = new SalvoRun('standard', 4, 'Almo');
    play(run, (r) => { const d = r.divers.find((q) => q.burnedAt === null && Math.hypot(q.x - r.circle!.x, q.y - r.circle!.y) < r.circle!.reach); if (d) { r.aimAt(d.x, d.y); r.fire(); } });
    expect(run.result.burned.length).toBeGreaterThan(0);
    expect(run.result.score).toBeLessThan(0.5);
  });
});

describe('the barrages', () => {
  const BARRAGES = [SalvoRun, LightSalvoRun, NapalmRun];
  it.each(LEVELS)('%s: the 380 reaches further, hits wider and loads slower than the 120, and the napalm is slower still', (level) => {
    const [heavy, light, napalm] = BARRAGES.map((Run) => new Run(level, 1, 'Almo'));
    expect(heavy.gun.reach).toBeGreaterThan(light.gun.reach * 1.3);
    expect(heavy.radius).toBeGreaterThan(light.radius * 1.2);
    expect(heavy.gun.reload).toBeGreaterThan(light.gun.reload * 1.5);
    expect(napalm.gun.reload).toBeGreaterThan(heavy.gun.reload);
  });
  it('keep to a circle on the map: just outside counts as its edge, and further off nothing is fired', () => {
    for (const Run of BARRAGES) for (let seed = 1; seed <= 20; seed++) {
      const run = new Run('standard', seed, 'Almo'), { x, y, reach } = run.circle!, events: RunEvent[] = [];
      expect(Math.min(x, y, run.width - x, run.height - y)).toBeGreaterThanOrEqual(reach);
      while (run.time < INTRO + 0.1) run.step();
      const up = y > run.height / 2 ? -1 : 1; // where there is more room
      run.aimAt(x, y + up * (reach + 4)); run.fire(); events.push(...run.step());
      expect(run.shells).toHaveLength(0);
      expect(events).toContain('out-of-reach');
      run.aimAt(x, y + up * (reach + 1)); run.fire();
      expect(Math.abs(run.shells[0].y - y)).toBeCloseTo(reach);
    }
  });
  it('no bot ever gets away from the guns', () => {
    for (const Run of BARRAGES) for (const level of LEVELS) for (let seed = 1; seed <= 12; seed++) {
      const run = new Run(level, seed, 'Almo'), { x, y, reach } = run.circle!;
      let farthest = 0; // checked once a run: a million calls of expect took longer than all the barrages
      while (run.time < 16) { run.step(); for (const b of run.bots) farthest = Math.max(farthest, Math.hypot(b.x - x, b.y - y)); }
      expect(farthest).toBeGreaterThan(0);
      expect(farthest).toBeLessThan(reach + 3);
    }
  });
  it.each(LEVELS)('%s: quick hands clear most of the small circle', (level) => {
    let score = 0;
    for (let seed = 1; seed <= 40; seed++) { const run = new LightSalvoRun(level, seed, 'Almo'); play(run, shell); score += run.result.score / 40; }
    expect(score).toBeGreaterThan(0.7);
  });
});

describe('the napalm', () => {
  const light = (r: NapalmRun) => { if (r.loaded < 1 || r.shells.length || !r.firing) return; const p = coldest(r); r.aimAt(p.x, p.y); r.fire(); };
  it.each(LEVELS)('%s: shells put where it is not burning yet set the whole circle on fire, and that ends it', (level) => {
    for (let seed = 1; seed <= 12; seed++) {
      const run = new NapalmRun(level, seed, 'Almo'), events = play(run, light), { x, y, reach } = run.circle!;
      expect(run.covered).toBe(1);
      expect(events).toContain('ablaze');
      expect(run.result.score).toBeGreaterThan(0.85);
      for (let a = 0; a < 6.28; a += 0.3) for (const out of [0, 0.4, 0.75, 0.93]) expect(run.burning({ x: x + Math.cos(a) * reach * out, y: y + Math.sin(a) * reach * out })).toBe(true);
    }
  });
  it('shells all in one place leave most of it cold', () => {
    const run = new NapalmRun('standard', 2, 'Almo');
    play(run, (r) => { r.aimAt(r.circle!.x, r.circle!.y); r.fire(); });
    expect(run.covered).toBeLessThan(0.35);
    expect(run.result.score).toBeLessThan(0.45);
  });
  it('the squad starts outside the circle and does not walk into the fire', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const run = new NapalmRun('veteran', seed, 'Almo');
      for (const d of run.divers) expect(Math.hypot(d.x - run.circle!.x, d.y - run.circle!.y)).toBeGreaterThan(run.gun.reach + 2);
      play(run, light);
      expect(run.result.burned.length).toBeLessThan(2);
    }
  });
});

describe('the railcannon', () => {
  const pick = (run: RailRun, choose: (r: RailRun) => Bot, wait = 0.5) => play(run, (r) => {
    if (r.picked || r.time < INTRO + wait) return;
    const b = choose(r); r.aimAt(b.x, b.y); r.fire();
  });
  it.each(LEVELS)('%s: there is always one clear largest, and tapping it wins', (level) => {
    for (let seed = 1; seed <= 60; seed++) {
      const run = new RailRun(level, seed, 'Almo', seed % 2 === 0), [a, b] = run.bots.map(sizeOf).sort((p, q) => q - p);
      expect(b / a).toBeLessThan(0.87);
      expect(sizeOf(run.largest)).toBe(a);
      pick(run, (r) => r.largest);
      expect(run.result.rail).toMatchObject({ right: true });
      expect(run.result.destroyed).toBe(1);
      expect(run.result.score).toBeGreaterThan(0.85);
    }
  });
  it('pays more for being quick, and little for the wrong one', () => {
    const score = (choose: (r: RailRun) => Bot, wait: number) => { const run = new RailRun('standard', 9, 'Almo'); pick(run, choose, wait); return run.result.score; };
    const small = (r: RailRun) => [...r.bots].sort((a, b) => sizeOf(a) - sizeOf(b))[0];
    expect(score((r) => r.largest, 0.4)).toBeGreaterThan(score((r) => r.largest, 0.7));
    expect(score(small, 0.4)).toBeLessThan(0.2);
  });
  it('fires by itself at the smallest target when time runs out, and a tap on bare ground does not waste the shot', () => {
    const run = new RailRun('veteran', 2, 'Almo');
    play(run, (r) => { r.aimAt(-9, -9); if (Math.min(...r.bots.map((b) => Math.hypot(b.x, b.y))) > 9) r.fire(); });
    expect(run.result.rail).toMatchObject({ right: false, seconds: null });
    expect(run.firedAt - INTRO).toBeCloseTo(0.6, 1);
    expect(sizeOf(run.picked!)).toBe(Math.min(...run.bots.map(sizeOf)));
    expect(run.result.destroyed).toBe(1);
    expect(run.result.score).toBeLessThan(0.1);
  });
  it('is over within seconds', () => { const run = new RailRun('standard', 5, 'Almo'); play(run); expect(run.time).toBeLessThan(12); });
});

describe('the airburst', () => {
  /** Taps every arrow, late by up to `off` seconds. */
  const drum = (off = 0) => (r: RhythmRun) => { for (const n of r.notes) if (!n.judged && r.time >= n.at + off) r.tap(n.lane); };
  it('is the same tune for the same seed, and a new one for another', () => {
    const tune = (seed: number) => new RhythmRun('standard', seed, 'Almo').notes.map((n) => `${n.lane}@${n.at}`).join();
    expect(tune(5)).toBe(tune(5));
    expect(tune(5)).not.toBe(tune(6));
  });
  it.each(LEVELS)('%s: every arrow can be hit, and keeping time clears nearly everything without hurting the squad', (level) => {
    let score = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const run = new RhythmRun(level, seed, 'Almo', seed % 2 === 0), events = play(run, drum());
      const { hits, streak } = run.result.rhythm!;
      expect(hits).toBe(streak); // never a miss while there was anything left to hit
      expect(run.result.burned).toEqual([]);
      expect(events).not.toContain('stray');
      expect(events.at(-1)).toBe('verdict');
      score += run.result.score / 30;
    }
    expect(score).toBeGreaterThan(0.93);
  });
  it.each(LEVELS)('%s: doing nothing clears nothing, and hammering every lane costs the squad', (level) => {
    const idle = new RhythmRun(level, 2, 'Almo');
    expect(play(idle).filter((e) => e === 'note-missed')).toHaveLength(idle.notes.length);
    expect(idle.result).toMatchObject({ score: 0, destroyed: 0 });
    let mashed = 0;
    for (let seed = 1; seed <= 20; seed++) { let n = 0; const run = new RhythmRun(level, seed, 'Almo'); play(run, (r) => { if (n++ % 9 === 0) r.tap(((n / 9) | 0) % 4); }); mashed += run.result.score / 20; }
    expect(mashed).toBeLessThan(0.3);
  });
  it('being late loses the arrow, not a diver as well', () => {
    const run = new RhythmRun('standard', 4, 'Almo'), events = play(run, (r) => { const n = r.notes[0]; if (r.time >= n.at + 0.2 && r.time < n.at + 0.3) r.tap(n.lane); });
    expect(run.notes[0].judged).toBe('miss');
    expect(events).not.toContain('stray');
  });
  it('a tap on the beat bursts a bigger shell than one that is only close', () => {
    const size = (off: number) => { const run = new RhythmRun('recruit', 4, 'Almo'); play(run, drum(off)); return run.bursts[0].radius; };
    expect(size(0)).toBeGreaterThan(size(0.13));
  });
});

describe('the falling arrows', () => {
  it.each(LEVELS)('%s: every arrow nobody hits falls off the screen, the last ones too', (level) => {
    let early = 0;
    for (const taps of [true, false]) for (let seed = 1; seed <= 15; seed++) {
      const run = new RhythmRun(level, seed, 'Almo'), at = new Map<object, number>(), FROM = 90, LINE = 640, LOW = 803;
      play(run, (r) => {
        for (const n of r.notes) {
          const y = arrowAt(r, n, FROM, LINE, LOW), was = at.get(n);
          if (y === null) { if (was !== undefined) { if (!n.judged || n.judged === 'miss') expect(was).toBeGreaterThan(LOW - 12); at.delete(n); } continue; }
          if (!n.judged || n.judged === 'miss') { if (was !== undefined) expect(y).toBeGreaterThan(was); at.set(n, y); } else at.delete(n);
          if (taps && !n.judged && r.time >= n.at && r.time < r.doneAt) r.tap(n.lane);
        }
      });
      if (taps && run.notes.some((n) => !n.judged)) early++;
      expect(at.size).toBe(0); // nothing is left hanging when the picture goes
    }
    expect(early).toBeGreaterThan(0); // the area was clear before the tune was over, which is when they used to stop
  });
});

describe('the gatling', () => {
  const drum = (r: GatlingRun) => { for (const n of r.notes) if (!n.judged && r.time >= n.at) r.tap(0); };
  it.each(LEVELS)('%s: one button, every round can be fired, and keeping time clears most of it without hurting the squad', (level) => {
    let score = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const run = new GatlingRun(level, seed, 'Almo', seed % 2 === 0), events = play(run, drum);
      const { hits, notes, streak } = run.result.rhythm!;
      expect(new Set(run.notes.map((n) => n.lane))).toEqual(new Set([0]));
      expect(hits).toBe(streak);
      if (run.result.destroyed < run.result.total) expect(hits).toBe(notes);
      expect(events).not.toContain('stray');
      expect(run.result.burned.length).toBeLessThan(2);
      score += run.result.score / 30;
    }
    expect(score).toBeGreaterThan(0.88);
  });
  it.each(LEVELS)('%s: hammering the button never pays, and nor does doing nothing', (level) => {
    for (const every of [6, 8, 13]) { // ticks between taps; 15 would be in time on Veteran
      let score = 0;
      for (let seed = 1; seed <= 20; seed++) { let n = 0; const run = new GatlingRun(level, seed, 'Almo'); play(run, (r) => { if (n++ % every === 0) r.tap(0); }); score += run.result.score / 20; }
      expect(score).toBeLessThan(0.4); // keeping time gets over 0.88
    }
    const idle = new GatlingRun(level, 2, 'Almo');
    play(idle);
    expect(idle.result).toMatchObject({ score: 0, destroyed: 0 });
  });
  it('volleys that overlap still land in order', () => {
    const run = new GatlingRun('veteran', 9, 'Almo');
    play(run, drum);
    for (let i = 1; i < run.hits.length; i++) expect(run.hits[i].at).toBeGreaterThanOrEqual(run.hits[i - 1].at);
  });
});

describe('the Precision Strike', () => {
  const levels = ['recruit', 'standard', 'veteran'] as const;
  const miss = (r: PrecisionRun) => Math.hypot(r.aim.x - r.target.x, r.aim.y - r.target.y);
  /** Fires as the sight stops getting closer, or `late` seconds after it lights up. */
  const player = (late?: number) => {
    let was = Infinity, lit = Infinity;
    return (r: PrecisionRun) => {
      const now = miss(r);
      if (!r.firing) return;
      if (r.on && lit === Infinity) lit = r.time;
      if (late === undefined ? r.on && now > was : r.time >= lit + late) r.fire();
      was = now;
    };
  };
  it('has a sight that floats by itself: smooth, always on the map, and never held still', () => {
    for (const level of levels) for (let seed = 1; seed <= 15; seed++) {
      const run = new PrecisionRun(level, seed, 'Almo', seed % 2 === 0);
      let { aim } = run, quiet = 0;
      while (!run.shot && run.time < 60) {
        run.step();
        const went = Math.hypot(run.aim.x - aim.x, run.aim.y - aim.y) * 60;
        expect(went).toBeLessThan(55);
        quiet = went < 1 ? quiet + 1 : 0;
        expect(quiet).toBeLessThan(30);
        expect(Math.min(run.aim.x, run.aim.y, run.width - run.aim.x, run.height - run.aim.y)).toBeGreaterThanOrEqual(0);
        aim = run.aim;
      }
    }
  });
  it('comes over the target in time, not straight away, for long enough to react, and often a second time', () => {
    for (const level of levels) {
      let again = 0;
      for (let seed = 1; seed <= 100; seed++) {
        const run = new PrecisionRun(level, seed, 'Almo'), passes: number[] = [];
        let on = 0;
        while (!run.shot && run.time < 60) { run.step(); if (run.on && run.firing) { if (!on++) expect(run.time).toBeGreaterThan(INTRO); } else if (on) { passes.push(on / 60); on = 0; } }
        expect(Math.max(...passes)).toBeGreaterThan(level === 'veteran' ? 0.17 : 0.24);
        if (passes.length > 1) again++;
      }
      expect(again).toBeGreaterThan(level === 'recruit' ? 99 : 35);
    }
  });
  it('sends one shell to where the sight was, and it is there in an instant', () => {
    const run = new PrecisionRun('standard', 4, 'Almo');
    while (run.time < 3) run.step();
    const { aim } = run;
    run.fire();
    const { shot } = run;
    expect(shot).toMatchObject(aim);
    run.aimAt(1, 1); run.fire();
    while (!run.landed) { run.step(); expect(run.shot).toBe(shot); expect(run.aim).toEqual(aim); }
    expect(run.time - shot!.firedAt).toBeCloseTo(SHELL_FALL, 1);
    expect(run.time - shot!.firedAt).toBeLessThan(0.12);
  });
  it('pays for timing: a good tap, a slow one, and a blind one', () => {
    for (const level of levels) {
      const mean = (when: (seed: number) => (r: PrecisionRun) => void) => { let sum = 0; for (let seed = 1; seed <= 40; seed++) { const run = new PrecisionRun(level, seed, 'Almo'); play(run, when(seed)); sum += run.result.score; } return sum / 40; };
      const good = mean(() => player()), quick = mean(() => player(0.2)), blind = mean((seed) => (r) => { if (r.time > INTRO + ((seed % 20) / 20) * Math.min(8, r.seconds)) r.fire(); }); // some moment or other of its clock
      expect(good).toBeGreaterThan(0.82);
      expect(quick).toBeGreaterThan(0.6);
      expect(quick).toBeLessThan(good + 0.02);
      expect(blind, level).toBeLessThan(0.25);
      if (level !== 'recruit') expect(mean(() => () => {})).toBeLessThan(0.15); // the clock does not run out just as the sight comes by
    }
  });
  it('kills a heavy only with a direct hit, and everything small or friendly in the blast', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const run = new PrecisionRun('veteran', seed, 'Almo');
      play(run, (r) => { if (r.time > 1.6 + (seed % 20) * 0.3) r.fire(); });
      const { off, hit } = run.result.precision!;
      expect(hit).toBe(off < hitReach(run.target));
      expect(run.result.score).toBeLessThanOrEqual(hit ? 1 : 0.35);
    }
  });
  it('fires by itself when nobody says when, and that is worth little', () => {
    const run = new PrecisionRun('standard', 3, 'Almo');
    play(run);
    expect(run.result.precision!.byItself).toBe(true);
    expect(run.result.score).toBeLessThan(0.3);
    expect(run.shot!.firedAt - INTRO).toBeCloseTo(5, 1); // the number that was asked for
  });
});

describe('strikes inside a shift', () => {
  it.each([['barrage120', 'salvo120'], ['barrage380', 'salvo'], ['napalm', 'napalm'], ['railcannon', 'rail'], ['precision', 'precision'], ['laser', 'laser'], ['airburst', 'rhythm'], ['gatling', 'gatling'], ['strafing', 'strafe'], ['airstrike', 'eagle'], ['cluster', 'cluster'], ['smoke', 'smoke'], ['gas', 'gas'], ['rocketpods', 'rockets'], ['bomb500', 'heavy']] as const)('%s opens its own mini-game', (id, kind) => {
    const g = new Game('standard', 7), diver = g.active.diver;
    send(g, id);
    expect(g.run?.kind).toBe(kind);
    while (g.run) g.advance(0.25);
    expect(g.lastRun).toMatchObject({ strike: kind, diver });
  });
});

describe('the squad', () => {
  it('is spread over the whole map in every strike, one diver to a quarter, and they keep to their corners', () => {
    for (const Run of [LaserRun, SalvoRun, LightSalvoRun, RailRun, PrecisionRun, RhythmRun, GatlingRun]) for (let seed = 1; seed <= 20; seed++) {
      const run = new Run('standard', seed, 'Almo', seed % 2 === 0);
      const quarters = () => new Set(run.divers.map((d) => `${d.x > run.width / 2}${d.y > run.height / 2}`)).size;
      expect(quarters()).toBe(4);
      for (const b of run.bots) for (const d of run.divers) expect(Math.hypot(b.x - d.x, b.y - d.y)).toBeGreaterThan(2);
      while (!run.over) run.step();
      for (const d of run.divers) expect(Math.hypot(d.x - d.home.x, d.y - d.home.y)).toBeLessThan(13);
    }
  });
});

describe('the Eagle run', () => {
  /** Turns onto the beacon and lets go when the sight is over it, `late` seconds after the best moment. */
  const fly = (late = 0) => {
    let was = Infinity, due = Infinity;
    return (r: EagleRun) => {
      r.stick = Math.max(-1, Math.min(1, r.bearing * 2.5));
      if (due === Infinity && r.miss > was && r.miss < 14) due = r.time + late;
      was = r.miss;
      if (r.time >= due) r.drop();
    };
  };
  const average = (level: (typeof LEVELS)[number], late: number) => {
    let score = 0;
    for (let seed = 1; seed <= 12; seed++) { const run = new EagleRun(level, seed, 'Almo', seed % 2 === 0); play(run, fly(late)); score += run.result.score / 12; }
    return score;
  };
  it.each(LEVELS)('%s: starts pointing away from the beacon, from far off', (level) => {
    for (let seed = 1; seed <= 30; seed++) { const run = new EagleRun(level, seed, 'Almo'); expect(Math.abs(run.bearing)).toBeGreaterThan(1); expect(run.range).toBeGreaterThan(300); }
  });
  it.each(LEVELS)('%s: a good drop pays, and a late one pays less', (level) => {
    const good = average(level, 0), late = average(level, 0.3);
    expect(good).toBeGreaterThan(0.8);
    expect(late).toBeLessThan(good - 0.3);
  }, 20000);
  it.each(TIMED)('%s: no drop pays nothing', (level) => {
    const idle = new EagleRun(level, 3, 'Almo'), events = play(idle);
    expect(idle.result).toMatchObject({ score: 0, destroyed: 0, eagle: { off: null } });
    expect(events.slice(-1)).toEqual(['verdict']);
  }, 20000);
  it('lands six bombs in a line, centered on where the sight was', () => {
    const run = new EagleRun('standard', 4, 'Almo');
    while (run.time < 4) run.step();
    const { x, y } = run.pip, at = run.time;
    run.drop(); run.drop(); // a second press does nothing
    const events = play(run);
    expect(events.filter((e) => e === 'bombs-away')).toHaveLength(1);
    expect(events.filter((e) => e === 'bomb-hit')).toHaveLength(6);
    expect(run.bombs.reduce((s, b) => s + b.x / 6, 0)).toBeCloseTo(x);
    expect(run.bombs.reduce((s, b) => s + b.y / 6, 0)).toBeCloseTo(y);
    expect(run.bombs.reduce((s, b) => s + b.at / 6, 0)).toBeCloseTo(at + FALL);
  });
  it('turns the way you steer, and flies straight when you let go', () => {
    const run = new EagleRun('standard', 4, 'Almo'), from = run.plane.heading;
    run.stick = 1;
    for (let i = 0; i < 30; i++) run.step();
    const turned = Math.sin(run.plane.heading - from);
    expect(turned).toBeGreaterThan(0.1);
    run.stick = 0;
    for (let i = 0; i < 90; i++) run.step();
    const now = run.plane.heading;
    for (let i = 0; i < 30; i++) run.step();
    expect(run.plane.heading).toBeCloseTo(now, 2);
  });
  it('bombs on a diver cost score', () => {
    const run = new EagleRun('recruit', 6, 'Almo');
    let hit = 0;
    for (let seed = 1; seed <= 60 && !hit; seed++) { // flies at a diver and not at the beacon
      const r = new EagleRun('recruit', seed, 'Almo');
      play(r, (q) => { const d = q.divers[0]; Object.assign(q.mark, { x: d.x, y: d.y }); fly()(q); q.stick = Math.max(-1, Math.min(1, q.bearing * 2.5)); if (q.miss < 2) q.drop(); });
      hit = r.result.burned.length;
      if (hit) expect(r.result.score).toBeLessThan(0.9);
    }
    expect(hit).toBeGreaterThan(0);
    expect(run.result.burned).toEqual([]);
  });
});

describe('the 500kg run', () => {
  /** Drops on the beacon, pulls up `pull` seconds after that, and lights the burners `punch` seconds later. */
  const fly = (pull: number, punch: number) => (r: HeavyRun) => {
    if (!r.release) { r.stick = Math.max(-1, Math.min(1, r.bearing * 2.5)); if (r.miss < 2.5) r.press(); return; }
    const since = r.time - r.droppedAt!;
    if (since > pull) r.pull();
    if (since > pull + punch) r.press();
  };
  const flown = (level: (typeof LEVELS)[number], seed: number, pull: number, punch: number) => { const run = new HeavyRun(level, seed, 'Almo', seed % 2 === 0), events = play(run, fly(pull, punch)); return { run, events, ...run.result }; };
  it.each(LEVELS)('%s: quick hands get clear, slow ones do not, and it shows in the score', (level) => {
    let good = 0, slow = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const a = flown(level, seed, 0.45, 0.35), b = flown(level, seed, 1.6, 1.4);
      expect(a.escape).toBe('clean');
      expect(a.events).toContain('wave-past');
      expect(b.escape).not.toBe('clean');
      expect(b.events).toContain('wave-hit');
      good += a.score / 20; slow += b.score / 20;
    }
    expect(good).toBeGreaterThan(0.85);
    expect(slow).toBeLessThan(good - 0.25);
  });
  it('a bomb nobody runs from catches the jet, on every level', () => {
    for (const level of LEVELS) for (const [pull, punch] of [[99, 99], [0.4, 99]]) expect(flown(level, 4, pull, punch).escape).not.toBe('clean');
  });
  it('sits in the ground before it goes off, and nothing dies until then', () => {
    const run = new HeavyRun('standard', 4, 'Almo'), hand = fly(0.5, 0.4);
    while (run.blownAt === null) { expect(run.bots.every((b) => b.diedAt === null)).toBe(true); hand(run); run.step(); }
    expect(run.blownAt - run.droppedAt!).toBeCloseTo(FALL + run.fuse, 1);
    expect(run.bots.filter((b) => b.diedAt !== null).length).toBeGreaterThan(run.bots.length / 2);
  });
  it('the burners wait until the nose is up, so a double tap on the button does not spoil it', () => {
    const run = new HeavyRun('standard', 4, 'Almo');
    while (run.time < 4) run.step();
    run.press(); run.press();
    expect(run.punchedAt).toBeNull();
    expect(run.step()).toContain('not-ready');
    run.pull(); run.press();
    expect(run.punchedAt).not.toBeNull();
  });
  it('gives the squad time to run', () => {
    let burned = 0;
    for (const level of LEVELS) for (let seed = 1; seed <= 20; seed++) burned += flown(level, seed, 0.5, 0.4).burned.length;
    expect(burned).toBeLessThan(3);
  });
  it('never dropped is worth nothing, and still ends', () => {
    const run = new HeavyRun('veteran', 3, 'Almo'), events = play(run);
    expect(run.result).toMatchObject({ score: 0, destroyed: 0, eagle: { off: null } });
    expect(events.at(-1)).toBe('verdict');
  });
});

describe('the voices', () => {
  it('there is a recording for every line, and a line for every recording', () => {
    const files = Object.keys(import.meta.glob('../src/voices/*.mp3')).map((f) => f.split('/').pop()!.replace('.mp3', '')).sort();
    const lines = Object.entries(LINES).flatMap(([who, groups]) => Object.entries(groups).flatMap(([what, said]) => said.map((_: string, i: number) => `${who}-${what}-${i}`))).sort();
    expect(files).toEqual(lines);
    for (const name of SQUAD) expect(CAST[name]).toBeTruthy();
  });
});

describe('the 110mm Rocket Pods', () => {
  const average = (level: (typeof LEVELS)[number], late: number) => { let score = 0; for (let seed = 1; seed <= 12; seed++) { const r = new RocketRun(level, seed, 'Almo', seed % 2 === 0); play(r, pilot(r, late)); score += r.result.score / 12; } return score; };
  /** Straight at the light, and fires as soon as the ring is on it. */
  const blunt = (r: RocketRun) => () => { const a = Math.atan2(r.mark.x - r.plane.x, r.plane.y - r.mark.y) - r.plane.heading; r.stick = Math.max(-1, Math.min(1, Math.atan2(Math.sin(a), Math.cos(a)) * 2.5)); if (Math.hypot(r.pip.x - r.mark.x, r.pip.y - r.mark.y) < 4) r.press(); };
  /** Puts her where the ring is right on something. */
  const over = (r: RocketRun, x: number, y: number) => { Object.assign(r.plane, { x: x - Math.sin(r.plane.heading) * r.lead, y: y + Math.cos(r.plane.heading) * r.lead }); r.step(); };
  const flying = (seed = 4) => { const r = new RocketRun('standard', seed, 'Almo'); while (r.time < 4) r.step(); return r; };

  it('always takes the largest thing in the ring, whatever it is', () => {
    for (const level of LEVELS) for (let seed = 1; seed <= 20; seed++) {
      const r = new RocketRun(level, seed, 'Almo'), hand = pilot(r);
      for (let i = 0; i < 60 * 60 && !r.over; i++) {
        hand(); r.step();
        if (!r.lock || r.time > 60) continue;
        const inside = [...r.junk.filter((j) => j.claimedAt === null), ...r.marks.filter((m) => m.claimedAt === null)].filter((q) => Math.hypot(q.x - r.pip.x, q.y - r.pip.y) < r.ring - 0.5);
        for (const q of inside) expect(q.size).toBeLessThanOrEqual(r.lock.size);
      }
    }
  });
  it('what stands beside a big bot is larger, near enough to be in the way, and can be left out', () => {
    for (const level of LEVELS) for (let seed = 1; seed <= 30; seed++) {
      const r = new RocketRun(level, seed, 'Almo');
      expect(r.junk.length).toBeGreaterThan(0);
      for (const j of r.junk) {
        const m = r.marks.reduce((a, b) => (Math.hypot(b.x - j.x, b.y - j.y) < Math.hypot(a.x - j.x, a.y - j.y) ? b : a)), off = Math.hypot(m.x - j.x, m.y - j.y);
        expect(j.size).toBeGreaterThan(m.size);
        expect(off).toBeLessThan(r.ring * 2);
        expect(off).toBeGreaterThan(m.size);
      }
    }
  });
  it.each(LEVELS)('%s: flown well it pays well', (level) => expect(average(level, 0)).toBeGreaterThan(0.75), 30000);
  it('a slow thumb pays less where there is a clock', () => { for (const level of TIMED) expect(average(level, 0.3)).toBeLessThan(average(level, 0) - 0.05); }, 30000);
  it('flying straight at the light finds the rocks, and pays a lot less', () => {
    let score = 0, junk = 0;
    for (let seed = 1; seed <= 20; seed++) { const r = new RocketRun('standard', seed, 'Almo'); play(r, blunt(r)); score += r.result.score / 20; junk += r.result.rockets!.junk.length; }
    expect(score).toBeLessThan(average('standard', 0) - 0.2);
    expect(junk).toBeGreaterThan(8);
  }, 30000);
  it('one salvo is three times two rockets, all at the same thing', () => {
    const r = flying(), [m] = r.marks;
    Object.assign(r, { junk: [] }); (r as unknown as { things: unknown[] }).things = r.marks;
    over(r, m.x, m.y);
    expect(r.lock).toBe(m);
    r.press();
    expect(r.rockets).toHaveLength(VOLLEYS * EACH);
    expect(r.rockets.every((q) => q.to === m)).toBe(true);
    r.press(); // too soon for the next
    expect(r.used).toBe(1);
    const events: string[] = [];
    for (let i = 0; i < 90; i++) events.push(...r.step());
    expect(events.filter((e) => e === 'rocket-hit')).toHaveLength(VOLLEYS * EACH);
    expect(m.bot!.diedAt).not.toBeNull();
  });
  it('with nothing in the ring there is nothing to fire at, and nothing is lost', () => {
    const r = flying();
    over(r, -400, -400);
    expect(r.lock).toBeNull();
    r.press();
    expect(r.used).toBe(0);
    expect(r.step()).toContain('not-ready');
  });
  it('our own mech counts too, with whoever is in it', () => {
    let tried = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = flying(seed), mech = r.junk.find((j) => j.what === 'mech')!;
      const foe = r.marks.reduce((a, b) => (Math.hypot(b.x - mech.x, b.y - mech.y) < Math.hypot(a.x - mech.x, a.y - mech.y) ? b : a));
      over(r, mech.x + (mech.x - foe.x) * 0.5, mech.y + (mech.y - foe.y) * 0.5);
      if (r.lock !== mech) continue;
      tried++;
      r.press();
      const events: string[] = [];
      for (let i = 0; i < 100; i++) events.push(...r.step());
      expect(events).toContain('junk-hit');
      expect(r.result.burned).toContain('Almo');
      expect(r.result.rockets!.junk).toEqual(['mech']);
    }
    expect(tried).toBeGreaterThan(5);
  });
  it.each(TIMED)('%s: nothing fired pays nothing, and it still ends', (level) => {
    const idle = new RocketRun(level, 3, 'Almo'), events = play(idle);
    expect(idle.result).toMatchObject({ score: 0, destroyed: 0, eagle: { off: null }, rockets: { got: 0, used: 0 } });
    expect(events.at(-1)).toBe('verdict');
  });
});

describe('the Eagle Strafing Run', () => {
  /** Twelve runs flown the same way: the mean score, share of the bots, how she came home, and how many of the tough ones fell. */
  const fly = (level: (typeof LEVELS)[number], how?: Parameters<typeof gunner>[1]) => {
    let score = 0, share = 0, big = 0, tough = 0;
    const home: string[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const r = new StrafeRun(level, seed, 'Almo', seed % 2 === 0);
      play(r, gunner(r, how));
      score += r.result.score / 12; share += r.result.destroyed / r.bots.length / 12; home.push(r.home);
      for (const b of r.bots) if (b.kind === 'hulk' || b.kind === 'tank') { tough++; big += +(b.diedAt !== null); }
    }
    return { score, share, home, big: big / tough };
  };

  it.each(LEVELS)('%s: hammering, steering and pulling up in time pays well, and she comes home clean', (level) => {
    const { score, share, home } = fly(level);
    expect(score).toBeGreaterThan(level === 'veteran' ? 0.65 : 0.75);
    expect(share).toBeGreaterThan(0.5);
    expect(new Set(home)).toEqual(new Set(['clean']));
  }, 30000);
  it('faster taps are worth it, and just holding the button down is not', () => {
    for (const level of LEVELS) expect(fly(level, { taps: 8 }).score).toBeGreaterThan(fly(level, { taps: 4 }).score + 0.05);
    const r = new StrafeRun('standard', 3, 'Almo');
    let shot = 0;
    for (let i = 0; i < 60 * 60 && !r.over; i++) { r.stick = Math.max(-1, Math.min(1, r.bearing * 5)); if (r.hot && !r.down) r.press(); if (r.letGoAt !== null && r.spare < 0.15) r.pull(); r.step(); shot = r.rounds.length; }
    expect(shot).toBeGreaterThan(12);
    expect(r.result.score).toBeLessThan(0.55);
  }, 30000);
  it('the same slide of the thumb turns her about half as much once the guns go', () => {
    /** Radians that two thirds of a second of half a stick turns her, half a second after the row comes under the guns. */
    const turned = (taps: number) => {
      const [a, b] = [0, 0.5].map((stick) => {
        const r = new StrafeRun('standard', 4, 'Almo'), hands = gunner(r, { taps });
        while (!r.hot) { hands(); r.step(); }
        for (let i = 0; i < 30; i++) { hands(); r.step(); }
        for (let i = 0; i < 40; i++) { r.stick = stick; r.step(); }
        return r.plane.heading;
      });
      return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    };
    expect(turned(0)).toBeGreaterThan(0.03);
    expect(turned(8)).toBeLessThan(turned(0) * 0.7);
    expect(turned(8)).toBeGreaterThan(turned(0) * 0.4);
  });
  it('a hasty thumb stays near the road, and a gentle one can still hold her on it', () => {
    for (const level of LEVELS) for (const firm of [2.5, 9]) { // how much stick for how far off she is, a fifth of a second late
      let off = 0, n = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const r = new StrafeRun(level, seed, 'Almo'), seen: number[] = [];
        let next = 0;
        while (!r.release && r.time < 30) {
          seen.push(r.bearing);
          r.stick = Math.max(-1, Math.min(1, seen[Math.max(0, seen.length - 13)] * (r.letGoAt === null ? 4 : firm)));
          if (r.hot && r.time >= next) { r.press(); r.lift(); next = r.time + 1 / 6; }
          if (r.letGoAt !== null && r.spare < 0.25) r.pull();
          r.step();
          if (r.letGoAt !== null && !r.release) { off += r.astray; n++; }
        }
      }
      expect(off / n, `${level}, ${firm}`).toBeLessThan(3);
    }
  });
  it('the gun throws her off the road unless somebody steers', () => {
    for (const level of LEVELS) expect(fly(level, { steady: 0 }).score).toBeLessThan(fly(level).score - 0.35);
  }, 30000);
  it('pulling up early leaves the big ones, a bit late brings leaves home, and never brings a tree', () => {
    for (const level of TIMED) {
      const good = fly(level), early = fly(level, { spare: 1 }), late = fly(level, { spare: -0.12 }), never = fly(level, { spare: -99 });
      expect(early.big).toBeLessThan(good.big - 0.3);
      expect(early.score).toBeLessThan(good.score);
      expect(new Set(late.home)).toEqual(new Set(['leaves']));
      expect(new Set(never.home)).toEqual(new Set(['tree']));
      expect(late.score).toBeLessThan(good.score - 0.05);
      expect(never.score).toBeLessThan(late.score - 0.05);
    }
  }, 30000);
  it('one tap is one burst, only over the road, and she cannot pull out of a dive that never began', () => {
    const r = new StrafeRun('standard', 5, 'Almo');
    while (r.time < 2) r.step();
    r.press(); r.lift(); r.pull();
    expect(r.rounds).toHaveLength(0);
    expect(r.release).toBeNull();
    expect(r.step()).toContain('not-ready');
    while (!r.hot) { r.stick = Math.max(-1, Math.min(1, r.bearing * 5)); r.step(); }
    r.press(); r.press();
    expect(r.rounds).toHaveLength(ROUNDS);
    expect(r.taps).toBe(1);
    expect(r.step()).toEqual(expect.arrayContaining(['guns-on', 'burst']));
  });
  it('the squad has got off the road, and the row stands on it with the biggest at the end', () => {
    for (const level of LEVELS) for (let seed = 1; seed <= 20; seed++) {
      const r = new StrafeRun(level, seed, 'Almo'), tail = Math.max(...r.bots.map((b) => b.y));
      for (const d of r.divers) expect(Math.abs(d.home.x - r.path(d.home.y - r.height / 2).x)).toBeGreaterThan(9);
      for (const b of r.bots) expect(Math.abs(b.x - r.path(b.y - r.height / 2).x)).toBeLessThan(2.6);
      expect(r.bots.filter((b) => b.kind === 'hulk').every((b) => tail - b.y < 40)).toBe(true);
    }
  });
  it.each(TIMED)('%s: nothing fired pays nothing, and it still ends', (level) => {
    const idle = new StrafeRun(level, 3, 'Almo'), events = play(idle);
    expect(idle.result).toMatchObject({ score: 0, destroyed: 0, eagle: { off: null } });
    expect(idle.result.strafe).toBeUndefined();
    expect(events.at(-1)).toBe('verdict');
  });
});

describe('the cluster, smoke and gas Eagles', () => {
  const RUNS = [ClusterRun, SmokeRun, GasRun];
  const fly = (late = 0) => { let hand: (() => void) | null = null; return (r: EagleRun) => (hand ??= pilot(r, late))(); };
  const average = (Run: (typeof RUNS)[number], level: (typeof LEVELS)[number], late: number) => { let score = 0; for (let seed = 1; seed <= 12; seed++) { const r = new Run(level, seed, 'Almo', seed % 2 === 0); play(r, fly(late)); score += r.result.score / 12; } return score; };
  it.each(LEVELS)('%s: flown well they pay well', (level) => { for (const Run of RUNS) expect(average(Run, level, 0)).toBeGreaterThan(0.65); }, 30000);
  it.each(TIMED)('%s: smoke and gas that come late pay less', (level) => { for (const Run of [SmokeRun, GasRun]) expect(average(Run, level, 0.3)).toBeLessThan(average(Run, level, 0) - 0.2); }, 30000);
  it.each(TIMED)('%s: nothing dropped pays nothing, and it still ends', (level) => {
    for (const Run of RUNS) { const idle = new Run(level, 3, 'Almo'), events = play(idle); expect(idle.result).toMatchObject({ score: 0, destroyed: 0, eagle: { off: null } }); expect(events.slice(-1)).toEqual(['verdict']); }
  }, 20000);

  it('the cluster bomb pours for as long as you hold on, and every canister holds eight', () => {
    const r = new ClusterRun('recruit', 5, 'Almo'), events = play(r, fly());
    expect(r.bombs).toHaveLength(CANISTERS);
    expect(r.bomblets).toHaveLength(CANISTERS * BOMBLETS);
    expect(events.filter((e) => e === 'bomblet')).toHaveLength(CANISTERS * BOMBLETS);
    const tap = new ClusterRun('recruit', 5, 'Almo'), hand = fly();
    play(tap, (q) => { hand(q); if (q.letGoAt !== null) q.lift(); }); // one quick tap is one canister
    expect(tap.bombs).toHaveLength(1);
  });
  it('holding on over the squad costs divers, and letting go does not', () => {
    let held = 0, careful = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const greedy = new ClusterRun('standard', seed, 'Almo'), steer = fly(), good = new ClusterRun('standard', seed, 'Almo');
      play(greedy, (r) => { steer(r); if (r.overBots || r.overDivers) r.press(); }); play(good, fly());
      held += greedy.result.burned.length; careful += good.result.burned.length;
    }
    expect(held).toBeGreaterThan(5);
    expect(careful).toBeLessThan(3);
  });

  it('smoke hurts nobody, and nobody behind it is seen', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const r = new SmokeRun('standard', seed, 'Almo'), events = play(r, fly());
      expect(r.result).toMatchObject({ destroyed: 0, burned: [], smoke: { across: 4, unseen: true } });
      expect(events.filter((e) => e === 'smoke-hit')).toHaveLength(8);
      expect(events.indexOf('dash')).toBeGreaterThan(events.lastIndexOf('smoke-hit')); // they wait for the last one
    }
  });
  it('a wall of smoke in the wrong place is no use to them', () => {
    let lost = 0;
    for (let seed = 1; seed <= 10; seed++) { const r = new SmokeRun('standard', seed, 'Almo'); play(r, (q) => { if (q.time > 1) q.drop(); }); lost += r.result.burned.length; expect(r.result.score).toBeLessThan(0.3); }
    expect(lost).toBeGreaterThan(25);
  });

  it('gas goes where the wind goes, so dropping it right on the light is not the best', () => {
    let upwind = 0, onIt = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const good = new GasRun('veteran', seed, 'Almo'), plain = new GasRun('veteran', seed, 'Almo');
      play(good, fly());
      let was = Infinity;
      play(plain, (r) => { const { spot, mark, plane } = r, off = Math.hypot(spot.x - mark.x, spot.y - mark.y), way = Math.atan2(mark.x - plane.x, plane.y - mark.y) - plane.heading; r.stick = Math.max(-1, Math.min(1, Math.atan2(Math.sin(way), Math.cos(way)) * 2.5)); if (off > was && was < 8) r.drop(); was = off; });
      expect(plain.release).not.toBeNull();
      upwind += good.result.score / 12; onIt += plain.result.score / 12;
      const [b] = good.bombs, end = { x: b.x + good.wind.x * 3, y: b.y + good.wind.y * 3 };
      expect(Math.hypot(end.x - b.x, end.y - b.y)).toBeGreaterThan(5);
    }
    expect(upwind).toBeGreaterThan(onIt + 0.15);
  });
  it('gassed bots shoot each other', () => {
    const r = new GasRun('standard', 4, 'Almo'), events = play(r, fly());
    expect(events.filter((e) => e === 'gone-mad')).toHaveLength(r.result.gas!.gassed);
    expect(r.result.gas!.friendly).toBeGreaterThan(3);
  });
});
