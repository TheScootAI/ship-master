// Pictures of the loading screen and the jump, from the built page. Usage: npm run build && node tests/loading.mjs <name> <phone|small|land|desk> [planet]
// Software drawing: right picture, wrong speed.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const SIZES = { phone: [390, 763, 2], small: [320, 568, 2], land: [844, 390, 2], desk: [1440, 900, 1] };
const [name = 'loading', size = 'phone', planet = 'Malevelon Creek'] = process.argv.slice(2);
const [width, height, deviceScaleFactor] = SIZES[size];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, userAgent: process.env.AGENT });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|No available/.test(m.text()) && console.log(m.text().slice(0, 600)));
mkdirSync('shots', { recursive: true });
const url = new URL('../dist/index.html', import.meta.url); url.searchParams.set('planet', planet);
await page.goto(process.env.URL ?? url.href);
await page.screenshot({ path: `shots/${name}-loading.png` });
await page.waitForSelector('#ftl.ready', { timeout: 40000 });
await new Promise((r) => setTimeout(r, 500));
await page.screenshot({ path: `shots/${name}-ready.png` });
if (process.env.JUMP) for (const w of process.env.JUMP.split(',').map(Number)) {
  const s = await page.evaluate((w) => window.ftl.look(9 + w, 1, w), w);
  writeFileSync(`shots/${name}-jump-${w}.png`, Buffer.from(s.split(',')[1], 'base64'));
}
await page.click('#ftl-go');
await page.waitForSelector('#ftl', { state: 'detached', timeout: 40000 });
await page.screenshot({ path: `shots/${name}-landing.png` });
await page.waitForSelector('.launch button'); await new Promise((r) => setTimeout(r, 900));
await page.screenshot({ path: `shots/${name}-bridge.png` });
await page.click('.launch button');
for (const shot of ['away', 'burn', 'fall']) { await page.waitForSelector(`.plunge.${shot}`, { timeout: 120000 }); await page.screenshot({ path: `shots/${name}-${shot}.png` }); }
await page.waitForSelector('.card', { timeout: 120000 }); await new Promise((r) => setTimeout(r, 900));
await page.screenshot({ path: `shots/${name}-menu.png` });
await browser.close();
