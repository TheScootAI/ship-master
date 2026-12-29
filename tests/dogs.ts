// The five Guard Dogs on their own, to hold next to the pictures they were made from: URL=http://localhost:4602/tests/dogs.html node tests/jet.mjs dogs guarddog,rover-back 700. Not part of the game.
import * as T from 'three/webgpu';
import type { DogId } from '../src/game/config';
import { reflections } from '../src/scene/contact';
import { Kennel, kennelPack } from '../src/scene/drones';

const FROM: Record<string, [number, number, number]> = { front: [-1.1, 0.15, -1.25], back: [0.25, 0.75, 1.7], side: [1.8, 0, 0], face: [0, 0.05, -1.5] };
async function shoot(names: string[], w: number): Promise<string[]> {
  const canvas = document.createElement('canvas'), renderer = new T.WebGPURenderer({ canvas, antialias: true });
  document.body.replaceChildren(canvas);
  await renderer.init();
  renderer.setSize(w, w, false);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const kennel = new Kennel(), out: string[] = [];
  for (const name of names) {
    const [dog, from = 'front'] = name.split('-') as [DogId, string], scene = new T.Scene();
    scene.background = new T.Color(0x767e80); scene.environment = reflections(); scene.environmentIntensity = 1.2;
    const sun = new T.DirectionalLight(0xfff0dd, 2.6), d = kennel.drone(dog), camera = new T.PerspectiveCamera(38, 1, 0.05, 50);
    sun.position.set(-3, 6, from === 'back' || from === 'pack' ? 6 : -4);
    scene.add(sun, new T.HemisphereLight(0xc9d2dc, 0x54504a, 1.6));
    if (from === 'pack') { scene.add(new T.Mesh(kennelPack(dog), kennel.coat)); camera.position.set(-0.7, 0.9, 1.6); camera.lookAt(0, 0.36, 0); } else { d.thrust = 1; scene.add(d.group); camera.position.set(...(FROM[from])); camera.lookAt(0, -0.08, 0); }
    camera.updateMatrixWorld();
    await renderer.renderAsync(scene, camera); await renderer.renderAsync(scene, camera);
    out.push(canvas.toDataURL('image/png'));
  }
  return out;
}
Object.assign(window, { shoot, ready: true });
