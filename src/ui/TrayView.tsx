import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import type { TrayRun } from '../game/tray';
import type { RocketYard } from '../scene/rocketyard';
import { showClock } from './clock';
import { tallyOf } from './tray';

/** How far a finger slides until they run flat out, and how far it has to go to count as sliding at all. */
const FULL = 30, SLIDES = 9;

/** What to do about it, in a few words, and whether it is bad news. */
function advice(run: TrayRun): [string, boolean] {
  if (!run.open || run.hit) return ['', false];
  const { man } = run, behind = run.behind(man.x, man.z), hot = run.phase === 'warn' || run.phase === 'fire';
  if (behind && hot) return ['Get out of there!', true];
  if (!run.holds) return run.phase === 'dry' ? ['It is empty! Get a tray!', true] : run.loaded ? ['', false] : ['Slide to run. Get a tray!', false];
  if (run.lap) return [run.loaded < 3 ? 'Its lap is full. Wait beside it.' : '', false];
  if (hot) return ['Let it fire first.', false];
  return run.phase === 'dry' ? ['It is empty! Feed it!', true] : [run.loaded < 3 ? 'Now! Put it in from behind!' : '', false];
}

interface Props { game: Game; yard: RocketYard; paused: boolean; onPause: () => void }

/** The monitor on the test range, filling the screen. Slide a finger, and somebody runs with a tray of rockets. */
export function TrayView({ game, yard, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null), clock = useRef<HTMLElement>(null), hint = useRef<HTMLParagraphElement>(null);
  const down = useRef<HTMLElement>(null), flew = useRef<HTMLElement>(null), lap = useRef<HTMLElement>(null), stick = useRef<HTMLDivElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<TrayRun | null>(null);
  const finger = useRef<{ id: number; x: number; y: number; slid: boolean } | null>(null);
  Object.assign(window, { trays: { tray: game.tray, yard } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { tray } } = live.current;
      shown = Math.max(0, Math.min(1, shown + dt * (tray && (still || tray.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!tray || shown === 0) { if (finger.current && !tray) { finger.current = null; stick.current!.classList.remove('on'); } return; }
      showClock(el, bar.current!, clock.current!, tray.secondsLeft, tray.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(down.current!, String(tray.down)); put(flew.current!, String(tray.blasts.length + +!!tray.encore)); put(lap.current!, tray.lap ? 'Full' : 'None');
      el.classList.toggle('empty', tray.open && !tray.lap);
      el.classList.toggle('parked', tray.phase === 'done');
      const [words, bad] = advice(tray);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { yard.clear = { top: top.current!.getBoundingClientRect().bottom + 30 /* what they say goes here */, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [yard]);

  const press = (e: PointerEvent) => {
    if (!game.tray || paused || e.button !== 0 || (e.target as Element).closest('button') || finger.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, slid: false };
  };
  const move = (e: PointerEvent) => {
    const f = finger.current, s = stick.current!;
    if (f?.id !== e.pointerId || !game.tray || paused) return;
    let dx = e.clientX - f.x, dy = e.clientY - f.y; const far = Math.hypot(dx, dy);
    if (!f.slid && far < SLIDES) return;
    f.slid = true;
    if (far > FULL * 1.5) { const k = 1 - (FULL * 1.5) / far; f.x += dx * k; f.y += dy * k; dx = e.clientX - f.x; dy = e.clientY - f.y; } // the middle comes along, so that turning around is always a short way
    const slow = Math.hypot(dx, dy) < SLIDES * 0.6;
    game.tray.steer(slow ? 0 : dx / FULL, slow ? 0 : dy / FULL);
    s.classList.add('on'); s.style.transform = `translate(${f.x}px, ${f.y}px)`; (s.firstElementChild as HTMLElement).style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const lift = (e: PointerEvent) => {
    const f = finger.current;
    if (f?.id !== e.pointerId) return;
    finger.current = null; stick.current!.classList.remove('on'); game.tray?.steer(0, 0);
    if (!f.slid && game.tray && !paused && e.type === 'pointerup') { const { x, z } = yard.floor(f.x, f.y); game.tray.go(x, z); } // a tap sends them there
  };

  const run = kept.current = game.tray ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench traying" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Feed the Rocket Sentry from behind, and get out of the way before it fires. The arrow keys run." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="thumbpad" ref={stick} aria-hidden="true"><i /></div>
      <div className="top" ref={top}>
        <strong>{said ? 'Sentry away' : 'Feed the sentry'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge lap"><small>Spare tray</small><b ref={lap}>None</b></span>
        <span className="gauge"><small>Bots down</small><b><i ref={down}>0</i> of {run?.total ?? 0}</b></span>
        <span className="gauge"><small>Blowbacks</small><b ref={flew}>0</b></span>
      </div>
      {said && <div className={`verdict${run!.down < run!.total * 0.6 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
