import type { EmsRun } from '../src/game/ems';

/**
 * Tunes in one wave after another: both knobs at once, no faster than a thumb (`speed`, turns a second),
 * a moment after each change is seen, and Lock as soon as it looks `good` enough.
 */
export function tuneIn(run: EmsRun, good = 0.88, speed = 0.8, off = 0): void {
  if (!run.tuning || run.time < 1.9) return;
  const { yours, band: { theirs } } = run, most = speed / 60, by = (d: number) => Math.max(-most, Math.min(most, d * 0.12));
  run.tune(by(theirs.tall + off - yours.tall), by(theirs.long - yours.long));
  if (run.match >= good) run.fire();
}
