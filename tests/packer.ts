import type { PackRun } from '../src/game/pack';

/** Packs a resupply like a person: a beat to react, a crouch of about the right length, both latches, and whatever fell out. */
export class Packer {
  private wait = 0;
  constructor(readonly run: PackRun, /** Seconds before each move. */ readonly beat = 0.14, /** How far to crouch, 0 to 1. */ readonly aim: (jump: number) => number = () => (run.zone[0] + run.zone[1]) / 2, readonly tidy = true) {}
  private jumps = 0;
  /** Call it before every tick. */
  step(): void {
    const { run } = this;
    if (run.pose === 'crouch') { if (run.charge >= this.aim(this.jumps)) { run.release(); this.jumps++; this.wait = 0; } return; }
    const loose = this.tidy ? run.loose[0] : undefined, busy = run.phase === 'latch' || run.pose === 'stand' && (run.phase === 'jump' || run.phase === 'pod');
    if (!run.open || !busy) { this.wait = 0; return; }
    if ((this.wait += 1 / 60) < this.beat) return;
    if (loose && run.time > loose.outAt + 0.3) { run.toss(loose); this.wait = 0; return; }
    if (loose) return;
    if (run.phase === 'latch') { run.latch(run.latches[0] === null ? 0 : 1); this.wait = 0; return; }
    run.press();
  }
}
