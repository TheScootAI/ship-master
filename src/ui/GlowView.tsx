import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import type { GlowRun } from '../game/glow';
import type { BrightRoom } from '../scene/brightroom';
import { showClock } from './clock';
import { tallyOf } from './glow';

/** What to do about it, in a few words, and whether it is bad news. */
function advice(run: GlowRun): [string, boolean] {
  if (!run.open) return [run.late && run.since < 1.5 ? 'No more time. In it goes!' : '', run.late];
  const t = run.time, f = run.finger;
  if (t < run.looseAt + 1.4) return ['It shook off a ring!', true];
  if (t < run.brokeAt + 1.1) return ['It burned through!', true];
  if (f && !run.line.length && Math.hypot(f.x - run.at.x, f.y - run.at.y) < run.size) return ['Around it, not through it', true];
  if (!run.rings) return ['Draw a ring around the light', false];
  if (run.rings < 3 || run.snaps === 1) return ['Stay clear of the red', false];
  return ['', false];
}

interface Props { game: Game; room: BrightRoom; paused: boolean; onPause: () => void }

/** The monitor in the bright room, filling the screen. A finger draws rings around the light. */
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
      put(on.current!, String(glow.rings)); put(burned.current!, String(glow.snaps));
      el.classList.toggle('parked', glow.since > 1.5);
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

  const draw = (x: number, y: number) => { const p = room.under(x, y); game.glow?.draw(p.x, p.y); };
  const press = (e: PointerEvent) => {
    if (!game.glow || paused || e.button !== 0 || (e.target as Element).closest('button') || finger.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = e.pointerId; draw(e.clientX, e.clientY);
  };
  const move = (e: PointerEvent) => {
    if (finger.current !== e.pointerId || !game.glow || paused) return;
    // A quick thumb is further along than one point a frame can tell.
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const p of all.length ? all : [e]) draw(p.clientX, p.clientY);
  };
  const lift = (e: PointerEvent) => { if (finger.current !== e.pointerId) return; finger.current = null; game.glow?.lift(); };

  const run = kept.current = game.glow ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench glowing" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Draw rings around the light until it fits into the Quasar Cannon. The left and right arrow keys draw, and the up arrow key goes further out." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Cannon away' : 'Contain the light'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Rings on</small><b><i ref={on}>0</i> of {run?.total ?? 0}</b></span>
        <span className="gauge"><small>Burned through</small><b ref={burned}>0</b></span>
      </div>
      {said && <div className={`verdict${run!.rings < run!.total * 0.6 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
