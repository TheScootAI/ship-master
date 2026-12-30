import { useEffect, useRef, useState } from 'react';
import type { Game } from '../game/game';
import type { Mission, Move } from '../game/mission';
import { fell } from './mission';
import { play } from './sound';

const WAIT = 550; // milliseconds after a call before the bar moves, so you see it happen
const NEWS = 5200; // and how long the news of it stays

/** What the last call did for them, in a few words. */
function news(mission: Mission, move: Move): { text: string; tone: 'good' | 'bad' } | null {
  if (move.down) return { text: fell(move.down, move.why!), tone: 'bad' };
  if (move.back) return { text: `${move.back} is back in the fight`, tone: 'good' };
  if (move.spare) return { text: `You hit ${move.spare}! A spare drops in.`, tone: 'bad' };
  if (move.step !== null) return { text: `${mission.goal.steps[move.step]}: done!`, tone: 'good' };
  const more = Math.round((move.to - move.from) * 100);
  if (move.poor && more) return { text: `That was not enough: only +${more}%`, tone: 'bad' };
  if (move.light && more) return { text: `Too light for level ${mission.level} bots: only +${more}%`, tone: 'good' };
  return more ? { text: `The squad pushes on: +${more}%`, tone: 'good' } : null;
}

/**
 * The mission, along the top of the windows: what it is, how far they are, and who is still standing.
 * It waits until you are back at your desk, so you see your own work move it.
 */
export function MissionBar({ game, brief }: { game: Game; /** Before the launch: the plan, with all of its steps. */ brief: boolean }) {
  const { mission } = game, { goal, move, down } = mission, away = game.away;
  const [seen, setSeen] = useState({ mission, n: move.n, progress: mission.progress, at: 0 });
  const [fresh, setFresh] = useState(false);
  const was = useRef(mission);
  useEffect(() => {
    if (was.current !== mission) { was.current = mission; setSeen({ mission, n: move.n, progress: mission.progress, at: 0 }); setFresh(false); return; }
    if (away || seen.n === move.n) return;
    const soon = setTimeout(() => {
      setSeen({ mission, n: move.n, progress: mission.progress, at: Date.now() }); setFresh(true);
      if (move.to > move.from && move.to < 1) play(move.step !== null ? 'step-done' : 'bar-up');
      else if (move.down) play('diver-down');
    }, WAIT);
    return () => clearTimeout(soon);
  }, [away, mission, move, mission.progress, seen.n]);
  useEffect(() => { if (!fresh) return; const old = setTimeout(() => setFresh(false), NEWS); return () => clearTimeout(old); }, [fresh, seen.n]);
  const at = was.current === mission ? seen.progress : mission.progress, step = Math.min(2, Math.floor(at * 3 + 1e-9));
  const told = fresh ? news(mission, move) : null, gone = seen.n === move.n || !move.down ? down : null; // not before the bar has said so
  const line = told ?? (gone ? { text: `${gone} is down. Send a Reinforce!`, tone: 'bad' as const } : null);
  return (
    <section className={`mission${brief ? ' brief' : ''}${line ? ` ${line.tone}` : ''}`} aria-label="Mission">
      <h2>{brief && <small>{`${window.ftl ? `Orders for ${window.ftl.planet.name}` : 'Your orders'}, level ${mission.level}`}</small>}{goal.order}</h2>
      {!brief && <ul aria-label="The squad">{mission.squad.map((name, i) => <li key={name} className={`p${i + 1}${gone === name ? ' lost' : ''}`} aria-label={gone === name ? `${name} is down` : name}>{name[0]}{i + 1}</li>)}</ul>}
      <div className="trek" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at * 100)}>
        {goal.steps.map((s, i) => <span key={s} className={at * 3 >= i + 1 - 1e-6 ? 'done' : i === step ? 'now' : ''}><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, at * 3 - i))})` }} />{brief && <b>{s}</b>}</span>)}
      </div>
      {!brief && <p key={line?.text ?? step} role="status">{line?.text ?? (at >= 1 ? mission.home ? 'Done, and everybody is home.' : mission.flown ? 'Done. Everybody is on board.' : game.pickup ? 'Done. Now get them home.' : 'Done. They want to go home.' : `Level ${mission.level}, step ${step + 1} of 3: ${goal.steps[step]}`)}</p>}
    </section>
  );
}
