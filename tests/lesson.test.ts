import { expect, test } from 'vitest';
import { Game } from '../src/game/game';
import { byId } from '../src/game/stratagems';
import { LESSONS, learned, lessonOf, taughtBefore } from '../src/ui/Lesson';

const enter = (g: Game) => { for (const a of byId.get(g.active.stratagemId)!.code) g.arrow(a); };

test('the first call shows the code and then the tile, the second one that you can do without', () => {
  const g = new Game('recruit', 7);
  g.miniGames = false;
  expect(lessonOf(0, g)).toBe('enter');
  enter(g);
  expect(lessonOf(0, g)).toBe('find');
  g.lock(g.active.stratagemId);
  expect(lessonOf(learned(0, true), g)).toBe('skip');
  enter(g); // whoever does not recognize it still gets there
  expect(lessonOf(1, g)).toBe('find');
  g.lock(g.active.stratagemId);
  expect(lessonOf(learned(1, true), g)).toBeNull();
});

test('nobody is taught what they know', () => {
  expect(learned(0, false)).toBe(LESSONS); // tapped the right one without its code
  expect(learned(1, false)).toBe(LESSONS);
});

test('it waits while the computer is down, and for a mini-game', () => {
  const g = new Game('recruit', 7);
  g.miniGames = false;
  g.lock(g.active.stratagemId === 'laser' ? 'eat' : 'laser');
  expect(lessonOf(0, g)).toBeNull();
  while (g.errorLeft) g.advance(0.1);
  expect(lessonOf(0, g)).toBe('enter');
  g.practice('laser');
  expect(lessonOf(0, g)).toBeNull();
});

test('only new players get it, and those who start over', () => {
  expect(taughtBefore({})).toBe(0);
  expect(taughtBefore({ mute: true, level: 'veteran' } as object)).toBe(0); // what a reset leaves
  expect(taughtBefore({ slips: 0, open: 1, owned: [], best: {}, taught: 1 })).toBe(1);
  for (const s of [{ slips: 300 }, { open: 3 }, { owned: ['laser'] }, { best: { standard: 2 } }]) expect(taughtBefore(s)).toBe(LESSONS);
});
