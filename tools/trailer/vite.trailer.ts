import base from '../../vite.config';
import { defineConfig, mergeConfig } from 'vite';
// The film camera is slow and steps the clock itself, so the game must not think that the phone is slow.
const steady = { name: 'steady', enforce: 'pre' as const, transform(code: string, id: string) {
  if (id.endsWith('/src/ui/Bridge.tsx')) return code.replaceAll('gap > 30 ?', 'gap > 9999 ?').replaceAll('gap > (busy ? 30 : 55)', 'gap > 9999').replaceAll('Math.min(devicePixelRatio, 2)', 'Math.min(devicePixelRatio, 3)').replace('h: v.height }, ratio)', 'h: v.height }, (window as any).RATIO ?? ratio)').replaceAll('s.cost > 34', 's.cost > 1e9');
} };
export default defineConfig((env) => mergeConfig(typeof base === 'function' ? (base as any)(env) : base, { plugins: [steady], server: { port: 4602, hmr: false, watch: null } }));
