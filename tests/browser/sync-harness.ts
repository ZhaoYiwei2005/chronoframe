import { formatSyncDebugState, getSyncTimestamp, launchAllWindows, launchWindow, startSync, SyncChannel } from '../../src/sync';
import type { SyncHandle } from '../../src/sync';
import type { InputState, WindowBounds, WorldSnapshot } from '../../src/shared/protocol';
import type { TimelineMode } from '../../src/shared/types';

const modes: TimelineMode[] = ['present', 'past', 'future'];
const params = new URLSearchParams(location.search);
const rawMode = params.get('mode');
const mode = modes.includes(rawMode as TimelineMode) ? rawMode as TimelineMode : null;
const levelId = params.get('levelId') ?? 'sync-harness';
const title = document.querySelector<HTMLHeadingElement>('#title')!;
const notice = document.querySelector<HTMLElement>('#notice')!;
const summary = document.querySelector<HTMLElement>('#summary')!;
const debug = document.querySelector<HTMLElement>('#debug')!;
const canvas = document.querySelector<HTMLCanvasElement>('#canvas')!;
const context = canvas.getContext('2d')!;
const peers = new Map<TimelineMode, { bounds: WindowBounds; receivedAt: number }>();
const observedInputs = new Map<TimelineMode, InputState>();
const forwarded = { past: 0, future: 0 };
const observer = new SyncChannel();
let handle: SyncHandle | undefined;
let latest: WorldSnapshot | null = null;
let receivedSnapshots = 0;
let publishedSnapshots = 0;
let localPresses = 0;
let jumps = 0;
let resets = 0;
let previousJump = false;
let previousRestart = false;
let disposed = false;
let frame = 0;
let x = 160;
let y = 240;
let worldTime = 0;
const cleanups: Array<() => void> = [];

function on(element: EventTarget, event: string, callback: EventListener) {
  element.addEventListener(event, callback);
  cleanups.push(() => element.removeEventListener(event, callback));
}
function activeModes(): TimelineMode[] {
  const now = getSyncTimestamp();
  const active = new Set<TimelineMode>(handle ? Object.keys(handle.getWindows()) as TimelineMode[] : []);
  for (const [peer, record] of peers) {
    if (now - record.receivedAt < 3000) active.add(peer);
    else peers.delete(peer);
  }
  return [...active];
}
function resetMarker() {
  x = 160; y = 240; worldTime = 0; resets += 1;
}

on(document.querySelector('#toggle-overlay')!, 'click', () => {
  const compact = document.querySelector('main')!.classList.toggle('compact');
  document.querySelector('#toggle-overlay')!.textContent = compact ? 'Show diagnostics' : 'Hide diagnostics for alignment';
});

const unsubscribe = observer.subscribe(message => {
  if (message.type === 'WINDOW_BOUNDS') peers.set(message.payload.mode, { bounds: message.payload, receivedAt: getSyncTimestamp() });
  if (message.type === 'WINDOW_CLOSED') { peers.delete(message.mode); observedInputs.delete(message.mode); }
  if (message.type === 'INPUT_STATE' && message.source !== 'present') {
    const old = observedInputs.get(message.source);
    if (Object.keys(message.payload).some(key => message.payload[key as keyof InputState] && !old?.[key as keyof InputState])) {
      forwarded[message.source] += 1;
    }
    observedInputs.set(message.source, message.payload);
  }
  if (!mode && message.type === 'WORLD_SNAPSHOT') { latest = message.payload; receivedSnapshots += 1; }
});

if (mode) {
  document.title = `${mode.toUpperCase()} — P1 Sync Harness`;
  title.textContent = `${mode.toUpperCase()} · P1 Sync Harness`;
  handle = startSync(mode, {
    onSnapshot(snapshot) { latest = snapshot; receivedSnapshots += 1; },
    onResetLevel() { if (mode === 'present') resetMarker(); },
    onLoadLevel() { if (mode === 'present') resetMarker(); },
  });
  // Registered after the tracker: only accepted, default-prevented gameplay keys count.
  on(window, 'keydown', event => { if (event.defaultPrevented && !(event as KeyboardEvent).repeat) localPresses += 1; });
} else {
  canvas.hidden = true;
  title.textContent = 'HUB · P1 Sync Harness';
}

on(document.querySelector('#launch-all')!, 'click', () => {
  const result = launchAllWindows(levelId, { activeModes: activeModes() });
  notice.textContent = `Opened/active: ${result.opened.join(', ') || 'none'}. Blocked: ${result.blocked.join(', ') || 'none'}.`;
});
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-launch]')) {
  on(button, 'click', () => {
    const requested = button.dataset.launch as TimelineMode;
    const opened = launchWindow(requested, levelId, { activeModes: activeModes() });
    notice.textContent = `${requested}: ${opened ? 'opened or already active' : 'blocked — retry this button after allowing pop-ups'}.`;
  });
}
on(document.querySelector('#reset')!, 'click', () => {
  if (handle) handle.sendResetLevel(); else observer.send({ type: 'RESET_LEVEL' });
});
on(document.querySelector('#close')!, 'click', () => window.close());

const physics = window.setInterval(() => {
  if (disposed || mode !== 'present' || !handle) return;
  const input = handle.getInput();
  x += (Number(input.right) - Number(input.left)) * 3;
  if (input.jump && !previousJump) { jumps += 1; y = y === 240 ? 190 : 240; }
  if (input.restart && !previousRestart) resetMarker();
  previousJump = input.jump;
  previousRestart = input.restart;
  worldTime += 1 / 60;
  const bounds = handle.getMyBounds();
  latest = {
    levelId, worldTime, worldAnchor: { x: bounds.viewportX, y: bounds.viewportY },
    echo: { x, y, vx: 0, vy: 0, facing: 1, grounded: true, dead: false },
    eventLog: [], activeTutorialId: null, levelCleared: false,
  };
  handle.publishSnapshot(latest);
  publishedSnapshots += 1;
}, 1000 / 60);

function draw() {
  if (disposed) return;
  if (mode && handle) {
    const ratio = devicePixelRatio || 1;
    const width = innerWidth; const height = innerHeight;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (latest) {
      const bounds = handle.getMyBounds();
      const dx = latest.worldAnchor.x - bounds.viewportX; const dy = latest.worldAnchor.y - bounds.viewportY;
      context.translate(dx, dy);
      context.strokeStyle = '#376070'; context.lineWidth = 1;
      for (let n = -2000; n <= 2000; n += 40) {
        context.beginPath(); context.moveTo(n, -2000); context.lineTo(n, 2000); context.stroke();
        context.beginPath(); context.moveTo(-2000, n); context.lineTo(2000, n); context.stroke();
      }
      context.strokeStyle = '#ffffff'; context.lineWidth = 2;
      context.beginPath(); context.moveTo(340, 280); context.lineTo(380, 280);
      context.moveTo(360, 260); context.lineTo(360, 300); context.stroke();
      context.fillStyle = mode === 'past' ? '#ffcc70' : mode === 'future' ? '#cb9aff' : '#6cecff';
      context.fillRect(latest.echo.x - 9, latest.echo.y - 9, 18, 18);
      context.fillText('Shared crosshair (360, 280)', 385, 284);
    }
  }
  frame = requestAnimationFrame(draw);
}
frame = requestAnimationFrame(draw);

const diagnostics = window.setInterval(() => {
  const online = activeModes();
  summary.textContent = `Mode: ${mode ?? 'hub'} | Online: ${online.join(', ') || 'none'} | Missing: ${modes.filter(peer => !online.includes(peer)).join(', ') || 'none'}\n`
    + `Snapshots received: ${receivedSnapshots} | Published: ${publishedSnapshots} | Time: ${latest?.worldTime.toFixed(2) ?? 'waiting'}\n`
    + `Marker: ${latest ? `${latest.echo.x}, ${latest.echo.y}` : 'waiting'} | Local accepted presses: ${localPresses}\n`
    + `Forwarded action edges: past ${forwarded.past}, future ${forwarded.future} | Jumps: ${jumps} | Resets: ${resets}`;
  debug.textContent = handle ? formatSyncDebugState(handle.getDebugState()) : 'Hub observes peers without acting as a game window.';
}, 100);

function dispose() {
  if (disposed) return;
  disposed = true;
  clearInterval(physics); clearInterval(diagnostics); cancelAnimationFrame(frame);
  for (const cleanup of cleanups) cleanup();
  handle?.dispose(); unsubscribe(); observer.close();
}
on(window, 'pagehide', dispose);
(import.meta as ImportMeta & { hot?: { dispose(callback: () => void): void } }).hot?.dispose(dispose);
