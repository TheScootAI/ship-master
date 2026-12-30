import { afterEach, expect, it, vi } from 'vitest';
import { BUILT, isNewer, newerNow, versionName } from '../src/ui/version';

it('says when it was made, by your own clock', () => {
  expect(Number.isFinite(BUILT.getTime())).toBe(true);
  expect(versionName(new Date('2026-12-30T18:29:59Z'), 'America/Chicago')).toMatch(/^Dec 30, 12:29\sPM$/);
});
it('knows a newer one, and takes nothing else for it', () => {
  const mine = new Date('2026-12-30T18:29:59.000Z');
  expect(isNewer({ built: '2026-12-30T19:00:00.000Z' }, mine)).toBe(true);
  for (const no of [{ built: mine.toISOString() }, { built: '2026-12-29T00:00:00.000Z' }, { built: 'soon' }, {}, null, 'page']) expect(isNewer(no, mine)).toBe(false);
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
it('holds a mission back only for a version that is newer for sure', async () => {
  const says = (what: () => unknown) => vi.stubGlobal('fetch', async () => ({ json: async () => what() }));
  says(() => ({ built: BUILT.toISOString() })); expect(await newerNow()).toBeNull();
  says(() => { throw new Error('not that file'); }); expect(await newerNow()).toBeNull();
  vi.stubGlobal('fetch', async () => { throw new Error('no network'); }); expect(await newerNow()).toBeNull();
  says(() => ({ built: '2099-01-01T00:00:00.000Z' })); expect(await newerNow()).toBe('2099-01-01T00:00:00.000Z');
});
it('does not wait long for an answer that never comes', async () => {
  vi.useFakeTimers(); vi.stubGlobal('fetch', (_: string, { signal }: { signal: AbortSignal }) => new Promise((_ok, no) => signal.addEventListener('abort', () => no(new Error('late')))));
  const answer = newerNow(); await vi.advanceTimersByTimeAsync(2600); expect(await answer).toBeNull();
});
