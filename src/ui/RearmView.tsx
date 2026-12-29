import { useEffect, useRef, type PointerEvent } from 'react';
import { AMMO } from '../game/config';
import type { Game } from '../game/game';
import type { RearmRun } from '../game/rearm';
import { TURN_SECONDS } from '../scene/bridge';
import type { Hangar } from '../scene/hangar';
import { LOOKS, usedUp, verdictOn } from './rearm';
import { showClock } from './clock';
import { follow } from './touches';

const ABOVE = 44; // pixels a held one rides above the finger, so the finger does not hide it

interface Props { game: Game; hangar: Hangar; paused: boolean; onPause: () => void }

/** The hangar's monitor, filling the screen: what the Eagle wants at the top, and everything there is on the deck. */
export function RearmView({ game, hangar, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<RearmRun | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; off: { x: number; y: number }; touch: boolean; far: number } | null>(null);
  Object.assign(window, { deck: { rearm: game.rearm, hangar } }); // for tests/browser.mjs, which has to find the loads

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { rearm } = live.current.game;
      if (!rearm) drag.current = null;
      shown = Math.max(0, Math.min(1, shown + dt * (rearm && (still || rearm.time > TURN_SECONDS) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!rearm || shown === 0) return;
      showClock(el, bar.current!, clock.current!, rearm.secondsLeft, rearm.seconds, rearm.doneAt === Infinity ? 5 : 0);
    };
    raf = requestAnimationFrame(frame);
    // The hangar is framed to fit between the readouts, wherever this phone puts them.
    const measure = () => { hangar.clear = { top: top.current!.getBoundingClientRect().bottom + 4, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [hangar]);

  const start = (e: PointerEvent<HTMLDivElement>) => {
    const run = game.rearm;
    if (!run || paused || drag.current || e.button !== 0 || (e.target as Element).closest('button')) return;
    const a = run.grab(hangar.ray(e.clientX, e.clientY));
    if (!a) return;
    follow(e.currentTarget, e.pointerId);
    const at = hangar.toPage(a), off = { x: at.x - e.clientX, y: at.y - e.clientY };
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, off, touch: e.pointerType !== 'mouse', far: 0 };
    run.moveTo(hangar.carry(at.x, at.y));
  };
  const move = (e: PointerEvent) => {
    const d = drag.current, run = game.rearm;
    if (!d || d.id !== e.pointerId || !run || paused) return;
    // It is picked up where it was touched, and slides to the tip of the finger on the way.
    d.far = Math.max(d.far, Math.hypot(e.clientX - d.x, e.clientY - d.y));
    const k = Math.min(1, d.far / 90), rise = d.touch ? ABOVE * k : 0;
    run.moveTo(hangar.carry(e.clientX + d.off.x * (1 - k), e.clientY + d.off.y * (1 - k) - rise));
  };
  const end = (e: PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    game.rearm?.release();
  };

  const run = kept.current = game.rearm ?? kept.current; // stays up while the view fades
  const r = run?.result, said = run?.ended ? verdictOn(run.result) : null, held = game.rearm?.held;
  const hint = !run || run.doneAt < Infinity ? '' : held ? (run.wants(held.kind) ? 'Hang it on a free spot.' : 'Not on the list.') : !run.open && run.spent.length ? `${usedUp(run.spent)}.` : 'Drag the right ones onto the wings.';
  return (
    <div className="bench rearm" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Reload the Eagle"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>Reload the Eagle</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
        <ul className="wants" aria-label="What it needs">
          {run?.order.map((w) => (
            <li key={w.kind} className={w.in === w.loads ? 'done' : ''}>
              {run.pictures && <svg viewBox="0 0 76 30" aria-hidden="true">{LOOKS[w.kind].map(([d, fill], i) => <path key={i} d={d} fill={fill} />)}</svg>}
              <b>{AMMO[w.kind].name}</b>
              <span className="pips" aria-label={`${w.in} of ${w.loads}`}>{Array.from({ length: w.loads }, (_, i) => <i key={i} className={i < w.in ? 'on' : ''} />)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="bottom" ref={bottom}>
        <strong>{r?.loaded ?? 0}<small> of {r?.total ?? 0} on</small></strong>
        <span className={held && !run!.wants(held.kind) ? 'oops' : ''}>{hint}</span>
      </div>
      {said && <div className={`verdict${r!.seconds === null ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
