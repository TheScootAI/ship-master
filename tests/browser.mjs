// Plays the built page in Chrome with real touches. Usage: npm run build && npm run test:browser
// Add one of switch (the console makes room for every mini-game), turned (the phone goes on its side), version (a newer one is ready), again (the page starts over in mini-games), loan (what the ship lends), speedlog (what the game writes down about its own speed), loading, restart, ahead, lesson, codes, colors, Recruit, Standard, Veteran, touch, limits, laser, strikes, ems, airburst, gatling, eagle, eagles, heavy, pelican, load, cart, haul, drill, rearm, rearmcall, wire, mines, clone, pack, pedal, confetti, stink, sterilizer, stash, flyby, core, fluid, spin, fold, fling, cram, sew, spear, pump, parry, cigar, zero, prism, catch, feed, race, frank, mission, shifts, shop, slips, sizes, keyboard to run only that part,
// hands (touches that go wrong while a pod is loaded), and after strikes, airburst, gatling, eagle, eagles, heavy, pelican, load, cart, haul, drill, rearm, wire, mines, clone, pack, pedal, confetti, stink, stash, flyby, core, fluid, spin, fold, fling, cram, zero, prism, sew, pump, cigar, bell, parry, wash, dodge, catch, feed, race, frank or mission a screen width (390, 844, 1440) to run only that one. After the width of mines, a kind: mines, incendiary, gasmines or tankmines, after that of catch: mortar or emsmortar, and after that of feed: beltlauncher or maxigun.
// After load and a width, add machinegun or eat to load only that pod. After pelican, a width or the id of a vehicle.
import { chromium } from 'playwright-core';
import { readFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

// Served, the way it is played: a page opened as a file can forget what it has just written down when it is opened again.
const built = readFileSync(new URL('../dist/index.html', import.meta.url));
/** What lies beside the page: the voices. Says no when it is something else. */
const beside = (req, res) => { if (!/^\/voices\/[\w.-]+$/.test(req.url)) return false; try { res.setHeader('content-type', 'audio/mpeg').setHeader('cache-control', 'max-age=600').end(readFileSync(new URL(`../dist${req.url}`, import.meta.url))); } catch { res.writeHead(404).end(); } return true; };
let published = readFileSync(new URL('../dist/version.json', import.meta.url), 'utf8'); // what the page is told is the newest version
const host = createServer((req, res) => { if (req.url.startsWith('/version.json')) res.setHeader('content-type', 'application/json').end(published); else if (!beside(req, res)) res.setHeader('content-type', 'text/html; charset=utf-8').end(built); }).listen(0, '127.0.0.1');
await new Promise((up) => host.once('listening', up));
const page_url = process.env.URL ?? `http://127.0.0.1:${host.address().port}/`;
const data = JSON.parse(readFileSync(new URL('../src/data/stratagems.json', import.meta.url)));
const shots = new URL('../shots/', import.meta.url).pathname;
mkdirSync(shots, { recursive: true });
// Drawing in 3D without a graphics chip is slow, and starves the real flicks the touch part times.
// These parts run on the plain background, which also checks the game plays without 3D. The rest draw it all.
const run3d = !['lesson', 'captions', 'touch', 'Recruit', 'Veteran', 'slips', 'shifts', 'loan', 'shop', 'colors', 'version', 'again', 'switch'].includes(process.argv[2]);
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: run3d ? [] : ['--disable-3d-apis'] });
const plain = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--disable-3d-apis'] });
const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const STRIKES = ['spear', 'wasp', 'rearm', 'speargun', 'airburstlauncher', 'sterilizer', 'beltlauncher', 'maxigun', 'lasercannon', 'lasersentry', 'rocketsentry', 'quasar', 'jumppack', 'railgun', 'deescalator', 'commando', 'antimateriel', 'apex', 'trueflag', 'cremator', 'flamesentry', 'breachinghammer', 'ballistic', 'directional', 'hoverpack', 'autocannonsentry', 'antitank', 'mortar', 'emsmortar', 'gasmortar', 'battlement', 'hmg', 'laser', 'confetti', 'barrage120', 'barrage380', 'napalm', 'railcannon', 'precision', 'orbitalgas', 'ems', 'orbitalsmoke', 'flyby', 'airburst', 'gatling', 'strafing', 'airstrike', 'cluster', 'smoke', 'gas', 'rocketpods', 'bomb500', 'mech', 'emancipator', 'lumberer', 'breakthrough', 'frv', 'supplyfrv', 'incinerator', 'bastion', 'maelstrom', 'machinegun', 'stalwart', 'heavygun', 'eat', 'supplypack', 'portablehellbomb', 'guarddog', 'rover', 'hotdog', 'k9', 'dogbreath', 'warppack', 'sentry', 'tesla', 'mines', 'incendiary', 'gasmines', 'tankmines', 'resupply', 'reinforce', 'hellbomb', 'shield']; // tiles that open a mini-game
const DOGS = ['guarddog', 'rover', 'hotdog', 'k9', 'dogbreath'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A player who has been at it for a while: every mission level open, and everything bought. */
const VETERAN = { slips: 0, mission: 10, open: 10, owned: data.map((s) => s.id).filter((id) => id !== 'hellbomb') };
const LEVELS = { Recruit: 1, Standard: 5, Veteran: 9 }; // a mission level at each pace

async function open(w, h, touch = true, chrome = browser, level = null, saved = VETERAN) {
  const ctx = await chrome.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  await ctx.addInitScript(() => { // a phone that never says a finger was lifted
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) window.addEventListener(t, (e) => { if (window.deaf && e.isTrusted) e.stopImmediatePropagation(); }, true);
  });
  await ctx.addInitScript(([l, saved]) => { // the first time only, so that what the game writes down stays
    if (!localStorage.getItem('ship-master')) localStorage.setItem('ship-master', JSON.stringify({ luck: 0.9, ...saved, ...(l && { level: l }) })); // and the pace of the Codes screen
  }, [level, saved]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(run3d ? 60000 : 12000); // drawing in 3D without a graphics chip can hold the page up. After a delivery nobody calls for up to 7 seconds
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  await page.goto(page_url);
  page.jump = async () => { // from the loading screen to the menu
    await page.waitForSelector('#ftl.ready', { timeout: 60000 });
    await page.locator('#ftl-go')[touch ? 'tap' : 'click']();
    await page.locator('.launch button')[touch ? 'tap' : 'click']();
    if (run3d && chrome !== plain) await page.locator('.plunge')[touch ? 'tap' : 'click']({ timeout: 300000 }); // nobody waits for the whole drop here: the loading part does
    await page.waitForSelector('.card', { timeout: 60000 });
  };
  await page.jump();
  /** Starts a mission from the menu, at the pace that the levels had before there were ten of them. */
  page.begin = async (pace) => {
    const want = LEVELS[pace], now = async () => +(await page.locator('.pick b').innerText()).match(/\d+/)[0];
    for (let at; (at = await now()) !== want;) await page.locator(at > want ? '[data-easier]' : '[data-harder]')[touch ? 'tap' : 'click']();
    await page.locator('.begin')[touch ? 'tap' : 'click'](); await page.waitForSelector('.sheet', { state: 'detached' }); // it looks for a newer version first
  };
  /** They want to go home: puts in the code that comes in, with the keys on the pad, and calls Frank. */
  page.fetch = async () => {
    await page.waitForFunction(() => window.shift.pickup && window.shift.pickup.arrived === window.shift.pickup.code.length, null, { timeout: 60000 });
    const code = await page.code();
    assert.deepEqual(code, await page.evaluate(() => window.shift.pickup.code), 'the screen shows another code');
    for (const [i, a] of code.entries()) { await page.locator(`.key.${a}`)[touch ? 'tap' : 'click'](); await page.waitForFunction((n) => window.shift.pickup.phase === 'ready' || window.shift.pickup.entered.length === n, i + 1); }
    await page.waitForSelector('.hotline'); await wait(700);
    assert.equal(await page.evaluate(() => window.shift.pickup.phase), 'ready', 'the last arrow made the call');
    await page.locator('.hotline')[touch ? 'tap' : 'click']();
  };
  /** Writes down every caption from now on, and whether one covers the bar at the top or the words at the bottom. */
  page.listen = () => page.evaluate(() => {
    window.heard = []; window.covered = [];
    const look = () => {
      const c = document.querySelector('.caption'), b = c?.getBoundingClientRect();
      if (!c || !b.width || getComputedStyle(c).visibility === 'hidden') return;
      if (window.heard.at(-1) !== c.textContent) window.heard.push(c.textContent);
      if (b.left < 0 || b.right > innerWidth) window.covered.push(`${c.textContent}: off the screen`);
      for (const q of ['.top', '.bottom']) { const o = document.querySelector(`.console.away .bench ${q}`)?.getBoundingClientRect(); if (o?.width && b.top < o.bottom && b.bottom > o.top) window.covered.push(`${c.textContent}: over ${q}`); }
    };
    new MutationObserver(look).observe(document.body, { subtree: true, childList: true });
  });
  page.heard = async (...want) => {
    const { heard, covered } = await page.evaluate(() => ({ heard: window.heard, covered: [...new Set(window.covered)] }));
    assert.deepEqual(covered, []);
    for (const w of want) assert(heard.some((c) => w.test(c)), `nobody said ${w}: ${heard.join(' | ')}`);
    return heard;
  };
  /** One mini-game, by the id of its stratagem, from the Codes screen. */
  page.play = async (id) => {
    if (await page.locator('.sheet.start').count()) await page.locator('[data-codes]').click();
    await page.locator(`[data-play=${id}]`).click();
  };
  const cdp = await ctx.newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id = 0]) => ({ x, y, id })) });
  page.drag = async (x, y, dx, dy, steps = 6) => {
    await send('touchStart', [[x, y]]);
    for (let i = 1; i <= steps; i++) await send('touchMove', [[x + (dx * i) / steps, y + (dy * i) / steps]]);
    await send('touchEnd', []);
  };
  page.touch = send;
  page.box = (sel) => page.locator(sel).first().boundingBox();
  page.mid = async (sel) => { const b = await page.box(sel); return [b.x + b.width / 2, b.y + b.height / 2]; };
  page.scrolled = () => page.evaluate(() => document.querySelector('.strip').scrollLeft);
  /** Read the wanted code off the screen, the way a player does. */
  page.code = () => page.evaluate(() => [...document.querySelectorAll('.readout .arrows span path')]
    .map((p) => ({ 0: 'up', 90: 'right', 180: 'down', 270: 'left' })[p.getAttribute('transform').match(/\d+/)[0]]));
  page.entered = () => page.locator('.readout .in').count();
  return page;
}
/** Lets the bomb roll to the pod by itself, and says yes to every box. */
async function confirm(page) {
  await page.waitForSelector('.ask', { timeout: 150000 });
  while (await page.evaluate(() => window.cart.phase === 'ask')) { await page.evaluate(() => document.querySelector('.ask [data-yes]')?.click()); await wait(100); }
}
/** Packs a resupply by itself: on Recruit it waits for you, and would wait forever. */
async function packAll(page) {
  await page.waitForFunction(() => window.packline?.pack);
  await page.evaluate(() => {
    const { pack } = window.packline, step = pack.step.bind(pack);
    const play = () => { if (pack.pose === 'crouch') { if (pack.charge >= (pack.zone[0] + pack.zone[1]) / 2) pack.release(); } else { pack.press(); pack.latch(0); pack.latch(1); } return step(); };
    pack.step = () => Array.from({ length: 8 }, play).flat(); // and faster, for a page that draws slowly
  });
}
/** Wakes a clone by itself, with nothing in its head. That waits for you on Recruit too. */
async function wake(page) {
  await page.waitForFunction(() => window.cloneroom?.clone);
  await page.evaluate(() => { const { clone } = window.cloneroom, step = clone.step.bind(clone); clone.step = () => { clone.grab(0); clone.turn(9); clone.forget(); return step(); }; });
}
/** Rides the shield full by itself, for the same reason. */
async function ride(page) {
  await page.waitForFunction(() => window.bike?.pedal);
  await page.evaluate(() => {
    const { pedal } = window.bike, step = pedal.step.bind(pedal);
    let foot = 0, wait = 0;
    const play = () => { if (pedal.open && !pedal.stunned && (wait -= 1 / 60) <= 0) { const [low, high] = pedal.green; pedal.push(foot); foot = 1 - foot; wait += 2 / (low + high); } return step(); };
    pedal.step = () => Array.from({ length: 8 }, play).flat();
  });
}
/** Catches the charger's gas by itself: he does not mind waiting either. */
async function sniff(page) {
  await page.waitForFunction(() => window.stinky?.stink);
  await page.evaluate(() => {
    const { stink } = window.stinky, step = stink.step.bind(stink);
    const play = () => { const p = stink.live[0]; if (stink.ram?.hit === null) stink.moveTo({ x: 0, y: 2.4 }); else if (p) stink.moveTo(stink.place(p.sac)); stink.twist(); stink.swap(); return step(); };
    stink.step = () => Array.from({ length: 8 }, play).flat();
  });
}
/** Pushes the gun around by itself. Recruit's bots wait for that. */
async function pushAround(page) {
  await page.waitForFunction(() => window.turnstile?.spin);
  await page.evaluate(() => { const { spin } = window.turnstile, step = spin.step.bind(spin); const play = () => { const c = spin.standing[0]; if (c) { spin.spun = 0; spin.push(Math.max(-0.4, Math.min(0.4, Math.atan2(Math.sin(c.angle - spin.aim), Math.cos(c.angle - spin.aim)))) - spin.lead); } return step(); }; spin.step = () => Array.from({ length: 8 }, play).flat(); });
}
/** Folds the wall by itself, and hauls in the grenades. Recruit has all the time in the world. */
async function foldUp(page) {
  await page.waitForFunction(() => window.folder?.fold);
  await page.evaluate(() => { const { fold } = window.folder, step = fold.step.bind(fold); const play = () => { fold.wings.forEach((w, i) => { if (w.clicks < 4 || fold.shaking(w) > 0.3) fold.fold(i, 0.02); }); fold.haul(0.02); return step(); }; fold.step = () => Array.from({ length: 6 }, play).flat(); });
}
/** Flings the volunteers by itself. The tanks stay up until somebody goes through them. */
async function fling(page) {
  await page.waitForFunction(() => window.catapult?.fling);
  await page.evaluate(() => { const { fling: f } = window.catapult, step = f.step.bind(f); const play = () => { const q = f.standing.find((a) => !f.inAir.some((b) => Math.abs(b.z - a.z) < 2)); if (f.loaded && q) { q.speed = 0; const d = Math.hypot(q.x, q.z); f.draw((d - 6) / 25, Math.atan2(q.x, q.z) / 0.2); f.release(); } return step(); }; f.step = () => Array.from({ length: 8 }, play).flat(); });
}
/** Catches every shell by itself, and the chief, and gets out of the way of the rest. */
async function catchAll(page) {
  await page.waitForFunction(() => window.shaft?.sheet);
  await page.evaluate(() => { const { sheet: f } = window.shaft, step = f.step.bind(f); const play = () => { const q = f.flying.filter((a) => !a.missed && a.leg.goal === 'sheet').sort((a, b) => a.leg.lands - b.leg.lands)[0]; if (q) f.aim(q.kind === 'junk' ? (q.leg.to > -0.6 ? q.leg.to - 1.1 : q.leg.to + 1.1) : q.leg.to); return step(); }; f.step = () => Array.from({ length: 8 }, play).flat(); });
}
/** Fills the missiles by itself: whichever is open, and what has no pin goes out. This runs in the page. */
const pourOne = (c) => {
  const i = c.tubes.findIndex((_, k) => c.ready(k) && c.inside(k) < 25), b = c.liveOnes[0]; if (b) c.tap(b.x, b.y);
  if (i < 0) return c.hold(false);
  c.aim(c.mouth(i).x); c.hold(Math.abs(c.x - c.mouth(i).x) < 0.08 && c.inside(i) + c.balls.filter((q) => q.at === 'air').length < 25);
};
async function pourAll(page) {
  await page.waitForFunction(() => window.loft?.cram);
  await page.evaluate(`window.pourOne = ${pourOne}`);
  await page.evaluate(() => { const { cram: c } = window.loft, step = c.step.bind(c); c.step = () => Array.from({ length: 8 }, () => { window.pourOne(c); return c.over ? [] : step(); }).flat(); });
}
/** Sews the flag by itself. */
async function sewAll(page) {
  await page.waitForFunction(() => window.attic?.sew);
  await page.evaluate(() => { const { sew: f } = window.attic, step = f.step.bind(f); f.step = () => Array.from({ length: 8 }, () => { f.hold(f.phase !== 'done'); f.pull(f.nextPin); f.slide(f.aim() * 0.16); f.salute(); return f.over ? [] : step(); }).flat(); });
}
/** Dips the spears by itself, and pulls out when he turns around. This runs in the page. */
const dipOne = (p) => { if (p.gas >= 1) p.send('case'); else if (!p.look) p.send('rear'); else if (p.stuck) p.drag(-0.5, -0.3); };
async function dipAll(page) {
  await page.waitForFunction(() => window.pen?.spear);
  await page.evaluate(`window.dipOne = ${dipOne}`);
  await page.evaluate(() => { const { spear: p } = window.pen, step = p.step.bind(p); p.step = () => Array.from({ length: 8 }, () => { window.dipOne(p); return p.over ? [] : step(); }).flat(); });
}
/** Teaches a launcher everything by itself: circle over them, and a tap on every bot. */
const teachOne = (r) => {
  const g = r.here; if (!g || !r.open) return;
  const m = r.around(g); r.drag((m.az - r.ring.az) * 0.2, (m.el - r.ring.el) * 0.2);
  const q = g.targets.find((o) => !o.friend && o.taggedAt === null && r.inside(o)); if (q) { const s = r.spot(q); r.tap(s.az, s.el, 0.005); }
};
async function teachAll(page) {
  await page.waitForFunction(() => window.sim?.seek);
  await page.evaluate(`window.teachOne = ${teachOne}`);
  await page.evaluate(() => { const { seek: r } = window.sim, step = r.step.bind(r); r.step = () => Array.from({ length: 8 }, () => { window.teachOne(r); return r.over ? [] : step(); }).flat(); });
}
/** Fills the belt by itself, and takes out what is not a grenade. */
async function fillBelt(page) {
  await page.waitForFunction(() => window.belt?.feed);
  await page.evaluate(() => { const { feed: f } = window.belt, step = f.step.bind(f), play = () => { if (f.next >= 0 && f.at(f.next) > 1) f.tap(f.next); return step(); }; f.step = () => Array.from({ length: 8 }, play).flat(); });
}
/** Folds the belts by itself, flicks out what is twisted, and cuts at the mark. */
async function foldBelts(page) {
  await page.waitForFunction(() => window.strip?.stow);
  await page.evaluate(() => { const { stow: s } = window.strip, step = s.step.bind(s), play = () => { if (s.phase === 'fold') s.drag(s.way * 0.3, 0); else if (s.phase === 'twist') s.press(!(s.turns % 2)); else if (s.phase === 'cut') s.snip(s.mark); return s.over ? [] : step(); }; s.step = () => Array.from({ length: 8 }, play).flat(); });
}
/** The Machine Gun's pod with a shape for every part. Its belts are folded now, but the old way still works. */
async function oldPod(page) { await page.play('eat'); await page.waitForFunction(() => window.shift.load); await page.evaluate(() => { const g = window.shift; g.startLoad('machinegun', g.load.diver, g.runFor); g.changed('switch'); }); await page.waitForFunction(() => window.pod.load === window.shift.load); }
/** Carries dark fluid by itself, from the barrel to the ring at a walk. Recruit waits for that as well. */
async function carry(page) {
  await page.waitForFunction(() => window.warping?.fluid);
  await page.evaluate(() => {
    const { fluid } = window.warping, step = fluid.step.bind(fluid);
    const play = () => { const to = fluid.drop ? { x: 0.68, y: 1.5 } : { x: -0.78, y: 3.12 }, dx = to.x - fluid.hand.x, dy = to.y - fluid.hand.y, d = Math.hypot(dx, dy), k = Math.min(d, fluid.drop ? 0.012 : 0.05) / (d || 1); fluid.things = []; if (fluid.anger < 0.4) fluid.drag(dx * k, dy * k); return step(); };
    fluid.step = () => Array.from({ length: 8 }, play).flat();
  });
}
/** Sends the smoke off by itself: cobwebs off, and whatever it picks up goes into the gun. */
async function smoke(page) {
  await page.waitForFunction(() => window.smokedesk?.stash);
  await page.evaluate(() => {
    const { stash } = window.smokedesk, step = stash.step.bind(stash);
    const play = () => { if (stash.phase === 'wake') stash.sweep(1); else if (stash.phase === 'ready') stash.press(); else if (stash.held) stash.load(); else stash.take(stash.shells.find((s) => s.is === 'shelf')); return stash.over ? [] : step(); };
    stash.step = () => Array.from({ length: 6 }, play).flat();
  });
}
/** A race gets to its end by itself, but not soon on a page that draws slowly. */
async function race(page) {
  await page.waitForFunction(() => window.derby?.race);
  await page.evaluate(() => { const { race } = window.derby, step = race.step.bind(race); race.step = () => Array.from({ length: 6 }, () => (race.over ? [] : step())).flat(); });
}
/** Cuts up all the cards by itself and sends the shell on the green. That waits for you on Recruit too. */
async function party(page) {
  await page.waitForFunction(() => window.office?.run);
  await page.evaluate(() => {
    const { run } = window.office, step = run.step.bind(run);
    const play = () => { if (!run.card?.stamps) run.stamp(); else run.chop(run.pieces.length % 2 > 0); run.ignite(); if (run.green) run.send(); return step(); };
    run.step = () => Array.from({ length: 6 }, play).flat();
  });
}
/** The hellbomb's star, straight to the next gap and in, faster than anybody could. This runs in the page. */
const carryStar = (c) => {
  const near = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  if (!c.open || c.phase !== 'carry' || c.recoils) return;
  const { ball, zone } = c, r = Math.hypot(ball.x, ball.y), a = Math.atan2(ball.y, ball.x), to = (x, y) => { const dx = x - ball.x, dy = y - ball.y, k = Math.min(1, 0.09 / Math.max(1e-6, Math.hypot(dx, dy))); c.drag(dx * k, dy * k); };
  if (zone === 3) return to(0, 0);
  const R = [2.75, 1.85, 0.95][zone], g = c.gaps(zone).sort((p, q) => Math.abs(near(p - a)) - Math.abs(near(q - a)))[0], off = near(g - a), lane = zone ? R + 0.45 : 3.25;
  if (Math.abs(off) < c.half(zone) * 0.4 && c.spark(zone).now !== 'on') return to(Math.cos(g) * (R - 0.45), Math.sin(g) * (R - 0.45));
  if (!zone) return to(0, -lane);
  const s = a + Math.max(-0.3, Math.min(0.3, off)); to(Math.cos(s) * lane, Math.sin(s) * lane);
};
/** Puts the star in and pushes the rods by itself. That waits for you on Recruit too. */
async function arm(page) {
  await page.waitForFunction(() => window.hellbomb?.core);
  await page.evaluate(`window.carryStar = ${carryStar}`);
  await page.evaluate(() => {
    const { core } = window.hellbomb, step = core.step.bind(core);
    const play = () => { window.carryStar(core); if (core.lean) core.pushAt(core.leaning); return core.over ? [] : step(); };
    core.step = () => Array.from({ length: 6 }, play).flat();
  });
}
/** Fills the bar by itself: a roll, and whatever they shout for. A show waits for you on Recruit too. */
async function perform(page) {
  await page.waitForFunction(() => window.airshow?.run);
  await page.evaluate(() => {
    const { run } = window.airshow, step = run.step.bind(run);
    const play = () => { if (run.request) run.request.is = 'roll'; run.roll(); return run.over ? [] : step(); };
    run.step = () => Array.from({ length: 6 }, play).flat();
  });
}
/** Does what a job needs before the console comes back. */
/** Dials in the scope by itself: fires, puts the cross on the hole, and aims again. This runs in the page. */
const dialOne = (z) => {
  if (!z.open) return; const { hole, cross: c, mark: m, off } = z;
  if (!z.cocked) z.crank(0.2);
  else if (hole && z.wrong > 0.5) { z.turn(Math.sign(Math.round(off.x) - c.x), 0); z.turn(0, Math.sign(Math.round(off.y) - c.y)); z.settle(); }
  else { z.aim(-m.x, -m.y); if (z.ready) z.fire(); }
};
async function dialIn(page) {
  await page.waitForFunction(() => window.tunnel?.zero);
  await page.evaluate(`window.dial = ${dialOne}`);
  await page.evaluate(() => { const { zero: z } = window.tunnel, step = z.step.bind(z); z.step = () => Array.from({ length: 8 }, () => { window.dial(z); return z.over ? [] : step(); }).flat(); });
}
/** Turns the crystals into the way through, one tap at a time. This runs in the page. */
const alignOne = (p) => {
  if (!p.open || !p.still) return;
  for (const { crystal, turn } of p.layout.way) if ((((p.crystals[crystal].turn - turn) % 4) + 4) % 4) return p.tap(crystal);
};
async function alignAll(page) {
  await page.waitForFunction(() => window.lightbench?.prism);
  await page.evaluate(`window.alignOne = ${alignOne}`);
  await page.evaluate(() => { const { prism: p } = window.lightbench, step = p.step.bind(p); p.step = () => Array.from({ length: 8 }, () => { window.alignOne(p); return p.over ? [] : step(); }).flat(); });
}
/** Lets go while there is room for the foam, and fills the other tank in the meantime. */
const fillOne = (p) => {
  const room = (i) => (p.shut(i) || p.tanks[i].fuel >= 1 ? -1 : 1.2 - p.top(i) - (p.gurgling(i) ? p.rules.burp : 0));
  if (p.pressed && !p.tripped && room(p.side) > 0.1) return;
  if (p.pressed) return p.hold(false);
  const i = room(0) >= room(1) ? 0 : 1;
  if (p.open && (room(i) > 0.25 || (room(i) > 0 && p.tanks[i].foam < 0.03))) { p.aim(i); p.hold(true); }
};
async function pumpAll(page) {
  await page.waitForFunction(() => window.pumps?.pump);
  await page.evaluate(`window.fillOne = ${fillOne}`);
  await page.evaluate(() => { const { pump: p } = window.pumps, step = p.step.bind(p); p.step = () => Array.from({ length: 8 }, () => { window.fillOne(p); return p.over ? [] : step(); }).flat(); });
}
/** Keeps the tip of the flame on the end of the cigar, and a little shorter while he draws on it. This runs in the page. */
const lightOne = (c) => {
  if (!c.open) return c.hold(false);
  const { x, y } = c.end, dx = x + 0.6, dy = y - 1.02, far = Math.hypot(dx, dy), l = (0.4 + (far - 0.4 - 0.1 * c.gasp) / (1 + 0.3 * c.gasp) - 0.01) / far; c.aim(-0.6 + dx * l, 1.02 + dy * l); c.hold(true);
};
async function lightAll(page) {
  await page.waitForFunction(() => window.cigars?.cigar);
  await page.evaluate(`window.lightOne = ${lightOne}`);
  await page.evaluate(() => { const { cigar: c } = window.cigars, step = c.step.bind(c); c.step = () => Array.from({ length: 8 }, () => { window.lightOne(c); return c.over ? [] : step(); }).flat(); });
}
/** Taps until it is charged, swings in the green, and packs everything. */
const ringOne = (b) => {
  const t = b.time; if (t < (b.botAt ?? 0)) return;
  if (b.phase === 'charge') { b.tap(); b.botAt = t + 0.16; }
  else if (b.phase === 'aim') { if (b.ready && Math.abs(b.needle - b.green.at) < 0.03) b.tap(); }
  else if (b.phase === 'fit') { if (t > b.since + 0.9) b.fit(); }
  else if (b.open) { b.put(b.packed.indexOf(Infinity)); b.botAt = t + 0.2; }
};
/** Ducks under the barrel whenever it is close, in front of every tick. */
const duckOne = `(d) => d.hold(d.inside && (d.above || d.eta < 0.3 || (Math.abs(d.speed) < 0.3 && Math.abs(Math.atan2(Math.sin(d.angle), Math.cos(d.angle))) < 0.5)))`;
async function duckAll(page) {
  await page.waitForFunction(() => window.dodges?.dodge, null, { timeout: 60000 });
  await page.evaluate(`{ const { dodge } = window.dodges, step = dodge.step.bind(dodge), duck = ${duckOne}; dodge.step = () => { duck(dodge); return step(); }; }`);
}
async function ringAll(page) {
  await page.waitForFunction(() => window.bells?.bell);
  await page.evaluate(`window.ringOne = ${ringOne}`);
  await page.evaluate(() => { const { bell: b } = window.bells, step = b.step.bind(b); b.step = () => Array.from({ length: 8 }, () => { window.ringOne(b); return b.over ? [] : step(); }).flat(); });
}
/** Flies between what is in the way, and then hops from crate to crate. As tests/testpilot.ts does. */
const flyOne = (r) => {
  if (!r.open) return;
  if (r.stage < 2) { const next = r.gates.find((g) => g.x > r.x - 0.9), want = (next ? (next.low + Math.min(8, next.high)) / 2 : 3.4) - r.tall / 2; r.hold(r.y + r.vy * 0.22 < want); return; }
  if (r.grounded) { r.hold((!r.held && r.charge >= 1 && r.x >= r.paint[0] - 0.75) || (r.held && r.time - r.hopAt < 0.05)); return; }
  if (!r.burning) { r.hold(false); return; }
  const to = r.perches[r.on + 1], down = r.landing(), top = r.y + r.vy ** 2 / 18;
  r.hold(to ? !(down.on === r.on + 1 ? down.x >= r.at(to, down.t) - 0.3 : top > to.top + 0.1 && down.x > r.at(to, down.t) + 0.2) : down.x < r.paint[1] + 0.9);
};
async function flyAll(page) {
  await page.waitForFunction(() => window.jets?.jet);
  await page.evaluate(`window.flyOne = ${flyOne}`);
  await page.evaluate(() => { const { jet: r } = window.jets, step = r.step.bind(r); r.step = () => Array.from({ length: 8 }, () => { window.flyOne(r); return r.over ? [] : step(); }).flat(); });
}
/** Pulls the light into the funnel, and lets go when it turns red. */
const holdOne = (r) => { if (!r.open) return; if (r.raging) r.lift(); else r.pull(0.01, 1.36); };
async function holdAll(page) {
  await page.waitForFunction(() => window.glows?.glow);
  await page.evaluate(`window.holdOne = ${holdOne}`);
  await page.evaluate(() => { const { glow: r } = window.glows, step = r.step.bind(r); r.step = () => Array.from({ length: 8 }, () => { window.holdOne(r); return r.over ? [] : step(); }).flat(); });
}
/** Pulls the rails down one after the other, and lets go inside the catch. */
const pullOne = (r) => { if (!r.open) return; const i = r.rails[0].thumb ? 0 : r.rails[1].thumb ? 1 : r.rails[0].locks <= r.rails[1].locks ? 0 : 1, a = r.rails[i]; if (!a.thumb) { r.grab(i, 0); return; } r.pull(i, -(r.catchAt(a) - r.base(a)) * r.stiff(a)); if (Math.abs(a.depth - r.catchAt(a)) < r.rules.room * 0.5) r.letGo(i); };
async function pullAll(page) {
  await page.waitForFunction(() => window.latches?.latch);
  await page.evaluate(`window.pullOne = ${pullOne}`);
  await page.evaluate(() => { const { latch: r } = window.latches, step = r.step.bind(r); r.step = () => Array.from({ length: 8 }, () => { window.pullOne(r); return r.over ? [] : step(); }).flat(); });
}
/** Fetches trays and puts them in, and waits beside the sentry whenever it is about to fire. */
const feedOne = (r) => {
  const m = r.man; if (!r.open || r.hit) return;
  const to = (x, z) => { const dx = x - m.x, dz = z - m.z, far = Math.hypot(dx, dz); r.steer(...(far < 0.06 ? [0, 0] : [dx / far * Math.min(1, far * 5), dz / far * Math.min(1, far * 5)])); };
  const aside = () => { const s = m.x * Math.cos(r.aim) - m.z * Math.sin(r.aim) >= 0 ? 1 : -1, a = r.aim + Math.PI - s * 1.15; to(Math.sin(a) * 1.62, Math.cos(a) * 1.62); };
  if (r.phase === 'warn' || r.phase === 'fire') return aside();
  if (!r.holds) { const near = [-2.08, 2.08].sort((a, b) => Math.abs(a - m.x) - Math.abs(b - m.x)), l = near.find((x) => r.ready(x < 0 ? 0 : 1)) ?? near[0]; return r.needs ? to(l, -0.45) : aside(); }
  if (!r.lap && (r.phase === 'dry' || (r.phase === 'turn' && r.rules.turn + r.rules.clear + r.rules.warn - (r.time - r.since) > 1.15))) return to(r.spot.x, r.spot.z);
  aside();
};
async function feedAll(page) {
  await page.waitForFunction(() => window.trays?.tray);
  await page.evaluate(`window.feedOne = ${feedOne}`);
  await page.evaluate(() => { const { tray: r } = window.trays, step = r.step.bind(r); r.step = () => Array.from({ length: 8 }, () => { window.feedOne(r); return r.over ? [] : step(); }).flat(); });
}
/** Turns whoever holds the shield to the sentry that lights up. */
const faceOne = (p) => { const now = p.hot.find((h) => h.firing), next = p.hot.find((h) => !h.firing); if (p.time > p.sheetAt + 1) p.face(4); else if (next && !now) p.face(next.spot); };
async function faceAll(page) {
  await page.waitForFunction(() => window.shields?.parry);
  await page.evaluate(`window.faceOne = ${faceOne}`);
  await page.evaluate(() => { const { parry: p } = window.shields, step = p.step.bind(p); p.step = () => Array.from({ length: 8 }, () => { window.faceOne(p); return p.over ? [] : step(); }).flat(); });
}
/** Breathes along with the circle. */
async function calmAll(page) {
  await page.waitForFunction(() => window.circle?.hush);
  await page.evaluate(() => { const { hush: r } = window.circle, step = r.step.bind(r); r.step = () => Array.from({ length: 8 }, () => { r.push = r.out ? r.way : 0; return r.over ? [] : step(); }).flat(); });
}
/** Lifts, and lets go and pushes again in the middle of the green. */
const liftOne = (r) => { if (!r.open || r.dazed) return; if (r.held) { if (r.p >= r.top.at) r.release(); } else if (r.p === 0 || (r.p <= r.low.at && !r.spent)) r.press(); };
async function liftAll(page) {
  await page.waitForFunction(() => window.curls?.curl);
  await page.evaluate(`window.liftOne = ${liftOne}`);
  await page.evaluate(() => { const { curl: r } = window.curls, step = r.step.bind(r); r.step = () => Array.from({ length: 8 }, () => { window.liftOne(r); return r.over ? [] : step(); }).flat(); });
}
async function finish(page, job) { if (job === 'deescalator') await calmAll(page); if (job === 'commando') await liftAll(page); if (job === 'railgun') await pullAll(page); if (job === 'quasar') await holdAll(page); if (job === 'jumppack') await flyAll(page); if (job === 'rocketsentry') await feedAll(page); if (job === 'ballistic' || job === 'directional') await faceAll(page); if (job === 'lasercannon' || job === 'lasersentry') await alignAll(page); if (job === 'breachinghammer') await ringAll(page); if (job === 'autocannonsentry') await duckAll(page); if (job === 'spear' || job === 'wasp') await teachAll(page); if (job === 'antimateriel' || job === 'apex') await dialIn(page); if (job === 'machinegun' || job === 'stalwart' || job === 'heavygun') await foldBelts(page); if (job === 'cremator') await pumpAll(page); if (job === 'flamesentry') await lightAll(page); if (job === 'beltlauncher' || job === 'maxigun') await fillBelt(page); if (job === 'mortar' || job === 'emsmortar' || job === 'gasmortar') await catchAll(page); if (job === 'airburstlauncher') await pourAll(page); if (job === 'trueflag') await sewAll(page); if (job === 'speargun') await dipAll(page); if (job === 'antitank') await fling(page); if (job === 'battlement') await foldUp(page); if (job === 'hmg') await pushAround(page); if (job === 'supplypack') await page.waitForFunction(() => window.cart?.phase === 'pod', null, { timeout: 240000 }); if (job === 'portablehellbomb') await confirm(page); if (job === 'resupply') await packAll(page); if (job === 'reinforce') await wake(page); if (job === 'shield') await ride(page); if (job === 'confetti') await party(page); if (job === 'orbitalgas' || job === 'sterilizer') await sniff(page); if (job === 'orbitalsmoke') await smoke(page); if (job === 'flyby') await perform(page); if (job === 'hellbomb') await arm(page); if (job === 'warppack') await carry(page); if (DOGS.includes(job)) await race(page); }
/** The mini-game is over and the console is back. If not, say which one it was and what it shows. */
async function back(page, job) {
  // Drawn without a graphics chip the game's clock runs slower than the real one, so a 32 s delivery can take over a minute.
  await page.waitForSelector('.console:not(.away)', { timeout: 150000 }).catch(async (e) => {
    await page.screenshot({ path: `${shots}stuck.png` });
    throw new Error(`${job} never ended: ${await page.locator('.bench, .strike').first().innerText()}`, { cause: e });
  });
}
/** The Eagle that was called home, or Frank, if it is time for him. Neither gets any help here, and time flies. Ends when a new call can be answered, and says who came. */
async function between(page) {
  const came = [];
  for (;;) {
    const now = await page.evaluate(() => {
      const { shift } = window, { frank, rearm } = shift;
      if (frank) while (frank.phase !== 'land' && !frank.over) frank.step();
      if (rearm?.open && rearm.secondsLeft > 0.1) rearm.time += rearm.secondsLeft - 0.05;
      return { what: frank ? 'frank' : rearm ? 'rearm' : null, free: !shift.away && !shift.drops.length };
    });
    if (now.what && came.at(-1) !== now.what) came.push(now.what);
    if (now.free) break;
    await wait(150);
  }
  await page.waitForSelector('.console:not(.away) .arrows');
  return came;
}
/** A squad that never gets anywhere and never gets hurt, so that the calls go on and on. The mission part plays the real thing. */
const endless = (page) => page.evaluate(() => { const { mission } = window.shift; mission.report = () => { mission.down = null; return { n: 0, from: 0, to: 0, step: null, light: false, poor: false, down: null, why: null, back: null }; }; });
const same = (code) => data.find((s) => s.code.join() === code.join());

const only = process.argv[2];
const run = (part) => !only || only === part;

/** For a page that is about to load: `marches` is how many times the march is playing. */
const countMarches = () => { // what is playing in a loop for its whole length is the march
  window.marches = 0;
  const { start, stop } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (...a) { if (this.loopEnd > 30) { window.marches++; this.march = true; } return start.apply(this, a); };
  AudioBufferSourceNode.prototype.stop = function (...a) { if (this.march) { window.marches--; this.march = false; } return stop.apply(this, a); };
};

// 0. The loading screen is there before the game is, its button works once everything is ready, and the music follows the menu.
if (run('loading')) {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url));
  let finish;
  const server = createServer((q, r) => { // a slow line: the first part of the page, and the rest when asked
    if (beside(q, r)) return;
    if (!q.url.startsWith('/?')) { r.statusCode = 404; r.end(); return; }
    r.setHeader('content-type', 'text/html; charset=utf-8');
    r.write(html.subarray(0, html.length * 0.4)); finish = () => r.end(html.subarray(html.length * 0.4));
  }).listen(0);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 763 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(40000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(countMarches);
  await page.goto(`http://localhost:${server.address().port}/?planet=Vega%20Bay`, { waitUntil: 'commit' });
  await page.waitForFunction(() => /\d+%/.exec(document.querySelector('#ftl-go')?.textContent ?? '')?.[0].length > 2);
  assert.equal(await page.locator('#ftl-name').innerText(), 'Vega Bay');
  assert.ok(await page.locator('#ftl-go').isDisabled(), 'the button worked before the game was there');
  await wait(800);
  const part = parseInt((await page.locator('#ftl-go').innerText()).match(/(\d+)%/)[1]);
  assert.ok(part > 10 && part < 40, `the bar shows ${part}% with 40% of the page here`);
  await page.screenshot({ path: `${shots}loading-slow.png` });
  finish();
  await page.waitForSelector('#ftl.ready', { timeout: 90000 }); // every place, built without a graphics chip
  assert.equal(await page.locator('#ftl-go').innerText(), 'FTL to Vega Bay');
  assert.equal(await page.evaluate(() => window.marches), 0, 'music before the first tap');
  assert.equal(await page.locator('.card').count(), 0);
  await page.locator('#ftl-go').tap();
  // The bridge, with the switch where the codes will be, and no codes or menu yet.
  await page.waitForSelector('.launch button');
  await page.waitForSelector('#ftl', { state: 'detached' });
  assert.ok(await page.locator('.requests').isHidden() && await page.locator('.readout').isHidden(), 'codes before anyone is down there');
  const [a, b, c] = [await page.locator('.launch').boundingBox(), await page.locator('.requests').boundingBox(), await page.locator('.readout').boundingBox()];
  assert.ok(a.y <= b.y + 1 && a.y + a.height >= c.y + c.height - 8, 'the launch button is not where the codes go');
  assert.equal(await page.locator('.caption').count(), 0, 'someone talks on the bridge before the launch');
  await page.screenshot({ path: `${shots}launch.png` });
  const crew = await page.locator('.launch li span').allInnerTexts(), ids = await page.locator('.launch li b').allInnerTexts();
  assert.deepEqual(ids, crew.map((name, i) => name[0] + (i + 1)), 'the numbers do not fit the names');
  await page.locator('.launch button').tap();
  page.setDefaultTimeout(110000); // all of the drop, drawn in software
  for (const shot of ['away', 'burn', 'fall']) { await page.waitForSelector(`.plunge.${shot}`); await page.screenshot({ path: `${shots}drop-${shot}.png` }); assert.equal(await page.locator('.card').count(), 0, 'the menu came up over the drop'); }
  assert.deepEqual(await page.locator('.plunge .tag b').allInnerTexts(), crew, 'others go down than were in the pods');
  await page.waitForFunction(() => [...document.querySelectorAll('.plunge small')].every((s) => s.textContent === 'Down') && document.querySelector('.plunge'));
  await page.waitForSelector('.home'); // back on the bridge, where the ship says so before the menu comes
  assert.match(await page.locator('.caption').innerText(), /voters|ballots|polls|Democracy/);
  assert.equal(await page.locator('.card').count(), 0, 'the menu covers what the ship says');
  await wait(1100);
  await page.screenshot({ path: `${shots}landed.png` });
  await page.waitForSelector('.card');
  assert.equal(await page.locator('.plunge, .launch, .home').count(), 0, 'the drop is still there');
  assert.match(await page.locator('.card p').first().innerText(), /on Vega Bay/);
  assert.equal(await page.locator('#ftl').count(), 0, 'the loading screen is still there');
  const music = (n, why) => page.waitForFunction((k) => window.marches === k, n, { timeout: 5000 }).catch(() => { throw new Error(why); });
  await music(1, 'no music on the menu');
  await page.locator('[data-sound]').tap(); await music(0, 'music with the sound off');
  await page.locator('[data-sound]').tap(); await music(1, 'no music with the sound on again');
  await page.locator('.begin').tap(); await music(0, 'music during a shift');
  assert.deepEqual(errors, []);
  await ctx.close(); server.close();
  console.log('ok  loading: up on a slow line, opens when ready, the squad drops from the launch button, and the march plays on the menu only');
}

// 0b. The first time in a place there is a loading animation, and the mini-game waits for it. If the page starts over there, the shift goes on.
if (run('restart')) {
  const page = await open(390, 763);
  await page.evaluate(() => { // what the game's clock and the animation did, frame by frame
    window.seen = { shown: 0, name: '' };
    new MutationObserver(() => { const o = document.querySelector('.opening.on b'); if (o) { window.seen.shown++; window.seen.name = o.textContent; } }).observe(document.querySelector('.opening'), { attributes: true, childList: true });
  });
  await page.begin('Standard');
  const lock = async (id) => { await page.evaluate((i) => document.querySelector(`[data-id=${i}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }), id); await wait(300); await page.locator(`[data-id=${id}] .face`).tap(); };
  const first = same(await page.code()), sent = first.id === 'shield' ? 'reinforce' : 'shield';
  await lock(sent); // a wrong pick, to have something on the tally
  await page.waitForFunction(() => /of 1/.test(document.querySelector('.picks').innerText));
  await page.waitForSelector('.console:not(.away) .arrows', { timeout: 60000 });
  await page.evaluate(() => { window.seen.shown = 0; window.shift.active.stratagemId = 'laser'; });
  await wait(300);
  await lock('laser');
  await page.waitForSelector('.console.away');
  const next = await page.evaluate(() => { const { diver, stratagemId } = window.shift.active; return { diver, stratagemId }; }); // the laser is gone with the page, and nobody asks for it twice
  await page.waitForFunction(() => document.querySelector('.strike').style.opacity === '1' && !document.querySelector('.opening.on'));
  const early = ['laser', 'salvo', 'salvo120', 'napalm', 'rail', 'rhythm', 'gatling', 'ems', 'precision'].includes(first.minigame); // then the heat camera was ready before anybody asked for the laser
  assert.ok(early || await page.evaluate(() => window.seen.shown), 'nothing covers the building of the ground'); assert.match(await page.evaluate(() => window.seen.name), early ? /^(Orbital Laser)?$/ : /^Orbital Laser$/);
  await page.addInitScript(countMarches);
  await page.reload();
  await page.waitForSelector('#ftl.ready');
  await page.locator('#ftl-go').tap();
  await page.waitForSelector('.sheet.paused');
  assert.equal(await page.locator('.launch').count(), 0, 'the squad drops again in the middle of a shift');
  assert.match(await page.locator('.sheet.paused .card > p').innerText(), /mission is still on/);
  await page.waitForFunction(() => window.marches === 1, null, { timeout: 90000 }).catch(() => { throw new Error('no music on the way back in'); });
  await page.locator('.go').tap();
  await page.waitForFunction(() => window.marches === 0, null, { timeout: 90000 }).catch(() => { throw new Error('music during a shift'); });
  assert.equal(await page.locator('.chip .who').innerText(), next.diver);
  assert.equal(await page.evaluate(() => window.shift.active.stratagemId), next.stratagemId, 'the diver who was waiting wants something else now');
  assert.match(await page.locator('.picks dd').innerText(), /1\s*of 2/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
  console.log('ok  restart: the animation covers building a place, and a page that starts over in a mini-game goes on with the shift');
}

// 0b. The console makes room for every mini-game at once, by itself: a loading animation redraws the page too, and hid it for days that some did not.
if (run('switch')) {
  const page = await open(390, 763, true, plain), stuck = [];
  await page.begin('Standard'); await endless(page);
  for (const id of STRIKES.filter((s) => s !== 'rearm')) { // that one is no call: she comes home by herself
    await page.waitForFunction(() => !document.querySelector('.console.away') && !document.querySelector('.slip'));
    const opened = await page.evaluate((i) => { const { shift } = window; shift.miniGames = true; shift.active.stratagemId = i; shift.lastPick = shift.rest = null; shift.lock(i); return shift.away; }, id);
    assert(opened, `${id} has no mini-game`);
    await wait(60);
    if (!await page.locator('.console.away').count()) stuck.push(id);
    await page.evaluate(() => { // over, without playing it
      const { shift } = window;
      for (let j; (j = shift.job);) for (const k of Object.keys(shift)) if (shift[k] === j) shift[k] = null;
      shift.unpaid = shift.waiting = null; shift.changed('switch');
    });
  }
  assert.deepEqual(stuck, [], 'the console stays in front of these');
  assert.deepEqual(page.errors, []);
  await page.context().close();
  console.log(`ok  switch: the console makes room for all ${STRIKES.length - 1} mini-games that a call can open`);
}

// 0c. The place for a call is built while the diver is still waiting for it. Whoever is not quicker than that sees no loading animation at all.
if (run('speedlog')) { // what the game writes down about its own speed can be copied from the menu and from a pause, and it is all there after the page was cut off
  const page = await open(390, 763);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.begin('Standard');
  await page.evaluate(() => { window.shift.active.stratagemId = 'laser'; window.shift.lock('laser'); });
  await page.waitForFunction(() => window.shift.run?.time > 1, null, { timeout: 120000 });
  await page.evaluate(() => dispatchEvent(new Event('blur')));
  await page.locator('[data-speed]').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}speedlog.png` });
  await page.locator('[data-speed]').tap(); await page.waitForFunction(() => /^Copied/.test(document.querySelector('[data-speed]').textContent));
  const text = await page.evaluate(() => navigator.clipboard.readText());
  for (const has of [/^Ship Master speed log, page \d+x\d+\n\nThis visit/, /^laser x\d /m, /^Web(GPU|GL), picture at /m, /^Stops$/m]) assert.match(text, has);
  if (process.env.SHOW) console.log(text);
  await page.evaluate(() => { document.execCommand = () => false; Object.defineProperty(navigator, 'clipboard', { value: undefined }); });
  await page.locator('[data-speed]').tap();
  assert.ok((await page.locator('.speedlog textarea').inputValue()).startsWith('Ship Master speed log'), 'no way to copy it by hand');
  assert.deepEqual(page.errors, []);
  await page.context().close();
  console.log('ok  speedlog: it can be copied from the pause, also by hand, and says how each place ran');
}

if (run('ahead')) {
  const page = await open(390, 763);
  await page.evaluate(() => { window.seen = 0; new MutationObserver(() => { if (document.querySelector('.opening.on')) window.seen++; }).observe(document.querySelector('.opening'), { attributes: true, childList: true }); });
  await page.evaluate(() => {
    window.built = 0;
    for (const [on, name] of [[window.WebGL2RenderingContext, 'linkProgram'], [window.GPUDevice, 'createRenderPipeline'], [window.GPUDevice, 'createRenderPipelineAsync']]) if (on) {
      const make = on.prototype[name];
      on.prototype[name] = function (...a) { window.built++; return make.apply(this, a); };
    }
  });
  await wait(4000); // nor in the menu
  await page.begin('Standard');
  const built = () => page.evaluate(() => window.built), seen = () => page.evaluate(() => window.seen);
  await page.evaluate(() => { window.shift.active.stratagemId = 'mortar'; });
  let before = await built();
  await wait(4000); // time enough to put a code in
  for (const [i, id] of ['mortar', 'machinegun'].entries()) {
    assert.equal(await built(), before, `a place was built while the code for ${id} could be put in`);
    await page.evaluate((i) => document.querySelector(`[data-id=${i}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }), id); await wait(300);
    const was = await seen();
    await page.locator(`[data-id=${id}] .face`).tap();
    await page.waitForSelector('.console.away');
    await page.waitForFunction((k) => (window.shift[k]?.time ?? 0) > 0.5, { mortar: 'sheet' }[id] ?? 'stow', { timeout: 120000 });
    if (id === 'mortar') assert.doesNotMatch(await page.locator('.catching .gauge').first().innerText(), /of 0/, 'the shaft does not know how many shells there are');
    if (i) { assert.equal(await seen(), was, 'a loading animation, with the place built in the breather before the call');
      // Nobody stands by for a place that this phone has not prepared lately: two seconds, and the animation comes after the pick.
      const idle = await built(), took = await page.evaluate(() => new Promise((done) => {
        const g = window.shift; delete window.bridge.quick; g.stow = null; g.unpaid = g.waiting = null; g.active.stratagemId = 'tesla'; g.rest = 0; g.changed('switch');
        let from = null; const look = () => { if (from === null && g.rest > 0) from = g.seconds; if (g.rest === null) done(g.seconds - from); else requestAnimationFrame(look); }; look();
      }));
      assert.ok(took < 2.2, `${took} seconds before the next call`); assert.equal(await built(), idle, 'a place that is new to this phone is built in the breather'); break;
    }
    assert.ok((await seen()) > was, `no loading animation before ${id}, which was not ready`);
    await page.evaluate(() => { window.shift.active.stratagemId = 'machinegun'; window.bridge.quick = () => true; }); // as if this phone had been there today
    await page.waitForFunction(() => !window.shift.away, null, { timeout: 300000 }); // until its time is up
    await page.waitForSelector('.console:not(.away) .standby'); const idle = await built(); // nobody calls until the pod is down and the next place stands
    assert.equal(await page.locator('.console:not(.away) .arrows').count(), 0); await page.evaluate(() => window.shift.lock('machinegun')); assert.equal(await page.evaluate(() => window.shift.away), false, 'a pick before anybody called');
    await wait(600); await page.screenshot({ path: `${shots}breather.png` });
    await page.waitForFunction(() => window.shift.rest === null, null, { timeout: 60000 });
    await page.waitForSelector('.arrows'); before = await built(); assert.ok(before > idle, 'nothing was built in the breather'); await wait(4000);
  }
  assert.deepEqual(page.errors, []);
  await page.context().close();
  console.log('ok  ahead: nothing is built in the menu or while a code can be put in. The first place comes behind the loading animation, the next one in the breather after a delivery');
}

// 1. Phone: every code, tapped and swiped in turn, on every level. Standard draws in 3D, so it opens the mini-games as well
// and lets each one run out of time. On Recruit they would wait forever.
for (const level of ['Recruit', 'Standard', 'Veteran'].filter(run)) {
  const page = await open(390, 763, true, level === 'Standard' ? browser : plain);
  if (level === 'Standard') await page.screenshot({ path: `${shots}phone-start.png` });
  await page.begin(level);
  await endless(page);
  const seen = new Set();
  const start = await page.scrolled();
  const round = data.length - 6 - (DOGS.length - 1); // nine vehicles, and only one exosuit, one FRV, one tank and one Guard Dog in each round of calls
  await page.evaluate(() => { const { bag, active } = window.shift; if (active.stratagemId !== 'rearm' && !bag.includes('rearm')) bag.push('rearm'); }); // Eagle Rearm sits out some rounds, not this one
  const calls = level === 'Standard' ? round : round + 12; // Standard also draws the 3D bridge, slow without a graphics chip
  const came = [];
  let crashed = false;
  for (let n = 0; n < calls; n++) {
    const code = await page.code();
    const want = same(code);
    if (n < round) seen.add(want.id);
    const rackBefore = await page.scrolled();
    assert.equal(await page.locator('.chip').count(), 1, 'more than one call at a time');
    const known = n % 4 === 0; // every fourth call: recognize it and tap, no arrows
    for (const [i, dir] of known ? [] : code.entries()) {
      if ((n + i) % 2) await page.locator(`.key.${dir}`).tap();
      else { const [x, y] = await page.mid('.pad'); await page.drag(x, y, VEC[dir][0] * 60, VEC[dir][1] * 60); }
      if (n === 1 && i === 1) await page.screenshot({ path: `${shots}phone-${level}-entering.png` });
    }
    if (!known) {
      await page.waitForSelector('.decoded');
      assert.equal(await page.scrolled(), rackBefore, 'entering a code moved the rack');
      assert.equal(await page.locator('.decoded strong').innerText(), want.name);
    }
    assert.equal(await page.locator('.tile.lit').count(), level === 'Recruit' && !known ? 1 : 0);
    if (n === 1) { await wait(300); await page.screenshot({ path: `${shots}phone-${level}-decoded.png` }); }
    // One deliberate wrong pick, then bring the right tile in and tap it.
    const wrong = !crashed && n >= 2 && data.find((s) => s.id === (want.id === 'railcannon' ? 'laser' : 'railcannon'));
    const pick = wrong ? wrong.id : want.id;
    await page.evaluate((id) => document.querySelector(`[data-id=${id}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }), pick);
    await wait(160);
    const [x, y] = await page.mid(`[data-id=${pick}] .face`);
    await page.touch('touchStart', [[x, y]]); await page.touch('touchEnd', []);
    const played = async () => { await page.waitForSelector('.console.away', { timeout: 240000 }); /* a page without a graphics chip can be a minute behind */ await finish(page, want.id); if (level !== 'Standard') return back(page, want.id); await page.waitForFunction(() => { const s = window.shift; return !s.away || s.frank || s.rearm; }, null, { timeout: 150000 }); };
    if (wrong) { // the computer crashes, ignores the pad, and comes back by itself
      crashed = true;
      await page.waitForSelector('.crashed .error');
      assert.equal(await page.locator('.console.away').count(), 0, 'a wrong pick opened a mini-game');
      const up = await page.mid('.key.up');
      await page.evaluate(() => { window.shift.errorLeft = 2; }); // a slow page can take longer than the crash to get here
      await page.touch('touchStart', [up]); await page.touch('touchEnd', []);
      await page.screenshot({ path: `${shots}phone-${level}-error.png` });
      await page.waitForSelector('.console:not(.crashed)', { timeout: 20000 });
      await page.waitForSelector(known ? '.console:not(.crashed) .arrows' : '.console:not(.crashed) .decoded', { timeout: 20000 }); // what they had worked out is still there
      assert.equal(await page.entered(), 0, 'the pad worked while the computer was down');
      assert.equal(await page.evaluate(() => window.shift.active.stratagemId), want.id, 'the call went away with the wrong pick');
      await page.screenshot({ path: `${shots}phone-${level}-after-error.png` });
      await page.evaluate((id) => document.querySelector(`[data-id=${id}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }), want.id);
      await wait(160);
      const at = await page.mid(`[data-id=${want.id}] .face`);
      await page.touch('touchStart', [at]); await page.touch('touchEnd', []);
    }
    if (level === 'Standard') {
      await played();
      for (const what of await between(page)) { came.push(what); await page.screenshot({ path: `${shots}phone-${level}-after-${what}.png` }); }
      await wait(300);
    }
    await page.waitForFunction((k) => document.querySelector('.picks dd').innerText.replace(/\s+/g, ' ').endsWith(`of ${k}`) && document.querySelector('.arrows'), n + 1 + crashed).catch(async (e) => {
      console.log('stuck', { level, n, pick, x, y, now: await page.mid(`[data-id=${pick}] .face`), left: await page.scrolled() });
      await page.screenshot({ path: `${shots}stuck.png` });
      throw e;
    });
    if (n === 2 || n === 3) { await wait(300); await page.screenshot({ path: `${shots}phone-${level}-result${n}.png` }); }
  }
  if (level === 'Veteran') assert.ok(seen.size >= 30 && seen.size <= round, `${seen.size} different calls`); // up there they ask later for what is too light (tests/mission.test.ts), so in one endless mission all of it comes, if the right divers are down there
  else { // what only one diver ever calls for stays away when that diver is not in the squad: the 380mm and the Belt-Fed Grenade Launcher, the cluster bomb, and every FRV
    const squad = await page.evaluate(() => window.shift.mission.squad), away = (squad.includes('Almo') ? 0 : 2) + (squad.includes('UncleBob') ? 0 : 1) + (squad.includes('Ballgame68') ? 0 : 1);
    assert.ok(seen.size >= round - away && seen.size <= round, `${seen.size} different calls, not ${round}, with ${away} that nobody there asks for`);
  }
  if (level === 'Standard') assert.deepEqual(came, seen.has('rearm') ? ['rearm'] : [], 'the Eagle comes home when somebody calls for that, and only then'); // and Frank only for a squad that is done
  assert.match(await page.locator('.picks dd').innerText(), new RegExp(`${calls}\\s*of ${calls + 1}`));
  assert.deepEqual(page.errors, []);
  console.log(`ok  ${level}: all ${calls} codes, ${seen.size} different ones in a round, locked in by touch, a quarter of them without entering the code (rack started at ${start})`);
  await page.context().close();
}

// 2. Who owns a touch.
if (run('touch')) {
  const page = await open(390, 763);
  await page.begin('Standard');
  const pad = await page.box('.pad'), strip = await page.box('.strip');
  const rest = await page.scrolled();
  for (let i = 0; i < 200; i++) {
    const x = pad.x + 6 + Math.random() * (pad.width - 12), y = pad.y + 6 + Math.random() * (pad.height - 12);
    const runsOff = i % 4 === 0; // every fourth swipe runs off the pad, up over the rack, then sideways
    if (runsOff) {
      await page.touch('touchStart', [[x, y]]);
      for (const [a, b] of [[x, y - 40], [x, strip.y + 40], [x > 195 ? x - 90 : x + 90, strip.y + 40], [x > 195 ? x - 170 : x + 170, strip.y + 40]]) await page.touch('touchMove', [[a, b]]);
      await page.touch('touchEnd', []);
    } else await page.drag(x, y, (Math.random() - 0.5) * 240, (Math.random() - 0.5) * 240, 5);
    assert.equal(await page.scrolled(), rest, `pad swipe ${i} moved the rack`);
  }
  console.log('ok  200 swipes from the pad, 50 of them run over the rack: rack never moved');
}
if (run('touch')) {
  const page = await open(390, 763);
  await page.begin('Standard');
  const [x, y] = await page.mid('.strip');
  const before = await page.scrolled();
  await page.drag(x + 100, y, -200, 0, 10); await wait(700);
  assert.ok((await page.scrolled()) > before + 80, 'rack drag should scroll');
  // It rolls freely (snapping makes an iPhone brake hard), and then comes to rest on a tile.
  const offCenter = () => page.evaluate(() => { const s = document.querySelector('.strip'), mid = s.scrollLeft + s.clientWidth / 2; return Math.min(...[...s.querySelectorAll('.tile')].map((t) => Math.abs(t.offsetLeft + t.offsetWidth / 2 - mid))); });
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.strip')).scrollSnapType), 'none');
  await page.touch('touchStart', [[x, y]]); for (const dx of [-15, -30, -45]) { await page.touch('touchMove', [[x + dx, y]]); await wait(30); }
  await wait(400); const held = await page.scrolled(); await wait(300);
  assert.equal(await page.scrolled(), held, 'the rack moved by itself under a finger');
  await page.touch('touchEnd', []); await wait(1200);
  assert.ok((await offCenter()) < 1.5, 'the rack did not come to rest on a tile');
  let flicks = 0; // from one end to the other
  const end = await page.evaluate(() => { const s = document.querySelector('.strip'); s.scrollLeft = 0; return s.scrollWidth - s.clientWidth; }); await wait(300);
  while ((await page.scrolled()) < end - 2 && flicks < 30) { flicks++; await page.drag(x + 150, y, -260, 0, 5); let was = -1; while (was !== (was = await page.scrolled())) await wait(250); }
  assert.ok((await offCenter()) < 1.5, 'the rack did not come to rest on the last tile');
  console.log(`    ${flicks} flicks over ${end} px of rack`);
  assert.equal(await page.locator('.decoded').count(), 0, 'flicking picked a tile');
  // A flung rack: the touch that stops it must not pick a tile.
  await page.locator('.go, .key.up').first().waitFor();
  const wanted = await page.code();
  for (const d of wanted) await page.locator(`.key.${d}`).tap();
  await page.waitForSelector('.decoded');
  let speed = 0; // a slow machine sometimes flicks too gently, so flick until it spins
  for (let i = 0; i < 6 && speed < 0.5; i++) {
    await page.evaluate(() => { document.querySelector('.strip').scrollLeft = 0; });
    await wait(300);
    await page.drag(x + 150, y, -260, 0, 5); // let go while still moving
    const flying = await page.scrolled();
    await wait(40);
    speed = ((await page.scrolled()) - flying) / 40;
  }
  await page.touch('touchStart', [[x, y]]); await page.touch('touchEnd', []);
  await wait(600);
  console.log(`    rack was moving at about ${speed.toFixed(1)} px/ms when touched`);
  assert.ok(speed > 0.5, 'the test needs a rack that is really spinning');
  assert.equal(await page.locator('.decoded').count(), 1, 'stopping the rack picked a tile');
  // A sideways drag that starts on a tile must not pick it either.
  await page.drag(x, y, -120, 0, 8); await wait(500);
  assert.equal(await page.locator('.decoded').count(), 1, 'dragging the rack picked a tile');
  await page.evaluate((id) => document.querySelector(`[data-id=${id}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }), same(wanted).id);
  await wait(200);
  await page.touch('touchStart', [[x, y]]); await page.touch('touchEnd', []);
  await page.waitForSelector('main:not(:has(.sheet)) .arrows');
  await page.drag(x, y, 10, 260, 10); await wait(300);
  assert.equal(await page.entered(), 0);
  assert.match(await page.locator('.picks dd').innerText(), /1\s*of 1/);
  assert.equal(await page.evaluate(() => scrollY + document.scrollingElement.scrollTop), 0);
  // Two thumbs: second key goes down before the first comes up.
  const code = await page.code();
  const a = await page.mid(`.key.${code[0]}`), b = await page.mid(`.key.${code[1]}`);
  await page.touch('touchStart', [[...a, 0]]);
  if (code[0] !== code[1]) { await page.touch('touchStart', [[...a, 0], [...b, 1]]); await page.touch('touchEnd', []); assert.equal(await page.entered(), 2); }
  else await page.touch('touchEnd', []);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForSelector('.sheet.paused');
  await page.screenshot({ path: `${shots}phone-paused.png` });
  await page.locator('.go').tap();
  await page.locator('header button', { hasText: 'Codes' }).tap();
  await wait(100);
  await page.screenshot({ path: `${shots}phone-codes.png` });
  assert.deepEqual(page.errors, []);
  console.log('ok  rack drags scroll only the rack; two thumbs, pause and codes work');
}

// 2b. No job on Recruit has a clock, and every one on Standard and Veteran does. Each is opened from the Codes screen.
// After limits, add a level, and then a piece of a job's id, to look at only those.
for (const level of ['Recruit', 'Standard', 'Veteran'].filter(() => run('limits')).filter((l) => !process.argv[3] || l === process.argv[3])) {
  const page = await open(390, 763, true, browser, level.toLowerCase());
  await page.locator('[data-codes]').tap();
  const jobs = await page.evaluate((job) => [...document.querySelectorAll('[data-play]')].map((b) => b.dataset.play).filter((b) => new RegExp(job).test(b)), process.argv[4] ?? '.'), odd = [];
  for (const job of jobs) {
    await page.play(job);
    const on = await page.waitForFunction(() => [...document.querySelectorAll('.strike, .bench')].find((e) => getComputedStyle(e).opacity === '1'), null, { timeout: 90000 });
    await wait(1200);
    const now = await on.evaluate((e) => { const seen = (s) => { const q = e.querySelector(s); return !!q && getComputedStyle(q).visibility === 'visible' && q.getBoundingClientRect().width > 0; }; return { bar: seen('.time'), clock: seen('.clock') && / s$/.test(e.querySelector('.clock').innerText.trim()), text: e.innerText.replace(/\s+/g, ' ') }; });
    await page.screenshot({ path: `${shots}limits-${level}-${job}.png` });
    const want = level !== 'Recruit';
    console.log(`    ${level}, ${job}: ${now.text}`);
    if (now.bar !== want || (!['sentry', 'frank'].includes(job) && now.clock !== want) || /NaN|Infinity/.test(now.text)) odd.push(`${job}: ${JSON.stringify(now)}`);
    await page.goto(page_url); await page.jump(); // a job on Recruit would never leave by itself
  }
  assert.deepEqual(odd, []);
  assert.deepEqual(page.errors, []);
  console.log(`ok  limits: ${jobs.length} jobs on ${level}, ${level === 'Recruit' ? 'none with a clock' : 'all with one'}`);
  await page.context().close();
}

// 2b2. The arrows, the light on the request and the key in the rack have the color of the stratagem's icon, everywhere.
if (run('colors')) {
  const page = await open(390, 763), TONES = { red: 'rgb(255, 106, 69)', blue: 'rgb(108, 192, 255)', green: 'rgb(124, 203, 102)', yellow: 'rgb(244, 222, 85)' }, tone = (s) => TONES[s.color ?? s.pod ?? s.beam];
  await page.locator('[data-codes]').tap();
  await page.waitForSelector('.sheet.codes');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.shelf .code')].map((c) => getComputedStyle(c.querySelector('.glyph')).color)), data.map(tone));
  await page.screenshot({ path: `${shots}colors-codes.png` });
  await page.locator('.go').tap();
  await page.begin('Standard');
  await page.waitForSelector('.readout .arrows');
  for (const s of data) {
    await page.evaluate((id) => { const { active } = window.shift; active.stratagemId = id; active.entered = []; }, s.id);
    await page.locator(`.key.${s.code[0]}`).tap();
    await page.waitForFunction((n) => document.querySelectorAll('.readout .arrows span').length === n && document.querySelectorAll('.readout .in').length === 1, s.code.length);
    const [chip, bar, into, key] = await page.evaluate((id) => [getComputedStyle(document.querySelector('.chip .glyph')).color, getComputedStyle(document.querySelector('.chip'), '::after').backgroundColor, getComputedStyle(document.querySelector('.readout .in')).backgroundColor, document.querySelector(`.tile[data-id=${id}]`)?.className ?? ''], s.id);
    assert.deepEqual([chip, bar, into], [tone(s), tone(s), tone(s)], s.name);
    if (key) assert.match(key, new RegExp(`\\b${s.color ?? s.pod ?? s.beam}\\b`), s.name);
    if (['resupply', 'mines', 'machinegun', 'laser'].includes(s.id)) { await page.evaluate((id) => document.querySelector(`.tile[data-id=${id}]`)?.scrollIntoView({ inline: 'center', behavior: 'instant' }), s.id); await wait(300); await page.screenshot({ path: `${shots}colors-${s.id}.png` }); }
  }
  assert.deepEqual(page.errors, []);
  await page.context().close();
  console.log(`ok  colors: the arrows of all ${data.length} stratagems have the color of their icon, on the Codes screen and on the bridge`);
}

// 2c. The Codes screen: it scrolls by touch without starting anything, a tap plays a mini-game, and afterwards the shift goes on.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('codes') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), top = () => page.evaluate(() => document.querySelector('.shelf').scrollTop), flick = async (dy) => { await page.drag(w / 2, h / 2, 0, dy, 8); await wait(900); };
  const start = page.locator('.sheet.start');
  assert.equal(await start.locator('button').count(), 7, 'the menu has more on it than the level, the start, Stratagems, Codes, Sound and the speed log');
  await page.screenshot({ path: `${shots}codes-${w}x${h}-menu.png` });
  await page.locator('[data-codes]').tap();
  await page.waitForSelector('.sheet.codes');
  await page.screenshot({ path: `${shots}codes-${w}x${h}.png` });
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-play]')].map((b) => b.dataset.play));
  assert.deepEqual(rows, [...data.map((s) => s.id).filter((id) => STRIKES.includes(id)), 'frank', 'ferry', 'lift']);
  assert.equal(await page.locator('.shelf li').count(), data.length + 3);
  const bad = await page.evaluate(() => { const go = document.querySelector('.go').getBoundingClientRect(), list = document.querySelector('.shelf'); return [go.bottom > innerHeight && 'the way out is off the screen', list.scrollWidth > list.clientWidth && 'the list is too wide', list.clientHeight < innerHeight * 0.4 && 'the list is too short', [...document.querySelectorAll('.shelf li > *')].some((r) => r.getBoundingClientRect().height < 44) && 'a row is too small for a thumb'].filter(Boolean); });
  assert.deepEqual(bad, []);
  for (let i = 0, was = -1; i < 20 && (await top()) !== was; i++) { was = await top(); await flick(-h * 0.35); }
  assert.ok(await page.evaluate(() => { const l = document.querySelector('.shelf'); return l.scrollTop > 100 && l.scrollTop + l.clientHeight > l.scrollHeight - 2; }), 'a thumb does not reach the end of the list');
  assert.equal(await page.locator('.sheet.codes').count(), 1, 'scrolling started a mini-game');
  await page.screenshot({ path: `${shots}codes-${w}x${h}-end.png` });
  // A shift that has begun waits for you, and the level of the switch is the one you play.
  await page.locator('.go').tap();
  await page.begin('Standard');
  await page.waitForFunction(() => document.querySelector('.requests')?.innerText.trim());
  const calls = () => page.evaluate(() => document.querySelector('.requests').innerText);
  const before = await calls();
  await page.locator(`.key.${(await page.code())[0]}`).tap();
  await page.waitForFunction(() => document.querySelectorAll('.readout .in').length === 1);
  await page.locator('header button', { hasText: 'Codes' }).tap();
  await page.locator('[data-pace=recruit]').tap();
  await page.locator('[data-play=tesla]').scrollIntoViewIfNeeded();
  const at = await top();
  await page.locator('[data-play=tesla]').tap();
  await page.waitForFunction(() => window.wire?.wire.difficulty === 'recruit' || window.wire?.difficulty === 'recruit' || document.querySelector('.console.wiring'), null, { timeout: 60000 });
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForSelector('.sheet.paused');
  assert.match(await page.locator('.sheet.paused p').innerText(), /Tesla Tower/);
  assert.equal(await page.locator('.sheet.paused .level').count(), 1, 'the pause of a practice offers a mission');
  await page.screenshot({ path: `${shots}codes-${w}x${h}-paused.png` });
  await page.locator('.quit').tap();
  await page.waitForSelector('.sheet.codes');
  assert.ok(Math.abs((await top()) - at) < 3, 'the list lost its place');
  assert.equal(await page.locator('.last-run').count(), 0, 'a result for a game that was left');
  await page.locator('[data-pace=standard]').tap();
  await page.evaluate(() => { const { setTimeout: soon } = window; window.setTimeout = (f, ms, ...rest) => soon(f, ms === 2300 ? 15000 : ms, ...rest); }); // the slip stays up long enough to be read without a graphics chip (HOLD in PaySlip)
  await page.play('railcannon'); // over by itself in a few seconds, which it never is on Recruit
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  assert.match(await page.locator('li:has([data-play=railcannon]) .last-run').innerText(), /destroyed/);
  await page.locator('.slip .stamp').waitFor(); await wait(800); // it says how well it went, and pays nothing
  assert.match(await page.locator('.slip').innerText(), /no slips\s+Performance \d+%/); assert.equal(await page.locator('.slip .sum').count(), 0, 'practice pays');
  assert.deepEqual(await page.evaluate(() => { const a = document.querySelector('.slip li').getBoundingClientRect(), b = document.querySelector('.stamp').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(document.querySelector('.slip li')); return [b.left < r.getBoundingClientRect().right && b.top < a.bottom && 'the stamp is over the words'].filter(Boolean); }), []);
  await page.screenshot({ path: `${shots}codes-${w}x${h}-slip.png` });
  await page.waitForSelector('.slip', { state: 'detached' });
  assert.deepEqual(await page.evaluate(() => [JSON.parse(localStorage.getItem('ship-master')).slips, document.querySelector('.sheet .purse').innerText.trim()]), [0, '0'], 'practice was paid');
  await page.screenshot({ path: `${shots}codes-${w}x${h}-played.png` });
  await page.locator('.go', { hasText: 'Back to the bridge' }).tap();
  await page.waitForSelector('.console:not(.covered)');
  assert.equal(await calls(), before, 'the shift is another one');
  assert.equal(await page.entered(), 1, 'the shift lost its place');
  assert.deepEqual(page.errors, []);
  console.log(`ok  codes ${w}x${h}: scrolls by touch, ${rows.length} to play, and the shift was still there`);
  await page.context().close();
}

// 2a. A new player is shown how to answer a call: the code, the tile, and on the next call that the code can be skipped. Nothing of it covers what it is about.
for (const [w, h] of [[390, 763], [320, 568], [440, 860]].filter(([w]) => run('lesson') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, true, plain, null, {}), name = `${shots}lesson-${w}x${h}`;
  const card = async (kind, text) => {
    await page.waitForSelector(`.lesson[data-step=${kind}]`); await wait(350);
    assert.match(await page.locator('.lesson').innerText(), text);
    assert.deepEqual(await page.evaluate(() => { // on the screen, and over nothing that you need
      const a = document.querySelector('.lesson').getBoundingClientRect(), over = (q) => [...document.querySelectorAll(q)].filter((e) => { const b = e.getBoundingClientRect(); return b.width && getComputedStyle(e).visibility !== 'hidden' && a.top < b.bottom && a.bottom > b.top && a.left < b.right && a.right > b.left; }).map(() => q);
      return [a.left < 0 || a.right > innerWidth ? 'off the screen' : [], ['header button', '.mission h2', '.mission p', '.chip', '.readout', '.caption', '.result'].map(over)].flat(3);
    }), [], `${kind} at ${w}`);
    await page.screenshot({ path: `${name}-${kind}.png` });
  };
  const next = () => page.evaluate(() => window.shift.active.stratagemId), taught = () => page.evaluate(() => JSON.parse(localStorage.getItem('ship-master')).taught);
  await wait(500); await page.screenshot({ path: `${name}-menu.png` });
  assert.equal(await page.locator('.lesson, .key.guide').count(), 0, 'nobody calls before you man your console');
  await page.locator('.begin').tap();
  await card('enter', /Enter this code[^]*Recognize it/);
  const first = await next(), code = await page.code();
  await page.locator(`.key.${code[0] === 'up' ? 'down' : 'up'}`).tap(); // a wrong one: the lesson stays, and points at the first arrow again
  await page.waitForFunction(() => /Wrong arrow/.test(document.querySelector('.hint').textContent));
  for (const a of code) { await page.waitForSelector(`.key.${a}.guide`); assert.equal(await page.locator('.key.guide').count(), 1); await page.locator(`.key.${a}`).tap(); await wait(60); }
  await card('find', /They need the|code of its own/);
  assert.equal(await page.locator('.key.guide').count(), 0);
  assert.match(await page.locator('.pick-now').innerText(), /tap the lit stratagem/); // on the pad, over the keys and nothing else
  assert.deepEqual(await page.evaluate(() => {
    const r = (q) => document.querySelector(q).getBoundingClientRect(), m = r('.pick-now'), pad = r('.pad'), words = document.querySelector('.pick-now');
    return [m.top < pad.top || m.bottom > pad.bottom || m.left < pad.left || m.right > pad.right ? 'off the pad' : [], words.scrollHeight > words.clientHeight + 1 || words.scrollWidth > words.clientWidth + 1 ? 'cut off' : [], [...document.querySelectorAll('.key .glyph')].some((k) => { const b = k.getBoundingClientRect(); return b.top < m.top || b.bottom > m.bottom || b.left < m.left || b.right > m.right; }) ? 'a key shows' : []].flat();
  }), []);
  await page.locator('header button', { hasText: 'Pause' }).tap(); await page.waitForSelector('.sheet.paused'); assert.equal(await page.locator('.lesson').count(), 0, 'not over the pause screen');
  await page.locator('.go').tap(); // still there after a pause
  await page.waitForSelector('.lesson[data-step=find]');
  await page.waitForFunction((i) => { const b = document.querySelector(`[data-id=${i}] .face`).getBoundingClientRect(); return Math.abs(b.left + b.width / 2 - innerWidth / 2) < 12; }, first); // it comes to the middle by itself
  await wait(200);
  await page.evaluate((i) => document.querySelector(`.tile:not([data-id=${i}]) .face`).scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' }), first); await wait(200);
  await page.locator(`.tile:not([data-id=${first}]) .face`).first().tap(); // the wrong tile: only the error, and then the same step again
  await page.waitForSelector('.crashed .error'); assert.equal(await page.locator('.lesson, .pick-now').count(), 0); await page.screenshot({ path: `${name}-error.png` });
  await card('find', /They need the|code of its own/); assert.equal(await next(), first);
  await page.waitForFunction((i) => { const b = document.querySelector(`[data-id=${i}] .face`).getBoundingClientRect(); return Math.abs(b.left + b.width / 2 - innerWidth / 2) < 12; }, first);
  await wait(200); await page.screenshot({ path: `${name}-again.png` });
  await page.locator(`[data-id=${first}] .face`).tap();
  await card('skip', /Recognize this code[^]*Skip the arrows/);
  assert.equal(await page.locator('.pick-now').count(), 0, 'the next call has its keys back');
  assert.equal(await taught(), 1);
  const second = await next();
  await page.evaluate((i) => document.querySelector(`[data-id=${i}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }), second); await wait(200);
  await page.locator(`[data-id=${second}] .face`).tap();
  await page.waitForFunction(() => !document.querySelector('.lesson') && window.shift.stats.correct === 2); await wait(300);
  assert.equal(await page.locator('.lesson').count(), 0, 'it does not stop');
  assert.equal(await taught(), 2);
  assert.deepEqual(page.errors, []);
  console.log(`ok  lesson ${w}x${h}: the code, the tile, and then without the code`);
  await page.context().close();
}

// 2b. Starting over, from the end of the Codes screen: asks first, and leaves nothing behind but the sound and the time limits.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('reset') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, true, browser, 'veteran', { slips: 1240, mission: 4, open: 5, owned: ['gatling', 'strafing'], mute: true, best: { standard: 9 }, copies: { Almo: 7 }, ships: 3 });
  const kept = () => page.evaluate(() => [localStorage.getItem('ship-master'), localStorage.getItem('ship-master-shift')]);
  await page.locator('.begin').tap(); // with a mission on
  await page.waitForFunction(() => document.querySelector('.requests'));
  await page.locator(`.key.${(await page.code())[0]}`).tap();
  await page.waitForFunction(() => document.querySelectorAll('.readout .in').length === 1);
  await page.locator('header button', { hasText: 'Codes' }).tap();
  const before = await kept();
  assert.ok(before[1], 'no mission to lose');
  await page.evaluate(() => { const l = document.querySelector('.shelf'); l.scrollTop = l.scrollHeight; });
  await page.screenshot({ path: `${shots}reset-${w}x${h}.png` });
  const at = await page.locator('[data-reset]').boundingBox(), twice = () => page.touchscreen.tap(at.x + at.width * 0.75, at.y + at.height / 2);
  await twice(); await twice(); // a double tap does not get past the question
  await page.waitForSelector('.really');
  assert.deepEqual(await kept(), before, 'a double tap threw everything away');
  await page.waitForSelector('[data-wipe]:not(:disabled)');
  const text = await page.locator('.really p').innerText();
  assert.match(text, /1,240 slips, the 2 stratagems you bought, missions up to level 5 and the mission you are on/);
  assert.ok(await page.evaluate(() => { const b = document.querySelector('[data-wipe]').getBoundingClientRect(), l = document.querySelector('.shelf').getBoundingClientRect(); return b.bottom <= l.bottom + 1 && b.height >= 44; }), 'the question is out of sight');
  await page.screenshot({ path: `${shots}reset-${w}x${h}-sure.png` });
  await page.locator('[data-keep]').tap();
  await page.waitForSelector('[data-reset]');
  assert.deepEqual(await kept(), before, 'keeping it changed something');
  await page.locator('[data-reset]').tap();
  await Promise.all([page.waitForEvent('load'), page.locator('[data-wipe]').tap()]);
  await page.jump();
  const [saved, shift] = await kept(), now = JSON.parse(saved);
  assert.deepEqual([shift, now.slips, now.open, now.mission, now.owned, now.copies, now.ships, now.best], [null, 0, 1, 1, [], {}, 1, {}]);
  assert.deepEqual([now.mute, now.level], [true, 'veteran'], 'the settings went too');
  assert.match(await page.locator('.pick b').innerText(), /1/);
  await page.screenshot({ path: `${shots}reset-${w}x${h}-after.png` });
  assert.deepEqual(page.errors, []);
  console.log(`ok  reset ${w}x${h}: asked first, then a new player with a ship of their own`);
  await page.context().close();
}

// 3. The laser: steer it, pause it, burn things, come back.
const laser = [[390, 763, 1], [1440, 900, 0]].filter(() => run('laser'));
for (const [w, h, touch] of laser) {
  const page = await open(w, h, !!touch);
  await page.play('laser');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.strike')).opacity === '1', null, { timeout: 20000 });
  const left = async () => +(await page.locator('.strike .clock b').innerText());
  // Sweep the field from side to side, the way a player hunting for bots would.
  const began = Date.now();
  let paused = false, x = w / 2, y = h / 2;
  if (touch) await page.touch('touchStart', [[x, y]]);
  for (;;) {
    if (await page.locator('.verdict').count()) break;
    const a = (Date.now() - began) / 750; // about as fast as the laser can follow
    x = w / 2 + w * 0.4 * Math.sin(a); y = h * 0.45 + h * 0.28 * Math.sin(a * 0.37);
    if (touch) await page.touch('touchMove', [[x, y]]); else await page.mouse.move(x, y);
    await wait(40);
    if (paused || (await left()) > 11) continue;
    paused = true;
    if (touch) await page.touch('touchEnd', []);
    await page.screenshot({ path: `${shots}laser-${w}x${h}.png` });
    const cut = await page.evaluate(() => [...document.querySelectorAll('.strike .top, .strike .bottom, .strike .top button')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight; }).length);
    assert.equal(cut, 0, 'a readout is off the screen');
    await page.locator('.strike button').click();
    await page.waitForSelector('.sheet.paused');
    const held = await left();
    await wait(600);
    assert.equal(await left(), held, 'the clock ran while paused');
    await page.locator('.go').click();
    if (touch) await page.touch('touchStart', [[x, y]]);
  }
  if (touch) await page.touch('touchEnd', []);
  const [, killed, of] = (await page.locator('.strike .bottom strong').innerText()).match(/(\d+)\s*of (\d+)/);
  assert.ok(+killed > 0, 'sweeping the whole field burned nothing');
  await page.screenshot({ path: `${shots}laser-${w}x${h}-end.png` });
  await page.locator('.sheet.codes').waitFor({ timeout: 20000 });
  assert.match(await page.locator('.last-run').innerText(), new RegExp(`${killed} of ${of}`));
  assert.deepEqual(page.errors, []);
  console.log(`ok  laser ${w}x${h}: ${killed} of ${of} burned, paused and came back`);
  await page.context().close();
}

// 3b. The tapped strikes: shells land where they are tapped, one at a time, and the railcannon takes one shot.
for (const [w, h, touch] of [[390, 763, 1], [1440, 900, 0]].filter(([w]) => run('strikes') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, !!touch);
  const tap = async (x, y) => { if (touch) { await page.touch('touchStart', [[x, y]]); await page.touch('touchEnd', []); } else await page.mouse.click(x, y); };
  const shown = () => page.waitForFunction(() => getComputedStyle(document.querySelector('.strike')).opacity === '1', null, { timeout: 20000 });
  // A slow computer can miss the two seconds the verdict is up, so the page writes it down.
  await page.evaluate(() => new MutationObserver(() => { const v = document.querySelector('.console.away .verdict'); if (v) window.verdict = v.textContent; }).observe(document.body, { childList: true, subtree: true, attributes: true }));
  await page.play('barrage380');
  await shown();
  // The circle and the crowds in it are somewhere else every time, so every shell goes to a new place: a tap on an empty gun would waste one.
  const spots = [[0.3, 0.3], [0.7, 0.35], [0.5, 0.62], [0.25, 0.55], [0.75, 0.6], [0.5, 0.25], [0.2, 0.42], [0.8, 0.47], [0.35, 0.7], [0.65, 0.7], [0.5, 0.45]];
  for (let i = 0; !(await page.evaluate(() => window.verdict)); i++) {
    await page.waitForFunction(() => window.verdict || document.querySelector('.load .ready'));
    const [x, y] = spots[i % spots.length];
    await tap(x * w, y * h);
    if (i === 5) await page.screenshot({ path: `${shots}salvo-${w}x${h}.png` });
    await wait(150);
  }
  const [, killed] = (await page.locator('.strike .bottom strong').textContent()).match(/(\d+)\s*of/);
  assert.ok(+killed > 0, 'shelling the whole field hit nothing');
  await page.locator('.last-run').waitFor({ timeout: 20000 });
  assert.match(await page.locator('.last-run').innerText(), new RegExp(`${killed} of `));
  // Its two sisters: the small quick one, and the one that has to set the whole circle on fire.
  for (const [id, line] of [['barrage120', /destroyed/], ['napalm', /[1-9]\d*% on fire/]]) {
    await page.evaluate(() => { window.verdict = ''; });
    await page.play(id);
    await shown();
    for (let i = 0; !(await page.evaluate(() => window.verdict)); i++) {
      const a = i * 2.4, out = 0.3 * Math.sqrt((i % 14) / 14);
      await tap((0.5 + Math.cos(a) * out) * w, 0.46 * h + Math.sin(a) * out * Math.min(w, h));
      if (i === 30) await page.screenshot({ path: `${shots}${id}-${w}x${h}.png` });
      await wait(150);
    }
    await page.screenshot({ path: `${shots}${id}-${w}x${h}-end.png` });
    await page.locator('.sheet.codes').waitFor({ timeout: 20000 });
    assert.match(await page.locator('.last-run').innerText(), line);
  }
  await page.evaluate(() => { window.verdict = ''; });
  await page.play('railcannon');
  await shown();
  await page.waitForFunction(() => +document.querySelector('.strike .clock b').innerText > 0);
  for (let y = 0.15; y < 0.8 && !(await page.evaluate(() => window.verdict)); y += 0.12) for (const x of [0.2, 0.4, 0.6, 0.8]) await tap(x * w, y * h);
  await page.waitForFunction(() => window.verdict, null, { timeout: 20000 });
  const verdict = await page.evaluate(() => window.verdict);
  await page.screenshot({ path: `${shots}rail-${w}x${h}.png` });
  await page.locator('.sheet.codes').waitFor({ timeout: 20000 });
  assert.match(await page.locator('.last-run').innerText(), /destroyed/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  strikes ${w}x${h}: 380 destroyed ${killed}; railcannon said "${verdict.replace(/\s+/g, ' ')}"`);
  await page.context().close();
}

// 3b2. The Precision Strike: the sight floats by itself, a tap does not move it, and Fire sends the one shell.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('precision') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, true);
  await page.evaluate(() => new MutationObserver(() => { const v = document.querySelector('.console.away .verdict'); if (v) window.verdict = v.textContent; }).observe(document.body, { childList: true, subtree: true, attributes: true }));
  await page.play('precision');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.strike')).opacity === '1', null, { timeout: 20000 });
  const box = await page.locator('.drop.fire').boundingBox(), hint = await page.locator('.strike .order').boundingBox();
  assert.ok(box.width >= 88 && box.x >= 0 && box.x + box.width <= w && box.y + box.height <= h, 'the Fire button is off the screen');
  assert.ok(hint.y + hint.height <= box.y + 1, 'the hint is under the Fire button');
  await page.screenshot({ path: `${shots}precision-${w}x${h}.png` });
  // The page's own clock presses Fire the moment it lights up; by the time a tap gets here from outside, the sight has gone by.
  await page.evaluate(() => { const b = document.querySelector('.drop.fire'), look = () => (b.classList.contains('now') ? b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })) : requestAnimationFrame(look)); look(); });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.drop.fire')).visibility === 'hidden', null, { timeout: 40000 });
  await page.waitForFunction(() => window.verdict, null, { timeout: 20000 });
  await page.screenshot({ path: `${shots}precision-${w}x${h}-end.png` });
  const verdict = await page.evaluate(() => window.verdict);
  assert.match(verdict, /Direct hit|Dead center/);
  await page.locator('.sheet.codes').waitFor({ timeout: 20000 });
  assert.match(await page.locator('.last-run').innerText(), /destroyed.*one shell/);
  // Tapping anywhere else fires it too.
  await page.evaluate(() => { window.verdict = ''; });
  await page.play('precision');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.strike')).opacity === '1' && +document.querySelector('.strike .clock b').innerText > 0, null, { timeout: 20000 });
  while (!(await page.evaluate(() => getComputedStyle(document.querySelector('.drop.fire')).visibility === 'hidden'))) { await page.touch('touchStart', [[w * 0.5, h * 0.3]]); await page.touch('touchEnd', []); await wait(150); }
  await page.waitForFunction(() => window.verdict, null, { timeout: 20000 });
  assert.deepEqual(page.errors, []);
  console.log(`ok  precision ${w}x${h}: Fire said "${verdict}", a tap anywhere said "${await page.evaluate(() => window.verdict)}"`);
  await page.context().close();
}

// 3b3. The EMS: dragging changes the wave both ways, a fitting wave locks with the button, and the bots stop.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('ems') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, true, browser, process.argv[4] ?? 'recruit');
  await page.evaluate(() => new MutationObserver(() => { const v = document.querySelector('.console.away .verdict'); if (v?.innerText) window.verdict = v.innerText; }).observe(document.body, { childList: true, subtree: true, attributes: true }));
  await page.play('ems');
  await page.waitForFunction(() => window.ems?.tuning && getComputedStyle(document.querySelector('.strike')).opacity === '1', null, { timeout: 60000 });
  const lock = await page.box('.scope .latch'), tube = await page.box('.tube'), hint = await page.box('.strike .bottom span');
  assert.ok(lock.height >= 50 && lock.x >= 0 && lock.x + lock.width <= w && lock.y + lock.height <= h, 'the Lock button is off the screen');
  assert.ok(tube.height > 100, `only ${tube.height} px for the waves`);
  assert.ok(lock.y >= tube.y + tube.height && lock.width > tube.width * 0.9, 'the Lock button is not under the waves');
  assert.ok(hint.y + hint.height <= (await page.box('.scope')).y + 1, 'the hint is under the console');
  await page.screenshot({ path: `${shots}ems-${w}x${h}.png` });
  const waves = await page.evaluate(() => window.ems.bands.length);
  for (let i = 0; i < waves; i++) {
    await page.waitForFunction((n) => window.ems.at === n && window.ems.tuning, i);
    for (let tries = 0; tries < 12; tries++) { // drags by what is still between the two waves
      const [tall, long, match] = await page.evaluate(() => { const { yours, band: { theirs }, match } = window.ems; return [theirs.tall - yours.tall, theirs.long - yours.long, match]; });
      if (tries === 1 && !i) await page.screenshot({ path: `${shots}ems-${w}x${h}-near.png` });
      if (match > 0.8) break;
      await page.drag(w / 2 - long * 165, h * (i % 2 ? 0.7 : 0.35) + tall * 105, long * 330, -tall * 210); // on the map too, not only on the console
    }
    await page.touch('touchStart', [await page.mid('.scope .latch')]); await page.touch('touchEnd', []);
    await page.waitForFunction((n) => window.ems.bands[n].match !== null, i);
    if (i === 1) await page.screenshot({ path: `${shots}ems-${w}x${h}-locked.png` });
  }
  const matches = await page.evaluate(() => window.ems.bands.map((b) => b.match));
  assert.ok(matches.every((m) => m > 0.5), `locked at ${matches}`);
  for (const [name, after] of [['hit', 0.3], ['still', 1.6]]) { await page.waitForFunction((s) => window.ems.time > window.ems.landsAt + s, after); await page.screenshot({ path: `${shots}ems-${w}x${h}-${name}.png` }); }
  await page.waitForSelector('.console.away .verdict');
  await page.screenshot({ path: `${shots}ems-${w}x${h}-end.png` });
  const verdict = await page.evaluate(() => window.verdict); // a picture can take longer than the words stay up
  assert.match(verdict, /Nobody moves|Perfect silence/);
  await page.locator('.sheet.codes').waitFor();
  assert.match(await page.locator('.last-run').innerText(), /stopped for/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  ems ${w}x${h}: locked at ${matches.map((m) => Math.round(m * 100)).join(', ')}%, "${verdict.replace(/\s+/g, ' ')}"`);
  await page.context().close();
}

// 3c. The Airburst: arrows tapped as they reach their pads burst shells, and the pads stay clear of the readouts.
for (const [w, h, touch] of [[390, 763, 1], [320, 568, 1], [1440, 900, 0]].filter(([w]) => run('airburst') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, !!touch);
  // Software drawing is far too slow for a hand on the other side of a socket, so the drummer sits in the page.
  await page.evaluate(() => {
    const done = new WeakSet();
    setInterval(() => {
      const pads = document.querySelectorAll('.console.away .pads span'), v = document.querySelector('.console.away .verdict');
      if (v) window.verdict = v.textContent;
      if (pads.length) for (const n of document.querySelectorAll('.note')) {
        if (done.has(n) || n.style.display === 'none') continue;
        const lane = +n.className.match(/l(\d)/)[1], q = pads[lane].getBoundingClientRect(), r = n.getBoundingClientRect();
        if (r.top + r.height / 2 < q.top + q.height * 0.3) continue;
        done.add(n);
        pads[lane].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'touch', clientX: q.left + q.width / 2, clientY: q.top + 5 }));
      }
    }, 8);
  });
  await page.play('airburst');
  await page.waitForFunction(() => +document.querySelector('.strike .clock b')?.innerText < 9 && +document.querySelector('.strike .bottom strong').textContent.match(/\d+/)[0] > 0, null, { timeout: 60000 });
  await page.screenshot({ path: `${shots}airburst-${w}x${h}.png` });
  const bad = await page.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect(), pads = box('.pads'), low = box('.strike .bottom strong'), wide = document.querySelector('.pads span').getBoundingClientRect();
    return [pads.left < 0 && 'pads off the left', pads.right > innerWidth && 'pads off the right', pads.bottom > low.top + 1 && 'pads over the count', low.bottom > innerHeight && 'count off the screen', wide.width < 60 && 'pads too small'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  await page.waitForFunction(() => window.verdict, null, { timeout: 60000 });
  await page.locator('.last-run').waitFor({ timeout: 20000 });
  assert.deepEqual(page.errors, []);
  console.log(`ok  airburst ${w}x${h}: ${await page.evaluate(() => window.verdict)} ${await page.locator('.last-run').innerText()}`);
  await page.context().close();
}

// 3d. The Gatling: one tap anywhere as each round reaches the chamber.
for (const [w, h, touch] of [[390, 763, 1], [320, 568, 1], [1440, 900, 0]].filter(([w]) => run('gatling') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, !!touch);
  await page.evaluate(() => {
    const done = new WeakSet();
    setInterval(() => {
      const box = document.querySelector('.console.away .chamber')?.getBoundingClientRect(), v = document.querySelector('.console.away .verdict');
      if (v) window.verdict = v.textContent;
      if (box) for (const n of document.querySelectorAll('.round')) {
        const r = n.getBoundingClientRect();
        if (done.has(n) || !n.style.transform || n.style.display === 'none' || r.left + r.width / 2 > box.right - box.width * 0.3) continue;
        done.add(n);
        document.querySelector('.strike').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'touch', clientX: innerWidth / 2, clientY: innerHeight / 3 }));
      }
    }, 8);
  });
  await page.play('gatling');
  await page.waitForFunction(() => +document.querySelector('.strike .clock b')?.innerText < 7 && +document.querySelector('.strike .bottom strong').textContent.match(/\d+/)[0] > 0, null, { timeout: 60000 });
  await page.screenshot({ path: `${shots}gatling-${w}x${h}.png` });
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(q).getBoundingClientRect(), belt = box('.chamber'), low = box('.strike .bottom strong');
    return [belt.bottom > low.top + 1 && 'belt over the count', low.bottom > innerHeight && 'count off the screen', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  await page.waitForFunction(() => window.verdict, null, { timeout: 60000 });
  await page.locator('.last-run').waitFor({ timeout: 20000 });
  await page.screenshot({ path: `${shots}practice-${w}x${h}.png` });
  assert.deepEqual(page.errors, []);
  console.log(`ok  gatling ${w}x${h}: ${await page.evaluate(() => window.verdict)} ${await page.locator('.last-run').innerText()}`);
  await page.context().close();
}

// 3e2. The 500kg: one thumb flies, the other drops, then a swipe up and a second press get her out. Slow hands do not.
for (const [pace, ...say] of [['quick', 'Clean getaway'], ['slow', 'A bit crispy', 'Extra crispy']].filter(([p]) => run('heavy') && (!process.argv[3] || process.argv[3] === p))) {
  const page = await open(390, 763);
  await page.evaluate((quick) => {
    const send = (el, type, x, y, id = 7) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, button: 0, pointerType: 'touch', clientX: x, clientY: y }));
    window.legs = new Set(); window.said = new Set();
    let down = false, pulled = false;
    const hands = () => { // once a frame: a timer can starve while the picture is drawn without a graphics chip
      requestAnimationFrame(hands);
      const c = document.querySelector('.console.away .cockpit'), v = document.querySelector('.console.away .verdict'), caption = document.querySelector('.caption');
      if (caption) window.said.add(caption.textContent);
      if (v) window.verdict = v.querySelector('h2').textContent;
      if (!c || !c.dataset.leg) return;
      const { leg } = c.dataset, view = document.querySelector('.strike'), way = c.querySelector('.way'), range = c.querySelector('.range'), drop = c.querySelector('.drop');
      window.legs.add(leg);
      if (leg === 'drop' || (leg === 'punch' && quick)) { send(drop, 'pointerdown', 330, 640, 8); return send(drop, 'pointerup', 330, 640, 8); }
      if (leg === 'pull') { if (quick && !pulled) { pulled = true; send(view, 'pointermove', 200, 330); } return; }
      view.setPointerCapture = () => {};
      const at = +(/translate\((-?[\d.]+)px/.exec(range.style.transform)?.[1] ?? 0) - 16 - innerWidth / 2;
      if (!down) { send(view, 'pointerdown', 200, 400); down = true; }
      if (leg !== 'away') send(view, 'pointermove', 200 + (way.style.display !== 'none' ? (way.classList.contains('left') ? -64 : 64) : Math.max(-64, Math.min(64, at / 2))), 400);
    };
    hands();
  }, pace === 'quick');
  await page.play('bomb500');
  for (const leg of ['in', 'pull']) { await page.waitForFunction((l) => window.legs.has(l), leg, { timeout: 90000 }); await page.screenshot({ path: `${shots}heavy-${pace}-${leg}.png` }); }
  await page.waitForFunction(() => window.verdict, null, { timeout: 90000 });
  await page.screenshot({ path: `${shots}heavy-${pace}-end.png` });
  await page.locator('.last-run').waitFor({ timeout: 30000 });
  const verdict = await page.evaluate(() => window.verdict);
  assert.ok(say.includes(verdict), `${pace}: ${verdict}`);
  assert.equal(await page.evaluate(() => window.legs.has('punch')), pace === 'quick');
  assert.deepEqual(page.errors, []);
  console.log(`ok  500kg, ${pace} hands: ${verdict} ${(await page.evaluate(() => [...window.said])).join(' | ')}`);
  await page.context().close();
}

// 3e. Eagle-1: a thumb steers toward the arrow, then toward the light, and the other one drops.
for (const [w, h, touch] of [[390, 763, 1], [320, 568, 1], [1440, 900, 0]].filter(([w]) => run('eagle') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, !!touch);
  await page.evaluate(() => {
    const send = (el, type, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, button: 0, pointerType: 'touch', clientX: x, clientY: innerHeight / 2 }));
    window.said = new Set(); window.legs = new Set();
    let down = false;
    setInterval(() => {
      const c = document.querySelector('.console.away .cockpit'), v = document.querySelector('.console.away .verdict'), caption = document.querySelector('.caption');
      if (caption) window.said.add(caption.textContent);
      if (v) window.verdict = v.innerText.replace(/\s+/g, ' ');
      if (!c || !c.dataset.leg) return;
      const { leg } = c.dataset, view = document.querySelector('.strike'), way = c.querySelector('.way'), range = c.querySelector('.range');
      window.legs.add(leg);
      if (leg === 'drop') return send(c.querySelector('.drop'), 'pointerdown', 0);
      view.setPointerCapture = () => {};
      const at = +(/translate\((-?[\d.]+)px/.exec(range.style.transform)?.[1] ?? 0) - 16 - innerWidth / 2;
      if (!down) { send(view, 'pointerdown', 200); down = true; }
      send(view, 'pointermove', 200 + (way.style.display !== 'none' ? (way.classList.contains('left') ? -64 : 64) : Math.max(-64, Math.min(64, at / 2))));
    }, 8);
  });
  await page.play('airstrike');
  await page.waitForFunction(() => window.legs.has('in'), null, { timeout: 90000 });
  await page.screenshot({ path: `${shots}eagle-${w}x${h}.png` });
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(q).getBoundingClientRect(), hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const drop = box('.drop'), tell = box('.tell'), low = box('.strike .bottom strong'), said = document.querySelector('.caption')?.getBoundingClientRect();
    return [drop.width < 80 && 'small drop button', hit(drop, low) && 'drop over the count', hit(drop, tell) && 'drop over the order', hit(tell, low) && 'order over the count', said && hit(said, tell) && 'caption over the order',
      (drop.right > innerWidth || low.bottom > innerHeight) && 'off the screen', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  await page.waitForFunction(() => window.verdict, null, { timeout: 90000 });
  await page.locator('.last-run').waitFor({ timeout: 30000 });
  const said = await page.evaluate(() => [...window.said]);
  assert.ok(said.some((s) => s.startsWith('Eagle-1')), 'Eagle-1 never spoke');
  assert.deepEqual(page.errors, []);
  console.log(`ok  eagle ${w}x${h}: ${await page.evaluate(() => window.verdict)} ${said.join(' | ')}`);
  await page.context().close();
}

// 3e4. The cluster bomb, smoke, gas and rockets: one thumb steers, and the other holds the button down for as long as it should.
for (const [w, h, touch, id, most] of [[390, 763, 1], [320, 568, 1]].filter(([w]) => run('eagles') && (!process.argv[3] || +process.argv[3] === w)).flatMap((size) => [['strafing', 'dots'], ['cluster', 'mid'], ['smoke', 'dash'], ['gas', 'mad'], ['rocketpods', 'lock']].filter(([c]) => !process.argv[4] || process.argv[4] === c).map((c) => [...size, ...c]))) {
  const page = await open(w, h, !!touch);
  await page.evaluate(() => {
    const send = (el, type, x, y, id) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, button: 0, pointerType: 'touch', clientX: x, clientY: y }));
    window.legs = new Set(); window.said = new Set(); window.tells = new Set();
    let down = false, held = false, was = Infinity;
    const hands = () => {
      requestAnimationFrame(hands);
      const c = document.querySelector('.console.away .cockpit'), v = document.querySelector('.console.away .verdict'), caption = document.querySelector('.caption'), r = window.strike;
      if (caption) window.said.add(caption.textContent);
      if (v) window.verdict = v.innerText.replace(/\s+/g, ' ');
      if (v && r) window.score = r.result.score;
      if (!c?.dataset.leg || !r) return;
      const view = document.querySelector('.strike'), drop = c.querySelector('.drop'), { leg } = c.dataset;
      window.legs.add(leg); window.tells.add(c.querySelector('.tell').textContent);
      view.setPointerCapture = () => {};
      if (!down) { send(view, 'pointerdown', 150, 400, 7); down = true; }
      send(view, 'pointermove', 150 + 64 * Math.max(-1, Math.min(1, r.bearing * (r.kind === 'strafe' && r.letGoAt !== null ? 5 : 2))), 400, 7); // her guns turn her, so there a hand that sees her drift off the road pushes harder
      if (r.kind === 'strafe') { // one thumb hammers, and a flick of the other one pulls her up
        if (r.hot) { send(drop, 'pointerdown', w - 60, h - 120, 8); send(drop, 'pointerup', w - 60, h - 120, 8); }
        if (leg === 'pull' && !window.held) { const step = r.step; r.step = () => []; window.held = { go: () => { r.step = step; window.held.done = true; } }; } // time stands still
        if (leg === 'pull' && window.held.done && r.spare < 0.35 && !window.pulled) { window.pulled = true; for (const [k, y] of [350, 300, 250].entries()) setTimeout(() => send(view, 'pointermove', 150, y, 7), 16 * k); }
        return;
      }
      const want = r.kind === 'rockets' ? r.worthIt && !!window.held?.done && !held : r.kind === 'cluster' ? leg === 'drop' : held || r.miss < 4 || (r.miss > was && was < 14);
      if (want !== held) { send(drop, want ? 'pointerdown' : 'pointerup', w - 60, h - 120, 8); held = want; }
      was = r.miss;
      if (r.kind !== 'rockets') return;
      const prey = c.querySelector('.prey');
      if (r.worthIt && !window.held) { const step = r.step; r.step = () => []; window.held = { go: () => { r.step = step; window.held.done = true; } }; } // time stands still
      else if (window.held && !window.held.half && prey.style.display === '' && prey.innerText.toLowerCase() === r.lock?.name.toLowerCase()) { const b = prey.getBoundingClientRect(); Object.assign(window.held, { half: parseFloat(prey.style.getPropertyValue('--half')), mid: [b.x, b.y] }); }
    };
    const { innerWidth: w, innerHeight: h } = window;
    hands();
  });
  await page.play(id);
  await page.waitForFunction(() => window.legs.has('in'), null, { timeout: 90000 });
  await page.screenshot({ path: `${shots}${id}-${w}-in.png` });
  const bad = await page.evaluate((m) => {
    const r = window.strike, box = (q) => { const e = document.querySelector(q); return e && getComputedStyle(e).display !== 'none' ? e.getBoundingClientRect() : null; }, hit = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const drop = box('.drop'), tell = box('.tell'), low = box('.strike .bottom strong'), said = box('.caption'), racks = box('.racks'), alti = box('.alti'), breeze = box('.breeze'), top = box('.strike .top');
    return [drop.width < 80 && 'small button', hit(drop, low) && 'button over the count', hit(drop, tell) && 'button over the order', hit(tell, low) && 'order over the count', hit(said, tell) && 'caption over the order', (hit(racks, tell) || hit(racks, drop) || hit(racks, low)) && 'canisters over something', m === 'dots' && !alti && 'no altitude', (hit(alti, tell) || hit(alti, drop) || hit(alti, low) || hit(alti, top)) && 'altitude over something', m === 'lock' && document.querySelectorAll('.racks > :not([style*=none])').length !== r.loads && 'wrong number of salvos', (hit(breeze, tell) || hit(breeze, drop) || hit(breeze, said) || hit(breeze, top)) && 'wind over something',
      (drop.right > innerWidth || low.bottom > innerHeight) && 'off the screen', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways'].filter(Boolean);
  }, most);
  assert.deepEqual(bad, []);
  if (most === 'lock') {
    // Corners around whatever they have found, on the thing itself and with its name. Everything holds still for the picture.
    await page.waitForFunction(() => window.held?.half, null, { timeout: 90000 });
    await page.screenshot({ path: `${shots}${id}-${w}-found.png` });
    const { half, mid } = await page.evaluate(() => { const { held } = window; held.go(); return { half: held.half, mid: held.mid }; });
    assert.ok(half >= 17 && mid[0] > 0 && mid[0] < w && mid[1] > 60 && mid[1] < h - 150, `corners of ${half} at ${mid}`);
  }
  await page.waitForFunction((m) => { const r = window.strike; return m === 'lock' ? r.hits > 1 || r.over : m === 'dots' ? r.hits > 30 || r.over : m === 'mid' ? r.burst > 16 : m === 'dash' ? r.arrived.size > 0 || r.over : r.bots.filter((b) => r.mad(b)).length > 2 || r.over; }, most, { timeout: 90000 });
  await page.screenshot({ path: `${shots}${id}-${w}-${most}.png` });
  if (id === 'strafing') { // too low: the words and the red gauge have to say so
    await page.waitForFunction(() => window.held && document.querySelector('.alti').classList.contains('low') && document.querySelector('.tell').textContent === 'Pull up!', null, { timeout: 90000 });
    await page.screenshot({ path: `${shots}${id}-${w}-pull.png` });
    await page.evaluate(() => window.held.go());
  }
  await page.waitForFunction(() => window.verdict, null, { timeout: 90000 });
  await page.screenshot({ path: `${shots}${id}-${w}-end.png` });
  await page.locator('.last-run').waitFor({ timeout: 30000 });
  const said = await page.evaluate(() => [...window.said]), score = await page.evaluate(() => window.score);
  assert.ok(said.some((s) => s.startsWith('Eagle-1')), 'Eagle-1 never spoke');
  assert.ok(score > 0.25, `${id} scored ${score}`);
  assert.deepEqual(page.errors, []);
  console.log(`ok  ${id} ${w}x${h}: ${await page.evaluate(() => window.verdict)} (${score.toFixed(2)}) ${said.join(' | ')} / ${(await page.evaluate(() => [...window.tells])).join(' | ')}`);
  await page.context().close();
}

// 3f. Loading each blue pod: parts are tapped to turn and dragged into the pod with real touches.
for (const [w, h, touch, cargo] of [[390, 763, 1], [320, 568, 1], [1440, 900, 0]].filter(([w]) => run('load') && (!process.argv[3] || +process.argv[3] === w)).flatMap((size) => ['machinegun', 'eat'].filter((c) => !process.argv[4] || process.argv[4] === c).map((c) => [...size, c]))) {
  const page = await open(w, h, !!touch);
  if (cargo === 'machinegun') await oldPod(page); else await page.play(cargo);
  await page.waitForFunction(() => window.pod?.load?.open && getComputedStyle(document.querySelector('.bench')).opacity === '1', null, { timeout: 60000 });
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(q).getBoundingClientRect(), top = box('.bench .top'), low = box('.bench .bottom'), { bay, load } = window.pod, { fit } = load.board;
    const spots = [bay.toPage(fit.x[0], fit.y[0]), bay.toPage(fit.x[1], fit.y[1])];
    return [low.bottom > innerHeight && 'count off the screen', low.height > 60 && 'hint too tall', spots[1].y < top.bottom - 2 && 'pod under the clock', spots[0].y > low.top + 2 && 'tray under the count', (spots[0].x < 0 || spots[1].x > innerWidth) && 'off the sides', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  await page.screenshot({ path: `${shots}load-${cargo}-${w}x${h}.png` });
  // Without a graphics chip a page draws a frame or two a second, too slow for the real clock. tests/load.test.ts covers the clock.
  await page.evaluate(() => { window.pod.load.seconds = 90; });
  /** Where a part is on the page, where it goes, and how many turns it needs. */
  const next = () => page.evaluate(() => {
    const { bay, load } = window.pod, p = load?.open && load.parts.find((q) => q.inAt === null);
    if (!p) return null;
    const s = load.slots.find((q) => q.kind === p.kind && !q.part), at = bay.toPage(p.x, p.y), to = bay.toPage(s.x, s.y);
    return { at: [at.x, at.y], to: [to.x, to.y], turns: (((s.turn - p.turn) % 4) + 4) % 4, small: !['gun', 'tube', 'pack'].includes(p.kind) };
  });
  for (let n = await next(), i = 0; n && i < 40; n = await next(), i++) {
    if (n.turns) { if (touch) { await page.touch('touchStart', [n.at]); await page.touch('touchEnd', []); } else await page.mouse.click(...n.at); continue; }
    // A finger ends up under the part, which rides above it.
    const [dx, dy] = [n.to[0] - n.at[0], n.to[1] - n.at[1] + (touch ? (n.small ? h * 0.05 : h * 0.03) : 0)];
    if (touch) await page.drag(...n.at, dx, dy, 8);
    else { await page.mouse.move(...n.at); await page.mouse.down(); await page.mouse.move(n.at[0] + dx, n.at[1] + dy, { steps: 8 }); await page.mouse.up(); }
    if (i === 1) await page.screenshot({ path: `${shots}load-${cargo}-${w}x${h}-part.png` });
    await wait(250);
  }
  await page.waitForSelector('.bench .verdict', { timeout: 60000 });
  await page.screenshot({ path: `${shots}load-${cargo}-${w}x${h}-end.png` });
  await page.locator('.last-run').waitFor({ timeout: 30000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, cargo === 'machinegun' ? /4 of 4 in, packed in/ : /2 of 2 in, packed in/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  load ${cargo} ${w}x${h}: ${said}`);
  await page.context().close();
}

// 3f2. Touches that go wrong: a thumb left on the glass, a lift the phone never tells about, a finger that is gone before the page hears of it.
// None of them may leave the parts dead.
for (const trouble of ['thumb', 'thumb-near', 'lost', 'gone', 'away'].filter((t) => run('hands') && (!process.argv[3] || process.argv[3] === t))) {
  const page = await open(390, 763, true);
  await oldPod(page);
  await page.waitForFunction(() => window.pod?.load?.open && getComputedStyle(document.querySelector('.bench')).opacity === '1', null, { timeout: 60000 });
  await page.evaluate(() => { window.pod.load.seconds = 900; });
  const crate = (i) => page.evaluate((n) => { const { bay, load } = window.pod, p = load.parts.filter((q) => q.kind === 'box')[n], at = bay.toPage(p.x, p.y); return { at: [at.x, at.y], turn: p.turn, out: p.out, in: p.inAt !== null, held: load.held === p }; }, i);
  const left = await crate(0), other = await crate(2), second = [...left.at, 1];
  const tap = async (rest) => { await page.touch('touchStart', [...rest, second]); await wait(60); await page.touch('touchEnd', rest.length ? [second] : []); await wait(300); };
  const deaf = () => page.evaluate(() => { window.deaf = true; });
  let rest = [];
  if (trouble === 'thumb') { // it put a crate in its place, and stays there
    await page.evaluate(() => { const { load } = window.pod, p = load.parts.filter((q) => q.kind === 'box')[2]; p.turn = load.slots.find((s) => s.kind === 'box').turn; });
    const to = await page.evaluate(() => { const { bay, load } = window.pod, s = load.slots.find((q) => q.kind === 'box'), at = bay.toPage(s.x, s.y); return [at.x, at.y + innerHeight * 0.05]; });
    await page.touch('touchStart', [other.at]);
    for (let k = 1; k <= 8; k++) { await page.touch('touchMove', [[other.at[0] + ((to[0] - other.at[0]) * k) / 8, other.at[1] + ((to[1] - other.at[1]) * k) / 8]]); await wait(30); }
    await page.waitForFunction(() => window.pod.load.parts.some((p) => p.inAt !== null), null, { timeout: 20000 });
    rest = [to];
  } else if (trouble === 'thumb-near') { await page.touch('touchStart', [other.at]); await wait(400); rest = [other.at]; } // it only lies there, on another crate
  else if (trouble === 'lost') { await deaf(); await page.touch('touchStart', [other.at]); await page.touch('touchEnd', []); await wait(200); await page.evaluate(() => { window.deaf = false; }); }
  else if (trouble === 'gone') {
    await page.evaluate(() => { const el = document.querySelector('.bench'), real = el.setPointerCapture; el.setPointerCapture = () => { el.setPointerCapture = real; throw new DOMException('gone', 'NotFoundError'); }; });
    await page.touch('touchStart', [other.at]); await page.touch('touchEnd', []); await wait(200);
  } else { // another app comes up while a crate is held
    await deaf(); await page.touch('touchStart', [other.at]); await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.waitForSelector('.sheet.paused');
    await page.touch('touchEnd', []); await wait(200); await page.evaluate(() => { window.deaf = false; });
    assert.equal(await page.locator('.sheet.paused').count(), 1, 'letting go pressed something on the pause'); await page.locator('.sheet.paused .go').click();
    await page.waitForSelector('.sheet.paused', { state: 'detached' }); await wait(400);
  }
  await tap(rest);
  const turned = await crate(0);
  await page.touch('touchStart', [...rest, second]);
  for (let k = 1; k <= 6; k++) { await page.touch('touchMove', [...rest, [left.at[0] + 6 * k, left.at[1] - 45 * k, 1]]); await wait(30); }
  await wait(400);
  const moved = await crate(0);
  await page.touch('touchEnd', []);
  const say = [turned.turn === left.turn && 'does not turn', !moved.in && Math.hypot(moved.at[0] - left.at[0], moved.at[1] - left.at[1]) < 100 && 'does not move'].filter(Boolean);
  assert.deepEqual(say, [], `${trouble}: the crate on the left`);
  if (trouble !== 'gone') assert.deepEqual(page.errors, []);
  console.log(`ok  hands ${trouble}: the crate on the left still turns and moves`);
  await page.context().close();
}

if (run('hands') && (!process.argv[3] || process.argv[3] === 'cart')) { // the cart waits for one thumb too
  const page = await open(390, 763, true);
  await page.play('supplypack');
  await page.waitForFunction(() => window.cart?.rolling && getComputedStyle(document.querySelector('.cart')).opacity === '1', null, { timeout: 60000 });
  await page.evaluate(() => { const { cart } = window; cart.step = () => []; window.deaf = true; });
  await page.touch('touchStart', [[195, 550]]); await page.touch('touchEnd', []); await page.evaluate(() => { window.deaf = false; }); await wait(200);
  const was = await page.evaluate(() => window.cart.hand), way = was > 0 ? -1 : 1;
  await page.drag(195, 550, way * 60, 0); await wait(200);
  assert.ok((await page.evaluate(() => window.cart.hand) - was) * way > 0.2, 'the cart steers again after a lift the phone never told about');
  assert.deepEqual(page.errors, []);
  console.log('ok  hands cart: still steers');
  await page.context().close();
}

/** Steers the cart to the pod with real touches. Badly is into everything there is, until it beeps. */
async function wheel(page, name, w, h, touch, badly = false) {
  // Pages are slow to draw here, so the hall waits for the thumb: a few ticks go by after each move.
  await page.evaluate(() => { const { cart } = window, step = cart.step.bind(cart); window.ticks = 0; cart.step = () => (cart.phase === 'roll' && window.ticks-- <= 0 ? [] : step()); });
  await page.evaluate((v) => { window.badly = v; }, badly);
  const x0 = w / 2, y0 = h * 0.7;
  let x = x0, seen = 0;
  if (touch) await page.touch('touchStart', [[x, y0]]);
  for (;;) {
    const s = await page.evaluate(() => {
      const { cart, hall } = window;
      if (cart.phase !== 'roll') return null;
      const b = cart.blocks.find((q) => q.y + q.deep + 0.55 > cart.y);
      let to = cart.hand;
      if (b && window.badly && !cart.armed) return { to: (b.from + b.to) / 2, hand: cart.hand, y: cart.y, mpp: hall.metersPerPixel };
      if (b) { const from = b.from + (b.pace * (b.y - cart.y)) / 6, until = b.to + (b.pace * (b.y - cart.y)) / 6; to = b.kind === 'door' ? (from + until) / 2 : from + 1.9 > 1.9 - until ? Math.max((from - 1.9) / 2, from - 0.6) : Math.min((until + 1.9) / 2, until + 0.6); }
      return { to, hand: cart.hand, y: cart.y, mpp: hall.metersPerPixel };
    });
    if (!s) break;
    if (touch) { x += Math.max(-40, Math.min(40, (s.to - s.hand) / s.mpp / 1.3)); await page.touch('touchMove', [[x, y0]]); }
    else await page.mouse.move(w / 2 + s.to / s.mpp, y0);
    if (s.y > 15 * (seen + 1) && seen < 3) await page.screenshot({ path: `${name}-${seen++}.png` });
    await page.evaluate(() => { window.ticks = 16; });
    await page.waitForFunction(() => window.ticks <= 0 || window.cart.phase !== 'roll');
  }
  if (touch) { await page.touch('touchEnd', []); assert.notEqual(x, x0); }
}
if (run('hands') && (!process.argv[3] || process.argv[3] === 'after')) { // a few other games first, and then thumbs that slide on every tap
  const page = await open(390, 763, true);
  const over = async () => { // plays to the end by itself, much faster than real time
    await page.waitForFunction(() => window.shift.away && !document.querySelector('.opening.on'), null, { timeout: 120000 }); await wait(1200);
    await page.evaluate(async () => { const g = window.shift; for (let i = 0; i < 9000 && g.away; i++) { g.advance(0.25); if (i % 40 === 39) await new Promise((r) => setTimeout(r)); } });
    await page.waitForFunction(() => !window.shift.away); await wait(1200);
  };
  for (const id of ['shield', 'supplyfrv', 'rearm']) { await page.play(id); await over(); }
  for (const pod of ['eat', 'machinegun']) {
    if (pod === 'machinegun') await oldPod(page); else await page.play(pod);
    await page.waitForFunction(() => window.pod?.load?.open && getComputedStyle(document.querySelector('.bench')).opacity === '1' && !document.querySelector('.opening.on'), null, { timeout: 60000 });
    await page.evaluate(() => { window.pod.load.seconds = 900; });
    const caught = await page.evaluate(() => { const own = document.querySelector('.bench'), out = new Set(); for (let x = 2; x < innerWidth; x += 6) for (let y = 2; y < innerHeight; y += 6) { const e = document.elementFromPoint(x, y); if (!own.contains(e)) out.add(`${e?.className} of ${e?.closest('.strike, .bench')?.className}`); } return [...out]; });
    assert.deepEqual(caught, [], 'something from another game catches taps');
    const parts = () => page.evaluate(() => { const { bay, load } = window.pod; return load.parts.map((q) => { const a = bay.toPage(q.x, q.y), e = bay.models.get(q).matrixWorld.elements; return { at: [a.x, a.y], turn: q.turn, drawn: Math.atan2(e[1], e[0]).toFixed(1) }; }); });
    for (let i = 0; i < (await parts()).length; i++) for (const slide of [0, 13, 26]) {
      const was = (await parts())[i];
      await page.touch('touchStart', [was.at]); if (slide) await page.touch('touchMove', [[was.at[0] + slide, was.at[1] - slide / 2]]);
      await page.touch('touchEnd', []); await wait(700);
      const is = (await parts())[i];
      assert.equal(is.turn, was.turn + 1, `${pod}, part ${i}, a tap that slides ${slide}`); assert.notEqual(is.drawn, was.drawn);
    }
    await page.evaluate(() => { window.pod.load.seconds = 20; }); await over();
  }
  assert.deepEqual(page.errors, []);
  console.log('ok  hands after: after three other games, every part turns, also when the thumb slides');
  await page.context().close();
}

// 3g. The backpack: steer the cart through the hall with real touches, and the pod leaves.
for (const [w, h, touch] of [[390, 763, 1], [320, 568, 1], [1440, 900, 0]].filter(([w]) => run('cart') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, !!touch), name = `${shots}cart-${w}x${h}`;
  await page.play('supplypack');
  await page.waitForFunction(() => window.cart?.rolling && getComputedStyle(document.querySelector('.cart')).opacity === '1', null, { timeout: 60000 });
  const wide = () => page.evaluate(() => {
    const box = (q) => document.querySelector(q)?.getBoundingClientRect(), top = box('.cart .top'), low = box('.cart .bottom'), ask = box('.ask');
    return [low.bottom > innerHeight && 'count off the screen', low.height > 60 && 'hint too tall', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways',
      ask && (ask.top < top.bottom || ask.bottom > low.top || ask.left < 0 || ask.right > innerWidth) && 'box in the way',
      ask && [...document.querySelectorAll('.ask *')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') && 'box cuts off its words',
      ask && [...document.querySelectorAll('.ask button')].some((b) => b.offsetHeight < 44 || b.offsetWidth < 100) && 'buttons too small'].filter(Boolean);
  });
  assert.deepEqual(await wide(), []);
  await wheel(page, name, w, h, touch);
  // Nothing asks: the pod shuts and leaves by itself.
  await page.evaluate(() => { window.asks = 0; window.phases = []; const { cart } = window, look = () => { window.asks += document.querySelectorAll('.ask').length; if (window.phases.at(-1) !== cart.phase) window.phases.push(cart.phase); if (!cart.over) requestAnimationFrame(look); }; look(); });
  await page.waitForFunction(() => window.cart.atPod, null, { timeout: 60000 });
  await page.waitForFunction(() => /In it goes|Pod away/.test(document.querySelector('.cart .top strong').textContent));
  await page.screenshot({ path: `${name}-pod.png` });
  assert.deepEqual(await wide(), []);
  await page.waitForSelector('.cart .verdict', { timeout: 60000 });
  assert.equal(await page.evaluate(() => window.asks), 0); assert.ok(await page.evaluate(() => window.phases.includes('pod')), 'the pod is seen leaving');
  await page.screenshot({ path: `${name}-end.png` });
  await page.locator('.last-run').waitFor({ timeout: 30000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /\d of 6 in|\d of \d in/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  cart ${w}x${h}: ${said.replace(/\n/g, ' ')}`);
  await page.context().close();
}
// 3g2. The same trip with a Portable Hellbomb: once carefully, until somebody pats it, and once into everything, with nobody at the boxes.
for (const [w, h, touch, badly] of [[390, 763, 1, false], [320, 568, 1, true]].filter(([w]) => run('haul') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, !!touch), name = `${shots}haul-${w}x${h}`;
  await page.play('portablehellbomb');
  await page.waitForFunction(() => window.cart?.rolling && getComputedStyle(document.querySelector('.cart')).opacity === '1', null, { timeout: 60000 });
  const wrong = () => page.evaluate(() => {
    const box = (q) => document.querySelector(q)?.getBoundingClientRect(), top = box('.cart .top'), low = box('.cart .bottom'), ask = box('.ask');
    return [low.bottom > innerHeight && 'gauge off the screen', low.height > 60 && 'hint too tall', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', !box('.hauling .nerves')?.width && 'no gauge', box('.hauling .nerves')?.height > 24 && 'gauge too big',
      ask && (ask.top < top.bottom || ask.bottom > low.top || ask.left < 0 || ask.right > innerWidth) && 'box in the way',
      ask && [...document.querySelectorAll('.ask *')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') && 'box cuts off its words'].filter(Boolean);
  });
  assert.deepEqual(await wrong(), []);
  assert.equal(await page.locator('.cart .clock').isVisible(), true);
  await page.evaluate(() => { window.said = []; const { cart } = window, step = cart.step.bind(cart); cart.step = () => { if (!window.seen && document.querySelector('.cart .verdict')) return []; const e = step(); window.said.push(...e); return e; }; }); // the end waits for the camera
  await wheel(page, name, w, h, touch, badly);
  assert.equal(await page.evaluate(() => window.cart.armed), badly);
  if (!badly) {
    await page.evaluate(() => { window.cart.seconds += 60; }); // each picture takes a while here
    await page.waitForSelector('.ask', { timeout: 60000 }); await wait(300);
    assert.deepEqual(await wrong(), []);
    assert.equal(await page.locator('.cart .clock').isVisible(), true);
    await page.screenshot({ path: `${name}-ask.png` });
    for (let n = 1; ; n++) {
      await page.waitForFunction((i) => window.cart.phase === 'pod' || document.querySelector('.ask .bar span')?.textContent.startsWith(`${i} of`), n);
      if (await page.evaluate(() => window.cart.phase === 'pod')) break;
      assert.deepEqual(await wrong(), []);
      await page.locator('.ask [data-yes]').tap();
    }
  }
  await page.waitForSelector('.cart .verdict', { timeout: 90000 });
  await page.screenshot({ path: `${name}-end.png` });
  const told = await page.locator('.cart .verdict').innerText();
  assert.match(told, badly ? /Ship Master No\.\s\d+/ : /Sound asleep|Good as new/);
  await page.evaluate(() => { window.seen = true; });
  await page.locator('.last-run').waitFor({ timeout: 30000 });
  assert.match(await page.locator('.last-run').innerText(), badly ? /The ship is gone/ : /Off the ship, and calm/);
  const heard = await page.evaluate(() => window.said);
  for (const e of badly ? ['bomb-armed', 'bomb-beep', 'bomb-flee', 'bomb-zero', 'ship-gone', 'ship-new'] : ['bomb-pat', 'bomb-calm', 'pod-away']) assert.ok(heard.includes(e), `never heard ${e}`);
  for (const e of badly ? ['bomb-calm'] : ['bomb-armed', 'bomb-beep']) assert.ok(!heard.includes(e), `heard ${e}`);
  assert.deepEqual(page.errors, []);
  console.log(`ok  haul ${w}x${h}: ${told.replace(/\n+/g, ' ')}`);
  await page.context().close();
}

// The bonus round: an Eagle to reload. One wrong load first, and then all the right ones, dragged by hand.
for (const [w, h] of [[390, 763], [320, 568], [430, 932]].filter(([w]) => run('rearm') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}rearm-${w}x${h}`;
  await page.evaluate(() => { // every shader is there before the camera leaves the seat
    window.shaders = { all: 0, late: 0 };
    for (const [on, name] of [[window.WebGL2RenderingContext, 'linkProgram'], [window.GPUDevice, 'createRenderPipeline']]) if (on) {
      const make = on.prototype[name];
      on.prototype[name] = function (...a) { window.shaders.all++; if (window.deck?.rearm?.time > 0) window.shaders.late++; return make.apply(this, a); };
    }
  });
  await page.play('rearm');
  await page.waitForFunction(() => window.deck?.rearm?.open && getComputedStyle(document.querySelector('.bench.rearm')).opacity === '1', null, { timeout: 90000 });
  const shaders = await page.evaluate(() => window.shaders);
  assert.ok(shaders.all > 20, 'the shaders were not counted');
  assert.equal(shaders.late, 0, `${shaders.late} shaders were still made on the way to the bay`);
  await page.screenshot({ path: `${name}-start.png` });
  /** Something to drag, and where to. The clock is held, because a page without a graphics chip draws too slowly for it. */
  const next = (right, n = 0) => page.evaluate(([right, n]) => {
    const { rearm, hangar } = window.deck;
    if (!rearm?.open) return null;
    rearm.time = Math.min(rearm.time, 6);
    const spot = rearm.pylons.find((p) => !p.ammo), to = hangar.toPage(hangar.under(spot)), all = [...rearm.ammo].sort((a, b) => b.layer - a.layer);
    const low = document.querySelector('.bench.rearm .bottom').getBoundingClientRect().top, over = [];
    for (const a of all) {
      if (a.pylon || rearm.wants(a.kind) !== right) continue;
      const at = hangar.toPage(a), hit = rearm.grab(hangar.ray(at.x, at.y));
      rearm.held = null; rearm.settle(); // only a try: the ones on top of it stay where they are
      if (hit === a) return { from: [at.x, at.y], to: [to.x, to.y + 44], low: at.y > low };
      if (hit) over.push({ from: [at.x, at.y], to: [(hit.x > 0) === (n % 4 < 2) ? 60 : innerWidth - 60, innerHeight - (n % 2 ? 230 : 90)], low: at.y > low });
    }
    return over[0]; // none of them can be reached, so what hides one goes out of the way, each time to another place
  }, [right, n]);
  const drag = async ({ from, to, low }) => { assert.ok(!low, 'a load lies under the readouts'); await page.touch('touchStart', [from]); for (let i = 1; i <= 8; i++) { await page.touch('touchMove', [[from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]]); await wait(30); } await wait(120); };
  // The verdict is up for two seconds, which can pass between two looks from out here.
  await page.evaluate(() => { const look = () => { const v = document.querySelector('.rearm .verdict'); if (v?.checkVisibility({ visibilityProperty: true })) window.heard = v.innerText; else requestAnimationFrame(look); }; look(); });
  await page.evaluate(() => setInterval(() => { const r = window.deck.rearm; if (r?.open && r.time > 10) r.time = 6; }, 100)); // also in the middle of a slow drag
  const bad = await next(false);
  await drag(bad);
  await page.screenshot({ path: `${name}-wrong.png` });
  await page.touch('touchEnd', []);
  assert.equal(await page.evaluate(() => window.deck.rearm.wrong), 1, 'the wrong load was not turned down');
  for (let n = 0; n < 40; n++) {
    await page.waitForFunction(() => { const r = window.deck.rearm; return !r?.open || r.ammo.every((a) => a.pylon || (!a.speed && Math.abs(a.y - a.rest.y) < 0.03)); }, null, { timeout: 30000 }); // one that still falls could land on the one we want
    const go = await next(true, n);
    if (!go) break;
    await drag(go);
    if (n === 1) await page.screenshot({ path: `${name}-carry.png` });
    await page.touch('touchEnd', []);
    await wait(350);
  }
  await page.waitForFunction(() => window.heard, null, { timeout: 30000 });
  const said = await page.evaluate(() => window.heard);
  assert.match(said, /All \d on/);
  await page.screenshot({ path: `${name}-end.png` });
  await page.waitForSelector('.card', { timeout: 60000 });
  assert.match(await page.locator('.last-run').innerText(), /\d of \d loads/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  rearm ${w}x${h}: ${said.replace(/\n+/g, '. ')}`);
  await page.context().close();
}

// 3g2. Somebody calls for the Eagle to be loaded again: her code, her bay, and afterwards the console works again.
if (run('rearmcall')) {
  const page = await open(390, 763), name = `${shots}rearmcall`;
  await page.begin('Standard'); await endless(page);
  await page.evaluate(() => { const { shift } = window; shift.spent = ['heavy']; shift.active.stratagemId = 'rearm'; shift.onEvent('switch'); });
  await page.waitForFunction(() => document.querySelector('.readout.yellow .arrows'));
  assert.deepEqual(await page.code(), ['up', 'up', 'left', 'up', 'right']);
  for (const dir of await page.code()) { await page.locator(`.key.${dir}`).tap(); if (dir === 'left') await page.screenshot({ path: `${name}-code.png` }); }
  assert.equal(await page.locator('.decoded strong').innerText(), 'Eagle Rearm');
  await page.evaluate(() => { // what the loading animation says
    window.notes = [];
    const note = () => { const t = document.querySelector('.opening.on')?.innerText; if (t && !window.notes.includes(t)) window.notes.push(t); requestAnimationFrame(note); };
    note();
    document.querySelector('[data-id=rearm]').scrollIntoView({ inline: 'center', behavior: 'instant' });
  });
  await wait(300); await page.screenshot({ path: `${name}-tile.png` });
  await page.locator('[data-id=rearm] .face').tap();
  await page.waitForFunction(() => window.shift.rearm?.open && getComputedStyle(document.querySelector('.bench.rearm')).opacity === '1', null, { timeout: 90000 });
  await page.screenshot({ path: `${name}-bay.png` });
  assert.equal(await page.locator('.wants li b').first().innerText(), '500kg');
  assert.deepEqual(await between(page), ['rearm']);
  assert.match(await page.locator('.result').innerText(), /^Eagle Rearm for \w.*, and she left empty$/);
  await wait(900);
  await page.screenshot({ path: `${name}-after.png` });
  assert.equal(await page.evaluate(() => window.shift.lastPay.practice), false);
  const [first] = await page.code();
  await page.locator(`.key.${first}`).tap();
  assert.equal(await page.entered(), 1, 'the arrows are dead after the reload');
  const notes = await page.evaluate(() => window.notes);
  assert.ok(notes.some((n) => /Eagle Rearm\s+Eagle-1 is out of 500kg bombs/.test(n)), notes.join(' | '));
  assert.deepEqual(page.errors, []);
  console.log(`ok  rearmcall: ${notes.map((n) => n.replace(/\s+/g, ' ')).join(' | ')}`);
  await page.context().close();
}

// 3h. Teaching the sentry on the firing range: every bot is tapped, on the picture, and on the small phone one diver too.
for (const [w, h, touch, oops] of [[390, 763, 1, 0], [320, 568, 1, 1], [1440, 900, 0, 0]].filter(([w]) => run('drill') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, !!touch), name = `${shots}drill-${w}x${h}`;
  await page.play('sentry');
  await page.waitForFunction(() => window.gallery?.drill?.up.length && getComputedStyle(document.querySelector('.bench.drill')).opacity === '1', null, { timeout: 60000 });
  // Without a graphics chip a page draws a frame or two a second, too slow for the real clock. tests/drill.test.ts covers the clock.
  const next = (oops) => page.evaluate((oops) => {
    const { drill, range } = window.gallery;
    if (!drill?.teaching) return null;
    const { up } = drill, bot = up.find((t) => !t.diver), t = oops && bot ? up.find((q) => q.diver) ?? bot : bot;
    if (bot) for (const q of up) q.downAt = drill.time + 20;
    if (!t || drill.time < t.upAt + 0.25) return {};
    const b = range.box(drill, t);
    return { at: [(b.left + b.right) / 2, (b.top + b.bottom) / 2], id: t.id, wide: b.right - b.left, diver: !!t.diver, off: b.left < -2 || b.right > innerWidth + 2, high: b.top < document.querySelector('.bench.drill .top').getBoundingClientRect().bottom - 2 };
  }, oops);
  let slip = !!oops, tapped = 0, shot = false;
  const dropped = [], hit = (id) => page.evaluate((id) => window.gallery.drill?.targets[id].shotAt !== null, id);
  const bad = await page.evaluate(() => {
    const low = document.querySelector('.bench.drill .bottom').getBoundingClientRect();
    return [low.bottom > innerHeight && 'count off the screen', low.height > 60 && 'hint too tall', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  for (let n = await next(slip), i = 0; n && i < 400; n = await next(slip), i++) {
    if (!n.at) { await wait(60); continue; }
    assert.ok(!n.off && !n.high, `plate ${n.id} is not all in view`);
    if (tapped === 3 && !shot) { shot = true; await page.screenshot({ path: `${name}.png` }); }
    // As fast as a page can take them: a miss first, then the plate off its middle, twice. Neither the miss nor the second tap may cost anything.
    if (touch && tapped % 2) await page.evaluate(([x, y, wide, far]) => {
      const el = document.querySelector('.bench.drill'), tap = (x, y) => ['pointerdown', 'pointerup'].forEach((type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 5, pointerType: 'touch', button: 0, clientX: x, clientY: y })));
      tap(innerWidth / 2, innerHeight * far); tap(x + wide * 0.4, y); tap(x + wide * 0.4, y);
    }, [...n.at, (tapped % 4 === 1 ? 1 : -1) * n.wide, 0.8]);
    else if (touch) { await page.touch('touchStart', [n.at]); await page.touch('touchEnd', []); } else await page.mouse.click(...n.at);
    if (!(await hit(n.id))) dropped.push(n); else { tapped++; if (n.diver) { slip = false; await wait(150); await page.screenshot({ path: `${name}-oops.png` }); } }
  }
  assert.deepEqual(dropped, [], 'every tap on a plate shoots it');
  await page.waitForFunction(() => { const d = window.gallery.drill; return d && d.solo.filter((s) => s.at < d.time).length > 4; }, null, { timeout: 60000 });
  await page.screenshot({ path: `${name}-alone.png` });
  await page.waitForSelector('.drill .verdict', { timeout: 60000 });
  const verdict = await page.locator('.drill .verdict h2').innerText();
  assert.ok(verdict);
  await page.screenshot({ path: `${name}-end.png` });
  await page.locator('.last-run').waitFor({ timeout: 30000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, oops ? /10 of 10 bots|14 of 14 bots/ : /(10 of 10|14 of 14) bots, no divers/);
  assert.equal(/it hates/.test(said), !!oops);
  assert.deepEqual(page.errors, []);
  await page.screenshot({ path: `${name}-sheet.png` });
  console.log(`ok  drill ${w}x${h}: ${verdict}. ${said}`);
  await page.context().close();
}

// 3i. Wiring the Tesla Tower: every plug is dragged along a free way to its socket, and on the small phone first a wrong one.
const { rolldown } = await import('rolldown');
const finder = run('wire') && (await (await rolldown({ input: new URL('wire.ts', import.meta.url).pathname })).generate({ format: 'iife', name: 'finder' })).output[0].code;
for (const [w, h, oops] of [[390, 763, 0], [320, 568, 1]].filter(([w]) => run('wire') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}wire-${w}x${h}`;
  await page.addScriptTag({ content: finder });
  await page.play('tesla');
  await page.waitForFunction(() => window.bench?.wire?.open && getComputedStyle(document.querySelector('.bench.wire')).opacity === '1', null, { timeout: 60000 });
  // Without a graphics chip a page draws a frame or two a second, too slow for the real clock and the sparks. tests/wire.test.ts covers those.
  await page.evaluate(() => Object.assign(window.bench.wire, { seconds: 240, spark: () => ({ now: 'off', k: 0 }) }));
  await page.screenshot({ path: `${name}-start.png` });
  const fits = await page.evaluate(() => {
    const { wire, workshop } = window.bench, all = wire.wires.flatMap((q) => [q.plug, q.socket]).map((p) => workshop.toPage(p.x, p.y));
    return { left: Math.min(...all.map((p) => p.x)), right: innerWidth - Math.max(...all.map((p) => p.x)), top: Math.min(...all.map((p) => p.y)) - document.querySelector('.wire .top').getBoundingClientRect().bottom,
      bottom: document.querySelector('.wire .bottom').getBoundingClientRect().top - Math.max(...all.map((p) => p.y)), tip: document.querySelector('.wire .bottom').scrollWidth <= innerWidth };
  });
  assert.ok(fits.left > 14 && fits.right > 14 && fits.top > 24 && fits.bottom > 14 && fits.tip, `${w}x${h}: the board does not fit, ${JSON.stringify(fits)}`);
  /** The page points a finger has to go through to take plug `n` to its socket. The plug rides above the finger. */
  const drag = async (n) => {
    const way = await page.evaluate((n) => {
      const { wire, workshop } = window.bench, q = wire.wires[n], free = window.finder.route(wire, q);
      return free && [q.plug, ...free.map((p) => ({ x: p.x, y: p.y - 0.85 }))].map((p) => workshop.toPage(p.x, p.y)).map((p) => [p.x, p.y]);
    }, n);
    assert.ok(way, `${w}x${h}: no way through for wire ${n + 1}`);
    await page.touch('touchStart', [way[0]]);
    for (const p of way.slice(1)) await page.touch('touchMove', [p]);
    if (n === 1) await page.screenshot({ path: `${name}-drag.png` });
    await page.touch('touchEnd', []);
    await wait(300);
  };
  if (oops) {
    await drag(2);
    await page.waitForFunction(() => window.bench.wire.zaps.length === 1 && !window.bench.wire.stunned);
    assert.match(await page.locator('.wire .bottom').innerText(), /number 1 goes first/i);
    await page.screenshot({ path: `${name}-oops.png` });
  }
  const total = await page.evaluate(() => window.bench.wire.wires.length);
  for (let n = 0; n < total; n++) { await drag(n); assert.equal(await page.evaluate(() => window.bench.wire?.wired), n + 1, `${w}x${h}: wire ${n + 1} did not go in`); }
  await page.waitForSelector('.wire .verdict', { timeout: 60000 });
  const verdict = await page.locator('.wire .verdict h2').innerText();
  assert.match(verdict, oops ? /^it works$/i : /^fully charged$/i);
  await page.screenshot({ path: `${name}-end.png` });
  await page.waitForSelector('.sheet .last-run', { timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.equal(said, `${total} of ${total} coils, ${oops ? '1 shock' : '0 shocks'}`);
  assert.deepEqual(page.errors, []);
  await page.screenshot({ path: `${name}-sheet.png` });
  console.log(`ok  wire ${w}x${h}: ${verdict}. ${said}`);
  await page.context().close();
}

// 3j. Filling the mine pod: every empty hole is tapped where it is on the picture, and on the small phone the steel once too.
const minefields = [['mines', 48, 390, 763, 1, 0], ['mines', 48, 320, 568, 1, 1], ['mines', 48, 1440, 900, 0, 0], ['incendiary', 48, 390, 763, 1, 1], ['gasmines', 48, 390, 763, 1, 1], ['tankmines', 18, 390, 763, 1, 1], ['tankmines', 18, 320, 568, 1, 0]];
for (const [kind, all, w, h, touch, oops] of minefields.filter(([k, , w]) => run('mines') && (!process.argv[3] || +process.argv[3] === w) && (!process.argv[4] || process.argv[4] === k))) {
  const page = await open(w, h, !!touch), name = `${shots}${kind}-${w}x${h}`;
  await page.play(kind);
  await page.waitForFunction(() => window.mineroom?.mines?.open && getComputedStyle(document.querySelector('.bench.mines')).opacity === '1', null, { timeout: 60000 });
  assert.ok(Math.abs((await page.mid('.bench.mines .top strong'))[1] - (await page.mid('.bench.mines .top button'))[1]) < 12, 'the title pushes Pause to a second line');
  const bad = await page.evaluate(() => {
    const low = document.querySelector('.bench.mines .bottom').getBoundingClientRect();
    return [low.bottom > innerHeight && 'count off the screen', low.height > 60 && 'hint too tall', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  const tap = (at) => touch ? Promise.all([page.touch('touchStart', [at]), page.touch('touchEnd', [])]) : page.mouse.click(...at);
  // Without a graphics chip a page draws a frame or two a second, and takes one touch in each. So the room stands
  // still while everything in front is tapped, and goes on after. tests/mines.test.ts covers the clock and the turning.
  const next = () => page.evaluate(() => {
    const { mines, silo } = window.mineroom;
    if (!mines?.open) return null;
    mines.time = Math.min(mines.time, 9);
    const top = document.querySelector('.bench.mines .top').getBoundingClientRect().bottom, low = document.querySelector('.bench.mines .bottom').getBoundingClientRect().top;
    const near = mines.reachable.filter((h) => Math.abs(mines.faces(h.panel)) < 0.8);
    if (near.length) mines.step = () => [];
    return near.map((h) => { const p = silo.toPage(mines, h); return { id: h.id, at: [p.x, p.y], size: p.size, off: Math.abs(mines.faces(h.panel)) < 0.5 && (p.x < p.size || p.x > innerWidth - p.size || p.y < top || p.y > low) }; });
  });
  if (oops) {
    const steel = await page.evaluate(() => { const { mines, silo } = window.mineroom; for (let y = innerHeight; y > 0; y -= 4) if (silo.pick(mines, innerWidth / 2, y)?.steel) return [innerWidth / 2, y - 6]; }); // the drum, that is steel all around
    await tap(steel);
    await page.waitForFunction(() => window.mineroom.mines.dropped.length === 1, null, { timeout: 20000 });
    await page.screenshot({ path: `${name}-oops.png` });
    await wait(600);
  }
  let taps = 0, smallest = 99, shot = false;
  for (let all = await next(); all && taps < 400; all = await next()) {
    if (!all.length) { await wait(60); continue; }
    for (const n of all) { assert.ok(!n.off, `hole ${n.id} is not in view`); smallest = Math.min(smallest, n.size * 2); }
    taps += all.length;
    if (touch) await Promise.all(all.map((n) => tap(n.at))); else for (const n of all) await tap(n.at);
    await page.evaluate(() => { delete window.mineroom.mines.step; });
    if (taps > 11 && !shot) { shot = true; await page.screenshot({ path: `${name}.png` }); }
  }
  await page.waitForSelector('.mines .verdict', { timeout: 60000 });
  const verdict = await page.locator('.mines .verdict h2').innerText();
  await page.screenshot({ path: `${name}-end.png` });
  await page.locator('.last-run').waitFor({ timeout: 30000 });
  const said = await page.locator('.last-run').innerText();
  assert.ok(said.includes(`${all} of ${all} mines`), said);
  assert.deepEqual(page.errors, []);
  await page.screenshot({ path: `${name}-sheet.png` });
  console.log(`ok  ${kind} ${w}x${h}: ${verdict}. ${said} ${taps} taps, holes from ${Math.round(smallest)} pixels`);
  await page.context().close();
}

// 3k. Packing a resupply: real presses, held for the right time, both latches, and what falls out stays on the deck.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('pack') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}pack-${w}x${h}`;
  await page.play('resupply');
  // Without a graphics chip a page draws a frame or two a second, so the test hands out the time. tests/pack.test.ts covers the clock.
  await page.waitForFunction(() => window.packline?.pack, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { pack } = window.packline, step = pack.step.bind(pack);
    let enough = (p) => p.phase === 'jump';
    pack.step = () => { const seen = []; for (let i = 0; i < 90 && !enough(pack); i++) seen.push(...step()); return seen; };
    window.until = (what) => { enough = { ready: (p) => p.pose === 'stand' || p.phase === 'latch', middle: (p) => p.charge >= (p.zone[0] + p.zone[1]) / 2, much: (p) => p.charge > 0.96, hit: (p) => p.pose !== 'air' || (p.hop.over && p.time > (p.hop.at + p.hop.lands) / 2 + 0.03), down: (p) => p.pose !== 'air', settled: (p) => p.time > p.landed.at + 0.5, boxed: (p) => p.latches.some((l) => l === null) || p.phase === 'jump' || (p.phase === 'pod' && p.pose === 'stand'), told: (p) => p.leaving > 1.5, gone: () => false, hold: () => true }[what]; window.enough = () => enough(pack); };
    window.enough = () => enough(pack);
  });
  const go = async (what) => { await page.evaluate((k) => window.until(k), what); await page.waitForFunction(() => window.enough(), null, { timeout: 60000 }); await page.evaluate(() => window.until('hold')); };
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const state = () => page.evaluate(() => { const { pack: p } = window.packline; return { box: p.box, phase: p.phase, pose: p.pose, strays: p.strays.length, done: p.done, charge: p.charge }; });
  const tap = async (at) => { await page.touch('touchStart', [at]); await page.touch('touchEnd', []); };
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.packing')).opacity === '1' && window.packline.pack.pose === 'stand', null, { timeout: 60000 });
  await page.evaluate(() => window.until('hold'));
  await page.screenshot({ path: `${name}.png` });
  const bad = await page.evaluate(() => {
    const low = document.querySelector('.bench.packing .bottom').getBoundingClientRect(), squat = document.querySelector('.squat').getBoundingClientRect();
    return [low.bottom > innerHeight && 'text off the screen', low.height > 90 && 'text too tall', (squat.right > innerWidth || squat.top < 0) && 'gauge off the screen', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', document.querySelector('.bench.packing .clock').hidden === window.packline.pack.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  let jumps = 0, shot = 0, fell = 0;
  const green = [], drift = [];
  for (let s = await state(); s.phase !== 'done' && jumps < 40; s = await state()) {
    if (s.phase === 'latch') {
      await frames();
      if (shot === 2) { shot = 3; await page.screenshot({ path: `${name}-latch.png` }); }
      const hooks = [];
      for (const i of [0, 1]) { const b = await page.locator('.hook').nth(i).boundingBox(); assert.ok(b.x > -2 && b.x + b.width < w + 2, 'a latch is off the screen'); hooks.push([b.x + b.width / 2, b.y + b.height / 2]); }
      const shut = () => page.evaluate(() => window.packline.pack.latches.map((l) => l !== null));
      const [l, r] = hooks, gap = Math.hypot(r[0] - l[0], r[1] - l[1]);
      assert.ok(gap > 60, `the latches are ${gap} pixels apart, so their circles overlap`); // a circle is 29 to each side; between them the nearest one counts
      if (s.box === 0) { // only the circles count
        for (const at of [[w * 0.2, h * 0.2], [w * 0.8, h * 0.2], [w * 0.2, h * 0.9], [w * 0.8, h * 0.9], [l[0], l[1] - 60], [r[0], r[1] + 60]]) { await tap(at); assert.deepEqual(await shut(), [false, false], `a tap at ${at} shut a latch`); }
        await tap(r); assert.deepEqual(await shut(), [false, true]);
        await tap(r); assert.deepEqual(await shut(), [false, true], 'a shut latch passed the tap on');
        await tap([l[0] - 30, l[1] + 25]); // a thumb that is a bit off
      } else for (const at of hooks) await tap(at);
      await page.waitForFunction(() => window.packline.pack.latches.every((l) => l !== null) || window.packline.pack.phase !== 'latch');
      await go('boxed'); await go('ready');
      continue;
    }
    const much = jumps === 1; // once too far
    await page.touch('touchStart', [[w * 0.5, h * 0.7]]);
    await page.waitForFunction(() => window.packline.pack.pose === 'crouch');
    await go(much ? 'much' : 'middle');
    if (!shot) { shot = 1; await frames(); await page.screenshot({ path: `${name}-crouch.png` }); }
    if (much) { await frames(); await page.screenshot({ path: `${name}-much.png` }); }
    if (green.length === s.box) { // the green part of the gauge, once for each box
      await frames(); green.push(await page.evaluate(() => document.querySelector('.squat > i').getBoundingClientRect().height));
      const was = await page.evaluate(() => window.packline.pack.drifted), at = [];
      const ends = await page.evaluate((was) => { const { pack } = window.packline, all = Array.from({ length: 120 }, (_, i) => { pack.drifted = i * 0.05; return [pack.zone[0], pack.drifted]; }).sort((a, b) => a[0] - b[0]); pack.drifted = was; return [all[0][1], all.at(-1)[1]]; }, was); // where it is lowest, and highest
      for (const [i, t] of ends.entries()) { await page.evaluate((t) => { window.packline.pack.drifted = t; }, t); await frames(); at.push(await page.evaluate(() => document.querySelector('.squat').getBoundingClientRect().bottom - document.querySelector('.squat > i').getBoundingClientRect().bottom)); if (s.box === 3) await page.screenshot({ path: `${name}-${i ? 'high' : 'low'}.png` }); }
      await page.evaluate((t) => { window.packline.pack.drifted = t; }, was); await frames();
      drift.push(at[1] - at[0]);
      if (s.box === 3) await page.screenshot({ path: `${name}-last-box.png` });
    }
    await page.touch('touchEnd', []);
    await page.waitForFunction(() => window.packline.pack.pose === 'air');
    if (much) { await go('hit'); await frames(); await page.evaluate(() => document.querySelector('.bonk b').getAnimations().forEach((a) => { a.pause(); a.currentTime = 250; })); await page.screenshot({ path: `${name}-bonk.png` }); }
    await go('down');
    jumps++;
    if (much) {
      await go('settled'); await frames();
      await page.screenshot({ path: `${name}-strays.png` }); shot = 2;
      fell = (await state()).strays; assert.ok(fell > 0, 'nothing fell out');
    }
    if ((await state()).phase !== 'done') await go('ready');
    if (jumps === 8) { await frames(); await page.screenshot({ path: `${name}-late.png` }); }
  }
  await go('told');
  await page.waitForSelector('.packing .verdict', { timeout: 60000 });
  const verdict = await page.locator('.packing .verdict h2').innerText();
  await page.screenshot({ path: `${name}-end.png` });
  await page.evaluate(() => window.until('gone'));
  await page.locator('.last-run').waitFor({ timeout: 30000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /4 of 4 boxes/);
  assert.equal(verdict, 'Mostly in');
  assert.ok(green.length === 4 && green.every((g, i) => !i || g < green[i - 1] - 1), `the green part does not shrink: ${green}`);
  assert.ok(drift[0] === 0 && drift.every((d, i) => !i || d > drift[i - 1] + 2), `the green part does not drift: ${drift}`);
  assert.deepEqual(page.errors, []);
  await page.screenshot({ path: `${name}-sheet.png` });
  console.log(`ok  pack ${w}x${h}: ${verdict} ${said} ${jumps} jumps, ${fell} on the floor, green ${green.map(Math.round).join(', ')} pixels, drifting ${drift.map(Math.round).join(', ')}`);
  await page.context().close();
}

// 3l. Charging the shield: real thumbs on both halves of the screen, too fast once, and a sprint for the grenade.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('pedal') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}pedal-${w}x${h}`;
  await page.play('shield');
  // The test hands out the time here too, a push at a time. tests/pedal.test.ts covers the clock.
  await page.waitForFunction(() => window.bike?.pedal, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { pedal } = window.bike, step = pedal.step.bind(pedal);
    let ticks = 90, foot = null, wait = 0, until = null;
    pedal.step = () => { // a few ticks at most in one picture, and none that nobody asked for
      const seen = [];
      for (let n = 0; ticks > 0 && n < 60 && !until?.(pedal); n++, ticks--) {
        if (foot !== null && pedal.open && !pedal.stunned && (wait -= 1 / 60) <= 0) { const [low, high] = pedal.green; pedal.push(foot); foot = 1 - foot; wait += 2 / (low + high); }
        seen.push(...step());
      }
      if (until?.(pedal)) ticks = 0;
      return seen;
    };
    window.give = (n) => { until = null; foot = null; ticks = n; };
    window.go = (what, rides) => { until = { coming: (p) => p.throws.some((m) => m.held === null && p.time > m.leavesAt + 0.25), stopped: (p) => p.throws.some((m) => m.held && p.time > m.landsAt + 0.06), hit: (p) => p.hurtAt > 0 && p.time > p.hurtAt + 0.2, final: (p) => p.phase === 'final' && p.time > p.throws.at(-1).windsAt + 0.7, told: (p) => p.time > p.doneAt + 1.7, gone: (p) => p.over }[what]; foot = rides ? (pedal.next ?? 0) : null; wait = 0; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settle = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const go = async (what, rides) => { await page.evaluate(([a, b]) => window.go(a, b), [what, rides]); await settle(); };
  const state = () => page.evaluate(() => { const { pedal: p } = window.bike; return { pace: p.pace, charge: p.charge, bubble: p.bubble, pops: p.pops, last: p.last, time: p.time, slip: p.slipAt, hint: document.querySelector('.advice').textContent, green: p.green, timed: p.timed }; });
  /** One thumb after the other, `ticks` apart. */
  let side = 0;
  const pedalling = async (pushes, ticks) => { for (let i = 0; i < pushes; i++) { await page.touch('touchStart', [[w * (side ? 0.8 : 0.2), h - 60 - 90 * (i % 3), side]]); await page.touch('touchEnd', []); await page.evaluate((n) => window.give(n), ticks); await page.waitForFunction(() => window.still()); side = 1 - side; } await frames(); };
  await settle();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.cycling')).opacity === '1', null, { timeout: 60000 });
  await page.screenshot({ path: `${name}.png` });
  const bad = await page.evaluate(() => {
    const box = (s) => document.querySelector(`.bench.cycling ${s}`).getBoundingClientRect(), low = box('.bottom'), dial = box('.tempo'), feet = [...document.querySelectorAll('.treadle')].map((f) => f.getBoundingClientRect()), pause = box('.top button');
    return [low.bottom > innerHeight && 'pedals off the screen', low.height > 175 && 'too tall below', feet.some((f) => f.width < 70 || f.height < 70) && 'pedals too small', (feet[0].right > dial.left || feet[1].left < dial.right) && 'dial under a pedal', pause.right > innerWidth && 'pause off the screen',
      document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.cycling .clock')).display === 'none') === window.bike.pedal.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  assert.equal((await state()).hint, 'Tap left and right to pedal.');
  await pedalling(9, 17); // 3.5 a second
  const good = await state();
  assert.ok(good.pace > good.green[0] && good.pace < good.green[1], `a pace of ${good.pace} is not in the green`);
  assert.ok(good.bubble > 0.3 && good.charge > 0, 'no bubble');
  await page.screenshot({ path: `${name}-ride.png` });
  side = 1 - side; await pedalling(1, 1);
  assert.ok((await state()).slip > good.time - 0.1, 'the same side twice should slip');
  side = (await state()).last ? 0 : 1;
  await pedalling(14, 5); // 12 a second
  const hot = await state();
  assert.ok(hot.pace > hot.green[1], 'not too fast'); assert.match(hot.hint, /Too hot|too fast|popped/);
  await page.screenshot({ path: `${name}-hot.png` });
  await go('coming', true); await page.screenshot({ path: `${name}-coming.png` });
  await go('stopped', true); await page.screenshot({ path: `${name}-stopped.png` });
  await go('final', true); await page.screenshot({ path: `${name}-final.png` });
  await go('told', true);
  await page.waitForSelector('.cycling .verdict', { timeout: 60000 });
  const verdict = await page.locator('.cycling .verdict h2').innerText();
  await page.screenshot({ path: `${name}-end.png` });
  await page.evaluate(() => window.go('gone', false));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /40 of 40 s of shield/);
  assert.deepEqual(page.errors, []);
  await page.screenshot({ path: `${name}-sheet.png` });
  console.log(`ok  pedal ${w}x${h}: ${verdict}. ${said}`);
  await page.context().close();
}
// 3l. Orbital Confetti: real swipes, the stamp, a real match, and the button on the green. On the small phone nothing is counted and it goes too early.
for (const [w, h, well] of [[390, 763, true], [320, 568, false]].filter(([w]) => run('confetti') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, true, browser, well ? 'recruit' : 'veteran'), name = `${shots}confetti-${w}x${h}`;
  await page.play('confetti');
  await page.waitForFunction(() => window.office?.run, null, { timeout: 60000 });
  await page.evaluate(() => { // the test hands out the time. tests/confetti.test.ts covers the clock
    const { run } = window.office, step = run.step.bind(run);
    let ticks = 0, until = null;
    run.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 30 && !until?.(run); n++, ticks--) seen.push(...step()); if (until?.(run)) ticks = 0; return seen; };
    window.give = (n) => { until = null; ticks = n; };
    window.go = (what) => { until = { open: (r) => (r.open && r.left.length > 0) || r.phase !== 'cut', match: (r) => r.phase === 'match', half: (r) => r.burned > 0.4, green: (r) => r.green && r.burned > r.rules.green[0] + 0.03, party: (r) => r.party > 0.4, burst: (r) => r.sinceBurst > 0.9, told: (r) => r.told && r.sinceBurst > 2.6, gone: (r) => r.over }[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const settle = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await settle(); };
  const give = async (n) => { await page.evaluate((a) => window.give(a), n); await settle(); };
  const state = () => page.evaluate(() => { const { run: r } = window.office; return { phase: r.phase, at: r.at, stamps: r.card?.stamps, cut: r.card?.cut, left: r.left.length, fine: r.pieces.filter((p) => p.fine).length, lost: r.lost, lit: r.lit, burst: r.burst, hint: document.querySelector('.confetti .advice').textContent }; });
  /** A real finger, from one place on the table to another, with time going by. */
  const stroke = async (path, ticks = 2, keep = false) => {
    const at = await page.evaluate((path) => path.map(([x, y]) => { const p = window.office.office.toPage(x, y); return [p.x, p.y]; }), path);
    await page.touch('touchStart', [at[0]]); await give(1);
    for (let i = 1; i < at.length; i++) for (const k of [0.25, 0.5, 0.75, 1]) { await page.touch('touchMove', [[at[i - 1][0] + (at[i][0] - at[i - 1][0]) * k, at[i - 1][1] + (at[i][1] - at[i - 1][1]) * k]]); await give(ticks); }
    if (!keep) await page.touch('touchEnd', []);
  };
  /** Across the longer side of the largest piece, right past its edges. */
  const swipe = () => page.evaluate(() => {
    const p = window.office.run.left.sort((a, b) => b.area - a.area)[0], wide = (k) => Math.max(...p.outline.map((q) => q[k])) - Math.min(...p.outline.map((q) => q[k])), a = p.turn + (wide('y') > wide('x') ? 0 : Math.PI / 2) + 0.1, far = Math.min(wide('x'), wide('y')) * 0.75;
    return [[p.x - Math.cos(a) * far, p.y - Math.sin(a) * far], [p.x + Math.cos(a) * far, p.y + Math.sin(a) * far]];
  });
  await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.confetti')).opacity === '1', null, { timeout: 60000 });
  await give(1);
  await page.screenshot({ path: `${name}.png` });
  const bad = await page.evaluate(() => {
    const box = (s) => document.querySelector(`.bench.confetti ${s}`).getBoundingClientRect(), low = box('.bottom'), deed = box('.deed'), top = box('.top'), pause = box('.top button'), { office, run } = window.office, corners = run.left[0].outline.map((p) => office.toPage(p.x * 1.08, p.y * 1.08));
    return [deed.bottom > innerHeight && 'button off the screen', deed.height < 52 && 'button too small', pause.right > innerWidth && 'pause off the screen', corners.some((c) => c.x < 0 || c.x > innerWidth) && 'card off the sides', corners.some((c) => c.y > low.top) && 'card under the button', corners.some((c) => c.y < top.bottom) && 'card under the top',
      document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.confetti .clock')).display === 'none') === run.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  assert.equal((await state()).hint, 'Swipe across the card to cut it.');
  for (let shown = false, cuts = 0; (await state()).phase === 'cut'; cuts++) {
    assert.ok(cuts < 90, 'the cards never get smaller');
    await go('open');
    const now = await state();
    if (now.phase !== 'cut') break;
    if (!now.stamps && !now.cut) {
      assert.match(now.hint, /No stamp/); await page.screenshot({ path: `${name}-uncounted.png` });
      if (well) { await page.locator('.confetti .deed').tap(); await give(8); assert.equal((await state()).stamps, 1); await page.screenshot({ path: `${name}-stamped.png` }); await give(30); }
    }
    await stroke(await swipe()); await give(12);
    if (!shown && now.at > 0 && now.left > 2) { shown = true; await page.screenshot({ path: `${name}-cutting.png` }); }
  }
  assert.equal((await state()).lost > 0, !well);
  await go('match'); await give(20); await page.screenshot({ path: `${name}-match.png` });
  assert.match((await state()).hint, /Strike the match/);
  const spots = await page.evaluate(() => window.office.spots), [bx, by] = spots.box, [fx, fy] = spots.fuse, off = ([x, y]) => [x + 0.1, y - 0.08]; // the head sticks out from under the thumb
  await stroke([off([bx - 0.35, by]), off([bx + 0.35, by])], 2, true);
  for (let i = 0; i < 3 && !(await state()).lit; i++) { await page.touch('touchEnd', []); await stroke([off([bx - 0.35, by]), off([bx + 0.35, by])], 2, true); }
  assert.ok((await state()).lit, 'the match does not light');
  await page.screenshot({ path: `${name}-lit.png` });
  await page.touch('touchEnd', []);
  await stroke([off([bx + 0.35, by]), off([fx, fy])], 3, true); await give(14); await page.touch('touchEnd', []);
  assert.equal((await state()).phase, 'fuse');
  await go(well ? 'green' : 'half');
  await page.screenshot({ path: `${name}-fuse.png` });
  assert.equal((await state()).hint, well ? 'Now! Send it!' : 'Wait for the green.');
  await page.locator('.confetti .deed').tap();
  await go('party'); assert.equal((await state()).burst, well ? 'good' : 'low');
  await go('burst'); await page.screenshot({ path: `${name}-burst.png` });
  await go('told'); await page.waitForSelector('.confetti .verdict', { timeout: 60000 });
  const verdict = await page.locator('.confetti .verdict h2').innerText();
  await wait(400); await page.screenshot({ path: `${name}-end.png` });
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, well ? /pieces, over the squad/ : /in the grass, \d votes lost/);
  assert.deepEqual(page.errors, []);
  await page.screenshot({ path: `${name}-sheet.png` });
  console.log(`ok  confetti ${w}x${h}: ${verdict}. ${said}`);
  await page.context().close();
}
// 3n. Eagle Fly-By: a real finger draws a loop and a low pass, a second one rolls her, the divers shout, and the flares go off by the button. On the small phone nobody flies her.
for (const [w, h, well] of [[390, 763, true], [320, 568, false]].filter(([w]) => run('flyby') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, true, browser, well ? 'recruit' : 'veteran'), name = `${shots}flyby-${w}x${h}`;
  await page.play('flyby');
  await page.waitForFunction(() => window.airshow?.run, null, { timeout: 60000 });
  await page.evaluate(() => { // the test hands out the time. tests/flyby.test.ts covers the clock
    const { run } = window.airshow, step = run.step.bind(run);
    let ticks = 0, until = null;
    run.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 6 && !until?.(run); n++, ticks--) seen.push(...step()); if (until?.(run)) ticks = 0; return seen; };
    window.give = (n) => { until = null; ticks = n; };
    window.go = (what) => { until = { open: (r) => r.open, demo: (r) => r.time > 4.3, flown: (r) => !r.route.length && r.rollAt === null, request: (r) => r.request, showers: (r) => r.showers, boom: (r) => r.boomAt !== null && r.time > r.boomAt + 0.5, told: (r) => r.told && r.finaleAt !== null && r.time > r.finaleAt + 8.6, gone: (r) => r.over }[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const settle = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await settle(); };
  const give = async (n) => { await page.evaluate((a) => window.give(a), n); await settle(); };
  const state = () => page.evaluate(() => { const { run: r } = window.airshow; return { did: r.done.map((d) => d.is), morale: r.morale, asked: r.asked, heard: r.heard, wants: r.request?.is, rolling: r.rollAt !== null, holding: r.holding, flares: r.flares.length, hint: document.querySelector('.flyby .advice').textContent, wish: document.querySelector('.flyby .wish.up b')?.textContent, figure: document.querySelector('.flyby .figure.up')?.textContent }; });
  /** A real finger along a line on the sky, with time going by. */
  const stroke = async (path, midway) => {
    const at = await page.evaluate((path) => path.map(([x, y]) => { const p = window.airshow.show.toPage(x, y); return [p.x, p.y]; }), path);
    await page.touch('touchStart', [at[0]]);
    for (let i = 1; i < at.length; i++) { await page.touch('touchMove', [at[i]]); await give(2); if (midway && i === Math.floor(at.length / 2)) await midway(at[i]); }
    await page.touch('touchEnd', []);
  };
  await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.flyby')).opacity === '1', null, { timeout: 60000 });
  await go('demo');
  await page.screenshot({ path: `${name}.png` });
  const bad = await page.evaluate(() => {
    const box = (s) => document.querySelector(`.bench.flyby ${s}`).getBoundingClientRect(), deed = box('.deed'), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { show, run } = window.airshow, sky = [[-run.half, run.top], [run.half, run.top], [0, 3.4]].map(([x, y]) => show.toPage(x, y));
    return [deed.bottom > innerHeight && 'button off the screen', deed.height < 52 && 'button too small', pause.right > innerWidth && 'pause off the screen', sky.some((c) => c.x < 0 || c.x > innerWidth) && 'sky off the sides', sky.some((c) => c.y < top.bottom - 1) && 'sky under the top', sky[2].y > low.top && 'low passes under the button', [0, 1, 2, 3].some((i) => show.toHead(i).y > low.top) && 'divers under the button',
      document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.flyby .clock')).display === 'none') === run.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  assert.match((await state()).hint, /Draw in the sky/);
  if (well) {
    const top = await page.evaluate(() => window.airshow.run.top), ring = Array.from({ length: 30 }, (_, i) => [9 * Math.sin((i / 29) * 6.6), top * 0.5 - 9 * Math.cos((i / 29) * 6.6)]);
    await stroke(ring, async (at) => { // another finger rolls her while this one draws
      await page.screenshot({ path: `${name}-drawing.png` });
      const [x, y] = await page.mid('.flyby .deed');
      await page.touch('touchStart', [at, [x, y, 1]]);
      const now = await state(); assert.ok(now.rolling, 'a second finger does not roll her'); assert.ok(now.holding, 'the line is lost'); await page.touch('touchMove', [at]);
    });
    await go('flown'); await give(4);
    assert.deepEqual((await state()).did.toSorted(), ['loop', 'roll']);
    await page.screenshot({ path: `${name}-loop.png` });
    await go('request'); await give(12);
    let now = await state();
    assert.match(now.wish, /!$/); await page.screenshot({ path: `${name}-request.png` });
    await page.evaluate(() => { window.airshow.run.request.is = 'buzz'; });
    await stroke(Array.from({ length: 16 }, (_, i) => [-16 + i * 2.1, 5]), () => page.screenshot({ path: `${name}-low.png` }));
    await go('flown'); await give(4);
    const { heard } = now; now = await state(); assert.equal(now.heard, heard + 1, 'they did not get what they asked for'); assert.ok(now.morale > 0.2);
    await page.evaluate(() => { window.airshow.run.morale = 0.97; });
    await page.locator('.flyby .deed').tap();
  }
  await go('boom'); await page.screenshot({ path: `${name}-boom.png` });
  await go('showers');
  if (well) { for (let i = 0; i < 6; i++) { await page.locator('.flyby .deed').tap(); await give(9); } assert.ok((await state()).flares > 6, 'the button lets no flares go'); }
  await page.screenshot({ path: `${name}-flares.png` });
  await go('told'); await page.waitForSelector('.flyby .verdict', { timeout: 60000 });
  const verdict = await page.locator('.flyby .verdict').innerText();
  await wait(400); await page.screenshot({ path: `${name}-end.png` });
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, well ? /Morale 100%, 3 stunts|Morale 100%, 4 stunts/ : /Morale 0%, 0 stunts/);
  assert.deepEqual(page.errors, []);
  await page.screenshot({ path: `${name}-sheet.png` });
  console.log(`ok  fly-by ${w}x${h}: ${verdict.replaceAll('\n', ' ')} ${said}`);
  await page.context().close();
}
// 3m. The stinky charger: a real finger pulls the hood, a tap sends it, it ducks under the cage, and real taps screw the lid on.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('stink') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}stink-${w}x${h}`;
  await page.play('orbitalgas');
  // The test hands out the time, as with the bicycle. tests/stink.test.ts covers the clock.
  await page.waitForFunction(() => window.stinky?.stink, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { stink } = window.stinky, step = stink.step.bind(stink);
    let ticks = 0, until = null, helps = false;
    const when = { swells: (s) => s.live.some((p) => s.time > p.swellsAt + 0.45), blows: (s) => s.live.some((p) => s.time > p.blowsAt + 0.5), quiet: (s) => !s.live.length, ram: (s) => s.ram?.hit === null && s.time > s.ram.warnsAt + 0.8, after: (s) => s.rams[0].hit !== null && s.time > s.rams[0].hitsAt + 0.12, coming: (s) => s.big && s.time > s.big.swellsAt + 1.6, big: (s) => s.big && s.time > s.big.blowsAt + 1.2, lid: (s) => s.lidOn, told: (s) => s.time > s.doneAt + 1.5, gone: (s) => s.over };
    stink.step = () => {
      const seen = [];
      for (let n = 0; ticks > 0 && n < 40 && !until?.(stink); n++, ticks--) { const p = stink.live[0]; if (helps && p) stink.moveTo(stink.place(p.sac)); seen.push(...step()); }
      if (until?.(stink)) ticks = 0;
      return seen;
    };
    window.give = (n) => { until = null; ticks = n; };
    window.go = (what, help) => { until = when[what]; helps = help; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settle = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const go = async (what, help = false) => { await page.evaluate(([a, b]) => window.go(a, b), [what, help]); await settle(); };
  const give = async (n) => { await page.evaluate((k) => window.give(k), n); await settle(); };
  const state = () => page.evaluate(() => { const { stink: s, den } = window.stinky, p = s.live[0]; return { hood: den.toPage(s.hood), sac: p && den.toPage(s.place(p.sac)), near: p ? s.near(p.sac) : 0, fill: s.fill, turned: s.turned, phase: s.phase, knocks: s.knocks, hint: document.querySelector('.stinking .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await give(100);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.stinking')).opacity === '1', null, { timeout: 60000 });
  assert.match((await state()).hint, /Drag the hood|Get the hood/);
  const bad = await page.evaluate(() => {
    const box = (s) => document.querySelector(`.bench.stinking ${s}`).getBoundingClientRect(), low = box('.bottom'), pause = box('.top button'), { den } = window.stinky, ends = [den.toPage({ x: -1.95, y: 5 }), den.toPage({ x: 2.05, y: 5 })];
    return [low.bottom > innerHeight && 'gauge off the screen', low.height > 90 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (ends[0].x < 0 || ends[1].x > innerWidth) && 'he does not fit', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways',
      (getComputedStyle(document.querySelector('.bench.stinking .clock')).display === 'none') === window.stinky.stink.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  await go('swells'); await shot('swells');
  // The finger is somewhere else on the glass, and the hood goes as far as it does.
  const s0 = await state();
  await page.drag(w * 0.8, h * 0.6, s0.sac.x - s0.hood.x, s0.sac.y - s0.hood.y, 8);
  await give(14);
  const s1 = await state();
  assert.ok(Math.hypot(s1.hood.x - s1.sac.x, s1.hood.y - s1.sac.y) < 14, `the hood is ${Math.hypot(s1.hood.x - s1.sac.x, s1.hood.y - s1.sac.y)} px off`);
  assert.ok(s1.near > 0.9);
  await go('blows'); await shot('caught'); assert.equal((await state()).hint, 'Got it!');
  await go('quiet'); await go('swells');
  const s2 = await state();
  assert.ok(s2.fill > 0.05, 'nothing in the shell');
  await Promise.all([page.touch('touchStart', [[s2.sac.x, s2.sac.y]]), page.touch('touchEnd', [])]); // or it goes where you tap, if it is quick
  await give(14);
  assert.ok((await state()).near > 0.9, 'a tap should send the hood there');
  await go('ram', true); await shot('ram');
  const s3 = await state();
  assert.equal(s3.hint, 'He is angry! Hood down!');
  await page.drag(w * 0.5, h * 0.3, 0, h * 0.5); await give(12);
  assert.equal((await state()).hint, 'Stay down.');
  await go('after'); await shot('dodged'); assert.equal((await state()).knocks, 0);
  await go('coming', true); await shot('coming');
  await go('big', true); await shot('big');
  await go('lid', true); await shot('lid');
  for (let i = 1; i <= 4; i++) { await page.touch('touchStart', [[w * 0.3, h * 0.5]]); await page.touch('touchEnd', []); assert.equal((await state()).turned, i); await give(8); }
  assert.equal((await state()).phase, 'done');
  await go('told'); await page.waitForSelector('.stinking .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.stinking .verdict h2').innerText();
  await page.evaluate(() => window.go('gone', false));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /1[2-5] of 15 s of gas/);
  assert.deepEqual(page.errors, []);
  await shot('sheet');
  console.log(`ok  stink ${w}x${h}: ${verdict}. ${said}`);
  await page.context().close();
}
// 3n. The Sterilizer: the same room, with canisters. A second finger swaps a full one while the first one holds the hood.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('sterilizer') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}sterilizer-${w}x${h}`;
  await page.play('sterilizer');
  await page.waitForFunction(() => window.stinky?.stink, null, { timeout: 60000 });
  await page.evaluate(() => { // the test hands out the time
    const { stink } = window.stinky, step = stink.step.bind(stink); let until = null;
    const when = { open: (s) => s.time > 1.6, full: (s) => s.brim && s.live.some((p) => s.time > p.blowsAt + 0.2), lost: (s) => s.haze > 0.05, turned: (s) => s.time > s.swappedAt + 0.7, lid: (s) => s.lidOn, shut: (s) => s.time > s.turnedAt + 0.15, hop: (s) => s.time > s.doneAt + 0.55, told: (s) => s.time > s.doneAt + 1.5, gone: (s) => s.over };
    let swaps = false, helps = true;
    stink.step = () => { const seen = []; for (let n = 0; n < 40 && until && !until(stink); n++) { const p = stink.live[0]; if (stink.ram?.hit === null) stink.moveTo({ x: 0, y: 2.4 }); else if (helps && p) stink.moveTo(stink.place(p.sac)); if (swaps) stink.swap(); seen.push(...step()); } if (until?.(stink)) until = null; return seen; };
    window.go = (what, o = {}) => { swaps = !!o.swaps; helps = o.helps !== false; until = when[what]; }; window.still = () => !until;
  });
  const go = async (what, o) => { await page.evaluate(([a, b]) => window.go(a, b), [what, o]); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  const state = () => page.evaluate(() => { const { stink: s } = window.stinky, b = document.querySelector('.next-can'), r = b.getBoundingClientRect(); return { can: s.can, cans: [...s.cans], hood: s.hood.x, phase: s.phase, shown: getComputedStyle(b).visibility === 'visible', x: r.x + r.width / 2, y: r.y + r.height / 2, right: r.right, bottom: r.bottom, hint: document.querySelector('.stinking .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('open'); await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.stinking')).opacity === '1', null, { timeout: 60000 });
  await shot('open'); assert.equal((await state()).shown, false); assert.equal(await page.locator('.stinking .brew').count(), 4);
  await go('full'); await shot('full');
  const full = await state();
  assert.ok(full.shown, 'nothing to tap'); assert.equal(full.hint, 'Full! Tap the canister!'); assert.ok(full.x > 30 && full.x < w - 30 && full.y < (await page.locator('.stinking .bottom').boundingBox()).y + 6, `the ring is at ${full.x}, ${full.y}`);
  await go('lost'); assert.deepEqual((await state()).cans.slice(1), [0, 0, 0], 'a full one should take no more');
  await page.touch('touchStart', [[w * 0.2, h * 0.3, 0]]); await page.touch('touchMove', [[w * 0.25, h * 0.3, 0]]); // one finger has the hood
  assert.equal((await state()).can, 0, 'only a tap on the canister counts');
  await page.touch('touchStart', [[w * 0.25, h * 0.3, 0], [full.x, full.y, 1]]);
  assert.equal((await state()).can, 1);
  await page.touch('touchEnd', []);
  await go('turned'); await shot('turned'); assert.equal((await state()).shown, false);
  await go('lid', { swaps: true }); await shot('lid');
  for (let i = 0; (await state()).phase === 'seal'; i++) { assert.ok(i < 8); await page.touch('touchStart', [[w * 0.3, h * 0.5]]); await page.touch('touchEnd', []); await go('shut'); }
  await go('hop'); await shot('hop');
  await go('told'); await page.waitForSelector('.stinking .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.stinking .verdict h2').innerText();
  await page.evaluate(() => window.go('gone')); await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText(); assert.match(said, /[34] of 4 canisters, [56]\d of 64 s of gas/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  sterilizer ${w}x${h}: ${verdict}. ${said}`);
  await page.context().close();
}
// 3o. The hellbomb: a real finger somewhere else on the glass carries the star, metal answers back, and real taps push the rods.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('core') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}core-${w}x${h}`;
  await page.play('hellbomb');
  // The test hands out the time, as with the charger. tests/core.test.ts covers the clock, and a hand that does it all.
  await page.evaluate(`window.carryStar = ${carryStar}`);
  const hold = () => page.evaluate(() => {
    const { core } = window.hellbomb, step = core.step.bind(core);
    let ticks = 0, until = null, hand = null;
    const when = { ready: (c) => c.time > 1.9, still: (c) => !c.recoils && !c.shy, seated: (c) => c.phase === 'rods', leans: (c) => c.lean?.far > 0.25, shut: (c) => c.time > c.doneAt + 1.9, burst: (c) => c.time > c.doneAt + 2.6, ended: (c) => c.end, told: (c) => c.ended, gone: (c) => c.over };
    core.step = () => {
      const seen = [];
      for (let n = 0; ticks > 0 && n < 40 && !until?.(core); n++, ticks--) { if (hand === 'ram') core.drag(0, 0.08); else if (hand) window.carryStar(core); seen.push(...step()); }
      if (until?.(core)) ticks = 0;
      return seen;
    };
    window.give = (n) => { until = null; ticks = n; hand = false; };
    window.go = (what, help) => { until = when[what]; hand = help; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  await page.waitForFunction(() => window.hellbomb?.core, null, { timeout: 60000 });
  await hold();
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settle = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const go = async (what, help = false) => { await page.evaluate(([a, b]) => window.go(a, b), [what, help]); await settle(); };
  const give = async (n) => { await page.evaluate((k) => window.give(k), n); await settle(); };
  const state = () => page.evaluate(() => { const { core: c, armory: a } = window.hellbomb; return { star: a.toPage({ x: c.ball.x, y: c.ball.y }, 0.4), at: { ...c.ball }, units: a.units, zone: c.zone, touches: c.touches.length, nerves: c.rules.nerves, notches: c.notches, needed: c.needed, end: c.end, lean: c.lean && a.toPage({ x: Math.cos(c.leaning) * 1.6, y: Math.sin(c.leaning) * 1.6 }, 0.4), hint: document.querySelector('.coring .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('ready');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.coring')).opacity === '1', null, { timeout: 60000 });
  await give(1); await shot('start');
  assert.match((await state()).hint, /Drag anywhere/);
  const bad = await page.evaluate(() => {
    const box = (s) => document.querySelector(`.bench.coring ${s}`).getBoundingClientRect(), top = box('.top'), low = box('.bottom'), pause = box('.top button'), { armory: a, core } = window.hellbomb, l = a.toPage({ x: -2.95, y: 0 }, 0.4), r = a.toPage({ x: 2.95, y: 0 }, 0.4), up = a.toPage({ x: 0, y: 2.95 }, 0.4), down = a.toPage({ x: 0, y: -3.7 }, 0.4);
    return [low.bottom > innerHeight && 'words off the screen', low.height > 100 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (l.x < 0 || r.x > innerWidth) && 'the rings do not fit', up.y < top.bottom && 'rings under the top', down.y > low.top && 'flask under the words', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways',
      document.querySelectorAll('.coring .nerves i').length !== core.rules.nerves && 'wrong number of lights', (getComputedStyle(document.querySelector('.bench.coring .clock')).display === 'none') === core.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  // The finger is somewhere else, and the star goes as far as it does.
  const s0 = await state();
  await page.drag(w * 0.75, h * 0.8, 14, 0, 4); await give(20);
  const s1 = await state();
  assert.ok(Math.abs(s1.star.x - s0.star.x - 14) < 3, `it went ${s1.star.x - s0.star.x} px`);
  assert.equal(s1.touches, 0);
  // Into the metal, and it answers.
  for (let i = 0; i < 12 && !(await state()).touches; i++) { await page.drag(w * 0.25, h * 0.8, 0, -16, 4); await give(6); if ((await state()).zone) break; }
  if (!(await state()).touches) { await page.drag(w * 0.25, h * 0.8, 0, 60, 6); await give(20); }
  const s2 = await state();
  assert.equal(s2.touches, 1); assert.match(s2.hint, /Do not touch|Watch|One more|spark/);
  await shot('touch');
  await go('still'); await go('seated', true); await shot('seated');
  for (let i = 0; i < 30 && !(await state()).end; i++) {
    await go('leans');
    const s = await state();
    if (i === 3) await shot('rods');
    await Promise.all([page.touch('touchStart', [[s.lean.x, s.lean.y]]), page.touch('touchEnd', [])]);
    await give(2);
    assert.equal((await state()).notches, s.notches + 1, 'a tap on the rod should push it');
  }
  assert.equal((await state()).end, 'armed');
  await go('shut'); await page.waitForSelector('.coring .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.coring .verdict h2').innerText();
  await go('gone');
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /Star loaded, touched the metal/);
  await shot('sheet');
  // And once more, all wrong: the ship is gone, and there is another one.
  await page.play('hellbomb');
  await page.waitForFunction(() => window.hellbomb.core && !window.hellbomb.core.end, null, { timeout: 60000 });
  await hold(); await go('ready');
  await go('ended', 'ram');
  assert.equal((await state()).end, 'boom');
  await go('burst'); await shot('burst');
  await go('told'); await page.waitForSelector('.coring .verdict.bad', { timeout: 60000 }); await shot('newship');
  assert.match(await page.locator('.coring .verdict h2').innerText(), /Ship Master No\. 2/);
  await go('gone'); await page.locator('.last-run').waitFor({ timeout: 60000 });
  assert.match(await page.locator('.last-run').innerText(), /The ship is gone/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('ship-master')).ships), 2);
  assert.deepEqual(page.errors, []);
  console.log(`ok  core ${w}x${h}: ${verdict}. ${said}`);
  await page.context().close();
}
// 3m2. The Warp Pack: a real finger carries the tongs from anywhere on the glass, shakes a drop until it blows, and then carries three of them home.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('fluid') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}fluid-${w}x${h}`;
  await page.play('warppack');
  // The test hands out the time, as with the bicycle. tests/fluid.test.ts covers the clock.
  await page.waitForFunction(() => window.warping?.fluid, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { fluid } = window.warping, step = fluid.step.bind(fluid);
    let ticks = 0, until = null;
    const when = { drop: (f) => f.drop, popped: (f) => f.pops.length && f.time > f.pops[0].at + 0.2, moved: (f) => f.pops.length && f.time > f.pops[0].at + 1.3, warned: (f) => f.shock && f.time > f.shock.warnsAt + 0.5 && f.time < f.shock.hitsAt, calm: (f) => f.anger < 0.12 && !(f.shock && f.time < f.shock.hitsAt + 0.5), poured: (f, n) => f.loads.length >= n, told: (f) => f.ended && f.time > f.doneAt + 2.6, gone: (f) => f.over };
    fluid.step = () => {
      const seen = [];
      for (let n = 0; ticks > 0 && n < 40 && !until?.(fluid); n++, ticks--) seen.push(...step());
      if (until?.(fluid)) ticks = 0;
      return seen;
    };
    window.give = (n) => { until = null; ticks = n; };
    window.go = (what, n) => { until = (f) => when[what](f, n); ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settle = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const go = async (what, n) => { await page.evaluate(([a, b]) => window.go(a, b), [what, n]); await settle(); };
  const give = async (n) => { await page.evaluate((k) => window.give(k), n); await settle(); };
  const state = () => page.evaluate(() => { const { fluid: f, lab } = window.warping; return { hand: lab.toPage(f.hand), nozzle: lab.toPage({ x: -0.78, y: 3.12 }), ring: lab.toPage({ x: 0.68, y: 1.5 }), drop: f.drop && lab.toPage(f.drop), anger: f.anger, pops: f.pops.length, loads: f.loads.length, lit: document.querySelectorAll('.warping .drops .in').length, mood: parseFloat(document.querySelector('.warping .mood i').style.left), hint: document.querySelector('.warping .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('drop');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.warping')).opacity === '1', null, { timeout: 60000 });
  assert.match((await state()).hint, /Drag it to the ring/);
  const bad = await page.evaluate(() => {
    const box = (s) => document.querySelector(`.bench.warping ${s}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { lab } = window.warping, at = (x, y) => lab.toPage({ x, y }), ends = [at(-1.2, 3), at(1.12, 1.5)];
    return [low.bottom > innerHeight && 'gauge off the screen', low.height > 90 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (ends[0].x < 0 || ends[1].x > innerWidth) && 'the lab does not fit', at(0, 3.65).y < top.bottom && 'the barrel is behind the bar', at(0, 0).y > low.top && 'the pack is behind the gauge', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways',
      [...document.querySelectorAll('.warping .mood small')].some((e) => e.scrollWidth > e.clientWidth + 1) && 'words do not fit', (getComputedStyle(document.querySelector('.bench.warping .clock')).display === 'none') === window.warping.fluid.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('drop');
  // Shaken by a finger that is somewhere else on the glass, until it has had enough.
  const s0 = await state(), from = [w * 0.6, h * 0.62];
  await page.touch('touchStart', [from]);
  for (let i = 0, on = true; i < 60 && on; i++) { await page.touch('touchMove', [[from[0] + (i % 2 ? 0 : w * 0.3), from[1]]]); await give(9); const s = await state(); if (i === 0) assert.ok(s.hand.x > s0.hand.x + 8, 'the tongs did not follow'); if (s.anger > 0.45 && s.anger < 0.7) await shot('angry'); on = !s.pops; }
  await page.touch('touchEnd', []);
  await go('popped'); await shot('pop'); assert.equal((await state()).pops, 1);
  await go('moved'); await shot('ceiling'); assert.match((await state()).hint, /on the ceiling/);
  // And now with some care: one long pull for each trip, a little at a time.
  for (let n = 1; n <= 3; n++) {
    let s = await state();
    // The first time right to the barrel, the second time much too far, and the third time nobody does anything.
    if (n === 2) { await give(6); assert.match(s.hint, /next drop/); assert.equal(await page.locator('.warping .ghost.back').count(), 1); await shot('back'); }
    if (n < 3) await page.drag(w * 0.9, h * 0.8, (s.nozzle.x - s.hand.x) * (n === 2 ? 1.25 : 1), (s.nozzle.y - s.hand.y) * (n === 2 ? 1.6 : 1), 6);
    await go('drop');
    await page.evaluate(() => { window.warping.fluid.things.length = 0; }); // getting around them is what the tests of the rules do
    s = await state();
    const a = [w * 0.2, h * 0.3], dx = s.ring.x - s.hand.x, dy = s.ring.y - s.hand.y, steps = 60;
    await page.touch('touchStart', [a]);
    for (let i = 1; i <= steps; i++) {
      const k = i / steps, e = k * k * (3 - 2 * k); await page.touch('touchMove', [[a[0] + dx * e, a[1] + dy * e]]); await give(3);
      const q = await page.evaluate(() => { const { fluid: f } = window.warping; return { warned: !!f.shock && f.time < f.shock.hitsAt, anger: f.anger }; });
      if (q.warned) { if (n < 3) await go('warned'); if (n < 3) await shot(`warned-${n}`); }
      if (q.warned || q.anger > 0.4) await go('calm');
    }
    await give(20); if (n === 2) await shot('pour');
    await go('poured', n); await page.touch('touchEnd', []);
    s = await state(); assert.equal(s.loads, n); if (n < 3) assert.equal(s.lit, n); assert.equal(s.pops, 1, 'a careful finger should not blow it up');
  }
  await go('told'); await page.waitForSelector('.warping .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.warping .verdict').innerText();
  assert.match(verdict, /Good for three warps/);
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /3 of 3 drops, 1 explosion/);
  assert.deepEqual(page.errors, []);
  await shot('sheet');
  console.log(`ok  fluid ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m2. Breaking in a gun: a real finger circles around it, and then somewhere else on the glass, until nothing stands.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('spin') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}spin-${w}x${h}`;
  await page.play('hmg'); await page.listen();
  // The test hands out the time, as with the bicycle. tests/spin.test.ts covers the clock.
  await page.waitForFunction(() => window.turnstile?.spin, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { spin } = window.turnstile, step = spin.step.bind(spin);
    let ticks = 0, until = null;
    const when = { up: (s) => s.time > 1.9, shooting: (s) => s.target, fallen: (s) => s.falls && s.time > s.fellAt + 0.9, risen: (s) => !s.fallen, told: (s) => s.ended && s.time > s.doneAt + 2.5, gone: (s) => s.over };
    spin.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 40 && !until?.(spin); n++, ticks--) seen.push(...step()); if (until?.(spin)) ticks = 0; return seen; };
    window.give = (n) => { until = null; ticks = n; };
    window.go = (what) => { until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settle = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await settle(); };
  const give = async (n) => { await page.evaluate((k) => window.give(k), n); await page.waitForFunction(() => window.still()); };
  const state = () => page.evaluate(() => { const { spin: s, rotunda: r } = window.turnstile, c = [...s.standing].sort((a, b) => b.near - a.near)[0]; return { aim: s.aim, to: c?.angle ?? null, target: !!s.target, down: s.down, total: s.total, falls: s.falls, lead: s.lead, spun: s.spun, done: s.phase === 'done', loose: s.loose, mid: r.toPage(0, 0, 0.9), hint: document.querySelector('.spinning .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.spinning')).opacity === '1', null, { timeout: 60000 });
  let s = await state();
  assert.match(s.hint, /Circle your finger/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.spinning ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { rotunda: r } = window.turnstile, sides = [r.toPage(-Math.PI / 2, 2.6), r.toPage(Math.PI / 2, 2.6)];
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (sides[0].x < 0 || sides[1].x > innerWidth) && 'the ring does not fit', r.toPage(0, 6.5).y < top.bottom && 'the far end is behind the bar', r.toPage(Math.PI, 3.5).y > low.top && 'the near end is behind the gauges', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways',
      [...document.querySelectorAll('.spinning .gauge')].some((e) => e.scrollWidth > e.clientWidth + 1) && 'words do not fit', (getComputedStyle(document.querySelector('.bench.spinning .clock')).display === 'none') === window.turnstile.spin.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // Small circles with a thumb, low on the glass and nowhere near the gun. Always the same way around, until it is too much.
  let at = 0; const thumb = () => [w * 0.7 + 42 * Math.cos(at), h * 0.8 + 42 * Math.sin(at)];
  await page.touch('touchStart', [thumb()]);
  for (let i = 0; i < 160 && !(s = await state()).falls; i++) { at += 0.8; await page.touch('touchMove', [thumb()]); await give(24); if (i === 5) { s = await state(); assert.ok(s.aim > 0.5, `a thumb low on the glass should turn it: ${s.aim}`); } }
  await page.touch('touchEnd', []);
  assert.equal(s.falls, 1, 'around and around should make one fall over');
  await go('fallen'); await shot('fallen'); assert.match((await state()).hint, /Too dizzy/); await go('risen');
  // And now around the gun, to whatever is nearest, and back again when it gets too much.
  s = await state(); at = s.aim; const ring = () => [s.mid.x + w * 0.33 * Math.sin(at), s.mid.y - w * 0.27 * Math.cos(at)]; let seen = false;
  await page.touch('touchStart', [ring()]);
  for (let i = 0; i < 200 && s.down < 3; i++) {
    let off = s.to === null ? 0 : Math.atan2(Math.sin(s.to - s.aim), Math.cos(s.to - s.aim));
    if (Math.abs(off) > 0.3 && Math.abs(s.spun + off / 7.5) > 0.93) off -= Math.sign(off) * 2 * Math.PI;
    at += Math.max(-0.6, Math.min(0.6, off)) - s.lead;
    await page.touch('touchMove', [ring()]); await give(14); s = await state();
    if (s.target && !seen && s.down > 1) { seen = true; await frames(); await shot('fire'); }
  }
  await page.touch('touchEnd', []);
  assert.ok(s.down >= 3, `only ${s.down} down`); assert.equal(s.falls, 1, 'a careful finger should not make one fall over');
  await pushAround(page); // the rest of them are no different
  await go('told'); await page.waitForSelector('.spinning .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.spinning .verdict').innerText();
  assert.match(verdict, /Now it takes/); // how many it missed while somebody lay on the floor is luck
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /of \d+ bots, once around in .* dizzy once/);
  assert.deepEqual(page.errors, []);
  await shot('sheet');
  const heard = await page.heard(/HMG Emplacement/, /still going|I'm fine/); if (process.env.HEARD) console.log(heard.join('\n'));
  console.log(`ok  spin ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m2d. The Jump Pack: a real thumb takes off, flies into something twice, hops, falls in the paint, and then the rest.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('jet') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}jet-${w}x${h}`;
  await page.play('jumppack'); await page.listen();
  // The test hands out the time, as with the bicycle. tests/jet.test.ts covers the clock.
  await page.waitForFunction(() => window.jets?.jet, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { jet } = window.jets, step = jet.step.bind(jet);
    let ticks = 0, until = null;
    const when = { up: (r) => r.time > 2, lost: (r) => r.time > r.lostAt + 0.5, edge: (r) => r.stage === 2 && r.grounded && r.charge >= 1 && r.x > r.paint[0] - 0.75, crate: (r) => r.on === 0 && r.grounded && r.charge >= 1, air: (r) => r.hopAt > 0 && r.time > r.hopAt + 0.4, wet: (r) => r.swims && r.time > r.splashAt + 0.3, back: (r) => r.falls > 0 && !r.swims && r.grounded, done: (r) => r.home, wrote: (r) => r.ending > 2.9, told: (r) => r.ended, gone: (r) => r.over };
    jet.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 40 && !until?.(jet); n++, ticks--) { if (window.bot) window.flyOne(jet); seen.push(...step()); } if (until?.(jet)) ticks = 0; return seen; };
    window.give = (n) => { until = null; ticks = n; };
    window.go = (what) => { until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  await page.evaluate(`window.flyOne = ${flyOne}`);
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settle = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await settle(); }, give = async (n) => { await page.evaluate((a) => window.give(a), n); await settle(); };
  const state = () => page.evaluate(() => { const { jet: r, room } = window.jets, at = room.toPage(r.x, r.y + r.tall / 2); return { x: r.x, y: r.y, stage: r.stage, bumps: r.bumps, falls: r.falls, hops: r.hops, on: r.on, burning: r.burning, px: at.x, py: at.y, hint: document.querySelector('.jetting .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` }), down = () => page.touch('touchStart', [[w * 0.7, h * 0.6]]), up = () => page.touch('touchEnd', []);
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.jetting')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /Hold to fly/); assert.equal(s.x, 0, 'nobody leaves before the first touch');
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.jetting ${q}`).getBoundingClientRect(), low = box('.bottom'), pause = box('.top button');
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', document.documentElement.scrollWidth > innerWidth && 'scrolls sideways',
      [...document.querySelectorAll('.jetting .gauge')].some((e) => e.scrollWidth > e.clientWidth + 1) && 'words do not fit', (getComputedStyle(document.querySelector('.bench.jetting .clock')).display === 'none') === window.jets.jet.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  await down(); await give(45); s = await state(); assert.ok(s.y > 1 && s.burning, `a thumb should fly: ${JSON.stringify(s)}`);
  await up(); await give(10); assert.equal((await state()).burning, false, 'letting go should stop it');
  await down(); await give(150); s = await state(); assert.ok(s.bumps > 0, 'the roof and straight on should hit something'); assert.ok(s.px > 20 && s.px < w * 0.6 && s.py > 40 && s.py < h - 90, `they should be in the picture: ${JSON.stringify(s)}`); await shot('bump'); await up();
  await page.evaluate(() => { window.bot = true; }); await go('lost'); await shot('lost'); await go('edge'); await page.evaluate(() => { window.bot = false; window.jets.jet.hold(false); }); await shot('edge');
  assert.match((await state()).hint, /Let go on green|rest of it/); assert.match(await page.locator('.jetting .top strong').innerText(), /box/i);
  await page.evaluate(() => { window.bot = true; }); await go('crate'); await page.evaluate(() => { window.bot = false; window.jets.jet.hold(false); });
  // The space bar hops as well, and a short one is too short.
  const had = (await state()).hops; await page.keyboard.down('Space'); await give(8); await page.keyboard.up('Space'); assert.equal((await state()).hops, had + 1, 'the space bar should hop');
  await give(90); s = await state(); if (!s.falls) { await down(); await give(40); await up(); await give(60); } await go('back'); s = await state(); assert.ok(s.falls > 0, 'too short is in the paint'); await shot('back');
  await page.evaluate(() => { window.bot = true; }); await go('air'); await shot('hop'); await go('done'); await go('wrote'); await shot('wrote'); await go('told'); await page.waitForSelector('.jetting .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.jetting .verdict').innerText(); assert.match(verdict, /Test passed/);
  await page.evaluate(() => window.go('gone')); await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText(); assert.match(said, /Made it to the box, and hit something/);
  assert.deepEqual(page.errors, []); await shot('sheet');
  const heard = await page.heard(/Jet Pack/, /new product/); if (process.env.HEARD) console.log(heard.join('\n'));
  console.log(`ok  jet ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m2e. The Commando: a real thumb lifts and lets go in the green, pushes again on the way back, lets go too early, and holds on for too long.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('curl') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}curl-${w}x${h}`;
  await page.play('commando'); await page.listen();
  // The test hands out the time, as with the bicycle. tests/curl.test.ts covers the clock.
  await page.waitForFunction(() => window.curls?.curl, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { curl } = window.curls, step = curl.step.bind(curl);
    let ticks = 0, until = null;
    const when = { up: (r) => r.time > 1.9, top: (r) => r.p >= r.top.at, low: (r) => r.p <= r.low.at, early: (r) => r.p >= 0.35, bonk: (r) => r.slips > 0, rest: (r) => r.p === 0 && !r.dazed, pulls: (r) => r.set === 1 && r.done[1] === 3, photo: (r) => r.since > 4.2, yell: (r) => r.since > 7.6, told: (r) => r.ended, gone: (r) => r.over };
    curl.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 40 && !until?.(curl); n++, ticks--) { if (window.bot) window.liftOne(curl); seen.push(...step()); } if (until?.(curl)) ticks = 0; return seen; };
    window.go = (what) => { until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  const state = () => page.evaluate(() => { const { curl: r } = window.curls; return { reps: r.count, turned: r.turned[0], slips: r.slips, held: r.held, last: r.last.what, hint: document.querySelector('.curling .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` }), down = () => page.touch('touchStart', [[w * 0.7, h * 0.6]]), lift = () => page.touch('touchEnd', []);
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.curling')).opacity === '1', null, { timeout: 60000 });
  assert.match((await state()).hint, /Hold to lift/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.curling ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), meter = box('.reach'), { curl: r } = window.curls;
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (meter.top < top.bottom + 20 || meter.bottom > low.top - 10 || meter.left < 2) && 'the meter has no room', document.documentElement.scrollWidth > innerWidth && 'scrolls sideways',
      [...document.querySelectorAll('.curling .gauge')].some((e) => e.scrollWidth > e.clientWidth + 1) && 'words do not fit', (getComputedStyle(document.querySelector('.bench.curling .clock')).display === 'none') === r.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  await down(); assert.equal((await state()).held, true, 'a thumb anywhere lifts'); await go('top'); assert.match((await state()).hint, /Let go!/); await shot('green'); await lift(); assert.equal((await state()).reps, 1, 'let go in the green');
  await go('low'); await down(); assert.equal((await state()).turned, 1, 'pushed again in the green'); await go('top'); await lift(); assert.equal((await state()).reps, 2); await go('rest');
  await down(); await go('early'); await lift(); let s = await state(); assert.equal(s.reps, 2, 'too early does not count'); assert.equal(s.last, 'short'); await go('rest');
  await down(); await go('bonk'); s = await state(); assert.equal(s.slips, 1); assert.equal(s.held, false); await shot('chin'); await lift(); await go('rest');
  // The space bar does the same.
  await page.keyboard.down(' '); await go('top'); await page.keyboard.up(' '); assert.equal((await state()).reps, 3, 'the space bar lifts too');
  await page.evaluate(`window.liftOne = ${liftOne}; window.bot = true`); await go('pulls'); await shot('pulls'); await go('photo'); await shot('photo'); await go('yell'); await shot('yell'); await go('told'); await page.waitForSelector('.curling .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.curling .verdict').innerText(); assert.match(verdict, /centimeters of arm/);
  await page.evaluate(() => window.go('gone')); await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText(); assert.match(said, /\d+ of \d+ reps, and arms of \d+/);
  assert.deepEqual(page.errors, []); await shot('sheet');
  const heard = await page.heard(/The crew is in the gym/, /My chin/, /Where did all the Commando/, /What Commandos/); if (process.env.HEARD) console.log(heard.join('\n'));
  console.log(`ok  curl ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m2d. The Railgun: a real thumb pulls a rail into its catch, one past it, one only a little, and two thumbs pull both.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('latch') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}latch-${w}x${h}`;
  await page.play('railgun'); await page.listen();
  // The test hands out the time, as with the bicycle. tests/latch.test.ts covers the clock.
  await page.waitForFunction(() => window.latches?.latch, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { latch } = window.latches, step = latch.step.bind(latch);
    let ticks = 0, until = null;
    const when = { up: (r) => r.time > 1.9, done: (r) => r.since > 0, fired: (r) => r.since > 2.4, told: (r) => r.ended, gone: (r) => r.over };
    latch.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 40 && !until?.(latch); n++, ticks--) { if (window.bot) window.pullOne(latch); seen.push(...step()); } if (until?.(latch)) ticks = 0; return seen; };
    window.give = (n) => { until = null; ticks = n; };
    window.go = (what) => { until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settled = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await settled(); }, give = async (n) => { await page.evaluate((a) => window.give(a), n); await settled(); };
  /** Where a handle is, and how many pixels of thumb it is to its catch. */
  const state = (i = 0) => page.evaluate((i) => { const { latch: r, room: y } = window.latches, a = r.rails[i], p = y.handle(r, i), one = 1 / (y.height(p.x, p.y) - y.height(p.x, p.y + 1)); return { x: p.x, y: p.y, way: (r.catchAt(a) - r.base(a)) * r.stiff(a) * one, past: 0.1 * r.stiff(a) * one, locks: a.locks, misses: r.misses, hint: document.querySelector('.latching .advice').textContent }; }, i);
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.latching')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /Pull a handle/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.latching ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { latch: r, room: y } = window.latches, [a, b] = [y.handle(r, 0), y.handle(r, 1)], deep = y.handle({ rails: [{ depth: 0.5 }] }, 0);
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (a.x < 24 || b.x > innerWidth - 24) && 'a handle is at the edge', a.y < top.bottom + 40 && 'a handle is behind the bar', deep.y > low.top - 20 && 'no room to pull', document.documentElement.scrollWidth > innerWidth && 'scrolls sideways',
      [...document.querySelectorAll('.latching .gauge')].some((e) => e.scrollWidth > e.clientWidth + 1) && 'words do not fit', (getComputedStyle(document.querySelector('.bench.latching .clock')).display === 'none') === r.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // Beside the handles there is nothing to hold.
  await page.touch('touchStart', [[w / 2, s.y + 150]]); assert.equal(await page.evaluate(() => window.latches.latch.rails.some((r) => r.thumb)), false, 'only a handle counts'); await page.touch('touchEnd', []);
  await page.touch('touchStart', [[s.x, s.y]]); await page.touch('touchMove', [[s.x, s.y + s.way]]); await give(24); assert.match((await state()).hint, /Let go!/); await shot('ready'); await page.touch('touchEnd', []); assert.equal((await state()).locks, 1, 'let go inside the catch'); await give(20);
  s = await state(1); await page.touch('touchStart', [[s.x + 10, s.y + 12]]); await page.touch('touchMove', [[s.x + 10, s.y + 12 + s.way + s.past]]); await give(20); s = await state(1); assert.equal(s.misses, 1, 'too far'); assert.match(s.hint, /Too far/); await shot('flies'); await page.touch('touchEnd', []); await give(70);
  s = await state(1); await page.touch('touchStart', [[s.x, s.y]]); await page.touch('touchMove', [[s.x, s.y + s.way * 0.3]]); await give(15); await page.touch('touchEnd', []); await give(30); assert.equal((await state(1)).misses, 1, 'a small pull is no mistake');
  // The arrow keys, and then one thumb for each rail.
  await page.keyboard.press('ArrowRight'); await page.keyboard.down('ArrowDown'); for (let i = 0; i < 90 && !(await page.evaluate(() => { const r = window.latches.latch; return r.ready(r.rails[1]); })); i++) await give(3); await page.keyboard.up('ArrowDown'); assert.equal((await state(1)).locks, 1, 'the down arrow should pull the right one'); await give(40);
  const both = [await state(0), await state(1)]; await page.touch('touchStart', both.map((p, i) => [p.x, p.y, i])); await page.touch('touchMove', both.map((p, i) => [p.x, p.y + p.way, i])); await give(12); assert.equal(await page.evaluate(() => window.latches.latch.rails.every((r) => r.thumb && r.depth > 0.15)), true, 'two thumbs pull both'); await shot('both'); await page.touch('touchEnd', []); await give(70);
  await page.evaluate(`window.pullOne = ${pullOne}; window.bot = true`); await go('fired'); await shot('fires'); await go('told'); await page.waitForSelector('.latching .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.latching .verdict').innerText(); assert.match(verdict, /catches hold/);
  await page.evaluate(() => window.go('gone')); await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText(); assert.match(said, /\d+ of \d+ catches, and a rail got away/);
  assert.deepEqual(page.errors, []); await shot('sheet');
  const heard = await page.heard(/lock the rails/, /Right on the forehead/, /Test shot complete/); if (process.env.HEARD) console.log(heard.join('\n'));
  console.log(`ok  latch ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m2e. The De-Escalator: a real thumb pulls the death out while they breathe out, once while they breathe in, pushes peace down, and then the rest.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('hush') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}hush-${w}x${h}`;
  await page.play('deescalator'); await page.listen();
  // The test hands out the time, as with the bicycle. tests/hush.test.ts covers the clock.
  await page.waitForFunction(() => window.circle?.hush, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { hush } = window.circle, step = hush.step.bind(hush);
    let ticks = 0, until = null;
    const when = { up: (r) => r.open && r.way && r.out && r.time > 2, inhale: (r) => r.open && r.way && !r.out, exhale: (r) => r.open && r.way && r.out, swap: (r) => r.stage === 'swap', shock: (r) => r.stage === 'shock', pulled: (r) => r.stage === 'swap' || (r.way && !r.out), pushed: (r) => r.stage === 'rest' || (r.way && !r.out), rest: (r) => r.stage === 'rest', stun: (r) => r.since > 3.3, told: (r) => r.ended, gone: (r) => r.over };
    hush.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 40 && !until?.(hush); n++, ticks--) { if (window.bot) hush.push = hush.out ? hush.way : 0; seen.push(...step()); } if (until?.(hush)) ticks = 0; return seen; };
    window.give = (n) => { until = null; ticks = n; }; window.go = (what) => { until = when[what]; ticks = 1e9; }; window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settled = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await settled(); }, give = async (n) => { await page.evaluate((a) => window.give(a), n); await settled(); };
  const state = () => page.evaluate(() => { const { hush: r, room } = window.circle; return { moved: r.moved, way: r.way, out: r.out, stage: r.stage, upset: r.upset, upsets: r.upsets, peace: r.peace, held: r.held, hint: document.querySelector('.hushing .advice').textContent, spot: room.spot }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` }), drag = async (y) => { await page.touch('touchStart', [[w * 0.7, h * 0.6]]); await page.touch('touchMove', [[w * 0.7, h * 0.6 - y]]); };
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.hushing')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /Breathe out: pull up/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.hushing ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { hush: r, room } = window.circle, { x, y } = room.spot;
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', Math.abs(x - innerWidth / 2) > 30 && 'the grenade is not in the middle', (y < top.bottom + 120 || y > low.top - 60) && 'the grenade is hidden', document.documentElement.scrollWidth > innerWidth && 'scrolls sideways',
      [...document.querySelectorAll('.hushing .gauge')].some((e) => e.scrollWidth > e.clientWidth + 1) && 'words do not fit', (getComputedStyle(document.querySelector('.bench.hushing .clock')).display === 'none') === r.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // The wrong way does nothing. The right way does, until they breathe in, and then it goes off.
  await drag(-60); await give(8); assert.equal((await state()).moved, s.moved, 'down is not up'); await page.touch('touchEnd', []);
  await drag(60); await give(15); assert.ok((await state()).moved > s.moved, 'a thumb pulls it up'); await shot('pull');
  await go('inhale'); await give(20); s = await state(); assert.match(s.hint, /Let go!/); assert.ok(s.upset > 0); await shot('letgo'); await go('shock'); s = await state(); assert.equal(s.upsets, 1); assert.match(s.hint, /while they breathed in/); await give(8); await shot('bang'); await page.touch('touchEnd', []);
  // Breathing along, with the thumb up in between: all the way out, and all the way in.
  for (const [end, way] of [['swap', 60], ['rest', -60]]) for (let i = 0; (await state()).stage !== end; i++) { assert.ok(i < 12, `never got to ${end}`); await go('exhale'); await drag(way); await go(way > 0 ? 'pulled' : 'pushed'); await page.touch('touchEnd', []); if (way < 0 && !i) await shot('push'); }
  s = await state(); assert.equal(s.peace, 1); assert.equal(s.upsets, 1, 'nobody was upset again');
  // The arrow keys do the same.
  await go('exhale'); s = await state(); await page.keyboard.down('ArrowUp'); await give(15); assert.ok((await state()).moved > s.moved, 'the up arrow pulls'); await page.keyboard.up('ArrowUp'); await give(2);
  await page.evaluate(() => { window.bot = true; }); await go('stun'); await shot('stun'); await go('told'); await page.waitForSelector('.hushing .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.hushing .verdict').innerText(); assert.match(verdict, /upset once/);
  await page.evaluate(() => window.go('gone')); await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText(); assert.match(said, /6 of 6 at peace, and the circle was upset once/);
  assert.deepEqual(page.errors, []); await shot('sheet');
  const heard = await page.heard(/breathe together/, /do they work/); if (process.env.HEARD) console.log(heard.join('\n'));
  console.log(`ok  hush ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m2c. The Quasar Cannon: a real thumb pulls the light down, lets go, holds on for too long once, and then the rest.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('glow') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}glow-${w}x${h}`;
  await page.play('quasar'); await page.listen();
  // The test hands out the time, as with the bicycle. tests/glow.test.ts covers the clock.
  await page.waitForFunction(() => window.glows?.glow, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { glow } = window.glows, step = glow.step.bind(glow);
    let ticks = 0, until = null;
    const when = { up: (r) => r.time > 1.9, red: (r) => r.raging && r.strain > 0.5, down: (r) => r.down, sits: (r) => r.time > r.snapAt + 0.4, up2: (r) => !r.down && !r.rage, gulp: (r) => r.gulping && r.time > r.gulpAt + 0.35, done: (r) => r.since > 0, told: (r) => r.ended, gone: (r) => r.over };
    glow.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 40 && !until?.(glow); n++, ticks--) { if (window.bot) window.holdOne(glow); seen.push(...step()); } if (until?.(glow)) ticks = 0; return seen; };
    window.give = (n) => { until = null; ticks = n; };
    window.go = (what) => { until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { glow: r, room: y } = window.glows, at = y.toPage(r.at.x, r.at.y); return { gulps: r.gulps, snaps: r.snaps, pulling: r.pulling, raging: r.raging, mx: r.at.x, my: r.at.y, x: at.x, y: at.y, funnel: y.toPage(0.01, 1.4), hint: document.querySelector('.glowing .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  const give = async (n) => { await page.evaluate((k) => window.give(k), n); await page.waitForFunction(() => window.still()); await frames(); };
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.glowing')).opacity === '1', null, { timeout: 60000 });
  assert.match((await state()).hint, /Hold the funnel/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.glowing ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { room: y } = window.glows;
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (y.toPage(-1.14, 2).x < 0 || y.toPage(1.14, 2).x > innerWidth) && 'no room beside the light', y.toPage(0, 3.4).y < top.bottom && 'the light goes behind the bar', y.toPage(0, 0.2).y > low.top && 'the cannon is behind the gauges', document.documentElement.scrollWidth > innerWidth && 'scrolls sideways',
      [...document.querySelectorAll('.glowing .gauge')].some((e) => e.scrollWidth > e.clientWidth + 1) && 'words do not fit', (getComputedStyle(document.querySelector('.bench.glowing .clock')).display === 'none') === window.glows.glow.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // A thumb on the funnel, and down it comes. Without the thumb it stays up there.
  let s = await state(); const from = s.my, { funnel } = s;
  await page.touch('touchStart', [[funnel.x, funnel.y]]); await give(40); s = await state(); assert.ok(s.pulling && s.my < from - 0.15, `it should come down: ${JSON.stringify(s)}`); await shot('pulls');
  await page.touch('touchEnd', []); await give(5); assert.equal((await state()).pulling, false);
  await page.touch('touchStart', [[funnel.x, funnel.y]]); await go('red'); s = await state(); assert.match(s.hint, /LET GO/); await shot('red');
  await go('down'); await go('sits'); s = await state(); assert.equal(s.snaps, 1); assert.match(s.hint, /got away/); await shot('sits'); await page.touch('touchEnd', []); await go('up2');
  // The arrow keys pull too.
  const before = (await state()).my; await page.keyboard.down('ArrowDown'); await give(30); assert.ok((await state()).my < before, 'an arrow key should pull'); await page.keyboard.up('ArrowDown'); await give(2); assert.equal((await state()).pulling, false);
  await page.evaluate(`window.holdOne = ${holdOne}; window.bot = true`); await go('gulp'); await shot('gulp');
  await page.evaluate(`window.holdOne = ${holdOne}; window.bot = true`); await go('done'); await go('told'); await page.waitForSelector('.glowing .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.glowing .verdict').innerText(); assert.match(verdict, /got away once/);
  await page.evaluate(() => window.go('gone')); await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText(); assert.match(said, /\d+ of \d+ gulps, and the light got away once/);
  assert.deepEqual(page.errors, []); await shot('sheet');
  const heard = await page.heard(/Quasar Cannon/, /turned off the sun/); if (process.env.HEARD) console.log(heard.join('\n'));
  console.log(`ok  glow ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m2b. Feeding the Rocket Sentry: a real thumb that slides, a tap on a lift, one trip into the lockers, and then the rest.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('tray') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}tray-${w}x${h}`;
  await page.play('rocketsentry'); await page.listen();
  // The test hands out the time, as with the bicycle. tests/tray.test.ts covers the clock.
  await page.waitForFunction(() => window.trays?.tray, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { tray } = window.trays, step = tray.step.bind(tray);
    let ticks = 0, until = null;
    const when = { up: (r) => r.time > 1.9, has: (r) => r.holds, blasted: (r) => r.blasts.length, flies: (r) => r.time > r.blasts[0].at + 0.25, back: (r) => !r.hit, told: (r) => r.ended && r.time > r.leavesAt + 1.4, gone: (r) => r.over };
    tray.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 40 && !until?.(tray); n++, ticks--) { if (window.bot) window.feedOne(tray); seen.push(...step()); } if (until?.(tray)) ticks = 0; return seen; };
    window.give = (n) => { until = null; ticks = n; };
    window.go = (what) => { until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settle = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await settle(); };
  const give = async (n) => { await page.evaluate((k) => window.give(k), n); await page.waitForFunction(() => window.still()); };
  const state = () => page.evaluate(() => { const { tray: r, yard: y } = window.trays; return { man: { ...r.man }, holds: r.holds, blasts: r.blasts.length, loaded: r.loaded, lift: y.toPage(2.08 * Math.sign(r.man.x), -0.45, 0.4), hint: document.querySelector('.traying .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.traying')).opacity === '1', null, { timeout: 60000 });
  assert.match((await state()).hint, /Slide to run/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.traying ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { yard: y } = window.trays;
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (y.toPage(-2.5, -0.45).x < 0 || y.toPage(2.5, -0.45).x > innerWidth) && 'the lifts do not fit', y.toPage(0, -4.95, 2).y < top.bottom && 'the lockers are behind the bar', y.toPage(0, 3.6).y > low.top && 'the bots are behind the gauges', document.documentElement.scrollWidth > innerWidth && 'scrolls sideways',
      [...document.querySelectorAll('.traying .gauge')].some((e) => e.scrollWidth > e.clientWidth + 1) && 'words do not fit', (getComputedStyle(document.querySelector('.bench.traying .clock')).display === 'none') === window.trays.tray.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // A thumb low on the glass slides up and away from the sentry, and so do they. It lets go, and they stop.
  let s = await state(); const from = s.man, out = Math.sign(from.x);
  await page.touch('touchStart', [[w * 0.5, h * 0.75]]); await page.touch('touchMove', [[w * 0.5 + 12 * out, h * 0.75 - 20]]); await page.touch('touchMove', [[w * 0.5 + 20 * out, h * 0.75 - 40]]); await give(20); await frames(); await shot('slides'); s = await state();
  assert.ok((s.man.x - from.x) * out > 0.2 && s.man.z < from.z - 0.4, `a thumb should steer them: ${JSON.stringify(s.man)}`);
  await page.touch('touchEnd', []); await give(25); const a = (await state()).man; await give(15); const b = (await state()).man; assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.02, 'they should stop when the thumb lets go');
  // A tap on a lift sends them there, and that is enough to get a tray.
  s = await state(); await page.touch('touchStart', [[s.lift.x, s.lift.y]]); await page.touch('touchEnd', []); await frames(); await go('has'); assert.equal((await state()).holds, 'rockets'); await shot('has');
  // And now stay right behind it.
  await page.evaluate(() => { const { tray: r } = window.trays, step = r.step; window.stay = true; r.step = () => { if (window.stay && !r.hit) { r.man.x = r.spot.x * 1.4; r.man.z = r.spot.z * 1.4; } return step(); }; });
  await go('blasted'); await page.evaluate(() => { window.stay = false; }); await go('flies'); await shot('flies'); await go('back'); await shot('back'); assert.equal((await state()).blasts, 1);
  await page.evaluate(`window.feedOne = ${feedOne}; window.bot = true`); await go('told'); await page.waitForSelector('.traying .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.traying .verdict').innerText(); assert.match(verdict, /bots down.*Into the lockers: once/s);
  await page.evaluate(() => window.go('gone')); await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText(); assert.match(said, /of \d+ bots, fed \d+ trays, and the crew flew once/);
  assert.deepEqual(page.errors, []); await shot('sheet');
  const heard = await page.heard(/Rocket Sentry/, /Stay out of the red|lights|lockers/); if (process.env.HEARD) console.log(heard.join('\n'));
  console.log(`ok  tray ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m3. Folding the wall: real swipes from anywhere, one wing that nobody holds, one that is caught in time, and then the belt.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('fold') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}fold-${w}x${h}`;
  await page.play('battlement'); await page.listen();
  // The test hands out the time, as with the bicycle. tests/fold.test.ts covers the clock.
  await page.waitForFunction(() => window.folder?.fold, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { fold } = window.folder, step = fold.step.bind(fold);
    let ticks = 0, until = null;
    const when = { out: (s) => s.time > 1.85, open: (s) => s.time > 3, ticks: () => false, shakes: (s) => s.wings.some((q) => s.shaking(q) > 0.75), boing: (s) => s.boings > 0 && s.wings.some((q) => s.time > q.boingAt + 0.3 && s.time < q.boingAt + 0.5), calm: (s) => s.wings.every((q) => s.time > q.boingAt + 0.6), lands: (s) => s.time > s.doneAt + 0.7, lid: (s) => s.time > s.sinksAt + 0.95, told: (s) => s.ended && s.time > s.sinksAt + 2.8, gone: (s) => s.over };
    fold.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 90 && !until?.(fold); n++, ticks--) seen.push(...step()); if (until?.(fold)) ticks = 0; return seen; };
    window.go = (what, n) => { until = (s) => when[what](s); ticks = n ?? 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what, n) => { await page.evaluate(([a, b]) => window.go(a, b), [what, n]); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { fold: s } = window.folder; return { clicks: s.wings.map((q) => q.clicks), shaking: s.wings.map((q) => s.shaking(q)), phase: s.phase, loaded: s.loaded, speed: s.speed, boings: s.boings, caught: s.caught, hint: document.querySelector('.folding .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  const swipe = async (x, y, dx, dy) => { await page.touch('touchStart', [[w * x, h * y]]); for (let k = 1; k <= 4; k++) await page.touch('touchMove', [[w * (x + (dx * k) / 4), h * y + (w * dy * k) / 4]]); await page.touch('touchEnd', []); };
  await go('out'); await shot('out'); await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.folding')).opacity === '1', null, { timeout: 60000 });
  assert.match((await state()).hint, /Swipe to the middle/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.folding ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { yard: y, fold } = window.folder;
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (y.toPage(-2.2, 0.5).x < 0 || y.toPage(2.2, 0.5).x > innerWidth) && 'the wall does not fit', y.toPage(0, 4.35).y < top.bottom && 'the belt comes out behind the bar', y.toPage(1.6, 0.1, 2.3).y > low.top && 'the mats are behind the gauges', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.folding .clock')).display === 'none') === fold.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // To the right folds the left one, wherever the finger is. A swipe up does nothing.
  await swipe(0.3, 0.85, 0.5, 0); let s = await state(); assert.deepEqual([s.clicks[0] > 0, s.clicks[1]], [true, 0]);
  const was = s.clicks[0]; await swipe(0.5, 0.8, 0.02, -0.4); assert.equal((await state()).clicks[0], was);
  while ((await state()).clicks[0] < 4) { await swipe(0.1, 0.5, 0.7, 0.05); await go('ticks', 4); }
  await swipe(0.9, 0.3, -0.6, 0); assert.ok((await state()).clicks[1] > 0); await shot('half');
  await go('boing'); s = await state(); assert.equal(s.boings, 1); await shot('boing'); assert.match(s.hint, /opened again|Hold/); await go('calm');
  const push = async () => { for (let k = 0; k < 40 && (s = await state()).clicks.some((c) => c < 4); k++) { const left = s.shaking[0] > 0 || (s.clicks[0] < 4 && !(s.shaking[1] > 0)); await swipe(left ? 0.15 : 0.85, 0.4 + 0.1 * (k % 4), left ? 0.7 : -0.7, 0); await go('ticks', 6); } };
  await push(); s = await state(); assert.deepEqual(s.clicks, [4, 4]); assert.equal(s.phase, 'belt');
  await go('shakes'); s = await state(); assert.match(s.hint, /Hold the/); await shot('shakes'); const n = s.caught, side = s.shaking[0] > 0.7 ? 1 : -1;
  await swipe(side > 0 ? 0.2 : 0.8, 0.6, side * 0.4, 0); s = await state(); assert.equal(s.caught, n + 1); assert.match(s.hint, /Just in time|Swipe down|Hold/);
  await swipe(0.5, 0.3, 0, 0.7); s = await state(); assert.ok(s.speed > 3, 'a pull gets the belt going'); await go('ticks', 20); assert.ok((await state()).loaded > 1); await shot('belt');
  for (let k = 0; k < 120 && (s = await state()).phase !== 'done'; k++) { if (s.clicks.some((c) => c < 4)) await push(); else if (s.shaking[0] > 0) await swipe(0.2, 0.5, 0.4, 0); else if (s.shaking[1] > 0) await swipe(0.8, 0.5, -0.4, 0); else await swipe(0.3 + 0.1 * (k % 5), 0.3, 0.03, 0.7); if (k === 9) await shot('hang'); await go('ticks', 30); }
  await go('lands'); await shot('lands'); await go('lid'); await shot('lid'); await go('told');
  await page.waitForSelector('.folding .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.folding .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /60 of 60 grenades, folded, sprang open/);
  assert.deepEqual(page.errors, []);
  const heard = await page.heard(/got me again|had it|my mats/); if (process.env.HEARD) console.log(heard.join('\n'));
  console.log(`ok  fold ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m4. Playing with the anti-tank gun until the call comes in: real pulls from different places on the glass, one of them much too short.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('fling') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}fling-${w}x${h}`;
  await page.play('antitank'); await page.listen();
  // The test hands out the time, as with the bicycle. tests/fling.test.ts covers the clock.
  await page.waitForFunction(() => window.catapult?.fling, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { fling } = window.catapult, step = fling.step.bind(fling);
    let ticks = 0, until = null;
    const when = { up: (f) => f.time > 2.6, called: (f) => f.called > 1.2, ready: (f) => f.loaded && !f.inAir.length && f.standing.length && f.time > f.standing.at(-1).upAt + 0.5, air: (f) => f.inAir.length && f.time > f.inAir[0].lands - 0.35, landed: (f) => !f.inAir.length && f.time > f.flights.at(-1).lands + 0.15, told: (f) => f.ended && f.time > f.doneAt + 4.7, gone: (f) => f.over };
    fling.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(fling); n++, ticks--) { for (const q of fling.tanks) q.speed = 0; seen.push(...step()); } if (until?.(fling)) ticks = 0; return seen; }; // leading them is what the tests of the rules do
    window.go = (what) => { until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { fling: f } = window.catapult, q = f.standing[0]; return { down: f.down, total: f.total, flung: f.flights.length, pull: f.pull, turn: f.turn, held: f.held, floor: [0.05, 0.12, 0.3, 0.5, 0.7, 1].map((p) => [Math.min(...f.standing.map((a) => Math.abs(a.z - 6 - 25 * p))), p]).sort((a, b) => b[0] - a[0])[0]?.[1], to: q && { pull: (Math.hypot(q.x, q.z) - 6) / 25, side: Math.atan2(q.x, q.z) / 0.2 }, band: getComputedStyle(document.querySelector('.flinging .band')).opacity, hint: document.querySelector('.flinging .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.flinging')).opacity === '1', null, { timeout: 60000 });
  assert.match((await state()).hint, /Pull down, aim, and let go/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.flinging ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { gallery: g, fling } = window.catapult;
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', fling.tanks.some((q) => g.toPage(q.x - 1.2, 1, q.z).x < 0 || g.toPage(q.x + 1.2, 1, q.z).x > innerWidth) && 'a tank does not fit', g.toPage(0, 2.2, 29).y < top.bottom && 'the far end is behind the bar', g.toPage(0, 1, 0).y > low.top && 'the gun is behind the gauges', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.flinging .clock')).display === 'none') === fling.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  /** Down here, along to there, and up again. A pull that starts low has less room for the same. */
  const pull = async (x, y, much, side, what) => {
    const deep = Math.max(110, Math.min(h * 0.32, h - y - 24)), a = [x - side * w * 0.15, y + much * deep * 0.5], b = [x - side * w * 0.3, y + much * deep];
    await page.touch('touchStart', [[x, y]]); await page.touch('touchMove', [a]); await page.touch('touchMove', [b]); await frames();
    const s = await state(); assert.ok(s.held && Math.abs(s.pull - much) < 0.03, `pulled ${s.pull} and not ${much}`); assert.equal(s.band, '1'); if (what) await shot(what); await page.touch('touchEnd', []);
  };
  await go('ready'); await pull(w * 0.5, h * 0.3, 0.04, 0); assert.equal((await state()).flung, 0, 'a touch should fling nobody');
  let s = await state(); await pull(w * 0.7, h * 0.35, Math.max(0.1, s.floor), 0); await go('landed'); s = await state(); assert.equal(s.flung, 1); assert.equal(s.down, 0); assert.match(s.hint, /Too short|Too far/);
  for (let i = 0; s.down < 2 && i < 4; i++) { await go('ready'); s = await state(); await pull(w * [0.5, 0.45][i % 2], h * [0.3, 0.72][i % 2], s.to.pull, s.to.side, i ? null : 'aim'); if (!i) { await go('air'); await shot('air'); } await go('landed'); s = await state(); if (!i) { assert.match(s.hint, /Through it/); await shot('through'); } }
  assert.equal(s.down, 2); assert.equal(s.flung, 3);
  await fling(page); await go('called'); assert.match((await state()).hint, /needs the gun/); await shot('call'); await go('told'); await page.waitForSelector('.flinging .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.flinging .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /(\d) of \1 tanks, \d+ flung, record \d+ m/);
  assert.deepEqual(page.errors, []);
  const heard = await page.heard(/Me next|My turn|Through it|saw me coming|meant to|view from/i); if (process.env.HEARD) console.log(heard.join('\n'));
  console.log(`ok  fling ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m5. Shells down the broken lift: a real thumb slides the sheet under them, lets a boot fall, drops one on purpose, and catches the chief.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('catch') && (!process.argv[3] || +process.argv[3] === w))) for (const what of ['mortar', 'emsmortar', 'gasmortar'].filter((k) => !process.argv[4] || process.argv[4] === k)) {
  const page = await open(w, h), name = `${shots}catch-${what}-${w}x${h}`;
  await page.play(what);
  // The test hands out the time, as with the bicycle. tests/catch.test.ts covers the clock.
  await page.waitForFunction(() => window.shaft?.sheet, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { sheet } = window.shaft, step = sheet.step.bind(sheet);
    let ticks = 0, until = null;
    const due = (f) => f.flying.filter((q) => !q.missed && q.leg.goal === 'sheet').sort((a, b) => a.leg.lands - b.leg.lands)[0];
    const when = { up: (f) => f.time > 2.4, near: (f) => due(f) && f.time > due(f).leg.lands - 0.45, hit: (f) => f.time > f.dip.at + 0.05 && f.time < f.dip.at + 0.2, fell: (f) => f.hurt && f.time > f.hurt.at + 0.1, able: (f) => !f.stunned, dizzy: (f) => f.muddled && f.time > f.fumes.at + 1, clear: (f) => f.time > f.fumes.until + 0.8, chief: (f) => f.chief && f.time > f.chief.leg.at + 0.5, called: (f) => f.called > 1, told: (f) => f.ended && f.time > f.doneAt + 4.7, gone: (f) => f.over };
    sheet.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(sheet); n++, ticks--) { if (window.help) { const q = due(sheet); if (q) sheet.aim(q.kind === 'junk' ? q.leg.to + (q.leg.to > -0.6 ? -1.1 : 1.1) : q.leg.to); } seen.push(...step()); } if (until?.(sheet)) ticks = 0; return seen; };
    window.go = (what) => { until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
    window.due = () => { const q = due(sheet); return q && { kind: q.kind, x: window.shaft.well.toPage(q.leg.to, 1.02).x, away: window.shaft.well.toPage(q.leg.to > -0.6 ? -1.9 : 0.8, 1.02).x }; };
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { sheet: f, well } = window.shaft; return { shells: f.shells, total: f.total, dropped: f.dropped, by: f.hurt?.by, x: well.toPage(f.x, 1.02).x, shown: document.querySelector('.catching .gauge i').textContent, hint: document.querySelector('.catching .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.catching')).opacity === '1', null, { timeout: 60000 });
  assert.match((await state()).hint, /Slide the sheet under the shells/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.catching ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { well: g, sheet } = window.shaft;
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', g.toPage(-3.1, 1).x < 0 && 'the left end does not fit', g.toPage(2.7, 1).x > innerWidth && 'the pod does not fit', g.toPage(0, 8.05, -1).y < top.bottom && 'the crew upstairs is behind the bar', g.toPage(0, 0, 0.6).y > low.top && 'the floor is behind the gauges', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.catching .clock')).display === 'none') === sheet.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // The thumb stays down all the time, low on the glass, and slides.
  await page.touch('touchStart', [[w / 2, h * 0.75]]);
  const slide = async (x) => { await page.touch('touchMove', [[Math.max(4, Math.min(w - 4, x)), h * 0.75]]); };
  await go('near'); let q = await page.evaluate(() => window.due()); await slide(q.x); await go('hit'); let s = await state(); assert.ok(Math.abs(s.x - q.x) < 4, `the sheet is at ${s.x} and the thumb at ${q.x}`); await shot('hit');
  while (s.shells < 1) { await go('near'); q = await page.evaluate(() => window.due()); await slide(q.x); await go('hit'); s = await state(); }
  assert.equal(s.shown, String(s.shells)); assert.equal(s.dropped, 0);
  await go('near'); q = await page.evaluate(() => window.due()); await slide(q.away); await go('fell'); s = await state(); assert.equal(s.dropped, 1); const [by, words] = { mortar: ['clonk', /Dropped one/], emsmortar: ['zap', /Bzzzt/], gasmortar: ['gas', /Gas!/] }[what]; assert.equal(s.by, by); assert.match(s.hint, words); await shot('dropped'); await go('able');
  if (what === 'gasmortar') { // full of gas, they go to the other side of the shaft than the thumb
    const ends = await page.evaluate(() => [-1.95, 0.85].map((x) => window.shaft.well.toPage(x, 1.02).x)); await slide(ends[0]); await go('dizzy'); s = await state(); assert.match(s.hint, /wrong way/); assert.ok(Math.abs(s.x - ends[1]) < 4, `dizzy, the sheet is at ${s.x} and the thumb at ${ends[0]}`); await shot('dizzy');
    await go('clear'); s = await state(); assert.ok(Math.abs(s.x - ends[0]) < 4, `the gas is gone, the sheet is at ${s.x} and the thumb at ${ends[0]}`);
  }
  await page.touch('touchEnd', []);
  await page.evaluate(() => { window.help = true; }); await go('chief'); assert.match((await state()).hint, /Catch the chief/); await shot('chief'); await go('called'); await shot('full'); await go('told'); await page.waitForSelector('.catching .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.catching .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /(\d+) of \1 shells, \d+ dropped, chief saved/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  catch ${what} ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m5. Spears into Stinky and then into the case: a real thumb drags one all the way, taps do the next one, and one that stays in too long is kicked out.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('spear') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}spear-${w}x${h}`;
  await page.play('speargun');
  // The test hands out the time, as with the bicycle. tests/spear.test.ts covers the clock.
  await page.waitForFunction(() => window.pen?.spear, null, { timeout: 60000 });
  await page.evaluate(`window.dipOne = ${dipOne}`);
  await page.evaluate(() => {
    const { spear } = window.pen, step = spear.step.bind(spear), mine = 12 - spear.rules.spears;
    let ticks = 0, until = null;
    const when = { open: (f) => f.free && f.time > 2.2, stuck: (f) => f.stuck, full: (f) => f.gas >= 1, one: (f) => f.laid.length === mine + 1 && f.free, two: (f) => f.laid.length === mine + 2 && f.free, felt: (f) => f.look && f.stuck && f.turned > 0.5, kicked: (f) => f.kicks > 0 && f.time > f.kickedAt + 0.4, back: (f) => f.free, shut: (f) => f.lidded > 0.3, told: (f) => f.ended && f.blown > 1.8, gone: (f) => f.over };
    spear.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(spear); n++, ticks--) { if (window.help) window.dipOne(spear); seen.push(...step()); } if (until?.(spear)) ticks = 0; return seen; };
    window.go = (what) => { until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { spear: f, room } = window.pen, page = (p) => { const q = room.toPage(p); return [q.x, q.y]; }; return { tip: page(f.goal), rear: page(f.rear()), case: page({ x: 0, y: 0.1 }), stuck: f.stuck, gas: f.gas, laid: f.laid.length, kicks: f.kicks, shown: +document.querySelector('.spearing .gauge i').textContent, hint: document.querySelector('.spearing .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` }), tap = async (p) => { await page.touch('touchStart', [p]); await page.touch('touchEnd', []); };
  await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.spearing')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); const first = s.laid; assert.match(s.hint, /Stick it in Stinky's backside/); assert.equal(s.shown, first);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.spearing ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), hint = box('.advice'), { room: g, spear } = window.pen;
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', hint.right > innerWidth && 'the advice does not fit', g.toPage({ x: -2.05, y: 1 }).x < -12 && 'the drum does not fit', g.toPage({ x: 1.9, y: 1 }).x > innerWidth && 'the right side does not fit', g.toPage({ x: 0, y: 4.4 }).y < top.bottom && 'his name is behind the bar', g.toPage({ x: 0, y: -0.75 }).y > low.top + 8 && 'the case is behind the gauges', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.spearing .clock')).display === 'none') === spear.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // The thumb is far below the spear, and the spear goes as far as the thumb does, plus the few pixels that a tap may be wrong by.
  const from = [w * 0.6, h * 0.8], way = (a, b) => [b[0] - a[0], b[1] - a[1]]; let at = [...from];
  const slide = async ([dx, dy]) => { for (let i = 1; i <= 6; i++) await page.touch('touchMove', [[at[0] + (dx * i) / 6, at[1] + (dy * i) / 6]]); at = [at[0] + dx, at[1] + dy]; };
  await page.touch('touchStart', [at]); await slide(way(s.tip, s.rear)); await go('stuck'); s = await state(); assert.ok(s.stuck);
  await shot('stuck'); await go('full'); s = await state(); assert.match(s.hint, /Full! Pull it out/); await shot('full');
  await slide([-w * 0.2, h * 0.08]); await slide(way((await state()).tip, s.case)); await page.touch('touchEnd', []); await go('one'); s = await state(); assert.equal(s.laid, first + 1); assert.equal(s.shown, first + 1); await shot('one');
  await tap(s.rear); await go('full'); s = await state(); assert.ok(s.stuck, 'a tap on Stinky sends it there'); await tap(s.case); await go('two'); s = await state(); assert.equal(s.laid, first + 2);
  await tap(s.rear); await go('felt'); s = await state(); assert.match(s.hint, /Pull it out/); await shot('felt'); await go('kicked'); s = await state(); assert.equal(s.kicks, 1); assert.equal(s.gas, 0); assert.match(s.hint, /kicked it out/); await shot('kicked');
  await go('back'); await page.evaluate(() => { window.help = true; }); await go('shut'); await shot('shut'); await go('told'); await page.waitForSelector('.spearing .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.spearing .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /12 of 12 spears, kicked \w+/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  spear ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m6. Grenades into missiles: a real thumb tips the crate, slides, lets go too late, and a second one throws out what has no pin.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('cram') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}cram-${w}x${h}`;
  await page.play('airburstlauncher');
  // The test hands out the time, as with the bicycle. tests/cram.test.ts covers the clock.
  await page.waitForFunction(() => window.loft?.cram, null, { timeout: 60000 });
  await page.evaluate(`window.pourOne = ${pourOne}`);
  await page.evaluate(() => {
    const { cram, room } = window.loft, step = cram.step.bind(cram);
    let ticks = 0, until = null;
    const most = (f) => Math.max(...f.tubes.map((_, i) => f.inside(i)));
    const when = { open: (f) => f.time > 2.3, some: (f) => most(f) >= 9, near: (f) => most(f) + f.balls.filter((b) => b.at === 'air').length >= 24, landed: (f) => !f.balls.some((b) => b.at === 'air'), live: (f) => f.liveOnes.some((b) => b.at !== 'air'), binned: (f) => f.binned > 0 && f.time > f.bang.at + 0.12, spilled: (f) => f.spilled >= 5, coned: (f) => f.tubes.some((q) => f.time > q.capAt + 0.36), second: (f) => f.rack === 1 && f.time > f.rackAt + 1.2 && f.packed > 80, called: (f) => f.called > 1.2, told: (f) => f.ended && f.time > f.doneAt + 4.5, gone: (f) => f.over };
    cram.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(cram); n++, ticks--) { if (window.help) window.pourOne(cram); seen.push(...step()); } if (until?.(cram)) ticks = 0; return seen; };
    window.go = (what) => { until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
    window.at = (x, y, z) => { const p = room.toPage(x, y, z); return [p.x, p.y]; };
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { cram: f } = window.loft; return { x: f.x, pressed: f.pressed, inside: f.tubes.map((_, i) => f.inside(i)), chips: [...document.querySelectorAll('.cramming .count b')].map((e) => +e.textContent), spilled: f.spilled, floor: f.onFloor, shown: +document.querySelectorAll('.cramming .gauge i')[1].textContent, binned: f.binned, live: f.liveOnes.map((b) => [b.x, b.y]), steady: f.tubes.findIndex((q) => !q.held), hint: document.querySelector('.cramming .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` }), at = (x, y) => page.evaluate(([a, b]) => window.at(a, b), [x, y]);
  await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.cramming')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /Hold over a missile/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.cramming ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { room: g, cram } = window.loft, chips = [...document.querySelectorAll('.cramming .count')].map((e) => e.getBoundingClientRect());
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', g.toPage(-1.02, 1).x < 0 && 'the left missile does not fit', g.toPage(1.02, 1).x > innerWidth && 'the right missile does not fit', g.toPage(0, 3.5).y < top.bottom && 'the crate is behind the bar', chips.some((c) => c.bottom > low.top) && 'the counts are behind the gauges', chips.some((c, i) => i && c.left < chips[i - 1].right) && 'the counts touch', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.cramming .clock')).display === 'none') === cram.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  const i = s.steady, [x, y] = await at([-0.74, 0, 0.74][i], 0.9);
  await page.touch('touchStart', [[x, y]]); await go('some'); s = await state(); assert.ok(s.pressed); assert.ok(Math.abs(s.x - [-0.74, 0, 0.74][i]) < 0.05, `the crate is at ${s.x}`); assert.ok(s.inside[i] >= 9); assert.deepEqual(s.chips, s.inside); await shot('pour');
  await page.touch('touchEnd', []); await go('landed'); s = await state(); assert.equal(s.pressed, false); const kept = s.inside[i];
  // Off to the side, onto the floor.
  const [far] = await at(i === 1 ? 0.37 : i ? 0.37 : -0.37, 1); await page.touch('touchStart', [[x, y]]); await page.touch('touchMove', [[far, y]]); await go('spilled'); await page.touch('touchEnd', []); s = await state(); assert.equal(s.shown, s.floor); assert.ok(s.inside[i] <= kept + 6); await shot('spilled'); await go('landed'); s = await state();
  if (!s.live.length && !s.binned) { await page.touch('touchStart', [[x, y]]); await go('live'); await page.touch('touchEnd', []); s = await state(); }
  assert.match(s.hint, /No pin! Tap the red one/); await shot('live');
  const [lx, ly] = await at(...s.live[0]); await page.touch('touchStart', [[lx, ly]]); await page.touch('touchEnd', []); await go('binned'); s = await state(); assert.equal(s.binned, 1); await shot('binned');
  await page.evaluate(() => { window.help = true; }); await go('coned'); await shot('coned'); await go('second'); await shot('second'); await go('called'); await shot('away'); await go('told'); await page.waitForSelector('.cramming .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.cramming .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /6 of 6 missiles, \d+ spilled/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  cram ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m7. Two tanks of fuel: a real thumb fills one, slides to the other, lets it foam over, and lets go. Then the general comes in.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('dodge') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}dodge-${w}x${h}`;
  await page.play('autocannonsentry');
  // The test hands out the time, as with the bicycle. tests/dodge.test.ts covers the clock.
  await page.waitForFunction(() => window.dodges?.dodge, null, { timeout: 60000 });
  await page.evaluate(`window.duckOne = ${duckOne}`);
  await page.evaluate(() => {
    const { dodge } = window.dodges, step = dodge.step.bind(dodge);
    let ticks = 0, until = null, from = 0;
    const when = { open: (d) => d.time > 2.4, tick: (d) => d.time > from + 0.25, near: (d) => d.inside && d.eta < 0.35, past: (d) => d.passes > 0 && !d.above, hit: (d) => d.phase === 'ride' && d.time > d.since + 0.35, again: (d) => d.phase === 'go' && !d.dazed, lights: (d) => d.switches === 1 && d.phase === 'go' && d.time > d.since + 0.4, fires: (d) => d.rounds === 2, off: (d) => d.doneAt < Infinity, bonk: (d) => d.time > d.doneAt + 4.2, told: (d) => d.ended && d.time > d.doneAt + 7.3, gone: (d) => d.over };
    dodge.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(dodge); n++, ticks--) { if (window.help) window.duckOne(dodge); seen.push(...step()); } if (until?.(dodge)) ticks = 0; return seen; };
    window.go = (what) => { from = dodge.time; until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { dodge: d } = window.dodges; return { phase: d.phase, held: d.held, low: d.low, far: d.far, hits: d.hits, passes: d.passes, switches: d.switches, hint: document.querySelector('.dodging .advice').textContent, gauges: [...document.querySelectorAll('.dodging .gauge i')].map((e) => e.textContent) }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.dodging')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /Hold to duck/); assert.deepEqual(s.gauges, ['1 of 3', '0']);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.dodging ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { room: g, dodge } = window.dodges, at = (x, y, z) => g.toPage(x, y, z);
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 120 && 'too tall below', pause.right > innerWidth && 'pause off the screen', at(0, 0, dodge.far + 0.3).y > low.top && 'his feet are behind the gauges', at(0, 1.5, -0.5).y < top.bottom && 'the gun is behind the bar', (at(-2.15, 1, -2.95).x < 0 || at(2.45, 1, -2.8).x > innerWidth) && 'the crew does not fit', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.dodging .clock')).display === 'none') === dodge.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // A finger anywhere, for as long as it is there.
  await page.touch('touchStart', [[w * 0.3, h * 0.6]]); await go('tick'); s = await state(); assert.ok(s.held && s.low > 0.9, 'not down'); const at = s.far; await go('tick'); assert.equal((await state()).far, at);
  await page.touch('touchEnd', []); await go('tick'); await go('tick'); s = await state(); assert.ok(!s.held && s.low === 0 && s.far < at, 'did not get up and walk on');
  await go('near'); await page.touch('touchStart', [[w * 0.8, h * 0.3]]); await go('tick'); await shot('under'); await go('past'); await page.touch('touchEnd', []); s = await state(); assert.equal(s.hits, 0); assert.equal(s.passes, 1);
  await go('hit'); s = await state(); assert.deepEqual([s.phase, s.hits, s.gauges[1]], ['ride', 1, '1']); await shot('hit'); await go('again'); assert.ok((await state()).far > 2.9);
  await page.keyboard.down('Space'); await go('tick'); assert.ok((await state()).held); await page.keyboard.up('Space'); await go('tick'); assert.ok(!(await state()).held);
  await page.touch('touchStart', [[w / 2, h / 2]]); await frames(); await page.evaluate(() => document.querySelector('.dodging .top button').click()); await page.waitForSelector('.sheet'); assert.ok(!(await state()).held, 'still down in the pause'); await page.touch('touchEnd', []); await page.locator('.sheet .go').first().click(); await page.waitForSelector('.sheet', { state: 'detached' });
  await page.evaluate(() => { window.help = true; }); await go('lights'); await shot('lights'); s = await state(); assert.equal(s.gauges[0], '2 of 3'); await go('fires'); await shot('fires'); await go('off'); await go('bonk'); await shot('bonk'); await go('told'); await page.waitForSelector('.dodging .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.dodging .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /3 of 3 switches, one ride on the barrel/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  dodge ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('bell') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}bell-${w}x${h}`;
  await page.play('breachinghammer');
  // The test hands out the time, as with the bicycle. tests/bell.test.ts covers the clock.
  await page.waitForFunction(() => window.bells?.bell, null, { timeout: 60000 });
  await page.evaluate(`window.ringOne = ${ringOne}`);
  await page.evaluate(() => {
    const { bell } = window.bells, step = bell.step.bind(bell);
    let ticks = 0, until = null, from = 0;
    const when = { open: (b) => b.time > 2.1, tick: (b) => b.time > from + 0.03, moment: (b) => b.time > from + 0.6, green: (b) => b.ready && Math.abs(b.needle - b.green.at) < 0.02, top: (b) => b.phase === 'swing' && b.puck > 0 && b.time > b.swing.at + 1.1, again: (b) => b.phase === 'charge', fit: (b) => b.phase === 'fit' && b.time > b.since + 0.6, loaded: (b) => b.loaded, rung: (b) => b.time > b.bangAt + 0.5, pack: (b) => b.open && b.time > b.since + 1.5, done: (b) => b.doneAt < Infinity, told: (b) => b.ended && b.time > b.doneAt + 2.6, gone: (b) => b.over };
    bell.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(bell); n++, ticks--) { if (window.help) window.ringOne(bell); seen.push(...step()); } if (until?.(bell)) ticks = 0; return seen; };
    window.go = (what) => { from = bell.time; until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { bell: b } = window.bells, q = (s) => document.querySelector(`.bench.ringing ${s}`); return { phase: b.phase, power: b.power, round: b.round, charges: b.charges, hammer: b.packed[10] < Infinity, fitted: b.fittedAt < Infinity, hint: q('.advice').textContent, count: q('.count b').textContent, gauges: [...document.querySelectorAll('.ringing .gauge i')].map((e) => e.textContent), carried: !!window.bells.room.carry }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  const tap = async (x, y) => { await page.touch('touchStart', [[x, y]]); await page.touch('touchEnd', []); };
  /** Where things are on the page. */
  const spots = () => page.evaluate(() => { const { room } = window.bells, V = room.puck.position.clone(), p = (x, y, z) => room.toPage(V.set(x, y, z)), at = (q) => [q.x, q.y]; return { barrel: at(p(1, 0.8, 0.75)), head: at(room.toPage(room.striker())), pod: at(p(1.95, 0.9, 0.25)), slots: Array.from({ length: 10 }, (_, i) => { const s = room.slot(i); return at(p(s.x + 1.95, s.y, s.z + 0.12)); }) }; });
  await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.ringing')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /tap to charge/); assert.equal(s.gauges[0], '1 of 3');
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.ringing ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { room: g, bell } = window.bells, V = g.puck.position.clone(), at = (x, y, z) => g.toPage(V.set(x, y, z));
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 150 && 'too tall below', pause.right > innerWidth && 'pause off the screen', at(0.2, 4.25, -0.5).y < top.bottom && 'the bell is behind the bar', at(-1, 0, 0.2).y > low.top && 'his feet are behind the gauges', at(-1.1, 1, 0.2).x < 0 && 'he does not fit', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.ringing .clock')).display === 'none') === bell.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  for (let i = 0; i < 5; i++) { await tap(w * (0.2 + 0.15 * i), h * 0.5); await go('tick'); } s = await state(); assert.ok(s.power > 0.25, `power ${s.power}`); await shot('charge');
  for (let i = 0; i < 20 && (await state()).phase === 'charge'; i++) { await tap(w / 2, h * 0.7); await go('tick'); } s = await state(); assert.equal(s.phase, 'aim'); assert.match(s.hint, /in the green/);
  await tap(w / 2, h * 0.7); assert.equal((await state()).phase, 'aim'); // still tapping: no swing yet
  await go('green'); await shot('aim'); await tap(w / 2, h * 0.7); await frames(); assert.equal((await state()).phase, 'swing'); await go('top'); s = await state(); assert.ok(+s.count > 400 && +s.count < 500, `count ${s.count}`); await shot('top');
  await go('again'); s = await state(); assert.equal(s.gauges[0], '2 of 3'); const was = s.power; await page.keyboard.press('Space'); await frames(); assert.ok((await state()).power > was);
  await page.evaluate(() => { window.help = true; }); await go('fit'); await page.evaluate(() => { window.help = false; }); s = await state(); assert.match(s.hint, /Put a charge on/); await frames(); await shot('fit');
  let at = await spots(); await page.touch('touchStart', [at.barrel]); await page.touch('touchMove', [[at.barrel[0] + 20, at.barrel[1] + 60]]); await frames(); s = await state(); assert.ok(s.carried && !s.fitted); await shot('carry');
  await page.touch('touchEnd', []); await frames(); s = await state(); assert.ok(!s.carried && !s.fitted); // let go too early: back into the barrel
  await page.touch('touchStart', [at.barrel]); await page.touch('touchMove', [[at.barrel[0] - 40, at.barrel[1] - 30]]); await page.touch('touchMove', [at.head]); await page.touch('touchEnd', []); await frames(); assert.ok((await state()).fitted);
  await go('loaded'); await page.evaluate(() => { window.help = true; }); await go('rung'); await shot('rung'); await go('pack'); await page.evaluate(() => { window.help = false; }); 
  await page.waitForTimeout(100); s = await state(); assert.equal(s.gauges[1], s.hammer ? 'In' : 'Not yet'); const had = s.charges; at = await spots(); await shot('pack');
  assert.ok(at.slots.every(([x, y]) => x > 0 && x < w && y > 60 && y < h - 90), 'a place in the pod is off the screen');
  const row = at.slots.filter((_, i) => i % 2); await page.touch('touchStart', [row[0]]); for (const q of row.slice(1)) await page.touch('touchMove', [q]); await page.touch('touchEnd', []); await frames(); s = await state(); assert.ok(s.charges >= 5 && s.charges > had - 1, `slid in ${s.charges}`);
  await tap(...at.pod); await frames(); assert.ok((await state()).hammer); await tap(...at.barrel); await frames(); await page.evaluate(() => { window.help = true; }); await go('moment'); await shot('packed'); await go('done'); await go('told'); await page.waitForSelector('.ringing .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.ringing .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /of 500 by hand, 10 of 10 charges packed/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  bell ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m8. A shield and five sentries: a real thumb points him at the one that lights up, and turns him away too soon once.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('parry') && (!process.argv[3] || +process.argv[3] === w))) {
  const kind = w === 390 ? 'ballistic' : 'directional', page = await open(w, h), name = `${shots}parry-${w}x${h}`;
  await page.play(kind);
  // The test hands out the time, as with the bicycle. tests/parry.test.ts covers the clock.
  await page.waitForFunction(() => window.shields?.parry, null, { timeout: 60000 });
  await page.evaluate(`window.faceOne = ${faceOne}`);
  await page.evaluate(() => {
    const { parry } = window.shields, step = parry.step.bind(parry);
    let ticks = 0, until = null, from = 0, shots = 0;
    const when = { open: (p) => p.time > 1.4, moment: (p) => p.time > from + 0.3, warn: (p) => p.shots === shots && p.hot.length && p.time > p.volley.warnAt + 0.2, fire: (p) => p.hot.some((h) => h.firing) && p.time > p.hot[0].volley.fireAt + 0.45, held: (p) => p.shots > shots, lock: (p) => p.time > p.sheetAt + 2.2, bang: (p) => p.since > 0.35, sits: (p) => p.since > 1.6, carry: (p) => p.since > 4.1, told: (p) => p.since > 7.4, gone: (p) => p.over };
    parry.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(parry); n++, ticks--) { if (window.help) window.faceOne(parry); seen.push(...step()); } if (until?.(parry)) ticks = 0; return seen; };
    window.go = (what) => { from = parry.time; shots = parry.shots; until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { parry: p } = window.shields; return { facing: p.facing, hot: p.hot.map((h) => h.spot), stopped: p.stopped, shots: p.shots, hint: document.querySelector('.parrying .advice').textContent, gauges: [...document.querySelectorAll('.parrying .gauge i')].map((e) => e.textContent) }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` }), spot = (i) => page.evaluate((i) => { const q = window.shields.room.spotOnPage(i); return [q.x, q.y]; }, i);
  const tap = async (x, y) => { await page.touch('touchStart', [[x, y]]); await page.touch('touchEnd', []); await frames(); };
  await go('open'); await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.parrying')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /lights up/); assert.equal(s.gauges[0], '1 of 12');
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.parrying ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { room } = window.shields, at = [0, 1, 2, 3, 4].map((i) => room.spotOnPage(i));
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 150 && 'too tall below', pause.right > innerWidth && 'pause off the screen', at.some((q) => q.x < 20 || q.x > innerWidth - 20) && 'a sentry is off the side', at.some((q) => q.y < top.bottom + 10 || q.y > low.top - 20) && 'a sentry is behind the bars', at.some((q, i) => room.spotAt(q.x, q.y) !== i) && 'a tap on a sentry means another one', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // Next to all of them: nothing. On the one that lights up: he turns to it and stops the shot.
  const faced = s.facing; await tap(w / 2, (await spot(3))[1] + 60); assert.equal((await state()).facing, faced);
  await go('warn'); s = await state(); assert.match(s.hint, /Turn him!|Brace!/); await shot('warn'); await tap(...(await spot(s.hot[0]))); assert.equal((await state()).facing, s.hot[0]); await go('fire'); s = await state(); assert.match(s.hint, /Hold it/); await shot('fire'); await go('held'); s = await state(); assert.deepEqual([s.stopped, s.gauges[1]], [1, '1']);
  // A thumb that slides across the floor to the next one, and away again while it still fires.
  await go('warn'); s = await state(); await page.touch('touchStart', [[w / 2, (await spot(3))[1] + 60]]); await page.touch('touchMove', [await spot(s.hot[0])]); await frames(); assert.equal((await state()).facing, s.hot[0]); await go('fire'); await page.touch('touchMove', [await spot([2, 3, 0, 1][s.hot[0]])]); await page.touch('touchEnd', []); await go('moment'); s = await state(); assert.match(s.hint, /got past/); await shot('ow'); await go('held'); assert.equal((await state()).stopped, 1);
  await go('warn'); s = await state(); for (let i = 0; i < 5 && (await state()).facing !== s.hot[0]; i++) { await page.keyboard.press('ArrowRight'); await frames(); } assert.equal((await state()).facing, s.hot[0]); await go('held'); assert.equal((await state()).stopped, 2);
  await page.evaluate(() => { window.help = true; }); await go('lock'); s = await state(); assert.match(s.hint, /rocket/); await shot('lock'); await go('bang'); await shot('bang'); await go('sits'); await shot('sits'); await go('carry'); await shot('carry'); await go('told'); await page.waitForSelector('.parrying .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.parrying .verdict').innerText(); assert.match(verdict, /Stopped 11 of 12/);
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText(); assert.match(said, /11 of 12 stopped, hit by/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  parry ${w}x${h} ${kind}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m9. The windows of the hangar bay: a real thumb washes, runs the tank dry once, and lands beside the pod.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('wash') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}wash-${w}x${h}`;
  await page.play('hoverpack');
  // The test hands out the time, as with the bicycle. tests/wash.test.ts covers the clock.
  await page.waitForFunction(() => window.washing?.wash, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { wash } = window.washing, step = wash.step.bind(wash), low = 1.5;
    let ticks = 0, until = null, from = 0, tanking = false;
    const when = { open: (p) => p.time > 1.75, moment: (p) => p.time > from + 0.5, empty: (p) => p.fellAt !== null, sits: (p) => p.satAt !== null && p.time > p.satAt + 0.5, up: (p) => p.fellAt === null && p.satAt === null, full: (p) => p.fuel === 1, noses: (p) => p.visit && p.time > p.visit.at + 1.5, prints: (p) => p.visit?.printed, done: (p) => p.doneAt < Infinity, yell: (p) => p.time > p.doneAt + 1, wanted: (p) => p.time > p.doneAt + 1.7, there: (p) => p.since > 0.9, loose: (p) => p.since > 2.9, told: (p) => p.ended, gone: (p) => p.over };
    // Somebody who washes: along the nearest dirt, and down in time.
    const help = (p) => { if (!p.open) return p.aim(null); if (p.flying && p.fuel < 0.3) tanking = true; if (p.fuel >= 1) tanking = false; if (tanking || p.fellAt !== null || p.satAt !== null) return p.aim(null); let best = null, cost = 1e9; p.dirt.forEach((d, i) => { if (i % 3 || d + p.prints[i] < 0.12) return; const x = (i % 76 + 0.5) * 0.05 - 1.9, y = (Math.floor(i / 76) + 0.5) * 0.05 + 0.9, c = Math.abs(x - p.pad.x) + Math.abs(y - p.pad.y) * low; if (c < cost) { cost = c; best = { x, y }; } }); p.aim(best); };
    wash.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(wash); n++, ticks--) { if (window.help) help(wash); seen.push(...step()); } if (until?.(wash)) ticks = 0; return seen; };
    window.go = (what) => { from = wash.time; until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { wash: p } = window.washing; return { pad: { ...p.pad }, feet: p.feet, held: p.held, fuel: p.fuel, falls: p.falls, panes: p.panes, left: p.left(0), hint: document.querySelector('.washing .advice').textContent, gauge: document.querySelector('.washing .gauge i').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` }), at = (x, y) => page.evaluate(([x, y]) => { const q = window.washing.bay.toPage({ x, y: y - 0.55 }); return [q.x, q.y]; }, [x, y]); // where a finger has to be for the pad to go there
  await go('open'); await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.washing')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /Hold your finger/); assert.equal(s.gauge, '0');
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.washing ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { bay } = window.washing, a = bay.toPage({ x: -1.9, y: 5.55 }), b = bay.toPage({ x: 1.9, y: 0 });
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 150 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (a.x < 0 || b.x > innerWidth) && 'the window is off the side', (a.y < top.bottom || b.y > low.top) && 'the window is behind the bars', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // From the floor: back and forth over the lowest pane.
  await page.touch('touchStart', [await at(-1, 1.5)]); await frames(); await go('moment'); s = await state(); assert.ok(Math.abs(s.pad.x + 1) < 0.12 && Math.abs(s.pad.y - 1.5) < 0.12, `the pad is not over the finger: ${JSON.stringify(s.pad)}`); assert.equal(s.feet, 0); const had = s.left;
  for (const x of [-1.6, -0.3, -1.6]) { await page.touch('touchMove', [await at(x, 1.6)]); await frames(); await go('moment'); } s = await state(); assert.ok(s.left < had * 0.75, `nothing comes off: ${s.left} of ${had}`);
  // Up, and without the finger down again.
  await page.touch('touchMove', [await at(1, 4.2)]); await frames(); await go('moment'); await go('moment'); s = await state(); assert.ok(s.feet > 2, `not up there: ${s.feet}`); await shot('up'); await page.touch('touchEnd', []); await frames(); assert.equal((await state()).held, false); await go('moment'); await go('moment'); await go('moment'); await go('full'); s = await state(); assert.equal(s.feet, 0);
  await page.keyboard.down('ArrowUp'); await go('moment'); s = await state(); assert.ok(s.feet > 0.3, 'the arrow keys do not fly'); await page.keyboard.up('ArrowUp'); await go('moment'); await go('full');
  // And up there until the tank is empty.
  await page.touch('touchStart', [await at(0.6, 5)]); await frames(); await go('empty'); await go('sits'); s = await state(); assert.equal(s.falls, 1); assert.match(s.hint, /was empty/); await shot('sits'); await page.touch('touchEnd', []); await go('up');
  await page.evaluate(() => { window.help = true; }); await go('noses'); await shot('noses'); await go('prints'); await go('moment'); await shot('prints'); await go('done'); await page.evaluate(() => { window.help = false; }); await go('yell'); await shot('yell'); await go('wanted'); s = await state(); assert.match(s.hint, /Land on the ring/); await shot('wanted');
  await page.touch('touchStart', [await at(0.24, 1.5)]); await frames(); await go('there'); await page.touch('touchEnd', []); await shot('off'); await go('loose'); await shot('loose'); await go('told'); await page.waitForSelector('.washing .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.washing .verdict').innerText(); assert.match(verdict, /6 of 6 panes clean/);
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText(); assert.match(said, /6 of 6 panes clean, fell once/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  wash ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('pump') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}pump-${w}x${h}`;
  await page.play('cremator');
  // The test hands out the time, as with the bicycle. tests/pump.test.ts covers the clock.
  await page.waitForFunction(() => window.pumps?.pump, null, { timeout: 60000 });
  await page.evaluate(`window.fillOne = ${fillOne}`);
  await page.evaluate(() => {
    const { pump } = window.pumps, step = pump.step.bind(pump);
    let ticks = 0, until = null, from = 0;
    const when = { open: (p) => p.time > 2.4, tale: (p) => p.telling && p.time > 7, moment: (p) => p.time > from + 0.8, third: (p) => p.tanks[0].fuel > 0.3, other: (p) => p.tanks[1].fuel > 0.12, over: (p) => p.spills > 0 && p.time > p.tanks[1].overAt + 0.4, shut: (p) => p.shut(0) || p.shut(1), done: (p) => p.doneAt < Infinity, ash: (p) => p.here > 1.3, told: (p) => p.here > 4.4, gone: (p) => p.over };
    pump.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(pump); n++, ticks--) { if (window.help) window.fillOne(pump); seen.push(...step()); } if (until?.(pump)) ticks = 0; return seen; };
    window.go = (what) => { from = pump.time; until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { pump: p } = window.pumps; return { side: p.side, pressed: p.pressed, fuel: p.tanks.map((q) => q.fuel), chips: [...document.querySelectorAll('.pumping .count b')].map((e) => +e.textContent), spills: p.spills, puddle: p.puddle, floor: document.querySelectorAll('.pumping .gauge i')[1].textContent, his: document.querySelectorAll('.pumping .gauge i')[0].textContent, burnt: p.burnt, hint: document.querySelector('.pumping .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.pumping')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /Hold a tank/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.pumping ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { room: g, pump } = window.pumps, chips = [...document.querySelectorAll('.pumping .count')].map((e) => e.getBoundingClientRect());
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', g.toPage(-0.95, 1).x < 0 && 'the left tank does not fit', g.toPage(0.95, 1).x > innerWidth && 'the right tank does not fit', g.toPage(0, 2.7, -1.5).y < top.bottom && 'the general is behind the bar', chips.some((c) => c.bottom > low.top) && 'the numbers are behind the gauges', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.pumping .clock')).display === 'none') === pump.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // What he tells on his way stays clear of him and of the tanks.
  await go('tale'); await page.waitForFunction(() => /General Brasch/.test(document.querySelector('.console > .caption')?.textContent ?? ''), null, { timeout: 20000 });
  const said0 = await page.evaluate(() => { const c = document.querySelector('.console > .caption').getBoundingClientRect(), n = Math.max(...[...document.querySelectorAll('.pumping .count')].map((e) => e.getBoundingClientRect().bottom)), a = document.querySelector('.pumping .advice').getBoundingClientRect(); return { over: n - c.top, under: c.bottom - a.top }; });
  await shot('tale'); assert.ok(said0.over < 3 && said0.under < 3, `his story is in the way: ${JSON.stringify(said0)}`);
  await page.touch('touchStart', [[w * 0.3, h * 0.45]]); await go('third'); s = await state(); assert.ok(s.pressed); assert.equal(s.side, 0); assert.equal(s.chips[0], Math.floor(s.fuel[0] * 100)); assert.equal(s.fuel[1], 0); await shot('fill');
  await page.touch('touchMove', [[w * 0.72, h * 0.6]]); await go('other'); s = await state(); assert.equal(s.side, 1); assert.ok(s.pressed); // without lifting the finger
  await go('over'); s = await state(); assert.equal(s.spills, 1); assert.equal(s.floor, 'Wet'); assert.match(s.hint, /foamed over! Let go/); await shot('over');
  const before = s.fuel[1]; await go('moment'); await go('moment'); s = await state(); assert.equal(s.fuel[1], before); // shut until the finger is off it
  await page.touch('touchEnd', []); await frames(); s = await state(); assert.equal(s.pressed, false);
  await page.keyboard.down('ArrowLeft'); await frames(); s = await state(); assert.ok(s.pressed && s.side === 0); await page.keyboard.up('ArrowLeft'); await frames(); assert.equal((await state()).pressed, false);
  await page.evaluate(() => { window.help = true; }); await go('shut'); await shot('capped'); await go('done'); await go('moment'); await shot('salute'); await go('ash'); s = await state(); assert.equal(s.his, 'Here!'); await shot('ash'); await go('told'); await page.waitForSelector('.pumping .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.pumping .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /62 of 62 seconds of fire, foamed over/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  pump ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m5a. General Brasch and his cigar: a real finger leads the flame, too far first, and the keys do it too.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('cigar') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}cigar-${w}x${h}`;
  await page.play('flamesentry');
  // The test hands out the time, as with the bicycle. tests/cigar.test.ts covers the clock.
  await page.waitForFunction(() => window.cigars?.cigar, null, { timeout: 60000 });
  await page.evaluate(`window.lightOne = ${lightOne}`);
  await page.evaluate(() => {
    const { cigar } = window.cigars, step = cigar.step.bind(cigar);
    let ticks = 0, until = null, from = 0;
    const when = { open: (c) => c.open, moment: (c) => c.time > from + 0.3, singed: (c) => c.singes > 0 && c.time > c.singedAt + 0.4, warm: (c) => c.heat > 0.3, hand: (c) => c.round === 1 && c.heat > 0.3, draw: (c) => c.round === 2 && c.pull > 0.9, done: (c) => c.doneAt < Infinity, foam: (c) => c.called > 2.3, told: (c) => c.ended, gone: (c) => c.over };
    cigar.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(cigar); n++, ticks--) { if (window.help) window.lightOne(cigar); seen.push(...step()); } if (until?.(cigar)) ticks = 0; return seen; };
    window.go = (what) => { from = cigar.time; until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { cigar: c, room } = window.cigars; return { pressed: c.pressed, target: c.target, tip: room.toPage(c.target.x, c.target.y), end: room.toPage(c.end.x, c.end.y), head: room.toPage(c.head.x, c.head.y), heat: c.heat, singes: c.singes, round: c.round, gauges: [...document.querySelectorAll('.lighting .gauge i')].map((e) => e.textContent), hint: document.querySelector('.lighting .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.lighting')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /tip of the flame/); assert.deepEqual(s.gauges, ['0 of 3', 'Fine']);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.lighting ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { room: g, cigar } = window.cigars, ring = box('.light-ring'), end = g.toPage(cigar.end.x, cigar.end.y);
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', g.toPage(-0.5, 1).x < 0 && 'the sentry does not fit', g.toPage(0.75, 1.4).x > innerWidth && 'the general does not fit', g.toPage(0, 2.1).y < top.bottom && 'his hand goes behind the bar', g.toPage(0.11, 0.78).y > low.top && 'the cup is behind the gauges', Math.hypot(ring.x + ring.width / 2 - end.x, ring.y + ring.height / 2 - end.y) > 4 && 'the ring is not around the cigar', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.lighting .clock')).display === 'none') === cigar.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // On his head: that is too far. The tip is over the finger, so the finger goes under it.
  await page.touch('touchStart', [[s.head.x, s.head.y + 58]]); await frames(); let q = await state(); assert.ok(q.pressed); assert.ok(Math.hypot(q.tip.x - s.head.x, q.tip.y - s.head.y) < 3, 'the tip is not over the finger');
  await go('singed'); s = await state(); assert.equal(s.singes, 1); assert.equal(s.gauges[1], 'Medium'); assert.match(s.hint, /That was the general/); await shot('singed');
  await page.touch('touchMove', [[s.end.x, s.end.y + 58]]); await go('moment'); s = await state(); assert.ok(s.pressed); await page.touch('touchEnd', []); await frames(); assert.equal((await state()).pressed, false);
  await page.keyboard.down(' '); await page.keyboard.down('ArrowLeft'); await frames(); q = await state(); assert.ok(q.pressed); await go('moment'); assert.ok((await state()).target.x < q.target.x); await page.keyboard.up('ArrowLeft'); await page.keyboard.up(' '); await frames(); assert.equal((await state()).pressed, false);
  await page.evaluate(() => { window.help = true; }); await go('warm'); await shot('warm'); await go('hand'); s = await state(); assert.equal(s.gauges[0], '1 of 3'); await shot('hand'); await go('draw'); s = await state(); assert.match(s.hint, /Pull back/); await shot('draw'); await go('done'); await go('foam'); await shot('foam'); await go('told'); await page.waitForSelector('.lighting .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.lighting .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /3 of 3 lights, and he caught fire once/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  cigar ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m5b. The flag: a real finger holds the machine down, slides the cloth, and takes a pin out with a second finger.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('sew') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}sew-${w}x${h}`;
  await page.play('trueflag');
  // The test hands out the time, as with the bicycle. tests/sew.test.ts covers the clock.
  await page.waitForFunction(() => window.attic?.sew, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { sew } = window.attic, step = sew.step.bind(sew);
    let ticks = 0, until = null;
    const when = { open: (f) => f.time > 1.9, sewing: (f) => f.s > 0.12, more: (f) => f.stitches.length > 14, pin: (f) => f.nextPin && f.nextPin.at - f.s < 0.17, stars: (f) => f.seam === 1 && f.s > 0.5, laurels: (f) => f.seam === 2 && f.s > 0.75, turn: (f) => f.seam === 3 && f.s > 1, globe: (f) => f.seam === 3 && f.s > 1.9, raised: (f) => f.called > 3, up: (f) => f.time > f.salutedAt + 0.8, told: (f) => f.ended && f.time > f.salutedAt + 2.6, gone: (f) => f.over };
    sew.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(sew); n++, ticks--) { if (window.help) { sew.hold(true); sew.pull(sew.nextPin); sew.slide(sew.aim() * 0.16); } seen.push(...step()); } if (until?.(sew)) ticks = 0; return seen; };
    window.go = (what) => { until = when[what]; ticks = 1e9; }; window.ticks = (n) => { until = null; ticks = n; };
    window.still = () => ticks <= 0;
  });
  const settle = async () => { await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await settle(); };
  const state = () => page.evaluate(() => { const { sew: f, room } = window.attic, p = f.nextPin, q = p && room.spot(f, p); return { s: f.s, a: f.at.a, pressed: f.pressed, pin: q && [q.x, q.y], flat: q?.flat, out: f.pins.filter((e) => e.outAt < Infinity).length, needle: (({ x, y }) => [x, y])(room.toPage(0, 0.93, 0)), hint: document.querySelector('.sewing .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.sewing')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /Hold to sew/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.sewing ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { room: g, sew } = window.attic, needle = g.toPage(0, 0.93, 0), edge = g.toPage(0, 0.93, -0.45);
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', needle.y > low.top - 40 && 'the needle is behind the gauges', edge.y < top.bottom + 40 && 'too little of what comes', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.sewing .clock')).display === 'none') === sew.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  const x = w / 2, y = h * 0.8;
  await page.touch('touchStart', [[x, y]]); await go('sewing'); s = await state(); assert.ok(s.pressed); const then = s.a;
  await page.touch('touchMove', [[x + 22, y]]); await page.evaluate(() => window.ticks(20)); await settle(); s = await state(); assert.ok(Math.abs(s.a - then - 0.2) < 0.02, `the cloth turned ${(s.a - then).toFixed(2)} for 22 pixels of the finger`);
  await page.touch('touchMove', [[x, y]]); await go('more'); await shot('sewing');
  await go('pin'); s = await state(); assert.match(s.hint, /Tap the pin/); assert.ok(s.flat); await shot('pin');
  await page.touch('touchStart', [[x, y, 0], [...s.pin, 1]]); let now = await state(); assert.equal(now.out, s.out + 1, 'the second finger takes the pin out'); assert.ok(now.pressed, 'and the first one goes on sewing');
  await page.touch('touchEnd', []); assert.equal((await state()).pressed, false);
  // And the same with keys.
  await page.keyboard.down(' '); assert.ok((await state()).pressed, 'the space bar runs the machine'); await page.keyboard.up(' '); assert.equal((await state()).pressed, false);
  now = await state(); await page.keyboard.down('ArrowRight'); await page.evaluate(() => window.ticks(12)); await settle(); await page.keyboard.up('ArrowRight'); assert.ok((await state()).a - now.a > 0.1, 'the arrow turns the cloth');
  await page.evaluate(() => { window.help = true; }); await go('stars'); await shot('stars'); await go('laurels'); await shot('laurels'); await go('turn'); await shot('turn'); await go('globe'); await shot('globe'); await go('raised'); await shot('raised');
  const button = page.locator('.sewing .salute'), at = await button.boundingBox(); assert.ok(at.y + at.height <= h && at.height >= 50, 'the salute is a big button on the screen'); await page.evaluate(() => window.ticks(300)); await settle(); assert.equal(await button.count(), 1, 'the flag waits');
  await page.touch('touchStart', [[at.x + at.width / 2, at.y + at.height / 2]]); await page.touch('touchEnd', []); await page.waitForFunction(() => window.attic.sew.salutedAt < Infinity, null, { timeout: 60000 }); await go('up'); assert.equal(await button.count(), 0, 'one salute is enough'); await shot('salute');
  await go('told'); await page.waitForSelector('.sewing .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.sewing .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /4 of 4 pieces, \d+% straight/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  sew ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m7. Teaching the Spear and the W.A.S.P. what to lock onto: a real thumb drags the circle, taps outside it, marks a friend, takes that back, and marks the bots.
for (const [w, h, job] of ['wasp', 'spear'].flatMap((job) => [[390, 763, job], [320, 568, job]]).filter(([w, , job]) => run('seek') && (!process.argv[3] || +process.argv[3] === w) && (!process.argv[4] || process.argv[4] === job))) {
  const page = await open(w, h), name = `${shots}seek-${job}-${w}x${h}`;
  await page.play(job);
  // The test hands out the time, as with the bicycle. tests/seek.test.ts covers the clock.
  await page.waitForFunction(() => window.sim?.seek, null, { timeout: 60000 });
  await page.evaluate(`window.teachOne = ${teachOne}`);
  await page.evaluate(() => {
    const { seek } = window.sim, step = seek.step.bind(seek);
    let ticks = 0, until = null;
    const first = seek.groups[0], when = { open: (f) => f.time > 1.7, held: (f) => first.targets.some((q) => q.lockedAt !== null), third: (f) => f.lessons === 3, exam: (f) => f.exam && f.time > f.examAt + 2.4, told: (f) => f.ended && f.time > f.doneAt + 1.6, gone: (f) => f.over };
    seek.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(seek); n++, ticks--) { if (window.help) window.teachOne(seek); seen.push(...step()); } if (until?.(seek)) ticks = 0; return seen; };
    window.go = (what) => { until = typeof what === 'number' ? null : when[what]; ticks = typeof what === 'number' ? what : 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { seek: f, room } = window.sim, g = f.groups[0], at = (s) => { const p = room.toPage(s.az, s.el); return [p.x, p.y]; }; return { ring: at(f.ring), mid: at(f.around(g)), all: g.targets.map((q) => ({ at: at(f.spot(q)), friend: q.friend, tagged: q.taggedAt !== null, held: q.lockedAt !== null })), hint: document.querySelector('.seeking .advice').textContent, marks: [...document.querySelectorAll('.seeking .mark:not(.off)')].map((e) => e.getAttribute('class')), names: [...document.querySelectorAll('.seeking .mark.friend text')].map((e) => e.textContent) }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` }), tap = async ([x, y]) => { await page.touch('touchStart', [[x, y]]); await page.touch('touchEnd', []); };
  await go('open');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.seeking')).opacity === '1', null, { timeout: 60000 });
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.seeking ${q}`).getBoundingClientRect(), low = box('.bottom'), pause = box('.top button'), ring = box('.ring'), { seek } = window.sim;
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 130 && 'too tall below', pause.right > innerWidth && 'pause off the screen', ring.width > innerWidth * 0.96 && 'the circle is too wide', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.seeking .clock')).display === 'none') === seek.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  // The circle goes where the thumb goes, wherever that is on the screen.
  let s = await state(); const dx = Math.max(-40, Math.min(40, s.mid[0] - s.ring[0])), dy = s.mid[1] - s.ring[1]; await page.drag(w / 2, h * 0.72, dx, dy, 12); await go(1);
  let n = await state(); assert.ok(Math.hypot(n.ring[0] - s.ring[0] - dx, n.ring[1] - s.ring[1] - dy) < 14, `dragged ${dx}, ${dy}, and it went from ${s.ring} to ${n.ring}`); assert.ok(n.all.every((q) => !q.tagged), 'dragging put a triangle on somebody');
  // The rest of the way with a tap, which only calls the circle when it lands outside of it.
  await page.evaluate(() => { const { seek: f } = window.sim; for (let i = 0; i < 30; i++) { const m = f.around(f.groups[0]); f.drag((m.az - f.ring.az) * 0.3, (m.el - f.ring.el) * 0.3); } }); await go(1); s = await state();
  assert.match(s.hint, /Tap only the bots/);
  await tap(s.all.find((q) => q.friend).at); await go(1); s = await state(); assert.deepEqual(s.all.map((q) => q.tagged), s.all.map((q) => q.friend), 'the triangle belongs on the friend'); assert.match(s.hint, /That is .+! Tap again to undo/); assert.equal(s.names.length, 1); assert.ok(s.names[0].length > 2); await shot('friend');
  await tap(s.all.find((q) => q.friend).at); await go(1); s = await state(); assert.ok(s.all.every((q) => !q.tagged)); assert.deepEqual(s.marks, []);
  for (const i of s.all.keys()) if (!s.all[i].friend) { await tap((await state()).all[i].at); await go(1); }
  s = await state(); assert.deepEqual(s.all.map((q) => q.tagged), s.all.map((q) => !q.friend), 'a tap on each bot marks it'); await go('held'); s = await state(); assert.ok(s.marks.some((c) => /held/.test(c))); await shot('locked');
  await page.evaluate(() => { window.help = true; }); await go('third'); await shot('third'); await go('exam'); await shot('exam'); await go('told'); await page.waitForSelector('.seeking .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.seeking .verdict').innerText(); assert.match(verdict, /Fully trained/);
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /(\d+) of \1 bots, no friends/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  seek ${job} ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m6. The belts of the grenade launcher and the Maxigun: real thumbs fill links, two at a time, take one out by mistake, take out a banana and a grenade without a top, and let a hole go by.
for (const [w, h, job] of ['beltlauncher', 'maxigun'].flatMap((job) => [[390, 763, job], [320, 568, job]]).filter(([w, , job]) => run('feed') && (!process.argv[3] || +process.argv[3] === w) && (!process.argv[4] || process.argv[4] === job))) {
  const gun = job === 'maxigun', page = await open(w, h), name = `${shots}${gun ? 'maxigun' : 'feed'}-${w}x${h}`;
  await page.play(job);
  // The test hands out the time here too. tests/feed.test.ts covers the clock.
  await page.waitForFunction(() => window.belt?.feed, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { feed } = window.belt, step = feed.step.bind(feed), wants = (f) => (f.next >= 0 && f.at(f.next) > 1.2 ? f.next : -1);
    let ticks = 0, until = null;
    const when = { up: (f) => f.time > 2.2, soon: (f) => f.time > window.since + 0.6, junk: (f) => f.links.some((l, i) => l.holds === 'junk' && f.at(i) > 1.8 && f.at(i) < f.mouth - 3), dud: (f) => f.links.some((l, i) => l.holds === 'dud' && f.at(i) > 1.8 && f.at(i) < f.mouth - 3), hole: (f) => f.gaps > 0, fast: (f) => f.gear === 2 && f.moved > 47, called: (f) => f.called > 1.2, told: (f) => f.ended && f.time > f.doneAt + 4.7, gone: (f) => f.over };
    feed.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(feed); n++, ticks--) { if (window.help && wants(feed) >= 0 && feed.links[wants(feed)].holds !== window.help) feed.tap(wants(feed)); seen.push(...step()); } if (until?.(feed)) ticks = 0; return seen; };
    window.go = (what) => { window.since = feed.time; until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { feed: f, depot } = window.belt; return { grenades: f.loaded, gaps: f.gaps, bad: f.bad * f.each, knocked: f.knocked, filled: f.filled, shown: [...document.querySelectorAll('.feeding .gauge i')].map((e) => +e.textContent.replace(',', '')), hint: document.querySelector('.feeding .advice').textContent, links: f.links.map((l, i) => ({ i, holds: l.holds, at: f.at(i), ...depot.spot(f, i) })).filter((l) => l.at > 0.5 && l.at < f.mouth - 0.9) }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  const link = async (i) => (await state()).links.find((l) => l.i === i);
  const tap = async (...on) => { await page.touch('touchStart', on.map((p, i) => [p.x, p.y, i])); await page.touch('touchEnd', []); await frames(); };
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.feeding')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, gun ? /Tap the gaps/ : /Tap the empty links/);
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.feeding ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), { depot: g, feed } = window.belt, spots = Array.from({ length: 20 }, (_, k) => 1.5 + k / 2).filter((s) => s <= feed.mouth).map((s) => g.spot(feed, 0, s - feed.at(0)));
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', spots.some((p) => p.x < 14 || p.x > innerWidth - 4) && 'the belt does not fit', spots.some((p) => p.y < top.bottom || p.y > low.top) && 'the belt is behind something', Math.hypot(spots[0].x - spots[2].x, spots[0].y - spots[2].y) < (feed.belt === 'maxigun' ? 28 : 36) && `the links are too small for a thumb: ${Math.hypot(spots[0].x - spots[2].x, spots[0].y - spots[2].y).toFixed(1)}`, document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.feeding .clock')).display === 'none') === feed.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []); await shot('start');
  const empty = s.links.filter((l) => !l.holds); assert.ok(empty.length >= 2);
  await tap(empty[0], { ...empty[1], x: empty[1].x + 9, y: empty[1].y + 7 }); s = await state(); assert.equal(s.filled, 2, 'two thumbs at once fill two links'); assert.equal(s.links.find((l) => l.i === empty[0].i).holds, 'good');
  await go('soon'); s = await state(); await shot('filled'); await tap(s.links.find((l) => l.i === empty[0].i)); s = await state(); assert.equal(s.knocked, 1); assert.match(s.hint, gun ? /Those were fine/ : /That one was fine/);
  await tap(gun ? { x: w * 0.2, y: h * 0.4 } : { x: w / 2, y: h * 0.7 }); assert.equal((await state()).knocked, 1, 'a tap next to the belt does nothing');
  await page.evaluate(() => { window.help = 'junk'; }); await go('junk'); s = await state(); const odd = s.links.find((l) => l.holds === 'junk'); await shot('junk');
  assert.match(s.hint, /Tap it out/); await tap(odd); assert.equal((await link(odd.i)).holds, null, 'one tap takes it out'); await shot('out'); await tap(odd); assert.equal((await link(odd.i)).holds, 'good');
  await page.evaluate(() => { window.help = 'dud'; }); await go('dud'); s = await state(); const topless = s.links.find((l) => l.holds === 'dud'); await shot('dud'); await tap(topless); assert.equal((await link(topless.i)).holds, null, 'one tap takes it out'); await tap(topless); assert.equal((await link(topless.i)).holds, 'good'); assert.equal((await state()).knocked, 1);
  await page.evaluate(() => { window.help = false; }); await go('hole'); s = await state(); assert.equal(s.gaps, 1); assert.deepEqual(s.shown, [s.grenades, s.bad]); assert.match(s.hint, /A hole went in/); await shot('hole');
  await page.evaluate(() => { window.help = 'all'; }); await go('fast'); await shot('fast'); await go('called'); await shot('lid'); await go('told'); await page.waitForSelector('.feeding .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.feeding .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, gun ? /9[89]\d of 1,000 rounds, \d+ gaps?/ : /11\d of 120 grenades, \d+ holes?/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  ${job} ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// The Laser Cannon and the Laser Sentry: crystals that a tap or a finger turns, until the light goes into the barrel.
for (const [w, h, job] of ['lasercannon', 'lasersentry'].flatMap((job) => [[390, 763, job], [320, 568, job]]).filter(([w, , job]) => run('prism') && (!process.argv[3] || +process.argv[3] === w) && (!process.argv[4] || process.argv[4] === job))) {
  const page = await open(w, h), name = `${shots}${job}-${w}x${h}`, sentry = job === 'lasersentry';
  await page.play(job);
  await page.waitForFunction(() => window.lightbench?.prism, null, { timeout: 60000 }); // the test hands out the time here too
  await page.evaluate(() => {
    const { prism } = window.lightbench, step = prism.step.bind(prism);
    let ticks = 0, until = null;
    const when = { up: (p) => p.open && p.time > 3.1, still: (p) => p.still && p.time > window.since + 0.3, fire: (p) => p.since > 0.9, next: (p) => p.open && p.round > window.from, called: (p) => p.called > (p.what === 'lasersentry' ? 3.4 : 2), told: (p) => p.ended, gone: (p) => p.over };
    prism.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(prism); n++, ticks--) seen.push(...step()); if (until?.(prism)) ticks = 0; return seen; };
    window.go = (what) => { window.since = prism.time; window.from = prism.round; until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { prism: p, room } = window.lightbench; return { crystals: p.crystals.map((c) => ({ turn: c.turn, ...room.toPage(c) })), way: p.layout.way, turns: p.turns, aligned: p.aligned, round: p.round, phase: p.phase, hint: document.querySelector('.aligning .advice').textContent, far: +document.querySelector('.aligning .gauge i').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  const tap = async (x, y) => { await page.touch('touchStart', [[x, y]]); await page.touch('touchMove', [[x + 4, y + 3]]); await page.touch('touchEnd', []); await frames(); };
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.aligning')).opacity === '1', null, { timeout: 60000 }); await frames();
  let s = await state(); assert.match(s.hint, /Tap a crystal/); assert.equal(s.far, 50); await shot('start');
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.aligning ${q}`).getBoundingClientRect(), low = box('.bottom'), hint = box('.advice'), top = box('.top'), pause = box('.top button'), { room } = window.lightbench, a = room.toPage({ x: 0, y: 0 }), b = room.toPage({ x: 1, y: 0 }), c = room.toPage({ x: 4, y: 5 }), up = room.toPage({ x: 0, y: 1 });
    return [low.bottom > innerHeight && 'gauges off the screen', pause.right > innerWidth && 'pause off the screen', hint.top < top.bottom - 1 && 'the words are behind the bar', hint.left < 0 && 'the words do not fit', c.y - 20 < hint.bottom && 'crystals behind the words', a.y + 20 > low.top && 'crystals behind the gauges', (a.x < 20 || c.x > innerWidth - 20) && 'crystals off the side', (b.x - a.x < 36 || a.y - up.y < 32) && `too close for a thumb: ${(b.x - a.x).toFixed()} by ${(a.y - up.y).toFixed()}`].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  // A tap turns only the one that is under it, and one beside them all turns nothing.
  await tap(w - 4, h - 90); assert.equal((await state()).turns, 0, 'the bench is no crystal');
  await tap(s.crystals[0].x, s.crystals[0].y); let q = await state(); assert.equal(q.turns, 1); assert.deepEqual(q.crystals.map((c, i) => c.turn - s.crystals[i].turn), s.crystals.map((_, i) => (i ? 0 : -1)), 'one quarter to the right'); await go('still');
  // A finger that goes around one takes it along.
  s = await state(); const last = s.crystals.length - 1, { x, y } = s.crystals[last], at = (a) => [x + 32 * Math.cos(a), y - 32 * Math.sin(a)];
  const near = s.crystals.some((c, i) => i !== last && Math.hypot(c.x - x, c.y - y) < 60), start = near ? 16 : 18, spot = (a) => [x + start * Math.cos(a), y - start * Math.sin(a)];
  await page.touch('touchStart', [spot(0)]); for (let k = 1; k <= 12; k++) await page.touch('touchMove', [k < 3 ? spot((k / 12) * 1.8) : at((k / 12) * 1.9)]); await shot('twist'); await page.touch('touchEnd', []); await frames(); q = await state(); assert.equal(q.crystals[last].turn - s.crystals[last].turn, 1, 'a quarter to the left'); await go('still');
  // And by keyboard: an arrow picks one, the space bar turns it, with Shift the other way.
  const before = (await state()).turns, picked = () => page.evaluate(() => window.lightbench.prism.picked); await page.keyboard.press('ArrowUp'); assert.notEqual(await picked(), null); await page.keyboard.press(' '); assert.equal((await state()).turns, before + 1); await go('still'); await page.keyboard.press('Shift+ '); await go('still'); assert.equal((await state()).turns, before + 2); await shot('picked');
  // The way through, by touch.
  for (let round = 0; round < 3; round++) {
    s = await state(); assert.equal(s.round, round); assert.equal(s.far, [50, 100, 200][round]);
    for (const { crystal, turn } of s.way) for (let n = 0; n < 4; n++) { q = await state(); if (q.phase !== 'turn' || (((q.crystals[crystal].turn - turn) % 4) + 4) % 4 === 0) break; await tap(q.crystals[crystal].x, q.crystals[crystal].y); await go('still'); }
    await go('fire'); s = await state(); assert.equal(s.aligned, round + 1); assert.match(s.hint, /arrow/); await shot(`fire${round + 1}`); if (round < 2) { await go('next'); if (sentry) assert.match((await state()).hint, /barrel has moved/); }
  }
  await go('called'); await shot('away'); await go('told'); await page.waitForSelector('.aligning .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.aligning .verdict').innerText(); await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 }); const said = await page.locator('.last-run').innerText();
  assert.match(said, /3 of 3 straight, \d+ turns/); assert.deepEqual(page.errors, []);
  console.log(`ok  ${job} ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m7. The long range: real thumbs aim, fire, see the hole, turn both wheels until the cross is on it, and aim again. The Apex is wound up first, with a circle around the button.
for (const [w, h, job] of ['antimateriel', 'apex'].flatMap((job) => [[390, 763, job], [320, 568, job]]).filter(([w, , job]) => run('zero') && (!process.argv[3] || +process.argv[3] === w) && (!process.argv[4] || process.argv[4] === job))) {
  const apex = job === 'apex', page = await open(w, h), name = `${shots}${job}-${w}x${h}`;
  await page.play(job);
  // The test hands out the time here too. tests/zero.test.ts covers the clock.
  await page.waitForFunction(() => window.tunnel?.zero, null, { timeout: 60000 });
  await page.evaluate(`window.dial = ${dialOne}`);
  await page.evaluate(() => {
    const { zero } = window.tunnel, step = zero.step.bind(zero);
    let ticks = 0, until = null;
    const when = { up: (z) => z.time > 2.7, nag: (z) => z.time > z.nagged + 0.19, dark: (z) => z.time > z.nagged + 0.39, soon: (z) => z.time > window.since + 0.5, fly: (z) => z.last && z.time > z.last.at + 0.08, there: (z) => z.last?.landed && z.time > z.last.lands + 0.05, hit: (z) => z.last?.landed && z.time > z.last.lands + 0.6, long: (z) => z.time > window.since + 1.4, next: (z) => z.phase === 'aim' && z.station > window.from, last: (z) => z.station === 2 && z.hole && z.time > z.last.lands + 0.3, told: (z) => z.ended && z.time > z.doneAt + 3.4, called: (z) => z.called > 1.6, gone: (z) => z.over };
    zero.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 60 && !until?.(zero); n++, ticks--) { if (window.help) window.dial(zero); seen.push(...step()); } if (until?.(zero)) ticks = 0; return seen; };
    window.go = (what) => { window.since = zero.time; window.from = zero.station; until = when[what]; ticks = 1e9; };
    window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { zero: z, room } = window.tunnel; return { mark: z.mark, cross: z.cross, hole: z.hole && { x: z.hole.x, y: z.hole.y }, wrong: z.wrong, dialed: z.dialed, shots: z.shots.length, cocked: z.cocked, ready: z.ready, station: z.station, ...room.panel, page: { x: room.panel.x, y: room.panel.y }, hint: document.querySelector('.zeroing .advice').textContent, far: +document.querySelector('.zeroing .gauge i').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  const drag = async (x, y, dx, dy) => { await page.touch('touchStart', [[x, y]]); for (let k = 1; k <= 4; k++) await page.touch('touchMove', [[x + (dx * k) / 4, y + (dy * k) / 4]]); await page.touch('touchEnd', []); await frames(); };
  const press = async () => { const s = await state(); await page.touch('touchStart', [[s.x, s.wheels]]); await page.touch('touchEnd', []); await frames(); };
  const wind = async () => { const s = await state(), at = (k) => [s.x + 34 * Math.sin(k * 0.7), s.wheels - 34 * Math.cos(k * 0.7)]; await page.touch('touchStart', [at(0)]); for (let k = 1; k < 30; k++) await page.touch('touchMove', [at(k)]); await page.touch('touchEnd', []); await frames(); assert.ok((await state()).cocked, 'circling the button winds it up'); };
  const aim = async (x = 0, y = 0) => { for (let k = 0; k < 3; k++) { const s = await state(); if (Math.hypot(s.mark.x - x, s.mark.y - y) < 0.6) break; await drag(s.x, s.y, (x - s.mark.x) * s.click, (s.mark.y - y) * s.click); } };
  await go('up');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.zeroing')).opacity === '1', null, { timeout: 60000 }); await frames();
  let q0, s = await state(); assert.match(s.hint, apex ? /Wind it up/ : /Drag to aim|Fire/); assert.equal(s.far, 50); await shot('start');
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.zeroing ${q}`).getBoundingClientRect(), low = box('.bottom'), hint = box('.advice'), top = box('.top'), pause = box('.top button'), { x, y, r, wheels, middle } = window.tunnel.room.panel;
    return [low.bottom > innerHeight && 'gauges off the screen', pause.right > innerWidth && 'pause off the screen', hint.top < top.bottom - 1 && 'the words are behind the bar', hint.left < 0 && 'the words do not fit', y - r < hint.bottom && 'the glass is behind the words', x - r < 0 && 'the glass does not fit', wheels - middle < y + r && 'the button is on the glass', wheels + middle > low.top && 'the button is behind the gauges', middle < 34 && `the button is too small for a thumb: ${middle.toFixed(1)}`, r < 105 && `the glass is small: ${r.toFixed(0)}`, document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  if (apex) { // a tap with a wobble in it: nothing fires, and the handle flashes until somebody winds it
    const flash = () => page.evaluate(() => window.tunnel.room.remind.value);
    assert.equal(await flash(), 0); s = await state(); await page.touch('touchStart', [[s.x, s.wheels]]); await page.touch('touchMove', [[s.x + 5, s.wheels + 4]]); await page.touch('touchEnd', []); await frames(); assert.equal((await state()).shots, 0, 'it does not fire before it is wound up');
    await go('nag'); assert.ok(await flash() > 1, 'the handle flashes'); await shot('flash'); await go('dark'); assert.ok(await flash() < 0.1, 'and goes dark in between'); await shot('dark'); await wind(); assert.equal(await flash(), 0, 'winding ends it');
  }
  await aim(); s = await state(); assert.match(s.hint, /Fire/); await press(); assert.equal((await state()).shots, 1); await go('fly'); assert.ok(await page.evaluate(() => window.tunnel.room.tracer.visible), 'they see it fly'); await shot('fly'); await go('there'); assert.ok(await page.evaluate(() => window.tunnel.room.mark.visible || window.tunnel.zero.hole.struck === 'gone'), 'a mark shows where it went'); await shot('there'); await go('hit'); s = await state(); assert.equal(s.dialed, 0); assert.ok(s.hole); assert.match(s.hint, /off/); assert.equal(await page.evaluate(() => window.tunnel.room.mark.visible), false, 'the mark does not stay'); await shot('off');
  if (!apex) { await go('long'); q0 = await state(); assert.match(q0.hint, /where it hit/); await shot('vanished'); } // the rest is from memory
  // One wheel for up and down, the other one for left and right, and neither does the other's work.
  await drag(s.x - s.middle - 34, s.wheels, 0, (s.mark.y - s.hole.y) * s.click); let q = await state(); assert.equal(q.cross.x, s.cross.x); assert.ok(Math.abs(q.mark.y - s.hole.y) <= 0.8, 'the left wheel'); await shot('wheel');
  const short = apex ? 0 : 2 * Math.sign(s.hole.x - s.mark.x); // the Anti-Materiel Rifle is left two clicks out: with the cross on the red, that is a hit and not luck
  await drag(s.x + s.middle + 34, s.wheels, (s.hole.x - s.mark.x - short) * s.click, 0); q = await state(); assert.ok(Math.abs(q.wrong - Math.abs(short)) < 1, `the scope is dialed in: ${q.wrong}`); assert.match(q.hint, /Now aim|Wind|When it fits/); await shot('dialed');
  if (apex) await wind(); await go('soon'); await aim(-short / 2); await go('soon'); await aim(-short / 2); await press(); await go('hit'); s = await state(); assert.equal(s.dialed, 1, 'the second one is a hit'); await shot('hit'); await go('next'); await shot('far');
  s = await state(); assert.equal(s.far, 100);
  await page.evaluate(() => { window.help = true; }); await go('last'); await shot('last'); await go('called'); await shot('away'); await go('told'); await page.waitForSelector('.zeroing .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.zeroing .verdict').innerText();
  await page.evaluate(() => window.go('gone'));
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /3 of 3 distances, \d+ rounds/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  ${job} ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3m7. Belts for the machine guns: a real finger folds one in from wall to wall, stops at a twist and flicks it out, cuts at the mark, cuts one too long, and taps the last one off.
for (const [w, h, job] of [[390, 763, 'machinegun'], [320, 568, 'machinegun'], [390, 763, 'stalwart'], [320, 568, 'heavygun']].filter(([w, , job]) => run('stow') && (!process.argv[3] || +process.argv[3] === w) && (!process.argv[4] || process.argv[4] === job))) {
  const page = await open(w, h), name = `${shots}stow-${job}-${w}x${h}`;
  await page.play(job);
  // The test hands out the time here too. tests/stow.test.ts covers the clock.
  await page.waitForFunction(() => window.strip?.stow, null, { timeout: 60000 });
  await page.evaluate(() => { const { stow } = window.strip, step = stow.step.bind(stow); window.ticks = 0; stow.step = () => { const seen = []; for (let n = 0; window.ticks > 0 && n < 40; n++, window.ticks--) { window.each?.(stow); if (!stow.over) seen.push(...step()); } return seen; }; });
  const go = async (n) => { await page.evaluate((k) => { window.ticks = k; }, n); await page.waitForFunction(() => window.ticks <= 0, null, { timeout: 90000 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  const state = () => page.evaluate(() => { const { stow: s, bench } = window.strip, b = bench(); return { phase: s.phase, way: s.way, x: s.x, layer: s.layer, can: s.can, turns: s.turns, open: s.open, tight: s.tight, laid: s.laid, half: b.half, cuts: s.cans.map((c) => c.cut?.off ?? null), mark: b.spot(s.mark - 0.5), over: b.spot(s.mark + 4.5), hint: document.querySelector('.stowing .advice').textContent, shown: [...document.querySelectorAll('.stowing .gauge i')].map((e) => +e.textContent), loaded: s.loaded }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  const at = { x: w / 2, y: h * 0.62 }, to = async (x, y) => { at.x = x; at.y = y; await page.touch('touchMove', [[x, y]]); };
  const swipe = async (p) => { await page.touch('touchStart', [[p.x - 60, p.y + 4]]); for (let i = 1; i <= 4; i++) await page.touch('touchMove', [[p.x - 60 + 30 * i, p.y + 4 - 2 * i]]); await page.touch('touchEnd', []); };
  await go(110); await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.stowing')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.ok(s.open); assert.match(s.hint, /Swipe left and right/); await shot('start');
  const bad = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.stowing ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), pause = box('.top button'), b = window.strip.bench(), can = [b.toPage(-0.98, 0, 0.55), b.toPage(0.98, 0, 0.55)], reel = b.toPage(0.5, 5.1, 0);
    return [low.bottom > innerHeight && 'gauges off the screen', low.height > 110 && 'too tall below', pause.right > innerWidth && 'pause off the screen', (can[0].x < 2 || can[1].x > innerWidth - 2) && 'the can does not fit', can[0].y > low.top + 2 && 'the can is behind the gauges', reel.y < top.bottom && 'the reel is behind the clock', can[1].x - can[0].x < innerWidth * 0.4 && 'the can is small', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways', (getComputedStyle(document.querySelector('.bench.stowing .clock')).display === 'none') === window.strip.stow.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  // One finger that stays on the glass, from side to side.
  at.x = w / 2 - s.half * 0.9; await page.touch('touchStart', [[at.x, at.y]]);
  let twists = 0, pulled = false, seen = false;
  for (let i = 0; i < 60; i++) {
    s = await state(); if (s.can || s.phase === 'cut') break;
    if (s.phase === 'twist') {
      assert.match(s.hint, /Flick up and down/);
      if (!twists) { await shot('twist'); const { laid } = s; await to(at.x + s.way * 20, at.y); await go(6); assert.equal((await state()).laid, laid, 'nothing goes in while it is twisted'); }
      twists++; for (let k = 0; k < 12 && (await state()).phase === 'twist'; k++) { await to(at.x, h * 0.62 + (k % 2 ? 34 : -34)); await go(5); if (!pulled && k === 1) { pulled = true; await shot('flick'); } }
      assert.equal((await state()).phase, 'fold', 'flicking did not get the twist out'); continue;
    }
    await to(w / 2 + s.way * s.half * 0.9, at.y); await go(18); if (s.layer === 3 && !seen) { seen = true; await shot('fold'); }
  }
  assert.equal(s.phase, 'cut', 'the can never got full'); assert.ok(twists >= 1);
  await go(8); await to(w * 0.1, s.mark.y); await to(w * 0.9, s.mark.y); await go(2); assert.equal((await state()).phase, 'cut', 'a finger that was still folding cuts nothing'); await page.touch('touchEnd', []);
  await go(20); s = await state(); assert.match(s.hint, /Swipe the yellow link/); await shot('full');
  await swipe(s.mark); await go(8); s = await state(); assert.equal(s.cuts[0], 0, 'a swipe through the mark is a clean cut'); assert.match(s.hint, /Clean cut/); await shot('cut'); await go(24); await shot('lid'); await go(24); await shot('next'); await go(40);
  const auto = () => page.evaluate(() => { window.each = (s) => { if (s.phase === 'fold') s.drag(s.way * 0.3, 0); else if (s.phase === 'twist') s.press(!(s.turns % 2)); }; });
  const full = async (can) => { for (let i = 0; i < 90 && !(s.can === can && s.phase === 'cut'); i++) { await go(20); s = await state(); } await go(20); s = await state(); };
  await auto(); await full(1); await swipe(s.over); await go(8); s = await state(); assert.ok(s.cuts[1] >= 3 && s.cuts[1] <= 7, `cut ${s.cuts[1]} too long`); assert.match(s.hint, /links too long/); await go(42); await shot('long');
  await full(2); await page.touch('touchStart', [[s.mark.x + 6, s.mark.y - 3]]); await page.touch('touchEnd', []); await go(4); s = await state(); assert.equal(s.cuts[2], 0, 'a tap on the mark cuts as well'); assert.deepEqual(s.shown, [3, s.loaded]);
  await go(200); await shot('rack'); await go(110); await page.waitForSelector('.stowing .verdict', { timeout: 60000 }); await shot('end');
  const verdict = await page.locator('.stowing .verdict').innerText(); assert.match(verdict, /would not shut/);
  await page.evaluate(() => { window.ticks = 1e6; });
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText(); assert.match(said, /3 of 3 cans, \d+ of \d+ rounds, 1 cut wrong/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  stow ${job} ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}
// 3n. The smoke desk: a real thumb rubs off the cobwebs and the dust, takes a wrong one down, puts it back, shakes one, and fires the smoke.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('stash') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}stash-${w}x${h}`;
  await page.play('orbitalsmoke');
  await page.waitForFunction(() => window.smokedesk?.stash, null, { timeout: 60000 });
  // Pages are slow to draw here, so the smoke desk waits for the thumb: its clock only runs on while the test waits or rubs.
  await page.evaluate(() => { const { stash } = window.smokedesk, step = stash.step.bind(stash); window.ticks = 0; stash.step = () => (window.ticks > 0 ? (window.ticks--, step()) : []); });
  const give = (n) => page.evaluate((k) => { window.ticks = Math.max(window.ticks, k); }, n);
  const see = () => page.evaluate(() => { const { stash: s, room } = window.smokedesk, web = s?.webs.find((q) => q.goneAt === null); return s && { phase: s.phase, time: s.time, held: s.held && { filling: s.held.filling, read: s.held.read, clean: s.held.clean, worn: s.held.worn, shaken: s.held.shaken }, settled: s.settled, webs: s.webs.filter((q) => q.goneAt === null).length, went: s.went.length, web: web && room.chestPage(web.x, web.y), hint: document.querySelector('.smokedesk .advice')?.textContent ?? '', shells: s.shells.filter((q) => q.is === 'shelf').map((q) => ({ id: q.id, fresh: q.filling === null, ...room.shellPage(q) })), label: [[-0.55, 0.2], [0.55, 0.2], [0.55, 0], [-0.55, 0], [-0.55, -0.2], [0.55, -0.2]].map(([u, v]) => room.labelPage(u, v)) }; });
  const until = async (f, what) => { const end = Date.now() + 90000; for (;;) { const s = await see(); if (f(s)) return s; await give(20); assert.ok(Date.now() < end, `waited too long for ${what}: ${page.errors.join(" | ")} ${JSON.stringify(s)}`); await wait(120); } };
  /** One thumb, along these points. */
  const rub = async (points) => { await give(12); await page.touch('touchStart', [[points[0].x, points[0].y, 0]]); for (let i = 1; i < points.length; i++) for (let k = 1; k <= 4; k++) await page.touch('touchMove', [[points[i - 1].x + (points[i].x - points[i - 1].x) * k / 4, points[i - 1].y + (points[i].y - points[i - 1].y) * k / 4, 0]]); await page.touch('touchEnd', []); };
  const tap = async (p) => { await page.touch('touchStart', [[p.x, p.y, 0]]); await page.touch('touchEnd', []); };
  const button = async (words) => { const b = await page.getByRole('button', { name: words, exact: true }).boundingBox(); await tap({ x: b.x + b.width / 2, y: b.y + b.height / 2 }); };
  await until((s) => s.time > 1.2, 'the room');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.smokedesk')).opacity === '1', null, { timeout: 60000 });
  await wait(900); await page.screenshot({ path: `${name}.png` });
  const bad = await page.evaluate(() => {
    const box = (s) => document.querySelector(`.bench.smokedesk ${s}`).getBoundingClientRect(), low = box('.bottom'), keys = [...document.querySelectorAll('.smokedesk .choose button')].map((b) => b.getBoundingClientRect()), pause = box('.top button');
    return [low.bottom > innerHeight && 'buttons off the screen', keys.some((k) => k.width < 80 || k.height < 48 || k.right > innerWidth) && 'buttons too small', pause.right > innerWidth && 'pause off the screen', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways',
      (getComputedStyle(document.querySelector('.bench.smokedesk .clock')).display === 'none') === window.smokedesk.stash.timed && 'clock is wrong for this level'].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  for (let i = 0, s; i < 30 && (s = await see()).webs; i++) { const { x, y } = s.web, r = w * 0.13; await rub([{ x: x - r, y }, { x: x + r, y }, { x: x - r, y: y + 9 }, { x: x + r, y: y - 9 }]); if (i === 2) await page.screenshot({ path: `${name}-webs.png` }); }
  await until((s) => s.phase !== 'wake', 'him to wake up'); await give(60); await wait(1500); await page.screenshot({ path: `${name}-awake.png` });
  await until((s) => s.phase === 'hunt', 'the shelves');
  const done = {};
  for (let turn = 0; turn < 16; turn++) {
    const s = await until((q) => q.phase === 'hunt' || q.phase === 'ready', 'the next turn');
    if (s.phase === 'ready') break;
    const next = s.shells.find((q) => q.fresh) ?? s.shells[0];
    for (const q of s.shells) assert.ok(q.x > 10 && q.x < w - 10 && q.w > 44 && q.h > 44, `a shell is hard to hit: ${JSON.stringify(q)}`);
    await tap(next);
    await until((q) => q.settled, 'the shell in the tray');
    if (!done.took) { done.took = true; await wait(900); await page.screenshot({ path: `${name}-dusty.png` }); }
    for (let i = 0; i < 8; i++) { const q = await see(); if (q.phase !== 'hunt' || !q.held || q.held.read) break; await rub(q.label); }
    const q = await see();
    if (q.phase !== 'hunt' || !q.held) { done.grabbed = true; await until((p) => p.went === 1, 'the first bang'); await give(24); await wait(900); await page.screenshot({ path: `${name}-bang.png` }); continue; }
    assert.ok(q.held.read, 'the label is not clean yet');
    if (!done.read) { done.read = q.held.filling; await page.screenshot({ path: `${name}-label.png` }); }
    if (!done.shook) { done.shook = true; await button('Shake'); await until((p) => p.held.shaken, 'the shake'); await page.locator('.heard b').waitFor(); await page.screenshot({ path: `${name}-shake.png` }); await wait(300); }
    if (q.held.filling === 'smoke') { await button('Load it'); await until((p) => p.phase !== 'hunt', 'the gun'); } else { await button('Put back'); await until((p) => !p.held, 'an empty tray'); done.back = true; }
  }
  assert.ok(done.grabbed && done.read && done.back, `something was left out: ${JSON.stringify(done)}`);
  await until((s) => s.phase === 'ready' && s.hint.includes('press'), 'the button'); await page.screenshot({ path: `${name}-ready.png` });
  await button('Fire the smoke');
  await until((s) => s.phase === 'away', 'the shot'); await give(24); await wait(900); await page.screenshot({ path: `${name}-fired.png` });
  await give(1e9); await page.waitForSelector('.smokedesk .verdict', { timeout: 60000 }); await wait(700);
  const verdict = await page.locator('.smokedesk .verdict').innerText();
  assert.match(verdict, /Smoke delivered/);
  await page.screenshot({ path: `${name}-end.png` });
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(said, /Smoke delivered/);
  assert.deepEqual(page.errors, []);
  console.log(`ok  stash ${w}x${h}: ${verdict.replace(/\n+/g, ' ')} ${said}`);
  await page.context().close();
}
// 3o. The drone race: one real thumb, sliding all the way through the ship. On the small phone with another drone.
for (const [w, h, dog] of [[390, 763, 'guarddog'], [320, 568, 'k9']].filter(([w]) => run('race') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}race-${w}x${h}`;
  await page.evaluate(() => { // nothing on the course may be new to the graphics chip once the race is on
    window.late = { shaders: 0, bytes: 0 };
    const racing = () => window.derby?.race?.time > 0, watch = (on, name, seen) => { const make = on?.prototype[name]; if (make) on.prototype[name] = function (...a) { if (racing()) seen(a); return make.apply(this, a); }; };
    watch(window.WebGL2RenderingContext, 'linkProgram', () => { window.late.shaders++; }); watch(window.GPUDevice, 'createRenderPipeline', () => { window.late.shaders++; });
    watch(window.WebGL2RenderingContext, 'bufferData', ([, data]) => { window.late.bytes += data?.byteLength ?? data ?? 0; });
  });
  await page.play(process.argv[4] ?? dog);
  await page.waitForFunction(() => window.derby?.race, null, { timeout: 60000 });
  // Pages are slow to draw here, so the race waits for the thumb: a few ticks go by after each move.
  await page.evaluate(() => { const { race } = window.derby, step = race.step.bind(race); window.ticks = 200; race.step = () => { const seen = []; for (let n = 0; n < 8 && window.ticks > 0 && !race.over; n++, window.ticks--) seen.push(...step()); return seen; }; });
  const give = async (n) => { await page.evaluate((k) => { window.ticks = k; }, n); await page.waitForFunction(() => window.ticks <= 0 || window.derby.race?.over !== false, null, { timeout: 60000 }); };
  const fits = () => page.evaluate(() => {
    const box = (q) => document.querySelector(`.race ${q}`)?.getBoundingClientRect(), top = box('.top'), low = box('.bottom'), told = box('.verdict'), pause = box('.top button'), pack = box('.pack');
    return [low.bottom > innerHeight && 'numbers off the screen', low.height > 130 && 'too tall below', top.height > 90 && 'too tall above', pause.right > innerWidth && 'pause off the screen', pause.height < 44 && 'pause too small', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways',
      (pack.left < 0 || pack.right > innerWidth) && 'the pack is off the screen', told && (told.top < top.bottom || told.bottom > low.top || told.left < 0 || told.right > innerWidth) && 'verdict in the way'].filter(Boolean);
  });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.race')).opacity === '1' && window.ticks <= 0, null, { timeout: 60000 });
  await page.screenshot({ path: `${name}-grid.png` });
  assert.deepEqual(await fits(), []);
  let x = w / 2, y = h * 0.7, seen = 0, words = new Set();
  await page.touch('touchStart', [[x, y]]);
  const headed = () => page.evaluate(() => window.derby.race.hand.x), before = await headed();
  await page.touch('touchMove', [[x += 50, y]]);
  assert.ok((await headed()) - before > 1.25, 'a short slide of the thumb is enough');
  for (;;) {
    const s = await page.evaluate(() => {
      const { race, thumb } = window.derby, said = document.querySelector('.race .shout').textContent;
      if (race.phase !== 'race' && race.phase !== 'grid') return null;
      const to = race.line.find((p) => p.s > race.s + 0.3) ?? race.hand, just = race.hazards.find((q) => q.s < race.s && q.s > race.s - 1 && q.kind !== 'fan');
      return { to: just ?? to, hand: race.hand, s: race.s, k: thumb, said };
    });
    if (!s) break;
    words.add(s.said);
    const { k } = s, clip = (v) => Math.max(-90, Math.min(90, v)); // no thumb jumps further than that
    x += clip((s.to.x - s.hand.x) / k); y -= clip((s.to.y - s.hand.y) / k);
    if (x < 8 || x > w - 8 || y < 8 || y > h - 8) { await page.touch('touchEnd', []); x = w / 2; y = h * 0.7; await page.touch('touchStart', [[x, y]]); }
    await page.touch('touchMove', [[x, y]]);
    if (s.s > 70 * (seen + 0.5) && seen < 5) { await page.screenshot({ path: `${name}-${seen++}.png` }); assert.deepEqual(await fits(), []); }
    await give(12);
  }
  await page.touch('touchEnd', []);
  await give(150);
  await page.waitForSelector('.race .verdict', { timeout: 60000 });
  await wait(700);
  await page.screenshot({ path: `${name}-end.png` });
  assert.deepEqual(await fits(), []);
  const late = await page.evaluate(() => window.late);
  assert.equal(late.shaders, 0, `${late.shaders} shaders were still made during the race`);
  const walls = await page.evaluate(() => { const { rings, things } = window.derby.raceway, through = []; for (const { group } of rings) group.traverse((o) => { if (o.material?.depthTest === false) through.push(o.uuid); }); return { hoops: rings.length, through: through.length, bare: things.filter((q) => ['panel', 'shutter', 'stack', 'laundry'].includes(q.h.kind) && !q.signed).length }; });
  assert.ok(walls.hoops > 5 && !walls.through && !walls.bare, `no hoop shows through a wall, and every wall points to the way past it: ${JSON.stringify(walls)}`);
  assert.ok(late.bytes < 1e6, `${(late.bytes / 1e6).toFixed(1)} MB of the course came during the race`);
  assert.equal(await page.evaluate(() => { const { own } = window.derby.raceway; return Math.abs(own.frame.position.y) + Math.abs(own.gun.rotation.x) < 0.02 ? 0 : own.frame.position.y; }), 0, 'a parked drone stands still');
  const r = await page.evaluate(() => window.derby.race.result), verdict = await page.locator('.race .verdict').innerText();
  await page.evaluate(() => { window.ticks = 900; });
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  await page.screenshot({ path: `${name}-sheet.png` });
  assert.ok(r.hoops > r.total * 0.6, `the thumb only got ${r.hoops} of ${r.total} hoops`);
  assert.ok(r.good, 'a clean race is a good dog');
  assert.match(said, /of 5, \d+ of \d+ hoops, \d+ of \d+ targets/);
  assert.ok([...words].some((q) => /Perfect|Good dog|Go!/.test(q)), 'nobody said anything');
  assert.deepEqual(page.errors, []);
  console.log(`ok  race ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`);
  await page.context().close();
}

// 3l. Waking a clone: the plug and every ring are turned with a real finger, and bad memories go with the button. On the small phone they all go in.
for (const [w, h, touch, all] of [[390, 763, 1, 0], [320, 568, 1, 1], [1440, 900, 0, 0]].filter(([w]) => run('clone') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, !!touch), name = `${shots}clone-${w}x${h}`;
  await page.play('reinforce');
  await page.waitForFunction(() => window.cloneroom?.clone?.twisting && getComputedStyle(document.querySelector('.bench.clone')).opacity === '1', null, { timeout: 60000 });
  await page.evaluate(() => Object.assign(window.cloneroom.clone, { seconds: 600, slips: [0, 0, 0, 0] })); // a page without a graphics chip is too slow for the real clock
  await page.screenshot({ path: `${name}-plug.png` });
  const off = await page.evaluate(() => {
    const { vat } = window.cloneroom, c = vat.toPage(), top = document.querySelector('.clone .top').getBoundingClientRect().bottom, low = document.querySelector('.clone .bottom').getBoundingClientRect();
    return [c.x - c.r < 0 && 'cut off left', c.x + c.r > innerWidth && 'cut off right', c.y - c.r < top && 'under the top bar', c.y + c.r > low.top && 'under the button', low.bottom > innerHeight && 'button off the screen', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways'].filter(Boolean);
  });
  assert.deepEqual(off, [], `${w}x${h}`);
  /** Turns whatever is `share` of the way out, by `by` radians, starting from the side where the finger does not cover the rest. */
  const turn = async (share, by) => {
    const c = await page.evaluate(() => window.cloneroom.vat.toPage()), at = (a) => [c.x + Math.cos(a) * c.r * share, c.y + Math.sin(a) * c.r * share], from = Math.PI / 2 - by / 2, n = 10;
    if (touch) { await page.touch('touchStart', [at(from)]); for (let i = 1; i <= n; i++) await page.touch('touchMove', [at(from + (by * i) / n)]); return page.touch('touchEnd', []); }
    await page.mouse.move(...at(from)); await page.mouse.down(); for (let i = 1; i <= n; i++) await page.mouse.move(...at(from + (by * i) / n)); await page.mouse.up();
  };
  const now = () => page.evaluate(() => {
    const { clone, vat } = window.cloneroom, m = clone?.memory;
    if (!clone || clone.ended) return 'over';
    if (clone.twisting) return { twist: clone.latch };
    if (!clone.open) return null;
    const i = m.in.lastIndexOf(false), [a, b] = vat.constructor.edges(m.in.length, i);
    return { ring: i, share: (a + b) / 2, by: -m.rings[i], good: !['death', 'tanks', 'flower', 'beach'].includes(m.id), seen: m.in.filter(Boolean).length, wide: (b - a) * vat.toPage().r };
  });
  let shot = 0, thin = 999, turns = 0;
  for (let q = await now(); q !== 'over' && turns < 60; q = await now()) {
    if (!q) { await wait(60); continue; }
    if (q.twist) { await turn(0.8, q.twist + 0.1); await wait(200); continue; }
    thin = Math.min(thin, q.wide);
    if (q.seen === 1 && shot < 2) await page.screenshot({ path: `${name}-${shot++}.png` });
    if (!q.good && q.seen && !all) { await page.screenshot({ path: `${name}-bad.png` }); await page.locator('.clone .forget')[touch ? 'tap' : 'click'](); continue; }
    await turn(q.share, q.by + 0.05);
    turns++;
  }
  await page.waitForSelector('.clone .verdict', { timeout: 60000 });
  await wait(1200);
  const verdict = await page.locator('.clone .verdict').innerText();
  await page.screenshot({ path: `${name}-end.png` });
  const speaks = await page.waitForFunction(() => { const c = document.querySelector('.caption'); return c && !c.classList.contains('ship') && document.querySelector('.clone .verdict') && c.textContent; }, null, { timeout: 60000 }).then((h) => h.jsonValue()); // as they go, not when they land
  await page.screenshot({ path: `${name}-falls.png` });
  assert.ok(verdict.includes(speaks.split(' ')[0]), speaks);
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  const said = await page.locator('.last-run').innerText();
  assert.match(verdict, all ? /knows too much/i : /good as new/i);
  if (!all) assert.match(said, /good as new/);
  assert.deepEqual(page.errors, []);
  await page.screenshot({ path: `${name}-sheet.png` });
  console.log(`ok  clone ${w}x${h}: ${verdict.replace(/\n+/g, ' ')} ${said} ${turns} turns, rings from ${Math.round(thin)} pixels wide`);
  await page.context().close();
}

// 3l. Requisition slips: printed, added to the total, and still there after the page is opened again.
for (const [w, h] of [[390, 763], [320, 568]].filter(() => run('slips'))) {
  const page = await open(w, h);
  await page.begin('Standard');
  const total = () => page.evaluate(() => +document.querySelector('.tally .purse').innerText.replace(/\D/g, ''));
  const pick = async (right) => {
    await page.waitForSelector('.arrows');
    const code = (await page.code()).join(), id = data.find((s) => (s.code.join() === code) === right).id;
    await page.evaluate((id) => document.querySelector(`[data-id=${id}]`).scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' }), id);
    await wait(450);
    await page.locator(`[data-id=${id}] .face`).tap();
    await page.locator('.slip').waitFor();
    await wait(1000);
    const sum = +(await page.locator('.slip .sum').innerText()).replace(/\D/g, '');
    await page.screenshot({ path: `${shots}slips-${w}x${h}-${right ? 'right' : 'wrong'}.png` });
    // On the console it prints in the tally panel, under the total, so the windows stay clear for the pod.
    const cut = await page.evaluate(() => { const box = (q) => document.querySelector(q).getBoundingClientRect(), b = box('.slip'), panel = box('.tally'), total = box('.tally .purse'); return [(b.left < panel.left || b.right > panel.right || b.bottom > panel.bottom) && 'outside the panel', b.top < total.bottom - 6 && 'over the total', b.top < box('.window').bottom && 'over the windows', [...document.querySelectorAll('.slip li')].some((l) => l.scrollWidth > l.clientWidth + 1) && 'cut off'].filter(Boolean); });
    assert.deepEqual(cut, []);
    return sum;
  };
  const wrong = async () => { // only the error: no slip, no pod, and the same call again
    await page.waitForSelector('.arrows');
    const asked = await page.evaluate(() => window.shift.active.stratagemId), id = asked === 'eat' ? 'laser' : 'eat';
    await page.evaluate((id) => document.querySelector(`[data-id=${id}]`).scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' }), id);
    await wait(450);
    const pods = await page.evaluate(() => window.shift.drops.length);
    for (let i = 0; i < 2; i++) {
      await page.locator(`[data-id=${id}] .face`).tap();
      await page.waitForSelector('.crashed .error');
      await page.evaluate(() => { window.shift.errorLeft = 2; });
      await wait(500);
      await page.screenshot({ path: `${shots}slips-${w}x${h}-wrong${i}.png` });
      assert.equal(await page.locator('.slip, .console.away, .result').count(), 0, 'more than the error after a wrong pick');
      assert.equal(await page.locator('.stamp-wrong').count(), 1);
      await page.waitForSelector('.console:not(.crashed)', { timeout: 20000 });
      assert.ok(await page.evaluate(() => window.shift.drops.length) <= pods, 'a pod went down after a wrong pick');
      assert.equal(await page.evaluate(() => window.shift.active.stratagemId), asked);
    }
  };
  let earned = 0;
  for (let i = 0; i < 2; i++) earned += await pick(true);
  assert.ok(earned >= 150);
  await page.waitForFunction((n) => +document.querySelector('.tally .purse').innerText.replace(/\D/g, '') === n, earned);
  assert.equal(await page.locator('.slip').count(), 0, 'the slip stayed up');
  await wrong();
  assert.equal(await total(), earned);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('ship-master')).slips), earned);
  await page.reload(); // the way a phone does it when it runs out of memory: straight back into the shift
  await page.waitForSelector('#ftl.ready');
  await page.locator('#ftl-go').tap();
  await page.waitForSelector('.sheet.paused .purse');
  assert.equal(+(await page.locator('.card .purse').innerText()).replace(/\D/g, ''), earned, 'the total was lost');
  assert.deepEqual(page.errors, []);
  console.log(`ok  slips ${w}x${h}: ${earned} earned, none for a wrong pick, kept after opening the page again`);
  await page.context().close();
}

// 3i. Friendly fire: the slip bills it, the total goes down but never below nothing, and it is in the report at the end.
for (const [w, h, slips] of [[390, 763, 1240], [320, 568, 300]].filter(([w]) => run('fine') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, true, browser, null, { ...VETERAN, slips, mission: 5 });
  await page.begin('Standard');
  await page.waitForFunction(() => document.querySelector('.requests'));
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('ship-master')).slips);
  await page.evaluate(() => { const g = window.shift; g.requests = [{ ...g.requests[0], stratagemId: 'precision' }, ...g.requests.slice(1)]; g.activeId = g.requests[0].id; g.stats.streak = 4; g.lock('precision'); });
  await page.waitForFunction(() => window.shift.run?.time > 1.8, null, { timeout: 60000 });
  await page.evaluate(() => { const { run } = window.shift; run.fire(); const step = run.step.bind(run); run.step = () => { for (const d of run.divers.slice(0, 2)) if (run.shot) Object.assign(d, { x: run.shot.x, y: run.shot.y }); return step(); }; }); // two of them stand right under it
  await page.waitForSelector('.slip.fined', { timeout: 60000 });
  await wait(700);
  const cut = await page.evaluate(() => { const b = document.querySelector('.slip').getBoundingClientRect(), panel = document.querySelector('.tally').getBoundingClientRect(); return [(b.left < panel.left || b.right > panel.right || b.bottom > innerHeight) && 'off its panel', b.top < panel.top - 1 && `above its panel by ${panel.top - b.top}`, ...[...document.querySelectorAll('.slip li, .slip .sum')].map((l) => [l, ...l.children].some((c) => { const b = c.getBoundingClientRect(), p = document.querySelector('.slip').getBoundingClientRect(); return b.left < p.left + 3 || b.right > p.right - 3; }) && `cut: ${l.innerText}`)].filter(Boolean); });
  await page.screenshot({ path: `${shots}fine-${w}x${h}.png` });
  assert.deepEqual(cut, []);
  const pay = await page.evaluate(() => window.shift.lastPay);
  assert.equal(pay.lines.at(-1).amount, -1000 * pay.killed);
  assert.equal(await kept(), Math.max(0, slips + pay.total));
  await page.waitForFunction((n) => !document.querySelector('.slip') && +document.querySelector('.tally .purse').innerText.replace(/\D/g, '') === n, Math.max(0, slips + pay.total));
  assert.deepEqual(page.errors, []);
  console.log(`ok  fine ${w}x${h}: ${pay.killed} hit, ${pay.total} on the slip, ${await kept()} left of ${slips}`);
  await page.context().close();
}

// 3j2. The new extraction: real fingers send the troopers aboard, a drag flies, a hold over the circle drops them, and the squad gets in.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('ferry') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}ferry-${w}x${h}`;
  await page.play('ferry'); if (w > 350) { await page.waitForSelector('.console:not(.away)'); await page.fetch(); } else await page.evaluate(() => window.shift.pickup && (window.shift.pickup = null, window.shift.practiceFerry()));
  await page.waitForFunction(() => window.ferries?.ferry, null, { timeout: 60000 });
  // The test hands out the time, and flies the parts between. tests/ferry.test.ts covers the rules.
  await page.evaluate(() => {
    const { ferry: f } = window.ferries, step = f.step.bind(f); let ticks = 0, until = null;
    const when = { shot: () => f.rounds.length > 0 && f.time > f.firedAt + 0.15, open: () => f.open, next: () => f.time > window.from + 0.5, shut: () => f.phase === 'shut' && f.q > 1.5, fly: () => f.phase === 'fly' && f.q > 0.9, danger: () => f.flak.some((b) => b.at > f.time + 0.3), hover: () => f.phase === 'hover' && f.q > 0.6, half: () => f.dropped >= 3, sky: () => f.leg === 1 && f.phase === 'fly' && f.height() > 189, second: () => f.leg === 1 && f.phase === 'fly' && f.q > f.low + 1.5, home: () => f.leg === 2 && f.phase === 'fly' && f.q > f.low + 1.5, land: () => f.phase === 'land' && f.q > 3.6, told: () => f.phase === 'land' && f.q > 7.4, gone: () => f.over };
    const steer = () => { // a simple hand: it shoots at whoever is under the sight, and sweeps it over the sky
      if (!window.help) return;
      if (f.phase === 'hover') return f.steer(-f.vx * 0.1, f.y);
      if (f.phase !== 'fly' || f.arriving) return;
      f.point(0.3 * Math.sin(f.time * 1.3), 0.15 + 0.12 * Math.sin(f.time * 2.9)); if (f.aimed) { f.hold(true); f.hold(false); }
    };
    f.step = () => { const seen = []; for (let n = 0; ticks > 0 && n < 40 && !until?.(); n++, ticks--) { steer(); seen.push(...step()); } if (until?.()) ticks = 0; return seen; };
    window.go = (what) => { window.from = f.time; until = when[what]; ticks = 1e9; }; window.still = () => ticks <= 0;
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const go = async (what) => { await page.evaluate((a) => window.go(a), what); await page.waitForFunction(() => window.still(), null, { timeout: 90000 }); await frames(); };
  const state = () => page.evaluate(() => { const { ferry: f } = window.ferries; return { phase: f.phase, sent: f.sent, inside: f.inside, dropped: f.dropped, aim: { ...f.aim }, x: f.x, downed: f.downed, hint: document.querySelector('.ferrying .advice').textContent }; });
  const shot = (what) => page.screenshot({ path: `${name}-${what}.png` });
  await go('open'); await go('next'); await page.waitForFunction(() => getComputedStyle(document.querySelector('.bench.ferrying')).opacity === '1', null, { timeout: 60000 });
  let s = await state(); assert.match(s.hint, /Tap the 12 soldiers/);
  const seen = await page.evaluate(() => {
    const box = (q) => document.querySelector(`.bench.ferrying ${q}`).getBoundingClientRect(), low = box('.bottom'), top = box('.top'), { room, ferry } = window.ferries, heads = ferry.troopers.map((_, i) => room.toHead(i)), sos = box('.stops .us');
    return { heads, bad: [low.bottom > innerHeight && 'the way is off the screen', low.height > 130 && 'too tall below', box('.top button').right > innerWidth && 'pause off the screen', sos.right > box('.aboard').left && 'the way runs into the seats', box('.advice').width > innerWidth && 'words too wide', document.documentElement.scrollWidth > innerWidth && 'the page scrolls sideways',
      ...heads.map((p, i) => (p.x < 14 || p.x > innerWidth - 14 || p.y < top.bottom || p.y > low.top) && `trooper ${i} is off the screen`)].filter(Boolean) };
  });
  assert.deepEqual(seen.bad, []); await shot('start');
  const up2 = await page.evaluate(() => { const { troopers } = window.ferries.ferry, ids = [...troopers.keys()].reverse(); return [ids.find((i) => !troopers[i].crew && !troopers[i].asleep), ids.find((i) => troopers[i].crew)]; }); // a soldier, and somebody who only works there
  for (const i of up2) { const { x, y } = seen.heads[i]; await page.touch('touchStart', [[x, y + 14]]); await page.touch('touchEnd', []); await frames(); }
  s = await state(); assert.equal(s.sent, 2, 'a tap on somebody sends them'); assert.match(s.hint, /works here/); assert.deepEqual(await page.evaluate((ids) => ids.map((i) => window.ferries.ferry.troopers[i].sentAt < Infinity), up2), [true, true], 'and nobody else'); await go('next'); await shot('board');
  await page.keyboard.press('Enter'); await frames(); assert.equal((await state()).sent, 3);
  for (let n = 0; n < 40 && (await state()).sent < 12; n++) { // one soldier after the other, and again for whoever slept
    const now = await page.evaluate(() => { const { room, ferry } = window.ferries, i = ferry.troopers.findLastIndex((p) => p.sentAt === Infinity && !p.crew); return i < 0 ? null : room.toHead(i); });
    if (now) { await page.touch('touchStart', [[now.x, now.y + 10]]); await page.touch('touchEnd', []); await frames(); } await go('next');
  }
  assert.equal((await state()).sent, 12); await go('shut'); await shot('shut');
  await go('fly'); s = await state(); assert.match(s.hint, /Drag the sight/); assert.equal(s.inside, 12);
  await page.touch('touchStart', [[w / 2, h * 0.7]]); await page.touch('touchMove', [[w / 2 + 40, h * 0.7]]); await frames(); const right = await state(); assert.ok(right.aim.x > s.aim.x + 0.05, 'a drag to the right moves the sight to the right');
  const spot = () => page.evaluate(() => { const { room } = window.ferries, p = room.sight.position.clone().project(room.camera); return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (0.5 - p.y * 0.5) * innerHeight }; }), one = await spot();
  await page.touch('touchMove', [[w / 2 + 40, h * 0.7 + 40]]); await frames(); const low = await state(); assert.ok(low.aim.y < right.aim.y - 0.05, 'a drag down moves it down'); const two = await spot(); assert.ok(Math.abs(two.y - one.y - 46) < 2 && Math.abs(two.x - one.x) < 2, `the sight goes as far as the thumb, not ${two.y - one.y} for 40`);
  await go('next'); const still = await spot(); assert.ok(Math.hypot(still.x - two.x, still.y - two.y) < 1, 'and it stays there while the Pelican catches up'); await page.touch('touchEnd', []);
  // A second finger on the button fires, and while it is held the first one still flies.
  const gun = await page.evaluate(() => { const [other, b] = [...document.querySelectorAll('.ferrying .gun')].map((e) => e.getBoundingClientRect()), low = document.querySelector('.ferrying .advice').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, ok: other.left >= 0 && other.right < b.left && Math.abs(other.left - (innerWidth - b.right)) < 2 && b.right <= innerWidth && b.bottom <= low.top + 1, seen: getComputedStyle(document.querySelector('.ferrying .gun')).visibility, left: other.left + other.width / 2 }; }); assert.ok(gun.ok && gun.seen === 'visible', 'a fire button on either side, clear of the words');
  await page.touch('touchStart', [[gun.left, gun.y]]); await page.touch('touchStart', [[gun.left, gun.y], [gun.x, gun.y, 1]]); await frames(); assert.equal(await page.evaluate(() => window.ferries.ferry.trigger), true, 'the left one fires too'); await page.touch('touchEnd', [[gun.x, gun.y, 1]]); await frames(); assert.equal(await page.evaluate(() => window.ferries.ferry.trigger), true, 'and one thumb is enough to go on'); await page.touch('touchEnd', []); await frames(); assert.equal(await page.evaluate(() => window.ferries.ferry.trigger), false); await page.evaluate(() => { const f = window.ferries.ferry; f.hold(false); f.asked = false; });
  await page.touch('touchStart', [[w * 0.3, h * 0.45]]); await page.touch('touchStart', [[w * 0.3, h * 0.45], [gun.x, gun.y, 1]]); await frames(); const before = await state(); await page.touch('touchMove', [[w * 0.3 - 30, h * 0.45], [gun.x, gun.y, 1]]); await frames(); assert.ok((await state()).aim.x < before.aim.x - 0.03, 'aims with one thumb while the other one fires');
  assert.equal(await page.evaluate(() => window.ferries.ferry.trigger), true); await go('shot'); assert.ok(await page.evaluate(() => window.ferries.ferry.rounds.length) >= 1); await page.touch('touchEnd', []); await frames(); assert.equal(await page.evaluate(() => window.ferries.ferry.trigger), false, 'lifted, it stops');
  await shot('fly'); await go('danger'); await shot('danger');
  await page.evaluate(() => { window.help = true; }); await go('hover'); await shot('hover'); assert.match((await state()).hint, /circle/); await go('half'); await shot('drop');
  await go('sky'); await shot('sky'); assert.match((await state()).hint, /over the clouds/); await go('second'); await shot('second'); await go('home'); await shot('home'); await go('land'); await shot('land'); assert.ok((await state()).downed > 8, 'shot some down'); await go('told'); await page.waitForSelector('.ferrying .verdict'); await shot('end');
  const verdict = await page.locator('.ferrying .verdict').innerText(); assert.match(verdict, /super samples secured/); assert.match(verdict, /Also on board: 4 Helldivers/);
  await page.evaluate(() => window.go('gone')); await page.locator('.last-run').waitFor({ timeout: 60000 }); const said = await page.locator('.last-run').innerText(); assert.match(said, /of 12 troopers/);
  assert.deepEqual(page.errors, []); console.log(`ok  ferry ${w}x${h}: ${verdict.replace(/\n+/g, '. ')} ${said}`); await page.context().close();
}

// 3j. Frank's flight: a thumb down makes him fly, a drag steers around the mountain, and lifted he goes back to his list.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('frank') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h), name = `${shots}frank-${w}x${h}`;
  await page.play('frank'); await page.fetch();
  await page.waitForFunction(() => window.flight?.phase === 'fly' && getComputedStyle(document.querySelector('.bench.frank')).opacity === '1', null, { timeout: 60000 });
  // Without a graphics chip the page is slower than the clock, so it is moved on by hand up to the moments that matter. tests/frank.test.ts covers the rules.
  const until = (what) => page.evaluate((what) => { const f = window.flight, ok = { busy: () => f.busy, peak: () => f.danger && f.danger.eta < 2.2, ring: () => f.call && !f.onAir }[what]; for (let i = 0; i < 1800 && !ok(); i++) f.step(); return ok(); }, what);
  const state = () => page.evaluate(() => { const f = window.flight; return { flying: f.flying, hand: f.hand, busy: f.busy, x: f.x }; });
  await until('busy'); await wait(400);
  await page.screenshot({ path: `${name}-tea.png` });
  const bad = await page.evaluate(() => {
    const box = (s) => document.querySelector(`.bench.frank ${s}`).getBoundingClientRect(), list = box('.list'), news = box('.news'), top = box('.top');
    return [list.bottom > innerHeight && 'list off the screen', list.right > innerWidth && 'list too wide', news.top < top.bottom && 'news over the clock', news.height > 60 && 'news too tall', document.documentElement.scrollWidth > innerWidth && 'page scrolls sideways',
      ...[...document.querySelectorAll('.bench.frank .list span')].map((q) => q.scrollWidth > q.parentElement.clientWidth && `${q.textContent} cut off`)].filter(Boolean);
  });
  assert.deepEqual(bad, []);
  assert.ok(await until('peak'), 'a mountain comes');
  await page.touch('touchStart', [[w / 2, h * 0.7]]);
  assert.equal((await state()).flying, true, 'a thumb down makes him fly');
  await page.touch('touchMove', [[w / 2 + 60, h * 0.7]]);
  const { hand } = await state();
  assert.ok(hand > 1.5, `a drag to the right steers right, not ${hand}`);
  await wait(500);
  await page.screenshot({ path: `${name}-peak.png` });
  await page.touch('touchEnd', []);
  assert.equal((await state()).flying, false, 'lifted, he lets go');
  assert.ok(await until('ring'), 'somebody calls');
  await page.waitForFunction(() => /is calling/.test(document.querySelector('.bench.frank .news').textContent), null, { polling: 'raf' });
  await page.screenshot({ path: `${name}-ring.png` });
  await page.locator('.bench.frank .top button').click();
  await page.locator('.go').click();
  assert.equal((await state()).flying, false, 'a pause lets go of the stick');
  // Up to the landing, and then it waits there to have its picture taken.
  await page.evaluate(() => { const f = window.flight, step = f.step.bind(f); f.hold(false); while (!(f.phase === 'land' && f.time > f.since + 2.6)) f.step(); f.step = () => (f.time > f.since + 4.6 && !window.seen ? [] : step()); });
  await page.waitForSelector('.frank .verdict', { timeout: 60000 });
  await wait(300);
  await page.screenshot({ path: `${name}-end.png` });
  const verdict = await page.locator('.frank .verdict h2').innerText();
  await page.evaluate(() => { window.seen = true; });
  await page.locator('.last-run').waitFor({ timeout: 60000 });
  await page.screenshot({ path: `${name}-sheet.png` });
  assert.deepEqual(page.errors, []);
  console.log(`ok  frank ${w}x${h}: ${verdict}`);
  await page.context().close();
}

// 3k. A whole mission without 3D, on every shift: the right tile until they are done, one wrong one that costs only time, the report, and on to the next.
for (const level of ['Recruit', 'Standard', 'Veteran'].filter(() => run('shifts'))) {
  const page = await open(390, 763, true, plain, null, { slips: 0, mission: LEVELS[level], open: LEVELS[level], owned: ['laser', 'eat'] });
  await page.begin(level);
  await page.waitForSelector('.mission');
  assert.equal(await page.locator('.tile').count(), level === 'Recruit' ? 6 : 7, 'the rack has more in it than the ship'); // the Hellbomb comes with level 2
  let calls = 0, asked, missing;
  for (; calls < 30 && !(await page.locator('.debrief').count()); calls++) {
    await page.waitForFunction(() => document.querySelector('.debrief') || (!document.querySelector('.crashed') && document.querySelector('.arrows') && !window.shift.homeward) || window.shift.pickup, null, { timeout: 30000 });
    if (await page.evaluate(() => !!window.shift.pickup)) { await page.fetch(); await page.waitForSelector('.debrief', { timeout: 30000 }); }
    if (await page.locator('.debrief').count()) break;
    const { id, down } = await page.evaluate(() => ({ id: window.shift.active.stratagemId, down: window.shift.mission.down }));
    if (calls === 2) { assert.equal(down, missing, 'a wrong pick cost a diver'); assert.equal(id, asked, 'they ask for something else after a wrong pick'); }
    asked = id; missing = down;
    if (down) { assert.equal(id, 'reinforce', 'somebody is missing, and they ask for something else'); await page.waitForSelector('.mission li.lost'); }
    const pick = calls === 1 ? (id === 'eat' ? 'laser' : 'eat') : id;
    await page.evaluate((i) => { document.querySelector(`[data-id=${i}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }); }, pick);
    await wait(160);
    await page.locator(`[data-id=${pick}] .face`).tap();
    await wait(200);
  }
  await page.waitForSelector('.debrief', { timeout: 30000 });
  assert.ok(calls >= 4 && calls <= 9, `a mission of ${calls} calls`);
  assert.match(await page.locator('.card.debrief').innerText(), /All four are back on board/);
  assert.match(await page.locator('.pick b').innerText(), new RegExp(`Level ${LEVELS[level] + 1}`)); // finishing one opens the next
  const [paid, purse] = await page.evaluate(() => [window.shift.stats.earned, JSON.parse(localStorage.getItem('ship-master')).slips]);
  assert.equal(purse, paid, 'the report and the purse do not agree');
  await page.locator('.debrief .on').tap();
  await page.locator('.launch button').tap();
  await page.waitForFunction((k) => document.querySelector('.arrows') && window.shift.mission.level === k && !window.shift.mission.progress, LEVELS[level] + 1);
  assert.deepEqual(page.errors, []);
  console.log(`ok  mission on ${level}: done in ${calls} calls with one wrong pick, ${paid} slips, and on to level ${LEVELS[level] + 1}`);
  await page.context().close();
}

// 3k2. Whoever talks on the bridge is on the caller's screen: never over the windows, the arrows, the rack, the pad or the slip.
for (const [w, h] of [[390, 763], [430, 932], [375, 667], [320, 568]].filter(() => run('captions'))) {
  const page = await open(w, h, true, plain, null, { ...VETERAN, mission: 5 });
  await page.begin('Standard');
  await page.evaluate(() => {
    window.talks = { heard: new Set(), slips: 0, bad: new Set() };
    const box = (q) => document.querySelector(q)?.getBoundingClientRect();
    const look = () => {
      const c = document.querySelector('.console:not(.away) > :is(.caption, .onair)'), b = c?.getBoundingClientRect();
      if (b?.width) {
        const words = c.querySelector('.words').getBoundingClientRect(), text = c.textContent;
        window.talks.heard.add(text); if (box('.printer')) window.talks.slips++;
        for (const q of ['.window', '.readout', '.rack', '.pad', '.tally', '.printer', 'header']) { const o = box(q); if (o?.width && b.top < o.bottom && b.bottom > o.top && b.left < o.right && b.right > o.left) window.talks.bad.add(`${text}: over ${q}`); }
        if (!c.getAnimations({ subtree: true }).length && (words.top < b.top - 1 || words.bottom > b.bottom + 1 || words.left < b.left || words.right > b.right)) window.talks.bad.add(`${text}: does not fit`);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await page.waitForSelector('.caption', { timeout: 20000 });
  for (let i = 0; i < 2; i++) { await page.evaluate(() => { const g = window.shift; g.miniGames = false; g.errorLeft = 0; g.lock(g.active.stratagemId); }); await wait(3500); }
  await page.evaluate(() => { const g = window.shift; for (let i = 0; i < 30 && !g.homeward; i++) { g.errorLeft = 0; g.lock(g.active.stratagemId); for (let k = 0; k < 300 && !g.homeward; k++) g.advance(1 / 60); } });
  await page.waitForSelector('.onair', { timeout: 30000 }); await wait(600);
  const { heard, slips, bad } = await page.evaluate(() => ({ heard: [...window.talks.heard], slips: window.talks.slips, bad: [...window.talks.bad] }));
  assert.deepEqual(bad, []); assert.ok(heard.length > 2 && slips, `only heard ${heard.join(' / ')}, ${slips} times next to a slip`);
  assert.deepEqual(page.errors, []);
  await page.screenshot({ path: `${shots}captions-${w}x${h}.png` });
  console.log(`ok  captions at ${w}x${h}: ${heard.length} lines, all clear of the windows`);
  await page.context().close();
}

// 3l. The same with everything to see: the squad comes up on the lift, says what your help did, and waits for a salute. If the page starts over there, they come up again.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('mission') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, true, browser, null, { slips: 0, mission: 5, open: 5, owned: ['laser', 'eat'] }), name = `${shots}mission-${w}x${h}`;
  page.setDefaultTimeout(120000);
  await page.begin('Standard');
  await page.waitForSelector('.mission');
  const inside = (sel) => page.evaluate((sel) => { // everything on the screen, and no text cut off
    const all = [...document.querySelectorAll(sel)].filter((e) => getComputedStyle(e).visibility !== 'hidden');
    return [!all.length && `${sel} is not there`, ...all.map((e) => { const b = e.getBoundingClientRect(); return (b.left < -0.5 || b.right > innerWidth + 0.5 || b.top < -0.5 || b.bottom > innerHeight + 0.5 || e.scrollWidth > e.clientWidth + 1) && `${e.className || e.tagName}: ${e.textContent.slice(0, 40)}`; })].filter(Boolean);
  }, sel);
  assert.deepEqual(await inside('.mission, .mission h2, .mission li'), []);
  await page.screenshot({ path: `${name}-brief.png` });
  await page.evaluate(() => { // good work, call after call, until they have what they came for
    const g = window.shift; g.miniGames = false;
    for (let i = 0; i < 30 && !g.homeward; i++) { g.errorLeft = 0; g.lock(g.active.stratagemId); if (g.homeward) break; for (let k = 0; k < 300; k++) g.advance(1 / 60); }
    g.miniGames = true; g.mission.killed = 2; // the report has a line for the fine
  });
  await page.waitForSelector('.achieved'); await wait(400);
  await page.screenshot({ path: `${name}-goal.png` });
  await page.waitForFunction(() => window.shift.pickup?.arrived > 2);
  assert.deepEqual(await inside('.onair, .onair span, .incoming, .readout .hint'), []);
  await page.screenshot({ path: `${name}-code.png` });
  const first = await page.evaluate(() => window.shift.pickup.code.join()), wrong = await page.evaluate(() => (window.shift.pickup.code[0] === 'up' ? 'down' : 'up'));
  await page.locator(`.key.${wrong}`).tap();
  await page.waitForFunction(() => /Wrong arrow/.test(document.querySelector('.readout .hint')?.textContent) && !window.shift.pickup.entered.length);
  await page.evaluate(() => { // nothing may be built while he is on the phone
    window.calling = 0;
    for (const [on, name] of [[window.WebGL2RenderingContext, 'linkProgram'], [window.GPUDevice, 'createRenderPipeline']]) if (on) {
      const make = on.prototype[name];
      on.prototype[name] = function (...a) { if (!window.shift.frank) window.calling++; return make.apply(this, a); };
    }
  });
  await page.fetch();
  for (let i = 0; i < 20 && (i < 1 || (await inside('.onair, .hotline')).length); i++) await wait(450); // it slides in
  assert.deepEqual(await inside('.onair, .onair span, .hotline, .hotline b, .beacon span'), []);
  await page.screenshot({ path: `${name}-call.png` });
  await page.waitForFunction(() => window.shift.frank);
  assert.equal(await page.evaluate(() => window.calling), 0, 'something was built while Frank was on the phone');
  await page.waitForSelector('.opening.on'); await wait(400);
  await page.screenshot({ path: `${name}-opening.png` });
  await page.waitForFunction(() => window.shift.frank.time > 0.2 && !document.querySelector('.opening.on'), null, { timeout: 300000 });
  await page.evaluate(() => { // nothing on the way to the hangar may be new to the graphics chip
    window.shaders = { all: 0, late: 0, docking: 0 };
    for (const [on, name] of [[window.WebGL2RenderingContext, 'linkProgram'], [window.GPUDevice, 'createRenderPipeline']]) if (on) {
      const make = on.prototype[name];
      on.prototype[name] = function (...a) { window.shaders.all++; if (document.querySelector('.docking') && !document.querySelector('.blackout.on')) window.shaders.docking++; if (window.shift.lift?.time > 0 && !document.querySelector('.docking, .blackout.on')) window.shaders.late++; return make.apply(this, a); };
    }
    const f = window.shift.frank; while (f.phase !== 'land') f.step();
  });
  await wait(1500);
  await page.screenshot({ path: `${name}-aboard.png` });
  assert.ok(await page.evaluate(() => window.shaders.all) < 4, 'the way home was built while they got on board'); // a single one can be part of the flight itself
  await page.evaluate(() => { const f = window.shift.frank; while (!f.over) f.step(); });
  await page.waitForSelector('.docking'); await page.waitForSelector('.blackout.on .dial'); await wait(1300); // the way home is built in the dark, under the loading sign
  assert.deepEqual(await inside('.blackout .dial img'), []); // the sign itself turns, corners and all
  await page.screenshot({ path: `${name}-night.png` });
  await page.waitForFunction(() => !document.querySelector('.blackout.on'), null, { timeout: 300000 }); await wait(1500);
  assert.deepEqual(await inside('.docking b, .docking span'), []);
  await page.screenshot({ path: `${name}-dock.png` });
  assert.ok(await page.evaluate(() => window.shift.lift.time) < 0.3, 'the lift goes up while they are still outside');
  await page.locator('.docking').tap();
  await page.waitForFunction(() => window.shift.lift?.time > 2.2);
  await page.screenshot({ path: `${name}-hangar.png` });
  const { all, late, docking } = await page.evaluate(() => window.shaders);
  assert.ok(all > 5, 'the shaders were not counted'); assert.equal(late, 0, `${late} shaders were still made on the way to the hangar`);
  assert.ok(docking < 8, `${docking} shaders were still made while Frank docks`);
  assert.ok(first.split(',').length > 4);
  await page.reload(); // a phone that ran out of memory, just now
  await page.waitForSelector('#ftl.ready'); await page.locator('#ftl-go').tap();
  await page.locator('.sheet .go').tap();
  await page.locator('.docking').tap();
  await page.waitForFunction(() => window.shift.lift?.time > 0.3 && window.shift.mission.reached);
  await page.locator('.homecoming .top button').click(); // a pause on the way up
  const at = await page.evaluate(() => window.shift.lift.time);
  await page.waitForSelector('.sheet.paused'); await wait(400);
  assert.ok((await page.evaluate(() => window.shift.lift.time)) - at < 0.3, 'the lift goes on in a pause');
  await page.locator('.go').click();
  await page.waitForFunction(() => window.shift.lift.up);
  await page.evaluate(() => { window.captions = 0; new MutationObserver(() => { if (document.querySelector('.caption')) window.captions++; }).observe(document.body, { childList: true, subtree: true }); });
  await page.waitForSelector('.salute'); await wait(800);
  assert.deepEqual(await inside('.salute, .homecoming .names b, .homecoming .top button'), []);
  assert.equal(await page.locator('.homecoming .names .there').count(), 4);
  await page.screenshot({ path: `${name}-ready.png` });
  await page.locator('.salute').tap(); await wait(1200);
  await page.screenshot({ path: `${name}-salute.png` });
  await page.waitForSelector('.debrief'); await wait(400);
  assert.equal(await page.evaluate(() => window.captions), 0, 'somebody talks up in the hangar');
  assert.deepEqual(await inside('.card.debrief, .debrief dt, .debrief dd, .debrief .on, .debrief .to-shop, .pick button, .pick span'), []);
  assert.match(await page.locator('.debrief dl').innerText(), /Friendly fire, 2 Helldivers\s*−2,000/);
  await page.screenshot({ path: `${name}-debrief.png` });
  await page.locator('.debrief .on').tap();
  await page.waitForSelector('.launch button');
  await page.locator('.launch button').tap();
  await page.waitForFunction(() => document.querySelector('.arrows') && document.querySelector('.launch') === null && window.shift.mission.level === 6);
  await page.screenshot({ path: `${name}-next.png` });
  assert.deepEqual(page.errors, []);
  console.log(`ok  mission ${w}x${h}: all back on board, saluted, and on to the next`);
  await page.context().close();
}

// 3m. The shop: what is shut stays shut, what you buy is paid for once, comes along on the next mission, is asked for first, and is still yours when the page is opened again.
// 3l. What the ship lends: on the second mission one that nobody can buy yet, marked as free, asked for once, gone again after it, and the next one announced.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('loan') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, true, plain, null, { slips: 0, mission: 2, open: 2, owned: ['eat'], done: 1 }), name = `${shots}loan-${w}x${h}`;
  const cut = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => { const b = e.getBoundingClientRect(); return (b.left < -0.5 || b.right > innerWidth + 0.5 || b.top < -0.5 || b.bottom > innerHeight + 0.5 || e.scrollWidth > e.clientWidth + 1) && e.className + e.textContent; }).filter(Boolean), sel);
  await wait(600);
  assert.match(await page.locator('.sheet .loan').innerText(), /Free for one mission\s*M-102 Gunner FRV/);
  assert.deepEqual(await cut('.sheet .card, .loan, .loan span, .aside button, .begin'), []);
  await page.screenshot({ path: `${name}-menu.png` });
  for (let [mission, id, then] of [[2, 'frv', /Incinerator FRV/], [3, 'incinerator', /Orbital Laser/], [4, 'laser', /Free for one mission/], [5, null, /free try is over\s*Buy your own (from level \d+|for [\d,]+ slips)/]]) {
    if (mission > 3) await page.evaluate((r) => { Math.random = () => r; }, mission === 4 ? 0.2 : 0.9); // after the fourth they are lucky, after the fifth they are not
    id ??= await page.evaluate(() => JSON.parse(localStorage.getItem('ship-master')).luck < 0.5 && 'bonus');
    if (mission === 2) await page.locator('.begin').tap();
    else { await page.locator('.debrief .on').tap(); await page.locator('.launch button').tap(); }
    await page.waitForFunction((id) => document.querySelector('.arrows') && (id === 'bonus' ? !['laser', undefined].includes(window.shift.mission.loan) : window.shift.mission.loan === id) && !window.shift.mission.progress && !document.querySelector('.launch'), id, { timeout: 20000 });
    if (id === 'bonus') id = await page.evaluate(() => window.shift.mission.loan);
    assert.equal(await page.locator('.tile .new').filter({ hasText: 'Free' }).count(), 1); assert.equal(await page.locator(`[data-id=${id}] .new`).innerText(), 'Free');
    const asked = [];
    if (mission === 2) { await page.reload(); await page.waitForSelector('#ftl.ready', { timeout: 30000 }); await page.locator('#ftl-go').tap(); await page.locator('.sheet.paused .go').tap({ timeout: 20000 }); await page.waitForSelector('main:not(:has(.sheet)) .arrows'); } // before they have asked for it
    for (let i = 0; i < 30 && !(await page.locator('.debrief').count()); i++) {
      await page.waitForFunction(() => document.querySelector('.debrief') || (!document.querySelector('.crashed') && document.querySelector('.arrows') && !window.shift.homeward) || window.shift.pickup, null, { timeout: 30000 });
      if (await page.evaluate(() => !!window.shift.pickup)) { await page.fetch(); await page.waitForSelector('.debrief', { timeout: 30000 }); break; }
      if (await page.locator('.debrief').count()) break;
      const now = await page.evaluate(() => window.shift.active.stratagemId); asked.push(now);
      await page.evaluate((i) => { document.querySelector(`[data-id=${i}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }); }, now); await wait(160);
      if (now === id) {
        if (mission < 4) assert.equal(await page.locator('.chip .who').innerText(), 'Ballgame68'); // he loves the horn
        for (const a of await page.code()) await page.locator(`.key.${a}`).tap();
        assert.match(await page.locator('.decoded span').innerText(), /A free try\./); assert.deepEqual(await cut('.decoded span, .decoded strong'), []);
        await page.screenshot({ path: `${name}-${id}.png` });
      }
      await page.locator(`[data-id=${now}] .face`).tap(); await wait(200);
    }
    assert.equal(asked.filter((q) => q === id).length, 1, `mission ${mission}: ${asked}`);
    await wait(500);
    assert.match(await page.locator('.debrief .loan').innerText(), then);
    assert.deepEqual(await cut('.card.debrief, .debrief .loan, .debrief .loan span, .debrief .on, .debrief .to-shop'), []);
    await page.screenshot({ path: `${name}-after${mission}.png` });
  }
  await page.locator('.debrief .on').tap(); await page.locator('.launch button').tap();
  await page.waitForFunction(() => document.querySelector('.arrows') && !window.shift.mission.loan && !window.shift.mission.progress && !document.querySelector('.launch'), null, { timeout: 20000 });
  assert.equal(await page.locator('[data-id=frv], [data-id=incinerator], [data-id=laser]').count(), 0, 'a loan stays on the rack');
  assert.deepEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('ship-master')))).owned, ['eat']);
  assert.deepEqual(page.errors, []);
  console.log(`ok  loan ${w}x${h}: two FRVs, the laser and then a bonus, each free for one mission, asked for once, and gone after it`);
  await page.context().close();
}

for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('shop') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, true, plain, null, { slips: 0, mission: 1, open: 1, owned: [] }), name = `${shots}shop-${w}x${h}`;
  const cut = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => { const b = e.getBoundingClientRect(); return (b.left < -0.5 || b.right > innerWidth + 0.5 || b.top < -0.5 || b.bottom > innerHeight + 0.5 || e.scrollWidth > e.clientWidth + 1) && `${e.className || e.tagName}: ${e.textContent.slice(0, 40)}`; }).filter(Boolean), sel);
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('ship-master')));
  const purse = () => page.evaluate(() => +document.querySelector('.sheet .purse').innerText.replace(/\D/g, ''));
  await wait(600); // the sheet slides in
  assert.equal(await page.locator('[data-harder]').isDisabled(), true, 'level 2 is open before level 1 is done');
  assert.equal(await page.locator('[data-shop] i').count(), 0, 'something for nothing');
  assert.deepEqual(await cut('.sheet.start .card, .aside button, .pick span, .begin'), []);
  await page.screenshot({ path: `${name}-menu.png` });
  await page.locator('[data-shop]').tap(); await wait(300);
  assert.equal(await page.locator('.shop [data-item]').count(), data.length);
  assert.equal(await page.locator('.buy').count(), 0, 'for sale without a slip');
  await page.screenshot({ path: `${name}-poor.png` });
  // It opens with the first one that is not bought in the top row: in the first row of a level, further down, and in the next level.
  const sold = await page.evaluate(() => [...document.querySelectorAll('.shop section:not(:first-child) [data-item]')].map((e) => e.dataset.item));
  const opensAt = async (id) => {
    const at = await page.evaluate((id) => {
      const shelf = document.querySelector('.shop .shelf'), top = shelf.getBoundingClientRect().top, tiles = [...shelf.querySelectorAll('[data-item]')];
      return { row: tiles.filter((e) => e.getBoundingClientRect().top > top).slice(0, 6).map((e) => [e.dataset.item, Math.round(e.getBoundingClientRect().top)]), held: shelf.querySelector('[aria-pressed=true]').dataset.item, down: tiles.find((e) => e.dataset.item === id).getBoundingClientRect().top - top };
    }, id);
    assert.ok(at.row.some(([q, y]) => q === id && y === at.row[0][1]), `${id} is not in the top row: ${JSON.stringify(at)}`);
    assert.equal(at.held, id); assert.ok(at.down < 50, `${id} is ${at.down} down`);
  };
  await opensAt(sold[0]);
  for (const n of [9, 12, 20]) {
    await page.evaluate((owned) => { const s = JSON.parse(localStorage.getItem('ship-master')); localStorage.setItem('ship-master', JSON.stringify({ ...s, owned, slips: 5000, open: 4 })); }, sold.slice(0, n));
    await page.reload(); await page.jump(); await page.locator('[data-shop]').tap(); await wait(300);
    await opensAt(sold[n]);
    await page.screenshot({ path: `${name}-first${n}.png` });
  }
  await page.locator(`[data-item=${sold[0]}]`).scrollIntoViewIfNeeded(); await page.locator(`[data-item=${sold[0]}]`).tap();
  await page.locator('.shop .go').tap(); await page.locator('[data-shop]').tap(); await wait(300);
  await opensAt(sold[20]); // also after looking at something else
  await page.locator('.shop .go').tap();
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ship-master')); localStorage.setItem('ship-master', JSON.stringify({ ...s, owned: [], slips: 5000, open: 2, mission: 2, done: 9, tried: ['frv', 'incinerator', 'laser'] })); });
  await page.reload(); await page.jump();
  await page.screenshot({ path: `${name}-rich.png` });
  assert.equal(await page.locator('[data-shop] i').innerText(), 'New', 'no word of what is for sale now');
  await page.locator('[data-shop]').tap(); await wait(300);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.shop [data-item], .shop [data-item] b')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)), [], 'a price does not fit');
  await page.locator('[data-item=maelstrom]').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${name}-dear.png` });
  await page.locator('[data-item=laser]').scrollIntoViewIfNeeded(); await page.locator('[data-item=laser]').tap();
  assert.equal(await page.locator('.buy').count(), 0, 'level 6 is not open');
  assert.match(await page.locator('.deal .locked').innerText(), /Finish level 5 first/);
  await page.locator('[data-item=rearm]').scrollIntoViewIfNeeded(); await page.locator('[data-item=rearm]').tap();
  assert.match(await page.locator('.deal .locked').innerText(), /free with your first Eagle/); assert.equal(await page.locator('.buy').count(), 0);
  assert.deepEqual(await cut('.shop, .shop .offer, .shop [data-item=rearm], .offer b, .offer dd, .deal > *'), []);
  await page.screenshot({ path: `${name}-rearm.png` });
  assert.deepEqual(await cut('.shop, .shop .offer, .offer b, .offer dd, .deal > *, .shop .go'), []);
  await page.locator('[data-item=cluster]').scrollIntoViewIfNeeded(); await page.locator('[data-item=cluster]').tap();
  assert.equal(await page.locator('.offer b').first().innerText(), data.find((s) => s.id === 'cluster').name);
  const price = +(await page.locator('.buy').innerText()).replace(/\D/g, '');
  await page.screenshot({ path: `${name}-pick.png` });
  await page.locator('.buy').tap();
  await page.locator('.deal .in-hand').waitFor();
  assert.match(await page.locator('.deal .in-hand').innerText(), /Eagle Rearm comes with it/);
  await wait(1200); // it counts down
  assert.equal(await purse(), 5000 - price);
  assert.deepEqual([(await kept()).owned, (await kept()).slips], [['cluster'], 5000 - price]);
  await page.screenshot({ path: `${name}-bought.png` });
  await page.locator('.shop .go').tap();
  await page.locator('.begin').tap();
  await page.waitForSelector('main:not(:has(.sheet)) .arrows');
  assert.equal(await page.locator('.tile').count(), 7); // with Eagle Rearm and the Hellbomb
  assert.equal(same(await page.code()).id, 'cluster', 'they do not want the new one first');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.tile:has(.new)')].map((t) => t.dataset.id)), ['cluster'], 'the new one is not marked');
  await page.reload(); await page.jump().catch(() => {}); // straight back into the mission
  assert.deepEqual((await kept()).owned, ['cluster']);
  assert.equal(await page.locator('.tile').count(), 7, 'the rack forgot what is in it');
  assert.deepEqual(page.errors, []);
  console.log(`ok  shop ${w}x${h}: bought one for ${price}, and it came along`);
  await page.context().close();
}

// 3n. A page that dies in the middle of a mini-game: the mission goes on, and nobody asks for the same thing again, not even with the last thing on the rack. What was new or free still is.
// Without the drawing, which takes minutes here: the mini-game is on all the same, there is only nothing to see.
for (const [w, h] of [[390, 763], [320, 568]].filter(() => run('again'))) {
  const page = await open(w, h, true, plain, null, { slips: 0, mission: 2, open: 2, owned: ['eat'], unused: ['eat'], done: 1 }); // with a free try and the Hellbomb, seven things in all
  await page.locator('.begin').tap(); await page.waitForSelector('main:not(:has(.sheet)) .arrows');
  const asked = [], kept = () => page.evaluate(() => { const { unused, tried } = JSON.parse(localStorage.getItem('ship-master')); return { unused, tried }; });
  for (let i = 0; i < 7; i++) {
    const now = await page.evaluate(() => window.shift.active.stratagemId); asked.push(now);
    assert.equal(await page.evaluate(() => !!window.shift.mission.down), now === 'reinforce', 'somebody is down when it is the turn of a Reinforce, and only then');
    await page.evaluate((i) => { document.querySelector(`[data-id=${i}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }); }, now); await wait(200);
    await page.evaluate(() => { window.shift.miniGames = true; });
    await page.locator(`[data-id=${now}] .face`).tap();
    await page.waitForFunction(() => window.shift.away); await wait(500);
    await page.reload(); await page.waitForSelector('#ftl.ready', { timeout: 60000 }); await page.locator('#ftl-go').tap();
    await page.locator('.sheet.paused .go').tap({ timeout: 30000 });
    if (i < 6) await page.waitForSelector('main:not(:has(.sheet)) .arrows');
    assert.deepEqual(await kept(), { unused: ['eat'], tried: [] }, 'it is not new or free any more, but nobody ever had it');
  }
  assert.equal(asked[0], 'eat'); assert.deepEqual([...asked].sort(), ['eat', 'frv', 'hellbomb', 'machinegun', 'precision', 'reinforce', 'resupply'], 'asked twice for the same thing');
  await page.waitForFunction(() => window.shift.homeward && window.shift.pickup, null, { timeout: 60000 }); // that was all there is, so they want to go home
  assert.deepEqual(page.errors, []);
  console.log(`ok  again ${w}x${h}: ${asked.join(', ')}, each asked for once, with the page starting over in every one`);
  await page.context().close();
}

// 3o. A game that was left open while a newer version came out: it says so, in the menu and in a pause, loads it on a tap, and the mission goes on.
for (const [w, h] of [[390, 763], [320, 568]].filter(([w]) => run('version') && (!process.argv[3] || +process.argv[3] === w))) {
  const mine = published;
  const page = await open(w, h, true, plain, null, { slips: 0, mission: 2, open: 2, owned: ['eat', 'gatling', 'strafing'], done: 1 }), name = `${shots}version-${w}x${h}`; // with a free try, the fullest menu there is
  const cut = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => { const b = e.getBoundingClientRect(); return (b.left < -0.5 || b.right > innerWidth + 0.5 || b.top < -0.5 || b.bottom > innerHeight + 0.5 || e.scrollWidth > e.clientWidth + 1) && `${e.className} ${e.textContent.slice(0, 40)}`; }).filter(Boolean), sel);
  const all = '.sheet .card, .newer, .version, .aside button, .begin, .go';
  await wait(600);
  assert.match(await page.locator('.version').innerText(), /^Version of \w{3} \d+, \d+:\d\d\s[AP]M$/);
  assert.equal(await page.locator('.newer').count(), 0, 'this is the newest one'); assert.deepEqual(await cut(all), []);
  await page.screenshot({ path: `${name}-menu.png` });
  await page.locator('.begin').tap(); await page.waitForSelector('main:not(:has(.sheet)) .arrows');
  const first = await page.evaluate(() => window.shift.active.stratagemId);
  await page.evaluate((i) => document.querySelector(`[data-id=${i}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }), first); await wait(200);
  await page.locator(`[data-id=${first}] .face`).tap(); await page.waitForFunction(() => window.shift.mission.deeds.length === 1);
  const then = await page.evaluate(() => window.shift.active.stratagemId);
  published = JSON.stringify({ built: '2099-01-01T00:00:00.000Z' });
  await page.evaluate(() => { const real = performance.now.bind(performance); performance.now = () => real() + 120_000; localStorage.setItem('ship-master-shift', JSON.stringify({ ...JSON.parse(localStorage.getItem('ship-master-shift')), at: Date.now() - 3 * 3600_000 })); }); // hours later
  await page.evaluate(() => window.dispatchEvent(new Event('blur'))); // to another app
  await page.locator('.sheet.paused .newer').waitFor(); await wait(300);
  assert.match(await page.locator('.newer').innerText(), /Your mission goes on/); assert.deepEqual(await cut(all), []);
  await page.screenshot({ path: `${name}-paused.png` });
  await Promise.all([page.waitForNavigation(), page.locator('.newer').tap()]);
  await page.waitForSelector('#ftl.ready', { timeout: 30000 }); await page.locator('#ftl-go').tap(); await page.waitForSelector('.sheet.paused');
  assert.deepEqual(await page.evaluate(() => [window.shift.mission.asked, window.shift.active.stratagemId]), [[first], then], 'the mission did not go on');
  await page.locator('.begin').tap(); await wait(200); if (await page.locator('.begin').count()) await page.locator('.begin').tap();
  await page.locator('.card.update').waitFor(); await page.context().close(); // another mission instead: not in this version
  const late = await open(w, h, true, plain, null, { slips: 0, mission: 2, open: 2, owned: ['eat', 'gatling', 'strafing'], done: 1 }); // the menu, with everything in it at once
  await late.locator('.newer').waitFor(); await wait(600);
  const off = await late.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => { const b = e.getBoundingClientRect(); return b.top < -0.5 || b.bottom > innerHeight + 0.5 || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.className), all);
  await late.screenshot({ path: `${name}-full.png` }); assert.deepEqual(off, []);
  assert.deepEqual([...page.errors, ...late.errors], []);
  await late.context().close(); published = mine;
  // Before every mission it asks again, and a newer one comes first. Slips and level stay, and a mission starts all the same when there is no answer.
  const next = await open(w, h, true, plain, null, { slips: 1234, mission: 2, open: 3, owned: ['eat'], done: 5 }), purse = () => next.evaluate(() => JSON.parse(localStorage.getItem('ship-master')).slips);
  const load = async (stamp) => { // the card is there, with one way on
    await next.locator('.card.update').waitFor(); await wait(300);
    assert.equal(await next.locator('.sheet button').count(), 1, 'there is a way around the update'); assert.match(await next.locator('.card.update').innerText(), /New version ready[^]*Update now/);
    await next.screenshot({ path: `${name}-${stamp}.png` });
    await Promise.all([next.waitForNavigation(), next.locator('.update .go').tap()]); await next.waitForSelector('#ftl.ready', { timeout: 30000 });
  };
  await next.waitForSelector('.begin'); await wait(500); published = JSON.stringify({ built: '2099-01-01T00:00:00.000Z' });
  await next.locator('.begin').tap(); await load('first'); assert.equal(await purse(), 1234); await next.jump();
  await next.locator('.begin').tap(); await next.waitForSelector('main:not(:has(.sheet)) .arrows'); // the same page came up again: once is enough, so nobody is locked out
  await next.evaluate(() => { window.shift.mission.progress = 0.99; }); const right = await next.evaluate(() => window.shift.active.stratagemId);
  await next.evaluate((i) => document.querySelector(`[data-id=${i}]`).scrollIntoView({ inline: 'center', behavior: 'instant' }), right); await wait(200); await next.locator(`[data-id=${right}] .face`).tap();
  await next.waitForFunction(() => window.shift.pickup, null, { timeout: 60000 }); await next.fetch(); await next.waitForSelector('.debrief', { timeout: 30000 }); await wait(400);
  const now = await purse(); assert.ok(now > 1234); published = JSON.stringify({ built: '2099-02-01T00:00:00.000Z' });
  await next.locator('.debrief .on').tap(); await load('later'); assert.equal(await purse(), now, 'the slips are gone');
  await next.locator('#ftl-go').tap(); await next.waitForSelector('.card.debrief', { timeout: 30000 }); await next.route('**/version.json*', (r) => r.abort());
  await next.locator('.debrief .on').tap(); await next.locator('.launch button').tap(); await next.waitForSelector('main:not(:has(.sheet)) .arrows', { timeout: 30000 }); // no network
  assert.deepEqual(next.errors.filter((e) => !/ERR_FAILED/.test(e)), []); published = mine; await next.context().close();
  console.log(`ok  version ${w}x${h}: says which one it is, offers a newer one, the mission goes on in it, and before the next mission it comes first`);
}

// 4a. A phone on its side: everything waits under one screen that asks for it back, and upright again it goes on where it was.
if (run('turned')) {
  const [w, h] = [390, 763], up = { width: w, height: h }, side = { width: h, height: w };
  const asks = (page) => page.evaluate(() => { const q = document.querySelector('#turn-back'), b = q.getBoundingClientRect(); return b.width > 0 && b.width === innerWidth && b.height === innerHeight && [0.1, 0.5, 0.9].every((k) => q.contains(document.elementFromPoint(innerWidth * k, innerHeight * k))) && q.scrollHeight <= innerHeight; });
  const flat = async () => {
    const page = await open(w, h, true, plain);
    assert.equal(await asks(page), false, 'it asks an upright phone');
    await page.begin('Veteran'); await page.waitForSelector('.readout .arrows'); await wait(300);
    const key = await page.box('.key.up');
    await page.setViewportSize(side); await wait(300);
    assert.ok(await asks(page), 'nobody asks for the phone to be turned');
    await page.screenshot({ path: `${shots}turned.png` });
    const at = await page.evaluate(() => window.shift.seconds); await wait(700);
    assert.equal(await page.evaluate(() => window.shift.seconds), at, 'the mission goes on');
    await page.setViewportSize(up); await wait(300);
    assert.equal(await asks(page), false, 'it still asks');
    await page.waitForSelector('.sheet.paused'); assert.deepEqual(await page.box('.key.up'), key, 'the desk is not where it was');
    await page.locator('.sheet.paused .go').tap(); await page.waitForSelector('.sheet', { state: 'detached' }); await wait(400);
    assert.ok(await page.evaluate(() => window.shift.seconds) > at, 'the mission does not go on again');
    assert.deepEqual(page.errors, []); await page.context().close();
    // The smallest phone, with the browser's bars on; opened on its side, before there is a game; and bigger things, which may lie as they like.
    for (const [w, h, touch, want] of [[568, 250, true, true], [844, 390, true, true], [1180, 820, true, false], [412, 400, true, false], [844, 390, false, false]]) {
      const ctx = await plain.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }), p = await ctx.newPage();
      await p.goto(page_url); assert.equal(await asks(p), want, `${w}x${h}`); await ctx.close();
    }
    console.log('ok  turned: the mission waits, and goes on where it was. Only phones are asked');
  };
  const deep = async () => { // in a mini-game, with its picture
    const page = await open(w, h, true, browser, 'recruit');
    await page.play('mortar'); await page.waitForFunction(() => window.shaft?.sheet?.time > 1, null, { timeout: 120000 });
    const size = () => page.evaluate(() => { const c = document.querySelector('canvas.bridge'); return [c.width, c.height]; }), before = await size();
    await page.setViewportSize(side); await wait(500);
    assert.ok(await asks(page));
    const at = await page.evaluate(() => { window.mine = window.shaft.sheet; return window.mine.time; }); await wait(1000);
    assert.equal(await page.evaluate(() => window.mine.time), at, 'the mini-game goes on');
    assert.deepEqual(await size(), before, 'it draws in landscape');
    await page.setViewportSize(up); await page.waitForSelector('.sheet.paused'); await page.locator('.sheet.paused .go').tap();
    await page.waitForFunction((at) => window.shaft.sheet === window.mine && window.mine.time > at + 0.5, at);
    assert.deepEqual(await size(), before); assert.deepEqual(page.errors, []); await page.context().close();
    console.log('ok  turned: a mini-game waits too, and its picture keeps its size');
  };
  await Promise.all([flat(), ...(run3d ? [deep()] : [])]);
}

// 4. Every layout: nothing cut off, nothing overlapping, thumbs-sized keys.
for (const [w, h, touch] of [[390, 763, 1], [390, 844, 1], [430, 932, 1], [375, 553, 1], [360, 560, 1], [320, 568, 1], [820, 1180, 1], [1024, 640, 0], [1440, 900, 0], [1920, 1080, 0]].filter(([w]) => run('sizes') && (!process.argv[3] || +process.argv[3] === w))) {
  const page = await open(w, h, !!touch);
  await page.begin('Veteran');
  await wait(250);
  const r = await page.evaluate(() => {
    const parts = ['header', '.requests', '.window', '.readout', '.rack', '.pad', '.tally'].map((s) => [s, document.querySelector(s).getBoundingClientRect()]);
    const bad = [];
    for (const [s, b] of parts) {
      if (b.left < -0.5 || b.top < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5) bad.push(`${s} off screen`);
      for (const [t, c] of parts) if (s < t && b.left < c.right - 1 && c.left < b.right - 1 && b.top < c.bottom - 1 && c.top < b.bottom - 1) bad.push(`${s} overlaps ${t}`);
    }
    for (const e of document.querySelectorAll('.cross, .arrows, .chip .code, .tally dd, .decoded, header, .who'))
      if (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().bottom > e.parentElement.getBoundingClientRect().bottom + 1) bad.push(`${e.className || e.tagName} cut off`);
    return { bad, key: Math.round(document.querySelector('.key').getBoundingClientRect().width), view: Math.round(parts[2][1].height) };
  });
  await page.screenshot({ path: `${shots}size-${w}x${h}.png` });
  console.log(`${r.bad.length ? 'BAD' : 'ok '} ${w}x${h} key ${r.key}px, window ${r.view}px ${r.bad.join('; ')}`);
  if (r.bad.length) process.exitCode = 1;
  await page.context().close();
}

// 3l. The Pelican, with two real thumbs: the left one flies to the light, the right one shoots bots and holds the winch.
for (const [w, h, kind] of [[390, 763, 'mech'], [320, 568, 'frv'], ...['emancipator', 'lumberer', 'breakthrough', 'supplyfrv', 'incinerator', 'bastion', 'maelstrom'].map((k) => [390, 763, k])].filter(([w, , kind]) => run('pelican') && (process.argv[3] ? process.argv[3] === `${w}` || process.argv[3] === kind : ['mech', 'frv'].includes(kind)))) {
  const page = await open(w, h);
  await page.evaluate(() => {
    window.said = new Set(); window.tasks = new Set(); window.tells = new Set(); window.bad = new Set();
    const box = (q) => document.querySelector(`.console.away ${q}`)?.getBoundingClientRect(), hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    setInterval(() => {
      const helm = document.querySelector('.console.away .helm'), v = document.querySelector('.console.away .verdict'), caption = document.querySelector('.caption');
      if (caption) window.said.add(caption.textContent);
      if (v) window.verdict = v.innerText.replace(/\s+/g, ' ');
      if (!helm?.dataset.task || v) return;
      window.tasks.add(helm.dataset.task);
      const parts = Object.entries({ stick: box('.stick'), winch: box('.winch'), hull: box('.hull'), count: box('.bottom strong'), tell: box('.tell'), top: box('.top'), caption: caption?.getBoundingClientRect() }).filter(([, r]) => r?.width);
      if (helm.querySelector('.tell').textContent) window.tells.add(helm.querySelector('.tell').textContent); else parts.splice(parts.findIndex(([n]) => n === 'tell'), 1);
      parts.forEach(([n, a], i) => { if (a.left < 0 || a.right > innerWidth || a.bottom > innerHeight) window.bad.add(`${n} off the screen`); parts.slice(i + 1).forEach(([m, b]) => hit(a, b) && window.bad.add(`${n} over ${m}`)); });
    }, 60);
  });
  await page.play(kind);
  await page.waitForSelector('.console.away .helm[data-task]', { timeout: 90000 });
  // Two real thumbs at once: the left one steers while the right one shoots, and a pause lets go of both.
  await page.waitForFunction(() => window.lift?.run.time > 2.2);
  const [sx, sy] = await page.mid('.stick'), at = await page.evaluate(() => {
    const { run, field } = window.lift, seen = run.bots.filter((b) => run.inReach(b)).map((b) => field.labelAt(run, b.x, b.y, 1)).filter((p) => p.x > 20 && p.x < innerWidth - 20 && p.y > 120);
    return seen[0] ?? { x: innerWidth / 2, y: innerHeight * 0.4 };
  });
  await page.touch('touchStart', [[sx, sy, 1]]);
  await page.touch('touchMove', [[sx + 30, sy, 1], [at.x, at.y, 2]]);
  await page.waitForFunction(() => window.lift.run.helm.x > 0.2 && window.lift.run.trigger);
  await page.touch('touchMove', [[sx + 30, sy, 1]]);
  await page.waitForFunction(() => window.lift.run.helm.x > 0.2 && !window.lift.run.trigger);
  await page.locator('.strike .top button').tap();
  assert.equal(await page.evaluate(() => window.lift.run.helm.x), 0, 'the pause did not let go of the stick');
  const held = await page.evaluate(() => window.lift.run.time);
  await wait(400);
  assert.equal(await page.evaluate(() => window.lift.run.time), held, 'the pause did not hold');
  await page.touch('touchEnd', []);
  // From here a page script moves the thumbs: real touches cannot keep up with drawing this slow.
  await page.evaluate(() => {
    const el = document.querySelector('.helm'), pad = document.querySelector('.stick').getBoundingClientRect(), hold = {}, clamp = (v) => Math.max(-1, Math.min(1, v));
    el.setPointerCapture = () => {};
    const send = (type, id, x, y, to = el) => to.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, button: 0, pointerType: 'touch', clientX: x, clientY: y }));
    const thumb = (id, x, y, to) => { if (hold[id] === to) return send('pointermove', id, x, y); lift(id); hold[id] = to; send('pointerdown', id, x, y, to); }, lift = (id) => { if (hold[id]) send('pointerup', id, 0, 0); hold[id] = null; };
    setInterval(() => {
      const { run, field } = window.lift, { craft: c, mark: m } = run, cx = pad.left + pad.width / 2, cy = pad.top + pad.height / 2, winch = document.querySelector('.winch');
      if (document.querySelector('.sheet') || run.time < 1.6 || run.over) return;
      if (run.flown) { lift(11); lift(12); return; }
      if (!hold[11]) thumb(11, cx, cy, el);
      thumb(11, cx + 52 * clamp((m.x - c.x - c.vx * 0.5) * (run.hovering ? 0.35 : 0.18)), cy + (run.hovering ? 52 * clamp((m.y - c.y - c.vy * 0.5) * 0.35) : 0), el);
      const bot = run.bots.filter((b) => b.diedAt === null && run.inReach(b)).sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y)).map((b) => field.labelAt(run, b.x, b.y, 1)).find((p) => p.x > 20 && p.x < innerWidth - 20 && p.y > 120 && p.y < pad.top - 40);
      if (run.grounded) { lift(12); thumb(12, 0, 0, winch); } else if (bot && Math.floor(run.time / 1.3) % 2) thumb(12, bot.x, bot.y, el); else if (run.steady) thumb(12, 0, 0, winch); else lift(12);
    }, 8);
  });
  await page.locator('.card button', { hasText: 'Resume' }).tap();
  for (const task of ['lower', 'release']) { await page.waitForFunction((t) => window.lift.run.task === t || window.lift.run.flown, task, { timeout: 90000 }); await page.screenshot({ path: `${shots}pelican-${kind}-${task}-${w}.png` }); }
  await page.waitForFunction(() => window.lift.run.aboardAt && window.lift.run.time > window.lift.run.aboardAt + 1.2 || window.verdict, null, { timeout: 60000 });
  if (/bastion|maelstrom/.test(kind)) assert.deepEqual(await page.evaluate(() => window.lift.run.crew.map((d) => d.name)), ['Almo', 'Ballgame68']);
  await page.screenshot({ path: `${shots}pelican-${kind}-end-${w}.png` });
  await page.waitForFunction(() => window.verdict, null, { timeout: 60000 });
  await page.screenshot({ path: `${shots}pelican-${kind}-verdict-${w}.png` });
  const r = await page.evaluate(() => ({ tasks: [...window.tasks], tells: [...window.tells], bad: [...window.bad], said: [...window.said], verdict: window.verdict, shells: window.lift.run.fired.length, hits: window.lift.run.fired.filter((s) => s.hit).length, cut: window.lift.run.cutAt, horns: +!!window.lift.run.horn, off: window.lift.run.off }));
  console.log(`    ${JSON.stringify(r)}`);
  assert.deepEqual(r.bad, []);
  for (const t of ['in', 'lower']) assert.ok(r.tasks.includes(t), `never got to ${t}`);
  assert.ok(r.shells > 5 && r.hits > 1, 'the cannon hit nothing');
  assert.equal(r.cut, null, 'the cargo was cut loose');
  const drives = /frv|incinerator/.test(kind);
  assert.equal(r.horns, drives ? 1 : 0, 'only an FRV has a horn');
  if (/bastion|maelstrom/.test(kind)) for (const line of [/Where are the brakes/, /Drive straight, Almo/]) assert.ok(r.said.some((s) => line.test(s)), `nobody said ${line}`);
  if (drives) assert.ok(r.said.filter((s) => /horn|honk|trumpets|antique|a train|hear it now/i.test(s)).length >= 2, 'Frank did not talk about his horn');
  await page.locator('.last-run').waitFor({ timeout: 30000 });
  assert.deepEqual(page.errors, []);
  console.log(`ok  pelican ${kind} ${w}x${h}: ${r.verdict}`);
  await page.context().close();
}

// 5. Desktop with only a keyboard.
if (run('keyboard')) {
  const page = await open(1280, 800, false);
  await page.begin('Standard');
  for (let n = 0; n < 6; n++) {
    const code = await page.code();
    const known = n % 2 === 0; // Q and E move the rack before the code is in
    if (!known) {
      for (const d of code) await page.keyboard.press(`Arrow${d[0].toUpperCase()}${d.slice(1)}`);
      await page.waitForSelector('.decoded');
    }
    const want = data.indexOf(same(code));
    for (let i = 0; i < data.length * 2; i++) {
      const at = await page.evaluate(() => [...document.querySelectorAll('.tile')].findIndex((t) => t.classList.contains('center')));
      if (at === want) break;
      await page.keyboard.press(at < want ? (known ? 'e' : 'ArrowRight') : (known ? 'q' : 'ArrowLeft'));
      await wait(350);
    }
    if (n === 1) await page.screenshot({ path: `${shots}desktop-decoded.png` });
    await page.keyboard.press('Enter');
    if (STRIKES.includes(data[want].id)) { await page.waitForSelector('.console.away'); await page.keyboard.down('ArrowUp'); await wait(1500); await page.keyboard.up('ArrowUp'); await finish(page, data[want].id); }
    await back(page, data[want].id);
    await between(page); // the Eagle comes home the call after she flew
    await page.waitForSelector('main:not(:has(.sheet)) .arrows');
    await wait(100);
  }
  assert.match(await page.locator('.picks dd').innerText(), /6\s*of 6/);
  console.log('ok  keyboard only: 6 of 6');
}
await browser.close(); await plain.close();
host.close(); host.closeAllConnections();
