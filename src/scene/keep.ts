import type * as T from 'three/webgpu';

interface Program { usedTimes: number }
interface Ready { usedTimes: number; vertexProgram?: Program; fragmentProgram?: Program }
interface Pipelines { programs: Record<'vertex' | 'fragment', Map<string, unknown>>; caches: Map<string, Ready>; _releasePipeline(p: Ready): void; _releaseProgram(p: Program): void }

/** How many are kept, those in use included: about ten places. All places together have some 900. */
const MOST = 300;

/**
 * Keeps what the graphics chip has prepared for a place that is taken down. Three.js throws a shader away with the last thing that used it, and
 * then the same place had to wait for all of its shaders again on the next visit, though nothing in them had changed. They are only programs:
 * the pictures and shapes, which fill a phone's memory, still go. The ones not used for the longest go first.
 */
export class Keeper {
  private kept = new Set<Ready>();
  constructor(private renderer: T.WebGPURenderer, private most = MOST) {}

  /** Every shader there is now. */
  texts(): string[] { const all = (this.renderer as unknown as { _pipelines: Pipelines | null })._pipelines; return all ? [...all.programs.vertex.keys(), ...all.programs.fragment.keys()] : []; }

  /** Call this before a place is taken down. */
  hold(): void {
    const all = (this.renderer as unknown as { _pipelines: Pipelines | null })._pipelines;
    if (!all) return;
    for (const p of all.caches.values()) {
      if (!p.vertexProgram || !p.fragmentProgram) continue;
      const mine = this.kept.has(p);
      if (!mine) for (const q of [p, p.vertexProgram, p.fragmentProgram]) q.usedTimes++;
      if (!mine || p.usedTimes > 1) { this.kept.delete(p); this.kept.add(p); } // to the end of the line
    }
    for (const p of this.kept) {
      if (this.kept.size <= this.most) break;
      if (p.usedTimes > 1) continue; // something still stands that needs it
      this.kept.delete(p); p.usedTimes = 0; all._releasePipeline(p);
      for (const q of [p.vertexProgram!, p.fragmentProgram!]) if (--q.usedTimes === 0) all._releaseProgram(q);
    }
  }
}
