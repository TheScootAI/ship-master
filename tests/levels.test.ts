import { describe, expect, it } from 'vitest';
import { CartRun } from '../src/game/cart';
import { HaulRun } from '../src/game/haul';
import { ConfettiRun } from '../src/game/confetti';
import * as config from '../src/game/config';
import { DrillRun, type Target } from '../src/game/drill';
import { ClusterRun } from '../src/game/cluster';
import { EagleRun } from '../src/game/eagle';
import { EmsRun } from '../src/game/ems';
import { Game } from '../src/game/game';
import { GasRun } from '../src/game/gas';
import { RocketRun } from '../src/game/rockets';
import { HeavyRun } from '../src/game/heavy';
import { LaserRun } from '../src/game/laser';
import { LoadRun } from '../src/game/load';
import { MinesRun } from '../src/game/mines';
import { PedalRun } from '../src/game/pedal';
import { BreakthroughRun, EmancipatorRun, FrvRun, IncineratorRun, LumbererRun, MechRun, SupplyFrvRun } from '../src/game/pelican';
import { PrecisionRun } from '../src/game/precision';
import { StinkRun } from '../src/game/stink';
import { RaceRun } from '../src/game/race';
import { RailRun } from '../src/game/rail';
import { COMES, fromPlane, RearmRun } from '../src/game/rearm';
import { NapalmRun } from '../src/game/napalm';
import { LightSalvoRun, SalvoRun } from '../src/game/salvo';
import { FluidRun } from '../src/game/fluid';
import { SpinRun } from '../src/game/spin';
import { FoldRun } from '../src/game/fold';
import { FlingRun } from '../src/game/fling';
import { CatchRun } from '../src/game/catch';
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
import { DodgeRun } from '../src/game/dodge';
import { Dodger } from './dodger';
import { Ringer } from './ringer';
import { CigarRun } from '../src/game/cigar';
import { PumpRun } from '../src/game/pump';
import { Lighter } from './lighter';
import { Pumper } from './pumper';
import { CramRun } from '../src/game/cram';
import { SewRun } from '../src/game/sew';
import { SpearRun } from '../src/game/spear';
import { FeedRun } from '../src/game/feed';
import { SeekRun } from '../src/game/seek';
import { ZeroRun } from '../src/game/zero';
import { Zeroer } from './zeroer';
import { PrismRun } from '../src/game/prism';
import { Aligner } from './aligner';
import { Pusher } from './pusher';
import { Folder } from './folder';
import { Flinger } from './flinger';
import { Catcher } from './catcher';
import { Crammer } from './crammer';
import { Sewer } from './sewer';
import { Dipper } from './dipper';
import { Feeder } from './feeder';
import { Seeker } from './seeker';
import { StowRun } from '../src/game/stow';
import { Stower } from './stower';
import { FlybyRun } from '../src/game/flyby';
import { SmokeRun } from '../src/game/smoke';
import { StrafeRun } from '../src/game/strafe';
import { WireRun } from '../src/game/wire';
import { Ace } from './ace';
import { Carrier } from './carrier';
import { Clerk } from './clerk';
import { drive } from './drive';
import { Flyer } from './flyer';
import { coldest, deliver, gunner, pilot, shellAt } from './pilot';
import { Nose } from './nose';
import { Rider } from './rider';
import { StashRun } from '../src/game/stash';
import { Finder } from './finder';
import { CoreRun } from '../src/game/core';
import { Tongs } from './tongs';
import { tuneIn } from './tuner';
import { Hand } from './wire';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const { WASH, FLIGHT, PACK, PEDAL, EMS, LASER, SALVO, SALVO120, NAPALM, EAGLE, CLUSTER, SMOKE, GAS, ROCKETS, STRAFE, HEAVY, PELICAN, PRECISION, LOAD, LAUNCHERS, CART, HAUL, REARM, WIRE, MINES, TANK_MINES, RAIL_SECONDS, CLONE, RACE, CONFETTI, STINK, STASH, FLYBY, CORE, FLUID, SPIN, FOLD, FLING, CATCH, CRAM, SEW, SPEAR, PUMP, CIGAR, BELL, TRAY, GLOW, HUSH, JET, LATCH, CURL, PARRY, FEED, SEEK } = config;

interface Playable { time: number; step(): string[]; readonly over: boolean; readonly result: { score: number } }
const run = (r: Playable, seconds: number, hand: () => void = () => {}) => { const seen: string[] = []; for (let i = 0; i < seconds * 60 && !r.over; i++) { hand(); seen.push(...r.step()); } return seen; };
/** The closest bot that no diver stands next to. */
const clearOf = (r: LaserRun, room: number) => r.bots.filter((b) => b.diedAt === null && r.divers.every((d) => d.burnedAt !== null || Math.hypot(b.x - d.x, b.y - d.y) > r.radius + room))
  .sort((a, b) => Math.hypot(a.x - r.aim.x, a.y - r.aim.y) - Math.hypot(b.x - r.aim.x, b.y - r.aim.y))[0];

describe('the three levels', () => {
  it.each(LEVELS)('%s: one call at a time', (level) => {
    const g = new Game(level, 4);
    g.miniGames = false;
    for (let i = 0; i < 30; i++) { expect(g.requests).toHaveLength(1); g.lock(g.active.stratagemId); g.advance(0.25); g.advance(0.25); }
  });
  it.each(Object.entries({ WASH, LASER, SALVO, SALVO120, NAPALM, EAGLE, CLUSTER, SMOKE, GAS, ROCKETS, STRAFE, HEAVY, PELICAN, PRECISION, LOAD, LAUNCHERS, CART, HAUL, REARM, WIRE, MINES, TANK_MINES, FLIGHT, PACK, CLONE, PEDAL, EMS, RACE, CONFETTI, STINK, STASH, FLYBY, CORE, FLUID, SPIN, FOLD, FLING, CATCH, CRAM, SEW, SPEAR, PUMP, CIGAR, BELL, TRAY, GLOW, HUSH, JET, LATCH, CURL, PARRY, FEED, LOCK_ON: SEEK.spear, WASP: SEEK.wasp }))('%s: no limit on Recruit, and less time on Veteran than on Standard', (_, rules) => {
    expect(rules.recruit.seconds).toBe(Infinity);
    expect(rules.standard.seconds).toBeLessThan(60);
    expect(rules.veteran.seconds).toBeLessThan(rules.standard.seconds);
  });
  it('the railcannon too, with what Scott chose in the middle', () => expect(RAIL_SECONDS).toEqual({ recruit: Infinity, standard: 0.75, veteran: 0.6 }));
});

/** One hand for each mini-game that would otherwise run out of time. */
const GAMES: Record<string, (seed: number) => [Playable, () => void]> = {
  laser: (seed) => { const r = new LaserRun('recruit', seed, 'Almo'); return [r, () => { const b = clearOf(r, 1.5); if (b) r.aimAt(b.x, b.y); }]; },
  salvo: (seed) => { const r = new SalvoRun('recruit', seed, 'Almo'); return [r, () => { const b = r.loaded === 1 && shellAt(r); if (b) { r.aimAt(b.x, b.y); r.fire(); } }]; },
  salvo120: (seed) => { const r = new LightSalvoRun('recruit', seed, 'Almo'); return [r, () => { const b = r.loaded === 1 && shellAt(r); if (b) { r.aimAt(b.x, b.y); r.fire(); } }]; },
  napalm: (seed) => { const r = new NapalmRun('recruit', seed, 'Almo'); return [r, () => { if (r.loaded < 1 || r.shells.length) return; const p = coldest(r); r.aimAt(p.x, p.y); r.fire(); }]; },
  rail: (seed) => { const r = new RailRun('recruit', seed, 'Almo'); return [r, () => { r.aimAt(r.largest.x, r.largest.y); r.fire(); }]; },
  precision: (seed) => { const r = new PrecisionRun('recruit', seed, 'Almo'); return [r, () => { if (r.on) r.fire(); }]; },
  eagle: (seed) => { const r = new EagleRun('recruit', seed, 'Almo'); return [r, () => { r.stick = Math.max(-1, Math.min(1, r.bearing * 2.5)); if (r.miss < 3) r.drop(); }]; },
  cluster: (seed) => { const r = new ClusterRun('recruit', seed, 'Almo'); return [r, pilot(r)]; },
  smoke: (seed) => { const r = new SmokeRun('recruit', seed, 'Almo'); return [r, pilot(r)]; },
  gas: (seed) => { const r = new GasRun('recruit', seed, 'Almo'); return [r, pilot(r)]; },
  rockets: (seed) => { const r = new RocketRun('recruit', seed, 'Almo'); return [r, pilot(r)]; },
  strafe: (seed) => { const r = new StrafeRun('recruit', seed, 'Almo'); return [r, gunner(r)]; },
  heavy: (seed) => { const r = new HeavyRun('recruit', seed, 'Almo'); return [r, () => { r.stick = Math.max(-1, Math.min(1, r.bearing * 2.5)); if (!r.release) { if (r.miss < 3) r.press(); } else { r.pull(); r.punch(); } }]; },
  ems: (seed) => { const r = new EmsRun('recruit', seed, 'Almo'); return [r, () => tuneIn(r)]; },
  mech: (seed) => { const r = new MechRun('recruit', seed, 'Almo'); return [r, () => deliver(r)]; },
  ...Object.fromEntries([EmancipatorRun, LumbererRun, BreakthroughRun, SupplyFrvRun, IncineratorRun].map((Run) => [Run.name, (seed: number): [Playable, () => void] => { const r = new Run('recruit', seed, 'Almo'); return [r, () => deliver(r)]; }])),
  frv: (seed) => { const r = new FrvRun('recruit', seed, 'Almo'); return [r, () => deliver(r)]; },
  drill: (seed) => { const r = new DrillRun('recruit', seed, 'Almo'); return [r, () => { const t = r.up.find((q) => !q.diver); if (t) r.shoot(t); }]; },
  mines: (seed) => { const r = new MinesRun('recruit', seed, 'Almo'); return [r, () => { const [h] = r.reachable; if (h) r.place(h); }]; },
  wire: (seed) => { const r = new WireRun('recruit', seed, 'Almo'); let hand: Hand | null = null; return [r, () => (hand ??= new Hand(r, 5, 0.5)).step()]; },
  flyby: (seed) => { const r = new FlybyRun('recruit', seed, 'Almo'), ace = new Ace(r); return [r, () => ace.step()]; },
  core: (seed) => { const r = new CoreRun('recruit', seed, 'Almo'), hand = new Tongs(r); return [r, () => hand.step()]; },
  fluid: (seed) => { const r = new FluidRun('recruit', seed, 'Almo'), carrier = new Carrier(r); return [r, () => carrier.step()]; },
  confetti: (seed) => { const r = new ConfettiRun('recruit', seed, 'Almo'), clerk = new Clerk(r); return [r, () => clerk.step()]; },
  stash: (seed) => { const r = new StashRun('recruit', seed, 'Almo'), finder = new Finder(r); return [r, () => finder.step()]; },
  spin: (seed) => { const r = new SpinRun('recruit', seed, 'Almo'), bot = new Pusher(r); return [r, () => bot.step()]; },
  fold: (seed) => { const r = new FoldRun('recruit', seed, 'Almo'), bot = new Folder(r); return [r, () => bot.step()]; },
  fling: (seed) => { const r = new FlingRun('recruit', seed, 'Almo'), bot = new Flinger(r); return [r, () => bot.step()]; },
  catch: (seed) => { const r = new CatchRun('recruit', seed, 'Almo'), bot = new Catcher(r); return [r, () => bot.step()]; },
  sew: (seed) => { const r = new SewRun('recruit', seed, 'Almo'), bot = new Sewer(r); return [r, () => bot.step()]; },
  spear: (seed) => { const r = new SpearRun('recruit', seed, 'Almo'), bot = new Dipper(r); return [r, () => bot.step()]; },
  hush: (seed) => { const r = new HushRun('recruit', seed, 'Almo'), bot = new Breather(r); return [r, () => bot.step()]; },
  latch: (seed) => { const r = new LatchRun('recruit', seed, 'Almo'), bot = new Puller(r); return [r, () => bot.step()]; },
  curl: (seed) => { const r = new CurlRun('recruit', seed, 'Almo'), bot = new Lifter(r); return [r, () => bot.step()]; },
  glow: (seed) => { const r = new GlowRun('recruit', seed, 'Almo'), bot = new Holder(r); return [r, () => bot.step()]; },
  jet: (seed) => { const r = new JetRun('recruit', seed, 'Almo'), bot = new TestPilot(r); return [r, () => bot.step()]; },
  tray: (seed) => { const r = new TrayRun('recruit', seed, 'Almo'), bot = new Loader(r); return [r, () => bot.step()]; },
  parry: (seed) => { const r = new ParryRun('recruit', seed, 'Almo', seed % 2 ? 'ballistic' : 'directional'), bot = new Turner(r); return [r, () => bot.step()]; },
  wash: (seed) => { const r = new WashRun('recruit', seed, 'Almo'), bot = new Washer(r); return [r, () => bot.step()]; },
  dodge: (seed) => { const r = new DodgeRun('recruit', seed, 'Almo'), bot = new Dodger(r); return [r, () => bot.step()]; },
  bell: (seed) => { const r = new BellRun('recruit', seed, 'Almo'), bot = new Ringer(r); return [r, () => bot.step()]; },
  cigar: (seed) => { const r = new CigarRun('recruit', seed, 'Almo'), bot = new Lighter(r); return [r, () => bot.step()]; },
  pump: (seed) => { const r = new PumpRun('recruit', seed, 'Almo'), bot = new Pumper(r); return [r, () => bot.step()]; },
  cram: (seed) => { const r = new CramRun('recruit', seed, 'Almo'), bot = new Crammer(r); return [r, () => bot.step()]; },
  feed: (seed) => { const r = new FeedRun('recruit', seed, 'Almo'), bot = new Feeder(r); return [r, () => bot.step()]; },
  ...Object.fromEntries((['spear', 'wasp'] as const).map((kind) => [kind, (seed: number): [Playable, () => void] => { const r = new SeekRun('recruit', seed, 'Almo', kind), bot = new Seeker(r); return [r, () => bot.step()]; }])),
  zero: (seed) => { const r = new ZeroRun('recruit', seed, 'Almo'), bot = new Zeroer(r); return [r, () => bot.step()]; },
  prism: (seed) => { const r = new PrismRun('recruit', seed, 'Almo'), bot = new Aligner(r); return [r, () => bot.step()]; },
  crank: (seed) => { const r = new ZeroRun('recruit', seed, 'Almo', 'apex'), bot = new Zeroer(r); return [r, () => bot.step()]; },
  bullets: (seed) => { const r = new FeedRun('recruit', seed, 'Almo', 'maxigun'), bot = new Feeder(r); return [r, () => bot.step()]; },
  stow: (seed) => { const r = new StowRun('recruit', seed, 'Almo'), bot = new Stower(r); return [r, () => bot.step()]; },
  pedal: (seed) => { const r = new PedalRun('recruit', seed, 'Almo'), rider = new Rider(r); return [r, () => rider.step()]; },
  stink: (seed) => { const r = new StinkRun('recruit', seed, 'Almo'), nose = new Nose(r); return [r, () => nose.step()]; },
  canisters: (seed) => { const r = new StinkRun('recruit', seed, 'Almo', 'canisters'), nose = new Nose(r); return [r, () => nose.step()]; },
  machinegun: (seed) => { const r = new LoadRun('recruit', seed, 'Almo'); return [r, () => { const p = r.next; if (!p) return; const s = r.slots.find((q) => q.kind === p.kind && !q.part)!; if ((((s.turn - p.turn) % 4) + 4) % 4) r.turn(p); r.push = { x: Math.sign(Math.round((s.x - p.x) * 8)), y: Math.sign(Math.round((s.y - p.y) * 8)) }; }]; },
  rearm: (seed) => {
    const r = new RearmRun('recruit', seed);
    let last = r.hand;
    return [r, () => {
      if (!r.open) return;
      const { held } = r, spot = r.pylons.find((p) => !p.ammo)!;
      if (held && !r.wants(held.kind)) { if (Math.hypot(r.hand.x - held.x, r.hand.z - held.z) < 0.1 && r.hand !== last) r.release(); return; }
      if (held) return r.moveTo(fromPlane({ x: spot.x, y: spot.y, z: 0.75 }));
      const a = r.ammo.filter((q) => !q.pylon && r.wants(q.kind)).sort((p, q) => q.layer - p.layer)[0];
      if (a) r.grab({ from: { x: a.x, y: 20, z: a.z }, way: { x: 0, y: -1, z: 0 } });
      last = r.hand;
      if (r.held && r.held !== a) r.moveTo({ x: a.x > 0 ? -2.5 : 2.5, y: 1.5, z: a.z > 2.5 ? 0.5 : 4.5 }); // lay it aside
    }];
  },
};

describe('no time limits on Recruit', () => {
  it.each(Object.entries(GAMES))('%s: waits for as long as you like, and can still be finished well', (_, start) => {
    for (let seed = 1; seed <= 6; seed++) {
      const [idle, hand] = start(seed), waited = run(idle, 150);
      expect(idle.over).toBe(false);
      for (const e of ['last-seconds', 'wire-hurry', 'verdict', 'cargo-cut', 'hatch', 'drill-missed'] as const) expect(waited).not.toContain(e);
      run(idle, 120, hand);
      expect(idle.over, `seed ${seed} never ended`).toBe(true);
      expect(Number.isFinite(idle.result.score)).toBe(true);
    }
    let score = 0, longest = 0;
    for (let seed = 1; seed <= 12; seed++) { const [r, hand] = start(seed); run(r, 180, hand); expect(r.over, `seed ${seed} never ended`).toBe(true); score += r.result.score / 12; longest = Math.max(longest, r.time); }
    expect(score).toBeGreaterThan(0.7);
    expect(longest).toBeLessThan(120);
  });
  it('the cart rolls by itself, and its pod leaves by itself', () => {
    const r = new CartRun('recruit', 8, 'Almo');
    run(r, 100, () => { if (r.phase === 'roll') drive(r); });
    expect(r.over).toBe(true);
    expect(r.result).toMatchObject({ missing: [], late: false, score: 0.7 + 0.3 * config.UNTIMED });
  });
  it('a Portable Hellbomb waits too, also when it beeps', () => {
    const r = new HaulRun('recruit', 8, 'Almo');
    (r as unknown as { arm(): void }).arm();
    run(r, 200, () => { if (r.phase === 'roll') drive(r); });
    expect(r.phase).toBe('ask'); expect(r.armed).toBe(true);
    run(r, 30, () => r.answer(true));
    expect(r.over).toBe(true); expect(r.end).toBe('sent');
  });
  it('the race flies by itself, but nobody is ever too late for it', () => {
    for (let seed = 1; seed <= 12; seed++) for (const idle of [true, false]) {
      const r = new RaceRun('recruit', seed, 'Almo'), hand = new Flyer(r), seen = run(r, 200, () => { if (!idle) hand.step(); });
      expect(r.over).toBe(true);
      expect(r.result).toMatchObject({ late: false });
      for (const e of ['last-seconds', 'race-late']) expect(seen).not.toContain(e);
      if (!idle) expect(r.result.score).toBeGreaterThan(0.6);
    }
  });
  it('plates with bots wait to be shot, and plates with only divers go away by themselves', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = new DrillRun('recruit', seed, 'Almo'), stood: Target[] = [];
      run(r, 200, () => { const [t] = r.up.filter((q) => !q.diver); if (t && r.time > t.upAt + 5) { r.shoot(t); if (t.shotAt !== null) stood.push(t); } });
      expect(stood).toHaveLength(r.total);
      expect(r.over).toBe(true);
      expect(r.result).toMatchObject({ score: 1, grudges: [] });
    }
  });
  it.each([EagleRun, ClusterRun, SmokeRun, GasRun, RocketRun, StrafeRun].map((Run) => [Run.name, Run] as const))('Eagle-1 finds her own way back when nobody steers: %s', (_, Run) => { // one test each: together they took GitHub longer than a test may
    for (let seed = 1; seed <= 10; seed++) {
      const r = new Run('recruit', seed, 'Almo');
      let far = 0;
      run(r, 300, () => { far = Math.max(far, r.range); });
      expect(far).toBeLessThan(900);
      expect(r.release).toBeNull();
    }
  });
  it('the sight keeps coming back over the target', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const r = new PrecisionRun('recruit', seed, 'Almo');
      let last = 1.5, longest = 0;
      run(r, 180, () => { if (r.on) { longest = Math.max(longest, r.time - last); last = r.time; } });
      expect(r.shot).toBeNull();
      expect(longest).toBeLessThan(9);
    }
  });
  it('the bots cannot shoot the Pelican down, because that would be a time limit too', () => {
    const r = new MechRun('recruit', 2, 'Almo');
    run(r, 150, () => { deliver(r, false); r.lowering = false; });
    expect(r.hull).toBeGreaterThan(0);
    expect(r.cutAt).toBeNull();
  });
  it('the 380 has ten shells, for as long as you want to think about them', () => {
    const r = new SalvoRun('recruit', 3, 'Almo');
    run(r, 100, () => { if (r.time > 40) { r.aimAt(r.circle!.x, r.circle!.y); r.fire(); } });
    expect(r.landed).toHaveLength(10);
    expect(r.over).toBe(true);
  });
  it('a Reload says how long it took', () => {
    const [r, hand] = GAMES.rearm(3) as [RearmRun, () => void];
    run(r, 180, hand);
    expect(r.result.seconds).toBeCloseTo(r.doneAt - COMES);
  });
});
