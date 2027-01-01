import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { CHARGE, FAR, OPENS, ROUNDS, SWAP, type PrismRun } from '../game/prism';
import type { LightBench } from '../scene/lightbench';
import { showClock } from './clock';
import { tallyOf } from './prism';
import { follow } from './touches';

/** What to do now, in a few words, and whether it is bad news. */
export function advice(run: PrismRun): [string, boolean] {
  const { ray: { end }, round } = run;
  if (run.late) return ['Time is up!', true];
  if (run.phase === 'done') return ['All three are straight!', false];
  if (run.phase === 'fire') return [run.since < CHARGE ? 'The light is in!' : run.since > SWAP ? `Next: ${FAR[round]} meters` : 'Straight as an arrow!', false];
  if (run.time < OPENS) return ['', false];
  if (run.time - run.burntAt('crew') < 1.6) return ['Not into the engineer!', true];
  if (end === 'rim' || end === 'wall') return ['Close! It has to go in straight', false];
  if (run.what === 'lasersentry' && round && run.time - run.inAt[round - 1] < 6) return ['The barrel has moved!', false];
  return [run.turns || round ? 'Get the light into the barrel' : 'Tap a crystal to turn it', false];
}

interface Props { game: Game; room: LightBench; paused: boolean; onPause: () => void }
interface Grip { crystal: number; x: number; y: number; a: number; turning: boolean }

/** The tray with the crystals, filling the screen. A tap turns one, or a finger goes around it. */
export function PrismView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const far = useRef<HTMLElement>(null);
  const done = useRef<HTMLElement>(null);
  const live = useRef({ game });
  live.current = { game };
  const kept = useRef<PrismRun | null>(null);
  const grips = useRef(new Map<number, Grip>());
  Object.assign(window, { lightbench: { prism: game.prism, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { prism } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (prism && (still || prism.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!prism || shown === 0) return;
      showClock(el, bar.current!, clock.current!, prism.secondsLeft, prism.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(far.current!, String(FAR[prism.round]));
      put(done.current!, '▮'.repeat(prism.aligned) + '▯'.repeat(ROUNDS - prism.aligned));
      el.classList.toggle('parked', prism.called > 0.4);
      const [words, bad] = advice(prism);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: hint.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, hint.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [room]);

  const around = (e: PointerEvent, i: number) => { const c = game.prism!.crystals[i], p = room.toPage(c); return Math.atan2(-(e.clientY - p.y), e.clientX - p.x); };
  const press = (e: PointerEvent) => {
    const { prism } = game;
    if (!prism?.open || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    const i = prism.at(room.under(e.clientX, e.clientY)); if (i === null) return;
    grips.current.set(e.pointerId, { crystal: i, x: e.clientX, y: e.clientY, a: around(e, i), turning: false });
    follow(e.currentTarget, e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const g = grips.current.get(e.pointerId), { prism } = game;
    if (!g || !prism?.open || paused) return;
    if (!g.turning && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 14) return; // a thumb that only wobbles is still a tap
    const a = around(e, g.crystal); if (g.turning) prism.twist(g.crystal, (((a - g.a + Math.PI * 5) % (Math.PI * 2)) - Math.PI) / (Math.PI / 2));
    g.turning = true; g.a = a;
  };
  const lift = (e: PointerEvent) => {
    const g = grips.current.get(e.pointerId); if (!g) return;
    grips.current.delete(e.pointerId);
    if (g.turning) game.prism?.drop(g.crystal); else if (e.type === 'pointerup') game.prism?.tap(g.crystal);
  };

  const run = kept.current = game.prism ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench aligning" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Crystals on a tray bend the light of a laser cannon or a laser sentry. Turn them until the light goes from the bottom into the barrel at the top. The arrow keys go from crystal to crystal, and the space bar turns one." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? (run!.what === 'lasersentry' ? 'Sentry away' : 'Cannon away') : 'Straighten the light'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <p className="advice" ref={hint} />
      <div className="bottom" ref={bottom}>
        <span className="gauge"><small>Target</small><b><i ref={far}>50</i> m</b></span>
        <span className="gauge"><small>Straight</small><b className="rounds" ref={done} /></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
