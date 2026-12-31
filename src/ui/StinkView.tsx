import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { FLOOR, type StinkRun } from '../game/stink';
import type { Den } from '../scene/den';
import { showClock } from './clock';
import { suction } from './sound';
import { tallyOf } from './stink';

const TAP = { seconds: 0.25, far: 9 }; // a finger that is up again this soon, and hardly moved

interface Props { game: Game; den: Den; paused: boolean; onPause: () => void }

/** What to do about it, in a few words, and whether it is bad news. */
function advice(run: StinkRun): [string, boolean] {
  const { time: t, ram, big } = run, full: [string, boolean] | null = run.swappable ? ['Full! Tap the canister!', false] : null, live = run.live.filter((p) => t >= p.swellsAt), blowing = live.find((p) => t >= p.blowsAt), swelling = live.find((p) => t < p.blowsAt);
  if (run.phase === 'done') return ['', false];
  if (run.phase === 'seal') return [run.lidOn ? 'Tap to screw it shut!' : 'Lid on! Quick!', false];
  if (run.dazed) return ['He got the hood.', true];
  if (run.fans) return ['Fans on. Nobody can see a thing.', true];
  if (ram && ram.hit === null) return run.hood.y > FLOOR - 0.12 ? ['He is angry! Hood down!', true] : ['Stay down.', false];
  if (full) return full;
  if (big) return t < big.blowsAt ? ['Here comes the big one!', true] : run.near(big.sac) > 0.5 ? ['Stay on it! Stay on it!', false] : ['Follow his rear end!', true];
  if (blowing) return run.near(blowing.sac) > 0.6 ? ['Got it!', false] : ['It is getting out!', true];
  if (swelling) return run.near(swelling.sac) > 0.6 ? ['Hold it there.', false] : ['Get the hood over it!', false];
  return run.puffs.length ? ['Watch for the next one.', false] : ['Drag the hood to the sac that glows.', false];
}

/** The gas room's monitor, filling the screen. A finger anywhere on it pulls the hood along. */
export function StinkView({ game, den, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const levels = useRef<HTMLSpanElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const lasts = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<StinkRun | null>(null);
  const finger = useRef<{ id: number; x: number; y: number; from: number; far: number } | null>(null);
  Object.assign(window, { stinky: { stink: game.stink, den } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { stink }, paused: p } = live.current;
      suction(!!stink && !p && stink.open && stink.phase !== 'seal', stink?.drawing ?? 0, stink?.haze ?? 0);
      shown = Math.max(0, Math.min(1, shown + dt * (stink && (still || stink.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!stink || shown === 0) return;
      showClock(el, bar.current!, clock.current!, stink.secondsLeft, stink.seconds, 4);
      [...levels.current!.children].forEach((e, i) => { (e.firstChild as HTMLElement).style.transform = `scaleX(${stink.cans[i] ?? 0})`; e.classList.toggle('now', stink.cans.length > 1 && i === stink.can); });
      lasts.current!.textContent = String(Math.round(stink.fill * stink.lasts));
      const tap = stink.swappable, spot = tap ? den.canOnPage : null;
      if (spot) next.current!.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
      next.current!.classList.toggle('on', tap);
      const [words, bad] = advice(stink);
      if (hint.current!.textContent !== words) hint.current!.textContent = words;
      hint.current!.classList.toggle('oops', bad);
      el.classList.toggle('sealing', stink.lidOn);
      el.classList.toggle('drawing', stink.drawing > 0.3);
      el.classList.toggle('parked', stink.phase === 'done');
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { den.clear = { top: top.current!.getBoundingClientRect().bottom + 4, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); suction(false, 0, 0); };
  }, [den]);

  // Any finger may do this one, while another holds the hood.
  const swap = (e: PointerEvent) => { e.preventDefault(); e.stopPropagation(); if (!paused && e.button === 0) game.stink?.swap(); };
  const down = (e: PointerEvent) => {
    const { stink } = game;
    if (!stink || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    if (stink.phase === 'seal') return stink.twist();
    if (finger.current) return;
    root.current!.setPointerCapture(e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: e.timeStamp, far: 0 };
  };
  // The hood goes as far as the finger does, wherever the finger is, so that the hand is never in front of it.
  const move = (e: PointerEvent) => {
    const f = finger.current, { stink } = game;
    if (!f || f.id !== e.pointerId || !stink || paused) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY; f.far += Math.hypot(dx, dy);
    stink.drag(dx * den.meters, -dy * den.meters);
  };
  const up = (e: PointerEvent) => {
    const f = finger.current;
    if (f?.id !== e.pointerId) return;
    finger.current = null;
    if (e.type === 'pointerup' && !paused && f.far < TAP.far && e.timeStamp - f.from < TAP.seconds * 1000) game.stink?.moveTo(den.toRoom(e.clientX, e.clientY)); // or it goes where you point
  };

  const run = kept.current = game.stink ?? kept.current; // stays up while the view fades
  const cans = run?.into === 'canisters';
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench stinking" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Catch the charger's gas with the hood. Arrow keys move it, and Enter brings the next canister and screws the lid on." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? cans ? 'Sterilizer away' : 'Gas away' : cans ? 'Fill four canisters' : 'Fill the gas shell'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="brews" aria-hidden="true" ref={levels}>{Array.from({ length: run?.cans.length ?? 1 }, (_, i) => <span className="brew" key={i}><i /></span>)}</span>
        <span className="worth"><b ref={lasts}>0</b><small> of {run?.lasts ?? 15} s of gas</small></span>
      </div>
      <button type="button" className="next-can" ref={next} tabIndex={-1} aria-label="Next canister" onPointerDown={swap}><b>Tap</b></button>
      {said && <div className={`verdict${run!.fill < 0.6 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
