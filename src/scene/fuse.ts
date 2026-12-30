import * as T from 'three/webgpu';
import { manyColored, plain, together } from './gear';

/**
 * Makes one mesh of all the ones right inside `room` that are made of used metal, whatever their color. For the parts that never move by themselves:
 * call it when the fixed part of a place stands, before anything else goes in. The room itself may move, with all that is in it.
 * It leaves alone what is turned (the wear goes by the directions of a part), what has something fixed to it, and `but`: whatever moves, hides or changes.
 */
export function fuse(room: T.Object3D, but: Iterable<T.Object3D> = []): void {
  const keep = new Set(but), kinds = new Map<string, T.Mesh<T.BufferGeometry, T.Material>[]>();
  for (const o of room.children) {
    if (!(o instanceof T.Mesh) || o instanceof T.InstancedMesh || o instanceof T.SkinnedMesh || o.children.length || keep.has(o) || !o.visible || Array.isArray(o.material) || !plain(o.material)) continue;
    const { scale: s, rotation: r } = o;
    if (r.x || r.y || r.z || s.x !== 1 || s.y !== 1 || s.z !== 1) continue;
    const kind = [o.castShadow, o.receiveShadow, o.renderOrder, o.frustumCulled, o.layers.mask].join();
    kinds.set(kind, [...(kinds.get(kind) ?? []), o]);
  }
  let look: T.Material | null = null;
  for (const all of kinds.values()) {
    const [first] = all;
    if (all.length < 2) continue;
    const whole = new T.Mesh(together(all.map((m) => { m.updateMatrix(); return [m.geometry.clone().applyMatrix4(m.matrix), m.material]; })), look ??= manyColored());
    whole.castShadow = first.castShadow; whole.receiveShadow = first.receiveShadow; whole.renderOrder = first.renderOrder; whole.frustumCulled = first.frustumCulled; whole.layers.mask = first.layers.mask;
    room.add(whole);
    room.remove(...all);
  }
}
