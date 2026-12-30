import { useEffect, useRef, type PointerEvent } from 'react';
import type { CatchRun } from '../game/catch';
import type { Game } from '../game/game';
import type { Well } from '../scene/well';
import { tallyOf } from './catch';
import { showClock } from './clock';

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: CatchRun): [string, boolean] {
  const { time: t, hurt } = run;
  if (!run.open) return ['', false];
  if (run.phase === 'chief') return run.saved ? ['Good as new!', false] : run.chief?.missed ? ['That was the chief.', true] : [run.chief ? 'Catch the chief!' : 'Careful up there...', false];
  if (hurt && t < hurt.until) return [hurt.by === 'gas' ? 'Gas!' : hurt.by === 'zap' ? 'Bzzzt!' : hurt.by === 'bang' ? 'That one was live.' : 'Dropped one!', true];
  if (run.muddled) return ['Dizzy! They run the wrong way!', true];
  const junk = run.flying.find((q) => q.kind === 'junk' && !q.missed);
  if (junk) return junk.bounces ? ['That is not a shell!', true] : [`Not a shell! Let it drop.`, false];
  return [run.shells < 2 && run.dropped < 3 ? 'Slide the sheet under the shells.' : t - run.dip.at < 0.8 && Math.abs(run.dip.off) <= run.rules.perfect ? 'Dead center!' : '', false];
}

interface Props { game: Game; well: Well; paused: boolean; onPause: () => void }

/** The monitor in the shell shaft, filling the screen. The sheet goes where the finger is. */
export function CatchView({ game, well, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const shells = useRef<HTMLElement>(null);
  const dropped = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<CatchRun | null>(null);
  const finger = useRef<number | null>(null);
  Object.assign(window, { shaft: { sheet: game.sheet, well } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { sheet } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (sheet && (still || sheet.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!sheet || shown === 0) return;
      showClock(el, bar.current!, clock.current!, sheet.secondsLeft, sheet.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(shells.current!, String(sheet.shells)); put(dropped.current!, String(sheet.dropped));
      el.classList.toggle('parked', sheet.called > 0.3);
      el.classList.toggle('gassed', sheet.muddled);
      const [words, bad] = advice(sheet);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { well.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [well]);

  const press = (e: PointerEvent) => {
    if (!game.sheet || game.sheet.called > 0 || paused || e.button !== 0 || (e.target as Element).closest('button')) return; // the newest finger is the one that counts
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = e.pointerId; game.sheet.aim(well.toShaft(e.clientX));
  };
  const move = (e: PointerEvent) => { if (finger.current === e.pointerId && !paused) game.sheet?.aim(well.toShaft(e.clientX)); };
  const lift = (e: PointerEvent) => { if (finger.current === e.pointerId) finger.current = null; };

  const run = kept.current = game.sheet ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench catching" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Two crew members with a sheet catch the shells that fall down the shaft. The left and right arrow keys move them." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Mortar away' : run?.what === 'emsmortar' ? 'EMS shells coming' : run?.what === 'gasmortar' ? 'Gas shells coming' : 'Shells coming'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Shells</small><b><i ref={shells}>0</i> of {run?.total ?? 0}</b></span>
        <span className="gauge"><small>Dropped</small><b><i ref={dropped}>0</i></b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
