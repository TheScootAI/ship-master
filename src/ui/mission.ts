import type { Fall } from '../game/mission';
import type { Tale } from '../game/lift';
import { EXTRACT_CLOCK } from '../game/config';

/** Bad news for the bar. */
export const fell = (name: string, why: Fall): string => ({
  wrong: `Wrong pod. The bots got ${name}!`, hit: `That one hit ${name}!`, poor: `Not enough. The bots got ${name}!`, light: `Too light! The bots got ${name}!`, ambush: `Ambush! The bots got ${name}!`,
})[why];

export const waited = (seconds: number): string => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

/** What somebody says about each thing you can send, if it helped. All in our own words. */
export const SAVED: Record<string, string> = {
  resupply: 'We were down to throwing rocks. Then your resupply landed. I kissed the box.',
  rearm: 'She was out of bombs, and then she was right back. You load fast up there!',
  hellbomb: 'That Hellbomb! One button, no more factory. I ran like never before.',
  confetti: 'We were surrounded, and you sent confetti. The bots just stood there. It worked!',
  gatling: 'That Gatling barrage cleared the whole road for us. Beautiful work.',
  airburst: 'Your airburst got every last one of them. I only had to walk.',
  barrage120: 'The one-twenties fell exactly where the bots were. And we were not. Thank you.',
  barrage380: 'I will hear that three-eighty barrage for a week. So will the bots.',
  napalm: 'You set the whole valley on fire. I have never felt so safe.',
  laser: 'That laser went right past me and cut a tank in half. I waved at it.',
  railcannon: 'One shot from the railcannon. The big one just fell over. One shot!',
  precision: 'Dead on target. I could have shaken hands with that shell.',
  orbitalgas: 'That gas smelled terrible. The bots hated it more. Good call.',
  ems: 'You froze them mid-step! I took a picture with one.',
  orbitalsmoke: 'We walked right through them in your smoke. Nobody saw a thing.',
  flyby: 'Those barrel rolls! We were losing, and then we were cheering.',
  strafing: 'Eagle One flew so low that I had to duck. The bots did not.',
  airstrike: 'I called, I threw myself flat, and the airstrike did the rest.',
  cluster: 'All those little bombs, and not one bot left standing. Good aim, ship.',
  smoke: 'The Eagle put smoke right between us and them. Saved my knees.',
  gas: 'They walked into your gas cloud and started shooting each other. Perfect.',
  rocketpods: 'I yelled for help with a tank, and the rockets were there before I was done.',
  bomb500: 'That five-hundred kilo bomb saved us! I am still a little deaf. Worth it!',
  machinegun: 'That machine gun came down fully loaded. I did not let go of the trigger.',
  eat: 'Two launchers in one pod. One tank, one more tank. That is math I like.',
  supplypack: 'I carried that supply pack for all of us. Best shopping bag ever.',
  guarddog: 'The Guard Dog had my back. I want to keep him.',
  rover: 'Rover only burned me twice, and got about forty bots. Good boy.',
  hotdog: 'Hot Dog set everything on fire except me. That is what I call trained.',
  k9: 'The K-9 zapped a bot that I had not even seen. Good dog!',
  dogbreath: 'That dog has the worst breath in the galaxy. The bots agree.',
  warppack: 'I warped straight through a wall. Mostly in one piece. Let us do it again!',
  mech: 'I got to drive the mech! I stepped on one. Can I keep it?',
  emancipator: 'Two autocannons and a cup holder. That Emancipator saved my life.',
  lumberer: 'I cut down three bots and one tree with that Lumberer. Sorry about the tree.',
  breakthrough: 'They had a wall. I had your Breakthrough. Now they have a door.',
  frv: 'You put four of us in that car, and only three fell out. Great delivery.',
  supplyfrv: 'A car full of ammunition! I parked it in a bot. Thank you.',
  incinerator: 'That car breathes fire. Whoever built it, give them a medal.',
  bastion: 'A real tank! We drove in through the front, and out through the back.',
  maelstrom: 'That tank fires everything at once. So we fired everything at once.',
  hmg: 'I sat down at that heavy gun, and nothing got past me. Not even lunch.',
  shield: 'They fired at us for a whole minute. Your shield just hummed. Lovely.',
  sentry: 'That sentry knew exactly who to shoot. And it was never me!',
  mortar: 'The mortar never stopped. I sat behind it and ate a sandwich.',
  emsmortar: 'Every bot that came close got stuck. Like flies on tape. So good.',
  tesla: 'I stayed away from that tower. The bots did not. Bzzt.',
  battlement: 'You sent us a whole wall, with a gun on it. I felt like a king.',
  mines: 'They walked into your minefield in a straight line. In a line!',
  incendiary: 'Your fire mines lit up their whole parade. I had popcorn.',
  gasmines: 'They stepped on it, and then they forgot who we were. Great mines.',
  tankmines: 'A tank drove over your mine. Now it is two half tanks.',
  antitank: 'That anti-tank gun went through three of them. In one shot!',
};

const DOWN: Record<Fall, string[]> = {
  wrong: ['I am the new me. The old me got the wrong pod. No hard feelings!', 'I asked for one thing, and got another. That was my last mistake. This is my first day!'],
  hit: ['Good news, your aim is great. Bad news, it was me. I am new here!', 'Somebody dropped a bomb on me. It was you. I feel fresh, though!'],
  poor: ['The last me ran out of everything. I still smell like the freezer.', 'I am a replacement. They said I would not notice. Which one is my bunk?'],
  light: ['I shot at something very big. It noticed. Hello, I am new here!', 'The old me needed a bigger gun. The new me agrees.'],
  ambush: ['They came out of nowhere. I went the same way. Thanks for the new me!', 'I got jumped. Then I got replaced. Look, no scratches!'],
};
const FRANK = (time: string) => [`Frank took ${time} to land. He said there was traffic. In space.`, `We stood there for ${time}. Frank came out with a cup of tea.`, `${time} for one landing. Frank says that he hurried.`];
const PLAIN = ['We made it home! Did you see us from up here?', 'I lost my left boot, and won the battle. Good day.', 'For democracy! Also, is it dinner time?', 'Good to hear your voice down there, Ship Master.', 'I counted. We are all here. That never happens.'];

/** What one of them tells you, up in the hangar. The number makes it the same every time it is drawn. */
export function telling(tale: Tale, n: number, flight: number | null): string {
  const pick = (from: string[]) => from[n % from.length];
  if (tale.about === 'saved') return SAVED[tale.deed!.sent];
  if (tale.about === 'down') return pick(DOWN[tale.why!]);
  if (tale.about === 'frank') return pick(FRANK(waited(flight ?? EXTRACT_CLOCK)));
  return pick(PLAIN);
}
