# Scott's decisions

In Scott's own words, with the date, and what we made of them. Never undo one without asking. Add a new one under its game, right away, and if it holds for the whole game, one line in CLAUDE.md too.
Where two differ, the later one counts. Numbers and names are from the day of the decision: the code is newer.

## The whole game

- Dec 30, 2026: "Review the stratagem icons some look made up." So every stratagem icon is the Helldivers Wiki's own file, never our drawing.
- Dec 30, 2026: "Then do a full code review to increase performance and make sure all docs and skills are up to date." And: "feel free to improve the graphics quality anywhere you see fit." Better graphics may not bring back restarts or long loading.
- Dec 31, 2026: "If the phone goes to landscape just pause and tell the user to rotate to portrait". So a phone never shows the game in landscape.
- Dec 31, 2026: "I just realized that we are not using the full length of a phone screen?" So from the Home Screen the game fills the iPhone from edge to edge, behind the clock too (docs/how-it-works.md: "one status bar shorter").
- Dec 30, 2026: "We should check to see if there is a newer version and prompt the user to update. Like we do in swarmfall. Maybe before any mission start". So every mission start looks first, and the only button is Update now.
- Dec 30, 2026: the polished floors: "The light reflections look great on the floor but they are wavy when you are moving." So the reflections stay, and they must hold still while the camera moves: check them frame by frame, not in a still.
- Dec 31, 2026: the divers, with the cloth around UncleBob's neck circled: "Don't show the capes on the front of them." So every cape is only on the back and the shoulders (`cowl` in `src/scene/forms.ts`), and in front you see the armor.
- Dec 31, 2026: the whole game: "I forgot about how much UncleBob loves having a glass of milk.  We need to work some jokes in about that here and there going forward". So UncleBob gets a milk joke now and then when new lines are written, not in every place.
- Dec 29, 2026: New voice lines use the free voice first, not ElevenLabs.

## Speed and waiting

- Dec 31, 2026: "It has been getting very choppy at the end of a few mini games (eagle airstike as an example) before it returns to the console. Would rather have a loading screen than that if we have to". So no room is built while a mini-game is on the page, its result included.
- Dec 31, 2026: "Having a lot of slow down issues", and then: "It was when putting in codes". So the page itself builds no room while there is a code to put in, the extraction code included, because that stops the picture (our fix; the worker of Jan 1, 2027 below does not). Then: "It was slow when launching the hellpods out the window". So it builds none in the menu or during a launch either. The call to Frank follows the same rule since that day (our pick, not Scott's word).
- Dec 31, 2026: "How about if there is a second or two pause after a delivery before showing the next code.  Thinking is that it gives time for the helldiver to say their lines after delivery and gives you more time to load the next mini game and gives the player a bit of a break." So nobody calls for about two seconds after a delivery, and the next place is built then, once nothing moves. Still never while a code goes in. Jan 1, 2027, after trying it: "It stayed in this screen a long time.  More than the 2 seconds we talked about." So the two seconds are all there is, with the pod's fall in them, and a place that takes long waits for the loading animation.
- Jan 1, 2027: "It is taking a long time to load the games now", then, with a speed log: "Here is a long wait for the next code.  It was all working well before last nights changes." One place had taken 10.6 seconds in the pause between two codes. So the room for the next mini-game is only put together there when its shaders are ready, and otherwise behind the loading animation after the pick.
- **Jan 1, 2027: load as much as possible in the menu.** "That is how it was working, was that not a rule saved somewhere to follow that rule to load as much as possible during menu time.  That is why we even paused for a second or two to let the diver have time to respond AND to give time to start the load." And on Dec 29, 2026: "You know what the next code to be shown will be before it is even shown, so you could actually load the mini game even sooner couldn't you?" So a worker prepares the next mini-games in the menu, while codes go in and in the pause (`src/scene/ahead.ts`). Asked whether also during mini-games, Scott picked "Only in the menu and during codes". On Dec 31 Claude had stopped all loading at those times, because it stopped the picture, and had written that down here as if Scott had asked for it. Only what stops the picture is out: that is what Scott reported.

## Calls, codes and missions

- Dec 29, 2026: "Try not to have the same stratagem called twice in a mission." Dec 30: "I got the same strategems in the same mission when there are plenty to get all unique ones." Then, about Reinforce: "Nothing should repeat". So no exceptions: a small rack makes a short mission, and a call cut off by a restart doesn't come back.
- Dec 30, 2026: Reinforce: "Just make it the same as the others". So it is drawn by chance like the rest. A bad job or a hit never brings one up.
- Dec 31, 2026: "After i enter the code and need to select the strat, but a message over the arrow keys that says so." So on every call a message covers the arrow keys from the last arrow until the pick.
- Dec 31, 2026: "Hellbomb should be free and should start appearing from level 2 on.  After level 2 there should be a 50% chance you get one free stratagem that you have not bought yet for that mission." So the Hellbomb is never for sale, and the bonus starts on level 3 missions, one lent thing at a time (`FREE_FROM`, `BONUS` in `src/game/shop.ts`).
- Jan 1, 2027: the card of the first call, "Almo is calling", stood over the menu: "Don't put that message from almo until i man my console." So the lesson cards show only while you are at the console, not over the menu or the pause screen.

## Shop, slips and the rack

- Dec 31, 2026: the shop: "Have this screen default to have the first strategem you have not purchased be on the top row." So it opens there every time, whatever you looked at before; only after "Try it" is it where you left it.
- Jan 1, 2027: the rack of stratagems: "Make scrolling the list of stratagems have more momentum to “flick” it to get to the other end faster." So the rack has no `scroll-snap-type`, which makes an iPhone brake hard: it rolls out freely and centers a tile after it stops (`settle` in `src/ui/Rack.tsx`).
- Dec 31, 2026: practice: "I am not warning slips for playing from the codes screen am i?" It was half pay, so: "Stop that.  From the codes screen should just be trying them out". So only missions pay. A game from the Codes screen, or from "Try it" in the shop (our reading), pays and costs nothing (`payFor` in `src/game/pay.ts`).

## What the divers wear

- Dec 30, 2026: "Axeboy wants to be wearing his favorite helmet, the kodiak." So Axeboy has the CW-22 Kodiak wherever a diver has a name. Then, about the rest of the armor: "Sure match it to the whole Kodiak outfit". So Axeboy wears the whole set; the capes keep the squad's colors.
- Dec 30, 2026: "Ballgame wears this armor and helmet" (the CE-07 Demolition Specialist), and "Almo wears this" (the SR-24 Street Scout). The same way as Axeboy's: the whole set, everywhere. Outfits are in `SUITS` (`src/scene/wardrobe.ts`).
- Dec 31, 2026: "Dress unclebob up in this armor" (the RS-89 Shadow Paragon). The same way as Axeboy's: the whole set, everywhere.

## Belt-Fed Grenade Launcher and Maxigun

- Dec 30, 2026: Belt-Fed Grenade Launcher: "The grenade launcher is a bit easy. How about pulling the things already in there takes a little effort to get you a bit behind? And have some of the grenades be missing their tops so those need to be removed as well?"
- Dec 30, 2026, after trying that: "Now the belt fed grenade is to hard. Just need to tap one to remove the wrong item is enough i guess." So one tap takes out anything wrong; the missing tops stay.
- Dec 30, 2026: the same launcher: "Change the supply of grenades to not be a box of 6. It is weird to be adding a lot with just that box there not doing anything."
- Dec 30, 2026: Maxigun: "Can do the same thing for the belt fed mini gun stratagem but with bullets". So it follows what Scott said about the grenade belt too.
- Dec 30, 2026: the Maxigun's draft lines: "Get rid of the lunch line for this one". So nobody talks about lunch there; the grenade belt keeps its line, and the hot dog stays.

## Supply Pack and Portable Hellbomb

- Dec 31, 2026: "For the end of the supply backpack the asking to confirm is weird. Just adjust the time a bit so getting to the end is enough and then show the pod launching". So nothing is asked at the end of the Supply Pack's cart run. The Portable Hellbomb still has its own boxes: Scott has not been asked about those.
- Dec 30, 2026: Portable Hellbomb reuses the Supply Pack cart run: "I like it and want to reuse it a bit", then "Do portable hellbomb".
- Dec 30, 2026, after trying it: "He should not arm it before dropping it if you complete the course. Maybe is resets it but it if it going off he runs away? And it needs to be longer like the supply backpack one".

## Machine Gun, Heavy Machine Gun and Stalwart

- Dec 31, 2026: Machine Gun, Heavy Machine Gun and Stalwart: "There are long strips of ammo that you need to fold back and forth into a canister, then cut it at the right length and do the next. Maybe the strips get twisted up now and then and you just need to stop and flick it up and down to get it untwisted and continue folding?" So the Machine Gun no longer packs shapes into its pod. After trying it: "His arms and hands are pointing out when he celebrates at the end and the canisters are really big." So the cans are no wider than the crewman's shoulders (`SCALE` in `src/scene/canbench.ts`), and he celebrates with bent elbows (`rejoice`). Then: "He doesn’t need to say something on every twist.  It gets to be too much.  The first one for sure and then maybe every third one or so after that". So he speaks at twists 1, 4 and 7, and only once about pulling too hard. Then: "The timer need to be about 60% of what it is.  These are easy ones". So 24 and 20 seconds instead of 40 and 33.

## Anti-Materiel Rifle and Apex

- Dec 31, 2026: Anti-Materiel Rifle: "how about having the staff tuning the scope. You aim and shoot and it is off so you have to adjust the scope some and try again and dial it in in time." And the Apex: "Could do a similar game for this one. Except you have to wind it up each time or something." So both are on the long range, and only the Apex has a crank. After trying it: "On harder levels we should not leave the place where it shot, it makes it easy to dial it in when it is there." A shorter time ("when it hits the light or duck or something then that is like a gift for aligning") was still too long: "Just remove the bullet hole sticking around all together.  You can see it fly, that is enough." Then: "Ok leave a mark for .1 seconds.  When i didn’t play it for a while it was hard." So no bullet hole stays, but on every level a bright mark shows the spot for 0.1 seconds (`MARKS`). Then: "Now it doesn’t seem to be registering a hit.  It keeps saying it was luck." And: "You can just adjust your aim to hit the red mark without aligning the scope, thise ones should say it was lucky". So with the cross on the red a hit always counts once the wheels were turned, and with the cross beside it, it is luck. "When the guy celebrates his hands are facing out and not in": use `rejoice`, not `cheer`, for anybody seen from close by.

## Laser Cannon

- Dec 31, 2026: Laser Cannon: "how about another range alignment type one. Here you have to align the light through crystals (prisms) to get it to shoot straight. Like one of those mirror alignment puzzles in games to get the light to go from the source to the target." So crystals on a tray turn the light into the barrel (`src/game/prism.ts`).
- Jan 1, 2027: Laser Cannon, after trying it: "This works. I need to play more for tweaks maybe but it is good. Record the lines", and then: "This is great".
- Jan 1, 2027: Laser Sentry: "Us the laser cannon mini hame for the laser sentry too." So it is the same game, on the same bench. The barrel that moves and the look at the engineer are our additions. "Record the lines": all 11 are final recordings.

## Quasar Cannon

- Jan 1, 2027: "Thinking something like there is a big bright light that you need to contain into the quasar cannon?" So the light is the whole game. Gary sunbathing is our addition.
- Jan 1, 2027, after trying the first version (circles drawn around the light with a finger): "I do not understand this at all.  It all looks good, but don't get why i am circling the light and the crewman is not doing anything". So what the finger does has to be something that somebody in the room is doing, and it has to be plain why. Now the crewman pulls the light into a funnel on the cannon with a beam. The funnel and the fights are our additions.
- Jan 1, 2027, after trying that one: "Almost there 3 would be enough though i think". So three gulps on every difficulty (it was four, and five on Veteran), with the clock shortened to match.
- Jan 1, 2027: "Record the lines": all 18 are final recordings, so keep their words.

## Jump Pack

- Jan 1, 2027: "Trying to think about the jump pack still. It is like it was suppose to be a jet pack, but they screwed something up and it only has enough power to do jumps now. But why? How?" Of three ideas: "Try the first". That one was: you are the screw-up. It is a real jet pack on its final test, it is glorious, a part falls off and each tap gives a shorter burst, and by the end the crewman can only hop from crate to crate to the pod, where the engineer crosses out "JET" and writes "JUMP". "It's not broken. It's a new product!"
- Our additions: the parts are marked IMPORTANT and ALSO IMPORTANT, the floor under the hops is Gary's fresh paint, and whoever falls in gets bluer each time. The Hover Pack is another game, and has to feel different: slow and steady, where this one is fast and short.
- Jan 1, 2027, after it was live: "Record the lines". All 16 are final recordings since then.

## De-Escalator

- Jan 2, 2027: "For this one i feel like it has to take place in a room with peace signs and rainbows like a 1970s peace march. And they are taking the explosives (death) out and putting in stun (peace) in the grenades in a peaceful circle of sitting on pillows." So five of the crew sit on pillows around a low table under a peace sign and a rainbow, pull the red DEATH out of six grenades and push the blue PEACE in (`src/game/hush.ts`).
- Our additions: it only works while the circle breathes out, each finished grenade lights one color of the rainbow, somebody is allergic to the daisies, the ship's guns go off in between, and at the end the grenades are tried on the whole circle.

## Commando

- Jan 1, 2027: "This one is just pure silly. For the commando. Scene is in the gym. They have posters around of arnold. They are pumping up. So you just need to do simple up and down timing game with crew members doing curls and tricep pull downs trying to get their arms bigger and then they pose with the commando to duplicate this scene and general brasch comes in and yells asking where all the commando stratagems went?!?!", with a still from an 80s action film. The hero on the posters is the ship's own, drawn from our own model, because the repository and the game are public: nobody real, and nothing from the picture is in here. The pose, the launcher on the right shoulder, the paint on the face, the vest and the watch follow the picture. The weights that are all Commandos, the chin, the knees and the launcher behind the back are our additions.

## Railgun

- Jan 1, 2027: "Railgun.  What if you need to like pull the rails back to lock them into place on their “springs”?  I don’t even know how a railgun works. :)." So two rails go down onto two big springs, catch by catch (`src/game/latch.ts`), and a crew member says that line himself. The catches that move, the rail that hits his forehead, the book that only says "magnets" and the test shot are our additions.
- Jan 1, 2027, after the first version: "His hands are weird and not on the handles". So he holds both handles, fingers over the front, and goes down with them. A hand only leaves its handle when its rail gets away, and both do at the shot.
- Jan 1, 2027, with a picture of him after the shot: "Hands are the wrong way.  And it could go one more set of clicks i think to get even further down." So his palms are on his face, and each rail has five catches (four on Recruit) and goes 52 cm down instead of 42. The time grew with it: 39 s, Veteran 32 s.
- Jan 1, 2027, after that: "Can go one more set of locks i think". Now six catches for each rail (five on Recruit), 58 cm, and it ends lower: 46 s, Veteran 38 s.
- Jan 1, 2027: "And record the lines". All 18 are final recordings.

## Rocket Sentry

- Jan 1, 2027: Rocket Sentry: "Ideas for the rocket sentry?  I always loved how it reloads itself after it fires a tray of rounds.  So somehow working in those trays would be nice.  Also the blowback when these fire adds for good comedy." Of three ideas Scott picked the first, "Mind the back": "I think 1 works". In it somebody runs trays in behind the sentry and gets out before it fires, the safe spot keeps moving, and the blowback sends them into the lockers, a bit more singed each time. The lunch tray and UncleBob's milk were offered with it. The celebration at the end is our addition.

## Autocannon Sentry

- Jan 1, 2027: Autocannon Sentry: "since it has a long muzzle it is spinning out of control and you need to get to the off switch by ducking under the muzzle as it spins?" So one finger ducks, and nothing else. The three switches, the plug and the ride on the barrel are our additions.

## Hover Pack

- January 2, 2027: "How about they are using the hover packs to wash the inside of the windows in the hanger bay and then someone yells that they need one to send down to the planet."

## Spear and W.A.S.P.

- Dec 31, 2026: Spear and W.A.S.P.: "For these lock on ones there should be something about tuning the lock on process. Like you need to move the circle to a group of targets and friendlys and then touch to put the triangle on only the enemies to teach it what it should lock onto." So both share one game, `src/game/seek.ts`. Then: "Are there bots in cardboard boxes of helldivers?  Or a hulk with a mech disguise?" So there are both.

## Speargun

- Dec 31, 2026: Speargun: "For the spear gun we need to get gas on all the spears. So they need to stick them into the backside of stinky and then into the case?" So every spear goes into Stinky first, and only then into the case. After trying it: "The kick is fine, but needs animation for it.  And the spear floats outside his hands at times." So the kick stays, with a leg that does it, and his hands are on the spear whenever he has it. The exam line is Scott's own. Then: "The guy is always running and looks like he has one arm", and "Is stinky suppose to turn his head to look?" So he stands still unless the spear goes somewhere, with an arm on either side of it, and Stinky looks over his own back.

## Sterilizer

- Dec 31, 2026: Sterilizer: "How about reusing stinky to fill up canisters for the sterilizer? I love that sticky mini game." So it is Stinky's room again, with four canisters. Then, after trying it: "I think the canisters should fill a bit quicker since they are smaller". So each takes a fifth less gas than at first (`CANISTERS` in `src/game/config.ts`).

## Cremator

- Dec 31, 2026: Cremator: "could we do something with having to load the fuel up in the backpack. You need to get it done before general brasch shows up smoking his cigar." So its tanks are filled by hand, and he walks in with a lit cigar at the end, every time.
- Dec 31, 2026, after trying it: "The tanks seem pretty big. They are worn as backpacks after all." So they are as big as something on a back, on a bench (`K` in `src/scene/pumproom.ts`). General Brasch's lines are the ones Scott picked and worded that day: "this is cigaring", "carried the fuel in our pockets", "Just how I like my Liber-tea". Nothing about him quitting. Since January 1, 2027 he also tells one of Scott's stories while he walks down the hallway (see Flame Sentry).

## Flame Sentry

- January 1, 2027: "Want to do something with lighting general brasch's cigar with the flame sentry." How it plays is Claude's choice.
- January 1, 2027, after trying it: "Save his story for when he is moving his cigar around so there is a reason for him being animated." And about the light on the cigar: "Don't have it go back down. Just have it keep lighting." So the ring only ever fills up, and he is calm while the cigar is between his teeth. At the end somebody says "Sorry, General, we need the sentry to manage some democracy", Scott's words. Scott also wrote the five stories he tells (`brasch-story` in lines.ts). About the Cremator: "Maybe these are good for the cremator one too. He can be telling the tales as he walks down the hall? Lets put them here first and see." Then, after hearing them: "This works record the lines". Then: "Have the general say his first line as soon as possible i am already half lit before he says it right now." So he speaks first, the moment the room opens, and the ship's computer says nothing there. All lines are final recordings, and he tells the same stories on his way down the Cremator's hallway.

## Breaching Hammer

- Dec 31, 2026: Breaching Hammer: "testing it with something like this carnival game. Where you have to press fast to charge up and then time your swing. But you never can actually ring the bell. Then a guy brings out a barrell fullnof the charges and you put one on and the game shoots the thing right through the bell. So you pack the charges and hammer into a pod and send it down." So no swing by hand ever rings it, however good (`TOPS` in `src/game/bell.ts`). After trying it: "Pretty good.  Why is there a carnival game on the ship?  There is a joke to be had there." So officially it is the weapons lab and not a carnival: they ordered a lab and were sent this. Then: "When it goes through the ceiling how about water comes flowing down because he was sitting on the toilet up there." So it was somebody's toilet, and the seat comes down as well. The barrel line is worded by Scott: "Hey! There was a whole barrel of these in the back!", and then: "Record them". So all its lines are final.

## Ballistic Shield and Directional Shield

- January 1, 2027: "For the directional shield and ballistic shield you could have a guy with the shield in the center of some sentries and he has to point at the sentry that is about to shoot to test the shield against each type of sentry. The final sentry is the rocket one though and that just blows him away and they back the shield and send it down". Read as "pack the shield". After trying it: "These work record the lines": all 19 are final recordings, so keep their words.

## One True Flag

- Dec 31, 2026: One True Flag: "I thought i was moving the fabric but it was moving for me.   I should have to move it side to side". And: "Add a salute button at the end like when we salute the helldivers on their return." So the flag hangs there until it is saluted. After trying that: "It is too sensative". "It is still moving the material for me." "We want it to be off so it is funny but is is more frustrating than anything right now". So the machine only pulls straight ahead, a slide of the thumb does not do too much (`TURNS` in `src/ui/SewView.tsx`), and bad sewing makes a crooked flag, not a lost game. Then: "I just played it twice in a row and got the same red lines." So the sleeve has another kind of line than in the game before (`HANDS` in `src/game/sew.ts`). Then, about stitches straight across the globe: "I liked it better when the stiches went the whole way around the circle instead randomly through the middle.  That makes no sense.  How about you have to sew on the big star in the middle and then in between the yellow lines." So every other piece is sewn along its own shape. Then: "Try it without the auto turning, i want to try it in full Control". So the thumb does all of the turning, corners too, and nothing else ever moves or turns the cloth. Then: "It is pretty good.  The star is impossible to do, but that might be the point". So the star stays hard, but the machine waits at its points for the turn.

## The drone race

- Dec 31, 2026: the drone race: "For the drone racing, it is confusing me to see the circles through the walls.  I end up running i to the walls." So nothing to fly to is ever drawn through a wall, and green arrows on the wall point to the way past it.
- Dec 31, 2026: the drone race again: "For drone race the controls need to be more sensitive.  I have to move my thumb to much to get it to move quickly." So a short slide of the thumb goes from one side of a room to the other, and the drone follows at once. After trying it: "Much better.  Try a TAD less sensitive, i mean a tiny bit." So `THUMB` went from 0.03 to 0.027: change it only in small steps.
- Dec 31, 2026, after more races: "the first wall leaves way to little space to make it through.  Make sure there is plenty of room to get around things.  Also a circle appeared in a spot i could not get to." So every gap is at least two meters for the middle of the drone, or most of a small room, and a hoop behind a wall is in line with the gap.

## Grenadier Battlement

- Dec 31, 2026: Grenadier Battlement: "For the grenade wall it is a bit to hard to close.  It gets frustrating", then: "Just a bit". So the spring waits for the next swipe and gives way slowly (`LIFTS`, `GIVES` in `src/game/fold.ts`), and short swipes get it in. It is as stiff as before. After trying that: "Better, you can have it pop open a bit more now.  And slow the grenade Loading a tad." So a wing also jerks open by surprise while the belt runs (`jerks`, `sudden` in `FOLD`), for one panel only, and the belt is about a tenth slower.

## Gas Mortar Sentry

- Dec 30, 2026: Gas Mortar Sentry: "Oh there is a gas mortar too. Add that one". The same catching game as the other two mortars.
- Dec 30, 2026, after trying it: "they stay dizzy too long. You can never recover from dropping one shell". So one dropped shell must not lead to the next.

## Orbital EMS Strike

- Dec 30, 2026: "The orbital ems strike is to hard. Shorten how long you need to match the waves for." So a wave settles once it fits, and there is one less of them on every level. Jan 1, 2027: "Orbital ems strike is a tad to easy now.  Just a tad". Then, after a small step: "It seems even easier now." So a wave that fits keeps swaying a little (`CALM` in `src/game/ems.ts`) and has to lie closer, on every level (`EMS` in `src/game/config.ts`); it never slips away by itself, and the number of waves stays.

## Orbital Airburst

- Dec 31, 2026: Orbital Airburst: "the last set of arrows stop right after passing the hit spot.  They should continue off the screen like the others". So every arrow nobody hits falls on until it is off the screen (`arrowAt` in `src/ui/beats.tsx`), and none comes in once the strike is over.

## Eagle Strafing Run

- Jan 1, 2027: Eagle Strafing Run: "Make eagle strafing run turn less sensative when firing." So the stick turns her half as much once the gun goes, and she stops when the thumb does (`STEADY`, `PROMPT` in `src/game/strafe.ts`), and the kick is a fifth softer. After trying it: "A TAD bit tighter when firing". We took that the wrong way at first: "Tighter meant less movement". So `STEADY` went from 0.5 to 0.45 and the kick down another tenth. Change both only in small steps.

## Resupply

- Dec 31, 2026: Resupply: "make sure you have to tap the circles to close the latches. Right now it seems like the first one is anywhere on the screen." So a tap counts only on a circle, with a little room around it for a thumb.
- Dec 31, 2026: Resupply: "When doing the resupply and things fall on the floor, why would i touch them?" Then: "Drop the tapping". So what falls out stays on the floor as the joke, and nobody is asked to touch it.

## Extraction

- Dec 29, 2026: Frank doesn't knit. He admires the view from space, and says: "Divers get 2.4 seconds to admire the view. I get all I want."
- Dec 31, 2026: a new extraction, with Frank pumping oil first, was tried twice and is out of the game: "That oil extraction is not working at all. Need to scrap that idea and try some other options." So don't bring the pumping back. After the first try: "I had no idea what i was suppose to be doing." So a mini-game says its one job on the screen. The missions keep the flight with the to-do list until Scott picks something else.

## The new extraction, with SEAF troopers

- Dec 31, 2026: the new extraction: "General Brasch says things like "No pelican leaves my hanger bay without democracy in it!" So Frank has to wait to get a load of Seaf troopers on board, then fly down to drop them off at their spots and then head over to pick our divers up." "This should be more dramatic flying down, avoiding mountains anti air fire, etc. hovering over the ground to let the seaf troopers jump out", "It is a mini game that happens a lot so it needs to be exciting", and "I like the idea that you need to get the troopers onto the pelican too inside the hanger bay." The jokes: the divers offer samples as a bribe, and don't know that he makes other stops or that the samples are why anyone comes. It is `ferry` in the code, and only on the Codes screen until Scott likes it. After trying it: "Not bad", but "going in a straight line was boring. And should be, drop off the first six, head back up high in the sky and then come back down for the second set. Then go back up and come back down for the divers." So it goes up over the clouds between all stops and the valley winds. The guns are the wiki's anti-air emplacements, one diver holds up a sample container and one the Automaton data ("It should be uncle bob if he is in the party"), and the Pelican's door closes before it leaves. "Don’t worry anout graphics yet.  Lets get gameplay down". Then: "A bit better.  Controls are too sensitive for one thing.  I think it might fly a tad to fast as well". So the thumb goes half as far again for the same move (`SHORT` in `src/ui/FerryView.tsx`), and it flies at 54 m/s instead of 64. Then: "Remove the rocks you have to fly under or over.  They are to hard.  And have the camera be a bit further back so the pelican is a bit smaller on the screen ao there is more room to move it around.  And the stages need to be longer.  And do not have anything shoot at it while it is pulling back above the clouds.  This just isn’t fun yet, but right idea.  Also needs something with the seaf selection.  Like you have to pick the 12 soldiers versus the crewman or something". So no arches, 13 seconds of valley per stage, nobody shoots on the way up, and twelve soldiers among twenty people. The one line of General Brasch at the start is Scott's own. The gunships to shoot down are our addition. Then: "Getting better.  Add a fire button to shoot the gun.  It is an auto cannon that shoots slow powerful round not a machine gun on the pelican.  The circles are too big.  They could start big but should get smaller as the shot gets closer to the ship.  And it is still flying a bit to fast." So nothing fires by itself (`CANNON` in `src/game/ferry.ts`), a circle shrinks as the shell comes near, and it flies at 44 m/s. Then: "Have the circles get much smaller.  They are still distracting." So a circle goes from 2.8 to 0.7 meters, a thin line with nothing inside and no flicker (`RING` in `src/scene/ferry.ts`). Then, about troopers who fell out at a hit: "That is weird.  Just have it hit our shields and knock us back a bit to slow us down.  The pelican is known to be invincible." So it is never shot down, and nobody falls out. Then: "Few less rock towers to get in the way.  Have fire button on either side of screen.  Have anti air closer to the middle so i can shoot them.  Have drop off circles be a bit smaller so i need to hover on them bit have controls there be less sensitive." And: "allow it to shoot a bit quicker between shots". So about 11 rocks a flight instead of 17, guns within 13 meters of the middle that stop shooting when they are hit, and a round every 0.4 seconds. Then: "I should be able to shoot the ships anywhere, including their side engines". So a round counts wherever it touches a gunship. And: "fewer stone pillars still", "And more trees on the ground". So about 6 rocks a flight, 8 along the sides, and woods on the valley floor of every planet, low enough to fly over. Then: "The voice lines are repeating themselves way to much.  The love shields one happens everytime he gets hit.  Have them only play once.  Have even less stone pillars.  The shoot it works more than the avoiding." So no line comes twice on a flight, a hit gets one remark (`once` in `src/ui/voice.ts`), there are about 2 rocks a flight, and more gunships instead. Then: "Reduce the sound of the engines when flying quite a bit". So they have less than a third of their usual volume there (`ENGINES` in `src/ui/FerryView.tsx`). And: "Don’t have the impact of being hit be so punishing". So a hit keeps at least 60% of the speed, pushes half as far, and then nothing counts for 1.7 seconds. Then: "I realized the targetting retical should always be there and that is what you are actually moving and the ship follows.  That is the feel that is off." So the thumb moves the sight and nothing else ever does, and the Pelican flies after it (`trail` in `src/game/ferry.ts`). "The pelican landing gear needs to go up and down": it folds away after every start and comes down before every stop (`gear` in `src/scene/ferry.ts`). "Make sure there is an extraction pad that he lands on when picking them up", with a picture from the game: round and grey, a yellow line near the edge (`buildPad`). And "I think the lines from general brasch can be recorded as well", so those eight are final; everybody else's are still drafts. And: "make a pass at  upgrading the graphics to start getting a feel of this", so each planet has its own air, a river, and shadows under its trees, and the gunships are after the wiki's picture. This is a first pass. Then, about the lines on the radio: "Instead of all of them being a part of each section just have 2 of them be a part of each section of conversation." So each section belongs to two divers (`speaker` in `src/ui/voice.ts`). And: "Remove 15, 19, 26, and all the bribe ones". So nobody offers Frank a bribe anymore. After more cuts 27 lines are left: no remark about a gunship shot down, none from a crewman who jumps, and the divers no longer hear the troopers or say that he came just for them. Then: "When i shoot it should go to the reticle.  It is not feeling that way.  I know we have changed this game so many times it might be better to step back and redo it as a shooter from the core?" and "And maybe fly even slower". So it is a shooter now: the sight is a place on the screen that only the thumb moves, whatever is under it when a round is fired gets hit (`aimed` in `src/game/ferry.ts`), gunships come in groups that stay in front, no pillar is in the way, and it flies at 32 m/s. The bot dropship that takes several rounds, in the second and third valley, is our addition. This goes before what is said about `trail`, rocks and speed above.
- Jan 1, 2027, after playing it as a shooter: "Better and better.  The enemie ships need to look better and explode better and the shot sound and explosions need to be better.  Quiet the shooting some so it is not annoying." So the shot stays a soft thump, well below the explosions.
