import { describe, expect, it } from 'vitest';
import { Keeper } from '../src/scene/keep';

const shader = () => ({ usedTimes: 1 });
function chip(n: number) {
  const gone: string[] = [], caches = new Map(Array.from({ length: n }, (_, i) => [`p${i}`, { id: `p${i}`, usedTimes: 1, vertexProgram: shader(), fragmentProgram: shader() }]));
  const all = { caches, _releasePipeline: (p: { id: string }) => { gone.push(p.id); caches.delete(p.id); }, _releaseProgram: () => { gone.push('shader'); } };
  const drop = (id: string) => { const p = caches.get(id)!; for (const q of [p, p.vertexProgram, p.fragmentProgram]) q.usedTimes--; };
  return { all, caches, gone, drop, keeper: (most: number) => new Keeper({ _pipelines: all } as never, most) };
}

describe('what the graphics chip has prepared', () => {
  it('stays when its place is taken down, once', () => {
    const c = chip(3), k = c.keeper(10);
    k.hold(); k.hold();
    expect(c.caches.get('p0')!.usedTimes).toBe(2);
    c.drop('p0');
    expect(c.caches.get('p0')!.usedTimes).toBe(1); // three.js lets go at 0
  });
  it('goes when there is too much, but never while it is in use', () => {
    const c = chip(4), k = c.keeper(2);
    k.hold();
    expect(c.gone).toEqual([]);
    for (const id of ['p1', 'p2', 'p3']) c.drop(id);
    k.hold();
    expect(c.gone).toEqual(['p1', 'shader', 'shader', 'p2', 'shader', 'shader']);
    expect([...c.caches.keys()]).toEqual(['p0', 'p3']);
  });
});
