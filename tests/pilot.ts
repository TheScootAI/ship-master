import { ClusterRun } from '../src/game/cluster';
import type { EagleRun } from '../src/game/eagle';
import type { PelicanRun } from '../src/game/pelican';
import { RocketRun } from '../src/game/rockets';
import type { NapalmRun } from '../src/game/napalm';
import type { SalvoRun } from '../src/game/salvo';
import type { StrafeRun } from '../src/game/strafe';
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

/** Flies the cluster, smoke, gas or rocket run: toward where it should go, and lets go at the best moment, or `late` seconds after it. */
export function pilot(run: EagleRun, late = 0): () => void {
  let was = Infinity, due = Infinity;
  return () => {
    run.stick = Math.max(-1, Math.min(1, run.bearing * 2.5));
    if (run instanceof RocketRun) { // waits until it has been the right one for a moment, like someone who looks twice
      if (!run.worthIt) due = Infinity; else if (due === Infinity) due = run.time + 0.12 + late;
      if (run.time >= due) { run.press(); due = Infinity; }
      return;
    }
    if (run instanceof ClusterRun) { if (run.leg === 'drop') run.press(); else run.lift(); return; }
    if (due === Infinity && run.miss > was && run.miss < 7) due = run.time + late;
    was = run.miss;
    if (run.time >= due) run.press();
  };
}

/** Flies the strafing run: `taps` a second, seeing everything `slow` ticks late, and pulling up with `spare` seconds to go. `steady` is how well it steers once the guns are going. */
export function gunner(run: StrafeRun, { taps = 8, slow = 9, spare = 0.15, steady = 1 } = {}): () => void {
  const seen: number[] = [];
  let next = 0;
  return () => {
    seen.push(run.bearing);
    run.stick = Math.max(-1, Math.min(1, seen[Math.max(0, seen.length - 1 - slow)] * 5 * (run.letGoAt === null ? 1 : steady)));
    if (run.hot && taps && run.time >= next) { run.press(); run.lift(); next = run.time + 1 / taps; }
    if (run.letGoAt !== null && run.spare < spare) run.pull();
  };
}

/** Where to put the next shell: on the thickest crowd that no diver is close to, or past the bots that are, on their far side. */
export function shellAt(run: SalvoRun): { x: number; y: number } | undefined {
  const bots = run.bots.filter((b) => b.diedAt === null), squad = run.divers.filter((d) => d.burnedAt === null), room = run.radius + 1;
  const near = (p: { x: number; y: number }) => bots.filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < run.radius).length;
  const { circle } = run;
  const clear = (p: { x: number; y: number }) => Math.hypot(p.x - circle!.x, p.y - circle!.y) <= circle!.reach && squad.every((d) => Math.hypot(p.x - d.x, p.y - d.y) > room - 0.01);
  const best = (spots: { x: number; y: number }[]) => spots.filter(clear).sort((a, b) => near(b) - near(a))[0];
  return best(bots) ?? best(bots.flatMap((b) => squad.map((d) => { const far = Math.hypot(b.x - d.x, b.y - d.y) || 1; return { x: d.x + ((b.x - d.x) / far) * room, y: d.y + ((b.y - d.y) / far) * room }; })));
}

/** Where one more napalm shell sets the most new ground on fire, without a diver in it. */
export function coldest(run: NapalmRun): { x: number; y: number } {
  const { x, y, reach } = run.circle!, { side, corner, lit } = run, spots = 60;
  const cold = Array.from(lit, (at, i) => ({ at, x: corner.x + (i % side) + 0.5, y: corner.y + Math.floor(i / side) + 0.5 })).filter((c) => c.at === Infinity && Math.hypot(c.x - x, c.y - y) <= reach);
  let best = { x, y }, most = -1;
  for (let i = 0; i < spots; i++) {
    const a = i * 2.4, out = Math.sqrt((i + 0.5) / spots) * reach, p = { x: x + Math.cos(a) * out, y: y + Math.sin(a) * out };
    if (run.divers.some((d) => d.burnedAt === null && Math.hypot(d.x - p.x, d.y - p.y) < run.radius)) continue;
    const n = cold.filter((c) => Math.hypot(c.x - p.x, c.y - p.y) < run.radius).length;
    if (n > most) { most = n; best = p; }
  }
  return best;
}
