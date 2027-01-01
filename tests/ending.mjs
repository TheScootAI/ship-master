// How smooth the end of a mini-game is, in the real page: node tests/ending.mjs [id,id]. npm run build first.
// Nobody touches the mini-game, so it ends by itself. After that it counts, for each part of the way back to the console:
// js: how long the page was busy with one frame, the five worst, in ms, without the time it waited for the chip. A phone shows a new picture every 17 ms, so 100 is a visible stop.
// pipelines: shader programs made. MB: new pictures. Both belong to the graphics chip, which is missing here, so only their number counts.
// Nothing is really drawn. PAGE=other.html measures another build, NEXT=id sets the call that comes after,
// NAMES=1 lists the long frames and the programs made in them, PROFILE=file.cpuprofile keeps a profile, URL=http://localhost:4602/ takes the development server, where that has names in it.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ids = (process.argv[2] ?? 'airstrike,machinegun,tesla,laser').split(','), NEXT = process.env.NEXT ?? 'resupply';
const home = process.env.PAGE ? resolve(process.env.PAGE) : fileURLToPath(new URL('../dist/index.html', import.meta.url)), page_ = readFileSync(home);
const host = createServer((req, res) => {
  if (!/^\/voices\/[\w.-]+$/.test(req.url)) { res.setHeader('content-type', 'text/html; charset=utf-8').end(page_); return; }
  try { res.setHeader('content-type', 'audio/mpeg').end(readFileSync(dirname(home) + req.url)); } catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((up) => host.once('listening', up));
const args = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args });
const all = JSON.parse(readFileSync(new URL('../src/data/stratagems.json', import.meta.url), 'utf8')), owned = (all.stratagems ?? all).map((s) => s.id);
for (const id of ids) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 763 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
  page.setDefaultTimeout(240_000);
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await page.addInitScript((owned) => {
    localStorage.setItem('ship-master', JSON.stringify({ slips: 0, mission: 10, open: 10, owned }));
    const n = { pipelines: 0, mb: 0, chip: 0 }, made = window.made = [];
    if (typeof GPUDevice === 'undefined') return;
    const d = GPUDevice.prototype, wrap = (o, name, f) => { const was = o[name]; o[name] = function (...a) { f(...a); return was.apply(this, a); }; };
    for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) wrap(d, name, (o) => { n.pipelines++; made.push(o.label ?? ''); });
    for (const [o, name] of [...['submit', 'writeBuffer', 'writeTexture', 'copyExternalImageToTexture'].map((k) => [GPUQueue.prototype, k]), ...['createCommandEncoder', 'createBuffer'].map((k) => [d, k]), [GPUCanvasContext.prototype, 'getCurrentTexture']]) { const was = o[name]; o[name] = function (...a) { const from = performance.now(); try { return was.apply(this, a); } finally { n.chip += performance.now() - from; } }; } // waiting for the chip, which is slow here and not on a phone
    wrap(d, 'createTexture', (o) => { const s = o.size, w = s.width ?? s[0], h = s.height ?? s[1] ?? 1; n.mb += (w * h * (s.depthOrArrayLayers ?? s[2] ?? 1) * (o.sampleCount ?? 1) * (/16float/.test(o.format) ? 8 : 4)) / 1e6; });
    for (const p of [GPURenderPassEncoder.prototype, GPURenderBundleEncoder.prototype]) for (const name of ['draw', 'drawIndexed']) p[name] = () => {};
    const jobs = ['run', 'load', 'cart', 'drill', 'rearm', 'wire', 'mines', 'clone', 'pack', 'pedal', 'stink', 'race', 'confetti', 'stash', 'flyby', 'core', 'fluid', 'spin', 'fold', 'fling', 'sheet', 'cram', 'sew', 'spear', 'pump', 'bell', 'feed', 'seek', 'zero', 'prism', 'stow', 'frank', 'ferry', 'lift'];
    window.jobOf = (g) => { for (const k of jobs) if (g?.[k]) return g[k]; return null; };
    window.rows = [];
    let back = 0, last = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => raf((now) => {
      const was = { ...n }, a = performance.now(), job = window.jobOf(window.shift);
      if (job?.ready && job.salute) job.salute(); // the flag waits for that
      f(now);
      const js = performance.now() - a - (n.chip - was.chip), decided = job && !!(job.ended || job.told);
      if (job) back = 0; else if (!back) back = now;
      const part = !job || !window.shift ? (now - back < 1100 ? '3 way back' : window.shift?.rest != null ? '4 breather' : '5 console') : decided ? '2 result' : '1 playing';
      if (window.rows.at(-1)?.now === now) { const r = window.rows.at(-1); r.js += js; r.pipelines += n.pipelines - was.pipelines; r.mb += n.mb - was.mb; r.made.push(...made.splice(0)); } // two loops in the same frame
      else { window.rows.push({ now, gap: now - last, part, js, pipelines: n.pipelines - was.pipelines, mb: n.mb - was.mb, made: made.splice(0) }); last = now; }
    });
  }, owned);
  await page.goto(process.env.URL ?? `http://127.0.0.1:${host.address().port}/`);
  await page.waitForSelector('#ftl.ready'); await page.locator('#ftl-go').tap(); await page.locator('.launch button').tap(); await page.locator('.plunge').tap(); await page.waitForSelector('.card');
  await page.locator('.begin').tap(); await page.waitForSelector('.sheet', { state: 'detached' });
  await page.evaluate((i) => { window.shift.active.stratagemId = i; }, id);
  await page.waitForTimeout(6000); // its place gets built now
  await page.evaluate((i) => document.querySelector(`[data-id=${i}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }), id); await page.waitForTimeout(300);
  await page.locator(`[data-id=${id}] .face`).tap();
  await page.waitForFunction(() => window.jobOf(window.shift)?.time > 0.5);
  await page.evaluate((i) => { window.rows.length = 0; window.shift.active.stratagemId = i; }, NEXT);
  let cdp; if (process.env.PROFILE) { cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  await page.waitForFunction(() => window.rows.at(-1)?.part.startsWith('5') && window.rows.filter((r) => r.part.startsWith('5')).length > 150);
  if (cdp) writeFileSync(process.env.PROFILE, JSON.stringify((await cdp.send('Profiler.stop')).profile));
  const rows = await page.evaluate(() => window.rows);
  console.log(`\n${id}, then ${NEXT}`);
  for (const part of [...new Set(rows.map((r) => r.part))].sort()) {
    const r = rows.filter((x) => x.part === part), top = (k) => r.map((x) => Math.round(x[k])).sort((a, b) => b - a).slice(0, 5).join('/'), sum = (k) => Math.round(r.reduce((a, x) => a + x[k], 0));
    console.log(`  ${part.slice(2).padEnd(9)} frames ${String(r.length).padStart(4)}  js ${top('js').padEnd(20)} over 25 ms: ${String(r.filter((x) => x.js > 25).length).padStart(3)}  gaps ${top('gap').padEnd(24)} pipelines ${String(sum('pipelines')).padStart(3)}  MB ${sum('mb')}`);
    if (process.env.NAMES && !part.startsWith('1')) for (const x of r) if (x.js > 20 || x.made.length) console.log(`     frame ${r.indexOf(x)}: js ${Math.round(x.js)}  ${x.made.join(' ')}`);
  }
  await page.context().close();
}
await browser.close(); host.close();
