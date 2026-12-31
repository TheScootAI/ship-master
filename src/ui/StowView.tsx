import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { CANS, type StowRun } from '../game/stow';
import type { Stage } from '../scene/stage';
import { showClock } from './clock';
import { count } from './feed';
import { advice, GUN_NAMES, tallyOf } from './stow';
import { follow } from './touches';

interface Props { game: Game; benches: Pick<Stage, 'canbench'>; paused: boolean; onPause: () => void }
const GAIN = 1.25; // the belt goes a little farther than the finger
const HELD = 0.7; // a finger that was still folding when the can was full cuts nothing for so long

/** The monitor over the bench where belts are folded into cans, filling the screen. One finger, anywhere: sideways it folds, up and down it flicks, and across the belt it cuts. */
export function StowView({ game, benches, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const cans = useRef<HTMLElement>(null);
  const rounds = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<StowRun | null>(null);
  const run = kept.current = game.stow ?? kept.current; // stays up while the view fades
  /** The finger that counts: where it is, where it came down, and when that was. */
  const finger = useRef<{ id: number; x: number; y: number; from: { x: number; y: number }; at: number } | null>(null);
  Object.assign(window, { strip: { stow: game.stow, bench: () => benches.canbench } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { stow } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (stow && (still || stow.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!stow || shown === 0) return;
      benches.canbench.clear = clear.current;
      showClock(el, bar.current!, clock.current!, stow.secondsLeft, stow.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(cans.current!, String(stow.filled)); put(rounds.current!, count(stow.loaded));
      el.classList.toggle('parked', stow.called > 0.3);
      const [words, bad] = advice(stow);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad); hint.current!.classList.toggle('stop', !bad && stow.phase !== 'fold' && stow.phase !== 'shut');
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { clear.current = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [benches]);
  const clear = useRef({ top: 74, bottom: 120 });

  const press = (e: PointerEvent) => { // the newest finger is the one that works
    const { stow } = game;
    if (!stow || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault(); follow(e.currentTarget, e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: { x: e.clientX, y: e.clientY }, at: stow.time };
  };
  const move = (e: PointerEvent) => {
    const f = finger.current, { stow } = game;
    if (!f || f.id !== e.pointerId || !stow || paused) return;
    const to = { x: e.clientX, y: e.clientY }, was = { x: f.x, y: f.y }; f.x = to.x; f.y = to.y;
    if (stow.phase === 'cut') {
      if (f.at < stow.since && stow.time - stow.since < HELD) return;
      const up = benches.canbench.crossed(was, to); if (up >= 0 && Math.hypot(to.x - was.x, to.y - was.y) >= 4) stow.snip(up);
      return;
    }
    const half = benches.canbench.half / GAIN;
    stow.drag((to.x - was.x) / half, (was.y - to.y) / half);
  };
  const lift = (e: PointerEvent) => {
    const f = finger.current, { stow } = game;
    if (!f || f.id !== e.pointerId) return;
    finger.current = null;
    if (e.type === 'pointerup' && stow && !paused && stow.phase === 'cut' && f.at >= stow.since && Math.hypot(e.clientX - f.from.x, e.clientY - f.from.y) < 14) { const spot = { x: e.clientX, y: e.clientY }, up = benches.canbench.crossed(spot, spot); if (up >= 0) stow.snip(up); } // a tap on it will do
  };

  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench stowing" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="A long belt of bullets hangs over an ammunition can. Swipe left and right to fold it in, flick up and down when it is twisted, and swipe through the yellow link to cut it. The arrow keys fold and flick, and Enter cuts." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? `On its way to ${run!.diver}` : 'Fold in the belts'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Cans</small><b><i ref={cans}>0</i> of {CANS}</b></span>
        <span className="gauge"><small>{run ? GUN_NAMES[run.gun].replace('Heavy Machine', 'Heavy') : ''} rounds</small><b><i ref={rounds}>0</i> of {count(run?.total ?? 0)}</b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
