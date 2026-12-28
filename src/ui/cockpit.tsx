import type { PointerEvent, Ref } from 'react';
import { CANISTERS, ClusterRun } from '../game/cluster';
import type { EagleRun, Leg } from '../game/eagle';
import { GasRun } from '../game/gas';
import { HeavyRun } from '../game/heavy';
import { RocketRun, type Thing } from '../game/rockets';
import { SmokeRun } from '../game/smoke';
import { StrafeRun, TOPS } from '../game/strafe';
import type { Battlefield } from '../scene/battlefield';

const REACH = 64; // pixels of thumb for full stick
const TELLS: Record<Leg, string> = {
  turn: 'Drag to turn onto the red light.', in: 'Good. Hold it steady.', drop: 'Drop!', mind: 'Let go!', past: 'You flew past. Come around.', pull: 'Pull up!', punch: 'Punch it!', away: '', home: 'Out of time.',
};

/** What the pods have found, when it is not what anybody wanted. */
const WRONG: Partial<Record<Thing['what'], string>> = { rock: 'That\'s a rock!', wreck: 'Already dead!', mech: 'That\'s ours!' };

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
  if (run instanceof StrafeRun) {
    if (leg === 'drop') return run.astray > run.radius + 1.8 ? 'Hold her on the road!' : run.letGoAt !== null && run.time - run.letGoAt > 1.6 ? '' : 'Tap, tap, tap!';
    if (leg === 'turn') return 'Line up with the road.';
    if (leg === 'in') return run.reached > -run.length / 2 - run.speed * 1.6 ? 'Get ready to hammer it.' : 'Good. Right down the road.';
    if (leg === 'past') return Math.abs(run.bearing) < 1 ? 'You flew past. Get some room to turn.' : 'Now come around.';
  }
  if (run instanceof RocketRun) {
    if (leg === 'drop') return 'Fire!';
    if (leg === 'mind') return WRONG[run.lock!.what]!;
    if (leg === 'past') return 'You flew past. Get some room to turn.';
    if (leg === 'in' && run.rival && run.range < run.speed * 4) return `They take the largest. Keep the ${{ rock: 'rock', wreck: 'wreck', mech: 'mech' }[run.rival.what as 'rock']} out of the ring.`;
    if (leg === 'in') return run.lock ? 'Too small. Wait for a big one.' : run.used ? '' : 'Good. Put the ring on the big one.';
  }
  if (run instanceof SmokeRun && leg === 'turn') return 'Hide the divers. Follow the arrows.';
  if (run instanceof GasRun && (leg === 'in' || leg === 'turn') && run.range < run.speed * 6) return 'Mind the wind. Green ring on the light.';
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
      <span className="prey" aria-hidden="true"><i /><i /><i /><i /><b /></span>
      <span className="alti" aria-hidden="true"><i /><svg viewBox="0 0 40 30"><path d="M11 2 L3 14 H7 L1 25 H21 L15 14 H19 Z M29 7 L23 16 H26 L21 25 H38 L32 16 H35 Z" /></svg><b /></span>
    </div>
  );
}

/** Pixels of swipe that count as pulling up. */
export const TUG = 30;

/** Once a frame. */
export function drawCockpit(run: EagleRun, el: HTMLElement, field: Battlefield, top: number): void {
  const [way, range, tell, drop, , racks, breeze, prey, alti] = el.children as unknown as HTMLElement[], { leg, bearing } = run, flying = !run.release && leg !== 'home';
  const at = field.labelAt(run, run.mark.x, run.mark.y, 9), seen = at.x > 24 && at.x < innerWidth - 24 && Math.abs(bearing) < 1.2;
  el.dataset.leg = leg;
  way.style.display = flying && !seen && (run.letGoAt === null || run instanceof RocketRun) && leg !== 'past' ? '' : 'none';
  way.classList.toggle('left', bearing < 0);
  const rockets = run instanceof RocketRun ? run : null;
  range.style.display = flying && seen && (rockets ? !rockets.lock && !!rockets.goal && leg !== 'past' : run.letGoAt === null && !(run instanceof StrafeRun && Math.hypot(run.mark.x - run.plane.x, run.mark.y - run.plane.y) < 125)) ? '' : 'none';
  range.textContent = `${Math.round(Math.hypot(run.mark.x - run.plane.x, run.mark.y - run.plane.y) / 5) * 5} m`;
  range.style.transform = `translate(${at.x + 16}px, ${Math.max(top + 14, at.y)}px)`;
  tell.textContent = leg === 'turn' && !seen && Math.abs(bearing) > 0.5 ? `Drag ${bearing < 0 ? 'left' : 'right'} to turn onto the red light.` : order(run);
  const strafes = run instanceof StrafeRun ? run : null, fleeing = leg === 'pull' || leg === 'punch', word = strafes ? 'Fire' : run instanceof HeavyRun && run.release ? 'Punch it' : run instanceof ClusterRun ? 'Hold' : rockets ? (leg === 'mind' ? 'Wait' : 'Fire') : 'Drop';
  if (drop.textContent !== word) drop.textContent = word;
  drop.style.visibility = flying || fleeing ? '' : 'hidden';
  drop.classList.toggle('now', leg === 'drop' || leg === 'punch');
  drop.classList.toggle('mind', leg === 'mind');
  racks.style.display = (run instanceof ClusterRun || rockets) && flying ? '' : 'none';
  for (let i = 0; i < CANISTERS; i++) (racks.children[i] as HTMLElement).style.display = !rockets || i < rockets.loads ? '' : 'none';
  if (rockets) for (let i = 0; i < rockets.loads; i++) racks.children[i].classList.toggle('gone', i >= rockets.left);
  // Corners around whatever the pods have found, and its name.
  const it = rockets && flying ? rockets.lock : null, mid = it && field.labelAt(run, it.x, it.y, it.size * 0.7), edge = it && field.labelAt(run, it.x, it.y, it.size * 2.1);
  prey.style.display = it && mid!.x > -900 ? '' : 'none';
  if (it && mid && edge) {
    prey.style.transform = `translate(${mid.x}px, ${mid.y}px)`;
    prey.style.setProperty('--half', `${Math.max(17, Math.min(90, Math.abs(edge.y - mid.y)))}px`);
    prey.dataset.is = it.what === 'mech' ? 'ours' : it.junk ? 'junk' : rockets!.worthIt ? 'big' : 'small';
    if (prey.lastElementChild!.textContent !== it.name) prey.lastElementChild!.textContent = it.name;
  }
  if (run instanceof ClusterRun) { drop.classList.toggle('held', run.pouring); for (let i = 0; i < CANISTERS; i++) racks.children[i].classList.toggle('gone', i >= run.left); }
  alti.style.display = strafes && flying ? '' : 'none';
  if (strafes) { // how much air is left between her and the trees
    const left = Math.max(0, strafes.up - TOPS), text = `${Math.round(left)} m`;
    alti.style.setProperty('--left', String(Math.min(1, left / (strafes.top - TOPS))));
    alti.classList.toggle('low', leg === 'pull');
    if (alti.lastElementChild!.textContent !== text) alti.lastElementChild!.textContent = text;
  }
  breeze.style.display = run instanceof GasRun && flying ? '' : 'none';
  if (run instanceof GasRun) (breeze.firstChild as SVGElement).style.transform = `rotate(${Math.atan2(run.wind.x, -run.wind.y) - run.plane.heading}rad)`;
}
