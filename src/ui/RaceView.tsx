import { useEffect, useRef, type PointerEvent } from 'react';
import { DOGS, type DogId } from '../game/config';
import { deckAt, FINISH, START } from '../game/decks';
import type { Game } from '../game/game';
import { GO, type RaceRun } from '../game/race';
import type { Raceway } from '../scene/raceway';
import { showClock } from './clock';
import { PLACES, rosette } from './race';
import { whine } from './sound';

const THUMB = 0.027; // meters at the drone for one pixel of the thumb: from one side of a room to the other takes a short slide. The same on every phone, because thumbs are
const MOUSE = 2.3; // a mouse points at where the drone should be, and a little further

interface Props { game: Game; raceway: Raceway; paused: boolean; onPause: () => void }

/** What just happened, in a word or two. */
function shout(run: RaceRun): [string, 'good' | 'bad' | ''] {
  const t = run.time, last = run.hoops.filter((h) => h.took).at(-1), shot = run.shots.at(-1);
  if (run.phase !== 'race') return run.phase === 'grid' && t > 2.75 ? ['Ready', ''] : ['', ''];
  if (!run.undressed) return ['Underpants!', 'bad'];
  if (t < run.bumpedAt + 0.8) return ['Bonk!', 'bad'];
  if (t < GO + 0.9) return ['Go!', 'good'];
  if (shot && t < shot.at + 0.8) return [shot.to.length > 1 ? `${shot.to.length} at once!` : 'Good dog!', 'good'];
  if (last && t < last.at + 0.6) return last.took === 'missed' ? ['Missed', 'bad'] : last.took === 'perfect' ? [run.streak > 2 ? `Perfect! ${run.streak} in a row` : 'Perfect!', 'good'] : ['', ''];
  return ['', ''];
}

/** Behind a drone on its way through the ship: slide anywhere to steer. */
export function RaceView({ game, raceway, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const room = useRef<HTMLElement>(null);
  const place = useRef<HTMLElement>(null);
  const hoops = useRef<HTMLElement>(null);
  const word = useRef<HTMLParagraphElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const pack = useRef<HTMLDivElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<RaceRun | null>(null);
  const finger = useRef<{ id: number; x: number; y: number } | null>(null);
  Object.assign(window, { derby: { race: game.race, raceway, thumb: THUMB } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), run: RaceRun | null = null;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: g, paused: p } = live.current;
      if (g.race) run = g.race; else finger.current = null;
      whine(!!g.race && !p && !g.race.ended, g.race?.speed ?? 0, g.race?.rush ?? 0);
      shown = Math.max(0, Math.min(1, shown + dt * (g.race && (still || g.race.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      showClock(el, bar.current!, clock.current!, run.secondsLeft, run.seconds, run.flying ? 5 : 0);
      const at = PLACES[run.place - 1], taken = String(run.hoops.filter((h) => h.took === 'clean' || h.took === 'perfect').length);
      if (place.current!.textContent !== at) { place.current!.textContent = at; if (run.time > GO + 1 && !still) place.current!.animate([{ scale: 1.5 }, { scale: 1 }], { duration: 260, easing: 'ease-out' }); }
      if (hoops.current!.textContent !== taken) hoops.current!.textContent = taken;
      const [text, mood] = shout(run), w = word.current!;
      if (w.textContent !== text) { w.textContent = text; w.className = `shout ${mood}`; if (text && !still) w.animate([{ scale: 0.6, opacity: 0 }, { scale: 1.08, opacity: 1, offset: 0.6 }, { scale: 1 }], { duration: 180 }); }
      const tip = run.phase === 'done' ? '' : run.time < GO + 3 ? 'Slide anywhere to steer. Hoops make it faster.' : run.time < GO + 6.5 ? 'Green arrows show the way past a wall.' : run.time < GO + 11 ? 'Line up with a target and it shoots by itself.' : '';
      const where = run.time < GO + 2 ? `Train the ${DOGS[run.dog].name}` : deckAt(run.s).name;
      if (room.current!.textContent !== where) room.current!.textContent = where;
      if (hint.current!.textContent !== tip) hint.current!.textContent = tip;
      const share = (s: number) => `${Math.max(0, Math.min(1, (s - START) / (FINISH - START))) * 100}%`;
      for (const dot of pack.current!.children as Iterable<HTMLElement> & HTMLCollection) { const dog = dot.dataset.dog as DogId; dot.style.left = share(dog === run.dog ? run.s : run.rivals.find((r) => r.dog === dog)!.s); dot.classList.toggle('you', dog === run.dog); }
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { raceway.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); whine(false, 0, 0); };
  }, [raceway]);

  const start = (e: PointerEvent<HTMLDivElement>) => {
    const run = game.race;
    if (!run || paused || e.button !== 0 || finger.current || (e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent) => {
    const run = game.race, f = finger.current;
    if (!run || paused) return;
    if (e.pointerType === 'mouse') { const k = raceway.metersPerPixel * MOUSE; run.steer((e.clientX - innerWidth / 2) * k, 1.9 - (e.clientY - innerHeight * 0.55) * k); return; }
    if (f?.id !== e.pointerId) return;
    // From where it is headed now, so turning back works at once, also when a wall has moved it.
    run.steer(run.hand.x + (e.clientX - f.x) * THUMB, run.hand.y - (e.clientY - f.y) * THUMB);
    f.x = e.clientX; f.y = e.clientY;
  };
  const end = (e: PointerEvent) => { if (finger.current?.id === e.pointerId) finger.current = null; };

  const run = kept.current = game.race ?? kept.current; // stays up while the view fades
  const said = run?.ended ? rosette(run.result) : null;
  return (
    <div className={`bench race${run?.ended ? ' over' : ''}`} ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label={`Race the ${run ? DOGS[run.dog].name : 'Guard Dog'} through the ship. The arrow keys steer.`}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong ref={room} />
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <p className="shout" ref={word} aria-hidden="true" />
      <div className="bottom" ref={bottom}>
        <p className="tip" ref={hint} />
        <strong className="spot"><b ref={place}>5th</b><small> of 5</small></strong>
        <strong className="taken"><b ref={hoops}>0</b><small> of {run?.hoops.length ?? 0} hoops</small></strong>
        <div className="pack" ref={pack} aria-hidden="true">{(Object.keys(DOGS) as DogId[]).map((d) => <i key={d} data-dog={d} />)}</div>
      </div>
      {said && <div className={`verdict${run!.result.good ? '' : ' bad'}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
