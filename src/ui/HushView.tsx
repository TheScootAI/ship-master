import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { OPENS, type HushRun } from '../game/hush';
import type { Commune } from '../scene/commune';
import { showClock } from './clock';
import { tallyOf } from './hush';

/** What to do about it, in a few words, and whether it is bad news. */
function advice(run: HushRun): [string, boolean] {
  if (!run.open) return [run.late && run.since < 1.4 ? 'No more time!' : '', run.late];
  const { stage, last, omen, out, upset } = run;
  if (stage === 'shock') return [last.kind === 'bang' ? 'You pulled while they breathed in' : 'You pushed while they breathed in', true];
  if (!run.way) return ['', false];
  if (!out && upset > 0.12 && run.effort > 0) return ['Let go!', true];
  if (omen && run.time >= omen.from) return [omen.kind === 'sneeze' ? 'Somebody has to sneeze…' : 'The ship is about to fire…', false];
  if (!out) return ['Breathe in: wait', false];
  return [stage === 'out' ? 'Breathe out: pull up' : 'Breathe out: push down', false];
}

interface Props { game: Game; room: Commune; paused: boolean; onPause: () => void }

/** The monitor in the circle, filling the screen. A thumb anywhere pulls up or pushes down. */
export function HushView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null), clock = useRef<HTMLElement>(null), hint = useRef<HTMLParagraphElement>(null);
  const on = useRef<HTMLElement>(null), away = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<HushRun | null>(null), thumb = useRef<number | null>(null);
  Object.assign(window, { circle: { hush: game.hush, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { hush } } = live.current;
      shown = Math.max(0, Math.min(1, shown + dt * (hush && (still || hush.time > OPENS - 0.8) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!hush || shown === 0) { if (!hush) thumb.current = null; return; }
      showClock(el, bar.current!, clock.current!, hush.secondsLeft, hush.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(on.current!, String(hush.peace)); put(away.current!, String(hush.upsets));
      el.classList.toggle('parked', hush.since > 1.5);
      const [words, bad] = advice(hush);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad); hint.current!.classList.toggle('exhale', !bad && hush.open && !!hush.way && hush.out);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom + 30 /* what they say goes here */, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [room]);

  const press = (e: PointerEvent) => {
    const { hush } = game;
    if (!hush || paused || e.button !== 0 || thumb.current !== null || (e.target as Element).closest('button')) return;
    // One that stayed down while a grenade went off has to come up first; a new one counts at once.
    hush.letGo(); if (!hush.grab(e.clientY)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    thumb.current = e.pointerId;
  };
  const move = (e: PointerEvent) => { if (e.pointerId === thumb.current && !paused) game.hush?.pull(e.clientY); };
  const lift = (e: PointerEvent) => { if (e.pointerId !== thumb.current) return; thumb.current = null; game.hush?.letGo(); };

  const run = kept.current = game.hush ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench hushing" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Take the explosives out of six grenades and put the peace in, but only while the circle breathes out. Slide up and hold to pull the red charge out, slide down and hold to push the blue one in, and let go while everybody breathes in. The up and down arrow keys do the same." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'De-Escalator away' : 'Death out, peace in'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>At peace</small><b><i ref={on}>0</i> of {run?.total ?? 0}</b></span>
        <span className="gauge"><small>Upset</small><b ref={away}>0</b></span>
      </div>
      {said && <div className={`verdict${run!.peace < run!.total * 0.6 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
