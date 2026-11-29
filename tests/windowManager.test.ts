import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { buildWindowUrl, launchAllWindows, launchWindow } from '../src/sync/windowManager';
import type { TimelineMode } from '../src/shared/types';

type MockHandle = {
  closed: boolean;
  focusCalls: number;
  readable: boolean;
  navigations: string[];
  location: { href: string; replace(url: string): void };
  focus(): void;
  finishNavigation(): void;
};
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
  let namedWindows: Map<string, MockHandle>;

  function makeHandle(name: string, initialUrl = 'about:blank'): MockHandle {
    let currentUrl = initialUrl;
    const handle: MockHandle = {
      closed: false,
      focusCalls: 0,
      readable: true,
      navigations: [],
      location: {
        get href() {
          if (!handle.readable) throw new Error('Cross-origin access denied');
          return currentUrl;
        },
        replace(url: string) { handle.navigations.push(url); },
      },
      focus() { this.focusCalls += 1; },
      finishNavigation() { currentUrl = this.navigations.at(-1) ?? currentUrl; },
    };
    handles.push(handle);
    namedWindows.set(name, handle);
    return handle;
  }

  function installLauncher() {
    const mockWindow = {
      location: new URL('https://game.example.test/nested/chronoframe/?old=1#hub'),
      screen: screenBounds,
      open(url: string, name: string, features: string) {
        calls.push({ url, name, features });
        const mode = name.replace('chronoframe-', '') as TimelineMode;
        if (thrown.has(mode)) throw new Error('Popup unavailable');
        let handle = namedWindows.get(name);
        if (!handle || handle.closed) {
          if (blocked.has(mode)) return null;
          handle = makeHandle(name);
        }
        if (url) handle.location.replace(url);
        return handle;
      },
    };
    Object.defineProperty(globalThis, 'window', { value: mockWindow, writable: true, configurable: true });
  }

  beforeEach(() => {
    originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    originalScreen = Object.getOwnPropertyDescriptor(globalThis, 'screen');
    calls = [];
    handles = [];
    blocked = new Set();
    thrown = new Set();
    namedWindows = new Map();
    screenBounds = { availLeft: 0, availTop: 24, availWidth: 1920, availHeight: 1056 };
    installLauncher();
    Object.defineProperty(globalThis, 'screen', { value: screenBounds, writable: true, configurable: true });
  });

  afterEach(() => {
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

  test('missing and empty level IDs omit the parameter instead of inheriting the current level', () => {
    window.location.search = '?mode=present&levelId=stale-level&old=1';
    for (const levelId of [undefined, '']) {
      const url = new URL(buildWindowUrl('past', levelId));
      assert.equal(url.origin, 'https://game.example.test');
      assert.equal(url.pathname, '/nested/chronoframe/');
      assert.equal(url.search, '?mode=past');
      assert.equal(url.hash, '');
    }
    assert.equal(launchWindow('future', ''), true);
    assert.equal(new URL(handles[0].navigations[0]).searchParams.has('levelId'), false);
  });

  test('opens PRESENT first, then PAST and FUTURE with stable names and expected normal-screen sizes', () => {
    assert.deepEqual(launchAllWindows('level-1'), { opened: modes, blocked: [] });
    assert.ok(calls.every(call => call.url === ''));
    assert.deepEqual(handles.map(handle => new URL(handle.navigations[0]).searchParams.get('mode')), modes);
    assert.deepEqual(calls.map((call) => call.name), modes.map((mode) => `chronoframe-${mode}`));
    assert.deepEqual(calls.map((call, index) => {
      assert.equal(new URL(handles[index].navigations[0]).searchParams.get('levelId'), 'level-1');
      assert.match(call.features, /(?:^|,)popup=(?:yes|1)(?:,|$)/);
      assertContained(call);
      const { width, height } = geometry(call);
      return [width, height];
    }), [[720, 480], [340, 340], [340, 380]]);
    assert.ok(geometry(calls[1]).left < geometry(calls[0]).left);
    assert.ok(geometry(calls[2]).left > geometry(calls[0]).left);
  });

  test('applies per-level window dimensions for level-2 (compact 260x260 PAST)', () => {
    assert.deepEqual(launchAllWindows('level-2'), { opened: modes, blocked: [] });
    assert.deepEqual(calls.map((call) => {
      assertContained(call);
      const { width, height } = geometry(call);
      return [width, height];
    }), [[720, 480], [260, 260], [340, 380]]);
  });

  test('level-0 launches only PRESENT and PAST with their configured sizes', () => {
    assert.deepEqual(launchAllWindows('level-0'), { opened: ['present', 'past'], blocked: [] });
    assert.deepEqual(calls.map(call => call.name), ['chronoframe-present', 'chronoframe-past']);
    assert.deepEqual(calls.map(call => {
      assertContained(call);
      const { width, height } = geometry(call);
      return [width, height];
    }), [[720, 480], [260, 260]]);
  });

  test('disabled FUTURE cannot be launched directly, through activeModes, or through forceReload', () => {
    assert.equal(launchWindow('future', 'level-0'), false);
    assert.equal(launchWindow('future', 'level-0', { activeModes: ['future'] }), false);
    assert.equal(launchWindow('future', 'level-0', { forceReload: true }), false);
    assert.equal(calls.length, 0);
    assert.equal(handles.length, 0);
  });

  test('launching level-0 preserves existing windows without focusing or navigating disabled FUTURE', () => {
    launchAllWindows('level-1');
    for (const handle of handles) handle.finishNavigation();
    assert.deepEqual(launchAllWindows('level-0', { activeModes: modes }), {
      opened: ['present', 'past'], blocked: [],
    });
    assert.equal(launchWindow('future', 'level-0'), false);
    assert.equal(launchWindow('future', 'level-0', { forceReload: true }), false);
    assert.equal(calls.length, 3);
    assert.deepEqual(handles.map(handle => handle.focusCalls), [1, 1, 0]);
    assert.ok(handles.every(handle => handle.navigations.length === 1
      && new URL(handle.location.href).searchParams.get('levelId') === 'level-1'));
  });

  test('leaving level-0 can open FUTURE without reloading the existing PRESENT and PAST', () => {
    launchAllWindows('level-0');
    assert.deepEqual(launchAllWindows('level-1'), { opened: modes, blocked: [] });
    assert.equal(calls.length, 3);
    assert.equal(calls[2].name, 'chronoframe-future');
    assert.deepEqual(handles.map(handle => handle.navigations.length), [1, 1, 1]);
    assert.deepEqual(handles.map(handle => new URL(handle.navigations[0]).searchParams.get('levelId')),
      ['level-0', 'level-0', 'level-1']);
  });

  test('disabled windows are omitted from popup-block reports', () => {
    blocked.add('past');
    blocked.add('future');
    assert.deepEqual(launchAllWindows('level-0'), { opened: ['present'], blocked: ['past'] });
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => call.name !== 'chronoframe-future'));
  });

  test('synthetic level IDs keep all three modes instead of inheriting tutorial restrictions', () => {
    assert.deepEqual(launchAllWindows('sync-harness'), { opened: modes, blocked: [] });
    assert.equal(calls.length, 3);
    assert.ok(handles.every(handle => new URL(handle.navigations[0]).searchParams.get('levelId') === 'sync-harness'));
    assert.deepEqual(calls.map(call => {
      const { width, height } = geometry(call);
      return [width, height];
    }), [[720, 480], [340, 340], [340, 380]]);
  });

  test('opens PAST (340x340) and FUTURE (360x340) for level-3', () => {
    assert.deepEqual(launchAllWindows('level-3'), { opened: ['present', 'past', 'future'], blocked: [] });
    assert.deepEqual(calls.map((call) => call.name), ['chronoframe-present', 'chronoframe-past', 'chronoframe-future']);
    assert.deepEqual(calls.map((call) => {
      assertContained(call);
      const { width, height } = geometry(call);
      return [width, height];
    }), [[720, 480], [340, 340], [360, 340]]);
  });

  test('opens PAST (340x340) and FUTURE spyglass (160x260) for level-4', () => {
    assert.deepEqual(launchAllWindows('level-4'), { opened: ['present', 'past', 'future'], blocked: [] });
    assert.deepEqual(calls.map((call) => call.name), ['chronoframe-present', 'chronoframe-past', 'chronoframe-future']);
    assert.deepEqual(calls.map((call) => {
      assertContained(call);
      const { width, height } = geometry(call);
      return [width, height];
    }), [[720, 480], [340, 340], [160, 260]]);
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
    assert.ok(handles.every(handle => handle.navigations.length === 1
      && new URL(handle.navigations[0]).searchParams.get('levelId') === 'level-1'));
  });

  test('a focus error still reuses the running window without navigating it', () => {
    launchWindow('present', 'level-1');
    handles[0].focus = () => { throw new Error('Focus denied'); };
    assert.equal(launchWindow('present', 'level-2'), true);
    assert.equal(calls.length, 1);
  });

  test('a refreshed Hub reacquires loaded named windows before its first heartbeat without reloading', () => {
    launchAllWindows('level-1');
    for (const handle of handles) handle.finishNavigation();
    const originalHandles = [...handles];
    installLauncher();
    assert.deepEqual(launchAllWindows('level-2'), { opened: modes, blocked: [] });
    assert.equal(calls.length, 6);
    assert.deepEqual(handles, originalHandles);
    assert.ok(calls.every(call => call.url === ''));
    for (const handle of handles) {
      assert.equal(handle.navigations.length, 1);
      assert.equal(new URL(handle.location.href).searchParams.get('levelId'), 'level-1');
      assert.equal(handle.focusCalls, 1);
    }
  });

  test('an expired registry never reloads a loaded named PRESENT during recovery', () => {
    const present = makeHandle('chronoframe-present', buildWindowUrl('present', 'level-3'));
    assert.equal(launchWindow('present', 'level-1', { activeModes: [] }), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '');
    assert.equal(present.navigations.length, 0);
    assert.equal(present.focusCalls, 1);
    assert.equal(new URL(present.location.href).searchParams.get('levelId'), 'level-3');
  });

  test('another launcher preserves a pending about:blank navigation before the first page commits', () => {
    assert.equal(launchWindow('present', 'level-1'), true);
    const present = handles[0];
    assert.equal(present.location.href, 'about:blank');
    installLauncher();
    assert.equal(launchWindow('present', 'level-2', { activeModes: [] }), true);
    assert.equal(launchWindow('present', 'level-3'), true);
    assert.equal(calls.length, 2);
    assert.equal(handles.length, 1);
    assert.equal(present.navigations.length, 1);
    assert.equal(new URL(present.navigations[0]).searchParams.get('levelId'), 'level-1');
    present.finishNavigation();
    assert.equal(new URL(present.location.href).searchParams.get('levelId'), 'level-1');
  });

  test('ordinary recovery preserves a named window whose location cannot be read', () => {
    const present = makeHandle('chronoframe-present', 'https://other.example.test/');
    present.readable = false;
    assert.equal(launchWindow('present', 'level-1'), true);
    assert.equal(present.navigations.length, 0);
    assert.equal(present.focusCalls, 1);
  });

  test('failed blank-window initialization can be retried without a stuck pending marker', () => {
    const present = makeHandle('chronoframe-present');
    const replace = present.location.replace;
    present.location.replace = () => { throw new Error('Navigation temporarily unavailable'); };
    assert.equal(launchWindow('present', 'level-1'), false);
    present.location.replace = replace;
    installLauncher();
    assert.equal(launchWindow('present', 'level-1'), true);
    assert.equal(present.navigations.length, 1);
  });

  test('forceReload deliberately navigates an existing named window despite activeModes', () => {
    launchWindow('past', 'level-1');
    assert.equal(launchWindow('past', 'level-2', { forceReload: true, activeModes: ['past'] }), true);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].name, calls[1].name);
    assert.equal(handles.length, 1);
    assert.equal(handles[0].navigations.length, 2);
    assert.equal(new URL(handles[0].navigations[1]).searchParams.get('levelId'), 'level-2');
    assert.equal(handles[0].focusCalls, 0);
  });

  test('forceReload explicitly replaces a loaded window after launcher refresh', () => {
    const present = makeHandle('chronoframe-present', buildWindowUrl('present', 'level-1'));
    assert.equal(launchWindow('present', 'level-2', { forceReload: true, activeModes: ['present'] }), true);
    assert.equal(handles.length, 1);
    assert.equal(present.navigations.length, 1);
    assert.equal(new URL(present.navigations[0]).searchParams.get('levelId'), 'level-2');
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

  test('a confirmed closed local handle overrides stale activeModes during recovery', () => {
    launchAllWindows('level-1');
    handles[1].closed = true;
    assert.deepEqual(launchAllWindows('level-1', { activeModes: modes }), { opened: modes, blocked: [] });
    assert.equal(calls.length, 4);
    assert.equal(calls[3].name, 'chronoframe-past');
    assert.equal(handles[3].closed, false);
    assert.equal(handles[3].navigations.length, 1);
    assert.equal(handles[0].navigations.length, 1);
    assert.equal(handles[2].navigations.length, 1);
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
