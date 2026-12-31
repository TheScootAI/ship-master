# Ship Master

A phone game in the browser. You run the bridge console of a destroyer in orbit and answer calls from the divers below.

**Before any work on this game, even one line or a quick question, open the `great-game-v2` skill and follow it.** If it isn't available in this session, say so before you start.

## Rules that get missed

- **New or changed spoken lines start as free drafts:** `python3 tools/draft-voices.py`. This holds for a single line too, and when the old line was a final recording: delete the old clip first, because the tool skips lines that have one. ElevenLabs only when Scott says the words are final. `src/voices/drafts.txt` lists the drafts; tell him which lines are on it.
- **Free or rough first** for music, sounds, pictures and models too. Say the cost before anything paid.
- **What Scott reports by feel is a real bug.** Reproduce it, fix it, then ask him to try it.
- **A check without a graphics chip says nothing about speed on a phone.** Don't guess in either direction. List what you couldn't check.
- **A phone starts the game over when the page takes too much memory.** Nothing may pile up over a visit: see `at` and `pullDown` in `src/scene/stage.ts`, and the README.
- **Merging to `main` publishes the game.** The workflow runs `npm test` and the build, but not the browser test, so run that yourself first.
- **Nothing may stop the picture in a mini-game.** Never build there, and never show or hide a light: set its strength to zero. `node tests/late.mjs <id>` checks it.
- **A new place must stay light.** Parts that never move become one mesh (`fuse`, `assemble`), nothing is marked `DynamicDrawUsage`, and it is built only when needed. Count with `node tests/frame.mjs <id>`: fewer than 200 draws. The README says why under "What keeps it quick".

## Scott's decisions

Add each new one here, in his words, with the date. Never undo one without asking.

- Dec 29, 2026: Frank doesn't knit. He admires the view from space, and says: "Divers get 2.4 seconds to admire the view. I get all I want."
- Dec 29, 2026: New voice lines use the free voice first, not ElevenLabs.
- Dec 30, 2026: Belt-Fed Grenade Launcher: "The grenade launcher is a bit easy. How about pulling the things already in there takes a little effort to get you a bit behind? And have some of the grenades be missing their tops so those need to be removed as well?"
- Dec 30, 2026, after trying that: "Now the belt fed grenade is to hard. Just need to tap one to remove the wrong item is enough i guess." So one tap takes out anything wrong; the missing tops stay.
- Dec 30, 2026: the same launcher: "Change the supply of grenades to not be a box of 6. It is weird to be adding a lot with just that box there not doing anything."
- Dec 30, 2026: Portable Hellbomb reuses the Supply Pack cart run: "I like it and want to reuse it a bit", then "Do portable hellbomb".
- Dec 30, 2026, after trying it: "He should not arm it before dropping it if you complete the course. Maybe is resets it but it if it going off he runs away? And it needs to be longer like the supply backpack one".
- Dec 30, 2026: Maxigun: "Can do the same thing for the belt fed mini gun stratagem but with bullets". So it follows what Scott said about the grenade belt too.
- Dec 30, 2026: the Maxigun's draft lines: "Get rid of the lunch line for this one". So nobody talks about lunch there; the grenade belt keeps its line, and the hot dog stays.
- Dec 30, 2026: Gas Mortar Sentry: "Oh there is a gas mortar too. Add that one". The same catching game as the other two mortars.
- Dec 30, 2026, after trying it: "they stay dizzy too long. You can never recover from dropping one shell". So one dropped shell must not lead to the next.
- Dec 30, 2026: "Review the stratagem icons some look made up." So every stratagem icon is the Helldivers Wiki's own file, never our drawing.
- Dec 29, 2026: "Try not to have the same stratagem called twice in a mission." Dec 30: "I got the same strategems in the same mission when there are plenty to get all unique ones." Then, about Reinforce: "Nothing should repeat". So no exceptions: a small rack makes a short mission, and a call cut off by a restart doesn't come back.
- Dec 30, 2026: Reinforce: "Just make it the same as the others". So it is drawn by chance like the rest. A bad job or a hit never brings one up.
- Dec 30, 2026: "We should check to see if there is a newer version and prompt the user to update. Like we do in swarmfall. Maybe before any mission start". So every mission start looks first, and the only button is Update now.
- Dec 30, 2026: "Then do a full code review to increase performance and make sure all docs and skills are up to date." And: "feel free to improve the graphics quality anywhere you see fit." Better graphics may not bring back restarts or long loading.
- Dec 30, 2026: "The orbital ems strike is to hard. Shorten how long you need to match the waves for." So a wave settles once it fits, and there is one less of them on every level.
- Dec 30, 2026: "Axeboy wants to be wearing his favorite helmet, the kodiak." So Axeboy has the CW-22 Kodiak wherever a diver has a name. Then, about the rest of the armor: "Sure match it to the whole Kodiak outfit". So Axeboy wears the whole set; the capes keep the squad's colors.
- Dec 30, 2026: "Ballgame wears this armor and helmet" (the CE-07 Demolition Specialist), and "Almo wears this" (the SR-24 Street Scout). The same way as Axeboy's: the whole set, everywhere. Outfits are in `SUITS` (`src/scene/wardrobe.ts`).
- Dec 30, 2026: the polished floors: "The light reflections look great on the floor but they are wavy when you are moving." So the reflections stay, and they must hold still while the camera moves: check them frame by frame, not in a still.
- Dec 31, 2026: "If the phone goes to landscape just pause and tell the user to rotate to portrait". So a phone never shows the game in landscape.
- Dec 31, 2026: "It has been getting very choppy at the end of a few mini games (eagle airstike as an example) before it returns to the console. Would rather have a loading screen than that if we have to". So no room is built while a mini-game is on the page, its result included.
- Dec 31, 2026: "For the end of the supply backpack the asking to confirm is weird. Just adjust the time a bit so getting to the end is enough and then show the pod launching". So nothing is asked at the end of the Supply Pack's cart run. The Portable Hellbomb still has its own boxes: Scott has not been asked about those.
- Dec 31, 2026: "Having a lot of slow down issues", and then: "It was when putting in codes". So nothing is built while there is a code to put in, the extraction code included: the loading animation after the right pick waits for it instead. Then: "It was slow when launching the hellpods out the window". So nothing is built in the menu or during a launch either, only behind the loading animation. The call to Frank follows the same rule since that day (our pick, not Scott's word).
- Dec 31, 2026: "How about if there is a second or two pause after a delivery before showing the next code.  Thinking is that it gives time for the helldiver to say their lines after delivery and gives you more time to load the next mini game and gives the player a bit of a break." So nobody calls for about two seconds after a delivery, and the next place is built then, once nothing moves. Still never while a code goes in.
- Dec 31, 2026: a new extraction, with Frank pumping oil first, was tried twice and is out of the game: "That oil extraction is not working at all. Need to scrap that idea and try some other options." So don't bring the pumping back. After the first try: "I had no idea what i was suppose to be doing." So a mini-game says its one job on the screen. The missions keep the flight with the to-do list until Scott picks something else.
- Dec 31, 2026: "After i enter the code and need to select the strat, but a message over the arrow keys that says so." So on every call a message covers the arrow keys from the last arrow until the pick.
- Dec 31, 2026: Resupply: "make sure you have to tap the circles to close the latches. Right now it seems like the first one is anywhere on the screen." So a tap counts only on a circle, with a little room around it for a thumb.
- Dec 31, 2026: "I just realized that we are not using the full length of a phone screen?" So from the Home Screen the game fills the iPhone from edge to edge, behind the clock too (README: "one status bar shorter").
- Dec 31, 2026: "Hellbomb should be free and should start appearing from level 2 on.  After level 2 there should be a 50% chance you get one free stratagem that you have not bought yet for that mission." So the Hellbomb is never for sale, and the bonus starts on level 3 missions, one lent thing at a time (`FREE_FROM`, `BONUS` in `src/game/shop.ts`).
- Dec 31, 2026: Anti-Materiel Rifle: "how about having the staff tuning the scope. You aim and shoot and it is off so you have to adjust the scope some and try again and dial it in in time." And the Apex: "Could do a similar game for this one. Except you have to wind it up each time or something." So both are on the long range, and only the Apex has a crank. After trying it: "On harder levels we should not leave the place where it shot, it makes it easy to dial it in when it is there." A shorter time ("when it hits the light or duck or something then that is like a gift for aligning") was still too long: "Just remove the bullet hole sticking around all together.  You can see it fly, that is enough." So no level shows a bullet hole, and only a broken prop marks the spot. Then: "Now it doesn’t seem to be registering a hit.  It keeps saying it was luck." And: "You can just adjust your aim to hit the red mark without aligning the scope, thise ones should say it was lucky". So with the cross on the red a hit always counts once the wheels were turned, and with the cross beside it, it is luck. "When the guy celebrates his hands are facing out and not in": use `rejoice`, not `cheer`, for anybody seen from close by.
- Dec 31, 2026: Speargun: "For the spear gun we need to get gas on all the spears. So they need to stick them into the backside of stinky and then into the case?" So every spear goes into Stinky first, and only then into the case. After trying it: "The kick is fine, but needs animation for it.  And the spear floats outside his hands at times." So the kick stays, with a leg that does it, and his hands are on the spear whenever he has it. The exam line is Scott's own. Then: "The guy is always running and looks like he has one arm", and "Is stinky suppose to turn his head to look?" So he stands still unless the spear goes somewhere, with an arm on either side of it, and Stinky looks over his own back.
- Dec 31, 2026: Cremator: "could we do something with having to load the fuel up in the backpack. You need to get it done before general brasch shows up smoking his cigar." So its tanks are filled by hand, and he walks in with a lit cigar at the end, every time.
- Dec 31, 2026, after trying it: "The tanks seem pretty big. They are worn as backpacks after all." So they are as big as something on a back, on a bench (`K` in `src/scene/pumproom.ts`). General Brasch's lines are the ones Scott picked and worded that day: "this is cigaring", "carried the fuel in our pockets", "Just how I like my Liber-tea". Nothing about him quitting.
- Dec 31, 2026: Sterilizer: "How about reusing stinky to fill up canisters for the sterilizer? I love that sticky mini game." So it is Stinky's room again, with four canisters. Then, after trying it: "I think the canisters should fill a bit quicker since they are smaller". So each takes a fifth less gas than at first (`CANISTERS` in `src/game/config.ts`).
- Dec 31, 2026: the drone race: "For the drone racing, it is confusing me to see the circles through the walls.  I end up running i to the walls." So nothing to fly to is ever drawn through a wall, and green arrows on the wall point to the way past it.
- Dec 31, 2026: Machine Gun, Heavy Machine Gun and Stalwart: "There are long strips of ammo that you need to fold back and forth into a canister, then cut it at the right length and do the next. Maybe the strips get twisted up now and then and you just need to stop and flick it up and down to get it untwisted and continue folding?" So the Machine Gun no longer packs shapes into its pod. After trying it: "His arms and hands are pointing out when he celebrates at the end and the canisters are really big." So the cans are no wider than the crewman's shoulders (`SCALE` in `src/scene/canbench.ts`), and he celebrates with bent elbows (`rejoice`). Then: "He doesn’t need to say something on every twist.  It gets to be too much.  The first one for sure and then maybe every third one or so after that". So he speaks at twists 1, 4 and 7, and only once about pulling too hard. Then: "The timer need to be about 60% of what it is.  These are easy ones". So 24 and 20 seconds instead of 40 and 33.
- Dec 31, 2026: Grenadier Battlement: "For the grenade wall it is a bit to hard to close.  It gets frustrating", then: "Just a bit". So the spring waits for the next swipe and gives way slowly (`LIFTS`, `GIVES` in `src/game/fold.ts`), and short swipes get it in. It is as stiff as before. After trying that: "Better, you can have it pop open a bit more now.  And slow the grenade Loading a tad." So a wing also jerks open by surprise while the belt runs (`jerks`, `sudden` in `FOLD`), for one panel only, and the belt is about a tenth slower.
- Dec 31, 2026: the drone race again: "For drone race the controls need to be more sensitive.  I have to move my thumb to much to get it to move quickly." So a short slide of the thumb goes from one side of a room to the other, and the drone follows at once. After trying it: "Much better.  Try a TAD less sensitive, i mean a tiny bit." So `THUMB` went from 0.03 to 0.027: change it only in small steps.
- Dec 31, 2026, after more races: "the first wall leaves way to little space to make it through.  Make sure there is plenty of room to get around things.  Also a circle appeared in a spot i could not get to." So every gap is at least two meters for the middle of the drone, or most of a small room, and a hoop behind a wall is in line with the gap.
- Dec 31, 2026: Resupply: "When doing the resupply and things fall on the floor, why would i touch them?" Then: "Drop the tapping". So what falls out stays on the floor as the joke, and nobody is asked to touch it.
- Dec 31, 2026: "Dress unclebob up in this armor" (the RS-89 Shadow Paragon). The same way as Axeboy's: the whole set, everywhere.
- Dec 31, 2026: One True Flag: "I thought i was moving the fabric but it was moving for me.   I should have to move it side to side". And: "Add a salute button at the end like when we salute the helldivers on their return." So the flag hangs there until it is saluted. After trying that: "It is too sensative". "It is still moving the material for me." "We want it to be off so it is funny but is is more frustrating than anything right now". So the machine only pulls straight ahead: nothing but the thumb moves the cloth sideways, and nothing turns it while it is sewn. The chalk line winds instead. The cloth goes 60% as far as the thumb (`GRIP`), and bad sewing makes a crooked flag, not a lost game.
- Dec 31, 2026: the new extraction: "General Brasch says things like "No pelican leaves my hanger bay without democracy in it!" So Frank has to wait to get a load of Seaf troopers on board, then fly down to drop them off at their spots and then head over to pick our divers up." "This should be more dramatic flying down, avoiding mountains anti air fire, etc. hovering over the ground to let the seaf troopers jump out", "It is a mini game that happens a lot so it needs to be exciting", and "I like the idea that you need to get the troopers onto the pelican too inside the hanger bay." The jokes: the divers offer samples as a bribe, and don't know that he makes other stops or that the samples are why anyone comes. It is `ferry` in the code, and only on the Codes screen until Scott likes it.

## Commands

```
npm install
npm run dev                              # play it locally
npm test                                 # game rules and every code
npm run build                            # dist/index.html, with the voices beside it
npm run test:browser                     # plays the build in Chrome with real touches
node tests/frame.mjs                     # what one frame of each mini-game costs (needs npm run dev -- --port 4602)
node tests/flicker.mjs film <id>         # does anything flash for one frame (needs the same server)
node tests/memory.mjs                    # how much memory a visit takes: run it after adding a place
node tests/late.mjs <id>                 # what gets its shaders too late (needs the same server)
node tests/ending.mjs <id>               # how smooth the end of a mini-game is, in the built page
node tests/codes.mjs                     # how smooth it is to put in a code, in the built page
node tests/launch.mjs                    # how smooth the launch of the next squad is, in the built page
node tests/look.mjs                      # pictures of chosen moments (options at the top of the file)
python3 tools/draft-voices.py --list     # which lines are still drafts
```

## Where things are

Rules in `src/game`, screens in `src/ui`, 3D in `src/scene`, spoken lines in `src/ui/lines.ts`, clips in `src/voices`. The README explains every mini-game and names its files: search it for the one you are changing, and update it when the game changes.

Keep this file to about a page. It is read at the start of every session.
