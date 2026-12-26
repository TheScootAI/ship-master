import { useEffect, useRef, type PointerEvent } from 'react';
import type { CartRun } from '../game/cart';
import type { Game } from '../game/game';
import type { Bay } from '../scene/bay';
import type { Hall } from '../scene/hall';
import { verdictOf } from './loading';
import { rumble } from './sound';

const GAIN = 1.3; // the cart moves further than the thumb, so you never run out of screen

interface Props { game: Game; hall: Hall; bay: Bay; paused: boolean; onPause: () => void }

/** Wheeling a backpack to its pod: slide to steer, then answer the computer. */
export function CartView({ game, hall, bay, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLSpanElement>(null);
  const dark = useRef<HTMLDivElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  Object.assign(window, { cart: game.cart, hall }); // for tests/browser.mjs, which has to see what is coming
  const finger = useRef<{ id: number; x: number; hand: number } | null>(null);

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), run: CartRun | null = null;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: g, paused: p } = live.current;
      if (g.cart) run = g.cart; else finger.current = null;
      rumble(!!g.cart?.rolling && !p, g.cart ? g.cart.speed / g.cart.top : 0);
      shown = Math.max(0, Math.min(1, shown + dt * (g.cart && (still || g.cart.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      const left = run.secondsLeft;
      bar.current!.style.transform = `scaleX(${left / run.seconds})`;
      clock.current!.textContent = left.toFixed(1);
      dark.current!.style.opacity = String(run.dark);
      el.classList.toggle('sent', run.phase === 'pod');
      el.classList.toggle('hurry', left < 3 && run.phase !== 'pod');
      const text = run.phase === 'pod' ? '' : run.atPod ? 'Support weapons get to skip this part.' : run.y < 9 ? 'Slide to steer. Swerve too hard and the pile tips.' : `${Math.max(0, Math.ceil(run.length - run.y))} m to the pod`;
      if (hint.current!.textContent !== text) hint.current!.textContent = text;
    };
    raf = requestAnimationFrame(frame);
    // Both pictures are framed to fit between the readouts, wherever this phone puts them.
    const measure = () => { if (live.current.game.cart) bay.clear = hall.clear = { top: top.current!.getBoundingClientRect().bottom + 6, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 6 }; else hall.clear = { top: top.current!.getBoundingClientRect().bottom + 6, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 6 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); rumble(false, 0); };
  }, [hall, bay]);

  const start = (e: PointerEvent<HTMLDivElement>) => {
    const run = game.cart;
    if (!run || run.atPod || paused || e.button !== 0 || finger.current || (e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, hand: run.x };
  };
  const move = (e: PointerEvent) => {
    const run = game.cart, f = finger.current;
    if (!run || run.atPod || paused) return;
    if (e.pointerType === 'mouse') run.steer(hall.laneAt(e.clientX));
    else if (f?.id === e.pointerId) {
      const to = f.hand + (e.clientX - f.x) * hall.metersPerPixel * GAIN;
      run.steer(to);
      if (run.hand !== to) { f.hand = run.hand; f.x = e.clientX; } // past the wall: turning back works at once
    }
  };
  const end = (e: PointerEvent) => { if (finger.current?.id === e.pointerId) finger.current = null; };

  const run = game.cart, r = run?.result ?? (game.lastLoad?.cargo === 'supplypack' ? game.lastLoad : null), said = r && (run ? run.ended : true) ? verdictOf(r) : null, q = run?.question;
  const yes = q && <button key="yes" type="button" data-yes className={run!.level === 'veteran' ? '' : 'main'} onClick={() => run!.answer(true)}>{q.yes}</button>, no = q && <button key="no" type="button" onClick={() => run!.answer(false)}>{q.no}</button>;
  return (
    <div className="bench cart" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Wheel the backpack to its pod"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className="dark" ref={dark} aria-hidden="true" />
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{run?.atPod ? 'Confirm launch' : 'Get it to the pod'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <strong>{r ? r.total - r.missing.length : 0}<small> of {r?.total ?? 0} {run?.atPod ? 'in' : 'on the cart'}</small></strong>
        <span ref={hint} />
      </div>
      {q && (
        <div key={`${run!.asked}.${run!.askedAt}`} className="ask" role="alertdialog" aria-label={q.title}>
          <p className="bar"><b>Launch control</b><span>{run!.asked + 1} of {run!.questions.length}</span></p>
          <h2>{q.title}</h2><p>{q.line}</p>
          <div>{q.flip ? [yes, no] : [no, yes]}</div>
        </div>
      )}
      {said && <div className="verdict" role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
