import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { LIFT, type LiftRun } from '../game/lift';
import type { Homecoming } from '../scene/homecoming';
import { telling } from './mission';

interface Props { game: Game; bay: Homecoming; paused: boolean; /** Frank is still docking. */ outside: boolean; onPause: () => void }

/** The squad comes back on board: a tap for the next one to talk, and a salute at the end. */
export function LiftView({ game, bay, paused, outside, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const live = useRef({ game, paused, outside });
  live.current = { game, paused, outside };
  Object.assign(window, { homecoming: game.lift, hangarBay: bay }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), run: LiftRun | null = null;
    const measure = () => { bay.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - foot.current!.getBoundingClientRect().top + 6 }; };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000), on = live.current.game.lift;
      last = now;
      if (on && on !== run) { run = on; measure(); }
      shown = Math.max(0, Math.min(1, shown + dt * (on && !live.current.outside && (still || on.time > LIFT.still - 0.1) ? 4 : -6)));
      el.style.opacity = String(shown); el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!on || !run || shown === 0) return;
      const up = run.height > 0.86, turn = run.tale ? run.squad.indexOf(run.tale.diver) : -1;
      [...names.current!.children].forEach((b, i) => {
        const e = b as HTMLElement, { x, y } = bay.over(i), half = e.offsetWidth / 2 + 6;
        e.style.translate = `${Math.max(half, Math.min(innerWidth - half, x)) - e.offsetWidth / 2}px ${y - e.offsetHeight}px`;
        e.classList.toggle('there', up && turn < 0 && x > -40 && x < innerWidth + 40); 
      });
    };
    raf = requestAnimationFrame(frame);
    const ro = new ResizeObserver(measure);
    for (const e of [el, top.current!]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [bay]);

  const tap = (e: PointerEvent<HTMLDivElement>) => {
    const run = game.lift;
    if (!run || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    if (run.ready) { const who = bay.under(e.clientX, e.clientY); if (who !== null) run.poke(who); } else run.next();
  };

  const run = game.lift, tale = run?.tale ?? null, line = run && tale ? telling(tale, run.seed + run.at, game.lastFlight?.waited ?? null) : '';
  return (
    <div className="bench homecoming" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="The squad comes back on board" onPointerDown={tap} onContextMenu={(e) => e.preventDefault()}>
      <div className="names" ref={names} aria-hidden="true">{(run?.squad ?? []).map((name, i) => <b key={name} className={`p${i + 1}`}>{name}</b>)}</div>
      <div className="top" ref={top}>
        <strong>Welcome home</strong>
        <button type="button" onClick={onPause}>Pause</button>
      </div>
      <div className="said" ref={foot}>
        {tale && <p key={run!.at} className={`p${run!.squad.indexOf(tale.diver) + 1}`} role="status"><b>{tale.diver}{tale.about === 'down' && <small> (the new one)</small>}</b>{line}</p>}
        {run?.ready && <button type="button" className="salute" onClick={() => run.salute()}>Salute them</button>}
        {run && run.up && !run.ended && !run.ready && <span className="more" aria-hidden="true">Tap for the next one</span>}
      </div>
    </div>
  );
}
