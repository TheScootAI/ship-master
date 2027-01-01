import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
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

/**
 * The voices are most of what there is to download, and nobody speaks before the bridge is up. So they are files of their own, and the
 * page only knows what each is called and how big it is. A name goes with what is in the file: one that a phone has never needs to be asked for again.
 * With `inside` they are in the page after all, for places that let it fetch nothing.
 */
function voices(inside: boolean): Plugin {
  const home = new URL('./src/voices/', import.meta.url), ID = 'virtual:voices';
  let built = false;
  return {
    name: 'voices',
    config: (_, { command }) => { built = command === 'build'; },
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    load(id) {
      if (id !== `\0${ID}`) return null;
      const list = Object.fromEntries(readdirSync(home).filter((f) => f.endsWith('.mp3')).sort().map((f) => {
        const data = readFileSync(new URL(f, home)), name = f.slice(0, -4), as = `voices/${name}.${createHash('sha256').update(data).digest('hex').slice(0, 8)}.mp3`;
        if (built && !inside) this.emitFile({ type: 'asset', fileName: as, source: data });
        return [name, [inside ? `data:audio/mpeg;base64,${data.toString('base64')}` : built ? `./${as}` : `/src/voices/${f}`, data.length]];
      }));
      return `export default ${JSON.stringify(list)};`;
    },
  };
}

/** The shaders of each place, for a phone to prepare in the background (src/scene/ahead.ts): files beside the page too, or none at all where it may fetch nothing. */
function shaders(inside: boolean): Plugin {
  const home = new URL('./src/shaders/', import.meta.url), ID = 'virtual:shaders';
  let built = false;
  return {
    name: 'shaders',
    config: (_, { command }) => { built = command === 'build'; },
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    load(id) {
      if (id !== `\0${ID}`) return null;
      const list = inside ? {} : Object.fromEntries(readdirSync(home).filter((f) => f.endsWith('.json.gz')).sort().map((f) => {
        const data = readFileSync(new URL(f, home)), name = f.slice(0, -8), as = `shaders/${name}.${createHash('sha256').update(data).digest('hex').slice(0, 8)}.bin`; // .gz would make a server say that it is packed, and the browser unpack it first
        if (built) this.emitFile({ type: 'asset', fileName: as, source: data });
        return [name, built ? `./${as}` : `/src/shaders/${f}`];
      }));
      return `export default ${JSON.stringify(list)};`;
    },
  };
}

/**
 * When this version was made: the time of its last commit, so building it twice gives the same page. It is in the page and in a small
 * file beside it, and a page that was left open on a phone sees there that it is an old one (src/ui/version.ts).
 */
function stamp(inside: boolean): Plugin {
  let at: string;
  try { at = new Date(execSync('git log -1 --format=%cI', { cwd: new URL('.', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()).toISOString(); } catch { at = new Date().toISOString(); } // a copy without its history
  return {
    name: 'stamp',
    config: () => ({ define: { __BUILT__: JSON.stringify(at) } }),
    generateBundle() { if (!inside) this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ built: at }) }); },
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
        // One letter that takes two bytes makes the phone keep all of the code in two bytes a letter, twice as much memory for as long as the page is open.
        const code = html.slice(from, to).replace(/[^\0-\xff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
        if (open < 0 || /<!--|<\/script/i.test(code)) throw new Error('This code cannot be cut into script tags');
        let pieces = '';
        for (let i = 0, at = 0; i < PIECES; i++) {
          const end = i === PIECES - 1 ? code.length : Math.round((code.length * (i + 1)) / PIECES);
          pieces += `<script type="text/plain" data-game>${code.slice(at, end)}</script><script>ftl.load(${((0.7 * (i + 1)) / PIECES).toFixed(3)})</script>\n`;
          at = end;
        }
        const start = `<script>(() => { const all = [...document.querySelectorAll('[data-game]')], s = document.createElement('script'); s.type = 'module'; s.textContent = all.map((p) => p.textContent).join(''); all.forEach((p) => p.remove()); document.body.append(s); })()</script>\n`;
        page.source = (html.slice(0, open) + html.slice(to + '</script>'.length)).replace('</body>', () => `${pieces}${start}</body>`);
      },
    },
  };
}

// The build is one HTML file and the voices beside it. With `--mode single` they are inside too, and that one file opens anywhere.
export default defineConfig(({ mode }) => ({
  plugins: [react(), earlyScreen(), voices(mode === 'single'), shaders(mode === 'single'), stamp(mode === 'single'), viteSingleFile(), gameInPieces()],
  build: { assetsInlineLimit: 10_000_000 },
  assetsInclude: ['**/*.bin'], // the people, sculpted by tools/people
  // Some tests play a hundred whole strikes, which takes GitHub's machine more than the usual 5 seconds.
  test: { testTimeout: 30_000 },
}));
