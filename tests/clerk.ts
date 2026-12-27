import { FUSE_END, MATCHBOX, type ConfettiRun } from '../src/game/confetti';

/** Plays Orbital Confetti at a person's pace: a swipe every `every` seconds, a stamp where there is none (unless `counts` is off), and the shell sent `at` a part of the green (under 0 is too early, and over 1 too late). */
export class Clerk {
  private next = 0;
  private swipe: { x: number; y: number; dx: number; dy: number; at: number } | null = null;
  private swipes = 0;
  constructor(private run: ConfettiRun, private every = 0.45, private at = 0.5, private counts = true) {}

  step(): void {
    const { run } = this, { time: t, rules: { green: [from, to] } } = run;
    if (run.phase === 'cut') this.cut(t);
    else if (run.phase === 'match' && t > run.phaseAt + 0.5) this.light(t);
    else if (run.phase === 'fuse' && run.burned >= from + (to - from) * this.at) run.send();
  }

  private cut(t: number): void {
    const { run, swipe: s } = this;
    if (s) {
      const k = Math.min(1, (t - s.at) / (this.every * 0.45)) * 2 - 1;
      run.drag(s.x + s.dx * k, s.y + s.dy * k);
      if (k === 1) { run.lift(); this.swipe = null; this.next = t + this.every * 0.55; }
      return;
    }
    if (!run.open || t < this.next) return;
    if (this.counts && !run.card!.stamps) { if (t > run.card!.inAt + 0.9) { run.stamp(); this.next = t + 0.3; } return; }
    // Through the middle of the largest piece, across its longer side, and a little crooked.
    const p = [...run.left].sort((a, b) => b.area - a.area)[0];
    if (!p) return;
    const wide = (k: 'x' | 'y') => Math.max(...p.outline.map((q) => q[k])) - Math.min(...p.outline.map((q) => q[k]));
    const a = p.turn + (wide('y') > wide('x') ? 0 : Math.PI / 2) + Math.sin(this.swipes++ * 1.7) * 0.15;
    this.swipe = { x: p.x, y: p.y, dx: Math.cos(a) * 1.1, dy: Math.sin(a) * 1.1, at: t };
    run.touch(p.x - this.swipe.dx, p.y - this.swipe.dy);
  }

  private light(t: number): void {
    const { run } = this, { x, strip } = MATCHBOX, y = (strip[0] + strip[1]) / 2;
    if (!run.lit) { if (!run.holding) run.touch(x - 0.35, y); run.drag(x - 0.35 + 0.7 * Math.min(1, ((t - run.phaseAt - 0.5) % 0.8) / 0.35), y); return; }
    if (!run.holding) run.touch(run.match.x, run.match.y);
    const dx = FUSE_END.x - run.match.x, dy = FUSE_END.y - run.match.y, go = Math.min(1, 0.03 / (Math.hypot(dx, dy) || 1));
    run.drag(run.match.x + dx * go, run.match.y + dy * go);
  }
}
