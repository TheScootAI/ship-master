import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { OPENS, type LatchRun } from '../game/latch';
import type { SpringShop } from '../scene/springshop';
import { showClock } from './clock';
import { tallyOf } from './latch';

const ROOM = 62; // how far from a handle a thumb still gets it, in pixels

/** What to do about it, in a few words, and whether it is bad news. */
function advice(run: LatchRun): [string, boolean] {
  if (!run.open) return [run.late && run.since < 1.4 ? 'No more time!' : '', run.late];
  const { last, rails, locks } = run, mine = rails.find((r) => r.thumb);
  if (run.time < last.at + 1.1 && !mine) return [last.slip === 'far' ? 'Too far!' : last.slip === 'tired' ? 'Held it for too long!' : 'Let go inside the catch', true];
  if (mine && locks < 3) return [run.ready(mine) ? 'Let go!' : 'Down into the catch', false];
  if (!locks && run.time > OPENS) return ['Pull a handle down', false];
  return ['', false];
}

interface Props { game: Game; room: SpringShop; paused: boolean; onPause: () => void }

/** The monitor in the spring shop, filling the screen. A thumb pulls a rail down, and one for each works too. */
export function LatchView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null), clock = useRef<HTMLElement>(null), hint = useRef<HTMLParagraphElement>(null);
  const on = useRef<HTMLElement>(null), away = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<LatchRun | null>(null), thumbs = useRef(new Map<number, number>());
  Object.assign(window, { latches: { latch: game.latch, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { latch } } = live.current;
      shown = Math.max(0, Math.min(1, shown + dt * (latch && (still || latch.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!latch || shown === 0) { if (!latch) thumbs.current.clear(); return; }
      showClock(el, bar.current!, clock.current!, latch.secondsLeft, latch.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(on.current!, String(latch.locks)); put(away.current!, String(latch.misses));
      el.classList.toggle('parked', latch.since > 1.5);
      const [words, bad] = advice(latch);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom + 30 /* what they say goes here */, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [room]);

  const press = (e: PointerEvent) => {
    const { latch } = game;
    if (!latch || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    const near = [0, 1].map((i) => { const p = room.handle(latch, i); return Math.hypot(p.x - e.clientX, p.y - e.clientY); }), i = near[0] < near[1] ? 0 : 1;
    if (near[i] > ROOM || !latch.grab(i, room.height(e.clientX, e.clientY))) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    thumbs.current.set(e.pointerId, i);
  };
  const move = (e: PointerEvent) => { const i = thumbs.current.get(e.pointerId); if (i !== undefined && !paused) game.latch?.pull(i, room.height(e.clientX, e.clientY)); };
  const lift = (e: PointerEvent) => { const i = thumbs.current.get(e.pointerId); if (i === undefined) return; thumbs.current.delete(e.pointerId); game.latch?.letGo(i); };

  const run = kept.current = game.latch ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench latching" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Pull the two rails of the Railgun down, catch by catch, and let go while the catch is around the handle. The left and right arrow keys choose a rail, and the down arrow key pulls it for as long as it is held." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Railgun away' : 'Lock the rails'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Locked</small><b><i ref={on}>0</i> of {run?.total ?? 0}</b></span>
        <span className="gauge"><small>Got away</small><b ref={away}>0</b></span>
      </div>
      {said && <div className={`verdict${run!.locks < run!.total * 0.6 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
