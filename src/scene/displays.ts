import skullUrl from './winged-skull.png';
import { Rng } from '../game/rng';

const LIT = '#f2dc4e', MID = '#a5942c', LOW = '#4d450f', HOT = '#ff8a2e';

const FONT = '"Barlow Semi Condensed", "Arial Narrow", sans-serif';
export type Show = 'map' | 'log' | 'bars' | 'ship' | 'radar' | 'globe' | 'codes' | 'wave';
const TITLE: Record<Show, string> = { map: 'SECTOR MAP', log: 'WAR LOG', bars: 'LIBERTY OUTPUT', ship: 'HULL STATUS', radar: 'ORBITAL SCAN', globe: 'PLANET', codes: 'STRATAGEMS', wave: 'COMMS' };
/** One yellow screen of the bridge, painted into a corner of a bigger picture. */
export function paintScreen(g: CanvasRenderingContext2D, seed: number, show: Show, x0: number, y0: number, w: number, h: number): void {
  const r = new Rng(seed), text = (t: string, x: number, y: number, size: number, ink = LIT, weight = 600) => { g.fillStyle = ink; g.font = `${weight} ${size}px ${FONT}`; g.fillText(t, x, y); };
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip(); g.translate(x0, y0);
  const bg = g.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h / 2, w * 0.68); bg.addColorStop(0, '#5a4e0e'); bg.addColorStop(0.7, '#352d07'); bg.addColorStop(1, '#1b1703'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(242,220,78,.07)'; g.lineWidth = 1; for (let x = 0; x < w; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  // The frame every one of them has: a title, a number, corners.
  g.fillStyle = LIT; g.fillRect(8, 8, w - 16, 17); text(TITLE[show], 13, 21.5, 14, '#201b03', 700); g.textAlign = 'right'; text(`${100 + Math.floor(r.next() * 900)}-${'ABCDEFG'[Math.floor(r.next() * 7)]}`, w - 13, 21.5, 13, '#201b03', 700); g.textAlign = 'left';
  g.strokeStyle = MID; g.lineWidth = 2; for (const [x, y, a, b] of [[8, 32, 1, 1], [w - 8, 32, -1, 1], [8, h - 8, 1, -1], [w - 8, h - 8, -1, -1]]) { g.beginPath(); g.moveTo(x + a * 12, y); g.lineTo(x, y); g.lineTo(x, y + b * 12); g.stroke(); }
  const top = 36, H = h - top - 10, rows = (x: number, y: number, wide: number, n: number, step = 10) => { for (let i = 0; i < n; i++) { let at = x; const end = x + wide * (0.45 + r.next() * 0.55); while (at < end) { const l = 4 + r.next() * 17; g.fillStyle = r.next() < 0.06 ? HOT : r.next() < 0.45 ? LIT : MID; g.fillRect(at, y + i * step, Math.min(l, end - at), 3.4); at += l + 4; } } };
  const meters = (x: number, y: number, wide: number, n: number) => { for (let i = 0; i < n; i++) { const v = 0.2 + r.next() * 0.8; g.fillStyle = LOW; g.fillRect(x, y + i * 13, wide, 6); g.fillStyle = v > 0.88 ? HOT : LIT; g.fillRect(x, y + i * 13, wide * v, 6); } };
  if (show === 'map' || show === 'radar') {
    const cx = w * 0.33, cy = top + H / 2, R = Math.min(w * 0.3, H * 0.5);
    if (show === 'map') {
      for (let ring = 6; ring > 0; ring--) { g.beginPath(); for (let a = 0; a <= 48; a++) { const t = (a / 48) * Math.PI * 2, q = (ring / 6) * R * (1 + 0.2 * Math.sin(t * 3 + seed) + 0.11 * Math.sin(t * 5 + seed * 2) + 0.05 * Math.sin(t * 9 + ring)); g.lineTo(cx + Math.cos(t) * q * 1.15, cy + Math.sin(t) * q); } g.fillStyle = `rgba(255,${120 + ring * 18},50,.10)`; g.fill(); g.strokeStyle = ring < 3 ? HOT : LIT; g.lineWidth = ring === 6 ? 2 : 1; g.stroke(); }
      for (let i = 0; i < 5; i++) { const x = cx + (r.next() - 0.5) * R * 1.7, y = cy + (r.next() - 0.5) * R * 1.4; g.strokeStyle = i ? LIT : HOT; g.lineWidth = 2; g.strokeRect(x - 5, y - 5, 10, 10); g.beginPath(); g.moveTo(x + 5, y - 5); g.lineTo(x + 15, y - 14); g.lineTo(x + 32, y - 14); g.stroke(); }
    } else {
      g.strokeStyle = MID; g.lineWidth = 1.5; for (const k of [0.33, 0.66, 1]) { g.beginPath(); g.arc(cx, cy, R * k, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
      const a = r.next() * 6, f = g.createConicGradient(a, cx, cy); f.addColorStop(0, 'rgba(242,220,78,0)'); f.addColorStop(0.8, 'rgba(242,220,78,0)'); f.addColorStop(1, 'rgba(242,220,78,.55)'); g.fillStyle = f; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
      for (let i = 0; i < 9; i++) { const q = r.next() * 6.28, d = R * (0.2 + r.next() * 0.75); g.fillStyle = i < 3 ? HOT : LIT; g.beginPath(); g.arc(cx + Math.cos(q) * d, cy + Math.sin(q) * d, 2 + r.next() * 2.5, 0, 7); g.fill(); }
    }
    rows(w * 0.69, top + 6, w * 0.26, Math.floor((H - 44) / 10)); meters(w * 0.69, h - 46, w * 0.26, 3);
  } else if (show === 'globe') {
    const cx = w * 0.36, cy = top + H / 2, R = Math.min(w * 0.3, H * 0.48); g.strokeStyle = LIT; g.lineWidth = 1.2; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
    for (const k of [0.3, 0.65, 0.92]) { g.beginPath(); g.ellipse(cx, cy, R * k, R, 0.3, 0, 7); g.stroke(); } for (const k of [-0.6, -0.2, 0.25, 0.65]) { g.beginPath(); g.ellipse(cx - k * R * 0.3, cy + k * R, R * Math.sqrt(1 - k * k), R * 0.16, 0.3, 0, 7); g.stroke(); }
    for (let i = 0; i < 6; i++) { g.fillStyle = HOT; const q = r.next() * 6.28, d = R * r.next() * 0.8; g.beginPath(); g.arc(cx + Math.cos(q) * d, cy + Math.sin(q) * d, 3.5, 0, 7); g.fill(); }
    rows(w * 0.72, top + 6, w * 0.24, Math.floor((H - 6) / 10));
  } else if (show === 'ship') {
    const y = top + H * 0.42; g.strokeStyle = LIT; g.fillStyle = 'rgba(242,220,78,.16)'; g.lineWidth = 1.8;
    const hull = [[0.06, -4], [0.2, -8], [0.24, -20], [0.4, -20], [0.44, -10], [0.72, -9], [0.94, -3], [0.94, 4], [0.7, 10], [0.4, 12], [0.36, 22], [0.22, 22], [0.18, 10], [0.06, 6]]; g.beginPath(); for (const [a, b] of hull) g.lineTo(a * w, y + b * (H / 70)); g.closePath(); g.fill(); g.stroke();
    for (let i = 0; i < 7; i++) { g.fillStyle = i === 2 ? HOT : MID; g.fillRect(w * (0.26 + i * 0.09), y - 4, w * 0.055, 8); } g.strokeStyle = MID; g.lineWidth = 1; for (const k of [0.3, 0.55, 0.8]) { g.beginPath(); g.moveTo(w * k, y + 12); g.lineTo(w * k, top + H * 0.8); g.lineTo(w * k + 20, top + H * 0.8); g.stroke(); }
    if (H > 110) meters(w * 0.08, top + H * 0.82, w * 0.4, 2); rows(w * 0.6, top + H * 0.84, w * 0.34, 2);
  } else if (show === 'bars') {
    const n = Math.floor((w - 28) / 13); let v = 0.5; for (let i = 0; i < n; i++) { v = Math.max(0.12, Math.min(1, v + (r.next() - 0.48) * 0.45)); const b = v * (H - 12); g.fillStyle = v > 0.86 ? HOT : i % 3 ? MID : LIT; g.fillRect(14 + i * 13, h - 12 - b, 9, b); g.fillStyle = LIT; g.fillRect(14 + i * 13, h - 12 - b, 9, 3); }
    g.strokeStyle = HOT; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(12, top + H * 0.22); g.lineTo(w - 12, top + H * 0.22); g.stroke(); g.setLineDash([]);
  } else if (show === 'codes') {
    const n = Math.floor(H / 22); for (let i = 0; i < n; i++) { const y = top + 4 + i * 22; g.fillStyle = i === 1 ? 'rgba(242,220,78,.28)' : 'rgba(242,220,78,.08)'; g.fillRect(12, y, w - 24, 18); g.fillStyle = [HOT, LIT, MID][i % 3]; g.fillRect(14, y + 2, 14, 14); for (let k = 0, c = 4 + Math.floor(r.next() * 4); k < c; k++) { g.save(); g.translate(48 + k * 20, y + 9); g.rotate(Math.floor(r.next() * 4) * Math.PI / 2); g.fillStyle = LIT; g.beginPath(); g.moveTo(0, -7); g.lineTo(7, 1); g.lineTo(2.5, 1); g.lineTo(2.5, 7); g.lineTo(-2.5, 7); g.lineTo(-2.5, 1); g.lineTo(-7, 1); g.fill(); g.restore(); } rows(w * 0.72, y + 7, w * 0.2, 1); }
  } else if (show === 'wave') {
    for (const [k, ink] of [[0.32, LIT], [0.72, HOT]] as const) { g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); for (let x = 12; x < w - 12; x += 2) { const e = Math.abs(Math.sin(x * 0.021 + seed)) * Math.abs(Math.sin(x * 0.0083 + seed * 2)); g.lineTo(x, top + H * k + Math.sin(x * (0.35 + k * 0.2)) * e * H * 0.2); } g.stroke(); }
  } else { rows(14, top + 4, w * 0.6, Math.floor((H - 6) / 10)); rows(w * 0.7, top + 4, w * 0.24, Math.floor((H - 50) / 10)); meters(w * 0.7, h - 42, w * 0.24, 2); }
  g.restore();
}

/** One of them on its own. */
export function paintDisplay(seed: number, kind: 'map' | 'bars' | 'rows' | Show, w = 320, h = 216): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paintScreen(c.getContext('2d')!, seed, kind === 'rows' ? 'log' : kind, 0, 0, w, h);
  return c;
}

/** A cabinet front: slots with rows of small white lights. */
export function paintCabinet(seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 448;
  const g = c.getContext('2d')!, r = new Rng(seed);
  g.fillStyle = '#060708'; g.fillRect(0, 0, 256, 448);
  for (let y = 6; y < 430; y += 44) for (const x of [8, 132]) {
    const f = g.createLinearGradient(0, y, 0, y + 38); f.addColorStop(0, '#2a3032'); f.addColorStop(0.12, '#1b1f20'); f.addColorStop(1, '#121516'); g.fillStyle = f; g.fillRect(x, y, 116, 38);
    g.fillStyle = '#465052'; g.fillRect(x, y, 116, 1.5); g.fillStyle = '#5a6467'; for (const a of [x + 4, x + 109]) { g.beginPath(); g.arc(a + 1.5, y + 6, 2, 0, 7); g.fill(); }
    if (r.next() < 0.16) { g.fillStyle = '#070808'; for (let i = 0; i < 5; i++) g.fillRect(x + 12, y + 10 + i * 5, 92, 2.5); continue; }
    for (let j = 0; j < 2; j++) for (let i = 0; i < 12; i++) { const v = r.next(); g.fillStyle = v < 0.5 ? '#dfeceb' : v < 0.6 ? HOT : v < 0.68 ? LIT : '#2c3233'; g.fillRect(x + 12 + i * 8, y + 16 + j * 9, 4, 3.4); }
  }
  return c;
}

/** A hanging banner with the winged skull on it. The picture arrives a moment later: `ready` says when. */
export function paintBanner(ready: () => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#14150f'; g.fillRect(0, 0, 320, 1024);
  g.fillStyle = '#b98a1d';
  for (const x of [10, 300]) g.fillRect(x, 0, 10, 1024);
  for (const x of [34, 280]) g.fillRect(x, 0, 6, 740);
  g.fillRect(0, 988, 320, 36);
  const skull = new Image();
  skull.onload = () => {
    const w = 264, h = (w * skull.height) / skull.width;
    g.drawImage(skull, 160 - w / 2, 860 - h / 2, w, h);
    ready();
  };
  skull.src = skullUrl;
  return c;
}

export function paintGlow(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.3, 'rgba(255,255,255,.36)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return c;
}

/** A beam: hot core, soft sides, fading out upward. */
export function paintBeam(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(64, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 64; x++) {
    const dx = Math.abs(x - 31.5) / 32, up = 1 - y / 255;
    const v = (Math.exp(-dx * dx * 900) + 0.3 * Math.exp(-dx * dx * 40)) * (1 - up) ** 0.7;
    const i = (y * 64 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = Math.min(255, v * 255);
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Black and yellow warning tape, one repeat of it, scuffed. */
export function paintStripes(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d')!, r = new Rng(8);
  g.fillStyle = '#14130f'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#c08e16';
  for (const x of [-64, 0, 64, 128]) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 32, 64); g.lineTo(x + 96, 0); g.lineTo(x + 64, 0); g.fill(); }
  g.fillStyle = '#14130f'; g.globalAlpha = 0.35;
  for (let i = 0; i < 60; i++) g.fillRect(r.next() * 128, r.next() * 64, 1 + r.next() * 7, 1);
  return c;
}
