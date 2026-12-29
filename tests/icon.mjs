// Saves the ship for the icon: node tests/icon.mjs <shots.json> <folder> [pixels]. Needs the development server (npm run dev -- --port 4602).
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [list, folder, size = 1024] = process.argv.slice(2), shots = JSON.parse(readFileSync(list, 'utf8')), names = Object.keys(shots);
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'] });
const page = await browser.newPage({ viewport: { width: +size, height: +size } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|404|No available/.test(m.text()) && console.log(m.text().slice(0, 500)));
await page.goto('http://localhost:4602/tests/icon.html');
await page.waitForFunction(() => window.ready);
const out = await page.evaluate(([s, w]) => window.shoot(s, w), [Object.values(shots), +size]);
mkdirSync(folder, { recursive: true });
out.forEach((s, i) => writeFileSync(`${folder}/${names[i]}.png`, Buffer.from(s.split(',')[1], 'base64')));
await browser.close();
