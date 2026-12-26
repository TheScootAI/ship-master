import type { StrikeKind } from '../game/skirmish';

/** Everything anyone says, in the order of the recordings: src/voices/<who>-<what>-<number>.mp3. */
const DIVERS = {
  axeboy: {
    call: ['Ship Master! We need that stratagem, now!', 'They\'re everywhere! Send it down!', 'Code\'s in! Hurry it up!'],
    thanks: ['That\'s the one! Thank you, Ship Master!', 'Delivery received. Let\'s move!'],
    wrong: ['That is not what I ordered!'], hit: ['Agh! That was me! You hit me!'], cheer: ['Ha! Look at them burn!'],
  },
  almo: {
    call: ['Ship Master, bit of a situation down here!', 'Sending the code! Please be quick!', 'Whenever you\'re ready! Preferably now!'],
    thanks: ['Oh, brilliant! You\'re a star!', 'Got it! Much obliged!'],
    wrong: ['Um, I don\'t think that\'s mine.'], hit: ['Ow! Wrong side! Wrong side!'], cheer: ['Did you see that? Lovely!'],
  },
  unclebob: {
    call: ['Ship Master, it\'s Bob. I could use a hand.', 'More robots. Always more robots. Send it down!', 'My knees can\'t outrun these things. Hurry!'],
    thanks: ['There she is. Good work.', 'Well now, that\'ll do nicely.'],
    wrong: ['What in the world am I supposed to do with this?'], hit: ['Dang it! I just cleaned this armor!'], cheer: ['Woo! That\'ll warm your bones!'],
  },
  ballgame: {
    call: ['Bottom of the ninth, Ship Master! I need that call!', 'Code coming in! Swing for the fences!', 'Bases are loaded with bots! Send it!'],
    thanks: ['Home run! Thank you!', 'Great throw! I\'ve got it!'],
    wrong: ['Foul ball! That\'s not the one!'], hit: ['I\'m out! You got me!'], cheer: ['It\'s outta the park!'],
  },
  firo: {
    call: ['Agent Firo, requesting assistance. Urgently.', 'Code sent. Clock\'s ticking.', 'I\'m surrounded. It\'s fine. Send it anyway.'],
    thanks: ['Package secured. Nice work.', 'Right on time, for once.'],
    wrong: ['Interesting choice. Wrong, but interesting.'], hit: ['Agent down. Thanks for that.'], cheer: ['Clean. Very clean.'],
  },
};
type Intro = Record<StrikeKind, string[]>;
const intros: Intro = {
  laser: ['Orbital laser online. You have control.'], salvo: ['380 barrage ready. Pick your spots.'], rail: ['Railcannon charged. Two seconds.'],
  gatling: ['Gatling loaded. Keep the beat.'], rhythm: ['Airburst ready. Keep time.'], eagle: ['Connecting you to Eagle One.'],
};
export const LINES = {
  ...DIVERS,
  ship: { ...intros, wrong: ['Incorrect stratagem. Computer error.', 'That is not what they asked for. Restarting.'], back: ['Computer restored.'], clear: ['Area clear. Well done, Ship Master.'] },
  eagle: {
    order: ['Eagle One, I hear you. Rolling in!', 'Eagle One here. Point me at something ugly.', 'Copy, Ship Master. Engines are already hot!'],
    turn: ['Where\'s my beacon? Bring me around!', 'Find me that red light and I\'ll do the rest.'],
    lined: ['There it is. Lined up!', 'Beacon in sight. Say when!'],
    away: ['Bombs away!', 'Special delivery!'],
    perfect: ['Right on the mark! Did you see that?', 'Dead center. Frame that one.', 'And that is why they send me!'],
    near: ['Little wide, but they felt it.', 'Close enough! I\'m counting it.'],
    miss: ['Well, that hill had it coming.', 'Nobody saw that. Right?'],
    burned: ['Uh, was that one of ours?', 'Tell them I\'m sorry. Really loudly.'],
    late: ['Never got the call. Heading home.'],
  },
};
export type Cast = keyof typeof LINES;
/** Which recordings belong to which diver. */
export const CAST: Record<string, keyof typeof DIVERS> = { Axeboy: 'axeboy', Almo: 'almo', UncleBob: 'unclebob', Ballgame68: 'ballgame', 'Firo-Agent': 'firo' };
export const NAMES: Record<Cast, string> = { axeboy: 'Axeboy', almo: 'Almo', unclebob: 'UncleBob', ballgame: 'Ballgame68', firo: 'Firo-Agent', ship: 'Ship', eagle: 'Eagle-1' };
