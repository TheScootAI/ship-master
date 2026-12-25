import { useEffect, useRef } from 'react';
import type { Game } from '../game/game';
import { Rng } from '../game/rng';
import { byId } from '../game/stratagems';

const N = 256; // cloud and land texture size, wraps at the edges
const BEAM = { red: '255,92,64', blue: '92,178,255' };

function noiseTexture(seed: number): Float32Array {
  const rng = new Rng(seed);
  const out = new Float32Array(N * N);
  let amp = 0.5;
  for (let cells = 4; cells <= 64; cells *= 2, amp /= 1.9) {
    const grid = Float32Array.from({ length: cells * cells }, () => rng.next());
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const gx = (x / N) * cells, gy = (y / N) * cells;
      const x0 = gx | 0, y0 = gy | 0;
      const fx = (gx - x0) ** 2 * (3 - 2 * (gx - x0)), fy = (gy - y0) ** 2 * (3 - 2 * (gy - y0));
      const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
      const a = grid[y0 * cells + x0] * (1 - fx) + grid[y0 * cells + x1] * fx;
      const b = grid[y1 * cells + x0] * (1 - fx) + grid[y1 * cells + x1] * fx;
      out[y * N + x] += amp * (a * (1 - fy) + b * fy);
    }
  }
  return out;
}
const land = noiseTexture(11);
const cloud = noiseTexture(29);
const stars = (() => { const r = new Rng(5); return Array.from({ length: 90 }, () => [r.next(), r.next(), r.next()]); })();
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The view out of the bridge. Step 2 replaces it with the aiming map. */
export function Porthole({ game, paused }: { game: Game; paused: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ game, paused });
  live.current = { game, paused };

  useEffect(() => {
    const c = canvas.current!;
    const g = c.getContext('2d')!;
    const planet = document.createElement('canvas');
    const pg = planet.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, last = 0, spin = 0, drawnAt = -1;

    /** Top of the planet at a sideways position, in 0..1 of the height. */
    const R = 1.5, TOP = 0.34;
    const horizon = (x: number, aspect: number) => {
      const dx = (x - 0.5) * aspect;
      return TOP + R - Math.sqrt(R * R - dx * dx);
    };

    const paintPlanet = (w: number, h: number) => {
      planet.width = w; planet.height = h;
      const img = pg.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const nx = (x - w / 2) / h / R, ny = (y / h - TOP - R) / R;
        const rr = nx * nx + ny * ny;
        if (rr > 1) continue;
        const nz = Math.sqrt(1 - rr);
        const u = nx * 420, v = Math.atan2(nz, -ny) * 300;
        const at = (t: Float32Array, du: number, dv: number) => t[((v + dv) & (N - 1)) * N + ((u + du) & (N - 1))];
        const l = at(land, 0, -spin * 5), ridge = l - at(land, 2, -spin * 5 + 1);
        const cl = smooth(0.53, 0.72, at(cloud, 40, -spin * 8));
        const sun = Math.max(0.05, Math.min(1.15, 0.62 - nx * 0.95 + nz * 0.25)) * (1 + ridge * 5);
        const dry = smooth(0.44, 0.6, l);
        const i = (y * w + x) * 4;
        const rim = (1 - nz) ** 5 * 1.1;
        const mix = (lo: number, hi: number, white: number, air: number) =>
          ((lo + (hi - lo) * dry) * (1 - cl) + white * cl) * sun + air * rim;
        d[i] = mix(88, 206, 250, 120);
        d[i + 1] = mix(62, 138, 232, 170);
        d[i + 2] = mix(70, 92, 214, 170);
        d[i + 3] = 255 * Math.min(1, (1 - rr) * h * 0.8);
      }
      pg.putImageData(img, 0, 0);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!live.current.paused && !still) spin += dt;
      const w = c.clientWidth, h = c.clientHeight;
      if (w < 2 || h < 2) return;
      const dpr = Math.min(2, devicePixelRatio);
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); drawnAt = -1;
      }
      const aspect = w / h;
      if (drawnAt < 0 || spin - drawnAt > 0.05) {
        const k = Math.min(1, 420 / w); // the planet is soft, so it is painted small
        paintPlanet(Math.round(w * k), Math.round(h * k));
        drawnAt = spin;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0a1a1d'); sky.addColorStop(1, '#1d3f42');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      for (const [x, y, b] of stars) { g.fillStyle = `rgba(255,246,226,${0.15 + b * 0.6})`; g.fillRect(x * w, y * h * 0.6, 1 + b, 1 + b); }
      const cy = (TOP + R) * h, air = g.createRadialGradient(w / 2, cy, R * h * 0.985, w / 2, cy, R * h * 1.09);
      air.addColorStop(0, 'rgba(255,214,160,.75)'); air.addColorStop(0.25, 'rgba(130,205,190,.35)'); air.addColorStop(1, 'rgba(130,205,190,0)');
      g.fillStyle = air; g.fillRect(0, 0, w, h);
      g.drawImage(planet, 0, 0, w, h);

      g.globalCompositeOperation = 'lighter';
      for (const r of live.current.game.requests) {
        const rgb = BEAM[byId.get(r.stratagemId)!.beam], on = r.id === live.current.game.activeId;
        const x = r.x * w, foot = (horizon(r.x, aspect) + 0.2) * h;
        const beam = g.createLinearGradient(0, foot, 0, 0);
        beam.addColorStop(0, `rgba(${rgb},${on ? 0.95 : 0.4})`); beam.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = beam;
        for (const wide of on ? [14, 6, 2.5] : [5, 1.5]) { g.globalAlpha = wide > 5 ? 0.3 : 0.9; g.fillRect(x - wide / 2, 0, wide, foot); }
        g.globalAlpha = 1;
        const glow = g.createRadialGradient(0, 0, 0, 0, 0, on ? 30 : 14);
        glow.addColorStop(0, `rgba(${rgb},.9)`); glow.addColorStop(1, `rgba(${rgb},0)`);
        g.save(); g.translate(x, foot); g.scale(1, 0.32); g.fillStyle = glow; g.fillRect(-30, -30, 60, 60); g.restore();
      }
      g.globalCompositeOperation = 'source-over';
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvas} aria-hidden="true" />;
}
