// What the bots fly in the new extraction, on its own, to hold next to the wiki's picture. Used by tests/jet.mjs with URL=http://localhost:4602/tests/craft.html. Not part of the game.
import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dropship, gunship, shard, tornEngine } from '../src/scene/botcraft';
import { reflections } from '../src/scene/contact';
import { foot, head, UP, yoke } from '../src/scene/flamesentry';
import { coating } from '../src/scene/paint';

/** The Flame Sentry, put together and turned the way the wiki shows it, with its middle at zero. */
const flame = (): T.BufferGeometry => mergeGeometries([foot(), yoke().translate(0, UP, 0), head().translate(0, UP, 0)]).translate(0, -0.5, 0).rotateY(Math.PI);
const made = { flame, gunship: () => gunship(false), wreck: () => gunship(true), dropship: () => dropship(false), ruin: () => dropship(true), engine: tornEngine, shard };
/** A view is `<what>_<from where>`. */
const FROM: Record<string, [number, number, number]> = { wiki: [-5.5, 4.2, 9], front: [0, 1.5, 11], player: [3, 3, 11], back: [5, 4, -10], low: [-5, -5, 8], side: [-11, 1.5, 0] };
async function shoot(names: string[], w: number): Promise<string[]> {
  const canvas = document.createElement('canvas'), renderer = new T.WebGPURenderer({ canvas, antialias: true }); document.body.replaceChildren(canvas); await renderer.init(); renderer.setSize(w, w, false); renderer.toneMapping = T.ACESFilmicToneMapping;
  const coat = coating(false), out: string[] = [];
  for (const name of names) {
    const [what, from] = name.split('_'), scene = new T.Scene(), mesh = new T.Mesh(made[what as keyof typeof made](), coat), k = { dropship: 3, ruin: 3, engine: 0.4, shard: 0.3, flame: 0.15 }[what] ?? 1, camera = new T.PerspectiveCamera(38, 1, 0.1, 200), sun = new T.DirectionalLight(0xffe6c4, 3.2);
    sun.position.set(-4, 8, 5); scene.background = new T.Color(0x5a6f82); scene.environment = reflections(); scene.environmentIntensity = 0.6; scene.add(mesh, sun, new T.HemisphereLight(0xb8c8dc, 0x53422f, 1));
    camera.position.set(...FROM[from]).multiplyScalar(k * 1.15); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); await renderer.renderAsync(scene, camera); await renderer.renderAsync(scene, camera); out.push(canvas.toDataURL('image/png'));
    console.warn(name, 'triangles', mesh.geometry.attributes.position.count / 3);
  }
  return out;
}
Object.assign(window, { shoot, ready: true });
