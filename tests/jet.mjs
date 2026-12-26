// Saves pictures of Eagle-1's jet: node tests/jet.mjs <name> <wiki,chase,top,below,side,front,back,under,nose,engine,bay> [pixels]. Needs the development server (npm run dev -- --port 4602).
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const [name, views, size = 1100] = process.argv.slice(2), names = views.split(',');
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'] });
const page = await browser.newPage({ viewport: { width: +size, height: +size } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|404|No available/.test(m.text()) && console.log(m.text().slice(0, 500)));
await page.goto(process.env.URL ?? 'http://localhost:4602/tests/jet.html');
await page.waitForFunction(() => window.ready);
const shots = await page.evaluate(([n, w]) => window.shoot(n, w), [names, +size]);
mkdirSync('shots', { recursive: true });
shots.forEach((s, i) => writeFileSync(`shots/${name}-${names[i]}.png`, Buffer.from(s.split(',')[1], 'base64')));
await browser.close();
