import type { FluidRun } from '../game/fluid';
import { MINE_PODS } from '../game/config';
import { LANDING } from '../game/squad';
import type { Game, GameEvent } from '../game/game';
import { HaulRun } from '../game/haul';
import { ClusterRun } from '../game/cluster';
import { EagleRun } from '../game/eagle';
import { ASKS } from '../game/feed';
import { GasRun } from '../game/gas';
import { HeavyRun } from '../game/heavy';
import { HORNS, SAD_HORN, hornSeconds } from '../game/horns';
import type { FerryRun } from '../game/ferry';
import { BOXES } from '../game/pack';
import { CANS } from '../game/stow';
import { MISSILES } from '../game/cram';
import { CASE } from '../game/spear';
import { LASTS } from '../game/pedal';
import { PelicanRun } from '../game/pelican';
import { RocketRun } from '../game/rockets';
import { StrafeRun } from '../game/strafe';
import { SmokeRun } from '../game/smoke';
import { PAIR, TUBES } from '../game/tray';
import type { StashRun } from '../game/stash';
import type { LessonId } from './Lesson';
import { CAST, LINES, NAMES, type Cast } from './lines';
import { line } from './mission';
import { unsaid } from './unsaid';
import { clipSeconds } from './clips';
import { honk, playVoice, warmHorns } from './sound';

/** Chatter fills a silence, talk waits its turn, and an alert cuts in. */
const enum Rank { Chatter, Talk, Alert }
const EMPLACED = new Set(['hmg', 'battlement', 'antitank']); // the big guns
const HUSH = 2.2; // seconds of quiet before anyone makes small talk
const STALE = 4; // a line that had to wait longer than this is no longer worth saying

export interface Caption { who: Cast; name: string; text: string; n: number }
interface Line { caption: Caption; /** Whatever is on the screen shows the words itself. */ shown: boolean; what: string; file: string; rank: Rank; asked: number }

let current: { line: Line; stop: () => void; timer: number } | null = null;
let queue: Line[] = [];
let quietSince = -9;
let count = 0;
let show: (c: Caption | null) => void = () => {};
const said = new Map<string, number>(); // the last one used in each group, so nobody repeats themselves
const clock = () => performance.now() / 1000;

const by = (name: string) => CAST[name];

/** Where captions go. */
export function onCaption(f: (c: Caption | null) => void): () => void { show = f; return () => { show = () => {}; }; }

const busy = () => !!current || queue.length > 0 || clock() - quietSince < HUSH;
function say(who: Cast, what: string, rank = Rank.Talk, only?: number, shown = false): void {
  const lines = (LINES[who] as Record<string, string[]>)[what], key = `${who}-${what}`;
  if (rank === Rank.Chatter && busy()) return;
  const last = said.get(key) ?? -1, pick = only ?? (lines.length < 2 ? 0 : last < 0 ? Math.floor(Math.random() * lines.length) : (last + 1 + Math.floor(Math.random() * (lines.length - 1))) % lines.length);
  said.set(key, pick);
  const line: Line = { caption: { who, name: NAMES[who], text: lines[pick], n: ++count }, shown, what, file: `${key}-${pick}`, rank, asked: clock() };
  if (rank === Rank.Alert) { queue = []; cut(); }
  queue.push(line);
  if (!current) next();
}

let flight: FerryRun | null = null; // the new extraction that is on now,
const spoken = new Set<string>(); // and what has been said on it
/** On a flight no line comes twice. And with `topic`, somebody says something about this only once. */
function once(run: FerryRun, who: Cast, what: string, rank = Rank.Talk, only?: number, topic = false): void {
  if (run !== flight) { flight = run; spoken.clear(); }
  if (rank === Rank.Chatter && busy()) return;
  const key = `${who}-${what}`, pick = unsaid(spoken, key, (LINES[who] as Record<string, string[]>)[what].length, said.get(key) ?? Math.floor(Math.random() * 9), only, topic);
  if (pick < 0) return;
  spoken.add(`${key}-${pick}`); say(who, what, rank, pick);
}

function cut(): void {
  if (!current) return;
  clearTimeout(current.timer);
  current.stop();
  current = null;
}

function next(): void {
  const line = queue.shift();
  if (!line) { quietSince = clock(); show(null); return; }
  if (clock() - line.asked > STALE) return next();
  show(line.shown ? null : line.caption);
  const { file } = line;
  const now: NonNullable<typeof current> = current = { line, stop: () => {}, timer: 0 };
  now.stop = playVoice(file, () => { if (current === now) now.timer = window.setTimeout(() => { current = null; next(); }, clipSeconds(file) * 1000 + 120); }); // the time runs from the first word, which may have to come from afar
}

/** Nobody starts another line. With `now`, whoever is talking stops too: the game was paused. */
export function hush(now: boolean): void { hushes++; queue = []; if (now) { cut(); show(null); stopHorn(); } }

let turned = 0; // the Eagle run in which she has already lined up on the beacon
let seated = 0; // the delivery in which the driver of a tank has already said something
let hurt = 0; // the delivery in which Frank has already complained about the holes
let explained: Game | null = null; // the game in which the ship has already said what the port is for
let flown: Game | null = null; // the game in which she has already flown

let checked = 0; // how often the ship has had to look up whether it has smoke
/** For the smoke desk: says something a moment later, if it is still about the same thing. */
function soon(game: Game, stash: StashRun, seconds: number, f: () => void): void { const before = hushes; setTimeout(() => { if (hushes === before && game.stash === stash) f(); }, seconds * 1000); }
/** The same on the Strafing Run. */
function after(game: Game, run: StrafeRun, seconds: number, f: () => void): void { const before = hushes; setTimeout(() => { if (hushes === before && game.run === (run as unknown)) f(); }, seconds * 1000); }

/** The same for the lab. */
function soonest(game: Game, fluid: FluidRun, seconds: number, f: () => void): void { const before = hushes; setTimeout(() => { if (hushes === before && game.fluid === fluid) f(); }, seconds * 1000); }

const met = new Set<string>(); // the dogs that the ship has already introduced

let told = ''; // what Frank last said he was up to, and on which flight
let stopHorn: () => void = () => {};
let hushes = 0; // so that nothing planned before a pause goes off after it
let horn = Math.floor(Math.random() * HORNS.length);

/** Whether the Pelican brings something with a horn. */
const drives = (run: Game['run']): run is PelicanRun => run instanceof PelicanRun && !run.make.walks && !run.make.crew;

/** Does something later, unless the game was paused or this strike is over by then. */
function later(game: Game, seconds: number, f: () => void): void {
  const { run } = game, before = hushes;
  setTimeout(() => { if (hushes === before && game.run === run) f(); }, seconds * 1000);
}

/** The FRV shows off its new horn, and Frank waits for it before he says his part. */
function toot(game: Game, wait: number, broken = false): void {
  const run = game.run as PelicanRun;
  if (!broken) horn = (horn + 1 + Math.floor(Math.random() * (HORNS.length - 1))) % HORNS.length; // never the same one twice in a row
  const remark = horn, is = broken ? SAD_HORN : HORNS[horn];
  later(game, wait, () => {
    run.horn = { is, at: run.time };
    stopHorn = honk(is);
    later(game, hornSeconds(is) + 0.15, () => {
      if (broken) return say('frank', 'drophornok', Rank.Alert);
      say('frank', 'drophonk', Rank.Alert, remark);
      const driver = run.divers.find((d) => d.aboard);
      if (driver) say(by(driver.name), 'ride');
    });
  });
}

/** Says a line that the screen shows by itself. */
function read({ who, what, i }: ReturnType<typeof line>): void { say(who, what, Rank.Alert, i, true); }

/** The ship explains the desk to a new player. The words are on the screen, a bit shorter. */
export function teach(lesson: LessonId): void { say('ship', `learn${lesson}`, lesson === 'skip' ? Rank.Talk : Rank.Alert, 0, true); }

/** Who has something to say about what just happened. */
export function comment(e: GameEvent, game: Game): void {
  const { run, lastPick: pick } = game;
  switch (e) {
    case 'locked-wrong': say('ship', 'wrong', Rank.Alert); return say(by(pick!.diver), 'wrong');
    case 'locked-right':
      if (game.away) return begin(game);
      if (game.rest !== null) return; // first whoever gets this
      return say(by(game.active.diver), 'call', Rank.Chatter);
    case 'next-call': return say(by(game.active.diver), 'call');
    case 'extract-call': return read(line(by(game.pickup!.diver), 'home', 0));
    case 'extract-ready': return read(line(by(game.pickup!.diver), 'beacon', 0));
    case 'pickup-yes': return read(line('frank', 'fetch', game.seed));
    case 'fined': return say('ship', 'fined', Rank.Alert);
    case 'landed': {
      const hated = game.landed!.grudges;
      if (hated.length) return say(by(hated.includes(pick!.diver) ? pick!.diver : hated[0]), 'turret');
      if (game.landed!.fresh) return; // they talked all the way down
      if (pick?.correct && game.landed?.requestId === pick.requestId) {
        if (game.landed.packing) return say(by(pick.diver), game.landed.packing.stowaway ? 'packer' : game.landed.packing.boxes < BOXES ? 'short' : 'supply');
        if (game.landed.belt?.belt === 'maxigun') { const { gaps, junk, duds } = game.landed.belt; return say(by(pick.diver), gaps + duds > 12 ? 'short' : gaps + duds + junk.length ? 'thanks' : 'gungood'); }
        if (game.landed.belt && pick.diver === 'Almo') { const { gaps, junk, duds } = game.landed.belt; return junk.length ? say('almo', 'beltjunk', Rank.Talk, junk[0]) : duds ? say('almo', 'beltduds') : say('almo', gaps ? 'beltholes' : 'beltgood'); }
        if (game.landed.scope) { const { dialed, distances } = game.landed.scope; return say(by(pick.diver), dialed === distances ? 'scoped' : dialed < 2 ? 'crooked' : 'thanks'); }
        if (game.landed.jet) return say(by(pick.diver), 'hopped');
        if (game.landed.hush) return say(by(pick.diver), game.landed.hush.peace * 2 < game.landed.hush.total ? 'thanks' : 'mellow');
        if (game.landed.curl) return say(by(pick.diver), 'missiles');
    if (game.landed.latch) return say(by(pick.diver), game.landed.latch.locks * 2 < game.landed.latch.total ? 'thanks' : 'rails');
        if (game.landed.glow) return say(by(pick.diver), game.landed.glow.gulps * 2 < game.landed.glow.total ? 'thanks' : 'starlight');
        if (game.landed.trays) return say(by(pick.diver), pick.diver === 'UncleBob' ? 'milkgone' : 'thanks');
        if (game.landed.light) { const { aligned, rounds } = game.landed.light; return say(by(pick.diver), aligned === rounds ? (pick.pickedId === 'lasersentry' ? 'beamgood' : 'lasergood') : aligned < 2 ? 'laserbad' : 'thanks'); }
        if (game.landed.wash) return say(by(pick.diver), 'hovered');
        if (game.landed.parry) return say(by(pick.diver), game.landed.parry.stopped * 2 < game.landed.parry.total ? 'thanks' : 'walled');
        if (game.landed.spears) return say(by(pick.diver), game.landed.spears.spears < CASE - 3 ? 'short' : 'speargood');
        if (game.landed.stow && game.landed.stow.cans < CANS) return say(by(pick.diver), 'short');
        if (game.landed.gas) return say(by(pick.diver), game.landed.gas.fill > 0.4 ? 'smelly' : 'airy');
        if (game.landed.dog) return say(by(pick.diver), game.landed.dog.good ? 'gooddog' : 'baddog');
        if (game.landed.fluid) return say(by(pick.diver), game.landed.fluid.loads > 1 ? 'warped' : 'short');
        if (game.landed.shield) return say(by(pick.diver), game.landed.shield.charge > LASTS * 0.6 ? 'bubble' : 'flicker');
        if ((game.landed.missing.length || game.landed.gaps > 12)) return say(by(pick.diver), 'short');
        if (pick.pickedId === 'autocannonsentry') return say(by(pick.diver), 'longgun');
        if (pick.pickedId === 'trueflag') return say(by(pick.diver), 'flag');
        if (pick.pickedId === 'hellbomb') return game.landed.dud ? say(by(pick.diver), 'short') : undefined; // a good one they have already cheered on its way down
        if (pick.pickedId === 'portablehellbomb') return say(by(pick.diver), game.landed.beeping ? 'beeping' : 'hellbomb');
        if (EMPLACED.has(pick.pickedId)) return say(by(pick.diver), 'biggun');
        if (pick.pickedId === 'tesla') return say(by(pick.diver), game.landed.weak ? 'weak' : 'tower');
      }
      if (pick?.correct) say(by(pick.diver), game.landed && game.landed.stratagemId in MINE_PODS ? game.landed.stratagemId : 'thanks');
      return;
    }
    case 'solo': return say('ship', 'solo', Rank.Alert);
    case 'trained': { const r = game.drill!.result; return say('ship', r.grudges.length ? 'grudge' : r.unknown.length || !r.taught ? 'dunce' : 'trained', Rank.Alert); }
    case 'zap': { // it says so the first two times, and then leaves you to it
      const burnt = game.wire!.zaps.filter((z) => z.by === 'live').length;
      if (burnt < 3 && game.wire!.zaps.at(-1)!.by === 'live') say('ship', burnt > 1 ? 'relive' : 'live');
      return;
    }
    case 'mast-up': { const r = game.wire!.result; return say('ship', r.wired < r.total ? 'lowpower' : r.zaps > 2 ? 'smoking' : 'charged', Rank.Alert); }
    case 'hatch': if (game.cart instanceof HaulRun) return game.cart.end === 'sent' ? say('ship', game.cart.result.missing.length ? 'unpacked' : 'bombsent', Rank.Alert) : undefined;
      return say('ship', (game.load ?? game.cart)!.result.missing.length ? 'unpacked' : 'packed', Rank.Alert);
    case 'mine-dropped': return say('crew', 'dropped', Rank.Chatter);
    case 'mines-shut': return say('ship', game.mines!.result.seconds === null ? 'unpacked' : 'packed', Rank.Alert);
    case 'memory-up': if (explained === game || game.clone!.at) return;
      explained = game;
      return say('ship', 'oxygen');
    case 'memory-bad': return say('ship', 'secret', Rank.Alert);
    case 'forgot-good': return say('ship', 'useful', Rank.Alert);
    case 'clone-done': return say('ship', { fine: 'woken', blank: 'patchy', knows: 'remembers' }[game.clone!.result.mind], Rank.Alert);
    case 'pod-away': { // whoever is new talks on the way down: by the landing the next mini-game may have begun
      if (!game.clone) return; // other pods go with this too
      const { fallen, mind } = game.clone.result;
      return say(by(fallen), mind === 'fine' ? 'reborn' : mind);
    }
    // The packer only talks over the first box, and then not again until the pod is shut: with four boxes it got too much.
    case 'lid-on': return game.pack!.box ? undefined : say('crew', 'fits'); // after the ship has said what it is
    case 'bonk': return game.pack!.box ? undefined : say('crew', 'bonk', Rank.Alert);
    case 'lid-pop': return game.pack!.box ? undefined : say('crew', 'lidpop', Rank.Alert);
    case 'supplies-away': {
      const { stowaway, boxes } = game.pack!.result;
      if (stowaway) { say('crew', 'aboard', Rank.Alert); return say('ship', 'stowaway'); }
      return boxes < BOXES ? say('ship', 'unpacked', Rank.Alert) : say('crew', 'shut', Rank.Alert);
    }
    case 'race-lamp': return !current && game.race!.time < 1.5 ? say('crew', 'racego', Rank.Alert, 1) : undefined; // its "Go!" is right on time
    case 'race-go': return current ? undefined : say('crew', 'racego', Rank.Alert, 0);
    case 'overtake': return game.race!.place === 1 ? say('crew', 'racefast', Rank.Chatter) : undefined;
    case 'dog-bump': return say('crew', 'racebump', Rank.Chatter);
    case 'crew-duck': return say('crew', 'hey', Rank.Chatter, 2); // the others are about a cart
    case 'laundry': return say('crew', 'racepants', Rank.Alert);
    case 'race-done': return game.race!.place === 1 ? say('crew', 'racewin', Rank.Alert) : game.race!.place === 5 ? say('crew', 'racelast', Rank.Alert) : undefined;
    case 'dog-docked': return current ? undefined : say('ship', game.race!.result.good ? 'dogtrained' : 'doghalf', Rank.Alert);
    case 'race-late': return say('ship', 'doghalf', Rank.Alert);
    case 'wind-up': return game.pedal!.throws.length === 1 ? say('crew', 'wrench') : undefined;
    case 'blocked': { // now and then, and always if he was still complaining about the last one
      const stale = ['clonk', 'popped'].includes(current?.line.what ?? '');
      return stale || game.pedal!.result.stopped % 2 === 0 ? say('crew', 'blocked', Rank.Alert) : undefined;
    }
    case 'clonk': return say('crew', 'clonk', Rank.Alert);
    case 'bubble-pop': return say('crew', 'popped', Rank.Alert);
    case 'pin-out': return say('crew', 'grenade', Rank.Alert);
    case 'blast-held': return say('crew', 'unhurt', Rank.Alert);
    case 'blast-in': return say('crew', 'toasted', Rank.Alert);
    case 'relay-away': { const { charge } = game.pedal!.result; return say('ship', !charge ? 'noshield' : charge < LASTS ? 'halfshield' : 'shielded'); }
    case 'vote-lost': return game.confetti!.lost === 1 ? say('ship', 'uncounted', Rank.Alert) : undefined;
    case 'vote-twice': return game.confetti!.twice === 1 ? say('ship', 'twice') : undefined;
    case 'pin-gone': return say('crew', 'crampin', Rank.Alert);
    case 'grenade-helmet': return say('crew', 'crambonk', Rank.Chatter);
    case 'crew-slips': return say('crew', 'cramslip', Rank.Alert);
    case 'missile-early': return say('crew', 'cramearly', Rank.Alert);
    case 'floor-bang': return say('crew', 'crambang', Rank.Alert);
    case 'cone-clean': return say('crew', 'cramclean', Rank.Chatter);
    case 'rack-up': return say('crew', 'cramgo', Rank.Talk);
    case 'jet-go': return say('crew', 'jetgo', Rank.Talk);
    case 'jet-lost': return say('crew', 'jetlost', Rank.Alert);
    case 'jet-dead': return say('crew', 'jetdead', Rank.Alert);
    case 'jet-splash': return game.jet!.falls === 1 ? say('gary', 'wetpaint', Rank.Alert) : undefined; // after that he only looks
    case 'jet-late': return say('crew', 'jetlate', Rank.Alert);
    case 'jet-boxed': return say('crew', 'jetnew', Rank.Alert);
    case 'jet-told': return say('ship', game.jet!.result.home ? 'jetgood' : 'jetbad');
    case 'hush-out': return game.hush!.peace === 0 && game.hush!.upsets === 0 ? say('crew', 'hushout', Rank.Talk) : undefined;
    case 'hush-bang': { const n = game.hush!.upsets; return n === 1 || n === 3 || n === 6 ? say('crew', 'hushbang', Rank.Alert, n === 1 ? 0 : n === 3 ? 1 : 2) : undefined; } // not every time
    case 'hush-zap': { const n = game.hush!.upsets; return n === 1 || n === 4 ? say('crew', 'hushzap', Rank.Alert, n === 1 ? 0 : 1) : undefined; }
    case 'hush-sneeze': return game.hush!.peace < 4 ? say('crew', 'hushsneeze', Rank.Talk) : undefined;
    case 'hush-guns': return game.hush!.peace < 4 ? say('crew', 'hushguns', Rank.Talk) : undefined;
    case 'hush-half': return say('crew', 'hushhalf', Rank.Talk);
    case 'hush-last': return say('crew', 'hushlast', Rank.Talk);
    case 'hush-done': return say('crew', 'hushdone', Rank.Alert);
    case 'hush-late': return say('crew', 'hushlate', Rank.Alert);
    case 'hush-told': return say('ship', game.hush!.good ? 'hushgood' : 'hushbad');
    case 'curl-bonk': { const r = game.curl!; if (r.slips > 1 && r.slips % 3) return; return say('crew', 'curlbonk', Rank.Alert, r.set); } // not every time
    case 'curl-cheat': return game.curl!.slips < 2 ? say('crew', 'curlhalf', Rank.Talk) : undefined;
    case 'curl-half': return game.curl!.set ? say('crew', 'curlpump', Rank.Talk) : undefined;
    case 'curl-swap': return say('crew', 'curlswap', Rank.Alert);
    case 'curl-late': return say('crew', 'curllate', Rank.Alert);
    case 'curl-pose': return game.curl!.late ? undefined : say('crew', 'curlpose', Rank.Alert);
    case 'curl-yell': return say('brasch', 'commandos', Rank.Alert);
    case 'curl-lie': return say('crew', 'curllie', Rank.Alert);
    case 'curl-told': return say('ship', game.curl!.count * 2 < game.curl!.total ? 'curlbad' : 'curlgood');
    case 'latch-lock': return game.latch!.locks === 1 ? say('crew', 'railclick', Rank.Talk) : undefined;
    case 'latch-miss': { const n = game.latch!.misses; return n === 1 || n === 3 || n === 6 ? say('crew', 'railbonk', Rank.Alert, n === 1 ? 0 : n === 3 ? 1 : 2) : undefined; } // not every time
    case 'latch-half': return say('crew', 'railbook', Rank.Talk);
    case 'latch-last': return say('crew', 'raillast', Rank.Talk);
    case 'latch-done': return say('crew', 'raildone', Rank.Alert);
    case 'latch-late': return say('crew', 'raillate', Rank.Alert);
    case 'latch-told': return say('ship', game.latch!.good ? 'railgood' : 'railbad');
    case 'glow-snap': return game.glow!.snaps < 3 ? say('crew', 'glowsnap', Rank.Alert, game.glow!.snaps - 1) : undefined; // after that they know
    case 'glow-gulp': return game.glow!.gulps < 3 ? say('crew', 'glowgulp', Rank.Talk, game.glow!.gulps - 1) : undefined;
    case 'glow-late': return say('crew', 'glowlate', Rank.Alert);
    case 'glow-dark': say('gary', 'dark', Rank.Alert); return say('crew', 'glowhat', Rank.Talk);
    case 'glow-told': { const { gulps, total } = game.glow!.result; return say('ship', gulps === total ? 'glowgood' : 'glowbad'); }
    case 'milk-gone': return game.tray!.hit ? undefined : say('crew', 'traymilk', Rank.Talk);
    case 'food-fire': return game.tray!.rockets === TUBES - PAIR ? say('crew', 'traylunch', Rank.Alert) : undefined;
    case 'tray-dry': return game.tray!.loaded < 2 && !game.tray!.hit ? say('crew', 'traydry', Rank.Chatter) : undefined;
    case 'locker-out': { const n = game.tray!.blasts.length; return n < 4 ? say('crew', 'trayblast', Rank.Alert, n - 1) : undefined; } // after that they say nothing any more
    case 'trays-done': return say('crew', 'traydone', Rank.Alert);
    case 'late-bot': return say('crew', 'trayoh', Rank.Alert);
    case 'locker-in': return game.tray!.encore ? say('crew', 'traylast', Rank.Alert) : undefined;
    case 'trays-told': { const { down, total } = game.tray!.result; return say('ship', down === total ? 'traysgood' : 'traysbad'); }
    case 'washer-lands': { const n = game.wash!.falls; return n < 3 ? say('crew', 'washfall', Rank.Alert, n - 1) : undefined; } // after that they say nothing any more
    case 'eagle-by': return say('crew', 'washeagle', Rank.Alert);
    case 'noses-off': return game.wash!.open ? say('crew', 'washnose', Rank.Alert) : undefined;
    case 'wash-yell': hush(true); return say('crew', 'washyell', Rank.Alert);
    case 'wash-loose': hush(true); return say('crew', 'washloose', Rank.Alert);
    case 'wash-told': { const { panes, total } = game.wash!; return say('ship', panes === total ? 'washgood' : 'washbad', Rank.Talk); }
    case 'parry-ow': { const g = game.parry!, v = g.volleys.filter((q) => q.hitAt.length).pop()!, gun = v.guns[0]; return g.volleys.some((q) => q !== v && q.hitAt.length && q.guns[0] === gun) ? undefined : say('crew', 'parryow', Rank.Alert, gun); } // one line for each kind of gun
    case 'parry-sheet': return say('crew', 'parrysheet', Rank.Alert);
    case 'parry-lock': return say('crew', 'parrylock', Rank.Alert);
    case 'parry-boom': return hush(true);
    case 'parry-fetch': return say('crew', 'parryfetch', Rank.Alert);
    case 'parry-shut': return say('crew', 'parryokay', Rank.Talk);
    case 'parry-told': return say('ship', game.parry!.stopped * 2 < game.parry!.total ? 'parrybad' : 'parrygood', Rank.Talk);
    case 'dodge-hit': return game.dodge!.hits % 2 ? say('crew', 'dodgehit', Rank.Alert, (game.dodge!.hits - 1) / 2) : undefined; // every other ride
    case 'dodge-shave': return game.dodge!.shaves === 1 ? say('crew', 'dodgehat', Rank.Alert) : undefined;
    case 'dodge-lights': return say('crew', 'dodgelights', Rank.Alert);
    case 'dodge-reverse': return say('crew', 'dodgereverse', Rank.Alert);
    case 'dodge-fire': return game.dodge!.rounds === 1 ? say('crew', 'dodgefire', Rank.Alert) : undefined;
    case 'dodge-last': return say('crew', 'dodgelast', Rank.Alert);
    case 'dodge-stop': return game.dodge!.late ? undefined : say('crew', 'dodgeoff', Rank.Alert);
    case 'dodge-bonk': return say('crew', 'dodgebonk', Rank.Alert);
    case 'dodge-told': return say('ship', game.dodge!.late ? 'sentryplug' : 'sentrycalm', Rank.Talk);
    case 'bell-tap': return game.bell!.round === 0 && game.bell!.power < 0.3 && game.bell!.time < 4 ? say('crew', 'bellstart', Rank.Chatter) : undefined;
    case 'bell-top': { const { swing, round } = game.bell!; return swing!.height > 0.9 ? (round ? say('crew', 'bellclose', Rank.Talk, round - 1) : undefined) : swing!.good < 0.2 ? undefined : say('crew', 'bellweak', Rank.Talk); }
    case 'bell-foot': return say('crew', 'bellfoot', Rank.Alert);
    case 'barrel-comes': return say('crew', 'bellbarrel', Rank.Alert);
    case 'charge-on': return say('crew', 'bellfit', Rank.Talk);
    case 'bell-duck': return say('crew', 'bellup', Rank.Alert);
    case 'bell-pod': return say('crew', 'bellpack', Rank.Talk);
    case 'bell-last': return say('crew', 'belllast', Rank.Alert);
    case 'hammer-away': if (!game.bell!.result.rang) return; say('crew', 'bellprize', Rank.Talk); return say('ship', 'noduck', Rank.Talk, said.get('crew-bellprize')); // and the computer has the answer
    case 'cigar-story': return say('brasch', 'story', Rank.Alert, game.cigar!.tale); // nothing stops him, not even his own hair on fire
    case 'singe': return game.cigar!.telling ? undefined : say('brasch', 'singed', Rank.Alert, Math.min(3, game.cigar!.singes) - 1);
    case 'cigar-lit': return game.cigar!.doneAt < Infinity ? say('brasch', 'lit', Rank.Alert) : undefined; // and then somebody cuts in
    case 'cigar-boom': return say('brasch', 'again', Rank.Alert);
    case 'draw-soon': return game.cigar!.breaths === 1 ? say('crew', 'cigarpull', Rank.Alert) : undefined;
    case 'foam-on': return say('crew', 'cigarfoam', Rank.Alert);
    case 'flame-learned': return say('brasch', 'learned', Rank.Alert);
    case 'sentry-sorry': return say('crew', 'cigarsorry', Rank.Talk);
    case 'cigar-late': return say('brasch', 'match', Rank.Alert);
    case 'foam-over': return say('crew', 'pumpfoam', game.pump!.telling ? Rank.Chatter : Rank.Alert); // nobody interrupts the general
    case 'tank-gurgle': return say('crew', 'pumpburp', Rank.Chatter);
    case 'tank-capped': return game.pump!.doneAt === Infinity && game.pump!.full === 1 ? say('crew', 'pumpfull', Rank.Chatter) : undefined;
    case 'pump-last': return say('crew', 'pumpclose', Rank.Alert);
    case 'brasch-tells': return say('brasch', 'story', Rank.Talk, game.pump!.tale);
    case 'brasch-talks': return say('brasch', 'walk', Rank.Talk);
    case 'brasch-comes': return say('crew', 'pumpsalute', Rank.Alert);
    case 'ash-safe': return say('brasch', 'clean', Rank.Alert);
    case 'floor-burns': return say('brasch', 'floor', Rank.Alert);
    case 'fumes-burn': return say('brasch', 'tanks', Rank.Alert);
    case 'fuel-away': return game.pump!.burnt === 'nothing' ? say('crew', 'pumpphew', Rank.Talk) : undefined;
    case 'cram-told': return say('ship', game.cram!.full === MISSILES ? 'cramfull' : 'cramhalf', Rank.Alert);
    case 'amr-plate': case 'amr-wall': return game.zero!.shots.filter((s) => s.station === game.zero!.station).length === 1 ? say('crew', 'amroff', Rank.Chatter, game.zero!.station) : undefined;
    case 'amr-bull': return game.zero!.dialed < 3 ? say('crew', 'amrhit', Rank.Talk, game.zero!.dialed - 1) : undefined;
    case 'amr-fluke': return say('crew', 'amrlucky', Rank.Chatter);
    case 'amr-gone': return say('crew', 'amrgone', Rank.Chatter);
    case 'amr-shield': return say('crew', 'amrshield', Rank.Alert);
    case 'amr-bulb': return say('crew', 'amrbulb', Rank.Alert);
    case 'amr-mug': return say('crew', 'amrmug', Rank.Alert);
    case 'amr-bell': return say('crew', 'amrbell', Rank.Alert);
    case 'amr-extinguisher': return say('crew', 'amrextinguisher', Rank.Alert);
    case 'amr-pipe': return say('crew', 'amrpipe', Rank.Alert);
    case 'amr-duck': return say('crew', 'amrduck', Rank.Alert);
    case 'zero-told': return say('ship', game.zero!.dialed === 3 ? 'zerogood' : 'zerobad', Rank.Alert);
    case 'prism-hit': return say('crew', 'prismhit', Rank.Talk, game.prism!.aligned - 1);
    case 'burnt-mug': return say('crew', 'prismmug', Rank.Alert);
    case 'burnt-cake': return say('crew', 'prismcake', Rank.Alert);
    case 'burnt-toaster': return say('crew', 'prismtoaster', Rank.Alert);
    case 'burnt-plant': return say('crew', 'prismplant', Rank.Alert);
    case 'burnt-crew': return say('crew', 'prismcrew', Rank.Alert);
    case 'prism-told': return say('ship', game.prism!.what === 'lasersentry' ? (game.prism!.aligned === 3 ? 'sentrygood' : 'sentrybad') : game.prism!.aligned === 3 ? 'prismgood' : 'prismbad', Rank.Alert);
    case 'sentry-looks': return say('crew', 'sentrylooks', Rank.Alert);
    case 'sew-snap': return say('crew', 'sewsnap', Rank.Alert);
    case 'seam-clean': return game.sew!.each.length === 2 ? say('crew', 'sewgood', Rank.Chatter) : undefined;
    case 'flag-ready': return say('ship', game.sew!.each.length < game.sew!.result.total ? 'flagtaped' : 'flagup', Rank.Alert);
    case 'stinky-feels': return game.spear!.looks.length === 1 ? say('crew', 'spearfelt', Rank.Alert) : undefined; // after that they know
    case 'stinky-looks': return game.spear!.stuck ? undefined : say('crew', 'spearlooks', Rank.Chatter);
    case 'stinky-kicks': return say('crew', 'spearkick', Rank.Alert);
    case 'stinky-blows': return say('crew', 'speardone', Rank.Alert);
    case 'spears-told': return say('ship', game.spear!.laid.length === CASE ? 'spearsfull' : 'spearshalf');
    case 'tag-friend': { const { oops } = game.seek!; if (!oops) return; return oops.fake && oops.diver ? say('crew', 'seekbox', Rank.Alert) : oops.diver ? say(by(oops.who), 'notabot', Rank.Alert) : say('crew', 'seekours', Rank.Alert); }
    case 'tag-spy': return say('crew', 'seekspy', Rank.Chatter);
    case 'tag-suit': return say('crew', 'seeksuit', Rank.Chatter);
    case 'tag-mech': return say('crew', 'seekmech', Rank.Chatter);
    case 'friend-hit': return say('crew', 'seekhit', Rank.Alert);
    case 'exam-on': return say('crew', 'seekexam', Rank.Alert);
    case 'exam-ask': return say('crew', 'seekask', Rank.Chatter);
    case 'seek-told': return say('ship', game.seek!.confused.length ? 'seekmixed' : game.seek!.learned === game.seek!.total ? 'seekfull' : 'seekhalf', Rank.Alert);
    case 'link-in': return game.feed!.filled === ASKS ? say('almo', 'beltready') : undefined;
    case 'rounds-back': return game.feed!.tosses.filter((o) => o.what === 'dud').length === 1 ? say('crew', 'gunback') : undefined;
    case 'feed-faster': if (game.feed!.belt === 'maxigun') return say('crew', 'gunfaster', Rank.Alert, game.feed!.gear - 1);
      say('almo', 'beltnow', Rank.Alert, game.feed!.gear - 1); return game.feed!.gear === 2 ? say('crew', 'beltfaster') : undefined;
    case 'feed-gap': return say('crew', 'beltgap', Rank.Chatter);
    case 'link-dud': return game.feed!.tosses.filter((o) => o.what === 'dud').length === 1 ? say('crew', 'belttops') : undefined;
    case 'link-junk': return game.feed!.belt === 'maxigun' ? undefined : say('crew', 'beltlunch', Rank.Chatter); // Scott wants no lunch line at the Maxigun
    case 'stow-twist': { const { knots } = game.stow!; return knots % 3 === 1 ? say('crew', 'stowtwist', Rank.Alert, knots > 1 ? 1 : 0) : undefined; } // the first one and every third after it: more was too much for Scott
    case 'stow-tight': return game.stow!.tight === 1 ? say('crew', 'stowtight', Rank.Alert) : undefined;
    case 'stow-full': return game.stow!.can ? undefined : say('crew', 'stowfull', Rank.Alert);
    case 'stow-miscut': return say('crew', 'stowmiscut', Rank.Alert);
    case 'stow-told': { const { cans, short, long } = game.stow!.result; return cans < CANS ? say('ship', 'uncanned', Rank.Alert) : short || long ? undefined : say('ship', 'canned', Rank.Alert); }
    case 'shell-throw': return game.sheet!.things.length === 1 ? say('crew', 'sheetgo') : undefined;
    case 'shell-clonk': return say('crew', 'sheetclonk', Rank.Chatter);
    case 'shell-bang': return say('crew', 'sheetbang', Rank.Alert);
    case 'shell-zap': return say('crew', 'sheetzap', Rank.Alert);
    case 'shell-gas': return say('crew', 'sheetgas', Rank.Alert);
    case 'junk-in': return say('crew', 'sheetjunk', Rank.Alert);
    case 'chief-leans': return say('crew', 'sheetchief', Rank.Alert);
    case 'chief-saved': return say('crew', 'sheetsaved', Rank.Alert);
    case 'chief-splat': return say('crew', 'sheetsplat', Rank.Alert);
    case 'sheet-told': return say('ship', game.sheet!.shells === game.sheet!.total ? 'sheetfull' : 'sheethalf', Rank.Alert);
    case 'fuse-lit': return say('crew', 'fuselit', Rank.Alert);
    case 'party-away': return say('crew', 'election', Rank.Alert);
    case 'party-low': return say('ship', 'partylow', Rank.Alert);
    case 'party-burst': return game.confetti!.burst === 'high' ? undefined : say(by(game.confetti!.diver), 'confetti', Rank.Alert);
    case 'party-room': return say('crew', 'broom', Rank.Alert);
    case 'party-told': return say('ship', { good: 'partyup', low: 'partyup', high: 'partyhigh', room: 'partyroom' }[game.confetti!.burst!]);
    case 'sneeze-coming': return say('crew', 'fluidsneeze', Rank.Alert);
    case 'guns-coming': return say('crew', 'fluidguns', Rank.Alert, game.fluid!.shocks.filter((s) => s.kind === 'guns').length > 1 ? 1 : 0);
    case 'drop-red': return say('crew', 'fluidmad', Rank.Alert);
    case 'thing-gone': return say('crew', 'fluidgone');
    case 'drop-pop': { const { to } = game.fluid!.pops.at(-1)!; return to ? soonest(game, game.fluid!, 0.75, () => say('crew', 'fluidpop', Rank.Alert, to - 1)) : undefined; } // once he is there
    case 'pack-full': return game.fluid!.full ? say('crew', 'fluidgood', Rank.Alert) : undefined;
    case 'gas-caught': return game.stink!.puffs.length < 3 ? say('crew', 'stinkfirst', Rank.Chatter) : undefined;
    case 'can-full': return game.stink!.can < 2 ? say('crew', 'canfull', Rank.Alert, game.stink!.can) : undefined;
    case 'gas-missed': return say('crew', 'stinkleak', Rank.Chatter);
    case 'ram-coming': return say('crew', 'stinkram', Rank.Alert);
    case 'hood-hit': return say('crew', 'stinkhit', Rank.Alert);
    case 'fans-on': return say('ship', 'stinkair', Rank.Alert);
    case 'big-coming': return say('crew', 'stinkbig', Rank.Alert);
    case 'big-over': return say('crew', 'stinkdone', Rank.Chatter);
    case 'cap-on': return say('crew', 'stinklid', Rank.Alert);
    case 'cap-shut': return game.stink!.fill > 0.75 ? say('crew', 'stinkgood') : undefined;
    case 'gas-away': { const { fill, into } = game.stink!; if (into === 'canisters') return say('ship', fill < 0.1 ? 'cansnone' : fill < 0.75 ? 'canshalf' : 'cansfull', Rank.Alert); return say('ship', fill < 0.1 ? 'stinknone' : fill < 0.75 ? 'stinkhalf' : 'stinkfull', Rank.Alert); }
    case 'core-touch': return game.core!.touches.length < game.core!.rules.nerves - 1 ? say('crew', 'corehit', Rank.Alert) : undefined;
    case 'core-last': return say('crew', 'corelast', Rank.Alert);
    case 'core-seated': return say('crew', 'corein', Rank.Alert);
    case 'bomb-shut': return say('ship', game.core!.end === 'armed' ? 'corearmed' : 'coredud', Rank.Alert);
    // The other pods get their thanks at the landing, because those lines are about what is in there. This one they can cheer from afar.
    case 'bomb-away': return game.core!.end === 'armed' ? say(by(game.core!.diver), 'hellbomb') : undefined;
    case 'ship-new': return say('ship', 'newship', Rank.Alert);
    case 'gary-up': return soon(game, game.stash!, 0.55, () => { say('gary', 'wake', Rank.Alert); say('gary', 'hunt'); });
    case 'label-cloud': return say('gary', 'cloud', Rank.Alert);
    case 'label-read': { const s = game.stash!.held; return s ? say('gary', `see${s.filling!}`, Rank.Alert) : undefined; } // a quick thumb has it in the gun by now
    case 'label-bare': return say('gary', 'seebare', Rank.Alert);
    case 'misfire': { const { stash } = game, what = stash!.went.at(-1)!, first = stash!.went.length === stash!.carried; return soon(game, stash!, 0.75, () => { say('gary', `boom${what}`, Rank.Alert); if (first) say('gary', 'oops'); }); }
    case 'right-one': return say('gary', 'right', Rank.Alert);
    case 'no-time': return say('gary', 'notime', Rank.Alert);
    case 'smoke-fired': return soon(game, game.stash!, 0.5, () => say('gary', game.stash!.fired === 'smoke' ? 'away' : 'wrongaway', Rank.Alert));
    case 'gary-sleeps': return say('ship', 'dozed', Rank.Alert);
    case 'smoke-told': { // whoever asks, it is not the one who called it in
      const { diver, fired } = game.stash!, others = LANDING.filter((d) => d.name !== diver), asks = others[Math.floor(Math.random() * others.length)];
      say(by(asks.name), fired === 'smoke' ? 'whosmoke' : 'notsmoke', Rank.Alert);
      return fired === 'smoke' ? say('gary', 'noticed') : undefined;
    }
    case 'show-in': return say('eagle', 'flybyorder', Rank.Alert);
    case 'fig-roll': case 'fig-loop': case 'fig-eight': case 'fig-climb': case 'fig-buzz': return game.flyby!.last!.again ? undefined : say('eagle', e.replace('-', ''), Rank.Chatter);
    case 'fig-again': return say('eagle', 'figagain', Rank.Chatter);
    case 'request': return say(by(game.flyby!.squad[game.flyby!.request!.diver]), 'wish', Rank.Chatter);
    case 'finale': return say('eagle', 'finale', Rank.Alert);
    case 'show-told': {
      const { morale, squad } = game.flyby!, good = morale > 0.5;
      say('eagle', good ? 'showgood' : 'showpoor', Rank.Alert);
      if (good && Math.random() < 0.7) return say(by(squad[Math.floor(Math.random() * squad.length)]), 'flyby');
      return say('ship', good ? 'showend' : 'showflat');
    }
    case 'call-in': say(by(game.fling!.diver), 'call', Rank.Alert); return say('crew', 'flingcaught');
    case 'gun-away': return game.fling ? say('crew', 'flingaway', Rank.Alert) : undefined;
    case 'dizzy': return say('crew', 'spindizzy', Rank.Chatter);
    case 'dizzy-fall': return say('crew', 'spinfall', Rank.Alert);
    case 'cutout-paint': return say('crew', 'spinpaint');
    case 'spin-done': { const r = game.spin!.result; return r.down === r.total ? say('crew', 'spingood') : undefined; }
    case 'wall-out': say('crew', 'foldout', Rank.Alert); return say('ship', 'battlement');
    case 'wing-boing': return say('crew', 'foldboing', Rank.Alert);
    case 'wing-caught': return say('crew', 'foldcaught', Rank.Chatter);
    case 'both-in': return game.fold!.grenades ? undefined : say('crew', 'foldboth');
    case 'belt-jams': return say('crew', 'foldjam', Rank.Chatter);
    case 'belt-end': return say('crew', 'foldend', Rank.Alert);
    case 'lid-dong': return say('crew', 'folddong', Rank.Alert);
    case 'fold-told': return say('ship', game.fold!.result.crushed ? 'battlementcrushed' : 'battlementin');
    case 'tank-down': return say('crew', 'flinghit', Rank.Chatter);
    case 'fling-miss': return say('crew', 'flingmiss', Rank.Chatter);
    case 'volunteer-on': return say('crew', 'flingnext', Rank.Chatter);
    case 'cart-in': return game.cart instanceof HaulRun && !game.cart.armed ? say('crew', 'bombpat', Rank.Alert) : undefined;
    case 'crew-bump': return say('crew', 'hey', Rank.Alert);
    case 'cart-bump': return game.cart instanceof HaulRun ? (game.cart.armed ? undefined : say('crew', 'bombeasy', Rank.Alert)) : say('crew', 'crash');
    case 'bomb-armed': return say('crew', 'bombrun', Rank.Alert);
    case 'bomb-calm': return say('ship', 'bombcalm'); // after whoever pats it has finished talking
    case 'bomb-flee': return say('crew', 'bombflee', Rank.Alert);
    case 'bomb-hit': return say('crew', 'bombhit', Rank.Alert);
    case 'bomb-zero': return say('crew', 'bombzero', Rank.Alert);
    case 'bomb-sky': return say(by(game.cart!.diver), 'skyboom', Rank.Alert);
    case 'cargo-off': return say('crew', 'lost', Rank.Chatter);
    case 'ask-no': return say('ship', 'cancelled', Rank.Alert);
    case 'ammo-no': return game.rearm!.wrong % 2 ? say('crew', 'notthat', Rank.Alert) : say('eagle', 'nestno', Rank.Alert);
    case 'eagle-full': return say('crew', 'full', Rank.Alert);
    case 'eagle-off': { // the crew first if they did not finish, then she has the last word
      const whole = game.rearm!.result.seconds !== null;
      if (!whole) say('crew', 'unready', Rank.Alert);
      return say('eagle', whole ? 'nestfull' : 'nesthalf');
    }
    case 'computer-back': return say('ship', 'back', Rank.Chatter);
    case 'run-done': stopHorn();
      if (pick && game.lastStink?.requestId === pick.requestId && game.lastStink.into === 'shell') return say(by(pick.diver), game.lastStink.fill > 0.4 ? 'smelly' : 'airy'); // it lands on the one who asked for it
      if (game.homeward || game.rest !== null) return; // nobody needs anything any more, or not yet
      return say(by(game.active.diver), 'call', Rank.Chatter);
    case 'junk-hit': return say('eagle', `rockets${(run as RocketRun).junk.reduce((a, b) => ((b.brokenAt ?? -1) > (a.brokenAt ?? -1) ? b : a)).what}`, Rank.Alert);
    case 'lock-junk': return (run as RocketRun).lock?.what === 'mech' ? say('eagle', 'mind', Rank.Alert, 1) : undefined;
    case 'diver-burned': if (run instanceof RocketRun) return say(by(run.divers.find((d) => d.burnedAt === run.time)!.name), 'hit'); // after Eagle-1 has said what it was
      if (run instanceof HeavyRun) return; // not in the middle of getting away: Eagle-1 owns up afterwards
      return say(by(run!.divers.find((d) => d.burnedAt === run!.time)!.name), 'hit', Rank.Alert);
    case 'bombs-away': return say('eagle', run instanceof HeavyRun ? 'bigaway' : run instanceof SmokeRun ? 'smokeaway' : run instanceof GasRun ? 'gasaway' : run instanceof RocketRun ? 'rocketsaway' : 'away', Rank.Alert, run instanceof ClusterRun ? Math.floor(Math.random() * 4) : undefined); // the last one counts six bombs
    case 'mind-divers': return say('eagle', 'mind', Rank.Alert);
    case 'guns-on': return say('eagle', 'strafego', Rank.Alert);
    case 'brushed': return after(game, run as unknown as StrafeRun, 0.35, () => { if ((run as unknown as StrafeRun).treeAt === null) say('eagle', 'strafeleaves', Rank.Alert); }); // if it stays at that
    case 'tree-hit': return after(game, run as unknown as StrafeRun, 0.6, () => say('eagle', 'strafetree', Rank.Alert));
    case 'diver-gassed': return say(by([...(run as GasRun).choked].at(-1)!.name), 'hit', Rank.Alert);
    case 'wave-past': return say('eagle', run instanceof HeavyRun && run.escape === 'singed' ? 'bigsinged' : 'bigclean', Rank.Alert);
    case 'wave-hit': return say('eagle', run instanceof HeavyRun && run.escape === 'singed' ? 'bigsinged' : 'bigcaught', Rank.Alert);
    case 'lined-up': turned = run!.seed; return say('eagle', 'lined', Rank.Alert);
    case 'hovering':
      if (drives(run)) warmHorns();
      return say('frank', drives(run) ? 'drophorn' : 'droplight');
    case 'cargo-down': if (current?.line.what === 'drophorn') return; // the button says it too, and this is a good story
      return say('frank', 'dropdown', Rank.Alert);
    case 'cargo-free': if (drives(run)) { queue = []; cut(); show(null); return toot(game, 0.3); }
      if ((run as unknown as PelicanRun).make.crew) { queue = []; cut(); return show(null); } // the two in the tank have a lot to say
      return say('frank', run!.result.delivery!.off < 1 ? 'dropperfect' : 'dropaway', Rank.Alert);
    case 'cargo-cut': say('frank', 'dropcut', Rank.Alert);
      if (drives(run) && (run as PelicanRun).releasedAt !== null) toot(game, 1.4); // it was as good as down
      return;
    case 'cargo-crash': if (drives(run)) toot(game, 0.8, run!.result.delivery!.smashed);
      return;
    case 'hull-hit':
      if (hurt === run!.seed || (run as PelicanRun).hull > 0.5) return;
      hurt = run!.seed;
      return say('frank', 'drophurt');
    case 'frank-off': return say('frank', 'off', Rank.Alert);
    case 'chore': case 'frank-back': { // only what is new, and not with both hands on the stick
      const { chore, flying, seed } = game.frank!, news = `${seed} ${chore}`;
      if (!chore || flying || told === news) return;
      told = news;
      return say('frank', chore);
    }
    case 'ring': return say(by(game.frank!.call!.diver), 'wait', Rank.Alert);
    case 'call-ok': return say('frank', 'ok');
    case 'call-caught': say(by(game.frank!.call!.diver), 'caught', Rank.Alert); return say('frank', `seen${game.frank!.caught.at(-1)!}`);
    case 'peak-hit': return say('frank', 'hit', Rank.Alert);
    case 'list-done': return say('frank', 'done', Rank.Alert);
    case 'time-up': return say('frank', 'late', Rank.Alert);
    case 'touchdown': return say('frank', 'landed', Rank.Alert);
    // The long way: the general, then the divers and Frank on the radio, and the troopers whenever they jump.
    case 'ferry-open': return once(game.ferry!, 'brasch', 'hangar', Rank.Alert);
    case 'ferry-wake': return once(game.ferry!, 'brasch', 'asleep', Rank.Chatter);
    case 'ferry-full': return once(game.ferry!, 'brasch', 'loaded');
    case 'ferry-late': return once(game.ferry!, 'brasch', 'halfloaded', Rank.Alert);
    case 'ferry-off': return once(game.ferry!, 'frank', 'twostops');
    case 'radio': return radio(game.ferry!);
    case 'trooper-jumps': { const { jumps, leg } = game.ferry!; if (!jumps.at(-1)!.crew && jumps.filter((j) => j.stop === leg && !j.crew).length === 1) once(game.ferry!, 'seaf', 'jump', Rank.Alert); return; } // the first soldier at each stop
    case 'ferry-crew': { const { troopers } = game.ferry!; return once(game.ferry!, 'brasch', 'notsoldier', Rank.Alert, [2, 0, 2, 1][job(game.ferry!, troopers.reduce((a, p, i) => (p.crew && p.sentAt < Infinity && (a < 0 || p.sentAt >= troopers[a].sentAt) ? i : a), -1))]); }
    case 'ferry-hit': return once(game.ferry!, 'frank', 'scratch', Rank.Talk, undefined, true);
    case 'ferry-ramp': return once(game.ferry!, 'frank', 'samplesfirst', Rank.Alert);
    case 'ramp-again': return once(game.ferry!, 'frank', 'ohright', Rank.Alert);
    case 'climbed-in': { // the driver talks as soon as they sit, and the gunner answers
      const { crew, seed } = run as unknown as PelicanRun, proud = (name: string) => say(by(name), 'tank' in LINES[by(name)] ? 'tank' : 'ride', Rank.Talk);
      if (!crew[0].aboard || seated === seed) return;
      seated = seed;
      proud(crew[0].name);
      if (crew[1]) later(game, 2.8, () => proud(crew[1].name));
      return;
    }
    case 'aboard':
      if (run instanceof PelicanRun && run.make.crew) return;
      if (drives(run)) return; // after the horn
      return say(by(run!.divers.find((d) => d.aboard)!.name), 'ride');
    case 'ems-hit': { // the diver who was in the way first, then whoever has something to shoot at
      const { stopped, caught, missed } = run!.result.ems!;
      if (caught.length) return say(by(caught[0]), 'stuck', Rank.Alert);
      if (!stopped) return say('ship', 'declined', Rank.Alert);
      if (!missed.length) say('ship', 'comply', Rank.Alert);
      return say(by(run!.diver), 'frozen');
    }
    case 'verdict': {
      const r = run!.result, all = r.destroyed === r.total;
      if (r.delivery) {
        if (r.burned.length) say('frank', 'dropflat', Rank.Alert);
        else if (r.delivery.smashed && !drives(run)) say('frank', 'dropsmashed', Rank.Alert); // about the FRV he has better news
        return;
      }
      if (r.eagle) {
        const { off } = r.eagle;
        if (r.escape && !r.burned.length && off! < 16) return; // she has already said how it went
        if (r.strafe && !r.burned.length) return r.strafe.home === 'clean' ? say('eagle', r.score >= 0.7 ? 'strafegood' : 'strafepoor', Rank.Alert) : undefined; // about the tree she has said enough
        if (r.rockets && off !== null) return say('eagle', r.rockets.got === r.rockets.marks ? 'rocketsgood' : 'rocketspoor');
        if (off !== null && !r.burned.length && (r.cluster || r.smoke || r.gas)) return say('eagle', `${r.strike}${r.score >= 0.6 ? 'good' : 'poor'}`, Rank.Alert);
        return say('eagle', off === null ? 'late' : r.burned.length ? 'burned' : off < 6 ? 'perfect' : off < 16 ? 'near' : 'miss', off === null || off < 16 ? Rank.Alert : Rank.Talk);
      }
      if (r.napalm) {
        if (r.napalm.covered === 1) return say('ship', 'ablaze', Rank.Alert);
        if (r.napalm.covered < 0.75 && !r.burned.length) return say('ship', 'unlit', Rank.Alert);
      }
      if (r.ems) return; // all said when it landed
      if (all) return say('ship', 'clear');
      if (r.precision && !r.precision.hit && !r.burned.length) return say('ship', 'missed', Rank.Alert);
      if (r.score >= 0.7 && !r.burned.includes(r.diver)) say(by(r.diver), 'cheer');
    }
  }
}

/** What they say to each other on the way, in order: [the flight or the hover, how far into it, who, what]. Every answer waits for its question. */
const TALKS: ['fly' | 'hover', number, number, 'diver' | 'frank', 'loot' | 'howmany' | 'soon'][] = [
  ['fly', 0, 1, 'diver', 'loot'], ['fly', 0, 6, 'frank', 'howmany'],
  ['hover', 1, 2, 'frank', 'soon'],
];
/** Which line fits somebody of the crew: 0 for a mechanic, 1 for a cook, 2 for the two with a pot on their head, 3 for a cleaner. In the order of `worker` in src/scene/ferry.ts. */
function job(run: FerryRun, who: number): number { const k = run.troopers.slice(0, who).filter((p) => p.crew).length; return k === 3 || k === 6 ? 2 : [0, 3, 1][k % 3]; }
/** What Frank answers to. */
const ASKED: Partial<Record<string, string>> = { howmany: 'loot' };
/** Two divers have lines for this. One of them who is down there speaks, on another flight maybe the other one. With neither of them in the squad nobody brings it up, and Frank has nothing to answer. */
export function speaker(run: { seed: number; leg: number }, what: string, squad: readonly string[] = LANDING.map((d) => d.name)): Cast | null {
  const able = squad.map(by).filter((who) => what in LINES[who]);
  return able.length ? able[(run.seed + run.leg) % able.length] : null;
}
function radio(run: FerryRun): void {
  for (const [phase, leg, at, who, what] of TALKS) if (phase === run.phase && leg === run.leg && Math.round(run.q) === at) {
    const diver = speaker(run, ASKED[what] ?? what);
    if (who === 'diver' ? diver : !ASKED[what] || diver) once(run, who === 'diver' ? diver! : who, what);
  }
}

/** Before the shift: the squad leaves, burns through the sky, and is down. */
export function announce(what: 'podsaway' | 'plunge' | 'landed'): void {
  if (what === 'plunge') return say(by(LANDING[Math.floor(Math.random() * 4)].name), 'plunge');
  say('ship', what, Rank.Alert);
}

/** The start of a shift, or of a strike. */
export function begin(game: Game, rank = Rank.Alert): void {
  const { run } = game;
  if (game.frank || game.ferry || game.lift) return; // he calls in by himself, and they talk to you in person
  if (game.load) return say('ship', game.load.cargo, rank);
  if (game.rearm) { say('eagle', 'nest', rank); return say('crew', 'home'); }
  if (game.drill) return say('ship', 'sentry', rank);
  if (game.mines) return say('ship', game.mines.what, rank);
  if (game.clone) return say('ship', 'clone', rank);
  if (game.cart) return say('ship', game.cart.cargo, rank);
  if (game.pack) return say('ship', 'resupply', rank);
  if (game.race) { if (met.has(game.race.dog)) return; met.add(game.race.dog); return say('ship', game.race.dog, rank); } // the second time the trainer talks
  if (game.stash) return say('ship', 'smokedesk', rank, Math.min(1, checked++));
  if (game.pedal) return say('ship', 'relay', rank);
  if (game.confetti) return say('ship', 'confetti', rank);
  if (game.flyby) return say('ship', 'flyby', rank);
  if (game.stink?.into === 'canisters') return say('ship', 'sterilizer', rank);
  if (game.stink) return say('ship', 'orbitalgas', rank);
  if (game.core) return say('ship', 'hellbomb', rank);
  if (game.fluid) return say('ship', 'warppack', rank);
  if (game.wire) return say('ship', 'tesla', rank);
  if (game.fling) return; // the call only comes in once they have had their fun
  if (game.fold) return; // whoever the wall throws across the room talks first
  if (game.jet) { say('ship', 'jumppack', rank); return say('crew', 'jetstart'); }
  if (game.hush) { say('ship', 'deescalator', rank); return say('crew', 'hushstart'); }
  if (game.curl) { say('ship', 'commando', rank); return say('crew', 'curlstart'); }
  if (game.latch) { say('ship', 'railgun', rank); return say('crew', 'railstart'); }
  if (game.glow) { say('ship', 'quasar', rank); say('crew', 'glowstart'); return say('gary', 'sun', Rank.Talk); }
  if (game.tray) { say('ship', 'rocketsentry', rank); return say('crew', 'traystart'); }
  if (game.spin) return say('ship', 'hmg', rank);
  if (game.prism) { say('ship', game.prism.what, rank); return say('crew', game.prism.what === 'lasersentry' ? 'sentrystart' : 'prismstart'); }
  if (game.zero) { say('ship', game.zero.rifle, rank); return say('crew', game.zero.rifle === 'apex' ? 'apexstart' : 'amrstart'); }
  if (game.feed?.belt === 'maxigun') { say('ship', 'maxigun', rank); return say('crew', 'gunstart'); }
  if (game.feed) { say('ship', 'beltlauncher', rank); return say('crew', 'beltstart'); }
  if (game.stow) { say('ship', game.stow.gun, rank); return say('crew', 'stowstart'); }
  if (game.sheet) return say('ship', game.sheet.what, rank);
  if (game.seek) { say('ship', game.seek.seeker, rank); return say('crew', 'seekstart'); }
  if (game.cram) return say('ship', 'airburstlauncher', rank);
  if (game.sew) { say('ship', 'trueflag', rank); return say('crew', 'sewstart'); }
  if (game.spear) { say('ship', 'speargun', rank); return say('crew', 'speargo'); }
  if (game.cigar) return say('brasch', 'light', rank); // the general himself, at once: Scott was half done before he had asked
  if (game.pump) return say('ship', 'cremator', rank);
  if (game.wash) { say('ship', 'hoverpack', rank); return say('crew', 'washstart'); }
  if (game.parry) { say('ship', game.parry.shield, rank); return say('crew', 'parrystart'); }
  if (game.dodge) { say('ship', 'autocannonsentry', rank); return say('crew', 'dodgestart'); }
  if (game.bell) return say('ship', 'breachinghammer', rank);
  if (!run) return say(CAST[game.active.diver], 'call', rank);
  say('ship', run.kind, rank);
  if (run instanceof PelicanRun) {
    say('frank', `drop${run.kind}`);
    setTimeout(() => { if (game.run === run && !run.fired.length && !run.flown) say('frank', 'dropguns', Rank.Chatter); }, 8500);
    return;
  }
  if (!(run instanceof EagleRun)) return;
  say('eagle', run instanceof HeavyRun ? 'bigorder' : run.kind !== 'eagle' ? `${run.kind}order` : flown === game ? 'again' : 'order');
  flown = game;
  const { seed } = run;
  setTimeout(() => { if (game.run === run && turned !== seed && run.letGoAt === null) say('eagle', 'turn', Rank.Chatter); }, 6500);
}
