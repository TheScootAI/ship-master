import * as T from 'three/webgpu';
import airUrl from '../textures/orbit-air.webp';
import groundUrl from '../textures/orbit-ground.webp';
import cloud0 from '../textures/cumulus-0.webp';
import cloud1 from '../textures/cumulus-1.webp';
import shipUrl from '../textures/ship-crowd.webp';
import type { Crowd } from './plating';

/** Pictures painted by tools/bake-sky.py. Each file is made of grey tiles, `across` in a row, and here every tile becomes one color channel. They are inside the page, so they are there long before anything is drawn with them. */
function packed(w: number, h: number, wrap: T.Wrapping, ...files: { url: string; tiles: number; across?: number }[]): T.DataTexture {
  const d = new Uint8Array(w * h * 4), t = new T.DataTexture(d, w, h);
  t.wrapS = t.wrapT = wrap; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  let channel = 0;
  for (const { url, tiles, across = tiles } of files) {
    const from = channel, img = new Image(); channel += tiles;
    img.onload = () => {
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; const W = w * across, rows = tiles / across; c.width = W; c.height = h * rows; g.drawImage(img, 0, 0, W, h * rows);
      const p = g.getImageData(0, 0, W, h * rows).data;
      for (let k = 0; k < tiles; k++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[(y * w + x) * 4 + from + k] = p[((y + Math.floor(k / across) * h) * W + (k % across) * w + x) * 4];
      t.needsUpdate = true;
    };
    img.src = url;
  }
  return t;
}
/** A planet from orbit, repeating: clouds, towns at night, the lie of the land, and craters. */
export const orbital = packed(512, 512, T.RepeatWrapping, { url: airUrl, tiles: 2 }, { url: groundUrl, tiles: 2 });
/** Two banks of cumulus: how the sun lights them from the front right, how it comes through from behind them, how much sky they see, and how thick they are. Their tops are at the top row. */
export const cumuli = [cloud0, cloud1].map((url) => packed(768, 384, T.ClampToEdgeWrapping, { url, tiles: 4, across: 2 }));
/** How crowded it is around every part of your ship, from tools/bake-ship.mjs: slices of it, twelve in a row, close by above and further off below. */
export const CROWD: Crowd = (() => {
  const W = 79, H = 55, D = 163, across = 12, rows = Math.ceil(D / across), d = new Uint8Array(W * H * D * 2), map = new T.Data3DTexture(d, W, H, D), img = new Image();
  map.format = T.RGFormat; map.minFilter = map.magFilter = T.LinearFilter; map.unpackAlignment = 1; map.needsUpdate = true;
  img.onload = () => {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; c.width = img.width; c.height = img.height; g.drawImage(img, 0, 0);
    const p = g.getImageData(0, 0, c.width, c.height).data;
    for (let q = 0; q < 2; q++) for (let z = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0, to = ((z * H + y) * W) * 2 + q, at = (((Math.floor(z / across) + q * rows) * H + y) * c.width + (z % across) * W) * 4; x < W; x++, to += 2, at += 4) d[to] = p[at];
    map.needsUpdate = true;
  };
  img.src = shipUrl;
  return { map, low: new T.Vector3(-3.70614, -2.1672, -10.49268), size: new T.Vector3(7.505, 5.225, 15.485), cell: 0.095 };
})();
