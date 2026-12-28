import { useEffect, useRef } from 'react';
import { MISSION_LEVELS, TOP_LEVEL } from '../game/config';
import type { Game } from '../game/game';
import { Purse, SlipMark } from './PaySlip';
import { waited } from './mission';

/** Everybody is back on board: what your work came to, and the way to the next one. */
export function Debrief({ game, purse, level, open, onLevel, onNext }: { game: Game; purse: number; /** For the next one, and the highest that they let you have. */ level: number; open: number; onLevel: (level: number) => void; onNext: () => void }) {
  const { mission, lastFlight } = game, { deeds, right, sent, earned, reward, goal } = mission, up = MISSION_LEVELS[level - 1], news = open > mission.level && open === level;
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus({ preventScroll: true }), []);
  const rows: [string, React.ReactNode][] = [
    ['Right picks', <>{right}<small> of {deeds.length}</small></>],
    ...(lastFlight ? [['Waited for Frank', waited(lastFlight.waited)] as [string, React.ReactNode]] : []),
    ['Slips for your work', <span className="sum"><SlipMark />{earned.toLocaleString('en-US')}</span>],
    [`Reward for level ${mission.level}`, <span className="sum"><SlipMark />{reward.toLocaleString('en-US')}</span>],
  ];
  return (
    <div className="card debrief">
      <div className="title"><h2>Mission done</h2><Purse total={purse} /></div>
      <p><b>{goal.done}.</b> All four are back on board{sent ? `, after ${sent === 1 ? 'one replacement' : `${sent} replacements`}` : ', and it is still the same four'}.</p>
      <dl>{rows.map(([what, n]) => <div key={what}><dt>{what}</dt><dd>{n}</dd></div>)}</dl>
      <div className="pick" role="group" aria-label="Level of the next mission">
        <button type="button" aria-label="Easier" disabled={level <= 1} onClick={() => onLevel(level - 1)}>−</button>
        <p aria-live="polite"><b>Level {level}{news && <small>New</small>}</b><span>{up.bots}{up.bonus ? `, +${up.bonus * 100}% slips` : ''}</span></p>
        <button type="button" aria-label="Harder" disabled={level >= open} onClick={() => onLevel(level + 1)}>+</button>
      </div>
      {open < TOP_LEVEL && level === open && <small className="opens">Finish level {open} to open level {open + 1}.</small>}
      <button type="button" className="go" ref={go} onClick={onNext}>Next mission</button>
    </div>
  );
}
