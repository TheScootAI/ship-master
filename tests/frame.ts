// Counts what one frame of every mini-game asks of the page and of the graphics chip. Used by tests/frame.mjs. Not part of the game.
import { Stage } from '../src/scene/stage';
import { Game } from '../src/game/game';
import { STRATAGEMS } from '../src/game/stratagems';

const n = { draws: 0, tris: 0, passes: 0, dots: 0, shadow: 0, bytes: 0, writes: 0, pipelines: 0, groups: 0, buffers: 0 };
const sizes = new WeakMap<object, [number, number, number]>();
const late: string[] = [];
if (typeof GPUDevice !== 'undefined') {
  const d = GPUDevice.prototype as any, wrap = (o: any, name: string, f: (args: any[], out: any) => void) => { const was = o[name]; if (was) o[name] = function (...a: any[]) { const out = was.apply(this, a); f(a, out); return out; }; };
  wrap(d, 'createRenderPipeline', ([o]) => { n.pipelines++; late.push(o.label ?? ''); }); wrap(d, 'createRenderPipelineAsync', ([o]) => { n.pipelines++; late.push(o.label ?? ''); });
  wrap(d, 'createBindGroup', () => { n.groups++; }); wrap(d, 'createBuffer', () => { n.buffers++; });
  wrap(d, 'createTexture', ([o], t) => { const s = o.size; sizes.set(t, [s.width ?? s[0], s.height ?? s[1] ?? 1, o.sampleCount ?? 1]); });
  const view = GPUTexture.prototype.createView; GPUTexture.prototype.createView = function (...a) { const v = view.apply(this, a); sizes.set(v, [this.width, this.height, this.sampleCount]); return v; };
  wrap(GPUQueue.prototype, 'writeBuffer', ([, , data, , size]) => { n.writes++; n.bytes += size ?? data.byteLength; });
  const begin = GPUCommandEncoder.prototype.beginRenderPass;
  GPUCommandEncoder.prototype.beginRenderPass = function (o) {
    n.passes++; const c = [...o.colorAttachments][0]?.view, s = sizes.get((c ?? o.depthStencilAttachment!.view) as object);
    if (s) { if (c) n.dots += s[0] * s[1]; else n.shadow += s[0] * s[1]; }
    return begin.call(this, o);
  };
  for (const p of [GPURenderPassEncoder.prototype, GPURenderBundleEncoder.prototype] as any[]) {
    for (const name of ['draw', 'drawIndexed']) p[name] = function (v: number, i = 1) { n.draws++; n.tris += (v / 3) * i; }; // counted, and not drawn: only the page's own work takes time here
  }
}
const w = window as unknown as Record<string, unknown>, canvas = document.getElementById('c') as HTMLCanvasElement, ask = new URLSearchParams(location.search);
let stage: Stage;
const chip = async () => { const { device } = (stage as any).renderer.backend; await device?.queue.onSubmittedWorkDone(); while (stage.waiting) await new Promise((r) => setTimeout(r, 2)); };
w.begin = async () => { stage = await Stage.open(canvas, () => {}); stage.resize(390, 763, { x: 0, y: 60, w: 390, h: 300 }, +(ask.get('ratio') ?? 2)); w.stage = stage; for (let i = 0; i < 4; i++) stage.draw(0.03, false, false, null); await chip(); };
w.list = () => STRATAGEMS.filter((s) => Game.playable(s)).map((s) => s.id);
const most = (l: number[], q: number) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * q)];
const jobOf = (g: Game) => g.run ?? g.load ?? g.cart ?? g.drill ?? g.rearm ?? g.wire ?? g.mines ?? g.clone ?? g.pack ?? g.pedal ?? g.stink ?? g.race ?? g.confetti ?? g.stash ?? g.flyby ?? g.core ?? g.fluid ?? g.spin ?? g.fold ?? g.fling ?? g.sheet ?? g.cram ?? g.sew ?? g.spear ?? g.pump ?? g.bell ?? g.feed ?? g.seek ?? g.zero ?? g.prism ?? g.stow ?? g.frank ?? g.ferry;
/** Plays one mini-game without touching it, `seconds` of it, and says what a frame of it takes: the middle one and the worst. */
w.play = async (id: string, seconds = 6, every = 1 / 30) => {
  const g = new Game('standard', 7), rows: (typeof n & { js: number; rules: number })[] = [];
  if (id !== 'bridge') { if (id === 'ferry') g.practiceFerry(); else g.practice(id); for (let i = 0; i < 400 && !stage.prepare(jobOf(g)!); i++) await chip(); }
  for (let i = 0; i < 40; i++) stage.draw(0.1, false, false, jobOf(g) ?? null);
  await chip();
  const made = { ...n }; late.length = 0;
  for (let t = 0; t < seconds; t += every) {
    const job = jobOf(g); if (id !== 'bridge' && !job) break;
    const was = { ...n }, a = performance.now();
    for (let k = 0; k < every * 60; k++) g.advance(1 / 60);
    const b = performance.now(), now = jobOf(g); if (id !== 'bridge' && !now) break;
    stage.draw(every, false, false, now ?? null);
    const c = performance.now(), row = { ...n, js: c - b, rules: b - a };
    for (const k of Object.keys(was) as (keyof typeof n)[]) row[k] -= was[k];
    rows.push(row); await chip();
  }
  const mid = (k: keyof (typeof rows)[0], q = 0.5) => most(rows.map((r) => r[k]), q);
  return { id, frames: rows.length, js: +mid('js').toFixed(1), js95: +mid('js', 0.95).toFixed(1), rules: +mid('rules').toFixed(2), draws: mid('draws'), ktris: Math.round(mid('tris') / 1000), passes: mid('passes'), mdots: +(mid('dots') / 1e6).toFixed(2), shadow: +(mid('shadow') / 1e6).toFixed(2), kb: Math.round(mid('bytes') / 1024), writes: mid('writes'), groups: rows.reduce((s, r) => s + r.groups, 0), buffers: rows.reduce((s, r) => s + r.buffers, 0), late: n.pipelines - made.pipelines, lateAt: rows.flatMap((r, i) => (r.pipelines ? [`${(i * every).toFixed(1)}:${r.pipelines}`] : [])).join(' '), names: late.slice(0, 12).join('|') };
};
w.ready = true;
