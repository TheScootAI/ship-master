import * as T from 'three/webgpu';

type Mean = [red: number, green: number, blue: number];
/** Its dots, one by one. */
function dots(img: HTMLImageElement): Uint8Array {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!, w = (c.width = img.naturalWidth), h = (c.height = img.naturalHeight);
  g.drawImage(img, 0, 0);
  const d = new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
  c.width = c.height = 0; // Safari keeps the memory of a canvas for long
  return d;
}
/** Whether these are the dots of the picture that is on average this color, from 0 to 255. */
export function looksLike(d: Uint8Array, [r, g, b]: Mean, off = 14): boolean {
  let n = 0; const sum = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4 * 37) { n++; for (let k = 0; k < 3; k++) sum[k] += d[i + k]; }
  return n > 0 && [r, g, b].every((v, k) => Math.abs(sum[k] / n - v) < off);
}

/**
 * A picture out of the page itself, with the color that it has on average. It shows up a moment later, and `here` is told.
 *
 * An iPhone now and then put one picture in the place of another of the same size: Frank's face got the relief of the skin for a color, and was dark brown
 * with flat blue eyes. So the graphics chip never gets an image to unpack by itself. The dots are read here, compared with what they should be, and handed
 * over as plain numbers. A picture that is wrong, or that a phone short of memory could not unpack, is tried again from a copy of its own.
 */
export function picture(url: string, mean: Mean, here?: () => void): T.DataTexture {
  const t = new T.DataTexture(null, 1, 1);
  t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.flipY = true;
  // In the page it is a line of text. Only the development server has it as a file.
  const file = url.startsWith('data:') ? Promise.resolve(new Blob([Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0))], { type: url.slice(5, url.indexOf(';')) })) : fetch(url).then((r) => r.blob());
  const open = async (left: number): Promise<void> => {
    const own = URL.createObjectURL(await file), img = new Image(); img.src = own;
    try {
      await img.decode();
      const d = dots(img);
      if (!looksLike(d, mean)) throw new Error('Another picture');
      t.image = { data: d, width: img.naturalWidth, height: img.naturalHeight }; t.needsUpdate = true; here?.();
    } catch (e) { if (left) setTimeout(() => void open(left - 1), 400 * (9 - left)); else console.warn('A picture is missing:', e); }
    URL.revokeObjectURL(own);
  };
  void open(8);
  return t;
}
