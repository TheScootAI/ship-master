import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { LOCKS, OPENS, type ParryRun } from '../game/parry';
import type { ShieldRing } from '../scene/shieldring';
import { tallyOf } from './parry';
import { follow } from './touches';

/** What to do about it, in a few words, and whether it is bad news. */
export function advice(run: ParryRun): [string, boolean] {
  const { time: t, hot, volley, since } = run;
  if (since > 0) return ['', false];
  if (t >= run.sheetAt) return t < run.sheetAt + LOCKS ? ['What is under the sheet?', false] : ['That one has a rocket!', true];
  if (t < OPENS) return ['Point him at the one that lights up', false];
  if (t - run.hurtAt < 0.9) return ['It got past the shield!', true];
  const now = hot.find((h) => h.firing), next = hot.find((h) => !h.firing);
  if (now && next) return ['Hold it, and then the next one!', false];
  if (now) return ['Hold it there!', false];
  if (next) return run.covers(next.spot) ? ['Brace!', false] : [volley!.guns.length > 1 ? 'Two at once! Turn him!' : 'Turn him!', false];
  return ['Get ready', false];
}

interface Props { game: Game; room: ShieldRing; paused: boolean; onPause: () => void }

/** The ring of sentries, filling the screen. He turns to the one under your finger. */
export function ParryView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const tests = useRef<HTMLElement>(null);
  const stops = useRef<HTMLElement>(null);
  const live = useRef({ game });
  live.current = { game };
  const kept = useRef<ParryRun | null>(null);
  const finger = useRef(-1);
  Object.assign(window, { shields: { parry: game.parry, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { parry } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (parry && (still || parry.time > 0.4) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!parry || shown === 0) return;
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(tests.current!, `${Math.min(parry.total, Math.max(1, parry.volleys.length))} of ${parry.total}`);
      put(stops.current!, `${parry.stopped}`);
      el.classList.toggle('parked', parry.since > 0);
      const [words, bad] = advice(parry);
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

  const turn = (e: PointerEvent) => { const spot = room.spotAt(e.clientX, e.clientY); if (spot >= 0) game.parry!.face(spot); };
  const press = (e: PointerEvent) => {
    if (!game.parry || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault(); follow(e.currentTarget, e.pointerId); finger.current = e.pointerId; turn(e);
  };
  const move = (e: PointerEvent) => { if (game.parry && !paused && finger.current === e.pointerId && e.buttons) turn(e); };

  const run = kept.current = game.parry ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench parrying" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Somebody with a shield stands in a ring of sentries. Turn him with the left and right arrow keys to the sentry that lights up, before it fires." onPointerDown={press} onPointerMove={move}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Shield away' : 'Test the shield'}</strong>
        <button type="button" onClick={onPause}>Pause</button>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Test</small><b><i ref={tests} /></b></span>
        <span className="gauge"><small>Stopped</small><b><i ref={stops} /></b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
