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
