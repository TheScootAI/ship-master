import { useEffect, useRef, type RefObject } from 'react';
import type { Game } from '../game/game';
import { byId } from '../game/stratagems';
import { BridgeScene } from '../scene/bridge';

const FRAME = 1000 / 30;

interface Props {
  game: Game;
  paused: boolean;
  /** The part of the page left open, where you look out over your console. */
  view: RefObject<HTMLElement | null>;
  pulse: { kind: 'good' | 'bad' | 'slip' | null; n: number };
}

export function Bridge({ game, paused, view, pulse }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<BridgeScene | null>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };

  useEffect(() => {
    let s: BridgeScene;
    // Without 3D graphics the game still plays, on a plain dark background.
    try { s = scene.current = new BridgeScene(canvas.current!); } catch { return; }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, last = 0, ratio = Math.min(devicePixelRatio, 1.75), slow = 0, seen = '';

    const layout = () => {
      const v = view.current!.getBoundingClientRect();
      s.resize(innerWidth, innerHeight, { x: v.left, y: v.top, w: v.width, h: v.height }, ratio);
      seen = '';
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < FRAME - 4) return;
      const gap = now - last;
      last = now;
      const { game: g, paused: p } = live.current;
      const resting = p || still;
      const state = `${g.seed}.${g.version}.${g.activeId}`;
      const falling = !p && g.drops.length > 0;
      if (resting && !falling && seen === state) return;
      seen = resting ? state : '';
      s.setBeams([
        ...g.requests.map((r) => ({ id: r.id + g.seed, beam: byId.get(r.stratagemId)!.beam, x: r.x, active: r.id === g.activeId })),
        ...g.drops.map((d) => ({ id: d.requestId + g.seed, beam: d.beam, x: d.x, active: true })),
      ]);
      s.setPods(g.drops.map((d) => ({
        id: d.requestId + g.seed, color: byId.get(d.stratagemId)!.pod!, x: d.x, fall: (g.seconds - d.launchedAt) / (d.landsAt - d.launchedAt),
      })), still);
      s.render(Math.min(0.1, gap / 1000), resting);
      // Struggling phones get a softer picture instead of a slower one.
      slow = gap > 55 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 12 && ratio > 0.6) { ratio = Math.max(0.6, ratio * 0.7); slow = 0; layout(); }
    };
    const lean = (e: PointerEvent) => { if (e.pointerType === 'mouse') s.lookToward((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1); };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(view.current!);
    addEventListener('resize', layout);
    addEventListener('pointermove', lean);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('resize', layout); removeEventListener('pointermove', lean); };
  }, [view]);

  useEffect(() => { if (pulse.kind) scene.current?.pulse(pulse.kind); }, [pulse]);

  return <canvas ref={canvas} className="bridge" aria-hidden="true" />;
}
