import * as T from 'three/webgpu';
import { Fn, float, mix, pass, rand, renderOutput, screenCoordinate, screenUV, time, uniform, uv, vec2 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { Strike } from '../game/game';
import { LaserRun } from '../game/laser';
import { Battlefield } from './battlefield';
import { BridgeScene, type ViewRect } from './bridge';

/**
 * Draws the two places in the game with one renderer: the bridge, and the
 * ground as the gunship monitor sees it. Uses WebGPU, or WebGL 2 where a
 * browser does not have it.
 */
export class Stage {
  readonly room = new BridgeScene();
  readonly field = new Battlefield();
  private roomView: T.RenderPipeline;
  private fieldView: T.RenderPipeline;
  /** What the crew monitor shows while the camera flies up to it. */
  private feed = new T.RenderTarget(738, 504, { type: T.HalfFloatType, samples: 4 });
  private size = { w: 1, h: 1 };
  /** The monitor's own look (glow, grain, dark corners) comes up after the camera lands on it. */
  private settled = uniform(0);

  get feedMap(): T.Texture { return this.feed.texture; }

  /** Fails if the device has no 3D graphics at all. */
  static async open(canvas: HTMLCanvasElement, onLost: () => void): Promise<Stage> {
    const renderer = new T.WebGPURenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.onDeviceLost = onLost;
    await renderer.init();
    return new Stage(renderer);
  }

  private constructor(private renderer: T.WebGPURenderer) {
    // Pictures drawn into a target are stored top row first, and the monitor's material expects bottom first.
    this.feed.texture.repeat.set(1, -1);
    this.feed.texture.offset.set(0, 1);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    const room = pass(this.room.scene, this.room.camera).getTextureNode('output');
    this.roomView = new T.RenderPipeline(renderer, room.add(bloom(room, 0.32, 0.55, 0.62)));

    const ground = pass(this.field.scene, this.field.camera).getTextureNode('output');
    const glow = bloom(ground, 0.38, 0.55, 1);
    const shot = Fn(() => {
      const picture = ground.rgb.add(glow.rgb.mul(this.settled.mul(0.7).add(0.3))).mul(this.field.flash.mul(1.3).add(1));
      const grain = rand(uv().add(vec2(time.mul(0.37).fract(), time.mul(0.73).fract()))).sub(0.5).mul(0.05);
      const lines = screenCoordinate.y.mul(2.1).sin().mul(0.022).add(1);
      const edge = float(1).sub(screenUV.sub(0.5).length().pow(2.6).mul(1.9)).clamp(0.12, 1);
      return mix(picture, picture.mul(lines).mul(edge).add(grain.mul(picture.r.add(0.28))), this.settled).max(0);
    })();
    // The usual film look bleaches the beam's orange to beige, so the monitor keeps its colors pure.
    this.fieldView = new T.RenderPipeline(renderer, mix(renderOutput(shot, T.ACESFilmicToneMapping, T.SRGBColorSpace), renderOutput(shot.mul(1.12), T.NeutralToneMapping, T.SRGBColorSpace), this.settled));
    this.fieldView.outputColorTransform = false;
  }

  resize(w: number, h: number, view: ViewRect, pixelRatio: number): void {
    this.size = { w, h };
    this.room.resize(w, h, view);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h, false);
  }

  /**
   * Builds the ground's shaders ahead of time, so the first launch does not hitch.
   * Draws over the page, so draw the bridge again right after.
   */
  warmUp(): void {
    const trial = new LaserRun('veteran', 1, '');
    this.field.resize(this.size.w, this.size.h, trial);
    this.field.update(trial, true);
    this.field.showEverything();
    this.drawFeed();
    this.fieldView.render();
  }

  /**
   * Draws one frame: the ground while a run fills the screen, and the bridge otherwise.
   * `still` is for people who asked for less motion.
   */
  draw(dt: number, still: boolean, paused: boolean, run: Strike | null): void {
    const { room, field, renderer } = this;
    room.zoom(!!run, dt, still, this.feedMap);
    if (run) {
      field.resize(this.size.w, this.size.h, run);
      field.update(run, still);
      if (room.zoomedIn) {
        this.settled.value = still ? 1 : Math.min(1, this.settled.value + dt * 3);
        this.fieldView.render();
        return;
      }
    }
    this.settled.value = 0;
    if (room.zooming) this.drawFeed();
    room.update(dt, still || (paused && !room.zooming));
    renderer.setRenderTarget(null);
    this.roomView.render();
  }

  close(): void { this.feed.dispose(); this.renderer.dispose(); }

  private drawFeed(): void {
    this.renderer.setRenderTarget(this.feed);
    this.renderer.render(this.field.scene, this.field.monitorCamera);
    this.renderer.setRenderTarget(null);
  }
}
