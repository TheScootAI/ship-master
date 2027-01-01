# Ship Master

A phone game in the browser. You run the bridge console of a destroyer in orbit and answer calls from the divers below.

**Before any work on this game, even one line or a quick question, open the `great-game-v2` skill and follow it.** If it isn't available in this session, say so before you start.

**Before you change a game or a screen, read its part of two files:** `docs/decisions.md` (what Scott asked for, in Scott's own words) and `docs/games.md` (how it plays, and where its files are). `grep -n '^#' docs/decisions.md docs/games.md` lists the parts.

## Rules that get missed

- **New or changed spoken lines start as free drafts:** `python3 tools/draft-voices.py`. This holds for a single line too, and when the old line was a final recording: delete the old clip first, because the tool skips lines that have one. ElevenLabs only when Scott says the words are final. `src/voices/drafts.txt` lists the drafts; tell Scott which lines are on it.
- **Free or rough first** for music, sounds, pictures and models too. Say the cost before anything paid.
- **What Scott reports by feel is a real bug.** Reproduce it, fix it, then ask Scott to try it.
- **A check without a graphics chip says nothing about speed on a phone.** Don't guess in either direction. List what you couldn't check.
- **A phone starts the game over when the page takes too much memory.** Nothing may pile up over a visit: see `at` and `pullDown` in `src/scene/stage.ts`, and `docs/how-it-works.md`.
- **Merging to `main` publishes the game.** The workflow runs `npm test` and the build, but not the browser test, so run that yourself first.
- **Nothing may stop the picture in a mini-game.** Never build there, and never show or hide a light: set its strength to zero. `node tests/late.mjs <id>` checks it.
- **A new place must stay light.** Parts that never move become one mesh (`fuse`, `assemble`), nothing is marked `DynamicDrawUsage`, and it is built only when needed. Count with `node tests/frame.mjs <id>`: fewer than 200 draws. `docs/how-it-works.md` says why.
- **Look at hands, arms and sizes from the game's own camera** before you publish: Scott found them wrong in several new games. Props are as big as the real thing next to a person; move the camera closer instead. For somebody who celebrates close by use `rejoice`, not `cheer`.

## What Scott has decided for the whole game

The short version. Scott's own words are in `docs/decisions.md`. Never undo one without asking. A new one goes there at once, with the date, and here only if it holds for every game.

- **One job per mini-game, and the screen says it.** A tap on a thing counts only on that thing, with a little room for a thumb.
- **Nobody says the same thing over and over** in a mini-game: not every hit, twist or slip gets a line.
- **"A tad" is a small step:** 5 to 10% of one number. These were tuned with Scott that way, so leave them alone unless Scott brings them up: `CALM` and `EMS` (Orbital EMS), `STEADY` and `PROMPT` (strafing), `THUMB` and `way` (drone race), `LIFTS` and `GIVES` (battlement), `MARKS` (rifles), `TURNS` (flag).
- **Load as much as possible in the menu, during codes and in the two seconds after a delivery,** the next mini-game first (Scott, January 1, 2027). A worker does it (`src/scene/ahead.ts`), never during a mini-game. The page itself must not build a room at those times, because that stops the picture: only in the two seconds after a delivery, if the shaders are ready, or behind the loading animation.
- **No stratagem twice in a mission,** and a Reinforce is a call like any other.
- **Only missions pay.** The Codes screen and "Try it" are for trying out.
- **Stratagem icons are the Helldivers Wiki's own files.** Capes are on the back and the shoulders only. Reflections in a floor hold still while the camera moves.
- **Portrait only on a phone,** edge to edge from the Home Screen, and a newer version comes before the next mission.
- **UncleBob loves a glass of milk:** a joke about it now and then, not in every place. Frank doesn't knit.
- **Better graphics are welcome anywhere,** as long as restarts and long loading don't come back.

## Commands

```
npm install
npm run dev                              # play it locally
npm test                                 # game rules and every code
npm run build                            # dist/index.html, with the voices beside it
npm run test:browser                     # plays the build in Chrome with real touches
node tests/browser.mjs <part> 390        # one part of that, on a phone's size: much faster
node tests/frame.mjs <id,id>             # what one frame of each mini-game costs (needs npm run dev -- --port 4602)
node tests/late.mjs <id,id>              # what gets its shaders too late (needs the same server)
node tests/played.mjs <name,name>         # the same while somebody plays, well and badly; names as in look.mjs
node tests/flicker.mjs film <id>         # does anything flash for one frame (needs the same server)
node tests/memory.mjs                    # how much memory a visit takes: run it after adding a place
node tests/ending.mjs <id>               # how smooth the end of a mini-game is, in the built page
node tests/codes.mjs                     # how smooth it is to put in a code, in the built page
node tests/launch.mjs                    # how smooth the launch of the next squad is, in the built page
node tests/look.mjs                      # pictures of chosen moments (options at the top of the file)
node tools/shaders.mjs                   # after changing how anything looks: what the worker prepares ahead (build before and after it)
node tests/ahead.mjs                     # does the game find what the worker prepared, in the built page
python3 tools/draft-voices.py --list     # which lines are still drafts
```

## Where things are

Rules in `src/game`, screens in `src/ui`, 3D in `src/scene`, spoken lines in `src/ui/lines.ts`, clips in `src/voices`. `Game.job` is the mini-game that is on, whichever it is. `docs/games.md` explains every mini-game and names its files: update it when the game changes. `docs/how-it-works.md` is about loading, memory, speed and the speed log.

Keep this file to about a page. It is read at the start of every session, and everything longer belongs in `docs`.
