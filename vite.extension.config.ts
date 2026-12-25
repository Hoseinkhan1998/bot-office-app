import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { shipped } from './scripts/shipped.mjs';

/** The extension for Chrome: plain files without any package, copied beside the app. */
export default defineConfig({
  root: 'extension', base: './',
  plugins: [shipped('extension'), { name: 'extension-files', closeBundle() { cpSync('extension/icons', 'out/extension/icons', { recursive: true });
    // the version is that of the app, so that each notices when the other is older
    const read = (file: string): Record<string, unknown> => JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    writeFileSync('out/extension/manifest.json', `${JSON.stringify({ ...read('extension/manifest.json'), version: read('package.json')['version'] }, null, 2)}\n`);
  } }],
  build: { outDir: '../out/extension', emptyOutDir: true, target: 'chrome125', modulePreload: false, rolldownOptions: { input: { popup: 'extension/popup.html', background: 'extension/background.ts' }, output: { entryFileNames: '[name].js', chunkFileNames: '[name].js', assetFileNames: '[name][extname]' } } },
});
