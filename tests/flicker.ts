// Looks for dots that are no color at all, or far too bright. The glow smears one such dot over half the screen, for one frame. Used by tests/flicker.mjs. Not part of the game.
import { Stage } from '../src/scene/stage';
import { Game } from '../src/game/game';
import { STRATAGEMS } from '../src/game/stratagems';

const w = window as unknown as Record<string, unknown>, canvas = document.getElementById('c') as HTMLCanvasElement, ask = new URLSearchParams(location.search);
let stage: Stage;
const S = () => stage as any;
const chip = async () => { const { device } = S().renderer.backend; await device?.queue.onSubmittedWorkDone(); while (stage.waiting) await new Promise((r) => setTimeout(r, 2)); };
const page = () => new Promise(requestAnimationFrame);
w.begin = async () => { stage = await Stage.open(canvas, () => console.warn('graphics lost')); stage.resize(390, 763, { x: 0, y: 60, w: 390, h: 300 }, +(ask.get('ratio') ?? 1)); w.stage = stage; for (let i = 0; i < 2; i++) { await page(); stage.draw(0.03, false, false, null); } await chip(); };
w.list = () => STRATAGEMS.filter((s) => Game.playable(s)).map((s) => s.id);
const jobOf = (g: Game) => g.run ?? g.load ?? g.cart ?? g.drill ?? g.rearm ?? g.wire ?? g.mines ?? g.clone ?? g.pack ?? g.pedal ?? g.stink ?? g.race ?? g.confetti ?? g.stash ?? g.flyby ?? g.core ?? g.fluid ?? g.spin ?? g.fold ?? g.fling ?? g.sheet ?? g.cram ?? g.sew ?? g.spear ?? g.pump ?? g.bell ?? g.feed ?? g.seek ?? g.zero ?? g.prism ?? g.stow ?? g.frank ?? g.ferry;
const half = (h: number) => { const e = (h >> 10) & 31, f = h & 1023, s = h & 0x8000 ? -1 : 1; return e === 31 ? (f ? NaN : s * Infinity) : e ? s * 2 ** (e - 15) * (1 + f / 1024) : s * 2 ** -14 * (f / 1024); };
/** Every dot of the picture as it is before the glow. */
const look = async () => {
  const name = S().place, at = name === 'field' ? stage.field : S()[name], target = name === 'frank' ? at.picture : S().passes.get(at.scene).renderTarget;
  const { width: W, height: H } = target, px = await S().renderer.readRenderTargetPixelsAsync(target, 0, 0, W, H) as Uint16Array, row = Math.ceil(W * 8 / 256) * 32;
  let nan = 0, most = 0, sum = 0, least = 0, where = '';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
    const v = px instanceof Uint16Array ? half(px[y * row + x * 4 + c]) : px[y * row + x * 4 + c];
    if (!Number.isFinite(v)) { if (!nan++) where = `${x},${y}`; } else { if (v > most) { most = v; if (!nan) where = `${x},${y}`; } if (v < least) least = v; sum += v; }
  }
  return { nan, most: +most.toFixed(1), least: +least.toFixed(2), mean: +(sum / (W * H * 3)).toFixed(4), where };
};
w.play = async (id: string, frames = 40, every = 0.21) => {
  const g = new Game('standard', 7), rows: (Awaited<ReturnType<typeof look>> & { t: number })[] = [];
  if (id === 'frank') g.practiceFrank(); else if (id === 'ferry') g.practiceFerry(); else g.practice(id);
  for (let i = 0; i < 600 && !stage.prepare(jobOf(g)!); i++) { await chip(); await page(); }
  for (let i = 0; i < 40; i++) stage.room.zoom(true, 0.1, false, stage.feedMap);
  let t = 0;
  for (let f = 0; f < frames; f++) {
    for (let k = 0; k < Math.round(every * 60); k++) g.advance(1 / 60);
    t += every;
    const job = jobOf(g); if (!job) break;
    await page(); stage.draw(1 / 30, false, false, job); await chip();
    rows.push({ t: +t.toFixed(2), ...(await look()) });
  }
  return rows;
};
/** The canvas as it is on the page, small. */
const small = document.createElement('canvas'); small.width = 98; small.height = 191;
const seen = async () => { // by way of a file: without a graphics chip, a copy straight from the canvas is black
  const url = canvas.toDataURL(), c = small.getContext('2d', { willReadFrequently: true })!, file = new Image(); file.src = url; await file.decode(); c.drawImage(file, 0, 0, 98, 191); return c.getImageData(0, 0, 98, 191).data; };
const far = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let most = 0, sum = 0; for (let i = 0; i < a.length; i++) if (i % 4 < 3) { const d = Math.abs(a[i] - b[i]); if (d > most) most = d; sum += d; } return [most, +(sum / (a.length * 0.75)).toFixed(2)]; };
/**
 * Stands still in one mini-game after another while the place for the next one is built and the oldest is taken down, as the game does once a
 * mini-game has been decided. Nothing moves, so whatever changes in the picture is a flicker.
 */
w.visit = async (ids: string[]) => {
  const found: string[] = [], { device } = S().renderer.backend; let now = '', light = 0;
  device?.addEventListener('uncapturederror', (e: any) => found.push(`${now}: ${e.error.message.slice(0, 400)}`));
  for (const [n, id] of ids.entries()) {
    const g = new Game('standard', 7), after = new Game('standard', 7), next = ids[n + 1]; if (id === 'frank') g.practiceFrank(); else if (id === 'ferry') g.practiceFerry(); else g.practice(id);
    for (let i = 0; i < 600 && !stage.prepare(jobOf(g)!); i++) { await chip(); await page(); }
    for (let i = 0; i < 40; i++) stage.room.zoom(true, 0.1, false, stage.feedMap);
    for (let k = 0; k < 150; k++) g.advance(1 / 60);
    const job = jobOf(g)!, draw = async () => { await page(); stage.draw(0, false, false, job); return seen(); };
    for (let i = 0; i < 4; i++) stage.draw(1, false, false, job);
    now = `${id}, standing still`; let was = await draw(), calm = 0, worst = 0; await chip();
    for (let i = 0; i < 4; i++) { const p = await draw(); calm = Math.max(calm, far(was, p)[1]); was = p; await chip(); }
    if (!next) break;
    after.practice(next); 
    const places = (w.placesOf as (r: unknown) => string[])(jobOf(after)!);
    now = `${id}, after ${places} was built (${[...S().standing.keys()]})`;
    stage.warmUp(places[0] as never); await chip(); await draw(); // the first picture afterwards goes over what that drew
    for (let i = 0; i < 4; i++) {
      const p = await draw(), [most, mean] = far(was, p);
      if (mean > calm * 2 + 0.6) found.push(`${now}: ${mean} on average, ${most} at most, usually ${calm}`);
      worst = Math.max(worst, mean); was = p; await chip();
    }
    light += was.reduce((a, b, i) => a + (i % 4 < 3 ? b : 0), 0);
    console.info(`${id}: then ${places}, usually ${calm}, worst ${worst}, brightness ${(was.reduce((a, b) => a + b, 0) / was.length).toFixed(1)}`);
  }
  if (!light) found.push('every picture was black, so this says nothing');
  return found;
};
/** Frame after frame, as fast as a phone draws them: what lights up or goes dark for one frame and then is as it was. `wide` is the flash, 0 to 255; `much` is only one square of 12 dots, and there anything that moves counts too. */
w.film = async (id: string, from = 3, frames = 60, keep = false) => {
  const g = new Game('standard', 7), found: { t: number; much: number; wide: number; at: string; shots?: string[] }[] = []; if (id === 'frank') g.practiceFrank(); else if (id === 'ferry') g.practiceFerry(); else g.practice(id);
  for (let i = 0; i < 600 && !stage.prepare(jobOf(g)!); i++) { await chip(); await page(); }
  for (let i = 0; i < 40; i++) stage.room.zoom(true, 0.1, false, stage.feedMap);
  for (let k = 0; k < from * 60 && jobOf(g); k++) { g.advance(1 / 60); if (k % 15 === 0 && jobOf(g)) { await page(); stage.draw(0.25, false, false, jobOf(g)); await chip(); } }
  const three: Float32Array[] = [], urls: string[] = [], W = 32, H = 63;
  for (let f = 0; f < frames; f++) {
    g.advance(1 / 60); const job = jobOf(g); if (!job) break;
    await page(); stage.draw(1 / 60, false, false, job); const p = await seen(), cells = new Float32Array(W * H); await chip();
    for (let y = 0; y < H * 3; y++) for (let x = 0; x < W * 3; x++) { const i = (y * 98 + x) * 4; cells[((y / 3) | 0) * W + ((x / 3) | 0)] += (p[i] + p[i + 1] + p[i + 2]) / 27; }
    three.push(cells); if (keep) urls.push(canvas.toDataURL());
    if (three.length > 3) { three.shift(); if (keep) urls.shift(); }
    if (three.length < 3) continue;
    let much = 0, at = '';
    for (let i = 0; i < W * H; i++) { const a = three[1][i] - three[0][i], b = three[1][i] - three[2][i]; if (a * b > 0) { const d = Math.min(Math.abs(a), Math.abs(b)); if (d > Math.abs(much)) { much = Math.sign(a) * d; at = `${(i % W) * 12},${((i / W) | 0) * 12}`; } } }
    let wide = 0; // the same in squares of 96: what moves fast hardly shows there, and a flash does
    for (let y = 0; y < H - 7; y += 4) for (let x = 0; x < W - 7; x += 4) { let a = 0, b = 0; for (let j = 0; j < 64; j++) { const i = (y + (j >> 3)) * W + x + (j & 7); a += three[1][i] - three[0][i]; b += three[1][i] - three[2][i]; } if (a * b > 0) wide = Math.max(wide, Math.min(Math.abs(a), Math.abs(b)) / 64); }
    found.push({ t: +(from + f / 60).toFixed(2), much: +much.toFixed(1), wide: +wide.toFixed(1), at, ...(keep && { shots: [...urls] }) });
  }
  return found.sort((a, b) => b.wide - a.wide).slice(0, keep ? 1 : 6);
};
w.placesOf = (run: unknown) => { const built = S().built; S().built = new Set(); const p = stage.missing(run as never); S().built = built; return p ? [p] : []; };
w.ready = true;
