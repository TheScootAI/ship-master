import { useEffect, useRef, type PointerEvent, type Ref } from 'react';
import type { Game } from '../game/game';
import { PelicanRun, type Task } from '../game/pelican';
import type { Battlefield } from '../scene/battlefield';
import { stickFrom } from './cockpit';

const REACH = 52; // pixels of thumb for full stick
const NEAR = 84, KEEP = 110; // how close to a bot a thumb must be, and how far it may slip off again
const TELLS: Record<Task, string> = { in: 'Steer to the blue light.', over: 'Get over the light.', lower: 'Hold Lower.', release: 'It\'s down. Release!', away: '', cut: '' };

interface Props { ref: Ref<HTMLDivElement>; game: Game; field: Battlefield; paused: boolean }

/**
 * Flying a delivery with two thumbs: the left one flies, wherever it lands in its corner. The right
 * one either shoots, by touching a bot, or runs the winch. A mouse shoots, and the keys do the rest.
 */
export function Helm({ ref, game, field, paused }: Props) {
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const shot = useRef<{ id: number; x: number; y: number } | null>(null);
  const winch = useRef<number | null>(null);
  const live = useRef(paused);
  live.current = paused;
  if (game.run) Object.assign(window, { lift: { run: game.run, field } }); // for tests/browser.mjs, which has to see the bots and the light
  const flight = () => (game.run instanceof PelicanRun ? game.run : null);

  const letGo = () => {
    stick.current = shot.current = winch.current = null;
    const run = flight();
    if (run) { run.helm = { x: 0, y: 0 }; run.trigger = run.lowering = false; run.target = null; }
  };
  useEffect(() => { if (paused) letGo(); }, [paused]); // eslint-disable-line react-hooks/exhaustive-deps

  // The cannon follows the thumb, and holds on to a bot under it until that is gone.
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const run = flight(), at = shot.current;
      if (!run || live.current || !at) return;
      const was = run.target, p = was && field.labelAt(run, was.x, was.y, 1);
      const bot = was && was.diedAt === null && p && Math.hypot(p.x - at.x, p.y - at.y) < KEEP ? was : field.botAt(run, at.x, at.y, NEAR);
      run.target = bot;
      const ground = bot ? null : field.toGround(at.x, at.y, run);
      if (ground && Number.isFinite(ground.x) && run.inReach(ground)) run.aim = ground;
      run.trigger = !!bot || (!!ground && run.inReach(ground));
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [game, field]); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e: PointerEvent<HTMLDivElement>) => {
    const run = flight();
    if (!run || paused || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    if ((e.target as Element).closest('.winch')) { winch.current = e.pointerId; if (run.grounded) run.release(); else run.lowering = true; return; }
    const pad = e.currentTarget.querySelector('.stick')!.getBoundingClientRect(), mine = e.pointerType !== 'mouse' && e.clientY > pad.top - 34 && e.clientX < pad.right + 46;
    if (mine && !stick.current) stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    else shot.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent) => {
    const run = flight(), s = stick.current;
    if (!run || paused) return;
    if (s?.id === e.pointerId) {
      const dx = e.clientX - s.x, dy = e.clientY - s.y, far = Math.hypot(dx, dy) || 1, k = stickFrom(far, REACH) / far;
      run.helm = { x: dx * k, y: dy * k };
      if (far > REACH * 1.35) { const over = 1 - (REACH * 1.35) / far; s.x += dx * over; s.y += dy * over; } // the stick comes along, so turning back is quick
    } else if (shot.current?.id === e.pointerId) shot.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const up = (e: PointerEvent) => {
    const run = flight();
    if (stick.current?.id === e.pointerId) { stick.current = null; if (run) run.helm = { x: 0, y: 0 }; }
    if (shot.current?.id === e.pointerId) { shot.current = null; if (run) { run.trigger = false; run.target = null; } }
    if (winch.current === e.pointerId) { winch.current = null; if (run) run.lowering = false; }
  };
  return (
    <div className="helm" ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <span className="lock" aria-hidden="true"><i /><i /><i /><i /></span>
      <span className="find" aria-hidden="true"><svg viewBox="0 0 60 60"><path d="M6 14 L54 30 L6 46 L16 30 Z" /></svg></span>
      <span className="tell" aria-live="off" />
      <span className="stick" aria-hidden="true"><i /><b /></span>
      <button type="button" className="drop winch"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" pathLength="1" /></svg><span>Lower</span></button>
      <span className="hull"><small>Pelican</small><i><b /></i></span>
    </div>
  );
}

/** Once a frame. */
export function drawHelm(run: PelicanRun, el: HTMLElement, field: Battlefield): void {
  const [lock, find, tell, stick, winch, hull] = el.children as unknown as HTMLElement[], { task, target } = run, done = run.flown;
  el.dataset.task = task;
  const at = target && run.trigger ? field.labelAt(run, target.x, target.y, 1.1) : null;
  lock.style.visibility = at ? 'visible' : 'hidden';
  if (at) lock.style.transform = `translate(${at.x}px, ${at.y}px)`;
  // An arrow at the edge of the page while the light is out of sight.
  const to = field.labelAt(run, run.mark.x, run.mark.y, 0), low = stick.offsetTop, lost = !done && to.x > -900 && (to.x < 8 || to.x > innerWidth - 8 || to.y > low + 24);
  const x = Math.max(44, Math.min(innerWidth - 44, to.x)), y = Math.max(190, Math.min(low - 44, to.y));
  find.style.visibility = lost ? 'visible' : 'hidden';
  if (lost) find.style.transform = `translate(${x}px, ${y}px) rotate(${Math.atan2(to.y - y, to.x - x)}rad)`;
  const words = task === 'in' && run.time > 4 && !run.fired.length ? 'Touch the bots to shoot.' : task === 'over' && run.cable > 1 ? 'Back over the light!' : run.lowering && task === 'lower' ? '' : TELLS[task];
  if (tell.textContent !== words) tell.textContent = words;
  (stick.lastElementChild as HTMLElement).style.transform = `translate(${(run.helm.x + run.push.x) * 30}px, ${(run.helm.y + run.push.y) * 30}px)`;
  stick.classList.toggle('used', !!(run.helm.x || run.helm.y));
  stick.style.visibility = winch.style.visibility = done ? 'hidden' : 'visible';
  const word = run.grounded ? 'Release' : 'Lower', label = winch.lastElementChild!;
  if (label.textContent !== word) label.textContent = word;
  winch.classList.toggle('now', task === 'lower' || task === 'release');
  winch.classList.toggle('running', run.lowering && task === 'lower');
  (winch.querySelector('circle') as SVGCircleElement).style.strokeDashoffset = String(1 - Math.min(1, run.cable / run.reach));
  const bar = hull.querySelector('b')!;
  bar.style.transform = `scaleX(${run.hull})`;
  hull.style.visibility = done ? 'hidden' : 'visible';
  hull.classList.toggle('hurt', run.hull < 0.4);
}
