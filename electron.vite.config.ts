import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { shipped } from './scripts/shipped.mjs';

export default defineConfig({
  main: { plugins: [shipped('main')] },
  preload: { plugins: [shipped('preload')] },
  renderer: {
    plugins: [react(), shipped('renderer')],
    build: { chunkSizeWarningLimit: 2000 },
  },
});
