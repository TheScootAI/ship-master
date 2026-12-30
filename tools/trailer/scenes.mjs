const toBridge = async ({ click, until, tick }) => { await click('#ftl-go'); await until(() => !!document.querySelector('.launch button:not([disabled])')); await tick(20); };
const toMenu = async (a) => { await toBridge(a); await a.click('.launch button'); await a.until(() => !!document.querySelector('.plunge')); await a.tick(15); await a.click('.plunge'); await a.until(() => !!document.querySelector('.sheet.start')); };
export const SCENES = {
  /** The loading screen, the jump, and the arrival on the bridge. */
  async ftl(a) { await a.sharp(a.c.sharp ?? a.c.ratio); await a.tick(5); await a.filmFor(1.2); await a.click('#ftl-go'); a.marks.push({ go: a.frame() }); await a.filmFor(6); },
  /** The bridge with nobody calling yet, then the launch and the whole drop. */
  async drop(a) { await toBridge(a); await a.tick(40); await a.filmFor(a.c.still ?? 1); a.marks.push({ launch: a.frame() }); await a.click('.launch button'); await a.filmFor(a.c.long ?? 14.4); },
  /** A call comes in, the code goes in, the tile gets tapped, and the camera leaves for the monitor. */
  async call(a) {
    const { game, page, c, until } = a, id = c.id ?? 'laser';
    await toMenu(a); await game((n) => window.CAM.seed(n), c.seed); await a.click('.begin'); await a.tick(10);
    await game(([id, who]) => { const g = window.shift; g.active.stratagemId = id; g.active.diver = who; g.version++; g.onEvent?.('dead-key'); }, [id, c.who ?? 'Axeboy']); await a.tick(4);
    const cdp = await page.context().newCDPSession(page), mid = (s) => page.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, s);
    const down = async (s) => { const [x, y] = await mid(s); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); }, up = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await a.filmFor(1.6); const code = await game(() => { const W = { 0: 'up', 90: 'right', 180: 'down', 270: 'left' }; return [...document.querySelectorAll('.readout .arrows span path')].map((p) => W[p.getAttribute('transform').match(/\d+/)[0]]); });
    a.marks.push({ code, at: a.frame() });
    for (const k of code) { await down(`.key.${k}`); await a.filmFor(0.1); await up(); await a.filmFor(0.1); }
    a.marks.push({ read: a.frame() }); await a.filmFor(0.5);
    await page.evaluate((id) => { const s = document.querySelector('.strip'), t = document.querySelector(`.tile[data-id=${id}]`); window.TO = t.offsetLeft - s.clientWidth / 2 + t.offsetWidth / 2; window.FROM = s.scrollLeft; s.style.scrollSnapType = 'none'; }, id);
    await a.filmFor(0.6, (t) => page.evaluate((k) => { const e = 1 - (1 - k) ** 3; document.querySelector('.strip').scrollLeft = window.FROM + (window.TO - window.FROM) * e; }, Math.min(1, t / 0.55)));
    a.marks.push({ tap: a.frame() }); await down(`.tile[data-id=${id}]`); await a.filmFor(0.07); await up(); await until(() => !!window.shift.run); await game(() => { window.PILOT.takeOver(window.shift, 'auto'); }); await a.filmFor(c.tail ?? 1.5);
  },
};
