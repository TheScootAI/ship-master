import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { SIZE, bearing, type SeekRun, type Target } from '../game/seek';
import type { Proving } from '../scene/proving';
import { showClock } from './clock';
import { tallyOf } from './seek';
import { follow } from './touches';

/** What to do now, in a few words, and whether it is bad news. */
function advice(run: SeekRun): [string, boolean] {
  const { time: t, here: g, oops } = run;
  if (run.exam) return [run.doneAt < Infinity ? '' : 'Now it tries by itself.', false];
  if (run.late) return ['Time is up!', true];
  if (!run.open) return ['', false];
  if (!g) return [run.lessons ? 'It learned that.' : '', false];
  const on = g.targets.filter((q) => q.taggedAt !== null), wrong = on.find((q) => q.friend && q.hitAt === Infinity), bots = g.targets.filter((q) => !q.friend && q.hitAt === Infinity);
  if (wrong) return [`That is ${run.nameOf(wrong)}! Tap again to undo.`, true];
  if (oops && t - oops.at < 1.4 && g.targets.some((q) => q.friend && q.hitAt < Infinity)) return [`It thinks ${oops.who} is a bot now.`, true];
  if (on.some((q) => q.lostAt !== null)) return ['Keep them in the circle!', true];
  if (!bots.some((q) => run.inside(q))) return [run.lessons ? 'Move the circle over them.' : 'Drag the circle over them.', false];
  if (bots.some((q) => q.taggedAt === null)) return [g.targets.some((q) => q.fake) ? 'Bots only. Somebody is lying.' : g.targets.some((q) => q.kind === 'mech') ? 'Tap only the bots. The grey mech is ours.' : 'Tap only the bots.', false];
  return ['Keep them in the circle...', false];
}

const TRI = 'M0 -30 L28 20 L-28 20 Z', MARKS = 12;
interface Props { game: Game; room: Proving; paused: boolean; onPause: () => void }

/** The launcher's sight, filling the screen. A finger moves the circle from anywhere, and a tap puts a triangle on whoever is there. */
export function SeekView({ game, room, paused, onPause }: Props) {
  const show = useRef<SVGGElement>(null), root = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null), clock = useRef<HTMLElement>(null), hint = useRef<HTMLParagraphElement>(null), knows = useRef<HTMLElement>(null), mixed = useRef<HTMLElement>(null);
  const ring = useRef<SVGGElement>(null), marks = useRef<(SVGGElement | null)[]>([]), arrow = useRef<SVGGElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<SeekRun | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number; moved: boolean }>());
  Object.assign(window, { sim: { seek: game.seek, room } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now();
    const put = (e: Element, s: string) => { if (e.textContent !== s) e.textContent = s; }, set = (e: Element, k: string, v: string) => { if (e.getAttribute(k) !== v) e.setAttribute(k, v); };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const { seek: run } = live.current.game;
      shown = Math.max(0, Math.min(1, shown + dt * (run && (still || run.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown); el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      const { time: t } = run;
      showClock(el, bar.current!, clock.current!, run.secondsLeft, run.seconds, 8);
      put(knows.current!, String(run.learned)); put(mixed.current!, String(run.confused.length)); mixed.current!.closest('.gauge')!.classList.toggle('brim', run.confused.length > 0);
      const [words, bad] = advice(run); put(hint.current!, words); hint.current!.classList.toggle('oops', bad);
      el.classList.toggle('parked', t > run.doneAt + 0.6);

      // The circle, and how many it is busy with.
      const c = room.toPage(run.ring.az, run.ring.el), r = run.sight.ring / room.grain, all = run.groups.filter((g) => run.there(g)), busy = all.some((g) => g.targets.some((q) => q.taggedAt !== null && q.lockedAt === null && !q.friend && q.lostAt === null));
      set(ring.current!, 'transform', `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) scale(${(r / 100).toFixed(4)})`);
      ring.current!.classList.toggle('busy', busy); ring.current!.classList.toggle('alone', run.exam); ring.current!.style.opacity = t > run.doneAt + 0.3 ? '0' : '1';
      let n = 0;
      for (const g of all) for (const q of g.targets) {
        if ((q.taggedAt === null && !q.asked) || n >= MARKS || t > q.hitAt) continue;
        const e = marks.current[n++]!, s = run.spot(q), p = room.toPage(s.az, s.el), [tall, wide] = SIZE[q.kind], size = Math.max(21, Math.min(r * 0.42, (Math.min(tall, wide * 1.3) * 0.44) / Math.hypot(q.x, q.z) / room.grain)), fresh = Math.max(0, 1 - (t - (q.taggedAt ?? t)) * 5), held = q.lockedAt !== null, click = held ? Math.max(0, 1 - (t - q.lockedAt!) * 6) : 0;
        set(e, 'transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${((size / 30) * (1 + 0.9 * fresh + 0.35 * click)).toFixed(3)})`);
        set(e, 'class', q.asked ? 'mark ask' : `mark${q.friend ? ' friend' : ''}${held ? ' held' : ''}${q.lostAt !== null ? ' lost' : ''}`);
        e.style.setProperty('--thick', `${(150 / size).toFixed(2)}px`); e.style.setProperty('--word', `${((q.asked ? 1500 : 480) / size).toFixed(1)}px`); (e.children[1] as SVGPathElement).style.strokeDashoffset = String(1 - (held ? 1 : q.lock));
        put(e.children[2], q.asked ? '?' : q.friend ? label(run, q) : '');
      }
      for (; n < MARKS; n++) set(marks.current[n]!, 'class', 'mark off');

      // The very first time, a ring says where to tap.
      const first = run.open && !run.lessons && run.here && !run.here.targets.some((q) => q.taggedAt !== null) ? run.here.targets.find((q) => !q.friend && run.inside(q)) : undefined, e = show.current!;
      e.style.opacity = first ? '1' : '0'; if (first) { const s = run.spot(first), p = room.toPage(s.az, s.el); set(e, 'transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`); }

      // Where the next ones are, when they are not on the screen.
      const next = run.here, a = arrow.current!; let away = '0';
      if (next && run.open) {
        const m = bearing(next.x, 1.5 - run.sight.eye, next.z), p = room.toPage(m.az, m.el), w = innerWidth;
        if (p.x < 26 || p.x > w - 26) { const right = m.az > run.look; away = '1'; set(a, 'transform', `translate(${right ? w - 30 : 30} ${Math.round(Math.max(room.clear.top + 60, Math.min(innerHeight - room.clear.bottom - 40, p.y)))}) scale(${right ? 1 : -1} 1)`); }
      }
      a.style.opacity = away;
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { room.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [room]);

  const press = (e: PointerEvent) => {
    if (!game.seek || game.seek.exam || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault(); follow(e.currentTarget, e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: false });
  };
  const move = (e: PointerEvent) => {
    const f = fingers.current.get(e.pointerId), run = game.seek;
    if (!f || !run || paused) return;
    if (!f.moved && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 9) return; // thumbs are never quite still
    run.drag((e.clientX - f.x) * room.grain, (f.y - e.clientY) * room.grain);
    f.x = e.clientX; f.y = e.clientY; f.moved = true;
  };
  const lift = (e: PointerEvent, tap: boolean) => {
    const f = fingers.current.get(e.pointerId); fingers.current.delete(e.pointerId);
    if (!f || f.moved || !tap || paused || !game.seek) return;
    const s = room.toSight(f.x, f.y); game.seek.tap(s.az, s.el, 15 * room.grain);
  };

  const run = kept.current = game.seek ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null;
  return (
    <div className="bench seeking" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Teach the launcher what to lock onto. The arrow keys move the circle, and Enter puts a triangle on whoever is in the middle of it. Mark the bots, not the squad." onPointerDown={press} onPointerMove={move} onPointerUp={(e) => lift(e, true)} onPointerCancel={(e) => lift(e, false)}>
      <div className="glass" aria-hidden="true" />
      <svg className="sight" aria-hidden="true">
        <g ref={ring} className="ring">
          <circle r="100" className="back" /><circle r="100" /><circle r="93" className="thin" />
          {[0, 90, 180, 270].map((a) => <path key={a} d="M0 -110 L0 -84" transform={`rotate(${a})`} />)}
        </g>
        {Array.from({ length: MARKS }, (_, i) => <g key={i} className="mark off" ref={(e) => { marks.current[i] = e; }}><path d={TRI} className="under" /><path d={TRI} className="tri" pathLength="1" /><text y="-38" /></g>)}
        <g ref={show} className="tap-here" style={{ opacity: 0 }}><circle r="26" /><circle r="9" className="dot" /></g>
        <g ref={arrow} className="off-side" style={{ opacity: 0 }}><path d="M-14 -20 L12 0 L-14 20 Z" /></g>
      </svg>
      <div className="top" ref={top}>
        <strong>{said ? 'Launcher away' : 'Teach it to lock on'}</strong>
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} />
        <span className="gauge"><small>Bots learned</small><b><i ref={knows}>0</i> of {run?.total ?? 0}</b></span>
        <span className="gauge"><small>Friends mixed up</small><b><i ref={mixed}>0</i></b></span>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
const label = (run: SeekRun, q: Target): string => (q.who >= 0 ? run.nameOf(q) : 'OURS');
