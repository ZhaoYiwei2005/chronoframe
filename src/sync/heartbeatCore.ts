import type { InputState, SyncMessage, WindowBounds } from '../shared/protocol';
import type { TimelineMode } from '../shared/types';

export interface HeartbeatCoreOptions {
  intervalMs: number;
  send(message: SyncMessage): void;
  now(): number;
  schedule(callback: () => void, intervalMs: number): number;
  cancel(timer: number): void;
  tick(): void;
  close(): void;
}

export interface HeartbeatCore {
  publishBounds(bounds: WindowBounds): void;
  publishInput(source: TimelineMode, input: InputState): void;
  acknowledgeTick(): void;
  closeWindow(mode: TimelineMode): void;
  stopWindow(mode: TimelineMode): void;
  dispose(): void;
}

/** Runs in the worker; broadcasting never waits for main-thread housekeeping. */
export function createHeartbeatCore(options: HeartbeatCoreOptions): HeartbeatCore {
  if (!Number.isFinite(options.intervalMs) || options.intervalMs <= 0) {
    throw new RangeError('Heartbeat interval must be positive and finite.');
  }
  let bounds: WindowBounds | null = null;
  let tickPending = false;
  let disposed = false;
  let timer: number | undefined;

  function sendBounds() {
    if (bounds) options.send({ type: 'WINDOW_BOUNDS', payload: { ...bounds, aliveAt: options.now() } });
  }

  function stop() {
    disposed = true;
    if (timer !== undefined) options.cancel(timer);
    bounds = null;
    tickPending = false;
  }

  timer = options.schedule(() => {
    if (disposed) return;
    sendBounds();
    if (!tickPending) {
      tickPending = true;
      options.tick();
    }
  }, options.intervalMs);

  return {
    publishBounds(next) {
      if (disposed) return;
      bounds = { ...next };
      sendBounds();
    },
    publishInput(source, input) {
      if (!disposed) options.send({ type: 'INPUT_STATE', source, payload: { ...input } });
    },
    acknowledgeTick() { tickPending = false; },
    closeWindow(mode) {
      if (disposed) return;
      stop();
      try { options.send({ type: 'WINDOW_CLOSED', mode }); }
      finally { options.close(); }
    },
    stopWindow(mode) {
      if (disposed) return;
      stop();
      try {
        if (mode !== 'present') {
          options.send({ type: 'INPUT_STATE', source: mode,
            payload: { left: false, right: false, jump: false, restart: false } });
        }
      } finally { options.close(); }
    },
    dispose() {
      if (disposed) return;
      stop();
      options.close();
    },
  };
}
