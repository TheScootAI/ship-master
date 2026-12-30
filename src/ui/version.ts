import { useEffect, useState } from 'react';

declare const __BUILT__: string; // vite.config.ts puts it in

/** When this version of the game was made. */
export const BUILT = new Date(__BUILT__);
/** The same, short, by the clock of whoever reads it: "Dec 30, 6:29 PM". */
export const versionName = (at = BUILT, zone?: string): string => at.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: zone });
/** Whether what lies beside the page now was made after the page. Not just another one: for a few minutes after publishing the answer can still be the one before. */
export const isNewer = (answer: unknown, mine = BUILT): boolean => { const at = Date.parse((answer as { built?: string } | null)?.built ?? ''); return at > mine.getTime(); };

const AGAIN = 60_000;
let asked = -Infinity, newer = false;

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
      try { newer = isNewer(await (await fetch(`./version.json?${Date.now()}`, { cache: 'no-store' })).json()); } catch { asked = -Infinity; } // no network, or a copy without that file
      if (!gone) set(newer);
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => { gone = true; document.removeEventListener('visibilitychange', ask); };
  }, [moment]);
  return is;
}
