import type { PelicanRun } from '../src/game/pelican';
import type { SalvoRun } from '../src/game/salvo';
import { nearest } from '../src/game/skirmish';

/**
 * Flies a delivery like a decent player with two thumbs: one steers, and the other
 * either shoots or runs the winch. `guns` off never shoots, `skill` is how far ahead it steers.
 */
export function deliver(run: PelicanRun, guns = true, skill = 0.55): void {
  const { craft: c, mark: m } = run, clamp = (v: number) => Math.max(-1, Math.min(1, v));
  if (Math.round(run.time * 60) % 9 === 0) run.helm = run.hovering ? { x: clamp((m.x - c.x - c.vx * skill) * 0.45), y: clamp((m.y - c.y - c.vy * skill) * 0.45) } : { x: clamp((m.x - c.x - c.vx * 0.4) * 0.2), y: 0 };
  const close = run.bots.filter((b) => b.diedAt === null && run.inReach(b)), next = nearest(close, m), near = next ? Math.hypot(next.x - m.x, next.y - m.y) : 99;
  // The right thumb goes back and forth: bots when they get near, the winch otherwise.
  const shooting = guns && !!next && !run.flown && (!run.hovering || (near < 24 && Math.floor(run.time / 1.4) % 2 === 0));
  run.target = shooting ? next : null;
  run.trigger = shooting;
  run.lowering = !shooting && run.steady;
  if (run.grounded && Math.floor(run.time * 60) % 30 === 0) run.release();
}

/** Where to put the next shell: on the thickest crowd that no diver is close to, or past the bots that are, on their far side. */
export function shellAt(run: SalvoRun): { x: number; y: number } | undefined {
  const bots = run.bots.filter((b) => b.diedAt === null), squad = run.divers.filter((d) => d.burnedAt === null), room = run.radius + 1;
  const near = (p: { x: number; y: number }) => bots.filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < run.radius).length;
  const clear = (p: { x: number; y: number }) => squad.every((d) => Math.hypot(p.x - d.x, p.y - d.y) > room - 0.01);
  const best = (spots: { x: number; y: number }[]) => spots.filter(clear).sort((a, b) => near(b) - near(a))[0];
  return best(bots) ?? best(bots.flatMap((b) => squad.map((d) => { const far = Math.hypot(b.x - d.x, b.y - d.y) || 1; return { x: d.x + ((b.x - d.x) / far) * room, y: d.y + ((b.y - d.y) / far) * room }; })));
}
