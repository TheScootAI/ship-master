// The nudge to add the game to the Home Screen, as different phones see it, from the built page. Usage: npm run build && node tests/home.mjs
// No browser here is a real iPhone's: this checks what is shown to whom, not Safari itself. Pictures go to shots/home-*.png.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
const dist = new URL('../dist/', import.meta.url), shots = new URL('../shots/', import.meta.url).pathname;
mkdirSync(shots, { recursive: true });
const TYPES = { html: 'text/html; charset=utf-8', png: 'image/png', webmanifest: 'application/manifest+json', mp3: 'audio/mpeg' };
const server = createServer((req, res) => {
  const name = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html';
  try { const file = readFileSync(new URL(name, dist)); res.setHeader('content-type', TYPES[name.split('.').pop()]); res.end(file); } catch { res.statusCode = 404; res.end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/?planet=Mox`;
const IPHONE = (rest) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${rest}`;
const PHONES = {
  ios27: [IPHONE('Version/27.1 Mobile/15E148 Safari/604.1'), 390, 700, [/lines left of the address/, /Tap Share/, /View More/, /Add to Home Screen, then Add/]],
  ios27small: [IPHONE('Version/27.1 Mobile/15E148 Safari/604.1'), 320, 480, [/lines left of the address/, /Tap Share/, /View More/, /Add to Home Screen, then Add/]],
  ios26: [IPHONE('Version/26.4 Mobile/15E148 Safari/604.1'), 390, 700, [/dots right of the address/, /Tap Share/, /View More/, /Add to Home Screen, then Add/]],
  ios18: [IPHONE('Version/18.6 Mobile/15E148 Safari/604.1'), 375, 640, [/Share in the bar below/, /Scroll down/, /Tap Add/]],
  chromeios: [IPHONE('CriOS/143.0.0.0 Mobile/15E148 Safari/604.1'), 390, 700, [/end of the address bar/, /View More/, /Add to Home Screen/]],
  inapp: [IPHONE('Mobile/15E148 Instagram 400.0'), 390, 700, [/in Safari/, /lines beside/, /View More/, /Add to Home Screen/]],
  android: ['Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', 412, 780, [/browser’s menu/, /Add to Home screen/]],
};
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--disable-3d-apis'] });
const errors = [];
async function open(userAgent, width, height, first) {
  const ctx = await browser.newContext({ userAgent, viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message));
  if (first) await page.addInitScript(first);
  await page.goto(url);
  return page;
}
for (const [name, [agent, w, h, wanted]] of Object.entries(PHONES)) {
  const page = await open(agent, w, h, name === 'ios26' ? () => localStorage.setItem('ship-master', '{"slips":120}') : undefined);
  const nudge = page.locator('#ftl-home'), sheet = page.locator('#home-steps');
  await nudge.waitFor();
  const box = await nudge.boundingBox(), go = await page.locator('#ftl-go').boundingBox();
  assert.ok(box.y >= go.y + go.height && box.y + box.height <= h && box.x >= 0 && box.x + box.width <= w, `${name}: the nudge does not fit`);
  await page.screenshot({ path: `${shots}home-${name}-nudge.png` });
  await nudge.tap();
  const steps = await sheet.locator('li').allInnerTexts();
  assert.equal(steps.length, wanted.length, name);
  wanted.forEach((w, i) => assert.match(steps[i], w, name));
  assert.equal(await page.locator('.kept').isVisible(), name === 'ios26', `${name}: the line about slips`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${shots}home-${name}.png` });
  const card = await page.evaluate(() => { const e = document.querySelector('#home-steps > div'); return [e.scrollHeight, e.clientHeight, e.scrollWidth, e.clientWidth]; });
  assert.ok(card[2] <= card[3], `${name}: the steps are cut off at the side`);
  assert.ok(card[0] <= card[1], `${name}: the steps do not fit, ${card[0]} in ${card[1]}`);
  await sheet.locator('button').tap();
  assert.ok(await sheet.isHidden(), `${name}: the steps stay up`);
  await page.waitForSelector('#ftl.ready'); await page.locator('#ftl-go').tap(); // and the game starts as ever
  await page.waitForSelector('.launch button');
  await page.waitForSelector('#ftl', { state: 'detached' });
  await page.context().close();
}
// Nobody is told to do what they have done, or what they cannot do.
const quiet = async (why, page) => { await page.waitForSelector('#ftl-go'); assert.ok(await page.locator('#ftl-home').isHidden(), why); await page.context().close(); };
await quiet('from the Home Screen on an iPhone', await open(PHONES.ios27[0], 390, 844, () => Object.defineProperty(navigator, 'standalone', { value: true })));
await quiet('from the Home Screen on Android', await open(PHONES.android[0], 412, 860, () => { const real = window.matchMedia.bind(window); window.matchMedia = (q) => (q.includes('display-mode') ? { matches: true } : real(q)); }));
await quiet('on a computer', await open('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', 1200, 800));
// From the Home Screen an iPhone starts the page one status bar short (812 of 874) and hands over the rest when html is taller than that. No browser here does
// either, so this plays the phone's part: html has to ask, a phone that never answers may cut nothing off, and everything follows once the page grows.
{
  const asks = (page) => page.evaluate(() => getComputedStyle(document.documentElement).minHeight);
  const tab = await open(PHONES.ios27[0], 402, 812);
  assert.equal(await asks(tab), '0px', 'a page in the browser asks for more than it can show');
  await tab.context().close();
  const page = await open(PHONES.ios27[0], 402, 812), cdp = await page.context().newCDPSession(page), HOME = '(display-mode:standalone),(display-mode:fullscreen)';
  await page.route('**/?planet=*', async (route) => { // Chrome can't pretend to be started from the Home Screen, so the page is told that it always is
    const body = await (await route.fetch()).text(); assert.ok(body.includes(`@media ${HOME}{html{`), 'no rule for the Home Screen'); await route.fulfill({ body: body.replace(`@media ${HOME}{html{`, '@media all{html{'), contentType: 'text/html' });
  });
  await page.reload();
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 62, bottom: 34 } });
  assert.equal(await asks(page), '812px', 'from the Home Screen html does not ask for the whole screen'); // 100lvh: 812 here, 874 on that iPhone
  await page.addStyleTag({ content: 'html { min-height: 874px !important; }' });
  const fills = async (what, h, ...parts) => {
    await page.waitForTimeout(100);
    const at = await page.evaluate((parts) => { scrollTo(0, 99); return ['html', 'body', '#root', ...parts].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.bottom)]; }); }, parts);
    for (const [q, top, bottom] of at.slice(1)) assert.deepEqual([top, bottom], [0, h], `${what}: ${q} goes from ${top} to ${bottom}, not from 0 to ${h}`);
  };
  await fills('short', 812, '#ftl', '#ftl-sky');
  await page.setViewportSize({ width: 402, height: 874 });
  await fills('grown', 874, '#ftl', '#ftl-sky');
  await page.waitForSelector('#ftl.ready'); await page.locator('#ftl-go').tap();
  await page.waitForSelector('#ftl', { state: 'detached' });
  await fills('the bridge', 874, '.console', 'canvas.bridge');
  await page.setViewportSize({ width: 402, height: 812 }); // and if it never grows, the game is as it was
  await fills('the bridge, short', 812, '.console', 'canvas.bridge');
  await page.context().close();
}
// Android's own question comes up in place of the steps.
{
  const page = await open(PHONES.android[0], 412, 780);
  await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.asked = true; }; dispatchEvent(e); });
  await page.locator('#ftl-home').tap();
  assert.ok(await page.evaluate(() => window.asked) && await page.locator('#home-steps').isHidden(), 'Android is not asked');
  await page.evaluate(() => dispatchEvent(new Event('appinstalled')));
  assert.ok(await page.locator('#ftl-home').isHidden(), 'the nudge stays after installing');
  // What the phone reads to make the icon and open it full screen.
  const cdp = await page.context().newCDPSession(page), { errors: bad, data } = await cdp.send('Page.getAppManifest'), { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(bad, []); assert.deepEqual(installabilityErrors.map((e) => e.errorId).filter((e) => e !== 'in-incognito'), []);
  assert.equal(JSON.parse(data).display, 'fullscreen');
  assert.equal(await page.locator('meta[name=apple-mobile-web-app-capable]').getAttribute('content'), 'yes');
}
assert.deepEqual(errors, []);
console.log('ok  home: every phone gets its own steps, and the nudge is gone once the game runs from the Home Screen');
await browser.close(); server.close();
