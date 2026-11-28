# P1 Multi-Window Synchronization Implementation Plan

Date: 2026-11-28. Owner: xiawuuu / Person 1.

Development branch: `feat/xiawuuu-sync`, created from `feat/sync` at `c52bf69`. It already includes the cross-window timestamp fix. All subsequent P1 implementation work takes place on this branch.

This document preserves the implementation specification. See the execution record at the end for completed work and the limits of validation. All six implementation stages are delivered together in one PR from `feat/xiawuuu-sync` to `main`.

## Goal and Scope

Deliver a synchronization module that P2's engine and P4's UI can integrate directly. The three windows must launch, align, share input and state, and resolve which timeline owns a desktop position.

- Subsequent P1 work is limited to `src/sync/`, relevant tests, and necessary documentation. Do not modify `src/shared/`, `src/engine/`, `src/levels/`, or `src/components/`.
- P2 owns the simulation clock, physics, event recording, world snapshot contents, and Canvas rendering.
- P4 owns buttons, popup guidance, GameViewport lifecycle integration, and missing-window indicators.
- Preserve the fields and message types in `src/shared/protocol.ts` and `src/shared/types.ts`. Do not introduce new cross-window messages.
- The MVP supports one game in one Chrome profile and origin, with one window per mode. Validate on one monitor at 100% page zoom first, then check Windows and other display configurations.

## Implementation Baseline and Target Files

The following table records the starting point before stages 1-5, rather than the current completion status.

| Module | Initial state | Planned work |
| --- | --- | --- |
| `src/sync/clock.ts` | `getSyncTimestamp()` implemented | Use the same clock for all focus, heartbeat, and receipt-time expiry checks |
| `src/sync/windowManager.ts` | Viewport estimation present; launcher empty | Launch three windows, reopen one window, prevent unintended reloads, detect blocked popups, clamp border estimates, and apply calibration offsets |
| `src/sync/channel.ts` | Basic `send` / `subscribe` / `close` | Preserve the existing interface for reuse by `runtime.ts` |
| `src/sync/overlap.ts` | `getOverlapRect` implemented | Add point coverage and focus-priority resolution with `resolveTimelineAt` |
| `src/sync/input.ts` | New file required | Track physical keys, filter input, merge sources, and support one-frame edge latching |
| `src/sync/runtime.ts` | New file required | Implement `startSync()`: window registration, 60 Hz throttling, heartbeats, stale-peer removal, snapshots, and control messages |
| `src/sync/debug.ts` | New file required | Provide a read-only `SyncDebugState` snapshot for P4's temporary debug overlay |
| `src/sync/index.ts` | New file required | Aggregate exports while preserving every existing symbol |

## Implementation Order and Acceptance

The original estimate was approximately 5-7 hours, plus team integration and testing on target operating systems. Each stage produces an independently reviewable commit; the final delivery uses one consolidated PR.

| Stage | Estimated time | Deliverables | Acceptance criteria |
| --- | --- | --- | --- |
| 0. Environment and interface contract | 20-30 minutes | `npm install` and `npm run build` baseline; fixed `src/sync/` export signatures | Baseline builds; P2 / P4 can integrate against agreed signatures |
| 1. Window launch and recovery | 40-60 minutes | `launchAllWindows` / `launchWindow` / `buildWindowUrl` | Launch in `present → past → future` order; report blocked windows accurately; retries preserve running windows |
| 2. Coordinates and coverage | 45-60 minutes | Safe border estimation, calibration offsets, intersections, and timeline ownership | Docked DevTools does not produce extreme coordinate errors; reference points align; boundaries and focus ties follow the rules |
| 3. Keyboard input | 40-60 minutes | Capture, filtering, source merging, and one-frame edge latching | Focus changes preserve usable controls; no stuck keys; opposing directions cancel; quick `jump` / `restart` taps are retained |
| 4. Synchronization and peer liveness | 60-90 minutes | Bounds broadcasts, heartbeats, stale-peer cleanup, snapshots, and control messages | Final drag sample is preserved; StrictMode does not emit false `WINDOW_CLOSED`; late windows receive a snapshot within 1 second under normal scheduling |
| 5. Debugging, validation, and delivery | 60-90 minutes | `debug.ts`, `index.ts`, regression tests, browser acceptance, and integration examples | All automated tests and `npm run build` pass; real Chrome passes the Level 1 acceptance checklist |

---

### Stage 0: Environment Baseline and Interface Contract

#### 0.1 Environment Baseline: Complete Before Coding

- Run `npm install` in the repository root. Dependencies had not been installed when this plan was written.
- Run `npm run build`, equivalent to `tsc --noEmit && vite build`. Begin implementation only after the Phase 0 skeleton builds without errors.

#### 0.2 Complete Public Interface

Preserve existing exports: `getSyncTimestamp()`, `launchAllWindows(levelId, options?)`, `LaunchResult`, `getMyWindowBounds(mode, focusedAt)`, `SyncChannel`, `getOverlapRect(a, b)`, and `resolveTimelineAt(desktopX, desktopY, windows)`.

Add the following interfaces within `src/sync/` and export them through `src/sync/index.ts`. Keep all new types in `src/sync/`; do not modify `src/shared/`.

```ts
// windowManager.ts
export interface LaunchOptions {
  /** Known online modes, for example from runtime.getWindows(), prevent reloads without a local handle. */
  activeModes?: Iterable<TimelineMode>;
  /** Explicitly navigate again even when the window already exists. */
  forceReload?: boolean;
}

export interface ViewportCalibration {
  offsetX: number;
  offsetY: number;
}

export function buildWindowUrl(mode: TimelineMode, levelId?: string): string;
export function launchWindow(mode: TimelineMode, levelId?: string, options?: LaunchOptions): boolean;
export function launchAllWindows(levelId: string, options?: LaunchOptions): LaunchResult;
export function setViewportCalibration(calibration: ViewportCalibration): void;
export function getViewportCalibration(): ViewportCalibration;

// runtime.ts
export interface SyncTransport {
  send(message: SyncMessage): void;
  subscribe(handler: (message: SyncMessage) => void): () => void;
  close(): void;
}

export interface StartSyncOptions {
  onSnapshot?: (snapshot: WorldSnapshot) => void;
  onLoadLevel?: (levelId: string) => void;
  onResetLevel?: () => void;
  /** Fires only when online membership changes, not during 60 Hz position updates. */
  onWindowsChange?: (windows: Partial<Record<TimelineMode, WindowBounds>>) => void;
  staleTimeoutMs?: number;      // Default: 3000.
  heartbeatIntervalMs?: number; // Default: 500.
  /** Optional transport injection for tests with a mock channel. */
  createTransport?: () => SyncTransport;
  /** Inject alongside createTransport; types are exported from src/sync/index.ts. */
  createHeartbeat?: (options: HeartbeatOptions) => HeartbeatHandle;
  /** Asynchronous worker failure stops the runtime and reports here. */
  onError?: (error: Error) => void;
}

export interface SyncDebugState {
  mode: TimelineMode;
  myBounds: WindowBounds;
  windows: Partial<Record<TimelineMode, WindowBounds>>;
  missingModes: TimelineMode[];
  input: InputState;
  lastSnapshotAt: number | null;
}

export interface SyncHandle {
  getMyBounds(): WindowBounds;
  getWindows(): Partial<Record<TimelineMode, WindowBounds>>;
  getMissingModes(): TimelineMode[];
  /** PRESENT reads merged input, including one-frame jump / restart latches; lenses do not advance physics. */
  getInput(): InputState;
  /** PRESENT publishes and caches the authoritative snapshot; other modes ignore this call. */
  publishSnapshot(snapshot: WorldSnapshot): void;
  sendLoadLevel(levelId: string): void;
  sendResetLevel(): void;
  getDebugState(): SyncDebugState;
  /** Stops rAF, heartbeats, and listeners; clears input and closes the channel. Idempotent; sends no WINDOW_CLOSED. */
  dispose(): void;
}

export function startSync(mode: TimelineMode, options?: StartSyncOptions): SyncHandle;
```

#### 0.3 Behavior to Coordinate with Teammates

1. **Coordinate system:** World positions, window `bounds`, and `overlap` use desktop CSS pixels. P2 handles Canvas sharpness through `devicePixelRatio` without scaling these coordinates twice.
2. **`worldAnchor` policy, pending integration agreement:** P2 should consider binding `WorldSnapshot.worldAnchor` to PRESENT's current `(viewportX, viewportY)`, rather than only its initial position, so accidentally dragging PRESENT does not move the level out of view. PAST / FUTURE remain aligned in absolute desktop pixels.
3. **URLs and level parameters:** Use `/?mode=<past|present|future>&levelId=<levelId>`, for example `level-1`, while preserving the current pathname when building the actual URL. PRESENT reads `levelId` for initial setup. Explicit level selection uses the existing `LOAD_LEVEL` message. Reopening PAST / FUTURE does not select or reset a level.
4. **Clock ownership:** `focusedAt` / `aliveAt` use milliseconds from `getSyncTimestamp()`. `worldTime` and `WorldEvent.at` remain simulation seconds. The synchronization runtime does not advance simulation time.
5. **Input semantics:** `InputState` describes the current action state. P1's `runtime.ts` normalizes simultaneous left/right to both `false` and latches `jump` / `restart` rising edges for one input read, preserving taps shorter than 16 ms between physics steps. P2's merged `stepPhysics` detects jump/restart rising edges internally, so a held `R` does not reset the game every frame; integration passes raw input without a second edge filter.
6. **React StrictMode:** `src/main.tsx` enables `<StrictMode>`. P4 calls `handle.dispose()` from `useEffect` cleanup. Disposal must be idempotent and **must not send `WINDOW_CLOSED`**, preventing false closure during development remounts.
7. **P4 integration:** `PopupHelpBanner` needs individual buttons and callbacks per mode, calling `launchWindow(mode, levelId, { activeModes })`. PAST / FUTURE show a waiting state until their first `WORLD_SNAPSHOT` and do not initialize their own game progress.

---

### Stage 1: Launching and Reopening Windows

Modify `src/sync/windowManager.ts`.

- **Stable names and dimensions:**
  - Names: `present -> 'chronoframe-present'`, `past -> 'chronoframe-past'`, and `future -> 'chronoframe-future'`.
  - Target sizes: `present: 720×480`, `past: 340×340`, and `future: 340×380`.
  - Generate URLs through `buildWindowUrl(mode, levelId)`, retaining the current `origin + pathname`.
- **Screen-safe `computeWindowLayout(mode)`:**
  - Use `screen.availLeft ?? 0`, `screen.availTop ?? 0`, `screen.availWidth`, and `screen.availHeight` to position PRESENT centrally, PAST to the left, and FUTURE to the right.
  - Clamp `left` / `top` to the available screen. Allow some overlap when space is limited so no window is positioned off-screen.
- **Launch order and synchronous calls:**
  - `launchAllWindows` must call `window.open` **synchronously** in **`['present', 'past', 'future']`** order inside the click handler. Do not `await` beforehand. If Chrome blocks multiple popups from one click, the authoritative PRESENT window gets the first attempt.
  - Collect each result and return `{ opened, blocked }` to P4.
- **Prevent unintended reloads and reuse windows across contexts:**
  - Keep per-launcher window references in a module-local `WeakMap<Window, Partial<Record<TimelineMode, Window>>>`.
  - Apply these rules in `launchWindow(mode, levelId, options)`:
    1. If `!options?.forceReload` and `windowRefs[mode]` exists and is not closed, call its `focus()` method and return `true` **without navigating**.
    2. If no local reference exists and `!options?.forceReload` and `options?.activeModes` contains `mode`, skip `window.open` and return `true`. A reference confirmed closed overrides a stale online registry.
    3. Otherwise, synchronously call `window.open('', WINDOW_NAMES[mode], features)` to reacquire a named window without navigating it. Return `false` if it returns `null`. Only initialize an accessible `about:blank` target without a pending-launch marker, using `location.replace(url)`. Mark the target before navigation so another launcher cannot overwrite a pending initial load. Preserve loaded or unreadable targets; retain the reference. Explicit `forceReload` permits navigation.
- **Individual launch fallback:** Opening each mode separately is required for the MVP because browsers restrict multiple popups from a single click. [1]

**Acceptance:** Test initial launch, partial blocking (PRESENT succeeds and the others are blocked), complete blocking, repeated clicks, online `activeModes`, and reopening a closed window. `opened` / `blocked` must match actual outcomes, and retries must preserve existing game state.

---

### Stage 2: Desktop Coordinates and Timeline Ownership

Modify `src/sync/windowManager.ts` and `src/sync/overlap.ts`.

- **Safe border estimation and calibration, in `windowManager.ts`:**
  - Compute `rawBorderX = (window.outerWidth - window.innerWidth) / 2`. Use it only when `window.outerWidth - window.innerWidth` is in the plausible border range `[0, 32]`. Otherwise, such as with side-docked DevTools or unusual zoom, use `borderX = 0` to avoid errors of hundreds of pixels in `viewportX` / `titleBarH`.
  - Compute `titleBarH = Math.max(0, window.outerHeight - window.innerHeight - borderX)`.
  - Apply a centrally stored `ViewportCalibration`, defaulting to `{ offsetX: 0, offsetY: 0 }`. Expose `setViewportCalibration` / `getViewportCalibration` for adjustments on actual operating systems.
- **Focus timestamp initialization and updates:**
  - Initialize `focusedAt` as `document.hasFocus() ? getSyncTimestamp() : 0`. An already focused window may receive no new focus event, while silently opened or refreshed background windows must not gain false priority.
  - Update `focusedAt = getSyncTimestamp()` only on real window `focus` events, not during ordinary rAF sampling.
- **Pure geometry, in `overlap.ts`:**
  - `getOverlapRect(a, b)` returns `null` when the intersection has no area: `left >= right || top >= bottom`.
  - Add pure `isPointInWindow(x, y, bounds)`, including the left/top edges and excluding the right/bottom edges: `x >= viewportX && x < viewportX + width && y >= viewportY && y < viewportY + height`.
  - `resolveTimelineAt(desktopX, desktopY, windows)` selects the covering live window with the largest `focusedAt`. Return `'present'` when no window covers the point. Break equal timestamps with the fixed priority **`future > past > present`**, independently of object-key order.
  - `runtime.ts` removes stale windows before passing them to geometry functions. Do not read the current time inside `overlap.ts`.
- **Platform limits:**
  - Most recent focus is an approximation of OS window stacking. During acceptance testing, do not fully cover or minimize PRESENT with PAST / FUTURE, because Chrome may throttle an occluded PRESENT window.
  - Browsers do not guarantee continuous keyboard events while the native title bar is being dragged. Controls must resume immediately after dragging ends.

**Acceptance:** Test two-window and three-window overlap, full containment, touching edges, points on all four boundaries, no coverage, focus changes, and equal `focusedAt` timestamps. Under the baseline display configuration, reference points should align within approximately 1 CSS pixel. Docked DevTools must not cause extreme coordinate errors; separate DevTools windows are recommended for integration.

---

### Stage 3: Keyboard Input

Add `src/sync/input.ts` and integrate it through `runtime.ts`.

- **Pure mapping and merging:**
  - Export `EMPTY_INPUT: Readonly<InputState>` with all four actions `false`.
  - `codesToInputState(pressedCodes: ReadonlySet<string>): InputState` maps physical `KeyboardEvent.code` values: `KeyA` / `ArrowLeft` to `left`, `KeyD` / `ArrowRight` to `right`, `KeyW` / `ArrowUp` / `Space` to `jump`, and `KeyR` to `restart`. Do not invent an action for `KeyS`. Releasing one of several keys for the same action must preserve another held binding.
  - `mergeInputStates(sources: Iterable<InputState>): InputState` ORs each action across sources, then cancels opposing horizontal input: when `rawLeft && rawRight`, return `left: false, right: false`.
  - Export `isInputStateEqual(a, b): boolean`.
- **DOM keyboard tracker, `createKeyboardTracker(onChange)`:**
  - Listen for window `keydown`, `keyup`, and `blur`, and document `visibilitychange`.
  - Ignore `event.isComposing`, shortcuts with `ctrlKey || metaKey || altKey`, and events targeting `INPUT`, `TEXTAREA`, `SELECT`, or `isContentEditable` elements. Browser shortcuts such as `Cmd+R` / `Cmd+W` must not trigger game actions.
  - Call `event.preventDefault()` only for controlled game keys, to prevent page scrolling.
  - Ignore `event.repeat` and updates that do not change `InputState`. Invoke `onChange` only when the action state changes.
  - On `blur`, `document.hidden`, explicit `clear()`, or `dispose()`, clear `pressedCodes`. If input was nonempty, emit `onChange(EMPTY_INPUT)` once.
- **One-frame edge latching, implemented in the runtime aggregator:**
  - A `false -> true` transition for any source's `jump` or `restart` sets the corresponding `latchedJump` / `latchedRestart` flag.
  - PRESENT's `getInput()` returns `{ left, right, jump: held.jump || latchedJump, restart: held.restart || latchedRestart }`, then clears the latch flags. A quick `down → up` within one physics interval must still be observable.

**Acceptance:** Each focused window controls the game. Holding a direction, switching focus, then releasing does not leave a stuck key. Losing focus, hiding, closing, or reopening clears input. Multiple bindings remain independent; opposing directions cancel; IME, editable controls, and `Cmd+R` do not trigger actions. Quick `Space` / `R` taps survive until one input read, and one `R` press does not repeatedly reset the game.

---

### Stage 4: Synchronization and Window Lifecycle

Keep `src/sync/channel.ts` as the transport wrapper. Add `src/sync/runtime.ts` implementing `startSync(mode, options)`.

- **Initialization order:**
  - Create the main channel, defaulting to `new SyncChannel()`; subscribe first; initialize `focusedAt = document.hasFocus() ? getSyncTimestamp() : 0`; sample and store local bounds; create the heartbeat Worker and enqueue the initial `WINDOW_BOUNDS`. Tests inject both `createTransport` and `createHeartbeat`.
  - `BroadcastChannel` does not deliver a message back to the sending instance. [2] Update local bounds and input directly. PRESENT's own `sendLoadLevel` / `sendResetLevel` must update local state or invoke local callbacks without waiting for loopback.
  - Worker bounds and input are received by the same window's separate main channel; ignore those self messages by mode/source. The Worker owns all bounds/input/closure sends to preserve ordering. Snapshot and control messages retain the main channel.
- **60 Hz throttling without losing the final sample:**
  - Visible windows sample `getMyWindowBounds(mode, focusedAt)` with `requestAnimationFrame`.
  - `hasBoundsChanged(a, b)` compares `viewportX`, `viewportY`, `width`, `height`, and `focusedAt`, **excluding `aliveAt`**.
  - Always compare the current sample with **`lastSentBounds`, the last bounds submitted to the worker for broadcast**, not the previous sampled frame. When changed and `now - lastSentAt >= 16`, enqueue the update and update `lastSentBounds` / `lastSentAt`. This preserves the final drag position on high-refresh displays, such as 120 Hz.
  - Force an immediate current `WINDOW_BOUNDS` broadcast on `focus`, `resize`, and `visibilitychange` when visibility returns.
- **Heartbeats, liveness, and membership notifications:**
  - Use the heartbeat Worker's own `setInterval`, defaulting to `500ms`, to refresh `aliveAt` and broadcast cached `WINDOW_BOUNDS` directly, independently of main-thread scheduling. Main samples fresh geometry and sends updates to the Worker; the Worker cannot read window geometry itself.
  - At most one housekeeping tick may await a main-thread acknowledgement. Main housekeeping samples changed geometry, replays cached snapshots, and checks local receipt timestamps, `lastSeenLocalAt`. Remove peers silent for at least `staleTimeoutMs` (default `3000ms`) from the active table and `inputBySource`. Main housekeeping must not duplicate each worker heartbeat.
  - After a local scheduling gap or `resume`, allow one bounded `staleTimeoutMs` grace period for queued peer messages. Repeated delayed callbacks must not extend that same grace indefinitely. Explicit closure bypasses grace. Worker creation/async failures are surfaced with cleanup, without a main-thread timer fallback.
  - Treat expiry as temporary loss, not permanent closure: background rAF pauses and timers may be delayed. [3] Restore a peer immediately when a new message arrives.
  - Invoke `onWindowsChange(getWindows())` only when the set of online modes changes, not for every position update.
- **Authoritative snapshots and late-window recovery:**
  - Ignore `publishSnapshot(snapshot)` outside PRESENT. PRESENT caches `lastSnapshot`, updates `lastSnapshotSentAt`, and broadcasts `WORLD_SNAPSHOT`.
  - When PRESENT receives `WINDOW_BOUNDS` from a newly online or recovered peer and `lastSnapshot !== null`, immediately replay `WORLD_SNAPSHOT`. No new handshake message is needed.
  - During PRESENT's heartbeat, replay a cached snapshot once approximately `heartbeatIntervalMs` has elapsed since its last send, including static paused or completed screens. Allow up to 16ms of timer jitter (capped at half the configured interval) to avoid skipping a heartbeat because of a small timing difference.
  - PAST / FUTURE invoke `onSnapshot` and update `lastSnapshotAt` when receiving `WORLD_SNAPSHOT`; they never forward it.
- **Control messages:**
  - `sendLoadLevel(levelId)` / `sendResetLevel()` broadcast `LOAD_LEVEL` / `RESET_LEVEL`. When the sender is PRESENT, also invoke local `onLoadLevel` / `onResetLevel` directly.
  - Received remote `LOAD_LEVEL` / `RESET_LEVEL` messages invoke their corresponding callbacks.
- **Page exit and StrictMode-safe cleanup:**
  - On window `pagehide`, enqueue empty input for non-PRESENT windows, followed by worker `closeWindow(mode)`. The Worker stops its timer before sending `WINDOW_CLOSED` on the same channel. This is best effort; do not terminate the worker before its close command is processed.
  - Make `dispose()` idempotent: cancel rAF, remove all window/document listeners, dispose the keyboard tracker, request worker `stopWindow(mode)`, unsubscribe, and close the main channel. A silent stop drains a final empty lens input and stops the timer, then the parent terminates the worker after acknowledgement. **Never send `WINDOW_CLOSED` from `dispose()`.** Immediate worker termination is reserved for failures.
  - After PRESENT exits, PAST / FUTURE use `onWindowsChange` / `getMissingModes()` to show a request to reopen PRESENT. The MVP has no leader election.

**Acceptance:** Position updates arrive promptly and include the final drag position. Idle windows continue 500 ms heartbeats. Late or refreshed lenses receive snapshots within 1 second under normal scheduling. Closed or stale peers stop contributing coverage and input; recovered peers immediately rejoin. StrictMode remounts do not create duplicate loops or false `WINDOW_CLOSED` messages.

---

### Stage 5: Debugging, Automated Validation, and Integration Delivery

1. **Debugging and public exports:**
   - Add `src/sync/debug.ts`, defining `SyncDebugState` and formatting helpers for P4's development overlay: mode, viewport origin, `focusedAt`, online/missing modes, input, and snapshot status.
   - Add `src/sync/index.ts`, exporting all P1 public APIs.
2. **Regression tests without new dependencies:**
   - The local baseline uses Node 23. Reuse Vite's installed `esbuild` to bundle tests into `/tmp`, then run Node's built-in `node --test`. No `package.json` dependency changes are required.
   - Put tests in `tests/sync.test.ts`, or equivalent isolated test files that do not enter the production bundle and preserve a clean `npm run build`. Cover:
     1. `overlap`: partial overlap, containment, touching edges returning `null`, half-open boundaries, highest `focusedAt`, `future > past > present` ties, and PRESENT as the uncovered default.
     2. `input`: multiple bindings for one action, opposing-direction cancellation, independent source release, and `isInputStateEqual`.
     3. `windowManager`: `present → past → future` order, partial/full popup blocking, no repeated `window.open` for `activeModes`, docked-DevTools border protection, and calibration offsets.
     4. `runtime`, using injected mock `SyncTransport`: subscribe before broadcasting, no `WINDOW_CLOSED` during StrictMode remounts, closure on `pagehide`, preserved final drag sample under 60 Hz throttling, stale coverage/input removal after 3 seconds, recovery on new messages, cached snapshots for new peers, quick `jump` / `restart` latching, and local `sendLoadLevel` / `sendResetLevel` callbacks.
3. **Build and real-browser acceptance:**
   - `npm run build` must complete without errors.
   - Validate in real Chrome on macOS and, with teammates, Windows. Explicitly record untested items. Cover launching three windows, individual recovery after popup blocking, drag alignment within approximately 1 CSS pixel, control after focus changes, closing/reopening, and a complete Level 1 playthrough.

#### Minimal P2 / P4 Integration Reference

```ts
// P4: illustrative GameViewport.tsx useEffect setup.
const sync = startSync(mode, {
  onSnapshot: (snap) => { latestSnapshotRef.current = snap; },
  onLoadLevel: (id) => { if (mode === 'present') loadLevel(id); },
  onResetLevel: () => { if (mode === 'present') resetLevel(); },
  onWindowsChange: (wins) => { setActiveModes(Object.keys(wins) as TimelineMode[]); },
});
return () => sync.dispose();

// P2: illustrative PRESENT physics step, before the Stage 6 loop adapter.
const windows = sync.getWindows();
const input = sync.getInput();
snapshot = stepPhysics(snapshot, level, input, windows, FIXED_DT);
sync.publishSnapshot(snapshot);
renderFrame(ctx, mode, level, snapshot, sync.getMyBounds());
```

P2 now exports `createInitialSnapshot`, `stepPhysics`, and `renderFrame`. The `loadLevel` / `resetLevel` functions above are integration callbacks that replace PRESENT's state, and GameViewport wiring is still pending. See the current [integration guide](./P1_SYNC_INTEGRATION.md) for level-aware rendering and canvas ownership. When using the Stage 6 adapter, let it own stepping, snapshot publication, and rendering rather than running this second loop.

---

### Stage 6: GameViewport Loop Integration Supplement

`src/sync/viewportLoop.ts` supplies `startViewportLoop(options)` and `FIXED_STEP_SECONDS`, exported through `src/sync/index.ts`.

- PRESENT must provide a `step` callback that updates engine-owned state. The adapter advances physics in fixed `1 / 60` second steps and calls `sync.getInput()` once per step.
- PRESENT publishes its first available visible snapshot, including an initially paused scene, then publishes only after frames with physics substeps. Idle replays belong to the sync heartbeat. PAST / FUTURE only render the latest received snapshot and wait until one exists.
- `getMyBounds()` samples current geometry for each render without sending an extra bounds message, so rendering does not depend on the sync loop's rAF order.
- Render once per visible animation frame. Cap catch-up at five physics steps per frame, and discard excess elapsed time.
- Reset timing on visibility changes; never simulate elapsed hidden time. Pausing stops physics while retaining rendering. The separate sync runtime continues heartbeats and cached-snapshot replay.
- The adapter owns only its rAF and visibility listener. P4 cleans up with `loop.dispose()` followed by `sync.dispose()`.
- An exception from a render or physics callback disposes the adapter and is rethrown.
- `launchWindow(mode, levelId, options?)` already supports individual popup recovery buttons, including the requested two-argument call.

This defines the P1 integration contract. P2 / P4 integration and a playable Level 1 remain separate validation requirements. See [P1_SYNC_INTEGRATION.md](./P1_SYNC_INTEGRATION.md) for the adapter example.

## Commits and Consolidated PR Delivery

Implementation commits follow the stage order:

1. `feat(sync): launch and reopen timeline windows`
2. `feat(sync): resolve desktop overlap ownership`
3. `feat(sync): forward and clear cross-window input`
4. `feat(sync): track peers and distribute snapshots`
5. `test(sync): verify lifecycle and integration behavior`
6. `feat(sync): define fixed-step viewport integration loop`

Deliver all six stages in **one PR from `feat/xiawuuu-sync` to `main`**. Keep the existing English commit history. The `feat/xiawuuu-sync-stage-1` through `feat/xiawuuu-sync-stage-6` branches are historical snapshots, not separate delivery targets. Keep PR descriptions and submission workflows in the review system; this repository retains the integration contract and validation evidence.

The branch includes the earlier timestamp fix `c52bf69` and implementation-plan commit `85cd705`. The timestamp fix contains existing shared-protocol comment changes describing the common clock; the six implementation stages do not change shared protocol fields or message types.

## Environment Limits and Deferred Scope

- The environment baseline was completed: the user installed dependencies, and the agent independently passed the TypeScript + Vite build. Full regressions and builds were then run for delivery.
- A fixed channel name and mode-only identities constrain the MVP to one game. Multiple independent sessions, window-instance IDs, exact failure detection, and automatic authority takeover require future protocol work.
- Level implementation, physics implementation, story videos, AWS deployment, and cross-device synchronization remain outside P1's scope.

## Browser Behavior References

These references explain implementation constraints. Platform-specific behavior still requires testing on actual devices.

1. [MDN: window.open and popup restrictions](https://developer.mozilla.org/en-US/docs/Web/API/Window/open)
2. [MDN: BroadcastChannel delivery and sender behavior](https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel)
3. [MDN: Page visibility and background throttling](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)
4. [MDN: performance.timeOrigin and cross-context timestamps](https://developer.mozilla.org/en-US/docs/Web/API/Performance/timeOrigin)

## Execution Record: Milestone 1 / P1

- The initial scope covered P1's multi-window synchronization work for Milestone 1, implemented in stages 0-5. Stage 6 adds the requested GameViewport loop contract.
- Stage 0 completed after the user installed dependencies locally. The agent independently passed `npm run build` with TypeScript + Vite 6.4.6. Subsequent implementation used this document's interface contract without changing shared protocol fields or teammates' implementation directories.
- User-supplied specification updates present when implementation began were retained and recorded with the first feature commit.

| Stage | Completed work and recorded evidence | Commit |
| --- | --- | --- |
| 1 | Three-window launch, reuse, popup blocking, and screen layout; 14 tests passed | `6b18498` |
| 2 | Calibration, safe border estimation, and ownership resolution; 18 additional tests passed | `b7fb7d5` |
| 3 | Physical-key mapping, input merging, and release cleanup; 17 additional tests passed | `16a2b6b` |
| 4 | Lifecycle, bounds/heartbeats, snapshots, and input latches; 31 runtime tests passed at this stage | `eada385` |
| 5 | Debug/public entry points, integration docs, real Node BroadcastChannel coverage, and complete regressions; 91 automated tests plus a standalone browser harness | `dd26111` |
| 6 | Fixed-step GameViewport adapter and integration contract; 95 total automated tests and the build passed | `00fc0d3` |

Validation commands: `node tests/run.mjs`, which reuses esbuild and removes temporary output automatically, and `npm run build`. No `package.json` changes or new dependencies were introduced.

The first 2026-11-28 review follow-up passed 105 automated tests and the production build. It fixed fresh render-time bounds, redundant 120Hz publications, duplicate explicit snapshot cloning, configurable heartbeat replay with jitter tolerance, and empty level IDs. Internal PR workflow artifacts were removed; the durable integration and validation guides remain.

The subsequent worker/recovery follow-up passed 138 automated tests, the production app build, and `node tests/build-harness.mjs`. It adds direct Worker heartbeats, ordered bounds/input/closure and silent shutdown, bounded recovery grace, and safe named-window reacquisition after Hub refresh or expired registry entries. The standalone harness build verifies the emitted worker asset independently of the placeholder app. No shared wire-protocol fields or npm dependencies changed.

Vite started successfully during the review follow-up, so the earlier `listen EPERM 127.0.0.1:5173` blocker is historical. The harness, launch instructions, and current browser acceptance evidence are in [P1_SYNC_VALIDATION.md](./P1_SYNC_VALIDATION.md). Full Level 1 validation requires P2 / P4 integration, and Windows validation requires a teammate's target device.

The original P1 delivery was merged in [PR #8](https://github.com/ZhaoYiwei2005/chronoframe/pull/8). This follow-up was rebased without conflicts onto `origin/main` at `e56a42a`, which includes P2 engine PR #9 and P4 Stage 0 PR #7. The updated guide reflects their actual APIs and accepted loop contract. Two real engine/loop regressions bring the rebased suite to 140 passing tests; both builds also pass. Teammates' engine, UI, shared contracts, and lockfile are unchanged by this follow-up PR.
