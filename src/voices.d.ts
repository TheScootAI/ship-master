/** What vite.config.ts knows about the recordings in src/voices: where each is, and how many bytes it has. */
declare module 'virtual:voices' {
  const list: Record<string, [url: string, bytes: number]>;
  export default list;
}
