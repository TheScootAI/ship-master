import * as T from 'three/webgpu';
import { Doomsday } from './doomsday';

/** The ship from outside, for when there is no inside anymore. */
export class Farewell {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(27, 1, 3, 4000);
  readonly monitorCamera = new T.PerspectiveCamera(27, 0.82 / 0.56, 3, 4000);
  private doom = new Doomsday();

  constructor() { this.scene.background = new T.Color(0x020304); this.scene.environmentIntensity = 0; this.scene.add(this.doom.group); }
  resize(w: number, h: number): void { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.monitorCamera.updateProjectionMatrix(); }
  /** `t` counts from the moment the screen said zero. */
  update(t: number, still: boolean): void { for (const c of [this.monitorCamera, this.camera]) this.doom.frame(c, t, still); this.doom.update(t, this.camera, still); }
  showEverything(): void { this.doom.group.traverse((o) => { o.visible = true; o.frustumCulled = false; }); }
}
