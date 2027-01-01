// What gets its shaders only while somebody plays: node tests/played.mjs bell,sew [auto,rough]. Needs npm run dev -- --port 4602.
// Each of those can stop the picture on a phone. late.mjs touches nothing, so it never sees what only a good or a clumsy player gets to see. Names as in look.mjs.
// Nothing is really drawn, so a mini-game takes about half a minute. SECONDS=40 plays longer, WORKERS=2 is easier on the computer.
import { chromium } from 'playwright-core';
const jobs = process.argv[2].split(',').flatMap((id) => (process.argv[3] ?? 'auto,rough').split(',').map((steer) => [id, steer])), seconds = +(process.env.SECONDS ?? 45);
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'] });
let bad = 0;
await Promise.all(Array.from({ length: +(process.env.WORKERS ?? 4) }, async () => { for (let job; (job = jobs.shift());) {
  const [id, steer] = job, page = await browser.newPage({ viewport: { width: 390, height: 763 } });
  page.on('pageerror', (e) => console.log(id, 'PAGE ERROR', e.message.slice(0, 200)));
  await page.addInitScript(() => {
    const d = GPUDevice.prototype, late = (window.late = []); let frame = 0, now = ''; window.STEP = 0.2;
    for (const p of [GPURenderPassEncoder.prototype, GPURenderBundleEncoder.prototype]) for (const name of ['draw', 'drawIndexed']) p[name] = () => {};
    const hook = () => { const r = window.stageOf?.()?.renderer; if (!r || r.hooked) return; r.hooked = true; const was = r.renderObject; r.renderObject = function (o, ...a) { now = o; return was.call(this, o, ...a); }; };
    for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) { const was = d[name]; d[name] = function (o) { if (window.playing) { const chain = []; for (let q = now; q; q = q.parent) chain.push((q.name || q.type) + (q.parent ? '#' + q.parent.children.indexOf(q) : '')); late.push(`   ${(frame * window.STEP).toFixed(1)} s ${o.label} ${chain.slice(0, 4).join(' < ')}`); } return was.call(this, o); }; }
    HTMLCanvasElement.prototype.toDataURL = function () { frame++; hook(); return ''; };
  });
  await page.goto(process.env.URL ?? 'http://localhost:4602/tests/look.html'); await page.waitForFunction(() => window.ready);
  const late = await page.evaluate(async ([strike, steer, n]) => { await window.shoot({ w: 390, h: 763, ratio: 1, strike, level: 'standard', seed: 3, steer, times: Array.from({ length: n }, (_, i) => i * 0.2) }); return window.late; }, [id, steer, Math.round(seconds / 0.2)]).catch((e) => [`   FAILED ${e.message.slice(0, 300)}`]);
  bad += late.length; console.log(`${id} ${steer}: ${late.length || 'nothing'} late\n${late.join('\n')}`.trimEnd()); await page.close();
} }));
await browser.close(); process.exit(bad ? 1 : 0);
