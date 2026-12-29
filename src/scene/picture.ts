import * as T from 'three/webgpu';

/**
 * A picture out of the page itself. It shows up a moment later, and `here` is told. A phone that is short of memory can fail to unpack one,
 * and then a face, or the whole ground, would stay dark for good. So it is tried again.
 */
export function picture(url: string, here?: () => void): T.Texture {
  const t = new T.Texture();
  const open = (left: number): void => {
    const img = new Image(); img.src = url;
    img.decode().then(() => { t.image = img; t.needsUpdate = true; here?.(); }, () => { if (left) setTimeout(open, 400 * (9 - left), left - 1); });
  };
  open(8);
  return t;
}
