// The speed log: what was slow on this phone, and what the game was doing just then. It stays on the phone until somebody copies it (src/ui/SpeedLog.tsx),
// and nothing in it says who plays. It has to cost next to nothing itself: a few sums a frame, one question to the graphics chip every two seconds, and it is
// only written down between two places.

/** The longest a frame may take to count in each column, in ms. The rest are stops. */
const STEPS = [12, 19, 27, 38, 60, 120];
const STOP = 120, STOPS = 50, MINUTES = 60, NOTES = 40, KEEP = 'ship-master-speed', VISITS = 3, ASK = 2000;

interface Spot { frames: number; /** Frames by how long they took, as in STEPS. */ took: number[]; ms: number; worst: number; js: number; jsWorst: number; chip: number; chips: number; taps: number; late: number; tapWorst: number; visits: number }
export interface Visit { began: number; version: string; phone: string; seconds: number; /** Whether the page was put away or closed. If not, it was cut off in the middle. */ left: boolean; spots: Record<string, Spot>; stops: string[]; notes: string[]; minutes: string[]; state: string }

const fresh = (): Spot => ({ frames: 0, took: Array(STEPS.length + 1).fill(0), ms: 0, worst: 0, js: 0, jsWorst: 0, chip: 0, chips: 0, taps: 0, late: 0, tapWorst: 0, visits: 0 });
const keepLast = (list: string[], one: string, most: number) => { list.push(one); if (list.length > most) list.shift(); };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class SpeedLog {
  readonly visit: Visit;
  private before: Visit[] = [];
  private last = 0; private place = ''; private since: string[] = []; private asked = 0;
  private minute = { frames: 0, slow: 0, ms: 0 };

  constructor(version: string, phone: string, private store?: Pick<Storage, 'getItem' | 'setItem'>) {
    this.visit = { began: Date.now(), version, phone, seconds: 0, left: false, spots: {}, stops: [], notes: [], minutes: [], state: '' };
    try { const kept = JSON.parse(store?.getItem(KEEP) ?? '[]'); if (Array.isArray(kept)) this.before = kept.slice(-(VISITS - 1)); } catch { /* then without them */ }
  }
  private get spot(): Spot { return this.visit.spots[this.place] ??= fresh(); }

  /** Once at the start of every frame the phone shows, also when nothing new is drawn. Says yes when this is another place than before. */
  frame(now: number, place: string): boolean {
    const gap = this.last ? now - this.last : 0, { visit } = this;
    this.last = now;
    const was = this.place;
    if (gap > 0) { // it belongs to where the frame before was
      const s = this.spot, i = STEPS.findIndex((most) => gap <= most);
      s.frames++; s.ms += gap; s.took[i < 0 ? STEPS.length : i]++; s.worst = Math.max(s.worst, gap);
      visit.seconds += gap / 1000;
      const m = this.minute; m.frames++; m.ms += gap; if (gap > 38) m.slow++;
      if (m.ms >= 60_000) { keepLast(visit.minutes, `${Math.round((m.frames * 1000) / m.ms)}/${((m.slow * 100) / m.frames).toFixed(1)}`, MINUTES); this.minute = { frames: 0, slow: 0, ms: 0 }; }
      if (gap > STOP) keepLast(visit.stops, `${clock(visit.seconds)} ${was}${place === was ? '' : ` > ${place}`} ${Math.round(gap)} ms${this.since.length ? `: ${this.since.slice(-6).join(', ')}` : ''}`, STOPS);
    }
    this.since.length = 0;
    if (place === was) return false;
    this.place = place; this.spot.visits++;
    if (was) this.save();
    return true;
  }
  /** How long the page worked on this frame, in ms. */
  worked(ms: number): void { const s = this.spot; s.js += ms; s.jsWorst = Math.max(s.jsWorst, ms); if (ms > 40) this.doing(`page busy ${Math.round(ms)}`); }
  /** Something that may explain a stop. Only told when there is one. */
  doing(what: string): void { if (this.since.length < 30) this.since.push(what); }
  /** Something that changes how it runs from here on. */
  note(what: string): void { this.doing(what); keepLast(this.visit.notes, `${clock(this.visit.seconds)} ${this.place} ${what}`, NOTES); }
  /** Whether it is time to ask the graphics chip how long a frame takes. */
  curious(now: number): boolean { if (now - this.asked < ASK) return false; this.asked = now; return true; }
  chip(ms: number): void { const s = this.spot; s.chip += ms; s.chips++; }
  /** A finger came down, and the page only heard of it this much later. */
  tap(late: number): void { if (!(late >= 0 && late < 60_000)) return; const s = this.spot; s.taps++; s.late += late; s.tapWorst = Math.max(s.tapWorst, late); }
  /** The page is put away, or somebody is back. The time in between is no slow frame. */
  away(is: boolean): void { this.last = 0; this.visit.left = is; this.save(); }

  save(): void { try { this.store?.setItem(KEEP, JSON.stringify([...this.before, this.visit])); } catch { /* private mode, or full */ } }
  text(): string { return [`Ship Master speed log${typeof window === 'undefined' ? '' : `, page ${innerWidth}x${innerHeight}`}`, written(this.visit, true), ...[...this.before].reverse().map((v) => written(v, false))].join('\n\n'); }
}

/** One visit, in words. */
export function written(v: Visit, now: boolean): string {
  const rows = Object.entries(v.spots).filter(([, s]) => s.frames > 1).sort((a, b) => b[1].ms - a[1].ms).map(([name, s]) => {
    const slow = s.took.slice(4).reduce((a, b) => a + b, 0);
    return `${name} x${s.visits} ${Math.round(s.ms / 1000)}s: ${Math.round((s.frames * 1000) / s.ms)} fps, slow ${((slow * 100) / s.frames).toFixed(1)}%, worst ${Math.round(s.worst)}, page ${(s.js / s.frames).toFixed(1)}/${Math.round(s.jsWorst)}${s.chips ? `, chip ${(s.chip / s.chips).toFixed(1)}` : ''}${s.taps ? `, taps ${s.taps} late ${Math.round(s.late / s.taps)}/${Math.round(s.tapWorst)}` : ''} [${s.took.join(' ')}]`;
  });
  const part = (title: string, lines: string[]) => (lines.length ? [title, ...lines] : []);
  return [
    `${now ? 'This visit' : v.left ? 'A visit before' : 'A visit before, CUT OFF without warning'}: ${new Date(v.began).toISOString().slice(0, 16)}Z, ${clock(v.seconds)} min, version ${v.version}`,
    v.phone, ...(v.state ? [v.state] : []),
    ...part(`Places (ms; page = average/worst work of the page; [frames up to ${STEPS.join(', ')}, more])`, rows),
    ...part('Stops', v.stops), ...part('Changes', v.notes),
    ...(v.minutes.length ? [`Each minute (fps/slow %): ${v.minutes.join(' ')}`] : []),
  ].join('\n');
}

/** The kind of phone and its system. Not whose. */
function phone(): string {
  const ua = navigator.userAgent, os = ua.match(/(?:iPhone OS|CPU OS|Android|Mac OS X|Windows NT) [\d_.]+/)?.[0].replaceAll('_', '.') ?? 'unknown system', by = ua.match(/(?:Version|Chrome|CriOS|Firefox)\/[\d]+[.\d]*/)?.[0] ?? '';
  return `${os} ${by}, screen ${screen.width}x${screen.height} at ${devicePixelRatio}, ${matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ? 'from the Home Screen' : 'in the browser'}`;
}

declare const __BUILT__: string; // vite.config.ts puts it in
const storage = () => { try { return localStorage; } catch { return undefined; } };
export const speed = typeof window === 'undefined' ? new SpeedLog('test', 'no phone') : new SpeedLog(typeof __BUILT__ === 'string' ? __BUILT__.slice(0, 16) : 'dev', phone(), storage());

if (typeof window !== 'undefined') {
  addEventListener('pointerdown', (e) => speed.tap(performance.now() - e.timeStamp), { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => speed.away(document.hidden));
  addEventListener('pagehide', () => speed.away(true));
}
