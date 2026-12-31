import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { CartRun, DOLLY, DOOR, HALL, STOP } from '../src/game/cart';
import { CARGO, CART } from '../src/game/config';
import { drive, send } from './drive';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const until = (run: CartRun, done: () => boolean, each: () => void = () => {}) => { const seen: string[] = []; for (let i = 0; i < 60 * 60 && !done(); i++) { each(); seen.push(...run.step()); } return seen; };

describe('wheeling a backpack to its pod', () => {
  it.each(LEVELS)('%s: every hall can be driven clean, in time', (level) => {
    let clean = 0, longest = 0;
    for (let seed = 0; seed < 200; seed++) clean += +[2.2, 2.6, 3.2, 4].flatMap((h) => [[h, 9, 0], [h, 0.25, 0], [h, 9, 0.5], [h, 0.25, 0.5]]).some(([hurry, hug, wary]) => { // one of these hands gets it all there
      const run = new CartRun(level, seed, 'Almo');
      until(run, () => run.phase !== 'roll', () => drive(run, hurry, hug, wary));
      expect(run.late).toBe(false);
      longest = Math.max(longest, run.time);
      return run.aboard.length === run.items.length;
    });
    expect(clean).toBe(200);
    expect(longest).toBeLessThan(CART[level].seconds); // with every one of these hands
  });
  it.each(LEVELS)('%s: every gap lets the cart through, with room to spare', (level) => {
    for (let seed = 0; seed < 200; seed++) for (const b of new CartRun(level, seed, 'Almo').blocks) {
      if (b.kind === 'crew') continue;
      const gap = b.kind === 'door' ? b.to - b.from : Math.max(b.from + HALL.half, HALL.half - b.to);
      expect(gap).toBeGreaterThan(2 * DOLLY.x + CART[level].room - 0.01);
      expect(b.from).toBeGreaterThanOrEqual(-HALL.half - 0.01); expect(b.to).toBeLessThanOrEqual(HALL.half + 0.01);
    }
  });
  it('loses the top of the pile to a bump, and never the backpack', () => {
    const run = new CartRun('veteran', 3, 'Almo');
    const seen = until(run, () => run.phase !== 'roll');
    expect(seen.filter((e) => e === 'cart-bump' || e === 'crew-bump').length).toBeGreaterThan(0);
    expect(run.items.filter((i) => i.offAt !== null).length).toBeGreaterThan(0);
    expect(run.items[0].offAt).toBeNull();
  });
  it('tips when it swerves too hard', () => {
    const run = new CartRun('standard', 3, 'Almo');
    run.blocks.length = 0;
    const seen = until(run, () => run.phase !== 'roll', () => run.steer(Math.floor(run.time * 2.2) % 2 ? 1.4 : -1.4));
    expect(seen).toContain('cargo-off');
  });
  it('getting to the end is enough: the clock stops, and the pod shuts and leaves by itself', () => {
    const run = new CartRun('standard', 8, 'Almo');
    until(run, () => run.phase !== 'roll', () => drive(run));
    const left = run.secondsLeft, seen = until(run, () => run.over, () => { expect(run.secondsLeft).toBe(left); expect(run.question).toBeNull(); });
    expect(left).toBeGreaterThan(0);
    expect(seen.filter((e) => ['cart-packed', 'ask', 'last-seconds', 'hatch', 'pod-away'].includes(e))).toEqual(['cart-packed', 'hatch', 'pod-away']);
    expect(run.result).toMatchObject({ missing: [], total: 3, late: false });
    expect(run.result.seconds).toBeCloseTo(CART.standard.seconds - left);
  });
  it('is in time with its last tenth of a second', () => {
    const run = new CartRun('standard', 8, 'Almo');
    until(run, () => run.phase !== 'roll', () => { drive(run); run.seconds = Math.max(5, run.time - 1); });
    expect(run.secondsLeft).toBeLessThan(0.2);
    until(run, () => run.over);
    expect(run.result).toMatchObject({ missing: [], late: false });
  });
  it.each(['standard', 'veteran'] as const)('%s: a rough ride still gets there, and scores less than a clean one', (level) => {
    let inTime = 0;
    for (let seed = 0; seed < 100; seed++) {
      const run = new CartRun(level, seed, 'Almo');
      until(run, () => run.over, () => run.steer(1.3 * Math.sin(run.time * 2.6)));
      inTime += +!run.late;
      expect(run.result.score).toBeLessThan(0.6);
    }
    expect(inTime).toBeGreaterThan(85);
    const run = new CartRun(level, 8, 'Almo');
    until(run, () => run.over, () => drive(run, 4, 0.25));
    expect(run.result.score).toBeGreaterThan(0.9);
  });
  it('sends an empty pod if the cart never gets there', () => {
    const run = new CartRun('standard', 8, 'Almo');
    until(run, () => run.over, () => { run.speed = 0; });
    expect(run.result.missing.sort()).toEqual(['crate', 'grenade', 'pack']);
  });
});

describe('the end of the hall', () => {
  it.each(LEVELS)('%s: fits through the bay door and stops short of the pod', (level) => {
    for (const side of [-2, 0, 2]) {
      const run = new CartRun(level, 4, 'Almo');
      run.blocks.length = 0;
      until(run, () => run.phase !== 'roll', () => run.steer(side));
      expect(Math.abs(run.x) + DOLLY.x).toBeLessThan(1.45); // half the door
      until(run, () => run.phase !== 'in', () => expect(run.y + DOLLY.y).toBeLessThan(run.length + DOOR + 2)); // the pod's shell starts at 2.6
      expect(run.y).toBeGreaterThan(run.length + STOP - 0.15);
      expect(run.speed).toBeLessThan(0.7);
    }
  });
});

describe('a backpack on its way', () => {
  it('launches its pod once the cart is there, and says so', () => {
    const g = new Game('standard', 5), events: string[] = [];
    g.onEvent = (e) => events.push(e);
    g.practice('supplypack');
    expect(g.load).toBeNull();
    expect(g.away).toBe(true);
    while (g.cart) { if (g.cart.rolling) drive(g.cart); g.advance(1 / 60); }
    expect(g.lastLoad).toMatchObject({ cargo: 'supplypack', total: 1 + CARGO.supplypack.standard.length });
    expect(g.away).toBe(false);
    expect(events).toEqual(expect.arrayContaining(['cart-go', 'cart-in', 'hatch', 'pod-away', 'run-done']));
    expect(events).not.toContain('ask');
  });
  it('sends the pod for the diver who asked, without what fell off', () => {
    const g = new Game('standard', 5), { id } = g.active;
    send(g, 'supplypack');
    while (g.cart) { g.cart.speed = 0; g.advance(1 / 60); } // it never gets there
    expect(g.drops).toHaveLength(1);
    expect(g.drops[0]).toMatchObject({ requestId: id, stratagemId: 'supplypack' });
    expect(g.lastLoad).toMatchObject({ requestId: id, seconds: null, late: true });
    expect(g.drops[0].missing).toEqual(g.lastLoad!.missing);
  });
});
