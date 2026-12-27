import * as T from 'three/webgpu';
import { LANDS, TOLD, type Filling, type StashRun } from '../game/stash';
import { chance } from './fillings';

// The little screen on the smoke desk. For years it had nothing to say.

const W = 560, H = 440, FONT = '"Barlow Semi Condensed", Console, "Arial Narrow", sans-serif';
const PHOSPHOR = '#ffc04a', SQUAD = [{ id: 'A1', ink: '#ff5a48', x: 176, y: 168 }, { id: 'A2', ink: '#58a8ff', x: 388, y: 150 }, { id: 'U3', ink: '#5fe06a', x: 170, y: 322 }, { id: 'B4', ink: '#c98aff', x: 402, y: 330 }];
const at = { x: 284, y: 250 }; // where it comes down
const ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export class LandingPicture {
  readonly map: T.CanvasTexture;
  private g: CanvasRenderingContext2D;
  private ground: HTMLCanvasElement;
  private puff: HTMLCanvasElement;
  private last = '';
  constructor() {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    this.g = c.getContext('2d')!;
    this.map = new T.CanvasTexture(c); this.map.colorSpace = T.SRGBColorSpace;
    // The ground from above, as the ship's heat camera sees it.
    const q = this.ground = document.createElement('canvas'), g = q.getContext('2d')!; q.width = W; q.height = H;
    g.fillStyle = '#20241f'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) { const r = 10 + chance(i) * 74, x = chance(i + 0.2) * W, y = chance(i + 0.4) * H, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, chance(i + 0.6) > 0.5 ? '#4a504330' : '#0e110e3a'); s.addColorStop(1, '#0000'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let i = 0; i < 46; i++) { const x = chance(i + 9.1) * W, y = chance(i + 9.4) * H, r = 3 + chance(i + 9.7) * 9; g.fillStyle = '#0c0f0c'; g.beginPath(); g.ellipse(x + 3, y + 4, r * 1.2, r, 0, 0, 7); g.fill(); g.fillStyle = '#596052'; g.beginPath(); g.ellipse(x, y, r, r * 0.8, chance(i) * 3, 0, 7); g.fill(); }
    const p = this.puff = document.createElement('canvas'), h = p.getContext('2d')!; p.width = p.height = 128;
    for (let i = 0; i < 26; i++) { const a = i * 2.4, d = 34 * Math.sqrt(i / 26), r = 16 + chance(i + 3) * 16, x = 60 + Math.cos(a) * d, y = 60 + Math.sin(a) * d, s = h.createRadialGradient(x - r * 0.3, y - r * 0.35, 0, x, y, r), v = 188 + chance(i + 5) * 60; s.addColorStop(0, `rgba(${v},${v - 3},${v - 14},.75)`); s.addColorStop(0.6, `rgba(${v - 50},${v - 52},${v - 58},.45)`); s.addColorStop(1, 'rgba(110,110,104,0)'); h.fillStyle = s; h.fillRect(0, 0, 128, 128); }
  }

  /** Before the shot: what has been ordered so far. */
  private idle(run: StashRun): void {
    const { g } = this, awake = !run.asleep, blink = awake && Math.floor(run.time * 2.4) % 2 === 0;
    g.fillStyle = awake ? '#1a1206' : '#0d0a05'; g.fillRect(0, 0, W, H);
    g.fillStyle = PHOSPHOR; g.globalAlpha = awake ? 1 : 0.55; g.textAlign = 'center'; g.textBaseline = 'middle';
    const say = (s: string, y: number, size: number, weight = 700) => { g.font = `${weight} ${size}px ${FONT}`; g.fillText(s, W / 2, y, W - 60); };
    if (!awake) { say('SMOKE ORDERS', 92, 62); say('0', 226, 190); say('LAST ORDER: NEVER', 368, 46, 500); }
    else { if (blink) { g.fillRect(30, 40, W - 60, 118); g.fillStyle = '#1a1206'; } say('NEW ORDER!', 104, 96, 800); g.fillStyle = PHOSPHOR; say('1', 244, 170); say('FIND THE SMOKE', 380, 54, 600); }
    g.globalAlpha = 1;
  }

  private squad(run: StashRun, t: number): void {
    const { g } = this, lost = run.fired === 'smoke' ? ease(LANDS + 0.6, LANDS + 1.6, t) : 0; // they turn around in there
    for (const [i, d] of SQUAD.entries()) {
      const stop = ease(LANDS - 0.1, LANDS + 0.3, t), wander = (1 - stop) * 22, x = d.x + Math.sin(t * 2 + i * 2) * wander + Math.sin(i * 2) * 6, y = d.y + Math.cos(t * 1.7 + i) * wander, look = lost * 1.5 * Math.sin(t * 2.3 + i * 1.9);
      g.save(); g.translate(x, y); g.rotate(stop > 0.5 ? Math.atan2(at.y - y, at.x - x) + Math.PI / 2 + look : t * 2 + i);
      g.shadowColor = '#fff2c8'; g.shadowBlur = 9; g.fillStyle = '#fffbea'; if (lost > 0) { g.shadowBlur = 0; g.fillStyle = '#3b3d38'; g.globalAlpha = 0.75; }
      g.beginPath(); g.ellipse(0, 0, 13, 8, 0, 0, 7); g.fill(); g.beginPath(); g.arc(0, 0, 7, 0, 7); g.fill(); g.fillRect(4, -19, 4.5, 17);
      g.restore(); g.globalAlpha = 1; g.shadowBlur = 0;
      g.strokeStyle = d.ink; g.lineWidth = 4.5; g.strokeRect(x - 25, y - 25, 50, 50);
      g.font = `800 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = '#14150f'; g.strokeText(d.id, x, y - 34); g.fillStyle = d.ink; g.fillText(d.id, x, y - 34);
      const asks = ease(TOLD - 0.35 + i * 0.16, TOLD - 0.1 + i * 0.16, t);
      if (asks > 0) { const s = 74 * asks * (1.25 - 0.25 * asks) + 3 * Math.sin(t * 6 + i), out = i % 2 ? 66 : -52; g.font = `800 ${s}px ${FONT}`; g.lineWidth = 9; g.strokeStyle = '#0b0c0a'; g.lineJoin = 'round'; const w = i % 2 ? '?!' : '?'; g.strokeText(w, x + out, y + 18); g.fillStyle = '#fff'; g.fillText(w, x + out, y + 18); }
    }
  }

  private lands(what: Filling, t: number): void {
    const { g } = this, s = t - LANDS;
    if (s < 0) { // on its way: a light that gets bigger, and the ring where it will be
      const k = t / LANDS; g.strokeStyle = PHOSPHOR; g.lineWidth = 3.5; g.setLineDash([12, 9]); g.lineDashOffset = -t * 40; g.beginPath(); g.arc(at.x, at.y, 120 - 40 * k, 0, 7); g.stroke(); g.setLineDash([]);
      g.beginPath(); for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { g.moveTo(at.x + x * 14, at.y + y * 14); g.lineTo(at.x + x * 38, at.y + y * 38); } g.stroke();
      if (k > 0.55) { const f = (k - 0.55) / 0.45, y = at.y - 250 * (1 - f); const l = g.createLinearGradient(at.x, y - 110, at.x, y); l.addColorStop(0, '#fff0'); l.addColorStop(1, '#fffbe0'); g.fillStyle = l; g.fillRect(at.x - 5, y - 110, 10, 114); }
      return;
    }
    const flash = Math.exp(-s * 9);
    if (what === 'smoke') for (let i = 0; i < 34; i++) {
      const late = (i / 34) * 1.7, a = i * 2.39996, k = ease(late * 0.6, late * 0.6 + 1.5, s), d = 142 * Math.sqrt(i / 34) * k, size = (62 + 84 * chance(i + 0.7)) * (0.25 + 0.75 * k);
      if (k <= 0) continue;
      g.save(); g.globalAlpha = Math.min(0.8, k * 2); g.translate(at.x + Math.cos(a) * d * 1.22 + s * 3, at.y + Math.sin(a) * d); g.rotate(a + s * 0.12 * (i % 2 ? 1 : -1)); g.drawImage(this.puff, -size * 0.75, -size * 0.75, size * 1.5, size * 1.5); g.restore();
    }
    else {
      const out = 1 - Math.exp(-s * 5), dots = (n: number, inks: string[], far: number, draw: (i: number) => void) => { for (let i = 0; i < n; i++) { const a = i * 2.39996, d = far * Math.sqrt((i + 0.5) / n) * out * (0.75 + 0.5 * chance(i)); g.save(); g.translate(at.x + Math.cos(a) * d * 1.2, at.y + Math.sin(a) * d); g.rotate(a * 3 + (1 - out) * 9); g.fillStyle = inks[i % inks.length]; draw(i); g.restore(); } };
      if (what === 'soup') { g.fillStyle = '#ff9a3a'; g.beginPath(); for (let i = 0; i <= 26; i++) { const a = (i / 26) * Math.PI * 2, r = (62 + 34 * chance(i % 26 + 0.3)) * out; g.lineTo(at.x + Math.cos(a) * r * 1.2, at.y + Math.sin(a) * r); } g.fill(); dots(26, ['#ff9a3a', '#ffcf8a'], 150, (i) => { g.beginPath(); g.arc(0, 0, 4 + 8 * chance(i + 2), 0, 7); g.fill(); }); }
      if (what === 'party') dots(150, ['#ff5a48', '#58a8ff', '#ffd84a', '#5fe06a', '#fff'], 165, () => g.fillRect(-6, -4, 12, 8));
      if (what === 'popcorn') dots(110, ['#fff3c4', '#ffe08a'], 140, (i) => { g.beginPath(); g.arc(0, 0, 5 + 4 * chance(i), 0, 7); g.arc(6, 3, 4, 0, 7); g.arc(-3, 6, 4, 0, 7); g.fill(); });
      if (what === 'candy') { g.fillStyle = '#ffa8d2'; for (let i = 0; i < 22; i++) { const a = i * 2.4, d = 70 * Math.sqrt(i / 22) * out; g.beginPath(); g.arc(at.x + Math.cos(a) * d * 1.2, at.y + Math.sin(a) * d, 30 * out, 0, 7); g.fill(); } }
      if (what === 'laundry') dots(16, ['#fffbea', '#9fd0ff', '#ff9a8a'], 135, (i) => { g.beginPath(); if (i % 2) { g.rect(-6, -20, 12, 26); g.rect(-6, 0, 24, 11); } else { g.moveTo(-20, -11); g.lineTo(20, -11); g.lineTo(18, 4); g.lineTo(6, 13); g.lineTo(-6, 13); g.lineTo(-18, 4); } g.fill(); });
      if (what === 'sheep') { const hop = Math.abs(Math.sin(s * 5)) * 10 * Math.exp(-s), x = at.x, y = at.y - hop; g.fillStyle = '#fffdf0'; for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; g.beginPath(); g.arc(x + Math.cos(a) * 34, y + Math.sin(a) * 22, 17, 0, 7); g.fill(); } g.beginPath(); g.ellipse(x, y, 38, 26, 0, 0, 7); g.fill(); g.fillStyle = '#1a1614'; g.beginPath(); g.ellipse(x - 50, y - 4 + 2 * Math.sin(s * 7), 15, 12, 0, 0, 7); g.fill(); if (s > 0.8) { g.fillStyle = '#fff'; g.font = `800 42px ${FONT}`; g.textAlign = 'center'; g.fillText('BAA', x + 4, y - 56); } }
    }
    if (flash > 0.02) { const f = g.createRadialGradient(at.x, at.y, 0, at.x, at.y, 230); f.addColorStop(0, `rgba(255,250,225,${flash})`); f.addColorStop(1, 'rgba(255,240,190,0)'); g.fillStyle = f; g.fillRect(0, 0, W, H); }
  }

  /** Paints it again when there is something new on it. */
  draw(run: StashRun): void {
    const t = run.flown, on = !!run.fired && t >= 0, key = on ? `${run.seed} ${Math.floor(t * 24)}` : `${run.seed} ${run.asleep} ${Math.floor(run.time * 2.4)}`;
    if (key === this.last) return;
    this.last = key;
    const { g } = this;
    if (!on) this.idle(run);
    else {
      g.drawImage(this.ground, 0, 0);
      if (run.fired === 'smoke') { if (t < LANDS + 0.6) this.squad(run, t); this.lands('smoke', t); if (t >= LANDS + 0.6) this.squad(run, t); } else { this.lands(run.fired!, t); this.squad(run, t); }
      g.fillStyle = '#0b0c0acc'; g.fillRect(0, 0, W, 50); g.fillStyle = PHOSPHOR; g.font = `700 34px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(t < LANDS ? 'SMOKE ON ITS WAY' : run.fired === 'smoke' ? 'DELIVERED' : 'THAT IS NOT SMOKE', 18, 27);
      g.textAlign = 'right'; g.fillText(t < LANDS ? (LANDS - t).toFixed(1) : run.fired === 'smoke' ? 'ORDERS: 1' : '', W - 18, 27);
    }
    g.globalAlpha = 1; g.fillStyle = '#00000026'; for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1.6);
    this.map.needsUpdate = true;
  }
}
