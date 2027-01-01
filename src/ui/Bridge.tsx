import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Game } from '../game/game';
import { byId } from '../game/stratagems';
import { LiftRun } from '../game/lift';
import { launchOrder, squadPods } from '../game/squad';
import { speed } from '../speed';
import { Stage, placesFor, type Place } from '../scene/stage';

const ROOM_FRAME = 1000 / 30; // the bridge moves slowly, so it saves battery at 30 frames a second

const OPEN_AFTER = 240; // ms that the loading animation gets to come up

/** Nothing to wait for, the loading animation, a black page (before Frank comes, and after), or the ship from outside while he docks. */
export type Waiting = boolean | 'night' | 'dock' | 'dark';
/** In the breather after a delivery: seconds until the next place is built, counted from the landing of the pod and from your seat. And how long the room takes to stand still for it, in ms. */
const SETTLE = { pod: 0.45, seat: 0.2 }, HALT = 250;
/** When a worker may prepare shaders: these are the names that the speed log gives a moment (`moment`). Not in a launch, and not in a mini-game. */
const PREPARES = new Set(['menu', 'code', 'finding the tile', 'breather', 'extraction code']);
/** What to prepare, the most urgent first: what they ask for now and next, the rest of what the squad brought, the way home, and then everything else. */
function nextPlaces(g: Game): string[] {
  const of = (ids: readonly string[]) => ids.flatMap((id) => placesFor(byId.get(id)!.minigame)), calls = [g.active, ...g.requests.filter((r) => r !== g.active)].map((r) => r.stratagemId);
  const left = (g.mission.kit ?? []).filter((id) => !g.mission.asked.includes(id));
  return [...of(calls), ...of(left), 'frank', 'lift', ...of([...byId.keys()])];
}
const DARK = 380; // ms until the page is black

interface Props {
  game: Game;
  paused: boolean;
  /** The squad is still up here, so nobody has called for anything yet. */
  early: boolean;
  /** Nobody calls: they have what they came for, or they are not down yet. */
  silent: boolean;
  /** The four pods of the next squad are on their way past the windows. */
  leaving: boolean;
  /** The squad going down, while it is. The bridge moves its clock on. */
  clip: { time: number } | null;
  /** The part of the page left open, where you look out over your console. */
  view: RefObject<HTMLElement | null>;
  pulse: { kind: 'good' | 'bad' | 'slip' | null; n: number };
  /** Called with null when there are no 3D graphics here. The rest of the game still plays. */
  onStage: (stage: Stage | null) => void;
  /** Called with true when a mini-game has to wait for its place to be built, and with false when it can start. */
  onOpening: (waiting: Waiting) => void;
  /** What there is to hear while a squad is brought home. */
  onHeard: (what: 'dock-in' | 'dock-stands' | 'dock-shut') => void;
  /** How much of the 3D there is to build has been built, 0 to 1. */
  onBuilt: (part: number) => void;
}

export function Bridge({ game, paused, early, silent, leaving, clip, view, pulse, onStage, onOpening, onHeard, onBuilt }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [life, setLife] = useState(0); // goes up when the graphics chip drops us and we start over
  const live = useRef({ game, paused, early, silent, leaving, clip });
  live.current = { game, paused, early, silent, leaving, clip };

  useEffect(() => {
    let closed = false, stop = () => {};
    Stage.open(canvas.current!, () => { if (!closed) { speed.note('the graphics chip dropped us'); setLife((n) => n + 1); } }).then((s) => {
      if (closed) { s.close(); return; }
      stage.current = s;
      if (window.ftl) s.room.visit(window.ftl.planet.biome);
      onStage(s);
      stop = play(s);
    }, (e) => { console.warn('No 3D graphics:', e); if (!closed) { onStage(null); onBuilt(1); } });
    return () => { closed = true; stop(); stage.current?.close(); stage.current = null; };

    function play(s: Stage): () => void {
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      let raf = 0, last = 0, shownAt = 0, ahead = '', openAt = 0, told: Waiting = false, warmed = false, building = false, /** How fast the room moves, 0 to 1. */ pace = 1, ratio = Math.min(devicePixelRatio, 2), slow = 0, seen = '', dropped = false, fourAt = 0, moved = false, order: number[] = [], warmAt = Infinity, warming: { from: number; frames: number } | null = null;
      const cold: Place[] = [...(live.current.early ? ['drop' as const] : [])], rooms = cold.length + 1; // built before it is needed. The other places wait until you go there: all of them together are more than a phone can hold
      const layout = () => {
        moved = false;
        const v = view.current!.getBoundingClientRect();
        s.resize(innerWidth, innerHeight, { x: v.left, y: v.top, w: v.width, h: v.height }, ratio);
        seen = '';
      };
      /** What the speed log calls this moment. */
      const moment = (): string => {
        const { game: g, paused: p, early: up, silent: quiet, leaving: four, clip: film } = live.current;
        if (window.ftl && !window.ftl.ready) return 'loading screen';
        if (film) return 'drop';
        if (s.opening) return g.lift ? 'docking' : 'loading animation';
        if (g.away) return `${g.frank ? 'frank' : g.ferry ? 'ferry' : g.lift ? 'hangar lift' : g.practised ?? g.lastPick?.pickedId ?? 'game'}${p ? ' paused' : ''}`;
        if (s.room.zooming) return 'way back';
        if (four) return 'pods launching';
        if (up || p || (quiet && !g.homeward && !g.pickup)) return 'menu';
        if (g.rest !== null) return building ? 'breather, loading' : 'breather';
        return g.pickup ? (g.pickup.phase === 'code' ? 'extraction code' : 'calling Frank') : g.homeward ? 'mission done' : g.active.decodedId ? 'finding the tile' : 'code';
      };
      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        const what = moment(), { game: g } = live.current;
        if (speed.frame(now, what)) speed.visit.state = s.holds;
        // Shaders for the next places are prepared by a worker meanwhile, as much as there is time for: "load as much as possible during menu time" (Scott, January 1, 2027). Never in a mini-game.
        const may = PREPARES.has(what) && !document.hidden;
        if (may && ahead !== `${g.seed}.${g.activeId}.${what}`) { ahead = `${g.seed}.${g.activeId}.${what}`; s.ahead.want(nextPlaces(g)); }
        s.ahead.allow(may, building ? 0 : now - shownAt); shownAt = now;
        const from = performance.now();
        turn(now);
        const took = performance.now() - from;
        speed.worked(took);
        if (took > 0.8 && speed.curious(now)) s.askChip(); // only after something was drawn
      };
      const turn = (now: number) => {
        const { game: g, paused: p, early: up, silent: quiet, leaving: four, clip: film } = live.current;
        if (warming && ++warming.frames > 2) { // by now the wait for the graphics chip is over too
          onBuilt(1 - cold.length / rooms);
          const waiting = window.ftl && !window.ftl.ready; // on the loading screen there is nothing to tap yet
          warmAt = cold.length ? now + (waiting ? 0 : Math.max(120, (now - warming.from) / 2)) : Infinity; // a slow phone needs a pause, or it cannot answer a tap
          warming = null;
        }
        if (now > warmAt && !g.away && !film && !s.room.zooming && !window.ftl?.jumping) { warming = { from: performance.now(), frames: 0 }; warmAt = Infinity; s.warmUp(cold.shift()!); seen = ''; last = 0; }
        const busy = g.away || s.room.zooming || !!film; // full speed whenever you are steering or the camera flies
        const gap = now - last;
        if (moved && !s.waiting) layout(); else if (gap < (busy ? 0 : ROOM_FRAME - 4)) return;
        last = now;
        if (!film && dropped) { dropped = false; s.endDrop(); seen = ''; }
        if (film) {
          if (!dropped) dropped = true; else if (!window.tilted?.matches) film.time += Math.min(0.1, gap / 1000); // a slow phone sees all of it, only slower
          slow = gap > 30 ? slow + 1 : Math.max(0, slow - 0.5);
          if (slow > 14 && s.rich) { s.lighter(); slow = 0; } else if (slow > 14 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.75); slow = 0; layout(); }
          return s.drawDrop(film.time, Math.min(0.1, gap / 1000));
        }
        const run = g.job;
        if (run instanceof LiftRun && !s.aboard(run)) { // Frank brings them in while the hangar is built
          const tell = (w: Waiting) => { if (told === w) return; told = w; openAt = now + (w === 'dock' ? 0 : DARK); s.opening = true; onOpening(w); };
          const at = s.bringHome(run, p ? 0 : Math.min(0.1, gap / 1000), still, (told === 'dark' || told === 'night') && now >= openAt, onHeard);
          if (at === 'over') { // too much for this phone? Then a softer picture from here on
            if (s.cost > 34) while (s.rich) s.lighter();
            if (s.cost > 34 && ratio > 0.7) { ratio = Math.max(0.7, ratio * Math.sqrt(28 / s.cost)); layout(); }
            s.cost = slow = 0; s.opening = false; told = false; onOpening(false); s.draw(0, still, p, null);
          } else tell(at === 'dock' ? 'dock' : told === 'dock' || told === 'dark' ? 'dark' : 'night');
          seen = '';
          return;
        }
        if (run && (s.opening || s.missing(run))) {
          if (s.waiting) return; // the bridge stays as it is under the animation
          // The desk drops away and the animation comes up first, because the page can do nothing else while it builds.
          if (!s.opening) { s.opening = true; openAt = now + (still ? 100 : OPEN_AFTER); onOpening(true); }
          else if (now >= openAt && !s.room.zooming) { // first all the way back from the game before it
            openAt = now + 80; // a few frames for the graphics chip between two places
            if (s.prepare(run)) {
              // Too much for this phone? Then a softer picture from the start, because a new size on the way there would stop the camera.
              if (s.cost > 34) while (s.rich) s.lighter();
              if (s.cost > 34 && ratio > 0.7) { ratio = Math.max(0.7, ratio * Math.sqrt(28 / s.cost)); layout(); s.draw(0, still, p, null); }
              s.cost = slow = 0;
              s.opening = false; onOpening(false);
            }
          }
          seen = '';
          s.draw(Math.min(0.1, gap / 1000), still, p, null);
          return;
        }
        if (s.opening) { s.opening = false; told = false; onOpening(false); }
        // A room is put together in the breather after a delivery, while nothing moves, or else behind the loading animation, after the right pick. Never ahead of that while the picture shows (the worker in ahead.ts may): on Scott's iPhone the steps of one
        // room stopped it six times, for up to 1.5 s each, right while the pods went past the windows (December 31, 2026). Before that it was in the codes, and
        // before that in the last seconds of a mini-game, and while Frank was on the phone. So his flight waits for the animation too, and the way home for the dark.
        const calm = g.rest !== null && !p && g.miniGames && s.room.seated && !g.drops.length && g.rest > SETTLE.seat && g.seconds - (g.landed?.landsAt ?? -9) > SETTLE.pod;
        const due = calm ? s.unbuilt(placesFor(byId.get(g.active.stratagemId)!.minigame)) : null, soon = due && s.quick(due) ? due : null;
        if (building && s.waiting) return; // the room stands still, and so does its picture
        building = !!soon; s.preparing = building; // the next call waits for that
        pace = Math.max(0, Math.min(1, pace + (building ? -gap : gap) / HALT));
        if (soon && (pace === 0 || still)) { s.build(soon); seen = ''; slow = 0; }
        const state = `${g.seed}.${g.version}.${g.activeId}.${up}.${quiet}`;
        const resting = (p || still) && !s.room.zooming && !(g.away && !p) && !(g.drops.length > 0 && !p) && !four;
        if (resting && seen === state) return;
        seen = resting ? state : '';
        s.room.setBeams(up ? [] : [
          ...(quiet || g.rest !== null ? [] : g.requests).map((r) => ({ id: r.id + g.seed, beam: byId.get(r.stratagemId)!.beam, x: r.x, active: r.id === g.activeId })),
          ...(g.pickup && g.pickup.phase !== 'code' ? [{ id: -9, beam: 'yellow' as const, x: 0.5, active: true }] : []),
          ...g.drops.map((d) => ({ id: d.requestId + g.seed, beam: d.beam, x: d.x, active: true })),
        ]);
        if (!four) fourAt = 0; else if (!fourAt) { fourAt = now; order = launchOrder(); }
        const next = four ? squadPods((now - fourAt) / 1000, order) : [];
        s.room.setPods([...next, ...g.drops.map((d) => ({
          id: d.requestId + g.seed, color: byId.get(d.stratagemId)!.pod!, x: d.x, fall: (g.seconds - d.launchedAt) / (d.landsAt - d.launchedAt),
        }))], still);
        if (warmAt === Infinity && !warmed) { warmed = true; if (cold.length) warmAt = now + 120; onBuilt(1 / rooms); } // the bridge first, then the shaders it will need
        // Struggling phones get a softer picture instead of a slower one. A new size wipes the canvas, so draw right after.
        slow = s.waiting ? 0 : gap > (busy ? 30 : 55) ? slow + 1 : Math.max(0, slow - 0.5);
        if (slow > 14 && s.rich) { s.lighter(); slow = 0; } // the soft shadows go first
        else if (slow > 14 && ratio > 0.7 && !(s.room.turned && s.room.zooming)) { ratio = Math.max(0.7, ratio * 0.75); slow = 0; layout(); }
        s.draw(Math.min(0.1, gap / 1000) * (run ? 1 : pace), still, p, run);
      };
      const lean = (e: PointerEvent) => { if (e.pointerType === 'mouse') s.room.lookToward((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1); };
      layout();
      const move = () => { moved = !window.tilted?.matches; }; // a phone on its side shows none of this, so it stays as it was. A new size wipes the page, and this comes after the frame has been drawn: the next one does it, and draws right after
      const ro = new ResizeObserver(move);
      ro.observe(view.current!);
      addEventListener('resize', move);
      addEventListener('pointermove', lean);
      raf = requestAnimationFrame(frame);
      return () => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('resize', move); removeEventListener('pointermove', lean); };
    }
  }, [view, onStage, onOpening, onHeard, onBuilt, life]);

  useEffect(() => { if (pulse.kind) stage.current?.room.pulse(pulse.kind); }, [pulse]);

  return <canvas key={life} ref={canvas} className="bridge" aria-hidden="true" />;
}
