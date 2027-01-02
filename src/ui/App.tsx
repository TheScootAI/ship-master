import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DIFFICULTIES, DOGS, SHARED, TOP_LEVEL, type DifficultyId } from '../game/config';
import { Game, type GameEvent, type KeptShift } from '../game/game';
import { CANS } from '../game/stow';
import { EagleRun } from '../game/eagle';
import { LaserRun } from '../game/laser';
import { PelicanRun } from '../game/pelican';
import { BeatRun } from '../game/beat';
import { GatlingRun } from '../game/gatling';
import { LANES, RhythmRun } from '../game/rhythm';
import { nearest } from '../game/skirmish';
import type { Pay } from '../game/pay';
import { byId, colorOf, type Arrow } from '../game/stratagems';
import { ArrowGlyph } from './ArrowGlyph';
import { Bridge, type Waiting } from './Bridge';
import { Codes, artOf, nameOf, playOne } from './Codes';
import { restocked, usedUp } from './rearm';
import type { Stage } from '../scene/stage';
import { iconFor } from './icons';
import { Pad } from './Pad';
import { PaySlip, Purse, SlipMark } from './PaySlip';
import { Rack, type RackHandle } from './Rack';
import { CartView } from './CartView';
import { DrillView } from './DrillView';
import { RearmView } from './RearmView';
import { FrankView } from './FrankView';
import { schooling } from './drill';
import { WireView } from './WireView';
import { charged } from './wire';
import { LoadView } from './LoadView';
import { MinesView } from './MinesView';
import { mining } from './mines';
import { CloneView } from './CloneView';
import { wokenAs } from './clone';
import { PackView } from './PackView';
import { packedUp } from './pack';
import { PedalView } from './PedalView';
import { StinkView } from './StinkView';
import { smelling } from './stink';
import { FluidView } from './FluidView';
import { warping } from './fluid';
import { SpinView } from './SpinView';
import { turning } from './spin';
import { fed } from './tray';
import { TrayView } from './TrayView';
import { held as contains } from './glow';
import { renamed } from './jet';
import { locked as latched } from './latch';
import { pacified } from './hush';
import { lifted } from './curl';
import { GlowView } from './GlowView';
import { JetView } from './JetView';
import { LatchView } from './LatchView';
import { HushView } from './HushView';
import { CurlView } from './CurlView';
import { FoldView } from './FoldView';
import { stowed } from './fold';
import { FlingView } from './FlingView';
import { sprung } from './fling';
import { CatchView } from './CatchView';
import { CramView } from './CramView';
import { crammed } from './cram';
import { SewView } from './SewView';
import { sewn } from './sew';
import { SpearView } from './SpearView';
import { gassed } from './spear';
import { CASE } from '../game/spear';
import { BellView } from './BellView';
import { ParryView } from './ParryView';
import { WashView } from './WashView';
import { rinsed } from './wash';
import { shielded } from './parry';
import { DodgeView } from './DodgeView';
import { CHARGES } from '../game/bell';
import { CigarView } from './CigarView';
import { PumpView } from './PumpView';
import { FerryView } from './FerryView';
import { mannered } from './cigar';
import { fueled } from './pump';
import { hammered } from './bell';
import { calmed } from './dodge';
import { caught } from './catch';
import { FeedView } from './FeedView';
import { SeekView } from './SeekView';
import { schooled } from './seek';
import { ZeroView } from './ZeroView';
import { PrismView } from './PrismView';
import { straightened } from './prism';
import { sighted } from './zero';
import { StowView } from './StowView';
import { belted } from './feed';
import { gunSent } from "./stow";
import { lasting } from './pedal';
import { RaceView } from './RaceView';
import { StashView } from './StashView';
import { sentAs } from './stash';
import { FILLINGS } from '../game/stash';
import { CoreView } from './CoreView';
import { sentWith } from './core';
import { FlybyView } from './FlybyView';
import { cheered, QUIET } from './flyby';
import { trainedAs } from './race';
import { HaulRun } from '../game/haul';
import { packing } from './loading';
import { Captions } from './Captions';
import { StrikeView } from './StrikeView';
import { report } from './strikes';
import { ConfettiView } from './ConfettiView';
import { partied } from './confetti';
import { DropView } from './DropView';
import { GOALS, GOAL_IDS, asLevel, type GoalId, type Orders } from '../game/mission';
import { LANDING, draw, land, muster } from '../game/squad';
import { SHOP, asOwned, forSale, kitOf, lentFor, loansUpTo, offer, paceOf } from '../game/shop';
import { Debrief } from './Debrief';
import { LevelPick } from './LevelPick';
import { Loan } from './Loan';
import { Lesson, learned, lessonOf, taughtBefore } from './Lesson';
import { Shop } from './Shop';
import { SpeedLog } from './SpeedLog';
import { speed } from '../speed';
import { LiftView } from './LiftView';
import { MissionBar } from './MissionBar';
import { Hotline, PickupCode, PickupTalk } from './PickupView';
import { FETCHED, ftl } from '../boot/ftl';
import { listenForTaps, play, playBought, playJump, playLaunch, playMarch, readyMarch, setMuted } from './sound';
import { fetchClips } from './clips';
import { loadNewest, newerNow, useNewer, versionName } from './version';
import { CAST } from './lines';
import { announce, begin as speak, comment, hush, teach } from './voice';

const FALLING = 4.4; // seconds for the pods of a later mission to go past the windows and land
const KEYBOARD: Record<string, Arrow> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right',
};

interface Saved { /** The pace of the mini-games on the Codes screen. Missions have their own. */ level: DifficultyId; mute: boolean; best: Partial<Record<DifficultyId, number>>; /** Requisition slips, earned and not spent. */ slips: number; /** How many there have been of each diver. */ copies: Record<string, number>; /** Which ship this is by now. */ ships: number; /** The level of the next mission, and the highest one that is open. */ mission: number; open: number; /** Bought with slips. */ owned: string[]; /** Of those, what nobody has asked for yet, so that they do first. */ unused: string[]; /** What was for sale the last time you looked. */ seen: string[]; /** How many of the first calls came with a lesson. */ taught: number; /** Missions that you finished. */ done: number; /** What the ship lent you and you played to the end. */ tried: string[]; /** Drawn for the next mission, 0 to 1: whether the ship lends you something, and what. */ luck: number }
const LUCK = Math.random(); // for a save that has none yet, the same however often it is read
function load(): Saved {
  const fresh: Saved = { level: 'standard', mute: false, best: {}, slips: 0, copies: {}, ships: 1, mission: 1, open: 1, owned: [], unused: [], seen: [], taught: 0, done: 0, tried: [], luck: LUCK };
  try {
    const kept = JSON.parse(localStorage.getItem('ship-master') ?? '{}'), s = { ...fresh, ...kept, taught: taughtBefore(kept) };
    const open = asLevel(s.open);
    return s.level in DIFFICULTIES && Number.isFinite(s.slips) ? { ...s, luck: Number.isFinite(s.luck) ? s.luck : LUCK, open, mission: Math.min(open, asLevel(s.mission)), owned: asOwned(s.owned), unused: asOwned(s.unused).filter((id) => asOwned(s.owned).includes(id)), seen: asOwned(s.seen), ...((done) => ({ done, tried: Array.isArray(kept.tried) ? asOwned(kept.tried) : loansUpTo(done) }))(Number.isInteger(kept.done) ? kept.done as number : open - 1) } : fresh; // before they were counted, every new level was at least one
  } catch { return fresh; }
}

/** The shift that was on, in case the page has to start over. Phones do that to a page that uses too much memory. */
const SHIFT = 'ship-master-shift', FRESH = 30 * 60_000; // after half an hour it is a new visit, with a new drop
function keepShift(g: Game): void {
  try { localStorage.setItem(SHIFT, JSON.stringify({ at: Date.now(), shift: g.keep() })); } catch { /* private mode */ }
}
/** The page is going to start over because you asked for it, so what was kept counts from now. */
function touchShift(): void {
  try { const kept = localStorage.getItem(SHIFT); if (kept) localStorage.setItem(SHIFT, JSON.stringify({ ...JSON.parse(kept), at: Date.now() })); } catch { /* private mode */ }
}
function lostShift(): Game | null {
  try {
    const { at, shift } = JSON.parse(localStorage.getItem(SHIFT) ?? '{}') as { at?: number; shift?: KeptShift };
    if (!shift || !(Date.now() - at! < FRESH) || !(shift.level in DIFFICULTIES) || !byId.has(shift.call.stratagemId) || !Number.isFinite(shift.stats.earned)) return null;
    const g = Game.resume(shift, Math.floor(Math.random() * 2 ** 32)), { goal, squad, level, kit } = g.mission;
    orders = { goal: goal.id, squad: [...squad], level, kit };
    land(squad); // the same four are still down there
    return g;
  } catch { return null; }
}

/** Everything there was is gone, but not how you like it: the sound and the pace of the Codes screen. The page starts again, so nothing in memory can stay behind either. */
function startOver({ mute, level }: Saved): void {
  try { localStorage.removeItem(SHIFT); localStorage.setItem('ship-master', JSON.stringify({ mute, level })); } catch { /* private mode: nothing was kept */ }
  location.reload();
}

/** A shift that has begun, so it is worth coming back to. */
const underway = (g: Game) => g.stats.calls > 0 || g.active.workSeconds > 0;
/** The next thing to do down there: never the same as the last time. */
const nextGoal = (last?: GoalId): GoalId => { const from = GOAL_IDS.filter((g) => g !== last); return from[Math.floor(Math.random() * from.length)]; };
/** What the four in the pods are going down for. */
/** What they can ask for from now on: first of all whatever you have just bought, and what the ship lends you. */
const outfitOf = (s: Saved): Pick<Orders, 'kit' | 'fresh' | 'loan'> => { const loan = lentFor(s); return { kit: kitOf(s.owned, s.mission, loan), fresh: s.unused, loan }; };
/** Whoever loves what they are going to ask for early has to be there, and with a small rack whoever loves anything in it. */
const crewFor = (names: readonly string[], s: Saved): string[] => muster(names, [lentFor(s) ?? '', ...s.unused], outfitOf(s).kit);
let orders: Orders = ((s) => ({ goal: nextGoal(), squad: crewFor(LANDING.map((d) => d.name), s), level: s.mission, ...outfitOf(s) }))(load());
land(orders.squad); // before the drop shows them
const newGame = (pace: DifficultyId = paceOf(orders.level!), all = orders) => new Game(pace, Math.floor(Math.random() * 2 ** 32), all);

export function App() {
  const [saved, setSaved] = useState(load);
  useEffect(listenForTaps, []);
  const [lost] = useState(lostShift);
  /** Back in the shift that was on when the page started over, and not gone on with yet. */
  const [recovered, setRecovered] = useState(!!lost);
  const [game, setGame] = useState(() => lost ?? newGame());
  const [sheet, setSheet] = useState<'start' | 'paused' | 'codes' | 'shop' | 'debrief' | null>(lost ? (lost.debrief ? 'debrief' : 'paused') : 'start');
  /** The mini-game on its way is waiting for its room to be built. */
  const [opening, setOpening] = useState<Waiting>(false);
  const [, redraw] = useState(0);
  const [flash, setFlash] = useState<{ kind: GameEvent; n: number }>({ kind: 'switch', n: 0 });
  const rack = useRef<RackHandle>(null);
  const view = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  /** The game on the screen is one mini-game, played from the Codes screen. */
  const practice = useRef(false);
  /** Which one, and the shift that waits meanwhile, if there is one. */
  const played = useRef<string | null>(null), waiting = useRef<Game | null>(null);
  const opened = useRef(false);
  /** The last call whose code was entered to the end. */
  const read = useRef(0);
  /** The list that it was picked from. */
  const from = useRef<'codes' | 'shop'>('codes');
  /** On the way here: behind the loading screen, in the jump, on the bridge with the squad still in its pods, watching them go down, and then the menu. Later missions leave from the bridge: `ready`, and then `falling`. */
  const [trip, setTrip] = useState<'away' | 'jumping' | 'ready' | 'dropping' | 'falling' | 'home' | 'done'>(ftl ? 'away' : 'done');
  const clip = useRef<{ time: number } | null>(null);
  const [landed, setLanded] = useState(false);
  const [tilted, setTilted] = useState(!!window.tilted?.matches); // a phone on its side: the game waits, under #turn-back
  useEffect(() => { const q = window.tilted, turn = () => setTilted(!!q?.matches); q?.addEventListener('change', turn); return () => q?.removeEventListener('change', turn); }, []);
  useEffect(() => { if (tilted && sheet === null) setSheet('paused'); }, [tilted, sheet]); // also when a squad lands meanwhile. Upright again, a tap goes on
  const running = sheet === null && !tilted;
  /** The first of two taps to leave a mission that has got somewhere. */
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [sheet]);
  /** A finger came down on this sheet. One that was down in a mini-game when it opened presses nothing by letting go. */
  const touched = useRef(false);
  useEffect(() => { touched.current = false; }, [sheet]);
  /** The slip on its way to the others. The total on the screen waits for it. */
  const [slip, setSlip] = useState<Pay | null>(null);
  /** What it changed the total by: a fine takes no more than there is. */
  const change = useRef(0), bank = useRef(saved.slips);
  bank.current = saved.slips;
  const purse = saved.slips - (slip ? change.current : 0);

  useEffect(() => {
    try { localStorage.setItem('ship-master', JSON.stringify(saved)); } catch { /* private mode */ }
    setMuted(saved.mute);
  }, [saved]);

  // The loading screen is ready when the 3D and the music are, and after a while anyway, so nothing can lock you out.
  const done = useRef({ rooms: 0, march: 0 });
  const progress = useCallback(() => ftl?.load(FETCHED + 0.03 + 0.24 * done.current.rooms + 0.03 * done.current.march), []);
  const built = useCallback((part: number) => { done.current.rooms = part; progress(); if (part >= 1) fetchClips(['ship', ...LANDING.map((d) => CAST[d.name]), 'crew', 'eagle']); }, [progress]);
  useEffect(() => {
    progress();
    void readyMarch().then(() => { done.current.march = 1; progress(); });
    if (!ftl) return;
    const late = setTimeout(() => ftl!.load(1), 20000);
    const jump = () => { playJump(matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2.7); setTrip('jumping'); };
    const arrive = () => { setTrip(lost ? 'done' : 'ready'); ftl!.clear(); };
    addEventListener('ftl-jump', jump); addEventListener('ftl-arrive', arrive);
    return () => { clearTimeout(late); removeEventListener('ftl-jump', jump); removeEventListener('ftl-arrive', arrive); };
  }, [progress, lost]);
  const launch = () => {
    if (sheet === 'debrief') { playLaunch(); announce('podsaway'); return setTrip('falling'); }
    if (!stage || matchMedia('(prefers-reduced-motion: reduce)').matches) { playLaunch(); return setTrip('done'); }
    clip.current = { time: 0 };
    setTrip('dropping');
  };
  const down = (skipped: boolean) => { clip.current = null; setLanded(true); setTrip(skipped ? 'done' : 'home'); announce('landed'); };
  // Back on the bridge, with a moment for the ship to say so before the menu covers it.
  useEffect(() => {
    if (trip !== 'home') return;
    const soon = setTimeout(() => setTrip('done'), 3900);
    return () => clearTimeout(soon);
  }, [trip]);
  // The next squad falls past the windows, and you are on duty at once.
  useEffect(() => {
    if (trip !== 'falling') return;
    const down = setTimeout(() => { setTrip('done'); setSheet(null); announce('landed'); }, FALLING * 1000);
    return () => clearTimeout(down);
  }, [trip]);
  const outfit = () => outfitOf(saved), lent = lentFor(saved);
  /** Everyone is back on board. The next four get their orders. */
  const next = () => {
    orders = { goal: nextGoal(game.mission.goal.id), squad: crewFor(draw(), saved), level: saved.mission, ...outfit() };
    land(orders.squad);
    game.deploy(orders, paceOf(saved.mission));
    keepShift(game);
    setRecovered(false);
    setSlip(null);
    setTrip('ready');
  };
  const shift = practice.current ? waiting.current : underway(game) ? game : null;
  const newer = useNewer(sheet);
  /** The newest version, and a mission that is on goes on in it. */
  const update = (built?: string) => { if (shift) touchShift(); setUpdating(true); void loadNewest(built); };
  const [updating, setUpdating] = useState(false);
  /** A mission was about to start in an old version (Scott, December 30, 2026): this newer one comes first. */
  const [held, setHeld] = useState<string | null>(null);
  const asking = useRef(false), shown = useRef(sheet), starts = useRef<{ begin: () => void; next: () => void }>(null!);
  shown.current = sheet;
  const start = async (how: 'begin' | 'next') => {
    if (asking.current) return;
    asking.current = true;
    const built = await newerNow();
    asking.current = false;
    if (shown.current !== sheet) return; // you went somewhere else in the meantime
    if (built) setHeld(built); else starts.current[how]();
  };
  const fresh = newer && <button type="button" className="newer" onClick={() => update()}><b>{updating ? 'Loading it…' : 'A new version is ready'}</b>Tap to load it.{shift && !shift.debrief ? ' Your mission goes on.' : ''}</button>;
  const menu = sheet === 'start' || ((sheet === 'codes' || sheet === 'shop') && !shift);
  const proud = !!game.lift && running; // they come home to it
  const hello = menu || (recovered && !running); // coming back to a mission is an opening too
  useEffect(() => { playMarch((hello && trip !== 'away') || proud); }, [hello, trip, proud]);

  useEffect(() => {
    game.onEvent = (e) => {
      play(e, game.ferry ? (e === 'trooper-jumps' ? game.ferry.dropped : game.ferry.inside) : game.pickup ? (e === 'arrow' ? game.pickup.entered.length : game.pickup.arrived - 1) : e === 'mine-in' ? game.mines!.fresh : game.run instanceof BeatRun ? (e === 'beat' ? game.run.beat : game.run.lane) : game.wire ? game.wire.wired : game.pedal ? game.pedal.gear : game.confetti ? game.confetti.pieces.length % 6 : game.cart instanceof HaulRun ? Math.max(0, Math.round(10 - game.cart.count)) : game.core ? (game.core.phase === 'carry' ? game.core.zone : game.core.notches) : game.stink ? (e === 'cap-turn' ? game.stink.turned : e === 'can-next' ? game.stink.can : game.stink.puffs.length) : game.fluid ? game.fluid.loads.length : game.dodge ? game.dodge.switches : game.spin ? (e === 'spin-looser' ? Math.floor(game.spin.loose * 4) : game.spin.down) : game.fold ? (e === 'wing-boing' ? Math.max(...game.fold.wings.map((w) => w.boingAt === game.fold!.time ? w.lost : 0)) : e === 'belt-tick' ? game.fold.grenades : e === 'fold-told' ? +!game.fold.crushed : game.fold.folded) : game.fling ? (e === 'fling' ? game.fling.flights.length : game.fling.down) : game.feed ? (e === 'link-in' || e === 'rounds-in' ? game.feed.streak : e === 'feed-told' ? +(game.feed.loaded < game.feed.total) : game.feed.gear) : game.stow ? (e === 'stow-told' ? +(game.stow.filled < CANS) : e === 'stow-flick' ? game.stow.turns : game.stow.layer) : game.sheet ? (e === 'shell-in' ? game.sheet.shells : e === 'sheet-told' ? +(game.sheet.shells < game.sheet.total) : game.sheet.things.length) : game.prism ? (e === 'prism-told' ? +(game.prism.aligned < 3) : e === 'prism-lit' ? game.prism.ray.through.length - 1 : game.prism.aligned) : game.zero ? (e === 'amr-fire' ? +(game.zero.rifle === 'apex') : e === 'zero-told' ? +(game.zero.dialed < 3) : game.zero.dialed) : game.sew ? (e === 'sew-told' ? +(game.sew.result.score < 0.5) : e === 'flag-salute' ? 0 : e === 'sew-stitch' ? Math.round((game.sew.v / game.sew.rules.speed) * 6) : game.sew.each.length) : game.spear ? (e === 'spear-in' ? game.spear.laid.length : e === 'spears-told' ? +(game.spear.laid.length < CASE) : game.spear.kicks) : game.jet ? game.jet.hops : game.hush ? (e === 'hush-breathe-out' ? Math.round(game.hush.breathAt * 7) : e === 'hush-stun' ? +game.hush.good : game.hush.peace) : game.curl ? game.curl.done[game.curl.set] + 20 * game.curl.set : game.latch ? (e === 'latch-fire' ? +game.latch.good : e === 'latch-rib' ? Math.round(game.latch.since * 20) : game.latch.locks) : game.glow ? game.glow.gulps : game.tray ? game.tray.blasts.length : game.bell ? (e === 'bell-tap' ? game.bell.power * 10 : e === 'bell-hit' || e === 'bell-top' ? game.bell.swing!.height * 10 : e === 'charge-in' ? game.bell.charges : e === 'bell-told' ? +(game.bell.charges < CHARGES) : 0) : game.wash ? (e === 'wash-told' ? +(game.wash.panes * 2 < game.wash.total) : e === 'pane-clean' ? game.wash.panes : game.wash.falls) : game.parry ? (e === 'parry-told' ? +(game.parry.stopped * 2 < game.parry.total) : Math.max(0, ...(game.parry.volley?.guns ?? []))) : game.cigar ? (e === 'cigar-told' ? +game.cigar.late : e === 'singe' ? game.cigar.singes : game.cigar.lit) : game.pump ? (e === 'pump-glug' ? Math.round(game.pump.top(game.pump.side) * 14) : e === 'brasch-step' ? game.pump.away : e === 'pump-told' ? +game.pump.late : game.pump.full) : game.cram ? (e === 'grenade-in' ? game.cram.inside(Math.max(0, game.cram.under)) : e === 'cone-clean' ? game.cram.full : e === 'cram-told' ? +(game.cram.full < 6) : 0) : game.seek ? (e === 'seek-told' ? +(game.seek.learned < game.seek.total || game.seek.confused.length > 0) : game.seek.learned) : game.flyby ? (e === 'show-told' && game.flyby.morale < 0.5 ? -1 : game.flyby.last?.links ?? 0) : game.stash ? FILLINGS.indexOf((e === 'shell-shake' ? game.stash.shook : game.stash.loaded?.filling) ?? 'smoke') : game.race ? (e === 'dog-fire' ? Object.keys(DOGS).indexOf(game.race.dog) : game.race.streak - 1) : game.clone ? (game.clone.memory?.in.filter(Boolean).length ?? 0) : game.active.entered.length);
      comment(e, game);
      if (!practice.current && (!game.away || e === 'locked-right') && underway(game)) keepShift(game); // a page that dies in a mini-game does not have them ask for the same thing again
      if (e !== 'locked-right' && (e === 'bomb-beep' || e === 'bomb-pat' || e === 'bomb-calm' || e === 'bomb-flee' || e === 'bomb-hit' || e === 'beat' || e === 'ring-tick' || e === 'pedal' || e === 'foot-slip' || e === 'hoop' || e === 'hoop-perfect' || e === 'dog-fire' || e === 'bot-flat' || e === 'snip' || e === 'into-shell' || e === 'match-scrape' || e === 'fuse-green' || e === 'web-rub' || e === 'dust' || e === 'hmg-fire' || e === 'cutout-up' || e === 'cutout-paint' || e === 'dizzy' || e === 'spin-looser' || e === 'wing-click' || e === 'wing-in' || e === 'wing-shakes' || e === 'wing-held' || e === 'wing-caught' || e === 'wing-boing' || e === 'belt-tick' || e === 'belt-jams' || e === 'tank-up' || e === 'spring-back' || e === 'fling' || e === 'fling-miss' || e === 'volunteer-on' || e === 'fling-last' || (game.sheet && e !== 'sheet-told' && e !== 'mortar-away') || (game.zero && e !== 'zero-told' && e !== 'rifle-away') || (game.prism && e !== 'prism-told' && e !== 'cannon-away') || (game.cram && e !== 'cram-told' && e !== 'missiles-away') || (game.sew && e !== 'flag-ready' && e !== 'flag-salute' && e !== 'sew-told' && e !== 'flag-away') || (game.ferry && e !== 'ferry-told' && e !== 'ferry-leg' && e !== 'hover-on' && e !== 'ferry-down') || (game.spear && e !== 'spears-told' && e !== 'spears-away') || (game.cigar && e !== 'cigar-told' && e !== 'sentry-sent') || (game.pump && e !== 'pump-told' && e !== 'fuel-away') || (game.bell && e !== 'bell-told' && e !== 'hammer-away') || (game.glow && e !== 'glow-told' && e !== 'quasar-away') || (game.jet && e !== 'jet-told' && e !== 'jet-away' && e !== 'jet-dead') || (game.curl && e !== 'curl-told' && e !== 'commando-away') || (game.latch && e !== 'latch-told' && e !== 'railgun-away') || (game.hush && e !== 'hush-told' && e !== 'deescalator-away') || (game.tray && e !== 'trays-told' && e !== 'rockets-away') || (game.wash && e !== 'wash-told' && e !== 'hover-away') || (game.parry && e !== 'parry-told' && e !== 'parry-away') || (game.dodge && e !== 'dodge-told' && e !== 'autocannon-away') || (game.feed && e !== 'feed-told' && e !== 'belt-away') || (game.seek && e !== 'seek-told' && e !== 'seeker-away') || (game.stow && e !== 'stow-told' && e !== 'guns-away') || QUIET.has(e))) return; // nothing on the screen waits for it. A right pick is never one of these: the mini-game is there by then, and the console has to make room for it
      if (e === 'paid' || e === 'unpaid' || e === 'fined') { // its own slip, so the console does not blink for it
        const pay = game.lastPay!;
        change.current = Math.max(-bank.current, pay.total);
        setSlip(pay);
        const got = practice.current || pay.practice ? '' : game.lastPick?.pickedId; // only now they have had it
        setSaved((s) => ({ ...s, slips: Math.max(0, s.slips + pay.total), unused: s.unused.filter((u) => u !== got), tried: got && got === game.mission.loan && !s.tried.includes(got) ? [...s.tried, got] : s.tried }));
        return;
      }
      if (e === 'locked-right' || e === 'locked-wrong') setSlip(null);
      if (e === 'locked-right') { if (byId.get(game.lastPick!.pickedId)!.pod && !game.away) playLaunch(); }
      if (e === 'pod-away' || e === 'supplies-away' || e === 'relay-away' || e === 'dog-packed' || e === 'party-away' || e === 'gas-away' || e === 'bomb-away' || e === 'pack-away' || e === 'gun-away' || e === 'fold-away' || e === 'mortar-away' || e === 'missiles-away' || e === 'belt-away' || e === 'fuel-away' || e === 'hammer-away' || e === 'hover-away' || e === 'rockets-away' || e === 'quasar-away' || e === 'jet-away' || e === 'commando-away' || e === 'railgun-away' || e === 'deescalator-away' || e === 'autocannon-away' || e === 'spears-away' || e === 'rifle-away' || e === 'cannon-away' || e === 'seeker-away' || e === 'guns-away') playLaunch();
      if (e === 'decoded') read.current = game.activeId;
      if (e === 'locked-right' && !practice.current) { const entered = read.current === game.lastPick!.requestId; setSaved((s) => ({ ...s, taught: learned(s.taught, entered) })); }
      if (e === 'ship-new') setSaved((s) => ({ ...s, ships: game.ships }));
      if (e === 'run-done' && game.lastDrill && !practice.current && game.lastDrill.requestId === game.lastPick?.requestId) playLaunch();
      if (e === 'run-done' && game.lastWire && !practice.current && game.lastWire.requestId === game.lastPick?.requestId) playLaunch();
      if (e === 'run-done' && game.lastClone) setSaved((s) => ({ ...s, copies: { ...s.copies, [game.lastClone!.fallen]: game.lastClone!.copy + 1 } }));
      if (e === 'run-done' && practice.current) setSheet(from.current);
      else if ((e === 'run-done' || e === 'lift-home') && game.debrief) { // one more level opens for whoever finished the highest one
        const { reward, level } = game.mission, luck = Math.random();
        setSaved((s) => { const open = Math.max(s.open, Math.min(TOP_LEVEL, level + 1)); return { ...s, luck, done: s.done + 1, slips: s.slips + reward, open, mission: open > s.open ? open : level }; });
        setSheet('debrief');
      }
      if (e !== 'landed' && e !== 'dead-key') setFlash((f) => ({ kind: e, n: f.n + 1 }));
      redraw((n) => n + 1);
      if (e === 'locked-right') setSaved((s) => game.stats.streak > (s.best[game.difficulty] ?? 0)
        ? { ...s, best: { ...s.best, [game.difficulty]: game.stats.streak } } : s);
    };
  }, [game]);

  // Without 3D graphics there is no monitor to play on, so strikes just count.
  const greeted = useRef(new WeakSet<Game>());
  useEffect(() => { if (running && !greeted.current.has(game)) { greeted.current.add(game); speak(game); } }, [game, running]);

  useEffect(() => { game.miniGames = !!stage; }, [game, stage]);
  // After a delivery nobody calls for a moment (Scott, December 31, 2026): whoever got it can say so first, and the next place gets built.
  useEffect(() => {
    game.breathers = true;
    game.seat = () => (stage && !stage.room.seated ? 'away' : stage?.preparing ? 'busy' : 'ready');
  }, [game, stage]);
  useEffect(() => { game.ships = saved.ships ?? 1; }, [game]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { game.copies = { ...game.copies, ...saved.copies }; }, [game, saved.copies]); // a shift that waited too: nobody gets the same number twice

  useEffect(() => {
    const shape = () => { if (!window.tilted?.matches) game.wide = innerWidth > innerHeight; };
    shape();
    addEventListener('resize', shape);
    return () => removeEventListener('resize', shape);
  }, [game]);

  // The clock only runs while you are playing, and nobody talks while it is stopped.
  useEffect(() => {
    if (!running) { hush(sheet === 'paused'); return; }
    let raf = 0, last = performance.now();
    const loop = (now: number) => { const from = performance.now(); if (!stage?.opening) game.advance((now - last) / 1000); last = now; speed.worked(performance.now() - from); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game, running, sheet, stage]);

  useEffect(() => {
    const pause = () => setSheet((s) => s ?? 'paused');
    const hidden = () => { if (document.hidden) pause(); };
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', hidden);
    return () => { window.removeEventListener('blur', pause); document.removeEventListener('visibilitychange', hidden); };
  }, []);

  const active = game.active;
  const decoded = active.decodedId ? byId.get(active.decodedId)! : null;
  const { help } = game.rules;
  const arrow = useCallback((a: Arrow) => game.arrow(a), [game]);

  // Keyboard: arrows enter the code, then move along the rack. Q and E move along it any time. Enter locks in.
  useEffect(() => {
    if (!running) return;
    // During a mini-game the same keys steer for as long as they are held.
    const held = new Set<Arrow>();
    let space = false; // makes Frank fly without steering
    const steer = () => { if (game.clone) game.clone.push = +held.has('right') - +held.has('left'); if (game.frank) { game.frank.push = { x: +held.has('right') - +held.has('left'), y: 0 }; if (held.size) game.frank.hold(true); else if (!space) game.frank.hold(false); } if (game.ferry) game.ferry.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.wire) game.wire.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.cart) game.cart.push = { x: +held.has('right') - +held.has('left'), y: 0 }; if (game.core) game.core.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.stink) game.stink.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.fluid) game.fluid.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.spin) game.spin.turning = +held.has('right') - +held.has('left'); if (game.fling) game.fling.keys = { x: +held.has('right') - +held.has('left'), y: +held.has('down') - +held.has('up') }; if (game.sheet) game.sheet.push = +held.has('right') - +held.has('left'); if (game.cram) game.cram.push = +held.has('right') - +held.has('left'); if (game.seek) game.seek.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.wash) game.wash.push({ x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }); if (game.hush) game.hush.push = +held.has('up') - +held.has('down'); if (game.latch) { const { latch } = game, down = held.has('down'); if (held.has('left') !== held.has('right') && !latch.pulling) latch.side = +held.has('right'); if (latch.pulling && !down) latch.letGo(latch.side); latch.pulling = down; } if (game.glow) { game.glow.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; } if (game.tray) game.tray.steer(+held.has('right') - +held.has('left'), +held.has('down') - +held.has('up')); if (game.sew) game.sew.push = +held.has('right') - +held.has('left'); if (game.spear) game.spear.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.zero) game.zero.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.cigar) game.cigar.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.pump) { const l = held.has('left'), r = held.has('right'); if (l !== r) game.pump.aim(+r); game.pump.hold(l || r); } if (game.race) game.race.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.load) game.load.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.flyby) game.flyby.push = { x: +held.has('right') - +held.has('left'), y: +held.has('up') - +held.has('down') }; if (game.run) game.run.push = { x: +held.has('right') - +held.has('left'), y: +held.has('down') - +held.has('up') }; };
    const lift = (e: KeyboardEvent) => { if (game.curl && (e.key === ' ' || e.key === 'Enter' || KEYBOARD[e.key])) game.curl.release(); if (game.jet && [' ', 'Enter', 'ArrowUp', 'w', 'W'].includes(e.key)) game.jet.hold(false); if (game.ferry && (e.key === ' ' || e.key === 'Enter')) game.ferry.hold(false); if (game.dodge && (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowDown')) game.dodge.hold(false); if (game.cram && e.key === ' ') game.cram.hold(false); if (game.zero && e.key === ' ') game.zero.winding = false; if (game.zero && e.key === 'Shift') { game.zero.wheels = false; game.zero.settle(); } if (game.sew && e.key === ' ') game.sew.hold(false); if (game.cigar && e.key === ' ') game.cigar.hold(false); if (space && (e.key === ' ' || e.key === 'Enter')) { space = false; steer(); } if (game.pack && (e.key === 'Enter' || e.key === ' ')) game.pack.release(); if (game.run instanceof EagleRun && (e.key === 'Enter' || e.key === ' ')) game.run.lift(); if (game.run instanceof PelicanRun) { if (e.key === 'Enter' || e.key === ' ') game.run.lowering = false; if (/^f$/i.test(e.key)) { game.run.trigger = false; game.run.target = null; } } const dir = KEYBOARD[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (dir) { held.delete(dir); steer(); } };
    window.addEventListener('keyup', lift);
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const dir = KEYBOARD[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (game.lift) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) { if (game.lift.ready) game.lift.salute(); else game.lift.hurry(); } } else if (e.key === 'Escape') setSheet('paused'); return; }
      if (game.frank) { // held down, he flies
        if (dir === 'left' || dir === 'right') { e.preventDefault(); held.add(dir); steer(); }
        else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); space = true; game.frank.hold(true); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.ferry) { // the arrows fly it, and Enter sends the next trooper
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat && game.ferry.phase !== 'board') game.ferry.hold(true); else if (!e.repeat) { const { troopers } = game.ferry, waiting = (p: (typeof troopers)[number]) => p.sentAt === Infinity && !p.crew, awake = troopers.findIndex((p) => waiting(p) && !p.asleep); game.ferry.send(awake < 0 ? troopers.findIndex(waiting) : awake); } } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.cart) {
        const boxes = document.querySelectorAll<HTMLButtonElement>('.ask button');
        if (e.key === 'Escape') setSheet('paused');
        else if (boxes.length) { // arrows choose an answer, and Enter gives it
          if (dir === 'left' || dir === 'right') { e.preventDefault(); if (!e.repeat) boxes[dir === 'left' ? 0 : 1].focus(); }
          else if ((e.key === 'Enter' || e.key === ' ') && (e.repeat || !document.activeElement?.closest('.ask'))) e.preventDefault();
        } else if (dir) { e.preventDefault(); held.add(dir); steer(); }
        return;
      }
      if (game.load) {
        if (dir) { e.preventDefault(); held.add(dir); steer(); }
        else if (e.key === 'Enter' || e.key === ' ' || /^[eq]$/i.test(e.key)) { e.preventDefault(); if (!e.repeat) game.load.turn(); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.race) {
        if (dir) { e.preventDefault(); held.add(dir); steer(); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.rearm) { if (e.key === 'Escape') setSheet('paused'); return; } // loads are dragged
      if (game.drill) { // from plate to plate, and shoot
        if (dir) { e.preventDefault(); game.drill.look(+(dir === 'right') - +(dir === 'left'), +(dir === 'up') - +(dir === 'down')); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) { if (game.drill.eye) game.drill.shoot(game.drill.eye); else game.drill.look(0, 0); } }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.wire) { // pick a plug with the arrows, take it, and steer it
        const { wire } = game;
        if (dir) { e.preventDefault(); if (wire.held) { held.add(dir); steer(); } else if (!e.repeat && (dir === 'left' || dir === 'right')) wire.look(dir === 'left' ? -1 : 1); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (e.repeat) return; if (wire.held) wire.release(); else if (wire.eye) wire.take(wire.eye); else wire.look(); }
        else if (e.key === 'Backspace') { e.preventDefault(); if (!e.repeat) wire.pullOut(); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.mines) { // up and down choose a row, and the front panel gets the next mine
        if (dir) { e.preventDefault(); game.mines.look(+(dir === 'down') - +(dir === 'up')); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) game.mines.press(); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.clone) { // up and down choose a ring, left and right turn it, Enter lets it click in
        if (dir === 'up' || dir === 'down') { e.preventDefault(); game.clone.look(dir === 'up' ? 1 : -1); }
        else if (dir) { e.preventDefault(); if (game.clone.eye === null) game.clone.look(0); held.add(dir); steer(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) game.clone.release(); }
        else if (e.key === 'Backspace' || /^f$/i.test(e.key)) { e.preventDefault(); if (!e.repeat) game.clone.forget(); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.pack) { // hold Enter to crouch, left and right for the latches
        const { pack } = game;
        if (dir === 'left' || dir === 'right') { e.preventDefault(); if (!e.repeat) pack.latch(dir === 'left' ? 0 : 1); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) pack.press(); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.pedal) { // left, right, left, right
        if (dir === 'left' || dir === 'right') { e.preventDefault(); if (!e.repeat) game.pedal.push(dir === 'left' ? 0 : 1); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.confetti) { // left and right cut across and down, Enter does the rest
        const { confetti } = game;
        if (dir) { e.preventDefault(); if (!e.repeat) confetti.chop(dir === 'up' || dir === 'down'); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) { if (confetti.phase === 'match') confetti.ignite(); else if (confetti.phase === 'fuse') confetti.send(); else confetti.stamp(); } }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.jet) { // down is down
        if (dir === 'up' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); game.jet.hold(true); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.wash || game.glow) { // the arrows fly, and draw
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.hush) { // up pulls the death out, down puts the peace in
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.curl) { // space, Enter or any arrow that is held
        if (dir || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) game.curl.press(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.latch) { // left and right choose a rail, down pulls it
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.tray) { // the arrows run
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.spin) { // the arrows push it around
        if (dir === 'left' || dir === 'right') { e.preventDefault(); held.add(dir); steer(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.feed) { // one key for whatever needs a hand first
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat && game.feed.next >= 0) game.feed.tap(game.feed.next); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.stow) { // left and right fold it to that wall, up and down flick a twist out, Enter cuts at the mark
        const { stow } = game;
        if (dir) { e.preventDefault(); if (e.repeat) return; if (dir === 'up' || dir === 'down') stow.press(dir === 'up'); else stow.drag(dir === 'left' ? -2 : 2, 0); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) stow.snip(stow.mark); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.sheet) { // left and right carry the sheet
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.sew) { // left and right slide the cloth, the space bar runs the machine
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (e.repeat) return; if (game.sew.ready) game.sew.salute(); else if (e.key === ' ') game.sew.hold(true); else game.sew.pull(game.sew.nextPin); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.parry) { // left and right go around the ring
        if (dir === 'left' || dir === 'right') { e.preventDefault(); if (!e.repeat) game.parry.next(dir === 'right' ? 1 : -1); } else if (dir || e.key === ' ') e.preventDefault(); else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.dodge) { // down for as long as it is down
        if (e.key === ' ' || e.key === 'Enter' || dir === 'down') { e.preventDefault(); if (!e.repeat) game.dodge.hold(true); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.bell) { // the space bar is a finger, and it does whatever is next
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (e.repeat) return; const { bell } = game; if (bell.phase === 'fit') bell.fit(); else if (bell.phase === 'pack') bell.put(bell.packed.indexOf(Infinity)); else bell.tap(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.cigar) { // the arrows lead the tip of the flame, the space bar is the flame
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === ' ') { e.preventDefault(); game.cigar.hold(true); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.pump) { // each of the two arrows fills its own tank for as long as it is down
        if (dir) { e.preventDefault(); if (!e.repeat) { held.add(dir); steer(); } } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.cram) { // left and right carry the crate, the space bar tips it
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === ' ') { e.preventDefault(); game.cram.hold(true); } else if (e.key === 'Enter') { const [b] = game.cram.liveOnes; if (b) game.cram.tap(b.x, b.y); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.seek) { // the arrows carry the circle, Enter puts a triangle on whoever is in the middle of it
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) game.seek.tagNearest(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.prism) { // the arrows go from crystal to crystal, and the space bar turns one: with Shift the other way
        const { prism } = game;
        if (dir) { e.preventDefault(); prism.pick(+(dir === 'right') - +(dir === 'left'), +(dir === 'up') - +(dir === 'down')); } else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (prism.picked !== null) prism.tap(prism.picked, e.shiftKey ? 1 : -1); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.zero) { // the arrows aim, or turn the wheels with Shift, and the space bar winds it up and fires
        const { zero } = game;
        if (e.key === 'Shift') zero.wheels = true; else if (dir) { e.preventDefault(); zero.wheels = e.shiftKey; held.add(dir); steer(); } else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) { if (zero.cocked || e.key === 'Enter') zero.fire(); else zero.winding = true; } } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.spear) { // the arrows carry the spear, and Enter takes it where it belongs now
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) game.spear.send(game.spear.gas < 1 ? 'rear' : 'case'); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.fling) { // down pulls, the sides aim, Enter lets go
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) game.fling.release(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.fold) { // the arrows push the wings in, and down hauls the belt
        if (dir === 'left' || dir === 'right') { e.preventDefault(); game.fold.fold(dir === 'right' ? 0 : 1, 0.13); } else if (dir === 'down') { e.preventDefault(); game.fold.haul(0.13); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.fluid) { // the arrows take the tongs along
        if (dir) { e.preventDefault(); held.add(dir); steer(); } else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.stink) { // the arrows pull the hood along, and Enter brings the next canister and screws the lid on
        const { stink } = game;
        if (dir) { e.preventDefault(); held.add(dir); steer(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) { stink.twist(); stink.swap(); } }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.core) { // the arrows carry the star, and then the numbers push the rods, clockwise from the top
        const { core } = game, n = +e.key;
        if (dir) { e.preventDefault(); held.add(dir); steer(); }
        else if (n >= 1 && n <= core.rods.length) { if (!e.repeat) core.pushAt(core.rods[n === 1 ? 0 : core.rods.length + 1 - n].angle); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.flyby) { // fly with the arrows, and Enter rolls
        if (dir) { e.preventDefault(); held.add(dir); steer(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) game.flyby.roll(); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.stash) { // left and right rub or look along the shelves, Enter takes, loads and fires, S shakes, Backspace puts back
        const { stash } = game, { held: shell, phase } = stash;
        if (dir) {
          e.preventDefault();
          if (phase === 'wake' || shell) { if (dir === 'left' || dir === 'right') stash.sweep(dir === 'left' ? -1 : 1); } else stash.look(+(dir === 'right') - +(dir === 'left'), +(dir === 'up') - +(dir === 'down'));
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (e.repeat) return;
          if (phase === 'ready') stash.press(); else if (shell) stash.load(); else { const s = stash.shells.find((q) => q.id === stash.eye); if (s) stash.take(s); else stash.look(0, 0); }
        } else if (/^s$/i.test(e.key)) { if (!e.repeat) stash.shake(); }
        else if (e.key === 'Backspace') { e.preventDefault(); stash.putBack(); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.run instanceof PelicanRun) { // fly with the arrows, hold Enter for the winch and F for the cannon
        const { run } = game;
        if (dir) { e.preventDefault(); held.add(dir); steer(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) { if (run.grounded) run.release(); else run.lowering = true; } }
        else if (/^f$/i.test(e.key)) { run.target = nearest(run.bots.filter((b) => b.diedAt === null && run.inReach(b)), run.mark); run.trigger = !!run.target; }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.run) {
        if (game.run instanceof GatlingRun && (dir || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (!e.repeat) game.run.tap(0); }
        else if (dir && game.run instanceof RhythmRun) { e.preventDefault(); if (!e.repeat) game.run.tap(LANES.indexOf(dir)); }
        else if (dir) { e.preventDefault(); held.add(dir); steer(); }
        else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); if (game.run instanceof EagleRun) game.run.press(); else if (!(game.run instanceof LaserRun || game.run instanceof BeatRun)) game.run.fire(); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (game.pickup) { // the arrows put the code in, and Enter picks up the phone
        if (dir) { e.preventDefault(); if (!e.repeat) game.arrow(dir); }
        else if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); game.callFrank(); }
        else if (e.key === 'Escape') setSheet('paused');
        return;
      }
      if (dir) {
        e.preventDefault();
        if (!game.active.decodedId) { if (!e.repeat) game.arrow(dir); }
        else if (dir === 'left' || dir === 'right') rack.current?.step(dir === 'left' ? -1 : 1);
      } else if (/^[qe]$/i.test(e.key)) rack.current?.step(e.key.toLowerCase() === 'q' ? -1 : 1);
      else if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); rack.current?.lockCenter(); }
      else if (e.key === 'Tab' && game.requests.length > 1) {
        e.preventDefault();
        const at = game.requests.findIndex((r) => r.id === game.activeId);
        game.work(game.requests[(at + 1) % game.requests.length].id);
      } else if (e.key === 'Escape') setSheet('paused');
    };
    window.addEventListener('keydown', key);
    return () => { held.clear(); steer(); game.jet?.hold(false); game.curl?.release(); game.cram?.hold(false); game.sew?.hold(false); game.pump?.hold(false); game.cigar?.hold(false); if (game.zero) { game.zero.winding = game.zero.wheels = false; } window.removeEventListener('keyup', lift); window.removeEventListener('keydown', key); };
  }, [game, running]);

  /** The mission that the menu would start now. It is made before you start it, so that the place for its first call can be built. */
  const planned = useRef<{ key: string; game: Game } | null>(null);
  const plan = (): Game => {
    const all = { ...orders, squad: crewFor(orders.squad, saved), level: saved.mission, ...outfit() }, key = JSON.stringify(all);
    if (planned.current?.key !== key) planned.current = { key, game: newGame(paceOf(saved.mission), all) };
    return planned.current.game;
  };
  const begin = () => {
    practice.current = false; waiting.current = null;
    const g = plan();
    planned.current = null;
    orders = { ...orders, squad: crewFor(orders.squad, saved), level: saved.mission, ...outfit() }; // whoever loves what you have just bought comes along
    land(orders.squad);
    keepShift(g); setRecovered(false);
    setGame(g);
    setSlip(null);
    setSheet(null);
  };
  starts.current = { begin, next };
  const rehearse = (id: string) => {
    const g = newGame(saved.level);
    g.wide = innerWidth > innerHeight && !window.tilted?.matches;
    playOne(g, id);
    from.current = sheet === 'shop' ? 'shop' : 'codes';
    if (!practice.current) waiting.current = shift;
    practice.current = true; played.current = id;
    setGame(g);
    setSlip(null);
    setSheet(null);
  };
  const openCodes = () => { opened.current = true; setSheet('codes'); };
  /** Out of a mini-game before it is over. */
  const quit = () => { setGame(newGame(saved.level)); if (from.current === 'codes') openCodes(); else setSheet('shop'); };
  /** Something is for sale that was not there, or that you could not pay for, the last time you looked. */
  const news = forSale(saved.owned, saved.open, sheet === 'debrief' ? saved.slips : purse).some((id) => !saved.seen.includes(id));
  const openShop = () => { opened.current = true; setSaved((s) => ({ ...s, seen: forSale(s.owned, s.open, s.slips) })); setSheet('shop'); };
  const buy = (id: string) => {
    playBought();
    setSaved((s) => (s.owned.includes(id) || SHOP[id][1] > s.slips ? s : { ...s, slips: s.slips - SHOP[id][1], owned: [...s.owned, id], unused: [...s.unused, id] }));
  };
  /** Back to the shift that was on, or else to the menu. */
  const leaveCodes = () => {
    const home = shift?.debrief;
    if (practice.current) { setGame(shift ?? newGame()); setSlip(null); }
    practice.current = false; played.current = waiting.current = null;
    setSheet(home ? 'debrief' : shift ? null : 'start');
  };
  const resume = () => { setRecovered(false); setSheet(game.debrief ? 'debrief' : null); };
  const sound = () => { setMuted(!saved.mute); play('decoded'); setSaved((s) => ({ ...s, mute: !s.mute })); };

  const pick = game.lastPick;
  const stamp = useMemo(() => pick && { id: pick.pickedId, correct: pick.correct, n: pick.at }, [pick]);
  const pulse = useMemo(() => ({
    kind: flash.kind === 'locked-right' ? 'good' as const : flash.kind === 'locked-wrong' ? 'bad' as const : flash.kind === 'wrong-arrow' ? 'slip' as const : null,
    n: flash.n,
  }), [flash]);
  const { stats } = game;
  Object.assign(window, { shift: game, bridge: stage }); // for tests/browser.mjs, which has to know what comes next
  const paper = slip && !game.away && (
    <PaySlip key={`${game.seed}.${slip.requestId}`} pay={slip} onFiled={() => setSlip(null)}
      title={slip.practice ? 'Just practice, no slips' : slip.requestId ? undefined : 'Extraction'} excuse="Nothing to pay for." />
  );
  const lesson = running && trip === 'done' && !practice.current ? lessonOf(saved.taught, game) : null; // never over the menu: nobody calls until you are at your console
  const hint = flash.kind === 'wrong-arrow' ? 'Wrong arrow. Start the code again.'
    : active.entered.length ? 'Keep going.' : lesson === 'enter' ? 'Use the arrow pad below.' : 'Know it? Tap its tile. Or enter the code.';

  // Said once: not again after a pause.
  const taught = useRef('');
  useEffect(() => {
    const now = `${game.seed}.${game.activeId}.${lesson}`;
    if (!running || !lesson || taught.current === now) return;
    taught.current = now;
    teach(lesson);
  }, [running, lesson, game, game.activeId]);

  return (
    <main className={`console${running ? '' : ' covered'}${lesson ? ` learning learn-${lesson}` : ''}${trip !== 'dropping' && trip !== 'done' ? ' boarding' : ''}${(game.homeward || game.pickup) && trip === 'done' ? ' homeward' : ''}${game.pickup?.phase === 'code' ? ' coded' : ''}${game.rest !== null ? ' breather' : ''}${game.lift ? ' lifting' : ''}${trip === 'dropping' ? ' away' : ''}${game.away ? ' away' : ''}${game.drill || game.rearm ? ' drilling' : ''}${game.wire ? ' wiring' : ''}${game.mines ? ' mining' : ''}${game.clone ? ' waking' : ''}${game.pack ? ' packing-up' : ''}${game.pedal ? ' cycling-on' : ''}${game.stink ? ' stinking-on' : ''}${game.core ? ' coring-on' : ''}${game.fluid ? ' warping-on' : ''}${game.spin ? ' spinning-on' : ''}${game.fold ? ' folding-on' : ''}${game.fling ? ' flinging-on' : ''}${game.sheet ? ' catching-on' : ''}${game.cram ? ' cramming-on' : ''}${game.zero ? ' zeroing-on' : ''}${game.prism ? ' aligning-on' : ''}${game.sew ? ' sewing-on' : ''}${game.spear ? ' spearing-on' : ''}${game.pump ? ' pumping-on' : ''}${game.cigar ? ' lighting-on' : ''}${game.bell ? ' ringing-on' : ''}${game.tray ? ' traying-on' : ''}${game.jet ? ' jetting-on' : ''}${game.glow ? ' glowing-on' : ''}${game.curl ? ' curling-on' : ''}${game.latch ? ' latching-on' : ''}${game.hush ? ' hushing-on' : ''}${game.parry ? ' parrying-on' : ''}${game.wash ? ' washing-on' : ''}${game.dodge ? ' dodging-on' : ''}${game.ferry ? ' ferrying-on' : ''}${game.feed ? ' feeding-on' : ''}${game.seek ? ' seeking-on' : ''}${game.stow ? ' stowing-on' : ''}${game.race ? ' racing-on' : ''}${game.confetti ? ' snipping' : ''}${game.stash ? ' smoking-on' : ''}${game.flyby ? ' showing-off' : ''}${game.frank ? ' franking' : ''}${game.run?.kind === 'ems' ? ' tuning' : ''}${game.errorLeft ? ' crashed' : ''}`}>
      <Bridge game={game} paused={!running && trip !== 'ready' && trip !== 'falling' && trip !== 'home'} leaving={trip === 'falling'} silent={game.homeward || !!game.pickup || trip === 'ready' || trip === 'falling'} early={trip !== 'done' && !lost} clip={clip.current} view={view} pulse={pulse} onStage={setStage} onOpening={setOpening} onHeard={play} onBuilt={built} />
      <div className="deck" aria-hidden="true" />
      <header>
        <h1>Ship Master</h1>
        <button type="button" onClick={openCodes}>Codes</button>
        <button type="button" aria-pressed={!saved.mute} onClick={sound}>
          {saved.mute ? 'Sound off' : 'Sound on'}
        </button>
        <button type="button" onClick={() => setSheet('paused')}>Pause</button>
      </header>

      {(trip === 'ready' || trip === 'dropping' || trip === 'falling') && (
        <section className="launch" aria-label="Launch">
          <ul>{LANDING.map(({ name, id }, i) => <li key={name} className={`p${i + 1}`}><b>{id}</b><span>{name}</span></li>)}</ul>
          <button type="button" autoFocus onClick={launch} disabled={trip !== 'ready'}>Launch</button>
        </section>
      )}
      <nav className="requests" aria-label="Requests">
        {game.requests.map((r) => {
          const s = byId.get(r.stratagemId)!;
          return (
            // Switches on touch: right after a flick of the rack, phones can swallow the click.
            <button key={r.id} type="button" className={`chip ${colorOf(s)}`} aria-pressed={r.id === active.id}
              onPointerDown={() => game.work(r.id)} onClick={() => game.work(r.id)}>
              <span className="who">{r.diver}</span>
              <span className="code">{s.code.map((a, i) => <ArrowGlyph key={i} dir={a} />)}</span>
            </button>
          );
        })}
      </nav>

      {game.pickup && trip === 'done' && <p className="onetime" aria-hidden="true" />}
      {game.pickup && trip === 'done' && <PickupTalk game={game} pickup={game.pickup} />}

      <div className="window" ref={view}>
        {trip !== 'away' && trip !== 'jumping' && trip !== 'falling' && !practice.current && <MissionBar game={game} brief={trip === 'ready' || trip === 'dropping'} />}
        {game.homeward && !game.pickup && !game.away && !game.debrief && trip === 'done' && <p className="achieved" role="status"><b>{game.mission.goal.done}!</b><span>{game.mission.earned.toLocaleString('en-US')} slips earned. Time to bring them home.</span></p>}
        {pick?.correct && !game.away && !game.homeward && !practice.current && (
          <p key={pick.requestId} className="result good" role="status">
            {(game.lastCore?.requestId === pick.requestId && game.lastCore.end === 'boom') || (game.lastLoad?.requestId === pick.requestId && game.lastLoad.haul?.end === 'boom')
              ? <><b>{byId.get(pick.pickedId)!.name}</b> went off on board. This is ship no. {game.ships}, and {pick.diver} is still waiting</>
              : game.lastRun?.requestId === pick.requestId
              ? <><b>{report(game.lastRun)[0]}</b>{report(game.lastRun)[1]}</>
              : <><b>{byId.get(pick.pickedId)!.name}</b>{byId.get(pick.pickedId)!.pod ? ' pod away to ' : ' for '}{pick.diver}, {game.lastLoad?.requestId === pick.requestId ? packing(game.lastLoad) : game.lastDrill?.requestId === pick.requestId ? schooling(game.lastDrill) : game.lastWire?.requestId === pick.requestId ? charged(game.lastWire) : game.lastMines?.requestId === pick.requestId ? mining(game.lastMines) : game.lastClone?.requestId === pick.requestId ? wokenAs(game.lastClone) : game.lastPack?.requestId === pick.requestId ? packedUp(game.lastPack) : game.lastPedal?.requestId === pick.requestId ? lasting(game.lastPedal) : game.lastConfetti?.requestId === pick.requestId ? partied(game.lastConfetti) : game.lastCore?.requestId === pick.requestId ? sentWith(game.lastCore) : game.lastStink?.requestId === pick.requestId ? smelling(game.lastStink) : game.lastZero?.requestId === pick.requestId ? sighted(game.lastZero) : game.lastPrism?.requestId === pick.requestId ? straightened(game.lastPrism) : game.lastFluid?.requestId === pick.requestId ? warping(game.lastFluid) : game.lastSpin?.requestId === pick.requestId ? turning(game.lastSpin) : game.lastFold?.requestId === pick.requestId ? stowed(game.lastFold) : game.lastFling?.requestId === pick.requestId ? sprung(game.lastFling) : game.lastSheet?.requestId === pick.requestId ? caught(game.lastSheet) : game.lastCram?.requestId === pick.requestId ? crammed(game.lastCram) : game.lastSew?.requestId === pick.requestId ? sewn(game.lastSew) : game.lastSpear?.requestId === pick.requestId ? gassed(game.lastSpear) : game.lastPump?.requestId === pick.requestId ? fueled(game.lastPump) : game.lastCigar?.requestId === pick.requestId ? mannered(game.lastCigar) : game.lastBell?.requestId === pick.requestId ? hammered(game.lastBell) : game.lastJet?.requestId === pick.requestId ? renamed(game.lastJet) : game.lastCurl?.requestId === pick.requestId ? lifted(game.lastCurl) : game.lastLatch?.requestId === pick.requestId ? latched(game.lastLatch) : game.lastHush?.requestId === pick.requestId ? pacified(game.lastHush) : game.lastGlow?.requestId === pick.requestId ? contains(game.lastGlow) : game.lastTray?.requestId === pick.requestId ? fed(game.lastTray) : game.lastWash?.requestId === pick.requestId ? rinsed(game.lastWash) : game.lastParry?.requestId === pick.requestId ? shielded(game.lastParry) : game.lastDodge?.requestId === pick.requestId ? calmed(game.lastDodge) : game.lastFeed?.requestId === pick.requestId ? belted(game.lastFeed) : game.lastSeek?.requestId === pick.requestId ? schooled(game.lastSeek) : game.lastStow?.requestId === pick.requestId ? gunSent(game.lastStow) : game.lastRace?.requestId === pick.requestId ? trainedAs(game.lastRace) : game.lastStash?.requestId === pick.requestId ? sentAs(game.lastStash) : game.lastRearm?.requestId === pick.requestId ? restocked(game.lastRearm) : game.lastFlyby?.requestId === pick.requestId ? cheered(game.lastFlyby) : `${pick.seconds.toFixed(1)} s`}</>}
          </p>
        )}
        {lesson && <Lesson lesson={lesson} game={game} />}
      </div>

      <section key={game.pickup ? 'pickup' : game.rest !== null ? 'rest' : `r${active.id}`} className={`readout ${game.pickup ? 'pickup' : colorOf(byId.get(active.stratagemId)!)}`} aria-label="Computer">
        {game.pickup ? <PickupCode pickup={game.pickup} slip={flash.kind === 'wrong-arrow' ? flash.n : 0} /> : game.homeward ? (
          <div className="decoded"><div><strong>Mission done</strong><span>{game.mission.flown ? 'Everybody is on board.' : 'Waiting for their extraction code.'}</span></div></div>
        ) : game.rest !== null ? (
          <div className="standby"><i aria-hidden="true" /><div><strong>Stand by</strong><span>{game.drops.length ? 'Pod on its way down.' : 'Next call coming in.'}</span></div></div>
        ) : game.errorLeft ? (
          <div className="error" role="alert">
            <strong>Computer error</strong>
            <span>Wrong stratagem. Restarting.</span>
            <i style={{ animationDuration: `${SHARED.errorSeconds}s` }} />
          </div>
        ) : decoded ? (
          <div className="decoded">
            {iconFor(decoded) && <img src={iconFor(decoded)} alt="" />}
            <div>
              <strong>{decoded.name}</strong>
              <span>{game.mission.loan === decoded.id ? 'Code accepted. A free try.' : 'Code accepted.'}</span>
            </div>
          </div>
        ) : (
          <>
            <div key={flash.kind === 'wrong-arrow' ? flash.n : 'ok'} className={`arrows${flash.kind === 'wrong-arrow' ? ' shake' : ''}`}>
              {byId.get(active.stratagemId)!.code.map((a, i) => (
                <span key={i} className={i < active.entered.length ? 'in' : i === active.entered.length ? 'next' : ''}><ArrowGlyph dir={a} /></span>
              ))}
            </div>
            <span className="hint">{hint}</span>
          </>
        )}
      </section>

      <Rack ref={rack} bring={lesson === 'find'} kit={game.mission.kit} news={saved.unused} loan={game.mission.loan} litId={help === 'light-tile' && !game.homeward && !game.pickup ? active.decodedId : null} stamp={stamp} onLock={(id) => game.lock(id)} />

      <Pad onArrow={arrow} pick={decoded && !game.errorLeft && !game.homeward && !game.pickup ? (help === 'light-tile' ? 'Now tap the lit stratagem' : 'Now tap the stratagem in the rack') : null} next={lesson === 'enter' ? byId.get(active.stratagemId)!.code[active.entered.length] : undefined} dimmed={game.pickup ? game.pickup.phase !== 'code' : game.rest !== null || !!decoded || game.errorLeft > 0 || game.homeward} />
      {game.pickup && trip === 'done' && <Hotline pickup={game.pickup} onCall={() => game.callFrank()} />}

      <dl className="tally">
        <div className="money"><dt>Slips</dt><dd><Purse total={purse} /></dd></div>
        <div className="picks"><dt>Right picks</dt><dd>{stats.correct}<small> of {stats.calls}</small></dd></div>
        <div className="pace"><dt>Average call</dt><dd>{stats.correct ? (stats.totalSeconds / stats.correct).toFixed(1) : '0.0'}<small> s</small></dd></div>
        <div><dt>Streak</dt><dd>{stats.streak}<small> best {saved.best[game.difficulty] ?? 0}</small></dd></div>
      </dl>
      {!slip?.practice && paper}

      {stage && <StrikeView game={game} field={stage.field} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <LoadView game={game} bay={stage.places.bay} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <CartView game={game} hall={stage.places.hall} bay={stage.places.bay} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <DrillView game={game} range={stage.places.range} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <WireView game={game} workshop={stage.places.workshop} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <MinesView game={game} silo={stage.places.silo} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <CloneView game={game} vat={stage.places.vat} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <PackView game={game} packing={stage.places.packing} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <PedalView game={game} gym={stage.places.gym} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <ConfettiView game={game} office={stage.places.office} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <FluidView game={game} lab={stage.places.lab} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <SpinView game={game} rotunda={stage.places.rotunda} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <FoldView game={game} yard={stage.places.yard} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <SewView game={game} room={stage.places.sewing} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <SpearView game={game} room={stage.places.pen} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <FerryView game={game} room={stage.places.ferry} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <CigarView game={game} room={stage.places.study} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <PumpView game={game} room={stage.places.pumproom} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <LatchView game={game} room={stage.places.springshop} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <HushView game={game} room={stage.places.commune} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <CurlView game={game} room={stage.places.irongym} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <GlowView game={game} room={stage.places.brightroom} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <JetView game={game} room={stage.places.testdeck} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <TrayView game={game} yard={stage.places.rocketyard} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <WashView game={game} bay={stage.places.washbay} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <ParryView game={game} room={stage.places.ring} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <DodgeView game={game} room={stage.places.testbay} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <BellView game={game} room={stage.places.midway} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <CramView game={game} room={stage.places.magazine} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <SeekView game={game} room={stage.places.proving} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <ZeroView game={game} room={stage.places.tunnel} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <PrismView game={game} room={stage.places.lightbench} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <FeedView game={game} benches={stage.places} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <StowView game={game} benches={stage.places} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <CatchView game={game} well={stage.places.well} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <FlingView game={game} gallery={stage.places.gallery} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <StinkView game={game} den={stage.places.den} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <RaceView game={game} raceway={stage.places.race} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <StashView game={game} room={stage.places.stash} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <CoreView game={game} armory={stage.places.armory} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <FlybyView game={game} airshow={stage.places.airshow} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <RearmView game={game} hangar={stage.places.hangar} paused={!running} onPause={() => setSheet('paused')} />}

      {stage && <FrankView game={game} cutaway={stage.places.frank} paused={!running} onPause={() => setSheet('paused')} />}
      {stage && <LiftView game={game} outside={!!opening} bay={stage.places.lift} paused={!running} onPause={() => setSheet('paused')} />}
      {trip === 'dropping' && clip.current && <DropView clip={clip.current} onDone={down} />}
      {trip === 'home' && <button type="button" className="home" autoFocus aria-label="Open the menu" onClick={() => setTrip('done')} />}
      {landed && (trip === 'home' || trip === 'done') && <div className="touchdown" aria-hidden="true" />}
      <div className={`opening${opening === true && game.away ? ' on' : ''}`} role="status">
        {opening === true && game.away && <OpeningCard id={practice.current ? played.current! : game.frank ? 'frank' : game.ferry ? 'ferry' : pick!.pickedId} why={game.rearm && usedUp(game.rearm.spent)} />}
      </div>
      {game.lift && (opening === 'dock' || opening === 'night') && <DockView onSkip={() => { if (stage) stage.skip = true; }} />}
      <div className={`blackout${game.lift && (opening === 'dark' || opening === 'night') ? ' on' : ''}`} aria-hidden="true">
        {game.lift && (opening === 'night' || opening === 'dock') && <Dial art={artOf('frank')} />}
      </div>
      <Captions />
      {slip?.practice && paper}
      {sheet && trip === 'done' && (
        <div className={`sheet ${sheet}${ftl && sheet === 'start' && !opened.current ? ' landing' : ''}`} role="dialog" aria-modal="true" aria-label={held ? 'New version ready' : sheet === 'codes' ? 'Codes' : sheet === 'shop' ? 'Stratagems' : sheet === 'debrief' ? 'Mission done' : 'Ship Master'}
          onPointerDownCapture={() => { touched.current = true; }} onClickCapture={(e) => { if (e.detail && !touched.current) { e.preventDefault(); e.stopPropagation(); } }}>
          {held ? (
            <div className="card update">
              <div className="title"><h2>New version ready</h2></div>
              <p>There is a newer Ship Master. Load it before your next mission. Your slips, your stratagems and your level all stay.</p>
              <button type="button" className="go" autoFocus disabled={updating} onClick={() => update(held)}><b>{updating ? 'Loading it…' : 'Update now'}</b></button>
              <div className="version">Version of {versionName()}</div>
            </div>
          ) : sheet === 'debrief' ? <Debrief game={game} loan={lent} owned={saved.owned} purse={saved.slips} level={saved.mission} open={saved.open} onLevel={(mission) => setSaved((s) => ({ ...s, mission }))} news={news} complete={Object.keys(SHOP).every((id) => offer(id, saved.owned, saved.open, saved.slips) === 'owned')} onShop={openShop} onNext={() => void start('next')}>{fresh}</Debrief> : sheet === 'shop' ? (
            <Shop slips={purse} owned={saved.owned} open={saved.open} game={practice.current ? game : null} played={practice.current ? played.current : null} canPlay={!!stage}
              back={shift ? 'Done' : 'Back to the menu'} onBack={leaveCodes} onTry={rehearse} onBuy={buy} />
          ) : sheet === 'codes' ? (
            <Codes game={practice.current ? game : null} played={played.current} level={saved.level} purse={purse} canPlay={!!stage}
              back={shift ? 'Back to the bridge' : 'Back to the menu'} onBack={leaveCodes} onPlay={rehearse} onLevel={(level) => setSaved((s) => ({ ...s, level }))}
              progress={{ slips: purse, bought: saved.owned.length, level: saved.open, mission: !!shift }} onReset={() => startOver(saved)} />
          ) : (
            <div className="card">
              <div className="title"><h2>{sheet === 'start' ? 'Ship Master' : recovered ? 'Welcome back' : 'Paused'}</h2>
                <Purse total={purse} /></div>
              {fresh}
              {sheet === 'start'
                ? <p>Your squad is down{ftl ? ` on ${ftl.planet.name}` : ''}: <b>{GOALS[orders.goal].order.toLowerCase()}</b>. {saved.open > 1 ? 'They are waiting for your call.' : 'They call for help in arrows. Know the code? Tap its tile. If not, enter it to see the answer. Missions pay slips, and slips buy new stratagems.'}</p>
                : <><p>{practice.current ? `You are playing ${nameOf(played.current!)} ${from.current === 'shop' ? 'to see if you like it' : 'from the Codes screen'}.` : `${recovered ? 'The game had to start over, but your mission is still on: ' : ''}${game.mission.goal.order}, ${Math.round(game.mission.progress * 100)}% done. This mission has earned ${stats.earned.toLocaleString('en-US')} requisition slips.`}</p><button type="button" className="go" onClick={resume}>Resume</button></>}
              {practice.current && sheet === 'paused' ? <button type="button" className="level quit" onClick={quit}><b>{from.current === 'shop' ? 'Back to the stratagems' : 'Back to the codes'}</b></button> : <>
                {sheet !== 'start' && <h3>Or start another mission</h3>}
                <LevelPick level={saved.mission} open={saved.open} onLevel={(mission) => setSaved((s) => ({ ...s, mission }))} />
                {sheet === 'start' && lent && <Loan id={lent} />}
                <button type="button" className={sheet === 'start' ? 'go begin' : 'level begin'} onClick={() => (sheet === 'paused' && game.mission.progress > 0 && !sure ? setSure(true) : void start('begin'))}><b>{sheet === 'start' ? 'Man your console' : sure ? 'Tap again to give this one up' : `Leave, and start level ${saved.mission}`}</b></button>
              </>}
              {sheet === 'start' && <div className="aside">
                <button type="button" data-shop onClick={openShop}><SlipMark />Buy stratagems{news && <i>New</i>}</button>
                <button type="button" data-codes onClick={openCodes}>Codes</button>
                <button type="button" data-sound aria-pressed={!saved.mute} onClick={sound}>{saved.mute ? 'Sound off' : 'Sound on'}</button>
              </div>}
              <SpeedLog />
              <div className="version">Version of {versionName()}</div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

/** The ship from outside, while Frank docks and the hangar is being built. A tap goes on, as soon as there is something to go to. */
function DockView({ onSkip }: { onSkip: () => void }) {
  const [asked, setAsked] = useState(false);
  return (
    <button type="button" className="docking" aria-label="Frank is docking. Tap to go on" onClick={() => { setAsked(true); onSkip(); }}>
      <b>Pelican-1 coming home</b><span>{asked ? 'Opening the hangar' : 'Four on board'}</span>
    </button>
  );
}

/** The loading sign. Its parts only turn and fade, which phones keep doing while the page itself is busy. */
const Dial = ({ art }: { art?: string }) => (
  <div className="dial" aria-hidden="true">
    <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="55" pathLength="60" /></svg>
    <svg viewBox="0 0 120 120"><path d="M60 14a46 46 0 0 1 46 46" /><path d="M60 106a46 46 0 0 1-46-46" /></svg>
    <img src={art} alt="" />
  </div>
);

/** Shown while the room of a mini-game is being built. */
function OpeningCard({ id, why }: { id: string; why?: string | null }) {
  return (
    <>
      <Dial art={artOf(id)} />
      <b>{nameOf(id)}</b>
      <span>{why || 'Warming up the monitor'}</span>
    </>
  );
}
