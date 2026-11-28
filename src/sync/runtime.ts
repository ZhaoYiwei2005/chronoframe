import type { TimelineMode } from '../shared/types';
import type { InputState, SyncMessage, WindowBounds, WorldSnapshot } from '../shared/protocol';
import { SyncChannel } from './channel';
import { getSyncTimestamp } from './clock';
import { createKeyboardTracker, EMPTY_INPUT, isInputStateEqual, mergeInputStates } from './input';
import type { KeyboardTracker } from './input';
import { getMyWindowBounds } from './windowManager';
import type { SyncDebugState } from './debug';
export type { SyncDebugState } from './debug';

export interface SyncTransport {
  send(message: SyncMessage): void;
  subscribe(handler: (message: SyncMessage) => void): () => void;
  close(): void;
}

export interface StartSyncOptions {
  onSnapshot?: (snapshot: WorldSnapshot) => void;
  onLoadLevel?: (levelId: string) => void;
  onResetLevel?: () => void;
  onWindowsChange?: (windows: Partial<Record<TimelineMode, WindowBounds>>) => void;
  staleTimeoutMs?: number;
  heartbeatIntervalMs?: number;
  createTransport?: () => SyncTransport;
}

export interface SyncHandle {
  getMyBounds(): WindowBounds;
  getWindows(): Partial<Record<TimelineMode, WindowBounds>>;
  getMissingModes(): TimelineMode[];
  /** Read once per physics step: consumes pending jump/restart edges. */
  getInput(): InputState;
  publishSnapshot(snapshot: WorldSnapshot): void;
  sendLoadLevel(levelId: string): void;
  sendResetLevel(): void;
  getDebugState(): SyncDebugState;
  dispose(): void;
}

const MODES: readonly TimelineMode[] = ['present', 'past', 'future'];
const isMode = (value: unknown): value is TimelineMode => MODES.includes(value as TimelineMode);

export function hasBoundsChanged(a: WindowBounds, b: WindowBounds): boolean {
  return a.viewportX !== b.viewportX || a.viewportY !== b.viewportY
    || a.width !== b.width || a.height !== b.height || a.focusedAt !== b.focusedAt;
}

function validBounds(bounds: WindowBounds): boolean {
  return !!bounds && isMode(bounds.mode)
    && [bounds.viewportX, bounds.viewportY, bounds.width, bounds.height, bounds.focusedAt, bounds.aliveAt]
      .every(Number.isFinite) && bounds.width >= 0 && bounds.height >= 0;
}

function validInput(input: InputState): boolean {
  return !!input && [input.left, input.right, input.jump, input.restart].every(value => typeof value === 'boolean');
}

/** A single same-origin game session, with PRESENT as the only snapshot producer. */
export function startSync(mode: TimelineMode, options: StartSyncOptions = {}): SyncHandle {
  const staleTimeoutMs = options.staleTimeoutMs ?? 3000;
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? 500;
  if (!isMode(mode) || ![staleTimeoutMs, heartbeatIntervalMs].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Sync requires a valid mode and positive finite timing options.');
  }
  const targetWindow = window;
  const targetDocument = document;
  const transport = options.createTransport?.() ?? new SyncChannel();
  const windows: Partial<Record<TimelineMode, WindowBounds>> = {};
  const lastSeenLocalAt = new Map<TimelineMode, number>();
  const inputBySource = new Map<TimelineMode, InputState>();
  // Keeping edges by source lets stale peers be removed without losing other input.
  const pendingEdges = new Map<TimelineMode, { jump: boolean; restart: boolean }>();
  const queuedMessages: SyncMessage[] = [];
  let focusedAt = 0;
  let myBounds: WindowBounds;
  let lastSentBounds: WindowBounds | null = null;
  let lastSentAt = -Infinity;
  let lastSnapshot: WorldSnapshot | null = null;
  let lastSnapshotAt: number | null = null;
  let lastSnapshotSentAt = -Infinity;
  let keyboard: KeyboardTracker | undefined;
  let frameId: number | undefined;
  let intervalId: number | undefined;
  let unsubscribe = () => {};
  let ready = false;
  let disposed = false;
  let disposing = false;

  function getWindows(): Partial<Record<TimelineMode, WindowBounds>> {
    const copy: Partial<Record<TimelineMode, WindowBounds>> = {};
    for (const peer of MODES) if (windows[peer]) copy[peer] = { ...windows[peer]! };
    return copy;
  }
  const getMissingModes = () => MODES.filter(peer => !windows[peer]);
  const notifyWindows = () => options.onWindowsChange?.(getWindows());

  function setInput(source: TimelineMode, next: InputState) {
    const previous = inputBySource.get(source) ?? EMPTY_INPUT;
    const pending = pendingEdges.get(source) ?? { jump: false, restart: false };
    pending.jump ||= next.jump && !previous.jump;
    pending.restart ||= next.restart && !previous.restart;
    if (pending.jump || pending.restart) pendingEdges.set(source, pending);
    inputBySource.set(source, { ...next });
  }

  function peekInput(): InputState {
    const input = mergeInputStates(inputBySource.values());
    for (const pending of pendingEdges.values()) {
      input.jump ||= pending.jump;
      input.restart ||= pending.restart;
    }
    return input;
  }

  function trySend(message: SyncMessage) {
    try { transport.send(message); } catch { /* Best effort during teardown. */ }
  }

  function onKeyboardChange(input: InputState) {
    if (disposed) return;
    setInput(mode, input);
    if (mode !== 'present') {
      const message: SyncMessage = { type: 'INPUT_STATE', source: mode, payload: { ...input } };
      if (disposing) trySend(message); else transport.send(message);
    }
  }

  function sampleBounds() {
    myBounds = getMyWindowBounds(mode, focusedAt);
    windows[mode] = myBounds;
  }

  function sendBounds(force: boolean) {
    if (disposed) return;
    sampleBounds();
    const now = getSyncTimestamp();
    if (force || (!lastSentBounds || hasBoundsChanged(myBounds, lastSentBounds)) && now - lastSentAt >= 16) {
      lastSentBounds = { ...myBounds };
      lastSentAt = now;
      transport.send({ type: 'WINDOW_BOUNDS', payload: { ...myBounds } });
    }
  }

  function forgetPeer(peer: TimelineMode): boolean {
    if (peer === mode) return false;
    const existed = !!windows[peer];
    delete windows[peer];
    lastSeenLocalAt.delete(peer);
    inputBySource.delete(peer);
    pendingEdges.delete(peer);
    return existed;
  }

  function sendCachedSnapshot() {
    if (disposed || mode !== 'present' || !lastSnapshot) return;
    lastSnapshotSentAt = getSyncTimestamp();
    transport.send({ type: 'WORLD_SNAPSHOT', payload: structuredClone(lastSnapshot) });
  }

  function handleControl(message: Extract<SyncMessage, { type: 'LOAD_LEVEL' | 'RESET_LEVEL' }>) {
    // Do not replay the old level while waiting for the engine's next publication.
    if (mode === 'present') { lastSnapshot = null; lastSnapshotAt = null; }
    if (message.type === 'LOAD_LEVEL') options.onLoadLevel?.(message.levelId);
    else options.onResetLevel?.();
  }

  function onMessage(message: SyncMessage) {
    if (disposed || !message || typeof message !== 'object') return;
    if (!ready) { queuedMessages.push(message); return; }
    switch (message.type) {
      case 'WINDOW_BOUNDS': {
        if (!validBounds(message.payload) || message.payload.mode === mode) return;
        const peer = message.payload.mode;
        const prevPeerFocusedAt = windows[peer]?.focusedAt ?? 0;
        const wasOnline = !!windows[peer];
        windows[peer] = { ...message.payload };
        lastSeenLocalAt.set(peer, getSyncTimestamp());
        if (mode === 'present' && message.payload.focusedAt > prevPeerFocusedAt) {
          if (!targetDocument.hasFocus()) clearLocalInput();
          for (const other of MODES) {
            if (other !== mode && other !== peer && inputBySource.has(other)) {
              inputBySource.set(other, { ...EMPTY_INPUT });
            }
          }
        }
        if (!wasOnline) {
          notifyWindows();
          sendCachedSnapshot();
        }
        break;
      }
      case 'WINDOW_CLOSED':
        if (isMode(message.mode) && forgetPeer(message.mode)) notifyWindows();
        break;
      case 'INPUT_STATE':
        if (mode === 'present' && isMode(message.source) && message.source !== mode
          && windows[message.source] && validInput(message.payload)) setInput(message.source, message.payload);
        break;
      case 'WORLD_SNAPSHOT':
        if (mode !== 'present') {
          lastSnapshotAt = getSyncTimestamp();
          options.onSnapshot?.(structuredClone(message.payload));
        }
        break;
      case 'LOAD_LEVEL':
        if (typeof message.levelId === 'string') handleControl(message);
        break;
      case 'RESET_LEVEL':
        handleControl(message);
        break;
    }
  }

  function tick() {
    if (disposed) return;
    if (!targetDocument.hasFocus()) clearLocalInput();
    if (!targetDocument.hidden) sendBounds(false);
    if (!disposed) frameId = targetWindow.requestAnimationFrame(tick);
  }

  function heartbeat() {
    if (disposed) return;
    if (!targetDocument.hasFocus()) clearLocalInput();
    sendBounds(true);
    const now = getSyncTimestamp();
    let membershipChanged = false;
    for (const [peer, seenAt] of lastSeenLocalAt) {
      if (now - seenAt >= staleTimeoutMs) membershipChanged = forgetPeer(peer) || membershipChanged;
    }
    if (membershipChanged) notifyWindows();
    if (now - lastSnapshotSentAt >= 500) sendCachedSnapshot();
  }

  function onFocus() {
    if (disposed) return;
    focusedAt = getSyncTimestamp();
    if (mode === 'present') {
      for (const peer of MODES) {
        if (peer !== mode && inputBySource.has(peer)) {
          inputBySource.set(peer, { ...EMPTY_INPUT });
        }
      }
    }
    sendBounds(true);
  }

  function clearLocalInput() {
    keyboard?.clear();
    pendingEdges.delete(mode);
  }

  function onVisibility() {
    if (targetDocument.hidden) clearLocalInput();
    else sendBounds(true);
  }

  const onResize = () => sendBounds(true);

  function onPageHide() {
    if (disposed) return;
    disposing = true;
    const wasEmpty = isInputStateEqual(keyboard?.getState() ?? EMPTY_INPUT, EMPTY_INPUT);
    clearLocalInput();
    if (mode !== 'present' && wasEmpty) trySend({ type: 'INPUT_STATE', source: mode, payload: { ...EMPTY_INPUT } });
    trySend({ type: 'WINDOW_CLOSED', mode });
    dispose();
  }

  function dispose() {
    if (disposed) return;
    disposing = true;
    try { keyboard?.dispose(); } catch { /* Finish releasing all resources. */ }
    disposed = true;
    if (frameId !== undefined) targetWindow.cancelAnimationFrame(frameId);
    if (intervalId !== undefined) targetWindow.clearInterval(intervalId);
    targetWindow.removeEventListener('focus', onFocus);
    targetWindow.removeEventListener('blur', clearLocalInput);
    targetWindow.removeEventListener('resize', onResize);
    targetWindow.removeEventListener('pagehide', onPageHide);
    targetDocument.removeEventListener('visibilitychange', onVisibility);
    inputBySource.clear();
    pendingEdges.clear();
    lastSeenLocalAt.clear();
    queuedMessages.length = 0;
    for (const peer of MODES) delete windows[peer];
    lastSnapshot = null;
    try { unsubscribe(); } finally { transport.close(); }
  }

  try {
    unsubscribe = transport.subscribe(onMessage);
    focusedAt = targetDocument.hasFocus() ? getSyncTimestamp() : 0;
    sampleBounds();
    inputBySource.set(mode, { ...EMPTY_INPUT });
    keyboard = createKeyboardTracker(onKeyboardChange);
    targetWindow.addEventListener('focus', onFocus);
    targetWindow.addEventListener('blur', clearLocalInput);
    targetWindow.addEventListener('resize', onResize);
    targetWindow.addEventListener('pagehide', onPageHide);
    targetDocument.addEventListener('visibilitychange', onVisibility);
    ready = true;
    notifyWindows();
    sendBounds(true);
    for (const message of queuedMessages.splice(0)) onMessage(message);
    frameId = targetWindow.requestAnimationFrame(tick);
    intervalId = targetWindow.setInterval(heartbeat, heartbeatIntervalMs);
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    getMyBounds: () => ({ ...myBounds }),
    getWindows,
    getMissingModes,
    getInput() {
      const input = peekInput();
      pendingEdges.clear();
      return input;
    },
    publishSnapshot(snapshot) {
      if (disposed || mode !== 'present') return;
      lastSnapshot = structuredClone(snapshot);
      lastSnapshotAt = getSyncTimestamp();
      sendCachedSnapshot();
    },
    sendLoadLevel(levelId) {
      if (disposed) return;
      transport.send({ type: 'LOAD_LEVEL', levelId });
      if (mode === 'present') handleControl({ type: 'LOAD_LEVEL', levelId });
    },
    sendResetLevel() {
      if (disposed) return;
      transport.send({ type: 'RESET_LEVEL' });
      if (mode === 'present') handleControl({ type: 'RESET_LEVEL' });
    },
    getDebugState: () => ({
      mode, myBounds: { ...myBounds }, windows: getWindows(), missingModes: getMissingModes(),
      input: peekInput(), lastSnapshotAt,
    }),
    dispose,
  };
}
