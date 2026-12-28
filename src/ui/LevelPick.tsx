import { DIFFICULTIES, MISSION_LEVELS, TOP_LEVEL } from '../game/config';
import { paceOf } from '../game/shop';

/** The level of the next mission: who is waiting there, what it pays, and how much time you get. */
export function LevelPick({ level, open, news = false, onLevel }: { level: number; /** The highest one that is open. */ open: number; /** It has just been opened. */ news?: boolean; onLevel: (level: number) => void }) {
  const { bots, bonus } = MISSION_LEVELS[level - 1];
  return (
    <>
      <div className="pick" role="group" aria-label="Level of the mission">
        <button type="button" data-easier aria-label="Easier" disabled={level <= 1} onClick={() => onLevel(level - 1)}>−</button>
        <p aria-live="polite"><b>Level {level}{news && <small>New</small>}</b><span>Enemy: {bots}</span><span>{bonus ? `+${bonus * 100}% slips, ` : ''}{DIFFICULTIES[paceOf(level)].blurb.split('.')[0][bonus ? 'toLowerCase' : 'toString']()}</span></p>
        <button type="button" data-harder aria-label="Harder" disabled={level >= open} onClick={() => onLevel(level + 1)}>{level >= open && open < TOP_LEVEL ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10zm2.4 0h5.2V7a2.6 2.6 0 0 0-5.2 0z" /></svg> : '+'}</button>
      </div>
      {open < TOP_LEVEL && level === open && <small className="opens">Finish this to open level {open + 1} and its gear.</small>}
    </>
  );
}
