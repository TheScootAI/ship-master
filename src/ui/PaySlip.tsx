import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Grade, Pay } from '../game/pay';
import { playBanked, playFined } from './sound';

const STAMPS: Record<Grade, string> = { exemplary: 'Exemplary', approved: 'Approved', tolerated: 'Tolerated', rejected: 'Rejected', fined: 'Fined' };
const HOLD = 2300, FLIGHT = 420; // milliseconds it can be read for, and that it takes to file it
const COUNT = 520; // milliseconds for the total to run up
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The mark for requisition slips: a torn-off form with a stamp on it. */
export const SlipMark = () => (
  <svg className="slip-mark" viewBox="0 0 24 24" aria-hidden="true">
    <path fillRule="evenodd" d="M4 4l2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2v18H4V4Zm3 4v2h10V8H7Zm0 4v2h5v-2H7Zm8.5 2.2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />
  </svg>
);

/** How many slips you have. It runs up to a new total instead of jumping. */
export function Purse({ total }: { total: number }) {
  const [shown, setShown] = useState(total);
  const at = useRef(total);
  useEffect(() => {
    const from = at.current;
    if (from === total) return;
    if (still()) { at.current = total; setShown(total); return; }
    let raf = 0, began = 0;
    const step = (now: number) => {
      began ||= now;
      const k = Math.min(1, (now - began) / COUNT);
      setShown(at.current = Math.round(from + (total - from) * (1 - (1 - k) ** 2)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [total]);
  return <span className="purse" data-purse><SlipMark />{shown.toLocaleString('en-US')}</span>;
}

const signed = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('en-US')}`;
const wording = (pay: Pay): Record<Pay['lines'][number]['for'], string> => ({
  pick: 'Right pick', quick: 'Quick call', streak: `${pay.streak} in a row`,
  fine: `Friendly fire${pay.killed > 1 ? ` ×${pay.killed}` : ''}`,
  job: `${pay.practice ? 'Performance' : 'Score'} ${Math.round((pay.score ?? 0) * 100)}%`, // the console's slip is narrow
});

interface Props {
  pay: Pay;
  /** Over the menu it says what it is for. On the console, the line under the windows does, except for an extraction. */
  title?: string;
  /** Why nothing was paid, if nothing was. */
  excuse: string;
  /** Filed: the total may go up. */
  onFiled: () => void;
}

/** The slip for one call: printed up out of the tally panel, clear of the windows, then stamped and filed with the others. */
export function PaySlip({ pay, title, excuse, onFiled }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const filed = useRef(onFiled);
  filed.current = onFiled;
  useEffect(() => {
    let flight: Animation | undefined;
    const done = () => { if (pay.total < 0) playFined(); else if (pay.total) playBanked(Math.min(9, 3 + Math.floor(pay.total / 60))); filed.current(); };
    const timer = setTimeout(() => {
      const el = root.current!, from = el.getBoundingClientRect();
      const purse = [...document.querySelectorAll('[data-purse]')].map((p) => p.getBoundingClientRect()).filter((b) => b.width).at(-1); // a sheet's own comes last, and is on top
      if (!pay.total || !purse || still()) { done(); return; }
      const dx = purse.left + purse.width / 2 - from.left - from.width / 2, dy = purse.top + purse.height / 2 - from.top - from.height / 2;
      flight = el.animate([{ transform: 'none' }, { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - (pay.practice ? 46 : 0)}px) scale(.62) rotate(5deg)`, opacity: 1, offset: 0.45 }, { transform: `translate(${dx}px, ${dy}px) scale(.12) rotate(12deg)`, opacity: 0.5 }], { duration: FLIGHT, easing: 'ease-in', fill: 'forwards' });
      flight.onfinish = done;
    }, HOLD);
    return () => { clearTimeout(timer); if (flight) flight.onfinish = null; };
  }, [pay]);

  const words = wording(pay);
  return (
    <div ref={root} className={`printer${pay.practice ? ' over' : ''}`} role="status">
      <div className={`slip ${pay.grade}`}>
        {title && <h2>{title}</h2>}
        <ul>
          {pay.lines.map((l, i) => <li key={l.for} className={l.for === 'fine' ? 'fine' : undefined} style={{ '--i': i } as CSSProperties}><span>{words[l.for]}</span><b>{signed(l.amount)}</b></li>)}
          {!pay.lines.length && <li>{excuse}</li>}
        </ul>
        <p className="sum"><SlipMark />{pay.total > 0 ? '+' : ''}{signed(pay.total)}</p>
        <span className="stamp">{STAMPS[pay.grade]}</span>
      </div>
    </div>
  );
}
