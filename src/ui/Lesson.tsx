import type { Game } from '../game/game';
import { byId } from '../game/stratagems';

/** The first call shows how to enter a code and then what to do with it. The one after that shows that you can do without. */
export type LessonId = 'enter' | 'find' | 'skip';
export const LESSONS = 2; // the calls that it takes

/** What a new player has to be told now, after `taught` lessons, or nothing. */
export function lessonOf(taught: number, game: Game): LessonId | null {
  if (taught >= LESSONS || game.away || game.errorLeft || game.rest !== null || game.homeward || game.pickup) return null;
  if (game.active.decodedId) return 'find'; // on the next call too, if they entered that one as well
  return taught ? 'skip' : 'enter';
}

/** How far they are after the right pick. Whoever did not need the code for it knows it all. */
export const learned = (taught: number, entered: boolean): number => (entered ? Math.min(LESSONS, taught + 1) : LESSONS);

/** From before there were lessons: whoever has got anywhere can do without them. */
export function taughtBefore(s: { taught?: unknown; slips?: number; open?: number; owned?: unknown[]; best?: object }): number {
  if (Number.isInteger(s.taught)) return s.taught as number;
  return s.slips || (s.open ?? 1) > 1 || s.owned?.length || Object.keys(s.best ?? {}).length ? LESSONS : 0;
}

/** Over the windows, pointing down at the desk. What to do once the code is in stands on the pad, on every call (Pad.tsx). It is in nobody's way: everything works as it always does. */
export function Lesson({ lesson, game }: { lesson: LessonId; game: Game }) {
  const { diver, decodedId } = game.active;
  return (
    <p key={lesson + game.activeId} className="lesson" data-step={lesson} role="status">
      {lesson === 'enter' ? <><b>{diver} is calling</b><span>Enter this code: tap the arrows on the pad, in the same order.</span><small>Recognize it? Just tap the right stratagem.</small></>
        : lesson === 'find' ? <><b>They need the {byId.get(decodedId!)!.name}</b><span>Every stratagem has a code of its own.</span></>
        : <><b>Recognize this code?</b><span>Skip the arrows and just tap the right stratagem. It is faster.</span><small>Not sure? Enter the code, and you will see.</small></>}
    </p>
  );
}
