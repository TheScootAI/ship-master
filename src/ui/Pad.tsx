import { useRef, useState, type PointerEvent } from 'react';
import type { Arrow } from '../game/stratagems';
import { ArrowGlyph } from './ArrowGlyph';

const KEYS: Arrow[] = ['up', 'left', 'right', 'down'];
const SWIPE_PX = 22;

interface Touch { x: number; y: number; key: Arrow | null; done: boolean }

/**
 * The pad owns every touch that starts on it: the pointer is captured, so a
 * swipe that runs off the pad and over the rack still belongs to the pad.
 * A touch is either one tap on a key or one swipe in any direction.
 */
export function Pad({ onArrow, dimmed, pick, next }: { onArrow: (a: Arrow) => void; dimmed: boolean; /** The code is in, so the keys have nothing left to do: what to do now stands over them. */ pick?: string | null; /** The key to press, for whoever is still learning. */ next?: Arrow }) {
  const touches = useRef(new Map<number, Touch>());
  const [down, setDown] = useState<Arrow | null>(null);

  const fire = (t: Touch, dir: Arrow) => { t.done = true; onArrow(dir); };

  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Two fast thumbs: count the first key before the second one lands.
    for (const t of touches.current.values()) if (!t.done && t.key) fire(t, t.key);
    e.currentTarget.setPointerCapture(e.pointerId);
    const el = (e.target as Element).closest<HTMLElement>('[data-dir]');
    const key = (el?.dataset.dir as Arrow | undefined) ?? null;
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY, key, done: false });
    setDown(key);
  };
  const move = (e: PointerEvent) => {
    const t = touches.current.get(e.pointerId);
    if (!t || t.done) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    if (Math.hypot(dx, dy) < SWIPE_PX) return;
    const dir: Arrow = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    setDown(dir);
    fire(t, dir);
  };
  const end = (e: PointerEvent) => {
    const t = touches.current.get(e.pointerId);
    touches.current.delete(e.pointerId);
    if (touches.current.size === 0) setDown(null);
    if (t && !t.done && t.key && e.type === 'pointerup') fire(t, t.key);
  };

  return (
    <div className={`pad${dimmed ? ' dimmed' : ''}`} role="group" aria-label="Arrow pad"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className="cross">
        {KEYS.map((dir) => (
          <button key={dir} type="button" data-dir={dir} className={`key ${dir}${down === dir ? ' pressed' : ''}${next === dir ? ' guide' : ''}`} aria-label={dir}
            onClick={(e) => { if (e.detail === 0) onArrow(dir); /* screen readers and switch controls */ }}>
            <ArrowGlyph dir={dir} />
          </button>
        ))}
        <span className="hub" aria-hidden="true" />
      </div>
      {pick && <p className="pick-now" role="status"><ArrowGlyph dir="up" /><b>{pick}</b></p>}
    </div>
  );
}
