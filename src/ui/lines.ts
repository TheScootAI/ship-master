import type { StrikeKind } from '../game/skirmish';

/** Everything anyone says, in the order of the recordings: src/voices/<who>-<what>-<number>.mp3. */
const DIVERS = {
  axeboy: {
    call: ['Ship Master! We need that stratagem, now!', 'They\'re everywhere! Send it down!', 'Code\'s in! Hurry it up!'],
    thanks: ['That\'s the one! Thank you, Ship Master!', 'Delivery received. Let\'s move!'],
    wrong: ['That is not what I ordered!'], hit: ['Agh! That was me! You hit me!'], short: ['This pod is half empty! What am I supposed to do, throw it?!'], turret: ['Why is your sentry aiming at me? Ship Master? Ship Master!'], tower: ['Tower\'s live! Everybody down! Get down!'], weak: ['It\'s a lamp. You sent me a lamp!'], mines: ['Mines are down! Now let them come to us!'], cheer: ['Ha! Look at them burn!'],
    supply: ['How did they fit all this in one little box?!'], packer: ['There\'s a man in my supply pod! He\'s saluting!'],
    ride: ['I\'m in! Everybody get out of my way!'],
  },
  almo: {
    call: ['Ship Master, bit of a situation down here!', 'Sending the code! Please be quick!', 'Whenever you\'re ready! Preferably now!'],
    thanks: ['Oh, brilliant! You\'re a star!', 'Got it! Much obliged!'],
    wrong: ['Um, I don\'t think that\'s mine.'], hit: ['Ow! Wrong side! Wrong side!'], short: ['Um, I think some of it fell out on the way down.'], turret: ['Um, your sentry seems to have it in for me!'], tower: ['I say, is it meant to spark at me like that?'], weak: ['It hums rather nicely. The bots don\'t seem to mind.'], mines: ['Oh, lovely! Um, did anyone see where they all landed?'], cheer: ['Did you see that? Lovely!'],
    supply: ['Um, I opened it, and now I can\'t get it shut again.'], packer: ['I say, this one comes with its own packer!'],
    ride: ['Oh, splendid! It has buttons!'],
  },
  unclebob: {
    call: ['Ship Master, it\'s Bob. I could use a hand.', 'More robots. Always more robots. Send it down!', 'My knees can\'t outrun these things. Hurry!'],
    thanks: ['Well, there she is. Good work.', 'Well now, that\'ll do nicely.'],
    wrong: ['What in the world am I supposed to do with this?'], hit: ['Oof. Dang it. I just cleaned this armor.'], short: ['Back in my day, a pod came with everything in it.'], turret: ['I\'ve been shot by bots, bugs, and now the furniture!'], tower: ['I\'m lying down. I was going to anyway.'], weak: ['I\'ve had bigger shocks from a doorknob.'], mines: ['Everybody stand still. I forgot where I put my feet.'], cheer: ['Woo! That\'ll warm your bones!'],
    supply: ['There\'s more in this box than in my whole house.'], packer: ['Some fella climbed out of the pod. I gave him a gun.'],
    ride: ['Well, finally! Something I can sit down in!'],
  },
  ballgame: {
    call: ['Bottom of the ninth, Ship Master! I need that call!', 'Code coming in! Swing for the fences!', 'Bases are loaded with bots! Send it!'],
    thanks: ['Home run! Thank you!', 'Great throw! I\'ve got it!'],
    wrong: ['Foul ball! That\'s not the one!'], hit: ['I\'m out! You got me!'], short: ['You left runners on base! Where\'s the rest of it?'], turret: ['Our own pitcher\'s throwing at my head!'], tower: ['Everybody slide! And stay on the ground!'], weak: ['That pitch had nothing on it!'], mines: ['Bases loaded! With actual explosives!'], cheer: ['It\'s outta the park!'],
    supply: ['They got the whole dugout in one box!'], packer: ['Hey! You sent us a pinch hitter!'],
    ride: ['Batter up! And I brought a bigger bat!'],
  },
  firo: {
    call: ['Agent Firo, requesting assistance. Urgently.', 'Code sent. Clock\'s ticking.', 'I\'m surrounded. It\'s fine. Send it anyway.'],
    thanks: ['Package secured. Nice work.', 'Right on time, for once.'],
    wrong: ['Interesting choice. Wrong, but interesting.'], hit: ['Agent down. Thanks for that.'], short: ['Half a delivery. Then I\'ll need half a miracle.'], turret: ['Your sentry and I are going to need some distance.'], tower: ['Everyone down. It doesn\'t take sides.'], weak: ['The bots are warming their hands on it.'], mines: ['Minefield set. I suggest we leave the other way.'], cheer: ['Clean. Very clean.'],
    supply: ['I counted the contents twice. That is not physically possible.'], packer: ['Your packer just landed. He\'d like to go home.'],
    ride: ['Mine now. Nobody touch the radio.'],
  },
  fibi: {
    call: ['Fibi here! It\'s loud, it\'s on fire, and I need that pod!', 'A dozen bots, one of me. Hardly fair on them. Send it!', 'Sending the code! I typed it with one hand!'],
    thanks: ['Oh, you beauty! Right on my doorstep!', 'That\'s what I wanted! Cover your ears!'],
    wrong: ['Cute. Now send the one I asked for.'], hit: ['Ow! I am standing right here!'], short: ['Half a pod? Fine. I\'ll win with half a pod.'], turret: ['Your sentry has terrible taste in targets!'], tower: ['Oh, it\'s gorgeous! Nobody stand up!'], weak: ['It tickled one. It actually giggled.'], mines: ['Ooh, a garden! Nobody pick the flowers!'], cheer: ['Now that is what I call a barbecue!'],
    supply: ['I opened one box and disappeared under it! Brilliant!'], packer: ['Ooh, you sent me a man with a moustache! Can I keep him?'],
    ride: ['Ooh, this one\'s mine! Which button is the loud one?'],
  },
};
type Intro = Record<StrikeKind, string[]>;
const intros: Intro = {
  laser: ['Orbital laser online. You have control.'], salvo: ['380 barrage ready. Pick your spots.'], rail: ['Railcannon charged.'],
  gatling: ['Gatling loaded. Keep the beat.'], rhythm: ['Airburst ready. Keep time.'], precision: ['Precision strike ready. One shell. Make it count.'], eagle: ['Connecting you to Eagle One.'], heavy: ['Five hundred kilogram bomb. Please stand well back.'], mech: ['Exosuit on the hook. You have the Pelican.'], frv: ['Vehicle on the hook. You have the Pelican.'],
};
export const LINES = {
  ...DIVERS,
  ship: { ...intros, wrong: ['Incorrect stratagem. Computer error.', 'That is not what they asked for. Restarting.'], back: ['Computer restored.'], missed: ['Shell delivered. Location: elsewhere.', 'The ground has been neutralized.'], machinegun: ['Pod open. Load the machine gun.'], eat: ['Pod open. Load both launchers.'], supplypack: ['Backpack requested. Fetch the hand cart.'], confirm: ['Please confirm intent to launch.'], cancelled: ['Launch cancelled. Please start again.'], sentry: ['Sentry on the range. Teach it who to shoot.'], mines: ['Mine pod open. Fill every hole.'], solo: ['Weapons free. Let us see what it learned.'], trained: ['Sentry trained. Launching.'], dunce: ['The sentry is confused. Sending it anyway.'], grudge: ['Warning. The sentry has formed an opinion about a diver.'], tesla: ['Tesla Tower on the bench. Connect the coils in order.'], live: ['Please do not touch the live wires.'], relive: ['That one was also live.'], charged: ['Tower charged. It does not know who its friends are.'], lowpower: ['Tower at low power. Sending it anyway.'], smoking: ['Tower ready. Ship Master, you are smoking.'], packed: ['Pod packed. Launching.'], resupply: ['Resupply requested. Four boxes. Please make it fit.'], podded: ['Resupply packed. Please do not ask how.'], stowaway: ['Resupply away. We are also missing one crew member.'], unpacked: ['Hatch closed. Pod incomplete.'], clear: ['Area clear. Well done, Ship Master.'] },
  frank: { // the pilot of Pelican-1
    dropmech: ['Pelican One, inbound with one walking argument for democracy.', 'One exosuit, coming down. I only scratched it a little.'],
    dropfrv: ['Pelican One, inbound. One vehicle, full tank, no seat belts.', 'Somebody order a ride? Frank delivers.'],
    dropguns: ['Robots down there! The nose gun is all yours.', 'Tyranny, straight ahead! Use the cannon!'],
    droplight: ['That\'s the light. Keep her steady for me.', 'Right above it. Down she goes, nice and gentle.', 'Hovering. My coffee hasn\'t moved an inch.'],
    dropdown: ['It\'s down! Let go!', 'Touchdown! Open the clamps!'],
    dropaway: ['Delivered in under a minute! Ask me about extraction. Actually, don\'t.', 'Special delivery, courtesy of Super Earth!', 'Liberty has landed. Frank, out.', 'Signed for by freedom. I\'ll see myself out.'],
    dropperfect: ['Right on the light! Somebody tell my mother!', 'You could park democracy on a dinner plate!'],
    drophurt: ['That was my good wing! Shoot back, would you?', 'They\'re putting holes in my Pelican!'],
    dropcut: ['Can\'t hold it! Letting go!', 'Sorry! Heads up down there!'],
    dropsmashed: ['It\'s, uh, some assembly required.', 'In my defense, gravity was very undemocratic.'],
    drophorn: ['Somebody kept complaining the horn was too quiet. So I put in a better one.', 'You know who you are. The horn is louder now. Much louder.', 'We got a thousand complaints about the quiet horn. All from one person. Fixed it!', 'I threw out the spare tire to fit a bigger horn. Priorities!', 'The old horn just went beep. Where\'s the liberty in that?', 'The factory horn was far too polite. I fixed that.'],
    drophonk: ['Six trumpets! I took out the airbags to fit them.', 'That one\'s an antique! Like me!', 'I borrowed that off a train. The train was fine with it.', 'Every honk, a salute. I cried installing it.', 'Can you hear it now? Super Earth can!', 'The first one was the old horn. Hear the difference?'], // one for each of HORNS
    drophornok: ['Good news! The horn still works!'],
    dropflat: ['Did I just land that on somebody?'],
  },
  crew: {
    hey: ['Hey! Watch the cart!', 'My toes! They were my best ones!', 'I was walking here, Ship Master!'],
    crash: ['Mind the furniture!', 'That was only slightly expensive!'],
    home: ['Bird\'s home, and she\'s hungry!', 'Clear the deck! Coming in empty!'],
    notthat: ['Not that one! Read the paint!', 'That is not on the list.'],
    full: ['Wings are full! Get her out of here!', 'Fully loaded! Stand clear of the hot end!'],
    unready: ['She\'s leaving half dressed!', 'Out of time! Somebody tell her to bluff!'],
    lost: ['We lost one! Keep going!', 'Something fell off! Something important!'],
    dropped: ['Nobody move! Nobody breathe!', 'It\'s beeping! Why is it beeping?', 'That was a live one, Ship Master!'],
    fits: ['It\'ll fit.', 'Is that a cup of tea? It\'ll fit.', 'Rockets. Of course. It\'ll fit.', 'Whose boot is this? It\'ll fit.'], // one for each box
    bonk: ['Ow! My hat!', 'The bar. Every time, the bar.', 'I\'m fine! Keep packing!'],
    shut: ['See? Plenty of room!', 'Nobody sneeze near that one.', 'And they said it couldn\'t be done!'],
    lidpop: ['It\'s opening! It\'s opening!'],
    aboard: ['Wait, wait, wait! I\'m still on it!'],
  },
  eagle: {
    order: ['Eagle One here. Point me at something ugly.', 'Copy, Ship Master. Engines are already hot!', 'Eagle One! Freedom has wings, and they\'re mine!', 'Democracy called. I\'m on my way!', 'Eagle One, loaded with liberty!'],
    again: ['Fresh bombs, same great democracy!', 'Eagle One, restocked on freedom!', 'Back for round two, for Super Earth!'],
    turn: ['Where\'s my beacon? Bring me around!', 'Find me that red light and I\'ll do the rest.', 'Point me at the enemies of freedom!', 'Which way to the tyranny?'],
    lined: ['Beacon in sight. Say when!', 'That\'s freedom\'s doorstep. On your call!', 'Undemocratic activity, dead ahead!', 'There\'s the light. Liberty says go!'],
    away: ['Special delivery!', 'Cast your votes!', 'Here comes the ballot box!', 'Freedom, falling!', 'Six votes for liberty!'],
    perfect: ['Dead center. Frame that one.', 'And that is why they send me!', 'It\'s unanimous! Democracy wins again!', 'That\'s how you spell freedom!', 'Super Earth, that one was for you!', 'A landslide victory for liberty!', 'Somebody salute that crater!'],
    near: ['Close enough! I\'m counting it.', 'They\'ll still feel the freedom!', 'Democracy has a wide blast radius!'],
    miss: ['Well, that hill had it coming.', 'That dirt was plotting against Super Earth.', 'I have liberated a very dangerous bush.'],
    burned: ['Uh, was that one of ours?', 'Tell them I\'m sorry. Really loudly.', 'Friendly freedom! Sorry! Friendly freedom!', 'They gave everything for democracy.'],
    bigorder: ['Eagle One! I brought the big one!', 'Five hundred kilos of democracy, coming through!', 'One bomb. One very large bomb. Point me at it!'],
    bigaway: ['Big one\'s away! Pull up! Pull up!', 'It\'s lit! Get me out of here!', 'Short fuse! Up, up, up!'],
    bigclean: ['Not even a scratch on the paint!', 'I felt that freedom from here!', 'Heroes never look back. I looked. It was beautiful!'],
    bigsinged: ['I\'m slightly on fire! Patriotically on fire!', 'Ooh, warm! Liberty is very warm!'],
    bigcaught: ['Everything is beeping! Why is everything beeping?', 'Next time, punch it sooner! Please!', 'I flew through democracy. It hurts!'],
    nest: ['The Eagle has returned to the nest!', 'Eagle One, back on the perch. Feed me!', 'Home sweet destroyer. My wings are empty!', 'The Eagle has landed. The Eagle is hungry!'],
    nestno: ['Not that one! I\'m an Eagle, not a pigeon!', 'Wrong one! That tickles!'],
    nestfull: ['The Eagle has left the nest!', 'Talons sharp! Back to the hunt!', 'Fed, fueled, and full of freedom!'],
    nesthalf: ['Fine! I\'ll just glare at them!', 'Half a wing of freedom is still freedom!'],
    late: ['Never got the call. Heading home.', 'No drop? Democracy waits for no one!', 'Fine. Taking my freedom back to the ship.'],
  },
};
export type Cast = keyof typeof LINES;
/** Which recordings belong to which diver. */
export const CAST: Record<string, keyof typeof DIVERS> = { Axeboy: 'axeboy', Almo: 'almo', UncleBob: 'unclebob', Ballgame68: 'ballgame', 'Firo-Agent': 'firo', Fibi: 'fibi' };
export const NAMES: Record<Cast, string> = { axeboy: 'Axeboy', almo: 'Almo', unclebob: 'UncleBob', ballgame: 'Ballgame68', firo: 'Firo-Agent', fibi: 'Fibi', ship: 'Ship', crew: 'Crew', eagle: 'Eagle-1', frank: 'Pelican-1' };
