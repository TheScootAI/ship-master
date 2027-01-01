import type { Ref } from 'react';
import type { BeatRun, Note } from '../game/beat';
import { LANES } from '../game/rhythm';
import { INTRO } from '../game/skirmish';
import { ArrowGlyph } from './ArrowGlyph';

// What moves over the map in the two strikes played to a beat. React puts the
// notes on the page once; the draw functions move them every frame.

interface Shown { notes: readonly Note[]; ref: Ref<HTMLDivElement> }
const FADE = 0.22;
const beatOf = (run: BeatRun) => ((run.time - INTRO) * run.rules.bpm) / 60;
/** Swells on every beat, so there is something to keep time by with the sound off. */
const pulse = (run: BeatRun) => (beatOf(run) > 0 && run.firing ? Math.max(0, 1 - (beatOf(run) % 1) * 3) : 0);
const verdictOf = (call: NonNullable<BeatRun['call']>) => (call.text === 'Perfect' ? 'best' : call.good ? 'good' : 'bad');
const child = (box: HTMLElement, name: string) => box.querySelector<HTMLElement>(`.${name}`)!;

/** "Perfect", "Early" and so on, over the place that was tapped. */
function showCall(run: BeatRun, call: HTMLElement): void {
  const { call: last } = run, age = last ? run.time - last.at : 9;
  call.style.opacity = String(Math.max(0, Math.min(1, (0.6 - age) * 5)));
  if (!last || age > 0.6) return;
  if (call.textContent !== last.text) call.textContent = last.text;
  call.className = `call l${last.lane} ${verdictOf(last)}`;
  call.style.transform = `translateY(${-8 * Math.min(1, age * 5)}px) scale(${1 + 0.3 * Math.max(0, 1 - age * 8)})`;
}

/** The Airburst's four lanes of falling arrows. */
export function Lanes({ notes, ref }: Shown) {
  return (
    <div className="lanes" ref={ref} aria-hidden="true">
      <p className="call" />
      <div className="pads">{LANES.map((dir) => <span key={dir}><ArrowGlyph dir={dir} /></span>)}</div>
      <div className="notes">{notes.map((n, i) => <span key={i} className={`note l${n.lane}`}><ArrowGlyph dir={LANES[n.lane]} /></span>)}</div>
    </div>
  );
}

export function laneAt(box: HTMLElement, x: number): number {
  const b = box.getBoundingClientRect();
  return Math.max(0, Math.min(3, Math.floor(((x - b.left) / b.width) * 4)));
}

/**
 * How far down the screen an arrow is, or null when it is not there. One that is
 * hit stays on its pad; any other falls on until it is below `low`, the end of
 * the strike included, and none comes in after that end.
 */
export function arrowAt(run: BeatRun, n: Note, from: number, line: number, low: number): number | null {
  const { time, rules } = run, left = n.at - time;
  if (left >= rules.fall || n.at - rules.fall > run.doneAt) return null;
  if (n.judged && n.judged !== 'miss') return time - n.judgedAt < FADE ? line : null;
  const y = from + (line - from) * (1 - left / rules.fall);
  return y < low ? y : null;
}

export function drawLanes(run: BeatRun, box: HTMLElement, from: number): void {
  const { time, rules, call: last } = run, pads = child(box, 'pads'), notes = child(box, 'notes'), pad = pads.getBoundingClientRect(), line = pad.top + pad.height / 2, low = box.clientHeight + 40;
  run.notes.forEach((n, i) => {
    const el = notes.children[i] as HTMLElement | undefined;
    if (!el) return;
    const y = arrowAt(run, n, from, line, low), since = time - n.judgedAt, hit = n.judged && n.judged !== 'miss';
    el.style.display = y === null ? 'none' : '';
    if (y === null) return;
    el.style.transform = `translate(0, ${y}px) translate(0, -50%) scale(${hit ? 1 + since * 4 : 1})`;
    el.style.opacity = String(hit ? 1 - since / FADE : Math.min(1, (rules.fall - n.at + time) * 5));
    el.classList.toggle('hit', !!hit);
    el.classList.toggle('missed', n.judged === 'miss');
  });
  pads.style.transform = `scale(${1 + pulse(run) * 0.035})`;
  LANES.forEach((_, i) => { (pads.children[i] as HTMLElement).className = last?.lane === i && time - last.at < 0.16 ? verdictOf(last) : ''; });
  showCall(run, child(box, 'call'));
}

/** The Gatling's one belt of rounds, running into the chamber. */
export function Belt({ notes, ref }: Shown) {
  return (
    <div className="belt" ref={ref} aria-hidden="true">
      <div className="links"><span /></div>
      <div className="chamber" />
      <div className="notes">{notes.map((_, i) => (
        <svg key={i} className="round" viewBox="0 0 20 60"><path className="tip" d="M6 20C6 11 8 5 10 1c2 4 4 10 4 19z" /><path className="case" d="M6 20h8l2 6v28H4V26z" /><path className="rim" d="M3.500 55.500h13V59h-13z" /></svg>
      ))}</div>
      <p className="call" />
    </div>
  );
}

const CHAMBER = 0.3; // of the way along the belt

export function drawBelt(run: BeatRun, box: HTMLElement): void {
  const { time, rules, call: last } = run, wide = box.clientWidth, home = wide * CHAMBER, speed = (wide - home) / rules.fall; // pixels a second
  run.notes.forEach((n, i) => {
    const el = child(box, 'notes').children[i] as SVGElement | undefined;
    if (!el) return;
    const left = n.at - time, since = time - n.judgedAt, hit = n.judged && n.judged !== 'miss', x = home + left * speed;
    const seen = left < rules.fall && (hit ? since < 0.4 : x > -6);
    el.style.display = seen ? '' : 'none';
    if (!seen) return;
    // A fired round leaves an empty case, thrown up and over; a missed one rides on, no use to anybody.
    el.style.transform = hit ? `translate(${home - since * 190}px, ${-since * 420 + since * since * 1100}px) rotate(${-since * 900}deg)` : `translate(${x}px, 0)`;
    el.style.opacity = String(hit ? Math.min(1, (0.4 - since) * 6) : Math.max(0, Math.min(1, (wide - x) / 36, (x + 6) / 36)));
    el.classList.toggle('spent', !!hit);
    el.classList.toggle('missed', n.judged === 'miss');
  });
  // One link for every half beat, so the empty ones count too.
  const gap = (speed * 30) / rules.bpm, links = box.querySelector<HTMLElement>('.links span')!;
  links.style.backgroundSize = `${gap}px 100%`;
  links.style.transform = `translateX(${((home - (time - INTRO) * speed - gap / 2) % gap) - gap}px)`;
  const chamber = child(box, 'chamber');
  chamber.className = `chamber ${last && time - last.at < 0.14 ? verdictOf(last) : ''}`;
  chamber.style.transform = `translateX(-50%) scale(${1 + pulse(run) * 0.07})`;
  showCall(run, child(box, 'call'));
}
