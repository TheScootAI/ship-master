import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { COURSES, FUSE, type StackRun } from '../game/stack';
import type { Yard } from '../scene/yard';
import { showClock } from './clock';
import { tallyOf } from './stack';

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: StackRun): [string, boolean] {
  const { time: t } = run, last = run.courses.at(-1), lost = run.rubble.at(-1);
  if (run.phase === 'test') return t < run.testAt + 0.35 ? [run.launcher?.stands ? 'Now test it.' : 'Out of time. Test it.', false] : t < run.testAt + FUSE ? ['Grenade!', true] : ['', false];
  if (t < 1.2) return ['', false];
  if (lost && lost.whole && t < lost.at + 1.1) return ['Missed the wall!', true];
  if (last && t < last.at + 0.9) return last.perfect ? [run.row > 1 && last.to - last.from < 3 ? 'Perfect again! Half a brick more.' : 'Perfect!', false] : ['Too far over. The rest broke off.', true];
  if (run.phase === 'launcher') return ['Now the launcher, on top.', false];
  return [run.courses.length < 2 ? 'Tap to drop the bricks.' : '', false];
}

interface Props { game: Game; yard: Yard; paused: boolean; onPause: () => void }

/** The monitor in the yard, filling the screen. A tap anywhere lets go of what the crane holds. */
export function StackView({ game, yard, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const high = useRef<HTMLElement>(null);
  const perfect = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<StackRun | null>(null);
  Object.assign(window, { mason: { stack: game.stack, yard } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { stack } } = live.current;
      shown = Math.max(0, Math.min(1, shown + dt * (stack && (still || stack.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!stack || shown === 0) return;
      showClock(el, bar.current!, clock.current!, stack.secondsLeft, stack.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(high.current!, String(stack.courses.length)); put(perfect.current!, String(stack.perfect));
      el.classList.toggle('parked', stack.phase === 'test' && stack.time > stack.testAt + FUSE);
      el.classList.toggle('testing', stack.phase === 'test');
      const [words, bad] = advice(stack);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { yard.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [yard]);

  const press = (e: PointerEvent) => {
    if (!game.stack || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    game.stack.drop();
  };

  const run = kept.current = game.stack ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench stacking" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Build the wall. Enter drops the bricks." onPointerDown={press}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{run?.phase === 'test' ? 'Test the wall' : 'Build the wall'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Courses</small><b><i ref={high}>0</i> of {COURSES}</b></span>
        <span className="gauge"><small>Perfect</small><b><i ref={perfect}>0</i></b></span>
      </div>
      {said && <div className={`verdict${run!.result.saved < 4 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
