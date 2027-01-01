# How it works

What is behind the games, and why it is the way it is. Most of this was learned on Scott's iPhone.

## Starting up

The game is one file of about 7 MB (3.4 MB on the way to the phone), so a loading screen comes up first (`src/boot/early.js`, pasted into the page by `vite.config.ts`) and the game follows in pieces that move its bar. When the 3D is built and the music unpacked, the button says "FTL to" one of the Automaton planets in `src/data/planets.json`, and the jump ends on the bridge. There the squad waits in its pods, and the launch button sits where the codes will be. It plays the drop (`src/scene/drop.ts`: your ship, the way through the sky, the landing, in the colors of the planet, with `src/ui/DropView.tsx` over it), and then the menu comes up. A tap skips the drop, and people who asked for less motion do not get it. The names, sectors and biomes are from the Helldivers Wiki's planet list. Each biome has its own colors outside the windows (`LOOKS` in `src/scene/planet.ts`). Add `?planet=Mox` to the address to choose one. The march (`src/music`) plays on the menu only.

## New versions

Every version carries the time of its last commit. The menu and the pause screen say it (`src/ui/version.ts`), and `version.json` beside the page says which one is the newest. A game that stayed open on a phone looks there when somebody comes back to it, and offers to load the new version; a mission that is on goes on in it. Before every mission it looks again, and then the newer one comes first, with no way around it, like in Swarmfall. Without an answer within 2.5 seconds, or when loading it has been tried in this visit and did not help, the mission starts all the same.

## Portrait only

On a phone the game is portrait only. Android keeps it upright by itself once it is on the Home Screen (`manifest.webmanifest`); an iPhone gives a page no way to do that. So when a phone lies on its side the game pauses, and `#turn-back` in `index.html` covers everything and asks for portrait. `window.tilted` in `src/boot/early.js` says when: only on phones, not on tablets, computers or half of a split screen. The 3D keeps its size meanwhile. Upright again, the pause screen is there and a tap goes on.

## The whole screen of an iPhone

From the Home Screen, an iPhone starts a page one status bar shorter than the screen and leaves a black band at the bottom ([WebKit bug 301994](https://bugs.webkit.org/show_bug.cgi?id=301994)). It hands over the rest when `html` is taller than the page it was given, so `src/style.css` makes `html` as high as the screen there, and only `html`. The size changes once, up to a second after the start, so nothing may keep the size it measured first. No computer shows this band. The first line of the speed log has the size of the page, and the one below it the size of the screen: on an iPhone from the Home Screen they should be the same.

## Memory on a phone

A phone gives a page only so much memory, and starts it over when it takes more. Three things keep it low, all in `src/scene/stage.ts`. Only the view on the screen keeps its full-size pictures (`show`, about 100 MB; a dozen views at once were more than 1000). A place is built when somebody first goes there (`at`), behind a loading animation (`missing` and `warmUp`), while the clock of its mini-game waits. And four places stand at most, besides the bridge and the ground: before a fifth is built, the one used longest ago is taken down (`pullDown`, with `src/scene/clear.ts`), and next time it is built again. So never build a place just to ask it something: the readouts in `src/ui` get theirs from `stage.places`, a stand-in that remembers how much room they need and only builds the place when they ask for more. Sounds follow the same rule: unpacked they are forty times as big, so `src/ui/sound.ts` keeps no spoken line once it is over, and the march only while it plays. A new place needs a line in `ROOMS`, a getter, and a line in `PLAYS`; and one in `WHERE` if its mini-game does not use the heat camera. Keep what every visit needs in a shared constant, and let everything else belong to the place, or it stays behind. `node tests/memory.mjs` plays a visit and counts what it takes: run it after adding a place. If the page does start over within half an hour, the shift goes on from before the call you were on (`keepShift` in `src/ui/App.tsx`).

## The wait before a place

Most of the wait for a new place is the graphics chip getting its materials ready, not the models. It happens in the breather after a delivery, while nothing on the bridge moves, or behind the loading animation after the right pick, and never while something moves or a code goes in. The breather (`rest` in `src/game/game.ts`) starts when you are back in your seat after a delivery: for 1.8 seconds nobody calls. The pod lands early in it, because after a mini-game every pod falls for 1.7 seconds (`hurrySeconds`), and the next code does not wait for the line that the diver says then. At first it also waited for a fall of 3 to 4 seconds and for the line, and Scott sat there for far more than the two seconds that were meant. Half a second after the landing the room slows down to a stop, the next place is built all at once, and the room moves again (`calm` in `src/ui/Bridge.tsx`). The turning sign on the computer goes on meanwhile. A phone that took longer than 0.9 seconds for the last place (`patience` in `src/scene/stage.ts`) leaves the next one to the loading animation, so that nobody has to stand by for it. Otherwise that animation is left for the first call of a mission and for whatever needs more than its place, like a drone race. Building the next place ahead in small steps was tried at the end of a mini-game, while a code went in, and in the menu while the pods launch, and each time the picture stopped: Scott's speed log had six stops of 0.6 to 1.5 seconds for one room, while a place made in one go behind the animation took 0.1 to 0.5 seconds (rooms that this phone had seen before). `node tests/codes.mjs` counts what the page does while a code goes in. The call to Frank was the last exception, with stops of up to 1.4 seconds at 22 frames a second. Now his flight waits for the loading animation like every other place, and the way home is built after the flight, in the dark before Frank docks (`assemble` in `src/scene/stage.ts`), with the same turning sign over it once that takes a moment. And materials that differ only in a color or a number take it from `uniform(...)`: a color written straight into the shader makes it a different program, which the chip has to prepare again. `node tests/opening.mjs` (with `npm run dev -- --port 4602`) shows how long each place takes and how many programs it needs.

## What keeps it quick

Measured on 2026-12-30 with `tests/frame.mjs`, `tests/opening.mjs` and a list of all pictures in the graphics chip. A computer without a graphics chip can count these things, but it can't say how fast an iPhone is.

- **Few meshes.** The page spends nearly all its time on handing meshes to the graphics chip, one by one, and once more for each shadow. So parts that never move by themselves become one mesh: `assemble` in `src/scene/gear.ts` does it for a list of parts, and `fuse` (`src/scene/fuse.ts`) for what stands in a room, whatever its colors. It only takes what is made of plain `finish`. Give it, as `but`, whatever moves, hides or changes color. Aim for fewer than 200 draws.
- **Send nothing twice.** Don't mark a buffer `DynamicDrawUsage`: three.js then sends it every frame, changed or not (it was 1.3 MB of trees). Leave it out and set `needsUpdate` when something did change.
- **Look for late shaders with a player, too.** `node tests/late.mjs` touches nothing, so it missed the afterburner of the 500kg and the smoke of the rockets. `node tests/played.mjs` plays well and badly, and also counts the first frame, where every Eagle used to make the paint of her own bombs.
- **Whoever gets blown black** needs `sootReady` (`src/scene/crew.ts`) in `showEverything`. What they carry changes its material in that moment, and the shader for it was made right when it went bang.
- **Pictures drawn in one go** get `once` (`src/scene/target.ts`), so their smooth edges are not written to memory. A picture that is only looked at now and then is let go in between, like `forgetFeed` and `forgetBeyond` in `stage.ts`.
- **Nothing in the air, nothing to send.** Sparks, splinters and dust (`Bits` in `src/scene/range.ts`, `Puffs` in `src/scene/fillings.ts`) only send what is flying, and nothing while there is none. Use those two for anything that flies about, and do the same in a new one.
- **Lamps throw no shadow.** `mesh` in `src/scene/tower.ts` leaves them out of the shadow map, where each would be drawn once more.
- **Lights never come or go.** With one light more or less, three.js makes every shader in the room anew, and the picture stops for that. So a light stays in the scene at zero strength, and never sits in a group that gets hidden. `node tests/late.mjs` finds the ones that do, and whatever else gets its shaders too late.
- **Things that come back are kept.** Throwing away the last of its kind throws away its shaders too, so the next one stops the picture again. The pods in the sky (`src/scene/pods.ts`) are hidden and used again.
- **The end counts too.** `node tests/ending.mjs` plays a mini-game in the built page and says how long each part of its end stops the picture.
- **The voices are not in the page.** They lie beside it, under a name that changes with the recording, and are fetched once the ship is built (`src/ui/clips.ts`). Whatever is said before that is fetched at once.

## The speed log

A phone is the only place where its speed can be measured, so the game writes down what was slow and what it was doing just then (`src/speed.ts`). "Runs slow? Copy the speed log", in the menu and in a pause, copies it as text. Nothing is sent by itself, and nothing in it says who plays. It has the frame times of every place, late taps, each stop above 120 ms with what was being built, every step down in picture quality, each minute of the visit, and the two visits before, with a word on which one was cut off without warning. Whatever may stop the picture should tell it: `speed.doing(...)` for something that takes a moment, `speed.note(...)` for something that changes how the game runs from then on. An iPhone in Low Power Mode shows 30 frames a second everywhere, with hardly any work for the page. "chip" is how long the graphics chip needed to catch up, asked every two seconds.

## What keeps it from flickering

Two things made the screen flash for one frame (found on 2026-12-30), and both are easy to bring back.

- **The glow only gets what is held back.** One dot of glint on gold or steel can be a thousand times brighter than a lamp, for one frame, and the glow spread that over half the screen. So `bloom` in `src/scene/stage.ts` lets no dot count for more than `BRIGHTEST`. Always make a glow with that one, never with the one from three.js.
- **A new size wipes the page.** Even the same size does. So `Bridge.tsx` only notes that something moved (`moved`), and the next frame sets the size and draws right after.

`node tests/flicker.mjs film <id,id>` compares frames 1/60 of a second apart: the first number is the flash, from 0 to 255. Above 5, look at the pictures it keeps with `SHOTS=1`: what moves fast, and lightning, count too. `node tests/flicker.mjs visit` stands still while rooms are built and taken down. Both need `npm run dev -- --port 4602`, and don't save a file while they run: that loads the page again.

## Polished floors

The floors in the ship reflect what stands on them (`mirrored` in `src/scene/contact.ts`). It is not ray tracing: every dot of the floor looks for what is already in the picture, at half the size, blurred twice. So it only works on the flat floor at height 0, and what is off the screen does not show in it. How polished a floor is stands in `ROOMS` in `src/scene/stage.ts`, as the last number: 0 for carpet, or where the camera doesn't see the floor, and then nothing of it is made. Everything in it is made to hold still while the camera moves: every dot looks straight, finds the same place however its steps fall, and the wear on the floor dims a reflection only a little. Rays scattered by chance look the same in a still, and swim when you walk. On a phone that is too slow it is the first thing to go (`lighter`), before the contact shadows.

## Spoken lines

`python3 tools/draft-voices.py` gives every new line in `src/ui/lines.ts` a rough draft in a free voice (Kokoro). Drafts are listed in `src/voices/drafts.txt` until a final recording replaces them.
