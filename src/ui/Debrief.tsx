import { useEffect, useRef } from 'react';
import { PAY } from '../game/config';
import type { Game } from '../game/game';
import { Purse, SlipMark } from './PaySlip';
import { Loan } from './Loan';
import { LevelPick } from './LevelPick';
import { waited } from './mission';

/** Everybody is back on board: what your work came to, and the way to the next one. */
export function Debrief({ children, game, loan, owned, purse, level, open, news, complete, onLevel, onShop, onNext }: { /** Above everything else. */ children?: React.ReactNode; game: Game; /** What the ship lends you for the next one. */ loan?: string; /** Bought with slips. */ owned: readonly string[]; purse: number; /** For the next one, and the highest that they let you have. */ level: number; open: number; /** There is something new to buy. */ news: boolean; /** You own everything there is, so the way on is the only thing left to do. */ complete: boolean; onLevel: (level: number) => void; onShop: () => void; onNext: () => void }) {
  const { mission, lastFlight } = game, { deeds, wrong, sent, earned, killed, reward, goal } = mission, gone = Math.max(sent, killed, deeds.filter((d) => d.down).length); // spares that dropped in without a call as well
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus({ preventScroll: true }), []);
  const rows: [string, React.ReactNode][] = [
    ['Right picks', <>{deeds.length}<small> of {deeds.length + wrong}</small></>],
    ...(lastFlight ? [['Waited for Frank', waited(lastFlight.waited)] as [string, React.ReactNode]] : []),
    ['Slips for your work', <span className="sum"><SlipMark />{earned.toLocaleString('en-US')}</span>],
    ...(killed ? [[`Friendly fire, ${killed} ${killed === 1 ? 'Helldiver' : 'Helldivers'}`, <span className="sum fine"><SlipMark />−{(killed * PAY.fine).toLocaleString('en-US')}</span>] as [string, React.ReactNode]] : []),
    [`Reward for level ${mission.level}`, <span className="sum"><SlipMark />{reward.toLocaleString('en-US')}</span>],
  ];
  return (
    <div className="card debrief">
      <div className="title"><h2>Mission done</h2><Purse total={purse} /></div>
      {children}
      <p><b>{goal.done}.</b> All four are back on board{gone ? `, after ${gone === 1 ? 'one replacement' : `${gone} replacements`}` : ', and it is still the same four'}.</p>
      <dl>{rows.map(([what, n]) => <div key={what}><dt>{what}</dt><dd>{n}</dd></div>)}</dl>
      <LevelPick level={level} open={open} news={open > mission.level && open === level} onLevel={onLevel} />
      {loan ? <Loan id={loan} /> : mission.loan && !owned.includes(mission.loan) && <Loan id={mission.loan} over open={open} />}
      <div className="ways">
        <button type="button" className={`to-shop ${complete ? 'plain' : 'bright'}`} ref={complete ? null : go} data-shop onClick={onShop}>{complete ? 'Stratagems' : <><SlipMark />Buy stratagems</>}{news && <i>New</i>}</button>
        <button type="button" className={`on ${complete ? 'bright' : 'plain'}`} ref={complete ? go : null} onClick={onNext}>Next mission<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 7 7-7 7M13 5l7 7-7 7" /></svg></button>
      </div>
    </div>
  );
}
