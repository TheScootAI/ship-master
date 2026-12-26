import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { Rng } from '../game/rng';
import type { Wire, WireRun, Zap } from '../game/wire';
import type { Workshop } from '../scene/workshop';
import { gradeOf, helpFor } from './wire';

interface Props { game: Game; workshop: Workshop; paused: boolean; onPause: () => void }
interface Drag { id: number; wire: Wire; from: { x: number; y: number }; start: { x: number; y: number }; px: { x: number; y: number }; moved: number; touch: boolean }

/** The mark a shock leaves in the glass: a fern of fine burns, as lightning draws it. */
function burn(g: CanvasRenderingContext2D, x: number, y: number, size: number, seed: number): void {
  const r = new Rng(seed);
  g.lineCap = 'round';
  const grow = (x: number, y: number, a: number, l: number, w: number, deep: number) => {
    for (let i = 0; i < 5; i++) {
      a += (r.next() - 0.5) * 0.8;
      const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l;
      for (const [ink, thick] of [['rgba(70,150,255,.16)', w * 4], ['rgba(200,232,255,.7)', w * 0.8]] as const) { g.strokeStyle = ink; g.lineWidth = thick; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); }
      x = nx; y = ny; w *= 0.86;
      if (deep < 3) for (const s of [-1, 1]) if (r.next() < 0.62) grow(x, y, a + s * (0.45 + r.next() * 0.5), l * 0.62, w * 0.66, deep + 1);
    }
  };
  const turn = r.next() * 6.3;
  for (let i = 0; i < 6; i++) grow(x, y, turn + (i / 6) * 6.28 + (r.next() - 0.5) * 0.5, size * (0.7 + r.next() * 0.6), 1.5, 0);
}

/** The workshop's monitor, filling the screen. Drag a plug to its socket. */
export function WireView({ game, workshop, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLSpanElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<WireRun | null>(null);
  const drag = useRef<Drag | null>(null);
  Object.assign(window, { bench: { wire: game.wire, workshop } }); // for tests/browser.mjs, which has to find the plugs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches, burns = glass.current!;
    let raf = 0, shown = 0, last = performance.now(), run: WireRun | null = null, seen: Zap | null = null;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { wire } = live.current.game;
      if (wire && wire !== run) { run = wire; seen = null; burns.width = innerWidth; burns.height = innerHeight; }
      if (!wire) drag.current = null;
      shown = Math.max(0, Math.min(1, shown + dt * (wire && (still || wire.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      const left = run.secondsLeft;
      bar.current!.style.transform = `scaleX(${left / run.seconds})`;
      clock.current!.textContent = left.toFixed(1);
      el.classList.toggle('hurry', left < 4 && run.doneAt === Infinity);
      el.classList.toggle('testing', run.doneAt < Infinity);
      const text = helpFor(run), z = run.zaps.at(-1) ?? null;
      if (hint.current!.textContent !== text) hint.current!.textContent = text;
      hint.current!.classList.toggle('oops', (!!z && run.time < z.at + 2.6 && run.doneAt === Infinity) || (!!run.held && run.held !== run.next));
      if (z && z !== seen) {
        const at = workshop.toPage(z.x, z.y);
        burn(burns.getContext('2d')!, at.x, at.y, Math.min(innerWidth, innerHeight) * 0.045, run.seed + run.zaps.length * 77);
        navigator.vibrate?.([60, 30, 90]);
      }
      seen = z;
      // One flash that dies away, and the picture tears for a moment.
      const age = z ? run.time - z.at : 9, k = Math.max(0, 1 - age / 0.8);
      flash.current!.style.opacity = String((still ? 0.25 : 0.6) * k ** 3);
      el.classList.toggle('jolted', age < 0.5 && !still);
      burns.style.opacity = String(run.doneAt < Infinity ? Math.max(0, 0.3 - (run.time - run.doneAt)) : 0.24 + 0.76 * Math.max(0, 1 - age / 1.6));
    };
    raf = requestAnimationFrame(frame);
    // The hatch is framed to fit between the readouts, wherever this phone puts them.
    const measure = () => { workshop.clear = { top: top.current!.getBoundingClientRect().bottom + 2, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [workshop]);

  const start = (e: PointerEvent<HTMLDivElement>) => {
    const run = game.wire;
    if (!run || paused || drag.current || e.button !== 0 || (e.target as Element).closest('button')) return;
    const at = workshop.toBoard(e.clientX, e.clientY), wire = run.grab(at.x, at.y);
    if (!wire) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, wire, from: at, start: { ...wire.plug }, px: { x: e.clientX, y: e.clientY }, moved: 0, touch: e.pointerType !== 'mouse' };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current, run = game.wire;
    if (!d || d.id !== e.pointerId || !run || paused || run.held !== d.wire) return;
    d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.px.x, e.clientY - d.px.y));
    // Rides above a finger, so the finger does not hide it.
    const at = workshop.toBoard(e.clientX, e.clientY), above = d.touch ? Math.min(1, d.moved / 60) * 0.85 : 0;
    run.moveTo(d.start.x + at.x - d.from.x, d.start.y + at.y - d.from.y + above);
  };
  const end = (e: PointerEvent) => {
    const d = drag.current, run = game.wire;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (run?.held === d.wire) run.release();
  };

  const run = kept.current = game.wire ?? kept.current, r = run?.result, said = run?.ended ? gradeOf(run.result) : null; // stays up while the view fades
  return (
    <div className="bench wire" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Wire the Tesla Tower"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <canvas className="burns" ref={glass} aria-hidden="true" />
      <div className="glass" aria-hidden="true" />
      <div className="zap" ref={flash} aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>Wire the tower</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <strong>{r?.wired ?? 0}<small> of {r?.total ?? 0} live</small></strong>
        <span ref={hint} />
      </div>
      {said && <div className={`verdict${r!.left === null ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
