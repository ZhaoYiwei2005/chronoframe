# P1 Sync Integration Guide

This guide describes the Milestone 1 integration for P2 and P4. P1's public entry point is `src/sync/index.ts`. After rebasing onto `main` at `e56a42a`, P2 provides `createInitialSnapshot`, `createPhysicsState`, and `stepPhysics` in `src/engine/physics.ts`, plus `renderFrame` in `src/engine/renderer.ts`. P4 has confirmed the loop contract in [ui-story-requests.md](./ui-story-requests.md). `GameViewport` still needs wiring; `loadLevel` and `resetLevel` below are integration callbacks, not exported engine methods.

## P4: Launching and Reopening Windows

Call the launch functions synchronously from a real button click handler. Do not await asynchronous work before `window.open`:

```ts
import { launchAllWindows, launchWindow } from '../sync';
import type { TimelineMode } from '../shared/types';

function handleLaunch(levelId: string) {
  const result = launchAllWindows(levelId);
  setBlockedModes(result.blocked); // Display these modes in PopupHelpBanner.
}

function handleReopen(mode: TimelineMode, levelId: string) {
  const sync = syncRef.current;
  if (!sync) return;
  const activeModes = Object.keys(sync.getWindows()) as TimelineMode[];
  const opened = launchWindow(mode, levelId, { activeModes });
  if (!opened) setBlockedModes([mode]);
}
```

`LaunchResult.opened` includes successfully opened windows and windows already known to be online. An existing live local handle is focused without navigating it. A local handle confirmed closed overrides stale `activeModes`. If no local handle exists, `activeModes` can skip the browser call; otherwise `window.open('', name, features)` reacquires the named window without navigation. Only an accessible `about:blank` target without a pending-launch marker is initialized. Loaded or unreadable targets are preserved, and the target-side marker protects an initial navigation that has not committed yet. `forceReload: true` explicitly navigates the window again and must not be used for ordinary recovery. To change levels, call `sync.sendLoadLevel(levelId)`.

Refreshing the Hub loses its local window handles, but safe named-window reacquisition also works before the first heartbeat or after a registry entry expires. P4 should maintain a read-only online-window registry through `SyncChannel` for status and to avoid unnecessary browser calls: subscribe to `WINDOW_BOUNDS` and `WINDOW_CLOSED`, and remove expired entries. Pass known modes as `activeModes`; their absence is not proof of physical closure. Do not call `startSync('present')` in the Hub, because that would claim the game's PRESENT identity. Named-window reuse is limited to browsing contexts the browser allows the launcher to target; independent sessions remain outside the MVP contract.

Generated URLs preserve the current origin and pathname and include `mode` and `levelId`. On the first PRESENT launch, P4 reads `levelId` and passes it to P2 for initialization; the default level is `level-0`, the tutorial using PRESENT and PAST with FUTURE disabled. Disabled modes are omitted from launch-all and rejected by individual launch calls for that level. Enabled lenses display a waiting state until the first snapshot instead of starting their own games.

## P4: GameViewport Lifecycle

Create one sync runtime per game window. Keep the `loadLevel` and `resetLevel` callback references below stable so that React renders do not recreate the sync instance.

```ts
import { startSync } from '../sync';
import type { SyncHandle } from '../sync';
import type { TimelineMode } from '../shared/types';
import type { WorldSnapshot } from '../shared/protocol';

const syncRef = useRef<SyncHandle | null>(null);
const latestSnapshotRef = useRef<WorldSnapshot | null>(null);

useEffect(() => {
  latestSnapshotRef.current = null;
  const handle = startSync(mode, {
    onSnapshot(snapshot) {
      latestSnapshotRef.current = snapshot; // Called only when PAST or FUTURE receives a snapshot.
    },
    onLoadLevel(levelId) {
      if (mode === 'present') loadLevel(levelId);
    },
    onResetLevel() {
      if (mode === 'present') resetLevel();
    },
    onWindowsChange(windows) {
      setActiveModes(Object.keys(windows) as TimelineMode[]);
    },
  });
  syncRef.current = handle;
  return () => {
    syncRef.current = null;
    handle.dispose();
  };
}, [mode, loadLevel, resetLevel]);
```

`dispose()` stops the runtime's loop and listeners, then queues an ordered worker shutdown that stops its timer and drains a final empty input for lenses before closing. It is safe to call repeatedly and does not broadcast `WINDOW_CLOSED`, so React StrictMode's mount checks do not report a false window closure. The worker is terminated after acknowledgement, rather than before the queued key release can be sent. Actual `pagehide` instead requests an ordered, best-effort `WINDOW_CLOSED` after input release and stops the heartbeat before that message.

Pass `StartSyncOptions.isInputEnabled(source)` to apply the current level's window policy. `GameViewport` resolves it with `isWindowEnabled(levelRef.current, source)`. Disabled windows remain connected for snapshots and later level changes, while their held keys and pending jump/restart edges are cleared. Re-enabling a lens requires a fresh key press.

### Worker Heartbeats and Recovery

Every game runtime creates a module Worker. The Worker owns all `WINDOW_BOUNDS` transmissions and lens `INPUT_STATE` messages on one `BroadcastChannel`, preserving bounds/input/departure order. Its own 500ms timer broadcasts cached geometry with a fresh `aliveAt`, without waiting for the main thread. Main-thread movement/focus/resize sampling sends new geometry to the Worker. A worker heartbeat proves communication liveness, not fresh geometry or advancing physics while the main thread is stalled.

The Worker coalesces housekeeping notifications to at most one unacknowledged tick. Main-thread housekeeping removes stale peers and replays cached snapshots; it does not send a duplicate heartbeat. After a detected local scheduling gap or a `resume` event, expiry receives one `staleTimeoutMs` grace period to allow queued peer messages to arrive. Repeated slow callbacks do not slide the same deadline indefinitely. Explicit closure remains immediate, and timeout never broadcasts `WINDOW_CLOSED` or permits reloading an existing named window.

Worker creation failures throw and release partially created resources. Asynchronous failures stop the runtime and call optional `StartSyncOptions.onError`; without a callback, the error is surfaced. There is no silent main-thread timer fallback. Tests using `createTransport` should also inject `createHeartbeat` to keep both message senders on their test transport. `HeartbeatHandle` and `HeartbeatOptions` are exported as types from `src/sync/index.ts`.

Workers can still be suspended with the page, so frozen/discarded pages or system sleep cannot guarantee continuous heartbeats. On recovery, bounds restore membership; the launcher preserves any existing window regardless of its timeout status. See [Chromium's freezing model](https://chromium.googlesource.com/chromium/src/+/main/third_party/blink/renderer/core/execution_context/PausingAndFreezing.md).

`onWindowsChange` fires only when online membership changes and is suitable for a missing-window notice in React. Position updates do not trigger React state updates every frame; P2 reads `getWindows()` directly on each physics step. A temporarily missing or stale PRESENT leaves lenses in a waiting/reopen state without transferring authority. On an explicit PRESENT `WINDOW_CLOSED` message, `GameViewport` asks PAST and FUTURE to close through `window.close()`; browser restrictions can prevent a manually opened tab from closing.

### P4 Loop and Availability Coordination

P4's latest interface requests confirm that `startViewportLoop` owns gameplay scheduling, `GameViewport` wires P1/P2 callbacks, and cleanup disposes the loop before sync. P4 also accepts pausing physics while PRESENT is hidden. A UI wrapper should own those handles without adding a second physics or snapshot-publication loop.

Use `onWindowsChange` / `getMissingModes` as the availability source. Defaults remain a 500ms heartbeat and a 3000ms temporary-unavailability threshold; `WINDOW_CLOSED` removes a peer immediately, and fresh `WINDOW_BOUNDS` restores it. A Hub observer must use the same expiry configuration. Cosmetic warnings must not introduce a separate authoritative timeout or treat silence as permanent closure. The Worker implementation addresses P4's open heartbeat request (#4).

For P4 request #8, a genuinely closed PRESENT starts a fresh level through `createInitialSnapshot(level, worldAnchor)` when the new viewport is initialized; there is no authority migration or persisted game snapshot. Retrying an existing PRESENT preserves its running state. This is the intended recovery contract; full GameViewport integration remains unverified.

## P2: Fixed Physics Steps, Input, and Snapshots

### Available GameViewport Loop Adapter

`startViewportLoop` is implemented in the P1 directory and exported by `src/sync/index.ts`. P2's merged `stepPhysics(snapshot, level, input, windows, dt, explicitState?)` accepts the adapter's fixed `1/60`-second timestep. GameViewport has not yet been wired to this adapter; automated engine/loop checks do not establish a playable Level 1.

| Responsibility | Owner | Contract |
| --- | --- | --- |
| Window positions, input forwarding, and heartbeats | `startSync` | Independent lifecycle; does not advance game time |
| Physics | PRESENT viewport loop | Fixed 1/60-second steps; reads `getInput` once per physics step |
| Snapshot publication | PRESENT viewport loop | Publishes the initial available snapshot, then only after frames with physics substeps |
| Rendering | Each viewport loop | Draws once per visible rAF; lenses only read the latest snapshot |
| Cleanup | P4 effect cleanup | Calls `loop.dispose` before `sync.dispose` |

```ts
import { startSync, startViewportLoop } from '../sync';
import { stepPhysics } from '../engine/physics';
import { renderFrame } from '../engine/renderer';
import { getLevelById } from '../levels';

// Inside the same effect: PRESENT state starts with createInitialSnapshot(level, worldAnchor).
// loadLevel/resetLevel replace that state; lenses wait for the authoritative snapshot.
let latestRemote: WorldSnapshot | null = null;
const sync = startSync(mode, {
  onSnapshot: snapshot => { latestRemote = snapshot; },
  onLoadLevel: id => { if (mode === 'present') loadLevel(id); },
  onResetLevel: () => { if (mode === 'present') resetLevel(); },
});
const loop = startViewportLoop({
  mode, sync,
  getSnapshot: () => mode === 'present' ? state : latestRemote,
  step: (input, windows, dt) => {
    state = stepPhysics(state, getLevelById(state.levelId), input, windows, dt);
  },
  render: (snapshot, bounds) => renderFrame(
    ctx, mode, getLevelById(snapshot.levelId), snapshot, bounds, sync.getWindows(),
  ),
  isPaused: () => paused,
});
return () => { loop.dispose(); sync.dispose(); };
```

When using this adapter, do not create a second physics loop or duplicate `publishSnapshot` calls outside it. P2 already detects jump/restart rising edges, records events, and updates tutorial state inside `stepPhysics`; pass raw sync input without adding a second edge filter. Resolve rendering configuration from each received `snapshot.levelId`, so a lens does not keep drawing the previous level after a load command. Window changes do not directly advance `worldTime`.

The loop waits for its first snapshot and publishes it once in PRESENT, even when initially paused. Subsequent frames publish only when physics advances, so 120Hz rendering does not cause duplicate 120Hz snapshot broadcasts. It stops physics and rendering while hidden and clears accumulated elapsed time when visibility returns. Catch-up is capped at five fixed steps per frame, with excess time discarded. Pausing stops physics but preserves rendering; the runtime continues heartbeats and cached snapshot replays. Disposing the loop does not dispose sync, so P4 explicitly owns both resources. An exception in a rendering or physics callback stops the loop and is rethrown.

The single-window API is available as `launchWindow(mode, levelId, options?) -> boolean`; calls with two arguments are supported. Button handlers must call it synchronously, and `false` means opening or initialization failed. Pass `activeModes` to skip known live windows; safe named-window reacquisition protects ordinary recovery when that registry is empty or expired.

Only PRESENT advances the game world. The following illustrates the adapter's responsibilities; do not run it as a second loop:

```ts
const windows = sync.getWindows();
const input = sync.getInput(); // Once per physics step; reading consumes pending edges.
snapshot = stepPhysics(snapshot, getLevelById(snapshot.levelId), input, windows, 1 / 60);
sync.publishSnapshot(snapshot);
```

- Simultaneous left/right input is already cancelled. `jump` and `restart` preserve held state and ensure that a quick press/release between frames is visible to the next read.
- P2's engine already detects rising edges: holding R continues to return `restart: true`, but `stepPhysics` resets only on the transition. Its optional `PhysicsTransientState` must be retained across steps, not recreated on every render.
- Do not call `getInput()` from rendering, the HUD, or a debug loop, because that would consume actions prematurely. Use `sync.getDebugState().input` for debugging; it does not clear pending edges.
- After a reset, do not treat an R key that is still held as a new press. Preserve or synchronize edge history until release. Keep a single, explicit input consumption point while waiting for physics to resume.
- P1 does not advance `worldTime`. `worldTime` and `WorldEvent.at` use simulation seconds, while window focus and heartbeats use `getSyncTimestamp()` milliseconds. Do not mix these time domains.
- `publishSnapshot()` is effective only in PRESENT. The runtime caches the latest snapshot, sends it to newly online windows, and replays it at a low rate while the scene is idle. PAST and FUTURE must not send received snapshots back.
- The runtime clones engine state once for its private cache. A custom `SyncTransport.send` must synchronously copy/serialize messages without mutating or retaining their payload, as `BroadcastChannel.postMessage` does. Idle replays follow `heartbeatIntervalMs` with up to 16ms of timing tolerance, capped at half the interval.

## P2: Coordinates and Overlap

Window bounds and desktop world coordinates both use CSS pixels. P2's `renderFrame` already sizes the canvas backing store and sets its DPR transform. P4 should CSS-size the canvas without changing `canvas.width`, `canvas.height`, or the transform; do not multiply window positions by `devicePixelRatio`.

```ts
import { resolveTimelineAt } from '../sync';
import { TIMELINE_OFFSET_SEC } from '../shared/types';

const desktopX = snapshot.worldAnchor.x + worldX;
const desktopY = snapshot.worldAnchor.y + worldY;
const owner = resolveTimelineAt(desktopX, desktopY, sync.getWindows());
const localTime = snapshot.worldTime + TIMELINE_OFFSET_SEC[owner];
```

P2 evaluates collisions at the time associated with `owner`. With `bounds = sync.getMyBounds()`, each window's rendering translation is `(snapshot.worldAnchor.x - bounds.viewportX, snapshot.worldAnchor.y - bounds.viewportY)`. This getter samples current geometry without broadcasting, avoiding dependence on the separate sync rAF's callback order. The merged engine preserves the supplied `worldAnchor`; it does not automatically follow PRESENT. Any moving-anchor policy must be applied explicitly and shared by all viewports.

Default coordinates estimate the height of browser chrome and can be adjusted with `setViewportCalibration({ offsetX, offsetY })`. Border clamping protects against side-docked DevTools, but bottom-docked DevTools still affect title-bar estimation; use a separate DevTools window during integration testing. Focus timestamps only approximate window stacking order, so keep PRESENT visible during device testing. Continuous keyboard input is not guaranteed while dragging a title bar.

## Validation and Supported Scope

```bash
node tests/run.mjs
npm run build
node tests/build-harness.mjs
```

The latest 2026-11-28 follow-up passed 140 automated tests after rebasing onto `main` at `e56a42a`. Coverage includes worker scheduling/shutdown, bounded resume grace, launcher recovery, and two tests using the real P2 engine through P1's fixed-step loop (movement/snapshots and held restart). The TypeScript + Vite build and standalone production harness build also passed; the latter verifies the emitted worker asset because the placeholder application does not yet import the runtime. See [P1_SYNC_VALIDATION.md](./P1_SYNC_VALIDATION.md) for browser evidence. **Full Level 1 and Windows integration remain unverified** and require P2/P4 integration. Automated regressions do not replace checks of real window positioning, popup permissions, or level completion.

The fixed channel supports one game on a single origin, with one window per mode. It does not support concurrent games or automatic PRESENT authority migration. Heartbeats target a 500ms interval, and the default expiration threshold is 3000ms. Background throttling can delay delivery; expiration means a peer is temporarily unavailable, and a new bounds message restores it.
