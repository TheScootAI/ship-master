import { useEffect, useRef, type PointerEvent } from 'react';
import type { CloneRun } from '../game/clone';
import type { Game } from '../game/game';
import type { Vat } from '../scene/vat';
import { HIDDEN, fateOf, helpFor, nameOf, wakingOf } from './clone';

interface Props { game: Game; vat: Vat; paused: boolean; onPause: () => void }

/** The clone room's monitor, filling the screen. Rings turn under your thumb, and one button makes a memory go away. */
export function CloneView({ game, vat, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLSpanElement>(null);
  const live = useRef(game);
  live.current = game;
  const kept = useRef<CloneRun | null>(null);
  /** The finger on a ring, and which way it was from the middle of the port. */
  const drag = useRef<{ id: number; angle: number } | null>(null);
  Object.assign(window, { cloneroom: { clone: game.clone, vat } }); // for tests/browser.mjs, which has to find the rings

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), run: CloneRun | null = null;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000), { clone } = live.current;
      last = now;
      run = clone ?? run;
      if (!clone) drag.current = null;
      shown = Math.max(0, Math.min(1, shown + dt * (clone && (still || clone.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      const left = run.secondsLeft, timed = run.seconds < Infinity;
      if (timed) { bar.current!.style.transform = `scaleX(${left / run.seconds})`; clock.current!.textContent = left.toFixed(1); }
      el.classList.toggle('untimed', !timed);
      el.classList.toggle('hurry', timed && left < 5 && !run.ended);
      el.classList.toggle('open', run.open);
      const text = helpFor(run);
      if (hint.current!.textContent !== text) hint.current!.textContent = text;
    };
    raf = requestAnimationFrame(frame);
    // The port is framed to fit between the readouts, wherever this phone puts them.
    const measure = () => { vat.clear = { top: top.current!.getBoundingClientRect().bottom + 2, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 2 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [vat]);

  const angleAt = (x: number, y: number) => { const c = vat.toPage(); return Math.atan2(y - c.y, x - c.x); };
  const start = (e: PointerEvent<HTMLDivElement>) => {
    const run = game.clone;
    if (!run || paused || drag.current || e.button !== 0 || (e.target as Element).closest('button')) return;
    const ring = run.twisting ? 0 : vat.pick(run, e.clientX, e.clientY);
    if (ring === null || !run.grab(ring)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, angle: angleAt(e.clientX, e.clientY) };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current, run = game.clone;
    if (!d || d.id !== e.pointerId || !run || paused) return;
    const now = angleAt(e.clientX, e.clientY), by = now - d.angle;
    d.angle = now;
    run.turn(by - Math.PI * 2 * Math.round(by / (Math.PI * 2)));
  };
  const end = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    game.clone?.release();
  };

  const run = kept.current = game.clone ?? kept.current, m = run?.memory, said = run && run.unplugged > 0 ? wakingOf(run.result) : null; // stays up while the view fades
  const fate = m && m.fate !== 'waiting' && m.fate !== 'lost' ? fateOf(m) : null;
  return (
    <div className={`bench clone${said ? ' woken' : ''}`} ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Load the memories"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>Wake up {run?.fallen}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="recall" role="status">
          {m && !run!.ended && <><b key={run!.at} className={fate ? '' : 'classified'}>{[...nameOf(m)].map((c, i) => (c === HIDDEN ? <s key={i} /> : c))}</b><i className={fate?.bad ? 'oops' : ''}>{fate?.word ?? ''}</i></>}
        </p>
        <ol className="mind" aria-label="Memories">{run?.memories.map((q, i) => <li key={i} className={q.fate === 'waiting' || q.fate === 'lost' ? (i === run.at && !run.ended ? 'now' : q.fate) : `${q.fate}${fateOf(q).bad ? ' bad' : ''}`} />)}</ol>
        <span ref={hint} />
        <button type="button" className="forget" disabled={!m || !!fate || run!.ended} onClick={() => { if (!paused) game.clone?.forget(); }}>Forget it</button>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
