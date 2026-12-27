import { useEffect, useRef, type PointerEvent } from 'react';
import { FUSE_END, MATCH, MATCHBOX, type ConfettiRun } from '../game/confetti';
import type { Game } from '../game/game';
import type { Office } from '../scene/clerks';
import { showClock } from './clock';
import { tallyOf } from './confetti';
import { fizz } from './sound';

interface Props { game: Game; office: Office; paused: boolean; onPause: () => void }
/** When something last went wrong, on the run's own clock. */
interface Slips { lost: number; lostAt: number; lit: boolean; outAt: number; fuse: boolean; deadAt: number; pieces: number; cutAt: number }
const none = (): Slips => ({ lost: 0, lostAt: -9, lit: false, outAt: -9, fuse: false, deadAt: -9, pieces: 0, cutAt: 0 });

/** Across the first card, and from the match along the strip of its box. */
const CUT = [[-0.82, -0.12], [0.82, 0.1]], STRIKE = [[MATCH.x, MATCH.y], [MATCHBOX.x - 0.36, MATCHBOX.strip[0] + 0.1], [MATCHBOX.x + 0.4, MATCHBOX.strip[0] + 0.1]];

/** What to do now, in a few words, and whether it is bad news. */
function advice(run: ConfettiRun, s: Slips): [string, boolean] {
  const { time: t, card } = run;
  if (run.phase === 'cut') {
    if (t < s.lostAt + 2) return ['That vote was never counted!', true];
    if (card && card.stamps > 1 && t < card.stampedAt + 2) return ['Now it is counted twice.', true];
    if (card && !card.stamps && !card.cut) return ['No stamp! Count this one first.', true];
    if (card && !card.had && t < card.stampedAt + 1.2) return ['Counted. Now cut it up.', false];
    if (!run.at && run.left.length < 2) return ['Swipe across the card to cut it.', false];
    if (t > s.cutAt + 2.2) return ['Cut the big ones smaller.', false];
    return ['Small bits fly in by themselves.', false];
  }
  if (run.phase === 'nose') return ['That is all of them. Close it up!', false];
  if (run.phase === 'match') {
    if (run.lit) return ['Hold it to the end of the fuse.', false];
    if (t < s.deadAt + 2.5) return ['The fuse went out. Here is a new one.', true];
    return t < s.outAt + 1.6 ? ['It burned out. Take another.', true] : ['Strike the match on the box. Quick!', false];
  }
  if (run.phase !== 'fuse') return ['', false];
  return run.green ? ['Now! Send it!', false] : run.burned > run.rules.green[1] ? ['Too long! Get it out of here!', true] : ['Wait for the green.', false];
}

/** The election office, filling the screen: scissors first, then a stamp, a match and a big button. */
export function ConfettiView({ game, office, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const cards = useRef<HTMLSpanElement>(null);
  const deed = useRef<HTMLButtonElement>(null);
  const trace = useRef<SVGSVGElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<ConfettiRun | null>(null);
  const finger = useRef<number | null>(null);
  Object.assign(window, { office: { run: game.confetti, office, spots: { box: [MATCHBOX.x, (MATCHBOX.strip[0] + MATCHBOX.strip[1]) / 2], fuse: [FUSE_END.x, FUSE_END.y] } } }); // for tests/browser.mjs

  useEffect(() => { if (paused) { finger.current = null; game.confetti?.lift(); } }, [game, paused]);
  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), slips = none(), of: ConfettiRun | null = null;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { confetti: run }, paused: p } = live.current;
      fizz(!!run && !p && run.phase === 'fuse', run?.burned ?? 0);
      shown = Math.max(0, Math.min(1, shown + dt * (run && (still || run.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!run || shown === 0) return;
      if (run !== of) { of = run; slips = none(); finger.current = null; }
      if (run.lost > slips.lost && !run.late) slips.lostAt = run.time;
      if (slips.lit && !run.lit && run.phase === 'match') slips.outAt = run.time;
      if (slips.fuse && run.phase === 'match') slips.deadAt = run.time;
      if (run.pieces.length !== slips.pieces) slips.cutAt = run.time;
      Object.assign(slips, { lost: run.lost, lit: run.phase === 'match' && run.lit, fuse: run.phase === 'fuse', pieces: run.pieces.length });
      showClock(el, bar.current!, clock.current!, run.secondsLeft, run.seconds, 5);
      el.dataset.phase = run.phase;
      el.classList.toggle('lit', run.fuseAt !== null);
      const [words, bad] = advice(run, slips);
      if (hint.current!.textContent !== words) hint.current!.textContent = words;
      hint.current!.classList.toggle('oops', bad);
      const at = `Card ${Math.max(1, run.at + 1)} of ${run.cards.length}`;
      if (cards.current!.textContent !== at) cards.current!.textContent = at;
      // How it is done, drawn on the table, until it has been done once.
      const way = run.hand || run.holding || still ? null : run.phase === 'cut' && run.at === 0 && run.open && !run.card!.cut ? CUT : run.phase === 'match' && !run.lit && run.time > run.phaseAt + 0.6 ? STRIKE : null, line = trace.current!;
      line.style.visibility = way ? 'visible' : 'hidden';
      if (way) {
        const pts = way.map(([x, y]) => office.toPage(x, y)), k = ((run.time - run.phaseAt) % 1.9) / 1.25, [path, dot] = line.children;
        path.setAttribute('points', pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
        const long = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y)), all = long.reduce((a, b) => a + b, 0);
        let gone = Math.min(1, k) ** 0.8 * all, i = 0; while (i < long.length - 1 && gone > long[i]) gone -= long[i++];
        const f = gone / long[i];
        dot.setAttribute('cx', String(pts[i].x + (pts[i + 1].x - pts[i].x) * f)); dot.setAttribute('cy', String(pts[i].y + (pts[i + 1].y - pts[i].y) * f)); (dot as SVGElement).style.opacity = String(k < 1 ? 1 : Math.max(0, 1 - (k - 1) * 4));
      }
      const b = deed.current!, cut = run.phase === 'cut', label = run.fuseAt === null ? 'Stamp it' : 'Send it';
      if (b.textContent !== label) b.textContent = label;
      b.style.visibility = (cut && run.at > 0) || run.phase === 'fuse' ? 'visible' : 'hidden';
      b.disabled = cut && (!run.open || !!run.card?.cut);
      b.classList.toggle('wanted', cut && run.open && !run.card!.stamps && !run.card!.cut);
      b.classList.toggle('now', run.green);
      b.classList.toggle('send', !cut);
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { office.clear = { top: top.current!.getBoundingClientRect().bottom, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 8 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); fizz(false, 0); };
  }, [office]);

  // A thumb would hide the head of the match, so that sticks out from under it.
  const where = (e: { clientX: number; clientY: number; pointerType: string }, run: ConfettiRun) => { const p = office.toTable(e.clientX, e.clientY), out = run.phase === 'match' && e.pointerType !== 'mouse' ? 1 : 0; return [p.x - 0.1 * out, p.y + 0.08 * out] as const; };
  const down = (e: PointerEvent) => {
    const run = game.confetti;
    if (!run || paused || e.button !== 0 || finger.current !== null || (e.target as Element).closest('button')) return;
    e.preventDefault();
    finger.current = e.pointerId;
    root.current!.setPointerCapture(e.pointerId);
    run.touch(...where(e, run));
  };
  const move = (e: PointerEvent) => {
    const run = game.confetti;
    if (!run || paused || e.pointerId !== finger.current) return;
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const c of all.length ? all : [e.nativeEvent]) run.drag(...where(c, run)); // every bend of a quick swipe
  };
  const up = (e: PointerEvent) => { if (e.pointerId !== finger.current) return; finger.current = null; game.confetti?.lift(); };
  // Right when the finger lands: the green does not last.
  const act = () => { const run = game.confetti; if (!run || paused) return; if (run.fuseAt === null) run.stamp(); else run.send(); };

  const run = kept.current = game.confetti ?? kept.current; // stays up while the view fades
  const said = run?.told ? tallyOf(run.result) : null;
  return (
    <div className="bench confetti" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Cut old voting cards into confetti. Left and right arrow keys cut, Enter stamps, lights the match and sends the shell."
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="glass" aria-hidden="true" />
      <svg className="trace" ref={trace} aria-hidden="true"><polyline /><circle r="15" /></svg>
      <div className="top" ref={top}>
        <strong>{run && run.party >= 0 ? 'Down there' : 'Make confetti'}</strong>
        <span className="count" ref={cards} />
        <span className="clock"><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time"><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <p className="advice" ref={hint} aria-live="polite" />
        <button type="button" className="deed" ref={deed} onPointerDown={(e) => { if (e.button === 0) { e.preventDefault(); act(); } }} onClick={(e) => { if (!e.detail) act(); }}>Stamp it</button>
      </div>
      {said && <div className={`verdict${said.bad ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
