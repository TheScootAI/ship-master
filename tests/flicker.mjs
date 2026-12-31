// Looks for the dots that make the screen flash: node tests/flicker.mjs [id,id] [frames]. Needs npm run dev -- --port 4602.
// film [id,id|all] [from] [frames]: flashes that last one frame. visit [id,id]: whether anything looks different after the next room was built. Without either:
// nan: how many values were no number at all, which must be 0. most: the brightest one. Nothing is played, only watched.
import { chromium } from 'playwright-core';
const [which, frames = 40] = process.argv.slice(2);
const args = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args });
const page = await browser.newPage({ viewport: { width: 390, height: 763 } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|404|No available/.test(m.text()) && console.log(m.text().slice(0, 300)));
await page.goto(`${process.env.URL ?? 'http://localhost:4602/tests/flicker.html'}?ratio=${process.env.RATIO ?? 1}`);
await page.waitForFunction(() => window.ready); await page.evaluate(() => window.begin());
const all = await page.evaluate(() => window.list()), [part, of] = (process.env.PART ?? '0/1').split('/').map(Number);
if (which === 'visit') { // stands still while places come and go: node tests/flicker.mjs visit [id,id]
  page.on('console', (m) => m.type() === 'info' && console.log(m.text()));
  const found = await page.evaluate((ids) => window.visit(ids), (process.argv[3] ?? 'laser,machinegun,sentry,tesla,mines,resupply,mortar,rearm,hellbomb,reinforce,hmg,confetti,laser').split(','));
  console.log(found.length ? found.join('\n') : 'nothing flickers'); await browser.close(); process.exit(found.length ? 1 : 0);
}
if (which === 'film') { // node tests/flicker.mjs film [id,id|all] [from] [frames]. SHOTS=1 keeps the three frames around the worst one of each
  const [, , , ids = 'all', from = 3, count = 60] = process.argv;
  for (const id of ids === 'all' ? all.filter((_, i) => i % of === part) : ids.split(',')) {
    try {
      const rows = await page.evaluate((a) => window.film(...a), [id, +from, +count, !!process.env.SHOTS]);
      console.log(id.padEnd(18), rows.map((r) => `${r.wide} (${r.much}) at ${r.t}s ${r.at}`).join(' | '));
      if (process.env.SHOTS) { const { mkdirSync, writeFileSync } = await import('node:fs'); mkdirSync('shots', { recursive: true }); rows[0]?.shots.forEach((s, i) => writeFileSync(`shots/flicker-${id}-${i}.png`, Buffer.from(s.split(',')[1], 'base64'))); }
    } catch (e) { console.log(id, 'FAILED', e.message.split('\n')[0].slice(0, 200)); }
  }
  await browser.close(); process.exit();
}
let bad = 0;
for (const id of which && which !== 'all' ? which.split(',') : all.filter((_, i) => i % of === part)) {
  try {
    const rows = await page.evaluate(([i, n]) => window.play(i, n), [id, +frames]), worst = rows.filter((r) => r.nan), most = rows.reduce((a, b) => (b.most > a.most ? b : a));
    bad += worst.length;
    console.log(id, 'frames', rows.length, 'with nan', worst.length, worst.slice(0, 5).map((r) => `${r.t}s:${r.nan}@${r.where}`).join(' '), 'most', most.most, `${most.t}s@${most.where}`, 'usually', rows.map((r) => r.most).sort((a, b) => a - b)[rows.length >> 1], 'least', Math.min(...rows.map((r) => r.least)));
  } catch (e) { bad++; console.log(id, 'FAILED', e.message.split('\n')[0].slice(0, 200)); }
}
await browser.close();
process.exit(bad ? 1 : 0);
