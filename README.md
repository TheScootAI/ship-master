# Ship Master

You run the bridge console of a destroyer in orbit. Divers call from the surface in arrow codes. Pick the matching payload from the rack (entering the code reveals which one it is), and (in later steps) ready it, aim it and launch it.

This is step 1 of 6: codes and the launch rack.

- `src/game` is the game itself: plain TypeScript, seeded, fixed time step, no browser code.
- `src/game/config.ts` holds every tuning number.
- `src/data/stratagems.json` holds the stratagems. Adding one needs no code.
- `src/icons` holds the icons, found by the file name in the data. Replace a file to replace an icon.

The stratagem icons come from the Helldivers Wiki under CC BY-NC-SA 4.0. See `src/icons/CREDITS.md`. This is an unofficial, non-commercial fan game.

```
npm install
npm run dev            # play it locally
npm test               # game rules and all twelve codes
npm run build          # one self-contained dist/index.html
npm run test:browser   # plays the build in Chrome with real touches
```

Pushing to `main` tests, builds and publishes to GitHub Pages.
