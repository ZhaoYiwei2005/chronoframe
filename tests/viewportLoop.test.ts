import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RuntimeBrowser, TestTransport } from './helpers/runtimeBrowser';
import { startSync } from '../src/sync/runtime';
import { startViewportLoop } from '../src/sync/viewportLoop';
import type { WorldSnapshot } from '../src/shared/protocol';

for (const mode of ['present', 'past', 'future'] as const) {
  test(`${mode} loop owns the correct physics and snapshot responsibilities`, () => {
    const browser = new RuntimeBrowser(); browser.install();
    const transport = new TestTransport();
    const sync = startSync(mode, { createTransport: () => transport });
    let snapshot: WorldSnapshot | null = null;
    let steps = 0; let renders = 0;
    const loop = startViewportLoop({ mode, sync, getSnapshot: () => snapshot,
      step: (_input, _windows, dt) => { assert.equal(dt, 1 / 60); steps++; },
      render: () => { renders++; },
    });
    try {
      browser.frameAt(0); assert.equal(renders, 0);
      snapshot = { levelId: 'test', worldTime: 0, echo: { x: 0, y: 0, vx: 0, vy: 0, facing: 1, grounded: true, dead: false }, eventLog: [], activeTutorialId: null, levelCleared: false, worldAnchor: { x: 0, y: 0 } };
      browser.frameAt(10); browser.frameAt(20); browser.frameAt(30); browser.frameAt(60);
      assert.equal(steps, mode === 'present' ? 3 : 0);
      assert.equal(renders, 4);
      assert.equal(transport.ofType('WORLD_SNAPSHOT').length, mode === 'present' ? 4 : 0);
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

test('PRESENT requires an engine callback without starting any scheduling', () => {
  assert.throws(() => startViewportLoop({ mode: 'present' } as never), /physics step/);
});
