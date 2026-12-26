import * as T from 'three/webgpu';
import { Fn, float, mix, pass, rand, renderOutput, screenCoordinate, screenUV, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { Strike } from '../game/game';
import { EagleRun } from '../game/eagle';
import { LaserRun } from '../game/laser';
import { LoadRun } from '../game/load';
import { Bay } from './bay';
import { Battlefield } from './battlefield';
import { BridgeScene, type ViewRect } from './bridge';

export type Place = 'heat' | 'daylight' | 'bay';

/**
 * Draws the three places in the game with one renderer: the bridge, the
 * ground as the gunship monitor sees it, and the pod bay. Uses WebGPU, or WebGL 2 where a
 * browser does not have it.
 */
export class Stage {
  readonly room = new BridgeScene();
  readonly field = new Battlefield();
  readonly bay = new Bay();
  private roomView: T.RenderPipeline;
  private fieldView: T.RenderPipeline;
  private bayView: T.RenderPipeline;
  /** Which of the two the crew monitor shows while the camera is on its way. */
  private loading = false;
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
    renderer.shadowMap.enabled = true; // only the pod bay casts any
    renderer.shadowMap.type = T.PCFShadowMap;
    const room = pass(this.room.scene, this.room.camera).getTextureNode('output');
    this.roomView = new T.RenderPipeline(renderer, room.add(bloom(room, 0.32, 0.55, 0.62)));

    const ground = pass(this.field.scene, this.field.camera).getTextureNode('output');
    const glow = bloom(ground, 0.38, 0.55, 1);
    const heat = this.field.natural.oneMinus(); // the monitor's own look belongs to the heat camera
    const shot = Fn(() => {
      const raw = ground.rgb.add(glow.rgb.mul(this.settled.mul(0.7).add(0.3))).mul(this.field.flash.mul(heat.mul(0.9).add(0.4)).add(1));
      const picture = mix(raw, mix(vec3(raw.dot(vec3(0.3, 0.6, 0.1))), raw, 1.1).mul(0.88).max(0), this.field.natural);
      const grain = rand(uv().add(vec2(time.mul(0.37).fract(), time.mul(0.73).fract()))).sub(0.5).mul(0.05).mul(heat.mul(0.75).add(0.25));
      const lines = screenCoordinate.y.mul(2.1).sin().mul(0.022).mul(heat).add(1);
      const edge = float(1).sub(screenUV.sub(0.5).length().pow(2.6).mul(heat.mul(1.1).add(0.8))).clamp(0.12, 1);
      return mix(picture, picture.mul(lines).mul(edge).add(grain.mul(picture.r.add(0.28))), this.settled).max(0);
    })();
    // The usual film look bleaches the beam's orange to beige, so the monitor keeps its colors pure.
    this.fieldView = new T.RenderPipeline(renderer, mix(renderOutput(shot, T.ACESFilmicToneMapping, T.SRGBColorSpace), renderOutput(shot.mul(1.12), T.NeutralToneMapping, T.SRGBColorSpace), this.settled.mul(this.field.natural.oneMinus())));
    this.fieldView.outputColorTransform = false;

    const bench = pass(this.bay.scene, this.bay.camera).getTextureNode('output');
    const lit = Fn(() => bench.rgb.add(bloom(bench, 0.28, 0.45, 1.1).rgb.mul(this.settled.mul(0.7).add(0.3))).mul(mix(float(1), float(1).sub(screenUV.sub(0.5).length().pow(3).mul(1.25)).clamp(0.25, 1), this.settled)))();
    this.bayView = new T.RenderPipeline(renderer, vec4(lit, 1));
  }

  resize(w: number, h: number, view: ViewRect, pixelRatio: number): void {
    this.size = { w, h };
    this.room.resize(w, h, view);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h, false);
  }

  /**
   * Builds the shaders of one place ahead of time, so the first launch does not hitch. Call it
   * on separate frames for the heat camera, Eagle-1's daylight and the pod bay.
   * Draws over the page, so draw the bridge again right after.
   */
  warmUp(place: Place): void {
    this.loading = place === 'bay';
    if (place === 'bay') {
      const pod = new LoadRun('veteran', 1, '');
      this.bay.resize(this.size.w, this.size.h, pod);
      this.bay.update(pod, 0, true);
      this.bay.showEverything();
    } else {
      const trial = place === 'daylight' ? new EagleRun('veteran', 1, '') : new LaserRun('veteran', 1, '');
      this.field.resize(this.size.w, this.size.h, trial);
      this.field.update(trial, true);
      this.field.showEverything();
    }
    this.drawFeed();
    (this.loading ? this.bayView : this.fieldView).render();
  }

  /**
   * Draws one frame: the ground or the pod bay while a run fills the screen, and the bridge otherwise.
   * `still` is for people who asked for less motion.
   */
  draw(dt: number, still: boolean, paused: boolean, run: Strike | LoadRun | null): void {
    const { room, field, bay, renderer } = this;
    room.zoom(!!run, dt, still, this.feedMap);
    if (run) {
      this.loading = run instanceof LoadRun;
      if (run instanceof LoadRun) { bay.resize(this.size.w, this.size.h, run); bay.update(run, dt, still); }
      else { field.resize(this.size.w, this.size.h, run); field.update(run, still); }
      if (room.zoomedIn) {
        this.settled.value = still ? 1 : Math.min(1, this.settled.value + dt * 3);
        (this.loading ? this.bayView : this.fieldView).render();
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
    const place = this.loading ? this.bay : this.field;
    this.renderer.render(place.scene, place.monitorCamera);
    this.renderer.setRenderTarget(null);
  }
}
