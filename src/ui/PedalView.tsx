import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { COVERS, LASTS, type PedalRun } from '../game/pedal';
import type { Gym } from '../scene/gym';
import { showClock } from './clock';
import { tallyOf } from './pedal';
import { dynamo } from './sound';

const FASTEST = 10; // pushes a second at the end of the dial
const ARC = 'M14 74 A60 60 0 0 1 134 74';

interface Props { game: Game; gym: Gym; paused: boolean; onPause: () => void }

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: PedalRun): [string, boolean] {
  const { time: t, pace, green: [low, high] } = run, coming = run.throws.some((m) => m.held === null);
  if (run.phase === 'done') return ['', false];
  if (run.phase === 'final') return pace >= low && t > run.throws.at(-1)!.windsAt + 1 ? ['Hold it! Hold it!', false] : ['Grenade! Sprint!', true];
  if (t < run.poppedAt + 1.4) return ['It got too hot, and popped.', true];
  if (t < run.hurtAt + 1.1) return ['No shield, no mercy.', true];
  if (pace > high) return [run.heat > 0.4 ? 'Too hot! Slow down!' : 'A bit too fast.', true];
  if (pace < 0.4) return ['Tap left and right to pedal.', false];
  if (coming && run.bubble < COVERS) return ['Get that shield up!', true];
  if (t < run.geared + 1.6) return ['Next gear. Faster!', false];
  return [pace < low ? 'Faster!' : 'Just right. Keep going.', false];
}

/** The gym's monitor, filling the screen. The left half is the left pedal, and the right half the right one. */
export function PedalView({ game, gym, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const holds = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const good = useRef<SVGPathElement>(null);
  const hot = useRef<SVGPathElement>(null);
  const needle = useRef<SVGPathElement>(null);
  const feet = useRef<(HTMLElement | null)[]>([]);
  const clonk = useRef<HTMLSpanElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<PedalRun | null>(null);
  Object.assign(window, { bike: { pedal: game.pedal, gym } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), hit = -9, green = '';
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { pedal }, paused: p } = live.current;
      dynamo(!!pedal && !p && pedal.phase !== 'done', pedal?.pace ?? 0, pedal?.bubble ?? 0, pedal?.heat ?? 0);
      shown = Math.max(0, Math.min(1, shown + dt * (pedal && (still || pedal.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!pedal || shown === 0) return;
      const { time: t, pace } = pedal, [low, high] = pedal.green;
      showClock(el, bar.current!, clock.current!, pedal.secondsLeft, pedal.seconds, 4);
      holds.current!.textContent = String(pedal.holds);
      // The zones move when the gear does, and jump for the grenade.
      if (green !== `${low} ${high}`) {
        green = `${low} ${high}`;
        good.current!.setAttribute('stroke-dasharray', `${((high - low) / FASTEST) * 100} 200`); good.current!.setAttribute('stroke-dashoffset', String((-low / FASTEST) * 100));
        hot.current!.setAttribute('stroke-dasharray', `${(1 - high / FASTEST) * 100} 200`); hot.current!.setAttribute('stroke-dashoffset', String((-high / FASTEST) * 100));
      }
      const shiver = pace > high && !still ? Math.sin(t * 70) * 3 : 0;
      needle.current!.style.transform = `rotate(${Math.min(1, pace / FASTEST) * 180 - 90 + shiver}deg)`;
      el.classList.toggle('fine', pedal.open && pace >= low && pace <= high);
      el.classList.toggle('over', pedal.open && pace > high);
      el.classList.toggle('parked', pedal.phase === 'done');
      el.classList.toggle('sprint', pedal.phase === 'final');
      const [words, bad] = advice(pedal);
      if (hint.current!.textContent !== words) hint.current!.textContent = words;
      hint.current!.classList.toggle('oops', bad);
      feet.current.forEach((f, i) => {
        f!.classList.toggle('now', pedal.open && !pedal.stunned && (pedal.next === i || pedal.next === null));
        f!.classList.toggle('down', pedal.last === i);
        f!.classList.toggle('off', !pedal.open || pedal.stunned);
      });
      const c = clonk.current!;
      if (pedal.hurtAt > 0 && pedal.hurtAt !== hit && pedal.phase !== 'done') {
        hit = pedal.hurtAt;
        const at = gym.headPage();
        c.style.transform = `translate(${Math.min(at.x, innerWidth - 170)}px, ${at.y}px)`;
        c.firstElementChild!.getAnimations().forEach((a) => { a.cancel(); a.play(); });
        c.style.visibility = 'visible';
      }
      if (t > hit + 1.4 || t < hit) c.style.visibility = 'hidden';
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { gym.clear = { top: top.current!.getBoundingClientRect().bottom + 38 /* what they say goes here */, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 12 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); dynamo(false, 0, 0, 0); };
  }, [gym]);

  // Two thumbs at once are fine: every one that lands is a push.
  const down = (e: PointerEvent) => {
    if (!game.pedal || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    game.pedal.push(e.clientX < innerWidth / 2 ? 0 : 1);
  };

  const run = kept.current = game.pedal ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench cycling" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Charge the shield by bicycle. Left and right arrow keys pedal." onPointerDown={down}>
      <div className="glass" aria-hidden="true" />
      <span className="bonk" ref={clonk} aria-hidden="true"><b>Clonk!</b></span>
      <div className="top" ref={top}>
        <strong>{said ? 'Relay away' : 'Charge the shield'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <i className="treadle" ref={(e) => { feet.current[0] = e; }}>Left</i>
        <div className="tempo">
          <svg viewBox="0 0 148 84" aria-hidden="true">
            <path className="track" d={ARC} pathLength={100} />
            <path className="good" ref={good} d={ARC} pathLength={100} />
            <path className="hot" ref={hot} d={ARC} pathLength={100} />
            <g transform="translate(74 74)"><path className="needle" ref={needle} d="M-5 -46 L0 -69 L5 -46z" /></g>
          </svg>
          <span><b ref={holds}>0</b><small> of {LASTS} s</small></span>
        </div>
        <i className="treadle" ref={(e) => { feet.current[1] = e; }}>Right</i>
      </div>
      {said && <div className={`verdict${run!.sooty || run!.charge < 1 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
