import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { STRATAGEMS, colorOf } from '../game/stratagems';
import { iconFor, initials } from './icons';

export interface RackHandle { step: (by: number) => void; lockCenter: () => void }

interface Props {
  ref: Ref<RackHandle>;
  /** Recruit only: the tile the computer lights up. */
  litId: string | null;
  /** For a new player: the lit tile comes to the middle by itself. */
  bring?: boolean;
  /** What the ship has: only that is in the rack. */
  kit?: readonly string[];
  /** Bought, and not asked for yet. */
  news?: readonly string[];
  /** Lent for this mission. */
  loan?: string;
  stamp: { id: string; correct: boolean; n: number } | null;
  onLock: (id: string) => void;
}

/** px per ms above which a touch is stopping a spinning rack, not picking a tile. */
const SPINNING = 0.35;

/** A native sideways scroller. The middle tile is the one that fires. */
export function Rack({ ref, litId, bring, kit, news, loan, stamp, onLock }: Props) {
  const owned = useMemo(() => (kit ? STRATAGEMS.filter((s) => kit.includes(s.id)) : STRATAGEMS), [kit]);
  const strip = useRef<HTMLDivElement>(null);
  const scroll = useRef({ left: 0, at: 0, speed: 0 });
  const press = useRef<{ id: string; x: number; y: number; left: number } | null>(null);
  const [center, setCenter] = useState(0);
  const [reach, setReach] = useState(2);

  const tiles = () => [...strip.current!.querySelectorAll<HTMLElement>('.tile')];
  const goTo = (i: number, smooth = true) => {
    const s = strip.current!;
    const t = tiles()[Math.max(0, Math.min(owned.length - 1, i))];
    s.scrollTo({ left: t.offsetLeft + t.offsetWidth / 2 - s.clientWidth / 2, behavior: smooth ? 'smooth' : 'instant' });
  };
  const measure = () => {
    const s = strip.current!;
    const mid = s.scrollLeft + s.clientWidth / 2;
    const all = tiles();
    const pitch = all[1].offsetLeft - all[0].offsetLeft;
    setCenter(Math.max(0, Math.min(all.length - 1, Math.round((mid - all[0].offsetLeft - all[0].offsetWidth / 2) / pitch))));
    setReach(Math.floor(s.clientWidth / 2 / pitch));
  };

  useEffect(() => {
    goTo(Math.min(3, Math.floor((owned.length - 1) / 2)), false);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(strip.current!);
    return () => ro.disconnect();
  }, [owned]);

  useImperativeHandle(ref, () => ({
    step: (by) => goTo(center + by),
    lockCenter: () => onLock(owned[center].id),
  }));

  const pick = (id: string) => { goTo(owned.findIndex((s) => s.id === id)); onLock(id); };

  const litAt = litId ? owned.findIndex((s) => s.id === litId) : -1;
  useEffect(() => { if (bring && litAt >= 0) goTo(litAt); }, [bring, litAt]);
  const litSide = litAt < 0 || Math.abs(litAt - center) <= reach ? '' : litAt < center ? ' lit-left' : ' lit-right';

  return (
    <section className={`rack${litSide}`} aria-label="Launch rack">
      <button type="button" className="nudge" aria-label="Previous tile" onClick={() => goTo(center - 1)}>‹</button>
      <div className="strip" ref={strip}
        onScroll={(e) => {
          const now = performance.now(), left = e.currentTarget.scrollLeft, was = scroll.current;
          scroll.current = { left, at: now, speed: Math.abs(left - was.left) / Math.max(1, now - was.at) };
          measure();
        }}
        // Taps are read from the pointer, because phones drop some clicks when you tap fast.
        // A drag turns into a scroll, which cancels the pointer and so never picks a tile.
        onPointerDown={(e) => {
          const { at, speed } = scroll.current;
          const spinning = performance.now() - at < 100 && speed > SPINNING;
          const id = (e.target as Element).closest<HTMLElement>('.tile')?.dataset.id;
          press.current = id && e.isPrimary && e.button === 0 && !spinning ? { id, x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft } : null;
        }}
        onPointerCancel={() => { press.current = null; }}
        onPointerUp={(e) => {
          const p = press.current;
          press.current = null;
          if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 12 && Math.abs(e.currentTarget.scrollLeft - p.left) < 8) pick(p.id);
        }}
        onWheel={(e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) strip.current!.scrollBy({ left: e.deltaY }); }}>
        {owned.map((s, i) => {
          const icon = iconFor(s);
          const mark = stamp?.id === s.id ? ` stamp-${stamp.correct ? 'right' : 'wrong'}` : '';
          return (
            <button key={mark ? `${s.id}-${stamp!.n}` : s.id} type="button" data-id={s.id}
              className={`tile ${colorOf(s)}${i === center ? ' center' : ''}${litId === s.id ? ' lit' : ''}${mark}`}
              onClick={(e) => { if (e.detail === 0) pick(s.id); /* screen readers and switch controls */ }}>
              <span className="face">{icon ? <img src={icon} alt="" draggable={false} /> : <b>{initials(s)}</b>}{loan === s.id ? <i className="new">Free</i> : news?.includes(s.id) && <i className="new">New</i>}</span>
              <span className="name">{s.name.replace(/^(Orbital|EAT-17|MG-43|A\/MG-43|B-1|FX-12) /, '')}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="nudge" aria-label="Next tile" onClick={() => goTo(center + 1)}>›</button>
    </section>
  );
}
