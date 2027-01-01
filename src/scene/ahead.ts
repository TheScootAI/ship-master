import files from 'virtual:shaders';
import { speed } from '../speed';
import type { News, Order } from './ahead.worker';
import Worker from './ahead.worker?worker&inline';

declare const __BUILT__: string; // vite.config.ts puts it in
/** When this phone last prepared each place in this version. For how long it keeps the shaders it does not say, so after half a day this counts as the first time again. */
const KNOWN = `ship-master-places-${__BUILT__}`, FRESH = 12 * 3600_000;
/** Kept with them: the phone did find what the worker had prepared. */
const WORKS = '+';
function known(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(KNOWN) ?? '{}') as Record<string, number>; } catch { return {}; }
}
function remember(...places: string[]): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('ship-master-places-') && k !== KNOWN) localStorage.removeItem(k);
    localStorage.setItem(KNOWN, JSON.stringify({ ...known(), ...Object.fromEntries(places.map((p) => [p, Date.now()])) }));
  } catch { /* private mode: then it is all new in every visit */ }
}
function short(text: string): string { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return `${text.length}.${h >>> 0}`; }

/** The longest that somebody waits for the worker, in ms. After that the game does it by itself, as it always could. */
const ENOUGH = 45_000;

/**
 * Prepares the shaders of the next places while the player looks at the menu or puts a code in. An iPhone takes 0.3 to 0.7 seconds for a shader that it has never seen and
 * 0.008 for one that it has (Scott's test, January 1, 2027), and it does not matter who prepared it. So a worker does, with a graphics device of its own, and the picture goes on.
 * The shaders are in files beside the page, one for each place, collected by tools/shaders.mjs.
 */
export class Ahead {
  private worker: globalThis.Worker | null = null;
  private done = new Set<string>();
  private failed = new Set<string>();
  private made = new Set<string>();
  private counted = new Set<string>();
  /** For the test: how many shaders each place had, and how many of them the worker had not prepared. */
  readonly found: Record<string, [missed: number, all: number]> = {};
  private going = false;
  private busy = false;
  private late = 0;
  /** The picture did get stuck once. From then on the worker only helps behind the loading animation. */
  private shy = false;
  /** How long a picture may stay while the worker is busy, in ms. */
  patience = 60;
  private line = '';
  private waits: { place: string; from: number } | null = null;

  constructor(on: boolean) {
    if (!on || !Object.keys(files).length) return;
    try {
      this.worker = new Worker();
      this.worker.onmessage = ({ data }: MessageEvent<News>) => this.hear(data);
      this.worker.onerror = (e) => this.stop(`no worker: ${e.message}`);
    } catch (e) { this.stop(`no worker: ${String(e)}`); }
  }

  private tell(order: Order): void { this.worker?.postMessage(order); }
  private stop(why: string): void { speed.note(`nothing prepared ahead any more, ${why}`); this.worker?.terminate(); this.worker = null; this.waits = null; }
  private hear(news: News): void {
    if ('busy' in news) { this.busy = news.busy; return; }
    if ('failed' in news) { this.failed.add(news.place); speed.note(`${news.place} not prepared ahead: ${news.failed}`); return; }
    this.done.add(news.place);
    for (const t of news.made) this.made.add(t);
    if (known()[WORKS]) remember(news.place);
    speed.note(`${news.place} prepared ahead in ${Math.round(news.ms)} ms`);
  }

  /** What to prepare, the next one first. */
  want(places: string[]): void {
    if (!this.worker) return;
    const old = known(), line = [...new Set(places)].filter((p) => files[p] && !this.done.has(p) && !this.failed.has(p) && !this.fresh(p, old)), said = line.join();
    if (said === this.line) return;
    this.line = said;
    this.tell({ line: line.map((p) => [p, new URL(files[p], location.href).href]) });
  }
  /** Whether it may work now: in the menu and during codes, never in a mini-game (Scott, January 1, 2027). `gap` is how long the last picture stayed, in ms: if it gets stuck while the worker is busy, that is the end of it for this visit. */
  allow(on: boolean, gap: number): void {
    if (!this.worker) return;
    on &&= !this.shy;
    if (on !== this.going) { this.going = on; this.tell({ go: on }); this.late = 0; return; }
    if (!on || !this.busy || gap > 2000) return; // longer than that the page was put away
    this.late = gap > this.patience ? this.late + 1 : Math.max(0, this.late - 0.005);
    if (this.late > 4) { this.shy = true; speed.note('the picture got stuck: nothing prepared ahead any more'); }
  }

  /** Whether the game can build this place now. If nobody has prepared it, the worker does that first, as fast as it can: the loading animation goes on meanwhile, which it does not while the game itself waits for the chip. */
  ready(place: string): boolean {
    if (!this.worker || !files[place] || this.done.has(place) || this.failed.has(place) || this.fresh(place)) { this.waits = null; return true; }
    if (this.waits?.place !== place) {
      this.waits = { place, from: performance.now() };
      this.tell({ line: [[place, new URL(files[place], location.href).href]] }); this.line = ''; // it may be in the middle of it, or not have heard of it
      this.tell({ rush: place });
    }
    if (performance.now() - this.waits.from < ENOUGH) return false;
    this.stop(`${place} took too long`);
    return true;
  }

  private fresh(place: string, old = known()): boolean { return Date.now() - (old[place] ?? 0) < FRESH; }
  /** Whether a place can be made in the breather between two calls without anybody having to stand by: one that this phone has prepared lately, or that the worker has, once that has proved to work. */
  quick(place: string): boolean { const old = known(); return this.fresh(place, old) || (!!old[WORKS] && this.done.has(place)); }

  /** The game is about to build a place, and these are all the shaders there are so far. */
  begin(texts: Iterable<string>): void { for (const text of texts) this.counted.add(short(text)); }
  /** The game has built a place, in so many ms. `texts` are all the shaders there are now. Says in the speed log how many of them were new to the phone. */
  built(place: string, ms: number, texts: Iterable<string>): void {
    const ahead = this.done.has(place), fresh = this.fresh(place); let all = 0, missed = 0;
    for (const text of texts) { const t = short(text); if (this.counted.has(t)) continue; this.counted.add(t); all++; if (!this.made.has(t)) missed++; }
    this.found[place] = [missed, all];
    remember(place);
    if (ahead && ms < 2000 && missed <= all / 4) remember(WORKS, ...this.done);
    speed.note(`${place} ready in ${Math.round(ms)} ms${ahead && !fresh ? `, ${missed} of ${all} shaders new` : ''}`);
  }
}
