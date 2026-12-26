import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The build is one HTML file with everything inside, so it opens anywhere.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { assetsInlineLimit: 10_000_000 },
  // Some tests play a hundred whole strikes, which takes GitHub's machine more than the usual 5 seconds.
  test: { testTimeout: 30_000 },
});
