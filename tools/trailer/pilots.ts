// Draws chosen moments of a laser run the same way every time, so a change can be compared shot for shot.
// Used by tests/look.mjs on the development server. Not part of the game.
import type { Strike } from '../../src/game/game';
import { LaserRun } from '../../src/game/laser';
import { PrecisionRun } from '../../src/game/precision';
import { RailRun } from '../../src/game/rail';
import { CartRun } from '../../src/game/cart';
import { LoadRun } from '../../src/game/load';
import { COMES, fromPlane, RearmRun } from '../../src/game/rearm';
import { DrillRun } from '../../src/game/drill';
import { MinesRun } from '../../src/game/mines';
import { CloneRun, isGood, MEMORIES } from '../../src/game/clone';
import { PackRun } from '../../src/game/pack';
import { Packer } from '../../tests/packer';
import { PedalRun } from '../../src/game/pedal';
import { Rider } from '../../tests/rider';
import { ConfettiRun } from '../../src/game/confetti';
import { Clerk } from '../../tests/clerk';
import { StinkRun } from '../../src/game/stink';
import { Nose } from '../../tests/nose';
import { StashRun } from '../../src/game/stash';
import { Finder } from '../../tests/finder';
import { CoreRun } from '../../src/game/core';
import { Tongs } from '../../tests/tongs';
import { FlybyRun, type Figure } from '../../src/game/flyby';
import { Ace } from '../../tests/ace';
import { FluidRun } from '../../src/game/fluid';
import { FeedRun } from '../../src/game/feed';
import { Feeder } from '../../tests/feeder';
import { Carrier } from '../../tests/carrier';
import { FlingRun } from '../../src/game/fling';
import { Flinger } from '../../tests/flinger';
import { CatchRun } from '../../src/game/catch';
import { CramRun } from '../../src/game/cram';
import { LiftRun } from '../../src/game/lift';
import type { Docking } from '../../src/scene/docking';
import { Catcher } from '../../tests/catcher';
import { Crammer } from '../../tests/crammer';
import { FoldRun } from '../../src/game/fold';
import { Folder } from '../../tests/folder';
import { SpinRun } from '../../src/game/spin';
import { Pusher } from '../../tests/pusher';
import { RaceRun } from '../../src/game/race';
import { Flyer } from '../../tests/flyer';
import { ClusterRun } from '../../src/game/cluster';
import { GasRun } from '../../src/game/gas';
import { RocketRun } from '../../src/game/rockets';
import { StrafeRun } from '../../src/game/strafe';
import { SmokeRun } from '../../src/game/smoke';
import { EagleRun } from '../../src/game/eagle';
import { EmsRun } from '../../src/game/ems';
import { HeavyRun } from '../../src/game/heavy';
import { GatlingRun } from '../../src/game/gatling';
import { RhythmRun } from '../../src/game/rhythm';
import { NapalmRun } from '../../src/game/napalm';
import { LightSalvoRun, SalvoRun } from '../../src/game/salvo';
import { coldest } from '../../tests/pilot';
import type { StrikeKind } from '../../src/game/skirmish';
import { HORNS } from '../../src/game/horns';
import { BastionRun, BreakthroughRun, MaelstromRun, EmancipatorRun, FrvRun, IncineratorRun, LumbererRun, MechRun, PelicanRun, SupplyFrvRun } from '../../src/game/pelican';
import { gunner, deliver, pilot } from '../../tests/pilot';
import { tuneIn } from '../../tests/tuner';
import { CARGO, DOGS, MINE_PODS, type CargoId, type DogId, type DifficultyId, type MineKind, type MortarKind } from '../../src/game/config';
import { launchOrder, squadPods } from '../../src/game/squad';
import { Stage } from '../../src/scene/stage';
import { FrankRun } from '../../src/game/frank';
import { WireRun } from '../../src/game/wire';
import { drive, mind } from '../../tests/drive';
import { Hand } from '../../tests/wire';

interface Shot { w: number; h: number; ratio: number; strike: StrikeKind | CargoId | 'cart' | 'drill' | 'rearm' | 'wire' | MineKind | 'clone' | 'pack' | 'pedal' | 'stink' | 'stash' | 'flyby' | 'core' | 'fluid' | 'feed' | 'maxigun' | 'spin' | 'fold' | 'fling' | 'cram' | MortarKind | DogId | 'confetti' | 'frank' | 'lift' | 'dock' | 'drop' | 'bridge' | 'squad'; level: DifficultyId; seed: number; steer: 'auto' | 'none' | 'rough'; times: number[]; /** When the shell of confetti goes, in parts of the green. */ at?: number; /** Eagle-1 does nothing else. */ only?: Figure; after?: boolean; light?: boolean; leave?: boolean }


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
  const run = new CloneRun(s.level, s.seed, 'Axeboy', land, 47);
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
/** Wheels the cart to the pod and answers its boxes, one and a half seconds each. Rough hands bump into everything. */
function wheel(run: CartRun, rough: boolean): void {
  if (!rough) drive(run); else run.steer(1.3 * Math.sin(run.time * 2.6));
  if (run.question && run.time > run.askedAt + 1.5) run.answer(true);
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
  if (run instanceof PelicanRun) { deliver(run); if (!run.make.walks && run.releasedAt !== null) run.horn ??= { is: HORNS[(window as any).HORN ?? 4], at: run.time + 0.3 }; return; }
  if (run instanceof EmsRun) { tuneIn(run); return; }
  const { laser: l } = run;
  const next = run.bots.filter((b) => b.diedAt === null && run.divers.every((d) => d.burnedAt !== null || Math.hypot(b.x - d.x, b.y - d.y) > run.radius + 1.5))
    .sort((a, b) => Math.hypot(a.x - l.x, a.y - l.y) - Math.hypot(b.x - l.x, b.y - l.y))[0];
  if (next) run.aimAt(next.x, next.y);
}

/** Four of them on their way up, picked by the seed. The last one had to be replaced. */
function squadHome(s: Shot): LiftRun {
  const all = ['Axeboy', 'Almo', 'UncleBob', 'Ballgame68', 'Firo-Argent', 'Fibi'], squad = [0, 1, 2, 3].map((i) => all[(s.seed + i) % 6]);
  return new LiftRun(s.level, s.seed, { squad, deeds: [{ diver: squad[3], sent: 'ems', score: 0.9, down: squad[3], why: 'hit' }] });
}


/** Puts somebody at the controls of the mini-game that is on, as the pictures of tests/look.mjs do. */
export function takeOver(game: any, how: Shot['steer'], o: { at?: number; only?: Figure; slow?: number } = {}): any {
  mood = how;
  const run: any = game.run ?? game.load ?? game.cart ?? game.drill ?? game.rearm ?? game.wire ?? game.mines ?? game.clone ?? game.pack ?? game.pedal ?? game.stink ?? game.race ?? game.confetti ?? game.stash ?? game.flyby ?? game.core ?? game.fluid ?? game.spin ?? game.fold ?? game.fling ?? game.sheet ?? game.cram ?? game.feed ?? game.frank ?? game.lift;
  if (!run || run.taken) return run ?? null;
  run.taken = true;
  if (how === 'none') return run;
  const rough = how === 'rough';
  const p: { step(): void } = run instanceof PackRun ? new Packer(run, 0.15, rough ? () => 0.97 : undefined) : run instanceof RaceRun ? new Flyer(run, rough ? 0.3 : 0.12, rough ? 0.7 : 0.12)
    : run instanceof ConfettiRun ? new Clerk(run, 0.45, o.at ?? 0.5) : run instanceof StashRun ? new Finder(run, rough) : run instanceof CoreRun ? (rough ? { step: () => run.drag(0.01, 0.06) } : new Tongs(run))
    : run instanceof FlybyRun ? new Ace(run, rough ? 1.8 : 0.3, o.only) : run instanceof FluidRun ? new Carrier(run, ...(rough ? [3.4, 40, 9, 9] as const : [] as const)) : run instanceof SpinRun ? new Pusher(run, rough ? 0.1 : 0.35, !rough)
    : run instanceof FoldRun ? (rough ? new Folder(run, 1.45, 0.7) : new Folder(run, 0.7, 0.75)) : run instanceof CatchRun ? new Catcher(run, ...(rough ? [0.75, 0.6] as const : [0.25, 0.25] as const)) : run instanceof CramRun ? new Crammer(run, ...(rough ? [2, 3, 0.1] as const : [] as const))
    : run instanceof FeedRun ? new Feeder(run, ...(rough ? [0.5, 0.12, 4] as const : [0.3, 0, 2] as const)) : run instanceof FlingRun ? new Flinger(run, rough ? 2.6 : 0.4) : run instanceof PedalRun ? new Rider(run, rough ? 1.7 : 0.55)
    : run instanceof StinkRun ? new Nose(run, ...(rough ? [0.7, 2, 0.5] as const : [0.3, 5, 0.12] as const)) : run instanceof WireRun ? (rough ? { step: () => blunder(run) } : new Hand(run, 5.5, 0.6)) : run instanceof LiftRun ? { step: () => { if (run.ready && run.time > (o.at ?? 9.4)) run.salute(); } }
    : run instanceof CloneRun ? { step: () => remember(run, rough) } : run instanceof CartRun ? { step: () => wheel(run, rough) } : run instanceof FrankRun ? { step: () => mind(run) } : run instanceof MinesRun ? { step: () => fill(run, rough) } : run instanceof RearmRun ? { step: () => stock(run) }
    : run instanceof DrillRun ? { step: () => teach(run) } : run instanceof LoadRun ? { step: () => pack(run) } : { step: () => steer(run) };
  const step = run.step.bind(run);
  run.step = () => { p.step(); const e = step(); if (Array.isArray(e)) for (const q of e) (window as any).SEEN?.push([+run.time.toFixed(2), typeof q === 'string' ? q : JSON.stringify(q)]); return e; };
  return run;
}
