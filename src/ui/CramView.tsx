import { useEffect, useRef, type PointerEvent } from 'react';
import { ACROSS, CONE, FULL_FLOOR, LOAD_OF, MISSILES, type CramRun } from '../game/cram';
import type { Game } from '../game/game';
import type { RocketRoom } from '../scene/rocketroom';
import { showClock } from './clock';
import { tallyOf } from './cram';
import { follow } from './touches';

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: CramRun): [string, boolean] {
  const { time: t, bang } = run, live = run.liveOnes.length;
  if (run.late && run.doneAt === Infinity) return ['Time is up!', true];
  if (run.phase === 'swap') return ['Three more!', false];
  if (!run.open) return ['', false];
  if (run.stunned) return [bang.by === 'missile' ? 'That missile left early.' : 'That one had no pin.', true];
  if (live) return [`No pin! Tap the red one${live > 1 ? 's' : ''}!`, true];
  if (run.slipping) return ['Somebody stepped on one!', true];
  if (run.onFloor >= FULL_FLOOR - 3) return ['Careful! Somebody will slip.', true];
  const last = run.tubes.find((q) => t - q.capAt > CONE && t - q.capAt < 1.3);
  if (last) return [last.clean ? 'Not one spilled!' : '', false];
  const i = run.under, air = run.balls.filter((b) => b.at === 'air').length;
  if (!run.full && run.pressed && i >= 0 && run.inside(i) + air >= LOAD_OF - 1) return ['Let go!', false];
  return [run.full ? '' : run.packed + run.spilled + run.inside(0) + run.inside(1) + run.inside(2) < 14 ? 'Hold over a missile to pour.' : `Stop at ${LOAD_OF}. Some are still falling.`, false];
}

interface Props { game: Game; room: RocketRoom; paused: boolean; onPause: () => void }

/** The monitor in the missile room, filling the screen. The crate goes where the finger is, and tips for as long as it is down. */
export function CramView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const full = useRef<HTMLElement>(null);
  const spilled = useRef<HTMLElement>(null);
  const counts = useRef<(HTMLSpanElement | null)[]>([]);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<CramRun | null>(null);
  const finger = useRef<number | null>(null);
  Object.assign(window, { loft: { cram: game.cram, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { cram } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (cram && (still || cram.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!cram || shown === 0) return;
      showClock(el, bar.current!, clock.current!, cram.secondsLeft, cram.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(full.current!, String(cram.full)); const lying = Math.min(FULL_FLOOR, cram.onFloor), gauge = spilled.current!.closest('.gauge')!; put(spilled.current!, String(lying)); gauge.classList.toggle('filling', lying >= FULL_FLOOR / 2 && lying < FULL_FLOOR - 3); gauge.classList.toggle('brim', lying >= FULL_FLOOR - 3);
      el.classList.toggle('parked', cram.called > 0.6);
      const there = cram.time > 1.4 && cram.sunk < 0.03 && cram.leaving < 0;
      counts.current.forEach((e, i) => {
        if (!e) return;
        const n = cram.inside(i), { x, y } = room.toPage(cram.tubes[i].x, 0.075, 0.3);
        put(e.firstElementChild as HTMLElement, String(n));
        e.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`; e.style.opacity = there ? '1' : '0';
        e.classList.toggle('done', n >= LOAD_OF);
      });
      const [words, bad] = advice(cram);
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
    if (!game.cram || game.cram.called > 0 || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    const { x, y } = room.toRoom(e.clientX, e.clientY);
    if (game.cram.tap(x, y)) return; // a second finger can do this while the first one pours
    follow(e.currentTarget, e.pointerId);
    finger.current = e.pointerId; game.cram.aim(x); game.cram.hold(true);
  };
  const move = (e: PointerEvent) => { if (finger.current === e.pointerId && !paused) game.cram?.aim(room.toRoom(e.clientX, e.clientY).x); };
  const lift = (e: PointerEvent) => { if (finger.current === e.pointerId) { finger.current = null; game.cram?.hold(false); } };

  const run = kept.current = game.cram ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench cramming" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Grenades go from a crate into six missiles, 25 in each. The left and right arrow keys move the crate, the space bar tips it, and Enter throws a grenade without a pin into the bin." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      {Array.from({ length: ACROSS }, (_, i) => <span className="count" aria-hidden="true" key={i} ref={(e) => { counts.current[i] = e; }}><b>0</b><small>/{LOAD_OF}</small></span>)}
      <div className="top" ref={top}>
        <strong>{said ? 'Missiles away' : 'Fill the missiles'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Missiles</small><b><i ref={full}>0</i> of {MISSILES}</b></span>
        <span className="gauge"><small>On the floor</small><b><i ref={spilled}>0</i> of {FULL_FLOOR}</b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
