import list from 'virtual:voices';

// The recorded voices, wherever they are: files beside the page, or in the page itself where nothing may be fetched.

const BITS = 40_000; // a second of every recording is this many bits
const AT_ONCE = 3;
const PATIENCE = 1500; // ms. Whoever has not been heard by then only has the caption

export const clipSeconds = (name: string): number => ((list[name]?.[1] ?? 0) * 8) / BITS;

/** One recording. A browser keeps what it has once fetched on the phone's disk, and `force-cache` takes it from there without asking anybody: another recording has another name. */
export async function clip(name: string): Promise<ArrayBuffer> {
  const [url] = list[name];
  if (url.startsWith('data:')) return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;
  const late = new AbortController(), timer = setTimeout(() => late.abort(), PATIENCE);
  try {
    const r = await fetch(url, { cache: 'force-cache', signal: late.signal });
    if (!r.ok) throw new Error(`No recording of ${name}`);
    return await r.arrayBuffer();
  } finally { clearTimeout(timer); }
}

let fetching = false;
/** Gets all of them onto the phone, a few at a time and whoever talks first at the front, so that nobody has to wait for a line. Nothing of it stays in memory. */
export function fetchClips(first: string[]): void {
  if (fetching) return;
  fetching = true;
  const turn = (n: string) => { const i = first.indexOf(n.slice(0, n.indexOf('-'))); return i < 0 ? first.length : i; };
  const todo = Object.keys(list).filter((n) => !list[n][0].startsWith('data:')).sort((a, b) => turn(a) - turn(b));
  let failed = 0;
  const next = async (): Promise<void> => {
    for (let n; failed < 5 && (n = todo.shift());) try { await (await fetch(list[n][0], { cache: 'force-cache', priority: 'low' } as RequestInit)).arrayBuffer(); } catch { failed++; } // without a line to the ship there is no point in going on
  };
  for (let i = 0; i < AT_ONCE; i++) void next();
}
