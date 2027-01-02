import { COPIES, DIFFICULTIES, EAGLES, FAVORITES, MISSION, REARM_SKIPS, SHARED, type AmmoId, type CargoId, DOGS, type DogId, type DifficultyId, type MineKind, type MortarKind, type PrismGun, type ShieldKind } from './config';
import { ClusterRun } from './cluster';
import { CatchRun, type CatchEvent, type CatchResult } from './catch';
import { SeekRun, type SeekEvent, type SeekResult, type SeekerKind } from './seek';
import { PrismRun, type PrismEvent, type PrismResult } from './prism';
import { ZeroRun, type RifleKind, type ZeroEvent, type ZeroResult } from './zero';
import { FeedRun, type BeltKind, type FeedEvent, type FeedResult } from './feed';
import { CartRun, type CartEvent } from './cart';
import { HaulRun } from './haul';
import { ConfettiRun, type ConfettiEvent, type ConfettiResult } from './confetti';
import { StowRun, type StowEvent, type StowGun, type StowResult } from './stow';
import { TrayRun, type TrayEvent, type TrayResult } from './tray';
import { GlowRun, type GlowEvent, type GlowResult } from './glow';
import { JetRun, type JetEvent, type JetResult } from './jet';
import { LatchRun, type LatchEvent, type LatchResult } from './latch';
import { HushRun, type HushEvent, type HushResult } from './hush';
import { CurlRun, type CurlEvent, type CurlResult } from './curl';
import { CigarRun, TALES , type CigarEvent, type CigarResult } from './cigar';
import { ParryRun, type ParryEvent, type ParryResult } from './parry';
import { WashRun, type WashEvent, type WashResult } from './wash';
import { DodgeRun, type DodgeEvent, type DodgeResult } from './dodge';
import { BellRun, type BellEvent, type BellResult } from './bell';
import { PumpRun, type PumpEvent, type PumpResult } from './pump';
import { CramRun, type CramEvent, type CramResult } from './cram';
import { SewRun, type SewEvent, type SewResult } from './sew';
import { SpearRun, type SpearEvent, type SpearResult } from './spear';
import { CoreRun, type CoreEvent, type CoreResult } from './core';
import { CloneRun, type CloneEvent, type CloneResult, type Mind } from './clone';
import { DrillRun, type DrillEvent, type DrillResult } from './drill';
import { EagleRun } from './eagle';
import { EmsRun } from './ems';
import { FlingRun, type FlingEvent, type FlingResult } from './fling';
import { FluidRun, type FluidEvent, type FluidResult } from './fluid';
import { FlybyRun, type FlybyEvent, type FlybyResult } from './flyby';
import { FerryRun, type FerryEvent, type FerryResult } from './ferry';
import { FrankRun, type FlightResult, type FrankEvent } from './frank';
import { GasRun } from './gas';
import { GatlingRun } from './gatling';
import { HeavyRun } from './heavy';
import { RocketRun } from './rockets';
import { StrafeRun } from './strafe';
import { LaserRun } from './laser';
import { LiftRun, type LiftEvent } from './lift';
import { LoadRun, type LoadEvent, type LoadResult } from './load';
import { MinesRun, type MinesEvent, type MinesResult } from './mines';
import { PackRun, type PackEvent, type PackResult } from './pack';
import type { PartKind } from './parts';
import { PedalRun, type PedalEvent, type PedalResult } from './pedal';
import { SpinRun, type SpinEvent, type SpinResult } from './spin';
import { FoldRun, type FoldEvent, type FoldResult } from './fold';
import { StinkRun, type StinkEvent, type StinkInto, type StinkResult } from './stink';
import { RaceRun, type RaceEvent, type RaceResult } from './race';
import { payFor, type Answer, type Pay } from './pay';
import { BastionRun, BreakthroughRun, EmancipatorRun, FrvRun, IncineratorRun, LumbererRun, MaelstromRun, MechRun, SupplyFrvRun, MAKES, type Make, type PelicanRun } from './pelican';
import { PrecisionRun } from './precision';
import { RailRun } from './rail';
import { RearmRun, type RearmEvent, type RearmResult } from './rearm';
import { Rng } from './rng';
import { RhythmRun } from './rhythm';
import { GOAL_IDS, Mission, match, type KeptMission, type Orders } from './mission';
import { NapalmRun } from './napalm';
import { LightSalvoRun, SalvoRun } from './salvo';
import { SmokeRun } from './smoke';
import { draw, ground } from './squad';
import { StashRun, type StashEvent, type StashResult } from './stash';
import { WireRun, type WireEvent, type WireResult } from './wire';
import type { RunEvent, RunResult, StrikeKind } from './skirmish';
import { Pickup, type PickupEvent } from './pickup';
import { STRATAGEMS, byId, decode, type Arrow, type Beam, type Stratagem } from './stratagems';

export interface Request {
  id: number;
  stratagemId: string;
  diver: string;
  /** Where the beam stands on the surface, 0 to 1. */
  x: number;
  entered: Arrow[];
  /** Set once the whole code has been read by the computer. */
  decodedId: string | null;
  /** Seconds this request has been the one being worked on. */
  workSeconds: number;
}

export interface Pick {
  requestId: number;
  diver: string;
  askedId: string;
  pickedId: string;
  correct: boolean;
  seconds: number;
  at: number;
}

/** A pod on its way down to the beam that called for it. */
export interface Drop {
  requestId: number;
  stratagemId: string;
  /** The beam it is falling to. It stays lit until the pod lands. */
  beam: Beam;
  x: number;
  launchedAt: number;
  landsAt: number;
  /** What should have been in it and is not. */
  missing: PartKind[];
  /** Divers that the sentry in it takes for bots. */
  grudges: string[];
  /** A tower that left without all of its coils. */
  weak: boolean;
  /** Holes in it that should have had a mine. */
  gaps: number;
  /** Who is in it, if it is a reinforcement, and how they woke up. */
  fresh: { name: string; mind: Mind } | null;
  /** A resupply: how its packing went. */
  packing: PackResult | null;
  /** A Sterilizer: how its canisters were filled. */
  gas?: StinkResult;
  /** A shield: how it was charged. */
  shield: PedalResult | null;
  /** A shield to carry: how its test went. */
  parry?: ParryResult;
  /** A Hover Pack: how the windows look now. */
  wash?: WashResult;
  /** A Hellbomb that left without its heart. */
  dud: boolean;
  /** A drone backpack: how its Guard Dog did in training. */
  dog: RaceResult | null;
  /** A Warp Pack: how its dark fluid went in. */
  fluid: FluidResult | null;
  /** A heavy gun or a wall: how it was made ready. */
  gun: SpinResult | FlingResult | null;
  wall: FoldResult | null;
  /** A Belt-Fed Grenade Launcher or a Maxigun: how its belt was filled. */
  belt: FeedResult | null;
  /** An Anti-Materiel Rifle or an Apex: how well its scope was dialed in. */
  scope: ZeroResult | null;
  /** A Rocket Sentry: how it was fed. */
  trays?: TrayResult;
  /** A Quasar Cannon: how its light was contained. */
  glow?: GlowResult;
  /** A Jump Pack: how its last test as a jet pack went. */
  jet?: JetResult;
  /** A Commando: how big the arms are that held it. */
  curl?: CurlResult;
  /** A Railgun: how well its rails were locked. */
  latch?: LatchResult;
  /** A De-Escalator: how many of its grenades are at peace. */
  hush?: HushResult;
  /** A Laser Cannon: how well its light was put straight. */
  light: PrismResult | null;
  /** A Speargun: how its spears got their gas. */
  spears: SpearResult | null;
  /** A launcher that finds its own targets: what it was taught. */
  seeker: SeekResult | null;
  /** A machine gun: how its cans were filled. */
  stow: StowResult | null;
  /** A Portable Hellbomb that was already counting when it left. */
  beeping?: boolean;
}

const fleet = (fits: (m: Make) => boolean) => STRATAGEMS.map((s) => s.id).filter((id) => id in MAKES && fits(MAKES[id as keyof typeof MAKES]));
/** Things that take turns: one vehicle with legs, one with wheels, one tank and one Guard Dog in every round of calls, or every fourth call would be for Frank and every sixth for the kennel. */
export const FLEETS = [fleet((m) => m.walks), fleet((m) => !m.walks && !m.crew), fleet((m) => !!m.crew), Object.keys(DOGS)];
/** The mini-game for a red strike, or for a vehicle that a Pelican brings. */
export type Strike = LaserRun | SalvoRun | RailRun | RhythmRun | GatlingRun | EagleRun | PrecisionRun | HeavyRun | PelicanRun | EmsRun;
const STRIKES: Record<StrikeKind, new (...a: ConstructorParameters<typeof LaserRun>) => Strike> = { laser: LaserRun, salvo: SalvoRun, salvo120: LightSalvoRun, napalm: NapalmRun, rail: RailRun, rhythm: RhythmRun, gatling: GatlingRun, eagle: EagleRun, precision: PrecisionRun, heavy: HeavyRun, cluster: ClusterRun, smoke: SmokeRun, gas: GasRun, rockets: RocketRun, strafe: StrafeRun, mech: MechRun, emancipator: EmancipatorRun, lumberer: LumbererRun, breakthrough: BreakthroughRun, frv: FrvRun, supplyfrv: SupplyFrvRun, incinerator: IncineratorRun, bastion: BastionRun, maelstrom: MaelstromRun, ems: EmsRun };

/** Enough of a shift to go on with it after the page has had to start over. */
export interface KeptShift { level: DifficultyId; stats: Game['stats']; mission?: KeptMission; spent?: AmmoId[]; call: { diver: string; stratagemId: string } }

export type GameEvent = 'goal' | WashEvent | FerryEvent | PickupEvent | LiftEvent | 'arrow' | 'wrong-arrow' | 'decoded' | 'locked-right' | 'locked-wrong' | 'switch' | 'landed' | 'next-call' | 'run-done' | 'computer-back' | 'dead-key' | 'paid' | 'unpaid' | 'fined' | LoadEvent | StowEvent | CartEvent | DrillEvent | RearmEvent | WireEvent | MinesEvent | CloneEvent | PackEvent | PedalEvent | StinkEvent | RaceEvent | ConfettiEvent | StashEvent | FlybyEvent | CoreEvent | FluidEvent | SpinEvent | FoldEvent | FlingEvent | CatchEvent | CramEvent | SewEvent | SpearEvent | PumpEvent | CigarEvent | BellEvent | TrayEvent | GlowEvent | JetEvent | LatchEvent | HushEvent | CurlEvent | ParryEvent | DodgeEvent | FeedEvent | SeekEvent | ZeroEvent | PrismEvent | FrankEvent | RunEvent;

/** The story General Brasch told last on this visit, so that the next one is another. */
let told = -1;

/**
 * Step 1 of the game: requests arrive, a tile is picked. Entering the code reveals which one.
 * No browser code in here. Same seed + same inputs = same session.
 */
export class Game {
  /**
   * Every mini-game, by the `minigame` of its stratagem. What is in here opens
   * on a call, and can be played on its own from the Codes screen.
   */
  private static readonly MINIGAMES: Record<string, (game: Game, diver: string, requestId: number, stratagemId: string) => void> = {
    ...Object.fromEntries((Object.keys(STRIKES) as StrikeKind[]).map((kind) => [kind, (g: Game, diver: string, requestId: number) => g.start(kind, diver, requestId)])),
    load: (g, diver, requestId, id) => g.startLoad(id as CargoId, diver, requestId),
    cart: (g, diver, requestId, id) => g.startLoad(id as CargoId, diver, requestId),
    haul: (g, diver, requestId, id) => g.startLoad(id as CargoId, diver, requestId),
    drill: (g, diver, requestId) => g.startDrill(diver, requestId),
    wire: (g, diver, requestId) => g.startWire(diver, requestId),
    mines: (g, diver, requestId, id) => g.startMines(id as MineKind, diver, requestId),
    clone: (g, diver, requestId) => g.startClone(diver, requestId),
    pack: (g, diver, requestId) => g.startPack(diver, requestId),
    pedal: (g, diver, requestId) => g.startPedal(diver, requestId),
    stink: (g, diver, requestId) => g.startStink(diver, requestId),
    canisters: (g, diver, requestId) => g.startStink(diver, requestId, 'canisters'),
    stash: (g, diver, requestId) => g.startStash(diver, requestId),
    flyby: (g, diver, requestId) => g.startFlyby(diver, requestId),
    core: (g, diver, requestId) => g.startCore(diver, requestId),
    fluid: (g, diver, requestId) => g.startFluid(diver, requestId),
    spin: (g, diver, requestId) => g.startSpin(diver, requestId),
    fold: (g, diver, requestId) => g.startFold(diver, requestId),
    fling: (g, diver, requestId) => g.startFling(diver, requestId),
    catch: (g, diver, requestId, id) => g.startCatch(id as MortarKind, diver, requestId),
    cram: (g, diver, requestId) => g.startCram(diver, requestId),
    sew: (g, diver, requestId) => g.startSew(diver, requestId),
    spear: (g, diver, requestId) => g.startSpear(diver, requestId),
    pump: (g, diver, requestId) => g.startPump(diver, requestId),
    cigar: (g, diver, requestId) => g.startCigar(diver, requestId),
    bell: (g, diver, requestId) => g.startBell(diver, requestId),
    tray: (g, diver, requestId) => g.startTray(diver, requestId),
    glow: (g, diver, requestId) => g.startGlow(diver, requestId),
    jet: (g, diver, requestId) => g.startJet(diver, requestId),
    curl: (g, diver, requestId) => g.startCurl(diver, requestId),
  latch: (g, diver, requestId) => g.startLatch(diver, requestId),
    hush: (g, diver, requestId) => g.startHush(diver, requestId),
    parry: (g, diver, requestId, id) => g.startParry(id as ShieldKind, diver, requestId),
    wash: (g, diver, requestId) => g.startWash(diver, requestId),
    dodge: (g, diver, requestId) => g.startDodge(diver, requestId),
    feed: (g, diver, requestId) => g.startFeed('beltlauncher', diver, requestId),
    seek: (g, diver, requestId, id) => g.startSeek(id as SeekerKind, diver, requestId),
    zero: (g, diver, requestId) => g.startZero('antimateriel', diver, requestId),
    crank: (g, diver, requestId) => g.startZero('apex', diver, requestId),
    prism: (g, diver, requestId, id) => g.startPrism(id as PrismGun, diver, requestId),
    bullets: (g, diver, requestId) => g.startFeed('maxigun', diver, requestId),
    stow: (g, diver, requestId, id) => g.startStow(id as StowGun, diver, requestId),
    rearm: (g, _diver, requestId) => g.startRearm(requestId),
    race: (g, diver, requestId, id) => g.startRace(id as DogId, diver, requestId),
    confetti: (g, diver, requestId) => g.startConfetti(diver, requestId),
  };
  /** Whether a stratagem has a mini-game yet. */
  static playable(s: Stratagem): boolean { return s.minigame in Game.MINIGAMES; }

  get rules() { return DIFFICULTIES[this.difficulty]; }
  requests: Request[] = [];
  drops: Drop[] = [];
  /** The mini-game being played, if any. Calls wait while it runs. */
  run: Strike | null = null;
  lastRun: (RunResult & { requestId: number }) | null = null;
  /** The pod being loaded, if any. Everything waits for that too, and the pod launches when it is done. */
  load: LoadRun | null = null;
  /** The backpack on its way to its pod, if any. */
  cart: CartRun | null = null;
  lastLoad: (LoadResult & { requestId: number }) | null = null;
  /** The sentry being taught, if any. Its pod launches when that is done. */
  drill: DrillRun | null = null;
  lastDrill: (DrillResult & { requestId: number }) | null = null;
  /** The Eagle being reloaded, if any. */
  rearm: RearmRun | null = null;
  lastRearm: (RearmResult & { requestId: number }) | null = null;
  /** The Tesla Tower being wired, if any. Its pod launches when that is done. */
  wire: WireRun | null = null;
  lastWire: (WireResult & { requestId: number }) | null = null;
  /** The mine pod being filled, if any. */
  mines: MinesRun | null = null;
  lastMines: (MinesResult & { requestId: number }) | null = null;
  /** The clone being woken, if any, and how many there have been of each diver. */
  clone: CloneRun | null = null;
  lastClone: (CloneResult & { requestId: number }) | null = null;
  copies: Record<string, number> = { ...COPIES };
  /** The resupply being packed, if any. */
  pack: PackRun | null = null;
  lastPack: (PackResult & { requestId: number }) | null = null;
  /** The shield being charged, if any. */
  pedal: PedalRun | null = null;
  lastPedal: (PedalResult & { requestId: number }) | null = null;
  /** The gas shell being filled, if any. */
  stink: StinkRun | null = null;
  lastStink: (StinkResult & { requestId: number }) | null = null;
  /** The Guard Dog in training, if any. */
  race: RaceRun | null = null;
  lastRace: (RaceResult & { requestId: number }) | null = null;
  /** The dark fluid on its way into a Warp Pack, if any. */
  fluid: FluidRun | null = null;
  lastFluid: (FluidResult & { requestId: number }) | null = null;
  /** An HMG Emplacement being broken in, if any. */
  spin: SpinRun | null = null;
  lastSpin: (SpinResult & { requestId: number }) | null = null;
  /** A Grenadier Battlement that is being built, if any. */
  fold: FoldRun | null = null;
  lastFold: (FoldResult & { requestId: number }) | null = null;
  /** The crew playing around with an Anti-Tank Emplacement, if they are. */
  fling: FlingRun | null = null;
  lastFling: (FlingResult & { requestId: number }) | null = null;
  /** Shells for a mortar on their way down to a sheet, if any. */
  sheet: CatchRun | null = null;
  lastSheet: (CatchResult & { requestId: number }) | null = null;
  /** Airburst rockets getting their grenades, if any. */
  sew: SewRun | null = null;
  lastSew: (SewResult & { requestId: number }) | null = null;
  cram: CramRun | null = null;
  tray: TrayRun | null = null;
  lastTray: (TrayResult & { requestId: number }) | null = null;
  glow: GlowRun | null = null;
  lastGlow: (GlowResult & { requestId: number }) | null = null;
  jet: JetRun | null = null;
  lastJet: (JetResult & { requestId: number }) | null = null;
  curl: CurlRun | null = null;
  lastCurl: (CurlResult & { requestId: number }) | null = null;
  latch: LatchRun | null = null;
  lastLatch: (LatchResult & { requestId: number }) | null = null;
  hush: HushRun | null = null;
  lastHush: (HushResult & { requestId: number }) | null = null;
  cigar: CigarRun | null = null;
  lastCigar: (CigarResult & { requestId: number }) | null = null;
  parry: ParryRun | null = null;
  lastParry: (ParryResult & { requestId: number }) | null = null;
  /** The windows of the hangar bay that get washed with a Hover Pack, if any. */
  wash: WashRun | null = null;
  lastWash: (WashResult & { requestId: number }) | null = null;
  /** The Autocannon Sentry that will not stop turning, if any. */
  dodge: DodgeRun | null = null;
  lastDodge: (DodgeResult & { requestId: number }) | null = null;
  bell: BellRun | null = null;
  lastBell: (BellResult & { requestId: number }) | null = null;
  pump: PumpRun | null = null;
  lastPump: (PumpResult & { requestId: number }) | null = null;
  lastCram: (CramResult & { requestId: number }) | null = null;
  /** A launcher in its simulator, learning what to lock onto, if any. */
  seek: SeekRun | null = null;
  lastSeek: (SeekResult & { requestId: number }) | null = null;
  /** The spears on their way through Stinky, if any. */
  spear: SpearRun | null = null;
  lastSpear: (SpearResult & { requestId: number }) | null = null;
  /** The belt of a grenade launcher or a Maxigun running past, if any. */
  feed: FeedRun | null = null;
  /** A rifle on the long range, if any. */
  zero: ZeroRun | null = null;
  lastZero: (ZeroResult & { requestId: number }) | null = null;
  /** The light of a Laser Cannon on the bench, if any. */
  prism: PrismRun | null = null;
  lastPrism: (PrismResult & { requestId: number }) | null = null;
  lastFeed: (FeedResult & { requestId: number }) | null = null;
  /** The belts of a machine gun being folded into cans, if any. */
  stow: StowRun | null = null;
  lastStow: (StowResult & { requestId: number }) | null = null;
  /** The voting cards being cut up, if any. */
  confetti: ConfettiRun | null = null;
  lastConfetti: (ConfettiResult & { requestId: number }) | null = null;
  /** The hunt for the smoke, if any. */
  stash: StashRun | null = null;
  lastStash: (StashResult & { requestId: number }) | null = null;
  /** Eagle-1 with nothing to drop, if she is up there. She does not have to come home for more of it, so she is not in EAGLES. */
  flyby: FlybyRun | null = null;
  lastFlyby: (FlybyResult & { requestId: number }) | null = null;
  /** The Hellbomb that is getting its heart, if any, and which ship this is by now: a wrong move there costs the whole ship. */
  core: CoreRun | null = null;
  lastCore: (CoreResult & { requestId: number }) | null = null;
  ships = 1;
  /** The Pelican on its way to pick the squad up, if any. */
  frank: FrankRun | null = null;
  lastFlight: FlightResult | null = null;
  /** The way down with twelve troopers on board. Missions don't have it yet: Scott tries it first. */
  ferry: FerryRun | null = null;
  lastFerry: FerryResult | null = null;
  /** The squad on its way back up to the hangar, if they are. */
  lift: LiftRun | null = null;
  /** What all of this is for. */
  mission: Mission;
  /** When they had done what they came for. */
  private goalAt = -Infinity;
  /** What the Eagle has dropped since she was last loaded. She asks for that when somebody calls for a rearm. */
  spent: AmmoId[] = [];
  private breakPractice = false;
  /** The pod that has just landed. */
  landed: Drop | null = null;
  /** Off where there is nothing to show them on. */
  miniGames = true;
  /** The screen is wider than it is tall, so mini-games lay their map out that way. */
  wide = false;
  /** Seconds until the computer works again after a wrong pick. */
  errorLeft = 0;
  activeId = 0;
  /** Seconds that nobody has called for since the last delivery, or null while somebody is waiting for an answer. */
  rest: number | null = null;
  /** Whether there are such breathers. The page switches them on. */
  breathers = false;
  /** Asked while nobody calls: `away` is not in your seat yet, so it does not count, and `busy` is not ready for the next call. */
  seat: () => 'away' | 'busy' | 'ready' = () => 'ready';
  seconds = 0;
  lastPick: Pick | null = null;
  /** The one stratagem that is played here, when it comes from the Codes screen. */
  practised: string | null = null;
  /** What the last call earned. It is settled once its mini-game is over. */
  lastPay: Pay | null = null;
  stats = { calls: 0, correct: 0, streak: 0, totalSeconds: 0, typos: 0, earned: 0 };
  /** Goes up whenever something the screen shows has changed. */
  version = 0;
  onEvent: (e: GameEvent) => void = () => {};

  private rng: Rng;
  private bag: string[] = [];
  private round: number; // how many times the bag was filled, from a random start
  private dealt = false; // one round for each mission, and after that whatever is left
  private rearms = true; // whether an Eagle may come home to be loaded in this round
  private nextId = 1;
  private carry = 0;
  private runFor = 0;
  /** The pick that the mini-game being played belongs to. */
  private unpaid: Answer | null = null;
  private waiting: Omit<Drop, 'launchedAt' | 'landsAt'> | null = null;

  constructor(public difficulty: DifficultyId, readonly seed: number, orders?: Orders) {
    this.bag = [...orders?.fresh ?? []];
    this.rng = new Rng(seed);
    this.round = seed % 97;
    const own = new Rng(seed ^ 0x60a1); // so the calls stay the same, whatever the mission is
    this.mission = new Mission(orders ?? { goal: GOAL_IDS[own.int(GOAL_IDS.length)], squad: draw(() => own.next()) }, seed);
    for (let i = 0; i < SHARED.calls; i++) this.requests.push(this.spawn());
    this.activeId = this.requests[0].id;
    this.missing();
  }

  get active(): Request {
    return this.requests.find((r) => r.id === this.activeId)!;
  }

  /** What to keep of this shift. Just after a pick that is the next call, so whatever cannot come back is not asked for again. */
  keep(): KeptShift { const { diver, stratagemId } = this.active; return { level: this.difficulty, stats: { ...this.stats }, mission: this.mission.keep(), spent: [...this.spent], call: { diver, stratagemId } }; }

  /** The shift goes on where it was kept, with the same diver still waiting. */
  static resume(kept: KeptShift, seed: number): Game {
    const game = new Game(kept.level, seed, kept.mission);
    Object.assign(game.stats, kept.stats);
    if (kept.mission) game.mission = Mission.resume(kept.mission, seed);
    game.spent = [...kept.spent ?? []];
    const { mission } = game, again = !!mission.kit && mission.asked.includes(kept.call.stratagemId); // that one was a replacement which they do not need any more
    mission.catchUp();
    if (mission.kit) game.bag.splice(game.rng.int(game.bag.length + 1), 0, game.active.stratagemId); // it was dealt a call that nobody made, so that one goes back in
    if (again) { game.requests = []; game.requests.push(game.spawn()); game.activeId = game.requests[0].id; game.missing(); return game; }
    game.active.stratagemId = kept.call.stratagemId;
    game.missing();
    const who = FAVORITES[kept.call.stratagemId] ?? kept.call.diver;
    if (game.mission.squad.includes(who)) game.active.diver = who; // from before there were missions, it can be someone who did not go
    return game;
  }

  /** The mini-game that is on, or the flight down or home. This is the one list of them: the screens and the checks in tests/ ask here. While there is one, the console waits. */
  get job() { return this.run ?? this.load ?? this.cart ?? this.drill ?? this.rearm ?? this.wire ?? this.mines ?? this.clone ?? this.pack ?? this.pedal ?? this.stink ?? this.race ?? this.confetti ?? this.stash ?? this.flyby ?? this.core ?? this.fluid ?? this.spin ?? this.fold ?? this.fling ?? this.sheet ?? this.cram ?? this.sew ?? this.spear ?? this.pump ?? this.cigar ?? this.bell ?? this.tray ?? this.glow ?? this.jet ?? this.latch ?? this.hush ?? this.curl ?? this.parry ?? this.wash ?? this.dodge ?? this.feed ?? this.seek ?? this.zero ?? this.prism ?? this.stow ?? this.frank ?? this.ferry ?? this.lift; }
  get away(): boolean { return !!this.job; }

  /** They want to go home: their code, and then the call to Frank. */
  pickup: Pickup | null = null;

  /** They have done what they came for, and nobody asks for anything any more: first the last pod lands, then they send their code, and then Frank goes. */
  get homeward(): boolean { return this.mission.reached; }
  /** They are back, and the next mission waits for you. */
  get debrief(): boolean { return this.mission.home; }

  /** Their mission is done and the last pod is down. */
  private get timeToGo(): boolean {
    return this.homeward && !this.mission.flown && !this.drops.length && this.seconds >= this.goalAt + MISSION.beat;
  }

  /** Feed real elapsed time; the game itself only ever moves in fixed ticks. */
  advance(elapsed: number): void {
    this.carry += Math.min(elapsed, 0.25);
    while (this.carry >= SHARED.tickSeconds) {
      this.carry -= SHARED.tickSeconds;
      this.seconds += SHARED.tickSeconds;
      if (this.run) this.stepRun(this.run);
      else if (this.load) this.stepLoad(this.load);
      else if (this.cart) this.stepLoad(this.cart);
      else if (this.drill) this.stepDrill(this.drill);
      else if (this.rearm) this.stepRearm(this.rearm);
      else if (this.wire) this.stepWire(this.wire);
      else if (this.mines) this.stepMines(this.mines);
      else if (this.clone) this.stepClone(this.clone);
      else if (this.pack) this.stepPack(this.pack);
      else if (this.pedal) this.stepPedal(this.pedal);
      else if (this.stink) this.stepStink(this.stink);
      else if (this.race) this.stepRace(this.race);
      else if (this.confetti) this.stepConfetti(this.confetti);
      else if (this.stash) this.stepStash(this.stash);
      else if (this.flyby) this.stepFlyby(this.flyby);
      else if (this.core) this.stepCore(this.core);
      else if (this.fluid) this.stepFluid(this.fluid);
      else if (this.spin) this.stepSpin(this.spin);
      else if (this.fold) this.stepFold(this.fold);
      else if (this.fling) this.stepFling(this.fling);
      else if (this.sheet) this.stepCatch(this.sheet);
      else if (this.cram) this.stepCram(this.cram);
      else if (this.sew) this.stepSew(this.sew);
      else if (this.spear) this.stepSpear(this.spear);
      else if (this.pump) this.stepPump(this.pump);
      else if (this.cigar) this.stepCigar(this.cigar);
      else if (this.bell) this.stepBell(this.bell);
      else if (this.tray) this.stepTray(this.tray);
      else if (this.glow) this.stepGlow(this.glow);
      else if (this.jet) this.stepJet(this.jet);
      else if (this.latch) this.stepLatch(this.latch);
      else if (this.hush) this.stepHush(this.hush);
      else if (this.curl) this.stepCurl(this.curl);
      else if (this.parry) this.stepParry(this.parry);
      else if (this.wash) this.stepWash(this.wash);
      else if (this.dodge) this.stepDodge(this.dodge);
      else if (this.feed) this.stepFeed(this.feed);
      else if (this.seek) this.stepSeek(this.seek);
      else if (this.zero) this.stepZero(this.zero);
      else if (this.prism) this.stepPrism(this.prism);
      else if (this.stow) this.stepStow(this.stow);
      else if (this.frank) this.stepFrank(this.frank);
      else if (this.ferry) this.stepFerry(this.ferry);
      else if (this.lift) this.stepLift(this.lift);
      else if (this.mission.flown && !this.mission.home) this.raise(); // also when the page started over in between
      else if (this.pickup) this.stepPickup(this.pickup);
      else if (this.timeToGo) this.askForPickup(false);
      else if (this.rest !== null) this.breathe(this.rest);
      else {
        this.active.workSeconds += SHARED.tickSeconds;
        if (this.errorLeft > 0 && (this.errorLeft -= SHARED.tickSeconds) <= 0) { this.errorLeft = 0; this.changed('computer-back'); }
      }
      const down = this.drops.find((d) => d.landsAt <= this.seconds);
      if (down) {
        this.landed = down;
        this.drops = this.drops.filter((d) => d !== down);
        this.changed('landed');
      }
    }
  }

  /** One tick of the breather after a delivery. */
  private breathe(rest: number): void {
    const at = this.seat();
    if (at === 'away') return;
    this.rest = rest + SHARED.tickSeconds;
    if (this.rest < SHARED.breatherSeconds || at === 'busy') return;
    this.rest = null;
    this.changed('next-call');
  }

  arrow(dir: Arrow): void {
    if (this.pickup) { const e = this.pickup.press(dir); return e ? this.changed(e) : undefined; }
    const r = this.active;
    if (r.decodedId || this.away || this.homeward || this.rest !== null) return;
    if (this.errorLeft) return this.changed('dead-key');
    const code = byId.get(r.stratagemId)!.code;
    if (code[r.entered.length] !== dir) {
      r.entered = [];
      this.stats.typos++;
      return this.changed('wrong-arrow');
    }
    r.entered = [...r.entered, dir];
    if (r.entered.length < code.length) return this.changed('arrow');
    r.decodedId = decode(r.entered)!.id;
    this.changed('decoded');
  }

  work(requestId: number): void {
    if (this.away || this.homeward || this.pickup || requestId === this.activeId || !this.requests.some((r) => r.id === requestId)) return;
    if (this.errorLeft) return this.changed('dead-key');
    this.activeId = requestId;
    this.changed('switch');
  }

  /** Lock in a rack tile, with or without entering the code. A wrong one sends nothing. */
  lock(stratagemId: string): void {
    if (this.away || this.homeward || this.pickup || this.rest !== null) return;
    const r = this.active;
    const last = this.lastPick;
    if (last?.pickedId === stratagemId && this.seconds - last.at < SHARED.doubleTapSeconds) return;
    if (this.errorLeft) return this.changed('dead-key');
    const correct = stratagemId === r.stratagemId;
    this.lastPick = {
      requestId: r.id, diver: r.diver, askedId: r.stratagemId, pickedId: stratagemId,
      correct, seconds: r.workSeconds, at: this.seconds,
    };
    this.stats.calls++;
    if (!correct) { // nothing goes down: the computer has to start again, and the diver is still waiting for the same thing
      this.errorLeft = SHARED.errorSeconds;
      this.stats.streak = 0;
      this.mission.wrong++;
      return this.changed('locked-wrong');
    }
    this.stats.totalSeconds += r.workSeconds;
    this.stats.correct++;
    this.stats.streak++;
    const sent = byId.get(stratagemId)!;
    if (sent.pod) this.waiting = { requestId: r.id, stratagemId, beam: sent.beam, x: r.x, missing: [], grudges: [], weak: false, gaps: 0, fresh: null, packing: null, shield: null, dud: false, dog: null, fluid: null, gun: null, wall: null, belt: null, scope: null, light: null, stow: null, seeker: null, spears: null };
    const bomb = EAGLES[stratagemId];
    if (this.miniGames && bomb) this.spent = [...this.spent.filter((b) => b !== bomb), bomb];
    this.mission.asked.push(stratagemId);
    ground(this.mission.squad);
    if (this.miniGames && Game.playable(sent)) Game.MINIGAMES[sent.minigame](this, r.diver, r.id, stratagemId);
    else this.launch();
    this.requests = [...this.requests.filter((q) => q !== r), this.spawn()];
    this.activeId = this.requests[0].id;
    if (this.breathers) this.rest = 0;
    this.changed('locked-right');
    this.unpaid = { requestId: r.id, seconds: r.workSeconds, streak: this.stats.streak };
    if (!this.away) this.settle(null);
  }

  /** Play the mini-game of one stratagem on its own, outside a call. What it readies goes nowhere. */
  practice(stratagemId: string): void {
    this.practised = stratagemId;
    ground(this.mission.squad);
    Game.MINIGAMES[byId.get(stratagemId)!.minigame](this, FAVORITES[stratagemId] ?? this.active.diver, 0, stratagemId);
    this.changed('switch');
  }

  /** An Eagle comes home, and has to be loaded again. On its own it does not matter what she had. */
  private startRearm(requestId: number): void {
    this.lastRearm = null;
    this.runFor = requestId;
    const spent = requestId ? this.spent : [];
    if (requestId) this.spent = [];
    this.rearm = new RearmRun(this.difficulty, this.rng.int(2 ** 31), this.wide, spent);
  }

  private stepRearm(rearm: RearmRun): void {
    for (const e of rearm.step()) this.changed(e);
    if (!rearm.over) return;
    this.lastRearm = { ...rearm.result, requestId: this.runFor };
    this.rearm = null;
    this.changed('run-done');
    this.settle(this.lastRearm.score);
  }

  private startWire(diver: string, requestId: number): void {
    this.lastWire = null;
    this.runFor = requestId;
    this.wire = new WireRun(this.difficulty, this.rng.int(2 ** 31), diver, this.wide);
  }

  private stepWire(wire: WireRun): void {
    for (const e of wire.step()) this.changed(e);
    if (!wire.over) return;
    this.lastWire = { ...wire.result, requestId: this.runFor };
    if (this.waiting) this.waiting.weak = this.lastWire.wired < this.lastWire.total;
    this.wire = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastWire.score);
  }

  /** The squad wants to go home. */
  private askForPickup(practice: boolean, ferry = false): void {
    this.pickup = new Pickup(this.difficulty, this.rng, this.rng.shuffle([...this.mission.squad])[0], practice, ferry);
  }

  /** From the Codes screen: the code, the call and the flight. */
  practicePickup(ferry = false): void { this.askForPickup(true, ferry); this.changed('switch'); }

  /** The code is in, and you pick up the phone. */
  callFrank(): void { const e = this.pickup?.call(); if (e) this.changed(e); }

  private stepPickup(pickup: Pickup): void {
    for (const e of pickup.step(SHARED.tickSeconds)) this.changed(e);
    if (!pickup.over) return;
    this.pickup = null;
    if (this.miniGames) return pickup.ferry ? this.loadUp(pickup.practice, pickup.diver) : this.sendFrank(pickup.practice, pickup.diver);
    this.mission.flown = true; // nothing to see here, so they are just back
    this.home();
    this.changed('lift-home');
  }

  /** Fly a Pelican down to nobody. Frank likes these best. */
  practiceFrank(): void {
    this.sendFrank(true);
  }

  /** Fly a Pelican down to a squad that has had enough. */
  private sendFrank(practice: boolean, diver = this.active.diver): void {
    this.lastFlight = null;
    this.breakPractice = practice;
    ground(this.mission.squad);
    this.frank = new FrankRun(this.difficulty, this.rng.int(2 ** 31), diver, this.wide);
    this.changed('switch');
  }

  /** No Pelican leaves the general's hangar empty. */
  private loadUp(practice: boolean, diver: string): void {
    this.lastFerry = null;
    this.breakPractice = practice;
    ground(this.mission.squad);
    this.ferry = new FerryRun(this.difficulty, this.rng.int(2 ** 31), diver);
    this.changed('switch');
  }
  /** The same without the code and the call. */
  practiceFerry(): void { this.loadUp(true, this.active.diver); }

  private stepFerry(ferry: FerryRun): void {
    for (const e of ferry.step()) this.changed(e);
    if (!ferry.over) return;
    this.lastFerry = ferry.result;
    this.ferry = null;
    if (!this.breakPractice) this.mission.flown = true;
    this.changed('run-done');
    this.settle(this.lastFerry.score, this.breakPractice);
  }

  private stepFrank(frank: FrankRun): void {
    for (const e of frank.step()) this.changed(e);
    if (!frank.over) return;
    this.lastFlight = frank.result;
    this.frank = null;
    if (!this.breakPractice) this.mission.flown = true;
    this.changed('run-done');
    this.settle(this.lastFlight.score, this.breakPractice);
  }

  /** The Pelican is in the hangar, and the lift brings the four of them up to you. */
  private raise(practice = false): void {
    this.breakPractice = practice;
    this.lift = new LiftRun(this.difficulty, this.rng.int(2 ** 31), this.mission);
    this.carry = 0; // a slow phone does not start in the middle
    this.changed('switch');
  }

  /** Meet a squad that has been through a bit of everything: one of them is new. */
  practiceLift(): void {
    const [one, other] = this.rng.shuffle([...this.mission.squad]);
    this.mission.deeds = [{ diver: other, sent: 'airstrike', score: 0.6, down: one }];
    this.raise(true);
  }

  private stepLift(lift: LiftRun): void {
    for (const e of lift.step()) this.changed(e);
    if (!lift.over) return;
    this.lift = null;
    if (!this.breakPractice) this.home();
    this.changed('run-done'); // nothing to grade: they came to thank you
  }

  private home(): void { this.stats.earned += this.mission.finish(); }

  /** On to the next one, with everything you have earned so far. */
  deploy(orders: Orders, pace = this.difficulty): void {
    this.difficulty = pace;
    this.mission = new Mission(orders, this.rng.int(2 ** 31));
    this.goalAt = -Infinity;
    this.dealt = false;
    this.pickup = this.rest = null;
    this.lastPick = this.lastPay = null;
    this.bag = orders.kit ? [...orders.fresh ?? []] : [...this.requests.map((r) => r.stratagemId), ...this.bag]; // they never got to ask for it
    this.requests = [];
    for (let i = 0; i < SHARED.calls; i++) this.requests = [...this.requests, this.spawn()];
    this.activeId = this.requests[0].id;
    this.missing();
    this.changed('switch');
  }

  private startDrill(diver: string, requestId: number): void {
    this.lastDrill = null;
    this.runFor = requestId;
    this.drill = new DrillRun(this.difficulty, this.rng.int(2 ** 31), diver, this.wide);
  }

  private stepDrill(drill: DrillRun): void {
    for (const e of drill.step()) this.changed(e);
    if (!drill.over) return;
    this.lastDrill = { ...drill.result, requestId: this.runFor };
    if (this.waiting) this.waiting.grudges = this.lastDrill.grudges;
    this.drill = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastDrill.score);
  }

  private startMines(what: MineKind, diver: string, requestId: number): void {
    this.lastMines = null;
    this.runFor = requestId;
    this.mines = new MinesRun(this.difficulty, this.rng.int(2 ** 31), diver, this.wide, what);
  }

  private stepMines(mines: MinesRun): void {
    for (const e of mines.step()) this.changed(e);
    if (!mines.over) return;
    this.lastMines = { ...mines.result, requestId: this.runFor };
    if (this.waiting) this.waiting.gaps = this.lastMines.total - this.lastMines.placed;
    this.mines = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastMines.score);
  }

  private startClone(diver: string, requestId: number): void {
    this.lastClone = null;
    this.runFor = requestId;
    const seed = this.rng.int(2 ** 31);
    this.clone = new CloneRun(this.difficulty, seed, diver, this.wide);
    const { down, squad } = this.mission, others = squad.filter((d) => d !== diver);
    this.clone.fallen = down && down !== diver ? down : others[seed % others.length]; // nobody is missing? Then one of them gets a spare
    this.clone.copy = this.copies[this.clone.fallen] ?? 0;
  }

  private stepClone(clone: CloneRun): void {
    for (const e of clone.step()) this.changed(e);
    if (!clone.over) return;
    this.lastClone = { ...clone.result, requestId: this.runFor };
    const { fallen, mind } = this.lastClone;
    this.copies = { ...this.copies, [fallen]: clone.copy + 1 };
    if (this.waiting) this.waiting.fresh = { name: fallen, mind };
    this.clone = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastClone.score);
  }

  private startPack(diver: string, requestId: number): void {
    this.lastPack = null;
    this.runFor = requestId;
    this.pack = new PackRun(this.difficulty, this.rng.int(2 ** 31), diver, this.wide, this.unpaid ? this.mission.level : undefined); // a practice has no level
  }

  private stepPack(pack: PackRun): void {
    for (const e of pack.step()) this.changed(e);
    if (!pack.over) return;
    this.lastPack = { ...pack.result, requestId: this.runFor };
    if (this.waiting) this.waiting.packing = this.lastPack;
    this.pack = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastPack.score);
  }

  private startPedal(diver: string, requestId: number): void {
    this.lastPedal = null;
    this.runFor = requestId;
    this.pedal = new PedalRun(this.difficulty, this.rng.int(2 ** 31), diver, this.wide);
  }

  private stepPedal(pedal: PedalRun): void {
    for (const e of pedal.step()) this.changed(e);
    if (!pedal.over) return;
    this.lastPedal = { ...pedal.result, requestId: this.runFor };
    if (this.waiting) this.waiting.shield = this.lastPedal;
    this.pedal = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastPedal.score);
  }

  private startStink(diver: string, requestId: number, into: StinkInto = 'shell'): void {
    this.lastStink = null;
    this.runFor = requestId;
    this.stink = new StinkRun(this.difficulty, this.rng.int(2 ** 31), diver, into);
  }

  private stepStink(stink: StinkRun): void {
    for (const e of stink.step()) this.changed(e);
    if (!stink.over) return;
    this.lastStink = { ...stink.result, requestId: this.runFor };
    if (this.waiting) this.waiting.gas = this.lastStink;
    this.stink = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastStink.score);
  }

  private startRace(dog: DogId, diver: string, requestId: number): void {
    this.lastRace = null;
    this.runFor = requestId;
    this.race = new RaceRun(this.difficulty, this.rng.int(2 ** 31), diver, this.wide, dog);
  }

  private stepRace(race: RaceRun): void {
    for (const e of race.step()) this.changed(e);
    if (!race.over) return;
    this.lastRace = { ...race.result, requestId: this.runFor };
    if (this.waiting) this.waiting.dog = this.lastRace;
    this.race = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastRace.score);
  }

  private startFluid(diver: string, requestId: number): void {
    this.lastFluid = null;
    this.runFor = requestId;
    this.fluid = new FluidRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepFluid(fluid: FluidRun): void {
    for (const e of fluid.step()) this.changed(e);
    if (!fluid.over) return;
    this.lastFluid = { ...fluid.result, requestId: this.runFor };
    if (this.waiting) this.waiting.fluid = this.lastFluid;
    this.fluid = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastFluid.score);
  }

  private startSpin(diver: string, requestId: number): void {
    this.lastSpin = null;
    this.runFor = requestId;
    this.spin = new SpinRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepSpin(spin: SpinRun): void {
    for (const e of spin.step()) this.changed(e);
    if (!spin.over) return;
    this.lastSpin = { ...spin.result, requestId: this.runFor };
    if (this.waiting) this.waiting.gun = this.lastSpin;
    this.spin = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastSpin.score);
  }

  private startFold(diver: string, requestId: number): void {
    this.lastFold = null;
    this.runFor = requestId;
    this.fold = new FoldRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepFold(fold: FoldRun): void {
    for (const e of fold.step()) this.changed(e);
    if (!fold.over) return;
    this.lastFold = { ...fold.result, requestId: this.runFor };
    if (this.waiting) this.waiting.wall = this.lastFold;
    this.fold = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastFold.score);
  }

  private startFling(diver: string, requestId: number): void {
    this.lastFling = null;
    this.runFor = requestId;
    this.fling = new FlingRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepFling(fling: FlingRun): void {
    for (const e of fling.step()) this.changed(e);
    if (!fling.over) return;
    this.lastFling = { ...fling.result, requestId: this.runFor };
    if (this.waiting) this.waiting.gun = this.lastFling;
    this.fling = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastFling.score);
  }

  private startCatch(what: MortarKind, diver: string, requestId: number): void {
    this.lastSheet = null;
    this.runFor = requestId;
    this.sheet = new CatchRun(this.difficulty, this.rng.int(2 ** 31), diver, what);
  }

  private stepCatch(sheet: CatchRun): void {
    for (const e of sheet.step()) this.changed(e);
    if (!sheet.over) return;
    this.lastSheet = { ...sheet.result, requestId: this.runFor };
    this.sheet = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastSheet.score);
  }

  private startCram(diver: string, requestId: number): void {
    this.lastCram = null;
    this.runFor = requestId;
    this.cram = new CramRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepCram(cram: CramRun): void {
    for (const e of cram.step()) this.changed(e);
    if (!cram.over) return;
    this.lastCram = { ...cram.result, requestId: this.runFor };
    this.cram = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastCram.score);
  }

  private chalked = { hand: -1, side: 0 };
  private startSew(diver: string, requestId: number): void {
    this.lastSew = null;
    this.runFor = requestId;
    do this.sew = new SewRun(this.difficulty, this.rng.int(2 ** 31), diver); while (this.sew.hand === this.chalked.hand || this.sew.opens === this.chalked.side); // the first line never looks like the one in the game before
    this.chalked = { hand: this.sew.hand, side: this.sew.opens };
  }

  private stepSew(sew: SewRun): void {
    for (const e of sew.step()) this.changed(e);
    if (!sew.over) return;
    this.lastSew = { ...sew.result, requestId: this.runFor };
    this.sew = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastSew.score);
  }

  private startSpear(diver: string, requestId: number): void {
    this.lastSpear = null;
    this.runFor = requestId;
    this.spear = new SpearRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepSpear(spear: SpearRun): void {
    for (const e of spear.step()) this.changed(e);
    if (!spear.over) return;
    this.lastSpear = { ...spear.result, requestId: this.runFor };
    if (this.waiting) this.waiting.spears = this.lastSpear;
    this.spear = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastSpear.score);
  }

  private startPump(diver: string, requestId: number): void {
    this.lastPump = null;
    this.runFor = requestId;
    const seed = this.rng.int(2 ** 31); this.pump = new PumpRun(this.difficulty, seed, diver, (told < 0 ? seed : told + 1) % TALES.length);
  }

  private stepPump(pump: PumpRun): void {
    for (const e of pump.step()) this.changed(e);
    told = pump.tale;
    if (!pump.over) return;
    this.lastPump = { ...pump.result, requestId: this.runFor };
    this.pump = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastPump.score);
  }

  private startCigar(diver: string, requestId: number): void {
    this.lastCigar = null;
    this.runFor = requestId;
    const seed = this.rng.int(2 ** 31); this.cigar = new CigarRun(this.difficulty, seed, diver, (told < 0 ? seed : told + 1) % TALES.length);
  }

  private stepCigar(cigar: CigarRun): void {
    for (const e of cigar.step()) this.changed(e);
    told = cigar.tale;
    if (!cigar.over) return;
    this.lastCigar = { ...cigar.result, requestId: this.runFor };
    this.cigar = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastCigar.score);
  }
  private startParry(shield: ShieldKind, diver: string, requestId: number): void {
    this.lastParry = null;
    this.runFor = requestId;
    this.parry = new ParryRun(this.difficulty, this.rng.int(2 ** 31), diver, shield);
  }

  private stepParry(parry: ParryRun): void {
    for (const e of parry.step()) this.changed(e);
    if (!parry.over) return;
    this.lastParry = { ...parry.result, requestId: this.runFor };
    if (this.waiting) this.waiting.parry = this.lastParry;
    this.parry = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastParry.score);
  }


  private startWash(diver: string, requestId: number): void {
    this.lastWash = null;
    this.runFor = requestId;
    this.wash = new WashRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }
  private stepWash(wash: WashRun): void {
    for (const e of wash.step()) this.changed(e);
    if (!wash.over) return;
    this.lastWash = { ...wash.result, requestId: this.runFor };
    if (this.waiting) this.waiting.wash = this.lastWash;
    this.wash = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastWash.score);
  }

  private startDodge(diver: string, requestId: number): void {
    this.lastDodge = null;
    this.runFor = requestId;
    this.dodge = new DodgeRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepDodge(dodge: DodgeRun): void {
    for (const e of dodge.step()) this.changed(e);
    if (!dodge.over) return;
    this.lastDodge = { ...dodge.result, requestId: this.runFor };
    this.dodge = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastDodge.score);
  }

  private startBell(diver: string, requestId: number): void {
    this.lastBell = null;
    this.runFor = requestId;
    this.bell = new BellRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepBell(bell: BellRun): void {
    for (const e of bell.step()) this.changed(e);
    if (!bell.over) return;
    this.lastBell = { ...bell.result, requestId: this.runFor };
    this.bell = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastBell.score);
  }

  private startTray(diver: string, requestId: number): void {
    this.lastTray = null;
    this.runFor = requestId;
    this.tray = new TrayRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepTray(tray: TrayRun): void {
    for (const e of tray.step()) this.changed(e);
    if (!tray.over) return;
    this.lastTray = { ...tray.result, requestId: this.runFor };
    if (this.waiting) this.waiting.trays = this.lastTray;
    this.tray = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastTray.score);
  }

  private startJet(diver: string, requestId: number): void {
    this.lastJet = null;
    this.runFor = requestId;
    this.jet = new JetRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepJet(jet: JetRun): void {
    for (const e of jet.step()) this.changed(e);
    if (!jet.over) return;
    this.lastJet = { ...jet.result, requestId: this.runFor };
    if (this.waiting) this.waiting.jet = this.lastJet;
    this.jet = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastJet.score);
  }

  private startGlow(diver: string, requestId: number): void {
    this.lastGlow = null;
    this.runFor = requestId;
    this.glow = new GlowRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepGlow(glow: GlowRun): void {
    for (const e of glow.step()) this.changed(e);
    if (!glow.over) return;
    this.lastGlow = { ...glow.result, requestId: this.runFor };
    if (this.waiting) this.waiting.glow = this.lastGlow;
    this.glow = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastGlow.score);
  }

  private startCurl(diver: string, requestId: number): void {
    this.lastCurl = null;
    this.runFor = requestId;
    this.curl = new CurlRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepCurl(curl: CurlRun): void {
    for (const e of curl.step()) this.changed(e);
    if (!curl.over) return;
    this.lastCurl = { ...curl.result, requestId: this.runFor };
    if (this.waiting) this.waiting.curl = this.lastCurl;
    this.curl = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastCurl.score);
  }

  private startLatch(diver: string, requestId: number): void {
    this.lastLatch = null;
    this.runFor = requestId;
    this.latch = new LatchRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepLatch(latch: LatchRun): void {
    for (const e of latch.step()) this.changed(e);
    if (!latch.over) return;
    this.lastLatch = { ...latch.result, requestId: this.runFor };
    if (this.waiting) this.waiting.latch = this.lastLatch;
    this.latch = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastLatch.score);
  }

  private startHush(diver: string, requestId: number): void {
    this.lastHush = null;
    this.runFor = requestId;
    this.hush = new HushRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepHush(hush: HushRun): void {
    for (const e of hush.step()) this.changed(e);
    if (!hush.over) return;
    this.lastHush = { ...hush.result, requestId: this.runFor };
    if (this.waiting) this.waiting.hush = this.lastHush;
    this.hush = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastHush.score);
  }

  private startFeed(belt: BeltKind, diver: string, requestId: number): void {
    this.lastFeed = null;
    this.runFor = requestId;
    this.feed = new FeedRun(this.difficulty, this.rng.int(2 ** 31), diver, belt);
  }

  private stepFeed(feed: FeedRun): void {
    for (const e of feed.step()) this.changed(e);
    if (!feed.over) return;
    this.lastFeed = { ...feed.result, requestId: this.runFor };
    if (this.waiting) this.waiting.belt = this.lastFeed;
    this.feed = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastFeed.score);
  }

  private startZero(rifle: RifleKind, diver: string, requestId: number): void {
    this.lastZero = null;
    this.runFor = requestId;
    this.zero = new ZeroRun(this.difficulty, this.rng.int(2 ** 31), diver, rifle);
  }

  private stepZero(zero: ZeroRun): void {
    for (const e of zero.step()) this.changed(e);
    if (!zero.over) return;
    this.lastZero = { ...zero.result, requestId: this.runFor };
    if (this.waiting) this.waiting.scope = this.lastZero;
    this.zero = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastZero.score);
  }

  private startPrism(what: PrismGun, diver: string, requestId: number): void {
    this.lastPrism = null;
    this.runFor = requestId;
    this.prism = new PrismRun(this.difficulty, this.rng.int(2 ** 31), diver, what);
  }

  private stepPrism(prism: PrismRun): void {
    for (const e of prism.step()) this.changed(e);
    if (!prism.over) return;
    this.lastPrism = { ...prism.result, requestId: this.runFor };
    if (this.waiting) this.waiting.light = this.lastPrism;
    this.prism = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastPrism.score);
  }

  private startStow(gun: StowGun, diver: string, requestId: number): void {
    this.lastStow = null;
    this.runFor = requestId;
    this.stow = new StowRun(this.difficulty, this.rng.int(2 ** 31), diver, gun);
  }

  private stepStow(stow: StowRun): void {
    for (const e of stow.step()) this.changed(e);
    if (!stow.over) return;
    this.lastStow = { ...stow.result, requestId: this.runFor };
    if (this.waiting) this.waiting.stow = this.lastStow;
    this.stow = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastStow.score);
  }

  private startSeek(seeker: SeekerKind, diver: string, requestId: number): void {
    this.lastSeek = null;
    this.runFor = requestId;
    this.seek = new SeekRun(this.difficulty, this.rng.int(2 ** 31), diver, seeker);
  }

  private stepSeek(seek: SeekRun): void {
    for (const e of seek.step()) this.changed(e);
    if (!seek.over) return;
    this.lastSeek = { ...seek.result, requestId: this.runFor };
    if (this.waiting) this.waiting.seeker = this.lastSeek;
    this.seek = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastSeek.score);
  }

  private startConfetti(diver: string, requestId: number): void {
    this.lastConfetti = null;
    this.runFor = requestId;
    this.confetti = new ConfettiRun(this.difficulty, this.rng.int(2 ** 31), diver, this.wide);
  }

  private stepConfetti(confetti: ConfettiRun): void {
    for (const e of confetti.step()) this.changed(e);
    if (!confetti.over) return;
    this.lastConfetti = { ...confetti.result, requestId: this.runFor };
    this.confetti = null;
    this.changed('run-done');
    this.settle(this.lastConfetti.score);
  }

  private startFlyby(diver: string, requestId: number): void {
    this.lastFlyby = null;
    this.runFor = requestId;
    this.flyby = new FlybyRun(this.difficulty, this.rng.int(2 ** 31), diver, this.wide);
  }

  private stepFlyby(flyby: FlybyRun): void {
    for (const e of flyby.step()) this.changed(e);
    if (!flyby.over) return;
    this.lastFlyby = { ...flyby.result, requestId: this.runFor };
    this.flyby = null;
    this.changed('run-done');
    this.settle(this.lastFlyby.score);
  }

  private startCore(diver: string, requestId: number): void {
    this.lastCore = null;
    this.runFor = requestId;
    this.core = new CoreRun(this.difficulty, this.rng.int(2 ** 31), diver);
  }

  private stepCore(core: CoreRun): void {
    for (const e of core.step()) { if (e === 'ship-new') this.ships++; this.changed(e); }
    if (!core.over) return;
    this.lastCore = { ...core.result, requestId: this.runFor };
    if (core.end === 'boom') { this.waiting = null; this.drops = []; } // it never left, and neither did anything else
    else if (this.waiting) this.waiting.dud = core.end === 'dud';
    this.core = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastCore.score);
  }

  private startStash(diver: string, requestId: number): void {
    this.lastStash = null;
    this.runFor = requestId;
    this.stash = new StashRun(this.difficulty, this.rng.int(2 ** 31), diver, this.wide);
  }

  private stepStash(stash: StashRun): void {
    for (const e of stash.step()) this.changed(e);
    if (!stash.over) return;
    this.lastStash = { ...stash.result, requestId: this.runFor };
    this.stash = null; // no pod: a shell has no need of one
    this.changed('run-done');
    this.settle(this.lastStash.score);
  }

  private startLoad(cargo: CargoId, diver: string, requestId: number): void {
    this.lastLoad = null;
    this.runFor = requestId;
    const seed = this.rng.int(2 ** 31);
    if (cargo === 'supplypack') this.cart = new CartRun(this.difficulty, seed, diver, this.wide); // backpacks come from storage
    else if (cargo === 'portablehellbomb') this.cart = new HaulRun(this.difficulty, seed, diver, this.wide);
    else this.load = new LoadRun(this.difficulty, seed, diver, this.wide, cargo);
  }

  /** Lets go of the pod that was called for. */
  private launch(): void {
    const { waiting } = this;
    if (!waiting) return;
    this.waiting = null;
    const fall = byId.get(waiting.stratagemId)!.fallTime;
    this.drops = [...this.drops, { ...waiting, launchedAt: this.seconds, landsAt: this.seconds + (this.breathers ? Math.min(fall, SHARED.hurrySeconds) : fall) }];
  }

  private stepLoad(load: LoadRun | CartRun): void {
    for (const e of load.step()) { if (e === 'ship-new') this.ships++; this.changed(e); }
    if (!load.over) return;
    this.lastLoad = { ...load.result, requestId: this.runFor };
    if (this.lastLoad.haul?.end === 'boom') { this.waiting = null; this.drops = []; } // the whole ship went, and everything on it
    else if (this.lastLoad.haul?.end === 'sky') this.waiting = null; // it never came down
    else if (this.waiting) { this.waiting.missing = this.lastLoad.missing; this.waiting.beeping = this.lastLoad.haul?.armed; }
    this.load = this.cart = null;
    this.launch();
    this.changed('run-done');
    this.settle(this.lastLoad.score);
  }

  private start(strike: StrikeKind, diver: string, requestId: number): void {
    this.lastRun = null;
    this.runFor = requestId;
    this.run = new STRIKES[strike](this.difficulty, this.rng.int(2 ** 31), diver, this.wide);
  }

  private stepRun(run: Strike): void {
    for (const e of run.step()) this.changed(e);
    if (!run.over) return;
    this.lastRun = { ...run.result, requestId: this.runFor };
    this.run = null;
    this.changed('run-done');
    this.settle(this.lastRun.score);
  }

  /**
   * Pays for the call. Every mini-game ends with this, right after 'run-done',
   * and hands in how well it went: 0 to 1, where 1 is as good as anyone could do.
   */
  private settle(score: number | null, practice = !this.unpaid): void {
    const run = this.unpaid && this.lastRun?.requestId === this.unpaid.requestId ? this.lastRun : null, burned = run?.burned ?? [];
    const pay = this.lastPay = payFor(this.difficulty, this.unpaid, score, practice, burned.filter((d) => !run!.byBots?.includes(d)).length);
    const earned = pay.lines.reduce((sum, l) => sum + Math.max(0, l.amount), 0);
    const call = this.unpaid && this.lastPick!, { mission } = this;
    this.unpaid = null;
    this.stats.earned += earned;
    if (!practice) { mission.earned += earned; mission.killed += pay.killed; }
    if (call) {
      const { diver, pickedId } = call;
      mission.report({ diver, sent: pickedId, score }, burned);
      if (mission.reached) { this.goalAt = this.seconds; this.rest = null; }
      else this.missing();
    }
    this.changed(pay.killed ? 'fined' : pay.total ? 'paid' : 'unpaid');
    if (call && mission.reached) this.changed('goal');
  }

  /** If it is the turn of a Reinforce, then somebody has to be missing. If that is who you just hit, somebody else calls. */
  private missing(): void {
    const { active, mission } = this, { squad, move } = mission;
    if (active.stratagemId !== 'reinforce') return;
    if (active.diver === (mission.down ?? move.spare)) { const others = squad.filter((d) => d !== active.diver); active.diver = others[this.rng.int(others.length)]; }
    mission.lose(active.diver);
  }

  private changed(e: GameEvent): void {
    this.version++;
    this.onEvent(e);
  }

  /** A shuffled round of what they can ask for: one of each fleet, and less of what is too light for these bots. */
  private deal(all: readonly string[]): string[] {
    const { level } = this.mission, waiting = new Set(this.requests.map((r) => r.stratagemId)), some = all.filter((id) => id !== 'rearm' || this.rearms);
    let light = 0; const right = some.filter((id) => match(id, level) > 0.5 || light++ % 3 === this.round % 3), has = right.length > some.length / 3 ? right : some; // they know what is too light, and ask for a third of it, if they have a choice
    const fleets = FLEETS.map((f) => f.filter((id) => has.includes(id)));
    const ids = this.rng.shuffle(has.filter((id) => fleets.every((f) => !f.includes(id) || f[this.round % f.length] === id)));
    this.round++;
    return [...ids.filter((id) => !waiting.has(id)), ...ids.filter((id) => waiting.has(id))];
  }

  /**
   * What they ask for next. Nothing comes twice in a mission while the ship has something that they have not asked for yet.
   * With a small rack that cannot be helped, and then it is what they asked for longest ago.
   */
  private nextCall(): string {
    const { kit, loan, level, squad } = this.mission, fan = (id: string) => !FAVORITES[id] || squad.includes(FAVORITES[id]); // without the one who loves it nobody asks for it
    const asked = kit ? [...this.mission.asked, ...this.requests.map((r) => r.stratagemId)] : [];
    if (loan && !asked.includes(loan) && (asked.length || !this.bag.length)) { this.bag = this.bag.filter((id) => id !== loan); return loan; } // early, so that you see it on every mission, but after the first thing that you bought
    const all = STRATAGEMS.map((s) => s.id).filter((id) => !kit || (kit.includes(id) && (id !== loan || !asked.includes(id)))).filter(fan); // with a kit nobody goes missing just because it is the turn of that tile, and what is lent comes once
    const isNew = (id: string) => fan(id) && !asked.includes(id) && (id !== 'reinforce' || !!this.mission.asked.length || !!this.requests.length); // they have just landed, all four of them, so that one is never the very first
    if (!this.bag.some(isNew) && !(kit && this.dealt)) { this.dealt = true; this.rearms = this.round % REARM_SKIPS > 0; this.bag = this.deal(all); }
    // Almo drives a tank and Ballgame68 has the gun, so it stays in the hangar until both of them are down there, if there is anything else.
    const first = (list: string[]) => list.find((id) => (MAKES[id as keyof typeof MAKES]?.crew ?? []).every((d) => squad.includes(d))) ?? list[0], some = all.filter((id) => id !== 'rearm' || this.rearms), rest = some.some(isNew) ? some : all; // an Eagle that would stay out this time still beats asking for the same thing twice
    const id = first(this.bag.filter(isNew))
      ?? first(this.rng.shuffle(rest.filter(isNew)).sort((a, b) => match(b, level) - match(a, level))) // held back so far, because it is light or there is another one like it
      ?? first(rest.sort((a, b) => asked.lastIndexOf(a) - asked.lastIndexOf(b)));
    const at = this.bag.indexOf(id);
    if (at >= 0) this.bag.splice(at, 1);
    return id;
  }

  private spawn(): Request {
    const taken = new Set(this.requests.map((r) => r.diver));
    const stratagemId = this.nextCall(), free = this.mission.squad.filter((d) => !taken.has(d) && d !== this.mission.down);
    const crew = stratagemId in MAKES ? MAKES[stratagemId as keyof typeof MAKES].crew : undefined, keen = free.filter((d) => crew?.includes(d)); // a tank is for the two who love them
    const divers = keen.length ? keen : free, any = divers[this.rng.int(divers.length)];
    const diver = FAVORITES[stratagemId] ?? any; // if that one is down, this call is for after the replacement
    // Keep beams apart so they stay readable.
    let x = 0.5;
    for (let i = 0; i < 12; i++) {
      x = 0.12 + this.rng.next() * 0.76;
      if ([...this.requests, ...this.drops].every((r) => Math.abs(r.x - x) > 0.18)) break;
    }
    return {
      id: this.nextId++, stratagemId, diver,
      x, entered: [], decodedId: null, workSeconds: 0,
    };
  }
}
