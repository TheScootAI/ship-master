import { useEffect, useRef, type PointerEvent } from 'react';
import type { Game } from '../game/game';
import { BOXES, SPOTS, type PackRun } from '../game/pack';
import type { Packing } from '../scene/packing';
import { contents, tallyOf } from './pack';
import { strain } from './sound';
import { follow } from './touches';

const NEAR = 46; // pixels: how close to the middle of a circle a finger has to be. The circles are about 30 wide to each side, the rest is for thumbs

interface Props { game: Game; packing: Packing; paused: boolean; onPause: () => void }

/** The packing line's monitor, filling the screen. Hold anywhere and the packer crouches; let go, and up they go. */
export function PackView({ game, packing, paused, onPause }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLElement>(null);
  const full = useRef<HTMLElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const needle = useRef<HTMLElement>(null);
  const good = useRef<HTMLElement>(null);
  const bonk = useRef<HTMLSpanElement>(null);
  const hooks = useRef<(HTMLElement | null)[]>([]);
  const rings = useRef<(HTMLElement | null)[]>([]);
  const live = useRef({ game, paused });
  live.current = { game, paused };
  const kept = useRef<PackRun | null>(null);
  const finger = useRef<number | null>(null); // the one that holds the packer down
  Object.assign(window, { packline: { pack: game.pack, packing } }); // for tests/browser.mjs

  useEffect(() => {
    const el = root.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, shown = 0, last = performance.now(), hit = -9;
    const at = (e: HTMLElement, p: { x: number; y: number }) => { e.style.transform = `translate(${p.x}px, ${p.y}px)`; };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { game: { pack }, paused: p } = live.current;
      strain(!!pack && !p && pack.pose === 'crouch', pack?.charge ?? 0, !!pack && pack.charge > pack.zone[1]);
      shown = Math.max(0, Math.min(1, shown + dt * (pack && (still || pack.time > 0.7) ? 4 : -6)));
      el.style.opacity = String(shown);
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      if (!pack || shown === 0) return;
      const left = pack.secondsLeft, ready = pack.open && (pack.phase === 'jump' || pack.phase === 'pod') && pack.pose !== 'leap';
      if (pack.timed) { bar.current!.style.transform = `scaleX(${left / pack.seconds})`; clock.current!.textContent = left.toFixed(1); }
      el.classList.toggle('hurry', left < 3 && pack.shutAt === Infinity);
      full.current!.textContent = `${Math.round(pack.full / 10) * 10}%`;
      // The gauge stands beside the packer, and stays there while they are in the air.
      const m = meter.current!, where = packing.packerPage();
      m.style.opacity = ready ? (pack.pose === 'crouch' ? '1' : '.55') : '0';
      if (pack.pose !== 'air') at(m, { x: Math.min(innerWidth - 52, where.x + 74), y: where.y - 74 });
      needle.current!.style.transform = `scaleY(${pack.pose === 'crouch' ? pack.charge : pack.pose === 'air' && pack.hop ? pack.hop.power : 0})`;
      const [low, high] = pack.zone, down = pack.pose === 'crouch';
      Object.assign(good.current!.style, { bottom: `${low * 100}%`, height: `${(high - low) * 100}%` });
      m.classList.toggle('good', down && pack.charge >= low && pack.charge <= high);
      m.classList.toggle('much', down && pack.charge > high);
      const { hop } = pack, b = bonk.current!;
      if (hop?.over && pack.time > (hop.at + hop.lands) / 2 && hit !== hop.at) { hit = hop.at; at(b, packing.headPage()); b.firstElementChild!.getAnimations().forEach((a) => { a.cancel(); a.play(); }); b.style.visibility = 'visible'; }
      if (hit < pack.time - 1.6 || hit > pack.time) b.style.visibility = 'hidden';
      hooks.current.forEach((h, i) => { if (!h) return; const on = pack.phase === 'latch' && pack.latches[i] === null; h.style.visibility = on ? 'visible' : 'hidden'; h.classList.toggle('wait', pack.loose.length > 0); if (on) at(h, packing.latchPage(i as 0 | 1)); });
      rings.current.forEach((r, i) => { if (!r) return; const s = pack.strays.find((q) => q.spot === i && q.backAt === null && pack.time > q.outAt + 0.4); r.style.visibility = s ? 'visible' : 'hidden'; if (s) at(r, packing.strayPage(s)); });
    };
    raf = requestAnimationFrame(frame);
    const measure = () => { packing.clear = { top: top.current!.getBoundingClientRect().bottom + 4, bottom: innerHeight - bottom.current!.getBoundingClientRect().top + 4 }; };
    measure();
    const ro = new ResizeObserver(measure);
    for (const e of [top.current!, bottom.current!, el]) ro.observe(e, { box: 'border-box' });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); strain(false, 0, false); };
  }, [packing]);

  // A pause lets the packer up again without a jump.
  useEffect(() => { if (paused) { finger.current = null; game.pack?.ease(); } }, [game, paused]);

  const down = (e: PointerEvent) => {
    const { pack } = game;
    if (!pack || paused || e.button !== 0 || (e.target as Element).closest('button')) return;
    const off = (p: { x: number; y: number }) => Math.hypot(p.x - e.clientX, p.y - e.clientY);
    const circles = pack.loose.map((s) => ({ off: off(packing.strayPage(s)), tap: () => pack.toss(s) }));
    if (pack.phase === 'latch') for (const i of [0, 1] as const) if (pack.latches[i] === null) circles.push({ off: off(packing.latchPage(i)), tap: () => pack.latch(i) });
    const near = circles.sort((a, b) => a.off - b.off)[0];
    if (near && near.off < NEAR) { near.tap(); return; }
    if (pack.phase === 'latch') return; // only the circles count: a tap next to them shuts nothing
    if (finger.current !== null) return;
    finger.current = e.pointerId;
    follow(root.current!, e.pointerId);
    pack.press();
  };
  const up = (e: PointerEvent) => { if (e.pointerId !== finger.current) return; finger.current = null; if (e.type === 'pointercancel') game.pack?.ease(); else game.pack?.release(); };

  const run = kept.current = game.pack ?? kept.current; // stays up while the view fades
  const said = run?.ended ? tallyOf(run.result) : null, pod = run?.phase === 'pod' || run?.phase === 'done';
  const hint = !run || run.phase === 'done' ? '' : run.phase === 'pod' ? 'The pod will not shut either. You know what to do.'
    : run.loose.length ? 'Tap what fell out to throw it back.' : run.phase === 'latch' ? 'Tap both latches, before it opens!'
    : run.box === 0 && run.phase === 'jump' ? 'Hold to crouch. Let go in the green to jump.' : contents(run.box);
  return (
    <div className="bench packing" ref={root} style={{ opacity: 0, visibility: 'hidden' }} role="application" aria-label="Pack the resupply" onPointerDown={down} onPointerUp={up} onPointerCancel={up}>
      <div className="glass" aria-hidden="true" />
      {Array.from({ length: SPOTS }, (_, i) => <i key={i} className="stray" ref={(e) => { rings.current[i] = e; }} aria-hidden="true"><i /></i>)}
      {[0, 1].map((i) => <i key={i} className="hook" ref={(e) => { hooks.current[i] = e; }} aria-hidden="true"><i /></i>)}
      <div className="squat" ref={meter} aria-hidden="true"><i ref={good} /><b ref={needle} /></div>
      <span className="bonk" ref={bonk} aria-hidden="true"><b>Bonk!</b></span>
      <div className="top" ref={top}>
        <strong>{said ? 'Resupply away' : pod ? 'Now shut the pod' : `Pack box ${(run?.box ?? 0) + 1} of ${BOXES}`}</strong>
        <span className="clock" hidden={!run?.timed}><b ref={clock}>0.0</b> s</span>
        <button type="button" onClick={onPause}>Pause</button>
        <span className="time" style={run?.timed ? undefined : { visibility: 'hidden' }}><span ref={bar} /></span>
      </div>
      <div className="bottom" ref={bottom}>
        <strong style={pod ? { visibility: 'hidden' } : undefined}><span ref={full}>100%</span><small> full</small></strong>
        <span className={run?.loose.length || run?.phase === 'latch' ? 'oops' : ''}>{hint}</span>
      </div>
      {said && <div className={`verdict${run!.done < BOXES || run!.stowaway ? ' bad' : ''}`} role="status"><h2>{said.title}</h2><p>{said.line}</p></div>}
    </div>
  );
}
