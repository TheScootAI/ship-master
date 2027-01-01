/** What vite.config.ts knows about the shaders in src/shaders: where each place has its file. Empty when the page may not fetch anything. */
declare module 'virtual:shaders' {
  const places: Record<string, string>;
  export default places;
}
