import { CREW } from '../game/stack';
import type { StackResult } from '../game/stack';

const WORDS = ['Nobody', 'One', 'Two', 'Three', 'All four'];

/** What the monitor says once the wall is gone. */
export function tallyOf(r: StackResult): { title: string; line: string } {
  const n = r.saved, gun = r.launcher ? '' : ' The launcher has to follow later.';
  if (n === CREW.length) return { title: 'It holds', line: r.perfect === r.total ? 'Every course perfect, and not a speck on anybody.' : `${WORDS[n]} still clean.${gun}` };
  if (!n) return { title: r.courses ? 'Well done, all four' : 'What wall?', line: `Nobody was behind enough of it.${gun}` };
  return { title: 'Good in parts', line: `${WORDS[n]} still clean. The rest know where the wall was.${gun}` };
}

/** The end of the line on the bridge. */
export const walled = (r: StackResult): string => (r.launcher ? `${r.courses} courses high` : r.courses ? 'without its launcher' : 'without a wall');
/** The line on the Codes screen. */
export const built = (r: StackResult): [string, string] => [`${r.courses} of ${r.total} courses`, `, ${r.perfect} perfect, ${r.saved} of ${CREW.length} clean${r.launcher ? '' : ', no launcher'}`];
