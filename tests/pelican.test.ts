import { HORNS, SAD_HORN, hornSeconds, noteAt } from '../src/game/horns';
import { LINES } from '../src/ui/lines';
import { describe, expect, it } from 'vitest';
import { BastionRun, BreakthroughRun, MaelstromRun, EmancipatorRun, FrvRun, HOVER, IncineratorRun, LumbererRun, MechRun, SupplyFrvRun, type PelicanRun } from '../src/game/pelican';
import type { RunEvent } from '../src/game/skirmish';
import { deliver } from './pilot';

const TIMED = ['standard', 'veteran'] as const; // on Recruit nothing ends by itself: tests/levels.test.ts
const LEVELS = ['recruit', 'standard', 'veteran'] as const, ALL = [MechRun, EmancipatorRun, LumbererRun, BreakthroughRun, FrvRun, SupplyFrvRun, IncineratorRun, BastionRun, MaelstromRun];
function play(run: PelicanRun, hand: (r: PelicanRun) => void = () => {}): RunEvent[] {
  const all: RunEvent[] = [];
  for (let i = 0; !run.over; i++) { if (i > 60 * 90) throw new Error('never ended'); hand(run); all.push(...run.step()); }
  return all;
}
/** Plays on until something is true. */
function until(run: PelicanRun, done: (r: PelicanRun) => boolean, hand: (r: PelicanRun) => void = deliver): void {
  for (let i = 0; !done(run); i++) { if (i > 60 * 60) throw new Error('never happened'); hand(run); run.step(); }
}

describe('the Pelican delivery', () => {
  it.each(LEVELS)('%s: a decent pilot gets every vehicle there', (level) => {
    for (const Run of ALL) {
      let score = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const run = new Run(level, seed, 'Almo'), events = play(run, deliver), { delivery } = run.result;
        for (const e of ['hovering', 'winch-on', 'cargo-down', 'cargo-free', 'aboard', 'cannon', 'verdict'] as const) expect(events, `seed ${seed}`).toContain(e);
        expect(run.parting.length, `${run.kind} never fired`).toBeGreaterThan(0);
        expect(delivery).toMatchObject({ smashed: false, cut: false, vehicle: run.kind });
        score += run.result.score / 12;
      }
      expect(score).toBeGreaterThan(0.6);
    }
  });
  it.each(TIMED)('%s: doing nothing smashes them', (level) => {
    for (const Run of ALL) {
      const idle = new Run(level, 1, 'Almo'), events = play(idle);
      expect(events).toContain('cargo-crash');
      expect(idle.result.delivery!.smashed).toBe(true);
      expect(idle.result.score).toBeLessThan(0.1);
    }
  });
  it('every gun on every vehicle gets used, and only what has a shield shrugs shots off', () => {
    for (const Run of ALL) {
      const guns = new Set<number>();
      let bounced = 0;
      for (let seed = 1; seed <= 12; seed++) { const run = new Run('standard', seed, 'Almo'); play(run, deliver); run.parting.forEach((p) => guns.add(p.arm!)); bounced += run.bounced.length; }
      const { make } = new Run('standard', 1, 'Almo');
      expect(guns.size, make.arms.map((a) => a.gun).join()).toBe(make.arms.length);
      expect(bounced > 0).toBe(!!make.shield);
    }
  });
  it('the gun on the Supply FRV starts before anyone is in it', () => {
    const run = new SupplyFrvRun('standard', 5, 'Almo');
    until(run, (r) => r.parting.length > 0);
    expect(run.aboardAt).toBeNull();
    expect(run.releasedAt).not.toBeNull();
  });
  it('what goes on after the job is done never hurts a diver or the score', () => {
    for (const Run of ALL) for (let seed = 1; seed <= 8; seed++) {
      const run = new Run('standard', seed, 'Almo');
      until(run, (r) => r.releasedAt !== null);
      const { score, burned } = run.result;
      play(run, deliver);
      expect(run.result).toMatchObject({ score, burned });
    }
  });
  it('the winch only runs over the light, and holds still when the button is let go', () => {
    const run = new MechRun('standard', 5, 'Almo');
    until(run, (r) => r.hovering, (r) => { r.lowering = true; });
    expect(run.cable).toBeLessThan(0.5); // held all the way in, and nothing came out
    until(run, (r) => r.cable > 4, (r) => deliver(r, false));
    const at = run.cable;
    for (let i = 0; i < 60; i++) { deliver(run, false); run.lowering = false; run.step(); }
    expect(run.cable).toBe(at);
    run.release();
    expect(run.releasedAt).toBeNull(); // nobody drops five tons from up here
  });
  it('lets go only once it stands, close to where the Pelican hangs', () => {
    const run = new FrvRun('recruit', 3, 'Almo');
    until(run, (r) => r.grounded, (r) => { deliver(r, false); });
    expect(run.cargo.low).toBe(0);
    expect(run.cable).toBeCloseTo(HOVER - run.tall, 0);
    run.release();
    expect(run.releasedAt).toBe(run.time);
    const { off } = run;
    play(run);
    expect(run.off).toBe(off); // where it was set down counts, not where it drove
    expect(run.divers.filter((d) => d.aboard).map((d) => d.name)).toEqual(['Almo']);
  });
  it('comes up again when you wander off with the cargo still hooked', () => {
    const run = new MechRun('recruit', 3, 'Almo'), seen: RunEvent[] = [];
    until(run, (r) => r.grounded, (r) => deliver(r, false));
    for (let i = 0; i < 240 && run.grounded; i++) { run.helm = { x: 1, y: 0 }; run.lowering = false; seen.push(...run.step()); }
    expect(seen).toContain('cargo-up');
    expect(run.grounded).toBe(false);
  });
  it('the cannon hits what it is pointed at, and nothing behind', () => {
    const run = new MechRun('standard', 7, 'Almo');
    until(run, (r) => r.hovering, (r) => { r.target = null; });
    const prey = run.bots.filter((b) => b.kind === 'trooper').sort((a, b) => b.y - a.y)[0];
    for (let i = 0; i < 90 && prey.diedAt === null; i++) { run.target = prey; run.trigger = true; run.step(); }
    expect(prey.diedAt).not.toBeNull();
    expect(run.inReach({ x: run.craft.x, y: run.craft.y + 10 })).toBe(false);
  });
  it('shot to pieces, it drops what it carries', () => {
    const run = new FrvRun('veteran', 2, 'Almo');
    until(run, (r) => r.hovering);
    run.hull = 0.001;
    const events = play(run, (r) => { r.trigger = false; });
    expect(events).toContain('cargo-cut');
    expect(run.result.delivery).toMatchObject({ shotDown: true, smashed: true });
  });
  it('the same seed always gives the same run', () => {
    const [a, b] = [1, 2].map(() => { const r = new MechRun('standard', 11, 'Firo-Argent'); play(r, deliver); return JSON.stringify([r.result, r.fired.length, r.craft]); });
    expect(a).toBe(b);
  });
});

describe('the tanks', () => {
  const TANKS = [BastionRun, MaelstromRun];
  it.each(['Almo', 'Ballgame68', 'Fibi', 'Axeboy'])('Almo drives and Ballgame68 shoots, even when %s called', (caller) => {
    for (const Run of TANKS) for (let seed = 1; seed <= 6; seed++) {
      const run = new Run('standard', seed, caller), events = play(run, deliver);
      expect(run.crew.map((d) => d.name)).toEqual(['Almo', 'Ballgame68']);
      expect(run.divers.filter((d) => d.aboard)).toHaveLength(2);
      expect(events.filter((e) => e === 'climbed-in')).toHaveLength(2);
      expect(run.aboardAt! - run.releasedAt!, `seed ${seed}`).toBeLessThan(2.6);
    }
  });
  it('nobody walks through the hull on the way in', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const run = new BastionRun('standard', seed, 'Almo');
      until(run, (r) => r.releasedAt !== null);
      const outside = new Set<string>();
      for (; run.aboardAt === null; run.step()) for (const d of run.crew) if (!d.aboard) {
        const { x, y, face } = run.cargo, dx = d.x - x, dy = d.y - y, side = Math.abs(dx * Math.cos(face) + dy * Math.sin(face)), along = Math.abs(dy * Math.cos(face) - dx * Math.sin(face)), inside = side < 2 && along < 4.2;
        if (!inside) outside.add(d.name); else expect(outside.has(d.name), `seed ${seed}: ${d.name}`).toBe(false);
      }
    }
  });
  it('someone else fills in for one who cannot come, and one alone can do both', () => {
    for (const [gone, crew] of [[['Almo'], ['Ballgame68']], [['Almo', 'Axeboy', 'UncleBob'], ['Ballgame68']], [['Ballgame68'], ['Almo']]]) {
      const run = new MaelstromRun('standard', 4, 'Almo');
      until(run, (r) => r.releasedAt !== null);
      for (const d of run.divers) if (gone.includes(d.name)) d.burnedAt = run.time;
      play(run);
      expect(run.aboardAt).not.toBeNull();
      expect(run.crew).toHaveLength(Math.min(2, 4 - gone.length));
      for (const name of crew) expect(run.crew.map((d) => d.name)).toContain(name);
      expect(run.parting.length).toBeGreaterThan(20);
    }
  });
  it('the gun has no turret: it only reaches as far as its slot lets it', () => {
    for (const Run of TANKS) for (let seed = 1; seed <= 6; seed++) {
      const run = new Run('veteran', seed, 'Almo');
      for (let n = 0; !run.over; n = run.parting.length) {
        deliver(run); run.step();
        expect(Math.abs(run.traverse)).toBeLessThanOrEqual(0.36);
        for (const s of run.parting.slice(n)) if (run.make.arms[s.arm!].arc) expect(Math.abs(Math.atan2(s.toX - s.x, s.y - s.toY) - run.cargo.face - run.traverse)).toBeLessThan(0.2);
      }
    }
  });
});

describe('the horns', () => {
  it('there is a remark for every horn, and no two notes overlap', () => {
    expect(LINES.frank.drophonk).toHaveLength(HORNS.length);
    expect(Object.keys(import.meta.glob('../src/horns/*.mp3')).map((f) => f.split('/').pop()!.replace('.mp3', '')).sort()).toEqual([...HORNS, SAD_HORN].map((h) => h.file).sort());
    for (const h of [...HORNS, SAD_HORN]) {
      h.notes.forEach(([at, len], i) => { expect(noteAt(h, at + len / 2)).toBe(i); if (i) expect(at).toBeGreaterThanOrEqual(h.notes[i - 1][0] + h.notes[i - 1][1] - 1e-9); });
      expect(hornSeconds(h)).toBeLessThan(2.8);
      expect(noteAt(h, hornSeconds(h) + 0.01)).toBe(-1);
    }
  });
});
