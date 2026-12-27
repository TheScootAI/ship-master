import type { ConfettiResult } from '../game/confetti';

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** What the monitor says once it has all come down, and whether that is bad news. */
export function tallyOf(r: ConfettiResult): { title: string; line: string; bad: boolean } {
  const votes = r.lost ? ` ${count(r.lost, 'vote')} never counted.` : r.twice ? ` ${count(r.twice, 'vote')} counted twice.` : '';
  if (r.burst === 'room') return { title: 'Party in here', line: `The squad got nothing. The office got ${count(r.pieces, 'piece')}.${votes}`, bad: true };
  if (!r.pieces) return { title: 'Cards delivered', line: 'Nobody cut them up. The squad may now vote.', bad: true };
  if (r.burst === 'low') return { title: 'Party in the grass', line: `Sent too early. Nobody is hurt, and everybody is gold.${votes}`, bad: false };
  if (r.burst === 'high') return { title: 'Party for the clouds', line: `Sent too late. The clouds loved it.${votes}`, bad: true };
  return { title: 'Party delivered', line: `${count(r.cards, 'old vote')}, cast one last time. Morale:\u00a0up. Strategic value:\u00a0none.${votes}`, bad: false };
}

/** The end of the line on the bridge. */
export function partied(r: ConfettiResult): string {
  if (r.burst === 'room') return 'and it went off up here';
  if (!r.pieces) return 'uncut';
  return `${count(r.pieces, 'piece')} of it${r.burst === 'low' ? ', on the ground' : r.burst === 'high' ? ', far too high' : ''}${r.lost ? `, ${count(r.lost, 'vote')} never counted` : ''}`;
}
/** The same for the Codes screen: a bold part, then the rest. */
export const tossed = (r: ConfettiResult): [string, string] => [count(r.pieces, 'piece'), `, ${{ good: 'over the squad', low: 'in the grass', high: 'above the clouds', room: 'in the office' }[r.burst]}${r.lost ? `, ${count(r.lost, 'vote')} lost` : r.twice ? `, ${r.twice} counted twice` : ''}`];
