import { useEffect, useRef, type PointerEvent } from 'react';
import { EmsRun, GOOD, SHARP, type Band, type Wave } from '../game/ems';
import type { Game } from '../game/game';
import { BOTS, INTRO, type BotKind } from '../game/skirmish';

const TALL_PX = 210, LONG_PX = 330; // how far a thumb goes for a whole turn of each knob
const STEP = 3; // pixels between two points of a wave
const TAU = Math.PI * 2;
const RED = '255,106,69', LIT = '251,234,124', STATIC = '140,214,255';

/** The shape of each kind's wave, as high as 1 and as low as -1. Bigger bots think in bigger steps. */
const SHAPES: Partial<Record<BotKind, (a: number) => number>> = {
  trooper: Math.sin,
  berserker: (a) => (Math.asin(Math.sin(a)) * 2) / Math.PI,
  devastator: (a) => (Math.sin(a) + 0.45 * Math.sin(a * 3)) / 0.93,
  hulk: (a) => Math.tanh(3.2 * Math.sin(a)) / 0.997,
};
/** How many times a wave goes up and down across the screen. */
const turns = (w: Wave) => 1.4 * (4.6 / 1.4) ** (1 - w.long);
const roll = (t: number, still: boolean) => (still ? 0.6 : t * 2.1);

interface Props { game: Game; paused: boolean; ref: React.Ref<HTMLDivElement> }

/** The tuning console under the map. Drag anywhere to turn both knobs at once, and lock the wave when it fits. */
export function Scope({ game, paused, ref }: Props) {
  const thumb = useRef<{ id: number; x: number; y: number } | null>(null);
  const last = useRef<Band[]>([]);
  const run = game.run instanceof EmsRun ? game.run : null;
  if (run) { last.current = run.bands; Object.assign(window, { ems: run }); } // the second is for tests/browser.mjs, which has to see both waves
  useEffect(() => { if (paused) thumb.current = null; }, [paused]);

  const lock = () => { if (run && !paused) run.fire(); };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return;
    e.stopPropagation();
    if (paused || thumb.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    thumb.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent) => {
    const f = thumb.current;
    if (!f || f.id !== e.pointerId || !run || paused) return;
    run.tune((f.y - e.clientY) / TALL_PX, (e.clientX - f.x) / LONG_PX);
    f.x = e.clientX; f.y = e.clientY;
  };
  const up = (e: PointerEvent) => { if (thumb.current?.id === e.pointerId) thumb.current = null; };

  const at = run ? run.at : last.current.length, over = !run || run.sentAt !== null;
  return (
    <div className="tuner" ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="scope">
        <ol aria-label="Waves">
          {last.current.map((b, i) => (
            <li key={b.kind} className={b.match === null ? (over ? 'loose' : i === at ? 'on' : '') : b.match >= GOOD ? 'good' : 'loose'}>
              {BOTS[b.kind].name}s<i role="img" aria-label={b.match === null ? 'not matched yet' : `${Math.round(b.match * 100)}% matched`} style={{ width: `${(b.match ?? 0) * 100}%` }} />
            </li>
          ))}
        </ol>
        <div className="tube">
          <canvas aria-hidden="true" />
          {(['tall', 'long'] as const).map((k) => <span key={k} className={`coach ${k}`} hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l6 7h-4v8h4l-6 7-6-7h4V8H6z" /></svg>{k === 'tall' ? 'height' : 'stretch'}</span>)}
        </div>
        <button type="button" className="latch" disabled={over} onPointerDown={(e) => { e.preventDefault(); lock(); }} onClick={(e) => { if (!e.detail) lock(); }}>
          <span>{!over ? 'Lock' : run && run.time < run.landsAt ? 'Shell away' : 'Delivered'}</span><b data-match hidden={over}>0%</b>
        </button>
      </div>
    </div>
  );
}

/** Which way of dragging still has to be shown: each goes away once it has been used. */
let coach: { run: EmsRun | null; from: Wave; todo: Set<keyof Wave> } = { run: null, from: { tall: 0, long: 0 }, todo: new Set() };

/** Once a frame: both waves, and how well they fit. */
export function drawScope(run: EmsRun, root: HTMLElement, still: boolean): void {
  if (coach.run !== run) coach = { run, from: { ...run.bands[0].knobs }, todo: new Set(['tall', 'long']) };
  for (const k of ['tall', 'long'] as const) {
    if (run.at > 0 || run.band.match !== null || Math.abs(run.band.knobs[k] - coach.from[k]) > 0.12) coach.todo.delete(k);
    root.querySelector<HTMLElement>(`.coach.${k}`)!.hidden = !run.tuning || !coach.todo.has(k);
  }
  const canvas = root.querySelector('canvas')!, button = root.querySelector<HTMLElement>('.latch')!, label = root.querySelector('[data-match]')!;
  const w = canvas.clientWidth, h = canvas.clientHeight, k = Math.min(2, devicePixelRatio);
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
  const c = canvas.getContext('2d')!, { match, band } = run, sent = run.sentAt !== null;
  c.setTransform(k, 0, 0, k, 0, 0);
  c.clearRect(0, 0, w, h);
  c.lineJoin = c.lineCap = 'round';
  c.globalCompositeOperation = 'lighter';
  if (sent) rows(c, run, w, h, still);
  else pair(c, run, w, h, still);
  const pct = `${Math.round(match * 100)}%`;
  if (label.textContent !== pct) label.textContent = pct;
  button.style.setProperty('--match', String(match));
  button.classList.toggle('now', run.tuning && match >= GOOD);
  button.classList.toggle('sharp', run.tuning && match >= SHARP);
  button.classList.toggle('done', !sent && band.match !== null);
}

/** One wave as a path: `lift` is what else pushes each point up or down. */
function trace(c: CanvasRenderingContext2D, w: number, mid: number, high: number, kind: BotKind, wave: Wave, phase: number, lift: (x: number) => number = () => 0): void {
  const shape = SHAPES[kind] ?? Math.sin, n = turns(wave), tall = high * (0.14 + 0.82 * wave.tall);
  c.beginPath();
  for (let x = -STEP; x <= w + STEP; x += STEP) { const y = mid - tall * shape((x / w - 0.5) * n * TAU + phase) + lift(x); if (x < 0) c.moveTo(x, y); else c.lineTo(x, y); }
}
function glow(c: CanvasRenderingContext2D, rgb: string, width: number, level: number): void {
  for (const [wide, part] of [[width * 4.5, 0.13], [width * 2.2, 0.25], [width, 1]]) { c.lineWidth = wide; c.strokeStyle = `rgba(${rgb},${part * level})`; c.stroke(); }
}

/** Theirs is wide and red, yours thin and bright. Where they agree, it crackles. */
function pair(c: CanvasRenderingContext2D, run: EmsRun, w: number, h: number, still: boolean): void {
  const { band, match, time: t } = run, mid = h / 2, high = h / 2 - 8, phase = roll(t, still), on = Math.min(1, Math.max(0, (t - INTRO * 0.55) / 0.5));
  const locked = band.match !== null, since = t - band.lockedAt, good = match >= GOOD, hot = Math.max(0, (match - GOOD) / (1 - GOOD));
  trace(c, w, mid, high * on, band.kind, band.theirs, phase);
  c.lineWidth = 19; c.strokeStyle = `rgba(${RED},${locked && good ? 0.12 : 0.24})`; c.stroke();
  c.lineWidth = 2.5; c.strokeStyle = `rgba(${RED},${locked && good ? 0.3 : 0.95})`; c.stroke();
  if (t < INTRO * 0.8) return;
  const yours = locked ? run.waveOf(band) : run.yours, rough = (1 - match) * 3.2 * (still ? 0 : 1);
  if (hot > 0) { // arcs that jump from one to the other
    trace(c, w, mid, high, band.kind, yours, phase, still ? undefined : () => (Math.random() - 0.5) * (5 + 9 * hot));
    c.lineWidth = 1.3; c.strokeStyle = `rgba(${STATIC},${0.25 + 0.65 * hot})`; c.stroke();
  }
  trace(c, w, mid, high, band.kind, yours, phase, (x) => rough * Math.sin(x * 0.9 + t * 31) * Math.sin(x * 0.17 - t * 7));
  const flash = locked ? Math.exp(-since * 7) : 0;
  glow(c, hot > 0.55 || (locked && good) ? '222,242,255' : LIT, 3 + 3 * flash, locked && !good ? 0.4 : 1);
  if (hot > 0) { c.lineWidth = 11 + 16 * flash; c.strokeStyle = `rgba(${STATIC},${0.32 * hot + 0.5 * flash * (good ? 1 : 0)})`; c.stroke(); }
}

/** After the last lock: what every kind of bot is getting now. Nothing, if you did it right. */
function rows(c: CanvasRenderingContext2D, run: EmsRun, w: number, h: number, still: boolean): void {
  const { time: t, bands } = run, since = t - run.landsAt, row = h / bands.length;
  c.font = `600 15px ${getComputedStyle(c.canvas).fontFamily}`; c.textBaseline = 'middle';
  bands.forEach((b, i) => {
    const mid = row * (i + 0.5), good = (b.match ?? 0) >= GOOD, dead = good && since > 0 ? Math.exp(-since * 3.2) : 1, jolt = since > 0 ? Math.exp(-since * 2.4) : 0;
    trace(c, w, mid, (row / 2 - 5) * (good ? dead : 1), b.kind, b.theirs, roll(t, still) * (good || since < 0 ? 1 : 1.5), still ? undefined : () => (Math.random() - 0.5) * row * 0.75 * jolt);
    if (good && since > 0) glow(c, STATIC, 2.4, 0.55 + 0.45 * jolt); else glow(c, RED, 2.4, 0.95);
    c.globalCompositeOperation = 'source-over'; // the name sits in a gap in its line
    const name = `${BOTS[b.kind].name}s`, wide = c.measureText(name).width + 14;
    c.fillStyle = '#161304'; c.beginPath(); c.roundRect(8, mid - 11, wide, 22, 4); c.fill();
    c.fillStyle = good ? '#bfe6ff' : '#ff9c80'; c.fillText(name, 15, mid + 1);
    c.globalCompositeOperation = 'lighter';
  });
}
