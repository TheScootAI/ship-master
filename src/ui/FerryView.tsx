import { useEffect, useRef, type PointerEvent } from 'react';
import { ARRIVES, CANNON, CROWD, LISTENS, STOPS, TROOPERS, VALLEY, type FerryRun } from '../game/ferry';
import type { Game } from '../game/game';
import type { Ferry } from '../scene/ferry';
import { showClock } from './clock';
import { deliveredBy } from './ferry';
import { pelican, readyBlasts } from './sound';
import { follow } from './touches';

/** How far the sight goes for the thumb: 1 is exactly as far on the screen. */
const FOLLOWS = 1.15;
/** Over a circle the thumb moves the Pelican: from one side of the valley to the other is this much of the width of the screen. */
const SHORT = 0.85;
/** Over a circle the same move of the thumb goes only this much of the way. */
const CALM = 0.36;
/** How much of the Pelican's usual roar is heard here. It goes on for a minute and a half, under all the talk. */
const ENGINES = 0.3;
/** What to do right now, in a few words, and whether it is bad news. There is only ever one thing. */
function job(run: FerryRun, flown: boolean): [string, boolean] {
  const { phase, leg, time: t, q } = run;
  if (phase === 'board') return run.late ? ['Time is up!', true] : run.sent >= TROOPERS ? ['All aboard!', false] : run.troopers.some((p) => p.crew && t >= p.sentAt && t - p.sentAt < 1.4) ? ['He works here! Only soldiers!', true] : run.troopers.every((p) => p.crew || p.asleep || p.sentAt < Infinity) ? ['One is asleep. Tap him awake!', false] : ['Tap the 12 soldiers, not the crew', false];
  if (phase === 'shut') return ['', false];
  if (phase === 'land') return ['', false];
  if (phase === 'hover') return run.onSpot ? ['Hold it over the circle!', false] : ['Back over the circle!', true];
  if (t < run.hitAt + 1.2) return ['Hit! The shields took it', true];
  if (run.arriving) return leg < STOPS ? ['Get ready to hold still', false] : ['There they are', false];
  if (!flown) return ['Drag the sight. Your shots go there', false];
  if (!leg && run.foes.some((f) => f.base && f.downAt === Infinity && f.at > t + 0.8 && f.at < t + 4.2)) return ['Shoot the anti-air gun!', false];
  if (run.foes.some((f) => f.tough && f.downAt === Infinity && f.left! > f.tough - 3)) return ['A dropship! Keep shooting!', false];
  if (leg && q < run.dives - 1.5) return ['Back up, over the clouds', false];
  if (run.diving) return [leg ? 'Going down!' : 'Stay out of the red circles!', false];
  return [run.downed < 5 && run.foes.some((f) => f.downAt === Infinity && !f.base) ? 'Shoot the bot ships! Hold Fire' : '', false];
}
const TITLES = ['First drop', 'Second drop', 'Pick up the divers'];

interface Props { game: Game; room: Ferry; paused: boolean; onPause: () => void }

/** From the hangar to the squad, filling the screen: tap to send troopers aboard, then one thumb anywhere flies. */
export function FerryView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), bottom = useRef<HTMLDivElement>(null), title = useRef<HTMLElement>(null);
  const bar = useRef<HTMLSpanElement>(null), clock = useRef<HTMLElement>(null), hint = useRef<HTMLParagraphElement>(null), counts = useRef<HTMLElement>(null), seats = useRef<HTMLElement>(null), ship = useRef<HTMLElement>(null);
  const white = useRef<HTMLDivElement>(null), tap = useRef<HTMLElement>(null), thumb = useRef<HTMLElement>(null), snores = useRef<(HTMLElement | null)[]>([]), stops = useRef<HTMLSpanElement>(null);
  const live = useRef({ game, paused }); live.current = { game, paused };
  const kept = useRef<FerryRun | null>(null), finger = useRef<{ id: number; x: number; y: number } | null>(null), trigger = useRef(new Set<number>()), guns = useRef<(HTMLButtonElement | null)[]>([]), flown = useRef(0);
  Object.assign(window, { ferries: { ferry: game.ferry, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), was: FerryRun | null = null, loud = false;
    const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const { game: g, paused: p } = live.current, run = g.ferry;
      if (run !== was) { was = run; if (run) flown.current = 0; else finger.current = null; }
      const down = run?.phase === 'land' ? run.q : 0;
      if (run || loud) { if (loud !== !!run) readyBlasts(!!run); loud = !!run; pelican(!!run && !p && run.phase !== 'board', run ? (run.phase === 'shut' ? 0.3 + run.q * 0.4 : run.phase === 'fly' ? 0.8 + Math.hypot(run.vx, run.vy) / 22 : 0.5) : 0, 0, ENGINES); }
      shown = Math.max(0, Math.min(1, shown + dt * (run && (still || run.time > 0.3) ? 4 : -6)));
      el.style.opacity = String(shown); el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      el.dataset.phase = run.phase; el.classList.toggle('parked', run.phase === 'land' && down > 1); el.classList.toggle('hit', run.time < run.hitAt + 0.35);
      white.current!.style.opacity = room.white.toFixed(3);
      showClock(el, bar.current!, clock.current!, run.secondsLeft, run.limit, 3);
      put(title.current!, run.phase === 'board' || run.phase === 'shut' ? 'Load the troopers' : TITLES[run.leg]);
      const [words, bad] = job(run, flown.current > 0.5); put(hint.current!, words); hint.current!.classList.toggle('oops', bad);
      const shoots = run.phase === 'fly'; put(counts.current!, shoots ? 'Shot down' : 'On board'); put(seats.current!, shoots ? String(run.downed) : run.phase === 'board' || run.phase === 'shut' ? `${run.inside} of ${TROOPERS}` : String(run.inside));
      for (const g2 of guns.current) if (g2) { g2.classList.toggle('on', run.armed); g2.classList.toggle('aimed', !!run.aimed); g2.classList.toggle('loading', run.time < run.firedAt + CANNON.loads - 0.05); g2.classList.toggle('held', run.trigger); }
      // How far along the way it is: two drops, and then the squad.
      const on = run.phase === 'fly' ? run.leg + Math.min(1, run.q / (run.long - ARRIVES / 2)) : run.phase === 'hover' ? run.leg + 1 : run.phase === 'land' ? 3 : 0;
      ship.current!.style.left = `${(on / 3) * 100}%`; [...stops.current!.children].forEach((s, i) => { s.classList.toggle('done', on > i + 1 || (run.phase === 'land' && i === 2)); s.classList.toggle('now', Math.min(2, Math.floor(on - (run.phase === 'hover' ? 0.5 : 0))) === i); });
      // A finger over the first one, until somebody has got the idea. And whoever is asleep.
      const next = [...run.troopers.keys()].reverse().find((i) => run.troopers[i].sentAt === Infinity && !run.troopers[i].asleep && !run.troopers[i].crew), show = run.phase === 'board' && run.time > LISTENS && run.sent < 2 && next !== undefined;
      tap.current!.style.visibility = show ? 'visible' : 'hidden'; if (show) { const { x, y } = room.toHead(next); tap.current!.style.transform = `translate(${x}px, ${y}px)`; }
      run.troopers.forEach((w, i) => { const z = snores.current[i]; if (!z) return; const on = run.phase === 'board' && w.asleep; z.style.visibility = on ? 'visible' : 'hidden'; if (on) { const { x, y } = room.toHead(i); z.style.transform = `translate(${x}px, ${y}px)`; } });
      thumb.current!.style.visibility = run.phase === 'fly' && !run.leg && run.q > 0.3 && run.q < 6 && flown.current < 0.5 ? 'visible' : 'hidden';
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); pelican(false, 0, 0); };
  }, [room]);

  const send = (run: FerryRun, x: number, y: number) => { const i = room.who(x, y, (n) => run.troopers[n].sentAt === Infinity); if (i >= 0) run.send(i); };
  const press = (e: PointerEvent) => {
    const run = game.ferry;
    if (!run || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault(); follow(e.currentTarget, e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; // a new finger takes over from the last one
    if (run.phase === 'board') send(run, e.clientX, e.clientY);
  };
  // The same thumb can hold the button and fly, if there is no other one.
  const fire = (e: PointerEvent) => {
    const run = game.ferry; if (!run || paused || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation(); follow(root.current!, e.pointerId); trigger.current.add(e.pointerId); run.hold(true);
    if (!finger.current) finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent) => {
    const run = game.ferry, f = finger.current;
    if (!run || paused || f?.id !== e.pointerId) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if ((run.phase !== 'fly' || run.arriving) && run.phase !== 'hover') return;
    if (run.phase === 'hover') return run.steer(run.hand.x + (dx * CALM * 2 * VALLEY.side) / (Math.min(innerWidth, 560) * SHORT));
    flown.current += Math.hypot(dx, dy) / 40; const k = FOLLOWS * room.reach; run.point(run.aim.x + dx * k, run.aim.y - dy * k);
  };
  const lift = (e: PointerEvent) => { if (finger.current?.id === e.pointerId) finger.current = null; if (trigger.current.delete(e.pointerId) && !trigger.current.size) game.ferry?.hold(false); };
  useEffect(() => { if (paused) { finger.current = null; trigger.current.clear(); game.ferry?.hold(false); } }, [paused]);

  const run = kept.current = game.ferry ?? kept.current, said = run?.ended ? deliveredBy(run.result) : null; // stays up while the view fades
  return (
    <div className="bench ferrying" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Pick the twelve soldiers out of the people in the hangar, shoot down the gunships on the way, hold still over two circles while they jump, and pick up the divers. Enter sends a trooper, the arrow keys move the sight that the Pelican flies after, and space fires." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="white" ref={white} aria-hidden="true" />
      <div className="glass" aria-hidden="true" />
      <i className="tapper" ref={tap} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 21L4 10h5V3h6v7h5z" /></svg></i>
      {Array.from({ length: CROWD }, (_, i) => <i className="snore" key={i} aria-hidden="true" ref={(e) => { snores.current[i] = e; }}><b>z</b><b>z</b><b>Z</b></i>)}
      <i className="thumb" ref={thumb} aria-hidden="true"><b /></i>
      <div className="top" ref={top}>
        <strong ref={title}>Load the troopers</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        {['left', 'right'].map((side, i) => <button type="button" className={`gun ${side}`} key={side} ref={(e) => { guns.current[i] = e; }} aria-label={`Fire the autocannon, ${side} thumb`} onPointerDown={fire}>Fire</button>)}
        <p className="advice" ref={hint} />
        <span className="route" aria-hidden="true"><span className="stops" ref={stops}><i>1</i><i>2</i><i className="us">SOS</i></span><i className="ship" ref={ship}><svg viewBox="0 0 24 24"><path d="M22 12l-9-3-4-6H7l2 6H5L3 7H1l1.500 5L1 17h2l2-2h4l-2 6h2l4-6z" /></svg></i></span>
        <span className="aboard"><small ref={counts}>On board</small><b ref={seats}>0</b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
