import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';
import { OPENS, SeekRun, isFriend, type SeekEvent, type SeekerKind } from '../src/game/seek';
import { learned, schooled, tallyOf } from '../src/ui/seek';
import { send } from './drive';
import { Seeker } from './seeker';

const LEVELS = ['recruit', 'standard', 'veteran'] as const, KINDS = ['wasp', 'spear'] as const, CASES = LEVELS.flatMap((l) => KINDS.map((k) => [l, k] as const));
const play = (level: DifficultyId, seed: number, kind: SeekerKind, pause = 0.45, wrong = 0) => { const r = new SeekRun(level, seed, 'Almo', kind), b = new Seeker(r, pause, wrong), seen: SeekEvent[] = []; for (let i = 0; i < 60 * 150 && !r.over; i++) { b.step(); seen.push(...r.step()); } return { r, seen }; };
const until = (r: SeekRun, done: () => boolean, hand: () => void = () => {}) => { const seen: SeekEvent[] = []; for (let i = 0; i < 60 * 90 && !done(); i++) { hand(); seen.push(...r.step()); } return seen; };
const count = (seen: SeekEvent[], e: SeekEvent) => seen.filter((q) => q === e).length;
const over = (r: SeekRun) => { for (let i = 0; i < 40; i++) { const m = r.around(r.here!); r.drag((m.az - r.ring.az) * 0.3, (m.el - r.ring.el) * 0.3); } };
const touch = (r: SeekRun, friend: boolean) => { const q = r.here!.targets.find((o) => o.friend === friend && o.hitAt === Infinity && (friend || o.taggedAt === null))!, s = r.spot(q); return r.tap(s.az, s.el, 0.005); };

describe('teaching a launcher what to lock onto', () => {
  it.each(CASES)('%s, %s: someone who marks only the bots teaches it all of them', (level, kind) => {
    for (const seed of [1, 2, 3, 4]) {
      const { r, seen } = play(level, seed, kind);
      expect(r.result).toMatchObject({ taught: r.total, friends: [], known: r.result.kinds }); expect(r.result.score).toBeGreaterThan(0.8); expect(r.result.score).toBeLessThanOrEqual(1);
      expect(count(seen, 'lock-on')).toBe(r.total); expect(seen).not.toContain('friend-hit'); expect(seen).not.toContain('exam-ask'); expect(count(seen, 'group-in')).toBe(5);
      expect(seen.filter((e) => ['exam-on', 'seek-told', 'seeker-away'].includes(e))).toEqual(['exam-on', 'seek-told', 'seeker-away']);
    }
  });
  it('is the same run with the same seed and the same hands', () => { const a = play('veteran', 9, 'wasp').r, b = play('veteran', 9, 'wasp').r; expect(a.result).toEqual(b.result); expect(a.time).toBe(b.time); });
  it.each(CASES)('%s, %s: the whole group fits in the circle, and nobody stands on top of a friend', (level, kind) => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = new SeekRun(level, seed, 'Almo', kind), bot = new Seeker(r, 1.2);
      until(r, () => r.exam, () => { bot.step(); const g = r.here; if (!g || !r.open) return; const m = r.around(g); for (const q of g.targets.filter((o) => o.hitAt === Infinity)) { const s = r.spot(q); expect(Math.hypot(s.az - m.az, s.el - m.el)).toBeLessThan(r.sight.ring); if (q.kind === 'diver') expect(r.at(s.az, s.el, 0.005)).toBe(q); } });
    }
  });
  it('locks only what is in the circle, and forgets what stays outside', () => {
    const r = new SeekRun('standard', 1, 'Almo', 'wasp'); until(r, () => r.open); over(r); const q = touch(r, false)!; expect(q.friend).toBe(false); until(r, () => q.lock > 0.3); r.drag(0, 0.3); r.drag(r.ring.az > 0 ? -0.4 : 0.4, 0);
    const seen = until(r, () => q.taggedAt === null); expect(seen).toContain('tag-lost'); expect(q.lockedAt).toBeNull(); expect(r.learned).toBe(0);
  });
  it('comes to a tap outside the circle, and does nothing about one next to somebody', () => {
    const r = new SeekRun('recruit', 1, 'Almo', 'wasp'); until(r, () => r.open); const was = { ...r.ring }; expect(r.tap(r.ring.az, r.ring.el, 0)).toBeNull(); for (let i = 0; i < 30; i++) r.step(); expect(r.ring).toEqual(was);
    r.tap(0.5, -0.1, 0); until(r, () => Math.abs(r.ring.az - 0.5) < 0.01); expect(r.ring.el).toBeCloseTo(-0.1, 1);
  });
  it('a second tap takes the triangle off a friend, and then nothing happened', () => {
    const r = new SeekRun('recruit', 2, 'Almo', 'wasp'); until(r, () => r.open); over(r); expect(touch(r, true)!.friend).toBe(true); expect(r.step()).toContain('tag-friend'); expect(r.oops?.diver).toBe(true); touch(r, true); expect(r.step()).toContain('tag-off');
    const seen = until(r, () => r.lessons === 1 && r.time > r.groups[0].doneAt, () => { if (r.here === r.groups[0]) { over(r); if (r.here.targets.some((q) => !q.friend && q.taggedAt === null)) touch(r, false); } }); expect(r.confused).toEqual([]); expect(seen).not.toContain('friend-hit'); expect(count(seen, 'swarm-out')).toBe(1);
  });
  it.each(KINDS)('%s: a friend with a triangle gets a missile, and one in the exam too', (kind) => {
    const good = play('standard', 3, kind), { r, seen } = play('standard', 3, kind, 0.45, 2); expect(r.confused.length).toBeGreaterThan(0); expect(count(seen, 'friend-hit')).toBeGreaterThan(1); expect(r.groups.at(-1)!.targets.some((q) => q.friend && q.hitAt < Infinity)).toBe(true); expect(r.result.score).toBeLessThan(good.r.result.score - 0.05);
  });
  it('the Spear looks at one after another, and sends one missile for each', () => {
    const r = new SeekRun('recruit', 1, 'Almo', 'spear'), bot = new Seeker(r, 0.05), seen = until(r, () => r.exam, () => { bot.step(); for (const g of r.groups) expect(g.targets.filter((q) => q.lock > 0 && q.lockedAt === null).length).toBeLessThan(2); }); expect(count(seen, 'spear-fires')).toBe(r.total); expect(r.shots).toHaveLength(r.total);
  });
  it('waits for a Recruit, and for nobody else', () => {
    const r = new SeekRun('recruit', 1, 'Almo', 'spear'); for (let i = 0; i < 60 * 180; i++) r.step(); expect(r.exam).toBe(false); expect(r.secondsLeft).toBe(Infinity);
    const s = new SeekRun('standard', 1, 'Almo', 'spear'), seen = until(s, () => s.over); expect(seen).toContain('seek-late'); expect(seen).toContain('exam-ask'); expect(seen).not.toContain('sim-hit'); expect(s.doneAt).toBeLessThan(OPENS + s.seconds + 5); expect(s.result).toMatchObject({ taught: 0, score: 0 });
  });
  it('can be played with the keys', () => { const r = new SeekRun('recruit', 4, 'Almo', 'wasp'); until(r, () => r.open); r.push = { x: Math.sign(r.around(r.here!).az - r.ring.az), y: 1 }; until(r, () => !!r.nearest); r.push = { x: 0, y: 0 }; r.tagNearest(); expect(r.here!.targets.filter((q) => q.taggedAt !== null)).toHaveLength(1); });
  it('sends small bots dressed up as divers, a hulk dressed up as our mech, and that mech in the same group', () => {
    const all = (kind: 'wasp' | 'spear') => { const run = new SeekRun('recruit', 5, 'Almo', kind), bot = new Seeker(run, 0.3, 0); for (let i = 0; i < 9000 && !run.over; i++) { bot.step(); run.step(); } return run.groups; };
    const small = all('wasp').flatMap((g) => g.targets).filter((q) => q.suit), big = all('spear').filter((g) => g.targets.some((q) => q.suit));
    expect(small.length).toBe(2); expect(small.every((q) => q.fake && !q.friend && q.kind !== 'hulk')).toBe(true);
    expect(big.length).toBe(1); expect(big[0].targets.map((q) => [q.kind, q.suit])).toContainEqual(['hulk', true]); expect(big[0].targets.some((q) => q.kind === 'mech' && !q.fake)).toBe(true);
  });
  it('knows its friends', () => { expect(['diver', 'mech', 'frv'].every((k) => isFriend(k as 'diver'))).toBe(true); expect(isFriend('hulk')).toBe(false); });
  it.each(KINDS)('%s: launches its pod when it is done, and can be played from the list', (kind) => {
    let g!: Game; for (let seed = 0; ; seed++) { g = new Game('standard', seed); if (g.active.stratagemId === kind) break; }
    const events: string[] = []; g.onEvent = (e) => events.push(e); send(g, kind); expect(g.seek?.seeker).toBe(kind); expect(g.drops).toEqual([]);
    const bot = new Seeker(g.seek!); while (g.seek) { bot.step(); g.advance(1 / 60); } expect(g.lastSeek?.taught).toBe(g.lastSeek?.total); expect(g.drops[0]).toMatchObject({ stratagemId: kind }); expect(events).toEqual(expect.arrayContaining(['seeker-away', 'run-done', 'paid']));
    const p = new Game('recruit', 1); p.practice(kind); expect(p.seek?.level).toBe('recruit');
  });
  it('says how it went', () => {
    const r = { seeker: 'wasp' as const, diver: 'Almo', taught: 15, total: 15, friends: [] as string[], kinds: 3, known: 3, score: 1 };
    expect(tallyOf(r)).toEqual({ title: 'Fully trained', line: 'It knows every bot, and it leaves the squad alone.', bad: false }); expect(schooled(r)).toBe('and it knows every bot'); expect(learned(r)).toEqual(['15 of 15 bots', ', no friends']);
    expect(tallyOf({ ...r, friends: ['Fibi', 'our mech'] })).toMatchObject({ title: 'Almost trained', line: 'It knows every bot. It also shoots at Fibi and our mech.' }); expect(tallyOf({ ...r, taught: 0 }).bad).toBe(true); expect(tallyOf({ ...r, taught: 9 }).title).toBe('Partly trained');
  });
});
