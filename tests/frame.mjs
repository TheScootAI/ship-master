// What one frame of every mini-game asks for, as it is really played: node tests/frame.mjs [id,id] [seconds]. Needs npm run dev -- --port 4602.
// js: ms the page works on a frame, middle and 95%. draws, ktris: what the chip is told to draw. mdots: million dots of pictures drawn into, shadow: the same for shadow maps.
// kb and writes: what is sent to the chip. late: programs made during the game, which is what makes it stutter. Counts hold for any phone, the times only compare with each other.
// Nothing is really drawn, so the chip that is missing here does not get in the way. PROFILE=file.cpuprofile keeps a profile, OUT=file.json the numbers.
import { chromium } from 'playwright-core';
const [which, seconds = 6] = process.argv.slice(2);
const args = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args });
const load = async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 763 } });
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|404|No available/.test(m.text()) && console.log(m.text().slice(0, 300)));
  await page.goto(`${process.env.URL ?? 'http://localhost:4602/tests/frame.html'}?ratio=${process.env.RATIO ?? 2}`);
  await page.waitForFunction(() => window.ready); await page.evaluate(() => window.begin()); return page;
};
let page = await load();
const ids = which && which !== 'all' ? which.split(',') : ['bridge', ...(await page.evaluate(() => window.list()))], rows = [];
let cdp; if (process.env.PROFILE) { cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
for (const id of ids) {
  try { const r = await page.evaluate(([i, s]) => window.play(i, s), [id, +seconds]); rows.push(r); console.log(Object.entries(r).map(([k, v]) => `${k} ${v}`).join('  ')); } catch (e) { console.log(id, 'FAILED', e.message.split('\n')[0].slice(0, 200)); }
}
if (cdp) (await import('node:fs')).writeFileSync(process.env.PROFILE, JSON.stringify((await cdp.send('Profiler.stop')).profile));
if (process.env.OUT) (await import('node:fs')).writeFileSync(process.env.OUT, JSON.stringify(rows, null, 1));
await browser.close();
