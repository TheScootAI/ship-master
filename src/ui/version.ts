import { useEffect, useState } from 'react';

declare const __BUILT__: string; // vite.config.ts puts it in

/** When this version of the game was made. */
export const BUILT = new Date(__BUILT__);
/** The same, short, by the clock of whoever reads it: "Dec 30, 6:29 PM". */
export const versionName = (at = BUILT, zone?: string): string => at.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: zone });
/** Whether what lies beside the page now was made after the page. Not just another one: for a few minutes after publishing the answer can still be the one before. */
export const isNewer = (answer: unknown, mine = BUILT): boolean => { const at = Date.parse((answer as { built?: string } | null)?.built ?? ''); return at > mine.getTime(); };

const AGAIN = 60_000, WAIT = 2500;
let asked = -Infinity, newer = false;

/** What is published now, or null when there is no answer: no network, too slow, or a copy without that file. */
async function published(): Promise<{ built?: string } | null> {
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), WAIT);
  try { return await (await fetch(`./version.json?${Date.now()}`, { cache: 'no-store', signal: stop.signal })).json(); } catch { return null; } finally { clearTimeout(late); }
}

const TRIED = 'ship-master-update';
/** Before a mission: the newer version, if there is one for sure. Without an answer the mission just starts, and so it does if loading that one has been tried and this one came up again. */
export async function newerNow(): Promise<string | null> {
  const answer = await published();
  if (!isNewer(answer)) return null;
  newer = true;
  try { if (sessionStorage.getItem(TRIED) === answer!.built) return null; } catch { /* private mode */ }
  return answer!.built!;
}
/** Loads the newest version. The page is fetched past every copy of it first, because a phone may hold on to the old one. */
export async function loadNewest(built?: string): Promise<void> {
  try { if (built) sessionStorage.setItem(TRIED, built); } catch { /* private mode */ }
  try { await Promise.race([fetch(location.href, { cache: 'reload' }).then((r) => r.arrayBuffer()), new Promise((done) => setTimeout(done, 8000))]); } catch { /* then as it is */ }
  location.reload();
}

/**
 * Whether there is a newer version. A game on the Home Screen stays open in the background for days, and never fetches the page again
 * by itself. So it asks when it opens, when somebody comes back to it, and whenever `moment` changes, but not all the time.
 */
export function useNewer(moment: unknown): boolean {
  const [is, set] = useState(newer);
  useEffect(() => {
    let gone = false;
    const ask = async () => {
      if (document.hidden || newer || performance.now() - asked < AGAIN) return;
      asked = performance.now();
      const answer = await published();
      if (!answer) asked = -Infinity; else newer ||= isNewer(answer);
      if (!gone) set(newer);
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => { gone = true; document.removeEventListener('visibilitychange', ask); };
  }, [moment]);
  return is;
}
