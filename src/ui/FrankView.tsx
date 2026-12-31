import { useEffect, useRef, type PointerEvent } from 'react';
import { EXTRACT_CLOCK } from '../game/config';
import { SKY_LANE, type Chore, type FlightResult, type FrankRun } from '../game/frank';
import { OilRun } from '../game/oil';
import type { Game } from '../game/game';
import type { Cutaway } from '../scene/cutaway';
import { pelican } from './sound';

const GAIN = 1.5; // the Pelican moves further than the thumb, so you never run out of screen

/** Everything on his list, and what the squad would call it. */
const CHORES: Record<Chore, { name: string; doing: string; art: string }> = {
  tea: { name: 'Tea', doing: 'having a nice cup of Liber-tea', art: 'M5 9h11v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 11h2a2 2 0 0 1 0 5h-2M8 3c-1 1 1 2 0 3M12 3c-1 1 1 2 0 3' },
  fish: { name: 'Fish', doing: 'feeding Admiral Bubbles', art: 'M3 12c4-6 10-6 14 0-4 6-10 6-14 0zM17 12l4-4v8zM7.5 11h.01' },
  view: { name: 'View', doing: 'admiring the view from space', art: 'M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18zM4 16c4-4.5 12-4.5 16 0M8 8h.01M12.5 6.5h.01M16 9.5h.01' },
  song: { name: 'Anthem', doing: 'practicing the anthem', art: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-2.5-2.5A2.5 2.5 0 0 1 9 18zM19 16a2.5 2.5 0 1 1-2.5-2.5A2.5 2.5 0 0 1 19 16z' },
  nap: { name: 'Nap', doing: 'taking a nap', art: 'M4 5h7l-7 8h7M14 11h6l-6 8h6' },
};
export const said = (seconds: number) => { const s = Math.ceil(seconds); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** What the squad thinks of it. */
export function landing(r: FlightResult): { title: string; line: string } {
  if (r.left <= 0) return { title: 'Right on time. Barely.', line: `${r.done.length} of ${r.list.length} on Frank's list. The squad saw all three minutes of it.` };
  const line = r.caught.length ? `Seen ${CHORES[r.caught.at(-1) as Chore].doing}. Nobody will believe the report.` : r.dents ? `Nobody saw a thing, except ${r.dents === 1 ? 'one mountain' : `${r.dents} mountains`}.` : 'Nobody suspects a thing. Flight time without stops: 14 seconds.';
  return { title: r.left === Infinity ? `Landed after ${r.waited < EXTRACT_CLOCK ? 'only ' : ''}${said(r.waited)}` : `Landed with ${said(r.left)} to spare`, line };
}

/** One line about the state of the flight, for the strip between the two views. */
function news(run: FrankRun, helped: boolean): { text: string; tone: '' | 'call' | 'air' | 'peak' | 'fine' } {
  const { call, danger } = run, again = run.chore ? `${CHORES[run.chore].name} starts over.` : '';
  if (run.phase === 'leave') return { text: 'A mech gets here in seconds. So why does an empty Pelican take 3 minutes?', tone: '' };
  if (run.phase === 'rush') return { text: run.left > 0 ? 'Now he is in a hurry.' : 'Out of time. Now he is in a hurry.', tone: 'fine' };
  if (run.phase === 'land') return { text: 'Landed. He even manages to look out of breath.', tone: 'fine' };
  if (run.time < run.caughtAt + 1.4 && run.caught.length) return { text: `${run.calls.filter((c) => c.caught).at(-1)?.diver ?? 'The squad'} saw everything. ${again}`, tone: 'air' };
  if (run.time < run.hitAt + 1.2) return { text: `That was a mountain. ${again}`, tone: 'peak' };
  if (call) return run.onAir ? { text: `${call.diver} is watching. ${run.onStick ? 'Very professional.' : ''}`, tone: 'air' } : { text: run.flying ? `${call.diver} is calling. Keep holding.` : `${call.diver} is calling. Hold to look busy!`, tone: 'call' };
  if (danger && danger.eta < 2.6) return { text: run.flying ? 'Mountain! Drag to steer around it.' : 'Mountain! Hold and drag to steer.', tone: 'peak' };
  if (run.flying) return { text: 'Frank is flying. Let go, or his list never gets done.', tone: '' };
  if (!helped) return { text: 'Frank has a list. Hold anywhere to make him fly.', tone: '' };
  return { text: run.chore ? `Frank is ${CHORES[run.chore].doing}.` : '', tone: '' };
}

interface Props { game: Game; cutaway: Cutaway; paused: boolean; onPause: () => void }

/** Flying down to the squad, three minutes of it: a thumb down makes Frank fly, lifted he goes back to his list. */
export function FrankView({ game, cutaway, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const strip = useRef<HTMLParagraphElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const warning = useRef<HTMLElement>(null);
  const video = useRef<HTMLDivElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  if (!(game.frank instanceof OilRun)) Object.assign(window, { flight: game.frank, cutaway }); // for tests/browser.mjs
  const finger = useRef<{ id: number; x: number; hand: number } | null>(null);

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), run: FrankRun | null = null, helped = false;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: g, paused: p } = live.current, on = g.frank instanceof OilRun ? null : g.frank;
      if (on !== run && on) helped = false;
      if (on) run = on; else finger.current = null;
      const rush = on?.phase === 'rush', down = on?.phase === 'land' ? on.time - on.since : 0;
      pelican(!!on && !p, on ? (rush ? 2.2 : on.flying ? 0.5 + Math.abs(on.vx) / 14 : 0.05) : 0, down > 1.4 ? down - 0.8 : 0);
      shown = Math.max(0, Math.min(1, shown + dt * (on && (still || on.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      if (run.flying && run.phase === 'fly' && run.time > run.turnedAt + 0.6) helped = true;
      const left = run.clock, seam = `${cutaway.seam * 100}%`;
      bar.current!.style.transform = `scaleX(${Math.min(1, left / EXTRACT_CLOCK)})`;
      const time = said(run.timed ? left : run.waited); // without a limit it counts up
      if (clock.current!.textContent !== time) clock.current!.textContent = time;
      el.classList.toggle('hurry', left < 30 && run.phase === 'fly');
      el.classList.toggle('open', run.time > 1.4);
      el.classList.toggle('danger', run.phase === 'fly' && !!run.danger && run.danger.eta < 2.6);
      const { text, tone } = news(run, helped), s = strip.current!;
      s.style.top = seam;
      if (s.textContent !== text) s.textContent = text;
      if (s.dataset.tone !== tone) s.dataset.tone = tone;
      // Everything on the list fills up like a glass.
      for (const [i, li] of [...list.current!.children].entries()) {
        const of = run.progress[i] ?? 0;
        (li as HTMLElement).style.setProperty('--done', of.toFixed(3));
        li.classList.toggle('now', run.at === i && run.phase === 'fly'); li.classList.toggle('done', of >= 1); li.classList.toggle('busy', run.busy && run.at === i); li.classList.toggle('lost', run.shaken && run.at === i && run.phase === 'fly');
      }
      const danger = run.phase === 'fly' ? run.danger : null, at = danger && danger.eta < 2.6 ? cutaway.skies.mark(danger.peak) : null, w = warning.current!;
      w.style.visibility = at ? 'visible' : 'hidden';
      if (at && danger) { // next to the mountain, pointing at the way around it
        const side = run.wayAround(danger.peak);
        w.dataset.way = side > 0 ? 'right' : 'left';
        w.style.transform = `translate(${Math.max(30, Math.min(innerWidth - 30, at.x * innerWidth + side * 74))}px, ${cutaway.seam * innerHeight * 0.42}px)`;
      }
      // The frame around a video call.
      const call = run.phase === 'fly' ? run.call : null, v = video.current!, { x, y, w: wide, h: tall } = cutaway.frame;
      v.style.visibility = call ? 'visible' : 'hidden';
      if (call) {
        v.style.cssText = `visibility: visible; left: ${x}px; top: ${y}px; width: ${wide}px; height: ${tall}px`;
        v.dataset.state = run.onAir ? (call.caught ? 'caught' : 'fine') : 'ringing';
        const label = v.lastElementChild!;
        if (label.textContent !== call.diver) label.textContent = call.diver;
      }
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { cutaway.clear = innerHeight - list.current!.getBoundingClientRect().top + 8; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [list.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); pelican(false, 0, 0); };
  }, [cutaway]);

  const start = (e: PointerEvent<HTMLDivElement>) => {
    const run = game.frank;
    if (!run || paused || e.button !== 0 || finger.current || (e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    run.hold(true);
    finger.current = { id: e.pointerId, x: e.clientX, hand: run.x };
  };
  const move = (e: PointerEvent) => {
    const run = game.frank, f = finger.current;
    if (!run || paused || f?.id !== e.pointerId) return;
    const to = f.hand + ((e.clientX - f.x) / Math.min(innerWidth, 560)) * SKY_LANE * 2 * GAIN;
    run.steer(to);
    if (Math.abs(to) > SKY_LANE) { f.hand = run.hand; f.x = e.clientX; } // past the edge: turning back works at once
  };
  const end = (e: PointerEvent) => { if (finger.current?.id === e.pointerId) { finger.current = null; game.frank?.hold(false); } };
  // A thumb that was down when the game was paused is not down any more.
  useEffect(() => { if (paused) { finger.current = null; game.frank?.hold(false); } }, [game, paused]);

  const run = game.frank instanceof OilRun ? null : game.frank, last = run?.result ?? game.lastFlight, r = last?.oil ? null : last, verdict = r && (!run || run.ended) ? landing(r) : null;
  return (
    <div className="bench frank" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Fly Pelican-1 to the squad"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onContextMenu={(e) => e.preventDefault()}>
      <div className="glass" aria-hidden="true" />
      <div className="video" ref={video} aria-hidden="true"><i /><b /></div>
      <b className="peak" ref={warning} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 12h15M12 5l7 7-7 7" /></svg></b>
      <div className="top">
        <strong>Extraction</strong>
        <span className="clock"><b ref={clock}>3:00</b></span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time" style={{ visibility: r?.left === Infinity ? 'hidden' : undefined }}><span ref={bar} /></span>
      </div>
      <p className="news" ref={strip} />
      <ol className="list" ref={list} aria-label="Frank's list">
        {(r?.list ?? []).map((c) => <li key={c}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={CHORES[c].art} /></svg><span>{CHORES[c].name}</span></li>)}
      </ol>
      {verdict && <div className="verdict" role="status"><h2>{verdict.title}</h2><p>{verdict.line}</p></div>}
    </div>
  );
}
