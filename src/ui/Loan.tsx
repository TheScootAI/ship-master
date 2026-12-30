import { SHOP } from '../game/shop';
import { byId } from '../game/stratagems';
import { iconFor } from './icons';

/** What the ship lends you for the next mission, or that the last one has gone back. */
export function Loan({ id, over = false }: { id: string; over?: boolean }) {
  const s = byId.get(id)!;
  return (
    <p className={`loan${over ? ' over' : ''}`}>
      <img src={iconFor(s)} alt="" />
      <span>{over ? <><b>Your free try is over</b>Buy your own from level {SHOP[id][0]}</> : <><b>Free for one mission</b>{s.name}</>}</span>
    </p>
  );
}
