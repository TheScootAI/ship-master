import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import type { FlingRun } from '../game/fling';
import type { Gallery } from '../scene/gallery';
import { showClock } from './clock';
import { tallyOf } from './fling';
import { strain } from './sound';

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: FlingRun): [string, boolean] {
  const { time: t } = run, last = run.flights.at(-1);
  if (run.called > 0.15) return [`${run.diver} needs the gun!`, true];
  if (!run.open || run.down === run.total) return ['', false];
  if (run.held) return run.flights.length < 2 ? [run.pull < 0.08 ? 'Pull down.' : 'Aim, and let go!', false] : ['', false];
  if (last && t > last.lands && t < last.lands + 1) {
    if (last.tank) return ['Through it!', false];
    const near = [...run.standing].sort((a, b) => Math.hypot(a.x - last.x, a.z - last.z) - Math.hypot(b.x - last.x, b.z - last.z))[0];
    if (!near) return ['Missed.', true];
    const deep = near.z - last.z;
    return [Math.abs(deep) > run.rules.near[1] ? (deep > 0 ? 'Too short. Pull further.' : 'Too far. Pull less.') : near.speed ? 'Aim where it is going.' : near.x > last.x ? 'Too far left.' : 'Too far right.', true];
  }
  return [run.flights.length ? '' : 'Pull down, aim, and let go.', false];
}

interface Props { game: Game; gallery: Gallery; paused: boolean; onPause: () => void }

/** The monitor in the long hall, filling the screen. A sling: pull down from anywhere, and let go. */
export function FlingView({ game, gallery, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const down = useRef<HTMLElement>(null);
  const record = useRef<HTMLElement>(null);
  const band = useRef<SVGSVGElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<FlingRun | null>(null);
  const finger = useRef<{ id: number; x: number; y: number; deep: number; wide: number } | null>(null);
  Object.assign(window, { catapult: { fling: game.fling, gallery } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { fling }, paused: p } = live.current;
      strain(!!fling?.held && !p, fling?.pull ?? 0, false);
      shown = Math.max(0, Math.min(1, shown + dt * (fling && (still || fling.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!fling || shown === 0) return;
      showClock(el, bar.current!, clock.current!, fling.secondsLeft, fling.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(down.current!, String(fling.down)); put(record.current!, String(Math.round(Math.max(0, ...fling.flights.filter((f) => fling.time >= f.lands).map((f) => Math.hypot(f.x, f.z))))));
      el.classList.toggle('parked', fling.leaving > 0);
      band.current!.classList.toggle('on', fling.held && !!finger.current);
      const [words, bad] = advice(fling);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { gallery.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); strain(false, 0, false); };
  }, [gallery]);

  /** The rubber band from where the finger came down to where it is. */
  const stretch = (x: number, y: number) => {
    const f = finger.current!, [line, dot] = [band.current!.querySelector('path')!, band.current!.querySelector('circle.thumb')!], from = band.current!.querySelector('circle.from')!;
    line.setAttribute('d', `M${f.x} ${f.y}L${x} ${y}`); dot.setAttribute('cx', String(x)); dot.setAttribute('cy', String(y)); from.setAttribute('cx', String(f.x)); from.setAttribute('cy', String(f.y));
  };
  const press = (e: PointerEvent) => {
    if (!game.fling?.open || paused || e.button !== 0 || (e.target as Element).closest('button') || finger.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    // A pull that starts low on the glass has less room, so it counts for more.
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, deep: Math.max(110, Math.min(innerHeight * 0.32, innerHeight - e.clientY - 24)), wide: innerWidth * 0.3 };
    stretch(e.clientX, e.clientY); game.fling.draw(0, 0);
  };
  const move = (e: PointerEvent) => {
    const f = finger.current;
    if (f?.id !== e.pointerId || !game.fling || paused) return;
    stretch(e.clientX, e.clientY); game.fling.draw((e.clientY - f.y) / f.deep, (f.x - e.clientX) / f.wide);
  };
  const lift = (e: PointerEvent) => { if (finger.current?.id !== e.pointerId) return; finger.current = null; if (!paused) game.fling?.release(); };
  const lose = (e: PointerEvent) => { if (finger.current?.id !== e.pointerId) return; finger.current = null; game.fling?.cancel(); };

  const run = kept.current = game.fling ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench flinging" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="The crew plays with the gun. The down arrow pulls it back, left and right aim, and Enter lets go." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lose}>
      <div className="glass" aria-hidden="true" />
      <svg className="band" ref={band} aria-hidden="true"><path /><circle className="from" r="7" /><circle className="thumb" r="24" /></svg>
      <div className="top" ref={top}>
        <strong>{said ? 'Gun away' : 'Fun with the gun'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Tanks</small><b><i ref={down}>0</i> of {run?.total ?? 0}</b></span>
        <span className="gauge"><small>Record</small><b><i ref={record}>0</i> m</b></span>
      </div>
      {said && <div className={`verdict${run!.down < run!.total * 0.6 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
