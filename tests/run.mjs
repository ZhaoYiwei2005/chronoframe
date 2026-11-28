// Run all sync tests, or selected files: node tests/run.mjs windowManager
// Reuse Vite's installed esbuild dependency; leave all generated files in /tmp.
import { build } from 'esbuild';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const testsDirectory = fileURLToPath(new URL('.', import.meta.url));
const requested = process.argv.slice(2);
const available = (await readdir(testsDirectory)).filter((name) => name.endsWith('.test.ts')).sort();
const selected = requested.length === 0 ? available : requested.map((argument) => {
  const name = path.basename(argument);
  const candidate = name.endsWith('.test.ts') ? name : `${name}.test.ts`;
  if (!available.includes(candidate)) throw new Error(`Unknown test file: ${argument}`);
  return candidate;
});
if (selected.length === 0) throw new Error('No .test.ts files found.');

const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'chronoframe-tests-'));
try {
  const bundledFiles = await Promise.all([...new Set(selected)].map(async (name) => {
    const outfile = path.join(temporaryDirectory, name.replace(/\.ts$/, '.mjs'));
    await build({
      entryPoints: [path.join(testsDirectory, name)],
      outfile,
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node22',
      sourcemap: 'inline',
      logLevel: 'warning',
    });
    return outfile;
  }));
  const result = spawnSync(process.execPath, ['--test', ...bundledFiles], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
