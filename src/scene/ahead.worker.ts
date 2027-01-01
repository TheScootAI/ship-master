// Prepares shaders in the background, on a graphics device of its own. The phone keeps what it has prepared, so the game finds it ready (see ahead.ts).
interface Stage { module: number; [more: string]: unknown }
interface Pack { texts: string[]; layouts: GPUBindGroupLayoutEntry[][]; pipes: ({ layout: number[] | null; vertex: Stage; fragment?: Stage } & Record<string, unknown>)[] }
export type Order = { go: boolean } | { line: [place: string, url: string][] } | { rush: string };
export type News = { place: string; made: string[]; ms: number } | { failed: string; place: string } | { busy: boolean };

const tell = (news: News) => postMessage(news);
/** So many at once: more than one goes twice as fast, and a few are soon done when a mini-game begins. In a rush the player only looks at the loading animation. */
const ABREAST = 4, RUSH = 12;
let line: [string, string][] = [], go = false, rush = '', now = '', running = false;

/** The same text always gives the same short name. */
function short(text: string): string { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return `${text.length}.${h >>> 0}`; }
/** Whether to go on, or to make room for the one that somebody is waiting for. */
const may = () => go || !!rush;
let wake = () => {};
const allowed = async () => { while (!may()) { tell({ busy: false }); await new Promise<void>((on) => { wake = on; }); if (may()) tell({ busy: true }); } };

async function prepare(place: string, url: string): Promise<void> {
  const from = performance.now(), answer = await fetch(url);
  if (!answer.ok || !answer.body) throw new Error(`no file (${answer.status})`);
  const pack = JSON.parse(await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).text()) as Pack;
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no chip');
  const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features] as GPUFeatureName[] });
  try {
    const layouts = pack.layouts.map((entries) => device.createBindGroupLayout({ entries })), modules = new Map<number, GPUShaderModule>();
    const module = (i: number) => { let m = modules.get(i); if (!m) modules.set(i, m = device.createShaderModule({ code: pack.texts[i] })); return m; };
    let wrong = 0;
    for (let i = 0; i < pack.pipes.length;) {
      await allowed();
      if (rush && rush !== place) throw new Error('later'); // somebody is waiting for another one
      const some = pack.pipes.slice(i, i += rush === place ? RUSH : ABREAST);
      await Promise.all(some.map(async (p) => {
        try {
          await device.createRenderPipelineAsync({
            ...p, layout: p.layout ? device.createPipelineLayout({ bindGroupLayouts: p.layout.map((l) => layouts[l]) }) : 'auto',
            vertex: { ...p.vertex, module: module(p.vertex.module) }, fragment: p.fragment && { ...p.fragment, module: module(p.fragment.module) },
          } as GPURenderPipelineDescriptor);
        } catch { wrong++; }
      }));
    }
    if (wrong > pack.pipes.length / 4) throw new Error(`${wrong} of ${pack.pipes.length} went wrong`);
    tell({ place, made: pack.texts.map(short), ms: performance.now() - from });
  } finally { device.destroy(); }
}

async function work(): Promise<void> {
  if (running) return;
  running = true;
  for (;;) {
    const at = rush ? line.findIndex(([p]) => p === rush) : go ? 0 : -1, next = line[at];
    if (!next) break;
    line.splice(at, 1); now = next[0]; tell({ busy: true });
    try { await prepare(...next); } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      if (why === 'later') { if (!line.some(([p]) => p === next[0])) line.push(next); } else tell({ failed: why, place: next[0] });
    }
    now = ''; if (rush === next[0]) rush = '';
  }
  running = false; tell({ busy: false });
}
onmessage = ({ data }: MessageEvent<Order>) => {
  if ('go' in data) go = data.go;
  else if ('rush' in data) rush = data.rush;
  else line = data.line.filter(([p]) => p !== now);
  wake(); void work();
};
