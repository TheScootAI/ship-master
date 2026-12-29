// The ship for the Home Screen icon, on its own with nothing behind it. Used by tests/icon.mjs. Not part of the game.
import * as T from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, min, mix, normalWorld, positionLocal, positionWorld, smoothstep, step, uniform, vec3, vec4 } from 'three/tsl';
import { destroyer } from '../src/scene/destroyer';

type P3 = [number, number, number];
/** `key` is where the hard warm light comes from, `rim` the second one, `roll` turns the picture. */
export interface Shot { from: P3; to: P3; fov: number; roll?: number; key?: P3; rim?: P3; keyK?: number; rimK?: number; trench?: number }
let ready: { renderer: T.WebGPURenderer; canvas: HTMLCanvasElement; scene: T.Scene } | undefined;
const trench = uniform(1), key = uniform(new T.Vector3()), rim = uniform(new T.Vector3()), keyK = uniform(1), rimK = uniform(1);

/** The ship's own paint, but only its large shapes: seams and wear are lost at the size of an icon. */
const paint = Fn(() => {
  const skin = attribute<'vec4'>('skin', 'vec4'), n = normalWorld, eye = cameraPosition.sub(positionWorld).normalize();
  const edge = n.dot(eye).abs().oneMinus().pow(3), up = n.y.mul(0.5).add(0.5);
  // What the shot in front of the nose throws back at the ship.
  const way = vec3(-0.08, -0.9, -9.6).sub(positionWorld), far = way.length(), beam = vec3(7, 2.9, 0.5).mul(n.dot(way.div(far)).max(0)).div(far.mul(far).mul(0.22).add(1)).mul(trench);
  const light = vec3(3.3, 2.75, 2.1).mul(n.dot(key).max(0)).mul(keyK).add(vec3(0.35, 1.1, 1.9).mul(n.dot(rim).max(0)).mul(rimK)).add(mix(vec3(0.03, 0.1, 0.15), vec3(0.09, 0.1, 0.13), up)).add(beam);
  const gloss = vec3(1.6, 1.1, 0.5).mul(n.dot(key.add(eye).normalize()).max(0).pow(30)).mul(skin.a.min(1)).mul(keyK).add(vec3(0.5, 0.38, 0.2).mul(edge).mul(0.35));
  const gold = smoothstep(0.5, 0.7, skin.r).mul(smoothstep(0.2, 0.05, skin.b)), coat = mix(skin.rgb.mul(light), vec3(1.45, 0.68, 0.012).mul(n.dot(key).max(0).mul(0.7).add(0.55)), gold); // the yellow stays yellow in any light
  // Between the two lanes are hundreds of small boxes, which turn to noise: here it is one strip of light.
  const at = positionLocal, slot = step(-0.31, at.x).mul(step(at.x, 0.15)).mul(step(0.2, at.y)).mul(step(at.y, 0.72)).mul(step(at.z, 1.35)).mul(step(-7.15, at.z));
  const fire = mix(vec3(0.16, 0.05, 0.004), vec3(2.6, 1.25, 0.12), smoothstep(0.2, 0, at.x.add(0.08).abs())).mul(trench);
  // The seams of the deck look like planks from here: the deck is one dark plate with a gold edge.
  const side = min(at.x.sub(0.14).abs(), at.x.sub(1.16).abs()).min(at.x.add(0.3).abs()).min(at.x.add(1.02).abs());
  const inside = step(0.05, side), flat = step(0.645, at.y).mul(step(at.y, mix(float(0.69), float(0.675), inside))).mul(step(0.9, n.y).max(inside)).mul(step(at.z, 1.3));
  const deck = mix(vec3(0.02, 0.032, 0.045), vec3(0.95, 0.5, 0.03), step(side, 0.075)).mul(vec3(1.1).add(n.dot(key).max(0)));
  const shown = mix(mix(coat, deck, flat).add(gloss.mul(0.35)), skin.rgb.mul(skin.a), smoothstep(1.2, 1.6, skin.a));
  return vec4(mix(shown, fire, slot), float(1));
});

async function shoot(shots: Shot[], w: number): Promise<string[]> {
  if (!ready) {
    const canvas = document.createElement('canvas'), renderer = new T.WebGPURenderer({ canvas, antialias: true, alpha: true });
    document.body.replaceChildren(canvas); await renderer.init();
    renderer.setSize(w, w, false); renderer.toneMapping = T.ACESFilmicToneMapping; renderer.setClearColor(0, 0);
    const m = new T.MeshBasicNodeMaterial(); m.fragmentNode = paint();
    const scene = new T.Scene(); scene.add(new T.Mesh(destroyer(), m)); ready = { renderer, canvas, scene };
  }
  const { renderer, canvas, scene } = ready, out: string[] = [];
  for (const s of shots) {
    const camera = new T.PerspectiveCamera(s.fov, 1, 0.1, 400), roll = s.roll ?? 0;
    camera.position.set(...s.from); camera.lookAt(...s.to); camera.rotateZ(roll); camera.updateMatrixWorld();
    key.value.set(...(s.key ?? [0.5, 0.8, -0.4])).normalize(); rim.value.set(...(s.rim ?? [-0.6, -0.5, -0.2])).normalize(); keyK.value = s.keyK ?? 1; rimK.value = s.rimK ?? 1; trench.value = s.trench ?? 1;
    await renderer.renderAsync(scene, camera); await renderer.renderAsync(scene, camera);
    out.push(canvas.toDataURL('image/png'));
  }
  return out;
}
Object.assign(window, { shoot, ready: true });
