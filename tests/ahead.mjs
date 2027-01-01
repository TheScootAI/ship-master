// Does a worker prepare the next places while there is a code to put in, and does the game find them ready? Needs a graphics device (WebGPU), so it is not a part of browser.mjs:
// npm run build && node tests/ahead.mjs [stratagem,place]. About a minute. How long anything takes says nothing about a phone.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const host = createServer((req, res) => { const path = req.url.split('?')[0]; try { const data = readFileSync(new URL(`../dist${path === '/' ? '/index.html' : path}`, import.meta.url)); res.setHeader('content-type', path === '/' ? 'text/html; charset=utf-8' : 'application/octet-stream').end(data); } catch { res.writeHead(404).end(); } }).listen(0, '127.0.0.1');
await new Promise((up) => host.once('listening', up));
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'] });
const page = await browser.newPage({ viewport: { width: 390, height: 763 }, hasTouch: true }), errors = []; page.setDefaultTimeout(45_000);
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => process.env.LOG && console.log(m.text().slice(0, 300)));
await page.addInitScript(() => { const q = GPURenderPassEncoder.prototype; for (const n of ['draw', 'drawIndexed']) q[n] = () => {}; }); // the picture takes this computer too long
const data = JSON.parse(readFileSync(new URL('../src/data/stratagems.json', import.meta.url)));
await page.addInitScript((owned) => localStorage.setItem('ship-master', JSON.stringify({ luck: 0.9, slips: 0, mission: 10, open: 10, owned })), data.map((s) => s.id).filter((id) => id !== 'hellbomb'));
await page.goto(`http://127.0.0.1:${host.address().port}/`);
const ahead = () => page.evaluate(() => { const a = window.bridge.ahead; return { done: [...a.done], failed: [...a.failed], busy: a.busy, going: a.going, works: !!a.worker, found: a.found }; });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.waitForSelector('#ftl.ready'); await page.evaluate(() => { window.bridge.ahead.patience = Infinity; }); // without a graphics chip the picture gets stuck all the time
 await page.locator('#ftl-go').tap(); await page.locator('.launch button').tap(); await page.locator('.plunge').tap(); await page.waitForSelector('.card');
await page.waitForFunction(() => window.bridge.ahead.done.size); console.log('ok  the worker prepares in the menu');
await page.locator('.begin').tap(); await page.waitForSelector('.sheet', { state: 'detached' });
// A call for something that it has not got to yet: it goes first, under the loading animation, and is there when the game needs it.
const open = async (id) => {
  await page.evaluate((i) => { window.shift.active.stratagemId = i; document.querySelector(`[data-id=${i}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }); }, id); await wait(300);
  await page.locator(`[data-id=${id}] .face`).tap();
  await page.waitForFunction(() => window.shift.away && !window.bridge.opening);
};
const [id, place] = (process.argv[2] ?? 'confetti,office').split(',');
await open(id);
let a = await ahead(); console.log(JSON.stringify(a));
assert.ok(a.works && !a.failed.length, 'the worker gave up'); assert.ok(a.done.includes(place));
assert.ok(a.found[place][0] <= a.found[place][1] / 10, `${a.found[place]} shaders of the ${place} were new: node tools/shaders.mjs`);
assert.equal(a.going, false); await wait(4000); const was = (await ahead()).done.length; await wait(6000); assert.equal((await ahead()).done.length, was, 'it prepares something in a mini-game');
console.log('ok  what a call needs goes first, the game finds all of it, and nothing is prepared in a mini-game');
assert.deepEqual(errors, []); await browser.close(); host.close();
