import type { SeekResult } from '../game/seek';

const list = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** What the monitor says once it has tried by itself. */
export function tallyOf(r: SeekResult): { title: string; line: string; bad: boolean } {
  const { taught, total, friends } = r;
  if (!taught) return { title: 'It knows nothing', line: friends.length ? `Except that ${list(friends)} must go.` : 'It would lock onto a tree, if it knew what a tree is.', bad: true };
  const all = taught === total, knows = all ? 'It knows every bot' : `It knows ${taught} of ${total} bots`;
  return { title: friends.length ? 'Almost trained' : all ? 'Fully trained' : 'Partly trained', line: friends.length ? `${knows}. It also shoots at ${list(friends)}.` : all ? `${knows}, and it leaves the squad alone.` : `${knows}. It asks about the rest.`, bad: friends.length > 1 || taught < total * 0.6 };
}
/** The end of the line on the bridge. */
export const schooled = (r: SeekResult): string => (r.friends.length ? `and it thinks ${r.friends[0]} is a bot` : r.taught === r.total ? 'and it knows every bot' : `and it knows ${r.taught} of ${r.total} bots`);
/** The line on the Codes screen. */
export const learned = (r: SeekResult): [string, string] => [`${r.taught} of ${r.total} bots`, r.friends.length ? `, and ${list(r.friends)}` : ', no friends'];
