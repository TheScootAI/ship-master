// Works out how crowded it is around every part of your ship, which takes a phone too long: run it again after a change to src/scene/destroyer.ts.
// npm run dev -- --port 4602, then: CHROME=<path of chrome> URL=http://localhost:4602 node tools/bake-ship.mjs
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' }), page = await browser.newPage();
await page.goto(`${process.env.URL ?? 'http://localhost:4602'}/tests/look.html`);
const { url, ...box } = await page.evaluate(async () => {
  const { crowd } = await import('/src/scene/plating.ts'), { destroyer } = await import('/src/scene/destroyer.ts');
  // Slices of the ship from front to back, twelve in a row: first how crowded it is close by, and under that how it is further off.
  const k = crowd([destroyer()], 0.095), { width: W, height: H, depth: D, data } = k.map.image, across = 12, rows = Math.ceil(D / across), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W * across; c.height = H * rows * 2;
  const d = new ImageData(c.width, c.height); d.data.fill(255);
  for (let i = 0; i < W * H * D; i++) for (const q of [0, 1]) { const x = i % W, y = ((i / W) | 0) % H, z = (i / (W * H)) | 0, at = (((((z / across) | 0) + q * rows) * H + y) * c.width + (z % across) * W + x) * 4; d.data[at] = d.data[at + 1] = d.data[at + 2] = data[i * 2 + q]; }
  g.putImageData(d, 0, 0);
  return { url: c.toDataURL('image/webp', 0.62), low: k.low.toArray(), size: k.size.toArray(), cell: k.cell, W, H, D };
});
writeFileSync('src/textures/ship-crowd.webp', Buffer.from(url.split(',')[1], 'base64'));
console.log(JSON.stringify(box), 'goes into CROWD in src/scene/skytex.ts');
await browser.close();
