// Collects the shaders of every place, so that a phone can prepare them in the background (src/scene/ahead.ts): node tools/shaders.mjs [place,place]
// Needs npm run build before it, because three.js numbers the functions in a shader and the built page has numbers of its own, and again after it. Run it after changing how anything looks: what is out of date does no harm, but it does not help either.
// `--check` writes nothing and says which places are out of date. About 4 minutes for all of them. A place that FAILED, because the browser gave up, has to be done again by name.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { gunzipSync, gzipSync } from 'node:zlib';

const ALL = 'race,bay,range,hall,workshop,silo,vat,packing,gym,den,office,stash,airshow,armory,lab,gallery,yard,rotunda,rocketyard,brightroom,testdeck,springshop,commune,irongym,well,magazine,tunnel,lightbench,sewing,pen,pumproom,study,midway,ring,washbay,testbay,depot,gunbench,proving,canbench,space,frank,ferry,heat,daylight,hangar,lift';
const check = process.argv.includes('--check'), places = (process.argv.slice(2).find((a) => !a.startsWith('--')) ?? ALL).split(',');
const file = (place) => new URL(`../src/shaders/${place}.json.gz`, import.meta.url);

/** In the page: writes down everything a pipeline is made from. */
function listen() {
  window.made = [];
  const d = GPUDevice.prototype, wrap = (name, note) => { const was = d[name]; d[name] = function (o) { const kept = note?.(o), out = was.call(this, o); if (kept !== undefined) out.from = kept; return out; }; };
  const plain = (o) => JSON.parse(JSON.stringify(o));
  wrap('createShaderModule', (o) => o.code);
  wrap('createBindGroupLayout', (o) => plain(o.entries));
  wrap('createPipelineLayout', (o) => [...o.bindGroupLayouts].map((l) => l.from));
  const stage = (s) => s && { ...s, module: s.module.from };
  const note = (o) => { window.made.push(plain({ ...o, label: undefined, layout: typeof o.layout === 'string' ? null : o.layout.from, vertex: stage(o.vertex), fragment: stage(o.fragment) })); };
  wrap('createRenderPipeline', note); wrap('createRenderPipelineAsync', note);
  for (const q of [GPURenderPassEncoder.prototype, GPURenderBundleEncoder.prototype]) for (const n of ['draw', 'drawIndexed']) q[n] = () => {}; // nobody looks at the picture
}

/** Every text once, and the rest as numbers that point to them. */
function pack(pipes) {
  const texts = [], layouts = [], at = (list, x) => { const s = JSON.stringify(x); let i = list.indexOf(s); if (i < 0) i = list.push(s) - 1; return i; };
  const packed = pipes.map((p) => ({ ...p, layout: p.layout?.map((l) => at(layouts, l)) ?? null, vertex: { ...p.vertex, module: at(texts, p.vertex.module) }, fragment: p.fragment && { ...p.fragment, module: at(texts, p.fragment.module) } }));
  return { texts: texts.map((t) => JSON.parse(t)), layouts: layouts.map((l) => JSON.parse(l)), pipes: packed };
}

const host = createServer((req, res) => { try { res.setHeader('content-type', req.url === '/' ? 'text/html; charset=utf-8' : 'application/octet-stream').end(readFileSync(new URL(`../dist${req.url === '/' ? '/index.html' : req.url}`, import.meta.url))); } catch { res.writeHead(404).end(); } }).listen(0, '127.0.0.1');
await new Promise((up) => host.once('listening', up));
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'] });
let old = 0;
async function collect(place) {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 763 } }); page.setDefaultTimeout(120_000);
  await page.addInitScript(listen);
  await page.goto(`http://127.0.0.1:${host.address().port}/`); await page.waitForSelector('#ftl.ready'); await page.waitForTimeout(500);
  const bridge = new Set((await page.evaluate(() => window.made.splice(0))).map((p) => JSON.stringify(p)));
  await page.evaluate((q) => window.bridge.warmUp(q), place);
  const seen = new Set(), pipes = (await page.evaluate(() => window.made)).filter((p) => { const s = JSON.stringify(p), is = !bridge.has(s) && !seen.has(s); seen.add(s); return is; });
  await page.close();
  const text = JSON.stringify(pack(pipes)); let was = '';
  try { was = gunzipSync(readFileSync(file(place))).toString(); } catch { /* a new place */ }
  if (was !== text) { old++; if (!check) writeFileSync(file(place), gzipSync(text, { level: 9 })); }
  console.log(`${place}: ${pipes.length} pipelines${was === text ? '' : check ? ', OUT OF DATE' : ', written'}`);
}
const line = [...places];
await Promise.all([0, 1, 2].map(async () => { while (line.length) { const p = line.shift(); try { await collect(p); } catch (e) { console.log(`${p} FAILED ${e.message.split('\n')[0]}`); process.exitCode = 1; } } }));
await browser.close(); host.close();
if (check && old) { console.log(`${old} out of date: node tools/shaders.mjs`); process.exitCode = 1; }
