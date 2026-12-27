import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import type { StashRun } from '../game/stash';
import type { SmokeRoom } from '../scene/smokeroom';
import { showClock } from './clock';
import { snore } from './sound';
import { NOISES, advice, tallyOf } from './stash';

interface Props { game: Game; room: SmokeRoom; paused: boolean; onPause: () => void }

/** The smoke desk, filling the screen. Rub off cobwebs and dust, tap a shell to take it down, and load the one that is smoke. */
export function StashView({ game, room, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const title = useRef<HTMLElement>(null);
  const noise = useRef<HTMLSpanElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const shake = useRef<HTMLButtonElement>(null);
  const load = useRef<HTMLButtonElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<StashRun | null>(null);
  const finger = useRef<{ id: number; x: number; y: number } | null>(null); // the one that rubs
  Object.assign(window, { smokedesk: { stash: game.stash, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), heard = -9, snored = -9, idle = 0;
    const put = (e: HTMLElement, p: { x: number; y: number }) => { e.style.transform = `translate(${p.x}px, ${p.y}px)`; };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { stash: run }, paused: p } = live.current;
      shown = Math.max(0, Math.min(1, shown + dt * (run && (still || run.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run) { heard = snored = -9; return; }
      const { time: t, phase, held } = run;
      if (run.asleep && !p && (t < snored || t > snored + 3.7) && !run.ended) { snored = t; snore(); }
      if (shown === 0) return;
      showClock(el, bar.current!, clock.current!, run.secondsLeft, run.seconds, 5);
      const [words, bad] = advice(run);
      if (hint.current!.textContent !== words) hint.current!.textContent = words;
      hint.current!.classList.toggle('oops', bad);
      const name = phase === 'wake' ? 'Wake the smoke officer' : phase === 'away' ? (run.fired === 'smoke' ? 'Smoke away' : run.fired ? 'Something away' : 'Good night') : phase === 'ready' ? 'Fire the smoke' : 'Find the smoke';
      if (title.current!.textContent !== name) title.current!.textContent = name;
      el.dataset.phase = phase;
      for (const b of [back, load]) b.current!.disabled = !run.settled;
      shake.current!.disabled = !run.settled || t < run.shookAt + 0.7;
      const unsure = !!held && run.settled && held.read;
      shake.current!.classList.toggle('now', unsure && held!.worn && !held!.shaken);
      // A thumb that shows what to do, until somebody does it.
      const wants = !p && (phase === 'wake' ? run.open : run.settled && !held!.read);
      idle = wants && t > run.rubbed.at + 0.4 ? idle + dt : 0;
      const th = thumb.current!, on = idle > (phase === 'wake' ? 0.5 : 0.7);
      th.style.opacity = on ? '1' : '0';
      if (on) {
        const k = still ? 0 : Math.sin(t * 5.2), web = run.webs.find((w) => w.goneAt === null);
        put(th, phase === 'wake' ? room.chestPage(web!.x + 0.2 * k, web!.y) : room.labelPage(0.42 * k, 0.02));
      }
      const n = noise.current!;
      if (run.shookAt > 0 && run.shookAt !== heard) {
        heard = run.shookAt;
        const at = room.trayPage();
        n.firstElementChild!.textContent = NOISES[run.shook!];
        put(n, { x: at.x, y: at.y });
        n.firstElementChild!.getAnimations().forEach((a) => { a.cancel(); a.play(); });
      }
      n.style.visibility = t < heard + 1.3 && t >= heard && !!held ? 'visible' : 'hidden';
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom + 6, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 6 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [room]);

  useEffect(() => { if (paused) finger.current = null; }, [paused]);

  const down = (e: PointerEvent) => {
    const run = game.stash;
    if (!run || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    const { clientX: x, clientY: y } = e;
    if (run.phase === 'hunt') {
      const other = room.shelfAt(x, y, run);
      if (other && !(run.settled && room.labelAt(x, y))) return run.take(other);
    }
    finger.current = { id: e.pointerId, x, y };
    root.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const run = game.stash, f = finger.current;
    if (!run || paused || f?.id !== e.pointerId) return;
    const { clientX: x, clientY: y } = e;
    if (run.phase === 'wake') { const a = room.chestAt(f.x, f.y), b = room.chestAt(x, y); run.brush(a.x, a.y, b.x, b.y); }
    else if (run.settled) { const a = room.labelAt(f.x, f.y), b = room.labelAt(x, y); if (a && b) run.rub(a.x, a.y, b.x, b.y); }
    finger.current = { id: f.id, x, y };
  };
  const up = (e: PointerEvent) => { if (finger.current?.id === e.pointerId) finger.current = null; };

  const run = kept.current = game.stash ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null, act = (f: (s: StashRun) => void) => () => { if (game.stash && !paused) f(game.stash); };
  return (
    <div className="bench smokedesk" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Wake the smoke officer and find the smoke. Arrow keys rub and choose a shell, Enter takes and loads it, S shakes it, Backspace puts it back." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="glass" aria-hidden="true" />
      <span className="rubs" ref={thumb} aria-hidden="true"><i /></span>
      <span className="heard" ref={noise} aria-hidden="true"><b /></span>
      <div className="top" ref={top}>
        <strong ref={title}>Wake the smoke officer</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <div className="choose">
          <button type="button" ref={back} onClick={act((s) => s.putBack())}>Put back</button>
          <button type="button" ref={shake} onClick={act((s) => s.shake())}>Shake</button>
          <button type="button" ref={load} onClick={act((s) => s.load())}>Load it</button>
        </div>
        <button type="button" className="big-red" onPointerDown={act((s) => s.press())} onClick={act((s) => s.press())}>Fire the smoke</button>
      </div>
      {said && <div className={`verdict${run!.fired === 'smoke' ? '' : ' bad'}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
