import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import type { LoadRun, Part } from '../game/load';
import { MAIN } from '../game/parts';
import type { Bay } from '../scene/bay';
import { SLIDE, tapped, verdictOf } from './loading';
import { showClock } from './clock';
import { follow } from './touches';

interface Props { game: Game; bay: Bay; paused: boolean; onPause: () => void }
interface Drag { id: number; part: Part; from: { x: number; y: number }; start: { x: number; y: number }; px: { x: number; y: number }; moved: number; since: number; touch: boolean }

/** The pod bay's monitor, filling the screen. Drag a part to move it, tap it to turn it. */
export function LoadView({ game, bay, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLSpanElement>(null);
  const twist = useRef<HTMLDivElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  Object.assign(window, { pod: { load: game.load, bay } }); // for tests/browser.mjs, which has to find the parts
  const drag = useRef<Drag | null>(null);

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), run: LoadRun | null = null;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: g } = live.current;
      if (g.load) run = g.load; else drag.current = null;
      shown = Math.max(0, Math.min(1, shown + dt * (g.load && (still || g.load.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      showClock(el, bar.current!, clock.current!, run.secondsLeft, run.seconds, run.shutAt === Infinity ? 3 : 0);
      // Say what is wrong with the part being worked on, and show the way it needs to go.
      const p = run.held ?? run.parts.find((q) => q.inAt === null && q.out), slot = p ? run.near(p) : null, wrong = !!p && !!slot && !run.fits(p);
      const text = run.shutAt < Infinity ? '' : wrong ? (run.held && drag.current?.touch ? 'Wrong way around. Let go and tap it.' : 'Wrong way around. Tap to turn it.') : 'Drag each part into its shape. Tap a part to turn it.';
      if (hint.current!.textContent !== text) hint.current!.textContent = text;
      twist.current!.style.opacity = wrong ? '1' : '0';
      if (p && wrong) { const at = bay.toPage(p.x, p.y, 1.2); twist.current!.style.transform = `translate(${at.x}px, ${at.y}px)`; }
    };
    raf = requestAnimationFrame(frame);
    // The bay is framed to fit between the readouts, wherever this phone puts them.
    const measure = () => { bay.clear = { top: top.current!.getBoundingClientRect().bottom + 6, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 6 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [bay]);

  const start = (e: PointerEvent<HTMLDivElement>) => {
    const run = game.load;
    if (!run || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    const at = bay.toBoard(e.clientX, e.clientY), d = drag.current;
    if (d && run.held === d.part) {
      const other = run.at(at.x, at.y);
      if (!other || other === d.part || (d.moved >= SLIDE && run.overPod(run.hand))) { run.turn(d.part); return; } // a tap from the other hand turns what this one holds
      if (e.timeStamp - d.since < 250) run.turn(d.part); // two thumbs tapping in turn
    }
    // Any other finger has nothing left to do: it only rests there, or its part is already in.
    run.release(true);
    drag.current = null;
    const part = run.grab(at.x, at.y);
    if (!part) return;
    drag.current = { id: e.pointerId, part, from: at, start: { x: part.x, y: part.y }, px: { x: e.clientX, y: e.clientY }, moved: 0, since: e.timeStamp, touch: e.pointerType !== 'mouse' };
    follow(e.currentTarget, e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current, run = game.load;
    if (!d || d.id !== e.pointerId || !run || paused) return;
    d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.px.x, e.clientY - d.px.y));
    if (d.moved < SLIDE || run.held !== d.part) return;
    // Rides a little above a finger, so the finger does not hide it.
    const at = bay.toBoard(e.clientX, e.clientY), above = d.touch ? Math.min(1, (d.moved - SLIDE) / 70) * (MAIN.has(d.part.kind) ? 0.35 : 0.75) : 0;
    run.moveTo(d.start.x + at.x - d.from.x, d.start.y + at.y - d.from.y + above);
  };
  const end = (e: PointerEvent) => {
    const d = drag.current, run = game.load;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!run || run.held !== d.part) return;
    const tap = e.type === 'pointerup' && tapped(d.moved, e.timeStamp - d.since, run.overPod(run.hand));
    if (tap) run.moveTo(d.start.x, d.start.y); // it turns where it was
    run.release(tap);
    if (tap) run.turn(d.part);
  };

  const run = game.load, r = run?.result ?? game.lastLoad, done = run ? run.ended : true, said = r && done ? verdictOf(r) : null;
  return (
    <div className="bench" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Load the pod"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onWheel={(e) => { if (drag.current && Math.abs(e.deltaY) > 20) game.load?.turn(drag.current.part); }}>
      <div className="glass" aria-hidden="true" />
      <div className="twist" ref={twist} aria-hidden="true"><svg viewBox="0 0 60 60"><path d="M46 17A21 21 0 1 0 51 32" /><path d="M49 5v14H35" /></svg></div>
      <div className="top" ref={top}>
        <strong>Load the pod</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <strong>{r ? r.total - r.missing.length : 0}<small> of {r?.total ?? 0} in</small></strong>
        <span ref={hint} />
      </div>
      {said && <div className="verdict" role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
