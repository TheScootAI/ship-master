import { useEffect, useRef, useState } from 'react';
import { SQUAD } from '../game/config';
import { LEAVES, SHOTS } from '../scene/drop';
import { hushDrop, playDrop, type DropCue } from './sound';
import { announce } from './voice';

export const IDS = ['A1', 'A2', 'U3', 'B4'];
const CUES: [number, DropCue][] = [[0, 'press'], ...LEAVES.map((at) => [at, 'pod'] as [number, DropCue]), [SHOTS.burn, 'burn'], [SHOTS.burn + 2.9, 'cloud'], [SHOTS.brake, 'fall'], [SHOTS.fins, 'brake'], [SHOTS.hit - 0.62, 'near'], [SHOTS.hit - 0.42, 'near'], [SHOTS.hit - 0.28, 'near'], [SHOTS.hit, 'hit']];
const TIPS = [
  'If a shadow under your feet is growing, it is a hellpod. Step aside.',
  'The round part goes up. The pointed part goes into the enemy.',
  'You may feel a slight bump. This is the planet.',
  'Hellpods have no brakes until the last moment. Neither does freedom.',
  'Screaming on the way down is allowed. Use short, patriotic words.',
  'Please keep both arms inside the hellpod. They are Super Earth property.',
];

interface Props {
  clip: { time: number };
  /** They are down, or you did not want to wait for it. */
  onDone: (skipped: boolean) => void;
}

/** What is written over the drop: who is in which pod, a page of the manual, and a tap to skip. Its sounds come from here too. */
export function DropView({ clip, onDone }: Props) {
  const [step, setStep] = useState(0); // how many cues have passed
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let raf = 0, at = 0;
    const loop = () => {
      const from = at;
      while (at < CUES.length && clip.time >= CUES[at][0]) {
        const cue = CUES[at++][1];
        playDrop(cue);
        if (cue === 'press') announce('podsaway'); else if (cue === 'burn') announce('plunge');
      }
      if (at !== from) setStep(at);
      if (clip.time >= SHOTS.end) return done.current(false);
      raf = requestAnimationFrame(loop);
    };
    loop();
    const key = (e: KeyboardEvent) => { if (['Enter', ' ', 'Escape'].includes(e.key) && !e.repeat && clip.time > 0.4) { e.preventDefault(); done.current(true); } };
    addEventListener('keydown', key);
    return () => { cancelAnimationFrame(raf); removeEventListener('keydown', key); if (clip.time < SHOTS.end) hushDrop(); };
  }, [clip]);
  const past = (at: number) => CUES.slice(0, step).some(([t]) => t >= at);
  const shot = past(SHOTS.brake) ? 'fall' : past(SHOTS.burn) ? 'burn' : past(LEAVES[0]) ? 'away' : 'bridge';
  return (
    <button type="button" className={`plunge ${shot}`} onClick={() => { if (clip.time > 0.4) onDone(true); }} aria-label="Skip the drop">
      <span className="skip">Tap to skip</span>
      <span className="pods">
        {SQUAD.slice(0, 4).map((name, i) => (
          <span key={name} className={`tag p${i + 1}`}><b>{name}</b><small>{shot === 'fall' ? (past(SHOTS.hit) ? 'Down' : past(SHOTS.fins) ? 'Braking' : 'Falling') : shot === 'burn' ? 'Burning up, as planned' : past(LEAVES[i]) ? 'Away' : 'Sealed'}</small></span>
        ))}
      </span>
      {(shot === 'burn' || shot === 'away') && <span className="tip"><b>Hellpod manual, page 1</b><span>{tip}</span></span>}
    </button>
  );
}
