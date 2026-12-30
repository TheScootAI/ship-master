// node rec.mjs '<json>'   Films one piece of the real game, one frame at a time. See clips.mjs for the pieces.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
const c = { w: 432, h: 768, ratio: 2.5, fps: 30, seed: 5, level: 'standard', how: 'auto', every: 1, planet: 'Mox', ...JSON.parse(process.argv[2]) };
const OUT = c.out ?? '/home/user/film/clips'; mkdirSync(OUT, { recursive: true });
const SAVED = { slips: 48250, mission: 7, open: 10, owned: JSON.parse(readFileSync(new URL('../../src/data/stratagems.json', import.meta.url))).map((s) => s.id), taught: 9, level: c.level, done: 20, copies: {}, ...(c.saved ?? {}) };
const voices = new Map(readdirSync(new URL('../../src/voices/', import.meta.url)).filter((f) => f.endsWith('.mp3')).map((f) => [f, statSync(new URL(`../../src/voices/${f}`, import.meta.url)).size]));
for (const f of readdirSync(new URL('../../src/horns/', import.meta.url)).filter((f) => f.endsWith('.mp3'))) voices.set(`HORN-${f}`, statSync(new URL(`../../src/horns/${f}`, import.meta.url)).size);
const bySize = new Map(); for (const [f, n] of voices) bySize.set(n, [...(bySize.get(n) ?? []), f.replace('.mp3', '')]);
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--hide-scrollbars', `--force-device-scale-factor=${c.ratio}`] });
const ctx = await browser.newContext({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: c.ratio, isMobile: true, hasTouch: true });
await ctx.addInitScript(({ saved }) => { try { if (!localStorage.getItem('ship-master')) localStorage.setItem('ship-master', JSON.stringify(saved)); } catch {} Object.defineProperty(navigator, 'gpu', { value: undefined }); }, { saved: SAVED });
await ctx.addInitScript(readFileSync(new URL('./clock.js', import.meta.url), 'utf8'));
const page = await ctx.newPage(); page.setDefaultTimeout(240000);
page.on('pageerror', (e) => console.log('PAGE', e.message)); page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log('LOG', m.text().slice(0, 300)));
const cdp = await ctx.newCDPSession(page), t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), c.name, ...a);
await page.goto(`http://localhost:4602/index.html?planet=${c.planet}`);
const css = [c.css, c.captions ? '' : '.caption,.captions{display:none!important}'].join('\n'); if (css.trim()) await page.addStyleTag({ content: css });
await page.evaluate((s) => { window.CAM.sizes = new Set(s); window.CAM.mute = (n) => window.CAM.sizes.has(n); window.RATIO = 0.25; dispatchEvent(new Event('resize')); }, [...voices.values()]);
await page.evaluate(async () => { window.PILOT = await import('/tools/trailer/pilots.ts'); });
const dt = 1000 / c.fps;
const tick = (n = 1) => page.evaluate(async ([n, dt]) => { for (let i = 0; i < n; i++) { window.CAM.step(dt); await window.CAM.settle(); } }, [n, dt]);
const until = async (f, arg, most = 4000) => { const a = Date.now(); for (let i = 0; i < most; i++) { if (await page.evaluate(f, arg)) return true; await tick(1); if (process.env.DEBUG && i % 20 === 19) say('waiting', String(f).slice(0, 60), i, ((Date.now() - a) / (i + 1)).toFixed(0) + ' ms a tick'); } throw new Error('never: ' + f); };
let ff = null, frames = 0, from = null; const marks = [];
const shot = async () => { const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: c.every > 1 ? 80 : 95, optimizeForSpeed: true }); return Buffer.from(data, 'base64'); };
const sharp = (r) => page.evaluate((r) => { window.RATIO = r; dispatchEvent(new Event('resize')); }, r);
const film = async () => { if (from === null) { await sharp(c.sharp ?? c.ratio); await tick(1); from = await page.evaluate(() => window.CAM.now()); }
  if (process.env.DEBUG && frames % 5 === 0) say('frame', frames);
  if (frames % c.every === 0) { const b = await shot(); if (c.every > 1) writeFileSync(`${OUT}/${c.name}-${String(frames).padStart(5, '0')}.jpg`, b);
    else { ff ??= spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(c.fps), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-pix_fmt', 'yuv420p', `${OUT}/${c.name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }); if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r)); } }
  frames++; };
const end = async () => { const to = await page.evaluate(() => window.CAM.now()); if (ff) { ff.stdin.end(); await new Promise((r) => ff.on('close', r)); }
  const said = (await page.evaluate(() => window.CAM.said)).filter((s) => s.t >= from - 3000 && s.t <= to).map((s) => ({ at: +((s.t - from) / 1000).toFixed(3), is: bySize.get(s.bytes) ?? s.bytes }));
  const pcm = await page.evaluate(([a, b]) => window.CAM.tape(a, b), [from, to]);
  if (pcm) { const d = Buffer.from(pcm, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); writeFileSync(`${OUT}/${c.name}.wav`, Buffer.concat([h, d])); }
  const seen = await page.evaluate(() => window.SEEN ?? []).catch(() => []); writeFileSync(`${OUT}/${c.name}.json`, JSON.stringify({ clip: c, seconds: frames / c.fps, said, marks, seen })); say('done', frames, 'frames'); await browser.close(); };
const game = (f, a) => page.evaluate(f, a);

await page.waitForSelector('#ftl.ready', { timeout: 200000 }); say('loaded');
await page.evaluate(() => window.CAM.hold());
const click = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); e.click(); return true; }, sel);
const api = { sharp,  page, c, tick, until, film, click, game, say, marks, frame: () => frames, filmFor: async (s, f) => { for (let i = 0; i < Math.round(s * c.fps); i++) { if (f) await f(i / c.fps, i); await film(); await tick(1); } } };
if (c.scene) { const { SCENES } = await import('./scenes.mjs'); await SCENES[c.scene](api); await end(); process.exit(0); }
// One mini-game from the Codes screen
await click('#ftl-go'); await until(() => !!document.querySelector('.launch button:not([disabled])')); await tick(20);
await click('.launch button'); await until(() => !!document.querySelector('.plunge')); await tick(15); await click('.plunge');
await until(() => !!document.querySelector('.sheet.start')); say('menu');
await click('[data-codes]'); await until((id) => !!document.querySelector(`[data-play=${id}]`), c.play);
await game((n) => window.CAM.seed(n), c.seed);
if (c.horn !== undefined) await game((n) => { window.HORN = n; }, c.horn);
await click(`[data-play=${c.play}]`); await tick(2);
await until(([how, o]) => { const g = window.shift, p = g.pickup; if (p) { if (p.entered.length < p.arrived) g.arrow(p.code[p.entered.length]); g.callFrank(); } window.RUN = window.PILOT.takeOver(g, how, o); return !!window.RUN; }, [c.how, c.o ?? {}]); say('playing', c.play);
await until(() => !document.querySelector('.opening.on') && window.RUN.time > 0.02);
say('open');
let t = 0, last = 0;
const T = () => game(() => window.RUN.time + (window.RUN.over ? 1e-9 : 0));
while ((t = await T()) < c.from) await tick(1);
say('filming from', t.toFixed(2)); marks.push({ from: t }); await game(() => { window.SEEN = []; });
const total = Math.round((c.to - c.from) * c.fps);
for (let i = 0, end = Infinity; i < total && i < end; i++) { await film(); await tick(1); if (end === Infinity && await game(() => window.RUN.over)) { end = i + 2; marks.push({ over: i }); } }
await end();
