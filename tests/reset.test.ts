import { expect, test } from 'vitest';
import { losses } from '../src/ui/Reset';

test('says exactly what a reset takes away', () => {
  expect(losses({ slips: 0, bought: 0, level: 1, mission: false })).toBe('You go back to the very start.');
  expect(losses({ slips: 1, bought: 0, level: 1, mission: false })).toBe('You lose 1 slip.');
  expect(losses({ slips: 1240, bought: 1, level: 5, mission: true })).toBe('You lose 1,240 slips, the stratagem you bought, missions up to level 5 and the mission you are on.');
});
