import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialSnapshot, createPhysicsState, stepPhysics } from '../src/engine/physics';
import { level1 } from '../src/levels/level1';
import type { InputState } from '../src/shared/protocol';
import { startSync } from '../src/sync/runtime';
import { FIXED_STEP_SECONDS, startViewportLoop } from '../src/sync/viewportLoop';
import { RuntimeBrowser, TestTransport } from './helpers/runtimeBrowser';

function startEngineViewport() {
  const browser = new RuntimeBrowser();
  browser.install();
  const transport = new TestTransport();
  const sync = startSync('present', {
    createTransport: () => transport,
    createHeartbeat: options => browser.createHeartbeat(transport, options),
  });
  const bounds = sync.getMyBounds();
  const anchor = { x: bounds.viewportX, y: bounds.viewportY };
  const physics = createPhysicsState();
  let snapshot = createInitialSnapshot(level1, anchor);
  const inputs: InputState[] = [];
  let renders = 0;
  const loop = startViewportLoop({
    mode: 'present', sync, getSnapshot: () => snapshot,
    step(input, windows, dt) {
      assert.equal(dt, FIXED_STEP_SECONDS);
      inputs.push({ ...input });
      snapshot = stepPhysics(snapshot, level1, input, windows, dt, physics);
    },
    render() { renders++; },
  });
  return {
    browser, transport, inputs, anchor,
    get snapshot() { return snapshot; },
    get renders() { return renders; },
    dispose() {
      try { loop.dispose(); sync.dispose(); }
      finally { browser.restore(); }
    },
  };
}

test('P1 fixed steps advance the real P2 engine and publish its snapshots at 120 Hz rendering', () => {
  const fixture = startEngineViewport();
  try {
    fixture.browser.frameAt(0);
    fixture.browser.key('keydown', 'KeyD');
    for (let frame = 1; frame <= 12; frame++) fixture.browser.frameAt(frame * 1000 / 120);

    assert.equal(fixture.inputs.length, 6);
    assert.equal(fixture.renders, 13);
    assert.ok(fixture.inputs.every(input => input.right && !input.left));
    assert.ok(Math.abs(fixture.snapshot.worldTime - 0.1) < 1e-12);
    assert.ok(fixture.snapshot.echo.x > level1.spawn.x, 'real physics consumes the synced movement input');
    assert.deepEqual(fixture.snapshot.worldAnchor, fixture.anchor);
    assert.equal(fixture.snapshot.levelId, level1.id);

    const published = fixture.transport.ofType('WORLD_SNAPSHOT');
    assert.equal(published.length, 7, 'initial state plus one publication per physics update');
    published.forEach((message, index) => {
      assert.ok(Math.abs(message.payload.worldTime - index * FIXED_STEP_SECONDS) < 1e-12);
    });
    assert.deepEqual(published.at(-1)?.payload, fixture.snapshot);
    assert.equal(published[0].payload.echo.x, level1.spawn.x, 'later physics does not mutate the initial publication');
  } finally { fixture.dispose(); }
});

test('raw held restart input resets the real P2 engine once until it is released and pressed again', () => {
  const fixture = startEngineViewport();
  const frameAtStep = (step: number) => fixture.browser.frameAt(step * 1000 / 60);
  try {
    frameAtStep(0);
    fixture.browser.key('keydown', 'KeyD');
    for (let step = 1; step <= 6; step++) frameAtStep(step);
    assert.ok(fixture.snapshot.echo.x > level1.spawn.x);

    fixture.browser.key('keyup', 'KeyD');
    fixture.browser.key('keydown', 'KeyR');
    frameAtStep(7);
    assert.equal(fixture.snapshot.worldTime, 0);
    assert.equal(fixture.snapshot.echo.x, level1.spawn.x);
    for (let step = 8; step <= 11; step++) {
      frameAtStep(step);
      assert.ok(Math.abs(fixture.snapshot.worldTime - (step - 7) * FIXED_STEP_SECONDS) < 1e-12,
        'holding restart must allow subsequent fixed steps to advance');
    }
    assert.ok(fixture.inputs.slice(6).every(input => input.restart), 'P1 passes held state without a second edge filter');

    fixture.browser.key('keyup', 'KeyR');
    frameAtStep(12);
    assert.equal(fixture.inputs.at(-1)?.restart, false);
    fixture.browser.key('keydown', 'KeyR');
    frameAtStep(13);
    assert.equal(fixture.snapshot.worldTime, 0, 'a later rising edge starts a new reset');
    assert.deepEqual(fixture.transport.ofType('WORLD_SNAPSHOT').at(-1)?.payload, fixture.snapshot);
  } finally { fixture.dispose(); }
});
