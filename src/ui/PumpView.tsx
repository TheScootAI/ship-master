import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { ASH, BRIM, FALLS, OPENS, type PumpRun } from '../game/pump';
import type { PumpRoom } from '../scene/pumproom';
import { showClock } from './clock';
import { tallyOf } from './pump';
import { follow } from './touches';

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: PumpRun): [string, boolean] {
  const { time: t, tanks, side, here, burnt } = run;
  if (here > ASH + FALLS) return burnt === 'nothing' ? ['', false] : [burnt === 'tanks' ? 'The tanks were open!' : 'The floor was wet!', true];
  if (run.late) return ['Too late! He is here!', true];
  if (run.doneAt < Infinity) return run.puddle > 0.02 ? ['Fuel on the floor, and here comes the cigar!', true] : ['Caps on. Salute!', false];
  if (t < OPENS) return ['Fill both tanks before the general gets here.', false];
  if (tanks.some((q, i) => !run.shut(i) && t - q.overAt < 1.5)) return [run.tripped ? 'It foamed over! Let go!' : 'It foamed over!', true];
  if (run.pressed && !run.shut(side) && run.top(side) > BRIM - 0.24) return ['Let go!', true];
  if (run.pressed && run.gurgling(side) && !run.shut(side)) return ['It is going to burp! Let go!', true];
  if (run.timed && run.secondsLeft < 5) return ['He is almost here!', true];
  const other = 1 - side;
  if (run.pressed && (run.shut(side) || tanks[side].fuel >= 1) && tanks[other].fuel < 1) return ['Full. Now the other one!', false];
  if (tanks.some((q) => q.fuel >= 1) && tanks.some((q) => q.fuel < 1)) return ['One full. Now the other one.', false];
  if (!run.pressed && tanks[side].foam > 0.12 && tanks[other].fuel < 1) return ['Fill the other one while it settles.', false];
  if (tanks.every((q) => q.fuel >= 1)) return ['The caps go on when the foam is gone.', false];
  return [tanks[0].fuel + tanks[1].fuel < 0.5 ? 'Hold a tank to fill it.' : '', false];
}

interface Props { game: Game; room: PumpRoom; paused: boolean; onPause: () => void }

/** The monitor in the fuel depot, filling the screen. A finger on the left or the right half fills that tank for as long as it is down. */
export function PumpView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const general = useRef<HTMLElement>(null);
  const floor = useRef<HTMLElement>(null);
  const counts = useRef<(HTMLSpanElement | null)[]>([]);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<PumpRun | null>(null);
  const finger = useRef<number | null>(null);
  Object.assign(window, { pumps: { pump: game.pump, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { pump } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (pump && (still || pump.time > 0.4) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!pump || shown === 0) return;
      showClock(el, bar.current!, clock.current!, pump.secondsLeft, pump.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      const { away, here, puddle } = pump, open = pump.doneAt === Infinity, near = pump.timed && open && away < 6, his = general.current!.closest('.gauge')!, wet = floor.current!.closest('.gauge')!;
      put(general.current!, here >= 0 ? 'Here!' : !pump.timed && open ? 'Talking' : `${Math.ceil(away)} m away`); his.classList.toggle('filling', near && away >= 3); his.classList.toggle('brim', (near && away < 3) || (!open && (pump.late || puddle > 0.02))) /* caps on and a dry floor: let him come */;
      put(floor.current!, puddle > 0.02 ? 'Wet' : 'Dry'); wet.classList.toggle('brim', puddle > 0.02);
      el.classList.toggle('parked', here > ASH);
      counts.current.forEach((e, i) => {
        if (!e) return;
        const { x, y } = room.foot(i), n = Math.floor(pump.tanks[i].fuel * 100 + 1e-6);
        put(e.firstElementChild as HTMLElement, String(n));
        e.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`; e.style.opacity = pump.time > OPENS - 0.4 && pump.leaving < 0 && here < ASH ? '1' : '0';
        e.classList.toggle('done', n >= 100);
      });
      const [words, bad] = advice(pump);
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
    if (!game.pump || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    follow(e.currentTarget, e.pointerId);
    finger.current = e.pointerId; game.pump.hold(false); game.pump.aim(+(e.clientX > innerWidth / 2)); game.pump.hold(true); // a new finger takes over from the last one
  };
  const move = (e: PointerEvent) => { // a little past the middle before it goes over, so it never flutters
    if (finger.current !== e.pointerId || paused || !game.pump) return;
    const x = e.clientX / innerWidth - 0.5; if (Math.abs(x) > 0.03) game.pump.aim(+(x > 0));
  };
  const lift = (e: PointerEvent) => { if (finger.current === e.pointerId) { finger.current = null; game.pump?.hold(false); } };

  const run = kept.current = game.pump ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench pumping" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Two fuel tanks to fill. Hold the left or the right arrow key to fill that tank, and let go before the foam comes over the top. General Brasch is on his way with a lit cigar." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      {[0, 1].map((i) => <span className="count" aria-hidden="true" key={i} ref={(e) => { counts.current[i] = e; }}><b>0</b><small>%</small></span>)}
      <div className="top" ref={top}>
        <strong>{said ? 'Cremator away' : 'Fill both tanks'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>General Brasch</small><b><i ref={general}>15 m away</i></b></span>
        <span className="gauge"><small>The floor</small><b><i ref={floor}>Dry</i></b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
