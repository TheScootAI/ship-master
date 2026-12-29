import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const PIECES = 40;

/**
 * The page is one big file, and a phone on a slow line would show nothing until all of it is there.
 * So the loading screen comes first, and the game follows in pieces that each move its bar.
 */
function earlyScreen(): Plugin {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  return {
    name: 'early-screen',
    transformIndexHtml: (html) => html.replace('/* early.js */', () => read('./src/boot/early.js').replaceAll('__PLANETS__', () => JSON.stringify(JSON.parse(read('./src/data/planets.json')))))
      .replace('/* home.js */', () => read('./src/boot/home.js')),
  };
}
function gameInPieces(): Plugin {
  return {
    name: 'game-in-pieces',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const page = bundle['index.html'];
        if (page?.type !== 'asset') throw new Error('No page to split');
        const html = String(page.source), open = html.indexOf('<script type="module"'), from = html.indexOf('>', open) + 1, to = html.indexOf('</script>', from);
        const code = html.slice(from, to);
        if (open < 0 || /<!--|<\/script/i.test(code)) throw new Error('This code cannot be cut into script tags');
        let pieces = '';
        for (let i = 0, at = 0; i < PIECES; i++) {
          let end = i === PIECES - 1 ? code.length : Math.round((code.length * (i + 1)) / PIECES);
          if (/[\uDC00-\uDFFF]/.test(code[end] ?? '')) end++; // never between the two halves of one character
          pieces += `<script type="text/plain" data-game>${code.slice(at, end)}</script><script>ftl.load(${((0.7 * (i + 1)) / PIECES).toFixed(3)})</script>\n`;
          at = end;
        }
        const start = `<script>(() => { const all = [...document.querySelectorAll('[data-game]')], s = document.createElement('script'); s.type = 'module'; s.textContent = all.map((p) => p.textContent).join(''); all.forEach((p) => p.remove()); document.body.append(s); })()</script>\n`;
        page.source = (html.slice(0, open) + html.slice(to + '</script>'.length)).replace('</body>', () => `${pieces}${start}</body>`);
      },
    },
  };
}

// The build is one HTML file with everything inside, so it opens anywhere.
export default defineConfig({
  plugins: [react(), earlyScreen(), viteSingleFile(), gameInPieces()],
  build: { assetsInlineLimit: 10_000_000 },
  assetsInclude: ['**/*.bin'], // the people, sculpted by tools/people
  // Some tests play a hundred whole strikes, which takes GitHub's machine more than the usual 5 seconds.
  test: { testTimeout: 30_000 },
});
