import { DOGS, type DogId } from '../game/config';
import type { GameEvent } from '../game/game';
import march from '../music/menu-march.mp3';
import { hornSeconds, type Horn } from '../game/horns';
import { clip } from './clips';

// Plain synthesized clicks and tones. Real sound design is step 6.
let ctx: AudioContext | null = null;
let out: GainNode;
let muted = false;
const HUSHED = 0.25; // everything else, while the horn blows. Scott always says that it is too quiet

/** iPhones silence web sound while the ringer is off, unless the page says it is playing media. */
function claimSpeaker(): void {
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = muted ? 'ambient' : 'playback';
}

export function setMuted(m: boolean): void {
  muted = m;
  claimSpeaker();
  tune();
}

/** Phone browsers only allow sound that starts from a tap. */
function wake(): void {
  try {
    if (!ctx) {
      claimSpeaker();
      ctx = new AudioContext();
      out = ctx.createGain();
      out.gain.value = 1.8;
      out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination); // ten bots going up at once must not crackle
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    tune();
  } catch { /* no sound on this device */ }
}

/** Call once. iPhones count lifting the finger as the tap, not touching down, so listen for every kind. */
export function listenForTaps(): () => void {
  const taps = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  // Sound can come back dead after a call or a trip to another app, so start afresh each time.
  const drop = () => { if (document.hidden && ctx) { ctx.close().catch(() => {}); ctx = null; } };
  for (const t of taps) addEventListener(t, wake, true);
  document.addEventListener('visibilitychange', drop);
  return () => {
    for (const t of taps) removeEventListener(t, wake, true);
    document.removeEventListener('visibilitychange', drop);
  };
}

/** The drop's sounds go through a fader of their own, so skipping it cuts them off. */
let fader: { ctx: AudioContext; level: GainNode } | null = null, dropping = false;
const into = (): GainNode => (dropping && fader?.ctx === ctx ? fader.level : out);

function tone(freq: number, to: number, at: number, len: number, type: OscillatorType, level: number) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(into());
  o.start(t);
  o.stop(t + len + 0.02);
}

/** Four divers in gloves: single claps, never quite together. */
function applause(at: number, len: number, level: number) {
  for (let t = 0; t < len; t += 0.045 + Math.random() * 0.05) { const from = 900 + Math.random() * 1500; rush(from, from * 0.6, at + t, 0.05, level * (0.5 + Math.random() * 0.5) * Math.min(1, (len - t) * 2.2)); }
}

/** Three seconds of noise, which every rush of air plays a piece of. One of its own for each explosion would pile up faster than a phone clears it away. */
let hiss: AudioBuffer | null = null;
function noise(on: AudioContext): AudioBuffer {
  if (hiss?.sampleRate === on.sampleRate) return hiss;
  hiss = on.createBuffer(1, on.sampleRate * 3, on.sampleRate);
  const data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return hiss;
}

/** A rush of air or a rumble: noise through a filter that slides from one pitch to another. */
function rush(from: number, to: number, at: number, len: number, level: number) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx); src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(g).connect(into());
  src.start(t, Math.random() * 3);
  src.stop(t + len);
}

/** What is in a sound file that is part of the page. */
const unpack = (file: string): ArrayBuffer => Uint8Array.from(atob(file.slice(file.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;

/**
 * Plays a recording, and gives back a way to cut it off. `began` is called once, when it starts, or when nothing will be heard of it: then the
 * caption still shows. Nothing is kept: a line is over in seconds, and unpacked it takes as much memory as a hundred packed ones.
 */
export function playVoice(name: string, began: () => void): () => void {
  if (!ctx || muted) { began(); return () => {}; }
  const here = ctx, level = here.createGain();
  let stopped = false, src: AudioBufferSourceNode | null = null;
  clip(name).then((bytes) => here.decodeAudioData(bytes)).then((b) => {
    if (stopped || here.state === 'closed') return;
    src = here.createBufferSource();
    src.buffer = b;
    level.gain.value = 0.85;
    src.connect(level).connect(out);
    src.start();
  }).catch(() => {}).then(() => { if (!stopped) began(); });
  return () => { stopped = true; if (src) { level.gain.setTargetAtTime(0, here.currentTime, 0.02); src.stop(here.currentTime + 0.1); } };
}

const horns = import.meta.glob<string>('../horns/*.mp3', { eager: true, query: '?inline', import: 'default' });
let hooter: { ctx: AudioContext; ready: Map<string, AudioBuffer> } | null = null;

/** Unpacks the horns, so that the first one is not late. */
export function warmHorns(): void {
  if (!ctx || hooter?.ctx === ctx) return;
  const { ready } = hooter = { ctx, ready: new Map<string, AudioBuffer>() };
  for (const [path, file] of Object.entries(horns)) ctx.decodeAudioData(unpack(file)).then((b) => ready.set(path, b), () => {});
}

/** Blows a horn, far louder than anything else in the game: everything else ducks under it. Gives back a way to stop it. */
export function honk(horn: Horn): () => void {
  if (!ctx || muted) return () => {};
  warmHorns();
  const from = ctx, rest = out, b = hooter!.ready.get(`../horns/${horn.file}.mp3`);
  if (!b) return () => {};
  const src = from.createBufferSource(), level = from.createGain(), now = from.currentTime;
  src.buffer = b;
  const limit = from.createDynamicsCompressor();
  limit.threshold.value = -3; limit.knee.value = 1; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.1;
  src.connect(level).connect(limit).connect(from.destination); // past the brake that holds the rest down
  src.start();
  rest.gain.setTargetAtTime(HUSHED, now, 0.03);
  rest.gain.setTargetAtTime(1.8, now + hornSeconds(horn), 0.2);
  return () => {
    if (from.state === 'closed') return;
    level.gain.setTargetAtTime(0, from.currentTime, 0.02);
    rest.gain.cancelScheduledValues(from.currentTime);
    rest.gain.setTargetAtTime(1.8, from.currentTime, 0.05);
  };
}

const blasts = import.meta.glob<string>('../blasts/*.mp3', { eager: true, query: '?inline', import: 'default' });
type Blast = 'shot' | 'down' | 'big' | 'hit' | 'pop';
let racks: { ctx: AudioContext; ready: Map<string, AudioBuffer>; turn: number } | null = null;

/** Unpacks the shots and explosions of the new extraction (tools/make-blasts.py) when it begins, and lets go of them when it is over. */
export function readyBlasts(on: boolean): void {
  if (!on) { racks = null; return; }
  if (!ctx || racks?.ctx === ctx) return;
  const { ready } = racks = { ctx, ready: new Map<string, AudioBuffer>(), turn: 0 };
  for (const [path, file] of Object.entries(blasts)) ctx.decodeAudioData(unpack(file)).then((b) => ready.set(path.slice(path.lastIndexOf('/') + 1, -4), b), () => {});
}
/** One of them: they take turns, and each time it is a little higher or lower, so no two in a row are the same. */
function blast(what: Blast, level: number): void {
  if (!ctx || muted) return;
  readyBlasts(true);
  const { ready, turn } = racks!, all = [...ready.keys()].filter((k) => k.startsWith(what)).sort(); racks!.turn++;
  if (!all.length) { rush(1400, 60, 0, 0.4, level * 0.5); return; }
  const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = ready.get(all[turn % all.length])!; src.playbackRate.value = 0.94 + Math.random() * 0.12; g.gain.value = level; src.connect(g).connect(into()); src.start();
}

// The march on the menu. It plays from the top once, and from then on goes around between two marks in the file.
const MARCH = { from: 7.4667, to: 63.0844, level: 0.3 };
let song: AudioBuffer | null = null, wanted = false, playing: { ctx: AudioContext; src: AudioBufferSourceNode; level: GainNode; began: number } | null = null, reached = 0;

/** Unpacks the march, which takes a phone a moment. Do it while the loading screen is up. */
export async function readyMarch(): Promise<void> {
  await unroll(new OfflineAudioContext(2, 1, 44100));
}
/** A phone that is short of memory can fail at this while everything loads. Then it is tried again on the menu, with every tap. */
let unrolling = false;
async function unroll(by: BaseAudioContext): Promise<void> {
  unrolling = true;
  try { song = await by.decodeAudioData(unpack(march)); } catch { /* the next tap tries again */ }
  unrolling = false;
  if (song) tune();
}
let shelving: ReturnType<typeof setTimeout> | undefined;
/** Music on or off. It comes back where it left off. */
export function playMarch(on: boolean): void { wanted = on; tune(); }

function tune(): void {
  if (playing && playing.ctx !== ctx) { reached = 0; playing = null; } // the sound was started afresh
  const on = wanted && !muted;
  if (!on && playing) {
    const { ctx: c, src, level, began } = playing, at = c.currentTime - began;
    reached = at < MARCH.to ? at : MARCH.from + ((at - MARCH.from) % (MARCH.to - MARCH.from));
    level.gain.setTargetAtTime(0, c.currentTime, 0.35);
    src.stop(c.currentTime + 2);
    playing = null;
    clearTimeout(shelving); shelving = setTimeout(() => { if (!playing && !(wanted && !muted)) song = null; }, 5000); // 22 MB that a mission has better use for
  }
  if (on && ctx && !song && !unrolling) void unroll(ctx);
  if (!on || playing || !ctx || !song) return;
  const src = ctx.createBufferSource(), level = ctx.createGain();
  src.buffer = song; src.loop = true; src.loopStart = MARCH.from; src.loopEnd = MARCH.to;
  level.gain.value = reached ? 0 : MARCH.level;
  level.gain.setTargetAtTime(MARCH.level, ctx.currentTime, 0.25);
  src.connect(level).connect(out);
  src.start(0, reached);
  playing = { ctx, src, level, began: ctx.currentTime - reached };
}

/** The FTL jump: the drive winds up, the stars let go, and a thump as you arrive `at` seconds from now. */
export function playJump(at: number): void {
  tone(520, 780, 0, 0.1, 'triangle', 0.16);
  if (at < 1) return;
  tone(48, 210, 0.05, at - 0.1, 'sawtooth', 0.07); tone(96, 1250, 0.3, at - 0.35, 'sine', 0.08); tone(97.5, 1290, 0.3, at - 0.35, 'sine', 0.06);
  rush(120, 6500, 0.4, at - 0.4, 0.3);
  rush(5200, 60, at - 0.06, 1.9, 0.6); tone(74, 26, at - 0.05, 1, 'square', 0.24);
}

let jetting: { ctx: AudioContext; level: GainNode; filter: BiquadFilterNode; whine: OscillatorNode } | null = null;

/** The jet around you. Call it all the time, as with `hum`. `push` is how hard it is turning, 0 to 1. */
export function jet(on: boolean, push: number): void {
  if (!ctx || (!on && !jetting)) return;
  if (!jetting || jetting.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter(), src = ctx.createBufferSource(), whine = ctx.createOscillator(), thin = ctx.createGain();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0, v = 0; i < data.length; i++) { v = v * 0.93 + (Math.random() * 2 - 1) * 0.22; data[i] = v; }
    src.buffer = buffer; src.loop = true;
    filter.type = 'lowpass'; level.gain.value = 0; thin.gain.value = 0.05;
    whine.type = 'triangle'; whine.frequency.value = 900;
    src.connect(filter).connect(level); whine.connect(thin).connect(level); level.connect(out);
    src.start(); whine.start();
    jetting = { ctx, level, filter, whine };
  }
  const t = ctx.currentTime;
  jetting.level.gain.setTargetAtTime(on && !muted ? 0.17 + push * 0.08 : 0, t, 0.25);
  jetting.filter.frequency.setTargetAtTime(700 + push * 1100, t, 0.12);
  jetting.whine.frequency.setTargetAtTime(880 + push * 260, t, 0.15);
}

let thrusting: { ctx: AudioContext; level: GainNode; filter: BiquadFilterNode; deep: OscillatorNode } | null = null;
/** The two nozzles of a jet pack. Call it all the time: `push` is how hard it burns, 0 is off. It comes and goes as fast as a thumb. */
export function thrust(push: number): void {
  if (!ctx || (!push && !thrusting)) return;
  if (!thrusting || thrusting.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter(), src = ctx.createBufferSource(), deep = ctx.createOscillator(), low = ctx.createGain();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0, v = 0; i < data.length; i++) { v = v * 0.8 + (Math.random() * 2 - 1) * 0.3; data[i] = v; }
    src.buffer = buffer; src.loop = true; filter.type = 'lowpass'; filter.frequency.value = 900; level.gain.value = 0; low.gain.value = 0.22; deep.type = 'sawtooth'; deep.frequency.value = 62;
    src.connect(filter).connect(level); deep.connect(low).connect(level); level.connect(out); src.start(); deep.start();
    thrusting = { ctx, level, filter, deep };
  }
  const t = ctx.currentTime;
  thrusting.level.gain.setTargetAtTime(push && !muted ? 0.1 + push * 0.14 : 0, t, push ? 0.02 : 0.06);
  thrusting.filter.frequency.setTargetAtTime(500 + push * 1900, t, 0.06); thrusting.deep.frequency.setTargetAtTime(44 + push * 24, t, 0.1);
}

let hovering: { ctx: AudioContext; level: GainNode; filter: BiquadFilterNode; beat: OscillatorNode; whine: OscillatorNode; pan: GainNode } | null = null;

/** The Pelican's two big engines: a deep roar with a throb in it. `push` is how hard they work, 0 to 1, `leaving` how many seconds ago it flew off, and `loud` how much of its usual volume it gets. */
export function pelican(on: boolean, push: number, leaving: number, loud = 1): void {
  if (!ctx || (!on && !hovering)) return;
  if (!hovering || hovering.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter(), src = ctx.createBufferSource(), beat = ctx.createOscillator(), depth = ctx.createGain(), pan = ctx.createGain(), whine = ctx.createOscillator(), thin = ctx.createGain();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0, v = 0; i < data.length; i++) { v = v * 0.96 + (Math.random() * 2 - 1) * 0.2; data[i] = v; }
    src.buffer = buffer; src.loop = true;
    filter.type = 'lowpass'; level.gain.value = 0; pan.gain.value = 0.8; depth.gain.value = 0.2; thin.gain.value = 0.028;
    beat.type = 'sine'; beat.frequency.value = 17;
    whine.type = 'triangle'; whine.frequency.value = 340;
    beat.connect(depth).connect(pan.gain);
    src.connect(filter).connect(pan).connect(level); whine.connect(thin).connect(level); level.connect(out);
    src.start(); beat.start(); whine.start();
    hovering = { ctx, level, filter, beat, whine, pan };
  }
  const t = ctx.currentTime, away = Math.max(0, 1 - Math.max(0, leaving - 0.6) / 2);
  hovering.level.gain.setTargetAtTime(on && !muted ? (0.17 + push * 0.07) * away * loud : 0, t, 0.2);
  hovering.filter.frequency.setTargetAtTime(420 + push * 700 - leaving * 90, t, 0.15);
  hovering.whine.frequency.setTargetAtTime(330 + push * 170 - leaving * 30, t, 0.25);
  hovering.beat.frequency.setTargetAtTime(15 + push * 8, t, 0.2);
}

let reeling: { ctx: AudioContext; level: GainNode } | null = null;
/** The winch letting out cable. */
export function winch(on: boolean): void {
  if (!ctx || (!on && !reeling)) return;
  if (!reeling || reeling.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter();
    level.gain.value = 0; filter.type = 'bandpass'; filter.frequency.value = 900; filter.Q.value = 1.2;
    for (const [f, type] of [[164, 'sawtooth'], [247, 'square'], [21, 'square']] as const) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(filter); o.start(); }
    filter.connect(level).connect(out);
    reeling = { ctx, level };
  }
  reeling.level.gain.setTargetAtTime(on && !muted ? 0.07 : 0, ctx.currentTime, 0.04);
}

let tuning: { ctx: AudioContext; level: GainNode; parts: { osc: OscillatorNode; gain: GainNode }[] } | null = null;

/**
 * Two waves at once, each a tone: the further apart they are stretched, the more they grate, and when they
 * fit it goes calm. Call it all the time, as with `hum`.
 */
export function waves(on: boolean, yours?: { tall: number; long: number }, theirs?: { tall: number; long: number }): void {
  if (!ctx || (!on && !tuning)) return;
  if (!tuning || tuning.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter(), here = ctx;
    level.gain.value = 0; filter.type = 'lowpass'; filter.frequency.value = 2200;
    const parts = (['triangle', 'sawtooth'] as const).map((type) => { const osc = here.createOscillator(), gain = here.createGain(); osc.type = type; gain.gain.value = 0; osc.connect(gain).connect(filter); osc.start(); return { osc, gain }; });
    filter.connect(level).connect(out);
    tuning = { ctx, level, parts };
  }
  const t = ctx.currentTime;
  tuning.level.gain.setTargetAtTime(on && !muted ? 0.075 : 0, t, on ? 0.08 : 0.03);
  if (!yours || !theirs) return;
  [theirs, yours].forEach((w, i) => {
    tuning!.parts[i].osc.frequency.setTargetAtTime(190 * 2 ** ((1 - w.long) * 1.5), t, 0.02);
    tuning!.parts[i].gain.gain.setTargetAtTime((0.25 + 0.75 * w.tall) * (i ? 0.42 : 1), t, 0.03);
  });
}

let rolling: { ctx: AudioContext; level: GainNode; filter: BiquadFilterNode; shake: OscillatorNode } | null = null;

/** The cart's wheels on the deck. Call it all the time, as with `hum`. `pace` is 0 to 1. */
export function rumble(on: boolean, pace: number): void {
  if (!ctx || (!on && !rolling)) return;
  if (!rolling || rolling.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter(), src = ctx.createBufferSource(), shake = ctx.createOscillator(), depth = ctx.createGain(), wobble = ctx.createGain();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0, v = 0; i < data.length; i++) { v = v * 0.9 + (Math.random() * 2 - 1) * 0.3; data[i] = v + (Math.random() < 0.0006 ? (Math.random() - 0.5) * 3 : 0); } // a rumble, with something loose in it
    src.buffer = buffer; src.loop = true;
    filter.type = 'lowpass'; level.gain.value = 0; wobble.gain.value = 0.7; depth.gain.value = 0.3;
    shake.type = 'square'; shake.frequency.value = 11;
    shake.connect(depth).connect(wobble.gain);
    src.connect(filter).connect(wobble).connect(level).connect(out);
    src.start(); shake.start();
    rolling = { ctx, level, filter, shake };
  }
  const t = ctx.currentTime;
  rolling.level.gain.setTargetAtTime(on && !muted ? 0.05 + pace * 0.16 : 0, t, 0.08);
  rolling.filter.frequency.setTargetAtTime(260 + pace * 900, t, 0.08);
  rolling.shake.frequency.setTargetAtTime(4 + pace * 13, t, 0.1);
}

let turning: { ctx: AudioContext; level: GainNode; motor: OscillatorNode; tick: OscillatorNode } | null = null;

/** The motor under a turntable. Call it all the time, as with `hum`. `pace` is in radians a second. */
export function whir(on: boolean, pace: number): void {
  if (!ctx || (!on && !turning)) return;
  if (!turning || turning.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter(), motor = ctx.createOscillator(), tick = ctx.createOscillator(), depth = ctx.createGain(), wobble = ctx.createGain();
    level.gain.value = 0; filter.type = 'lowpass'; filter.frequency.value = 520; wobble.gain.value = 0.7; depth.gain.value = 0.3;
    motor.type = 'sawtooth'; tick.type = 'square';
    tick.connect(depth).connect(wobble.gain);
    motor.connect(filter).connect(wobble).connect(level).connect(out);
    motor.start(); tick.start();
    turning = { ctx, level, motor, tick };
  }
  const t = ctx.currentTime;
  turning.level.gain.setTargetAtTime(on && !muted ? Math.min(0.1, pace * 0.055) : 0, t, 0.08);
  turning.motor.frequency.setTargetAtTime(52 + pace * 34, t, 0.06);
  turning.tick.frequency.setTargetAtTime(1 + pace * 11, t, 0.06);
}

let pedalling: { ctx: AudioContext; level: GainNode; coil: OscillatorNode; wail: GainNode; field: GainNode; chain: OscillatorNode } | null = null;

/** The bicycle's dynamo and the shield it feeds. Call it all the time. `pace` is in pushes a second, and `bubble` and `heat` go from 0 to 1. */
export function dynamo(on: boolean, pace: number, bubble: number, heat: number): void {
  if (!ctx || (!on && !pedalling)) return;
  if (!pedalling || pedalling.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter(), coil = ctx.createOscillator(), chain = ctx.createOscillator(), depth = ctx.createGain(), wobble = ctx.createGain(), field = ctx.createGain(), wail = ctx.createGain(), siren = ctx.createOscillator(), sweep = ctx.createOscillator(), wide = ctx.createGain();
    level.gain.value = field.gain.value = wail.gain.value = 0; filter.type = 'lowpass'; filter.frequency.value = 900; wobble.gain.value = 0.75; depth.gain.value = 0.25;
    coil.type = 'sawtooth'; chain.type = 'square';
    chain.connect(depth).connect(wobble.gain);
    coil.connect(filter).connect(wobble).connect(level).connect(out);
    for (const [f, k] of [[98, 0.5], [147.5, 0.35], [196.6, 0.3], [393, 0.12]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.value = k; o.connect(g).connect(field); o.start(); } // a fifth, a hair out of tune
    field.connect(out);
    siren.type = 'triangle'; siren.frequency.value = 1050; sweep.frequency.value = 7; wide.gain.value = 170;
    sweep.connect(wide).connect(siren.frequency); siren.connect(wail).connect(out);
    for (const o of [coil, chain, siren, sweep]) o.start();
    pedalling = { ctx, level, coil, chain, field, wail };
  }
  const t = ctx.currentTime, loud = on && !muted ? 1 : 0;
  pedalling.level.gain.setTargetAtTime(loud * Math.min(0.075, pace * 0.017), t, 0.06);
  pedalling.coil.frequency.setTargetAtTime(48 + pace * 33, t, 0.08);
  pedalling.chain.frequency.setTargetAtTime(1 + pace * 4, t, 0.08);
  pedalling.field.gain.setTargetAtTime(loud * bubble * 0.13, t, 0.07);
  pedalling.wail.gain.setTargetAtTime(loud * Math.max(0, heat - 0.4) * 0.11, t, 0.05);
}

let grinding: { ctx: AudioContext; level: GainNode; filter: BiquadFilterNode; groan: OscillatorNode; moan: GainNode; tick: OscillatorNode } | null = null;
/** A stiff bearing that somebody pushes around. Call it all the time. `speed` is in radians a second, and `loose` goes from 0 to 1: the looser it is, the less it groans. */
export function grind(on: boolean, speed: number, loose: number): void {
  if (!ctx || (!on && !grinding)) return;
  if (!grinding || grinding.ctx !== ctx) {
    const c = ctx, level = c.createGain(), filter = c.createBiquadFilter(), moan = c.createGain(), low = c.createBiquadFilter(), groan = c.createOscillator(), wave = c.createGain(), depth = c.createGain(), tick = c.createOscillator(), noise = c.createBufferSource(), buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer; noise.loop = true; level.gain.value = moan.gain.value = 0; filter.type = 'bandpass'; filter.Q.value = 1.4; low.type = 'lowpass'; low.frequency.value = 700; wave.gain.value = 0.55; depth.gain.value = 0.45;
    groan.type = 'sawtooth'; tick.type = 'square'; tick.connect(depth).connect(wave.gain);
    noise.connect(filter).connect(wave).connect(level).connect(out); groan.connect(low).connect(moan).connect(out);
    for (const o of [noise, groan, tick]) o.start();
    grinding = { ctx, level, filter, groan, moan, tick };
  }
  const t = ctx.currentTime, loud = on && !muted ? Math.min(1, speed / 0.8) : 0, g = grinding;
  g.level.gain.setTargetAtTime(loud * 0.2, t, 0.05); g.filter.frequency.setTargetAtTime(260 + speed * 190, t, 0.06);
  g.tick.frequency.setTargetAtTime(1 + speed * 4.8, t, 0.05); // a tooth at a time
  g.moan.gain.setTargetAtTime(loud * 0.075 * (1 - loose * 0.85), t, 0.06); g.groan.frequency.setTargetAtTime(58 + speed * 26 + loose * 22, t, 0.12);
}

let lifting: { ctx: AudioContext; level: GainNode; filter: BiquadFilterNode; whine: OscillatorNode; rub: GainNode; squeak: OscillatorNode; thin: GainNode } | null = null;
/** A hover pack, and a wet pad on glass. Call it all the time. `push` is how hard it blows, 0 to 1, `scrub` how much comes off the glass, and with `low` it coughs. */
export function hoverpack(on: boolean, push: number, scrub: number, low: boolean): void {
  if (!ctx || (!on && !lifting)) return;
  if (!lifting || lifting.ctx !== ctx) {
    const c = ctx, level = c.createGain(), filter = c.createBiquadFilter(), whine = c.createOscillator(), soft = c.createGain(), rub = c.createGain(), band = c.createBiquadFilter(), squeak = c.createOscillator(), thin = c.createGain(), noise = c.createBufferSource(), turn = c.createOscillator(), depth = c.createGain(), buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0, v = 0; i < data.length; i++) { v = v * 0.72 + (Math.random() * 2 - 1) * 0.4; data[i] = v; }
    noise.buffer = buffer; noise.loop = true; filter.type = 'lowpass'; band.type = 'bandpass'; band.frequency.value = 2300; band.Q.value = 0.8; level.gain.value = rub.gain.value = thin.gain.value = 0; soft.gain.value = 0.06;
    whine.type = 'triangle'; squeak.type = 'sine'; turn.frequency.value = 5.2; depth.gain.value = 170; turn.connect(depth).connect(squeak.frequency);
    noise.connect(filter).connect(level).connect(out); whine.connect(soft).connect(level); noise.connect(band).connect(rub).connect(out); squeak.connect(thin).connect(out);
    for (const o of [noise, whine, squeak, turn]) o.start();
    lifting = { ctx, level, filter, whine, rub, squeak, thin };
  }
  const t = ctx.currentTime, h = lifting, loud = on && !muted ? 1 : 0, cough = low && push ? 0.55 + 0.45 * Math.sign(Math.sin(t * 31)) : 1;
  h.level.gain.setTargetAtTime(loud * push * 0.3 * cough, t, 0.04); h.filter.frequency.setTargetAtTime(420 + push * 1000, t, 0.08); h.whine.frequency.setTargetAtTime(300 + push * 260, t, 0.1);
  h.rub.gain.setTargetAtTime(loud * scrub * 0.11, t, 0.05); h.thin.gain.setTargetAtTime(loud * scrub * 0.012, t, 0.05); h.squeak.frequency.setTargetAtTime(1150 + scrub * 500, t, 0.1);
}

let fizzing: { ctx: AudioContext; level: GainNode; filter: BiquadFilterNode } | null = null;
/** The burning fuse. Call it all the time. `burned` goes from 0 to 1, and it hisses higher and louder as it gets near. */
export function fizz(on: boolean, burned: number): void {
  if (!ctx || (!on && !fizzing)) return;
  if (!fizzing || fizzing.ctx !== ctx) {
    const src = ctx.createBufferSource(), level = ctx.createGain(), filter = ctx.createBiquadFilter(), buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
    let spit = 0;
    for (let i = 0; i < data.length; i++) { if (Math.random() < 0.0009) spit = 1 + Math.random() * 2; spit *= 0.994; data[i] = (Math.random() * 2 - 1) * (0.28 + spit * 0.3); } // a hiss that crackles
    src.buffer = buffer; src.loop = true; level.gain.value = 0; filter.type = 'bandpass'; filter.Q.value = 0.6; filter.frequency.value = 3000;
    src.connect(filter).connect(level).connect(out); src.start();
    fizzing = { ctx, level, filter };
  }
  const t = ctx.currentTime;
  fizzing.level.gain.setTargetAtTime(on && !muted ? 0.1 + burned * 0.12 : 0, t, 0.05);
  fizzing.filter.frequency.setTargetAtTime(2600 + burned * 3600, t, 0.1);
}

let drawing: { ctx: AudioContext; pump: GainNode; motor: OscillatorNode; air: GainNode; filter: BiquadFilterNode; wet: GainNode } | null = null;

/** The pump on the hose, and what goes up it. Call it all the time. `draw` is how much gas (1 is an ordinary puff), and `haze` how much of it is in the room instead. */
export function suction(on: boolean, draw: number, haze: number): void {
  if (!ctx || (!on && !drawing)) return;
  if (!drawing || drawing.ctx !== ctx) {
    const pump = ctx.createGain(), motor = ctx.createOscillator(), low = ctx.createBiquadFilter(), air = ctx.createGain(), filter = ctx.createBiquadFilter(), wet = ctx.createGain(), depth = ctx.createGain(), gulp = ctx.createOscillator(), noise = ctx.createBufferSource(), buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer; noise.loop = true; pump.gain.value = air.gain.value = 0; wet.gain.value = 0.7; depth.gain.value = 0.3;
    motor.type = 'sawtooth'; low.type = 'lowpass'; low.frequency.value = 420; filter.type = 'bandpass'; filter.Q.value = 1.1;
    gulp.frequency.value = 9; gulp.connect(depth).connect(wet.gain);
    motor.connect(low).connect(pump).connect(out); noise.connect(filter).connect(wet).connect(air).connect(out);
    motor.start(); gulp.start(); noise.start();
    drawing = { ctx, pump, motor, air, filter, wet };
  }
  const t = ctx.currentTime, loud = on && !muted ? 1 : 0;
  drawing.pump.gain.setTargetAtTime(loud * 0.035, t, 0.1);
  drawing.motor.frequency.setTargetAtTime(64 - Math.min(1, draw) * 14 - haze * 6, t, 0.08); // it works harder with something in it
  drawing.air.gain.setTargetAtTime(loud * (0.02 + Math.min(1.6, draw) * 0.2), t, 0.05);
  drawing.filter.frequency.setTargetAtTime(520 + Math.min(1.6, draw) * 900, t, 0.09);
}

let roaring: { ctx: AudioContext; low: GainNode; high: GainNode; filter: BiquadFilterNode } | null = null;

/** The flame of the sentry, for as long as it burns. Call it all the time. `long` is how long it is, in meters, and `on` the cigar it hisses. */
export function roar(burns: boolean, long: number, touching: boolean): void {
  if (!ctx || (!burns && !roaring)) return;
  if (!roaring || roaring.ctx !== ctx) {
    const low = ctx.createGain(), high = ctx.createGain(), filter = ctx.createBiquadFilter(), crisp = ctx.createBiquadFilter(), noise = ctx.createBufferSource(), buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0), flutter = ctx.createOscillator(), depth = ctx.createGain(), shake = ctx.createGain();
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer; noise.loop = true; low.gain.value = high.gain.value = 0; filter.type = 'lowpass'; filter.Q.value = 0.8; crisp.type = 'bandpass'; crisp.frequency.value = 3400; crisp.Q.value = 0.7; flutter.type = 'triangle'; flutter.frequency.value = 13; depth.gain.value = 0.25; shake.gain.value = 0.75;
    flutter.connect(depth).connect(shake.gain); noise.connect(filter).connect(shake).connect(low).connect(out); noise.connect(crisp).connect(high).connect(out); noise.start(); flutter.start();
    roaring = { ctx, low, high, filter };
  }
  const t = ctx.currentTime, loud = burns && !muted ? 1 : 0;
  roaring.low.gain.setTargetAtTime(loud * 0.42, t, 0.04); roaring.high.gain.setTargetAtTime(loud * (touching ? 0.055 : 0.022), t, 0.04); roaring.filter.frequency.setTargetAtTime(260 + 520 * Math.min(1, long), t, 0.05);
}

let brooding: { ctx: AudioContext; low: GainNode; pair: OscillatorNode[]; beat: OscillatorNode; glass: GainNode; ring: OscillatorNode[]; air: GainNode; filter: BiquadFilterNode } | null = null;

/** Dark fluid hums to itself, and the angrier it is, the higher and faster. Call it all the time. `anger` goes from 0 to 1, and is -1 with none in the tongs. */
export function brood(on: boolean, anger: number, pouring: boolean): void {
  if (!ctx || (!on && !brooding)) return;
  if (!brooding || brooding.ctx !== ctx) {
    const c = ctx, gain = (v: number) => { const g = c.createGain(); g.gain.value = v; return g; }, osc = (type: OscillatorType, f: number) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    const low = gain(0), glass = gain(0), air = gain(0), wave = gain(0.6), depth = gain(0.4), beat = osc('sine', 3), dull = c.createBiquadFilter(), filter = c.createBiquadFilter(), noise = c.createBufferSource(), buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer; noise.loop = true; noise.start(); dull.type = 'lowpass'; dull.frequency.value = 520; filter.type = 'bandpass'; filter.Q.value = 5;
    const pair = [osc('sawtooth', 58), osc('sawtooth', 58.7), osc('sine', 116)], ring = [osc('sine', 622), osc('sine', 627)];
    for (const o of pair) o.connect(dull); for (const o of ring) o.connect(glass);
    beat.connect(depth).connect(wave.gain); dull.connect(wave).connect(low).connect(out); noise.connect(filter).connect(air).connect(out);
    const shiver = gain(0.6); depth.connect(shiver.gain); glass.connect(shiver).connect(out);
    brooding = { ctx, low, pair, beat, glass, ring, air, filter };
  }
  const t = ctx.currentTime, loud = on && !muted ? 1 : 0, held = anger < 0 ? 0 : 1, a = Math.max(0, Math.min(1, anger)), b = brooding;
  b.low.gain.setTargetAtTime(loud * (0.03 + held * (0.05 + 0.13 * a)), t, 0.06);
  b.pair.forEach((o, i) => o.frequency.setTargetAtTime([58, 58.7, 116][i] * (1 + 0.9 * a + (pouring ? 0.25 : 0)), t, 0.05));
  b.beat.frequency.setTargetAtTime(3 + 19 * a, t, 0.05);
  b.glass.gain.setTargetAtTime(loud * held * (0.012 + 0.05 * a), t, 0.06);
  b.ring.forEach((o, i) => o.frequency.setTargetAtTime((i ? 627 : 622) * (1 + a), t, 0.05));
  b.air.gain.setTargetAtTime(loud * held * (pouring ? 0.32 : 0.02 + 0.12 * a), t, 0.07); b.filter.frequency.setTargetAtTime(pouring ? 1500 : 380 + 900 * a, t, 0.08);
}
/** It breathes in for this, and then the whole lab hears it. */
const achoo = (): void => { rush(7000, 900, 0, 0.42, 1); tone(330, 150, 0, 0.13, 'sawtooth', 0.26); tone(620, 240, 0, 0.1, 'square', 0.1); rush(2600, 300, 0.1, 0.5, 0.35); tone(210, 260, 0.62, 0.16, 'triangle', 0.1); };

/** What he does best. `size` is 1 for an ordinary one. Flapping air: a low buzz that is never quite steady, and wind over it. */
function parp(size: number, at: number, len: number, pitch = 1): void {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), flap = ctx.createOscillator(), depth = ctx.createGain(), shape = ctx.createGain(), low = ctx.createBiquadFilter(), g = ctx.createGain(), base = (size > 2 ? 58 : 84 + Math.random() * 34) * pitch, steps = Math.ceil(len / 0.045), f = new Float32Array(steps + 1), v = new Float32Array(steps + 1);
  for (let i = 0; i <= steps; i++) { const k = i / steps; f[i] = base * (1.15 - 0.42 * k + 0.16 * (Math.random() - 0.5) + (k > 0.86 ? 0.5 * (k - 0.86) / 0.14 : 0)); v[i] = 0.72 + 0.28 * Math.random(); }
  o.type = 'sawtooth'; o.frequency.setValueCurveAtTime(f, t, len); flap.type = 'square'; flap.frequency.setValueAtTime(size > 2 ? 17 : 24, t); flap.frequency.linearRampToValueAtTime(size > 2 ? 11 : 15, t + len);
  shape.gain.setValueCurveAtTime(v, t, len); depth.gain.value = 0.28; flap.connect(depth).connect(shape.gain);
  low.type = 'lowpass'; low.Q.value = 5; low.frequency.setValueAtTime(900 * pitch, t); low.frequency.linearRampToValueAtTime(380 * pitch, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.min(0.42, 0.2 + 0.07 * size), t + 0.02); g.gain.setValueAtTime(Math.min(0.42, 0.2 + 0.07 * size), t + len * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(low).connect(shape).connect(g).connect(into());
  o.start(t); flap.start(t); o.stop(t + len + 0.02); flap.stop(t + len + 0.02);
  rush(1700, 420, at, len * 1.1, 0.1 + 0.05 * size);
}
/** Something bubbles up inside him. */
const gurgle = (at: number, len: number, level = 0.13): void => { for (let s = 0; s < len; s += 0.07 + 0.05 * Math.random()) { const f = 90 + 130 * Math.random() + 90 * (s / len); tone(f, f * 1.7, at + s, 0.07, 'sine', level * (0.6 + 0.4 * s / len)); } };

let whining: { ctx: AudioContext; level: GainNode; fans: OscillatorNode[]; air: GainNode; filter: BiquadFilterNode } | null = null;

/** Four small engines and the wind around them. Call it all the time. `speed` is in meters a second, and `wind` goes from 0 to 1. */
export function whine(on: boolean, speed: number, wind: number): void {
  if (!ctx || (!on && !whining)) return;
  if (!whining || whining.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter(), air = ctx.createGain(), noise = ctx.createBufferSource(), band = ctx.createBiquadFilter();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    level.gain.value = air.gain.value = 0; filter.type = 'lowpass'; filter.frequency.value = 900;
    const fans = ['sawtooth', 'sawtooth', 'triangle'].map((type, i) => { const o = ctx!.createOscillator(), g = ctx!.createGain(); o.type = type as OscillatorType; o.detune.value = [-9, 11, 1204][i]; g.gain.value = [0.5, 0.5, 0.35][i]; o.connect(g).connect(filter); o.start(); return o; });
    filter.connect(level).connect(out);
    noise.buffer = buffer; noise.loop = true; band.type = 'bandpass'; band.frequency.value = 850; band.Q.value = 0.5;
    noise.connect(band).connect(air).connect(out); noise.start();
    whining = { ctx, level, fans, air, filter };
  }
  const t = ctx.currentTime, loud = on && !muted ? 1 : 0, pace = Math.min(1.5, speed / 14);
  whining.level.gain.setTargetAtTime(loud * (0.026 + pace * 0.024), t, 0.09);
  whining.filter.frequency.setTargetAtTime(500 + pace * 900 + wind * 900, t, 0.09);
  for (const o of whining.fans) o.frequency.setTargetAtTime(96 + pace * 118 + wind * 46, t, 0.09);
  whining.air.gain.setTargetAtTime(loud * (pace * 0.045 + wind * 0.11), t, 0.12);
}

let straining: { ctx: AudioContext; level: GainNode; spring: OscillatorNode; creak: OscillatorNode } | null = null;

/** A spring being wound up, for as long as the packer is on the way down. Call it all the time. `k` is how far, 0 to 1. */
export function strain(on: boolean, k: number, much: boolean): void {
  if (!ctx || (!on && !straining)) return;
  if (!straining || straining.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter(), spring = ctx.createOscillator(), creak = ctx.createOscillator(), depth = ctx.createGain();
    level.gain.value = 0; filter.type = 'lowpass'; filter.frequency.value = 1500; depth.gain.value = 26;
    spring.type = 'triangle'; creak.type = 'square';
    creak.connect(depth).connect(spring.frequency);
    spring.connect(filter).connect(level).connect(out);
    spring.start(); creak.start();
    straining = { ctx, level, spring, creak };
  }
  const t = ctx.currentTime;
  straining.level.gain.setTargetAtTime(on && !muted ? 0.09 + k * 0.05 : 0, t, on ? 0.03 : 0.015);
  straining.spring.frequency.setTargetAtTime(150 + k * 330 + (much ? 90 : 0), t, 0.03);
  straining.creak.frequency.setTargetAtTime(much ? 31 : 13 + k * 9, t, 0.03);
}

let humming: { ctx: AudioContext; level: GainNode; filter: BiquadFilterNode } | null = null;

/** The laser's own noise. Call it all the time: it fades itself in and out, and roars while something burns. */
export function hum(on: boolean, biting: boolean): void {
  if (!ctx || (!on && !humming)) return;
  if (!humming || humming.ctx !== ctx) {
    const level = ctx.createGain(), filter = ctx.createBiquadFilter();
    level.gain.value = 0;
    filter.type = 'lowpass';
    for (const [freq, type] of [[55, 'sawtooth'], [55.7, 'sawtooth'], [110.4, 'square']] as const) {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.value = freq;
      o.connect(filter); o.start();
    }
    filter.connect(level).connect(out);
    humming = { ctx, level, filter };
  }
  const t = ctx.currentTime;
  humming.level.gain.setTargetAtTime(on && !muted ? (biting ? 0.17 : 0.1) : 0, t, 0.06);
  humming.filter.frequency.setTargetAtTime(biting ? 2400 : 700, t, 0.05);
}

let purring: { ctx: AudioContext; level: GainNode; low: OscillatorNode; high: OscillatorNode; edge: GainNode; beat: OscillatorNode; fear: GainNode } | null = null;
/** A small star in its magnets. Call it all the time. `near` is how close it is to something it must not touch, `heat` how angry it is, both 0 to 1. */
export function purr(on: boolean, near: number, heat: number): void {
  if (!ctx || (!on && !purring)) return;
  if (!purring || purring.ctx !== ctx) {
    const level = ctx.createGain(), low = ctx.createOscillator(), fifth = ctx.createOscillator(), high = ctx.createOscillator(), edge = ctx.createGain(), beat = ctx.createOscillator(), depth = ctx.createGain(), fear = ctx.createGain(), chop = ctx.createGain();
    level.gain.value = edge.gain.value = fear.gain.value = 0;
    low.type = 'triangle'; fifth.type = 'sine'; fifth.frequency.value = 165.4; high.type = 'sawtooth';
    chop.gain.value = 0.5; depth.gain.value = 0.5; beat.type = 'square'; beat.connect(depth).connect(chop.gain); // the warning crackles, and faster as it gets near
    const soft = ctx.createBiquadFilter(); soft.type = 'bandpass'; soft.frequency.value = 1900; soft.Q.value = 0.8;
    low.connect(level); fifth.connect(level); level.connect(out);
    high.connect(soft).connect(chop).connect(edge).connect(out);
    const siren = ctx.createOscillator(), sweep = ctx.createOscillator(), wide = ctx.createGain(); siren.type = 'triangle'; siren.frequency.value = 620; sweep.frequency.value = 1.3; wide.gain.value = 140;
    sweep.connect(wide).connect(siren.frequency); siren.connect(fear).connect(out);
    for (const o of [low, fifth, high, beat, siren, sweep]) o.start();
    purring = { ctx, level, low, high, edge, beat, fear };
  }
  const t = ctx.currentTime, loud = on && !muted ? 1 : 0;
  purring.level.gain.setTargetAtTime(loud * (0.09 + heat * 0.05), t, 0.08);
  purring.low.frequency.setTargetAtTime(110 + heat * 48 + near * 30, t, 0.06);
  purring.high.frequency.setTargetAtTime(210 + near * 420, t, 0.04);
  purring.beat.frequency.setTargetAtTime(9 + near * 34, t, 0.04);
  purring.edge.gain.setTargetAtTime(loud * near * near * 0.16, t, 0.03);
  purring.fear.gain.setTargetAtTime(loud * Math.max(0, heat - 0.6) * 0.09, t, 0.1);
}

/** The tune's own note for each lane, all in one scale with the bass. */
function chime(lane: number, level: number): void {
  const f = [440, 523.3, 659.3, 784][lane];
  tone(f, f, 0, 0.24, 'triangle', level);
  tone(f * 2, f * 2, 0, 0.12, 'square', level * 0.18);
}

/** A bullet on a steel plate: a few tones that do not belong together. `f` is how big the plate sounds. */
/** Asleep for thirty one years: in, and out again. */
export function snore(): void {
  if (!ctx || muted) return;
  for (let i = 0; i < 15; i++) { const k = i / 14; tone(62 + 34 * k, 54 + 30 * k, i * 0.075, 0.07, 'sawtooth', 0.035 + 0.05 * Math.sin(k * Math.PI)); rush(500 + 700 * k, 300, i * 0.075, 0.06, 0.05 + 0.07 * k); }
  tone(760, 420, 1.5, 0.75, 'sine', 0.022); rush(1500, 500, 1.45, 0.9, 0.07);
}
/** A sheep, `far` away or not. */
function bleat(at: number, level: number, f = 430): void { for (let i = 0; i < 9; i++) { tone(f * (1 - i * 0.012), f * 0.86, at + i * 0.062, 0.058, 'sawtooth', level * (1 - i * 0.07)); tone(f * 2.6, f * 2.3, at + i * 0.062, 0.05, 'square', level * 0.28); } }
const pops = (n: number, over: number, level: number) => { for (let i = 0; i < n; i++) { const t = over * Math.random(); tone(500 + 900 * Math.random(), 1500, t, 0.035, 'sine', level); rush(6000, 2500, t, 0.025, level * 1.8); } };
/** What a shell sounds like when you shake it. `what` counts like FILLINGS. */
function rattle(what: number): void {
  clang(190, 0, 0.05); clang(210, 0.28, 0.04);
  if (what === 0) { rush(5200, 1500, 0.02, 0.32, 0.3); return rush(4600, 1200, 0.36, 0.5, 0.26); } // like a very old cushion
  if (what === 1) return bleat(0.12, 0.09, 350);
  if (what === 2) return [0, 0.17, 0.34, 0.5].forEach((t, i) => { tone(150 + 60 * (i % 2), 320, t, 0.15, 'sine', 0.22); rush(900, 300, t, 0.13, 0.26); });
  if (what === 3) return pops(16, 0.6, 0.1);
  if (what === 4) return [0, 0.22, 0.42].forEach((t) => { rush(700, 160, t, 0.12, 0.5); tone(105, 60, t, 0.1, 'sine', 0.2); });
  if (what === 5) { tone(440, 400, 0.1, 0.32, 'sawtooth', 0.1); tone(660, 610, 0.1, 0.32, 'square', 0.04); return pops(8, 0.5, 0.05); }
  [0, 0.24, 0.45].forEach((t) => { tone(420, 210, t, 0.17, 'sine', 0.12); tone(700, 300, t + 0.03, 0.12, 'triangle', 0.05); });
}
/** The wrong one goes off. */
function misfire(what: number, level = 1): void {
  rush(4200, 60, 0, 0.7, 0.95 * level); tone(120, 32, 0, 0.5, 'square', 0.34 * level);
  if (what === 1) { bleat(0.42, 0.14 * level); return bleat(1.35, 0.1 * level, 400); }
  if (what === 2) { rush(800, 110, 0.06, 0.6, 0.7 * level); return [0.4, 0.62, 0.75, 1.0, 1.3].forEach((t) => { tone(260, 90, t, 0.09, 'sine', 0.16 * level); rush(1500, 400, t, 0.06, 0.2 * level); }); }
  if (what === 3) return pops(46, 1.3, 0.09 * level);
  if (what === 4) { [0.3, 0.5, 0.64, 0.9].forEach((t) => rush(600, 140, t, 0.12, 0.45 * level)); return pops(9, 1.6, 0.045 * level); }
  if (what === 5) { [523, 659, 784].forEach((f, i) => tone(f, f, 0.12 + i * 0.09, 0.22, 'square', 0.07 * level)); tone(420, 880, 0.5, 0.5, 'sawtooth', 0.07 * level); return pops(22, 1, 0.05 * level); }
  tone(300, 90, 0.05, 0.5, 'sine', 0.3 * level); [0.4, 0.55, 0.8].forEach((t) => tone(520, 240, t, 0.16, 'sine', 0.1 * level));
}
function clang(f: number, at: number, level: number): void {
  [[1, 0.5], [2.76, 0.34], [5.4, 0.2], [8.9, 0.1]].forEach(([k, len], i) => tone(f * k, f * k * 0.995, at, len, 'sine', level / (1 + i * 0.7)));
  rush(7000, 2500, at, 0.05, level * 1.4);
}
/** A big spring that has been let go. */
function twang(at: number, level: number): void { for (let i = 0; i < 7; i++) { const f = 210 - i * 11; tone(f * (i % 2 ? 1.35 : 1), f * (i % 2 ? 1 : 1.35), at + i * 0.062, 0.062, 'triangle', level * (1 - i / 8)); } tone(840, 620, at, 0.3, 'sine', level * 0.3); }
/** The sentry's gun: `shots` rounds, close together. */
function chatter(shots: number): void {
  for (let i = 0; i < shots; i++) { rush(4600, 260, i * 0.048, 0.075, 0.5); tone(190, 62, i * 0.048, 0.06, 'square', 0.17); }
}

/** Mains hum with teeth: electricity going where it should not. */
function buzz(at: number, len: number, level: number, f: number): void {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at, g = ctx.createGain(), chop = ctx.createGain(), wave = ctx.createOscillator();
  wave.type = 'square'; wave.frequency.value = f * 0.31; chop.gain.value = 0.6;
  const deep = ctx.createGain(); deep.gain.value = 0.4;
  wave.connect(deep).connect(chop.gain);
  for (const k of [1, 2.01, 5.03]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * k; o.connect(chop); o.start(t); o.stop(t + len + 0.02); }
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level * 0.5, t + 0.008); g.gain.setValueAtTime(level * 0.5, t + len * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  chop.connect(g).connect(out);
  wave.start(t); wave.stop(t + len + 0.02);
}

/** The hatch bangs open and the pod rushes away. */
export function playLaunch(): void {
  tone(95, 38, 0.05, 0.3, 'square', 0.2);
  rush(2600, 260, 0.1, 1.5, 0.3);
}

/** The moments of the squad's drop. See SHOTS in scene/drop.ts for when they come. */
export type DropCue = 'press' | 'pod' | 'burn' | 'cloud' | 'fall' | 'brake' | 'near' | 'hit';
export function playDrop(cue: DropCue): void {
  if (!ctx || muted) return;
  if (cue === 'press' || fader?.ctx !== ctx) { const level = ctx.createGain(); level.connect(out); fader = { ctx, level }; }
  dropping = true;
  switch (cue) {
    case 'press': // a heavy switch, two blasts of the horn, and the drive for the hatches
      tone(140, 46, 0, 0.16, 'square', 0.3); rush(3200, 300, 0, 0.18, 0.3);
      for (const at of [0.22, 0.78]) { tone(311, 305, at, 0.36, 'sawtooth', 0.09); tone(233, 229, at, 0.36, 'sawtooth', 0.09); }
      rush(140, 900, 0.1, 1.8, 0.22); break;
    case 'pod': tone(120, 30, 0, 0.38, 'square', 0.26); rush(3600, 180, 0.02, 1.1, 0.42); break;
    case 'burn': rush(500, 1300, 0, 4.7, 0.5); rush(160, 260, 0, 4.7, 0.7); tone(52, 40, 0, 4.4, 'sawtooth', 0.09); break;
    case 'cloud': rush(2600, 5200, 0, 1.7, 0.13); break;
    case 'fall': rush(900, 3400, 0, 1.6, 0.42); tone(1500, 620, 0, 3.3, 'sine', 0.035); break;
    case 'brake': tone(88, 28, 0, 0.6, 'square', 0.34); rush(5200, 700, 0, 2.05, 0.6); rush(240, 120, 0, 2.05, 0.6); break;
    case 'near': tone(90, 34, 0, 0.4, 'square', 0.14); rush(700, 90, 0, 0.7, 0.4); break;
    case 'hit': tone(70, 21, 0, 1.3, 'square', 0.5); tone(150, 32, 0, 0.3, 'sawtooth', 0.35); rush(4200, 50, 0, 2.4, 1); rush(1600, 400, 0.3, 1.4, 0.16);
  }
  dropping = false;
}
export function hushDrop(): void {
  if (fader && fader.ctx.state !== 'closed') fader.level.gain.setTargetAtTime(0, fader.ctx.currentTime, 0.08);
  fader = null;
}

/** The slip is filed: `coins` ticks as the total runs up, and a bell. */
export function playBanked(coins: number): void {
  for (let i = 0; i < coins; i++) tone(1300 + i * 70, 1250 + i * 70, i * 0.055, 0.035, 'square', 0.05);
  [1318, 1976].forEach((f, i) => tone(f, f, coins * 0.055 + i * 0.07, 0.3, 'triangle', 0.13));
}

/** A fine is paid: the total runs down, and the till shuts. */
export function playFined(): void {
  for (let i = 0; i < 9; i++) tone(1000 - i * 80, 960 - i * 80, i * 0.05, 0.04, 'square', 0.05);
  rush(1100, 90, 0.47, 0.16, 0.5); tone(104, 40, 0.47, 0.3, 'square', 0.26);
}

/** Something new is yours: the stamp comes down hard, and then a small fanfare. */
export function playBought(): void {
  rush(1500, 90, 0.02, 0.18, 0.7); tone(130, 40, 0.02, 0.22, 'square', 0.3);
  [784, 988, 1175, 1568].forEach((f, i) => tone(f, f, 0.24 + i * 0.085, i === 3 ? 0.5 : 0.12, 'triangle', 0.15));
}

/** `step` is how many arrows are in, so a code climbs as you enter it. In the Airburst it is the beat, or the lane, on a tower how many wires are in, in a mine pod how many its panel has, and in a clone how many rings fit. */
/** One burst of what a drone carries. */
function bark(dog: DogId): void {
  switch (DOGS[dog].gun) {
    case 'rifle': [0, 0.065, 0.13].forEach((t) => { rush(6500, 500, t, 0.05, 0.4); tone(260, 90, t, 0.05, 'square', 0.13); }); return;
    case 'laser': tone(1240, 1180, 0, 0.34, 'sawtooth', 0.045); return tone(620, 590, 0, 0.34, 'triangle', 0.12);
    case 'flame': rush(900, 2600, 0, 0.55, 0.42); return rush(260, 160, 0, 0.55, 0.4);
    case 'arc': buzz(0, 0.24, 0.2, 110); rush(9000, 2200, 0, 0.12, 0.4); return;
    case 'gas': return rush(7000, 3000, 0, 0.5, 0.26);
  }
}

export function play(e: GameEvent | 'dock-in' | 'dock-stands' | 'dock-shut' | 'bar-up' | 'step-done' | 'diver-down', step = 0): void {
  switch (e) {
    case 'extract-call': rush(900, 4200, 0, 0.22, 0.2); rush(3000, 1500, 0.24, 0.9, 0.07); return tone(1240, 1240, 0.1, 0.06, 'square', 0.07);
    case 'extract-arrow': case 'extract-known': { const f = [660, 880, 740, 990, 830, 1110, 930, 1240][step % 8]; tone(f, f, 0, 0.07, 'square', 0.09); if (e === 'extract-known') { tone(1320, 1320, 0.16, 0.08, 'triangle', 0.18); tone(1760, 1760, 0.26, 0.16, 'triangle', 0.18); } return; }
    case 'extract-ready': [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.08, 0.2, 'triangle', 0.2)); rush(300, 2600, 0.3, 0.7, 0.14); return tone(98, 196, 0.3, 0.8, 'sawtooth', 0.07);
    case 'pickup-ring': rush(2400, 1200, 0, 0.06, 0.2); [0.25, 1.35].forEach((at) => { for (let i = 0; i < 12; i++) tone(i % 2 ? 1380 : 1100, i % 2 ? 1380 : 1100, at + i * 0.055, 0.06, 'triangle', 0.13); }); return;
    case 'pickup-yes': rush(1800, 4200, 0, 0.09, 0.24); tone(300, 210, 0, 0.07, 'square', 0.1); return rush(2600, 1500, 0.12, 0.8, 0.05);
    case 'arrow': return tone(420 * 1.09 ** step, 400 * 1.09 ** step, 0, 0.09, 'triangle', 0.22);
    case 'wrong-arrow': return tone(170, 90, 0, 0.22, 'sawtooth', 0.14);
    case 'decoded': [620, 780, 1040].forEach((f, i) => tone(f, f, i * 0.07, 0.13, 'triangle', 0.2)); return;
    case 'locked-right': tone(130, 50, 0, 0.18, 'square', 0.16); tone(880, 880, 0.1, 0.2, 'triangle', 0.16); return;
    case 'locked-wrong': tone(130, 50, 0, 0.18, 'square', 0.16); tone(300, 140, 0.12, 0.45, 'triangle', 0.2); [0.5, 0.75, 1].forEach((t) => tone(196, 190, t, 0.13, 'square', 0.09)); return;
    case 'laser-on': rush(300, 5000, 0, 0.5, 0.3); return tone(90, 700, 0, 0.4, 'sawtooth', 0.12);
    case 'laser-off': return tone(500, 45, 0, 0.7, 'sawtooth', 0.12);
    case 'kill': rush(3200, 400, 0, 0.22, 0.3); return;
    case 'big-kill': rush(1800, 80, 0, 0.8, 0.5); return tone(120, 34, 0, 0.5, 'square', 0.22);
    case 'diver-burned': return tone(760, 180, 0, 0.6, 'sawtooth', 0.16);
    case 'loaded': tone(210, 120, 0, 0.07, 'square', 0.12); return tone(330, 300, 0.07, 0.05, 'square', 0.1);
    case 'next-call': tone(660, 660, 0, 0.06, 'triangle', 0.1); return tone(880, 880, 0.09, 0.08, 'triangle', 0.1);
    case 'computer-back': return tone(520, 780, 0, 0.12, 'triangle', 0.16);
    case 'out-of-reach': [0, 0.09].forEach((at) => tone(190, 170, at, 0.06, 'square', 0.09)); return;
    case 'dead-key': case 'not-ready': return tone(150, 140, 0, 0.06, 'square', 0.08);
    case 'shell-away': rush(700, 60, 0, 0.5, 0.45); tone(80, 36, 0, 0.3, 'square', 0.2); return tone(1500, 420, 0.35, 0.75, 'sine', 0.06); // the gun, then the whistle
    case 'shell-hit': rush(2600, 50, 0, 1.3, 0.75); return tone(90, 26, 0, 0.8, 'square', 0.3);
    case 'light-away': rush(1500, 140, 0, 0.22, 0.38); tone(140, 58, 0, 0.16, 'square', 0.17); return tone(2300, 900, 0.2, 0.55, 'sine', 0.045); // a lighter gun, and a shorter whistle
    case 'light-hit': rush(4200, 90, 0, 0.7, 0.6); return tone(150, 40, 0, 0.36, 'square', 0.22);
    case 'napalm-away': rush(520, 50, 0, 0.6, 0.45); tone(66, 30, 0, 0.36, 'square', 0.2); return tone(1000, 260, 0.4, 0.8, 'sine', 0.06);
    case 'napalm-hit': rush(900, 60, 0, 0.5, 0.6); tone(74, 28, 0, 0.5, 'square', 0.22); rush(300, 1500, 0.08, 0.9, 0.5); return rush(1500, 260, 0.7, 2.6, 0.28); // a thump, the whoosh as it catches, and then it burns
    case 'ablaze': rush(400, 3000, 0, 1.4, 0.5); [392, 523, 659].forEach((f, i) => tone(f, f, 0.1 + i * 0.09, 0.3, 'triangle', 0.16)); return;
    case 'lined-up': [880, 1174].forEach((f, i) => tone(f, f, i * 0.08, 0.1, 'triangle', 0.14)); return;
    case 'wave-locked': tone(660, 660, 0, 0.09, 'square', 0.12); tone(990, 990, 0.08, 0.3, 'triangle', 0.3); return buzz(0.02, 0.22, 0.16, 120);
    case 'wave-loose': tone(300, 150, 0, 0.3, 'square', 0.16); return tone(311, 140, 0, 0.3, 'square', 0.12);
    case 'wave-next': return tone(520, 640, 0, 0.06, 'triangle', 0.14);
    case 'ems-away': rush(300, 3600, 0, 0.75, 0.4); return tone(1500, 260, 0, 0.75, 'sine', 0.13);
    case 'ems-hit': rush(9000, 90, 0, 1.5, 0.9); tone(150, 26, 0, 1.1, 'square', 0.36); buzz(0.03, 0.9, 0.55, 100); buzz(0.85, 0.5, 0.26, 82); return tone(1300, 40, 0.05, 1.7, 'sawtooth', 0.1); // everything winds down
    case 'sighted': [0, 0.06].forEach((t) => tone(1760, 1760, t, 0.045, 'square', 0.075)); return;
    case 'precision-fire': rush(12000, 2500, 0, 0.09, 0.7); return tone(3200, 300, 0, 0.08, 'sawtooth', 0.14); // no whistle: the crack of it, and then it is there
    case 'precision-hit': rush(14000, 700, 0, 0.12, 1); rush(4200, 34, 0, 2.6, 1); rush(420, 45, 0.1, 2.8, 0.75); tone(110, 18, 0, 1.5, 'square', 0.42); tone(52, 24, 0, 1.9, 'sine', 0.6); return tone(260, 28, 0, 0.3, 'sawtooth', 0.28); // slap, blast, and a long roll of thunder
    case 'over-mark': [0, 0.09, 0.18].forEach((t) => tone(1480, 1480, t, 0.07, 'square', 0.07)); return;
    case 'bombs-away': tone(150, 60, 0, 0.16, 'square', 0.22); return tone(1300, 330, 0.12, 1, 'sine', 0.07); // the clamps, then the whistle
    case 'bomb-hit': rush(2400, 45, 0, 1.2, 0.5); return tone(84, 26, 0, 0.6, 'square', 0.2);
    case 'bomb-stuck': rush(900, 60, 0, 0.35, 0.6); return tone(110, 38, 0, 0.3, 'square', 0.24);
    case 'canister': tone(190, 80, 0, 0.07, 'square', 0.16); return rush(3200, 1200, 0, 0.05, 0.16);
    case 'canister-open': rush(9000, 2600, 0, 0.06, 0.4); return tone(720, 240, 0, 0.05, 'square', 0.08); // a crack in the air
    case 'bomblet': { const k = 0.8 + Math.random() * 0.5; rush(3600 * k, 120, 0, 0.2, 0.26); return tone(150 * k, 46, 0, 0.1, 'square', 0.12); }
    case 'lock': return tone(1180, 1180, 0, 0.045, 'square', 0.05);
    case 'lock-junk': [0, 0.11].forEach((t) => tone(247, 233, t, 0.085, 'square', 0.13)); return; // the pods are happy, nobody else is
    case 'rocket-hit': { const k = 0.85 + Math.random() * 0.35; rush(4200 * k, 60, 0, 0.75, 0.5); return tone(120 * k, 30, 0, 0.35, 'square', 0.2); }
    case 'junk-hit': rush(1500, 90, 0.02, 1.5, 0.5); return [0.12, 0.27, 0.36, 0.55, 0.8].forEach((t) => rush(900, 200, t, 0.09, 0.28)); // and then it all comes down
    case 'mind-divers': [0, 0.1, 0.2].forEach((t) => tone(330, 330, t, 0.07, 'square', 0.16)); return;
    case 'smoke-hit': rush(700, 70, 0, 0.22, 0.4); tone(120, 45, 0, 0.16, 'square', 0.16); return rush(3800, 1400, 0.05, 2.2, 0.12); // a thump, and a long hiss
    case 'gas-hit': rush(900, 70, 0, 0.3, 0.5); tone(105, 38, 0, 0.25, 'square', 0.2); rush(5600, 2100, 0.05, 3.4, 0.16); return tone(240, 90, 0.1, 1.2, 'sine', 0.08);
    case 'gone-mad': { const k = 0.7 + Math.random() * 0.7; tone(420 * k, 900 * k, 0, 0.09, 'square', 0.05); return tone(900 * k, 260 * k, 0.1, 0.16, 'square', 0.05); } // something in there has lost its mind
    case 'dash': [0, 0.13].forEach((t) => tone(2300, 2300, t, 0.09, 'triangle', 0.16)); return; // a whistle
    case 'across': return tone(880, 1320, 0, 0.12, 'triangle', 0.16);
    case 'diver-gassed': tone(300, 150, 0, 0.3, 'square', 0.16); return rush(1400, 500, 0.02, 0.25, 0.2);
    case 'warn': return tone(520, 1040, 0, 0.24, 'square', 0.07); // whoop
    case 'pulled': rush(500, 2600, 0, 0.5, 0.3); return tone(140, 210, 0, 0.4, 'sawtooth', 0.09);
    case 'punched': rush(5200, 420, 0, 0.9, 0.7); tone(70, 34, 0, 0.5, 'square', 0.3); return tone(180, 640, 0.02, 0.8, 'sawtooth', 0.1); // the burners catch
    case 'scraped': [0, 0.05, 0.12, 0.2].forEach((t) => rush(5200, 700, t, 0.09, 0.5)); return tone(200, 90, 0, 0.3, 'sawtooth', 0.14);
    case 'big-blast': rush(9000, 30, 0, 3.4, 1.1); rush(500, 28, 0.05, 4.2, 1.2); tone(62, 20, 0, 2.2, 'square', 0.4); return tone(120, 24, 0, 0.9, 'sawtooth', 0.3);
    case 'wave-hit': rush(6000, 120, 0, 1, 0.9); return [0, 0.16, 0.34].forEach((t) => tone(210, 96, t, 0.16, 'square', 0.2)); // everything on the panel at once
    case 'burst': for (let i = 0; i < 4; i++) { rush(4300 - i * 250, 260, i * 0.026, 0.05, 0.34); tone(150 + Math.random() * 14, 62, i * 0.026, 0.045, 'square', 0.15); } return; // brrt
    case 'guns-on': return tone(60, 38, 0, 0.5, 'sawtooth', 0.12);
    case 'brushed': [0, 0.05, 0.11, 0.16, 0.25, 0.33].forEach((t) => rush(5200 + Math.random() * 3000, 1800, t, 0.09, 0.4)); return tone(150, 80, 0, 0.3, 'sawtooth', 0.09);
    case 'tree-hit': rush(2600, 90, 0, 0.6, 0.9); tone(170, 44, 0, 0.35, 'square', 0.3); return [0.04, 0.1, 0.13, 0.24, 0.3, 0.46].forEach((t) => { rush(6200, 900, t, 0.06, 0.5); tone(700 + Math.random() * 500, 240, t, 0.05, 'square', 0.1); }); // a trunk goes, and then the branches
    case 'wave-past': return rush(1600, 200, 0, 1.2, 0.3);
    case 'hovering': rush(500, 2200, 0, 0.6, 0.2); return tone(700, 1050, 0.1, 0.18, 'triangle', 0.12); // the engines swing down
    case 'winch-on': tone(120, 95, 0, 0.09, 'square', 0.16); return rush(3000, 800, 0, 0.06, 0.2);
    case 'winch-off': tone(95, 70, 0, 0.12, 'square', 0.18); return rush(2200, 500, 0, 0.08, 0.24); // the brake
    case 'cannon': rush(3000, 110, 0, 0.13, 0.42); return tone(150, 48, 0, 0.11, 'square', 0.2);
    case 'hull-hit': rush(1800, 160, 0, 0.16, 0.4); [1, 2.7, 4.3].forEach((k) => tone(230 * k, 215 * k, 0, 0.22 / k, 'sine', 0.13 / k)); return;
    case 'cargo-down': rush(900, 60, 0, 0.7, 0.7); tone(84, 30, 0, 0.45, 'square', 0.3); return [880, 1174].forEach((f, i) => tone(f, f, 0.2 + i * 0.09, 0.12, 'triangle', 0.16)); // five tons, and the all clear
    case 'cargo-up': tone(420, 210, 0, 0.25, 'sawtooth', 0.12); return rush(900, 200, 0, 0.3, 0.3);
    case 'cargo-free': [0, 0.07].forEach((t) => { rush(5200, 900, t, 0.06, 0.5); tone(260, 120, t, 0.08, 'square', 0.22); }); return rush(7000, 3000, 0.1, 0.4, 0.14); // both pairs of clamps
    case 'cargo-cut': [0, 0.4].forEach((t) => tone(520, 380, t, 0.3, 'square', 0.1)); rush(5200, 900, 0, 0.08, 0.5); return tone(900, 260, 0.1, 1, 'sine', 0.09);
    case 'cargo-crash': rush(2600, 50, 0, 1.4, 0.8); tone(80, 25, 0, 0.8, 'square', 0.32); return [0.2, 0.42, 0.58, 0.68].forEach((t, i) => { rush(4200, 600, t, 0.07, 0.4 - i * 0.07); tone(340 - i * 40, 190, t, 0.07, 'square', 0.12); });
    case 'aboard': [180, 270, 405].forEach((f, i) => tone(f, f * 1.5, i * 0.12, 0.35, 'sawtooth', 0.06)); return rush(300, 1600, 0, 0.6, 0.16); // it wakes up
    case 'climbed-in': tone(190, 90, 0, 0.12, 'square', 0.2); return rush(1800, 260, 0, 0.16, 0.34); // a lid of steel
    case 'missile': rush(900, 5200, 0, 0.5, 0.3); rush(300, 90, 0, 0.25, 0.3); return tone(140, 420, 0, 0.35, 'sawtooth', 0.05);
    case 'autocannon': rush(3400, 130, 0, 0.12, 0.4); return tone(170, 52, 0, 0.1, 'square', 0.2);
    case 'tank-gun': rush(6800, 60, 0, 0.75, 0.85); rush(500, 50, 0.05, 0.9, 0.45); tone(120, 26, 0, 0.5, 'square', 0.36); return tone(900, 340, 0.34, 0.07, 'square', 0.05); // the crack, the roll, and the breech
    case 'flak': rush(5200, 190, 0, 0.2, 0.5); tone(140, 44, 0, 0.16, 'square', 0.22); return rush(2600, 300, 0.24, 0.16, 0.24);
    case 'flamer': if (Math.random() > 0.3) return; return rush(760 + Math.random() * 300, 260, 0, 0.34, 0.2); // many small breaths make one long roar
    case 'rifle': rush(5600, 700, 0, 0.045, 0.3); return tone(320, 120, 0, 0.035, 'square', 0.1);
    case 'deflect': if (Math.random() > 0.6) return; [1, 2.32, 3.9].forEach((k) => tone(520 * k * (0.9 + Math.random() * 0.2), 500 * k, 0.2, 0.2 / k, 'sine', 0.1 / k)); return;
    case 'minigun': rush(4800, 420, 0, 0.055, 0.34); return tone(205, 85, 0, 0.045, 'square', 0.14);
    case 'beat': { // a march: drum on every beat, snare on two and four, and a bass line that turns every eight
      tone(170, 48, 0, 0.16, 'triangle', 0.4);
      if (step % 2) rush(6000, 1800, 0, 0.11, 0.13);
      const root = [110, 110, 130.8, 146.8][Math.floor(step / 8) % 4];
      return tone(root * (step % 4 === 3 ? 1.5 : 1), root * (step % 4 === 3 ? 1.5 : 1), 0, 0.24, 'sawtooth', 0.08);
    }
    case 'volley': case 'volley-weak': { // the barrels, one shot at a time
      const shots = e === 'volley' ? 10 : 5;
      for (let i = 0; i < shots; i++) { rush(5200 - i * 180, 420, i * 0.032, 0.05, 0.3); tone(210, 90, i * 0.032, 0.04, 'square', 0.13); }
      return;
    }
    case 'airburst': rush(5200, 300, 0, 0.32, 0.36); return;
    case 'airburst-weak': rush(2600, 300, 0, 0.22, 0.24); return;
    case 'note-hit': return chime(step, 0.2);
    case 'stray': rush(1400, 80, 0, 0.5, 0.36); return tone(233, 220, 0, 0.3, 'sawtooth', 0.09);
    case 'note-missed': return tone(110, 98, 0, 0.1, 'square', 0.08);
    case 'rail-ready': [990, 990].forEach((f, i) => tone(f, f, i * 0.12, 0.08, 'square', 0.1)); return;
    case 'rail-fire': return tone(240, 3200, 0, 0.4, 'sawtooth', 0.1); // charging
    case 'rail-hit': rush(9000, 90, 0, 1.1, 0.8); tone(2400, 60, 0, 0.35, 'sawtooth', 0.2); return tone(70, 24, 0, 0.9, 'square', 0.3);
    case 'part-up': tone(320, 520, 0, 0.09, 'triangle', 0.14); return rush(3000, 900, 0, 0.06, 0.1);
    case 'part-turn': tone(180, 240, 0, 0.08, 'sawtooth', 0.06); tone(900, 700, 0.07, 0.03, 'square', 0.07); return rush(4200, 1500, 0.06, 0.05, 0.16); // a servo, then its stop
    case 'cart-packed': case 'part-in': rush(2400, 140, 0, 0.22, 0.6); tone(128, 46, 0, 0.24, 'square', 0.28); [0.1, 0.15].forEach((t) => { tone(1500, 900, t, 0.03, 'square', 0.08); rush(6000, 2500, t, 0.04, 0.2); }); return tone(1046, 1046, 0.13, 0.22, 'triangle', 0.12); // the thud, two clips, and a chime
    case 'part-no': rush(1200, 200, 0, 0.12, 0.35); return tone(150, 110, 0, 0.14, 'square', 0.12);
    case 'pour': for (let i = 0; i < 24; i++) { const at = 0.12 + i * 0.03 + Math.random() * 0.03; rush(5200 - i * 90, 900, at, 0.05, 0.22); tone(500 + Math.random() * 1500, 420, at, 0.035, i % 3 ? 'triangle' : 'square', 0.06); } return rush(1400, 300, 0.05, 0.85, 0.22); // a cupboard, falling down the stairs
    case 'lid-on': rush(1500, 160, 0, 0.18, 0.5); return tone(170, 70, 0, 0.16, 'square', 0.18);
    case 'hop': return tone(260, 820, 0, 0.26, 'sine', 0.16); // boing
    case 'bonk': [1, 2.4, 4.1].forEach((k) => tone(415 * k, 408 * k, 0, 0.7 / k, 'sine', 0.24 / k)); return tone(190, 120, 0, 0.07, 'square', 0.16); // a head, and then a long steel bar
    case 'thud': rush(1300, 140, 0, 0.16, 0.45); return tone(120, 52, 0, 0.16, 'square', 0.18);
    case 'big-thud': rush(1900, 70, 0, 0.34, 0.85); tone(96, 30, 0, 0.32, 'square', 0.32); [0.05, 0.09, 0.14, 0.2].forEach((t) => { rush(5200, 1400, t, 0.05, 0.26); tone(620 + 700 * Math.random(), 420, t, 0.04, 'square', 0.06); }); return tone(150, 330, 0.08, 0.2, 'sine', 0.1); // and the springs under it
    case 'pop-out': [0, 0.07, 0.13].forEach((t, i) => tone(520 + i * 170, 1250 + i * 200, t, 0.09, 'sine', 0.13)); return [0.42, 0.52, 0.66].forEach((t) => rush(5200, 1600, t, 0.04, 0.26));
    case 'lid-shut': rush(2200, 60, 0, 0.4, 0.8); tone(110, 34, 0, 0.3, 'square', 0.3); return [0.16, 0.4, 0.62, 0.8].forEach((t) => tone(150, 176, t, 0.16, 'sawtooth', 0.06)); // it does not like this
    case 'latch': rush(6000, 1500, 0, 0.05, 0.6); tone(1400, 760, 0, 0.05, 'square', 0.14); return tone(240, 120, 0.02, 0.07, 'square', 0.18);
    case 'lid-pop': tone(180, 920, 0, 0.3, 'sawtooth', 0.14); return rush(1200, 4200, 0, 0.24, 0.4);
    case 'box-shut': [660, 880, 1175].forEach((f, i) => tone(f, f, i * 0.07, 0.16, 'triangle', 0.17)); return rush(700, 1500, 0.2, 0.5, 0.14);
    case 'to-pod': return tone(240, 900, 0, 0.5, 'sine', 0.14);
    case 'rammed': rush(2600, 40, 0, 0.9, 1); tone(74, 24, 0, 0.7, 'square', 0.4); return [1, 2.3, 3.9].forEach((k) => tone(140 * k, 136 * k, 0, 0.9 / k, 'sine', 0.2 / k));
    case 'web-rub': return rush(5200, 2600, 0, 0.09, 0.09);
    case 'web-off': rush(7600, 1400, 0, 0.2, 0.3); return [0.02, 0.06, 0.09].forEach((t) => tone(1500 + 900 * Math.random(), 700, t, 0.03, 'triangle', 0.05)); // it tears, thread by thread
    case 'gary-up': tone(120, 190, 0, 0.3, 'sawtooth', 0.09); [0.55, 0.62, 0.86, 0.94].forEach((t) => { tone(2400, 1700, t, 0.03, 'square', 0.06); rush(6000, 2400, t, 0.05, 0.16); }); return rush(1300, 160, 0.42, 1.1, 0.5); // a snort, the lamp, and years of dust
    case 'shelf-open': rush(900, 260, 0, 0.7, 0.2); tone(70, 105, 0, 0.62, 'sawtooth', 0.07); return clang(300, 0.66, 0.12);
    case 'shell-take': clang(520, 0, 0.05); rush(1700, 420, 0.03, 0.3, 0.14); return tone(130, 62, 0.4, 0.14, 'square', 0.16);
    case 'shell-back': rush(1700, 420, 0, 0.3, 0.12); return clang(430, 0.38, 0.09);
    case 'dust': return rush(3400, 1700, 0, 0.09, 0.13);
    case 'label-cloud': return [784, 988, 1319].forEach((f, i) => tone(f, f, i * 0.06, 0.2, 'triangle', 0.13));
    case 'label-read': case 'label-bare': return tone(988, 988, 0, 0.09, 'triangle', 0.12);
    case 'shell-shake': return rattle(step);
    case 'shell-load': rush(1200, 260, 0, 0.6, 0.28); tone(80, 120, 0, 0.55, 'sawtooth', 0.06); clang(210, 0.68, 0.24); return tone(105, 40, 0.68, 0.22, 'square', 0.28);
    case 'misfire': return misfire(step);
    case 'right-one': [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.34, 'triangle', 0.17)); return tone(1568, 1568, 0.36, 0.5, 'sine', 0.08);
    case 'no-time': return [0, 0.14, 0.28].forEach((t) => tone(620, 620, t, 0.09, 'square', 0.1));
    case 'smoke-fired': rush(5200, 30, 0, 1.7, 1.1); tone(94, 21, 0, 1.2, 'square', 0.42); rush(900, 140, 0.35, 1.8, 0.3); return [0.5, 0.8, 1.3].forEach((t) => clang(260 + 200 * Math.random(), t, 0.04)); // and everything on the shelves
    case 'smoke-lands': if (step) return misfire(step, 0.6); rush(2100, 70, 0, 0.5, 0.6); return rush(3000, 700, 0.12, 2.6, 0.32); // pfffff
    case 'smoke-told': return [0, 0.11].forEach((t, i) => tone(520 + i * 170, 720 + i * 230, t, 0.13, 'triangle', 0.12)); // "hm?"
    case 'gary-sleeps': return [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.98, i * 0.26, 0.3, 'triangle', 0.15));
    case 'pedal': rush(2600, 700, 0, 0.035, 0.16); return tone(150 + step * 34, 96 + step * 20, 0, 0.06, 'square', 0.09); // `step` is the gear
    case 'foot-slip': return tone(118, 96, 0, 0.07, 'square', 0.08);
    case 'gear-up': [0, 0.06].forEach((t) => { tone(1500, 900, t, 0.03, 'square', 0.1); rush(5200, 1800, t, 0.03, 0.3); }); return [523, 659, 784].forEach((f, i) => tone(f, f, 0.12 + i * 0.06, 0.12, 'triangle', 0.12));
    case 'too-hot': return [0, 0.16, 0.32].forEach((t) => tone(990, 990, t, 0.09, 'square', 0.08));
    case 'bubble-up': tone(190, 570, 0, 0.42, 'sine', 0.2); return rush(700, 3800, 0, 0.36, 0.14); // vwoom
    case 'bubble-pop': rush(9000, 260, 0, 0.42, 0.8); tone(880, 70, 0, 0.36, 'sawtooth', 0.2); [0.05, 0.1, 0.17, 0.26].forEach((t) => tone(1900 + Math.random() * 1700, 1500, t, 0.09, 'sine', 0.1)); return tone(310, 45, 0.3, 0.8, 'triangle', 0.14); // and the dynamo runs down
    case 'wind-up': return tone(300, 420, 0, 0.12, 'triangle', 0.09);
    case 'thrown': return rush(700, 2600, 0, 0.3, 0.26);
    case 'blocked': [1, 1.5, 2.26].forEach((k) => tone(520 * k, 498 * k, 0, 0.55 / k, 'sine', 0.2 / k)); buzz(0, 0.16, 0.14, 130); rush(6000, 1500, 0, 0.12, 0.34); return clang(610, 0.4, 0.06); // it rings, and the thing lands on the deck
    case 'clonk': [1, 2.7, 4.6].forEach((k) => tone(330 * k, 322 * k, 0, 0.5 / k, 'sine', 0.26 / k)); tone(170, 84, 0, 0.1, 'square', 0.24); return clang(480, 0.38, 0.08);
    case 'pin-out': tone(2600, 2100, 0, 0.05, 'square', 0.1); return clang(1500, 0.09, 0.06);
    case 'blast-held': rush(3800, 40, 0, 1.3, 0.9); tone(72, 24, 0, 0.9, 'square', 0.32); return [1, 1.5, 2.25, 3.4].forEach((k) => tone(392 * k, 380 * k, 0.04, 1.8 / k, 'sine', 0.2 / k)); // the whole bubble rings
    case 'blast-in': rush(8000, 36, 0, 1.6, 1.1); tone(88, 22, 0, 1.1, 'square', 0.42); return tone(3300, 3300, 0.15, 1.5, 'sine', 0.05); // and then the ears do
    case 'shield-full': return [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.08, 0.26, 'triangle', 0.17));
    case 'last-seconds': [0, 0.5, 1, 1.5, 2, 2.25, 2.5, 2.75].forEach((t) => tone(740, 740, t, 0.09, 'square', 0.07)); return;
    case 'card-in': rush(3400, 900, 0, 0.16, 0.24); return rush(1500, 300, 0.13, 0.05, 0.26); // paper slides over the mat
    case 'snip': rush(9000, 3200, 0, 0.05, 0.3); tone(3900, 3000, 0.01, 0.05, 'triangle', 0.1); return rush(5200, 1500, 0.04, 0.09, 0.24); // two blades, and the paper
    case 'into-shell': return tone(720 + step * 70 + Math.random() * 60, 980 + step * 70, 0, 0.05, 'triangle', 0.07);
    case 'card-done': return [784, 1175].forEach((f, i) => tone(f, f, i * 0.07, 0.16, 'triangle', 0.13));
    case 'vote-counted': rush(900, 120, 0, 0.09, 0.8); tone(150, 62, 0, 0.12, 'square', 0.24); return tone(1319, 1319, 0.12, 0.3, 'sine', 0.13); // thump, and the ballot box rings
    case 'vote-twice': rush(900, 120, 0, 0.09, 0.8); tone(150, 62, 0, 0.12, 'square', 0.24); return tone(330, 247, 0.12, 0.26, 'triangle', 0.15);
    case 'vote-lost': return [392, 311, 233].forEach((f, i) => tone(f, f * 0.96, i * 0.13, 0.2, 'sawtooth', 0.1));
    case 'nose-on': rush(1800, 160, 0, 0.12, 0.6); tone(120, 60, 0, 0.16, 'square', 0.2); return clang(520, 0.03, 0.2);
    case 'match-scrape': return rush(5200, 2600, 0, 0.13, 0.32);
    case 'match-lit': rush(3000, 8000, 0, 0.3, 0.5); return rush(2600, 700, 0.2, 0.5, 0.2);
    case 'match-out': return rush(2200, 300, 0, 0.35, 0.22);
    case 'fuse-lit': rush(2600, 9000, 0, 0.35, 0.55); return tone(420, 900, 0, 0.2, 'triangle', 0.1);
    case 'fuse-green': return [1047, 1568].forEach((f, i) => tone(f, f, i * 0.08, 0.2, 'triangle', 0.2));
    case 'fuse-dead': rush(3400, 180, 0, 0.6, 0.36); return tone(300, 120, 0.05, 0.4, 'sine', 0.08);
    case 'party-away': rush(1600, 60, 0, 0.7, 0.9); return tone(110, 34, 0, 0.5, 'square', 0.3);
    case 'party-low': rush(900, 50, 0, 0.35, 0.9); tone(90, 30, 0, 0.3, 'square', 0.3); return clang(300, 0.02, 0.12); // it only sits there
    case 'party-burst': case 'party-room': { // a bang, a paper horn, and a great deal of tinkling
      rush(6000, 60, 0, 0.7, e === 'party-room' ? 1.1 : 0.8); tone(130, 40, 0, 0.4, 'square', 0.3);
      [0, 0.03].forEach((t) => tone(466, 311, 0.3 + t, 0.55, 'sawtooth', 0.08));
      for (let i = 0; i < 22; i++) { const at = 0.2 + i * 0.1 + Math.random() * 0.08; tone(2100 + Math.random() * 3200, 2000, at, 0.12, 'sine', 0.05 * (1 - i / 26)); }
      return [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.24 + i * 0.09, 0.3, 'triangle', 0.15));
    }
    case 'show-in': case 'finale-in': rush(240, 5200, 0, 0.75, 0.5); rush(7000, 70, 0.7, 1.5, 1); tone(150, 46, 0.72, 1.1, 'sawtooth', 0.12); return tone(1500, 420, 0.6, 1.1, 'triangle', 0.07); // from behind, over your head, and away
    case 'roll-start': rush(700, 4200, 0, 0.36, 0.3); return rush(4200, 500, 0.36, 0.4, 0.3);
    case 'too-low': return rush(5200, 90, 0, 0.8, 0.75);
    case 'fig-roll': case 'fig-loop': case 'fig-eight': case 'fig-climb': case 'fig-buzz': { // a small fanfare that climbs with every different figure in a row, and the squad
      const base = 392 * 2 ** ([0, 2, 4, 7, 9][Math.min(4, step)] / 12);
      (e === 'fig-eight' ? [0, 4, 7, 12, 16] : [0, 4, 7]).forEach((n, i, all) => { const f = base * 2 ** (n / 12), last = i === all.length - 1; tone(f, f, i * 0.075, last ? 0.3 : 0.1, 'triangle', 0.15); tone(f, f, i * 0.075, last ? 0.2 : 0.08, 'sawtooth', 0.03); });
      return applause(0.15, e === 'fig-eight' || e === 'fig-buzz' ? 1.3 : 0.7, 0.16);
    }
    case 'fig-again': [0, 0.17].forEach((t, i) => tone(330 - i * 50, 300 - i * 60, t, 0.16, 'sawtooth', 0.05)); return;
    case 'request': [0, 0.1].forEach((t, i) => tone(740 + i * 250, 800 + i * 260, t, 0.09, 'square', 0.05)); return;
    case 'request-done': [784, 988, 1175].forEach((f, i) => tone(f, f, 0.24 + i * 0.07, 0.22, 'triangle', 0.13)); return applause(0.2, 1.5, 0.24);
    case 'show-full': [523, 659, 784, 1047].forEach((f, i) => { tone(f, f, i * 0.09, 0.36, 'triangle', 0.17); tone(f / 2, f / 2, i * 0.09, 0.3, 'sawtooth', 0.04); }); return applause(0.1, 2.2, 0.3);
    case 'boom': rush(9000, 40, 0, 1.5, 1.2); tone(95, 24, 0, 0.9, 'square', 0.36); return rush(500, 60, 0.35, 1.2, 0.4);
    case 'flare': rush(1200, 7000, 0, 0.16, 0.34); tone(500, 1500, 0, 0.14, 'sine', 0.06); for (let i = 0; i < 5; i++) tone(2400 + Math.random() * 2600, 2200, 0.16 + i * 0.07, 0.08, 'sine', 0.035); return;
    case 'show-told': return applause(0, 2.6, step < 0 ? 0.05 : 0.3);
    case 'plates-up': rush(2600, 700, 0, 0.1, 0.22); tone(140, 90, 0.02, 0.08, 'square', 0.12); return tone(1250, 1180, 0.13, 0.06, 'triangle', 0.09); // springs, and the stop
    case 'drill-hit': chatter(4); return clang(430, 0.05, 0.13);
    case 'drill-friend': chatter(4); clang(330, 0.05, 0.13); [0.24, 0.42].forEach((t) => tone(185, 170, t, 0.15, 'sawtooth', 0.15)); return;
    case 'drill-missed': return tone(240, 130, 0, 0.2, 'triangle', 0.15);
    case 'drill-stray': chatter(4); return tone(2600, 700, 0.07, 0.3, 'sine', 0.05); // off the wall
    case 'solo': [0, 0.3].forEach((t) => tone(440, 760, t, 0.26, 'sawtooth', 0.08)); return rush(2600, 500, 0.02, 0.2, 0.4);
    case 'solo-hit': chatter(4); return clang(430, 0.05, 0.13);
    case 'solo-friend': chatter(7); clang(330, 0.05, 0.13); return clang(300, 0.28, 0.1);
    case 'solo-unknown': tone(700, 720, 0, 0.09, 'square', 0.05); return tone(720, 1250, 0.13, 0.16, 'square', 0.05); // "hm?"
    case 'trained': [660, 880].forEach((f, i) => tone(f, f, i * 0.1, 0.14, 'triangle', 0.15)); return;
    case 'sentry-packed': tone(260, 90, 0, 0.5, 'sawtooth', 0.06); rush(1700, 60, 0.45, 0.6, 0.6); return tone(92, 32, 0.45, 0.4, 'square', 0.26);
    case 'wire-up': tone(1300, 900, 0, 0.03, 'square', 0.07); return rush(3400, 1200, 0, 0.07, 0.16);
    case 'wire-back': return rush(900, 3200, 0, 0.26, 0.12); // the reel
    case 'wire-in': rush(3000, 180, 0, 0.14, 0.5); tone(150, 60, 0, 0.16, 'square', 0.22); buzz(0.1, 0.34, 0.16, 100 + step * 14); return [0, 7, 12].forEach((n, i) => { const f = 330 * 2 ** ((step * 2 + n) / 12); tone(f, f, 0.12 + i * 0.05, 0.26, 'triangle', 0.1); }); // clunk, current, and a chord that climbs with every wire
    case 'zap': buzz(0, 0.62, 0.5, 100); rush(9000, 700, 0, 0.3, 0.7); rush(7000, 2500, 0.34, 0.16, 0.3); return tone(1900, 55, 0.02, 0.5, 'sawtooth', 0.13);
    case 'spark': buzz(0, 0.5, 0.1, 118); return rush(8000, 3000, 0, 0.12, 0.2);
    case 'wire-hurry': [0, 1, 2, 2.5, 3, 3.25, 3.5, 3.75].forEach((t) => tone(740, 740, t, 0.09, 'square', 0.07)); return;
    case 'mast-up': rush(1700, 90, 0, 0.4, 0.6); tone(120, 40, 0, 0.3, 'square', 0.24); tone(140, 420, 0.25, 0.9, 'sawtooth', 0.06); [0.45, 0.6, 0.75, 0.9, 1.05].forEach((t) => tone(1500, 1100, t, 0.03, 'square', 0.07)); return tone(90, 900, 1, 0.75, 'sawtooth', 0.09); // the hatch shuts, the mast goes up, and it charges
    case 'bolt': case 'bolt-diver': rush(11000, 60, 0, 1, 0.9); buzz(0, 0.4, 0.5, 90); tone(78, 26, 0, 0.8, 'square', 0.28); if (e === 'bolt-diver') tone(420, 1100, 0.12, 0.5, 'sawtooth', 0.05); return;
    case 'fizzle': buzz(0, 0.12, 0.1, 100); buzz(0.25, 0.08, 0.07, 90); return tone(300, 60, 0.4, 0.7, 'triangle', 0.12);
    case 'wire-done': [660, 880].forEach((f, i) => tone(f, f, i * 0.1, 0.14, 'triangle', 0.15)); return;
    case 'tower-packed': tone(260, 90, 0, 0.5, 'sawtooth', 0.06); rush(1700, 60, 0.45, 0.6, 0.6); return tone(92, 32, 0.45, 0.4, 'square', 0.26);
    case 'mine-away': rush(900, 3200, 0, 0.1, 0.16); return tone(240, 520, 0, 0.08, 'triangle', 0.1);
    case 'mine-in': { // a click that climbs the scale until the panel is full
      const f = 392 * 2 ** ([0, 0, 2, 4, 5, 7, 9, 11, 12][Math.min(8, step)] / 12);
      rush(3400, 300, 0, 0.09, 0.42); tone(150, 62, 0, 0.1, 'square', 0.18);
      return tone(f, f, 0.03, 0.14, 'triangle', 0.17);
    }
    case 'panel-full': [784, 988, 1175].forEach((f, i) => tone(f, f, 0.1 + i * 0.06, 0.18, 'triangle', 0.13)); tone(110, 210, 0.12, 0.4, 'sawtooth', 0.05); rush(1900, 90, 0.52, 0.35, 0.55); return tone(110, 44, 0.52, 0.25, 'square', 0.22); // the chord, the motor, and the panel slams
    case 'mine-dropped': clang(250, 0.11, 0.14); [0.55, 0.88, 1.06].forEach((t, i) => { rush(3800, 500, t, 0.07, 0.36 - i * 0.09); tone(330 - i * 30, 190, t, 0.06, 'square', 0.12 - i * 0.03); }); [1.3, 1.5, 1.7].forEach((t) => tone(1760, 1760, t, 0.07, 'square', 0.06)); return; // off the steel, onto the floor, and it wakes up
    case 'spin-back': rush(1500, 300, 0, 0.3, 0.3); [0, 0.16].forEach((t) => tone(620, 600, t, 0.1, 'square', 0.09)); return tone(150, 70, 0, 0.45, 'sawtooth', 0.1);
    case 'mines-shut': case 'hatch': rush(1700, 60, 0, 0.75, 0.8); tone(92, 30, 0, 0.5, 'square', 0.32); [0.2, 0.27].forEach((t) => rush(5000, 1200, t, 0.05, 0.25)); return rush(6500, 3500, 0.34, 0.5, 0.12); // shut, bolted, and the pressure seals
    case 'plug-near': tone(180, 240, 0, 0.35, 'sawtooth', 0.06); return rush(700, 1500, 0, 0.35, 0.14); // the arm swings in
    case 'plug-in': rush(2600, 160, 0, 0.16, 0.6); tone(130, 52, 0, 0.2, 'square', 0.26); rush(7000, 2600, 0.16, 0.55, 0.2); return tone(90, 360, 0.2, 0.6, 'sawtooth', 0.07); // locked, a hiss, and it wakes up
    case 'ring-tick': rush(5200, 2400, 0, 0.018, 0.2); return tone(1500, 1200, 0, 0.018, 'square', 0.05);
    case 'ring-in': { // a safe being opened, and every ring is a note higher
      const f = 392 * 2 ** ([0, 0, 4, 7, 12][Math.min(4, step)] / 12);
      rush(3000, 220, 0, 0.1, 0.45); tone(170, 70, 0, 0.12, 'square', 0.2);
      return tone(f, f, 0.03, 0.26, 'triangle', 0.18);
    }
    case 'ring-loose': rush(1800, 500, 0, 0.06, 0.2); return tone(230, 180, 0, 0.1, 'triangle', 0.16);
    case 'memory-up': rush(400, 5200, 0, 0.32, 0.14); return tone(300, 620, 0, 0.3, 'triangle', 0.08);
    case 'memory-in': [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.14 + i * 0.07, 0.3, 'triangle', 0.13)); return rush(5000, 900, 0.4, 0.5, 0.1); // and down the hose
    case 'memory-bad': [330, 311, 220].forEach((f, i) => tone(f, f * 0.98, 0.14 + i * 0.16, 0.24, 'sawtooth', 0.1)); return rush(900, 200, 0.14, 0.4, 0.2);
    case 'forgot-bad': tone(880, 90, 0, 0.42, 'sine', 0.24); rush(4800, 240, 0, 0.45, 0.35); return tone(1175, 1175, 0.44, 0.12, 'triangle', 0.12); // down the drain, and good riddance
    case 'forgot-good': tone(880, 90, 0, 0.42, 'sine', 0.24); rush(4800, 240, 0, 0.45, 0.35); return [0.44, 0.6].forEach((t) => tone(185, 170, t, 0.12, 'sawtooth', 0.14));
    case 'clone-hurry': [0, 1, 2, 3, 3.5, 4, 4.25, 4.5, 4.75].forEach((t) => tone(740, 740, t, 0.09, 'square', 0.07)); return;
    case 'clone-done': [660, 880].forEach((f, i) => tone(f, f, i * 0.1, 0.14, 'triangle', 0.15)); return;
    case 'hose-off': rush(9000, 500, 0, 0.7, 0.75); tone(520, 1500, 0, 0.07, 'sine', 0.24); tone(120, 50, 0, 0.18, 'square', 0.22); return [0.5, 0.72, 0.86].forEach((t, i) => rush(2400, 500, t, 0.05, 0.24 - i * 0.06)); // pop, and the end of it slaps against things
    case 'doors-shut': rush(1700, 60, 0, 0.75, 0.8); tone(92, 30, 0, 0.5, 'square', 0.32); [0.2, 0.27].forEach((t) => rush(5000, 1200, t, 0.05, 0.25)); return rush(6500, 3500, 0.34, 0.4, 0.12);
    case 'race-lamp': return tone(523, 523, 0, 0.16, 'square', 0.1);
    case 'race-go': tone(1047, 1047, 0, 0.5, 'square', 0.1); return rush(700, 5200, 0, 0.6, 0.3);
    case 'hoop': rush(900, 4200, 0, 0.22, 0.2); return tone(660, 880, 0, 0.12, 'triangle', 0.15);
    case 'hoop-perfect': { // every one in a row is a note higher
      const f = 660 * 2 ** ([0, 2, 4, 7, 9, 12][Math.min(5, step)] / 12);
      rush(900, 6500, 0, 0.32, 0.26); tone(f, f, 0, 0.12, 'triangle', 0.17); return tone(f * 1.5, f * 1.5, 0.07, 0.2, 'triangle', 0.16);
    }
    case 'hoop-missed': return tone(240, 150, 0, 0.18, 'triangle', 0.14);
    case 'dog-bump': rush(2600, 90, 0, 0.3, 0.7); clang(210, 0, 0.16); return tone(150, 52, 0, 0.2, 'square', 0.22);
    case 'crew-duck': rush(1500, 160, 0, 0.2, 0.5); return tone(520, 240, 0, 0.22, 'sawtooth', 0.09);
    case 'laundry': rush(1400, 300, 0, 0.35, 0.45); return tone(420, 140, 0.03, 0.4, 'triangle', 0.13); // a slide whistle, and cloth
    case 'dog-fire': return bark((Object.keys(DOGS) as DogId[])[step]);
    case 'bot-flat': rush(1900, 240, 0.05, 0.13, 0.42); return tone(190, 88, 0.05, 0.1, 'triangle', 0.2); // cardboard
    case 'overtake': return [784, 1175].forEach((f, i) => tone(f, f, i * 0.07, 0.11, 'triangle', 0.13));
    case 'overtaken': return [587, 440].forEach((f, i) => tone(f, f, i * 0.07, 0.11, 'triangle', 0.1));
    case 'race-done': [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, i < 3 ? 0.12 : 0.5, 'square', 0.08)); return rush(600, 4200, 0, 0.6, 0.18);
    case 'race-late': return tone(150, 105, 0, 0.9, 'sawtooth', 0.12);
    case 'dog-docked': rush(3800, 500, 0, 0.09, 0.45); clang(300, 0, 0.12); [0.16, 0.24].forEach((t) => tone(1320, 1320, t, 0.06, 'triangle', 0.13)); return; // home, and it says so
    case 'cart-go': [1180, 1480].forEach((f, i) => tone(f, f * 1.02, i * 0.13, 0.11, 'square', 0.07)); return rush(900, 200, 0, 0.3, 0.3); // a whistle, and off
    case 'cart-bump': rush(3200, 90, 0, 0.4, 0.7); tone(140, 48, 0, 0.26, 'square', 0.26); [0.09, 0.17, 0.3].forEach((t, i) => tone(900 - i * 170, 520, t, 0.05, 'square', 0.08)); return;
    case 'crew-bump': rush(1500, 160, 0, 0.2, 0.5); return tone(520, 240, 0, 0.22, 'sawtooth', 0.09);
    case 'cargo-off': [0.1, 0.32, 0.48, 0.57].forEach((t, i) => { rush(4200, 500, t, 0.07, 0.42 - i * 0.08); tone(310 - i * 30, 180, t, 0.06, 'square', 0.13 - i * 0.025); }); return; // it bounces
    case 'cart-in': rush(500, 3600, 0, 0.7, 0.22); return tone(660, 990, 0.1, 0.25, 'triangle', 0.12);
    // The Portable Hellbomb. `step` is how many seconds of its ten are gone.
    case 'bomb-pat': rush(1100, 240, 0, 0.09, 0.7); return tone(170, 92, 0, 0.11, 'triangle', 0.34); // a flat hand on a full can
    case 'bomb-calm': tone(660, 660, 0, 0.16, 'sine', 0.13); tone(880, 880, 0.13, 0.4, 'sine', 0.13); return tone(330, 326, 0.05, 0.55, 'triangle', 0.07); // it purrs
    case 'bomb-flee': return tone(420, 1100, 0, 0.16, 'triangle', 0.12);
    case 'bomb-armed': [0, 0.42].forEach((t) => { tone(440, 880, t, 0.34, 'sawtooth', 0.12); tone(445, 890, t, 0.34, 'square', 0.05); }); clang(240, 0, 0.12); return;
    case 'bomb-beep': { const f = 1480 * 2 ** (Math.min(10, step) / 24); tone(f, f, 0, 0.09, 'square', 0.13); tone(f * 2, f * 2, 0, 0.05, 'triangle', 0.07); return tone(f / 2, f / 2, 0.02, 0.1, 'sawtooth', 0.05); }
    case 'bomb-hit': clang(310, 0, 0.16); return tone(1980, 990, 0.05, 0.22, 'square', 0.09); // it complains
    case 'bomb-zero': tone(1976, 1976, 0, 0.62, 'square', 0.13); return tone(988, 988, 0, 0.62, 'sawtooth', 0.06);
    case 'bomb-gone': tone(60, 24, 0, 2.6, 'square', 0.34); rush(9000, 45, 0, 2.8, 1); return rush(700, 40, 0.2, 3, 0.9);
    case 'bomb-sky': rush(900, 40, 0, 2.6, 0.7); tone(74, 26, 0, 1.8, 'square', 0.22); return rush(260, 40, 0.5, 2.6, 0.5); // a long way down, and still
    case 'ask': [784, 587].forEach((f, i) => tone(f, f, i * 0.09, 0.12, 'triangle', 0.18)); return;
    case 'ask-yes': return tone(880, 1175, 0, 0.09, 'triangle', 0.18);
    case 'ask-no': tone(220, 110, 0, 0.4, 'sawtooth', 0.12); return tone(165, 82, 0.05, 0.4, 'square', 0.08);
    case 'bay-door': tone(64, 58, 0, 0.8, 'sawtooth', 0.1); rush(420, 260, 0, 0.8, 0.3); rush(3000, 700, 0, 0.14, 0.3); tone(80, 38, 0.8, 0.3, 'square', 0.22); return rush(1400, 200, 0.8, 0.2, 0.4); // a heavy door slides open and stops
    case 'eagle-in': rush(900, 120, 0, 0.7, 0.5); [0.02, 0.11].forEach((t) => { tone(120, 52, t, 0.2, 'square', 0.24); rush(4200, 900, t, 0.06, 0.3); }); return; // two clamps
    case 'ammo-up': tone(240, 360, 0, 0.08, 'triangle', 0.16); return rush(2200, 700, 0, 0.1, 0.18);
    case 'ammo-down': tone(210, 96, 0, 0.16, 'triangle', 0.26); return rush(1900, 240, 0, 0.12, 0.34); // a hollow clonk, and it had better not be more
    case 'ammo-in': rush(2600, 150, 0, 0.2, 0.55); tone(140, 50, 0, 0.2, 'square', 0.26); [0.09, 0.15].forEach((t) => tone(1650, 950, t, 0.03, 'square', 0.09)); return tone(784, 784, 0.14, 0.2, 'triangle', 0.13);
    case 'ammo-no': [0, 0.13].forEach((t) => tone(165, 150, t, 0.11, 'sawtooth', 0.16)); return rush(1500, 200, 0, 0.12, 0.35);
    case 'eagle-full': [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.12 + i * 0.08, 0.2, 'triangle', 0.16)); return;
    case 'eagle-off': rush(260, 3400, 0, 0.55, 0.5); rush(3200, 70, 0.4, 2, 0.85); return tone(70, 34, 0.1, 1.4, 'sawtooth', 0.18);
    case 'frank-off': tone(120, 95, 0, 0.09, 'square', 0.16); return rush(400, 1800, 0, 0.9, 0.2);
    case 'frank-list': case 'frank-back': tone(620, 420, 0, 0.09, 'triangle', 0.1); return rush(900, 300, 0, 0.12, 0.12); // a sigh of leather
    case 'frank-grab': tone(210, 120, 0, 0.07, 'square', 0.14); return rush(2600, 500, 0, 0.08, 0.26); // both hands on the stick
    case 'chore-done': [784, 988, 1318].forEach((f, i) => tone(f, f, i * 0.07, 0.16, 'triangle', 0.16)); return;
    case 'list-done': [523, 659, 784, 1047, 1318].forEach((f, i) => tone(f, f, i * 0.08, 0.2, 'triangle', 0.17)); return rush(400, 6000, 0.35, 1.4, 0.4); // and there it goes
    case 'time-up': [0, 0.22].forEach((t) => tone(330, 300, t, 0.16, 'square', 0.12)); return rush(400, 6000, 0.35, 1.4, 0.4);
    case 'ring': [0, 0.12, 0.45, 0.57].forEach((t, i) => tone(i % 2 ? 1175 : 940, i % 2 ? 1175 : 940, t, 0.1, 'triangle', 0.2)); return;
    case 'call-on': rush(5200, 2600, 0, 0.12, 0.2); return tone(1400, 1400, 0, 0.05, 'square', 0.07);
    case 'call-ok': return tone(880, 1175, 0, 0.12, 'triangle', 0.14);
    case 'call-caught': [392, 370, 349, 294].forEach((f, i) => tone(f, i === 3 ? f * 0.93 : f, i * 0.2, i === 3 ? 0.7 : 0.18, 'sawtooth', 0.09)); return; // the sad trombone
    case 'peak-near': [0, 0.16, 0.32, 0.48].forEach((t) => tone(t % 0.32 ? 660 : 880, t % 0.32 ? 660 : 880, t, 0.12, 'square', 0.09)); return;
    case 'peak-past': return rush(300, 2600, 0, 0.35, 0.3);
    // The long way to a pick-up. `step`: how many are in, or how many have jumped.
    case 'ferry-send': [0, 0.13, 0.26].forEach((t, i) => rush(420 - i * 40, 90, t, 0.07, 0.3)); return tone(330, 400, 0, 0.06, 'square', 0.07); // boots
    case 'ferry-wake': tone(300, 700, 0, 0.16, 'sine', 0.14); return rush(900, 240, 0.05, 0.12, 0.22);
    case 'ferry-crew': return [0, 0.18].forEach((t) => tone(196, 175, t, 0.14, 'sawtooth', 0.13));
    case 'gun-fires': return blast('shot', 0.32); // hundreds of these in a flight: a padded thump, far below what it does to them
    case 'round-bang': return blast('pop', 0.28);
    case 'big-hit': return blast('hit', 0.42);
    case 'big-down': return blast('big', 0.75);
    case 'foe-down': blast('down', 0.5); return [784, 1175].forEach((f, i) => tone(f, f, 0.05 + i * 0.07, 0.12, 'triangle', 0.05));
    case 'ferry-aboard': { const f = 330 * 2 ** (step / 12); clang(230, 0, 0.09); return tone(f, f, 0, 0.12, 'triangle', 0.13); } // a step higher for everyone
    case 'ferry-full': [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.08, 0.22, 'triangle', 0.13)); return rush(200, 60, 0.35, 0.3, 0.4);
    case 'ferry-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'ferry-shut': case 'ramp-again': rush(700, 260, 0, 0.8, 0.22); tone(74, 110, 0, 0.75, 'sawtooth', 0.09); return clang(150, 0.78, 0.2);
    case 'gear-up': tone(150, 260, 0, 0.9, 'sawtooth', 0.045); return clang(170, 0.95, 0.16); // the landing gear: a motor, and then it locks
    case 'gear-down': tone(250, 140, 0, 1, 'sawtooth', 0.045); return clang(130, 1.05, 0.2);
    case 'ferry-off': rush(160, 3200, 0, 1.6, 0.35); return tone(44, 130, 0, 1.5, 'sawtooth', 0.08);
    case 'ferry-leg': rush(240, 2800, 0, 1, 0.22); return tone(52, 104, 0, 0.9, 'sawtooth', 0.05);
    case 'flak-lock': return [0, 0.11].forEach((t) => tone(1180, 1180, t, 0.055, 'square', 0.055));
    case 'flak-burst': return blast('pop', 0.42);
    case 'ferry-hit': rush(2200, 50, 0, 0.45, 0.35); tone(95, 28, 0, 0.35, 'square', 0.14); rush(6500, 2600, 0.03, 0.3, 0.25); tone(880, 190, 0.02, 0.35, 'sawtooth', 0.06); return tone(150, 420, 0.45, 0.9, 'sine', 0.12); // the shields crackle, and the engines pull it forward again
    case 'hover-on': tone(784, 784, 0, 0.1, 'square', 0.07); tone(1047, 1047, 0.12, 0.2, 'square', 0.07); return rush(500, 120, 0, 0.5, 0.35); // a green light
    case 'hover-kick': rush(3000, 140, 0, 0.3, 0.45); return clang(180, 0.03, 0.1);
    case 'trooper-jumps': { const f = 440 * 2 ** ((step % 6) / 12); rush(1300, 300, 0, 0.22, 0.24); return tone(f, f * 1.12, 0, 0.1, 'triangle', 0.12); }
    case 'hover-lost': return tone(330, 180, 0, 0.24, 'sawtooth', 0.09);
    case 'hover-empty': return [659, 880, 1319].forEach((f, i) => tone(f, f, i * 0.08, 0.2, 'triangle', 0.13));
    case 'hover-late': return [0, 0.2].forEach((t) => tone(233, 220, t, 0.16, 'sawtooth', 0.1));
    case 'ferry-down': rush(1400, 60, 0, 1, 0.65); return tone(88, 30, 0.04, 0.4, 'square', 0.3);
    case 'samples-in': clang(420, 0, 0.12); return [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, f, 0.05 + i * 0.07, 0.35, 'sine', 0.12)); // what they came for
    case 'ramp-shuts': clang(120, 0, 0.32); return rush(900, 60, 0, 0.3, 0.6);
    case 'ferry-home': rush(160, 3200, 0.8, 1.6, 0.35); return tone(44, 130, 0.8, 1.5, 'sawtooth', 0.08);
    case 'ferry-told': return [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'peak-hit': rush(2200, 50, 0, 1.1, 0.85); tone(95, 28, 0, 0.7, 'square', 0.32); [0.12, 0.3, 0.41, 0.56].forEach((t, i) => tone(640 - i * 90, 400, t, 0.06, 'square', 0.08)); return; // rock, then crockery
case 'bar-up': return [392, 494, 587].forEach((f, i) => tone(f, f * 1.01, i * 0.07, 0.16, 'triangle', 0.16)); // the mission moves up
    case 'step-done': return [523, 659, 784, 1047].forEach((f, i) => { tone(f, f, i * 0.09, i === 3 ? 0.5 : 0.12, 'triangle', 0.2); tone(f / 2, f / 2, i * 0.09, i === 3 ? 0.4 : 0.1, 'square', 0.05); });
    case 'diver-down': return [440, 330].forEach((f, i) => tone(f, f * 0.94, i * 0.2, 0.18, 'square', 0.12));
    case 'goal': // far away, and then a fanfare
      rush(500, 40, 0.1, 1.6, 1); tone(60, 24, 0.1, 1.1, 'sine', 0.5);
      return [[523, 0.55], [523, 0.7], [523, 0.8], [698, 0.95], [880, 1.25], [1047, 1.5]].forEach(([f, at], i) => { tone(f, f, at, i > 3 ? 0.6 : 0.13, 'sawtooth', 0.09); tone(f / 2, f / 2, at, i > 3 ? 0.6 : 0.13, 'triangle', 0.17); });
    case 'dock-in': rush(180, 1500, 0, 1.5, 0.5); rush(1500, 240, 1.4, 3, 0.36); tone(62, 96, 0, 1.3, 'sawtooth', 0.13); tone(96, 58, 1.3, 3.6, 'sawtooth', 0.09); rush(700, 420, 4.2, 2.9, 0.16); [4.25, 4.68, 5.1].forEach((t) => rush(5200, 2600, t, 0.2, 0.2)); return; // past you, slower, and three puffs to line it up
    case 'dock-stands': tone(110, 34, 0, 0.4, 'square', 0.32); rush(2000, 120, 0, 0.45, 0.6); return rush(900, 90, 0.2, 1.3, 0.28); // two feet on a steel floor, and the engines run down
    case 'dock-shut': tone(84, 36, 0, 0.36, 'square', 0.3); rush(1500, 160, 0, 0.3, 0.5); return tone(1319, 1319, 0.2, 0.28, 'sine', 0.1);
    case 'lift-start': tone(70, 46, 0, 0.35, 'square', 0.3); rush(1500, 200, 0, 0.5, 0.5); tone(38, 74, 0.15, 1.2, 'sawtooth', 0.13); return tone(74, 60, 1.3, 3.8, 'sawtooth', 0.09); // the brakes let go, and the motor pulls
    case 'lift-top': tone(95, 30, 0, 0.5, 'square', 0.36); rush(2200, 90, 0, 0.6, 0.7); return rush(6500, 2600, 0.15, 1, 0.16);
    case 'lift-ready': return [659, 880].forEach((f, i) => tone(f, f, i * 0.12, 0.22, 'triangle', 0.14));
    case 'lift-salute': case 'flag-salute': [0, 0.05, 0.1].forEach((t) => rush(500, 2600, t, 0.16, 0.22)); [0.17, 0.22, 0.26].forEach((t) => { tone(150, 70, t, 0.09, 'square', 0.14); rush(1800, 500, t, 0.05, 0.34); }); return applause(1.1, 1.8, 0.18); // sleeves go up, and four fists stop beside four helmets
    case 'touchdown': rush(1400, 60, 0.9, 0.9, 0.6); return tone(88, 30, 0.95, 0.4, 'square', 0.3);
    case 'ramp': tone(90, 140, 0, 0.8, 'sawtooth', 0.07); rush(700, 300, 0, 0.8, 0.2); return tone(80, 40, 0.85, 0.2, 'square', 0.24);
    case 'landed': rush(900, 90, 0, 0.8, 0.4); return tone(150, 45, 0, 0.4, 'triangle', 0.32);
    case 'paid': case 'unpaid': case 'fined': // the printer feeds it out a line at a time, then the stamp comes down
      for (let i = 0; i < 6; i++) { rush(5200, 2600, i * 0.065, 0.05, 0.13); tone(390 + (i % 2) * 60, 380, i * 0.065, 0.045, 'square', 0.035); }
      if (e === 'fined') [0.8, 1.02].forEach((t) => tone(233, 220, t, 0.17, 'sawtooth', 0.1));
      rush(1500, 90, 0.66, 0.16, 0.6); return tone(e === 'paid' ? 130 : 88, 44, 0.66, 0.2, 'square', 0.24);
    case 'drop-out': tone(130, 420, 0, 0.13, 'sine', 0.3); tone(660, 980, 0.07, 0.16, 'triangle', 0.09); return rush(900, 300, 0, 0.12, 0.14); // plop
    case 'drop-angry': return [0, 0.12].forEach((t) => tone(415, 392, t, 0.1, 'square', 0.09));
    case 'drop-red': return [0, 0.1, 0.2, 0.3, 0.4].forEach((t) => tone(880, 830, t, 0.07, 'square', 0.1));
    case 'drop-calm': return [523, 392].forEach((f, i) => tone(f, f, i * 0.1, 0.22, 'triangle', 0.1));
    case 'thing-gone': rush(300, 6000, 0, 0.12, 0.4); tone(1400, 90, 0.06, 0.2, 'sine', 0.26); return tone(90, 1100, 0.32, 0.12, 'sine', 0.2); // gone here, and there again
    case 'drop-pop': rush(180, 7000, 0, 0.16, 0.7); tone(60, 24, 0.12, 1.1, 'square', 0.36); rush(3600, 60, 0.13, 1.1, 0.95); tone(1900, 70, 0.1, 0.5, 'sawtooth', 0.2); tone(70, 900, 0.56, 0.16, 'sine', 0.26); return tone(300, 180, 0.74, 0.2, 'triangle', 0.16);
    case 'fluid-pour': return tone(700, 150, 0, 0.9, 'sine', 0.12);
    case 'fluid-in': rush(1400, 120, 0, 0.3, 0.5); tone(98, 60, 0, 0.35, 'triangle', 0.34); return [440, 554, 659].slice(0, step + 1).forEach((f, i) => tone(f, f, 0.08 + i * 0.09, 0.3, 'triangle', 0.14));
    case 'cutout-up': clang(300, 0.3, 0.07); rush(900, 300, 0, 0.3, 0.2); return tone(330, 330, 0, 0.1, 'square', 0.045);
    case 'hmg-fire': rush(2300, 130, 0, 0.1, 0.42); return tone(118, 48, 0, 0.09, 'square', 0.2);
    case 'cutout-down': { const f = 392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26][Math.min(11, step - 1)] / 12); rush(1300, 110, 0.05, 0.2, 0.6); tone(150, 60, 0.12, 0.16, 'square', 0.2); return tone(f, f, 0.02, 0.2, 'triangle', 0.15); } // flat on its back
    case 'cutout-paint': rush(700, 2600, 0, 0.16, 0.35); tone(520, 120, 0.1, 0.22, 'sine', 0.24); return [0.16, 0.24, 0.33].forEach((t) => rush(1200, 400, t, 0.06, 0.3)); // splat
    case 'dizzy': return [0, 0.16, 0.32].forEach((t, i) => tone(740 - i * 60, 880 - i * 60, t, 0.14, 'triangle', 0.11));
    case 'dizzy-fall': [1047, 880, 988, 831, 932].forEach((f, i) => tone(f, f * 0.96, 0.3 + i * 0.13, 0.13, 'triangle', 0.09)); tone(110, 44, 0.22, 0.22, 'square', 0.24); return rush(700, 90, 0.22, 0.2, 0.6); // and birds
    case 'spin-looser': clang(520 + step * 90, 0, 0.08); return tone(196 * 2 ** (step / 6), 220 * 2 ** (step / 6), 0, 0.2, 'triangle', 0.13);
    case 'spin-done': return [392, 523, 659, 784].forEach((f, i) => tone(f, f, i * 0.09, 0.26, 'triangle', 0.14));
    case 'gun-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'wall-out': case 'wing-boing': { // a spring as long as a wall, and somebody at the end of it
      rush(2600, 200, 0, 0.16, 0.5); clang(190, 0, 0.14); const deep = e === 'wall-out' ? 0.8 : 1.15 - step * 0.08;
      [0, 0.07, 0.15, 0.24, 0.34, 0.45, 0.57].forEach((t, i) => { const k = 0.8 ** i; tone((210 + (i % 2 ? 150 : -40) * k) * deep, (210 + (i % 2 ? -40 : 150) * k) * deep, t, 0.1 + i * 0.008, 'triangle', 0.3 * k); });
      rush(700, 90, 0.5, 0.16, 0.6); return tone(110, 46, 0.5, 0.16, 'square', 0.2); }
    case 'wing-click': clang(300 + step * 34, 0, 0.13); rush(3200, 700, 0, 0.05, 0.4); return tone(196 * 2 ** (step / 8), 196 * 2 ** (step / 8), 0.02, 0.16, 'triangle', 0.16);
    case 'wing-in': clang(190, 0, 0.2); rush(2400, 90, 0, 0.18, 0.7); tone(98, 50, 0, 0.16, 'square', 0.22); return [392, 523].forEach((f, i) => tone(f, f, 0.05 + i * 0.08, 0.2, 'triangle', 0.15));
    case 'wing-shakes': return [0, 0.07, 0.14, 0.21, 0.32, 0.38, 0.44, 0.5].forEach((t, i) => { clang(i % 2 ? 610 : 540, t, 0.055); tone(1175, 1175, t, 0.04, 'square', 0.035); });
    case 'wing-held': clang(240, 0, 0.13); return rush(1900, 120, 0, 0.12, 0.5);
    case 'wing-caught': clang(180, 0, 0.18); rush(2600, 90, 0, 0.2, 0.7); return [659, 880, 1319].forEach((f, i) => tone(f, f, 0.03 + i * 0.06, 0.22, 'triangle', 0.15));
    case 'both-in': rush(900, 200, 0.1, 0.35, 0.3); [0.2, 0.3, 0.4, 0.5].forEach((t) => clang(860, t, 0.05)); return [523, 659, 784].forEach((f, i) => tone(f, f, i * 0.08, 0.22, 'triangle', 0.14));
    case 'belt-tick': tone(330 + step * 7, 300 + step * 7, 0, 0.035, 'square', 0.05); return rush(4200, 1500, 0, 0.03, 0.22);
    case 'belt-jams': clang(150, 0, 0.12); return tone(150, 120, 0, 0.16, 'sawtooth', 0.12);
    case 'belt-end': tone(980, 210, 0, 0.58, 'triangle', 0.16); rush(700, 80, 0.6, 0.25, 0.8); clang(160, 0.6, 0.2); return tone(120, 44, 0.6, 0.25, 'square', 0.3); // and down he comes
    case 'wall-sinks': rush(300, 110, 0, 0.8, 0.45); return tone(82, 46, 0, 0.8, 'sawtooth', 0.12);
    case 'lid-shut': clang(130, 0, 0.26); rush(2400, 60, 0, 0.5, 0.9); tone(78, 34, 0, 0.4, 'square', 0.34); return [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.18 + i * 0.09, 0.26, 'triangle', 0.13));
    case 'lid-dong': clang(98, 0, 0.3); tone(147, 143, 0, 1.1, 'sine', 0.3); return tone(392, 388, 0, 0.7, 'sine', 0.08); // it is still trying
    case 'shaft-folds': [0, 0.05, 0.1, 0.16].forEach((t, i) => clang(420 - i * 70, t, 0.2)); rush(3600, 60, 0, 0.6, 1); return tone(90, 30, 0, 0.5, 'square', 0.36);
    case 'fold-told': return step ? undefined : tone(300, 140, 0, 0.4, 'sawtooth', 0.09);
    case 'fold-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'tank-up': rush(900, 300, 0, 0.2, 0.22); clang(260, 0.36, 0.08); return tone(180, 150, 0.36, 0.12, 'square', 0.1);
    case 'spring-back': return clang(420, 0, 0.05);
    case 'fling': { [0, 0.07, 0.14, 0.21, 0.28].forEach((t, i) => tone(150 + (i % 2) * 70 - i * 8, 120, t, 0.09, 'sawtooth', 0.16 - i * 0.026)); rush(500, 3000, 0, 0.35, 0.5); const f = 560 + (step % 5) * 60; tone(f, f * 1.5, 0.1, 0.22, 'triangle', 0.13); return tone(f * 1.5, f * 0.55, 0.32, 0.75, 'triangle', 0.1); } // boing, and somebody finds out how far it is
    case 'tank-down': { const f = 392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, step - 1)] / 12); rush(4600, 500, 0, 0.16, 0.9); rush(1600, 120, 0.03, 0.2, 0.7); tone(170, 60, 0, 0.14, 'square', 0.24); [0.16, 0.22, 0.31].forEach((t, i) => rush(2600 - i * 500, 900, t, 0.05, 0.25)); rush(900, 60, 0.5, 0.24, 0.7); return [1, 1.25, 1.5].forEach((k, i) => tone(f * k, f * k, 0.06 + i * 0.06, 0.2, 'triangle', 0.12)); } // plywood, and then the floor
    case 'fling-miss': rush(700, 80, 0, 0.18, 0.7); tone(120, 50, 0, 0.14, 'square', 0.2); return rush(2400, 700, 0.12, 0.45, 0.22); // and the rest of the way on the belly
    case 'volunteer-on': return [0, 0.08].forEach((t) => clang(300, t, 0.05));
    case 'fling-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'call-in': return [0, 0.62].forEach((t) => { tone(466, 466, t, 0.28, 'sawtooth', 0.13); tone(349, 349, t + 0.29, 0.28, 'sawtooth', 0.13); }); // and everybody was only cleaning it
    case 'shell-throw': rush(900, 300, 0, 0.12, 0.2); tone(300, 210, 0, 0.09, 'triangle', 0.1); return tone(1500 - (step % 3) * 140, 520, 0.12, 0.95, 'sine', 0.055); // "hup", and it whistles all the way down
    case 'junk-throw': return tone(500, 900, 0, 0.16, 'triangle', 0.1);
    case 'shell-bounce': tone(130, 300, 0, 0.16, 'sine', 0.42); tone(262, 590, 0.02, 0.2, 'triangle', 0.13); return rush(700, 240, 0, 0.12, 0.35);
    case 'shell-swish': tone(150, 420, 0, 0.2, 'sine', 0.42); rush(700, 3400, 0, 0.3, 0.4); return [784, 1175].forEach((f, i) => tone(f, f, 0.05 + i * 0.07, 0.22, 'triangle', 0.13));
    case 'shell-corner': tone(230, 150, 0, 0.14, 'sine', 0.34); tone(420, 330, 0.02, 0.2, 'sawtooth', 0.06); return rush(1400, 500, 0, 0.1, 0.3);
    case 'shell-in': { const f = 392 * 2 ** ([0, 2, 4, 7, 9][(step - 1) % 5] / 12 + Math.min(1, Math.floor((step - 1) / 5)) + (step > 10 ? 1 : 0)); clang(330, 0, 0.16); clang(210, 0.1, 0.13); tone(120, 60, 0.02, 0.14, 'square', 0.14); return tone(f, f, 0.05, 0.26, 'triangle', 0.13); }
    case 'junk-in': clang(180, 0, 0.12); [0, 0.09, 0.2].forEach((t, i) => tone(240 - i * 40, 150, t, 0.08, 'square', 0.12)); return tone(330, 233, 0.32, 0.4, 'sawtooth', 0.07); // that should not rattle
    case 'junk-floor': rush(1100, 200, 0, 0.12, 0.45); return tone(1300, 1900, 0.03, 0.12, 'triangle', 0.09);
    case 'shell-clonk': clang(150, 0, 0.34); clang(240, 0.2, 0.16); clang(260, 0.33, 0.08); rush(500, 70, 0, 0.22, 0.6); return tone(420, 250, 0.42, 0.3, 'triangle', 0.08); // everybody holds their breath
    case 'shell-bang': rush(1800, 40, 0, 1.3, 1); tone(92, 22, 0, 0.9, 'square', 0.46); clang(120, 0.02, 0.3); [0.5, 0.68, 0.79, 1.02].forEach((t, i) => clang(500 + i * 130, t, 0.05)); return tone(2900, 2850, 0.25, 1.1, 'sine', 0.02);
    case 'shell-zap': clang(170, 0, 0.2); rush(6500, 2600, 0, 0.3, 0.7); for (let t = 0.03; t < 1.4; t += 0.055 + 0.05 * Math.random()) { rush(7000, 3000, t, 0.035, 0.36); tone(110 + 60 * Math.random(), 95, t, 0.05, 'sawtooth', 0.15); } return tone(620, 760, 0.1, 1.2, 'sawtooth', 0.045);
    case 'shell-gas': clang(165, 0, 0.24); rush(5200, 1500, 0.04, 1.5, 0.55); [0.35, 0.62, 0.95].forEach((t, i) => rush(900 - i * 120, 260, t, 0.1, 0.4)); return [0, 0.45, 0.9].forEach((t, i) => tone(i % 2 ? 330 : 294, i % 2 ? 262 : 370, 0.5 + t, 0.44, 'sine', 0.09)); // a hiss, some coughing, and the room goes round
    case 'gas-gone': rush(500, 2400, 0, 0.45, 0.25); return tone(330, 494, 0.1, 0.22, 'triangle', 0.1); // fresh air
    case 'crew-up': return tone(280, 390, 0, 0.13, 'triangle', 0.08);
    case 'sheet-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'chief-leans': return [0, 0.5, 0.95].forEach((t, i) => tone(190 + i * 30, 230 + i * 40, t, 0.24, 'sawtooth', 0.045)); // the railing has an opinion
    case 'chief-falls': return tone(980, 260, 0, 1.15, 'triangle', 0.17);
    case 'chief-saved': tone(90, 330, 0, 0.34, 'sine', 0.5); rush(500, 2600, 0.05, 0.5, 0.45); tone(300, 1150, 0.06, 0.7, 'triangle', 0.16); return [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.7 + i * 0.08, 0.26, 'triangle', 0.12));
    case 'chief-splat': rush(600, 50, 0, 0.3, 1); tone(110, 40, 0, 0.26, 'square', 0.36); return [0.4, 0.75, 1.1].forEach((t, i) => tone(311 - i * 40, 290 - i * 40, t, 0.3, 'sawtooth', 0.08));
    case 'sheet-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'mortar-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'grenade-in': { const f = 620 + step * 26; tone(f * (0.97 + 0.06 * Math.random()), f * 0.8, 0, 0.055, 'triangle', 0.075); return rush(5200, 1800, 0, 0.03, 0.12); } // the fuller, the higher
    case 'grenade-spill': clang(260 + 90 * Math.random(), 0, 0.05); return tone(170, 90, 0.02, 0.07, 'square', 0.06);
    case 'grenade-helmet': clang(520, 0, 0.11); return tone(300, 190, 0.02, 0.12, 'triangle', 0.1);
    case 'pin-gone': tone(3300, 3260, 0, 0.5, 'sine', 0.09); tone(4950, 4900, 0.02, 0.3, 'sine', 0.05); return [0.22, 0.42, 0.62, 0.8, 0.96].forEach((t) => tone(1320, 1320, t, 0.07, 'square', 0.075)); // a pin on a steel floor, and then it counts
    case 'live-out': rush(700, 3200, 0, 0.3, 0.32); return tone(420, 980, 0, 0.3, 'triangle', 0.1);
    case 'live-binned': clang(210, 0, 0.16); rush(700, 40, 0.05, 0.5, 0.9); tone(86, 30, 0.05, 0.4, 'square', 0.32); clang(330, 0.52, 0.14); return clang(300, 0.66, 0.07); // the lid comes down again
    case 'missile-early': rush(1500, 60, 0, 0.5, 0.9); tone(90, 40, 0, 0.35, 'square', 0.3); rush(400, 5200, 0.05, 1, 0.75); tone(210, 1700, 0.05, 0.9, 'sawtooth', 0.12); return clang(120, 0.62, 0.3); // and the ceiling
    case 'floor-bang': rush(1800, 40, 0, 1.2, 1); tone(92, 22, 0, 0.8, 'square', 0.44); clang(120, 0.02, 0.26); [0.5, 0.66, 0.8].forEach((t, i) => clang(480 + i * 130, t, 0.05)); return tone(2900, 2850, 0.25, 1, 'sine', 0.02);
    case 'cone-on': rush(500, 1500, 0, 0.2, 0.16); tone(140, 260, 0, 0.18, 'sawtooth', 0.05); clang(240, 0.24, 0.24); return [0.3, 0.38, 0.46].forEach((t) => clang(620, t, 0.05));
    case 'cone-clean': { const f = 392 * 2 ** ([0, 2, 4, 5, 7, 9][Math.min(5, Math.max(0, step - 1))] / 12); return [1, 1.25, 1.5].forEach((k, i) => tone(f * k, f * k, 0.28 + i * 0.07, 0.26, 'triangle', 0.13)); }
    case 'crew-slips': tone(420, 1300, 0, 0.3, 'triangle', 0.15); rush(800, 60, 0.38, 0.25, 0.8); tone(120, 44, 0.38, 0.2, 'square', 0.28); return [0.2, 0.27, 0.33, 0.41, 0.46, 0.55, 0.62, 0.74].forEach((t) => clang(260 + 240 * Math.random(), t, 0.06)); // up, and down, and everything that was in there
    case 'floor-swept': tone(96, 104, 0, 1.2, 'sawtooth', 0.1); rush(400, 700, 0, 1.2, 0.3); return [0, 0.4, 0.8].forEach((t) => tone(880, 880, t, 0.14, 'square', 0.045));
    case 'rack-down': rush(420, 130, 0, 0.7, 0.45); return tone(110, 52, 0, 0.7, 'sawtooth', 0.12);
    case 'rack-up': rush(140, 480, 0, 0.7, 0.45); tone(52, 118, 0, 0.7, 'sawtooth', 0.12); return clang(150, 0.72, 0.22);
    // The long range: the farther away something is, the later and the duller it answers.
    case 'amr-fire': rush(step ? 420 : 620, 34, 0, step ? 1.5 : 1.2, 1); rush(6000, 1200, 0, 0.09, 0.9); tone(step ? 88 : 104, 24, 0, 0.6, 'square', 0.42); tone(46, 20, 0.02, 0.9, 'sine', 0.5); return rush(260, 60, 0.32, 1.1, 0.22);
    case 'amr-bull': clang(620 - step * 70, 0, 0.3); return [0, 0.09, 0.18].forEach((t, i) => tone(660 * (1 + i * 0.25), 660 * (1 + i * 0.25), 0.08 + t, 0.2, 'triangle', 0.13));
    case 'amr-plate': case 'amr-fluke': return clang(430 - step * 60, 0, 0.26);
    case 'amr-shield': clang(240, 0, 0.3); return rush(900, 200, 0, 0.12, 0.3);
    case 'amr-wall': rush(700, 160, 0, 0.16, 0.45); return tone(130, 70, 0, 0.12, 'square', 0.13);
    case 'amr-gone': return tone(1500, 300, 0, 0.7, 'sine', 0.05);
    case 'amr-bulb': rush(7600, 3000, 0, 0.16, 0.5); return tone(2600, 900, 0, 0.09, 'square', 0.07);
    case 'amr-mug': rush(5200, 1500, 0, 0.13, 0.5); return [0, 0.06, 0.13].forEach((t, i) => tone(1900 - i * 330, 1500 - i * 330, t, 0.07, 'triangle', 0.12));
    case 'amr-bell': return [1, 2.76, 5.4].forEach((k, i) => tone(523 * k, 521 * k, 0, 2.2 / (i + 1), 'sine', 0.2 / (i + 1)));
    case 'amr-extinguisher': clang(300, 0, 0.2); return rush(5200, 2600, 0.03, 2.1, 0.5);
    case 'amr-pipe': clang(210, 0, 0.26); return rush(4200, 3200, 0.05, 1.6, 0.34);
    case 'amr-duck': tone(980, 1700, 0, 0.07, 'square', 0.1); return tone(1500, 820, 0.09, 0.12, 'square', 0.1);
    case 'amr-dry': return tone(1500, 900, 0, 0.03, 'square', 0.09);
    case 'amr-reload': rush(1500, 500, 0, 0.09, 0.35); clang(260, 0.75, 0.14); tone(180, 90, 0.76, 0.09, 'square', 0.2); rush(2600, 700, 1.25, 0.1, 0.4); return clang(520, 1.42, 0.14);
    case 'scope-click': tone(3100, 2300, 0, 0.014, 'square', 0.09); return tone(620, 420, 0, 0.018, 'triangle', 0.13);
    case 'scope-stop': return tone(240, 170, 0, 0.05, 'square', 0.09);
    case 'crank-tick': tone(900, 500, 0, 0.022, 'square', 0.09); return rush(2600, 1200, 0, 0.03, 0.22);
    case 'crank-set': clang(340, 0, 0.17); return tone(170, 80, 0, 0.1, 'square', 0.24);
    case 'range-next': rush(300, 900, 0, 0.4, 0.2); return tone(330, 440, 0, 0.12, 'triangle', 0.1);
    case 'zero-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'zero-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'zero-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'rifle-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    // The Laser Cannon: glass that rings, higher with every crystal the light reaches, and a beam that hums.
    case 'prism-turn': tone(2500, 1900, 0, 0.016, 'square', 0.07); return tone(1240, 1180, 0.012, 0.16, 'sine', 0.07);
    case 'prism-lit': { const f = 523 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19][Math.min(8, step)] / 12); tone(f, f, 0, 0.5, 'sine', 0.13); return tone(f * 2.76, f * 2.76, 0, 0.2, 'sine', 0.05); }
    case 'prism-lost': return tone(392, 330, 0, 0.16, 'sine', 0.07);
    case 'prism-in': [0, 0.07, 0.14, 0.21].forEach((t, i) => tone(784 * 1.26 ** i, 784 * 1.26 ** i, t, 0.4, 'sine', 0.1)); return tone(90, 720, 0, 0.5, 'sawtooth', 0.09);
    case 'prism-fire': rush(5200, 2600, 0, 1.4, 0.28); tone(740, 700, 0, 1.4, 'sawtooth', 0.1); tone(371, 352, 0, 1.4, 'square', 0.08); return tone(94, 88, 0, 1.4, 'sawtooth', 0.18);
    case 'prism-hit': rush(2600, 300, 0, 0.9, 0.5); return clang(330 - step * 40, 0, 0.24);
    case 'prism-next': rush(300, 900, 0, 0.4, 0.2); return clang(420, 0.42, 0.13);
    case 'burnt-mug': return [0, 0.09, 0.2, 0.28, 0.4, 0.52, 0.6].forEach((t, i) => tone(240 + (i % 3) * 70, 420 + (i % 3) * 90, t, 0.07, 'sine', 0.13));
    case 'burnt-cake': return [523, 523, 587, 523].forEach((f, i) => tone(f, f, [0, 0.19, 0.29, 0.52][i], 0.22, 'triangle', 0.13)); // the start of a birthday, no more
    case 'burnt-toaster': clang(700, 0, 0.18); return tone(1560, 1560, 0.03, 0.7, 'sine', 0.14);
    case 'burnt-plant': rush(1400, 4200, 0, 0.8, 0.4); return tone(400, 160, 0, 0.5, 'triangle', 0.08);
    case 'burnt-crew': rush(6000, 3000, 0, 0.4, 0.4); return tone(500, 900, 0, 0.12, 'square', 0.07);
    case 'prism-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'sentry-up': rush(300, 1100, 0, 0.6, 0.16); return tone(150, 420, 0, 0.6, 'sawtooth', 0.07);
    case 'sentry-looks': tone(520, 340, 0, 0.16, 'sawtooth', 0.07); return [0.22, 0.4].forEach((t) => tone(1320, 1320, t, 0.09, 'square', 0.06));
    case 'prism-late': tone(700, 60, 0, 0.9, 'sawtooth', 0.09); return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'cannon-shut': clang(260, 0, 0.3); rush(900, 160, 0, 0.18, 0.5); return clang(410, 0.16, 0.16);
    case 'cannon-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'prism-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    // The sewing machine: a needle through thick cloth, and a small motor behind it.
    case 'sew-stitch': rush(2600 + step * 160, 900, 0, 0.022, 0.2); tone(150 + step * 12, 110, 0, 0.03, 'square', 0.07); return tone(1900 + 90 * Math.random(), 1700, 0.028, 0.012, 'triangle', 0.025);
    case 'sew-wild': return tone(210, 165, 0, 0.16, 'sawtooth', 0.09);
    case 'sew-pin': tone(1700, 3100, 0, 0.07, 'sine', 0.13); return tone(420, 300, 0.4, 0.06, 'sine', 0.2); // out, and into the cushion
    case 'sew-pinned': return tone(500, 440, 0, 0.09, 'triangle', 0.14);
    case 'sew-snap': clang(1250, 0, 0.2); tone(3400, 3200, 0.01, 0.5, 'sine', 0.08); rush(4200, 700, 0, 0.09, 0.5); tone(130, 46, 0.02, 0.35, 'sawtooth', 0.14); return [0.34, 0.45, 0.53].forEach((t) => tone(2700, 2600, t, 0.03, 'triangle', 0.05));
    case 'sew-needle': clang(900, 0, 0.07); return tone(620, 930, 0.05, 0.08, 'triangle', 0.12);
    case 'seam-done': rush(3800, 6200, 0.05, 0.05, 0.3); rush(6200, 3600, 0.16, 0.05, 0.3); return tone(330, 330, 0.1, 0.16, 'triangle', 0.08); // snip
    case 'seam-clean': rush(3800, 6200, 0.05, 0.05, 0.3); rush(6200, 3600, 0.16, 0.05, 0.3); return [1, 1.25, 1.5].forEach((k, i) => tone(392 * k * 2 ** (step / 6), 392 * k * 2 ** (step / 6), 0.12 + i * 0.07, 0.24, 'triangle', 0.13));
    case 'patch-on': rush(500, 90, 0, 0.13, 0.7); return tone(95, 60, 0, 0.1, 'sine', 0.35);
    case 'sew-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'sew-late': [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12)); return [0.6, 0.95, 1.3].forEach((t) => rush(900, 4200, t, 0.22, 0.4)); // and then the tape
    case 'flag-up': rush(200, 900, 0, 0.7, 0.5); rush(700, 250, 0.7, 0.5, 0.3); return [[392, 0], [392, 0.22], [523, 0.36], [659, 0.7], [784, 0.95]].forEach(([f, t]) => tone(f, f, t + 0.25, t === 0.95 ? 0.7 : 0.26, 'sawtooth', 0.05)); // a bugle
    case 'flag-ready': return [659, 880].forEach((f, i) => tone(f, f, i * 0.12, 0.22, 'triangle', 0.14));
    case 'sew-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'flag-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'pane-clean': tone(900, 2600, 0, 0.16, 'sine', 0.06); return [0, 4, 7, 12].forEach((n, i) => { const f = 784 * 2 ** ((n + step * 2) / 12); tone(f, f, 0.1 + i * 0.05, 0.42, 'sine', 0.1); });
    case 'pack-up': return rush(260, 1500, 0, 0.28, 0.35);
    case 'pack-down': rush(900, 160, 0, 0.3, 0.25); return tone(110, 60, 0.02, 0.1, 'sine', 0.2);
    case 'pack-low': return [0, 0.16, 0.32].forEach((t) => tone(1480, 1480, t, 0.08, 'square', 0.07));
    case 'pack-empty': [0, 0.09, 0.2, 0.34].forEach((t, i) => rush(900 - i * 190, 110, t, 0.07, 0.6 - i * 0.1)); return tone(900, 190, 0.35, 0.55, 'sine', 0.13);
    case 'pack-filled': return [880, 1320].forEach((f, i) => tone(f, f, i * 0.07, 0.11, 'triangle', 0.09));
    case 'washer-lands': rush(1400, 70, 0, 0.3, 1); tone(120, 40, 0, 0.2, 'square', 0.3); [0.24, 0.34, 0.42, 0.48].forEach((t, i) => clang(510 + 60 * i, t, 0.2 - i * 0.04)); return;
    case 'washer-up': return clang(470, 0, 0.1);
    case 'eagle-by': rush(140, 2600, 0.5, 1.2, 0.5); rush(2600, 90, 1.65, 1.7, 0.6); return tone(190, 70, 1.6, 1.5, 'sawtooth', 0.07);
    case 'noses-on': return [0, 0.09].forEach((t) => tone(1500, 900, t, 0.1, 'sine', 0.09));
    case 'noses-off': return [0, 0.13].forEach((t) => { tone(420, 1100, t, 0.07, 'sine', 0.14); rush(1600, 500, t, 0.05, 0.3); });
    case 'wash-done': return [0, 4, 7, 12, 16].forEach((n, i) => { const f = 659 * 2 ** (n / 12); tone(f, f, i * 0.07, 0.4, 'triangle', 0.12); });
    case 'wash-late': return [0, 0.22].forEach((t) => tone(220, 205, t, 0.18, 'square', 0.13));
    case 'wash-yell': return tone(520, 520, 0, 0.12, 'square', 0.05);
    case 'wash-there': return clang(300, 0, 0.12);
    case 'wash-loose': rush(300, 3000, 0, 0.4, 0.8); tone(420, 1500, 0.1, 0.5, 'sine', 0.1); tone(1500, 620, 0.6, 0.62, 'sine', 0.1); tone(620, 1620, 1.22, 0.6, 'sine', 0.1); tone(1620, 700, 1.82, 0.55, 'sine', 0.1); tone(700, 1750, 2.37, 0.35, 'sine', 0.1); return tone(1750, 150, 2.72, 0.5, 'sine', 0.12);
    case 'wash-in': rush(1800, 90, 0, 0.35, 0.9); clang(190, 0, 0.3); return clang(330, 0.12, 0.16);
    case 'wash-shut': rush(1200, 300, 0, 0.3, 0.4); return clang(160, 0.2, 0.24);
    case 'hover-away': tone(90, 30, 0, 0.9, 'sawtooth', 0.22); return rush(300, 2400, 0, 0.9, 0.9);
    case 'wash-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'parry-warn': { const f = [620, 980, 430, 300][step]; return [0, 0.11, 0.22].forEach((t, i) => tone(f, f * 1.03, t, i === 2 ? 0.2 : 0.07, step === 1 ? 'sine' : 'square', 0.07)); } // each of them has a voice of its own
    case 'parry-fire':
      if (step === 0) { for (let i = 0; i < 13; i++) { const t = i * 0.068; rush(3400, 260, t, 0.06, 0.55); tone(210, 70, t, 0.05, 'square', 0.16); if (i % 2) clang(900 + 140 * (i % 5), t + 0.02, 0.045); } return; }
      if (step === 1) { rush(5200, 3000, 0, 1.1, 0.2); tone(840, 800, 0, 1.1, 'sawtooth', 0.09); return tone(105, 98, 0, 1.1, 'sawtooth', 0.16); }
      if (step === 2) { rush(900, 420, 0, 1.25, 1); return rush(240, 120, 0, 1.3, 0.8); }
      return;
    case 'parry-thump': rush(2400, 60, 0, 0.3, 1.1); tone(120, 38, 0, 0.26, 'square', 0.4); return clang(260, 0.05, 0.2);
    case 'parry-ow': tone(620, 190, 0, 0.22, 'sawtooth', 0.12); return rush(700, 120, 0, 0.16, 0.6);
    case 'parry-held': return [660, 880].forEach((f, i) => tone(f, f, i * 0.07, 0.14, 'triangle', 0.12));
    case 'parry-sheet': rush(900, 3200, 0, 0.5, 0.35); return rush(400, 180, 0.45, 0.4, 0.3);
    case 'parry-lock': tone(70, 190, 0, 0.9, 'sawtooth', 0.1); return [0.5, 0.66, 0.82, 0.96, 1.08, 1.18, 1.26, 1.33, 1.4].forEach((t) => tone(1180, 1180, t, 0.05, 'square', 0.07));
    case 'parry-rocket': return rush(500, 5200, 0, 0.4, 1.2);
    case 'parry-boom': rush(3600, 40, 0, 1.7, 1.7); tone(95, 22, 0, 1.3, 'square', 0.55); rush(900, 120, 0.15, 1.5, 0.8); return [1, 1.52, 2.4].forEach((k) => tone(330 * k, 322 * k, 0.05, 1.5 / k, 'sine', 0.1 / k));
    case 'parry-crash': rush(1800, 90, 0, 0.35, 1); clang(140, 0.02, 0.35); [0.25, 0.42, 0.55, 0.7, 0.95].forEach((t, i) => clang(420 + 130 * (i % 3), t, 0.1)); return tone(520, 560, 1.15, 0.2, 'sine', 0.05);
    case 'parry-picked': return clang(330, 0, 0.14);
    case 'parry-in': return clang(210, 0, 0.24);
    case 'parry-shut': rush(1200, 300, 0, 0.3, 0.4); return clang(160, 0.2, 0.24);
    case 'parry-away': tone(90, 30, 0, 0.9, 'sawtooth', 0.22); return rush(300, 2400, 0, 0.9, 0.9);
    case 'parry-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'dodge-down': return rush(420, 200, 0, 0.07, 0.16);
    case 'dodge-past': rush(260, 1250, 0, 0.1, 0.5); return rush(1250, 160, 0.1, 0.26, 0.5); // right over the cap
    case 'dodge-shave': rush(3200, 900, 0.02, 0.14, 0.4); return tone(1500, 620, 0.04, 0.3, 'triangle', 0.08);
    case 'dodge-hit': rush(800, 70, 0, 0.18, 1); tone(150, 48, 0, 0.2, 'sine', 0.5); clang(240, 0, 0.16); return tone(300, 1150, 0.14, 1, 'sine', 0.1); // and off he goes
    case 'dodge-drop': rush(600, 70, 0, 0.16, 0.9); tone(120, 46, 0, 0.16, 'sine', 0.4); return [0.14, 0.26, 0.38].forEach((t, i) => tone(1318 - i * 160, 1318 - i * 160, t, 0.09, 'triangle', 0.06));
    case 'dodge-groan': clang(92, 0, 0.16); return tone(74, 128, 0, 0.55, 'sawtooth', 0.15);
    case 'dodge-fire': rush(2600, 60, 0, 0.34, 1.2); tone(150, 34, 0, 0.24, 'square', 0.42); return clang(1500 + 130 * Math.random(), 0.34, 0.05); // and the case lands
    case 'dodge-click': clang(420, 0, 0.14); return tone(90, 60, 0, 0.1, 'square', 0.2);
    case 'dodge-lights': tone(120, 38, 0.06, 0.75, 'sawtooth', 0.18); return [0.9, 1.5].forEach((t) => tone(415, 311, t, 0.4, 'sawtooth', 0.05)); // the power goes, and the red lamps come on
    case 'dodge-reverse': clang(70, 0.05, 0.3); tone(200, 42, 0.05, 0.8, 'sawtooth', 0.15); return tone(46, 180, 0.95, 0.6, 'sawtooth', 0.15);
    case 'dodge-off': return tone(210, 32, 0, 1.3, 'sawtooth', 0.17);
    case 'dodge-stop': clang(110, 0, 0.16); return rush(900, 200, 0, 0.4, 0.2);
    case 'dodge-bonk': clang(312, 0, 0.5); clang(471, 0.01, 0.2); tone(180, 60, 0, 0.15, 'sine', 0.5); return [0.3, 0.42, 0.54, 0.66].forEach((t, i) => tone(1318 + (i % 2) * 200, 1318 + (i % 2) * 200, t, 0.1, 'triangle', 0.05));
    case 'dodge-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'dodge-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'dodge-plug': rush(3600, 900, 0, 0.1, 0.5); tone(320, 90, 0, 0.1, 'square', 0.2); return tone(190, 30, 0.1, 1.1, 'sawtooth', 0.17);
    case 'dodge-raise': tone(60, 130, 0, 0.9, 'sawtooth', 0.11); return clang(150, 0.88, 0.25);
    case 'dodge-told': return step < 3 ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'bell-tap': { const f = 170 + step * 26; rush(500 + step * 90, 200, 0, 0.05, 0.2); return tone(f, f * 1.25, 0, 0.07, 'square', 0.06); } // the stronger, the higher
    case 'bell-charged': return [0, 0.07].forEach((t, i) => tone(523 + i * 261, 523 + i * 261, t, 0.16, 'triangle', 0.14));
    case 'bell-swing': return rush(300, 1900, 0.08, 0.24, 0.6);
    case 'bell-hit': rush(900, 70, 0, 0.16, 1); tone(120, 44, 0, 0.18, 'sine', 0.5); clang(190, 0.01, 0.12); return tone(260, 260 + step * 95, 0.05, 0.25 + 0.05 * step, 'sine', 0.13); // and up goes the puck, with a whistle
    case 'bell-foot': rush(700, 90, 0, 0.12, 0.8); tone(100, 50, 0, 0.14, 'sine', 0.45); return tone(520, 1250, 0.12, 0.28, 'sawtooth', 0.07);
    case 'bell-top': return step > 9 ? [0, 0.16, 0.32].forEach((t) => tone(1240, 1235, t, 0.05, 'triangle', 0.05)) : tone(420, 300, 0, 0.18, 'triangle', 0.08); // so close, and not a sound from the bell
    // The circle: a breath, and with every breath out somebody strums the next chord of a song that never ends.
    case 'hush-pass': rush(900, 1500, 0, 0.12, 0.1); return tone(330, 330, 0.3, 0.16, 'sine', 0.05);
    case 'hush-grab': return tone(260, 240, 0, 0.05, 'triangle', 0.07);
    case 'hush-breathe-in': return rush(900, 2600, 0, 0.75, 0.085);
    case 'hush-breathe-out': { const chord = [[196, 247, 294, 392], [165, 196, 247, 330], [131, 196, 262, 330], [147, 220, 294, 370]][Math.floor(step / 21) % 4]; rush(1700, 420, 0, 1.3, 0.11); return chord.forEach((f, i) => { tone(f, f, 0.03 + i * 0.045, 1.1, 'triangle', 0.075); tone(f * 2, f * 2, 0.03 + i * 0.045, 0.35, 'sine', 0.03); }); }
    case 'hush-upset': return [0, 0.09, 0.18].forEach((t) => tone(1250, 1250, t, 0.045, 'square', 0.09));
    case 'hush-out': tone(300, 780, 0, 0.09, 'sine', 0.24); rush(3200, 900, 0, 0.1, 0.3); clang(240, 0.34, 0.2); return tone(120, 70, 0.34, 0.12, 'square', 0.08); // pop, and it is in the bin
    case 'hush-in': { const f = 392 * 2 ** ([0, 2, 4, 5, 7, 9, 12][Math.min(6, step)] / 12); tone(180, 120, 0, 0.07, 'square', 0.12); return [1, 1.26, 1.5, 2].forEach((k, i) => tone(f * k, f * k, 0.05 + i * 0.07, 0.5, 'sine', 0.1)); }
    case 'hush-half': case 'hush-last': return;
    case 'hush-bang': rush(5200, 90, 0, 0.7, 0.95); tone(170, 30, 0, 0.42, 'square', 0.3); return tone(2900, 2900, 0.35, 1, 'sine', 0.035); // and the ringing after it
    case 'hush-zap': for (let i = 0; i < 9; i++) { tone(90 + (i % 3) * 70, 60, i * 0.085, 0.05, 'sawtooth', 0.14); rush(7200, 3000, i * 0.085, 0.045, 0.35); } return;
    case 'hush-tickle': tone(300, 430, 0, 0.22, 'triangle', 0.14); return tone(360, 560, 0.34, 0.26, 'triangle', 0.17); // ah, ah
    case 'hush-sneeze': rush(7000, 900, 0, 0.28, 0.85); return tone(480, 130, 0, 0.18, 'sawtooth', 0.15);
    case 'hush-alarm': return [0, 0.3].forEach((t) => { tone(587, 587, t, 0.12, 'square', 0.07); tone(440, 440, t + 0.14, 0.12, 'square', 0.07); });
    case 'hush-guns': for (const t of [0, 0.16, 0.32]) { tone(88, 30, t, 0.3, 'square', 0.3); rush(700, 70, t, 0.34, 0.75); } return;
    case 'hush-done': return [392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.1 + i * 0.11, 0.9, 'triangle', 0.11));
    case 'hush-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'hush-stun': if (!step) { rush(5200, 70, 0, 0.9, 1); return tone(170, 28, 0, 0.5, 'square', 0.32); }
      for (let i = 0; i < 12; i++) { tone(70 + (i % 4) * 55, 45, i * 0.08, 0.06, 'sawtooth', 0.17); rush(8000, 2500, i * 0.08, 0.05, 0.5); } return [0, 0.12, 0.26, 0.45].forEach((t) => tone(95, 45, 1 + t, 0.14, 'sine', 0.3)); // and they fall over, one by one
    case 'hush-told': return tone(262, 262, 0, 1.4, 'sine', 0.07);
    // Every catch is one note up, so that the rails sound like they get tighter.
    // A training montage: every good rep is one chord further up, and a good turn at the bottom adds the melody.
    case 'curl-push': rush(700, 1900, 0, 0.13, 0.14); return tone(88, 110, 0, 0.16, 'triangle', 0.1);
    case 'curl-rep': { const root = 82.4 * 2 ** ([0, 0, 3, 5, 5, 7, 10, 12, 12][step % 20 % 9] / 12); tone(root, root, 0, 0.42, 'sawtooth', 0.15); tone(root * 1.5, root * 1.5, 0, 0.42, 'sawtooth', 0.1); tone(root * 2, root * 2.01, 0, 0.42, 'square', 0.06); tone(150, 46, 0, 0.14, 'sine', 0.4); return rush(5200, 1500, 0.01, 0.13, 0.35); }
    case 'curl-turn': { const f = 329.6 * 2 ** ([0, 3, 5, 7, 10, 12, 10, 7][step % 8] / 12); tone(f, f, 0, 0.12, 'square', 0.07); return tone(f * 1.5, f * 1.5, 0.1, 0.2, 'square', 0.06); }
    case 'curl-short': tone(240, 190, 0, 0.13, 'triangle', 0.14); return rush(1500, 500, 0, 0.16, 0.16);
    case 'curl-cheat': return [0, 0.13].forEach((t) => tone(175, 165, t, 0.09, 'square', 0.12));
    case 'curl-bonk': tone(170, 60, 0, 0.16, 'square', 0.25); clang(310, 0.01, 0.32); return clang(262, 0.24, 0.12);
    case 'curl-clang': clang(210, 0, 0.3); clang(158, 0.03, 0.22); return tone(70, 42, 0, 0.14, 'sine', 0.3);
    case 'curl-swap': case 'curl-done': clang(140, 0.2, 0.35); tone(60, 34, 0.2, 0.3, 'sine', 0.45); return [330, 392, 494, 659].forEach((f, i) => { tone(f, f, i * 0.11, i === 3 ? 0.6 : 0.13, 'sawtooth', 0.09); tone(f / 2, f / 2, i * 0.11, i === 3 ? 0.6 : 0.13, 'square', 0.07); });
    case 'curl-ready': return [0, 0.12].forEach((t) => tone(660, 660, t, 0.07, 'square', 0.06));
    case 'curl-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'curl-photo': rush(7000, 2400, 0, 0.06, 0.8); rush(3000, 6000, 0.09, 0.05, 0.45); return tone(2400, 5200, 0.14, 1.1, 'sine', 0.025); // the shutter, and the flash that loads again
    case 'curl-door': rush(1400, 160, 0, 0.3, 0.8); clang(120, 0.02, 0.4); return tone(90, 38, 0, 0.3, 'square', 0.25);
    case 'curl-step': tone(95, 40, 0, 0.1, 'sine', 0.45); return rush(900, 200, 0, 0.07, 0.3);
    case 'curl-yell': [0, 0.02].forEach((t) => tone(110, 104, t, 0.5, 'sawtooth', 0.12)); return tone(156, 147, 0, 0.5, 'sawtooth', 0.1); // dun!
    case 'curl-lie': return;
    case 'curl-told': return tone(52, 50, 0, 1.2, 'sine', 0.1);
    case 'latch-grab': rush(2400, 900, 0, 0.05, 0.16); return tone(190, 150, 0, 0.09, 'triangle', 0.1);
    case 'latch-ready': return tone(1180, 1180, 0, 0.07, 'square', 0.05);
    case 'latch-lock': { const f = 131 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19][Math.min(8, step)] / 12); clang(f * 1.5, 0, 0.3); tone(f / 2, f / 2.4, 0, 0.16, 'square', 0.16); rush(5200, 500, 0, 0.09, 0.6); return tone(f * 4, f * 4, 0.05, 0.3, 'sine', 0.07); }
    case 'latch-back': return twang(0, 0.12);
    case 'latch-miss': twang(0, 0.3); rush(900, 3800, 0, 0.16, 0.5); tone(150, 70, 0.13, 0.13, 'square', 0.22); clang(330, 0.52, 0.16); return clang(290, 0.84, 0.08); // up, his forehead, and down again
    case 'latch-rib': clang(330 + 26 * (step % 14), 0, 0.12); return rush(4200, 900, 0, 0.04, 0.25);
    case 'latch-done': return [392, 523, 659].forEach((f, i) => tone(f, f, 0.1 + i * 0.09, 0.3, 'triangle', 0.13));
    case 'latch-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'latch-hum': tone(55, 880, 0, 1.33, 'sawtooth', 0.075); tone(110, 1775, 0, 1.33, 'sine', 0.11); return tone(56, 896, 0, 1.33, 'sawtooth', 0.05);
    case 'latch-fire': if (!step) { tone(620, 90, 0, 0.5, 'sawtooth', 0.09); tone(300, 900, 0.05, 0.07, 'sine', 0.3); clang(880, 0.72, 0.12); return clang(840, 0.95, 0.07); } // pop, and it falls on the floor
      rush(9000, 120, 0, 0.9, 1.1); tone(240, 28, 0, 0.55, 'square', 0.34); tone(2600, 180, 0, 0.2, 'sawtooth', 0.14); clang(95, 0.02, 0.4); return rush(700, 90, 0.2, 1.3, 0.5);
    case 'latch-told': return tone(52, 50, 0, 1.2, 'sine', 0.1);
    // The beam catches it, it growls before it fights, and the cannon swallows with its mouth full.
    case 'glow-pull': tone(140, 420, 0, 0.16, 'sawtooth', 0.05); return tone(420, 430, 0.1, 0.5, 'sine', 0.06);
    case 'glow-warn': return [0, 0.11, 0.22, 0.33].forEach((t, i) => tone(620 + i * 90, 640 + i * 90, t, 0.07, 'square', 0.05));
    case 'glow-rage': rush(500, 2300, 0, 0.7, 0.55); return tone(120, 64, 0, 0.8, 'sawtooth', 0.12);
    case 'glow-snap': rush(5200, 500, 0, 0.35, 0.8); tone(1200, 110, 0, 0.3, 'square', 0.1); rush(700, 70, 0.22, 0.2, 0.9); return clang(210, 0.24, 0.2); // and down they go
    case 'glow-gulp': tone(420, 90, 0, 0.22, 'sine', 0.5); return tone(160, 260, 0.2, 0.14, 'sine', 0.35); // gulp
    case 'glow-spit': rush(900, 3800, 0, 0.25, 0.6); return tone(200, 760, 0, 0.2, 'triangle', 0.14);
    case 'jet-go': rush(200, 5200, 0, 0.5, 0.5); return tone(70, 190, 0, 0.5, 'sawtooth', 0.14);
    case 'jet-burn': return rush(1200, 3600, 0, 0.09, 0.16);
    case 'jet-cough': [0, 0.07, 0.17].forEach((t, i) => rush(900 - i * 200, 160, t, 0.07, 0.42)); return tone(150, 60, 0, 0.24, 'square', 0.1);
    case 'jet-crash': rush(3200, 80, 0, 0.5, 0.9); return [0, 0.06, 0.13, 0.22, 0.34, 0.5].forEach((t, i) => tone(330 - i * 30, 170 - i * 12, t, 0.06, 'square', 0.12)); // boards, everywhere
    case 'jet-bump': clang(170, 0, 0.3); return rush(1600, 120, 0, 0.16, 0.5);
    case 'jet-lost': case 'jet-dead': { // a bang, a spring, and then it arrives on the floor
      rush(5200, 90, 0, 0.5, 0.9); clang(310, 0.02, 0.3); tone(240, 980, 0.1, 0.28, 'triangle', 0.14); clang(e === 'jet-lost' ? 420 : 300, 1.15, 0.2); clang(e === 'jet-lost' ? 510 : 340, 1.42, 0.12);
      return e === 'jet-dead' ? tone(620, 48, 0.2, 1, 'sawtooth', 0.11) : undefined; }
    case 'jet-hop': rush(500, 3000, 0, 0.12, 0.3); return tone(150 + (step % 4) * 14, 330 + (step % 4) * 30, 0, 0.16, 'triangle', 0.16);
    case 'jet-dry': return tone(260, 120, 0, 0.1, 'square', 0.05);
    case 'jet-land': tone(120, 62, 0, 0.11, 'sine', 0.42); return rush(700, 160, 0, 0.07, 0.3);
    case 'jet-ready': return tone(880, 1175, 0, 0.06, 'triangle', 0.055);
    case 'jet-splash': rush(2600, 260, 0, 0.35, 0.7); tone(190, 55, 0, 0.18, 'sine', 0.4); return [0.16, 0.25, 0.37].forEach((t, i) => tone(420 + i * 130, 760 + i * 130, t, 0.06, 'sine', 0.09));
    case 'jet-out': return tone(300, 640, 0, 0.1, 'sine', 0.1);
    case 'jet-done': return [523, 659, 784].forEach((f, i) => tone(f, f, 0.1 + i * 0.09, 0.26, 'triangle', 0.13));
    case 'jet-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'jet-strike': return [0, 0.19].forEach((t, i) => rush(2400 + i * 500, 4200, t, 0.14, 0.24)); // a fat pen, twice
    case 'jet-write': return [0, 0.14, 0.32, 0.43, 0.55, 0.66, 0.78, 0.9, 1.02].forEach((t, i) => rush(2200 + (i % 3) * 600, 3600 - (i % 2) * 900, t, 0.09, 0.15));
    case 'jet-boxed': clang(130, 0, 0.32); rush(900, 120, 0, 0.14, 0.5); return tone(95, 52, 0, 0.16, 'sine', 0.4);
    case 'glow-done': return [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.12 + i * 0.09, 0.3, 'triangle', 0.14));
    case 'glow-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'glow-in': rush(3000, 90, 0, 0.5, 1); tone(900, 55, 0, 0.5, 'sine', 0.5); clang(140, 0.05, 0.3); return [0.75, 0.84].forEach((t) => clang(230, t, 0.14)); // gulp, and it lies down again
    case 'glow-dark': return tone(190, 38, 0, 1, 'sawtooth', 0.1); // somebody has switched off the sun
    case 'glow-told': tone(58, 61, 0, 1.3, 'sawtooth', 0.1); return tone(466, 470, 0, 1.1, 'sine', 0.05);
    // Each tray holds sixteen, and they leave in pairs: a crack at the front, and a roar at the back.
    case 'rocket-warn': clang(260, 0, 0.08); return [0, 0.17, 0.34, 0.51].forEach((t, i) => tone(740 + i * 110, 760 + i * 110, t, 0.09, 'square', 0.055));
    case 'rocket-fire': rush(3200, 260, 0, 0.42, 0.75); rush(700, 60, 0, 0.5, 0.9); return tone(150, 38, 0, 0.3, 'square', 0.24);
    case 'rocket-hit': rush(2200, 45, 0, 0.75, 1.1); tone(110, 28, 0, 0.5, 'square', 0.34); return [0.2, 0.31, 0.4, 0.55].forEach((t, i) => tone(900 - i * 130, 500, t, 0.03, 'triangle', 0.06)); // and the splinters come down
    case 'food-fire': rush(700, 180, 0, 0.3, 0.6); return tone(300, 620, 0, 0.11, 'sine', 0.2); // plop
    case 'food-hit': [0, 0.08, 0.17].forEach((t) => rush(900, 260, t, 0.08, 0.45)); rush(900, 90, 0.72, 0.2, 0.6); return tone(130, 55, 0.72, 0.16, 'square', 0.18); // it thinks about it, and falls over
    case 'tray-out': clang(330, 0, 0.16); rush(1400, 300, 0, 0.25, 0.4); clang(190, 0.62, 0.3); return [0.78, 0.9].forEach((t, i) => clang(230 + i * 40, t, 0.14 - i * 0.05));
    case 'tray-up': clang(150, 0, 0.26); return tone(392, 523, 0, 0.12, 'triangle', 0.1);
    case 'tray-pick': clang(440, 0, 0.1); return tone(440, 590, 0, 0.08, 'triangle', 0.1);
    case 'tray-in': clang(210, 0, 0.24); return [523, 784].forEach((f, i) => tone(f, f, 0.03 + i * 0.08, 0.14, 'triangle', 0.13));
    case 'tray-dry': return [0, 0.15, 0.3].forEach((t) => clang(620, t, 0.07)); // click, click, click
    case 'blasted': rush(1900, 160, 0, 0.5, 0.9); return tone(880, 230, 0.02, 0.5, 'sawtooth', 0.12); // aaah
    case 'locker-in': rush(1100, 60, 0, 0.3, 1.1); clang(120, 0, 0.42); clang(173, 0.02, 0.34); return [0.16, 0.27, 0.36, 0.43].forEach((t, i) => clang(260 + i * 30, t, 0.16 - i * 0.03));
    case 'locker-out': for (let i = 0; i < 5; i++) tone(520 - i * 40, 500 - i * 40, i * 0.09, 0.05, 'sawtooth', 0.02); return tone(700, 1100, 0, 0.3, 'sawtooth', 0.035); // the hinge
    case 'milk-gone': clang(1900, 0.05, 0.1); return [0.5, 0.58].forEach((t) => clang(1500, t, 0.07));
    case 'late-bot': clang(300, 0, 0.08); rush(900, 300, 0, 0.3, 0.2); return tone(330, 330, 0, 0.12, 'square', 0.05);
    case 'trays-done': return [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.25 + i * 0.09, 0.26, 'triangle', 0.14));
    case 'trays-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'jet-away': case 'rockets-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'bell-down': clang(230, 0, 0.12); return [392, 349, 311].forEach((f, i) => tone(f, f * (i === 2 ? 0.94 : 1), 0.1 + i * 0.14, i === 2 ? 0.4 : 0.13, 'sawtooth', 0.045));
    case 'barrel-comes': return Array.from({ length: 12 }, (_, i) => i * 0.2).forEach((t, i) => { rush(240, 120, t, 0.2, 0.25 + i * 0.02); if (i % 3 === 0) tone(1500, 1750, t, 0.1, 'sine', 0.03); }); // small wheels, and one of them squeaks
    case 'barrel-here': clang(140, 0, 0.2); return rush(500, 100, 0, 0.12, 0.6);
    case 'charge-grabbed': return tone(500, 700, 0, 0.06, 'square', 0.05);
    case 'charge-on': clang(420, 0, 0.16); return [0.12, 0.24, 0.36].forEach((t) => tone(1760, 1760, t, 0.05, 'square', 0.05)); // it is live
    case 'bell-bang': rush(4200, 45, 0, 1.5, 1.6); tone(130, 24, 0, 1, 'square', 0.5); clang(523, 0.1, 0.5); clang(784, 0.11, 0.3); rush(1500, 200, 0.17, 0.5, 0.9); clang(170, 0.2, 0.3); return [0.7, 0.86, 1.1, 1.24, 1.5].forEach((t, i) => clang(700 + 170 * (i % 3), t, 0.07)); // the bell, the ceiling, and what comes down again
    case 'bell-flush': rush(300, 1400, 0, 0.5, 0.5); rush(1500, 500, 0.35, 2.6, 0.55); rush(700, 260, 1.8, 2.4, 0.35); clang(640, 1, 0.16); clang(590, 1.14, 0.08); for (let i = 0; i < 9; i++) tone(190 + 40 * (i % 3), 330 + 50 * (i % 2), 0.5 + i * 0.17, 0.11, 'sine', 0.1); return; // his toilet empties itself, and the seat lands
    case 'bell-duck': tone(900, 1500, 0.52, 0.09, 'sawtooth', 0.09); return tone(1300, 760, 0.62, 0.13, 'sawtooth', 0.08);
    case 'bell-pod': rush(500, 1600, 0, 0.35, 0.4); return clang(210, 0.3, 0.12);
    case 'charge-in': { const f = 440 * 2 ** (step / 12); clang(480, 0, 0.09); return tone(f, f, 0.01, 0.13, 'triangle', 0.13); }
    case 'hammer-in': clang(150, 0, 0.26); return rush(800, 120, 0, 0.12, 0.6);
    case 'bell-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'bell-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'bell-shut': rush(1200, 300, 0, 0.3, 0.4); return clang(160, 0.24, 0.24);
    case 'bell-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'hammer-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'flame-on': rush(260, 1900, 0, 0.16, 0.6); return tone(120, 64, 0, 0.16, 'triangle', 0.16);
    case 'flame-off': return rush(1500, 240, 0, 0.14, 0.3);
    case 'cigar-warm': return [0, 0.05, 0.13].forEach((t, i) => rush(5200 - i * 900, 2600, t, 0.03, 0.22)); // the leaf crackles
    case 'draw-soon': return rush(900, 2600, 0, 0.42, 0.24); // he breathes in
    case 'draw-in': return rush(2600, 3600, 0, 0.8, 0.16);
    case 'singe': rush(300, 3600, 0, 0.28, 0.9); tone(220, 90, 0, 0.25, 'sawtooth', 0.12); return [0.3, 0.45, 0.58].forEach((t, i) => { rush(700, 200, t, 0.08, 0.5 - i * 0.1); tone(95 - i * 12, 60, t, 0.08, 'square', 0.1); }); // and the sentry coughs
    case 'cigar-lit': [659, 880, 1175].forEach((f, i) => tone(f, f, i * 0.08, 0.24, 'triangle', 0.13)); return rush(1800, 500, 0.35, 0.7, 0.2);
    case 'cigar-boom': rush(900, 120, 0, 0.3, 0.5); return tone(130, 46, 0, 0.3, 'triangle', 0.3);
    case 'cigar-tea': tone(620, 210, 0, 0.09, 'sine', 0.2); return rush(6200, 3000, 0.04, 0.9, 0.34); // plop, and a hiss
    case 'cigar-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'cigar-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'match-on': rush(3000, 5200, 0, 0.14, 0.5); return rush(1600, 600, 0.13, 0.4, 0.4);
    case 'foam-on': rush(4200, 3200, 0, 1.1, 0.75); return rush(900, 700, 0, 1.1, 0.3);
    case 'flame-learned': return [523, 659, 784].forEach((f, i) => tone(f, f, 0.2 + i * 0.08, 0.2, 'triangle', 0.1));
    case 'cigar-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'sentry-sent': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'pump-on': rush(300, 2400, 0, 0.3, 0.4); clang(260, 0, 0.1); return tone(70, 118, 0, 0.35, 'sawtooth', 0.09);
    case 'pump-off': clang(210, 0, 0.12); return rush(1800, 260, 0, 0.16, 0.28);
    case 'pump-glug': { const f = 150 + step * 24; rush(900 + step * 130, 600 + step * 90, 0, 0.17, 0.2); return tone(f, f * 1.55, 0, 0.09, 'sine', 0.2); } // the fuller, the higher, like any bottle
    case 'foam-over': rush(700, 4200, 0, 0.9, 0.7); tone(180, 520, 0, 0.25, 'triangle', 0.16); clang(200, 0.02, 0.14); return [0.3, 0.44, 0.61, 0.8].forEach((t) => rush(900, 300, t, 0.07, 0.5)); // up, and then onto the floor
    case 'tank-gurgle': return [0, 0.16, 0.3, 0.44, 0.56, 0.68, 0.79, 0.9, 1].forEach((t, i) => tone(84 + i * 9 + 14 * (i % 2), 132 + i * 10, t, 0.11, 'triangle', 0.13 + i * 0.012));
    case 'tank-burp': tone(150, 72, 0, 0.42, 'sawtooth', 0.22); tone(101, 60, 0.02, 0.4, 'square', 0.1); return rush(600, 200, 0, 0.4, 0.4);
    case 'tank-full': return [0, 0.08].forEach((t, i) => tone(784 + i * 262, 784 + i * 262, t, 0.18, 'triangle', 0.13));
    case 'tank-capped': clang(170, 0, 0.26); rush(2600, 700, 0.02, 0.12, 0.35); return [0.1, 0.17, 0.24].forEach((t) => clang(640, t, 0.05));
    case 'floor-dry': return [0, 0.12].forEach((t, i) => tone(900 + i * 300, 1500 + i * 300, t, 0.09, 'sine', 0.06)); // squeaky clean
    case 'brasch-step': { const near = 1 / (1 + step * 0.32); rush(420, 90, 0, 0.09, 0.75 * near); tone(96, 52, 0, 0.09, 'square', 0.16 * near); return clang(330, 0.015, 0.09 * near); } // on a grating, and closer every time
    case 'pump-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'pump-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'brasch-in': clang(120, 0, 0.18); return [196, 262, 330, 392].forEach((f, i) => tone(f, f, 0.05 + i * 0.11, i === 3 ? 0.4 : 0.1, 'sawtooth', 0.05)); // a fanfare, a small one
    case 'ash-falls': return tone(1900, 620, 0, 0.42, 'sine', 0.07);
    case 'ash-safe': rush(5200, 2400, 0, 0.2, 0.2); return tone(620, 880, 0.35, 0.2, 'triangle', 0.09);
    case 'floor-burns': rush(200, 1500, 0, 0.5, 0.9); rush(1200, 300, 0.4, 0.9, 0.45); return tone(80, 44, 0, 0.5, 'sawtooth', 0.2);
    case 'fumes-burn': rush(160, 2200, 0, 0.18, 1); rush(1700, 50, 0.16, 1.2, 1); tone(110, 24, 0.05, 0.9, 'square', 0.4); return tone(2800, 2760, 0.4, 1, 'sine', 0.018);
    case 'pump-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'fuel-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'cram-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'cram-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'cram-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    // Spears into Stinky, and out again.
    case 'spear-stuck': rush(1400, 160, 0, 0.09, 0.7); tone(210, 70, 0, 0.12, 'triangle', 0.4); parp(0.4, 0.05, 0.12, 1.9); return gurgle(0.14, 0.8, 0.2); // squelch
    case 'spear-half': return tone(392, 400, 0, 0.07, 'triangle', 0.08);
    case 'spear-full': return [659, 988].forEach((f, i) => tone(f, f, i * 0.07, 0.2, 'triangle', 0.17)); // ding
    case 'spear-out': tone(160, 760, 0, 0.09, 'sine', 0.42); rush(900, 3200, 0.02, 0.12, 0.35); return parp(0.6, 0.07, 0.2 + Math.random() * 0.2, 1.3 + 0.5 * Math.random()); // pop
    case 'spear-dry': return [0, 0.12].forEach((t) => tone(180, 165, t, 0.09, 'square', 0.11));
    case 'spear-in': { const f = 330 * 2 ** ([0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19][Math.min(11, Math.max(0, step - 1))] / 12); rush(1300, 300, 0, 0.1, 0.35); clang(420, 0.05, 0.1); tone(130, 70, 0.05, 0.09, 'square', 0.16); return tone(f, f, 0.08, 0.2, 'triangle', 0.13); } // one note higher for each
    case 'spear-next': clang(900, 0, 0.05); return clang(1240, 0.05, 0.03);
    case 'stinky-feels': tone(74, 128, 0, 0.55, 'sawtooth', 0.2); return [0, 0.22, 0.44].forEach((t) => tone(740, 620, t, 0.12, 'square', 0.07)); // hm?
    case 'stinky-looks': tone(120, 62, 0, 0.7, 'sawtooth', 0.22); return rush(500, 160, 0, 0.6, 0.4);
    case 'stinky-calm': return rush(300, 900, 0, 0.6, 0.2); // he breathes out
    case 'stinky-kicks': rush(1500, 60, 0, 0.35, 1); tone(130, 38, 0, 0.3, 'square', 0.4); parp(1, 0.06, 0.5, 0.85); tone(420, 1100, 0.1, 0.4, 'triangle', 0.12); return clang(300, 0.55, 0.12);
    case 'crew-back': return clang(640, 0, 0.09);
    case 'spear-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'spear-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'case-lid': return rush(260, 120, 0, 0.5, 0.4);
    case 'case-shut': clang(110, 0, 0.4); clang(230, 0.05, 0.2); rush(600, 60, 0, 0.3, 0.8); return gurgle(0.15, 0.6, 0.28);
    case 'stinky-blows': parp(4, 0, 1.6); parp(3, 0.05, 1.5, 1.5); rush(2600, 200, 0, 1.7, 0.5); parp(0.5, 2.3, 0.16, 1.7); return tone(46, 27, 0, 1.4, 'square', 0.2);
    case 'spears-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'spears-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'missiles-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    // The lock-on simulator. One electronic voice for everything that is not real, and a click when something is known.
    case 'group-in': case 'exam-on': rush(900, 5200, 0, 0.35, 0.1); return [0, 0.06, 0.12, 0.18].forEach((t, i) => tone(520 * 1.26 ** i, 560 * 1.26 ** i, t, 0.12, 'triangle', 0.06));
    case 'tag-on': case 'tag-spy': case 'tag-suit': case 'tag-mech': tone(760, 1140, 0, 0.07, 'square', 0.07); return tone(1140, 1140, 0.07, 0.06, 'square', 0.05);
    case 'tag-friend': return [0, 0.13].forEach((t) => tone(311, 294, t, 0.1, 'sawtooth', 0.13));
    case 'tag-off': return tone(880, 520, 0, 0.12, 'triangle', 0.13);
    case 'tag-lost': return [0, 0.09].forEach((t, i) => tone(520 - i * 130, 430 - i * 130, t, 0.09, 'triangle', 0.13));
    case 'lock-on': { const f = 587 * 2 ** ([0, 2, 4, 7, 9][step % 5] / 12); clang(980, 0, 0.12); rush(5200, 2600, 0, 0.03, 0.3); tone(f, f, 0.02, 0.22, 'square', 0.055); return tone(f * 2, f * 2, 0.02, 0.26, 'triangle', 0.1); }
    case 'lock-friend': clang(300, 0, 0.12); return tone(294, 208, 0.02, 0.35, 'sawtooth', 0.12);
    case 'swarm-out': for (let i = 0; i < 7; i++) { rush(500 + i * 90, 4600, i * 0.045, 0.45, 0.24); tone(300 + i * 50, 1500 + i * 120, i * 0.045, 0.32, 'sawtooth', 0.025); } return rush(1100, 60, 0, 0.4, 0.55);
    case 'spear-fires': clang(140, 0, 0.18); rush(1600, 60, 0, 0.45, 0.85); tone(92, 38, 0, 0.35, 'square', 0.26); rush(400, 3600, 0.08, 1.05, 0.55); return tone(180, 1200, 0.1, 0.9, 'sawtooth', 0.06);
    case 'sim-hit': rush(1500, 50, 0, 0.7, 0.75); tone(88, 28, 0, 0.45, 'square', 0.28); return clang(260 + 240 * Math.random(), 0.05, 0.12);
    case 'friend-hit': rush(1300, 60, 0, 0.5, 0.6); tone(420, 1350, 0.03, 0.42, 'triangle', 0.13); tone(1350, 260, 0.46, 0.42, 'triangle', 0.1); return rush(420, 80, 0.88, 0.16, 0.6); // up, and down, and flat on the back
    case 'exam-tag': return tone(1320, 1320, 0, 0.09, 'square', 0.06);
    case 'exam-ask': return tone(440, 740, 0, 0.22, 'triangle', 0.15);
    case 'seek-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'seek-late': return [0, 0.26].forEach((t) => tone(233, 220, t, 0.2, 'sawtooth', 0.12));
    case 'seek-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'seeker-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'feed-go': clang(170, 0, 0.16); rush(300, 900, 0.05, 0.5, 0.3); return tone(60, 95, 0.05, 0.6, 'sawtooth', 0.1); // and the belt begins to move
    case 'feed-faster': [0, 0.13, 0.26].forEach((t, i) => tone(330 + i * 110 + step * 80, 420 + i * 130 + step * 90, t, 0.12, 'square', 0.07)); return rush(300, 1500 + step * 500, 0.1, 0.7, 0.35);
    case 'link-in': { const f = 440 * 2 ** ([0, 2, 4, 7, 9][Math.max(0, step - 1) % 5] / 12 + Math.min(1, Math.floor(Math.max(0, step - 1) / 5) % 2)); rush(3800, 900, 0.1, 0.06, 0.4); clang(420, 0.13, 0.13); tone(150, 70, 0.13, 0.1, 'square', 0.2); rush(700, 1500, 0.06, 0.14, 0.12); clang(610, 0.22, 0.05); return tone(f, f, 0.15, 0.14, 'triangle', 0.11); } // it is there a moment after the tap, and then the next one rolls up
    // The Maxigun's belt: small brass, five at a time.
    case 'rounds-in': { const f = 392 * 2 ** ([0, 2, 4, 7, 9][Math.max(0, step - 1) % 5] / 12 + Math.min(1, Math.floor(Math.max(0, step - 1) / 5) % 2)); for (let i = 0; i < 5; i++) { rush(5200, 2400, 0.1 + i * 0.022, 0.018, 0.34); tone(2150 + i * 210, 2100 + i * 210, 0.1 + i * 0.022, 0.09, 'sine', 0.035); tone(960 + i * 90, 900, 0.1 + i * 0.022, 0.03, 'triangle', 0.07); } rush(2600, 1200, 0.05, 0.2, 0.14); tone(210, 120, 0.21, 0.05, 'square', 0.16); return tone(f, f, 0.2, 0.12, 'triangle', 0.1); } // click, click, click, click, click, and the ones behind roll up
    case 'rounds-gone': for (let i = 0; i < 5; i++) rush(3400 + step * 500, 1500, i * (0.06 - step * 0.012), 0.016, 0.1); return tone(92 + step * 26, 70 + step * 20, 0, 0.08, 'square', 0.035);
    case 'rounds-out': case 'rounds-back': tone(e === 'rounds-out' ? 240 : 300, e === 'rounds-out' ? 520 : 860, 0, 0.1, 'square', 0.1); return [0.42, 0.49, 0.53, 0.6, 0.63, 0.71, 0.8].forEach((t, i) => clang(1500 + (i * 379) % 700, t, 0.06 - i * 0.006)); // brass all over the floor
    case 'gun-spins': tone(70, 640, 0, 0.7, 'sawtooth', 0.09); tone(140, 1290, 0, 0.7, 'triangle', 0.08); rush(300, 3800, 0, 0.75, 0.3); for (let i = 0; i < 16; i++) rush(2800, 1400, 0.12 + 0.62 * Math.sqrt(i / 16), 0.02, 0.22); tone(640, 90, 0.7, 0.75, 'sawtooth', 0.07); return rush(3400, 300, 0.75, 0.7, 0.2);
    case 'link-out': tone(240, 520, 0, 0.09, 'square', 0.13); [0.5, 0.66, 0.76].forEach((t, i) => clang(300 + i * 60, t, 0.1 - i * 0.025)); return tone(300, 180, 0.05, 0.22, 'sawtooth', 0.08); // over the edge, and down the stairs
    case 'link-junk': tone(300, 900, 0, 0.13, 'triangle', 0.22); return rush(900, 3200, 0, 0.16, 0.3);
    case 'link-dud': tone(260, 760, 0, 0.12, 'triangle', 0.22); clang(260, 0, 0.12); return [0.1, 0.16, 0.21, 0.25].forEach((t, i) => tone(500 + i * 130, 700 + i * 130, t, 0.05, 'triangle', 0.08 - i * 0.015)); // boing, says the spring
    case 'feed-dud': rush(2600, 500, 0, 0.4, 0.35); return tone(240, 110, 0, 0.32, 'sawtooth', 0.1); // pfft
    case 'link-miss': return tone(170, 140, 0, 0.06, 'triangle', 0.09);
    case 'feed-gap': return [0, 0.11].forEach((t) => tone(196, 180, t, 0.09, 'sawtooth', 0.13));
    case 'feed-junk': rush(700, 200, 0, 0.18, 0.5); [0.02, 0.1].forEach((t) => tone(150, 120, t, 0.08, 'square', 0.12)); return tone(330, 233, 0.22, 0.35, 'sawtooth', 0.08);
    case 'feed-waits': rush(2600, 500, 0, 0.25, 0.25); return tone(900, 380, 0, 0.22, 'sawtooth', 0.04); // brakes
    case 'feed-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'feed-lid': clang(90, 0, 0.42); clang(140, 0.03, 0.2); rush(420, 50, 0, 0.4, 0.9); return tone(80, 34, 0, 0.35, 'square', 0.35);
    case 'feed-shut': [0, 0.07, 0.14].forEach((t) => rush(3000, 1600, t, 0.03, 0.3)); return clang(230, 0.22, 0.3);
    case 'feed-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'stow-go': clang(170, 0, 0.14); return rush(900, 3200, 0.05, 0.3, 0.24);
    case 'stow-lay': tone(1500 + step * 90, 1350 + step * 90, 0, 0.03, 'triangle', 0.045); return rush(5600, 2600, 0, 0.022, 0.2); // two rounds more, side by side
    case 'stow-layer': tone(170 + step * 22, 105 + step * 16, 0, 0.07, 'square', 0.14); return clang(330 + step * 40, 0, 0.05);
    case 'stow-twist': tone(260, 720, 0, 0.16, 'sawtooth', 0.1); tone(700, 520, 0.16, 0.24, 'sawtooth', 0.07); clang(290, 0, 0.1); return rush(3200, 700, 0, 0.2, 0.3); // everything stops with a squeal
    case 'stow-flick': rush(700, 3000, 0, 0.09, 0.5); for (let i = 0; i < 5; i++) rush(5200, 2400, 0.07 + i * 0.024, 0.02, 0.26); return tone(300 + 60 * (6 - step), 380 + 80 * (6 - step), 0.05, 0.1, 'triangle', 0.12); // a whip, and it rattles all the way up
    case 'stow-free': for (let i = 0; i < 9; i++) { rush(5400, 2200, i * 0.026, 0.02, 0.28); tone(1300 + i * 110, 1300 + i * 110, i * 0.026, 0.03, 'triangle', 0.04); } return [587, 784, 1047].forEach((f, i) => tone(f, f, 0.12 + i * 0.07, 0.16, 'triangle', 0.12));
    case 'stow-tight': for (let i = 0; i < 6; i++) tone(230 - i * 14, 190 - i * 14, i * 0.05, 0.045, 'sawtooth', 0.14); return rush(1200, 300, 0, 0.35, 0.25);
    case 'stow-full': clang(240, 0, 0.12); return [0, 0.13].forEach((t) => tone(1047, 1047, t, 0.11, 'triangle', 0.14));
    case 'stow-cut': rush(9000, 2800, 0, 0.05, 0.5); clang(880, 0.01, 0.16); for (let i = 0; i < 6; i++) rush(5200, 2000, 0.12 + i * 0.03, 0.025, 0.28); return tone(784, 1175, 0.06, 0.2, 'triangle', 0.13);
    case 'stow-miscut': rush(9000, 2800, 0, 0.05, 0.5); clang(700, 0.01, 0.14); for (let i = 0; i < 6; i++) rush(5200, 1600, 0.12 + i * 0.04, 0.03, 0.3); return tone(300, 170, 0.12, 0.34, 'sawtooth', 0.09);
    case 'stow-lid': clang(120, 0, 0.36); rush(900, 60, 0, 0.26, 0.8); tone(95, 40, 0, 0.24, 'square', 0.3); return clang(420, 0.1, 0.1); // and the latch
    case 'stow-next': rush(500, 1500, 0, 0.12, 0.25); return clang(190, 0.02, 0.16);
    case 'stow-last': return [0, 0.25].forEach((t) => tone(880, 880, t, 0.12, 'square', 0.06));
    case 'stow-late': return [0, 0.16, 0.32].forEach((t) => tone(330, 300, t, 0.13, 'sawtooth', 0.09));
    case 'stow-told': return step ? tone(300, 140, 0, 0.4, 'sawtooth', 0.09) : [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.28, 'triangle', 0.13));
    case 'guns-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'belt-away': rush(300, 40, 0, 1.2, 0.9); return tone(70, 26, 0, 0.9, 'square', 0.3);
    case 'sneeze-coming': return rush(500, 2600, 0.1, 0.9, 0.12);
    case 'sneeze': return achoo();
    case 'guns-coming': return [0, 0.3, 0.6, 0.9].forEach((t) => tone(t % 0.6 ? 494 : 622, t % 0.6 ? 494 : 622, t, 0.24, 'square', 0.09));
    case 'guns': rush(1600, 40, 0, 0.9, 1); tone(74, 24, 0, 0.7, 'square', 0.44); rush(1200, 40, 0.12, 0.8, 0.6); return [0.1, 0.24, 0.33, 0.52].forEach((t, i) => tone(1500 - i * 170, 1300 - i * 170, t, 0.07, 'triangle', 0.05)); // and the glasses on the shelf
    case 'pack-full': return step ? [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.12 + i * 0.09, 0.3, 'triangle', 0.14)) : tone(196, 98, 0, 0.7, 'sawtooth', 0.1);
    case 'pack-warps': if (!step) return tone(120, 40, 0, 1.4, 'sawtooth', 0.09); rush(160, 6500, 0, 0.2, 0.7); tone(52, 22, 0.14, 0.9, 'square', 0.32); rush(4200, 80, 0.16, 0.9, 0.7); return tone(2100, 60, 0.14, 0.5, 'sawtooth', 0.18);
    case 'sac-swells': return gurgle(0, 0.7);
    case 'sac-blows': return parp(1, 0, 0.75 + Math.random() * 0.35, [1, 1.35, 0.8, 1.15, 1.6][step % 5]);
    case 'gas-caught': return [392, 587].forEach((f, i) => tone(f, f * 1.03, i * 0.06, 0.12, 'triangle', 0.13)); // glup
    case 'gas-missed': return tone(230, 120, 0, 0.25, 'triangle', 0.12);
    case 'shell-full': return [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.08, 0.24, 'triangle', 0.15));
    case 'can-full': [660, 880].forEach((f, i) => tone(f, f, i * 0.09, 0.13, 'square', 0.07)); return rush(5200, 2600, 0, 0.35, 0.22); // a bell, and the valve lets go
    case 'can-next': rush(900, 2600, 0, 0.22, 0.25); clang(300, 0.02, 0.12); clang(190, 0.3, 0.2); return tone(330 * 2 ** (step / 6), 440 * 2 ** (step / 6), 0.3, 0.12, 'triangle', 0.14); // the table turns, and clicks
    case 'ram-coming': tone(74, 118, 0, 0.9, 'sawtooth', 0.26); rush(500, 900, 0, 0.9, 0.35); return [0, 0.26, 0.52, 0.78].forEach((t) => { tone(620, 470, t, 0.13, 'square', 0.08); rush(900, 90, t + 0.1, 0.1, 0.4); }); // a growl, the alarm, and a foot on the floor
    case 'ram-bars': rush(2600, 50, 0, 0.6, 1); tone(82, 26, 0, 0.5, 'square', 0.4); [1, 1.63, 2.41, 3.7].forEach((k) => tone(196 * k, 190 * k, 0, 1.1 / k, 'sine', 0.16 / k)); return clang(240, 0.02, 0.14); // all the bars at once
    case 'hood-hit': clang(520, 0.05, 0.14); rush(5200, 700, 0.05, 0.3, 0.5); return [0.3, 0.55, 0.74].forEach((t, i) => clang(410 - i * 40, t, 0.08 - i * 0.02)); // and it bounces off things
    case 'hood-safe': return;
    case 'hood-back': return tone(300, 460, 0, 0.09, 'triangle', 0.12);
    case 'room-fouls': return [0, 0.2, 0.4].forEach((t) => tone(880, 880, t, 0.1, 'square', 0.06));
    case 'fans-on': tone(40, 170, 0, 1.3, 'sawtooth', 0.09); rush(300, 3600, 0, 1.1, 0.4); return rush(3600, 500, 1.05, 1.3, 0.4);
    case 'fans-off': return tone(170, 45, 0, 0.8, 'sawtooth', 0.06);
    case 'big-coming': gurgle(0, 2, 0.24); tone(38, 92, 0, 2.1, 'sawtooth', 0.22); rush(160, 700, 0, 2.1, 0.5); return [0, 0.35, 0.7, 1.05, 1.3, 1.55, 1.75, 1.9].forEach((t) => tone(590, 560, t, 0.08, 'square', 0.06));
    case 'big-blows': parp(4, 0, 2.7); parp(3, 0.05, 2.5, 1.52); rush(2600, 200, 0, 2.7, 0.5); return tone(46, 27, 0, 2.4, 'square', 0.2);
    case 'big-over': parp(0.5, 0.1, 0.16, 1.7); return parp(0.4, 0.42, 0.1, 2.1);
    case 'cap-on': rush(2600, 160, 0, 0.14, 0.5); tone(150, 62, 0, 0.16, 'square', 0.22); return rush(7000, 3500, 0.05, 1.2, 0.12); // it hisses until it is shut
    case 'cap-turn': { const f = 294 * 2 ** ([0, 2, 4, 7, 9, 12][Math.min(5, step)] / 12); rush(3200, 900, 0, 0.1, 0.4); tone(f, f * 1.06, 0, 0.14, 'triangle', 0.16); return tone(150, 190, 0, 0.1, 'sawtooth', 0.08); }
    case 'cap-shut': rush(2200, 90, 0, 0.24, 0.7); tone(118, 44, 0, 0.26, 'square', 0.3); return [784, 1047].forEach((f, i) => tone(f, f, 0.1 + i * 0.08, 0.2, 'triangle', 0.14));
    case 'gas-away': return parp(0.5, 1.15, 0.22, 1.5); // the last word is his
    case 'core-up': rush(300, 1800, 0, 0.5, 0.25); return tone(110, 440, 0, 0.6, 'sine', 0.2);
    case 'gate-shut': clang(150 + step * 34, 0, 0.17); rush(1800, 120, 0, 0.26, 0.6); return [0, 2, 4].forEach((n, i) => { const f = 392 * 2 ** ((n + step * 2) / 12); tone(f, f, 0.08 + i * 0.06, 0.2, 'triangle', 0.13); }); // the gate falls in behind it
    case 'core-touch': buzz(0, 0.5, 0.6, 96); rush(7000, 500, 0, 0.35, 0.7); tone(900, 70, 0, 0.4, 'sawtooth', 0.22); return clang(330, 0.02, 0.12);
    case 'core-last': return [0.45, 0.7, 0.95].forEach((t) => { tone(988, 988, t, 0.14, 'square', 0.1); tone(494, 494, t, 0.14, 'sawtooth', 0.06); });
    case 'gate-spark': return buzz(0, 0.42, 0.2, 132);
    case 'core-seated': clang(196, 0, 0.2); tone(147, 294, 0, 0.9, 'triangle', 0.2); return [294, 440, 587, 880].forEach((f, i) => tone(f, f, 0.12 + i * 0.09, 0.34, 'sine', 0.12));
    case 'core-leans': tone(180, 130, 0, 0.28, 'triangle', 0.18); return tone(660, 620, 0, 0.09, 'square', 0.05);
    case 'rod-in': { const f = 262 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][Math.min(10, step)] / 12); rush(2400, 200, 0, 0.13, 0.5); tone(120, 60, 0, 0.13, 'square', 0.2); return tone(f, f, 0.03, 0.26, 'triangle', 0.17); }
    case 'rod-full': return clang(440, 0.04, 0.12);
    case 'rod-wrong': rush(1200, 200, 0, 0.14, 0.4); return tone(190, 120, 0, 0.24, 'square', 0.13);
    case 'core-lit': [294, 370, 440, 587, 740, 880].forEach((f, i) => tone(f, f, i * 0.07, 0.7 - i * 0.05, 'triangle', 0.12)); return rush(400, 5200, 0, 1, 0.3);
    case 'core-late': tone(330, 82, 0, 1.1, 'sawtooth', 0.12); return rush(2600, 90, 0, 1.1, 0.35); // out it goes
    case 'core-boom': tone(400, 2600, 0, 0.7, 'sawtooth', 0.12); tone(60, 24, 0.7, 2.6, 'square', 0.34); rush(9000, 45, 0.7, 2.8, 1); return rush(700, 40, 0.9, 3, 0.9);
    case 'ship-gone': rush(3800, 34, 0, 3.4, 1); tone(48, 22, 0, 2.4, 'square', 0.36); return pops(24, 2, 0.05);
    case 'ship-new': return playJump(0);
    case 'bomb-shut': clang(130, 0, 0.24); rush(1600, 60, 0, 0.45, 0.9); tone(84, 34, 0, 0.4, 'square', 0.3); return rush(5200, 2600, 0.4, 0.7, 0.14);
    case 'core-told': case 'bomb-told': return;
    case 'bomb-away': return clang(98, 0, 0.2);
    case 'switch': return tone(520, 520, 0, 0.05, 'triangle', 0.12);
  }
}
