import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { DIFFICULTIES, type DifficultyId } from '../game/config';
import { Game } from '../game/game';
import { STRATAGEMS, colorOf } from '../game/stratagems';
import { ArrowGlyph } from './ArrowGlyph';
import { wokenAs } from './clone';
import { schooling } from './drill';
import { landing } from './FrankView';
import { iconFor } from './icons';
import { tossed } from './confetti';
import { haulCame } from './haul';
import { packing } from './loading';
import { Reset, type Progress } from './Reset';
import { Purse } from './PaySlip';
import { PLACES } from './race';
import { stocked } from './rearm';
import { poured } from './fluid';
import { broken } from './spin';
import { loaded } from './tray';
import { contained } from './glow';
import { crossed } from './jet';
import { railed } from './latch';
import { mellowed } from './hush';
import { pumped as grown } from './curl';
import { folded } from './fold';
import { thrown } from './fling';
import { bounced } from './catch';
import { poured as crammed } from './cram';
import { zeroed } from './zero';
import { lined } from './prism';
import { stitched } from './sew';
import { dipped } from './spear';
import { kindled } from './cigar';
import { pumped } from './pump';
import { belled } from './bell';
import { parried } from './parry';
import { washed } from './wash';
import { ducked } from './dodge';
import { ferried } from './ferry';
import { filled } from './feed';
import { learned } from './seek';
import { canned } from './stow';
import { tallyOf } from './stash';
import { applauded } from './flyby';
import { survived } from './core';
import { report } from './strikes';

/** Games that no code calls for. They have their own group at the end of the list. */
export const BONUS: { id: string; name: string; icon: string; start: (g: Game) => void }[] = [
  { id: 'frank', name: 'Extraction, with Frank', icon: 'extraction.svg', start: (g) => g.practicePickup() },
  { id: 'ferry', name: 'New extraction, with SEAF troopers', icon: 'extraction.svg', start: (g) => g.practicePickup(true) },
  { id: 'lift', name: 'The squad comes home', icon: 'extraction.svg', start: (g) => g.practiceLift() },
];

/** Starts whatever a row of the list stands for. */
export function playOne(game: Game, id: string): void {
  const bonus = BONUS.find((b) => b.id === id);
  if (bonus) bonus.start(game); else game.practice(id);
}
export const nameOf = (id: string): string => (BONUS.find((b) => b.id === id) ?? STRATAGEMS.find((s) => s.id === id)!).name;
export const artOf = (id: string): string | undefined => iconFor(BONUS.find((b) => b.id === id) ?? STRATAGEMS.find((s) => s.id === id)!);

/** How the game you just played went: a bold part, then the rest. Nothing if you left it early. */
export function outcome(g: Game): [string, string] | null {
  if (g.lastRun) return report(g.lastRun);
  if (g.lastLoad?.haul) return haulCame(g.lastLoad.haul, !!g.lastLoad.missing.length);
  if (g.lastLoad) return [`${g.lastLoad.total - g.lastLoad.missing.length} of ${g.lastLoad.total}`, ` in, ${packing(g.lastLoad)}`];
  if (g.lastDrill) return [`${g.lastDrill.taught} of ${g.lastDrill.total} bots`, g.lastDrill.grudges.length ? `, ${schooling(g.lastDrill)}` : ', no divers'];
  if (g.lastWire) return [`${g.lastWire.wired} of ${g.lastWire.total} coils`, `, ${g.lastWire.zaps === 1 ? '1 shock' : `${g.lastWire.zaps} shocks`}`];
  if (g.lastMines) return [`${g.lastMines.placed} of ${g.lastMines.total} mines`, g.lastMines.dropped ? `, ${g.lastMines.dropped} dropped` : ', none dropped'];
  if (g.lastClone) return [`${g.lastClone.right} of ${g.lastClone.total} memories`, `. ${wokenAs(g.lastClone)}`];
  if (g.lastPack) return [`${g.lastPack.boxes} of 4 boxes`, `, ${g.lastPack.things} of ${g.lastPack.total} things${g.lastPack.stowaway ? ', 1 packer' : ''}`];
  if (g.lastPedal) return [`${g.lastPedal.charge} of ${g.lastPedal.full} s of shield`, `, stopped ${g.lastPedal.stopped} of ${g.lastPedal.thrown}${g.lastPedal.pops ? `, popped ${g.lastPedal.pops === 1 ? 'once' : `${g.lastPedal.pops} times`}` : ''}`];
  if (g.lastFluid) return poured(g.lastFluid);
  if (g.lastSpin) return broken(g.lastSpin);
  if (g.lastFold) return folded(g.lastFold);
  if (g.lastFling) return thrown(g.lastFling);
  if (g.lastSheet) return bounced(g.lastSheet);
  if (g.lastCram) return crammed(g.lastCram);
  if (g.lastZero) return zeroed(g.lastZero);
  if (g.lastPrism) return lined(g.lastPrism);
  if (g.lastSew) return stitched(g.lastSew);
  if (g.lastSpear) return dipped(g.lastSpear);
  if (g.lastCigar) return kindled(g.lastCigar);
  if (g.lastPump) return pumped(g.lastPump);
  if (g.lastGlow) return contained(g.lastGlow);
  if (g.lastJet) return crossed(g.lastJet);
  if (g.lastCurl) return grown(g.lastCurl);
  if (g.lastLatch) return railed(g.lastLatch);
  if (g.lastHush) return mellowed(g.lastHush);
  if (g.lastTray) return loaded(g.lastTray);
  if (g.lastBell) return belled(g.lastBell);
  if (g.lastWash) return washed(g.lastWash);
  if (g.lastParry) return parried(g.lastParry);
  if (g.lastDodge) return ducked(g.lastDodge);
  if (g.lastFeed) return filled(g.lastFeed);
  if (g.lastSeek) return learned(g.lastSeek);
  if (g.lastStow) return canned(g.lastStow);
  if (g.lastStink) return [`${g.lastStink.into === 'canisters' ? `${g.lastStink.packed} of ${g.lastStink.cans} canisters, ` : ''}${g.lastStink.lasts} of ${g.lastStink.full} s of gas`, `${g.lastStink.knocks ? `, hit ${g.lastStink.knocks === 1 ? 'once' : `${g.lastStink.knocks} times`}` : ''}${g.lastStink.fouled ? ', and the room had to be aired' : ''}`];
  if (g.lastRace) return [g.lastRace.late ? 'Out of time' : `${PLACES[g.lastRace.place - 1]} of 5`, `, ${g.lastRace.hoops} of ${g.lastRace.total} hoops, ${g.lastRace.shot} of ${g.lastRace.dummies} targets`];
  if (g.lastConfetti) return tossed(g.lastConfetti);
  if (g.lastStash) { const { misfires: m } = g.lastStash; return [tallyOf(g.lastStash).title, m.length ? `, ${m.length} wrong ${m.length === 1 ? 'shell' : 'shells'} first` : '']; }
  if (g.lastCore) return survived(g.lastCore);
  if (g.lastFlyby) return applauded(g.lastFlyby);
  if (g.lastRearm) return [`${g.lastRearm.loaded} of ${g.lastRearm.total} loads`, `, ${stocked(g.lastRearm)}`];
  if (g.lastFerry) return ferried(g.lastFerry);
  if (g.lastFlight) return [landing(g.lastFlight).title.replace(/\.$/, ''), ''];
  return null;
}

/** Where the list was, for when you come back to it from a game. */
let scrolled = 0;

interface Props {
  /** The practice game that was just played, and what it was. */
  game: Game | null;
  played: string | null;
  level: DifficultyId;
  purse: number;
  /** Without 3D graphics there is nothing to play them on, so the list is only for looking up codes. */
  canPlay: boolean;
  /** What waits behind this screen. */
  back: string;
  onLevel: (level: DifficultyId) => void;
  onPlay: (id: string) => void;
  onBack: () => void;
  /** What there is to lose, and losing it. */
  progress: Progress;
  onReset: () => void;
}

/** Every code, and the mini-game behind it. */
export function Codes({ game, played, level, purse, canPlay, back, onLevel, onPlay, onBack, progress, onReset }: Props) {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { list.current!.scrollTop = scrolled; }, []);
  const result = game && outcome(game);

  const row = (id: string, name: string, icon: string, tone: string, playable: boolean, code: ReactNode) => {
    const inside = (
      <>
        <img src={iconFor({ icon })} alt="" />
        <span className="what">
          <b>{name}</b>
          {code}
          {id === played && result && <span className="last-run"><b>{result[0]}</b>{result[1]}</span>}
        </span>
        {playable && <svg className="play" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3l15 9-15 9z" fill="currentColor" /></svg>}
      </>
    );
    return (
      <li key={id} className={tone}>
        {playable ? <button type="button" data-play={id} aria-label={`Play ${name}`} onClick={() => onPlay(id)}>{inside}</button> : <div>{inside}</div>}
      </li>
    );
  };

  return (
    <div className="card book">
      <div className="top">
        <div className="title"><h2>Codes</h2><Purse total={purse} /></div>
        {canPlay && <>
          <p>Tap one to try it. Only missions pay slips.</p>
          <div className="levels" role="group" aria-label="Time limits in the mini-games">
            <span aria-hidden="true">Time limits</span>
            {(Object.keys(DIFFICULTIES) as DifficultyId[]).map((id) => (
              <button key={id} type="button" data-pace={id} aria-pressed={id === level} onClick={() => onLevel(id)}>{DIFFICULTIES[id].label}</button>
            ))}
          </div>
        </>}
      </div>
      <div className="shelf" ref={list} onScroll={(e) => { scrolled = e.currentTarget.scrollTop; }}>
        <ul>
          {STRATAGEMS.map((s) => row(s.id, s.name, s.icon, colorOf(s), canPlay && Game.playable(s),
            <span className="code">{s.code.map((a, i) => <ArrowGlyph key={i} dir={a} />)}</span>))}
        </ul>
        {canPlay && <>
          <h3>No code needed</h3>
          <ul>{BONUS.map((b) => row(b.id, b.name, b.icon, 'bonus', true, null))}</ul>
        </>}
        <Reset progress={progress} onReset={onReset} />
        <p className="credit">
          Icons from the <a href="https://helldivers.wiki.gg/wiki/Stratagems" target="_blank" rel="noreferrer">Helldivers Wiki</a>,
          {' '}<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">CC BY-NC-SA 4.0</a>.
          Original icon and skull art by Arrowhead Game Studios. Ship Master is an unofficial fan game.
        </p>
      </div>
      <button type="button" className="go" onClick={onBack}>{back}</button>
    </div>
  );
}
