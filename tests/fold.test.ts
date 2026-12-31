import { describe, expect, it } from 'vitest';
import { FOLD, type DifficultyId } from '../src/game/config';
import { FoldRun, GRENADES, OPENS, OUT, type FoldEvent, type Way } from '../src/game/fold';
import { Folder } from './folder';

const play = (level: DifficultyId, seed: number, slow: number | null, rate = 0.8) => { const r = new FoldRun(level, seed, 'Almo'), b = slow === null ? null : new Folder(r, slow, rate), seen: FoldEvent[] = []; for (let i = 0; i < 60 * 150 && !r.over; i++) { b?.step(); seen.push(...r.step()); } return { r, seen }; };
const wait = (r: FoldRun, until: () => boolean) => { const seen: FoldEvent[] = []; for (let i = 0; i < 60 * 60 && !until(); i++) seen.push(...r.step()); return seen; };
/** Pushes a wing in as far as it goes. */
const shut = (r: FoldRun, way: Way) => { while (r.wings[way].clicks < 4) { r.fold(way, 0.05); r.step(); } };
const opened = (level: DifficultyId, seed = 1) => { const r = new FoldRun(level, seed, 'Almo'); wait(r, () => r.open); return r; };
const levels: DifficultyId[] = ['recruit', 'standard', 'veteran'];

describe('folding the wall', () => {
  it.each(levels)('%s: whoever keeps an eye on it gets it in, with all its grenades', (level) => {
    for (let s = 1; s <= 12; s++) { const { r } = play(level, s, 0.35); expect(r.over).toBe(true); expect(r.result).toMatchObject({ folded: 8, grenades: GRENADES, crushed: false }); expect(r.result.score).toBeGreaterThan(0.8); }
  });
  it('opens by itself first, and cannot be pushed before that', () => {
    const r = new FoldRun('standard', 1, 'Almo'); r.fold(0, 1); expect(r.folded).toBe(0);
    expect(wait(r, () => r.open)).toEqual(['wall-out']); expect(r.time).toBeCloseTo(OPENS, 1); expect(OUT).toBeLessThan(OPENS);
  });
  it('clicks in panel by panel, and takes back what has not clicked', () => {
    const r = opened('standard'); r.fold(0, 0.35); expect(r.wings[0].clicks).toBe(1); expect(r.wings[0].push).toBeGreaterThan(0); expect(r.wings[1].clicks).toBe(0);
    wait(r, () => r.time > OPENS + 1); expect(r.wings[0]).toMatchObject({ clicks: 1, push: 0 });
  });
  it.each(levels)('%s: short and unhurried swipes get both wings in too', (level) => { // the spring once took a panel back faster than they pushed it
    for (let s = 1; s <= 12; s++) { const r = new FoldRun(level, s, 'Almo'), b = new Folder(r, 0.6, 0.5, 0.3); while (r.phase === 'fold' && r.time < 30) { b.step(); r.step(); } expect(r.beltAt - OPENS).toBeLessThan(18); }
  });
  it('shakes, and then springs open and takes the grenade belt’s speed with it', () => {
    const r = opened('standard'); shut(r, 0); shut(r, 1); expect(r.phase).toBe('belt'); for (let i = 0; i < 5; i++) { r.haul(0.1); r.step(); } expect(r.speed).toBeGreaterThan(3);
    const seen = wait(r, () => r.boings > 0); expect(seen).toContain('wing-shakes'); expect(r.folded).toBe(8 - FOLD.standard.loses); expect(r.speed).toBe(0);
    const n = r.loaded; r.haul(0.5); for (let i = 0; i < 30; i++) r.step(); expect(r.loaded).toBe(n);
  });
  it.each(levels)('%s: jerks open while the belt runs, for one panel, with little warning', (level) => {
    let popped = 0;
    for (let s = 1; s <= 12; s++) {
      const r = new FoldRun(level, s, 'Almo'), b = new Folder(r, 0.6, 0.6); let jerks = 0, was = r.wings.map((w) => w.sudden);
      while (!r.over) { b.step(); const lost = r.step().includes('wing-boing') && r.wings.find((w) => w.boingAt === r.time)!; r.wings.forEach((w, i) => { if (w.sudden && !was[i]) jerks++; if (lost === w && was[i]) { popped++; expect(w.lost).toBe(1); } }); was = r.wings.map((w) => w.sudden); }
      expect(jerks).toBeLessThanOrEqual(FOLD[level].jerks); if (r.full) expect(jerks).toBe(FOLD[level].jerks);
    }
    expect(popped).toBeGreaterThan(8); expect(FOLD[level].sudden).toBeLessThan(FOLD[level].warns / 1.8);
  });
  it('stays quiet for longer when it is caught at the last moment', () => {
    const until = (late: number) => { const r = opened('standard', 5); shut(r, 0); wait(r, () => r.shaking(r.wings[0]) > late); r.fold(0, 0.2); return { gap: r.wings[0].shakesAt - r.time, caught: r.caught }; };
    const soon = until(0.05), late = until(0.8); expect(soon.caught).toBe(0); expect(late.caught).toBe(1); expect(late.gap).toBeGreaterThan(soon.gap * 1.6);
  });
  it('one tiny push does not hold a wing', () => { const r = opened('standard'); shut(r, 0); wait(r, () => r.shaking(r.wings[0]) > 0); r.fold(0, 0.03); expect(r.shaking(r.wings[0])).toBeGreaterThanOrEqual(0); expect(r.wings[0].shakesAt).toBeLessThanOrEqual(r.time); });
  it('takes a slow finger on the belt as well', () => { const r = opened('recruit'); shut(r, 0); shut(r, 1); for (let i = 0; i < 40; i++) { r.haul(0.006); r.step(); } expect(r.loaded).toBeGreaterThan(0.3); });
  it('leaves it to the shaft when the time is up', () => {
    const { r, seen } = play('standard', 1, null); expect(r.crushed).toBe(true); expect(r.doneAt).toBeCloseTo(OPENS + FOLD.standard.seconds, 1); expect(r.result.score).toBe(0); expect(seen).toEqual(['wall-out', 'shaft-folds', 'fold-away', 'fold-told']);
  });
  it('goes with fewer grenades when it is shut in time', () => {
    const r = opened('veteran'); shut(r, 0); shut(r, 1); r.haul(0.5); while (r.phase !== 'done') { r.wings.forEach((w, i) => { if (r.shaking(w) > 0.3) r.fold(i as Way, 0.2); }); r.step(); }
    expect(r.crushed).toBe(false); expect(r.grenades).toBeGreaterThan(0); expect(r.grenades).toBeLessThan(GRENADES); expect(wait(r, () => r.over)).toEqual(['wall-sinks', 'lid-shut', 'lid-dong', 'fold-told', 'fold-away']);
  });
  it('waits for a Recruit', () => { const r = new FoldRun('recruit', 1, 'Almo'); for (let i = 0; i < 60 * 180; i++) r.step(); expect(r.phase).toBe('fold'); });
  it('pays less when it keeps springing open, and plays the same twice', () => {
    expect(play('veteran', 3, 1.5).r.result.score).toBeLessThan(play('veteran', 3, 0.3).r.result.score - 0.2);
    expect(play('veteran', 7, 0.6).seen).toEqual(play('veteran', 7, 0.6).seen);
  });
});
