import { useLayoutEffect, useRef, useState } from 'react';
import { GEAR, LIGHT, TOP_LEVEL } from '../game/config';
import { Game } from '../game/game';
import { FREE_FROM, SHELVES, SHOP, STARTERS, WITH_EAGLE, bringsRearm, firstUnbought, offer } from '../game/shop';
import { byId, colorOf } from '../game/stratagems';
import { outcome } from './Codes';
import { iconFor } from './icons';
import { Purse, SlipMark } from './PaySlip';
import { PITCH } from './shop';

const count = (n: number) => n.toLocaleString('en-US');

/** Where the list was, for when you come back from trying something. */
const before = { scrolled: 0 };
/** How far the top of the list fades out (`.shop .shelf` in style.css). */
const FADE = 12;

interface Props {
  slips: number;
  owned: readonly string[];
  /** The highest mission level that is open. */
  open: number;
  /** The practice game that was just played from here, and what it was. */
  game: Game | null;
  played: string | null;
  canPlay: boolean;
  back: string;
  onBuy: (id: string) => void;
  onTry: (id: string) => void;
  onBack: () => void;
}

/** New stratagems for slips: what each costs in the real thing, on the level it opens on. */
export function Shop({ slips, owned, open, game, played, canPlay, back, onBuy, onTry, onBack }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const first = firstUnbought(owned);
  const [id, setId] = useState(played ?? first ?? SHELVES[0].ids[0]);
  const [bought, setBought] = useState<string | null>(null);
  useLayoutEffect(() => {
    const shelf = list.current!;
    if (played) {
      shelf.scrollTop = before.scrolled;
      shelf.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    // Opens with the first one you have not bought in the top row, and with its level above it if that is the first row of it.
    const li = first && shelf.querySelector<HTMLElement>(`[data-item=${first}]`)!.parentElement!;
    if (!li) return;
    const ul = li.parentElement!, top = li.offsetTop === (ul.firstElementChild as HTMLElement).offsetTop ? ul.parentElement! : li;
    shelf.scrollTop = top.offsetTop - shelf.offsetTop - FADE;
  }, []);
  const choose = (q: string) => { setId(q); setBought(null); };
  const it = byId.get(id)!, [level, price] = SHOP[id] ?? [1, 0], state = offer(id, owned, open, slips), [push, reach] = GEAR[id] ?? LIGHT;
  const result = id === played && game && !bought ? outcome(game) : null, power = Math.max(1, Math.min(5, Math.round((push - 0.8) / 0.12) + 1));

  const tile = (q: string) => {
    const s = byId.get(q)!, how = offer(q, owned, open, slips);
    return (
      <li key={q}>
        <button type="button" data-item={q} className={`${how}${bought === q ? ' bought' : ''}`} aria-pressed={q === id} onClick={() => choose(q)}
          aria-label={`${s.name}, ${how === 'owned' ? 'yours' : q === WITH_EAGLE ? 'comes with your first Eagle' : q in FREE_FROM ? `free from level ${FREE_FROM[q]}` : `${count(SHOP[q][1])} slips`}${how === 'locked' && q in SHOP ? `, opens with level ${SHOP[q][0]}` : ''}`}>
          <img src={iconFor(s)} alt="" />
          <b>{how === 'owned' ? <><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12.5 5.5 5.5L20 6.5" /></svg>Yours</> : !(q in SHOP) ? 'Free' : count(SHOP[q][1])}</b>
        </button>
      </li>
    );
  };

  return (
    <div className="card book shop">
      <div className="title"><h2>Stratagems</h2><Purse total={slips} /></div>
      <div className="shelf" ref={list} onScroll={(e) => { before.scrolled = e.currentTarget.scrollTop; }}>
        <section><h3>On every ship</h3><ul>{[...STARTERS, WITH_EAGLE, ...Object.keys(FREE_FROM)].map(tile)}</ul></section>
        {SHELVES.filter((s) => s.ids.length).map((s) => (
          <section key={s.level} className={s.level > open ? 'shut' : ''}>
            <h3>Level {s.level}{s.level > open && <span>Finish level {s.level - 1} to open</span>}</h3>
            <ul>{s.ids.map(tile)}</ul>
          </section>
        ))}
      </div>
      <div className={`offer ${colorOf(it)}${bought === id ? ' got' : ''}`} key={id}>
        <img src={iconFor(it)} alt="" />
        <div className="what"><b>{it.name}</b><p>{result ? <><strong>{result[0]}</strong>{result[1]}</> : PITCH[id]}</p></div>
        <dl>
          <div><dt>Power</dt><dd className="pips" aria-label={`${power} of 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= power ? 'on' : ''} />)}</dd></div>
          <div><dt>Good for</dt><dd>{reach >= TOP_LEVEL ? 'every level' : `levels 1 to ${reach}`}</dd></div>
        </dl>
        <div className="deal">
          {canPlay && <button type="button" className="try" onClick={() => onTry(id)}>Try it</button>}
          {state === 'yours-to-buy' ? <button type="button" className="buy" onClick={() => { onBuy(id); setBought(id); }}>Get it <SlipMark />{count(price)}</button>
            : <p role="status" className={bought === id ? 'in-hand' : state}>{state === 'owned' ? (bought === id ? <><b>On your rack</b>{bringsRearm(id, owned) ? 'Eagle Rearm comes with it' : 'They ask for it first'}</> : 'You have this one') : id === WITH_EAGLE ? 'Comes free with your first Eagle' : id in FREE_FROM ? `Free from level ${FREE_FROM[id]} on` : state === 'locked' ? `Finish level ${level - 1} first` : open === 1 && !owned.length ? `Missions pay slips. ${count(price - slips)} to go.` : `${count(price - slips)} more slips needed`}</p>}
        </div>
      </div>
      <button type="button" className="go" onClick={onBack}>{back}</button>
    </div>
  );
}
