import { CHANNEL_NAME } from '../shared/protocol';
import { getSyncTimestamp } from './clock';
import { createHeartbeatCore } from './heartbeatCore';
import type { HeartbeatCore } from './heartbeatCore';
import type { HeartbeatCommand, HeartbeatEvent } from './heartbeat';

// A narrow interface avoids mixing the application's DOM and worker global libraries.
interface HeartbeatWorkerScope {
  onmessage: ((event: MessageEvent<HeartbeatCommand>) => void) | null;
  postMessage(message: HeartbeatEvent): void;
  setInterval(callback: () => void, intervalMs: number): number;
  clearInterval(timer: number): void;
  close(): void;
}

const scope = globalThis as unknown as HeartbeatWorkerScope;
let channel: BroadcastChannel | undefined;
let core: HeartbeatCore | undefined;

function close() {
  channel?.close();
  scope.postMessage({ type: 'closed' });
  scope.close();
}

function run(callback: () => void) {
  try { callback(); }
  catch (error) {
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    if (core) core.dispose(); else close();
  }
}

scope.onmessage = event => run(() => {
  const message = event.data;
  if (message.type === 'init') {
    if (core) throw new Error('Heartbeat worker has already been initialized.');
    channel = new BroadcastChannel(CHANNEL_NAME);
    core = createHeartbeatCore({
      intervalMs: message.intervalMs,
      send: value => channel!.postMessage(value),
      now: getSyncTimestamp,
      schedule: (callback, intervalMs) => scope.setInterval(() => run(callback), intervalMs),
      cancel: timer => scope.clearInterval(timer),
      tick: () => scope.postMessage({ type: 'tick' }),
      close,
    });
    return;
  }
  if (!core) throw new Error('Heartbeat worker has not been initialized.');
  if (message.type === 'bounds') core.publishBounds(message.bounds);
  else if (message.type === 'input') core.publishInput(message.source, message.input);
  else if (message.type === 'ack') core.acknowledgeTick();
  else if (message.type === 'close') core.closeWindow(message.mode);
  else if (message.type === 'stop') core.stopWindow(message.mode);
});
