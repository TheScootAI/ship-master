# Ship Master

You run the bridge console of a destroyer in orbit. Divers call from the surface in arrow codes. Pick the matching stratagem from the rack (entering the code reveals which one it is), get it ready in a mini-game of its own, and send it down. When the squad has done what it came for, Frank flies down to bring it home.

Play it on a phone: https://thescootai.github.io/ship-master/

All 76 stratagems in the rack have their mini-game. Tap one on the Codes screen to try it on its own.

## Read more

- [docs/games.md](docs/games.md): every mini-game, how it plays and where its files are, and the missions, slips and shop around them.
- [docs/how-it-works.md](docs/how-it-works.md): loading, memory, speed, the speed log, and what keeps the picture from flickering.
- [docs/decisions.md](docs/decisions.md): what Scott decided, in Scott's own words.
- [CLAUDE.md](CLAUDE.md): the rules for working on the game.

## Where things are

- `src/game` is the game itself: plain TypeScript, seeded, fixed time step, no browser code.
- `src/game/config.ts` holds every tuning number.
- `src/data/stratagems.json` holds the stratagems. Adding one needs no code.
- `Game.MINIGAMES` in `src/game/game.ts` lists the mini-games by the `minigame` of their stratagem. One line there opens it on a call and makes it playable on the Codes screen (`src/ui/Codes.tsx`). The line for its result goes in `outcome` there, and a game without a code goes in `BONUS`. `Game.job` is the one that is on: a new kind needs its place in that list.
- `src/scene` draws the bridge and the battlefield with three.js on WebGPU, or WebGL 2 where a browser has no WebGPU. Without 3D graphics the game still plays, minus the mini-game.
- `src/scene/crew.ts` is everyone who works on the ship, and `people.ts` unpacks their heads and clothes from `src/people`. `tools/people/make.sh` makes those, and `tests/people.html` shows them (see the top of each file).
- `src/icons` holds the icons, found by the file name in the data. Replace a file to replace an icon.

### A new mini-game

1. Its rules in `src/game`, its numbers in `config.ts` for all three paces (`recruit` has no clock), and its name in `Game.MINIGAMES` and `Game.job`.
2. Its place in `src/scene`: a line in `WHERE`, `ROOMS` and `PLAYS`, and a getter (`src/scene/stage.ts`). Without the line in `PLAYS` the type check fails. `showEverything` has to show whatever comes up later, or its shaders are made in the middle of the game. `node tests/late.mjs` and `node tests/played.mjs` tell.
3. Its screen in `src/ui`, and its lines in `src/ui/lines.ts`, as free drafts.
4. Its tests: the rules, its lists in `tests/levels.test.ts`, a part in `tests/browser.mjs`, and the counts of `frame.mjs`, `late.mjs` and `memory.mjs`.
5. Its section in `docs/games.md`, and what Scott said about it in `docs/decisions.md`.

## Commands

```
npm install
npm run dev            # play it locally
npm test               # game rules and every code
npm run build          # dist/index.html, and the voices beside it in dist/voices
npm run build:single   # everything in one file that opens anywhere: dist-single/index.html (22 MB)
npm run test:browser   # plays the build in Chrome with real touches
node tests/loading.mjs # saves pictures of the loading screen, the jump, the bridge and the drop
node tests/home.mjs    # checks the nudge to add the game to the Home Screen, for each kind of phone
node tests/look.mjs    # saves pictures of chosen moments of a strike (see the top of the file)
node tests/jet.mjs     # saves pictures of Eagle-1 on its own (see the top of the file)
node tests/codes.mjs   # how smooth it is to put in a code, in the built page
node tests/launch.mjs  # how smooth the launch of the next squad is, in the built page
node tests/frame.mjs   # what one frame of each mini-game costs: meshes drawn, data sent, time in the page (see the top of the file)
node tests/late.mjs    # which shaders are made in the middle of a mini-game
node tests/ending.mjs  # how smooth the end of a mini-game is, in the built page
node tests/memory.mjs  # how much memory a visit takes
node tests/flicker.mjs # does anything flash for one frame
```

Pushing to `main` tests, builds and publishes to GitHub Pages.

## Credits

The stratagem icons come from the Helldivers Wiki under CC BY-NC-SA 4.0. See `src/icons/CREDITS.md`. This is an unofficial, non-commercial fan game.
