import { useEffect, useRef, type PointerEvent } from 'react';
import { DrillRun, type Target } from '../game/drill';
import type { Game } from '../game/game';
import type { Range } from '../scene/range';
import { callOn, gradeOf } from './drill';

const SHOWN = 1.1; // seconds a word stays over a plate

interface Props { game: Game; range: Range; paused: boolean; onPause: () => void }

/** The firing range's monitor, filling the screen. Tap a plate and the sentry shoots it, and remembers. */
export function DrillView({ game, range, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const eye = useRef<HTMLDivElement>(null);
  const advice = useRef<HTMLSpanElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<DrillRun | null>(null);
  Object.assign(window, { gallery: { drill: game.drill, range } }); // for tests/browser.mjs, which has to find the plates

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { drill } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (drill && (still || drill.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!drill || shown === 0) return;
      bar.current!.style.transform = `scaleX(${drill.left})`;
      el.classList.toggle('open', drill.waits); // nothing to count down
      el.classList.toggle('hurry', drill.left > 0 && drill.left < 0.35);
      const at = drill.eye && range.box(drill, drill.eye);
      eye.current!.style.opacity = at ? '1' : '0';
      if (at) Object.assign(eye.current!.style, { transform: `translate(${at.left}px, ${at.top}px)`, width: `${at.right - at.left}px`, height: `${at.bottom - at.top}px` });
    };
    raf = requestAnimationFrame(frame);
    // The range is framed to fit between the readouts, wherever this phone puts them.
    const measure = () => { range.clear = { top: top.current!.getBoundingClientRect().bottom + 2, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [range]);

  const shoot = (e: PointerEvent) => {
    const { drill } = game;
    if (!drill || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    if (!drill.teaching) { // too late to teach it: the line that says so answers the tap
      if (!drill.ended) advice.current?.animate([0, 0.6].map((offset) => ({ offset, color: '#14120c', background: '#ffd24a', boxShadow: '0 0 0 6px #ffd24a', textShadow: 'none' })), 700);
      return;
    }
    const target = range.pick(drill, e.clientX, e.clientY);
    if (!target) range.missAt(e.clientX, e.clientY);
    drill.shoot(target);
  };

  const run = kept.current = game.drill ?? kept.current; // stays up while the view fades
  const r = run?.result, said = run?.ended ? gradeOf(run.result) : null, t = run?.time ?? 0;
  const solo = !!run && !run.teaching;
  const calls: { t: Target; what: 'shot' | 'missed' | 'wonder'; alone: boolean }[] = [];
  if (run && game.drill) for (const q of run.targets) {
    const { alone } = q, turn = alone ? run.solo.find((s) => s.target === q) : null;
    if (q.shotAt !== null && t - q.shotAt < (alone && !q.diver ? 0.6 : SHOWN)) calls.push({ t: q, what: 'shot', alone });
    else if (turn?.does === 'wonder' && t >= turn.at && t - turn.at < SHOWN) calls.push({ t: q, what: 'wonder', alone });
    else if (!q.diver && q.shotAt === null && t > q.downAt && t - q.downAt < SHOWN && !run.up.includes(q)) calls.push({ t: q, what: 'missed', alone });
  }
  const tags = solo && run && t < run.endAt ? run.targets.filter((q) => q.diver && q.alone) : [];
  const spot = (q: Target, up: number) => { const at = range.labelAt(run!, q); return { left: `${Math.max(56, Math.min(innerWidth - 56, at.x))}px`, top: `${Math.max(range.clear.top + 4, at.y - up)}px` }; };
  const hint = !run || run.ended ? '' : solo ? 'Hands off. It shoots by itself now.' : r!.grudges.length ? `It wants to shoot ${r!.grudges.at(-1)} now.` : 'Tap the bots. Leave the divers.';
  return (
    <div className={`bench drill${solo ? ' solo' : ''}`} ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Teach the sentry" onPointerDown={shoot}>
      <div className="glass" aria-hidden="true" />
      <div className="eye" ref={eye} aria-hidden="true" />
      <div aria-hidden="true">
        {tags.map((q) => { const n = run!.squad.indexOf(q.diver!); return <span key={`t${q.id}`} className={`tag p${n + 1}${q.shotAt !== null ? ' lost' : ''}`} style={spot(q, 24)}>{q.diver![0]}{n + 1}</span>; })}
        {calls.map(({ t: q, what, alone }) => { const c = callOn(q, what, alone); return <span key={`${q.id}${what}`} className={`call ${c.tone}`} style={spot(q, alone && q.diver ? 50 : 26)}>{c.text}</span>; })}
      </div>
      <div className="top" ref={top}>
        <strong>Teach the sentry</strong>
        <span className="clock">{solo ? <b>On its own</b> : <>Round <b>{Math.max(1, run?.wave ?? 1)}</b> of {run?.waves ?? 0}</>}</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <strong>{r?.taught ?? 0}<small> of {r?.total ?? 0} bots</small></strong>
        <span ref={advice} className={r?.grudges.length && !solo ? 'oops' : ''}>{hint}</span>
      </div>
      {said && <div className={`verdict${r!.grudges.length ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
