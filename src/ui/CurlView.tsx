import { useEffect, useRef, type PointerEvent } from 'react';
import { OPENS, PAN, PANS, PHOTO, LOOKED, type CurlRun } from '../game/curl';
import type { Game } from '../game/game';
import type { IronGym } from '../scene/irongym';
import { showClock } from './clock';
import { tallyOf } from './curl';
import { follow } from './touches';

/** What to do about it, in a few words, and whether it is bad news. */
function advice(run: CurlRun): [string, boolean] {
  const { time: t, last, set, count, held, done } = run, ago = t - last.at, pulls = set === 1;
  if (!run.open) return [run.late && run.since < 1.2 ? 'No more time!' : run.swapAt < Infinity ? 'Now the triceps!' : run.since < 1 ? 'Look at those arms!' : t < OPENS ? 'Curls first!' : '', run.late && run.since < 1.2];
  if (last.what === 'bonk' && ago < 1) return [pulls ? 'Too far! His knees!' : 'Too far! His chin!', true];
  if (last.what === 'short' && ago < 1) return ['Too early! Hold for longer', true];
  if (last.what === 'over' && ago < 1) return ['A bit too late!', true];
  if (last.what === 'cheat' && held) return ['Half reps do not count', true];
  if (held) return [done[set] < 2 && run.spent === false ? (run.inside(run.top) ? 'Let go!' : 'Let go in the green') : '', false];
  if (run.p === 0) return [pulls ? 'Hold to pull down' : 'Hold to lift', false];
  return [count < 3 || done[set] < 2 ? (run.now ? 'Push!' : 'Push again in the green') : last.what === 'rep' && ago < 0.45 ? ['Good!', 'Again!', 'One more!', 'Yes!'][count % 4] : '', false];
}

interface Props { game: Game; room: IronGym; paused: boolean; onPause: () => void }

/** The gym, filling the screen. A thumb anywhere is the effort, and the meter at the side says when to let go and when to push again. */
export function CurlView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null), clock = useRef<HTMLElement>(null), hint = useRef<HTMLParagraphElement>(null);
  const reps = useRef<HTMLElement>(null), arms = useRef<HTMLElement>(null), meter = useRef<HTMLDivElement>(null), photo = useRef<HTMLDivElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<CurlRun | null>(null), finger = useRef<number | null>(null);
  Object.assign(window, { curls: { curl: game.curl, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches, [go, turn, mark] = [...meter.current!.children] as HTMLElement[];
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { curl } } = live.current;
      shown = Math.max(0, Math.min(1, shown + dt * (curl && (still || curl.time > 0.4) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!curl || shown === 0) { finger.current = null; return; }
      showClock(el, bar.current!, clock.current!, curl.secondsLeft, curl.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(reps.current!, String(curl.done[curl.set])); put(arms.current!, String(curl.arms));
      const m = meter.current!, { top: a, low: b } = curl, far = curl.held && !curl.spent;
      m.classList.toggle('off', !curl.open); m.classList.toggle('down', curl.set === 1); m.classList.toggle('now', curl.now);
      for (const [e, z, on] of [[go, a, far || curl.p === 0], [turn, b, !far && curl.p > 0]] as const) { e.style.top = `${(1 - z.at - z.half) * 100}%`; e.style.height = `${z.half * 200}%`; e.classList.toggle('on', on); }
      mark.style.transform = `translateY(${(1 - curl.p) * 100}%)`;
      el.classList.toggle('parked', curl.since > 0.9);
      const look = curl.since - PHOTO, f = photo.current!; f.style.opacity = look >= 0 && look < LOOKED ? '1' : '0'; (f.firstElementChild as HTMLElement).style.opacity = look >= 0 ? String(Math.max(0, 1 - look / 0.5) * (still ? 0.3 : 0.85)) : '0';
      const wait = Math.ceil((PHOTO - curl.since) / 0.5), n = curl.since > PAN + PANS - 0.1 && look < 0 ? String(Math.min(3, wait)) : ''; put(f.parentElement!.querySelector('.timer')!, n);
      const [words, bad] = advice(curl);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom + 26 /* what they say goes here */, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [room]);

  const press = (e: PointerEvent) => {
    const { curl } = game;
    if (!curl || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    follow(e.currentTarget, e.pointerId);
    finger.current = e.pointerId; curl.press();
  };
  const lift = (e: PointerEvent) => { if (finger.current !== e.pointerId) return; finger.current = null; game.curl?.release(); };

  const run = kept.current = game.curl ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench curling" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Pump up in the gym. Hold the space bar to lift, let go while the weight is in the green, and press again while it is in the green on its way back." onPointerDown={press} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="photo" aria-hidden="true" ref={photo} style={{ opacity: 0 }}><i /></div>
      <span className="timer" aria-hidden="true" />
      <div className="reach off" aria-hidden="true" ref={meter}><em /><em /><span><i /></span></div>
      <div className="top" ref={top}>
        <strong>{said ? 'Commando away' : 'Pump up'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Reps</small><b><i ref={reps}>0</i> of {run?.reps ?? 0}</b></span>
        <span className="gauge"><small>Arms</small><b><i ref={arms}>0</i> cm</b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
