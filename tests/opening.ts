// Measures how long each place takes to open the first time. Used by tests/opening.mjs. Not part of the game.
import { Stage, placesFor, type Place } from '../src/scene/stage';
import { Game } from '../src/game/game';
import { STRATAGEMS } from '../src/game/stratagems';

const count = { modules: 0, pipelines: 0, chars: 0 }, seen = new Set<string>();
if (typeof GPUDevice !== 'undefined') {
  const d = GPUDevice.prototype, mod = d.createShaderModule, pipe = d.createRenderPipeline, later = d.createRenderPipelineAsync;
  d.createShaderModule = function (o) { count.modules++; count.chars += o.code.length; seen.add(o.code); return mod.call(this, o); };
  d.createRenderPipeline = function (o) { count.pipelines++; return pipe.call(this, o); };
  d.createRenderPipelineAsync = function (o) { count.pipelines++; return later.call(this, o); };
}
const canvas = document.getElementById('c') as HTMLCanvasElement;
let stage: Stage;
const w = window as unknown as Record<string, unknown>;
const settle = async () => { while (stage.waiting) await new Promise((r) => setTimeout(r, 2)); };
w.begin = async () => {
  const from = performance.now();
  stage = await Stage.open(canvas, () => {});
  stage.resize(390, 763, { x: 0, y: 60, w: 390, h: 300 }, 2);
  const made = performance.now();
  stage.draw(0, false, false, null); (stage as unknown as { wait(): void }).wait(); await settle();
  return { made: made - from, bridge: performance.now() - made, ...count, different: seen.size };
};
w.open = async (place: Place) => {
  const was = { ...count }, from = performance.now();
  stage.warmUp(place);
  const js = performance.now() - from;
  (stage as unknown as { wait(): void }).wait(); await settle();
  return { place, js: Math.round(js), chip: Math.round(performance.now() - from - js), modules: count.modules - was.modules, pipelines: count.pipelines - was.pipelines, kb: Math.round((count.chars - was.chars) / 1000) };
};
/** The same, but bit by bit from the bridge, as during a call. */
w.ahead = async (place: Place) => {
  const was = { ...count }, js: number[] = [], chip: number[] = [], from = performance.now();
  for (;;) {
    const a = performance.now();
    if (!stage.ahead([place])) break;
    const b = performance.now(); await settle(); js.push(b - a); chip.push(performance.now() - b);
    await new Promise((r) => requestAnimationFrame(r));
  }
  const most = (l: number[]) => l.map(Math.round).sort((x, y) => y - x).slice(0, 4).join('/');
  return { place, steps: js.length, js: most(js), chip: most(chip), all: Math.round(performance.now() - from), pipelines: count.pipelines - was.pipelines };
};
/** Whether the list in stage.ts still knows where every mini-game is played. */
w.lost = () => STRATAGEMS.filter((s) => Game.playable(s)).filter((s) => {
  const g = new Game('standard', 1); g.practice(s.id);
  const run = g.run ?? g.load ?? g.cart ?? g.drill ?? g.rearm ?? g.wire ?? g.mines ?? g.clone ?? g.pack ?? g.pedal ?? g.stink ?? g.race ?? g.confetti ?? g.stash ?? g.flyby ?? g.core ?? g.fluid ?? g.spin ?? g.fold ?? g.fling ?? g.sheet;
  return stage.missing(run!) !== placesFor(s.minigame)[0];
}).map((s) => s.id);
w.ready = true;
