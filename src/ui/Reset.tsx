import { useEffect, useRef, useState } from 'react';

export interface Progress { slips: number; bought: number; level: number; mission: boolean }

const count = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
/** What a reset takes away, in words. */
export function losses({ slips, bought, level, mission }: Progress): string {
  const all = [slips > 0 && count(slips, 'slip'), bought > 0 && (bought === 1 ? 'the stratagem you bought' : `the ${count(bought, 'stratagem')} you bought`), level > 1 && `missions up to level ${level}`, mission && 'the mission you are on'].filter((s): s is string => !!s);
  if (!all.length) return 'You go back to the very start.';
  const last = all.pop()!;
  return `You lose ${all.length ? `${all.join(', ')} and ${last}` : last}.`;
}

/** The second tap of a double tap would land on what comes up under the first one. */
const THUMB = 500;

/** Start over as a new player, but not by accident. */
export function Reset({ progress, onReset }: { progress: Progress; onReset: () => void }) {
  const [asking, setAsking] = useState(false), [armed, setArmed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asking) return;
    box.current!.scrollIntoView({ block: 'nearest' });
    const soon = setTimeout(() => setArmed(true), THUMB);
    return () => { clearTimeout(soon); setArmed(false); };
  }, [asking]);
  return (
    <div className="reset" ref={box}>
      <h3>Start over</h3>
      {asking ? (
        <div className="really" role="group" aria-label="Reset the game?">
          <p><b>Reset the game?</b> {losses(progress)} This can't be undone.</p>
          <button type="button" data-keep disabled={!armed} onClick={() => setAsking(false)}>Keep it</button>
          <button type="button" data-wipe disabled={!armed} onClick={onReset}>Reset</button>
        </div>
      ) : <button type="button" className="level" data-reset onClick={() => setAsking(true)}>Reset the game</button>}
    </div>
  );
}
