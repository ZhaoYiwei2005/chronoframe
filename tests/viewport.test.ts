import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { getMyWindowBounds, getViewportCalibration, setViewportCalibration } from '../src/sync/windowManager';

describe('viewport coordinate sampling', { concurrency: false }, () => {
  let originalWindow: PropertyDescriptor | undefined;
  let originalPerformance: PropertyDescriptor | undefined;
  let dimensions: {
    outerWidth: number; innerWidth: number; outerHeight: number; innerHeight: number;
    screenX: number; screenY: number;
  };
  let localTime: number;
  const timeOrigin = 1_700_000_000_000;

  beforeEach(() => {
    originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    originalPerformance = Object.getOwnPropertyDescriptor(globalThis, 'performance');
    dimensions = { outerWidth: 816, innerWidth: 800, outerHeight: 680, innerHeight: 600, screenX: 100, screenY: 200 };
    localTime = 100;
    Object.defineProperty(globalThis, 'window', { value: dimensions, writable: true, configurable: true });
    Object.defineProperty(globalThis, 'performance', {
      value: { timeOrigin, now: () => localTime }, writable: true, configurable: true,
    });
    setViewportCalibration({ offsetX: 0, offsetY: 0 });
  });

  afterEach(() => {
    setViewportCalibration({ offsetX: 0, offsetY: 0 });
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (originalPerformance) Object.defineProperty(globalThis, 'performance', originalPerformance);
    else Reflect.deleteProperty(globalThis, 'performance');
  });

  test('uses half the normal chrome width as border and subtracts it from the title-bar estimate', () => {
    assert.deepEqual(getMyWindowBounds('past', 25), {
      mode: 'past', viewportX: 108, viewportY: 272, width: 800, height: 600, focusedAt: 25, aliveAt: timeOrigin + 100,
    });
  });

  test('accepts both inclusive boundary differences 0 and 32', () => {
    dimensions.outerWidth = 800;
    assert.equal(getMyWindowBounds('present', 0).viewportX, 100);
    assert.equal(getMyWindowBounds('present', 0).viewportY, 280);
    dimensions.outerWidth = 832;
    assert.equal(getMyWindowBounds('present', 0).viewportX, 116);
    assert.equal(getMyWindowBounds('present', 0).viewportY, 264);
  });

  test('falls back to zero border for negative or oversized width differences', () => {
    for (const outerWidth of [780, 832.01, 1200]) {
      dimensions.outerWidth = outerWidth;
      const result = getMyWindowBounds('future', 0);
      assert.equal(result.viewportX, 100, `outerWidth=${outerWidth}`);
      assert.equal(result.viewportY, 280, `outerWidth=${outerWidth}`);
    }
  });

  test('clamps a negative title-bar estimate to zero', () => {
    dimensions.outerHeight = 590;
    assert.equal(getMyWindowBounds('present', 0).viewportY, 200);
  });

  test('applies calibration offsets once without changing CSS viewport dimensions', () => {
    setViewportCalibration({ offsetX: -3.5, offsetY: 6.25 });
    const result = getMyWindowBounds('past', 77);
    assert.equal(result.viewportX, 104.5);
    assert.equal(result.viewportY, 278.25);
    assert.equal(result.width, 800);
    assert.equal(result.height, 600);
    assert.equal(result.focusedAt, 77);
  });

  test('the calibration setter and getter both defend against caller mutation', () => {
    const input = { offsetX: 4, offsetY: -2 };
    setViewportCalibration(input);
    input.offsetX = 999;
    assert.deepEqual(getViewportCalibration(), { offsetX: 4, offsetY: -2 });
    const returned = getViewportCalibration();
    returned.offsetY = 999;
    assert.deepEqual(getViewportCalibration(), { offsetX: 4, offsetY: -2 });
    assert.equal(getMyWindowBounds('present', 0).viewportX, 112);
    assert.equal(getMyWindowBounds('present', 0).viewportY, 270);
  });

  test('heartbeats use normalized cross-window time and bounds polls preserve the captured focus time', () => {
    const capturedFocus = timeOrigin + 50;
    const first = getMyWindowBounds('present', capturedFocus);
    localTime = 600;
    const second = getMyWindowBounds('present', capturedFocus);
    assert.equal(first.aliveAt, timeOrigin + 100);
    assert.equal(second.aliveAt, timeOrigin + 600);
    assert.equal(second.aliveAt - first.aliveAt, 500);
    assert.equal(first.focusedAt, capturedFocus);
    assert.equal(second.focusedAt, capturedFocus);
  });

  test('retains negative desktop coordinates and samples geometry afresh on every call', () => {
    dimensions.screenX = -1000;
    dimensions.screenY = -500;
    const first = getMyWindowBounds('past', 0);
    assert.equal(first.viewportX, -992);
    assert.equal(first.viewportY, -428);
    dimensions.screenX += 100;
    assert.equal(getMyWindowBounds('past', 0).viewportX, -892);
    assert.equal(first.viewportX, -992);
  });
});
