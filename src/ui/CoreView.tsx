import { useEffect, useRef, type PointerEvent } from 'react';
import { OPENS, type CoreRun } from '../game/core';
import type { Game } from '../game/game';
import type { Armory } from '../scene/armory';
import { showClock } from './clock';
import { tallyOf } from './core';
import { purr } from './sound';

interface Props { game: Game; armory: Armory; paused: boolean; onPause: () => void }

/** What to do about it, in a few words, and whether it is bad news. */
function advice(run: CoreRun): [string, boolean] {
  const { time: t, zone } = run, hit = run.touches.at(-1), left = run.rules.nerves - run.touches.length;
  if (run.phase === 'done') return [run.end === 'boom' && t < run.doneAt + 0.8 ? 'Uh-oh.' : '', true];
  if (hit && t < hit.at + 1.5) return [left === 1 ? 'One more touch and it goes off!' : hit.by === 'spark' ? 'Not through the spark!' : hit.by === 'vane' ? 'Watch the blade!' : hit.by === 'rod' ? 'Push the rod it leans on!' : 'Do not touch the metal!', true];
  if (run.phase === 'rods') return !run.notches ? !run.lean ? ['It is in!', false] : ['It leans! Tap the rod on that side.', false] : [run.needed - run.notches < 3 ? 'Nearly there!' : 'Push it back!', false];
  if (t < OPENS) return ['', false];
  if (!run.moved) return ['Drag anywhere to carry the star.', false];
  if (zone === 3) return ['Now into the middle.', false];
  if (run.spark(zone).now === 'on') return ['Wait for the spark.', false];
  return zone ? ['Find the next gap.', false] : ['In through a gap. Do not touch metal.', false];
}

/** The bomb's own monitor, filling the screen. A finger anywhere on it carries the star, and later taps the rods. */
export function CoreView({ game, armory, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const nerves = useRef<HTMLSpanElement>(null);
  const stage = useRef<HTMLSpanElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<CoreRun | null>(null);
  const finger = useRef<{ id: number; x: number; y: number } | null>(null);
  Object.assign(window, { hellbomb: { core: game.core, armory } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), had = '';
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { core }, paused: p } = live.current;
      const near = core?.open && core.phase === 'carry' ? Math.max(0, 1 - core.nearest().d / 0.4) : core?.lean ? Math.max(0, core.lean.far * 1.4 - 0.4) : 0;
      purr(!!core && !p && core.open, near, core?.heat ?? 0);
      shown = Math.max(0, Math.min(1, shown + dt * (core && (still || core.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!core || shown === 0) return;
      showClock(el, bar.current!, clock.current!, core.secondsLeft, core.seconds, 4);
      const now_ = `${core.touches.length}/${core.rules.nerves}/${core.zone}/${core.phase}/${core.notches}/${core.seed}`;
      if (now_ !== had) {
        had = now_;
        nerves.current!.replaceChildren(...Array.from({ length: core.rules.nerves }, (_, i) => { const d = document.createElement('i'); d.className = i < core.touches.length ? 'spent' : ''; return d; }));
        stage.current!.innerHTML = core.phase === 'carry' ? `Ring <b>${Math.min(3, core.zone + 1)}</b><small> of 3</small>` : `Rods <b>${core.notches}</b><small> of ${core.needed}</small>`;
        el.classList.toggle('dire', core.touches.length === core.rules.nerves - 1 && !core.end);
        el.classList.toggle('rodding', core.phase === 'rods');
        el.classList.toggle('parked', core.phase === 'done');
        el.classList.toggle('lost', core.end === 'boom');
      }
      const [words, bad] = advice(core);
      if (hint.current!.textContent !== words) hint.current!.textContent = words;
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { armory.clear = { top: top.current!.getBoundingClientRect().bottom + 4, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); purr(false, 0, 0); };
  }, [armory]);

  const down = (e: PointerEvent) => {
    const { core } = game;
    if (!core || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    if (core.phase === 'rods') { const at = armory.toBomb(e.clientX, e.clientY, 0.4); return core.pushAt(Math.atan2(at.y, at.x)); }
    if (finger.current) return;
    root.current!.setPointerCapture(e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  // The star goes as far as the finger does, wherever the finger is, so that the hand is never in front of it.
  const move = (e: PointerEvent) => {
    const f = finger.current, { core } = game;
    if (!f || f.id !== e.pointerId || !core || paused) return;
    core.drag((e.clientX - f.x) * armory.units, -(e.clientY - f.y) * armory.units);
    f.x = e.clientX; f.y = e.clientY;
  };
  const up = (e: PointerEvent) => { if (finger.current?.id === e.pointerId) finger.current = null; };

  const run = kept.current = game.core ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result, game.ships) : null;
  return (
    <div className="bench coring" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Carry the star into the middle of the bomb without touching metal. Arrow keys move it, and then the number keys push the rods, clockwise from the top." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{run?.end === 'boom' ? (said ? 'New ship' : 'Oh no') : said ? 'Bomb away' : 'Prepare the Hellbomb'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="nerves"><small>Star </small><span ref={nerves} /></span>
        <span className="worth" ref={stage} />
      </div>
      {said && <div className={`verdict${run!.end === 'armed' ? '' : ' bad'}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
