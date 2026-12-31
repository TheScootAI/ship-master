import { useEffect, useRef, type PointerEvent } from 'react';
import { EXTRACT_CLOCK } from '../game/config';
import { SKY_LANE, type FlightResult } from '../game/frank';
import type { Game } from '../game/game';
import { OilRun, TANKS } from '../game/oil';
import type { Cutaway } from '../scene/cutaway';
import { said } from './FrankView';
import { pelican, pumping } from './sound';

const GAIN = 1.4; // the Pelican moves further than the thumb, so you never run out of screen

/** Nobody says 100% who has spilled some of it. */
export const shareOf = (got: number): string => `${got > 0.9999 ? 100 : Math.min(99, Math.floor(got * 100))}%`;

/** What was brought home, in the order in which it matters. */
export function pumped(r: FlightResult): { title: string; line: string; short: string } {
  const { got, bursts, samples } = r.oil!, seen = r.caught.length;
  const how = r.left <= 0 ? 'The clock ran out first.' : seen ? `The squad heard the pump ${seen === 1 ? 'once' : `${seen} times`}.` : bursts ? `${bursts === 1 ? 'One burst hose' : `${bursts} burst hoses`}, and nobody will ever know.` : 'And nobody suspects a thing.';
  return { title: `Oil ${shareOf(got)}, samples ${samples}`, line: `Also on board: 4 Helldivers. ${how}`, short: bursts ? `${bursts} burst ${bursts === 1 ? 'hose' : 'hoses'}` : seen ? `heard ${seen === 1 ? 'once' : `${seen} times`}` : 'and nobody suspects a thing' };
}

type Tone = '' | 'call' | 'air' | 'peak' | 'fine';
/** The one thing to know right now, for the strip between the two views. `knows` is how much the player has already done by hand. */
function news(run: OilRun, knows: { pump: boolean; ease: boolean }): { text: string; tone: Tone } {
  const { call, time: t } = run;
  if (run.phase === 'leave') return { text: 'Meanwhile, at an oil tank on the other side of the planet', tone: '' };
  if (run.phase === 'rush') return { text: run.left > 0 ? 'Every last drop. Now he is in a hurry.' : 'Out of time. The rest has to stay here.', tone: 'fine' };
  if (run.phase === 'land') return { text: 'The oil got the seats.', tone: 'fine' };
  if (run.loose) return { text: 'The hose burst! Frank puts it back on.', tone: 'air' };
  if (call?.caught) return { text: `${call.diver} heard the pump!`, tone: 'air' };
  if (call) return run.onAir ? { text: `${call.diver} is watching. Look worried.`, tone: 'air' } : { text: run.pumping ? `${call.diver} is calling. Let go of the pump!` : `${call.diver} is calling. Hands off the pump.`, tone: 'call' };
  if (run.pressure >= run.red) return { text: 'Too much! Let go!', tone: 'peak' };
  if (run.straight < 0.62) return { text: `Wind! Hold and drag ${run.x > 0 ? 'left' : 'right'}.`, tone: 'peak' };
  if (run.counted && !run.hurry) return { text: `${run.samples} samples!`, tone: 'fine' };
  if (run.hurry && t < run.askedAt + 11) return { text: 'Now it is a rescue. The pump goes faster.', tone: 'fine' };
  if (!knows.pump) return { text: 'Hold anywhere to pump.', tone: '' };
  if (!knows.ease) return { text: run.pressure >= run.green ? 'Good. Let go before the red.' : 'Keep the needle in the green.', tone: '' };
  return { text: run.hurry ? 'Get the rest of it out, and then the heroes.' : 'The heroes can wait. Get all of it out.', tone: '' };
}

interface Props { game: Game; cutaway: Cutaway; paused: boolean; onPause: () => void }

/** Frank at the pump: a thumb down pumps and steers, lifted the pressure falls. */
export function OilView({ game, cutaway, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null), bar = useRef<HTMLSpanElement>(null), clock = useRef<HTMLElement>(null), strip = useRef<HTMLParagraphElement>(null);
  const desk = useRef<HTMLDivElement>(null), gauge = useRef<HTMLDivElement>(null), arrow = useRef<HTMLElement>(null), video = useRef<HTMLDivElement>(null), badge = useRef<HTMLElement>(null), title = useRef<HTMLElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const oil = game.frank instanceof OilRun ? game.frank : null;
  if (oil) Object.assign(window, { oil, cutaway }); // for tests/browser.mjs
  const finger = useRef<{ id: number; x: number; hand: number } | null>(null);

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const put = (e: Element, text: string) => { if (e.textContent !== text) e.textContent = text; };
    let raf = 0, shown = 0, last = performance.now(), run: OilRun | null = null, knows = { pump: false, ease: false }, loud = false;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: g, paused: p } = live.current, on = g.frank instanceof OilRun ? g.frank : null;
      if (on !== run && on) { knows = { pump: false, ease: false }; desk.current!.style.setProperty('--green', `${on.green * 100}%`); desk.current!.style.setProperty('--red', `${on.red * 100}%`); }
      if (on) run = on; else finger.current = null;
      if (on || loud) { // only while it is Frank's turn: the engines belong to the deliveries too
        const down = on?.phase === 'land' ? on.time - on.since : 0;
        pelican(!!on && !p, on ? (on.phase === 'rush' ? 2.2 : on.phase === 'land' ? 0.4 : 0.12 + Math.abs(on.vx) / 14) : 0, down > 1.4 ? down - 0.8 : 0);
        pumping(!!on && !p, on ? on.pressure : 0, on ? on.flow : 0, !!on && on.tank < TANKS && on.tanks[on.tank] < 0.14);
        loud = !!on;
      }
      shown = Math.max(0, Math.min(1, shown + dt * (on && (still || on.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      if (run.phase === 'fly' && run.pumping && run.pressure > run.green) knows.pump = true;
      if (knows.pump && !run.pumping && run.pressure > 0 && run.pressure < run.green) knows.ease = true;
      if (run.tank > 0) knows.pump = knows.ease = true;
      const left = run.clock, seam = `${cutaway.seam * 100}%`, busy = run.phase === 'fly' || run.phase === 'leave';
      bar.current!.style.transform = `scaleX(${Math.min(1, left / EXTRACT_CLOCK)})`;
      put(clock.current!, said(run.timed ? left : run.waited)); // without a limit it counts up
      put(title.current!, run.hurry ? 'Rescue' : 'Oil run');
      el.classList.toggle('hurry', left < 30 && run.phase === 'fly');
      el.classList.toggle('open', run.time > 1.4);
      const { text, tone } = news(run, knows), s = strip.current!;
      s.style.top = seam;
      put(s, text);
      if (s.dataset.tone !== tone) s.dataset.tone = tone;
      // The needle, and how full the three tanks are.
      const d = desk.current!, zone = run.loose ? 'burst' : run.pressure >= run.red ? 'red' : run.pressure >= run.green ? 'green' : 'low';
      gauge.current!.style.setProperty('--at', `${(run.pressure * 100).toFixed(1)}%`);
      if (d.dataset.zone !== zone) d.dataset.zone = zone;
      d.classList.toggle('off', !busy);
      d.classList.toggle('known', knows.pump);
      for (const [i, li] of [...d.querySelectorAll('li')].entries()) { li.style.setProperty('--full', run.tanks[i].toFixed(3)); li.classList.toggle('now', run.tank === i && busy); li.classList.toggle('dry', run.tanks[i] === 0); }
      const b = badge.current!;
      b.classList.toggle('on', run.counted && !run.call); // a call gets this corner
      if (run.counted) put(b, `${run.samples} samples`);
      // Off the pipe: which way back.
      const w = arrow.current!, bent = run.phase === 'fly' && run.straight < 0.62 && !run.loose && !run.call;
      w.style.visibility = bent ? 'visible' : 'hidden';
      if (bent) { w.dataset.way = run.x > 0 ? 'left' : 'right'; w.style.transform = `translate(${innerWidth / 2 + (run.x > 0 ? -1 : 1) * Math.min(120, innerWidth * 0.3)}px, ${cutaway.seam * innerHeight * 0.55}px)`; }
      // The frame around a video call.
      const call = run.phase === 'fly' ? run.call : null, v = video.current!, { x, y, w: wide, h: tall } = cutaway.frame;
      v.style.visibility = call ? 'visible' : 'hidden';
      if (call) {
        v.style.cssText = `visibility: visible; left: ${x}px; top: ${y}px; width: ${wide}px; height: ${tall}px`;
        v.dataset.state = run.onAir ? (call.caught ? 'caught' : 'fine') : 'ringing';
        put(v.lastElementChild!, call.diver);
      }
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { if (live.current.game.frank instanceof OilRun) cutaway.clear = innerHeight - desk.current!.getBoundingClientRect().top + 6; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [desk.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); if (loud) { pelican(false, 0, 0); pumping(false, 0, 0, false); } };
  }, [cutaway]);
  // The two games with Frank cover different parts of the picture.
  useEffect(() => { if (oil) cutaway.clear = innerHeight - desk.current!.getBoundingClientRect().top + 6; }, [oil, cutaway]);

  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (!oil || paused || e.button !== 0 || finger.current || (e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    oil.hold(true);
    finger.current = { id: e.pointerId, x: e.clientX, hand: oil.hand };
  };
  const move = (e: PointerEvent) => {
    const f = finger.current;
    if (!oil || paused || f?.id !== e.pointerId) return;
    // On from where the wind has it by now, so the thumb and the wind add up.
    oil.steer(oil.hand + ((e.clientX - f.x) / Math.min(innerWidth, 560)) * SKY_LANE * 2 * GAIN);
    f.x = e.clientX;
  };
  const end = (e: PointerEvent) => { if (finger.current?.id === e.pointerId) { finger.current = null; oil?.hold(false); } };
  // A thumb that was down when the game was paused is not down any more.
  useEffect(() => { if (paused) { finger.current = null; if (game.frank instanceof OilRun) game.frank.hold(false); } }, [game, paused]);

  const r = oil?.result ?? game.lastFlight, verdict = r?.oil && (!oil || oil.ended) ? pumped(r) : null;
  return (
    <div className="bench frank oil" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Help Frank pump the oil"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onContextMenu={(e) => e.preventDefault()}>
      <div className="glass" aria-hidden="true" />
      <div className="video" ref={video} aria-hidden="true"><i /><b /></div>
      <b className="peak" ref={arrow} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 12h15M12 5l7 7-7 7" /></svg></b>
      <div className="top">
        <strong ref={title}>Oil run</strong>
        <span className="clock"><b ref={clock}>3:00</b></span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time" style={{ visibility: r?.left === Infinity ? 'hidden' : undefined }}><span ref={bar} /></span>
      </div>
      <b className="samples" ref={badge} />
      <p className="news" ref={strip} />
      <div className="pump" ref={desk}>
        <div className="gauge" ref={gauge} aria-hidden="true"><span>Pressure</span><i /></div>
        <ol aria-label="Oil left in the tanks">{Array.from({ length: TANKS }, (_, i) => <li key={i}><i /><span>Tank {i + 1}</span></li>)}</ol>
      </div>
      {verdict && <div className="verdict" role="status"><h2>{verdict.title}</h2><p>{verdict.line}</p></div>}
    </div>
  );
}
