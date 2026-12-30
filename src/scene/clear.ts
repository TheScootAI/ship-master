import * as T from 'three/webgpu';

type Loose = Record<string, unknown>;
const pictures = new WeakMap<T.Material, Set<T.Texture>>();

/** The pictures a material is made with, also those that its nodes read. */
function picturesOf(m: T.Material): Set<T.Texture> {
  let found = pictures.get(m);
  if (found) return found;
  found = new Set();
  const seen = new Set<unknown>(), todo: unknown[] = Object.values(m);
  while (todo.length) {
    const v = todo.pop() as Loose | null;
    if (!v || typeof v !== 'object' || seen.has(v)) continue;
    seen.add(v);
    if (v.isTexture) found.add(v as unknown as T.Texture);
    else if (v.isNode || Array.isArray(v)) todo.push(...Object.values(v));
  }
  pictures.set(m, found);
  return found;
}

const usedBy = (scenes: T.Scene[]) => {
  const things = new Set<T.Object3D>(), shapes = new Set<T.BufferGeometry>(), paints = new Set<T.Material>(), images = new Set<T.Texture>();
  for (const scene of scenes) {
    if (scene.environment) images.add(scene.environment);
    if (scene.background instanceof T.Texture) images.add(scene.background);
    scene.traverse((o) => {
      things.add(o);
      const { geometry, material } = o as T.Mesh;
      if (geometry) shapes.add(geometry);
      for (const m of Array.isArray(material) ? material : material ? [material] : []) if (!paints.has(m)) { paints.add(m); for (const t of picturesOf(m)) images.add(t); }
    });
  }
  return { things, shapes, paints, images };
};

/**
 * Gives back what these scenes hold on the graphics chip, except for what the `living` ones use too: many places share their shapes, metals
 * and clothes. Every object has to say goodbye by itself, because a shared shape or material would remember it, and with it the whole place.
 */
export function clear(scenes: T.Scene[], living: T.Scene[]): void {
  const gone = usedBy(scenes), kept = usedBy(living);
  for (const o of gone.things) if ('dispose' in o) (o as unknown as { dispose(): void }).dispose(); else (o as T.Object3D).dispatchEvent({ type: 'dispose' } as never); // a lamp gives back its shadows
  for (const g of gone.shapes) if (!kept.shapes.has(g)) g.dispose();
  for (const m of gone.paints) if (!kept.paints.has(m)) m.dispose();
  for (const t of gone.images) if (!kept.images.has(t)) t.dispose();
}
