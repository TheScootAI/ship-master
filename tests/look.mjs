// Saves pictures of a laser run: node tests/look.mjs <laser|salvo|salvo120|napalm|rail|rhythm|gatling|eagle|heavy|cluster|smoke|gas|rockets|strafe|machinegun|stalwart|heavygun|eat|supplypack|cart|haul|drill|rearm|wire|mines|incendiary|gasmines|tankmines|clone|pack|pedal|stink|sterilizer|stash|flyby|core|fluid|feed|maxigun|spear|wasp|spin|fold|fling|cram|sew|spear|pump|cigar|bell|tray|wash|glow|jet|latch|hush|curl|dodge|ferry|antimateriel|lasercannon|lasersentry|apex|mortar|emsmortar|gasmortar|lift|guarddog|rover|hotdog|k9|dogbreath|confetti|mech|frv|bastion|maelstrom|frank|drop|squad|dock|bridge> <name> <phone|small|land|desk> <level> <seed> <t,t,t> [webgl]
// Needs the development server (npm run dev -- --port 4602). STEER=rough or none flies badly (in dodge none never ducks and rough only just does; and blows up the ship in core; in haul none never answers a box, and rough knocks into everything until it beeps), wait stands on the resupply pod until the time is up (and keeps the flame on the general in cigar until 9 s, and pours the grenades of cram on the floor), and LIGHT=1 leaves the soft shadows out, as a slow phone does, and with AFTER=1 the times of an Eagle run count from the drop, and of a clone from the last memory, and of core from its end, and of lift from the salute. AT=-0.8 or 1.25 sends the confetti too early or too late. ONLY=loop, roll, eight, climb or buzz makes Eagle-1 do nothing else. LEAVE=1 goes back to your seat when the run is over. Software drawing: right picture, wrong speed.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const SIZES = { phone: [390, 763, 2], small: [320, 568, 2], land: [844, 390, 2], desk: [1440, 900, 1], close: [390, 763, 3] };
const [strike, name, size, level, seed, times, api] = process.argv.slice(2);
const [w, h, ratio] = SIZES[size];
const args = api === 'webgl' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args });
const page = await browser.newPage({ viewport: { width: w, height: h } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|404|No available/.test(m.text()) && console.log(m.text().slice(0, 500)));
await page.goto(process.env.URL ?? 'http://localhost:4602/tests/look.html');
await page.waitForFunction(() => window.ready);
const shots = await page.evaluate((s) => window.shoot(s), { w, h, ratio, strike, level, seed: +seed, steer: process.env.STEER ?? 'auto', after: !!process.env.AFTER, light: !!process.env.LIGHT, leave: !!process.env.LEAVE, only: process.env.ONLY, who: process.env.WHO, at: process.env.AT ? +process.env.AT : undefined, times: times.split(',').map(Number) });
mkdirSync('shots', { recursive: true });
shots.forEach((s, i) => writeFileSync(`shots/${name}-${i}.png`, Buffer.from(s.split(',')[1], 'base64')));
await browser.close();
