// Draws chosen moments of a laser run the same way every time, so a change can be compared shot for shot.
// Used by tests/look.mjs on the development server. Not part of the game.
import { LaserRun } from '../src/game/laser';
import type { DifficultyId } from '../src/game/config';
import { Stage } from '../src/scene/stage';

interface Shot { w: number; h: number; ratio: number; level: DifficultyId; seed: number; steer: 'auto' | 'none'; times: number[]; leave?: boolean }

let stage: Stage | null = null;

/** Steers like a decent player: to the nearest bot, going around the divers. */
function steer(run: LaserRun): void {
  const { laser: l } = run;
  const next = run.bots.filter((b) => b.diedAt === null && run.divers.every((d) => d.burnedAt !== null || Math.hypot(b.x - d.x, b.y - d.y) > run.rules.radius + 1.5))
    .sort((a, b) => Math.hypot(a.x - l.x, a.y - l.y) - Math.hypot(b.x - l.x, b.y - l.y))[0];
  if (next) run.aimAt(next.x, next.y);
}

async function shoot(s: Shot): Promise<string[]> {
  const canvas = document.createElement('canvas');
  document.body.replaceChildren(canvas);
  stage?.close();
  stage = await Stage.open(canvas, () => console.log('graphics lost'));
  const land = s.w > s.h;
  stage.resize(s.w, s.h, land ? { x: 0, y: 0, w: s.w * 0.55, h: s.h } : { x: 0, y: 0, w: s.w, h: s.h * 0.27 }, s.ratio);
  const run = new LaserRun(s.level, s.seed, 'Axeboy', land), out: string[] = [];
  stage.warmUp();
  for (let i = 0; i < 6; i++) { stage.draw(1 / 30, false, false, null); await new Promise((f) => setTimeout(f, 60)); } // let shaders build
  const last = Math.max(...s.times);
  let since = 0;
  for (let tick = 0; tick <= Math.round(last * 60); tick++) {
    if (tick) { if (s.steer === 'auto') steer(run); run.step(); since += 1 / 60; }
    const wanted = s.times.some((t) => Math.round(t * 60) === tick);
    const inside = s.leave ? !run.over : true;
    if (!wanted && since < 0.05) continue;
    if (wanted) {
      await new Promise(requestAnimationFrame); // three.js draws each scene once per page frame
      stage.draw(since, false, false, inside ? run : null);
      out.push(canvas.toDataURL('image/png'));
    } else { // keep things moving between shots without drawing them
      stage.room.zoom(inside, since, false, stage.feedMap);
      if (inside) stage.field.update(run, false);
    }
    since = 0;
  }
  return out;
}

Object.assign(window, { shoot, ready: true });
