import type { InputState, WindowBounds } from '../shared/protocol';
import type { TimelineMode } from '../shared/types';

export interface HeartbeatOptions {
  intervalMs: number;
  onTick(): void;
  onError(error: Error): void;
}

export interface HeartbeatHandle {
  publishBounds(bounds: WindowBounds): void;
  publishInput(source: TimelineMode, input: InputState): void;
  /** Stops immediately without announcing window closure. */
  dispose(): void;
  /** Queues an ordered closure; do not dispose until the worker acknowledges it. */
  closeWindow(mode: TimelineMode): void;
  /** Releases lens input before stopping, without announcing window closure. */
  stopWindow(mode: TimelineMode): void;
}

export type HeartbeatCommand =
  | { type: 'init'; intervalMs: number }
  | { type: 'bounds'; bounds: WindowBounds }
  | { type: 'input'; source: TimelineMode; input: InputState }
  | { type: 'ack' }
  | { type: 'stop'; mode: TimelineMode }
  | { type: 'close'; mode: TimelineMode };

export type HeartbeatEvent =
  | { type: 'tick' }
  | { type: 'closed' }
  | { type: 'error'; message: string };

const asError = (error: unknown): Error => error instanceof Error ? error : new Error(String(error));

/** Requires a worker; failures are surfaced instead of falling back to a window timer. */
export function createWorkerHeartbeat(options: HeartbeatOptions): HeartbeatHandle {
  if (!Number.isFinite(options.intervalMs) || options.intervalMs <= 0) {
    throw new RangeError('Heartbeat interval must be positive and finite.');
  }
  if (typeof Worker !== 'function') throw new Error('Sync heartbeats require Web Worker support.');
  const worker = new Worker(new URL('./heartbeat.worker.ts', import.meta.url), { type: 'module' });
  let state: 'active' | 'closing' | 'disposed' = 'active';

  function dispose() {
    if (state === 'disposed') return;
    state = 'disposed';
    worker.removeEventListener('message', onMessage);
    worker.removeEventListener('error', onError);
    worker.removeEventListener('messageerror', onMessageError);
    worker.terminate();
  }

  function fail(error: unknown) {
    if (state === 'disposed') return;
    dispose();
    options.onError(asError(error));
  }

  function post(command: HeartbeatCommand, reportError = true) {
    try { worker.postMessage(command); }
    catch (error) {
      if (reportError) fail(error); else dispose();
      throw error;
    }
  }

  function onMessage(event: MessageEvent<HeartbeatEvent>) {
    if (state === 'disposed') return;
    const message = event.data;
    if (message.type === 'closed') { dispose(); return; }
    if (message.type === 'error') { fail(new Error(message.message)); return; }
    if (message.type !== 'tick' || state !== 'active') return;
    try {
      options.onTick();
      if (state === 'active') worker.postMessage({ type: 'ack' } satisfies HeartbeatCommand);
    } catch (error) { fail(error); }
  }

  function onError(event: ErrorEvent) {
    event.preventDefault();
    fail(event.error ?? new Error(event.message || 'Heartbeat worker failed.'));
  }

  function onMessageError() { fail(new Error('Heartbeat worker message could not be decoded.')); }

  try {
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.addEventListener('messageerror', onMessageError);
    post({ type: 'init', intervalMs: options.intervalMs }, false);
  } catch (error) { dispose(); throw error; }

  return {
    publishBounds(bounds) {
      if (state === 'active') post({ type: 'bounds', bounds });
    },
    publishInput(source, input) {
      if (state === 'active') post({ type: 'input', source, input });
    },
    closeWindow(mode) {
      if (state !== 'active') return;
      state = 'closing';
      post({ type: 'close', mode });
    },
    stopWindow(mode) {
      if (state !== 'active') return;
      state = 'closing';
      post({ type: 'stop', mode });
    },
    dispose,
  };
}
