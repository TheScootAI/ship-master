import * as T from 'three/webgpu';
import type { FrankRun } from '../game/frank';
import { OilRun } from '../game/oil';
import { smooth } from './planet';
import { Cabin } from './cabin';
import { Caller } from './caller';
import { Skies } from './skies';

/** How much of the picture the sky keeps once the cabin camera is on. */
const SEAM = 0.37;
/** On the oil run there is more to see outside. */
const OIL_SEAM = 0.44;

/** Frank's flight: the Pelican from outside on top, and what he is doing in there underneath. */
export class Cutaway {
  readonly skies = new Skies();
  readonly cabin = new Cabin();
  readonly caller = new Caller();
  /** Both views, drawn into one picture. */
  readonly picture = new T.RenderTarget(2, 2, { type: T.HalfFloatType, samples: 4, storeMultisampledDepthBuffer: false });
  /** Where the sky ends, 0 to 1 from the top. */
  seam = 1;
  /** Page pixels at the bottom that something else covers. */
  clear = 100;
  private rest = SEAM;
  private size = { w: 1, h: 1, ratio: 1 };

  constructor() {
    // The second view is drawn over the first without wiping it, so nothing may show through.
    const box = new T.Mesh(new T.BoxGeometry(9, 9, 16), new T.MeshBasicMaterial({ color: 0x07090b, side: T.BackSide }));
    this.cabin.scene.background = null; this.cabin.scene.add(box);
  }

  // What the crew monitor shows while the camera flies up to it.
  get scene(): T.Scene { return this.skies.scene; }
  get monitorCamera(): T.PerspectiveCamera { return this.skies.camera; }

  resize(w: number, h: number, ratio: number): void {
    this.size = { w, h, ratio };
    const pw = Math.max(2, Math.floor(w * ratio)), ph = Math.max(2, Math.floor(h * ratio));
    if (this.picture.width !== pw || this.picture.height !== ph) this.picture.setSize(pw, ph);
  }

  /** Where a video call goes, in page pixels: at the top left of the sky, under the clock. */
  get frame(): { x: number; y: number; w: number; h: number } { const w = Math.round(Math.min(112, this.size.w * 0.27)); return { x: this.rest === OIL_SEAM ? this.size.w - w - 14 : 14, y: Math.min(88, Math.round(this.size.h * 0.108)), w, h: Math.round(w / this.caller.camera.aspect) }; }

  showEverything(): void { this.skies.showEverything(); this.cabin.showEverything(); this.caller.showEverything(); this.seam = SEAM; }

  update(run: FrankRun, still: boolean): void {
    // The cabin camera comes on while he still looks like a professional.
    const k = run instanceof OilRun ? smooth(0, 0.55, run.time - run.opensAt) : smooth(0.95, 1.5, run.time);
    this.rest = run instanceof OilRun ? OIL_SEAM : SEAM;
    this.seam = 1 - (1 - this.rest) * (still ? Math.round(k) : k);
    this.skies.update(run, still); this.cabin.update(run, still); this.caller.update(run, still);
  }

  /** Draws the sky and then the cabin, each in its own part of the picture. */
  draw(renderer: T.WebGPURenderer): void {
    const { picture, skies, cabin, size: { w, h } } = this, W = picture.width, H = picture.height, cut = Math.round(H * this.seam);
    const part = (y: number, tall: number, x = 0, wide = W) => { picture.viewport.set(x, y, wide, tall); picture.scissor.set(x, y, wide, tall); picture.scissorTest = true; };
    skies.resize(W / cut);
    renderer.setRenderTarget(picture);
    part(0, cut);
    renderer.render(skies.scene, skies.camera);
    renderer.autoClearColor = false;
    if (this.caller.open > 0) { // it opens from its middle
      const { frame } = this, px = W / w, tall = frame.h * this.caller.open;
      part(Math.round((frame.y + (frame.h - tall) / 2) * px), Math.max(1, Math.round(tall * px)), Math.round(frame.x * px), Math.round(frame.w * px));
      renderer.render(this.caller.scene, this.caller.camera);
    }
    if (cut < H - 1) {
      // It slides up from below: always the same picture, and only as much of it as fits.
      const whole = h * (1 - this.rest), frame = Math.max(120, whole - this.clear);
      cabin.resize(w / frame);
      cabin.camera.setViewOffset(w, frame, 0, 0, w, ((H - cut) / H) * h);
      part(cut, H - cut);
      cabin.outdoors();
      renderer.render(cabin.scene, cabin.camera);
    }
    renderer.autoClearColor = true;
    picture.viewport.set(0, 0, W, H); picture.scissor.set(0, 0, W, H); picture.scissorTest = false;
    renderer.setRenderTarget(null);
  }

  close(): void { this.picture.dispose(); }
}
