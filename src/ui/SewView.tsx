import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { CLEAN, LOOSE, OPENS, PIECES, WILD, type SewRun } from '../game/sew';
import type { SewingRoom } from '../scene/sewingroom';
import { showClock } from './clock';
import { tallyOf } from './sew';
import { follow } from './touches';

const NEXT = ['', 'Now around the big star!', 'Now between the yellow lines!', 'Last one: around the globe!'];
/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: SewRun): [string, boolean] {
  const { time: t, nextPin: pin, s } = run;
  if (run.late && run.doneAt < Infinity) return ['Time is up! Get the tape!', true];
  if (run.phase === 'swap') return [NEXT[run.seam + 1], false];
  if (run.phase === 'done' || t < OPENS - 0.6) return ['', false];
  if (run.broken) return ['You sewed over a pin!', true];
  if (pin && pin.at - s < 0.2) return ['Tap the pin!', pin.at - s < 0.1];
  if (Math.abs(run.off) > WILD * 0.7) return [run.aim(0.15) < 0 ? 'Slide left!' : 'Slide right!', true];
  if (!run.pressed && !run.v) return [run.stitches.length < 12 ? 'Hold to sew.' : 'Keep holding!', false];
  return [run.seam === 0 && s < 0.9 ? 'Slide to turn the cloth!' : '', false];
}

/** Pixels of the thumb that turn the cloth by one radian (57 degrees). The same on every phone. More is calmer: Scott found the first version too sensitive. */
const TURNS = 110;

interface Props { game: Game; room: SewingRoom; paused: boolean; onPause: () => void }

/** The monitor in the sewing room, filling the screen. The machine runs for as long as a finger is down, and the cloth turns around the needle as that finger slides. */
export function SewView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const boxes = useRef<HTMLSpanElement>(null);
  const straight = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<SewRun | null>(null);
  const finger = useRef<{ id: number; x: number } | null>(null);
  Object.assign(window, { attic: { sew: game.sew, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { sew } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (sew && (still || sew.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!sew || shown === 0) return;
      showClock(el, bar.current!, clock.current!, sew.secondsLeft, sew.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; }, look = sew.stitches.length ? sew.straight : 1, gauge = straight.current!.closest('.gauge')!;
      put(straight.current!, sew.stitches.length ? `${Math.round(look * 100)}%` : '–'); gauge.classList.toggle('poor', look < LOOSE); gauge.classList.toggle('good', sew.stitches.length > 0 && look >= CLEAN);
      [...boxes.current!.children].forEach((e, i) => { const v = sew.each[i], look = v === undefined ? (i === sew.seam && sew.phase !== 'done' ? 'now' : '') : v < LOOSE ? 'poor' : 'good'; if (e.className !== look) e.className = look; });
      el.classList.toggle('parked', sew.called > 0.3 && !sew.late || sew.called > 1.2);
      const [words, bad] = advice(sew);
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
    const { sew } = game;
    if (!sew || sew.called > 0 || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    sew.pull(room.pick(sew, e.clientX, e.clientY)); // a second finger can do this while the first one sews
    if (finger.current) return;
    follow(e.currentTarget, e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX }; sew.hold(true);
  };
  const move = (e: PointerEvent) => { const f = finger.current; if (f?.id !== e.pointerId || paused) return; game.sew?.slide((e.clientX - f.x) / TURNS); f.x = e.clientX; };
  const lift = (e: PointerEvent) => { if (finger.current?.id === e.pointerId) { finger.current = null; game.sew?.hold(false); } };

  const run = kept.current = game.sew ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench sewing" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Four pieces are sewn onto a flag. Hold the space bar to run the machine, turn the cloth with the left and right arrow keys so that the needle stays on the line, press Enter to pull out the next pin, and press it again to salute the flag." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Flag away' : 'Sew the flag'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Pieces</small><span ref={boxes}>{PIECES.map((p) => <i key={p} />)}</span></span>
        <span className="gauge"><small>Straight</small><b ref={straight}>–</b></span>
      </div>
      {run?.ready && <div className="foot"><button type="button" className="salute" onClick={() => run.salute()}>Salute the flag</button></div>}
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
