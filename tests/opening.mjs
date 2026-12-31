// How long each place takes to open the first time: node tests/opening.mjs [place,place] [webgl]. Needs npm run dev -- --port 4602.
// The place `home` is the squad coming home: how smooth it is while Frank docks, and with AHEAD=1 when all of it was built before.
// `cost` is what one finished frame of a few places costs. RATIO=1 draws coarser pictures, which is quicker here.
// AHEAD=1 builds them bit by bit instead, as the bridge does during a call. PROFILE=file.cpuprofile keeps a profile.
import { chromium } from 'playwright-core';
const ALL = 'bay,range,hall,workshop,silo,vat,packing,gym,den,race,office,stash,airshow,armory,lab,gallery,yard,rotunda,well,magazine,depot,gunbench,canbench,frank,heat,daylight,hangar,lift';
const [which, api] = process.argv.slice(2), places = (which || ALL).split(',');
const args = api === 'webgl' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args });
const page = await browser.newPage({ viewport: { width: 390, height: 763 } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|404|No available/.test(m.text()) && console.log(m.text().slice(0, 300)));
await page.goto(process.env.URL ?? `http://localhost:4602/tests/opening.html?ratio=${process.env.RATIO ?? 2}`);
await page.waitForFunction(() => window.ready);
if (process.env.PROFILE) { const s = await page.context().newCDPSession(page); globalThis.cdp = s; await s.send('Profiler.enable'); await s.send('Profiler.setSamplingInterval', { interval: 500 }); }
console.log(JSON.stringify(await page.evaluate(() => window.begin())));
console.log('not where the list says:', await page.evaluate(() => window.lost()));
if (which === 'cost') { console.log(JSON.stringify(await page.evaluate(() => window.cost()))); await browser.close(); process.exit(0); }
if (which === 'home') { for (const ready of [process.env.AHEAD === '1']) console.log(JSON.stringify(await page.evaluate((r) => window.home(r), ready))); await browser.close(); process.exit(0); }
const rows = [];
if (globalThis.cdp) await cdp.send('Profiler.start');
for (const p of places) { const r = await page.evaluate(([q, how]) => window[how](q), [p, process.env.AHEAD ? 'ahead' : 'open']); rows.push(r); console.log(Object.entries(r).map(([k, v]) => `${k} ${v}`).join('  ')); }
if (globalThis.cdp) (await import('node:fs')).writeFileSync(process.env.PROFILE, JSON.stringify((await cdp.send('Profiler.stop')).profile));
const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
if (!process.env.AHEAD) console.log(`all: js ${sum('js')}  chip ${sum('chip')}  pipelines ${sum('pipelines')}  modules ${sum('modules')}`);
await browser.close();
