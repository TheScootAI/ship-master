import type { DrillResult, Foe, Target } from '../game/drill';

const NAMES: Record<Foe, string> = { trooper: 'Trooper', spy: 'Nice try', devastator: 'Devastator', berserker: 'Berserker', hulk: 'Hulk' };
const listed = (n: string[]) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0]);

/** What pops up over a plate once something has happened to it. `solo`: the sentry is doing it by itself. */
export function callOn(t: Target, what: 'shot' | 'missed' | 'wonder', solo: boolean): { text: string; tone: 'best' | 'bad' | '' } {
  if (what === 'wonder') return { text: 'Who\'s that?', tone: '' };
  if (what === 'missed') return { text: 'Missed', tone: 'bad' };
  if (t.diver) return { text: solo ? `Sorry, ${t.diver}` : `That's ${t.diver}!`, tone: 'bad' };
  return { text: NAMES[t.figure as Foe], tone: 'best' };
}

/** What the monitor says once the sentry has shown what it can do. */
export function gradeOf(r: DrillResult): { title: string; line: string } {
  const { taught, total, grudges, unknown } = r, only = `${taught} of ${total} bots`;
  if (!taught && !grudges.length) return { title: 'Learned nothing', line: `${r.diver} gets a very heavy lamp.` };
  if (grudges.length === 4) return { title: 'It switched sides', line: 'It shoots anything in a cape.' };
  if (grudges.length > 1) return { title: 'Not a people person', line: `It thinks ${listed(grudges)} are bots.` };
  if (grudges.length) return { title: 'Friendly fire', line: `It thinks ${grudges[0]} is a bot.` };
  if (unknown.length === 1 && unknown[0] === 'spy') return { title: 'Easily fooled', line: 'A cape and a sign is all it takes.' };
  if (unknown.length) return { title: 'Half trained', line: `It has never heard of a ${listed(unknown.filter((k) => k !== 'spy').map((k) => NAMES[k]))}.` };
  return taught === total ? { title: 'Perfect student', line: `${only}, and not one diver.` } : { title: 'Ready to serve', line: `${only}, and not one diver.` };
}

/** The end of the line on the bridge: how the sentry on its way was brought up. */
export const schooling = (r: DrillResult): string => (r.grudges.length ? `and it hates ${listed(r.grudges)}` : r.taught ? `taught ${r.taught} of ${r.total} bots` : 'taught nothing');
