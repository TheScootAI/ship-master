import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { CASE, ENOUGH, type SpearRun } from '../game/spear';
import type { SpearRoom } from '../scene/spearroom';
import { showClock } from './clock';
import { tallyOf } from './spear';
import { follow } from './touches';

/** A finger that went no farther than this, in page pixels, was a tap, however long it took. */
const TAP = 9;

/** What to do with the spear now, in a few words, and whether it is bad news. */
function advice(run: SpearRun): [string, boolean] {
  if (run.late && run.doneAt !== Infinity && !run.ended) return ['Time is up!', true];
  if (!run.open) return ['', false];
  if (run.dazed) return ['He kicked it out! Empty again.', true];
  if (run.look && run.stuck) return ['He felt that! Pull it out!', true];
  if (run.gas >= 1) return run.stuck ? ['Full! Pull it out.', false] : ['Now into the case.', false];
  if (run.look) return ['He is looking. Wait.', true];
  if (run.stuck) return ['Hold it there.', false];
  if (run.dry < 1.3) return ['Still dry. Back into Stinky!', true];
  return [run.gas >= ENOUGH ? 'More gas, or into the case.' : run.along ? 'Into his backside.' : 'Stick it in Stinky\'s backside.', false];
}

interface Props { game: Game; room: SpearRoom; paused: boolean; onPause: () => void }

/** The monitor in Stinky's pen, filling the screen. The spear goes as far as the finger does, wherever the finger is. */
export function SpearView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const gas = useRef<HTMLElement>(null);
  const laid = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<SpearRun | null>(null);
  const finger = useRef<{ id: number; x: number; y: number; far: number } | null>(null);
  Object.assign(window, { pen: { spear: game.spear, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { spear } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (spear && (still || spear.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!spear || shown === 0) return;
      showClock(el, bar.current!, clock.current!, spear.secondsLeft, spear.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(laid.current!, String(spear.laid.length));
      gas.current!.style.transform = `scaleX(${spear.gas.toFixed(3)})`;
      gas.current!.closest('.gauge')!.classList.toggle('full', spear.gas >= 1);
      el.classList.toggle('parked', spear.done);
      const [words, bad] = advice(spear);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [room]);

  const press = (e: PointerEvent) => {
    if (!game.spear || paused || finger.current || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    follow(e.currentTarget, e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 };
  };
  const move = (e: PointerEvent) => {
    const f = finger.current;
    if (f?.id !== e.pointerId || !game.spear || paused) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY; f.far += Math.hypot(dx, dy);
    if (f.far > TAP) game.spear.drag(dx * room.meters, -dy * room.meters);
  };
  const lift = (e: PointerEvent) => {
    const f = finger.current;
    if (f?.id !== e.pointerId) return;
    finger.current = null;
    if (e.type === 'pointerup' && !paused && f.far <= TAP) game.spear?.send(room.toRoom(e.clientX, e.clientY).y > 0.9 ? 'rear' : 'case'); // a tap on either of them will do too
  };

  const run = kept.current = game.spear ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench spearing" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Spears get their gas from Stinky and then go into a case. The arrow keys carry the spear, and Enter sticks it into Stinky or, once it is full, puts it into the case." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Speargun away' : 'Fill the spears'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge gas"><small>Gas in this spear</small><span><em ref={gas} /></span></span>
        <span className="gauge"><small>In the case</small><b><i ref={laid}>0</i> of {CASE}</b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
