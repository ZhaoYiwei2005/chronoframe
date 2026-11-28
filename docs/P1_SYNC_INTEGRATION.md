# P1 Sync Integration Guide

This guide describes the Milestone 1 integration for P2 and P4. P1 provides the sync modules and tests without changing the game engine or React views. The public entry point is `src/sync/index.ts`. P2 must supply the engine callbacks used in the examples; the examples do not imply that the existing engine already implements those methods.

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

`LaunchResult.opened` includes successfully opened windows and windows already known to be online. An existing local handle is focused without navigating it. Passing `activeModes` also protects windows opened by another context when the current page has no handle. `forceReload: true` explicitly navigates the window again and should not be used for ordinary recovery. To change levels, call `sync.sendLoadLevel(levelId)`.

Refreshing the Hub loses its local window handles. To support launching after a Hub refresh, P4 should maintain a read-only online-window registry through `SyncChannel`: subscribe to `WINDOW_BOUNDS` and `WINDOW_CLOSED`, and remove expired entries. After receiving heartbeats, pass that registry's modes as `activeModes`. Do not call `startSync('present')` in the Hub, because that would claim the game's PRESENT identity.

Generated URLs preserve the current origin and pathname and include `mode` and `levelId`. On the first PRESENT launch, P4 reads `levelId` and passes it to P2 for initialization; the default level is `level-1`. PAST and FUTURE display a waiting state until the first snapshot instead of starting their own games.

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

`dispose()` stops the runtime's loop, heartbeats, and listeners, clears held keys, and is safe to call repeatedly. It does not broadcast `WINDOW_CLOSED`, so React StrictMode's mount checks do not report a false window closure. The runtime handles actual page departure through `pagehide`.

`onWindowsChange` fires only when online membership changes and is suitable for a missing-window notice in React. Position updates do not trigger React state updates every frame; P2 reads `getWindows()` directly on each physics step. If PAST or FUTURE detects that PRESENT is missing, it should pause and prompt the user to reopen PRESENT rather than taking over authority.

## P2: Fixed Physics Steps, Input, and Snapshots

### Available GameViewport Loop Adapter

`startViewportLoop` is implemented in the P1 directory and exported by `src/sync/index.ts`. The following is the integration contract provided by P1. P2/P4 integration testing is still pending, and GameViewport has not yet been wired to this adapter.

| Responsibility | Owner | Contract |
| --- | --- | --- |
| Window positions, input forwarding, and heartbeats | `startSync` | Independent lifecycle; does not advance game time |
| Physics | PRESENT viewport loop | Fixed 1/60-second steps; reads `getInput` once per physics step |
| Snapshot publication | PRESENT viewport loop | Publishes the current engine state after this frame's substeps |
| Rendering | Each viewport loop | Draws once per visible rAF; lenses only read the latest snapshot |
| Cleanup | P4 effect cleanup | Calls `loop.dispose` before `sync.dispose` |

```ts
import { startSync, startViewportLoop } from '../sync';

// Use the same useEffect; P2 owns state and level. These variables do not add engine APIs.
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
    state = stepPhysics(state, level, input, windows, dt);
  },
  render: (snapshot, bounds) => renderFrame(ctx, mode, level, snapshot, bounds),
  isPaused: () => paused,
});
return () => { loop.dispose(); sync.dispose(); };
```

When using this adapter, do not create a second physics loop or duplicate `publishSnapshot` calls outside it. P2 remains responsible for detecting rising edges of jump/restart, recording events, and defining the `worldAnchor` policy. Window changes do not directly advance `worldTime`.

The loop waits for its first snapshot. It stops physics and rendering while hidden and clears accumulated elapsed time when visibility returns. Catch-up is capped at five fixed steps per frame, with excess time discarded. Pausing stops physics but preserves rendering; the runtime continues heartbeats and cached snapshot replays. Disposing the loop does not dispose sync, so P4 explicitly owns both resources. An exception in a rendering or physics callback stops the loop and is rethrown.

The single-window API is available as `launchWindow(mode, levelId, options?) -> boolean`; calls with two arguments are supported. Button handlers must call it synchronously, and `false` means the popup was blocked. Pass `activeModes` when reopening windows to avoid inadvertently navigating windows owned by another context.

Only PRESENT advances the game world. Read input once per physics step and publish a snapshot after physics completes:

```ts
const windows = sync.getWindows();
const input = sync.getInput(); // Once per physics step; reading consumes pending edges.
const jumpPressed = input.jump && !previousInput.jump;
const restartPressed = input.restart && !previousInput.restart;

// Pass input, jumpPressed, restartPressed, and windows to the engine.
// After this step, the engine produces a snapshot conforming to WorldSnapshot.
previousInput = input;
sync.publishSnapshot(snapshot);
```

- Simultaneous left/right input is already cancelled. `jump` and `restart` preserve held state and ensure that a quick press/release between frames is visible to the next read.
- P2 must still detect rising edges: holding R continues to return `restart: true` and must not reset the level on every frame.
- Do not call `getInput()` from rendering, the HUD, or a debug loop, because that would consume actions prematurely. Use `sync.getDebugState().input` for debugging; it does not clear pending edges.
- After a reset, do not treat an R key that is still held as a new press. Preserve or synchronize edge history until release. Keep a single, explicit input consumption point while waiting for physics to resume.
- P1 does not advance `worldTime`. `worldTime` and `WorldEvent.at` use simulation seconds, while window focus and heartbeats use `getSyncTimestamp()` milliseconds. Do not mix these time domains.
- `publishSnapshot()` is effective only in PRESENT. The runtime caches the latest snapshot, sends it to newly online windows, and replays it at a low rate while the scene is idle. PAST and FUTURE must not send received snapshots back.

## P2: Coordinates and Overlap

Window bounds and desktop world coordinates both use CSS pixels. P2 scales the canvas backing store for high-density displays; do not also multiply window positions by `devicePixelRatio`.

```ts
import { resolveTimelineAt } from '../sync';
import { TIMELINE_OFFSET_SEC } from '../shared/types';

const desktopX = snapshot.worldAnchor.x + worldX;
const desktopY = snapshot.worldAnchor.y + worldY;
const owner = resolveTimelineAt(desktopX, desktopY, sync.getWindows());
const localTime = snapshot.worldTime + TIMELINE_OFFSET_SEC[owner];
```

P2 evaluates collisions at the time associated with `owner`. With `bounds = sync.getMyBounds()`, each window's rendering translation is `(snapshot.worldAnchor.x - bounds.viewportX, snapshot.worldAnchor.y - bounds.viewportY)`. P2/P4 must still confirm whether `worldAnchor` moves with PRESENT; all three windows must use the same policy.

Default coordinates estimate the height of browser chrome and can be adjusted with `setViewportCalibration({ offsetX, offsetY })`. Border clamping protects against side-docked DevTools, but bottom-docked DevTools still affect title-bar estimation; use a separate DevTools window during integration testing. Focus timestamps only approximate window stacking order, so keep PRESENT visible during device testing. Continuous keyboard input is not guaranteed while dragging a title bar.

## Validation and Supported Scope

```bash
node tests/run.mjs
npm run build
```

Stage 5 passed 91 automated tests, including real Node BroadcastChannel integration. Stage 6 added four viewport-loop tests, bringing the recorded total to 95 passing tests; the TypeScript + Vite build also passed. See [P1_SYNC_VALIDATION.md](./P1_SYNC_VALIDATION.md) for the standalone browser test page and checklist. The execution environment rejected starting the local server with `listen EPERM`, so real Chrome window acceptance tests remain pending. **Full Level 1 and Windows integration are also unverified** and require P2/P4 integration. Automated regressions do not replace checks of real window positioning, popup permissions, or level completion.

The fixed channel supports one game on a single origin, with one window per mode. It does not support concurrent games or automatic PRESENT authority migration. Heartbeats target a 500ms interval, and the default expiration threshold is 3000ms. Background throttling can delay delivery; expiration means a peer is temporarily unavailable, and a new bounds message restores it.
