import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { buildWindowUrl, launchAllWindows, launchWindow } from '../src/sync/windowManager';
import type { TimelineMode } from '../src/shared/types';

type MockHandle = { closed: boolean; focusCalls: number; focus(): void };
type OpenCall = { url: string; name: string; features: string };
type ScreenBounds = { availLeft?: number; availTop?: number; availWidth: number; availHeight: number };
const modes: TimelineMode[] = ['present', 'past', 'future'];

describe('window launching', { concurrency: false }, () => {
  let originalWindow: PropertyDescriptor | undefined;
  let originalScreen: PropertyDescriptor | undefined;
  let calls: OpenCall[];
  let handles: MockHandle[];
  let blocked: Set<TimelineMode>;
  let thrown: Set<TimelineMode>;
  let screenBounds: ScreenBounds;

  beforeEach(() => {
    originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    originalScreen = Object.getOwnPropertyDescriptor(globalThis, 'screen');
    calls = [];
    handles = [];
    blocked = new Set();
    thrown = new Set();
    screenBounds = { availLeft: 0, availTop: 24, availWidth: 1920, availHeight: 1056 };
    const mockWindow = {
      location: new URL('https://game.example.test/nested/chronoframe/?old=1#hub'),
      screen: screenBounds,
      open(url: string, name: string, features: string) {
        calls.push({ url, name, features });
        const mode = new URL(url).searchParams.get('mode') as TimelineMode;
        if (thrown.has(mode)) throw new Error('Popup unavailable');
        if (blocked.has(mode)) return null;
        const handle: MockHandle = {
          closed: false,
          focusCalls: 0,
          focus() { this.focusCalls += 1; },
        };
        handles.push(handle);
        return handle;
      },
    };
    Object.defineProperty(globalThis, 'window', { value: mockWindow, writable: true, configurable: true });
    Object.defineProperty(globalThis, 'screen', { value: screenBounds, writable: true, configurable: true });
  });

  afterEach(() => {
    // Expire genuine module references without adding a test-only product API.
    for (const handle of handles) handle.closed = true;
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (originalScreen) Object.defineProperty(globalThis, 'screen', originalScreen);
    else Reflect.deleteProperty(globalThis, 'screen');
  });

  function geometry(call: OpenCall) {
    const values = Object.fromEntries(call.features.split(',').map((item) => item.split('=')));
    return Object.fromEntries(['width', 'height', 'left', 'top'].map((key) => [key, Number(values[key])])) as
      Record<'width' | 'height' | 'left' | 'top', number>;
  }

  function assertContained(call: OpenCall) {
    const box = geometry(call);
    const left = screenBounds.availLeft ?? 0;
    const top = screenBounds.availTop ?? 0;
    for (const value of Object.values(box)) assert.ok(Number.isFinite(value));
    assert.ok(box.width > 0 && box.height > 0);
    assert.ok(box.left >= left);
    assert.ok(box.top >= top);
    assert.ok(box.left + box.width <= left + screenBounds.availWidth);
    assert.ok(box.top + box.height <= top + screenBounds.availHeight);
  }

  test('URLs retain origin and nested pathname and encode a level ID without injecting parameters', () => {
    const levelId = 'level 1/\u4e2d\u6587&mode=future?x=1+#';
    const url = new URL(buildWindowUrl('past', levelId));
    assert.equal(url.origin, 'https://game.example.test');
    assert.equal(url.pathname, '/nested/chronoframe/');
    assert.equal(url.searchParams.get('mode'), 'past');
    assert.equal(url.searchParams.get('levelId'), levelId);
    assert.equal(url.searchParams.getAll('mode').length, 1);
    assert.equal(url.hash, '');
    assert.equal(new URL(buildWindowUrl('future')).searchParams.has('levelId'), false);
  });

  test('opens PRESENT first, then PAST and FUTURE with stable names and expected normal-screen sizes', () => {
    assert.deepEqual(launchAllWindows('level-1'), { opened: modes, blocked: [] });
    assert.deepEqual(calls.map((call) => new URL(call.url).searchParams.get('mode')), modes);
    assert.deepEqual(calls.map((call) => call.name), modes.map((mode) => `chronoframe-${mode}`));
    assert.deepEqual(calls.map((call) => {
      assert.equal(new URL(call.url).searchParams.get('levelId'), 'level-1');
      assert.match(call.features, /(?:^|,)popup=(?:yes|1)(?:,|$)/);
      assertContained(call);
      const { width, height } = geometry(call);
      return [width, height];
    }), [[720, 480], [340, 340], [340, 380]]);
    assert.ok(geometry(calls[1]).left < geometry(calls[0]).left);
    assert.ok(geometry(calls[2]).left > geometry(calls[0]).left);
  });

  test('reports partial blocking and still attempts all three windows', () => {
    blocked.add('past');
    blocked.add('future');
    assert.deepEqual(launchAllWindows('level-1'), { opened: ['present'], blocked: ['past', 'future'] });
    assert.equal(calls.length, 3);
  });

  test('reports all blocked windows', () => {
    modes.forEach((mode) => blocked.add(mode));
    assert.deepEqual(launchAllWindows('level-1'), { opened: [], blocked: modes });
    assert.equal(calls.length, 3);
  });

  test('repeating launch focuses open references without navigation or level reset', () => {
    launchAllWindows('level-1');
    assert.deepEqual(launchAllWindows('level-2'), { opened: modes, blocked: [] });
    assert.equal(calls.length, 3);
    assert.deepEqual(handles.map((handle) => handle.focusCalls), [1, 1, 1]);
    assert.ok(calls.every((call) => new URL(call.url).searchParams.get('levelId') === 'level-1'));
  });

  test('a focus error still reuses the running window without navigating it', () => {
    launchWindow('present', 'level-1');
    handles[0].focus = () => { throw new Error('Focus denied'); };
    assert.equal(launchWindow('present', 'level-2'), true);
    assert.equal(calls.length, 1);
  });

  test('forceReload deliberately navigates an existing named window despite activeModes', () => {
    launchWindow('past', 'level-1');
    assert.equal(launchWindow('past', 'level-2', { forceReload: true, activeModes: ['past'] }), true);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].name, calls[1].name);
    assert.equal(new URL(calls[1].url).searchParams.get('levelId'), 'level-2');
    assert.equal(handles[0].focusCalls, 0);
  });

  test('reopens a closed reference without disturbing other modes', () => {
    launchAllWindows('level-1');
    handles[1].closed = true;
    assert.equal(launchWindow('past', 'level-1'), true);
    assert.equal(calls.length, 4);
    assert.equal(calls[3].name, 'chronoframe-past');
    assert.equal(handles[0].focusCalls, 0);
    assert.equal(handles[2].focusCalls, 0);
  });

  test('activeModes prevents navigation when the current context has no local handle', () => {
    assert.equal(launchWindow('present', 'level-1', { activeModes: ['present'] }), true);
    assert.equal(calls.length, 0);
    assert.equal(launchWindow('past', 'level-1', { activeModes: ['present'] }), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, 'chronoframe-past');
  });

  test('launchAllWindows accepts a one-shot activeModes generator without consuming it per mode', () => {
    function* onlineModes(): Generator<TimelineMode> { yield 'future'; yield 'past'; yield 'present'; }
    assert.deepEqual(launchAllWindows('level-1', { activeModes: onlineModes() }), { opened: modes, blocked: [] });
    assert.equal(calls.length, 0);
  });

  test('an exception from one window open is reported as blocked while the other modes still open', () => {
    thrown.add('past');
    assert.deepEqual(launchAllWindows('level-1'), { opened: ['present', 'future'], blocked: ['past'] });
    assert.equal(calls.length, 3);
  });

  test('clamps all requested rectangles onto a screen with a negative desktop origin', () => {
    Object.assign(screenBounds, { availLeft: -1920, availTop: -1080, availWidth: 1280, availHeight: 800 });
    launchAllWindows('level-1');
    calls.forEach(assertContained);
    assert.ok(calls.every((call) => geometry(call).left < 0));
  });

  test('shrinks windows on a screen smaller than every target size so the rectangles stay visible', () => {
    Object.assign(screenBounds, { availLeft: -220, availTop: 40, availWidth: 240, availHeight: 180 });
    launchAllWindows('level-1');
    calls.forEach(assertContained);
    assert.deepEqual(calls.map((call) => {
      const { width, height } = geometry(call);
      return [width, height];
    }), [[240, 180], [240, 180], [240, 180]]);
  });

  test('falls back to a zero origin when availLeft and availTop are absent', () => {
    delete screenBounds.availLeft;
    delete screenBounds.availTop;
    Object.assign(screenBounds, { availWidth: 800, availHeight: 600 });
    launchAllWindows('level-1');
    calls.forEach(assertContained);
  });
});
