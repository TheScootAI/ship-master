// Runs in the page before anything else: a clock that only moves when the camera says so, and sound that is written down.
(() => {
  const real = { now: performance.now.bind(performance), later: window.setTimeout.bind(window), date: Date.now() };
  let now = 0, last = real.now(), seq = 1, live = true, timers = new Map(), frames = new Map(), anims = new WeakMap();
  let seed = 1; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  performance.now = () => now; Date.now = () => real.date + now;
  window.setTimeout = (f, ms = 0, ...a) => { const id = seq++; timers.set(id, { at: now + Math.max(0, +ms || 0), f, a }); return id; };
  window.setInterval = (f, ms = 0, ...a) => { const id = seq++; timers.set(id, { at: now + ms, f, a, every: Math.max(1, ms) }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (f) => { const id = seq++; frames.set(id, f); return id; };
  window.cancelAnimationFrame = (id) => { frames.delete(id); };
  const styles = () => { for (const a of document.getAnimations()) {
    let from = anims.get(a); if (from === undefined) { a.pause(); from = now - (+a.currentTime || 0); anims.set(a, from); }
    const end = a.effect?.getComputedTiming().endTime ?? 0, t = now - from; if (t >= end) a.finish(); else a.currentTime = t; } };
  const step = (dt) => { const goal = now + dt;
    for (let n = 0; n < 2000; n++) { let best = null, bid = 0; for (const [id, t] of timers) if (t.at <= goal && (!best || t.at < best.at)) { best = t; bid = id; } if (!best) break;
      now = Math.max(now, best.at); if (best.every) best.at += best.every; else timers.delete(bid); try { typeof best.f === 'function' && best.f(...best.a); } catch (e) { console.error(e); } }
    now = goal; const all = [...frames.values()]; frames.clear(); for (const f of all) try { f(now); } catch (e) { console.error(e); } styles(); };
  const pump = () => { if (live) { const t = real.now(); step(Math.min(100, t - last)); last = t; } real.later(pump, 4); };
  real.later(pump, 0);

  // Sound: everything the game plays is written into one long offline recording, except the voices, which are only listed.
  const said = [], bytes = new WeakMap(); let tape = null, tapeAt = 0;
  const Off = window.OfflineAudioContext, LEN = 900;
  const nowT = () => (now - tapeAt) / 1000;
  const start = AudioBufferSourceNode.prototype.start, ostart = OscillatorNode.prototype.start;
  const isTape = (n) => n.context === tape;
  AudioBufferSourceNode.prototype.start = function (at = 0, ...r) { if (!isTape(this)) return start.call(this, at, ...r); const n = this.buffer && bytes.get(this.buffer), t = Math.max(at, nowT()); if (n) { said.push({ t: now, bytes: n }); if (window.CAM.mute(n)) return; } return start.call(this, t, ...r); };
  const stop = AudioScheduledSourceNode.prototype.stop; AudioScheduledSourceNode.prototype.stop = function (at = 0) { try { return stop.call(this, isTape(this) ? Math.max(at, nowT()) : at); } catch { /* never started */ } };
  OscillatorNode.prototype.start = function (at = 0) { return ostart.call(this, isTape(this) ? Math.max(at, nowT()) : at); };
  const v = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value'), owner = new WeakSet();
  Object.defineProperty(AudioParam.prototype, 'value', { get: v.get, set(x) { if (tape && nowT() > 0.02 && !window.CAM.done) { try { this.setValueAtTime(x, nowT()); } catch { v.set.call(this, x); } } else v.set.call(this, x); } });
  window.AudioContext = window.webkitAudioContext = function () {
    const c = new Off(2, 48000 * LEN, 48000); tape = c; tapeAt = now;
    Object.defineProperties(c, { currentTime: { get: nowT }, state: { get: () => 'running' }, baseLatency: { get: () => 0 }, resume: { value: async () => {} }, suspend: { value: async () => {} }, close: { value: async () => {} } });
    const dec = c.decodeAudioData.bind(c); c.decodeAudioData = async (b, ok, no) => { const n = b.byteLength; try { const d = await dec(b); bytes.set(d, n); ok?.(d); return d; } catch (e) { no?.(e); throw e; } };
    return c;
  };
  window.CAM = {
    step, said, mute: () => false, done: false, now: () => now, seed: (n) => { seed = n; }, hold() { live = false; }, free() { live = true; last = real.now(); },
    settle: () => new Promise((f) => real.later(f, 0)), wait: (ms) => new Promise((f) => real.later(f, ms)),
    async tape(from, to) { if (!tape) return null; this.done = true; const b = await tape.startRendering(), a = Math.max(0, Math.round((from - tapeAt) * 48)), n = Math.round((to - from) * 48), out = new Int16Array(n * 2), L = b.getChannelData(0), R = b.getChannelData(1);
      for (let i = 0; i < n; i++) { out[2 * i] = Math.max(-1, Math.min(1, L[a + i] || 0)) * 32767; out[2 * i + 1] = Math.max(-1, Math.min(1, R[a + i] || 0)) * 32767; }
      let s = ''; const u = new Uint8Array(out.buffer); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); },
  };
})();
