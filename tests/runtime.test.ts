import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { startSync } from '../src/sync/runtime';
import type { StartSyncOptions, SyncHandle } from '../src/sync/runtime';
import type { InputState, WindowBounds, WorldSnapshot } from '../src/shared/protocol';
import type { TimelineMode } from '../src/shared/types';
import { RuntimeBrowser, TestTransport } from './helpers/runtimeBrowser';

const input = (overrides: Partial<InputState> = {}): InputState => ({ left: false, right: false, jump: false, restart: false, ...overrides });
const peer = (mode: TimelineMode, overrides: Partial<WindowBounds> = {}): WindowBounds => ({
  mode, viewportX: 10, viewportY: 20, width: 300, height: 300, focusedAt: 50, aliveAt: 0, ...overrides,
});
const snapshot = (): WorldSnapshot => ({
  levelId: 'level-1', worldTime: 5,
  echo: { x: 10, y: 20, vx: 0, vy: 0, facing: 1, grounded: true, dead: false },
  eventLog: [], activeTutorialId: null, levelCleared: false, worldAnchor: { x: 100, y: 200 },
});

describe('sync runtime', { concurrency: false }, () => {
  let browser: RuntimeBrowser;
  let handles: SyncHandle[];
  let transport: TestTransport;

  beforeEach(() => {
    browser = new RuntimeBrowser();
    browser.install();
    handles = [];
    transport = new TestTransport();
  });

  afterEach(() => {
    try { for (const handle of handles) handle.dispose(); }
    finally { browser.restore(); }
  });

  function start(mode: TimelineMode = 'present', options: StartSyncOptions = {}) {
    const handle = startSync(mode, {
      createHeartbeat: config => browser.createHeartbeat(transport, config),
      ...options, createTransport: () => transport,
    });
    handles.push(handle);
    return handle;
  }
  function online(mode: TimelineMode, overrides: Partial<WindowBounds> = {}) {
    transport.receive({ type: 'WINDOW_BOUNDS', payload: peer(mode, overrides) });
  }
  function remoteInput(source: TimelineMode, state: Partial<InputState>) {
    transport.receive({ type: 'INPUT_STATE', source, payload: input(state) });
  }

  test('subscribes before publishing initial bounds and registers itself without transport loopback', () => {
    const handle = start();
    assert.equal(transport.trace[0], 'subscribe');
    assert.equal(transport.sent[0].type, 'WINDOW_BOUNDS');
    assert.deepEqual(Object.keys(handle.getWindows()), ['present']);
    assert.deepEqual(new Set(handle.getMissingModes()), new Set(['past', 'future']));
    assert.deepEqual(handle.getMyBounds(), handle.getWindows().present);
  });

  test('a transport delivering during subscribe is queued until local initialization is ready', () => {
    const subscribe = transport.subscribe.bind(transport);
    transport.subscribe = (handler) => {
      const unsubscribe = subscribe(handler);
      handler({ type: 'WINDOW_BOUNDS', payload: peer('past') });
      return unsubscribe;
    };
    const handle = start();
    assert.ok(handle.getWindows().present);
    assert.ok(handle.getWindows().past);
    assert.deepEqual(handle.getMissingModes(), ['future']);
  });

  test('starts focusedAt from document.hasFocus and changes it only on a real focus event', () => {
    const handle = start();
    assert.equal(handle.getMyBounds().focusedAt, browser.origin);
    browser.window.screenX += 10;
    browser.frameAt(20);
    assert.equal(handle.getMyBounds().focusedAt, browser.origin);
    browser.advanceTo(25);
    browser.window.dispatchEvent(new Event('focus'));
    assert.equal(handle.getMyBounds().focusedAt, browser.origin + 25);
    assert.equal(transport.ofType('WINDOW_BOUNDS').at(-1)?.payload.focusedAt, browser.origin + 25);
  });

  test('a background initialization starts with focusedAt zero', () => {
    browser.focused = false;
    assert.equal(start('past').getMyBounds().focusedAt, 0);
  });

  test('samples bounds but does not publish aliveAt-only changes between heartbeats', () => {
    start();
    browser.frameAt(16);
    browser.frameAt(32);
    browser.frameAt(48);
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 1);
  });

  test('getMyBounds samples movement before sync rAF without bypassing the broadcast throttle', () => {
    const handle = start();
    browser.advanceTo(8);
    browser.window.screenX += 40;
    browser.window.screenY += 30;
    const bounds = handle.getMyBounds();
    assert.equal(bounds.viewportX, 148);
    assert.equal(bounds.viewportY, 302);
    assert.equal(bounds.aliveAt, browser.origin + 8);
    assert.deepEqual(handle.getWindows().present, bounds);
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 1);
    browser.frameAt(16);
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 2);
    assert.equal(transport.ofType('WINDOW_BOUNDS').at(-1)?.payload.viewportX, 148);
  });

  test('reading bounds after disposal does not restore local membership', () => {
    const handle = start();
    const bounds = handle.getMyBounds();
    handle.dispose();
    browser.window.screenX += 40;
    assert.deepEqual(handle.getMyBounds(), bounds);
    assert.deepEqual(handle.getWindows(), {});
  });

  test('120Hz movement compares with last sent bounds and eventually sends the stopped final position', () => {
    const handle = start();
    browser.window.screenX = 110;
    browser.frameAt(8);
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 1);
    browser.window.screenX = 120;
    browser.frameAt(16);
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 2);
    browser.window.screenX = 130;
    browser.frameAt(24);
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 2);
    browser.frameAt(32);
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 3);
    assert.equal(transport.ofType('WINDOW_BOUNDS').at(-1)?.payload.viewportX, 138);
    assert.equal(handle.getMyBounds().viewportX, 138);
  });

  test('resize and visible restoration immediately force fresh bounds without waiting for throttle', () => {
    start();
    browser.advanceTo(1);
    browser.window.innerWidth = 700;
    browser.window.dispatchEvent(new Event('resize'));
    assert.equal(transport.ofType('WINDOW_BOUNDS').at(-1)?.payload.width, 700);
    const count = transport.ofType('WINDOW_BOUNDS').length;
    browser.document.hidden = true;
    browser.document.dispatchEvent(new Event('visibilitychange'));
    browser.window.screenX = 300;
    browser.document.hidden = false;
    browser.document.dispatchEvent(new Event('visibilitychange'));
    assert.ok(transport.ofType('WINDOW_BOUNDS').length > count);
    assert.equal(transport.ofType('WINDOW_BOUNDS').at(-1)?.payload.viewportX, 300);
  });

  test('heartbeat runs at 500ms independently of animation frames', () => {
    start();
    browser.advanceTo(499);
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 1);
    browser.advanceTo(500);
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 2);
    assert.equal(transport.ofType('WINDOW_BOUNDS').at(-1)?.payload.aliveAt, browser.origin + 500);
  });

  test('worker heartbeats continue while main-thread tick delivery is paused', () => {
    start();
    browser.mainThreadPaused = true;
    browser.advanceTo(2000);
    assert.equal(browser.intervals.size, 0, 'the runtime must not schedule a main-thread heartbeat');
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 5);
    assert.equal(transport.ofType('WINDOW_BOUNDS').at(-1)?.payload.aliveAt, browser.origin + 2000);
    assert.equal(browser.pendingWorkerTicks.size, 1, 'ticks are coalesced while main is stalled');
    browser.resumeMainThread();
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, 5, 'main housekeeping does not duplicate a heartbeat');
  });

  test('resuming a stalled main thread grants bounded time for queued peer messages', () => {
    const handle = start();
    online('past');
    remoteInput('past', { left: true, jump: true });
    browser.mainThreadPaused = true;
    browser.advanceTo(10000);
    browser.resumeMainThread();
    assert.ok(handle.getWindows().past, 'a delayed local callback is not evidence of peer closure');
    browser.advanceTo(12999);
    assert.ok(handle.getWindows().past);
    browser.advanceTo(13000);
    assert.equal(handle.getWindows().past, undefined, 'a genuinely silent peer expires after the grace period');
    assert.deepEqual(handle.getInput(), input());
    assert.equal(transport.ofType('WINDOW_CLOSED').length, 0, 'timeout never announces physical closure');
  });

  test('a queued peer heartbeat after resume prevents a false leave and rejoin', () => {
    const memberships: string[][] = [];
    const handle = start('present', { onWindowsChange: windows => memberships.push(Object.keys(windows)) });
    online('past');
    const changes = memberships.length;
    browser.mainThreadPaused = true;
    browser.advanceTo(10000);
    browser.resumeMainThread();
    browser.advanceTo(10500);
    online('past');
    browser.advanceTo(13000);
    assert.ok(handle.getWindows().past);
    assert.equal(memberships.length, changes);
  });

  test('repeated slow housekeeping cannot keep extending the same recovery grace period', () => {
    const handle = start();
    online('past');
    remoteInput('past', { left: true });
    for (let now = 1000; now <= 4000; now += 1000) {
      browser.mainThreadPaused = true;
      browser.advanceTo(now);
      browser.resumeMainThread();
      if (now < 4000) assert.ok(handle.getWindows().past);
    }
    assert.equal(handle.getWindows().past, undefined);
    assert.deepEqual(handle.getInput(), input());
  });

  test('explicit closure removes a peer immediately during resume grace', () => {
    const handle = start();
    online('past');
    browser.mainThreadPaused = true;
    browser.advanceTo(10000);
    browser.document.dispatchEvent(new Event('resume'));
    browser.resumeMainThread();
    transport.receive({ type: 'WINDOW_CLOSED', mode: 'past' });
    assert.equal(handle.getWindows().past, undefined);
  });

  test('membership callbacks fire for joins and leaves, not every incoming position update', () => {
    const memberships: string[][] = [];
    start('present', { onWindowsChange: (windows) => memberships.push(Object.keys(windows).sort()) });
    const initialCount = memberships.length;
    online('past');
    assert.equal(memberships.length, initialCount + 1);
    online('past', { viewportX: 200 });
    assert.equal(memberships.length, initialCount + 1);
    transport.receive({ type: 'WINDOW_CLOSED', mode: 'past' });
    assert.equal(memberships.length, initialCount + 2);
    transport.receive({ type: 'WINDOW_CLOSED', mode: 'past' });
    assert.equal(memberships.length, initialCount + 2);
  });

  test('stale peers expire from local receipt time, ignoring misleading remote aliveAt, and can recover', () => {
    const handle = start();
    online('past', { aliveAt: browser.origin + 1_000_000 });
    remoteInput('past', { left: true, jump: true });
    browser.advanceTo(2999);
    assert.ok(handle.getWindows().past);
    browser.advanceTo(3000);
    assert.equal(handle.getWindows().past, undefined);
    assert.deepEqual(handle.getInput(), input());
    online('past', { aliveAt: 1 });
    assert.ok(handle.getWindows().past);
    browser.advanceTo(3500);
    assert.ok(handle.getWindows().past);
  });

  test('stale cleanup removes only the expired source pending edges', () => {
    const handle = start();
    online('past');
    remoteInput('past', { jump: true });
    remoteInput('past', {});
    browser.advanceTo(2000);
    online('future');
    remoteInput('future', { restart: true });
    remoteInput('future', {});
    browser.advanceTo(3000);
    assert.equal(handle.getWindows().past, undefined);
    assert.ok(handle.getWindows().future);
    assert.deepEqual(handle.getInput(), input({ restart: true }));
    assert.deepEqual(handle.getInput(), input());
  });

  test('explicit close removes a peer and both held input and unconsumed action edges', () => {
    const handle = start();
    online('past');
    remoteInput('past', { right: true, restart: true });
    transport.receive({ type: 'WINDOW_CLOSED', mode: 'past' });
    assert.equal(handle.getWindows().past, undefined);
    assert.deepEqual(handle.getInput(), input());
  });

  test('PRESENT input includes local keyboard without self messages and normalizes opposite directions', () => {
    const handle = start();
    browser.key('keydown', 'KeyA');
    assert.equal(handle.getInput().left, true);
    online('past');
    remoteInput('past', { right: true });
    assert.deepEqual(handle.getInput(), input());
    remoteInput('past', {});
    assert.deepEqual(handle.getInput(), input({ left: true }));
  });

  test('ignores remote input until that source has published bounds', () => {
    const handle = start();
    remoteInput('past', { left: true, jump: true });
    assert.deepEqual(handle.getInput(), input());
    online('past');
    assert.deepEqual(handle.getInput(), input());
    remoteInput('past', { left: true });
    assert.equal(handle.getInput().left, true);
  });

  test('quick local and remote action presses latch once and debug reads do not consume them', () => {
    const handle = start();
    online('past');
    browser.key('keydown', 'Space');
    browser.key('keyup', 'Space');
    remoteInput('past', { restart: true });
    remoteInput('past', {});
    assert.deepEqual(handle.getDebugState().input, input({ jump: true, restart: true }));
    assert.deepEqual(handle.getDebugState().input, input({ jump: true, restart: true }));
    assert.deepEqual(handle.getInput(), input({ jump: true, restart: true }));
    assert.deepEqual(handle.getInput(), input());
  });

  for (const update of ['received input', 'input read', 'level change'] as const) {
    test(`disabled FUTURE clears held movement and pending actions on ${update}`, () => {
      let futureEnabled = true;
      const handle = start('present', {
        isInputEnabled: source => source !== 'future' || futureEnabled,
        onLoadLevel: levelId => { futureEnabled = levelId !== 'level-0'; },
      });
      online('future');
      remoteInput('future', { right: true, jump: true, restart: true });
      remoteInput('future', { right: true });

      if (update === 'level change') {
        transport.receive({ type: 'LOAD_LEVEL', levelId: 'level-0' });
      } else {
        futureEnabled = false;
        if (update === 'received input') remoteInput('future', { left: true, jump: true, restart: true });
        else assert.deepEqual(handle.getInput(), input());
      }

      assert.ok(handle.getWindows().future, 'disabled input must not remove reusable window membership');
      futureEnabled = true;
      assert.deepEqual(handle.getInput(), input(), 'old held state and released action edges cannot revive');
      remoteInput('future', { left: true, jump: true, restart: true });
      assert.deepEqual(handle.getInput(), input({ left: true, jump: true, restart: true }));
    });
  }

  test('a disabled lens clears its keyboard on snapshot changes and forwards only empty input', () => {
    let futureEnabled = true;
    const received: string[] = [];
    const handle = start('future', {
      isInputEnabled: () => futureEnabled,
      onSnapshot: state => {
        received.push(state.levelId);
        futureEnabled = state.levelId !== 'level-0';
      },
    });
    online('present');
    browser.key('keydown', 'KeyD');
    browser.key('keydown', 'Space');
    browser.key('keydown', 'KeyR');
    const beforeDisable = transport.ofType('INPUT_STATE').length;

    transport.receive({ type: 'WORLD_SNAPSHOT', payload: { ...snapshot(), levelId: 'level-0' } });
    browser.key('keydown', 'KeyA');
    browser.key('keydown', 'Space');
    browser.key('keydown', 'KeyR');
    assert.deepEqual(handle.getInput(), input());
    const disabledMessages = transport.ofType('INPUT_STATE').slice(beforeDisable);
    assert.ok(disabledMessages.length > 0, 'disabling a held lens must release its remote input');
    for (const message of disabledMessages) assert.deepEqual(message.payload, input());
    assert.ok(handle.getWindows().present);
    assert.ok(handle.getWindows().future);

    transport.receive({ type: 'WORLD_SNAPSHOT', payload: { ...snapshot(), levelId: 'level-1' } });
    assert.deepEqual(received, ['level-0', 'level-1'], 'disabled lenses must keep receiving snapshots');
    browser.key('keyup', 'Space');
    const repeat = new Event('keydown', { cancelable: true });
    Object.assign(repeat, { code: 'KeyD', repeat: true });
    browser.window.dispatchEvent(repeat);
    assert.deepEqual(handle.getInput(), input(), 'old key releases and repeats must not restore held keys');

    browser.key('keyup', 'KeyD');
    browser.key('keydown', 'KeyD');
    browser.key('keydown', 'Space');
    browser.key('keydown', 'KeyR');
    assert.deepEqual(handle.getInput(), input({ right: true, jump: true, restart: true }));
    assert.deepEqual(transport.ofType('INPUT_STATE').at(-1)?.payload, input({ right: true, jump: true, restart: true }));
  });

  for (const update of ['frame', 'heartbeat'] as const) {
    test(`a disabled local lens clears held keys during ${update} housekeeping`, () => {
      let enabled = true;
      start('future', { isInputEnabled: () => enabled });
      browser.key('keydown', 'KeyD');
      enabled = false;
      if (update === 'frame') browser.frameAt(16);
      else browser.advanceTo(500);
      assert.deepEqual(transport.ofType('INPUT_STATE').at(-1)?.payload, input());

      enabled = true;
      browser.key('keydown', 'Space');
      assert.deepEqual(transport.ofType('INPUT_STATE').at(-1)?.payload, input({ jump: true }));
    });
  }

  test('a disabled peer focus update preserves active peer input and membership', () => {
    const handle = start('present', { isInputEnabled: source => source !== 'future' });
    online('past');
    remoteInput('past', { left: true, jump: true });
    remoteInput('past', { left: true });
    online('future', { focusedAt: 200 });
    assert.ok(handle.getWindows().future);
    assert.deepEqual(handle.getInput(), input({ left: true, jump: true }));
    remoteInput('future', { right: true, restart: true });
    assert.deepEqual(handle.getInput(), input({ left: true }));
  });

  test('held action state persists across reads but a released action latch does not repeat', () => {
    const handle = start();
    browser.key('keydown', 'KeyR');
    assert.equal(handle.getInput().restart, true);
    assert.equal(handle.getInput().restart, true);
    browser.key('keyup', 'KeyR');
    assert.equal(handle.getInput().restart, false);
  });

  test('local blur removes local held state and pending edges while retaining another source actions', () => {
    const handle = start();
    online('past');
    remoteInput('past', { restart: true });
    remoteInput('past', {});
    browser.key('keydown', 'Space');
    browser.key('keyup', 'Space');
    browser.window.dispatchEvent(new Event('blur'));
    assert.deepEqual(handle.getInput(), input({ restart: true }));
  });

  test('hiding a window clears local held and pending input, and visible restoration accepts new input', () => {
    const handle = start();
    browser.key('keydown', 'KeyA');
    browser.key('keydown', 'Space');
    browser.key('keyup', 'Space');
    browser.document.hidden = true;
    browser.document.dispatchEvent(new Event('visibilitychange'));
    assert.deepEqual(handle.getInput(), input());
    browser.document.hidden = false;
    browser.document.dispatchEvent(new Event('visibilitychange'));
    browser.key('keydown', 'KeyD');
    assert.deepEqual(handle.getInput(), input({ right: true }));
  });

  test('a lens forwards keyboard changes with its own source and clears on blur', () => {
    start('future');
    browser.key('keydown', 'KeyD');
    assert.deepEqual(transport.ofType('INPUT_STATE').at(-1), { type: 'INPUT_STATE', source: 'future', payload: input({ right: true }) });
    browser.window.dispatchEvent(new Event('blur'));
    assert.deepEqual(transport.ofType('INPUT_STATE').at(-1), { type: 'INPUT_STATE', source: 'future', payload: input() });
  });

  test('only PRESENT publishes authoritative snapshots', () => {
    const handle = start('past');
    handle.publishSnapshot(snapshot());
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 0);
  });

  test('PRESENT caches snapshots and replays them to newly online peers and on idle heartbeats', () => {
    const handle = start();
    const state = snapshot();
    handle.publishSnapshot(state);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 1);
    browser.advanceTo(100);
    online('past');
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 2);
    online('past', { viewportX: 500 });
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 2);
    browser.advanceTo(1000);
    assert.ok(transport.ofType('WORLD_SNAPSHOT').length >= 3);
    assert.deepEqual(transport.ofType('WORLD_SNAPSHOT').at(-1)?.payload, state);
  });

  test('idle snapshot resend occurs after 500ms without new engine publication', () => {
    const handle = start();
    handle.publishSnapshot(snapshot());
    browser.advanceTo(499);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 1);
    browser.advanceTo(500);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 2);
  });

  for (const heartbeatIntervalMs of [250, 500, 1000]) {
    test(`idle snapshot replay follows the ${heartbeatIntervalMs}ms heartbeat with timer jitter tolerance`, () => {
      const handle = start('present', { heartbeatIntervalMs });
      browser.advanceTo(1);
      handle.publishSnapshot(snapshot());
      browser.advanceTo(heartbeatIntervalMs - 1);
      assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 1);
      browser.advanceTo(heartbeatIntervalMs);
      assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 2, 'a 1ms phase difference must not skip the heartbeat');
      browser.advanceTo(heartbeatIntervalMs * 2);
      assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 3);
    });
  }

  test('heartbeat does not replay a snapshot that was just published by the engine', () => {
    const handle = start();
    browser.advanceTo(490);
    handle.publishSnapshot(snapshot());
    browser.advanceTo(500);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 1);
    browser.advanceTo(1000);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 2);
  });

  test('cached snapshots are detached from caller-owned nested objects', () => {
    const handle = start();
    const state = snapshot();
    handle.publishSnapshot(state);
    state.echo.x = 9999;
    state.worldAnchor.y = 9999;
    state.eventLog.push({ type: 'BRIDGE_TOUCHED', entityId: 'bridge-1', at: 20 });
    online('past');
    assert.deepEqual(transport.ofType('WORLD_SNAPSHOT').at(-1)?.payload, snapshot());
  });

  test('mutating a transported snapshot does not corrupt subsequent cache replay', () => {
    const handle = start();
    handle.publishSnapshot(snapshot());
    const delivered = transport.ofType('WORLD_SNAPSHOT')[0].payload;
    delivered.echo.x = 9999;
    delivered.eventLog.push({ type: 'BRIDGE_TOUCHED', entityId: 'bridge-1', at: 20 });
    online('past');
    assert.deepEqual(transport.ofType('WORLD_SNAPSHOT').at(-1)?.payload, snapshot());
  });

  test('local reset and received level changes invalidate the old snapshot before peer or heartbeat replay', () => {
    const handle = start();
    handle.publishSnapshot(snapshot());
    handle.sendResetLevel();
    online('past');
    browser.advanceTo(500);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 1);
    assert.equal(handle.getDebugState().lastSnapshotAt, null);
    handle.publishSnapshot(snapshot());
    transport.receive({ type: 'LOAD_LEVEL', levelId: 'level-2' });
    online('future');
    browser.advanceTo(1000);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 2);
    assert.equal(handle.getDebugState().lastSnapshotAt, null);
  });

  test('received snapshots call a lens callback and record time without rebroadcast', () => {
    const received: WorldSnapshot[] = [];
    const handle = start('future', { onSnapshot: (state) => received.push(state) });
    assert.equal(handle.getDebugState().lastSnapshotAt, null);
    browser.advanceTo(25);
    transport.receive({ type: 'WORLD_SNAPSHOT', payload: snapshot() });
    assert.deepEqual(received, [snapshot()]);
    assert.equal(handle.getDebugState().lastSnapshotAt, browser.origin + 25);
    assert.equal(transport.ofType('WORLD_SNAPSHOT').length, 0);
  });

  test('local PRESENT load/reset controls broadcast and invoke the matching callback once', () => {
    const loads: string[] = [];
    let resets = 0;
    const handle = start('present', { onLoadLevel: (id) => loads.push(id), onResetLevel: () => { resets += 1; } });
    handle.sendLoadLevel('level-2');
    handle.sendResetLevel();
    assert.deepEqual(loads, ['level-2']);
    assert.equal(resets, 1);
    assert.deepEqual(transport.ofType('LOAD_LEVEL'), [{ type: 'LOAD_LEVEL', levelId: 'level-2' }]);
    assert.deepEqual(transport.ofType('RESET_LEVEL'), [{ type: 'RESET_LEVEL' }]);
  });

  test('lens sends controls without local authority, but received controls invoke callbacks', () => {
    const loads: string[] = [];
    let resets = 0;
    const handle = start('past', { onLoadLevel: (id) => loads.push(id), onResetLevel: () => { resets += 1; } });
    handle.sendLoadLevel('level-2');
    handle.sendResetLevel();
    assert.deepEqual(loads, []);
    assert.equal(resets, 0);
    transport.receive({ type: 'LOAD_LEVEL', levelId: 'level-3' });
    transport.receive({ type: 'RESET_LEVEL' });
    assert.deepEqual(loads, ['level-3']);
    assert.equal(resets, 1);
  });

  test('PRESENT receives remote controls exactly once without broadcasting them back', () => {
    const loads: string[] = [];
    let resets = 0;
    start('present', { onLoadLevel: (id) => loads.push(id), onResetLevel: () => { resets += 1; } });
    transport.receive({ type: 'LOAD_LEVEL', levelId: 'level-2' });
    transport.receive({ type: 'RESET_LEVEL' });
    assert.deepEqual(loads, ['level-2']);
    assert.equal(resets, 1);
    assert.equal(transport.ofType('LOAD_LEVEL').length, 0);
    assert.equal(transport.ofType('RESET_LEVEL').length, 0);
  });

  test('getters and debug expose detached state copies', () => {
    const handle = start();
    online('past');
    const windows = handle.getWindows();
    windows.past!.viewportX = 9999;
    delete windows.present;
    handle.getMyBounds().viewportY = 9999;
    const debug = handle.getDebugState();
    debug.myBounds.viewportX = 9999;
    debug.windows.past!.width = 9999;
    debug.input.jump = true;
    debug.missingModes.length = 0;
    assert.equal(handle.getWindows().past?.viewportX, 10);
    assert.equal(handle.getWindows().past?.width, 300);
    assert.ok(handle.getWindows().present);
    assert.equal(handle.getMyBounds().viewportX, 108);
    assert.equal(handle.getMyBounds().viewportY, 272);
    assert.equal(handle.getInput().jump, false);
    assert.deepEqual(handle.getMissingModes(), ['future']);
  });

  test('dispose is idempotent, releases all resources and clears lens input without WINDOW_CLOSED', () => {
    const handle = start('past');
    browser.key('keydown', 'KeyD');
    handle.dispose();
    handle.dispose();
    assert.equal(transport.closeCalls, 1);
    assert.equal(transport.listeners.size, 0);
    assert.equal(transport.ofType('WINDOW_CLOSED').length, 0);
    assert.deepEqual(transport.ofType('INPUT_STATE').at(-1)?.payload, input());
    assert.equal(browser.frames.size, 0);
    assert.equal(browser.intervals.size, 0);
    assert.equal(browser.workerIntervals.size, 0);
    assert.equal(browser.window.listenerCount(), 0);
    assert.equal(browser.document.listenerCount(), 0);
  });

  test('StrictMode cleanup followed by remount has one active runtime and no false closure message', () => {
    const first = start();
    const firstTransport = transport;
    first.dispose();
    transport = new TestTransport();
    start();
    assert.equal(firstTransport.ofType('WINDOW_CLOSED').length, 0);
    assert.equal(firstTransport.closeCalls, 1);
    assert.equal(browser.intervals.size, 0);
    assert.equal(browser.workerIntervals.size, 1);
    assert.equal(browser.frames.size, 1);
    const before = transport.ofType('WINDOW_BOUNDS').length;
    browser.advanceTo(500);
    assert.equal(transport.ofType('WINDOW_BOUNDS').length, before + 1);
  });

  test('pagehide sends empty input before WINDOW_CLOSED and then disposes', () => {
    start('future');
    browser.key('keydown', 'Space');
    browser.window.dispatchEvent(new Event('pagehide'));
    const closedIndex = transport.trace.indexOf('send:WINDOW_CLOSED');
    const emptyIndex = transport.sent.findIndex((message) => message.type === 'INPUT_STATE' && !Object.values(message.payload).some(Boolean));
    assert.ok(emptyIndex >= 0);
    const closeMessageIndex = transport.sent.findIndex((message) => message.type === 'WINDOW_CLOSED');
    assert.ok(emptyIndex < closeMessageIndex);
    assert.ok(closedIndex < transport.trace.indexOf('close'));
    assert.deepEqual(transport.ofType('WINDOW_CLOSED'), [{ type: 'WINDOW_CLOSED', mode: 'future' }]);
    assert.equal(transport.closeCalls, 1);
    assert.equal(browser.frames.size, 0);
    assert.equal(browser.intervals.size, 0);
    assert.equal(browser.workerIntervals.size, 0);
    const messagesAfterClose = transport.sent.length;
    browser.advanceTo(2000);
    assert.equal(transport.sent.length, messagesAfterClose, 'closed windows cannot reappear through a late heartbeat');
  });

  test('timing options reject zero, negative, NaN, and infinite values without leaking resources', () => {
    for (const field of ['staleTimeoutMs', 'heartbeatIntervalMs'] as const) {
      for (const value of [0, -1, NaN, Infinity]) {
        assert.throws(() => startSync('present', { [field]: value, createTransport: () => transport }), RangeError);
        assert.equal(browser.frames.size, 0);
        assert.equal(browser.intervals.size, 0);
        assert.equal(browser.window.listenerCount(), 0);
        assert.equal(browser.document.listenerCount(), 0);
      }
    }
  });

  test('startup failure releases listeners and the transport instead of leaving half-initialized state', () => {
    transport.send = () => { throw new Error('Transport unavailable'); };
    assert.throws(() => start(), /Transport unavailable/);
    assert.equal(transport.closeCalls, 1);
    assert.equal(transport.listeners.size, 0);
    assert.equal(browser.frames.size, 0);
    assert.equal(browser.intervals.size, 0);
    assert.equal(browser.window.listenerCount(), 0);
    assert.equal(browser.document.listenerCount(), 0);
    assert.equal(browser.workerIntervals.size, 0);
  });

  test('heartbeat startup failure releases resources without a timer fallback', () => {
    assert.throws(() => start('present', {
      createHeartbeat() { throw new Error('Worker unavailable'); },
    }), /Worker unavailable/);
    assert.equal(transport.closeCalls, 1);
    assert.equal(browser.intervals.size, 0);
    assert.equal(browser.workerIntervals.size, 0);
    assert.equal(browser.frames.size, 0);
    assert.equal(browser.window.listenerCount(), 0);
    assert.equal(browser.document.listenerCount(), 0);
  });

  test('asynchronous heartbeat failure stops the runtime and reports once', () => {
    let fail: (error: Error) => void = () => {};
    const errors: Error[] = [];
    start('present', {
      createHeartbeat(config) {
        fail = config.onError;
        return browser.createHeartbeat(transport, config);
      },
      onError: error => errors.push(error),
    });
    const error = new Error('Worker script failed');
    fail(error); fail(error);
    assert.deepEqual(errors, [error]);
    assert.equal(browser.workerIntervals.size, 0);
    assert.equal(browser.intervals.size, 0);
    assert.equal(browser.frames.size, 0);
    assert.equal(transport.closeCalls, 1);
    assert.equal(transport.ofType('WINDOW_CLOSED').length, 0);
  });

  test('losing document focus without a blur event clears held local input on the next frame', () => {
    const handle = start();
    browser.key('keydown', 'KeyD');
    assert.equal(handle.getInput().right, true);
    browser.focused = false;
    browser.frameAt(16);
    assert.equal(handle.getInput().right, false);
  });

  test('focus switching clears stale held directional input from the unfocused peer', () => {
    const handle = start();
    online('past', { focusedAt: 50 });
    remoteInput('past', { right: true });
    assert.equal(handle.getInput().right, true);

    // PRESENT receives focus while PAST missed sending its blur empty input
    browser.window.dispatchEvent(new Event('focus'));
    assert.equal(handle.getInput().right, false);

    // FUTURE takes focus while PAST still had held input
    remoteInput('past', { left: true });
    assert.equal(handle.getInput().left, true);
    online('future', { focusedAt: 200 });
    assert.equal(handle.getInput().left, false);
  });
});
