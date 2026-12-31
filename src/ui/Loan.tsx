import { SHOP } from '../game/shop';
import { byId } from '../game/stratagems';
import { iconFor } from './icons';

/** What the ship lends you for the next mission, or that the last one has gone back. */
export function Loan({ id, over = false, open = 1 }: { id: string; over?: boolean; /** The highest mission level that is open. */ open?: number }) {
  const s = byId.get(id)!, [level, price] = SHOP[id];
  return (
    <p className={`loan${over ? ' over' : ''}`}>
      <img src={iconFor(s)} alt="" />
      <span>{over ? <><b>Your free try is over</b>Buy your own {level > open ? `from level ${level}` : `for ${price.toLocaleString('en-US')} slips`}</> : <><b>Free for one mission</b>{s.name}</>}</span>
    </p>
  );
}
