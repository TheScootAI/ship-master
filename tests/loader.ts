import { BACK, LIFTS, type TrayRun } from '../src/game/tray';

/** Feeds a Rocket Sentry: fetches a tray, waits beside the blast, and goes in when there is time. `careful` off runs straight in, whatever it is about to do. */
export class Loader {
  private seen = 0;
  constructor(private run: TrayRun, private careful = true, private slow = 0.25) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { man, time: t } = run;
    if (!run.open || run.hit) return;
    if (run.phase !== 'warn') this.seen = t;
    const danger = this.careful && (run.phase === 'fire' || (run.phase === 'warn' && t > this.seen + this.slow)), { spot, aim } = run;
    const to = (x: number, z: number) => { const dx = x - man.x, dz = z - man.z, far = Math.hypot(dx, dz); run.steer(...(far < 0.06 ? [0, 0] : [(dx / far) * Math.min(1, far * 5), (dz / far) * Math.min(1, far * 5)]) as [number, number]); };
    const aside = () => { const s = man.x * Math.cos(aim) - man.z * Math.sin(aim) >= 0 ? 1 : -1, a = aim + Math.PI - s * 1.15; to(Math.sin(a) * BACK * 1.45, Math.cos(a) * BACK * 1.45); };
    if (danger && run.behind(man.x, man.z)) return aside();
    if (!run.holds) { const near = [...LIFTS].sort((a, b) => Math.hypot(a.x - man.x, a.z - man.z) - Math.hypot(b.x - man.x, b.z - man.z)); const l = near.find((q) => run.ready(LIFTS.indexOf(q))) ?? near[0]; return run.needs ? to(l.x, l.z) : aside(); }
    const age = t - run.since, left = run.phase === 'turn' ? run.rules.turn + run.rules.clear + run.rules.warn - age : run.phase === 'dry' ? 9 : 0;
    if (!this.careful || (!run.lap && left > 1.15)) return to(spot.x, spot.z);
    aside();
  }
}
