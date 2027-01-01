import { PAY, type DifficultyId } from './config';

export type PayFor = 'pick' | 'quick' | 'streak' | 'job' | 'fine';
export type Grade = 'exemplary' | 'approved' | 'tolerated' | 'fined';

/** What one call was worth, in requisition slips. */
export interface Pay {
  requestId: number;
  /** Nobody asked for it: it was practice, which is only for trying things out. It never pays and never costs anything. */
  practice: boolean;
  lines: { for: PayFor; amount: number }[];
  /** What it comes to. Below zero when the fine is more than the pay. */
  total: number;
  /** Helldivers your own strike killed. */
  killed: number;
  /** How well the mini-game went, 0 to 1. Null when there was none. */
  score: number | null;
  streak: number;
  grade: Grade;
}

/** The pick itself, before any mini-game: how long it took, and how many right ones in a row it makes. */
export interface Answer { requestId: number; seconds: number; streak: number }

const share = (x: number) => Math.max(0, Math.min(1, x));

/**
 * Works out the pay for a call. A wrong pick never gets this far.
 * An extraction has no pick behind it, but in a shift it is not practice either.
 * Friendly fire comes off. Practice pays nothing and costs nothing: only how well it went is on its slip.
 * Every line is rounded by itself, so a slip always adds up.
 */
export function payFor(level: DifficultyId, answer: Answer | null, score: number | null, practice = !answer, killed = 0): Pay {
  const { fast, slow } = PAY.quickSeconds[level], times = PAY.level[level];
  const quick = answer ? share((slow - answer.seconds) / (slow - fast)) : 0, streak = answer?.streak ?? 0;
  const job = score === null ? 0 : share(score);
  const earned: [PayFor, number][] = [
    ['pick', answer ? PAY.pick : 0], ['quick', PAY.quick * quick], ['streak', Math.min(PAY.streakMost, PAY.streak * Math.max(0, streak - 1))], ['job', PAY.job * job],
  ];
  const lines = practice ? [] : earned.map(([what, n]) => ({ for: what, amount: Math.round((n * times) / 5) * 5 })).filter((l) => l.amount > 0);
  if (practice) killed = 0;
  if (killed) lines.push({ for: 'fine', amount: -PAY.fine * killed });
  const how = score === null ? 0.5 + quick / 2 : job;
  return {
    requestId: answer?.requestId ?? 0, practice, lines, total: lines.reduce((sum, l) => sum + l.amount, 0), killed, score: score === null ? null : job, streak,
    grade: killed ? 'fined' : how >= 0.85 ? 'exemplary' : how >= 0.45 ? 'approved' : 'tolerated',
  };
}
