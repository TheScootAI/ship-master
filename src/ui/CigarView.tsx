import { useEffect, useRef, type PointerEvent } from 'react';
import { ENJOYS, FOAM, FOAMED, LEARNED, LIGHTS, OPENS, OUT, TURNS, type CigarRun } from '../game/cigar';
import type { Game } from '../game/game';
import type { Study } from '../scene/study';
import { tallyOf } from './cigar';
import { showClock } from './clock';
import { roar } from './sound';
import { follow } from './touches';

/** How far over the finger the tip of the flame is, in page pixels, so that the finger does not cover the cigar. */
const OVER = 58;
/** What to do about it, in a few words, and whether it is bad news. */
function advice(run: CigarRun): [string, boolean] {
  const { time: t, round, pause, called, late } = run;
  if (late) return ['Too late! He has his own!', true];
  if (called < Infinity && called > 0) return called < FOAM ? ['Lit!', false] : called < FOAMED + 0.3 ? ['Fire! Oh. No. That was the cigar.', true] : called < TURNS ? ['', false] : called < LEARNED + 0.2 ? ['Wait. What is it doing?', false] : run.sorry < 0 ? ['It learned!', false] : ['', false];
  if (t < OPENS) return ['General Brasch needs a light.', false];
  if (pause < Infinity) return pause < ENJOYS + 0.3 ? ['Lit!', false] : pause < OUT ? ['', false] : [round === 1 ? 'That was not the ashtray.' : 'It went out again. One more!', false];
  if (run.full < Infinity) return [t - run.full < 0.8 ? 'Lit!' : 'Let him finish his story.', false];
  if (run.singes && t - run.singedAt < 1.2) return ['That was the general!', true];
  if (run.gasp > 0) return ['He is drawing on it! Pull back!', true];
  if (run.onHim) return ['Too far! Pull back!', true];
  if (run.timed && run.secondsLeft < 5) return ['He is looking for his matches!', true];
  if (run.touching) return ['Keep it there!', false];
  if (round === 0 && run.heat < 0.3) return ['Hold the tip of the flame on the cigar.', false];
  return [round === 1 && run.heat < 0.15 ? 'Now he tells a story with it.' : round === 2 && run.heat < 0.15 ? 'When he draws on it, pull back.' : '', false];
}

interface Props { game: Game; room: Study; paused: boolean; onPause: () => void }

/** The general's study, filling the screen. The tip of the flame goes where the finger is, and it burns for as long as the finger is down. */
export function CigarView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const lights = useRef<HTMLElement>(null);
  const general = useRef<HTMLElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<CigarRun | null>(null);
  const finger = useRef<number | null>(null);
  Object.assign(window, { cigars: { cigar: game.cigar, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { cigar }, paused: stopped } = live.current;
      roar(!!cigar && !stopped && cigar.reach > 0.02, cigar?.long ?? 0, cigar?.touching ?? false);
      shown = Math.max(0, Math.min(1, shown + dt * (cigar && (still || cigar.time > 0.4) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!cigar || shown === 0) return;
      showClock(el, bar.current!, clock.current!, cigar.secondsLeft, cigar.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(lights.current!, `${cigar.lit} of ${LIGHTS}`);
      put(general.current!, ['Fine', 'Medium', 'Well done'][Math.min(2, cigar.singes)]); general.current!.closest('.gauge')!.classList.toggle('brim', cigar.onHim || cigar.time - cigar.singedAt < 1.2);
      el.classList.toggle('parked', cigar.ended);
      const { x, y } = room.toPage(cigar.end.x, cigar.end.y), e = ring.current!;
      e.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`; e.style.opacity = cigar.open ? '1' : '0'; e.style.setProperty('--lit', `${Math.round(cigar.heat * 360)}deg`);
      e.classList.toggle('draws', cigar.gasp > 0); e.classList.toggle('warm', cigar.touching);
      const [words, bad] = advice(cigar);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); roar(false, 0, false); };
  }, [room]);

  const aim = (e: PointerEvent) => { const { x, y } = room.toPlane(e.clientX, e.clientY - (e.pointerType === 'mouse' ? 0 : OVER)); game.cigar?.aim(x, y); };
  const press = (e: PointerEvent) => {
    if (!game.cigar || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    follow(e.currentTarget, e.pointerId);
    finger.current = e.pointerId; aim(e); game.cigar.hold(true); // a new finger takes over from the last one
  };
  const move = (e: PointerEvent) => { if (finger.current === e.pointerId && !paused) aim(e); };
  const lift = (e: PointerEvent) => { if (finger.current === e.pointerId) { finger.current = null; game.cigar?.hold(false); } };

  const run = kept.current = game.cigar ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench lighting" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="A Flame Sentry and General Brasch with a cigar. Hold the space bar for the flame and lead its tip with the arrow keys: onto the end of the cigar, and no further." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <span className="light-ring" aria-hidden="true" ref={ring} />
      <div className="top" ref={top}>
        <strong>{said ? 'Flame Sentry away' : 'Light his cigar'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Lights</small><b><i ref={lights}>0 of 3</i></b></span>
        <span className="gauge"><small>General Brasch</small><b><i ref={general}>Fine</i></b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
