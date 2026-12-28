import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { GRENADES, OPENS, OUT, PANELS, type FoldRun } from '../game/fold';
import type { Yard } from '../scene/yard';
import { showClock } from './clock';
import { tallyOf } from './fold';

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: FoldRun): [string, boolean] {
  const { time: t, wings } = run, boing = Math.max(...wings.map((w) => w.boingAt)), held = wings[0].heldAt > wings[1].heldAt ? wings[0] : wings[1], shaking = wings.findIndex((w) => run.shaking(w) > 0);
  if (t < OUT) return ['', false];
  if (t < OPENS) return ['Not in here!', true];
  if (run.phase === 'done') return [run.crushed ? 'Out of time. Let it drop!' : run.ended ? '' : run.full && t < run.sinksAt ? 'That is all of it!' : '', run.crushed];
  if (shaking >= 0) return [shaking ? 'Hold the right one: swipe left!' : 'Hold the left one: swipe right!', true];
  if (t < boing + 0.9) return ['It opened again!', true];
  if (held.caught && t < held.heldAt + 1) return ['Just in time! It will stay quiet.', false];
  if (run.phase === 'fold') return [wings[0].clicks === PANELS ? 'Now the right one: swipe left.' : wings[1].clicks === PANELS ? 'Now the left one: swipe right.' : 'Swipe to the middle to fold it.', false];
  return [run.shut ? 'Swipe down, down, down!' : 'Fold it first.', !run.shut];
}

interface Props { game: Game; yard: Yard; paused: boolean; onPause: () => void }

/** The monitor in the yard, filling the screen. Swipe to the right and the left wing goes in, swipe to the left for the right one, and down for the belt. It does not matter where. */
export function FoldView({ game, yard, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const inside = useRef<HTMLElement>(null);
  const rounds = useRef<HTMLElement>(null);
  /** Every finger on the glass, and which way it is going: none until it has gone a little. */
  const fingers = useRef(new Map<number, { x: number; y: number; way: 'left' | 'right' | 'down' | null }>());
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<FoldRun | null>(null);
  Object.assign(window, { folder: { fold: game.fold, yard } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { fold } } = live.current;
      shown = Math.max(0, Math.min(1, shown + dt * (fold && (still || fold.time > 0.3) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!fold || shown === 0) return;
      showClock(el, bar.current!, clock.current!, fold.secondsLeft, fold.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(inside.current!, String(fold.folded)); put(rounds.current!, String(fold.grenades));
      el.classList.toggle('parked', fold.ended);
      const [words, bad] = advice(fold);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { yard.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [yard]);

  const press = (e: PointerEvent) => {
    if (!game.fold || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, way: null });
  };
  const move = (e: PointerEvent) => {
    const f = fingers.current.get(e.pointerId), { fold } = game;
    if (!f || !fold || paused) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y, far = Math.max(Math.abs(dx), Math.abs(dy)), wide = Math.min(innerWidth, 560);
    if (far < 3) return; // too little to tell which way
    const way = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : null;
    // Once it goes one way, a little to the side does not count as another.
    if (f.way && way !== f.way && far < 12) { const along = f.way === 'right' ? dx : f.way === 'left' ? -dx : dy; if (along <= 0) return; }
    else f.way = way;
    f.x = e.clientX; f.y = e.clientY;
    if (f.way === 'down') fold.haul(Math.max(0, dy) / wide); else if (f.way) fold.fold(f.way === 'right' ? 0 : 1, Math.max(0, f.way === 'right' ? dx : -dx) / wide);
  };
  const lift = (e: PointerEvent) => { fingers.current.delete(e.pointerId); };

  const run = kept.current = game.fold ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench folding" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Fold the wall into its pod. The right arrow pushes the left wing in, the left arrow the right one, and the down arrow hauls in the grenades." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{run?.phase === 'belt' ? 'Load the grenades' : said ? 'Battlement away' : 'Fold the wall'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Panels in</small><b><i ref={inside}>0</i> of {2 * PANELS}</b></span>
        <span className="gauge"><small>Grenades</small><b><i ref={rounds}>0</i> of {GRENADES}</b></span>
      </div>
      {said && <div className={`verdict${run!.result.crushed ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
