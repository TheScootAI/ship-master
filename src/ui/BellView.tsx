import { useEffect, useRef, type PointerEvent } from 'react';
import { CHARGES, FOOT, HAMMER, HIT, OPENS, POINTS, TRIES, type BellRun } from '../game/bell';
import type { Game } from '../game/game';
import type { Midway } from '../scene/midway';
import { tallyOf } from './bell';
import { showClock } from './clock';
import { follow } from './touches';

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: BellRun): [string, boolean] {
  const { time: t, phase, loaded, swing } = run;
  if (phase === 'done') return run.late ? ['Out of time! It goes as it is!', true] : ['', false];
  if (t < OPENS) return ['Ring the bell!', false];
  if (phase === 'charge') return [loaded ? 'Now with a charge on. Tap, tap, tap!' : 'Tap, tap, tap to charge up!', false];
  if (phase === 'aim') return [loaded ? 'Tap to swing. Anywhere will do!' : 'Tap when it is in the green!', false];
  if (phase === 'swing') {
    const since = t - swing!.at - HIT;
    if (since < 0) return ['', false];
    if (loaded) return [since > 0.5 && since < 3.4 ? 'DING!' : '', false];
    if (swing!.good < FOOT) return ['That was a foot.', true];
    return since > 0.7 ? (swing!.height > 0.9 ? ['So close!', false] : ['Not in the green.', true]) : ['', false];
  }
  if (phase === 'barrel') return ['What is that?', false];
  if (phase === 'fit') return ['Put a charge on the hammer.', false];
  return run.open ? ['Fill every place in the pod.', false] : ['Pack it up!', false];
}

interface Props { game: Game; room: Midway; paused: boolean; onPause: () => void }

/** The strength tester, filling the screen. Taps charge and swing the hammer; then a charge is dragged onto it, and the rest is packed by tapping or sliding over the places in the pod. */
export function BellView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const force = useRef<HTMLDivElement>(null);
  const names = useRef<(HTMLElement | null)[]>([]);
  const values = useRef<(HTMLElement | null)[]>([]);
  const count = useRef<HTMLSpanElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<BellRun | null>(null);
  const finger = useRef<{ id: number; x: number; y: number; far: boolean } | null>(null);
  Object.assign(window, { bells: { bell: game.bell, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const [fill, green, needle] = [...force.current!.children] as HTMLElement[];
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { bell } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (bell && (still || bell.time > 0.4) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!bell || shown === 0) return;
      showClock(el, bar.current!, clock.current!, bell.secondsLeft, bell.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      const { phase, power } = bell, packing = phase === 'pack' || phase === 'done', aims = phase === 'aim', f = force.current!;
      f.classList.toggle('off', phase !== 'charge' && !aims); f.classList.toggle('aim', aims);
      fill.style.transform = `scaleX(${power})`;
      if (aims) { const { at, half } = bell.green; green.style.left = `${(at - half) * 100}%`; green.style.width = `${half * 200}%`; needle.style.transform = `translateX(${bell.needle * 100}%)`; }
      put(names.current[0]!, packing ? 'Charges' : 'Test'); put(values.current[0]!, packing ? `${bell.charges} of ${CHARGES}` : bell.loaded || phase === 'fit' || phase === 'barrel' ? 'One more' : `${bell.round + 1} of ${TRIES}`);
      put(names.current[1]!, packing ? 'Hammer' : 'Best hit'); put(values.current[1]!, packing ? (bell.packed[HAMMER] < Infinity || phase === 'done' ? 'In' : 'Not yet') : `${bell.bangAt < Infinity ? 'Ding' : `${bell.best} of ${POINTS}`}`);
      el.classList.toggle('parked', phase === 'done' && bell.leaving > 0);
      const up = phase === 'swing' && !bell.loaded && bell.time > bell.swing!.at + HIT, c = count.current!;
      if (up) { const { x, y } = room.puckAt; put(c.firstElementChild as HTMLElement, String(Math.floor(bell.puck * POINTS))); c.style.transform = `translate(${x}px, ${y}px) translate(0, -50%)`; }
      c.style.opacity = up ? '1' : '0';
      const [words, bad] = advice(bell);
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

  /** Whatever belongs under this finger. With `tapped`, the barrel and the hammer in his hands count too. */
  const pack = (x: number, y: number, tapped: boolean) => {
    const run = game.bell!, i = room.placeAt(x, y, run, tapped);
    if (i >= 0) run.put(i);
  };
  const press = (e: PointerEvent) => {
    const run = game.bell;
    if (!run || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    follow(e.currentTarget, e.pointerId);
    if (run.phase === 'fit') { if (run.grab()) { finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, far: false }; room.carry = { x: e.clientX, y: e.clientY }; } } else if (run.phase === 'pack') pack(e.clientX, e.clientY, true); else run.tap();
  };
  const move = (e: PointerEvent) => {
    const run = game.bell, f = finger.current;
    if (!run || paused) return;
    if (run.phase === 'pack' && e.buttons) pack(e.clientX, e.clientY, false);
    if (f?.id !== e.pointerId || run.phase !== 'fit' || !room.carry) return;
    if (Math.hypot(e.clientX - f.x, e.clientY - f.y) > 16) f.far = true;
    room.carry = { x: e.clientX, y: e.clientY };
    if (f.far && room.atHammer(e.clientX, e.clientY, 34)) { finger.current = null; run.fit(); }
  };
  const lift = (e: PointerEvent) => { // a tap puts it on as well, and one that is let go on the way goes back into the barrel
    const f = finger.current; if (f?.id !== e.pointerId) return;
    finger.current = null; if (game.bell?.phase !== 'fit') { room.carry = null; return; } // the clock can run out while it is in the hand
    if (e.type === 'pointerup' && (!f.far || room.atHammer(e.clientX, e.clientY, 90))) game.bell?.fit(); else room.carry = null;
  };

  const run = kept.current = game.bell ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench ringing" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="A strength tester. Press the space bar quickly to charge up, and once more when the needle is in the green to swing the hammer. Later it puts a charge on the hammer, and then packs the pod." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <span className="count" aria-hidden="true" ref={count} style={{ opacity: 0 }}><b>0</b></span>
      <div className="top" ref={top}>
        <strong>{said ? 'Hammer away' : 'Test the hammer'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <div className="force" aria-hidden="true" ref={force}><em /><span className="green" /><span className="needle" /></div>
        {[0, 1].map((i) => <span className="gauge" key={i}><small ref={(e) => { names.current[i] = e; }} /><b><i ref={(e) => { values.current[i] = e; }} /></b></span>)}
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
