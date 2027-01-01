// How smooth it is to put in a code, in the real page: node tests/codes.mjs [id,id]. npm run build first. Nothing else heavy beside it.
// Plays the calls of these stratagems one after the other: puts each code in with an arrow every 0.35 s, right after coming back to the console, and quits nothing.
// js: how long the page was busy with one frame, the five worst, in ms, without the time it waited for the chip. pipelines: shader programs made while the code went in:
// each one can stop the picture on a phone, so there should be none. gaps: ms between two frames. wait: ms from the tap on the right tile until the mini-game runs. PAGE=other.html measures another build.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ids = (process.argv[2] ?? 'machinegun,tesla,resupply,hmg').split(',');
const home = process.env.PAGE ? resolve(process.env.PAGE) : fileURLToPath(new URL('../dist/index.html', import.meta.url)), page_ = readFileSync(home);
const host = createServer((req, res) => {
  if (!/^\/voices\/[\w.-]+$/.test(req.url)) { res.setHeader('content-type', 'text/html; charset=utf-8').end(page_); return; }
  try { res.setHeader('content-type', 'audio/mpeg').end(readFileSync(dirname(home) + req.url)); } catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((up) => host.once('listening', up));
const args = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args });
const list = JSON.parse(readFileSync(new URL('../src/data/stratagems.json', import.meta.url), 'utf8')), all = list.stratagems ?? list;
const page = await (await browser.newContext({ viewport: { width: 390, height: 763 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
page.setDefaultTimeout(240_000);
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await page.addInitScript((owned) => {
  localStorage.setItem('ship-master', JSON.stringify({ slips: 0, mission: 10, open: 10, owned, taught: 9 }));
  const n = window.n = { pipelines: 0, chip: 0 }, d = GPUDevice.prototype;
  for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) { const was = d[name]; d[name] = function (...a) { n.pipelines++; return was.apply(this, a); }; }
  for (const [o, name] of [...['submit', 'writeBuffer', 'writeTexture', 'copyExternalImageToTexture'].map((k) => [GPUQueue.prototype, k]), ...['createCommandEncoder', 'createBuffer'].map((k) => [d, k]), [GPUCanvasContext.prototype, 'getCurrentTexture']]) { const was = o[name]; o[name] = function (...a) { const from = performance.now(); try { return was.apply(this, a); } finally { n.chip += performance.now() - from; } }; }
  for (const p of [GPURenderPassEncoder.prototype, GPURenderBundleEncoder.prototype]) for (const name of ['draw', 'drawIndexed']) p[name] = () => {}; // nothing is really drawn
  const jobs = ['run', 'load', 'cart', 'drill', 'rearm', 'wire', 'mines', 'clone', 'pack', 'pedal', 'stink', 'race', 'confetti', 'stash', 'flyby', 'core', 'fluid', 'spin', 'fold', 'fling', 'sheet', 'cram', 'sew', 'spear', 'pump', 'bell', 'feed', 'seek', 'zero', 'stow', 'frank', 'ferry', 'lift'];
  window.jobOf = (g) => { for (const k of jobs) if (g?.[k]) return g[k]; return null; };
  window.rows = [];
  let last = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => raf((now) => {
    const chip = n.chip, a = performance.now(); f(now); const js = performance.now() - a - (n.chip - chip), r = window.rows.at(-1);
    if (r?.now === now) r.js += js; else { window.rows.push({ now, js, gap: now - last }); last = now; }
  });
}, all.map((s) => s.id));
await page.goto(`http://127.0.0.1:${host.address().port}/`);
await page.waitForSelector('#ftl.ready'); await page.locator('#ftl-go').tap(); await page.locator('.launch button').tap(); await page.locator('.plunge').tap(); await page.waitForSelector('.card');
await page.locator('.begin').tap(); await page.waitForSelector('.sheet', { state: 'detached' });
for (const [i, id] of ids.entries()) {
  await page.evaluate((k) => { const g = window.shift; g.active.stratagemId = k; g.active.entered = []; g.active.decodedId = null; window.rows.length = 0; window.was = window.n.pipelines; }, id);
  await page.waitForTimeout(1200); // back at the console, and a look at the arrows
  for (const dir of all.find((s) => s.id === id).code) { await page.waitForTimeout(350); await page.evaluate((a) => window.shift.arrow(a), dir); }
  await page.waitForTimeout(500);
  const { rows, made } = await page.evaluate(() => ({ rows: window.rows.slice(), made: window.n.pipelines - window.was })), gaps = rows.map((r) => Math.round(r.gap)).sort((a, b) => b - a), js = rows.map((r) => Math.round(r.js)).sort((a, b) => b - a);
  const from = Date.now();
  await page.evaluate((k) => { window.shift.lock(k); }, id);
  await page.waitForFunction(() => window.jobOf(window.shift)?.time > 0.4, null, { polling: 30 });
  console.log(`${id.padEnd(14)} frames ${String(rows.length).padStart(4)}  js ${js.slice(0, 5).join('/').padEnd(20)} over 25 ms: ${String(js.filter((x) => x > 25).length).padStart(3)}  gaps ${gaps.slice(0, 5).join('/').padEnd(26)} pipelines ${String(made).padStart(3)}  wait ${Date.now() - from}`);
  if (i < ids.length - 1) { await page.waitForFunction((k) => { if (!window.shift.away) return window.shift.rest === null; const j = window.jobOf(window.shift); if (j) window.shift.active.stratagemId = k; return false; }, ids[i + 1], { polling: 16 }); }
}
await browser.close(); host.close();
