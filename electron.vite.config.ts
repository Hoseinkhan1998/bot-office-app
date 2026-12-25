import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { shipped } from './scripts/shipped.mjs';

export default defineConfig({
  main: {
    plugins: [shipped('main')],
    // null in every build that is not made for checks: see src/main/check-build.ts
    define: { __CHECK_KEY__: JSON.stringify(process.env.BOT_OFFICE_CHECK_BUILD === '1' ? process.env.BOT_OFFICE_CHECK_KEY ?? '' : null) },
    // no package goes along beside the app, so these are bundled too
    build: { externalizeDeps: { exclude: ['electron-updater', 'tldts'] } },
  },
  preload: { plugins: [shipped('preload')] },
  renderer: {
    plugins: [react(), shipped('renderer')],
    build: { chunkSizeWarningLimit: 2000 },
  },
});
