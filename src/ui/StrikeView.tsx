import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game, Strike } from '../game/game';
import { LaserRun } from '../game/laser';
import { RailRun } from '../game/rail';
import { LANES, RhythmRun, type Note } from '../game/rhythm';
import { SalvoRun } from '../game/salvo';
import { INTRO, type Diver, type StrikeKind } from '../game/skirmish';
import type { Battlefield } from '../scene/battlefield';
import { ArrowGlyph } from './ArrowGlyph';
import { hum } from './sound';
import { STRIKES, burnedLine } from './strikes';

const SLIDE_GAIN = 1.5; // the aim point moves further than the thumb, so you never run out of screen
const TAP_PX = 10;

/** Moves the falling arrows, lights the pads, and shows how the last tap went. */
function drop(run: RhythmRun, notes: HTMLElement, pads: HTMLElement, call: HTMLElement, top: HTMLElement): void {
  const { time, rules } = run, from = top.getBoundingClientRect().bottom, pad = pads.getBoundingClientRect(), line = pad.top + pad.height / 2;
  run.notes.forEach((n, i) => {
    const el = notes.children[i] as HTMLElement | undefined;
    if (!el) return;
    const left = n.at - time, since = time - n.judgedAt, hit = n.judged && n.judged !== 'miss';
    const seen = left < rules.fall && (n.judged ? since < 0.22 : true);
    el.style.display = seen ? '' : 'none';
    if (!seen) return;
    const y = hit ? line : Math.min(line + 26, from + (line - from) * (1 - left / rules.fall));
    el.style.transform = `translate(0, ${y}px) translate(0, -50%) scale(${hit ? 1 + since * 4 : 1})`;
    el.style.opacity = String(n.judged ? 1 - since / 0.22 : Math.min(1, (rules.fall - left) * 5));
    el.classList.toggle('hit', !!hit);
    el.classList.toggle('missed', n.judged === 'miss');
  });
  // The pads swell with the beat, so there is something to keep time by with the sound off.
  const beat = ((time - INTRO) * rules.bpm) / 60, pulse = beat > 0 && run.firing ? Math.max(0, 1 - (beat % 1) * 3) : 0;
  pads.style.transform = `scale(${1 + pulse * 0.035})`;
  const { call: last } = run, age = last ? time - last.at : 9;
  LANES.forEach((_, i) => { (pads.children[i] as HTMLElement).className = last?.lane === i && age < 0.16 ? (last.text === 'Perfect' ? 'best' : last.good ? 'good' : 'bad') : ''; });
  call.style.opacity = String(Math.max(0, Math.min(1, (0.6 - age) * 5)));
  if (!last || age > 0.6) return;
  if (call.textContent !== last.text) call.textContent = last.text;
  call.className = `call l${last.lane}${last.text === 'Perfect' ? ' best' : last.good ? '' : ' bad'}`;
  call.style.transform = `translateY(${-8 * Math.min(1, age * 5)}px) scale(${1 + 0.3 * Math.max(0, 1 - age * 8)})`;
}

interface Props { game: Game; field: Battlefield; paused: boolean; onPause: () => void }

/** The gunship monitor, filling the screen. Slide to steer the laser; tap for everything else. */
export function StrikeView({ game, field, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const load = useRef<HTMLSpanElement>(null);
  const answer = useRef<HTMLSpanElement>(null);
  const lanes = useRef<HTMLDivElement>(null);
  const falling = useRef<HTMLDivElement>(null);
  const pads = useRef<HTMLDivElement>(null);
  const call = useRef<HTMLParagraphElement>(null);
  const shownNotes = useRef<Note[]>([]);
  const clock = useRef<HTMLElement>(null);
  const shownSquad = useRef<Diver[]>([]);
  const shownKind = useRef<StrikeKind>('laser');
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const finger = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);

  useEffect(() => {
    const el = root.current!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), run: Strike | null = null;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: g, paused: p } = live.current;
      if (g.run) run = g.run;
      const beam = g.run instanceof LaserRun ? g.run : null;
      hum(!!beam?.firing && !p, !!beam?.biting);
      // The readouts come up as the camera reaches the monitor, and go first when it pulls back.
      const wanted = !!g.run && (still || g.run.time > 0.7);
      shown = Math.max(0, Math.min(1, shown + dt * (wanted ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      bar.current!.style.transform = `scaleX(${run.secondsLeft / run.seconds})`;
      clock.current!.textContent = run.secondsLeft.toFixed(1);
      if (load.current && run instanceof SalvoRun) {
        load.current.style.transform = `scaleX(${run.loaded})`;
        load.current.classList.toggle('ready', run.loaded === 1);
      }
      if (run instanceof RhythmRun && falling.current && pads.current && call.current) drop(run, falling.current, pads.current, call.current, top.current!);
      if (!g.run) return;
      if (g.run.push.x || g.run.push.y) field.pointer = true;
      if (answer.current && g.run instanceof RailRun) {
        const { largest } = g.run, at = field.labelAt(g.run, largest.x, largest.y, 7);
        answer.current.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`;
      }
      field.tagsAt(g.run).forEach((at, i) => { (tags.current!.children[i] as HTMLElement).style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`; });
    };
    raf = requestAnimationFrame(frame);
    // The field is framed to fit between the readouts, wherever this phone puts them.
    const measure = () => { field.clear = { top: top.current!.getBoundingClientRect().bottom + 6, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 6 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); hum(false, false); };
  }, [field]);

  /** Everything but the laser fires where you touch, the moment you touch. */
  const shoot = (e: PointerEvent) => {
    const { run } = game;
    if (!run || run instanceof LaserRun || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    if (run instanceof RhythmRun) {
      const b = lanes.current!.getBoundingClientRect(), lane = Math.floor(((e.clientX - b.left) / b.width) * 4);
      run.tap(Math.max(0, Math.min(3, lane)));
      return;
    }
    field.pointer = e.pointerType === 'mouse';
    const p = field.toGround(e.clientX, e.clientY, run);
    run.aimAt(p.x, p.y);
    run.fire();
  };
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (game.run && game.run.kind !== 'laser') return shoot(e);
    if (finger.current || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
  };
  const move = (e: PointerEvent) => {
    const { run } = game;
    if (!run || paused) return;
    if (e.pointerType === 'mouse') { field.pointer = true; const p = field.toGround(e.clientX, e.clientY, run); run.aimAt(p.x, p.y); return; }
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
  const kind = shownKind.current = run?.kind ?? shownKind.current;
  const done = run ? run.ended : true;
  const notes = shownNotes.current = run instanceof RhythmRun ? run.notes : shownNotes.current;
  const words = STRIKES[kind], verdict = r && done ? words.verdict(r) : null;
  return (
    <div className={`strike ${kind}`} ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label={words.title}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className="glass" aria-hidden="true" />
      <div ref={tags} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <span key={i} className={`tag p${i + 1}${squad[i]?.burnedAt != null ? ' lost' : ''}`}>{squad[i]?.tag}</span>)}
      </div>
      {r?.rail && !r.rail.right && done && <span ref={answer} className="tag biggest">Biggest</span>}
      {kind === 'rhythm' && (
        <div className="lanes" ref={lanes} aria-hidden="true">
          <p className="call" ref={call} />
          <div className="pads" ref={pads}>{LANES.map((dir) => <span key={dir}><ArrowGlyph dir={dir} /></span>)}</div>
          <div ref={falling}>{notes.map((n, i) => <span key={i} className={`note l${n.lane}`}><ArrowGlyph dir={LANES[n.lane]} /></span>)}</div>
        </div>
      )}
      <div className="top" ref={top}>
        <strong>{words.title}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        {kind !== 'rail' && <strong>{r?.destroyed ?? 0}<small> of {r?.total ?? 0} destroyed</small></strong>}
        {r && !done && <span className={kind === 'rail' ? 'order' : ''}>{r.burned.length ? burnedLine(r) : run instanceof RhythmRun && run.streak > 3 ? `${run.streak} in a row` : words.hint}</span>}
        {kind === 'salvo' && <span className="load"><span ref={load} /></span>}
      </div>
      {verdict && (
        <div className={`verdict${kind === 'rail' ? ' low' : ''}`} role="status">
          <h2>{verdict.title}</h2>
          <p>{verdict.line}</p>
        </div>
      )}
    </div>
  );
}
