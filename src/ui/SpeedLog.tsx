import { useState } from 'react';
import { speed } from '../speed';

/** Copies what the game has written down about its own speed, to paste it in a message. Nothing goes anywhere by itself. */
export function SpeedLog() {
  const [state, setState] = useState<'idle' | 'copied' | 'by-hand'>('idle');
  const copy = () => navigator.clipboard.writeText(speed.text()).then(() => setState('copied'), () => setState('by-hand'));
  return (
    <div className="speedlog">
      <button type="button" data-speed onClick={() => { if (navigator.clipboard) void copy(); else setState('by-hand'); }}>{state === 'copied' ? 'Copied. Now paste it in a message' : 'Runs slow? Copy the speed log'}</button>
      {state === 'by-hand' && <textarea readOnly rows={4} aria-label="Speed log. Select all of it and copy it" value={speed.text()} onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}
