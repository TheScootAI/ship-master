import type { GameEvent } from '../game/game';

// Plain synthesized clicks and tones. Real sound design is step 6.
let ctx: AudioContext | null = null;
let muted = false;

export const setMuted = (m: boolean) => { muted = m; };

/** Phone browsers only allow sound that starts from a tap. */
export function wakeSound(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') void ctx.resume();
  } catch { /* no sound on this device */ }
}

function tone(freq: number, to: number, at: number, len: number, type: OscillatorType, level: number) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + len + 0.02);
}

/** `step` is how many arrows are in, so a code climbs as you enter it. */
export function play(e: GameEvent, step = 0): void {
  switch (e) {
    case 'arrow': return tone(420 * 1.09 ** step, 400 * 1.09 ** step, 0, 0.09, 'triangle', 0.22);
    case 'wrong-arrow': return tone(170, 90, 0, 0.22, 'sawtooth', 0.14);
    case 'decoded': [620, 780, 1040].forEach((f, i) => tone(f, f, i * 0.07, 0.13, 'triangle', 0.2)); return;
    case 'locked-right': tone(130, 50, 0, 0.18, 'square', 0.16); tone(880, 880, 0.1, 0.2, 'triangle', 0.16); return;
    case 'locked-wrong': tone(130, 50, 0, 0.18, 'square', 0.16); tone(300, 140, 0.12, 0.45, 'triangle', 0.2); return;
    case 'too-early': return tone(200, 180, 0, 0.08, 'square', 0.08);
    case 'switch': return tone(520, 520, 0, 0.05, 'triangle', 0.12);
  }
}
