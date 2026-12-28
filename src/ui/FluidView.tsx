import { useEffect, useRef, type PointerEvent } from 'react';
import { LOADS, NOZZLE, ORANGE, RED, RING, type FluidRun } from '../game/fluid';
import type { Game } from '../game/game';
import type { Lab } from '../scene/lab';
import { showClock } from './clock';
import { tallyOf } from './fluid';
import { brood } from './sound';

interface Props { game: Game; lab: Lab; paused: boolean; onPause: () => void }

/** What to do about it, in a few words, and whether it is bad news. */
function advice(run: FluidRun): [string, boolean] {
  const { time: t, shock, drop, hand } = run, pop = run.pops.at(-1), lost = run.things.reduce((a, q) => Math.max(a, q.goneAt ?? -9), -9);
  if (run.done) return ['', false];
  if (pop && t < pop.at + 0.8) return ['Boom.', true];
  if (pop && t < pop.at + 2.3) return [['That is the assistant, back again.', 'The assistant is on the ceiling now.', 'The assistant is in the wall now.', 'The assistant is in the floor now.'][pop.to], true];
  if (drop && shock && t < shock.hitsAt) return [shock.kind === 'guns' ? 'The guns will fire! Hold still!' : 'He has to sneeze! Hold still!', true];
  if (!drop) return Math.hypot(hand.x - NOZZLE.x, hand.y - NOZZLE.y) > 0.17 ? ['Back to the barrel for the next drop.', false] : [run.loads.length ? 'Here comes the next one.' : 'Wait for the drop.', false];
  if (run.color === 2) return ['Stop! It is about to blow!', true];
  if (run.pouring) return ['Going in. Hold it there.', false];
  if (t < lost + 1.4) return ['Whatever it touches is gone!', true];
  if (run.color === 1) return ['It is getting angry. Hold still.', true];
  return [run.loads.length ? 'Gently.' : 'Drag it to the ring. Slowly.', false];
}

/** The lab's monitor, filling the screen. A finger anywhere on it takes the tongs along. */
export function FluidView({ game, lab, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const mood = useRef<HTMLElement>(null);
  const drops = useRef<HTMLSpanElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const ghost = useRef<HTMLSpanElement>(null);
  const helped = useRef(false); // somebody has dragged, so nobody needs to be shown
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<FluidRun | null>(null);
  const finger = useRef<{ id: number; x: number; y: number } | null>(null);
  Object.assign(window, { warping: { fluid: game.fluid, lab } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { fluid }, paused: p } = live.current;
      brood(!!fluid && !p && !fluid.done && fluid.time > 0.4, fluid?.drop ? fluid.anger : -1, !!fluid?.pouring);
      shown = Math.max(0, Math.min(1, shown + dt * (fluid && (still || fluid.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!fluid || shown === 0) return;
      showClock(el, bar.current!, clock.current!, fluid.secondsLeft, fluid.seconds, 5);
      mood.current!.style.left = `${100 * Math.min(1, fluid.anger)}%`;
      const [words, bad] = advice(fluid), { classList } = el;
      if (hint.current!.textContent !== words) hint.current!.textContent = words;
      hint.current!.classList.toggle('oops', bad);
      const g = ghost.current!, show = !!fluid.drop && !helped.current && !fluid.loads.length;
      const back = fluid.open && !fluid.drop && Math.hypot(fluid.hand.x - NOZZLE.x, fluid.hand.y - NOZZLE.y) > 0.17; // where the next one is
      g.classList.toggle('on', show || back); g.classList.toggle('back', back);
      if (back) { const p = lab.toPage(NOZZLE); g.style.translate = `${p.x}px ${p.y}px`; g.style.opacity = '1'; }
      if (show) { const k = still ? 0.5 : Math.max(0, Math.min(1, ((now / 2600) % 1) * 1.5 - 0.2)), e = k * k * (3 - 2 * k), { drop: d } = fluid, p = lab.toPage({ x: d!.x + (RING.x - d!.x) * e, y: d!.y + (RING.y - d!.y) * e }); g.style.translate = `${p.x}px ${p.y}px`; g.style.opacity = String(still ? 1 : Math.min(1, ((now / 2600) % 1) * 8, (1 - ((now / 2600) % 1)) * 6)); }
      classList.toggle('angry', !!fluid.drop && fluid.color === 1); classList.toggle('furious', !!fluid.drop && fluid.color === 2); classList.toggle('holding', !!fluid.drop); classList.toggle('parked', fluid.done);
      [...drops.current!.children].forEach((o, i) => { o.classList.toggle('in', i < fluid.loads.length); o.classList.toggle('now', i === fluid.loads.length && fluid.pouring); });
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { lab.clear = { top: top.current!.getBoundingClientRect().bottom + 4, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); brood(false, -1, false); };
  }, [lab]);

  const down = (e: PointerEvent) => {
    if (!game.fluid || paused || finger.current || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    root.current!.setPointerCapture(e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  // The tongs go as far as the finger does, wherever the finger is, so that the hand is never in front of the drop.
  const move = (e: PointerEvent) => {
    const f = finger.current;
    if (!f || f.id !== e.pointerId || !game.fluid || paused) return;
    game.fluid.drag((e.clientX - f.x) * lab.meters, -(e.clientY - f.y) * lab.meters);
    f.x = e.clientX; f.y = e.clientY;
    if (game.fluid.drop) helped.current = true;
  };
  const up = (e: PointerEvent) => { if (finger.current?.id === e.pointerId) finger.current = null; };

  const run = kept.current = game.fluid ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench warping" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Carry the dark fluid to the Warp Pack without shaking it. Arrow keys move the tongs." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="glass" aria-hidden="true" />
      <span className="ghost" ref={ghost} aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Pack away' : 'Fill the Warp Pack'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="mood" aria-hidden="true" style={{ '--orange': `${ORANGE * 100}%`, '--red': `${RED * 100}%` } as React.CSSProperties}><small>Calm</small><small>Angry</small><small>Boom</small><i ref={mood} /></span>
        <span className="drops" ref={drops} aria-label="Drops in the pack">{Array.from({ length: LOADS }, (_, i) => <i key={i} />)}</span>
      </div>
      {said && <div className={`verdict${run!.loads.length < 2 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
