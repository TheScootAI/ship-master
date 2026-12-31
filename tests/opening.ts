// Measures how long each place takes to open the first time. Used by tests/opening.mjs. Not part of the game.
import { polish } from '../src/scene/contact';
import { Stage, placesFor, type Place } from '../src/scene/stage';
import { Game } from '../src/game/game';
import { LiftRun } from '../src/game/lift';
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
const ratio = +(new URLSearchParams(location.search).get('ratio') ?? 2);
w.begin = async () => {
  const from = performance.now();
  stage = await Stage.open(canvas, () => {});
  stage.resize(390, 763, { x: 0, y: 60, w: 390, h: 300 }, ratio);
  const made = performance.now(); w.stage = stage;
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
/** Frank docks: how long each frame of that takes until the chip is done with it. `ready` builds everything before, as during the call and while they get on board. */
w.home = async (ready: boolean) => {
  const squad = { squad: ['Axeboy', 'Almo', 'UncleBob', 'Firo-Argent'], deeds: [] }, run = new LiftRun('standard', 2, squad), before: number[] = [], frames: number[] = [], was = { ...count }, made: number[] = [];
  if (ready) {
    const seat = new LiftRun('standard', 1, squad), spot = stage.room as unknown as { near: number };
    for (const near of [0, 1]) { // in your seat, and with the monitor filling the view
      spot.near = near;
      for (;;) { const a = performance.now(); if (!stage.homeAhead(seat)) break; await settle(); before.push(performance.now() - a); }
    }
    spot.near = 0;
  }
  const early = count.pipelines - was.pipelines, from = performance.now(); let dark = 0;
  for (;;) {
    const a = performance.now(), n = count.pipelines, at = stage.bringHome(run, 0.05, false, true);
    if (at === 'over') break;
    if (at === 'dock') { if (!dark) dark = a - from; await stageDone(); frames.push(performance.now() - a); made.push(count.pipelines - n); } else await settle();
    await new Promise((r) => requestAnimationFrame(r));
  }
  const sorted = [...frames].sort((x, y) => y - x).map(Math.round);
  return { ready, stepsBefore: before.length, longestBefore: Math.round(Math.max(0, ...before)), pipelinesBefore: early, darkBefore: Math.round(dark), frames: frames.length, middle: sorted[sorted.length >> 1], worst: sorted.slice(0, 8).join('/'), over100: sorted.filter((f) => f > sorted[sorted.length >> 1] + 100).length, pipelinesDocking: made.reduce((x, y) => x + y, 0), all: Math.round(performance.now() - from) };
};
const stageDone = async () => { const { device } = (stage as unknown as { renderer: { backend: { device?: GPUDevice } } }).renderer.backend; await device?.queue.onSubmittedWorkDone(); await settle(); };
/** What one finished frame costs the chip, for the bridge, Frank's flight, a few rooms with and without a polished floor, and the ship from outside. */
w.cost = async () => {
  const s = stage as unknown as { show(v: unknown): void; roomView: unknown; openBerth(): { docking: { resize(w: number, h: number): void; update(t: number): void }; view: unknown }; view: unknown; place: string; floors: { autoUpdate: boolean }[]; frank: { draw(r: unknown): void }; renderer: unknown };
  const time = async (draw: (i: number) => void) => { const all: number[] = []; for (let i = 0; i < 9; i++) { const a = performance.now(); draw(i); await stageDone(); all.push(performance.now() - a); } return Math.round(all.sort((x, y) => x - y)[4]); };
  const out: Record<string, number> = {};
  out.bridge = await time(() => stage.draw(0.03, false, false, null));
  stage.warmUp('frank'); await stageDone(); out.frank = await time(() => { s.place = 'frank'; s.frank.draw(s.renderer); s.show(s.view); });
  stage.warmUp('bay'); await stageDone(); out.bay = await time(() => { s.place = 'bay'; s.show(s.view); });
  for (const place of ['hall', 'gym', 'silo', 'range'] as const) { // with what the floor reflects, and without
    stage.warmUp(place); await stageDone(); const look = () => { s.place = place; s.show(s.view); }, was = polish.value;
    out[place] = await time(look); polish.value = 0; for (const o of s.floors) o.autoUpdate = false; out[`${place} dull`] = await time(look); polish.value = was; for (const o of s.floors) o.autoUpdate = true;
  }
  const { docking, view } = s.openBerth(); docking.resize(390, 763);
  for (const t of [0.5, 2, 4, 6, 8]) out[`dock ${t}`] = await time(() => { docking.update(t); s.show(view); });
  return out;
};
/** Whether the list in stage.ts still knows where every mini-game is played. */
w.lost = () => STRATAGEMS.filter((s) => Game.playable(s)).filter((s) => {
  const g = new Game('standard', 1); g.practice(s.id);
  const run = g.run ?? g.load ?? g.cart ?? g.drill ?? g.rearm ?? g.wire ?? g.mines ?? g.clone ?? g.pack ?? g.pedal ?? g.stink ?? g.race ?? g.confetti ?? g.stash ?? g.flyby ?? g.core ?? g.fluid ?? g.spin ?? g.fold ?? g.fling ?? g.sheet ?? g.cram ?? g.spear ?? g.feed;
  return stage.missing(run!) !== placesFor(s.minigame)[0];
}).map((s) => s.id);
w.ready = true;
