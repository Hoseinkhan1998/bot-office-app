// Random half hours of office life, looked at body by body, split over a few processes.
// node scripts/motion-check.mjs [how many = 100] [first seed = 1] [out file]
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { createInterface } from 'node:readline';

const count = Number(process.argv[2] ?? 100);
const first = Number(process.argv[3] ?? 1);
const file = process.argv[4];
const built = spawnSync('npx vite build --config vite.motion.config.ts --logLevel error', { stdio: 'inherit', shell: true });
if (built.status !== 0) process.exit(1);

const seeds = Array.from({ length: count }, (_, i) => first + i);
const workers = Math.min(count, Math.max(1, Math.floor(availableParallelism() * 0.6)));
const results = [];
const started = Date.now();
// the first builds the solids, the others read them
await Promise.all(Array.from({ length: workers }, async (_, w) => {
  if (w) await new Promise((done) => setTimeout(done, 200));
  while (seeds.length) {
    const mine = seeds.splice(0, Math.max(1, Math.ceil(seeds.length / workers / 2)));
    const child = spawn(process.execPath, ['out/motion/run.mjs', 'seeds', ...mine], { stdio: ['ignore', 'pipe', 'inherit'] });
    for await (const line of createInterface({ input: child.stdout })) {
      results.push(JSON.parse(line));
      // on its own channel, so that what is found stays easy to read
      if (results.length % 10 === 0) console.error(`${results.length} of ${count}, ${results.reduce((sum, one) => sum + one.faults.length, 0)} faults, ${((Date.now() - started) / 60_000).toFixed(1)} min`);
    }
    if (child.exitCode) process.exitCode = 1;
  }
}));

const kinds = new Map();
const faults = results.flatMap((r) => r.faults.map((f) => ({ ...f, seed: r.seed })));
for (const f of faults) {
  const tidy = (t) => t.replace(/ [LR]$/, '').replace(/^.*'s /, 'another ').replace(/^chair .*/, 'chair');
  const key = `${tidy(f.part)} × ${tidy(f.other)}`;
  const kind = kinds.get(key) ?? { n: 0, worst: f };
  kind.n++;
  if (f.depth > kind.worst.depth) kind.worst = f;
  kinds.set(key, kind);
}
const lines = [...kinds].sort((a, b) => b[1].n - a[1].n).map(([key, { n, worst: w }]) =>
  `${String(n).padStart(6)}  ${key}  — worst ${(w.depth * 100).toFixed(1)} cm: ${w.who} ${w.scene} at ${w.at.map((v) => v.toFixed(2)).join(',')}, seed ${w.seed}, t=${w.from.toFixed(2)}`);
const between = faults.filter((f) => f.other.includes("'s ")).length;
const stuck = results.flatMap((r) => r.stuck);
const scenes = {};
const worst = results.reduce((a, b) => (b.slowest > a.slowest ? b : a));
for (const r of results) for (const [k, n] of Object.entries(r.scenes)) scenes[k] = (scenes[k] ?? 0) + n;
const text = [
  `${results.length} half hours: ${faults.length} faults (${between} between two robots), ${stuck.length} stuck, longest way back to work ${worst.slowest.toFixed(1)} s (${worst.slowestAt})`,
  `scenes: ${Object.entries(scenes).map(([k, n]) => `${k} ${n}`).join(', ')}`,
  ...lines,
  ...stuck,
].join('\n');
console.log(text);
console.log(`took ${((Date.now() - started) / 1000).toFixed(0)} s on ${workers} processes`);
if (file) writeFileSync(file, `${text}\n`);
if (results.length !== count || faults.length || stuck.length) process.exitCode = 1;
