import { Rng } from '../game/rng';

const LIT = '#f2dc4e', MID = '#a5942c', LOW = '#4d450f', HOT = '#ff8a2e';

/** The yellow screens around the bridge: maps, bars and readouts. Pure decoration. */
export function paintDisplay(seed: number, kind: 'map' | 'bars' | 'rows', w = 192, h = 128): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const r = new Rng(seed);
  const bg = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7);
  bg.addColorStop(0, '#5a5011'); bg.addColorStop(1, '#2b2607');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = MID; g.fillRect(6, 6, w - 12, 9);
  g.fillStyle = '#2b2607'; g.fillRect(10, 9, 30 + r.next() * 40, 3);
  if (kind === 'map') {
    g.strokeStyle = LOW; g.lineWidth = 1;
    for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(6 + i * 14, 20); g.lineTo(6 + i * 14, h - 6); g.stroke(); g.beginPath(); g.moveTo(6, 20 + i * 13); g.lineTo(w * 0.62, 20 + i * 13); g.stroke(); }
    const cx = w * 0.32, cy = h * 0.6;
    for (let ring = 5; ring > 0; ring--) {
      g.beginPath();
      for (let a = 0; a <= 24; a++) {
        const t = (a / 24) * Math.PI * 2, rad = ring * 8 * (1 + 0.22 * Math.sin(t * 3 + seed) + 0.12 * Math.sin(t * 5 + seed * 2));
        g.lineTo(cx + Math.cos(t) * rad * 1.25, cy + Math.sin(t) * rad);
      }
      g.fillStyle = `rgba(255,${150 + ring * 14},60,${0.1 + (5 - ring) * 0.05})`; g.fill();
      g.strokeStyle = ring < 3 ? HOT : LIT; g.stroke();
    }
  }
  const left = kind === 'map' ? w * 0.68 : 10;
  if (kind === 'bars') {
    for (let x = left; x < w - 12; x += 9) { const b = 14 + r.next() * (h - 52); g.fillStyle = r.next() < 0.18 ? HOT : r.next() < 0.5 ? LIT : MID; g.fillRect(x, h - 10 - b, 5, b); }
  } else {
    for (let y = 24; y < h - 8; y += 8) for (let x = left; x < w - 14; x += 6) {
      const v = r.next();
      if (v < 0.62) { g.fillStyle = v < 0.05 ? HOT : v < 0.34 ? LIT : MID; g.fillRect(x, y, 3 + r.next() * 3, 3); }
    }
  }
  return c;
}

/** A cabinet front: slots with rows of small white lights. */
export function paintCabinet(seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d')!;
  const r = new Rng(seed);
  g.fillStyle = '#0b0d0e'; g.fillRect(0, 0, 128, 256);
  for (let y = 4; y < 250; y += 25) for (const x of [4, 66]) {
    g.fillStyle = '#1d2122'; g.fillRect(x, y, 58, 21);
    g.fillStyle = '#2c3233'; g.fillRect(x, y, 58, 2);
    for (let i = 0; i < 9; i++) { g.fillStyle = r.next() < 0.7 ? '#d5e2df' : r.next() < 0.3 ? HOT : '#394041'; g.fillRect(x + 5 + i * 5.6, y + 13, 2.4, 2.4); }
  }
  return c;
}

/** The ship's own banner: an anchor under a star. */
export function paintBanner(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#14150f'; g.fillRect(0, 0, 128, 512);
  g.fillStyle = '#b98a1d'; g.fillRect(6, 0, 5, 512); g.fillRect(117, 0, 5, 512); g.fillRect(18, 0, 3, 380); g.fillRect(107, 0, 3, 380); g.fillRect(0, 494, 128, 18);
  g.translate(64, 400);
  g.fillStyle = g.strokeStyle = '#e9dcae';
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? 6 : 15; g.lineTo(Math.cos(a) * q, Math.sin(a) * q - 30); }
  g.fill();
  g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, -10); g.lineTo(0, 44); g.moveTo(-14, 2); g.lineTo(14, 2); g.stroke();
  g.beginPath(); g.arc(0, 18, 27, 0.25, Math.PI - 0.25); g.stroke();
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
