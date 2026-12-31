// How much memory a visit takes: plays one mini-game after another from the Codes screen of the built page and counts after each.
// npm run build && node tests/memory.mjs [id,id,...]. Fails when a visit goes on growing. About 4 minutes. Nothing else heavy beside it.
// PAGE=other.html measures another build, for a before and after. TOP=1 lists the biggest pictures at the end.
// One dot per dot of the page (a phone has more) keeps it quick: there the pictures for the view on the screen take about 100 MB more.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ids = (process.argv[2] ?? 'laser,machinegun,supplypack,sentry,tesla,mines,resupply,mortar,rearm').split(',');
const home = process.env.PAGE ? resolve(process.env.PAGE) : fileURLToPath(new URL('../dist/index.html', import.meta.url)), page_ = readFileSync(home);
const host = createServer((req, res) => {
  if (!/^\/voices\/[\w.-]+$/.test(req.url)) { res.setHeader('content-type', 'text/html; charset=utf-8').end(page_); return; }
  try { res.setHeader('content-type', 'audio/mpeg').end(readFileSync(dirname(home) + req.url)); } catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((up) => host.once('listening', up));
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const page = await (await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })).newPage();
page.setDefaultTimeout(120_000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined })); // the count is the most exact with WebGL
await page.addInitScript({ path: fileURLToPath(new URL('./memory-count.js', import.meta.url)) });
await page.goto(`http://127.0.0.1:${host.address().port}/`);
const all = [];
const say = async (what) => {
  await page.evaluate(async () => { for (let i = 0; i < 4; i++) { gc(); await new Promise((r) => setTimeout(r, 100)); } });
  const m = await page.evaluate(() => MEM.get()), [sound] = m.sound.split('/').map(Number), sum = m.tex + m.buf + m.canvas + m.js + sound;
  all.push(sum);
  console.log(`${what.padEnd(14)} ${String(sum).padStart(4)} MB   pictures ${m.tex}  shapes ${m.buf}  canvases ${m.canvas}  sound ${sound}  script ${m.js}  shader programs ${m.programs}`);
};
await page.waitForSelector('#ftl.ready'); await say('loaded');
await page.locator('#ftl-go').tap(); await page.locator('.launch button').tap(); await page.locator('.plunge').tap(); await page.waitForSelector('.card'); await page.waitForTimeout(1500);
await say('menu');
await page.locator('[data-codes]').tap();
for (const id of ids) {
  await page.locator(`[data-play="${id}"]`).evaluate((e) => e.click());
  await page.waitForTimeout(1500);
  if (id === 'ferry') await page.evaluate(() => { window.shift.pickup = null; window.shift.practiceFerry(); }); // past the code and the call
  await page.waitForFunction(() => !document.querySelector('.opening.on'), null, { polling: 300 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => dispatchEvent(new Event('blur'))); // pause, and out
  await page.locator('.level.quit').evaluate((e) => e.click()); await page.waitForSelector('[data-play]'); await page.waitForTimeout(1500);
  await say(id);
}
if (process.env.TOP) console.log((await page.evaluate(() => MEM.top())).join('\n'));
await browser.close(); host.close();
if (errors.length) throw new Error(errors.join('\n'));
const LIMIT = 700; // it was 850 after a visit like this, and still growing, when Scott's iPhone started over
if (Math.max(...all) > LIMIT) throw new Error(`${Math.max(...all)} MB is more than the ${LIMIT} a visit may take`);
