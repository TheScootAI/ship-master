import * as T from 'three/webgpu';
import { Fn, float, mix, pass, rand, renderOutput, screenCoordinate, screenUV, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { Strike } from '../game/game';
import { EagleRun } from '../game/eagle';
import { PelicanRun } from '../game/pelican';
import { LaserRun } from '../game/laser';
import { DrillRun } from '../game/drill';
import { CartRun } from '../game/cart';
import { HaulRun } from '../game/haul';
import { LoadRun } from '../game/load';
import { COMES, RearmRun } from '../game/rearm';
import { WireRun } from '../game/wire';
import { MinesRun } from '../game/mines';
import { CloneRun } from '../game/clone';
import { PackRun } from '../game/pack';
import { PedalRun } from '../game/pedal';
import { StinkRun } from '../game/stink';
import { RaceRun } from '../game/race';
import { StashRun } from '../game/stash';
import { FrankRun } from '../game/frank';
import { ConfettiRun } from '../game/confetti';
import { FlybyRun } from '../game/flyby';
import { CoreRun } from '../game/core';
import { FluidRun } from '../game/fluid';
import { FlingRun } from '../game/fling';
import { CatchRun } from '../game/catch';
import { CramRun } from '../game/cram';
import { ZeroRun } from '../game/zero';
import { PrismRun } from '../game/prism';
import { SewRun } from '../game/sew';
import { SpearRun } from '../game/spear';
import { BellRun } from '../game/bell';
import { PumpRun } from '../game/pump';
import { FerryRun } from '../game/ferry';
import { FeedRun } from '../game/feed';
import { SeekRun } from '../game/seek';
import { StowRun } from '../game/stow';
import { LiftRun } from '../game/lift';
import { FoldRun } from '../game/fold';
import { SpinRun } from '../game/spin';
import { Bay } from './bay';
import { Battlefield } from './battlefield';
import { BridgeScene, LEDGE, TURN_SECONDS, type ViewRect } from './bridge';
import { clear } from './clear';
import { contacts, graded, grounded, mirrored, openness, polish, rafters } from './contact';
import { once } from './target';
import { Cutaway } from './cutaway';
import { Hall } from './hall';
import { Hangar } from './hangar';
import { Range } from './range';
import { Workshop } from './workshop';
import { Silo } from './silo';
import { Vat } from './vat';
import { Packing } from './packing';
import { Den } from './den';
import { Gym } from './gym';
import { Raceway } from './raceway';
import { Office } from './clerks';
import { Airshow } from './airshow';
import { Armory } from './armory';
import { SmokeRoom } from './smokeroom';
import { Lab } from './lab';
import { Gallery } from './gallery';
import { Homecoming } from './homecoming';
import { RocketRoom } from './rocketroom';
import { LongRange } from './longrange';
import { LightBench } from './lightbench';
import { SewingRoom } from './sewingroom';
import { Midway } from './midway';
import { PumpRoom } from './pumproom';
import { Ferry } from './ferry';
import { Well } from './well';
import { Depot } from './depot';
import { Proving } from './proving';
import { Farewell } from './farewell';
import { GunBench } from './gunbench';
import { SpearRoom } from './spearroom';
import { CanBench } from './canbench';
import { Yard } from './yard';
import { Rotunda } from './rotunda';
import { speed } from '../speed';
import { Drop, SHOTS } from './drop';
import { DOCK, Docking } from './docking';

/** Whichever mini-game is being played. */
type Job = Strike | LoadRun | CartRun | DrillRun | RearmRun | WireRun | MinesRun | CloneRun | PackRun | PedalRun | StinkRun | RaceRun | StashRun | LiftRun | FrankRun | FerryRun | ConfettiRun | FlybyRun | CoreRun | FluidRun | SpinRun | FoldRun | FlingRun | CatchRun | CramRun | ZeroRun | PrismRun | SewRun | SpearRun | PumpRun | BellRun | FeedRun | SeekRun | StowRun | null;
export type Place = 'heat' | 'daylight' | 'bay' | 'hall' | 'range' | 'hangar' | 'workshop' | 'silo' | 'vat' | 'packing' | 'gym' | 'den' | 'race' | 'office' | 'stash' | 'airshow' | 'armory' | 'lab' | 'gallery' | 'yard' | 'rotunda' | 'well' | 'magazine' | 'tunnel' | 'lightbench' | 'sewing' | 'pen' | 'pumproom' | 'midway' | 'depot' | 'gunbench' | 'proving' | 'canbench' | 'lift' | 'frank' | 'ferry' | 'space' | 'drop';

/** Where the mini-game of a stratagem is played, by the name it has in the list. The strikes that are not in here are seen by the heat camera. */
const WHERE: Record<string, Place[]> = {
  ...Object.fromEntries(['eagle', 'heavy', 'cluster', 'smoke', 'gas', 'rockets', 'strafe', 'mech', 'emancipator', 'lumberer', 'breakthrough', 'frv', 'supplyfrv', 'incinerator', 'bastion', 'maelstrom'].map((kind) => [kind, ['daylight']])),
  load: ['bay'], cart: ['hall', 'bay'], haul: ['hall', 'bay', 'space'], drill: ['range'], rearm: ['hangar'], wire: ['workshop'], mines: ['silo'], clone: ['vat'], pack: ['packing'], pedal: ['gym'], stink: ['den'], race: ['race'], confetti: ['office'], stash: ['stash'],
  flyby: ['airshow'], core: ['armory'], fluid: ['lab'], fling: ['gallery'], fold: ['yard'], spin: ['rotunda'], catch: ['well'], cram: ['magazine'], zero: ['tunnel'], crank: ['tunnel'], prism: ['lightbench'], sew: ['sewing'], spear: ['pen'], pump: ['pumproom'], bell: ['midway'], feed: ['depot'], bullets: ['gunbench'], seek: ['proving'], stow: ['canbench'], frank: ['frank'], ferry: ['ferry'],
};
/** The strikes and the Eagles share one ground. */
/** How long one piece of the way home takes before the page gets to draw a frame, in ms. */
const PIECE = 60;
export const placesFor = (minigame: string): Place[] => WHERE[minigame] ?? ['heat'];

/** The places besides the bridge and the ground: how each is built, how much its lamps glow, and how polished its floor is: 0 where you don't see one, or where nothing would show in it. Nothing is built before somebody goes there. */
const ROOMS = {
  bay: [() => new Bay(), 0.28, 0],
  hall: [() => new Hall(), 0.28, 1],
  range: [() => new Range(), 0.34, 1],
  hangar: [() => new Hangar(), 0.28, 1],
  workshop: [() => new Workshop(), 0.42, 0],
  silo: [() => new Silo(), 0.3, 1],
  vat: [() => new Vat(), 0.26, 0],
  packing: [() => new Packing(), 0.3, 1],
  gym: [() => new Gym(), 0.36, 1],
  den: [() => new Den(), 0.36, 1],
  race: [() => new Raceway(), 0.34, 0],
  office: [() => new Office(), 0.36, 0],
  stash: [() => new SmokeRoom(), 0.34, 0.55],
  airshow: [() => new Airshow(), 0.3, 0],
  armory: [() => new Armory(), 0.36, 0],
  lab: [() => new Lab(), 0.4, 1],
  gallery: [() => new Gallery(), 0.34, 1],
  well: [() => new Well(), 0.34, 1],
  magazine: [() => new RocketRoom(), 0.34, 1],
  tunnel: [() => new LongRange(), 0.34, 0],
  lightbench: [() => new LightBench(), 0.42, 0],
  sewing: [() => new SewingRoom(), 0.3, 0],
  pen: [() => new SpearRoom(), 0.36, 1],
  pumproom: [() => new PumpRoom(), 0.34, 1],
  midway: [() => new Midway(), 0.34, 1],
  depot: [() => new Depot(), 0.34, 0],
  gunbench: [() => new GunBench(), 0.3, 0],
  proving: [() => new Proving(), 0.3, 0],
  canbench: [() => new CanBench(), 0.3, 0],
  lift: [() => new Homecoming(), 0.26, 0],
  yard: [() => new Yard(), 0.34, 1],
  space: [() => new Farewell(), 0.36, 0],
  rotunda: [() => new Rotunda(), 0.34, 1],
  frank: [() => new Cutaway(), 0, 0],
  ferry: [() => new Ferry(), 0.36, 0],
} satisfies Record<string, [() => unknown, number, number]>;
type Rooms = typeof ROOMS;
type Room = keyof Rooms;
interface Picture { setSize(w: number, h: number): void; dispose(): void }
/** How many of them stand at once, besides the bridge and the ground: a backpack needs three, and the next one is built meanwhile. */
const STANDING = 4;
/** What one dot can add to the glow at most. White is 1, and lamps are 2 to 10. */
const BRIGHTEST = 10;

/**
 * Draws the places in the game with one renderer: the bridge, the ground as
 * the gunship monitor sees it, the pod bay, the hall that leads to it, the firing range, the workshop, the Eagle's hangar, the room where mine pods are filled, the one with the clones, the packing line, the bicycle that charges shields, the race of the drones, the office where old votes are cut up, the smoke desk, the sky Eagle-1 performs in, the lab with the dark fluid, the two benches where belts are filled, the simulator for launchers, the pen where Stinky lends a hand with the spears, and Frank's Pelican. Uses WebGPU, or WebGL 2 where a
 * browser does not have it.
 */
export class Stage {
  readonly room = new BridgeScene();
  readonly field = new Battlefield();
  get bay(): Bay { return this.at('bay'); }
  get hall(): Hall { return this.at('hall'); }
  get range(): Range { return this.at('range'); }
  get hangar(): Hangar { return this.at('hangar'); }
  get workshop(): Workshop { return this.at('workshop'); }
  get silo(): Silo { return this.at('silo'); }
  get vat(): Vat { return this.at('vat'); }
  get packing(): Packing { return this.at('packing'); }
  get gym(): Gym { return this.at('gym'); }
  get den(): Den { return this.at('den'); }
  get race(): Raceway { return this.at('race'); }
  get office(): Office { return this.at('office'); }
  get stash(): SmokeRoom { return this.at('stash'); }
  get airshow(): Airshow { return this.at('airshow'); }
  get armory(): Armory { return this.at('armory'); }
  get lab(): Lab { return this.at('lab'); }
  get gallery(): Gallery { return this.at('gallery'); }
  get well(): Well { return this.at('well'); }
  get magazine(): RocketRoom { return this.at('magazine'); }
  get tunnel(): LongRange { return this.at('tunnel'); }
  get lightbench(): LightBench { return this.at('lightbench'); }
  get sewing(): SewingRoom { return this.at('sewing'); }
  get pen(): SpearRoom { return this.at('pen'); }
  get proving(): Proving { return this.at('proving'); }
  get pumproom(): PumpRoom { return this.at('pumproom'); }
  get midway(): Midway { return this.at('midway'); }
  get depot(): Depot { return this.at('depot'); }
  get gunbench(): GunBench { return this.at('gunbench'); }
  get canbench(): CanBench { return this.at('canbench'); }
  get lift(): Homecoming { return this.at('lift'); }
  get yard(): Yard { return this.at('yard'); }
  get space(): Farewell { return this.at('space'); }
  get rotunda(): Rotunda { return this.at('rotunda'); }
  get frank(): Cutaway { return this.at('frank'); }
  get ferry(): Ferry { return this.at('ferry'); }
  private roomView: T.RenderPipeline;
  private fieldView: T.RenderPipeline;
  /** The squad's way down, there only until it has been seen. */
  private squad: { drop: Drop; view: T.RenderPipeline } | null = null;
  /** Which one the crew monitor shows while the camera is on its way. */
  private place: 'field' | Room = 'field';
  /** What the crew monitor shows while the camera flies up to it. */
  private feed = once(new T.RenderTarget(738, 504, { type: T.HalfFloatType, samples: 4 }));
  private size = { w: 1, h: 1, ratio: 1 };
  /** The monitor's own look (glow, grain, dark corners) comes up after the camera lands on it. */
  private settled = uniform(0);

  /** The full-size pictures each view is drawn through, about 100 MB of them. */
  private pictures = new Map<T.RenderPipeline, Picture[]>();
  private making: Picture[] = [];
  private passes = new Map<T.Scene, T.PassNode>();
  private shown: T.RenderPipeline | null = null;

  /** Places whose shaders are built. The rest are built when someone first goes there, behind the loading animation. */
  private built = new Set<Place>();
  /** The place for the next call is being built, or about to be. */
  preparing = false;
  /** A mini-game waits for its place, so its clock must not run. */
  opening = false;

  /** The next place to build before this mini-game can be shown, or null when it can. */
  missing(run: NonNullable<Job>): Place | null {
    const needs: Place[] = run instanceof HaulRun ? WHERE.haul : run instanceof CartRun ? WHERE.cart : run instanceof LoadRun ? ['bay'] : run instanceof DrillRun ? ['range'] : run instanceof RearmRun ? ['hangar'] : run instanceof WireRun ? ['workshop'] : run instanceof MinesRun ? ['silo']
      : run instanceof CloneRun ? ['vat'] : run instanceof PackRun ? ['packing'] : run instanceof PedalRun ? ['gym'] : run instanceof StinkRun ? ['den'] : run instanceof RaceRun ? ['race'] : run instanceof ConfettiRun ? ['office'] : run instanceof StashRun ? ['stash'] : run instanceof FlybyRun ? ['airshow'] : run instanceof CoreRun ? ['armory'] : run instanceof FluidRun ? ['lab'] : run instanceof FlingRun ? ['gallery'] : run instanceof FoldRun ? ['yard'] : run instanceof SpinRun ? ['rotunda'] : run instanceof CatchRun ? ['well'] : run instanceof CramRun ? ['magazine'] : run instanceof ZeroRun ? ['tunnel'] : run instanceof PrismRun ? ['lightbench'] : run instanceof SewRun ? ['sewing'] : run instanceof SpearRun ? ['pen'] : run instanceof PumpRun ? ['pumproom'] : run instanceof BellRun ? ['midway'] : run instanceof FeedRun ? [run.belt === 'maxigun' ? 'gunbench' : 'depot'] : run instanceof SeekRun ? ['proving'] : run instanceof StowRun ? ['canbench'] : run instanceof LiftRun ? ['lift'] : run instanceof FrankRun ? ['frank'] : run instanceof FerryRun ? ['ferry'] : [run instanceof EagleRun || run instanceof PelicanRun ? 'daylight' : 'heat'];
    if (run instanceof RaceRun && this.rehearsed !== run) return 'race'; // every race has a course of its own
    return needs.find((p) => !this.built.has(p)) ?? null;
  }

  /** Which of these places still has to be built. */
  unbuilt(places: Place[]): Place | null { return places.find((p) => !this.built.has(p)) ?? null; }
  /** Builds this place, all at once, while nothing moves. The picture stands still until `waiting` is over. Draws over the page, so draw the bridge again right after. */
  build(place: Place): void {
    const from = performance.now();
    this.warmUp(place);
    this.wait(() => { this.took = performance.now() - from; speed.note(`${place} ready in ${Math.round(this.took)} ms`); });
  }
  /** How long this phone took for the last place, in ms, the graphics chip included. The first one of a visit is made behind the loading animation, so by the first breather this is known. */
  private took = Infinity;
  /** The longest that the next call may be held up for a place, in ms. */
  patience = 900;
  /** Whether the next place is likely to be ready in time. If not it is left for the loading animation, or everybody stares at a computer that says to stand by (Scott, January 1, 2027). */
  get quick(): boolean { return this.took <= this.patience; }

  /** The graphics chip is still at work on what `prepare` gave it. Give it nothing else, or it takes longer. */
  waiting = false;
  private rehearsed: Job = null;
  /** How long the graphics chip takes for one frame of the way to the Eagle's bay, or of a race, in ms. Known once `prepare` is done. */
  cost = 0;

  /**
   * Gets everything ready for this mini-game, a piece at a time: call it on separate frames until it says yes.
   * Draws over the page, so draw the bridge again right after.
   */
  prepare(run: NonNullable<Job>): boolean {
    if (this.waiting) return false;
    if (run instanceof RaceRun && this.rehearsed !== run) { this.tour(run); return false; }
    const next = this.missing(run);
    if (next) { this.build(next); return false; }
    if (run instanceof RearmRun && this.rehearsed !== run) { // a trip through two places, and nothing on it may be new
      this.rehearsed = run;
      this.whole(() => this.rehearse(run, [0.45, 0.7, 0.95], true));
      this.wait(() => { const from = performance.now(); this.rehearse(run, [0.8, 0.85, 0.9, 0.95]); this.wait(() => { this.cost = (performance.now() - from) / 4; }); });
      return false;
    }
    return true;
  }

  private looked = 0; private touring: RaceRun | null = null;
  /** Has a look at the whole course of this race before it starts, a piece at a time, or it would stop for every new room. */
  private tour(run: RaceRun): void {
    const { race } = this;
    this.place = 'race';
    if (this.touring !== run) { this.touring = run; this.looked = 0; race.resize(this.size.w, this.size.h); }
    race.update(run, 0, false);
    if (this.looked < race.looks) { race.lookAt(this.looked++); this.whole(() => this.show(this.viewOf('race'))); this.wait(); return; }
    this.touring = null; this.rehearsed = run; this.built.add('race');
    this.show(this.viewOf('race'));
    this.wait(() => { const from = performance.now(); for (let i = 0; i < 4; i++) this.show(this.viewOf('race')); this.wait(() => { this.cost = (performance.now() - from) / 4; }); });
  }

  /** What lies behind the door at your back: the Eagle's bay, or the lift in front of the hangar. */
  private get rear(): Hangar | Homecoming { return this.place === 'lift' ? this.lift : this.hangar; }
  /** Goes the way through that door without showing it: past the seat, through the door, and the bay itself. */
  private rehearse(run: RearmRun | LiftRun, stops: number[], first = false): void {
    const { room } = this, { time: now } = run, lifts = run instanceof LiftRun;
    this.place = lifts ? 'lift' : 'hangar';
    this.rear.resize(this.size.w, this.size.h);
    const look = (at: number) => { run.time = at; if (lifts) this.lift.update(run, 0, false); else this.hangar.update(run, 0, false); };
    if (first) { look(lifts ? 0 : COMES); this.show(this.view); }
    for (const near of stops) {
      look(near * TURN_SECONDS);
      room.zoom(false, 9, false, this.feedMap);
      room.zoom(true, near * TURN_SECONDS, false, this.feedMap, true);
      room.bay = this.rear.gaze;
      room.update(0, true);
      this.drawBeyond();
      this.show(this.roomView);
    }
    room.zoom(false, 9, false, this.feedMap);
    look(now);
  }

  /** Draws with nothing left out, so that what is out of sight gets built too. */
  private whole(draw: () => void, scenes: T.Scene[] = this.place === 'race' ? [this.race.scene] : [this.room.scene, this.rear.scene]): void {
    const all: T.Object3D[] = [];
    for (const scene of scenes) scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; all.push(o); } });
    draw();
    for (const o of all) o.frustumCulled = true;
  }

  /** Until the graphics chip has caught up. A shader that was only just made still has to be translated there, and the picture stops until it is. */
  private wait(then?: () => void): void {
    const { device, gl } = this.renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext };
    this.waiting = true;
    const done = () => { this.waiting = false; then?.(); };
    if (device) { device.queue.onSubmittedWorkDone().then(done, done); return; }
    const fence = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!gl || !fence) return done();
    gl.flush();
    const look = () => { if (gl.isContextLost() || gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) { gl.deleteSync(fence); done(); } else setTimeout(look, 4); };
    setTimeout(look, 0);
  }

  /** For the speed log: how long the graphics chip needs to catch up with what it was just given. Not in WebGL, where asking would hold it up. */
  askChip(): void {
    const { device } = this.renderer.backend as unknown as { device?: GPUDevice }, from = performance.now();
    if (device && !this.waiting) device.queue.onSubmittedWorkDone().then(() => speed.chip(performance.now() - from), () => {});
  }
  /** For the speed log: what the page holds on to right now. */
  get holds(): string {
    const { memory } = this.renderer.info, { device } = this.renderer.backend as unknown as { device?: GPUDevice };
    return `${device ? 'WebGPU' : 'WebGL'}, picture at ${this.size.ratio.toFixed(2)}, reflections ${polish.value ? 'on' : 'off'}, contact shadows ${contacts.value ? 'on' : 'off'}, holds ${memory.geometries} shapes, ${memory.textures} pictures, rooms: ${[...this.standing.keys()].join(' ') || 'none'}`;
  }

  get feedMap(): T.Texture { return this.feed.texture; }

  private shoot(scene: T.Scene, camera: T.Camera) { const p = pass(scene, camera); once(p.renderTarget); this.passes.set(scene, p); this.making.push(p); return p.getTextureNode('output'); }
  /** Contact shadows for a picture that `shoot` takes. */
  private open(scene: T.Scene, camera: T.PerspectiveCamera, reach?: number) { const from = this.passes.get(scene)!; from.renderTarget.storeMultisampledDepthBuffer = true; const both = openness(from.getTextureNode('depth'), camera, reach); this.making.push(...both); this.soft.push(...(both as never[])); if (!contacts.value) for (const o of both as never as { autoUpdate: boolean }[]) o.autoUpdate = false; return both[1]; }
  private soft: { autoUpdate: boolean }[] = [];
  /** Whether there is still something to leave out before the picture has to get coarser. */
  get rich(): boolean { return contacts.value > 0 || polish.value > 0; }
  /** Leaves out what costs most and is missed least: first what the floors reflect, then the contact shadows. */
  lighter(): void {
    speed.note(polish.value ? 'floors stop reflecting' : 'no contact shadows');
    if (polish.value) { polish.value = 0; for (const o of this.floors) o.autoUpdate = false; return; }
    contacts.value = 0; for (const o of this.soft) o.autoUpdate = false;
  }
  private floors: { autoUpdate: boolean }[] = [];
  /**
   * The glow around what shines. A glint on metal can be a thousand times brighter than a lamp, in one dot and for one frame, and the glow
   * made a flash over half the screen out of it. So no dot counts for more than `BRIGHTEST` here. The picture itself keeps it.
   */
  private bloom(from: T.TextureNode, strength: number, radius: number, threshold: number) {
    const seen = Fn(() => { // half the size: each dot stands for four, and every one of them is held back before they are added up
      const dot = vec2(0.5).div(vec2(from.size(0 as never) as never)), look = (x: number, y: number) => { const c = from.sample(uv().add(dot.mul(vec2(x, y)))).rgb.clamp(0, 1000), top = c.r.max(c.g).max(c.b); return c.mul(float(BRIGHTEST).div(top.max(BRIGHTEST))); };
      return vec4(look(-1, -1).add(look(1, -1)).add(look(-1, 1)).add(look(1, 1)).mul(0.25), 1);
    })();
    const b = bloom(seen as never, strength, radius, threshold); this.making.push(b); return b;
  }
  private film(output: T.Node): T.RenderPipeline { const v = new T.RenderPipeline(this.renderer, output); this.pictures.set(v, this.making); this.making = []; return v; }

  /**
   * Draws one view on the page. Only the view on the page keeps its pictures: with a dozen places that is the
   * difference between 100 MB and more than 1000, and an iPhone starts a page over that takes that much.
   */
  private show(view: T.RenderPipeline): void { this.turnTo(view); if (view === this.roomView) this.room.space.draw(this.renderer); view.render(); }
  private turnTo(view: T.RenderPipeline): void { if (this.shown !== view) { if (this.shown) this.shrink(this.shown); this.shown = view; } }
  private shrink(view: T.RenderPipeline): void { for (const p of this.pictures.get(view) ?? []) p.setSize(32, 32); } // each goes back to full size by itself when it is drawn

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
    renderer.shadowMap.enabled = true; // only the pod bay and the hall cast any
    renderer.shadowMap.type = T.PCFShadowMap;
    const room = this.shoot(this.room.scene, this.room.camera);
    const sat = this.open(this.room.scene, this.room.camera, 0.7), glare = this.bloom(room, 0.3, 0.55, 0.62);
    this.roomView = this.film(vec4(Fn(() => graded(grounded(room.rgb as never, sat)).add(glare.rgb))(), 1));

    const ground = this.shoot(this.field.scene, this.field.camera);
    const glow = this.bloom(ground, 0.38, 0.55, 1);
    const heat = this.field.natural.oneMinus(); // the monitor's own look belongs to the heat camera
    const shot = Fn(() => {
      const raw = ground.rgb.add(glow.rgb.mul(this.settled.mul(0.7).add(0.3)).mul(this.field.calm)).mul(this.field.flash.mul(heat.mul(0.9).add(0.4)).add(1));
      const picture = mix(raw, mix(vec3(raw.dot(vec3(0.3, 0.6, 0.1))), raw, 1.1).mul(0.88).max(0), this.field.natural);
      const grain = rand(uv().add(vec2(time.mul(0.37).fract(), time.mul(0.73).fract()))).sub(0.5).mul(0.05).mul(heat.mul(0.75).add(0.25));
      const lines = screenCoordinate.y.mul(2.1).sin().mul(0.022).mul(heat).add(1);
      const edge = float(1).sub(screenUV.sub(0.5).length().pow(2.6).mul(heat.mul(1.1).add(0.8))).clamp(0.12, 1);
      return mix(picture, picture.mul(lines).mul(edge).add(grain.mul(picture.r.add(0.28))), this.settled).max(0);
    })();
    // The usual film look bleaches the beam's orange to beige, so the monitor keeps its colors pure.
    this.fieldView = this.film(mix(renderOutput(shot, T.ACESFilmicToneMapping, T.SRGBColorSpace), renderOutput(shot.mul(1.12), T.NeutralToneMapping, T.SRGBColorSpace), this.settled.mul(this.field.natural.oneMinus())));
    this.fieldView.outputColorTransform = false;
  }

  /** The places that stand, the one used longest ago first. The bridge and the ground always do. */
  private standing = new Map<Room, { room: unknown; view: T.RenderPipeline }>();
  /**
   * This place, built now if it does not stand. Only the last few are kept: all of them together, with their shapes, pictures, shadows and
   * shaders, are more than an iPhone gives a page, and then it starts the game over. One that is gone is built again like the first time.
   */
  private at<R extends Room>(name: R): ReturnType<Rooms[R][0]> {
    let one = this.standing.get(name);
    if (one) { if (this.latest !== name) { this.standing.delete(name); this.standing.set(name, one); } } // to the end of the line
    else {
      for (const old of [...this.standing.keys()]) if (this.standing.size >= STANDING && old !== this.place) this.pullDown(old);
      const from = performance.now(), [build, glow, gloss] = ROOMS[name], room = build();
      speed.doing(`made ${name} ${Math.round(performance.now() - from)}`);
      if (this.margins.has(name)) (room as { clear: unknown }).clear = this.margins.get(name);
      let view: T.RenderPipeline;
      if (room instanceof Cutaway) {
        const both = texture(room.picture.texture); this.making.push(room.picture);
        view = this.film(vec4(both.rgb.add(this.bloom(both, 0.3, 0.45, 1.15).rgb), 1));
      } else view = this.film(vec4(this.indoors(room.scene, room.camera, glow, gloss), 1));
      this.standing.set(name, one = { room, view });
    }
    this.latest = name;
    return one.room as ReturnType<Rooms[R][0]>;
  }
  private latest: Room | null = null;
  /** How much of the page the readouts of each place take. They say so long before it is built. */
  private margins = new Map<Room, unknown>();
  /** The places for whoever draws the readouts and passes on the taps: always the one that stands now, and only built when something is asked of it. */
  readonly places = Object.fromEntries((Object.keys(ROOMS) as Room[]).map((name) => [name, new Proxy({}, {
    get: (_, key) => { if (key === 'clear' && !this.standing.has(name)) return this.margins.get(name); const room = this.at(name) as object, v: unknown = Reflect.get(room, key); return typeof v === 'function' && key !== 'constructor' ? v.bind(room) : v; },
    set: (_, key, v) => { if (key === 'clear') this.margins.set(name, v); return key === 'clear' && !this.standing.has(name) ? true : Reflect.set(this.at(name) as object, key, v); },
  })])) as unknown as { readonly [R in Room]: ReturnType<Rooms[R][0]> };
  private viewOf(name: Room): T.RenderPipeline { this.at(name); return this.standing.get(name)!.view; }
  private pullDown(name: Room): void {
    speed.doing(`took down ${name}`);
    const { room, view } = this.standing.get(name)!, scenes = ({ room: r }: { room: unknown }) => (r instanceof Cutaway ? [r.skies.scene, r.cabin.scene, r.caller.scene] : [(r as Bay).scene]);
    this.standing.delete(name);
    this.built.delete(name);
    if (name === 'lift') this.home = null;
    if (name === 'race') this.rehearsed = this.touring = null;
    const gone = scenes({ room });
    this.scrap(view, gone);
    clear(gone, [this.room.scene, this.field.scene, ...[...this.standing.values()].flatMap(scenes), ...(this.berth ? [this.berth.docking.scene] : [])]);
    // The renderer notes for everything it makes which place it was first made for. What other places use too stays, and may not hold on to this one.
    for (const r of this.renderer.info.resources as Set<{ creator: { scene?: T.Object3D }[] | null }>) if (r.creator?.some((c) => gone.includes(c.scene as T.Scene))) r.creator = null;
  }
  /** Forgets a view, and gives back the pictures it was drawn through. */
  private scrap(view: T.RenderPipeline, scenes: T.Scene[]): void {
    if (this.shown === view) this.shown = null;
    const pictures = this.pictures.get(view) ?? [];
    for (const p of pictures) p.dispose();
    this.soft = this.soft.filter((o) => !pictures.includes(o as never));
    this.floors = this.floors.filter((o) => !pictures.includes(o as never));
    this.pictures.delete(view);
    for (const scene of scenes) this.passes.delete(scene);
    view.dispose();
  }
  /** The look of every place inside the ship. */
  private indoors(scene: T.Scene, camera: T.PerspectiveCamera, glow: number, gloss = 0): T.Node<'vec3'> {
    scene.traverse((o) => { if (o instanceof T.DirectionalLight && o.castShadow) rafters(o); });
    const bench = this.shoot(scene, camera), open = this.open(scene, camera), shine = this.bloom(bench, glow, 0.45, 1.1), floor = gloss && polish.value ? mirrored(bench, this.passes.get(scene)!.getTextureNode('depth'), camera) : null; // not made inside Fn: that runs later, and `film` would miss it
    if (floor) { this.making.push(...(floor.maps as never[])); this.floors.push(...(floor.maps as never[])); }
    const lit = () => { const g = grounded(bench.rgb as never, open); return floor ? floor.lay(g, gloss) : g; };
    return Fn(() => graded(lit()).add(shine.rgb.mul(this.settled.mul(0.7).add(0.3))).mul(mix(float(1), float(1).sub(screenUV.sub(0.5).length().pow(3).mul(1.25)).clamp(0.25, 1), this.settled)))() as unknown as T.Node<'vec3'>;
  }

  resize(w: number, h: number, view: ViewRect, pixelRatio: number): void {
    const was = this.size;
    this.size = { w, h, ratio: pixelRatio };
    this.room.resize(w, h, view);
    if (was.w === w && was.h === h && was.ratio === pixelRatio) return; // even the same size wipes the page
    speed.note(`picture ${w}x${h} at ${pixelRatio.toFixed(2)}`);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h, false);
    this.room.beyond.setSize(Math.round(w * pixelRatio * 0.75), Math.round(h * pixelRatio * 0.75));
  }

  /**
   * Builds the shaders of one place ahead of time, so the first launch does not hitch. Call it
   * on separate frames for each place.
   * Draws over the page, so draw the bridge again right after.
   */
  warmUp(place: Place): void {
    speed.doing(`all of ${place}`);
    if (place === 'drop' || place === 'lift') this.built.add(place);
    if (place === 'drop') { const { drop, view } = this.openDrop(); drop.resize(this.size.w, this.size.h); drop.showEverything(); this.show(view); return; }
    if (place === 'lift') {
      const turn = new LiftRun('recruit', 1, { squad: ['Axeboy', 'Almo', 'UncleBob', 'Firo-Argent'], deeds: [] });
      this.place = 'lift';
      while (this.more(turn)) { /* all of it at once */ }
      this.whole(() => this.rehearse(turn, [0.8], true));
      return;
    }
    this.fill(place);
    this.finish(place);
  }

  /** Draws all of a place that has been filled, once, and then it is ready. */
  private finish(place: Exclude<Place, 'drop' | 'lift'>): void {
    this.built.add(place);
    this.place = place === 'heat' || place === 'daylight' ? 'field' : place;
    if (place === 'hangar') { // the bridge from behind too, with its door open
      this.whole(() => {
        this.room.zoom(true, 0.8, false, this.feedMap, true); this.room.bay = this.hangar.gaze; this.room.update(0, true);
        this.drawBeyond(); this.show(this.roomView);
        this.show(this.viewOf('hangar'));
      });
      this.room.zoom(false, 9, false, this.feedMap);
      return;
    }
    if (place === 'frank') { this.turnTo(this.viewOf('frank')); this.frank.resize(this.size.w, this.size.h, this.size.ratio); this.frank.draw(this.renderer); }
    const draw = () => { this.drawFeed(); this.show(this.view); };
    if (place === 'frank') draw(); else this.whole(draw, [this[this.place as Exclude<Room, 'frank'>].scene]); // what lies further on, like the end of the hall, needs its shaders just as much
    if (place === 'range' || place === 'workshop') this[place].hide();
  }

  /** Puts everything there is in this place, as if somebody played there, so that drawing it needs every shader it has. */
  private fill(place: Exclude<Place, 'drop' | 'lift'>): void {
    this.place = place === 'heat' || place === 'daylight' ? 'field' : place;
    if (place === 'hall') {
      const trip = new CartRun('veteran', 1, '');
      this.hall.resize(this.size.w, this.size.h);
      this.hall.update(trip, 0, true);
      this.hall.showEverything();
    } else if (place === 'range') {
      const drill = new DrillRun('veteran', 1, '');
      this.range.resize(this.size.w, this.size.h, drill);
      this.range.update(drill, 0, true);
      this.range.showEverything(drill);
    } else if (place === 'hangar') {
      const visit = new RearmRun('veteran', 1);
      visit.time = COMES;
      this.hangar.resize(this.size.w, this.size.h);
      this.hangar.update(visit, 0, true);
      this.hangar.showEverything();
    } else if (place === 'workshop') {
      const tower = new WireRun('veteran', 1, '');
      this.workshop.resize(this.size.w, this.size.h, tower);
      this.workshop.showEverything(tower);
    } else if (place === 'silo') {
      const mines = new MinesRun('veteran', 1, '');
      this.silo.resize(this.size.w, this.size.h, mines);
      this.silo.update(mines, 0, true);
      this.silo.showEverything(mines);
    } else if (place === 'vat') {
      const clone = new CloneRun('veteran', 1, '');
      this.vat.resize(this.size.w, this.size.h, clone);
      this.vat.update(clone, 0, true);
      this.vat.showEverything();
    } else if (place === 'packing') {
      const boxes = new PackRun('veteran', 1, '');
      boxes.time = 0.9; // with everything on its way in
      this.packing.resize(this.size.w, this.size.h);
      this.packing.update(boxes, 0, true);
      this.packing.showEverything();
    } else if (place === 'gym') {
      const ride = new PedalRun('veteran', 1, '');
      this.gym.resize(this.size.w, this.size.h);
      this.gym.update(ride, 0, true);
      this.gym.showEverything();
    } else if (place === 'den') {
      const visit = new StinkRun('veteran', 1, '');
      this.den.resize(this.size.w, this.size.h);
      this.den.update(visit, 0, true);
      this.den.showEverything();
    } else if (place === 'race') {
      const race = new RaceRun('veteran', 1, '');
      this.race.resize(this.size.w, this.size.h);
      this.race.update(race, 0, true);
      this.race.showEverything();
    } else if (place === 'office') {
      const cards = new ConfettiRun('veteran', 1, '');
      this.office.resize(this.size.w, this.size.h);
      this.office.update(cards, 0, true);
      this.office.showEverything();
    } else if (place === 'stash') {
      const hunt = new StashRun('veteran', 1, '');
      this.stash.resize(this.size.w, this.size.h);
      this.stash.update(hunt, 0, true);
      this.stash.showEverything();
    } else if (place === 'airshow') {
      const show = new FlybyRun('veteran', 1, '');
      this.airshow.resize(this.size.w, this.size.h);
      this.airshow.update(show, 0, true);
      this.airshow.showEverything();
    } else if (place === 'armory') {
      const visit = new CoreRun('veteran', 1, '');
      this.armory.resize(this.size.w, this.size.h);
      this.armory.update(visit, 0, true);
      this.armory.showEverything(visit);
    } else if (place === 'lab') {
      const carry = new FluidRun('veteran', 1, '');
      this.lab.resize(this.size.w, this.size.h);
      this.lab.update(carry, 0, true);
      this.lab.showEverything();
    } else if (place === 'gallery') {
      const turn = new FlingRun('veteran', 1, '');
      this.gallery.resize(this.size.w, this.size.h);
      this.gallery.update(turn, 0, true);
      this.gallery.showEverything();
    } else if (place === 'magazine') {
      const turn = new CramRun('veteran', 1, '');
      this.magazine.resize(this.size.w, this.size.h);
      this.magazine.update(turn, 0, true);
      this.magazine.showEverything();
    } else if (place === 'sewing') {
      const turn = new SewRun('veteran', 1, '');
      this.sewing.resize(this.size.w, this.size.h);
      this.sewing.update(turn, 0, true);
      this.sewing.showEverything();
    } else if (place === 'ferry') {
      const trip = new FerryRun('veteran', 1, '');
      this.ferry.resize(this.size.w, this.size.h);
      this.ferry.update(trip, 0, true);
      this.ferry.showEverything();
    } else if (place === 'pen') {
      const turn = new SpearRun('veteran', 1, '');
      this.pen.resize(this.size.w, this.size.h);
      this.pen.update(turn, 0, true);
      this.pen.showEverything();
    } else if (place === 'midway') {
      const turn = new BellRun('veteran', 1, '');
      this.midway.resize(this.size.w, this.size.h);
      this.midway.update(turn, 0, true);
      this.midway.showEverything();
    } else if (place === 'pumproom') {
      const turn = new PumpRun('veteran', 1, '');
      this.pumproom.resize(this.size.w, this.size.h);
      this.pumproom.update(turn, 0, true);
      this.pumproom.showEverything();
    } else if (place === 'well') {
      const turn = new CatchRun('veteran', 1, '');
      this.well.resize(this.size.w, this.size.h);
      this.well.update(turn, 0, true);
      this.well.showEverything();
    } else if (place === 'proving') {
      const turn = new SeekRun('veteran', 1, '', 'wasp');
      this.proving.resize(this.size.w, this.size.h);
      this.proving.update(turn, 0, true);
      this.proving.showEverything();
    } else if (place === 'lightbench') {
      const turn = new PrismRun('veteran', 1, '');
      this.lightbench.resize(this.size.w, this.size.h);
      this.lightbench.update(turn, 0, true);
      this.lightbench.showEverything();
    } else if (place === 'tunnel') {
      const turn = new ZeroRun('veteran', 1, '', 'apex');
      this.tunnel.resize(this.size.w, this.size.h);
      this.tunnel.update(turn, 0, true);
      this.tunnel.showEverything();
    } else if (place === 'depot') {
      const turn = new FeedRun('veteran', 1, '');
      this.depot.resize(this.size.w, this.size.h);
      this.depot.update(turn, 0, true);
      this.depot.showEverything();
    } else if (place === 'space') {
      this.space.resize(this.size.w, this.size.h);
      this.space.update(3, true);
      this.space.showEverything();
    } else if (place === 'gunbench') {
      const turn = new FeedRun('veteran', 1, '', 'maxigun');
      this.gunbench.resize(this.size.w, this.size.h);
      this.gunbench.update(turn, 0, true);
      this.gunbench.showEverything();
    } else if (place === 'canbench') {
      const turn = new StowRun('veteran', 1, '');
      this.canbench.resize(this.size.w, this.size.h);
      this.canbench.update(turn, 0, true);
      this.canbench.showEverything();
    } else if (place === 'yard') {
      const turn = new FoldRun('veteran', 1, '');
      this.yard.resize(this.size.w, this.size.h);
      this.yard.update(turn, 0, true);
      this.yard.showEverything();
    } else if (place === 'rotunda') {
      const turn = new SpinRun('veteran', 1, '');
      this.rotunda.resize(this.size.w, this.size.h);
      this.rotunda.update(turn, 0, true);
      this.rotunda.showEverything();
    } else if (place === 'frank') {
      const flight = new FrankRun('veteran', 1, '');
      this.frank.resize(this.size.w, this.size.h, this.size.ratio);
      this.frank.update(flight, true);
      this.frank.showEverything();
    } else if (place === 'bay') {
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
  }
  private get view(): T.RenderPipeline { return this.place === 'field' ? this.fieldView : this.viewOf(this.place); }

  /**
   * Draws one frame: the ground, the hall, the pod bay, the range or the hangar while a run fills the screen, and the bridge otherwise.
   * `still` is for people who asked for less motion.
   */
  draw(dt: number, still: boolean, paused: boolean, run: Job): void {
    const { room, field, renderer } = this;
    room.zoom(!!run, dt, still, this.feedMap, run instanceof RearmRun || run instanceof LiftRun);
    if (run) {
      const outside = run instanceof HaulRun && run.outside, pod = outside ? null : run instanceof CartRun ? (run.atPod ? run.pod : null) : run instanceof LoadRun ? run : null; // the cart ends up at a pod
      this.place = outside ? 'space' : pod ? 'bay' : run instanceof CartRun ? 'hall' : run instanceof DrillRun ? 'range' : run instanceof RearmRun ? 'hangar' : run instanceof WireRun ? 'workshop' : run instanceof MinesRun ? 'silo' : run instanceof CloneRun ? 'vat' : run instanceof PackRun ? 'packing' : run instanceof PedalRun ? 'gym' : run instanceof StinkRun ? 'den' : run instanceof RaceRun ? 'race' : run instanceof ConfettiRun ? 'office' : run instanceof StashRun ? 'stash' : run instanceof FlybyRun ? 'airshow' : run instanceof CoreRun ? 'armory' : run instanceof FluidRun ? 'lab' : run instanceof FlingRun ? 'gallery' : run instanceof FoldRun ? 'yard' : run instanceof SpinRun ? 'rotunda' : run instanceof CatchRun ? 'well' : run instanceof CramRun ? 'magazine' : run instanceof ZeroRun ? 'tunnel' : run instanceof PrismRun ? 'lightbench' : run instanceof SewRun ? 'sewing' : run instanceof SpearRun ? 'pen' : run instanceof PumpRun ? 'pumproom' : run instanceof BellRun ? 'midway' : run instanceof FeedRun ? (run.belt === 'maxigun' ? 'gunbench' : 'depot') : run instanceof SeekRun ? 'proving' : run instanceof StowRun ? 'canbench' : run instanceof LiftRun ? 'lift' : run instanceof FrankRun ? 'frank' : run instanceof FerryRun ? 'ferry' : 'field';
      if (outside) { this.space.resize(this.size.w, this.size.h); this.space.update((run as HaulRun).time - (run as HaulRun).doneAt, still); }
      else if (pod) { this.bay.resize(this.size.w, this.size.h, pod); this.bay.update(pod, dt, still); }
      else if (run instanceof CartRun) { this.hall.resize(this.size.w, this.size.h); this.hall.update(run, dt, still); }
      else if (run instanceof DrillRun) { this.range.resize(this.size.w, this.size.h, run); this.range.update(run, dt, still); }
      else if (run instanceof RearmRun) { this.hangar.resize(this.size.w, this.size.h); this.hangar.update(run, dt, still); }
      else if (run instanceof WireRun) { this.workshop.resize(this.size.w, this.size.h, run); this.workshop.update(run, dt, still); }
      else if (run instanceof MinesRun) { this.silo.resize(this.size.w, this.size.h, run); this.silo.update(run, dt, still); }
      else if (run instanceof CloneRun) { this.vat.resize(this.size.w, this.size.h, run); this.vat.update(run, dt, still); }
      else if (run instanceof PackRun) { this.packing.resize(this.size.w, this.size.h); this.packing.update(run, dt, still); }
      else if (run instanceof PedalRun) { this.gym.resize(this.size.w, this.size.h); this.gym.update(run, dt, still); }
      else if (run instanceof StinkRun) { this.den.resize(this.size.w, this.size.h); this.den.update(run, dt, still); }
      else if (run instanceof RaceRun) { this.race.resize(this.size.w, this.size.h); this.race.update(run, dt, still); }
      else if (run instanceof ConfettiRun) { this.office.resize(this.size.w, this.size.h); this.office.update(run, dt, still); }
      else if (run instanceof StashRun) { this.stash.resize(this.size.w, this.size.h); this.stash.update(run, dt, still); }
      else if (run instanceof FlybyRun) { this.airshow.resize(this.size.w, this.size.h); this.airshow.update(run, dt, still); }
      else if (run instanceof CoreRun) { this.armory.resize(this.size.w, this.size.h); this.armory.update(run, dt, still); }
      else if (run instanceof FluidRun) { this.lab.resize(this.size.w, this.size.h); this.lab.update(run, dt, still); }
      else if (run instanceof LiftRun) { this.lift.resize(this.size.w, this.size.h); this.lift.update(run, dt, still); }
      else if (run instanceof ZeroRun) { this.tunnel.resize(this.size.w, this.size.h); this.tunnel.update(run, dt, still); }
      else if (run instanceof PrismRun) { this.lightbench.resize(this.size.w, this.size.h); this.lightbench.update(run, dt, still); }
      else if (run instanceof SewRun) { this.sewing.resize(this.size.w, this.size.h); this.sewing.update(run, dt, still); }
      else if (run instanceof SpearRun) { this.pen.resize(this.size.w, this.size.h); this.pen.update(run, dt, still); }
      else if (run instanceof FerryRun) { this.ferry.resize(this.size.w, this.size.h); this.ferry.update(run, dt, still); }
      else if (run instanceof PumpRun) { this.pumproom.resize(this.size.w, this.size.h); this.pumproom.update(run, dt, still); }
      else if (run instanceof BellRun) { this.midway.resize(this.size.w, this.size.h); this.midway.update(run, dt, still); }
      else if (run instanceof CramRun) { this.magazine.resize(this.size.w, this.size.h); this.magazine.update(run, dt, still); }
      else if (run instanceof CatchRun) { this.well.resize(this.size.w, this.size.h); this.well.update(run, dt, still); }
      else if (run instanceof FeedRun) { const bench = run.belt === 'maxigun' ? this.gunbench : this.depot; bench.resize(this.size.w, this.size.h); bench.update(run, dt, still); }
      else if (run instanceof SeekRun) { this.proving.resize(this.size.w, this.size.h); this.proving.update(run, dt, still); }
      else if (run instanceof StowRun) { this.canbench.resize(this.size.w, this.size.h); this.canbench.update(run, dt, still); }
      else if (run instanceof FlingRun) { this.gallery.resize(this.size.w, this.size.h); this.gallery.update(run, dt, still); }
      else if (run instanceof FoldRun) { this.yard.resize(this.size.w, this.size.h); this.yard.update(run, dt, still); }
      else if (run instanceof SpinRun) { this.rotunda.resize(this.size.w, this.size.h); this.rotunda.update(run, dt, still); }
      else if (run instanceof FrankRun) { this.frank.resize(this.size.w, this.size.h, this.size.ratio); this.frank.update(run, still); }
      else if (!(run instanceof LoadRun)) { field.resize(this.size.w, this.size.h, run); field.update(run, still); }
      if (room.zoomedIn) {
        this.forgetFeed();
        this.settled.value = still ? 1 : Math.min(1, this.settled.value + dt * 3);
        if (this.place === 'frank') { this.turnTo(this.viewOf('frank')); this.frank.draw(renderer); }
        this.show(this.view);
        return;
      }
    }
    this.settled.value = 0;
    if (room.zooming && !room.turned) this.drawFeed(); else this.forgetFeed();
    if (room.turned) room.bay = this.rear.gaze;
    room.update(dt, still || (paused && !room.zooming));
    if (room.turned) this.drawBeyond(); else this.forgetBeyond();
    renderer.setRenderTarget(null);
    this.show(this.roomView);
  }


  private openDrop() {
    if (this.squad) return this.squad;
    const drop = new Drop(), shot = this.shoot(drop.scene, drop.camera), shine = this.bloom(shot, 0.42, 0.6, 0.85);
    drop.look(this.room.biome);
    const view = this.film(Fn(() => {
      const lit = shot.rgb.add(shine.rgb), edge = float(1).sub(screenUV.sub(0.5).length().pow(2.8).mul(1.5)).clamp(0.3, 1), grain = rand(uv().add(vec2(time.mul(0.37).fract(), time.mul(0.73).fract()))).sub(0.5).mul(0.012);
      return vec4(mix(lit.mul(edge).add(grain), vec3(1.6, 1.5, 1.4), drop.white).max(0).mul(drop.black.oneMinus()), 1);
    })());
    return this.squad = { drop, view };
  }

  /** One frame of the squad going down, `t` seconds after the launch button. It starts on the bridge, on the way to the windows. */
  drawDrop(t: number, dt: number): void {
    if (t < SHOTS.ship) {
      this.settled.value = 0;
      this.room.rush = t / SHOTS.ship;
      this.room.update(dt, false);
      this.renderer.setRenderTarget(null);
      this.show(this.roomView);
      return;
    }
    const { drop, view } = this.openDrop();
    drop.resize(this.size.w, this.size.h);
    drop.update(t);
    this.renderer.setRenderTarget(null);
    this.show(view);
  }

  /** Back in your seat. The drop is not needed again. */
  endDrop(): void {
    this.room.rush = 0;
    if (this.squad) { this.squad.drop.dispose(); this.scrap(this.squad.view, [this.squad.drop.scene]); }
    this.squad = null;
  }

  /** The ship from outside. Built when a squad first comes home, and kept: it is small. */
  private berth: { docking: Docking; view: T.RenderPipeline } | null = null;
  private openBerth() {
    if (this.berth) return this.berth;
    const docking = new Docking(), shot = this.shoot(docking.scene, docking.camera), shine = this.bloom(shot, 0.4, 0.55, 0.9);
    const view = this.film(Fn(() => {
      const edge = float(1).sub(screenUV.sub(0.5).length().pow(2.8).mul(1.4)).clamp(0.3, 1), grain = rand(uv().add(vec2(time.mul(0.37).fract(), time.mul(0.73).fract()))).sub(0.5).mul(0.012);
      return vec4(shot.rgb.add(shine.rgb).mul(edge).add(grain).max(0), 1);
    })());
    return this.berth = { docking, view };
  }

  private trip: { run: LiftRun; time: number; state: 'new' | 'dock' | 'last' | 'over' } | null = null;
  /** Somebody has seen enough. It goes on as soon as there is something to go to. */
  skip = false;
  /** Whether this squad has been brought in, and all of the way to them is built. */
  aboard(run: LiftRun): boolean { return this.trip?.run === run && this.trip.state === 'over'; }

  /**
   * One frame of the squad coming home, seen from outside: Frank docks, and then you turn around to the hangar.
   * The page has to be dark in the state `new`, before the first frame, when everything on the way is built, and in the state `last`, after it.
   */
  bringHome(run: LiftRun, dt: number, still: boolean, dark: boolean, heard?: (what: 'dock-in' | 'dock-stands' | 'dock-shut') => void): 'new' | 'dock' | 'last' | 'over' {
    if (this.trip?.run !== run) { this.trip = { run, time: 0, state: 'new' }; this.skip = false; }
    const { trip } = this;
    if (this.waiting) return trip.state;
    if (trip.state === 'new') {
      if (!dark) return 'new';
      if (this.more(run)) return 'new';
      const { docking, view } = this.openBerth();
      this.room.zoom(false, 9, false, this.feedMap);
      docking.biome = this.room.biome; docking.resize(this.size.w, this.size.h); docking.showEverything();
      this.renderer.setRenderTarget(null); this.show(view); docking.update(0, still); this.show(view);
      this.wait(() => { trip.state = 'dock'; });
      return 'new';
    }
    if (trip.state === 'dock') {
      const { docking, view } = this.berth!, was = trip.time, passed = (t: number) => (was < t || (!t && !was)) && trip.time >= t;
      trip.time += Math.min(dt, 0.05);
      if (heard) { if (!was) heard('dock-in'); if (passed(DOCK.stands)) heard('dock-stands'); if (passed(DOCK.shut)) heard('dock-shut'); }
      docking.resize(this.size.w, this.size.h); docking.update(trip.time, still);
      this.renderer.setRenderTarget(null); this.show(view);
      if (this.skip || trip.time >= DOCK.end) trip.state = 'last';
      return trip.state;
    }
    if (trip.state === 'last' && dark) {
      this.whole(() => this.rehearse(run, [0.45, 0.7, 0.95], true));
      this.wait(() => { const from = performance.now(); this.rehearse(run, [0.8, 0.85, 0.9, 0.95]); this.wait(() => { this.cost = (performance.now() - from) / 4; trip.state = 'over'; }); });
    }
    return trip.state;
  }

  /** What has been built so far for a squad to come home. */
  private home: { who: string; steps: Iterator<void>; done: boolean } | null = null;
  /** Makes one more piece of the way home, in the dark. Says no when nothing is left to do. */
  private more(run: LiftRun): boolean {
    const who = `${run.squad}/${run.fresh}`; // somebody else on board has to be made first
    if (this.home?.who !== who) this.home = { who, steps: this.assemble(run), done: false };
    if (this.home.done) return false;
    speed.doing('way home');
    this.home.done = !!this.home.steps.next().done;
    return true;
  }

  /** Builds the hangar with this squad in it, piece by piece, so that the loading sign keeps turning. Draws nothing on the page. */
  private *assemble(run: LiftRun): Generator<void> {
    const { room, lift } = this;
    yield;
    this.built.add('lift');
    lift.resize(this.size.w, this.size.h);
    run.squad.forEach((_, i) => lift.enlist(run, i));
    yield;
    lift.update(run, 0, true); lift.showEverything();
    yield* this.pieces(lift.scene, lift.camera, this.passes.get(lift.scene)!.renderTarget, PIECE);
    lift.update(run, 0, true);
    // The bridge from behind, with its door open, and what you see through that.
    const behind = this.pieces(room.scene, room.camera, this.passes.get(room.scene)!.renderTarget, PIECE);
    while (!room.aside(() => behind.next()).done) yield;
  }

  /** Draws this scene once into a tiny picture, but only a few things of it each time, so that no frame has to wait for more than one new shader or two. */
  private *pieces(scene: T.Scene, camera: T.Camera, target: T.RenderTarget, ms: number): Generator<void> {
    const all: T.Object3D[] = [];
    scene.traverseVisible((o) => { if ((o instanceof T.Mesh || o instanceof T.Sprite || o instanceof T.Points || o instanceof T.Line) && o.geometry.attributes.position) all.push(o); });
    const layers = all.map((o) => o.layers.mask), culled = all.map((o) => o.frustumCulled), restore = () => all.forEach((o, i) => { o.layers.mask = layers[i]; o.frustumCulled = culled[i]; });
    const looks = all.map((o) => { const m = (o as T.Mesh).material; return Array.isArray(m) ? m[0] : m; }), different = [...new Set(looks)]; // things that look the same share their shaders
    target.samples = this.renderer.samples; // a pass only sets this when it is first drawn, and for another number of samples every shader is built all over again
    let from = performance.now();
    for (const look of different) {
      target.setSize(32, 32); // whoever else drew in between may have made it big again
      all.forEach((o, k) => { o.layers.mask = looks[k] === look ? layers[k] : 0; o.frustumCulled = false; });
      this.renderer.setRenderTarget(target); this.renderer.render(scene, camera); this.renderer.setRenderTarget(null);
      if (performance.now() - from < ms) continue;
      restore();
      yield;
      from = performance.now();
    }
    restore();
  }

  close(): void { this.endDrop(); this.berth?.docking.dispose(); this.feed.dispose(); this.room.beyond.dispose(); this.renderer.dispose(); }

  /** The bay as seen through the door, from wherever the bridge camera is on its way there. */
  private drawBeyond(): void {
    this.seen = true;
    this.rear.lookFrom(this.room.camera, LEDGE);
    this.renderer.setRenderTarget(this.room.beyond);
    this.renderer.render(this.rear.scene, this.rear.doorCamera);
    this.renderer.setRenderTarget(null);
  }

  private seen = false;
  private forgetBeyond(): void { if (this.seen && !this.opening) { this.seen = false; this.room.beyond.dispose(); } }

  /** The monitor's picture is only looked at on the way in and out: 20 MB for the rest of the time. */
  private fed = false;
  private forgetFeed(): void { if (this.fed) { this.fed = false; this.feed.dispose(); } }

  private drawFeed(): void {
    this.fed = true;
    this.renderer.setRenderTarget(this.feed);
    const place = this[this.place];
    if (this.place === 'frank') this.frank.skies.resize(738 / 504);
    this.renderer.render(place.scene, place.monitorCamera);
    this.renderer.setRenderTarget(null);
  }
}
