import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import type { Diver, LaserRun } from '../game/laser';
import type { Battlefield } from '../scene/battlefield';
import { hum } from './sound';

const SLIDE_GAIN = 1.5; // the aim point moves further than the thumb, so you never run out of screen
const TAP_PX = 10;

interface Props { game: Game; field: Battlefield; paused: boolean; onPause: () => void }

/** "Almo", "Almo and Axeboy", "Almo, UncleBob and Axeboy". */
export const names = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);

/** The gunship monitor, filling the screen. Slide anywhere to steer the laser. */
export function LaserView({ game, field, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const shownSquad = useRef<Diver[]>([]);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const finger = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);

  useEffect(() => {
    const el = root.current!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), run: LaserRun | null = null;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: g, paused: p } = live.current;
      if (g.run) run = g.run;
      hum(!!g.run?.firing && !p, !!g.run?.biting);
      // The readouts come up as the camera reaches the monitor, and go first when it pulls back.
      const wanted = !!g.run && (still || g.run.time > 0.7);
      shown = Math.max(0, Math.min(1, shown + dt * (wanted ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      bar.current!.style.transform = `scaleX(${run.secondsLeft / run.rules.seconds})`;
      clock.current!.textContent = run.secondsLeft.toFixed(1);
      if (!g.run) return;
      field.tagsAt(g.run).forEach((at, i) => { (tags.current!.children[i] as HTMLElement).style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`; });
    };
    raf = requestAnimationFrame(frame);
    // The field is framed to fit between the readouts, wherever this phone puts them.
    const measure = () => { field.clear = { top: top.current!.getBoundingClientRect().bottom + 6, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 6 }; };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(top.current!); ro.observe(bottom.current!); ro.observe(el);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); hum(false, false); };
  }, [field]);

  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (finger.current || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
  };
  const move = (e: PointerEvent) => {
    const { run } = game;
    if (!run || paused) return;
    if (e.pointerType === 'mouse') { const p = field.toGround(e.clientX, e.clientY, run); run.aimAt(p.x, p.y); return; }
    const f = finger.current;
    if (!f || f.id !== e.pointerId) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY; f.moved += Math.hypot(dx, dy);
    const k = field.metersPerPixel * SLIDE_GAIN;
    run.slide(dx * k, dy * k);
  };
  const end = (e: PointerEvent) => {
    const f = finger.current;
    if (!f || f.id !== e.pointerId) return;
    finger.current = null;
    if (e.type !== 'pointerup' || f.moved > TAP_PX || !game.run || paused) return;
    const p = field.toGround(e.clientX, e.clientY, game.run);
    game.run.aimAt(p.x, p.y);
  };

  const { run } = game;
  const r = run?.result ?? game.lastRun;
  const squad = shownSquad.current = run?.divers ?? shownSquad.current; // stays up while the view fades
  const done = run ? run.ended : true;
  return (
    <div className="laser" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Orbital Laser"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className="glass" aria-hidden="true" />
      <div ref={tags} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <span key={i} className={`tag p${i + 1}${squad[i]?.burnedAt != null ? ' lost' : ''}`}>{squad[i]?.tag}</span>)}
      </div>
      <div className="top" ref={top}>
        <strong>Orbital Laser</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <strong>{r?.destroyed ?? 0}<small> of {r?.total ?? 0} destroyed</small></strong>
        {r && !done && <span>{r.burned.length ? `You burned ${names(r.burned)}!` : 'Slide anywhere to steer. Don\'t burn the divers.'}</span>}
      </div>
      {r && done && (
        <div className="verdict" role="status">
          <h2>{r.destroyed === r.total ? 'Area clear' : r.score >= 0.7 ? 'Good burn' : r.score >= 0.35 ? 'Some got away' : 'Nice light show'}</h2>
          <p>{r.burned.length ? `${names(r.burned)} ${r.burned.length > 1 ? 'were not targets' : 'was not a target'}.` : `${r.diver} thinks it aims itself.`}</p>
        </div>
      )}
    </div>
  );
}
