// Eagle-1's jet on its own, from set places, to hold next to the pictures it was made from. Used by tests/jet.mjs. Not part of the game.
import * as T from 'three/webgpu';
import { reflections } from '../src/scene/contact';
import { eagle1 } from '../src/scene/eagle1';

/** `wiki` stands where the camera of the Helldivers Wiki's picture (Eagle-1A.png) stood, worked out from the corners in it. */
const VIEWS: Record<string, { from: [number, number, number]; to?: [number, number, number]; fov?: number; fold?: number }> = {
  wiki: { from: [0, 0, 0], fov: 35 }, chase: { from: [0, 9, 17], to: [0, 0, -3] }, top: { from: [0, 24, 0.01] }, below: { from: [0, -24, 0.01] }, side: { from: [24, 0, 0] }, front: { from: [0, 1, -24] },
  back: { from: [-7, 5, 13] }, under: { from: [5, -8, -10] }, nose: { from: [4, 2, -9.5], to: [0, 0, -3.5] }, engine: { from: [5, 3.5, -3], to: [1.2, 1, 2] }, bay: { from: [3, -7, -14], to: [0, -0.5, 0], fold: 1 },
};
async function shoot(names: string[], w: number): Promise<string[]> {
  const canvas = document.createElement('canvas'), renderer = new T.WebGPURenderer({ canvas, antialias: true });
  document.body.replaceChildren(canvas);
  await renderer.init();
  renderer.setSize(w, w, false);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene(), { group, fold } = eagle1(undefined, { stores: true });
  scene.background = new T.Color(0x767684);
  scene.environment = reflections();
  scene.environmentIntensity = 1.1;
  const sun = new T.DirectionalLight(0xfff0dd, 2.6); sun.position.set(3, 9, -6);
  const sky = new T.HemisphereLight(0xb9c4dc, 0x4c4a48, 1.5);
  scene.add(group, sun, sky);
  const out: string[] = [];
  for (const name of names) {
    const v = VIEWS[name], camera = new T.PerspectiveCamera(v.fov ?? 38, 1, 0.1, 100);
    fold(v.fold ?? 0);
    if (name === 'wiki') {
      const turn = new T.Quaternion(0.2625, -0.8928, -0.0999, 0.3521).normalize().invert();
      camera.quaternion.copy(turn);
      camera.position.set(-0.064, 0.033, -3.161).multiplyScalar(-6.5).applyQuaternion(turn);
    } else { camera.position.set(...v.from); if (Math.abs(v.from[1]) > 20) camera.up.set(0, 0, -1); camera.lookAt(...(v.to ?? [0, 0, 0])); }
    camera.updateMatrixWorld();
    await renderer.renderAsync(scene, camera);
    await renderer.renderAsync(scene, camera);
    out.push(canvas.toDataURL('image/png'));
  }
  return out;
}
Object.assign(window, { shoot, ready: true });
