import type { WireResult, WireRun } from '../game/wire';

const shocks = (n: number) => `${n} shock${n === 1 ? '' : 's'}`;

/** What the monitor says once the tower has been switched on. */
export function gradeOf(r: WireResult): { title: string; line: string } {
  const { wired, total, zaps, diver } = r;
  if (!wired) return { title: 'It does nothing', line: `${diver} gets a very tall coat rack.` };
  if (wired < total) return { title: 'Low power', line: `${wired} of ${total} coils. It tickles.` };
  if (zaps > 2) return { title: 'It works. Do you?', line: `${shocks(zaps)}. Please sit down, Ship Master.` };
  return { title: zaps ? 'It works' : 'Fully charged', line: `It hits everyone, so tell ${diver} to lie down.` };
}

/** The end of the line on the bridge. */
export const charged = (r: WireResult): string => (r.wired < r.total ? `with ${r.wired} of ${r.total} coils` : r.zaps ? `after ${shocks(r.zaps)}` : 'without one shock');

/** One line of help, for right now. */
export function helpFor(run: WireRun): string {
  if (run.doneAt < Infinity) return run.ended ? '' : 'Stand back. Switching it on.';
  const z = run.zaps.at(-1), { next, held } = run, n = (next?.order ?? 0) + 1;
  if (z && run.time < z.at + 2.6) return { live: 'That one is live. Go around the end of it.', spark: 'Wait for the spark to stop, then go through.', order: `Not yet. Number ${n} goes first.`, pull: `Number ${n} is out again.` }[z.by];
  if (held && held !== next) return `That is number ${held.order + 1}. Number ${n} goes first.`;
  if (!run.wired) return held ? 'Take it to the socket with the same mark.' : 'Start with number 1. Match the plug to its mark.';
  const since = run.time - Math.max(...run.wires.filter((w) => w.state === 'in').map((w) => w.inAt), z?.at ?? 0);
  if (!held && since > 9) return `No way through? Tap plug ${run.wired} to pull it out. It will hurt.`;
  return run.wired === 1 ? 'It is live now. Do not touch it with the next one.' : `Now number ${n}. Stay off everything that glows.`;
}
