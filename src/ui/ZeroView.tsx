import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { OPENS, ROUNDS, STATIONS, type ZeroRun } from '../game/zero';
import type { LongRange } from '../scene/longrange';
import { showClock } from './clock';
import { follow } from './touches';
import { tallyOf } from './zero';

/** What to do now, in a few words, and whether it is bad news. */
export function advice(run: ZeroRun): [string, boolean] {
  const { hole, mark, station, time: t, shots } = run, here = shots.filter((s) => s.station === station).length, on = Math.hypot(mark.x, mark.y) <= run.rules.bull;
  if (run.late) return ['Time is up!', true];
  if (run.phase === 'next') return [`Dialed in! Next: ${STATIONS[Math.min(STATIONS.length - 1, run.clearedAt.length)].far} meters`, false];
  if (run.phase === 'done') return ['Dialed in!', false];
  if (t < OPENS) return ['', false];
  if (run.reloading) return ['New magazine…', false];
  const fresh = hole && t - hole.lands < 1.1;
  if (hole?.struck === 'gone') return run.wrong < 0.5 || on ? ['Aim, and fire again.', false] : ['No hole! Aim at the middle first.', true];
  if (hole && fresh && hole.struck === 'fluke') return ['Lucky! But the scope is still off.', true];
  if (hole && !run.shows(hole)) { // the hole is gone, and nobody says whether they remember it right
    if (run.cross.x === hole.set.x && run.cross.y === hole.set.y) return fresh ? ['It is off!', true] : run.rules.slip && !on ? ['It slipped! Aim at the red dot again', true] : ['Turn the wheels to where it hit', false];
    return on ? (run.cocked ? ['Fire!', false] : ['Wind it up: circle the button', false]) : ['When it fits, aim at the red dot', false];
  }
  if (hole && run.rests) { const d = Math.hypot(hole.x - mark.x, hole.y - mark.y); return d > 0.8 ? [fresh ? 'It is off!' : 'Turn the wheels: cross on the hole', !!fresh] : ['Good. Now aim at the red dot.', false]; }
  // Nobody puts a Veteran's rifle back. With the cross on the dot again it lies as it did for the shot, and only then does the hole tell the truth.
  const turned = !!hole && Math.hypot(hole.x - hole.cross.x - run.off.x + run.cross.x, hole.y - hole.cross.y - run.off.y + run.cross.y) > 0.5;
  if (hole && run.rules.slip && !turned && run.wrong > run.rules.bull) return on ? ['Now turn the wheels: cross on the hole', false] : ['It slipped! Aim at the red dot again', true];
  if (hole && run.wrong > run.rules.bull && here === 1) return ['Turn the wheels: cross on the hole', false];
  if (!run.cocked) return ['Wind it up: circle the button', false];
  return [on ? 'Fire!' : 'Drag to aim at the red dot', false];
}

interface Props { game: Game; room: LongRange; paused: boolean; onPause: () => void }
type Grip = { on: 'glass' | 'tall' | 'wide'; x: number; y: number } | { on: 'crank'; a: number; x: number; y: number; turning: boolean };

/** What is in the scope, filling the screen. A finger on the glass aims, the wheels are under it, and the button between them fires. The Apex has a crank around that button. */
export function ZeroView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const far = useRef<HTMLElement>(null);
  const rounds = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<ZeroRun | null>(null);
  const grips = useRef(new Map<number, Grip>());
  Object.assign(window, { tunnel: { zero: game.zero, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { zero } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (zero && (still || zero.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!zero || shown === 0) return;
      showClock(el, bar.current!, clock.current!, zero.secondsLeft, zero.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(far.current!, String(STATIONS[zero.station].far));
      const n = ROUNDS[zero.rifle]; put(rounds.current!, '▮'.repeat(zero.left) + '▯'.repeat(n - zero.left));
      el.classList.toggle('parked', zero.called > 0.4);
      const [words, bad] = advice(zero);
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

  const turned = (e: PointerEvent) => { const { x, r, wheels } = room.panel; return Math.atan2(e.clientY - wheels, e.clientX - (x - 0.02 * r)); };
  const press = (e: PointerEvent) => {
    const { zero } = game;
    if (!zero || zero.called > 0 || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    const { x, y, r, wheels, middle } = room.panel, dx = e.clientX - x, low = e.clientY > Math.min(y + r * 1.02, wheels - middle);
    if (low && Math.abs(dx) < middle) {
      if (zero.cocked) { zero.fire(); return; }
      grips.current.set(e.pointerId, { on: 'crank', a: turned(e), x: e.clientX, y: e.clientY, turning: false });
    } else grips.current.set(e.pointerId, { on: !low ? 'glass' : dx < 0 ? 'tall' : 'wide', x: e.clientX, y: e.clientY });
    follow(e.currentTarget, e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const g = grips.current.get(e.pointerId), { zero } = game;
    if (!g || !zero || paused) return;
    if (g.on === 'crank') { // a thumb that only wobbles is still a tap on the trigger. Once it goes around, the handle comes to it
      if (!g.turning && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 10) return;
      const a = turned(e), d = ((a - g.a + Math.PI * 5) % (Math.PI * 2)) - Math.PI; if (!g.turning && zero.open && !zero.reloading && !zero.cocked) zero.handle = (g.a + Math.PI * 2.5) % (Math.PI * 2);
      g.turning = true; g.a = a; zero.crank(d); return;
    }
    const { click } = room.panel, dx = (e.clientX - g.x) / click, dy = -(e.clientY - g.y) / click; g.x = e.clientX; g.y = e.clientY;
    if (g.on === 'glass') zero.aim(dx, dy); else if (g.on === 'tall') zero.turn(0, dy); else zero.turn(dx, 0);
  };
  const lift = (e: PointerEvent) => {
    const g = grips.current.get(e.pointerId); if (!g) return;
    grips.current.delete(e.pointerId);
    if (g.on === 'crank') { if (!g.turning) game.zero?.fire(); } else if (g.on !== 'glass') game.zero?.settle();
  };

  const run = kept.current = game.zero ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null, apex = run?.rifle === 'apex';
  return (
    <div className="bench zeroing" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label={`The scope of a rifle has to be dialed in at 50, 100 and 200 meters. The arrow keys aim, the arrow keys with Shift turn the wheels of the scope, and the space bar ${apex ? 'winds the rifle up while it is held, and then fires' : 'fires'}.`} onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Rifle away' : 'Dial in the scope'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <p className="advice" ref={hint} />
      <div className="bottom" ref={bottom}>
        <span className="gauge"><small>Distance</small><b><i ref={far}>50</i> m</b></span>
        <span className="gauge"><small>Rounds</small><b className="rounds" ref={rounds} /></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
