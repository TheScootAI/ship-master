import { REACH, type HushRun } from '../src/game/hush';

/** Takes the death out and puts the peace in. A careful one stops when the circle breathes in; the other one only notices a good while later. */
export class Breather {
  private seen = 0;
  constructor(readonly run: HushRun, readonly careful = true) {}
  step(): void {
    const { run: r } = this; if (!r.open) return;
    this.seen = r.out ? Math.max(0, this.seen) + 1 : Math.min(0, this.seen) - 1;
    const go = !!r.way && (this.careful ? this.seen > 10 || (this.seen < 0 && this.seen > -7) : this.seen > 10 || this.seen > -(26 + ((r.seed * 7 + r.peace * 5 + r.upsets * 11) % 34)));
    if (!go) { r.letGo(); return; }
    if (!r.held) r.grab(0); r.pull(-r.way * REACH);
  }
}
