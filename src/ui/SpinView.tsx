import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import type { SpinRun } from '../game/spin';
import type { Rotunda } from '../scene/rotunda';
import { showClock } from './clock';
import { grind } from './sound';
import { tallyOf } from './spin';

const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What to do about it, in a word or two, and whether it is bad news. */
function advice(run: SpinRun): [string, boolean] {
  const { time: t } = run, dizzy = Math.abs(run.spun);
  if (!run.open) return ['', false];
  if (run.fallen) return ['Too dizzy. Give them a second.', true];
  if (t < run.paintedAt + 1.2) return ['Paint! Turn faster!', true];
  if (run.walked < 1.2) return ['Circle your finger to turn the gun.', false];
  if (dizzy > 0.66) return ['Dizzy! Go the other way!', true];
  const c = [...run.standing].sort((a, b) => b.near - a.near)[0];
  if (!c) return ['', false];
  if (run.target) return ['Hold it there!', false];
  const off = near(c.angle - run.aim);
  return [run.cutouts.length < 4 ? (off > 0 ? 'Around to the right!' : 'Around to the left!') : c.near > 0.65 ? 'It is almost here!' : '', c.near > 0.65 && run.cutouts.length >= 4];
}

/** How far a finger has gone around, wherever on the screen it circles: around the gun, or around nothing at all. */
class Circler {
  private last: { x: number; y: number; angle: number; way: number | null } | null = null;
  /** Lately, by the gun and by the curve it draws. */
  private round = 0; private curve = 0;
  constructor(private angleOf: (x: number, y: number) => { angle: number; far: number }) {}
  start(x: number, y: number): void { this.last = { x, y, angle: this.angleOf(x, y).angle, way: null }; this.round = this.curve = 0; }
  move(x: number, y: number): number {
    const l = this.last;
    if (!l) { this.start(x, y); return 0; }
    const dx = x - l.x, dy = y - l.y;
    if (Math.hypot(dx, dy) < 5) return 0; // a finger that shivers
    const { angle, far } = this.angleOf(x, y), way = Math.atan2(dy, dx), by = far < 0.45 ? 0 : near(angle - l.angle), turned = l.way === null ? 0 : near(way - l.way), sharp = Math.abs(turned) > 1.3, bend = sharp ? 0 : turned, fade = Math.exp(-(Math.abs(by) + Math.abs(bend)) / 3);
    this.last = { x, y, angle, way };
    this.round = this.round * fade + by; this.curve = sharp ? 0 : this.curve * fade + bend; // a finger that turns back draws no circle
    return Math.abs(this.curve) > 0.9 && Math.abs(this.curve) > 1.6 * Math.abs(this.round) ? bend : by;
  }
}

interface Props { game: Game; rotunda: Rotunda; paused: boolean; onPause: () => void }

/** The monitor in the gun room, filling the screen. Circle a finger, and somebody pushes the gun around. */
export function SpinView({ game, rotunda, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const takes = useRef<HTMLElement>(null);
  const down = useRef<HTMLElement>(null);
  const dizzy = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<SpinRun | null>(null);
  const finger = useRef<{ id: number; path: Circler } | null>(null);
  Object.assign(window, { turnstile: { spin: game.spin, rotunda } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { spin }, paused: p } = live.current;
      grind(!!spin && !p && spin.phase !== 'done', Math.abs(spin?.speed ?? 0), spin?.loose ?? 0);
      shown = Math.max(0, Math.min(1, shown + dt * (spin && (still || spin.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!spin || shown === 0) return;
      showClock(el, bar.current!, clock.current!, spin.secondsLeft, spin.seconds, 5);
      const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
      put(takes.current!, spin.around.toFixed(1)); put(down.current!, String(spin.down));
      dizzy.current!.style.transform = `scaleX(${Math.abs(spin.spun)})`;
      el.classList.toggle('dizzy', Math.abs(spin.spun) > 0.66 || spin.fallen);
      el.classList.toggle('parked', spin.phase === 'done');
      const [words, bad] = advice(spin);
      put(hint.current!, words);
      hint.current!.classList.toggle('oops', bad);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { rotunda.clear = { top: top.current!.getBoundingClientRect().bottom + 30 /* what they say goes here */, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); grind(false, 0, 0); };
  }, [rotunda]);

  const press = (e: PointerEvent) => {
    if (!game.spin || paused || e.button !== 0 || (e.target as Element).closest('button') || finger.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = { id: e.pointerId, path: new Circler((x, y) => rotunda.around(x, y)) };
    finger.current.path.start(e.clientX, e.clientY);
  };
  const move = (e: PointerEvent) => {
    if (finger.current?.id !== e.pointerId || !game.spin || paused) return;
    for (const m of e.nativeEvent.getCoalescedEvents?.() ?? []) game.spin.push(finger.current.path.move(m.clientX, m.clientY));
    game.spin.push(finger.current.path.move(e.clientX, e.clientY));
  };
  const lift = (e: PointerEvent) => { if (finger.current?.id !== e.pointerId) return; finger.current = null; game.spin?.rest(); };

  const run = kept.current = game.spin ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench spinning" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Break in the gun. Left and right arrow keys push it around." onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
      <div className="glass" aria-hidden="true" />
      <div className="top" ref={top}>
        <strong>{said ? 'Gun away' : 'Break in the gun'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Full turn</small><b><i ref={takes}>0.0</i> s</b></span>
        <span className="gauge sick"><small>Dizzy</small><span><em ref={dizzy} /></span></span>
        <span className="gauge"><small>Bots</small><b><i ref={down}>0</i> of {run?.total ?? 0}</b></span>
      </div>
      {said && <div className={`verdict${run!.down < run!.total * 0.6 ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
