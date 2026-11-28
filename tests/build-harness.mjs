// The placeholder app does not import sync yet; build its actual browser consumer too.
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = await mkdtemp(path.join(tmpdir(), 'chronoframe-browser-build-'));
try {
  await build({
    root,
    build: {
      outDir: output,
      emptyOutDir: true,
      rollupOptions: { input: path.join(root, 'tests/browser/sync-harness.html') },
    },
  });
  const assets = await readdir(path.join(output, 'assets'));
  const workerFiles = assets.filter(name => /^heartbeat\.worker-.*\.js$/.test(name));
  assert.equal(workerFiles.length, 1, 'the production harness must ship the heartbeat worker');
  const workerSource = await readFile(path.join(output, 'assets', workerFiles[0]), 'utf8');
  assert.match(workerSource, /BroadcastChannel/);
  assert.match(workerSource, /chronoframe-sync-v1/);
  const pageScripts = assets.filter(name => name.endsWith('.js') && !workerFiles.includes(name));
  const pageSources = await Promise.all(pageScripts.map(name => readFile(path.join(output, 'assets', name), 'utf8')));
  assert.ok(pageSources.some(source => source.includes(workerFiles[0])), 'the page must reference the emitted worker asset');
  console.log('Production harness and referenced heartbeat worker asset verified.');
} finally {
  await rm(output, { recursive: true, force: true });
}
