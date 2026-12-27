import { useEffect, useRef, type PointerEvent } from 'react';
import { FLARES, INTRO, type FlybyRun } from '../game/flyby';
import type { Game } from '../game/game';
import type { Airshow } from '../scene/airshow';
import { showClock } from './clock';
import { FIGURE, tallyOf } from './flyby';
import { jet } from './sound';

interface Props { game: Game; airshow: Airshow; paused: boolean; onPause: () => void }
const POPS = 1.3; // seconds that the name of a figure stays up

/** What to do now, in a few words, and whether it is bad news. */
function advice(run: FlybyRun, drawn: boolean): [string, boolean] {
  if (run.showers) return [run.flares.length < FLARES ? 'Flares! Tap, tap, tap!' : 'That was all of them.', false];
  if (!run.open) return ['', false];
  const { last, time } = run;
  if (!drawn && !run.done.length) return ['Draw in the sky. She flies your line.', false];
  if (last?.again && time < last.at + 2.2) return ['They have seen that. Try another.', true];
  if (last?.links && time < last.at + 1.6) return [`${last.links + 1} different tricks in a row!`, false];
  if (last?.wished && time < last.at + 1.6) return ['That is what they wanted!', false];
  if (run.request) return [`${run.squad[run.request.diver]} wants to see something.`, false];
  if (!run.done.length) return ['Loops, eights, straight up, down low.', false];
  if (!run.done.some((d) => d.is === 'roll')) return ['Roll her with the button.', false];
  return run.done.length < 4 ? ['Mix it up. Morale is climbing.', false] : ['', false];
}

/** The sky over the squad, filling the screen: draw on it, and she flies the line. */
export function FlybyView({ game, airshow, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const mood = useRef<HTMLDivElement>(null);
  const deed = useRef<HTMLButtonElement>(null);
  const trace = useRef<SVGSVGElement>(null);
  const shout = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLParagraphElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<FlybyRun | null>(null);
  const finger = useRef<number | null>(null);
  const drawn = useRef(false);
  Object.assign(window, { airshow: { run: game.flyby, show: airshow } }); // for tests/browser.mjs

  useEffect(() => { if (paused) { finger.current = null; game.flyby?.lift(); } }, [game, paused]);
  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), of: FlybyRun | null = null, popped = -1, asked = -1;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { flyby: run }, paused: p } = live.current;
      jet(!!run && !p && !run.gone && !run.told, run ? Math.min(1, Math.abs(run.plane.turning) / 7 + run.behind + (run.low ? 0.6 : 0)) : 0);
      shown = Math.max(0, Math.min(1, shown + dt * (run && (still || run.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      if (run !== of) { of = run; drawn.current = false; finger.current = null; popped = asked = -1; }
      showClock(el, bar.current!, clock.current!, run.secondsLeft, run.seconds, 5);
      el.classList.toggle('ended', run.finaleAt !== null);
      el.classList.toggle('told', run.told);
      const [words, bad] = advice(run, drawn.current);
      if (hint.current!.textContent !== words) hint.current!.textContent = words;
      hint.current!.classList.toggle('oops', bad);
      const [level, much] = mood.current!.querySelectorAll<HTMLElement>('i, b'), full = `${Math.floor(run.morale * 100)}%`;
      level.style.transform = `scaleX(${run.morale})`;
      if (much.textContent !== full) much.textContent = full;

      // The line she still has to fly. Before the first one, how that is done.
      const demo = !still && !drawn.current && !run.push.x && !run.push.y && run.open && run.time > INTRO + 0.5, line = trace.current!, [path, dot] = line.children;
      line.style.visibility = demo || run.route.length ? 'visible' : 'hidden';
      line.classList.toggle('demo', demo);
      if (demo) {
        const k = (run.time - INTRO - 0.5) % 2.6 / 1.7, y = run.top * 0.48, r = Math.min(run.half * 0.62, 9), a = -Math.PI / 2;
        const ring = Array.from({ length: 41 }, (_, i) => airshow.toPage(r * Math.cos(a + (i / 40) * Math.PI * 2.05), y + r * Math.sin(a + (i / 40) * Math.PI * 2.05)));
        const at = Math.min(40, Math.floor(k * 40)), tip = ring[at];
        path.setAttribute('points', ring.slice(0, at + 1).map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' '));
        dot.setAttribute('cx', String(tip.x)); dot.setAttribute('cy', String(tip.y));
        line.style.opacity = String(k < 1.2 ? 1 : Math.max(0, 1 - (k - 1.2) * 5));
      } else if (run.route.length) {
        line.style.opacity = '1';
        path.setAttribute('points', [...(run.lead.length ? [] : [airshow.toJet()]), ...run.route.map((q) => airshow.toPage(q.x, q.y))].map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' '));
      }

      // One of them shouts for something.
      const s = shout.current!, ask = run.request;
      if (ask) {
        if (asked !== ask.at) {
          asked = ask.at;
          s.dataset.who = String(ask.diver);
          s.querySelector('b')!.textContent = FIGURE[ask.is].wish;
          s.querySelector('path')!.setAttribute('d', FIGURE[ask.is].line);
          s.style.animation = 'none'; void s.offsetWidth; s.style.animation = '';
        }
        const at = airshow.toHead(ask.diver), room = s.offsetWidth / 2 + 8, x = Math.max(room, Math.min(innerWidth - room, at.x));
        s.style.transform = `translate(${x.toFixed(1)}px, ${(at.y - 12).toFixed(1)}px) translate(-50%, -100%)`;
        s.style.setProperty('--tail', `${(at.x - x).toFixed(1)}px`);
        s.style.setProperty('--left', run.rules.waits < Infinity ? String(Math.max(0, 1 - (run.time - ask.at) / run.rules.waits)) : '0');
      }
      s.classList.toggle('up', !!ask);
      s.classList.toggle('aside', run.holding || run.route.length > 0); // not over the line

      // And the sky names what she did.
      const did = run.last, q = pop.current!;
      if (did && run.done.length !== popped && !run.told) {
        popped = run.done.length;
        q.innerHTML = `${FIGURE[did.is].name}${did.again ? ' again' : '!'}<small>+${Math.max(1, Math.round((did.gain / run.rules.takes) * 100))}%</small>`;
        q.className = `figure up${did.again ? ' again' : did.wished ? ' wished' : ''}`;
        const at = airshow.toJet(), c = airshow.clear, room = q.offsetWidth / 2 + 10;
        q.style.left = `${Math.max(room, Math.min(innerWidth - room, at.x)).toFixed(0)}px`;
        q.style.top = `${Math.max(c.top + 40, Math.min(innerHeight - c.bottom - 190, at.y - 46)).toFixed(0)}px`;
        q.style.animation = 'none'; void q.offsetWidth; q.style.animation = '';
      }
      if (!did || run.time > did.at + POPS) q.classList.remove('up');

      const b = deed.current!, label = run.finaleAt === null ? 'Roll' : 'Flares';
      if (b.textContent !== label) b.textContent = label;
      b.disabled = run.finaleAt === null ? !run.open || run.rollAt !== null : !run.showers || run.flares.length >= FLARES;
      b.classList.toggle('wanted', run.request?.is === 'roll' && run.rollAt === null);
      b.classList.toggle('now', run.showers && run.flares.length < FLARES);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { airshow.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 6 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); jet(false, 0); };
  }, [airshow]);

  const down = (e: PointerEvent) => {
    const run = game.flyby;
    if (!run?.open || paused || e.button !== 0 || finger.current !== null || (e.target as Element).closest('button')) return;
    e.preventDefault();
    finger.current = e.pointerId;
    drawn.current = true;
    root.current!.setPointerCapture(e.pointerId);
    const p = airshow.toSky(e.clientX, e.clientY);
    run.touch(p.x, p.y);
  };
  const move = (e: PointerEvent) => {
    const run = game.flyby;
    if (!run || paused || e.pointerId !== finger.current) return;
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const c of all.length ? all : [e.nativeEvent]) { const p = airshow.toSky(c.clientX, c.clientY); run.drag(p.x, p.y); } // every bend of a quick swipe
  };
  const up = (e: PointerEvent) => { if (e.pointerId !== finger.current) return; finger.current = null; game.flyby?.lift(); };
  const act = () => { if (!paused) game.flyby?.roll(); };

  const run = kept.current = game.flyby ?? kept.current; // stays up while the view fades
  const said = run?.told ? tallyOf(run.result) : null;
  return (
    <div className="bench flyby" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Fly a stunt show for the squad. The arrow keys fly her, and Enter rolls her and lets go of flares."
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <svg className="trace" ref={trace} aria-hidden="true"><polyline /><circle r="15" /></svg>
      <p className="figure" ref={pop} aria-hidden="true" />
      <div className="wish" ref={shout} aria-hidden="true"><svg viewBox="-1 -1 34 34"><path /></svg><b /></div>
      <div className="top" ref={top}>
        <strong>Put on a show</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} aria-live="polite" />
        <div className="mood" ref={mood}><span>Morale</span><span className="gauge"><i /></span><b>0%</b></div>
        <button type="button" className="deed" ref={deed} onPointerDown={(e) => { if (e.button === 0) { e.preventDefault(); act(); } }} onClick={(e) => { if (!e.detail) act(); }}>Roll</button>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
