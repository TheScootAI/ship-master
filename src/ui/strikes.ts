import type { RunResult, StrikeKind } from '../game/skirmish';
import { MAKES } from '../game/pelican';

/** "Almo", "Almo and Axeboy", "Almo, UncleBob and Axeboy". */
const names = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);
/** Never says 100% for less than all of it. */
export const percent = (share: number) => `${Math.floor(share * 100)}%`;
const secs = (s: number) => `${s.toFixed(1)} s`;

interface Words {
  title: string;
  hint: string;
  /** The same where there is no time limit. */
  calm?: string;
  burned: string;
  verdict: (r: RunResult) => { title: string; line: string };
}

const swept = (r: RunResult, good: string, poor: string, line: string) => ({
  title: r.destroyed === r.total ? 'Area clear' : r.score >= 0.7 ? good : r.score >= 0.35 ? 'Some got away' : poor,
  line: r.burned.length ? `${names(r.burned)} ${r.burned.length > 1 ? 'were not targets' : 'was not a target'}.` : line,
});

/** For the two played to a beat: the title goes by the taps, not by what they hit. */
const kept = (r: RunResult, what: string, good: string, fair: string, poor: string) => {
  const { hits, notes, streak } = r.rhythm!;
  return { ...swept(r, '', '', `${hits} of ${notes} ${what}, best streak ${streak}.`), title: hits >= notes * 0.8 || r.destroyed === r.total ? good : hits >= notes * 0.5 ? fair : poor };
};

/** A vehicle and what its new owner is up to, once it stands where it should. */
const dropped = (title: string, busy: string, kind: 'mech' | 'FRV' | 'tank' = 'FRV'): Words => ({ title, hint: '', burned: 'You flattened', verdict: (r) => {
  const { off, hull, smashed, cut, shotDown } = r.delivery!, m = Math.round(off), shot = `${r.destroyed} ${r.destroyed === 1 ? 'bot' : 'bots'} shot down`;
  if (smashed) return { title: shotDown ? 'Pelican hit too hard' : 'Out of time', line: kind === 'mech' ? `Frank let go. ${r.diver} got a mech, in several pieces.` : kind === 'tank' ? 'Frank let go. It is a bunker now.' : `Frank let go. ${r.diver} got the FRV upside down.` };
  if (r.burned.length) return { title: 'Special delivery', line: `${names(r.burned)} did not look up.` };
  if (cut) return { title: 'Rough landing', line: `${r.diver} says it still ${kind === 'mech' ? 'walks' : 'drives'}.` };
  return { title: off < 1 ? 'Right on the light' : off < 2.4 ? 'Delivered' : 'Close enough', line: hull < 0.35 ? `${shot}. The Pelican needs a new coat of paint.` : off < 1 ? `${shot}. ${kind === 'tank' ? '' : `${r.diver} `}${busy}.` : `${shot}, ${Math.max(1, m)} m off the light.` };
} });

/** Everything the screen says about each red strike, and each Pelican delivery. */
export const STRIKES: Record<StrikeKind, Words> = {
  laser: {
    title: 'Orbital Laser', hint: 'Slide anywhere to steer. Don\'t burn the divers.', burned: 'You burned',
    verdict: (r) => swept(r, 'Good burn', 'Nice light show', `${r.diver} thinks it aims itself.`),
  },
  salvo: {
    title: 'Orbital 380mm', hint: 'Tap inside the circle. Mind the divers.', burned: 'You shelled',
    verdict: (r) => swept(r, 'Good shooting', 'Nice craters', `${r.diver} was sure it would miss.`),
  },
  salvo120: {
    title: 'Orbital 120mm', hint: 'Small circle, quick gun. Keep tapping.', calm: 'Tap inside the small circle.', burned: 'You shelled',
    verdict: (r) => swept(r, 'Quick hands', 'Nice small craters', `${r.diver} lost count of the shells.`),
  },
  napalm: {
    title: 'Orbital Napalm', hint: 'Tap until the whole circle burns.', burned: 'You burned',
    verdict: (r) => {
      const share = r.napalm!.covered;
      return { title: share === 1 ? 'All of it is on fire' : share >= 0.8 ? 'Nearly all on fire' : share >= 0.5 ? 'Partly on fire' : 'A nice campfire', line: r.burned.length ? swept(r, '', '', '').line : share === 1 ? `${r.diver} can feel it from here.` : `${percent(share)} of the circle. Bots like it cold.` };
    },
  },
  gatling: {
    title: 'Orbital Gatling', hint: 'Tap when it\'s in the box.', burned: 'You hit',
    verdict: (r) => kept(r, 'rounds', 'Steady hands', 'Mostly a gun', 'Ship\'s jammed'),
  },
  rhythm: {
    title: 'Orbital Airburst', hint: 'Tap each arrow on its pad.', burned: 'You hit',
    verdict: (r) => kept(r, 'arrows', 'Right on the beat', 'Nearly dancing', 'Two left thumbs'),
  },
  eagle: {
    title: 'Eagle Airstrike', hint: '', burned: 'You bombed',
    verdict: (r) => {
      const off = r.eagle!.off, m = `${Math.round(off ?? 0)} m off the mark`;
      if (off === null) return { title: 'Never dropped', line: 'Eagle-1 took the bombs home.' };
      return { ...swept(r, '', '', off < 6 ? `${r.destroyed} of ${r.total}, dead center.` : off < 30 ? `${r.destroyed} of ${r.total}, ${m}.` : `${m}. The hill lost.`), title: off < 6 ? 'On the mark' : off < 16 ? 'Close enough' : off < 30 ? 'Bit wide' : 'Landscaping' };
    },
  },
  precision: {
    title: 'Orbital Precision Strike', hint: 'Fire when the sight is on it.', burned: 'You shelled',
    verdict: (r) => {
      if (!r.precision) return { title: '', line: '' };
      const { target, off, hit, byItself } = r.precision, m = off < 0.95 ? 'less than a meter' : `${Math.round(off)} m`;
      const line = r.burned.length ? swept(r, '', '', '').line : hit ? (byItself ? 'It fired itself. Say nothing.' : `${target}, ${m} off center.`) : byItself ? `Nobody said when. The ${target} is fine.` : `The ${target} is ${m} away, and annoyed.`;
      return { title: hit ? (byItself ? 'Pure luck' : r.score >= 0.9 ? 'Dead center' : 'Direct hit') : byItself ? 'Too late' : off < 8 ? 'Just missed' : 'New crater', line };
    },
  },
  heavy: {
    title: 'Eagle 500kg', hint: '', burned: 'You bombed',
    verdict: (r) => {
      const { off } = r.eagle!, got = `${r.destroyed} of ${r.total} destroyed`;
      if (off === null) return { title: 'Never dropped', line: 'Eagle-1 took the big one home.' };
      const line = r.burned.length ? swept(r, '', '', '').line : off < 16 ? `${got}, ${off < 6 ? 'dead center' : `${Math.round(off)} m off the mark`}.` : `${got}. Lovely crater, though.`;
      return { line, title: r.escape === 'clean' ? (off < 16 ? 'Clean getaway' : 'Got away, so did they') : r.escape === 'singed' ? 'A bit crispy' : 'Extra crispy' };
    },
  },
  cluster: {
    title: 'Eagle Cluster Bomb', hint: '', burned: 'You bombed',
    verdict: (r) => {
      const { used } = r.cluster!, all = r.destroyed === r.total;
      if (!used) return { title: 'Never dropped', line: 'Eagle-1 took all 64 home.' };
      return { ...swept(r, '', '', all ? 'Not one of them is still marching.' : used < 8 ? `${r.destroyed} of ${r.total}, with ${8 - used} of 8 canisters to spare.` : `${r.destroyed} of ${r.total}. That was all 64 bomblets.`), title: all ? 'The parade is over' : r.score >= 0.75 ? 'Thinned right out' : r.score >= 0.4 ? 'Still a parade' : 'Lawn care' };
    },
  },
  smoke: {
    title: 'Eagle Smoke Strike', hint: '', burned: 'You lost',
    verdict: (r) => {
      const { across, squad, unseen } = r.smoke!;
      if (r.eagle!.off === null) return { title: 'Never dropped', line: 'The squad is still behind that wall.' };
      return { title: unseen && across === squad ? 'Nobody saw a thing' : across === squad ? 'All across' : across ? `${across} of ${squad} made it` : 'Nice clouds',
        line: across < squad ? `The bots could see ${r.burned.length > 1 ? 'them' : r.burned[0]} just fine.` : unseen ? 'The bots are still shooting at a wall.' : 'They were spotted, but they were quick.' };
    },
  },
  gas: {
    title: 'Eagle Gas Airstrike', hint: '', burned: 'You gassed',
    verdict: (r) => {
      const { gassed, friendly } = r.gas!, off = r.eagle!.off;
      if (off === null) return { title: 'Never dropped', line: 'Eagle-1 is flying home with the windows open.' };
      return { title: gassed >= r.total * 0.9 ? 'Total confusion' : gassed >= r.total * 0.5 ? 'Mostly confused' : gassed ? 'A bit of a smell' : 'Fresh air',
        line: r.burned.length ? `The wind blew it over ${names(r.burned)}.` : friendly ? `${friendly} of them ${friendly === 1 ? 'was' : 'were'} shot by a friend.` : 'The wind had other plans.' };
    },
  },
  rockets: {
    title: 'Eagle 110mm Rockets', hint: '', burned: 'You rocketed',
    verdict: (r) => {
      const { got, marks, used, junk } = r.rockets!, all = got === marks, rocks = junk.filter((j) => j === 'rock').length;
      if (!used) return { title: 'Never fired', line: 'Eagle-1 took the rockets home.' };
      const line = junk.includes('mech') ? `The largest thing was ${r.burned[0] ? `${r.burned[0]}'s` : 'our'} mech.` : rocks ? (rocks > 1 ? 'Those were rocks. Very large ones.' : 'One of them was a rock. A very large one.') : junk.length ? 'One of them was dead before you got there.' : r.burned.length ? swept(r, '', '', '').line : all ? `${marks} salvos, and nothing large is left.` : used > got ? 'The rest was spent on something small.' : `${marks - got === 1 ? 'One is' : `${marks - got} are`} still standing.`;
      return { title: all ? (used === marks ? 'Biggest ones down' : 'All the big ones') : got ? `${got} of ${marks} big ones` : junk.length ? (rocks ? 'Geology' : 'Size isn\'t everything') : 'Small stuff', line: junk.length && !junk.includes('mech') && all ? 'And something that was not a bot.' : line };
    },
  },
  strafe: {
    title: 'Eagle Strafing Run', hint: '', burned: 'You strafed',
    verdict: (r) => {
      if (!r.strafe) return { title: 'Never fired', line: 'Eagle-1 took all the bullets home.' };
      const { rate, home, big } = r.strafe, all = r.destroyed === r.total, got = `${r.destroyed} of ${r.total}`, taps = rate >= 3 ? `, ${rate.toFixed(1)} taps a second` : '';
      const line = r.burned.length ? swept(r, '', '', '').line : all ? `All ${r.total}${taps}.` : home === 'clean' && !big && r.score >= 0.5 ? `${got}${taps}. The big ones are at the end.` : `${got}${taps}.`;
      return { line, title: home === 'tree' ? 'Brought a tree home' : home === 'leaves' ? 'A bit leafy' : all ? 'Nobody left in line' : r.score >= 0.8 ? 'Stitched right up' : r.score >= 0.5 ? 'Mostly mowed' : 'Loud, anyway' };
    },
  },
  ems: {
    title: 'Orbital EMS Strike', hint: 'Drag to fit your yellow wave to the red one.', burned: 'You stunned',
    verdict: (r) => {
      const { stopped, matches, missed, caught, byItself } = r.ems!, n = matches.length, them = missed.map((m) => `${m}s`);
      const title = !stopped ? 'Nice light show' : missed.length ? (stopped > r.total / 2 ? 'Mostly stopped' : 'Some stopped') : matches.every((m) => m >= 0.9) ? 'Perfect silence' : 'Nobody moves';
      if (caught.length) return { title, line: `${names(caught)} stopped instead.` };
      if (!stopped) return { title, line: byItself ? 'It fired itself. Nobody noticed.' : 'The bots looked up, and carried on.' };
      return { title, line: missed.length ? `The ${names(them)} did not get the memo.` : `${n} waves, ${Math.round((matches.reduce((a, b) => a + b, 0) / n) * 100)}% on average.` };
    },
  },
  mech: dropped('Patriot Exosuit', 'is already pressing buttons', 'mech'),
  emancipator: dropped('Emancipator Exosuit', 'found all four triggers', 'mech'),
  lumberer: dropped('Lumberer Exosuit', 'would like some trees', 'mech'),
  breakthrough: dropped('Breakthrough Exosuit', 'feels very safe on one side', 'mech'),
  frv: dropped('Gunner FRV', 'is already honking'),
  supplyfrv: dropped('Supply FRV', 'is not sharing'),
  incinerator: dropped('Incinerator FRV', 'smells like gasoline'),
  bastion: dropped('Bastion Tank', 'Almo found the gas, and Ballgame68 found the trigger', 'tank'),
  maelstrom: dropped('Maelstrom Tank', 'Almo drives, Ballgame68 shoots, nobody parks', 'tank'),
  rail: {
    title: 'Orbital Railcannon', hint: 'Quick, tap the largest one.', calm: 'Tap the largest one. Take your time.', burned: 'You hit',
    verdict: ({ rail }) => {
      if (!rail) return { title: '', line: '' };
      if (rail.seconds === null) return { title: 'Too slow', line: `It got bored and shot a ${rail.hit}.` };
      return rail.right ? { title: 'Biggest one down', line: `${rail.hit}, in ${secs(rail.seconds)}.` }
        : { title: 'Not the biggest', line: rail.hit === rail.largest ? `There was a bigger ${rail.hit}.` : `You hit a ${rail.hit}. The ${rail.largest} noticed.` };
    },
  },
};

export const burnedLine = (r: RunResult) => `${STRIKES[r.strike].burned} ${r.burned.length > 1 ? `${r.burned.length} divers` : r.burned[0]}!`;

/** One line for the bridge once a strike is over: a bold part, then the rest. */
export function report(r: RunResult): [string, string] {
  if (r.rail) return [`${r.rail.hit} destroyed`, r.rail.right ? ` for ${r.diver}, ${secs(r.rail.seconds!)}` : `, but the largest got away`];
  if (r.ems) return [`${r.ems.stopped} of ${r.total}`, ` stopped${r.ems.caught.length ? `, and ${names(r.ems.caught)}` : ` for ${r.diver}`}`];
  if (r.precision) return r.precision.hit ? [`${r.precision.target} destroyed`, r.burned.length ? `, and ${names(r.burned)}` : ` for ${r.diver}, one shell`] : [`${r.precision.target} missed`, ` by ${Math.round(r.precision.off)} m`];
  if (r.napalm) return [`${percent(r.napalm.covered)} on fire`, r.burned.length ? `, and ${names(r.burned)}` : ` for ${r.diver}, ${r.destroyed} bots in it`];
  if (r.strike === 'strafe' && !r.strafe) return ['Never fired', `, and ${r.diver} noticed`];
  if (r.strafe && r.strafe.home !== 'clean' && !r.burned.length) return [`${r.destroyed} of ${r.total}`, r.strafe.home === 'tree' ? ' destroyed, and one tree' : ' destroyed, and some leaves'];
  if (r.eagle?.off === null) return ['Never dropped', `, and ${r.diver} noticed`];
  if (r.smoke) return [`${r.smoke.across} of ${r.smoke.squad} across`, r.smoke.unseen ? ', and nobody saw them' : r.burned.length ? `, without ${names(r.burned)}` : ', but they were seen'];
  if (r.rockets) return [`${r.rockets.got} of ${r.rockets.marks} big ones`, r.burned.length ? `, and ${names(r.burned)}` : r.rockets.junk.includes('rock') ? ', and a rock' : ` destroyed for ${r.diver}`];
  if (r.gas) return [`${r.gas.gassed} of ${r.total} gassed`, r.burned.length ? `, and ${names(r.burned)}` : `, ${r.gas.friendly} shot by a friend`];
  if (r.delivery) return r.delivery.smashed ? ['Dropped it', ` on ${r.diver}'s position`] : [MAKES[r.delivery.vehicle].walks ? 'Exosuit delivered' : MAKES[r.delivery.vehicle].crew ? 'Tank delivered' : 'FRV delivered', ` to ${r.diver}, ${r.destroyed} bots shot down`];
  return [`${r.destroyed} of ${r.total}`, ` destroyed${r.burned.length ? `, and ${names(r.burned)}` : ` for ${r.diver}`}`];
}
