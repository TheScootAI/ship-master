import { expect, it } from 'vitest';
import { BUILT, isNewer, versionName } from '../src/ui/version';

it('says when it was made, by your own clock', () => {
  expect(Number.isFinite(BUILT.getTime())).toBe(true);
  expect(versionName(new Date('2026-12-30T18:29:59Z'), 'America/Chicago')).toMatch(/^Dec 30, 12:29\sPM$/);
});
it('knows a newer one, and takes nothing else for it', () => {
  const mine = new Date('2026-12-30T18:29:59.000Z');
  expect(isNewer({ built: '2026-12-30T19:00:00.000Z' }, mine)).toBe(true);
  for (const no of [{ built: mine.toISOString() }, { built: '2026-12-29T00:00:00.000Z' }, { built: 'soon' }, {}, null, 'page']) expect(isNewer(no, mine)).toBe(false);
});
