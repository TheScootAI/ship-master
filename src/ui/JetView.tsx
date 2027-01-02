import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { OPENS, type JetRun } from '../game/jet';
import type { TestDeck } from '../scene/testdeck';
import { showClock } from './clock';
import { tallyOf } from './jet';
import { thrust } from './sound';

/** What to do, in a few words, and whether it is bad news. */
function advice(run: JetRun): [string, boolean] {
  const t = run.time;
  if (!run.open) return [run.late && run.ending < 0.6 ? 'No more time. It goes alone!' : '', run.late];
  if (run.stage < 2 && t < run.bumpAt + 1.1) return [run.gates.some((g) => g.brokeAt > t - 1.1 && g.brokeAt <= t) ? 'Well, that is one way.' : 'Fly between them!', true];
  if (run.wentAt === Infinity) return ['Hold to fly. Let go to drop.', false];
  if (run.stage === 0) return [t < run.wentAt + 4 ? 'Hold to fly. Let go to drop.' : '', false];
  if (run.stage === 1) return t < run.lostAt + 1.3 ? ['Something fell off!', true] : [t < run.lostAt + 6 ? 'Short bursts now!' : '', false];
  if (t < run.deadAt + 1.5) return ['That was the rest of it!', true];
  if (run.swims) return ['Wet paint!', true];
  if (run.hops < 4 || run.falls && t < run.splashAt + 5) return ['Hold to hop. Let go on green.', false];
  return ['', false];
}

interface Props { game: Game; room: TestDeck; paused: boolean; onPause: () => void }

/** The monitor on the test deck, filling the screen. One thumb, anywhere: down, and it burns. */
export function JetView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null), clock = useRef<HTMLElement>(null), hint = useRef<HTMLParagraphElement>(null);
  const tank = useRef<HTMLElement>(null), what = useRef<HTMLElement>(null), count = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<JetRun | null>(null), finger = useRef<number | null>(null);
  Object.assign(window, { jets: { jet: game.jet, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { jet }, paused: waits } = live.current;
      thrust(jet && !waits && jet.burning ? [1, 0.75, 0.6][jet.stage] : 0);
      shown = Math.max(0, Math.min(1, shown + dt * (jet && (still || jet.time > OPENS * 0.5) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!jet || shown === 0) { if (!jet) finger.current = null; return; }
      showClock(el, bar.current!, clock.current!, jet.secondsLeft, jet.seconds, 6);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      tank.current!.style.transform = `scaleX(${jet.stage ? jet.charge : 1})`;
      el.classList.toggle('dry', jet.stage > 0 && jet.charge < 0.25);
      put(what.current!, jet.stage < 2 ? 'Bumps' : 'In the paint'); put(count.current!, String(jet.stage < 2 ? jet.bumps : jet.falls));
      el.classList.toggle('parked', jet.ending > 0.2);
      const [words, bad] = advice(jet);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom + 30 /* what they say goes here */, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { thrust(0); cancelAnimationFrame(raf); ro.disconnect(); };
  }, [room]);

  const press = (e: PointerEvent) => {
    if (!game.jet || paused || e.button !== 0 || (e.target as Element).closest('button') || finger.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = e.pointerId; game.jet.hold(true);
  };
  const lift = (e: PointerEvent) => { if (finger.current !== e.pointerId) return; finger.current = null; game.jet?.hold(false); };

  const run = kept.current = game.jet ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench jetting" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Test the pack. Hold to burn, let go to drop, and get to the box at the end of the hangar. The space bar works too." onPointerDown={press} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Jump Pack away' : run && run.stage > 1 ? 'Reach the box' : 'Test the jet pack'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge sick"><small>Burn left</small><span><em ref={tank} /></span></span>
        <span className="gauge"><small ref={what}>Bumps</small><b ref={count}>0</b></span>
      </div>
      {said && <div className={`verdict${run!.home ? '' : ' bad'}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
