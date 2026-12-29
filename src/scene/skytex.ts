import * as T from 'three/webgpu';
import airUrl from '../textures/orbit-air.webp';
import groundUrl from '../textures/orbit-ground.webp';
import cloud0 from '../textures/cumulus-0.webp';
import cloud1 from '../textures/cumulus-1.webp';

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
