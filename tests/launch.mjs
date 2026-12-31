// How smooth it is when the next squad launches, in the real page: node tests/launch.mjs. npm run build first. About a minute.
// Opens the page with a mission that was just finished, starts the next one, and prints what the speed log wrote down between "Next mission" and the first code.
// built: rooms and shader programs made meanwhile. There should be none, because each can stop the picture on a phone. PAGE=other.html measures another build.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const page_ = readFileSync(process.env.PAGE ? resolve(process.env.PAGE) : fileURLToPath(new URL('../dist/index.html', import.meta.url)));
const host = createServer((req, res) => { if (/^\/(voices|version)/.test(req.url)) res.writeHead(404).end(); else res.setHeader('content-type', 'text/html; charset=utf-8').end(page_); }).listen(0, '127.0.0.1');
await new Promise((up) => host.once('listening', up));
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 763 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })).newPage();
page.setDefaultTimeout(120_000);
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await page.addInitScript(() => {
  window.programs = 0; window.work = [];
  for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) { const was = GPUDevice.prototype[name]; GPUDevice.prototype[name] = function (...a) { window.programs++; return was.apply(this, a); }; }
  for (const p of [GPURenderPassEncoder.prototype, GPURenderBundleEncoder.prototype]) for (const name of ['draw', 'drawIndexed']) p[name] = () => {}; // nothing is really drawn
});
await page.goto(`http://127.0.0.1:${host.address().port}/`);
await page.waitForFunction(() => window.shift);
await page.evaluate(() => { const g = window.shift; g.mission.progress = 1; g.mission.flown = g.mission.home = true; const shift = g.keep(); localStorage.setItem('ship-master-shift', JSON.stringify({ at: Date.now(), shift })); });
await page.reload();
await page.waitForSelector('#ftl.ready'); await page.locator('#ftl-go').tap();
await page.waitForSelector('.debrief .on'); await page.waitForTimeout(1500);
await page.evaluate(() => { window.before = window.programs; });
await page.locator('.debrief .on').tap();
await page.waitForTimeout(2000); await page.locator('.launch button').tap();
await page.waitForFunction(() => !document.querySelector('.sheet, .launch')); await page.waitForTimeout(1500);
const { programs, early } = await page.evaluate(() => ({ programs: window.programs - window.before, early: document.querySelector('canvas.bridge').dataset.early }));
await page.evaluate(() => dispatchEvent(new Event('blur'))); await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: undefined }); }); await page.locator('[data-speed]').evaluate((e) => e.click());
console.log(`built: ${early ?? 'no room'}, ${programs} shader programs`);
console.log((await page.locator('.speedlog textarea').inputValue()).split('\n\n')[1]);
await browser.close(); host.close();
