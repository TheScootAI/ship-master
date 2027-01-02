// Draws chosen moments of a laser run the same way every time, so a change can be compared shot for shot.
// Used by tests/look.mjs on the development server. Not part of the game.
import type { Strike } from '../src/game/game';
import { LaserRun } from '../src/game/laser';
import { PrecisionRun } from '../src/game/precision';
import { RailRun } from '../src/game/rail';
import { CartRun } from '../src/game/cart';
import { HaulRun } from '../src/game/haul';
import { LoadRun } from '../src/game/load';
import { COMES, fromPlane, RearmRun } from '../src/game/rearm';
import { DrillRun } from '../src/game/drill';
import { MinesRun } from '../src/game/mines';
import { CloneRun, isGood, MEMORIES } from '../src/game/clone';
import { PackRun } from '../src/game/pack';
import { Packer } from './packer';
import { PedalRun } from '../src/game/pedal';
import { Rider } from './rider';
import { ConfettiRun } from '../src/game/confetti';
import { Clerk } from './clerk';
import { StinkRun } from '../src/game/stink';
import { Nose } from './nose';
import { StashRun } from '../src/game/stash';
import { Finder } from './finder';
import { CoreRun } from '../src/game/core';
import { Tongs } from './tongs';
import { FlybyRun, type Figure } from '../src/game/flyby';
import { Ace } from './ace';
import { FluidRun } from '../src/game/fluid';
import { FeedRun } from '../src/game/feed';
import { SeekRun } from '../src/game/seek';
import { Seeker } from './seeker';
import { ZeroRun } from '../src/game/zero';
import { Zeroer } from './zeroer';
import { PrismRun } from '../src/game/prism';
import { Aligner } from './aligner';
import { Feeder } from './feeder';
import { GUNS, StowRun, type StowGun } from '../src/game/stow';
import { Stower } from './stower';
import { Carrier } from './carrier';
import { FlingRun } from '../src/game/fling';
import { Flinger } from './flinger';
import { CatchRun } from '../src/game/catch';
import { CramRun } from '../src/game/cram';
import { SewRun } from '../src/game/sew';
import { SpearRun } from '../src/game/spear';
import { TrayRun } from '../src/game/tray';
import { GlowRun } from '../src/game/glow';
import { JetRun } from '../src/game/jet';
import { Holder } from './holder';
import { TestPilot } from './testpilot';
import { LatchRun } from '../src/game/latch';
import { Puller } from './puller';
import { HushRun } from '../src/game/hush';
import { Breather } from './breather';
import { CurlRun } from '../src/game/curl';
import { Lifter } from './lifter';
import { Loader } from './loader';
import { BellRun } from '../src/game/bell';
import { ParryRun } from '../src/game/parry';
import { WashRun } from '../src/game/wash';
import { Washer } from './washer';
import { Turner } from './turner';
import { Ringer } from './ringer';
import { CigarRun } from '../src/game/cigar';
import { DodgeRun } from '../src/game/dodge';
import { Dodger } from './dodger';
import { PumpRun } from '../src/game/pump';
import { FerryRun } from '../src/game/ferry';
import { Copilot } from './copilot';
import { Lighter } from './lighter';
import { Pumper } from './pumper';
import { LiftRun } from '../src/game/lift';
import type { Docking } from '../src/scene/docking';
import { Catcher } from './catcher';
import { Crammer } from './crammer';
import { Sewer } from './sewer';
import { Dipper } from './dipper';
import { FoldRun } from '../src/game/fold';
import { Folder } from './folder';
import { SpinRun } from '../src/game/spin';
import { Pusher } from './pusher';
import { RaceRun } from '../src/game/race';
import { Flyer } from './flyer';
import { ClusterRun } from '../src/game/cluster';
import { GasRun } from '../src/game/gas';
import { RocketRun } from '../src/game/rockets';
import { StrafeRun } from '../src/game/strafe';
import { SmokeRun } from '../src/game/smoke';
import { EagleRun } from '../src/game/eagle';
import { EmsRun } from '../src/game/ems';
import { HeavyRun } from '../src/game/heavy';
import { GatlingRun } from '../src/game/gatling';
import { RhythmRun } from '../src/game/rhythm';
import { NapalmRun } from '../src/game/napalm';
import { LightSalvoRun, SalvoRun } from '../src/game/salvo';
import { coldest } from './pilot';
import type { StrikeKind } from '../src/game/skirmish';
import { HORNS } from '../src/game/horns';
import { BastionRun, BreakthroughRun, MaelstromRun, EmancipatorRun, FrvRun, IncineratorRun, LumbererRun, MechRun, PelicanRun, SupplyFrvRun } from '../src/game/pelican';
import { gunner, deliver, pilot } from './pilot';
import { tuneIn } from './tuner';
import { CARGO, DOGS, MINE_PODS, type CargoId, type DogId, type DifficultyId, type MineKind, type MortarKind } from '../src/game/config';
import { ground, launchOrder, squadPods } from '../src/game/squad';
import { Stage } from '../src/scene/stage';
import { FrankRun } from '../src/game/frank';
import { WireRun } from '../src/game/wire';
import { drive, mind } from './drive';
import { Hand } from './wire';

interface Shot { w: number; h: number; ratio: number; strike: StrikeKind | CargoId | 'cart' | 'haul' | 'drill' | 'rearm' | 'wire' | MineKind | 'clone' | 'pack' | 'pedal' | 'stink' | 'sterilizer' | 'stash' | 'flyby' | 'core' | 'fluid' | 'feed' | 'ballistic' | 'directional' | 'maxigun' | 'antimateriel' | 'lasercannon' | 'lasersentry' | 'apex' | StowGun | 'lockon' | 'wasp' | 'spin' | 'fold' | 'fling' | 'cram' | 'sew' | 'spear' | 'pump' | 'cigar' | 'bell' | 'tray' | 'wash' | 'glow' | 'jet' | 'latch' | 'hush' | 'curl' | 'dodge' | MortarKind | DogId | 'confetti' | 'frank' | 'ferry' | 'lift' | 'dock' | 'drop' | 'bridge' | 'squad'; level: DifficultyId; seed: number; steer: 'auto' | 'none' | 'rough'; times: number[]; /** When the shell of confetti goes, in parts of the green. */ at?: number; /** Eagle-1 does nothing else. */ only?: Figure; after?: boolean; light?: boolean; leave?: boolean; /** Who has to come out of the tank, or, with commas, the four on the ground. */ who?: string }

let stage: Stage | null = null;
let mood: Shot['steer'] = 'auto';
let hands: [EagleRun, () => void] | null = null;

/** Loads the pod one part after another, at a person's pace: up, turned on the way, and in. */
function pack(run: LoadRun): void {
  const beat = (run.time - 1.5) % 1.5, p = run.held ?? run.parts.find((q) => q.inAt === null);
  if (!p || run.time < 1.5) return;
  const s = run.slots.find((q) => q.kind === p.kind && !q.part)!;
  if (!run.held && beat < 0.1) run.grab(p.x, p.y);
  if (run.held !== p) return;
  const k = Math.min(1, Math.max(0, (beat - 0.15) / 0.8)), e = k * k * (3 - 2 * k);
  run.moveTo(p.home.x + (s.x - p.home.x) * e, p.home.y + (s.y - p.home.y) * e + 0.4 * Math.sin(e * Math.PI));
  if (beat > 0.35 && (((s.turn - p.turn) % 4) + 4) % 4 && Math.floor(run.time * 60) % 9 === 0) run.turn(p);
}

/** Teaches the sentry like someone who knows their bots, mostly. Every eighth plate goes wrong. */
function teach(run: DrillRun): void {
  const slip = (id: number) => id % 8 === 6, t = run.up.find((q) => run.time > q.upAt + 0.45 && !!q.diver === slip(q.id));
  if (t && Math.floor(run.time * 60) % 18 === 0) run.shoot(t);
}
/** Picks up the wrong wire, every time. */
function blunder(run: WireRun): void {
  const w = run.held ?? (run.stunned || run.time < 2 ? null : run.take(run.wires[Math.min(run.wires.length - 1, run.wired + 1)]));
  if (w) run.moveTo(run.hand.x + (w.socket.x - run.hand.x) * 0.05, run.hand.y + (w.socket.y - run.hand.y) * 0.05);
}
/** Fills the holes like someone with two quick thumbs. Now and then one hits the steel, more often with rough hands. */
function fill(run: MinesRun, rough: boolean): void {
  const tick = Math.round(run.time * 60);
  if (tick % 26) return;
  if (rough ? tick % 78 === 0 : tick % 338 === 0) { const a = Math.sin(tick) * 0.6; run.fumble({ x: a, y: 2.6 + a, z: 2.4 }); return; }
  const h = run.reachable.sort((a, b) => Math.abs(run.faces(a.panel)) - Math.abs(run.faces(b.panel)) || a.id - b.id)[0];
  if (h) run.place(h);
}
/** The clone. AT=9 starts with that picture of the sheet, and goes on from there. */
function recall(s: Shot, land: boolean): CloneRun {
  const run = new CloneRun(s.level, s.seed, 'Axeboy', land, 47); if (s.who) run.fallen = s.who;
  if (s.at !== undefined) run.memories.forEach((m, i) => { m.id = MEMORIES[(s.at! + i) % MEMORIES.length]; });
  return run;
}
/** Twists the plug in, turns ring after ring at a person's pace, and forgets what is better forgotten. Rough hands load all of it. */
function remember(run: CloneRun, rough: boolean): void {
  if (run.twisting) { if (run.time > 2.5) { run.grab(0); run.turn(1.9 / 30); } return; }
  const m = run.memory;
  if (!run.open || !m || run.time < m.from + 0.9) return;
  if (!rough && !isGood(m.id) && m.in[0]) return run.forget();
  const i = m.in.indexOf(false), a = m.rings[i];
  if (run.held === null) { if (Math.round(run.time * 60) % 15 === 0) run.grab(i); } else if (Math.abs(a) < 0.03) run.release(); else run.turn(-Math.sign(a) * Math.min(Math.abs(a), 0.06));
}
/** Wheels the cart to the pod and answers the bomb's boxes, one and a half seconds each. Rough hands bump into everything. */
function wheel(run: CartRun, rough: boolean, mute = false): void {
  if (!rough || (run instanceof HaulRun && run.armed)) drive(run, 4); else run.steer(1.3 * Math.sin(run.time * 2.6));
  if (!mute && run.question && run.time > run.askedAt + 1.5) run.answer(true);
}

/** Hangs one load after another, a second and a half each. The third try is a wrong one. */
function stock(run: RearmRun): void {
  const beat = (run.time - COMES - 0.3) % 1.5, turn = Math.floor((run.time - COMES - 0.3) / 1.5);
  if (run.time < COMES + 0.3 || !run.open) return;
  if (!run.held && beat < 0.1) {
    for (const a of run.ammo.filter((q) => !q.pylon && run.wants(q.kind) === (turn !== 2)).sort((p, q) => q.layer - p.layer)) {
      const got = run.grab({ from: { x: a.x, y: 20, z: a.z }, way: { x: 0, y: -1, z: 0 } });
      if (got === a) break;
      if (got) { run.held = null; } // something lies on it
    }
  }
  const a = run.held, spot = run.pylons.find((p) => !p.ammo);
  if (!a || !spot) return;
  if (beat > 1.3) return run.release();
  const k = Math.min(1, Math.max(0, (beat - 0.1) / 0.9)), e = k * k * (3 - 2 * k), to = fromPlane({ ...spot, z: 0.78 });
  run.moveTo({ x: a.x + (to.x - a.x) * e, y: Math.max(1, a.y + (to.y - a.y) * e), z: a.z + (to.z - a.z) * e });
}
/** Flies the rockets straight at the light, and fires at whatever they like best. */
function straight(run: RocketRun): void {
  const a = Math.atan2(run.mark.x - run.plane.x, run.plane.y - run.mark.y) - run.plane.heading;
  run.stick = Math.max(-1, Math.min(1, Math.atan2(Math.sin(a), Math.cos(a)) * 2.5));
  if (Math.hypot(run.pip.x - run.mark.x, run.pip.y - run.mark.y) < 4) run.press();
}
const FIRE_AT = 3; // the Precision Strike floats around a while first, to be looked at

/** Steers like a decent player: to the nearest bot, going around the divers. */
function steer(run: Strike): void {
  if (run instanceof RhythmRun || run instanceof GatlingRun) { for (const n of run.notes) if (!n.judged && run.time >= n.at) run.tap(n.lane); return; }
  if (run instanceof RailRun) { if (run.time > 2.3) { run.aimAt(run.largest.x, run.largest.y); run.fire(); } return; }
  if (run instanceof NapalmRun) { if (run.loaded === 1 && !run.shells.length && run.firing) { const p = coldest(run); run.aimAt(p.x, p.y); run.fire(); } return; }
  if (run instanceof SalvoRun) {
    const near = (b: { x: number; y: number }) => run.bots.filter((q) => q.diedAt === null && Math.hypot(q.x - b.x, q.y - b.y) < run.radius).length;
    const best = run.bots.filter((b) => b.diedAt === null).sort((a, b) => near(b) - near(a))[0];
    if (best && run.loaded === 1) { run.aimAt(best.x, best.y); run.fire(); }
    return;
  }
  if (run instanceof HeavyRun && run.release) { const since = run.time - run.droppedAt!, [pull, punch] = { auto: [0.5, 0.95], rough: [1, 9], none: [9, 9] }[mood]; if (since > pull) run.pull(); if (since > punch) run.punch(); return; }
  if (run instanceof ClusterRun || run instanceof SmokeRun || run instanceof GasRun || run instanceof RocketRun) { if (run instanceof RocketRun && mood === 'rough') { straight(run); return; } if (hands?.[0] !== run) hands = [run, pilot(run)]; hands[1](); return; }
  if (run instanceof StrafeRun) { if (hands?.[0] !== run) hands = [run, gunner(run, { auto: {}, rough: { spare: -0.12 }, none: { spare: -9 } }[mood])]; hands[1](); return; } // rough brings leaves home, and none a tree
  if (run instanceof EagleRun) { run.stick = Math.max(-1, Math.min(1, run.bearing * 2.2)); if (run.miss < 2.5) run.drop(); return; }
  if (run instanceof PrecisionRun) { if (run.time > FIRE_AT && run.on && Math.hypot(run.aim.x - run.target.x, run.aim.y - run.target.y) < 1.2) run.fire(); return; }
  if (run instanceof PelicanRun) { deliver(run); if (!run.make.walks && run.releasedAt !== null) run.horn ??= { is: HORNS[4], at: run.time + 0.3 }; return; }
  if (run instanceof EmsRun) { tuneIn(run); return; }
  const { laser: l } = run;
  const next = run.bots.filter((b) => b.diedAt === null && run.divers.every((d) => d.burnedAt !== null || Math.hypot(b.x - d.x, b.y - d.y) > run.radius + 1.5))
    .sort((a, b) => Math.hypot(a.x - l.x, a.y - l.y) - Math.hypot(b.x - l.x, b.y - l.y))[0];
  if (next) run.aimAt(next.x, next.y);
}

/** Four of them on their way up, picked by the seed. The last one had to be replaced. */
function squadHome(s: Shot): LiftRun {
  const all = ['Axeboy', 'Almo', 'UncleBob', 'Ballgame68', 'Firo-Argent', 'Fibi'], squad = [0, 1, 2, 3].map((i) => all[(s.seed + i) % 6]);
  return new LiftRun(s.level, s.seed, { squad, deeds: [{ diver: squad[3], sent: 'ems', score: 0.9, down: squad[3] }] });
}

async function shoot(s: Shot): Promise<string[]> {
  mood = s.steer;
  if (s.who?.includes(',')) ground(s.who.split(','));
  const canvas = document.createElement('canvas');
  document.body.replaceChildren(canvas);
  stage?.close();
  stage = await Stage.open(canvas, () => console.log('graphics lost'));
  const land = s.w > s.h;
  stage.resize(s.w, s.h, land ? { x: 0, y: 0, w: s.w * 0.55, h: s.h } : { x: 0, y: 0, w: s.w, h: s.h * 0.27 }, s.ratio);
  if (s.light) stage.lighter();
  if (s.strike === 'dock') { // the ship from outside, as it is while the hangar gets built. The level is the biome here
    const shots: string[] = [], berth = (stage as unknown as { openBerth(): { docking: Docking; view: { render(): void } } }).openBerth(); berth.docking.biome = s.level; berth.docking.resize(s.w, s.h);
    for (const t of s.times) { for (let i = 0; i < 3; i++) { await new Promise(requestAnimationFrame); berth.docking.update(t); (stage as unknown as { show(v: unknown): void }).show(berth.view); } shots.push(canvas.toDataURL('image/png')); }
    return shots;
  }
  if (s.strike === 'bridge') { // your seat. The level is the biome here, and the times count from a call
    const shots: string[] = [];
    stage.room.visit(s.level);
    stage.room.setBeams([{ id: 1, beam: 'red', x: 0.3, active: true }, { id: 2, beam: 'blue', x: 0.75, active: false }]);
    for (const t of s.times) { stage.draw(0, false, false, null); for (let i = 0, n = 6; i < n; i++) { await new Promise(requestAnimationFrame); stage.draw((t - (shots.length ? s.times[shots.length - 1] : 0)) / n, false, false, null); } shots.push(canvas.toDataURL('image/png')); }
    return shots;
  }
  if (s.strike === 'squad') { // the pods of a new mission from your seat. The level is the biome here
    const shots: string[] = [], frame = () => new Promise(requestAnimationFrame);
    const order = launchOrder();
    stage.room.visit(s.level); stage.draw(0, true, false, null); await frame();
    for (const t of s.times) { stage.room.setPods(squadPods(t, order), true); stage.draw(0, true, false, null); await frame(); stage.draw(0, true, false, null); shots.push(canvas.toDataURL('image/png')); }
    return shots;
  }
  if (s.strike === 'drop') { // the level is the biome here
    const shots: string[] = [];
    stage.room.visit(s.level); stage.warmUp('drop');
    for (const t of s.times) { for (let i = 0; i < 3; i++) { await new Promise(requestAnimationFrame); stage.drawDrop(t, 1 / 60); } shots.push(canvas.toDataURL('image/png')); }
    return shots;
  }
  const run: Strike | LoadRun | CartRun | DrillRun | RearmRun | WireRun | MinesRun | CloneRun | PackRun | PedalRun | StinkRun | RaceRun | ConfettiRun | StashRun | FlybyRun | CoreRun | FluidRun | FlingRun | FoldRun | SpinRun | CatchRun | CramRun | ZeroRun | PrismRun | SewRun | SpearRun | PumpRun | CigarRun | BellRun | TrayRun | GlowRun | JetRun | LatchRun | HushRun | CurlRun | ParryRun | WashRun | DodgeRun | FeedRun | SeekRun | StowRun | LiftRun | FrankRun | FerryRun = s.strike in GUNS ? new StowRun(s.level, s.seed, 'Axeboy', s.strike as StowGun) : s.strike === 'lift' ? squadHome(s) : s.strike === 'ferry' ? new FerryRun(s.level, s.seed, 'Almo') : s.strike === 'lasercannon' || s.strike === 'lasersentry' ? new PrismRun(s.level, s.seed, 'Axeboy', s.strike) : s.strike === 'antimateriel' || s.strike === 'apex' ? new ZeroRun(s.level, s.seed, 'Axeboy', s.strike) : s.strike === 'sew' ? new SewRun(s.level, s.seed, 'Axeboy') : s.strike === 'spear' ? new SpearRun(s.level, s.seed, 'Axeboy') : s.strike === 'pump' ? new PumpRun(s.level, s.seed, 'Axeboy') : s.strike === 'curl' ? new CurlRun(s.level, s.seed, 'Axeboy') : s.strike === 'latch' ? new LatchRun(s.level, s.seed, 'Axeboy') : s.strike === 'hush' ? new HushRun(s.level, s.seed, 'Axeboy') : s.strike === 'glow' ? new GlowRun(s.level, s.seed, 'Axeboy') : s.strike === 'jet' ? new JetRun(s.level, s.seed, 'Axeboy') : s.strike === 'tray' ? new TrayRun(s.level, s.seed, 'Axeboy') : s.strike === 'ballistic' || s.strike === 'directional' ? new ParryRun(s.level, s.seed, 'Axeboy', s.strike) : s.strike === 'wash' ? new WashRun(s.level, s.seed, 'Axeboy') : s.strike === 'dodge' ? new DodgeRun(s.level, s.seed, 'Axeboy') : s.strike === 'cigar' ? new CigarRun(s.level, s.seed, 'Axeboy') : s.strike === 'bell' ? new BellRun(s.level, s.seed, 'Axeboy') : s.strike === 'cram' ? new CramRun(s.level, s.seed, 'Axeboy') : s.strike === 'mortar' || s.strike === 'emsmortar' || s.strike === 'gasmortar' ? new CatchRun(s.level, s.seed, 'Axeboy', s.strike) : s.strike === 'feed' ? new FeedRun(s.level, s.seed, 'Almo') : s.strike === 'lockon' || s.strike === 'wasp' ? new SeekRun(s.level, s.seed, 'Axeboy', s.strike === 'wasp' ? 'wasp' : 'spear') : s.strike === 'maxigun' ? new FeedRun(s.level, s.seed, 'UncleBob', 'maxigun') : s.strike === 'core' ? new CoreRun(s.level, s.seed, 'Axeboy') : s.strike === 'fluid' ? new FluidRun(s.level, s.seed, 'Axeboy') : s.strike === 'fling' ? new FlingRun(s.level, s.seed, 'Axeboy') : s.strike === 'fold' ? new FoldRun(s.level, s.seed, 'Axeboy') : s.strike === 'spin' ? new SpinRun(s.level, s.seed, 'Axeboy') : s.strike === 'flyby' ? new FlybyRun(s.level, s.seed, 'Axeboy', land) : s.strike === 'confetti' ? new ConfettiRun(s.level, s.seed, 'Axeboy', land) : s.strike === 'stash' ? new StashRun(s.level, s.seed, 'Axeboy', land) : s.strike in DOGS ? new RaceRun(s.level, s.seed, 'Axeboy', land, s.strike as DogId) : s.strike === 'stink' || s.strike === 'sterilizer' ? new StinkRun(s.level, s.seed, 'Axeboy', s.strike === 'stink' ? 'shell' : 'canisters') : s.strike === 'pedal' ? new PedalRun(s.level, s.seed, 'Axeboy', land) : s.strike === 'pack' ? new PackRun(s.level, s.seed, 'Axeboy', land) : s.strike === 'frank' ? new FrankRun(s.level, s.seed, 'Axeboy', land) : s.strike === 'clone' ? recall(s, land) : s.strike === 'rearm' ? new RearmRun(s.level, s.seed, land) : s.strike === 'wire' ? new WireRun(s.level, s.seed, 'Axeboy', land) : s.strike in MINE_PODS ? new MinesRun(s.level, s.seed, 'Axeboy', land, s.strike as MineKind) : s.strike === 'drill' ? new DrillRun(s.level, s.seed, 'Axeboy', land) : s.strike === 'haul' ? new HaulRun(s.level, s.seed, 'Axeboy', land) : s.strike === 'cart' ? new CartRun(s.level, s.seed, 'Axeboy', land) : s.strike in CARGO ? new LoadRun(s.level, s.seed, 'Axeboy', land, s.strike as CargoId) : new { laser: LaserRun, salvo: SalvoRun, salvo120: LightSalvoRun, napalm: NapalmRun, rail: RailRun, rhythm: RhythmRun, gatling: GatlingRun, eagle: EagleRun, precision: PrecisionRun, heavy: HeavyRun, cluster: ClusterRun, smoke: SmokeRun, gas: GasRun, rockets: RocketRun, strafe: StrafeRun, mech: MechRun, emancipator: EmancipatorRun, lumberer: LumbererRun, breakthrough: BreakthroughRun, frv: FrvRun, supplyfrv: SupplyFrvRun, incinerator: IncineratorRun, bastion: BastionRun, maelstrom: MaelstromRun, ems: EmsRun }[s.strike as StrikeKind](s.level, s.seed, 'Axeboy', land), out: string[] = [];
  const packer = run instanceof PackRun ? new Packer(run, 0.15, s.steer === 'rough' ? () => 0.97 : undefined) : null;
  const flyer = run instanceof RaceRun && s.steer !== 'none' ? new Flyer(run, s.steer === 'rough' ? 0.3 : 0.12, s.steer === 'rough' ? 0.7 : 0.12) : null;
  const clerk = run instanceof ConfettiRun && s.steer !== 'none' ? new Clerk(run, 0.45, s.at ?? 0.5) : null;
  const finder = run instanceof StashRun && s.steer !== 'none' ? new Finder(run, s.steer === 'rough') : null;
  const tongs = run instanceof CoreRun && s.steer === 'auto' ? new Tongs(run) : run instanceof CoreRun && s.steer === 'rough' ? { step: () => run.drag(0.01, 0.06) } : null;
  const ace = run instanceof FlybyRun && s.steer !== 'none' ? new Ace(run, s.steer === 'rough' ? 1.8 : 0.45, s.only) : null;
  const carrier = run instanceof FluidRun && s.steer !== 'none' ? new Carrier(run, ...(s.steer === 'rough' ? [3.4, 40, 9, 9] as const : [] as const)) : null;
  const pusher = run instanceof SpinRun && s.steer !== 'none' ? new Pusher(run, s.steer === 'rough' ? 0.1 : 0.35, s.steer !== 'rough') : null;
  const folder = run instanceof FoldRun && s.steer !== 'none' ? (s.steer === 'rough' ? new Folder(run, 1.45, 0.7) : new Folder(run, 0.7, 0.75)) : null;
  const catcher = run instanceof CatchRun && s.steer !== 'none' ? new Catcher(run, ...(s.steer === 'rough' ? [0.75, 0.6] as const : [0.25, 0.25] as const)) : null;
  const sewer = run instanceof SewRun && s.steer !== 'none' ? new Sewer(run, ...(s.steer === 'rough' ? [0.3, 0.5, 0.1, 0.05] as const : [] as const)) : null;
  const dipper = run instanceof SpearRun && s.steer !== 'none' ? (s.steer === 'rough' ? new Dipper(run, 0.6, false, 4) : new Dipper(run)) : null;
  const copilot = run instanceof FerryRun && s.steer !== 'none' ? new Copilot(run, ...(s.steer === 'rough' ? [0.8, 1.6, 5] as const : [] as const)) : null;
  const loader = run instanceof TrayRun && s.steer !== 'none' ? new Loader(run, s.steer !== 'rough') : null;
  const tester = run instanceof JetRun && s.steer !== 'none' ? new TestPilot(run, s.steer !== 'rough') : null;
  const breather = run instanceof HushRun && s.steer !== 'none' ? new Breather(run, s.steer !== 'rough') : null;
  const puller = run instanceof LatchRun && s.steer !== 'none' ? new Puller(run, s.steer !== 'rough') : null;
  const lifter = run instanceof CurlRun && s.steer !== 'none' ? new Lifter(run, s.steer !== 'rough') : null;
  const holder = run instanceof GlowRun && s.steer !== 'none' ? new Holder(run, s.steer !== 'rough') : null;
  const turner = run instanceof ParryRun && s.steer !== 'none' ? new Turner(run, s.steer === 'rough' ? 0.75 : 0.25) : null;
  const washer = run instanceof WashRun && s.steer !== 'none' ? new Washer(run, 3, s.steer === 'rough' ? 0 : 0.3) : null;
  const dodger = run instanceof DodgeRun && s.steer !== 'none' ? new Dodger(run, s.steer === 'rough' ? 0.16 : 0.3) : null;
  const ringer = run instanceof BellRun && s.steer !== 'none' ? new Ringer(run, ...(s.steer === 'rough' ? [0.3, 0.16] as const : [] as const)) : null;
  const lighter = run instanceof CigarRun && s.steer !== 'none' ? new Lighter(run, s.steer === 'rough' ? 0.3 : 0.14, s.steer !== 'rough') : null, burner = run instanceof CigarRun && (s.steer as string) === 'wait' ? { step: () => { const h = run.head; run.aim(h.x - 0.06, h.y + 0.05); run.hold(run.time < 9); if (run.time >= 9) lighter!.step(); } } : lighter;
  const pumper = run instanceof PumpRun && (s.steer as string) === 'wait' ? { step: () => { run.aim(+(run.time > 9)); run.hold(run.time < 19); } } : run instanceof PumpRun && s.steer !== 'none' ? new Pumper(run, ...(s.steer === 'rough' ? [0.0, 0.35] as const : [] as const)) : null;
  const crammer = run instanceof CramRun && (s.steer as string) === 'wait' ? { step: () => { run.aim(run.time < 3 ? run.mouth(1).x : 0.38); run.hold(true); } } : run instanceof CramRun && s.steer !== 'none' ? new Crammer(run, ...(s.steer === 'rough' ? [2, 3, 0.1] as const : [] as const)) : null;
  const aligner = run instanceof PrismRun && s.steer !== 'none' ? new Aligner(run, s.steer === 'rough' ? 1 : 0.55, s.steer === 'rough' ? 4 : 1) : null;
  const zeroer = run instanceof ZeroRun && s.steer !== 'none' ? new Zeroer(run, s.steer === 'rough' ? 3.5 : 1.6) : null;
  const stower = run instanceof StowRun && s.steer !== 'none' ? new Stower(run, ...(s.steer === 'rough' ? [4, 0.4, s.seed % 2 ? 5 : -5] as const : [5, 0.3, 0] as const)) : null;
  const feeder = run instanceof FeedRun && s.steer !== 'none' ? new Feeder(run, ...(s.steer === 'rough' ? [0.5, 0.12, 4] as const : [0.3, 0, 2] as const)) : null;
  const seeker = run instanceof SeekRun && s.steer !== 'none' ? new Seeker(run, ...(s.steer === 'rough' ? [0.6, 2] as const : [0.32, 0] as const)) : null;
  const flinger = run instanceof FlingRun && s.steer !== 'none' ? new Flinger(run, s.steer === 'rough' ? 2.6 : 0.4) : null;
  const rider = run instanceof PedalRun && s.steer !== 'none' ? new Rider(run, s.steer === 'rough' ? 1.7 : 0.55) : null;
  const nose = run instanceof StinkRun && s.steer !== 'none' ? new Nose(run, ...(s.steer === 'rough' ? [0.7, 2, 0.5] as const : [0.3, 5, 0.12] as const)) : null;
  const hand = run instanceof WireRun ? new Hand(run, 5.5, 0.6) : null;
  for (let place = stage.missing(run), last: typeof place = null; place && place !== last; last = place, place = stage.missing(run)) stage.warmUp(place); // as in the game. A race always wants its place again
  for (let i = 0; i < 6; i++) { stage.draw(1 / 30, false, false, null); await new Promise((f) => setTimeout(f, 60)); } // let shaders build
  const last = Math.max(...s.times) + (s.after ? 60 : 0);
  Object.assign(window, { playing: true }); // everything should be ready now: tests/played.mjs counts what is not
  let since = 0;
  for (let tick = 0; tick <= Math.round(last * 60); tick++) {
    if (tick) { if (aligner) aligner.step(); else if (zeroer) zeroer.step(); else if (packer) { if ((s.steer as string) !== 'wait' || (run as PackRun).phase !== 'pod') packer.step(); } else if (rider) rider.step(); else if (clerk) clerk.step(); else if (finder) finder.step(); else if (ace) ace.step(); else if (tongs) tongs.step(); else if (carrier) carrier.step(); else if (flinger) flinger.step(); else if (run instanceof LiftRun) { if (run.ready && run.time > 9.4 && s.steer !== 'none') run.salute(); } else if (catcher) catcher.step(); else if (dipper) dipper.step(); else if (crammer) crammer.step(); else if (sewer) sewer.step(); else if (pumper) pumper.step(); else if (burner) burner.step(); else if (ringer) ringer.step(); else if (loader) loader.step(); else if (holder) holder.step(); else if (tester) tester.step(); else if (puller) puller.step(); else if (breather) breather.step(); else if (lifter) lifter.step(); else if (turner) turner.step(); else if (washer) washer.step(); else if (dodger) dodger.step(); else if (copilot) copilot.step(); else if (feeder) feeder.step(); else if (seeker) seeker.step(); else if (stower) stower.step(); else if (folder) folder.step(); else if (pusher) pusher.step(); else if (nose) nose.step(); else if (flyer) flyer.step(); else if (run instanceof PedalRun || run instanceof StinkRun || run instanceof RaceRun || run instanceof ConfettiRun || run instanceof StashRun || run instanceof FlybyRun || run instanceof CoreRun || run instanceof FluidRun || run instanceof SpinRun || run instanceof FoldRun || run instanceof FlingRun || run instanceof CatchRun || run instanceof CramRun || run instanceof SewRun || run instanceof SpearRun || run instanceof PumpRun || run instanceof BellRun || run instanceof TrayRun || run instanceof ParryRun || run instanceof WashRun || run instanceof DodgeRun || run instanceof FerryRun || run instanceof FeedRun || run instanceof SeekRun || run instanceof ZeroRun || run instanceof PrismRun || run instanceof StowRun) { /* nobody does anything */ } else if (run instanceof CloneRun) { if (s.steer !== 'none') remember(run, s.steer === 'rough'); } else if (run instanceof WireRun && s.steer === 'rough') blunder(run); else if (run instanceof CartRun) wheel(run, s.steer === 'rough', s.steer === 'none'); else if (run instanceof FrankRun) { if (s.steer === 'auto') mind(run); } else if (run instanceof MinesRun) { if (s.steer !== 'none') fill(run, s.steer === 'rough'); } else if (s.steer === 'auto' || run instanceof HeavyRun || run instanceof StrafeRun || (run instanceof RocketRun && s.steer === 'rough')) { if (run instanceof RearmRun) stock(run); else if (run instanceof WireRun) hand!.step(); else if (run instanceof DrillRun) teach(run); else if (run instanceof LoadRun) pack(run); else if (!(run instanceof PackRun)) steer(run as Strike); } run.step(); since += 1 / 60; }
    const zero = !s.after ? 0 : run instanceof HaulRun && run.armed ? Math.round((run.end === 'boom' ? run.doneAt : run.armedAt) * 60) : run instanceof EagleRun && run.letGoAt !== null ? Math.round(run.letGoAt * 60) : run instanceof FlingRun && run.doneAt < Infinity ? Math.round(run.doneAt * 60) : run instanceof FoldRun && run.doneAt < Infinity ? Math.round(run.doneAt * 60) : (run instanceof SpinRun || run instanceof DodgeRun || run instanceof WashRun) && run.doneAt < Infinity ? Math.round(run.doneAt * 60) : run instanceof LiftRun && run.ended ? Math.round(run.salutedAt * 60) : (run instanceof CatchRun || run instanceof CramRun || run instanceof ZeroRun || run instanceof PrismRun || run instanceof SewRun || run instanceof CigarRun || run instanceof StowRun || run instanceof PumpRun || run instanceof BellRun || run instanceof TrayRun || run instanceof GlowRun || run instanceof JetRun || run instanceof LatchRun || run instanceof HushRun || run instanceof CurlRun) && run.doneAt < Infinity ? Math.round(run.doneAt * 60) : (run instanceof FeedRun || run instanceof SeekRun) && run.doneAt < Infinity ? Math.round(run.doneAt * 60) : run instanceof CoreRun && run.end ? Math.round(run.doneAt * 60) : run instanceof CloneRun && run.ended ? Math.round(run.doneAt * 60) : run instanceof ParryRun && run.boomAt < Infinity ? Math.round(run.boomAt * 60) : Infinity; // times can count from the drop
    if (tick - zero > Math.round(Math.max(...s.times) * 60)) break;
    const wanted = s.times.some((t) => Math.round(t * 60) === tick - zero);
    const inside = s.leave ? !run.over : true;
    if (!wanted && since < 0.05 && !(run instanceof FlybyRun)) continue; // her smoke wants every frame
    if (wanted) {
      await new Promise(requestAnimationFrame); // three.js draws each scene once per page frame
      stage.draw(since, false, false, inside ? run : null);
      out.push(canvas.toDataURL('image/png'));
    } else { // keep things moving between shots without drawing them
      stage.room.zoom(inside, since, false, stage.feedMap, run instanceof RearmRun || run instanceof LiftRun);
      if (inside) { if (run instanceof HaulRun && run.outside) stage.space.update(run.time - run.doneAt, false); else if (run instanceof CartRun) { if (run.atPod) { stage.bay.resize(s.w, s.h, run.pod); stage.bay.update(run.pod, since, false); } else { stage.hall.resize(s.w, s.h); stage.hall.update(run, since, false); } } else if (run instanceof RearmRun) { stage.hangar.resize(s.w, s.h); stage.hangar.update(run, since, false); } else if (run instanceof CloneRun) { stage.vat.resize(s.w, s.h, run); stage.vat.update(run, since, false); } else if (run instanceof PackRun) { stage.packing.resize(s.w, s.h); stage.packing.update(run, since, false); } else if (run instanceof StashRun) { stage.stash.resize(s.w, s.h); stage.stash.update(run, since, false); } else if (run instanceof PedalRun) { stage.gym.resize(s.w, s.h); stage.gym.update(run, since, false); } else if (run instanceof CoreRun) { stage.armory.resize(s.w, s.h); stage.armory.update(run, since, false); } else if (run instanceof StinkRun) { stage.den.resize(s.w, s.h); stage.den.update(run, since, false); } else if (run instanceof RaceRun) { stage.race.resize(s.w, s.h); stage.race.update(run, since, false); } else if (run instanceof ConfettiRun) { stage.office.resize(s.w, s.h); stage.office.update(run, since, false); } else if (run instanceof FlybyRun) { stage.airshow.resize(s.w, s.h); stage.airshow.update(run, since, false); } else if (run instanceof WashRun) { stage.washbay.resize(s.w, s.h); stage.washbay.update(run, since, false); } else if (run instanceof StowRun) { stage.canbench.resize(s.w, s.h); stage.canbench.update(run, since, false); } else if (run instanceof FluidRun) { stage.lab.resize(s.w, s.h); stage.lab.update(run, since, false); } else if (run instanceof FeedRun) { const bench = run.belt === 'maxigun' ? stage.gunbench : stage.depot; bench.resize(s.w, s.h); bench.update(run, since, false); } else if (run instanceof SeekRun) { stage.proving.resize(s.w, s.h); stage.proving.update(run, since, false); } else if (run instanceof SpinRun) { stage.rotunda.resize(s.w, s.h); stage.rotunda.update(run, since, false); } else if (run instanceof FoldRun) { stage.yard.resize(s.w, s.h); stage.yard.update(run, since, false); } else if (run instanceof FlingRun) { stage.gallery.resize(s.w, s.h); stage.gallery.update(run, since, false); } else if (run instanceof LiftRun) { stage.lift.resize(s.w, s.h); stage.lift.update(run, since, false); } else if (run instanceof PrismRun) { stage.lightbench.resize(s.w, s.h, run); stage.lightbench.update(run, since, false); } else if (run instanceof ZeroRun) { stage.tunnel.resize(s.w, s.h); stage.tunnel.update(run, since, false); } else if (run instanceof SewRun) { stage.sewing.resize(s.w, s.h); stage.sewing.update(run, since, false); } else if (run instanceof SpearRun) { stage.pen.resize(s.w, s.h); stage.pen.update(run, since, false); } else if (run instanceof FerryRun) { stage.ferry.resize(s.w, s.h); stage.ferry.update(run, since, false); } else if (run instanceof JetRun) { stage.testdeck.resize(s.w, s.h); stage.testdeck.update(run, since, false); } else if (run instanceof HushRun) { stage.commune.resize(s.w, s.h); stage.commune.update(run, since, false); } else if (run instanceof CurlRun) { stage.irongym.resize(s.w, s.h); stage.irongym.update(run, since, false); } else if (run instanceof LatchRun) { stage.springshop.resize(s.w, s.h); stage.springshop.update(run, since, false); } else if (run instanceof GlowRun) { stage.brightroom.resize(s.w, s.h); stage.brightroom.update(run, since, false); } else if (run instanceof TrayRun) { stage.rocketyard.resize(s.w, s.h); stage.rocketyard.update(run, since, false); } else if (run instanceof DodgeRun) { stage.testbay.resize(s.w, s.h); stage.testbay.update(run, since, false); } else if (run instanceof BellRun) { stage.midway.resize(s.w, s.h); stage.midway.update(run, since, false); } else if (run instanceof CigarRun) { stage.study.resize(s.w, s.h); stage.study.update(run, since, false); } else if (run instanceof PumpRun) { stage.pumproom.resize(s.w, s.h); stage.pumproom.update(run, since, false); } else if (run instanceof CramRun) { stage.magazine.resize(s.w, s.h); stage.magazine.update(run, since, false); } else if (run instanceof CatchRun) { stage.well.resize(s.w, s.h); stage.well.update(run, since, false); } else if (run instanceof FrankRun) stage.frank.update(run, false); else if (run instanceof MinesRun) { stage.silo.resize(s.w, s.h, run); stage.silo.update(run, since, false); } else if (run instanceof DrillRun) { stage.range.resize(s.w, s.h, run); stage.range.update(run, since, false); } else if (run instanceof LoadRun) { stage.bay.resize(s.w, s.h, run); stage.bay.update(run, since, false); } else if (run instanceof WireRun) { stage.workshop.resize(s.w, s.h, run); stage.workshop.update(run, since, false); } else if (run instanceof ParryRun) { stage.ring.resize(s.w, s.h); stage.ring.update(run, since, false); } else stage.field.update(run, false); }
    }
    since = 0;
  }
  return out;
}

Object.assign(window, { shoot, ready: true, stageOf: () => stage });
