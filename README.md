# Ship Master

You run the bridge console of a destroyer in orbit. Divers call from the surface in arrow codes. Pick the matching payload from the rack (entering the code reveals which one it is), and (in later steps) ready it, aim it and launch it.

So far: codes, the launch rack, supply pods, and mini-games for the red strikes. The orbital ones are played on a crew monitor with a thermal view of the ground; Eagle runs are flown in daylight. Practice them from the start screen.

Every level shows one call at a time. Recruit has no time limits in the mini-games and lights the right tile once a code is entered, Standard has time limits, and Veteran has shorter ones. In `src/game/config.ts`, `seconds: Infinity` means no limit: nothing ends because of the time, no clock is shown, and the score gets a fixed share (`UNTIMED`) of its points for time to spare. What is timing by its nature stays: the beat of the Airburst and the Gatling, the drifting sight, the 500kg's fuse, the rolling cart. The 380 counts ten shells instead of seconds, and the sentry's plates stay up until their bots are shot. `tests/levels.test.ts` checks all of this; a new mini-game belongs in its lists.

The page is one big file, so a loading screen comes up first (`src/boot/early.js`, pasted into the page by `vite.config.ts`) and the game follows in pieces that move its bar. When the 3D is built and the music unpacked, the button says "FTL to" one of the Automaton planets in `src/data/planets.json`, and the jump ends on the bridge. The names, sectors and biomes are from the Helldivers Wiki's planet list. Each biome has its own colors outside the windows (`LOOKS` in `src/scene/planet.ts`). Add `?planet=Mox` to the address to choose one. The march (`src/music`) plays on the menu only.

Blue stratagems send a pod, and it has to be loaded first: turn each part and drop it into the cut-out of its own shape before the hatch closes. The Machine Gun goes with its ammo boxes and belt, and the EAT-17 is two launchers and spare rockets. Harder levels pack more, and only Recruit has no time limit. Whatever is not in stays behind.

Backpacks take longer, as they do in Helldivers 2: the Supply Pack comes from storage on a hand cart. Steer it through the hall without tipping the pile, and then answer every "are you sure?" box at the pod.

The Eagle 500kg Bomb is one very large bomb that goes off a moment after it lands. Dive in and drop it like the Airstrike, then swipe to pull up and hit the burners before the shock wave catches Eagle-1.

The Patriot Exosuit and the Gunner FRV come by Pelican, and you fly it. Steer to the blue light with your left thumb, hold it over the ring in the wind, hold Lower until the vehicle stands, and then Release. Your right thumb shoots the bots with the cannon under the nose, but it cannot shoot and lower at once. Then the diver climbs in and uses what you brought.

The other green and yellow pods launch by themselves.

The Machine Gun Sentry (green) has to learn who to shoot first. Steel plates of bots and divers come up on the ship's firing range: tap the bots, leave the divers. Then the whole line-up comes up at once and the sentry shoots by itself, by what you taught it. Shoot a diver and it holds a grudge; let a kind of bot go and it does not know it.

The Tesla Tower (green) comes with its coils loose. Drag each plug to the socket with the same mark, in the order of the numbers. A wire that is in is live and stays where you laid it, so the next one has to go around it; posts between them spark on a rhythm. Touch anything live and your console takes the shock. Boxed in? Tap the last plug to pull it out again, which also hurts. Then the tower is tested on a line of plates, and like the real one it hits everybody. The boards are a list of vetted seeds in `src/game/boards.ts`: after a change to the board rules or to `WIRE`, `tests/wire.test.ts` says which ones can no longer be solved.

The Anti-Personnel Minefield (green) stands open on a turntable in the mine room, as it does on the ground when it throws its mines: six panels of eight holes around a column. Tap the empty holes as they come by and a mine goes in from the belt. A full panel folds shut. When the time is up it closes with whatever is in it, sinks into its pod and launches. Tap the steel and the mine ends up on the floor.

Every call pays requisition slips: for the right stratagem, for being quick, for a streak, and for how well its mini-game went (the `score` in its result, 0 to 1). The wrong stratagem pays nothing, and practice pays half. The total is kept on the phone. The rates are `PAY` in the config, and a new mini-game only has to end with `settle(score)` in `src/game/game.ts`.

The bonus round is reloading an Eagle. It comes home empty and asks for one to three kinds of ammunition, as many loads of each as an Eagle carries in Helldivers 2 (one more on Veteran, for the bigger weapons bay). All eight kinds lie mixed up on the deck: drag the right ones onto the wings before it has to leave. Nothing in a shift starts it yet, so play it from the start screen. The bay follows a picture Scott sent (`src/scene/eaglebay.ts`) and lies behind your seat: the camera turns around and goes back to it through a blast door (`buildRear` in `src/scene/bridge.ts`). The plane, the ammunition and its signs are Ship Master's own designs.

- `src/game` is the game itself: plain TypeScript, seeded, fixed time step, no browser code.
- `src/game/config.ts` holds every tuning number.
- `src/data/stratagems.json` holds the stratagems. Adding one needs no code.
- `src/scene` draws the bridge and the battlefield with three.js on WebGPU, or WebGL 2 where a browser has no WebGPU. Without 3D graphics the game still plays, minus the mini-game.
- `src/icons` holds the icons, found by the file name in the data. Replace a file to replace an icon.

The stratagem icons come from the Helldivers Wiki under CC BY-NC-SA 4.0. See `src/icons/CREDITS.md`. This is an unofficial, non-commercial fan game.

```
npm install
npm run dev            # play it locally
npm test               # game rules and every code
npm run build          # one self-contained dist/index.html
npm run test:browser   # plays the build in Chrome with real touches
node tests/loading.mjs # saves pictures of the loading screen and the jump
node tests/look.mjs    # saves pictures of chosen moments of a strike (see the top of the file)
```

Pushing to `main` tests, builds and publishes to GitHub Pages.
