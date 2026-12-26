import type { Ref } from 'react';
import type { EagleRun, Leg } from '../game/eagle';
import { HeavyRun } from '../game/heavy';
import type { Battlefield } from '../scene/battlefield';

const REACH = 64; // pixels of thumb for full stick
const TELLS: Record<Leg, string> = {
  turn: 'Drag to turn onto the red light.', in: 'Good. Hold it steady.', drop: 'Drop!', past: 'You flew past. Come around.', pull: 'Pull up!', punch: 'Punch it!', away: '', home: 'Out of time.',
};

/** Thumb travel to stick, with a soft middle so small moves stay small. */
export const stickFrom = (dx: number, reach = REACH): number => { const s = Math.max(-1, Math.min(1, dx / reach)); return Math.sign(s) * Math.abs(s) ** 1.35; };

/** What Eagle-1's pilot sees over the picture: which way to turn, how far it is, and the button that matters. */
export function Cockpit({ ref, onPress }: { ref: Ref<HTMLDivElement>; onPress: () => void }) {
  return (
    <div className="cockpit" ref={ref}>
      <span className="way" aria-hidden="true"><svg viewBox="0 0 40 60"><path d="M8 6 L32 30 L8 54" /></svg></span>
      <span className="range" aria-hidden="true" />
      <span className="tell" aria-live="off" />
      <button type="button" className="drop" onPointerDown={(e) => { e.preventDefault(); onPress(); }} onClick={(e) => { if (!e.detail) onPress(); /* from a keyboard: touches have already counted */ }}>Drop</button>
      <span className="heave" aria-hidden="true">{[0, 1, 2].map((i) => <svg key={i} viewBox="0 0 80 44"><path d="M8 36 L40 8 L72 36" /></svg>)}</span>
    </div>
  );
}

/** Pixels of swipe that count as pulling up. */
export const TUG = 30;

/** Once a frame. */
export function drawCockpit(run: EagleRun, el: HTMLElement, field: Battlefield, top: number): void {
  const [way, range, tell, drop] = el.children as unknown as HTMLElement[], { leg, bearing } = run, flying = !run.release && leg !== 'home';
  const at = field.labelAt(run, run.mark.x, run.mark.y, 9), seen = at.x > 24 && at.x < innerWidth - 24 && Math.abs(bearing) < 1.2;
  el.dataset.leg = leg;
  way.style.display = flying && !seen ? '' : 'none';
  way.classList.toggle('left', bearing < 0);
  range.style.display = flying && seen ? '' : 'none';
  range.textContent = `${Math.round(run.range / 5) * 5} m`;
  range.style.transform = `translate(${at.x + 16}px, ${Math.max(top + 14, at.y)}px)`;
  tell.textContent = leg === 'turn' && !seen ? `Drag ${bearing < 0 ? 'left' : 'right'} to turn onto the red light.` : TELLS[leg];
  const fleeing = leg === 'pull' || leg === 'punch', word = run instanceof HeavyRun && run.release ? 'Punch it' : 'Drop';
  if (drop.textContent !== word) drop.textContent = word;
  drop.style.visibility = flying || fleeing ? '' : 'hidden';
  drop.classList.toggle('now', leg === 'drop' || leg === 'punch');
}
