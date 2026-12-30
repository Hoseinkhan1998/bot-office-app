import { defineConfig } from 'vite';

/** The command-line tools are plain Node files made from the same engine as the app. */
export default defineConfig({ build: { ssr: true, outDir: 'out/cli', target: 'node22', rolldownOptions: { input: ['src/cli/team.ts', 'src/cli/check.ts', 'src/cli/versions.ts', 'src/cli/codex-first.ts'], output: { entryFileNames: '[name].mjs' } } } });
