import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import type { GlowRun } from '../game/glow';
import type { BrightRoom } from '../scene/brightroom';
import { showClock } from './clock';
import { tallyOf } from './glow';

/** What to do about it, in a few words, and whether it is bad news. */
function advice(run: GlowRun): [string, boolean] {
  if (!run.open) return [run.late && run.since < 1 ? 'No more time. In it goes!' : '', run.late];
  if (run.down) return ['It got away!', true];
  if (run.raging) return run.pulling ? ['LET GO!', true] : ['Wait until it calms down', false];
  if (run.gulping) return ['', false];
  if (run.pulling) return [run.gulps ? '' : run.warning ? 'Let go when it turns red' : 'Into the funnel!', false];
  return [run.gulps ? 'Hold the funnel for the rest' : 'Hold the funnel to pull the light in', false];
}

interface Props { game: Game; room: BrightRoom; paused: boolean; onPause: () => void }

/** The monitor in the bright room, filling the screen. A finger says where the beam pulls the light to. */
export function GlowView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null), clock = useRef<HTMLElement>(null), hint = useRef<HTMLParagraphElement>(null);
  const on = useRef<HTMLElement>(null), burned = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<GlowRun | null>(null), finger = useRef<number | null>(null);
  Object.assign(window, { glows: { glow: game.glow, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { glow } } = live.current;
      shown = Math.max(0, Math.min(1, shown + dt * (glow && (still || glow.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!glow || shown === 0) { if (!glow) finger.current = null; return; }
      showClock(el, bar.current!, clock.current!, glow.secondsLeft, glow.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(on.current!, String(glow.gulps)); put(burned.current!, String(glow.snaps));
      el.classList.toggle('parked', glow.since > 1);
      const [words, bad] = advice(glow);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom + 30 /* what they say goes here */, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [room]);

  const pull = (x: number, y: number) => { const p = room.under(x, y); game.glow?.pull(p.x, p.y); };
  const press = (e: PointerEvent) => {
    if (!game.glow || paused || e.button !== 0 || (e.target as Element).closest('button') || finger.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = e.pointerId; pull(e.clientX, e.clientY);
  };
  const move = (e: PointerEvent) => {
    if (finger.current !== e.pointerId || !game.glow || paused) return;
    pull(e.clientX, e.clientY);
  };
  const lift = (e: PointerEvent) => { if (finger.current !== e.pointerId) return; finger.current = null; game.glow?.lift(); };

  const run = kept.current = game.glow ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench glowing" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Hold a finger on the funnel, and the crew pulls the light into the Quasar Cannon. Let go when the light turns red. The arrow keys pull too." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Cannon away' : 'Light goes in the cannon'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>In the cannon</small><b><i ref={on}>0</i> of {run?.total ?? 0}</b></span>
        <span className="gauge"><small>Got away</small><b ref={burned}>0</b></span>
      </div>
      {said && <div className={`verdict${run!.gulps < run!.total * 0.6 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
