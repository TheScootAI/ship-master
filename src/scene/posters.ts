import * as T from 'three/webgpu';
import { attribute, texture, uniform, uv, vec2, vec3, mix } from 'three/tsl';
import url from '../textures/gym-posters.webp';
import { picture } from './picture';

// Three film posters side by side in one picture (tools/gym-posters.py). The hero on them is the ship's own, and nobody real.

const MEAN: [number, number, number] = [135, 98, 71];
/** `place` hangs number `i` up, which shows poster `n`, with its middle at a spot and a little crooked. */
export function posters(many: number): { mesh: T.InstancedMesh; place: (i: number, n: number, x: number, y: number, z: number, turn: number) => void } {
  const g = new T.PlaneGeometry(0.64, 0.907), which = new T.InstancedBufferAttribute(new Float32Array(many), 1), here = uniform(0), map = picture(url, MEAN, () => { here.value = 1; }); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4; g.setAttribute('which', which);
  const m = new T.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 }); m.colorNode = mix(vec3(0.24, 0.12, 0.06), texture(map, vec2(uv().x.add(attribute<'float'>('which', 'float')).div(3), uv().y)).rgb, here);
  const mesh = new T.InstancedMesh(g, m, many), o = new T.Object3D(); mesh.receiveShadow = true; mesh.frustumCulled = false;
  return { mesh, place: (i, n, x, y, z, turn) => { o.position.set(x, y, z); o.rotation.z = turn; o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); which.setX(i, n); } };
}
