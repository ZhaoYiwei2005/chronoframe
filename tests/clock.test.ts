import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSyncTimestamp } from '../src/sync/clock';

test('different window time origins preserve focus ordering and heartbeat age', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'performance');
  function clock(timeOrigin: number, elapsed: number) {
    Object.defineProperty(globalThis, 'performance', {
      value: { timeOrigin, now: () => elapsed }, writable: true, configurable: true,
    });
    return getSyncTimestamp();
  }
  try {
    const earlierFocus = clock(1_000_000, 5000);
    const laterFocus = clock(1_004_000, 2000);
    assert.ok(2000 < 5000, 'raw window-relative timestamps would produce the wrong ordering');
    assert.ok(laterFocus > earlierFocus);
    const heartbeatFromOldWindow = clock(1_000_000, 6500);
    const readInNewWindow = clock(1_004_000, 3000);
    assert.equal(readInNewWindow - heartbeatFromOldWindow, 500);
  } finally {
    if (original) Object.defineProperty(globalThis, 'performance', original);
    else Reflect.deleteProperty(globalThis, 'performance');
  }
});
