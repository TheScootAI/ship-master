import type { Game } from '../src/game/game';
import { PELICAN_HALF, SKY_LANE, type FrankRun } from '../src/game/frank';
import { OIL } from '../src/game/config';
import type { OilRun } from '../src/game/oil';
import { DOLLY, HALL, type CartRun } from '../src/game/cart';

/** Looks ahead and slides over to the next gap, no faster than a careful thumb. A wary one keeps more room from people who walk. */
export function drive(run: CartRun, hurry = 2.6, hug = 9, wary = 0): void {
  const b = run.blocks.find((q) => q.y + q.deep + DOLLY.y > run.y);
  if (!b) return;
  let to = (b.from + b.to) / 2;
  if (b.kind !== 'door') {
    const eta = Math.max(0, b.y - run.y) / Math.max(2, run.speed), walk = b.pace * eta;
    let from = b.from + walk, until = b.to + walk;
    const wall = HALL.half - 0.35, mid = (from + until) / 2;
    if (Math.abs(mid) > wall) { const back = 2 * (Math.sign(mid) * wall - mid); from += back; until += back; }
    const left = (from - HALL.half) / 2, right = (until + HALL.half) / 2;
    const fits = (gap: number) => gap > 2 * DOLLY.x + 0.35 + Math.abs(b.pace) * wary, near = Math.abs(left - run.hand) < Math.abs(right - run.hand) ? 'left' : 'right';
    const both = fits(from + HALL.half) && fits(HALL.half - until);
    // Hugs the thing it passes, so the next gap is not so far.
    const tight = hug + DOLLY.x, a = Math.max(left, from - tight), c = Math.min(right, until + tight);
    to = (both ? near === 'left' : from + HALL.half > HALL.half - until) ? a : c;
  }
  run.steer(run.hand + Math.max(-hurry / 60, Math.min(hurry / 60, to - run.hand)));
}

/** Looks after Frank: on the stick for a call or a mountain, and back to his list as soon as it is over. `late` is how long this person takes to notice. */
export function mind(run: FrankRun, late = 0.35): void {
  const c = run.call, d = run.danger;
  const answer = !!c && run.time > c.ringAt + late && run.time < c.onAt + 0.4;
  const dodge = !!d && d.eta < 1.5 && run.time > d.peak.seenAt + late;
  run.hold(answer || dodge);
  if (!dodge) return;
  const { peak: p } = d!, need = p.half + PELICAN_HALF + 0.6, left = p.x - need, right = p.x + need;
  run.steer(left < -SKY_LANE ? right : right > SKY_LANE ? left : Math.abs(left - run.x) < Math.abs(right - run.x) ? left : right);
}

/** Puts the extraction code in and calls Frank, as soon as each of them can be done. */
export function pickUp(g: Game): void {
  for (let i = 0; i < 60 * 30 && !g.pickup; i++) g.advance(1 / 60);
  while (g.pickup) { const p = g.pickup; if (p.entered.length < p.arrived) g.arrow(p.code[p.entered.length]); g.callFrank(); g.advance(1 / 60); }
}

/** Picks this stratagem for a diver who asked for just that. */
export function send(g: Game, id: string): void { g.active.stratagemId = id; g.lock(id); }

/** Works Frank's pump like somebody who has understood it: up to near the red, and let go, a little late every time. The ship goes back over the pipe on the way. */
export function pump(run: OilRun, late = 0.25): void {
  const c = run.call, quiet = !!c && run.time > c.ringAt + late, { climb, fall } = OIL[run.level];
  const held = (run as unknown as { held: boolean }).held, high = run.red - climb * late, low = run.green + fall * late + 0.03;
  run.hold(!quiet && (held ? run.pressure < high : run.pressure < low));
  if (Math.abs(run.x) > 1) run.steer(0);
}
