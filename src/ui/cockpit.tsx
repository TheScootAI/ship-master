import type { PointerEvent, Ref } from 'react';
import { CANISTERS, ClusterRun } from '../game/cluster';
import type { EagleRun, Leg } from '../game/eagle';
import { GasRun } from '../game/gas';
import { HeavyRun } from '../game/heavy';
import { SmokeRun } from '../game/smoke';
import type { Battlefield } from '../scene/battlefield';

const REACH = 64; // pixels of thumb for full stick
const TELLS: Record<Leg, string> = {
  turn: 'Drag to turn onto the red light.', in: 'Good. Hold it steady.', drop: 'Drop!', mind: 'Let go!', past: 'You flew past. Come around.', pull: 'Pull up!', punch: 'Punch it!', away: '', home: 'Out of time.',
};

/** The same, where a run has its own way of doing it. */
function order(run: EagleRun): string {
  const { leg } = run;
  if (leg === 'past' && (run instanceof ClusterRun || run instanceof SmokeRun)) return Math.abs(run.bearing) < 1 ? 'You flew past. Get some room to turn.' : 'Now come around.';
  if (run instanceof ClusterRun) {
    if (leg === 'drop') return run.pouring ? '' : 'Hold it!';
    if (leg === 'turn') return 'Line up with the column.';
    if (leg === 'mind') return run.pouring ? 'Let go!' : 'Not on the squad.';
    if (leg === 'in') return run.letGoAt === null ? 'Good. Follow the bends.' : '';
  }
  if (run instanceof SmokeRun && leg === 'turn') return 'Fly along the arrows.';
  if (run instanceof GasRun && (leg === 'in' || leg === 'turn') && run.range < run.speed * 6) return run.across ? `Wind from the ${run.across > 0 ? 'left' : 'right'}. Drop ${run.across > 0 ? 'left' : 'right'} of the light.` : 'Put the arrows on the light.';
  return TELLS[leg];
}

/** Thumb travel to stick, with a soft middle so small moves stay small. */
export const stickFrom = (dx: number, reach = REACH): number => { const s = Math.max(-1, Math.min(1, dx / reach)); return Math.sign(s) * Math.abs(s) ** 1.35; };

/** What Eagle-1's pilot sees over the picture: which way to turn, how far it is, and the button that matters. */
export function Cockpit({ ref, onPress, onLift }: { ref: Ref<HTMLDivElement>; onPress: () => void; onLift: () => void }) {
  const down = (e: PointerEvent) => { e.preventDefault(); onPress(); };
  return (
    <div className="cockpit" ref={ref}>
      <span className="way" aria-hidden="true"><svg viewBox="0 0 40 60"><path d="M8 6 L32 30 L8 54" /></svg></span>
      <span className="range" aria-hidden="true" />
      <span className="tell" aria-live="off" />
      <button type="button" className="drop" onPointerDown={down} onPointerUp={onLift} onPointerCancel={onLift} onContextMenu={(e) => e.preventDefault()} onClick={(e) => { if (!e.detail) onPress(); /* from a keyboard: touches have already counted */ }}>Drop</button>
      <span className="heave" aria-hidden="true">{[0, 1, 2].map((i) => <svg key={i} viewBox="0 0 80 44"><path d="M8 36 L40 8 L72 36" /></svg>)}</span>
      <span className="racks" aria-hidden="true">{Array.from({ length: CANISTERS }, (_, i) => <i key={i} />)}</span>
      <span className="breeze" aria-hidden="true"><svg viewBox="0 0 40 40"><path d="M20 35 V7 M9 18 L20 6 L31 18" /></svg>Wind</span>
    </div>
  );
}

/** Pixels of swipe that count as pulling up. */
export const TUG = 30;

/** Once a frame. */
export function drawCockpit(run: EagleRun, el: HTMLElement, field: Battlefield, top: number): void {
  const [way, range, tell, drop, , racks, breeze] = el.children as unknown as HTMLElement[], { leg, bearing } = run, flying = !run.release && leg !== 'home';
  const at = field.labelAt(run, run.mark.x, run.mark.y, 9), seen = at.x > 24 && at.x < innerWidth - 24 && Math.abs(bearing) < 1.2;
  el.dataset.leg = leg;
  way.style.display = flying && !seen && run.letGoAt === null ? '' : 'none';
  way.classList.toggle('left', bearing < 0);
  range.style.display = flying && seen && run.letGoAt === null ? '' : 'none';
  range.textContent = `${Math.round(Math.hypot(run.mark.x - run.plane.x, run.mark.y - run.plane.y) / 5) * 5} m`;
  range.style.transform = `translate(${at.x + 16}px, ${Math.max(top + 14, at.y)}px)`;
  tell.textContent = leg === 'turn' && !seen && Math.abs(bearing) > 0.5 ? `Drag ${bearing < 0 ? 'left' : 'right'} to turn onto the red light.` : order(run);
  const fleeing = leg === 'pull' || leg === 'punch', word = run instanceof HeavyRun && run.release ? 'Punch it' : run instanceof ClusterRun ? 'Hold' : 'Drop';
  if (drop.textContent !== word) drop.textContent = word;
  drop.style.visibility = flying || fleeing ? '' : 'hidden';
  drop.classList.toggle('now', leg === 'drop' || leg === 'punch');
  drop.classList.toggle('mind', leg === 'mind');
  racks.style.display = run instanceof ClusterRun && flying ? '' : 'none';
  if (run instanceof ClusterRun) { drop.classList.toggle('held', run.pouring); for (let i = 0; i < CANISTERS; i++) racks.children[i].classList.toggle('gone', i >= run.left); }
  breeze.style.display = run instanceof GasRun && flying ? '' : 'none';
  if (run instanceof GasRun) (breeze.firstChild as SVGElement).style.transform = `rotate(${Math.atan2(run.wind.x, -run.wind.y) - run.plane.heading}rad)`;
}
