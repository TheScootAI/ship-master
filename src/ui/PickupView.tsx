import type { Game } from '../game/game';
import type { Pickup } from '../game/pickup';
import { ArrowGlyph } from './ArrowGlyph';

/** How each of them asks to go home. */
export const PLEAS: Record<string, string> = {
  Axeboy: 'We are done here. Get us out!',
  Almo: 'All finished down here. Could we get a ride, please?',
  UncleBob: 'Job’s done, and my knees want to go home.',
  Ballgame68: 'That’s the ball game! Bring us home.',
  'Firo-Argent': 'Objective complete. Sending our code.',
  Fibi: 'Done and dusted! Come and get us.',
};
/** What Frank says when he picks up. He is never in a hurry. */
export const EXCUSES = [
  'Already? I just put the kettle on. On my way.',
  'Right now? Let me finish this row. On my way.',
  'Four seats, coming down. Three minutes. Maybe.',
  'Pelican-1 here. I was not asleep. On my way.',
];

/** On the radio, over the windows: the squad, then you, and then Frank. */
export function PickupTalk({ game, pickup }: { game: Game; pickup: Pickup }) {
  const { diver, phase, answered } = pickup, seat = game.mission.squad.indexOf(diver);
  const [who, badge, kind, line] = answered ? ['Pelican-1', 'Frank', 'pilot', EXCUSES[game.seed % EXCUSES.length]]
    : phase === 'calling' ? ['Ship Master', 'You', 'you', 'Frank, Ship Master here. Four to bring home.']
    : [diver, `${diver[0]}${seat + 1}`, `p${seat + 1}`, phase === 'ready' ? 'Code is good. We are at the beacon!' : PLEAS[diver]];
  return <p key={line} className={`onair ${kind}`} role="status"><b>{badge}</b><span><small>{who}</small>{line}</span></p>;
}

/** On the computer: the code, one arrow at a time as it comes in, and each lights up as you put it in. */
export function PickupCode({ pickup, slip }: { pickup: Pickup; /** Counts the wrong arrows, and is 0 when the last one was right. */ slip: number }) {
  const { code, entered, arrived, phase, answered } = pickup;
  if (phase !== 'code') return <div className="decoded beacon"><div><strong>{phase === 'ready' ? 'Beacon is lit' : answered ? 'Frank is on his way' : 'Calling Pelican-1'}</strong><span>{phase === 'ready' ? 'They need a ride. Call Frank.' : answered ? 'He says so, at least.' : 'It is ringing.'}</span></div></div>;
  return (
    <>
      <div key={slip || 'ok'} className={`arrows incoming${slip ? ' shake' : ''}`} aria-label="Extraction code">
        {code.map((a, i) => <span key={i} className={i < entered.length ? 'in' : i >= arrived ? 'blank' : i === entered.length ? 'next' : ''}>{i < arrived && <ArrowGlyph dir={a} />}</span>)}
      </div>
      <span className="hint">{slip ? 'Wrong arrow. Start the code again.' : arrived < code.length ? 'Extraction code coming in' : entered.length ? 'Keep going.' : 'New every time. Enter it on the pad.'}</span>
    </>
  );
}

/** The phone to the hangar, where the pad was. */
export function Hotline({ pickup, onCall }: { pickup: Pickup; onCall: () => void }) {
  const { phase, answered } = pickup;
  if (phase === 'code') return null;
  return (
    <button type="button" className={`hotline${phase === 'calling' ? answered ? ' answered' : ' ringing' : ''}`} autoFocus disabled={phase === 'calling'} onClick={onCall}>
      <svg viewBox="0 0 64 40" aria-hidden="true"><path d="M4 22C4 9 17 3 32 3s28 6 28 19v6a4 4 0 0 1-4 4h-9a4 4 0 0 1-4-4v-7c-7-2.4-15-2.4-22 0v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" /></svg>
      <b>{phase === 'ready' ? 'Call Frank' : answered ? 'On his way' : 'Ringing'}</b>
    </button>
  );
}
