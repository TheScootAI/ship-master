import * as T from 'three/webgpu';
import { drum } from './emplacement';
import { Batch, type Coat } from './paint';
import { smooth } from './planet';
import { gauntlet } from './trooper';

const FOV = 31; // it was fitted into a picture this high, in degrees

/** Your own right arm, for the salute you give back: the dark sleeve of the bridge crew, and a glove. It hangs in front of the camera. */
export class OwnArm {
  readonly group = new T.Group();
  private bent = new T.Quaternion(); private angle = new T.Euler();

  constructor(coat: T.Material) {
    const b = new Batch(), cloth: Coat = { hex: 0x5b6672, rough: 0.92, metal: 0, tile: 'cloth', scale: 0.1 }, piping: Coat = { hex: 0xf0b820, rough: 0.55 }, hem: Coat = { hex: 0x2a2c30, rough: 0.8 };
    gauntlet(b, piping); b.add(hem, drum([[0.03, 0.006], [0.0415, 0.008], [0.0432, 0.013], [0.0425, 0.02]], 32));
    b.add(cloth, drum([[0.03, 0.012], [0.041, 0.016], [0.043, 0.03], [0.044, 0.075], [0.0425, 0.079], [0.046, 0.14], [0.051, 0.21], [0.056, 0.3], [0.06, 0.4], [0.06, 0.6]], 32));
    for (const y of [0.036, 0.064]) b.add(piping, drum([[0.0435, y], [0.0458, y + 0.001], [0.0459, y + 0.008], [0.0437, y + 0.009]], 32));
    const m = new T.Mesh(b.build(), coat); m.rotation.set(Math.PI, 0, 0); this.group.add(m); this.group.visible = false; // it was made hanging, and it stands up
  }

  /** `d` is how long ago you saluted, in seconds. Call it when the camera is where it has to be. */
  pose(camera: T.PerspectiveCamera, d: number, still: boolean): void {
    const { group } = this, up = still ? +(d > 0 && d < 1.9) : smooth(0, 0.34, d) * smooth(2.25, 1.85, d);
    group.visible = up > 0; if (!group.visible) return;
    const size = Math.tan((camera.fov * Math.PI) / 360) / Math.tan((FOV * Math.PI) / 360);
    group.quaternion.copy(camera.quaternion).multiply(this.bent.setFromEuler(this.angle.set(-0.2 - 0.5 * (1 - up), -1.85, 0.13 - 0.5 * (1 - up)))); group.scale.setScalar(size);
    group.position.set((0.41 * Math.min(0.42, camera.aspect * 0.62) + 0.06 * (1 - up)) * size, (-0.225 - 0.4 * (1 - up)) * size, -1.45).applyQuaternion(camera.quaternion).add(camera.position); group.updateMatrixWorld(true);
  }
}
