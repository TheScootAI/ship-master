import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { LOW, NOSES, OPENS, type WashRun } from '../game/wash';
import type { WashBay } from '../scene/washbay';
import { showClock } from './clock';
import { hoverpack } from './sound';
import { follow } from './touches';
import { tallyOf } from './wash';

/** The pad goes this far above the finger, in meters, or the thumb would be in front of it. */
const ABOVE = 0.55;

/** What to do about it, in a few words, and whether it is bad news. */
export function advice(run: WashRun): [string, boolean] {
  const { time: t, visit, panes, total } = run;
  if (run.since > 0) return ['', false];
  if (run.wanted) return ['They need one! Land on the ring', false];
  if (run.doneAt < Infinity) return run.late ? ['Time is up!', true] : ['All clean!', false];
  if (t < OPENS) return ['Wash the windows', false];
  if (run.fellAt !== null || run.satAt !== null) return ['The tank was empty!', true];
  if (run.flying && run.fuel < LOW) return ['Low tank! Let go to land', true];
  if (run.resting) return ['Empty! Wait until it is full', true];
  if (!run.flying && run.fuel < 0.98) return ['The tank fills up down here', false];
  if (visit && t > visit.at + NOSES.on && t < visit.at + NOSES.off) return ['Eagle-1! They all want to see', false];
  if (visit && visit.printed) return ['Nose prints! Wash them again', true];
  if (!run.held) return ['Hold your finger on the dirt', false];
  return total - panes === 1 ? ['One pane to go', false] : ['Wash every pane', false];
}

interface Props { game: Game; bay: WashBay; paused: boolean; onPause: () => void }

/** The windows of the hangar bay, filling the screen. The pad goes where the finger is. */
export function WashView({ game, bay, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const clean = useRef<HTMLElement>(null);
  const tank = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<WashRun | null>(null);
  const finger = useRef<{ id: number; x: number; y: number } | null>(null);
  Object.assign(window, { washing: { wash: game.wash, bay } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { wash }, paused: p } = live.current;
      shown = Math.max(0, Math.min(1, shown + dt * (wash && (still || wash.time > 0.5) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      hoverpack(!!wash && !p, wash ? (wash.since > 0 ? wash.loose : wash.flying && wash.fellAt === null ? 0.6 + 0.1 * wash.speed.y : 0) : 0, wash?.scrubbing ?? 0, !!wash && wash.open && wash.fuel < LOW);
      if (!wash) finger.current = null;
      if (!wash || shown === 0) return;
      const f = finger.current; if (f && !p) { const at = bay.toGlass(f.x, f.y); wash.aim({ x: at.x, y: at.y + ABOVE }); } // once a frame: the camera moves too
      showClock(el, bar.current!, clock.current!, wash.secondsLeft, wash.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(clean.current!, String(wash.panes));
      tank.current!.style.transform = `scaleX(${wash.fuel})`;
      el.classList.toggle('low', wash.open && wash.fuel < LOW);
      el.classList.toggle('parked', wash.since > 0);
      const [words, bad] = advice(wash);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { bay.clear = { top: top.current!.getBoundingClientRect().bottom + 4, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); hoverpack(false, 0, 0, false); };
  }, [bay]);

  const press = (e: PointerEvent) => {
    if (!game.wash || paused || e.button !== 0 || (e.target as Element).closest('button') || finger.current) return;
    e.preventDefault(); follow(e.currentTarget, e.pointerId); finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent) => { const f = finger.current; if (f?.id === e.pointerId) { f.x = e.clientX; f.y = e.clientY; } };
  const lift = (e: PointerEvent) => { if (finger.current?.id !== e.pointerId) return; finger.current = null; game.wash?.aim(null); };

  const run = kept.current = game.wash ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench washing" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Wash the windows of the hangar bay with a hover pack on your back. The arrow keys fly, and without them you land and the tank fills up." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Hover Pack away' : 'Wash the windows'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Clean panes</small><b><i ref={clean}>0</i> of {run?.total ?? 0}</b></span>
        <span className="gauge tank"><small>Fuel</small><span><em ref={tank} /></span></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
