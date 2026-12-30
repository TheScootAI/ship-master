import type * as T from 'three/webgpu';

/**
 * For a picture that is drawn in one go, with smooth edges. The four samples behind each dot are only needed while it is being drawn: told so,
 * a phone keeps them inside its graphics chip and never writes them to memory, 36 MB and a depth of 18 MB for one screen, every frame.
 * Not for a picture that is drawn in parts, and whoever reads the depth afterwards has to say `storeMultisampledDepthBuffer = true`.
 */
export function once<R extends T.RenderTarget>(target: R): R { target.storeMultisampledColorBuffer = target.storeMultisampledDepthBuffer = false; return target; }
