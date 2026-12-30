import { useEffect, useRef, type PointerEvent } from 'react';
import { MOUTH, type FeedRun } from '../game/feed';
import type { Game } from '../game/game';
import type { Depot } from '../scene/depot';
import { showClock } from './clock';
import { tallyOf } from './feed';

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: FeedRun): [string, boolean] {
  const { time: t, next, links } = run, last = run.tosses.at(-1);
  if (!run.open) return ['', false];
  if (t - run.gapAt < 1) return [{ junk: 'That went into the drum!', dud: 'That one had no top!', grenade: 'A hole went in!', none: 'A hole went in!' }[run.links[run.eaten - 1]?.holds ?? 'none'], true];
  if (last && last.what === 'grenade' && t - last.at < 1.2) return ['That one was fine!', true];
  const what = links[next]?.holds, at = next < 0 ? 0 : run.at(next);
  if (what === 'junk' && at > 1.6 && at < MOUTH) return ['Not a grenade! Tap it out.', false];
  if (what === 'dud' && (run.waits || (at > MOUTH - 4 && at < MOUTH))) return ['No top on that one! Tap it out.', false];
  if (run.waits) return ['The belt waits for you.', false];
  return [run.filled < 4 ? 'Tap the empty links!' : run.streak >= 20 ? `${run.streak} in a row!` : '', false];
}

interface Props { game: Game; depot: Depot; paused: boolean; onPause: () => void }

/** The monitor over the bench where belts are filled, filling the screen. Every tap is for the link under it. */
export function FeedView({ game, depot, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const grenades = useRef<HTMLElement>(null);
  const holes = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<FeedRun | null>(null);
  Object.assign(window, { belt: { feed: game.feed, depot } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { feed } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (feed && (still || feed.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!feed || shown === 0) return;
      showClock(el, bar.current!, clock.current!, feed.secondsLeft, feed.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(grenades.current!, String(feed.grenades)); put(holes.current!, String(feed.bad));
      el.classList.toggle('parked', feed.called > 0.3); el.classList.toggle('hole', feed.time - feed.gapAt < 0.5);
      const [words, bad] = advice(feed);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { depot.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [depot]);

  const press = (e: PointerEvent) => { // every finger counts, so two thumbs can work at the same time
    const { feed } = game;
    if (!feed || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    const i = depot.pick(feed, e.clientX, e.clientY);
    if (i < 0) feed.miss(); else feed.tap(i);
  };

  const run = kept.current = game.feed ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench feeding" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="A belt runs past on its way into a backpack. Tap its empty links to put grenades into them, and tap whatever is not a good grenade to take it out. The space bar does the link that needs it first." onPointerDown={press}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'On its way to Almo' : 'Fill the belt'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Grenades</small><b><i ref={grenades}>0</i> of {run?.total ?? 0}</b></span>
        <span className="gauge"><small>Missed</small><b><i ref={holes}>0</i></b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
