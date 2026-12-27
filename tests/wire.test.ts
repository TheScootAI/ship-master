import { describe, expect, it } from 'vitest';
import { BOARDS } from '../src/game/boards';
import { WIRE, type DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';
import { WireRun, type WireEvent } from '../src/game/wire';
import { Hand } from './wire';

const LEVELS = Object.keys(WIRE) as DifficultyId[];
const until = (run: WireRun, done: () => boolean, each = () => {}) => { const seen: WireEvent[] = []; for (let i = 0; i < 6000 && !done(); i++) { each(); seen.push(...run.step()); } return seen; };
const ready = (level: DifficultyId = 'standard', seed = 0) => { const run = new WireRun(level, seed, 'Axeboy'); until(run, () => run.open); return run; };
/** Drags a plug straight to a spot. */
const drag = (run: WireRun, x: number, y: number) => { run.moveTo(x, y); return until(run, () => !run.held || Math.hypot(run.held.plug.x - x, run.held.plug.y - y) < 0.01); };
/** Wires the first `n` like someone who knows how. */
const wire = (run: WireRun, n: number) => { const hand = new Hand(run, 6, 0.3); return until(run, () => run.wired >= n || hand.stuck, () => hand.step()); };

describe('wiring a Tesla Tower', () => {
  for (const level of LEVELS) for (const mirror of [0, 1]) it(`can always be done on ${level}${mirror ? ', in the mirror' : ''}`, () => {
    BOARDS[level].forEach((board, i) => {
      if ((i + mirror) % 2) return; // half of them each way around
      const run = new WireRun(level, i + mirror * BOARDS[level].length, 'Axeboy');
      wire(run, WIRE[level].wires);
      expect(run.wired, `board ${board}`).toBe(WIRE[level].wires);
      expect(run.zaps.length, `board ${board}`).toBeLessThan(2);
      expect(run.secondsLeft, `board ${board}`).toBeGreaterThan(3);
      const keep = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
      for (const a of run.wires) for (const b of run.wires) if (a !== b) { expect(keep(a.socket, b.socket)).toBeGreaterThan(1.1); expect(a.mark).not.toBe(b.mark); }
    });
  });

  it('plays the same twice', () => {
    const play = () => { const run = new WireRun('veteran', 5, 'Almo'); wire(run, 6); return JSON.stringify([run.result, run.wires.map((w) => w.path)]); };
    expect(play()).toBe(play());
  });

  it('pays for speed and care, and takes off for shocks', () => {
    const run = ready();
    wire(run, 5);
    until(run, () => run.over);
    expect(run.result).toMatchObject({ wired: 5, total: 5, zaps: 0, diver: 'Axeboy' });
    expect(run.result.score).toBeGreaterThan(0.9);
    const idle = ready();
    until(idle, () => idle.over);
    expect(idle.result).toMatchObject({ wired: 0, left: null, score: 0 });
  });

  it('shocks you for the wrong order, and the plug goes home', () => {
    const run = ready(), w = run.wires[1];
    run.gaps.length = 0;
    run.take(w);
    expect(drag(run, w.socket.x, w.socket.y)).toContain('zap');
    expect(run.zaps[0].by).toBe('order');
    expect(run.held).toBeNull();
    expect(run.grab(w.home.x, w.home.y)).toBeNull(); // the hand is numb
    until(run, () => !run.stunned);
    expect(w).toMatchObject({ state: 'home', plug: w.home });
    expect(run.grab(w.home.x, w.home.y)).toBe(w);
  });

  it('shocks you on a live wire, but not on one that waits', () => {
    const run = ready();
    run.gaps.length = 0;
    wire(run, 1);
    until(run, () => run.live(run.wires[0]));
    const live = run.wires[0], other = run.wires[1], { x, y } = live.path[Math.floor(live.path.length / 2)];
    run.take(other);
    for (const w of run.wires.slice(2)) { drag(run, w.home.x, w.home.y); if (!run.held) break; }
    if (!run.held) { until(run, () => !run.stunned && other.state === 'home'); run.take(other); }
    const before = run.zaps.length;
    drag(run, x, y);
    expect(run.zaps.length).toBe(before + 1);
    expect(run.zaps.at(-1)!.by).toBe('live');
  });

  it('shocks you in a spark, and only while it burns', () => {
    const run = ready('recruit'), [g] = run.gaps, w = run.wires[0], mid = { x: (g.a.x + g.b.x) / 2, y: (g.a.y + g.b.y) / 2 };
    until(run, () => run.spark(g).now === 'off' && run.spark(g).k < 0.1);
    run.take(w);
    drag(run, mid.x, mid.y);
    expect(run.held).toBe(w);
    const seen = until(run, () => !run.held);
    expect(seen).toContain('spark');
    expect(run.zaps[0].by).toBe('spark');
  });

  it('lets you pull the last wire out again, for a shock', () => {
    const run = ready();
    wire(run, 2);
    until(run, () => run.live(run.wires[1]));
    const [, w] = run.wires;
    run.pullOut();
    expect(run.wired).toBe(1);
    expect(run.zaps.at(-1)!.by).toBe('pull');
    until(run, () => w.state === 'home');
    expect(run.next).toBe(w);
  });

  it('lets go when you do', () => {
    const run = ready(), w = run.wires[0];
    run.gaps.length = 0;
    run.take(w);
    drag(run, 0, 3);
    run.release();
    until(run, () => w.state === 'home');
    expect(w.plug).toEqual(w.home);
    expect(run.zaps).toHaveLength(0);
  });

  it('never leaves a cable lying on a socket or a plug that is still needed', () => {
    for (let seed = 0; seed < 12; seed++) {
      const run = ready('standard', seed);
      wire(run, 3);
      until(run, () => run.time > run.wires[2].inAt + 0.8);
      for (const a of run.wires.slice(0, 3)) for (const b of run.wires.slice(3)) for (const p of a.path.slice(3)) {
        expect(Math.hypot(p.x - b.socket.x, p.y - b.socket.y)).toBeGreaterThan(0.55);
        expect(Math.hypot(p.x - b.home.x, p.y - b.home.y)).toBeGreaterThan(0.4);
      }
    }
  });

  it('hits everything when it works, and less when it does not', () => {
    const all = ready();
    wire(all, 5);
    expect(until(all, () => all.over).filter((e) => e.startsWith('bolt'))).toEqual(['bolt', 'bolt', 'bolt', 'bolt-diver']);
    const none = ready();
    expect(until(none, () => none.over)).toContain('fizzle');
  });

  it('launches its pod when it is done', () => {
    const game = new Game('standard', 3);
    let left = 40;
    game.miniGames = false; // only until it is asked for
    while (game.active.stratagemId !== 'tesla' && left--) { game.lock(game.active.stratagemId); game.advance(0.25); game.advance(0.25); }
    while (game.drops.length) game.advance(0.25); // the ones from before
    game.miniGames = true;
    expect(game.active.stratagemId).toBe('tesla');
    game.lock('tesla');
    expect(game.wire).toBeTruthy();
    for (let i = 0; i < 400 && game.wire; i++) game.advance(0.25);
    expect(game.lastWire).toMatchObject({ wired: 0, requestId: game.lastPick!.requestId });
    expect(game.drops.length).toBe(1);
    expect(game.drops.at(-1)).toMatchObject({ stratagemId: 'tesla', weak: true });
  });
});
