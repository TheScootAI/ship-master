// Counts what the page takes: pictures and shapes on the graphics chip, unpacked sounds, 2D canvases and the script's own memory.
// Goes into the page before anything else runs. Used by tests/memory.mjs. Not part of the game.
(() => {
  const M = window.MEM = { prog: 0, tex: 0, buf: 0, peak: 0, list: new Map(), n: 0, api: '' , lost: 0};
  const add = (o, b, kind, label) => { M.list.set(o, [b, kind, label]); M[kind] += b; M.peak = Math.max(M.peak, M.tex + M.buf); };
  const del = (o) => { const e = M.list.get(o); if (e) { M[e[1]] -= e[0]; M.list.delete(o); } };
  const BPP = (f) => /rgba16float|rg32/.test(f) ? 8 : /rgba32float/.test(f) ? 16 : /^r8/.test(f) ? 1 : /^(rg8|r16)/.test(f) ? 2 : /bc7|astc|etc2-rgba/.test(f) ? 1 : /depth32float-stencil8/.test(f) ? 8 : 4;
  if (window.GPUDevice) {
    const ct = GPUDevice.prototype.createTexture, cb = GPUDevice.prototype.createBuffer;
    GPUDevice.prototype.createTexture = function (d) { M.api = 'webgpu'; const t = ct.call(this, d), [w, h = 1, l = 1] = Array.isArray(d.size) ? d.size : [d.size.width, d.size.height, d.size.depthOrArrayLayers]; let b = w * h * (l || 1) * BPP(d.format) * (d.sampleCount || 1); if (d.mipLevelCount > 1) b *= 1.333; add(t, b, 'tex', `${w}x${h}x${l || 1} ${d.format} s${d.sampleCount || 1} m${d.mipLevelCount || 1} ${d.label || ''}`); return t; };
    GPUDevice.prototype.createBuffer = function (d) { const t = cb.call(this, d); add(t, d.size, 'buf', 'buffer ' + (d.label || '').slice(0, 20)); return t; };
    for (const C of [GPUTexture, GPUBuffer]) { const x = C.prototype.destroy; C.prototype.destroy = function () { del(this); return x.call(this); }; }
  }
  const P = WebGL2RenderingContext.prototype, bound = new WeakMap();
  const now = (gl) => bound.get(gl) ?? (bound.set(gl, { t: {}, unit: 0 }), bound.get(gl));
  const F = { 0x881A: 8, 0x8814: 16, 0x8229: 1, 0x822B: 2, 0x8058: 4, 0x8C43: 4, 0x88F0: 4, 0x8CAC: 4, 0x81A6: 4, 0x81A5: 2, 0x8CAD: 8, 0x822D: 2, 0x822F: 4, 0x822E: 4, 0x8C3A: 4 };
  const wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { const r = o.apply(this, a); f(this, a, r); return r; }; };
  wrap('activeTexture', (g, [u]) => { now(g).unit = u; });
  wrap('bindTexture', (g, [t, x]) => { now(g).t[now(g).unit + ':' + t] = x; });
  wrap('texStorage2D', (g, [t, l, f, w, h]) => { const x = now(g).t[now(g).unit + ':' + t]; del(x); add(x, w * h * (F[f] || 4) * (l > 1 ? 1.333 : 1) * (t === 0x8513 ? 6 : 1), 'tex', `${w}x${h} 0x${f.toString(16)} m${l}`); });
  wrap('texImage2D', (g, a) => { const t = a[0]; if (a[1] !== 0) return; const x = now(g).t[now(g).unit + ':' + (t >= 0x8515 && t <= 0x851A ? 0x8513 : t)]; let w, h; if (a.length > 6) { w = a[3]; h = a[4]; } else { w = a[5]?.width; h = a[5]?.height; } if (w * h > 4) { del(x); add(x, w * h * (F[a[2]] || 4), 'tex', `img ${w}x${h}`); } });
  wrap('texStorage3D', (g, [t, l, f, w, h, d]) => { const x = now(g).t[now(g).unit + ':' + t]; del(x); add(x, w * h * d * (F[f] || 4), 'tex', `${w}x${h}x${d} 0x${f.toString(16)}`); });
  wrap('bindRenderbuffer', (g, [, x]) => { now(g).rb = x; });
  const rb = (g, s, f, w, h) => { const x = now(g).rb; del(x); add(x, w * h * (F[f] || 4) * Math.max(1, s), 'tex', `rb ${w}x${h} 0x${f.toString(16)} s${s}`); };
  wrap('renderbufferStorage', (g, [, f, w, h]) => rb(g, 1, f, w, h));
  wrap('renderbufferStorageMultisample', (g, [, s, f, w, h]) => rb(g, s, f, w, h));
  wrap('bindBuffer', (g, [t, x]) => { now(g).t['b' + t] = x; });
  wrap('bufferData', (g, [t, d]) => { const x = now(g).t['b' + t]; del(x); add(x, typeof d === 'number' ? d : d?.byteLength ?? 0, 'buf', 'buffer'); });
  wrap('createProgram', () => { M.prog++; }); wrap('deleteProgram', () => { M.prog--; });
  for (const n of ['deleteTexture', 'deleteRenderbuffer', 'deleteBuffer']) wrap(n, (g, [x]) => del(x));
  M.audio = []; M.noise = 0;
  const seenB = new WeakSet(), hold = (b) => { if (b && !seenB.has(b)) { seenB.add(b); M.audio.push([new WeakRef(b), b.length * b.numberOfChannels * 4]); } };
  const dec = BaseAudioContext.prototype.decodeAudioData; BaseAudioContext.prototype.decodeAudioData = function (...a) { const r = dec.apply(this, a); r.then(hold, () => {}); return r; };
  const cbf = BaseAudioContext.prototype.createBuffer; BaseAudioContext.prototype.createBuffer = function (...a) { const r = cbf.apply(this, a); hold(r); return r; };
  M.sound = () => { M.audio = M.audio.filter(([r]) => r.deref()); return [Math.round(M.audio.reduce((s, [, b]) => s + b, 0) / 1e6), M.audio.length]; };
  const gc = HTMLCanvasElement.prototype.getContext;
  M.canvases = new Set();
  HTMLCanvasElement.prototype.getContext = function (...a) { if (a[0] === '2d' && !this.seen_) { this.seen_ = true; M.canvases.add(new WeakRef(this)); } return gc.apply(this, a); };
  M.top = (n = 25) => { const g = {}; for (const [b, k, l] of M.list.values()) { g[l] ??= [0, 0]; g[l][0] += b; g[l][1]++; } return Object.entries(g).sort((a, b) => b[1][0] - a[1][0]).slice(0, n).map(([l, [b, c]]) => `${(b / 1e6).toFixed(1)} MB  x${c}  ${l}`); };
  M.get = () => ({ tex: Math.round(M.tex / 1e6), buf: Math.round(M.buf / 1e6), peak: Math.round(M.peak / 1e6), canvas: Math.round([...M.canvases].map((r) => r.deref()).filter(Boolean).reduce((s, c) => s + c.width * c.height * 4, 0) / 1e6), sound: M.sound().join('/'), programs: M.prog, js: Math.round(performance.memory.usedJSHeapSize / 1e6) });
})();
