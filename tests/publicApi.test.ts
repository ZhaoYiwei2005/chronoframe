import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as sync from '../src/sync/index';
import type { SyncDebugState } from '../src/sync/debug';

describe('public sync entrypoint and debug formatting', () => {
  test('imports all public runtime functions without accessing browser globals', () => {
    assert.equal(typeof globalThis.window, 'undefined');
    assert.equal(typeof globalThis.document, 'undefined');
    for (const name of [
      'getSyncTimestamp', 'buildWindowUrl', 'launchWindow', 'launchAllWindows', 'getMyWindowBounds',
      'getViewportCalibration', 'setViewportCalibration', 'SyncChannel', 'getOverlapRect',
      'isPointInWindow', 'resolveTimelineAt', 'codesToInputState', 'mergeInputStates',
      'isInputStateEqual', 'createKeyboardTracker', 'startSync', 'hasBoundsChanged', 'formatSyncDebugState',
    ] as const) assert.equal(typeof sync[name], 'function', name);
    assert.deepEqual(sync.EMPTY_INPUT, { left: false, right: false, jump: false, restart: false });
  });

  function debugState(lastSnapshotAt: number | null): SyncDebugState {
    const myBounds = { mode: 'past' as const, viewportX: 123, viewportY: 456, width: 340, height: 340, focusedAt: 789, aliveAt: 900 };
    return {
      mode: 'past', myBounds,
      windows: { past: { ...myBounds }, present: { ...myBounds, mode: 'present', viewportX: 0 } },
      missingModes: ['future'],
      input: { left: true, right: false, jump: true, restart: false },
      lastSnapshotAt,
    };
  }

  test('debug text exposes useful window, focus, peer, input, and snapshot data without mutation', () => {
    const state = debugState(9876);
    const before = structuredClone(state);
    const output = sync.formatSyncDebugState(state);
    assert.equal(typeof output, 'string');
    for (const pattern of [/past/i, /present/i, /future/i, /123/, /456/, /789/, /left/i, /jump/i, /9876/]) {
      assert.match(output, pattern);
    }
    assert.deepEqual(state, before);
  });

  test('waiting for the first snapshot yields distinct readable debug text', () => {
    const pending = sync.formatSyncDebugState(debugState(null));
    const received = sync.formatSyncDebugState(debugState(9876));
    assert.notEqual(pending, received);
    assert.doesNotMatch(pending, /undefined|NaN/);
    assert.match(pending, /snapshot/i);
  });
});
