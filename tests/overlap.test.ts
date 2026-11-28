import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { getOverlapRect, isPointInWindow, resolveTimelineAt } from '../src/sync/overlap';
import type { TimelineMode } from '../src/shared/types';
import type { WindowBounds } from '../src/shared/protocol';

function bounds(mode: TimelineMode, x = 10, y = 20, width = 30, height = 40, focusedAt = 100): WindowBounds {
  return { mode, viewportX: x, viewportY: y, width, height, focusedAt, aliveAt: 200 };
}

describe('pure desktop overlap', () => {
  test('returns the intersection of partially overlapping windows in desktop coordinates', () => {
    const a = bounds('present', -50, 20, 100, 100);
    const b = bounds('past', 0, 60, 100, 100);
    assert.deepEqual(getOverlapRect(a, b), { x: 0, y: 60, w: 50, h: 60 });
    assert.deepEqual(getOverlapRect(b, a), getOverlapRect(a, b));
  });

  test('returns the smaller rectangle for complete containment and preserves inputs', () => {
    const outer = Object.freeze(bounds('present', 0, 0, 100, 100));
    const inner = Object.freeze(bounds('future', 10, 20, 30, 40));
    assert.deepEqual(getOverlapRect(outer, inner), { x: 10, y: 20, w: 30, h: 40 });
    assert.deepEqual(getOverlapRect(inner, outer), { x: 10, y: 20, w: 30, h: 40 });
  });

  test('returns null for disjoint rectangles, touching edges, touching corners, or zero area', () => {
    const base = bounds('present', 0, 0, 100, 100);
    for (const other of [
      bounds('past', 101, 0, 20, 20),
      bounds('past', 100, 0, 20, 20),
      bounds('past', 0, 100, 20, 20),
      bounds('past', 100, 100, 20, 20),
      bounds('past', 20, 20, 0, 20),
      bounds('past', 20, 20, 20, 0),
    ]) assert.equal(getOverlapRect(base, other), null);
  });

  test('contains left and top edges and excludes right and bottom edges', () => {
    const window = bounds('present');
    assert.equal(isPointInWindow(10, 30, window), true, 'left edge');
    assert.equal(isPointInWindow(20, 20, window), true, 'top edge');
    assert.equal(isPointInWindow(40, 30, window), false, 'right edge');
    assert.equal(isPointInWindow(20, 60, window), false, 'bottom edge');
    assert.equal(isPointInWindow(10, 20, window), true, 'top-left corner');
    assert.equal(isPointInWindow(40, 20, window), false, 'top-right corner');
    assert.equal(isPointInWindow(10, 60, window), false, 'bottom-left corner');
    assert.equal(isPointInWindow(40, 60, window), false, 'bottom-right corner');
    assert.equal(isPointInWindow(9.999, 30, window), false);
    assert.equal(isPointInWindow(20, 19.999, window), false);
    assert.equal(isPointInWindow(39.999, 59.999, window), true);
  });

  test('a shared edge belongs only to the window beginning at that edge', () => {
    const present = bounds('present', 0, 0, 100, 100, 500);
    const past = bounds('past', 100, 0, 100, 100, 100);
    assert.equal(resolveTimelineAt(100, 20, { present, past }), 'past');
    assert.equal(resolveTimelineAt(99.999, 20, { present, past }), 'present');
  });

  test('the covering window with the latest focus wins even when it is PRESENT', () => {
    const windows = {
      present: bounds('present', 0, 0, 100, 100, 300),
      past: bounds('past', 0, 0, 100, 100, 200),
      future: bounds('future', 0, 0, 100, 100, 100),
    };
    assert.equal(resolveTimelineAt(10, 10, windows), 'present');
    windows.past.focusedAt = 400;
    assert.equal(resolveTimelineAt(10, 10, windows), 'past');
    windows.future.focusedAt = 500;
    assert.equal(resolveTimelineAt(10, 10, windows), 'future');
  });

  test('ignores a newer focused window that does not cover the queried point', () => {
    assert.equal(resolveTimelineAt(20, 30, {
      past: bounds('past', 10, 20, 30, 40, 100),
      future: bounds('future', 1000, 1000, 100, 100, 9999),
    }), 'past');
  });

  test('focus ties resolve future > past > present regardless of property insertion order', () => {
    const orders: TimelineMode[][] = [
      ['present', 'past', 'future'], ['present', 'future', 'past'],
      ['past', 'present', 'future'], ['past', 'future', 'present'],
      ['future', 'present', 'past'], ['future', 'past', 'present'],
    ];
    for (const order of orders) {
      const windows: Partial<Record<TimelineMode, WindowBounds>> = {};
      for (const mode of order) windows[mode] = bounds(mode, 0, 0, 100, 100, 0);
      assert.equal(resolveTimelineAt(10, 10, windows), 'future');
      delete windows.future;
      assert.equal(resolveTimelineAt(10, 10, windows), 'past');
      delete windows.past;
      assert.equal(resolveTimelineAt(10, 10, windows), 'present');
    }
  });

  test('defaults to PRESENT when no window covers the point, including an empty collection', () => {
    assert.equal(resolveTimelineAt(20, 30, {}), 'present');
    assert.equal(resolveTimelineAt(500, 500, { past: bounds('past'), future: undefined }), 'present');
  });

  test('geometry does not expire peers based on their heartbeat; runtime owns liveness', () => {
    const old = bounds('past');
    old.aliveAt = -100000;
    assert.equal(resolveTimelineAt(20, 30, { past: old }), 'past');
  });
});
