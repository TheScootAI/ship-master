/** Which of `many` lines about something comes next, when none may come twice: the first one after `last` that is not in `spoken`, or only `only`. -1 when there is none left, or with `topic` as soon as one of them was said. */
export function unsaid(spoken: ReadonlySet<string>, key: string, many: number, last: number, only?: number, topic = false): number {
  const all = Array.from({ length: many }, (_, i) => (last + 1 + i) % many), fresh = (i: number) => !spoken.has(`${key}-${i}`);
  if (topic && !all.every(fresh)) return -1;
  return only !== undefined ? (fresh(only) ? only : -1) : all.find(fresh) ?? -1;
}
