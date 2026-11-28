import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RuntimeBrowser, TestTransport } from './helpers/runtimeBrowser';
import { startSync } from '../src/sync/runtime';
import { startViewportLoop } from '../src/sync/viewportLoop';
import type { WorldSnapshot } from '../src/shared/protocol';

function createSnapshot(): WorldSnapshot {
  return { levelId: 'test', worldTime: 0, echo: { x: 0, y: 0, vx: 0, vy: 0, facing: 1, grounded: true, dead: false }, eventLog: [], activeTutorialId: null, levelCleared: false, worldAnchor: { x: 0, y: 0 } };
}

for (const mode of ['present', 'past', 'future'] as const) {
  test(`${mode} loop owns the correct physics and snapshot responsibilities`, () => {
    const browser = new RuntimeBrowser(); browser.install();
    const transport = new TestTransport();
    const sync = startSync(mode, { createTransport: () => transport, createHeartbeat: config => browser.createHeartbeat(transport, config) });
    let snapshot: WorldSnapshot | null = null;
    let steps = 0; let renders = 0;
    const loop = startViewportLoop({ mode, sync, getSnapshot: () => snapshot,
      step: (_input, _windows, dt) => { assert.equal(dt, 1 / 60); steps++; },
      render: () => { renders++; },
    });
    try {
      browser.frameAt(0); assert.equal(renders, 0);
      snapshot = createSnapshot();
      browser.frameAt(10); browser.frameAt(20); browser.frameAt(30); browser.frameAt(60);
      assert.equal(steps, mode === 'present' ? 3 : 0);
      assert.equal(renders, 4);
      assert.equal(transport.ofType('WORLD_SNAPSHOT').length, mode === 'present' ? 3 : 0);
      browser.document.hidden = true; browser.document.dispatchEvent(new Event('visibilitychange'));
      browser.frameAt(1000);
      browser.document.hidden = false; browser.document.dispatchEvent(new Event('visibilitychange'));
      browser.frameAt(2000);
      assert.equal(steps, mode === 'present' ? 3 : 0);
      browser.frameAt(3000);
      assert.equal(steps, mode === 'present' ? 8 : 0, 'catch-up is capped at five steps');
      loop.dispose(); loop.dispose();
      assert.equal(browser.frames.size, 1, 'sync remains independently owned');
    } finally { loop.dispose(); sync.dispose(); browser.restore(); }
  });
}

test('120 Hz rendering publishes once initially and only after physics advances', () => {
  const browser = new RuntimeBrowser(); browser.install();
  const transport = new TestTransport();
  const sync = startSync('present', { createTransport: () => transport, createHeartbeat: config => browser.createHeartbeat(transport, config) });
  const snapshot = createSnapshot();
  let steps = 0; let renders = 0;
  const loop = startViewportLoop({
    mode: 'present', sync, getSnapshot: () => snapshot,
    step: (_input, _windows, dt) => { steps++; snapshot.worldTime += dt; },
    render: () => { renders++; },
  });
  try {
    for (let frame = 0; frame <= 12; frame++) {
      browser.frameAt(frame * 1000 / 120);
      assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 1 + Math.floor(frame / 2));
    }
    assert.equal(steps, 6);
    assert.equal(renders, 13, 'every visible frame still renders');
    transport.ofType('WORLD_SNAPSHOT').forEach((message, index) => {
      assert.ok(Math.abs(message.payload.worldTime - index / 60) < 1e-12);
    });
  } finally { loop.dispose(); sync.dispose(); browser.restore(); }
});

test('an initially paused PRESENT seeds late-window recovery without repeated frame publications', () => {
  const browser = new RuntimeBrowser(); browser.install();
  const transport = new TestTransport();
  const sync = startSync('present', { createTransport: () => transport, createHeartbeat: config => browser.createHeartbeat(transport, config) });
  let snapshot: WorldSnapshot | null = null;
  let paused = true;
  let steps = 0; let renders = 0;
  const loop = startViewportLoop({
    mode: 'present', sync, getSnapshot: () => snapshot, isPaused: () => paused,
    step: () => { steps++; }, render: () => { renders++; },
  });
  try {
    browser.frameAt(0);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 0);
    snapshot = createSnapshot();
    browser.frameAt(10); browser.frameAt(20); browser.frameAt(30);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 1);
    assert.equal(renders, 3);
    assert.equal(steps, 0);
    transport.receive({ type: 'WINDOW_BOUNDS', payload: { ...sync.getMyBounds(), mode: 'past' } });
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 2, 'sync replays the seeded cache for a new lens');
    assert.deepEqual(transport.ofType('WORLD_SNAPSHOT')[1].payload, snapshot);
    paused = false;
    browser.frameAt(40);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 2);
    browser.frameAt(50);
    assert.equal(steps, 1);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 3);
  } finally { loop.dispose(); sync.dispose(); browser.restore(); }
});

test('PRESENT requires an engine callback without starting any scheduling', () => {
  assert.throws(() => startViewportLoop({ mode: 'present' } as never), /physics step/);
});
