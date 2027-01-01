// What gets its shaders only while a mini-game is on: node tests/late.mjs [id,id]. Needs npm run dev -- --port 4602. All of them take 10 minutes.
// Each of those stops the picture. Plays every mini-game to its end and back to the console without touching it, and says when one was made and for what.
// It also says when the number of lights in a room changes, because then every shader in it is made anew. (Two rooms changing places in the list is nothing.)
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const args = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-surface'];
const b = await chromium.launch({ args, executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium' });
const data = JSON.parse(readFileSync('src/data/stratagems.json', 'utf8')); const ids = (process.argv[2] ?? 'all') === 'all' ? data.map((s) => s.id) : process.argv[2].split(',');
await Promise.all([0, 1, 2, 3].map(async (w) => { for (let k = w; k < ids.length; k += 4) { const id = ids[k];
  const page = await b.newPage({ viewport: { width: 390, height: 763 } });
  page.on('pageerror', e => console.log(id, 'ERR', e.message.slice(0, 200)));
  await page.goto('http://localhost:4602/tests/frame.html?ratio=1'); await page.waitForFunction(() => window.ready); await page.evaluate(() => window.begin());
  const out = await page.evaluate(async (id) => {
    const { Game } = await import('/src/game/game.ts'), s = window.stage, r = s.renderer, chip = async () => { do await new Promise((z) => setTimeout(z, 1)); while (s.waiting); };
    const g = new Game('standard', 7); if (id === 'frank') g.practiceFrank(); else if (id === 'ferry') g.practiceFerry(); else g.practice(id);
    const jobs = ['run', 'load', 'cart', 'drill', 'rearm', 'wire', 'mines', 'clone', 'pack', 'pedal', 'stink', 'race', 'confetti', 'stash', 'flyby', 'core', 'fluid', 'spin', 'fold', 'fling', 'sheet', 'cram', 'sew', 'spear', 'pump', 'bell', 'feed', 'seek', 'zero', 'prism', 'stow', 'frank', 'ferry', 'lift'], job = () => { for (const k of jobs) if (g[k]) return g[k]; return null; };
    for (let i = 0; i < 400 && !s.prepare(job()); i++) await chip();
    for (let i = 0; i < 40; i++) s.draw(0.1, false, false, job()); await chip();
    const lines = []; let now = []; const was = GPUDevice.prototype.createRenderPipeline; GPUDevice.prototype.createRenderPipeline = function (o) { now.push(o.label); return was.call(this, o); };
    const seen = () => { const m = new Map(); for (const sc of [s.room.scene, s.field.scene, ...[...s.standing.values()].flatMap((x) => (x.room.scene ? [x.room.scene] : []))]) sc.traverse((o) => { if (o.material) for (const y of [o.material].flat()) if (!m.has(y.id)) m.set(y.id, o); }); return m; };
    let after = 0, decidedAt = null; const t0 = performance.now();
    for (let t = 0; t < 200 && after < 45; t += 1 / 15) {
      for (let k = 0; k < 4; k++) g.advance(1 / 60);
      const j = job(); if (j?.ready && j.salute) j.salute(); if (!j) after++; const dec = j && (j.ended || j.told); if (dec && decidedAt === null) decidedAt = t;
      const a = performance.now(); s.draw(1 / 15, false, false, j); const js = performance.now() - a;
      { let n = 0; const sc = [...s.standing.values()].filter((x) => x.room.scene).map((x) => { let n = 0; x.room.scene.traverseVisible((o) => { if (o.isLight) n++; }); return n; }).join('/') + '+' + (() => { let n = 0; s.field.scene.traverseVisible((o) => { if (o.isLight) n++; }); return n; })(); if (sc !== window.was_) { if (window.was_) lines.push(`   ${t.toFixed(1)} s lights ${window.was_} -> ${sc}`); window.was_ = sc; } }
      if (now.length && decidedAt === null) { lines.push(`   ${t.toFixed(1)} s playing: ${now.length} made, js ${js.toFixed(0)}`); now = []; } else if (now.length) { const m = seen(); lines.push(`   ${t.toFixed(1)} s ${!j ? 'WAY BACK' : dec ? 'RESULT' : 'playing'} js ${js.toFixed(0)}: ${now.map((l) => { const i = +l.split('_').pop(), o = m.get(i), chain = []; for (let q = o; q; q = q.parent) chain.push(q.name || q.type); return `${l.replace('renderPipeline_', '')}<${chain.slice(0, 4).join('<')}${o?.geometry ? ' ' + o.geometry.type + ':' + (o.geometry.attributes.position?.count ?? 0) : ''}`; }).join('; ')}`); now = []; }
      
      await chip();
      if (performance.now() - t0 > 150000) { lines.push('   out of time'); break; }
    }
    return `${id}: decided at ${decidedAt?.toFixed(1)}\n${lines.join('\n')}`;
  }, id).catch((e) => `${id} FAILED ${e.message.slice(0, 300)}`);
  console.log(out); await page.close(); } }));
await b.close();
