import { defineConfig } from 'vite';

/** The long check of bodies as a plain Node file. It stays next to its sources so that it finds the room. */
export default defineConfig({ publicDir: false, build: { ssr: true, outDir: 'out/motion', target: 'node22', rolldownOptions: { input: ['tests/bodies/run.ts'], output: { entryFileNames: '[name].mjs' } } } });
