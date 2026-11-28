import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createHeartbeatCore } from '../src/sync/heartbeatCore';
import { createWorkerHeartbeat } from '../src/sync/heartbeat';
import type { HeartbeatCommand, HeartbeatEvent } from '../src/sync/heartbeat';
import type { SyncMessage, WindowBounds } from '../src/shared/protocol';

const bounds = (overrides: Partial<WindowBounds> = {}): WindowBounds => ({
  mode: 'present', viewportX: 10, viewportY: 20, width: 800, height: 600,
  focusedAt: 123, aliveAt: 100, ...overrides,
});

function setupCore() {
  const sent: SyncMessage[] = [];
  let now = 100;
  let ticks = 0;
  let closed = 0;
  let cancelled = 0;
  let timer: (() => void) | undefined;
  const core = createHeartbeatCore({
    intervalMs: 500,
    send: message => sent.push(structuredClone(message)),
    now: () => now,
    schedule(callback, delay) { assert.equal(delay, 500); timer = callback; return 1; },
    cancel(id) { assert.equal(id, 1); cancelled++; },
    tick() { ticks++; },
    close() { closed++; },
  });
  return {
    core, sent,
    fire(at: number) { now = at; timer!(); },
    get ticks() { return ticks; },
    get closed() { return closed; },
    get cancelled() { return cancelled; },
  };
}

test('worker heartbeats keep broadcasting while the main thread never acknowledges ticks', () => {
  const fixture = setupCore();
  fixture.core.publishBounds(bounds());
  for (let interval = 1; interval <= 10; interval++) fixture.fire(interval * 500);
  assert.equal(fixture.sent.length, 11, 'broadcast delivery does not wait for main-thread work');
  assert.equal(fixture.ticks, 1, 'only one housekeeping message can be queued');
  assert.deepEqual(fixture.sent.at(-1), { type: 'WINDOW_BOUNDS', payload: bounds({ aliveAt: 5000 }) });
  fixture.core.acknowledgeTick();
  fixture.fire(5500);
  assert.equal(fixture.ticks, 2);
  fixture.core.dispose();
});

test('worker sends geometry updates and cached heartbeats in order without changing focus', () => {
  const fixture = setupCore();
  const initial = bounds();
  fixture.core.publishBounds(initial);
  initial.viewportX = 999;
  fixture.fire(500);
  fixture.core.publishBounds(bounds({ viewportX: 45, focusedAt: 450 }));
  fixture.fire(1000);
  assert.deepEqual(fixture.sent.map(message => {
    assert.equal(message.type, 'WINDOW_BOUNDS');
    if (message.type !== 'WINDOW_BOUNDS') throw new Error('Unexpected message');
    return [message.payload.viewportX, message.payload.focusedAt, message.payload.aliveAt];
  }), [[10, 123, 100], [10, 123, 500], [45, 450, 500], [45, 450, 1000]]);
  fixture.core.dispose();
});

test('graceful worker closure cancels heartbeats before the final ordered close message', () => {
  const fixture = setupCore();
  fixture.core.publishBounds(bounds());
  fixture.fire(500);
  fixture.core.closeWindow('present');
  fixture.fire(1000);
  fixture.core.publishBounds(bounds({ viewportX: 900 }));
  fixture.core.closeWindow('present');
  fixture.core.dispose();
  assert.deepEqual(fixture.sent.at(-1), { type: 'WINDOW_CLOSED', mode: 'present' });
  assert.equal(fixture.sent.length, 3);
  assert.equal(fixture.cancelled, 1);
  assert.equal(fixture.closed, 1);
});

test('lens bounds, input, release, and closure share one ordered worker sender', () => {
  const fixture = setupCore();
  const held = { left: true, right: false, jump: false, restart: false };
  const empty = { left: false, right: false, jump: false, restart: false };
  fixture.core.publishBounds(bounds({ mode: 'past' }));
  fixture.core.publishInput('past', held);
  held.left = false;
  fixture.core.publishInput('past', empty);
  fixture.core.closeWindow('past');
  fixture.core.publishInput('past', { ...empty, jump: true });
  assert.deepEqual(fixture.sent, [
    { type: 'WINDOW_BOUNDS', payload: bounds({ mode: 'past' }) },
    { type: 'INPUT_STATE', source: 'past', payload: { ...empty, left: true } },
    { type: 'INPUT_STATE', source: 'past', payload: empty },
    { type: 'WINDOW_CLOSED', mode: 'past' },
  ]);
});

test('silent worker disposal is idempotent and never announces window closure', () => {
  const fixture = setupCore();
  fixture.core.publishBounds(bounds());
  fixture.core.dispose();
  fixture.core.dispose();
  fixture.fire(500);
  assert.equal(fixture.sent.length, 1);
  assert.equal(fixture.cancelled, 1);
  assert.equal(fixture.closed, 1);
});

for (const mode of ['present', 'past', 'future'] as const) {
  test(`graceful ${mode} stop releases lens input without announcing window closure`, () => {
    const fixture = setupCore();
    fixture.core.publishBounds(bounds({ mode }));
    fixture.core.stopWindow(mode);
    fixture.core.stopWindow(mode);
    fixture.fire(500);
    assert.equal(fixture.cancelled, 1);
    assert.equal(fixture.closed, 1);
    assert.equal(fixture.sent.some(message => message.type === 'WINDOW_CLOSED'), false);
    assert.equal(fixture.sent.length, mode === 'present' ? 1 : 2);
    if (mode !== 'present') {
      assert.deepEqual(fixture.sent.at(-1), { type: 'INPUT_STATE', source: mode,
        payload: { left: false, right: false, jump: false, restart: false } });
    }
  });
}

test('worker startup sends no fabricated geometry before the first bounds sample', () => {
  const fixture = setupCore();
  fixture.fire(500);
  assert.deepEqual(fixture.sent, []);
  assert.equal(fixture.ticks, 1);
  fixture.core.dispose();
});

class FakeWorker extends EventTarget {
  static instances: FakeWorker[] = [];
  static constructorError: Error | null = null;
  static initialPostError: Error | null = null;
  readonly messages: HeartbeatCommand[] = [];
  readonly listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  terminated = 0;
  postError = FakeWorker.initialPostError;

  constructor(readonly url: URL, readonly options: WorkerOptions) {
    super();
    if (FakeWorker.constructorError) throw FakeWorker.constructorError;
    FakeWorker.instances.push(this);
  }

  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
    if (listener) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(listener);
    }
    super.addEventListener(type, listener);
  }

  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
    if (listener) this.listeners.get(type)?.delete(listener);
    super.removeEventListener(type, listener);
  }

  postMessage(message: HeartbeatCommand) {
    if (this.postError) throw this.postError;
    this.messages.push(structuredClone(message));
  }

  terminate() { this.terminated++; }
  receive(message: HeartbeatEvent) { this.dispatchEvent(new MessageEvent('message', { data: message })); }
  listenerCount() { return [...this.listeners.values()].reduce((total, set) => total + set.size, 0); }
}

describe('worker heartbeat lifecycle', { concurrency: false }, () => {
  let original: PropertyDescriptor | undefined;
  beforeEach(() => {
    original = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
    FakeWorker.instances = [];
    FakeWorker.constructorError = null;
    FakeWorker.initialPostError = null;
    Object.defineProperty(globalThis, 'Worker', { value: FakeWorker, configurable: true, writable: true });
  });
  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'Worker', original);
    else Reflect.deleteProperty(globalThis, 'Worker');
  });

  test('uses a module worker and acknowledges housekeeping only after the callback completes', () => {
    let ticks = 0;
    const handle = createWorkerHeartbeat({ intervalMs: 250, onError: assert.fail, onTick() {
      assert.equal(worker.messages.at(-1)?.type, 'bounds');
      ticks++;
    } });
    const worker = FakeWorker.instances[0];
    assert.equal(worker.options.type, 'module');
    assert.ok(worker.url.pathname.endsWith('/heartbeat.worker.ts'));
    assert.deepEqual(worker.messages, [{ type: 'init', intervalMs: 250 }]);
    handle.publishBounds(bounds());
    worker.receive({ type: 'tick' });
    assert.equal(ticks, 1);
    assert.deepEqual(worker.messages.at(-1), { type: 'ack' });
    handle.dispose(); handle.dispose();
    assert.equal(worker.terminated, 1);
    assert.equal(worker.listenerCount(), 0);
  });

  test('graceful close waits for worker acknowledgement and stops accepting new geometry', () => {
    const handle = createWorkerHeartbeat({ intervalMs: 500, onError: assert.fail, onTick: assert.fail });
    const worker = FakeWorker.instances[0];
    handle.publishBounds(bounds());
    handle.closeWindow('present');
    handle.closeWindow('present');
    handle.publishBounds(bounds({ viewportX: 999 }));
    worker.receive({ type: 'tick' });
    assert.equal(worker.terminated, 0, 'termination must not discard the queued close command');
    assert.deepEqual(worker.messages.map(message => message.type), ['init', 'bounds', 'close']);
    worker.receive({ type: 'closed' });
    assert.equal(worker.terminated, 1);
    assert.equal(worker.listenerCount(), 0);
  });

  test('graceful silent stop drains queued input and release before terminating the worker', async () => {
    const sent: SyncMessage[] = [];
    const handle = createWorkerHeartbeat({ intervalMs: 500, onError: assert.fail, onTick: assert.fail });
    const worker = FakeWorker.instances[0];
    const held = { left: true, right: false, jump: false, restart: false };
    const empty = { ...held, left: false };
    handle.publishBounds(bounds({ mode: 'past' }));
    handle.publishInput('past', held);
    handle.stopWindow('past');
    handle.stopWindow('past');
    handle.publishInput('past', held);
    worker.receive({ type: 'tick' });
    assert.equal(worker.terminated, 0, 'the worker must survive until queued input has drained');
    assert.deepEqual(worker.messages.map(message => message.type), ['init', 'bounds', 'input', 'stop']);
    const core = createHeartbeatCore({
      intervalMs: 500, now: () => 100,
      send: message => sent.push(structuredClone(message)),
      schedule: () => 1, cancel: () => {}, tick: assert.fail,
      close() {
        assert.deepEqual(sent.at(-1), { type: 'INPUT_STATE', source: 'past', payload: empty });
        assert.equal(worker.terminated, 0, 'release is sent before the close acknowledgement');
        worker.receive({ type: 'closed' });
      },
    });
    for (const command of worker.messages) {
      await Promise.resolve();
      assert.equal(worker.terminated, 0);
      if (command.type === 'bounds') core.publishBounds(command.bounds);
      else if (command.type === 'input') core.publishInput(command.source, command.input);
      else if (command.type === 'stop') core.stopWindow(command.mode);
    }
    assert.deepEqual(sent, [
      { type: 'WINDOW_BOUNDS', payload: bounds({ mode: 'past' }) },
      { type: 'INPUT_STATE', source: 'past', payload: held },
      { type: 'INPUT_STATE', source: 'past', payload: empty },
    ]);
    assert.equal(worker.terminated, 1);
    assert.equal(worker.listenerCount(), 0);
  });

  test('absent workers and constructor failures are explicit without starting window timers', () => {
    const options = { intervalMs: 500, onError: assert.fail, onTick: assert.fail };
    Reflect.deleteProperty(globalThis, 'Worker');
    assert.throws(() => createWorkerHeartbeat(options), /Web Worker support/);
    Object.defineProperty(globalThis, 'Worker', { value: FakeWorker, configurable: true });
    FakeWorker.constructorError = new Error('Worker creation blocked');
    assert.throws(() => createWorkerHeartbeat(options), /creation blocked/);
    assert.equal(FakeWorker.instances.length, 0);
  });

  test('failed initialization post cleans up the partially created worker', () => {
    FakeWorker.initialPostError = new Error('Initialization post failed');
    assert.throws(() => createWorkerHeartbeat({ intervalMs: 500, onError: assert.fail, onTick: assert.fail }), /post failed/);
    assert.equal(FakeWorker.instances[0].terminated, 1);
    assert.equal(FakeWorker.instances[0].listenerCount(), 0);
  });

  test('later post failures notify the owner, terminate the worker, and throw', () => {
    const errors: Error[] = [];
    const handle = createWorkerHeartbeat({ intervalMs: 500, onError: error => errors.push(error), onTick: assert.fail });
    const worker = FakeWorker.instances[0];
    worker.postError = new Error('Bounds post failed');
    assert.throws(() => handle.publishBounds(bounds()), /Bounds post failed/);
    assert.equal(errors.length, 1);
    assert.equal(worker.terminated, 1);
    assert.equal(worker.listenerCount(), 0);
  });

  for (const eventType of ['error', 'messageerror', 'worker-error'] as const) {
    test(`asynchronous ${eventType} cleans up and reports exactly once`, () => {
      const errors: Error[] = [];
      const handle = createWorkerHeartbeat({ intervalMs: 500, onError: error => errors.push(error), onTick: assert.fail });
      const worker = FakeWorker.instances[0];
      const event = Object.assign(new Event(eventType, { cancelable: true }), { message: 'Worker startup failed' });
      if (eventType === 'worker-error') worker.receive({ type: 'error', message: 'Worker timer failed' });
      else worker.dispatchEvent(event);
      worker.receive({ type: 'error', message: 'Late failure' });
      handle.dispose();
      assert.equal(errors.length, 1);
      assert.equal(worker.terminated, 1);
      assert.equal(worker.listenerCount(), 0);
    });
  }

  test('a failing housekeeping callback terminates without acknowledging another tick', () => {
    const errors: Error[] = [];
    createWorkerHeartbeat({ intervalMs: 500, onError: error => errors.push(error), onTick() { throw new Error('Housekeeping failed'); } });
    const worker = FakeWorker.instances[0];
    worker.receive({ type: 'tick' });
    assert.equal(errors.length, 1);
    assert.equal(errors[0].message, 'Housekeeping failed');
    assert.equal(worker.terminated, 1);
    assert.deepEqual(worker.messages.map(message => message.type), ['init']);
  });
});
