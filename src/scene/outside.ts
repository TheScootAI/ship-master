import * as T from 'three/webgpu';
import { Fn, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { EMPTY, alt, clock, deck, empty, fires, gone, heavens, nebula, orbit, paintWorld, sun, world } from './heavens';
import type { Look } from './planet';
import { LOOKS } from './planet';
import { once } from './target';

/** Where the picture of the outside hangs, as you see it from your seat. Beams, pods and the planet's edge are all measured on it. */
export const SKY = { w: 72, h: 36, y: 2.6, z: -46 };
/** The seat it is made for, how high the ship is in planets, and how far the view is tilted, so that the edge lies where `horizonAt` says (within 0.05). */
const EYE = 2.05, HIGH = 0.16, TILT = 0.6059;
/** What can be seen from the seat, in the same measure. The rest is only there for the flight to the windows. */
const SEEN = { x0: -30, x1: 30, y0: -7, y1: 27 };
const EVERY = 3;
/** The rest of the fleet: where on the picture, how long, which of the two views of the ship, and how it drifts. */
const FLEET = [{ x: -9.6, y: 11.6, long: 12, view: 0, tip: 0.05, drift: 0.05 }, { x: 12.2, y: 10.2, long: 5.4, view: 1, tip: 0.02, drift: -0.035 }, { x: 4.6, y: 14.6, long: 3.4, view: 0, tip: 0.04, drift: 0.02 }];

/** What is outside the windows: the planet, worked out dot by dot. It hardly moves, so it is drawn into a picture of its own, and only now and then. */
export class Space {
  readonly group = new T.Group();
  /** The camera is on its way out: the whole planet, straight onto the page. */
  near = false;
  time = 0;
  private look: Look = LOOKS.tundra;
  private kept = new T.RenderTarget(1360, 770, { type: T.HalfFloatType, depthBuffer: false });
  private scene = new T.Scene();
  private camera = new T.OrthographicCamera(SEEN.x0, SEEN.x1, SEEN.y1, SEEN.y0, 0, 1);
  private flat: T.Mesh; private whole: T.Mesh;
  private count = 0;
  private stale = true;
  private ships = new T.RenderTarget(1024, 256, { type: T.HalfFloatType, depthBuffer: false });
  private yard: { scene: T.Scene; camera: T.OrthographicCamera } | null = null;
  private fleet: T.Mesh[] = [];
  private toward = new T.Vector3(0.86, 0.2, -0.2).normalize();

  constructor() {
    const paint = () => { const m = new T.MeshBasicNodeMaterial({ fog: false }); m.fragmentNode = Fn(() => vec4(heavens(), 1))(); return m; };
    // `heavens` works out its colors from where a corner lies as the mesh itself sees it, so the corners are turned one way and the mesh back again.
    const way = new T.Matrix4().makeRotationX(-TILT), back = way.clone().invert();
    const sheet = (x0: number, x1: number, y0: number, y1: number, fine = 1) => new T.PlaneGeometry(x1 - x0, y1 - y0, fine, fine).translate((x0 + x1) / 2, (y0 + y1) / 2 - EYE, SKY.z).applyMatrix4(way);
    const small = new T.Mesh(sheet(SEEN.x0, SEEN.x1, SEEN.y0, SEEN.y1), paint()); small.applyMatrix4(back); small.position.set(0, EYE, 0); small.frustumCulled = false; this.scene.add(small);
    this.camera.position.set(0, 0, SKY.z + 0.5);
    const show = new T.MeshBasicNodeMaterial({ fog: false }); show.colorNode = texture(this.kept.texture, vec2(uv().x, uv().y.oneMinus())).rgb;
    this.flat = new T.Mesh(new T.PlaneGeometry(SEEN.x1 - SEEN.x0, SEEN.y1 - SEEN.y0).translate((SEEN.x0 + SEEN.x1) / 2, (SEEN.y0 + SEEN.y1) / 2, SKY.z), show);
    this.whole = new T.Mesh(sheet(-44, 44, -56, 32), paint()); this.whole.applyMatrix4(back); this.whole.position.set(0, EYE, 0); this.whole.visible = false; this.whole.frustumCulled = false;
    this.group.add(this.flat, this.whole);
    for (const f of FLEET) {
      const m = new T.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }), seen = texture(this.ships.texture, vec2(uv().x.mul(0.5).add(f.view * 0.5), uv().y.oneMinus()));
      m.colorNode = seen.rgb.mul(0.8).add(vec3(world.air).mul(seen.a).mul(0.03)); m.opacityNode = seen.a;
      const mesh = new T.Mesh(new T.PlaneGeometry(f.long, f.long / 2), m); mesh.position.set(f.x, f.y, SKY.z + 0.4); mesh.rotation.z = f.tip; this.fleet.push(mesh); this.group.add(mesh);
    }
  }

  visit(look: Look): void { this.look = look; this.count = 0; this.stale = true; }

  /** The same ship as yours, from two sides. They are so far off that a picture of each is enough. */
  private anchor(renderer: T.WebGPURenderer): void {
    if (!this.yard) {
      const scene = new T.Scene(), sky = orbit(new T.Vector3(0.75, 0.5, 0.42).normalize(), 0.8), camera = new T.OrthographicCamera(-40, 40, 10, -10, 1, 200); camera.position.z = 100;
      [[-20, new T.Euler(0.16, -1.08, 0, 'YXZ')], [20, new T.Euler(0.1, 1.25, 0, 'YXZ')]].forEach(([x, turn]) => { const ship = sky.hull(turn as T.Euler); ship.rotation.copy(turn as T.Euler); ship.updateMatrixWorld(true); const box = new T.Box3().setFromObject(ship.children[0]), mid = box.getCenter(new T.Vector3()), k = 36 / (box.max.x - box.min.x); ship.scale.setScalar(k); ship.position.set((x as number) - mid.x * k, -mid.y * k, 0); scene.add(ship); });
      this.yard = { scene, camera };
    }
    // Drawn with smooth edges, and then only the picture is kept: what makes the edges smooth is five times as big.
    const alpha = renderer.getClearAlpha(), smooth = once(new T.RenderTarget(1024, 256, { type: T.HalfFloatType, samples: 4 }));
    renderer.setClearAlpha(0); renderer.setRenderTarget(smooth); renderer.render(this.yard.scene, this.yard.camera); renderer.setClearAlpha(alpha);
    renderer.initRenderTarget(this.ships); renderer.copyTextureToTexture(smooth.texture, this.ships.texture);
    smooth.dispose();
  }

  /** Before the bridge is drawn. The planet's numbers are shared with the other views of space, so they are set every time. */
  draw(renderer: T.WebGPURenderer): void {
    this.fleet.forEach((m, i) => { m.position.x = FLEET[i].x + Math.sin(this.time * 0.02 + i) * 6 * FLEET[i].drift; });
    this.whole.visible = this.near; this.flat.visible = !this.near;
    const due = this.count++ % EVERY === 0;
    if (!due && !this.near) return;
    paintWorld(this.look); empty.value.copy(EMPTY); alt.value = HIGH; nebula.value = 0.8; fires.value = 1; deck.value = 0; clock.value = this.time; gone.value = 2.2 + this.time * 0.0022;
    sun.value.copy(this.toward);
    const was = renderer.getRenderTarget();
    if (this.stale) { this.stale = false; this.anchor(renderer); renderer.setRenderTarget(was); }
    if (this.near) return;
    renderer.setRenderTarget(this.kept); renderer.render(this.scene, this.camera); renderer.setRenderTarget(was);
  }
  dispose(): void { this.kept.dispose(); this.ships.dispose(); }
}
