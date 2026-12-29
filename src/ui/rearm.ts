import { AMMO, type AmmoId } from '../game/config';
import type { RearmResult } from '../game/rearm';

/** What was still missing, in words. */
function short(r: RearmResult): string {
  const names = r.order.filter((w) => w.in < w.loads).map((w) => AMMO[w.kind].name);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
}

const LOTS: Record<AmmoId, string> = { strafing: 'rounds', airstrike: 'airstrikes', cluster: 'cluster bombs', napalm: 'napalm', smoke: 'smoke', gas: 'gas', rockets: 'rocket pods', heavy: '500kg bombs' };
/** Why she is here, if she has flown in this shift. */
export function usedUp(spent: readonly AmmoId[]): string {
  const gone = spent.map((kind) => LOTS[kind]);
  return gone.length ? `Eagle-1 is out of ${gone.length > 1 ? `${gone.slice(0, -1).join(', ')} and ${gone.at(-1)}` : gone[0]}` : '';
}

/** What the monitor says once the Eagle is done being loaded. */
export function verdictOn(r: RearmResult): { title: string; line: string } {
  const { loaded, total, wrong, seconds } = r, oops = wrong ? ` ${wrong} wrong ${wrong === 1 ? 'one' : 'ones'} turned down.` : '';
  if (seconds !== null) return { title: wrong ? 'Loaded, eventually' : seconds < total * 2.2 ? 'Pit crew of the year' : 'Fully loaded', line: `All ${total} on in ${seconds.toFixed(1)} s.${oops}` };
  if (!loaded) return { title: 'Nothing on the wings', line: 'She can fly low and look angry.' };
  if (loaded === total - 1) return { title: 'One short', line: `Still wanted: ${short(r)}.${oops}` };
  return { title: 'Half loaded', line: `${loaded} of ${total} on. Still wanted: ${short(r)}.${oops}` };
}

/** The end of the line on the Codes screen. */
export const stocked = (r: RearmResult): string => (r.seconds !== null ? `in ${r.seconds.toFixed(1)} s` : r.loaded ? `short of ${short(r)}` : 'and gone');

/** The end of the line on the bridge. */
export const restocked = (r: RearmResult): string => (r.seconds !== null ? `loaded in ${r.seconds.toFixed(1)} s` : r.loaded ? `short of ${short(r)}` : 'and she left empty');

/** Each kind from the side, nose to the right, in a box of 76 by 30: the same shape and colors as on the deck. */
export const LOOKS: Record<AmmoId, [d: string, fill: string][]> = {
  strafing: [['M42 12h26v2H42zM42 16h26v2H42zM66 11h4v8h-4z', '#aab0b2'], ['M22 6h22v18H22zM4 10h8v10H4z', '#5d646b'], ['M10 5h12v20H10z', '#e8b410'], ['M12 9h8v2h-8zM12 14h8v2h-8zM12 19h8v2h-8z', '#7a4d10']],
  airstrike: [['M3 5h12v20H3z', '#3d4346'], ['M12 11L24 5h28c8 0 12 5 14 10-2 5-6 10-14 10H24L12 19z', '#6d7442'], ['M42 5h4v20h-4zM48 5h2v20h-2z', '#e8b410'], ['M64 12h8v6h-8z', '#aab0b2']],
  cluster: [['M3 4h8v22H3z', '#aab0b2'], ['M10 4h50v22H10z', '#d9d2bd'], ['M60 6l9 5v8l-9 5z', '#6f4ea3'], ['M18 10a3 3 0 1 0 .1 0zM30 10a3 3 0 1 0 .1 0zM42 10a3 3 0 1 0 .1 0zM53 10a3 3 0 1 0 .1 0zM24 17a3 3 0 1 0 .1 0zM36 17a3 3 0 1 0 .1 0zM48 17a3 3 0 1 0 .1 0z', '#e06a1c']],
  napalm: [['M1 15C14 5 24 4 38 4s24 1 37 11C62 25 52 26 38 26S14 25 1 15z', '#c93a1f'], ['M26 4h4v22h-4zM46 4h4v22h-4z', '#17191a'], ['M30 4h3v22h-3zM43 4h3v22h-3z', '#e8b410']],
  smoke: [['M6 8h8v14H6zM58 5c8 1 12 5 13 10-1 5-5 9-13 10z', '#565c62'], ['M14 6h6v18h-6zM21 4h6v22h-6zM28 4h6v22h-6zM35 4h6v22h-6zM42 4h6v22h-6zM49 4h6v22h-6zM55 6h4v18h-4z', '#c3ccd0']],
  gas: [['M58 13h12v4H58zM66 7h3v16h-3z', '#d9a03c'], ['M8 15c0-7 6-11 14-11h24c8 0 12 4 14 11-2 7-6 11-14 11H22C14 26 8 22 8 15z', '#4a9a44'], ['M22 4h4v22h-4zM42 4h4v22h-4z', '#a6d92e'], ['M4 3h4v24H4zM56 3h3v24h-3zM6 3h52v2H6zM6 25h52v2H6z', '#17191a']],
  rockets: [['M56 5l10 3-10 3zM56 12l12 3-12 3zM56 19l10 3-10 3z', '#e06a1c'], ['M10 3h46v24H10z', '#2f6d9b'], ['M16 3h3v24h-3zM48 3h3v24h-3z', '#aab0b2']],
  heavy: [['M1 1h11l10 9v10L12 29H1z', '#3d4346'], ['M10 10l12-7h32v24H22L10 20z', '#565c63'], ['M54 3c12 1 18 6 20 12-2 6-8 11-20 12zM24 3h4v24h-4zM46 3h3v24h-3z', '#e8b410']],
};
