import { useEffect, useRef, type PointerEvent } from 'react';
import { OPENS, SWITCHES, type DodgeRun } from '../game/dodge';
import type { Game } from '../game/game';
import type { TestBay } from '../scene/testbay';
import { showClock } from './clock';
import { tallyOf } from './dodge';
import { follow } from './touches';

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: DodgeRun): [string, boolean] {
  const { time: t, phase, switches, level } = run, how = 'Hold to duck, let go to go on.';
  if (phase === 'done') return run.late ? (run.leaving < 0 ? ['Out of time! Pull the plug!', true] : ['', false]) : [t - run.doneAt < run.ends.bonks ? 'It is off!' : '', false];
  if (t < OPENS) return ['Get to the off switch!', false];
  if (phase === 'wrong') return [switches === 1 ? 'That was the lights.' : 'That was reverse.', true];
  if (phase === 'ride') return ['That was not a duck.', true];
  if (t - run.groansAt < 0.8) return ['It is up to something!', true];
  // Only until somebody has understood it. After that it is their own eyes.
  if (run.inside && (level === 'recruit' || (level === 'standard' && !switches))) {
    if (run.above || run.eta < 0.55) return run.held ? ['Stay down!', false] : ['Hold to duck!', true];
    if (run.held) return ['Let go!', false];
  }
  return [run.held && run.eta > 1.2 ? 'Let go!' : how, false];
}

interface Props { game: Game; room: TestBay; paused: boolean; onPause: () => void }

/** The Autocannon Sentry that will not stop turning, filling the screen. A finger anywhere makes him duck for as long as it is there. */
export function DodgeView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const values = useRef<(HTMLElement | null)[]>([]);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<DodgeRun | null>(null);
  const finger = useRef<number | null>(null);
  Object.assign(window, { dodges: { dodge: game.dodge, room } }); // for tests/browser.mjs

  useEffect(() => { if (paused) { finger.current = null; game.dodge?.hold(false); } }, [paused, game]);
  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { dodge } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (dodge && (still || dodge.time > 0.4) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!dodge || shown === 0) return;
      showClock(el, bar.current!, clock.current!, dodge.secondsLeft, dodge.seconds, 6);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(values.current[0]!, `${Math.min(SWITCHES, dodge.switches + +(dodge.phase !== 'done'))} of ${SWITCHES}`);
      put(values.current[1]!, String(dodge.hits));
      el.classList.toggle('parked', dodge.phase === 'done' && dodge.leaving > 0);
      const [words, bad] = advice(dodge);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [room]);

  const press = (e: PointerEvent) => {
    if (!game.dodge || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault(); follow(e.currentTarget, e.pointerId); finger.current = e.pointerId; game.dodge.hold(true);
  };
  const lift = (e: PointerEvent) => { if (finger.current === e.pointerId) { finger.current = null; game.dodge?.hold(false); } };

  const run = kept.current = game.dodge ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench dodging" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="An autocannon that will not stop turning. Hold the space bar to duck under its barrel, and let go to walk on and work the switch." onPointerDown={press} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Sentry away' : 'Switch it off'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        {['Switch', 'Hits'].map((name, i) => <span className="gauge" key={name}><small>{name}</small><b><i ref={(e) => { values.current[i] = e; }} /></b></span>)}
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
