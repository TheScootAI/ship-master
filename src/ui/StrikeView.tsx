import { useEffect, useRef, type PointerEvent } from 'react';
import { BeatRun, type Note } from '../game/beat';
import type { Game, Strike } from '../game/game';
import { EagleRun } from '../game/eagle';
import { EmsRun } from '../game/ems';
import { HeavyRun } from '../game/heavy';
import { LaserRun } from '../game/laser';
import { MAKES, PelicanRun } from '../game/pelican';
import { PrecisionRun, hitReach } from '../game/precision';
import { RailRun } from '../game/rail';
import { NapalmRun } from '../game/napalm';
import { SalvoRun } from '../game/salvo';
import { StrafeRun } from '../game/strafe';
import { BOTS, type Diver, type StrikeKind } from '../game/skirmish';
import type { Battlefield } from '../scene/battlefield';
import { Belt, Lanes, drawBelt, drawLanes, laneAt } from './beats';
import { showClock } from './clock';
import { Cockpit, TUG, drawCockpit, stickFrom } from './cockpit';
import { Helm, drawHelm } from './Helm';
import { Scope, drawScope } from './Scope';
import { hum, jet, pelican, waves, winch } from './sound';
import { STRIKES, burnedLine, percent } from './strikes';

const SLIDE_GAIN = 1.5; // the aim point moves further than the thumb, so you never run out of screen
const TAP_PX = 10;
const FLICK = 44, FLICK_MOUSE = 90, FLICK_MS = 260; // pixels of upward swipe that pull her out of a dive, and how quick it has to be

interface Props { game: Game; field: Battlefield; paused: boolean; onPause: () => void }

/** The gunship monitor, filling the screen. Slide to steer the laser; tap for everything else. */
export function StrikeView({ game, field, paused, onPause }: Props) {
  Object.assign(window, { strike: game.run }); // for tests/browser.mjs, which has to know where to fly
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const load = useRef<HTMLSpanElement>(null);
  const ablaze = useRef<HTMLElement>(null);
  const answer = useRef<HTMLSpanElement>(null);
  const quarry = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const beats = useRef<HTMLDivElement>(null);
  const cockpit = useRef<HTMLDivElement>(null);
  const helm = useRef<HTMLDivElement>(null);
  const scope = useRef<HTMLDivElement>(null);
  const shownNotes = useRef<Note[]>([]);
  const shownPrey = useRef('');
  const clock = useRef<HTMLElement>(null);
  const shownSquad = useRef<Diver[]>([]);
  const shownKind = useRef<StrikeKind>('laser');
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const finger = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);

  const trail = useRef(new Map<number, { x: number; y: number; at: number }[]>()); // where each finger has been, this last moment
  const heights = useRef(new Map<number, number>()); // where each finger was when the bomb went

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
      const plane = g.run instanceof EagleRun ? g.run : null;
      if (p) plane?.lift();
      jet(!!plane && !p, Math.abs(plane?.plane.bank ?? 0) + (plane instanceof HeavyRun && plane.punchedAt !== null ? 2.4 * Math.max(0, 1 - Math.max(0, plane.time - plane.blowsAt - 1.2) / 1.8) : 0));
      const lift = g.run instanceof PelicanRun ? g.run : null, leaving = lift?.flown ? lift.time - (lift.releasedAt ?? lift.cutAt)! : 0;
      pelican(!!lift && !p && leaving < 2.6, lift ? 1 - lift.tilt + Math.hypot(lift.helm.x, lift.helm.y) * 0.3 : 0, leaving);
      winch(!!lift && !p && lift.task === 'lower' && lift.lowering);
      const tuner = g.run instanceof EmsRun ? g.run : null;
      waves(!!tuner?.tuning && !p, tuner?.yours, tuner?.band.theirs);
      // The readouts come up as the camera reaches the monitor, and go first when it pulls back.
      const wanted = !!g.run && (still || g.run.time > 0.7);
      shown = Math.max(0, Math.min(1, shown + dt * (wanted ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      showClock(el, bar.current!, clock.current!, run.secondsLeft, run.timed ? run.seconds : Infinity);
      clock.current!.parentElement!.style.visibility = run instanceof PelicanRun && run.flown ? 'hidden' : ''; // the hurry is over
      if (load.current && run instanceof SalvoRun) {
        load.current.style.transform = `scaleX(${run.loaded})`;
        load.current.classList.toggle('ready', run.loaded === 1);
      }
      if (ablaze.current && run instanceof NapalmRun) ablaze.current.textContent = percent(run.covered);
      if (run instanceof BeatRun && beats.current) { if (run.kind === 'rhythm') drawLanes(run, beats.current, top.current!.getBoundingClientRect().bottom); else drawBelt(run, beats.current); }
      if (scope.current && run instanceof EmsRun) drawScope(run, scope.current, still);
      if (!g.run) return;
      if (cockpit.current && g.run instanceof EagleRun) drawCockpit(g.run, cockpit.current, field, top.current!.getBoundingClientRect().bottom);
      if (helm.current && g.run instanceof PelicanRun) drawHelm(g.run, helm.current, field);
      if (g.run.push.x || g.run.push.y) field.pointer = true;
      if (quarry.current && trigger.current && g.run instanceof PrecisionRun) {
        const { target } = g.run, at = field.labelAt(g.run, target.x, target.y, hitReach(target) + 1);
        quarry.current.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`;
        quarry.current.style.visibility = g.run.landed ? 'hidden' : '';
        trigger.current.style.visibility = g.run.shot ? 'hidden' : '';
        trigger.current.classList.toggle('now', g.run.on && g.run.firing);
      }
      if (answer.current && g.run instanceof RailRun) {
        const { largest } = g.run, at = field.labelAt(g.run, largest.x, largest.y, 7);
        answer.current.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`;
      }
      field.tagsAt(g.run).forEach((at, i) => { if (g.run instanceof PelicanRun && (at.x < 24 || at.x > innerWidth - 24)) at.x = -999; (tags.current!.children[i] as HTMLElement).style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`; });
    };
    raf = requestAnimationFrame(frame);
    // The field is framed to fit between the readouts, wherever this phone puts them.
    const measure = () => { field.clear = { top: top.current!.getBoundingClientRect().bottom + 6, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 6 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); hum(false, false); jet(false, 0); pelican(false, 0, 0); winch(false); waves(false); };
  }, [field]);

  /** Everything but the laser fires where you touch, the moment you touch. */
  const shoot = (e: PointerEvent) => {
    const { run } = game;
    if (!run || run instanceof LaserRun || run instanceof EagleRun || run instanceof PelicanRun || run instanceof EmsRun || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    if (run instanceof BeatRun) { run.tap(run.kind === 'rhythm' ? laneAt(beats.current!, e.clientX) : 0); return; }
    if (run instanceof PrecisionRun) { run.fire(); return; } // it aims itself
    field.pointer = e.pointerType === 'mouse';
    const p = field.toGround(e.clientX, e.clientY, run);
    run.aimAt(p.x, p.y);
    run.fire();
  };
  const start = (e: PointerEvent<HTMLDivElement>) => {
    const { run } = game;
    if (run instanceof PelicanRun || run instanceof EmsRun) return; // the helm and the console have their own hands
    heights.current.set(e.pointerId, e.clientY);
    trail.current.set(e.pointerId, [{ x: e.clientX, y: e.clientY, at: e.timeStamp }]);
    if (run instanceof EagleRun) { if (e.pointerType === 'mouse' && e.button === 0 && !paused && !(e.target as Element).closest('button')) { e.currentTarget.setPointerCapture(e.pointerId); run.press(); return; } }
    else if (run && run.kind !== 'laser') return shoot(e);
    if (finger.current || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
  };
  const move = (e: PointerEvent) => {
    const { run } = game;
    if (!run || paused || run instanceof PelicanRun || run instanceof EmsRun) return;
    if (run instanceof HeavyRun) { // any swipe up or down pulls up, even one that starts on the button
      const from = heights.current.get(e.pointerId);
      if (!run.release || from === undefined) heights.current.set(e.pointerId, e.clientY);
      else if (Math.abs(e.clientY - from) > TUG) run.pull();
    }
    if (run instanceof StrafeRun && run.letGoAt !== null) { // quick and mostly straight up, so that steering or hammering never does it by accident
      const been = (trail.current.get(e.pointerId) ?? []).filter((q) => e.timeStamp - q.at < FLICK_MS), here = { x: e.clientX, y: e.clientY, at: e.timeStamp };
      trail.current.set(e.pointerId, [...been, here]);
      const far = e.pointerType === 'mouse' ? FLICK_MOUSE : FLICK, late = run.leg === 'pull';
      if (been.some((q) => { const up = q.y - here.y; return (late ? Math.abs(up) : up) > far && Math.abs(up) > Math.abs(q.x - here.x) * 1.2; })) run.pull(); // when it is time, a pull back on the stick will do as well
    }
    if (run instanceof EagleRun) { // a thumb steers from wherever it came down; a mouse by where it points
      if (e.pointerType === 'mouse') run.stick = stickFrom(e.clientX - innerWidth / 2, Math.min(innerWidth * 0.3, 260));
      else if (finger.current?.id === e.pointerId) run.stick = stickFrom(e.clientX - finger.current.x);
      return;
    }
    if (run instanceof PrecisionRun) return;
    if (e.pointerType === 'mouse') { field.pointer = true; const p = field.toGround(e.clientX, e.clientY, run); run.aimAt(p.x, p.y); return; }
    const f = finger.current;
    if (!f || f.id !== e.pointerId) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY; f.moved += Math.hypot(dx, dy);
    const k = field.metersPerPixel * SLIDE_GAIN;
    run.slide(dx * k, dy * k);
  };
  const end = (e: PointerEvent) => {
    if (game.run instanceof EagleRun && e.pointerType === 'mouse') game.run.lift();
    const f = finger.current;
    if (!f || f.id !== e.pointerId) return;
    finger.current = null;
    if (game.run instanceof EagleRun) { game.run.stick = 0; return; } // let go and it levels out
    if (e.type !== 'pointerup' || f.moved > TAP_PX || !game.run || paused) return;
    const p = field.toGround(e.clientX, e.clientY, game.run);
    game.run.aimAt(p.x, p.y);
  };

  const { run } = game;
  const r = run?.result ?? game.lastRun;
  const squad = shownSquad.current = run?.divers ?? shownSquad.current; // stays up while the view fades
  const kind = shownKind.current = run?.kind ?? shownKind.current;
  const done = run ? run.ended : true;
  const prey = shownPrey.current = run instanceof PrecisionRun ? BOTS[run.target.kind].name : shownPrey.current;
  const fire = () => { if (game.run instanceof PrecisionRun && !paused) game.run.fire(); };
  const single = kind === 'rail' || kind === 'precision'; // one shot, so nothing to count
  const notes = shownNotes.current = run instanceof BeatRun ? run.notes : shownNotes.current;
  const barrage = kind === 'salvo' || kind === 'salvo120' || kind === 'napalm';
  const flown = kind in MAKES;
  const sky = kind === 'eagle' || kind === 'heavy' || kind === 'cluster' || kind === 'smoke' || kind === 'gas' || kind === 'rockets' || kind === 'strafe';
  const words = STRIKES[kind], verdict = r && done ? words.verdict(r) : null;
  return (
    <div className={`strike ${kind}${sky && kind !== 'eagle' ? ' eagle' : ''}${flown ? ' lift' : ''}`} ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label={words.title}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className="glass" aria-hidden="true" />
      <div ref={tags} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <span key={i} className={`tag p${i + 1}${squad[i]?.burnedAt != null ? ' lost' : ''}`}>{squad[i]?.tag}</span>)}
      </div>
      {r?.rail && !r.rail.right && done && <span ref={answer} className="tag biggest">Biggest</span>}
      {kind === 'precision' && <span ref={quarry} className="tag quarry" aria-hidden="true">{prey}</span>}
      {kind === 'precision' && <button type="button" className="drop fire" ref={trigger} onPointerDown={(e) => { e.preventDefault(); fire(); }} onClick={fire}>Fire</button>}
      {kind === 'rhythm' && <Lanes ref={beats} notes={notes} />}
      {kind === 'gatling' && <Belt ref={beats} notes={notes} />}
      {sky && <Cockpit ref={cockpit} onPress={() => { if (game.run instanceof EagleRun && !paused) game.run.press(); }} onLift={() => { if (game.run instanceof EagleRun) game.run.lift(); }} />}
      {kind === 'ems' && <Scope ref={scope} game={game} paused={paused} />}
      {flown && <Helm ref={helm} game={game} field={field} paused={paused} />}
      <div className="top" ref={top}>
        <strong>{words.title}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        {run instanceof SalvoRun && run.left < Infinity && <span className="count"><b>{run.left}</b> {run.left === 1 ? 'shell' : 'shells'} left</span>}
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        {flown && <strong>{r?.destroyed ?? 0}<small> shot down</small></strong>}
        {kind === 'ems' && <strong>{(r?.ems?.stopped || r?.ems?.matched) ?? 0}<small> of {r?.total ?? 0} {run instanceof EmsRun && run.time < run.landsAt ? 'matched' : 'stopped'}</small></strong>}
        {kind === 'napalm' && <strong><b ref={ablaze}>0%</b><small> on fire</small></strong>}
        {kind === 'smoke' && <strong>{r?.smoke?.across ?? 0}<small> of {r?.smoke?.squad ?? 4} across</small></strong>}
        {kind === 'gas' && <strong>{r?.gas?.gassed ?? 0}<small> of {r?.total ?? 0} gassed</small></strong>}
        {kind === 'rockets' && <strong>{r?.rockets?.got ?? 0}<small> of {r?.rockets?.marks ?? 3} big ones</small></strong>}
        {!single && !flown && kind !== 'ems' && kind !== 'napalm' && kind !== 'smoke' && kind !== 'gas' && kind !== 'rockets' && <strong>{r?.destroyed ?? 0}<small> of {r?.total ?? 0} destroyed</small></strong>}
        {r && !done && !(run instanceof EmsRun && run.sentAt !== null) && <span className={single ? 'order' : ''}>{r.burned.length ? burnedLine(r) : run instanceof BeatRun && run.streak > 3 ? `${run.streak} in a row` : (run && !run.timed && words.calm) || words.hint}</span>}
        {barrage && <span className="load"><span ref={load} /></span>}
      </div>
      {verdict && (
        <div className={`verdict${single || sky || flown ? ' low' : ''}`} role="status">
          <h2>{verdict.title}</h2>
          <p>{verdict.line}</p>
        </div>
      )}
    </div>
  );
}
