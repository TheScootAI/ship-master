import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import type { MineKind } from '../game/config';
import type { MinesRun } from '../game/mines';
import type { Silo } from '../scene/silo';
import { tallyOf } from './mines';
import { whir } from './sound';
import { showClock } from './clock';

const SHOWN = 1.1; // seconds a word stays where a mine hit the steel

/** What the monitor calls the job, and what it says about the ones on the floor. */
const WORDS: Record<MineKind, { title: string; mind: string }> = {
  mines: { title: 'Fill the mine pod', mind: 'Mind your feet.' },
  incendiary: { title: 'Load the fire mines', mind: 'Nobody smoke.' },
  gasmines: { title: 'Load the gas mines', mind: 'Hold your breath.' },
  tankmines: { title: 'Load the tank mines', mind: 'Mind your toes.' },
};

interface Props { game: Game; silo: Silo; paused: boolean; onPause: () => void }

/** The mine room's monitor, filling the screen. Tap an empty hole as it comes by and a mine goes in. */
export function MinesView({ game, silo, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<MinesRun | null>(null);
  const missed = useRef<{ x: number; y: number; n: number } | null>(null);
  Object.assign(window, { mineroom: { mines: game.mines, silo } }); // for tests/browser.mjs, which has to find the holes

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { mines }, paused: p } = live.current;
      whir(!!mines && !p && mines.leaving < 0, Math.abs(mines?.spin ?? 0));
      shown = Math.max(0, Math.min(1, shown + dt * (mines && (still || mines.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!mines || shown === 0) return;
      showClock(el, bar.current!, clock.current!, mines.secondsLeft, mines.seconds, mines.shutAt === Infinity ? 3 : 0);
    };
    raf = requestAnimationFrame(frame);
    // The room is framed to fit between the readouts, wherever this phone puts them.
    const measure = () => { silo.clear = { top: top.current!.getBoundingClientRect().bottom + 4, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); whir(false, 0); };
  }, [silo]);

  const tap = (e: PointerEvent) => {
    const { mines } = game;
    if (!mines || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    const on = silo.pick(mines, e.clientX, e.clientY);
    if (!on) return;
    if ('hole' in on) { mines.place(on.hole); return; }
    const had = mines.dropped.length;
    mines.fumble(on.steel);
    if (mines.dropped.length > had) missed.current = { x: e.clientX, y: e.clientY, n: mines.dropped.length };
  };

  const run = kept.current = game.mines ?? kept.current; // stays up while the view fades
  const words = WORDS[run?.what ?? 'mines'], r = run?.result, said = run?.ended ? tallyOf(run.result) : null, fell = run?.dropped.at(-1);
  const oops = !!run && !!fell && run.time - fell.time < SHOWN, m = missed.current;
  const hint = !run || run.shutAt < Infinity ? '' : r!.dropped ? `${r!.dropped} loose on the floor. ${words.mind}` : 'Tap the empty holes as they come by.';
  return (
    <div className="bench mines" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label={words.title} onPointerDown={tap}>
      <div className="glass" aria-hidden="true" />
      {oops && m && !said && <span key={m.n} className="call bad" aria-hidden="true" style={{ left: `${Math.max(56, Math.min(innerWidth - 56, m.x))}px`, top: `${m.y - 60}px` }}>Dropped it!</span>}
      <div className="top" ref={top}>
        <strong>{words.title}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <strong>{r?.placed ?? 0}<small> of {r?.total ?? 0} mines</small></strong>
        <span className={r?.dropped ? 'oops' : ''}>{hint}</span>
      </div>
      {said && <div className={`verdict${r!.seconds === null ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
