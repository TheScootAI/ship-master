# Ship Master

You run the bridge console of a destroyer in orbit. Divers call from the surface in arrow codes. Pick the matching payload from the rack (entering the code reveals which one it is), and (in later steps) ready it, aim it and launch it.

So far: codes, the launch rack, supply pods, and mini-games for the red strikes. The orbital ones are played on a crew monitor with a thermal view of the ground; Eagle runs are flown in daylight. Tap a stratagem on the Codes screen to play its mini-game on its own; a shift that is on waits for you.

Every level shows one call at a time. Recruit has no time limits in the mini-games and lights the right tile once a code is entered, Standard has time limits, and Veteran has shorter ones. In `src/game/config.ts`, `seconds: Infinity` means no limit: nothing ends because of the time, no clock is shown, and the score gets a fixed share (`UNTIMED`) of its points for time to spare. What is timing by its nature stays: the beat of the Airburst and the Gatling, the drifting sight, the 500kg's fuse, the rolling cart. The barrages count shells instead of seconds (ten for the 380, more for the 120 and the napalm), and the sentry's plates stay up until their bots are shot. `tests/levels.test.ts` checks all of this; a new mini-game belongs in its lists. Under it is a nudge to add the game to the Home Screen (`src/boot/home.js`), with the steps for the browser it is open in. It stays away once the game runs from there.

The page is one big file, so a loading screen comes up first (`src/boot/early.js`, pasted into the page by `vite.config.ts`) and the game follows in pieces that move its bar. When the 3D is built and the music unpacked, the button says "FTL to" one of the Automaton planets in `src/data/planets.json`, and the jump ends on the bridge. There the squad waits in its pods, and the launch button sits where the codes will be. It plays the drop (`src/scene/drop.ts`: your ship, the way through the sky, the landing, in the colors of the planet, with `src/ui/DropView.tsx` over it), and then the menu comes up. A tap skips the drop, and people who asked for less motion do not get it. The names, sectors and biomes are from the Helldivers Wiki's planet list. Each biome has its own colors outside the windows (`LOOKS` in `src/scene/planet.ts`). Add `?planet=Mox` to the address to choose one. The march (`src/music`) plays on the menu only.

A phone gives a page only so much memory, and starts it over when it takes more. So only the place on the screen keeps its full-size pictures (`show` in `src/scene/stage.ts`, about 100 MB; a dozen places at once were more than 1000), and a place is built when you first go there, behind a loading animation (`missing` and `warmUp`), while the clock of its mini-game waits. A new place needs its view made with `shoot`, `bloom` and `film`, and a line in `missing`. If the page does start over within half an hour, the shift goes on from before the call you were on (`keepShift` in `src/ui/App.tsx`).

Blue stratagems send a pod, and it has to be loaded first: turn each part and drop it into the cut-out of its own shape before the hatch closes. The Machine Gun goes with its ammo boxes and belt, and the EAT-17 is two launchers and spare rockets. Harder levels pack more, and only Recruit has no time limit. Whatever is not in stays behind.

Backpacks take longer, as they do in Helldivers 2: the Supply Pack comes from storage on a hand cart. Steer it through the hall without tipping the pile, and then answer every "are you sure?" box at the pod.

The Eagle 500kg Bomb is one very large bomb that goes off a moment after it lands. Dive in and drop it like the Airstrike, then swipe to pull up and hit the burners before the shock wave catches Eagle-1.

Three more Eagles share her jet and the daylight, and each asks for something else (`src/game/cluster.ts`, `smoke.ts`, `gas.ts`, all on top of `EagleRun`). The Cluster Bomb is a column on the march: hold the button to pour, follow the bends, and let go over the blue ring where the squad stands. The Smoke Strike hurts nobody: lay a wall of smoke along the arrows, and the squad runs behind it from one wall to the next, as long as no bot has a clear line to them. The Gas Strike drifts with the wind, so it is the green ring that belongs on the light and not the white one; bots that breathe it shoot each other. Smoke and gas are drawn by `src/scene/clouds.ts`.

Eagle-1 herself is one shared model (`src/scene/eagle1.ts`), shaped after the picture of the Eagle-1A on the Helldivers Wiki.

The Patriot Exosuit and the Gunner FRV come by Pelican, and you fly it. Steer to the blue light with your left thumb, hold it over the ring in the wind, hold Lower until the vehicle stands, and then Release. Your right thumb shoots the bots with the cannon under the nose, but it cannot shoot and lower at once. Then the diver climbs in and uses what you brought.

The Resupply is four small boxes with far too much in each, and a crew member who has had eight weeks of training. Hold to crouch and let go in the green to jump on the lid. Too much, and they hit the bar and things pop out: tap those to throw them back. When the lid is down, tap both latches before it opens again. The pod needs one more jump, but not too hard, or the packer goes with it.

After every eight calls the squad wants to go home, and Frank flies the Pelican down with nothing in it. The clock says three minutes; you find out why. Hold a thumb anywhere to make Frank take the stick, and drag to steer around the mountains. Let go, and he returns to his to-do list: tea, the goldfish, knitting, the anthem, a nap. He does not land until the list is done, so give him every second you can, but be at the stick when a mountain is near or when a diver calls on video. A hit, or being seen, starts that chore over. On Recruit nobody counts down, and the clock only shows how long the squad has been standing there. "Extraction" on the start sheet flies it on its own. The rules are in `src/game/frank.ts`, the two views in `src/scene/skies.ts` and `src/scene/cabin.ts`.

The Shield Relay (green) has to be charged, and the ship is not sharing its power, so a crew member does it by bicycle. Tap left and right in turn to pedal, and keep the needle in the green: the shield grows around the rider and the relay fills up. Too slow and it shrinks, too fast and it overheats and pops. Every third of the way the gear goes up. Meanwhile quality control throws wrenches, boots and toolboxes at it, and finishes with a grenade, which takes a sprint. A full relay holds 40 seconds, like the real one, and the diver gets as many as you charged. Recruit has no limit, and nothing is thrown there until the shield is up.

The Machine Gun Sentry (green) has to learn who to shoot first. Steel plates of bots and divers come up on the ship's firing range: tap the bots, leave the divers. Then the whole line-up comes up at once and the sentry shoots by itself, by what you taught it. Shoot a diver and it holds a grudge; let a kind of bot go and it does not know it.

The Orbital EMS Strike (red) stops machines and breaks nothing. Every kind of bot takes its orders on a wave of its own, drawn in red on the console under the map; the kind you are tuning glows yellow. Yours is yellow and never quite still: drag up and down for its height and sideways to stretch it (or the arrow keys), and press Lock while the two fit. From 50% (the mark on the button) that kind stands still when the shell lands, and the squad picks them off. Lock a wave that is nowhere near, and it is one of your divers who freezes. Rules in `src/game/ems.ts`, the console in `src/ui/Scope.tsx`.

The Tesla Tower (green) comes with its coils loose. Drag each plug to the socket with the same mark, in the order of the numbers. A wire that is in is live and stays where you laid it, so the next one has to go around it; posts between them spark on a rhythm. Touch anything live and your console takes the shock. Boxed in? Tap the last plug to pull it out again, which also hurts. Then the tower is tested on a line of plates, and like the real one it hits everybody. The boards are a list of vetted seeds in `src/game/boards.ts`: after a change to the board rules or to `WIRE`, `tests/wire.test.ts` says which ones can no longer be solved.

The Anti-Personnel Minefield (green) stands open on a turntable in the mine room, as it does on the ground when it throws its mines: six panels of eight holes around a column. Tap the empty holes as they come by and a mine goes in from the belt. A full panel folds shut. When the time is up it closes with whatever is in it, sinks into its pod and launches. Tap the steel and the mine ends up on the floor. The Incendiary and Gas Mines (green, 48 each) are loaded the same way. The Anti-Tank Mines (green) are 18 big ones that sit on the panels, three to a panel.

Reinforce (yellow) wakes the next copy of a diver who did not make it. There are no clones, and the port on the back of the helmet is for oxygen. Turn the plug to lock it, and memories come up in the glass, scrambled in rings: drag each ring around until the picture fits and it clicks in. What is good for a Helldiver you load, and what is bad for morale (how it ended last time, the room full of copies) you forget. Time runs only while a memory waits for you, and Recruit has no limit. What you leave out or let in shows: in how they wake up, in what they say when they land, and in what everybody hears about them. The copies are counted from one visit to the next. Keys: up and down pick a ring, left and right turn it, Enter lets go, F forgets.

Every call pays requisition slips: for the right stratagem, for being quick, for a streak, and for how well its mini-game went (the `score` in its result, 0 to 1). The wrong stratagem pays nothing, and practice pays half. The total is kept on the phone. The rates are `PAY` in the config, and a new mini-game only has to end with `settle(score)` in `src/game/game.ts`.

The bonus round is reloading an Eagle. The crane carries it in empty, and it asks for one to three kinds of ammunition, as many loads of each as an Eagle carries in Helldivers 2 (one more on Veteran, for the bigger weapons bay). All eight kinds lie mixed up on the deck: drag the right ones up under the wings before it has to leave. In a shift she comes home one call after every flight and asks for what she used up, plus something else; never in the middle of a call, and never right before or after an extraction (`due` in `src/game/game.ts`, `EAGLES`, `HOME_AFTER`, `LOADED_FOR` and `BREAK_GAP` in `src/game/config.ts`). "Eagle reload" at the end of the Codes screen plays it on its own. The bay follows a picture Scott sent (`src/scene/eaglebay.ts`) and lies behind your seat: the camera turns around and goes back to it through a blast door (`buildRear` in `src/scene/bridge.ts`). The plane is the shared Eagle-1 (`src/scene/eagle1.ts`), hanging from a crane on the roof rail; where it hangs is `HOVER` in `src/game/rearm.ts`. The ammunition and its signs are Ship Master's own designs.

- `src/game` is the game itself: plain TypeScript, seeded, fixed time step, no browser code.
- `src/game/config.ts` holds every tuning number.
- `src/data/stratagems.json` holds the stratagems. Adding one needs no code.
- `Game.MINIGAMES` in `src/game/game.ts` lists the mini-games by the `minigame` of their stratagem. One line there opens it on a call and makes it playable on the Codes screen (`src/ui/Codes.tsx`). The line for its result goes in `outcome` there, and a game without a code goes in `BONUS`.
- `src/scene` draws the bridge and the battlefield with three.js on WebGPU, or WebGL 2 where a browser has no WebGPU. Without 3D graphics the game still plays, minus the mini-game.
- `src/icons` holds the icons, found by the file name in the data. Replace a file to replace an icon.

The stratagem icons come from the Helldivers Wiki under CC BY-NC-SA 4.0. See `src/icons/CREDITS.md`. This is an unofficial, non-commercial fan game.

```
npm install
npm run dev            # play it locally
npm test               # game rules and every code
npm run build          # one self-contained dist/index.html
npm run test:browser   # plays the build in Chrome with real touches
node tests/loading.mjs # saves pictures of the loading screen, the jump, the bridge and the drop
node tests/home.mjs    # checks the nudge to add the game to the Home Screen, for each kind of phone
node tests/look.mjs    # saves pictures of chosen moments of a strike (see the top of the file)
node tests/jet.mjs     # saves pictures of Eagle-1 on its own (see the top of the file)
```

Pushing to `main` tests, builds and publishes to GitHub Pages.
