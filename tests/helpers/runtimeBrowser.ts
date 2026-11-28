import type { SyncMessage, WindowBounds } from '../../src/shared/protocol';
import type { HeartbeatHandle, HeartbeatOptions } from '../../src/sync/heartbeat';

export class TrackedTarget extends EventTarget {
  private listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    if (listener) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(listener);
    }
    super.addEventListener(type, listener, options);
  }
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
    if (listener) this.listeners.get(type)?.delete(listener);
    super.removeEventListener(type, listener, options);
  }
  listenerCount() { return [...this.listeners.values()].reduce((sum, entries) => sum + entries.size, 0); }
}

export class TestTransport {
  sent: SyncMessage[] = [];
  trace: string[] = [];
  listeners = new Set<(message: SyncMessage) => void>();
  closeCalls = 0;
  send(message: SyncMessage) {
    if (this.closeCalls) throw new Error('Send after close');
    this.trace.push(`send:${message.type}`);
    this.sent.push(structuredClone(message));
  }
  subscribe(handler: (message: SyncMessage) => void) {
    this.trace.push('subscribe');
    this.listeners.add(handler);
    return () => { this.trace.push('unsubscribe'); this.listeners.delete(handler); };
  }
  close() { this.trace.push('close'); this.closeCalls += 1; }
  receive(message: SyncMessage) {
    for (const listener of [...this.listeners]) listener(structuredClone(message));
  }
  ofType<T extends SyncMessage['type']>(type: T) {
    return this.sent.filter((message): message is Extract<SyncMessage, { type: T }> => message.type === type);
  }
}

export class RuntimeBrowser {
  readonly origin = 1_700_000_000_000;
  elapsed = 0;
  focused = true;
  readonly window = Object.assign(new TrackedTarget(), {
    screenX: 100, screenY: 200, outerWidth: 816, innerWidth: 800, outerHeight: 680, innerHeight: 600,
  });
  readonly document = Object.assign(new TrackedTarget(), { hidden: false, hasFocus: () => this.focused });
  readonly frames = new Map<number, FrameRequestCallback>();
  readonly intervals = new Map<number, { callback: () => void; delay: number; due: number }>();
  readonly workerIntervals = new Map<number, { callback: () => void; delay: number; due: number }>();
  readonly pendingWorkerTicks = new Set<() => void>();
  mainThreadPaused = false;
  private originals = new Map<string, PropertyDescriptor | undefined>();
  private nextId = 1;

  install() {
    const requestFrame = (callback: FrameRequestCallback) => {
      const id = this.nextId++;
      this.frames.set(id, callback);
      return id;
    };
    const cancelFrame = (id: number) => { this.frames.delete(id); };
    const setInterval = (callback: () => void, delay: number) => {
      const id = this.nextId++;
      this.intervals.set(id, { callback, delay, due: this.elapsed + delay });
      return id;
    };
    const clearInterval = (id: number) => { this.intervals.delete(id); };
    Object.assign(this.window, { requestAnimationFrame: requestFrame, cancelAnimationFrame: cancelFrame, setInterval, clearInterval });
    const globals = {
      window: this.window,
      document: this.document,
      performance: { timeOrigin: this.origin, now: () => this.elapsed },
      requestAnimationFrame: requestFrame,
      cancelAnimationFrame: cancelFrame,
      setInterval,
      clearInterval,
    };
    for (const [name, value] of Object.entries(globals)) {
      this.originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
      Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
    }
  }

  restore() {
    for (const [name, descriptor] of this.originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }

  createHeartbeat(transport: TestTransport, options: HeartbeatOptions): HeartbeatHandle {
    let bounds: WindowBounds | null = null;
    let disposed = false;
    const id = this.nextId++;
    const deliverTick = () => {
      this.pendingWorkerTicks.delete(deliverTick);
      if (!disposed) options.onTick();
    };
    const publish = () => {
      if (bounds) transport.send({ type: 'WINDOW_BOUNDS', payload: { ...bounds, aliveAt: this.origin + this.elapsed } });
    };
    this.workerIntervals.set(id, {
      delay: options.intervalMs, due: this.elapsed + options.intervalMs,
      callback: () => {
        publish();
        if (this.mainThreadPaused) this.pendingWorkerTicks.add(deliverTick);
        else deliverTick();
      },
    });
    const dispose = () => {
      disposed = true;
      this.workerIntervals.delete(id);
      this.pendingWorkerTicks.delete(deliverTick);
    };
    return {
      publishBounds(next) { if (!disposed) { bounds = { ...next }; publish(); } },
      publishInput(source, input) {
        if (!disposed) transport.send({ type: 'INPUT_STATE', source, payload: { ...input } });
      },
      dispose,
      stopWindow(mode) {
        if (disposed) return;
        dispose();
        if (mode !== 'present') transport.send({
          type: 'INPUT_STATE', source: mode,
          payload: { left: false, right: false, jump: false, restart: false },
        });
      },
      closeWindow(mode) {
        if (disposed) return;
        dispose();
        transport.send({ type: 'WINDOW_CLOSED', mode });
      },
    };
  }

  resumeMainThread() {
    this.mainThreadPaused = false;
    for (const tick of [...this.pendingWorkerTicks]) tick();
  }

  advanceTo(target: number) {
    if (target < this.elapsed) throw new Error('Clock cannot move backwards');
    for (;;) {
      const timers = new Map([...this.intervals, ...this.workerIntervals]);
      const next = [...timers.entries()].filter(([, timer]) => timer.due <= target)
        .sort((a, b) => a[1].due - b[1].due)[0];
      if (!next) break;
      const [id, timer] = next;
      this.elapsed = timer.due;
      timer.due += timer.delay;
      if (this.intervals.has(id) || this.workerIntervals.has(id)) timer.callback();
    }
    this.elapsed = target;
  }

  frameAt(target: number) {
    this.advanceTo(target);
    const callbacks = [...this.frames.entries()];
    for (const [id] of callbacks) this.frames.delete(id);
    for (const [, callback] of callbacks) callback(this.elapsed);
  }

  key(type: 'keydown' | 'keyup', code: string) {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { code, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false });
    this.window.dispatchEvent(event);
  }
}
