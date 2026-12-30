import { useEffect, useRef, type PointerEvent } from 'react';
import type { FeedRun } from '../game/feed';
import type { Game } from '../game/game';
import type { Stage } from '../scene/stage';
import { showClock } from './clock';
import { count, tallyOf } from './feed';

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: FeedRun): [string, boolean] {
  const { time: t, next, links, mouth } = run, last = run.tosses.at(-1), gun = run.belt === 'maxigun';
  if (!run.open) return ['', false];
  if (t - run.gapAt < 1) return [{ junk: 'That went into the drum!', dud: gun ? 'Those were backwards!' : 'That one had no top!', good: 'A hole went in!', none: 'A hole went in!' }[run.links[run.eaten - 1]?.holds ?? 'none'], true];
  if (last && last.what === 'good' && t - last.at < 1.2) return [gun ? 'Those were fine!' : 'That one was fine!', true];
  const what = links[next]?.holds, at = next < 0 ? 0 : run.at(next);
  if (what === 'junk' && at > 1.6 && at < mouth) return [gun ? 'Not a bullet! Tap it out.' : 'Not a grenade! Tap it out.', false];
  if (what === 'dud' && (run.waits || (at > mouth - 4 && at < mouth))) return [gun ? 'Backwards! Tap them out.' : 'No top on that one! Tap it out.', false];
  if (run.waits) return ['The belt waits for you.', false];
  return [run.filled < 4 ? gun ? 'Tap the gaps!' : 'Tap the empty links!' : run.streak >= 20 ? `${run.streak} in a row!` : '', false];
}

interface Props { game: Game; benches: Pick<Stage, 'depot' | 'gunbench'>; paused: boolean; onPause: () => void }

/** The monitor over the bench where a belt is filled, with grenades or with the Maxigun's rounds, filling the screen. Every tap is for the link under it. */
export function FeedView({ game, benches, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const loaded = useRef<HTMLElement>(null);
  const holes = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<FeedRun | null>(null);
  const run = kept.current = game.feed ?? kept.current; // stays up while the view fades
  const gun = run?.belt === 'maxigun', bench = gun ? benches.gunbench : benches.depot;
  Object.assign(window, { belt: { feed: game.feed, depot: bench } }); // for tests/browser.mjs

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
      put(loaded.current!, count(feed.loaded)); put(holes.current!, String(feed.bad * feed.each));
      el.classList.toggle('parked', feed.called > 0.3); el.classList.toggle('hole', feed.time - feed.gapAt < 0.5);
      const [words, bad] = advice(feed);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { benches.depot.clear = benches.gunbench.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [benches]);

  const press = (e: PointerEvent) => { // every finger counts, so two thumbs can work at the same time
    const { feed } = game;
    if (!feed || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    const i = bench.pick(feed, e.clientX, e.clientY);
    if (i < 0) feed.miss(); else feed.tap(i);
  };

  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench feeding" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label={`A belt runs past on its way into a backpack. Tap its empty links to put ${gun ? 'bullets' : 'grenades'} into them, and tap whatever does not belong there to take it out. The space bar does the link that needs it first.`} onPointerDown={press}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? `On its way to ${run!.diver}` : gun ? 'Load the Maxigun' : 'Fill the belt'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>{gun ? 'Rounds' : 'Grenades'}</small><b><i ref={loaded}>0</i> of {count(run?.total ?? 0)}</b></span>
        <span className="gauge"><small>Missed</small><b><i ref={holes}>0</i></b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
