// Rebuilds the GLB files from the Blender scripts. Override the Blender path with BLENDER.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const blender = process.env.BLENDER ?? 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe';
if (!existsSync(blender)) {
  console.error(`Blender not found at ${blender}. Set the BLENDER environment variable.`);
  process.exit(1);
}

const out = join('src', 'renderer', 'public', 'models');
rmSync(out, { recursive: true, force: true });

const result = spawnSync(
  blender,
  ['--background', '--factory-startup', '--python-exit-code', '1', '--python', join('assets', 'blender', 'build.py')],
  { stdio: 'inherit' },
);
if (result.status !== 0) process.exit(result.status ?? 1);

for (const file of readdirSync(out)) {
  console.log(`${file}  ${(statSync(join(out, file)).size / 1024).toFixed(0)} KB`);
}
