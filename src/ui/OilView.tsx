import { useEffect, useRef, type PointerEvent } from 'react';
import type { FlightResult } from '../game/frank';
import type { Game } from '../game/game';
import { OilRun, TANKS } from '../game/oil';
import type { Cutaway } from '../scene/cutaway';
import { said } from './FrankView';
import { pelican, pumping } from './sound';

/** Nobody says 100% who has spilled some of it. */
export const shareOf = (got: number): string => `${got > 0.9999 ? 100 : Math.min(99, Math.floor(got * 100))}%`;

/** What was brought home, in the order in which it matters. */
export function pumped(r: FlightResult): { title: string; line: string; short: string } {
  const { got, bursts, samples } = r.oil!, late = r.left <= 0;
  return {
    title: 'Squad picked up',
    line: `Oil: ${shareOf(got)}. Samples: ${samples}. Helldivers: also 4.${late ? ' Time ran out at the pump.' : bursts ? ` The hose burst ${bursts === 1 ? 'once' : `${bursts} times`}.` : ''}`,
    short: late ? 'then time ran out' : bursts ? `${bursts} burst ${bursts === 1 ? 'hose' : 'hoses'}` : 'and the squad too',
  };
}

type Tone = '' | 'air' | 'fine';
/** What is going on, for the strip between the two views. What to do is on the button. */
function news(run: OilRun): { text: string; tone: Tone } {
  switch (run.line) {
    case 'oil-far': case 'oil-call': return { text: 'The ship calls Frank', tone: '' };
    case 'oil-answer': return { text: 'The oil comes first', tone: '' };
    case 'oil-ask': return { text: 'One tank is empty. The ship calls the squad.', tone: '' };
    case 'oil-count': return { text: `The squad has ${run.samples} samples!`, tone: 'fine' };
    case 'oil-rescue': return { text: 'Now they are worth picking up', tone: 'fine' };
    case 'oil-knew': return { text: `The squad has ${run.samples} samples!`, tone: 'fine' };
    case 'oil-hurry': return { text: 'Now Frank is in a hurry', tone: 'fine' };
  }
  if (run.phase === 'rush') return { text: run.left > 0 ? 'All the oil is on board. Off to the squad!' : 'Time is up. Off to the squad!', tone: 'fine' };
  if (run.phase === 'land') return { text: 'The oil got the seats.', tone: 'fine' };
  if (run.loose) return { text: 'Too much pressure! The hose burst.', tone: 'air' };
  return { text: run.hurry ? 'Empty the last tanks, then get the squad' : 'Empty the tanks, then get the squad', tone: '' };
}

type Press = 'hold' | 'on' | 'near' | 'rest' | 'burst';
/** The one thing to do right now, on the button. */
function order(run: OilRun): { text: string; press: Press } {
  if (run.loose) return { text: 'Wait, Frank fixes it', press: 'burst' };
  if (run.near) return { text: 'Let go!', press: 'near' };
  if (run.pumping) return { text: run.pressure < run.green ? 'Keep holding' : 'Good! Oil is flowing', press: 'on' };
  if (run.pressure > run.green + 0.12) return { text: 'Good! Oil is flowing', press: 'rest' };
  return { text: run.learned ? 'Hold again' : 'Hold to pump', press: 'hold' };
}

interface Props { game: Game; cutaway: Cutaway; paused: boolean; onPause: () => void }

/** Frank at the pump, with one button: hold it to pump, and let go before the red. While somebody talks, a tap goes on. */
export function OilView({ game, cutaway, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null), bar = useRef<HTMLSpanElement>(null), clock = useRef<HTMLElement>(null), strip = useRef<HTMLParagraphElement>(null);
  const desk = useRef<HTMLDivElement>(null), gauge = useRef<HTMLDivElement>(null), button = useRef<HTMLDivElement>(null), video = useRef<HTMLDivElement>(null), badge = useRef<HTMLElement>(null), title = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const oil = game.frank instanceof OilRun ? game.frank : null;
  if (oil) Object.assign(window, { oil, cutaway }); // for tests/browser.mjs
  const finger = useRef<number | null>(null);

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const put = (e: Element, text: string) => { if (e.textContent !== text) e.textContent = text; };
    const mark = (e: HTMLElement, key: string, value: string) => { if (e.dataset[key] !== value) e.dataset[key] = value; };
    let raf = 0, shown = 0, last = performance.now(), run: OilRun | null = null, loud = false;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: g, paused: p } = live.current, on = g.frank instanceof OilRun ? g.frank : null;
      if (on) run = on; else finger.current = null;
      if (on || loud) { // only while it is Frank's turn: the engines belong to the deliveries too
        const down = on?.phase === 'land' ? on.time - on.since : 0, quiet = on?.story ? 0.45 : 1;
        pelican(!!on && !p, on ? (on.phase === 'rush' ? 2.2 : on.phase === 'land' ? 0.4 : 0.12) : 0, down > 1.4 ? down - 0.8 : 0);
        pumping(!!on && !p, on ? on.pressure * quiet : 0, on ? on.flow * quiet : 0, !!on && on.tank < TANKS && on.tanks[on.tank] < 0.14);
        loud = !!on;
      }
      shown = Math.max(0, Math.min(1, shown + dt * (on && (still || on.time > 0.2) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      const { line } = run, left = run.clock, works = run.phase === 'fly' && !run.story;
      el.classList.toggle('telling', !!line);
      el.classList.toggle('far', line === 'oil-far');
      el.classList.toggle('open', line !== 'oil-far');
      el.classList.toggle('hurry', left < 30 && works);
      // The bar at the top is the job: how much of the oil is on board.
      bar.current!.style.transform = `scaleX(${run.got})`;
      put(title.current!, `Oil ${shareOf(run.got)}`);
      put(clock.current!, run.timed ? said(left) : '');
      const { text, tone } = news(run), s = strip.current!;
      s.style.top = `${cutaway.seam * 100}%`;
      put(s, text); mark(s, 'tone', tone);
      // The needle, and under it the button.
      const d = desk.current!, { style } = gauge.current!, percent = (v: number) => `${(v * 100).toFixed(1)}%`, { text: what, press } = order(run);
      style.setProperty('--at', percent(run.pressure)); style.setProperty('--green', percent(run.green)); style.setProperty('--red', percent(run.red));
      mark(d, 'zone', run.loose ? 'burst' : run.pressure >= run.red ? 'red' : run.pressure >= run.green ? 'green' : 'low');
      d.classList.toggle('off', !works);
      d.classList.toggle('new', !run.learned);
      put(button.current!, what); mark(button.current!, 'press', press);
      badge.current!.classList.toggle('on', run.counted && !run.call); // a call gets this corner
      if (run.counted) put(badge.current!, `${run.samples} samples`);
      // The frame around a video call.
      const call = run.phase === 'fly' ? run.call : null, v = video.current!, { x, y, w: wide, h: tall } = cutaway.frame;
      v.style.visibility = call ? 'visible' : 'hidden';
      if (call) {
        v.style.cssText = `visibility: visible; left: ${x}px; top: ${y}px; width: ${wide}px; height: ${tall}px`;
        mark(v, 'state', 'fine');
        put(v.lastElementChild!, call.diver);
      }
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { if (live.current.game.frank instanceof OilRun) cutaway.clear = innerHeight - gauge.current!.getBoundingClientRect().top + 6; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [desk.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); if (loud) { pelican(false, 0, 0); pumping(false, 0, 0, false); } };
  }, [cutaway]);
  // The two games with Frank cover different parts of the picture.
  useEffect(() => { if (oil) cutaway.clear = innerHeight - gauge.current!.getBoundingClientRect().top + 6; }, [oil, cutaway]);

  // The button is where you look, but a thumb anywhere will do.
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (!oil || paused || e.button !== 0 || finger.current !== null || (e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    oil.hold(true);
    finger.current = e.pointerId;
  };
  const end = (e: PointerEvent) => { if (finger.current === e.pointerId) { finger.current = null; oil?.hold(false); } };
  // A thumb that was down when the game was paused is not down any more.
  useEffect(() => { if (paused) { finger.current = null; if (game.frank instanceof OilRun) game.frank.hold(false); } }, [game, paused]);

  const r = oil?.result ?? game.lastFlight, verdict = r?.oil && (!oil || oil.ended) ? pumped(r) : null;
  return (
    <div className="bench frank oil" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Hold to pump the oil, and let go before the red"
      onPointerDown={start} onPointerUp={end} onPointerCancel={end} onContextMenu={(e) => e.preventDefault()}>
      <div className="glass" aria-hidden="true" />
      <div className="video" ref={video} aria-hidden="true"><i /><b /></div>
      <div className="top">
        <strong ref={title}>Oil 0%</strong>
        <span className="clock"><b ref={clock} /></span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="far-card"><h2>Meanwhile, far away</h2><p>Frank is pumping oil. He should be picking up the squad.</p></div>
      <b className="samples" ref={badge} />
      <p className="news" ref={strip} />
      <p className="go-on">Tap to go on</p>
      <div className="pump" ref={desk}>
        <p className="job"><b>Your job: pump out the oil</b> Hold the button. Let go before the red.</p>
        <div className="gauge" ref={gauge} aria-hidden="true"><span>Low</span><span>Good</span><span>Burst</span><i /></div>
        <div className="press" ref={button}>Hold to pump</div>
      </div>
      {verdict && <div className="verdict" role="status"><h2>{verdict.title}</h2><p>{verdict.line}</p></div>}
    </div>
  );
}
